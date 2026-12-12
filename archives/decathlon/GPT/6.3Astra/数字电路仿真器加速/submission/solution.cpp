#include <cstdint>
#include <vector>
#include <algorithm>
#include <cstring>
#include <memory>
#include <immintrin.h>
#include <omp.h>
#include <atomic>
#include <utility>
#define WIN32_LEAN_AND_MEAN
#include <windows.h>

using namespace std;

struct Circuit {
    int I, F, G, O, M, T;
    uint64_t seed;
    std::vector<int> d;
    std::vector<uint8_t> type;
    std::vector<int> in0, in1, in2;
    std::vector<int> out;
};

namespace {
using U = uint64_t;

// Operations after folding inversions. Feed, Call and Fetch represent a matched
// subgraph, with as many externally visible internal wires as needed.
enum {AND, OR, XOR, ANDN, MUX};
enum {Feed = 5, Call = 6, Fetch = 7};

// Match against the actual wiring. Partial matches are harmless, since nodes
// outside the accepted units still go through the ordinary gate compiler.
struct Unit {
    vector<int> in;
    vector<pair<int, int>> out;
    int kernel = 0;
    bool active = false;
};

struct Units {
    vector<int> group;
    vector<Unit> u;
    int width = 0, space = 0;
    static int slot(int w, int y, int x, int j) {
        return w+(w*6+2)*y+x*6+j;
    }

    // In each row, walk back from the final carry, checking both XORs and
    // both carry terms. The links to the preceding row are checked as well.
    void detectMul(const Circuit& c) {
        int base = 2+c.I+c.F, N = base+c.G;
        group.assign(N, -1);
        vector<int> next(N), sums(N), heads;
        auto type = [&](int a)->int{return a>=base?c.type[a-base]:-1; };
        auto l = [&](int a) {return c.in0[a-base]; };
        auto r = [&](int a) {return c.in1[a-base]; };
        auto gate = [&](int a, int k, int x, int y) {
            return type(a)==k && l(a)==x && r(a)==y;
        };
        for (int i = base; i<N; i++) {
            if (type(i)==XOR) sums[l(i)] = i;
            if (type(i)==OR&&type(l(i))==AND&&type(r(i))==AND) {
                int a = l(l(i)), p = r(l(i));
                if (type(p)==AND) {
                    if (a==0) heads.push_back(i);
                    else if (type(a)==OR) next[a] = i;
                }
            }
        }
        auto findSum = [&](int x, int y) {
            if (gate(sums[x], XOR, x, y)) return sums[x];
            return 0;
        };
        if (heads.size()>8000) return;
        vector<Unit> candidates(heads.size());
        #pragma omp parallel for num_threads(8) schedule(static)
        for (int it = 0; it<(int) heads.size(); it++) {
            int head = heads[it];
            int w = 1, h = head;
            while (type(h)==OR&&type(r(h))==AND&&w<=32) {
                w++; h = r(r(h));
            }
            if ((w!=8&&w!=16&&w!=32)||(width&&width!=w)) continue;
            Unit m;
            m.kernel = 0; m.in.resize(w*2);
            m.out.reserve(6*w*w);
            auto record = [&](int v, int i, int j, int k) {m.out.emplace_back(v, slot(w, i, j, k)); };
            auto match = [&]() {
                int prev[33] = {}, tmp[33] = {}, row = head;
                // Row zero consists of partial products alone.
                int h = head;
                for (int j = w-1; j>=1; j--) {
                    if (type(h)!=OR||type(l(h))!=AND||type(r(h))!=AND) return false;
                    prev[j+1] = l(l(h)); h = r(r(h));
                }
                if (type(h)!=AND||prev[w]!=0) return false;
                prev[1] = l(h);
                if (type(prev[1])!=AND) return false;
                m.in[w] = r(prev[1]);
                for (int j = 1; j<w; j++) {
                    if (type(prev[j])!=AND||r(prev[j])!=m.in[w]) return false;
                    m.in[j] = l(prev[j]); record(prev[j], 0, j, 0);
                }
                if (type(r(h))!=AND) return false;
                m.in[0] = l(r(h));
                for (int i = 1; i<w; i++) {
                    if (type(row)!=OR||type(l(row))!=AND||type(r(l(row)))!=AND) return false;
                    int b = m.in[w+i] = r(r(l(row)));
                    int co = row;
                    for (int j = w-1; j>=1; j--) {
                        if (type(co)!=OR) return false;
                        int x = l(co), y = r(co);
                        if (type(x)!=AND||type(y)!=AND) return false;
                        int a = l(x), p = r(x), t = l(y), c0 = r(y);
                        if (a!=prev[j+1]||!gate(p, AND, m.in[j], b)||!gate(t, XOR, a, p)) return false;
                        int s = findSum(t, c0);
                        if (!s) return false;
                        record(p, i, j, 0); record(t, i, j, 1); record(x, i, j, 2);
                        record(y, i, j, 3); record(s, i, j, 4); record(co, i, j, 5);
                        tmp[j] = s;
                        co = c0;
                    }
                    if (type(co)!=AND||l(co)!=prev[1]||!gate(r(co), AND, m.in[0], b)) return false;
                    int p = r(co), s = findSum(prev[1], p);
                    if (!s) return false;
                    record(p, i, 0, 0); record(co, i, 0, 5); record(s, i, 0, 4);
                    tmp[w] = row; copy(tmp+1, tmp+w+1, prev+1); row = next[row];
                }
                return true;
            };
            if (match()) candidates[it] = move(m);
        }
        for (auto &m:candidates) {
            if (m.in.empty()) continue;
            int w = m.in.size()/2;
            if (width&&width!=w) continue;
            bool valid = true;
            for (auto [x, k]:m.out) if (group[x]!=-1) valid = false;
            if (!valid) continue;
            for (auto [x, k]:m.out) group[x] = u.size();
            width = w; space = slot(w, w, 0, 0);
            u.push_back(move(m));
        }
        if (width!=8) return;
        for (int co = base; co<N; co++) {
            if (type(co)!=OR||group[co]>=0) continue;
            int x = l(co), y = r(co);
            if (type(x)!=AND||type(y)!=AND) continue;
            int a = l(x), b = r(x), t = l(y), ci = r(y);
            if (!gate(t, XOR, a, b)) continue;
            int sm = findSum(t, ci);
            if (!sm||group[x]>=0||group[y]>=0||group[t]>=0||group[sm]>=0) continue;
            Unit m;
            m.kernel = -2;
            m.in = {a, b, ci};
            m.out = {{t, 0}, {x, 1}, {sm, 2}, {y, 3}, {co, 4}};
            for (auto [signal, k]:m.out) group[signal] = u.size();
            u.push_back(move(m));
        }
    }
    int rf = 0;
    // Place all words' bits of the same significance consecutively.
    int locRF(int x) const{
        if (!rf||x<65||x>=4161) return x;
        int w = 4096/rf;
        return 65+((x-65)%w)*rf+(x-65)/w;
    }
    void detectReg(const Circuit& c) {
        const int base = 2+c.I+c.F, N = base+c.G;
        // infer word width from the first layer of multiplexers
        int hist[65] = {};
        for (int i = 0; i<c.G; i++) if (c.type[i]==7&&c.in1[i]>=66&&c.in2[i]<4162) {
            int w = c.in2[i]-c.in1[i]; if (w==16||w==32||w==64) hist[w]++;
        }
        int w = max_element(hist, hist+65)-hist;
        if (!w) return;
        rf = 4096/w; space = rf+16;
        group.assign(N, -1);
        int levels = __builtin_ctz(rf);
        vector<int> roots, up(N), bottom;
        for (int i = 0; i<c.G; i++) if (c.type[i]==7&&c.in0[i]<base) {
            int x = c.in1[i];
            if (x>=base) up[x] = i+base;
            else if (x>=66&&x<66+w&&c.in2[i]==x+w) bottom.push_back(i+base);
        }
        for (int x:bottom) {
            for (int k = 1; k<levels; k++) x = up[x];
            if (x) roots.push_back(x);
        }
        if (roots.size()>16384) {rf = 0; return; }
        vector<Unit> candidates(roots.size());
        #pragma omp parallel for num_threads(8) schedule(static)
        for (int it = 0; it<(int) roots.size(); it++) {
            int i = roots[it];
            Unit m; m.kernel = 0; m.in.resize(levels, -1); m.out.reserve(rf);
            int start = -1;
            auto match = [&](auto&& match, int x, int k, int j)->bool{
                if (!k) {
                    if (!j) start = x;
                    return start>=66&&start<66+w&&x==start+j*w;
                }
                if (x<base||group[x]!=-1||c.type[x-base]!=7) return false;
                int a = c.in0[x-base];
                if (a>=base||a==1) return false;
                if (m.in[k-1]<0) m.in[k-1] = a;
                if (m.in[k-1]!=a) return false;
                if (!match(match, c.in1[x-base], k-1, j)||!match(match, c.in2[x-base], k-1, j+(1<<(k-1)))) return false;
                m.out.emplace_back(x, (int) m.out.size());
                return true;
            };
            if (match(match, i, levels, 0)) {
                m.kernel = start-1;
                candidates[it] = move(m);
            }
        }
        for (auto &m:candidates) if (m.kernel) {
            bool valid = true;
            for (auto [x, k]:m.out) if (group[x]!=-1) valid = false;
            if (!valid) continue;
            for (auto [x, k]:m.out) group[x] = u.size();
            u.push_back(move(m));
        }
        sort(u.begin(), u.end(), [](const Unit&a, const Unit&b) {
            return a.in==b.in?a.kernel<b.kernel:a.in<b.in;
        });
        for (int i = 0; i<(int) u.size(); i++) for (auto [x, k]:u[i].out) group[x] = i;
    }

    int ports = 0;
    // In each chain the old input must be the same flip-flop. Check sharing
    // of write data across words and sharing of selects within each word.
    void detectWrite(const Circuit& c) {
        if (!rf) return;
        int w = 4096/rf, base = 2+c.I+c.F;
        int z = c.d[0], p = 0;
        while (z>=base&&c.type[z-base]==7&&p<=32) {z = c.in1[z-base]; p++; }
        if (!p||p>32) return;
        Unit m;
        m.kernel = -1;
        m.in.assign((rf+w)*p, -1);
        m.out.resize(4096*p);
        for (int j = 0; j<4096; j++) {
            int x = c.d[j];
            for (int k = p-1; k>=0; k--) {
                if (x<base||group[x]>=0||c.type[x-base]!=7) return;
                int &s = m.in[(w+j/w)*p+k], &v = m.in[(j%w)*p+k];
                if (s>=0&&s!=c.in0[x-base]) return;
                if (v>=0&&v!=c.in2[x-base]) return;
                s = c.in0[x-base]; v = c.in2[x-base];
                m.out[(((j%w/8)*rf+j/w)*8+(j&7))*p+k] = {x, j*p+k};
                x = c.in1[x-base];
            }
            if (x!=j+66) return;
        }
        for (auto [x, k]:m.out) group[x] = u.size();
        u.push_back(move(m));
        ports = p;
        space = max(space, (rf+2*w)*p);
    }

    void detect(const Circuit& c) {
        if (c.I==64&&c.F>=4096&&count(c.type.begin(), c.type.end(), 7)>250000) detectReg(c);
        else if (count(c.type.begin(), c.type.end(), 0)>200000) detectMul(c);
        detectWrite(c);
    }
};

struct Op{int a, b, c, t; };
// A literal is 2 * node + inversion. Node zero is false. The third MUX
// operand has a spare bit to hold a relative inversion of the data inputs.
struct Graph {
    bool smallWindow = false, wideWindow = false;
    int base, n, writeFirst = 2000000000;
    vector<Op> ops;
    vector<int> result, uses;
    Units units;
    Graph(const Circuit& c, bool special = false) {
        if (special) units.detect(c);

        if (units.ports>=16) cache.resize(16384);
        int total = c.I+c.F+2+c.G;
        base = c.I+c.F+1;
        n = base;
        ops.reserve(total);
        ops.resize(base);
        // The packed entry changes from a gate description (three 19-bit
        // indices), or a unit reference, to its literal when compiled.
        constexpr U NODE = 1ULL<<63, UNIT = 1ULL<<62;
        constexpr int mask = (1<<19)-1;
        vector<U> id(total);
        id[0] = 0; id[1] = 1;
        for (int i = 2; i<=base; i++) id[i] = 2*i-2;
        for (int j = 0; j<c.G; j++) {
            id[base+1+j] = NODE|U(c.in0[j])|(U(max(c.in1[j], 0))<<19)|(U(max(c.in2[j], 0))<<38)|(U(c.type[j])<<57);
        }
        vector<unsigned char> keep;
        if (!units.u.empty()) {
            keep.resize(total);
            for (int i = 0; i<c.G; i++) {
                int x = i+base+1, k = units.group[x];
                if (k>=0) {id[x] = UNIT|k; continue; }
                keep[c.in0[i]] = 1;
                if (c.in1[i]>=0) keep[c.in1[i]] = 1;
                if (c.in2[i]>=0) keep[c.in2[i]] = 1;
            }
            for (int x:c.d) keep[x] = 1;
            for (int x:c.out) keep[x] = 1;
            for (auto &m:units.u) {
                for (int x:m.in) keep[x] = 1;
                keep[m.out.back().first] = 1;
            }
        }
        // Explicit postorder traversal handles very deep DAGs. If contracting
        // a group introduces a cycle, retry with individual gates.
        unique_ptr<int[]> stack(new int[4*total+100000]);
        int *sp = stack.get();
        for (int i:c.d)*sp++=i;
        for (int i:c.out)*sp++=i;
        if (units.rf) for (int i = (int) units.u.size()-1; i>=0; i--)*sp++=units.u[i].out.back().first;
        if (units.u.empty() && c.G>=8192) {
            int repeats = 0;
            for (int i = 0; i<8192; i++) repeats+=c.in0[i]==c.in1[i];
            smallWindow = repeats>200; wideWindow = repeats<45;
        }
        while (sp!=stack.get()) {
            int x = sp[-1];
            U f = id[x];
            if (f<NODE) {
                if (f<UNIT) {--sp; continue; }
                int k = int(f & (UNIT-1));
                auto& m = units.u[k];
                if (!m.active) {
                    m.active = true;
                    for (int a:m.in) if (id[a]>=UNIT)*sp++=a;
                    continue;
                }
                for (int a:m.in) if (id[a]>=UNIT) throw 0;
                if (m.kernel==-2) {
                    int a = id[m.in[0]], b = id[m.in[1]], ci = id[m.in[2]];
                    int t = simplify(XOR, a, b, 0), x = simplify(AND, a, b, 0);
                    int sm = simplify(XOR, t, ci, 0), y = simplify(AND, t, ci, 0);
                    int co = simplify(OR, x, y, 0);
                    int val[] = {t, x, sm, y, co};
                    for (auto [signal, part]:m.out) id[signal] = val[part];
                    --sp; continue;
                }
                int j = 0;
                if (m.kernel<0) writeFirst = n;
                for (int a:m.in) add(Feed, id[a]>>1, j++, id[a]&1);
                add(Call, m.kernel, 0);
                for (auto [v, slot]:m.out) if (keep[v]) id[v] = add(Fetch, slot, 0);
                --sp;
                continue;
            }
            int a = f&mask, b = (f>>19)&mask, z = (f>>38)&mask;
            U va = id[a], vb = id[b], vz = id[z];
            if ((va|vb|vz)>=UNIT) {
                *sp = a; sp+=(va>=UNIT);
                *sp = b; sp+=(vb>=UNIT);
                *sp = z; sp+=(vz>=UNIT);
                continue;
            }
            --sp;
            int t = (f>>57)&7;
            id[x] = t==6?int(va)^1:simplify(t, va, vb, vz);
        }
        for (int i:c.d) result.push_back(id[i]);
        for (int i:c.out) result.push_back(id[i]);

        uses.resize(n);
        for (int i:result) uses[i>>1] = 1;
        for (int i = n-1; i>=base; --i) if (uses[i]||ops[i].t>=Feed) {
            auto [a, b, z, t] = ops[i];
            if (t==Feed) uses[a] = max(uses[a], i);
            if (t>=Feed) continue;
            uses[a] = max(uses[a], i); uses[b] = max(uses[b], i); if (t==MUX) uses[z&0xffffff] = max(uses[z&0xffffff], i);
        }

    }
    vector<int> cache;
    int add(int t, int a, int b, int z = 0) {
        if ((t==AND||t==ANDN||t==OR)&&!cache.empty()&&(a<base||b<base)) {
            if (t!=ANDN&&a>b) swap(a, b);
            int &h = cache[(a*3644792311u+b*123456789u+0x9e3779b9u*t)>>18];
            if (h&&ops[h].a==a&&ops[h].b==b&&ops[h].t==t) return h*2;
            h = n;
        }
        ops.push_back({a, b, z, t});
        return 2*n++;
    }
    int binary(int t, int a, int b) {
        if (t==XOR) {
            if (a<2) return a^b;
            if (b<2) return a^b;
            if ((a>>1)==(b>>1)) return a^b;
            if (smallWindow) { int x = max(a, b), y = min(a, b);
                if ((x>>1)>=base) {
                    auto &o = ops[x>>1];
                    if (o.t==XOR) {
                        if (o.a==(y>>1)) return o.b*2^((x^y)&1);
                        if (o.b==(y>>1)) return o.a*2^((x^y)&1);
                    }
                }
            }
            return add(XOR, a>>1, b>>1)^((a^b)&1);
        }
        again:
        if (!a||!b||(a^b)==1) return 0;
        if (a==1||a==b) return b;
        if (b==1) return a;
        if (smallWindow) {
            if (a<b) swap(a, b);
            if ((a>>1)>=base) {
                auto [x, y, z, k] = ops[a>>1];
                if (k==AND||k==ANDN||k==OR) {
                    int inv = k==OR;
                    int j = x*2+(k!=AND), h = y*2+inv;
                    if ((j>>1)==(b>>1)||(h>>1)==(b>>1)) {
                        bool match = j==b||h==b;
                        if (!match) return ((a&1)^inv)?b:0;
                        if (!((a&1)^inv)) return a;
                        a = (j==b?h:j)^1; goto again;
                    }
                }
                if (k==XOR&&((x==(b>>1))||(y==(b>>1)))) {
                    int other = x^y^(b>>1);
                    a = other*2+1-((a^b)&1); goto again;
                }
            }
        }
        if (a&1) {
            if (b&1) return add(OR, a>>1, b>>1)^1;
            return add(ANDN, a>>1, b>>1);
        }
        if (b&1) return add(ANDN, b>>1, a>>1);
        return add(AND, a>>1, b>>1);
    }
    int simplify(int t, int a, int b, int z) {
        if (t==7) {
            if (a&1) swap(b, z);
            a&=~1;
            if (!a||b==z) return b;
            if ((b^z)==1) return binary(XOR, a, b);
            if (b==a||!b) return binary(AND, a, z);
            if (z==(a^1)||!z) return binary(AND, a^1, b);
            if (b==(a^1)||b==1) return binary(AND, a, z^1)^1;
            if (z==a||z==1) return binary(AND, a^1, b^1)^1;
            return add(MUX, a>>1, b>>1, z>>1 | (((b^z)&1)<<24))^(b&1);
        }
        int inv = t>=3;
        t-=3*inv;
        if (t==OR) return binary(AND, a^1, b^1)^1^inv;
        return binary(t, a, b)^inv;
    }
};

static inline U mix(U z) {
    z = (z^(z>>30))*0xBF58476D1CE4E5B9ULL;
    z = (z^(z>>27))*0x94D049BB133111EBULL;
    return z^(z>>31);
}
static constexpr U step = 0x9E3779B97F4A7C15ULL;
static inline U hash64(U x) {return mix(x+step); }

// x86-64 AVX2 emitter. A call computes one clock step for 256 or 512
// independent sequences. Code pages are writable only during construction.
// rcx is the workspace. Single mode reads FFs via rdx and writes via r8.
// Paired mode exchanges the (rcx, rdx) and (r8, r9) buffer pairs at the
// end of each small block, so both passes can use the same cached code.
struct Program {
    unsigned char *code, *p;
    size_t size;
    int space;
    bool paired = false;
    Program(size_t cap) {
        size = cap;
        code = p = (unsigned char*) VirtualAlloc(nullptr, cap, MEM_RESERVE|MEM_COMMIT, PAGE_READWRITE);
    }
    ~Program() {if (code) VirtualFree(code, 0, MEM_RELEASE); }
    bool seal() {
        DWORD old;
        return VirtualProtect(code, p-code, PAGE_EXECUTE_READ, &old)&&FlushInstructionCache(GetCurrentProcess(), code, p-code);
    }
    void byte(int x) {*p++=(unsigned char) x; }
    void dword(int x) {memcpy(p, &x, 4); p+=4; }
    // Three-operand VEX encodings. Prefer a low-numbered final register
    // when the operation commutes, to use the shorter two-byte prefix.
    void rr(int op, int d, int a, int b) {
        if (b>=8&&a<8&&op!=0xdf) swap(a, b);
        if (b<8) byte(0xc5);
        else {byte(0xc4); byte(0xc1-((d&8)<<4)); }
        byte((b<8?0xfd-((d&8)<<4):0x7d)-8*a);
        byte(op); byte(0xc0+((d&7)<<3)+(b&7));
    }
    int ffLimit = 0;
    void mem(int op, int d, int a, int off, int base = 1) {
        if (ffLimit) {
            if (base==2) base = 8;
            else if (base==1&&off>=65*32&&off<ffLimit) base = 2;
        }
        if (base>=8) {byte(0xc4); byte(0xc1-((d&8)<<4)); byte(0x7d-8*a); }
        else {byte(0xc5); byte(0xfd-((d&8)<<4)-8*a); }
        byte(op);
        int mod = ((d&7)<<3)+(base&7);
        if (off<128&&off>=-128) {byte(64+mod); byte(off); }
        else {byte(128+mod); dword(off); }
    }
    // Ten bases let 80 frequently reused slots use 8-bit displacements.
    static constexpr int ptr[10] = {0, 3, 6, 7, 5, 10, 11, 13, 14, 15};
    int pool = -200;
    void compact(int op, int d, int a, int index) {
        int b = ptr[index>>3];
        int dis = ((index&7)-4)*32;
        if (b>=8) {byte(0xc4); byte(0xc1-((d&8)<<4)); byte(0x7d-8*a); }
        else {byte(0xc5); byte(0xfd-((d&8)<<4)-8*a); }
        byte(op);
        byte(64+((d&7)<<3)+(b&7)); byte(dis);
    }
    void ref(int op, int d, int a, int slot) {
        if (unsigned(slot-pool)<80) compact(op, d, a, slot-pool);
        else mem(op, d, a, 32*slot);
    }
    void gpr(bool restore) {
        for (int i = 1; i<10; i++) if (i<5||i>6) {
            int b = ptr[i];
            byte(b>=8?0x4c:0x48); byte(restore?0x8b:0x89); byte(0x81+((b&7)<<3)); dword((pool+80)*32+i*8);
        }
    }
    void bases() {
        for (int i = 0; i<10; i++) {
            int b = ptr[i];
            byte(b>=8?0x4c:0x48); byte(0x8d); byte(0x81+((b&7)<<3)); dword((pool+8*i+4)*32);
        }
    }
    void save(bool restore) {
        for (int i = 6; i<=15; i++) mem(restore?0x6f:0x7f, i, 0, (i-16)*32);
    }
    using Fn = void(*)(void*, void*, void*, void*);
    void run(void* a, void* b, void* c, void* d) {((Fn) code)(a, b, c, d); }
};

struct Loc{int slot, reg; };

struct Use{int a, b, c; };
// Reverse scan for next uses, then a forward register allocator. A value
// stays in a YMM register until evicted. Spilled slots are recycled at the
// last read. Tap lists copy results directly to next-state / output slots.
struct Builder {
    Program &p;
    Graph &g;
    vector<Loc> loc;
    vector<Use> next;
    vector<int> first, tap, link, avail;
    int count, epoch;
    alignas(32) uint16_t pri[16];
    int owner[16];
    static constexpr int inf = 0x3fffffff;
    Builder(Program &p, Graph&g):p(p), g(g), loc(g.n, {0, -1}), next(g.n), first(g.n, inf), tap(g.n, -1), link(g.result.size()), count(g.base+g.units.width*8+(g.units.rf?g.units.space:0)), epoch(0) {
        for (int i = 0; i<(int) g.result.size(); ++i) {
            int k = g.result[i]>>1;
            link[i] = tap[k]; tap[k] = i;
        }
        if (g.units.ports) {
            for (int i = g.writeFirst; i<g.n&&g.ops[i].t==Feed; i++) {
                auto [a, b, z, t] = g.ops[i];
                if (a>=g.base&&g.ops[a].t<Feed) {
                    link.push_back(tap[a]); tap[a] = link.size()-1;
                    writeTap.push_back(b*2+z);
                    g.ops[i].b = -1;
                }
            }
        }
        for (int i = g.n-1; i>=g.base; --i) if (g.uses[i]||g.ops[i].t==Feed) {
            auto [a, b, c, t] = g.ops[i]; c&=0xffffff;
            if (t==Feed) {if (b<0) continue; next[i].a = first[a]; first[a] = i; continue; }
            if (t>=Feed) continue;
            next[i] = {first[a], first[b], first[c]};
            first[a] = first[b] = i; if (t==MUX) first[c] = i;
        }
        for (int i = 0; i<g.base; i++) loc[i].slot = g.units.locRF(i);
        memset(pri, 0, sizeof(pri)); memset(owner, 0, sizeof(owner));
        pri[13] = pri[14] = pri[15] = 65535;
    }
    int rank(int j) {return j==inf?0:max(1, 65535-(j-epoch)); }
    void reset(int i) {
        epoch = i;
        for (int k = 0; k<13; ++k) if (pri[k]) pri[k] = rank(first[owner[k]]);
    }
    // Free first, then farthest next use. YMM13-15 are reserved.
    int victim() {
        auto a = _mm_minpos_epu16(_mm_load_si128((__m128i*) pri));
        auto b = _mm_minpos_epu16(_mm_load_si128((__m128i*)(pri+8)));
        return _mm_extract_epi16(a, 0)<=_mm_extract_epi16(b, 0)?_mm_extract_epi16(a, 1):8+_mm_extract_epi16(b, 1);
    }
    int hot[80], top = 0;
    int alloc(int x = 0) {
        if (top&&g.uses[x]-x<440) return hot[--top];
        if (avail.empty()) return count++;
        int r = avail.back(); avail.pop_back(); return r;
    }
    void assign(int i, int r) {
        owner[r] = i; loc[i].reg = r; pri[r] = rank(first[i]);
    }
    void evict(int r) {
        if (pri[r]) {
            int x = owner[r], k = alloc(x);
            p.ref(0x7f, r, 0, k); loc[x] = {k, -1};
        }
    }
    void use(int x, int j) {
        int r = loc[x].reg;
        if (r>=0) {pri[r] = rank(j); first[x] = j; }

    }
    void release(int x, int j) {if (j==inf&&x>=g.base&&loc[x].reg<0) {int h = loc[x].slot; if (unsigned(h-p.pool)<80) hot[top++] = h; else avail.push_back(h); }}
    int load(int r, int x) {
        if (loc[x].reg>=0) return loc[x].reg;
        p.ref(0x6f, r, 0, loc[x].slot); return r;
    }
    void op(int t, int r, int a, int y) {
        int b = loc[y].reg;
        if (b>=0) p.rr(t, r, a, b);
        else p.ref(t, r, a, loc[y].slot);
    }
    vector<int> writeTap;
    void output(int i, int r) {
        for (int k = tap[i]; k>=0; k = link[k]) {
            int w = r;
            if (k>=(int) g.result.size()) {
                int y = writeTap[k-g.result.size()];
                if (y&1) {w = 14; p.rr(0xef, w, 15, r); }
                p.mem(0x7f, w, 0, temp(writeSlot(y>>1))); continue;
            }
            if (g.result[k]&1) {w = 14; p.rr(0xef, w, 15, r); }
            p.mem(0x7f, w, 0, 32*g.units.locRF(k+g.base-(int) g.result.size()+nout), 2);
        }
    }
    int temp(int slot) {return 32*(g.base+slot); }
    int inputSlot(int j) {return temp(j); }

    int row = 0;
    unsigned char *kernels[8][16];
    int observed[32*194];
    // Each small routine handles four consecutive columns. Common cases
    // leave two cells' internal signals in registers. Mask 15 materializes
    // all of them. Sums feed the next row and YMM11 carries across columns.
    void mulKernel() {
        int w = g.units.width;
        if (!w) return;
        p.byte(0xe9); auto fix = p.p; p.dword(0);
        for (int j = 0; j<w; j+=4) for (unsigned mask = 0; mask<16; mask++) {
            if (__builtin_popcount(mask)==1||mask==0) continue;
            if (__builtin_popcount(mask)>2&&mask!=15) continue;
            while ((uintptr_t) p.p%16) p.byte(0x90);
            kernels[j/4][mask] = p.p;
            int cnt = 0, carry = 11;
            for (int k = j; k<j+4; k++) {
                bool saved = mask&(1<<(k-j)), mem = mask==15;
                int a = k==w-1?w:k+1;
                int b = saved&&!mem?5*cnt:10;
                cnt+=saved;
                int dest = (saved&&!mem&&k<j+3)?b+4:11;
                int q = b+1, t = b+2, x = b+3;
                if (b==10) q = 13, t = 14, x = 10;
                p.mem(0xdb, b, 12, 32*k, 0);
                p.mem(0x6f, q, 0, temp(2*w+a));
                if (mem) p.mem(0x7f, b, 0, temp(3*w+1+(k-j)*6));
                p.rr(0xef, t, q, b);
                if (k) {
                    if (mem) p.mem(0x7f, t, 0, temp(3*w+1+(k-j)*6+1));
                    p.rr(0xdb, x, q, b);
                    p.rr(0xef, 13, t, carry);
                    p.rr(0xdb, q==13?14:q, t, carry);
                    if (q==13) q = 14;
                    p.rr(0xeb, dest, q, x);
                    p.mem(0x7f, 13, 0, temp(2*w+k));
                    if (mem) {
                        p.mem(0x7f, x, 0, temp(3*w+1+(k-j)*6+2));
                        p.mem(0x7f, q, 0, temp(3*w+1+(k-j)*6+3));

                    }
                } else {
                    p.rr(0xdb, dest, q, b); p.mem(0x7f, t, 0, temp(2*w));
                }
                if (mem) p.mem(0x7f, 11, 0, temp(3*w+1+(k-j)*6+5));
                carry = dest;
                if (k==w-1) p.mem(0x7f, 11, 0, temp(3*w));
            }
            p.byte(0xc3);
        }
        int d = p.p-fix-4; memcpy(fix, &d, 4);
    }
    void drain(int i, int r) {
        if (!i) return;
        if (tap[i]>=0) output(i, r);
        if (first[i]!=inf) {
            int k = alloc(); p.mem(0x7f, r, 0, k*32); loc[i] = {k, -1};
        }
    }
    bool directWord = false;
    void unit(int i, int t, int a, int b, int z) {
        if (t==Feed) {
            int w = g.units.width;
            if (!b||b==w) {
                directWord = a+w<=g.base&&(a>=65||a+w<=65);
                for (int k = 0; k<w&&directWord; k++) if (g.ops[i+k].a!=a+k||g.ops[i+k].c) directWord = false;
                int base = directWord&&a>=65?2:1;
                p.byte(b?0x4c:0x48); p.byte(0x8d); p.byte(0x80+(b?8:0)+base);
                p.dword(directWord?a*32:inputSlot(b));
            }
            if (directWord) return;
            int r = load(14, a);
            if (z) {p.rr(0xef, 14, 15, r); r = 14; }
            p.mem(0x7f, r, 0, inputSlot(b));
            use(a, next[i].a); release(a, next[i].a);
        } else if (t==Call) {
            for (int r = 0; r<13; r++) if (pri[r]) {evict(r); pri[r] = 0; }
            int w = g.units.width;
            memset(observed, 0, w*(w*6+2)*4);
            for (int j = i+1; j<g.n&&g.ops[j].t==Fetch; j++) if (g.uses[j]) observed[g.ops[j].a-w] = j;
            p.mem(0x6f, 12, 0, 0, 9);
            for (int j = 1; j<w; j++) {
                p.mem(0xdb, 0, 12, 32*j, 0);
                p.mem(0x7f, 0, 0, temp(2*w+j));
                drain(observed[j*6], 0);
            }
            p.rr(0xef, 0, 0, 0);
            p.mem(0x7f, 0, 0, temp(3*w));
            for (int y = 1; y<w; y++) {
                p.mem(0x6f, 12, 0, 32*y, 9);
                for (int j = 0; j<w; j+=4) {
                    int k = y*(6*w+2)+j*6;
                    int mask = 0;
                    for (int l = 0; l<4; l++) {
                        int *r = observed+k+l*6;
                        if (r[0]||r[1]||r[2]||r[3]||r[5]) mask|=1<<l;
                    }
                    if (__builtin_popcount(mask)>2) mask = 15;
                    while (__builtin_popcount(mask)<2) mask|=mask+1;
                    p.byte(0xe8); p.dword(kernels[j/4][mask]-p.p-4);
                    int pos = 0;
                    for (int l = 0; l<4; l++) {
                        int *r = observed+k+l*6;
                        static const int offsets[6] = {0, 2, 3, 1, 0, 4};
                        for (int rno = 0; rno<6; rno++) if (int v = r[rno]) {
                            if (rno==4||mask==15) {
                                p.mem(0x6f, 13, 0, temp(rno==4?2*w+j+l:3*w+1+6*l+rno)); drain(v, 13);
                            } else drain(v, (l==3&&rno==5)?11:pos+offsets[rno]);
                        }
                        if ((mask>>l)&1) pos+=5;
                    }
                }
            }
        }
    }
    int leaf[16][15], topList[16];
    unsigned char *lowCode[16], *highCode;
    // Split a read-port tree at 16 leaves. The lower routines retain
    // tapped intermediates and the upper routine combines subtree roots.
    void readKernel() {
        int n = g.units.rf;
        if (!n) return;
        p.byte(0xe9); auto fix = p.p; p.dword(0);
        int idx = 0, count = 0;
        auto assign = [&](auto&& assign, int start, int k)->void{
            if (k>1) {
                assign(assign, start, k-1);
                assign(assign, start+(1<<(k-1)), k-1);
            }
            if (k<=4) leaf[start/16][idx-count-15*(start/16)] = idx;
            else topList[count++] = idx;
            idx++;
        };
        assign(assign, 0, __builtin_ctz(n));
        for (int m = 0; m<16; m++) if (__builtin_popcount(m)==2||m==15) {
            while ((uintptr_t) p.p%32) p.byte(0x90);
            lowCode[m] = p.p;
            int pos = 0;
            auto merge = [&](int d, int sel, int x, int y) {
                p.rr(0xdb, 9, sel, y); p.rr(0xdf, d, sel, x); p.rr(0xeb, d, 9, d);
            };
            for (int h = 0; h<2; h++) {
                int root[2];
                for (int l = 0; l<2; l++) {
                    int j = 2*h+l;
                    bool save = m!=15&&(m>>j&1);
                    int a = save?pos:8, b = save?pos+1:14;
                    for (int k = 0; k<2; k++) {
                        int d = k?b:a;
                        p.mem(0xdf, d, 10, 128*j+64*k, 0);
                        p.mem(0xdb, 9, 10, 128*j+64*k+32, 0);
                        p.rr(0xeb, d, 9, d);
                        if (m==15) p.mem(0x7f, d, 0, temp(44+j*3+k));
                    }
                    int d = root[l] = save?pos+2:(l?8:6+h);
                    merge(d, 11, a, b);
                    if (save) pos+=3;
                    if (m==15) p.mem(0x7f, d, 0, temp(44+j*3+2));
                }
                merge(6+h, 12, root[0], root[1]);
            }
            merge(8, 13, 6, 7);
            p.byte(0x48); p.byte(0x05); p.dword(512); p.byte(0xc3);
        }
        while ((uintptr_t) p.p%32) p.byte(0x90);
        highCode = p.p; idx = 0;
        p.mem(0x6f, 14, 0, temp(4));
        auto tree = [&](auto&& tree, int start, int k, int d)->void{
            int sel = k<=5?k+9:9;
            if (k==5) {
                p.mem(0xdf, d, sel, temp(10+start/16));
                p.mem(0xdb, 8, sel, temp(10+start/16+1));
                p.rr(0xeb, d, 8, d);
            } else {
                tree(tree, start, k-1, d); tree(tree, start+(1<<(k-1)), k-1, d+1);
                if (k>5) p.mem(0x6f, 9, 0, temp(k-1));
                p.rr(0xdf, d, sel, d);
                p.rr(0xdb, d+1, sel, d+1);
                p.rr(0xeb, d, d+1, d);
            }
            p.mem(0x7f, d, 0, temp(26+idx++));
        };
        tree(tree, 0, __builtin_ctz(n), 0);
        p.byte(0xc3);
        int d = p.p-fix-4; memcpy(fix, &d, 4);
    }
    int prevSel[8] = {-1, -1, -1, -1, -1, -1, -1, -1};
    void read(int i, int t, int a, int b) {
        if (t==Feed) {
            if (prevSel[b]!=a) {
                if (b<4) p.mem(0x6f, 10+b, 0, loc[a].slot*32);
                else {
                    p.mem(0x6f, 0, 0, loc[a].slot*32);
                    p.mem(0x7f, 0, 0, temp(b));
                }
                prevSel[b] = a;
            }
        } else if (t==Call) {
            int n = g.units.rf;
            memset(observed, 0, n*4);
            for (int j = i+1; j<g.n&&g.ops[j].t==Fetch; j++) if (g.uses[j]) observed[g.ops[j].a] = j;
            p.byte(0x48); p.byte(0x8d); p.byte(0x82); p.dword(g.units.locRF(a)*32);
            for (int j = 0; j<n/16; j++) {
                auto get = [&](int k) {return observed[leaf[j][k]]; };
                int mask = 0;
                for (int l = 0; l<4; l++) {
                    int k = l*3+l/2;
                    if (get(k)||get(k+1)||get(k+2)) mask|=1<<l;
                }
                if (__builtin_popcount(mask)>2) mask = 15;
                while (__builtin_popcount(mask)<2) mask|=mask+1;
                p.byte(0xe8); p.dword(lowCode[mask]-p.p-4);
                p.mem(0x7f, 8, 0, temp(10+j));
                int pos = 0;
                for (int l = 0; l<4; l++) if (mask>>l&1) {
                    for (int k = 0; k<3; k++) if (int v = get(l*3+l/2+k)) {
                        if (mask==15) {p.mem(0x6f, 9, 0, temp(44+3*l+k)); drain(v, 9); }
                        else drain(v, pos+k);
                    }
                    pos+=3;
                }
                drain(get(6), 6); drain(get(13), 7); drain(get(14), 8);
            }
            p.byte(0xe8); p.dword(highCode-p.p-4);
            for (int j = 0; j<n/16-1; j++) if (int v = observed[topList[j]]) {
                p.mem(0x6f, 0, 0, temp(26+j)); drain(v, 0);
            }
        }
    }
    unsigned char *wk = nullptr;
    // Traverse all words in eight-bit slices. VPTEST allows inactive
    // writes to be skipped while preserving every intermediate tap.
    void writeKernel() {
        int n = g.units.rf, v = g.units.ports;
        if (!v) return;
        int w = 4096/n;
        p.byte(0xe9); auto fix = p.p; p.dword(0);
        while ((uintptr_t) p.p%32) p.byte(0x90);
        wk = p.p;
        for (int j = 0; j<8; j++) p.mem(0x6f, j, 0, 32*n*j, 0);
        for (int k = 0; k<v; k++) {
            // selector and eight data bits
            p.byte(0xc4); p.byte(0x41); p.byte(0x7d); p.byte(0x6f); p.byte(0x82); p.dword(32*k);
            unsigned char *skip = nullptr;
            if (v>=24) {
                p.byte(0xc4); p.byte(0x42); p.byte(0x7d); p.byte(0x17); p.byte(0xc0);
                p.byte(0x0f); p.byte(0x84); skip = p.p; p.dword(0);
            }
            for (int j = 0; j<8; j++) {
                p.byte(0xc4); p.byte(0x41); p.byte(0x3d); p.byte(0xdb); p.byte(0x8b); p.dword(32*(8*k+j));
                p.rr(0xdf, j, 8, j);
                p.rr(0xeb, j, 9, j);
            }
            if (skip) {int d = p.p-skip-4; memcpy(skip, &d, 4); }
            for (int j = 0; j<8; j++) {
                if (k==v-1) {
                    p.byte(0xc4); p.byte(0xc1); p.byte(0x7d); p.byte(0x7f); p.byte(0x81+j*8); p.dword(32*n*j);
                } else p.mem(0x7f, j, 0, temp((n+w)*v+8*k+j+12));
            }
        }
        p.byte(0xc3);
        int d = p.p-fix-4; memcpy(fix, &d, 4);
    }
    void writeGroup(int i, int t, int a, int b, int z) {
        int n = g.units.rf, v = g.units.ports, w = 4096/n;
        if (t==Feed) {
            int r = load(14, a);
            if (z) {p.rr(0xef, 14, 15, r); r = 14; }
            p.mem(0x7f, r, 0, temp(writeSlot(b)));
            use(a, next[i].a); release(a, next[i].a);
        } else if (t==Call) {
            row = -1;
            for (int r = 0; r<13; r++) if (pri[r]) {evict(r); pri[r] = 0; }
        } else {
            int word = a/(w*v), group = a/(8*v), bit = a/v%w;
            if (group!=row) {
                row = group;
                int dis = 32*(65+word+(bit&~7)*n);
                p.byte(0x48); p.byte(0x8d); p.byte(0x82); p.dword(dis);
                p.byte(0x4d); p.byte(0x8d); p.byte(0x88); p.dword(dis);
                p.byte(0x4c); p.byte(0x8d); p.byte(0x91); p.dword(temp((w+word)*v));
                if (!word) {
                    p.byte(0x4c); p.byte(0x8d); p.byte(0x99); p.dword(temp((bit&~7)*v));
                }
                p.byte(0xe8); p.dword(wk-p.p-4);
            }
            if (!g.uses[i]) return;
            int r = bit&7;
            if (a%v==v-1) {
                int *at = &tap[i];
                while (*at>=0) {
                    if (*at==a/v) {*at = link[*at]; break; }
                    at = &link[*at];
                }
            } else {
                int off = (n+w)*v+8*(a%v)+r+12;
                r = 9; p.mem(0x6f, r, 0, temp(off));
            }
            drain(i, r);
        }
    }
    int writeSlot(int b) {
        int v = g.units.ports, w = 4096/g.units.rf;
        return b>=w*v?b:(b/v&~7)*v+b%v*8+(b/v&7);
    }
    int nout;
    void block(unsigned char *&begin) {
        for (int k = 0; k<13; k++) if (pri[k]) {
            evict(k); pri[k] = 0;
        }
        if (!p.paired) return;
        // xchg rcx,r8; xchg rdx,r9; cmp rcx,r8; ja begin
        p.byte(0x4c); p.byte(0x87); p.byte(0xc1);
        p.byte(0x4c); p.byte(0x87); p.byte(0xca);
        p.byte(0x4c); p.byte(0x39); p.byte(0xc1);
        p.byte(0x0f); p.byte(0x87); p.dword(begin-p.p-4);
        begin = p.p;
    }
    void build(int O) {
        nout = O;
        p.save(false); mulKernel(); readKernel(); writeKernel();
        p.rr(0x76, 15, 0, 0);
        if (p.paired) {
            p.pool = count; count+=84;
            for (int i = 79; i>=0; i--) hot[top++] = p.pool+i;
            p.gpr(false);
        }
        auto begin = p.p; if (p.paired) p.bases();
        for (int i = 0; i<g.base; i++) if (tap[i]>=0) output(i, load(0, i));
        int limit = g.wideWindow?7168:14336;
        static const int opcodes[] = {0xdb, 0xeb, 0xef, 0xdf};
        for (int i = g.base; i<g.n; ++i) {

            if (p.paired && p.p-begin>limit) {block(begin); p.bases(); }
            if (!(i&16383)) reset(i);
            if (g.ops[i].t>=Feed) {
                auto [a, b, z, t] = g.ops[i]; if (b<0) continue; if (i>=g.writeFirst) writeGroup(i, t, a, b, z); else if (g.units.rf) read(i, t, a, b); else unit(i, t, a, b, z);
                continue;
            }
            if (!g.uses[i]) continue;
            auto [a, b, z, t] = g.ops[i]; int c = z&0xffffff;
            auto [na, nb, nc] = next[i];
            use(a, na); use(b, nb);
            if (t==MUX) use(c, nc);
            int r = victim();
            int spill = pri[r]?owner[r]:0;
            evict(r);
            if (spill) loc[spill].reg = r;
            if (t==MUX) {
                // selector, low input, high input
                int s = load(14, a);
                if (z>>24) {
                    if (loc[c].reg<0) {
                        // ANDN gives the complemented high input masked by s.
                        int u = load(13, c);
                        p.rr(0xdf, 13, u, s);
                    } else p.rr(0xdf, 13, loc[c].reg, s);
                } else op(0xdb, 13, s, c);
                op(0xdf, r, s, b); p.rr(0xeb, r, r, 13);
            } else {
                if (t!=ANDN&&loc[a].reg<0) {swap(a, b); swap(na, nb); }
                int x = load(loc[b].reg==r?14:r, a);
                op(opcodes[t], r, x, b);
            }
            if (spill) loc[spill].reg = -1;
            release(a, na); release(b, nb); if (t==MUX) release(c, nc);
            assign(i, r);
            if (tap[i]>=0) output(i, r);
        }
        block(begin); if (p.paired) p.gpr(true); p.save(true); p.byte(0xc5); p.byte(0xf8); p.byte(0x77); p.byte(0xc3);
        p.space = count;
    }
};

// The same literal representation also supports a 64-way interpreter.
static vector<U> portableSim(const Circuit& c, const Graph& g) {
    vector<U> res(c.M);
    #pragma omp parallel for if (c.M>64)
    for (int m = 0; m<c.M; m+=64) {
        int len = min(64, c.M-m);
        U s[64];
        for (int j = 0; j<len; j++) s[j] = hash64(c.seed^(m+j));
        vector<U> x(g.n), d(c.F);
        for (int t = 0; t<c.T; t++) {
            fill(x.begin()+1, x.begin()+1+c.I, 0);
            for (int j = 0; j<len; j++) {
                U v = mix(s[j]+=step);
                for (int i = 0; i<c.I; i++) x[1+i]|=((v>>i)&1)<<j;
            }
            for (int i = g.base; i<g.n; i++) {
                auto [a, b, z, k] = g.ops[i];
                U r = x[a], w = x[b];
                x[i] =  k==AND?r&w:k==OR?r|w:k==XOR?r^w:k==ANDN?~r&w:((x[z&0xffffff]^(0ULL-(z>>24)))&r)|(~r&w);
            }
            auto get = [&](int i) {int k = g.result[i]; return x[k>>1]^(0ULL-(k&1)); };
            for (int j = 0; j<c.O; j++) {
                U v = get(c.F+j), r = hash64((U) t*c.O+j);
                for (int l = 0; l<len; l++) if ((v>>l)&1) res[m+l]^=r;
            }
            for (int i = 0; i<c.F; i++) d[i] = get(i);
            copy(d.begin(), d.end(), x.begin()+1+c.I);
        }
    }
    return res;
}

struct alignas(32) Signal{U v[4]; };
// State 0 means both halves are owned together. A helper requests the
// second half with 1, then acquires its state at cycle (published value - 2).
struct alignas(64) Bundle {
    unique_ptr<Signal[]> buf;
    U s[512];
    __m256i sums[2][64]{};
    atomic<int> state{0};
    atomic<int> epoch{0};
};

template<int L> static void execute(const Circuit& c, Program& p, U* h, int m, Bundle &bundle, int lane = 0, int startAt = 0) {
    auto &buf = bundle.buf;
    int active = L-lane;
    auto *s = bundle.s+256*lane;
    auto *sums = bundle.sums+lane;
    int n = p.space+12;
    if (!lane) buf.reset(new Signal[n*L+2*(c.F+c.I+c.O+1)+12]);
    Signal *a = buf.get()+10, *b = a+n;
    Signal *r = a+n*L, *q = r+(c.F+c.I+c.O+1);
    if (!lane) {
        memset(a, 0, (c.F+c.I+1)*32); if (L==2) memset(b, 0, (c.F+c.I+1)*32); else memset(q, 0, (c.F+c.I+1)*32);

        for (int j = 0; j<256*L; j++) s[j] = hash64(c.seed^(m+j));
    } else {a = b; r = q; }
    for (int t = startAt; t<c.T; t++) {
        if constexpr (L==2) if (active==2) {
            bundle.epoch.store(t, memory_order_relaxed);
            if (bundle.state.load(memory_order_acquire)==1) {
                active = 1;
                bundle.state.store(2+t, memory_order_release);
            }
        }
        // Transpose 32 random words at a time using byte interleaving and
        // movemask. Keep the resulting lane permutation until final reduction.
        for (int j = 0; j<8*active; j++) {
            alignas(32) U v[32];
            for (int l = 0; l<32; l++) v[l] = mix(s[32*j+l]+=step);
            auto a0 = _mm256_load_si256((__m256i*) v);
            auto a1 = _mm256_load_si256((__m256i*)(v+4));
            auto a2 = _mm256_load_si256((__m256i*)(v+8));
            auto a3 = _mm256_load_si256((__m256i*)(v+12));
            auto a4 = _mm256_load_si256((__m256i*)(v+16));
            auto a5 = _mm256_load_si256((__m256i*)(v+20));
            auto a6 = _mm256_load_si256((__m256i*)(v+24));
            auto a7 = _mm256_load_si256((__m256i*)(v+28));
            __m256i w[8];
            auto pair0 = _mm256_unpacklo_epi8(a0, a1), pair1 = _mm256_unpackhi_epi8(a0, a1);
            auto pair2 = _mm256_unpacklo_epi8(a2, a3), pair3 = _mm256_unpackhi_epi8(a2, a3);
            auto pair4 = _mm256_unpacklo_epi8(a4, a5), pair5 = _mm256_unpackhi_epi8(a4, a5);
            auto pair6 = _mm256_unpacklo_epi8(a6, a7), pair7 = _mm256_unpackhi_epi8(a6, a7);
            auto p0 = _mm256_unpacklo_epi16(pair0, pair2), p1 = _mm256_unpackhi_epi16(pair0, pair2);
            auto p2 = _mm256_unpacklo_epi16(pair1, pair3), p3 = _mm256_unpackhi_epi16(pair1, pair3);
            auto p4 = _mm256_unpacklo_epi16(pair4, pair6), p5 = _mm256_unpackhi_epi16(pair4, pair6);
            auto p6 = _mm256_unpacklo_epi16(pair5, pair7), p7 = _mm256_unpackhi_epi16(pair5, pair7);
            w[0] = _mm256_unpacklo_epi32(p0, p4);
            w[1] = _mm256_unpackhi_epi32(p0, p4);
            w[2] = _mm256_unpacklo_epi32(p1, p5);
            w[3] = _mm256_unpackhi_epi32(p1, p5);
            w[4] = _mm256_unpacklo_epi32(p2, p6);
            w[5] = _mm256_unpackhi_epi32(p2, p6);
            w[6] = _mm256_unpacklo_epi32(p3, p7);
            w[7] = _mm256_unpackhi_epi32(p3, p7);
            Signal* vout = (j<8?a:b)+1;
            for (int l = 0; l<8; l++) {
                __m256i x = (l&1)?_mm256_unpackhi_epi64(w[l/2], w[l/2+4]):_mm256_unpacklo_epi64(w[l/2], w[l/2+4]);
                for (int z = 7; z>=0; --z) {
                    unsigned mask = _mm256_movemask_epi8(x);
                    memcpy((char*)&vout[8*l+z]+4*(j%8), &mask, 4);
                    x = _mm256_add_epi8(x, x);
                }
            }
        }
        if constexpr (L==2) p.run(a, r, active==1?a:b, active==1?r:q); else p.run(a, q, r, nullptr);
        for (int i = 0; i<active; i++) {
            Signal* state = i?q:r;
            if constexpr (L==2) memcpy((i?b:a)+c.I+1, state+c.I+1, c.F*32);
            for (int j = 0; j<c.O; j++) {
                // Accumulate the digest in bit planes, still 256 sequences wide.
                U vhash = hash64((U) t*c.O+j);
                __m256i v = _mm256_load_si256((__m256i*)&state[c.I+1+c.F+j]);
                while (vhash) {
                    int bit = __builtin_ctzll(vhash);
                    sums[i][bit] = _mm256_xor_si256(sums[i][bit], v);
                    vhash&=vhash-1;
                }
            }
        }
        if constexpr (L==1) swap(q, r);
    }
    if constexpr (L==2) if (active==2) bundle.state.store(c.T+2, memory_order_release);
    for (int i = 0; i<active; i++) for (int j = 0; j<64; j++) {
        U q[4];
        memcpy(q, &sums[i][j], 32);
        for (int k = 0; k<4; k++) {
            U v = q[k];
            while (v) {int z = __builtin_ctzll(v); h[i*256+k*64+(z&32)+(z%8)*4+(z%32)/8]^=1ULL<<j; v&=v-1; }
        }
    }
}
} // namespace

vector<U> simulate(const Circuit& c) {
    try {
        if (c.I!=64||c.M!=4096||c.G<100000) return portableSim(c, Graph(c));
        Graph g(c, true);

        Program p((size_t)(g.n+c.O+c.F+1)*64+1048576);
        if (!p.code) throw 0;
        p.paired = g.units.u.empty()&&g.n>400000;
        {
            if (!p.paired) p.ffLimit = g.base*32;
            Builder builder(p, g);
            builder.build(c.O);
        }
        if (!p.seal()) throw 0;
        vector<U> res(c.M);
        if (p.paired) {
            unique_ptr<Bundle[]> tasks(new Bundle[8]);
            #pragma omp parallel num_threads(8)
            {
                #pragma omp for nowait
                for (int j = 0; j<8; j++) execute<2>(c, p, res.data()+512*j, 512*j, tasks[j]);
                while (true) {
                    int ix = -1, cur = c.T-8;
                    for (int k = 0; k<8; k++) if (tasks[k].state.load(memory_order_relaxed)==0) {
                        int t = tasks[k].epoch.load(memory_order_relaxed);
                        if (t>0&&t<cur) {ix = k; cur = t; }
                    }
                    if (ix<0) break;
                    auto &s = tasks[ix].state;
                    int expect = 0;
                    if (!s.compare_exchange_strong(expect, 1)) continue;
                    while ((cur = s.load(memory_order_acquire))==1) _mm_pause();
                    int m = ix*512+256;
                    if (cur<c.T+2) execute<2>(c, p, res.data()+m, m, tasks[ix], 1, cur-2);
                }
            }
        } else {
            #pragma omp parallel for num_threads(16)
            for (int m = 0; m<c.M; m+=256) {Bundle task; execute<1>(c, p, res.data()+m, m, task); }
        }

        return res;
    } catch (int) {return portableSim(c, Graph(c)); }
}

