// Per-pixel beam tracer: GPU H-PLOC build -> quantized 8-wide BVH, beam primary/reflection/shadow, culled AO.
#include "render_math.cuh"
#include <cub/device/device_radix_sort.cuh>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <algorithm>
#include <atomic>
#include <thread>
#include <vector>
#ifndef UPT
#define UPT 4
#endif
#ifdef PROF
#include <chrono>
#endif
typedef V<float> F3;
typedef unsigned long long u64;
typedef uint32_t u32;
#define INV 0xffffffffu
#define DEV __device__ __forceinline__
static void ck(cudaError_t e){if(e!=cudaSuccess){fprintf(stderr,"solution: CUDA_ERROR code=%d %s\n",int(e),cudaGetErrorString(e));exit(2);}}

DEV float frcp(float x){float r;asm("rcp.approx.ftz.f32 %0,%1;":"=f"(r):"f"(x));return r;}
DEV float frsq(float x){float r;asm("rsqrt.approx.ftz.f32 %0,%1;":"=f"(r):"f"(x));return r;}
DEV F3 norm(F3 v){return v*frsq(v.dot(v));}
struct B2 { float lo[3]; int l; float hi[3]; int r; };
struct Group {            // 80 bytes: samples of one pixel sharing one hit triangle
    float o[3]; u32 pixel;
    float d0[3]; u32 tri;
    float dx[3]; float thr;
    float dy[3]; u32 meta;     // depth | batch<<8
    u64 mask; unsigned short r[4];
};
struct Counters { u32 groups, mirrors, recs, pool, head, fallback, nodes, tris, leaves, b2; };
struct Rec;
struct Params {
    Scene s; F3 light;
    const Triangle* tri; float4* nodes; float4* ltri;
    float* out; Group* G; u32* M; Rec* R; u32* pool; u32* gkey; u32* gord; u32* F; u32* flag; Counters* c;
    u32 capG, capPool; float invSpp;
};

// ------------------------------------------------------------------ build
struct BuildP { int n; const Triangle* tri; u64* key; u32* val; B2* b2; u32* idx; u32* pidx; u32* task; float4* nodes; float4* ltri; Counters* c; };
DEV u64 spread(u64 x){x&=0x1fffff;x=(x|x<<32)&0x1f00000000ffffull;x=(x|x<<16)&0x1f0000ff0000ffull;x=(x|x<<8)&0x100f00f00f00f00full;x=(x|x<<4)&0x10c30c30c30c30c3ull;x=(x|x<<2)&0x1249249249249249ull;return x;}
__global__ void kMorton(int n,const Triangle* tri,u64* key,u32* val){
    int i=blockIdx.x*blockDim.x+threadIdx.x;if(i>=n)return;
    const Triangle& t=tri[i];u64 k=0;
    for(int a=0;a<3;a++){
        float lo=fminf(t.v0[a],fminf(t.v1[a],t.v2[a])),hi=fmaxf(t.v0[a],fmaxf(t.v1[a],t.v2[a]));
        float c=((lo+hi)*.5f+33.f)*(1048576.f/66.f);u32 q=(u32)fminf(fmaxf(c,0.f),1048575.f);
        k|=spread(q)<<a;
    }
    key[i]=k;val[i]=i;
}
__global__ void kLeaves(BuildP p,const u64* key,const u32* val){
    int i=blockIdx.x*blockDim.x+threadIdx.x;if(i>=p.n)return;
    u32 id=val[i];const Triangle& t=p.tri[id];B2 b;
    for(int a=0;a<3;a++){
        b.lo[a]=fminf(t.v0[a],fminf(t.v1[a],t.v2[a]))-2e-5f;b.hi[a]=fmaxf(t.v0[a],fmaxf(t.v1[a],t.v2[a]))+2e-5f;}
    b.l=~int(id);b.r=1;p.b2[i]=b;p.idx[i]=i;p.pidx[i]=INV;
}
DEV u64 deltaKey(const u64* key,int i,u32& low){u64 d=key[i]^key[i+1];low=u32(i)^u32(i+1);return d;}
DEV bool deltaLess(const u64* key,int a,int b){u32 la,lb;u64 da=deltaKey(key,a,la),db=deltaKey(key,b,lb);return da<db||(da==db&&la<lb);}
struct Box { float lx,ly,lz,hx,hy,hz; };
DEV float mergedArea(const Box& a,const Box& b){
    float x=fmaxf(a.hx,b.hx)-fminf(a.lx,b.lx),y=fmaxf(a.hy,b.hy)-fminf(a.ly,b.ly),z=fmaxf(a.hz,b.hz)-fminf(a.lz,b.lz);
    return x*y+y*z+z*x;}
#ifndef PR
#define MT 8
#endif
#ifndef PR
#define PR 8
#endif
__global__ void kHploc(BuildP p,const u64* key){
    int n=p.n;int i0=blockIdx.x*blockDim.x+threadIdx.x;if(i0>=n)return;
    u32 L=i0,R=i0;
    u32 id[32];Box bx[32];
    while(true){
        u32 split=0;
        if(L==0&&R==u32(n-1))break;
        __threadfence();
        if(L==0||(R!=u32(n-1)&&deltaLess(key,R,L-1))){
            u32 prev=atomicExch(&p.pidx[R],L);if(prev==INV)return;
            split=R+1;R=prev;
        }else{
            u32 prev=atomicExch(&p.pidx[L-1],R);if(prev==INV)return;
            split=L;L=prev;
        }
        __threadfence();
        bool fin=L==0&&R==u32(n-1);
        if(R-L+1<=MT&&!fin)continue;
        int c=0;
        for(u32 k=L;k<split&&k<L+MT;k++){u32 v=((volatile u32*)p.idx)[k];if(v==INV)break;id[c++]=v;}
        for(u32 k=split;k<=R&&k<split+MT;k++){u32 v=((volatile u32*)p.idx)[k];if(v==INV)break;id[c++]=v;}
        for(int k=0;k<c;k++){const B2& b=p.b2[id[k]];bx[k]={b.lo[0],b.lo[1],b.lo[2],b.hi[0],b.hi[1],b.hi[2]};}
        int target=fin?1:MT;
        while(c>target){
            float best[32];signed char nn[32];
            for(int k=0;k<c;k++){best[k]=1e30f;nn[k]=-1;}
            for(int k=0;k<c;k++){Box b=bx[k];float bk=best[k];int nk=nn[k];
                for(int j=k+1;j<=k+PR&&j<c;j++){float a=mergedArea(b,bx[j]);if(a<bk){bk=a;nk=j;}if(a<best[j]){best[j]=a;nn[j]=(signed char)k;}}
                nn[k]=(signed char)nk;best[k]=bk;}
            int w=0;
            for(int k=0;k<c;k++){
                int j=nn[k];
                if(j>=0&&nn[j]==k){
                    if(j<k)continue;
                    B2 b;const Box x=bx[k],y=bx[j];
                    b.lo[0]=fminf(x.lx,y.lx);b.lo[1]=fminf(x.ly,y.ly);b.lo[2]=fminf(x.lz,y.lz);
                    b.hi[0]=fmaxf(x.hx,y.hx);b.hi[1]=fmaxf(x.hy,y.hy);b.hi[2]=fmaxf(x.hz,y.hz);
                    b.l=id[k];b.r=id[j];
                    u32 q=n+atomicAdd(&p.c->b2,1u);p.b2[q]=b;
                    id[w]=q;bx[w]={b.lo[0],b.lo[1],b.lo[2],b.hi[0],b.hi[1],b.hi[2]};w++;
                }else{id[w]=id[k];bx[w]=bx[k];w++;}
            }
            c=w;
        }
        for(int k=0;k<MT&&L+k<=R;k++)p.idx[L+k]=k<c?id[k]:INV;
    }
}
DEV float b2area(const B2& b){float x=b.hi[0]-b.lo[0],y=b.hi[1]-b.lo[1],z=b.hi[2]-b.lo[2];return x*y+y*z+z*x;}
#ifndef LT
#define LT 2
#endif
// Collects the leaves of a subtree holding at most LT triangles; 0 if it is larger.
DEV int smallTree(const B2* b2,int k,int* out){
    const B2& b=b2[k];if(b.l<0){out[0]=k;return 1;}
    int n=0;for(int e=0;e<2;e++){int c=e?b.r:b.l;const B2& x=b2[c];
        if(x.l<0){if(n+1>LT)return 0;out[n++]=c;}
        else{if(n+2>LT||b2[x.l].l>=0||b2[x.r].l>=0)return 0;out[n++]=x.l;out[n++]=x.r;}}
    return n;}
DEV float openPriority(const B2* b2,int k){const B2& b=b2[k];if(b.l<0)return -1.f;int t[3];return b2area(b)*(smallTree(b2,k,t)?1e-8f:1.f);}
__global__ void kCollapse(BuildP p){
    int n=p.n,step=gridDim.x*blockDim.x;
    for(int i=blockIdx.x*blockDim.x+threadIdx.x;i<n;i+=step){
        u32 t;
        while((t=((volatile u32*)p.task)[i])==INV){if(((volatile u32*)&p.c->leaves)[0]>=u32(n))return;}
        B2 root=p.b2[t];
        int ch[8];float ar[8];int c=0;
        if(root.l<0){ch[0]=t;ar[0]=-1;c=1;}
        else{
            ch[0]=root.l;ch[1]=root.r;c=2;
            for(int k=0;k<2;k++)ar[k]=openPriority(p.b2,ch[k]);
            while(c<8){
                int m=-1;float ma=-.5f;for(int k=0;k<c;k++)if(ar[k]>ma){ma=ar[k];m=k;}
                if(m<0)break;
                int l=p.b2[ch[m]].l,r=p.b2[ch[m]].r;
                ch[m]=l;ch[c]=r;
                ar[m]=openPriority(p.b2,l);ar[c]=openPriority(p.b2,r);c++;
            }
        }
        float cx=root.lo[0]+root.hi[0],cy=root.lo[1]+root.hi[1],cz=root.lo[2]+root.hi[2];
        float dx[8],dy[8],dz[8];int slot[8];
        for(int k=0;k<8;k++)slot[k]=-1;
        for(int k=0;k<c;k++){const B2& b=p.b2[ch[k]];dx[k]=b.lo[0]+b.hi[0]-cx;dy[k]=b.lo[1]+b.hi[1]-cy;dz[k]=b.lo[2]+b.hi[2]-cz;}
        u32 used=0;
        for(int r=0;r<c;r++){
            float bc=-1e30f;int bk=0,bs=0;
            for(int k=0;k<c;k++){if(used>>k&1)continue;
                for(int s=0;s<8;s++){if(slot[s]>=0)continue;
                    float v=(s&1?dx[k]:-dx[k])+(s&2?dy[k]:-dy[k])+(s&4?dz[k]:-dz[k]);
                    if(v>bc){bc=v;bk=k;bs=s;}}}
            slot[bs]=bk;used|=1u<<bk;
        }
        u32 im=0,lm=0;
        for(int s=0;s<8;s++)if(slot[s]>=0){int t[3],q=smallTree(p.b2,ch[slot[s]],t);if(q)lm|=((1u<<q)-1)<<(3*s);else im|=1u<<s;}
        u32 ni=__popc(im),nl=__popc(lm);
        u32 cb=ni?atomicAdd(&p.c->nodes,ni):0,tb=nl?atomicAdd(&p.c->tris,nl):0;
        u32 q[24]={};
        for(int s=0;s<8;s++)if(slot[s]>=0){const B2& b=p.b2[ch[slot[s]]];
            for(int a=0;a<3;a++){ // bfloat16 offsets from the node origin, rounded outwards
                u32 lo=__float_as_uint(fmaxf(b.lo[a]-root.lo[a],0.f))>>16,hi=(__float_as_uint(fmaxf(b.hi[a]-root.lo[a],0.f))+0xffffu)>>16;
                if((s&1)&&lo)lo--;q[a*8+(s>>1)]|=lo<<(16*(s&1));q[a*8+4+(s>>1)]|=hi<<(16*(s&1));
            }}
        float4* nd=p.nodes+8*size_t(i);
        nd[0]=make_float4(root.lo[0],root.lo[1],root.lo[2],__uint_as_float(im|lm<<8));
        nd[1]=make_float4(__uint_as_float(cb),__uint_as_float(tb),0,0);
        for(int k=0;k<6;k++)nd[2+k]=make_float4(__uint_as_float(q[4*k]),__uint_as_float(q[4*k+1]),__uint_as_float(q[4*k+2]),__uint_as_float(q[4*k+3]));
        u32 a=0,b=0;
        for(int s=0;s<8;s++)if(slot[s]>=0){int k=ch[slot[s]];
            if(im>>s&1){((volatile u32*)p.task)[cb+a]=k;a++;}
            else{int lf[3],q=smallTree(p.b2,k,lf);for(int e=0;e<q;e++){u32 id=~u32(p.b2[lf[e]].l);const Triangle& t=p.tri[id];float4* o=p.ltri+3*size_t(tb+b);b++;
                o[0]=make_float4(t.v0[0],t.v0[1],t.v0[2],__uint_as_float(id));
                o[1]=make_float4(t.v1[0],t.v1[1],t.v1[2],0);
                o[2]=make_float4(t.v2[0],t.v2[1],t.v2[2],0);}}
        }
        if(nl)atomicAdd(&p.c->leaves,nl);
    }
}

// ------------------------------------------------------------------ traversal helpers
struct NodeHits { u32 cb,tb,im,lm,h; };
struct Slab { F3 oN,iN,oF,iF,bF; u32 neg; };
DEV F3 f3(float4 a){return F3(a.x,a.y,a.z);}
DEV float half16(const uint4& w,int j){u32 v=j<2?w.x:j<4?w.y:j<6?w.z:w.w;return __uint_as_float(j&1?v:v<<16);}
template<bool BEAM> DEV NodeHits testNode(const float4* nodes,u32 idx,const Slab& r,float tmin,float tmax){
    const char* nd=(const char*)(nodes+8*size_t(idx));
    float4 n0=*(const float4*)nd;uint2 n1=*(const uint2*)(nd+16);
    u32 ox=(r.neg&1)<<4,oy=(r.neg&2)<<3,oz=(r.neg&4)<<2;
    uint4 nx=*(const uint4*)(nd+32+ox),fx=*(const uint4*)(nd+48-ox),ny=*(const uint4*)(nd+64+oy),fy=*(const uint4*)(nd+80-oy),nz=*(const uint4*)(nd+96+oz),fz=*(const uint4*)(nd+112-oz);
    F3 P(n0.x,n0.y,n0.z),gN=(P-r.oN)*r.iN,gF=gN,iN=r.iN,iF=r.iN;
    if(BEAM){iF=r.iF;gF=(P-r.oF)*r.iF+r.bF;}
    u32 h=0;
    #pragma unroll
    for(int k=0;k<8;k++){
        float a=fmaxf(fmaxf(half16(nx,k)*iN.x+gN.x,half16(ny,k)*iN.y+gN.y),fmaxf(half16(nz,k)*iN.z+gN.z,tmin));
        float b=fminf(fminf(half16(fx,k)*iF.x+gF.x,half16(fy,k)*iF.y+gF.y),fminf(half16(fz,k)*iF.z+gF.z,tmax));
        if(a<=b)h|=1u<<k;
    }
    u32 ms=__float_as_uint(n0.w);NodeHits o;o.cb=n1.x;o.tb=n1.y;o.im=ms&255;o.lm=ms>>8;
    o.h=h;return o;
}
// Leaf slots hold 1..3 triangles: spread the 8 hit bits to 3 bits per slot and keep the occupied ones.
DEV u32 leafBits(u32 h,u32 lm){h=(h|h<<8)&0x00f00fu;h=(h|h<<4)&0x0c30c3u;h=(h|h<<2)&0x249249u;return h*7u&lm;}
DEV u32 permute(u32 h,u32 o){
    if(o&1)h=(h&0x55)<<1|(h>>1&0x55);
    if(o&2)h=(h&0x33)<<2|(h>>2&0x33);
    if(o&4)h=(h&0x0f)<<4|(h>>4&0x0f);
    return h;}
// Exact interval test for beams whose direction interval contains zero on some axis (rare).
struct Wide { float lo[3],hi[3],o[3]; };
__device__ __noinline__ u32 refineWide(const float4* nodes,u32 idx,u32 h,const Wide& w,float tmin,float tmax){
    const float4* nd=nodes+8*size_t(idx);const float* q0=(const float*)nd;const unsigned short* q=(const unsigned short*)(nd+2);u32 out=0;
    while(h){int s=__ffs(h)-1;h&=h-1;float a=tmin,b=tmax;
        for(int k=0;k<3;k++){
            float lo=q0[k]+__uint_as_float(u32(q[16*k+s])<<16)-w.o[k],hi=q0[k]+__uint_as_float(u32(q[16*k+8+s])<<16)-w.o[k],p=w.lo[k],r=w.hi[k];
            if(lo>0){if(r<=0){b=-1;break;}a=fmaxf(a,lo/r);if(p>0)b=fminf(b,hi/p);}
            else if(hi<0){if(p>=0){b=-1;break;}a=fmaxf(a,hi/p);if(r<0)b=fminf(b,lo/r);}
            else{if(p>0)b=fminf(b,hi/p);else if(r<0)b=fminf(b,lo/r);}
        }
        if(a<=b*1.00001f)out|=1u<<s;
    }
    return out;
}
struct Ent { u32 base,bits; }; // bits: permuted hits | im<<8
#define STK 40
DEV u32 popNode(Ent& g,u32 neg){
    u32 h=g.bits&255;int j=__ffs(h)-1;g.bits&=~(1u<<j);u32 s=u32(j)^neg;u32 im=g.bits>>8;
    return g.base+__popc(im&((1u<<s)-1));}
DEV float safeInv(float d){if(fabsf(d)<1e-12f)d=d<0?-1e-12f:1e-12f;return frcp(d);}
DEV Slab raySlab(F3 o,F3 d){Slab s;s.oN=s.oF=o;s.iN=s.iF=F3(safeInv(d.x),safeInv(d.y),safeInv(d.z));s.bF=F3();
    s.neg=(s.iN.x<0)|(s.iN.y<0)<<1|(s.iN.z<0)<<2;return s;}
DEV bool triHit(F3 v0,F3 v1,F3 v2,F3 o,F3 d,float limit,float& t){
    F3 e1=v1-v0,e2=v2-v0,p=d.cross(e2);float det=e1.dot(p);if(fabsf(det)<1e-10f)return false;
    float inv=frcp(det);F3 s=o-v0;float u=s.dot(p)*inv;if(u<0||u>1)return false;
    F3 q=s.cross(e1);float v=d.dot(q)*inv;if(v<0||u+v>1)return false;
    float x=e2.dot(q)*inv;if(x<=.0002f||x>=limit)return false;t=x;return true;}
template<bool ANY> DEV Hit<float> traceRay(const Params& P,F3 o,F3 d,float limit){
    Slab r=raySlab(o,d);Ent st[STK];int sp=0;Ent g={0,1u|1u<<8};g.bits=permute(1u,r.neg)|1u<<8;
    Hit<float> hit{limit,-1};
    while(true){
        if(!(g.bits&255)){if(!sp)break;g=st[--sp];}
        u32 ni=popNode(g,r.neg);
        if(g.bits&255&&sp<STK)st[sp++]=g;
        NodeHits x=testNode<false>(P.nodes,ni,r,.0001f,hit.t);
        g.base=x.cb;g.bits=permute(x.h&x.im,r.neg)|x.im<<8;
        u32 l=leafBits(x.h,x.lm);
        while(l){int s=__ffs(l)-1;l&=l-1;const float4* t=P.ltri+3*size_t(x.tb+__popc(x.lm&((1u<<s)-1)));
            float4 a=t[0],b=t[1],c=t[2];float q;
            if(triHit(f3(a),f3(b),f3(c),o,d,hit.t,q)){hit.t=q;hit.id=__float_as_int(a.w);if(ANY)return hit;}}
    }
    return hit;
}
struct Query { const Params& P; DEV Query(const Params& p):P(p){}
    DEV const Triangle& triangle(int i)const{return P.tri[i];}
    DEV Hit<float> closest(Ray<float> r,float l){return traceRay<false>(P,r.o,r.d,l);}
    DEV bool blocked(Ray<float> r,float l){return traceRay<true>(P,r.o,r.d,l).id>=0;} };

// ------------------------------------------------------------------ samples
DEV u32 pixKey(const Params& P,u32 pixel){return P.s.seed+pixel*0x9e3779b9u;}
DEV void jitter(u32 pk,int sid,float& sx,float& sy){u32 k=pk+u32(sid)*0x85ebca6bu;sx=sample<float>(k);sy=sample<float>(k^0xa511e9b3u);}
DEV void addPix(const Params& P,u32 pixel,F3 c){float* o=P.out+3*size_t(pixel);atomicAdd(o,c.x);atomicAdd(o+1,c.y);atomicAdd(o+2,c.z);}
DEV void fallback(const Params& P,u32 pixel){u32 b=1u<<(pixel&31);if(!(atomicOr(&P.flag[pixel>>5],b)&b)){u32 k=atomicAdd(&P.c->fallback,1u);P.F[k]=pixel;}}
DEV u32 tilePixel(const Params& P,u32 i,bool& ok){
    u32 tw=(P.s.width+7)>>3;u32 t=i>>6;u32 x=(t%tw)*8+(i&7),y=(t/tw)*8+(i>>3&7);
    ok=x<u32(P.s.width)&&y<u32(P.s.height);return y*P.s.width+x;}
struct BeamIn { F3 o,d0,dx,dy; bool hasNear; F3 mn; float dt; u32 pixel; int base; u64 mask; u32 pk; float thr,x0,x1,y0,y1; };
#define FULL 0xffffffffu
DEV void emit(const Params& P,const BeamIn& B,u32 id,u64 mask,u32 x0,u32 x1,u32 y0,u32 y1,int depth){
    u32 k=atomicAdd(&P.c->groups,1u);if(k>=P.capG){fallback(P,B.pixel);return;}
    Group g;g.o[0]=B.o.x;g.o[1]=B.o.y;g.o[2]=B.o.z;g.pixel=B.pixel;g.d0[0]=B.d0.x;g.d0[1]=B.d0.y;g.d0[2]=B.d0.z;g.tri=id;
    g.dx[0]=B.dx.x;g.dx[1]=B.dx.y;g.dx[2]=B.dx.z;g.thr=B.thr;g.dy[0]=B.dy.x;g.dy[1]=B.dy.y;g.dy[2]=B.dy.z;g.meta=depth|u32(B.base>>6)<<8;
    g.mask=mask;g.r[0]=(unsigned short)x0;g.r[1]=(unsigned short)x1;g.r[2]=(unsigned short)y0;g.r[3]=(unsigned short)y1;
    P.G[k]=g;
    if(depth+1<P.s.max_depth&&P.tri[id].mirror>0){u32 q=atomicAdd(&P.c->mirrors,1u);P.M[q]=k;}
}
DEV void sideAxis(float a,float b,float o,float& oN,float& iN,float& oF,float& iF,float& bF,u32& neg,u32 bit){
    oN=oF=o;bF=0;
    if(a>1e-9f){iN=1.f/b;iF=1.f/a;}
    else if(b<-1e-9f){iN=1.f/a;iF=1.f/b;neg|=bit;}
    else{iN=0;iF=0;bF=1e30f;}
}
DEV bool loadBeam(const Params& P,int depth,int batch,u32 i,BeamIn& B){
    B.thr=1;B.x0=B.y0=0;B.x1=B.y1=1;B.base=batch*64;B.hasNear=false;B.dt=0;B.mn=F3();
    if(depth==0){
        bool ok;B.pixel=tilePixel(P,i,ok);if(!ok)return false;
        int px=B.pixel%P.s.width,py=B.pixel/P.s.width;
        float X=float(px)/P.s.width*2.f-1.f,Y=1.f-float(py)/P.s.height*2.f;F3 U(P.s.u),W(P.s.v);
        B.o=F3(P.s.eye);B.d0=F3(P.s.w)+U*X+W*Y;B.dx=U*(2.f/P.s.width);B.dy=W*(-2.f/P.s.height);
        int n=min(64,P.s.spp-B.base);B.mask=n==64?~0ull:(1ull<<n)-1;
    }else{
        const Group& g=P.G[P.M[i]];const Triangle& T=P.tri[g.tri];
        F3 v0(T.v0),n=(F3(T.v1)-v0).cross(F3(T.v2)-v0).unit();F3 o(g.o),d0(g.d0),dx(g.dx),dy(g.dy);
        float h=n.dot(o-v0);if(h<0){h=-h;n=n*-1.f;}
        if(h<1e-7f){fallback(P,g.pixel);return false;}
        B.o=o+n*(.001f-2.f*h);B.d0=d0-n*(2.f*d0.dot(n));B.dx=dx-n*(2.f*dx.dot(n));B.dy=dy-n*(2.f*dy.dot(n));
        B.hasNear=true;B.mn=n*(1.f/h);B.dt=.0002f/sqrtf(d0.dot(d0));
        B.pixel=g.pixel;B.base=int(g.meta>>8)*64;B.mask=g.mask;B.thr=g.thr*T.mirror;
        B.x0=g.r[0]*(1.f/65535.f);B.x1=g.r[1]*(1.f/65535.f);B.y0=g.r[2]*(1.f/65535.f);B.y1=g.r[3]*(1.f/65535.f);
    }
    B.pk=pixKey(P,B.pixel);return true;
}
struct Chunk { u32 cur,end; };
#ifndef CHMAX
#define CHMAX 256
#endif
// Warp-ranked fetch from a warp-private run of consecutive items (keeps lanes coherent); runs shrink near the end. Every lane must call.
DEV u32 grab(u32* head,bool want,Chunk& c,u32 count){
    u32 m=__ballot_sync(FULL,want);int lane=threadIdx.x&31;u32 n=__popc(m),rank=__popc(m&((1u<<lane)-1)),avail=c.end-c.cur,r;
    if(avail<n){
        u32 b=0,ch=0;
        if(lane==0){u32 h=((volatile u32*)head)[0],left=h<count?count-h:0;ch=min((u32)CHMAX,max(32u,left/(gridDim.x*blockDim.x/16)));b=atomicAdd(head,ch);}
        b=__shfl_sync(FULL,b,0);ch=__shfl_sync(FULL,ch,0);
        r=rank<avail?c.cur+rank:b+rank-avail;c.cur=b+n-avail;c.end=b+ch;
    }else{r=c.cur+rank;c.cur+=n;}
    return r;}
#define LISTCAP 32
#ifndef SCAP
#define SCAP 128
#endif
#ifndef QMIN
#define QMIN 1e-3f
#endif
#ifndef RB
#define RB 8
#endif
struct Rec { u32 i,off,n; };
DEV void writeRec(const Params& P,u32 i,const u32* cand,int nc,u32 pixel){
    u32 k=atomicAdd(&P.c->recs,1u),o=nc?atomicAdd(&P.c->pool,(u32)nc):0;
    if(k>=P.capG||o+nc>P.capPool){fallback(P,pixel);if(k<P.capG)P.R[k]={INV,0,0};return;}
    P.R[k]={i,o,(u32)nc};for(int j=0;j<nc;j++)P.pool[o+j]=cand[j];
}
enum { FETCH=0, NODE=1, TRI=2, DONE=3 };
#ifndef THF
#define THF 10
#endif
__global__ void kBeams(Params P,int depth,u32 first,u32 count,int batch){
    BeamIn B;F3 D[4];float nearInv[4];float tmin=0,cov=0,tmax=0;Slab r;Wide wd;bool wide=false;u32 cand[LISTCAP];float cinv[LISTCAP];u32 full=0;int nc=0;
    Ent st[STK];int sp=0;Ent g={0,0};u32 tb=0,lm=0,lh=0;u32 item=0;int state=FETCH;bool have=false,over=false;Chunk ck_={0,0};
    while(true){
        u32 bf=__ballot_sync(FULL,state==FETCH),bn=__ballot_sync(FULL,state==NODE),bt=__ballot_sync(FULL,state==TRI);
        if(!(bf|bn|bt))break;
        int cf=__popc(bf),cn=__popc(bn),ct=__popc(bt);
        if(cf>=THF||!(bn|bt)){
            if(state==FETCH&&have){
                have=false;
                if(over)fallback(P,B.pixel);
                else{
                    int w=0;bool one=false;
                    for(int k=0;k<nc;k++)if(cinv[k]>=cov){one=full>>k&1;cand[w++]=cand[k];}
                    if(w==1&&one)emit(P,B,__float_as_uint(P.ltri[3*size_t(cand[0])].w),B.mask,(u32)(B.x0*65535.f+.5f),(u32)(B.x1*65535.f+.5f),(u32)(B.y0*65535.f+.5f),(u32)(B.y1*65535.f+.5f),depth);
                    else writeRec(P,item,cand,w,B.pixel);
                }
            }
            u32 nx=grab(&P.c->head,state==FETCH,ck_,count);
            if(state==FETCH){
                item=nx;if(item>=count)state=DONE;
                else{
                    item+=first;
                    if(loadBeam(P,depth,batch,item,B)){
                        have=true;state=NODE;over=false;nc=0;full=0;cov=0;tmax=1e30f;tmin=0;sp=0;
                        D[0]=B.d0+B.dx*B.x0+B.dy*B.y0;D[1]=B.d0+B.dx*B.x1+B.dy*B.y0;D[2]=B.d0+B.dx*B.x0+B.dy*B.y1;D[3]=B.d0+B.dx*B.x1+B.dy*B.y1;
                        float mx=0;for(int j=0;j<4;j++){nearInv[j]=B.hasNear?D[j].dot(B.mn):1e30f;mx=fmaxf(mx,nearInv[j]);}
                        if(B.hasNear&&mx>0)tmin=.99999f/mx;
                        r.neg=0;F3 lo=D[0],hi=D[0];for(int j=1;j<4;j++){lo=F3(fminf(lo.x,D[j].x),fminf(lo.y,D[j].y),fminf(lo.z,D[j].z));hi=F3(fmaxf(hi.x,D[j].x),fmaxf(hi.y,D[j].y),fmaxf(hi.z,D[j].z));}
                        sideAxis(lo.x,hi.x,B.o.x,r.oN.x,r.iN.x,r.oF.x,r.iF.x,r.bF.x,r.neg,1);
                        sideAxis(lo.y,hi.y,B.o.y,r.oN.y,r.iN.y,r.oF.y,r.iF.y,r.bF.y,r.neg,2);
                        sideAxis(lo.z,hi.z,B.o.z,r.oN.z,r.iN.z,r.oF.z,r.iF.z,r.bF.z,r.neg,4);
                        wide=r.bF.x>0||r.bF.y>0||r.bF.z>0;
                        if(wide){wd.o[0]=B.o.x;wd.o[1]=B.o.y;wd.o[2]=B.o.z;wd.lo[0]=lo.x;wd.lo[1]=lo.y;wd.lo[2]=lo.z;wd.hi[0]=hi.x;wd.hi[1]=hi.y;wd.hi[2]=hi.z;}
                        g={0,permute(1u,r.neg)|1u<<8};
                    }
                }
            }
        }else if(cn>=ct){
            if(state==NODE){
                u32 ni=popNode(g,r.neg);if(g.bits&255&&sp<STK)st[sp++]=g;
                NodeHits x=testNode<true>(P.nodes,ni,r,tmin,tmax);
                if(wide&&x.h)x.h=refineWide(P.nodes,ni,x.h,wd,tmin,tmax);
                g.base=x.cb;g.bits=permute(x.h&x.im,r.neg)|x.im<<8;tb=x.tb;lm=x.lm;lh=leafBits(x.h,x.lm);
                if(lh)state=TRI;else if(!(g.bits&255)){if(sp)g=st[--sp];else state=FETCH;}
            }
        }else if(state==TRI){
            int s=__ffs(lh)-1;lh&=lh-1;u32 ti=tb+__popc(lm&((1u<<s)-1));const float4* t=P.ltri+3*size_t(ti);
            F3 v0=f3(t[0]),v1=f3(t[1]),v2=f3(t[2]);
            F3 a=v0-B.o,b=v1-B.o,c=v2-B.o,e1=v1-v0,e2=v2-v0,n=e1.cross(e2);float vol=a.dot(n);
            if(fabsf(vol)>=1e-12f){
                float iv=frcp(vol);F3 M0=b.cross(v2-v1)*iv,M1=c.cross(e2*-1.f)*iv,M2=a.cross(e1)*iv,Mn=n*iv;
                float m0=-1,m1=-1,m2=-1,mi=1,mxi=-1e30f,mni=1e30f;bool behind=true,front=true;
                #pragma unroll
                for(int j=0;j<4;j++){
                    float w0=D[j].dot(M0),w1=D[j].dot(M1),w2=D[j].dot(M2),q=D[j].dot(Mn);
                    m0=fmaxf(m0,w0);m1=fmaxf(m1,w1);m2=fmaxf(m2,w2);mi=fminf(mi,fminf(w0,fminf(w1,w2)));
                    mxi=fmaxf(mxi,q);mni=fminf(mni,q);
                    if(q<nearInv[j])behind=false;if(q*(1.f+B.dt*nearInv[j])>=nearInv[j])front=false;
                }
                if(m0>=0&&m1>=0&&m2>=0&&mxi>0&&mxi>=cov&&!(B.hasNear&&behind)){
                    bool f=mi>=0&&mni>0&&(!B.hasNear||front);
                    if(f&&mni>cov){cov=mni;tmax=1.00001f/cov;}
                    if(nc==LISTCAP){int w=0;u32 nf=0;for(int k=0;k<nc;k++)if(cinv[k]>=cov){if(full>>k&1)nf|=1u<<w;cand[w]=cand[k];cinv[w]=cinv[k];w++;}nc=w;full=nf;}
                    if(nc==LISTCAP){over=true;sp=0;g.bits=0;lh=0;}
                    else{cand[nc]=ti;cinv[nc]=mxi;if(f)full|=1u<<nc;nc++;}
                }
            }
            if(!lh){state=NODE;if(!(g.bits&255)){if(sp)g=st[--sp];else state=FETCH;}}
        }
    }
}
// One warp resolves all samples of one beam against its candidate list.
__global__ void kResolve(Params P,int depth,int batch){
    int lane=threadIdx.x&31;u32 kc=0;const u32 total=min(((volatile u32*)&P.c->recs)[0],P.capG);
    while(true){
        if(!(kc&(RB-1))){if(lane==0)kc=atomicAdd(&P.c->head,(u32)RB);kc=__shfl_sync(FULL,kc,0);}
        u32 k=kc++;if(k>=total)break;
        Rec rc=P.R[k];if(rc.i==INV)continue;
        BeamIn B;if(!loadBeam(P,depth,batch,rc.i,B))continue;
        F3 d[2];float bi[2]={0,0},kn[2]={0,0};int bc[2]={-1,-1};bool act[2];u32 qx[2],qy[2];
        #pragma unroll
        for(int t=0;t<2;t++){int j=lane+32*t;act[t]=B.mask>>j&1;float sx,sy;jitter(B.pk,B.base+j,sx,sy);d[t]=B.d0+B.dx*sx+B.dy*sy;qx[t]=u32(sx*65535.f);qy[t]=u32(sy*65535.f);if(B.hasNear)kn[t]=d[t].dot(B.mn);}
        for(int c=0;c<int(rc.n);c++){
            const float4* t=P.ltri+3*size_t(P.pool[rc.off+c]);F3 v0=f3(t[0]),v1=f3(t[1]),v2=f3(t[2]);
            F3 a=v0-B.o,b=v1-B.o,cc=v2-B.o,e1=v1-v0,e2=v2-v0,n=e1.cross(e2);float iv=frcp(a.dot(n));
            F3 M0=b.cross(v2-v1)*iv,M1=cc.cross(e2*-1.f)*iv,M2=a.cross(e1)*iv,Mn=n*iv;
            #pragma unroll
            for(int u=0;u<2;u++){
                float q=d[u].dot(Mn);
                bool ok=act[u]&&d[u].dot(M0)>=0&&d[u].dot(M1)>=0&&d[u].dot(M2)>=0&&q>bi[u]&&(!B.hasNear||q*(1.f+B.dt*kn[u])<kn[u]);
                if(ok){bi[u]=q;bc[u]=c;}
            }
        }
        u32 wm=__reduce_or_sync(FULL,(act[0]&&bc[0]>=0?1u<<bc[0]:0u)|(act[1]&&bc[1]>=0?1u<<bc[1]:0u));
        while(wm){int c=__ffs(wm)-1;wm&=wm-1;
            bool h0=act[0]&&bc[0]==c,h1=act[1]&&bc[1]==c;u64 mk=u64(__ballot_sync(FULL,h0))|u64(__ballot_sync(FULL,h1))<<32;
            u32 x0=__reduce_min_sync(FULL,min(h0?qx[0]:65535u,h1?qx[1]:65535u)),x1=__reduce_max_sync(FULL,max(h0?qx[0]:0u,h1?qx[1]:0u));
            u32 y0=__reduce_min_sync(FULL,min(h0?qy[0]:65535u,h1?qy[1]:65535u)),y1=__reduce_max_sync(FULL,max(h0?qy[0]:0u,h1?qy[1]:0u));
            if(lane==0)emit(P,B,__float_as_uint(P.ltri[3*size_t(P.pool[rc.off+c])].w),mk,x0,min(x1+1,65535u),y0,min(y1+1,65535u),depth);
        }
        bool s0=act[0]&&bc[0]<0,s1=act[1]&&bc[1]<0;int n=__popc(__ballot_sync(FULL,s0))+__popc(__ballot_sync(FULL,s1));
        if(n){
            float sy=(s0?.5f*(d[0].y/sqrtf(d[0].dot(d[0]))+1.f):0.f)+(s1?.5f*(d[1].y/sqrtf(d[1].dot(d[1]))+1.f):0.f);
            for(int o=16;o;o>>=1)sy+=__shfl_xor_sync(FULL,sy,o);
            if(lane==0){F3 c=F3(.95f,.93f,.95f)*(float(n)-sy)+F3(.40f,.55f,.85f)*sy;addPix(P,B.pixel,c*(B.thr*P.invSpp));}
        }
    }
}
// ------------------------------------------------------------------ shading
struct Surf { F3 o,d0,dx,dy,n,pn; F3 c[4]; bool ok; u32 pk; int base; };
template<bool CORNERS> DEV void surface(const Params& P,const Group& g,const Triangle& T,Surf& S){
    F3 v0(T.v0);S.n=norm((F3(T.v1)-v0).cross(F3(T.v2)-v0));S.o=F3(g.o);S.d0=F3(g.d0);S.dx=F3(g.dx);S.dy=F3(g.dy);
    float h=S.n.dot(S.o-v0);if(h<0){h=-h;S.n=S.n*-1.f;}
    S.pn=S.n*-frcp(h); // 1/t = d . pn
    S.ok=h>1e-7f;S.pk=pixKey(P,g.pixel);S.base=int(g.meta>>8)*64;
    if(CORNERS){
    float x[2]={g.r[0]*(1.f/65535.f),g.r[1]*(1.f/65535.f)},y[2]={g.r[2]*(1.f/65535.f),g.r[3]*(1.f/65535.f)};
    for(int j=0;j<4;j++){F3 d=S.d0+S.dx*x[j&1]+S.dy*y[j>>1];float q=d.dot(S.pn);if(!(q>QMIN))S.ok=false;S.c[j]=S.o+d*(1.f/q)+S.n*.001f;}}
}
DEV F3 samplePoint(const Surf& S,int sid){float a,b;jitter(S.pk,sid,a,b);F3 d=S.d0+S.dx*a+S.dy*b;return S.o+d*frcp(d.dot(S.pn))+S.n*.001f;}
struct Blk { F3 F0,F1,F2,Fn; float h0,h1,h2,hn; bool ok; };
DEV Blk blocker(const float4* t,F3 p0,F3 L){
    Blk k;F3 b0=f3(t[0])-p0,b1=f3(t[1])-p0,b2=f3(t[2])-p0,e0=b2-b1,e1=b0-b2,e2=b1-b0,nB=e2.cross(b2-b0);
    float det=L.dot(nB);k.ok=fabsf(det)>=1e-10f;float iv=frcp(det);
    k.F0=e0.cross(L)*iv;k.F1=e1.cross(L)*iv;k.F2=e2.cross(L)*iv;k.Fn=nB*iv;
    k.h0=b1.dot(k.F0);k.h1=b2.dot(k.F1);k.h2=b0.dot(k.F2);k.hn=b0.dot(k.Fn);return k;}
DEV void shade(const Params& P,const Group& g,const Triangle& T,float cosine,int open){
    float val=(P.s.ao?.08f:.28f)*__popcll(g.mask)+.72f*cosine*open;addPix(P,g.pixel,F3(T.color)*(g.thr*(1.f-T.mirror)*P.invSpp*val));}
__global__ void kShadow(Params P,u32 count){
    F3 L=P.light;Slab r;r.iN=r.iF=F3(safeInv(L.x),safeInv(L.y),safeInv(L.z));r.bF=F3();r.neg=(r.iN.x<0)|(r.iN.y<0)<<1|(r.iN.z<0)<<2;
    F3 p0,dl[3];u32 cand[SCAP];int nc=0;Ent st[STK];int sp=0;Ent q={0,0};u32 tb=0,lm=0,lh=0,item=0;int state=FETCH;bool have=false,over=false,dark=false;Chunk ck_={0,0};float cosine=0;
    while(true){
        u32 bf=__ballot_sync(FULL,state==FETCH),bn=__ballot_sync(FULL,state==NODE),bt=__ballot_sync(FULL,state==TRI);
        if(!(bf|bn|bt))break;
        int cf=__popc(bf),cn=__popc(bn),ct=__popc(bt);
        if(cf>=THF||!(bn|bt)){
            if(state==FETCH&&have){
                have=false;const Group& g=P.G[item];
                if(over)fallback(P,g.pixel);
                else if(nc&&!dark)writeRec(P,item,cand,nc,g.pixel);
                else shade(P,g,P.tri[g.tri],cosine,dark?0:__popcll(g.mask));
            }
            u32 nx=grab(&P.c->head,state==FETCH,ck_,count);
            if(state==FETCH){
                item=nx;if(item>=count)state=DONE;
                else{
                    const Group& g=P.G[item];const Triangle& T=P.tri[g.tri];
                    if(g.thr*(1.f-T.mirror)!=0){
                        Surf S;surface<true>(P,g,T,S);
                        if(!S.ok)fallback(P,g.pixel);
                        else{
                            have=true;over=false;nc=0;sp=0;cosine=S.n.dot(L);dark=!(cosine>0);
                            if(dark)cosine=0;
                            else{
                                state=NODE;F3 lo=S.c[0],hi=S.c[0];
                                for(int j=1;j<4;j++){F3 c=S.c[j];lo=F3(fminf(lo.x,c.x),fminf(lo.y,c.y),fminf(lo.z,c.z));hi=F3(fmaxf(hi.x,c.x),fmaxf(hi.y,c.y),fmaxf(hi.z,c.z));}
                                r.oN=F3(r.neg&1?lo.x:hi.x,r.neg&2?lo.y:hi.y,r.neg&4?lo.z:hi.z);r.oF=F3(r.neg&1?hi.x:lo.x,r.neg&2?hi.y:lo.y,r.neg&4?hi.z:lo.z);
                                p0=S.c[0];for(int j=0;j<3;j++)dl[j]=S.c[j+1]-p0;q={0,permute(1u,r.neg)|1u<<8};
                            }
                        }
                    }
                }
            }
        }else if(cn>=ct){
            if(state==NODE){
                u32 ni=popNode(q,r.neg);if(q.bits&255&&sp<STK)st[sp++]=q;
                NodeHits x=testNode<true>(P.nodes,ni,r,0.f,1e30f);
                q.base=x.cb;q.bits=permute(x.h&x.im,r.neg)|x.im<<8;tb=x.tb;lm=x.lm;lh=leafBits(x.h,x.lm);
                if(lh)state=TRI;else if(!(q.bits&255)){if(sp)q=st[--sp];else state=FETCH;}
            }
        }else if(state==TRI){
            int s=__ffs(lh)-1;lh&=lh-1;u32 ti=tb+__popc(lm&((1u<<s)-1));Blk k=blocker(P.ltri+3*size_t(ti),p0,L);
            if(k.ok){
                float m0=k.h0,m1=k.h1,m2=k.h2,mt=k.hn,mnt=k.hn,mi=fminf(k.h0,fminf(k.h1,k.h2));
                #pragma unroll
                for(int j=0;j<3;j++){float a=k.h0-dl[j].dot(k.F0),b=k.h1-dl[j].dot(k.F1),c=k.h2-dl[j].dot(k.F2),z=k.hn-dl[j].dot(k.Fn);
                    m0=fmaxf(m0,a);m1=fmaxf(m1,b);m2=fmaxf(m2,c);mt=fmaxf(mt,z);mnt=fminf(mnt,z);mi=fminf(mi,fminf(a,fminf(b,c)));}
                if(m0>=0&&m1>=0&&m2>=0&&mt>.0002f){
                    if(mi>=0&&mnt>.0002f){dark=true;lh=0;sp=0;q.bits=0;}
                    else if(nc==SCAP){over=true;lh=0;sp=0;q.bits=0;}
                    else cand[nc++]=ti;
                }
            }
            if(!lh){state=NODE;if(!(q.bits&255)){if(sp)q=st[--sp];else state=FETCH;}}
        }
    }
}
__global__ void kShadowResolve(Params P){
    int lane=threadIdx.x&31;F3 L=P.light;u32 kc=0;const u32 total=min(((volatile u32*)&P.c->recs)[0],P.capG);
    while(true){
        if(!(kc&(RB-1))){if(lane==0)kc=atomicAdd(&P.c->head,(u32)RB);kc=__shfl_sync(FULL,kc,0);}
        u32 k=kc++;if(k>=total)break;
        Rec rc=P.R[k];if(rc.i==INV)continue;
        const Group& g=P.G[rc.i];const Triangle& T=P.tri[g.tri];Surf S;surface<false>(P,g,T,S);u64 mask=g.mask;
        F3 q[2];bool op[2];F3 p0=samplePoint(S,S.base);
        #pragma unroll
        for(int t=0;t<2;t++){op[t]=mask>>(lane+32*t)&1;q[t]=samplePoint(S,S.base+lane+32*t)-p0;}
        for(int c=0;c<int(rc.n);c++){
            Blk b=blocker(P.ltri+3*size_t(P.pool[rc.off+c]),p0,L);
            #pragma unroll
            for(int t=0;t<2;t++)if(b.h0-q[t].dot(b.F0)>=0&&b.h1-q[t].dot(b.F1)>=0&&b.h2-q[t].dot(b.F2)>=0&&b.hn-q[t].dot(b.Fn)>.0002f)op[t]=false;
            if(!__any_sync(FULL,op[0]||op[1]))break;
        }
        int n=__popc(__ballot_sync(FULL,op[0]))+__popc(__ballot_sync(FULL,op[1]));
        if(lane==0)shade(P,g,T,S.n.dot(L),n);
    }
}
// ------------------------------------------------------------------ ambient occlusion
DEV F3 aoDir(u32 key,F3 tx,F3 ty,F3 n){
    float x=2.f*sample<float>(key^0x68bc21ebu)-1.f,y=2.f*sample<float>(key^0x02e5be93u)-1.f,z=.25f+.75f*sample<float>(key^0x967a889bu);
    return norm(tx*x+ty*y+n*z);}
DEV void basis(F3 n,F3& tx,F3& ty){F3 axis=fabsf(n.z)<.8f?F3(0,0,1):F3(0,1,0);tx=norm(axis.cross(n));ty=n.cross(tx);}
#define CELLS 96
DEV int dirCell(F3 d){ // cube map, 4x4 cells per face; every cell has constant direction signs
    float ax=fabsf(d.x),ay=fabsf(d.y),az=fabsf(d.z);int f;float m,u,v;
    if(ax>=ay&&ax>=az){f=d.x<0;m=ax;u=d.y;v=d.z;}else if(ay>=az){f=2+(d.y<0);m=ay;u=d.z;v=d.x;}else{f=4+(d.z<0);m=az;u=d.x;v=d.y;}
    float s=2.f*frcp(m);int iu=min(3,int(u*s+2.f)),iv=min(3,int(v*s+2.f));return f*16+iv*4+iu;}
__global__ void kGroupKey(Params P,u32 count,u32* val){
    u32 i=blockIdx.x*blockDim.x+threadIdx.x;if(i>=count)return;
    const Group& g=P.G[i];const Triangle& T=P.tri[g.tri];Surf S;surface<false>(P,g,T,S);
    F3 d=S.d0+S.dx*((g.r[0]+g.r[1])*(.5f/65535.f))+S.dy*((g.r[2]+g.r[3])*(.5f/65535.f));F3 c=S.o+d*frcp(d.dot(S.pn));
    float x=fminf(fmaxf((c.x+33.f)*(1024.f/66.f),0.f),1023.f),y=fminf(fmaxf((c.y+33.f)*(1024.f/66.f),0.f),1023.f),z=fminf(fmaxf((c.z+33.f)*(1024.f/66.f),0.f),1023.f);
    u32 m=u32(spread(u64(x))|spread(u64(y))<<1|spread(u64(z))<<2);
    F3 n=S.n;float ax=fabsf(n.x),ay=fabsf(n.y),az=fabsf(n.z);u32 f=ax>=ay&&ax>=az?(n.x<0):ay>=az?2+(n.y<0):4+(n.z<0);
    P.gkey[i]=(m<<2|(f&3));val[i]=i;
}
#ifndef PBR
#define PBR 12
#endif
#ifndef THA
#define THA 20
#define CELLC
#endif
#ifndef TW
#define TW 2
#endif
#ifndef PG
#define PG 32
#endif
#ifndef NREP
#define NREP 22
#endif
#ifndef PBK
#define PBK 10
#endif
struct GS { F3 o,d0,dx,dy,pn,n,tx; u32 pk,dk; int base; u32 live; u64 mask; };
// A block takes PG spatially adjacent groups, bins their AO rays by direction cell and traces them in that order.
__global__ void kAoPacket(Params P,u32 first,u32 count,int aoFirst,int aoEnd){
    __shared__ unsigned short list[PG*64];__shared__ u32 cnt[CELLS];__shared__ u32 qhead,blk;__shared__ u32 opn[PG];alignas(8) __shared__ char gsm[PG*sizeof(GS)];GS* gs=(GS*)gsm;
#ifdef CELLC
    __shared__ unsigned char cc[PG*64];
#endif
    const int tid=threadIdx.x,lane=tid&31;const float lim=P.s.ao_radius;Ent st[STK];
    while(true){
        if(tid==0)blk=atomicAdd(&P.c->head,(u32)PG);
        __syncthreads();const u32 b0=blk;if(b0>=count)break;
        const u32 ng=min((u32)PG,count-b0);
        if(tid<PG){opn[tid]=0;GS u;u.live=0;u.mask=0;
            if(tid<int(ng)){const Group& g=P.G[P.gord[first+b0+tid]];const Triangle& T=P.tri[g.tri];
                if(g.thr*(1.f-T.mirror)!=0){Surf S;surface<false>(P,g,T,S);F3 ty;basis(S.n,u.tx,ty);u.o=S.o+S.n*.001f;u.d0=S.d0;u.dx=S.dx;u.dy=S.dy;u.pn=S.pn;u.n=S.n;
                    u.pk=S.pk;u.dk=S.pk+u32(g.meta&255)*0xc2b2ae35u;u.base=S.base;u.live=1;u.mask=g.mask;}}
            gs[tid]=u;}
        __syncthreads();
        for(int a=aoFirst;a<aoEnd;a++){
            if(tid<CELLS)cnt[tid]=0;
            __syncthreads();
            {
                const u32 gi=u32(tid)*PG/128;const int per=128/PG;u32 bits=0,sk=0;int jb=0;F3 n,tx,ty;
                const GS& u=gs[gi];
                if(u.live){n=u.n;tx=u.tx;ty=n.cross(tx);jb=(tid%per)*(64/per);bits=u32(u.mask>>jb)&(per==4?0xffffu:FULL);sk=u.dk+u32(a)*0x27d4eb2du+u32(u.base+jb)*0x85ebca6bu;}
#ifdef CELLC
                for(u32 m=bits;m;m&=m-1){int j=__ffs(m)-1,c=dirCell(aoDir(sk+u32(j)*0x85ebca6bu,tx,ty,n));cc[gi*64+jb+j]=(unsigned char)c;atomicAdd(&cnt[c],1u);}
#else
                for(u32 m=bits;m;m&=m-1)atomicAdd(&cnt[dirCell(aoDir(sk+u32(__ffs(m)-1)*0x85ebca6bu,tx,ty,n))],1u);
#endif
                __syncthreads();
                u32 off=0,tot=0;for(int k=0;k<CELLS;k++){u32 c=cnt[k];if(k<tid)off+=c;tot+=c;}
                __syncthreads();
                if(tid<CELLS)cnt[tid]=off;if(tid==0){qhead=0;blk=tot;}
                __syncthreads();
                for(u32 m=bits;m;m&=m-1){int j=__ffs(m)-1;
#ifdef CELLC
                    u32 w=atomicAdd(&cnt[cc[gi*64+jb+j]],1u);
#else
                    u32 w=atomicAdd(&cnt[dirCell(aoDir(sk+u32(j)*0x85ebca6bu,tx,ty,n))],1u);
#endif
                    list[w]=(unsigned short)(gi<<6|(jb+j));}
                __syncthreads();
            }
            const u32 tot=blk;
            F3 o,d,inv;u32 neg=0,gi=0;int sp=0;Ent q={0,0};u32 tb=0,lm=0,lh=0,tb2=0,lm2=0,lh2=0;int state=FETCH;
            while(true){
                bool cN=state==NODE&&(q.bits&255)&&!lh2,cT=state==NODE&&lh;
                u32 bf=__ballot_sync(FULL,state==FETCH),bn=__ballot_sync(FULL,cN),bt=__ballot_sync(FULL,cT);
                if(!(bf|bn|bt))break;
                int cf=__popc(bf),cn=__popc(bn),ct=__popc(bt);
                if(cf>=THA||!(bn|bt)){
                    int lead=__ffs(bf)-1;u32 b=0;if(lane==lead)b=atomicAdd(&qhead,(u32)cf);b=__shfl_sync(FULL,b,lead)+__popc(bf&((1u<<lane)-1));
                    if(state==FETCH){
                        if(b>=tot)state=DONE;
                        else{
                            u32 e=list[b];gi=e>>6;const GS& u=gs[gi];int sid=u.base+int(e&63);float sx,sy;jitter(u.pk,sid,sx,sy);
                            F3 dd=u.d0+u.dx*sx+u.dy*sy;o=u.o+dd*frcp(dd.dot(u.pn));d=aoDir(u.dk+u32(sid)*0x85ebca6bu+u32(a)*0x27d4eb2du,u.tx,u.n.cross(u.tx),u.n);
                            inv=F3(safeInv(d.x),safeInv(d.y),safeInv(d.z));neg=(inv.x<0)|(inv.y<0)<<1|(inv.z<0)<<2;
                            sp=0;q.base=0;q.bits=permute(1u,neg)|1u<<8;state=NODE;
                        }
                    }
                }else if(cn>=ct*TW){
                    do{
                    if(cN){
                        u32 ni=popNode(q,neg);if(q.bits&255&&sp<STK)st[sp++]=q;
                        Slab r;r.oN=o;r.iN=inv;r.neg=neg;
                        NodeHits x=testNode<false>(P.nodes,ni,r,.0001f,lim);
                        q.base=x.cb;q.bits=permute(x.h&x.im,neg)|x.im<<8;u32 l=leafBits(x.h,x.lm);
                        if(l){if(!lh){lh=l;tb=x.tb;lm=x.lm;}else{lh2=l;tb2=x.tb;lm2=x.lm;}}
                        if(!(q.bits&255)){if(sp)q=st[--sp];else if(!lh){atomicAdd(&opn[gi],1u);state=FETCH;}}
                    }
                    cN=state==NODE&&(q.bits&255)&&!lh2;
                    }while(__popc(__ballot_sync(FULL,cN))>=NREP);
                }else if(cT){
                    int s=__ffs(lh)-1;lh&=lh-1;const float4* t=P.ltri+3*size_t(tb+__popc(lm&((1u<<s)-1)));float z;
                    if(triHit(f3(t[0]),f3(t[1]),f3(t[2]),o,d,lim,z)){state=FETCH;lh=lh2=0;}
                    else if(!lh){lh=lh2;tb=tb2;lm=lm2;lh2=0;if(!lh&&!(q.bits&255)){atomicAdd(&opn[gi],1u);state=FETCH;}}
                }
            }
            __syncthreads();
        }
        if(tid<int(ng)&&opn[tid]){const Group& g=P.G[P.gord[first+b0+tid]];const Triangle& T=P.tri[g.tri];addPix(P,g.pixel,F3(T.color)*(g.thr*(1.f-T.mirror)*P.invSpp*.20f*opn[tid]/P.s.ao));}
        __syncthreads();
    }
}
__global__ void kClearPix(Params P,u32 count){u32 i=blockIdx.x*blockDim.x+threadIdx.x;if(i>=count)return;float* o=P.out+3*size_t(P.F[i]);o[0]=o[1]=o[2]=0;}
__global__ void kFallback(Params P,u64 first,u64 count){
    u64 i=u64(blockIdx.x)*blockDim.x+threadIdx.x;if(i>=count)return;i+=first;
    u32 pixel=P.F[i/P.s.spp];Query q(P);F3 c=radiance<float>(P.s,int(pixel),int(i%P.s.spp),q);addPix(P,pixel,c*P.invSpp);
}
// ------------------------------------------------------------------ host
static BuildP bp;static Params pp;static char* staging;static size_t stagingN;static void* sortTmp;static size_t sortTmpN;static u64* key2;static u32* val2;static Triangle* dtri;
static int capTri,capPix;static u32 *gkey2,*gval1,*gval2;static void* gsortTmp;static size_t gsortN;static Counters* hc;
template<class T> static void alloc(T*& p,size_t n){ck(cudaMalloc((void**)&p,std::max<size_t>(n,64)*sizeof(T)));}
void init(int mt,int mp,int ms){
    capTri=mt;capPix=mp;size_t n=mt;
    alloc(dtri,n);alloc(bp.key,n);alloc(bp.val,n);alloc(key2,n);alloc(val2,n);alloc(bp.b2,2*n);alloc(bp.idx,n);alloc(bp.pidx,n);alloc(bp.task,n+8);alloc(bp.nodes,8*(n+8));alloc(bp.ltri,3*n+3);alloc(bp.c,1);
    cub::DoubleBuffer<u64> k(bp.key,key2);cub::DoubleBuffer<u32> v(bp.val,val2);
    ck(cub::DeviceRadixSort::SortPairs(nullptr,sortTmpN,k,v,mt,0,63));ck(cudaMalloc(&sortTmp,std::max<size_t>(sortTmpN,1024)));
    stagingN=n*sizeof(Triangle);ck(cudaHostAlloc((void**)&staging,stagingN+64,cudaHostAllocWriteCombined));
    ck(cudaHostAlloc((void**)&hc,sizeof(Counters),0));
    size_t cg=std::min<size_t>(size_t(mp)*std::min(ms,3)+1000000,8000000);pp.capG=u32(cg);
    alloc(pp.G,cg);alloc(pp.M,cg);alloc(pp.R,cg);pp.capPool=32000000;
    alloc(pp.gkey,cg);alloc(gkey2,cg);alloc(gval1,cg);alloc(gval2,cg);
    {cub::DoubleBuffer<u32> gk(pp.gkey,gkey2),gv(gval1,gval2);ck(cub::DeviceRadixSort::SortPairs(nullptr,gsortN,gk,gv,int(cg),0,32));ck(cudaMalloc(&gsortTmp,gsortN));}alloc(pp.pool,pp.capPool);alloc(pp.F,mp);alloc(pp.flag,(size_t(mp)+31)/32);
}
static void getCounters(){ck(cudaMemcpy(hc,bp.c,sizeof(Counters),cudaMemcpyDeviceToHost));}
static int blocks(u32 n,int b){return int((n+b-1)/b);}
#ifdef PROF
static std::chrono::steady_clock::time_point T0;
static void mark(const char* s){ck(cudaDeviceSynchronize());auto t=std::chrono::steady_clock::now();fprintf(stderr,"  %-10s %.3f\n",s,std::chrono::duration<double,std::milli>(t-T0).count());T0=std::chrono::steady_clock::now();}
#else
#define mark(x)
#endif
void render(const Scene& s,float* out){
#ifdef PROF
    ck(cudaDeviceSynchronize());T0=std::chrono::steady_clock::now();
#endif
    int n=s.triangle_count;size_t bytes=size_t(n)*sizeof(Triangle);
    {
        const size_t CH=512<<10;int nc=int((bytes+CH-1)/CH),nt=nc>=8?UPT:1;
        std::vector<std::atomic<int>> ready(nc);for(auto& r:ready)r.store(0,std::memory_order_relaxed);std::atomic<int> next{0};
        auto copy=[&]{for(int i;(i=next.fetch_add(1))<nc;){size_t o=i*CH;memcpy(staging+o,(const char*)s.triangles+o,std::min(CH,bytes-o));ready[i].store(1,std::memory_order_release);}};
        std::vector<std::thread> th;for(int i=1;i<nt;i++)th.emplace_back(copy);
        for(int i=0;i<nc;i++){
            while(!ready[i].load(std::memory_order_acquire)){int j=next.fetch_add(1);if(j<nc){size_t o=j*CH;memcpy(staging+o,(const char*)s.triangles+o,std::min(CH,bytes-o));ready[j].store(1,std::memory_order_release);}else std::this_thread::yield();}
            size_t o=i*CH;ck(cudaMemcpyAsync((char*)dtri+o,staging+o,std::min(CH,bytes-o),cudaMemcpyHostToDevice));
        }
        for(auto& t:th)t.join();
    }
    mark("upload");
    ck(cudaMemsetAsync(bp.c,0,sizeof(Counters)));ck(cudaMemsetAsync(bp.task,0xff,size_t(n)*4));
    bp.n=n;bp.tri=dtri;
    kMorton<<<blocks(n,256),256>>>(n,dtri,bp.key,bp.val);
    cub::DoubleBuffer<u64> k(bp.key,key2);cub::DoubleBuffer<u32> v(bp.val,val2);
    size_t tn=std::max<size_t>(sortTmpN,1024);if(n>1)ck(cub::DeviceRadixSort::SortPairs(sortTmp,tn,k,v,n,0,63));
    mark("sort");
    kLeaves<<<blocks(n,256),256>>>(bp,k.Current(),v.Current());
    kHploc<<<blocks(n,64),64>>>(bp,k.Current());
    mark("hploc");
    static const u32 one=1;u32 rootTask=n==1?0:2*n-2;
    ck(cudaMemcpyAsync(&bp.c->nodes,&one,4,cudaMemcpyHostToDevice));ck(cudaMemcpyAsync(bp.task,&rootTask,4,cudaMemcpyHostToDevice));
    kCollapse<<<std::min(76,blocks(n,128)),128>>>(bp);
    mark("collapse");
    pp.s=s;pp.s.triangles=nullptr;pp.light=V<float>(s.light).unit();pp.tri=dtri;pp.nodes=bp.nodes;pp.ltri=bp.ltri;pp.out=out;pp.c=bp.c;pp.invSpp=1.f/s.spp;
    size_t np=size_t(s.width)*s.height;
    ck(cudaMemsetAsync(out,0,np*12));ck(cudaMemsetAsync(pp.flag,0,(np+31)/32*4));
    u32 tiles=u32((s.width+7)/8)*u32((s.height+7)/8)*64;
    int batches=(s.spp+63)/64;double per=double(std::min(s.spp,64))*(2+s.ao);
    u32 chunk=u32(std::min<double>(tiles,std::max(65536.,4e8/per)));
    chunk=std::min(chunk,std::max(65536u,pp.capG/2));chunk=(chunk+63)&~63u;
    u32 fb=0;
    auto reset=[&](bool recs){if(recs)ck(cudaMemsetAsync(&bp.c->recs,0,12));else ck(cudaMemsetAsync(&bp.c->head,0,4));};
    const int PB=76*8;
    for(int b=0;b<batches;b++)for(u32 f=0;f<tiles;f+=chunk){
        u32 cn=std::min(chunk,tiles-f);
        ck(cudaMemsetAsync(bp.c,0,20));
        kBeams<<<std::min(PB,blocks(cn,128)),128>>>(pp,0,f,cn,b);mark("beams0");
        reset(false);kResolve<<<76*PBR,128>>>(pp,0,b);
        u32 done=0;getCounters();mark("resolve0");
        for(int d=1;d<s.max_depth&&hc->mirrors>done;d++){u32 e=std::min(hc->mirrors,pp.capG);if(e<=done)break;
            reset(true);kBeams<<<std::min(PB,blocks(e-done,128)),128>>>(pp,d,done,e-done,b);mark("beams");
            reset(false);kResolve<<<76*PBR,128>>>(pp,d,b);done=e;getCounters();mark("resolve");}
        u32 ng=std::min(hc->groups,pp.capG);
        if(ng){
            reset(true);kShadow<<<std::min(PB,blocks(ng,128)),128>>>(pp,ng);mark("shadow");
            reset(false);kShadowResolve<<<76*PBR,128>>>(pp);mark("shresolve");
            if(s.ao){
                {
                    kGroupKey<<<blocks(ng,128),128>>>(pp,ng,gval1);
                    cub::DoubleBuffer<u32> gk(pp.gkey,gkey2),gv(gval1,gval2);size_t gt=gsortN;
                    ck(cub::DeviceRadixSort::SortPairs(gsortTmp,gt,gk,gv,ng,0,32));pp.gord=gv.Current();mark("gsort");
                }
                u32 st=u32(std::max(16384.,3e8/(double(std::min(s.spp,64))*std::min(s.ao,16))));
                for(int a=0;a<s.ao;a+=16)for(u32 x=0;x<ng;x+=st){reset(false);u32 c=std::min(st,ng-x);kAoPacket<<<std::min(76*PBK,blocks(c,PG)),128>>>(pp,x,c,a,std::min(a+16,s.ao));}
                mark("aotrace");
            }
        }
#ifdef PROF
        getCounters();fprintf(stderr,"groups %u mirrors %u recs %u pool %u fb %u nodes %u\n",hc->groups,hc->mirrors,hc->recs,hc->pool,hc->fallback,hc->nodes);
#endif
    }
    getCounters();fb=hc->fallback;
    if(fb){
        kClearPix<<<blocks(fb,128),128>>>(pp,fb);
        u64 tot=u64(fb)*s.spp,st=u64(std::max(65536.,2e8/(double(s.max_depth)*(2+s.ao))));
        for(u64 x=0;x<tot;x+=st){u64 c=std::min(st,tot-x);kFallback<<<blocks(u32(c),64),64>>>(pp,x,c);}
    }
    mark("fallback");
    ck(cudaGetLastError());
}
