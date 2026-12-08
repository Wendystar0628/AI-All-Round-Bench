// Accelerated renderer: parallel binned-SAH build on CPU writing a compact BVH2, ordered GPU traversal.
#include "rt.h"
#include "render_math.cuh"
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <thread>
#include <atomic>
#include <algorithm>
#include <chrono>
#include <cstring>
#include <mutex>

static void ck(cudaError_t e){if(e!=cudaSuccess){fprintf(stderr,"solution: %s\n",cudaGetErrorString(e));exit(2);}}

struct alignas(16) GNode { float4 a; float4 b; float4 c; int4 k; };
// a = lminx lminy lminz lmaxx ; b = lmaxy lmaxz rminx rminy ; c = rminz rmaxx rmaxy rmaxz ; k = left right - -
// ref >= 0 : inner node ; ref < 0 : leaf, ~ref = start*32+count

struct alignas(32) Prim { float lo[3]; int id; float hi[3]; float pad; };

static GNode* d_nodes; static float4* d_tri; static float4* d_col; static float4* d_nrm; static Triangle* d_raw; static int* d_order;
static float* d_buf; static size_t buf_cap;
static Triangle* h_raw; static GNode* h_nodes; static int* h_order; static Prim* h_prims;
static std::atomic<int> g_next; static int g_cap;

#ifndef MAXLEAF
#define MAXLEAF 8
#endif
#ifndef CTRAV
#define CTRAV 1.0f
#endif
#define NB 24
#define SMIN 1024
#define SAMP 512
#define AXSMALL 4096
#define NBSMALL_N 128
#ifndef SPAWNMIN
#define SPAWNMIN 500
#endif
#ifndef SPAWNDIV
#define SPAWNDIV 256
#endif
#ifndef NBSMALL_N
#define NBSMALL_N 0
#endif
#ifndef SMIN
#define SMIN 8192
#endif
#ifndef SAMP
#define SAMP 4096
#endif
#ifndef AXSMALL
#define AXSMALL 0
#endif

static inline float padf(float x,bool lo){float e=1e-5f+fabsf(x)*2e-6f;return lo?x-e:x+e;}
static void setChild(GNode& g,int side,const float* lo,const float* hi,int ref){
    float L0=padf(lo[0],1),L1=padf(lo[1],1),L2=padf(lo[2],1),H0=padf(hi[0],0),H1=padf(hi[1],0),H2=padf(hi[2],0);
    if(side==0){g.a.x=L0;g.a.y=L1;g.a.z=L2;g.a.w=H0;g.b.x=H1;g.b.y=H2;g.k.x=ref;}
    else{g.b.z=L0;g.b.w=L1;g.c.x=L2;g.c.y=H0;g.c.z=H1;g.c.w=H2;g.k.y=ref;}
}
static inline float area3(const float* a,const float* b){float x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];return x*y+y*z+z*x;}

struct Builder {
    Prim* P;int N;int spawnMin;
    int makeLeaf(int b,int n){for(int i=b;i<b+n;i++)h_order[i]=P[i].id;return ~(b*32+n);}
    static void bounds(const Prim* P,int b,int e,float* lo,float* hi,float* clo,float* chi){
        float l0=1e30f,l1=1e30f,l2=1e30f,h0=-1e30f,h1=-1e30f,h2=-1e30f,c0=1e30f,c1=1e30f,c2=1e30f,d0=-1e30f,d1=-1e30f,d2=-1e30f;
        for(int i=b;i<e;i++){const Prim& p=P[i];
            l0=std::min(l0,p.lo[0]);l1=std::min(l1,p.lo[1]);l2=std::min(l2,p.lo[2]);
            h0=std::max(h0,p.hi[0]);h1=std::max(h1,p.hi[1]);h2=std::max(h2,p.hi[2]);
            float x=(p.lo[0]+p.hi[0])*.5f,y=(p.lo[1]+p.hi[1])*.5f,z=(p.lo[2]+p.hi[2])*.5f;
            c0=std::min(c0,x);c1=std::min(c1,y);c2=std::min(c2,z);d0=std::max(d0,x);d1=std::max(d1,y);d2=std::max(d2,z);}
        lo[0]=l0;lo[1]=l1;lo[2]=l2;hi[0]=h0;hi[1]=h1;hi[2]=h2;clo[0]=c0;clo[1]=c1;clo[2]=c2;chi[0]=d0;chi[1]=d1;chi[2]=d2;
    }
    int build(int b,int e,const float* blo,const float* bhi,const float* clo,const float* chi,int depth){
        int n=e-b;
        if(n<=2)return makeLeaf(b,n);
        float best=1e30f;int bestAxis=-1,bestBin=0;
        int stride=n>SMIN?n/SAMP:1;
        int la=(chi[1]-clo[1]>chi[0]-clo[0])?1:0;if(chi[2]-clo[2]>chi[la]-clo[la])la=2;
        for(int k=0;k<(depth<40?3:0);k++){
            if(n<=AXSMALL&&k!=la)continue;
            const int nb=n<=NBSMALL_N?8:NB;
            float ext=chi[k]-clo[k];if(!(ext>0.f))continue;
            int bc[NB];float bl[NB][3],bh[NB][3];
            for(int j=0;j<nb;j++){bc[j]=0;for(int q=0;q<3;q++){bl[j][q]=1e30f;bh[j][q]=-1e30f;}}
            float scale=nb/ext*(1-1e-6f),c0=clo[k];
            for(int i=b;i<e;i+=stride){const Prim& p=P[i];float c=(p.lo[k]+p.hi[k])*.5f;int j=std::min(nb-1,int((c-c0)*scale));
                bc[j]++;for(int q=0;q<3;q++){bl[j][q]=std::min(bl[j][q],p.lo[q]);bh[j][q]=std::max(bh[j][q],p.hi[q]);}}
            float ra[NB];int rn[NB];float alo[3]={1e30f,1e30f,1e30f},ahi[3]={-1e30f,-1e30f,-1e30f};int ac=0;
            for(int j=nb-1;j>0;j--){ac+=bc[j];for(int q=0;q<3;q++){alo[q]=std::min(alo[q],bl[j][q]);ahi[q]=std::max(ahi[q],bh[j][q]);}rn[j]=ac;ra[j]=ac?area3(alo,ahi):0;}
            for(int q=0;q<3;q++){alo[q]=1e30f;ahi[q]=-1e30f;}ac=0;
            for(int j=1;j<nb;j++){ac+=bc[j-1];for(int q=0;q<3;q++){alo[q]=std::min(alo[q],bl[j-1][q]);ahi[q]=std::max(ahi[q],bh[j-1][q]);}
                if(!ac||!rn[j])continue;float c=area3(alo,ahi)*ac+ra[j]*rn[j];if(c<best){best=c;bestAxis=k;bestBin=j;}}
        }
        float pa=area3(blo,bhi);
        float splitCost=CTRAV+(pa>0?best*stride/pa:float(n));
        if(n<=MAXLEAF&&(bestAxis<0||float(n)<=splitCost))return makeLeaf(b,n);
        int mid=-1;
        if(bestAxis>=0){
            int k=bestAxis;const int nb=n<=NBSMALL_N?8:NB;float scale=nb/(chi[k]-clo[k])*(1-1e-6f),c0=clo[k];
            int i=b,j=e-1;
            while(true){
                while(i<=j){float c=(P[i].lo[k]+P[i].hi[k])*.5f;if(std::min(nb-1,int((c-c0)*scale))<bestBin)i++;else break;}
                while(i<=j){float c=(P[j].lo[k]+P[j].hi[k])*.5f;if(std::min(nb-1,int((c-c0)*scale))>=bestBin)j--;else break;}
                if(i>=j)break;std::swap(P[i],P[j]);i++;j--;
            }
            mid=i;
        }
        if(mid<=b||mid>=e){
            if(n<=31)return makeLeaf(b,n);
            mid=b+n/2; // arbitrary split of an unsplittable cluster
        }
        int id=g_next.fetch_add(1);
        GNode& g=h_nodes[id];g.k.z=g.k.w=0;
        if(mid-b>spawnMin)pushTask(b,mid,depth+1,&g,0);
        else{float lo[3],hi[3],cl[3],ch[3];bounds(P,b,mid,lo,hi,cl,ch);int l=build(b,mid,lo,hi,cl,ch,depth+1);setChild(g,0,lo,hi,l);}
        {float lo[3],hi[3],cl[3],ch[3];bounds(P,mid,e,lo,hi,cl,ch);int r=build(mid,e,lo,hi,cl,ch,depth+1);setChild(g,1,lo,hi,r);}
        return id;
    }
    void pushTask(int b,int e,int depth,GNode* g,int side);
};
struct Task{int b,e,depth;GNode* g;int side;};
static std::mutex g_mx;static std::vector<Task> g_tasks;static std::atomic<int> g_pending;static Builder* g_B;
void Builder::pushTask(int b,int e,int depth,GNode* g,int side){
    g_pending.fetch_add(1);
    std::lock_guard<std::mutex> lk(g_mx);g_tasks.push_back(Task{b,e,depth,g,side});
}
static void workerLoop(){
    while(true){
        Task t;bool got=false;
        {std::lock_guard<std::mutex> lk(g_mx);if(!g_tasks.empty()){t=g_tasks.back();g_tasks.pop_back();got=true;}}
        if(got){
            float lo[3],hi[3],cl[3],ch[3];Builder::bounds(g_B->P,t.b,t.e,lo,hi,cl,ch);
            int r=g_B->build(t.b,t.e,lo,hi,cl,ch,t.depth);setChild(*t.g,t.side,lo,hi,r);
            g_pending.fetch_sub(1);continue;
        }
        if(g_pending.load()==0)break;
        std::this_thread::yield();
    }
}

__global__ void prepTris(const Triangle* raw,const int* order,int n,float4* tri,float4* col,float4* nrm){
    int i=blockIdx.x*blockDim.x+threadIdx.x;if(i>=n)return;
    const Triangle& t=raw[order[i]];
    V<float> a(t.v0),e1=V<float>(t.v1)-a,e2=V<float>(t.v2)-a;
    col[i]=make_float4(t.color[0],t.color[1],t.color[2],t.mirror);
    V<float> nu=e1.cross(e2).unit();nrm[i]=make_float4(nu.x,nu.y,nu.z,0.f);
    // Havel-Herout planes, precomputed in double
    V<double> A(t.v0),E1=V<double>(t.v1)-A,E2=V<double>(t.v2)-A,N=E1.cross(E2);double nn=N.dot(N);
    V<double> N1=E2.cross(N)*(1.0/nn),N2=N.cross(E1)*(1.0/nn);
    tri[3*i]=make_float4(float(N.x),float(N.y),float(N.z),float(N.dot(A)));
    tri[3*i+1]=make_float4(float(N1.x),float(N1.y),float(N1.z),float(-N1.dot(A)));
    tri[3*i+2]=make_float4(float(N2.x),float(N2.y),float(N2.z),float(-N2.dot(A)));
}

struct RayP { float ox,oy,oz,dx,dy,dz,ix,iy,iz,nx,ny,nz; };

__device__ __forceinline__ void mkray(RayP& R,const V<float>& o,const V<float>& d){
    R.ox=o.x;R.oy=o.y;R.oz=o.z;R.dx=d.x;R.dy=d.y;R.dz=d.z;
    float ax=fabsf(d.x)<1e-20f?copysignf(1e-20f,d.x):d.x;
    float ay=fabsf(d.y)<1e-20f?copysignf(1e-20f,d.y):d.y;
    float az=fabsf(d.z)<1e-20f?copysignf(1e-20f,d.z):d.z;
    R.ix=1.f/ax;R.iy=1.f/ay;R.iz=1.f/az;R.nx=-o.x*R.ix;R.ny=-o.y*R.iy;R.nz=-o.z*R.iz;
}

template<bool ANY>
__device__ __forceinline__ int traverse(const GNode* __restrict__ nodes,const float4* __restrict__ tri,const RayP& R,float& tbest){
    int stack[64];int sp=0;int ref=0;int hitId=-1;
    const float tmin=0.0002f;
    while(true){
        if(ref>=0){
            const float4* np=reinterpret_cast<const float4*>(nodes+ref);
            float4 a=__ldg(np),b=__ldg(np+1),c=__ldg(np+2);int4 k=__ldg(reinterpret_cast<const int4*>(np+3));
            float x0=fmaf(a.x,R.ix,R.nx),x1=fmaf(a.w,R.ix,R.nx);
            float y0=fmaf(a.y,R.iy,R.ny),y1=fmaf(b.x,R.iy,R.ny);
            float z0=fmaf(a.z,R.iz,R.nz),z1=fmaf(b.y,R.iz,R.nz);
            float ln=fmaxf(fmaxf(fminf(x0,x1),fminf(y0,y1)),fmaxf(fminf(z0,z1),tmin));
            float lf=fminf(fminf(fmaxf(x0,x1),fmaxf(y0,y1)),fminf(fmaxf(z0,z1),tbest));
            float X0=fmaf(b.z,R.ix,R.nx),X1=fmaf(c.y,R.ix,R.nx);
            float Y0=fmaf(b.w,R.iy,R.ny),Y1=fmaf(c.z,R.iy,R.ny);
            float Z0=fmaf(c.x,R.iz,R.nz),Z1=fmaf(c.w,R.iz,R.nz);
            float rn=fmaxf(fmaxf(fminf(X0,X1),fminf(Y0,Y1)),fmaxf(fminf(Z0,Z1),tmin));
            float rf=fminf(fminf(fmaxf(X0,X1),fmaxf(Y0,Y1)),fminf(fmaxf(Z0,Z1),tbest));
            bool hl=ln<=lf,hr=rn<=rf;
            if(hl&&hr){
                int first=k.x,second=k.y;if(rn<ln){first=k.y;second=k.x;}
                stack[sp++]=second;ref=first;
            }else if(hl)ref=k.x;
            else if(hr)ref=k.y;
            else{if(!sp)break;ref=stack[--sp];}
            continue;
        }
        int code=~ref;int start=code>>5,cnt=code&31;
        for(int i=start;i<start+cnt;i++){
            float4 P0=__ldg(tri+3*i);
            float det=P0.x*R.dx+P0.y*R.dy+P0.z*R.dz;
            float tp=P0.w-(P0.x*R.ox+P0.y*R.oy+P0.z*R.oz);
            float adet=fabsf(det);
            if(adet<1e-10f)continue;
            float tpp=det<0.f?-tp:tp;
            if(tpp<=0.0002f*adet||tpp>=tbest*adet)continue;
            float4 P1=__ldg(tri+3*i+1),P2=__ldg(tri+3*i+2);
            float qx=R.ox*det+R.dx*tp,qy=R.oy*det+R.dy*tp,qz=R.oz*det+R.dz*tp;
            float u=P1.x*qx+P1.y*qy+P1.z*qz+det*P1.w;u=det<0.f?-u:u;
            if(u<0.f||u>adet)continue;
            float v=P2.x*qx+P2.y*qy+P2.z*qz+det*P2.w;v=det<0.f?-v:v;
            if(v<0.f||u+v>adet)continue;
            float d=tpp/adet;
            if(d<=0.0002f||d>=tbest)continue;
            tbest=d;hitId=i;
            if(ANY)return i;
        }
        if(!sp)break;ref=stack[--sp];
    }
    return hitId;
}

#ifndef MINB
#define MINB 12
#endif
#ifndef TB
#define TB 128
#endif
__global__ void __launch_bounds__(TB,MINB) trace(Scene s,const GNode* __restrict__ nodes,const float4* __restrict__ tri,const float4* __restrict__ col,const float4* __restrict__ nrm,float* out,long long off,long long end){
    long long i=off+(long long)blockIdx.x*blockDim.x+threadIdx.x;bool valid=i<end;if(!valid)i=end-1;
    int pixel=int(i/s.spp),sid=int(i%s.spp);V<float> result;
    if(valid){
    Ray<float> r=camera<float>(s,pixel,sid);V<float> through(1.f,1.f,1.f);
    const uint32_t kbase=s.seed+uint32_t(pixel)*0x9e3779b9u+uint32_t(sid)*0x85ebca6bu;
    for(int depth=0;depth<s.max_depth;depth++){
        RayP R;mkray(R,r.o,r.d);float t=1e20f;
        int id=traverse<false>(nodes,tri,R,t);
        if(id<0){result=result+through*sky(r.d);break;}
        float4 nq=__ldg(nrm+id);
        V<float> n(nq.x,nq.y,nq.z);
        if(n.dot(r.d)>0)n=n*-1.f;
        V<float> p=r.o+r.d*t+n*.001f;
        V<float> nd=(r.d-n*(2.f*r.d.dot(n))).unit();
        float direct=0.f;
        {
            V<float> l=V<float>(s.light).unit();
            float cosine=n.dot(l);
            if(cosine>0){RayP S;mkray(S,p,l);float ts=1e20f;if(traverse<true>(nodes,tri,S,ts)<0)direct=cosine;}
        }
        int open=0;
        for(int a=0;a<s.ao;a++){
            V<float> axis=fabsf(n.z)<.8f?V<float>(0,0,1):V<float>(0,1,0);
            V<float> tx=axis.cross(n).unit(),ty=n.cross(tx);
            uint32_t key=kbase+uint32_t(depth)*0xc2b2ae35u+uint32_t(a)*0x27d4eb2du;
            float x=2.f*sample<float>(key^0x68bc21ebu)-1.f,y=2.f*sample<float>(key^0x02e5be93u)-1.f;
            float z=.25f+.75f*sample<float>(key^0x967a889bu);
            V<float> dir=(tx*x+ty*y+n*z).unit();
            RayP A;mkray(A,p,dir);float ta=s.ao_radius;
            open+=traverse<true>(nodes,tri,A,ta)<0;
        }
        float ambient=s.ao?float(open)/float(s.ao):1.f;
        float value=.08f+.20f*ambient+.72f*direct;
        float4 cm=__ldg(col+id);
        result=result+through*V<float>(cm.x,cm.y,cm.z)*(value*(1.f-cm.w));
        through=through*cm.w;
        if(cm.w==0)break;
        r={p,nd};
    }
    }    // segmented warp reduction over consecutive samples of the same pixel
    int key=valid?pixel:-1;int lane=threadIdx.x&31;
    float rx=result.x,ry=result.y,rz=result.z;
#pragma unroll
    for(int o=1;o<32;o<<=1){
        float ax=__shfl_up_sync(0xffffffffu,rx,o),ay=__shfl_up_sync(0xffffffffu,ry,o),az=__shfl_up_sync(0xffffffffu,rz,o);
        int ok=__shfl_up_sync(0xffffffffu,key,o);
        if(lane>=o&&ok==key){rx+=ax;ry+=ay;rz+=az;}
    }
    int nk=__shfl_down_sync(0xffffffffu,key,1);
    if(key>=0&&(lane==31||nk!=key)){
        float inv=1.f/float(s.spp);
        atomicAdd(out+3*size_t(key),rx*inv);atomicAdd(out+3*size_t(key)+1,ry*inv);atomicAdd(out+3*size_t(key)+2,rz*inv);
    }
}
__global__ void average(int spp,int p0,int p1,const float* buf,float* out){
    int p=p0+blockIdx.x*blockDim.x+threadIdx.x;if(p>=p1)return;
    size_t b=size_t(p-p0)*spp;
    for(int k=0;k<3;k++){float sum=0;for(int j=0;j<spp;j++)sum+=buf[3*(b+j)+k];out[3*size_t(p)+k]=sum/spp;}
}

void init(int mt0,int mp,int ms){
    int mt=mt0+mt0/2+4096;g_cap=mt;
    ck(cudaMalloc(&d_raw,size_t(mt0)*sizeof(Triangle)));
    ck(cudaMalloc(&d_order,size_t(mt)*sizeof(int)));
    ck(cudaMalloc(&d_tri,size_t(mt)*3*sizeof(float4)));
    ck(cudaMalloc(&d_col,size_t(mt)*sizeof(float4)));ck(cudaMalloc(&d_nrm,size_t(mt)*sizeof(float4)));
    ck(cudaMalloc(&d_nodes,(size_t(mt)+64)*sizeof(GNode)));
    ck(cudaMallocHost(&h_nodes,(size_t(mt)+64)*sizeof(GNode)));
    ck(cudaMallocHost(&h_order,size_t(mt)*sizeof(int)));ck(cudaMallocHost(&h_raw,size_t(mt0)*sizeof(Triangle)));memset(h_raw,0,size_t(mt0)*sizeof(Triangle));
    ck(cudaMallocHost(&h_prims,size_t(mt)*sizeof(Prim)));
    memset(h_prims,0,size_t(mt)*sizeof(Prim));memset(h_nodes,0,(size_t(mt)+64)*sizeof(GNode));memset(h_order,0,size_t(mt)*sizeof(int));
    (void)mp;(void)ms;
}

#define TNOW() 0
#define TP(name,t0)

#ifndef SPLITT
#define SPLITT 4.0f
#endif
static std::vector<Prim> g_extra[12];
static int clipPoly(const float (*in)[3],int n,float (*out)[3],int axis,float val,bool keepLess){
    int m=0;
    for(int i=0;i<n;i++){
        const float* a=in[i];const float* b=in[(i+1)%n];
        float da=keepLess?val-a[axis]:a[axis]-val,db=keepLess?val-b[axis]:b[axis]-val;
        if(da>=0){out[m][0]=a[0];out[m][1]=a[1];out[m][2]=a[2];m++;}
        if((da>=0)!=(db>=0)){float t=da/(da-db);for(int k=0;k<3;k++)out[m][k]=a[k]+(b[k]-a[k])*t;out[m][axis]=val;m++;}
    }
    return m;
}
static void splitRef(const float (*poly)[3],int n,int id,const float* tlo,const float* thi,std::vector<Prim>& refs,int& budget){
    float lo[3]={1e30f,1e30f,1e30f},hi[3]={-1e30f,-1e30f,-1e30f};
    for(int i=0;i<n;i++)for(int k=0;k<3;k++){lo[k]=std::min(lo[k],poly[i][k]);hi[k]=std::max(hi[k],poly[i][k]);}
    for(int k=0;k<3;k++){lo[k]=std::max(tlo[k],lo[k]-1e-4f);hi[k]=std::min(thi[k],hi[k]+1e-4f);}
    int ax=0;for(int k=1;k<3;k++)if(hi[k]-lo[k]>hi[ax]-lo[ax])ax=k;
    if(hi[ax]-lo[ax]<=SPLITT||budget<=0||n<3){Prim p;for(int k=0;k<3;k++){p.lo[k]=lo[k];p.hi[k]=hi[k];}p.id=id;p.pad=0;refs.push_back(p);return;}
    budget--;
    float mid=(lo[ax]+hi[ax])*.5f;float a[12][3],b[12][3];
    int na=clipPoly(poly,n,a,ax,mid,true),nb=clipPoly(poly,n,b,ax,mid,false);
    if(na>=3)splitRef(a,na,id,tlo,thi,refs,budget);
    if(nb>=3)splitRef(b,nb,id,tlo,thi,refs,budget);
}
static void prepRange(const Triangle* T,int b,int e,float* out,int tid,int budget){
    float l0=1e30f,l1=1e30f,l2=1e30f,h0=-1e30f,h1=-1e30f,h2=-1e30f,c0=1e30f,c1=1e30f,c2=1e30f,d0=-1e30f,d1=-1e30f,d2=-1e30f;
    memcpy(h_raw+b,T+b,size_t(e-b)*sizeof(Triangle));
    std::vector<Prim>& ex=g_extra[tid];ex.clear();std::vector<Prim> refs;
    for(int i=b;i<e;i++){const Triangle& t=h_raw[i];Prim& p=h_prims[i];
        for(int k=0;k<3;k++){float a=t.v0[k],bb=t.v1[k],c=t.v2[k];p.lo[k]=std::min(a,std::min(bb,c));p.hi[k]=std::max(a,std::max(bb,c));}
        p.id=i;
        l0=std::min(l0,p.lo[0]);l1=std::min(l1,p.lo[1]);l2=std::min(l2,p.lo[2]);h0=std::max(h0,p.hi[0]);h1=std::max(h1,p.hi[1]);h2=std::max(h2,p.hi[2]);
        float mx=std::max(p.hi[0]-p.lo[0],std::max(p.hi[1]-p.lo[1],p.hi[2]-p.lo[2]));
        if(mx>SPLITT&&budget>0){
            float poly[3][3];for(int k=0;k<3;k++){poly[0][k]=t.v0[k];poly[1][k]=t.v1[k];poly[2][k]=t.v2[k];}
            refs.clear();float tlo[3]={p.lo[0],p.lo[1],p.lo[2]},thi[3]={p.hi[0],p.hi[1],p.hi[2]};
            splitRef(poly,3,i,tlo,thi,refs,budget);
            if(!refs.empty()){p=refs[0];for(size_t r=1;r<refs.size();r++)ex.push_back(refs[r]);}
            for(const Prim& q:refs){float x=(q.lo[0]+q.hi[0])*.5f,y=(q.lo[1]+q.hi[1])*.5f,z=(q.lo[2]+q.hi[2])*.5f;
                c0=std::min(c0,x);c1=std::min(c1,y);c2=std::min(c2,z);d0=std::max(d0,x);d1=std::max(d1,y);d2=std::max(d2,z);}
            continue;
        }
        float x=(p.lo[0]+p.hi[0])*.5f,y=(p.lo[1]+p.hi[1])*.5f,z=(p.lo[2]+p.hi[2])*.5f;
        c0=std::min(c0,x);c1=std::min(c1,y);c2=std::min(c2,z);d0=std::max(d0,x);d1=std::max(d1,y);d2=std::max(d2,z);}
    out[0]=l0;out[1]=l1;out[2]=l2;out[3]=h0;out[4]=h1;out[5]=h2;out[6]=c0;out[7]=c1;out[8]=c2;out[9]=d0;out[10]=d1;out[11]=d2;
}
static void workerRange(int t0,int t1,const Triangle* T,int N,int nt,int budget,float* part,std::atomic<int>* prepDone){
    std::thread kids[8];int nk=0;
    while(t1-t0>1){int m=(t0+t1)/2;kids[nk++]=std::thread(workerRange,m,t1,T,N,nt,budget,part,prepDone);t1=m;}
    int b=int((long long)N*t0/nt),e=int((long long)N*(t0+1)/nt);
    prepRange(T,b,e,part+12*t0,t0,budget);prepDone->fetch_add(1);
    workerLoop();
    for(int i=0;i<nk;i++)kids[i].join();
}

void render(const Scene& s,float* out){
    auto t0=TNOW();(void)t0;
    int N=s.triangle_count;
    // primitive bounds in parallel while the raw triangles upload
    const int TH=12;float part[TH][12];int nt=N<20000?1:TH;
    int budget=(g_cap-N)/nt;
    std::atomic<int> prepDone(0);
    g_pending.store(1);g_tasks.clear();g_next.store(0);
    std::thread tree;
    if(nt>1)tree=std::thread(workerRange,1,nt,s.triangles,N,nt,budget,&part[0][0],&prepDone);
    prepRange(s.triangles,0,int((long long)N/nt),part[0],0,budget);
    while(prepDone.load()<nt-1)std::this_thread::yield();
    ck(cudaMemcpyAsync(d_raw,h_raw,size_t(N)*sizeof(Triangle),cudaMemcpyHostToDevice));
    float blo[3],bhi[3],clo[3],chi[3];
    for(int k=0;k<3;k++){blo[k]=clo[k]=1e30f;bhi[k]=chi[k]=-1e30f;}
    for(int t=0;t<nt;t++)for(int k=0;k<3;k++){blo[k]=std::min(blo[k],part[t][k]);bhi[k]=std::max(bhi[k],part[t][3+k]);clo[k]=std::min(clo[k],part[t][6+k]);chi[k]=std::max(chi[k],part[t][9+k]);}
    int M=N;for(int t=0;t<nt;t++){if(!g_extra[t].empty())memcpy(h_prims+M,g_extra[t].data(),g_extra[t].size()*sizeof(Prim));M+=int(g_extra[t].size());}
    TP("prep",t0);
    Builder B{h_prims,M,std::max(SPAWNMIN,M/SPAWNDIV)};g_B=&B;
    int root=B.build(0,M,blo,bhi,clo,chi,0);
    g_pending.fetch_sub(1);workerLoop();
    if(tree.joinable())tree.join();
    if(root<0){ // root is a leaf: wrap into a node with an empty sibling
        int id=g_next.fetch_add(1);GNode g;float elo[3]={1e30f,1e30f,1e30f},ehi[3]={1e30f,1e30f,1e30f};
        setChild(g,0,blo,bhi,root);setChild(g,1,elo,ehi,~0);g.k.z=g.k.w=0;h_nodes[id]=g;
    }
    int nn=g_next.load();    TP("build",t0);
    ck(cudaMemcpyAsync(d_order,h_order,size_t(M)*sizeof(int),cudaMemcpyHostToDevice));
    ck(cudaMemcpyAsync(d_nodes,h_nodes,size_t(nn)*sizeof(GNode),cudaMemcpyHostToDevice));
    prepTris<<<(M+255)/256,256>>>(d_raw,d_order,M,d_tri,d_col,d_nrm);
    Scene d=s;d.triangles=nullptr;
    long long P=(long long)s.width*s.height;
    ck(cudaMemsetAsync(out,0,size_t(P)*3*sizeof(float)));
    {
        long long total=P*s.spp;long long LAUNCH=(long long)(1.5e9/(double(s.max_depth)*(2.0+s.ao)));LAUNCH=std::max(1LL<<16,std::min(1LL<<27,LAUNCH));LAUNCH&=~127LL;
        for(long long off=0;off<total;off+=LAUNCH){long long e=std::min(total,off+LAUNCH);
            trace<<<unsigned((e-off+TB-1)/TB),TB>>>(d,d_nodes,d_tri,d_col,d_nrm,out,off,e);}
    }
    ck(cudaGetLastError());
    TP("submitted",t0);

}

