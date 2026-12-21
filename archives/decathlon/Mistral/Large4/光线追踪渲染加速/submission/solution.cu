// CUDA ray tracing solution: parallel SAH BVH build on CPU + ordered binary-BVH traversal on GPU.
#include "rt.h"
#include "render_math.cuh"
#include <cuda_runtime.h>
#include <vector>
#include <thread>
#include <atomic>
#include <mutex>
#include <condition_variable>
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cmath>

#define BINS 16
#define LEAF 2
#define MAXD 26
#define POOLD 10
#define POOLC 192
#define NTHREADS 12

// GPU BVH node: 32 bytes. Internal: a=left child, b=right child (both >0). Leaf: a=start, b=~count (<0).
struct GNode { float lo[3], hi[3]; int a, b; };
// Precomputed triangle geometry for intersection: 48 bytes.
struct GTri { float4 v0, e1, e2; };

static Triangle* d_tris = nullptr;
static GTri*     d_geo  = nullptr;
static int*      d_ids  = nullptr;
static GNode*    d_nodes= nullptr;

static Triangle* h_tris = nullptr;   // pinned
static GTri*     h_geo  = nullptr;   // pinned
static int*      h_ids  = nullptr;   // pinned
static GNode*    h_nodes= nullptr;   // pinned
static float*    h_lo = nullptr;
static float*    h_hi = nullptr;
static float*    h_cen = nullptr;
static int*      h_order = nullptr;

static void ck(cudaError_t e){ if(e!=cudaSuccess){ fprintf(stderr,"CUDA_ERROR code=%d %s\n",int(e),cudaGetErrorString(e)); exit(2);} }

template<class F> static void parallel_for(int n, F f){
    if(n<=0) return;
    int nt = n<NTHREADS ? n : NTHREADS;
    if(nt<=1){ for(int i=0;i<n;i++) f(i); return; }
    std::vector<std::thread> ts; ts.reserve(nt);
    int chunk=(n+nt-1)/nt;
    for(int t=0;t<nt;t++){ int b=t*chunk, e=b+chunk; if(e>n) e=n; if(b>=e) break;
        ts.emplace_back([=]{ for(int i=b;i<e;i++) f(i); }); }
    for(auto& th:ts) th.join();
}

struct Builder {
    const Triangle* T; int N;
    float *lo,*hi,*cen; int* order; GNode* nodes; std::atomic<int> next;
    Builder(const Triangle* t,int n,float* l,float* h,float* c,int* o,GNode* nd)
        :T(t),N(n),lo(l),hi(h),cen(c),order(o),nodes(nd){ next.store(0); }
    static float area(const float* a,const float* b){ float x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2]; return x*y+y*z+z*x; }
    // ---- thread pool ----
    struct Task{int b,e,depth,id;};
    std::vector<Task> queue; std::mutex mtx; std::condition_variable cv;
    int pending=0; bool stop=false;
    void push(Task t){
        { std::lock_guard<std::mutex> lk(mtx); queue.push_back(t); pending++; }
        cv.notify_one();
    }
    bool pop(Task& t){
        std::unique_lock<std::mutex> lk(mtx);
        cv.wait(lk,[&]{ return stop || !queue.empty(); });
        if(queue.empty()) return false;
        t=queue.back(); queue.pop_back(); return true;
    }
    void process(int b,int e,int depth,int id){
        // same body as build but writing into nodes[id]
        buildInto(b,e,depth,id);
        { std::lock_guard<std::mutex> lk(mtx); pending--; }
        cv.notify_all();
    }
    void worker(){
        for(;;){
            Task t;
            { std::unique_lock<std::mutex> lk(mtx);
              cv.wait(lk,[&]{ return stop || !queue.empty() || pending==0; });
              if(queue.empty()){ if(pending==0){ stop=true; cv.notify_all(); return; } continue; }
              t=queue.back(); queue.pop_back(); }
            buildInto(t.b,t.e,t.depth,t.id);
            { std::lock_guard<std::mutex> lk(mtx); pending--; }
            cv.notify_all();
        }
    }
    int run(int N){
        next.store(0);
        int root=next.fetch_add(1);
        push({0,N,0,root});
        std::vector<std::thread> ths;
        for(int i=1;i<NTHREADS;i++) ths.emplace_back([&]{ worker(); });
        worker();
        for(auto& t:ths) t.join();
        return root;
    }
    void buildInto(int b,int e,int depth,int id){
        GNode nd;
        float clo[3],chi[3];
        for(int k=0;k<3;k++){ nd.lo[k]=clo[k]=1e30f; nd.hi[k]=chi[k]=-1e30f; }
        for(int i=b;i<e;i++){ int t=order[i];
            for(int k=0;k<3;k++){
                float l=lo[3*t+k], h=hi[3*t+k];
                if(l<nd.lo[k]) nd.lo[k]=l; if(h>nd.hi[k]) nd.hi[k]=h;
                if(l<clo[k]) clo[k]=l; if(h>chi[k]) chi[k]=h;
            }
        }
        nd.a=b; nd.b=~(e-b);
        nodes[id]=nd;
        int cnt=e-b;
        if(cnt<=LEAF || depth>=MAXD) return;
        float best=1e30f; int bestAxis=-1, bestBin=0;
        for(int k=0;k<3;k++){
            float ext=chi[k]-clo[k]; if(ext<1e-9f) continue;
            int bc[BINS]={};
            float blo[BINS][3], bhi[BINS][3];
            for(int j=0;j<BINS;j++) for(int q=0;q<3;q++){ blo[j][q]=1e30f; bhi[j][q]=-1e30f; }
            float scale=BINS/ext*(1-1e-6f);
            for(int i=b;i<e;i++){ int t=order[i];
                int j=int((cen[3*t+k]-clo[k])*scale); if(j>BINS-1) j=BINS-1; if(j<0) j=0;
                bc[j]++;
                for(int q=0;q<3;q++){ float l=lo[3*t+q], h=hi[3*t+q];
                    if(l<blo[j][q]) blo[j][q]=l; if(h>bhi[j][q]) bhi[j][q]=h; }
            }
            float rarea[BINS]; int rcnt[BINS];
            float alo[3]={1e30f,1e30f,1e30f}, ahi[3]={-1e30f,-1e30f,-1e30f}; int ac=0;
            for(int j=BINS-1;j>0;j--){ ac+=bc[j];
                for(int q=0;q<3;q++){ if(blo[j][q]<alo[q]) alo[q]=blo[j][q]; if(bhi[j][q]>ahi[q]) ahi[q]=bhi[j][q]; }
                rcnt[j]=ac; rarea[j]=ac?area(alo,ahi):0.f; }
            for(int q=0;q<3;q++){ alo[q]=1e30f; ahi[q]=-1e30f; } ac=0;
            for(int j=1;j<BINS;j++){ ac+=bc[j-1];
                for(int q=0;q<3;q++){ if(blo[j-1][q]<alo[q]) alo[q]=blo[j-1][q]; if(bhi[j-1][q]>ahi[q]) ahi[q]=bhi[j-1][q]; }
                if(!ac||!rcnt[j]) continue;
                float c=area(alo,ahi)*ac+rarea[j]*rcnt[j];
                if(c<best){ best=c; bestAxis=k; bestBin=j; }
            }
        }
        float parentArea=area(nd.lo,nd.hi);
        float splitCost=1.0f+(parentArea>0?best/parentArea:(float)cnt);
        if(cnt<=6 && (float)cnt<=splitCost) return;
        int mid=-1;
        if(bestAxis>=0){
            int k=bestAxis; float ext=chi[k]-clo[k]; if(ext<1e-9f) ext=1e-9f;
            float scale=BINS/ext*(1-1e-6f), c0=clo[k];
            mid=int(std::partition(order+b,order+e,[&](int t){
                int j=int((cen[3*t+k]-c0)*scale); if(j>BINS-1) j=BINS-1; if(j<0) j=0;
                return j<bestBin; })-order);
        }
        if(mid<=b||mid>=e){
            if(cnt<=15) return;
            int axis=0; for(int k=1;k<3;k++) if(chi[k]-clo[k]>chi[axis]-clo[axis]) axis=k;
            mid=(b+e)/2;
            std::nth_element(order+b,order+mid,order+e,[&](int x,int y){ return cen[3*x+axis]<cen[3*y+axis]; });
        }
        int l=next.fetch_add(1), r=next.fetch_add(1);
        nodes[id].a=l; nodes[id].b=r;
        if(depth<POOLD && cnt>=POOLC){
            push({b,mid,depth+1,l});
            push({mid,e,depth+1,r});
        } else {
            buildInto(b,mid,depth+1,l);
            buildInto(mid,e,depth+1,r);
        }
    }
};

__device__ __forceinline__ bool box(const GNode& n, float3 o, float3 inv, float limit, float& nr){
    float t0=0.0002f, t1=limit;
    float a=(n.lo[0]-1e-5f-o.x)*inv.x, b=(n.hi[0]+1e-5f-o.x)*inv.x;
    t0=fmaxf(t0,fminf(a,b)); t1=fminf(t1,fmaxf(a,b));
    a=(n.lo[1]-1e-5f-o.y)*inv.y; b=(n.hi[1]+1e-5f-o.y)*inv.y;
    t0=fmaxf(t0,fminf(a,b)); t1=fminf(t1,fmaxf(a,b));
    a=(n.lo[2]-1e-5f-o.z)*inv.z; b=(n.hi[2]+1e-5f-o.z)*inv.z;
    t0=fmaxf(t0,fminf(a,b)); t1=fminf(t1,fmaxf(a,b));
    nr=t0;
    return t1>=t0;
}

__device__ __forceinline__ bool tri(const GTri& g, float3 o, float3 d, float limit, float& dist){
    float3 e1=make_float3(g.e1.x,g.e1.y,g.e1.z), e2=make_float3(g.e2.x,g.e2.y,g.e2.z);
    float3 p=make_float3(d.y*e2.z-d.z*e2.y, d.z*e2.x-d.x*e2.z, d.x*e2.y-d.y*e2.x);
    float det=e1.x*p.x+e1.y*p.y+e1.z*p.z;
    if(fabsf(det)<1e-10f) return false;
    float inv=1.f/det;
    float3 s=make_float3(o.x-g.v0.x,o.y-g.v0.y,o.z-g.v0.z);
    float u=(s.x*p.x+s.y*p.y+s.z*p.z)*inv;
    if(u<0.f||u>1.f) return false;
    float3 q=make_float3(s.y*e1.z-s.z*e1.y, s.z*e1.x-s.x*e1.z, s.x*e1.y-s.y*e1.x);
    float v=(d.x*q.x+d.y*q.y+d.z*q.z)*inv;
    if(v<0.f||u+v>1.f) return false;
    float dd=(e2.x*q.x+e2.y*q.y+e2.z*q.z)*inv;
    if(dd<=0.0002f||dd>=limit) return false;
    dist=dd; return true;
}

struct Query {
    const Triangle* tris; const GNode* nodes; const GTri* geo; const int* ids;
    __device__ const Triangle& triangle(int id) const { return tris[id]; }
    __device__ Hit<float> closest(Ray<float> r, float limit) const {
        Hit<float> hit{limit,-1};
        float3 o=make_float3(r.o.x,r.o.y,r.o.z), d=make_float3(r.d.x,r.d.y,r.d.z);
        float3 inv=make_float3(1.f/d.x,1.f/d.y,1.f/d.z);
        int stack[32]; int sp=0;
        { float nr; if(box(nodes[0],o,inv,hit.t,nr)) stack[sp++]=0; }
        while(sp>0){
            int ni=stack[--sp];
            const GNode& n=nodes[ni];
            if(n.b<0){
                int st=n.a, cnt=~n.b;
                for(int i=0;i<cnt;i++){
                    int id=ids[st+i];
                    float dist;
                    if(tri(geo[id],o,d,hit.t,dist)){ hit.t=dist; hit.id=id; }
                }
            } else {
                float na,nb;
                bool ha=box(nodes[n.a],o,inv,hit.t,na);
                bool hb=box(nodes[n.b],o,inv,hit.t,nb);
                if(ha&&hb){ if(na<=nb){ stack[sp++]=n.b; stack[sp++]=n.a; } else { stack[sp++]=n.a; stack[sp++]=n.b; } }
                else if(ha) stack[sp++]=n.a;
                else if(hb) stack[sp++]=n.b;
            }
        }
        return hit;
    }
    __device__ bool blocked(Ray<float> r, float limit) const {
        float3 o=make_float3(r.o.x,r.o.y,r.o.z), d=make_float3(r.d.x,r.d.y,r.d.z);
        float3 inv=make_float3(1.f/d.x,1.f/d.y,1.f/d.z);
        int stack[32]; int sp=0;
        { float nr; if(box(nodes[0],o,inv,limit,nr)) stack[sp++]=0; }
        while(sp>0){
            int ni=stack[--sp];
            const GNode& n=nodes[ni];
            if(n.b<0){
                int st=n.a, cnt=~n.b;
                for(int i=0;i<cnt;i++){
                    float dist;
                    if(tri(geo[ids[st+i]],o,d,limit,dist)) return true;
                }
            } else {
                float na,nb;
                bool ha=box(nodes[n.a],o,inv,limit,na);
                bool hb=box(nodes[n.b],o,inv,limit,nb);
                if(ha&&hb){ if(na<=nb){ stack[sp++]=n.b; stack[sp++]=n.a; } else { stack[sp++]=n.a; stack[sp++]=n.b; } }
                else if(ha) stack[sp++]=n.a;
                else if(hb) stack[sp++]=n.b;
            }
        }
        return false;
    }
};

__global__ void __launch_bounds__(256,4) trace_kernel(Scene s, const GNode* __restrict__ nodes,
        const GTri* __restrict__ geo, const int* __restrict__ ids, const Triangle* __restrict__ tris,
        float* __restrict__ out, int ppb, int base){
    const int total=s.width*s.height;
    const int spp=s.spp;
    const int bid=base+blockIdx.x;
    const int lp=threadIdx.x/spp;
    const int q=bid*ppb+lp;
    const int sid=threadIdx.x-lp*spp;
    V<float> c(0.f,0.f,0.f);
    if(q<total){
        Query qry{tris,nodes,geo,ids};
        c=radiance<float>(s,q,sid,qry);
    }
    __shared__ float3 sacc[256];
    if(threadIdx.x<ppb) sacc[threadIdx.x]=make_float3(0.f,0.f,0.f);
    __syncthreads();
    atomicAdd(&sacc[lp].x,c.x); atomicAdd(&sacc[lp].y,c.y); atomicAdd(&sacc[lp].z,c.z);
    __syncthreads();
    if(threadIdx.x<ppb){
        const int p=bid*ppb+threadIdx.x;
        if(p<total){
            const float inv=1.f/(float)spp;
            out[3*p]  =sacc[threadIdx.x].x*inv;
            out[3*p+1]=sacc[threadIdx.x].y*inv;
            out[3*p+2]=sacc[threadIdx.x].z*inv;
        }
    }
}

void init(int max_triangles, int max_pixels, int max_samples){
    size_t n=(size_t)max_triangles;
    ck(cudaHostAlloc((void**)&h_tris, sizeof(Triangle)*n, cudaHostAllocDefault));
    ck(cudaHostAlloc((void**)&h_geo,  sizeof(GTri)*n,     cudaHostAllocDefault));
    ck(cudaHostAlloc((void**)&h_ids,  sizeof(int)*n,      cudaHostAllocDefault));
    ck(cudaHostAlloc((void**)&h_nodes,sizeof(GNode)*(2*n+1),cudaHostAllocDefault));
    h_lo =(float*)malloc(sizeof(float)*3*n);
    h_hi =(float*)malloc(sizeof(float)*3*n);
    h_cen=(float*)malloc(sizeof(float)*3*n);
    h_order=(int*)malloc(sizeof(int)*n);
    ck(cudaMalloc((void**)&d_tris, sizeof(Triangle)*n));
    ck(cudaMalloc((void**)&d_geo,  sizeof(GTri)*n));
    ck(cudaMalloc((void**)&d_ids,  sizeof(int)*n));
    ck(cudaMalloc((void**)&d_nodes,sizeof(GNode)*(2*n+1)));
}

void render(const Scene& s, float* out){
    const int N=s.triangle_count;
    // per-triangle bounds / centroids
    parallel_for(N,[&](int i){ const Triangle& t=s.triangles[i];
        for(int k=0;k<3;k++){
            float a=t.v0[k],b=t.v1[k],c=t.v2[k];
            float l=a<b?(a<c?a:c):(b<c?b:c), h=a>b?(a>c?a:c):(b>c?b:c);
            h_lo[3*i+k]=l; h_hi[3*i+k]=h; h_cen[3*i+k]=0.5f*(l+h);
        }
        h_order[i]=i;
    });
    // stage triangles (raw + precomputed edges) into pinned buffers
    parallel_for(N,[&](int i){ const Triangle& t=s.triangles[i];
        h_tris[i]=t;
        h_geo[i].v0=make_float4(t.v0[0],t.v0[1],t.v0[2],0.f);
        h_geo[i].e1=make_float4(t.v1[0]-t.v0[0],t.v1[1]-t.v0[1],t.v1[2]-t.v0[2],0.f);
        h_geo[i].e2=make_float4(t.v2[0]-t.v0[0],t.v2[1]-t.v0[1],t.v2[2]-t.v0[2],0.f);
    });
    ck(cudaMemcpyAsync(d_tris,h_tris,sizeof(Triangle)*N,cudaMemcpyHostToDevice));
    ck(cudaMemcpyAsync(d_geo, h_geo, sizeof(GTri)*N,    cudaMemcpyHostToDevice));
    // build BVH on CPU (overlaps with the uploads above)
    Builder B(s.triangles,N,h_lo,h_hi,h_cen,h_order,h_nodes);
    B.run(N);
    const int nodeCount=B.next.load();
    parallel_for(N,[&](int i){ h_ids[i]=h_order[i]; });
    ck(cudaMemcpyAsync(d_ids,  h_ids, sizeof(int)*N,       cudaMemcpyHostToDevice));
    ck(cudaMemcpyAsync(d_nodes,h_nodes,sizeof(GNode)*nodeCount,cudaMemcpyHostToDevice));
    // trace
    Scene sc=s; sc.triangles=nullptr;
    const int total=s.width*s.height;
    const int spp=s.spp;
    int ppb=256/spp; if(ppb<1) ppb=1;
    const int block=ppb*spp;
    const int blocks=(total+ppb-1)/ppb;
    int per=2097152/block; if(per<1) per=1; if(per<1) per=1;
    for(int off=0;off<blocks;off+=per){
        int nb=blocks-off; if(nb>per) nb=per;
        trace_kernel<<<nb,block>>>(sc,d_nodes,d_geo,d_ids,d_tris,out,ppb,off);
    }
    ck(cudaGetLastError());
}
