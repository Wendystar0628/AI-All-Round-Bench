// GPU path renderer: binned-SAH BVH2 built on the host (multi-threaded subtrees), flattened into
// 64-byte nodes with float child boxes (inflated by a tiny margin); triangles are stored in leaf
// order with precomputed edges. Device: one thread per pixel, warps of 32 pixels in 4x8 tiles.
// Each bounce runs the stages of render_math.cuh radiance<float> for the whole warp: closest hit
// by warp packet traversal (shared stack, every lane tests its own ray), shadow by packet any-hit,
// AO by per-thread any-hit. Per-pixel accumulation order matches the baseline (sum over samples in
// increasing order, divide by spp on the last pass).
#include "render_math.cuh"
#include <cuda_runtime.h>
#include <algorithm>
#include <atomic>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <thread>
#include <vector>

// Node layout: child 0 = (a: lo.xyz, ref) (b: hi.xyz, cnt); child 1 = (c, d) likewise.
// cnt > 0: leaf (ref = first triangle index); cnt == 0: inner (ref = node index); cnt == -1: unused.
// Boxes are stored as floats, inflated by BOX_EPS so that rounding can never cull a true hit.
struct alignas(16) GNode { float4 a, b, c, d; };
struct alignas(16) TriPre { float4 v0, e1, e2; };   // xyz used
struct alignas(16) Mat { float4 cm; };              // xyz = color, w = mirror
struct Dev { const GNode* nodes; const TriPre* pre; const Mat* mat; };

#define BOX_EPS 1e-4f
#ifndef SOL_MINB
#define SOL_MINB 4
#endif

static void ck(cudaError_t e, const char* what) {
    if (e != cudaSuccess) { fprintf(stderr, "solution: %s: %s\n", what, cudaGetErrorString(e)); exit(2); }
}

// ---------------------------------------------------------------- host: builder
namespace {
#ifndef SOL_BINS
#define SOL_BINS 32
#endif
constexpr int BINS = SOL_BINS;
#ifndef SOL_CT
#define SOL_CT 1.0f      // SAH traversal cost relative to one triangle test
#endif
#ifndef SOL_LEAF
#define SOL_LEAF 8       // leaf size threshold
#endif
struct BNode { float lo[3], hi[3]; int left, right, start, count; };

struct Item { float lo[3], hi[3], cen[3]; int idx; };

// Binned SAH over items that are permuted in place (sequential access; same split decisions as an
// index-based builder because the same comparisons run in the same order).
struct Builder {
    std::vector<Item> items;
    std::vector<int> order;
    std::vector<BNode> nodes;
    std::atomic<int> next;

    static float area(const float* a, const float* b) {
        float x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
        return x * y + y * z + z * x;
    }

    explicit Builder(const Scene& s) {
        const int N = s.triangle_count;
        const Triangle* T = s.triangles;
        items.resize(N);
        for (int i = 0; i < N; i++) {
            const Triangle& t = T[i];
            Item& it = items[i];
            for (int k = 0; k < 3; k++) {
                float a = t.v0[k], b = t.v1[k], c = t.v2[k];
                it.lo[k] = std::min(a, std::min(b, c));
                it.hi[k] = std::max(a, std::max(b, c));
                it.cen[k] = (it.lo[k] + it.hi[k]) * .5f;
            }
            it.idx = i;
        }
        nodes.resize(2 * size_t(N) + 1);
        next = 0;
        build(0, N, 0);
        nodes.resize(next.load());
        order.resize(N);
        for (int i = 0; i < N; i++) order[i] = items[i].idx;
    }

    int build(int b, int e, int depth) {
        BNode n{};
        float clo[3], chi[3];
        for (int k = 0; k < 3; k++) { n.lo[k] = clo[k] = 1e30f; n.hi[k] = chi[k] = -1e30f; }
        for (int i = b; i < e; i++) {
            const Item& t = items[i];
            for (int k = 0; k < 3; k++) {
                n.lo[k] = std::min(n.lo[k], t.lo[k]);
                n.hi[k] = std::max(n.hi[k], t.hi[k]);
                clo[k] = std::min(clo[k], t.cen[k]);
                chi[k] = std::max(chi[k], t.cen[k]);
            }
        }
        n.start = b; n.count = e - b; n.left = n.right = -1;
        int id = next++;
        nodes[id] = n;
        int cnt = e - b;
        if (cnt <= 2 || depth >= 60) return id;
        float best = 1e30f;
        int bestAxis = -1, bestBin = 0;
        // Bins of all three axes in one pass over the items (each item is read once).
        int bc[3][BINS] = {};
        float blo[3][BINS][3], bhi[3][BINS][3];
        float scale[3];
        bool valid[3];
        for (int k = 0; k < 3; k++) {
            float ext = chi[k] - clo[k];
            valid[k] = ext >= 1e-9f;
            scale[k] = valid[k] ? BINS / ext * (1 - 1e-6f) : 0.f;
            for (int j = 0; j < BINS; j++) for (int q = 0; q < 3; q++) { blo[k][j][q] = 1e30f; bhi[k][j][q] = -1e30f; }
        }
        for (int i = b; i < e; i++) {
            const Item& t = items[i];
            for (int k = 0; k < 3; k++) {
                if (!valid[k]) continue;
                int j = std::min(BINS - 1, int((t.cen[k] - clo[k]) * scale[k]));
                bc[k][j]++;
                for (int q = 0; q < 3; q++) {
                    blo[k][j][q] = std::min(blo[k][j][q], t.lo[q]);
                    bhi[k][j][q] = std::max(bhi[k][j][q], t.hi[q]);
                }
            }
        }
        for (int k = 0; k < 3; k++) {
            if (!valid[k]) continue;
            float rarea[BINS]; int rcnt[BINS];
            float alo[3] = {1e30f, 1e30f, 1e30f}, ahi[3] = {-1e30f, -1e30f, -1e30f};
            int ac = 0;
            for (int j = BINS - 1; j > 0; j--) {
                ac += bc[k][j];
                for (int q = 0; q < 3; q++) { alo[q] = std::min(alo[q], blo[k][j][q]); ahi[q] = std::max(ahi[q], bhi[k][j][q]); }
                rcnt[j] = ac;
                rarea[j] = ac ? area(alo, ahi) : 0;
            }
            for (int q = 0; q < 3; q++) { alo[q] = 1e30f; ahi[q] = -1e30f; }
            ac = 0;
            for (int j = 1; j < BINS; j++) {
                ac += bc[k][j - 1];
                for (int q = 0; q < 3; q++) { alo[q] = std::min(alo[q], blo[k][j - 1][q]); ahi[q] = std::max(ahi[q], bhi[k][j - 1][q]); }
                if (!ac || !rcnt[j]) continue;
                float c = area(alo, ahi) * ac + rarea[j] * rcnt[j];
                if (c < best) { best = c; bestAxis = k; bestBin = j; }
            }
        }
        float parentArea = area(n.lo, n.hi);
        float splitCost = float(SOL_CT) + (parentArea > 0 ? best / parentArea : float(cnt));
        if (cnt <= SOL_LEAF && float(cnt) <= splitCost) return id;
        int mid = -1;
        if (bestAxis >= 0) {
            int k = bestAxis;
            float ext = chi[k] - clo[k], scale = BINS / ext * (1 - 1e-6f), c0 = clo[k];
            mid = int(std::partition(items.begin() + b, items.begin() + e, [&](const Item& t) {
                return std::min(BINS - 1, int((t.cen[k] - c0) * scale)) < bestBin;
            }) - items.begin());
        }
        if (mid <= b || mid >= e) {
            if (cnt <= 15) return id;
            int axis = 0;
            for (int k = 1; k < 3; k++) if (chi[k] - clo[k] > chi[axis] - clo[axis]) axis = k;
            mid = (b + e) / 2;
            std::nth_element(items.begin() + b, items.begin() + mid, items.begin() + e,
                             [&](const Item& x, const Item& y) { return x.cen[axis] < y.cen[axis]; });
        }
        int l, r;
        if (cnt > 8192) {
            std::thread th([&] { l = build(b, mid, depth + 1); });
            r = build(mid, e, depth + 1);
            th.join();
        } else {
            l = build(b, mid, depth + 1);
            r = build(mid, e, depth + 1);
        }
        nodes[id].left = l; nodes[id].right = r; nodes[id].count = 0;
        return id;
    }
};

struct ChildInfo { float lo[3], hi[3]; int ref, cnt; };
int g_cnt = 0;
GNode* h_nodes = nullptr;

static float bitsToFloat(int x) { float f; memcpy(&f, &x, sizeof f); return f; }

static void packChild(const ChildInfo& c, float4& boxLo, float4& boxHi) {
    boxLo = make_float4(c.lo[0] - BOX_EPS, c.lo[1] - BOX_EPS, c.lo[2] - BOX_EPS, bitsToFloat(c.ref));
    boxHi = make_float4(c.hi[0] + BOX_EPS, c.hi[1] + BOX_EPS, c.hi[2] + BOX_EPS, bitsToFloat(c.cnt));
}

ChildInfo childOf(const Builder& B, int oc);

int emitInner(const Builder& B, int old) {
    int id = g_cnt++;
    ChildInfo c0 = childOf(B, B.nodes[old].left);
    ChildInfo c1 = childOf(B, B.nodes[old].right);
    GNode& g = h_nodes[id];
    packChild(c0, g.a, g.b);
    packChild(c1, g.c, g.d);
    return id;
}

ChildInfo childOf(const Builder& B, int oc) {
    const BNode& n = B.nodes[oc];
    ChildInfo c;
    for (int k = 0; k < 3; k++) { c.lo[k] = n.lo[k]; c.hi[k] = n.hi[k]; }
    if (n.left < 0) { c.ref = n.start; c.cnt = n.count; }
    else { c.ref = emitInner(B, oc); c.cnt = 0; }
    return c;
}

// Artificial root at index 0: child 0 = real root, child 1 unused.
void layoutTree(const Builder& B) {
    g_cnt = 1;
    ChildInfo c0 = childOf(B, 0);
    ChildInfo c1{};
    c1.cnt = -1;
    GNode& g0 = h_nodes[0];
    packChild(c0, g0.a, g0.b);
    packChild(c1, g0.c, g0.d);
}
} // namespace

// ---------------------------------------------------------------- device: traversal
// Ray data: origin, reciprocal direction and origin*reciprocal, so a slab bound is one FMA.
struct RP { float inv[3], oi[3]; };

__device__ __forceinline__ RP prepRay(const V<float>& ro, const V<float>& rd) {
    const float o[3] = {ro.x, ro.y, ro.z}, d[3] = {rd.x, rd.y, rd.z};
    RP r;
#pragma unroll
    for (int k = 0; k < 3; k++) {
        float v = fabsf(d[k]) < 1e-30f ? copysignf(1e-30f, d[k]) : d[k];
        r.inv[k] = 1.f / v;
        r.oi[k] = o[k] * r.inv[k];
    }
    return r;
}

// Slab test against a stored box; returns the entry parameter in tn.
__device__ __forceinline__ bool slab(const float4& lo, const float4& hi, const RP& r, float tmax, float& tn) {
    float t0 = 0.f, t1 = tmax;
    const float l[3] = {lo.x, lo.y, lo.z}, h[3] = {hi.x, hi.y, hi.z};
#pragma unroll
    for (int k = 0; k < 3; k++) {
        float a = fmaf(l[k], r.inv[k], -r.oi[k]);
        float b = fmaf(h[k], r.inv[k], -r.oi[k]);
        t0 = fmaxf(t0, fminf(a, b));
        t1 = fminf(t1, fmaxf(a, b));
    }
    tn = t0;
    return t0 <= t1;
}

// Same arithmetic as render_math.cuh intersect<float>; e1/e2 precomputed identically.
__device__ __forceinline__ bool triHit(const TriPre& t, const V<float>& o, const V<float>& d, float limit, float& dist) {
    V<float> a(t.v0.x, t.v0.y, t.v0.z), e1(t.e1.x, t.e1.y, t.e1.z), e2(t.e2.x, t.e2.y, t.e2.z);
    V<float> p = d.cross(e2);
    float det = e1.dot(p);
    if (fabsf(det) < 1e-10f) return false;
    float inv = 1.f / det;
    V<float> s = o - a;
    float u = s.dot(p) * inv;
    if (u < 0.f || u > 1.f) return false;
    V<float> q = s.cross(e1);
    float v = d.dot(q) * inv;
    if (v < 0.f || u + v > 1.f) return false;
    float dd = e2.dot(q) * inv;
    if (dd <= 0.0002f || dd >= limit) return false;
    dist = dd;
    return true;
}

// Any hit within (0, limit).
__device__ bool blockedQ(const Dev& D, const V<float>& ro, const V<float>& rd, float limit) {
    const RP r = prepRay(ro, rd);
    int stk[64];
    int sp = 0;
    int node = 0;
    while (true) {
        const GNode& n = D.nodes[node];
        const int r0 = __float_as_int(n.a.w), c0 = __float_as_int(n.b.w);
        const int r1 = __float_as_int(n.c.w), c1 = __float_as_int(n.d.w);
        float t0 = 0.f, t1 = 0.f;
        bool h0 = c0 != -1 && slab(n.a, n.b, r, limit, t0);
        bool h1 = c1 != -1 && slab(n.c, n.d, r, limit, t1);
        if (h0 && c0 > 0) {
            for (int i = r0; i < r0 + c0; i++) {
                float dd;
                if (triHit(D.pre[i], ro, rd, limit, dd)) return true;
            }
            h0 = false;
        }
        if (h1 && c1 > 0) {
            for (int i = r1; i < r1 + c1; i++) {
                float dd;
                if (triHit(D.pre[i], ro, rd, limit, dd)) return true;
            }
            h1 = false;
        }
        const bool i0 = h0 && c0 == 0;
        const bool i1 = h1 && c1 == 0;
        // Nearest child first: occluded rays find an occluder sooner (result is unchanged).
        if (i0 && i1) {
            if (t0 <= t1) { stk[sp++] = r1; node = r0; }
            else          { stk[sp++] = r0; node = r1; }
            continue;
        }
        if (i0) { node = r0; continue; }
        if (i1) { node = r1; continue; }
        if (sp == 0) return false;
        node = stk[--sp];
    }
}

// ---------------------------------------------------------------- device: warp packet traversal
// All 32 lanes of a warp traverse together: the node stack is uniform and lives in shared memory,
// every lane tests its own ray against the same nodes, and inactive lanes (dead paths, pixels past
// the image) are masked. Warp iterations equal the union of visited nodes rather than the slowest
// lane's count, which removes most SIMT idle time. Results are exact: a lane only accepts hits it
// would have accepted alone (closest: its own best distance; any-hit: its own limit).
#define FULLM 0xffffffffu

// Closest hit for the warp. Entries are code = parent*2 + slot (see GNode layout).
__device__ __forceinline__ void packetClosest(const Dev& D, const V<float>& ro, const V<float>& rd, const RP& r,
                                              bool active, int* st, float& outT, int& outId, float initBest, int initId) {
    const bool leader = (threadIdx.x & 31) == 0;
    int sp = 1;
    if (leader) st[0] = 0;   // code 0 = slot 0 of node 0 (the real root)
    __syncwarp();
    float best = active ? initBest : -1.f;   // best < 0 makes every slab test fail for dead lanes
    int bestId = initId;
    while (sp > 0) {
        const int code = st[--sp];
        const GNode& P = D.nodes[code >> 1];
        const float4 lo = (code & 1) ? P.c : P.a;
        const float4 hi = (code & 1) ? P.d : P.b;
        const int ref = __float_as_int(lo.w), cnt = __float_as_int(hi.w);
        if (cnt == -1) continue;
        if (cnt > 0) {
            float tn;
            const bool h = slab(lo, hi, r, best, tn);
            if (__any_sync(FULLM, h)) {
                const int e = ref + cnt;
                for (int i = ref; i < e; i++) {
                    float dd;
                    if (h && triHit(D.pre[i], ro, rd, best, dd)) { best = dd; bestId = i; }
                }
            }
            continue;
        }
        // Expand inner node 'ref': decide child order by vote over lanes, push valid children.
        const GNode& N = D.nodes[ref];
        const int c0 = __float_as_int(N.b.w), c1 = __float_as_int(N.d.w);
        float t0 = 0.f, t1 = 0.f;
        const bool v0 = c0 != -1 && slab(N.a, N.b, r, best, t0);
        const bool v1 = c1 != -1 && slab(N.c, N.d, r, best, t1);
        const bool a0 = __any_sync(FULLM, v0), a1 = __any_sync(FULLM, v1);
        const bool both = v0 && v1;
        const int votes0 = __popc(__ballot_sync(FULLM, both && t0 <= t1));
        const int votes1 = __popc(__ballot_sync(FULLM, both && t0 > t1));
        const bool zeroFirst = votes0 >= votes1;   // child 0 nearer on majority: pop it first
        if (a0 && a1) {
            if (leader) { st[sp] = ref * 2 + (zeroFirst ? 1 : 0); st[sp + 1] = ref * 2 + (zeroFirst ? 0 : 1); }
            sp += 2;
        } else if (a0) {
            if (leader) st[sp] = ref * 2;
            sp += 1;
        } else if (a1) {
            if (leader) st[sp] = ref * 2 + 1;
            sp += 1;
        }
        __syncwarp();
    }
    outT = best;
    outId = bestId;
}

// Any hit within (0, lim) for the warp; found[] is per lane. Lanes stop testing once occluded.
__device__ __forceinline__ bool packetAny(const Dev& D, const V<float>& ro, const V<float>& rd, const RP& r,
                                          float lim, bool active, int* st) {
    const bool leader = (threadIdx.x & 31) == 0;
    int sp = 1;
    if (leader) st[0] = 0;
    __syncwarp();
    bool found = !active;   // inactive lanes are treated as already resolved
    while (sp > 0) {
        if (__all_sync(FULLM, found)) break;
        const int code = st[--sp];
        const GNode& P = D.nodes[code >> 1];
        const float4 lo = (code & 1) ? P.c : P.a;
        const float4 hi = (code & 1) ? P.d : P.b;
        const int ref = __float_as_int(lo.w), cnt = __float_as_int(hi.w);
        if (cnt == -1) continue;
        if (cnt > 0) {
            float tn;
            const bool h = !found && slab(lo, hi, r, lim, tn);
            if (__any_sync(FULLM, h)) {
                const int e = ref + cnt;
                for (int i = ref; i < e; i++) {
                    float dd;
                    if (h && !found && triHit(D.pre[i], ro, rd, lim, dd)) found = true;
                }
            }
            continue;
        }
        const GNode& N = D.nodes[ref];
        const int c0 = __float_as_int(N.b.w), c1 = __float_as_int(N.d.w);
        float t0 = 0.f, t1 = 0.f;
        const bool v0 = !found && c0 != -1 && slab(N.a, N.b, r, lim, t0);
        const bool v1 = !found && c1 != -1 && slab(N.c, N.d, r, lim, t1);
        const bool a0 = __any_sync(FULLM, v0), a1 = __any_sync(FULLM, v1);
        const bool both = v0 && v1;
        const int votes0 = __popc(__ballot_sync(FULLM, both && t0 <= t1));
        const int votes1 = __popc(__ballot_sync(FULLM, both && t0 > t1));
        const bool zeroFirst = votes0 >= votes1;
        if (a0 && a1) {
            if (leader) { st[sp] = ref * 2 + (zeroFirst ? 1 : 0); st[sp + 1] = ref * 2 + (zeroFirst ? 0 : 1); }
            sp += 2;
        } else if (a0) {
            if (leader) st[sp] = ref * 2;
            sp += 1;
        } else if (a1) {
            if (leader) st[sp] = ref * 2 + 1;
            sp += 1;
        }
        __syncwarp();
    }
    return found;
}

// ---------------------------------------------------------------- device: path kernel
// One thread per pixel, one warp per 32 consecutive pixels. Each bounce runs the same stages as
// render_math.cuh radiance<float> for all lanes together: closest hit (packet), shading prep,
// shadow (packet any-hit), AO (packet any-hit per sample), shading. Lanes whose path ended stay
// masked. Pixel p uses the same camera and sample keys as the reference.
__global__ void __launch_bounds__(256, SOL_MINB) passKernel(Scene s, Dev D, float* out, int sid, int npix, int* hints) {
    __shared__ int sStack[8][72];
    int* st = sStack[threadIdx.x >> 5];
    // Warp = 4x8 pixel tile; block = 16x16 pixels (4 x 2 warps). Pixel index p = y*W + x is used for
    // the camera, sample keys and output layout, so results do not depend on the tile shape.
    const int w = threadIdx.x >> 5, ln = threadIdx.x & 31;
    const int gx = blockIdx.x * 16 + (w & 3) * 4 + (ln % 4);
    const int gy = blockIdx.y * 16 + (w >> 2) * 8 + (ln / 4);
    const bool inside = gx < s.width && gy < s.height;
    const int p = inside ? gy * s.width + gx : npix;
    bool alive = p < npix;
    V<float> ro, rd;
    if (alive) {
        Ray<float> cr = camera<float>(s, p, sid);
        ro = cr.o; rd = cr.d;
    } else {
        rd = V<float>(0.f, 0.f, 1.f);
    }
    V<float> result, through(1.f, 1.f, 1.f);
    for (int depth = 0; depth < s.max_depth; depth++) {
        if (!__any_sync(FULLM, alive)) break;
        const RP r = prepRay(ro, rd);
        float tHit;
        int id;
        float initBest = 1e20f;
        int initId = -1;
        if (depth == 0 && alive) {
            const int hint = hints[p];
            float dd;
            if (hint >= 0 && triHit(D.pre[hint], ro, rd, 1e20f, dd)) { initBest = dd; initId = hint; }
        }
        packetClosest(D, ro, rd, r, alive, st, tHit, id, initBest, initId);
        if (depth == 0 && p < npix) hints[p] = (alive && id >= 0) ? id : -1;
        const bool hitL = alive && id >= 0;
        if (alive && !hitL) {   // miss: add sky and end the path
            result = result + through * sky<float>(rd);
            alive = false;
        }
        // Shading geometry for hit lanes (divergent per lane, no warp collectives inside).
        V<float> n, pos, tx, ty;
        float cosine = 0.f;
        V<float> col(0.f, 0.f, 0.f);
        float mirror = 0.f;
        V<float> l = V<float>(s.light).unit();
        if (hitL) {
            const TriPre& tp = D.pre[id];
            const Mat& m = D.mat[id];
            n = V<float>(tp.e1.x, tp.e1.y, tp.e1.z).cross(V<float>(tp.e2.x, tp.e2.y, tp.e2.z)).unit();
            if (n.dot(rd) > 0) n = n * (-1.f);
            pos = ro + rd * tHit + n * 0.001f;
            cosine = n.dot(l);
            if (cosine < 0) cosine = 0;
            col = V<float>(m.cm.x, m.cm.y, m.cm.z);
            mirror = m.cm.w;
            const V<float> axis = fabsf(n.z) < 0.8f ? V<float>(0, 0, 1) : V<float>(0, 1, 0);
            tx = axis.cross(n).unit();
            ty = n.cross(tx);
        }
        // Shadow ray (only where cos > 0): any-hit toward the light.
        const bool shadowAct = hitL && cosine > 0;
        const RP rs = prepRay(pos, l);
        const bool occluded = packetAny(D, pos, l, rs, 1e20f, shadowAct, st);
        const float visible = (shadowAct && !occluded) ? 1.f : 0.f;
        // Ambient occlusion: s.ao rays per lane.
        int open = 0;
        for (int a = 0; a < s.ao; a++) {
            const uint32_t g = uint32_t(p);
            uint32_t key = s.seed + g * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu
                         + uint32_t(depth) * 0xc2b2ae35u + uint32_t(a) * 0x27d4eb2du;
            float x = 2.f * sample<float>(key ^ 0x68bc21ebu) - 1.f;
            float y = 2.f * sample<float>(key ^ 0x02e5be93u) - 1.f;
            float z = .25f + .75f * sample<float>(key ^ 0x967a889bu);
            V<float> dir = hitL ? (tx * x + ty * y + n * z).unit() : V<float>(0.f, 0.f, 1.f);
            const bool blockedA = hitL && blockedQ(D, pos, dir, s.ao_radius);
            open += (hitL && !blockedA) ? 1 : 0;
        }
        if (hitL) {
            const float ambient = s.ao ? float(open) / float(s.ao) : 1.f;
            const float value = .08f + .20f * ambient + .72f * cosine * visible;
            result = result + through * col * (value * (1.f - mirror));
            through = through * mirror;
            if (mirror == 0 || depth == s.max_depth - 1) {
                alive = false;
            } else {
                ro = pos;
                rd = (rd - n * (2.f * rd.dot(n))).unit();
            }
        }
    }
    if (p < npix) {
        float* o = out + 3 * size_t(p);
        float r = result.x, g = result.y, b = result.z;
        if (sid > 0) { r = o[0] + r; g = o[1] + g; b = o[2] + b; }
        if (sid == s.spp - 1) { float nn = float(s.spp); r = r / nn; g = g / nn; b = b / nn; }
        o[0] = r; o[1] = g; o[2] = b;
    }
}

// ---------------------------------------------------------------- host: entry points
static int g_cap = 0;
static int* d_hint = nullptr;
static int g_hintCap = 0;
static TriPre* h_pre = nullptr; static Mat* h_mat = nullptr;
static GNode* d_nodes = nullptr; static TriPre* d_pre = nullptr; static Mat* d_mat = nullptr;

static void releaseTris() {
    if (h_pre) cudaFreeHost(h_pre);
    if (h_mat) cudaFreeHost(h_mat);
    if (h_nodes) cudaFreeHost(h_nodes);
    if (d_nodes) cudaFree(d_nodes);
    if (d_pre) cudaFree(d_pre);
    if (d_mat) cudaFree(d_mat);
    h_pre = nullptr; h_mat = nullptr; h_nodes = nullptr; d_nodes = nullptr; d_pre = nullptr; d_mat = nullptr;
}

static void allocateTris(int tris) {
    releaseTris();
    size_t nn = 2 * size_t(tris) + 2;
    ck(cudaMallocHost(&h_nodes, nn * sizeof(GNode)), "pinned nodes");
    ck(cudaMallocHost(&h_pre, size_t(tris) * sizeof(TriPre)), "pinned tris");
    ck(cudaMallocHost(&h_mat, size_t(tris) * sizeof(Mat)), "pinned mats");
    ck(cudaMalloc(&d_nodes, nn * sizeof(GNode)), "dev nodes");
    ck(cudaMalloc(&d_pre, size_t(tris) * sizeof(TriPre)), "dev tris");
    ck(cudaMalloc(&d_mat, size_t(tris) * sizeof(Mat)), "dev mats");
    g_cap = tris;
}

void init(int max_triangles, int max_pixels, int max_samples) {
    (void)max_samples; (void)max_pixels;
    allocateTris(max_triangles > 0 ? max_triangles : 1);
}

void render(const Scene& scene, float* device_rgb) {
    const int N = scene.triangle_count;
    const int npix = scene.width * scene.height;
    if (N > g_cap) allocateTris(N);

    Builder B(scene);
    layoutTree(B);
    const int nodeCount = g_cnt;
    const Triangle* T = scene.triangles;
    for (int j = 0; j < N; j++) {
        const Triangle& t = T[B.order[j]];
        TriPre& p = h_pre[j];
        Mat& m = h_mat[j];
        p.v0 = make_float4(t.v0[0], t.v0[1], t.v0[2], 0.f);
        p.e1 = make_float4(t.v1[0] - t.v0[0], t.v1[1] - t.v0[1], t.v1[2] - t.v0[2], 0.f);
        p.e2 = make_float4(t.v2[0] - t.v0[0], t.v2[1] - t.v0[1], t.v2[2] - t.v0[2], 0.f);
        m.cm = make_float4(t.color[0], t.color[1], t.color[2], t.mirror);
    }
    ck(cudaMemcpy(d_nodes, h_nodes, size_t(nodeCount) * sizeof(GNode), cudaMemcpyHostToDevice), "upload nodes");
    ck(cudaMemcpy(d_pre, h_pre, size_t(N) * sizeof(TriPre), cudaMemcpyHostToDevice), "upload tris");
    ck(cudaMemcpy(d_mat, h_mat, size_t(N) * sizeof(Mat), cudaMemcpyHostToDevice), "upload mats");

    if (npix > g_hintCap) {
        if (d_hint) cudaFree(d_hint);
        ck(cudaMalloc(&d_hint, size_t(npix) * sizeof(int)), "hint buffer");
        g_hintCap = npix;
    }
    ck(cudaMemset(d_hint, 0xff, size_t(npix) * sizeof(int)), "hint reset");
    Dev dev{d_nodes, d_pre, d_mat};
    Scene d = scene;
    d.triangles = nullptr;
    for (int sid = 0; sid < scene.spp; sid++) {
        passKernel<<<dim3((scene.width + 15) / 16, (scene.height + 15) / 16), 256>>>(d, dev, device_rgb, sid, npix, d_hint);
    }
    ck(cudaGetLastError(), "launch");
}
