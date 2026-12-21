// GPU ray tracing: Morton LBVH built on the GPU + warp-coherent (packet) traversal.
#include "rt.h"
#include "render_math.cuh"
#include <cub/cub.cuh>
#include <cstdio>
#include <cstdlib>
#include <algorithm>

#define LEAF 8
#define STACK_DEPTH 64
#define WARPS 8
#define THREADS (WARPS*32)

struct Tri { float4 v0, e1, e2; };
struct Node { float4 lo, hi; };
struct WNode { float4 llo, lhi, rlo, rhi; };
struct Topo { int start, count, left, right, parent; };

static Triangle* d_raw = nullptr;
static Tri* d_tri = nullptr;
static float4* d_attr = nullptr;
static Node* d_node = nullptr;
static WNode* d_wide = nullptr;
static Topo* d_topo = nullptr;
static unsigned* d_blo = nullptr;
static unsigned* d_bhi = nullptr;
static unsigned* d_code = nullptr;
static unsigned* d_codeS = nullptr;
static unsigned* d_idx = nullptr;
static unsigned* d_idxS = nullptr;
static int* d_cur = nullptr;
static int* d_next = nullptr;
static int* d_curN = nullptr;
static int* d_nextN = nullptr;
static int* d_cnt = nullptr;
static int* d_nextId = nullptr;
static unsigned* d_sbu = nullptr;
static void* d_tmp = nullptr;
static size_t g_tmp = 0;
static int g_maxTri = 0;
static cudaStream_t g_stream = 0;

static void ck(cudaError_t e) { if (e != cudaSuccess) { fprintf(stderr, "solution: %s\n", cudaGetErrorString(e)); exit(2); } }

__device__ __forceinline__ unsigned f2u(float f) { unsigned i = __float_as_uint(f); return (i >> 31) ? ~i : (i | 0x80000000u); }
__device__ __forceinline__ float u2f(unsigned u) { unsigned i = (u >> 31) ? (u & 0x7fffffffu) : ~u; return __uint_as_float(i); }
__device__ __forceinline__ unsigned expand10(unsigned v) {
    v &= 0x3ffu;
    v = (v | (v << 16)) & 0x30000ffu;
    v = (v | (v << 8)) & 0x300f00fu;
    v = (v | (v << 4)) & 0x30c30c3u;
    v = (v | (v << 2)) & 0x9249249u;
    return v;
}

// ---------------------------------------------------------------- build
__global__ void kPrep(const Triangle* __restrict__ T, int N, unsigned* sbu) {
    unsigned lmin[3] = { 0xffffffffu,0xffffffffu,0xffffffffu }, lmax[3] = { 0u,0u,0u };
    for (int i = blockIdx.x * blockDim.x + threadIdx.x; i < N; i += gridDim.x * blockDim.x) {
        const Triangle& t = T[i];
        for (int k = 0; k < 3; k++) {
            float a = t.v0[k], b = t.v1[k], c = t.v2[k];
            float cen = (fminf(a, fminf(b, c)) + fmaxf(a, fmaxf(b, c))) * 0.5f;
            lmin[k] = min(lmin[k], f2u(cen)); lmax[k] = max(lmax[k], f2u(cen));
        }
    }
    for (int k = 0; k < 3; k++) {
        for (int o = 16; o; o >>= 1) {
            lmin[k] = min(lmin[k], __shfl_xor_sync(0xffffffffu, lmin[k], o));
            lmax[k] = max(lmax[k], __shfl_xor_sync(0xffffffffu, lmax[k], o));
        }
        if ((threadIdx.x & 31) == 0) { atomicMin(&sbu[k], lmin[k]); atomicMax(&sbu[3 + k], lmax[k]); }
    }
}
__global__ void kMorton(const Triangle* __restrict__ T, int N, const unsigned* sbu, unsigned* code, unsigned* idx) {
    int i = blockIdx.x * blockDim.x + threadIdx.x; if (i >= N) return;
    float clo[3], chi[3], sc[3];
    for (int k = 0; k < 3; k++) { clo[k] = u2f(sbu[k]); chi[k] = u2f(sbu[3 + k]); sc[k] = 1023.0f / fmaxf(chi[k] - clo[k], 1e-20f); }
    const Triangle& t = T[i];
    unsigned m = 0;
    for (int k = 0; k < 3; k++) {
        float a = t.v0[k], b = t.v1[k], c = t.v2[k];
        float cen = (fminf(a, fminf(b, c)) + fmaxf(a, fmaxf(b, c))) * 0.5f;
        float q = (cen - clo[k]) * sc[k];
        q = q < 0.f ? 0.f : (q > 1023.f ? 1023.f : q);
        m |= expand10((unsigned)q) << k;
    }
    code[i] = m; idx[i] = (unsigned)i;
}
__global__ void kLevel(const unsigned* __restrict__ code, const int* __restrict__ cur, const int* __restrict__ curN,
    int* __restrict__ next, int* __restrict__ nextN, Topo* __restrict__ topo, int* nextId) {
    int j = blockIdx.x * blockDim.x + threadIdx.x;
    if (j >= *curN) return;
    int id = cur[j];
    int b = topo[id].start, cnt = topo[id].count;
    if (cnt <= LEAF) return;
    unsigned c0 = code[b], c1 = code[b + cnt - 1], diff = c0 ^ c1;
    int mid;
    if (diff == 0) mid = b + cnt / 2;
    else {
        int bit = 31 - __clz(diff);
        int lo = b, hi = b + cnt - 1;
        while (lo + 1 < hi) { int m = (lo + hi) >> 1; if ((code[m] >> bit) & 1u) hi = m; else lo = m; }
        mid = hi;
    }
    int idl = atomicAdd(nextId, 2), idr = idl + 1;
    topo[id].left = idl; topo[id].right = idr;
    topo[idl].start = b; topo[idl].count = mid - b; topo[idl].left = -1; topo[idl].right = -1; topo[idl].parent = id;
    topo[idr].start = mid; topo[idr].count = b + cnt - mid; topo[idr].left = -1; topo[idr].right = -1; topo[idr].parent = id;
    int pos = atomicAdd(nextN, 2);
    next[pos] = idl; next[pos + 1] = idr;
}
__global__ void kBoxes(const Topo* __restrict__ topo, const Tri* __restrict__ tri, Node* __restrict__ node,
    const int* __restrict__ numNodes) {
    int i = blockIdx.x * (blockDim.x >> 5) + (threadIdx.x >> 5);
    if (i >= *numNodes) return;
    int b = topo[i].start, c = topo[i].count;
    float lo[3] = { 1e30f,1e30f,1e30f }, hi[3] = { -1e30f,-1e30f,-1e30f };
    for (int k = b + (threadIdx.x & 31); k < b + c; k += 32) {
        const Tri& t = tri[k];
        float v[3];
        v[0] = t.v0.x; v[1] = t.v0.y; v[2] = t.v0.z;
        for (int q = 0; q < 3; q++) { lo[q] = fminf(lo[q], v[q]); hi[q] = fmaxf(hi[q], v[q]); }
        v[0] = t.v0.x + t.e1.x; v[1] = t.v0.y + t.e1.y; v[2] = t.v0.z + t.e1.z;
        for (int q = 0; q < 3; q++) { lo[q] = fminf(lo[q], v[q]); hi[q] = fmaxf(hi[q], v[q]); }
        v[0] = t.v0.x + t.e2.x; v[1] = t.v0.y + t.e2.y; v[2] = t.v0.z + t.e2.z;
        for (int q = 0; q < 3; q++) { lo[q] = fminf(lo[q], v[q]); hi[q] = fmaxf(hi[q], v[q]); }
    }
    for (int q = 0; q < 3; q++) {
        for (int o = 16; o; o >>= 1) {
            lo[q] = fminf(lo[q], __shfl_xor_sync(0xffffffffu, lo[q], o));
            hi[q] = fmaxf(hi[q], __shfl_xor_sync(0xffffffffu, hi[q], o));
        }
    }
    if ((threadIdx.x & 31) == 0) {
        Node n;
        n.lo.x = lo[0] - 1e-5f; n.lo.y = lo[1] - 1e-5f; n.lo.z = lo[2] - 1e-5f;
        n.hi.x = hi[0] + 1e-5f; n.hi.y = hi[1] + 1e-5f; n.hi.z = hi[2] + 1e-5f;
        if (topo[i].left >= 0) { n.lo.w = (float)topo[i].left; n.hi.w = (float)topo[i].right; }
        else { n.lo.w = (float)(-(topo[i].start + 1)); n.hi.w = (float)topo[i].count; }
        node[i] = n;
    }
}
__global__ void kWide(const Node* __restrict__ src, const Topo* __restrict__ topo, WNode* __restrict__ dst,
    const int* __restrict__ numNodes) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= *numNodes) return;
    WNode w;
    if (topo[i].left >= 0) {
        const Node gl = src[topo[i].left], gr = src[topo[i].right];
        w.llo = make_float4(gl.lo.x, gl.lo.y, gl.lo.z, (float)topo[i].left);
        w.lhi = make_float4(gl.hi.x, gl.hi.y, gl.hi.z, 0.f);
        w.rlo = make_float4(gr.lo.x, gr.lo.y, gr.lo.z, (float)topo[i].right);
        w.rhi = make_float4(gr.hi.x, gr.hi.y, gr.hi.z, 0.f);
    } else {
        w.llo = make_float4(0.f, 0.f, 0.f, (float)topo[i].start);
        w.lhi = make_float4(0.f, 0.f, 0.f, (float)topo[i].count);
        w.rlo = make_float4(0.f, 0.f, 0.f, 0.f);
        w.rhi = make_float4(0.f, 0.f, 0.f, 0.f);
    }
    dst[i] = w;
}
__global__ void kReorder(const Triangle* __restrict__ T, const unsigned* __restrict__ idxS, int N, Tri* __restrict__ tri,
    float4* __restrict__ attr) {
    int i = blockIdx.x * blockDim.x + threadIdx.x; if (i >= N) return;
    const Triangle& t = T[idxS[i]];
    Tri r;
    r.v0 = make_float4(t.v0[0], t.v0[1], t.v0[2], 0.f);
    r.e1 = make_float4(t.v1[0] - t.v0[0], t.v1[1] - t.v0[1], t.v1[2] - t.v0[2], 0.f);
    r.e2 = make_float4(t.v2[0] - t.v0[0], t.v2[1] - t.v0[1], t.v2[2] - t.v0[2], 0.f);
    tri[i] = r;
    attr[i] = make_float4(t.color[0], t.color[1], t.color[2], t.mirror);
}

// ---------------------------------------------------------------- traversal
__device__ __forceinline__ float invd(float d) { return 1.0f / ((fabsf(d) < 1e-30f) ? (d < 0 ? -1e-30f : 1e-30f) : d); }
__device__ __forceinline__ float3 mk3(V<float> v) { return make_float3(v.x, v.y, v.z); }
__device__ __forceinline__ float3 mki(V<float> v) { return make_float3(invd(v.x), invd(v.y), invd(v.z)); }

__device__ __forceinline__ unsigned boxMask(const Node& n, float3 o, float3 inv, float tmax, float& tn) {
    float t0 = 0.0002f, t1 = tmax;
    float a = (n.lo.x - o.x) * inv.x, b = (n.hi.x - o.x) * inv.x;
    t0 = fmaxf(t0, fminf(a, b)); t1 = fminf(t1, fmaxf(a, b));
    a = (n.lo.y - o.y) * inv.y; b = (n.hi.y - o.y) * inv.y;
    t0 = fmaxf(t0, fminf(a, b)); t1 = fminf(t1, fmaxf(a, b));
    a = (n.lo.z - o.z) * inv.z; b = (n.hi.z - o.z) * inv.z;
    t0 = fmaxf(t0, fminf(a, b)); t1 = fminf(t1, fmaxf(a, b));
    tn = t0;
    return __ballot_sync(0xffffffffu, t0 <= t1);
}
#define LANEBIT (1u << (threadIdx.x & 31))
__device__ __forceinline__ unsigned boxMaskW(float4 lo4, float4 hi4, float3 o, float3 inv, float tmax, float& tn) {
    float t0 = 0.0002f, t1 = tmax;
    float a = (lo4.x - o.x) * inv.x, b = (hi4.x - o.x) * inv.x;
    t0 = fmaxf(t0, fminf(a, b)); t1 = fminf(t1, fmaxf(a, b));
    a = (lo4.y - o.y) * inv.y; b = (hi4.y - o.y) * inv.y;
    t0 = fmaxf(t0, fminf(a, b)); t1 = fminf(t1, fmaxf(a, b));
    a = (lo4.z - o.z) * inv.z; b = (hi4.z - o.z) * inv.z;
    t0 = fmaxf(t0, fminf(a, b)); t1 = fminf(t1, fmaxf(a, b));
    tn = t0;
    return __ballot_sync(0xffffffffu, t0 <= t1);
}

__device__ __forceinline__ void warpClosest(const WNode* __restrict__ node, const Tri* __restrict__ tri,
    float3 o, float3 d, float3 inv, float& tBest, int& id, int* stack) {
    int sp = 1; stack[0] = 0; stack[1] = (int)0xffffffffu;
    while (sp > 0) {
        --sp; int ni = stack[2 * sp]; unsigned mm = (unsigned)stack[2 * sp + 1];
        const WNode n = node[ni];
        if (n.lhi.w > 0.f) {
            int st = (int)n.llo.w, cnt = (int)n.lhi.w;
            for (int i = 0; i < cnt; i++) {
                if (mm & LANEBIT) {
                    const Tri t = tri[st + i];
                    float px = d.y * t.e2.z - d.z * t.e2.y, py = d.z * t.e2.x - d.x * t.e2.z, pz = d.x * t.e2.y - d.y * t.e2.x;
                    float det = t.e1.x * px + t.e1.y * py + t.e1.z * pz;
                    if (fabsf(det) >= 1e-10f) {
                        float idet = __fdividef(1.0f, det);
                        float sx = o.x - t.v0.x, sy = o.y - t.v0.y, sz = o.z - t.v0.z;
                        float u = (sx * px + sy * py + sz * pz) * idet;
                        if (u >= 0.f && u <= 1.f) {
                            float qx = sy * t.e1.z - sz * t.e1.y, qy = sz * t.e1.x - sx * t.e1.z, qz = sx * t.e1.y - sy * t.e1.x;
                            float v = (d.x * qx + d.y * qy + d.z * qz) * idet;
                            if (v >= 0.f && u + v <= 1.f) {
                                float dist = (t.e2.x * qx + t.e2.y * qy + t.e2.z * qz) * idet;
                                if (dist > 0.0002f && dist < tBest) { tBest = dist; id = st + i; }
                            }
                        }
                    }
                }
            }
        } else {
            int l = (int)n.llo.w, r = (int)n.rlo.w;
            float nl, nr2;
            unsigned ml = boxMaskW(n.llo, n.lhi, o, inv, tBest, nl);
            unsigned mr = boxMaskW(n.rlo, n.rhi, o, inv, tBest, nr2);
            unsigned ul = ml ? __reduce_min_sync(0xffffffffu, (ml & LANEBIT) ? f2u(nl) : 0xffffffffu) : 0xffffffffu;
            unsigned ur = mr ? __reduce_min_sync(0xffffffffu, (mr & LANEBIT) ? f2u(nr2) : 0xffffffffu) : 0xffffffffu;
            if (ul < ur) {
                if (mr) { stack[2 * sp] = r; stack[2 * sp + 1] = (int)mr; sp++; }
                if (ml) { stack[2 * sp] = l; stack[2 * sp + 1] = (int)ml; sp++; }
            } else {
                if (ml) { stack[2 * sp] = l; stack[2 * sp + 1] = (int)ml; sp++; }
                if (mr) { stack[2 * sp] = r; stack[2 * sp + 1] = (int)mr; sp++; }
            }
        }
    }
}

__device__ __forceinline__ void warpAnyHit(const WNode* __restrict__ node, const Tri* __restrict__ tri,
    float3 o, float3 d, float3 inv, float limit, bool& blocked, int* stack) {
    unsigned pending = 0xffffffffu; bool hit = false;
    int sp = 1; stack[0] = 0; stack[1] = (int)0xffffffffu;
    while (sp > 0 && pending) {
        --sp; int ni = stack[2 * sp]; unsigned mm = (unsigned)stack[2 * sp + 1] & pending;
        if (!mm) continue;
        const WNode n = node[ni];
        if (n.lhi.w > 0.f) {
            int st = (int)n.llo.w, cnt = (int)n.lhi.w;
            for (int i = 0; i < cnt; i++) {
                if (mm & LANEBIT) {
                    const Tri t = tri[st + i];
                    float px = d.y * t.e2.z - d.z * t.e2.y, py = d.z * t.e2.x - d.x * t.e2.z, pz = d.x * t.e2.y - d.y * t.e2.x;
                    float det = t.e1.x * px + t.e1.y * py + t.e1.z * pz;
                    if (fabsf(det) >= 1e-10f) {
                        float idet = __fdividef(1.0f, det);
                        float sx = o.x - t.v0.x, sy = o.y - t.v0.y, sz = o.z - t.v0.z;
                        float u = (sx * px + sy * py + sz * pz) * idet;
                        if (u >= 0.f && u <= 1.f) {
                            float qx = sy * t.e1.z - sz * t.e1.y, qy = sz * t.e1.x - sx * t.e1.z, qz = sx * t.e1.y - sy * t.e1.x;
                            float v = (d.x * qx + d.y * qy + d.z * qz) * idet;
                            if (v >= 0.f && u + v <= 1.f) {
                                float dist = (t.e2.x * qx + t.e2.y * qy + t.e2.z * qz) * idet;
                                if (dist > 0.0002f && dist < limit) hit = true;
                            }
                        }
                    }
                }
            }
            pending &= ~__ballot_sync(0xffffffffu, hit);
        } else {
            int l = (int)n.llo.w, r = (int)n.rlo.w;
            float nl, nr2;
            unsigned ml = boxMaskW(n.llo, n.lhi, o, inv, limit, nl);
            unsigned mr = boxMaskW(n.rlo, n.rhi, o, inv, limit, nr2);
            if (ml) { stack[2 * sp] = l; stack[2 * sp + 1] = (int)ml; sp++; }
            if (mr) { stack[2 * sp] = r; stack[2 * sp + 1] = (int)mr; sp++; }
        }
    }
    blocked = hit;
}

// ---------------------------------------------------------------- render
__global__ __launch_bounds__(THREADS,5) void kRender(Scene s, const WNode* __restrict__ node, const Tri* __restrict__ tri,
    const float4* __restrict__ attr, float* __restrict__ out, int npix) {
    __shared__ int s_stack[WARPS][2 * STACK_DEPTH];
    const int lane = threadIdx.x & 31, wid = threadIdx.x >> 5;
    int pixel = blockIdx.x * WARPS + wid;
    if (pixel >= npix) return;
    int* stack = s_stack[wid];
    const int W = s.width, H = s.height, spp = s.spp;
    V<float> eye(s.eye), U(s.u), Vv(s.v), Wv(s.w);
    V<float> lightDir = V<float>(s.light).unit();
    float acc0 = 0.f, acc1 = 0.f, acc2 = 0.f;
    for (int base = 0; base < spp; base += 32) {
        int sid = base + lane;
        bool act = sid < spp;
        uint32_t key = s.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
        float px = (float(pixel % W) + sample<float>(key)) / float(W) * 2.0f - 1.0f;
        float py = 1.0f - (float(pixel / W) + sample<float>(key ^ 0xa511e9b3u)) / float(H) * 2.0f;
        V<float> rd = (Wv + U * px + Vv * py).unit();
        V<float> ro = eye;
        V<float> result(0.f, 0.f, 0.f), through(1.f, 1.f, 1.f);
        bool live = act;
        for (int depth = 0; depth < s.max_depth; depth++) {
            if (__all_sync(0xffffffffu, !live)) break;
            float tBest = live ? 1e20f : 0.f; int id = -1;
            warpClosest(node, tri, mk3(ro), mk3(rd), mki(rd), tBest, id, stack);
            bool hitOK = live && id >= 0;
            V<float> p(0.f, 0.f, 0.f), n(0.f, 0.f, 1.f), col(0.f, 0.f, 0.f);
            float mirror = 0.f, cosine = 0.f;
            if (hitOK) {
                const float4 c4 = attr[id];
                col = V<float>(c4.x, c4.y, c4.z); mirror = c4.w;
                const Tri t = tri[id];
                V<float> e1(t.e1.x, t.e1.y, t.e1.z), e2(t.e2.x, t.e2.y, t.e2.z);
                n = e1.cross(e2).unit();
                if (n.dot(rd) > 0.f) n = n * -1.f;
                p = ro + rd * tBest + n * 0.001f;
                float cs = n.dot(lightDir); cosine = cs < 0.f ? 0.f : cs;
            } else if (live) {
                result = result + through * sky(rd); live = false;
            }
            bool needS = hitOK && cosine > 0.f;
            float visible = 0.f;
            if (__any_sync(0xffffffffu, needS)) {
                bool blk = false;
                warpAnyHit(node, tri, mk3(p), mk3(lightDir), mki(lightDir), needS ? 1e20f : 0.f, blk, stack);
                visible = (needS && !blk) ? 1.f : 0.f;
            }
            int open = 0;
            if (s.ao > 0) {
                V<float> axis = fabsf(n.z) < 0.8f ? V<float>(0.f, 0.f, 1.f) : V<float>(0.f, 1.f, 0.f);
                V<float> tx = axis.cross(n).unit(), ty = n.cross(tx);
                for (int a = 0; a < s.ao; a++) {
                    uint32_t k2 = s.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu
                        + uint32_t(depth) * 0xc2b2ae35u + uint32_t(a) * 0x27d4eb2du;
                    float ax = 2.f * sample<float>(k2 ^ 0x68bc21ebu) - 1.f, ay = 2.f * sample<float>(k2 ^ 0x02e5be93u) - 1.f;
                    float az = 0.25f + 0.75f * sample<float>(k2 ^ 0x967a889bu);
                    V<float> dir = (tx * ax + ty * ay + n * az).unit();
                    bool blk = false;
                    warpAnyHit(node, tri, mk3(p), mk3(dir), mki(dir), hitOK ? s.ao_radius : 0.f, blk, stack);
                    if (hitOK && !blk) open++;
                }
            }
            if (hitOK) {
                float ambient = s.ao ? float(open) / float(s.ao) : 1.f;
                float value = 0.08f + 0.20f * ambient + 0.72f * cosine * visible;
                result = result + through * col * (value * (1.f - mirror));
                through = through * mirror;
                if (mirror == 0.f) live = false;
                else { rd = (rd - n * (2.f * rd.dot(n))).unit(); ro = p; }
            }
        }
        if (act) { acc0 += result.x; acc1 += result.y; acc2 += result.z; }
    }
    for (int o = 16; o; o >>= 1) {
        acc0 += __shfl_xor_sync(0xffffffffu, acc0, o);
        acc1 += __shfl_xor_sync(0xffffffffu, acc1, o);
        acc2 += __shfl_xor_sync(0xffffffffu, acc2, o);
    }
    if (lane == 0) {
        float inv = 1.f / float(spp);
        out[3 * size_t(pixel)] = acc0 * inv; out[3 * size_t(pixel) + 1] = acc1 * inv; out[3 * size_t(pixel) + 2] = acc2 * inv;
    }
}

// ---------------------------------------------------------------- host
void init(int max_triangles, int max_pixels, int max_samples) {
    int mt = max_triangles > 0 ? max_triangles : 1;
    g_maxTri = mt;
    ck(cudaMalloc(&d_raw, size_t(mt) * sizeof(Triangle)));
    ck(cudaMalloc(&d_tri, size_t(mt) * sizeof(Tri)));
    ck(cudaMalloc(&d_attr, size_t(mt) * sizeof(float4)));
    ck(cudaMalloc(&d_node, size_t(2 * mt + 2) * sizeof(Node)));
    ck(cudaMalloc(&d_wide, size_t(2 * mt + 2) * sizeof(WNode)));
    ck(cudaMalloc(&d_topo, size_t(2 * mt + 2) * sizeof(Topo)));
    ck(cudaMalloc(&d_blo, size_t(2 * mt + 2) * 3 * sizeof(unsigned)));
    ck(cudaMalloc(&d_bhi, size_t(2 * mt + 2) * 3 * sizeof(unsigned)));
    ck(cudaMalloc(&d_code, size_t(mt) * sizeof(unsigned)));
    ck(cudaMalloc(&d_codeS, size_t(mt) * sizeof(unsigned)));
    ck(cudaMalloc(&d_idx, size_t(mt) * sizeof(unsigned)));
    ck(cudaMalloc(&d_idxS, size_t(mt) * sizeof(unsigned)));
    ck(cudaMalloc(&d_cur, size_t(2 * mt + 2) * sizeof(int)));
    ck(cudaMalloc(&d_next, size_t(2 * mt + 2) * sizeof(int)));
    ck(cudaMalloc(&d_curN, sizeof(int)));
    ck(cudaMalloc(&d_nextN, sizeof(int)));
    ck(cudaMalloc(&d_cnt, size_t(2 * mt + 2) * sizeof(int)));
    ck(cudaMalloc(&d_nextId, sizeof(int)));
    ck(cudaMalloc(&d_sbu, 8 * sizeof(unsigned)));
    cub::DeviceRadixSort::SortPairs(nullptr, g_tmp, d_code, d_codeS, d_idx, d_idxS, mt, 0, 30);
    ck(cudaMalloc(&d_tmp, g_tmp));
    (void)max_pixels; (void)max_samples;
}

void render(const Scene& s, float* device_rgb) {
    const int N = s.triangle_count;
    const int npix = s.width * s.height;
    ck(cudaMemcpyAsync(d_raw, s.triangles, size_t(N) * sizeof(Triangle), cudaMemcpyHostToDevice, g_stream));
    ck(cudaMemsetAsync(d_sbu, 0xff, 3 * sizeof(unsigned), g_stream));
    ck(cudaMemsetAsync(d_sbu + 3, 0, 3 * sizeof(unsigned), g_stream));
    int nb = (N + 255) / 256;
    kPrep<<<std::min(nb, 512), 256, 0, g_stream>>>(d_raw, N, d_sbu);
    kMorton<<<nb, 256, 0, g_stream>>>(d_raw, N, d_sbu, d_code, d_idx);
    cub::DeviceRadixSort::SortPairs(d_tmp, g_tmp, d_code, d_codeS, d_idx, d_idxS, N, 0, 30, g_stream);
    kReorder<<<nb, 256, 0, g_stream>>>(d_raw, d_idxS, N, d_tri, d_attr);
    Topo root; root.start = 0; root.count = N; root.left = -1; root.right = -1; root.parent = -1;
    ck(cudaMemcpyAsync(d_topo, &root, sizeof(Topo), cudaMemcpyHostToDevice, g_stream));
    int one = 1;
    ck(cudaMemcpyAsync(d_nextId, &one, sizeof(int), cudaMemcpyHostToDevice, g_stream));
    int zero = 0;
    ck(cudaMemcpyAsync(d_cur, &zero, sizeof(int), cudaMemcpyHostToDevice, g_stream));
    ck(cudaMemcpyAsync(d_curN, &one, sizeof(int), cudaMemcpyHostToDevice, g_stream));
    int lvlcap = (N + 255) / 256;
    for (int lvl = 0; lvl < 48; lvl++) {
        ck(cudaMemsetAsync(d_nextN, 0, sizeof(int), g_stream));
        kLevel<<<lvlcap, 256, 0, g_stream>>>(d_codeS, d_cur, d_curN, d_next, d_nextN, d_topo, d_nextId);
        std::swap(d_cur, d_next); std::swap(d_curN, d_nextN);
    }
    int nn = 2 * N + 2;
    kBoxes<<<(nn + 3) / 4, 128, 0, g_stream>>>(d_topo, d_tri, d_node, d_nextId);
    int blocks = (npix + WARPS - 1) / WARPS;
    kWide<<<(nn + 255) / 256, 256, 0, g_stream>>>(d_node, d_topo, d_wide, d_nextId);
    kRender<<<blocks, THREADS, 0, g_stream>>>(s, d_wide, d_tri, d_attr, device_rgb, npix);
    ck(cudaGetLastError());
}
