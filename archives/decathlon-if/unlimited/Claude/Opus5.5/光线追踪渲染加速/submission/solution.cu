// GPU ray tracer. Build (all on GPU): Morton sort (CUB) + H-PLOC clustering -> SAH leaf collapse -> BVH2 in DFS
// order, plus 8 ray-octant copies with near/far planes pre-swizzled. Trace: one thread per sample, warp segmented reduction.
#include "render_math.cuh"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>
#include <thread>
#include <chrono>
#include <functional>
#include <algorithm>
#include <atomic>
#include <cub/cub.cuh>

struct __align__(16) GNode { float4 a, b, c; int4 d; };
// a=(L.lo.x,L.hi.x,L.lo.y,L.hi.y) b=(R.lo.x,R.hi.x,R.lo.y,R.hi.y) c=(L.lo.z,L.hi.z,R.lo.z,R.hi.z)
// d=(left,right,leftCount,rightCount); count>0 -> leaf with tri start = index.

static Triangle* d_tris = nullptr;
static GNode* d_nodes = nullptr;
static GNode* d_onodes = nullptr; static size_t g_ostride = 0;
static float4* d_wt = nullptr;
static cudaStream_t stream;

static void ck(cudaError_t e) { if (e != cudaSuccess) { fprintf(stderr, "solution: %s\n", cudaGetErrorString(e)); exit(2); } }

__device__ __forceinline__ float3 f3(V<float> v) { return make_float3(v.x, v.y, v.z); }

// OCT: nodes point to 8 octant-specific copies of the tree in which every child box is stored as
// (near xyz, far xyz) planes for that ray-direction octant, so the slab test needs no per-axis min/max.
template<bool ANY, int STK, bool OCT>
__device__ __forceinline__ int traverse(const GNode* __restrict__ nodes, const float4* __restrict__ wt,
                                        float3 o, float3 d, float& tmax, size_t ostride) {
    float ix = 1.0f / (fabsf(d.x) > 1e-30f ? d.x : copysignf(1e-30f, d.x));
    float iy = 1.0f / (fabsf(d.y) > 1e-30f ? d.y : copysignf(1e-30f, d.y));
    float iz = 1.0f / (fabsf(d.z) > 1e-30f ? d.z : copysignf(1e-30f, d.z));
    float ox = o.x * ix, oy = o.y * iy, oz = o.z * iz;
    if (OCT) nodes += ostride * ((ix < 0 ? 1 : 0) | (iy < 0 ? 2 : 0) | (iz < 0 ? 4 : 0));
    int stack[STK]; int sp = 0;
    int node = 0; int hit = -1;
    while (true) {
        const float4 a = __ldg(&nodes[node].a), b = __ldg(&nodes[node].b), c = __ldg(&nodes[node].c);
        const int4 dd = __ldg(&nodes[node].d);
        float lmin, lmax, rmin, rmax;
        if (OCT) {
            lmin = fmaxf(fmaxf(fmaf(a.x, ix, -ox), fmaf(a.y, iy, -oy)), fmaxf(fmaf(a.z, iz, -oz), 0.0f));
            lmax = fminf(fminf(fmaf(a.w, ix, -ox), fmaf(b.x, iy, -oy)), fminf(fmaf(b.y, iz, -oz), tmax));
            rmin = fmaxf(fmaxf(fmaf(b.z, ix, -ox), fmaf(b.w, iy, -oy)), fmaxf(fmaf(c.x, iz, -oz), 0.0f));
            rmax = fminf(fminf(fmaf(c.y, ix, -ox), fmaf(c.z, iy, -oy)), fminf(fmaf(c.w, iz, -oz), tmax));
        } else {
            float l0x = fmaf(a.x, ix, -ox), l1x = fmaf(a.y, ix, -ox);
            float l0y = fmaf(a.z, iy, -oy), l1y = fmaf(a.w, iy, -oy);
            float l0z = fmaf(c.x, iz, -oz), l1z = fmaf(c.y, iz, -oz);
            float r0x = fmaf(b.x, ix, -ox), r1x = fmaf(b.y, ix, -ox);
            float r0y = fmaf(b.z, iy, -oy), r1y = fmaf(b.w, iy, -oy);
            float r0z = fmaf(c.z, iz, -oz), r1z = fmaf(c.w, iz, -oz);
            lmin = fmaxf(fmaxf(fminf(l0x, l1x), fminf(l0y, l1y)), fmaxf(fminf(l0z, l1z), 0.0f));
            lmax = fminf(fminf(fmaxf(l0x, l1x), fmaxf(l0y, l1y)), fminf(fmaxf(l0z, l1z), tmax));
            rmin = fmaxf(fmaxf(fminf(r0x, r1x), fminf(r0y, r1y)), fmaxf(fminf(r0z, r1z), 0.0f));
            rmax = fminf(fminf(fmaxf(r0x, r1x), fmaxf(r0y, r1y)), fminf(fmaxf(r0z, r1z), tmax));
        }
        bool hl = lmin <= lmax, hr = rmin <= rmax;
        #pragma unroll
        for (int side = 0; side < 2; side++) {
            bool h = side ? hr : hl;
            int cnt = side ? dd.w : dd.z;
            if (h && cnt > 0) {
                int st = side ? dd.y : dd.x;
                for (int k = st; k < st + cnt; k++) {
                    float4 v0 = __ldg(&wt[3 * k]), e1 = __ldg(&wt[3 * k + 1]), e2 = __ldg(&wt[3 * k + 2]);
                    float px = d.y * e2.z - d.z * e2.y, py = d.z * e2.x - d.x * e2.z, pz = d.x * e2.y - d.y * e2.x;
                    float det = e1.x * px + e1.y * py + e1.z * pz;
                    float adet = fabsf(det);
                    if (adet < 1e-10f) continue;
                    float sg = det > 0.0f ? 1.0f : -1.0f;
                    float sx = o.x - v0.x, sy = o.y - v0.y, sz = o.z - v0.z;
                    float un = (sx * px + sy * py + sz * pz) * sg;
                    if (un < 0.0f || un > adet * 1.000001f) continue;
                    float qx = sy * e1.z - sz * e1.y, qy = sz * e1.x - sx * e1.z, qz = sx * e1.y - sy * e1.x;
                    float vn = (d.x * qx + d.y * qy + d.z * qz) * sg;
                    if (vn < 0.0f || un + vn > adet * 1.000001f) continue;
                    float tn = (e2.x * qx + e2.y * qy + e2.z * qz) * sg;
                    if (tn <= 0.0f || tn > tmax * adet * 1.000001f) continue;
                    float inv = 1.0f / det;
                    float u = (sx * px + sy * py + sz * pz) * inv;
                    if (u < 0.0f || u > 1.0f) continue;
                    float v = (d.x * qx + d.y * qy + d.z * qz) * inv;
                    if (v < 0.0f || u + v > 1.0f) continue;
                    float t = (e2.x * qx + e2.y * qy + e2.z * qz) * inv;
                    if (t <= 0.0002f || t >= tmax) continue;
                    tmax = t; hit = __float_as_int(v0.w);
                    if (ANY) return hit;
                }
            }
        }
        bool il = hl && dd.z == 0, ir = hr && dd.w == 0;
        if (il && ir) {
            int nearN = dd.x, farN = dd.y;
            if (rmin < lmin) { nearN = dd.y; farN = dd.x; }
            stack[sp++] = farN; node = nearN;
        } else if (il) node = dd.x;
        else if (ir) node = dd.y;
        else {
            if (sp == 0) break;
            node = stack[--sp];
        }
    }
    return hit;
}

#ifndef AO_OCT
#define AO_OCT 0
#endif
template<int STK> struct GQuery {
    const Triangle* tris; const GNode* nodes; const float4* wt; const GNode* onodes; size_t ostride;
    __device__ const Triangle& triangle(int id) const { return tris[id]; }
    __device__ Hit<float> closest(Ray<float> r, float limit) {
        float t = limit; int id = traverse<false, STK, true>(onodes, wt, f3(r.o), f3(r.d), t, ostride);
        return Hit<float>{t, id};
    }
    __device__ bool shadow(V<float> o, V<float> d) {
        float t = 1e20f; return traverse<true, STK, true>(onodes, wt, f3(o), f3(d), t, ostride) >= 0;
    }
    __device__ bool occluded(V<float> o, V<float> d, float limit) {
        float t = limit; return traverse<true, STK, (AO_OCT != 0)>(AO_OCT ? onodes : nodes, wt, f3(o), f3(d), t, ostride) >= 0;
    }
    __device__ bool blocked(Ray<float> r, float limit) {
        float t = limit;
        if (AO_OCT || limit > 1e19f) return traverse<true, STK, true>(onodes, wt, f3(r.o), f3(r.d), t, ostride) >= 0;
        return traverse<true, STK, false>(nodes, wt, f3(r.o), f3(r.d), t, ostride) >= 0;
    }
};

#ifndef MINB
#define MINB 10
#endif
// Same sampling/shading contract as radiance() in render_math.cuh, with explicit shadow / AO queries.
template<int STK>
__device__ __forceinline__ V<float> radiance2(const Scene& s, int pixel, int sid, GQuery<STK>& query) {
    Ray<float> r = camera<float>(s, pixel, sid); V<float> result, through(1.0f, 1.0f, 1.0f);
    for (int depth = 0; depth < s.max_depth; depth++) {
        Hit<float> hit = query.closest(r, 1e20f);
        if (hit.id < 0) { result = result + through * sky<float>(r.d); break; }
        const Triangle& t = query.triangle(hit.id);
        V<float> n = (V<float>(t.v1) - V<float>(t.v0)).cross(V<float>(t.v2) - V<float>(t.v0)).unit();
        if (n.dot(r.d) > 0) n = n * -1.0f;
        V<float> p = r.o + r.d * hit.t + n * 0.001f;
        V<float> l = V<float>(s.light).unit(); float cosine = n.dot(l); if (cosine < 0) cosine = 0;
        float visible = cosine > 0 && !query.shadow(p, l) ? 1.0f : 0.0f;
        int open = 0;
        V<float> axis = fabsf(n.z) < 0.8f ? V<float>(0, 0, 1) : V<float>(0, 1, 0);
        V<float> tx = axis.cross(n).unit(), ty = n.cross(tx);
        for (int a = 0; a < s.ao; a++) {
            uint32_t key = s.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu + uint32_t(depth) * 0xc2b2ae35u + uint32_t(a) * 0x27d4eb2du;
            float x = 2.0f * sample<float>(key ^ 0x68bc21ebu) - 1.0f, y = 2.0f * sample<float>(key ^ 0x02e5be93u) - 1.0f;
            float z = 0.25f + 0.75f * sample<float>(key ^ 0x967a889bu);
            V<float> dir = (tx * x + ty * y + n * z).unit();
            open += !query.occluded(p, dir, s.ao_radius);
        }
        float ambient = s.ao ? float(open) / float(s.ao) : 1.0f;
        float value = 0.08f + 0.20f * ambient + 0.72f * cosine * visible;
        result = result + through * V<float>(t.color) * (value * (1.0f - t.mirror));
        through = through * t.mirror;
        if (t.mirror == 0) break;
        r = {p, (r.d - n * (2.0f * r.d.dot(n))).unit()};
    }
    return result;
}

#ifndef TB
#define TB 128
#endif
template<int STK>
__global__ void __launch_bounds__(TB, MINB) trace_kernel(Scene s, GQuery<STK> q, float* acc, long long offset, long long end) {
    long long i = offset + (long long)blockIdx.x * blockDim.x + threadIdx.x;
    float cx = 0, cy = 0, cz = 0; int key = -1;
    if (i < end) {
        int pixel = int(i / s.spp), sid = int(i % s.spp);
        V<float> c = radiance2<STK>(s, pixel, sid, q);
        cx = c.x; cy = c.y; cz = c.z; key = pixel;
    }
    int lane = threadIdx.x & 31;
    #pragma unroll
    for (int off = 1; off < 32; off <<= 1) {
        float x = __shfl_down_sync(0xffffffffu, cx, off);
        float y = __shfl_down_sync(0xffffffffu, cy, off);
        float z = __shfl_down_sync(0xffffffffu, cz, off);
        int k = __shfl_down_sync(0xffffffffu, key, off);
        if (lane + off < 32 && k == key) { cx += x; cy += y; cz += z; }
    }
    int prev = __shfl_up_sync(0xffffffffu, key, 1);
    if (key >= 0 && (lane == 0 || prev != key)) {
        atomicAdd(&acc[3 * key], cx); atomicAdd(&acc[3 * key + 1], cy); atomicAdd(&acc[3 * key + 2], cz);
    }
}

__global__ void scale_kernel(float* out, int n, float spp) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n) out[i] = out[i] / spp;
}

__global__ void warm_kernel() {}

// ---------------- GPU BVH build: Morton sort + H-PLOC + SAH leaf collapse ----------------
struct __align__(16) BNode { float lo[3]; int left; float hi[3]; int right; };
typedef unsigned long long u64;
#define FULLM 0xffffffffu
#define HP_INV 0xffffffffu
#ifndef HP_R
#ifndef HP_R2
#define HP_R 16
#else
#define HP_R HP_R2
#endif
#endif
#define HP_T 16
#ifndef C_TRI
#define C_TRI 1.0f
#endif
#ifndef C_NODE
#define C_NODE 1.0f
#endif
#ifndef MAXLEAF
#define MAXLEAF 8
#endif

static BNode* d_bn = nullptr;
static u64 *d_k0 = nullptr, *d_k1 = nullptr;
static int *d_v0 = nullptr, *d_v1 = nullptr;
static unsigned* d_cidx = nullptr;
static int *d_pidx = nullptr, *d_parent = nullptr, *d_visit = nullptr, *d_cnt = nullptr, *d_isz = nullptr;
static float* d_cost = nullptr;
static unsigned char* d_coll = nullptr;
static int* d_misc = nullptr;   // [0..5] centroid bounds (ordered ints), [8] node counter
static void* d_cub = nullptr; static size_t cubBytes = 0;
static int* h_misc = nullptr;

__device__ __forceinline__ int ford(float f) { int i = __float_as_int(f); return i >= 0 ? i : i ^ 0x7fffffff; }
__device__ __forceinline__ float iord(int i) { return __int_as_float(i >= 0 ? i : i ^ 0x7fffffff); }

__global__ void k_init(int* misc, int N) {
    if (threadIdx.x < 3) { misc[threadIdx.x] = 0x7fffffff; misc[3 + threadIdx.x] = int(0x80000000); }
    if (threadIdx.x == 0) { misc[8] = N; misc[10] = 0; }
}
__global__ void k_bounds(const Triangle* __restrict__ t, int N, int* misc) {
    float mn[3] = {1e30f, 1e30f, 1e30f}, mx[3] = {-1e30f, -1e30f, -1e30f};
    for (int i = blockIdx.x * blockDim.x + threadIdx.x; i < N; i += gridDim.x * blockDim.x) {
        const Triangle& tr = t[i];
        for (int k = 0; k < 3; k++) {
            float lo = fminf(tr.v0[k], fminf(tr.v1[k], tr.v2[k])), hi = fmaxf(tr.v0[k], fmaxf(tr.v1[k], tr.v2[k]));
            float c = 0.5f * (lo + hi); mn[k] = fminf(mn[k], c); mx[k] = fmaxf(mx[k], c);
        }
    }
    for (int k = 0; k < 3; k++) for (int o = 16; o; o >>= 1) { mn[k] = fminf(mn[k], __shfl_xor_sync(FULLM, mn[k], o)); mx[k] = fmaxf(mx[k], __shfl_xor_sync(FULLM, mx[k], o)); }
    if ((threadIdx.x & 31) == 0) for (int k = 0; k < 3; k++) { atomicMin(&misc[k], ford(mn[k])); atomicMax(&misc[3 + k], ford(mx[k])); }
}
__device__ __forceinline__ u64 expand21(u64 v) {
    v &= 0x1fffffull;
    v = (v | v << 32) & 0x1f00000000ffffull;
    v = (v | v << 16) & 0x1f0000ff0000ffull;
    v = (v | v << 8) & 0x100f00f00f00f00full;
    v = (v | v << 4) & 0x10c30c30c30c30c3ull;
    v = (v | v << 2) & 0x1249249249249249ull;
    return v;
}
__global__ void k_morton(const Triangle* __restrict__ t, int N, const int* __restrict__ misc, u64* keys, int* vals) {
    int i = blockIdx.x * blockDim.x + threadIdx.x; if (i >= N) return;
    const Triangle& tr = t[i];
    u64 q[3];
    for (int k = 0; k < 3; k++) {
        float lo = fminf(tr.v0[k], fminf(tr.v1[k], tr.v2[k])), hi = fmaxf(tr.v0[k], fmaxf(tr.v1[k], tr.v2[k]));
        float c = 0.5f * (lo + hi);
        float a = iord(misc[k]), b = iord(misc[3 + k]);
        float ext = b - a;
        float f = ext > 0 ? (c - a) / ext * 2097152.0f : 0.0f;
        f = fminf(fmaxf(f, 0.0f), 2097151.0f);
        q[k] = u64(f);
    }
    keys[i] = (expand21(q[0]) << 2) | (expand21(q[1]) << 1) | expand21(q[2]);
    vals[i] = i;
}
__global__ void k_leaves(const Triangle* __restrict__ t, int N, const int* __restrict__ vals, BNode* bn, unsigned* cidx) {
    int i = blockIdx.x * blockDim.x + threadIdx.x; if (i >= N) return;
    int p = vals[i]; const Triangle& tr = t[p];
    BNode b;
    for (int k = 0; k < 3; k++) { b.lo[k] = fminf(tr.v0[k], fminf(tr.v1[k], tr.v2[k])); b.hi[k] = fmaxf(tr.v0[k], fmaxf(tr.v1[k], tr.v2[k])); }
    b.left = p; b.right = -1;
    bn[i] = b; cidx[i] = unsigned(i);
}
__device__ __forceinline__ u64 hdelta(const u64* __restrict__ k, int i) {
    u64 x = k[i] ^ k[i + 1];
    return x ? (x | 0x8000000000000000ull) : u64(i ^ (i + 1));
}
__device__ __forceinline__ float bharea(float lx, float ly, float lz, float hx, float hy, float hz) {
    float x = hx - lx, y = hy - ly, z = hz - lz; return x * y + y * z + z * x;
}
__device__ void ploc_merge(int lane, int l, int r, int s, bool fin, BNode* bn, unsigned* cidx, int* parent, int* counter) {
    int lsz = min(s - l, HP_T), rsz = min(r - s + 1, HP_T);
    unsigned cl = lane < lsz ? __ldcg(&cidx[l + lane]) : HP_INV;
    unsigned cr = lane < rsz ? __ldcg(&cidx[s + lane]) : HP_INV;
    int nl = __popc(__ballot_sync(FULLM, cl != HP_INV)), nr = __popc(__ballot_sync(FULLM, cr != HP_INV));
    int src = (lane < nl ? lane : lane - nl) & 31;
    unsigned a = __shfl_sync(FULLM, cl, src), b = __shfl_sync(FULLM, cr, src);
    int n = nl + nr;
    unsigned c = lane < nl ? a : (lane < n ? b : HP_INV);
    float lx = 0, ly = 0, lz = 0, hx = 0, hy = 0, hz = 0;
    if (c != HP_INV) {
        const float4* p = reinterpret_cast<const float4*>(bn + c);
        float4 q0 = __ldcg(p), q1 = __ldcg(p + 1);
        lx = q0.x; ly = q0.y; lz = q0.z; hx = q1.x; hy = q1.y; hz = q1.z;
    }
    int th = fin ? 1 : HP_T;
    while (n > th) {
        u64 best = ~0ull;
        #pragma unroll
        for (int k = 1; k <= HP_R; k++) {
            float olx = __shfl_down_sync(FULLM, lx, k), oly = __shfl_down_sync(FULLM, ly, k), olz = __shfl_down_sync(FULLM, lz, k);
            float ohx = __shfl_down_sync(FULLM, hx, k), ohy = __shfl_down_sync(FULLM, hy, k), ohz = __shfl_down_sync(FULLM, hz, k);
            float ar = 3e38f;
            if (lane + k < n) {
                ar = bharea(fminf(lx, olx), fminf(ly, oly), fminf(lz, olz), fmaxf(hx, ohx), fmaxf(hy, ohy), fmaxf(hz, ohz));
                best = min(best, (u64(__float_as_uint(ar)) << 32) | unsigned(lane + k));
            }
            float au = __shfl_up_sync(FULLM, ar, k);
            if (lane >= k && lane < n) best = min(best, (u64(__float_as_uint(au)) << 32) | unsigned(lane - k));
        }
        int nn = int(best & 31u);
        int nnn = __shfl_sync(FULLM, nn, nn);
        bool valid = lane < n;
        bool mutual = valid && nnn == lane;
        unsigned cm = __ballot_sync(FULLM, mutual && lane < nn);
        if (cm == 0) { mutual = lane < 2; nn = lane == 0 ? 1 : (lane == 1 ? 0 : nn); cm = 1u; }
        bool creator = mutual && lane < nn;
        float plx = __shfl_sync(FULLM, lx, nn), ply = __shfl_sync(FULLM, ly, nn), plz = __shfl_sync(FULLM, lz, nn);
        float phx = __shfl_sync(FULLM, hx, nn), phy = __shfl_sync(FULLM, hy, nn), phz = __shfl_sync(FULLM, hz, nn);
        unsigned pc = __shfl_sync(FULLM, c, nn);
        int base = 0;
        if (lane == 0) base = atomicAdd(counter, __popc(cm));
        base = __shfl_sync(FULLM, base, 0);
        if (creator) {
            int idx = base + __popc(cm & ((1u << lane) - 1u));
            lx = fminf(lx, plx); ly = fminf(ly, ply); lz = fminf(lz, plz);
            hx = fmaxf(hx, phx); hy = fmaxf(hy, phy); hz = fmaxf(hz, phz);
            float4* p = reinterpret_cast<float4*>(bn + idx);
            __stcg(p, make_float4(lx, ly, lz, __int_as_float(int(c))));
            __stcg(p + 1, make_float4(hx, hy, hz, __int_as_float(int(pc))));
            __stcg(&parent[c], idx); __stcg(&parent[pc], idx);
            c = unsigned(idx);
        }
        bool keep = valid && !(mutual && !creator);
        unsigned km = __ballot_sync(FULLM, keep);
        int n2 = __popc(km);
        int sl = lane < n2 ? int(__fns(km, 0, lane + 1)) : lane;
        c = __shfl_sync(FULLM, c, sl);
        lx = __shfl_sync(FULLM, lx, sl); ly = __shfl_sync(FULLM, ly, sl); lz = __shfl_sync(FULLM, lz, sl);
        hx = __shfl_sync(FULLM, hx, sl); hy = __shfl_sync(FULLM, hy, sl); hz = __shfl_sync(FULLM, hz, sl);
        n = n2;
        if (lane >= n) c = HP_INV;
    }
    if (lane < HP_T && l + lane <= r) __stcg(&cidx[l + lane], lane < n ? c : HP_INV);
}
__global__ void __launch_bounds__(64) k_hploc(int N, const u64* __restrict__ keys, BNode* bn, unsigned* cidx, int* pidx, int* parent, int* counter) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    int lane = threadIdx.x & 31;
    int L = i, R = i, S = 0;
    bool active = i < N;
    while (__ballot_sync(FULLM, active)) {
        __threadfence();
        if (active) {
            int prev;
            if (L == 0 || (R != N - 1 && hdelta(keys, R) < hdelta(keys, L - 1))) {
                prev = atomicExch(&pidx[R], L);
                if (prev != -1) { S = R + 1; R = prev; }
            } else {
                prev = atomicExch(&pidx[L - 1], R);
                if (prev != -1) { S = L; L = prev; }
            }
            if (prev == -1) active = false;
        }
        __threadfence();
        int size = R - L + 1;
        bool fin = active && size == N;
        unsigned wm = __ballot_sync(FULLM, active && (size > HP_T || fin));
        while (wm) {
            int ln = __ffs(wm) - 1;
            int l = __shfl_sync(FULLM, L, ln), r = __shfl_sync(FULLM, R, ln), s = __shfl_sync(FULLM, S, ln);
            bool f = __shfl_sync(FULLM, int(fin), ln) != 0;
            ploc_merge(lane, l, r, s, f, bn, cidx, parent, counter);
            wm &= wm - 1;
        }
        __syncwarp();
    }
}
__device__ __forceinline__ float nodeArea(const BNode& b) { return bharea(b.lo[0], b.lo[1], b.lo[2], b.hi[0], b.hi[1], b.hi[2]); }
__device__ __forceinline__ BNode ldnode(const BNode* bn, int i) {
    const float4* p = reinterpret_cast<const float4*>(bn + i);
    float4 a = __ldcg(p), b = __ldcg(p + 1);
    BNode r; r.lo[0] = a.x; r.lo[1] = a.y; r.lo[2] = a.z; r.left = __float_as_int(a.w); r.hi[0] = b.x; r.hi[1] = b.y; r.hi[2] = b.z; r.right = __float_as_int(b.w);
    return r;
}
__global__ void k_up(int N, const BNode* bn, const int* parent, int* visit, int* cnt, float* cost, unsigned char* coll, int root, int* isz) {
    int i = blockIdx.x * blockDim.x + threadIdx.x; if (i >= N) return;
    __stcg(&cnt[i], 1); __stcg(&cost[i], C_TRI); coll[i] = 1; __stcg(&isz[i], 0);
    __threadfence();
    int x = i;
    while (x != root) {
        int p = __ldcg(&parent[x]);
        if (atomicAdd(&visit[p - N], 1) == 0) return;
        __threadfence();
        BNode np = ldnode(bn, p), nl = ldnode(bn, np.left), nr = ldnode(bn, np.right);
        int cl = __ldcg(&cnt[np.left]), cr = __ldcg(&cnt[np.right]);
        float kl = __ldcg(&cost[np.left]), kr = __ldcg(&cost[np.right]);
        float A = nodeArea(np);
        float split = A > 0 ? C_NODE + (nodeArea(nl) * kl + nodeArea(nr) * kr) / A : C_NODE + kl + kr;
        int c = cl + cr;
        float leaf = float(c) * C_TRI;
        bool col = c <= MAXLEAF && leaf <= split;
        __stcg(&cnt[p], c); __stcg(&cost[p], col ? leaf : split); coll[p] = col ? 1 : 0;
        __stcg(&isz[p], col ? 0 : 1 + __ldcg(&isz[np.left]) + __ldcg(&isz[np.right]));
        __threadfence();
        x = p;
    }
}
__device__ __forceinline__ void putChild(GNode& g, int side, const BNode& c, int idx, int count) {
    float lo[3], hi[3];
    for (int k = 0; k < 3; k++) { lo[k] = c.lo[k] - 1e-5f; hi[k] = c.hi[k] + 1e-5f; }
    if (side == 0) { g.a = make_float4(lo[0], hi[0], lo[1], hi[1]); g.c.x = lo[2]; g.c.y = hi[2]; g.d.x = idx; g.d.z = count; }
    else { g.b = make_float4(lo[0], hi[0], lo[1], hi[1]); g.c.z = lo[2]; g.c.w = hi[2]; g.d.y = idx; g.d.w = count; }
}
__device__ __forceinline__ void writeOct(GNode* on, size_t stride, int idx, const GNode& g) {
    float L[6] = {g.a.x, g.a.z, g.c.x, g.a.y, g.a.w, g.c.y}, R[6] = {g.b.x, g.b.z, g.c.z, g.b.y, g.b.w, g.c.w};
    for (int o = 0; o < 8; o++) {
        float ln[3], lf[3], rn[3], rf[3];
        for (int k = 0; k < 3; k++) {
            bool neg = (o >> k) & 1;
            ln[k] = neg ? L[3 + k] : L[k]; lf[k] = neg ? L[k] : L[3 + k];
            rn[k] = neg ? R[3 + k] : R[k]; rf[k] = neg ? R[k] : R[3 + k];
        }
        GNode h;
        h.a = make_float4(ln[0], ln[1], ln[2], lf[0]);
        h.b = make_float4(lf[1], lf[2], rn[0], rn[1]);
        h.c = make_float4(rn[2], rf[0], rf[1], rf[2]);
        h.d = g.d;
        on[size_t(o) * stride + idx] = h;
    }
}
__global__ void k_emit(int N, const BNode* __restrict__ bn, const int* __restrict__ parent, const int* __restrict__ cnt,
                       const unsigned char* __restrict__ coll, int root, const Triangle* __restrict__ tris, GNode* out, float4* wt, int* misc, const int* __restrict__ isz, GNode* oout, size_t ostride) {
    int n = blockIdx.x * blockDim.x + threadIdx.x; if (n > root) return;
    int off = 0; bool inside = false; int x = n; int dep = 0, pre = 0;
    while (x != root) {
        dep++;
        int p = parent[x];
        const BNode& bp = bn[p];
        pre++;
        if (bp.right == x) { off += cnt[bp.left]; pre += isz[bp.left]; }
        inside |= coll[p] != 0;
        x = p;
    }
    if (n < N) {
        int p = bn[n].left; const Triangle& t = tris[p];
        wt[3 * off] = make_float4(t.v0[0], t.v0[1], t.v0[2], __int_as_float(p));
        wt[3 * off + 1] = make_float4(t.v1[0] - t.v0[0], t.v1[1] - t.v0[1], t.v1[2] - t.v0[2], 0);
        wt[3 * off + 2] = make_float4(t.v2[0] - t.v0[0], t.v2[1] - t.v0[1], t.v2[2] - t.v0[2], 0);
    }
    if (inside) return;
    if (n >= N) atomicMax(&misc[10], dep);
    BNode b = bn[n];
    GNode g;
    if (n == root && (n < N || coll[n])) {
        putChild(g, 0, b, 0, cnt[n]); putChild(g, 1, b, 0, cnt[n]);
        out[0] = g; writeOct(oout, ostride, 0, g); return;
    }
    if (n < N || coll[n]) return;
    int ch[2] = {b.left, b.right};
    int coff = off;
    for (int s = 0; s < 2; s++) {
        int c = ch[s];
        BNode cb = bn[c];
        if (c < N || coll[c]) putChild(g, s, cb, coff, cnt[c]);
        else putChild(g, s, cb, s == 0 ? pre + 1 : pre + 1 + isz[b.left], 0);
        coff += cnt[c];
    }
    out[pre] = g; writeOct(oout, ostride, pre, g);
}

void init(int mt, int mp, int ms) {
    ck(cudaStreamCreateWithFlags(&stream, cudaStreamNonBlocking));
    size_t M = size_t(mt) + 1;
    ck(cudaMalloc(&d_tris, M * sizeof(Triangle)));
    ck(cudaMalloc(&d_nodes, (M + 2) * sizeof(GNode)));
    g_ostride = M + 2;
    ck(cudaMalloc(&d_onodes, 8 * g_ostride * sizeof(GNode)));
    ck(cudaMalloc(&d_wt, M * 3 * sizeof(float4)));
    ck(cudaMalloc(&d_bn, 2 * M * sizeof(BNode)));
    ck(cudaMalloc(&d_k0, M * sizeof(u64))); ck(cudaMalloc(&d_k1, M * sizeof(u64)));
    ck(cudaMalloc(&d_v0, M * sizeof(int))); ck(cudaMalloc(&d_v1, M * sizeof(int)));
    ck(cudaMalloc(&d_cidx, M * sizeof(unsigned)));
    ck(cudaMalloc(&d_pidx, M * sizeof(int)));
    ck(cudaMalloc(&d_parent, 2 * M * sizeof(int)));
    ck(cudaMalloc(&d_visit, M * sizeof(int)));
    ck(cudaMalloc(&d_cnt, 2 * M * sizeof(int)));
    ck(cudaMalloc(&d_isz, 2 * M * sizeof(int)));
    ck(cudaMalloc(&d_cost, 2 * M * sizeof(float)));
    ck(cudaMalloc(&d_coll, 2 * M));
    ck(cudaMalloc(&d_misc, 64 * sizeof(int)));
    ck(cudaMallocHost(&h_misc, 64 * sizeof(int)));
    cubBytes = 0;
    ck(cub::DeviceRadixSort::SortPairs(nullptr, cubBytes, d_k0, d_k1, d_v0, d_v1, int(M), 0, 63, stream));
    ck(cudaMalloc(&d_cub, cubBytes + 256));
    warm_kernel<<<1, 1, 0, stream>>>();
    ck(cudaStreamSynchronize(stream));
}

#ifdef RT_TIMING
#define TP(name) do{ck(cudaStreamSynchronize(stream));auto _t=std::chrono::steady_clock::now();fprintf(stderr,"  %s %.3f ms\n",name,std::chrono::duration<double,std::milli>(_t-T0).count());}while(0)
#else
#define TP(name)
#endif

static void build_bvh(int N) {
    int root = 2 * N - 2;
    k_init<<<1, 32, 0, stream>>>(d_misc, N);
    ck(cudaMemsetAsync(d_pidx, 0xff, size_t(N) * sizeof(int), stream));
    ck(cudaMemsetAsync(d_visit, 0, size_t(N) * sizeof(int), stream));
    int nb = std::min(1024, (N + 255) / 256);
    k_bounds<<<nb, 256, 0, stream>>>(d_tris, N, d_misc);
    k_morton<<<(N + 255) / 256, 256, 0, stream>>>(d_tris, N, d_misc, d_k0, d_v0);
    size_t tb = cubBytes;
    ck(cub::DeviceRadixSort::SortPairs(d_cub, tb, d_k0, d_k1, d_v0, d_v1, N, 0, 63, stream));
    k_leaves<<<(N + 255) / 256, 256, 0, stream>>>(d_tris, N, d_v1, d_bn, d_cidx);
    if (N > 1) k_hploc<<<(N + 63) / 64, 64, 0, stream>>>(N, d_k1, d_bn, d_cidx, d_pidx, d_parent, d_misc + 8);
    else root = 0;
    k_up<<<(N + 255) / 256, 256, 0, stream>>>(N, d_bn, d_parent, d_visit, d_cnt, d_cost, d_coll, root, d_isz);
    k_emit<<<(root + 1 + 255) / 256, 256, 0, stream>>>(N, d_bn, d_parent, d_cnt, d_coll, root, d_tris, d_nodes, d_wt, d_misc, d_isz, d_onodes, g_ostride);
}

void render(const Scene& s, float* out) {
#ifdef RT_TIMING
    auto T0 = std::chrono::steady_clock::now();
#endif
    int N = s.triangle_count;
    size_t npix = size_t(s.width) * s.height;
    ck(cudaMemcpyAsync(d_tris, s.triangles, size_t(N) * sizeof(Triangle), cudaMemcpyHostToDevice, stream));
    ck(cudaMemsetAsync(out, 0, npix * 3 * sizeof(float), stream));
    TP("upload");
    build_bvh(N);
    TP("built");
    // traversal stack depth guard: the stack never holds more entries than the tree depth
    ck(cudaMemcpyAsync(h_misc, d_misc + 10, sizeof(int), cudaMemcpyDeviceToHost, stream));
    ck(cudaStreamSynchronize(stream));
    int maxdep = h_misc[0];
    Scene d = s; d.triangles = nullptr;
    long long total = (long long)npix * s.spp;
    double cost = double(2 + s.ao) * s.max_depth;
    // work per launch (in sample*ray-slot units) kept well below the ~2 s WDDM watchdog even for
    // dense scenes, which can be >10x more expensive per unit than the timed input
    double budget = s.ao >= 8 || s.max_depth >= 6 ? 2.5e8 : 5.0e8;
    if (N > 400000) budget = 1.5e8;
    long long nch = (long long)ceil(total * cost / budget); if (nch < 1) nch = 1;
    long long chunk = (total + nch - 1) / nch; chunk = (chunk + 255) / 256 * 256;
    for (long long off = 0; off < total; off += chunk) {
        long long end = std::min(total, off + chunk);
        unsigned nb = unsigned((end - off + TB - 1) / TB);
        if (maxdep < 60) trace_kernel<64><<<nb, TB, 0, stream>>>(d, GQuery<64>{d_tris, d_nodes, d_wt, d_onodes, g_ostride}, out, off, end);
        else if (maxdep < 250) trace_kernel<256><<<nb, TB, 0, stream>>>(d, GQuery<256>{d_tris, d_nodes, d_wt, d_onodes, g_ostride}, out, off, end);
        else trace_kernel<4096><<<nb, TB, 0, stream>>>(d, GQuery<4096>{d_tris, d_nodes, d_wt, d_onodes, g_ostride}, out, off, end);
    }
    scale_kernel<<<unsigned((npix * 3 + 255) / 256), 256, 0, stream>>>(out, int(npix * 3), float(s.spp));
    ck(cudaGetLastError());
    TP("done");
}
