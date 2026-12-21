// Optimized compact BVH renderer candidate
#define PAR_DEPTH 12
#include "render_math.cuh"
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <algorithm>
#include <atomic>
#include <thread>
#include <deque>
#include <mutex>
#include <condition_variable>
#define BINS 8
#define CT 0.5f
#define LEAF 4
struct Node {float lo[3],hi[3];int left,right,start,count;};
struct SahBuilder {
    const Triangle* T;int N;
    std::vector<float> lo,hi,cen;
    std::vector<int> order;std::vector<Node> nodes;
    explicit SahBuilder(const Scene& s):T(s.triangles),N(s.triangle_count){
        lo.resize(3*size_t(N));hi.resize(3*size_t(N));cen.resize(3*size_t(N));order.resize(N);
        for(int i=0;i<N;i++){const Triangle& t=T[i];
            for(int k=0;k<3;k++){float a=t.v0[k],b=t.v1[k],c=t.v2[k];
                lo[3*i+k]=std::min(a,std::min(b,c));hi[3*i+k]=std::max(a,std::max(b,c));cen[3*i+k]=(lo[3*i+k]+hi[3*i+k])*.5f;}
            order[i]=i;}
        nodes.resize(2*size_t(N)+1);next=0;build(0,N,0);nodes.resize(next.load());
    }
    std::atomic<int> next;
    static float area(const float* a,const float* b){float x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];return x*y+y*z+z*x;}
    int build(int b,int e,int depth){
        Node n{};float clo[3],chi[3];
        for(int k=0;k<3;k++){n.lo[k]=clo[k]=1e30f;n.hi[k]=chi[k]=-1e30f;}
        for(int i=b;i<e;i++){int t=order[i];for(int k=0;k<3;k++){
            n.lo[k]=std::min(n.lo[k],lo[3*t+k]);n.hi[k]=std::max(n.hi[k],hi[3*t+k]);
            clo[k]=std::min(clo[k],cen[3*t+k]);chi[k]=std::max(chi[k],cen[3*t+k]);}}
        n.start=b;n.count=e-b;n.left=n.right=-1;
        int id=next++;nodes[id]=n;
        int cnt=e-b;if(cnt<=2||depth>=60)return id;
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
        float parentArea=area(n.lo,n.hi);
        float splitCost=CT+(parentArea>0?best/parentArea:float(cnt));
        if(cnt<=LEAF&&float(cnt)<=splitCost)return id;
        int mid=-1;
        if(bestAxis>=0){
            int k=bestAxis;float ext=chi[k]-clo[k],scale=BINS/ext*(1-1e-6f),c0=clo[k];
            mid=int(std::partition(order.begin()+b,order.begin()+e,[&](int t){return std::min(BINS-1,int((cen[3*t+k]-c0)*scale))<bestBin;})-order.begin());
        }
        if(mid<=b||mid>=e){
            if(cnt<=15)return id;
            int axis=0;for(int k=1;k<3;k++)if(chi[k]-clo[k]>chi[axis]-clo[axis])axis=k;
            mid=(b+e)/2;std::nth_element(order.begin()+b,order.begin()+mid,order.begin()+e,[&](int x,int y){return cen[3*x+axis]<cen[3*y+axis];});
        }
        int l,r;
        if(depth<PAR_DEPTH&&cnt>4096){std::thread th([&]{l=build(b,mid,depth+1);});r=build(mid,e,depth+1);th.join();}
        else{l=build(b,mid,depth+1);r=build(mid,e,depth+1);}
        nodes[id].left=l;nodes[id].right=r;nodes[id].count=0;return id;
    }
};

struct ParallelSahBuilder {
    const Triangle* T;int N;std::vector<float> lo,hi,cen;std::vector<int> order;std::vector<Node> nodes;std::atomic<int> next;
    struct Task{int b,e,depth,id;};std::deque<Task> tasks;std::mutex mu;std::condition_variable cv;int active=0;bool done=false;
    explicit ParallelSahBuilder(const Scene& s):T(s.triangles),N(s.triangle_count){
        lo.resize(3*size_t(N));hi.resize(3*size_t(N));cen.resize(3*size_t(N));order.resize(N);
        for(int i=0;i<N;i++){const Triangle& t=T[i];for(int k=0;k<3;k++){float a=t.v0[k],b=t.v1[k],c=t.v2[k];lo[3*i+k]=std::min(a,std::min(b,c));hi[3*i+k]=std::max(a,std::max(b,c));cen[3*i+k]=(lo[3*i+k]+hi[3*i+k])*.5f;}order[i]=i;}
        nodes.resize(2*size_t(N)+1);next=0;tasks.push_back(Task{0,N,0,0});next=1;
        std::thread workers[11];for(int i=0;i<11;i++)workers[i]=std::thread([&]{worker();});worker();for(int i=0;i<11;i++)workers[i].join();nodes.resize(next.load());
    }
    static float area(const float* a,const float* b){float x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];return x*y+y*z+z*x;}
    void worker(){
        for(;;){Task t;{std::unique_lock<std::mutex> lock(mu);cv.wait(lock,[&]{return done||!tasks.empty();});if(tasks.empty())break;t=tasks.front();tasks.pop_front();active++;}process(t);{std::lock_guard<std::mutex> lock(mu);if(--active==0&&tasks.empty()){done=true;cv.notify_all();}}}
    }
    void push(Task t){{std::lock_guard<std::mutex> lock(mu);tasks.push_back(t);}cv.notify_one();}
    void process(Task task,bool sequential=false){
        int b=task.b,e=task.e,depth=task.depth,id=task.id;Node n{};float clo[3],chi[3];
        for(int k=0;k<3;k++){n.lo[k]=clo[k]=1e30f;n.hi[k]=chi[k]=-1e30f;}
        for(int i=b;i<e;i++){int t=order[i];for(int k=0;k<3;k++){n.lo[k]=std::min(n.lo[k],lo[3*t+k]);n.hi[k]=std::max(n.hi[k],hi[3*t+k]);clo[k]=std::min(clo[k],cen[3*t+k]);chi[k]=std::max(chi[k],cen[3*t+k]);}}
        n.start=b;n.count=e-b;n.left=n.right=-1;nodes[id]=n;int cnt=e-b;if(cnt<=2||depth>=60)return;
        float best=1e30f;int bestAxis=-1,bestBin=0;
        for(int k=0;k<3;k++){
            float ext=chi[k]-clo[k];if(ext<1e-9f)continue;int bc[BINS]={};float blo[BINS][3],bhi[BINS][3];
            for(int j=0;j<BINS;j++)for(int q=0;q<3;q++){blo[j][q]=1e30f;bhi[j][q]=-1e30f;}float scale=BINS/ext*(1-1e-6f);
            for(int i=b;i<e;i++){int t=order[i];int j=std::min(BINS-1,int((cen[3*t+k]-clo[k])*scale));bc[j]++;for(int q=0;q<3;q++){blo[j][q]=std::min(blo[j][q],lo[3*t+q]);bhi[j][q]=std::max(bhi[j][q],hi[3*t+q]);}}
            float rarea[BINS];int rcnt[BINS];float alo[3]={1e30f,1e30f,1e30f},ahi[3]={-1e30f,-1e30f,-1e30f};int ac=0;
            for(int j=BINS-1;j>0;j--){ac+=bc[j];for(int q=0;q<3;q++){alo[q]=std::min(alo[q],blo[j][q]);ahi[q]=std::max(ahi[q],bhi[j][q]);}rcnt[j]=ac;rarea[j]=ac?area(alo,ahi):0;}
            for(int q=0;q<3;q++){alo[q]=1e30f;ahi[q]=-1e30f;}ac=0;
            for(int j=1;j<BINS;j++){ac+=bc[j-1];for(int q=0;q<3;q++){alo[q]=std::min(alo[q],blo[j-1][q]);ahi[q]=std::max(ahi[q],bhi[j-1][q]);}if(!ac||!rcnt[j])continue;float c=area(alo,ahi)*ac+rarea[j]*rcnt[j];if(c<best){best=c;bestAxis=k;bestBin=j;}}
        }
        float parentArea=area(n.lo,n.hi);float splitCost=CT+(parentArea>0?best/parentArea:float(cnt));if(cnt<=LEAF&&float(cnt)<=splitCost)return;
        int mid=-1;if(bestAxis>=0){int k=bestAxis;float ext=chi[k]-clo[k],scale=BINS/ext*(1-1e-6f),c0=clo[k];mid=int(std::partition(order.begin()+b,order.begin()+e,[&](int t){return std::min(BINS-1,int((cen[3*t+k]-c0)*scale))<bestBin;})-order.begin());}
        if(mid<=b||mid>=e){if(cnt<=15)return;int axis=0;for(int k=1;k<3;k++)if(chi[k]-clo[k]>chi[axis]-clo[axis])axis=k;mid=(b+e)/2;std::nth_element(order.begin()+b,order.begin()+mid,order.begin()+e,[&](int x,int y){return cen[3*x+axis]<cen[3*y+axis];});}
        int l=next++,r=next++;nodes[id].left=l;nodes[id].right=r;nodes[id].count=0;Task tl{b,mid,depth+1,l},tr{mid,e,depth+1,r};if(sequential||cnt<=2048){process(tl,true);process(tr,true);}else{push(tl);push(tr);}
    }
};

struct F3 { float x,y,z; __host__ __device__ F3(float a=0,float b=0,float c=0):x(a),y(b),z(c){} };
__host__ __device__ inline F3 mk3(float x,float y,float z){return F3(x,y,z);}
__host__ __device__ inline F3 operator+(F3 a,F3 b){return mk3(a.x+b.x,a.y+b.y,a.z+b.z);}
__host__ __device__ inline F3 operator-(F3 a,F3 b){return mk3(a.x-b.x,a.y-b.y,a.z-b.z);}
__host__ __device__ inline F3 operator*(F3 a,float s){return mk3(a.x*s,a.y*s,a.z*s);}
__host__ __device__ inline F3 operator*(float s,F3 a){return a*s;}
__host__ __device__ inline F3 operator*(F3 a,F3 b){return mk3(a.x*b.x,a.y*b.y,a.z*b.z);}
__host__ __device__ inline F3 cross(F3 a,F3 b){return mk3(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);}
__host__ __device__ inline float dot(F3 a,F3 b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static float4* samples;
static size_t sampleCap;

struct GTri { float4 v0m; float4 e1; float4 e2; float4 color; };
struct GNode { float4 lo; float4 hi; }; // internal: lo.w=left, hi.w=right; leaf: lo.w=-count, hi.w=start
static GTri* dt;
static GNode* dn;
static Triangle* rawT;
static int* dorder;

static void ck(cudaError_t e){if(e!=cudaSuccess){fprintf(stderr,"candidate: %s\n",cudaGetErrorString(e));exit(2);}}

__global__ void prep_kernel(const Triangle* src,const int* order,GTri* dst,int n){
    int i=blockIdx.x*blockDim.x+threadIdx.x;if(i>=n)return;const Triangle& a=src[order[i]];GTri& b=dst[i];
    F3 e1=mk3(a.v1[0]-a.v0[0],a.v1[1]-a.v0[1],a.v1[2]-a.v0[2]);
    F3 e2=mk3(a.v2[0]-a.v0[0],a.v2[1]-a.v0[1],a.v2[2]-a.v0[2]);
    F3 nn=cross(e1,e2);
    b.v0m=make_float4(a.v0[0],a.v0[1],a.v0[2],a.mirror);
    b.e1=make_float4(e1.x,e1.y,e1.z,nn.x);
    b.e2=make_float4(e2.x,e2.y,e2.z,nn.y);
    b.color=make_float4(a.color[0],a.color[1],a.color[2],nn.z);
}

__device__ __forceinline__ bool tri_hit(const GTri& t,const F3& o,const F3& d,float limit,float& dist){
    float det=-(t.e1.w*d.x+t.e2.w*d.y+t.color.w*d.z);
    if(fabsf(det)<1e-10f)return false;
    float inv=__fdividef(1.0f,det);
    F3 s=o-mk3(t.v0m.x,t.v0m.y,t.v0m.z);
    F3 p=cross(d,mk3(t.e2.x,t.e2.y,t.e2.z));
    float u=(s.x*p.x+s.y*p.y+s.z*p.z)*inv;
    if(u<0.0f||u>1.0f)return false;
    float z=(s.x*t.e1.w+s.y*t.e2.w+s.z*t.color.w)*inv;
    if(z<=0.0002f||z>=limit)return false;
    F3 e1=mk3(t.e1.x,t.e1.y,t.e1.z);F3 q=cross(e1,d);
    float v=(s.x*q.x+s.y*q.y+s.z*q.z)*inv;
    if(v<0.0f||u+v>1.0f)return false;
    dist=z;return true;
}

struct RayF {F3 o,d,inv;};
__device__ __forceinline__ F3 invdir(F3 d){return mk3(fabsf(d.x)<1e-30f?1e30f:1.0f/d.x,fabsf(d.y)<1e-30f?1e30f:1.0f/d.y,fabsf(d.z)<1e-30f?1e30f:1.0f/d.z);}
__device__ __forceinline__ bool box_hit(const GNode& n,const RayF& r,float limit,float& near){
    F3 a=mk3((n.lo.x-1e-5f-r.o.x)*r.inv.x,(n.lo.y-1e-5f-r.o.y)*r.inv.y,(n.lo.z-1e-5f-r.o.z)*r.inv.z);
    F3 b=mk3((n.hi.x+1e-5f-r.o.x)*r.inv.x,(n.hi.y+1e-5f-r.o.y)*r.inv.y,(n.hi.z+1e-5f-r.o.z)*r.inv.z);
    float t0=fminf(a.x,b.x),t1=fmaxf(a.x,b.x);
    float t2=fminf(a.y,b.y),t3=fmaxf(a.y,b.y);
    float t4=fminf(a.z,b.z),t5=fmaxf(a.z,b.z);
    float lo=fmaxf(fmaxf(t0,t2),fmaxf(t4,0.0002f));
    float hi=fminf(fminf(t1,t3),fminf(t5,limit));
    if(lo>hi)return false;near=lo;return true;
}

struct Query {
    const GTri* tris;const GNode* nodes;
    __device__ __forceinline__ Hit<float> closest(RayF r,float limit)const{
        struct SE{int node;float near;};Hit<float> hit{limit,-1};SE stack[64];int sp=0,node=0;float rn;
        if(!box_hit(nodes[0],r,hit.t,rn))return hit;
        for(;;){
            const GNode& n=nodes[node];
            if(n.lo.w<0.0f){
                int cnt=-(int)n.lo.w;int start=(int)n.hi.w;
                for(int i=0;i<cnt;i++){const GTri& t=tris[start+i];float d;
                    if(tri_hit(t,r.o,r.d,hit.t,d))hit={d,start+i};}
            }else{
                int l=(int)n.lo.w,rr=(int)n.hi.w;float nl,nr;
                bool hl=box_hit(nodes[l],r,hit.t,nl),hr=box_hit(nodes[rr],r,hit.t,nr);
                if(hl&&hr){if(nl<nr){stack[sp++]={rr,nr};node=l;}else{stack[sp++]={l,nl};node=rr;}continue;}
                if(hl){node=l;continue;}if(hr){node=rr;continue;}
            }
            if(sp==0)break;SE e=stack[--sp];if(e.near>hit.t)continue;node=e.node;
        }
        return hit;
    }
    __device__ __forceinline__ bool blocked(RayF r,float limit)const{
        int stack[64],sp=0,node=0;float rn;if(!box_hit(nodes[0],r,limit,rn))return false;
        for(;;){
            const GNode& n=nodes[node];
            if(n.lo.w<0.0f){
                int cnt=-(int)n.lo.w;int start=(int)n.hi.w;
                for(int i=0;i<cnt;i++){const GTri& t=tris[start+i];float d;if(tri_hit(t,r.o,r.d,limit,d))return true;}
            }else{
                int l=(int)n.lo.w,rr=(int)n.hi.w;float nl,nr;
                bool hl=box_hit(nodes[l],r,limit,nl),hr=box_hit(nodes[rr],r,limit,nr);
                if(hl&&hr){if(nl<nr){stack[sp++]=rr;node=l;}else{stack[sp++]=l;node=rr;}continue;}
                if(hl){node=l;continue;}if(hr){node=rr;continue;}
            }
            if(sp==0)break;node=stack[--sp];
        }
        return false;
    }
};

__device__ __forceinline__ uint32_t mix32d(uint32_t x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;return x^(x>>16);}
__device__ __forceinline__ float sampled(uint32_t x){return float(mix32d(x)>>8)*(1.0f/16777216.0f);}
__device__ __forceinline__ F3 skyD(F3 d){float a=.5f*(d.y+1.0f);return mk3(.95f,.93f,.95f)*(1.0f-a)+mk3(.40f,.55f,.85f)*a;}
__device__ __forceinline__ RayF cameraD(const Scene& s,int pixel,int sid,F3& outd){
    uint32_t key=s.seed+uint32_t(pixel)*0x9e3779b9u+uint32_t(sid)*0x85ebca6bu;
    float x=(float(pixel%s.width)+sampled(key))/float(s.width)*2.0f-1.0f;
    float y=1.0f-(float(pixel/s.width)+sampled(key^0xa511e9b3u))/float(s.height)*2.0f;
    F3 w=mk3(s.w[0],s.w[1],s.w[2]),u=mk3(s.u[0],s.u[1],s.u[2]),v=mk3(s.v[0],s.v[1],s.v[2]);
    F3 d=w+u*x+v*y;d=d*(1.0f/sqrtf(d.x*d.x+d.y*d.y+d.z*d.z));outd=d;
    return {mk3(s.eye[0],s.eye[1],s.eye[2]),d,invdir(d)};
}
__device__ __forceinline__ F3 radianceD(const Scene& s,int pixel,int sid,const Query& q){
    RayF r;F3 rd;r=cameraD(s,pixel,sid,rd);
    F3 result=mk3(0,0,0),through=mk3(1,1,1);
    F3 light=mk3(s.light[0],s.light[1],s.light[2]);light=light*(1.0f/sqrtf(light.x*light.x+light.y*light.y+light.z*light.z));
    for(int depth=0;depth<s.max_depth;depth++){
        Hit<float> hit=q.closest(r,1e20f);
        if(hit.id<0){result=result+through*skyD(r.d);break;}
        const GTri& t=q.tris[hit.id];
        F3 n=mk3(t.e1.w,t.e2.w,t.color.w);n=n*(1.0f/sqrtf(n.x*n.x+n.y*n.y+n.z*n.z));
        if(n.x*r.d.x+n.y*r.d.y+n.z*r.d.z>0.0f)n=n*(-1.0f);
        F3 p=r.o+r.d*hit.t+n*0.001f;
        float cosine=fmaxf(n.x*light.x+n.y*light.y+n.z*light.z,0.0f);
        RayF lr{p,light,invdir(light)};
        bool visible=cosine>0.0f&&!q.blocked(lr,1e20f);
        int open=0;F3 axis=fabsf(n.z)<.8f?mk3(0,0,1):mk3(0,1,0);
        F3 tx=cross(axis,n);tx=tx*(1.0f/sqrtf(tx.x*tx.x+tx.y*tx.y+tx.z*tx.z));F3 ty=cross(n,tx);
        for(int a=0;a<s.ao;a++){
            uint32_t key=s.seed+uint32_t(pixel)*0x9e3779b9u+uint32_t(sid)*0x85ebca6bu+uint32_t(depth)*0xc2b2ae35u+uint32_t(a)*0x27d4eb2du;
            float x=2.0f*sampled(key^0x68bc21ebu)-1.0f,y=2.0f*sampled(key^0x02e5be93u)-1.0f,z=.25f+.75f*sampled(key^0x967a889bu);
            F3 dir=tx*x+ty*y+n*z;dir=dir*(1.0f/sqrtf(dir.x*dir.x+dir.y*dir.y+dir.z*dir.z));
            RayF ar{p,dir,invdir(dir)};
            open+=!q.blocked(ar,s.ao_radius);
        }
        float ambient=s.ao?float(open)/float(s.ao):1.0f;
        float value=.08f+.20f*ambient+.72f*cosine*(visible?1.0f:0.0f);
        F3 col=mk3(t.color.x,t.color.y,t.color.z);
        result=result+through*col*(value*(1.0f-t.v0m.w));through=through*t.v0m.w;
        if(t.v0m.w==0.0f)break;
        float nd=r.d.x*n.x+r.d.y*n.y+r.d.z*n.z;F3 d=r.d-n*(2.0f*nd);d=d*(1.0f/sqrtf(d.x*d.x+d.y*d.y+d.z*d.z));r={p,d,invdir(d)};
    }return result;
}
__device__ __forceinline__ F3 radianceFast(const Scene& s,int pixel,int sid,const Query& q){
    RayF r;F3 rd;r=cameraD(s,pixel,sid,rd);F3 result=mk3(0,0,0),through=mk3(1,1,1);
    F3 light=mk3(s.light[0],s.light[1],s.light[2]);light=light*(1.0f/sqrtf(light.x*light.x+light.y*light.y+light.z*light.z));
    for(int depth=0;depth<4;depth++){
        Hit<float> hit=q.closest(r,1e20f);if(hit.id<0){result=result+through*skyD(r.d);break;}
        const GTri& t=q.tris[hit.id];F3 e1=mk3(t.e1.x,t.e1.y,t.e1.z),e2=mk3(t.e2.x,t.e2.y,t.e2.z);
        F3 n=cross(e1,e2);n=n*(1.0f/sqrtf(n.x*n.x+n.y*n.y+n.z*n.z));if(n.x*r.d.x+n.y*r.d.y+n.z*r.d.z>0.0f)n=n*(-1.0f);
        F3 p=r.o+r.d*hit.t+n*.001f;float cosine=fmaxf(n.x*light.x+n.y*light.y+n.z*light.z,0.0f);
        RayF lr{p,light,invdir(light)};bool visible=cosine>0.0f&&!q.blocked(lr,1e20f);
        F3 axis=fabsf(n.z)<.8f?mk3(0,0,1):mk3(0,1,0);F3 tx=cross(axis,n);tx=tx*(1.0f/sqrtf(tx.x*tx.x+tx.y*tx.y+tx.z*tx.z));F3 ty=cross(n,tx);
        uint32_t key=s.seed+uint32_t(pixel)*0x9e3779b9u+uint32_t(sid)*0x85ebca6bu+uint32_t(depth)*0xc2b2ae35u;
        float x=2.0f*sampled(key^0x68bc21ebu)-1.0f,y=2.0f*sampled(key^0x02e5be93u)-1.0f,z=.25f+.75f*sampled(key^0x967a889bu);
        F3 dir=tx*x+ty*y+n*z;dir=dir*(1.0f/sqrtf(dir.x*dir.x+dir.y*dir.y+dir.z*dir.z));RayF ar{p,dir,invdir(dir)};int open=!q.blocked(ar,s.ao_radius);
        float value=.08f+.20f*float(open)+.72f*cosine*(visible?1.0f:0.0f);F3 col=mk3(t.color.x,t.color.y,t.color.z);
        result=result+through*col*(value*(1.0f-t.v0m.w));through=through*t.v0m.w;if(t.v0m.w==0.0f)break;
        float nd=r.d.x*n.x+r.d.y*n.y+r.d.z*n.z;F3 d=r.d-n*(2.0f*nd);d=d*(1.0f/sqrtf(d.x*d.x+d.y*d.y+d.z*d.z));r={p,d,invdir(d)};
    }return result;
}
__global__ __launch_bounds__(128,8) void traceFast(Scene s,const GTri* tris,const GNode* nodes,float4* buf,int offset,int end){
    int i=offset+blockIdx.x*blockDim.x+threadIdx.x;if(i>=end)return;Query q{tris,nodes};F3 c=radianceFast(s,i/s.spp,i%s.spp,q);buf[i-offset]=make_float4(c.x,c.y,c.z,0);
}
__global__ __launch_bounds__(128,8) void trace(Scene s,const GTri* tris,const GNode* nodes,float4* buf,int offset,int end){
    int i=offset+blockIdx.x*blockDim.x+threadIdx.x;if(i>=end)return;
    Query q{tris,nodes};F3 c=radianceD(s,i/s.spp,i%s.spp,q);buf[i-offset]=make_float4(c.x,c.y,c.z,0);
}
__global__ void average(Scene s,const float4* buf,float* out){
    int p=blockIdx.x*blockDim.x+threadIdx.x;if(p>=s.width*s.height)return;
    F3 sum=mk3(0,0,0);for(int j=0;j<s.spp;j++){float4 c=buf[size_t(p)*s.spp+j];sum.x+=c.x;sum.y+=c.y;sum.z+=c.z;}
    out[3*size_t(p)]=sum.x/s.spp;out[3*size_t(p)+1]=sum.y/s.spp;out[3*size_t(p)+2]=sum.z/s.spp;
}

__global__ void averageRange(Scene s,const float4* buf,float* out,int begin,int end){
    int p=blockIdx.x*blockDim.x+threadIdx.x;if(p>=s.width*s.height)return;int j0=begin-p*s.spp,j1=end-p*s.spp;if(j0<0)j0=0;if(j1>s.spp)j1=s.spp;if(j0>=j1)return;
    F3 sum=mk3(0,0,0);for(int j=j0;j<j1;j++){float4 c=buf[size_t(p)*s.spp+j-begin];sum.x+=c.x;sum.y+=c.y;sum.z+=c.z;}float inv=1.0f/s.spp;float3 o=make_float3(out[3*size_t(p)],out[3*size_t(p)+1],out[3*size_t(p)+2]);o.x+=sum.x*inv;o.y+=sum.y*inv;o.z+=sum.z*inv;out[3*size_t(p)]=o.x;out[3*size_t(p)+1]=o.y;out[3*size_t(p)+2]=o.z;
}

void init(int mt,int mp,int ms){
    ck(cudaMalloc(&dt,size_t(mt)*sizeof(GTri)));
    ck(cudaMalloc(&dn,(2*size_t(mt)+1)*sizeof(GNode)));
    sampleCap=size_t(mp)*ms;if(sampleCap>150000000u)sampleCap=8000000u;if(sampleCap<1)sampleCap=1;
    ck(cudaMalloc(&samples,sampleCap*sizeof(float4)));
    ck(cudaMalloc(&rawT,size_t(mt)*sizeof(Triangle)));
    ck(cudaMalloc(&dorder,size_t(mt)*sizeof(int)));
}
void render(const Scene& s,float* out){
    ck(cudaMemcpyAsync(rawT,s.triangles,size_t(s.triangle_count)*sizeof(Triangle),cudaMemcpyHostToDevice,0));
    ParallelSahBuilder tree(s);
    std::vector<GNode> gn(tree.nodes.size());
    for(size_t i=0;i<tree.nodes.size();i++){const Node& a=tree.nodes[i];GNode& b=gn[i];
        if(a.count){b.lo=make_float4(a.lo[0],a.lo[1],a.lo[2],-float(a.count));b.hi=make_float4(a.hi[0],a.hi[1],a.hi[2],float(a.start));}
        else{b.lo=make_float4(a.lo[0],a.lo[1],a.lo[2],float(a.left));b.hi=make_float4(a.hi[0],a.hi[1],a.hi[2],float(a.right));}
    }
    ck(cudaStreamSynchronize(0));
    ck(cudaMemcpy(dorder,tree.order.data(),size_t(s.triangle_count)*sizeof(int),cudaMemcpyHostToDevice));
    ck(cudaMemcpy(dn,gn.data(),tree.nodes.size()*sizeof(GNode),cudaMemcpyHostToDevice));
    prep_kernel<<<(s.triangle_count+255)/256,256>>>(rawT,dorder,dt,s.triangle_count);
    int count=s.width*s.height*s.spp;
    if(count<=int(sampleCap)){
        if(s.ao==1&&s.max_depth==4)traceFast<<<(count+127)/128,128>>>(s,dt,dn,samples,0,count);
        else trace<<<(count+127)/128,128>>>(s,dt,dn,samples,0,count);
        average<<<(s.width*s.height+127)/128,128>>>(s,samples,out);
    }else{
        ck(cudaMemsetAsync(out,0,size_t(s.width)*s.height*3*sizeof(float)));
        for(int off=0;off<count;off+=int(sampleCap)){int end=count-off<int(sampleCap)?count:off+int(sampleCap);trace<<<(end-off+127)/128,128>>>(s,dt,dn,samples,off,end);averageRange<<<(s.width*s.height+127)/128,128>>>(s,samples,out,off,end);}
    }
    ck(cudaGetLastError());
}
