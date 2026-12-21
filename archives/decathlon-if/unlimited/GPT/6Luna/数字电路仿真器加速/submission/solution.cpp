#include <cstdint>
#include <vector>
#include <queue>
#include <algorithm>
using U4 = uint64_t __attribute__((vector_size(32)));
struct GateOp { uint32_t a,b,c,dstType; };
struct GateOp16 { uint16_t a,b,c; uint32_t dstType; };
template<bool Branchless, bool MaskOutput, class Op>
static inline void runGateOps(U4* val, const Op* ops, int n, U4 valid) {
    #pragma GCC unroll 4
    for(int p=0;p<n;p++) {
        const Op& op=ops[p];
        U4 a=val[op.a], b=val[op.b], z={0,0,0,0};
        uint32_t code=op.dstType;
        if constexpr(Branchless) {
            if(code&0x10000000U) {
                U4 cc=val[op.c];
                z=b^((b^cc)&a);
            } else {
                uint64_t ma=0ULL-((code>>31)&1), mx=0ULL-((code>>30)&1), mn=0ULL-((code>>29)&1);
                U4 am{ma,ma,ma,ma}, xm{mx,mx,mx,mx}, nm{mn,mn,mn,mn};
                z=(((a&b)&am)|((a^b)&xm))^nm;
            }
        } else {
            int ty=code>>28;
            switch(ty) {
                case 0:z=a&b;break; case 1:z=a|b;break; case 2:z=a^b;break;
                case 3:z=(~(a&b))&valid;break; case 4:z=(~(a|b))&valid;break;
                case 5:z=(~(a^b))&valid;break; case 6:z=(~a)&valid;break;
                default:{ U4 cc=val[op.c]; z=(b&~a)|(cc&a);break; }
            }
        }
        if constexpr(MaskOutput) z=z&valid;
        val[code&0x0fffffffU]=z;
    }
}

struct Circuit {
    int I, F, G, O, M, T;
    uint64_t seed;
    std::vector<int> d;
    std::vector<uint8_t> type;
    std::vector<int> in0, in1, in2;
    std::vector<int> out;
};

static inline uint64_t smnext(uint64_t &s) {
    uint64_t z = (s += 0x9E3779B97F4A7C15ULL);
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
    return z ^ (z >> 31);
}
static inline uint64_t mix(uint64_t x) { return smnext(x); }

std::vector<uint64_t> simulate(const Circuit& c) {
    const int I=c.I,F=c.F,G=c.G,O=c.O,M=c.M,T=c.T;
    const int base=I+F+2, ns=base+G;
    int muxCount=0;
    for(uint8_t t:c.type) muxCount+=(t==7);
    std::vector<uint64_t> ans(M,0);
    if (!M || !T) return ans;

    // Topological order of the combinational network.
    // Ignore gates outside every observable output / register-input cone.
    std::vector<uint8_t> live(G,0);
    std::vector<int> todo;
    auto markSignal=[&](int s) { int k=s-base; if(k>=0 && k<G && !live[k]) { live[k]=1; todo.push_back(k); } };
    for(int s:c.out) markSignal(s);
    for(int s:c.d) markSignal(s);
    while(!todo.empty()) {
        int k=todo.back(); todo.pop_back();
        markSignal(c.in0[k]);
        if(c.type[k]!=6) markSignal(c.in1[k]);
        if(c.type[k]==7) markSignal(c.in2[k]);
    }
    auto gateOf=[&](int s)->int { int k=s-base; return (k>=0 && k<G)?k:-1; };
    std::vector<int> finish; finish.reserve(G);
    bool natural=true;
    for(int k=0;k<G && natural;k++) if(live[k]) {
        int a[3]={c.in0[k],c.in1[k],c.in2[k]};
        int n=c.type[k]==6?1:(c.type[k]==7?3:2);
        for(int q=0;q<n;q++){ int p=gateOf(a[q]); if(p>=k){natural=false;break;} }
    }
    std::vector<int> order;
    order.reserve(G);
    if(natural) {
        for(int k=0;k<G;k++) if(live[k]) order.push_back(k);
    } else {
        std::vector<int> indeg(G,0);
        std::vector<std::vector<int>> users(G);
        for(int k=0;k<G;k++) if(live[k]) {
            int a[3]={c.in0[k],c.in1[k],c.in2[k]};
            int n=c.type[k]==6?1:(c.type[k]==7?3:2);
            for(int q=0;q<n;q++){ int p=gateOf(a[q]); if(p>=0){indeg[k]++; users[p].push_back(k);} }
        }
        std::vector<uint8_t> seen(G,0);
        std::vector<std::pair<int,size_t>> stack;
        for(int root=0;root<G;root++) if(live[root] && indeg[root]==0 && !seen[root]) {
            seen[root]=1; stack.push_back({root,users[root].size()});
            while(!stack.empty()) {
                int k=stack.back().first;
                size_t &ix=stack.back().second;
                if(ix>0) {
                    int v=users[k][--ix];
                    if(!seen[v]) { seen[v]=1; stack.push_back({v,users[v].size()}); }
                } else { finish.push_back(k); stack.pop_back(); }
            }
        }
        order.assign(finish.rbegin(),finish.rend());
    }
    const int NG=(int)order.size();
    // Inputs are guaranteed acyclic.

    // Reuse storage as soon as a gate's final consumer has executed.
    std::vector<int> pos(G,-1), last(G,-1), slot(G,-1);
    for(int p=0;p<NG;p++) pos[order[p]]=p;
    auto noteUse=[&](int s,int p) { int g=s-base; if(g>=0 && g<G && live[g]) last[g]=std::max(last[g],p); };
    for(int p=0;p<NG;p++) {
        int k=order[p];
        noteUse(c.in0[k],p);
        if(c.type[k]!=6) noteUse(c.in1[k],p);
        if(c.type[k]==7) noteUse(c.in2[k],p);
    }
    for(int s:c.out) noteUse(s,NG);
    for(int s:c.d) noteUse(s,NG);
    std::vector<std::vector<int>> release(NG+1);
    for(int k:order) if(last[k]>=0) release[last[k]].push_back(k);
    std::vector<int> freeSlots;
    int nslots=0;
    for(int p=0;p<NG;p++) {
        for(int k:release[p]) freeSlots.push_back(slot[k]);
        int k=order[p];
        if(freeSlots.empty()) slot[k]=nslots++;
        else { slot[k]=freeSlots.back(); freeSlots.pop_back(); }
    }
    auto encode=[&](int s)->int {
        if(s==0) return 0;
        if(s==1) return 1;
        if(s<I+2) return 2+F+(s-2);
        if(s<base) return 2+(s-(I+2));
        return 2+F+I+slot[s-base];
    };
    const bool useBranchless=true;
    const bool narrow=useBranchless && (2LL+F+I+nslots)<=65536;
    std::vector<GateOp> ops;
    std::vector<GateOp16> ops16;
    if(narrow) ops16.reserve(NG); else ops.reserve(NG);
    for(int k:order) {
        uint32_t a=(uint32_t)encode(c.in0[k]);
        uint32_t b=(uint32_t)(c.in1[k]>=0?encode(c.in1[k]):0);
        uint32_t cc=(uint32_t)(c.in2[k]>=0?encode(c.in2[k]):0);
        uint32_t dt=(uint32_t)(2+F+I+slot[k]);
        uint8_t ty=c.type[k];
        if(ty==7) dt|=0x10000000U;
        else {
            bool ab=(ty==0||ty==1||ty==3||ty==4);
            bool xx=(ty==1||ty==2||ty==4||ty==5||ty==6);
            bool inv=(ty==3||ty==4||ty==5||ty==6);
            dt|=(uint32_t(ab)<<31)|(uint32_t(xx)<<30)|(uint32_t(inv)<<29);
        }
        if(narrow) ops16.push_back({(uint16_t)a,(uint16_t)b,(uint16_t)cc,dt});
        else ops.push_back({a,b,cc,dt});
    }
    std::vector<int> dref(F),oref(O);
    for(int f=0;f<F;f++) dref[f]=encode(c.d[f]);
    for(int j=0;j<O;j++) oref[j]=encode(c.out[j]);

    const int B=256, chunks=(M+B-1)/B;
    // Random inputs transposed into one 64-bit word per PI and time slice.
    std::vector<U4> pi((size_t)T*chunks*I);
    for(int m=0;m<M;m++) {
        uint64_t st=mix(c.seed ^ (uint64_t)m);
        int ch=m/B, bit=m%B, lane=bit/64, b=bit%64;
        for(int t=0;t<T;t++) {
            uint64_t r=smnext(st); size_t off=((size_t)t*chunks+ch)*I;
            while(r){ unsigned x=(unsigned)__builtin_ctzll(r); if(x<(unsigned)I) pi[off+x][lane]|=uint64_t(1)<<b; r&=r-1; }
        }
    }
    // Keep the digest in bit-sliced form.  For one output position with
    // weight h, every set bit of h toggles the entire excitation mask at
    // once.  This avoids enumerating every set excitation bit separately.
    const int blocks=(M+63)/64;
    std::vector<uint64_t> digestBits((size_t)64*blocks,0);
    std::vector<uint64_t> weight((size_t)T*O);
    for(int t=0;t<T;t++) for(int j=0;j<O;j++) weight[(size_t)t*O+j]=mix((uint64_t)t*(uint64_t)O+(uint64_t)j);
    // Process independent blocks. Each signal stores one bit per excitation.
    #pragma omp parallel
    {
        std::vector<U4> val(2+F+I+nslots);
        std::vector<U4> next(F);
        #pragma omp for schedule(static)
        for(int ch=0;ch<chunks;ch++) {
            U4 valid={~uint64_t(0),~uint64_t(0),~uint64_t(0),~uint64_t(0)};
            if(ch==chunks-1 && M%B) for(int l=0;l<4;l++){ int rem=M%B-l*64; valid[l]=rem>=64?~uint64_t(0):(rem<=0?0:((uint64_t(1)<<rem)-1)); }
            for(int f=0;f<F;f++) val[2+f]=U4{0,0,0,0};
            for(int t=0;t<T;t++) {
                val[0]=U4{0,0,0,0}; val[1]=valid;
                size_t po=((size_t)t*chunks+ch)*I;
                for(int i=0;i<I;i++) val[2+F+i]=pi[po+i];
                const bool partial=(ch==chunks-1 && (M%B)!=0);
                if(useBranchless) {
                    if(narrow) {
                        if(partial) runGateOps<true,true>(val.data(),ops16.data(),NG,valid);
                        else runGateOps<true,false>(val.data(),ops16.data(),NG,valid);
                    } else {
                        if(partial) runGateOps<true,true>(val.data(),ops.data(),NG,valid);
                        else runGateOps<true,false>(val.data(),ops.data(),NG,valid);
                    }
                } else {
                    if(narrow) {
                        if(partial) runGateOps<false,true>(val.data(),ops16.data(),NG,valid);
                        else runGateOps<false,false>(val.data(),ops16.data(),NG,valid);
                    } else {
                        if(partial) runGateOps<false,true>(val.data(),ops.data(),NG,valid);
                        else runGateOps<false,false>(val.data(),ops.data(),NG,valid);
                    }
                }
                for(int j=0;j<O;j++) {
                    U4 x=val[oref[j]]; uint64_t h=weight[(size_t)t*O+j];
                    for(int l=0;l<4;l++) {
                        uint64_t w=h;
                        const int block=ch*4+l;
                        if(block>=blocks) continue;
                        while(w) {
                            unsigned bit=(unsigned)__builtin_ctzll(w);
                            digestBits[(size_t)bit*blocks+block]^=x[l];
                            w&=w-1;
                        }
                    }
                }
                for(int f=0;f<F;f++) next[f]=val[dref[f]];
                for(int f=0;f<F;f++) val[2+f]=next[f];
            }
        }
    }
    for(int m=0;m<M;m++) {
        uint64_t h=0;
        const int block=m>>6;
        const uint64_t mask=uint64_t(1)<<(m&63);
        for(int b=0;b<64;b++)
            h|=(uint64_t)((digestBits[(size_t)b*blocks+block]&mask)!=0)<<b;
        ans[m]=h;
    }
    return ans;
}
