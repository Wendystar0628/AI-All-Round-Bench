#include "rt.h"
#include "render_math.cuh"
#include <cub/cub.cuh>
#include <cuda_runtime.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>

namespace {

static void ck(cudaError_t e) {
    if (e != cudaSuccess) {
        fprintf(stderr, "solution CUDA error: %s\n", cudaGetErrorString(e));
        exit(2);
    }
}

// ---------- Compact GPU Geometry & Uncompressed FP32 BVH8 ----------

// 48 bytes = 3 float4s: centered plane-first + dual barycentric vectors
struct TriGeom {
    float4 f0, f1, f2;
};

// 208 bytes = 13 float4s: 8-wide shallow tree + EXACT FP32 AABBs + ZERO I2F + ZERO byte unpacking!
// For 180k tris (~32k nodes) = 6.6 MB (10% of RTX 4080's 64 MB L2 cache!)
struct alignas(16) BVH8Node {
    float4 lox0, lox1; // children 0..3, 4..7 min x
    float4 hix0, hix1; // children 0..3, 4..7 max x
    float4 loy0, loy1;
    float4 hiy0, hiy1;
    float4 loz0, loz1;
    float4 hiz0, hiz1;
    uint4  meta; // x: child_base | (imask << 24), y: tri_base, z: meta0..3, w: meta4..7
};

struct PixelInfo {
    uint32_t prim_data;   // PRIM_SINGLE: hit_slot | PRIM_LIST: pool_off
    uint32_t shadow_off;  // SH_LIST: pool_off
    uint32_t ao_data;     // AO_LIST: pool_off | AO_FALLBACK: ao_root BVH8 node idx!
    uint32_t flags;
    union {
        float4 ref1_rgb;  // REF1_CONST: rgb | PRIM_LIST(raw): .w = t_cover
        uint4  ref1_raw;  // REF1_SINGLE: (slot, sh_off, ao_data, rflags) | REF1_LIST: (pool_off, cnt, 0, 0)
    };
};

enum PrimMode   : uint32_t { PRIM_DONE = 0, PRIM_SINGLE = 1, PRIM_LIST = 2, PRIM_FALLBACK = 3 };
enum ShadowMode : uint32_t { SH_LIT = 0, SH_DARK = 1, SH_LIST = 2, SH_FALLBACK = 3 };
enum AoMode     : uint32_t { AO_OPEN = 0, AO_LIST = 1, AO_FALLBACK = 2 };
enum Ref1Mode   : uint32_t { REF1_TRACE = 0, REF1_SKY = 1, REF1_CONST = 2, REF1_SINGLE = 3, REF1_LIST = 4 };

#ifndef MAX_PRIM_CAND_VAL
#define MAX_PRIM_CAND_VAL 15
#endif
static constexpr int MAX_PRIM_CAND = MAX_PRIM_CAND_VAL;
static constexpr int MAX_SH_CAND   = 12;
#ifndef MAX_AO_CAND_VAL
#define MAX_AO_CAND_VAL 12
#endif
static constexpr int MAX_AO_CAND   = MAX_AO_CAND_VAL;
#ifndef MAX_REF1_CAND_VAL
#define MAX_REF1_CAND_VAL 12
#endif
static constexpr int MAX_REF1_CAND = MAX_REF1_CAND_VAL;

__host__ __device__ __forceinline__ float half_area(float3 lo, float3 hi) {
    float dx = fmaxf(0.0f, hi.x - lo.x);
    float dy = fmaxf(0.0f, hi.y - lo.y);
    float dz = fmaxf(0.0f, hi.z - lo.z);
    return dx * dy + dy * dz + dz * dx;
}

__device__ __forceinline__ uint64_t expand_bits_21(uint32_t v) {
    uint64_t x = v & 0x1fffffu;
    x = (x | (x << 32)) & 0x001f00000000ffffull;
    x = (x | (x << 16)) & 0x001f0000ff0000ffull;
    x = (x | (x << 8))  & 0x100f00f00f00f00full;
    x = (x | (x << 4))  & 0x10c30c30c30c30c3ull;
    x = (x | (x << 2))  & 0x1249249249249249ull;
    return x;
}

__device__ __forceinline__ uint64_t morton64(float3 c, float3 lo, float3 inv_ext) {
    float fx = fminf(fmaxf((c.x - lo.x) * inv_ext.x, 0.0f), 1.0f);
    float fy = fminf(fmaxf((c.y - lo.y) * inv_ext.y, 0.0f), 1.0f);
    float fz = fminf(fmaxf((c.z - lo.z) * inv_ext.z, 0.0f), 1.0f);
    uint32_t ix = min(2097151u, (uint32_t)(fx * 2097151.0f));
    uint32_t iy = min(2097151u, (uint32_t)(fy * 2097151.0f));
    uint32_t iz = min(2097151u, (uint32_t)(fz * 2097151.0f));
    return (expand_bits_21(ix) << 2) | (expand_bits_21(iy) << 1) | expand_bits_21(iz);
}

__device__ __forceinline__ void atomicMinFloat(float* addr, float val) {
    int* iaddr = (int*)addr;
    int old = *iaddr, assumed;
    do {
        assumed = old;
        if (__int_as_float(assumed) <= val) break;
        old = atomicCAS(iaddr, assumed, __float_as_int(val));
    } while (assumed != old);
}

__device__ __forceinline__ void atomicMaxFloat(float* addr, float val) {
    int* iaddr = (int*)addr;
    int old = *iaddr, assumed;
    do {
        assumed = old;
        if (__int_as_float(assumed) >= val) break;
        old = atomicCAS(iaddr, assumed, __float_as_int(val));
    } while (assumed != old);
}

__device__ __forceinline__ int atomicReserveExact(int* counter, int count, int limit) {
    int old = *counter;
    while (old + count <= limit) {
        int assumed = old;
        old = atomicCAS(counter, assumed, assumed + count);
        if (old == assumed) return assumed;
    }
    return -1;
}

__device__ __forceinline__ int atomicReserveFast(int* counter, int count, int limit) {
    if (*((volatile int*)counter) + count > limit) return -1;
    int off = atomicAdd(counter, count);
    if (off + count <= limit) return off;
    return -1;
}

__device__ __forceinline__ int warpAtomicAdd(int* counter, int val) {
    unsigned mask = __activemask();
    int lane = threadIdx.x & 31;
    int total = 0;
    int my_off = 0;
    unsigned m = mask;
    int leader = __ffs(m) - 1;
    while (m) {
        int src = __ffs(m) - 1;
        m &= m - 1u;
        int v = __shfl_sync(mask, val, src);
        if (src < lane) my_off += v;
        total += v;
    }
    int base = 0;
    if (lane == leader && total > 0) base = atomicAdd(counter, total);
    base = __shfl_sync(mask, base, leader);
    return base + my_off;
}

// ---------- Pre-allocated Workspace ----------

struct Workspace {
    int cap_tris = 0;
    int cap_refs = 0;
    int cap_pixels = 0;
    int cap_pool = 0;
    int cap_blocks = 0;
    cudaStream_t stream = nullptr;

    Triangle* h_tris_pinned = nullptr;
    int* h_ctrl_pinned = nullptr;

    Triangle* d_tris = nullptr;
    TriGeom*  d_tri_geom_raw = nullptr;
    float4*   d_tri_shade = nullptr;
    float*    d_scene_bbox = nullptr;

    float4*   d_ref_lo = nullptr;
    float4*   d_ref_hi = nullptr;
    int*      d_ref_cnt = nullptr;

    uint64_t* d_morton_in = nullptr;
    uint64_t* d_morton_out = nullptr;
    int*      d_idx_in = nullptr;
    int*      d_idx_out = nullptr;
    void*     d_cub_temp = nullptr;
    size_t    cub_temp_bytes = 0;

    float4*   d_bvh2_lo = nullptr;
    float4*   d_bvh2_hi = nullptr;
    int*      d_bvh2_parent = nullptr;
    int*      d_bvh2_tri_cnt = nullptr;
    int*      d_bvh2_visited = nullptr;

    int*      d_clusters_a = nullptr;
    int*      d_clusters_b = nullptr;
    int*      d_nearest = nullptr;
    int*      d_flags = nullptr;
    int*      d_block_sums = nullptr;
    int*      d_ploc_state = nullptr;

    float*    d_dp_cost = nullptr;
    uint8_t*  d_dp_dec = nullptr;
    int2*     d_bfs_q_a = nullptr;
    int2*     d_bfs_q_b = nullptr;
    int*      d_b8_counters = nullptr;

    BVH8Node* d_b8_nodes = nullptr;
    TriGeom*  d_b8_tris = nullptr;
    int*      d_b8_tri_ids = nullptr;

    PixelInfo* d_pix_info = nullptr;
    int*       d_cand_pool = nullptr;
    int*       d_q_sfast = nullptr;      // single-tri (and REF1_SINGLE), ZERO BVH
    int*       d_q_sao = nullptr;        // single-tri, AO-only BVH (direction-sorted!)
    int*       d_q_sao_ref1 = nullptr;   // single-tri + REF1_SINGLE, AO-only BVH (ZERO closest/shadow!)
    int*       d_q_strace = nullptr;     // single-tri, reflection or shadow fallback
    int*       d_q_plist = nullptr;      // multi-tri candidate list
    int*       d_q_fallback = nullptr;   // full BVH fallback
    int*       d_q_single_raw = nullptr; // Pass 1 -> Pass 2
    int*       d_q_ref1_cls = nullptr;   // Pass 2 -> Pass 3
    int*       d_q_pfast = nullptr;      // Pass 4 -> zero-BVH plist
    int*       d_q_pao = nullptr;        // Pass 4 -> AO-only sorted plist
    int*       d_q_pshao = nullptr;      // Pass 4 -> shadow + sorted AO plist (no closest/bounce!)
    int*       d_q_pmir = nullptr;       // Pass 4 -> mirror plist
    int*       d_q_strace_list = nullptr; // Pass 3A -> zero-closest REF1_LIST single-tri
    int*       d_pix_counters = nullptr; // [0..31]

    // Wave 7C-v2: Rare-bounce overflow queue (eliminates CALL/ABI spill & mirror tail stalls!)
    float4*    d_rare_o  = nullptr;      // (ro.x, ro.y, ro.z, int_as_float(pixel))
    float4*    d_rare_d  = nullptr;      // (rd.x, rd.y, rd.z, uint_as_float(cam_key))
    float2*    d_rare_td = nullptr;      // (through, uint_as_float(start_depth))
    int*       d_rare_cnt = nullptr;
};

static constexpr int RARE_CAP = 6291456;

static Workspace W;

// ---------- Step 1: Precompute Triangle Geometry + Scene BBox ----------

__global__ void k_precompute_tris(
    const Triangle* __restrict__ tris,
    int N,
    TriGeom* __restrict__ geom_out,
    float4* __restrict__ shade_out,
    float* __restrict__ scene_bbox)
{
    __shared__ float s_lo_x[256], s_lo_y[256], s_lo_z[256];
    __shared__ float s_hi_x[256], s_hi_y[256], s_hi_z[256];

    float lox = 1e30f, loy = 1e30f, loz = 1e30f;
    float hix = -1e30f, hiy = -1e30f, hiz = -1e30f;

    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < N) {
        const Triangle t = tris[i];
        double v0x = t.v0[0], v0y = t.v0[1], v0z = t.v0[2];
        double e1x = (double)t.v1[0] - v0x, e1y = (double)t.v1[1] - v0y, e1z = (double)t.v1[2] - v0z;
        double e2x = (double)t.v2[0] - v0x, e2y = (double)t.v2[1] - v0y, e2z = (double)t.v2[2] - v0z;

        double nx = e1y * e2z - e1z * e2y;
        double ny = e1z * e2x - e1x * e2z;
        double nz = e1x * e2y - e1y * e2x;
        double n2 = nx * nx + ny * ny + nz * nz;
        double inv_nlen = (n2 > 0.0) ? (1.0 / sqrt(n2)) : 0.0;
        double inv_n2 = (n2 > 0.0) ? (1.0 / n2) : 0.0;

        double unx = nx * inv_nlen, uny = ny * inv_nlen, unz = nz * inv_nlen;
        double ux = (e2y * nz - e2z * ny) * inv_n2;
        double uy = (e2z * nx - e2x * nz) * inv_n2;
        double uz = (e2x * ny - e2y * nx) * inv_n2;
        double vx = (ny * e1z - nz * e1y) * inv_n2;
        double vy = (nz * e1x - nx * e1z) * inv_n2;
        double vz = (nx * e1y - ny * e1x) * inv_n2;

        TriGeom g;
        g.f0 = make_float4((float)v0x, (float)v0y, (float)v0z, (float)unx);
        g.f1 = make_float4((float)uny, (float)unz, (float)ux,  (float)uy);
        g.f2 = make_float4((float)uz,  (float)vx,  (float)vy,  (float)vz);
        geom_out[i] = g;
        shade_out[i] = make_float4(t.color[0], t.color[1], t.color[2], t.mirror);

        lox = fminf(t.v0[0], fminf(t.v1[0], t.v2[0]));
        loy = fminf(t.v0[1], fminf(t.v1[1], t.v2[1]));
        loz = fminf(t.v0[2], fminf(t.v1[2], t.v2[2]));
        hix = fmaxf(t.v0[0], fmaxf(t.v1[0], t.v2[0]));
        hiy = fmaxf(t.v0[1], fmaxf(t.v1[1], t.v2[1]));
        hiz = fmaxf(t.v0[2], fmaxf(t.v1[2], t.v2[2]));
    }

    int tid = threadIdx.x;
    s_lo_x[tid] = lox; s_lo_y[tid] = loy; s_lo_z[tid] = loz;
    s_hi_x[tid] = hix; s_hi_y[tid] = hiy; s_hi_z[tid] = hiz;
    __syncthreads();

    for (int stride = 128; stride > 0; stride >>= 1) {
        if (tid < stride) {
            s_lo_x[tid] = fminf(s_lo_x[tid], s_lo_x[tid + stride]);
            s_lo_y[tid] = fminf(s_lo_y[tid], s_lo_y[tid + stride]);
            s_lo_z[tid] = fminf(s_lo_z[tid], s_lo_z[tid + stride]);
            s_hi_x[tid] = fmaxf(s_hi_x[tid], s_hi_x[tid + stride]);
            s_hi_y[tid] = fmaxf(s_hi_y[tid], s_hi_y[tid + stride]);
            s_hi_z[tid] = fmaxf(s_hi_z[tid], s_hi_z[tid + stride]);
        }
        __syncthreads();
    }
    if (tid == 0) {
        atomicMinFloat(&scene_bbox[0], s_lo_x[0]);
        atomicMinFloat(&scene_bbox[1], s_lo_y[0]);
        atomicMinFloat(&scene_bbox[2], s_lo_z[0]);
        atomicMaxFloat(&scene_bbox[3], s_hi_x[0]);
        atomicMaxFloat(&scene_bbox[4], s_hi_y[0]);
        atomicMaxFloat(&scene_bbox[5], s_hi_z[0]);
    }
}

// ---------- Step 2: Early Split Clipping + Morton Codes ----------

__device__ __forceinline__ float get_axis(float3 v, int axis) {
    return axis == 0 ? v.x : (axis == 1 ? v.y : v.z);
}

__device__ void clip_tri_to_box(float3 v0, float3 v1, float3 v2, float3 blo, float3 bhi, float3& out_lo, float3& out_hi, bool& non_empty) {
    float3 poly_a[10], poly_b[10];
    poly_a[0] = v0; poly_a[1] = v1; poly_a[2] = v2;
    int n = 3;
    float3* src = poly_a; float3* dst = poly_b;

    for (int p = 0; p < 6 && n > 0; ++p) {
        int axis = p >> 1;
        bool is_hi = (p & 1) != 0;
        float plane = is_hi ? get_axis(bhi, axis) : get_axis(blo, axis);
        int out_n = 0;
        float3 prev = src[n - 1];
        float prev_v = get_axis(prev, axis);
        bool prev_in = is_hi ? (prev_v <= plane) : (prev_v >= plane);
        for (int i = 0; i < n; ++i) {
            float3 cur = src[i];
            float cur_v = get_axis(cur, axis);
            bool cur_in = is_hi ? (cur_v <= plane) : (cur_v >= plane);
            if (cur_in != prev_in) {
                float denom = cur_v - prev_v;
                float t = (fabsf(denom) > 1e-20f) ? fminf(fmaxf((plane - prev_v) / denom, 0.0f), 1.0f) : 0.5f;
                float3 inter = make_float3(prev.x + t * (cur.x - prev.x),
                                           prev.y + t * (cur.y - prev.y),
                                           prev.z + t * (cur.z - prev.z));
                if (out_n < 10) dst[out_n++] = inter;
            }
            if (cur_in && out_n < 10) dst[out_n++] = cur;
            prev = cur; prev_v = cur_v; prev_in = cur_in;
        }
        n = out_n;
        float3* tmp = src; src = dst; dst = tmp;
    }

    if (n == 0) { non_empty = false; return; }
    non_empty = true;
    out_lo = src[0]; out_hi = src[0];
    for (int i = 1; i < n; ++i) {
        out_lo.x = fminf(out_lo.x, src[i].x); out_lo.y = fminf(out_lo.y, src[i].y); out_lo.z = fminf(out_lo.z, src[i].z);
        out_hi.x = fmaxf(out_hi.x, src[i].x); out_hi.y = fmaxf(out_hi.y, src[i].y); out_hi.z = fmaxf(out_hi.z, src[i].z);
    }
    out_lo.x -= 1e-5f; out_lo.y -= 1e-5f; out_lo.z -= 1e-5f;
    out_hi.x += 1e-5f; out_hi.y += 1e-5f; out_hi.z += 1e-5f;
}

#ifndef SPLIT_THRESH_FRAC
#define SPLIT_THRESH_FRAC 0.03f
#endif
#ifndef DIAG_SPLIT_RATIO
#define DIAG_SPLIT_RATIO 0.0f
#endif
#ifndef SPLIT_MAX_DEPTH
#define SPLIT_MAX_DEPTH 4
#endif
#ifndef SPLIT_MAX_OUT
#define SPLIT_MAX_OUT 16
#endif

__global__ void k_early_split_and_morton(
    const Triangle* __restrict__ tris,
    int N, int max_refs,
    const float* __restrict__ scene_bbox,
    float4* __restrict__ ref_lo,
    float4* __restrict__ ref_hi,
    uint64_t* __restrict__ morton_out,
    int* __restrict__ idx_out,
    int* __restrict__ ref_cnt)
{
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= N) return;

    float3 s_lo = make_float3(scene_bbox[0], scene_bbox[1], scene_bbox[2]);
    float3 s_hi = make_float3(scene_bbox[3], scene_bbox[4], scene_bbox[5]);
    float3 s_ext = make_float3(s_hi.x - s_lo.x, s_hi.y - s_lo.y, s_hi.z - s_lo.z);
    float3 inv_ext = make_float3(
        s_ext.x > 1e-9f ? 1.0f / s_ext.x : 0.0f,
        s_ext.y > 1e-9f ? 1.0f / s_ext.y : 0.0f,
        s_ext.z > 1e-9f ? 1.0f / s_ext.z : 0.0f);
    float max_scene_ext = fmaxf(s_ext.x, fmaxf(s_ext.y, s_ext.z));
    float split_thresh = fmaxf(max_scene_ext * SPLIT_THRESH_FRAC, 1e-4f);

    const Triangle t = tris[i];
    float3 v0 = make_float3(t.v0[0], t.v0[1], t.v0[2]);
    float3 v1 = make_float3(t.v1[0], t.v1[1], t.v1[2]);
    float3 v2 = make_float3(t.v2[0], t.v2[1], t.v2[2]);

    float3 lo = make_float3(fminf(v0.x, fminf(v1.x, v2.x)), fminf(v0.y, fminf(v1.y, v2.y)), fminf(v0.z, fminf(v1.z, v2.z)));
    float3 hi = make_float3(fmaxf(v0.x, fmaxf(v1.x, v2.x)), fmaxf(v0.y, fmaxf(v1.y, v2.y)), fmaxf(v0.z, fmaxf(v1.z, v2.z)));
    float max_e = fmaxf(hi.x - lo.x, fmaxf(hi.y - lo.y, hi.z - lo.z));

    bool do_split = (N >= 64) && (max_e > split_thresh);
    float diag_area_thresh = 1e30f;
    if (!do_split && N >= 64 && DIAG_SPLIT_RATIO > 0.0f && max_e > max_scene_ext * 0.003f) {
        float e1x = v1.x - v0.x, e1y = v1.y - v0.y, e1z = v1.z - v0.z;
        float e2x = v2.x - v0.x, e2y = v2.y - v0.y, e2z = v2.z - v0.z;
        float cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x;
        float tri_a2 = sqrtf(cx * cx + cy * cy + cz * cz);
        float box_ha = half_area(lo, hi);
        if (box_ha > DIAG_SPLIT_RATIO * fmaxf(tri_a2, 1e-6f) && box_ha > (max_scene_ext * 0.003f) * (max_scene_ext * 0.003f)) {
            do_split = true;
            diag_area_thresh = box_ha * 0.35f;
        }
    }

    if (!do_split) {
        int r = i;
        ref_lo[r] = make_float4(lo.x, lo.y, lo.z, __int_as_float(i));
        ref_hi[r] = make_float4(hi.x, hi.y, hi.z, 0.0f);
        float3 c = make_float3(0.5f * (lo.x + hi.x), 0.5f * (lo.y + hi.y), 0.5f * (lo.z + hi.z));
        morton_out[r] = morton64(c, s_lo, inv_ext);
        idx_out[r] = r;
        return;
    }

    float3 stk_lo[SPLIT_MAX_OUT], stk_hi[SPLIT_MAX_OUT]; int stk_depth[SPLIT_MAX_OUT]; int sp = 0;
    stk_lo[0] = lo; stk_hi[0] = hi; stk_depth[0] = 0; sp = 1;
    float3 out_lo[SPLIT_MAX_OUT], out_hi[SPLIT_MAX_OUT]; int out_n = 0;

    while (sp > 0) {
        --sp;
        float3 blo = stk_lo[sp], bhi = stk_hi[sp]; int d = stk_depth[sp];
        float ex = bhi.x - blo.x, ey = bhi.y - blo.y, ez = bhi.z - blo.z;
        float me = fmaxf(ex, fmaxf(ey, ez));
        bool need_more = (me > split_thresh) || (half_area(blo, bhi) > diag_area_thresh);
        if (d >= SPLIT_MAX_DEPTH || !need_more || out_n + sp + 1 >= SPLIT_MAX_OUT) {
            out_lo[out_n] = blo; out_hi[out_n] = bhi; ++out_n;
            continue;
        }
        int axis = (ex >= ey && ex >= ez) ? 0 : (ey >= ez ? 1 : 2);
        float mid = 0.5f * (get_axis(blo, axis) + get_axis(bhi, axis));
        float3 l_lo = blo, l_hi = bhi, r_lo = blo, r_hi = bhi;
        if (axis == 0) { l_hi.x = mid; r_lo.x = mid; }
        else if (axis == 1) { l_hi.y = mid; r_lo.y = mid; }
        else { l_hi.z = mid; r_lo.z = mid; }

        float3 clo, chi; bool ok;
        clip_tri_to_box(v0, v1, v2, r_lo, r_hi, clo, chi, ok);
        if (ok) { stk_lo[sp] = clo; stk_hi[sp] = chi; stk_depth[sp] = d + 1; ++sp; }
        clip_tri_to_box(v0, v1, v2, l_lo, l_hi, clo, chi, ok);
        if (ok) { stk_lo[sp] = clo; stk_hi[sp] = chi; stk_depth[sp] = d + 1; ++sp; }
    }

    if (out_n <= 0) { out_lo[0] = lo; out_hi[0] = hi; out_n = 1; }
    int extra = out_n - 1; int base = -1;
    if (extra > 0) {
        base = atomicReserveExact(ref_cnt, extra, max_refs);
        if (base < 0) { out_lo[0] = lo; out_hi[0] = hi; out_n = 1; }
    }
    for (int k = 0; k < out_n; ++k) {
        int r = (k == 0) ? i : (base + k - 1);
        float3 alo = out_lo[k], ahi = out_hi[k];
        ref_lo[r] = make_float4(alo.x, alo.y, alo.z, __int_as_float(i));
        ref_hi[r] = make_float4(ahi.x, ahi.y, ahi.z, 0.0f);
        float3 c = make_float3(0.5f * (alo.x + ahi.x), 0.5f * (alo.y + ahi.y), 0.5f * (alo.z + ahi.z));
        morton_out[r] = morton64(c, s_lo, inv_ext);
        idx_out[r] = r;
    }
}

// ---------- Step 3: GPU PLOC BVH2 Builder ----------

__global__ void k_init_bvh2_leaves(
    const int* __restrict__ sorted_idx, const float4* __restrict__ ref_lo, const float4* __restrict__ ref_hi, int M,
    float4* __restrict__ bvh2_lo, float4* __restrict__ bvh2_hi, int* __restrict__ bvh2_parent, int* __restrict__ bvh2_tri_cnt, int* __restrict__ clusters)
{
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= M) return;
    int r = sorted_idx[i];
    float4 rl = ref_lo[r], rh = ref_hi[r];
    bvh2_lo[i] = make_float4(rl.x, rl.y, rl.z, __int_as_float(-1));
    bvh2_hi[i] = make_float4(rh.x, rh.y, rh.z, rl.w); // tri_id in rl.w
    bvh2_parent[i] = -1;
    bvh2_tri_cnt[i] = 1;
    clusters[i] = i;
}

#ifndef PLOC_R_VAL
#define PLOC_R_VAL 12
#endif
static constexpr int PLOC_R = PLOC_R_VAL;
static constexpr int PLOC_BLOCK = 256;

__global__ void k_ploc_nearest(
    const int* __restrict__ clusters_a, const int* __restrict__ clusters_b,
    const float4* __restrict__ bvh2_lo, const float4* __restrict__ bvh2_hi,
    const int* __restrict__ ploc_state, int* __restrict__ nearest)
{
    int M = ploc_state[0];
    if (M <= 1024) return;
    const int* clusters = (ploc_state[4] & 1) ? clusters_b : clusters_a;

    __shared__ float3 s_lo[PLOC_BLOCK + 2 * PLOC_R];
    __shared__ float3 s_hi[PLOC_BLOCK + 2 * PLOC_R];

    int base = blockIdx.x * PLOC_BLOCK;
    if (base >= M) return;

    int tid = threadIdx.x;
    for (int idx = tid; idx < PLOC_BLOCK + 2 * PLOC_R; idx += PLOC_BLOCK) {
        int gi = base + idx - PLOC_R;
        if (gi >= 0 && gi < M) {
            int c = clusters[gi];
            float4 l = bvh2_lo[c], h = bvh2_hi[c];
            s_lo[idx] = make_float3(l.x, l.y, l.z);
            s_hi[idx] = make_float3(h.x, h.y, h.z);
        }
    }
    __syncthreads();

    int i = base + tid;
    if (i >= M) return;
    float3 my_lo = s_lo[tid + PLOC_R], my_hi = s_hi[tid + PLOC_R];
    uint64_t best_key = 0xFFFFFFFFFFFFFFFFull;
    int lo_off = max(-PLOC_R, -i), hi_off = min(PLOC_R, M - 1 - i);
    for (int off = lo_off; off <= hi_off; ++off) {
        if (off == 0) continue;
        float3 olo = s_lo[tid + PLOC_R + off], ohi = s_hi[tid + PLOC_R + off];
        float3 ulo = make_float3(fminf(my_lo.x, olo.x), fminf(my_lo.y, olo.y), fminf(my_lo.z, olo.z));
        float3 uhi = make_float3(fmaxf(my_hi.x, ohi.x), fmaxf(my_hi.y, ohi.y), fmaxf(my_hi.z, ohi.z));
        float a = half_area(ulo, uhi) + 0.0f;
        uint64_t key = ((uint64_t)__float_as_uint(a) << 32) | (uint32_t)(i + off);
        if (key < best_key) best_key = key;
    }
    nearest[i] = (int)(best_key & 0xFFFFFFFFu);
}

__global__ void k_ploc_merge_and_count(
    const int* __restrict__ clusters_a, const int* __restrict__ clusters_b,
    const int* __restrict__ nearest,
    float4* __restrict__ bvh2_lo, float4* __restrict__ bvh2_hi,
    int* __restrict__ bvh2_parent, int* __restrict__ bvh2_tri_cnt,
    int* __restrict__ ploc_state, int* __restrict__ merged_out, int* __restrict__ block_sums)
{
    int M = ploc_state[0];
    if (M <= 1024) return;
    const int* clusters_in = (ploc_state[4] & 1) ? clusters_b : clusters_a;

    int i = blockIdx.x * blockDim.x + threadIdx.x;
    int valid = 0, out_node = -1;
    if (i < M) {
        int j = nearest[i];
        if (nearest[j] == i) {
            if (i < j) {
                int L = clusters_in[i], R = clusters_in[j];
                int u = atomicAdd(&ploc_state[1], 1);
                float4 ll = bvh2_lo[L], lh = bvh2_hi[L], rl = bvh2_lo[R], rh = bvh2_hi[R];
                bvh2_lo[u] = make_float4(fminf(ll.x, rl.x), fminf(ll.y, rl.y), fminf(ll.z, rl.z), __int_as_float(L));
                bvh2_hi[u] = make_float4(fmaxf(lh.x, rh.x), fmaxf(lh.y, rh.y), fmaxf(lh.z, rh.z), __int_as_float(R));
                bvh2_parent[L] = u; bvh2_parent[R] = u; bvh2_parent[u] = -1;
                bvh2_tri_cnt[u] = bvh2_tri_cnt[L] + bvh2_tri_cnt[R];
                out_node = u; valid = 1;
            }
        } else {
            out_node = clusters_in[i]; valid = 1;
        }
        merged_out[i] = out_node;
    }

    typedef cub::BlockReduce<int, PLOC_BLOCK> BlockReduce;
    __shared__ typename BlockReduce::TempStorage temp_storage;
    int bsum = BlockReduce(temp_storage).Sum(valid);
    if (threadIdx.x == 0) {
        int num_blocks = (M + PLOC_BLOCK - 1) / PLOC_BLOCK;
        if (blockIdx.x < num_blocks) block_sums[blockIdx.x] = bsum;
    }
}

__global__ void k_scan_block_sums(int* __restrict__ block_sums, int* __restrict__ ploc_state) {
    int M = ploc_state[0];
    if (threadIdx.x == 0) ploc_state[3] = M;
    if (M <= 1024) return;
    int num_blocks = (M + PLOC_BLOCK - 1) / PLOC_BLOCK;

    typedef cub::BlockScan<int, 1024> BlockScan;
    __shared__ typename BlockScan::TempStorage temp;
    __shared__ int running;
    if (threadIdx.x == 0) running = 0;
    __syncthreads();

    for (int base = 0; base < num_blocks; base += 1024) {
        int idx = base + threadIdx.x;
        int val = (idx < num_blocks) ? block_sums[idx] : 0;
        int prefix, aggregate;
        BlockScan(temp).ExclusiveSum(val, prefix, aggregate);
        if (idx < num_blocks) block_sums[idx] = running + prefix;
        __syncthreads();
        if (threadIdx.x == 0) running += aggregate;
        __syncthreads();
    }
    if (threadIdx.x == 0) { ploc_state[0] = running; ploc_state[4] ^= 1; }
}

__global__ void k_ploc_scatter(
    const int* __restrict__ merged_in, const int* __restrict__ block_sums, const int* __restrict__ ploc_state,
    int* __restrict__ clusters_a, int* __restrict__ clusters_b)
{
    int old_M = ploc_state[3];
    if (old_M <= 1024) return;
    int* clusters_out = (ploc_state[4] & 1) ? clusters_b : clusters_a;
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    int node = (i < old_M) ? merged_in[i] : -1;
    int valid = (node >= 0) ? 1 : 0;

    typedef cub::BlockScan<int, PLOC_BLOCK> BlockScan;
    __shared__ typename BlockScan::TempStorage temp;
    int local_off;
    BlockScan(temp).ExclusiveSum(valid, local_off);
    if (valid) clusters_out[block_sums[blockIdx.x] + local_off] = node;
}

__global__ void k_ploc_finish_small(
    const int* __restrict__ clusters_a, const int* __restrict__ clusters_b,
    float4* __restrict__ bvh2_lo, float4* __restrict__ bvh2_hi,
    int* __restrict__ bvh2_parent, int* __restrict__ bvh2_tri_cnt, int* __restrict__ ploc_state)
{
    int M = ploc_state[0];
    if (M > 1024) return;
    const int* clusters = (ploc_state[4] & 1) ? clusters_b : clusters_a;

    __shared__ int s_cid[1024], s_near[1024], s_M, s_next_u;
    __shared__ float3 s_lo[1024], s_hi[1024];
    typedef cub::BlockScan<int, 1024> BlockScan;
    __shared__ typename BlockScan::TempStorage scan_temp;

    int tid = threadIdx.x;
    if (tid == 0) { s_M = M; s_next_u = ploc_state[1]; }
    if (tid < M) {
        int c = clusters[tid]; s_cid[tid] = c;
        float4 l = bvh2_lo[c], h = bvh2_hi[c];
        s_lo[tid] = make_float3(l.x, l.y, l.z); s_hi[tid] = make_float3(h.x, h.y, h.z);
    }
    __syncthreads();

    while (s_M > 1) {
        int curM = s_M;
        int R = (curM <= 64) ? curM : 16;
        if (tid < curM) {
            float3 my_lo = s_lo[tid], my_hi = s_hi[tid];
            uint64_t best_key = 0xFFFFFFFFFFFFFFFFull;
            int lo_j = max(0, tid - R), hi_j = min(curM - 1, tid + R);
            for (int j = lo_j; j <= hi_j; ++j) {
                if (j == tid) continue;
                float3 olo = s_lo[j], ohi = s_hi[j];
                float3 ulo = make_float3(fminf(my_lo.x, olo.x), fminf(my_lo.y, olo.y), fminf(my_lo.z, olo.z));
                float3 uhi = make_float3(fmaxf(my_hi.x, ohi.x), fmaxf(my_hi.y, ohi.y), fmaxf(my_hi.z, ohi.z));
                float a = half_area(ulo, uhi) + 0.0f;
                uint64_t key = ((uint64_t)__float_as_uint(a) << 32) | (uint32_t)j;
                if (key < best_key) best_key = key;
            }
            s_near[tid] = (int)(best_key & 0xFFFFFFFFu);
        }
        __syncthreads();

        int valid = 0, my_new_c = -1;
        float3 my_new_lo, my_new_hi;
        if (tid < curM) {
            int j = s_near[tid];
            if (s_near[j] == tid) {
                if (tid < j) {
                    int L = s_cid[tid], Rc = s_cid[j];
                    int u = atomicAdd(&s_next_u, 1);
                    float3 ll = s_lo[tid], lh = s_hi[tid], rl = s_lo[j], rh = s_hi[j];
                    my_new_lo = make_float3(fminf(ll.x, rl.x), fminf(ll.y, rl.y), fminf(ll.z, rl.z));
                    my_new_hi = make_float3(fmaxf(lh.x, rh.x), fmaxf(lh.y, rh.y), fmaxf(lh.z, rh.z));
                    bvh2_lo[u] = make_float4(my_new_lo.x, my_new_lo.y, my_new_lo.z, __int_as_float(L));
                    bvh2_hi[u] = make_float4(my_new_hi.x, my_new_hi.y, my_new_hi.z, __int_as_float(Rc));
                    bvh2_parent[L] = u; bvh2_parent[Rc] = u; bvh2_parent[u] = -1;
                    bvh2_tri_cnt[u] = bvh2_tri_cnt[L] + bvh2_tri_cnt[Rc];
                    my_new_c = u; valid = 1;
                }
            } else {
                my_new_c = s_cid[tid]; my_new_lo = s_lo[tid]; my_new_hi = s_hi[tid]; valid = 1;
            }
        }
        int dst, newM;
        BlockScan(scan_temp).ExclusiveSum(valid, dst, newM);
        __syncthreads();
        if (valid) { s_cid[dst] = my_new_c; s_lo[dst] = my_new_lo; s_hi[dst] = my_new_hi; }
        if (tid == 0) s_M = newM;
        __syncthreads();
    }

    if (tid == 0) { ploc_state[0] = 1; ploc_state[1] = s_next_u; ploc_state[2] = s_cid[0]; }
}

// ---------- Step 4: Optimal Bottom-Up DP (BVH2 -> Uncompressed FP32 BVH8) ----------

static constexpr float B8_C_NODE = 1.0f;
#ifndef B8_C_TRI_VAL
#define B8_C_TRI_VAL 0.25f
#endif
static constexpr float B8_C_TRI  = B8_C_TRI_VAL;

__global__ void k_bvh8_dp(
    int M,
    const float4* __restrict__ bvh2_lo, const float4* __restrict__ bvh2_hi,
    const int* __restrict__ bvh2_parent, const int* __restrict__ bvh2_tri_cnt,
    int* __restrict__ bvh2_visited, float* __restrict__ dp_cost, uint8_t* __restrict__ dp_dec)
{
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= M) return;

    float4 l0 = bvh2_lo[i], h0 = bvh2_hi[i];
    float leaf_c = half_area(make_float3(l0.x, l0.y, l0.z), make_float3(h0.x, h0.y, h0.z)) * B8_C_TRI;
    for (int s = 0; s < 7; ++s) dp_cost[size_t(i) * 7 + s] = leaf_c;
    for (int s = 0; s < 8; ++s) dp_dec[size_t(i) * 8 + s] = 0;
    __threadfence();

    int cur = bvh2_parent[i];
    while (cur >= 0) {
        if (atomicAdd(&bvh2_visited[cur], 1) == 0) return;

        float4 lo4 = bvh2_lo[cur], hi4 = bvh2_hi[cur];
        int L = __float_as_int(lo4.w), R = __float_as_int(hi4.w);
        float area_u = half_area(make_float3(lo4.x, lo4.y, lo4.z), make_float3(hi4.x, hi4.y, hi4.z));
        int tcnt = bvh2_tri_cnt[cur];

        float cL[7], cR[7];
        for (int s = 0; s < 7; ++s) { cL[s] = dp_cost[size_t(L) * 7 + s]; cR[s] = dp_cost[size_t(R) * 7 + s]; }

        float best8 = 1e30f; uint8_t best8_k = 1;
        for (int k = 1; k <= 7; ++k) {
            float c = cL[k - 1] + cR[7 - k];
            if (c < best8) { best8 = c; best8_k = (uint8_t)k; }
        }
        float c_int = area_u * B8_C_NODE + best8;
        float c_leaf = (tcnt <= 3) ? (area_u * B8_C_TRI * (float)tcnt) : 1e30f;

        float c_one = (c_leaf <= c_int) ? c_leaf : c_int;
        uint8_t dec0 = (c_leaf <= c_int) ? 0 : best8_k;

        float my_c[7]; uint8_t my_dec[8];
        my_c[0] = c_one; my_dec[0] = dec0;
        for (int slots = 2; slots <= 7; ++slots) {
            float best = c_one; uint8_t bk = 0;
            for (int k = 1; k < slots; ++k) {
                float c = cL[k - 1] + cR[slots - k - 1];
                if (c < best) { best = c; bk = (uint8_t)k; }
            }
            my_c[slots - 1] = best; my_dec[slots - 1] = bk;
        }
        my_dec[7] = best8_k;

        for (int s = 0; s < 7; ++s) dp_cost[size_t(cur) * 7 + s] = my_c[s];
        for (int s = 0; s < 8; ++s) dp_dec[size_t(cur) * 8 + s] = my_dec[s];
        __threadfence();

        cur = bvh2_parent[cur];
    }
}

__global__ void k_init_bfs_root(const int* __restrict__ ploc_state, int2* __restrict__ q_a, int* __restrict__ counters) {
    q_a[0] = make_int2(0, ploc_state[2]);
    counters[0] = 1; counters[1] = 0; counters[2] = 1; counters[3] = 0;
}

__global__ void k_swap_bfs_counters(int* __restrict__ counters) {
    counters[2] = counters[3]; counters[3] = 0;
}

__global__ void k_bvh8_emit_level(
    const int2* __restrict__ cur_q, int2* __restrict__ next_q, int* __restrict__ counters,
    const float4* __restrict__ bvh2_lo, const float4* __restrict__ bvh2_hi,
    const uint8_t* __restrict__ dp_dec, const TriGeom* __restrict__ tri_geom_raw,
    BVH8Node* __restrict__ b8_nodes, TriGeom* __restrict__ b8_tris, int* __restrict__ b8_tri_ids)
{
    int q_cnt = counters[2];
    int tid = blockIdx.x * blockDim.x + threadIdx.x;
    if (tid >= q_cnt) return;

    int2 item = cur_q[tid];
    int b8_idx = item.x, root_u = item.y;

    int ch_node[8]; bool ch_internal[8]; int nc = 0;
    float4 rlo4 = bvh2_lo[root_u], rhi4 = bvh2_hi[root_u];
    int root_L = __float_as_int(rlo4.w);
    if (root_L < 0 || dp_dec[size_t(root_u) * 8 + 0] == 0) {
        ch_node[0] = root_u; ch_internal[0] = false; nc = 1;
    } else {
        int stk_u[16], stk_s[16], sp = 0;
        int root_R = __float_as_int(rhi4.w);
        int k = dp_dec[size_t(root_u) * 8 + 0];
        stk_u[sp] = root_R; stk_s[sp] = 8 - k; ++sp;
        stk_u[sp] = root_L; stk_s[sp] = k; ++sp;
        while (sp > 0) {
            --sp;
            int v = stk_u[sp], s = stk_s[sp];
            int vL = __float_as_int(bvh2_lo[v].w);
            uint8_t d_s = (s >= 2) ? dp_dec[size_t(v) * 8 + (s - 1)] : 0;
            if (vL < 0 || s == 1 || d_s == 0) {
                uint8_t d0 = dp_dec[size_t(v) * 8 + 0];
                ch_node[nc] = v; ch_internal[nc] = (vL >= 0 && d0 != 0); ++nc;
            } else {
                int vR = __float_as_int(bvh2_hi[v].w);
                stk_u[sp] = vR; stk_s[sp] = s - d_s; ++sp;
                stk_u[sp] = vL; stk_s[sp] = d_s; ++sp;
            }
        }
    }

    float3 p_cen = make_float3(0.5f * (rlo4.x + rhi4.x), 0.5f * (rlo4.y + rhi4.y), 0.5f * (rlo4.z + rhi4.z));
    int slot_to_ch[8];
    for (int s = 0; s < 8; ++s) slot_to_ch[s] = -1;
    bool ch_used[8] = {};
    float3 ch_off[8];
    for (int i = 0; i < nc; ++i) {
        float4 l = bvh2_lo[ch_node[i]], h = bvh2_hi[ch_node[i]];
        ch_off[i] = make_float3(0.5f * (l.x + h.x) - p_cen.x, 0.5f * (l.y + h.y) - p_cen.y, 0.5f * (l.z + h.z) - p_cen.z);
    }
    for (int iter = 0; iter < nc; ++iter) {
        float best_score = -1e30f; int best_c = -1, best_s = -1;
        for (int c = 0; c < nc; ++c) {
            if (ch_used[c]) continue;
            for (int s = 0; s < 8; ++s) {
                if (slot_to_ch[s] >= 0) continue;
                float sc = ch_off[c].x * ((s & 1) ? 1.0f : -1.0f)
                         + ch_off[c].y * ((s & 2) ? 1.0f : -1.0f)
                         + ch_off[c].z * ((s & 4) ? 1.0f : -1.0f);
                if (sc > best_score) { best_score = sc; best_c = c; best_s = s; }
            }
        }
        ch_used[best_c] = true; slot_to_ch[best_s] = best_c;
    }

    int num_int = 0, num_tris = 0;
    int leaf_tris[8][3], leaf_cnt[8] = {};
    uint8_t imask = 0;

    for (int s = 0; s < 8; ++s) {
        int c = slot_to_ch[s];
        if (c < 0) continue;
        if (ch_internal[c]) {
            imask |= (uint8_t)(1u << s);
            ++num_int;
        } else {
            int lstk[8], lsp = 0, cnt = 0;
            lstk[lsp++] = ch_node[c];
            while (lsp > 0) {
                int v = lstk[--lsp];
                int vL = __float_as_int(bvh2_lo[v].w), vR = __float_as_int(bvh2_hi[v].w);
                if (vL < 0) leaf_tris[s][cnt++] = vR;
                else { lstk[lsp++] = vR; lstk[lsp++] = vL; }
            }
            leaf_cnt[s] = cnt; num_tris += cnt;
        }
    }

    uint32_t child_base = num_int ? (uint32_t)atomicAdd(&counters[0], num_int) : 0u;
    uint32_t tri_base   = num_tris ? (uint32_t)atomicAdd(&counters[1], num_tris) : 0u;

    uint8_t meta[8] = {};
    float lx[8], hx[8], ly[8], hy[8], lz[8], hz[8];
    int int_off = 0, tri_off = 0;

    for (int s = 0; s < 8; ++s) {
        int c = slot_to_ch[s];
        if (c < 0) {
            meta[s] = 0;
            lx[s] = ly[s] = lz[s] = 1e30f;
            hx[s] = hy[s] = hz[s] = -1e30f;
            continue;
        }
        int v = ch_node[c];
        float4 l = bvh2_lo[v], h = bvh2_hi[v];
        lx[s] = l.x - 1e-5f; ly[s] = l.y - 1e-5f; lz[s] = l.z - 1e-5f;
        hx[s] = h.x + 1e-5f; hy[s] = h.y + 1e-5f; hz[s] = h.z + 1e-5f;

        if (ch_internal[c]) {
            meta[s] = 0;
            int q_dst = atomicAdd(&counters[3], 1);
            next_q[q_dst] = make_int2((int)(child_base + int_off), v);
            ++int_off;
        } else {
            int cnt = leaf_cnt[s];
            uint32_t unary = (1u << cnt) - 1u;
            meta[s] = (uint8_t)((unary << 5) | (uint32_t)tri_off);
            for (int k = 0; k < cnt; ++k) {
                int orig = leaf_tris[s][k];
                b8_tris[tri_base + tri_off + k] = tri_geom_raw[orig];
                b8_tri_ids[tri_base + tri_off + k] = orig;
            }
            tri_off += cnt;
        }
    }

    auto pack4 = [](uint8_t a, uint8_t b, uint8_t c, uint8_t d) -> uint32_t {
        return (uint32_t)a | ((uint32_t)b << 8) | ((uint32_t)c << 16) | ((uint32_t)d << 24);
    };

    BVH8Node node;
    node.lox0 = make_float4(lx[0], lx[1], lx[2], lx[3]); node.lox1 = make_float4(lx[4], lx[5], lx[6], lx[7]);
    node.hix0 = make_float4(hx[0], hx[1], hx[2], hx[3]); node.hix1 = make_float4(hx[4], hx[5], hx[6], hx[7]);
    node.loy0 = make_float4(ly[0], ly[1], ly[2], ly[3]); node.loy1 = make_float4(ly[4], ly[5], ly[6], ly[7]);
    node.hiy0 = make_float4(hy[0], hy[1], hy[2], hy[3]); node.hiy1 = make_float4(hy[4], hy[5], hy[6], hy[7]);
    node.loz0 = make_float4(lz[0], lz[1], lz[2], lz[3]); node.loz1 = make_float4(lz[4], lz[5], lz[6], lz[7]);
    node.hiz0 = make_float4(hz[0], hz[1], hz[2], hz[3]); node.hiz1 = make_float4(hz[4], hz[5], hz[6], hz[7]);
    node.meta = make_uint4((child_base & 0x00FFFFFFu) | ((uint32_t)imask << 24),
                           tri_base,
                           pack4(meta[0], meta[1], meta[2], meta[3]),
                           pack4(meta[4], meta[5], meta[6], meta[7]));
    b8_nodes[b8_idx] = node;
}

// ---------- Step 5: Rendering Helpers & Blazing-Fast Zero-I2F FP32 BVH8 Traversal ----------

struct RenderParams {
    int width, height, spp, ao, max_depth;
    unsigned seed;
    float inv_w_2, inv_h_2, inv_spp, inv_ao;
    float3 eye, u, v, w, light;
    float3 light_inv_d;
    int light_bx_lo, light_bx_hi;
    int light_by_lo, light_by_hi;
    int light_bz_lo, light_bz_hi;
    uint32_t light_octinv;
    float ao_radius;
    const BVH8Node* b8_nodes;
    const TriGeom*  b8_tris;
    const int*      b8_tri_ids;
    const float4*   tri_shade;
    const Triangle* raw_tris;
};

__device__ __forceinline__ float sample_f(uint32_t x) {
    return float(mix32(x) >> 8) * (1.0f / 16777216.0f);
}

__device__ __forceinline__ float3 normalize3(float3 v) {
    float inv = rsqrtf(v.x * v.x + v.y * v.y + v.z * v.z);
    return make_float3(v.x * inv, v.y * inv, v.z * inv);
}

__device__ __forceinline__ float3 cross3(float3 a, float3 b) {
    return make_float3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}

__device__ __forceinline__ float dot3(float3 a, float3 b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}

__device__ __forceinline__ float3 reflect3(float3 d, float3 n) {
    float k = 2.0f * dot3(d, n);
    return normalize3(make_float3(d.x - n.x * k, d.y - n.y * k, d.z - n.z * k));
}

__device__ __forceinline__ float3 sky_color(float3 d) {
    float a = 0.5f * (d.y + 1.0f);
    return make_float3(
        0.95f * (1.0f - a) + 0.40f * a,
        0.93f * (1.0f - a) + 0.55f * a,
        0.95f * (1.0f - a) + 0.85f * a);
}

__device__ __forceinline__ float fast_rcp(float x) {
    float r;
    asm("rcp.approx.ftz.f32 %0, %1;" : "=f"(r) : "f"(x));
    return r;
}

__device__ __forceinline__ bool intersect_tri_geom(
    const TriGeom& __restrict__ g,
    float3 o, float3 d, float hit_t,
    float& out_t)
{
    float4 f0 = __ldg(&g.f0);
    float4 f1 = __ldg(&g.f1);
    float nx = f0.w, ny = f1.x, nz = f1.y;
    float denom = fmaf(d.x, nx, fmaf(d.y, ny, d.z * nz));
    if (fabsf(denom) < 1e-9f) return false;
    float sx = o.x - f0.x;
    float sy = o.y - f0.y;
    float sz = o.z - f0.z;
    float t = -fmaf(sx, nx, fmaf(sy, ny, sz * nz)) * fast_rcp(denom);
    if (!(t > 0.0002f && t < hit_t)) return false;

    float4 f2 = __ldg(&g.f2);
    float hx = fmaf(t, d.x, sx);
    float hy = fmaf(t, d.y, sy);
    float hz = fmaf(t, d.z, sz);
    float u = fmaf(hx, f1.z, fmaf(hy, f1.w, hz * f2.x));
    if (!(u >= 0.0f && u <= 1.0f)) return false;
    float v = fmaf(hx, f2.y, fmaf(hy, f2.z, hz * f2.w));
    if (!(v >= 0.0f && u + v <= 1.0f)) return false;
    out_t = t;
    return true;
}

__device__ __forceinline__ bool eval_tri_plane(
    const TriGeom& __restrict__ g,
    float3 o, float3 d,
    float& out_t, float& out_u, float& out_v, float& out_denom)
{
    float4 f0 = __ldg(&g.f0);
    float4 f1 = __ldg(&g.f1);
    float nx = f0.w, ny = f1.x, nz = f1.y;
    float denom = fmaf(d.x, nx, fmaf(d.y, ny, d.z * nz));
    out_denom = denom;
    if (fabsf(denom) < 1e-6f) return false;
    float sx = o.x - f0.x;
    float sy = o.y - f0.y;
    float sz = o.z - f0.z;
    float t = -fmaf(sx, nx, fmaf(sy, ny, sz * nz)) * fast_rcp(denom);
    float4 f2 = __ldg(&g.f2);
    float hx = fmaf(t, d.x, sx);
    float hy = fmaf(t, d.y, sy);
    float hz = fmaf(t, d.z, sz);
    out_t = t;
    out_u = fmaf(hx, f1.z, fmaf(hy, f1.w, hz * f2.x));
    out_v = fmaf(hx, f2.y, fmaf(hy, f2.z, hz * f2.w));
    return true;
}

__device__ __forceinline__ bool tri_may_hit_frustum(
    const TriGeom& __restrict__ g,
    float3 eye, const float3 D[4],
    const float t_min[4], const float t_cov[4], bool has_cover)
{
    float4 f0 = __ldg(&g.f0);
    float4 f1 = __ldg(&g.f1);
    float3 n = make_float3(f0.w, f1.x, f1.y);

    float den[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) den[k] = dot3(D[k], n);

    bool all_pos = (den[0] > 1e-6f && den[1] > 1e-6f && den[2] > 1e-6f && den[3] > 1e-6f);
    bool all_neg = (den[0] < -1e-6f && den[1] < -1e-6f && den[2] < -1e-6f && den[3] < -1e-6f);
    if (!all_pos && !all_neg) return true;

    float sx = eye.x - f0.x, sy = eye.y - f0.y, sz = eye.z - f0.z;
    float num = -(sx * n.x + sy * n.y + sz * n.z);

    float t[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) t[k] = __fdividef(num, den[k]);

    if (t[0] <= t_min[0] - 1e-4f && t[1] <= t_min[1] - 1e-4f &&
        t[2] <= t_min[2] - 1e-4f && t[3] <= t_min[3] - 1e-4f) return false;

    if (has_cover && t[0] > 0.0f) {
        if (t[0] > t_cov[0] + 2e-4f && t[1] > t_cov[1] + 2e-4f &&
            t[2] > t_cov[2] + 2e-4f && t[3] > t_cov[3] + 2e-4f) return false;
    }

    float4 f2 = __ldg(&g.f2);
    float u[4], v[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) {
        float hx = fmaf(t[k], D[k].x, sx);
        float hy = fmaf(t[k], D[k].y, sy);
        float hz = fmaf(t[k], D[k].z, sz);
        u[k] = fmaf(hx, f1.z, fmaf(hy, f1.w, hz * f2.x));
        v[k] = fmaf(hx, f2.y, fmaf(hy, f2.z, hz * f2.w));
    }

    float u_min = fminf(fminf(u[0], u[1]), fminf(u[2], u[3]));
    float u_max = fmaxf(fmaxf(u[0], u[1]), fmaxf(u[2], u[3]));
    if (u_max < -1e-4f || u_min > 1.0f + 1e-4f) return false;

    float v_min = fminf(fminf(v[0], v[1]), fminf(v[2], v[3]));
    float v_max = fmaxf(fmaxf(v[0], v[1]), fmaxf(v[2], v[3]));
    if (v_max < -1e-4f || v_min > 1.0f + 1e-4f) return false;

    float uv_min = fminf(fminf(u[0] + v[0], u[1] + v[1]), fminf(u[2] + v[2], u[3] + v[3]));
    if (uv_min > 1.0f + 1e-4f) return false;
    return true;
}

// ZERO-I2F, ZERO-FSEL, ZERO-byte-unpacking, FAST-RCP 8-wide FP32 BVH8 traversal!
static constexpr int SMEM_STACK = 6; // 6 * 128 * 8 = 6 KB -> high occupancy + 64 KB L1!
static constexpr int SPILL_STACK = 88;

__device__ __forceinline__ uint32_t test_bvh8_half_ptr(
    const float4* __restrict__ px_lo, const float4* __restrict__ px_hi,
    const float4* __restrict__ py_lo, const float4* __restrict__ py_hi,
    const float4* __restrict__ pz_lo, const float4* __restrict__ pz_hi,
    float inv_dx, float inv_dy, float inv_dz,
    float nox, float noy, float noz,
    float tmin_r, float max_t)
{
    float4 ax = __ldg(px_lo), bx = __ldg(px_hi);
    float4 ay = __ldg(py_lo), by = __ldg(py_hi);
    float4 az = __ldg(pz_lo), bz = __ldg(pz_hi);

    uint32_t mask = 0u;
    {
        float t0 = fmaxf(fmaxf(fmaf(ax.x, inv_dx, nox), fmaf(ay.x, inv_dy, noy)), fmaxf(fmaf(az.x, inv_dz, noz), tmin_r));
        float t1 = fminf(fminf(fmaf(bx.x, inv_dx, nox), fmaf(by.x, inv_dy, noy)), fminf(fmaf(bz.x, inv_dz, noz), max_t));
        if (t0 <= t1) mask |= 1u;
    }
    {
        float t0 = fmaxf(fmaxf(fmaf(ax.y, inv_dx, nox), fmaf(ay.y, inv_dy, noy)), fmaxf(fmaf(az.y, inv_dz, noz), tmin_r));
        float t1 = fminf(fminf(fmaf(bx.y, inv_dx, nox), fmaf(by.y, inv_dy, noy)), fminf(fmaf(bz.y, inv_dz, noz), max_t));
        if (t0 <= t1) mask |= 2u;
    }
    {
        float t0 = fmaxf(fmaxf(fmaf(ax.z, inv_dx, nox), fmaf(ay.z, inv_dy, noy)), fmaxf(fmaf(az.z, inv_dz, noz), tmin_r));
        float t1 = fminf(fminf(fmaf(bx.z, inv_dx, nox), fmaf(by.z, inv_dy, noy)), fminf(fmaf(bz.z, inv_dz, noz), max_t));
        if (t0 <= t1) mask |= 4u;
    }
    {
        float t0 = fmaxf(fmaxf(fmaf(ax.w, inv_dx, nox), fmaf(ay.w, inv_dy, noy)), fmaxf(fmaf(az.w, inv_dz, noz), tmin_r));
        float t1 = fminf(fminf(fmaf(bx.w, inv_dx, nox), fmaf(by.w, inv_dy, noy)), fminf(fmaf(bz.w, inv_dz, noz), max_t));
        if (t0 <= t1) mask |= 8u;
    }
    return mask;
}

__device__ __forceinline__ uint32_t test_bvh8_half_shadow_ptr(
    const float4* __restrict__ px_lo, const float4* __restrict__ px_hi,
    const float4* __restrict__ py_lo, const float4* __restrict__ py_hi,
    const float4* __restrict__ pz_lo, const float4* __restrict__ pz_hi,
    float inv_dx, float inv_dy, float inv_dz,
    float nox, float noy, float noz,
    float tmin_r)
{
    float4 ax = __ldg(px_lo), bx = __ldg(px_hi);
    float4 ay = __ldg(py_lo), by = __ldg(py_hi);
    float4 az = __ldg(pz_lo), bz = __ldg(pz_hi);

    uint32_t mask = 0u;
    {
        float t0 = fmaxf(fmaxf(fmaf(ax.x, inv_dx, nox), fmaf(ay.x, inv_dy, noy)), fmaxf(fmaf(az.x, inv_dz, noz), tmin_r));
        float t1 = fminf(fmaf(bx.x, inv_dx, nox), fminf(fmaf(by.x, inv_dy, noy), fmaf(bz.x, inv_dz, noz)));
        if (t0 <= t1) mask |= 1u;
    }
    {
        float t0 = fmaxf(fmaxf(fmaf(ax.y, inv_dx, nox), fmaf(ay.y, inv_dy, noy)), fmaxf(fmaf(az.y, inv_dz, noz), tmin_r));
        float t1 = fminf(fmaf(bx.y, inv_dx, nox), fminf(fmaf(by.y, inv_dy, noy), fmaf(bz.y, inv_dz, noz)));
        if (t0 <= t1) mask |= 2u;
    }
    {
        float t0 = fmaxf(fmaxf(fmaf(ax.z, inv_dx, nox), fmaf(ay.z, inv_dy, noy)), fmaxf(fmaf(az.z, inv_dz, noz), tmin_r));
        float t1 = fminf(fmaf(bx.z, inv_dx, nox), fminf(fmaf(by.z, inv_dy, noy), fmaf(bz.z, inv_dz, noz)));
        if (t0 <= t1) mask |= 4u;
    }
    {
        float t0 = fmaxf(fmaxf(fmaf(ax.w, inv_dx, nox), fmaf(ay.w, inv_dy, noy)), fmaxf(fmaf(az.w, inv_dz, noz), tmin_r));
        float t1 = fminf(fmaf(bx.w, inv_dx, nox), fminf(fmaf(by.w, inv_dy, noy), fmaf(bz.w, inv_dz, noz)));
        if (t0 <= t1) mask |= 8u;
    }
    return mask;
}

__device__ __forceinline__ uint32_t test_bvh8_half_mint0_ptr(
    const float4* __restrict__ px_lo, const float4* __restrict__ px_hi,
    const float4* __restrict__ py_lo, const float4* __restrict__ py_hi,
    const float4* __restrict__ pz_lo, const float4* __restrict__ pz_hi,
    float inv_dx, float inv_dy, float inv_dz,
    float nox, float noy, float noz,
    float tmin_r, float max_t,
    float& min_t0)
{
    float4 ax = __ldg(px_lo), bx = __ldg(px_hi);
    float4 ay = __ldg(py_lo), by = __ldg(py_hi);
    float4 az = __ldg(pz_lo), bz = __ldg(pz_hi);

    uint32_t mask = 0u;
    {
        float t0 = fmaxf(fmaxf(fmaf(ax.x, inv_dx, nox), fmaf(ay.x, inv_dy, noy)), fmaxf(fmaf(az.x, inv_dz, noz), tmin_r));
        float t1 = fminf(fminf(fmaf(bx.x, inv_dx, nox), fmaf(by.x, inv_dy, noy)), fminf(fmaf(bz.x, inv_dz, noz), max_t));
        if (t0 <= t1) { mask |= 1u; min_t0 = fminf(min_t0, t0); }
    }
    {
        float t0 = fmaxf(fmaxf(fmaf(ax.y, inv_dx, nox), fmaf(ay.y, inv_dy, noy)), fmaxf(fmaf(az.y, inv_dz, noz), tmin_r));
        float t1 = fminf(fminf(fmaf(bx.y, inv_dx, nox), fmaf(by.y, inv_dy, noy)), fminf(fmaf(bz.y, inv_dz, noz), max_t));
        if (t0 <= t1) { mask |= 2u; min_t0 = fminf(min_t0, t0); }
    }
    {
        float t0 = fmaxf(fmaxf(fmaf(ax.z, inv_dx, nox), fmaf(ay.z, inv_dy, noy)), fmaxf(fmaf(az.z, inv_dz, noz), tmin_r));
        float t1 = fminf(fminf(fmaf(bx.z, inv_dx, nox), fmaf(by.z, inv_dy, noy)), fminf(fmaf(bz.z, inv_dz, noz), max_t));
        if (t0 <= t1) { mask |= 4u; min_t0 = fminf(min_t0, t0); }
    }
    {
        float t0 = fmaxf(fmaxf(fmaf(ax.w, inv_dx, nox), fmaf(ay.w, inv_dy, noy)), fmaxf(fmaf(az.w, inv_dz, noz), tmin_r));
        float t1 = fminf(fminf(fmaf(bx.w, inv_dx, nox), fmaf(by.w, inv_dy, noy)), fminf(fmaf(bz.w, inv_dz, noz), max_t));
        if (t0 <= t1) { mask |= 8u; min_t0 = fminf(min_t0, t0); }
    }
    return mask;
}

// Ultra-Lean Zero-FSEL Any-Hit BVH8 (supports single start_node OR multi-root packed frontier `(nroots << 28) | data`!)
template<int BLOCK_SZ, int STACK_DEPTH = SMEM_STACK>
__device__ bool traverse_bvh8_any(
    const BVH8Node* __restrict__ nodes,
    const TriGeom* __restrict__ tris,
    uint2* __restrict__ s_stack,
    float3 o, float3 d, float max_t,
    uint32_t start_packed = 0u,
    const int* __restrict__ cand_pool = nullptr)
{
    constexpr float TMIN = 0.0002f;
    max_t = fminf(max_t, 1e6f);

    float inv_dx = (fabsf(d.x) > 1e-15f) ? fast_rcp(d.x) : copysignf(1e15f, d.x);
    float inv_dy = (fabsf(d.y) > 1e-15f) ? fast_rcp(d.y) : copysignf(1e15f, d.y);
    float inv_dz = (fabsf(d.z) > 1e-15f) ? fast_rcp(d.z) : copysignf(1e15f, d.z);
    float nox = -o.x * inv_dx, noy = -o.y * inv_dy, noz = -o.z * inv_dz;

    uint32_t octinv = 7u ^ ((d.x < 0.0f ? 1u : 0u) | (d.y < 0.0f ? 2u : 0u) | (d.z < 0.0f ? 4u : 0u));

    uint2 spill[SPILL_STACK];
    int sp = 0;
    const int tid = (BLOCK_SZ == 32) ? (threadIdx.x & 31) : threadIdx.x;
    uint2 node_group = make_uint2(0u, 0u);
    uint32_t nroots = start_packed >> 28;
    uint32_t start_data = start_packed & 0x0FFFFFFFu;
    uint32_t cur_node = start_data;
    if (nroots >= 2u && cand_pool != nullptr) {
        cur_node = (uint32_t)__ldg(&cand_pool[start_data]);
        for (uint32_t r = 1u; r < nroots; ++r) {
            uint2 entry = make_uint2((uint32_t)__ldg(&cand_pool[start_data + r]), 0x01000000u);
            if (sp < STACK_DEPTH) s_stack[sp * BLOCK_SZ + tid] = entry;
            else spill[sp - STACK_DEPTH] = entry;
            ++sp;
        }
    }

    while (true) {
        const BVH8Node* np = nodes + cur_node;
        const char* base = reinterpret_cast<const char*>(np);
        uint4 m = __ldg(&np->meta);
        uint32_t imask = m.x >> 24;

        uint32_t oct_l = octinv;
        asm("" : "+r"(oct_l));
        int bx_lo = (oct_l & 1u) ? 0 : 32;    int bx_hi = 32 - bx_lo;
        int by_lo = (oct_l & 2u) ? 64 : 96;   int by_hi = 160 - by_lo;
        int bz_lo = (oct_l & 4u) ? 128 : 160; int bz_hi = 288 - bz_lo;

        const float4* px_lo = reinterpret_cast<const float4*>(base + bx_lo);
        const float4* px_hi = reinterpret_cast<const float4*>(base + bx_hi);
        const float4* py_lo = reinterpret_cast<const float4*>(base + by_lo);
        const float4* py_hi = reinterpret_cast<const float4*>(base + by_hi);
        const float4* pz_lo = reinterpret_cast<const float4*>(base + bz_lo);
        const float4* pz_hi = reinterpret_cast<const float4*>(base + bz_hi);

        uint32_t hit_slots = test_bvh8_half_ptr(
            px_lo, px_hi, py_lo, py_hi, pz_lo, pz_hi,
            inv_dx, inv_dy, inv_dz, nox, noy, noz, TMIN, max_t);
        hit_slots |= test_bvh8_half_ptr(
            px_lo + 1, px_hi + 1, py_lo + 1, py_hi + 1, pz_lo + 1, pz_hi + 1,
            inv_dx, inv_dy, inv_dz, nox, noy, noz, TMIN, max_t) << 4;

        // Test leaf triangles FIRST for instant early-out!
        uint32_t lh = hit_slots & ~imask;
        if (lh) {
            uint32_t tmask = 0u;
            while (lh) {
                int s = __ffs(lh) - 1;
                lh &= lh - 1u;
                uint32_t mb = ((s < 4 ? m.z : m.w) >> ((s & 3) * 8)) & 0xFFu;
                tmask |= (mb >> 5) << (mb & 31u);
            }
            while (tmask) {
                int bit = __ffs(tmask) - 1;
                tmask &= tmask - 1u;
                float t;
                if (intersect_tri_geom(tris[m.y + (uint32_t)bit], o, d, max_t, t)) return true;
            }
        }

        uint32_t p = hit_slots & imask;
        if (p) {
            if (octinv & 1u) p = ((p & 0x55u) << 1) | ((p & 0xAAu) >> 1);
            if (octinv & 2u) p = ((p & 0x33u) << 2) | ((p & 0xCCu) >> 2);
            if (octinv & 4u) p = ((p & 0x0Fu) << 4) | ((p & 0xF0u) >> 4);
            if (node_group.y > 0x00FFFFFFu) {
                if (sp < STACK_DEPTH) { s_stack[sp * BLOCK_SZ + tid] = node_group; ++sp; }
                else if (sp < STACK_DEPTH + SPILL_STACK) { spill[sp - STACK_DEPTH] = node_group; ++sp; }
            }
            node_group = make_uint2(m.x & 0x00FFFFFFu, (p << 24) | imask);
        }

        if (node_group.y <= 0x00FFFFFFu) {
            if (sp == 0) return false;
            --sp;
            node_group = (sp < STACK_DEPTH) ? s_stack[sp * BLOCK_SZ + tid] : spill[sp - STACK_DEPTH];
        }
        int prio = 31 - __clz(node_group.y);
        node_group.y ^= (1u << prio);
        int s = (prio - 24) ^ (int)octinv;
        cur_node = node_group.x + __popc(node_group.y & ((1u << s) - 1u));
    }
}

// Fixed-Direction Uniform-Register Shadow BVH8 (ZERO inv_d div, ZERO FSEL, NO max_t clamp!)
template<int BLOCK_SZ, int STACK_DEPTH = SMEM_STACK>
__device__ bool traverse_bvh8_shadow(
    const RenderParams& rp,
    uint2* __restrict__ s_stack,
    float3 o,
    uint32_t start_node = 0u)
{
    constexpr float TMIN = 0.0002f;
    float inv_dx = rp.light_inv_d.x, inv_dy = rp.light_inv_d.y, inv_dz = rp.light_inv_d.z;
    float nox = -o.x * inv_dx, noy = -o.y * inv_dy, noz = -o.z * inv_dz;
    uint32_t octinv = rp.light_octinv;

    uint2 spill[SPILL_STACK];
    int sp = 0;
    const int tid = (BLOCK_SZ == 32) ? (threadIdx.x & 31) : threadIdx.x;
    uint2 node_group = make_uint2(0u, 0u);
    uint32_t cur_node = start_node;

    while (true) {
        const BVH8Node* np = rp.b8_nodes + cur_node;
        const char* base = reinterpret_cast<const char*>(np);
        uint4 m = __ldg(&np->meta);
        uint32_t imask = m.x >> 24;

        const float4* px_lo = reinterpret_cast<const float4*>(base + rp.light_bx_lo);
        const float4* px_hi = reinterpret_cast<const float4*>(base + rp.light_bx_hi);
        const float4* py_lo = reinterpret_cast<const float4*>(base + rp.light_by_lo);
        const float4* py_hi = reinterpret_cast<const float4*>(base + rp.light_by_hi);
        const float4* pz_lo = reinterpret_cast<const float4*>(base + rp.light_bz_lo);
        const float4* pz_hi = reinterpret_cast<const float4*>(base + rp.light_bz_hi);

        uint32_t hit_slots = test_bvh8_half_shadow_ptr(
            px_lo, px_hi, py_lo, py_hi, pz_lo, pz_hi,
            inv_dx, inv_dy, inv_dz, nox, noy, noz, TMIN);
        hit_slots |= test_bvh8_half_shadow_ptr(
            px_lo + 1, px_hi + 1, py_lo + 1, py_hi + 1, pz_lo + 1, pz_hi + 1,
            inv_dx, inv_dy, inv_dz, nox, noy, noz, TMIN) << 4;

        uint32_t lh = hit_slots & ~imask;
        if (lh) {
            uint32_t tmask = 0u;
            while (lh) {
                int s = __ffs(lh) - 1;
                lh &= lh - 1u;
                uint32_t mb = ((s < 4 ? m.z : m.w) >> ((s & 3) * 8)) & 0xFFu;
                tmask |= (mb >> 5) << (mb & 31u);
            }
            while (tmask) {
                int bit = __ffs(tmask) - 1;
                tmask &= tmask - 1u;
                float t;
                if (intersect_tri_geom(rp.b8_tris[m.y + (uint32_t)bit], o, rp.light, 1e6f, t)) return true;
            }
        }

        uint32_t p = hit_slots & imask;
        if (p) {
            if (octinv & 1u) p = ((p & 0x55u) << 1) | ((p & 0xAAu) >> 1);
            if (octinv & 2u) p = ((p & 0x33u) << 2) | ((p & 0xCCu) >> 2);
            if (octinv & 4u) p = ((p & 0x0Fu) << 4) | ((p & 0xF0u) >> 4);
            if (node_group.y > 0x00FFFFFFu) {
                if (sp < STACK_DEPTH) { s_stack[sp * BLOCK_SZ + tid] = node_group; ++sp; }
                else if (sp < STACK_DEPTH + SPILL_STACK) { spill[sp - STACK_DEPTH] = node_group; ++sp; }
            }
            node_group = make_uint2(m.x & 0x00FFFFFFu, (p << 24) | imask);
        }

        if (node_group.y <= 0x00FFFFFFu) {
            if (sp == 0) return false;
            --sp;
            node_group = (sp < STACK_DEPTH) ? s_stack[sp * BLOCK_SZ + tid] : spill[sp - STACK_DEPTH];
        }
        int prio = 31 - __clz(node_group.y);
        node_group.y ^= (1u << prio);
        int s = (prio - 24) ^ (int)octinv;
        cur_node = node_group.x + __popc(node_group.y & ((1u << s) - 1u));
    }
}

// Zero-FSEL, Zero-Spill Closest-Hit BVH8 with bf16 min_t0 packed in bits 8..23 of node_group.y!
template<int BLOCK_SZ, int STACK_DEPTH = SMEM_STACK>
__device__ int traverse_bvh8_closest(
    const BVH8Node* __restrict__ nodes,
    const TriGeom* __restrict__ tris,
    uint2* __restrict__ s_stack,
    float3 o, float3 d, float& hit_t)
{
    constexpr float TMIN = 0.0002f;
    float max_t = fminf(hit_t, 1e6f);

    float inv_dx = (fabsf(d.x) > 1e-15f) ? fast_rcp(d.x) : copysignf(1e15f, d.x);
    float inv_dy = (fabsf(d.y) > 1e-15f) ? fast_rcp(d.y) : copysignf(1e15f, d.y);
    float inv_dz = (fabsf(d.z) > 1e-15f) ? fast_rcp(d.z) : copysignf(1e15f, d.z);
    float nox = -o.x * inv_dx, noy = -o.y * inv_dy, noz = -o.z * inv_dz;

    uint32_t octinv = 7u ^ ((d.x < 0.0f ? 1u : 0u) | (d.y < 0.0f ? 2u : 0u) | (d.z < 0.0f ? 4u : 0u));

    uint2 spill[SPILL_STACK];
    int sp = 0;
    const int tid = (BLOCK_SZ == 32) ? (threadIdx.x & 31) : threadIdx.x;
    int hit_slot = -1;
    uint2 node_group = make_uint2(0u, 0u);
    uint32_t cur_node = 0u;

    while (true) {
        const BVH8Node* np = nodes + cur_node;
        const char* base = reinterpret_cast<const char*>(np);
        uint4 m = __ldg(&np->meta);
        uint32_t imask = m.x >> 24;

        uint32_t oct_l = octinv;
        asm("" : "+r"(oct_l));
        int bx_lo = (oct_l & 1u) ? 0 : 32;    int bx_hi = 32 - bx_lo;
        int by_lo = (oct_l & 2u) ? 64 : 96;   int by_hi = 160 - by_lo;
        int bz_lo = (oct_l & 4u) ? 128 : 160; int bz_hi = 288 - bz_lo;

        const float4* px_lo = reinterpret_cast<const float4*>(base + bx_lo);
        const float4* px_hi = reinterpret_cast<const float4*>(base + bx_hi);
        const float4* py_lo = reinterpret_cast<const float4*>(base + by_lo);
        const float4* py_hi = reinterpret_cast<const float4*>(base + by_hi);
        const float4* pz_lo = reinterpret_cast<const float4*>(base + bz_lo);
        const float4* pz_hi = reinterpret_cast<const float4*>(base + bz_hi);

        float min_t0 = 1e30f;
        uint32_t hit_slots = test_bvh8_half_mint0_ptr(
            px_lo, px_hi, py_lo, py_hi, pz_lo, pz_hi,
            inv_dx, inv_dy, inv_dz, nox, noy, noz, TMIN, max_t, min_t0);
        hit_slots |= test_bvh8_half_mint0_ptr(
            px_lo + 1, px_hi + 1, py_lo + 1, py_hi + 1, pz_lo + 1, pz_hi + 1,
            inv_dx, inv_dy, inv_dz, nox, noy, noz, TMIN, max_t, min_t0) << 4;

        // Intersect hit leaf triangles first (tightens max_t immediately!)
        uint32_t lh = hit_slots & ~imask;
        if (lh) {
            uint32_t tmask = 0u;
            while (lh) {
                int s = __ffs(lh) - 1;
                lh &= lh - 1u;
                uint32_t mb = ((s < 4 ? m.z : m.w) >> ((s & 3) * 8)) & 0xFFu;
                tmask |= (mb >> 5) << (mb & 31u);
            }
            while (tmask) {
                int bit = __ffs(tmask) - 1;
                tmask &= tmask - 1u;
                uint32_t tidx = m.y + (uint32_t)bit;
                float t;
                if (intersect_tri_geom(tris[tidx], o, d, max_t, t)) {
                    max_t = t;
                    hit_slot = (int)tidx;
                }
            }
        }

        uint32_t max_t_bf16 = __float_as_uint(max_t) >> 16;
        uint32_t p = hit_slots & imask;
        if (p && (__float_as_uint(min_t0) >> 16) <= max_t_bf16) {
            if (octinv & 1u) p = ((p & 0x55u) << 1) | ((p & 0xAAu) >> 1);
            if (octinv & 2u) p = ((p & 0x33u) << 2) | ((p & 0xCCu) >> 2);
            if (octinv & 4u) p = ((p & 0x0Fu) << 4) | ((p & 0xF0u) >> 4);
            if (node_group.y > 0x00FFFFFFu && ((node_group.y >> 8) & 0xFFFFu) <= max_t_bf16) {
                if (sp < STACK_DEPTH) { s_stack[sp * BLOCK_SZ + tid] = node_group; ++sp; }
                else if (sp < STACK_DEPTH + SPILL_STACK) { spill[sp - STACK_DEPTH] = node_group; ++sp; }
            }
            uint32_t mt_bf16 = __float_as_uint(min_t0) >> 16;
            node_group = make_uint2(m.x & 0x00FFFFFFu, (p << 24) | (mt_bf16 << 8) | imask);
        }

        while (node_group.y <= 0x00FFFFFFu || ((node_group.y >> 8) & 0xFFFFu) > max_t_bf16) {
            if (sp == 0) goto closest_done;
            --sp;
            node_group = (sp < STACK_DEPTH) ? s_stack[sp * BLOCK_SZ + tid] : spill[sp - STACK_DEPTH];
        }
        int prio = 31 - __clz(node_group.y);
        node_group.y ^= (1u << prio);
        int s = (prio - 24) ^ (int)octinv;
        cur_node = node_group.x + __popc(node_group.y & ((1u << s) - 1u));
    }

closest_done:
    if (hit_slot >= 0) hit_t = max_t;
    return hit_slot;
}

// ---------- Phase B: Exact FP32 BVH8 Frustum, Shadow Beam & 4-Plane AO Pyramid ----------

__device__ __forceinline__ bool box_in_frustum(
    float3 blo, float3 bhi, float3 eye,
    const float3 N[4], const float slack[4],
    float3 d_cen, float near_min, float far_max)
{
    if (blo.x > bhi.x) return false;
    float3 rlo = make_float3(blo.x - eye.x, blo.y - eye.y, blo.z - eye.z);
    float3 rhi = make_float3(bhi.x - eye.x, bhi.y - eye.y, bhi.z - eye.z);

    float max_d = (d_cen.x >= 0.0f ? rhi.x : rlo.x) * d_cen.x
                + (d_cen.y >= 0.0f ? rhi.y : rlo.y) * d_cen.y
                + (d_cen.z >= 0.0f ? rhi.z : rlo.z) * d_cen.z;
    if (max_d < near_min) return false;
    float min_d = (d_cen.x >= 0.0f ? rlo.x : rhi.x) * d_cen.x
                + (d_cen.y >= 0.0f ? rlo.y : rhi.y) * d_cen.y
                + (d_cen.z >= 0.0f ? rlo.z : rhi.z) * d_cen.z;
    if (min_d > far_max) return false;

    #pragma unroll
    for (int k = 0; k < 4; ++k) {
        float md = (N[k].x >= 0.0f ? rhi.x : rlo.x) * N[k].x
                 + (N[k].y >= 0.0f ? rhi.y : rlo.y) * N[k].y
                 + (N[k].z >= 0.0f ? rhi.z : rlo.z) * N[k].z;
        if (md < slack[k]) return false;
    }
    return true;
}

__device__ __forceinline__ bool build_frustum_planes(
    const float3 D[4], float3 d_cen, float3 N[4], float min_dot[4], float& min_cos)
{
    min_cos = fminf(fminf(dot3(D[0], d_cen), dot3(D[1], d_cen)),
                    fminf(dot3(D[2], d_cen), dot3(D[3], d_cen)));
    if (min_cos <= 0.9999f) return false;

    float3 e0 = cross3(D[2], D[0]), e1 = cross3(D[1], D[3]);
    float3 e2 = cross3(D[0], D[1]), e3 = cross3(D[3], D[2]);
    if (dot3(e0, e0) < 1e-20f || dot3(e1, e1) < 1e-20f || dot3(e2, e2) < 1e-20f || dot3(e3, e3) < 1e-20f) return false;

    N[0] = normalize3(e0); N[1] = normalize3(e1);
    N[2] = normalize3(e2); N[3] = normalize3(e3);
    #pragma unroll
    for (int k = 0; k < 4; ++k) {
        if (dot3(N[k], d_cen) < 0.0f) N[k] = make_float3(-N[k].x, -N[k].y, -N[k].z);
        min_dot[k] = fminf(fminf(dot3(N[k], D[0]), dot3(N[k], D[1])),
                           fminf(dot3(N[k], D[2]), dot3(N[k], D[3])));
    }
    return true;
}

__device__ __forceinline__ float get4(float4 v, int i) {
    return i == 0 ? v.x : (i == 1 ? v.y : (i == 2 ? v.z : v.w));
}

static constexpr int CLASSIFY_BLOCK = 128;
static constexpr int CLS_SMEM_STACK_U2  = 8;  // 8 * 128 * 8 = 8192 B -> 64 KB SMEM + 64 KB L1!
static constexpr int CLS_SMEM_STACK_U32 = 16; // 16 * 128 * 4 = 8192 B (same 8 KB union!)

__device__ int query_frustum_candidates(
    const RenderParams& rp,
    uint2* __restrict__ s_stack,
    float3 eye, const float3 D[4], const float3 N[4], const float slack[4],
    float3 d_cen, float near_min, float far_max,
    const float t_min[4], const float t_cov[4], bool has_cover,
    int skip0, int skip1, int skip2, int max_cand,
    int* out_slots, int* out_origs)
{
    const int tid = threadIdx.x;
    uint32_t spill[32];
    s_stack[tid].x = 0u;
    int sp = 1;
    int nc = 0;

    while (sp > 0) {
        --sp;
        uint32_t nidx;
        if (sp < CLS_SMEM_STACK_U32) {
            uint2 v = s_stack[(sp >> 1) * CLASSIFY_BLOCK + tid];
            nidx = (sp & 1) ? v.y : v.x;
        } else {
            nidx = spill[sp - CLS_SMEM_STACK_U32];
        }
        const BVH8Node* np = rp.b8_nodes + nidx;
        uint4 m = __ldg(&np->meta);
        uint32_t child_base = m.x & 0x00FFFFFFu;
        uint32_t imask = m.x >> 24;

        int int_off = 0;
        for (int half = 0; half < 2; ++half) {
            float4 lx = __ldg(half ? &np->lox1 : &np->lox0);
            float4 hx = __ldg(half ? &np->hix1 : &np->hix0);
            float4 ly = __ldg(half ? &np->loy1 : &np->loy0);
            float4 hy = __ldg(half ? &np->hiy1 : &np->hiy0);
            float4 lz = __ldg(half ? &np->loz1 : &np->loz0);
            float4 hz = __ldg(half ? &np->hiz1 : &np->hiz0);
            uint32_t mword = half ? m.w : m.z;

            for (int i = 0; i < 4; ++i) {
                int s = (half << 2) + i;
                bool is_int = ((imask >> s) & 1u) != 0;
                int my_int_off = int_off;
                if (is_int) ++int_off;
                uint32_t mb = (mword >> (i * 8)) & 0xFFu;
                if (!is_int && mb == 0u) continue;

                float3 clo = make_float3(get4(lx, i), get4(ly, i), get4(lz, i));
                float3 chi = make_float3(get4(hx, i), get4(hy, i), get4(hz, i));
                if (!box_in_frustum(clo, chi, eye, N, slack, d_cen, near_min, far_max)) continue;

                if (is_int) {
                    if (sp >= CLS_SMEM_STACK_U32 + 32) return -1;
                    uint32_t cidx = child_base + (uint32_t)my_int_off;
                    if (sp < CLS_SMEM_STACK_U32) {
                        uint2& slot = s_stack[(sp >> 1) * CLASSIFY_BLOCK + tid];
                        if (sp & 1) slot.y = cidx; else slot.x = cidx;
                    } else {
                        spill[sp - CLS_SMEM_STACK_U32] = cidx;
                    }
                    ++sp;
                } else {
                    uint32_t tmask = (mb >> 5) << (mb & 31u);
                    while (tmask) {
                        int bit = __ffs(tmask) - 1;
                        tmask &= tmask - 1u;
                        int slot = (int)(m.y + (uint32_t)bit);
                        int orig = __ldg(&rp.b8_tri_ids[slot]);
                        if (orig == skip0 || orig == skip1 || orig == skip2) continue;
                        if (!tri_may_hit_frustum(rp.b8_tris[slot], eye, D, t_min, t_cov, has_cover)) continue;
                        bool dup = false;
                        for (int k = 0; k < nc; ++k) if (out_origs[k] == orig) { dup = true; break; }
                        if (!dup) {
                            if (nc >= max_cand) return -1;
                            out_slots[nc] = slot; out_origs[nc] = orig; ++nc;
                        }
                    }
                }
            }
        }
    }
    return nc;
}

__device__ ShadowMode query_shadow_beam(
    const RenderParams& rp,
    uint32_t* __restrict__ s_stk,
    const float3 P[4], float3 p_lo, float3 p_hi,
    int skip_orig_id,
    int* out_slots, int& out_cnt)
{
    constexpr float TMIN = 0.0002f;
    float3 d = rp.light;
    float inv_dx = rp.light_inv_d.x, inv_dy = rp.light_inv_d.y, inv_dz = rp.light_inv_d.z;

    float nox_lo = -(d.x >= 0.0f ? p_hi.x : p_lo.x) * inv_dx;
    float nox_hi = -(d.x >= 0.0f ? p_lo.x : p_hi.x) * inv_dx;
    float noy_lo = -(d.y >= 0.0f ? p_hi.y : p_lo.y) * inv_dy;
    float noy_hi = -(d.y >= 0.0f ? p_lo.y : p_hi.y) * inv_dy;
    float noz_lo = -(d.z >= 0.0f ? p_hi.z : p_lo.z) * inv_dz;
    float noz_hi = -(d.z >= 0.0f ? p_lo.z : p_hi.z) * inv_dz;

    uint32_t octinv = rp.light_octinv;

    const int tid = threadIdx.x;
    uint32_t spill[32];
    s_stk[tid] = 0u;
    int sp = 1;

    int out_origs[MAX_SH_CAND];
    int nc = 0;

    while (sp > 0) {
        --sp;
        uint32_t nidx = (sp < CLS_SMEM_STACK_U32) ? s_stk[sp * CLASSIFY_BLOCK + tid] : spill[sp - CLS_SMEM_STACK_U32];
        const BVH8Node* np = rp.b8_nodes + nidx;
        const char* base = reinterpret_cast<const char*>(np);
        uint4 m = __ldg(&np->meta);
        uint32_t child_base = m.x & 0x00FFFFFFu;
        uint32_t imask = m.x >> 24;

        const float4* px_lo = reinterpret_cast<const float4*>(base + rp.light_bx_lo);
        const float4* px_hi = reinterpret_cast<const float4*>(base + rp.light_bx_hi);
        const float4* py_lo = reinterpret_cast<const float4*>(base + rp.light_by_lo);
        const float4* py_hi = reinterpret_cast<const float4*>(base + rp.light_by_hi);
        const float4* pz_lo = reinterpret_cast<const float4*>(base + rp.light_bz_lo);
        const float4* pz_hi = reinterpret_cast<const float4*>(base + rp.light_bz_hi);

        uint32_t hit_slots = 0u;
        for (int half = 0; half < 2; ++half) {
            float4 ax = __ldg(px_lo + half), bx = __ldg(px_hi + half);
            float4 ay = __ldg(py_lo + half), by = __ldg(py_hi + half);
            float4 az = __ldg(pz_lo + half), bz = __ldg(pz_hi + half);
            #pragma unroll
            for (int i = 0; i < 4; ++i) {
                float t0 = fmaxf(fmaxf(fmaf(get4(ax, i), inv_dx, nox_lo), fmaf(get4(ay, i), inv_dy, noy_lo)),
                                 fmaxf(fmaf(get4(az, i), inv_dz, noz_lo), TMIN));
                float t1 = fminf(fmaf(get4(bx, i), inv_dx, nox_hi),
                                 fminf(fmaf(get4(by, i), inv_dy, noy_hi), fmaf(get4(bz, i), inv_dz, noz_hi)));
                if (t0 <= t1) hit_slots |= (1u << (i + (half << 2)));
            }
        }

        uint32_t lh = hit_slots & ~imask;
        while (lh) {
            int s = __ffs(lh) - 1;
            lh &= lh - 1u;
            uint32_t mb = ((s < 4 ? m.z : m.w) >> ((s & 3) * 8)) & 0xFFu;
            uint32_t tmask = (mb >> 5) << (mb & 31u);
            while (tmask) {
                int bit = __ffs(tmask) - 1;
                tmask &= tmask - 1u;
                int slot = (int)(m.y + (uint32_t)bit);
                int orig = __ldg(&rp.b8_tri_ids[slot]);
                if (orig == skip_orig_id) continue;

                const TriGeom& g = rp.b8_tris[slot];
                float t0, u0, v0, den;
                if (eval_tri_plane(g, P[0], d, t0, u0, v0, den)) {
                    float t1, u1, v1, t2, u2, v2, t3, u3, v3, dt;
                    eval_tri_plane(g, P[1], d, t1, u1, v1, dt);
                    eval_tri_plane(g, P[2], d, t2, u2, v2, dt);
                    eval_tri_plane(g, P[3], d, t3, u3, v3, dt);

                    if (fmaxf(fmaxf(t0, t1), fmaxf(t2, t3)) <= 0.0001f) continue;
                    float u_min = fminf(fminf(u0, u1), fminf(u2, u3)), u_max = fmaxf(fmaxf(u0, u1), fmaxf(u2, u3));
                    if (u_max < -1e-5f || u_min > 1.0f + 1e-5f) continue;
                    float v_min = fminf(fminf(v0, v1), fminf(v2, v3)), v_max = fmaxf(fmaxf(v0, v1), fmaxf(v2, v3));
                    if (v_max < -1e-5f || v_min > 1.0f + 1e-5f) continue;
                    float uv_min = fminf(fminf(u0 + v0, u1 + v1), fminf(u2 + v2, u3 + v3));
                    float uv_max = fmaxf(fmaxf(u0 + v0, u1 + v1), fmaxf(u2 + v2, u3 + v3));
                    if (uv_min > 1.0f + 1e-5f) continue;

                    float t_min = fminf(fminf(t0, t1), fminf(t2, t3));
                    if (t_min > 0.0003f && u_min >= 1e-5f && v_min >= 1e-5f && uv_max <= 1.0f - 1e-5f) {
                        out_cnt = 0; return SH_DARK;
                    }
                }
                bool dup = false;
                for (int k = 0; k < nc; ++k) if (out_origs[k] == orig) { dup = true; break; }
                if (!dup) {
                    if (nc >= MAX_SH_CAND) { out_cnt = 0; return SH_FALLBACK; }
                    out_slots[nc] = slot; out_origs[nc] = orig; ++nc;
                }
            }
        }

        uint32_t ih = hit_slots & imask;
        if (ih) {
            uint32_t p = ih;
            if (octinv & 1u) p = ((p & 0x55u) << 1) | ((p & 0xAAu) >> 1);
            if (octinv & 2u) p = ((p & 0x33u) << 2) | ((p & 0xCCu) >> 2);
            if (octinv & 4u) p = ((p & 0x0Fu) << 4) | ((p & 0xF0u) >> 4);
            while (p) {
                int prio = __ffs(p) - 1;
                p &= p - 1u;
                int s = prio ^ (int)octinv;
                uint32_t cidx = child_base + __popc(imask & ((1u << s) - 1u));
                if (sp >= CLS_SMEM_STACK_U32 + 32) { out_cnt = 0; return SH_FALLBACK; }
                if (sp < CLS_SMEM_STACK_U32) s_stk[sp * CLASSIFY_BLOCK + tid] = cidx;
                else spill[sp - CLS_SMEM_STACK_U32] = cidx;
                ++sp;
            }
        }
    }

    out_cnt = nc;
    return (nc == 0) ? SH_LIT : SH_LIST;
}

// Conservative 3D-box shadow beam query (for multi-triangle PLIST pixels!)
__device__ ShadowMode query_shadow_beam_box(
    const RenderParams& rp,
    uint32_t* __restrict__ s_stk,
    float3 p_lo, float3 p_hi,
    int* out_slots, int& out_cnt,
    int skip_orig_id = -1)
{
    constexpr float TMIN = 0.0002f;
    float3 d = rp.light;
    float inv_dx = rp.light_inv_d.x, inv_dy = rp.light_inv_d.y, inv_dz = rp.light_inv_d.z;

    float nox_lo = -(d.x >= 0.0f ? p_hi.x : p_lo.x) * inv_dx;
    float nox_hi = -(d.x >= 0.0f ? p_lo.x : p_hi.x) * inv_dx;
    float noy_lo = -(d.y >= 0.0f ? p_hi.y : p_lo.y) * inv_dy;
    float noy_hi = -(d.y >= 0.0f ? p_lo.y : p_hi.y) * inv_dy;
    float noz_lo = -(d.z >= 0.0f ? p_hi.z : p_lo.z) * inv_dz;
    float noz_hi = -(d.z >= 0.0f ? p_lo.z : p_hi.z) * inv_dz;

    uint32_t octinv = rp.light_octinv;

    const int tid = threadIdx.x;
    uint32_t spill[32];
    s_stk[tid] = 0u;
    int sp = 1;

    int out_origs[MAX_SH_CAND];
    int nc = 0;

    while (sp > 0) {
        --sp;
        uint32_t nidx = (sp < CLS_SMEM_STACK_U32) ? s_stk[sp * CLASSIFY_BLOCK + tid] : spill[sp - CLS_SMEM_STACK_U32];
        const BVH8Node* np = rp.b8_nodes + nidx;
        const char* base = reinterpret_cast<const char*>(np);
        uint4 m = __ldg(&np->meta);
        uint32_t child_base = m.x & 0x00FFFFFFu;
        uint32_t imask = m.x >> 24;

        const float4* px_lo = reinterpret_cast<const float4*>(base + rp.light_bx_lo);
        const float4* px_hi = reinterpret_cast<const float4*>(base + rp.light_bx_hi);
        const float4* py_lo = reinterpret_cast<const float4*>(base + rp.light_by_lo);
        const float4* py_hi = reinterpret_cast<const float4*>(base + rp.light_by_hi);
        const float4* pz_lo = reinterpret_cast<const float4*>(base + rp.light_bz_lo);
        const float4* pz_hi = reinterpret_cast<const float4*>(base + rp.light_bz_hi);

        uint32_t hit_slots = 0u;
        for (int half = 0; half < 2; ++half) {
            float4 ax = __ldg(px_lo + half), bx = __ldg(px_hi + half);
            float4 ay = __ldg(py_lo + half), by = __ldg(py_hi + half);
            float4 az = __ldg(pz_lo + half), bz = __ldg(pz_hi + half);
            #pragma unroll
            for (int i = 0; i < 4; ++i) {
                float t0 = fmaxf(fmaxf(fmaf(get4(ax, i), inv_dx, nox_lo), fmaf(get4(ay, i), inv_dy, noy_lo)),
                                 fmaxf(fmaf(get4(az, i), inv_dz, noz_lo), TMIN));
                float t1 = fminf(fmaf(get4(bx, i), inv_dx, nox_hi),
                                 fminf(fmaf(get4(by, i), inv_dy, noy_hi), fmaf(get4(bz, i), inv_dz, noz_hi)));
                if (t0 <= t1) hit_slots |= (1u << (i + (half << 2)));
            }
        }

        uint32_t lh = hit_slots & ~imask;
        while (lh) {
            int s = __ffs(lh) - 1;
            lh &= lh - 1u;
            uint32_t mb = ((s < 4 ? m.z : m.w) >> ((s & 3) * 8)) & 0xFFu;
            uint32_t tmask = (mb >> 5) << (mb & 31u);
            while (tmask) {
                int bit = __ffs(tmask) - 1;
                tmask &= tmask - 1u;
                int slot = (int)(m.y + (uint32_t)bit);
                int orig = __ldg(&rp.b8_tri_ids[slot]);
                if (orig == skip_orig_id) continue;

                const TriGeom& g = rp.b8_tris[slot];
                float4 f0 = __ldg(&g.f0);
                float4 f1 = __ldg(&g.f1);
                float3 tn = make_float3(f0.w, f1.x, f1.y);
                float den = dot3(d, tn);
                if (fabsf(den) >= 1e-6f) {
                    float inv_den = __fdividef(1.0f, den);
                    float3 kt = make_float3(-tn.x * inv_den, -tn.y * inv_den, -tn.z * inv_den);
                    float ct = (f0.x * tn.x + f0.y * tn.y + f0.z * tn.z) * inv_den;
                    float t_min = ct + (kt.x >= 0 ? p_lo.x : p_hi.x) * kt.x
                                     + (kt.y >= 0 ? p_lo.y : p_hi.y) * kt.y
                                     + (kt.z >= 0 ? p_lo.z : p_hi.z) * kt.z;
                    float t_max = ct + (kt.x >= 0 ? p_hi.x : p_lo.x) * kt.x
                                     + (kt.y >= 0 ? p_hi.y : p_lo.y) * kt.y
                                     + (kt.z >= 0 ? p_hi.z : p_lo.z) * kt.z;
                    if (t_max <= 0.0001f) continue;

                    float4 f2 = __ldg(&g.f2);
                    float3 uv = make_float3(f1.z, f1.w, f2.x);
                    float3 vv = make_float3(f2.y, f2.z, f2.w);
                    float du = dot3(d, uv), dv = dot3(d, vv);
                    float3 ku = make_float3(uv.x + du * kt.x, uv.y + du * kt.y, uv.z + du * kt.z);
                    float3 kv = make_float3(vv.x + dv * kt.x, vv.y + dv * kt.y, vv.z + dv * kt.z);
                    float cu = -(f0.x * uv.x + f0.y * uv.y + f0.z * uv.z) + du * ct;
                    float cv = -(f0.x * vv.x + f0.y * vv.y + f0.z * vv.z) + dv * ct;

                    float u_min = cu + (ku.x >= 0 ? p_lo.x : p_hi.x) * ku.x + (ku.y >= 0 ? p_lo.y : p_hi.y) * ku.y + (ku.z >= 0 ? p_lo.z : p_hi.z) * ku.z;
                    float u_max = cu + (ku.x >= 0 ? p_hi.x : p_lo.x) * ku.x + (ku.y >= 0 ? p_hi.y : p_lo.y) * ku.y + (ku.z >= 0 ? p_hi.z : p_lo.z) * ku.z;
                    if (u_max < -1e-5f || u_min > 1.0f + 1e-5f) continue;

                    float v_min = cv + (kv.x >= 0 ? p_lo.x : p_hi.x) * kv.x + (kv.y >= 0 ? p_lo.y : p_hi.y) * kv.y + (kv.z >= 0 ? p_lo.z : p_hi.z) * kv.z;
                    float v_max = cv + (kv.x >= 0 ? p_hi.x : p_lo.x) * kv.x + (kv.y >= 0 ? p_hi.y : p_lo.y) * kv.y + (kv.z >= 0 ? p_hi.z : p_lo.z) * kv.z;
                    if (v_max < -1e-5f || v_min > 1.0f + 1e-5f) continue;

                    float3 kw = make_float3(ku.x + kv.x, ku.y + kv.y, ku.z + kv.z);
                    float cw = cu + cv;
                    float uv_min = cw + (kw.x >= 0 ? p_lo.x : p_hi.x) * kw.x + (kw.y >= 0 ? p_lo.y : p_hi.y) * kw.y + (kw.z >= 0 ? p_lo.z : p_hi.z) * kw.z;
                    float uv_max = cw + (kw.x >= 0 ? p_hi.x : p_lo.x) * kw.x + (kw.y >= 0 ? p_hi.y : p_lo.y) * kw.y + (kw.z >= 0 ? p_hi.z : p_lo.z) * kw.z;
                    if (uv_min > 1.0f + 1e-5f) continue;

                    if (t_min > 0.0003f && u_min >= 1e-5f && v_min >= 1e-5f && uv_max <= 1.0f - 1e-5f) {
                        out_cnt = 0; return SH_DARK;
                    }
                }

                bool dup = false;
                for (int k = 0; k < nc; ++k) if (out_origs[k] == orig) { dup = true; break; }
                if (!dup) {
                    if (nc >= MAX_SH_CAND) { out_cnt = 0; return SH_FALLBACK; }
                    out_slots[nc] = slot; out_origs[nc] = orig; ++nc;
                }
            }
        }

        uint32_t ih = hit_slots & imask;
        if (ih) {
            uint32_t p = ih;
            if (octinv & 1u) p = ((p & 0x55u) << 1) | ((p & 0xAAu) >> 1);
            if (octinv & 2u) p = ((p & 0x33u) << 2) | ((p & 0xCCu) >> 2);
            if (octinv & 4u) p = ((p & 0x0Fu) << 4) | ((p & 0xF0u) >> 4);
            while (p) {
                int prio = __ffs(p) - 1;
                p &= p - 1u;
                int s = prio ^ (int)octinv;
                uint32_t cidx = child_base + __popc(imask & ((1u << s) - 1u));
                if (sp >= CLS_SMEM_STACK_U32 + 32) { out_cnt = 0; return SH_FALLBACK; }
                if (sp < CLS_SMEM_STACK_U32) s_stk[sp * CLASSIFY_BLOCK + tid] = cidx;
                else spill[sp - CLS_SMEM_STACK_U32] = cidx;
                ++sp;
            }
        }
    }

    out_cnt = nc;
    return (nc == 0) ? SH_LIT : SH_LIST;
}

#ifndef MAX_AO_ROOTS_VAL
#define MAX_AO_ROOTS_VAL 4
#endif
static constexpr int MAX_AO_ROOTS = MAX_AO_ROOTS_VAL;

// Phase 1 Multi-Root BFS Frontier (up to MAX_ROOTS tight BVH8 roots!) + Phase 2 Bounded Exact AO Pyramid Search
template<int MAX_ROOTS = MAX_AO_ROOTS>
__device__ AoMode query_ao_bounded(
    const RenderParams& rp,
    uint32_t* __restrict__ s_stk,
    const float3 P[4], float3 p_lo, float3 p_hi, float3 n,
    int skip_orig_id,
    uint32_t* out_roots, int& out_nroots,
    int* out_slots, int& out_cnt)
{
    float R_pad = rp.ao_radius + 2e-4f;
    float R2 = R_pad * R_pad;
    float d_plane = fminf(fminf(dot3(P[0], n), dot3(P[1], n)), fminf(dot3(P[2], n), dot3(P[3], n))) - 2e-4f;

    float3 tx;
    if (fabsf(n.z) < 0.8f) {
        float inv = rsqrtf(n.x * n.x + n.y * n.y);
        tx = make_float3(-n.y * inv, n.x * inv, 0.0f);
    } else {
        float inv = rsqrtf(n.x * n.x + n.z * n.z);
        tx = make_float3(n.z * inv, 0.0f, -n.x * inv);
    }
    float3 ty = cross3(n, tx);

    float3 PN[4];
    PN[0] = make_float3(4.0f * n.x - tx.x, 4.0f * n.y - tx.y, 4.0f * n.z - tx.z);
    PN[1] = make_float3(4.0f * n.x + tx.x, 4.0f * n.y + tx.y, 4.0f * n.z + tx.z);
    PN[2] = make_float3(4.0f * n.x - ty.x, 4.0f * n.y - ty.y, 4.0f * n.z - ty.z);
    PN[3] = make_float3(4.0f * n.x + ty.x, 4.0f * n.y + ty.y, 4.0f * n.z + ty.z);
    float min_pn[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) {
        min_pn[k] = fminf(fminf(dot3(P[0], PN[k]), dot3(P[1], PN[k])),
                          fminf(dot3(P[2], PN[k]), dot3(P[3], PN[k]))) - 1e-3f;
    }

    auto box_hits_ao = [&](float3 blo, float3 bhi) -> bool {
        float dx = fmaxf(0.0f, fmaxf(blo.x - p_hi.x, p_lo.x - bhi.x));
        float dy = fmaxf(0.0f, fmaxf(blo.y - p_hi.y, p_lo.y - bhi.y));
        float dz = fmaxf(0.0f, fmaxf(blo.z - p_hi.z, p_lo.z - bhi.z));
        if (dx * dx + dy * dy + dz * dz > R2) return false;
        float max_dn = (n.x >= 0.0f ? bhi.x : blo.x) * n.x
                     + (n.y >= 0.0f ? bhi.y : blo.y) * n.y
                     + (n.z >= 0.0f ? bhi.z : blo.z) * n.z;
        if (max_dn < d_plane) return false;
        #pragma unroll
        for (int k = 0; k < 4; ++k) {
            float mp = (PN[k].x >= 0.0f ? bhi.x : blo.x) * PN[k].x
                     + (PN[k].y >= 0.0f ? bhi.y : blo.y) * PN[k].y
                     + (PN[k].z >= 0.0f ? bhi.z : blo.z) * PN[k].z;
            if (mp < min_pn[k]) return false;
        }
        return true;
    };

    auto tri_hits_ao = [&](int orig) -> bool {
        const Triangle& tr = rp.raw_tris[orig];
        float3 tv0 = make_float3(tr.v0[0], tr.v0[1], tr.v0[2]);
        float3 tv1 = make_float3(tr.v1[0], tr.v1[1], tr.v1[2]);
        float3 tv2 = make_float3(tr.v2[0], tr.v2[1], tr.v2[2]);
        float3 tlo = make_float3(fminf(tv0.x, fminf(tv1.x, tv2.x)), fminf(tv0.y, fminf(tv1.y, tv2.y)), fminf(tv0.z, fminf(tv1.z, tv2.z)));
        float3 thi = make_float3(fmaxf(tv0.x, fmaxf(tv1.x, tv2.x)), fmaxf(tv0.y, fmaxf(tv1.y, tv2.y)), fmaxf(tv0.z, fmaxf(tv1.z, tv2.z)));
        float dx = fmaxf(0.0f, fmaxf(tlo.x - p_hi.x, p_lo.x - thi.x));
        float dy = fmaxf(0.0f, fmaxf(tlo.y - p_hi.y, p_lo.y - thi.y));
        float dz = fmaxf(0.0f, fmaxf(tlo.z - p_hi.z, p_lo.z - thi.z));
        if (dx * dx + dy * dy + dz * dz > R2) return false;
        if (fmaxf(dot3(tv0, n), fmaxf(dot3(tv1, n), dot3(tv2, n))) < d_plane) return false;
        #pragma unroll
        for (int k = 0; k < 4; ++k) {
            if (fmaxf(dot3(tv0, PN[k]), fmaxf(dot3(tv1, PN[k]), dot3(tv2, PN[k]))) < min_pn[k]) return false;
        }
        return true;
    };

    const int tid = threadIdx.x;
    out_cnt = 0;
    uint32_t front[MAX_ROOTS];
    front[0] = 0u;
    int n_front = 1;
    uint32_t locked = 0u;

    for (int step = 0; step < 24; ++step) {
        if (locked == ((1u << n_front) - 1u)) break;
        int fi = __ffs(~locked) - 1;
        if (fi >= n_front) break;
        uint32_t cur = front[fi];

        const BVH8Node* np = rp.b8_nodes + cur;
        uint4 m = __ldg(&np->meta);
        uint32_t child_base = m.x & 0x00FFFFFFu;
        uint32_t imask = m.x >> 24;

        uint32_t hit_imask = 0u;
        uint32_t hit_leaf_tmask = 0u;

        for (int half = 0; half < 2; ++half) {
            float4 lx = __ldg(half ? &np->lox1 : &np->lox0);
            float4 hx = __ldg(half ? &np->hix1 : &np->hix0);
            float4 ly = __ldg(half ? &np->loy1 : &np->loy0);
            float4 hy = __ldg(half ? &np->hiy1 : &np->hiy0);
            float4 lz = __ldg(half ? &np->loz1 : &np->loz0);
            float4 hz = __ldg(half ? &np->hiz1 : &np->hiz0);
            uint32_t mword = half ? m.w : m.z;

            for (int i = 0; i < 4; ++i) {
                int s = (half << 2) + i;
                bool is_int = ((imask >> s) & 1u) != 0;
                uint32_t mb = (mword >> (i * 8)) & 0xFFu;
                if (!is_int && mb == 0u) continue;
                float3 blo = make_float3(get4(lx, i), get4(ly, i), get4(lz, i));
                float3 bhi = make_float3(get4(hx, i), get4(hy, i), get4(hz, i));
                if (!box_hits_ao(blo, bhi)) continue;
                if (is_int) hit_imask |= (1u << s);
                else hit_leaf_tmask |= (mb >> 5) << (mb & 31u);
            }
        }

        bool has_leaf = false;
        if (hit_leaf_tmask != 0u) {
            uint32_t tm = hit_leaf_tmask;
            while (tm) {
                int bit = __ffs(tm) - 1; tm &= tm - 1u;
                int slot = (int)(m.y + (uint32_t)bit);
                int orig = __ldg(&rp.b8_tri_ids[slot]);
                if (orig != skip_orig_id && tri_hits_ao(orig)) { has_leaf = true; break; }
            }
        }

        int hit_int_cnt = __popc(hit_imask);
        if (!has_leaf && hit_int_cnt == 0) {
            for (int k = fi; k < n_front - 1; ++k) front[k] = front[k + 1];
            locked = (locked & ((1u << fi) - 1u)) | ((locked >> (fi + 1)) << fi);
            --n_front;
            if (n_front == 0) { out_nroots = 0; return AO_OPEN; }
        } else if (!has_leaf && (n_front - 1 + hit_int_cnt <= MAX_ROOTS)) {
            for (int k = fi; k < n_front - 1; ++k) front[k] = front[k + 1];
            locked = (locked & ((1u << fi) - 1u)) | ((locked >> (fi + 1)) << fi);
            --n_front;
            while (hit_imask) {
                int s = __ffs(hit_imask) - 1; hit_imask &= hit_imask - 1u;
                front[n_front++] = child_base + __popc(imask & ((1u << s) - 1u));
            }
        } else {
            locked |= (1u << fi);
        }
    }

    if (n_front == 0) { out_nroots = 0; return AO_OPEN; }
    out_nroots = n_front;
    for (int k = 0; k < n_front; ++k) {
        out_roots[k] = front[k];
        s_stk[k * CLASSIFY_BLOCK + tid] = front[k];
    }

    uint32_t spill[16];
    int sp = n_front;
    int out_origs[MAX_AO_CAND];
    int nc = 0;
    int visited = 0;
    while (sp > 0) {
#ifndef AO_VISITED_MAX
#define AO_VISITED_MAX 20
#endif
        if (++visited > AO_VISITED_MAX) return AO_FALLBACK;
        --sp;
        uint32_t nidx = (sp < CLS_SMEM_STACK_U32) ? s_stk[sp * CLASSIFY_BLOCK + tid] : spill[sp - CLS_SMEM_STACK_U32];
        const BVH8Node* np = rp.b8_nodes + nidx;
        uint4 m = __ldg(&np->meta);
        uint32_t child_base = m.x & 0x00FFFFFFu;
        uint32_t imask = m.x >> 24;
        int int_off = 0;
        for (int half = 0; half < 2; ++half) {
            float4 lx = __ldg(half ? &np->lox1 : &np->lox0);
            float4 hx = __ldg(half ? &np->hix1 : &np->hix0);
            float4 ly = __ldg(half ? &np->loy1 : &np->loy0);
            float4 hy = __ldg(half ? &np->hiy1 : &np->hiy0);
            float4 lz = __ldg(half ? &np->loz1 : &np->loz0);
            float4 hz = __ldg(half ? &np->hiz1 : &np->hiz0);
            uint32_t mword = half ? m.w : m.z;
            for (int i = 0; i < 4; ++i) {
                int s = (half << 2) + i;
                bool is_int = ((imask >> s) & 1u) != 0;
                int my_int_off = int_off;
                if (is_int) ++int_off;
                uint32_t mb = (mword >> (i * 8)) & 0xFFu;
                if (!is_int && mb == 0u) continue;
                float3 blo = make_float3(get4(lx, i), get4(ly, i), get4(lz, i));
                float3 bhi = make_float3(get4(hx, i), get4(hy, i), get4(hz, i));
                if (!box_hits_ao(blo, bhi)) continue;
                if (is_int) {
                    if (sp >= CLS_SMEM_STACK_U32 + 16) return AO_FALLBACK;
                    uint32_t cidx = child_base + (uint32_t)my_int_off;
                    if (sp < CLS_SMEM_STACK_U32) s_stk[sp * CLASSIFY_BLOCK + tid] = cidx;
                    else spill[sp - CLS_SMEM_STACK_U32] = cidx;
                    ++sp;
                } else {
                    uint32_t tm = (mb >> 5) << (mb & 31u);
                    while (tm) {
                        int bit = __ffs(tm) - 1; tm &= tm - 1u;
                        int slot = (int)(m.y + (uint32_t)bit);
                        int orig = __ldg(&rp.b8_tri_ids[slot]);
                        if (orig == skip_orig_id || !tri_hits_ao(orig)) continue;
                        bool dup = false;
                        for (int k = 0; k < nc; ++k) if (out_origs[k] == orig) { dup = true; break; }
                        if (!dup) {
                            if (nc >= MAX_AO_CAND) return AO_FALLBACK;
                            out_slots[nc] = slot; out_origs[nc] = orig; ++nc;
                        }
                    }
                }
            }
        }
    }
    out_cnt = nc;
    return (nc == 0) ? AO_OPEN : AO_LIST;
}

// Sphere-only Multi-Root AO Frontier (valid for ANY normal inside [p_lo, p_hi], used for PLIST!)
__device__ AoMode query_ao_sphere_root(
    const RenderParams& rp,
    float3 p_lo, float3 p_hi,
    uint32_t* out_roots, int& out_nroots,
    int* out_slots, int& out_cnt)
{
    float R_pad = rp.ao_radius + 2e-4f;
    float R2 = R_pad * R_pad;
    out_cnt = 0;
    uint32_t front[MAX_AO_ROOTS];
    front[0] = 0u;
    int n_front = 1;
    uint32_t locked = 0u;

    for (int step = 0; step < 20; ++step) {
        if (locked == ((1u << n_front) - 1u)) break;
        int fi = __ffs(~locked) - 1;
        if (fi >= n_front) break;
        uint32_t cur = front[fi];

        const BVH8Node* np = rp.b8_nodes + cur;
        uint4 m = __ldg(&np->meta);
        uint32_t child_base = m.x & 0x00FFFFFFu;
        uint32_t imask = m.x >> 24;

        uint32_t hit_imask = 0u;
        uint32_t hit_leaf_tmask = 0u;
        for (int half = 0; half < 2; ++half) {
            float4 lx = __ldg(half ? &np->lox1 : &np->lox0);
            float4 hx = __ldg(half ? &np->hix1 : &np->hix0);
            float4 ly = __ldg(half ? &np->loy1 : &np->loy0);
            float4 hy = __ldg(half ? &np->hiy1 : &np->hiy0);
            float4 lz = __ldg(half ? &np->loz1 : &np->loz0);
            float4 hz = __ldg(half ? &np->hiz1 : &np->hiz0);
            uint32_t mword = half ? m.w : m.z;
            for (int i = 0; i < 4; ++i) {
                int s = (half << 2) + i;
                bool is_int = ((imask >> s) & 1u) != 0;
                uint32_t mb = (mword >> (i * 8)) & 0xFFu;
                if (!is_int && mb == 0u) continue;
                float3 blo = make_float3(get4(lx, i), get4(ly, i), get4(lz, i));
                float3 bhi = make_float3(get4(hx, i), get4(hy, i), get4(hz, i));
                float dx = fmaxf(0.0f, fmaxf(blo.x - p_hi.x, p_lo.x - bhi.x));
                float dy = fmaxf(0.0f, fmaxf(blo.y - p_hi.y, p_lo.y - bhi.y));
                float dz = fmaxf(0.0f, fmaxf(blo.z - p_hi.z, p_lo.z - bhi.z));
                if (dx * dx + dy * dy + dz * dz > R2) continue;
                if (is_int) hit_imask |= (1u << s);
                else hit_leaf_tmask |= (mb >> 5) << (mb & 31u);
            }
        }
        int hit_int_cnt = __popc(hit_imask);
        if (hit_int_cnt == 0 && hit_leaf_tmask == 0u) {
            for (int k = fi; k < n_front - 1; ++k) front[k] = front[k + 1];
            locked = (locked & ((1u << fi) - 1u)) | ((locked >> (fi + 1)) << fi);
            --n_front;
            if (n_front == 0) { out_nroots = 0; return AO_OPEN; }
        } else if (hit_leaf_tmask == 0u && (n_front - 1 + hit_int_cnt <= MAX_AO_ROOTS)) {
            for (int k = fi; k < n_front - 1; ++k) front[k] = front[k + 1];
            locked = (locked & ((1u << fi) - 1u)) | ((locked >> (fi + 1)) << fi);
            --n_front;
            while (hit_imask) {
                int s = __ffs(hit_imask) - 1; hit_imask &= hit_imask - 1u;
                front[n_front++] = child_base + __popc(imask & ((1u << s) - 1u));
            }
        } else if (n_front == 1 && hit_int_cnt == 0 && hit_leaf_tmask != 0u) {
            int out_origs[MAX_AO_CAND], nc = 0;
            uint32_t tm = hit_leaf_tmask;
            while (tm) {
                int bit = __ffs(tm) - 1; tm &= tm - 1u;
                int slot = (int)(m.y + (uint32_t)bit);
                int orig = __ldg(&rp.b8_tri_ids[slot]);
                bool dup = false;
                for (int k = 0; k < nc; ++k) if (out_origs[k] == orig) { dup = true; break; }
                if (!dup) {
                    if (nc >= MAX_AO_CAND) { out_roots[0] = cur; out_nroots = 1; return AO_FALLBACK; }
                    out_slots[nc] = slot; out_origs[nc] = orig; ++nc;
                }
            }
            out_cnt = nc;
            return (nc == 0) ? AO_OPEN : AO_LIST;
        } else {
            locked |= (1u << fi);
        }
    }
    if (n_front == 0) { out_nroots = 0; return AO_OPEN; }
    out_nroots = n_front;
    for (int k = 0; k < n_front; ++k) out_roots[k] = front[k];
    return AO_FALLBACK;
}

// Conservative 4-Plane Hemisphere Multi-Root AO Pyramid Search for Near-Planar PLIST Box
template<int MAX_ROOTS = MAX_AO_ROOTS>
__device__ AoMode query_ao_bounded_box(
    const RenderParams& rp,
    uint32_t* __restrict__ s_stk,
    float3 p_lo, float3 p_hi, float3 n,
    uint32_t* out_roots, int& out_nroots,
    int* out_slots, int& out_cnt)
{
    float R_pad = rp.ao_radius + 2e-4f;
    float R2 = R_pad * R_pad;
    float d_plane = (n.x >= 0.0f ? p_lo.x : p_hi.x) * n.x
                  + (n.y >= 0.0f ? p_lo.y : p_hi.y) * n.y
                  + (n.z >= 0.0f ? p_lo.z : p_hi.z) * n.z - 2e-4f;

    float3 tx;
    if (fabsf(n.z) < 0.8f) {
        float inv = rsqrtf(n.x * n.x + n.y * n.y);
        tx = make_float3(-n.y * inv, n.x * inv, 0.0f);
    } else {
        float inv = rsqrtf(n.x * n.x + n.z * n.z);
        tx = make_float3(n.z * inv, 0.0f, -n.x * inv);
    }
    float3 ty = cross3(n, tx);

    float3 PN[4];
    PN[0] = make_float3(8.0f * n.x - tx.x, 8.0f * n.y - tx.y, 8.0f * n.z - tx.z);
    PN[1] = make_float3(8.0f * n.x + tx.x, 8.0f * n.y + tx.y, 8.0f * n.z + tx.z);
    PN[2] = make_float3(8.0f * n.x - ty.x, 8.0f * n.y - ty.y, 8.0f * n.z - ty.z);
    PN[3] = make_float3(8.0f * n.x + ty.x, 8.0f * n.y + ty.y, 8.0f * n.z + ty.z);
    float min_pn[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) {
        min_pn[k] = (PN[k].x >= 0.0f ? p_lo.x : p_hi.x) * PN[k].x
                  + (PN[k].y >= 0.0f ? p_lo.y : p_hi.y) * PN[k].y
                  + (PN[k].z >= 0.0f ? p_lo.z : p_hi.z) * PN[k].z - 1e-3f;
    }

    auto box_hits_ao = [&](float3 blo, float3 bhi) -> bool {
        float dx = fmaxf(0.0f, fmaxf(blo.x - p_hi.x, p_lo.x - bhi.x));
        float dy = fmaxf(0.0f, fmaxf(blo.y - p_hi.y, p_lo.y - bhi.y));
        float dz = fmaxf(0.0f, fmaxf(blo.z - p_hi.z, p_lo.z - bhi.z));
        if (dx * dx + dy * dy + dz * dz > R2) return false;
        float max_dn = (n.x >= 0.0f ? bhi.x : blo.x) * n.x
                     + (n.y >= 0.0f ? bhi.y : blo.y) * n.y
                     + (n.z >= 0.0f ? bhi.z : blo.z) * n.z;
        if (max_dn < d_plane) return false;
        #pragma unroll
        for (int k = 0; k < 4; ++k) {
            float mp = (PN[k].x >= 0.0f ? bhi.x : blo.x) * PN[k].x
                     + (PN[k].y >= 0.0f ? bhi.y : blo.y) * PN[k].y
                     + (PN[k].z >= 0.0f ? bhi.z : blo.z) * PN[k].z;
            if (mp < min_pn[k]) return false;
        }
        return true;
    };

    auto tri_hits_ao = [&](int orig) -> bool {
        const Triangle& tr = rp.raw_tris[orig];
        float3 tv0 = make_float3(tr.v0[0], tr.v0[1], tr.v0[2]);
        float3 tv1 = make_float3(tr.v1[0], tr.v1[1], tr.v1[2]);
        float3 tv2 = make_float3(tr.v2[0], tr.v2[1], tr.v2[2]);
        float3 tlo = make_float3(fminf(tv0.x, fminf(tv1.x, tv2.x)), fminf(tv0.y, fminf(tv1.y, tv2.y)), fminf(tv0.z, fminf(tv1.z, tv2.z)));
        float3 thi = make_float3(fmaxf(tv0.x, fmaxf(tv1.x, tv2.x)), fmaxf(tv0.y, fmaxf(tv1.y, tv2.y)), fmaxf(tv0.z, fmaxf(tv1.z, tv2.z)));
        float dx = fmaxf(0.0f, fmaxf(tlo.x - p_hi.x, p_lo.x - thi.x));
        float dy = fmaxf(0.0f, fmaxf(tlo.y - p_hi.y, p_lo.y - thi.y));
        float dz = fmaxf(0.0f, fmaxf(tlo.z - p_hi.z, p_lo.z - thi.z));
        if (dx * dx + dy * dy + dz * dz > R2) return false;
        if (fmaxf(dot3(tv0, n), fmaxf(dot3(tv1, n), dot3(tv2, n))) < d_plane) return false;
        #pragma unroll
        for (int k = 0; k < 4; ++k) {
            if (fmaxf(dot3(tv0, PN[k]), fmaxf(dot3(tv1, PN[k]), dot3(tv2, PN[k]))) < min_pn[k]) return false;
        }
        return true;
    };

    const int tid = threadIdx.x;
    out_cnt = 0;
    uint32_t front[MAX_ROOTS];
    front[0] = 0u;
    int n_front = 1;
    uint32_t locked = 0u;

    for (int step = 0; step < 24; ++step) {
        if (locked == ((1u << n_front) - 1u)) break;
        int fi = __ffs(~locked) - 1;
        if (fi >= n_front) break;
        uint32_t cur = front[fi];

        const BVH8Node* np = rp.b8_nodes + cur;
        uint4 m = __ldg(&np->meta);
        uint32_t child_base = m.x & 0x00FFFFFFu;
        uint32_t imask = m.x >> 24;

        uint32_t hit_imask = 0u;
        uint32_t hit_leaf_tmask = 0u;

        for (int half = 0; half < 2; ++half) {
            float4 lx = __ldg(half ? &np->lox1 : &np->lox0);
            float4 hx = __ldg(half ? &np->hix1 : &np->hix0);
            float4 ly = __ldg(half ? &np->loy1 : &np->loy0);
            float4 hy = __ldg(half ? &np->hiy1 : &np->hiy0);
            float4 lz = __ldg(half ? &np->loz1 : &np->loz0);
            float4 hz = __ldg(half ? &np->hiz1 : &np->hiz0);
            uint32_t mword = half ? m.w : m.z;
            for (int i = 0; i < 4; ++i) {
                int s = (half << 2) + i;
                bool is_int = ((imask >> s) & 1u) != 0;
                uint32_t mb = (mword >> (i * 8)) & 0xFFu;
                if (!is_int && mb == 0u) continue;
                float3 blo = make_float3(get4(lx, i), get4(ly, i), get4(lz, i));
                float3 bhi = make_float3(get4(hx, i), get4(hy, i), get4(hz, i));
                if (!box_hits_ao(blo, bhi)) continue;
                if (is_int) hit_imask |= (1u << s);
                else hit_leaf_tmask |= (mb >> 5) << (mb & 31u);
            }
        }

        bool has_leaf = false;
        if (hit_leaf_tmask != 0u) {
            uint32_t tm = hit_leaf_tmask;
            while (tm) {
                int bit = __ffs(tm) - 1; tm &= tm - 1u;
                int slot = (int)(m.y + (uint32_t)bit);
                int orig = __ldg(&rp.b8_tri_ids[slot]);
                if (tri_hits_ao(orig)) { has_leaf = true; break; }
            }
        }

        int hit_int_cnt = __popc(hit_imask);
        if (!has_leaf && hit_int_cnt == 0) {
            for (int k = fi; k < n_front - 1; ++k) front[k] = front[k + 1];
            locked = (locked & ((1u << fi) - 1u)) | ((locked >> (fi + 1)) << fi);
            --n_front;
            if (n_front == 0) { out_nroots = 0; return AO_OPEN; }
        } else if (!has_leaf && (n_front - 1 + hit_int_cnt <= MAX_ROOTS)) {
            for (int k = fi; k < n_front - 1; ++k) front[k] = front[k + 1];
            locked = (locked & ((1u << fi) - 1u)) | ((locked >> (fi + 1)) << fi);
            --n_front;
            while (hit_imask) {
                int s = __ffs(hit_imask) - 1; hit_imask &= hit_imask - 1u;
                front[n_front++] = child_base + __popc(imask & ((1u << s) - 1u));
            }
        } else {
            locked |= (1u << fi);
        }
    }

    if (n_front == 0) { out_nroots = 0; return AO_OPEN; }
    out_nroots = n_front;
    for (int k = 0; k < n_front; ++k) {
        out_roots[k] = front[k];
        s_stk[k * CLASSIFY_BLOCK + tid] = front[k];
    }

    uint32_t spill[16];
    int sp = n_front;
    int out_origs[MAX_AO_CAND];
    int nc = 0;
    int visited = 0;
    while (sp > 0) {
#ifndef AO_VISITED_MAX
#define AO_VISITED_MAX 20
#endif
        if (++visited > AO_VISITED_MAX) return AO_FALLBACK;
        --sp;
        uint32_t nidx = (sp < CLS_SMEM_STACK_U32) ? s_stk[sp * CLASSIFY_BLOCK + tid] : spill[sp - CLS_SMEM_STACK_U32];
        const BVH8Node* np = rp.b8_nodes + nidx;
        uint4 m = __ldg(&np->meta);
        uint32_t child_base = m.x & 0x00FFFFFFu;
        uint32_t imask = m.x >> 24;
        int int_off = 0;
        for (int half = 0; half < 2; ++half) {
            float4 lx = __ldg(half ? &np->lox1 : &np->lox0);
            float4 hx = __ldg(half ? &np->hix1 : &np->hix0);
            float4 ly = __ldg(half ? &np->loy1 : &np->loy0);
            float4 hy = __ldg(half ? &np->hiy1 : &np->hiy0);
            float4 lz = __ldg(half ? &np->loz1 : &np->loz0);
            float4 hz = __ldg(half ? &np->hiz1 : &np->hiz0);
            uint32_t mword = half ? m.w : m.z;
            for (int i = 0; i < 4; ++i) {
                int s = (half << 2) + i;
                bool is_int = ((imask >> s) & 1u) != 0;
                int my_int_off = int_off;
                if (is_int) ++int_off;
                uint32_t mb = (mword >> (i * 8)) & 0xFFu;
                if (!is_int && mb == 0u) continue;
                float3 blo = make_float3(get4(lx, i), get4(ly, i), get4(lz, i));
                float3 bhi = make_float3(get4(hx, i), get4(hy, i), get4(hz, i));
                if (!box_hits_ao(blo, bhi)) continue;
                if (is_int) {
                    if (sp >= CLS_SMEM_STACK_U32 + 16) return AO_FALLBACK;
                    uint32_t cidx = child_base + (uint32_t)my_int_off;
                    if (sp < CLS_SMEM_STACK_U32) s_stk[sp * CLASSIFY_BLOCK + tid] = cidx;
                    else spill[sp - CLS_SMEM_STACK_U32] = cidx;
                    ++sp;
                } else {
                    uint32_t tm = (mb >> 5) << (mb & 31u);
                    while (tm) {
                        int bit = __ffs(tm) - 1; tm &= tm - 1u;
                        int slot = (int)(m.y + (uint32_t)bit);
                        int orig = __ldg(&rp.b8_tri_ids[slot]);
                        if (!tri_hits_ao(orig)) continue;
                        bool dup = false;
                        for (int k = 0; k < nc; ++k) if (out_origs[k] == orig) { dup = true; break; }
                        if (!dup) {
                            if (nc >= MAX_AO_CAND) return AO_FALLBACK;
                            out_slots[nc] = slot; out_origs[nc] = orig; ++nc;
                        }
                    }
                }
            }
        }
    }
    out_cnt = nc;
    return (nc == 0) ? AO_OPEN : AO_LIST;
}

// Exact projective polygon clipping against a triangle for 2-tri / 3-tri pixel cover!
// Returns: 2 = COVER_FULL (tri covers entire polygon P), 1 = COVER_PARTIAL (P replaced with uncovered Q), 0 = COVER_FAIL
__device__ int clip_poly_against_tri(
    const TriGeom& __restrict__ g,
    float3 eye, float3 r_base, float3 r_dx, float3 r_dy,
    float t_min_bound,
    float* __restrict__ px, float* __restrict__ py, int& np,
    float& max_t_cover, float& miss_x, float& miss_y)
{
    float4 f0 = __ldg(&g.f0);
    float4 f1 = __ldg(&g.f1);
    float4 f2 = __ldg(&g.f2);
    float3 n = make_float3(f0.w, f1.x, f1.y);
    float sx = eye.x - f0.x, sy = eye.y - f0.y, sz = eye.z - f0.z;
    float num = -(sx * n.x + sy * n.y + sz * n.z);

    float den_u[6], t_dist[6], m0[6], m1[6], m2[6];
    int fail_mask = 0;
    int sign0 = 0;

    for (int i = 0; i < np; ++i) {
        float3 Ru = make_float3(
            r_base.x + px[i] * r_dx.x + py[i] * r_dy.x,
            r_base.y + px[i] * r_dx.y + py[i] * r_dy.y,
            r_base.z + px[i] * r_dx.z + py[i] * r_dy.z);
        float inv_len = rsqrtf(dot3(Ru, Ru));
        float du = dot3(Ru, n);
        if (fabsf(du * inv_len) < 1e-6f) return 0;
        int sgn = (du > 0.0f) ? 1 : -1;
        if (i == 0) sign0 = sgn;
        else if (sgn != sign0) return 0;

        float tu = __fdividef(num, du);
        float td = __fdividef(tu, inv_len);
        if (!(td > t_min_bound && td < 1e5f)) return 0;

        float hx = fmaf(tu, Ru.x, sx), hy = fmaf(tu, Ru.y, sy), hz = fmaf(tu, Ru.z, sz);
        float u = fmaf(hx, f1.z, fmaf(hy, f1.w, hz * f2.x));
        float v = fmaf(hx, f2.y, fmaf(hy, f2.z, hz * f2.w));

        den_u[i] = du;
        t_dist[i] = td;
        m0[i] = u - 1e-5f;
        m1[i] = v - 1e-5f;
        m2[i] = (1.0f - 1e-5f) - (u + v);
        if (m0[i] < 0.0f) fail_mask |= 1;
        if (m1[i] < 0.0f) fail_mask |= 2;
        if (m2[i] < 0.0f) fail_mask |= 4;
    }

    if (fail_mask == 0) {
        for (int i = 0; i < np; ++i) max_t_cover = fmaxf(max_t_cover, t_dist[i]);
        return 2; // COVER_FULL!
    }
    if (__popc((unsigned)fail_mask) > 1) return 0; // fails multiple edges

    const float* m = (fail_mask == 1) ? m0 : ((fail_mask == 2) ? m1 : m2);
    float qx[6], qy[6];
    int nq = 0;
    float worst_m = 1.0f;
    bool any_pos = false;

    for (int i = 0; i < np; ++i) {
        int j = (i + 1 == np) ? 0 : (i + 1);
        bool in_i = (m[i] <= 0.0f);
        bool in_j = (m[j] <= 0.0f);
        if (!in_i) {
            any_pos = true;
            max_t_cover = fmaxf(max_t_cover, t_dist[i]);
        } else {
            if (nq >= 6) return 0;
            qx[nq] = px[i]; qy[nq] = py[i]; ++nq;
            if (m[i] < worst_m) { worst_m = m[i]; miss_x = px[i]; miss_y = py[i]; }
        }
        if (in_i != in_j) {
            float fi = m[i] * den_u[i];
            float fj = m[j] * den_u[j];
            float s = fminf(fmaxf(__fdividef(fi, fi - fj), 0.0f), 1.0f);
            float cx = px[i] + s * (px[j] - px[i]);
            float cy = py[i] + s * (py[j] - py[i]);
            if (nq >= 6) return 0;
            qx[nq] = cx; qy[nq] = cy; ++nq;
            // Conservative distance on triangle at crossing vertex
            float3 Rc = make_float3(
                r_base.x + cx * r_dx.x + cy * r_dy.x,
                r_base.y + cx * r_dx.y + cy * r_dy.y,
                r_base.z + cx * r_dx.z + cy * r_dy.z);
            float inv_lc = rsqrtf(dot3(Rc, Rc));
            float duc = dot3(Rc, n);
            float tc = __fdividef(__fdividef(num, duc), inv_lc);
            max_t_cover = fmaxf(max_t_cover, tc);
        }
    }

    if (!any_pos || nq < 3 || nq > 6) return 0;
    for (int i = 0; i < nq; ++i) { px[i] = qx[i]; py[i] = qy[i]; }
    np = nq;
    return 1; // COVER_PARTIAL
}

// ---------- Multi-Pass Coherent Pixel Classifiers ----------

// Pass 1A: Ultra-lean Primary Classify (1 closest ray + sky/1-tri cover; non-covered hits -> q_edge_raw)
__global__ __launch_bounds__(CLASSIFY_BLOCK, 4)
void k_cls_primary(
    RenderParams rp, int tile_w, int total_tiled_pixels, int pool_cap,
    PixelInfo* __restrict__ pix_info,
    int* __restrict__ cand_pool,
    int* __restrict__ q_single_raw,
    int* __restrict__ q_edge_raw,
    int* __restrict__ q_plist,
    int* __restrict__ q_fallback,
    int* __restrict__ pix_counters,
    float* __restrict__ out_rgb)
{
    __shared__ uint2 s_stack[CLS_SMEM_STACK_U2 * CLASSIFY_BLOCK];

    int tiled_pix = blockIdx.x * blockDim.x + threadIdx.x;
    if (tiled_pix >= total_tiled_pixels) return;

    int tile_idx = tiled_pix >> 5;
    int in_tile = tiled_pix & 31;
    int ty_tile = tile_idx / tile_w;
    int tx_tile = tile_idx - ty_tile * tile_w;
    int px = (tx_tile << 3) + (in_tile & 7);
    int py = (ty_tile << 2) + (in_tile >> 3);
    if (px >= rp.width || py >= rp.height) return;

    int pixel = py * rp.width + px;

    float inv_w = 1.0f / float(rp.width);
    float inv_h = 1.0f / float(rp.height);
    float x0 = float(px) * inv_w * 2.0f - 1.0f;
    float x1 = float(px + 1) * inv_w * 2.0f - 1.0f;
    float y0 = 1.0f - float(py) * inv_h * 2.0f;
    float y1 = 1.0f - float(py + 1) * inv_h * 2.0f;
    float xc = 0.5f * (x0 + x1);
    float yc = 0.5f * (y0 + y1);

    auto make_dir = [&](float x, float y) -> float3 {
        return make_float3(rp.w.x + rp.u.x * x + rp.v.x * y,
                           rp.w.y + rp.u.y * x + rp.v.y * y,
                           rp.w.z + rp.u.z * x + rp.v.z * y);
    };
    float3 D[4];
    D[0] = normalize3(make_dir(x0, y0));
    D[1] = normalize3(make_dir(x1, y0));
    D[2] = normalize3(make_dir(x0, y1));
    D[3] = normalize3(make_dir(x1, y1));
    float3 d_cen = normalize3(make_dir(xc, yc));

    float3 N[4]; float min_dot[4]; float min_cos;
    if (!build_frustum_planes(D, d_cen, N, min_dot, min_cos)) {
        int dst = warpAtomicAdd(&pix_counters[5], 1);
        q_fallback[dst] = pixel;
        return;
    }

    const float t_min0[4] = {0.0002f, 0.0002f, 0.0002f, 0.0002f};
    float inv_min_cos = __fdividef(1.0f, min_cos);

    float hit_t = 1e20f;
    int hit_slot = traverse_bvh8_closest<CLASSIFY_BLOCK, CLS_SMEM_STACK_U2>(rp.b8_nodes, rp.b8_tris, s_stack, rp.eye, d_cen, hit_t);

    bool all_cover = false;
    int orig_id = -1;
    float t[4] = {1e6f, 1e6f, 1e6f, 1e6f};

    if (hit_slot >= 0) {
        const TriGeom& g = rp.b8_tris[hit_slot];
        float u[4], v[4], den[4];
        all_cover = true;
        #pragma unroll
        for (int k = 0; k < 4; ++k) {
            if (!eval_tri_plane(g, rp.eye, D[k], t[k], u[k], v[k], den[k])) all_cover = false;
        }
        if (all_cover) {
            bool same_sign = (den[0] > 0.0f && den[1] > 0.0f && den[2] > 0.0f && den[3] > 0.0f) ||
                             (den[0] < 0.0f && den[1] < 0.0f && den[2] < 0.0f && den[3] < 0.0f);
            all_cover = same_sign;
            #pragma unroll
            for (int k = 0; k < 4; ++k) {
                if (!(t[k] > 0.0003f && t[k] < 1e5f && u[k] >= 1e-5f && v[k] >= 1e-5f && (u[k] + v[k]) <= (1.0f - 1e-5f))) all_cover = false;
            }
        }
        if (!all_cover) {
            PixelInfo info{};
            info.prim_data = (uint32_t)hit_slot;
            pix_info[pixel] = info;
            int dst = warpAtomicAdd(&pix_counters[9], 1);
            q_edge_raw[dst] = pixel;
            return;
        }
        orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);
    }

    // Single shared frustum query for BOTH sky (hit_slot < 0) and 1-tri cover (all_cover == true)!
    float far_max = all_cover ? fminf(fmaxf(fmaxf(t[0], t[1]), fmaxf(t[2], t[3])) * inv_min_cos + 2e-3f, 150.0f) : 150.0f;
    float slack[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) slack[k] = far_max * (fminf(0.0f, min_dot[k]) - 1e-5f) - 1e-4f;

    int c_slots[MAX_PRIM_CAND], c_origs[MAX_PRIM_CAND];
    int max_c = all_cover ? (MAX_PRIM_CAND - 1) : MAX_PRIM_CAND;
    int nc = query_frustum_candidates(rp, s_stack, rp.eye, D, N, slack, d_cen, 0.0001f, far_max, t_min0, t, all_cover, orig_id, -1, -1, max_c, c_slots, c_origs);

    if (nc == 0) {
        if (!all_cover) {
            // Pure SKY -> write averaged RGB immediately!
            float3 sum = make_float3(0.0f, 0.0f, 0.0f);
            uint32_t base_key = rp.seed + uint32_t(pixel) * 0x9e3779b9u;
            for (int sid = 0; sid < rp.spp; ++sid) {
                uint32_t key = base_key + uint32_t(sid) * 0x85ebca6bu;
                float cx = (float(px) + sample_f(key)) * inv_w * 2.0f - 1.0f;
                float cy = 1.0f - (float(py) + sample_f(key ^ 0xa511e9b3u)) * inv_h * 2.0f;
                float3 sk = sky_color(normalize3(make_dir(cx, cy)));
                sum.x += sk.x; sum.y += sk.y; sum.z += sk.z;
            }
            float inv_spp = 1.0f / float(rp.spp);
            out_rgb[3 * pixel + 0] = sum.x * inv_spp;
            out_rgb[3 * pixel + 1] = sum.y * inv_spp;
            out_rgb[3 * pixel + 2] = sum.z * inv_spp;
            return;
        }
        PixelInfo info{};
        info.prim_data = (uint32_t)hit_slot;
        info.flags = PRIM_SINGLE;
        pix_info[pixel] = info;
        int dst = warpAtomicAdd(&pix_counters[6], 1);
        q_single_raw[dst] = pixel;
        return;
    }

    if (nc > 0) {
        int total_c = all_cover ? (nc + 1) : nc;
        int off = atomicReserveFast(&pix_counters[0], total_c, pool_cap);
        if (off >= 0) {
            int base_k = 0;
            if (all_cover) { cand_pool[off] = hit_slot; base_k = 1; }
            for (int k = 0; k < nc; ++k) cand_pool[off + base_k + k] = c_slots[k];
            PixelInfo info{};
            info.prim_data = (uint32_t)off;
            info.flags = PRIM_LIST | ((uint32_t)total_c << 2) | ((uint32_t)SH_FALLBACK << 6) | ((uint32_t)AO_FALLBACK << 12) | (all_cover ? (1u << 22) : 0u);
            info.ref1_rgb = make_float4(0.0f, 0.0f, 0.0f, far_max);
            pix_info[pixel] = info;
            int dst = warpAtomicAdd(&pix_counters[4], 1);
            q_plist[dst] = pixel;
            return;
        }
    }

    int dst = warpAtomicAdd(&pix_counters[5], 1);
    q_fallback[dst] = pixel;
}

// Pass 1B: 2-Triangle / 3-Triangle Exact Cover ONLY on non-single edge pixels (~540k pixels, 1 copy of each fn!)
__global__ __launch_bounds__(CLASSIFY_BLOCK, 4)
void k_cls_edge(
    RenderParams rp, int n_edge, int pool_cap,
    const int* __restrict__ q_edge_raw,
    PixelInfo* __restrict__ pix_info,
    int* __restrict__ cand_pool,
    int* __restrict__ q_plist,
    int* __restrict__ q_fallback,
    int* __restrict__ pix_counters)
{
    __shared__ uint2 s_stack[CLS_SMEM_STACK_U2 * CLASSIFY_BLOCK];

    int idx = blockIdx.x * blockDim.x + threadIdx.x;
    if (idx >= n_edge) return;

    int pixel = __ldg(&q_edge_raw[idx]);
    int hit_slot = (int)pix_info[pixel].prim_data;
    int orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);

    int py = pixel / rp.width;
    int px = pixel - py * rp.width;
    float inv_w = 1.0f / float(rp.width);
    float inv_h = 1.0f / float(rp.height);
    float x0 = float(px) * inv_w * 2.0f - 1.0f;
    float x1 = float(px + 1) * inv_w * 2.0f - 1.0f;
    float y0 = 1.0f - float(py) * inv_h * 2.0f;
    float y1 = 1.0f - float(py + 1) * inv_h * 2.0f;

    auto make_dir = [&](float x, float y) -> float3 {
        return make_float3(rp.w.x + rp.u.x * x + rp.v.x * y,
                           rp.w.y + rp.u.y * x + rp.v.y * y,
                           rp.w.z + rp.u.z * x + rp.v.z * y);
    };
    float3 D[4];
    D[0] = normalize3(make_dir(x0, y0));
    D[1] = normalize3(make_dir(x1, y0));
    D[2] = normalize3(make_dir(x0, y1));
    D[3] = normalize3(make_dir(x1, y1));
    float3 d_cen = normalize3(make_dir(0.5f * (x0 + x1), 0.5f * (y0 + y1)));

    float3 N[4]; float min_dot[4]; float min_cos;
    if (!build_frustum_planes(D, d_cen, N, min_dot, min_cos)) {
        int dst = warpAtomicAdd(&pix_counters[5], 1);
        q_fallback[dst] = pixel;
        return;
    }

    float3 r_base = make_dir(x0, y0);
    float3 r_dx = make_float3(rp.u.x * (x1 - x0), rp.u.y * (x1 - x0), rp.u.z * (x1 - x0));
    float3 r_dy = make_float3(rp.v.x * (y1 - y0), rp.v.y * (y1 - y0), rp.v.z * (y1 - y0));

    float poly_x[6] = {0.0f, 1.0f, 1.0f, 0.0f, 0.0f, 0.0f};
    float poly_y[6] = {0.0f, 0.0f, 1.0f, 1.0f, 0.0f, 0.0f};
    int np = 4;
    float max_t_cov = 0.0f, miss_x = 0.0f, miss_y = 0.0f;

    int cov_slots[3] = {hit_slot, -1, -1};
    int cov_origs[3] = {orig_id, -1, -1};
    int n_cov_tris = 0;

#ifndef EDGE_STEPS_VAL
#define EDGE_STEPS_VAL 2
#endif
    int cur_slot = hit_slot;
    #pragma unroll 1
    for (int step = 0; step < EDGE_STEPS_VAL; ++step) {
        int cres = clip_poly_against_tri(rp.b8_tris[cur_slot], rp.eye, r_base, r_dx, r_dy, 0.0003f, poly_x, poly_y, np, max_t_cov, miss_x, miss_y);
        if (cres == 2) {
            n_cov_tris = step + 1;
            break;
        }
        if (cres == 0 || step == EDGE_STEPS_VAL - 1) break;
        float3 d_miss = normalize3(make_float3(
            r_base.x + miss_x * r_dx.x + miss_y * r_dy.x,
            r_base.y + miss_x * r_dx.y + miss_y * r_dy.y,
            r_base.z + miss_x * r_dx.z + miss_y * r_dy.z));
        float ht = 1e20f;
        int next_slot = traverse_bvh8_closest<CLASSIFY_BLOCK, CLS_SMEM_STACK_U2>(rp.b8_nodes, rp.b8_tris, s_stack, rp.eye, d_miss, ht);
        if (next_slot < 0) break;
        int next_orig = __ldg(&rp.b8_tri_ids[next_slot]);
        bool dup = false;
        for (int k = 0; k <= step; ++k) if (cov_origs[k] == next_orig) dup = true;
        if (dup) break;
        cov_slots[step + 1] = next_slot;
        cov_origs[step + 1] = next_orig;
        cur_slot = next_slot;
    }

    // Single shared frustum query for covered & uncovered edge pixels!
    bool has_cov = (n_cov_tris >= 2);
    float far_max = has_cov ? fminf(max_t_cov * __fdividef(1.0f, min_cos) + 2e-3f, 150.0f) : 150.0f;
    const float t_min0[4] = {0.0002f, 0.0002f, 0.0002f, 0.0002f};
    float t_cov_arr[4] = {far_max, far_max, far_max, far_max};
    float slack[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) slack[k] = far_max * (fminf(0.0f, min_dot[k]) - 1e-5f) - 1e-4f;

    int c_slots[MAX_PRIM_CAND], c_origs[MAX_PRIM_CAND];
    int nc = query_frustum_candidates(
        rp, s_stack, rp.eye, D, N, slack, d_cen, 0.0001f, far_max, t_min0, t_cov_arr, has_cov,
        has_cov ? cov_origs[0] : -1, has_cov ? cov_origs[1] : -1, has_cov ? cov_origs[2] : -1,
        has_cov ? (MAX_PRIM_CAND - n_cov_tris) : MAX_PRIM_CAND, c_slots, c_origs);

    if ((has_cov && nc >= 0) || (!has_cov && nc > 0)) {
        int base_n = has_cov ? n_cov_tris : 0;
        int total_c = base_n + nc;
        int off = atomicReserveFast(&pix_counters[0], total_c, pool_cap);
        if (off >= 0) {
            for (int k = 0; k < base_n; ++k) cand_pool[off + k] = cov_slots[k];
            for (int k = 0; k < nc; ++k) cand_pool[off + base_n + k] = c_slots[k];
            PixelInfo info{};
            info.prim_data = (uint32_t)off;
            info.flags = PRIM_LIST | ((uint32_t)total_c << 2) | ((uint32_t)SH_FALLBACK << 6) | ((uint32_t)AO_FALLBACK << 12) | (has_cov ? (1u << 22) : 0u);
            info.ref1_rgb = make_float4(0.0f, 0.0f, 0.0f, far_max);
            pix_info[pixel] = info;
            int dst = warpAtomicAdd(&pix_counters[4], 1);
            q_plist[dst] = pixel;
            return;
        }
    }

    int dst = warpAtomicAdd(&pix_counters[5], 1);
    q_fallback[dst] = pixel;
}

// Pass 2: Depth-0 Shadow Beam + Bounded Exact AO Pyramid Search on single-triangle pixels!
__global__ __launch_bounds__(CLASSIFY_BLOCK, 6)
void k_cls_single_sh_ao(
    RenderParams rp, int n_single, int pool_cap,
    const int* __restrict__ q_single_raw,
    PixelInfo* __restrict__ pix_info,
    int* __restrict__ cand_pool,
    int* __restrict__ q_sfast,
    int* __restrict__ q_sao,
    int* __restrict__ q_strace,
    int* __restrict__ q_ref1_cls,
    int* __restrict__ pix_counters,
    float* __restrict__ out_rgb)
{
    __shared__ uint32_t s_stk[CLS_SMEM_STACK_U32 * CLASSIFY_BLOCK];

    int idx = blockIdx.x * blockDim.x + threadIdx.x;
    if (idx >= n_single) return;

    int pixel = __ldg(&q_single_raw[idx]);
    int py = pixel / rp.width;
    int px = pixel - py * rp.width;

    int hit_slot = (int)pix_info[pixel].prim_data;
    const TriGeom& g = rp.b8_tris[hit_slot];
    float4 gf0 = __ldg(&g.f0);
    float4 gf1 = __ldg(&g.f1);
    float3 n = make_float3(gf0.w, gf1.x, gf1.y);

    float inv_w = 1.0f / float(rp.width);
    float inv_h = 1.0f / float(rp.height);
    float x0 = float(px) * inv_w * 2.0f - 1.0f;
    float x1 = float(px + 1) * inv_w * 2.0f - 1.0f;
    float y0 = 1.0f - float(py) * inv_h * 2.0f;
    float y1 = 1.0f - float(py + 1) * inv_h * 2.0f;

    auto make_dir = [&](float x, float y) -> float3 {
        return make_float3(rp.w.x + rp.u.x * x + rp.v.x * y,
                           rp.w.y + rp.u.y * x + rp.v.y * y,
                           rp.w.z + rp.u.z * x + rp.v.z * y);
    };
    float3 D[4];
    D[0] = normalize3(make_dir(x0, y0));
    D[1] = normalize3(make_dir(x1, y0));
    D[2] = normalize3(make_dir(x0, y1));
    D[3] = normalize3(make_dir(x1, y1));

    float sx = rp.eye.x - gf0.x, sy = rp.eye.y - gf0.y, sz = rp.eye.z - gf0.z;
    float num = -(sx * n.x + sy * n.y + sz * n.z);
    float den0 = dot3(D[0], n);
    float3 nf = (den0 > 0.0f) ? make_float3(-n.x, -n.y, -n.z) : n;

    float3 P[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) {
        float tk = __fdividef(num, dot3(D[k], n));
        P[k] = make_float3(fmaf(D[k].x, tk, rp.eye.x) + nf.x * 0.001f,
                           fmaf(D[k].y, tk, rp.eye.y) + nf.y * 0.001f,
                           fmaf(D[k].z, tk, rp.eye.z) + nf.z * 0.001f);
    }
    float3 p_lo = make_float3(
        fminf(fminf(P[0].x, P[1].x), fminf(P[2].x, P[3].x)) - 2e-4f,
        fminf(fminf(P[0].y, P[1].y), fminf(P[2].y, P[3].y)) - 2e-4f,
        fminf(fminf(P[0].z, P[1].z), fminf(P[2].z, P[3].z)) - 2e-4f);
    float3 p_hi = make_float3(
        fmaxf(fmaxf(P[0].x, P[1].x), fmaxf(P[2].x, P[3].x)) + 2e-4f,
        fmaxf(fmaxf(P[0].y, P[1].y), fmaxf(P[2].y, P[3].y)) + 2e-4f,
        fmaxf(fmaxf(P[0].z, P[1].z), fmaxf(P[2].z, P[3].z)) + 2e-4f);

    int orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);
    float4 sh = __ldg(&rp.tri_shade[orig_id]);
    float mirror = sh.w;

    float cosine = dot3(nf, rp.light);
    ShadowMode sh_mode = SH_DARK;
    int sh_slots[MAX_SH_CAND]; int sh_cnt = 0;
    if (mirror < 1.0f && cosine > 0.0f) {
        sh_mode = query_shadow_beam(rp, s_stk, P, p_lo, p_hi, orig_id, sh_slots, sh_cnt);
    } else {
        if (cosine < 0.0f) cosine = 0.0f;
    }

    AoMode ao_mode = AO_OPEN;
    int ao_slots[MAX_AO_CAND]; int ao_cnt = 0;
    uint32_t ao_roots[MAX_AO_ROOTS]; int ao_nroots = 1; ao_roots[0] = 0u;
    if (mirror < 1.0f && rp.ao > 0) {
        ao_mode = query_ao_bounded(rp, s_stk, P, p_lo, p_hi, nf, orig_id, ao_roots, ao_nroots, ao_slots, ao_cnt);
    }

    bool d0_const = (mirror == 1.0f) || ((sh_mode == SH_LIT || sh_mode == SH_DARK) && ao_mode == AO_OPEN);

    if (mirror == 0.0f || rp.max_depth <= 1) {
        if (d0_const) {
            float3 d0_rgb = make_float3(0.0f, 0.0f, 0.0f);
            if (mirror < 1.0f) {
                float vis = (sh_mode == SH_LIT) ? 1.0f : 0.0f;
                float val = (0.08f + 0.20f + 0.72f * cosine * vis) * (1.0f - mirror);
                d0_rgb = make_float3(val * sh.x, val * sh.y, val * sh.z);
            }
            out_rgb[3 * pixel + 0] = d0_rgb.x;
            out_rgb[3 * pixel + 1] = d0_rgb.y;
            out_rgb[3 * pixel + 2] = d0_rgb.z;
            return;
        }
    }

    uint32_t sh_off = 0u, ao_data = 0u;
    if (sh_mode == SH_LIST) {
        int off = atomicReserveFast(&pix_counters[0], sh_cnt, pool_cap);
        if (off >= 0) {
            for (int k = 0; k < sh_cnt; ++k) cand_pool[off + k] = sh_slots[k];
            sh_off = (uint32_t)off;
        } else { sh_mode = SH_FALLBACK; sh_cnt = 0; }
    }
    if (ao_mode == AO_LIST) {
        int off = atomicReserveFast(&pix_counters[0], ao_cnt, pool_cap);
        if (off >= 0) {
            for (int k = 0; k < ao_cnt; ++k) cand_pool[off + k] = ao_slots[k];
            ao_data = (uint32_t)off;
        } else { ao_mode = AO_FALLBACK; ao_cnt = 1; ao_data = 0u; }
    } else if (ao_mode == AO_FALLBACK) {
        if (ao_nroots <= 1) {
            ao_cnt = 1; ao_data = ao_roots[0];
        } else {
            int off = atomicReserveFast(&pix_counters[0], ao_nroots, pool_cap);
            if (off >= 0) {
                for (int k = 0; k < ao_nroots; ++k) cand_pool[off + k] = (int)ao_roots[k];
                ao_cnt = ao_nroots; ao_data = (uint32_t)off;
            } else { ao_cnt = 1; ao_data = 0u; }
        }
    }

    PixelInfo info{};
    info.prim_data = (uint32_t)hit_slot;
    info.shadow_off = sh_off;
    info.ao_data = ao_data;
    info.flags = PRIM_SINGLE
               | ((uint32_t)sh_mode << 6) | ((uint32_t)sh_cnt << 8)
               | ((uint32_t)ao_mode << 12) | ((uint32_t)ao_cnt << 14);
    pix_info[pixel] = info;

    if (mirror > 0.0f && rp.max_depth > 1) {
        int dst = warpAtomicAdd(&pix_counters[7], 1);
        q_ref1_cls[dst] = pixel;
        return;
    }

    if (sh_mode != SH_FALLBACK && ao_mode != AO_FALLBACK) {
        int dst = warpAtomicAdd(&pix_counters[1], 1);
        q_sfast[dst] = pixel;
    } else if (sh_mode != SH_FALLBACK && ao_mode == AO_FALLBACK) {
        int dst = warpAtomicAdd(&pix_counters[2], 1);
        q_sao[dst] = pixel;
    } else {
        int dst = warpAtomicAdd(&pix_counters[3], 1);
        q_strace[dst] = pixel;
    }
}

// Pass 3A: Ultra-lean Bounce-1 Primary Classify ONLY on mirror single-tri pixels (~350k pixels, 1 closest + 1 frustum!)
__global__ __launch_bounds__(CLASSIFY_BLOCK, 4)
void k_cls_ref1_prim(
    RenderParams rp, int n_ref1, int pool_cap,
    const int* __restrict__ q_ref1_cls,
    PixelInfo* __restrict__ pix_info,
    int* __restrict__ cand_pool,
    int* __restrict__ q_sfast,
    int* __restrict__ q_sao,
    int* __restrict__ q_ref1_sh_ao,
    int* __restrict__ q_strace,
    int* __restrict__ q_strace_list,
    int* __restrict__ pix_counters,
    float* __restrict__ out_rgb)
{
    __shared__ uint2 s_stack[CLS_SMEM_STACK_U2 * CLASSIFY_BLOCK];

    int idx = blockIdx.x * blockDim.x + threadIdx.x;
    if (idx >= n_ref1) return;

    int pixel = __ldg(&q_ref1_cls[idx]);
    int py = pixel / rp.width;
    int px = pixel - py * rp.width;

    PixelInfo info = pix_info[pixel];
    int hit_slot = (int)info.prim_data;
    ShadowMode sh0_mode = (ShadowMode)((info.flags >> 6) & 3u);
    AoMode     ao0_mode = (AoMode)((info.flags >> 12) & 3u);

    const TriGeom& g = rp.b8_tris[hit_slot];
    float4 gf0 = __ldg(&g.f0);
    float4 gf1 = __ldg(&g.f1);
    float3 n_raw = make_float3(gf0.w, gf1.x, gf1.y);

    float inv_w = 1.0f / float(rp.width);
    float inv_h = 1.0f / float(rp.height);
    float x0 = float(px) * inv_w * 2.0f - 1.0f;
    float x1 = float(px + 1) * inv_w * 2.0f - 1.0f;
    float y0 = 1.0f - float(py) * inv_h * 2.0f;
    float y1 = 1.0f - float(py + 1) * inv_h * 2.0f;
    float xc = 0.5f * (x0 + x1);
    float yc = 0.5f * (y0 + y1);

    auto make_dir = [&](float x, float y) -> float3 {
        return make_float3(rp.w.x + rp.u.x * x + rp.v.x * y,
                           rp.w.y + rp.u.y * x + rp.v.y * y,
                           rp.w.z + rp.u.z * x + rp.v.z * y);
    };
    float3 D[4];
    D[0] = normalize3(make_dir(x0, y0));
    D[1] = normalize3(make_dir(x1, y0));
    D[2] = normalize3(make_dir(x0, y1));
    D[3] = normalize3(make_dir(x1, y1));
    float3 d_cen = normalize3(make_dir(xc, yc));

    float sx = rp.eye.x - gf0.x, sy = rp.eye.y - gf0.y, sz = rp.eye.z - gf0.z;
    float num = -(sx * n_raw.x + sy * n_raw.y + sz * n_raw.z);
    float3 n = (dot3(D[0], n_raw) > 0.0f) ? make_float3(-n_raw.x, -n_raw.y, -n_raw.z) : n_raw;

    float t[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) t[k] = __fdividef(num, dot3(D[k], n_raw));

    int orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);
    float4 sh0 = __ldg(&rp.tri_shade[orig_id]);
    float mirror = sh0.w;

    bool d0_const = (mirror == 1.0f) || ((sh0_mode == SH_LIT || sh0_mode == SH_DARK) && ao0_mode == AO_OPEN);

    float plane_dist = (gf0.x - rp.eye.x) * n.x + (gf0.y - rp.eye.y) * n.y + (gf0.z - rp.eye.z) * n.z;
    float shift = 2.0f * plane_dist + 0.001f;
    float3 eye1 = make_float3(rp.eye.x + n.x * shift, rp.eye.y + n.y * shift, rp.eye.z + n.z * shift);

    float3 R[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) R[k] = reflect3(D[k], n);
    float3 r_cen = reflect3(d_cen, n);

    float3 RN[4]; float r_min_dot[4]; float r_min_cos;
    if (!build_frustum_planes(R, r_cen, RN, r_min_dot, r_min_cos)) {
        info.flags = (info.flags & ~(7u << 19)) | ((uint32_t)REF1_TRACE << 19);
        pix_info[pixel] = info;
        int dst = warpAtomicAdd(&pix_counters[3], 1);
        q_strace[dst] = pixel;
        return;
    }

    float inv_r_min_cos = __fdividef(1.0f, r_min_cos);
    float t_cen = __fdividef(num, dot3(d_cen, n_raw));
    float3 p_cen = make_float3(fmaf(d_cen.x, t_cen, rp.eye.x) + n.x * 0.001f,
                               fmaf(d_cen.y, t_cen, rp.eye.y) + n.y * 0.001f,
                               fmaf(d_cen.z, t_cen, rp.eye.z) + n.z * 0.001f);
    float hit1_s = 1e20f;
    int hit1_slot = traverse_bvh8_closest<CLASSIFY_BLOCK, CLS_SMEM_STACK_U2>(rp.b8_nodes, rp.b8_tris, s_stack, p_cen, r_cen, hit1_s);

    float t1_min[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) t1_min[k] = t[k] + 0.0002f;
    float near1 = fminf(fminf(t[0], t[1]), fminf(t[2], t[3])) * r_min_cos - 1e-3f;

    bool cov1 = false;
    int orig1 = -1;
    float t1[4] = {1e6f, 1e6f, 1e6f, 1e6f};
    if (hit1_slot >= 0) {
        orig1 = __ldg(&rp.b8_tri_ids[hit1_slot]);
        const TriGeom& g1 = rp.b8_tris[hit1_slot];
        float u1[4], v1[4], den1[4];
        cov1 = true;
        #pragma unroll
        for (int k = 0; k < 4; ++k) {
            if (!eval_tri_plane(g1, eye1, R[k], t1[k], u1[k], v1[k], den1[k])) cov1 = false;
        }
        if (cov1) {
            bool sgn1 = (den1[0] > 0.0f && den1[1] > 0.0f && den1[2] > 0.0f && den1[3] > 0.0f) ||
                        (den1[0] < 0.0f && den1[1] < 0.0f && den1[2] < 0.0f && den1[3] < 0.0f);
            cov1 = sgn1;
            #pragma unroll
            for (int k = 0; k < 4; ++k) {
                if (!(t1[k] > t[k] + 0.0004f && t1[k] < 1e5f && u1[k] >= 1e-5f && v1[k] >= 1e-5f && (u1[k] + v1[k]) <= (1.0f - 1e-5f))) cov1 = false;
            }
        }
    }

    // Single shared frustum query for ALL 3 cases (sky, cov1, edge)!
    float far1 = cov1 ? fminf(fmaxf(fmaxf(t1[0], t1[1]), fmaxf(t1[2], t1[3])) * inv_r_min_cos + 2e-3f, 300.0f) : 300.0f;
    float rslack[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) rslack[k] = far1 * (fminf(0.0f, r_min_dot[k]) - 1e-5f) - 1e-4f;

    int c1_slots[MAX_REF1_CAND], c1_origs[MAX_REF1_CAND];
    int max_c1 = cov1 ? (MAX_REF1_CAND - 1) : MAX_REF1_CAND;
    int nc1 = query_frustum_candidates(rp, s_stack, eye1, R, RN, rslack, r_cen, near1, far1, t1_min, t1, cov1, orig_id, cov1 ? orig1 : -1, -1, max_c1, c1_slots, c1_origs);

    if (hit1_slot < 0 && nc1 == 0) {
        if (d0_const) {
            float3 d0_rgb = make_float3(0.0f, 0.0f, 0.0f);
            if (mirror < 1.0f) {
                float cosine0 = fmaxf(0.0f, dot3(n, rp.light));
                float vis0 = (sh0_mode == SH_LIT) ? 1.0f : 0.0f;
                float val0 = (0.08f + 0.20f + 0.72f * cosine0 * vis0) * (1.0f - mirror);
                d0_rgb = make_float3(val0 * sh0.x, val0 * sh0.y, val0 * sh0.z);
            }
            float3 sum = make_float3(0.0f, 0.0f, 0.0f);
            uint32_t base_key = rp.seed + uint32_t(pixel) * 0x9e3779b9u;
            for (int sid = 0; sid < rp.spp; ++sid) {
                uint32_t key = base_key + uint32_t(sid) * 0x85ebca6bu;
                float cx = (float(px) + sample_f(key)) * inv_w * 2.0f - 1.0f;
                float cy = 1.0f - (float(py) + sample_f(key ^ 0xa511e9b3u)) * inv_h * 2.0f;
                float3 sk = sky_color(reflect3(normalize3(make_dir(cx, cy)), n));
                sum.x += sk.x; sum.y += sk.y; sum.z += sk.z;
            }
            float inv_spp = mirror / float(rp.spp);
            out_rgb[3 * pixel + 0] = d0_rgb.x + sum.x * inv_spp;
            out_rgb[3 * pixel + 1] = d0_rgb.y + sum.y * inv_spp;
            out_rgb[3 * pixel + 2] = d0_rgb.z + sum.z * inv_spp;
            return;
        }
        info.flags = (info.flags & ~(7u << 19)) | ((uint32_t)REF1_SKY << 19);
        pix_info[pixel] = info;
        if (sh0_mode != SH_FALLBACK && ao0_mode != AO_FALLBACK) {
            int dst = warpAtomicAdd(&pix_counters[1], 1); q_sfast[dst] = pixel;
        } else if (sh0_mode != SH_FALLBACK && ao0_mode == AO_FALLBACK) {
            int dst = warpAtomicAdd(&pix_counters[2], 1); q_sao[dst] = pixel;
        } else {
            int dst = warpAtomicAdd(&pix_counters[3], 1); q_strace[dst] = pixel;
        }
        return;
    }

    if (cov1 && nc1 == 0 && __ldg(&rp.tri_shade[orig1]).w == 0.0f) {
        // Defer shadow/AO classification to lean Pass 3B!
        info.ref1_raw = make_uint4((uint32_t)hit1_slot, 0u, 0u, 0u);
        pix_info[pixel] = info;
        int dst = warpAtomicAdd(&pix_counters[10], 1);
        q_ref1_sh_ao[dst] = pixel;
        return;
    }

    Ref1Mode ref1_mode = REF1_TRACE;
    if ((cov1 && nc1 >= 0) || (!cov1 && nc1 > 0)) {
        int base_k = cov1 ? 1 : 0;
        int total1 = base_k + nc1;
        int off = atomicReserveFast(&pix_counters[0], total1, pool_cap);
        if (off >= 0) {
            if (cov1) cand_pool[off] = hit1_slot;
            for (int k = 0; k < nc1; ++k) cand_pool[off + base_k + k] = c1_slots[k];
            ref1_mode = REF1_LIST;
            info.ref1_raw = make_uint4((uint32_t)off, (uint32_t)total1, 0u, 0u);
        }
    }

    info.flags = (info.flags & ~(7u << 19)) | ((uint32_t)ref1_mode << 19);
    pix_info[pixel] = info;
    if (ref1_mode == REF1_LIST) {
        int dst = warpAtomicAdd(&pix_counters[15], 1);
        q_strace_list[dst] = pixel;
    } else {
        int dst = warpAtomicAdd(&pix_counters[3], 1);
        q_strace[dst] = pixel;
    }
}

// Pass 3B: Bounce-1 Shadow Beam + Bounded Exact AO Search ONLY on REF1_SINGLE pixels (~115k pixels!)
__global__ __launch_bounds__(CLASSIFY_BLOCK, 6)
void k_cls_ref1_sh_ao(
    RenderParams rp, int n_ref1_single, int pool_cap,
    const int* __restrict__ q_ref1_sh_ao,
    PixelInfo* __restrict__ pix_info,
    int* __restrict__ cand_pool,
    int* __restrict__ q_sfast,
    int* __restrict__ q_sao,
    int* __restrict__ q_sao_ref1,
    int* __restrict__ q_strace,
    int* __restrict__ pix_counters,
    float* __restrict__ out_rgb)
{
    __shared__ uint32_t s_stk[CLS_SMEM_STACK_U32 * CLASSIFY_BLOCK];

    int idx = blockIdx.x * blockDim.x + threadIdx.x;
    if (idx >= n_ref1_single) return;

    int pixel = __ldg(&q_ref1_sh_ao[idx]);
    int py = pixel / rp.width;
    int px = pixel - py * rp.width;

    PixelInfo info = pix_info[pixel];
    int hit0_slot = (int)info.prim_data;
    int hit1_slot = (int)info.ref1_raw.x;
    ShadowMode sh0_mode = (ShadowMode)((info.flags >> 6) & 3u);
    AoMode     ao0_mode = (AoMode)((info.flags >> 12) & 3u);

    float inv_w = 1.0f / float(rp.width);
    float inv_h = 1.0f / float(rp.height);
    float x0 = float(px) * inv_w * 2.0f - 1.0f;
    float x1 = float(px + 1) * inv_w * 2.0f - 1.0f;
    float y0 = 1.0f - float(py) * inv_h * 2.0f;
    float y1 = 1.0f - float(py + 1) * inv_h * 2.0f;
    auto make_dir = [&](float x, float y) -> float3 {
        return make_float3(rp.w.x + rp.u.x * x + rp.v.x * y,
                           rp.w.y + rp.u.y * x + rp.v.y * y,
                           rp.w.z + rp.u.z * x + rp.v.z * y);
    };
    float3 D[4];
    D[0] = normalize3(make_dir(x0, y0));
    D[1] = normalize3(make_dir(x1, y0));
    D[2] = normalize3(make_dir(x0, y1));
    D[3] = normalize3(make_dir(x1, y1));

    float4 g0f0 = __ldg(&rp.b8_tris[hit0_slot].f0);
    float4 g0f1 = __ldg(&rp.b8_tris[hit0_slot].f1);
    float3 n0_raw = make_float3(g0f0.w, g0f1.x, g0f1.y);
    float3 n0 = (dot3(D[0], n0_raw) > 0.0f) ? make_float3(-n0_raw.x, -n0_raw.y, -n0_raw.z) : n0_raw;

    float plane_dist = (g0f0.x - rp.eye.x) * n0.x + (g0f0.y - rp.eye.y) * n0.y + (g0f0.z - rp.eye.z) * n0.z;
    float shift = 2.0f * plane_dist + 0.001f;
    float3 eye1 = make_float3(rp.eye.x + n0.x * shift, rp.eye.y + n0.y * shift, rp.eye.z + n0.z * shift);

    float3 R[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) R[k] = reflect3(D[k], n0);

    float4 g1f0 = __ldg(&rp.b8_tris[hit1_slot].f0);
    float4 g1f1 = __ldg(&rp.b8_tris[hit1_slot].f1);
    float3 n1_raw = make_float3(g1f0.w, g1f1.x, g1f1.y);
    float num1 = -((eye1.x - g1f0.x) * n1_raw.x + (eye1.y - g1f0.y) * n1_raw.y + (eye1.z - g1f0.z) * n1_raw.z);
    float3 n1 = (dot3(R[0], n1_raw) > 0.0f) ? make_float3(-n1_raw.x, -n1_raw.y, -n1_raw.z) : n1_raw;

    float3 P1[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) {
        float t1k = __fdividef(num1, dot3(R[k], n1_raw));
        P1[k] = make_float3(fmaf(R[k].x, t1k, eye1.x) + n1.x * 0.001f,
                            fmaf(R[k].y, t1k, eye1.y) + n1.y * 0.001f,
                            fmaf(R[k].z, t1k, eye1.z) + n1.z * 0.001f);
    }
    float3 p1_lo = make_float3(
        fminf(fminf(P1[0].x, P1[1].x), fminf(P1[2].x, P1[3].x)) - 2e-4f,
        fminf(fminf(P1[0].y, P1[1].y), fminf(P1[2].y, P1[3].y)) - 2e-4f,
        fminf(fminf(P1[0].z, P1[1].z), fminf(P1[2].z, P1[3].z)) - 2e-4f);
    float3 p1_hi = make_float3(
        fmaxf(fmaxf(P1[0].x, P1[1].x), fmaxf(P1[2].x, P1[3].x)) + 2e-4f,
        fmaxf(fmaxf(P1[0].y, P1[1].y), fmaxf(P1[2].y, P1[3].y)) + 2e-4f,
        fmaxf(fmaxf(P1[0].z, P1[1].z), fmaxf(P1[2].z, P1[3].z)) + 2e-4f);

    int orig0 = __ldg(&rp.b8_tri_ids[hit0_slot]);
    float4 sh0 = __ldg(&rp.tri_shade[orig0]);
    float mirror = sh0.w;
    int orig1 = __ldg(&rp.b8_tri_ids[hit1_slot]);
    float4 sh1 = __ldg(&rp.tri_shade[orig1]);

    float cos1 = dot3(n1, rp.light);
    ShadowMode sh1_mode = SH_DARK;
    int sh1_slots[MAX_SH_CAND]; int sh1_cnt = 0;
    if (cos1 > 0.0f) sh1_mode = query_shadow_beam(rp, s_stk, P1, p1_lo, p1_hi, orig1, sh1_slots, sh1_cnt);
    else cos1 = 0.0f;

    AoMode ao1_mode = AO_OPEN;
    int ao1_slots[MAX_AO_CAND]; int ao1_cnt = 0;
    uint32_t ao1_roots[MAX_AO_ROOTS]; int ao1_nroots = 1; ao1_roots[0] = 0u;
    if (rp.ao > 0) {
        ao1_mode = query_ao_bounded(rp, s_stk, P1, p1_lo, p1_hi, n1, orig1, ao1_roots, ao1_nroots, ao1_slots, ao1_cnt);
    }

    bool d0_const = (mirror == 1.0f) || ((sh0_mode == SH_LIT || sh0_mode == SH_DARK) && ao0_mode == AO_OPEN);

    if ((sh1_mode == SH_LIT || sh1_mode == SH_DARK) && ao1_mode == AO_OPEN) {
        float vis1 = (sh1_mode == SH_LIT) ? 1.0f : 0.0f;
        float val1 = (0.08f + 0.20f + 0.72f * cos1 * vis1) * mirror;
        float3 ref1_rgb = make_float3(val1 * sh1.x, val1 * sh1.y, val1 * sh1.z);
        if (d0_const) {
            float3 d0_rgb = make_float3(0.0f, 0.0f, 0.0f);
            if (mirror < 1.0f) {
                float cos0 = fmaxf(0.0f, dot3(n0, rp.light));
                float vis0 = (sh0_mode == SH_LIT) ? 1.0f : 0.0f;
                float val0 = (0.08f + 0.20f + 0.72f * cos0 * vis0) * (1.0f - mirror);
                d0_rgb = make_float3(val0 * sh0.x, val0 * sh0.y, val0 * sh0.z);
            }
            out_rgb[3 * pixel + 0] = d0_rgb.x + ref1_rgb.x;
            out_rgb[3 * pixel + 1] = d0_rgb.y + ref1_rgb.y;
            out_rgb[3 * pixel + 2] = d0_rgb.z + ref1_rgb.z;
            return;
        }
        info.flags = (info.flags & ~(7u << 19)) | ((uint32_t)REF1_CONST << 19);
        info.ref1_rgb = make_float4(ref1_rgb.x, ref1_rgb.y, ref1_rgb.z, 0.0f);
        pix_info[pixel] = info;
        if (sh0_mode != SH_FALLBACK && ao0_mode != AO_FALLBACK) {
            int dst = warpAtomicAdd(&pix_counters[1], 1); q_sfast[dst] = pixel;
        } else if (sh0_mode != SH_FALLBACK && ao0_mode == AO_FALLBACK) {
            int dst = warpAtomicAdd(&pix_counters[2], 1); q_sao[dst] = pixel;
        } else {
            int dst = warpAtomicAdd(&pix_counters[3], 1); q_strace[dst] = pixel;
        }
        return;
    }

    uint32_t sh1_off = 0u, ao1_data = 0u;
    if (sh1_mode == SH_LIST) {
        int off = atomicReserveFast(&pix_counters[0], sh1_cnt, pool_cap);
        if (off >= 0) {
            for (int k = 0; k < sh1_cnt; ++k) cand_pool[off + k] = sh1_slots[k];
            sh1_off = (uint32_t)off;
        } else { sh1_mode = SH_FALLBACK; sh1_cnt = 0; }
    }
    if (ao1_mode == AO_LIST) {
        int off = atomicReserveFast(&pix_counters[0], ao1_cnt, pool_cap);
        if (off >= 0) {
            for (int k = 0; k < ao1_cnt; ++k) cand_pool[off + k] = ao1_slots[k];
            ao1_data = (uint32_t)off;
        } else { ao1_mode = AO_FALLBACK; ao1_cnt = 1; ao1_data = 0u; }
    } else if (ao1_mode == AO_FALLBACK) {
        if (ao1_nroots <= 1) {
            ao1_cnt = 1; ao1_data = ao1_roots[0];
        } else {
            int off = atomicReserveFast(&pix_counters[0], ao1_nroots, pool_cap);
            if (off >= 0) {
                for (int k = 0; k < ao1_nroots; ++k) cand_pool[off + k] = (int)ao1_roots[k];
                ao1_cnt = ao1_nroots; ao1_data = (uint32_t)off;
            } else { ao1_cnt = 1; ao1_data = 0u; }
        }
    }
    uint32_t rflags = (uint32_t)sh1_mode | ((uint32_t)sh1_cnt << 2)
                    | ((uint32_t)ao1_mode << 6) | ((uint32_t)ao1_cnt << 8);
    info.flags = (info.flags & ~(7u << 19)) | ((uint32_t)REF1_SINGLE << 19);
    info.ref1_raw = make_uint4((uint32_t)hit1_slot, sh1_off, ao1_data, rflags);
    pix_info[pixel] = info;

    if (sh0_mode != SH_FALLBACK && ao0_mode != AO_FALLBACK && sh1_mode != SH_FALLBACK && ao1_mode != AO_FALLBACK) {
        int dst = warpAtomicAdd(&pix_counters[1], 1); q_sfast[dst] = pixel;
    } else if (sh0_mode != SH_FALLBACK && sh1_mode != SH_FALLBACK && rp.ao > 0) {
        int dst = warpAtomicAdd(&pix_counters[8], 1); q_sao_ref1[dst] = pixel;
    } else {
        int dst = warpAtomicAdd(&pix_counters[3], 1); q_strace[dst] = pixel;
    }
}

// Pass 4A: Lean Tight-Box Shadow Beam & Near-Planar AO Classifier + Router for ALL PLIST Pixels!
__global__ __launch_bounds__(CLASSIFY_BLOCK, 6)
void k_cls_plist_sh_ao(
    RenderParams rp, int n_plist, int pool_cap,
    const int* __restrict__ q_plist,
    PixelInfo* __restrict__ pix_info,
    int* __restrict__ cand_pool,
    int* __restrict__ q_pfast,
    int* __restrict__ q_pao,
    int* __restrict__ q_pshao,
    int* __restrict__ q_pmir,
    int* __restrict__ pix_counters)
{
    __shared__ uint32_t s_stk[CLS_SMEM_STACK_U32 * CLASSIFY_BLOCK];

    int idx = blockIdx.x * blockDim.x + threadIdx.x;
    if (idx >= n_plist) return;

    int pixel = __ldg(&q_plist[idx]);
    PixelInfo info = pix_info[pixel];
    uint32_t p_off = info.prim_data;
    uint32_t p_cnt = (info.flags >> 2) & 15u;
    bool has_cov = ((info.flags >> 22) & 1u) != 0u;
    float t_cover = has_cov ? info.ref1_rgb.w : 150.0f;

    int py = pixel / rp.width;
    int px = pixel - py * rp.width;
    float inv_w = 1.0f / float(rp.width);
    float inv_h = 1.0f / float(rp.height);
    float x0 = float(px) * inv_w * 2.0f - 1.0f;
    float x1 = float(px + 1) * inv_w * 2.0f - 1.0f;
    float y0 = 1.0f - float(py) * inv_h * 2.0f;
    float y1 = 1.0f - float(py + 1) * inv_h * 2.0f;

    auto make_dir = [&](float x, float y) -> float3 {
        return make_float3(rp.w.x + rp.u.x * x + rp.v.x * y,
                           rp.w.y + rp.u.y * x + rp.v.y * y,
                           rp.w.z + rp.u.z * x + rp.v.z * y);
    };
    float3 D[4];
    D[0] = normalize3(make_dir(x0, y0));
    D[1] = normalize3(make_dir(x1, y0));
    D[2] = normalize3(make_dir(x0, y1));
    D[3] = normalize3(make_dir(x1, y1));
    float3 d_cen = normalize3(make_dir(0.5f * (x0 + x1), 0.5f * (y0 + y1)));
    float min_cos = fminf(fminf(dot3(D[0], d_cen), dot3(D[1], d_cen)), fminf(dot3(D[2], d_cen), dot3(D[3], d_cen)));
    float inv_mc = (min_cos > 0.5f) ? __fdividef(1.0f, min_cos) : 2.0f;

    float3 p_sh_lo  = make_float3(1e30f, 1e30f, 1e30f), p_sh_hi  = make_float3(-1e30f, -1e30f, -1e30f);
    float3 p_ao_lo  = make_float3(1e30f, 1e30f, 1e30f), p_ao_hi  = make_float3(-1e30f, -1e30f, -1e30f);

    bool has_mir = false;
    bool any_diffuse = false;
    bool all_backlit = true;
    bool sh_box_ok = true, ao_box_ok = true;

    bool ao_n_init = false;
    float3 ao_n_ref = make_float3(0.0f, 1.0f, 0.0f);
    float ao_min_cos = 1.0f;

    if (p_cnt == 0 || p_cnt > MAX_PRIM_CAND) {
        sh_box_ok = ao_box_ok = false;
        has_mir = true;
    } else {
        for (uint32_t k = 0; k < p_cnt; ++k) {
            int slot = __ldg(&cand_pool[p_off + k]);
            int orig = __ldg(&rp.b8_tri_ids[slot]);
            float mirror = __ldg(&rp.tri_shade[orig]).w;
            bool is_mir = (mirror > 0.0f && rp.max_depth > 1);
            bool is_diff = (mirror < 1.0f);
            if (is_mir) has_mir = true;
            if (!is_diff) continue;
            any_diffuse = true;

            const TriGeom& g = rp.b8_tris[slot];
            float4 gf0 = __ldg(&g.f0);
            float4 gf1 = __ldg(&g.f1);
            float3 tn = make_float3(gf0.w, gf1.x, gf1.y);

            const Triangle& tr = rp.raw_tris[orig];
            float3 tlo_raw = make_float3(
                fminf(tr.v0[0], fminf(tr.v1[0], tr.v2[0])),
                fminf(tr.v0[1], fminf(tr.v1[1], tr.v2[1])),
                fminf(tr.v0[2], fminf(tr.v1[2], tr.v2[2])));
            float3 thi_raw = make_float3(
                fmaxf(tr.v0[0], fmaxf(tr.v1[0], tr.v2[0])),
                fmaxf(tr.v0[1], fmaxf(tr.v1[1], tr.v2[1])),
                fmaxf(tr.v0[2], fmaxf(tr.v1[2], tr.v2[2])));

            float den[4], tk[4];
            bool ok_den = true;
            float sx = rp.eye.x - gf0.x, sy = rp.eye.y - gf0.y, sz = rp.eye.z - gf0.z;
            float num = -(sx * tn.x + sy * tn.y + sz * tn.z);
            #pragma unroll
            for (int c = 0; c < 4; ++c) {
                den[c] = dot3(D[c], tn);
                if (fabsf(den[c]) < 1e-6f) ok_den = false;
                else tk[c] = __fdividef(num, den[c]);
            }
            bool same_sgn = ok_den && ((den[0] > 0 && den[1] > 0 && den[2] > 0 && den[3] > 0) ||
                                       (den[0] < 0 && den[1] < 0 && den[2] < 0 && den[3] < 0));
            bool valid_t = same_sgn && (tk[0] > 0.0f && tk[1] > 0.0f && tk[2] > 0.0f && tk[3] > 0.0f &&
                                        tk[0] < 1e5f && tk[1] < 1e5f && tk[2] < 1e5f && tk[3] < 1e5f);

            float3 nf = make_float3(0.0f, 0.0f, 0.0f);
            bool sunlit = true;
            if (same_sgn) {
                nf = (den[0] > 0.0f) ? make_float3(-tn.x, -tn.y, -tn.z) : tn;
                sunlit = (dot3(nf, rp.light) > 0.0f);
                if (!ao_n_init) { ao_n_ref = nf; ao_n_init = true; }
                else ao_min_cos = fminf(ao_min_cos, dot3(nf, ao_n_ref));
            } else {
                ao_min_cos = -1.0f;
            }
            if (sunlit) all_backlit = false;

            float ta = 0.0002f, tb = t_cover;
            if (valid_t) {
                ta = fmaxf(0.0002f, fminf(fminf(tk[0], tk[1]), fminf(tk[2], tk[3])) * min_cos - 1e-3f);
                tb = fminf(t_cover, fmaxf(fmaxf(tk[0], tk[1]), fmaxf(tk[2], tk[3])) * inv_mc + 1e-3f);
            }
            if (ta > tb) {
                if (!has_cov) { if (sunlit) sh_box_ok = false; ao_box_ok = false; }
                continue;
            }

            float3 flo = make_float3(1e30f, 1e30f, 1e30f), fhi = make_float3(-1e30f, -1e30f, -1e30f);
            #pragma unroll
            for (int c = 0; c < 4; ++c) {
                float3 pa = make_float3(fmaf(D[c].x, ta, rp.eye.x), fmaf(D[c].y, ta, rp.eye.y), fmaf(D[c].z, ta, rp.eye.z));
                float3 pb = make_float3(fmaf(D[c].x, tb, rp.eye.x), fmaf(D[c].y, tb, rp.eye.y), fmaf(D[c].z, tb, rp.eye.z));
                flo.x = fminf(flo.x, fminf(pa.x, pb.x)); flo.y = fminf(flo.y, fminf(pa.y, pb.y)); flo.z = fminf(flo.z, fminf(pa.z, pb.z));
                fhi.x = fmaxf(fhi.x, fmaxf(pa.x, pb.x)); fhi.y = fmaxf(fhi.y, fmaxf(pa.y, pb.y)); fhi.z = fmaxf(fhi.z, fmaxf(pa.z, pb.z));
            }
            float3 ilo = make_float3(fmaxf(tlo_raw.x, flo.x) - 2e-4f, fmaxf(tlo_raw.y, flo.y) - 2e-4f, fmaxf(tlo_raw.z, flo.z) - 2e-4f);
            float3 ihi = make_float3(fminf(thi_raw.x, fhi.x) + 2e-4f, fminf(thi_raw.y, fhi.y) + 2e-4f, fminf(thi_raw.z, fhi.z) + 2e-4f);
            if (ilo.x <= ihi.x && ilo.y <= ihi.y && ilo.z <= ihi.z) {
                if (same_sgn) {
                    ilo.x += nf.x * 0.001f; ilo.y += nf.y * 0.001f; ilo.z += nf.z * 0.001f;
                    ihi.x += nf.x * 0.001f; ihi.y += nf.y * 0.001f; ihi.z += nf.z * 0.001f;
                } else {
                    ilo.x -= 0.0012f; ilo.y -= 0.0012f; ilo.z -= 0.0012f;
                    ihi.x += 0.0012f; ihi.y += 0.0012f; ihi.z += 0.0012f;
                }
                if (sunlit) {
                    p_sh_lo.x = fminf(p_sh_lo.x, ilo.x); p_sh_lo.y = fminf(p_sh_lo.y, ilo.y); p_sh_lo.z = fminf(p_sh_lo.z, ilo.z);
                    p_sh_hi.x = fmaxf(p_sh_hi.x, ihi.x); p_sh_hi.y = fmaxf(p_sh_hi.y, ihi.y); p_sh_hi.z = fmaxf(p_sh_hi.z, ihi.z);
                }
                p_ao_lo.x = fminf(p_ao_lo.x, ilo.x); p_ao_lo.y = fminf(p_ao_lo.y, ilo.y); p_ao_lo.z = fminf(p_ao_lo.z, ilo.z);
                p_ao_hi.x = fmaxf(p_ao_hi.x, ihi.x); p_ao_hi.y = fmaxf(p_ao_hi.y, ihi.y); p_ao_hi.z = fmaxf(p_ao_hi.z, ihi.z);
            } else {
                if (sunlit) sh_box_ok = false;
                ao_box_ok = false;
            }
        }
    }

    ShadowMode sh_mode = SH_FALLBACK;
    int sh_slots[MAX_SH_CAND]; int sh_cnt = 0;
    if (!any_diffuse || all_backlit) {
        sh_mode = SH_DARK;
    } else if (sh_box_ok && p_sh_lo.x <= p_sh_hi.x) {
        float dx = p_sh_hi.x - p_sh_lo.x, dy = p_sh_hi.y - p_sh_lo.y, dz = p_sh_hi.z - p_sh_lo.z;
        if (dx * dx + dy * dy + dz * dz <= 1.20f * 1.20f) {
            sh_mode = query_shadow_beam_box(rp, s_stk, p_sh_lo, p_sh_hi, sh_slots, sh_cnt);
        }
    }

    AoMode ao_mode = AO_FALLBACK;
    int ao_slots[MAX_AO_CAND]; int ao_cnt = 0;
    uint32_t ao_roots[MAX_AO_ROOTS]; int ao_nroots = 1; ao_roots[0] = 0u;
    if (!any_diffuse || rp.ao == 0) {
        ao_mode = AO_OPEN;
    } else if (ao_box_ok && p_ao_lo.x <= p_ao_hi.x) {
        float dx = p_ao_hi.x - p_ao_lo.x, dy = p_ao_hi.y - p_ao_lo.y, dz = p_ao_hi.z - p_ao_lo.z;
        float d2 = dx * dx + dy * dy + dz * dz;
        if (d2 <= 1.20f * 1.20f && ao_n_init && ao_min_cos >= 0.999f) {
            ao_mode = query_ao_bounded_box(rp, s_stk, p_ao_lo, p_ao_hi, ao_n_ref, ao_roots, ao_nroots, ao_slots, ao_cnt);
        } else if (d2 <= 2.5f * 2.5f) {
            ao_mode = query_ao_sphere_root(rp, p_ao_lo, p_ao_hi, ao_roots, ao_nroots, ao_slots, ao_cnt);
        }
    }

    uint32_t sh_off = 0u, ao_data = 0u;
    if (sh_mode == SH_LIST) {
        int off = atomicReserveFast(&pix_counters[0], sh_cnt, pool_cap);
        if (off >= 0) {
            for (int k = 0; k < sh_cnt; ++k) cand_pool[off + k] = sh_slots[k];
            sh_off = (uint32_t)off;
        } else { sh_mode = SH_FALLBACK; sh_cnt = 0; }
    }
    if (ao_mode == AO_LIST) {
        int off = atomicReserveFast(&pix_counters[0], ao_cnt, pool_cap);
        if (off >= 0) {
            for (int k = 0; k < ao_cnt; ++k) cand_pool[off + k] = ao_slots[k];
            ao_data = (uint32_t)off;
        } else { ao_mode = AO_FALLBACK; ao_cnt = 1; ao_data = 0u; }
    } else if (ao_mode == AO_FALLBACK) {
        if (ao_nroots <= 1) {
            ao_cnt = 1; ao_data = ao_roots[0];
        } else {
            int off = atomicReserveFast(&pix_counters[0], ao_nroots, pool_cap);
            if (off >= 0) {
                for (int k = 0; k < ao_nroots; ++k) cand_pool[off + k] = (int)ao_roots[k];
                ao_cnt = ao_nroots; ao_data = (uint32_t)off;
            } else { ao_cnt = 1; ao_data = 0u; }
        }
    }

    info.shadow_off = sh_off;
    info.ao_data = ao_data;
    info.flags = PRIM_LIST | ((uint32_t)p_cnt << 2)
               | ((uint32_t)sh_mode << 6) | ((uint32_t)sh_cnt << 8)
               | ((uint32_t)ao_mode << 12) | ((uint32_t)ao_cnt << 14)
               | (has_cov ? (1u << 22) : 0u);
    pix_info[pixel] = info;

    if (has_mir) {
        int dst = warpAtomicAdd(&pix_counters[14], 1);
        q_pmir[dst] = pixel;
    } else if (sh_mode != SH_FALLBACK && ao_mode != AO_FALLBACK) {
        int dst = warpAtomicAdd(&pix_counters[11], 1);
        q_pfast[dst] = pixel;
    } else if (sh_mode != SH_FALLBACK && ao_mode == AO_FALLBACK) {
        int dst = warpAtomicAdd(&pix_counters[12], 1);
        q_pao[dst] = pixel;
    } else {
        int dst = warpAtomicAdd(&pix_counters[13], 1);
        q_pshao[dst] = pixel;
    }
}

// Pass 4B: Coplanar-Mirror Bounce-1 Primary Classifier for q_pmir!
// Classifies coplanar mirrors into REF1_SKY (-> pfast/pao/pshao), REF1_SINGLE / REF1_LIST (-> pmir_list), or REF1_TRACE (-> pmir_trace)
__global__ __launch_bounds__(CLASSIFY_BLOCK, 4)
void k_cls_pmir_ref1(
    RenderParams rp, int n_pmir, int pool_cap,
    const int* __restrict__ q_pmir,
    PixelInfo* __restrict__ pix_info,
    int* __restrict__ cand_pool,
    int* __restrict__ q_pfast,
    int* __restrict__ q_pao,
    int* __restrict__ q_pshao,
    int* __restrict__ q_pmir_list,
    int* __restrict__ q_pmir_trace,
    int* __restrict__ pix_counters)
{
    __shared__ uint2 s_stack[CLS_SMEM_STACK_U2 * CLASSIFY_BLOCK];

    int idx = blockIdx.x * blockDim.x + threadIdx.x;
    if (idx >= n_pmir) return;

    int pixel = __ldg(&q_pmir[idx]);
    PixelInfo info = pix_info[pixel];
    uint32_t p_off = info.prim_data;
    uint32_t p_cnt = (info.flags >> 2) & 15u;
    ShadowMode sh0_mode = (ShadowMode)((info.flags >> 6) & 3u);
    AoMode     ao0_mode = (AoMode)((info.flags >> 12) & 3u);

    bool coplanar = (p_cnt > 0 && p_cnt <= MAX_PRIM_CAND);
    int n_mir = 0;
    float3 m_v0 = make_float3(0.0f, 0.0f, 0.0f);
    float3 m_n  = make_float3(0.0f, 1.0f, 0.0f);
    int skip_m0 = -1, skip_m1 = -1;

    if (coplanar) {
        for (uint32_t k = 0; k < p_cnt; ++k) {
            int slot = __ldg(&cand_pool[p_off + k]);
            int orig = __ldg(&rp.b8_tri_ids[slot]);
            float mir = __ldg(&rp.tri_shade[orig]).w;
            if (mir <= 0.0f) continue;
            float4 gf0 = __ldg(&rp.b8_tris[slot].f0);
            float4 gf1 = __ldg(&rp.b8_tris[slot].f1);
            float3 tv0 = make_float3(gf0.x, gf0.y, gf0.z);
            float3 tn  = make_float3(gf0.w, gf1.x, gf1.y);
            if (n_mir == 0) {
                m_v0 = tv0; m_n = tn;
                skip_m0 = orig;
            } else {
                if (n_mir == 1) skip_m1 = orig;
                float sgn = (dot3(tn, m_n) >= 0.0f) ? 1.0f : -1.0f;
                if (fabsf(tn.x - sgn * m_n.x) > 2e-6f ||
                    fabsf(tn.y - sgn * m_n.y) > 2e-6f ||
                    fabsf(tn.z - sgn * m_n.z) > 2e-6f) { coplanar = false; break; }
                float pdist = (tv0.x - m_v0.x) * m_n.x + (tv0.y - m_v0.y) * m_n.y + (tv0.z - m_v0.z) * m_n.z;
                if (fabsf(pdist) > 1e-5f) { coplanar = false; break; }
            }
            ++n_mir;
        }
        if (n_mir == 0) coplanar = false;
    }

    if (!coplanar) {
        int dst = warpAtomicAdd(&pix_counters[17], 1);
        q_pmir_trace[dst] = pixel;
        return;
    }

    int py = pixel / rp.width;
    int px = pixel - py * rp.width;
    float x0 = fmaf(float(px),     rp.inv_w_2, -1.0f);
    float x1 = fmaf(float(px + 1), rp.inv_w_2, -1.0f);
    float y0 = fmaf(float(py),     -rp.inv_h_2, 1.0f);
    float y1 = fmaf(float(py + 1), -rp.inv_h_2, 1.0f);
    float xc = 0.5f * (x0 + x1);
    float yc = 0.5f * (y0 + y1);

    auto make_dir = [&](float x, float y) -> float3 {
        return make_float3(rp.w.x + rp.u.x * x + rp.v.x * y,
                           rp.w.y + rp.u.y * x + rp.v.y * y,
                           rp.w.z + rp.u.z * x + rp.v.z * y);
    };
    float3 D[4];
    D[0] = normalize3(make_dir(x0, y0));
    D[1] = normalize3(make_dir(x1, y0));
    D[2] = normalize3(make_dir(x0, y1));
    D[3] = normalize3(make_dir(x1, y1));
    float3 d_cen = normalize3(make_dir(xc, yc));

    float sx = rp.eye.x - m_v0.x, sy = rp.eye.y - m_v0.y, sz = rp.eye.z - m_v0.z;
    float num = -(sx * m_n.x + sy * m_n.y + sz * m_n.z);
    float den[4], t[4];
    bool plane_ok = true;
    #pragma unroll
    for (int k = 0; k < 4; ++k) {
        den[k] = dot3(D[k], m_n);
        if (fabsf(den[k]) < 1e-5f) plane_ok = false;
        else t[k] = __fdividef(num, den[k]);
    }
    if (plane_ok) {
        bool same_s = (den[0] > 0.0f && den[1] > 0.0f && den[2] > 0.0f && den[3] > 0.0f) ||
                      (den[0] < 0.0f && den[1] < 0.0f && den[2] < 0.0f && den[3] < 0.0f);
        if (!same_s) plane_ok = false;
        #pragma unroll
        for (int k = 0; k < 4; ++k) if (!(t[k] > 0.0003f && t[k] < 1e5f)) plane_ok = false;
    }
    float den_c = dot3(d_cen, m_n);
    if (!plane_ok || fabsf(den_c) < 1e-5f) {
        int dst = warpAtomicAdd(&pix_counters[17], 1);
        q_pmir_trace[dst] = pixel;
        return;
    }

    float3 nf = (den[0] > 0.0f) ? make_float3(-m_n.x, -m_n.y, -m_n.z) : m_n;
    float plane_dist = (m_v0.x - rp.eye.x) * nf.x + (m_v0.y - rp.eye.y) * nf.y + (m_v0.z - rp.eye.z) * nf.z;
    float shift = 2.0f * plane_dist + 0.001f;
    float3 eye1 = make_float3(rp.eye.x + nf.x * shift, rp.eye.y + nf.y * shift, rp.eye.z + nf.z * shift);

    float3 R[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) R[k] = reflect3(D[k], nf);
    float3 r_cen = reflect3(d_cen, nf);

    float3 RN[4]; float r_min_dot[4]; float r_min_cos;
    if (!build_frustum_planes(R, r_cen, RN, r_min_dot, r_min_cos)) {
        int dst = warpAtomicAdd(&pix_counters[17], 1);
        q_pmir_trace[dst] = pixel;
        return;
    }

    float inv_r_min_cos = __fdividef(1.0f, r_min_cos);
    float t_cen = __fdividef(num, den_c);
    float3 p_cen = make_float3(fmaf(d_cen.x, t_cen, rp.eye.x) + nf.x * 0.001f,
                               fmaf(d_cen.y, t_cen, rp.eye.y) + nf.y * 0.001f,
                               fmaf(d_cen.z, t_cen, rp.eye.z) + nf.z * 0.001f);
    float hit1_s = 1e20f;
    int hit1_slot = traverse_bvh8_closest<CLASSIFY_BLOCK, CLS_SMEM_STACK_U2>(rp.b8_nodes, rp.b8_tris, s_stack, p_cen, r_cen, hit1_s);

    float t1_min[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) t1_min[k] = t[k] + 0.0002f;
    float near1 = fminf(fminf(t[0], t[1]), fminf(t[2], t[3])) * r_min_cos - 1e-3f;

    bool cov1 = false;
    int orig1 = -1;
    float t1[4] = {1e6f, 1e6f, 1e6f, 1e6f};
    if (hit1_slot >= 0) {
        orig1 = __ldg(&rp.b8_tri_ids[hit1_slot]);
        const TriGeom& g1 = rp.b8_tris[hit1_slot];
        float u1[4], v1[4], den1[4];
        cov1 = true;
        #pragma unroll
        for (int k = 0; k < 4; ++k) {
            if (!eval_tri_plane(g1, eye1, R[k], t1[k], u1[k], v1[k], den1[k])) cov1 = false;
        }
        if (cov1) {
            bool sgn1 = (den1[0] > 0.0f && den1[1] > 0.0f && den1[2] > 0.0f && den1[3] > 0.0f) ||
                        (den1[0] < 0.0f && den1[1] < 0.0f && den1[2] < 0.0f && den1[3] < 0.0f);
            cov1 = sgn1;
            #pragma unroll
            for (int k = 0; k < 4; ++k) {
                if (!(t1[k] > t[k] + 0.0004f && t1[k] < 1e5f && u1[k] >= 1e-5f && v1[k] >= 1e-5f && (u1[k] + v1[k]) <= (1.0f - 1e-5f))) cov1 = false;
            }
        }
    }

    float far1 = cov1 ? fminf(fmaxf(fmaxf(t1[0], t1[1]), fmaxf(t1[2], t1[3])) * inv_r_min_cos + 2e-3f, 300.0f) : 300.0f;
    float rslack[4];
    #pragma unroll
    for (int k = 0; k < 4; ++k) rslack[k] = far1 * (fminf(0.0f, r_min_dot[k]) - 1e-5f) - 1e-4f;

    int c1_slots[MAX_REF1_CAND], c1_origs[MAX_REF1_CAND];
    int max_c1 = cov1 ? (MAX_REF1_CAND - 1) : MAX_REF1_CAND;
    int sk1 = (skip_m1 >= 0) ? skip_m1 : (cov1 ? orig1 : -1);
    int sk2 = (skip_m1 >= 0 && cov1) ? orig1 : -1;
    int nc1 = query_frustum_candidates(rp, s_stack, eye1, R, RN, rslack, r_cen, near1, far1, t1_min, t1, cov1, skip_m0, sk1, sk2, max_c1, c1_slots, c1_origs);

    if (hit1_slot < 0 && nc1 == 0) {
        info.flags = (info.flags & ~(7u << 19)) | ((uint32_t)REF1_SKY << 19);
        pix_info[pixel] = info;
#ifdef PROFILE_PHASES
        warpAtomicAdd(&pix_counters[18], 1);
#endif
        if (sh0_mode != SH_FALLBACK && ao0_mode != AO_FALLBACK) {
            int dst = warpAtomicAdd(&pix_counters[11], 1);
            q_pfast[dst] = pixel;
        } else if (sh0_mode != SH_FALLBACK && ao0_mode == AO_FALLBACK) {
            int dst = warpAtomicAdd(&pix_counters[12], 1);
            q_pao[dst] = pixel;
        } else {
            int dst = warpAtomicAdd(&pix_counters[13], 1);
            q_pshao[dst] = pixel;
        }
        return;
    }

    if (cov1 && nc1 == 0) {
        info.flags = (info.flags & ~(7u << 19)) | ((uint32_t)REF1_SINGLE << 19);
        info.ref1_raw = make_uint4((uint32_t)hit1_slot, 0u, 0u, 0u);
        pix_info[pixel] = info;
#ifdef PROFILE_PHASES
        warpAtomicAdd(&pix_counters[19], 1);
#endif
        int dst = warpAtomicAdd(&pix_counters[16], 1);
        q_pmir_list[dst] = pixel;
        return;
    }

    if ((cov1 && nc1 > 0) || (!cov1 && nc1 > 0)) {
        int base_k = cov1 ? 1 : 0;
        int total1 = base_k + nc1;
        int off = atomicReserveFast(&pix_counters[0], total1, pool_cap);
        if (off >= 0) {
            if (cov1) cand_pool[off] = hit1_slot;
            for (int k = 0; k < nc1; ++k) cand_pool[off + base_k + k] = c1_slots[k];
            info.flags = (info.flags & ~(7u << 19)) | ((uint32_t)REF1_LIST << 19);
            info.ref1_raw = make_uint4((uint32_t)off, (uint32_t)total1, 0u, 0u);
            pix_info[pixel] = info;
            int dst = warpAtomicAdd(&pix_counters[16], 1);
            q_pmir_list[dst] = pixel;
            return;
        }
    }

    int dst = warpAtomicAdd(&pix_counters[17], 1);
    q_pmir_trace[dst] = pixel;
}

// ---------- Warp Segmented Accumulation ----------

__device__ __forceinline__ void warp_accumulate_rgb(int pixel, float3 res, float inv_spp, float* __restrict__ out_rgb) {
    int lane = threadIdx.x & 31;
    #pragma unroll
    for (int off = 1; off < 32; off <<= 1) {
        int other_pix = __shfl_down_sync(0xFFFFFFFFu, pixel, off);
        float rx = __shfl_down_sync(0xFFFFFFFFu, res.x, off);
        float ry = __shfl_down_sync(0xFFFFFFFFu, res.y, off);
        float rz = __shfl_down_sync(0xFFFFFFFFu, res.z, off);
        if (lane + off < 32 && pixel >= 0 && other_pix == pixel) {
            res.x += rx; res.y += ry; res.z += rz;
        }
    }
    int prev_pix = __shfl_up_sync(0xFFFFFFFFu, pixel, 1);
    if (pixel >= 0 && (lane == 0 || prev_pix != pixel)) {
        atomicAdd(&out_rgb[3 * pixel + 0], res.x * inv_spp);
        atomicAdd(&out_rgb[3 * pixel + 1], res.y * inv_spp);
        atomicAdd(&out_rgb[3 * pixel + 2], res.z * inv_spp);
    }
}

// Arbitrary-order exact warp RGB accumulation via native sm_89 __match_any_sync!
__device__ __forceinline__ void warp_accumulate_rgb_match(int pixel, float3 val, float* __restrict__ out_rgb) {
    unsigned active = __activemask();
    bool has = (pixel >= 0) && (val.x != 0.0f || val.y != 0.0f || val.z != 0.0f);
    unsigned valid = __ballot_sync(active, has);
    if (!has) return;
    unsigned m = __match_any_sync(valid, pixel);
    int lane = threadIdx.x & 31;
    int leader = __ffs(m) - 1;
    int cnt = __popc(m);
    if (cnt > 1) {
        unsigned expected = (cnt == 32) ? 0xFFFFFFFFu : (((1u << cnt) - 1u) << leader);
        if (m == expected) {
            #pragma unroll
            for (int d = 16; d >= 1; d >>= 1) {
                float ox = __shfl_down_sync(m, val.x, d);
                float oy = __shfl_down_sync(m, val.y, d);
                float oz = __shfl_down_sync(m, val.z, d);
                if (lane + d < leader + cnt) { val.x += ox; val.y += oy; val.z += oz; }
            }
        } else {
            float sx = val.x, sy = val.y, sz = val.z;
            for (unsigned rem = m & ~(1u << leader); rem; rem &= rem - 1u) {
                int src = __ffs(rem) - 1;
                float ox = __shfl_sync(m, val.x, src);
                float oy = __shfl_sync(m, val.y, src);
                float oz = __shfl_sync(m, val.z, src);
                if (lane == leader) { sx += ox; sy += oy; sz += oz; }
            }
            val.x = sx; val.y = sy; val.z = sz;
        }
    }
    if (lane == leader) {
        atomicAdd(&out_rgb[3 * pixel + 0], val.x);
        atomicAdd(&out_rgb[3 * pixel + 1], val.y);
        atomicAdd(&out_rgb[3 * pixel + 2], val.z);
    }
}

// ---------- Shared Reflection Bounce Loop ----------

template<int BLOCK_SZ>
__device__ __forceinline__ void trace_bounces(
    const RenderParams& rp,
    uint2* __restrict__ s_stack,
    uint32_t cam_key,
    float3 ro, float3 rd, float through, int start_depth,
    float3& res)
{
    for (int depth = start_depth; depth < rp.max_depth; ++depth) {
        float hit_t = 1e20f;
        int hit_slot = traverse_bvh8_closest<BLOCK_SZ>(rp.b8_nodes, rp.b8_tris, s_stack, ro, rd, hit_t);
        if (hit_slot < 0) {
            float3 sk = sky_color(rd);
            res.x += through * sk.x; res.y += through * sk.y; res.z += through * sk.z;
            break;
        }

        float4 gf0 = __ldg(&rp.b8_tris[hit_slot].f0);
        float4 gf1 = __ldg(&rp.b8_tris[hit_slot].f1);
        float3 n = make_float3(gf0.w, gf1.x, gf1.y);
        float ndotd = dot3(n, rd);
        if (ndotd > 0.0f) { n = make_float3(-n.x, -n.y, -n.z); ndotd = -ndotd; }

        int orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);
        float4 sh = __ldg(&rp.tri_shade[orig_id]);
        float mirror = sh.w;

        float3 p = make_float3(
            fmaf(rd.x, hit_t, ro.x) + n.x * 0.001f,
            fmaf(rd.y, hit_t, ro.y) + n.y * 0.001f,
            fmaf(rd.z, hit_t, ro.z) + n.z * 0.001f);

        if (mirror < 1.0f) {
            float cosine = dot3(n, rp.light);
            float visible = 0.0f;
            if (cosine > 0.0f) {
                visible = traverse_bvh8_shadow<BLOCK_SZ>(rp, s_stack, p) ? 0.0f : 1.0f;
            } else {
                cosine = 0.0f;
            }

            float ambient = 1.0f;
            if (rp.ao > 0) {
                float3 tx;
                if (fabsf(n.z) < 0.8f) {
                    float inv = rsqrtf(n.x * n.x + n.y * n.y);
                    tx = make_float3(-n.y * inv, n.x * inv, 0.0f);
                } else {
                    float inv = rsqrtf(n.x * n.x + n.z * n.z);
                    tx = make_float3(n.z * inv, 0.0f, -n.x * inv);
                }
                float3 ty = cross3(n, tx);

                int open = 0;
                uint32_t ao_base = cam_key + uint32_t(depth) * 0xc2b2ae35u;
                for (int a = 0; a < rp.ao; ++a) {
                    uint32_t key = ao_base + uint32_t(a) * 0x27d4eb2du;
                    float ax = 2.0f * sample_f(key ^ 0x68bc21ebu) - 1.0f;
                    float ay = 2.0f * sample_f(key ^ 0x02e5be93u) - 1.0f;
                    float az = 0.25f + 0.75f * sample_f(key ^ 0x967a889bu);
                    float3 adir = normalize3(make_float3(
                        tx.x * ax + ty.x * ay + n.x * az,
                        tx.y * ax + ty.y * ay + n.y * az,
                        tx.z * ax + ty.z * ay + n.z * az));
                    open += !traverse_bvh8_any<BLOCK_SZ>(rp.b8_nodes, rp.b8_tris, s_stack, p, adir, rp.ao_radius);
                }
                ambient = float(open) / float(rp.ao);
            }

            float val = (0.08f + 0.20f * ambient + 0.72f * cosine * visible) * (1.0f - mirror) * through;
            res.x += val * sh.x; res.y += val * sh.y; res.z += val * sh.z;
        }

        if (mirror == 0.0f || depth + 1 >= rp.max_depth) break;
        through *= mirror;
        ro = p;
        float k2 = 2.0f * ndotd;
        rd = normalize3(make_float3(rd.x - n.x * k2, rd.y - n.y * k2, rd.z - n.z * k2));
    }
}

// ---------- Bucket 1A: ZERO-BVH Fast Single-Triangle Kernel ----------

__global__ __launch_bounds__(256, 6)
void k_shade_sfast(
    RenderParams rp,
    const int* __restrict__ q_sfast,
    const PixelInfo* __restrict__ pix_info,
    const int* __restrict__ cand_pool,
    int offset, int end,
    float* __restrict__ out_rgb)
{
    int idx = offset + blockIdx.x * blockDim.x + threadIdx.x;
    int pixel = -1;
    float3 res = make_float3(0.0f, 0.0f, 0.0f);

    if (idx < end) {
        int q_i = idx / rp.spp;
        int sid = idx - q_i * rp.spp;
        pixel = __ldg(&q_sfast[q_i]);
        int py = pixel / rp.width;
        int px = pixel - py * rp.width;

        PixelInfo info = pix_info[pixel];
        int hit_slot = (int)info.prim_data;
        uint32_t sh_mode   = (info.flags >> 6) & 3u;
        uint32_t sh_cnt    = (info.flags >> 8) & 15u;
        uint32_t ao_mode   = (info.flags >> 12) & 3u;
        uint32_t ao_cnt    = (info.flags >> 14) & 31u;
        uint32_t ref1_mode = (info.flags >> 19) & 7u;

        uint32_t cam_key = rp.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
        float cx = fmaf(float(px) + sample_f(cam_key), rp.inv_w_2, -1.0f);
        float cy = fmaf(float(py) + sample_f(cam_key ^ 0xa511e9b3u), -rp.inv_h_2, 1.0f);
        float3 rd = normalize3(make_float3(
            rp.w.x + rp.u.x * cx + rp.v.x * cy,
            rp.w.y + rp.u.y * cx + rp.v.y * cy,
            rp.w.z + rp.u.z * cx + rp.v.z * cy));

        float4 gf0 = __ldg(&rp.b8_tris[hit_slot].f0);
        float4 gf1 = __ldg(&rp.b8_tris[hit_slot].f1);
        float3 n = make_float3(gf0.w, gf1.x, gf1.y);
        float denom = dot3(n, rd);
        float hit_t = __fdividef(-((rp.eye.x - gf0.x) * n.x + (rp.eye.y - gf0.y) * n.y + (rp.eye.z - gf0.z) * n.z), denom);
        float ndotd = denom;
        if (ndotd > 0.0f) { n = make_float3(-n.x, -n.y, -n.z); ndotd = -ndotd; }

        int orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);
        float4 sh = __ldg(&rp.tri_shade[orig_id]);
        float mirror = sh.w;

        float3 p = make_float3(
            fmaf(rd.x, hit_t, rp.eye.x) + n.x * 0.001f,
            fmaf(rd.y, hit_t, rp.eye.y) + n.y * 0.001f,
            fmaf(rd.z, hit_t, rp.eye.z) + n.z * 0.001f);

        if (mirror < 1.0f) {
            float cosine = fmaxf(0.0f, dot3(n, rp.light));
            float visible = (sh_mode == SH_LIT) ? 1.0f : 0.0f;
            if (sh_mode == SH_LIST) {
                bool blocked = false;
                for (uint32_t k = 0; k < sh_cnt; ++k) {
                    int bslot = __ldg(&cand_pool[info.shadow_off + k]);
                    float bt;
                    if (intersect_tri_geom(rp.b8_tris[bslot], p, rp.light, 1e6f, bt)) { blocked = true; break; }
                }
                visible = blocked ? 0.0f : 1.0f;
            }

            float ambient = 1.0f;
            if (rp.ao > 0 && ao_mode == AO_LIST) {
                float3 tx;
                if (fabsf(n.z) < 0.8f) {
                    float inv = rsqrtf(n.x * n.x + n.y * n.y);
                    tx = make_float3(-n.y * inv, n.x * inv, 0.0f);
                } else {
                    float inv = rsqrtf(n.x * n.x + n.z * n.z);
                    tx = make_float3(n.z * inv, 0.0f, -n.x * inv);
                }
                float3 ty = cross3(n, tx);

                int open = 0;
                for (int a = 0; a < rp.ao; ++a) {
                    uint32_t key = cam_key + uint32_t(a) * 0x27d4eb2du;
                    float ax = 2.0f * sample_f(key ^ 0x68bc21ebu) - 1.0f;
                    float ay = 2.0f * sample_f(key ^ 0x02e5be93u) - 1.0f;
                    float az = 0.25f + 0.75f * sample_f(key ^ 0x967a889bu);
                    float3 adir = normalize3(make_float3(
                        tx.x * ax + ty.x * ay + n.x * az,
                        tx.y * ax + ty.y * ay + n.y * az,
                        tx.z * ax + ty.z * ay + n.z * az));
                    bool blocked = false;
                    for (uint32_t k = 0; k < ao_cnt; ++k) {
                        int bslot = __ldg(&cand_pool[info.ao_data + k]);
                        float bt;
                        if (intersect_tri_geom(rp.b8_tris[bslot], p, adir, rp.ao_radius, bt)) { blocked = true; break; }
                    }
                    open += !blocked;
                }
                ambient = float(open) / float(rp.ao);
            }

            float val = (0.08f + 0.20f * ambient + 0.72f * cosine * visible) * (1.0f - mirror);
            res.x = val * sh.x; res.y = val * sh.y; res.z = val * sh.z;
        }

        if (mirror > 0.0f && rp.max_depth > 1) {
            if (ref1_mode == REF1_SKY) {
                float k2 = 2.0f * ndotd;
                float3 rdir = normalize3(make_float3(rd.x - n.x * k2, rd.y - n.y * k2, rd.z - n.z * k2));
                float3 sk = sky_color(rdir);
                res.x += mirror * sk.x; res.y += mirror * sk.y; res.z += mirror * sk.z;
            } else if (ref1_mode == REF1_CONST) {
                res.x += info.ref1_rgb.x; res.y += info.ref1_rgb.y; res.z += info.ref1_rgb.z;
            } else if (ref1_mode == REF1_SINGLE) {
                float k2 = 2.0f * ndotd;
                float3 rdir = normalize3(make_float3(rd.x - n.x * k2, rd.y - n.y * k2, rd.z - n.z * k2));
                int r1_slot = (int)info.ref1_raw.x;
                uint32_t r1_sh_off = info.ref1_raw.y;
                uint32_t r1_ao_data = info.ref1_raw.z;
                uint32_t rf = info.ref1_raw.w;
                uint32_t sh1_mode = rf & 3u, sh1_cnt = (rf >> 2) & 15u;
                uint32_t ao1_mode = (rf >> 6) & 3u, ao1_cnt = (rf >> 8) & 31u;

                float4 g1f0 = __ldg(&rp.b8_tris[r1_slot].f0);
                float4 g1f1 = __ldg(&rp.b8_tris[r1_slot].f1);
                float3 n1 = make_float3(g1f0.w, g1f1.x, g1f1.y);
                float d1 = dot3(n1, rdir);
                float t1 = __fdividef(-((p.x - g1f0.x) * n1.x + (p.y - g1f0.y) * n1.y + (p.z - g1f0.z) * n1.z), d1);
                if (d1 > 0.0f) n1 = make_float3(-n1.x, -n1.y, -n1.z);
                float3 p1 = make_float3(fmaf(rdir.x, t1, p.x) + n1.x * 0.001f,
                                        fmaf(rdir.y, t1, p.y) + n1.y * 0.001f,
                                        fmaf(rdir.z, t1, p.z) + n1.z * 0.001f);

                float cos1 = fmaxf(0.0f, dot3(n1, rp.light));
                float vis1 = (sh1_mode == SH_LIT) ? 1.0f : 0.0f;
                if (sh1_mode == SH_LIST) {
                    bool blk = false;
                    for (uint32_t k = 0; k < sh1_cnt; ++k) {
                        int bslot = __ldg(&cand_pool[r1_sh_off + k]);
                        float bt;
                        if (intersect_tri_geom(rp.b8_tris[bslot], p1, rp.light, 1e6f, bt)) { blk = true; break; }
                    }
                    vis1 = blk ? 0.0f : 1.0f;
                }
                float amb1 = 1.0f;
                if (rp.ao > 0 && ao1_mode == AO_LIST) {
                    float3 tx1;
                    if (fabsf(n1.z) < 0.8f) { float inv = rsqrtf(n1.x*n1.x + n1.y*n1.y); tx1 = make_float3(-n1.y*inv, n1.x*inv, 0.0f); }
                    else { float inv = rsqrtf(n1.x*n1.x + n1.z*n1.z); tx1 = make_float3(n1.z*inv, 0.0f, -n1.x*inv); }
                    float3 ty1 = cross3(n1, tx1);
                    int open1 = 0;
                    uint32_t ao_base1 = cam_key + 0xc2b2ae35u;
                    for (int a = 0; a < rp.ao; ++a) {
                        uint32_t key = ao_base1 + uint32_t(a) * 0x27d4eb2du;
                        float ax = 2.0f * sample_f(key ^ 0x68bc21ebu) - 1.0f;
                        float ay = 2.0f * sample_f(key ^ 0x02e5be93u) - 1.0f;
                        float az = 0.25f + 0.75f * sample_f(key ^ 0x967a889bu);
                        float3 adir = normalize3(make_float3(tx1.x*ax + ty1.x*ay + n1.x*az, tx1.y*ax + ty1.y*ay + n1.y*az, tx1.z*ax + ty1.z*ay + n1.z*az));
                        bool blk = false;
                        for (uint32_t k = 0; k < ao1_cnt; ++k) {
                            int bslot = __ldg(&cand_pool[r1_ao_data + k]);
                            float bt;
                            if (intersect_tri_geom(rp.b8_tris[bslot], p1, adir, rp.ao_radius, bt)) { blk = true; break; }
                        }
                        open1 += !blk;
                    }
                    amb1 = float(open1) / float(rp.ao);
                }
                int orig1 = __ldg(&rp.b8_tri_ids[r1_slot]);
                float4 sh1 = __ldg(&rp.tri_shade[orig1]);
                float val1 = (0.08f + 0.20f * amb1 + 0.72f * cos1 * vis1) * mirror;
                res.x += val1 * sh1.x; res.y += val1 * sh1.y; res.z += val1 * sh1.z;
            }
        }
    }

    warp_accumulate_rgb(pixel, res, rp.inv_spp, out_rgb);
}

// ---------- Bucket 1B: Ultra-Fast Direction-Sorted AO-Only Single-Triangle Kernel! ----------
// Every block of 128 threads processes 128 AO rays from consecutive (q_sao, sid, a),
// sorts all 128 AO rays into 16 directional cones in shared memory, traces ONLY any-hit BVH8
// in coherent lockstep warps (ZERO closest-hit/reflection bloat!), and accumulates directly!

static constexpr int AO_BLOCK = 128;
static constexpr int SAO_TILE_BLOCK = 128;
static constexpr int SAO_TILE_MAX_PIX = 9;
static constexpr int SAO_TILE_MAX_RAYS = 512;
static constexpr int REFILL_SMEM_STACK = 6; // 6 * 128 * 8 = 6144 B -> 7 blks/SM (58% occ), 72 regs, ZERO spills, 68 KB L1!

struct SaoPixCache {
    float3 n, tx, ty;
    float  num;
    int    px, py, pixel;
    uint32_t ao_root;
    float3 base_rgb;
    float3 ao_rgb;
    float  mirror;
    float  sh_scale; // 0.72 * cosine * (1 - mirror)
    uint32_t sh_off;
    uint32_t flags;  // bits 0..1: sh_mode, 2..5: sh_cnt, 6..8: ref1_mode
};

// Bucket 1B (Fast Path, spp*ao <= 512): Zero-Spill 9-Pixel / 512-Ray 24-Cone Warp-Refill AO Kernel!
__global__ __launch_bounds__(SAO_TILE_BLOCK, 7)
void k_shade_sao_refill(
    RenderParams rp,
    const int* __restrict__ q_sao,
    const PixelInfo* __restrict__ pix_info,
    const int* __restrict__ cand_pool,
    int n_sao, int pix_per_blk,
    float* __restrict__ out_rgb)
{
    __shared__ union {
        uint2 s_stack[REFILL_SMEM_STACK * SAO_TILE_BLOCK];
        struct {
            uint8_t  bin[SAO_TILE_MAX_RAYS];
            uint16_t slot[SAO_TILE_MAX_RAYS];
            int      bin_cnt[24];
            int      bin_off[24];
        } prep;
    } sm;
    __shared__ SaoPixCache s_pix[SAO_TILE_MAX_PIX];
    __shared__ uint16_t s_sorted_ray[SAO_TILE_MAX_RAYS];
    __shared__ int      s_pix_open[SAO_TILE_MAX_PIX];
    __shared__ float3   s_pix_extra[SAO_TILE_MAX_PIX];
    __shared__ int      s_next_ray;

    const int tid = threadIdx.x;
    const int blk_pix_start = blockIdx.x * pix_per_blk;
    const int n_p = min(pix_per_blk, n_sao - blk_pix_start);
    if (n_p <= 0) return;

    if (tid < 24) sm.prep.bin_cnt[tid] = 0;
    if (tid < SAO_TILE_MAX_PIX) {
        s_pix_open[tid] = 0;
        s_pix_extra[tid] = make_float3(0.0f, 0.0f, 0.0f);
    }
    if (tid == 0) s_next_ray = 0;

    float inv_w = 1.0f / float(rp.width);
    float inv_h = 1.0f / float(rp.height);

    // Load <= 32 pixels ONCE into SMEM (56x amortization of all global geometry/shading loads!)
    if (tid < n_p) {
        int pixel = __ldg(&q_sao[blk_pix_start + tid]);
        int py = pixel / rp.width;
        int px = pixel - py * rp.width;
        PixelInfo info = pix_info[pixel];
        int hit_slot = (int)info.prim_data;

        float4 gf0 = __ldg(&rp.b8_tris[hit_slot].f0);
        float4 gf1 = __ldg(&rp.b8_tris[hit_slot].f1);
        float3 n = make_float3(gf0.w, gf1.x, gf1.y);

        float xc = (float(px) + 0.5f) * inv_w * 2.0f - 1.0f;
        float yc = 1.0f - (float(py) + 0.5f) * inv_h * 2.0f;
        float3 dc = make_float3(rp.w.x + rp.u.x * xc + rp.v.x * yc,
                                rp.w.y + rp.u.y * xc + rp.v.y * yc,
                                rp.w.z + rp.u.z * xc + rp.v.z * yc);
        if (dot3(n, dc) > 0.0f) n = make_float3(-n.x, -n.y, -n.z);

        float3 tx;
        if (fabsf(n.z) < 0.8f) {
            float inv = rsqrtf(n.x * n.x + n.y * n.y);
            tx = make_float3(-n.y * inv, n.x * inv, 0.0f);
        } else {
            float inv = rsqrtf(n.x * n.x + n.z * n.z);
            tx = make_float3(n.z * inv, 0.0f, -n.x * inv);
        }
        float3 ty = cross3(n, tx);

        int orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);
        float4 sh = __ldg(&rp.tri_shade[orig_id]);
        float mirror = sh.w;
        uint32_t sh_mode = (info.flags >> 6) & 3u;
        uint32_t sh_cnt  = (info.flags >> 8) & 15u;
        uint32_t ao_cnt  = (info.flags >> 14) & 31u;
        uint32_t ref1_mode = (info.flags >> 19) & 7u;

        float cosine = fmaxf(0.0f, dot3(n, rp.light));
        float vis_const = (sh_mode == SH_LIT) ? 1.0f : 0.0f;
        float val_const = (0.08f + (sh_mode == SH_LIST ? 0.0f : 0.72f * cosine * vis_const)) * (1.0f - mirror);
        float3 base_rgb = make_float3(val_const * sh.x, val_const * sh.y, val_const * sh.z);
        if (mirror > 0.0f && rp.max_depth > 1 && ref1_mode == REF1_CONST) {
            base_rgb.x += info.ref1_rgb.x; base_rgb.y += info.ref1_rgb.y; base_rgb.z += info.ref1_rgb.z;
        }
        float w_ao = 0.20f * (1.0f - mirror) / float(rp.spp * rp.ao);

        SaoPixCache pc;
        pc.n = n; pc.tx = tx; pc.ty = ty;
        pc.num = -((rp.eye.x - gf0.x) * n.x + (rp.eye.y - gf0.y) * n.y + (rp.eye.z - gf0.z) * n.z);
        pc.px = px; pc.py = py; pc.pixel = pixel;
        pc.ao_root = (ao_cnt << 28) | (info.ao_data & 0x0FFFFFFFu);
        pc.base_rgb = base_rgb;
        pc.ao_rgb = make_float3(w_ao * sh.x, w_ao * sh.y, w_ao * sh.z);
        pc.mirror = mirror;
        pc.sh_scale = 0.72f * cosine * (1.0f - mirror);
        pc.sh_off = info.shadow_off;
        pc.flags = sh_mode | (sh_cnt << 2) | (ref1_mode << 6);
        s_pix[tid] = pc;
    }
    __syncthreads();

    const int rays_per_pix = rp.spp * rp.ao;
    const int total_rays = n_p * rays_per_pix;

    // Binning pass: classify all <= 1792 rays into 24 tight direction cones (~75 rays/cone!) + handle SH_LIST / REF1_SKY
    for (int r = tid; r < total_rays; r += SAO_TILE_BLOCK) {
        int lp = r / rays_per_pix;
        int r_in_p = r - lp * rays_per_pix;
        int sid = (rp.ao == 1) ? r_in_p : (r_in_p / rp.ao);
        int a_idx = (rp.ao == 1) ? 0 : (r_in_p - sid * rp.ao);
        const SaoPixCache& pc = s_pix[lp];

        uint32_t cam_key = rp.seed + uint32_t(pc.pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
        uint32_t akey = cam_key + uint32_t(a_idx) * 0x27d4eb2du;
        float ax = 2.0f * sample_f(akey ^ 0x68bc21ebu) - 1.0f;
        float ay = 2.0f * sample_f(akey ^ 0x02e5be93u) - 1.0f;
        float az = 0.25f + 0.75f * sample_f(akey ^ 0x967a889bu);
        float3 d = make_float3(
            pc.tx.x * ax + pc.ty.x * ay + pc.n.x * az,
            pc.tx.y * ax + pc.ty.y * ay + pc.n.y * az,
            pc.tx.z * ax + pc.ty.z * ay + pc.n.z * az);

        float adx = fabsf(d.x), ady = fabsf(d.y), adz = fabsf(d.z);
        int dom = (adx >= ady && adx >= adz) ? 0 : ((ady >= adz) ? 1 : 2);
        int bin = (((d.x < 0.0f) ? 1 : 0) | ((d.y < 0.0f) ? 2 : 0) | ((d.z < 0.0f) ? 4 : 0)) * 3 + dom;
        int sl = atomicAdd(&sm.prep.bin_cnt[bin], 1);
        sm.prep.bin[r] = (uint8_t)bin;
        sm.prep.slot[r] = (uint16_t)sl;

        if (a_idx == 0) {
            uint32_t sh_mode = pc.flags & 3u;
            uint32_t ref1_mode = (pc.flags >> 6) & 7u;
            if (sh_mode == SH_LIST || (pc.mirror > 0.0f && rp.max_depth > 1 && ref1_mode == REF1_SKY)) {
                float cx = __fdividef(float(pc.px) + sample_f(cam_key), float(rp.width)) * 2.0f - 1.0f;
                float cy = 1.0f - __fdividef(float(pc.py) + sample_f(cam_key ^ 0xa511e9b3u), float(rp.height)) * 2.0f;
                float3 rd_cam = normalize3(make_float3(
                    rp.w.x + rp.u.x * cx + rp.v.x * cy,
                    rp.w.y + rp.u.y * cx + rp.v.y * cy,
                    rp.w.z + rp.u.z * cx + rp.v.z * cy));
                float3 add = make_float3(0.0f, 0.0f, 0.0f);
                if (sh_mode == SH_LIST) {
                    float denom = dot3(pc.n, rd_cam);
                    float ht = __fdividef(pc.num, denom);
                    float3 p = make_float3(fmaf(rd_cam.x, ht, rp.eye.x) + pc.n.x * 0.001f,
                                           fmaf(rd_cam.y, ht, rp.eye.y) + pc.n.y * 0.001f,
                                           fmaf(rd_cam.z, ht, rp.eye.z) + pc.n.z * 0.001f);
                    uint32_t sh_cnt = (pc.flags >> 2) & 15u;
                    bool blk = false;
                    for (uint32_t k = 0; k < sh_cnt; ++k) {
                        int bslot = __ldg(&cand_pool[pc.sh_off + k]);
                        float bt;
                        if (intersect_tri_geom(rp.b8_tris[bslot], p, rp.light, 1e6f, bt)) { blk = true; break; }
                    }
                    if (!blk) {
                        float inv_s = pc.sh_scale / (0.20f * (1.0f - pc.mirror) / float(rp.ao));
                        add.x += pc.ao_rgb.x * inv_s;
                        add.y += pc.ao_rgb.y * inv_s;
                        add.z += pc.ao_rgb.z * inv_s;
                    }
                }
                if (pc.mirror > 0.0f && rp.max_depth > 1 && ref1_mode == REF1_SKY) {
                    float k2 = 2.0f * dot3(rd_cam, pc.n);
                    float3 rdir = normalize3(make_float3(rd_cam.x - pc.n.x * k2, rd_cam.y - pc.n.y * k2, rd_cam.z - pc.n.z * k2));
                    float3 sk = sky_color(rdir);
                    float s_m = pc.mirror / float(rp.spp);
                    add.x += sk.x * s_m; add.y += sk.y * s_m; add.z += sk.z * s_m;
                }
                if (add.x != 0.0f) atomicAdd(&s_pix_extra[lp].x, add.x);
                if (add.y != 0.0f) atomicAdd(&s_pix_extra[lp].y, add.y);
                if (add.z != 0.0f) atomicAdd(&s_pix_extra[lp].z, add.z);
            }
        }
    }
    __syncthreads();

    if (tid == 0) {
        int sum = 0;
        for (int b = 0; b < 24; ++b) {
            sm.prep.bin_off[b] = sum;
            sum += sm.prep.bin_cnt[b];
        }
    }
    __syncthreads();

    for (int r = tid; r < total_rays; r += SAO_TILE_BLOCK) {
        int lp = r / rays_per_pix;
        int r_in_p = r - lp * rays_per_pix;
        int dst = sm.prep.bin_off[sm.prep.bin[r]] + (int)sm.prep.slot[r];
        s_sorted_ray[dst] = (uint16_t)((lp << 9) | r_in_p);
    }
    __syncthreads();

    // Zero-Spill Persistent Warp-Refill Any-Hit BVH8 Traversal
    constexpr float TMIN = 0.0002f;
    const float max_t = fminf(rp.ao_radius, 1e6f);
    const int lane = tid & 31;

    // Packed scalar state: bits 0..3: cur_lp (0..8) | bits 4..6: octinv | bits 8..15: sp | bit 16: active | bit 17: queue_empty
    uint32_t st = 0u;
    float3 ro = make_float3(0.0f, 0.0f, 0.0f), rd = make_float3(0.0f, 1.0f, 0.0f);
    float inv_dx = 1.0f, inv_dy = 1.0f, inv_dz = 1.0f;
    float nox = 0.0f, noy = 0.0f, noz = 0.0f;
    uint2 node_group = make_uint2(0u, 0u);
    uint32_t cur_node = 0u;
    uint2 spill[SPILL_STACK];

    while (true) {
        unsigned act_mask = __ballot_sync(0xFFFFFFFFu, (st & 0x10000u) != 0u);
#ifndef REFILL_THRESH_VAL
#define REFILL_THRESH_VAL 18
#endif
        if ((st & 0x20000u) == 0u && __popc(act_mask) <= REFILL_THRESH_VAL) {
            unsigned idle_mask = ~act_mask;
            int leader = __ffs(idle_mask) - 1;
            int n_need = __popc(idle_mask);
            int base_r = 0;
            if (lane == leader) base_r = atomicAdd(&s_next_ray, n_need);
            base_r = __shfl_sync(0xFFFFFFFFu, base_r, leader);
            if (base_r + n_need >= total_rays) st |= 0x20000u;
            if ((st & 0x10000u) == 0u) {
                int r_slot = base_r + __popc(idle_mask & ((1u << lane) - 1u));
                if (r_slot < total_rays) {
                    uint16_t code = s_sorted_ray[r_slot];
                    uint32_t lp = (uint32_t)(code >> 9);
                    int r_in_p = (int)(code & 511u);
                    int sid = (rp.ao == 1) ? r_in_p : (r_in_p / rp.ao);
                    int a_idx = (rp.ao == 1) ? 0 : (r_in_p - sid * rp.ao);
                    const SaoPixCache& pc = s_pix[lp];

                    uint32_t cam_key = rp.seed + uint32_t(pc.pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
                    float cx = fmaf(float(pc.px) + sample_f(cam_key), rp.inv_w_2, -1.0f);
                    float cy = fmaf(float(pc.py) + sample_f(cam_key ^ 0xa511e9b3u), -rp.inv_h_2, 1.0f);
                    float3 d_raw = make_float3(
                        rp.w.x + rp.u.x * cx + rp.v.x * cy,
                        rp.w.y + rp.u.y * cx + rp.v.y * cy,
                        rp.w.z + rp.u.z * cx + rp.v.z * cy);
                    float ht = __fdividef(pc.num, dot3(pc.n, d_raw));
                    ro = make_float3(fmaf(d_raw.x, ht, rp.eye.x) + pc.n.x * 0.001f,
                                     fmaf(d_raw.y, ht, rp.eye.y) + pc.n.y * 0.001f,
                                     fmaf(d_raw.z, ht, rp.eye.z) + pc.n.z * 0.001f);

                    uint32_t akey = cam_key + uint32_t(a_idx) * 0x27d4eb2du;
                    float ax = 2.0f * sample_f(akey ^ 0x68bc21ebu) - 1.0f;
                    float ay = 2.0f * sample_f(akey ^ 0x02e5be93u) - 1.0f;
                    float az = 0.25f + 0.75f * sample_f(akey ^ 0x967a889bu);
                    rd = normalize3(make_float3(
                        pc.tx.x * ax + pc.ty.x * ay + pc.n.x * az,
                        pc.tx.y * ax + pc.ty.y * ay + pc.n.y * az,
                        pc.tx.z * ax + pc.ty.z * ay + pc.n.z * az));

                    inv_dx = (fabsf(rd.x) > 1e-15f) ? fast_rcp(rd.x) : copysignf(1e15f, rd.x);
                    inv_dy = (fabsf(rd.y) > 1e-15f) ? fast_rcp(rd.y) : copysignf(1e15f, rd.y);
                    inv_dz = (fabsf(rd.z) > 1e-15f) ? fast_rcp(rd.z) : copysignf(1e15f, rd.z);
                    nox = -ro.x * inv_dx; noy = -ro.y * inv_dy; noz = -ro.z * inv_dz;
                    uint32_t octinv = 7u ^ ((rd.x < 0.0f ? 1u : 0u) | (rd.y < 0.0f ? 2u : 0u) | (rd.z < 0.0f ? 4u : 0u));
                    uint32_t ao_pk = pc.ao_root;
                    uint32_t nr = ao_pk >> 28;
                    uint32_t ad = ao_pk & 0x0FFFFFFFu;
                    uint32_t init_sp = 0u;
                    if (nr <= 1u) {
                        cur_node = ad;
                    } else {
                        cur_node = (uint32_t)__ldg(&cand_pool[ad]);
                        for (uint32_t rr = 1u; rr < nr; ++rr) {
                            uint2 entry = make_uint2((uint32_t)__ldg(&cand_pool[ad + rr]), 0x01000000u);
                            if (rr - 1u < REFILL_SMEM_STACK) sm.s_stack[(rr - 1u) * SAO_TILE_BLOCK + tid] = entry;
                            else spill[(rr - 1u) - REFILL_SMEM_STACK] = entry;
                        }
                        init_sp = nr - 1u;
                    }
                    node_group = make_uint2(0u, 0u);
                    st = (st & 0x20000u) | 0x10000u | (init_sp << 8) | (octinv << 4) | lp;
                }
            }
            act_mask = __ballot_sync(0xFFFFFFFFu, (st & 0x10000u) != 0u);
        }
        if (act_mask == 0u) break;

        if ((st & 0x10000u) != 0u) {
            const BVH8Node* np = rp.b8_nodes + cur_node;
            const char* base = reinterpret_cast<const char*>(np);
            uint4 m = __ldg(&np->meta);
            uint32_t imask = m.x >> 24;
            uint32_t octinv = (st >> 4) & 7u;

            int bx_lo = (octinv & 1u) ? 0 : 32;    int bx_hi = 32 - bx_lo;
            int by_lo = (octinv & 2u) ? 64 : 96;   int by_hi = 160 - by_lo;
            int bz_lo = (octinv & 4u) ? 128 : 160; int bz_hi = 288 - bz_lo;

            const float4* px_lo = reinterpret_cast<const float4*>(base + bx_lo);
            const float4* px_hi = reinterpret_cast<const float4*>(base + bx_hi);
            const float4* py_lo = reinterpret_cast<const float4*>(base + by_lo);
            const float4* py_hi = reinterpret_cast<const float4*>(base + by_hi);
            const float4* pz_lo = reinterpret_cast<const float4*>(base + bz_lo);
            const float4* pz_hi = reinterpret_cast<const float4*>(base + bz_hi);

            uint32_t hit_slots = test_bvh8_half_ptr(
                px_lo, px_hi, py_lo, py_hi, pz_lo, pz_hi,
                inv_dx, inv_dy, inv_dz, nox, noy, noz, TMIN, max_t);
            hit_slots |= test_bvh8_half_ptr(
                px_lo + 1, px_hi + 1, py_lo + 1, py_hi + 1, pz_lo + 1, pz_hi + 1,
                inv_dx, inv_dy, inv_dz, nox, noy, noz, TMIN, max_t) << 4;

            uint32_t lh = hit_slots & ~imask;
            bool blocked = false;
            if (lh) {
                uint32_t tmask = 0u;
                while (lh) {
                    int s = __ffs(lh) - 1; lh &= lh - 1u;
                    uint32_t mb = ((s < 4 ? m.z : m.w) >> ((s & 3) * 8)) & 0xFFu;
                    tmask |= (mb >> 5) << (mb & 31u);
                }
                while (tmask) {
                    int bit = __ffs(tmask) - 1; tmask &= tmask - 1u;
                    float t;
                    if (intersect_tri_geom(rp.b8_tris[m.y + (uint32_t)bit], ro, rd, max_t, t)) { blocked = true; break; }
                }
            }

            if (blocked) {
                st &= ~0x10000u;
            } else {
                int sp = (int)((st >> 8) & 255u);
                uint32_t p = hit_slots & imask;
                if (p) {
                    if (octinv & 1u) p = ((p & 0x55u) << 1) | ((p & 0xAAu) >> 1);
                    if (octinv & 2u) p = ((p & 0x33u) << 2) | ((p & 0xCCu) >> 2);
                    if (octinv & 4u) p = ((p & 0x0Fu) << 4) | ((p & 0xF0u) >> 4);
                    if (node_group.y > 0x00FFFFFFu) {
                        if (sp < REFILL_SMEM_STACK) { sm.s_stack[sp * SAO_TILE_BLOCK + tid] = node_group; ++sp; }
                        else if (sp < REFILL_SMEM_STACK + SPILL_STACK) { spill[sp - REFILL_SMEM_STACK] = node_group; ++sp; }
                    }
                    node_group = make_uint2(m.x & 0x00FFFFFFu, (p << 24) | imask);
                }
                if (node_group.y <= 0x00FFFFFFu) {
                    if (sp == 0) {
                        atomicAdd(&s_pix_open[st & 15u], 1);
                        st &= ~0x10000u;
                    } else {
                        --sp;
                        node_group = (sp < REFILL_SMEM_STACK) ? sm.s_stack[sp * SAO_TILE_BLOCK + tid] : spill[sp - REFILL_SMEM_STACK];
                    }
                }
                if ((st & 0x10000u) != 0u) {
                    int prio = 31 - __clz(node_group.y);
                    node_group.y ^= (1u << prio);
                    int s = (prio - 24) ^ (int)octinv;
                    cur_node = node_group.x + __popc(node_group.y & ((1u << s) - 1u));
                }
                st = (st & ~0xFF00u) | ((uint32_t)sp << 8);
            }
        }
    }
    __syncthreads();

    // Direct single store per pixel — ZERO global atomicAdds!
    if (tid < n_p) {
        const SaoPixCache& pc = s_pix[tid];
        float op = (float)s_pix_open[tid];
        float3 ex = s_pix_extra[tid];
        out_rgb[3 * pc.pixel + 0] = pc.base_rgb.x + ex.x + op * pc.ao_rgb.x;
        out_rgb[3 * pc.pixel + 1] = pc.base_rgb.y + ex.y + op * pc.ao_rgb.y;
        out_rgb[3 * pc.pixel + 2] = pc.base_rgb.z + ex.z + op * pc.ao_rgb.z;
    }
}

__global__ __launch_bounds__(AO_BLOCK, 8)
void k_shade_sao_sorted(
    RenderParams rp,
    const int* __restrict__ q_sao,
    const PixelInfo* __restrict__ pix_info,
    const int* __restrict__ cand_pool,
    long long offset, long long end,
    float* __restrict__ out_rgb)
{
    __shared__ union {
        uint2 s_stack[SMEM_STACK * AO_BLOCK];
        struct {
            float3   p[AO_BLOCK];
            float3   dir[AO_BLOCK];
            uint32_t root[AO_BLOCK];
        } sort;
    } sm;
    __shared__ int      s_src_tid[AO_BLOCK];
    __shared__ int      s_bin_cnt[16];
    __shared__ int      s_bin_off[16];
    __shared__ int      s_open_res[AO_BLOCK];

    const int tid = threadIdx.x;
    if (tid < 16) s_bin_cnt[tid] = 0;
    s_open_res[tid] = 0;
    __syncthreads();

    long long idx = offset + (long long)blockIdx.x * AO_BLOCK + tid;
    long long rays_per_pix = (long long)rp.spp * rp.ao;
    int pixel = -1;
    int a_idx = 0;
    float3 base_rgb = make_float3(0.0f, 0.0f, 0.0f);
    float3 ao_weight = make_float3(0.0f, 0.0f, 0.0f);

    float3 my_p = make_float3(0.0f, 0.0f, 0.0f);
    float3 my_dir = make_float3(0.0f, 1.0f, 0.0f);
    uint32_t my_root = 0u;
    int my_bin = 15;
    int my_slot = -1;

    if (idx < end) {
        int q_i = (int)(idx / rays_per_pix);
        int rem = (int)(idx - (long long)q_i * rays_per_pix);
        int sid = rem / rp.ao;
        a_idx   = rem - sid * rp.ao;

        pixel = __ldg(&q_sao[q_i]);
        int py = pixel / rp.width;
        int px = pixel - py * rp.width;

        PixelInfo info = pix_info[pixel];
        int hit_slot = (int)info.prim_data;
        uint32_t ao_cnt = (info.flags >> 14) & 31u;
        my_root = (ao_cnt << 28) | (info.ao_data & 0x0FFFFFFFu);
        uint32_t sh_mode   = (info.flags >> 6) & 3u;
        uint32_t sh_cnt    = (info.flags >> 8) & 15u;
        uint32_t ref1_mode = (info.flags >> 19) & 7u;

        uint32_t cam_key = rp.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
        float cx = fmaf(float(px) + sample_f(cam_key), rp.inv_w_2, -1.0f);
        float cy = fmaf(float(py) + sample_f(cam_key ^ 0xa511e9b3u), -rp.inv_h_2, 1.0f);
        float3 rd = normalize3(make_float3(
            rp.w.x + rp.u.x * cx + rp.v.x * cy,
            rp.w.y + rp.u.y * cx + rp.v.y * cy,
            rp.w.z + rp.u.z * cx + rp.v.z * cy));

        float4 gf0 = __ldg(&rp.b8_tris[hit_slot].f0);
        float4 gf1 = __ldg(&rp.b8_tris[hit_slot].f1);
        float3 n = make_float3(gf0.w, gf1.x, gf1.y);
        float denom = dot3(n, rd);
        float hit_t = __fdividef(-((rp.eye.x - gf0.x) * n.x + (rp.eye.y - gf0.y) * n.y + (rp.eye.z - gf0.z) * n.z), denom);
        float ndotd = denom;
        if (ndotd > 0.0f) { n = make_float3(-n.x, -n.y, -n.z); ndotd = -ndotd; }

        int orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);
        float4 sh = __ldg(&rp.tri_shade[orig_id]);
        float mirror = sh.w;

        my_p = make_float3(
            fmaf(rd.x, hit_t, rp.eye.x) + n.x * 0.001f,
            fmaf(rd.y, hit_t, rp.eye.y) + n.y * 0.001f,
            fmaf(rd.z, hit_t, rp.eye.z) + n.z * 0.001f);

        // Compute AO direction
        float3 tx;
        if (fabsf(n.z) < 0.8f) {
            float inv = rsqrtf(n.x * n.x + n.y * n.y);
            tx = make_float3(-n.y * inv, n.x * inv, 0.0f);
        } else {
            float inv = rsqrtf(n.x * n.x + n.z * n.z);
            tx = make_float3(n.z * inv, 0.0f, -n.x * inv);
        }
        float3 ty = cross3(n, tx);
        uint32_t key = cam_key + uint32_t(a_idx) * 0x27d4eb2du;
        float ax = 2.0f * sample_f(key ^ 0x68bc21ebu) - 1.0f;
        float ay = 2.0f * sample_f(key ^ 0x02e5be93u) - 1.0f;
        float az = 0.25f + 0.75f * sample_f(key ^ 0x967a889bu);
        my_dir = normalize3(make_float3(
            tx.x * ax + ty.x * ay + n.x * az,
            tx.y * ax + ty.y * ay + n.y * az,
            tx.z * ax + ty.z * ay + n.z * az));

        // 16 directional cones in world space (octant + dominant axis!)
        my_bin = (my_dir.x < 0.0f ? 1 : 0) | (my_dir.y < 0.0f ? 2 : 0) | (my_dir.z < 0.0f ? 4 : 0)
               | ((fabsf(my_dir.x) > fabsf(my_dir.z)) ? 8 : 0);
        my_slot = atomicAdd(&s_bin_cnt[my_bin], 1);

        // Non-AO part only added once per sample (when a_idx == 0)
        float inv_ao = 1.0f / float(rp.ao);
        float w_ao = 0.20f * (1.0f - mirror) * inv_ao;
        ao_weight = make_float3(w_ao * sh.x, w_ao * sh.y, w_ao * sh.z);

        if (a_idx == 0) {
            float cosine = fmaxf(0.0f, dot3(n, rp.light));
            float visible = (sh_mode == SH_LIT) ? 1.0f : 0.0f;
            if (sh_mode == SH_LIST) {
                bool blocked = false;
                for (uint32_t k = 0; k < sh_cnt; ++k) {
                    int bslot = __ldg(&cand_pool[info.shadow_off + k]);
                    float bt;
                    if (intersect_tri_geom(rp.b8_tris[bslot], my_p, rp.light, 1e6f, bt)) { blocked = true; break; }
                }
                visible = blocked ? 0.0f : 1.0f;
            }
            float val_base = (0.08f + 0.72f * cosine * visible) * (1.0f - mirror);
            base_rgb = make_float3(val_base * sh.x, val_base * sh.y, val_base * sh.z);
            if (mirror > 0.0f && rp.max_depth > 1) {
                if (ref1_mode == REF1_SKY) {
                    float k2 = 2.0f * ndotd;
                    float3 rdir = normalize3(make_float3(rd.x - n.x * k2, rd.y - n.y * k2, rd.z - n.z * k2));
                    float3 sk = sky_color(rdir);
                    base_rgb.x += mirror * sk.x; base_rgb.y += mirror * sk.y; base_rgb.z += mirror * sk.z;
                } else if (ref1_mode == REF1_CONST) {
                    base_rgb.x += info.ref1_rgb.x; base_rgb.y += info.ref1_rgb.y; base_rgb.z += info.ref1_rgb.z;
                }
            }
        }
    }
    __syncthreads();

    // Prefix sum 16 bins
    if (tid == 0) {
        int sum = 0;
        for (int b = 0; b < 16; ++b) {
            s_bin_off[b] = sum;
            sum += s_bin_cnt[b];
        }
    }
    __syncthreads();

    int total_active = s_bin_off[15] + s_bin_cnt[15];
    if (my_slot >= 0) {
        int dst = s_bin_off[my_bin] + my_slot;
        sm.sort.p[dst] = my_p;
        sm.sort.dir[dst] = my_dir;
        sm.sort.root[dst] = my_root;
        s_src_tid[dst] = tid;
    }
    __syncthreads();

    // Load sorted ray into registers, sync, then reuse SMEM for traversal stack!
    float3 tr_p = make_float3(0.0f, 0.0f, 0.0f), tr_dir = make_float3(0.0f, 1.0f, 0.0f);
    uint32_t tr_root = 0u;
    if (tid < total_active) {
        tr_p = sm.sort.p[tid];
        tr_dir = sm.sort.dir[tid];
        tr_root = sm.sort.root[tid];
    }
    __syncthreads();

    // Now EVERY warp traces 32 AO rays sorted by world direction cone, starting right at their LCA `tr_root`!
    if (tid < total_active) {
        int open = traverse_bvh8_any<AO_BLOCK>(rp.b8_nodes, rp.b8_tris, sm.s_stack, tr_p, tr_dir, rp.ao_radius, tr_root, cand_pool) ? 0 : 1;
        s_open_res[s_src_tid[tid]] = open;
    }
    __syncthreads();

    float3 res = make_float3(0.0f, 0.0f, 0.0f);
    if (pixel >= 0) {
        float op = (float)s_open_res[tid];
        res.x = base_rgb.x + op * ao_weight.x;
        res.y = base_rgb.y + op * ao_weight.y;
        res.z = base_rgb.z + op * ao_weight.z;
    }

    warp_accumulate_rgb(pixel, res, rp.inv_spp, out_rgb);
}

// ---------- Bucket 1B2: Zero-Spill Postponed-Leaf Dual-Depth Refill AO Kernel (Single Primary + Single Reflection!) ----------

struct SaoRef1PixCache {
    float3 n0, tx0, ty0;
    float  num0;
    float3 n1, tx1, ty1;
    float  d1_plane;
    int    px, py, pixel;
    float  mirror0;
    uint32_t ao0_root, sh0_off, flags0;
    uint32_t ao1_root, sh1_off, flags1;
    float3 base_rgb;
    float3 ao0_rgb, ao1_rgb;
    float3 sh0_rgb, sh1_rgb;
};

__global__ __launch_bounds__(AO_BLOCK, 7)
void k_shade_sao_ref1_refill(
    RenderParams rp,
    const int* __restrict__ q_sao_ref1,
    const PixelInfo* __restrict__ pix_info,
    const int* __restrict__ cand_pool,
    int n_sao_ref1, int pix_per_blk,
    float* __restrict__ out_rgb)
{
    __shared__ union {
        uint2 s_stack[REFILL_SMEM_STACK * AO_BLOCK];
        struct {
            uint8_t  bin[512];
            uint16_t slot[512];
            int      bin_cnt[48];
            int      bin_off[48];
        } prep;
    } sm;
    __shared__ SaoRef1PixCache s_pix[4];
    __shared__ uint16_t s_sorted_ray[512];
    __shared__ int      s_pix_open[8];
    __shared__ float3   s_pix_extra[4];
    __shared__ int      s_next_ray;

    const int tid = threadIdx.x;
    const int blk_pix_start = blockIdx.x * pix_per_blk;
    const int n_p = min(pix_per_blk, n_sao_ref1 - blk_pix_start);
    if (n_p <= 0) return;

    if (tid < 48) sm.prep.bin_cnt[tid] = 0;
    if (tid < 8)  s_pix_open[tid] = 0;
    if (tid < 4)  s_pix_extra[tid] = make_float3(0.0f, 0.0f, 0.0f);
    if (tid == 0) s_next_ray = 0;

    float inv_w = 1.0f / float(rp.width);
    float inv_h = 1.0f / float(rp.height);
    float inv_spp = 1.0f / float(rp.spp);
    float inv_spp_ao = 1.0f / float(rp.spp * rp.ao);

    if (tid < n_p) {
        int pixel = __ldg(&q_sao_ref1[blk_pix_start + tid]);
        int py = pixel / rp.width;
        int px = pixel - py * rp.width;
        PixelInfo info = pix_info[pixel];
        int hit0_slot = (int)info.prim_data;
        int hit1_slot = (int)info.ref1_raw.x;

        float xc = (float(px) + 0.5f) * inv_w * 2.0f - 1.0f;
        float yc = 1.0f - (float(py) + 0.5f) * inv_h * 2.0f;
        float3 dc = normalize3(make_float3(rp.w.x + rp.u.x * xc + rp.v.x * yc,
                                           rp.w.y + rp.u.y * xc + rp.v.y * yc,
                                           rp.w.z + rp.u.z * xc + rp.v.z * yc));

        float4 g0f0 = __ldg(&rp.b8_tris[hit0_slot].f0);
        float4 g0f1 = __ldg(&rp.b8_tris[hit0_slot].f1);
        float3 n0 = make_float3(g0f0.w, g0f1.x, g0f1.y);
        if (dot3(n0, dc) > 0.0f) n0 = make_float3(-n0.x, -n0.y, -n0.z);
        float3 tx0;
        if (fabsf(n0.z) < 0.8f) { float inv = rsqrtf(n0.x*n0.x + n0.y*n0.y); tx0 = make_float3(-n0.y*inv, n0.x*inv, 0.0f); }
        else { float inv = rsqrtf(n0.x*n0.x + n0.z*n0.z); tx0 = make_float3(n0.z*inv, 0.0f, -n0.x*inv); }
        float3 ty0 = cross3(n0, tx0);

        float3 rc = reflect3(dc, n0);
        float4 g1f0 = __ldg(&rp.b8_tris[hit1_slot].f0);
        float4 g1f1 = __ldg(&rp.b8_tris[hit1_slot].f1);
        float3 n1 = make_float3(g1f0.w, g1f1.x, g1f1.y);
        if (dot3(n1, rc) > 0.0f) n1 = make_float3(-n1.x, -n1.y, -n1.z);
        float3 tx1;
        if (fabsf(n1.z) < 0.8f) { float inv = rsqrtf(n1.x*n1.x + n1.y*n1.y); tx1 = make_float3(-n1.y*inv, n1.x*inv, 0.0f); }
        else { float inv = rsqrtf(n1.x*n1.x + n1.z*n1.z); tx1 = make_float3(n1.z*inv, 0.0f, -n1.x*inv); }
        float3 ty1 = cross3(n1, tx1);

        int orig0 = __ldg(&rp.b8_tri_ids[hit0_slot]);
        float4 sh0 = __ldg(&rp.tri_shade[orig0]);
        float mirror0 = sh0.w;
        int orig1 = __ldg(&rp.b8_tri_ids[hit1_slot]);
        float4 sh1 = __ldg(&rp.tri_shade[orig1]);

        uint32_t sh0_mode = (info.flags >> 6) & 3u, sh0_cnt = (info.flags >> 8) & 15u;
        uint32_t ao0_mode = (info.flags >> 12) & 3u, ao0_cnt = (info.flags >> 14) & 31u;
        uint32_t rf = info.ref1_raw.w;
        uint32_t sh1_mode = rf & 3u, sh1_cnt = (rf >> 2) & 15u;
        uint32_t ao1_mode = (rf >> 6) & 3u, ao1_cnt = (rf >> 8) & 31u;

        float cos0 = fmaxf(0.0f, dot3(n0, rp.light));
        float cos1 = fmaxf(0.0f, dot3(n1, rp.light));

        float3 base_rgb = make_float3(0.0f, 0.0f, 0.0f);
        if (mirror0 < 1.0f) {
            float v0 = (0.08f + (ao0_mode == AO_OPEN ? 0.20f : 0.0f) + (sh0_mode == SH_LIT ? 0.72f * cos0 : 0.0f)) * (1.0f - mirror0);
            base_rgb.x += v0 * sh0.x; base_rgb.y += v0 * sh0.y; base_rgb.z += v0 * sh0.z;
        }
        {
            float v1 = (0.08f + (ao1_mode == AO_OPEN ? 0.20f : 0.0f) + (sh1_mode == SH_LIT ? 0.72f * cos1 : 0.0f)) * mirror0;
            base_rgb.x += v1 * sh1.x; base_rgb.y += v1 * sh1.y; base_rgb.z += v1 * sh1.z;
        }

        float w_ao0 = 0.20f * (1.0f - mirror0) * inv_spp_ao;
        float w_ao1 = 0.20f * mirror0 * inv_spp_ao;
        float w_sh0 = 0.72f * cos0 * (1.0f - mirror0) * inv_spp;
        float w_sh1 = 0.72f * cos1 * mirror0 * inv_spp;

        SaoRef1PixCache pc;
        pc.n0 = n0; pc.tx0 = tx0; pc.ty0 = ty0;
        pc.num0 = -((rp.eye.x - g0f0.x) * n0.x + (rp.eye.y - g0f0.y) * n0.y + (rp.eye.z - g0f0.z) * n0.z);
        pc.n1 = n1; pc.tx1 = tx1; pc.ty1 = ty1;
        pc.d1_plane = g1f0.x * n1.x + g1f0.y * n1.y + g1f0.z * n1.z;
        pc.px = px; pc.py = py; pc.pixel = pixel;
        pc.mirror0 = mirror0;
        pc.ao0_root = (ao0_cnt << 28) | (info.ao_data & 0x0FFFFFFFu); pc.sh0_off = info.shadow_off;
        pc.flags0 = sh0_mode | (sh0_cnt << 2) | (ao0_mode << 6) | (ao0_cnt << 8);
        pc.ao1_root = (ao1_cnt << 28) | (info.ref1_raw.z & 0x0FFFFFFFu); pc.sh1_off = info.ref1_raw.y;
        pc.flags1 = sh1_mode | (sh1_cnt << 2) | (ao1_mode << 6) | (ao1_cnt << 8);
        pc.base_rgb = base_rgb;
        pc.ao0_rgb = make_float3(w_ao0 * sh0.x, w_ao0 * sh0.y, w_ao0 * sh0.z);
        pc.ao1_rgb = make_float3(w_ao1 * sh1.x, w_ao1 * sh1.y, w_ao1 * sh1.z);
        pc.sh0_rgb = make_float3(w_sh0 * sh0.x, w_sh0 * sh0.y, w_sh0 * sh0.z);
        pc.sh1_rgb = make_float3(w_sh1 * sh1.x, w_sh1 * sh1.y, w_sh1 * sh1.z);
        s_pix[tid] = pc;
    }
    __syncthreads();

    const int rays_per_pix = rp.spp * rp.ao;
    const int total_items = n_p * rays_per_pix * 2;

    for (int r = tid; r < total_items; r += AO_BLOCK) {
        sm.prep.bin[r] = 255;
        int sub = r & 1;
        int ray_id = r >> 1;
        int lp = ray_id / rays_per_pix;
        int r_in_p = ray_id - lp * rays_per_pix;
        int sid = (rp.ao == 1) ? r_in_p : (r_in_p / rp.ao);
        int a_idx = (rp.ao == 1) ? 0 : (r_in_p - sid * rp.ao);
        const SaoRef1PixCache& pc = s_pix[lp];

        if (sub == 0 && pc.mirror0 == 1.0f) continue;

        uint32_t fl = (sub == 0) ? pc.flags0 : pc.flags1;
        uint32_t sh_mode = fl & 3u, sh_cnt = (fl >> 2) & 15u;
        uint32_t ao_mode = (fl >> 6) & 3u, ao_cnt = (fl >> 8) & 31u;

        bool need_p = (a_idx == 0 && sh_mode == SH_LIST) || (ao_mode == AO_LIST);
        uint32_t cam_key = rp.seed + uint32_t(pc.pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;

        float3 p_use = make_float3(0.0f, 0.0f, 0.0f);
        if (need_p) {
            float cx = __fdividef(float(pc.px) + sample_f(cam_key), float(rp.width)) * 2.0f - 1.0f;
            float cy = 1.0f - __fdividef(float(pc.py) + sample_f(cam_key ^ 0xa511e9b3u), float(rp.height)) * 2.0f;
            float3 rd_cam = normalize3(make_float3(
                rp.w.x + rp.u.x * cx + rp.v.x * cy,
                rp.w.y + rp.u.y * cx + rp.v.y * cy,
                rp.w.z + rp.u.z * cx + rp.v.z * cy));
            float nd0 = dot3(pc.n0, rd_cam);
            float t0 = __fdividef(pc.num0, nd0);
            float3 p0 = make_float3(fmaf(rd_cam.x, t0, rp.eye.x) + pc.n0.x * 0.001f,
                                    fmaf(rd_cam.y, t0, rp.eye.y) + pc.n0.y * 0.001f,
                                    fmaf(rd_cam.z, t0, rp.eye.z) + pc.n0.z * 0.001f);
            if (sub == 0) {
                p_use = p0;
            } else {
                float k2 = 2.0f * nd0;
                float3 rdir = normalize3(make_float3(rd_cam.x - pc.n0.x * k2, rd_cam.y - pc.n0.y * k2, rd_cam.z - pc.n0.z * k2));
                float t1 = __fdividef(pc.d1_plane - dot3(p0, pc.n1), dot3(rdir, pc.n1));
                p_use = make_float3(fmaf(rdir.x, t1, p0.x) + pc.n1.x * 0.001f,
                                    fmaf(rdir.y, t1, p0.y) + pc.n1.y * 0.001f,
                                    fmaf(rdir.z, t1, p0.z) + pc.n1.z * 0.001f);
            }
        }

        if (a_idx == 0 && sh_mode == SH_LIST) {
            uint32_t sh_off = (sub == 0) ? pc.sh0_off : pc.sh1_off;
            bool blk = false;
            for (uint32_t k = 0; k < sh_cnt; ++k) {
                int bslot = __ldg(&cand_pool[sh_off + k]);
                float bt;
                if (intersect_tri_geom(rp.b8_tris[bslot], p_use, rp.light, 1e6f, bt)) { blk = true; break; }
            }
            if (!blk) {
                float3 add = (sub == 0) ? pc.sh0_rgb : pc.sh1_rgb;
                if (add.x != 0.0f) atomicAdd(&s_pix_extra[lp].x, add.x);
                if (add.y != 0.0f) atomicAdd(&s_pix_extra[lp].y, add.y);
                if (add.z != 0.0f) atomicAdd(&s_pix_extra[lp].z, add.z);
            }
        }

        if (ao_mode != AO_OPEN) {
            uint32_t akey = cam_key + (sub ? 0xc2b2ae35u : 0u) + uint32_t(a_idx) * 0x27d4eb2du;
            float ax = 2.0f * sample_f(akey ^ 0x68bc21ebu) - 1.0f;
            float ay = 2.0f * sample_f(akey ^ 0x02e5be93u) - 1.0f;
            float az = 0.25f + 0.75f * sample_f(akey ^ 0x967a889bu);
            float3 n_u  = (sub == 0) ? pc.n0  : pc.n1;
            float3 tx_u = (sub == 0) ? pc.tx0 : pc.tx1;
            float3 ty_u = (sub == 0) ? pc.ty0 : pc.ty1;
            float3 d = make_float3(tx_u.x * ax + ty_u.x * ay + n_u.x * az,
                                   tx_u.y * ax + ty_u.y * ay + n_u.y * az,
                                   tx_u.z * ax + ty_u.z * ay + n_u.z * az);
            if (ao_mode == AO_LIST) {
                float3 adir = normalize3(d);
                uint32_t ao_off = ((sub == 0) ? pc.ao0_root : pc.ao1_root) & 0x0FFFFFFFu;
                bool blk = false;
                for (uint32_t k = 0; k < ao_cnt; ++k) {
                    int bslot = __ldg(&cand_pool[ao_off + k]);
                    float bt;
                    if (intersect_tri_geom(rp.b8_tris[bslot], p_use, adir, rp.ao_radius, bt)) { blk = true; break; }
                }
                if (!blk) atomicAdd(&s_pix_open[lp * 2 + sub], 1);
            } else {
                float adx = fabsf(d.x), ady = fabsf(d.y), adz = fabsf(d.z);
                int dom = (adx >= ady && adx >= adz) ? 0 : ((ady >= adz) ? 1 : 2);
                int bin = sub * 24 + (((d.x < 0.0f) ? 1 : 0) | ((d.y < 0.0f) ? 2 : 0) | ((d.z < 0.0f) ? 4 : 0)) * 3 + dom;
                int sl = atomicAdd(&sm.prep.bin_cnt[bin], 1);
                sm.prep.bin[r] = (uint8_t)bin;
                sm.prep.slot[r] = (uint16_t)sl;
            }
        }
    }
    __syncthreads();

    if (tid == 0) {
        int sum = 0;
        for (int b = 0; b < 48; ++b) {
            sm.prep.bin_off[b] = sum;
            sum += sm.prep.bin_cnt[b];
        }
    }
    __syncthreads();

    const int total_rays = sm.prep.bin_off[47] + sm.prep.bin_cnt[47];
    for (int r = tid; r < total_items; r += AO_BLOCK) {
        uint8_t b = sm.prep.bin[r];
        if (b != 255) {
            int sub = r & 1;
            int ray_id = r >> 1;
            int lp = ray_id / rays_per_pix;
            int r_in_p = ray_id - lp * rays_per_pix;
            int dst = sm.prep.bin_off[b] + (int)sm.prep.slot[r];
            s_sorted_ray[dst] = (uint16_t)((sub << 12) | (lp << 10) | r_in_p);
        }
    }
    __syncthreads();

    // Zero-Spill Persistent Warp-Refill Any-Hit BVH8 Traversal (instant leaf early-out!)
    constexpr float TMIN = 0.0002f;
    const float max_t = fminf(rp.ao_radius, 1e6f);
    const int lane = tid & 31;

    uint32_t st = (total_rays == 0) ? 0x20000u : 0u;
    float3 ro = make_float3(0.0f, 0.0f, 0.0f), rd = make_float3(0.0f, 1.0f, 0.0f);
    float inv_dx = 1.0f, inv_dy = 1.0f, inv_dz = 1.0f;
    float nox = 0.0f, noy = 0.0f, noz = 0.0f;
    uint2 node_group = make_uint2(0u, 0u);
    uint32_t cur_node = 0u;
    uint2 spill[SPILL_STACK];

    while (true) {
        unsigned act_mask = __ballot_sync(0xFFFFFFFFu, (st & 0x10000u) != 0u);
#ifndef REFILL_THRESH_VAL
#define REFILL_THRESH_VAL 18
#endif
        if ((st & 0x20000u) == 0u && __popc(act_mask) <= REFILL_THRESH_VAL) {
            unsigned idle_mask = ~act_mask;
            int leader = __ffs(idle_mask) - 1;
            int n_need = __popc(idle_mask);
            int base_r = 0;
            if (lane == leader) base_r = atomicAdd(&s_next_ray, n_need);
            base_r = __shfl_sync(0xFFFFFFFFu, base_r, leader);
            if (base_r + n_need >= total_rays) st |= 0x20000u;
            if ((st & 0x10000u) == 0u) {
                int r_slot = base_r + __popc(idle_mask & ((1u << lane) - 1u));
                if (r_slot < total_rays) {
                    uint16_t code = s_sorted_ray[r_slot];
                    uint32_t sub = (uint32_t)(code >> 12);
                    uint32_t lp  = (uint32_t)((code >> 10) & 3u);
                    int r_in_p = (int)(code & 1023u);
                    int sid = (rp.ao == 1) ? r_in_p : (r_in_p / rp.ao);
                    int a_idx = (rp.ao == 1) ? 0 : (r_in_p - sid * rp.ao);
                    const SaoRef1PixCache& pc = s_pix[lp];

                    uint32_t cam_key = rp.seed + uint32_t(pc.pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
                    float cx = fmaf(float(pc.px) + sample_f(cam_key), rp.inv_w_2, -1.0f);
                    float cy = fmaf(float(pc.py) + sample_f(cam_key ^ 0xa511e9b3u), -rp.inv_h_2, 1.0f);
                    float3 d_raw = make_float3(
                        rp.w.x + rp.u.x * cx + rp.v.x * cy,
                        rp.w.y + rp.u.y * cx + rp.v.y * cy,
                        rp.w.z + rp.u.z * cx + rp.v.z * cy);
                    float nd0 = dot3(pc.n0, d_raw);
                    float t0 = __fdividef(pc.num0, nd0);
                    float3 p0 = make_float3(fmaf(d_raw.x, t0, rp.eye.x) + pc.n0.x * 0.001f,
                                            fmaf(d_raw.y, t0, rp.eye.y) + pc.n0.y * 0.001f,
                                            fmaf(d_raw.z, t0, rp.eye.z) + pc.n0.z * 0.001f);
                    uint32_t ao_pk;
                    if (sub == 0u) {
                        ro = p0;
                        ao_pk = pc.ao0_root;
                    } else {
                        float k2 = 2.0f * nd0;
                        // Unnormalized rdir: |rdir| cancels in rdir * (num1 / dot(rdir, n1)) -> ZERO rsqrtf!
                        float3 rdir = make_float3(d_raw.x - pc.n0.x * k2, d_raw.y - pc.n0.y * k2, d_raw.z - pc.n0.z * k2);
                        float t1 = __fdividef(pc.d1_plane - dot3(p0, pc.n1), dot3(rdir, pc.n1));
                        ro = make_float3(fmaf(rdir.x, t1, p0.x) + pc.n1.x * 0.001f,
                                         fmaf(rdir.y, t1, p0.y) + pc.n1.y * 0.001f,
                                         fmaf(rdir.z, t1, p0.z) + pc.n1.z * 0.001f);
                        ao_pk = pc.ao1_root;
                    }
                    uint32_t nr = ao_pk >> 28;
                    uint32_t ad = ao_pk & 0x0FFFFFFFu;
                    uint32_t init_sp = 0u;
                    if (nr <= 1u) {
                        cur_node = ad;
                    } else {
                        cur_node = (uint32_t)__ldg(&cand_pool[ad]);
                        for (uint32_t rr = 1u; rr < nr; ++rr) {
                            uint2 entry = make_uint2((uint32_t)__ldg(&cand_pool[ad + rr]), 0x01000000u);
                            if (rr - 1u < REFILL_SMEM_STACK) sm.s_stack[(rr - 1u) * AO_BLOCK + tid] = entry;
                            else spill[(rr - 1u) - REFILL_SMEM_STACK] = entry;
                        }
                        init_sp = nr - 1u;
                    }

                    uint32_t akey = cam_key + (sub ? 0xc2b2ae35u : 0u) + uint32_t(a_idx) * 0x27d4eb2du;
                    float ax = 2.0f * sample_f(akey ^ 0x68bc21ebu) - 1.0f;
                    float ay = 2.0f * sample_f(akey ^ 0x02e5be93u) - 1.0f;
                    float az = 0.25f + 0.75f * sample_f(akey ^ 0x967a889bu);
                    float3 n_u  = (sub == 0u) ? pc.n0  : pc.n1;
                    float3 tx_u = (sub == 0u) ? pc.tx0 : pc.tx1;
                    float3 ty_u = (sub == 0u) ? pc.ty0 : pc.ty1;
                    rd = normalize3(make_float3(
                        tx_u.x * ax + ty_u.x * ay + n_u.x * az,
                        tx_u.y * ax + ty_u.y * ay + n_u.y * az,
                        tx_u.z * ax + ty_u.z * ay + n_u.z * az));

                    inv_dx = (fabsf(rd.x) > 1e-15f) ? fast_rcp(rd.x) : copysignf(1e15f, rd.x);
                    inv_dy = (fabsf(rd.y) > 1e-15f) ? fast_rcp(rd.y) : copysignf(1e15f, rd.y);
                    inv_dz = (fabsf(rd.z) > 1e-15f) ? fast_rcp(rd.z) : copysignf(1e15f, rd.z);
                    nox = -ro.x * inv_dx; noy = -ro.y * inv_dy; noz = -ro.z * inv_dz;
                    uint32_t octinv = 7u ^ ((rd.x < 0.0f ? 1u : 0u) | (rd.y < 0.0f ? 2u : 0u) | (rd.z < 0.0f ? 4u : 0u));
                    node_group = make_uint2(0u, 0u);
                    st = (st & 0x20000u) | 0x10000u | (init_sp << 8) | (octinv << 4) | (lp * 2u + sub);
                }
            }
            act_mask = __ballot_sync(0xFFFFFFFFu, (st & 0x10000u) != 0u);
        }
        if (act_mask == 0u) break;

        if ((st & 0x10000u) != 0u) {
            const BVH8Node* np = rp.b8_nodes + cur_node;
            const char* base = reinterpret_cast<const char*>(np);
            uint4 m = __ldg(&np->meta);
            uint32_t imask = m.x >> 24;
            uint32_t octinv = (st >> 4) & 7u;

            int bx_lo = (octinv & 1u) ? 0 : 32;    int bx_hi = 32 - bx_lo;
            int by_lo = (octinv & 2u) ? 64 : 96;   int by_hi = 160 - by_lo;
            int bz_lo = (octinv & 4u) ? 128 : 160; int bz_hi = 288 - bz_lo;

            const float4* px_lo = reinterpret_cast<const float4*>(base + bx_lo);
            const float4* px_hi = reinterpret_cast<const float4*>(base + bx_hi);
            const float4* py_lo = reinterpret_cast<const float4*>(base + by_lo);
            const float4* py_hi = reinterpret_cast<const float4*>(base + by_hi);
            const float4* pz_lo = reinterpret_cast<const float4*>(base + bz_lo);
            const float4* pz_hi = reinterpret_cast<const float4*>(base + bz_hi);

            uint32_t hit_slots = test_bvh8_half_ptr(
                px_lo, px_hi, py_lo, py_hi, pz_lo, pz_hi,
                inv_dx, inv_dy, inv_dz, nox, noy, noz, TMIN, max_t);
            hit_slots |= test_bvh8_half_ptr(
                px_lo + 1, px_hi + 1, py_lo + 1, py_hi + 1, pz_lo + 1, pz_hi + 1,
                inv_dx, inv_dy, inv_dz, nox, noy, noz, TMIN, max_t) << 4;

            uint32_t lh = hit_slots & ~imask;
            bool blocked = false;
            if (lh) {
                uint32_t tmask = 0u;
                while (lh) {
                    int s = __ffs(lh) - 1; lh &= lh - 1u;
                    uint32_t mb = ((s < 4 ? m.z : m.w) >> ((s & 3) * 8)) & 0xFFu;
                    tmask |= (mb >> 5) << (mb & 31u);
                }
                while (tmask) {
                    int bit = __ffs(tmask) - 1; tmask &= tmask - 1u;
                    float t;
                    if (intersect_tri_geom(rp.b8_tris[m.y + (uint32_t)bit], ro, rd, max_t, t)) { blocked = true; break; }
                }
            }

            if (blocked) {
                st &= ~0x10000u;
            } else {
                int sp = (int)((st >> 8) & 255u);
                uint32_t p = hit_slots & imask;
                if (p) {
                    if (octinv & 1u) p = ((p & 0x55u) << 1) | ((p & 0xAAu) >> 1);
                    if (octinv & 2u) p = ((p & 0x33u) << 2) | ((p & 0xCCu) >> 2);
                    if (octinv & 4u) p = ((p & 0x0Fu) << 4) | ((p & 0xF0u) >> 4);
                    if (node_group.y > 0x00FFFFFFu) {
                        if (sp < REFILL_SMEM_STACK) { sm.s_stack[sp * AO_BLOCK + tid] = node_group; ++sp; }
                        else if (sp < REFILL_SMEM_STACK + SPILL_STACK) { spill[sp - REFILL_SMEM_STACK] = node_group; ++sp; }
                    }
                    node_group = make_uint2(m.x & 0x00FFFFFFu, (p << 24) | imask);
                }
                if (node_group.y <= 0x00FFFFFFu) {
                    if (sp == 0) {
                        atomicAdd(&s_pix_open[st & 15u], 1);
                        st &= ~0x10000u;
                    } else {
                        --sp;
                        node_group = (sp < REFILL_SMEM_STACK) ? sm.s_stack[sp * AO_BLOCK + tid] : spill[sp - REFILL_SMEM_STACK];
                    }
                }
                if ((st & 0x10000u) != 0u) {
                    int prio = 31 - __clz(node_group.y);
                    node_group.y ^= (1u << prio);
                    int s = (prio - 24) ^ (int)octinv;
                    cur_node = node_group.x + __popc(node_group.y & ((1u << s) - 1u));
                }
                st = (st & ~0xFF00u) | ((uint32_t)sp << 8);
            }
        }
    }
    __syncthreads();

    if (tid < n_p) {
        const SaoRef1PixCache& pc = s_pix[tid];
        float op0 = (float)s_pix_open[tid * 2 + 0];
        float op1 = (float)s_pix_open[tid * 2 + 1];
        float3 ex = s_pix_extra[tid];
        out_rgb[3 * pc.pixel + 0] = pc.base_rgb.x + ex.x + op0 * pc.ao0_rgb.x + op1 * pc.ao1_rgb.x;
        out_rgb[3 * pc.pixel + 1] = pc.base_rgb.y + ex.y + op0 * pc.ao0_rgb.y + op1 * pc.ao1_rgb.y;
        out_rgb[3 * pc.pixel + 2] = pc.base_rgb.z + ex.z + op0 * pc.ao0_rgb.z + op1 * pc.ao1_rgb.z;
    }
}

// ---------- Bucket 1B2 Fallback (high spp*ao): Direction-Sorted Dual-Depth AO-Only Kernel ----------

__global__ __launch_bounds__(AO_BLOCK, 7)
void k_shade_sao_ref1(
    RenderParams rp,
    const int* __restrict__ q_sao_ref1,
    const PixelInfo* __restrict__ pix_info,
    const int* __restrict__ cand_pool,
    long long offset, long long end,
    float* __restrict__ out_rgb)
{
    __shared__ union {
        uint2 s_stack[SMEM_STACK * AO_BLOCK];
        struct {
            float3   p[AO_BLOCK];
            float3   dir[AO_BLOCK];
            uint32_t root[AO_BLOCK];
        } sort;
    } sm;
    __shared__ int      s_src_tid[AO_BLOCK];
    __shared__ int      s_bin_cnt[16];
    __shared__ int      s_bin_off[16];
    __shared__ int      s_open_res[AO_BLOCK];

    const int tid = threadIdx.x;
    if (tid < 16) s_bin_cnt[tid] = 0;
    s_open_res[tid] = 0;
    __syncthreads();

    long long idx = offset + (long long)blockIdx.x * AO_BLOCK + tid;
    long long items_per_pix = (long long)rp.spp * rp.ao * 2LL;
    int pixel = -1;
    float3 base_rgb = make_float3(0.0f, 0.0f, 0.0f);
    float3 ao_weight = make_float3(0.0f, 0.0f, 0.0f);

    float3 my_p = make_float3(0.0f, 0.0f, 0.0f);
    float3 my_dir = make_float3(0.0f, 1.0f, 0.0f);
    uint32_t my_root = 0u;
    int my_bin = 15;
    int my_slot = -1;

    if (idx < end) {
        int sub = (int)(idx & 1LL);
        long long ray_id = idx >> 1;
        long long rays_per_pix = (long long)rp.spp * rp.ao;
        int q_i = (int)(ray_id / rays_per_pix);
        int rem = (int)(ray_id - (long long)q_i * rays_per_pix);
        int sid = rem / rp.ao;
        int a_idx = rem - sid * rp.ao;

        pixel = __ldg(&q_sao_ref1[q_i]);
        int py = pixel / rp.width;
        int px = pixel - py * rp.width;

        PixelInfo info = pix_info[pixel];
        int hit0_slot = (int)info.prim_data;

        uint32_t cam_key = rp.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
        float cx = fmaf(float(px) + sample_f(cam_key), rp.inv_w_2, -1.0f);
        float cy = fmaf(float(py) + sample_f(cam_key ^ 0xa511e9b3u), -rp.inv_h_2, 1.0f);
        float3 rd = normalize3(make_float3(
            rp.w.x + rp.u.x * cx + rp.v.x * cy,
            rp.w.y + rp.u.y * cx + rp.v.y * cy,
            rp.w.z + rp.u.z * cx + rp.v.z * cy));

        float4 g0f0 = __ldg(&rp.b8_tris[hit0_slot].f0);
        float4 g0f1 = __ldg(&rp.b8_tris[hit0_slot].f1);
        float3 n0 = make_float3(g0f0.w, g0f1.x, g0f1.y);
        float d0 = dot3(n0, rd);
        float t0 = __fdividef(-((rp.eye.x - g0f0.x) * n0.x + (rp.eye.y - g0f0.y) * n0.y + (rp.eye.z - g0f0.z) * n0.z), d0);
        float ndotd0 = d0;
        if (ndotd0 > 0.0f) { n0 = make_float3(-n0.x, -n0.y, -n0.z); ndotd0 = -ndotd0; }

        int orig0 = __ldg(&rp.b8_tri_ids[hit0_slot]);
        float4 sh0 = __ldg(&rp.tri_shade[orig0]);
        float mirror0 = sh0.w;

        float3 p0 = make_float3(
            fmaf(rd.x, t0, rp.eye.x) + n0.x * 0.001f,
            fmaf(rd.y, t0, rp.eye.y) + n0.y * 0.001f,
            fmaf(rd.z, t0, rp.eye.z) + n0.z * 0.001f);

        float3 n_use, p_use, col_use;
        float weight_mul;
        uint32_t sh_mode, sh_cnt, sh_off, ao_mode, ao_cnt, ao_data;
        uint32_t ao_key;

        if (sub == 0) {
            n_use = n0; p_use = p0;
            col_use = make_float3(sh0.x, sh0.y, sh0.z);
            weight_mul = 1.0f - mirror0;
            sh_mode = (info.flags >> 6) & 3u;
            sh_cnt  = (info.flags >> 8) & 15u;
            sh_off  = info.shadow_off;
            ao_mode = (info.flags >> 12) & 3u;
            ao_cnt  = (info.flags >> 14) & 31u;
            ao_data = info.ao_data;
            ao_key  = cam_key + uint32_t(a_idx) * 0x27d4eb2du;
        } else {
            float k2 = 2.0f * ndotd0;
            float3 rdir = normalize3(make_float3(rd.x - n0.x * k2, rd.y - n0.y * k2, rd.z - n0.z * k2));
            int r1_slot = (int)info.ref1_raw.x;
            float4 g1f0 = __ldg(&rp.b8_tris[r1_slot].f0);
            float4 g1f1 = __ldg(&rp.b8_tris[r1_slot].f1);
            float3 n1 = make_float3(g1f0.w, g1f1.x, g1f1.y);
            float d1 = dot3(n1, rdir);
            float t1 = __fdividef(-((p0.x - g1f0.x) * n1.x + (p0.y - g1f0.y) * n1.y + (p0.z - g1f0.z) * n1.z), d1);
            if (d1 > 0.0f) n1 = make_float3(-n1.x, -n1.y, -n1.z);
            p_use = make_float3(fmaf(rdir.x, t1, p0.x) + n1.x * 0.001f,
                                fmaf(rdir.y, t1, p0.y) + n1.y * 0.001f,
                                fmaf(rdir.z, t1, p0.z) + n1.z * 0.001f);
            n_use = n1;
            int orig1 = __ldg(&rp.b8_tri_ids[r1_slot]);
            float4 sh1 = __ldg(&rp.tri_shade[orig1]);
            col_use = make_float3(sh1.x, sh1.y, sh1.z);
            weight_mul = mirror0; // mirror1 == 0 guaranteed by REF1_SINGLE!
            uint32_t rf = info.ref1_raw.w;
            sh_mode = rf & 3u;
            sh_cnt  = (rf >> 2) & 15u;
            sh_off  = info.ref1_raw.y;
            ao_mode = (rf >> 6) & 3u;
            ao_cnt  = (rf >> 8) & 31u;
            ao_data = info.ref1_raw.z;
            ao_key  = cam_key + 0xc2b2ae35u + uint32_t(a_idx) * 0x27d4eb2du;
        }

        if (weight_mul > 0.0f) {
            if (a_idx == 0) {
                float cosine = fmaxf(0.0f, dot3(n_use, rp.light));
                float visible = (sh_mode == SH_LIT) ? 1.0f : 0.0f;
                if (sh_mode == SH_LIST) {
                    bool blk = false;
                    for (uint32_t k = 0; k < sh_cnt; ++k) {
                        int bslot = __ldg(&cand_pool[sh_off + k]);
                        float bt;
                        if (intersect_tri_geom(rp.b8_tris[bslot], p_use, rp.light, 1e6f, bt)) { blk = true; break; }
                    }
                    visible = blk ? 0.0f : 1.0f;
                }
                float amb_add = (ao_mode == AO_OPEN) ? 0.20f : 0.0f;
                float val_base = (0.08f + amb_add + 0.72f * cosine * visible) * weight_mul;
                base_rgb = make_float3(val_base * col_use.x, val_base * col_use.y, val_base * col_use.z);
            }

            if (ao_mode != AO_OPEN) {
                float3 tx;
                if (fabsf(n_use.z) < 0.8f) {
                    float inv = rsqrtf(n_use.x * n_use.x + n_use.y * n_use.y);
                    tx = make_float3(-n_use.y * inv, n_use.x * inv, 0.0f);
                } else {
                    float inv = rsqrtf(n_use.x * n_use.x + n_use.z * n_use.z);
                    tx = make_float3(n_use.z * inv, 0.0f, -n_use.x * inv);
                }
                float3 ty = cross3(n_use, tx);
                float ax = 2.0f * sample_f(ao_key ^ 0x68bc21ebu) - 1.0f;
                float ay = 2.0f * sample_f(ao_key ^ 0x02e5be93u) - 1.0f;
                float az = 0.25f + 0.75f * sample_f(ao_key ^ 0x967a889bu);
                my_dir = normalize3(make_float3(
                    tx.x * ax + ty.x * ay + n_use.x * az,
                    tx.y * ax + ty.y * ay + n_use.y * az,
                    tx.z * ax + ty.z * ay + n_use.z * az));
                float w_ao = 0.20f * weight_mul / float(rp.ao);

                if (ao_mode == AO_LIST) {
                    bool blk = false;
                    for (uint32_t k = 0; k < ao_cnt; ++k) {
                        int bslot = __ldg(&cand_pool[ao_data + k]);
                        float bt;
                        if (intersect_tri_geom(rp.b8_tris[bslot], p_use, my_dir, rp.ao_radius, bt)) { blk = true; break; }
                    }
                    if (!blk) {
                        base_rgb.x += w_ao * col_use.x;
                        base_rgb.y += w_ao * col_use.y;
                        base_rgb.z += w_ao * col_use.z;
                    }
                } else {
                    my_p = p_use;
                    my_root = (ao_cnt << 28) | (ao_data & 0x0FFFFFFFu);
                    ao_weight = make_float3(w_ao * col_use.x, w_ao * col_use.y, w_ao * col_use.z);
                    my_bin = (my_dir.x < 0.0f ? 1 : 0) | (my_dir.y < 0.0f ? 2 : 0) | (my_dir.z < 0.0f ? 4 : 0)
                           | ((fabsf(my_dir.x) > fabsf(my_dir.z)) ? 8 : 0);
                    my_slot = atomicAdd(&s_bin_cnt[my_bin], 1);
                }
            }
        }
    }
    __syncthreads();

    if (tid == 0) {
        int sum = 0;
        for (int b = 0; b < 16; ++b) {
            s_bin_off[b] = sum;
            sum += s_bin_cnt[b];
        }
    }
    __syncthreads();

    int total_active = s_bin_off[15] + s_bin_cnt[15];
    if (my_slot >= 0) {
        int dst = s_bin_off[my_bin] + my_slot;
        sm.sort.p[dst] = my_p;
        sm.sort.dir[dst] = my_dir;
        sm.sort.root[dst] = my_root;
        s_src_tid[dst] = tid;
    }
    __syncthreads();

    float3 tr_p = make_float3(0.0f, 0.0f, 0.0f), tr_dir = make_float3(0.0f, 1.0f, 0.0f);
    uint32_t tr_root = 0u;
    if (tid < total_active) {
        tr_p = sm.sort.p[tid];
        tr_dir = sm.sort.dir[tid];
        tr_root = sm.sort.root[tid];
    }
    __syncthreads();

    if (tid < total_active) {
        int open = traverse_bvh8_any<AO_BLOCK>(rp.b8_nodes, rp.b8_tris, sm.s_stack, tr_p, tr_dir, rp.ao_radius, tr_root, cand_pool) ? 0 : 1;
        s_open_res[s_src_tid[tid]] = open;
    }
    __syncthreads();

    float3 res = make_float3(0.0f, 0.0f, 0.0f);
    if (pixel >= 0) {
        float op = (float)s_open_res[tid];
        res.x = base_rgb.x + op * ao_weight.x;
        res.y = base_rgb.y + op * ao_weight.y;
        res.z = base_rgb.z + op * ao_weight.z;
    }

    warp_accumulate_rgb(pixel, res, rp.inv_spp, out_rgb);
}

// ---------- Wave 7C-v2: Zero-Call Zero-Spill 2-Phase SMEM-Sorted-AO High-Occupancy Kernels ----------

static constexpr int TRACE_BLOCK = 128;

// Dedicated rare-bounce overflow kernel (depth >= 2 reflections & rare fallback mirrors)
// Persistent grid stride -> ZERO host syncs, exits in 2 us when *rare_cnt == 0!
__global__ __launch_bounds__(TRACE_BLOCK, 6)
void k_trace_rare_bounces(
    RenderParams rp,
    const float4* __restrict__ rare_o,
    const float4* __restrict__ rare_d,
    const float2* __restrict__ rare_td,
    const int*    __restrict__ rare_cnt,
    float*        __restrict__ out_rgb)
{
    int n = *rare_cnt;
    if (n <= 0) return;

    __shared__ uint2 s_stack[SMEM_STACK * TRACE_BLOCK];
    const float inv_spp = rp.inv_spp;
    int stride = gridDim.x * blockDim.x;
    for (int i = blockIdx.x * blockDim.x + threadIdx.x; i < n; i += stride) {
        float4 o4 = __ldg(&rare_o[i]);
        float4 d4 = __ldg(&rare_d[i]);
        float2 td = __ldg(&rare_td[i]);
        float3 ro = make_float3(o4.x, o4.y, o4.z);
        int pixel = __float_as_int(o4.w);
        float3 rd = make_float3(d4.x, d4.y, d4.z);
        uint32_t cam_key = __float_as_uint(d4.w);
        float through = td.x;
        int start_depth = (int)__float_as_uint(td.y);

        float3 res = make_float3(0.0f, 0.0f, 0.0f);
        trace_bounces<TRACE_BLOCK>(rp, s_stack, cam_key, ro, rd, through, start_depth, res);
        if (pixel >= 0 && (res.x != 0.0f || res.y != 0.0f || res.z != 0.0f)) {
            atomicAdd(&out_rgb[3 * pixel + 0], res.x * inv_spp);
            atomicAdd(&out_rgb[3 * pixel + 1], res.y * inv_spp);
            atomicAdd(&out_rgb[3 * pixel + 2], res.z * inv_spp);
        }
    }
}

static constexpr int WARP_AO_STACK = 6; // 6 * 32 * 8 = 1536 B/warp -> 4 warps = 6144 B -> <= 8192 B total -> 64 KB L1!

__device__ __forceinline__ float shade_ao_multi_inline(
    const RenderParams& rp,
    uint2* __restrict__ s_stack,
    float3 p, float3 n,
    uint32_t ao_base_key, uint32_t ao_root,
    const int* __restrict__ cand_pool = nullptr)
{
    float3 tx;
    if (fabsf(n.z) < 0.8f) {
        float inv = rsqrtf(n.x * n.x + n.y * n.y);
        tx = make_float3(-n.y * inv, n.x * inv, 0.0f);
    } else {
        float inv = rsqrtf(n.x * n.x + n.z * n.z);
        tx = make_float3(n.z * inv, 0.0f, -n.x * inv);
    }
    float3 ty = cross3(n, tx);
    int open = 0;
    for (int a = 0; a < rp.ao; ++a) {
        uint32_t key = ao_base_key + uint32_t(a) * 0x27d4eb2du;
        float ax = 2.0f * sample_f(key ^ 0x68bc21ebu) - 1.0f;
        float ay = 2.0f * sample_f(key ^ 0x02e5be93u) - 1.0f;
        float az = 0.25f + 0.75f * sample_f(key ^ 0x967a889bu);
        float3 adir = normalize3(make_float3(
            tx.x * ax + ty.x * ay + n.x * az,
            tx.y * ax + ty.y * ay + n.y * az,
            tx.z * ax + ty.z * ay + n.z * az));
        open += !traverse_bvh8_any<32, WARP_AO_STACK>(rp.b8_nodes, rp.b8_tris, s_stack, p, adir, rp.ao_radius, ao_root, cand_pool);
    }
    return __fdividef(float(open), float(rp.ao));
}

__device__ __forceinline__ float3 make_ao_dir_0(float3 n, uint32_t key) {
    float3 tx;
    if (fabsf(n.z) < 0.8f) {
        float inv = rsqrtf(n.x * n.x + n.y * n.y);
        tx = make_float3(-n.y * inv, n.x * inv, 0.0f);
    } else {
        float inv = rsqrtf(n.x * n.x + n.z * n.z);
        tx = make_float3(n.z * inv, 0.0f, -n.x * inv);
    }
    float3 ty = cross3(n, tx);
    float ax = 2.0f * sample_f(key ^ 0x68bc21ebu) - 1.0f;
    float ay = 2.0f * sample_f(key ^ 0x02e5be93u) - 1.0f;
    float az = 0.25f + 0.75f * sample_f(key ^ 0x967a889bu);
    return normalize3(make_float3(
        tx.x * ax + ty.x * ay + n.x * az,
        tx.y * ax + ty.y * ay + n.y * az,
        tx.z * ax + ty.z * ay + n.z * az));
}

__device__ __forceinline__ void push_rare_bounce(
    float3 ro, int pixel, float3 rd, uint32_t cam_key, float through, uint32_t start_depth,
    float4* __restrict__ rare_o, float4* __restrict__ rare_d, float2* __restrict__ rare_td,
    int* __restrict__ rare_cnt)
{
    int dst = atomicAdd(rare_cnt, 1);
    if (dst < RARE_CAP) {
        rare_o[dst]  = make_float4(ro.x, ro.y, ro.z, __int_as_float(pixel));
        rare_d[dst]  = make_float4(rd.x, rd.y, rd.z, __uint_as_float(cam_key));
        rare_td[dst] = make_float2(through, __uint_as_float(start_depth));
    }
}

// Wave 9E-1: Warp-Private SMEM + ZERO-BARRIER Warp-Local Octant Sort (0 __syncthreads(), 6-deep SMEM stack!)
union WarpAoSmem {
    uint2 s_stack[WARP_AO_STACK * 32]; // 1536 B per warp (strided by 32 -> 0 bank conflicts!)
    struct {
        float3   p[32];    // 384 B
        float3   dir[32];  // 384 B
        uint32_t root[32]; // 128 B
        uint8_t  src[32];  // 32 B
        uint8_t  res[32];  // 32 B
    } sort;                // 960 B <= 1536 B
};

#define WARP_AO_SORTED_PASS(HAS_AO, P_IN, ADIR_IN, ROOT_IN, POOL_IN, PIX_IN) do { \
    const int _lane = tid & 31; \
    WarpAoSmem& _wsm = sm[tid >> 5]; \
    if (__any_sync(0xFFFFFFFFu, (HAS_AO))) { \
        uint32_t _oct = (HAS_AO) ? ((((ADIR_IN).x < 0.0f) ? 1u : 0u) | (((ADIR_IN).y < 0.0f) ? 2u : 0u) | (((ADIR_IN).z < 0.0f) ? 4u : 0u)) : 8u; \
        int _my_dst = 0, _tot = 0; \
        for (uint32_t _b = 0; _b < 8; ++_b) { \
            unsigned _bm = __ballot_sync(0xFFFFFFFFu, _oct == _b); \
            if (_oct == _b) _my_dst = _tot + __popc(_bm & ((1u << _lane) - 1u)); \
            _tot += __popc(_bm); \
        } \
        if (HAS_AO) { \
            _wsm.sort.p[_my_dst]    = (P_IN); \
            _wsm.sort.dir[_my_dst]  = (ADIR_IN); \
            _wsm.sort.root[_my_dst] = (ROOT_IN); \
            _wsm.sort.src[_my_dst]  = (uint8_t)_lane; \
        } \
        __syncwarp(); \
        float3 _tr_p = make_float3(0.0f, 0.0f, 0.0f), _tr_dir = make_float3(0.0f, 1.0f, 0.0f); \
        uint32_t _tr_root = 0u; \
        uint8_t _tr_src = 0; \
        if (_lane < _tot) { \
            _tr_p    = _wsm.sort.p[_lane]; \
            _tr_dir  = _wsm.sort.dir[_lane]; \
            _tr_root = _wsm.sort.root[_lane]; \
            _tr_src  = _wsm.sort.src[_lane]; \
        } \
        __syncwarp(); \
        uint8_t _open = 0; \
        if (_lane < _tot) { \
            _open = traverse_bvh8_any<32, WARP_AO_STACK>(rp.b8_nodes, rp.b8_tris, _wsm.s_stack, _tr_p, _tr_dir, rp.ao_radius, _tr_root, (POOL_IN)) ? 0 : 1; \
        } \
        __syncwarp(); \
        _wsm.sort.res[_lane] = 0; \
        __syncwarp(); \
        if (_lane < _tot) _wsm.sort.res[_tr_src] = _open; \
        __syncwarp(); \
        uint8_t _is_op = _wsm.sort.res[_lane]; \
        float3 _ao_res = _is_op ? s_ao_w[tid] : make_float3(0.0f, 0.0f, 0.0f); \
        warp_accumulate_rgb((PIX_IN), _ao_res, 1.0f, out_rgb); \
    } \
} while (0)

__device__ __forceinline__ void reconstruct_d0_reflect(
    const RenderParams& rp, int pix, int sid, int hit0_slot,
    float3& out_p0, float3& out_rdir, float& out_mirror, uint32_t& out_cam_key)
{
    int py = pix / rp.width;
    int px = pix - py * rp.width;
    out_cam_key = rp.seed + uint32_t(pix) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
    float cx = fmaf(float(px) + sample_f(out_cam_key), rp.inv_w_2, -1.0f);
    float cy = fmaf(float(py) + sample_f(out_cam_key ^ 0xa511e9b3u), -rp.inv_h_2, 1.0f);
    float3 rd = normalize3(make_float3(
        rp.w.x + rp.u.x * cx + rp.v.x * cy,
        rp.w.y + rp.u.y * cx + rp.v.y * cy,
        rp.w.z + rp.u.z * cx + rp.v.z * cy));
    float4 gf0 = __ldg(&rp.b8_tris[hit0_slot].f0);
    float4 gf1 = __ldg(&rp.b8_tris[hit0_slot].f1);
    float3 n = make_float3(gf0.w, gf1.x, gf1.y);
    float denom = dot3(n, rd);
    float inv_denom = __fdividef(1.0f, denom);
    float hit_t = -((rp.eye.x - gf0.x) * n.x + (rp.eye.y - gf0.y) * n.y + (rp.eye.z - gf0.z) * n.z) * inv_denom;
    float ndotd = denom;
    if (ndotd > 0.0f) { n = make_float3(-n.x, -n.y, -n.z); ndotd = -ndotd; }
    int orig_id = __ldg(&rp.b8_tri_ids[hit0_slot]);
    out_mirror = __ldg(&rp.tri_shade[orig_id]).w;
    out_p0 = make_float3(fmaf(rd.x, hit_t, rp.eye.x) + n.x * 0.001f,
                         fmaf(rd.y, hit_t, rp.eye.y) + n.y * 0.001f,
                         fmaf(rd.z, hit_t, rp.eye.z) + n.z * 0.001f);
    float k2 = 2.0f * ndotd;
    out_rdir = normalize3(make_float3(rd.x - n.x * k2, rd.y - n.y * k2, rd.z - n.z * k2));
}

// Bucket 1C-List: Dedicated ZERO-Closest-Hit ZERO-BARRIER Kernel for REF1_LIST Single-Triangle Pixels!
template<bool AO_IS_ONE>
__global__ __launch_bounds__(AO_BLOCK, 7)
void k_shade_strace_list(
    RenderParams rp,
    const int* __restrict__ q_strace_list,
    const PixelInfo* __restrict__ pix_info,
    const int* __restrict__ cand_pool,
    long long offset, long long end,
    float4* __restrict__ rare_o, float4* __restrict__ rare_d, float2* __restrict__ rare_td,
    int* __restrict__ rare_cnt,
    float* __restrict__ out_rgb)
{
    __shared__ WarpAoSmem  sm[AO_BLOCK / 32];
    __shared__ float3      s_ao_w[AO_BLOCK];
    __shared__ uint8_t     s_need_d1[AO_BLOCK];

    const int tid = threadIdx.x;
    uint2* w_stack = sm[tid >> 5].s_stack;
    const float inv_spp = rp.inv_spp;
    long long idx = offset + (long long)blockIdx.x * AO_BLOCK + tid;

    int pixel = -1;
    float3 base_rgb = make_float3(0.0f, 0.0f, 0.0f);
    bool has_ao0 = false;
    float3 p0 = make_float3(0.0f, 0.0f, 0.0f), adir0 = make_float3(0.0f, 1.0f, 0.0f);
    uint32_t ao0_root = 0u;
    s_need_d1[tid] = 0;

    if (idx < end) {
        int q_i = (int)(idx / rp.spp);
        int sid = (int)(idx - (long long)q_i * rp.spp);
        pixel = __ldg(&q_strace_list[q_i]);
        int py = pixel / rp.width;
        int px = pixel - py * rp.width;

        PixelInfo info = pix_info[pixel];
        int hit_slot     = (int)info.prim_data;
        uint32_t sh_mode = (info.flags >> 6) & 3u;
        uint32_t sh_cnt  = (info.flags >> 8) & 15u;
        uint32_t ao_mode = (info.flags >> 12) & 3u;
        uint32_t ao_cnt  = (info.flags >> 14) & 31u;

        uint32_t cam_key = rp.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
        float cx = fmaf(float(px) + sample_f(cam_key), rp.inv_w_2, -1.0f);
        float cy = fmaf(float(py) + sample_f(cam_key ^ 0xa511e9b3u), -rp.inv_h_2, 1.0f);
        float3 rd = normalize3(make_float3(
            rp.w.x + rp.u.x * cx + rp.v.x * cy,
            rp.w.y + rp.u.y * cx + rp.v.y * cy,
            rp.w.z + rp.u.z * cx + rp.v.z * cy));

        float4 gf0 = __ldg(&rp.b8_tris[hit_slot].f0);
        float4 gf1 = __ldg(&rp.b8_tris[hit_slot].f1);
        float3 n = make_float3(gf0.w, gf1.x, gf1.y);
        float denom = dot3(n, rd);
        float hit_t = __fdividef(-((rp.eye.x - gf0.x) * n.x + (rp.eye.y - gf0.y) * n.y + (rp.eye.z - gf0.z) * n.z), denom);
        float ndotd = denom;
        if (ndotd > 0.0f) { n = make_float3(-n.x, -n.y, -n.z); ndotd = -ndotd; }

        int orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);
        float4 sh = __ldg(&rp.tri_shade[orig_id]);
        float mirror = sh.w;
        p0 = make_float3(fmaf(rd.x, hit_t, rp.eye.x) + n.x * 0.001f,
                         fmaf(rd.y, hit_t, rp.eye.y) + n.y * 0.001f,
                         fmaf(rd.z, hit_t, rp.eye.z) + n.z * 0.001f);

        if (mirror > 0.0f && rp.max_depth > 1) s_need_d1[tid] = 1;

        if (mirror < 1.0f) {
            float cosine = dot3(n, rp.light);
            float visible = 0.0f;
            if (cosine > 0.0f) {
                if (sh_mode == SH_LIT) visible = 1.0f;
                else if (sh_mode == SH_LIST) {
                    bool blk = false;
                    for (uint32_t k = 0; k < sh_cnt; ++k) {
                        int bslot = __ldg(&cand_pool[info.shadow_off + k]);
                        float bt;
                        if (intersect_tri_geom(rp.b8_tris[bslot], p0, rp.light, 1e6f, bt)) { blk = true; break; }
                    }
                    visible = blk ? 0.0f : 1.0f;
                } else if (sh_mode == SH_FALLBACK) {
                    visible = traverse_bvh8_shadow<32, WARP_AO_STACK>(rp, w_stack, p0) ? 0.0f : 1.0f;
                }
            } else cosine = 0.0f;

            float amb = (rp.ao == 0 || ao_mode == AO_OPEN) ? 1.0f : 0.0f;
            if (rp.ao > 0 && ao_mode != AO_OPEN) {
                if (ao_mode == AO_LIST) {
                    float3 tx;
                    if (fabsf(n.z) < 0.8f) { float inv = rsqrtf(n.x*n.x + n.y*n.y); tx = make_float3(-n.y*inv, n.x*inv, 0.0f); }
                    else { float inv = rsqrtf(n.x*n.x + n.z*n.z); tx = make_float3(n.z*inv, 0.0f, -n.x*inv); }
                    float3 ty = cross3(n, tx);
                    int open = 0;
                    for (int a = 0; a < rp.ao; ++a) {
                        uint32_t key = cam_key + uint32_t(a) * 0x27d4eb2du;
                        float ax = 2.0f * sample_f(key ^ 0x68bc21ebu) - 1.0f;
                        float ay = 2.0f * sample_f(key ^ 0x02e5be93u) - 1.0f;
                        float az = 0.25f + 0.75f * sample_f(key ^ 0x967a889bu);
                        float3 ad = normalize3(make_float3(tx.x*ax + ty.x*ay + n.x*az, tx.y*ax + ty.y*ay + n.y*az, tx.z*ax + ty.z*ay + n.z*az));
                        bool blk = false;
                        for (uint32_t k = 0; k < ao_cnt; ++k) {
                            int bslot = __ldg(&cand_pool[info.ao_data + k]);
                            float bt;
                            if (intersect_tri_geom(rp.b8_tris[bslot], p0, ad, rp.ao_radius, bt)) { blk = true; break; }
                        }
                        open += !blk;
                    }
                    amb = __fdividef(float(open), float(rp.ao));
                } else if constexpr (AO_IS_ONE) {
                    has_ao0 = true;
                    ao0_root = (ao_cnt << 28) | (info.ao_data & 0x0FFFFFFFu);
                    adir0 = make_ao_dir_0(n, cam_key);
                    float w = 0.20f * (1.0f - mirror) * inv_spp;
                    s_ao_w[tid] = make_float3(w * sh.x, w * sh.y, w * sh.z);
                } else {
                    amb = shade_ao_multi_inline(rp, w_stack, p0, n, cam_key, (ao_cnt << 28) | (info.ao_data & 0x0FFFFFFFu), cand_pool);
                }
            }
            float val = (0.08f + 0.20f * amb + 0.72f * cosine * visible) * (1.0f - mirror);
            base_rgb = make_float3(val * sh.x, val * sh.y, val * sh.z);
        }
    }
    warp_accumulate_rgb(pixel, base_rgb, inv_spp, out_rgb);

    if constexpr (AO_IS_ONE) {
        WARP_AO_SORTED_PASS(has_ao0, p0, adir0, ao0_root, cand_pool, pixel);
    }

    // Stage 2: Depth-1 REF1_LIST (ZERO closest-hit BVH8, ZERO block barriers!)
    uint8_t need_d1 = s_need_d1[tid];
    if (!__any_sync(0xFFFFFFFFu, need_d1 != 0)) return;

    float3 d1_rgb = make_float3(0.0f, 0.0f, 0.0f);
    bool has_ao1 = false;
    float3 p1 = make_float3(0.0f, 0.0f, 0.0f), adir1 = make_float3(0.0f, 1.0f, 0.0f);

    if (need_d1) {
        int q_i = (int)(idx / rp.spp);
        int sid = (int)(idx - (long long)q_i * rp.spp);
        PixelInfo info = pix_info[pixel];
        float3 c_p, c_rdir; float c_mirror; uint32_t c_cam_key;
        reconstruct_d0_reflect(rp, pixel, sid, (int)info.prim_data, c_p, c_rdir, c_mirror, c_cam_key);

        uint32_t r_off = info.ref1_raw.x, r_cnt = info.ref1_raw.y;
        float hit1_t = 1e20f;
        int hit1_slot = -1;
        for (uint32_t k = 0; k < r_cnt; ++k) {
            int cslot = __ldg(&cand_pool[r_off + k]);
            float ct;
            if (intersect_tri_geom(rp.b8_tris[cslot], c_p, c_rdir, hit1_t, ct)) { hit1_t = ct; hit1_slot = cslot; }
        }
        if (hit1_slot < 0) {
            float3 sk = sky_color(c_rdir);
            d1_rgb = make_float3(c_mirror * sk.x, c_mirror * sk.y, c_mirror * sk.z);
        } else {
            float4 g1f0 = __ldg(&rp.b8_tris[hit1_slot].f0);
            float4 g1f1 = __ldg(&rp.b8_tris[hit1_slot].f1);
            float3 n1 = make_float3(g1f0.w, g1f1.x, g1f1.y);
            float nd1 = dot3(n1, c_rdir);
            if (nd1 > 0.0f) { n1 = make_float3(-n1.x, -n1.y, -n1.z); nd1 = -nd1; }
            int orig1 = __ldg(&rp.b8_tri_ids[hit1_slot]);
            float4 sh1 = __ldg(&rp.tri_shade[orig1]);
            float m1 = sh1.w;
            p1 = make_float3(fmaf(c_rdir.x, hit1_t, c_p.x) + n1.x * 0.001f,
                             fmaf(c_rdir.y, hit1_t, c_p.y) + n1.y * 0.001f,
                             fmaf(c_rdir.z, hit1_t, c_p.z) + n1.z * 0.001f);
            if (m1 < 1.0f) {
                float cos1 = dot3(n1, rp.light);
                float vis1 = 0.0f;
                if (cos1 > 0.0f) vis1 = traverse_bvh8_shadow<32, WARP_AO_STACK>(rp, w_stack, p1) ? 0.0f : 1.0f;
                else cos1 = 0.0f;
                float amb1 = (rp.ao == 0) ? 1.0f : 0.0f;
                if constexpr (AO_IS_ONE) {
                    has_ao1 = true;
                    adir1 = make_ao_dir_0(n1, c_cam_key + 0xc2b2ae35u);
                    float w1 = 0.20f * (1.0f - m1) * c_mirror * inv_spp;
                    s_ao_w[tid] = make_float3(w1 * sh1.x, w1 * sh1.y, w1 * sh1.z);
                } else if (rp.ao > 0) {
                    amb1 = shade_ao_multi_inline(rp, w_stack, p1, n1, c_cam_key + 0xc2b2ae35u, 0u);
                }
                float val1 = (0.08f + 0.20f * amb1 + 0.72f * cos1 * vis1) * (1.0f - m1) * c_mirror;
                d1_rgb = make_float3(val1 * sh1.x, val1 * sh1.y, val1 * sh1.z);
            }
            if (m1 > 0.0f && rp.max_depth > 2) {
                float k2b = 2.0f * nd1;
                float3 rdir2 = normalize3(make_float3(c_rdir.x - n1.x * k2b, c_rdir.y - n1.y * k2b, c_rdir.z - n1.z * k2b));
                push_rare_bounce(p1, pixel, rdir2, c_cam_key, c_mirror * m1, 2u, rare_o, rare_d, rare_td, rare_cnt);
            }
        }
    }
    warp_accumulate_rgb(pixel, d1_rgb, inv_spp, out_rgb);

    if constexpr (AO_IS_ONE) {
        WARP_AO_SORTED_PASS(has_ao1, p1, adir1, 0u, nullptr, pixel);
    }
}

// Bucket 1C: ZERO-BARRIER Stage1->Stage2 Single-Triangle Trace Kernel (REF1_TRACE / REF1_SINGLE / nomir)
template<bool AO_IS_ONE>
__global__ __launch_bounds__(AO_BLOCK, 7)
void k_shade_strace(
    RenderParams rp,
    const int* __restrict__ q_strace,
    const PixelInfo* __restrict__ pix_info,
    const int* __restrict__ cand_pool,
    long long offset, long long end,
    float4* __restrict__ rare_o, float4* __restrict__ rare_d, float2* __restrict__ rare_td,
    int* __restrict__ rare_cnt,
    float* __restrict__ out_rgb)
{
    __shared__ WarpAoSmem  sm[AO_BLOCK / 32];
    __shared__ float3      s_ao_w[AO_BLOCK];
    __shared__ uint8_t     s_need_d1[AO_BLOCK];

    const int tid = threadIdx.x;
    uint2* w_stack = sm[tid >> 5].s_stack;
    const float inv_spp = rp.inv_spp;
    long long idx = offset + (long long)blockIdx.x * AO_BLOCK + tid;

    int pixel = -1;
    float3 base_rgb = make_float3(0.0f, 0.0f, 0.0f);
    bool has_ao0 = false;
    float3 p0 = make_float3(0.0f, 0.0f, 0.0f), adir0 = make_float3(0.0f, 1.0f, 0.0f);
    uint32_t ao0_root = 0u;
    s_need_d1[tid] = 0;

    if (idx < end) {
        int q_i = (int)(idx / rp.spp);
        int sid = (int)(idx - (long long)q_i * rp.spp);
        pixel = __ldg(&q_strace[q_i]);
        int py = pixel / rp.width;
        int px = pixel - py * rp.width;

        PixelInfo info = pix_info[pixel];
        int hit_slot       = (int)info.prim_data;
        uint32_t sh_mode   = (info.flags >> 6) & 3u;
        uint32_t sh_cnt    = (info.flags >> 8) & 15u;
        uint32_t ao_mode   = (info.flags >> 12) & 3u;
        uint32_t ao_cnt    = (info.flags >> 14) & 31u;
        uint32_t ref1_mode = (info.flags >> 19) & 7u;

        uint32_t cam_key = rp.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
        float cx = fmaf(float(px) + sample_f(cam_key), rp.inv_w_2, -1.0f);
        float cy = fmaf(float(py) + sample_f(cam_key ^ 0xa511e9b3u), -rp.inv_h_2, 1.0f);
        float3 rd = normalize3(make_float3(
            rp.w.x + rp.u.x * cx + rp.v.x * cy,
            rp.w.y + rp.u.y * cx + rp.v.y * cy,
            rp.w.z + rp.u.z * cx + rp.v.z * cy));

        float4 gf0 = __ldg(&rp.b8_tris[hit_slot].f0);
        float4 gf1 = __ldg(&rp.b8_tris[hit_slot].f1);
        float3 n = make_float3(gf0.w, gf1.x, gf1.y);
        float denom = dot3(n, rd);
        float hit_t = __fdividef(-((rp.eye.x - gf0.x) * n.x + (rp.eye.y - gf0.y) * n.y + (rp.eye.z - gf0.z) * n.z), denom);
        float ndotd = denom;
        if (ndotd > 0.0f) { n = make_float3(-n.x, -n.y, -n.z); ndotd = -ndotd; }

        int orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);
        float4 sh = __ldg(&rp.tri_shade[orig_id]);
        float mirror = sh.w;
        p0 = make_float3(fmaf(rd.x, hit_t, rp.eye.x) + n.x * 0.001f,
                         fmaf(rd.y, hit_t, rp.eye.y) + n.y * 0.001f,
                         fmaf(rd.z, hit_t, rp.eye.z) + n.z * 0.001f);

        if (mirror < 1.0f) {
            float cosine = dot3(n, rp.light);
            float visible = 0.0f;
            if (cosine > 0.0f) {
                if (sh_mode == SH_LIT) visible = 1.0f;
                else if (sh_mode == SH_LIST) {
                    bool blk = false;
                    for (uint32_t k = 0; k < sh_cnt; ++k) {
                        int bslot = __ldg(&cand_pool[info.shadow_off + k]);
                        float bt;
                        if (intersect_tri_geom(rp.b8_tris[bslot], p0, rp.light, 1e6f, bt)) { blk = true; break; }
                    }
                    visible = blk ? 0.0f : 1.0f;
                } else if (sh_mode == SH_FALLBACK) {
                    visible = traverse_bvh8_shadow<32, WARP_AO_STACK>(rp, w_stack, p0) ? 0.0f : 1.0f;
                }
            } else cosine = 0.0f;

            float amb = (rp.ao == 0 || ao_mode == AO_OPEN) ? 1.0f : 0.0f;
            if (rp.ao > 0 && ao_mode != AO_OPEN) {
                if (ao_mode == AO_LIST) {
                    float3 tx;
                    if (fabsf(n.z) < 0.8f) { float inv = rsqrtf(n.x*n.x + n.y*n.y); tx = make_float3(-n.y*inv, n.x*inv, 0.0f); }
                    else { float inv = rsqrtf(n.x*n.x + n.z*n.z); tx = make_float3(n.z*inv, 0.0f, -n.x*inv); }
                    float3 ty = cross3(n, tx);
                    int open = 0;
                    for (int a = 0; a < rp.ao; ++a) {
                        uint32_t key = cam_key + uint32_t(a) * 0x27d4eb2du;
                        float ax = 2.0f * sample_f(key ^ 0x68bc21ebu) - 1.0f;
                        float ay = 2.0f * sample_f(key ^ 0x02e5be93u) - 1.0f;
                        float az = 0.25f + 0.75f * sample_f(key ^ 0x967a889bu);
                        float3 ad = normalize3(make_float3(tx.x*ax + ty.x*ay + n.x*az, tx.y*ax + ty.y*ay + n.y*az, tx.z*ax + ty.z*ay + n.z*az));
                        bool blk = false;
                        for (uint32_t k = 0; k < ao_cnt; ++k) {
                            int bslot = __ldg(&cand_pool[info.ao_data + k]);
                            float bt;
                            if (intersect_tri_geom(rp.b8_tris[bslot], p0, ad, rp.ao_radius, bt)) { blk = true; break; }
                        }
                        open += !blk;
                    }
                    amb = __fdividef(float(open), float(rp.ao));
                } else if constexpr (AO_IS_ONE) {
                    has_ao0 = true;
                    ao0_root = (ao_cnt << 28) | (info.ao_data & 0x0FFFFFFFu);
                    adir0 = make_ao_dir_0(n, cam_key);
                    float w = 0.20f * (1.0f - mirror) * inv_spp;
                    s_ao_w[tid] = make_float3(w * sh.x, w * sh.y, w * sh.z);
                } else {
                    amb = shade_ao_multi_inline(rp, w_stack, p0, n, cam_key, (ao_cnt << 28) | (info.ao_data & 0x0FFFFFFFu), cand_pool);
                }
            }
            float val = (0.08f + 0.20f * amb + 0.72f * cosine * visible) * (1.0f - mirror);
            base_rgb = make_float3(val * sh.x, val * sh.y, val * sh.z);
        }

        if (mirror > 0.0f && rp.max_depth > 1) {
            if (ref1_mode == REF1_CONST) {
                base_rgb.x += info.ref1_rgb.x; base_rgb.y += info.ref1_rgb.y; base_rgb.z += info.ref1_rgb.z;
            } else if (ref1_mode == REF1_SKY) {
                float k2 = 2.0f * ndotd;
                float3 rdir = normalize3(make_float3(rd.x - n.x * k2, rd.y - n.y * k2, rd.z - n.z * k2));
                float3 sk = sky_color(rdir);
                base_rgb.x += mirror * sk.x; base_rgb.y += mirror * sk.y; base_rgb.z += mirror * sk.z;
            } else {
                s_need_d1[tid] = 1;
            }
        }
    }
    warp_accumulate_rgb(pixel, base_rgb, inv_spp, out_rgb);

    if constexpr (AO_IS_ONE) {
        WARP_AO_SORTED_PASS(has_ao0, p0, adir0, ao0_root, cand_pool, pixel);
    }

    // Stage 2: Depth-1 Reflection (REF1_TRACE or REF1_SINGLE, ZERO block barriers!)
    uint8_t need_d1 = s_need_d1[tid];
    if (!__any_sync(0xFFFFFFFFu, need_d1 != 0)) return;

    float3 d1_rgb = make_float3(0.0f, 0.0f, 0.0f);
    bool has_ao1 = false;
    float3 p1 = make_float3(0.0f, 0.0f, 0.0f), adir1 = make_float3(0.0f, 1.0f, 0.0f);
    uint32_t ao1_root = 0u;

    if (need_d1) {
        int q_i = (int)(idx / rp.spp);
        int sid = (int)(idx - (long long)q_i * rp.spp);
        PixelInfo info = pix_info[pixel];
        float3 c_p, c_rdir; float c_mirror; uint32_t c_cam_key;
        reconstruct_d0_reflect(rp, pixel, sid, (int)info.prim_data, c_p, c_rdir, c_mirror, c_cam_key);

        uint32_t ref1_mode = (info.flags >> 19) & 7u;
        if (ref1_mode == REF1_SINGLE) {
            int r1_slot = (int)info.ref1_raw.x;
            uint32_t r1_sh_off = info.ref1_raw.y, r1_ao_data = info.ref1_raw.z, rf = info.ref1_raw.w;
            uint32_t sh1_mode = rf & 3u, sh1_cnt = (rf >> 2) & 15u;
            uint32_t ao1_mode = (rf >> 6) & 3u, ao1_cnt = (rf >> 8) & 31u;

            float4 g1f0 = __ldg(&rp.b8_tris[r1_slot].f0);
            float4 g1f1 = __ldg(&rp.b8_tris[r1_slot].f1);
            float3 n1 = make_float3(g1f0.w, g1f1.x, g1f1.y);
            float d1 = dot3(n1, c_rdir);
            float t1 = __fdividef(-((c_p.x - g1f0.x) * n1.x + (c_p.y - g1f0.y) * n1.y + (c_p.z - g1f0.z) * n1.z), d1);
            if (d1 > 0.0f) n1 = make_float3(-n1.x, -n1.y, -n1.z);
            p1 = make_float3(fmaf(c_rdir.x, t1, c_p.x) + n1.x * 0.001f,
                             fmaf(c_rdir.y, t1, c_p.y) + n1.y * 0.001f,
                             fmaf(c_rdir.z, t1, c_p.z) + n1.z * 0.001f);
            int orig1 = __ldg(&rp.b8_tri_ids[r1_slot]);
            float4 sh1 = __ldg(&rp.tri_shade[orig1]);

            float cos1 = dot3(n1, rp.light);
            float vis1 = 0.0f;
            if (cos1 > 0.0f) {
                if (sh1_mode == SH_LIT) vis1 = 1.0f;
                else if (sh1_mode == SH_LIST) {
                    bool blk = false;
                    for (uint32_t k = 0; k < sh1_cnt; ++k) {
                        int bslot = __ldg(&cand_pool[r1_sh_off + k]);
                        float bt;
                        if (intersect_tri_geom(rp.b8_tris[bslot], p1, rp.light, 1e6f, bt)) { blk = true; break; }
                    }
                    vis1 = blk ? 0.0f : 1.0f;
                } else if (sh1_mode == SH_FALLBACK) {
                    vis1 = traverse_bvh8_shadow<32, WARP_AO_STACK>(rp, w_stack, p1) ? 0.0f : 1.0f;
                }
            } else cos1 = 0.0f;

            float amb1 = (rp.ao == 0 || ao1_mode == AO_OPEN) ? 1.0f : 0.0f;
            if (rp.ao > 0 && ao1_mode != AO_OPEN) {
                if (ao1_mode == AO_LIST) {
                    float3 tx1;
                    if (fabsf(n1.z) < 0.8f) { float inv = rsqrtf(n1.x*n1.x + n1.y*n1.y); tx1 = make_float3(-n1.y*inv, n1.x*inv, 0.0f); }
                    else { float inv = rsqrtf(n1.x*n1.x + n1.z*n1.z); tx1 = make_float3(n1.z*inv, 0.0f, -n1.x*inv); }
                    float3 ty1 = cross3(n1, tx1);
                    int open1 = 0;
                    uint32_t ao_base1 = c_cam_key + 0xc2b2ae35u;
                    for (int a = 0; a < rp.ao; ++a) {
                        uint32_t key = ao_base1 + uint32_t(a) * 0x27d4eb2du;
                        float ax = 2.0f * sample_f(key ^ 0x68bc21ebu) - 1.0f;
                        float ay = 2.0f * sample_f(key ^ 0x02e5be93u) - 1.0f;
                        float az = 0.25f + 0.75f * sample_f(key ^ 0x967a889bu);
                        float3 ad = normalize3(make_float3(tx1.x*ax + ty1.x*ay + n1.x*az, tx1.y*ax + ty1.y*ay + n1.y*az, tx1.z*ax + ty1.z*ay + n1.z*az));
                        bool blk = false;
                        for (uint32_t k = 0; k < ao1_cnt; ++k) {
                            int bslot = __ldg(&cand_pool[r1_ao_data + k]);
                            float bt;
                            if (intersect_tri_geom(rp.b8_tris[bslot], p1, ad, rp.ao_radius, bt)) { blk = true; break; }
                        }
                        open1 += !blk;
                    }
                    amb1 = __fdividef(float(open1), float(rp.ao));
                } else if constexpr (AO_IS_ONE) {
                    has_ao1 = true;
                    ao1_root = (ao1_cnt << 28) | (r1_ao_data & 0x0FFFFFFFu);
                    adir1 = make_ao_dir_0(n1, c_cam_key + 0xc2b2ae35u);
                    float w1 = 0.20f * c_mirror * inv_spp;
                    s_ao_w[tid] = make_float3(w1 * sh1.x, w1 * sh1.y, w1 * sh1.z);
                } else {
                    amb1 = shade_ao_multi_inline(rp, w_stack, p1, n1, c_cam_key + 0xc2b2ae35u, (ao1_cnt << 28) | (r1_ao_data & 0x0FFFFFFFu), cand_pool);
                }
            }
            float val1 = (0.08f + 0.20f * amb1 + 0.72f * cos1 * vis1) * c_mirror;
            d1_rgb = make_float3(val1 * sh1.x, val1 * sh1.y, val1 * sh1.z);
        } else {
            float hit1_t = 1e20f;
            int hit1_slot = traverse_bvh8_closest<32, WARP_AO_STACK>(rp.b8_nodes, rp.b8_tris, w_stack, c_p, c_rdir, hit1_t);
            if (hit1_slot < 0) {
                float3 sk = sky_color(c_rdir);
                d1_rgb = make_float3(c_mirror * sk.x, c_mirror * sk.y, c_mirror * sk.z);
            } else {
                float4 g1f0 = __ldg(&rp.b8_tris[hit1_slot].f0);
                float4 g1f1 = __ldg(&rp.b8_tris[hit1_slot].f1);
                float3 n1 = make_float3(g1f0.w, g1f1.x, g1f1.y);
                float nd1 = dot3(n1, c_rdir);
                if (nd1 > 0.0f) { n1 = make_float3(-n1.x, -n1.y, -n1.z); nd1 = -nd1; }
                int orig1 = __ldg(&rp.b8_tri_ids[hit1_slot]);
                float4 sh1 = __ldg(&rp.tri_shade[orig1]);
                float m1 = sh1.w;
                p1 = make_float3(fmaf(c_rdir.x, hit1_t, c_p.x) + n1.x * 0.001f,
                                 fmaf(c_rdir.y, hit1_t, c_p.y) + n1.y * 0.001f,
                                 fmaf(c_rdir.z, hit1_t, c_p.z) + n1.z * 0.001f);
                if (m1 < 1.0f) {
                    float cos1 = dot3(n1, rp.light);
                    float vis1 = 0.0f;
                    if (cos1 > 0.0f) vis1 = traverse_bvh8_shadow<32, WARP_AO_STACK>(rp, w_stack, p1) ? 0.0f : 1.0f;
                    else cos1 = 0.0f;
                    float amb1 = (rp.ao == 0) ? 1.0f : 0.0f;
                    if constexpr (AO_IS_ONE) {
                        has_ao1 = true;
                        adir1 = make_ao_dir_0(n1, c_cam_key + 0xc2b2ae35u);
                        float w1 = 0.20f * (1.0f - m1) * c_mirror * inv_spp;
                        s_ao_w[tid] = make_float3(w1 * sh1.x, w1 * sh1.y, w1 * sh1.z);
                    } else if (rp.ao > 0) {
                        amb1 = shade_ao_multi_inline(rp, w_stack, p1, n1, c_cam_key + 0xc2b2ae35u, 0u);
                    }
                    float val1 = (0.08f + 0.20f * amb1 + 0.72f * cos1 * vis1) * (1.0f - m1) * c_mirror;
                    d1_rgb = make_float3(val1 * sh1.x, val1 * sh1.y, val1 * sh1.z);
                }
                if (m1 > 0.0f && rp.max_depth > 2) {
                    float k2b = 2.0f * nd1;
                    float3 rdir2 = normalize3(make_float3(c_rdir.x - n1.x * k2b, c_rdir.y - n1.y * k2b, c_rdir.z - n1.z * k2b));
                    push_rare_bounce(p1, pixel, rdir2, c_cam_key, c_mirror * m1, 2u, rare_o, rare_d, rare_td, rare_cnt);
                }
            }
        }
    }
    warp_accumulate_rgb(pixel, d1_rgb, inv_spp, out_rgb);

    if constexpr (AO_IS_ONE) {
        WARP_AO_SORTED_PASS(has_ao1, p1, adir1, ao1_root, cand_pool, pixel);
    }
}

// Bucket 2D-List: Dedicated ZERO-Closest-Hit ZERO-BARRIER Coplanar-Mirror PLIST Kernel (REF1_SINGLE / REF1_LIST!)
template<bool AO_IS_ONE>
__global__ __launch_bounds__(AO_BLOCK, 7)
void k_shade_pmir_list(
    RenderParams rp,
    const int* __restrict__ q_pmir_list,
    const PixelInfo* __restrict__ pix_info,
    const int* __restrict__ cand_pool,
    long long offset, long long end,
    float4* __restrict__ rare_o, float4* __restrict__ rare_d, float2* __restrict__ rare_td,
    int* __restrict__ rare_cnt,
    float* __restrict__ out_rgb)
{
    __shared__ WarpAoSmem  sm[AO_BLOCK / 32];
    __shared__ float3      s_ao_w[AO_BLOCK];
    __shared__ int         s_hit0_slot[AO_BLOCK];

    const int tid = threadIdx.x;
    uint2* w_stack = sm[tid >> 5].s_stack;
    const float inv_spp = rp.inv_spp;
    long long idx = offset + (long long)blockIdx.x * AO_BLOCK + tid;

    int pixel = -1;
    float3 base_rgb = make_float3(0.0f, 0.0f, 0.0f);
    bool has_ao0 = false;
    float3 p0 = make_float3(0.0f, 0.0f, 0.0f), adir0 = make_float3(0.0f, 1.0f, 0.0f);
    uint32_t ao0_root = 0u;
    s_hit0_slot[tid] = -1;

    if (idx < end) {
        int q_i = (int)(idx / rp.spp);
        int sid = (int)(idx - (long long)q_i * rp.spp);
        pixel = __ldg(&q_pmir_list[q_i]);
        int py = pixel / rp.width;
        int px = pixel - py * rp.width;

        PixelInfo info = pix_info[pixel];
        uint32_t p_off   = info.prim_data;
        uint32_t p_cnt   = (info.flags >> 2) & 15u;
        uint32_t sh_mode = (info.flags >> 6) & 3u;
        uint32_t sh_cnt  = (info.flags >> 8) & 15u;
        uint32_t ao_mode = (info.flags >> 12) & 3u;
        uint32_t ao_cnt  = (info.flags >> 14) & 31u;

        uint32_t cam_key = rp.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
        float cx = fmaf(float(px) + sample_f(cam_key), rp.inv_w_2, -1.0f);
        float cy = fmaf(float(py) + sample_f(cam_key ^ 0xa511e9b3u), -rp.inv_h_2, 1.0f);
        float3 rd = normalize3(make_float3(
            rp.w.x + rp.u.x * cx + rp.v.x * cy,
            rp.w.y + rp.u.y * cx + rp.v.y * cy,
            rp.w.z + rp.u.z * cx + rp.v.z * cy));

        float hit_t = 1e20f;
        int hit_slot = -1;
        for (uint32_t k = 0; k < p_cnt; ++k) {
            int cslot = __ldg(&cand_pool[p_off + k]);
            float ct;
            if (intersect_tri_geom(rp.b8_tris[cslot], rp.eye, rd, hit_t, ct)) { hit_t = ct; hit_slot = cslot; }
        }

        if (hit_slot < 0) {
            base_rgb = sky_color(rd);
        } else {
            float4 gf0 = __ldg(&rp.b8_tris[hit_slot].f0);
            float4 gf1 = __ldg(&rp.b8_tris[hit_slot].f1);
            float3 n = make_float3(gf0.w, gf1.x, gf1.y);
            float ndotd = dot3(n, rd);
            if (ndotd > 0.0f) { n = make_float3(-n.x, -n.y, -n.z); ndotd = -ndotd; }

            int orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);
            float4 sh = __ldg(&rp.tri_shade[orig_id]);
            float mirror = sh.w;
            p0 = make_float3(fmaf(rd.x, hit_t, rp.eye.x) + n.x * 0.001f,
                             fmaf(rd.y, hit_t, rp.eye.y) + n.y * 0.001f,
                             fmaf(rd.z, hit_t, rp.eye.z) + n.z * 0.001f);

            if (mirror > 0.0f && rp.max_depth > 1) {
                s_hit0_slot[tid] = hit_slot;
            }

            if (mirror < 1.0f) {
                float cosine = dot3(n, rp.light);
                float visible = 0.0f;
                if (cosine > 0.0f) {
                    if (sh_mode == SH_LIT) visible = 1.0f;
                    else if (sh_mode == SH_LIST) {
                        bool blk = false;
                        for (uint32_t k = 0; k < sh_cnt; ++k) {
                            int bslot = __ldg(&cand_pool[info.shadow_off + k]);
                            float bt;
                            if (intersect_tri_geom(rp.b8_tris[bslot], p0, rp.light, 1e6f, bt)) { blk = true; break; }
                        }
                        visible = blk ? 0.0f : 1.0f;
                    } else if (sh_mode == SH_FALLBACK) {
                        visible = traverse_bvh8_shadow<32, WARP_AO_STACK>(rp, w_stack, p0) ? 0.0f : 1.0f;
                    }
                } else cosine = 0.0f;

                float amb = (rp.ao == 0 || ao_mode == AO_OPEN) ? 1.0f : 0.0f;
                if (rp.ao > 0 && ao_mode != AO_OPEN) {
                    if (ao_mode == AO_LIST) {
                        float3 tx;
                        if (fabsf(n.z) < 0.8f) { float inv = rsqrtf(n.x*n.x + n.y*n.y); tx = make_float3(-n.y*inv, n.x*inv, 0.0f); }
                        else { float inv = rsqrtf(n.x*n.x + n.z*n.z); tx = make_float3(n.z*inv, 0.0f, -n.x*inv); }
                        float3 ty = cross3(n, tx);
                        int open = 0;
                        for (int a = 0; a < rp.ao; ++a) {
                            uint32_t key = cam_key + uint32_t(a) * 0x27d4eb2du;
                            float ax = 2.0f * sample_f(key ^ 0x68bc21ebu) - 1.0f;
                            float ay = 2.0f * sample_f(key ^ 0x02e5be93u) - 1.0f;
                            float az = 0.25f + 0.75f * sample_f(key ^ 0x967a889bu);
                            float3 ad = normalize3(make_float3(tx.x*ax + ty.x*ay + n.x*az, tx.y*ax + ty.y*ay + n.y*az, tx.z*ax + ty.z*ay + n.z*az));
                            bool blk = false;
                            for (uint32_t k = 0; k < ao_cnt; ++k) {
                                int bslot = __ldg(&cand_pool[info.ao_data + k]);
                                float bt;
                                if (intersect_tri_geom(rp.b8_tris[bslot], p0, ad, rp.ao_radius, bt)) { blk = true; break; }
                            }
                            open += !blk;
                        }
                        amb = float(open) * rp.inv_ao;
                    } else if constexpr (AO_IS_ONE) {
                        has_ao0 = true;
                        ao0_root = (ao_cnt << 28) | (info.ao_data & 0x0FFFFFFFu);
                        adir0 = make_ao_dir_0(n, cam_key);
                        float w = 0.20f * (1.0f - mirror) * inv_spp;
                        s_ao_w[tid] = make_float3(w * sh.x, w * sh.y, w * sh.z);
                    } else {
                        amb = shade_ao_multi_inline(rp, w_stack, p0, n, cam_key, (ao_cnt << 28) | (info.ao_data & 0x0FFFFFFFu), cand_pool);
                    }
                }
                float val = (0.08f + 0.20f * amb + 0.72f * cosine * visible) * (1.0f - mirror);
                base_rgb = make_float3(val * sh.x, val * sh.y, val * sh.z);
            }
        }
    }
    warp_accumulate_rgb(pixel, base_rgb, inv_spp, out_rgb);

    if constexpr (AO_IS_ONE) {
        WARP_AO_SORTED_PASS(has_ao0, p0, adir0, ao0_root, cand_pool, pixel);
    }

    // Stage 2: Depth-1 Reflection via REF1_SINGLE / REF1_LIST (ZERO closest-hit BVH8, ZERO block barriers!)
    int hit0_slot = s_hit0_slot[tid];
    if (!__any_sync(0xFFFFFFFFu, hit0_slot >= 0)) return;

    float3 d1_rgb = make_float3(0.0f, 0.0f, 0.0f);
    bool has_ao1 = false;
    float3 p1 = make_float3(0.0f, 0.0f, 0.0f), adir1 = make_float3(0.0f, 1.0f, 0.0f);

    if (hit0_slot >= 0) {
        int q_i = (int)(idx / rp.spp);
        int sid = (int)(idx - (long long)q_i * rp.spp);
        PixelInfo info = pix_info[pixel];
        float3 c_p, c_rdir; float c_mirror; uint32_t c_cam_key;
        reconstruct_d0_reflect(rp, pixel, sid, hit0_slot, c_p, c_rdir, c_mirror, c_cam_key);

        uint32_t ref1_mode = (info.flags >> 19) & 7u;
        float hit1_t = 1e20f;
        int hit1_slot = -1;
        if (ref1_mode == REF1_SINGLE) {
            hit1_slot = (int)info.ref1_raw.x;
            float4 g1f0 = __ldg(&rp.b8_tris[hit1_slot].f0);
            float4 g1f1 = __ldg(&rp.b8_tris[hit1_slot].f1);
            float3 n1_raw = make_float3(g1f0.w, g1f1.x, g1f1.y);
            hit1_t = __fdividef(-((c_p.x - g1f0.x) * n1_raw.x + (c_p.y - g1f0.y) * n1_raw.y + (c_p.z - g1f0.z) * n1_raw.z), dot3(n1_raw, c_rdir));
        } else {
            uint32_t r_off = info.ref1_raw.x, r_cnt = info.ref1_raw.y;
            for (uint32_t k = 0; k < r_cnt; ++k) {
                int cslot = __ldg(&cand_pool[r_off + k]);
                float ct;
                if (intersect_tri_geom(rp.b8_tris[cslot], c_p, c_rdir, hit1_t, ct)) { hit1_t = ct; hit1_slot = cslot; }
            }
        }

        if (hit1_slot < 0) {
            float3 sk = sky_color(c_rdir);
            d1_rgb = make_float3(c_mirror * sk.x, c_mirror * sk.y, c_mirror * sk.z);
        } else {
            float4 g1f0 = __ldg(&rp.b8_tris[hit1_slot].f0);
            float4 g1f1 = __ldg(&rp.b8_tris[hit1_slot].f1);
            float3 n1 = make_float3(g1f0.w, g1f1.x, g1f1.y);
            float nd1 = dot3(n1, c_rdir);
            if (nd1 > 0.0f) { n1 = make_float3(-n1.x, -n1.y, -n1.z); nd1 = -nd1; }
            int orig1 = __ldg(&rp.b8_tri_ids[hit1_slot]);
            float4 sh1 = __ldg(&rp.tri_shade[orig1]);
            float m1 = sh1.w;
            p1 = make_float3(fmaf(c_rdir.x, hit1_t, c_p.x) + n1.x * 0.001f,
                             fmaf(c_rdir.y, hit1_t, c_p.y) + n1.y * 0.001f,
                             fmaf(c_rdir.z, hit1_t, c_p.z) + n1.z * 0.001f);
            if (m1 < 1.0f) {
                float cos1 = dot3(n1, rp.light);
                float vis1 = 0.0f;
                if (cos1 > 0.0f) vis1 = traverse_bvh8_shadow<32, WARP_AO_STACK>(rp, w_stack, p1) ? 0.0f : 1.0f;
                else cos1 = 0.0f;
                float amb1 = (rp.ao == 0) ? 1.0f : 0.0f;
                if constexpr (AO_IS_ONE) {
                    has_ao1 = true;
                    adir1 = make_ao_dir_0(n1, c_cam_key + 0xc2b2ae35u);
                    float w1 = 0.20f * (1.0f - m1) * c_mirror * inv_spp;
                    s_ao_w[tid] = make_float3(w1 * sh1.x, w1 * sh1.y, w1 * sh1.z);
                } else if (rp.ao > 0) {
                    amb1 = shade_ao_multi_inline(rp, w_stack, p1, n1, c_cam_key + 0xc2b2ae35u, 0u);
                }
                float val1 = (0.08f + 0.20f * amb1 + 0.72f * cos1 * vis1) * (1.0f - m1) * c_mirror;
                d1_rgb = make_float3(val1 * sh1.x, val1 * sh1.y, val1 * sh1.z);
            }
            if (m1 > 0.0f && rp.max_depth > 2) {
                float k2b = 2.0f * nd1;
                float3 rdir2 = normalize3(make_float3(c_rdir.x - n1.x * k2b, c_rdir.y - n1.y * k2b, c_rdir.z - n1.z * k2b));
                push_rare_bounce(p1, pixel, rdir2, c_cam_key, c_mirror * m1, 2u, rare_o, rare_d, rare_td, rare_cnt);
            }
        }
    }
    warp_accumulate_rgb(pixel, d1_rgb, inv_spp, out_rgb);

    if constexpr (AO_IS_ONE) {
        WARP_AO_SORTED_PASS(has_ao1, p1, adir1, 0u, nullptr, pixel);
    }
}

// Bucket 2D: ZERO-BARRIER Stage1->Stage2 Mirror PLIST Kernel (q_pmir_trace!)
template<bool AO_IS_ONE>
__global__ __launch_bounds__(AO_BLOCK, 6)
void k_shade_plist(
    RenderParams rp,
    const int* __restrict__ q_plist,
    const PixelInfo* __restrict__ pix_info,
    const int* __restrict__ cand_pool,
    long long offset, long long end,
    float4* __restrict__ rare_o, float4* __restrict__ rare_d, float2* __restrict__ rare_td,
    int* __restrict__ rare_cnt,
    float* __restrict__ out_rgb)
{
    __shared__ WarpAoSmem  sm[AO_BLOCK / 32];
    __shared__ float3      s_ao_w[AO_BLOCK];
    __shared__ int         s_hit0_slot[AO_BLOCK];

    const int tid = threadIdx.x;
    uint2* w_stack = sm[tid >> 5].s_stack;
    const float inv_spp = rp.inv_spp;
    long long idx = offset + (long long)blockIdx.x * AO_BLOCK + tid;

    int pixel = -1;
    float3 base_rgb = make_float3(0.0f, 0.0f, 0.0f);
    bool has_ao0 = false;
    float3 p0 = make_float3(0.0f, 0.0f, 0.0f), adir0 = make_float3(0.0f, 1.0f, 0.0f);
    uint32_t ao0_root = 0u;
    s_hit0_slot[tid] = -1;

    if (idx < end) {
        int q_i = (int)(idx / rp.spp);
        int sid = (int)(idx - (long long)q_i * rp.spp);
        pixel = __ldg(&q_plist[q_i]);
        int py = pixel / rp.width;
        int px = pixel - py * rp.width;

        PixelInfo info = pix_info[pixel];
        uint32_t p_off   = info.prim_data;
        uint32_t p_cnt   = (info.flags >> 2) & 15u;
        uint32_t sh_mode = (info.flags >> 6) & 3u;
        uint32_t sh_cnt  = (info.flags >> 8) & 15u;
        uint32_t ao_mode = (info.flags >> 12) & 3u;
        uint32_t ao_cnt  = (info.flags >> 14) & 31u;

        uint32_t cam_key = rp.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
        float cx = fmaf(float(px) + sample_f(cam_key), rp.inv_w_2, -1.0f);
        float cy = fmaf(float(py) + sample_f(cam_key ^ 0xa511e9b3u), -rp.inv_h_2, 1.0f);
        float3 rd = normalize3(make_float3(
            rp.w.x + rp.u.x * cx + rp.v.x * cy,
            rp.w.y + rp.u.y * cx + rp.v.y * cy,
            rp.w.z + rp.u.z * cx + rp.v.z * cy));

        float hit_t = 1e20f;
        int hit_slot = -1;
        for (uint32_t k = 0; k < p_cnt; ++k) {
            int cslot = __ldg(&cand_pool[p_off + k]);
            float ct;
            if (intersect_tri_geom(rp.b8_tris[cslot], rp.eye, rd, hit_t, ct)) { hit_t = ct; hit_slot = cslot; }
        }

        if (hit_slot < 0) {
            base_rgb = sky_color(rd);
        } else {
            float4 gf0 = __ldg(&rp.b8_tris[hit_slot].f0);
            float4 gf1 = __ldg(&rp.b8_tris[hit_slot].f1);
            float3 n = make_float3(gf0.w, gf1.x, gf1.y);
            float ndotd = dot3(n, rd);
            if (ndotd > 0.0f) { n = make_float3(-n.x, -n.y, -n.z); ndotd = -ndotd; }

            int orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);
            float4 sh = __ldg(&rp.tri_shade[orig_id]);
            float mirror = sh.w;
            p0 = make_float3(fmaf(rd.x, hit_t, rp.eye.x) + n.x * 0.001f,
                             fmaf(rd.y, hit_t, rp.eye.y) + n.y * 0.001f,
                             fmaf(rd.z, hit_t, rp.eye.z) + n.z * 0.001f);

            if (mirror > 0.0f && rp.max_depth > 1) {
                s_hit0_slot[tid] = hit_slot;
            }

            if (mirror < 1.0f) {
                float cosine = dot3(n, rp.light);
                float visible = 0.0f;
                if (cosine > 0.0f) {
                    if (sh_mode == SH_LIT) visible = 1.0f;
                    else if (sh_mode == SH_LIST) {
                        bool blk = false;
                        for (uint32_t k = 0; k < sh_cnt; ++k) {
                            int bslot = __ldg(&cand_pool[info.shadow_off + k]);
                            float bt;
                            if (intersect_tri_geom(rp.b8_tris[bslot], p0, rp.light, 1e6f, bt)) { blk = true; break; }
                        }
                        visible = blk ? 0.0f : 1.0f;
                    } else if (sh_mode == SH_FALLBACK) {
                        visible = traverse_bvh8_shadow<32, WARP_AO_STACK>(rp, w_stack, p0) ? 0.0f : 1.0f;
                    }
                } else cosine = 0.0f;

                float amb = (rp.ao == 0 || ao_mode == AO_OPEN) ? 1.0f : 0.0f;
                if (rp.ao > 0 && ao_mode != AO_OPEN) {
                    if (ao_mode == AO_LIST) {
                        float3 tx;
                        if (fabsf(n.z) < 0.8f) { float inv = rsqrtf(n.x*n.x + n.y*n.y); tx = make_float3(-n.y*inv, n.x*inv, 0.0f); }
                        else { float inv = rsqrtf(n.x*n.x + n.z*n.z); tx = make_float3(n.z*inv, 0.0f, -n.x*inv); }
                        float3 ty = cross3(n, tx);
                        int open = 0;
                        for (int a = 0; a < rp.ao; ++a) {
                            uint32_t key = cam_key + uint32_t(a) * 0x27d4eb2du;
                            float ax = 2.0f * sample_f(key ^ 0x68bc21ebu) - 1.0f;
                            float ay = 2.0f * sample_f(key ^ 0x02e5be93u) - 1.0f;
                            float az = 0.25f + 0.75f * sample_f(key ^ 0x967a889bu);
                            float3 ad = normalize3(make_float3(tx.x*ax + ty.x*ay + n.x*az, tx.y*ax + ty.y*ay + n.y*az, tx.z*ax + ty.z*ay + n.z*az));
                            bool blk = false;
                            for (uint32_t k = 0; k < ao_cnt; ++k) {
                                int bslot = __ldg(&cand_pool[info.ao_data + k]);
                                float bt;
                                if (intersect_tri_geom(rp.b8_tris[bslot], p0, ad, rp.ao_radius, bt)) { blk = true; break; }
                            }
                            open += !blk;
                        }
                        amb = __fdividef(float(open), float(rp.ao));
                    } else if constexpr (AO_IS_ONE) {
                        has_ao0 = true;
                        ao0_root = (ao_cnt << 28) | (info.ao_data & 0x0FFFFFFFu);
                        adir0 = make_ao_dir_0(n, cam_key);
                        float w = 0.20f * (1.0f - mirror) * inv_spp;
                        s_ao_w[tid] = make_float3(w * sh.x, w * sh.y, w * sh.z);
                    } else {
                        amb = shade_ao_multi_inline(rp, w_stack, p0, n, cam_key, (ao_cnt << 28) | (info.ao_data & 0x0FFFFFFFu), cand_pool);
                    }
                }
                float val = (0.08f + 0.20f * amb + 0.72f * cosine * visible) * (1.0f - mirror);
                base_rgb = make_float3(val * sh.x, val * sh.y, val * sh.z);
            }
        }
    }
    warp_accumulate_rgb(pixel, base_rgb, inv_spp, out_rgb);

    if constexpr (AO_IS_ONE) {
        WARP_AO_SORTED_PASS(has_ao0, p0, adir0, ao0_root, cand_pool, pixel);
    }

    // Stage 2: Depth-1 Reflection (ZERO block barriers! Non-mirror warps exit immediately!)
    int hit0_slot = s_hit0_slot[tid];
    if (!__any_sync(0xFFFFFFFFu, hit0_slot >= 0)) return;

    float3 d1_rgb = make_float3(0.0f, 0.0f, 0.0f);
    bool has_ao1 = false;
    float3 p1 = make_float3(0.0f, 0.0f, 0.0f), adir1 = make_float3(0.0f, 1.0f, 0.0f);

    if (hit0_slot >= 0) {
        int q_i = (int)(idx / rp.spp);
        int sid = (int)(idx - (long long)q_i * rp.spp);
        float3 c_p, c_rdir; float c_mirror; uint32_t c_cam_key;
        reconstruct_d0_reflect(rp, pixel, sid, hit0_slot, c_p, c_rdir, c_mirror, c_cam_key);

        float hit1_t = 1e20f;
        int hit1_slot = traverse_bvh8_closest<32, WARP_AO_STACK>(rp.b8_nodes, rp.b8_tris, w_stack, c_p, c_rdir, hit1_t);
        if (hit1_slot < 0) {
            float3 sk = sky_color(c_rdir);
            d1_rgb = make_float3(c_mirror * sk.x, c_mirror * sk.y, c_mirror * sk.z);
        } else {
            float4 g1f0 = __ldg(&rp.b8_tris[hit1_slot].f0);
            float4 g1f1 = __ldg(&rp.b8_tris[hit1_slot].f1);
            float3 n1 = make_float3(g1f0.w, g1f1.x, g1f1.y);
            float nd1 = dot3(n1, c_rdir);
            if (nd1 > 0.0f) { n1 = make_float3(-n1.x, -n1.y, -n1.z); nd1 = -nd1; }
            int orig1 = __ldg(&rp.b8_tri_ids[hit1_slot]);
            float4 sh1 = __ldg(&rp.tri_shade[orig1]);
            float m1 = sh1.w;
            p1 = make_float3(fmaf(c_rdir.x, hit1_t, c_p.x) + n1.x * 0.001f,
                             fmaf(c_rdir.y, hit1_t, c_p.y) + n1.y * 0.001f,
                             fmaf(c_rdir.z, hit1_t, c_p.z) + n1.z * 0.001f);
            if (m1 < 1.0f) {
                float cos1 = dot3(n1, rp.light);
                float vis1 = 0.0f;
                if (cos1 > 0.0f) vis1 = traverse_bvh8_shadow<32, WARP_AO_STACK>(rp, w_stack, p1) ? 0.0f : 1.0f;
                else cos1 = 0.0f;
                float amb1 = (rp.ao == 0) ? 1.0f : 0.0f;
                if constexpr (AO_IS_ONE) {
                    has_ao1 = true;
                    adir1 = make_ao_dir_0(n1, c_cam_key + 0xc2b2ae35u);
                    float w1 = 0.20f * (1.0f - m1) * c_mirror * inv_spp;
                    s_ao_w[tid] = make_float3(w1 * sh1.x, w1 * sh1.y, w1 * sh1.z);
                } else if (rp.ao > 0) {
                    amb1 = shade_ao_multi_inline(rp, w_stack, p1, n1, c_cam_key + 0xc2b2ae35u, 0u);
                }
                float val1 = (0.08f + 0.20f * amb1 + 0.72f * cos1 * vis1) * (1.0f - m1) * c_mirror;
                d1_rgb = make_float3(val1 * sh1.x, val1 * sh1.y, val1 * sh1.z);
            }
            if (m1 > 0.0f && rp.max_depth > 2) {
                float k2b = 2.0f * nd1;
                float3 rdir2 = normalize3(make_float3(c_rdir.x - n1.x * k2b, c_rdir.y - n1.y * k2b, c_rdir.z - n1.z * k2b));
                push_rare_bounce(p1, pixel, rdir2, c_cam_key, c_mirror * m1, 2u, rare_o, rare_d, rare_td, rare_cnt);
            }
        }
    }
    warp_accumulate_rgb(pixel, d1_rgb, inv_spp, out_rgb);

    if constexpr (AO_IS_ONE) {
        WARP_AO_SORTED_PASS(has_ao1, p1, adir1, 0u, nullptr, pixel);
    }
}

// Bucket 2B: ZERO-BARRIER Warp-Sorted AO-Only PLIST Kernel (q_pao!)
template<bool AO_IS_ONE>
__global__ __launch_bounds__(AO_BLOCK, 7)
void k_shade_pao_sorted(
    RenderParams rp,
    const int* __restrict__ q_pao,
    const PixelInfo* __restrict__ pix_info,
    const int* __restrict__ cand_pool,
    long long offset, long long end,
    float* __restrict__ out_rgb)
{
    __shared__ WarpAoSmem sm[AO_BLOCK / 32];
    __shared__ float3     s_ao_w[AO_BLOCK];

    const int tid = threadIdx.x;
    uint2* w_stack = sm[tid >> 5].s_stack;
    const float inv_spp = rp.inv_spp;
    long long idx = offset + (long long)blockIdx.x * AO_BLOCK + tid;

    int pixel = -1;
    float3 base_rgb = make_float3(0.0f, 0.0f, 0.0f);
    bool has_ao = false;
    float3 p = make_float3(0.0f, 0.0f, 0.0f), adir = make_float3(0.0f, 1.0f, 0.0f);
    uint32_t ao_root = 0u;

    if (idx < end) {
        int q_i = (int)(idx / rp.spp);
        int sid = (int)(idx - (long long)q_i * rp.spp);
        pixel = __ldg(&q_pao[q_i]);
        int py = pixel / rp.width;
        int px = pixel - py * rp.width;

        PixelInfo info = pix_info[pixel];
        uint32_t p_off   = info.prim_data;
        uint32_t p_cnt   = (info.flags >> 2) & 15u;
        uint32_t sh_mode = (info.flags >> 6) & 3u;
        uint32_t sh_cnt  = (info.flags >> 8) & 15u;

        uint32_t cam_key = rp.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
        float cx = fmaf(float(px) + sample_f(cam_key), rp.inv_w_2, -1.0f);
        float cy = fmaf(float(py) + sample_f(cam_key ^ 0xa511e9b3u), -rp.inv_h_2, 1.0f);
        float3 rd = normalize3(make_float3(
            rp.w.x + rp.u.x * cx + rp.v.x * cy,
            rp.w.y + rp.u.y * cx + rp.v.y * cy,
            rp.w.z + rp.u.z * cx + rp.v.z * cy));

        float hit_t = 1e20f;
        int hit_slot = -1;
        for (uint32_t k = 0; k < p_cnt; ++k) {
            int cslot = __ldg(&cand_pool[p_off + k]);
            float ct;
            if (intersect_tri_geom(rp.b8_tris[cslot], rp.eye, rd, hit_t, ct)) { hit_t = ct; hit_slot = cslot; }
        }

        if (hit_slot < 0) {
            base_rgb = sky_color(rd);
        } else {
            float4 gf0 = __ldg(&rp.b8_tris[hit_slot].f0);
            float4 gf1 = __ldg(&rp.b8_tris[hit_slot].f1);
            float3 n = make_float3(gf0.w, gf1.x, gf1.y);
            float ndotd = dot3(n, rd);
            if (ndotd > 0.0f) { n = make_float3(-n.x, -n.y, -n.z); ndotd = -ndotd; }
            int orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);
            float4 sh = __ldg(&rp.tri_shade[orig_id]);
            float mirror = sh.w;
            p = make_float3(fmaf(rd.x, hit_t, rp.eye.x) + n.x * 0.001f,
                            fmaf(rd.y, hit_t, rp.eye.y) + n.y * 0.001f,
                            fmaf(rd.z, hit_t, rp.eye.z) + n.z * 0.001f);

            if (mirror < 1.0f) {
                float cosine = fmaxf(0.0f, dot3(n, rp.light));
                float visible = (sh_mode == SH_LIT) ? 1.0f : 0.0f;
                if (sh_mode == SH_LIST && cosine > 0.0f) {
                    bool blk = false;
                    for (uint32_t k = 0; k < sh_cnt; ++k) {
                        int bslot = __ldg(&cand_pool[info.shadow_off + k]);
                        float bt;
                        if (intersect_tri_geom(rp.b8_tris[bslot], p, rp.light, 1e6f, bt)) { blk = true; break; }
                    }
                    visible = blk ? 0.0f : 1.0f;
                }
                float amb = (rp.ao == 0) ? 1.0f : 0.0f;
                if constexpr (AO_IS_ONE) {
                    has_ao = true;
                    uint32_t ao_cnt_p = (info.flags >> 14) & 31u;
                    ao_root = (ao_cnt_p << 28) | (info.ao_data & 0x0FFFFFFFu);
                    adir = make_ao_dir_0(n, cam_key);
                    float w = 0.20f * (1.0f - mirror) * inv_spp;
                    s_ao_w[tid] = make_float3(w * sh.x, w * sh.y, w * sh.z);
                } else if (rp.ao > 0) {
                    uint32_t ao_cnt_p = (info.flags >> 14) & 31u;
                    amb = shade_ao_multi_inline(rp, w_stack, p, n, cam_key, (ao_cnt_p << 28) | (info.ao_data & 0x0FFFFFFFu), cand_pool);
                }
                float val_b = (0.08f + 0.20f * amb + 0.72f * cosine * visible) * (1.0f - mirror);
                base_rgb = make_float3(val_b * sh.x, val_b * sh.y, val_b * sh.z);
            }
            if (mirror > 0.0f && rp.max_depth > 1) {
                // Guaranteed REF1_SKY!
                float k2 = 2.0f * ndotd;
                float3 rdir = normalize3(make_float3(rd.x - n.x * k2, rd.y - n.y * k2, rd.z - n.z * k2));
                float3 sk = sky_color(rdir);
                base_rgb.x += mirror * sk.x; base_rgb.y += mirror * sk.y; base_rgb.z += mirror * sk.z;
            }
        }
    }
    warp_accumulate_rgb(pixel, base_rgb, inv_spp, out_rgb);

    if constexpr (AO_IS_ONE) {
        WARP_AO_SORTED_PASS(has_ao, p, adir, ao_root, cand_pool, pixel);
    }
}

// Bucket 2C: ZERO-BARRIER Coherent-Shadow + Warp-Sorted-AO PLIST Kernel (q_pshao!)
template<bool AO_IS_ONE>
__global__ __launch_bounds__(AO_BLOCK, 7)
void k_shade_pshao_sorted(
    RenderParams rp,
    const int* __restrict__ q_pshao,
    const PixelInfo* __restrict__ pix_info,
    const int* __restrict__ cand_pool,
    long long offset, long long end,
    float* __restrict__ out_rgb)
{
    __shared__ WarpAoSmem sm[AO_BLOCK / 32];
    __shared__ float3     s_ao_w[AO_BLOCK];

    const int tid = threadIdx.x;
    uint2* w_stack = sm[tid >> 5].s_stack;
    const float inv_spp = rp.inv_spp;
    long long idx = offset + (long long)blockIdx.x * AO_BLOCK + tid;

    int pixel = -1;
    float3 base_rgb = make_float3(0.0f, 0.0f, 0.0f);
    bool has_ao = false;
    float3 p = make_float3(0.0f, 0.0f, 0.0f), adir = make_float3(0.0f, 1.0f, 0.0f);
    uint32_t ao_root = 0u;

    if (idx < end) {
        int q_i = (int)(idx / rp.spp);
        int sid = (int)(idx - (long long)q_i * rp.spp);
        pixel = __ldg(&q_pshao[q_i]);
        int py = pixel / rp.width;
        int px = pixel - py * rp.width;

        PixelInfo info = pix_info[pixel];
        uint32_t p_off   = info.prim_data;
        uint32_t p_cnt   = (info.flags >> 2) & 15u;
        uint32_t ao_mode = (info.flags >> 12) & 3u;
        uint32_t ao_cnt  = (info.flags >> 14) & 31u;

        uint32_t cam_key = rp.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
        float cx = fmaf(float(px) + sample_f(cam_key), rp.inv_w_2, -1.0f);
        float cy = fmaf(float(py) + sample_f(cam_key ^ 0xa511e9b3u), -rp.inv_h_2, 1.0f);
        float3 rd = normalize3(make_float3(
            rp.w.x + rp.u.x * cx + rp.v.x * cy,
            rp.w.y + rp.u.y * cx + rp.v.y * cy,
            rp.w.z + rp.u.z * cx + rp.v.z * cy));

        float hit_t = 1e20f;
        int hit_slot = -1;
        for (uint32_t k = 0; k < p_cnt; ++k) {
            int cslot = __ldg(&cand_pool[p_off + k]);
            float ct;
            if (intersect_tri_geom(rp.b8_tris[cslot], rp.eye, rd, hit_t, ct)) { hit_t = ct; hit_slot = cslot; }
        }

        if (hit_slot < 0) {
            base_rgb = sky_color(rd);
        } else {
            float4 gf0 = __ldg(&rp.b8_tris[hit_slot].f0);
            float4 gf1 = __ldg(&rp.b8_tris[hit_slot].f1);
            float3 n = make_float3(gf0.w, gf1.x, gf1.y);
            float ndotd = dot3(n, rd);
            if (ndotd > 0.0f) { n = make_float3(-n.x, -n.y, -n.z); ndotd = -ndotd; }
            int orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);
            float4 sh = __ldg(&rp.tri_shade[orig_id]);
            float mirror = sh.w;
            p = make_float3(fmaf(rd.x, hit_t, rp.eye.x) + n.x * 0.001f,
                            fmaf(rd.y, hit_t, rp.eye.y) + n.y * 0.001f,
                            fmaf(rd.z, hit_t, rp.eye.z) + n.z * 0.001f);

            if (mirror < 1.0f) {
                float cosine = dot3(n, rp.light);
                float visible = 0.0f;
                if (cosine > 0.0f) {
                    visible = traverse_bvh8_shadow<32, WARP_AO_STACK>(rp, w_stack, p) ? 0.0f : 1.0f;
                } else cosine = 0.0f;

                float amb = (rp.ao == 0 || ao_mode == AO_OPEN) ? 1.0f : 0.0f;
                if (rp.ao > 0 && ao_mode != AO_OPEN) {
                    if (ao_mode == AO_LIST) {
                        float3 tx;
                        if (fabsf(n.z) < 0.8f) { float inv = rsqrtf(n.x*n.x + n.y*n.y); tx = make_float3(-n.y*inv, n.x*inv, 0.0f); }
                        else { float inv = rsqrtf(n.x*n.x + n.z*n.z); tx = make_float3(n.z*inv, 0.0f, -n.x*inv); }
                        float3 ty = cross3(n, tx);
                        int open = 0;
                        for (int a = 0; a < rp.ao; ++a) {
                            uint32_t key = cam_key + uint32_t(a) * 0x27d4eb2du;
                            float ax = 2.0f * sample_f(key ^ 0x68bc21ebu) - 1.0f;
                            float ay = 2.0f * sample_f(key ^ 0x02e5be93u) - 1.0f;
                            float az = 0.25f + 0.75f * sample_f(key ^ 0x967a889bu);
                            float3 ad = normalize3(make_float3(tx.x*ax + ty.x*ay + n.x*az, tx.y*ax + ty.y*ay + n.y*az, tx.z*ax + ty.z*ay + n.z*az));
                            bool blk = false;
                            for (uint32_t k = 0; k < ao_cnt; ++k) {
                                int bslot = __ldg(&cand_pool[info.ao_data + k]);
                                float bt;
                                if (intersect_tri_geom(rp.b8_tris[bslot], p, ad, rp.ao_radius, bt)) { blk = true; break; }
                            }
                            open += !blk;
                        }
                        amb = __fdividef(float(open), float(rp.ao));
                    } else if constexpr (AO_IS_ONE) {
                        has_ao = true;
                        ao_root = (ao_cnt << 28) | (info.ao_data & 0x0FFFFFFFu);
                        adir = make_ao_dir_0(n, cam_key);
                        float w = 0.20f * (1.0f - mirror) * inv_spp;
                        s_ao_w[tid] = make_float3(w * sh.x, w * sh.y, w * sh.z);
                    } else {
                        amb = shade_ao_multi_inline(rp, w_stack, p, n, cam_key, (ao_cnt << 28) | (info.ao_data & 0x0FFFFFFFu), cand_pool);
                    }
                }
                float val_b = (0.08f + 0.20f * amb + 0.72f * cosine * visible) * (1.0f - mirror);
                base_rgb = make_float3(val_b * sh.x, val_b * sh.y, val_b * sh.z);
            }
            if (mirror > 0.0f && rp.max_depth > 1) {
                // Guaranteed REF1_SKY!
                float k2 = 2.0f * ndotd;
                float3 rdir = normalize3(make_float3(rd.x - n.x * k2, rd.y - n.y * k2, rd.z - n.z * k2));
                float3 sk = sky_color(rdir);
                base_rgb.x += mirror * sk.x; base_rgb.y += mirror * sk.y; base_rgb.z += mirror * sk.z;
            }
        }
    }
    warp_accumulate_rgb(pixel, base_rgb, inv_spp, out_rgb);

    if constexpr (AO_IS_ONE) {
        WARP_AO_SORTED_PASS(has_ao, p, adir, ao_root, cand_pool, pixel);
    }
}

// Bucket 2A: ZERO-BVH PLIST Fast Kernel (handles non-mirror pixels with SH!=FB and AO!=FB!)
__global__ __launch_bounds__(256, 6)
void k_shade_pfast(
    RenderParams rp,
    const int* __restrict__ q_pfast,
    const PixelInfo* __restrict__ pix_info,
    const int* __restrict__ cand_pool,
    int offset, int end,
    float* __restrict__ out_rgb)
{
    int idx = offset + blockIdx.x * blockDim.x + threadIdx.x;
    int pixel = -1;
    float3 res = make_float3(0.0f, 0.0f, 0.0f);

    if (idx < end) {
        int q_i = idx / rp.spp;
        int sid = idx - q_i * rp.spp;
        pixel = __ldg(&q_pfast[q_i]);
        int py = pixel / rp.width;
        int px = pixel - py * rp.width;

        PixelInfo info = pix_info[pixel];
        uint32_t p_off = info.prim_data;
        uint32_t p_cnt = (info.flags >> 2) & 15u;
        uint32_t sh_mode = (info.flags >> 6) & 3u;
        uint32_t sh_cnt  = (info.flags >> 8) & 15u;
        uint32_t ao_mode = (info.flags >> 12) & 3u;
        uint32_t ao_cnt  = (info.flags >> 14) & 31u;

        uint32_t cam_key = rp.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
        float cx = fmaf(float(px) + sample_f(cam_key), rp.inv_w_2, -1.0f);
        float cy = fmaf(float(py) + sample_f(cam_key ^ 0xa511e9b3u), -rp.inv_h_2, 1.0f);
        float3 rd = normalize3(make_float3(
            rp.w.x + rp.u.x * cx + rp.v.x * cy,
            rp.w.y + rp.u.y * cx + rp.v.y * cy,
            rp.w.z + rp.u.z * cx + rp.v.z * cy));

        float hit_t = 1e20f;
        int hit_slot = -1;
        for (uint32_t k = 0; k < p_cnt; ++k) {
            int cslot = __ldg(&cand_pool[p_off + k]);
            float ct;
            if (intersect_tri_geom(rp.b8_tris[cslot], rp.eye, rd, hit_t, ct)) { hit_t = ct; hit_slot = cslot; }
        }

        if (hit_slot < 0) {
            res = sky_color(rd);
        } else {
            float4 gf0 = __ldg(&rp.b8_tris[hit_slot].f0);
            float4 gf1 = __ldg(&rp.b8_tris[hit_slot].f1);
            float3 n = make_float3(gf0.w, gf1.x, gf1.y);
            float ndotd = dot3(n, rd);
            if (ndotd > 0.0f) { n = make_float3(-n.x, -n.y, -n.z); ndotd = -ndotd; }

            int orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);
            float4 sh = __ldg(&rp.tri_shade[orig_id]);
            float mirror = sh.w;
            float3 p = make_float3(fmaf(rd.x, hit_t, rp.eye.x) + n.x * 0.001f,
                                   fmaf(rd.y, hit_t, rp.eye.y) + n.y * 0.001f,
                                   fmaf(rd.z, hit_t, rp.eye.z) + n.z * 0.001f);

            if (mirror < 1.0f) {
                float cosine = fmaxf(0.0f, dot3(n, rp.light));
                float visible = (sh_mode == SH_LIT) ? 1.0f : 0.0f;
                if (sh_mode == SH_LIST && cosine > 0.0f) {
                    bool blk = false;
                    for (uint32_t k = 0; k < sh_cnt; ++k) {
                        int bslot = __ldg(&cand_pool[info.shadow_off + k]);
                        float bt;
                        if (intersect_tri_geom(rp.b8_tris[bslot], p, rp.light, 1e6f, bt)) { blk = true; break; }
                    }
                    visible = blk ? 0.0f : 1.0f;
                }
                float ambient = 1.0f;
                if (rp.ao > 0 && ao_mode == AO_LIST) {
                    float3 tx;
                    if (fabsf(n.z) < 0.8f) { float inv = rsqrtf(n.x*n.x + n.y*n.y); tx = make_float3(-n.y*inv, n.x*inv, 0.0f); }
                    else { float inv = rsqrtf(n.x*n.x + n.z*n.z); tx = make_float3(n.z*inv, 0.0f, -n.x*inv); }
                    float3 ty = cross3(n, tx);
                    int open = 0;
                    for (int a = 0; a < rp.ao; ++a) {
                        uint32_t key = cam_key + uint32_t(a) * 0x27d4eb2du;
                        float ax = 2.0f * sample_f(key ^ 0x68bc21ebu) - 1.0f;
                        float ay = 2.0f * sample_f(key ^ 0x02e5be93u) - 1.0f;
                        float az = 0.25f + 0.75f * sample_f(key ^ 0x967a889bu);
                        float3 adir = normalize3(make_float3(tx.x*ax + ty.x*ay + n.x*az, tx.y*ax + ty.y*ay + n.y*az, tx.z*ax + ty.z*ay + n.z*az));
                        bool blk = false;
                        for (uint32_t k = 0; k < ao_cnt; ++k) {
                            int bslot = __ldg(&cand_pool[info.ao_data + k]);
                            float bt;
                            if (intersect_tri_geom(rp.b8_tris[bslot], p, adir, rp.ao_radius, bt)) { blk = true; break; }
                        }
                        open += !blk;
                    }
                    ambient = __fdividef(float(open), float(rp.ao));
                }
                float val = (0.08f + 0.20f * ambient + 0.72f * cosine * visible) * (1.0f - mirror);
                res.x = val * sh.x; res.y = val * sh.y; res.z = val * sh.z;
            }
            if (mirror > 0.0f && rp.max_depth > 1) {
                // Guaranteed REF1_SKY!
                float k2 = 2.0f * ndotd;
                float3 rdir = normalize3(make_float3(rd.x - n.x * k2, rd.y - n.y * k2, rd.z - n.z * k2));
                float3 sk = sky_color(rdir);
                res.x += mirror * sk.x; res.y += mirror * sk.y; res.z += mirror * sk.z;
            }
        }
    }

    warp_accumulate_rgb(pixel, res, rp.inv_spp, out_rgb);
}

// ---------- Bucket 3 & Low-SPP ZERO-BARRIER Warp-Sorted-AO Fallback Kernel ----------

template<bool AO_IS_ONE>
__global__ __launch_bounds__(AO_BLOCK, 7)
void k_trace_fallback(
    RenderParams rp,
    const int* __restrict__ q_fallback,
    int tile_w, long long offset, long long end,
    float4* __restrict__ rare_o, float4* __restrict__ rare_d, float2* __restrict__ rare_td,
    int* __restrict__ rare_cnt,
    float* __restrict__ out_rgb)
{
    __shared__ WarpAoSmem sm[AO_BLOCK / 32];
    __shared__ float3     s_ao_w[AO_BLOCK];

    const int tid = threadIdx.x;
    uint2* w_stack = sm[tid >> 5].s_stack;
    const float inv_spp = rp.inv_spp;
    long long idx = offset + (long long)blockIdx.x * AO_BLOCK + tid;

    int pixel = -1;
    float3 base_rgb = make_float3(0.0f, 0.0f, 0.0f);
    bool has_ao = false;
    float3 p = make_float3(0.0f, 0.0f, 0.0f), adir = make_float3(0.0f, 1.0f, 0.0f);

    if (idx < end) {
        int pix_seq = (int)(idx / rp.spp);
        int sid = (int)(idx - (long long)pix_seq * rp.spp);
        int px, py;
        if (q_fallback) {
            pixel = __ldg(&q_fallback[pix_seq]);
            py = pixel / rp.width;
            px = pixel - py * rp.width;
        } else {
            int tile_idx = pix_seq >> 5;
            int in_tile = pix_seq & 31;
            int ty_tile = tile_idx / tile_w;
            int tx_tile = tile_idx - ty_tile * tile_w;
            px = (tx_tile << 3) + (in_tile & 7);
            py = (ty_tile << 2) + (in_tile >> 3);
            if (px < rp.width && py < rp.height) pixel = py * rp.width + px;
        }

        if (pixel >= 0) {
            uint32_t cam_key = rp.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
            float cx = fmaf(float(px) + sample_f(cam_key), rp.inv_w_2, -1.0f);
            float cy = fmaf(float(py) + sample_f(cam_key ^ 0xa511e9b3u), -rp.inv_h_2, 1.0f);
            float3 rd = normalize3(make_float3(
                rp.w.x + rp.u.x * cx + rp.v.x * cy,
                rp.w.y + rp.u.y * cx + rp.v.y * cy,
                rp.w.z + rp.u.z * cx + rp.v.z * cy));

            float hit_t = 1e20f;
            int hit_slot = traverse_bvh8_closest<32, WARP_AO_STACK>(rp.b8_nodes, rp.b8_tris, w_stack, rp.eye, rd, hit_t);
            if (hit_slot < 0) {
                base_rgb = sky_color(rd);
            } else {
                float4 gf0 = __ldg(&rp.b8_tris[hit_slot].f0);
                float4 gf1 = __ldg(&rp.b8_tris[hit_slot].f1);
                float3 n = make_float3(gf0.w, gf1.x, gf1.y);
                float ndotd = dot3(n, rd);
                if (ndotd > 0.0f) { n = make_float3(-n.x, -n.y, -n.z); ndotd = -ndotd; }

                int orig_id = __ldg(&rp.b8_tri_ids[hit_slot]);
                float4 sh = __ldg(&rp.tri_shade[orig_id]);
                float mirror = sh.w;
                p = make_float3(fmaf(rd.x, hit_t, rp.eye.x) + n.x * 0.001f,
                                fmaf(rd.y, hit_t, rp.eye.y) + n.y * 0.001f,
                                fmaf(rd.z, hit_t, rp.eye.z) + n.z * 0.001f);

                if (mirror < 1.0f) {
                    float cosine = dot3(n, rp.light);
                    float visible = 0.0f;
                    if (cosine > 0.0f) visible = traverse_bvh8_shadow<32, WARP_AO_STACK>(rp, w_stack, p) ? 0.0f : 1.0f;
                    else cosine = 0.0f;

                    float amb = (rp.ao == 0) ? 1.0f : 0.0f;
                    if constexpr (AO_IS_ONE) {
                        has_ao = true;
                        adir = make_ao_dir_0(n, cam_key);
                        float w = 0.20f * (1.0f - mirror) * inv_spp;
                        s_ao_w[tid] = make_float3(w * sh.x, w * sh.y, w * sh.z);
                    } else if (rp.ao > 0) {
                        amb = shade_ao_multi_inline(rp, w_stack, p, n, cam_key, 0u);
                    }
                    float val = (0.08f + 0.20f * amb + 0.72f * cosine * visible) * (1.0f - mirror);
                    base_rgb = make_float3(val * sh.x, val * sh.y, val * sh.z);
                }

                if (mirror > 0.0f && rp.max_depth > 1) {
                    float k2 = 2.0f * ndotd;
                    float3 rdir = normalize3(make_float3(rd.x - n.x * k2, rd.y - n.y * k2, rd.z - n.z * k2));
                    push_rare_bounce(p, pixel, rdir, cam_key, mirror, 1u, rare_o, rare_d, rare_td, rare_cnt);
                }
            }
        }
    }
    warp_accumulate_rgb(pixel, base_rgb, inv_spp, out_rgb);

    if constexpr (AO_IS_ONE) {
        WARP_AO_SORTED_PASS(has_ao, p, adir, 0u, nullptr, pixel);
    }
}

#undef WARP_AO_SORTED_PASS

} // anonymous namespace

void init(int max_triangles, int max_pixels, int max_samples) {
    (void)max_samples;
    W.cap_tris = std::max(max_triangles, 16);
    W.cap_refs = W.cap_tris + std::min(W.cap_tris / 2 + 4096, 200000);
    W.cap_pixels = std::max(max_pixels, 16);
    W.cap_pool = std::max(W.cap_pixels * 16, 65536);
    W.cap_blocks = (W.cap_refs + PLOC_BLOCK - 1) / PLOC_BLOCK + 16;

    ck(cudaStreamCreate(&W.stream));
    ck(cudaHostAlloc(&W.h_tris_pinned, size_t(W.cap_tris) * sizeof(Triangle), cudaHostAllocDefault));
    ck(cudaHostAlloc(&W.h_ctrl_pinned, 64 * sizeof(int), cudaHostAllocDefault));

    ck(cudaMalloc(&W.d_tris, size_t(W.cap_tris) * sizeof(Triangle)));
    ck(cudaMalloc(&W.d_tri_geom_raw, size_t(W.cap_tris) * sizeof(TriGeom)));
    ck(cudaMalloc(&W.d_tri_shade, size_t(W.cap_tris) * sizeof(float4)));
    ck(cudaMalloc(&W.d_scene_bbox, 6 * sizeof(float)));

    ck(cudaMalloc(&W.d_ref_lo, size_t(W.cap_refs) * sizeof(float4)));
    ck(cudaMalloc(&W.d_ref_hi, size_t(W.cap_refs) * sizeof(float4)));
    ck(cudaMalloc(&W.d_ref_cnt, sizeof(int)));

    ck(cudaMalloc(&W.d_morton_in, size_t(W.cap_refs) * sizeof(uint64_t)));
    ck(cudaMalloc(&W.d_morton_out, size_t(W.cap_refs) * sizeof(uint64_t)));
    ck(cudaMalloc(&W.d_idx_in, size_t(W.cap_refs) * sizeof(int)));
    ck(cudaMalloc(&W.d_idx_out, size_t(W.cap_refs) * sizeof(int)));

    W.cub_temp_bytes = 0;
    ck(cub::DeviceRadixSort::SortPairs(
        nullptr, W.cub_temp_bytes,
        W.d_morton_in, W.d_morton_out, W.d_idx_in, W.d_idx_out, W.cap_refs, 0, 63, W.stream));
    ck(cudaMalloc(&W.d_cub_temp, std::max(W.cub_temp_bytes, size_t(1024))));

    size_t max_bvh2 = 2 * size_t(W.cap_refs) + 4;
    ck(cudaMalloc(&W.d_bvh2_lo, max_bvh2 * sizeof(float4)));
    ck(cudaMalloc(&W.d_bvh2_hi, max_bvh2 * sizeof(float4)));
    ck(cudaMalloc(&W.d_bvh2_parent, max_bvh2 * sizeof(int)));
    ck(cudaMalloc(&W.d_bvh2_tri_cnt, max_bvh2 * sizeof(int)));
    ck(cudaMalloc(&W.d_bvh2_visited, max_bvh2 * sizeof(int)));

    ck(cudaMalloc(&W.d_clusters_a, size_t(W.cap_refs) * sizeof(int)));
    ck(cudaMalloc(&W.d_clusters_b, size_t(W.cap_refs) * sizeof(int)));
    ck(cudaMalloc(&W.d_nearest, size_t(W.cap_refs) * sizeof(int)));
    ck(cudaMalloc(&W.d_flags, size_t(W.cap_refs) * sizeof(int)));
    ck(cudaMalloc(&W.d_block_sums, size_t(W.cap_blocks) * sizeof(int)));
    ck(cudaMalloc(&W.d_ploc_state, 8 * sizeof(int)));

    ck(cudaMalloc(&W.d_dp_cost, max_bvh2 * 7 * sizeof(float)));
    ck(cudaMalloc(&W.d_dp_dec, max_bvh2 * 8 * sizeof(uint8_t)));
    ck(cudaMalloc(&W.d_bfs_q_a, size_t(W.cap_refs) * sizeof(int2)));
    ck(cudaMalloc(&W.d_bfs_q_b, size_t(W.cap_refs) * sizeof(int2)));
    ck(cudaMalloc(&W.d_b8_counters, 8 * sizeof(int)));

    ck(cudaMalloc(&W.d_b8_nodes, size_t(W.cap_refs) * sizeof(BVH8Node)));
    ck(cudaMalloc(&W.d_b8_tris, size_t(W.cap_refs) * sizeof(TriGeom)));
    ck(cudaMalloc(&W.d_b8_tri_ids, size_t(W.cap_refs) * sizeof(int)));

    ck(cudaMalloc(&W.d_pix_info, size_t(W.cap_pixels) * sizeof(PixelInfo)));
    ck(cudaMalloc(&W.d_cand_pool, size_t(W.cap_pool) * sizeof(int)));
    ck(cudaMalloc(&W.d_q_sfast, size_t(W.cap_pixels) * sizeof(int)));
    ck(cudaMalloc(&W.d_q_sao, size_t(W.cap_pixels) * sizeof(int)));
    ck(cudaMalloc(&W.d_q_sao_ref1, size_t(W.cap_pixels) * sizeof(int)));
    ck(cudaMalloc(&W.d_q_strace, size_t(W.cap_pixels) * sizeof(int)));
    ck(cudaMalloc(&W.d_q_plist, size_t(W.cap_pixels) * sizeof(int)));
    ck(cudaMalloc(&W.d_q_fallback, size_t(W.cap_pixels) * sizeof(int)));
    ck(cudaMalloc(&W.d_q_single_raw, size_t(W.cap_pixels) * sizeof(int)));
    ck(cudaMalloc(&W.d_q_ref1_cls, size_t(W.cap_pixels) * sizeof(int)));
    ck(cudaMalloc(&W.d_q_pfast, size_t(W.cap_pixels) * sizeof(int)));
    ck(cudaMalloc(&W.d_q_pao, size_t(W.cap_pixels) * sizeof(int)));
    ck(cudaMalloc(&W.d_q_pshao, size_t(W.cap_pixels) * sizeof(int)));
    ck(cudaMalloc(&W.d_q_pmir, size_t(W.cap_pixels) * sizeof(int)));
    ck(cudaMalloc(&W.d_q_strace_list, size_t(W.cap_pixels) * sizeof(int)));
    ck(cudaMalloc(&W.d_pix_counters, 32 * sizeof(int)));

    ck(cudaMalloc(&W.d_rare_o,  size_t(RARE_CAP) * sizeof(float4)));
    ck(cudaMalloc(&W.d_rare_d,  size_t(RARE_CAP) * sizeof(float4)));
    ck(cudaMalloc(&W.d_rare_td, size_t(RARE_CAP) * sizeof(float2)));
    ck(cudaMalloc(&W.d_rare_cnt, sizeof(int)));
}

void render(const Scene& s, float* device_rgb) {
    cudaStream_t st = W.stream;
    int N = s.triangle_count;

    const int chunks = (N >= 16384) ? 4 : 1;
    int chunk_tris = (N + chunks - 1) / chunks;
    for (int c = 0; c < chunks; ++c) {
        int b = c * chunk_tris;
        int e = std::min(N, b + chunk_tris);
        if (b >= e) break;
        size_t bytes = size_t(e - b) * sizeof(Triangle);
        memcpy(W.h_tris_pinned + b, s.triangles + b, bytes);
        ck(cudaMemcpyAsync(W.d_tris + b, W.h_tris_pinned + b, bytes, cudaMemcpyHostToDevice, st));
    }

    ck(cudaMemsetAsync(device_rgb, 0, size_t(s.width) * s.height * 3 * sizeof(float), st));
    float init_bbox[6] = {1e30f, 1e30f, 1e30f, -1e30f, -1e30f, -1e30f};
    ck(cudaMemcpyAsync(W.d_scene_bbox, init_bbox, 6 * sizeof(float), cudaMemcpyHostToDevice, st));
    W.h_ctrl_pinned[0] = N;
    ck(cudaMemcpyAsync(W.d_ref_cnt, &W.h_ctrl_pinned[0], sizeof(int), cudaMemcpyHostToDevice, st));

    k_precompute_tris<<<(N + 255) / 256, 256, 0, st>>>(W.d_tris, N, W.d_tri_geom_raw, W.d_tri_shade, W.d_scene_bbox);

    k_early_split_and_morton<<<(N + 255) / 256, 256, 0, st>>>(
        W.d_tris, N, W.cap_refs, W.d_scene_bbox, W.d_ref_lo, W.d_ref_hi, W.d_morton_in, W.d_idx_in, W.d_ref_cnt);

    ck(cudaMemcpyAsync(&W.h_ctrl_pinned[0], W.d_ref_cnt, sizeof(int), cudaMemcpyDeviceToHost, st));
    ck(cudaStreamSynchronize(st));
    int M = std::min(W.h_ctrl_pinned[0], W.cap_refs);

    if (M > 1) {
        size_t tmp_bytes = W.cub_temp_bytes;
        ck(cub::DeviceRadixSort::SortPairs(
            W.d_cub_temp, tmp_bytes,
            W.d_morton_in, W.d_morton_out, W.d_idx_in, W.d_idx_out, M, 0, 63, st));
    } else {
        ck(cudaMemcpyAsync(W.d_idx_out, W.d_idx_in, sizeof(int), cudaMemcpyDeviceToDevice, st));
    }

    k_init_bvh2_leaves<<<(M + 255) / 256, 256, 0, st>>>(
        W.d_idx_out, W.d_ref_lo, W.d_ref_hi, M,
        W.d_bvh2_lo, W.d_bvh2_hi, W.d_bvh2_parent, W.d_bvh2_tri_cnt, W.d_clusters_a);

    int ploc_init[5] = {M, M, 0, M, 0};
    ck(cudaMemcpyAsync(W.d_ploc_state, ploc_init, 5 * sizeof(int), cudaMemcpyHostToDevice, st));
    ck(cudaMemsetAsync(W.d_bvh2_visited, 0, size_t(2 * M) * sizeof(int), st));

    int cur_M_est = M;
    while (cur_M_est > 1024) {
        int batch = 1, est = cur_M_est;
        while (est > 1024 && batch < 28) { est = (int)(est * 0.72f); ++batch; }
        int grid = (cur_M_est + PLOC_BLOCK - 1) / PLOC_BLOCK;
        for (int it = 0; it < batch; ++it) {
            k_ploc_nearest<<<grid, PLOC_BLOCK, 0, st>>>(W.d_clusters_a, W.d_clusters_b, W.d_bvh2_lo, W.d_bvh2_hi, W.d_ploc_state, W.d_nearest);
            k_ploc_merge_and_count<<<grid, PLOC_BLOCK, 0, st>>>(
                W.d_clusters_a, W.d_clusters_b, W.d_nearest, W.d_bvh2_lo, W.d_bvh2_hi, W.d_bvh2_parent, W.d_bvh2_tri_cnt,
                W.d_ploc_state, W.d_flags, W.d_block_sums);
            k_scan_block_sums<<<1, 1024, 0, st>>>(W.d_block_sums, W.d_ploc_state);
            k_ploc_scatter<<<grid, PLOC_BLOCK, 0, st>>>(W.d_flags, W.d_block_sums, W.d_ploc_state, W.d_clusters_a, W.d_clusters_b);
        }
        ck(cudaMemcpyAsync(&W.h_ctrl_pinned[1], W.d_ploc_state, sizeof(int), cudaMemcpyDeviceToHost, st));
        ck(cudaStreamSynchronize(st));
        cur_M_est = W.h_ctrl_pinned[1];
    }

    k_ploc_finish_small<<<1, 1024, 0, st>>>(
        W.d_clusters_a, W.d_clusters_b, W.d_bvh2_lo, W.d_bvh2_hi, W.d_bvh2_parent, W.d_bvh2_tri_cnt, W.d_ploc_state);

    k_bvh8_dp<<<(M + 255) / 256, 256, 0, st>>>(
        M, W.d_bvh2_lo, W.d_bvh2_hi, W.d_bvh2_parent, W.d_bvh2_tri_cnt,
        W.d_bvh2_visited, W.d_dp_cost, W.d_dp_dec);

    k_init_bfs_root<<<1, 1, 0, st>>>(W.d_ploc_state, W.d_bfs_q_a, W.d_b8_counters);
    int2* qa = W.d_bfs_q_a;
    int2* qb = W.d_bfs_q_b;
    int q_cap = 1;
    while (true) {
        int levels = (M <= 1024) ? 6 : 10;
        for (int lv = 0; lv < levels; ++lv) {
            int max_q = std::min(M, q_cap);
            int grid = (max_q + 127) / 128;
            k_bvh8_emit_level<<<grid, 128, 0, st>>>(
                qa, qb, W.d_b8_counters,
                W.d_bvh2_lo, W.d_bvh2_hi, W.d_dp_dec, W.d_tri_geom_raw,
                W.d_b8_nodes, W.d_b8_tris, W.d_b8_tri_ids);
            k_swap_bfs_counters<<<1, 1, 0, st>>>(W.d_b8_counters);
            std::swap(qa, qb);
            q_cap = (q_cap < M / 8 + 1) ? (q_cap * 8) : M;
        }
        ck(cudaMemcpyAsync(&W.h_ctrl_pinned[2], &W.d_b8_counters[2], sizeof(int), cudaMemcpyDeviceToHost, st));
        ck(cudaStreamSynchronize(st));
        if (W.h_ctrl_pinned[2] == 0) break;
    }

    double lx = s.light[0], ly = s.light[1], lz = s.light[2];
    double inv_l = 1.0 / sqrt(lx * lx + ly * ly + lz * lz);

    RenderParams rp;
    rp.width = s.width; rp.height = s.height; rp.spp = s.spp; rp.ao = s.ao; rp.max_depth = s.max_depth; rp.seed = s.seed;
    rp.inv_w_2 = 2.0f / float(s.width);
    rp.inv_h_2 = 2.0f / float(s.height);
    rp.inv_spp = 1.0f / float(s.spp);
    rp.inv_ao  = (s.ao > 0) ? (1.0f / float(s.ao)) : 0.0f;
    rp.eye = make_float3(s.eye[0], s.eye[1], s.eye[2]);
    rp.u = make_float3(s.u[0], s.u[1], s.u[2]);
    rp.v = make_float3(s.v[0], s.v[1], s.v[2]);
    rp.w = make_float3(s.w[0], s.w[1], s.w[2]);
    rp.light = make_float3((float)(lx * inv_l), (float)(ly * inv_l), (float)(lz * inv_l));
    rp.light_inv_d = make_float3(
        fabsf(rp.light.x) > 1e-15f ? (1.0f / rp.light.x) : copysignf(1e15f, rp.light.x),
        fabsf(rp.light.y) > 1e-15f ? (1.0f / rp.light.y) : copysignf(1e15f, rp.light.y),
        fabsf(rp.light.z) > 1e-15f ? (1.0f / rp.light.z) : copysignf(1e15f, rp.light.z));
    rp.light_bx_lo = (rp.light.x >= 0.0f) ? 0 : 32;    rp.light_bx_hi = 32 - rp.light_bx_lo;
    rp.light_by_lo = (rp.light.y >= 0.0f) ? 64 : 96;   rp.light_by_hi = 160 - rp.light_by_lo;
    rp.light_bz_lo = (rp.light.z >= 0.0f) ? 128 : 160; rp.light_bz_hi = 288 - rp.light_bz_lo;
    rp.light_octinv = 7u ^ ((rp.light.x < 0.0f ? 1u : 0u) | (rp.light.y < 0.0f ? 2u : 0u) | (rp.light.z < 0.0f ? 4u : 0u));
    rp.ao_radius = s.ao_radius;
    rp.b8_nodes = W.d_b8_nodes;
    rp.b8_tris = W.d_b8_tris;
    rp.b8_tri_ids = W.d_b8_tri_ids;
    rp.tri_shade = W.d_tri_shade;
    rp.raw_tris = W.d_tris;

    int tile_w = (s.width + 7) / 8;
    int tile_h = (s.height + 3) / 4;
    int total_tiled_pixels = tile_w * tile_h * 32;

    int work_per_sample = std::max(1, (1 + s.ao) * s.max_depth);
    long long chunk_samples = std::max(65536LL, 134217728LL / work_per_sample);
    chunk_samples = (chunk_samples + 255) & ~255LL;

    if (s.spp >= 4 && s.width >= 64 && s.height >= 64) {
#ifdef PROFILE_PHASES
        cudaEvent_t e0, ec1a, ec1b, ec2, ec3, ec3a, e1, e2, e3, e3b, e4, e4a, e4b, e4c, e5, e6;
        cudaEventCreate(&e0); cudaEventCreate(&ec1a); cudaEventCreate(&ec1b);
        cudaEventCreate(&ec2); cudaEventCreate(&ec3); cudaEventCreate(&ec3a);
        cudaEventCreate(&e1); cudaEventCreate(&e2); cudaEventCreate(&e3); cudaEventCreate(&e3b);
        cudaEventCreate(&e4); cudaEventCreate(&e4a); cudaEventCreate(&e4b); cudaEventCreate(&e4c);
        cudaEventCreate(&e5); cudaEventCreate(&e6);
        cudaEventRecord(e0, st);
#endif
        ck(cudaMemsetAsync(W.d_pix_counters, 0, 32 * sizeof(int), st));
        // Pass 1A: Primary Classify (sky / 1-tri cover; edges -> d_q_sao_ref1 temp)
        k_cls_primary<<<(total_tiled_pixels + CLASSIFY_BLOCK - 1) / CLASSIFY_BLOCK, CLASSIFY_BLOCK, 0, st>>>(
            rp, tile_w, total_tiled_pixels, W.cap_pool,
            W.d_pix_info, W.d_cand_pool, W.d_q_single_raw, W.d_q_sao_ref1, W.d_q_plist, W.d_q_fallback,
            W.d_pix_counters, device_rgb);
#ifdef PROFILE_PHASES
        cudaEventRecord(ec1a, st);
#endif
        ck(cudaMemcpyAsync(&W.h_ctrl_pinned[4], &W.d_pix_counters[6], 4 * sizeof(int), cudaMemcpyDeviceToHost, st));
        ck(cudaStreamSynchronize(st));
        int n_single_raw = W.h_ctrl_pinned[4];
        int n_edge_raw   = W.h_ctrl_pinned[7];

        // Pass 1B: 2-tri Exact Cover on edge pixels
        if (n_edge_raw > 0) {
            k_cls_edge<<<(n_edge_raw + CLASSIFY_BLOCK - 1) / CLASSIFY_BLOCK, CLASSIFY_BLOCK, 0, st>>>(
                rp, n_edge_raw, W.cap_pool,
                W.d_q_sao_ref1, W.d_pix_info, W.d_cand_pool, W.d_q_plist, W.d_q_fallback, W.d_pix_counters);
        }
#ifdef PROFILE_PHASES
        cudaEventRecord(ec1b, st);
#endif
        // Pass 2: Single-tri Shadow Beam + Bounded Exact AO Pyramid
        if (n_single_raw > 0) {
            k_cls_single_sh_ao<<<(n_single_raw + CLASSIFY_BLOCK - 1) / CLASSIFY_BLOCK, CLASSIFY_BLOCK, 0, st>>>(
                rp, n_single_raw, W.cap_pool,
                W.d_q_single_raw, W.d_pix_info, W.d_cand_pool,
                W.d_q_sfast, W.d_q_sao, W.d_q_strace, W.d_q_ref1_cls,
                W.d_pix_counters, device_rgb);
        }
#ifdef PROFILE_PHASES
        cudaEventRecord(ec2, st);
#endif
        ck(cudaMemcpyAsync(&W.h_ctrl_pinned[4], &W.d_pix_counters[4], 4 * sizeof(int), cudaMemcpyDeviceToHost, st));
        ck(cudaStreamSynchronize(st));
        int n_plist    = W.h_ctrl_pinned[4];
        int n_ref1_cls = W.h_ctrl_pinned[7];

        // Pass 4: Exact Tight-Box Shadow Beam, Near-Planar AO & Router for ALL PLIST Pixels!
        if (n_plist > 0) {
            k_cls_plist_sh_ao<<<(n_plist + CLASSIFY_BLOCK - 1) / CLASSIFY_BLOCK, CLASSIFY_BLOCK, 0, st>>>(
                rp, n_plist, W.cap_pool,
                W.d_q_plist, W.d_pix_info, W.d_cand_pool,
                W.d_q_pfast, W.d_q_pao, W.d_q_pshao, W.d_q_pmir, W.d_pix_counters);
        }
#ifdef PROFILE_PHASES
        cudaEventRecord(ec3, st);
#endif
        // Pass 3A: Bounce-1 Primary Classify (reuses d_q_single_raw as q_ref1_sh_ao!)
        if (n_ref1_cls > 0) {
            k_cls_ref1_prim<<<(n_ref1_cls + CLASSIFY_BLOCK - 1) / CLASSIFY_BLOCK, CLASSIFY_BLOCK, 0, st>>>(
                rp, n_ref1_cls, W.cap_pool,
                W.d_q_ref1_cls, W.d_pix_info, W.d_cand_pool,
                W.d_q_sfast, W.d_q_sao, W.d_q_single_raw, W.d_q_strace, W.d_q_strace_list,
                W.d_pix_counters, device_rgb);
        }
#ifdef PROFILE_PHASES
        cudaEventRecord(ec3a, st);
#endif
        ck(cudaMemcpyAsync(&W.h_ctrl_pinned[10], &W.d_pix_counters[10], 5 * sizeof(int), cudaMemcpyDeviceToHost, st));
        ck(cudaStreamSynchronize(st));
        int n_ref1_sh_ao = W.h_ctrl_pinned[10];
        int n_pmir_raw   = W.h_ctrl_pinned[14];

        // Pass 3B: Bounce-1 Shadow + Bounded AO on REF1_SINGLE pixels
        if (n_ref1_sh_ao > 0) {
            k_cls_ref1_sh_ao<<<(n_ref1_sh_ao + CLASSIFY_BLOCK - 1) / CLASSIFY_BLOCK, CLASSIFY_BLOCK, 0, st>>>(
                rp, n_ref1_sh_ao, W.cap_pool,
                W.d_q_single_raw, W.d_pix_info, W.d_cand_pool,
                W.d_q_sfast, W.d_q_sao, W.d_q_sao_ref1, W.d_q_strace,
                W.d_pix_counters, device_rgb);
        }
        // Pass 4B: Coplanar-Mirror Bounce-1 Classifier on q_pmir (reuses free d_q_plist & d_q_ref1_cls!)
        if (n_pmir_raw > 0) {
            k_cls_pmir_ref1<<<(n_pmir_raw + CLASSIFY_BLOCK - 1) / CLASSIFY_BLOCK, CLASSIFY_BLOCK, 0, st>>>(
                rp, n_pmir_raw, W.cap_pool,
                W.d_q_pmir, W.d_pix_info, W.d_cand_pool,
                W.d_q_pfast, W.d_q_pao, W.d_q_pshao, W.d_q_plist, W.d_q_ref1_cls,
                W.d_pix_counters);
        }
#ifdef PROFILE_PHASES
        cudaEventRecord(e1, st);
#endif
        ck(cudaMemcpyAsync(&W.h_ctrl_pinned[8], W.d_pix_counters, 20 * sizeof(int), cudaMemcpyDeviceToHost, st));
        ck(cudaStreamSynchronize(st));

        int pool_used     = W.h_ctrl_pinned[8];
        int n_sfast       = W.h_ctrl_pinned[9];
        int n_sao         = W.h_ctrl_pinned[10];
        int n_strace      = W.h_ctrl_pinned[11];
        n_plist           = W.h_ctrl_pinned[12];
        int n_fallback    = W.h_ctrl_pinned[13];
        int n_sao_ref1    = W.h_ctrl_pinned[16];
        int n_pfast       = W.h_ctrl_pinned[19];
        int n_pao         = W.h_ctrl_pinned[20];
        int n_pshao       = W.h_ctrl_pinned[21];
        int n_pmir_list   = W.h_ctrl_pinned[24];
        int n_pmir_trace  = W.h_ctrl_pinned[25];
        int n_strace_list = W.h_ctrl_pinned[23];
#ifdef PROFILE_PHASES
        int n_pmir_sky    = W.h_ctrl_pinned[26];
        int n_pmir_single = W.h_ctrl_pinned[27];
#endif
        (void)pool_used;

        if (n_sfast > 0) {
            long long total = (long long)n_sfast * s.spp;
            for (long long off = 0; off < total; off += chunk_samples * 2) {
                int end = (int)std::min(total, off + chunk_samples * 2);
                int cnt = end - (int)off;
                k_shade_sfast<<<(cnt + 255) / 256, 256, 0, st>>>(
                    rp, W.d_q_sfast, W.d_pix_info, W.d_cand_pool, (int)off, end, device_rgb);
            }
        }
#ifdef PROFILE_PHASES
        cudaEventRecord(e2, st);
#endif
        if (n_sao > 0) {
            long long rays_per_pix = (long long)s.spp * s.ao;
            if (rays_per_pix <= 512) {
                int pix_per_blk = std::min(SAO_TILE_MAX_PIX, std::max(1, SAO_TILE_MAX_RAYS / (int)rays_per_pix));
                int grid = (n_sao + pix_per_blk - 1) / pix_per_blk;
                k_shade_sao_refill<<<grid, SAO_TILE_BLOCK, 0, st>>>(
                    rp, W.d_q_sao, W.d_pix_info, W.d_cand_pool, n_sao, pix_per_blk, device_rgb);
            } else {
                long long total_ao = (long long)n_sao * rays_per_pix;
                long long ao_chunk = 33554432LL;
                for (long long off = 0; off < total_ao; off += ao_chunk) {
                    long long end = std::min(total_ao, off + ao_chunk);
                    int cnt = (int)(end - off);
                    k_shade_sao_sorted<<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_sao, W.d_pix_info, W.d_cand_pool, off, end, device_rgb);
                }
            }
        }
#ifdef PROFILE_PHASES
        cudaEventRecord(e3, st);
#endif
        if (n_sao_ref1 > 0) {
            long long items_per_pix = (long long)s.spp * s.ao * 2LL;
            if (items_per_pix <= 512) {
                int pix_per_blk = std::min(4, std::max(1, 512 / (int)items_per_pix));
                int grid = (n_sao_ref1 + pix_per_blk - 1) / pix_per_blk;
                k_shade_sao_ref1_refill<<<grid, AO_BLOCK, 0, st>>>(
                    rp, W.d_q_sao_ref1, W.d_pix_info, W.d_cand_pool, n_sao_ref1, pix_per_blk, device_rgb);
            } else {
                long long total_ao = (long long)n_sao_ref1 * items_per_pix;
                long long ao_chunk = 33554432LL;
                for (long long off = 0; off < total_ao; off += ao_chunk) {
                    long long end = std::min(total_ao, off + ao_chunk);
                    int cnt = (int)(end - off);
                    k_shade_sao_ref1<<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_sao_ref1, W.d_pix_info, W.d_cand_pool, off, end, device_rgb);
                }
            }
        }
#ifdef PROFILE_PHASES
        cudaEventRecord(e3b, st);
#endif
        const long long rare_chunk = std::min(chunk_samples, (long long)RARE_CAP);
        auto drain_rare = [&]() {
            k_trace_rare_bounces<<<456, TRACE_BLOCK, 0, st>>>(
                rp, W.d_rare_o, W.d_rare_d, W.d_rare_td, W.d_rare_cnt, device_rgb);
            ck(cudaMemsetAsync(W.d_rare_cnt, 0, sizeof(int), st));
        };
        ck(cudaMemsetAsync(W.d_rare_cnt, 0, sizeof(int), st));

        if (n_strace_list > 0) {
            long long total = (long long)n_strace_list * s.spp;
            for (long long off = 0; off < total; off += rare_chunk) {
                long long end = std::min(total, off + rare_chunk);
                int cnt = (int)(end - off);
                if (s.ao == 1) {
                    k_shade_strace_list<true><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_strace_list, W.d_pix_info, W.d_cand_pool, off, end,
                        W.d_rare_o, W.d_rare_d, W.d_rare_td, W.d_rare_cnt, device_rgb);
                } else {
                    k_shade_strace_list<false><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_strace_list, W.d_pix_info, W.d_cand_pool, off, end,
                        W.d_rare_o, W.d_rare_d, W.d_rare_td, W.d_rare_cnt, device_rgb);
                }
                drain_rare();
            }
        }
        if (n_strace > 0) {
            long long total = (long long)n_strace * s.spp;
            for (long long off = 0; off < total; off += rare_chunk) {
                long long end = std::min(total, off + rare_chunk);
                int cnt = (int)(end - off);
                if (s.ao == 1) {
                    k_shade_strace<true><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_strace, W.d_pix_info, W.d_cand_pool, off, end,
                        W.d_rare_o, W.d_rare_d, W.d_rare_td, W.d_rare_cnt, device_rgb);
                } else {
                    k_shade_strace<false><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_strace, W.d_pix_info, W.d_cand_pool, off, end,
                        W.d_rare_o, W.d_rare_d, W.d_rare_td, W.d_rare_cnt, device_rgb);
                }
                drain_rare();
            }
        }
#ifdef PROFILE_PHASES
        cudaEventRecord(e4, st);
#endif
        if (n_pfast > 0) {
            long long total = (long long)n_pfast * s.spp;
            for (long long off = 0; off < total; off += chunk_samples * 2) {
                int end = (int)std::min(total, off + chunk_samples * 2);
                int cnt = end - (int)off;
                k_shade_pfast<<<(cnt + 255) / 256, 256, 0, st>>>(
                    rp, W.d_q_pfast, W.d_pix_info, W.d_cand_pool, (int)off, end, device_rgb);
            }
        }
#ifdef PROFILE_PHASES
        cudaEventRecord(e4a, st);
#endif
        if (n_pao > 0) {
            long long total = (long long)n_pao * s.spp;
            for (long long off = 0; off < total; off += chunk_samples * 2) {
                long long end = std::min(total, off + chunk_samples * 2);
                int cnt = (int)(end - off);
                if (s.ao == 1) {
                    k_shade_pao_sorted<true><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_pao, W.d_pix_info, W.d_cand_pool, off, end, device_rgb);
                } else {
                    k_shade_pao_sorted<false><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_pao, W.d_pix_info, W.d_cand_pool, off, end, device_rgb);
                }
            }
        }
#ifdef PROFILE_PHASES
        cudaEventRecord(e4b, st);
#endif
        if (n_pshao > 0) {
            long long total = (long long)n_pshao * s.spp;
            for (long long off = 0; off < total; off += chunk_samples) {
                long long end = std::min(total, off + chunk_samples);
                int cnt = (int)(end - off);
                if (s.ao == 1) {
                    k_shade_pshao_sorted<true><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_pshao, W.d_pix_info, W.d_cand_pool, off, end, device_rgb);
                } else {
                    k_shade_pshao_sorted<false><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_pshao, W.d_pix_info, W.d_cand_pool, off, end, device_rgb);
                }
            }
        }
#ifdef PROFILE_PHASES
        cudaEventRecord(e4c, st);
#endif
        if (n_pmir_list > 0) {
            long long total = (long long)n_pmir_list * s.spp;
            for (long long off = 0; off < total; off += rare_chunk) {
                long long end = std::min(total, off + rare_chunk);
                int cnt = (int)(end - off);
                if (s.ao == 1) {
                    k_shade_pmir_list<true><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_plist, W.d_pix_info, W.d_cand_pool, off, end,
                        W.d_rare_o, W.d_rare_d, W.d_rare_td, W.d_rare_cnt, device_rgb);
                } else {
                    k_shade_pmir_list<false><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_plist, W.d_pix_info, W.d_cand_pool, off, end,
                        W.d_rare_o, W.d_rare_d, W.d_rare_td, W.d_rare_cnt, device_rgb);
                }
                drain_rare();
            }
        }
        if (n_pmir_trace > 0) {
            long long total = (long long)n_pmir_trace * s.spp;
            for (long long off = 0; off < total; off += rare_chunk) {
                long long end = std::min(total, off + rare_chunk);
                int cnt = (int)(end - off);
                if (s.ao == 1) {
                    k_shade_plist<true><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_ref1_cls, W.d_pix_info, W.d_cand_pool, off, end,
                        W.d_rare_o, W.d_rare_d, W.d_rare_td, W.d_rare_cnt, device_rgb);
                } else {
                    k_shade_plist<false><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_ref1_cls, W.d_pix_info, W.d_cand_pool, off, end,
                        W.d_rare_o, W.d_rare_d, W.d_rare_td, W.d_rare_cnt, device_rgb);
                }
                drain_rare();
            }
        }
#ifdef PROFILE_PHASES
        cudaEventRecord(e5, st);
#endif
        if (n_fallback > 0) {
            long long total = (long long)n_fallback * s.spp;
            for (long long off = 0; off < total; off += rare_chunk) {
                long long end = std::min(total, off + rare_chunk);
                int cnt = (int)(end - off);
                if (s.ao == 1) {
                    k_trace_fallback<true><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_fallback, tile_w, off, end,
                        W.d_rare_o, W.d_rare_d, W.d_rare_td, W.d_rare_cnt, device_rgb);
                } else {
                    k_trace_fallback<false><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                        rp, W.d_q_fallback, tile_w, off, end,
                        W.d_rare_o, W.d_rare_d, W.d_rare_td, W.d_rare_cnt, device_rgb);
                }
                drain_rare();
            }
        }
#ifdef PROFILE_PHASES
        cudaEventRecord(e6, st);
        cudaEventSynchronize(e6);
        float t_c1a, t_c1b, t_c2, t_c4, t_c3a, t_c3b, t_sf, t_sao, t_saor, t_st, t_pf, t_pao, t_pshao, t_pmir, t_fb;
        cudaEventElapsedTime(&t_c1a,   e0,   ec1a);
        cudaEventElapsedTime(&t_c1b,   ec1a, ec1b);
        cudaEventElapsedTime(&t_c2,    ec1b, ec2);
        cudaEventElapsedTime(&t_c4,    ec2,  ec3);
        cudaEventElapsedTime(&t_c3a,   ec3,  ec3a);
        cudaEventElapsedTime(&t_c3b,   ec3a, e1);
        cudaEventElapsedTime(&t_sf,    e1,   e2);
        cudaEventElapsedTime(&t_sao,   e2,   e3);
        cudaEventElapsedTime(&t_saor,  e3,   e3b);
        cudaEventElapsedTime(&t_st,    e3b,  e4);
        cudaEventElapsedTime(&t_pf,    e4,   e4a);
        cudaEventElapsedTime(&t_pao,   e4a,  e4b);
        cudaEventElapsedTime(&t_pshao, e4b,  e4c);
        cudaEventElapsedTime(&t_pmir,  e4c,  e5);
        cudaEventElapsedTime(&t_fb,    e5,   e6);
        int tot_pix = s.width * s.height;
        int n_done = tot_pix - n_sfast - n_sao - n_sao_ref1 - n_strace - n_strace_list - n_plist - n_fallback;
        fprintf(stderr, "PROF M=%d pool=%d/%d | done=%d(%.1f%%) sf=%d sao=%d saor=%d st=%d+%d pl=%d(pf=%d pao=%d psh=%d pmir=%d+%d[sky=%d sgl=%d]) fb=%d\n",
                M, pool_used, W.cap_pool, n_done, 100.0*n_done/tot_pix, n_sfast, n_sao, n_sao_ref1,
                n_strace_list, n_strace, n_plist, n_pfast, n_pao, n_pshao, n_pmir_list, n_pmir_trace, n_pmir_sky, n_pmir_single, n_fallback);
        fprintf(stderr, "TIME(ms): cls=%.2f(p1a=%.2f p1b=%.2f p2=%.2f p4=%.2f p3a=%.2f p3b=%.2f) sf=%.2f sao=%.2f saor=%.2f st=%.2f pl=%.2f(pf=%.2f pao=%.2f psh=%.2f pmir=%.2f) fb=%.2f\n",
                t_c1a+t_c1b+t_c2+t_c4+t_c3a+t_c3b, t_c1a, t_c1b, t_c2, t_c4, t_c3a, t_c3b,
                t_sf, t_sao, t_saor, t_st, t_pf+t_pao+t_pshao+t_pmir, t_pf, t_pao, t_pshao, t_pmir, t_fb);
        cudaEventDestroy(e0); cudaEventDestroy(ec1a); cudaEventDestroy(ec1b);
        cudaEventDestroy(ec2); cudaEventDestroy(ec3); cudaEventDestroy(ec3a);
        cudaEventDestroy(e1); cudaEventDestroy(e2); cudaEventDestroy(e3); cudaEventDestroy(e3b);
        cudaEventDestroy(e4); cudaEventDestroy(e4a); cudaEventDestroy(e4b); cudaEventDestroy(e4c);
        cudaEventDestroy(e5); cudaEventDestroy(e6);
#endif
    } else {
        const long long rare_chunk = std::min(chunk_samples, (long long)RARE_CAP);
        ck(cudaMemsetAsync(W.d_rare_cnt, 0, sizeof(int), st));
        long long total_samples = (long long)total_tiled_pixels * s.spp;
        for (long long off = 0; off < total_samples; off += rare_chunk) {
            long long end = std::min(total_samples, off + rare_chunk);
            int cnt = (int)(end - off);
            if (s.ao == 1) {
                k_trace_fallback<true><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                    rp, nullptr, tile_w, off, end,
                    W.d_rare_o, W.d_rare_d, W.d_rare_td, W.d_rare_cnt, device_rgb);
            } else {
                k_trace_fallback<false><<<(cnt + AO_BLOCK - 1) / AO_BLOCK, AO_BLOCK, 0, st>>>(
                    rp, nullptr, tile_w, off, end,
                    W.d_rare_o, W.d_rare_d, W.d_rare_td, W.d_rare_cnt, device_rgb);
            }
            k_trace_rare_bounces<<<456, TRACE_BLOCK, 0, st>>>(
                rp, W.d_rare_o, W.d_rare_d, W.d_rare_td, W.d_rare_cnt, device_rgb);
            ck(cudaMemsetAsync(W.d_rare_cnt, 0, sizeof(int), st));
        }
    }

    ck(cudaGetLastError());
}
