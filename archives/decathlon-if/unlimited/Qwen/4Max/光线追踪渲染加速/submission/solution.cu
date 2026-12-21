// Optimized CUDA ray tracer: binary BVH with child bounds stored in the parent,
// precomputed edges, branchless FMA slab test, one-thread-per-sample.
#define PAR_DEPTH 8
#include "bvh.hpp"
#include <cuda_runtime.h>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <mutex>
#include <condition_variable>

#ifndef TSTACK
#define TSTACK 64
#endif
#ifndef MINBLOCKS
#define MINBLOCKS 10
#endif
#ifndef TBLOCK
#define TBLOCK 128
#endif
#ifndef CHUNK
#define CHUNK (1<<22)
#endif
#ifndef POOL_N
#define POOL_N 12
#endif
#ifndef MBINS
#define MBINS 8
#endif
#ifndef FORCELEAF
#define FORCELEAF 4
#endif
#ifndef COOP
#define COOP 24
#endif

// 64-byte node: two child AABBs (already padded by 1e-5) plus two references.
// Leaf: r1 < 0, r0 = start, -r1 = count, b[0..5] = own bounds.
struct alignas(16) N64 { float b[12]; int r0, r1; int pad[2]; };

static float4* d_geom = nullptr;
static float4* d_shade = nullptr;
static N64*    d_nodes = nullptr;
static int2*   d_leaves = nullptr;
static float*  d_samples = nullptr;
static float4* h_geom = nullptr;
static float4* h_shade = nullptr;
static N64*    h_nodes = nullptr;
static int2*   h_leaves = nullptr;
static int g_ni = 0;
static int cap_tri = 0, cap_nodes = 0;
static size_t g_tile_px = 1;

static void ck(cudaError_t e){ if(e!=cudaSuccess){ fprintf(stderr,"solution: %s\n",cudaGetErrorString(e)); exit(2);} }

__device__ __forceinline__ V<float> v4(const float4& f){ return V<float>(f.x,f.y,f.z); }
__device__ __forceinline__ V<float> safe_inv(const V<float>& d){
    return V<float>(
        fabsf(d.x)>1e-30f ? 1.0f/d.x : copysignf(1e30f,d.x),
        fabsf(d.y)>1e-30f ? 1.0f/d.y : copysignf(1e30f,d.y),
        fabsf(d.z)>1e-30f ? 1.0f/d.z : copysignf(1e30f,d.z));
}
#ifndef BOXEARLY
#define BOXEARLY 0
#endif
// b[0..2]=lo, b[3..5]=hi (pre-padded on the host).
__device__ __forceinline__ bool boxTest(const float* b, const V<float>& oinv, const V<float>& invd, float tmin, float& near){
    float t1=fmaf(b[0],invd.x,oinv.x), t2=fmaf(b[3],invd.x,oinv.x);
    float a=fmaxf(0.0002f,fminf(t1,t2)), c=fminf(tmin,fmaxf(t1,t2));
    t1=fmaf(b[1],invd.y,oinv.y); t2=fmaf(b[4],invd.y,oinv.y);
    a=fmaxf(a,fminf(t1,t2)); c=fminf(c,fmaxf(t1,t2));
#if BOXEARLY
    if(a>c) return false;
#endif
    t1=fmaf(b[2],invd.z,oinv.z); t2=fmaf(b[5],invd.z,oinv.z);
    a=fmaxf(a,fminf(t1,t2)); c=fminf(c,fmaxf(t1,t2));
    near=a; return a<=c;
}

struct Query {
    const float4* __restrict__ geom;
    const float4* __restrict__ shade;
    const N64*    __restrict__ nodes;
    const int2*   __restrict__ leaves;
    int ni;
    __device__ __forceinline__ bool tri(int id, const Ray<float>& r, float limit, float& dist) const {
        V<float> a=v4(__ldg(&geom[3*id+0]));
        V<float> e1=v4(__ldg(&geom[3*id+1]));
        V<float> e2=v4(__ldg(&geom[3*id+2]));
        V<float> p=r.d.cross(e2); float det=e1.dot(p);
        if(fabsf(det)<1e-10f) return false;
        float inv=1.0f/det; V<float> s=r.o-a; float u=s.dot(p)*inv;
        if(u<0.0f||u>1.0f) return false;
        V<float> q=s.cross(e1); float v=r.d.dot(q)*inv;
        if(v<0.0f||u+v>1.0f) return false;
        float d=e2.dot(q)*inv;
        if(d<=0.0002f||d>=limit) return false;
        dist=d; return true;
    }
    template<bool ANY>
    __device__ Hit<float> trace(const Ray<float>& r, float limit, const float* rootb) const {
        float tmin=limit; int hitid=-1;
        V<float> o=r.o, invd=safe_inv(r.d);
        V<float> oinv(-o.x*invd.x,-o.y*invd.y,-o.z*invd.z);
        int stack[TSTACK]; int sp=0;
        { float nr; if(!boxTest(rootb,oinv,invd,tmin,nr)) return Hit<float>{tmin,hitid}; }
        // refs < ni address the dense internal-node array; refs >= ni are leaves.
        int pend=0;
        for(;;){
            if(pend>=ni){
                const int2 lf=__ldg(&leaves[pend-ni]);
                int start=lf.x, cnt=lf.y;
                for(int i=0;i<cnt;i++){
                    int id=start+i; float dist;
                    if(tri(id,r,tmin,dist)){ tmin=dist; hitid=id; if(ANY) return Hit<float>{tmin,hitid}; }
                }
                if(sp==0) break;
                pend=stack[--sp];
                continue;
            }
            const N64 n=nodes[pend];
            float nL,nR;
            bool hL=boxTest(n.b,oinv,invd,tmin,nL);
            bool hR=boxTest(n.b+6,oinv,invd,tmin,nR);
            if(hL&&hR){ if(nL<nR){ stack[sp++]=n.r1; pend=n.r0; } else { stack[sp++]=n.r0; pend=n.r1; } }
            else if(hL) pend=n.r0;
            else if(hR) pend=n.r1;
            else { if(sp==0) break; pend=stack[--sp]; }
        }
        return Hit<float>{tmin,hitid};
    }
    __device__ __forceinline__ Hit<float> closest(const Ray<float>& r,float limit,const float* rootb) const { return trace<false>(r,limit,rootb); }
    __device__ __forceinline__ bool blocked(const Ray<float>& r,float limit,const float* rootb) const { return trace<true>(r,limit,rootb).id>=0; }
};

__device__ V<float> radiance_opt(const Scene& s, int pixel, int sid, const Query& q, const float* rootb){
    Ray<float> r=camera<float>(s,pixel,sid);
    V<float> result, through(1,1,1);
    V<float> l=V<float>(s.light).unit();
    for(int depth=0;depth<s.max_depth;depth++){
        Hit<float> hit=q.closest(r,1e20f,rootb);
        if(hit.id<0){ result=result+through*sky(r.d); break; }
        V<float> e1=v4(__ldg(&q.geom[3*hit.id+1]));
        V<float> e2=v4(__ldg(&q.geom[3*hit.id+2]));
        V<float> n=e1.cross(e2).unit();
        if(n.dot(r.d)>0) n=n*(-1.0f);
        V<float> p=r.o+r.d*hit.t+n*0.001f;
        float cosine=n.dot(l); if(cosine<0)cosine=0;
        float visible=(cosine>0 && !q.blocked(Ray<float>{p,l},1e20f,rootb))?1.0f:0.0f;
        int open=0;
        V<float> axis=fabsf(n.z)<0.8f?V<float>(0,0,1):V<float>(0,1,0);
        V<float> tx=axis.cross(n).unit(), ty=n.cross(tx);
        for(int a=0;a<s.ao;a++){
            uint32_t key=s.seed+uint32_t(pixel)*0x9e3779b9u+uint32_t(sid)*0x85ebca6bu+uint32_t(depth)*0xc2b2ae35u+uint32_t(a)*0x27d4eb2du;
            float x=2.0f*sample<float>(key^0x68bc21ebu)-1.0f, y=2.0f*sample<float>(key^0x02e5be93u)-1.0f;
            float z=0.25f+0.75f*sample<float>(key^0x967a889bu);
            V<float> dir=(tx*x+ty*y+n*z).unit();
            open+=!q.blocked(Ray<float>{p,dir},s.ao_radius,rootb);
        }
        float ambient=s.ao?float(open)/float(s.ao):1.0f;
        float value=0.08f+0.20f*ambient+0.72f*cosine*visible;
        float4 sh=__ldg(&q.shade[hit.id]);
        V<float> color(sh.x,sh.y,sh.z); float mirror=sh.w;
        result=result+through*color*(value*(1.0f-mirror));
        through=through*mirror;
        if(mirror==0.0f) break;
        r=Ray<float>{p,(r.d-n*(2.0f*r.d.dot(n))).unit()};
    }
    return result;
}

__global__ void __launch_bounds__(TBLOCK,MINBLOCKS) trace_kernel(Scene s, const float4* __restrict__ geom, const float4* __restrict__ shade,
                             const N64* __restrict__ nodes, const int2* __restrict__ leaves, int ni,
                             float* __restrict__ buf, int offset, int end, int bufbase, float4 rlo, float4 rhi){
    int i=offset+blockIdx.x*blockDim.x+threadIdx.x; if(i>=end) return;
    float rootb[6]={rlo.x,rlo.y,rlo.z,rhi.x,rhi.y,rhi.z};
    Query q{geom,shade,nodes,leaves,ni};
    V<float> c=radiance_opt(s,i/s.spp,i%s.spp,q,rootb);
    size_t o=3*(size_t)(i-bufbase);
    buf[o+0]=c.x; buf[o+1]=c.y; buf[o+2]=c.z;
}
// One warp per pixel: lanes read consecutive samples so loads coalesce.
__global__ void average_kernel(Scene s, const float* __restrict__ buf, float* __restrict__ out, int p0, int npt){
    int lp=(blockIdx.x*blockDim.x+threadIdx.x)>>5;
    int lane=threadIdx.x&31;
    if(lp>=npt) return;
    const float* src=buf+3*(size_t(lp)*s.spp);
    float r=0,g=0,b=0;
    for(int j=lane;j<s.spp;j+=32){ r+=src[3*j]; g+=src[3*j+1]; b+=src[3*j+2]; }
    for(int o=16;o;o>>=1){
        r+=__shfl_down_sync(0xffffffffu,r,o);
        g+=__shfl_down_sync(0xffffffffu,g,o);
        b+=__shfl_down_sync(0xffffffffu,b,o);
    }
    if(lane==0){
        float inv=1.0f/float(s.spp);
        size_t p=3*(size_t(p0+lp));
        out[p+0]=r*inv; out[p+1]=g*inv; out[p+2]=b*inv;
    }
}

// ---------------- persistent host worker pool ----------------
// Created in init(); workers block on the condition variable and do no work
// until render() hands them a job.
struct Pool {
    int nw=0;
    std::thread* th=nullptr;
    std::mutex mu;
    std::condition_variable cv;
    alignas(64) std::atomic<int> gen{0};
    alignas(64) std::atomic<int> left{0};
    void (*fn)(void*,int)=nullptr;
    void* arg=nullptr;
    bool stop=false;
    void start(int n){
        nw=n;
        if(n<=1) return;
        th=new std::thread[n-1];
        for(int i=1;i<n;i++) th[i-1]=std::thread([this,i]{ worker(i); });
    }
    void worker(int id){
        int mygen=0;
        bool first=true;
        for(;;){
            // Between jobs of one render() the gap is tiny: spin instead of sleeping.
            // The very first wait (and any long idle) goes straight to the condvar so
            // the thread is parked while init() returns.
            bool got=false;
            if(!first){
                for(int s=0;s<400000;s++){
                    if(gen.load(std::memory_order_acquire)!=mygen){ got=true; break; }
                }
            }
            first=false;
            if(!got){
                std::unique_lock<std::mutex> lk(mu);
                cv.wait(lk,[this,&mygen]{ return stop || gen.load(std::memory_order_acquire)!=mygen; });
                if(stop) return;
            }
            if(stop) return;
            mygen=gen.load(std::memory_order_relaxed);
            fn(arg,id);
            left.fetch_sub(1,std::memory_order_acq_rel);
        }
    }
    void run(void (*f)(void*,int), void* a){
        if(nw<=1){ f(a,0); return; }
        fn=f; arg=a;
        left.store(nw-1,std::memory_order_relaxed);
        { std::lock_guard<std::mutex> lk(mu); gen.fetch_add(1,std::memory_order_release); }
        cv.notify_all();
        f(a,0);
        while(left.load(std::memory_order_acquire)!=0){ }
    }
};
static Pool* g_pool=nullptr;

// ---------------- level-synchronous parallel binned-SAH builder ----------------
struct Prim { float lo[3], hi[3], cen[3]; };
struct BTask { int b, e, node; };
static Prim*  h_prim=nullptr;
static int*   h_order=nullptr;
static Node*  h_bnodes=nullptr;
static int*   h_perm=nullptr;
static BTask *h_ta=nullptr, *h_tb=nullptr;
static const Triangle* g_T=nullptr;
static int g_N=0, g_nn=0, g_ncur=0, g_depth=0;
static BTask *g_cur=nullptr, *g_nxt=nullptr;
static std::atomic<int> g_tidx{0}, g_nnext{0}, g_nextfree{1};

static inline float barea(const float* a,const float* b){
    float x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];return x*y+y*z+z*x;
}

static void prim_job(void*,int tid){
    int N=g_N, nw=POOL_N, chunk=(N+nw-1)/nw;
    int b=tid*chunk, e=std::min(N,b+chunk);
    for(int i=b;i<e;i++){
        const Triangle& t=g_T[i]; Prim& p=h_prim[i];
        for(int k=0;k<3;k++){
            float a=t.v0[k],bb=t.v1[k],c=t.v2[k];
            float l=std::min(a,std::min(bb,c)), h=std::max(a,std::max(bb,c));
            p.lo[k]=l; p.hi[k]=h; p.cen[k]=(l+h)*0.5f;
        }
        h_order[i]=i;
    }
}

struct Bins { int bc[3][MBINS]; float blo[3][MBINS][3], bhi[3][MBINS][3]; };

static void bins_init(Bins& B,int nb){
    for(int k=0;k<3;k++)for(int j=0;j<nb;j++){
        B.bc[k][j]=0;
        for(int q=0;q<3;q++){B.blo[k][j][q]=1e30f;B.bhi[k][j][q]=-1e30f;}
    }
}
#ifndef SMALLBINS
#define SMALLBINS 4
#endif
#ifndef SMALLCNT
#define SMALLCNT 64
#endif
static inline int bins_for(int cnt){ return cnt<=SMALLCNT?SMALLBINS:MBINS; }

// Shared tail: pick the SAH split, partition, emit children.
static void split_and_emit(int b,int e,int nid,int depth,const float* nlo,const float* nhi,
                           const float* clo,const float* chi,const Bins& B,int nb){
    int cnt=e-b;
    float best=1e30f; int bestAxis=-1,bestBin=0;
    for(int k=0;k<3;k++){
        float ext=chi[k]-clo[k]; if(ext<1e-9f) continue;
        float rarea[MBINS]; int rcnt[MBINS];
        float alo[3]={1e30f,1e30f,1e30f},ahi[3]={-1e30f,-1e30f,-1e30f}; int ac=0;
        for(int j=nb-1;j>0;j--){
            ac+=B.bc[k][j];
            for(int q=0;q<3;q++){alo[q]=std::min(alo[q],B.blo[k][j][q]);ahi[q]=std::max(ahi[q],B.bhi[k][j][q]);}
            rcnt[j]=ac; rarea[j]=ac?barea(alo,ahi):0;
        }
        for(int q=0;q<3;q++){alo[q]=1e30f;ahi[q]=-1e30f;} ac=0;
        for(int j=1;j<nb;j++){
            ac+=B.bc[k][j-1];
            for(int q=0;q<3;q++){alo[q]=std::min(alo[q],B.blo[k][j-1][q]);ahi[q]=std::max(ahi[q],B.bhi[k][j-1][q]);}
            if(!ac||!rcnt[j])continue;
            float c=barea(alo,ahi)*ac+rarea[j]*rcnt[j];
            if(c<best){best=c;bestAxis=k;bestBin=j;}
        }
    }
    float parentArea=barea(nlo,nhi);
    float splitCost=1.0f+(parentArea>0?best/parentArea:float(cnt));
    if(cnt<=8&&float(cnt)<=splitCost) return;
    int mid=-1;
    if(bestAxis>=0){
        int k=bestAxis; float ext=chi[k]-clo[k],scale=nb/ext*(1-1e-6f),c0=clo[k];
        mid=int(std::partition(h_order+b,h_order+e,[&](int t){
            return std::min(nb-1,int((h_prim[t].cen[k]-c0)*scale))<bestBin;})-h_order);
    }
    if(mid<=b||mid>=e){
        if(cnt<=16) return;
        int axis=0;for(int k=1;k<3;k++)if(chi[k]-clo[k]>chi[axis]-clo[axis])axis=k;
        mid=(b+e)/2;
        std::nth_element(h_order+b,h_order+mid,h_order+e,[&](int x,int y){return h_prim[x].cen[axis]<h_prim[y].cen[axis];});
    }
    int l=g_nextfree.fetch_add(2,std::memory_order_relaxed);
    h_bnodes[nid].left=l; h_bnodes[nid].right=l+1; h_bnodes[nid].count=0;
    int j=g_nnext.fetch_add(2,std::memory_order_relaxed);
    g_nxt[j].b=b; g_nxt[j].e=mid; g_nxt[j].node=l;
    g_nxt[j+1].b=mid; g_nxt[j+1].e=e; g_nxt[j+1].node=l+1;
}

#ifndef SMALLMED
#define SMALLMED 0
#endif
// Cheap median split for small nodes: skips the fixed cost of 3-axis binning.
static bool small_split(int b,int e,int nid,const float* clo,const float* chi){
    int cnt=e-b;
    int axis=0;for(int k=1;k<3;k++)if(chi[k]-clo[k]>chi[axis]-clo[axis])axis=k;
    if(chi[axis]-clo[axis]<1e-9f&&cnt<=16) return false;
    int mid=(b+e)/2;
    std::nth_element(h_order+b,h_order+mid,h_order+e,[&](int x,int y){return h_prim[x].cen[axis]<h_prim[y].cen[axis];});
    if(mid<=b||mid>=e) return false;
    int l=g_nextfree.fetch_add(2,std::memory_order_relaxed);
    h_bnodes[nid].left=l; h_bnodes[nid].right=l+1; h_bnodes[nid].count=0;
    int j=g_nnext.fetch_add(2,std::memory_order_relaxed);
    g_nxt[j].b=b; g_nxt[j].e=mid; g_nxt[j].node=l;
    g_nxt[j+1].b=mid; g_nxt[j+1].e=e; g_nxt[j+1].node=l+1;
    return true;
}

static void build_one(int b,int e,int nid,int depth){
    float clo[3],chi[3];
    for(int k=0;k<3;k++){clo[k]=1e30f;chi[k]=-1e30f;}
    for(int i=b;i<e;i++){
        const Prim& p=h_prim[h_order[i]];
        for(int k=0;k<3;k++){
            clo[k]=std::min(clo[k],p.cen[k]); chi[k]=std::max(chi[k],p.cen[k]);
        }
    }
    Node n{};
    n.start=b;n.count=e-b;n.left=n.right=-1;
    int cnt=e-b;
    if(cnt<=FORCELEAF||depth>=60){
        for(int k=0;k<3;k++){n.lo[k]=1e30f;n.hi[k]=-1e30f;}
        for(int i=b;i<e;i++){
            const Prim& p=h_prim[h_order[i]];
            for(int k=0;k<3;k++){n.lo[k]=std::min(n.lo[k],p.lo[k]);n.hi[k]=std::max(n.hi[k],p.hi[k]);}
        }
        h_bnodes[nid]=n;
        return;
    }
    if(cnt<=SMALLMED){
        for(int k=0;k<3;k++){n.lo[k]=1e30f;n.hi[k]=-1e30f;}
        for(int i=b;i<e;i++){
            const Prim& p=h_prim[h_order[i]];
            for(int k=0;k<3;k++){n.lo[k]=std::min(n.lo[k],p.lo[k]);n.hi[k]=std::max(n.hi[k],p.hi[k]);}
        }
        h_bnodes[nid]=n;
        small_split(b,e,nid,clo,chi);
        return;
    }
    int nb=bins_for(cnt);
    Bins B; bins_init(B,nb);
    float scale[3];
    for(int k=0;k<3;k++){
        float ext=chi[k]-clo[k];
        scale[k]=ext<1e-9f?0.0f:nb/ext*(1-1e-6f);
    }
    // One pass over the range updates all three axes' bins.
    for(int i=b;i<e;i++){
        const Prim& p=h_prim[h_order[i]];
        for(int k=0;k<3;k++){
            int j=std::min(nb-1,int((p.cen[k]-clo[k])*scale[k]));
            B.bc[k][j]++;
            for(int q=0;q<3;q++){
                B.blo[k][j][q]=std::min(B.blo[k][j][q],p.lo[q]);
                B.bhi[k][j][q]=std::max(B.bhi[k][j][q],p.hi[q]);
            }
        }
    }
    // Every primitive lands in some bin, so the union of bin bounds is the node bound.
    for(int k=0;k<3;k++){n.lo[k]=1e30f;n.hi[k]=-1e30f;}
    for(int j=0;j<nb;j++){
        if(!B.bc[0][j]) continue;
        for(int k=0;k<3;k++){n.lo[k]=std::min(n.lo[k],B.blo[0][j][k]);n.hi[k]=std::max(n.hi[k],B.bhi[0][j][k]);}
    }
    h_bnodes[nid]=n;
    split_and_emit(b,e,nid,depth,n.lo,n.hi,clo,chi,B,nb);
}

// ---- cooperative mode: few large nodes, all workers split each node's range ----
struct PartBin { float clo[3],chi[3],nlo[3],nhi[3]; Bins B; };
static PartBin* h_part=nullptr;

static void coop_bounds(void*,int){
    int nt=g_ncur, nw=POOL_N, total=nt*nw;
    for(;;){
        int it=g_tidx.fetch_add(1,std::memory_order_relaxed);
        if(it>=total) break;
        int t=it/nw, c=it%nw;
        BTask tk=g_cur[t];
        int cnt=tk.e-tk.b, cs=(cnt+nw-1)/nw;
        int b=tk.b+c*cs, e=std::min(tk.e,b+cs);
        PartBin& P=h_part[t*nw+c];
        for(int k=0;k<3;k++){P.clo[k]=1e30f;P.chi[k]=-1e30f;P.nlo[k]=1e30f;P.nhi[k]=-1e30f;}
        for(int i=b;i<e;i++){
            const Prim& p=h_prim[h_order[i]];
            for(int k=0;k<3;k++){
                P.clo[k]=std::min(P.clo[k],p.cen[k]); P.chi[k]=std::max(P.chi[k],p.cen[k]);
                P.nlo[k]=std::min(P.nlo[k],p.lo[k]);  P.nhi[k]=std::max(P.nhi[k],p.hi[k]);
            }
        }
    }
}

static void coop_bin(void*,int){
    int nt=g_ncur, nw=POOL_N, total=nt*nw;
    for(;;){
        int it=g_tidx.fetch_add(1,std::memory_order_relaxed);
        if(it>=total) break;
        int t=it/nw, c=it%nw;
        BTask tk=g_cur[t];
        PartBin& P=h_part[t*nw+c];
        float clo[3],chi[3];
        for(int k=0;k<3;k++){clo[k]=1e30f;chi[k]=-1e30f;}
        for(int q=0;q<nw;q++){
            const PartBin& Q=h_part[t*nw+q];
            for(int k=0;k<3;k++){clo[k]=std::min(clo[k],Q.clo[k]);chi[k]=std::max(chi[k],Q.chi[k]);}
        }
        int cnt=tk.e-tk.b, cs=(cnt+nw-1)/nw;
        int nb=bins_for(cnt);
        bins_init(P.B,nb);
        int b=tk.b+c*cs, e=std::min(tk.e,b+cs);
        float scale[3];
        for(int k=0;k<3;k++){
            float ext=chi[k]-clo[k];
            scale[k]=ext<1e-9f?0.0f:nb/ext*(1-1e-6f);
        }
        for(int i=b;i<e;i++){
            const Prim& p=h_prim[h_order[i]];
            for(int k=0;k<3;k++){
                int j=std::min(nb-1,int((p.cen[k]-clo[k])*scale[k]));
                P.B.bc[k][j]++;
                for(int q=0;q<3;q++){
                    P.B.blo[k][j][q]=std::min(P.B.blo[k][j][q],p.lo[q]);
                    P.B.bhi[k][j][q]=std::max(P.B.bhi[k][j][q],p.hi[q]);
                }
            }
        }
    }
}

static void coop_finish(void*,int){
    int nt=g_ncur, nw=POOL_N, depth=g_depth;
    for(;;){
        int t=g_tidx.fetch_add(1,std::memory_order_relaxed);
        if(t>=nt) break;
        BTask tk=g_cur[t];
        int b=tk.b,e=tk.e,nid=tk.node,cnt=e-b;
        float clo[3],chi[3],nlo[3],nhi[3];
        for(int k=0;k<3;k++){clo[k]=nlo[k]=1e30f;chi[k]=nhi[k]=-1e30f;}
        int nb=bins_for(cnt);
        Bins B; bins_init(B,nb);
        for(int q=0;q<nw;q++){
            const PartBin& Q=h_part[t*nw+q];
            for(int k=0;k<3;k++){
                clo[k]=std::min(clo[k],Q.clo[k]); chi[k]=std::max(chi[k],Q.chi[k]);
                nlo[k]=std::min(nlo[k],Q.nlo[k]); nhi[k]=std::max(nhi[k],Q.nhi[k]);
                for(int j=0;j<nb;j++){
                    B.bc[k][j]+=Q.B.bc[k][j];
                    for(int z=0;z<3;z++){
                        B.blo[k][j][z]=std::min(B.blo[k][j][z],Q.B.blo[k][j][z]);
                        B.bhi[k][j][z]=std::max(B.bhi[k][j][z],Q.B.bhi[k][j][z]);
                    }
                }
            }
        }
        Node n{};
        for(int k=0;k<3;k++){n.lo[k]=nlo[k];n.hi[k]=nhi[k];}
        n.start=b;n.count=cnt;n.left=n.right=-1;
        h_bnodes[nid]=n;
        if(cnt<=FORCELEAF||depth>=60) continue;
        if(cnt<=SMALLMED){ small_split(b,e,nid,clo,chi); continue; }
        split_and_emit(b,e,nid,depth,nlo,nhi,clo,chi,B,nb);
    }
}

static void build_level(void*,int){
    int nt=g_ncur, depth=g_depth;
    int batch=nt/(POOL_N*16); if(batch<1) batch=1;
    for(;;){
        int i=g_tidx.fetch_add(batch,std::memory_order_relaxed);
        if(i>=nt) break;
        int end=std::min(nt,i+batch);
        for(;i<end;i++){ BTask t=g_cur[i]; build_one(t.b,t.e,t.node,depth); }
    }
}

#ifndef DFSORDER
#define DFSORDER 0
#endif
// Internal nodes are packed densely first; leaves follow in a compact 8-byte array.
static void dfs_perm(){
    int nn=g_nn, ni=0;
    for(int i=0;i<nn;i++) if(h_bnodes[i].count==0) ni++;
    g_ni=ni;
    if(DFSORDER){
        int st[128]; int sp=0;
        int ci=0, cl=ni;
        st[sp++]=0;
        while(sp){
            int i=st[--sp];
            const Node& n=h_bnodes[i];
            if(n.count==0){ h_perm[i]=ci++; st[sp++]=n.right; st[sp++]=n.left; }
            else h_perm[i]=cl++;
        }
    } else {
        int ci=0, cl=ni;
        for(int i=0;i<nn;i++){
            if(h_bnodes[i].count==0) h_perm[i]=ci++;
            else h_perm[i]=cl++;
        }
    }
}

static void pack_job(void*,int tid){
    int nw=POOL_N;
    {
        int N=g_N, chunk=(N+nw-1)/nw, b=tid*chunk, e=std::min(N,b+chunk);
        for(int j=b;j<e;j++){
            int id=h_order[j]; const Triangle& t=g_T[id];
            h_geom[3*j+0]=make_float4(t.v0[0],t.v0[1],t.v0[2],0);
            h_geom[3*j+1]=make_float4(t.v1[0]-t.v0[0],t.v1[1]-t.v0[1],t.v1[2]-t.v0[2],0);
            h_geom[3*j+2]=make_float4(t.v2[0]-t.v0[0],t.v2[1]-t.v0[1],t.v2[2]-t.v0[2],0);
            h_shade[j]=make_float4(t.color[0],t.color[1],t.color[2],t.mirror);
        }
    }
    {
        int nn=g_nn, chunk=(nn+nw-1)/nw, b=tid*chunk, e=std::min(nn,b+chunk);
        for(int i=b;i<e;i++){
            const Node& src=h_bnodes[i];
            if(src.count>0){
                h_leaves[h_perm[i]-g_ni]=make_int2(src.start,src.count);
            } else {
                N64& dst=h_nodes[h_perm[i]];
                const Node& L=h_bnodes[src.left]; const Node& R=h_bnodes[src.right];
                for(int k=0;k<3;k++){
                    dst.b[k]=L.lo[k]-1e-5f;   dst.b[3+k]=L.hi[k]+1e-5f;
                    dst.b[6+k]=R.lo[k]-1e-5f; dst.b[9+k]=R.hi[k]+1e-5f;
                }
                dst.r0=h_perm[src.left]; dst.r1=h_perm[src.right];
                dst.pad[0]=0; dst.pad[1]=0;
            }
        }
    }
}

void init(int max_triangles, int max_pixels, int max_samples){
    cap_tri=max_triangles; cap_nodes=2*max_triangles+1;
    ck(cudaMalloc(&d_geom, size_t(3)*cap_tri*sizeof(float4)));
    ck(cudaMalloc(&d_shade, size_t(cap_tri)*sizeof(float4)));
    ck(cudaMalloc(&d_nodes, size_t(cap_nodes)*sizeof(N64)));
    ck(cudaMalloc(&d_leaves, size_t(cap_nodes)*sizeof(int2)));
    // Sample staging buffer: cap it so extreme resolutions still fit in VRAM;
    // render() then walks the image in pixel tiles.
    size_t need=size_t(max_pixels)*max_samples*3*sizeof(float);
    size_t freeb=0,totalb=0; cudaMemGetInfo(&freeb,&totalb);
    size_t budget=freeb/2;
    size_t row=size_t(max_samples)*3*sizeof(float);
    size_t alloc=need<budget?need:budget;
    if(alloc<row) alloc=row;
    ck(cudaMalloc(&d_samples,alloc));
    g_tile_px=alloc/row; if(g_tile_px<1) g_tile_px=1;
    ck(cudaMallocHost(&h_geom, size_t(3)*cap_tri*sizeof(float4)));
    ck(cudaMallocHost(&h_shade, size_t(cap_tri)*sizeof(float4)));
    ck(cudaMallocHost(&h_nodes, size_t(cap_nodes)*sizeof(N64)));
    ck(cudaMallocHost(&h_leaves, size_t(cap_nodes)*sizeof(int2)));
    h_prim=(Prim*)malloc(size_t(cap_tri)*sizeof(Prim));
    h_order=(int*)malloc(size_t(cap_tri)*sizeof(int));
    h_bnodes=(Node*)malloc(size_t(cap_nodes)*sizeof(Node));
    h_perm=(int*)malloc(size_t(cap_nodes)*sizeof(int));
    h_ta=(BTask*)malloc(size_t(cap_nodes)*sizeof(BTask));
    h_tb=(BTask*)malloc(size_t(cap_nodes)*sizeof(BTask));
    h_part=(PartBin*)malloc(size_t(COOP)*POOL_N*sizeof(PartBin));
    if(!h_prim||!h_order||!h_bnodes||!h_perm||!h_ta||!h_tb||!h_part){ fprintf(stderr,"solution: host alloc failed\n"); exit(2); }
    // Commit every scratch page now so render() never pays a first-touch fault.
    memset(h_prim,0,size_t(cap_tri)*sizeof(Prim));
    memset(h_order,0,size_t(cap_tri)*sizeof(int));
    memset(h_bnodes,0,size_t(cap_nodes)*sizeof(Node));
    memset(h_perm,0,size_t(cap_nodes)*sizeof(int));
    memset(h_ta,0,size_t(cap_nodes)*sizeof(BTask));
    memset(h_tb,0,size_t(cap_nodes)*sizeof(BTask));
    memset(h_part,0,size_t(COOP)*POOL_N*sizeof(PartBin));
    if(!g_pool){ g_pool=new Pool(); g_pool->start(POOL_N); }
}

void render(const Scene& s, float* device_rgb){
    g_T=s.triangles; g_N=s.triangle_count;
    g_pool->run(prim_job,nullptr);
    g_nextfree.store(1,std::memory_order_relaxed);
    g_cur=h_ta; g_nxt=h_tb; g_ncur=1;
    h_ta[0].b=0; h_ta[0].e=g_N; h_ta[0].node=0;
    for(int depth=0; g_ncur>0; depth++){
        g_depth=depth;
        g_nnext.store(0,std::memory_order_relaxed);
        long long work=0;
        if(g_ncur<COOP){ for(int q=0;q<g_ncur;q++) work+=g_cur[q].e-g_cur[q].b; }
        if(g_ncur<COOP&&work>=100000){
            g_tidx.store(0,std::memory_order_relaxed); g_pool->run(coop_bounds,nullptr);
            g_tidx.store(0,std::memory_order_relaxed); g_pool->run(coop_bin,nullptr);
            g_tidx.store(0,std::memory_order_relaxed); g_pool->run(coop_finish,nullptr);
        } else {
            g_tidx.store(0,std::memory_order_relaxed);
            g_pool->run(build_level,nullptr);
        }
        int got=g_nnext.load(std::memory_order_relaxed);
        if(got==0) break;
        BTask* tmp=g_cur; g_cur=g_nxt; g_nxt=tmp;
        g_ncur=got;
    }
    g_nn=g_nextfree.load(std::memory_order_relaxed);
    dfs_perm();
    g_pool->run(pack_job,nullptr);
    int N=g_N, nn=g_nn, ni=g_ni;
    ck(cudaMemcpyAsync(d_geom,h_geom,size_t(3)*N*sizeof(float4),cudaMemcpyHostToDevice,0));
    ck(cudaMemcpyAsync(d_shade,h_shade,size_t(N)*sizeof(float4),cudaMemcpyHostToDevice,0));
    ck(cudaMemcpyAsync(d_nodes,h_nodes,size_t(ni)*sizeof(N64),cudaMemcpyHostToDevice,0));
    ck(cudaMemcpyAsync(d_leaves,h_leaves,size_t(nn-ni)*sizeof(int2),cudaMemcpyHostToDevice,0));
    Scene d=s; d.triangles=nullptr;
    float4 rlo=make_float4(h_bnodes[0].lo[0]-1e-5f,h_bnodes[0].lo[1]-1e-5f,h_bnodes[0].lo[2]-1e-5f,0);
    float4 rhi=make_float4(h_bnodes[0].hi[0]+1e-5f,h_bnodes[0].hi[1]+1e-5f,h_bnodes[0].hi[2]+1e-5f,0);
    int np=s.width*s.height;
    // Keep every kernel well under the WDDM TDR limit even for heavy hidden inputs.
    double rel=(1.0+s.ao)*(double)s.max_depth*(0.5+0.5*std::log2(1.0+s.triangle_count)/17.0);
    int CH=(int)(2.0e6*8.0/rel);
    if(CH<65536) CH=65536;
    if(CH>CHUNK) CH=CHUNK;
    int tile=(int)std::min<size_t>(np,g_tile_px);
    if(tile<1) tile=1;
    for(int p0=0;p0<np;p0+=tile){
        int p1=std::min(np,p0+tile);
        int s0=p0*s.spp, s1=p1*s.spp;
        for(int off=s0;off<s1;off+=CH){
            int end=std::min(s1,off+CH);
            trace_kernel<<<(end-off+TBLOCK-1)/TBLOCK,TBLOCK>>>(d,d_geom,d_shade,d_nodes,d_leaves,ni,d_samples,off,end,s0,rlo,rhi);
        }
        int npt=p1-p0;
        average_kernel<<<(npt*32+127)/128,128>>>(d,d_samples,device_rgb,p0,npt);
    }
    ck(cudaGetLastError());
}
