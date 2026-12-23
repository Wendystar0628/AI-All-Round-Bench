#include <cstdint>
#include <vector>
#include <cstring>
#include <cstdlib>
#include <algorithm>
#include <atomic>
#include <immintrin.h>
#include <omp.h>
#define WIN32_LEAN_AND_MEAN
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#ifdef PROF
#include <cstdio>
#include <chrono>
static double nowms(){return std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now().time_since_epoch()).count();}
#define TICK(name) do{double t_=nowms(); if(c.G>1000) fprintf(stderr,"  %-10s %.3f\n",name,t_-T0_); T0_=t_;}while(0)
#else
#define TICK(name) do{}while(0)
#endif

struct Circuit {
    int I, F, G, O, M, T;
    uint64_t seed;
    std::vector<int> d;
    std::vector<uint8_t> type;
    std::vector<int> in0, in1, in2;
    std::vector<int> out;
};

namespace {
typedef uint8_t u8; typedef uint32_t u32; typedef uint64_t u64; typedef int32_t i32; typedef uint16_t u16;

static inline u64 smnext(u64* s){u64 z=(*s+=0x9E3779B97F4A7C15ULL);z=(z^(z>>30))*0xBF58476D1CE4E5B9ULL;z=(z^(z>>27))*0x94D049BB133111EBULL;return z^(z>>31);}
static inline u64 mix64(u64 x){return smnext(&x);}

// Process-lifetime scratch arena, reused by successive calls (falls back to the heap when exhausted).
struct Arena { u8* base=nullptr; size_t cap=0,used=0;
    void init(int nthr){ if(base)return; cap=(size_t)300<<20; base=(u8*)VirtualAlloc(nullptr,cap,MEM_RESERVE|MEM_COMMIT,PAGE_READWRITE); if(!base){cap=0;return;}
        #pragma omp parallel for schedule(static) num_threads(nthr)
        for(long long i=0;i<(long long)cap;i+=4096)base[i]=0; }
    void* get(size_t n){ n=(n+127)&~(size_t)127; if(used+n>cap)return nullptr; void*p=base+used; used+=n; return p; }
};
static Arena g_arena;
template<class T> struct Buf { // uninitialised aligned buffer (allocate from the main thread only)
    T* p=nullptr; size_t n=0; bool own=false;
    Buf(){} explicit Buf(size_t n_){alloc(n_);} ~Buf(){if(own&&p)_mm_free(p);}
    Buf(const Buf&)=delete; Buf& operator=(const Buf&)=delete;
    void alloc(size_t n_){ if(own&&p)_mm_free(p); n=n_; own=false; p=(T*)g_arena.get((n_+16)*sizeof(T)); if(!p){p=(T*)_mm_malloc((n_+16)*sizeof(T),128);own=true;} }
    void swap(Buf&o){std::swap(p,o.p);std::swap(n,o.n);std::swap(own,o.own);}
    T& operator[](size_t i){return p[i];} const T& operator[](size_t i)const{return p[i];}
};

struct PG { u64 w; // a:20 b:20 c:20 t:3 ; unused inputs repeat the previous one
    i32 a()const{return (i32)(w&0xFFFFF);} i32 b()const{return (i32)(w>>20&0xFFFFF);} i32 c()const{return (i32)(w>>40&0xFFFFF);} u32 t()const{return (u32)(w>>60);} };
enum { OP_AND=0, OP_ANDN=1, OP_OR=2, OP_XOR=3, OP_MUX=4, OP_NONE=5, OP_PICK=6 }; // PICK: sub-tree of a read port; a=b=0, c = index of its descriptor
struct Pick { u32 rd; u16 col,off; u8 l; }; // read-port operation, column, position and height of the sub-tree
struct Node { u32 op, a, b, c; }; // AND/ANDN/OR/XOR: node ids; MUX: a=s node, b,c = literals (a,b)

enum { K_NONE=0, K_CUR=1, K_NXT=2, K_GLOB=3, K_LOC=4 };
static inline u32 mk(u32 k,u32 i){return (k<<28)|i;}

static const u32 DEAD=0xFFFFFFFFu;
static const int MAXLOC=5120; // more than the nodes of one segment

// GPR assignment: rdi=cur, rsi=nxt, rbp=glob, locals: rax rcx rdx rbx r8 r9 r10 r11 r13 r14 r15
static const u8 locbase[10]={0,1,2,3,8,9,10,11,13,14}; // r15 and rsi: arguments of the sub-tree routines

struct Emit {
    u8* p;
    inline void b(u8 x){*p++=x;}
    inline void d32(i32 x){memcpy(p,&x,4);p+=4;}
    inline void vex(int reg,int vv,int B,int op){ // 66.0F, L=256
        if(!B){ b(0xC5); b((u8)(((reg<8)?0x80:0)|((~vv&15)<<3)|4|1)); }
        else { b(0xC4); b((u8)(((reg<8)?0x80:0)|0x40|0|1)); b((u8)(((~vv&15)<<3)|4|1)); }
        b((u8)op);
    }
    inline void rr(int op,int dst,int s1,int s2){ vex(dst,s1,s2>=8,op); b((u8)(0xC0|((dst&7)<<3)|(s2&7))); }
    inline void addr(u32 loc,int& base,i32& disp){
        u32 k=loc>>28,i=loc&0xFFFFFFF;
        if(k==K_CUR){base=7;disp=(i32)i*32-128;}
        else if(k==K_NXT){base=6;disp=(i32)i*32-128;}
        else if(k==K_GLOB){base=5;disp=(i32)i*32-128;}
        else { if(i<80){base=locbase[i>>3];disp=(i32)(i&7)*32-128;} else {base=0;disp=(i32)i*32-128;} }
    }
    inline void rm(int op,int reg,int vv,u32 loc){
        int base;i32 disp;addr(loc,base,disp);
        vex(reg,vv,base>=8,op);
        if(disp>=-128&&disp<=127){b((u8)(0x40|((reg&7)<<3)|(base&7)));b((u8)disp);}
        else {b((u8)(0x80|((reg&7)<<3)|(base&7)));d32(disp);}
    }
    inline void pf(int op,int ext,u32 loc){ int base;i32 disp;addr(loc,base,disp); if(base>=8)b(0x41); b(0x0F);b((u8)op); if(disp>=-128&&disp<=127){b((u8)(0x40|(ext<<3)|(base&7)));b((u8)disp);} else {b((u8)(0x80|(ext<<3)|(base&7)));d32(disp);} }
    inline void load(int r,u32 loc){rm(0x6F,r,0,loc);}
    inline void store(int r,u32 loc){rm(0x7F,r,0,loc);}
};
static const u8 opcode[4]={0xDB,0xDF,0xEB,0xEF};

typedef void (*SegFn)();

struct Prog { u32 locCap=MAXLOC;
    std::vector<Pick> pick; std::vector<int> pickLeaf; /* first state slot per pick */ u32 selBase=0; u8* sub[9]={};
    int B=0; int n=0; // nodes B..B+n-1
    Buf<Node> nd; // indexed by k
    Buf<u32> last; Buf<u32> memof; Buf<i32> ffhead; std::vector<i32> ffnext; std::vector<u8> ffph; std::vector<int> fpos,cpnext; std::vector<u32> tmp; Buf<i32> cphead; /* tmp: staging slot of an FF (0: in place), bit 27: needs its own store */
    std::vector<int> segs; // boundaries
    std::vector<SegFn> fn; std::vector<u32> outlit; u32 chk=0;
    int nglob=0; u32 onesSlot=0;
};

#ifndef PFMODE
#define PFMODE 0
#endif
#ifndef PFD
#define PFD 500
#endif
#ifndef PFFAR
#define PFFAR 3000u
#endif
#ifndef CODEPF
#define CODEPF 0
#endif
// Per-thread tables; every segment leaves them in their cleared state, so they are reused without re-initialisation.
struct Scratch { std::vector<int8_t> reg; std::vector<u32> nu,np; void need(size_t n){ if(reg.size()<n){reg.assign(n,-1);np.assign(n,DEAD);} } };
static Scratch g_scr[64];
struct CodeBuf { u8* p=nullptr; size_t n=0; u8* get(size_t need){ if(need<=n)return p; if(p)VirtualFree(p,0,MEM_RELEASE); n=(need+0xFFFFF)&~(size_t)0xFFFFF; p=(u8*)VirtualAlloc(nullptr,n,MEM_RESERVE|MEM_COMMIT,PAGE_EXECUTE_READWRITE); if(!p)abort(); return p; }
    void warm(int nthr){ if(p)return; u8*q=get((size_t)80<<20);
        #pragma omp parallel for schedule(static) num_threads(nthr)
        for(long long i=0;i<(long long)n;i+=4096)q[i]=0xC3; } };
static CodeBuf g_code;
struct SegCompiler {
    Prog& P; Emit e; int s0,s1; u32 B;
    int8_t* regOf; // by node id
    int rv[16]; u32 rn[16]; u32 freemask;
    u64 slotfree[MAXLOC/64]; 
    std::vector<u32>& nu; u32* np; // next-use scratch
    int maxloc=0;
    SegCompiler(Prog& P_,int8_t* r,std::vector<u32>& nu_,u32* np_):P(P_),regOf(r),nu(nu_),np(np_){}
    inline u32 allocSlot(){ for(int w=0;w<MAXLOC/64;w++) if(slotfree[w]){int bt=_tzcnt_u64(slotfree[w]);slotfree[w]&=slotfree[w]-1;int s=w*64+bt; if(s>maxloc)maxloc=s; return mk(K_LOC,s);} abort(); }
    inline void freeSlot(u32 loc){u32 i=loc&0xFFFFFFF;slotfree[i>>6]|=1ull<<(i&63);}
    inline int getreg(u32 excl){
        if(freemask){int r=_tzcnt_u32(freemask);freemask&=freemask-1;return r;}
        int best=-1;u64 bk=0;
        for(int r=0;r<16;r++) if(!(excl>>r&1)){
            u64 k=(u64)rn[r]*4; if(P.memof[rv[r]]) k+= (rn[r]-cur)*2; // prefer clean victims
            if(best<0||k>bk){bk=k;best=r;}
        }
        u32 v=rv[best];
        if(!P.memof[v]){u32 sl=allocSlot();e.store(best,sl);P.memof[v]=sl;}
        regOf[v]=-1; return best;
    }
    u32 cur; u32 pend[8]; int np_=0;
    inline int loadv(u32 v,u32 excl){ int r=getreg(excl); e.load(r,P.memof[v]); regOf[v]=(int8_t)r; rv[r]=v; rn[r]=cur; return r; }
    inline void fin(u32 v,u32 next){ // operand v finished at this instr
        int r=regOf[v];
        if(next==DEAD){ if(r>=0){regOf[v]=-1;freemask|=1u<<r;rn[r]=0;rv[r]=-1;} u32 m=P.memof[v]; if((m>>28)==K_LOC&&(m&0xFFFFFFF)<P.locCap){pend[np_++]=m;P.memof[v]=0;} }
        else if(r>=0) rn[r]=next;
    }
    inline void op2(int op,int dst,int s1,u32 v){ // dst = s1 op v (v reg or mem)
        int r=regOf[v];
        if(r>=0){ if(op!=OP_ANDN&&r>=8&&s1<8) std::swap(r,s1); e.rr(opcode[op],dst,s1,r);} else e.rm(opcode[op],dst,s1,P.memof[v]);
    }
    void compile(int a0,int a1,u8* code){
        e.p=code;u8* lastpf=code;(void)lastpf;s0=a0;s1=a1;B=P.B; memset(slotfree,0xff,sizeof slotfree);
        int n=s1-s0; nu.resize((size_t)n*4+4);
        // backward next-use
        for(int k=s1-1;k>=s0;k--){ Node&x=P.nd[k]; u32*q=&nu[(size_t)(k-s0)*4]; u32 id=B+k; q[3]=np[id]; np[id]=DEAD;
            if(x.op==OP_MUX){u32 vb=x.b>>1,vc=x.c>>1; q[0]=np[x.a];q[1]=np[vb];q[2]=np[vc]; np[x.a]=np[vb]=np[vc]=k; }
            else {q[0]=np[x.a];q[1]=np[x.b];np[x.a]=np[x.b]=k;} }
        for(int k=s0;k<s1;k++){ Node&x=P.nd[k]; if(x.op==OP_MUX){np[x.a]=np[x.b>>1]=np[x.c>>1]=DEAD;} else np[x.a]=np[x.b]=DEAD; }
        for(int r=0;r<16;r++){rv[r]=-1;rn[r]=0;} freemask=0xFFFF;
        for(int k=s0;k<s1;k++){
            cur=k; Node&x=P.nd[k]; u32*q=&nu[(size_t)(k-s0)*4]; u32 id=B+k; int dst;
            if(PFMODE){ // addresses are static: fetch cold operands well ahead of their use
                const int kp=k+PFD; if(kp<P.n){ const Node&y=P.nd[kp]; const bool mx=y.op==OP_MUX; const u32 v[3]={y.a,mx?y.b>>1:y.b,mx?y.c>>1:y.a}; const int cnt=mx?3:2;
                    for(int i=0;i<cnt;i++){ const u32 m=P.memof[v[i]]; const u32 kd=m>>28; if(kd==K_GLOB?((PFMODE&1)&&v[i]>=B&&(u32)kp-(v[i]-B)>PFFAR):(kd==K_CUR&&(PFMODE&2)&&(v[i]<B||(u32)kp-(v[i]-B)>PFFAR)))e.pf(0x18,1,m); }
                    if((PFMODE&4)){ const u32 m=P.memof[B+kp]; if((m>>28)==K_GLOB)e.pf(0x0D,1,m); } } }
            if(x.op==OP_PICK){
                const Pick&pk=P.pick[x.c]; const u32 clob=(1u<<(pk.l+2))-1;
                for(int r=0;r<16;r++) if((clob>>r&1)&&!(freemask>>r&1)){ const u32 v=rv[r]; if(!P.memof[v]){u32 sl=allocSlot();e.store(r,sl);P.memof[v]=sl;} regOf[v]=-1; rv[r]=-1; rn[r]=0; freemask|=1u<<r; }
                e.b(0x4C);e.b(0x8D);e.b(0xB8);e.d32((i32)(P.selBase+pk.rd*8)*32); // lea r15,[rax+..] (rax = loc+128)
                e.b(0x48);e.b(0x8D);e.b(0xB7);e.d32((i32)P.fpos[P.pickLeaf[x.c]]*32-128); // lea rsi,[rdi+..]
                e.b(0xE8);{ i32 rel=(i32)(P.sub[pk.l]-(e.p+4)); e.d32(rel); }
                dst=0; freemask&=~1u;
            } else if(x.op!=OP_MUX){
                u32 a=x.a,b=x.b; int ra=regOf[a],rb=regOf[b]; int op=x.op;
                if(ra<0){ if(op!=OP_ANDN){ if(rb>=0){std::swap(a,b);std::swap(ra,rb);std::swap(q[0],q[1]);} else { if(q[0]>q[1]){std::swap(a,b);std::swap(q[0],q[1]);} ra=loadv(a,0);} } else ra=loadv(a,rb>=0?1u<<rb:0); }
                rb=regOf[b]; u32 mb=P.memof[b];
                fin(a,q[0]); fin(b,q[1]);
                dst=getreg(1u<<ra|(rb>=0?1u<<rb:0)); 
                if(rb>=0){int s1r=ra; if(op!=OP_ANDN&&rb>=8&&s1r<8)std::swap(rb,s1r); e.rr(opcode[op],dst,s1r,rb);} else e.rm(opcode[op],dst,ra,mb);
            } else {
                u32 s=x.a,a=x.b>>1,b=x.c>>1; u32 pa=x.b&1,pb=x.c&1;
                auto msk=[&](u32 v){int r=regOf[v];return r>=0?1u<<r:0u;};
                u32 ex=msk(s)|msk(a)|msk(b);
                if(regOf[s]>=0||(regOf[a]<0&&regOf[b]<0)){
                    if(regOf[s]<0){loadv(s,ex);ex|=msk(s);}
                    int t1,t2;
                    if(pa!=pb && regOf[b]<0){loadv(b,ex);ex|=msk(b);}
                    int rs=regOf[s];
                    // t1 = ~s & a ; t2 = s & b (or ~b & s)
                    t1=getreg(ex); op2(OP_ANDN,t1,rs,a);
                    ex|=1u<<t1; rv[t1]=0; // keep reserved
                    // t2
                    int rb=regOf[b]; u32 mb=P.memof[b];
                    fin(a,q[1]);
                    t2=getreg(ex);
                    if(pa==pb){ if(rb>=0) {int s1r=rs,s2r=rb;if(s2r>=8&&s1r<8)std::swap(s1r,s2r);e.rr(opcode[OP_AND],t2,s1r,s2r);} else e.rm(opcode[OP_AND],t2,rs,mb);} else e.rr(opcode[OP_ANDN],t2,rb,rs);
                    fin(s,q[0]);
                    fin(b,q[2]);
                    dst=t1; if(t2>=8) e.rr(opcode[OP_OR],dst,t2,t1); else e.rr(opcode[OP_OR],dst,t1,t2);
                    freemask|=1u<<t2; rv[t2]=-1; rn[t2]=0;
                } else {
                    // xor form: out = A ^ (s & (A^B)) ; needs A in reg; s may be mem
                    int ra=regOf[a]; if(ra<0){ra=loadv(a,ex);ex|=msk(a);} 
                    int t=getreg(ex); op2(OP_XOR,t,ra,b); ex|=1u<<t;
                    e.rm(opcode[pa==pb?OP_AND:OP_ANDN],t,t,P.memof[s]);
                    if(ra>=8) e.rr(opcode[OP_XOR],t,ra,t); else e.rr(opcode[OP_XOR],t,t,ra);
                    fin(s,q[0]);fin(a,q[1]);fin(b,q[2]); dst=t;
                }
            }
            while(np_)freeSlot(pend[--np_]);
            regOf[id]=(int8_t)dst; rv[dst]=id; rn[dst]=q[3]; freemask&=~(1u<<dst);
            // stores: next-state / global home
            if(P.memof[id]&&(P.memof[id]>>28)!=K_CUR) e.store(dst,P.memof[id]);
            for(int f=P.ffhead[k];f>=0;f=P.ffnext[f]){ const u32 tm=P.tmp[f]; if(tm&&!(tm&0x08000000u))continue; // staged through the node's own slot
                const u32 dstl=tm?(tm&~0x08000000u):mk(K_CUR,P.fpos[f]);
                if(!P.ffph[f]) e.store(dst,dstl);
                else { rn[dst]=0; int t=getreg(1u<<dst); rn[dst]=q[3]; e.rm(0xEF,t,dst,P.onesSlot); e.store(t,dstl); freemask|=1u<<t; rv[t]=-1; rn[t]=0; } }
            for(int f=P.cphead[k];f>=0;f=P.cpnext[f]){ rn[dst]=0; int t=getreg(1u<<dst); rn[dst]=q[3]; e.load(t,P.tmp[f]&~0x08000000u); e.store(t,mk(K_CUR,P.fpos[f])); freemask|=1u<<t; rv[t]=-1; rn[t]=0; }
            if(q[3]==DEAD){regOf[id]=-1;freemask|=1u<<dst;rv[dst]=-1;rn[dst]=0;}
        }
        for(int r=0;r<16;r++) if(!(freemask>>r&1)&&rv[r]>=0) regOf[rv[r]]=-1;
        e.b(0xC3);
    }
};
// Sub-tree routine of height l: rsi = first leaf, leaves `stride` state slots apart, r15 = selects + 128; result in ymm0.
static u8* emitSub(u8* p,int l,int stride){
    Emit e; e.p=p; const int S0=l,T=l+1;
    auto mem=[&](int op,int reg,int vv,int base,i32 disp){ e.vex(reg,vv,base>=8,op); if(disp>=-128&&disp<=127){e.b((u8)(0x40|((reg&7)<<3)|(base&7)));e.b((u8)disp);} else {e.b((u8)(0x80|((reg&7)<<3)|(base&7)));e.d32(disp);} };
    mem(0x6F,S0,0,15,-128);
    auto ev=[&](auto&&self,int n,int i,int d)->void{
        if(n==1){ mem(0xDF,d,S0,6,i*stride*32); mem(0xDB,T,S0,6,(i+1)*stride*32); if(T>=8)e.rr(0xEB,d,T,d); else e.rr(0xEB,d,d,T); return; }
        self(self,n-1,i,d); self(self,n-1,i+(1<<(n-1)),d+1); e.rr(0xEF,d+1,d+1,d); mem(0xDB,d+1,d+1,15,(n-1)*32-128); e.rr(0xEF,d,d,d+1); };
    ev(ev,l,0,0); e.b(0xC3); while((size_t)e.p&63)e.b(0xCC); return e.p;
}
typedef void (*Tramp)(void* cur,void* nxt,void* glob,void* loc,const SegFn* b,const SegFn* e_);
static u8* emitTramp(u8* p){
    Emit e; e.p=p;
    static const u8 pro[]={0x53,0x55,0x56,0x57,0x41,0x54,0x41,0x55,0x41,0x56,0x41,0x57,0x48,0x81,0xEC,0xB8,0,0,0};
    memcpy(e.p,pro,sizeof pro);e.p+=sizeof pro;
    auto xm=[&](int op){for(int r=6;r<16;r++){e.b(0xC5);e.b((r<8?0x80:0)|0x78|2);e.b(op);e.b(0x84|((r&7)<<3));e.b(0x24);e.d32(16*(r-6));}};
    xm(0x7F);
    auto lea=[&](int dst,int src,i32 disp){e.b(0x48|(dst>=8?4:0)|(src>=8?1:0));e.b(0x8D);e.b(0x80|((dst&7)<<3)|(src&7));e.d32(disp);};
    lea(7,1,128);lea(6,2,128);lea(5,8,128);
    e.b(0x4C);e.b(0x8B);e.b(0xA4);e.b(0x24);e.d32(0x120);
    e.b(0x48);e.b(0x8B);e.b(0x84);e.b(0x24);e.d32(0x128);
    e.b(0x48);e.b(0x89);e.b(0x84);e.b(0x24);e.d32(0xA0);
    lea(0,9,128); for(int i=1;i<10;i++) lea(locbase[i],0,256*i);
    static const u8 lp[]={0x41,0xFF,0x14,0x24,0x49,0x83,0xC4,0x08,0x4C,0x3B,0xA4,0x24,0xA0,0,0,0,0x75,0xEE};
    memcpy(e.p,lp,sizeof lp);e.p+=sizeof lp;
    e.b(0xC5);e.b(0xF8);e.b(0x77); // vzeroupper, then restore the callee-saved xmm registers
    xm(0x6F);
    static const u8 epi[]={0x48,0x81,0xC4,0xB8,0,0,0,0x41,0x5F,0x41,0x5E,0x41,0x5D,0x41,0x5C,0x5F,0x5E,0x5D,0x5B,0xC3};
    memcpy(e.p,epi,sizeof epi);e.p+=sizeof epi; return e.p;
}

static inline void transpose64x4(__m256i* a){ // 64 rows of 4 independent u64 columns: bit i of row r <-> bit r of row i
    static const u64 m[6]={0x00000000FFFFFFFFull,0x0000FFFF0000FFFFull,0x00FF00FF00FF00FFull,0x0F0F0F0F0F0F0F0Full,0x3333333333333333ull,0x5555555555555555ull};
    for(int s=0,j=32;j;j>>=1,s++){ __m256i mm=_mm256_set1_epi64x((long long)m[s]); __m128i sh=_mm_cvtsi32_si128(j);
        for(int k=0;k<64;k=((k|j)+1)&~j){ __m256i x=a[k],y=a[k|j]; __m256i t=_mm256_and_si256(_mm256_xor_si256(_mm256_srl_epi64(x,sh),y),mm); a[k|j]=_mm256_xor_si256(y,t); a[k]=_mm256_xor_si256(x,_mm256_sll_epi64(t,sh)); } }
}
struct alignas(64) BState {
    __m256i hb[64]; u64 st[256];
    void init(u64 seed,int bt){ for(auto&x:hb)x=_mm256_setzero_si256(); for(int i=0;i<256;i++)st[i]=mix64(seed^(u64)(bt*256+i)); }
    void inputs(__m256i* gl,int I){
        alignas(32) __m256i pi[64]; u64*q=(u64*)pi;
        for(int w=0;w<4;w++) for(int r=0;r<64;r++) q[r*4+w]=smnext(&st[w*64+r]);
        transpose64x4(pi);
        for(int i=0;i<I;i++) _mm256_store_si256(gl+i,pi[i]);
    }
    bool finish(const Circuit& c,const Prog& P,const std::vector<std::pair<u32,int>>& copies,const u64* mx,u8* cur,u8* nxt,__m256i* gl,u8* loc,__m256i* cptmp){ (void)nxt;
        const __m256i ones=_mm256_set1_epi8(-1);
        auto rd=[&](u32 l)->__m256i{ u32 m=P.memof[l>>1]; u32 i=m&0xFFFFFFF; __m256i v; switch(m>>28){case K_CUR:v=_mm256_load_si256((__m256i*)cur+i);break;case K_NXT:v=_mm256_load_si256((__m256i*)nxt+i);break;case K_LOC:v=_mm256_load_si256((__m256i*)loc+i);break;default:v=_mm256_load_si256(gl+i);} return (l&1)?_mm256_xor_si256(v,ones):v; };
        for(int j=0;j<c.O;j+=4){ int w=std::min(4,c.O-j); __m256i tb[16]; tb[0]=_mm256_setzero_si256();
            for(int i=0;i<w;i++){__m256i v=rd(P.outlit[j+i]); for(int y=0;y<(1<<i);y++)tb[(1<<i)+y]=_mm256_xor_si256(tb[y],v);}
            u64 m0=mx[j],m1=w>1?mx[j+1]:0,m2=w>2?mx[j+2]:0,m3=w>3?mx[j+3]:0;
            for(int k=0;k<64;k++){ unsigned ix=(unsigned)((m0&1)|(m1&1)<<1|(m2&1)<<2|(m3&1)<<3); m0>>=1;m1>>=1;m2>>=1;m3>>=1; hb[k]=_mm256_xor_si256(hb[k],tb[ix]); } }
        bool ok=true; if(P.chk){ __m256i v=rd(P.chk); ok=_mm256_testz_si256(v,v); }
        if(!copies.empty()){ // read everything first: a source may be another flip-flop's old value
            __m256i* tb=cptmp; size_t i=0; for(auto&cp:copies)_mm256_store_si256(tb+i++,cp.first==0xFFFFFFFFu?_mm256_load_si256(gl+(P.tmp[cp.second]&0x7FFFFFF)):rd(cp.first));
            i=0; for(auto&cp:copies)_mm256_store_si256((__m256i*)cur+(cp.first==0xFFFFFFFFu?P.fpos[cp.second]:cp.second),tb[i++]); }
        return ok;
    }
    void digest(u64* H,int bt,int M){ transpose64x4(hb); const u64*q=(const u64*)hb; for(int i=0;i<256;i++){int m=bt*256+i; if(m<M)H[m]=q[(i&63)*4+(i>>6)];} }
};
} // namespace

#ifndef LONGSPAN
#define LONGSPAN 0x70000000
#endif
#ifndef NEARSPAN
#define NEARSPAN 10000u
#endif
#ifndef FFORD
#define FFORD 1
#endif
#ifndef COLPAD
#define COLPAD 2
#endif
#ifndef VECS
#define VECS 1
#endif
#ifndef STAGES
#define STAGES 1
#endif
#ifndef SEGSZ
#define SEGSZ 5000
#endif
namespace {
// ---- word-level read ports: complete MUX trees over primary inputs / flip-flops, one select per level ----
struct PTable { int k, ncol; std::vector<int> leaf; /* ncol * 2^k signals */ };
struct PRead { int tab; int sel[8]; int out[32]; /* output index per column, -1 = unused */ };
struct Ports { std::vector<PTable> tab; std::vector<PRead> rd; std::vector<int> root; /* gate signal per output */
    int stride=0; Buf<u32> info; std::vector<i32> treeRd,treeCol; std::vector<u8> treeK; /* sub-trees: gate -> tree<<8 | heap position */
    bool pickOf(int gate,Pick& o)const{ const u32 v=info[gate]; if(!v)return false; const u32 q=v>>8; const int r=treeRd[q]; if(r<0)return false; const u32 h=v&255; const int d=31-__builtin_clz(h); o.rd=(u32)r;o.col=(u16)treeCol[q];o.l=(u8)(treeK[q]-d);o.off=(u16)(h-(1u<<d)); return true; } };

static void findPorts(const Circuit& c,const PG* pg,Ports& R,int nthr){
    const int B=c.I+c.F+2,G=c.G; if(G<4000)return;
    Buf<u8> fl(G); memset(fl.p,0,G);
    auto ism=[&](int s){return s>=B&&pg[s-B].t()==7&&pg[s-B].a()<B;};
    std::vector<int> roots; 
    #pragma omp parallel num_threads(nthr)
    {
        #pragma omp for schedule(static)
        for(int k=0;k<G;k++) if(pg[k].t()==7&&pg[k].a()<B){ if(pg[k].b()>=B)__atomic_store_n(&fl[pg[k].b()-B],1,__ATOMIC_RELAXED); if(pg[k].c()>=B)__atomic_store_n(&fl[pg[k].c()-B],1,__ATOMIC_RELAXED); }
        std::vector<int> my;
        #pragma omp for schedule(static) nowait
        for(int k=0;k<G;k++) if(pg[k].t()==7&&!fl[k]&&pg[k].a()<B&&pg[k].b()>=B) my.push_back(k+B);
        #pragma omp critical
        roots.insert(roots.end(),my.begin(),my.end());
    }
    if(roots.size()<64)return;
    std::sort(roots.begin(),roots.end());
    struct Tree{int k=0;int sel[8];u64 h=0;std::vector<int> leaf;};
    std::vector<Tree> tr(roots.size()); R.info.alloc(G);
    #pragma omp parallel for schedule(static) num_threads(nthr)
    for(int k=0;k<G;k++)R.info[k]=0;
    #pragma omp parallel for schedule(dynamic,16) num_threads(nthr)
    for(size_t q=0;q<roots.size();q++){ Tree&t=tr[q]; std::vector<int> lv{roots[q]},nx; int d=0;
        while(d<8){ bool ok=true; int s0=pg[lv[0]>=B?lv[0]-B:0].a(); for(int x:lv) if(x>=B)_mm_prefetch((const char*)&pg[x-B],_MM_HINT_T0);
            for(int x:lv) if(!ism(x)||pg[x-B].a()!=s0){ok=false;break;} if(!ok)break;
            nx.resize(lv.size()*2); for(size_t i=0;i<lv.size();i++){nx[2*i]=pg[lv[i]-B].b();nx[2*i+1]=pg[lv[i]-B].c();} t.sel[d]=s0; lv.swap(nx); d++; }
        bool ok=d>=4; if(ok)for(int x:lv)if(x>=B)ok=false; if(!ok)continue;
        { std::vector<int> a{roots[q]},b; for(int e=0;e<=d-2;e++){ for(size_t i=0;i<a.size();i++)R.info[a[i]-B]=(u32)q<<8|(u32)((1u<<e)+i); b.resize(a.size()*2); for(size_t i=0;i<a.size();i++){b[2*i]=pg[a[i]-B].b();b[2*i+1]=pg[a[i]-B].c();} a.swap(b); } }
        std::reverse(t.sel,t.sel+d); // sel[0] = lowest index bit
        u64 h=d; for(int x:lv)h=mix64(h^(u64)x); t.h=h; t.k=d; t.leaf.swap(lv); }
    std::vector<int> id; for(size_t q=0;q<tr.size();q++)if(tr[q].k)id.push_back((int)q);
    if(id.size()<64)return;
    R.treeRd.assign(tr.size(),-1);R.treeCol.assign(tr.size(),0);R.treeK.assign(tr.size(),0);
    // distinct columns
    std::vector<int> col; { std::vector<int> s=id; std::sort(s.begin(),s.end(),[&](int a,int b){ if(tr[a].k!=tr[b].k)return tr[a].k<tr[b].k; if(tr[a].leaf[0]!=tr[b].leaf[0])return tr[a].leaf[0]<tr[b].leaf[0]; return tr[a].h<tr[b].h;});
        for(int q:s) if(col.empty()||tr[q].h!=tr[col.back()].h) col.push_back(q); }
    if(col.size()*4>id.size())return; // no sharing: not a register file
    std::vector<std::pair<u64,std::pair<int,int>>> cmap; // hash -> (table, column)
    for(size_t i=0;i<col.size();i++){ const Tree&t=tr[col[i]]; if(R.tab.empty()||R.tab.back().k!=t.k||R.tab.back().ncol==32){R.tab.push_back({t.k,0,{}});} PTable&T=R.tab.back(); T.leaf.insert(T.leaf.end(),t.leaf.begin(),t.leaf.end()); cmap.push_back({t.h,{(int)R.tab.size()-1,T.ncol++}}); }
    std::sort(cmap.begin(),cmap.end());
    std::vector<std::pair<u64,int>> pk; // port key -> tree
    for(int q:id){ auto it=std::lower_bound(cmap.begin(),cmap.end(),std::make_pair(tr[q].h,std::make_pair(-1,-1))); int tb=it->second.first,cl=it->second.second; const PTable&T=R.tab[tb];
        if(memcmp(&T.leaf[(size_t)cl<<T.k],tr[q].leaf.data(),sizeof(int)<<T.k))continue; // hash collision: leave as gates
        int r=-1; for(size_t i=R.rd.size();i-->0;){ if(R.rd[i].tab==tb&&!memcmp(R.rd[i].sel,tr[q].sel,sizeof(int)*T.k)&&R.rd[i].out[cl]<0){r=(int)i;break;} }
        if(r<0){ PRead x; x.tab=tb; memcpy(x.sel,tr[q].sel,sizeof x.sel); for(int&o:x.out)o=-1; r=(int)R.rd.size(); R.rd.push_back(x); }
        R.rd[r].out[cl]=(int)R.root.size(); R.root.push_back(roots[q]); R.treeRd[q]=r;R.treeCol[q]=cl;R.treeK[q]=(u8)T.k; }
    // sub-tree routines need every column to be an arithmetic progression of flip-flops with one common stride
    std::vector<u8> used(c.F,0); bool reg=true; int st=0; for(auto&T:R.tab)for(int j=0;j<T.ncol&&reg;j++)for(int i=0;i<(1<<T.k);i++){ const int*L=&T.leaf[(size_t)j<<T.k]; if(L[i]<c.I+2||L[i]>=B||used[L[i]-(c.I+2)]++){reg=false;break;} if(i){ const int d=L[i]-L[i-1]; if(!st)st=d; if(d!=st||d<=0){reg=false;break;} } }
    if(reg&&st>0&&st<100000)R.stride=st; else R.stride=0;
}

static inline __m256i bitT(__m256i x){ // transpose each 8x8 bit block: bit t of byte j <-> bit j of byte t
#ifdef __GFNI__
    // affine with x as the matrix operand: result byte i bit b = parity(A.byte[7-b] & src.byte[i])
    const __m256i id=_mm256_set1_epi64x((long long)0x8040201008040201ull); // byte i = 1<<i
    const __m256i rev=_mm256_setr_epi8(7,6,5,4,3,2,1,0,15,14,13,12,11,10,9,8,7,6,5,4,3,2,1,0,15,14,13,12,11,10,9,8);
    return _mm256_gf2p8affine_epi64_epi8(id,_mm256_shuffle_epi8(x,rev),0);
#else
    __m256i t=_mm256_and_si256(_mm256_xor_si256(x,_mm256_srli_epi64(x,7)),_mm256_set1_epi64x(0x00AA00AA00AA00AAll)); x=_mm256_xor_si256(x,_mm256_xor_si256(t,_mm256_slli_epi64(t,7)));
    t=_mm256_and_si256(_mm256_xor_si256(x,_mm256_srli_epi64(x,14)),_mm256_set1_epi64x(0x0000CCCC0000CCCCll)); x=_mm256_xor_si256(x,_mm256_xor_si256(t,_mm256_slli_epi64(t,14)));
    t=_mm256_and_si256(_mm256_xor_si256(x,_mm256_srli_epi64(x,28)),_mm256_set1_epi64x(0x00000000F0F0F0F0ll)); return _mm256_xor_si256(x,_mm256_xor_si256(t,_mm256_slli_epi64(t,28)));
#endif
}
// 8 planes -> 256 bytes (8 vectors), lane order permuted; bytesToPlanes is the exact inverse
static inline void planesToBytes(const __m256i* p,__m256i* o){
    __m256i a0=_mm256_unpacklo_epi8(p[0],p[4]),a1=_mm256_unpackhi_epi8(p[0],p[4]),b0=_mm256_unpacklo_epi8(p[1],p[5]),b1=_mm256_unpackhi_epi8(p[1],p[5]);
    __m256i c0=_mm256_unpacklo_epi8(p[2],p[6]),c1=_mm256_unpackhi_epi8(p[2],p[6]),d0=_mm256_unpacklo_epi8(p[3],p[7]),d1=_mm256_unpackhi_epi8(p[3],p[7]);
    __m256i e[8]={_mm256_unpacklo_epi8(a0,c0),_mm256_unpackhi_epi8(a0,c0),_mm256_unpacklo_epi8(a1,c1),_mm256_unpackhi_epi8(a1,c1),_mm256_unpacklo_epi8(b0,d0),_mm256_unpackhi_epi8(b0,d0),_mm256_unpacklo_epi8(b1,d1),_mm256_unpackhi_epi8(b1,d1)};
    for(int i=0;i<4;i++){ o[2*i]=bitT(_mm256_unpacklo_epi8(e[i],e[i+4])); o[2*i+1]=bitT(_mm256_unpackhi_epi8(e[i],e[i+4])); }
}
static inline void bytesToPlanes(const __m256i* o,__m256i* p){
    const __m256i sh=_mm256_setr_epi8(0,8,1,9,2,10,3,11,4,12,5,13,6,14,7,15,0,8,1,9,2,10,3,11,4,12,5,13,6,14,7,15);
    __m256i r[8],s[8],t[8]; for(int i=0;i<8;i++) r[i]=_mm256_shuffle_epi8(bitT(o[i]),sh);
    for(int i=0;i<4;i++){ s[2*i]=_mm256_unpacklo_epi16(r[2*i],r[2*i+1]); s[2*i+1]=_mm256_unpackhi_epi16(r[2*i],r[2*i+1]); }
    for(int i=0;i<2;i++){ t[4*i]=_mm256_unpacklo_epi32(s[4*i],s[4*i+2]); t[4*i+1]=_mm256_unpackhi_epi32(s[4*i],s[4*i+2]); t[4*i+2]=_mm256_unpacklo_epi32(s[4*i+1],s[4*i+3]); t[4*i+3]=_mm256_unpackhi_epi32(s[4*i+1],s[4*i+3]); }
    for(int i=0;i<4;i++){ p[2*i]=_mm256_unpacklo_epi64(t[i],t[i+4]); p[2*i+1]=_mm256_unpackhi_epi64(t[i],t[i+4]); }
}
struct PortRt { // resolved offsets, shared by all threads
    struct T{int k,ncol,w16;size_t off;std::vector<i32> src;}; struct R{int t;i32 sel[8];int out[32];};
    std::vector<T> t; std::vector<R> r; size_t bytes=0;
    // source reference: >=0 -> cur slot, <0 -> glob slot ~x
    template<class F> void init(const Ports& P,F ref){
        for(auto&x:P.tab){T y;y.k=x.k;y.ncol=x.ncol;y.w16=x.ncol<=16;y.off=bytes;bytes+=((size_t)(y.w16?512:1024)<<x.k)+64; y.src.resize((size_t)32<<x.k); int w=y.w16?16:32; for(int i=0;i<(1<<x.k);i++)for(int j=0;j<w;j++)y.src[(size_t)i*w+j]=j<x.ncol?ref(x.leaf[((size_t)j<<x.k)+i]):ref(0); t.push_back(std::move(y));}
        for(auto&x:P.rd){R y;y.t=x.tab;for(int i=0;i<P.tab[x.tab].k;i++)y.sel[i]=ref(x.sel[i]);memcpy(y.out,x.out,sizeof y.out);r.push_back(y);} }
    void run(const __m256i* cur,const __m256i* gl,u8* tb,__m256i* out,__m256i* selt)const{
        auto rd=[&](i32 s){return _mm256_load_si256(s>=0?cur+s:gl+~s);};
        for(auto&x:t){ const int w=x.w16?16:32; __m256i* o=(__m256i*)(tb+x.off); const i32* s=x.src.data();
            for(int i=0;i<(1<<x.k);i++,s+=w){ __m256i p[32],b[32]; for(int j=0;j<w;j++)p[j]=rd(s[j]); for(int q=0;q<w/8;q++)planesToBytes(p+8*q,b+8*q);
                if(x.w16) for(int m=0;m<8;m++){ _mm256_store_si256(o++,_mm256_unpacklo_epi8(b[m],b[8+m])); _mm256_store_si256(o++,_mm256_unpackhi_epi8(b[m],b[8+m])); }
                else for(int m=0;m<8;m++){ __m256i l0=_mm256_unpacklo_epi8(b[m],b[8+m]),h0=_mm256_unpackhi_epi8(b[m],b[8+m]),l1=_mm256_unpacklo_epi8(b[16+m],b[24+m]),h1=_mm256_unpackhi_epi8(b[16+m],b[24+m]);
                    _mm256_store_si256(o++,_mm256_unpacklo_epi16(l0,l1));_mm256_store_si256(o++,_mm256_unpackhi_epi16(l0,l1));_mm256_store_si256(o++,_mm256_unpacklo_epi16(h0,h1));_mm256_store_si256(o++,_mm256_unpackhi_epi16(h0,h1)); } } }
        const __m256i z=_mm256_setzero_si256();
        for(auto&x:r){ const T&y=t[x.t]; __m256i p[32],a[8],b[32]; for(int i=0;i<8;i++){p[i]=i<y.k?rd(x.sel[i]):z;_mm256_store_si256(selt++,p[i]);} planesToBytes(p,a); const int* W=(const int*)(tb+y.off);
            if(y.w16){ const __m256i m16=_mm256_set1_epi32(0xffff), i0=_mm256_setr_epi32(0,1,2,3,4,5,6,7);
                // position order of the table row: vector 2m+h holds, per 128-bit half, bytes 0..7 / 8..15 of byte-vector m
                for(int m=0;m<8;m++) { __m256i g[2]; for(int h=0;h<2;h++){ __m256i u=h?_mm256_unpackhi_epi8(a[m],z):_mm256_unpacklo_epi8(a[m],z); // 16 u16 addresses, positions base..base+15
                        const int base=(2*m+h)*16; __m256i lo=_mm256_cvtepu16_epi32(_mm256_castsi256_si128(u)),hi=_mm256_cvtepu16_epi32(_mm256_extracti128_si256(u,1));
                        lo=_mm256_add_epi32(_mm256_slli_epi32(lo,8),_mm256_add_epi32(i0,_mm256_set1_epi32(base))); hi=_mm256_add_epi32(_mm256_slli_epi32(hi,8),_mm256_add_epi32(i0,_mm256_set1_epi32(base+8)));
                        lo=_mm256_and_si256(_mm256_i32gather_epi32(W,lo,2),m16); hi=_mm256_and_si256(_mm256_i32gather_epi32(W,hi,2),m16);
                        g[h]=_mm256_permute4x64_epi64(_mm256_packus_epi32(lo,hi),0xD8); }
                    const __m256i sp=_mm256_setr_epi8(0,2,4,6,8,10,12,14,1,3,5,7,9,11,13,15,0,2,4,6,8,10,12,14,1,3,5,7,9,11,13,15);
                    g[0]=_mm256_shuffle_epi8(g[0],sp);g[1]=_mm256_shuffle_epi8(g[1],sp); b[m]=_mm256_unpacklo_epi64(g[0],g[1]); b[8+m]=_mm256_unpackhi_epi64(g[0],g[1]); }
                bytesToPlanes(b,p);bytesToPlanes(b+8,p+8);
            } else { const __m256i sp=_mm256_setr_epi8(0,4,8,12,1,5,9,13,2,6,10,14,3,7,11,15,0,4,8,12,1,5,9,13,2,6,10,14,3,7,11,15), i0=_mm256_setr_epi32(0,1,2,3,4,5,6,7);
                for(int m=0;m<8;m++){ __m256i l=_mm256_unpacklo_epi8(a[m],z),h=_mm256_unpackhi_epi8(a[m],z); __m256i ad[4]={_mm256_unpacklo_epi16(l,z),_mm256_unpackhi_epi16(l,z),_mm256_unpacklo_epi16(h,z),_mm256_unpackhi_epi16(h,z)},g[4];
                    for(int q=0;q<4;q++) g[q]=_mm256_shuffle_epi8(_mm256_i32gather_epi32(W,_mm256_add_epi32(_mm256_slli_epi32(ad[q],8),_mm256_add_epi32(i0,_mm256_set1_epi32((4*m+q)*8))),4),sp);
                    __m256i t0=_mm256_unpacklo_epi32(g[0],g[1]),t1=_mm256_unpackhi_epi32(g[0],g[1]),t2=_mm256_unpacklo_epi32(g[2],g[3]),t3=_mm256_unpackhi_epi32(g[2],g[3]);
                    b[m]=_mm256_unpacklo_epi64(t0,t2);b[8+m]=_mm256_unpackhi_epi64(t0,t2);b[16+m]=_mm256_unpacklo_epi64(t1,t3);b[24+m]=_mm256_unpackhi_epi64(t1,t3); }
                for(int q=0;q<4;q++)bytesToPlanes(b+8*q,p+8*q); }
            for(int j=0;j<y.ncol;j++) if(x.out[j]>=0) _mm256_store_si256(out+x.out[j],p[j]); }
    }
};
}
namespace {
struct Builder {
    const u32 B; int n=0; Node* nd;
    explicit Builder(Prog& p):B(p.B),nd(p.nd.p){}
    Builder(Node* o,u32 b):B(b),nd(o){}
    inline u32 mkn(u32 op,u32 a,u32 b){ nd[n]={op,a,b,0}; return (B+n++)<<1; }
    inline u32 And(u32 a,u32 b){
        if(a<2) return a?b:0; if(b<2) return b?a:0; if(a==b) return a; if((a^b)==1) return 0;
        if(a&1){ if(b&1) return mkn(OP_OR,a>>1,b>>1)|1; return mkn(OP_ANDN,a>>1,b>>1); }
        if(b&1) return mkn(OP_ANDN,b>>1,a>>1);
        return mkn(OP_AND,a>>1,b>>1);
    }
    inline u32 Or(u32 a,u32 b){return And(a^1,b^1)^1;}
    inline u32 Xor(u32 a,u32 b){
        u32 p=(a^b)&1; if(a<2) return b^(a&1); if(b<2) return a^(b&1); if((a>>1)==(b>>1)) return p;
        return mkn(OP_XOR,a>>1,b>>1)|p;
    }
    inline u32 Mux(u32 s,u32 a,u32 b){
        if(s<2) return s?b:a; if(a==b) return a; if((a^b)==1) return Xor(s,a);
        if(s&1){s^=1;std::swap(a,b);}
        if(a<2) return a?Or(s^1,b):And(s,b);
        if(b<2) return b?Or(s,a):And(s^1,a);
        if((a>>1)==(s>>1)) return (a&1)?Or(s^1,b):And(s,b);   // s=0 -> a = (s or ~s)|s=0
        if((b>>1)==(s>>1)) return (b&1)?And(s^1,a):Or(s,a);
        nd[n]={OP_MUX,s>>1,a,b}; return (B+n++)<<1|(a&1);
    }
    inline u32 gate(u32 t,u32 a,u32 b,u32 c){
        switch(t){case 0:return And(a,b);case 1:return Or(a,b);case 2:return Xor(a,b);case 3:return And(a,b)^1;case 4:return Or(a,b)^1;case 5:return Xor(a,b)^1;case 6:return a^1;default:return Mux(a,b,c);}
    }
};
#ifndef PULL
#define PULL 0
#endif
static void build(const Circuit& c,const PG* pg,u32* lit,Prog& P,int nthr,const Ports& PT){
#ifdef PROF
    double T0_=nowms();
#endif
    const int B=c.I+c.F+2,N=B+c.G,G=c.G; Builder bd(P); const int B2=P.B;
    // saturating-enough fanout counts (only "==1" matters, and only as a heuristic)
    Buf<u16> fan(N); memset(fan.p,0,(size_t)N*2);
    #pragma omp parallel for schedule(static) num_threads(nthr) if(G>20000)
    for(int k=0;k<G;k++){ const PG x=pg[k]; const u32 ty=x.t(); if(x.a()>=B)__atomic_fetch_add(&fan[x.a()],1,__ATOMIC_RELAXED); if(ty!=6&&x.b()>=B)__atomic_fetch_add(&fan[x.b()],1,__ATOMIC_RELAXED); if(ty==7&&x.c()>=B)__atomic_fetch_add(&fan[x.c()],1,__ATOMIC_RELAXED); } // gates only
    for(int f=0;f<c.F;f++)fan[c.d[f]]++;
    for(int j=0;j<c.O;j++)fan[c.out[j]]++;
    TICK(" fan");
    // big XOR trees below the outputs
    struct Leaf{i32 s;i32 tree;};
    std::vector<Leaf> leaves; std::vector<int> troot; std::vector<u32> tph;
    { std::vector<int> st;
      for(int j=0;j<c.O;j++){ int o=c.out[j]; if(o<B||fan[o]!=1||(pg[o-B].t()!=2&&pg[o-B].t()!=5))continue;
        size_t l0=leaves.size(); u32 ph=0; st.clear(); st.push_back(o); int T=(int)troot.size();
        while(!st.empty()){ int g=st.back();st.pop_back(); const PG x=pg[g-B]; if(x.t()==5||x.t()==6)ph^=1;
            for(int i=0;i<(x.t()==6?1:2);i++){ int q=i?x.b():x.a(); if(q>=B&&fan[q]==1&&(pg[q-B].t()==2||pg[q-B].t()==5||pg[q-B].t()==6))st.push_back(q); else leaves.push_back({q,T}); } }
        if(leaves.size()-l0<16)leaves.resize(l0); else {troot.push_back(o);tph.push_back(ph);} } }
    TICK(" trees");
    // demand-driven order (iterative DFS) on one thread, node construction trailing on a second one
    Buf<u64> vis(((size_t)N>>6)+1); memset(vis.p,0,(((size_t)N>>6)+1)*8);
    auto setv=[&](int q){vis[(u32)q>>6]|=1ull<<(q&63);}; auto isv=[&](int q){return vis[(u32)q>>6]>>(q&63)&1;};
    for(int i=0;i<B;i++)setv(i);
    for(int o:PT.root)setv(o);
    for(int o:troot)setv(o); // provided by the accumulators
    for(int i=0;i<B;i++)lit[i]=(u32)i<<1; lit[1]=1;
    for(size_t i=0;i<PT.root.size();i++)lit[PT.root[i]]=(u32)(B+i)<<1;
    Buf<PG> rec(G+1); Buf<i32> gid(G+1);
#ifdef LEVELS
    Buf<i32> lvb(N);
#endif
 Buf<i32> stk(G+16);
    alignas(128) std::atomic<int> avail{0}; alignas(128) std::atomic<int> finished{0};
    auto runDfs=[&](){
#if PULL
        if(G>=20000){ u64 s=0; for(int k=0;k<G;k+=8)s^=pg[k].w; volatile u64 sink=s; (void)sink; } // gather the gate table, packed by all threads, into this core's caches
#endif
        int n=0; int* sk=stk.p+12; for(int i=0;i<12;i++)stk[i]=B;
        auto dfs=[&](int s){ if(isv(s))return; setv(s); int sp=0; sk[sp++]=s;
            while(sp){ const int g=sk[sp-1]; const PG x=pg[g-B];
                const int xa=x.a(),xb=x.b(),xc=x.c();
                if(PT.stride&&xa<B&&x.t()==7&&PT.info[g-B]){ Pick pk; if(PT.pickOf(g-B,pk)){ rec[n]=x;gid[n]=g; n++; if(!(n&255))avail.store(n,std::memory_order_release); sp--; continue; } }
                if(!isv(xa)){setv(xa);sk[sp++]=xa; if(xb>=B)_mm_prefetch((const char*)&pg[xb-B],_MM_HINT_T0); continue;}
                if(!isv(xb)){setv(xb);sk[sp++]=xb;continue;}
                if(!isv(xc)){setv(xc);sk[sp++]=xc;continue;}
                rec[n]=x;gid[n]=g; n++; if(!(n&255))avail.store(n,std::memory_order_release);
                sp--; _mm_prefetch((const char*)&pg[sk[sp-11]-B],_MM_HINT_T0); } };
        std::vector<int> rt(c.d.begin(),c.d.end());
#ifdef LEVELS
        { Buf<i32>& lv=lvb; std::vector<u64> keep(vis.p,vis.p+(((size_t)N>>6)+1)); int* s2=stk.p+12; memset(lv.p,0,(size_t)N*4);
          for(int r:rt){ if(isv(r))continue; setv(r); int sp=0; s2[sp++]=r; while(sp){ const int g=s2[sp-1]; const PG x=pg[g-B]; const int xa=x.a(),xb=x.b(),xc=x.c();
                if(!isv(xa)){setv(xa);s2[sp++]=xa;continue;} if(!isv(xb)){setv(xb);s2[sp++]=xb;continue;} if(!isv(xc)){setv(xc);s2[sp++]=xc;continue;}
                lv[g]=1+std::max(lv[xa],std::max(lv[xb],lv[xc])); sp--; _mm_prefetch((const char*)&pg[s2[sp-11]-B],_MM_HINT_T0); } }
          memcpy(vis.p,keep.data(),keep.size()*8); std::stable_sort(rt.begin(),rt.end(),[&](int a,int b){return lv[a]<lv[b];}); }
#endif
        for(int r:rt)dfs(r);
        for(int j=0;j<c.O;j++)dfs(c.out[j]);
        for(auto&l:leaves)dfs(l.s);
        avail.store(n,std::memory_order_release); finished.store(1,std::memory_order_release); };
    // two-input gates with distinct, non-constant operands: table driven, no unpredictable branches
    struct TE{u8 op,sw,ph;}; TE tab[8][2][2];
    for(int t=0;t<6;t++)for(int pa=0;pa<2;pa++)for(int pb=0;pb<2;pb++){ TE e; int bt=t%3,inv=t/3;
        if(bt==2)e={OP_XOR,0,(u8)(pa^pb^inv)}; else { int qa=pa^(bt==1),qb=pb^(bt==1),o=inv^(bt==1); // OR = ~(~a & ~b)
            if(qa&&qb)e={OP_OR,0,(u8)(1^o)}; else if(qa)e={OP_ANDN,0,(u8)o}; else if(qb)e={OP_ANDN,1,(u8)o}; else e={OP_AND,0,(u8)o}; }
        tab[t][pa][pb]=e; }
    std::sort(leaves.begin(),leaves.end(),[](const Leaf&a,const Leaf&b){return a.tree!=b.tree?a.tree<b.tree:a.s<b.s;});
    auto runBuild=[&](){ int i=0; Node* nd=P.nd.p;
        // XOR accumulators of the outputs, grouped by tree: state leaves first (their flip-flops may be overwritten later)
        std::vector<u32> acc(troot.size(),0);
        for(auto&l:leaves)if(l.s<B)acc[l.tree]=bd.Xor(acc[l.tree],lit[l.s]);
        for(;;){ const int fin=finished.load(std::memory_order_acquire); const int av=avail.load(std::memory_order_acquire);
            if(i==av){ if(fin)break; _mm_pause(); continue; }
            for(;i<av;i++){ if(i+16<av){_mm_prefetch((const char*)&lit[rec[i+16].a()],_MM_HINT_T0);_mm_prefetch((const char*)&lit[rec[i+16].b()],_MM_HINT_T0);}
                const PG x=rec[i]; const u32 t=x.t(),g=(u32)gid[i]; const u32 la=lit[x.a()];
                if(t<6){ const u32 lb=lit[x.b()]; if(la>=2&&lb>=2&&(la>>1)!=(lb>>1)){ const TE e=tab[t][la&1][lb&1]; const u32 p=la>>1,q=lb>>1; Node&z=nd[bd.n]; z.op=e.op; z.a=e.sw?q:p; z.b=e.sw?p:q; z.c=0; lit[g]=(u32)(B2+bd.n++)<<1|e.ph; }
                    else lit[g]=bd.gate(t,la,lb,0); }
                else if(t==6)lit[g]=la^1; else if(Pick pk; PT.stride&&x.a()<B&&PT.info[(int)g-B]&&PT.pickOf((int)g-B,pk)){ Node&z=nd[bd.n]; z.op=OP_PICK;z.a=z.b=0;z.c=(u32)P.pick.size(); P.pick.push_back(pk); lit[g]=(u32)(B2+bd.n++)<<1; } else lit[g]=bd.Mux(la,lit[x.b()],lit[x.c()]); } }
        for(auto&l:leaves)if(l.s>=B)acc[l.tree]=bd.Xor(acc[l.tree],lit[l.s]);
        for(size_t q=0;q<troot.size();q++)lit[troot[q]]=acc[q]^tph[q]; };
    if(G<20000||nthr<2){runDfs();runBuild();}
    else {
        #pragma omp parallel num_threads(nthr)
        { const int id=omp_get_thread_num(),nt=omp_get_num_threads(); if(nt<2){runDfs();runBuild();} else if(id==0)runDfs(); else if(id==1)runBuild(); }
    }
    TICK(" order");
    P.n=bd.n;
}
}
namespace {
#ifndef KILLS
#define KILLS 32
#endif
struct Rewrite { Buf<Node> nd; Buf<u32> map; Buf<i32> tmp1,tmp2; Buf<u16> tmp3; Buf<u8> tmp4; int n=0; bool ok=false; u32 chk=0; std::vector<u32> dl,ol;
    void prep(const Prog& P,const std::vector<u32>& d,const std::vector<u32>& o,size_t cap){ nd.alloc(cap); map.alloc((size_t)P.B+P.n); tmp1.alloc(P.n); tmp2.alloc(P.n); tmp3.alloc(P.n); tmp4.alloc(P.n); dl=d; ol=o; } };
static void countUses(const Prog& P,const std::vector<u32>& dl,const std::vector<u32>& ol,u8* use){
    const int n=P.n; const u32 B=P.B; const Node* nd=P.nd.p; memset(use,0,(size_t)n);
    auto inc=[&](u32 v){ if(v>=B){u8&u=use[v-B]; u+=u<2;} };
    for(int k=0;k<n;k++){const Node&x=nd[k]; if(x.op==OP_MUX){inc(x.a);inc(x.b>>1);inc(x.c>>1);}else{inc(x.a);inc(x.b);}}
    for(u32 l:dl){inc(l>>1);inc(l>>1);} for(u32 l:ol){inc(l>>1);inc(l>>1);} // roots end a chain
}
// Long single-fanout chains y_i = g_i(y_{i-1}, x_i): after enough absorbing steps the value no longer depends on the
// far end of the chain. Such chains are cut, and the "still depends" mask of every cut is OR-ed into one check signal;
// if that check is ever non-zero the caller redoes the computation without cuts. Returns the check node (0: no cuts).
static u32 truncateChains(const Prog& P,const u8* use,Rewrite& W){
    const int n=P.n; if(n<=0)return 0; const u32 B=P.B; const Node* nd=P.nd.p; const int K=KILLS; std::vector<u32>&dl=W.dl,&ol=W.ol;
    i32* pred=W.tmp1.p; u16* cum=W.tmp3.p; // cum: absorbing steps accumulated along the chain
    std::vector<int> ends; u8* hasnext=W.tmp4.p; memset(hasnext,0,(size_t)n);
    for(int k=0;k<n;k++){ const Node&x=nd[k]; int bp=-1,bc=-1,which=0; int cnt=x.op==OP_MUX?3:2;
        for(int i=0;i<cnt;i++){ u32 v=i==0?x.a:i==1?(cnt==3?x.b>>1:x.b):x.c>>1; if(v>=B&&use[v-B]==1&&(int)cum[v-B]>bc){bc=cum[v-B];bp=(int)(v-B);which=i;} } (void)which;
        pred[k]=bp; int kc=(bp<0?0:bc)+(x.op!=OP_XOR&&x.op!=OP_PICK); cum[k]=(u16)std::min(kc,60000); if(bp>=0)hasnext[bp]=1; }
    for(int k=0;k<n;k++) if(cum[k]>K+8&&(use[k]!=1||!hasnext[k])) ends.push_back(k);
    if(ends.size()<8) return 0;
    // mark: seg[k] = chain id for kept steps; cut[k]=1 on the first kept step
    i32* seg=W.tmp2.p; memset(seg,0xff,(size_t)n*4); std::vector<int> first(ends.size());
    for(size_t e=0;e<ends.size();e++){ int k=ends[e],c0=0; for(;;){ seg[k]=(i32)e; c0+=nd[k].op!=OP_XOR; if(c0>=K||pred[k]<0)break; k=pred[k]; } first[e]=k; }
    // liveness with cuts applied
    u8* live=hasnext; memset(live,0,(size_t)n);
    for(u32 l:dl)if((l>>1)>=B)live[(l>>1)-B]=1; for(u32 l:ol)if((l>>1)>=B)live[(l>>1)-B]=1;
    auto mark=[&](u32 v){if(v>=B)live[v-B]=1;};
    for(int k=n-1;k>=0;k--) if(live[k]){ const Node&x=nd[k]; if(seg[k]>=0&&first[seg[k]]==k&&pred[k]>=0){ u32 pv=B+pred[k]; // cut
                if(x.op==OP_MUX){ if((x.a)!=pv)mark(x.a); if((x.b>>1)!=pv)mark(x.b>>1); if((x.c>>1)!=pv)mark(x.c>>1);} else {if(x.a!=pv)mark(x.a);if(x.b!=pv)mark(x.b);} }
            else if(x.op==OP_MUX){mark(x.a);mark(x.b>>1);mark(x.c>>1);} else {mark(x.a);mark(x.b);} }
    { int lv=0; for(int k=0;k<n;k++)lv+=live[k]; if((long long)(n-lv)*12<n) return 0; } // too little removed
    // rebuild
    u32* map=W.map.p; Builder bd(W.nd.p,B);
    std::vector<u32> S(ends.size(),1); u32 F=0; // S literal, 1 = constant one
    auto ml=[&](u32 l)->u32{u32 v=l>>1; return v>=B?map[v-B]^(l&1):l;};
    for(int k=0;k<n;k++) if(live[k]){ const Node&x=nd[k]; int e=seg[k]; u32 pv=pred[k]>=0?B+pred[k]:0; const bool cut=e>=0&&first[e]==k&&pred[k]>=0;
        auto g=[&](u32 l)->u32{ return cut&&(l>>1)==pv?(l&1):ml(l); };
        u32 a,b,s,r;
        if(x.op==OP_PICK){ bd.nd[bd.n]=x; map[k]=(B+(u32)bd.n++)<<1; continue; }
        if(x.op==OP_MUX){ s=g(x.a<<1);a=g(x.b);b=g(x.c); r=bd.Mux(s,a,b);
            if(e>=0&&pv){ u32 ky; if(x.a==pv)ky=bd.Xor(a,b); else if((x.b>>1)==pv)ky=s^1; else ky=s; S[e]=bd.And(S[e],ky);} 
            map[k]=r^(x.b&1); /* stored value = lit ^ phase(a) */ }
        else { a=g(x.a<<1);b=g(x.b<<1);
            switch(x.op){case OP_AND:r=bd.And(a,b);break;case OP_ANDN:r=bd.And(a^1,b);break;case OP_OR:r=bd.Or(a,b);break;default:r=bd.Xor(a,b);}
            map[k]=r;
            if(e>=0&&pv&&x.op!=OP_XOR){ const bool ya=x.a==pv; u32 o=ya?b:a; if(x.op==OP_AND)S[e]=bd.And(S[e],o); else if(x.op==OP_OR)S[e]=bd.And(S[e],o^1); else S[e]=bd.And(S[e],ya?b:a^1); } }
        if(e>=0&&ends[e]==k&&pred[first[e]]>=0) F=bd.Or(F,S[e]);
    }
    for(u32&l:dl)l=ml(l); for(u32&l:ol)l=ml(l);
    W.n=bd.n; W.ok=true;
#ifdef PROF
    if(n>1000)fprintf(stderr,"  cut chains %zu nodes %d -> %d\n",ends.size(),n,W.n);
#endif
    return F;
}
}
namespace {
#ifndef MERGETH
#define MERGETH 4
#endif
#ifndef FARSPAN
#define FARSPAN 3000
#endif
struct Step{i32 k;i32 arr;u8 yi,st;i32 other;u32 K,V;}; // other: opposite end of a merged run (valid at its two ends)
static void detectSteps(const Prog& P,const u8* use,std::vector<Step>& sp,int nthr){
    const int n=P.n; if(n<20000)return; const u32 B=P.B; const Node* nd=P.nd.p; sp.reserve(1<<16);
    { const int NT=std::max(1,nthr); std::vector<std::vector<Step>> loc(NT);
      #pragma omp parallel for schedule(static,1) num_threads(NT)
      for(int c=0;c<NT;c++){ auto&o=loc[c]; o.reserve(20000);
        for(int k=std::max(FARSPAN,(int)((long long)n*c/NT)),ke=(int)((long long)n*(c+1)/NT);k<ke;k++){ const Node&x=nd[k]; const bool mx=x.op==OP_MUX;
            if(!mx){ const u32 hi=std::max(x.a,x.b),lo=std::min(x.a,x.b); if(hi<B)continue; const i32 best=(i32)(hi-B); if(k-best>64||use[best]!=1||lo==hi)continue; const i32 arr=lo>=B?(i32)(lo-B):-1; if(k-arr<FARSPAN)continue; o.push_back({k,arr,(u8)(x.b==hi),0,-1,1,0}); continue; }
            const u32 v[3]={x.a,x.b>>1,x.c>>1}; int yi=-1; i32 best=-1; for(int i=0;i<3;i++) if(v[i]>=B&&(i32)(v[i]-B)>best){best=(i32)(v[i]-B);yi=i;} // latest operand
            if(best<0||k-best>64||use[best]!=1)continue; i32 arr=-1; bool ok=true; for(int i=0;i<3;i++) if(i!=yi){ i32 p=v[i]>=B?(i32)(v[i]-B):-1; arr=std::max(arr,p); if(v[i]==v[yi])ok=false; }
            if(!ok||k-arr<FARSPAN)continue; o.push_back({k,arr,(u8)yi,0,-1,1,0}); } }
      for(auto&o:loc)for(auto&st:o){ sp.push_back(st); } }
}
// Serial chains y' = g(y, x) whose side inputs x were computed long before: every step is y' = (y & K) ^ V, and steps
// compose. Adjacent steps are merged as soon as their inputs exist, so two values per run stay live instead of all x.
static void mergeChains(const Prog& P,std::vector<Step>& sp,Rewrite& W){
    const int n=P.n; if(n<20000)return; const u32 B=P.B; const Node* nd=P.nd.p; std::vector<u32>&dl=W.dl,&ol=W.ol;
    // steps: predecessor operand (0,1,2) and arrival time of the side inputs
    std::vector<i32> nextOf;
    if(sp.size()<256)return; i32* idx=W.tmp1.p; memset(idx,0xff,(size_t)n*4); for(size_t i=0;i<sp.size();i++)idx[sp[i].k]=(i32)i; // node -> step

    const int m=(int)sp.size(); nextOf.assign(m,-1); std::vector<i32> prevOf(m,-1);
    for(int i=0;i<m;i++){ const Node&x=nd[sp[i].k]; u32 v=sp[i].yi==0?x.a:sp[i].yi==1?(x.op==OP_MUX?x.b>>1:x.b):x.c>>1; i32 q=idx[v-B]; if(q>=0){nextOf[q]=i;prevOf[i]=q;} }
    // renumber steps chain by chain
    std::vector<Step> s2; s2.reserve(m+64); std::vector<i32> cs,ce; // chain [cs,ce)
    for(int i=0;i<m;i++) if(prevOf[i]<0){ int st=(int)s2.size(),len=0; for(int j=i;j>=0;j=nextOf[j])len++; if(len<4){for(int j=i;j>=0;j=nextOf[j])idx[sp[j].k]=-1;continue;}
        for(int j=i;j>=0;j=nextOf[j]){idx[sp[j].k]=(i32)s2.size();s2.push_back(sp[j]);} cs.push_back(st);ce.push_back((i32)s2.size()); }
    const int ms=(int)s2.size(); if(ms<256)return;
    std::vector<i32> chainOf(ms); for(size_t q=0;q<cs.size();q++)for(int i=cs[q];i<ce[q];i++)chainOf[i]=(i32)q;
    std::vector<u64> ev(ms); for(int i=0;i<ms;i++)ev[i]=(u64)(u32)(s2[i].arr+1)<<32|(u32)i; { std::vector<u64> tp(ms); for(int sh=32;sh<54;sh+=10){ u32 cn[1025]={0}; for(u64 e:ev)cn[((e>>sh)&1023)+1]++; for(int i=0;i<1024;i++)cn[i+1]+=cn[i]; for(u64 e:ev)tp[cn[(e>>sh)&1023]++]=e; ev.swap(tp);} }
    if((size_t)n+(size_t)ms*8+4096>W.nd.n)return;
    u32* mp=W.map.p; u32* map=mp+B; for(u32 v=0;v<B;v++)mp[v]=v<<1; Builder bd(W.nd.p,B); Node* out=W.nd.p;
    auto ml=[&](u32 l)->u32{return mp[l>>1]^(l&1);};
    // apply step i to a run (K,V): Y = (y0 & K) ^ V, in terms of stored node values
    auto apply=[&](const Step&s,u32&K,u32&V){ const Node&x=nd[s.k];
        if(x.op==OP_MUX){ const u32 f=x.b&1; // stored = mux ^ f
            if(s.yi==0){ u32 a=ml(x.b),b=ml(x.c); K=bd.And(K,bd.Xor(a,b)); V=bd.Mux(V,a,b)^f; }
            else if(s.yi==1){ u32 q=ml(x.a<<1),b=ml(x.c); K=bd.And(K,q^1); V=bd.Mux(q,V^f,b)^f; }
            else { u32 q=ml(x.a<<1),a=ml(x.b); K=bd.And(K,q); V=bd.Mux(q,a,V^(x.c&1))^f; } return; }
        u32 o=ml((s.yi==0?x.b:x.a)<<1);
        switch(x.op){ case OP_AND:K=bd.And(K,o);V=bd.And(V,o);break; case OP_OR:K=bd.And(K,o^1);V=bd.Or(V,o);break; case OP_XOR:V=bd.Xor(V,o);break;
            default: if(s.yi==0){K=bd.And(K,o);V=bd.And(V^1,o);} else {K=bd.And(K,o^1);V=bd.And(V,o^1);} } };
    auto isfree=[&](const Step&s){return s.arr<0;};
    auto direct=[&](const Step&s,u32 y)->u32{ const Node&x=nd[s.k]; if(x.op==OP_MUX){ const u32 f=x.b&1; if(s.yi==0)return bd.Mux(y,ml(x.b),ml(x.c))^f; if(s.yi==1)return bd.Mux(ml(x.a<<1),y^f,ml(x.c))^f; return bd.Mux(ml(x.a<<1),ml(x.b),y^(x.c&1))^f; }
        u32 o=ml((s.yi==0?x.b:x.a)<<1); switch(x.op){case OP_AND:return bd.And(y,o);case OP_OR:return bd.Or(y,o);case OP_XOR:return bd.Xor(y,o);default:return s.yi==0?bd.And(y^1,o):bd.And(y,o^1);} };
    auto arrive=[&](int i){ const int a=cs[chainOf[i]],b=ce[chainOf[i]]; s2[i].st=1; int l=i,r=i,slots=0,runs=0; 
        auto cost=[&](int j){ if(isfree(s2[j]))return 0; return 1+(nd[s2[j].k].op==OP_MUX); }; slots=cost(i);
        while(l>a&&s2[l-1].st){ if(s2[l-1].st==2){slots+=2;runs++;l=s2[l-1].other;} else {l--;slots+=cost(l);} }
        while(r+1<b&&s2[r+1].st){ if(s2[r+1].st==2){slots+=2;runs++;r=s2[r+1].other;} else {r++;slots+=cost(r);} }
        if(slots<MERGETH)return;
        u32 K=1,V=0; for(int j=l;j<=r;){ if(s2[j].st==2){ const u32 k2=s2[j].K,v2=s2[j].V; K=bd.And(K,k2);V=bd.Xor(bd.And(V,k2),v2); j=s2[j].other+1; } else {apply(s2[j],K,V);j++;} }
        s2[l].st=s2[r].st=2; s2[l].other=r; s2[r].other=l; s2[l].K=K;s2[l].V=V; };
    size_t ei=0; while(ei<ev.size()&&(ev[ei]>>32)==0){ s2[(u32)ev[ei]].st=1; ei++; } // inputs / state: available from the start, no slot needed
    for(int k=0;k<n;k++){ const Node&x=nd[k]; const int si=idx[k];
        if(si<0){
            if(x.op==OP_PICK){ out[bd.n]=x; map[k]=(B+(u32)bd.n++)<<1; } else
            if(x.op!=OP_MUX){ const u32 la=mp[x.a],lb=mp[x.b]; if(!((la|lb)&1)&&la&&lb&&la!=lb){ out[bd.n]={x.op,la>>1,lb>>1,0}; map[k]=(B+(u32)bd.n++)<<1; } else { map[k]=x.op==OP_AND?bd.And(la,lb):x.op==OP_ANDN?bd.And(la^1,lb):x.op==OP_OR?bd.Or(la,lb):bd.Xor(la,lb); } }
            else map[k]=bd.Mux(ml(x.a<<1),ml(x.b),ml(x.c))^(x.b&1);
        }
        else { const int q=chainOf[si]; if(si+1==ce[q]){ // last step: evaluate the whole chain
                const Step&f=s2[cs[q]]; const Node&z=nd[f.k]; const u32 yv=f.yi==0?z.a:f.yi==1?(z.op==OP_MUX?z.b>>1:z.b):z.c>>1; u32 y=map[yv-B];
                for(int j=cs[q];j<ce[q];){ if(s2[j].st==2){ y=bd.Xor(bd.And(y,s2[j].K),s2[j].V); j=s2[j].other+1; } else {y=direct(s2[j],y);j++;} }
                map[k]=y; } else map[k]=0; }
        while(ei<ev.size()&&(i32)(ev[ei]>>32)-1==k) arrive((int)(u32)ev[ei++]);
    }
    for(u32&l:dl)l=ml(l); for(u32&l:ol)l=ml(l);
    W.n=bd.n; W.ok=true;
#ifdef PROF
    fprintf(stderr,"  merge chains %zu steps %d nodes %d -> %d\n",cs.size(),ms,n,W.n);
#endif
}
}

static std::vector<uint64_t> simulateCore(const Circuit& c,const bool allowCut,bool& failed){
#ifdef PROF
    double T0_=nowms();
#endif
    const int B0=c.I+c.F+2, N=B0+c.G;
    std::vector<uint64_t> H(c.M,0);
    if(c.M<=0) return H;
    int nthr=omp_get_max_threads(); if(nthr>16)nthr=16; if(nthr<1)nthr=1;
    g_arena.init(nthr); g_arena.used=0; g_code.warm(nthr);
    #pragma omp parallel num_threads(nthr)
    g_scr[omp_get_thread_num()].need(700000);
    Buf<PG> pg(c.G);
    #pragma omp parallel for schedule(static) num_threads(nthr) if(c.G>20000)
    for(int k=0;k<c.G;k++){ const u64 t=c.type[k],a=(u32)c.in0[k],b=t==6?a:(u32)c.in1[k],d=t==7?(u32)c.in2[k]:b; pg[k].w=a|b<<20|d<<40|t<<60; }
    TICK("pack");
    Ports PT; findPorts(c,pg.p,PT,nthr); TICK("ports"); const int B=B0+(int)PT.root.size();
    Prog P; P.B=B; P.nd.alloc((size_t)c.G+c.G/8+c.O+1024); Buf<u32> lit(N);
    P.pick.clear(); build(c,pg.p,lit.p,P,nthr,PT);
    TICK("build");
    std::vector<u32> dl(c.F),ol(c.O); for(int f=0;f<c.F;f++)dl[f]=lit[c.d[f]]; for(int j=0;j<c.O;j++)ol[j]=lit[c.out[j]];
    u32 chk=0; std::atomic<int> bad{0};
    if(c.G>=20000){ const int n0=P.n; Buf<u8> use(n0); countUses(P,dl,ol,use.p); TICK("uses");
        Rewrite rc,rm; if(allowCut)rc.prep(P,dl,ol,(size_t)n0+n0/4+4096); rm.prep(P,dl,ol,(size_t)n0+n0/2+(1<<19));
        // both passes only read the node list; the cut test is cheap to rule out and wins when it applies
        std::vector<Step> steps; detectSteps(P,use.p,steps,nthr);
        #pragma omp parallel num_threads(2)
        { const int id=omp_get_thread_num(),nt=omp_get_num_threads(); if(id==0)mergeChains(P,steps,rm); if(allowCut&&(nt>1?id==1:id==0)) rc.chk=truncateChains(P,use.p,rc); }
        TICK("rewrite");
        Rewrite* w=rc.ok&&rc.chk?&rc:rm.ok?&rm:nullptr; if(w){ P.nd.swap(w->nd); P.n=w->n; dl.swap(w->dl); ol.swap(w->ol); if(w==&rc)chk=rc.chk; } }
    TICK("merge");
    const int n=P.n;
    P.last.alloc(B+n); P.memof.alloc(B+n); P.ffhead.alloc(n);
    memset(P.last.p,0,(size_t)(B+n)*4); memset(P.memof.p,0,(size_t)(B+n)*4); memset(P.ffhead.p,0xff,(size_t)n*4);
    P.ffnext.assign(c.F,-1); P.ffph.assign(c.F,0);
    int S=2000,nseg=0; P.locCap=2048; // segment size, enlarged below for circuits with many medium-lived values

    P.pickLeaf.resize(P.pick.size()); for(size_t i=0;i<P.pick.size();i++){ const Pick&q=P.pick[i]; const PTable&T=PT.tab[PT.rd[q.rd].tab]; P.pickLeaf[i]=T.leaf[((size_t)q.col<<T.k)+((size_t)q.off<<q.l)]-(c.I+2); }
    TICK(" g-init");
    Buf<u8> kill(n); // bits 0-2: last use of an operand from an earlier segment, bit 3: value outlives its segment, bit 4: feeds flip-flops / outputs
    #pragma omp parallel num_threads(nthr) if(n>20000)
    {
        const int T_=omp_get_num_threads(),me=omp_get_thread_num(); const int k0=(int)((long long)n*me/T_),k1=(int)((long long)n*(me+1)/T_);
        auto up=[&](u32 v,u32 k){ u32 cur=__atomic_load_n(&P.last[v],__ATOMIC_RELAXED); while(cur<k&&!__atomic_compare_exchange_n(&P.last[v],&cur,k,true,__ATOMIC_RELAXED,__ATOMIC_RELAXED)); };
        for(int k=k1-1;k>=k0;k--){ const Node&x=P.nd[k]; if(x.op==OP_PICK){ const Pick&q=P.pick[x.c]; int v=c.I+2+P.pickLeaf[x.c]; for(int i=0;i<(1<<q.l);i++,v+=PT.stride)up(v,k); } else if(x.op==OP_MUX){up(x.a,k);up(x.b>>1,k);up(x.c>>1,k);} else {up(x.a,k);up(x.b,k);} }
        #pragma omp barrier
        #pragma omp single
        { int cnt=0; for(int k=0;k<n;k+=16){ const int sp=(int)P.last[B+k]-k; cnt+=sp>=100&&sp<=3000; }
          if(PT.root.empty()&&(long long)cnt*16*100>(long long)n*30){S=SEGSZ;P.locCap=MAXLOC;}
#ifdef PROF
          fprintf(stderr," ZZ med %.1f%% S %d\n",cnt*1600.0/n,S);
#endif
        }
        for(int k=k0;k<k1;k++){ const Node&x=P.nd[k]; const bool mx=x.op==OP_MUX; const u32 sg=(u32)k/S; auto ends=[&](u32 v)->u32{ return v>=(u32)B&&P.last[v]==(u32)k&&(v-B)/S!=sg; };
            kill[k]=(u8)(ends(x.a)|ends(mx?x.b>>1:x.b)<<1|(mx?ends(x.c>>1):0)<<2|(P.last[B+k]/S>sg)<<3); }
    }
    nseg=(n+S-1)/S;
    // glob layout: 0..I-1 : PIs, I: ones, I+1: zero, then slots
    P.onesSlot=mk(K_GLOB,c.I);
    for(size_t i=0;i<PT.root.size();i++)P.memof[B0+i]=mk(K_LOC,P.locCap+(u32)i);
    P.memof[0]=mk(K_GLOB,c.I+1);
    for(int i=0;i<c.I;i++)P.memof[2+i]=mk(K_GLOB,i);
    std::vector<int>& fpos=P.fpos; fpos.resize(c.F); for(int f=0;f<c.F;f++)fpos[f]=f;
    int nslot=c.F;
    if(PT.stride){ // register file: one contiguous run per bit column (read by the sub-tree routines), padded against set conflicts
        std::fill(fpos.begin(),fpos.end(),-1); int at=0; for(auto&T:PT.tab)for(int j=0;j<T.ncol;j++){ at=(at+1)&~1; const int* L=&T.leaf[(size_t)j<<T.k]; bool fresh=true; for(int i=0;i<(1<<T.k);i++)if(fpos[L[i]-(c.I+2)]>=0)fresh=false;
            if(!fresh){PT.stride=0;break;} for(int i=0;i<(1<<T.k);i++)fpos[L[i]-(c.I+2)]=at++; at+=COLPAD; }
        if(!PT.stride){ if(!P.pick.empty())abort(); }
        for(int f=0;f<c.F;f++)if(fpos[f]<0)fpos[f]=at++; nslot=at; }
    else if(FFORD&&PT.root.empty()){ std::vector<u64> k(c.F); for(int f=0;f<c.F;f++)k[f]=(u64)(dl[f]>>1)<<32|(u32)f; std::sort(k.begin(),k.end()); for(int i=0;i<c.F;i++)fpos[(u32)k[i]]=i; } // state slots in update order: neighbours share cache lines
    for(int f=0;f<c.F;f++)P.memof[c.I+2+f]=mk(K_CUR,fpos[f]);
    TICK(" g-last");
    const u32 INF=0x7fffffff; const u32 fb=c.I+2; std::vector<std::pair<u32,int>> copies; // literal source -> FF, done after the digest
    P.outlit.resize(c.O); for(int j=0;j<c.O;j++){P.outlit[j]=ol[j];u32 v=P.outlit[j]>>1; if((int)v>=B||(v>=fb&&v<(u32)B0))P.last[v]=INF; if((int)v>=B)kill[v-B]|=16;}
    for(int f=0;f<c.F;f++){ u32 v=dl[f]>>1; if((int)v<B&&v>=fb&&v<(u32)B0)P.last[v]=INF; }
    P.chk=chk; if((int)(chk>>1)>=B){P.last[chk>>1]=INF;kill[(chk>>1)-B]|=16;}
    P.tmp.assign(c.F,0); P.cphead.alloc(n+1); memset(P.cphead.p,0xff,(size_t)(n+1)*4); P.cpnext.assign(c.F,-1);
    for(int f=0;f<c.F;f++){ u32 l=dl[f],v=l>>1; if((int)v<B){copies.push_back({l,fpos[f]});continue;}
        const int k=(int)v-B; kill[k]|=16; P.ffnext[f]=P.ffhead[k];P.ffhead[k]=f;P.ffph[f]=l&1; const u32 R=P.last[fb+f];
        if(R<=(u32)k){ if(!(l&1)&&!P.memof[v])P.memof[v]=mk(K_CUR,fpos[f]); } // old value dead: write in place
        else { P.tmp[f]=1; if(R==INF)copies.push_back({0xFFFFFFFFu,f}); else {P.cpnext[f]=P.cphead[R];P.cphead[R]=f;} } }
    TICK(" g-ff");
    int ng=c.I+2; const u32 nearBase=P.locCap+(u32)PT.root.size(); u32 nNear=0; { std::vector<u32> fr,fa; std::vector<std::vector<u32>> rel(nseg+1),rea(nseg+1); // short-lived values get their own compact pool
        Buf<u8> exact(n); memset(exact.p,0,(size_t)n); // slot can be recycled right at the last use
        auto get=[&](u32 L,int k,bool ex){ u32 sl; if(L-(u32)k<NEARSPAN){ if(!fa.empty()){sl=fa.back();fa.pop_back();} else sl=nNear++; if(!ex)rea[L/S].push_back(sl); return mk(K_LOC,nearBase+sl); }
            if(!fr.empty()){sl=fr.back();fr.pop_back();} else sl=ng++; if(!ex&&L!=INF)rel[L/S].push_back(sl); return mk(K_GLOB,sl); };
        auto drop=[&](u32 v){ if(v>=(u32)B&&exact[v-B]){ exact[v-B]=0; const u32 m=P.memof[v]; if((m>>28)==K_LOC)fa.push_back((m&0xFFFFFFF)-nearBase); else fr.push_back(m&0xFFFFFFF); } };
        for(int s=0;s<nseg;s++){ if(s){fr.insert(fr.end(),rel[s-1].begin(),rel[s-1].end());fa.insert(fa.end(),rea[s-1].begin(),rea[s-1].end());}
            const int e=std::min(n,(s+1)*S); for(int k=s*S;k<e;k++) if(const u32 kl=kill[k]){ u32 L=P.last[B+k]; bool sh=false; if(kl&7){ const Node&x=P.nd[k]; const bool mx=x.op==OP_MUX; if(kl&1)drop(x.a); if(kl&2)drop(mx?x.b>>1:x.b); if(kl&4)drop(x.c>>1); }
                for(int f=P.ffhead[k];f>=0;f=P.ffnext[f]) if(P.tmp[f]&&!P.ffph[f]&&!P.memof[B+k]){ L=std::max(L,P.last[fb+f]); sh=true; }
                if(!P.memof[B+k]&&(sh||(int)L>=e)){ const bool ex=!sh&&L!=INF; P.memof[B+k]=get(L,k,ex); exact[k]=ex; }
                for(int f=P.ffhead[k];f>=0;f=P.ffnext[f]) if(P.tmp[f]){ if(sh&&!P.ffph[f])P.tmp[f]=P.memof[B+k]; else P.tmp[f]=get(P.last[fb+f],k,false)|0x08000000u; } } } }
    P.nglob=ng; P.fn.resize(nseg);
    TICK("glob");
    // compile
    P.selBase=nearBase+nNear;
    std::vector<size_t> off(nseg+1,0); off[0]=65536;
    for(int s=0;s<nseg;s++){ size_t g=std::min(n,(s+1)*S)-s*S; off[s+1]=off[s]+((g*(PFMODE?112:80)+4096)&~(size_t)4095); }
    size_t csz=off[nseg]+(size_t)c.F*40+65536; // FF stores extra
    // FF stores: worst case 40 bytes each; distribute conservatively per segment
    { size_t add=0; for(int s=0;s<nseg;s++){ size_t cnt=0; int e=std::min(n,(s+1)*S); for(int k=s*S;k<e;k++) for(int f=P.ffhead[k];f>=0;f=P.ffnext[f])cnt++; for(int k=s*S;k<e;k++) for(int f=P.cphead[k];f>=0;f=P.cpnext[f])cnt++; off[s]+=add; add+=(cnt*48+4095)&~(size_t)4095; } csz=off[nseg]+add+65536; }
    u8* code=g_code.get(csz); if(!P.pick.empty()){ u8*q=code; for(int l=2;l<=7;l++){P.sub[l]=q;q=emitSub(q,l,1);} }
    std::vector<u32> clen(nseg);
    std::atomic<int> maxl{0}; std::atomic<size_t> tot{0};
    #pragma omp parallel num_threads(nthr) if(n>5000)
    { Scratch& sr=g_scr[omp_get_thread_num()]; sr.need((size_t)B+n); SegCompiler sc(P,sr.reg.data(),sr.nu,sr.np.data());
      #pragma omp for schedule(dynamic,1)
      for(int s=0;s<nseg;s++){ sc.maxloc=0; sc.compile(s*S,std::min(n,(s+1)*S),code+off[s]); P.fn[s]=(SegFn)(code+off[s]); clen[s]=(u32)(sc.e.p-(code+off[s])); tot+=clen[s]; int m=maxl; while(m<sc.maxloc&&!maxl.compare_exchange_weak(m,sc.maxloc)); }
    }
    TICK("compile");
#ifdef PROF
    if(c.G>1000)fprintf(stderr,"  nodes %d segs %d nglob %d near %d maxloc %d code %zu\n",n,nseg,ng,(int)nNear,(int)maxl,(size_t)tot);
#endif
    std::vector<u64> mixt((size_t)c.T*c.O);
    for(size_t i=0;i<mixt.size();i++)mixt[i]=mix64(i);
    int nb_=(c.M+255)/256;
#ifdef PROF
    if(getenv("NB")&&c.G>1000)nb_=atoi(getenv("NB"));
#endif
    const int nb=nb_; const int nloc=(int)(nearBase+nNear)+1+(int)PT.rd.size()*8;
    PortRt prt; prt.init(PT,[&](int s)->i32{u32 m=P.memof[s]; i32 i=(i32)(m&0xFFFFFFF); return (m>>28)==K_CUR?i:~i;});
    Tramp tramp=(Tramp)(code+csz-4096); emitTramp((u8*)tramp);
    // rings x stages
    int S_=STAGES;
#ifdef PROF
    if(getenv("STG"))S_=atoi(getenv("STG"));
#endif
    int V=VECS;
#ifdef PROF
    if(getenv("VEC"))V=atoi(getenv("VEC"));
#endif
    V=1; // near-slot memory is shared per thread: one vector per thread
    int nt=std::min(nthr,(nb+V-1)/V); if(nseg<64||nt<S_) S_=1; int R=nt/S_; nt=R*S_;
    const size_t fsz=(((size_t)nslot*32+64+4095)&~(size_t)4095)+256;
    const size_t gsz=(((size_t)ng*32+4095)&~(size_t)4095)+256;
    const size_t bsz=(fsz+gsz+sizeof(BState)+4095)&~(size_t)4095;
    Buf<u8> bbuf(bsz*nb+4096); u8* bmem=(u8*)(((size_t)bbuf.p+4095)&~(size_t)4095);
    const size_t lsz=((size_t)nloc*32+4096+4095)&~(size_t)4095, psz=(prt.bytes+4096+4095)&~(size_t)4095, qsz=((copies.size()+1)*32+4095)&~(size_t)4095; Buf<u8> tbuf((lsz+psz+qsz)*nt+4096);
    struct alignas(128) Pg{ std::atomic<long long> v{0}; };
    std::vector<Pg> prog(nt);
    std::vector<u64> cost(nseg); for(int s=0;s<nseg;s++) cost[s]=clen[s];
    std::vector<std::vector<int>> cut(R); // per ring: epochs*(S_+1)
    static const int epo[]={0,6,14,30,62,126,254,1<<30}; const int NE=7;
    std::vector<std::vector<u64>> segt(R,std::vector<u64>(nseg,0));
    auto mkcut=[&](const u64* w,double h0,double h1,int* out){ double tt=h0+h1; for(int s=0;s<nseg;s++)tt+=w[s]; double acc=h0; int s=0; out[0]=0; for(int q=1;q<S_;q++){ double tgt=tt*q/S_; while(s<nseg&&acc+w[s]*0.5<tgt){acc+=w[s];s++;} out[q]=s; } out[S_]=nseg; };
    for(int r=0;r<R;r++){cut[r].assign((size_t)NE*(S_+1),0); for(int e=0;e<NE;e++) mkcut(cost.data(),6000,8000,&cut[r][(size_t)e*(S_+1)]); }
#ifdef PROF
    std::vector<u64> busy(nt,0),tota(nt,0);
#endif
    #pragma omp parallel num_threads(nt)
    {
        const int id=omp_get_thread_num(); const int ring=id/S_, stg=id%S_;
        const int b0=(int)((long long)nb*ring/R), b1=(int)((long long)nb*(ring+1)/R), nbr=b1-b0;
u8* loc=(u8*)(((size_t)tbuf.p+4095)&~(size_t)4095)+(lsz+psz+qsz)*id; u8* ptab=loc+lsz; __m256i* cpt=(__m256i*)(ptab+psz);
        for(int bt=b0+stg;bt<b1;bt+=S_){ u8* m=bmem+bsz*bt; memset(m,0,bsz); BState*bs=(BState*)(m+fsz+gsz); bs->init(c.seed,bt); __m256i*gl=(__m256i*)(m+fsz); _mm256_store_si256(gl+c.I,_mm256_set1_epi8(-1)); }
        #pragma omp barrier
        std::atomic<long long>& mine=prog[id].v; std::atomic<long long>& prev=prog[stg?id-1:ring*S_+S_-1].v;
        long long item=0, seen=0; int ep=0; const int* ct=&cut[ring][0]; std::vector<u64>& sgt=segt[ring];
#ifdef PROF
        u64 tstart=__rdtsc();
#endif
        if(S_==1&&V>1){
            for(int g0=b0;g0<b1;g0+=V){ const int nv=std::min(V,b1-g0);
                for(int t=0;t<c.T;t++){
                    u8 *cu[16],*nx[16]; __m256i* gls[16]; BState* bs[16];
                    for(int v=0;v<nv;v++){ u8* m=bmem+bsz*(g0+v); cu[v]=m+0; nx[v]=m+0; gls[v]=(__m256i*)(m+fsz); bs[v]=(BState*)(m+fsz+gsz); bs[v]->inputs(gls[v],c.I); }
                    for(int s=0;s<nseg;s++) for(int v=0;v<nv;v++) tramp(cu[v],nx[v],gls[v],loc,&P.fn[s],&P.fn[s]+1);
                    for(int v=0;v<nv;v++) if(!bs[v]->finish(c,P,copies,&mixt[(size_t)t*c.O],cu[v],nx[v],gls[v],loc,cpt))bad.fetch_add(1);
                } }
        } else
        for(int t=0;t<c.T;t++){
            if(t==epo[ep+1]){ep++;ct=&cut[ring][(size_t)ep*(S_+1)];}
            const int sb=ct[stg],se=ct[stg+1]; const bool meas=S_>1&&t>=epo[ep]+2&&t<epo[ep+1]-2&&(t-epo[ep])<40&&ep+1<NE;
            for(int bi=0;bi<nbr;bi++,item++){
                if(S_>1){ long long need=stg?item+1:item-nbr+1; if(seen<need){ int sp=0; while((seen=prev.load(std::memory_order_acquire))<need){ _mm_pause(); if(++sp>20000){sp=0;SwitchToThread();} } } }
#ifdef PROF
                u64 tb=__rdtsc();
#endif
                u8* m=bmem+bsz*(b0+bi); u8* cur=m+0; u8* nxt=m+0; __m256i* gl=(__m256i*)(m+fsz); BState*bs=(BState*)(m+fsz+gsz);
                if(stg==0) bs->inputs(gl,c.I);
                if(!prt.r.empty()) prt.run((const __m256i*)cur,gl,ptab,(__m256i*)loc+P.locCap,(__m256i*)loc+P.selBase);
                if(se>sb){ if(meas){ u64 t0=__rdtsc(); for(int s=sb;s<se;s++){ tramp(cur,nxt,gl,loc,&P.fn[s],&P.fn[s]+1); u64 t1=__rdtsc(); sgt[s]+=t1-t0; t0=t1; } }
                    else tramp(cur,nxt,gl,loc,&P.fn[sb],&P.fn[0]+se); }
                if(stg==S_-1){ if(!bs->finish(c,P,copies,&mixt[(size_t)t*c.O],cur,nxt,gl,loc,cpt))bad.fetch_add(1);
                    if(S_>1&&ep+1<NE&&t==epo[ep+1]-2&&bi==nbr-1){ // rebalance for the next epoch
                        double sum=0; for(u64 x:sgt)sum+=(double)x; double cyc=sum/nseg; (void)cyc; int cnt=std::max(1,std::min(40,epo[ep+1]-2-epo[ep])-2)*nbr;
                        mkcut(sgt.data(),1500.0*cnt,2500.0*cnt,&cut[ring][(size_t)(ep+1)*(S_+1)]); std::fill(sgt.begin(),sgt.end(),0); } }
#ifdef PROF
                busy[id]+=__rdtsc()-tb;
#endif
                if(S_>1) mine.store(item+1,std::memory_order_release);
            }
        }
#ifdef PROF
        tota[id]=__rdtsc()-tstart;
#endif
        #pragma omp barrier
        #pragma omp for schedule(static)
        for(int bt=0;bt<nb;bt++) ((BState*)(bmem+bsz*bt+fsz+gsz))->digest(&H[0],bt,c.M);
    }
#ifdef PROF
    if(c.G>1000){fprintf(stderr,"  R=%d S=%d util%%:",R,S_);for(int i=0;i<nt;i++)fprintf(stderr," %d",(int)(100*busy[i]/tota[i]));fprintf(stderr,"\n");}
#endif
    TICK("run");
#ifdef PROF
    if(c.G>1000)fprintf(stderr,"  bad %d\n",(int)bad);
#endif
    failed=bad!=0;
    return H;
}

std::vector<uint64_t> simulate(const Circuit& c){
    bool failed=false; std::vector<uint64_t> H=simulateCore(c,true,failed);
    if(failed) H=simulateCore(c,false,failed);
    return H;
}
