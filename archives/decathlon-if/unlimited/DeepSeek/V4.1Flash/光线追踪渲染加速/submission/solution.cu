// Fast CUDA ray tracer implementing the render_math.cuh contract.
//
// Design:
//  * BVH built entirely on the GPU: per-triangle info kernel, then a binned-SAH
//    top-down build. The top levels run one block per node (one async kernel per
//    level, no host round trips); below the switch level every block finishes a
//    whole subtree so the number of kernel launches stays small.  A degenerate
//    centroid distribution falls back to balanced index splits so the tree depth
//    always stays logarithmic.
//  * Compact 32-byte nodes, near-first ordered traversal with a small stack,
//    any-hit early exit for shadow / ambient-occlusion rays.
//  * One warp per pixel (lane = sample index, shuffle reduction), so the 32 rays
//    of a warp are almost identical and stay coherent; the per-hit shading
//    arithmetic reproduces render_math.cuh exactly (same operation order, IEEE
//    div/sqrt), which keeps the image bit-comparable with the reference.
//  * Generation of the whole pipeline is a single stream of async launches with
//    no host round trips; the trace is split into adaptive chunks so that no
//    kernel can come close to the Windows watchdog timeout.
#include "rt.h"
#include <cuda_runtime.h>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cmath>
#include <algorithm>

#define GBINS 16
#define LEAFMAX 4
#define SWITCH_LEVEL 10           // levels < this: one block per node
#define NLEVELS SWITCH_LEVEL
#define FSTACK 96

// ------------------------------- data layout -------------------------------
struct __align__(32) Node { float lo[3]; int child; float hi[3]; int count; };
struct __align__(16) BInfo { float4 lo; float4 hi; float4 cen; };   // cen.w = source tri id
struct __align__(16) TriI { float4 a; float4 b; float4 c; };        // v0, e1, e2
struct __align__(16) TriS { float nx, ny, nz, mirror; float cr, cg, cb, pad; };
struct __align__(16) Task { int node, start, cnt, pad; };

struct GScene {
    float eye[3], u[3], v[3], w[3];
    float light[3];        // normalized
    float lightInv[3];     // 1/light with safe fallback
    float ao_radius;
    int width, height, spp, ao, max_depth, pad;
    unsigned seed;
};

// ------------------------------- device math -------------------------------
static __device__ __forceinline__ float3 f3(float a, float b, float c) { return make_float3(a, b, c); }
static __device__ __forceinline__ float3 fadd(float3 a, float3 b) { return f3(a.x + b.x, a.y + b.y, a.z + b.z); }
static __device__ __forceinline__ float3 fsub(float3 a, float3 b) { return f3(a.x - b.x, a.y - b.y, a.z - b.z); }
static __device__ __forceinline__ float3 fmul(float3 a, float s) { return f3(a.x * s, a.y * s, a.z * s); }
static __device__ __forceinline__ float3 fneg(float3 a) { return f3(-a.x, -a.y, -a.z); }
static __device__ __forceinline__ float fdot(float3 a, float3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static __device__ __forceinline__ float3 fcross(float3 a, float3 b) {
    return f3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}
// identical to render_math's V::unit()
static __device__ __forceinline__ float3 funit(float3 a) {
    float s = 1.0f / sqrtf(fdot(a, a));
    return f3(a.x * s, a.y * s, a.z * s);
}

__device__ __forceinline__ unsigned mix32(unsigned x) {
    x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; return x ^ (x >> 16);
}
__device__ __forceinline__ float samplef(unsigned x) {
    return float(mix32(x) >> 8) * (1.0f / 16777216.0f);
}

static __device__ __forceinline__ float3 cameraDir(const GScene& s, int pixel, int sid) {
    unsigned key = s.seed + unsigned(pixel) * 0x9e3779b9u + unsigned(sid) * 0x85ebca6bu;
    float x = (float(pixel % s.width) + samplef(key)) / float(s.width) * 2.0f - 1.0f;
    float y = 1.0f - (float(pixel / s.width) + samplef(key ^ 0xa511e9b3u)) / float(s.height) * 2.0f;
    return funit(f3(s.w[0] + s.u[0] * x + s.v[0] * y,
                    s.w[1] + s.u[1] * x + s.v[1] * y,
                    s.w[2] + s.u[2] * x + s.v[2] * y));
}

// ------------------------------- traversal -------------------------------
__device__ __forceinline__ float rcpSafe(float d) {
    return fabsf(d) > 1e-20f ? (1.0f / d) : 1e30f;
}

__device__ __forceinline__ bool boxHit(const Node& n, float3 so, float3 inv, float tmax, float& tnear) {
    float t0 = n.lo[0] * inv.x + so.x, t1 = n.hi[0] * inv.x + so.x;
    float tmin = fminf(t0, t1), tmx = fmaxf(t0, t1);
    t0 = n.lo[1] * inv.y + so.y; t1 = n.hi[1] * inv.y + so.y;
    tmin = fmaxf(tmin, fminf(t0, t1)); tmx = fminf(tmx, fmaxf(t0, t1));
    t0 = n.lo[2] * inv.z + so.z; t1 = n.hi[2] * inv.z + so.z;
    tmin = fmaxf(tmin, fminf(t0, t1)); tmx = fminf(tmx, fmaxf(t0, t1));
    tmin = fmaxf(tmin, 0.0f);
    tnear = tmin;
    return tmin <= tmx && tmin <= tmax;
}

// exact Moller-Trumbore of render_math.cuh
__device__ __forceinline__ bool isect(const TriI& t, float3 o, float3 d, float limit, float& dist) {
    float3 e1 = f3(t.b.x, t.b.y, t.b.z);
    float3 e2 = f3(t.c.x, t.c.y, t.c.z);
    float3 p = fcross(d, e2);
    float det = fdot(e1, p);
    if (fabsf(det) < 1e-10f) return false;
    float inv = 1.0f / det;
    float3 s = fsub(o, f3(t.a.x, t.a.y, t.a.z));
    float u = fdot(s, p) * inv;
    if (u < 0.0f || u > 1.0f) return false;
    float3 q = fcross(s, e1);
    float v = fdot(d, q) * inv;
    if (v < 0.0f || u + v > 1.0f) return false;
    float dd = fdot(e2, q) * inv;
    if (dd <= 0.0002f || dd >= limit) return false;
    dist = dd;
    return true;
}

#define STACKSZ 48

__device__ __forceinline__ bool closestHit(const Node* __restrict__ nodes, const TriI* __restrict__ trix,
                                           float3 o, float3 d, float3 so, float3 inv, float limit,
                                           float& bestT, int& bestId) {
    float bt = limit;
    int bid = -1;
    int stack[STACKSZ];
    int sp = 0;
    int ci = 0;
    float tn;
    if (!boxHit(nodes[0], so, inv, bt, tn)) { bestT = bt; bestId = -1; return false; }
    for (;;) {
        const Node& n = nodes[ci];
        int cnt = n.count;
        if (cnt > 0) {
            int base = n.child;
            for (int k = 0; k < cnt; k++) {
                float dt;
                if (isect(trix[base + k], o, d, bt, dt)) { bt = dt; bid = base + k; }
            }
        } else {
            int c = n.child;
            float t0, t1;
            bool h0 = boxHit(nodes[c], so, inv, bt, t0);
            bool h1 = boxHit(nodes[c + 1], so, inv, bt, t1);
            if (h0) {
                if (h1) {
                    if (t1 < t0) { stack[sp++] = c; ci = c + 1; }
                    else { stack[sp++] = c + 1; ci = c; }
                    continue;
                }
                ci = c; continue;
            }
            if (h1) { ci = c + 1; continue; }
        }
        if (!sp) break;
        ci = stack[--sp];
    }
    bestT = bt; bestId = bid;
    return bid >= 0;
}

__device__ __forceinline__ bool anyHit(const Node* __restrict__ nodes, const TriI* __restrict__ trix,
                                       float3 o, float3 d, float3 so, float3 inv, float limit) {
    int stack[STACKSZ];
    int sp = 0;
    int ci = 0;
    float tn;
    if (!boxHit(nodes[0], so, inv, limit, tn)) return false;
    for (;;) {
        const Node& n = nodes[ci];
        int cnt = n.count;
        if (cnt > 0) {
            int base = n.child;
            for (int k = 0; k < cnt; k++) {
                float dt;
                if (isect(trix[base + k], o, d, limit, dt)) return true;
            }
        } else {
            int c = n.child;
            float t0, t1;
            bool h0 = boxHit(nodes[c], so, inv, limit, t0);
            bool h1 = boxHit(nodes[c + 1], so, inv, limit, t1);
            if (h0) {
                if (h1) {
                    if (t1 < t0) { stack[sp++] = c; ci = c + 1; }
                    else { stack[sp++] = c + 1; ci = c; }
                    continue;
                }
                ci = c; continue;
            }
            if (h1) { ci = c + 1; continue; }
        }
        if (!sp) return false;
        ci = stack[--sp];
    }
}

// ------------------------------- shading -------------------------------
__device__ float3 radiance(const GScene& s, const Node* __restrict__ nodes, const TriI* __restrict__ trix,
                           const TriS* __restrict__ trs, int pixel, int sid) {
    float3 o = f3(s.eye[0], s.eye[1], s.eye[2]);
    float3 d = cameraDir(s, pixel, sid);
    float3 res = f3(0, 0, 0);
    float through = 1.0f;
    float3 l = f3(s.light[0], s.light[1], s.light[2]);
    float3 linv = f3(s.lightInv[0], s.lightInv[1], s.lightInv[2]);
    for (int depth = 0; depth < s.max_depth; depth++) {
        float t; int id;
        float3 inv = f3(rcpSafe(d.x), rcpSafe(d.y), rcpSafe(d.z));
        float3 so = f3(-(o.x * inv.x), -(o.y * inv.y), -(o.z * inv.z));
        if (!closestHit(nodes, trix, o, d, so, inv, 1e20f, t, id)) {
            float a = 0.5f * (d.y + 1.0f);
            float3 bg = fadd(fmul(f3(0.95f, 0.93f, 0.95f), 1.0f - a), fmul(f3(0.40f, 0.55f, 0.85f), a));
            res = fadd(res, fmul(bg, through));
            break;
        }
        const TriS& ts = trs[id];
        float3 n = f3(ts.nx, ts.ny, ts.nz);
        if (fdot(n, d) > 0.0f) n = fneg(n);
        float3 p = fadd(fadd(o, fmul(d, t)), fmul(n, 0.001f));
        float cosine = fdot(n, l);
        if (cosine < 0.0f) cosine = 0.0f;
        float visible = 0.0f;
        if (cosine > 0.0f) {
            float3 so2 = f3(-(p.x * linv.x), -(p.y * linv.y), -(p.z * linv.z));
            if (!anyHit(nodes, trix, p, l, so2, linv, 1e20f)) visible = 1.0f;
        }
        int open = 0;
        if (s.ao) {
            float3 axis = fabsf(n.z) < 0.8f ? f3(0, 0, 1) : f3(0, 1, 0);
            float3 tx = funit(fcross(axis, n));
            float3 ty = fcross(n, tx);
            for (int a = 0; a < s.ao; a++) {
                unsigned key = s.seed + unsigned(pixel) * 0x9e3779b9u + unsigned(sid) * 0x85ebca6bu
                             + unsigned(depth) * 0xc2b2ae35u + unsigned(a) * 0x27d4eb2du;
                float x = 2.0f * samplef(key ^ 0x68bc21ebu) - 1.0f;
                float y = 2.0f * samplef(key ^ 0x02e5be93u) - 1.0f;
                float z = 0.25f + 0.75f * samplef(key ^ 0x967a889bu);
                float3 dir = funit(fadd(fadd(fmul(tx, x), fmul(ty, y)), fmul(n, z)));
                float3 dinv = f3(rcpSafe(dir.x), rcpSafe(dir.y), rcpSafe(dir.z));
                float3 dso = f3(-(p.x * dinv.x), -(p.y * dinv.y), -(p.z * dinv.z));
                open += anyHit(nodes, trix, p, dir, dso, dinv, s.ao_radius) ? 0 : 1;
            }
        }
        float ambient = s.ao ? float(open) / float(s.ao) : 1.0f;
        float value = 0.08f + 0.20f * ambient + 0.72f * cosine * visible;
        float vm = value * (1.0f - ts.mirror);
        res = fadd(res, f3((through * ts.cr) * vm, (through * ts.cg) * vm, (through * ts.cb) * vm));
        through = through * ts.mirror;
        if (ts.mirror == 0.0f) break;
        d = funit(fsub(d, fmul(n, 2.0f * fdot(d, n))));
        o = p;
    }
    return res;
}

__global__ void __launch_bounds__(256, 5) traceKernel(GScene s, const Node* __restrict__ nodes,
                            const TriI* __restrict__ trix, const TriS* __restrict__ trs,
                            float* __restrict__ out, int p0, int p1) {
    int p = p0 + ((blockIdx.x * blockDim.x + threadIdx.x) >> 5);
    int lane = threadIdx.x & 31;
    if (p >= p1) return;
    float3 acc = f3(0, 0, 0);
    int spp = s.spp;
    for (int j = lane; j < spp; j += 32) acc = fadd(acc, radiance(s, nodes, trix, trs, p, j));
    #pragma unroll
    for (int off = 16; off; off >>= 1) {
        acc.x += __shfl_down_sync(0xffffffffu, acc.x, off);
        acc.y += __shfl_down_sync(0xffffffffu, acc.y, off);
        acc.z += __shfl_down_sync(0xffffffffu, acc.z, off);
    }
    if (lane == 0) {
        float inv = float(spp);
        out[3 * (size_t)p + 0] = acc.x / inv;
        out[3 * (size_t)p + 1] = acc.y / inv;
        out[3 * (size_t)p + 2] = acc.z / inv;
    }
}

// =============================== BVH build ===============================
__device__ __forceinline__ unsigned fkey(float f) {
    unsigned i = __float_as_uint(f);
    return (i & 0x80000000u) ? (~i) : (i | 0x80000000u);
}
__device__ __forceinline__ float funkey(unsigned k) {
    return (k & 0x80000000u) ? __uint_as_float(k & 0x7fffffffu) : __uint_as_float(~k);
}

__global__ void gb_fillInfo(const Triangle* __restrict__ src, BInfo* __restrict__ info, int n) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= n) return;
    const Triangle& t = src[i];
    float lo[3], hi[3];
    for (int k = 0; k < 3; k++) {
        float a = t.v0[k], b = t.v1[k], c = t.v2[k];
        lo[k] = fminf(a, fminf(b, c));
        hi[k] = fmaxf(a, fmaxf(b, c));
    }
    BInfo q;
    q.lo = make_float4(lo[0], lo[1], lo[2], 0.0f);
    q.hi = make_float4(hi[0], hi[1], hi[2], 0.0f);
    q.cen = make_float4((lo[0] + hi[0]) * 0.5f, (lo[1] + hi[1]) * 0.5f, (lo[2] + hi[2]) * 0.5f, __int_as_float(i));
    info[i] = q;
}

__global__ void gb_prep(const Triangle* __restrict__ src, const int* __restrict__ order,
                        TriI* __restrict__ trix, TriS* __restrict__ trs, int n) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= n) return;
    int s = order[i];
    const Triangle& t = src[s];
    TriI x;
    x.a = make_float4(t.v0[0], t.v0[1], t.v0[2], 0.0f);
    x.b = make_float4(t.v1[0] - t.v0[0], t.v1[1] - t.v0[1], t.v1[2] - t.v0[2], 0.0f);
    x.c = make_float4(t.v2[0] - t.v0[0], t.v2[1] - t.v0[1], t.v2[2] - t.v0[2], 0.0f);
    float3 nn = funit(fcross(f3(x.b.x, x.b.y, x.b.z), f3(x.c.x, x.c.y, x.c.z)));
    TriS sh;
    sh.nx = nn.x; sh.ny = nn.y; sh.nz = nn.z; sh.mirror = t.mirror;
    sh.cr = t.color[0]; sh.cg = t.color[1]; sh.cb = t.color[2]; sh.pad = 0.0f;
    trix[i] = x; trs[i] = sh;
}

// Build one node. Results: ssplit (>=0 => internal), schild, slc2.
template <bool PUSH>
__device__ void buildNode(int nodeIdx, int start, int cnt, int parity, int depth, bool allowSplit,
                          const BInfo* __restrict__ bufA, BInfo* __restrict__ bufB,
                          Node* __restrict__ nodes, int* __restrict__ order,
                          Task* __restrict__ tout, int* __restrict__ countNext, int* __restrict__ nalloc,
                          int& splitOut, int& childOut, int& lcOut) {
    __shared__ unsigned slo[GBINS][3], shi[GBINS][3];
    __shared__ int scnt[GBINS], swr[GBINS];
    __shared__ float sblo[3], sbhi[3], sclo[3], schi[3];
    __shared__ int ssplit, schild, slc2, slc0;

    const BInfo* src = parity ? bufB : bufA;
    BInfo* dst = parity ? (BInfo*)bufA : bufB;
    const int ti = threadIdx.x, nb = blockDim.x;
    for (int j = ti; j < GBINS; j += nb) {
        scnt[j] = 0; swr[j] = 0;
        for (int k = 0; k < 3; k++) { slo[j][k] = 0xffffffffu; shi[j][k] = 0x80000000u; }
    }
    if (ti == 0) ssplit = -1;
    __syncthreads();

    // pass 1: exact node bounds and centroid bounds
    float v[12];
    for (int k = 0; k < 12; k++) v[k] = (k < 3 || (k >= 6 && k < 9)) ? 1e30f : -1e30f;
    int en = start + cnt;
    for (int i = start + ti; i < en; i += nb) {
        BInfo q = src[i];
        v[0] = fminf(v[0], q.lo.x); v[1] = fminf(v[1], q.lo.y); v[2] = fminf(v[2], q.lo.z);
        v[3] = fmaxf(v[3], q.hi.x); v[4] = fmaxf(v[4], q.hi.y); v[5] = fmaxf(v[5], q.hi.z);
        v[6] = fminf(v[6], q.cen.x); v[7] = fminf(v[7], q.cen.y); v[8] = fminf(v[8], q.cen.z);
        v[9] = fmaxf(v[9], q.cen.x); v[10] = fmaxf(v[10], q.cen.y); v[11] = fmaxf(v[11], q.cen.z);
    }
    {
        __shared__ float red[32][12];
        int lane = ti & 31, wid = ti >> 5, nw = (nb + 31) >> 5;
        #pragma unroll
        for (int k = 0; k < 12; k++) {
            #pragma unroll
            for (int off = 16; off; off >>= 1) {
                float o = __shfl_down_sync(0xffffffffu, v[k], off);
                bool ismin = (k < 3) || (k >= 6 && k < 9);
                v[k] = ismin ? fminf(v[k], o) : fmaxf(v[k], o);
            }
        }
        if (lane == 0) for (int k = 0; k < 12; k++) red[wid][k] = v[k];
        __syncthreads();
        if (ti == 0) {
            for (int k = 0; k < 3; k++) { sblo[k] = 1e30f; sbhi[k] = -1e30f; sclo[k] = 1e30f; schi[k] = -1e30f; }
            for (int w = 0; w < nw; w++)
                for (int k = 0; k < 3; k++) {
                    sblo[k] = fminf(sblo[k], red[w][k]); sbhi[k] = fmaxf(sbhi[k], red[w][3 + k]);
                    sclo[k] = fminf(sclo[k], red[w][6 + k]); schi[k] = fmaxf(schi[k], red[w][9 + k]);
                }
            Node& nd = nodes[nodeIdx];
            nd.lo[0] = sblo[0] - 2e-5f; nd.lo[1] = sblo[1] - 2e-5f; nd.lo[2] = sblo[2] - 2e-5f;
            nd.hi[0] = sbhi[0] + 2e-5f; nd.hi[1] = sbhi[1] + 2e-5f; nd.hi[2] = sbhi[2] + 2e-5f;
            nd.count = cnt; nd.child = start;
        }
    }
    __syncthreads();

    if (allowSplit && cnt > LEAFMAX) {
        if (depth < 40) {
        float e0 = schi[0] - sclo[0], e1 = schi[1] - sclo[1], e2 = schi[2] - sclo[2];
        int axis = (e0 >= e1 && e0 >= e2) ? 0 : (e1 >= e2 ? 1 : 2);
        float ext = (axis == 0) ? e0 : ((axis == 1) ? e1 : e2);
        float c0 = (axis == 0) ? sclo[0] : ((axis == 1) ? sclo[1] : sclo[2]);
        if (ext > 1e-9f) {
            float scale = GBINS / ext * (1.0f - 1e-6f);
            for (int i = start + ti; i < en; i += nb) {
                BInfo q = src[i];
                float c = (axis == 0) ? q.cen.x : ((axis == 1) ? q.cen.y : q.cen.z);
                int j = (int)((c - c0) * scale);
                if (j < 0) j = 0; if (j >= GBINS) j = GBINS - 1;
                atomicAdd(&scnt[j], 1);
                atomicMin(&slo[j][0], fkey(q.cen.x)); atomicMin(&slo[j][1], fkey(q.cen.y)); atomicMin(&slo[j][2], fkey(q.cen.z));
                atomicMax(&shi[j][0], fkey(q.cen.x)); atomicMax(&shi[j][1], fkey(q.cen.y)); atomicMax(&shi[j][2], fkey(q.cen.z));
            }
            __syncthreads();
            if (ti == 0) {
                float rarea[GBINS + 1]; int rcnt[GBINS + 1];
                float alo[3] = {1e30f, 1e30f, 1e30f}, ahi[3] = {-1e30f, -1e30f, -1e30f};
                int ac = 0, split = -1;
                rarea[GBINS] = 0.0f; rcnt[GBINS] = 0;
                for (int j = GBINS - 1; j > 0; j--) {
                    ac += scnt[j];
                    if (scnt[j]) for (int k = 0; k < 3; k++) {
                        float a = funkey(slo[j][k]), b = funkey(shi[j][k]);
                        if (a < alo[k]) alo[k] = a;
                        if (b > ahi[k]) ahi[k] = b;
                    }
                    rcnt[j] = ac;
                    rarea[j] = ac ? (ahi[0] - alo[0]) * (ahi[1] - alo[1]) + (ahi[1] - alo[1]) * (ahi[2] - alo[2]) +
                                    (ahi[2] - alo[2]) * (ahi[0] - alo[0]) : 0.0f;
                }
                for (int k = 0; k < 3; k++) { alo[k] = 1e30f; ahi[k] = -1e30f; }
                ac = 0;
                float best = 1e30f; int bb = -1;
                for (int j = 1; j < GBINS; j++) {
                    ac += scnt[j - 1];
                    if (scnt[j - 1]) for (int k = 0; k < 3; k++) {
                        float a = funkey(slo[j - 1][k]), b = funkey(shi[j - 1][k]);
                        if (a < alo[k]) alo[k] = a;
                        if (b > ahi[k]) ahi[k] = b;
                    }
                    if (!ac || !rcnt[j]) continue;
                    float la = (ahi[0] - alo[0]) * (ahi[1] - alo[1]) + (ahi[1] - alo[1]) * (ahi[2] - alo[2]) +
                               (ahi[2] - alo[2]) * (ahi[0] - alo[0]);
                    float c = la * float(ac) + rarea[j] * float(rcnt[j]);
                    if (c < best) { best = c; bb = j; }
                }
                if (bb >= 0) {
                    int lc = 0;
                    for (int j = 0; j < bb; j++) lc += scnt[j];
                    if (lc > 0 && lc < cnt) { split = bb; slc0 = lc; }
                }
                ssplit = split;
            }
            __syncthreads();
            int split = ssplit;
            if (split >= 0) {
                int lc = slc0;
                if (ti == 0) {
                    int so = 0;
                    for (int j = 0; j < GBINS; j++) { int c = scnt[j]; swr[j] = so; so += c; }
                    schild = atomicAdd(nalloc, 2);
                    slc2 = lc;
                    nodes[nodeIdx].count = 0;
                    nodes[nodeIdx].child = schild;
                }
                __syncthreads();
                int child = schild;
                for (int i = start + ti; i < en; i += nb) {
                    BInfo q = src[i];
                    float c = (axis == 0) ? q.cen.x : ((axis == 1) ? q.cen.y : q.cen.z);
                    int j = (int)((c - c0) * scale);
                    if (j < 0) j = 0; if (j >= GBINS) j = GBINS - 1;
                    int pos = atomicAdd(&swr[j], 1);
                    dst[start + pos] = q;
                }
                if (ti == 0) {
                    if (PUSH) {
                        int ti2 = atomicAdd(countNext, 2);
                        tout[ti2].node = child; tout[ti2].start = start; tout[ti2].cnt = lc;
                        tout[ti2 + 1].node = child + 1; tout[ti2 + 1].start = start + lc; tout[ti2 + 1].cnt = cnt - lc;
                    }
                    splitOut = split; childOut = child; lcOut = lc;
                }
                return;
            }
        }
        }
        // safety net: degenerate centroid distribution (or very deep node) ->
        // balanced split by index so the tree depth always stays logarithmic
        {
            int lc = cnt >> 1;
            if (lc >= 1 && lc < cnt) {
                if (ti == 0) {
                    schild = atomicAdd(nalloc, 2);
                    nodes[nodeIdx].count = 0;
                    nodes[nodeIdx].child = schild;
                }
                __syncthreads();
                int child = schild;
                for (int i = start + ti; i < en; i += nb) dst[i] = src[i];
                if (ti == 0) {
                    if (PUSH) {
                        int ti2 = atomicAdd(countNext, 2);
                        tout[ti2].node = child; tout[ti2].start = start; tout[ti2].cnt = lc;
                        tout[ti2 + 1].node = child + 1; tout[ti2 + 1].start = start + lc; tout[ti2 + 1].cnt = cnt - lc;
                    }
                    splitOut = 1; childOut = child; lcOut = lc;
                }
                return;
            }
        }
    }
    for (int i = start + ti; i < en; i += nb) order[i] = __float_as_int(src[i].cen.w);
    splitOut = -1; childOut = -1; lcOut = cnt;
}

// one block per node for the top levels
__global__ void bvh_level(int level, int* __restrict__ counts, Task* __restrict__ tA, Task* __restrict__ tB,
                          const BInfo* __restrict__ bufA, BInfo* __restrict__ bufB, Node* __restrict__ nodes,
                          int* __restrict__ order, int* __restrict__ nalloc, int ntri) {
    Task* tout = (level & 1) ? tB : tA;
    int* countNext = counts + level + 1;
    int sp, ch, lc;
    if (level == 0) {
        if (blockIdx.x != 0) return;
        if (threadIdx.x == 0) {
            for (int i = 0; i <= NLEVELS + 1; i++) counts[i] = 0;
            *nalloc = 1;
        }
        __syncthreads();
        buildNode<true>(0, 0, ntri, 0, 0, true, bufA, bufB, nodes, order, tout, countNext, nalloc, sp, ch, lc);
        return;
    }
    int nt = counts[level];
    int tid = blockIdx.x;
    if (tid >= nt) return;
    Task t = ((level - 1) & 1) ? tB[tid] : tA[tid];
    buildNode<true>(t.node, t.start, t.cnt, level & 1, level, true, bufA, bufB, nodes, order, tout, countNext, nalloc, sp, ch, lc);
}

// deep levels: every block finishes a whole subtree
__global__ void bvh_deep(int level, int* __restrict__ counts, Task* __restrict__ tA, Task* __restrict__ tB,
                         const BInfo* __restrict__ bufA, BInfo* __restrict__ bufB, Node* __restrict__ nodes,
                         int* __restrict__ order, int* __restrict__ nalloc) {
    int nt = counts[level];
    if (nt == 0) return;
    Task* tin = ((level - 1) & 1) ? tB : tA;
    __shared__ int fnode[FSTACK], fstart[FSTACK], fcnt[FSTACK], fpar[FSTACK];
    __shared__ int fsp;
    const int baseParity = level & 1;
    for (int base = blockIdx.x; base < nt; base += gridDim.x) {
        Task t = tin[base];
        if (threadIdx.x == 0) { fnode[0] = t.node; fstart[0] = t.start; fcnt[0] = t.cnt; fpar[0] = baseParity; fsp = 1; }
        __syncthreads();
        for (;;) {
            int sp = fsp;
            if (sp == 0) break;
            int node = fnode[sp - 1], start = fstart[sp - 1], cnt = fcnt[sp - 1], parity = fpar[sp - 1];
            int csp, cch, clc;
            bool allow = (sp <= FSTACK - 2);
            buildNode<false>(node, start, cnt, parity, level + sp - 1, allow, bufA, bufB, nodes, order,
                             (Task*)nullptr, (int*)nullptr, nalloc, csp, cch, clc);
            if (threadIdx.x == 0) {
                if (csp >= 0) {
                    fnode[sp - 1] = cch; fstart[sp - 1] = start; fcnt[sp - 1] = clc; fpar[sp - 1] = parity ^ 1;
                    fnode[sp] = cch + 1; fstart[sp] = start + clc; fcnt[sp] = cnt - clc; fpar[sp] = parity ^ 1;
                    fsp = sp + 1;
                } else {
                    fsp = sp - 1;
                }
            }
            __syncthreads();
        }
    }
}

// ------------------------------- host side -------------------------------
static Node* g_nodes = nullptr;
static TriI* g_trix = nullptr;
static TriS* g_trs = nullptr;
static Triangle* g_src = nullptr;
static BInfo* g_info = nullptr;
static BInfo* g_info2 = nullptr;
static int* g_order = nullptr;
static Task* g_tasks = nullptr;
static Task* g_tasks2 = nullptr;
static int* g_counts = nullptr;
static int* g_nalloc = nullptr;
static cudaEvent_t g_ev0 = nullptr, g_ev1 = nullptr;

static void ck(cudaError_t e) {
    if (e != cudaSuccess) fprintf(stderr, "solution: %s\n", cudaGetErrorString(e));
}

void init(int max_triangles, int max_pixels, int max_samples) {
    (void)max_pixels; (void)max_samples;
    if (max_triangles < 1) max_triangles = 1;
    size_t nt = size_t(max_triangles);
    ck(cudaMalloc(&g_nodes, (2 * nt + 8) * sizeof(Node)));
    ck(cudaMalloc(&g_trix, nt * sizeof(TriI)));
    ck(cudaMalloc(&g_trs, nt * sizeof(TriS)));
    ck(cudaMalloc(&g_src, nt * sizeof(Triangle)));
    ck(cudaMalloc(&g_info, nt * sizeof(BInfo)));
    ck(cudaMalloc(&g_info2, nt * sizeof(BInfo)));
    ck(cudaMalloc(&g_order, nt * sizeof(int)));
    ck(cudaMalloc(&g_tasks, (2 * nt + 8) * sizeof(Task)));
    ck(cudaMalloc(&g_tasks2, (2 * nt + 8) * sizeof(Task)));
    ck(cudaMalloc(&g_counts, (NLEVELS + 2) * sizeof(int)));
    ck(cudaMalloc(&g_nalloc, sizeof(int)));
    ck(cudaEventCreate(&g_ev0));
    ck(cudaEventCreate(&g_ev1));
}

static float invSafe(float x) { return fabsf(x) > 1e-20f ? 1.0f / x : 1e30f; }

void render(const Scene& s, float* out) {
    int ntri = s.triangle_count;
    int npix = s.width * s.height;
    if (ntri <= 0) { ck(cudaMemsetAsync(out, 0, size_t(npix) * 3 * sizeof(float))); return; }
    ck(cudaMemcpyAsync(g_src, s.triangles, size_t(ntri) * sizeof(Triangle), cudaMemcpyHostToDevice));

    gb_fillInfo<<<(ntri + 127) / 128, 128>>>(g_src, g_info, ntri);
    for (int lv = 0; lv < NLEVELS; lv++) {
        int nb = 1 << lv;
        if (nb > 1024) nb = 1024;
        bvh_level<<<nb, 128>>>(lv, g_counts, g_tasks, g_tasks2, g_info, g_info2, g_nodes, g_order, g_nalloc, ntri);
    }
    bvh_deep<<<1024, 128>>>(SWITCH_LEVEL, g_counts, g_tasks, g_tasks2, g_info, g_info2, g_nodes, g_order, g_nalloc);
    gb_prep<<<(ntri + 127) / 128, 128>>>(g_src, g_order, g_trix, g_trs, ntri);

    GScene gs;
    for (int k = 0; k < 3; k++) {
        gs.eye[k] = s.eye[k]; gs.u[k] = s.u[k]; gs.v[k] = s.v[k]; gs.w[k] = s.w[k];
    }
    {
        float lx = s.light[0], ly = s.light[1], lz = s.light[2];
        float n = 1.0f / sqrtf(lx * lx + ly * ly + lz * lz);
        gs.light[0] = lx * n; gs.light[1] = ly * n; gs.light[2] = lz * n;
        gs.lightInv[0] = invSafe(gs.light[0]);
        gs.lightInv[1] = invSafe(gs.light[1]);
        gs.lightInv[2] = invSafe(gs.light[2]);
    }
    gs.ao_radius = s.ao_radius;
    gs.width = s.width; gs.height = s.height; gs.spp = s.spp; gs.ao = s.ao;
    gs.max_depth = s.max_depth; gs.seed = s.seed; gs.pad = 0;

    // adaptive chunking keeps each kernel far below the watchdog timeout
    double workPerPix = double(s.spp) * (1.0 + double(s.max_depth) * 0.5 + double(s.ao) * 1.2);
    if (workPerPix < 1.0) workPerPix = 1.0;
    int chunkPix = int(8000000.0 / workPerPix);
    if (chunkPix < 128) chunkPix = 128;
    int p0 = 0;
    bool first = true;
    while (p0 < npix) {
        int p1 = p0 + chunkPix;
        if (p1 > npix) p1 = npix;
        int n = p1 - p0;
        if (first) { ck(cudaEventRecord(g_ev0)); ck(cudaEventSynchronize(g_ev0)); }
        int nb = (n + 7) / 8;
        traceKernel<<<nb, 256>>>(gs, g_nodes, g_trix, g_trs, out, p0, p1);
        p0 = p1;
        if (first) {
            first = false;
            ck(cudaEventRecord(g_ev1));
            ck(cudaEventSynchronize(g_ev1));
            float ms = 0;
            ck(cudaEventElapsedTime(&ms, g_ev0, g_ev1));
            if (ms < 0.05f) ms = 0.05f;
            if (p0 < npix) {
                double target = 250.0;   // ms per kernel launch
                double perPixel = double(ms) / double(n);
                int cp = int(target / perPixel);
                if (cp < 128) cp = 128;
                if (cp > chunkPix) chunkPix = cp;
            }
        }
    }
    ck(cudaGetLastError());
}
