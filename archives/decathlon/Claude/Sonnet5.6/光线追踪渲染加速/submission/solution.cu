#include "render_math.cuh"
#include <cstdio>
#include <cstdlib>
#include <algorithm>

#define CK(x) do{cudaError_t e_=(x);if(e_!=cudaSuccess){fprintf(stderr,"solution: %s line %d\n",cudaGetErrorString(e_),__LINE__);exit(2);}}while(0)
typedef unsigned long long u64;
typedef unsigned int u32;

// ---------------------------------------------------------------- layout
struct Node8 {
    float p[3]; u32 exp_imask;
    u32 child_base, tri_base, meta0, meta1;
    u32 lox0, lox1, loy0, loy1, loz0, loz1, hix0, hix1, hiy0, hiy1, hiz0, hiz1;
};
static_assert(sizeof(Node8)==80,"node");
struct alignas(16) TriW { float4 a, b, c; };   // v0 + id, e1, e2

struct Dev {
    Triangle* tri;            // uploaded input
    u64 *key0, *key1; int *idx0, *idx1;
    float4 *nlo, *nhi; int *ncnt;      // binary nodes, w = left / right
    float4 *clo, *chi, *clo2, *chi2;   // clusters, w = node id / count
    int *nn, *rank, *bcnt, *pn, *pnode;
    Node8* n8; TriW* tw; float4* mat;
    int2 *q0, *q1; int *cnt;           // cnt[0]=nodes8, [1]=tris, [2]=queue
};
static Dev D;
static struct Cand* CD;
static int *RS_hist;
static int MAXT, MAXP;

// ---------------------------------------------------------------- build
__device__ inline u64 expand16(u32 v){
    u64 x=v&0xffff;
    x=(x|(x<<32))&0x001f00000000ffffull;
    x=(x|(x<<16))&0x001f0000ff0000ffull;
    x=(x|(x<<8))&0x100f00f00f00f00full;
    x=(x|(x<<4))&0x10c30c30c30c30c3ull;
    x=(x|(x<<2))&0x1249249249249249ull;
    return x;
}
__global__ void k_morton(const Triangle* T,int n,u64* key,int* idx){
    int i=blockIdx.x*blockDim.x+threadIdx.x; if(i>=n)return;
    const Triangle& t=T[i];
    u32 q[3];
    for(int k=0;k<3;k++){
        float lo=fminf(t.v0[k],fminf(t.v1[k],t.v2[k])),hi=fmaxf(t.v0[k],fmaxf(t.v1[k],t.v2[k]));
        float c=(0.5f*(lo+hi)+32.0f)*(65536.0f/64.0f);
        q[k]=(u32)fminf(fmaxf(c,0.f),65535.f);
    }
    key[i]=(expand16(q[0])<<2)|(expand16(q[1])<<1)|expand16(q[2]);
    idx[i]=i;
}
#define PAD 1e-4f
__global__ void k_leaves(const Triangle* T,int n,const int* order,float4* nlo,float4* nhi,int* ncnt,float4* clo,float4* chi){
    int i=blockIdx.x*blockDim.x+threadIdx.x; if(i>=n)return;
    const Triangle& t=T[order[i]];
    float lo[3],hi[3];
    for(int k=0;k<3;k++){
        lo[k]=fminf(t.v0[k],fminf(t.v1[k],t.v2[k]))-PAD;
        hi[k]=fmaxf(t.v0[k],fmaxf(t.v1[k],t.v2[k]))+PAD;
    }
    nlo[i]=make_float4(lo[0],lo[1],lo[2],__int_as_float(-1));
    nhi[i]=make_float4(hi[0],hi[1],hi[2],__int_as_float(order[i]));
    ncnt[i]=1;
    clo[i]=make_float4(lo[0],lo[1],lo[2],__int_as_float(i));
    chi[i]=make_float4(hi[0],hi[1],hi[2],__int_as_float(1));
}
__device__ inline float merged_area(const float4&a0,const float4&a1,const float4&b0,const float4&b1){
    float x=fmaxf(a1.x,b1.x)-fminf(a0.x,b0.x);
    float y=fmaxf(a1.y,b1.y)-fminf(a0.y,b0.y);
    float z=fmaxf(a1.z,b1.z)-fminf(a0.z,b0.z);
    return x*y+y*z+z*x;
}
#define RAD 14
__global__ void k_nn(const float4* clo,const float4* chi,int n,int* nn){
    __shared__ float4 slo[256+2*RAD],shi[256+2*RAD];
    int base=blockIdx.x*256, t=threadIdx.x;
    for(int k=t;k<256+2*RAD;k+=256){
        int j=base-RAD+k;
        if(j>=0&&j<n){slo[k]=__ldg(&clo[j]);shi[k]=__ldg(&chi[j]);}
    }
    __syncthreads();
    int i=base+t; if(i>=n)return;
    int li=t+RAD;
    float4 a0=slo[li],a1=shi[li];
    float best=1e38f;int bj=-1;
    int lo=max(0,i-RAD),hi=min(n-1,i+RAD);
    for(int j=lo;j<=hi;j++){
        if(j==i)continue;
        float a=merged_area(a0,a1,slo[j-base+RAD],shi[j-base+RAD]);
        // symmetric tie break: (area, min index, max index)
        if(a<best){best=a;bj=j;}
        else if(a==best){
            int x0=i^j,x1=i^bj;
            if(x0<x1||(x0==x1&&min(i,j)<min(i,bj)))bj=j;
        }
    }
    nn[i]=bj;
}
__global__ void k_merge(const float4* clo,const float4* chi,int n,const int* nn,float4* nlo,float4* nhi,int* ncnt,
                        float4* olo,float4* ohi,int* rank,int* bcnt,int* pnode){
    __shared__ int flag[256];
    __shared__ int bsum;
    int base=blockIdx.x*256,t=threadIdx.x,i=base+t;
    int valid=0;
    float4 lo,hi;
    if(i<n){
        int j=nn[i];
        lo=clo[i];hi=chi[i];valid=1;
        if(j>=0&&nn[j]==i){
            if(i<j){
                float4 l2=clo[j],h2=chi[j];
                int a=__float_as_int(lo.w),b=__float_as_int(l2.w);
                int c=__float_as_int(hi.w)+__float_as_int(h2.w);
                int id=atomicAdd(pnode,1);
                float4 m0=make_float4(fminf(lo.x,l2.x),fminf(lo.y,l2.y),fminf(lo.z,l2.z),__int_as_float(a));
                float4 m1=make_float4(fmaxf(hi.x,h2.x),fmaxf(hi.y,h2.y),fmaxf(hi.z,h2.z),__int_as_float(b));
                nlo[id]=m0;nhi[id]=m1;ncnt[id]=c;
                lo=m0;lo.w=__int_as_float(id);hi=m1;hi.w=__int_as_float(c);
            } else valid=0;
        }
        olo[i]=lo;ohi[i]=hi;
    }
    flag[t]=valid;
    __syncthreads();
    if(t==0){
        int s=0;
        for(int k=0;k<256;k++){int f=flag[k];flag[k]=s;s+=f;}
        bsum=s;
    }
    __syncthreads();
    if(i<n)rank[i]=valid?flag[t]:-1;
    if(t==0)bcnt[blockIdx.x]=bsum;
}
__global__ void k_scan(int* bcnt,int nb,int* pn){
    int s=0;
    for(int k=0;k<nb;k++){int c=bcnt[k];bcnt[k]=s;s+=c;}
    *pn=s;
}
__global__ void k_scatter(const float4* ilo,const float4* ihi,int n,const int* rank,const int* bcnt,float4* olo,float4* ohi){
    int i=blockIdx.x*256+threadIdx.x; if(i>=n)return;
    int r=rank[i]; if(r<0)return;
    int p=bcnt[blockIdx.x]+r;
    olo[p]=ilo[i];ohi[p]=ihi[i];
}
// ---------------- collapse binary -> 8 wide
__device__ inline float half_area(const float4&a,const float4&b){
    float x=b.x-a.x,y=b.y-a.y,z=b.z-a.z;return x*y+y*z+z*x;
}
__global__ void k_collapse(Dev d,int nq,const int2* qin,int2* qout){
    int i=blockIdx.x*blockDim.x+threadIdx.x; if(i>=nq)return;
    int node=qin[i].x, out=qin[i].y;
    int ch[8];float ar[8];int nc=0;
    if(d.ncnt[node]<=3){ch[0]=node;nc=1;ar[0]=-1;}
    else{
        ch[0]=__float_as_int(d.nlo[node].w);ch[1]=__float_as_int(d.nhi[node].w);nc=2;
        for(int k=0;k<2;k++)ar[k]=d.ncnt[ch[k]]>3?half_area(d.nlo[ch[k]],d.nhi[ch[k]]):-1.f;
        while(nc<8){
            int b=-1;float best=-0.5f;
            for(int k=0;k<nc;k++)if(ar[k]>best){best=ar[k];b=k;}
            if(b<0)break;
            int c=ch[b];
            int l=__float_as_int(d.nlo[c].w),r=__float_as_int(d.nhi[c].w);
            ch[b]=l;ar[b]=d.ncnt[l]>3?half_area(d.nlo[l],d.nhi[l]):-1.f;
            ch[nc]=r;ar[nc]=d.ncnt[r]>3?half_area(d.nlo[r],d.nhi[r]):-1.f;nc++;
        }
    }
    float4 lo[8],hi[8];
    float nl[3]={1e30f,1e30f,1e30f},nh[3]={-1e30f,-1e30f,-1e30f};
    for(int k=0;k<nc;k++){
        lo[k]=d.nlo[ch[k]];hi[k]=d.nhi[ch[k]];
        nl[0]=fminf(nl[0],lo[k].x);nl[1]=fminf(nl[1],lo[k].y);nl[2]=fminf(nl[2],lo[k].z);
        nh[0]=fmaxf(nh[0],hi[k].x);nh[1]=fmaxf(nh[1],hi[k].y);nh[2]=fmaxf(nh[2],hi[k].z);
    }
    // greedy octant slot assignment
    int slot_child[8];for(int s=0;s<8;s++)slot_child[s]=-1;
    u32 used=0;
    float cx=nl[0]+nh[0],cy=nl[1]+nh[1],cz=nl[2]+nh[2];
    for(int it=0;it<nc;it++){
        float best=1e38f;int bk=-1,bs=-1;
        for(int k=0;k<nc;k++){
            if(used&(1u<<k))continue;
            float dx=lo[k].x+hi[k].x-cx,dy=lo[k].y+hi[k].y-cy,dz=lo[k].z+hi[k].z-cz;
            for(int s=0;s<8;s++){
                if(slot_child[s]>=0)continue;
                float c=((s&4)?-dx:dx)+((s&2)?-dy:dy)+((s&1)?-dz:dz);
                if(c<best){best=c;bk=k;bs=s;}
            }
        }
        if(bk<0){for(int k=0;k<nc;k++)if(!(used&(1u<<k))){bk=k;break;}for(int s=0;s<8;s++)if(slot_child[s]<0){bs=s;break;}}
        used|=1u<<bk;slot_child[bs]=bk;
    }
    int ni=0,nt=0;
    for(int s=0;s<8;s++){int k=slot_child[s];if(k<0)continue;int c=d.ncnt[ch[k]];if(c>3)ni++;else nt+=c;}
    int cbase=ni?atomicAdd(&d.cnt[0],ni):0;
    int tbase=nt?atomicAdd(&d.cnt[1],nt):0;
    int qpos=ni?atomicAdd(&d.cnt[2],ni):0;
    Node8 nd;
    float p[3]={nl[0],nl[1],nl[2]},sc[3];u32 eb[3];
    for(int a=0;a<3;a++){
        float ext=(nh[a]-nl[a])/255.0f;
        int e;frexpf(fmaxf(ext,1e-30f),&e);
        e=max(-100,min(e,100));
        eb[a]=e+127;sc[a]=ldexpf(1.0f,e);
    }
    u32 imask=0,meta[2]={0,0},q[6][2]={{0,0},{0,0},{0,0},{0,0},{0,0},{0,0}};
    int ci=0,to=0;
    for(int s=0;s<8;s++){
        int k=slot_child[s];
        int sh=(s&3)*8,w=s>>2;
        if(k<0){ // empty: inverted box
            q[0][w]|=255u<<sh;q[1][w]|=255u<<sh;q[2][w]|=255u<<sh;
            continue;
        }
        float lv[3]={lo[k].x,lo[k].y,lo[k].z},hv[3]={hi[k].x,hi[k].y,hi[k].z};
        for(int a=0;a<3;a++){
            float l=floorf((lv[a]-p[a])/sc[a]),h=ceilf((hv[a]-p[a])/sc[a]);
            u32 ql=(u32)fminf(fmaxf(l,0.f),255.f),qh=(u32)fminf(fmaxf(h,0.f),255.f);
            q[a][w]|=ql<<sh;q[3+a][w]|=qh<<sh;
        }
        int c=ch[k],count=d.ncnt[c];
        if(count>3){
            imask|=1u<<s;
            meta[w]|=(u32)((1<<5)|(24+s))<<sh;
            qout[qpos+ci]=make_int2(c,cbase+ci);ci++;
        }else{
            u32 unary=(1u<<count)-1;
            meta[w]|=((unary<<5)|to)<<sh;
            int stack[8],sp=0;stack[sp++]=c;
            while(sp){
                int x=stack[--sp];
                int l=__float_as_int(d.nlo[x].w);
                if(l<0){
                    int orig=__float_as_int(d.nhi[x].w);
                    const Triangle& t=d.tri[orig];
                    float4 a=make_float4(t.v0[0],t.v0[1],t.v0[2],__int_as_float(orig));
                    float4 b=make_float4(t.v1[0]-t.v0[0],t.v1[1]-t.v0[1],t.v1[2]-t.v0[2],0);
                    float4 cc=make_float4(t.v2[0]-t.v0[0],t.v2[1]-t.v0[1],t.v2[2]-t.v0[2],0);
                    TriW tw={a,b,cc};d.tw[tbase+to]=tw;
                    d.mat[tbase+to]=make_float4(t.color[0],t.color[1],t.color[2],t.mirror);
                    to++;
                }else{stack[sp++]=__float_as_int(d.nhi[x].w);stack[sp++]=l;}
            }
        }
    }
    nd.p[0]=p[0];nd.p[1]=p[1];nd.p[2]=p[2];
    nd.exp_imask=eb[0]|(eb[1]<<8)|(eb[2]<<16)|(imask<<24);
    nd.child_base=cbase;nd.tri_base=tbase;nd.meta0=meta[0];nd.meta1=meta[1];
    nd.lox0=q[0][0];nd.lox1=q[0][1];nd.loy0=q[1][0];nd.loy1=q[1][1];nd.loz0=q[2][0];nd.loz1=q[2][1];
    nd.hix0=q[3][0];nd.hix1=q[3][1];nd.hiy0=q[4][0];nd.hiy1=q[4][1];nd.hiz0=q[5][0];nd.hiz1=q[5][1];
    d.n8[out]=nd;
}

// ---------------------------------------------------------------- traversal
struct BVH { const Node8* n8; const TriW* tw; const float4* mat; };
#define STACK 48

__device__ __forceinline__ float byte_f(u32 w,int k){return (float)((w>>(8*k))&255u);}

// Child slab tests. Quantised bytes become floats 1+q*2^-15 with a single byte permute.
__device__ __forceinline__ float qf(u32 w,u32 sel){return __uint_as_float(__byte_perm(w,0x3f800000u,sel));}
__device__ __forceinline__ u32 node_hits(const uint4& n0,const uint4& n1,const uint4& n2,const uint4& n3,const uint4& n4,
        const float3& o,const float3& id,const float3& d,u32 oct4,float tmax){
    float ax=__uint_as_float(((n0.w&255u)<<23))*id.x,ay=__uint_as_float(((n0.w<<15)&0x7f800000u))*id.y,az=__uint_as_float(((n0.w<<7)&0x7f800000u))*id.z;
    float px=(__uint_as_float(n0.x)-o.x)*id.x,py=(__uint_as_float(n0.y)-o.y)*id.y,pz=(__uint_as_float(n0.z)-o.z)*id.z;
    ax*=32768.f;ay*=32768.f;az*=32768.f;
    // widen by 1/50 of a quantisation step to absorb rounding
    float ex=fabsf(ax)*(0.02f/32768.f),ey=fabsf(ay)*(0.02f/32768.f),ez=fabsf(az)*(0.02f/32768.f);
    float bx=px-ax,by=py-ay,bz=pz-az;
    float nbx=bx-ex,fbx=bx+ex,nby=by-ey,fby=by+ey,nbz=bz-ez,fbz=bz+ez;
    // lox=n2.xy loy=n2.zw loz=n3.xy hix=n3.zw hiy=n4.xy hiz=n4.zw
    const bool sx=id.x<0,sy=id.y<0,sz=id.z<0;
    u32 nx0=sx?n3.z:n2.x,nx1=sx?n3.w:n2.y,fx0=sx?n2.x:n3.z,fx1=sx?n2.y:n3.w;
    u32 ny0=sy?n4.x:n2.z,ny1=sy?n4.y:n2.w,fy0=sy?n2.z:n4.x,fy1=sy?n2.w:n4.y;
    u32 nz0=sz?n4.z:n3.x,nz1=sz?n4.w:n3.y,fz0=sz?n3.x:n4.z,fz1=sz?n3.y:n4.w;
    u32 hm=0;
#define HALF(nxw,nyw,nzw,fxw,fyw,fzw,mw) { \
        u32 meta=(mw); \
        u32 inner=(meta&(meta<<1))&0x10101010u; \
        u32 idx4=(meta^(oct4&((inner>>4)*255u)))&0x1f1f1f1fu; \
        u32 bits4=(meta>>5)&0x07070707u; \
        CH(nxw,nyw,nzw,fxw,fyw,fzw,0x7604u,0x4440u) CH(nxw,nyw,nzw,fxw,fyw,fzw,0x7614u,0x4441u) \
        CH(nxw,nyw,nzw,fxw,fyw,fzw,0x7624u,0x4442u) CH(nxw,nyw,nzw,fxw,fyw,fzw,0x7634u,0x4443u) }
#define CH(nxw,nyw,nzw,fxw,fyw,fzw,sel,pick) { \
        float tn=fmaxf(fmaxf(qf(nxw,sel)*ax+nbx,qf(nyw,sel)*ay+nby),fmaxf(qf(nzw,sel)*az+nbz,0.0f)); \
        float tf=fminf(fminf(qf(fxw,sel)*ax+fbx,qf(fyw,sel)*ay+fby),fminf(qf(fzw,sel)*az+fbz,tmax)); \
        u32 h=__byte_perm(bits4,0u,pick)<<__byte_perm(idx4,0u,pick); \
        hm|=(tn<=tf)?h:0u; }
    HALF(nx0,ny0,nz0,fx0,fy0,fz0,n1.z)
    HALF(nx1,ny1,nz1,fx1,fy1,fz1,n1.w)
#undef HALF
#undef CH
    return hm;
}

// Returns leaf-order triangle index or -1.
template<bool ANY>
__device__ __forceinline__ int traverse(const BVH& B,float3 o,float3 d,float tmax,float& thit){
    float3 id;
    id.x=1.0f/(fabsf(d.x)>1e-20f?d.x:copysignf(1e-20f,d.x));
    id.y=1.0f/(fabsf(d.y)>1e-20f?d.y:copysignf(1e-20f,d.y));
    id.z=1.0f/(fabsf(d.z)>1e-20f?d.z:copysignf(1e-20f,d.z));
    const u32 oct=(d.x<0?0u:4u)|(d.y<0?0u:2u)|(d.z<0?0u:1u);
    const u32 oct4=oct*0x01010101u;
    uint2 stack[STACK];int sp=0;
    int hit=-1;thit=tmax;
    uint2 ng=make_uint2(0u,0x80000000u);
    for(;;){
        uint2 tg;
        if(ng.y&0xff000000u){
            int bit=31-__clz(ng.y);
            ng.y&=~(1u<<bit);
            if(ng.y&0xff000000u)stack[sp++]=ng;
            u32 slot=(u32)(bit-24)^oct;
            u32 child=ng.x+__popc(ng.y&0xffu&((1u<<slot)-1u));
            const uint4* ptr=reinterpret_cast<const uint4*>(B.n8+child);
            uint4 n0=__ldg(ptr),n1=__ldg(ptr+1),n2=__ldg(ptr+2),n3=__ldg(ptr+3),n4=__ldg(ptr+4);
            u32 hm=node_hits(n0,n1,n2,n3,n4,o,id,d,oct4,thit);
            ng=make_uint2(n1.x,(hm&0xff000000u)|(n0.w>>24));
            tg=make_uint2(n1.y,hm&0x00ffffffu);
        }else{tg=ng;ng=make_uint2(0u,0u);}
        while(tg.y){
            int k=31-__clz(tg.y);tg.y&=~(1u<<k);
            u32 ti=tg.x+k;
            const float4* tp=reinterpret_cast<const float4*>(B.tw+ti);
            float4 A=__ldg(tp),E1=__ldg(tp+1),E2=__ldg(tp+2);
            float px=d.y*E2.z-d.z*E2.y,py=d.z*E2.x-d.x*E2.z,pz=d.x*E2.y-d.y*E2.x;
            float det=E1.x*px+E1.y*py+E1.z*pz;
            if(fabsf(det)<1e-10f)continue;
            float inv=1.0f/det;
            float ux=o.x-A.x,uy=o.y-A.y,uz=o.z-A.z;
            float u=(ux*px+uy*py+uz*pz)*inv;
            if(u<0.0f||u>1.0f)continue;
            float qx=uy*E1.z-uz*E1.y,qy=uz*E1.x-ux*E1.z,qz=ux*E1.y-uy*E1.x;
            float v=(d.x*qx+d.y*qy+d.z*qz)*inv;
            if(v<0.0f||u+v>1.0f)continue;
            float t=(E2.x*qx+E2.y*qy+E2.z*qz)*inv;
            if(t<=0.0002f||t>=thit)continue;
            thit=t;hit=(int)ti;
            if(ANY)return hit;
        }
        if(!(ng.y&0xff000000u)){
            if(!sp)break;
            ng=stack[--sp];
        }
    }
    return hit;
}
__device__ __noinline__ int closest_hit(BVH B,float3 o,float3 d,float& t){return traverse<false>(B,o,d,1e20f,t);}
__device__ __noinline__ bool occluded(BVH B,float3 o,float3 d,float tmax){float t;return traverse<true>(B,o,d,tmax,t)>=0;}

// ---------------------------------------------------------------- per pixel beams
#define NP 14
#define NS 32
#define NR 16
struct alignas(16) Cand { int np, ns, nr; int p[NP]; int s[NS]; int r[NR]; };
struct Params {
    int width,height,spp,ao,max_depth;u32 seed;
    float3 eye,u,v,w,light;float ao_radius;
    float3 r0,r1,r2;       // inverse of [w u v]
};
__device__ inline float3 operator+(float3 a,float3 b){return make_float3(a.x+b.x,a.y+b.y,a.z+b.z);}
__device__ inline float3 operator-(float3 a,float3 b){return make_float3(a.x-b.x,a.y-b.y,a.z-b.z);}
__device__ inline float3 operator*(float3 a,float s){return make_float3(a.x*s,a.y*s,a.z*s);}
__device__ inline float dot3(float3 a,float3 b){return a.x*b.x+a.y*b.y+a.z*b.z;}
__device__ inline float3 cross3(float3 a,float3 b){return make_float3(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);}
__device__ inline float3 abs3(float3 a){return make_float3(fabsf(a.x),fabsf(a.y),fabsf(a.z));}
__device__ inline float3 min3(float3 a,float3 b){return make_float3(fminf(a.x,b.x),fminf(a.y,b.y),fminf(a.z,b.z));}
__device__ inline float3 max3(float3 a,float3 b){return make_float3(fmaxf(a.x,b.x),fmaxf(a.y,b.y),fmaxf(a.z,b.z));}
__device__ inline float3 xyz(float4 a){return make_float3(a.x,a.y,a.z);}

// Generic culled traversal. V::box(lo,hi) -> bool, V::tri(index) -> false to stop.
template<class Vis>
__device__ __forceinline__ void walk(const BVH& B,u32 oct,Vis& vis){
    uint2 stack[STACK];int sp=0;
    uint2 ng=make_uint2(0u,0x80000000u);
    for(;;){
        uint2 tg;
        if(ng.y&0xff000000u){
            int bit=31-__clz(ng.y);
            ng.y&=~(1u<<bit);
            if(ng.y&0xff000000u)stack[sp++]=ng;
            u32 slot=(u32)(bit-24)^oct;
            u32 child=ng.x+__popc(ng.y&0xffu&((1u<<slot)-1u));
            const uint4* ptr=reinterpret_cast<const uint4*>(B.n8+child);
            uint4 n0=__ldg(ptr),n1=__ldg(ptr+1),n2=__ldg(ptr+2),n3=__ldg(ptr+3),n4=__ldg(ptr+4);
            float3 sc=make_float3(__uint_as_float((n0.w&255u)<<23),__uint_as_float(((n0.w>>8)&255u)<<23),__uint_as_float(((n0.w>>16)&255u)<<23));
            float3 org=make_float3(__uint_as_float(n0.x),__uint_as_float(n0.y),__uint_as_float(n0.z));
            u32 hm=0;
            for(int i=0;i<8;i++){
                int k=i&3;bool h4=i>=4;
                u32 m=((h4?n1.w:n1.z)>>(8*k))&255u;
                if(!m)continue;
                float3 lo=make_float3(org.x+sc.x*byte_f(h4?n2.y:n2.x,k),org.y+sc.y*byte_f(h4?n2.w:n2.z,k),org.z+sc.z*byte_f(h4?n3.y:n3.x,k));
                float3 hi=make_float3(org.x+sc.x*byte_f(h4?n3.w:n3.z,k),org.y+sc.y*byte_f(h4?n4.y:n4.x,k),org.z+sc.z*byte_f(h4?n4.w:n4.z,k));
                if(!vis.box(lo,hi))continue;
                u32 inner=(m&(m<<1))&0x10u;u32 idx=(m^(inner?oct:0u))&31u;hm|=(m>>5)<<idx;
            }
            ng=make_uint2(n1.x,(hm&0xff000000u)|(n0.w>>24));
            tg=make_uint2(n1.y,hm&0x00ffffffu);
        }else{tg=ng;ng=make_uint2(0u,0u);}
        while(tg.y){
            int k=31-__clz(tg.y);tg.y&=~(1u<<k);
            if(!vis.tri((int)(tg.x+k)))return;
        }
        if(!(ng.y&0xff000000u)){
            if(!sp)return;
            ng=stack[--sp];
        }
    }
}

// pinhole frustum of one pixel
struct Frustum {
    const BVH* B;
    float3 eye,n[4],an[4],f,af,r0,r1,r2;
    float cx[4],cy[4];
    float zmax;
    int count;bool over;
    int id[NP];float znear[NP];
    float3 pn,apn;float pd;      // keep only geometry with dot(pn,x-eye)>=pd
    __device__ bool box(float3 lo,float3 hi){
        float3 c=(lo+hi)*0.5f-eye,h=(hi-lo)*0.5f;
        for(int k=0;k<4;k++)if(dot3(n[k],c)+dot3(an[k],h)<0)return false;
        if(dot3(pn,c)+dot3(apn,h)<pd)return false;
        return dot3(f,c)-dot3(af,h)<=zmax;
    }
    __device__ bool tri(int ti){
        const float4* tp=reinterpret_cast<const float4*>(B->tw+ti);
        float3 A=xyz(__ldg(tp)),E1=xyz(__ldg(tp+1)),E2=xyz(__ldg(tp+2));
        float3 P[3]={A-eye,A+E1-eye,A+E2-eye};
        float h0=dot3(pn,P[0]),h1=dot3(pn,P[1]),h2=dot3(pn,P[2]);
        if(fmaxf(h0,fmaxf(h1,h2))<pd)return true;
        float3 q[3];
        for(int i=0;i<3;i++)q[i]=make_float3(dot3(r0,P[i]),dot3(r1,P[i]),dot3(r2,P[i]));
        float x0=cx[0],x1=cx[1],y0=cy[0],y1=cy[2];
        // side planes in homogeneous screen space
        {
            bool a=true,b=true,c=true,d=true;
            for(int i=0;i<3;i++){
                float e=1e-6f*(fabsf(q[i].x)+fabsf(q[i].y)+fabsf(q[i].z));
                a=a&&(q[i].y-x0*q[i].x<-e);b=b&&(x1*q[i].x-q[i].y<-e);
                c=c&&(q[i].z-y0*q[i].x<-e);d=d&&(y1*q[i].x-q[i].z<-e);
            }
            if(a||b||c||d)return true;
        }
        float3 ed[3]={cross3(q[1],q[2]),cross3(q[2],q[0]),cross3(q[0],q[1])};
        float det=dot3(q[0],ed[0]);
        float scale=sqrtf(dot3(q[0],q[0])*dot3(ed[0],ed[0]));
        float zn=fminf(q[0].x,fminf(q[1].x,q[2].x));
        bool solid=false;float zfar=0;
        if(fabsf(det)>1e-4f*scale){
            float s=det>0?1.f:-1.f;
            solid=true;
            float sum[4]={0,0,0,0};
            for(int k=0;k<3;k++){
                float e=2e-6f*(fabsf(ed[k].x)+fabsf(ed[k].y)+fabsf(ed[k].z))+1e-12f;
                bool allout=true;
                for(int j=0;j<4;j++){
                    float val=s*(ed[k].x+ed[k].y*cx[j]+ed[k].z*cy[j]);
                    sum[j]+=val;
                    allout=allout&&(val<-e);
                    solid=solid&&(val>4*e);
                }
                if(allout)return true;
            }
            if(!(fminf(h0,fminf(h1,h2))>pd+0.002f))solid=false;
            if(solid){
                for(int j=0;j<4;j++){
                    if(!(sum[j]>0)){solid=false;break;}
                    zfar=fmaxf(zfar,fabsf(det)/sum[j]);
                }
                if(!(zfar>0.01f))solid=false;
            }
        }
        if(zn>zmax)return true;
        if(solid&&zfar*1.001f+1e-4f<zmax){
            zmax=zfar*1.001f+1e-4f;
            int m=0;
            for(int i=0;i<count;i++)if(znear[i]<=zmax){id[m]=id[i];znear[m]=znear[i];m++;}
            count=m;
        }
        if(count==NP){over=true;return false;}
        id[count]=ti;znear[count]=zn;count++;
        return true;
    }
};

// swept box (all shadow rays of a pixel)
struct Prism {
    const BVH* B;
    float3 c,h,id,l,a,b;     // origin box centre/half, inverse light dir, plane basis
    float ha,hb,dmin;
    int count;bool over,full,single;
    int list[NS];
    __device__ bool box(float3 lo,float3 hi){
        float3 l2=(lo-h-c),h2=(hi+h-c);
        float x0=l2.x*id.x,x1=h2.x*id.x,y0=l2.y*id.y,y1=h2.y*id.y,z0=l2.z*id.z,z1=h2.z*id.z;
        float tn=fmaxf(fmaxf(fminf(x0,x1),fminf(y0,y1)),fmaxf(fminf(z0,z1),0.f));
        float tf=fminf(fminf(fmaxf(x0,x1),fmaxf(y0,y1)),fmaxf(z0,z1));
        return tn<=tf*1.00001f+1e-5f;
    }
    __device__ bool tri(int ti){
        const float4* tp=reinterpret_cast<const float4*>(B->tw+ti);
        float3 A=xyz(__ldg(tp)),E1=xyz(__ldg(tp+1)),E2=xyz(__ldg(tp+2));
        float3 V1=A+E1,V2=A+E2;
        if(fmaxf(dot3(l,A),fmaxf(dot3(l,V1),dot3(l,V2)))<dmin)return true;
        if(!box(min3(A,min3(V1,V2))-make_float3(1e-4f,1e-4f,1e-4f),max3(A,max3(V1,V2))+make_float3(1e-4f,1e-4f,1e-4f)))return true;
        float3 P[3]={A-c,V1-c,V2-c};
        float2 q[3];
        for(int i=0;i<3;i++)q[i]=make_float2(dot3(a,P[i]),dot3(b,P[i]));
        for(int i=0;i<3;i++){
            float2 e=make_float2(q[(i+1)%3].x-q[i].x,q[(i+1)%3].y-q[i].y);
            float2 m=make_float2(-e.y,e.x);
            float r=fabsf(m.x*a.x+m.y*b.x)*h.x+fabsf(m.x*a.y+m.y*b.y)*h.y+fabsf(m.x*a.z+m.y*b.z)*h.z
                   +2e-5f*(fabsf(m.x)+fabsf(m.y));
            float t0=m.x*q[i].x+m.y*q[i].y;
            float t1=m.x*q[(i+2)%3].x+m.y*q[(i+2)%3].y;
            if(fminf(t0,t1)>r||fmaxf(t0,t1)<-r)return true;
        }
        // does it block every ray that starts inside the box?
        float3 p=cross3(l,E2);float det=dot3(E1,p);
        if(fabsf(det)>1e-6f){
            float inv=1.f/det;
            bool all=true;
            for(int k=0;k<8&&all;k++){
                float3 o=make_float3(c.x+((k&1)?h.x:-h.x),c.y+((k&2)?h.y:-h.y),c.z+((k&4)?h.z:-h.z));
                float3 s=o-A;float u=dot3(s,p)*inv;float3 qq=cross3(s,E1);
                float v=dot3(l,qq)*inv,t=dot3(E2,qq)*inv;
                all=u>1e-4f&&v>1e-4f&&u+v<0.9999f&&t>0.0004f;
            }
            if(all){if(single){full=true;return false;}for(int k=0;k<count;k++)if(list[k]==ti)return true;if(count==NS){over=true;return false;}list[count]=list[0];list[0]=ti;if(count==0)list[0]=ti;count++;return true;}
        }
        for(int k=0;k<count;k++)if(list[k]==ti)return true;
        if(count==NS){over=true;return false;}
        list[count++]=ti;
        return true;
    }
};

__device__ __forceinline__ bool tile_pixel(const Params& s,int& px,int& py){
    int t=threadIdx.x,w=t>>5,l=t&31;
    px=blockIdx.x*16+(w&1)*8+(l&7);py=blockIdx.y*8+(w>>1)*4+(l>>3);
    return px<s.width&&py<s.height;
}
__global__ void k_beam(Params s,BVH B,Cand* out){
    int px,py;if(!tile_pixel(s,px,py))return;
    int pixel=py*s.width+px;
    Cand cd;cd.np=0;cd.ns=0;cd.nr=-1;
    Frustum F;F.B=&B;F.eye=s.eye;F.r0=s.r0;F.r1=s.r1;F.r2=s.r2;
    float x0=(px-0.002f)/float(s.width)*2.f-1.f,x1=(px+1.002f)/float(s.width)*2.f-1.f;
    float y0=1.f-(py+1.002f)/float(s.height)*2.f,y1=1.f-(py-0.002f)/float(s.height)*2.f;
    F.cx[0]=x0;F.cy[0]=y0;F.cx[1]=x1;F.cy[1]=y0;F.cx[2]=x1;F.cy[2]=y1;F.cx[3]=x0;F.cy[3]=y1;
    float3 d[4];
    for(int k=0;k<4;k++)d[k]=s.w+s.u*F.cx[k]+s.v*F.cy[k];
    float3 mid=(d[0]+d[2])*0.5f;
    for(int k=0;k<4;k++){
        float3 n=cross3(d[k],d[(k+1)&3]);
        if(dot3(n,mid)<0)n=n*(-1.f);
        F.n[k]=n;F.an[k]=abs3(n);
    }
    F.f=s.r0;F.af=abs3(s.r0);F.zmax=1e30f;F.count=0;F.over=false;
    F.pn=make_float3(0,0,0);F.apn=F.pn;F.pd=-1.f;
    u32 oct=(mid.x<0?0u:4u)|(mid.y<0?0u:2u)|(mid.z<0?0u:1u);
    walk(B,oct,F);
    if(F.over){cd.np=-1;cd.ns=-1;out[pixel]=cd;return;}
    cd.np=F.count;
    for(int i=0;i<F.count;i++)cd.p[i]=F.id[i];
    // reflected frusta: one virtual pinhole per mirror candidate
    if(s.max_depth>1){
        int nm=0,nr=0;bool rover=false;int mir[2];
        for(int i=0;i<cd.np;i++)if(__ldg(&B.mat[cd.p[i]]).w!=0){if(nm<2)mir[nm]=cd.p[i];nm++;}
        if(nm>=1&&nm<=2){
            for(int m=0;m<nm&&!rover;m++){
                const float4* tp=reinterpret_cast<const float4*>(B.tw+mir[m]);
                float3 A=xyz(__ldg(tp)),E1=xyz(__ldg(tp+1)),E2=xyz(__ldg(tp+2));
                float3 N=cross3(E1,E2);N=N*(1.f/sqrtf(dot3(N,N)));
                float side=dot3(N,s.eye-A);
                if(fabsf(side)<1e-3f){rover=true;break;}
                if(side<0){N=N*(-1.f);side=-side;}
                // every ray of the pixel must reach the plane from the eye side
                bool ok=true;for(int k=0;k<4;k++)ok=ok&&dot3(N,d[k])<-1e-4f;
                if(!ok){rover=true;break;}
                auto R=[&](float3 v){return v-N*(2.f*dot3(N,v));};
                F.eye=s.eye-N*(2.f*side)+N*0.001f;
                F.r0=R(s.r0);F.r1=R(s.r1);F.r2=R(s.r2);
                float3 rd[4];for(int k=0;k<4;k++)rd[k]=R(d[k]);
                float3 rm=(rd[0]+rd[2])*0.5f;
                for(int k=0;k<4;k++){
                    float3 n=cross3(rd[k],rd[(k+1)&3]);
                    if(dot3(n,rm)<0)n=n*(-1.f);
                    F.n[k]=n;F.an[k]=abs3(n);
                }
                F.f=F.r0;F.af=abs3(F.r0);F.zmax=1e30f;F.count=0;F.over=false;
                F.pn=N;F.apn=abs3(N);F.pd=dot3(N,A-F.eye)+0.0008f;
                u32 ro=(rm.x<0?0u:4u)|(rm.y<0?0u:2u)|(rm.z<0?0u:1u);
                walk(B,ro,F);
                if(F.over){rover=true;break;}
                for(int i=0;i<F.count;i++){
                    bool dup=false;for(int k=0;k<nr;k++)dup=dup||cd.r[k]==F.id[i];
                    if(dup)continue;
                    if(nr==NR){rover=true;break;}
                    cd.r[nr++]=F.id[i];
                }
            }
            if(!rover)cd.nr=nr;
            // restore the list of the primary frustum
        }
    }
    out[pixel]=cd;
}
__global__ void k_shadow_beam(Params s,BVH B,Cand* out){
    int px,py;if(!tile_pixel(s,px,py))return;
    int pixel=py*s.width+px;
    int np=out[pixel].np;if(np<=0)return;
    Cand cd;cd.np=np;cd.ns=0;
    for(int i=0;i<np;i++)cd.p[i]=out[pixel].p[i];
    float x0=(px-0.002f)/float(s.width)*2.f-1.f,x1=(px+1.002f)/float(s.width)*2.f-1.f;
    float y0=1.f-(py+1.002f)/float(s.height)*2.f,y1=1.f-(py-0.002f)/float(s.height)*2.f;
    float3 d[4]={s.w+s.u*x0+s.v*y0,s.w+s.u*x1+s.v*y0,s.w+s.u*x1+s.v*y1,s.w+s.u*x0+s.v*y1};
    // bounds of the shadow ray origins
    float3 l=s.light*(1.f/sqrtf(dot3(s.light,s.light)));
    float3 blo[4],bhi[4];int nbox=0;bool over=false;
    for(int i=0;i<cd.np;i++){
        const float4* tp=reinterpret_cast<const float4*>(B.tw+cd.p[i]);
        float3 A=xyz(__ldg(tp)),E1=xyz(__ldg(tp+1)),E2=xyz(__ldg(tp+2));
        float3 N=cross3(E1,E2);N=N*(1.f/sqrtf(dot3(N,N)));
        float num=dot3(N,A-s.eye);
        float3 tlo=min3(A,min3(A+E1,A+E2)),thi=max3(A,max3(A+E1,A+E2));
        float3 flo=make_float3(1e30f,1e30f,1e30f),fhi=make_float3(-1e30f,-1e30f,-1e30f);
        int pos=0,neg=0;bool ok=true;
        for(int k=0;k<4;k++){
            float den=dot3(N,d[k]);
            if(den>1e-5f)pos++;else if(den<-1e-5f)neg++;
            float tau=num/den;
            if(!(tau>0&&tau<1e6f))ok=false;
            float3 pt=s.eye+d[k]*tau;
            flo=min3(flo,pt);fhi=max3(fhi,pt);
        }
        float nl=dot3(N,l);
        if(neg==4&&nl<-1e-5f)continue;   // flipped normal = N, faces away: no shadow ray
        if(pos==4&&nl>1e-5f)continue;    // flipped normal = -N
        if(ok&&(pos==4||neg==4)){tlo=max3(tlo,flo);thi=min3(thi,fhi);}
        if(tlo.x>thi.x+1e-3f||tlo.y>thi.y+1e-3f||tlo.z>thi.z+1e-3f)continue;
        float3 lo=min3(tlo,thi),hi=max3(tlo,thi);
        int best=-1;float bd=1e30f;
        for(int k=0;k<nbox;k++){
            float3 e=max3(hi,bhi[k])-min3(lo,blo[k]);float dd=dot3(e,e);
            if(dd<bd){bd=dd;best=k;}
        }
        float3 e0=hi-lo;
        if(best>=0&&(bd<0.09f||bd<dot3(e0,e0)*1.5f)){blo[best]=min3(lo,blo[best]);bhi[best]=max3(hi,bhi[best]);}
        else if(nbox<4){blo[nbox]=lo;bhi[nbox]=hi;nbox++;}
        else{over=true;break;}
    }
    if(!over&&nbox){
        Prism P;P.B=&B;P.l=l;
        P.id=make_float3(1.f/(fabsf(l.x)>1e-20f?l.x:1e-20f),1.f/(fabsf(l.y)>1e-20f?l.y:1e-20f),1.f/(fabsf(l.z)>1e-20f?l.z:1e-20f));
        float3 ax=fabsf(l.x)<0.6f?make_float3(1,0,0):make_float3(0,1,0);
        float3 a=cross3(ax,l);a=a*(1.f/sqrtf(dot3(a,a)));
        P.a=a;P.b=cross3(l,a);
        P.count=0;P.over=false;P.single=nbox==1;
        u32 so=(l.x<0?0u:4u)|(l.y<0?0u:2u)|(l.z<0?0u:1u);
        int nfull=0;
        for(int k=0;k<nbox&&!over;k++){
            float3 pad=make_float3(0.0012f,0.0012f,0.0012f);
            float3 ext=bhi[k]-blo[k];
            if(dot3(ext,ext)>16.0f){over=true;break;}
            float3 lo=blo[k]-pad,hi=bhi[k]+pad;
            P.c=(lo+hi)*0.5f;P.h=(hi-lo)*0.5f;
            P.dmin=dot3(l,P.c)-dot3(abs3(l),P.h);
            P.full=false;
            walk(B,so,P);
            if(P.full)nfull++;
            
            if(P.over)over=true;
        }
        if(!over){
            if(nfull==nbox)cd.ns=-2;
            else if(nfull==0){cd.ns=P.count;for(int i=0;i<P.count;i++)cd.s[i]=P.list[i];}
            else over=true;
        }
    }
    if(over)cd.ns=-1;
    out[pixel].ns=cd.ns;
    for(int i=0;i<cd.ns;i++)out[pixel].s[i]=cd.s[i];
}
// ---------------------------------------------------------------- shading
// ---------------------------------------------------------------- wavefront
typedef V<float> F3;
typedef unsigned char u8;
__device__ inline float3 f3(F3 a){return make_float3(a.x,a.y,a.z);}
__device__ __forceinline__ bool hit_tri(const BVH& B,int ti,float3 o,float3 d,float limit,float& t){
    const float4* tp=reinterpret_cast<const float4*>(B.tw+ti);
    float3 A=xyz(__ldg(tp)),E1=xyz(__ldg(tp+1)),E2=xyz(__ldg(tp+2));
    float3 p=cross3(d,E2);float det=dot3(E1,p);
    if(fabsf(det)<1e-10f)return false;
    float inv=1.0f/det;float3 r=o-A;float u=dot3(r,p)*inv;
    if(u<0.f||u>1.f)return false;
    float3 q=cross3(r,E1);float v=dot3(d,q)*inv;
    if(v<0.f||u+v>1.f)return false;
    float x=dot3(E2,q)*inv;
    if(x<=0.0002f||x>=limit)return false;
    t=x;return true;
}
#define CAP (1u<<23)
struct Queues {
    float4 *sp,*ap;          // origin, through
    uint2 *si,*ai;           // sample, tri|flip<<20|depth<<21
    u8 *sres;int *ares;
    u32 *cnt;                // [0] shadow, [1..4] ao by quadrant, [8] next item
};
#define FULL 0xffffffffu
#define QCAP (CAP/4)
__device__ __forceinline__ u32 ao_slot(const u32* c,u32 k){
    if(k<c[1])return k;k-=c[1];
    if(k<c[2])return QCAP+k;k-=c[2];
    if(k<c[3])return 2*QCAP+k;k-=c[3];
    return 3*QCAP+k;
}
__device__ __forceinline__ u32 warp_push(u32* counter,bool want,int lane){
    u32 m=__ballot_sync(FULL,want);
    if(!m)return 0;
    u32 base=0;int leader=__ffs(m)-1;
    if(lane==leader)base=atomicAdd(counter,(u32)__popc(m));
    base=__shfl_sync(FULL,base,leader);
    return base+__popc(m&((1u<<lane)-1u));
}
// add c to accum[pix] with one atomic per contiguous run of equal pixels in the warp
__device__ __forceinline__ void warp_accum(float* accum,int pix,float3 c,int lane){
    int prev=__shfl_up_sync(FULL,pix,1);
    bool is_head=lane==0||prev!=pix;
    u32 head=__ballot_sync(FULL,is_head);
    for(int k=1;k<32;k<<=1){
        float ox=__shfl_down_sync(FULL,c.x,k),oy=__shfl_down_sync(FULL,c.y,k),oz=__shfl_down_sync(FULL,c.z,k);
        if(lane+k<32&&!((head>>(lane+1))&((1u<<k)-1u))){c.x+=ox;c.y+=oy;c.z+=oz;}
    }
    if(is_head&&pix>=0&&(c.x!=0||c.y!=0||c.z!=0)){
        atomicAdd(accum+3*(size_t)pix,c.x);atomicAdd(accum+3*(size_t)pix+1,c.y);atomicAdd(accum+3*(size_t)pix+2,c.z);
    }
}

__global__ __launch_bounds__(256) void k_primary(Params s,BVH B,const Cand* C,Queues Q,float* accum,long long off,int count){
    long long g=(long long)blockIdx.x*blockDim.x+threadIdx.x;
    int lane=threadIdx.x&31;
    int pix=-1,sid=0;u32 smp=0;
    bool alive=g<count;
    int np=0,ns=0,nr=-1;bool from_beam=false;
    F3 ro,rd,result;float through=1.f;u32 key0=0;
    if(alive){
        long long i=off+g;
        smp=(u32)i;pix=(int)(smp/(u32)s.spp);sid=(int)(smp%(u32)s.spp);
        np=__ldg(&C[pix].np);ns=__ldg(&C[pix].ns);nr=__ldg(&C[pix].nr);
        key0=s.seed+u32(pix)*0x9e3779b9u+u32(sid)*0x85ebca6bu;
        float x=(float(pix%s.width)+sample<float>(key0))/float(s.width)*2.f-1.f;
        float y=1.f-(float(pix/s.width)+sample<float>(key0^0xa511e9b3u))/float(s.height)*2.f;
        F3 U(s.u.x,s.u.y,s.u.z),Vv(s.v.x,s.v.y,s.v.z),W(s.w.x,s.w.y,s.w.z);
        ro=F3(s.eye.x,s.eye.y,s.eye.z);rd=(W+U*x+Vv*y).unit();
    }
    F3 l=F3(s.light.x,s.light.y,s.light.z).unit();
    for(int depth=0;depth<s.max_depth;depth++){
        if(!__ballot_sync(FULL,alive))break;
        bool want_shadow=false,want_ao=false;
        float3 P=make_float3(0,0,0);float thr=through;u32 info=0;
        if(alive){
            float t=1e20f;int id=-1;
            if(depth==0&&np>=0){
                for(int k=0;k<np;k++){int ti=__ldg(&C[pix].p[k]);if(hit_tri(B,ti,f3(ro),f3(rd),t,t))id=ti;}
            }else if(depth==1&&from_beam&&nr>=0){
                for(int k=0;k<nr;k++){int ti=__ldg(&C[pix].r[k]);if(hit_tri(B,ti,f3(ro),f3(rd),t,t))id=ti;}
            }else id=closest_hit(B,f3(ro),f3(rd),t);
            if(depth==0)from_beam=np>=0;
            if(id<0){result=result+sky(rd)*through;alive=false;}
            else{
                const float4* tp=reinterpret_cast<const float4*>(B.tw+id);
                float4 E1=__ldg(tp+1),E2=__ldg(tp+2),M=__ldg(B.mat+id);
                F3 n=F3(E1.x,E1.y,E1.z).cross(F3(E2.x,E2.y,E2.z)).unit();
                bool flip=n.dot(rd)>0;
                if(flip)n=n*(-1.f);
                F3 p=ro+rd*t+n*.001f;
                float cosine=n.dot(l);if(cosine<0)cosine=0;
                float w=through*(1.f-M.w);
                F3 col(M.x,M.y,M.z);
                float value=.08f;
                if(!s.ao)value+=.20f;
                P=f3(p);info=(u32)id|((u32)flip<<20)|((u32)depth<<21);
                if(cosine>0){
                    if(depth==0&&ns!=-1){
                        bool blocked=ns==-2;
                        for(int k=0;k<ns&&!blocked;k++){float tt;blocked=hit_tri(B,__ldg(&C[pix].s[k]),P,f3(l),1e20f,tt);}
                        if(!blocked)value+=.72f*cosine;
                    }else want_shadow=true;
                }
                want_ao=s.ao>0;
                result=result+col*(value*w);
                through=through*M.w;
                if(M.w==0)alive=false;
                else{ro=p;rd=(rd-n*(2.f*rd.dot(n))).unit();}
            }
        }
        u32 sp=warp_push(Q.cnt,want_shadow,lane);
        if(want_shadow){Q.sp[sp]=make_float4(P.x,P.y,P.z,thr);Q.si[sp]=make_uint2(smp,info);}
        int quad=0;
        if(want_ao&&s.ao==1){
            u32 key=key0+u32(depth)*0xc2b2ae35u;
            quad=(int)((mix32(key^0x68bc21ebu)>>31)|((mix32(key^0x02e5be93u)>>31)<<1));
        }
        for(int qd=0;qd<4;qd++){
            bool w=want_ao&&quad==qd;
            if(!__ballot_sync(FULL,w))continue;
            u32 ap=warp_push(Q.cnt+1+qd,w,lane);
            if(w){Q.ap[qd*QCAP+ap]=make_float4(P.x,P.y,P.z,thr);Q.ai[qd*QCAP+ap]=make_uint2(smp,info);}
        }
    }
    warp_accum(accum,pix,make_float3(result.x,result.y,result.z),lane);
}

// persistent any-hit tracer over shadow rays and ambient occlusion rays
__global__ __launch_bounds__(128) void k_any(Params s,BVH B,Queues Q){
    const u32 cn4[5]={Q.cnt[0],Q.cnt[1],Q.cnt[2],Q.cnt[3],Q.cnt[4]};
    const u32 ns=cn4[0],na=cn4[1]+cn4[2]+cn4[3]+cn4[4];
    const u32 total=ns+na*(u32)s.ao;
    int lane=threadIdx.x&31;
    float3 l=s.light*(1.f/sqrtf(dot3(s.light,s.light)));
    bool active=false,dry=false;
    float3 o=make_float3(0,0,0),d=o,id=o;float tmax=0;u32 oct=0,rec=0;bool is_ao=false;
    uint2 stack[STACK];int sp=0;uint2 ng=make_uint2(0,0);
    int last=-1;
    for(;;){
        u32 idle=__ballot_sync(FULL,!active);
        if(idle){
            if(!dry&&(__popc(idle)>=10)){
                u32 base=0;int leader=__ffs(idle)-1;
                if(lane==leader)base=atomicAdd(Q.cnt+8,(u32)__popc(idle));
                base=__shfl_sync(FULL,base,leader);
                if(base+__popc(idle)>=total)dry=true;
                if(!active){
                    u32 it=base+__popc(idle&((1u<<lane)-1u));
                    if(it<total){
                        is_ao=it>=ns;
                        float4 pw;uint2 in;
                        if(is_ao){
                            u32 k=it-ns;u32 a=0;rec=k;
                            if(s.ao>1){rec=k/(u32)s.ao;a=k%(u32)s.ao;}
                            rec=ao_slot(cn4,rec);
                            pw=__ldg(&Q.ap[rec]);in=Q.ai[rec];
                            u32 smp=in.x,depth=in.y>>21;
                            int pix=(int)(smp/(u32)s.spp),sid=(int)(smp%(u32)s.spp);
                            int ti=in.y&0xfffff;
                            const float4* tp=reinterpret_cast<const float4*>(B.tw+ti);
                            float4 E1=__ldg(tp+1),E2=__ldg(tp+2);
                            F3 n=F3(E1.x,E1.y,E1.z).cross(F3(E2.x,E2.y,E2.z)).unit();
                            if((in.y>>20)&1)n=n*(-1.f);
                            F3 axis=fabsf(n.z)<.8f?F3(0,0,1):F3(0,1,0);
                            F3 tx=axis.cross(n).unit(),ty=n.cross(tx);
                            u32 key=s.seed+u32(pix)*0x9e3779b9u+u32(sid)*0x85ebca6bu+depth*0xc2b2ae35u+a*0x27d4eb2du;
                            float ax=2.f*sample<float>(key^0x68bc21ebu)-1.f,ay=2.f*sample<float>(key^0x02e5be93u)-1.f;
                            float az=.25f+.75f*sample<float>(key^0x967a889bu);
                            d=f3((tx*ax+ty*ay+n*az).unit());
                            tmax=s.ao_radius;
                        }else{
                            rec=it;pw=__ldg(&Q.sp[rec]);d=l;tmax=1e20f;
                        }
                        o=make_float3(pw.x,pw.y,pw.z);
                        id.x=1.0f/(fabsf(d.x)>1e-20f?d.x:copysignf(1e-20f,d.x));
                        id.y=1.0f/(fabsf(d.y)>1e-20f?d.y:copysignf(1e-20f,d.y));
                        id.z=1.0f/(fabsf(d.z)>1e-20f?d.z:copysignf(1e-20f,d.z));
                        oct=(d.x<0?0u:4u)|(d.y<0?0u:2u)|(d.z<0?0u:1u);
                        sp=0;ng=make_uint2(0u,0x80000000u);
                        active=true;
                        // try the previous occluder first
                        float tt;
                        if(last>=0&&hit_tri(B,last,o,d,tmax,tt)){
                            active=false;
                            if(is_ao){if(s.ao==1)Q.ares[rec]=0;}else Q.sres[rec]=0;
                        }
                    }
                }
                continue;
            }
            if(idle==FULL){if(dry)break;else continue;}
        }
        if(!active)continue;
        // one traversal step
        uint2 tg;
        if(ng.y&0xff000000u){
            int bit=31-__clz(ng.y);
            ng.y&=~(1u<<bit);
            if(ng.y&0xff000000u)stack[sp++]=ng;
            u32 slot=(u32)(bit-24)^oct;
            u32 child=ng.x+__popc(ng.y&0xffu&((1u<<slot)-1u));
            const uint4* ptr=reinterpret_cast<const uint4*>(B.n8+child);
            uint4 n0=__ldg(ptr),n1=__ldg(ptr+1),n2=__ldg(ptr+2),n3=__ldg(ptr+3),n4=__ldg(ptr+4);
            u32 hm=node_hits(n0,n1,n2,n3,n4,o,id,d,oct*0x01010101u,tmax);
            ng=make_uint2(n1.x,(hm&0xff000000u)|(n0.w>>24));
            tg=make_uint2(n1.y,hm&0x00ffffffu);
        }else{tg=ng;ng=make_uint2(0u,0u);}
        bool found=false;
        while(tg.y&&!found){
            int k=31-__clz(tg.y);tg.y&=~(1u<<k);
            float tt;
            if(hit_tri(B,(int)(tg.x+k),o,d,tmax,tt)){found=true;last=(int)(tg.x+k);}
        }
        if(found){
            active=false;
            if(is_ao){if(s.ao==1)Q.ares[rec]=0;}else Q.sres[rec]=0;
        }else if(!(ng.y&0xff000000u)){
            if(sp)ng=stack[--sp];
            else{
                active=false;
                if(is_ao){if(s.ao==1)Q.ares[rec]=1;else atomicAdd(&Q.ares[rec],1);}
                else Q.sres[rec]=1;
            }
        }
    }
}

__global__ void k_gather(Params s,BVH B,Queues Q,float* accum){
    const u32 cn4[5]={Q.cnt[0],Q.cnt[1],Q.cnt[2],Q.cnt[3],Q.cnt[4]};
    const u32 ns=cn4[0],na=cn4[1]+cn4[2]+cn4[3]+cn4[4],total=ns+na;
    int lane=threadIdx.x&31;
    u32 stride=gridDim.x*blockDim.x;
    float3 l=s.light*(1.f/sqrtf(dot3(s.light,s.light)));
    for(u32 i=blockIdx.x*blockDim.x+threadIdx.x;__ballot_sync(FULL,i<total);i+=stride){
        int pix=-1;float3 c=make_float3(0,0,0);
        if(i<total){
            bool is_ao=i>=ns;u32 r=is_ao?ao_slot(cn4,i-ns):i;
            float4 pw=is_ao?Q.ap[r]:Q.sp[r];uint2 in=is_ao?Q.ai[r]:Q.si[r];
            pix=(int)(in.x/(u32)s.spp);
            int ti=in.y&0xfffff;
            float4 M=__ldg(B.mat+ti);
            float w=pw.w*(1.f-M.w),value=0;
            if(is_ao){
                int open=Q.ares[r];
                value=.20f*(float(open)/float(s.ao));
            }else if(Q.sres[r]){
                const float4* tp=reinterpret_cast<const float4*>(B.tw+ti);
                float4 E1=__ldg(tp+1),E2=__ldg(tp+2);
                F3 n=F3(E1.x,E1.y,E1.z).cross(F3(E2.x,E2.y,E2.z)).unit();
                if((in.y>>20)&1)n=n*(-1.f);
                float cosine=n.dot(F3(l.x,l.y,l.z));if(cosine<0)cosine=0;
                value=.72f*cosine;
            }
            c=make_float3(M.x*(value*w),M.y*(value*w),M.z*(value*w));
        }
        warp_accum(accum,pix,c,lane);
    }
}
__global__ void k_resolve(float* out,int n,int spp){
    int i=blockIdx.x*blockDim.x+threadIdx.x;if(i>=n)return;
    out[i]=out[i]/float(spp);
}

// ---------------------------------------------------------------- host
#define RS_PER 4096
#define NSTREAM 4
static Queues QS[NSTREAM];
static cudaStream_t ST[NSTREAM];
static cudaEvent_t EV[NSTREAM];
static int SMS=76;
void init(int mt,int mp,int ms){
    MAXT=mt;MAXP=mp;
    size_t n=(size_t)mt+8;
    CK(cudaMalloc(&D.tri,n*sizeof(Triangle)));
    CK(cudaMalloc(&D.key0,n*8));CK(cudaMalloc(&D.key1,n*8));
    CK(cudaMalloc(&D.idx0,n*4));CK(cudaMalloc(&D.idx1,n*4));
    CK(cudaMalloc(&D.nlo,2*n*16));CK(cudaMalloc(&D.nhi,2*n*16));CK(cudaMalloc(&D.ncnt,2*n*4));
    CK(cudaMalloc(&D.clo,n*16));CK(cudaMalloc(&D.chi,n*16));CK(cudaMalloc(&D.clo2,n*16));CK(cudaMalloc(&D.chi2,n*16));
    CK(cudaMalloc(&D.nn,n*4));CK(cudaMalloc(&D.rank,n*4));CK(cudaMalloc(&D.bcnt,(n/256+2)*4));
    CK(cudaMalloc(&D.pn,64));D.pnode=D.pn+1;D.cnt=D.pn+4;
    CK(cudaMalloc(&D.n8,n*sizeof(Node8)));CK(cudaMalloc(&D.tw,n*sizeof(TriW)));CK(cudaMalloc(&D.mat,n*16));
    CK(cudaMalloc(&D.q0,n*8));CK(cudaMalloc(&D.q1,n*8));
    CK(cudaMalloc(&CD,(size_t)mp*sizeof(Cand)));
    for(int k=0;k<NSTREAM;k++){
        Queues& Q=QS[k];
        CK(cudaMalloc(&Q.sp,(size_t)CAP*16));CK(cudaMalloc(&Q.ap,(size_t)CAP*16));
        CK(cudaMalloc(&Q.si,(size_t)CAP*8));CK(cudaMalloc(&Q.ai,(size_t)CAP*8));
        CK(cudaMalloc(&Q.sres,(size_t)CAP));CK(cudaMalloc(&Q.ares,(size_t)CAP*4));
        CK(cudaMalloc(&Q.cnt,64));
        CK(cudaStreamCreateWithFlags(&ST[k],cudaStreamNonBlocking));
        CK(cudaEventCreateWithFlags(&EV[k],cudaEventDisableTiming));
    }
    CK(cudaMalloc(&RS_hist,(size_t)(mt/RS_PER+2)*256*4));
    cudaDeviceProp prop;CK(cudaGetDeviceProperties(&prop,0));SMS=prop.multiProcessorCount;
}
// LSD radix sort of (48 bit key, int) pairs
#define RS_BITS 8
__global__ void k_rs_count(const u64* key,int n,int shift,int* hist,int nb,int per){
    __shared__ int h[256];
    int t=threadIdx.x;
    for(int i=t;i<256;i+=blockDim.x)h[i]=0;
    __syncthreads();
    int b=blockIdx.x*per,e=min(n,b+per);
    for(int i=b+t;i<e;i+=blockDim.x)atomicAdd(&h[(key[i]>>shift)&255],1);
    __syncthreads();
    for(int i=t;i<256;i+=blockDim.x)hist[i*nb+blockIdx.x]=h[i];
}
__global__ void k_rs_scan(int* hist,int total){
    __shared__ int part[1024];
    __shared__ int sum[1024];
    int t=threadIdx.x,nt=blockDim.x;
    int chunk=(total+nt-1)/nt;
    int b=t*chunk,e=min(total,b+chunk),s=0;
    for(int i=b;i<e;i++)s+=hist[i];
    part[t]=s;
    __syncthreads();
    if(t==0){int a=0;for(int k=0;k<nt;k++){sum[k]=a;a+=part[k];}}
    __syncthreads();
    s=sum[t];
    for(int i=b;i<e;i++){int c=hist[i];hist[i]=s;s+=c;}
}
#define RS_PER 4096
__global__ void k_rs_scatter(const u64* key,const int* val,u64* okey,int* oval,int n,int shift,const int* hist,int nb){
    __shared__ int off[256];
    __shared__ u64 lk[256],lk2[256];
    __shared__ int lv[256],lv2[256];
    __shared__ int cnt[16],start[256];
    int t=threadIdx.x;
    for(int i=t;i<256;i+=256)off[i]=hist[i*nb+blockIdx.x];
    __syncthreads();
    int bb=blockIdx.x*RS_PER,be=min(n,bb+RS_PER);
    for(int base=bb;base<be;base+=256){
        int m=min(256,be-base);
        u64 k=~0ull;int v=0;
        if(t<m){k=key[base+t];v=val[base+t];}
        lk[t]=k;lv[t]=v;
        __syncthreads();
        // stable local sort by the current digit: 8 one-bit splits
        for(int bit=0;bit<8;bit++){
            u64 kk=lk[t];int vv=lv[t];
            int one=(t<m)?(int)((kk>>(shift+bit))&1):1;
            // exclusive scan of zeros
            int warp=t>>5,lane=t&31;
            u32 mask=__ballot_sync(0xffffffffu,!one);
            int zb=__popc(mask&((1u<<lane)-1u));
            if(lane==0)cnt[warp]=__popc(mask);
            __syncthreads();
            int before=0,tot=0;
            for(int w=0;w<8;w++){int c=cnt[w];if(w<warp)before+=c;tot+=c;}
            int zr=before+zb;
            int pos=one?(tot+t-zr):zr;
            lk2[pos]=kk;lv2[pos]=vv;
            __syncthreads();
            lk[t]=lk2[t];lv[t]=lv2[t];
            __syncthreads();
        }
        int dg=(int)((lk[t]>>shift)&255);
        if(t<m&&(t==0||dg!=(int)((lk[t-1]>>shift)&255)))start[dg]=t;
        __syncthreads();
        if(t<m){
            int p=off[dg]+(t-start[dg]);
            okey[p]=lk[t];oval[p]=lv[t];
        }
        __syncthreads();
        if(t<m&&(t==m-1||dg!=(int)((lk[t+1]>>shift)&255)))off[dg]+=t-start[dg]+1;
        __syncthreads();
    }
}
static void radix_sort(int n){
    int nb=(n+RS_PER-1)/RS_PER;
    for(int shift=0;shift<48;shift+=8){
        k_rs_count<<<nb,256>>>(D.key0,n,shift,RS_hist,nb,RS_PER);
        k_rs_scan<<<1,1024>>>(RS_hist,256*nb);
        k_rs_scatter<<<nb,256>>>(D.key0,D.idx0,D.key1,D.idx1,n,shift,RS_hist,nb);
        std::swap(D.key0,D.key1);std::swap(D.idx0,D.idx1);
    }
}

static void build(int N,const Triangle* tris){
    CK(cudaMemcpyAsync(D.tri,tris,(size_t)N*sizeof(Triangle),cudaMemcpyHostToDevice));
    k_morton<<<(N+255)/256,256>>>(D.tri,N,D.key0,D.idx0);
    radix_sort(N);
    k_leaves<<<(N+255)/256,256>>>(D.tri,N,D.idx0,D.nlo,D.nhi,D.ncnt,D.clo,D.chi);
    CK(cudaMemsetAsync(D.pn,0,64));
    static int* h=nullptr;
    if(!h)CK(cudaMallocHost(&h,64));
    // pnode starts at N
    CK(cudaMemsetAsync(D.pnode,0,4));
    h[8]=N;
    CK(cudaMemcpyAsync(D.pnode,h+8,4,cudaMemcpyHostToDevice));
    float4 *a0=D.clo,*a1=D.chi,*b0=D.clo2,*b1=D.chi2;
    int n=N;
    while(n>1){
        int nb=(n+255)/256;
        k_nn<<<nb,256>>>(a0,a1,n,D.nn);
        k_merge<<<nb,256>>>(a0,a1,n,D.nn,D.nlo,D.nhi,D.ncnt,b0,b1,D.rank,D.bcnt,D.pnode);
        k_scan<<<1,1>>>(D.bcnt,nb,D.pn);
        // scatter into the first buffer pair
        k_scatter<<<nb,256>>>(b0,b1,n,D.rank,D.bcnt,a0,a1);
        CK(cudaMemcpy(h,D.pn,4,cudaMemcpyDeviceToHost));
        if(h[0]>=n||h[0]<1){fprintf(stderr,"solution: build stalled %d %d\n",n,h[0]);exit(3);}
        n=h[0];
    }
    CK(cudaMemcpy(h,a0,16,cudaMemcpyDeviceToHost));
    int root=*reinterpret_cast<int*>(&reinterpret_cast<float*>(h)[3]);
    h[8]=1;h[9]=0;h[10]=0;h[11]=0;
    CK(cudaMemcpyAsync(D.cnt,h+8,16,cudaMemcpyHostToDevice));
    h[12]=root;h[13]=0;
    CK(cudaMemcpyAsync(D.q0,h+12,8,cudaMemcpyHostToDevice));
    int nq=1;
    int2 *qa=D.q0,*qb=D.q1;
    while(nq>0){
        CK(cudaMemsetAsync(D.cnt+2,0,4));
        k_collapse<<<(nq+127)/128,128>>>(D,nq,qa,qb);
        CK(cudaMemcpy(h,D.cnt+2,4,cudaMemcpyDeviceToHost));
        nq=h[0];std::swap(qa,qb);
    }
    CK(cudaGetLastError());
}

void render(const Scene& s,float* out){
    build(s.triangle_count,s.triangles);
    Params p;
    p.width=s.width;p.height=s.height;p.spp=s.spp;p.ao=s.ao;p.max_depth=s.max_depth;p.seed=s.seed;
    p.eye=make_float3(s.eye[0],s.eye[1],s.eye[2]);p.u=make_float3(s.u[0],s.u[1],s.u[2]);
    p.v=make_float3(s.v[0],s.v[1],s.v[2]);p.w=make_float3(s.w[0],s.w[1],s.w[2]);
    p.light=make_float3(s.light[0],s.light[1],s.light[2]);p.ao_radius=s.ao_radius;
    {
        float3 c0=make_float3(p.v.y*p.w.z-p.v.z*p.w.y,p.v.z*p.w.x-p.v.x*p.w.z,p.v.x*p.w.y-p.v.y*p.w.x);
        float3 uv=make_float3(p.u.y*p.v.z-p.u.z*p.v.y,p.u.z*p.v.x-p.u.x*p.v.z,p.u.x*p.v.y-p.u.y*p.v.x);
        float3 wu=make_float3(p.w.y*p.u.z-p.w.z*p.u.y,p.w.z*p.u.x-p.w.x*p.u.z,p.w.x*p.u.y-p.w.y*p.u.x);
        float det=p.w.x*uv.x+p.w.y*uv.y+p.w.z*uv.z;
        float iv=1.f/det;
        p.r0=make_float3(uv.x*iv,uv.y*iv,uv.z*iv);
        p.r1=make_float3(c0.x*iv,c0.y*iv,c0.z*iv);
        p.r2=make_float3(wu.x*iv,wu.y*iv,wu.z*iv);
    }
    BVH B{D.n8,D.tw,D.mat};
    int pixels=s.width*s.height;
    CK(cudaMemsetAsync(out,0,(size_t)pixels*12));
    {dim3 g((s.width+15)/16,(s.height+7)/8);k_beam<<<g,128>>>(p,B,CD);k_shadow_beam<<<g,128>>>(p,B,CD);}
    long long total=(long long)pixels*s.spp;
    const int lc=21,ns=4;
    long long chunk=std::min<long long>(1<<lc,CAP/4/s.max_depth*2);
    if(s.ao>1)chunk=std::max<long long>(1<<16,std::min<long long>(chunk,(1<<24)/s.ao));
    // with ao>1 every AO record goes to one quadrant queue: size the chunk for that
    if(s.ao>1)chunk=std::min<long long>(chunk,QCAP/s.max_depth);
    for(int k=0;k<NSTREAM;k++){CK(cudaEventRecord(EV[k],0));CK(cudaStreamWaitEvent(ST[k],EV[k]));}
    int it=0;
    for(long long off=0;off<total;off+=chunk,it++){
        int cnt=(int)std::min(chunk,total-off);
        int k=it%ns;Queues& Q=QS[k];cudaStream_t st=ST[k];
        CK(cudaMemsetAsync(Q.cnt,0,64,st));
        if(s.ao>1)CK(cudaMemsetAsync(Q.ares,0,(size_t)CAP*4,st));
        k_primary<<<(cnt+255)/256,256,0,st>>>(p,B,CD,Q,out,off,cnt);
        k_any<<<SMS*12,128,0,st>>>(p,B,Q);
        k_gather<<<SMS*8,128,0,st>>>(p,B,Q,out);
    }
    for(int k=0;k<NSTREAM;k++){CK(cudaEventRecord(EV[k],ST[k]));CK(cudaStreamWaitEvent(0,EV[k]));}
    k_resolve<<<(pixels*3+255)/256,256>>>(out,pixels*3,s.spp);
    CK(cudaGetLastError());
}
