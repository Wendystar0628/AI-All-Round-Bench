#define PAR_DEPTH 3
#include "bvh.hpp"
#include <cub/device/device_radix_sort.cuh>
#include <algorithm>
#include <cstdio>
#include <cstdlib>

namespace {
// All scene-dependent storage below is rebuilt by render. The fast path
// constructs a stackless hierarchy, plus conservative lists for coherent
// camera, light and reflected rays. List entries are candidates only.
// Each sample still has its own ray, intersections and visibility tests.

using F=V<float>;
using R=V<double>;
using U=unsigned;
using Key=unsigned long long;
#define D __device__ __forceinline__
#define G __global__
D F xyz(float4 a){return F(a.x,a.y,a.z);}
D float4 f4(F a,float x){return make_float4(a.x,a.y,a.z,x);}
D F low(F a,F b){return {fminf(a.x,b.x),fminf(a.y,b.y),fminf(a.z,b.z)};}
D F high(F a,F b){return {fmaxf(a.x,b.x),fmaxf(a.y,b.y),fmaxf(a.z,b.z)};}
struct Bbox { F lo,hi;
    D Bbox join(Bbox b)const{return {low(lo,b.lo),high(hi,b.hi)};}
    D float area()const{F d=hi-lo;return d.x*d.y+d.z*(d.x+d.y);}
};
struct alignas(16) Bin { Bbox b; int left,right; };
struct Link{int parent,offset;};
struct Box{float4 a,b;};
struct Tri{float4 a,e,f,color;};
struct Tree{Box *node;Tri *tri;};
struct Build {
    Triangle* t;
    Key *ka,*kb;
    int *ia,*ib,*sync,*num;
    Bin *bin;
    Link *links;
    int2 *clusters;
    Tree tree;
};
D Key spread(Key x){
    x=(x|(x<<32))&0x1f00000000ffffull;
    x=(x|(x<<16))&0x1f0000ff0000ffull;
    x=(x|(x<<8))&0x100f00f00f00f00full;
    x=(x|(x<<4))&0x10c30c30c30c30c3ull;
    return (x|(x<<2))&0x1249249249249249ull;
}
D Bbox bounds(const Triangle& t){
    F a(t.v0),b(t.v1),c(t.v2);return {low(a,low(b,c)),high(a,high(b,c))};
}
G void morton(Build w,int n){
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if(i>=n)return;
    Bbox b=bounds(w.t[i]);
    F x=(b.lo+b.hi)*120.f+F(8192,8192,8192);
    w.ka[i]=spread(U(x.x))|(spread(U(x.y))<<1)|(spread(U(x.z))<<2);
    w.ia[i]=i;
}
G void load(Build w,int n){
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if(i>=n)return;
    Triangle t=w.t[w.ib[i]];
    F a(t.v0),e=F(t.v1)-a,f=F(t.v2)-a;
    R v(t.v0);
    R normal=(R(t.v1)-v).cross(R(t.v2)-v).unit();
    float nz=float(normal.z);
    // Preserve the side of the AO frame switch even when conversion rounds up.
    if(fabs(normal.z)<.8&&fabsf(nz)>=.8f)nz=copysignf(__int_as_float(__float_as_int(.8f)-1),nz);
    w.tree.tri[i]={f4(a,float(normal.x)),f4(e,float(normal.y)),f4(f,nz),f4(F(t.color),t.mirror)};
    w.bin[i]={bounds(t),i,-1};
}
constexpr int K=16;
constexpr U FULL=0xffffffffu;
D int sh(int i,int j){return __shfl_sync(FULL,i,j);}
D F sh(F v,int j){return {__shfl_sync(FULL,v.x,j),__shfl_sync(FULL,v.y,j),__shfl_sync(FULL,v.z,j)};}
D int gap(Key *k,int i,int count){
    if(i<=0||i>=count)return 1000;
    Key d=k[i*K]^k[i*K-1];
    return d?100-__clzll(d):32-__clz(i^(i-1));
}
struct Cluster {Bbox b;int id,size;};
D Cluster fetch(Build w,int idx){
    int2 t=w.clusters[idx];return {w.bin[t.x].b,t.x,t.y};
}
// Morton intervals are combined bottom up. Each warp keeps its active clusters
// packed in registers and merges mutual nearest neighbours in parallel.
G void cluster(Build w,int n){
    __shared__ int raw[128*8]; Cluster *shm=reinterpret_cast<Cluster*>(raw);
    int lane=threadIdx.x&31;
    Cluster *s=shm+(threadIdx.x&~31);
    int lo=(blockIdx.x*blockDim.x+threadIdx.x)/32,hi=lo+1,groups=(n+K-1)/K;
    if(lo>=groups)return;
    int count=min(K,n-lo*K);
    int id=lo*K+min(lane,count-1);
    Cluster c={w.bin[id].b,id,1};
    U lower=(1u<<lane)-1;
    for(;;){
        bool root=lo==0&&hi==groups;
        while(count>(root?1:K)){
            U best=0xffffffffu;
            #pragma unroll
            for(int r=1;r<=8;r++){
                int j=lane+r;
                Bbox other{sh(c.b.lo,j),sh(c.b.hi,j)};
                U cost=__float_as_uint(c.b.join(other).area())&~1023u;
                if(j>=count)cost=0xfffffc00u;
                U back=__shfl_sync(FULL,cost,lane-r);
                best=min(best,cost+U(lane*32+(j&31)));
                if(lane>=r)best=min(best,back+U((lane-r)*32+lane));
            }
            int other=int(best&31)+int((best>>5)&31)-lane;
            bool match=lane<count && other<count;
            U otherBest=__shfl_sync(FULL,best,other);
            match=match&&best==otherBest;
            bool merge=match&&lane<other;
            U merged=__ballot_sync(FULL,merge);
            int mi=__popc(merged&lower);
            int cnt=__popc(merged);
            int start=lane?0:atomicAdd(w.num,cnt);
            int index=n+sh(start,0)+mi;
            Cluster b={{sh(c.b.lo,other),sh(c.b.hi,other)},sh(c.id,other),sh(c.size,other)};
            if(merge){
                if(c.b.area()<b.b.area()){Cluster tmp=c;c=b;b=tmp;}
                Bbox box=c.b.join(b.b);
                int size=1+c.size+b.size;
                bool leaf=c.id<n&&b.id<n&&box.area()<1.2f*(c.b.area()+b.b.area());
                if(leaf)size=1;
                w.links[c.id]={leaf?-2:index,1};
                w.links[b.id]={leaf?-2:index,1+c.size};
                w.bin[index]={box,c.id,leaf?-2-b.id:b.id};
                c={box,index,size};
            }
            bool keep=lane<count&&(!match||merge);
            U alive=__ballot_sync(FULL,keep);
            if(keep)s[__popc(alive&lower)]=c;
            __syncwarp();
            count=__popc(alive);
            c=s[min(count-1,lane)];
            __syncwarp();
        }
        if(root){
            if(!lane)w.links[c.id]={-1,0};
            break;
        }
        int gl=gap(w.kb,lo,groups),gr=gap(w.kb,hi,groups);
        bool right=gr<gl;
        int split=right?hi:lo;
        int base=right?split*K-count:split*K;
        if(lane<count)w.clusters[base+lane]=make_int2(c.id,c.size);
        __threadfence();
        __syncwarp();
        int old=0;
        if(!lane)old=atomicExch(w.sync+split,((right?lo:hi)<<6)|count);
        old=sh(old,0);
        if(!old)break;
        __threadfence();
        int m=old&63;
        if(right){
            hi=old>>6;
            if(lane>=count&&lane<count+m)c=fetch(w,split*K+lane-count);
        }else{
            lo=old>>6;
            Cluster orig={{sh(c.b.lo,lane-m),sh(c.b.hi,lane-m)},sh(c.id,lane-m),sh(c.size,lane-m)};
            if(lane<m)c=fetch(w,split*K-m+lane);
            else c=orig;
        }
        count+=m;
    }
}
// Convert the binary merge tree to preorder. Internal nodes store the
// index just past their subtree. A leaf stores one or two triangle IDs.
G void flatten(Build w,int n){
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if(i>=2*n-1)return;
    Link l=w.links[i];
    if(l.parent==-2)return;
    Bin b=w.bin[i];
    int at=0;
    while(l.parent>=0){
        at+=l.offset;
        l=w.links[l.parent];
    }
    int a=-1,d=-1;
    if(b.right>=0){
        // The right child's offset gives the start of the second subtree.
        int r=b.right;
        int end=at+w.links[r].offset;
        while(w.bin[r].right>=0){
            r=w.bin[r].right;
            end+=w.links[r].offset;
        }
        d=end+1;
    }else{
        a=b.left;d=b.right;
    }
    F pad(1e-5f,1e-5f,1e-5f);
    w.tree.node[at]={f4(b.b.lo-pad,__int_as_float(a)),f4(b.b.hi+pad,__int_as_float(d))};
    if(at==0)*w.num=a<0?d:1;
}

struct Q {
    const Box *node;
    const Tri *tri;
    int end;
    D const Tri& triangle(int i)const{return tri[i];}
    D static bool intersect(const Tri& t,Ray<float> r,float& limit){
        F e=xyz(t.e),f=xyz(t.f),s=r.o-xyz(t.a);
        F p=r.d.cross(f),q=s.cross(e);
        float det=e.dot(p);
        float inv=__frcp_rn(det);
        float u=s.dot(p)*inv,v=r.d.dot(q)*inv,d=f.dot(q)*inv;
        bool hit=(fabsf(det)>=1.e-10f)&(u>=0.f)&(v>=0.f)&(u+v<=1.f)&(d>0.0002f)&(d<limit);
        if(hit)limit=d;
        return hit;
    }
    D static float inv(float d){return __frcp_rn(fabsf(d)<1.e-20f?copysignf(1.e-20f,d):d);}
    template<bool any>
    D Hit<float> trace(Ray<float> r,float lim)const{
        F id(inv(r.d.x),inv(r.d.y),inv(r.d.z)),od=r.o*(id*-1);
        int found=-1;
        int i=0;
        while(i<end){
            Box b=node[i++];
            F x=xyz(b.a)*id+od,y=xyz(b.b)*id+od;
            F mn=low(x,y),mx=high(x,y);
            float a=fmaxf(fmaxf(mn.x,mn.y),fmaxf(mn.z,.0002f));
            float d=fminf(fminf(mx.x,mx.y),fminf(mx.z,lim));
            int t=__float_as_int(b.a.w),j=__float_as_int(b.b.w);
            if(a>d){if(t<0)i=j;}
            else if(t>=0){
                if(intersect(tri[t],r,lim)){found=t;if(any)break;}
                if(j<-1){
                    t=-2-j;
                    if(intersect(tri[t],r,lim)){found=t;if(any)break;}
                }
            }
        }
        return {lim,found};
    }
    D Hit<float> closest(Ray<float> r,float l)const{return trace<false>(r,l);}
    D bool blocked(Ray<float> r,float l)const{return trace<true>(r,l).id>=0;}
};

D F norm(F a){return a*rsqrtf(a.dot(a));}
// The three barycentric numerators and reciprocal depth are affine in
// image coordinates. Each .w bounds the variation on a pixel. Only a
// face covering the entire pixel may tighten the far limit for its list.
struct Edges {float4 u,v,w,den;};

D float4 eq(R plane,double sign,const Scene& s){
    float x=float(plane.dot(R(s.u))*sign*2/s.width);
    float y=float(plane.dot(R(s.v))*sign*(-2)/s.height);
    float z=float(plane.dot(R(s.w))*sign);
    float pad=0.000002f*(fabsf(x)*s.width+fabsf(y)*s.height+fabsf(z)+1.e-10f);
    return make_float4(x,y,z,.5f*(fabsf(x)+fabsf(y))+pad);
}
G void prepare(Build w,int n,Edges *edges,Scene s,Edges *equations){
    int i=blockIdx.x*blockDim.x+threadIdx.x;if(i>=n)return;
    Triangle t=w.t[w.ib[i]];
    R a(t.v0),e=R(t.v1)-a,f=R(t.v2)-a,r=R(s.eye)-a;
    R den=f.cross(e),u=f.cross(r),v=r.cross(e);
    double d=v.dot(f),sgn=d<0?-1.:1.;
    Edges ed;
    ed.u=eq(u,sgn,s);ed.v=eq(v,sgn,s);ed.w=eq(den-u-v,sgn,s);
    ed.den=eq(den,sgn/fmax(fabs(d),1.e-35),s);
    if(fabs(d)<1.e-20)ed.den.w=1.e30f;
    edges[i]=ed;
    // Oriented edge equations through the camera, plus the face plane.
    auto oriented=[&](R v){return make_float4(float(sgn*v.x),float(sgn*v.y),float(sgn*v.z),0);};
    Edges q={oriented(u),oriented(v),oriented(den-u-v),oriented(den)};
    q.den.w=float(fabs(d));
    equations[i]=q;
}
D float eval(float4 e,float x,float y){return e.x*x+e.y*y+e.z;}
D F ab(F v){return {fabsf(v.x),fabsf(v.y),fabsf(v.z)};}
D F recip(F a){return {__frcp_rn(a.x),__frcp_rn(a.y),__frcp_rn(a.z)};}
D float max3(F a){return fmaxf(a.x,fmaxf(a.y,a.z));}
D float min3(F a){return fminf(a.x,fminf(a.y,a.z));}
constexpr int NLIST=64;
struct alignas(16) List{int count,id[NLIST-1];};
constexpr int CAP=1024;
constexpr int TILE=8;
struct Cache{List *primary;Edges *edge;int *counts,*ids;int4 *rect;};
struct Proj {R a,b,c;};
D R project(R r,Proj p){return R(p.a.dot(r),p.b.dot(r),p.c.dot(r));}
D R project(F v,Proj p){
    R r(v.x,v.y,v.z);return R(p.a.dot(r),p.b.dot(r),p.c.dot(r));
}
G void rects(Scene s,Build w,Cache c,Proj proj){
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if(i>=s.triangle_count)return;
    c.rect[i]=make_int4(0,0,-1,-1);
    Triangle t=w.t[w.ib[i]];
    R a=project(R(t.v0)-R(s.eye),proj),b=project(R(t.v1)-R(s.eye),proj),d=project(R(t.v2)-R(s.eye),proj);
    if(fmax(a.z,fmax(b.z,d.z))<=0.)return;
    int x0=0,y0=0,x1=s.width-1,y1=s.height-1;
    if(fmin(a.z,fmin(b.z,d.z))>1e-4){
        F p=F(float(a.x/a.z),float(a.y/a.z),0);
        F q=F(float(b.x/b.z),float(b.y/b.z),0);
        F r=F(float(d.x/d.z),float(d.y/d.z),0);
        F lo=high(low(p,low(q,r)),F(-2,-2,0));
        F hi=low(high(p,high(q,r)),F(2,2,0));
        x0=max(0,__float2int_rd((lo.x+1)*(.5f*s.width)-.04f));
        y0=max(0,__float2int_rd((lo.y+1)*(.5f*s.height)-.04f));
        x1=min(x1,__float2int_rd((hi.x+1)*(.5f*s.width)+.04f));
        y1=min(y1,__float2int_rd((hi.y+1)*(.5f*s.height)+.04f));
        if(x1<x0||y1<y0)return;
    }
    x0/=TILE;y0/=TILE;x1/=TILE;y1/=TILE;
    c.rect[i]=make_int4(x0,y0,x1,y1);
}
// Small projections need a single warp. Put large projections in a
// separate queue so each can distribute its tiles over multiple blocks.
template<bool largeTile>
G void binning(Scene s,Cache c,int nx,int *queue,int *counter){
    int w=(blockIdx.x*blockDim.x+threadIdx.x)/32;
    if(!largeTile&&w>=s.triangle_count)return;
    int work=largeTile?*counter:s.triangle_count;
    int step=gridDim.x*blockDim.x/32;
    for(int job=largeTile?w/32:w;job<work;job+=largeTile?step/32:step){
        int i=largeTile?queue[job]:job;
        int4 rect=c.rect[i];
        int x0=rect.x,y0=rect.y,x1=rect.z,y1=rect.w;
        if(x1<x0)continue;
        int lane=largeTile?((w&31)*32+(threadIdx.x&31)):(threadIdx.x&31);
        int dx=x1-x0+1;
        if(!largeTile&&dx*(y1-y0+1)>128){
            if(!lane)queue[atomicAdd(counter,1)]=i;
            continue;
        }
        Edges e=c.edge[i];
        for(int j=lane;j<dx*(y1-y0+1);j+=largeTile?1024:32){
            int u=x0+j%dx,v=y0+j/dx;
            float x=u*TILE+.5f*TILE-.5f*s.width,y=v*TILE+.5f*TILE-.5f*s.height;
            if((eval(e.u,x,y)>=-TILE*e.u.w)&(eval(e.v,x,y)>=-TILE*e.v.w)&(eval(e.w,x,y)>=-TILE*e.w.w)&(eval(e.den,x,y)>=-TILE*e.den.w)){
                int idx=u+v*nx;
                int pos=atomicAdd(c.counts+idx,1);
                if(pos<CAP)c.ids[idx*CAP+pos]=i;
            }
        }
    }
}
G void gather(Scene s,Cache cache){
    int tile=blockIdx.x+blockIdx.y*gridDim.x;
    int px=blockIdx.x*TILE+(threadIdx.x%TILE),py=blockIdx.y*TILE+threadIdx.x/TILE;
    if(px>=s.width||py>=s.height)return;
    int pixel=px+py*s.width;
    float x=px+.5f-.5f*s.width,y=py+.5f-.5f*s.height;
    int end=cache.counts[tile];
    float lim=1.e20f;
    int count=0;
    int ids[64];float mins[64];
    if(end<=CAP){
        for(int i=0;i<end;i++){
            int t=cache.ids[tile*CAP+i];
            Edges e=cache.edge[t];
            float u=eval(e.u,x,y),v=eval(e.v,x,y),w=eval(e.w,x,y),den=eval(e.den,x,y);
            float m=den+e.den.w;
            if((u>=-e.u.w)&(v>=-e.v.w)&(w>=-e.w.w)&(m>0.f)){
                float a=__frcp_rn(m);
                if(a<1.e20f){
                    float k=den-e.den.w;
                    if((u>e.u.w)&(v>e.v.w)&(w>e.w.w)&(k>0.f)&(m<500.f)){
                        lim=fminf(lim,__frcp_rn(k)*1.0001f);
                    }
                    if(count<64){mins[count]=a;ids[count]=t;}
                    ++count;
                }
            }
        }
    }else count=65;
    List &l=cache.primary[pixel];
    int c=0;
    if(count<=64){
        for(int k=0;k<count;k++)if(mins[k]<=lim){
            if(c<NLIST-1)l.id[c]=ids[k];
            ++c;
        }
    }else c=NLIST;
    l.count=c;
}
D Hit<float> primary(Q q,Ray<float> r,const List& l,const Edges* planes){
    if(l.count>=NLIST)return q.closest(r,1.e20f);
    Hit<float> h={1.e20f,-1};
    for(int k=0;k<l.count;k++){
        int t=l.id[k];
        Edges e=planes[t];
        float denom=xyz(e.den).dot(r.d),d=e.den.w*__frcp_rn(denom);
        bool inside=(xyz(e.u).dot(r.d)>=0)&(xyz(e.v).dot(r.d)>=0)&(xyz(e.w).dot(r.d)>=0);
        bool hit=inside&(denom>=1.e-10f)&(d>.0002f);
        if(hit&((d<h.t)|((d==h.t)&(t<h.id))))h={d,t};
    }
    return h;
}

// A second rasterization in an orthonormal light frame uses height
// intervals. Out-of-range and overflow queries use the complete BVH.
constexpr int SMAP=1536;
constexpr float SCALE=SMAP/54.f;
struct Light {List *map;F dx,dy;Edges *edge;Edges *prim;};
D float4 uvEdge(R a,R b,double sign){
    float x=float((a.y-b.y)*sign),y=float((b.x-a.x)*sign),z=float((a.x*b.y-a.y*b.x)*sign);
    return make_float4(x,y,z,.503f*(fabsf(x)+fabsf(y))+1.e-8f);
}
// Project all three vertices once. The edge equations and plane height
// give the actual shadow test at each sample, including partially lit cells.
G void lightPrep(Build w,int n,Edges *edges,Proj proj,int4 *rect){
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if(i>=n)return;
    Triangle t=w.t[w.ib[i]];
    R a=project(F(t.v0),proj),b=project(F(t.v1),proj),c=project(F(t.v2),proj);
    R norm=(b-a).cross(c-a);
    double side=norm.z<0?-1.:1.;
    Edges e;
    e.u=uvEdge(a,b,side);e.v=uvEdge(b,c,side);e.w=uvEdge(c,a,side);
    double k=side/fmax(fabs(norm.z),1.e-25);
    float x=float(-norm.x*k),y=float(-norm.y*k);
    e.den=make_float4(x,y,float(norm.dot(a)*k),.504f*(fabsf(x)+fabsf(y))+.0001f);
    if(fabs(norm.z)<1.e-10*SCALE*SCALE)e.den=make_float4(0,0,-1.e25f,0);
    edges[i]=e;
    F p=F(float(a.x),float(a.y),0),q=F(float(b.x),float(b.y),0),r=F(float(c.x),float(c.y),0);
    F lo=low(p,low(q,r)),hi=high(p,high(q,r));
    int nx=SMAP/TILE;
    int x0=max(0,__float2int_rd((lo.x+SMAP/2-.01f)/TILE)),y0=max(0,__float2int_rd((lo.y+SMAP/2-.01f)/TILE));
    int x1=min(nx-1,__float2int_rd((hi.x+SMAP/2+.01f)/TILE)),y1=min(nx-1,__float2int_rd((hi.y+SMAP/2+.01f)/TILE));
    rect[i]=make_int4(x0,y0,x1,y1);
}
G void lightBin(Scene s,Cache c){
    int i=(blockIdx.x*blockDim.x+threadIdx.x)>>5;
    if(i>=s.triangle_count)return;
    int lane=threadIdx.x&31;
    int4 rect=c.rect[i];
    int nx=SMAP/TILE;
    int x0=rect.x,x1=rect.z,y0=rect.y,y1=rect.w;
    if(x1<x0||y1<y0)return;
    int dx=x1-x0+1;
    Edges e=c.edge[i];
    for(int j=lane;j<dx*(y1-y0+1);j+=32){
        int u=x0+j%dx,v=y0+j/dx;
        float x=u*TILE+.5f*TILE-SMAP/2,y=v*TILE+.5f*TILE-SMAP/2;
        if((eval(e.u,x,y)>=-TILE*e.u.w)&(eval(e.v,x,y)>=-TILE*e.v.w)&(eval(e.w,x,y)>=-TILE*e.w.w)){
            int idx=u+v*nx;
            int pos=atomicAdd(c.counts+idx,1);
            if(pos<CAP)c.ids[idx*CAP+pos]=i;
        }
    }
}
G void lightGather(Cache cache,List *map){
    int tile=blockIdx.x+blockIdx.y*gridDim.x;
    int px=blockIdx.x*TILE+(threadIdx.x%TILE),py=blockIdx.y*TILE+threadIdx.x/TILE;
    int pixel=px+py*SMAP;
    float x=px+.5f-SMAP/2,y=py+.5f-SMAP/2;
    int end=cache.counts[tile];
    float lim=-1.e20f;
    int count=0;
    int ids[128];float zs[128];
    if(end<=CAP){
        for(int i=0;i<end;i++){
            int t=cache.ids[tile*CAP+i];
            Edges e=cache.edge[t];
            float u=eval(e.u,x,y),v=eval(e.v,x,y),w=eval(e.w,x,y),z=eval(e.den,x,y);
            float m=z+e.den.w;
            if((u>=-e.u.w)&(v>=-e.v.w)&(w>=-e.w.w)&(m>=-1.e20f)){
                float k=z-e.den.w;
                if((u>e.u.w)&(v>e.v.w)&(w>e.w.w))lim=fmaxf(lim,k);
                if(count<128){zs[count]=m;ids[count]=t;}
                ++count;
            }
        }
    }else count=129;
    List &l=map[pixel];
    int c=0;
    if(count<=128){
        for(int k=0;k<count;k++)if(zs[k]>=lim){
            if(c<NLIST-1)l.id[c]=ids[k];
            ++c;
        }
    }else c=NLIST;
    l.count=c;
}
D bool shadow(Light lt,Q q,F p,F l){
    float a=lt.dx.dot(p),b=lt.dy.dot(p);
    int x=int(floorf(a+SMAP/2)),y=int(floorf(b+SMAP/2));
    if(lt.map && U(x)<SMAP && U(y)<SMAP){
        const List& list=lt.map[y*SMAP+x];
        int n=list.count;
        if(n<NLIST){
            float z=l.dot(p)+.0002f;
            for(int j=0;j<n;j++){
                Edges e=lt.edge[list.id[j]];
                if((eval(e.u,a,b)>=0.f)&(eval(e.v,a,b)>=0.f)&(eval(e.w,a,b)>=0.f)&(eval(e.den,a,b)>z))return true;
            }
            return false;
        }
    }
    return q.blocked({p,l},1.e20f);
}

// The short-range grid is a spatial hash. Collisions append more real
// triangles to a bucket, and ray tests always use their world coordinates.
// Precompute overlap using box axes, the triangle plane and nine edge axes.
constexpr int GS=467;
constexpr float VR=8.25f,VO=320.37f;
constexpr int CELLS=1<<24, SLOTS=1<<22;
// Bucket headers pack a 23-bit offset and a 9-bit count. If the scene
// exceeds either capacity the renderer uses BVH occlusion queries.
struct Grid {U *header,*total;Tri *ids;};
D F gridPos(F p){return p*VR+F(VO,VO,VO);}
D int gIndex(int x,int y,int z){return x+GS*(z+GS*y);}
struct SatEdge{
    F lo,hi,e;
    D void init(F a,F b,F c){
        e=b-a;
        F center=e.cross(a),other=e.cross(c);
        F ext=ab(e);
        ext=F(ext.y+ext.z,ext.z+ext.x,ext.x+ext.y)*.501f;
        lo=low(center,other)-ext;hi=high(center,other)+ext;
    }
    D bool test(F p){
        F d=e.cross(p);return (d.x>=lo.x)&(d.y>=lo.y)&(d.z>=lo.z)&(d.x<=hi.x)&(d.y<=hi.y)&(d.z<=hi.z);
    }
};
template<bool fill>
G void scatter(Grid g,Tree tree,int n){
    int i=(blockIdx.x*blockDim.x+threadIdx.x)>>5;
    int lane=threadIdx.x&31;
    if(i>=n)return;
    if(fill&&g.total[1])return;
    Tri tr=tree.tri[i];
    F a=gridPos(xyz(tr.a)),b=a+xyz(tr.e)*VR,c=a+xyz(tr.f)*VR;
    F pad(.00015f,.00015f,.00015f);
    F lo=low(a,low(b,c))-pad,hi=high(a,high(b,c))+pad;
    int x=int(lo.x),y=int(lo.y),z=int(lo.z);
    int nx=int(hi.x)-x+1,ny=int(hi.y)-y+1,nz=int(hi.z)-z+1;
    int vol=nx*ny*nz;
    if(vol>150000){
        if(!lane)atomicExch(g.total+1,1u);
        return;
    }
    F normal=xyz(tr.e).cross(xyz(tr.f));
    float offset=normal.dot(a);
    float ext=.5005f*ab(normal).dot(F(1,1,1));
    SatEdge e1,e2,e3;
    e1.init(a,b,c);e2.init(b,c,a);e3.init(c,a,b);
    for(int j=lane;j<vol;j+=32){
        int u=x+j%nx,v=y+(j/nx)%ny,w=z+j/(nx*ny);
        if(fabsf(normal.dot(F(u+.5f,v+.5f,w+.5f))-offset)>ext)continue;
        F p(u+.5f,v+.5f,w+.5f);
        if(!(e1.test(p)&e2.test(p)&e3.test(p)))continue;
        int idx=gIndex(u,v,w)&(CELLS-1);
        if(!fill)atomicAdd(g.header+idx,1u);
        else{
            U old=atomicAdd(g.header+idx,1u<<23);
            U pos=(old&0x7fffff)+(old>>23);
            if(pos<SLOTS){
                tr.a.w=-normal.x;tr.e.w=-normal.y;tr.f.w=-normal.z;
                g.ids[pos]=tr;
            }
        }
    }
}
G void compact(Grid g){
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    U count=g.header[i];
    if(count){
        if(count>511)atomicExch(g.total+1,1u);
        U idx=atomicAdd(g.total,count);
        if(idx+count>SLOTS)atomicExch(g.total+1,1u);
        g.header[i]=idx;
    }
}
D bool smallHit(Tri tr,F p,F d,float radius){
    F n(tr.a.w,tr.e.w,tr.f.w),s=p-xyz(tr.a);
    F c=s.cross(d);
    float det=d.dot(n),t=-s.dot(n);
    float u=c.dot(xyz(tr.f)),v=-c.dot(xyz(tr.e));
    float side=copysignf(1.f,det);
    t*=side;u*=side;v*=side;
    float a=fabsf(det);
    return (a>=1.e-10f)&(t>.0002f*a)&(t<radius*a)&(u>=0.f)&(v>=0.f)&(u+v<=a);
}
// A segment of length L crosses at most floor(sqrt(3)*L*VR)+3 planes.
// Add the initial cell. Larger radii use the hierarchy instead.
constexpr int MAX_VISITS=26;
constexpr float GRID_RADIUS=1.605f;
static_assert(1.732051f*GRID_RADIUS*VR < MAX_VISITS-3);
D bool aoTest(Grid g,Q q,F p,F d,float radius){
    if(!g.header)return q.blocked({p,d},radius);
    F o=gridPos(p);
    int x=int(o.x),y=int(o.y),z=int(o.z);
    int i=gIndex(x,y,z);
    F inv(Q::inv(d.x),Q::inv(d.y),Q::inv(d.z));
    F step=ab(inv);
    int dx=d.x<0?-1:1,dz=d.z<0?-GS:GS,dy=d.y<0?-GS*GS:GS*GS;
    F t=(F(x+(d.x>=0),y+(d.y>=0),z+(d.z>=0))-o)*inv;
    float end=radius*VR+.0001f;
    float limit=radius;
    U firstCell=__ldg(g.header+(i&(CELLS-1)));
    U list[MAX_VISITS-1];int len=0;
    #pragma unroll
    for(int k=1;k<MAX_VISITS;k++){
        float m=min3(t);
        bool bx=t.x==m,by=t.y==m,bz=t.z==m;
        if(bx){t.x+=step.x;i+=dx;}
        if(by){t.y+=step.y;i+=dy;}
        if(bz){t.z+=step.z;i+=dz;}
        U a=__ldg(g.header+(i&(CELLS-1)));
        if((a!=0)&(m<=end))list[len++]=a;
    }
    int cur=0;
    if(!firstCell){
        if(!len)return false;
        firstCell=list[cur++];
    }
    U n=firstCell>>23,begin=firstCell&0x7fffff;
    #pragma unroll 3
    while(n){
        Tri tr;
        const Tri* input=g.ids+(begin++);
        tr.a=__ldg(&input->a);tr.e=__ldg(&input->e);tr.f=__ldg(&input->f);--n;
        if(!n&&cur<len){
            U a=list[cur++];n=a>>23;begin=a&0x7fffff;
        }
        if(smallHit(tr,p,d,limit))return true;
    }
    return false;
}
// Reflect the camera across a mirror face and bound the resulting rays
// by interval slab tests. Two sufficiently close beams can share a list.
// All remaining faces and further bounces use complete BVH traversal.
struct Beam{
    F invA,invB,offA,offB;
    D void init(F o,F d,F ext,F originRadius=F()){
        F half=ab(d);
        F big=half+ext;
        F slower=half-ext;
        F scale(copysignf(1.f,d.x),copysignf(1.f,d.y),copysignf(1.f,d.z));
        invA=scale*recip(high(big,F(1.e-20f,1.e-20f,1.e-20f)));
        invB=scale*recip(high(slower,F(1.e-20f,1.e-20f,1.e-20f)));
        offA=(o+originRadius*scale)*invA*-1.f;
        offB=(o-originRadius*scale)*invB*-1.f;
        if(slower.x<=0)offB.x=1.e30f;
        if(slower.y<=0)offB.y=1.e30f;
        if(slower.z<=0)offB.z=1.e30f;
    }
    D bool test(Box b,float limit)const{
        F lo=xyz(b.a),hi=xyz(b.b);
        F a=low(lo*invA,hi*invA)+offA;
        F z=high(lo*invB,hi*invB)+offB;
        return fmaxf(max3(a),limit)<=min3(z);
    }
};

D bool inBeam(Tri t,F eye,F dir,F ext,float first){
    F e=xyz(t.e),f=xyz(t.f),r=eye-xyz(t.a);
    F u=f.cross(r),v=r.cross(e),den=f.cross(e),w=den-u-v;
    float k=v.dot(f);
    float side=copysignf(1.f,k);
    F d=dir*side;
    F pad=ab(dir)*.0002f;
    F be=ab(e),bf=ab(f),br=ab(f-e);
    float emax=pad.x+pad.y+pad.z;
    return (u.dot(d)+ab(u).dot(ext)+max3(bf)*emax>=0.f)&
           (v.dot(d)+ab(v).dot(ext)+max3(be)*emax>=0.f)&
           (w.dot(d)+ab(w).dot(ext)+max3(br)*emax>=0.f)&
           ((den.dot(d)-ab(den).dot(ext))*first<=fabsf(k)+.0003f*max3(ab(den)));
}
struct View{float4 pos,dir,ext;};
D F reflect(F v,F n){return v-n*(2*v.dot(n));}
G void bounce(Scene s,Tree tr,int* num,List* prim,List* refl,View* view){
    int x=blockIdx.x*8+(threadIdx.x&7);
    int y=blockIdx.y*8+(threadIdx.x>>3);
    if(x>=s.width||y>=s.height)return;
    int index=x+s.width*y;
    const List& src=prim[index];
    List& dst=refl[index];
    int mirror=-1,other=-1;
    if(src.count<NLIST){
        for(int k=0;k<src.count;k++){
            int id=src.id[k];
            if(tr.tri[id].color.w>0){
                if(mirror<0||id<mirror){other=mirror;mirror=id;}
                else if(other<0||id<other)other=id;
            }
        }
    }
    dst.id[0]=mirror;dst.id[1]=-1;
    if(mirror<0)return;
    Tri m=tr.tri[mirror];
    F n(m.a.w,m.e.w,m.f.w);
    F eye(s.eye);
    float h=n.dot(eye-xyz(m.a));
    if(h<0){n=n*-1;h=-h;}
    F virtualEye=eye+n*(.001f-2*h);
    F du=reflect(F(s.u)*(1.f/s.width),n),dv=reflect(F(s.v)*(-1.f/s.height),n);
    F dir=reflect(F(s.w),n)+du*(2*x+1-s.width)+dv*(2*y+1-s.height);
    F ext=(ab(du)+ab(dv))*1.002f+F(.000003f,.000003f,.000003f);
    float first=fmaxf(0.f,(h-.0001f)*__frcp_rn(fabsf(dir.dot(n))+ext.dot(ab(n)))-.001f);
    if(other>=0&&first>1){
        Tri t=tr.tri[other];
        F b(t.a.w,t.e.w,t.f.w);
        float j=b.dot(eye-xyz(t.a));
        if(j<0){b=b*-1;j=-j;}
        F o=eye+b*(.001f-2*j);
        F u=reflect(F(s.u)*(1.f/s.width),b),v=reflect(F(s.v)*(-1.f/s.height),b);
        F d=reflect(F(s.w),b)+u*(2*x+1-s.width)+v*(2*y+1-s.height);
        F delta=(ab(u)+ab(v))*1.002f+F(.000003f,.000003f,.000003f);
        float earliest=fminf(first,fmaxf(0.f,(j-.0001f)*__frcp_rn(fabsf(d.dot(b))+delta.dot(ab(b)))-.001f));
        if(earliest>1){
            // For t >= earliest, the direction relative to virtualEye
            // belongs to d + (o-virtualEye)/t plus the pixel footprint.
            F endpoint=d+(o-virtualEye)*__frcp_rn(earliest);
            F lo=low(dir-ext,low(d,endpoint)-delta),hi=high(dir+ext,high(d,endpoint)+delta);
            if(max3(hi-lo)<.009f){
                dir=(hi+lo)*.5f;ext=(hi-lo)*.5f+F(1.e-6f,1.e-6f,1.e-6f);
                first=earliest;
                dst.id[1]=other;
            }
        }
    }
    Beam beam;
    beam.init(virtualEye,dir,ext,F(.0002f,.0002f,.0002f));
    int end=*num;
    int i=0,count=2;
    while(i<end){
        Box b=tr.node[i++];
        int t=__float_as_int(b.a.w),j=__float_as_int(b.b.w);
        if(!beam.test(b,first)){if(t<0)i=j;}
        else if(t>=0){
            if(count>=NLIST-2){count=NLIST;break;}
            dst.id[count++]=t;
            if(j<-1)dst.id[count++]=-2-j;
        }
    }
    dst.count=count;
    view[index]={f4(virtualEye,first),f4(dir,0),f4(ext,0)};
}
// Each half warp filters its candidate list in place using three edge planes.
G void refine(Tree tr,int px,List *refl,View *view){
    int idx=(blockIdx.x*blockDim.x+threadIdx.x)/16;
    if(idx>=px)return;
    List &dst=refl[idx];
    if(dst.id[0]<0)return;
    int count=dst.count;
    if(count>=NLIST||count<=3)return;
    View v=view[idx];int lane=threadIdx.x&15;
    U groupMask=0xffffu<<(threadIdx.x&16);
    int pos=2;
    for(int k=2;k<count;k+=16){
        int t=(k+lane<count)?dst.id[k+lane]:-1;
        bool hit=(t>=0)&&inBeam(tr.tri[t],xyz(v.pos),xyz(v.dir),xyz(v.ext),v.pos.w);
        U mask=(__ballot_sync(groupMask,hit)&groupMask)>>(threadIdx.x&16);
        __syncwarp(groupMask);
        if(hit)dst.id[pos+__popc(mask&((1u<<lane)-1))]=t;
        pos+=__popc(mask);
    }
    if(!lane)dst.count=pos;
}
D Hit<float> nextHit(Q q,Ray<float> r,const List* l,int from){
    if(l&&(l->id[0]==from||l->id[1]==from)&&l->count<NLIST){
        Hit<float> h={1.e20f,-1};
        for(int k=2;k<l->count;k++){
            int t=l->id[k];
            if(Q::intersect(q.tri[t],r,h.t))h.id=t;
        }
        return h;
    }
    return q.closest(r,1.e20f);
}

template<bool packed> D F shade(const Scene& s,int pixel,int sid,Q q,const List* list,Light lt,Grid g,List* refl){
    Ray<float> r=camera<float>(s,pixel,sid); F res;float through=1;
    int from=-2;
    for(int depth=0;depth<s.max_depth;depth++){
        Hit<float> h=(!depth&&list)?primary(q,r,*list,lt.prim):nextHit(q,r,depth==1?refl:nullptr,from);
        from=h.id;
        if(h.id<0){res=res+sky(r.d)*through;break;}
        Tri t=q.triangle(h.id);
        F n(t.a.w,t.e.w,t.f.w);
        if(n.dot(r.d)>0)n=n*-1;
        F p=r.o+r.d*h.t+n*.001f;
        float m=t.color.w;
        if(m<1){
            F l=norm(F(s.light));float cosine=fmaxf(n.dot(l),0.f);
            if(cosine>0 && shadow(lt,q,p,l))cosine=0;
            int open=0;
            F axis=fabsf(n.z)<.8f?F(0,0,1):F(0,1,0);
            F tx=norm(axis.cross(n)),ty=n.cross(tx);
            for(int a=0;a<(packed?1:s.ao);a++){
                U key=s.seed+U(pixel)*0x9e3779b9u+U(sid)*0x85ebca6bu+U(depth)*0xc2b2ae35u+U(a)*0x27d4eb2du;
                float x=2*sample<float>(key^0x68bc21ebu)-1,y=2*sample<float>(key^0x02e5be93u)-1;
                float z=.25f+.75f*sample<float>(key^0x967a889bu);
                F dir=norm(tx*x+ty*y+n*z);
                open+=!aoTest(g,q,p,dir,s.ao_radius);
            }
            float ambient=packed?float(open):(s.ao?float(open)/s.ao:1.f);
            float v=.08f+.2f*ambient+.72f*cosine;
            res=res+xyz(t.color)*(through*(1-m)*v);
        }
        if(m==0)break;
        through*=m;r={p,norm(r.d-n*(2*r.d.dot(n)))};
    }
    return res;
}
// Consecutive groups of 8 or 32 threads cover a pixel.
// Zero padding in the last group keeps the reduction order deterministic.
template<bool packed> G __launch_bounds__(128,7) void trace(Scene s,Tree tr,int* num,int first,int size,float *out,List *lists,int warps,Light lt,Grid g,List* refl){
    constexpr int lanes=packed?8:32;
    int warp=(blockIdx.x*blockDim.x+threadIdx.x)/lanes;
    int lane=threadIdx.x&(lanes-1);
    int idx=warp/warps;
    if(idx>=size)return;
    int within=warp-idx*warps;
    if(packed){
        // Process a column of nearby pixels before moving across the screen.
        int line=s.width*16;
        int y=idx/line;
        int j=idx-y*line;
        if((y+1)*line<=size){
            idx=y*line+((j>>4)&~3)+(j&3)+((j>>2)&15)*s.width;
        }
        warp=idx*warps+within;
    }
    Q q{tr.node,tr.tri,*num};
    if(g.header&&g.total[1])g.header=nullptr;
    int sid=within*lanes+lane;
    F c;
    if(sid<s.spp)c=shade<packed>(s,first+idx,sid,q,lists?lists+idx:nullptr,lt,g,refl?refl+idx:nullptr);
    #pragma unroll
    for(int j=lanes/2;j;j>>=1){
        U mask=packed?255u<<(threadIdx.x&24):FULL;
        c.x+=__shfl_down_sync(mask,c.x,j,lanes);
        c.y+=__shfl_down_sync(mask,c.y,j,lanes);
        c.z+=__shfl_down_sync(mask,c.z,j,lanes);
    }
    if(!lane){
        out[3*warp]=c.x;out[3*warp+1]=c.y;out[3*warp+2]=c.z;
    }
}
// For small jobs the setup of the projected lists is not amortized.
// Here both intersection and shading can use double precision throughout.
struct Precise {
    const Node *nodes;
    const int *indices;
    const Triangle *tris;
    D const Triangle& triangle(int i) const {return tris[i];}
    D static double inv(double x){return 1./(fabs(x)<1.e-30?copysign(1.e-30,x):x);}
    template<bool any>
    D Hit<double> trace(Ray<double> r,double limit) const {
        R invD(inv(r.d.x),inv(r.d.y),inv(r.d.z));
        int found=-1;
        int stack[64],size=1;
        stack[0]=0;
        while(size){
            const Node& b=nodes[stack[--size]];
            R pad(1.e-5,1.e-5,1.e-5);
            R x=(R(b.lo)-pad-r.o)*invD;
            R y=(R(b.hi)+pad-r.o)*invD;
            double enter=fmax(fmax(fmin(x.x,y.x),fmin(x.y,y.y)),fmax(.0002,fmin(x.z,y.z)));
            double exitT=fmin(fmin(fmax(x.x,y.x),fmax(x.y,y.y)),fmin(limit,fmax(x.z,y.z)));
            if(enter>exitT)continue;
            if(!b.count){
                stack[size++]=b.left;
                stack[size++]=b.right;
            }else{
                for(int k=0;k<b.count;k++){
                    int t=indices[b.start+k];
                    double d;
                    if(intersect(triangle(t),r,limit,d)){
                        limit=d;found=t;if(any)return {d,t};
                    }
                }
            }
        }
        return {limit,found};
    }
    D Hit<double> closest(Ray<double> r,double limit) const {return trace<false>(r,limit);}
    D bool blocked(Ray<double> r,double limit) const {return trace<true>(r,limit).id>=0;}
};
G void direct(Scene s,Build w,int first,int count,float *buffer){
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if(i>=count)return;
    Precise q{reinterpret_cast<const Node*>(w.bin),w.ib,w.t};
    int p=i/s.spp;
    R color=radiance<double>(s,p+first,i-p*s.spp,q);
    buffer[3*i]=float(color.x);
    buffer[3*i+1]=float(color.y);
    buffer[3*i+2]=float(color.z);
}

G void sum(Scene s,float *buf,float *out,int first,int count,int warps){
    int i=blockIdx.x*blockDim.x+threadIdx.x;
    if(i>=count*3)return;
    int start=(i/3)*warps*3+i%3;
    float a=0;
    for(int j=0;j<warps;j++)a+=buf[start+3*j];
    out[first*3+i]=a/s.spp;
}
Edges *primaryPlanes;
// Independent preprocessors read the same immutable scene buffers.
// Each records completion before the shading launches on stream zero.
Cache shadowCache;
cudaStream_t voxelStream,reflectionStream,shadowStream;
cudaEvent_t geometryReady,primaryReady,voxelReady,reflectionReady,shadowReady;
View *view;
List *back;
List *map;
Grid grid;
Build w;
Cache cache;
constexpr int group=1048576;
void* tmp;
size_t tmpSize;
float *buff;

void ck(cudaError_t err){
    if(err!=cudaSuccess){fprintf(stderr,"%s\n",cudaGetErrorString(err));exit(2);}
}
template<class T> void alloc(T*& p,size_t n){ck(cudaMalloc(&p,n*sizeof(T)));}
void sortKeys(int n){
    size_t bytes=tmpSize;
    ck(cub::DeviceRadixSort::SortPairs(tmp,bytes,w.ka,w.kb,w.ia,w.ib,n,0,42));
    if(!tmp)tmpSize=bytes;
}
bool usePackets(int pixels,int samples){return pixels>=262144 && samples>=16;}
}
void init(int n,int mp,int ms){
    if(usePackets(mp,ms)){
        ck(cudaStreamCreateWithFlags(&voxelStream,cudaStreamNonBlocking));
        ck(cudaStreamCreateWithFlags(&reflectionStream,cudaStreamNonBlocking));
        ck(cudaEventCreateWithFlags(&geometryReady,cudaEventDisableTiming));
        ck(cudaEventCreateWithFlags(&primaryReady,cudaEventDisableTiming));
        ck(cudaEventCreateWithFlags(&voxelReady,cudaEventDisableTiming));
        ck(cudaEventCreateWithFlags(&reflectionReady,cudaEventDisableTiming));
        ck(cudaStreamCreateWithFlags(&shadowStream,cudaStreamNonBlocking));
        ck(cudaEventCreateWithFlags(&shadowReady,cudaEventDisableTiming));
        int shadowTiles=(SMAP/TILE)*(SMAP/TILE);
        alloc(shadowCache.rect,n);alloc(shadowCache.edge,n);
        alloc(shadowCache.ids,shadowTiles*CAP);alloc(shadowCache.counts,shadowTiles);
        // At most one partially filled row and column of tiles.
        int tiles=(mp+63)/64+514;
        tiles=std::max(tiles,(SMAP/TILE)*(SMAP/TILE));alloc(map,SMAP*SMAP);
        alloc(grid.header,CELLS);alloc(grid.total,2);alloc(grid.ids,SLOTS);
        alloc(cache.rect,n);alloc(cache.ids,tiles*CAP);alloc(cache.counts,tiles);
        alloc(view,mp);alloc(back,mp);alloc(cache.primary,mp);alloc(cache.edge,n);alloc(primaryPlanes,n);
    }
    alloc(w.t,n);alloc(w.ka,n);alloc(w.kb,n);alloc(w.ia,n);alloc(w.ib,n);
    ck(cudaMalloc(&w.bin,2*size_t(n)*std::max(sizeof(Node),sizeof(Bin))));
    alloc(w.links,2*n);alloc(w.clusters,n+32);
    alloc(w.sync,n/K+2);alloc(w.num,1);alloc(w.tree.node,2*n);alloc(w.tree.tri,n);
    alloc(buff,3*std::max(std::min(mp*ms,group),std::min(mp,group)*((ms+7)/8)));
    sortKeys(n);ck(cudaMalloc(&tmp,tmpSize));
}
void render(const Scene& scene,float *out){
    Scene s=scene;int n=s.triangle_count;
    ck(cudaMemcpy(w.t,s.triangles,n*sizeof(Triangle),cudaMemcpyHostToDevice));
    s.triangles=nullptr;
    int px=s.width*s.height;
    R plane=R(s.u).cross(R(s.v));
    double det=R(s.w).dot(plane);
    bool packets=usePackets(px,s.spp) && det*det>.01*plane.dot(plane);
    // Keep jobs with high AO counts or long reflection chains on the
    // higher-throughput path even if there are too few samples per packet.
    if(!packets && size_t(px)*s.spp*(s.ao+1)*s.max_depth<=(size_t(1)<<30)){
        // Preserve the order of equal-distance hits for coincident faces.
        SahBuilder host(scene);
        ck(cudaMemcpy(w.bin,host.nodes.data(),sizeof(Node)*host.nodes.size(),cudaMemcpyHostToDevice));
        ck(cudaMemcpy(w.ib,host.order.data(),n*sizeof(int),cudaMemcpyHostToDevice));
        int step=std::min(group,8388608/(s.ao+1)/s.max_depth)/s.spp;
        for(int first=0;first<px;first+=step){
            int count=std::min(step,px-first),nr=count*s.spp;
            direct<<<(nr+127)/128,128>>>(s,w,first,nr,buff);
            sum<<<(3*count+127)/128,128>>>(s,buff,out,first,count,s.spp);
        }
        ck(cudaGetLastError());
        return;
    }
    ck(cudaMemsetAsync(w.sync,0,4*(n/K+2)));ck(cudaMemsetAsync(w.num,0,4));
    morton<<<(n+127)/128,128>>>(w,n);
    sortKeys(n);
    load<<<(n+127)/128,128>>>(w,n);
    if(packets)ck(cudaEventRecord(geometryReady));
    Grid g{};
    if(packets&&s.ao>0&&s.ao_radius<=GRID_RADIUS){
        g=grid;
        ck(cudaStreamWaitEvent(voxelStream,geometryReady));
        ck(cudaMemsetAsync(g.header,0,4*CELLS,voxelStream));
        ck(cudaMemsetAsync(g.total,0,8,voxelStream));
        scatter<false><<<(n+3)/4,128,0,voxelStream>>>(g,w.tree,n);
        compact<<<CELLS/256,256,0,voxelStream>>>(g);
        scatter<true><<<(n+3)/4,128,0,voxelStream>>>(g,w.tree,n);
        ck(cudaEventRecord(voxelReady,voxelStream));
    }
    Light lt{};
    if(packets){
        ck(cudaStreamWaitEvent(shadowStream,geometryReady));
        R l=R(s.light).unit();
        R axis=fabs(l.y)<.9?R(0,1,0):R(1,0,0);
        R dx=l.cross(axis).unit()*SCALE,dy=dx.cross(l);
        lt={map,F(float(dx.x),float(dx.y),float(dx.z)),F(float(dy.x),float(dy.y),float(dy.z)),shadowCache.edge,primaryPlanes};
        Proj proj={dx,dy,l};
        int nx=SMAP/TILE;
        ck(cudaMemsetAsync(shadowCache.counts,0,4*nx*nx,shadowStream));
        lightPrep<<<(n+127)/128,128,0,shadowStream>>>(w,n,shadowCache.edge,proj,shadowCache.rect);
        lightBin<<<(n+3)/4,128,0,shadowStream>>>(s,shadowCache);
        lightGather<<<dim3(nx,nx),TILE*TILE,0,shadowStream>>>(shadowCache,map);
        ck(cudaEventRecord(shadowReady,shadowStream));
    }
    cluster<<<(n+4*K-1)/(4*K),128>>>(w,n);
    flatten<<<(2*n+127)/128,128>>>(w,n);
    if(packets){
        prepare<<<(n+127)/128,128>>>(w,n,cache.edge,s,primaryPlanes);
        R u(s.u),v(s.v),d(s.w);
        double inv=1./det;
        Proj proj={v.cross(d)*inv,d.cross(u)*(-inv),u.cross(v)*inv};
        int nx=(s.width+TILE-1)/TILE,ny=(s.height+TILE-1)/TILE;
        ck(cudaMemsetAsync(cache.counts,0,4*nx*ny));
        rects<<<(n+127)/128,128>>>(s,w,cache,proj);
        ck(cudaMemsetAsync(w.sync,0,sizeof(int)));
        binning<false><<<(n+3)/4,128>>>(s,cache,nx,w.ia,w.sync);
        binning<true><<<8192,128>>>(s,cache,nx,w.ia,w.sync);
        gather<<<dim3(nx,ny),TILE*TILE>>>(s,cache);
    }
    List *reflected=nullptr;
    if(packets&&s.max_depth>1){
        reflected=back;
        ck(cudaEventRecord(primaryReady));
        ck(cudaStreamWaitEvent(reflectionStream,primaryReady));
        bounce<<<dim3((s.width+7)/8,(s.height+7)/8),64,0,reflectionStream>>>(s,w.tree,w.num,cache.primary,back,view);
        refine<<<(px+7)/8,128,0,reflectionStream>>>(w.tree,px,back,view);
        ck(cudaEventRecord(reflectionReady,reflectionStream));
    }
    if(packets)ck(cudaStreamWaitEvent(0,shadowReady));
    if(reflected)ck(cudaStreamWaitEvent(0,reflectionReady));
    if(g.header)ck(cudaStreamWaitEvent(0,voxelReady));
    // Bound work per launch, including partially filled warps.
    // With one AO ray per hit we can pack adjacent sample groups into
    // unused lanes at a moderate cost in primary-ray coherence.
    bool packed=s.ao==1&&s.spp>=24&&s.spp%32>0&&s.spp%32<=24&&!(s.width%4);
    int lanes=packed?8:32;
    int warps=(s.spp+lanes-1)/lanes;
    int step=std::min(group,134217728/(s.ao+1)/(warps*lanes)/s.max_depth);
    for(int first=0;first<px;first+=step){
        int count=std::min(step,px-first);

        if(packed){
            trace<true><<<(count*warps+15)/16,128>>>(s,w.tree,w.num,first,count,buff,packets?cache.primary+first:nullptr,warps,lt,g,reflected?reflected+first:nullptr);
        }else{
            trace<false><<<(count*warps+3)/4,128>>>(s,w.tree,w.num,first,count,buff,packets?cache.primary+first:nullptr,warps,lt,g,reflected?reflected+first:nullptr);
        }
        sum<<<(count*3+127)/128,128>>>(s,buff,out,first,count,warps);
    }
    ck(cudaGetLastError());
}

