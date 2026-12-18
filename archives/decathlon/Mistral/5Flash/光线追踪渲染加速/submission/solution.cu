// GPU ray tracing accelerator (v4: expanded triangles + own radiance).
// - CPU: parallel 16-bin SAH BVH build (std::thread, spawned inside render()),
//   emitting compact 32-byte nodes (float4 lo/hi with packed child/leaf info,
//   bounds pre-padded by 1e-5) plus leaf-ordered expanded triangles
//   (v0|mirror, e1|color.r, e2|color.g, normal|color.b = 64 bytes).
// - GPU: one sample per thread; each block covers whole pixels and reduces
//   samples deterministically in shared memory (sequential order, matching the
//   reference averaging), writing straight to the output - no sample buffer.
// - Traversal: ordered (near-child-first) stack traversal over the compact
//   nodes, slab test with per-ray reciprocal direction; any-hit early exit for
//   shadow/AO rays; progressive t_max tightening for closest hit.
// - init() preallocates device + pinned staging buffers (untimed); render()
//   does build, reorder, async H2D uploads and chunked kernel launches.
#include "rt.h"
#include "render_math.cuh"
#include <vector>
#include <thread>
#include <algorithm>
#include <atomic>
#include <cstdio>
#include <cstdint>
#include <cstring>
#include <cmath>

#ifdef DEV_TIMING
#include <chrono>
static double devNow(){return std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now().time_since_epoch()).count();}
#endif

#ifndef PAR_DEPTH
#define PAR_DEPTH 6
#endif
#ifndef BUILD_THRESH
#define BUILD_THRESH 2048
#endif

#define BINS 16
#define CT 1.0f
#define LEAF 8

static float fbits(unsigned u){float f;memcpy(&f,&u,4);return f;}

struct CNode { float4 lo; float4 hi; }; // inner iff (hi.w as uint) high bit set; lo.w=left|start, hi.w=right|FLAG|count
struct ETri { float4 a; float4 b; float4 c; float4 d; }; // a=v0|mirror b=e1|cr c=e2|cg d=n|cb

struct Builder {
    const Triangle* T; int N;
    std::vector<float> lo, hi, cen;
    std::vector<int> order;
    CNode* nodes; int nodeCount;
    std::atomic<int> next;
    explicit Builder(const Scene& s, CNode* buf):T(s.triangles),N(s.triangle_count),nodes(buf),nodeCount(0){
        lo.resize(3*size_t(N));hi.resize(3*size_t(N));cen.resize(3*size_t(N));order.resize(N);
        for(int i=0;i<N;i++){const Triangle& t=T[i];
            for(int k=0;k<3;k++){float a=t.v0[k],b=t.v1[k],c=t.v2[k];
                float mn=std::min(a,std::min(b,c)),mx=std::max(a,std::max(b,c));
                lo[3*i+k]=mn-1e-5f;hi[3*i+k]=mx+1e-5f;cen[3*i+k]=(a+b+c)*(1.0f/3.0f);}
            order[i]=i;}
        next=0;build(0,N,0);nodeCount=next.load();
    }
    static float area(const float* a,const float* b){float x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];return x*y+y*z+z*x;}
    int build(int b,int e,int depth){
        CNode n; float clo[3],chi[3];
        float nlo[3],nhi[3];
        for(int k=0;k<3;k++){nlo[k]=clo[k]=1e30f;nhi[k]=chi[k]=-1e30f;}
        for(int i=b;i<e;i++){int t=order[i];for(int k=0;k<3;k++){
            nlo[k]=std::min(nlo[k],lo[3*t+k]);nhi[k]=std::max(nhi[k],hi[3*t+k]);
            clo[k]=std::min(clo[k],cen[3*t+k]);chi[k]=std::max(chi[k],cen[3*t+k]);}}
        n.lo=make_float4(nlo[0],nlo[1],nlo[2],0.f);
        n.hi=make_float4(nhi[0],nhi[1],nhi[2],0.f);
        int start=b,count=e-b;
        int id=next++;nodes[id]=n;
        int cnt=e-b;if(cnt<=3||depth>=60){ nodes[id].lo.w=fbits((unsigned)start); nodes[id].hi.w=fbits((unsigned)count); return id; }
        float best=1e30f;int bestAxis=-1,bestBin=0;
        for(int k=0;k<3;k++){
            float ext=chi[k]-clo[k];if(ext<1e-9f)continue;
            int bc[BINS]={};float blo[BINS][3],bhi[BINS][3];
            for(int j=0;j<BINS;j++)for(int q=0;q<3;q++){blo[j][q]=1e30f;bhi[j][q]=-1e30f;}
            float scale=BINS/ext*(1-1e-6f);
            for(int i=b;i<e;i++){int t=order[i];int j=std::min(BINS-1,int((cen[3*t+k]-clo[k])*scale));
                bc[j]++;for(int q=0;q<3;q++){blo[j][q]=std::min(blo[j][q],lo[3*t+q]);bhi[j][q]=std::max(bhi[j][q],hi[3*t+q]);}}
            float rarea[BINS];int rcnt[BINS];float alo[3]={1e30f,1e30f,1e30f},ahi[3]={-1e30f,-1e30f,-1e30f};int ac=0;
            for(int j=BINS-1;j>0;j--){ac+=bc[j];for(int q=0;q<3;q++){alo[q]=std::min(alo[q],blo[j][q]);ahi[q]=std::max(ahi[q],bhi[j][q]);}
                rcnt[j]=ac;rarea[j]=ac?area(alo,ahi):0;}
            for(int q=0;q<3;q++){alo[q]=1e30f;ahi[q]=-1e30f;}ac=0;
            for(int j=1;j<BINS;j++){ac+=bc[j-1];for(int q=0;q<3;q++){alo[q]=std::min(alo[q],blo[j-1][q]);ahi[q]=std::max(ahi[q],bhi[j-1][q]);}
                if(!ac||!rcnt[j])continue;float c=area(alo,ahi)*ac+rarea[j]*rcnt[j];
                if(c<best){best=c;bestAxis=k;bestBin=j;}}
        }
        float parentArea=area(nlo,nhi);
        float splitCost=CT+(parentArea>0?best/parentArea:float(cnt));
        if(cnt<=LEAF&&float(cnt)<=splitCost){ nodes[id].lo.w=fbits((unsigned)start); nodes[id].hi.w=fbits((unsigned)count); return id; }
        int mid=-1;
        if(bestAxis>=0){
            int k=bestAxis;float ext=chi[k]-clo[k],scale=BINS/ext*(1-1e-6f),c0=clo[k];
            mid=int(std::partition(order.begin()+b,order.begin()+e,[&](int t){return std::min(BINS-1,int((cen[3*t+k]-c0)*scale))<bestBin;})-order.begin());
        }
        if(mid<=b||mid>=e){
            if(cnt<=15){ nodes[id].lo.w=fbits((unsigned)start); nodes[id].hi.w=fbits((unsigned)count); return id; }
            int axis=0;for(int k=1;k<3;k++)if(chi[k]-clo[k]>chi[axis]-clo[axis])axis=k;
            mid=(b+e)/2;std::nth_element(order.begin()+b,order.begin()+mid,order.begin()+e,[&](int x,int y){return cen[3*x+axis]<cen[3*y+axis];});
        }
        int l,r;
        if(depth<PAR_DEPTH&&cnt>BUILD_THRESH){std::thread th([&]{l=build(b,mid,depth+1);});r=build(mid,e,depth+1);th.join();}
        else{l=build(b,mid,depth+1);r=build(mid,e,depth+1);}
        nodes[id].lo.w=fbits((unsigned)l);
        nodes[id].hi.w=fbits((unsigned)r|0x80000000u);
        return id;
    }
};

static CNode* d_nodes = nullptr;
static ETri* d_etris = nullptr;
static CNode* h_nodes = nullptr;
static ETri* h_etris = nullptr;
static size_t capNodes = 0, capTris = 0;

static void ck(cudaError_t e, const char* what){
    if(e!=cudaSuccess){fprintf(stderr,"solution %s: %s\n",what,cudaGetErrorString(e));exit(2);}
}

static void grow(size_t needTris){
    if(needTris<=capTris) return;
    size_t nt = needTris*2+1024;
    if(d_etris){cudaFree(d_etris);d_etris=nullptr;}
    if(h_etris){cudaFreeHost(h_etris);h_etris=nullptr;}
    if(d_nodes){cudaFree(d_nodes);d_nodes=nullptr;}
    if(h_nodes){cudaFreeHost(h_nodes);h_nodes=nullptr;}
    capTris = nt; capNodes = 2*nt+8;
    ck(cudaMalloc(&d_etris, capTris*sizeof(ETri)),"malloc etris");
    ck(cudaMalloc(&d_nodes, capNodes*sizeof(CNode)),"malloc nodes");
    ck(cudaMallocHost((void**)&h_etris, capTris*sizeof(ETri)),"pin etris");
    ck(cudaMallocHost((void**)&h_nodes, capNodes*sizeof(CNode)),"pin nodes");
}

void init(int max_triangles, int max_pixels, int max_samples){
    grow(size_t(max_triangles)+1);
}

struct Query {
    const CNode* __restrict__ nodes;
    const ETri* __restrict__ tris;

    __device__ inline bool intersect2(const ETri& t, const Ray<float>& r, float limit, float& distance) const {
        V<float> a(t.a.x,t.a.y,t.a.z), e1(t.b.x,t.b.y,t.b.z), e2(t.c.x,t.c.y,t.c.z);
        V<float> p=r.d.cross(e2);float det=e1.dot(p);
        if(fabsf(det)<1e-10f)return false;
        float inv=1.f/det;V<float> s=r.o-a;float u=s.dot(p)*inv;
        if(u<0.f||u>1.f)return false;
        V<float> q=s.cross(e1);float v=r.d.dot(q)*inv;
        if(v<0.f||u+v>1.f)return false;
        float d=e2.dot(q)*inv;
        if(d<=0.0002f||d>=limit)return false;
        distance=d;return true;
    }

    __device__ inline bool boxFast(const CNode& n, const Ray<float>& r, const float3& invd, float tmax, float& tnear) const {
        float a = 0.0002f, b = tmax;
        float t1 = (n.lo.x - r.o.x)*invd.x, t2 = (n.hi.x - r.o.x)*invd.x;
        a = fmaxf(a, fminf(t1,t2)); b = fminf(b, fmaxf(t1,t2));
        t1 = (n.lo.y - r.o.y)*invd.y; t2 = (n.hi.y - r.o.y)*invd.y;
        a = fmaxf(a, fminf(t1,t2)); b = fminf(b, fmaxf(t1,t2));
        t1 = (n.lo.z - r.o.z)*invd.z; t2 = (n.hi.z - r.o.z)*invd.z;
        a = fmaxf(a, fminf(t1,t2)); b = fminf(b, fmaxf(t1,t2));
        tnear = a;
        return a <= b;
    }
    __device__ inline bool boxSlow(const CNode& n, const Ray<float>& r, float tmax, float& tnear) const {
        float a = 0.0002f, b = tmax;
        if(r.d.x==0.0f){ if(r.o.x<n.lo.x||r.o.x>n.hi.x) return false; }
        else { float t1=(n.lo.x-r.o.x)/r.d.x, t2=(n.hi.x-r.o.x)/r.d.x; a=fmaxf(a,fminf(t1,t2)); b=fminf(b,fmaxf(t1,t2)); if(a>b) return false; }
        if(r.d.y==0.0f){ if(r.o.y<n.lo.y||r.o.y>n.hi.y) return false; }
        else { float t1=(n.lo.y-r.o.y)/r.d.y, t2=(n.hi.y-r.o.y)/r.d.y; a=fmaxf(a,fminf(t1,t2)); b=fminf(b,fmaxf(t1,t2)); if(a>b) return false; }
        if(r.d.z==0.0f){ if(r.o.z<n.lo.z||r.o.z>n.hi.z) return false; }
        else { float t1=(n.lo.z-r.o.z)/r.d.z, t2=(n.hi.z-r.o.z)/r.d.z; a=fmaxf(a,fminf(t1,t2)); b=fminf(b,fmaxf(t1,t2)); if(a>b) return false; }
        tnear=a; return true;
    }

    template<bool SLOW>
    __device__ inline bool boxT(const CNode& n, const Ray<float>& r, const float3& invd, float tmax, float& tnear) const {
        if constexpr (SLOW) return boxSlow(n,r,tmax,tnear);
        else return boxFast(n,r,invd,tmax,tnear);
    }
    template<bool SLOW>
    __device__ Hit<float> closestT(Ray<float> r, float limit) const {
        float3 invd = make_float3(1.0f/r.d.x, 1.0f/r.d.y, 1.0f/r.d.z);
        float best = limit; int bestId = -1;
        int stackRef[64]; float stackNear[64]; int sp = 0;
        CNode n = nodes[0];
        while(true){
            unsigned hw = __float_as_uint(n.hi.w);
            if(hw & 0x80000000u){
                int left = (int)__float_as_uint(n.lo.w);
                int right = (int)(hw & 0x7fffffffu);
                CNode L = nodes[left], R = nodes[right];
                float nL=0,nR=0;
                bool hL = boxT<SLOW>(L,r,invd,best,nL);
                bool hR = boxT<SLOW>(R,r,invd,best,nR);
                if(hL&&hR){
                    if(nL<=nR){ stackRef[sp]=right; stackNear[sp]=nR; sp++; n=L; }
                    else { stackRef[sp]=left; stackNear[sp]=nL; sp++; n=R; }
                } else if(hL){ n=L; }
                else if(hR){ n=R; }
                else {
                    bool found=false;
                    while(sp>0){ sp--; if(best<stackNear[sp]) continue; n=nodes[stackRef[sp]]; found=true; break; }
                    if(!found) break;
                }
            } else {
                int start = (int)__float_as_uint(n.lo.w);
                int count = (int)hw;
                for(int i=0;i<count;i++){ float d;
                    if(intersect2(tris[start+i],r,best,d)){ best=d; bestId=start+i; } }
                bool found=false;
                while(sp>0){ sp--; if(best<stackNear[sp]) continue; n=nodes[stackRef[sp]]; found=true; break; }
                if(!found) break;
            }
        }
        return Hit<float>{best,bestId};
    }
    __device__ Hit<float> closest(Ray<float> r, float limit) const {
        if((r.d.x==0.0f)||(r.d.y==0.0f)||(r.d.z==0.0f)) return closestT<true>(r,limit);
        return closestT<false>(r,limit);
    }

    template<bool SLOW>
    __device__ bool blockedT(Ray<float> r, float limit) const {
        float3 invd = make_float3(1.0f/r.d.x, 1.0f/r.d.y, 1.0f/r.d.z);
        int stack[64]; int sp = 0;
        CNode n = nodes[0];
        while(true){
            unsigned hw = __float_as_uint(n.hi.w);
            if(hw & 0x80000000u){
                int left = (int)__float_as_uint(n.lo.w);
                int right = (int)(hw & 0x7fffffffu);
                CNode L = nodes[left], R = nodes[right];
                float nL=0,nR=0;
                bool hL = boxT<SLOW>(L,r,invd,limit,nL);
                bool hR = boxT<SLOW>(R,r,invd,limit,nR);
                if(hL&&hR){
                    if(nL<=nR){ stack[sp++]=right; n=L; }
                    else { stack[sp++]=left; n=R; }
                } else if(hL){ n=L; }
                else if(hR){ n=R; }
                else {
                    if(sp==0) return false;
                    n=nodes[stack[--sp]];
                }
            } else {
                int start = (int)__float_as_uint(n.lo.w);
                int count = (int)hw;
                for(int i=0;i<count;i++){ float d;
                    if(intersect2(tris[start+i],r,limit,d)) return true; }
                if(sp==0) return false;
                n=nodes[stack[--sp]];
            }
        }
    }
    __device__ bool blocked(Ray<float> r, float limit) const {
        if((r.d.x==0.0f)||(r.d.y==0.0f)||(r.d.z==0.0f)) return blockedT<true>(r,limit);
        return blockedT<false>(r,limit);
    }
};

// Radiance mirroring render_math.cuh exactly, but reading the expanded triangle
// (precomputed edges + unit normal) instead of recomputing them per hit.
__device__ V<float> radiance2(const Scene& s, int pixel, int sid, Query& q){
    Ray<float> r=camera<float>(s,pixel,sid);
    V<float> result, through(1.f,1.f,1.f);
    for(int depth=0;depth<s.max_depth;depth++){
        Hit<float> hit=q.closest(r,1e20f);
        if(hit.id<0){result=result+through*sky(r.d);break;}
        const ETri& t=q.tris[hit.id];
        V<float> n(t.d.x,t.d.y,t.d.z);
        if(n.dot(r.d)>0.f)n=n*(-1.f);
        V<float> p=r.o+r.d*hit.t+n*0.001f;
        V<float> l=V<float>(s.light).unit();
        float cosine=n.dot(l);if(cosine<0.f)cosine=0.f;
        float visible=cosine>0.f&&!q.blocked({p,l},1e20f)?1.f:0.f;
        int open=0;
        V<float> axis=fabsf(n.z)<0.8f?V<float>(0,0,1):V<float>(0,1,0);
        V<float> tx=axis.cross(n).unit(),ty=n.cross(tx);
        for(int a=0;a<s.ao;a++){
            uint32_t key=s.seed+uint32_t(pixel)*0x9e3779b9u+uint32_t(sid)*0x85ebca6bu+uint32_t(depth)*0xc2b2ae35u+uint32_t(a)*0x27d4eb2du;
            float x=2.f*sample<float>(key^0x68bc21ebu)-1.f,y=2.f*sample<float>(key^0x02e5be93u)-1.f;
            float z=0.25f+0.75f*sample<float>(key^0x967a889bu);
            V<float> dir=(tx*x+ty*y+n*z).unit();
            open+=!q.blocked({p,dir},s.ao_radius);
        }
        float ambient=s.ao?float(open)/float(s.ao):1.f;
        float value=0.08f+0.20f*ambient+0.72f*cosine*visible;
        V<float> color(t.b.w,t.c.w,t.d.w);
        result=result+through*color*(value*(1.f-t.a.w));
        through=through*t.a.w;
        if(t.a.w==0.f)break;
        r={p,(r.d-n*(2.f*r.d.dot(n))).unit()};
    }
    return result;
}

__global__ void __launch_bounds__(256,5) renderKernel(Scene s, const CNode* __restrict__ nodes, const ETri* __restrict__ tris,
                             float* __restrict__ out, int p0, int ppb, int np){
    __shared__ float sbuf[256*3];
    int tid = threadIdx.x;
    int spp = s.spp;
    int q = tid / spp;
    int sid = tid - q*spp;
    int p = p0 + blockIdx.x*ppb + q;
    float cx=0.f, cy=0.f, cz=0.f;
    if(q<ppb && p<np){
        Query query{nodes,tris};
        V<float> c = radiance2(s,p,sid,query);
        cx=c.x; cy=c.y; cz=c.z;
    }
    sbuf[3*tid+0]=cx; sbuf[3*tid+1]=cy; sbuf[3*tid+2]=cz;
    __syncthreads();
    if(tid<ppb){
        int pp = p0 + blockIdx.x*ppb + tid;
        if(pp<np){
            float sr=0.f,sg=0.f,sb=0.f;
            int base = tid*spp*3;
            for(int j=0;j<spp;j++){ sr+=sbuf[base+3*j]; sg+=sbuf[base+3*j+1]; sb+=sbuf[base+3*j+2]; }
            float f=(float)spp;
            out[3*size_t(pp)+0]=sr/f; out[3*size_t(pp)+1]=sg/f; out[3*size_t(pp)+2]=sb/f;
        }
    }
}

template<class F> static void parfor(int n, int minTask, F&& f){
    int T = std::min(12, std::max(1, n/minTask));
    if(T<=1){ f(0,n); return; }
    std::thread ths[12]; int cnt=0;
    for(int t=0;t<T;t++){
        int a=(int)((long long)n*t/T), b=(int)((long long)n*(t+1)/T);
        ths[cnt++]=std::thread([&,a,b]{f(a,b);});
    }
    for(int t=0;t<cnt;t++) ths[t].join();
}

void render(const Scene& s, float* out){
#ifdef DEV_TIMING
    double t0=devNow();
#endif
    int N = s.triangle_count;
    grow(size_t(N)+1);
    Builder tree(s, h_nodes);
    int nc = tree.nodeCount;
#ifdef DEV_TIMING
    double t1=devNow();
#endif
    ck(cudaMemcpyAsync(d_nodes,h_nodes,size_t(nc)*sizeof(CNode),cudaMemcpyHostToDevice,0),"copy nodes");
    parfor(N, 16384, [&](int a,int b){
        for(int i=a;i<b;i++){
            const Triangle& src = s.triangles[tree.order[i]];
            ETri dst;
            float e1[3],e2[3],n[3];
            for(int k=0;k<3;k++){ e1[k]=src.v1[k]-src.v0[k]; e2[k]=src.v2[k]-src.v0[k]; }
            n[0]=e1[1]*e2[2]-e1[2]*e2[1];
            n[1]=e1[2]*e2[0]-e1[0]*e2[2];
            n[2]=e1[0]*e2[1]-e1[1]*e2[0];
            float dd=n[0]*n[0]+n[1]*n[1]+n[2]*n[2];
            float inv=1.0f/sqrtf(dd);
            n[0]*=inv; n[1]*=inv; n[2]*=inv;
            dst.a=make_float4(src.v0[0],src.v0[1],src.v0[2],src.mirror);
            dst.b=make_float4(e1[0],e1[1],e1[2],src.color[0]);
            dst.c=make_float4(e2[0],e2[1],e2[2],src.color[1]);
            dst.d=make_float4(n[0],n[1],n[2],src.color[2]);
            h_etris[i]=dst;
        }
    });
#ifdef DEV_TIMING
    double t2=devNow();
#endif
    ck(cudaMemcpyAsync(d_etris,h_etris,size_t(N)*sizeof(ETri),cudaMemcpyHostToDevice,0),"copy etris");
    Scene d=s; d.triangles=nullptr;
    int np = s.width*s.height;
    int spp = s.spp;
    int ppb = std::max(1, 256/spp);
    int block = ppb*spp;
    const long long CHUNK = 4*1024*1024;
    int ppc = (int)std::max<long long>(ppb, CHUNK/(long long)spp);
    for(int p0=0;p0<np;p0+=ppc){
        int p1 = std::min(np, p0+ppc);
        int blocks = (p1-p0+ppb-1)/ppb;
        renderKernel<<<blocks,block>>>(d, d_nodes, d_etris, out, p0, ppb, np);
    }
    ck(cudaGetLastError(),"launch");
#ifdef DEV_TIMING
    double t3=devNow();
    fprintf(stderr,"[dev] build=%.2f prep=%.2f submit=%.2f nodes=%d\n",t1-t0,t2-t1,t3-t2,nc);
#endif
}
