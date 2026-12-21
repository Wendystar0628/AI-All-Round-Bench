#include "render_math.cuh"
#include <cub/cub.cuh>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>

namespace {

struct PhaseTimers {
    double h2d = 0, bvh = 0, hints = 0, frustum = 0;
    double prim = 0, pack = 0, bnc_bld = 0, shadow = 0, ao_trace = 0, bnc_trace = 0;
};
static double ev_ms(cudaEvent_t a, cudaEvent_t b) {
    cudaEventSynchronize(b);
    float ms = 0; cudaEventElapsedTime(&ms, a, b);
    return double(ms);
}


static void ck(cudaError_t e) {
    if (e != cudaSuccess) {
        fprintf(stderr, "solution CUDA error %d: %s\n", int(e), cudaGetErrorString(e));
        exit(2);
    }
}

struct alignas(128) BVH4Node {
    float4 lox, hix;
    float4 loy, hiy;
    float4 loz, hiz;
    uint4 child;
    uint4 pad; // 128 bytes total = exact L1 cache line
};

struct alignas(16) TriGeom {
    float v0x, v0y, v0z, e1x;
    float e1y, e1z, e2x, e2y;
    float e2z, nx, ny, nz; // precomputed unit normal in nx, ny, nz
};


struct alignas(16) EyeTri {
    float nx, ny, nz, t_raw;
    float rx, ry, rz, pad0;
    float qx, qy, qz, pad1;
};

struct alignas(16) ShadowTri {
    float pux, puy, puz, off_u;
    float pvx, pvy, pvz, off_v;
    float ptx, pty, ptz, off_t;
};

struct alignas(16) TriMat {
    float r, g, b, mirror;
};

struct QueueItem {
    int bvh2_node;
    int bvh4_idx;
};

constexpr int MAX_LEAF_TRIS = 4;
constexpr float C_NODE4 = 1.0f;
constexpr float C_TRI = 0.75f;
constexpr float AABB_PAD = 3e-5f;

constexpr int MAX_TILE_TRIS = 64;
constexpr int BLOCK_THREADS = 128;
constexpr int SH_STACK = 12;
constexpr int SPILL_STRIDE = 64;
constexpr int CHUNK_SAMPLES = 67108864;
constexpr int NUM_WARPS_MAX = CHUNK_SAMPLES / 32;
constexpr int PACK_BLOCKS = 1024;
constexpr int PACK_THREADS = 1024;

struct alignas(16) BounceItem {
    float4 o_ps;  // ox, oy, oz, as_float((uint32_t(pixel) << 9) | uint32_t(sid))
    float4 d_thr; // dx, dy, dz, through
};

static bool g_prof_env = false;
static int g_num_sms = 76;
static int g_max_blocks = 912;
static int g_blk_prim = 912;
static int g_blk_bounce = 912;
static int g_blk_shadow = 912;
static int g_blk_ao = 912;
static int g_blk_fused = 912;
static int g_cap_pixels = 0;
static int g_cap_tiles4 = 0;

constexpr int AO_GX = 72, AO_GY = 22, AO_GZ = 72;
constexpr int AO_CELLS = 114048;
constexpr int AO_SLOTS = 114048;
constexpr int SH_GX = 96, SH_GY = 96, SH_GZ = 24;
constexpr int SH_CELLS = 221184;
struct GridConst {
    float3 ao_lo, ao_inv, ao_bias;
    float3 sh_lo, sh_inv, sh_bias;
    float3 sh_lu, sh_lv, sh_lw;
    uint32_t spp_m, spp_sh, t4x_m, t4x_sh, ao_m, ao_sh;
};
__constant__ GridConst c_grid;
static uint32_t* d_ao_cell_entry = nullptr;
static uint32_t* d_sh_cell_entry = nullptr;
static cudaStream_t s_bnc_stream = nullptr;
static cudaEvent_t ev_pack_d0 = nullptr, ev_bnc_ready = nullptr;


// Persistent workspace allocated in init()
static int g_cap_tris = 0;
static Triangle* d_tris_in = nullptr;

static TriGeom* d_tri_geom = nullptr;
static EyeTri* d_eye_tris = nullptr;
static ShadowTri* d_sh_tris = nullptr;
static TriMat* d_tri_mat = nullptr;
static BVH4Node* d_bvh4_nodes = nullptr;
static uint32_t* d_spill = nullptr;

// Builder buffers
static uint64_t* d_morton_a = nullptr;
static uint64_t* d_morton_b = nullptr;
static int* d_idx_a = nullptr;
static int* d_idx_b = nullptr;
static void* d_cub_temp = nullptr;
static size_t g_cub_temp_bytes = 0;

static int* d_left = nullptr;
static int* d_right = nullptr;
static int* d_parent = nullptr;
static int* d_visits = nullptr;
static float4* d_bmin = nullptr;
static float4* d_bmax = nullptr;
static int* d_tri_cnt = nullptr;
static float4* d_dp_cost = nullptr;
static uchar4* d_dp_choice = nullptr;

static QueueItem* d_q_a = nullptr;
static QueueItem* d_q_b = nullptr;
static int* d_counters = nullptr; // [0..2]=BVH4 BFS, [3..15]=wavefront queues & work counters
static uint32_t* d_root_ref = nullptr;
static int* h_cnt_pinned = nullptr;

// Primary tile-frustum & pixel-hint caches
static int* d_hint_tri = nullptr;
static int* d_shadow_hint = nullptr;
static int* d_tile_mode = nullptr;
static uint32_t* d_tile_entry = nullptr;
static uint32_t* d_tile_tris = nullptr;

// Chunked wavefront buffers
static float* d_hit_t = nullptr;
static int* d_hit_id = nullptr;
static int* d_diff_rays = nullptr;
static int* d_bounce_src = nullptr;
static uint32_t* d_warp_diff_mask = nullptr;
static uint32_t* d_warp_bounce_mask = nullptr;
static int* d_warp_diff_off = nullptr;
static int* d_warp_bnc_off = nullptr;
static int* d_pack_blk = nullptr;
static BounceItem* d_bounce_a = nullptr;
static BounceItem* d_bounce_b = nullptr;

// ---- Device helpers ----

__device__ inline int floatToOrderedInt(float f) {
    int bits = __float_as_int(f);
    return (bits >= 0) ? bits : (bits ^ 0x7fffffff);
}

__device__ inline float orderedIntToFloat(int i) {
    int bits = (i >= 0) ? i : (i ^ 0x7fffffff);
    return __int_as_float(bits);
}

__device__ inline uint64_t expandBits21(uint32_t v) {
    uint64_t x = v & 0x1fffffu;
    x = (x | (x << 32)) & 0x1f00000000ffffULL;
    x = (x | (x << 16)) & 0x1f0000ff0000ffULL;
    x = (x | (x << 8))  & 0x100f00f00f00f00fULL;
    x = (x | (x << 4))  & 0x10c30c30c30c30c3ULL;
    x = (x | (x << 2))  & 0x1249249249249249ULL;
    return x;
}

__device__ inline float halfArea(float lx, float ly, float lz, float hx, float hy, float hz) {
    float dx = fmaxf(0.0f, hx - lx);
    float dy = fmaxf(0.0f, hy - ly);
    float dz = fmaxf(0.0f, hz - lz);
    return dx * dy + dy * dz + dz * dx;
}

__device__ inline float3 add3(float3 a, float3 b) { return make_float3(a.x + b.x, a.y + b.y, a.z + b.z); }
__device__ inline float3 sub3(float3 a, float3 b) { return make_float3(a.x - b.x, a.y - b.y, a.z - b.z); }
__device__ inline float3 mul3(float3 a, float s) { return make_float3(a.x * s, a.y * s, a.z * s); }
__device__ inline float dot3(float3 a, float3 b) { return fmaf(a.x, b.x, fmaf(a.y, b.y, a.z * b.z)); }
__device__ inline float3 cross3(float3 a, float3 b) {
    return make_float3(fmaf(a.y, b.z, -a.z * b.y), fmaf(a.z, b.x, -a.x * b.z), fmaf(a.x, b.y, -a.y * b.x));
}
__device__ inline float3 unit3(float3 a) { return mul3(a, rsqrtf(dot3(a, a))); }

__device__ inline TriGeom makeTriGeom(const Triangle& t) {
    TriGeom g;
    g.v0x = t.v0[0]; g.v0y = t.v0[1]; g.v0z = t.v0[2];
    float3 e1 = make_float3(t.v1[0] - t.v0[0], t.v1[1] - t.v0[1], t.v1[2] - t.v0[2]);
    float3 e2 = make_float3(t.v2[0] - t.v0[0], t.v2[1] - t.v0[1], t.v2[2] - t.v0[2]);
    float3 n = unit3(cross3(e1, e2));
    g.e1x = e1.x; g.e1y = e1.y; g.e1z = e1.z;
    g.e2x = e2.x; g.e2y = e2.y; g.e2z = e2.z;
    g.nx = n.x; g.ny = n.y; g.nz = n.z;
    return g;
}


static int g_cap_refs = 0;
static int* d_scene_vbox = nullptr;
static float4* d_ref_lo = nullptr;
static float4* d_ref_hi = nullptr;
static int* d_ref_tri = nullptr;

__global__ void kComputeVertexBounds(const Triangle* __restrict__ tris, int N, int* __restrict__ vbox) {
    float lox = 1e30f, loy = 1e30f, loz = 1e30f;
    float hix = -1e30f, hiy = -1e30f, hiz = -1e30f;
    int tid = blockIdx.x * blockDim.x + threadIdx.x;
    int stride = blockDim.x * gridDim.x;
    for (int i = tid; i < N; i += stride) {
        const Triangle& t = tris[i];
        lox = fminf(lox, fminf(t.v0[0], fminf(t.v1[0], t.v2[0])));
        loy = fminf(loy, fminf(t.v0[1], fminf(t.v1[1], t.v2[1])));
        loz = fminf(loz, fminf(t.v0[2], fminf(t.v1[2], t.v2[2])));
        hix = fmaxf(hix, fmaxf(t.v0[0], fmaxf(t.v1[0], t.v2[0])));
        hiy = fmaxf(hiy, fmaxf(t.v0[1], fmaxf(t.v1[1], t.v2[1])));
        hiz = fmaxf(hiz, fmaxf(t.v0[2], fmaxf(t.v1[2], t.v2[2])));
    }
    for (int off = 16; off >= 1; off >>= 1) {
        lox = fminf(lox, __shfl_down_sync(0xffffffff, lox, off));
        loy = fminf(loy, __shfl_down_sync(0xffffffff, loy, off));
        loz = fminf(loz, __shfl_down_sync(0xffffffff, loz, off));
        hix = fmaxf(hix, __shfl_down_sync(0xffffffff, hix, off));
        hiy = fmaxf(hiy, __shfl_down_sync(0xffffffff, hiy, off));
        hiz = fmaxf(hiz, __shfl_down_sync(0xffffffff, hiz, off));
    }
    __shared__ float s_val[6 * 8];
    int warp = threadIdx.x >> 5;
    int lane = threadIdx.x & 31;
    if (lane == 0) {
        s_val[warp * 6 + 0] = lox; s_val[warp * 6 + 1] = loy; s_val[warp * 6 + 2] = loz;
        s_val[warp * 6 + 3] = hix; s_val[warp * 6 + 4] = hiy; s_val[warp * 6 + 5] = hiz;
    }
    __syncthreads();
    if (threadIdx.x == 0) {
        int nwarps = (blockDim.x + 31) >> 5;
        for (int w = 1; w < nwarps; w++) {
            lox = fminf(lox, s_val[w * 6 + 0]); loy = fminf(loy, s_val[w * 6 + 1]); loz = fminf(loz, s_val[w * 6 + 2]);
            hix = fmaxf(hix, s_val[w * 6 + 3]); hiy = fmaxf(hiy, s_val[w * 6 + 4]); hiz = fmaxf(hiz, s_val[w * 6 + 5]);
        }
        if (lox <= hix) {
            atomicMin(&vbox[0], floatToOrderedInt(lox));
            atomicMin(&vbox[1], floatToOrderedInt(loy));
            atomicMin(&vbox[2], floatToOrderedInt(loz));
            atomicMax(&vbox[3], floatToOrderedInt(hix));
            atomicMax(&vbox[4], floatToOrderedInt(hiy));
            atomicMax(&vbox[5], floatToOrderedInt(hiz));
        }
    }
}

__device__ inline float getComp(float3 v, int k) { return k == 0 ? v.x : (k == 1 ? v.y : v.z); }

__device__ inline bool clipTriToBox(const Triangle& t, float3 blo, float3 bhi, float3& out_lo, float3& out_hi) {
    float3 poly[10], tmp[10];
    poly[0] = make_float3(t.v0[0], t.v0[1], t.v0[2]);
    poly[1] = make_float3(t.v1[0], t.v1[1], t.v1[2]);
    poly[2] = make_float3(t.v2[0], t.v2[1], t.v2[2]);
    int nv = 3;
    for (int ax = 0; ax < 3; ax++) {
        float plane_lo = getComp(blo, ax), plane_hi = getComp(bhi, ax);
        int nv2 = 0;
        for (int i = 0; i < nv; i++) {
            float3 a = poly[i], b = poly[(i + 1) == nv ? 0 : (i + 1)];
            float va = getComp(a, ax), vb = getComp(b, ax);
            bool ina = (va >= plane_lo - 1e-6f), inb = (vb >= plane_lo - 1e-6f);
            if (ina && nv2 < 10) tmp[nv2++] = a;
            if (ina != inb && nv2 < 10) {
                float d = vb - va;
                float alpha = (fabsf(d) > 1e-20f) ? fminf(1.0f, fmaxf(0.0f, (plane_lo - va) / d)) : 0.5f;
                tmp[nv2++] = make_float3(a.x + alpha * (b.x - a.x), a.y + alpha * (b.y - a.y), a.z + alpha * (b.z - a.z));
            }
        }
        if (nv2 == 0) return false;
        nv = 0;
        for (int i = 0; i < nv2; i++) {
            float3 a = tmp[i], b = tmp[(i + 1) == nv2 ? 0 : (i + 1)];
            float va = getComp(a, ax), vb = getComp(b, ax);
            bool ina = (va <= plane_hi + 1e-6f), inb = (vb <= plane_hi + 1e-6f);
            if (ina && nv < 10) poly[nv++] = a;
            if (ina != inb && nv < 10) {
                float d = vb - va;
                float alpha = (fabsf(d) > 1e-20f) ? fminf(1.0f, fmaxf(0.0f, (plane_hi - va) / d)) : 0.5f;
                poly[nv++] = make_float3(a.x + alpha * (b.x - a.x), a.y + alpha * (b.y - a.y), a.z + alpha * (b.z - a.z));
            }
        }
        if (nv == 0) return false;
    }
    out_lo = make_float3(1e30f, 1e30f, 1e30f);
    out_hi = make_float3(-1e30f, -1e30f, -1e30f);
    for (int i = 0; i < nv; i++) {
        out_lo.x = fminf(out_lo.x, poly[i].x); out_hi.x = fmaxf(out_hi.x, poly[i].x);
        out_lo.y = fminf(out_lo.y, poly[i].y); out_hi.y = fmaxf(out_hi.y, poly[i].y);
        out_lo.z = fminf(out_lo.z, poly[i].z); out_hi.z = fmaxf(out_hi.z, poly[i].z);
    }
    out_lo.x = fmaxf(blo.x, out_lo.x - 1e-5f); out_hi.x = fminf(bhi.x, out_hi.x + 1e-5f);
    out_lo.y = fmaxf(blo.y, out_lo.y - 1e-5f); out_hi.y = fminf(bhi.y, out_hi.y + 1e-5f);
    out_lo.z = fmaxf(blo.z, out_lo.z - 1e-5f); out_hi.z = fminf(bhi.z, out_hi.z + 1e-5f);
    return (out_lo.x <= out_hi.x && out_lo.y <= out_hi.y && out_lo.z <= out_hi.z);
}

__global__ void kPreSplitEmit(const Triangle* __restrict__ tris, int N, const int* __restrict__ vbox,
                              int extra_budget, float4* __restrict__ ref_lo, float4* __restrict__ ref_hi,
                              int* __restrict__ ref_tri, int* __restrict__ counters) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= N) return;
    float slx = orderedIntToFloat(vbox[0]), sly = orderedIntToFloat(vbox[1]), slz = orderedIntToFloat(vbox[2]);
    float shx = orderedIntToFloat(vbox[3]), shy = orderedIntToFloat(vbox[4]), shz = orderedIntToFloat(vbox[5]);
    float smax = fmaxf(shx - slx, fmaxf(shy - sly, shz - slz));
    float split_thresh = fmaxf(1e-4f, smax / 64.0f);

    const Triangle& t = tris[i];
    float3 tlo = make_float3(fminf(t.v0[0], fminf(t.v1[0], t.v2[0])),
                             fminf(t.v0[1], fminf(t.v1[1], t.v2[1])),
                             fminf(t.v0[2], fminf(t.v1[2], t.v2[2])));
    float3 thi = make_float3(fmaxf(t.v0[0], fmaxf(t.v1[0], t.v2[0])),
                             fmaxf(t.v0[1], fmaxf(t.v1[1], t.v2[1])),
                             fmaxf(t.v0[2], fmaxf(t.v1[2], t.v2[2])));
    float ex = thi.x - tlo.x, ey = thi.y - tlo.y, ez = thi.z - tlo.z;
    float max_e = fmaxf(ex, fmaxf(ey, ez));
    float3 out_lo[16], out_hi[16];
    int cnt = 0;

    if (N > 2048 && extra_budget > 0 && max_e > split_thresh) {
        int nx = min(4, max(1, int(ceilf(ex / split_thresh))));
        int ny = min(4, max(1, int(ceilf(ey / split_thresh))));
        int nz = min(4, max(1, int(ceilf(ez / split_thresh))));
        while (nx * ny * nz > 16) {
            if (nx >= ny && nx >= nz && nx > 1) nx--;
            else if (ny >= nx && ny >= nz && ny > 1) ny--;
            else if (nz > 1) nz--;
            else break;
        }
        if (nx * ny * nz > 1) {
            float dx = ex / float(nx), dy = ey / float(ny), dz = ez / float(nz);
            for (int iz = 0; iz < nz; iz++) {
                float zlo = tlo.z + iz * dz, zhi = (iz + 1 == nz) ? thi.z : (tlo.z + (iz + 1) * dz);
                for (int iy = 0; iy < ny; iy++) {
                    float ylo = tlo.y + iy * dy, yhi = (iy + 1 == ny) ? thi.y : (tlo.y + (iy + 1) * dy);
                    for (int ix = 0; ix < nx; ix++) {
                        float xlo = tlo.x + ix * dx, xhi = (ix + 1 == nx) ? thi.x : (tlo.x + (ix + 1) * dx);
                        float3 clo, chi;
                        if (clipTriToBox(t, make_float3(xlo, ylo, zlo), make_float3(xhi, yhi, zhi), clo, chi)) {
                            out_lo[cnt] = clo; out_hi[cnt] = chi; cnt++;
                        }
                    }
                }
            }
        }
    }
    if (cnt > 1) {
        int prev = atomicAdd(&counters[10], cnt - 1);
        if (prev + (cnt - 1) > extra_budget) cnt = 0;
    }
    if (cnt <= 1) { out_lo[0] = tlo; out_hi[0] = thi; cnt = 1; }
    int base = atomicAdd(&counters[11], cnt);
    for (int k = 0; k < cnt; k++) {
        ref_lo[base + k] = make_float4(out_lo[k].x, out_lo[k].y, out_lo[k].z, 0.0f);
        ref_hi[base + k] = make_float4(out_hi[k].x, out_hi[k].y, out_hi[k].z, 0.0f);
        ref_tri[base + k] = i;
    }
}

__global__ void kComputeMortonRefs(const float4* __restrict__ ref_lo, const float4* __restrict__ ref_hi, int R,
                                   const int* __restrict__ vbox, uint64_t* __restrict__ morton, int* __restrict__ idx) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= R) return;
    float lox = orderedIntToFloat(vbox[0]), loy = orderedIntToFloat(vbox[1]), loz = orderedIntToFloat(vbox[2]);
    float hix = orderedIntToFloat(vbox[3]), hiy = orderedIntToFloat(vbox[4]), hiz = orderedIntToFloat(vbox[5]);
    float invx = (hix > lox) ? (2097151.0f / (hix - lox)) : 0.0f;
    float invy = (hiy > loy) ? (2097151.0f / (hiy - loy)) : 0.0f;
    float invz = (hiz > loz) ? (2097151.0f / (hiz - loz)) : 0.0f;
    float4 mn = ref_lo[i], mx = ref_hi[i];
    float cx = 0.5f * (mn.x + mx.x), cy = 0.5f * (mn.y + mx.y), cz = 0.5f * (mn.z + mx.z);
    uint32_t qx = uint32_t(fminf(fmaxf((cx - lox) * invx, 0.0f), 2097151.0f));
    uint32_t qy = uint32_t(fminf(fmaxf((cy - loy) * invy, 0.0f), 2097151.0f));
    uint32_t qz = uint32_t(fminf(fmaxf((cz - loz) * invz, 0.0f), 2097151.0f));
    morton[i] = (expandBits21(qx) << 2) | (expandBits21(qy) << 1) | expandBits21(qz);
    idx[i] = i;
}

__global__ void kInitLeavesAndRefitRefs(const float4* __restrict__ ref_lo, const float4* __restrict__ ref_hi,
                                        const int* __restrict__ sorted_ref_idx, int R,
                                        const int* __restrict__ left, const int* __restrict__ right, const int* __restrict__ parent,
                                        int* __restrict__ visits, float4* __restrict__ bmin, float4* __restrict__ bmax) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= R) return;
    int rid = sorted_ref_idx[i];
    float4 mn = ref_lo[rid], mx = ref_hi[rid];
    int leaf = (R - 1) + i;
    float sa = halfArea(mn.x, mn.y, mn.z, mx.x, mx.y, mx.z);
    bmin[leaf] = make_float4(mn.x, mn.y, mn.z, sa);
    bmax[leaf] = make_float4(mx.x, mx.y, mx.z, sa);
    __threadfence();
    int cur = parent[leaf];
    while (cur >= 0) {
        if (atomicAdd(&visits[cur], 1) == 0) return;
        __threadfence();
        int lc = __ldcg(&left[cur]), rc = __ldcg(&right[cur]);
        float4 l0 = __ldcg(&bmin[lc]), l1 = __ldcg(&bmax[lc]);
        float4 r0 = __ldcg(&bmin[rc]), r1 = __ldcg(&bmax[rc]);
        float nx0 = fminf(l0.x, r0.x), ny0 = fminf(l0.y, r0.y), nz0 = fminf(l0.z, r0.z);
        float nx1 = fmaxf(l1.x, r1.x), ny1 = fmaxf(l1.y, r1.y), nz1 = fmaxf(l1.z, r1.z);
        float csa = halfArea(nx0, ny0, nz0, nx1, ny1, nz1);
        bmin[cur] = make_float4(nx0, ny0, nz0, csa);
        bmax[cur] = make_float4(nx1, ny1, nz1, csa + l1.w + r1.w);
        __threadfence();
        cur = __ldcg(&parent[cur]);
    }
}

__device__ inline int delta64(const uint64_t* __restrict__ M, int N, int i, int j) {
    if (j < 0 || j >= N) return -1;
    uint64_t a = M[i], b = M[j];
    if (a != b) return __clzll(a ^ b);
    return 64 + __clz(uint32_t(i) ^ uint32_t(j));
}

__global__ void kBuildKarras(const uint64_t* __restrict__ M, int N,
                             int* __restrict__ left, int* __restrict__ right, int* __restrict__ parent) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= N - 1) return;

    int d = (delta64(M, N, i, i + 1) - delta64(M, N, i, i - 1)) >= 0 ? 1 : -1;
    int dmin = delta64(M, N, i, i - d);
    int lmax = 2;
    while (delta64(M, N, i, i + lmax * d) > dmin) lmax <<= 1;

    int l = 0;
    for (int t = lmax >> 1; t >= 1; t >>= 1) {
        if (delta64(M, N, i, i + (l + t) * d) > dmin) l += t;
    }
    int j = i + l * d;
    int dnode = delta64(M, N, i, j);

    int s = 0;
    int step = l;
    do {
        step = (step + 1) >> 1;
        if (delta64(M, N, i, i + (s + step) * d) > dnode) s += step;
    } while (step > 1);
    int split = i + s * d + (d < 0 ? d : 0);

    int first = (i < j) ? i : j;
    int last = (i > j) ? i : j;
    int lc = (first == split) ? (N - 1 + split) : split;
    int rc = (last == split + 1) ? (N - 1 + split + 1) : (split + 1);

    left[i] = lc;
    right[i] = rc;
    parent[lc] = i;
    parent[rc] = i;
    if (i == 0) parent[0] = -1;
}

__global__ void kTreeletOptimize(int N, int* __restrict__ left, int* __restrict__ right, int* __restrict__ parent,
                                 int* __restrict__ visits, float4* __restrict__ bmin, float4* __restrict__ bmax) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= N) return;
    int cur = parent[(N - 1) + i];
    while (cur >= 0) {
        if (atomicAdd(&visits[cur], 1) == 0) return;
        __threadfence();

        int pool[6];
        int pool_cnt = 1;
        pool[0] = cur;

        int front[7];
        float4 fmin[7], fmax[7];
        int lc = __ldcg(&left[cur]);
        int rc = __ldcg(&right[cur]);
        front[0] = lc; fmin[0] = __ldcg(&bmin[lc]); fmax[0] = __ldcg(&bmax[lc]);
        front[1] = rc; fmin[1] = __ldcg(&bmin[rc]); fmax[1] = __ldcg(&bmax[rc]);
        int m = 2;

        while (m < 7) {
            int best_idx = -1;
            float best_sa = -1.0f;
            for (int k = 0; k < m; k++) {
                if (front[k] < N - 1 && fmin[k].w > best_sa) {
                    best_sa = fmin[k].w;
                    best_idx = k;
                }
            }
            if (best_idx < 0) break;
            int exp_node = front[best_idx];
            pool[pool_cnt++] = exp_node;
            int el = __ldcg(&left[exp_node]);
            int er = __ldcg(&right[exp_node]);
            front[best_idx] = el; fmin[best_idx] = __ldcg(&bmin[el]); fmax[best_idx] = __ldcg(&bmax[el]);
            front[m] = er;        fmin[m] = __ldcg(&bmin[er]);        fmax[m] = __ldcg(&bmax[er]);
            m++;
        }

        if (m == 2) {
            float nx0 = fminf(fmin[0].x, fmin[1].x), ny0 = fminf(fmin[0].y, fmin[1].y), nz0 = fminf(fmin[0].z, fmin[1].z);
            float nx1 = fmaxf(fmax[0].x, fmax[1].x), ny1 = fmaxf(fmax[0].y, fmax[1].y), nz1 = fmaxf(fmax[0].z, fmax[1].z);
            float csa = halfArea(nx0, ny0, nz0, nx1, ny1, nz1);
            bmin[cur] = make_float4(nx0, ny0, nz0, csa);
            bmax[cur] = make_float4(nx1, ny1, nz1, csa + fmax[0].w + fmax[1].w);
        } else {
            int active_cnt = m;
            for (int s = 0; s < m - 1; s++) {
                int bi = 0, bj = 1;
                float best_area = 1e30f;
                for (int a = 0; a < active_cnt; a++) {
                    for (int b = a + 1; b < active_cnt; b++) {
                        float ux0 = fminf(fmin[a].x, fmin[b].x), uy0 = fminf(fmin[a].y, fmin[b].y), uz0 = fminf(fmin[a].z, fmin[b].z);
                        float ux1 = fmaxf(fmax[a].x, fmax[b].x), uy1 = fmaxf(fmax[a].y, fmax[b].y), uz1 = fmaxf(fmax[a].z, fmax[b].z);
                        float ua = halfArea(ux0, uy0, uz0, ux1, uy1, uz1);
                        if (ua < best_area) { best_area = ua; bi = a; bj = b; }
                    }
                }
                int node_id = pool[m - 2 - s];
                int ca = front[bi], cb = front[bj];
                float nx0 = fminf(fmin[bi].x, fmin[bj].x), ny0 = fminf(fmin[bi].y, fmin[bj].y), nz0 = fminf(fmin[bi].z, fmin[bj].z);
                float nx1 = fmaxf(fmax[bi].x, fmax[bj].x), ny1 = fmaxf(fmax[bi].y, fmax[bj].y), nz1 = fmaxf(fmax[bi].z, fmax[bj].z);
                float sah_node = best_area + fmax[bi].w + fmax[bj].w;

                left[node_id] = ca;
                right[node_id] = cb;
                parent[ca] = node_id;
                parent[cb] = node_id;
                bmin[node_id] = make_float4(nx0, ny0, nz0, best_area);
                bmax[node_id] = make_float4(nx1, ny1, nz1, sah_node);

                front[bi] = node_id;
                fmin[bi] = make_float4(nx0, ny0, nz0, best_area);
                fmax[bi] = make_float4(nx1, ny1, nz1, sah_node);
                active_cnt--;
                if (bj != active_cnt) {
                    front[bj] = front[active_cnt];
                    fmin[bj] = fmin[active_cnt];
                    fmax[bj] = fmax[active_cnt];
                }
            }
        }
        __threadfence();
        cur = __ldcg(&parent[cur]);
    }
}

__global__ void kBuildBVH4DP(int N, const int* __restrict__ left, const int* __restrict__ right,
                             const int* __restrict__ parent, int* __restrict__ visits,
                             const float4* __restrict__ bmin, int* __restrict__ tri_cnt,
                             float4* __restrict__ dp_cost, uchar4* __restrict__ dp_choice) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= N) return;
    int leaf = (N - 1) + i;
    tri_cnt[leaf] = 1;
    float leaf_c = C_TRI * bmin[leaf].w;
    dp_cost[leaf] = make_float4(leaf_c, leaf_c, leaf_c, 0.0f);
    dp_choice[leaf] = make_uchar4(0, 0, 0, 0);
    __threadfence();

    int cur = parent[leaf];
    while (cur >= 0) {
        if (atomicAdd(&visits[cur], 1) == 0) return;
        __threadfence();

        int lc = __ldcg(&left[cur]);
        int rc = __ldcg(&right[cur]);
        int cnt = __ldcg(&tri_cnt[lc]) + __ldcg(&tri_cnt[rc]);
        float4 cL = __ldcg(&dp_cost[lc]);
        float4 cR = __ldcg(&dp_cost[rc]);
        float sa_u = bmin[cur].w;

        float cost_leaf = (cnt <= MAX_LEAF_TRIS) ? (C_TRI * sa_u * float(cnt)) : 1e30f;
        float s13 = cL.x + cR.z;
        float s22 = cL.y + cR.y;
        float s31 = cL.z + cR.x;
        float best_int = s13;
        uint8_t ch1 = 1;
        if (s22 < best_int) { best_int = s22; ch1 = 2; }
        if (s31 < best_int) { best_int = s31; ch1 = 3; }
        best_int += C_NODE4 * sa_u;

        float C1 = best_int;
        if (cnt <= MAX_LEAF_TRIS && cost_leaf <= best_int) {
            C1 = cost_leaf;
            ch1 = 0;
        }

        float C2 = C1;
        uint8_t ch2 = 0;
        float s11 = cL.x + cR.x;
        if (s11 < C2) { C2 = s11; ch2 = 1; }

        float C3 = C2;
        uint8_t ch3 = 0;
        float s12 = cL.x + cR.y;
        float s21 = cL.y + cR.x;
        if (s12 < C3) { C3 = s12; ch3 = 1; }
        if (s21 < C3) { C3 = s21; ch3 = 2; }

        tri_cnt[cur] = cnt;
        dp_cost[cur] = make_float4(C1, C2, C3, 0.0f);
        dp_choice[cur] = make_uchar4(ch1, ch2, ch3, 0);
        __threadfence();
        cur = __ldcg(&parent[cur]);
    }
}

__device__ inline int collectLeafTris(int N, int root_bvh2, const int* __restrict__ left, const int* __restrict__ right,
                                      const int* __restrict__ tri_idx, const int* __restrict__ ref_tri, const Triangle* __restrict__ tris_in,
                                      int tri_base, TriGeom* __restrict__ geom, TriMat* __restrict__ mat) {
    int st[16];
    int sp = 0;
    st[sp++] = root_bvh2;
    int cnt = 0;
    while (sp > 0) {
        int x = st[--sp];
        if (x >= N - 1) {
            const Triangle& t = tris_in[ref_tri[tri_idx[x - (N - 1)]]];
            int dst = tri_base + cnt;
            geom[dst] = makeTriGeom(t);
            mat[dst] = TriMat{t.color[0], t.color[1], t.color[2], t.mirror};
            cnt++;
        } else {
            st[sp++] = right[x];
            st[sp++] = left[x];
        }
    }
    return cnt;
}

__device__ inline void packOneBVH4Node(int N, int qid, const QueueItem* __restrict__ q_in,
                                       const int* __restrict__ left, const int* __restrict__ right,
                                       const float4* __restrict__ bmin, const float4* __restrict__ bmax,
                                       const int* __restrict__ tri_cnt, const uchar4* __restrict__ dp_choice,
                                       const int* __restrict__ tri_idx, const int* __restrict__ ref_tri, const Triangle* __restrict__ tris_in,
                                       BVH4Node* __restrict__ nodes, TriGeom* __restrict__ geom, TriMat* __restrict__ mat,
                                       QueueItem* __restrict__ q_out, int* __restrict__ counters) {
    QueueItem item = q_in[qid];
    int u = item.bvh2_node;
    int dst = item.bvh4_idx;

    int b_node[4], b_slots[4];
    int bsp = 0;
    uint8_t ch1 = dp_choice[u].x;
    int k_left = (ch1 == 1) ? 1 : (ch1 == 2) ? 2 : 3;
    b_node[bsp] = right[u]; b_slots[bsp] = 4 - k_left; bsp++;
    b_node[bsp] = left[u];  b_slots[bsp] = k_left;     bsp++;

    int children[4];
    int m = 0;
    while (bsp > 0) {
        int v = b_node[--bsp];
        int s = b_slots[bsp];
        uchar4 ch_c = dp_choice[v];
        if (s == 1 || ch_c.x == 0) {
            children[m++] = v;
        } else if (s == 2) {
            if (ch_c.y == 0) {
                children[m++] = v;
            } else {
                b_node[bsp] = right[v]; b_slots[bsp] = 1; bsp++;
                b_node[bsp] = left[v];  b_slots[bsp] = 1; bsp++;
            }
        } else {
            if (ch_c.z == 0) {
                b_node[bsp] = v; b_slots[bsp] = 2; bsp++;
            } else if (ch_c.z == 1) {
                b_node[bsp] = right[v]; b_slots[bsp] = 2; bsp++;
                b_node[bsp] = left[v];  b_slots[bsp] = 1; bsp++;
            } else {
                b_node[bsp] = right[v]; b_slots[bsp] = 1; bsp++;
                b_node[bsp] = left[v];  b_slots[bsp] = 2; bsp++;
            }
        }
    }

    int num_int = 0;
    int num_tris = 0;
    bool is_leaf[4];
    for (int j = 0; j < m; j++) {
        is_leaf[j] = (dp_choice[children[j]].x == 0);
        if (is_leaf[j]) num_tris += tri_cnt[children[j]];
        else num_int++;
    }

    int int_base = (num_int > 0) ? atomicAdd(&counters[1], num_int) : 0;
    int tri_base = (num_tris > 0) ? atomicAdd(&counters[2], num_tris) : 0;

    float lox[4], hix[4], loy[4], hiy[4], loz[4], hiz[4];
    uint32_t cref[4];

    for (int j = 0; j < 4; j++) {
        if (j < m) {
            int chn = children[j];
            float4 mn = bmin[chn], mx = bmax[chn];
            lox[j] = mn.x - AABB_PAD; hix[j] = mx.x + AABB_PAD;
            loy[j] = mn.y - AABB_PAD; hiy[j] = mx.y + AABB_PAD;
            loz[j] = mn.z - AABB_PAD; hiz[j] = mx.z + AABB_PAD;
            if (is_leaf[j]) {
                int cnt = collectLeafTris(N, chn, left, right, tri_idx, ref_tri, tris_in, tri_base, geom, mat);
                cref[j] = 0x80000000u | (uint32_t(cnt - 1) << 24) | uint32_t(tri_base);
                tri_base += cnt;
            } else {
                int next_idx = int_base++;
                cref[j] = uint32_t(next_idx);
                int qslot = atomicAdd(&counters[0], 1);
                q_out[qslot] = QueueItem{chn, next_idx};
            }
        } else {
            lox[j] = loy[j] = loz[j] = 1e37f;
            hix[j] = hiy[j] = hiz[j] = 1e37f;
            cref[j] = 0x7fffffffu;
        }
    }

    BVH4Node out;
    out.lox = make_float4(lox[0], lox[1], lox[2], lox[3]);
    out.hix = make_float4(hix[0], hix[1], hix[2], hix[3]);
    out.loy = make_float4(loy[0], loy[1], loy[2], loy[3]);
    out.hiy = make_float4(hiy[0], hiy[1], hiy[2], hiy[3]);
    out.loz = make_float4(loz[0], loz[1], loz[2], loz[3]);
    out.hiz = make_float4(hiz[0], hiz[1], hiz[2], hiz[3]);
    out.child = make_uint4(cref[0], cref[1], cref[2], cref[3]);
    out.pad = make_uint4(0, 0, 0, 0);
    nodes[dst] = out;
}

__global__ void kPackBVH4Top6(int N, const int* __restrict__ left, const int* __restrict__ right,
                               const float4* __restrict__ bmin, const float4* __restrict__ bmax,
                               const int* __restrict__ tri_cnt, const uchar4* __restrict__ dp_choice,
                               const int* __restrict__ tri_idx, const int* __restrict__ ref_tri, const Triangle* __restrict__ tris_in,
                               BVH4Node* __restrict__ nodes, TriGeom* __restrict__ geom, TriMat* __restrict__ mat,
                               QueueItem* __restrict__ q_a, QueueItem* __restrict__ q_b, int* __restrict__ counters, uint32_t* __restrict__ root_ref) {
    if (threadIdx.x == 0) {
        if (dp_choice[0].x == 0) {
            int cnt = collectLeafTris(N, 0, left, right, tri_idx, ref_tri, tris_in, 0, geom, mat);
            *root_ref = 0x80000000u | (uint32_t(cnt - 1) << 24) | 0u;
            counters[0] = 0; counters[1] = 0; counters[2] = cnt;
        } else {
            *root_ref = 0u;
            q_a[0] = QueueItem{0, 0};
            counters[0] = 1; counters[1] = 1; counters[2] = 0;
        }
        counters[13] = 0;
    }
    __syncthreads();
    QueueItem* q_in = q_a;
    QueueItem* q_out = q_b;
    for (int lvl = 0; lvl < 6; lvl++) {
        int qc = counters[0];
        if (qc == 0) break;
        __syncthreads();
        if (threadIdx.x == 0) counters[0] = 0;
        __syncthreads();
        for (int qid = threadIdx.x; qid < qc; qid += blockDim.x) {
            packOneBVH4Node(N, qid, q_in, left, right, bmin, bmax, tri_cnt, dp_choice, tri_idx, ref_tri, tris_in, nodes, geom, mat, q_out, counters);
        }
        __syncthreads();
        QueueItem* tmp = q_in; q_in = q_out; q_out = tmp;
        if (threadIdx.x == 0) counters[13] = lvl + 1;
        __syncthreads();
    }
}

__global__ void kPackBVH4Level(int N, int q_cnt, const QueueItem* __restrict__ q_in,
                               const int* __restrict__ left, const int* __restrict__ right,
                               const float4* __restrict__ bmin, const float4* __restrict__ bmax,
                               const int* __restrict__ tri_cnt, const uchar4* __restrict__ dp_choice,
                               const int* __restrict__ tri_idx, const int* __restrict__ ref_tri, const Triangle* __restrict__ tris_in,
                               BVH4Node* __restrict__ nodes, TriGeom* __restrict__ geom, TriMat* __restrict__ mat,
                               QueueItem* __restrict__ q_out, int* __restrict__ counters) {
    int qid = blockIdx.x * blockDim.x + threadIdx.x;
    if (qid >= q_cnt) return;

    QueueItem item = q_in[qid];
    int u = item.bvh2_node;
    int dst = item.bvh4_idx;

    int b_node[4], b_slots[4];
    int bsp = 0;
    uint8_t ch1 = dp_choice[u].x;
    int k_left = (ch1 == 1) ? 1 : (ch1 == 2) ? 2 : 3;
    b_node[bsp] = right[u]; b_slots[bsp] = 4 - k_left; bsp++;
    b_node[bsp] = left[u];  b_slots[bsp] = k_left;     bsp++;

    int children[4];
    int m = 0;
    while (bsp > 0) {
        int v = b_node[--bsp];
        int s = b_slots[bsp];
        uchar4 c = dp_choice[v];
        if (s == 1 || c.x == 0) {
            children[m++] = v;
        } else if (s == 2) {
            if (c.y == 0) {
                children[m++] = v;
            } else {
                b_node[bsp] = right[v]; b_slots[bsp] = 1; bsp++;
                b_node[bsp] = left[v];  b_slots[bsp] = 1; bsp++;
            }
        } else {
            if (c.z == 0) {
                b_node[bsp] = v; b_slots[bsp] = 2; bsp++;
            } else if (c.z == 1) {
                b_node[bsp] = right[v]; b_slots[bsp] = 2; bsp++;
                b_node[bsp] = left[v];  b_slots[bsp] = 1; bsp++;
            } else {
                b_node[bsp] = right[v]; b_slots[bsp] = 1; bsp++;
                b_node[bsp] = left[v];  b_slots[bsp] = 2; bsp++;
            }
        }
    }

    int num_int = 0;
    int num_tris = 0;
    bool is_leaf[4];
    for (int j = 0; j < m; j++) {
        is_leaf[j] = (dp_choice[children[j]].x == 0);
        if (is_leaf[j]) num_tris += tri_cnt[children[j]];
        else num_int++;
    }

    int int_base = (num_int > 0) ? atomicAdd(&counters[1], num_int) : 0;
    int tri_base = (num_tris > 0) ? atomicAdd(&counters[2], num_tris) : 0;

    float lox[4], hix[4], loy[4], hiy[4], loz[4], hiz[4];
    uint32_t cref[4];

    for (int j = 0; j < 4; j++) {
        if (j < m) {
            int c = children[j];
            float4 mn = bmin[c], mx = bmax[c];
            lox[j] = mn.x - AABB_PAD; hix[j] = mx.x + AABB_PAD;
            loy[j] = mn.y - AABB_PAD; hiy[j] = mx.y + AABB_PAD;
            loz[j] = mn.z - AABB_PAD; hiz[j] = mx.z + AABB_PAD;
            if (is_leaf[j]) {
                int cnt = collectLeafTris(N, c, left, right, tri_idx, ref_tri, tris_in, tri_base, geom, mat);
                cref[j] = 0x80000000u | (uint32_t(cnt - 1) << 24) | uint32_t(tri_base);
                tri_base += cnt;
            } else {
                int next_idx = int_base++;
                cref[j] = uint32_t(next_idx);
                int qslot = atomicAdd(&counters[0], 1);
                q_out[qslot] = QueueItem{c, next_idx};
            }
        } else {
            lox[j] = loy[j] = loz[j] = 1e37f;
            hix[j] = hiy[j] = hiz[j] = 1e37f;
            cref[j] = 0x7fffffffu;
        }
    }

    BVH4Node out;
    out.lox = make_float4(lox[0], lox[1], lox[2], lox[3]);
    out.hix = make_float4(hix[0], hix[1], hix[2], hix[3]);
    out.loy = make_float4(loy[0], loy[1], loy[2], loy[3]);
    out.hiy = make_float4(hiy[0], hiy[1], hiy[2], hiy[3]);
    out.loz = make_float4(loz[0], loz[1], loz[2], loz[3]);
    out.hiz = make_float4(hiz[0], hiz[1], hiz[2], hiz[3]);
    out.child = make_uint4(cref[0], cref[1], cref[2], cref[3]);
    out.pad = make_uint4(0, 0, 0, 0);
    nodes[dst] = out;
}

__global__ void kSingleTriInit(const Triangle* __restrict__ tris, TriGeom* __restrict__ geom, TriMat* __restrict__ mat,
                               uint32_t* __restrict__ root_ref) {
    const Triangle& t = tris[0];
    geom[0] = makeTriGeom(t);
    mat[0] = TriMat{t.color[0], t.color[1], t.color[2], t.mirror};
    *root_ref = 0x80000000u;
}

// ---- Traversal & Shading ----


__device__ inline uint32_t fastDivU32(uint32_t n, uint32_t m, uint32_t sh) {
    if (m == 0u) return n >> sh;
    uint32_t t = __umulhi(n, m);
    return (t + ((n - t) >> 1)) >> sh;
}

__device__ inline float fastRcp(float x) {
    float r;
    asm("rcp.approx.ftz.f32 %0, %1;" : "=f"(r) : "f"(x));
    return r;
}
__device__ inline float3 precomputeInvDir(float3 d) {
    float ix = fastRcp(fabsf(d.x) > 1e-18f ? d.x : 1e-18f);
    float iy = fastRcp(fabsf(d.y) > 1e-18f ? d.y : 1e-18f);
    float iz = fastRcp(fabsf(d.z) > 1e-18f ? d.z : 1e-18f);
    return make_float3(ix, iy, iz);
}


__global__ void kBuildEyeAndShadowTris(int tri_cnt, const TriGeom* __restrict__ geom, float3 eye, float3 unit_light,
                                       EyeTri* __restrict__ eye_tris, ShadowTri* __restrict__ sh_tris) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= tri_cnt) return;
    TriGeom tg = geom[i];
    double e1x = tg.e1x, e1y = tg.e1y, e1z = tg.e1z;
    double e2x = tg.e2x, e2y = tg.e2y, e2z = tg.e2z;

    double sx = double(eye.x) - double(tg.v0x);
    double sy = double(eye.y) - double(tg.v0y);
    double sz = double(eye.z) - double(tg.v0z);
    double nx = e2y * e1z - e2z * e1y;
    double ny = e2z * e1x - e2x * e1z;
    double nz = e2x * e1y - e2y * e1x;
    double rx = e2y * sz - e2z * sy;
    double ry = e2z * sx - e2x * sz;
    double rz = e2x * sy - e2y * sx;
    double qx = sy * e1z - sz * e1y;
    double qy = sz * e1x - sx * e1z;
    double qz = sx * e1y - sy * e1x;
    double traw = e2x * qx + e2y * qy + e2z * qz;
    EyeTri et;
    et.nx = float(nx); et.ny = float(ny); et.nz = float(nz); et.t_raw = float(traw);
    et.rx = float(rx); et.ry = float(ry); et.rz = float(rz); et.pad0 = 0.0f;
    et.qx = float(qx); et.qy = float(qy); et.qz = float(qz); et.pad1 = 0.0f;
    eye_tris[i] = et;

    // ShadowTri (affine barycentrics along unit_light, computed in FP64)
    double lx = unit_light.x, ly = unit_light.y, lz = unit_light.z;
    double px = ly * e2z - lz * e2y;
    double py = lz * e2x - lx * e2z;
    double pz = lx * e2y - ly * e2x;
    double det = e1x * px + e1y * py + e1z * pz;
    ShadowTri st;
    if (fabs(det) < 1e-10) {
        st.pux = st.puy = st.puz = 0.0f; st.off_u = -1.0f;
        st.pvx = st.pvy = st.pvz = 0.0f; st.off_v = -1.0f;
        st.ptx = st.pty = st.ptz = 0.0f; st.off_t = -1.0f;
    } else {
        double inv = 1.0 / det;
        double v0x = tg.v0x, v0y = tg.v0y, v0z = tg.v0z;
        double pux = px * inv, puy = py * inv, puz = pz * inv;
        double pvx = (e1y * lz - e1z * ly) * inv;
        double pvy = (e1z * lx - e1x * lz) * inv;
        double pvz = (e1x * ly - e1y * lx) * inv;
        double ptx = (-nx) * inv, pty = (-ny) * inv, ptz = (-nz) * inv;
        st.pux = float(pux); st.puy = float(puy); st.puz = float(puz);
        st.off_u = float(-(v0x * pux + v0y * puy + v0z * puz));
        st.pvx = float(pvx); st.pvy = float(pvy); st.pvz = float(pvz);
        st.off_v = float(-(v0x * pvx + v0y * pvy + v0z * pvz));
        st.ptx = float(ptx); st.pty = float(pty); st.ptz = float(ptz);
        st.off_t = float(-(v0x * ptx + v0y * pty + v0z * ptz));
    }
    sh_tris[i] = st;
}

__device__ inline bool intersectTri(const TriGeom& tg, float3 o, float3 d, float limit, float& dist) {
    float4 f0 = *reinterpret_cast<const float4*>(&tg.v0x);
    float4 f1 = *reinterpret_cast<const float4*>(&tg.e1y);
    float4 f2 = *reinterpret_cast<const float4*>(&tg.e2z);
    float3 v0 = make_float3(f0.x, f0.y, f0.z);
    float3 e1 = make_float3(f0.w, f1.x, f1.y);
    float3 e2 = make_float3(f1.z, f1.w, f2.x);

    float3 p = cross3(d, e2);
    float det = dot3(e1, p);
    float abs_det = fabsf(det);
    if (abs_det < 1e-10f) return false;

    uint32_t sb = __float_as_uint(det) & 0x80000000u;
    float3 s = sub3(o, v0);
    float u_pos = __uint_as_float(__float_as_uint(dot3(s, p)) ^ sb);
    if (u_pos < 0.0f || u_pos > abs_det) return false;

    float3 q = cross3(s, e1);
    float v_pos = __uint_as_float(__float_as_uint(dot3(d, q)) ^ sb);
    if (v_pos < 0.0f || u_pos + v_pos > abs_det) return false;

    float t_pos = __uint_as_float(__float_as_uint(dot3(e2, q)) ^ sb);
    if (t_pos <= 0.0002f * abs_det || t_pos >= limit * abs_det) return false;

    dist = __fdividef(t_pos, abs_det);
    return true;
}

__device__ inline bool intersectBlockerTri(const TriGeom& tg, float3 o, float3 d, float limit) {
    float4 f0 = *reinterpret_cast<const float4*>(&tg.v0x);
    float4 f1 = *reinterpret_cast<const float4*>(&tg.e1y);
    float4 f2 = *reinterpret_cast<const float4*>(&tg.e2z);
    float3 v0 = make_float3(f0.x, f0.y, f0.z);
    float3 e1 = make_float3(f0.w, f1.x, f1.y);
    float3 e2 = make_float3(f1.z, f1.w, f2.x);

    float3 p = cross3(d, e2);
    float det = dot3(e1, p);
    float abs_det = fabsf(det);
    if (abs_det < 1e-10f) return false;

    uint32_t sb = __float_as_uint(det) & 0x80000000u;
    float3 s = sub3(o, v0);
    float u_pos = __uint_as_float(__float_as_uint(dot3(s, p)) ^ sb);
    if (u_pos < 0.0f || u_pos > abs_det) return false;

    float3 q = cross3(s, e1);
    float v_pos = __uint_as_float(__float_as_uint(dot3(d, q)) ^ sb);
    if (v_pos < 0.0f || u_pos + v_pos > abs_det) return false;

    float t_pos = __uint_as_float(__float_as_uint(dot3(e2, q)) ^ sb);
    return (t_pos > 0.0002f * abs_det && t_pos < limit * abs_det);
}

__device__ inline float3 loadHitNormal(const TriGeom& tg, float3 rd) {
    float4 f2 = *reinterpret_cast<const float4*>(&tg.e2z);
    float3 n = make_float3(f2.y, f2.z, f2.w);
    if (dot3(n, rd) > 0.0f) n = make_float3(-n.x, -n.y, -n.z);
    return n;
}


__device__ inline bool intersectEyeTri(const EyeTri& et, float3 d, float limit, float& dist) {
    float4 f0 = *reinterpret_cast<const float4*>(&et.nx);
    float det = fmaf(d.x, f0.x, fmaf(d.y, f0.y, d.z * f0.z));
    float abs_det = fabsf(det);
    if (abs_det < 1e-10f) return false;
    uint32_t sb = __float_as_uint(det) & 0x80000000u;
    float t_pos = __uint_as_float(__float_as_uint(f0.w) ^ sb);
    if (t_pos <= 0.0002f * abs_det || t_pos >= limit * abs_det) return false;
    float4 f1 = *reinterpret_cast<const float4*>(&et.rx);
    float u_pos = __uint_as_float(__float_as_uint(fmaf(d.x, f1.x, fmaf(d.y, f1.y, d.z * f1.z))) ^ sb);
    if (u_pos < 0.0f || u_pos > abs_det) return false;
    float4 f2 = *reinterpret_cast<const float4*>(&et.qx);
    float v_pos = __uint_as_float(__float_as_uint(fmaf(d.x, f2.x, fmaf(d.y, f2.y, d.z * f2.z))) ^ sb);
    if (v_pos < 0.0f || u_pos + v_pos > abs_det) return false;
    dist = __fdividef(t_pos, abs_det);
    return true;
}

__device__ inline int intersectLeafEyeClosest(uint32_t ref, const EyeTri* __restrict__ etris,
                                              float3 d, float& t_best, int hit_id) {
    uint32_t cnt = ((ref >> 24) & 0x7fu) + 1u;
    uint32_t start = ref & 0x00ffffffu;
    for (uint32_t k = 0; k < cnt; k++) {
        float dist;
        if (intersectEyeTri(etris[start + k], d, t_best, dist)) {
            t_best = dist;
            hit_id = int(start + k);
        }
    }
    return hit_id;
}

__device__ inline bool intersectShadowTri(const ShadowTri& st, float3 o) {
    float4 f0 = *reinterpret_cast<const float4*>(&st.pux);
    float u = fmaf(o.x, f0.x, fmaf(o.y, f0.y, fmaf(o.z, f0.z, f0.w)));
    if (u < 0.0f || u > 1.0f) return false;
    float4 f1 = *reinterpret_cast<const float4*>(&st.pvx);
    float v = fmaf(o.x, f1.x, fmaf(o.y, f1.y, fmaf(o.z, f1.z, f1.w)));
    if (v < 0.0f || u + v > 1.0f) return false;
    float4 f2 = *reinterpret_cast<const float4*>(&st.ptx);
    float t = fmaf(o.x, f2.x, fmaf(o.y, f2.y, fmaf(o.z, f2.z, f2.w)));
    return (t > 0.0002f);
}

__device__ inline int intersectLeafShadowBlocker(uint32_t ref, const ShadowTri* __restrict__ stris, float3 o) {
    uint32_t cnt = ((ref >> 24) & 0x7fu) + 1u;
    uint32_t start = ref & 0x00ffffffu;
    for (uint32_t k = 0; k < cnt; k++) {
        if (intersectShadowTri(stris[start + k], o)) return int(start + k);
    }
    return -1;
}

__device__ inline int intersectLeafClosest(uint32_t ref, const TriGeom* __restrict__ geom,
                                           float3 o, float3 d, float& t_best, int hit_id) {
    uint32_t cnt = ((ref >> 24) & 0x7fu) + 1u;
    uint32_t start = ref & 0x00ffffffu;
    for (uint32_t k = 0; k < cnt; k++) {
        float dist;
        if (intersectTri(geom[start + k], o, d, t_best, dist)) {
            t_best = dist;
            hit_id = int(start + k);
        }
    }
    return hit_id;
}

__device__ inline int intersectLeafBlocker(uint32_t ref, const TriGeom* __restrict__ geom,
                                           float3 o, float3 d, float limit) {
    uint32_t cnt = ((ref >> 24) & 0x7fu) + 1u;
    uint32_t start = ref & 0x00ffffffu;
    for (uint32_t k = 0; k < cnt; k++) {
        if (intersectBlockerTri(geom[start + k], o, d, limit)) return int(start + k);
    }
    return -1;
}

__device__ inline void pushStack(uint32_t val, int& sp, uint32_t s_stack[SH_STACK][BLOCK_THREADS], uint32_t* g_spill) {
    if (sp < SH_STACK) {
        s_stack[sp][threadIdx.x] = val;
    } else {
        long long gtid = (long long)blockIdx.x * BLOCK_THREADS + threadIdx.x;
        g_spill[gtid * SPILL_STRIDE + (sp - SH_STACK)] = val;
    }
    sp++;
}

__device__ inline uint32_t popStack(int& sp, uint32_t s_stack[SH_STACK][BLOCK_THREADS], uint32_t* g_spill) {
    --sp;
    if (sp < SH_STACK) return s_stack[sp][threadIdx.x];
    long long gtid = (long long)blockIdx.x * BLOCK_THREADS + threadIdx.x;
    return g_spill[gtid * SPILL_STRIDE + (sp - SH_STACK)];
}

__device__ inline uint32_t packStackItem(uint32_t ref, float t) {
    uint32_t t9 = (__float_as_uint(t) << 1) & 0xff800000u;
    uint32_t r23 = ((ref >> 9) & 0x00400000u) | ((ref >> 4) & 0x00300000u) | (ref & 0x000fffffu);
    return t9 | r23;
}

__device__ inline uint32_t unpackStackRef(uint32_t item) {
    return ((item & 0x00400000u) << 9) | ((item & 0x00300000u) << 4) | (item & 0x000fffffu);
}

__device__ inline float unpackStackT(uint32_t item) {
    return __uint_as_float((item & 0xff800000u) >> 1);
}

__device__ inline bool popValidClosest(int& sp, float t_best, uint32_t& cur,
                                       uint32_t s_stack[SH_STACK][BLOCK_THREADS], uint32_t* g_spill) {
    while (sp > 0) {
        uint32_t packed = popStack(sp, s_stack, g_spill);
        if (unpackStackT(packed) <= t_best) {
            cur = unpackStackRef(packed);
            return true;
        }
    }
    return false;
}

__device__ inline void traceClosest4From(const BVH4Node* __restrict__ nodes, const TriGeom* __restrict__ geom,
                                         uint32_t start_ref, float3 o, float3 d, float& t_best, int& hit_id,
                                         uint32_t s_stack[SH_STACK][BLOCK_THREADS], uint32_t* g_spill) {
    float3 id = precomputeInvDir(d);
    float3 oid = make_float3(o.x * id.x, o.y * id.y, o.z * id.z);
    uint32_t sx = (id.x < 0.0f) ? 1u : 0u;
    uint32_t sy = (id.y < 0.0f) ? 1u : 0u;
    uint32_t sz = (id.z < 0.0f) ? 1u : 0u;
    int sp = 0;
    uint32_t cur = start_ref;

    while (true) {
        if (cur & 0x80000000u) {
            hit_id = intersectLeafClosest(cur, geom, o, d, t_best, hit_id);
            if (!popValidClosest(sp, t_best, cur, s_stack, g_spill)) break;
            continue;
        }

        const float4* ptr = reinterpret_cast<const float4*>(&nodes[cur]);
        float4 lo = sx ? ptr[1] : ptr[0], hi = sx ? ptr[0] : ptr[1];
        float t0 = fmaxf(0.0002f, fmaf(lo.x, id.x, -oid.x)), x0 = fminf(t_best, fmaf(hi.x, id.x, -oid.x));
        float t1 = fmaxf(0.0002f, fmaf(lo.y, id.x, -oid.x)), x1 = fminf(t_best, fmaf(hi.y, id.x, -oid.x));
        float t2 = fmaxf(0.0002f, fmaf(lo.z, id.x, -oid.x)), x2 = fminf(t_best, fmaf(hi.z, id.x, -oid.x));
        float t3 = fmaxf(0.0002f, fmaf(lo.w, id.x, -oid.x)), x3 = fminf(t_best, fmaf(hi.w, id.x, -oid.x));

        lo = sy ? ptr[3] : ptr[2]; hi = sy ? ptr[2] : ptr[3];
        t0 = fmaxf(t0, fmaf(lo.x, id.y, -oid.y)); x0 = fminf(x0, fmaf(hi.x, id.y, -oid.y));
        t1 = fmaxf(t1, fmaf(lo.y, id.y, -oid.y)); x1 = fminf(x1, fmaf(hi.y, id.y, -oid.y));
        t2 = fmaxf(t2, fmaf(lo.z, id.y, -oid.y)); x2 = fminf(x2, fmaf(hi.z, id.y, -oid.y));
        t3 = fmaxf(t3, fmaf(lo.w, id.y, -oid.y)); x3 = fminf(x3, fmaf(hi.w, id.y, -oid.y));

        lo = sz ? ptr[5] : ptr[4]; hi = sz ? ptr[4] : ptr[5];
        t0 = fmaxf(t0, fmaf(lo.x, id.z, -oid.z)); x0 = fminf(x0, fmaf(hi.x, id.z, -oid.z));
        t1 = fmaxf(t1, fmaf(lo.y, id.z, -oid.z)); x1 = fminf(x1, fmaf(hi.y, id.z, -oid.z));
        t2 = fmaxf(t2, fmaf(lo.z, id.z, -oid.z)); x2 = fminf(x2, fmaf(hi.z, id.z, -oid.z));
        t3 = fmaxf(t3, fmaf(lo.w, id.z, -oid.z)); x3 = fminf(x3, fmaf(hi.w, id.z, -oid.z));

        bool h0 = (t0 <= x0), h1 = (t1 <= x1), h2 = (t2 <= x2), h3 = (t3 <= x3);
        int mask = (h0 ? 1 : 0) | (h1 ? 2 : 0) | (h2 ? 4 : 0) | (h3 ? 8 : 0);
        if (mask == 0) {
            if (!popValidClosest(sp, t_best, cur, s_stack, g_spill)) break;
            continue;
        }

        uint4 ch = *reinterpret_cast<const uint4*>(&ptr[6]);
        uint32_t c0 = ch.x, c1 = ch.y, c2 = ch.z, c3 = ch.w;
        if ((mask & (mask - 1)) == 0) {
            cur = h0 ? c0 : (h1 ? c1 : (h2 ? c2 : c3));
            continue;
        }

        if (!h0) t0 = 1e30f;
        if (!h1) t1 = 1e30f;
        if (!h2) t2 = 1e30f;
        if (!h3) t3 = 1e30f;

        auto cmpSwap = [](float& ta, uint32_t& ca, float& tb, uint32_t& cb) {
            if (ta > tb) {
                float tt = ta; ta = tb; tb = tt;
                uint32_t tc = ca; ca = cb; cb = tc;
            }
        };
        cmpSwap(t0, c0, t2, c2);
        cmpSwap(t1, c1, t3, c3);
        cmpSwap(t0, c0, t1, c1);
        cmpSwap(t2, c2, t3, c3);
        cmpSwap(t1, c1, t2, c2);

        if (t3 <= t_best) pushStack(packStackItem(c3, t3), sp, s_stack, g_spill);
        if (t2 <= t_best) pushStack(packStackItem(c2, t2), sp, s_stack, g_spill);
        pushStack(packStackItem(c1, t1), sp, s_stack, g_spill);
        cur = c0;
    }
}

__device__ inline int traceClosest4(const BVH4Node* __restrict__ nodes, const TriGeom* __restrict__ geom,
                                    uint32_t root_ref, float3 o, float3 d, float& t_best,
                                    uint32_t s_stack[SH_STACK][BLOCK_THREADS], uint32_t* g_spill) {
    t_best = 1e9f;
    int hit_id = -1;
    traceClosest4From(nodes, geom, root_ref, o, d, t_best, hit_id, s_stack, g_spill);
    return hit_id;
}

__device__ inline void traceClosest4EyeFrom(const BVH4Node* __restrict__ nodes, const EyeTri* __restrict__ etris,
                                            uint32_t start_ref, float3 o, float3 d, float& t_best, int& hit_id,
                                            uint32_t s_stack[SH_STACK][BLOCK_THREADS], uint32_t* g_spill) {
    if (start_ref == 0x7fffffffu) return;
    float3 id = precomputeInvDir(d);
    float3 oid = make_float3(o.x * id.x, o.y * id.y, o.z * id.z);
    uint32_t sx = (id.x < 0.0f) ? 1u : 0u;
    uint32_t sy = (id.y < 0.0f) ? 1u : 0u;
    uint32_t sz = (id.z < 0.0f) ? 1u : 0u;
    int sp = 0;
    uint32_t cur = start_ref;

    while (true) {
        if (cur & 0x80000000u) {
            hit_id = intersectLeafEyeClosest(cur, etris, d, t_best, hit_id);
            if (!popValidClosest(sp, t_best, cur, s_stack, g_spill)) break;
            continue;
        }
        const float4* ptr = reinterpret_cast<const float4*>(&nodes[cur]);
        float4 lo = sx ? ptr[1] : ptr[0], hi = sx ? ptr[0] : ptr[1];
        float t0 = fmaxf(0.0002f, fmaf(lo.x, id.x, -oid.x)), x0 = fminf(t_best, fmaf(hi.x, id.x, -oid.x));
        float t1 = fmaxf(0.0002f, fmaf(lo.y, id.x, -oid.x)), x1 = fminf(t_best, fmaf(hi.y, id.x, -oid.x));
        float t2 = fmaxf(0.0002f, fmaf(lo.z, id.x, -oid.x)), x2 = fminf(t_best, fmaf(hi.z, id.x, -oid.x));
        float t3 = fmaxf(0.0002f, fmaf(lo.w, id.x, -oid.x)), x3 = fminf(t_best, fmaf(hi.w, id.x, -oid.x));

        lo = sy ? ptr[3] : ptr[2]; hi = sy ? ptr[2] : ptr[3];
        t0 = fmaxf(t0, fmaf(lo.x, id.y, -oid.y)); x0 = fminf(x0, fmaf(hi.x, id.y, -oid.y));
        t1 = fmaxf(t1, fmaf(lo.y, id.y, -oid.y)); x1 = fminf(x1, fmaf(hi.y, id.y, -oid.y));
        t2 = fmaxf(t2, fmaf(lo.z, id.y, -oid.y)); x2 = fminf(x2, fmaf(hi.z, id.y, -oid.y));
        t3 = fmaxf(t3, fmaf(lo.w, id.y, -oid.y)); x3 = fminf(x3, fmaf(hi.w, id.y, -oid.y));

        lo = sz ? ptr[5] : ptr[4]; hi = sz ? ptr[4] : ptr[5];
        t0 = fmaxf(t0, fmaf(lo.x, id.z, -oid.z)); x0 = fminf(x0, fmaf(hi.x, id.z, -oid.z));
        t1 = fmaxf(t1, fmaf(lo.y, id.z, -oid.z)); x1 = fminf(x1, fmaf(hi.y, id.z, -oid.z));
        t2 = fmaxf(t2, fmaf(lo.z, id.z, -oid.z)); x2 = fminf(x2, fmaf(hi.z, id.z, -oid.z));
        t3 = fmaxf(t3, fmaf(lo.w, id.z, -oid.z)); x3 = fminf(x3, fmaf(hi.w, id.z, -oid.z));

        bool h0 = (t0 <= x0), h1 = (t1 <= x1), h2 = (t2 <= x2), h3 = (t3 <= x3);
        int mask = (h0 ? 1 : 0) | (h1 ? 2 : 0) | (h2 ? 4 : 0) | (h3 ? 8 : 0);
        if (mask == 0) {
            if (!popValidClosest(sp, t_best, cur, s_stack, g_spill)) break;
            continue;
        }
        uint4 ch = *reinterpret_cast<const uint4*>(&ptr[6]);
        uint32_t c0 = ch.x, c1 = ch.y, c2 = ch.z, c3 = ch.w;
        if ((mask & (mask - 1)) == 0) {
            cur = h0 ? c0 : (h1 ? c1 : (h2 ? c2 : c3));
            continue;
        }
        if (!h0) t0 = 1e30f; if (!h1) t1 = 1e30f; if (!h2) t2 = 1e30f; if (!h3) t3 = 1e30f;
        auto cmpSwap = [](float& ta, uint32_t& ca, float& tb, uint32_t& cb) {
            if (ta > tb) { float tt = ta; ta = tb; tb = tt; uint32_t tc = ca; ca = cb; cb = tc; }
        };
        cmpSwap(t0, c0, t2, c2); cmpSwap(t1, c1, t3, c3);
        cmpSwap(t0, c0, t1, c1); cmpSwap(t2, c2, t3, c3);
        cmpSwap(t1, c1, t2, c2);
        if (t3 <= t_best) pushStack(packStackItem(c3, t3), sp, s_stack, g_spill);
        if (t2 <= t_best) pushStack(packStackItem(c2, t2), sp, s_stack, g_spill);
        pushStack(packStackItem(c1, t1), sp, s_stack, g_spill);
        cur = c0;
    }
}

__device__ inline int traceBlocked4ShSigned(const BVH4Node* __restrict__ nodes, const ShadowTri* __restrict__ stris,
                                            uint32_t root_ref, float3 o, float3 id, float3 oid, uint32_t oct,
                                            uint32_t s_stack[SH_STACK][BLOCK_THREADS], uint32_t* g_spill) {
    if (root_ref == 0x7fffffffu) return -1;
    if (root_ref & 0x80000000u) return intersectLeafShadowBlocker(root_ref, stris, o);

    int sp = 0;
    uint32_t cur = root_ref;
    const uint32_t sx = oct & 1u, sy = (oct >> 1) & 1u, sz = (oct >> 2) & 1u;

    while (true) {
        const float4* ptr = reinterpret_cast<const float4*>(&nodes[cur]);
        float4 lo = sx ? ptr[1] : ptr[0], hi = sx ? ptr[0] : ptr[1];
        float t0 = fmaxf(0.0002f, fmaf(lo.x, id.x, -oid.x)), x0 = fmaf(hi.x, id.x, -oid.x);
        float t1 = fmaxf(0.0002f, fmaf(lo.y, id.x, -oid.x)), x1 = fmaf(hi.y, id.x, -oid.x);
        float t2 = fmaxf(0.0002f, fmaf(lo.z, id.x, -oid.x)), x2 = fmaf(hi.z, id.x, -oid.x);
        float t3 = fmaxf(0.0002f, fmaf(lo.w, id.x, -oid.x)), x3 = fmaf(hi.w, id.x, -oid.x);

        lo = sy ? ptr[3] : ptr[2]; hi = sy ? ptr[2] : ptr[3];
        t0 = fmaxf(t0, fmaf(lo.x, id.y, -oid.y)); x0 = fminf(x0, fmaf(hi.x, id.y, -oid.y));
        t1 = fmaxf(t1, fmaf(lo.y, id.y, -oid.y)); x1 = fminf(x1, fmaf(hi.y, id.y, -oid.y));
        t2 = fmaxf(t2, fmaf(lo.z, id.y, -oid.y)); x2 = fminf(x2, fmaf(hi.z, id.y, -oid.y));
        t3 = fmaxf(t3, fmaf(lo.w, id.y, -oid.y)); x3 = fminf(x3, fmaf(hi.w, id.y, -oid.y));

        lo = sz ? ptr[5] : ptr[4]; hi = sz ? ptr[4] : ptr[5];
        t0 = fmaxf(t0, fmaf(lo.x, id.z, -oid.z)); x0 = fminf(x0, fmaf(hi.x, id.z, -oid.z));
        t1 = fmaxf(t1, fmaf(lo.y, id.z, -oid.z)); x1 = fminf(x1, fmaf(hi.y, id.z, -oid.z));
        t2 = fmaxf(t2, fmaf(lo.z, id.z, -oid.z)); x2 = fminf(x2, fmaf(hi.z, id.z, -oid.z));
        t3 = fmaxf(t3, fmaf(lo.w, id.z, -oid.z)); x3 = fminf(x3, fmaf(hi.w, id.z, -oid.z));

        uint4 ch = *reinterpret_cast<const uint4*>(&ptr[6]);
        bool h0 = (t0 <= x0);
        bool h1 = (t1 <= x1);
        bool h2 = (t2 <= x2);
        bool h3 = (t3 <= x3);

        uint32_t hit_mask = (h0 ? 1u : 0u) | (h1 ? 2u : 0u) | (h2 ? 4u : 0u) | (h3 ? 8u : 0u);
        uint32_t lbits = (ch.x >> 31) | ((ch.y >> 30) & 2u) | ((ch.z >> 29) & 4u) | ((ch.w >> 28) & 8u);
        uint32_t leaf_mask = hit_mask & lbits;
        while (leaf_mask) {
            int slot = __ffs(leaf_mask) - 1;
            leaf_mask &= leaf_mask - 1u;
            uint32_t lref = (slot == 0) ? ch.x : ((slot == 1) ? ch.y : ((slot == 2) ? ch.z : ch.w));
            int b = intersectLeafShadowBlocker(lref, stris, o);
            if (b >= 0) return b;
        }
        int mask = int(hit_mask & ~lbits);
        h0 = (mask & 1) != 0; h1 = (mask & 2) != 0; h2 = (mask & 4) != 0; h3 = (mask & 8) != 0;
        if (mask != 0) {
            uint32_t c0 = ch.x, c1 = ch.y, c2 = ch.z, c3 = ch.w;
            if ((mask & (mask - 1)) == 0) {
                cur = h0 ? c0 : (h1 ? c1 : (h2 ? c2 : c3));
                continue;
            }
            if (!h0) t0 = 1e30f; if (!h1) t1 = 1e30f; if (!h2) t2 = 1e30f; if (!h3) t3 = 1e30f;
            auto cmpSwap = [](float& ta, uint32_t& ca, float& tb, uint32_t& cb) {
                if (ta > tb) { float tt = ta; ta = tb; tb = tt; uint32_t tc = ca; ca = cb; cb = tc; }
            };
            cmpSwap(t0, c0, t1, c1);
            cmpSwap(t2, c2, t3, c3);
            cmpSwap(t0, c0, t2, c2);
            if (t3 < 1e29f) pushStack(c3, sp, s_stack, g_spill);
            if (t2 < 1e29f) pushStack(c2, sp, s_stack, g_spill);
            if (t1 < 1e29f) pushStack(c1, sp, s_stack, g_spill);
            cur = c0;
            continue;
        }
        if (sp == 0) break;
        cur = popStack(sp, s_stack, g_spill);
    }
    return -1;
}

__device__ inline int traceBlocked4Gen(const BVH4Node* __restrict__ nodes, const TriGeom* __restrict__ geom,
                                       uint32_t root_ref, float3 o, float3 d, float3 id, float3 oid,
                                       float limit, uint32_t s_stack[SH_STACK][BLOCK_THREADS], uint32_t* g_spill) {
    if (root_ref == 0x7fffffffu) return -1;
    if (root_ref & 0x80000000u) {
        return intersectLeafBlocker(root_ref, geom, o, d, limit);
    }

    int sp = 0;
    uint32_t cur = root_ref;

    while (true) {
        const float4* ptr = reinterpret_cast<const float4*>(&nodes[cur]);
        float4 lo = ptr[0], hi = ptr[1];
        float a0 = fmaf(lo.x, id.x, -oid.x), b0 = fmaf(hi.x, id.x, -oid.x);
        float a1 = fmaf(lo.y, id.x, -oid.x), b1 = fmaf(hi.y, id.x, -oid.x);
        float a2 = fmaf(lo.z, id.x, -oid.x), b2 = fmaf(hi.z, id.x, -oid.x);
        float a3 = fmaf(lo.w, id.x, -oid.x), b3 = fmaf(hi.w, id.x, -oid.x);
        float t0 = fmaxf(0.0002f, fminf(a0, b0)), x0 = fminf(limit, fmaxf(a0, b0));
        float t1 = fmaxf(0.0002f, fminf(a1, b1)), x1 = fminf(limit, fmaxf(a1, b1));
        float t2 = fmaxf(0.0002f, fminf(a2, b2)), x2 = fminf(limit, fmaxf(a2, b2));
        float t3 = fmaxf(0.0002f, fminf(a3, b3)), x3 = fminf(limit, fmaxf(a3, b3));

        lo = ptr[2]; hi = ptr[3];
        a0 = fmaf(lo.x, id.y, -oid.y); b0 = fmaf(hi.x, id.y, -oid.y);
        a1 = fmaf(lo.y, id.y, -oid.y); b1 = fmaf(hi.y, id.y, -oid.y);
        a2 = fmaf(lo.z, id.y, -oid.y); b2 = fmaf(hi.z, id.y, -oid.y);
        a3 = fmaf(lo.w, id.y, -oid.y); b3 = fmaf(hi.w, id.y, -oid.y);
        t0 = fmaxf(t0, fminf(a0, b0)); x0 = fminf(x0, fmaxf(a0, b0));
        t1 = fmaxf(t1, fminf(a1, b1)); x1 = fminf(x1, fmaxf(a1, b1));
        t2 = fmaxf(t2, fminf(a2, b2)); x2 = fminf(x2, fmaxf(a2, b2));
        t3 = fmaxf(t3, fminf(a3, b3)); x3 = fminf(x3, fmaxf(a3, b3));

        lo = ptr[4]; hi = ptr[5];
        a0 = fmaf(lo.x, id.z, -oid.z); b0 = fmaf(hi.x, id.z, -oid.z);
        a1 = fmaf(lo.y, id.z, -oid.z); b1 = fmaf(hi.y, id.z, -oid.z);
        a2 = fmaf(lo.z, id.z, -oid.z); b2 = fmaf(hi.z, id.z, -oid.z);
        a3 = fmaf(lo.w, id.z, -oid.z); b3 = fmaf(hi.w, id.z, -oid.z);
        t0 = fmaxf(t0, fminf(a0, b0)); x0 = fminf(x0, fmaxf(a0, b0));
        t1 = fmaxf(t1, fminf(a1, b1)); x1 = fminf(x1, fmaxf(a1, b1));
        t2 = fmaxf(t2, fminf(a2, b2)); x2 = fminf(x2, fmaxf(a2, b2));
        t3 = fmaxf(t3, fminf(a3, b3)); x3 = fminf(x3, fmaxf(a3, b3));

        uint4 ch = *reinterpret_cast<const uint4*>(&ptr[6]);
        bool h0 = (t0 <= x0);
        bool h1 = (t1 <= x1);
        bool h2 = (t2 <= x2);
        bool h3 = (t3 <= x3);

        uint32_t hit_mask = (h0 ? 1u : 0u) | (h1 ? 2u : 0u) | (h2 ? 4u : 0u) | (h3 ? 8u : 0u);
        uint32_t lbits = (ch.x >> 31) | ((ch.y >> 30) & 2u) | ((ch.z >> 29) & 4u) | ((ch.w >> 28) & 8u);
        uint32_t leaf_mask = hit_mask & lbits;
        while (leaf_mask) {
            int slot = __ffs(leaf_mask) - 1;
            leaf_mask &= leaf_mask - 1u;
            uint32_t lref = (slot == 0) ? ch.x : ((slot == 1) ? ch.y : ((slot == 2) ? ch.z : ch.w));
            int b = intersectLeafBlocker(lref, geom, o, d, limit);
            if (b >= 0) return b;
        }
        int mask = int(hit_mask & ~lbits);
        h0 = (mask & 1) != 0; h1 = (mask & 2) != 0; h2 = (mask & 4) != 0; h3 = (mask & 8) != 0;
        if (mask != 0) {
            uint32_t c0 = ch.x, c1 = ch.y, c2 = ch.z, c3 = ch.w;
            if ((mask & (mask - 1)) == 0) {
                cur = h0 ? c0 : (h1 ? c1 : (h2 ? c2 : c3));
                continue;
            }
            if (!h0) t0 = 1e30f;
            if (!h1) t1 = 1e30f;
            if (!h2) t2 = 1e30f;
            if (!h3) t3 = 1e30f;
            auto cmpSwap = [](float& ta, uint32_t& ca, float& tb, uint32_t& cb) {
                if (ta > tb) { float tt = ta; ta = tb; tb = tt; uint32_t tc = ca; ca = cb; cb = tc; }
            };
            cmpSwap(t0, c0, t2, c2);
            cmpSwap(t1, c1, t3, c3);
            cmpSwap(t0, c0, t1, c1);
            cmpSwap(t2, c2, t3, c3);
            cmpSwap(t1, c1, t2, c2);
            if (t3 < 1e29f) pushStack(c3, sp, s_stack, g_spill);
            if (t2 < 1e29f) pushStack(c2, sp, s_stack, g_spill);
            pushStack(c1, sp, s_stack, g_spill);
            cur = c0;
            continue;
        }
        if (sp == 0) break;
        cur = popStack(sp, s_stack, g_spill);
    }
    return -1;
}

struct RenderParams {
    int width, height, spp, ao, max_depth;
    uint32_t seed;
    float ao_radius;
    float inv_width, inv_height, inv_spp;
    float3 eye, u, v, w, unit_light, light_inv_d;
    uint32_t light_neg;
    int tiles4_x, tiles4_y, total_tiles4;
    bool use_tile_cache;
};

__global__ void __launch_bounds__(BLOCK_THREADS, 10)
kPrimaryHints(RenderParams rp, const BVH4Node* __restrict__ nodes, const TriGeom* __restrict__ geom,
              const EyeTri* __restrict__ etris, const ShadowTri* __restrict__ stris,
              const TriMat* __restrict__ mat, const uint32_t* __restrict__ root_ref_ptr, const uint32_t* __restrict__ sh_cell_entry,
              uint32_t* __restrict__ g_spill, int* __restrict__ hint_tri, int* __restrict__ shadow_hint) {
    __shared__ uint32_t s_stack[SH_STACK][BLOCK_THREADS];
    uint32_t root_ref = *root_ref_ptr;
    int total_t4 = rp.total_tiles4;
    int tid = blockIdx.x * blockDim.x + threadIdx.x;
    int stride = gridDim.x * blockDim.x;
    for (int t4 = tid; t4 < total_t4; t4 += stride) {
        int ty = t4 / rp.tiles4_x;
        int tx = t4 - ty * rp.tiles4_x;
        float cx = fminf(float(rp.width) - 0.5f, float(tx << 1) + 1.0f);
        float cy = fminf(float(rp.height) - 0.5f, float(ty << 1) + 1.0f);
        float cam_x = cx * rp.inv_width * 2.0f - 1.0f;
        float cam_y = 1.0f - cy * rp.inv_height * 2.0f;
        float3 rd = unit3(add3(rp.w, add3(mul3(rp.u, cam_x), mul3(rp.v, cam_y))));
        float hit_t = 1e9f;
        int hit_id = -1;
        traceClosest4EyeFrom(nodes, etris, root_ref, rp.eye, rd, hit_t, hit_id, s_stack, g_spill);
        hint_tri[t4] = hit_id;

        int sh = -1;
        if (hit_id >= 0) {
            TriMat m = mat[hit_id];
            if (m.mirror < 1.0f) {
                float3 n = loadHitNormal(geom[hit_id], rd);
                if (dot3(n, rp.unit_light) > 0.0f) {
                    float3 p = add3(add3(rp.eye, mul3(rd, hit_t)), mul3(n, 0.001f));
                    float up = dot3(p, c_grid.sh_lu), vp = dot3(p, c_grid.sh_lv), wp = dot3(p, c_grid.sh_lw);
                    int cu = max(0, min(SH_GX - 1, int(floorf(fmaf(up, c_grid.sh_inv.x, c_grid.sh_bias.x)))));
                    int cv = max(0, min(SH_GY - 1, int(floorf(fmaf(vp, c_grid.sh_inv.y, c_grid.sh_bias.y)))));
                    int cw = max(0, min(SH_GZ - 1, int(floorf(fmaf(wp, c_grid.sh_inv.z, c_grid.sh_bias.z)))));
                    uint32_t sentry = sh_cell_entry[(cw * SH_GY + cv) * SH_GX + cu];
                    float3 oid = make_float3(p.x * rp.light_inv_d.x, p.y * rp.light_inv_d.y, p.z * rp.light_inv_d.z);
                    sh = traceBlocked4ShSigned(nodes, stris, sentry, p, rp.light_inv_d, oid, rp.light_neg, s_stack, g_spill);
                }
            }
        }
        shadow_hint[t4] = sh;
    }
}

__device__ inline float3 makeInwardNormal(float3 a, float3 b, float3 center, bool& ok) {
    float3 c = cross3(a, b);
    float l2 = dot3(c, c);
    if (l2 < 1e-24f) { ok = false; return make_float3(0.0f, 0.0f, 0.0f); }
    float3 n = mul3(c, rsqrtf(l2));
    if (dot3(n, center) < 0.0f) n = make_float3(-n.x, -n.y, -n.z);
    return n;
}

__device__ inline bool frustumHitsBox(float lox, float hix, float loy, float hiy, float loz, float hiz,
                                      float3 eye, float3 n0, float3 n1, float3 n2, float3 n3, float3 nF,
                                      float t_max_tile) {
    float lx = lox - eye.x, hx = hix - eye.x;
    float ly = loy - eye.y, hy = hiy - eye.y;
    float lz = loz - eye.z, hz = hiz - eye.z;
    auto testPlane = [&](float3 n) {
        float px = (n.x >= 0.0f) ? hx : lx;
        float py = (n.y >= 0.0f) ? hy : ly;
        float pz = (n.z >= 0.0f) ? hz : lz;
        return (fmaf(px, n.x, fmaf(py, n.y, pz * n.z)) >= -1e-4f);
    };
    if (!testPlane(n0) || !testPlane(n1) || !testPlane(n2) || !testPlane(n3) || !testPlane(nF)) return false;
    if (t_max_tile < 1e8f) {
        float nx = (nF.x >= 0.0f) ? lx : hx;
        float ny = (nF.y >= 0.0f) ? ly : hy;
        float nz = (nF.z >= 0.0f) ? lz : hz;
        if (fmaf(nx, nF.x, fmaf(ny, nF.y, nz * nF.z)) > t_max_tile + 1e-4f) return false;
    }
    return true;
}

__global__ void kBuildTileFrustum(RenderParams rp, const BVH4Node* __restrict__ nodes, const TriGeom* __restrict__ geom,
                                  const uint32_t* __restrict__ root_ref_ptr, const int* __restrict__ hint_tri,
                                  int* __restrict__ tile_mode, uint32_t* __restrict__ tile_entry,
                                  uint32_t* __restrict__ tile_tris) {
    int tile_id = blockIdx.x * blockDim.x + threadIdx.x;
    if (tile_id >= rp.total_tiles4) return;

    uint32_t root_ref = *root_ref_ptr;
    int ty = tile_id / rp.tiles4_x;
    int tx = tile_id - ty * rp.tiles4_x;
    int px0 = tx << 1;
    int py0 = ty << 1;
    int px1 = min(px0 + 2, rp.width);
    int py1 = min(py0 + 2, rp.height);

    float xL = (float(px0) - 0.002f) * rp.inv_width * 2.0f - 1.0f;
    float xR = (float(px1) + 0.002f) * rp.inv_width * 2.0f - 1.0f;
    float yT = 1.0f - (float(py0) - 0.002f) * rp.inv_height * 2.0f;
    float yB = 1.0f - (float(py1) + 0.002f) * rp.inv_height * 2.0f;

    float3 r00 = add3(rp.w, add3(mul3(rp.u, xL), mul3(rp.v, yT)));
    float3 r10 = add3(rp.w, add3(mul3(rp.u, xR), mul3(rp.v, yT)));
    float3 r01 = add3(rp.w, add3(mul3(rp.u, xL), mul3(rp.v, yB)));
    float3 r11 = add3(rp.w, add3(mul3(rp.u, xR), mul3(rp.v, yB)));
    float3 ctr = add3(rp.w, add3(mul3(rp.u, 0.5f * (xL + xR)), mul3(rp.v, 0.5f * (yT + yB))));
    float3 nF = unit3(ctr);

    bool ok = true;
    float3 n0 = makeInwardNormal(r01, r00, ctr, ok);
    float3 n1 = makeInwardNormal(r10, r11, ctr, ok);
    float3 n2 = makeInwardNormal(r00, r10, ctr, ok);
    float3 n3 = makeInwardNormal(r11, r01, ctr, ok);
    if (!ok || dot3(unit3(r00), nF) <= 0.02f || dot3(unit3(r10), nF) <= 0.02f ||
        dot3(unit3(r01), nF) <= 0.02f || dot3(unit3(r11), nF) <= 0.02f) {
        tile_mode[tile_id] = -1;
        tile_entry[tile_id] = root_ref;
        return;
    }

    int uni = hint_tri[tile_id];

    float t_max_tile = 1e9f;
    if (uni >= 0) {
        const TriGeom& tg = geom[uni];
        float3 rs[4] = {r00, r10, r01, r11};
        float max_tau = 0.0f, max_len = 0.0f;
        bool all4 = true;
        for (int c = 0; c < 4; c++) {
            float l = sqrtf(dot3(rs[c], rs[c]));
            float3 d = mul3(rs[c], 1.0f / l);
            float dist;
            if (!intersectTri(tg, rp.eye, d, 1e9f, dist)) { all4 = false; break; }
            max_tau = fmaxf(max_tau, dist / l);
            max_len = fmaxf(max_len, l);
        }
        if (all4) t_max_tile = max_tau * max_len * 1.001f + 1e-4f;
    }

    uint32_t entry = root_ref;
    while (!(entry & 0x80000000u)) {
        const BVH4Node& nd = nodes[entry];
        bool h0 = (nd.child.x != 0x7fffffffu) && frustumHitsBox(nd.lox.x, nd.hix.x, nd.loy.x, nd.hiy.x, nd.loz.x, nd.hiz.x, rp.eye, n0, n1, n2, n3, nF, t_max_tile);
        bool h1 = (nd.child.y != 0x7fffffffu) && frustumHitsBox(nd.lox.y, nd.hix.y, nd.loy.y, nd.hiy.y, nd.loz.y, nd.hiz.y, rp.eye, n0, n1, n2, n3, nF, t_max_tile);
        bool h2 = (nd.child.z != 0x7fffffffu) && frustumHitsBox(nd.lox.z, nd.hix.z, nd.loy.z, nd.hiy.z, nd.loz.z, nd.hiz.z, rp.eye, n0, n1, n2, n3, nF, t_max_tile);
        bool h3 = (nd.child.w != 0x7fffffffu) && frustumHitsBox(nd.lox.w, nd.hix.w, nd.loy.w, nd.hiy.w, nd.loz.w, nd.hiz.w, rp.eye, n0, n1, n2, n3, nF, t_max_tile);
        int m = (h0 ? 1 : 0) + (h1 ? 1 : 0) + (h2 ? 1 : 0) + (h3 ? 1 : 0);
        if (m == 0) { tile_mode[tile_id] = 0; return; }
        if (m > 1) break;
        entry = h0 ? nd.child.x : (h1 ? nd.child.y : (h2 ? nd.child.z : nd.child.w));
    }

    uint32_t st[32];
    int sp = 0;
    st[sp++] = entry;
    uint32_t found[MAX_TILE_TRIS];
    int fcnt = 0;
    bool overflow = false;

    while (sp > 0) {
        uint32_t v = st[--sp];
        if (v & 0x80000000u) {
            uint32_t cnt = ((v >> 24) & 0x7fu) + 1u;
            uint32_t start = v & 0x00ffffffu;
            for (uint32_t k = 0; k < cnt; k++) {
                uint32_t tidx = start + k;
                const TriGeom& tg = geom[tidx];
                float3 v0 = make_float3(tg.v0x, tg.v0y, tg.v0z);
                float3 v1 = add3(v0, make_float3(tg.e1x, tg.e1y, tg.e1z));
                float3 v2 = add3(v0, make_float3(tg.e2x, tg.e2y, tg.e2z));
                float lx = fminf(v0.x, fminf(v1.x, v2.x)) - AABB_PAD;
                float hx = fmaxf(v0.x, fmaxf(v1.x, v2.x)) + AABB_PAD;
                float ly = fminf(v0.y, fminf(v1.y, v2.y)) - AABB_PAD;
                float hy = fmaxf(v0.y, fmaxf(v1.y, v2.y)) + AABB_PAD;
                float lz = fminf(v0.z, fminf(v1.z, v2.z)) - AABB_PAD;
                float hz = fmaxf(v0.z, fmaxf(v1.z, v2.z)) + AABB_PAD;
                if (frustumHitsBox(lx, hx, ly, hy, lz, hz, rp.eye, n0, n1, n2, n3, nF, t_max_tile)) {
                    float3 q0 = sub3(v0, rp.eye), q1 = sub3(v1, rp.eye), q2 = sub3(v2, rp.eye);
                    if (fmaxf(dot3(q0, n0), fmaxf(dot3(q1, n0), dot3(q2, n0))) < -1e-4f) continue;
                    if (fmaxf(dot3(q0, n1), fmaxf(dot3(q1, n1), dot3(q2, n1))) < -1e-4f) continue;
                    if (fmaxf(dot3(q0, n2), fmaxf(dot3(q1, n2), dot3(q2, n2))) < -1e-4f) continue;
                    if (fmaxf(dot3(q0, n3), fmaxf(dot3(q1, n3), dot3(q2, n3))) < -1e-4f) continue;
                    if (fmaxf(dot3(q0, nF), fmaxf(dot3(q1, nF), dot3(q2, nF))) < 0.0f) continue;
                    if (t_max_tile < 1e8f && fminf(dot3(q0, nF), fminf(dot3(q1, nF), dot3(q2, nF))) > t_max_tile + 1e-4f) continue;
                    if (fcnt >= MAX_TILE_TRIS) { overflow = true; break; }
                    found[fcnt++] = tidx;
                }
            }
            if (overflow) break;
        } else {
            const BVH4Node& nd = nodes[v];
            bool h0 = (nd.child.x != 0x7fffffffu) && frustumHitsBox(nd.lox.x, nd.hix.x, nd.loy.x, nd.hiy.x, nd.loz.x, nd.hiz.x, rp.eye, n0, n1, n2, n3, nF, t_max_tile);
            bool h1 = (nd.child.y != 0x7fffffffu) && frustumHitsBox(nd.lox.y, nd.hix.y, nd.loy.y, nd.hiy.y, nd.loz.y, nd.hiz.y, rp.eye, n0, n1, n2, n3, nF, t_max_tile);
            bool h2 = (nd.child.z != 0x7fffffffu) && frustumHitsBox(nd.lox.z, nd.hix.z, nd.loy.z, nd.hiy.z, nd.loz.z, nd.hiz.z, rp.eye, n0, n1, n2, n3, nF, t_max_tile);
            bool h3 = (nd.child.w != 0x7fffffffu) && frustumHitsBox(nd.lox.w, nd.hix.w, nd.loy.w, nd.hiy.w, nd.loz.w, nd.hiz.w, rp.eye, n0, n1, n2, n3, nF, t_max_tile);
            int push_n = (h0 ? 1 : 0) + (h1 ? 1 : 0) + (h2 ? 1 : 0) + (h3 ? 1 : 0);
            if (sp + push_n > 32) { overflow = true; break; }
            if (h0) st[sp++] = nd.child.x;
            if (h1) st[sp++] = nd.child.y;
            if (h2) st[sp++] = nd.child.z;
            if (h3) st[sp++] = nd.child.w;
        }
    }

    if (!overflow) {
        tile_mode[tile_id] = fcnt;
        if (fcnt == 1) {
            tile_entry[tile_id] = found[0];
        } else {
            for (int k = 0; k < fcnt; k++) {
                tile_tris[tile_id * MAX_TILE_TRIS + k] = found[k];
            }
        }
    } else {
        tile_mode[tile_id] = -1;
        tile_entry[tile_id] = entry;
    }
}

__device__ inline void warpReducePixelAdd(int pixel, float rx, float ry, float rz, float* __restrict__ out) {
    int lane = threadIdx.x & 31;
    int prev_px = __shfl_up_sync(0xffffffff, pixel, 1);
    bool is_head = (lane == 0) || (prev_px != pixel);
    uint32_t heads = __ballot_sync(0xffffffff, is_head);
    uint32_t prefix_mask = 0xffffffffu >> (31 - lane);
    int seg_id = 31 - __clz(heads & prefix_mask);
    bool is_tail = (lane == 31) || ((heads >> (lane + 1)) & 1u);

    #pragma unroll
    for (int off = 1; off <= 16; off <<= 1) {
        float ox = __shfl_up_sync(0xffffffff, rx, off);
        float oy = __shfl_up_sync(0xffffffff, ry, off);
        float oz = __shfl_up_sync(0xffffffff, rz, off);
        int o_seg = __shfl_up_sync(0xffffffff, seg_id, off);
        if (lane >= off && o_seg == seg_id) {
            rx += ox;
            ry += oy;
            rz += oz;
        }
    }

    if (pixel >= 0 && is_tail && (rx != 0.0f || ry != 0.0f || rz != 0.0f)) {
        atomicAdd(&out[3 * pixel + 0], rx);
        atomicAdd(&out[3 * pixel + 1], ry);
        atomicAdd(&out[3 * pixel + 2], rz);
    }
}

__device__ inline float3 sampleAOHeli(float3 n, uint32_t akey) {
    float3 axis = (fabsf(n.z) < 0.8f) ? make_float3(0.0f, 0.0f, 1.0f) : make_float3(0.0f, 1.0f, 0.0f);
    float3 tx_v = unit3(cross3(axis, n));
    float3 ty_v = cross3(n, tx_v);
    float ax = 2.0f * sample<float>(akey ^ 0x68bc21ebu) - 1.0f;
    float ay = 2.0f * sample<float>(akey ^ 0x02e5be93u) - 1.0f;
    float az = 0.25f + 0.75f * sample<float>(akey ^ 0x967a889bu);
    return unit3(add3(mul3(tx_v, ax), add3(mul3(ty_v, ay), mul3(n, az))));
}

__device__ inline void decodePrimaryRay(const RenderParams& rp, long long tid,
                                        int& pixel, int& sid, float3& rd) {
    uint32_t tid32 = uint32_t(tid);
    uint32_t p_tile_idx = fastDivU32(tid32, c_grid.spp_m, c_grid.spp_sh);
    sid = int(tid32 - p_tile_idx * uint32_t(rp.spp));
    uint32_t t4_id = p_tile_idx >> 2;
    int lp = int(p_tile_idx & 3u);
    uint32_t ty4 = fastDivU32(t4_id, c_grid.t4x_m, c_grid.t4x_sh);
    int tx4 = int(t4_id - ty4 * uint32_t(rp.tiles4_x));
    int px = (tx4 << 1) + (lp & 1);
    int py = (ty4 << 1) + (lp >> 1);
    if (px < rp.width && py < rp.height) {
        pixel = py * rp.width + px;
        uint32_t key = rp.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
        float cam_x = (float(px) + sample<float>(key)) * rp.inv_width * 2.0f - 1.0f;
        float cam_y = 1.0f - (float(py) + sample<float>(key ^ 0xa511e9b3u)) * rp.inv_height * 2.0f;
        rd = unit3(add3(rp.w, add3(mul3(rp.u, cam_x), mul3(rp.v, cam_y))));
    } else {
        pixel = -1;
        rd = make_float3(0.0f, 0.0f, 1.0f);
    }
}

__global__ void __launch_bounds__(BLOCK_THREADS, 10)
kPrimaryTrace(RenderParams rp, const BVH4Node* __restrict__ nodes, const EyeTri* __restrict__ etris,
              const TriMat* __restrict__ mat, const uint32_t* __restrict__ root_ref_ptr,
              const int* __restrict__ hint_tri, const int* __restrict__ tile_mode,
              const uint32_t* __restrict__ tile_entry, const uint32_t* __restrict__ tile_tris,
              int* __restrict__ counters, uint32_t* __restrict__ g_spill, float* __restrict__ hit_ts, int* __restrict__ hit_ids,
              uint32_t* __restrict__ warp_diff_mask, uint32_t* __restrict__ warp_bounce_mask,
              long long chunk_off, int chunk_len, float* __restrict__ out) {
    __shared__ uint32_t s_stack[SH_STACK][BLOCK_THREADS];
    int lane = threadIdx.x & 31;
    int n_warps = (chunk_len + 31) >> 5;
    uint32_t root_ref = *root_ref_ptr;

    while (true) {
        int warp_id = 0;
        if (lane == 0) warp_id = atomicAdd(&counters[9], 1);
        warp_id = __shfl_sync(0xffffffff, warp_id, 0);
        if (warp_id >= n_warps) break;

        int local_idx = (warp_id << 5) + lane;
        int pixel = -1;
        int hit_id = -1;
        float hit_t = 1e9f;
        float sky_r = 0.0f, sky_g = 0.0f, sky_b = 0.0f;
        bool need_diff = false;
        bool need_bounce = false;
        bool sky_hit = false;

        if (local_idx < chunk_len) {
            uint32_t tid = uint32_t(chunk_off + (long long)local_idx);
            uint32_t p_tile_idx = fastDivU32(tid, c_grid.spp_m, c_grid.spp_sh);
            int sid = int(tid - p_tile_idx * uint32_t(rp.spp));
            int t4_id = int(p_tile_idx >> 2);
            int lp = int(p_tile_idx & 3u);
            int ty4 = int(fastDivU32(uint32_t(t4_id), c_grid.t4x_m, c_grid.t4x_sh));
            int tx4 = t4_id - ty4 * rp.tiles4_x;
            int px = (tx4 << 1) + (lp & 1);
            int py = (ty4 << 1) + (lp >> 1);

            if (px < rp.width && py < rp.height) {
                pixel = py * rp.width + px;
                uint32_t key = rp.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
                float cam_x = (float(px) + sample<float>(key)) * rp.inv_width * 2.0f - 1.0f;
                float cam_y = 1.0f - (float(py) + sample<float>(key ^ 0xa511e9b3u)) * rp.inv_height * 2.0f;
                float3 rd = unit3(add3(rp.w, add3(mul3(rp.u, cam_x), mul3(rp.v, cam_y))));

                if (rp.use_tile_cache) {
                    int mode = tile_mode[t4_id];
                    if (mode == 1) {
                        uint32_t tidx = tile_entry[t4_id];
                        float dist;
                        if (intersectEyeTri(etris[tidx], rd, hit_t, dist)) {
                            hit_t = dist;
                            hit_id = int(tidx);
                        }
                    } else if (mode > 1) {
                        int base_tri = t4_id * MAX_TILE_TRIS;
                        for (int k = 0; k < mode; k++) {
                            uint32_t tidx = tile_tris[base_tri + k];
                            float dist;
                            if (intersectEyeTri(etris[tidx], rd, hit_t, dist)) {
                                hit_t = dist;
                                hit_id = int(tidx);
                            }
                        }
                    } else if (mode < 0) {
                        int htri = hint_tri[t4_id];
                        if (htri >= 0) {
                            float dist;
                            if (intersectEyeTri(etris[htri], rd, hit_t, dist)) {
                                hit_t = dist;
                                hit_id = htri;
                            }
                        }
                        traceClosest4EyeFrom(nodes, etris, tile_entry[t4_id], rp.eye, rd, hit_t, hit_id, s_stack, g_spill);
                    }
                } else {
                    traceClosest4EyeFrom(nodes, etris, root_ref, rp.eye, rd, hit_t, hit_id, s_stack, g_spill);
                }

                if (hit_id < 0) {
                    sky_hit = true;
                    float a = 0.5f * (rd.y + 1.0f);
                    sky_r = rp.inv_spp * fmaf(0.40f - 0.95f, a, 0.95f);
                    sky_g = rp.inv_spp * fmaf(0.55f - 0.93f, a, 0.93f);
                    sky_b = rp.inv_spp * fmaf(0.85f - 0.95f, a, 0.95f);
                } else {
                    float mir = mat[hit_id].mirror;
                    need_diff = (mir < 1.0f);
                    need_bounce = (mir > 0.0f) && (1 < rp.max_depth);
                }
            }
            hit_ids[local_idx] = hit_id;
            hit_ts[local_idx] = hit_t;
        }

        if (__any_sync(0xffffffff, sky_hit)) {
            warpReducePixelAdd(sky_hit ? pixel : -1, sky_r, sky_g, sky_b, out);
        }

        uint32_t dm = __ballot_sync(0xffffffff, need_diff);
        uint32_t bm = __ballot_sync(0xffffffff, need_bounce);
        if (lane == 0) {
            warp_diff_mask[warp_id] = dm;
            warp_bounce_mask[warp_id] = bm;
        }
    }
}

__global__ void __launch_bounds__(BLOCK_THREADS, 10)
kBounceTrace(RenderParams rp, int depth, const BVH4Node* __restrict__ nodes, const TriGeom* __restrict__ geom,
             const TriMat* __restrict__ mat, const uint32_t* __restrict__ root_ref_ptr,
             const BounceItem* __restrict__ bounce_in_q, const int* __restrict__ bounce_in_cnt_ptr,
             int* __restrict__ counters, uint32_t* __restrict__ g_spill, float* __restrict__ hit_ts, int* __restrict__ hit_ids,
             uint32_t* __restrict__ warp_diff_mask, uint32_t* __restrict__ warp_bounce_mask, float* __restrict__ out) {
    int n_rays = *bounce_in_cnt_ptr;
    if (n_rays <= 0) return;

    __shared__ uint32_t s_stack[SH_STACK][BLOCK_THREADS];
    int lane = threadIdx.x & 31;
    int n_warps = (n_rays + 31) >> 5;
    uint32_t root_ref = *root_ref_ptr;

    while (true) {
        int warp_id = 0;
        if (lane == 0) warp_id = atomicAdd(&counters[9], 1);
        warp_id = __shfl_sync(0xffffffff, warp_id, 0);
        if (warp_id >= n_warps) break;

        int local_idx = (warp_id << 5) + lane;
        int pixel = -1;
        int hit_id = -1;
        float hit_t = 1e9f;
        float sky_r = 0.0f, sky_g = 0.0f, sky_b = 0.0f;
        bool need_diff = false;
        bool need_bounce = false;
        bool sky_hit = false;

        if (local_idx < n_rays) {
            BounceItem bi = bounce_in_q[local_idx];
            uint32_t ps = __float_as_uint(bi.o_ps.w);
            pixel = int(ps >> 9);
            float3 ro = make_float3(bi.o_ps.x, bi.o_ps.y, bi.o_ps.z);
            float3 rd = make_float3(bi.d_thr.x, bi.d_thr.y, bi.d_thr.z);
            float through = bi.d_thr.w;

            hit_id = traceClosest4(nodes, geom, root_ref, ro, rd, hit_t, s_stack, g_spill);
            if (hit_id < 0) {
                sky_hit = true;
                float a = 0.5f * (rd.y + 1.0f);
                float w = through * rp.inv_spp;
                sky_r = w * fmaf(0.40f - 0.95f, a, 0.95f);
                sky_g = w * fmaf(0.55f - 0.93f, a, 0.93f);
                sky_b = w * fmaf(0.85f - 0.95f, a, 0.95f);
            } else {
                float mir = mat[hit_id].mirror;
                need_diff = (mir < 1.0f);
                need_bounce = (mir > 0.0f) && (depth + 1 < rp.max_depth);
            }
            hit_ids[local_idx] = hit_id;
            hit_ts[local_idx] = hit_t;
        }

        if (__any_sync(0xffffffff, sky_hit)) {
            warpReducePixelAdd(sky_hit ? pixel : -1, sky_r, sky_g, sky_b, out);
        }

        uint32_t dm = __ballot_sync(0xffffffff, need_diff);
        uint32_t bm = __ballot_sync(0xffffffff, need_bounce);
        if (lane == 0) {
            warp_diff_mask[warp_id] = dm;
            warp_bounce_mask[warp_id] = bm;
        }
    }
}

__global__ void kPackCount(const uint32_t* __restrict__ warp_diff_mask,
                           const uint32_t* __restrict__ warp_bounce_mask,
                           const int* __restrict__ n_rays_ptr, int n_rays_fixed,
                           int* __restrict__ warp_diff_off, int* __restrict__ warp_bnc_off,
                           int* __restrict__ pack_blk) {
    static_assert(NUM_WARPS_MAX == PACK_BLOCKS * PACK_THREADS * 2, "Adjust pack thread count");
    int n_rays = (n_rays_ptr != nullptr) ? *n_rays_ptr : n_rays_fixed;
    int n_warps = (n_rays > 0) ? ((n_rays + 31) >> 5) : 0;
    int base_w = blockIdx.x * (PACK_THREADS * 2);
    if (base_w >= n_warps) {
        if (threadIdx.x == 0) {
            pack_blk[blockIdx.x] = 0;
            pack_blk[PACK_BLOCKS + blockIdx.x] = 0;
        }
        return;
    }

    int w0 = base_w + (threadIdx.x << 1);
    int w1 = w0 + 1;
    uint32_t dm0 = (w0 < n_warps) ? warp_diff_mask[w0] : 0u;
    uint32_t dm1 = (w1 < n_warps) ? warp_diff_mask[w1] : 0u;
    uint32_t bm0 = (w0 < n_warps) ? warp_bounce_mask[w0] : 0u;
    uint32_t bm1 = (w1 < n_warps) ? warp_bounce_mask[w1] : 0u;
    int dc0 = __popc(dm0), dc1 = __popc(dm1);
    int bc0 = __popc(bm0), bc1 = __popc(bm1);

    typedef cub::BlockScan<int, PACK_THREADS> BlockScan;
    __shared__ typename BlockScan::TempStorage ts_diff;
    __shared__ typename BlockScan::TempStorage ts_bnc;

    int doff, dblk, boff, bblk;
    BlockScan(ts_diff).ExclusiveSum(dc0 + dc1, doff, dblk);
    BlockScan(ts_bnc).ExclusiveSum(bc0 + bc1, boff, bblk);

    if (w0 < n_warps) {
        warp_diff_off[w0] = doff;
        warp_bnc_off[w0] = boff;
    }
    if (w1 < n_warps) {
        warp_diff_off[w1] = doff + dc0;
        warp_bnc_off[w1] = boff + bc0;
    }
    if (threadIdx.x == 0) {
        pack_blk[blockIdx.x] = dblk;
        pack_blk[PACK_BLOCKS + blockIdx.x] = bblk;
    }
}

__global__ void kPackScanBlocks(int out_bounce_idx, int* __restrict__ pack_blk, int* __restrict__ counters) {
    int tid = threadIdx.x;
    int dval = pack_blk[tid];
    int bval = pack_blk[PACK_BLOCKS + tid];

    typedef cub::BlockScan<int, PACK_BLOCKS> BlockScan;
    __shared__ typename BlockScan::TempStorage ts_diff;
    __shared__ typename BlockScan::TempStorage ts_bnc;

    int doff, dtot, boff, btot;
    BlockScan(ts_diff).ExclusiveSum(dval, doff, dtot);
    BlockScan(ts_bnc).ExclusiveSum(bval, boff, btot);

    pack_blk[2 * PACK_BLOCKS + tid] = doff;
    pack_blk[3 * PACK_BLOCKS + tid] = boff;

    if (tid == 0) {
        counters[3] = dtot;
        counters[out_bounce_idx] = btot;
        counters[6] = 0;
        counters[7] = 0;
        counters[8] = 0;
        counters[9] = 0;
    }
}

__global__ void kPackScatter(const uint32_t* __restrict__ warp_diff_mask,
                             const uint32_t* __restrict__ warp_bounce_mask,
                             const int* __restrict__ warp_diff_off,
                             const int* __restrict__ warp_bnc_off,
                             const int* __restrict__ pack_blk,
                             const int* __restrict__ n_rays_ptr, int n_rays_fixed,
                             int* __restrict__ diff_rays, int* __restrict__ bounce_src) {
    int n_rays = (n_rays_ptr != nullptr) ? *n_rays_ptr : n_rays_fixed;
    int n_warps = (n_rays > 0) ? ((n_rays + 31) >> 5) : 0;
    int w = (blockIdx.x * blockDim.x + threadIdx.x) >> 5;
    if (w >= n_warps) return;

    int lane = threadIdx.x & 31;
    int blk_idx = w >> 11;
    int ray_idx = (w << 5) + lane;
    uint32_t lane_mask = (1u << lane) - 1u;

    uint32_t dm = warp_diff_mask[w];
    if (dm && ((dm >> lane) & 1u)) {
        int pos = pack_blk[2 * PACK_BLOCKS + blk_idx] + warp_diff_off[w] + __popc(dm & lane_mask);
        diff_rays[pos] = ray_idx;
    }

    uint32_t bm = warp_bounce_mask[w];
    if (bm && ((bm >> lane) & 1u)) {
        int pos = pack_blk[3 * PACK_BLOCKS + blk_idx] + warp_bnc_off[w] + __popc(bm & lane_mask);
        bounce_src[pos] = ray_idx;
    }
}

__global__ void __launch_bounds__(BLOCK_THREADS, 10)
kBuildBounceItems(RenderParams rp, int depth, const TriGeom* __restrict__ geom, const TriMat* __restrict__ mat,
                  const int* __restrict__ bounce_src, const int* __restrict__ bnc_cnt_ptr,
                  const float* __restrict__ hit_ts, const int* __restrict__ hit_ids,
                  const BounceItem* __restrict__ bounce_in_q, BounceItem* __restrict__ bounce_out_q,
                  long long chunk_off) {
    int total = *bnc_cnt_ptr;
    int idx = blockIdx.x * blockDim.x + threadIdx.x;
    if (idx >= total) return;

    int src = bounce_src[idx];
    int hit_id = hit_ids[src];
    float hit_t = hit_ts[src];
    int pixel, sid;
    float3 ro, rd;
    float through = 1.0f;

    if (depth == 0) {
        decodePrimaryRay(rp, chunk_off + (long long)src, pixel, sid, rd);
        ro = rp.eye;
    } else {
        BounceItem bi = bounce_in_q[src];
        uint32_t ps = __float_as_uint(bi.o_ps.w);
        pixel = int(ps >> 9);
        sid = int(ps & 511u);
        ro = make_float3(bi.o_ps.x, bi.o_ps.y, bi.o_ps.z);
        rd = make_float3(bi.d_thr.x, bi.d_thr.y, bi.d_thr.z);
        through = bi.d_thr.w;
    }

    float3 n = loadHitNormal(geom[hit_id], rd);
    float3 p = add3(add3(ro, mul3(rd, hit_t)), mul3(n, 0.001f));
    float3 dir_refl = unit3(sub3(rd, mul3(n, 2.0f * dot3(rd, n))));
    float mir = mat[hit_id].mirror;

    BounceItem out_item;
    out_item.o_ps = make_float4(p.x, p.y, p.z, __uint_as_float((uint32_t(pixel) << 9) | uint32_t(sid)));
    out_item.d_thr = make_float4(dir_refl.x, dir_refl.y, dir_refl.z, through * mir);
    bounce_out_q[idx] = out_item;
}

__global__ void __launch_bounds__(BLOCK_THREADS, 10)
kShadeAndShadow(RenderParams rp, int depth, int total, const BVH4Node* __restrict__ nodes, const TriGeom* __restrict__ geom,
                const ShadowTri* __restrict__ stris, const TriMat* __restrict__ mat, const uint32_t* __restrict__ sh_cell_entry,
                const int* __restrict__ diff_rays, const float* __restrict__ hit_ts, const int* __restrict__ hit_ids,
                const BounceItem* __restrict__ bounce_in_q, const int* __restrict__ shadow_hint,
                int* __restrict__ counters, uint32_t* __restrict__ g_spill, long long chunk_off, float* __restrict__ out) {
    if (total <= 0) return;

    __shared__ uint32_t s_stack[SH_STACK][BLOCK_THREADS];
    int lane = threadIdx.x & 31;
    int n_warps = (total + 31) >> 5;

    while (true) {
        int warp_id = 0;
        if (lane == 0) warp_id = atomicAdd(&counters[6], 1);
        warp_id = __shfl_sync(0xffffffff, warp_id, 0);
        if (warp_id >= n_warps) break;

        int i = (warp_id << 5) + lane;
        int pixel = -1;
        float br = 0.0f, bg = 0.0f, bb = 0.0f;

        if (i < total) {
            int src = diff_rays[i];
            int hit_id = hit_ids[src];
            float hit_t = hit_ts[src];
            int sid = 0;
            float3 ro, rd;
            float through = 1.0f;
            int t4_sh = 0;

            if (depth == 0) {
                uint32_t pt = fastDivU32(uint32_t(chunk_off + (long long)src), c_grid.spp_m, c_grid.spp_sh);
                t4_sh = int(pt >> 2);
                decodePrimaryRay(rp, chunk_off + (long long)src, pixel, sid, rd);
                ro = rp.eye;
            } else {
                BounceItem bi = bounce_in_q[src];
                uint32_t ps = __float_as_uint(bi.o_ps.w);
                pixel = int(ps >> 9);
                sid = int(ps & 511u);
                ro = make_float3(bi.o_ps.x, bi.o_ps.y, bi.o_ps.z);
                rd = make_float3(bi.d_thr.x, bi.d_thr.y, bi.d_thr.z);
                through = bi.d_thr.w;
            }

            float3 n = loadHitNormal(geom[hit_id], rd);
            float3 p = add3(add3(ro, mul3(rd, hit_t)), mul3(n, 0.001f));
            TriMat m = mat[hit_id];
            float w_base = through * (1.0f - m.mirror) * rp.inv_spp;
            float contrib = 0.08f + (rp.ao == 0 ? 0.20f : 0.0f);

            float cosine = fmaxf(0.0f, dot3(n, rp.unit_light));
            if (cosine > 0.0f) {
                bool blocked = false;
                if (shadow_hint != nullptr) {
                    int sh = shadow_hint[t4_sh];
                    if (sh >= 0) {
                        if (intersectShadowTri(stris[sh], p)) blocked = true;
                    }
                }
                if (!blocked) {
                    float up = dot3(p, c_grid.sh_lu), vp = dot3(p, c_grid.sh_lv), wp = dot3(p, c_grid.sh_lw);
                    int cu = max(0, min(SH_GX - 1, int(floorf(fmaf(up, c_grid.sh_inv.x, c_grid.sh_bias.x)))));
                    int cv = max(0, min(SH_GY - 1, int(floorf(fmaf(vp, c_grid.sh_inv.y, c_grid.sh_bias.y)))));
                    int cw = max(0, min(SH_GZ - 1, int(floorf(fmaf(wp, c_grid.sh_inv.z, c_grid.sh_bias.z)))));
                    uint32_t sentry = sh_cell_entry[(cw * SH_GY + cv) * SH_GX + cu];
                    float3 oid = make_float3(p.x * rp.light_inv_d.x, p.y * rp.light_inv_d.y, p.z * rp.light_inv_d.z);
                    blocked = (traceBlocked4ShSigned(nodes, stris, sentry, p, rp.light_inv_d, oid, rp.light_neg, s_stack, g_spill) >= 0);
                }
                if (!blocked) contrib += 0.72f * cosine;
            }
            float cw = w_base * contrib;
            br = cw * m.r;
            bg = cw * m.g;
            bb = cw * m.b;
        }
        warpReducePixelAdd(pixel, br, bg, bb, out);
    }
}


__device__ inline bool aoBoxOverlap(float3 alo, float3 ahi, float lx, float hx, float ly, float hy, float lz, float hz) {
    return (hx >= alo.x && lx <= ahi.x && hy >= alo.y && ly <= ahi.y && hz >= alo.z && lz <= ahi.z);
}

__device__ inline int expandBox4(float3 qlo, float3 qhi, const BVH4Node* __restrict__ nodes,
                                 uint32_t start_node,
                                 uint32_t list[4], float lox[4], float hix[4],
                                 float loy[4], float hiy[4], float loz[4], float hiz[4]) {
    float area[4];
    int cnt = 1;
    list[0] = start_node;
    lox[0] = loy[0] = loz[0] = -1e30f; hix[0] = hiy[0] = hiz[0] = 1e30f;
    area[0] = 1e30f;

    for (int iter = 0; iter < 64; iter++) {
        int best_idx = -1;
        float best_a = -1.0f;
        uint32_t best_ov = 0;
        bool did_prune = false;
        for (int idx = 0; idx < cnt; idx++) {
            uint32_t u = list[idx];
            if (u & 0x80000000u) continue;
            const BVH4Node& nd = nodes[u];
            uint32_t ov = 0;
            if (nd.child.x != 0x7fffffffu && aoBoxOverlap(qlo, qhi, nd.lox.x, nd.hix.x, nd.loy.x, nd.hiy.x, nd.loz.x, nd.hiz.x)) ov |= 1u;
            if (nd.child.y != 0x7fffffffu && aoBoxOverlap(qlo, qhi, nd.lox.y, nd.hix.y, nd.loy.y, nd.hiy.y, nd.loz.y, nd.hiz.y)) ov |= 2u;
            if (nd.child.z != 0x7fffffffu && aoBoxOverlap(qlo, qhi, nd.lox.z, nd.hix.z, nd.loy.z, nd.hiy.z, nd.loz.z, nd.hiz.z)) ov |= 4u;
            if (nd.child.w != 0x7fffffffu && aoBoxOverlap(qlo, qhi, nd.lox.w, nd.hix.w, nd.loy.w, nd.hiy.w, nd.loz.w, nd.hiz.w)) ov |= 8u;
            int pop = __popc(ov);
            if (pop == 0) {
                cnt--;
                if (idx != cnt) {
                    list[idx] = list[cnt]; lox[idx] = lox[cnt]; hix[idx] = hix[cnt];
                    loy[idx] = loy[cnt]; hiy[idx] = hiy[cnt]; loz[idx] = loz[cnt]; hiz[idx] = hiz[cnt];
                    area[idx] = area[cnt];
                }
                did_prune = true;
                break;
            }
            if (cnt - 1 + pop <= 4 && area[idx] > best_a) {
                best_a = area[idx];
                best_idx = idx;
                best_ov = ov;
            }
        }
        if (did_prune) continue;
        if (best_idx < 0) break;

        uint32_t u = list[best_idx];
        const BVH4Node& nd = nodes[u];
        uint32_t ch[4] = {nd.child.x, nd.child.y, nd.child.z, nd.child.w};
        float clx[4] = {nd.lox.x, nd.lox.y, nd.lox.z, nd.lox.w};
        float chx[4] = {nd.hix.x, nd.hix.y, nd.hix.z, nd.hix.w};
        float cly[4] = {nd.loy.x, nd.loy.y, nd.loy.z, nd.loy.w};
        float chy[4] = {nd.hiy.x, nd.hiy.y, nd.hiy.z, nd.hiy.w};
        float clz[4] = {nd.loz.x, nd.loz.y, nd.loz.z, nd.loz.w};
        float chz[4] = {nd.hiz.x, nd.hiz.y, nd.hiz.z, nd.hiz.w};

        bool first = true;
        for (int b = 0; b < 4; b++) {
            if ((best_ov >> b) & 1u) {
                int dst = first ? best_idx : cnt++;
                first = false;
                list[dst] = ch[b];
                lox[dst] = clx[b]; hix[dst] = chx[b];
                loy[dst] = cly[b]; hiy[dst] = chy[b];
                loz[dst] = clz[b]; hiz[dst] = chz[b];
                float sx = chx[b] - clx[b], sy = chy[b] - cly[b], sz = chz[b] - clz[b];
                area[dst] = sx * sy + sy * sz + sz * sx;
            }
        }
    }
    return cnt;
}

__device__ inline uint32_t emitSynNode(BVH4Node* __restrict__ nodes, int syn_idx, int cnt,
                                       const uint32_t list[4], const float lox[4], const float hix[4],
                                       const float loy[4], const float hiy[4], const float loz[4], const float hiz[4]) {
    BVH4Node syn{};
    float sx0[4], sx1[4], sy0[4], sy1[4], sz0[4], sz1[4];
    uint32_t sc[4];
    for (int j = 0; j < 4; j++) {
        if (j < cnt) {
            sx0[j] = lox[j]; sx1[j] = hix[j];
            sy0[j] = loy[j]; sy1[j] = hiy[j];
            sz0[j] = loz[j]; sz1[j] = hiz[j];
            sc[j] = list[j];
        } else {
            sx0[j] = sy0[j] = sz0[j] = 1e37f;
            sx1[j] = sy1[j] = sz1[j] = 1e37f;
            sc[j] = 0x7fffffffu;
        }
    }
    syn.lox = make_float4(sx0[0], sx0[1], sx0[2], sx0[3]);
    syn.hix = make_float4(sx1[0], sx1[1], sx1[2], sx1[3]);
    syn.loy = make_float4(sy0[0], sy0[1], sy0[2], sy0[3]);
    syn.hiy = make_float4(sy1[0], sy1[1], sy1[2], sy1[3]);
    syn.loz = make_float4(sz0[0], sz0[1], sz0[2], sz0[3]);
    syn.hiz = make_float4(sz1[0], sz1[1], sz1[2], sz1[3]);
    syn.child = make_uint4(sc[0], sc[1], sc[2], sc[3]);
    syn.pad = make_uint4(0, 0, 0, 0);
    nodes[syn_idx] = syn;
    return uint32_t(syn_idx);
}


__device__ inline int expandBox4Depth2(float3 qlo, float3 qhi, BVH4Node* __restrict__ nodes,
                                       uint32_t root_ref, int* __restrict__ bvh4_int_cnt_ptr, uint32_t& out_entry) {
    uint32_t list[4];
    float lox[4], hix[4], loy[4], hiy[4], loz[4], hiz[4];
    int cnt = expandBox4(qlo, qhi, nodes, root_ref, list, lox, hix, loy, hiy, loz, hiz);
    if (cnt == 0) { out_entry = 0x7fffffffu; return 0; }
    int out_cnt = 0;
    uint32_t out_list[4];
    float olx[4], ohx[4], oly[4], ohy[4], olz[4], ohz[4];
    for (int j = 0; j < cnt; j++) {
        if (list[j] & 0x80000000u) {
            out_list[out_cnt] = list[j];
            olx[out_cnt] = lox[j]; ohx[out_cnt] = hix[j];
            oly[out_cnt] = loy[j]; ohy[out_cnt] = hiy[j];
            olz[out_cnt] = loz[j]; ohz[out_cnt] = hiz[j];
            out_cnt++;
            continue;
        }
        uint32_t sub_list[4];
        float slx[4], shx[4], sly[4], shy[4], slz[4], shz[4];
        int sc = expandBox4(qlo, qhi, nodes, list[j], sub_list, slx, shx, sly, shy, slz, shz);
        if (sc == 0) continue;
        if (sc == 1) {
            out_list[out_cnt] = sub_list[0];
            olx[out_cnt] = slx[0]; ohx[out_cnt] = shx[0];
            oly[out_cnt] = sly[0]; ohy[out_cnt] = shy[0];
            olz[out_cnt] = slz[0]; ohz[out_cnt] = shz[0];
            out_cnt++;
        } else {
            int syn_idx = atomicAdd(bvh4_int_cnt_ptr, 1);
            out_list[out_cnt] = emitSynNode(nodes, syn_idx, sc, sub_list, slx, shx, sly, shy, slz, shz);
            float ux0 = 1e30f, ux1 = -1e30f, uy0 = 1e30f, uy1 = -1e30f, uz0 = 1e30f, uz1 = -1e30f;
            for (int k = 0; k < sc; k++) {
                ux0 = fminf(ux0, slx[k]); ux1 = fmaxf(ux1, shx[k]);
                uy0 = fminf(uy0, sly[k]); uy1 = fmaxf(uy1, shy[k]);
                uz0 = fminf(uz0, slz[k]); uz1 = fmaxf(uz1, shz[k]);
            }
            olx[out_cnt] = ux0; ohx[out_cnt] = ux1;
            oly[out_cnt] = uy0; ohy[out_cnt] = uy1;
            olz[out_cnt] = uz0; ohz[out_cnt] = uz1;
            out_cnt++;
        }
    }
    if (out_cnt == 0) { out_entry = 0x7fffffffu; return 0; }
    if (out_cnt == 1) { out_entry = out_list[0]; return 1; }
    int syn_root = atomicAdd(bvh4_int_cnt_ptr, 1);
    out_entry = emitSynNode(nodes, syn_root, out_cnt, out_list, olx, ohx, oly, ohy, olz, ohz);
    return out_cnt;
}

__global__ void kBuildAOCellNodes(float ao_radius, BVH4Node* __restrict__ nodes,
                                  const uint32_t* __restrict__ root_ref_ptr,
                                  int* __restrict__ bvh4_int_cnt_ptr, uint32_t* __restrict__ cell_entry) {
    int cid = blockIdx.x * blockDim.x + threadIdx.x;
    if (cid >= AO_CELLS) return;

    uint32_t root_ref = *root_ref_ptr;
    if (root_ref & 0x80000000u) { cell_entry[cid] = root_ref; return; }

    int cz = cid / (AO_GX * AO_GY);
    int rem = cid - cz * (AO_GX * AO_GY);
    int cy = rem / AO_GX;
    int cx = rem - cy * AO_GX;
    float dx = 1.0f / c_grid.ao_inv.x, dy = 1.0f / c_grid.ao_inv.y, dz = 1.0f / c_grid.ao_inv.z;
    float rpad = ao_radius + 0.005f;
    float3 qlo = make_float3(c_grid.ao_lo.x + cx * dx - rpad, c_grid.ao_lo.y + cy * dy - rpad, c_grid.ao_lo.z + cz * dz - rpad);
    float3 qhi = make_float3(c_grid.ao_lo.x + (cx + 1) * dx + rpad, c_grid.ao_lo.y + (cy + 1) * dy + rpad, c_grid.ao_lo.z + (cz + 1) * dz + rpad);

    uint32_t entry = 0x7fffffffu;
    expandBox4Depth2(qlo, qhi, nodes, root_ref, bvh4_int_cnt_ptr, entry);
    cell_entry[cid] = entry;
}

__device__ inline bool shBoxOverlap(float3 qlo, float3 qhi, float lx, float hx, float ly, float hy, float lz, float hz) {
    float3 lu = c_grid.sh_lu, lv = c_grid.sh_lv, lw = c_grid.sh_lw;
    float bu0 = (lu.x >= 0.0f ? lx : hx) * lu.x + (lu.y >= 0.0f ? ly : hy) * lu.y + (lu.z >= 0.0f ? lz : hz) * lu.z;
    float bu1 = (lu.x >= 0.0f ? hx : lx) * lu.x + (lu.y >= 0.0f ? hy : ly) * lu.y + (lu.z >= 0.0f ? hz : lz) * lu.z;
    if (bu1 < qlo.x || bu0 > qhi.x) return false;
    float bv0 = (lv.x >= 0.0f ? lx : hx) * lv.x + (lv.y >= 0.0f ? ly : hy) * lv.y + (lv.z >= 0.0f ? lz : hz) * lv.z;
    float bv1 = (lv.x >= 0.0f ? hx : lx) * lv.x + (lv.y >= 0.0f ? hy : ly) * lv.y + (lv.z >= 0.0f ? hz : lz) * lv.z;
    if (bv1 < qlo.y || bv0 > qhi.y) return false;
    float bw1 = (lw.x >= 0.0f ? hx : lx) * lw.x + (lw.y >= 0.0f ? hy : ly) * lw.y + (lw.z >= 0.0f ? hz : lz) * lw.z;
    return bw1 >= qlo.z;
}


__device__ inline int expandShBox4(float3 qlo, float3 qhi, const BVH4Node* __restrict__ nodes,
                                   uint32_t start_node,
                                   uint32_t list[4], float lox[4], float hix[4],
                                   float loy[4], float hiy[4], float loz[4], float hiz[4]) {
    float area[4];
    int cnt = 1;
    list[0] = start_node;
    lox[0] = loy[0] = loz[0] = -1e30f; hix[0] = hiy[0] = hiz[0] = 1e30f;
    area[0] = 1e30f;

    for (int iter = 0; iter < 64; iter++) {
        int best_idx = -1;
        float best_a = -1.0f;
        uint32_t best_ov = 0;
        bool did_prune = false;
        for (int idx = 0; idx < cnt; idx++) {
            uint32_t u = list[idx];
            if (u & 0x80000000u) continue;
            const BVH4Node& nd = nodes[u];
            uint32_t ov = 0;
            if (nd.child.x != 0x7fffffffu && shBoxOverlap(qlo, qhi, nd.lox.x, nd.hix.x, nd.loy.x, nd.hiy.x, nd.loz.x, nd.hiz.x)) ov |= 1u;
            if (nd.child.y != 0x7fffffffu && shBoxOverlap(qlo, qhi, nd.lox.y, nd.hix.y, nd.loy.y, nd.hiy.y, nd.loz.y, nd.hiz.y)) ov |= 2u;
            if (nd.child.z != 0x7fffffffu && shBoxOverlap(qlo, qhi, nd.lox.z, nd.hix.z, nd.loy.z, nd.hiy.z, nd.loz.z, nd.hiz.z)) ov |= 4u;
            if (nd.child.w != 0x7fffffffu && shBoxOverlap(qlo, qhi, nd.lox.w, nd.hix.w, nd.loy.w, nd.hiy.w, nd.loz.w, nd.hiz.w)) ov |= 8u;
            int pop = __popc(ov);
            if (pop == 0) {
                cnt--;
                if (idx != cnt) {
                    list[idx] = list[cnt]; lox[idx] = lox[cnt]; hix[idx] = hix[cnt];
                    loy[idx] = loy[cnt]; hiy[idx] = hiy[cnt]; loz[idx] = loz[cnt]; hiz[idx] = hiz[cnt];
                    area[idx] = area[cnt];
                }
                did_prune = true;
                break;
            }
            if (cnt - 1 + pop <= 4 && area[idx] > best_a) {
                best_a = area[idx];
                best_idx = idx;
                best_ov = ov;
            }
        }
        if (did_prune) continue;
        if (best_idx < 0) break;

        uint32_t u = list[best_idx];
        const BVH4Node& nd = nodes[u];
        uint32_t ch[4] = {nd.child.x, nd.child.y, nd.child.z, nd.child.w};
        float clx[4] = {nd.lox.x, nd.lox.y, nd.lox.z, nd.lox.w};
        float chx[4] = {nd.hix.x, nd.hix.y, nd.hix.z, nd.hix.w};
        float cly[4] = {nd.loy.x, nd.loy.y, nd.loy.z, nd.loy.w};
        float chy[4] = {nd.hiy.x, nd.hiy.y, nd.hiy.z, nd.hiy.w};
        float clz[4] = {nd.loz.x, nd.loz.y, nd.loz.z, nd.loz.w};
        float chz[4] = {nd.hiz.x, nd.hiz.y, nd.hiz.z, nd.hiz.w};

        bool first = true;
        for (int b = 0; b < 4; b++) {
            if ((best_ov >> b) & 1u) {
                int dst = first ? best_idx : cnt++;
                first = false;
                list[dst] = ch[b];
                lox[dst] = clx[b]; hix[dst] = chx[b];
                loy[dst] = cly[b]; hiy[dst] = chy[b];
                loz[dst] = clz[b]; hiz[dst] = chz[b];
                float sx = chx[b] - clx[b], sy = chy[b] - cly[b], sz = chz[b] - clz[b];
                area[dst] = sx * sy + sy * sz + sz * sx;
            }
        }
    }
    return cnt;
}

__global__ void kBuildShadowCellNodes(BVH4Node* __restrict__ nodes, const uint32_t* __restrict__ root_ref_ptr,
                                      int* __restrict__ bvh4_int_cnt_ptr, uint32_t* __restrict__ sh_entry) {
    int cid = blockIdx.x * blockDim.x + threadIdx.x;
    if (cid >= SH_CELLS) return;

    uint32_t root_ref = *root_ref_ptr;
    if (root_ref & 0x80000000u) { sh_entry[cid] = root_ref; return; }

    int cw = cid / (SH_GX * SH_GY);
    int rem = cid - cw * (SH_GX * SH_GY);
    int cv = rem / SH_GX;
    int cu = rem - cv * SH_GX;
    float du = 1.0f / c_grid.sh_inv.x, dv = 1.0f / c_grid.sh_inv.y, dw = 1.0f / c_grid.sh_inv.z;
    float pad = 0.005f;
    float3 qlo = make_float3(c_grid.sh_lo.x + cu * du - pad, c_grid.sh_lo.y + cv * dv - pad, c_grid.sh_lo.z + cw * dw - pad);
    float3 qhi = make_float3(c_grid.sh_lo.x + (cu + 1) * du + pad, c_grid.sh_lo.y + (cv + 1) * dv + pad, 1e30f);

    uint32_t list[4];
    float lox[4], hix[4], loy[4], hiy[4], loz[4], hiz[4];
    int cnt = expandShBox4(qlo, qhi, nodes, root_ref, list, lox, hix, loy, hiy, loz, hiz);
    if (cnt == 0) { sh_entry[cid] = 0x7fffffffu; return; }
    int out_cnt = 0;
    uint32_t out_list[4];
    float olx[4], ohx[4], oly[4], ohy[4], olz[4], ohz[4];
    for (int j = 0; j < cnt; j++) {
        if (list[j] & 0x80000000u) {
            out_list[out_cnt] = list[j];
            olx[out_cnt] = lox[j]; ohx[out_cnt] = hix[j];
            oly[out_cnt] = loy[j]; ohy[out_cnt] = hiy[j];
            olz[out_cnt] = loz[j]; ohz[out_cnt] = hiz[j];
            out_cnt++;
            continue;
        }
        uint32_t sub_list[4];
        float slx[4], shx[4], sly[4], shy[4], slz[4], shz[4];
        int sc = expandShBox4(qlo, qhi, nodes, list[j], sub_list, slx, shx, sly, shy, slz, shz);
        if (sc == 0) continue;
        if (sc == 1) {
            out_list[out_cnt] = sub_list[0];
            olx[out_cnt] = slx[0]; ohx[out_cnt] = shx[0];
            oly[out_cnt] = sly[0]; ohy[out_cnt] = shy[0];
            olz[out_cnt] = slz[0]; ohz[out_cnt] = shz[0];
            out_cnt++;
        } else {
            int syn_idx = atomicAdd(bvh4_int_cnt_ptr, 1);
            out_list[out_cnt] = emitSynNode(nodes, syn_idx, sc, sub_list, slx, shx, sly, shy, slz, shz);
            float ux0 = 1e30f, ux1 = -1e30f, uy0 = 1e30f, uy1 = -1e30f, uz0 = 1e30f, uz1 = -1e30f;
            for (int k = 0; k < sc; k++) {
                ux0 = fminf(ux0, slx[k]); ux1 = fmaxf(ux1, shx[k]);
                uy0 = fminf(uy0, sly[k]); uy1 = fmaxf(uy1, shy[k]);
                uz0 = fminf(uz0, slz[k]); uz1 = fmaxf(uz1, shz[k]);
            }
            olx[out_cnt] = ux0; ohx[out_cnt] = ux1;
            oly[out_cnt] = uy0; ohy[out_cnt] = uy1;
            olz[out_cnt] = uz0; ohz[out_cnt] = uz1;
            out_cnt++;
        }
    }
    if (out_cnt == 0) { sh_entry[cid] = 0x7fffffffu; return; }
    if (out_cnt == 1) { sh_entry[cid] = out_list[0]; return; }
    int syn_root = atomicAdd(bvh4_int_cnt_ptr, 1);
    sh_entry[cid] = emitSynNode(nodes, syn_root, out_cnt, out_list, olx, ohx, oly, ohy, olz, ohz);
}


__global__ void __launch_bounds__(BLOCK_THREADS, 10)
kShadeShadowAndAO1(RenderParams rp, int depth, int total, const BVH4Node* __restrict__ nodes, const TriGeom* __restrict__ geom,
                   const ShadowTri* __restrict__ stris, const TriMat* __restrict__ mat,
                   const uint32_t* __restrict__ sh_cell_entry, const uint32_t* __restrict__ ao_cell_entry,
                   const int* __restrict__ diff_rays, const float* __restrict__ hit_ts, const int* __restrict__ hit_ids,
                   const BounceItem* __restrict__ bounce_in_q, const int* __restrict__ shadow_hint,
                   int* __restrict__ counters, uint32_t* __restrict__ g_spill, long long chunk_off, float* __restrict__ out) {
    if (total <= 0) return;

    __shared__ uint32_t s_stack[SH_STACK][BLOCK_THREADS];
    int lane = threadIdx.x & 31;
    int n_warps = (total + 31) >> 5;

    while (true) {
        int warp_id = 0;
        if (lane == 0) warp_id = atomicAdd(&counters[6], 1);
        warp_id = __shfl_sync(0xffffffff, warp_id, 0);
        if (warp_id >= n_warps) break;

        int i = (warp_id << 5) + lane;
        int pixel = -1;
        float br = 0.0f, bg = 0.0f, bb = 0.0f;

        if (i < total) {
            int src = diff_rays[i];
            int hit_id = hit_ids[src];
            float hit_t = hit_ts[src];
            int sid = 0;
            float3 ro, rd;
            float through = 1.0f;
            int t4_sh = 0;

            if (depth == 0) {
                uint32_t pt = fastDivU32(uint32_t(chunk_off + (long long)src), c_grid.spp_m, c_grid.spp_sh);
                t4_sh = int(pt >> 2);
                decodePrimaryRay(rp, chunk_off + (long long)src, pixel, sid, rd);
                ro = rp.eye;
            } else {
                BounceItem bi = bounce_in_q[src];
                uint32_t ps = __float_as_uint(bi.o_ps.w);
                pixel = int(ps >> 9);
                sid = int(ps & 511u);
                ro = make_float3(bi.o_ps.x, bi.o_ps.y, bi.o_ps.z);
                rd = make_float3(bi.d_thr.x, bi.d_thr.y, bi.d_thr.z);
                through = bi.d_thr.w;
            }

            float3 n = loadHitNormal(geom[hit_id], rd);
            float3 p = add3(add3(ro, mul3(rd, hit_t)), mul3(n, 0.001f));
            float contrib = 0.08f;

            float cosine = fmaxf(0.0f, dot3(n, rp.unit_light));
            if (cosine > 0.0f) {
                bool blocked = false;
                if (shadow_hint != nullptr) {
                    int sh = shadow_hint[t4_sh];
                    if (sh >= 0) {
                        if (intersectShadowTri(stris[sh], p)) blocked = true;
                    }
                }
                if (!blocked) {
                    float up = dot3(p, c_grid.sh_lu), vp = dot3(p, c_grid.sh_lv), wp = dot3(p, c_grid.sh_lw);
                    int cu = max(0, min(SH_GX - 1, int(floorf(fmaf(up, c_grid.sh_inv.x, c_grid.sh_bias.x)))));
                    int cv = max(0, min(SH_GY - 1, int(floorf(fmaf(vp, c_grid.sh_inv.y, c_grid.sh_bias.y)))));
                    int cw = max(0, min(SH_GZ - 1, int(floorf(fmaf(wp, c_grid.sh_inv.z, c_grid.sh_bias.z)))));
                    uint32_t sentry = sh_cell_entry[(cw * SH_GY + cv) * SH_GX + cu];
                    float3 oid = make_float3(p.x * rp.light_inv_d.x, p.y * rp.light_inv_d.y, p.z * rp.light_inv_d.z);
                    blocked = (traceBlocked4ShSigned(nodes, stris, sentry, p, rp.light_inv_d, oid, rp.light_neg, s_stack, g_spill) >= 0);
                }
                if (!blocked) contrib += 0.72f * cosine;
            }

            uint32_t base_key = rp.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu + uint32_t(depth) * 0xc2b2ae35u;
            float3 d = sampleAOHeli(n, base_key);
            float3 id = precomputeInvDir(d);
            float3 oid_ao = make_float3(p.x * id.x, p.y * id.y, p.z * id.z);
            int cx = max(0, min(AO_GX - 1, int(floorf(fmaf(p.x, c_grid.ao_inv.x, c_grid.ao_bias.x)))));
            int cy = max(0, min(AO_GY - 1, int(floorf(fmaf(p.y, c_grid.ao_inv.y, c_grid.ao_bias.y)))));
            int cz = max(0, min(AO_GZ - 1, int(floorf(fmaf(p.z, c_grid.ao_inv.z, c_grid.ao_bias.z)))));
            uint32_t entry = ao_cell_entry[(cz * AO_GY + cy) * AO_GX + cx];
            if (traceBlocked4Gen(nodes, geom, entry, p, d, id, oid_ao, rp.ao_radius, s_stack, g_spill) < 0) {
                contrib += 0.20f;
            }

            TriMat m = mat[hit_id];
            float cw = through * (1.0f - m.mirror) * rp.inv_spp * contrib;
            br = cw * m.r;
            bg = cw * m.g;
            bb = cw * m.b;
        }
        warpReducePixelAdd(pixel, br, bg, bb, out);
    }
}

__global__ void __launch_bounds__(BLOCK_THREADS, 10)
kAOTraceDirect(RenderParams rp, int depth, int n_diff, const BVH4Node* __restrict__ nodes, const TriGeom* __restrict__ geom,
               const TriMat* __restrict__ mat, const uint32_t* __restrict__ ao_cell_entry,
               const int* __restrict__ diff_rays, const float* __restrict__ hit_ts, const int* __restrict__ hit_ids,
               const BounceItem* __restrict__ bounce_in_q, int* __restrict__ counters, uint32_t* __restrict__ g_spill,
               long long chunk_off, float* __restrict__ out) {
    if (n_diff <= 0 || rp.ao <= 0) return;

    __shared__ uint32_t s_stack[SH_STACK][BLOCK_THREADS];
    int lane = threadIdx.x & 31;
    long long total_ao = (rp.ao == 1) ? (long long)n_diff : ((long long)n_diff * rp.ao);
    int n_warps = int((total_ao + 31) >> 5);

    while (true) {
        int warp_id = 0;
        if (lane == 0) warp_id = atomicAdd(&counters[7], 1);
        warp_id = __shfl_sync(0xffffffff, warp_id, 0);
        if (warp_id >= n_warps) break;

        long long my_slot = ((long long)warp_id << 5) + lane;
        int pixel = -1;
        float ar = 0.0f, ag = 0.0f, ab = 0.0f;
        bool unblocked = false;

        if (my_slot < total_ao) {
            int ray_i = (rp.ao == 1) ? int(my_slot) : int(fastDivU32(uint32_t(my_slot), c_grid.ao_m, c_grid.ao_sh));
            int a = (rp.ao == 1) ? 0 : int(my_slot - (long long)ray_i * rp.ao);
            int src = diff_rays[ray_i];
            int hit_id = hit_ids[src];
            float hit_t = hit_ts[src];
            int sid = 0;
            float3 ro, rd;
            float through = 1.0f;

            if (depth == 0) {
                decodePrimaryRay(rp, chunk_off + (long long)src, pixel, sid, rd);
                ro = rp.eye;
            } else {
                BounceItem bi = bounce_in_q[src];
                uint32_t ps = __float_as_uint(bi.o_ps.w);
                pixel = int(ps >> 9);
                sid = int(ps & 511u);
                ro = make_float3(bi.o_ps.x, bi.o_ps.y, bi.o_ps.z);
                rd = make_float3(bi.d_thr.x, bi.d_thr.y, bi.d_thr.z);
                through = bi.d_thr.w;
            }

            float3 n = loadHitNormal(geom[hit_id], rd);
            float3 o = add3(add3(ro, mul3(rd, hit_t)), mul3(n, 0.001f));
            uint32_t base_key = rp.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu + uint32_t(depth) * 0xc2b2ae35u;
            float3 d = sampleAOHeli(n, base_key + uint32_t(a) * 0x27d4eb2du);
            float3 id = precomputeInvDir(d);
            float3 oid = make_float3(o.x * id.x, o.y * id.y, o.z * id.z);
            int cx = max(0, min(AO_GX - 1, int(floorf(fmaf(o.x, c_grid.ao_inv.x, c_grid.ao_bias.x)))));
            int cy = max(0, min(AO_GY - 1, int(floorf(fmaf(o.y, c_grid.ao_inv.y, c_grid.ao_bias.y)))));
            int cz = max(0, min(AO_GZ - 1, int(floorf(fmaf(o.z, c_grid.ao_inv.z, c_grid.ao_bias.z)))));
            uint32_t entry = ao_cell_entry[(cz * AO_GY + cy) * AO_GX + cx];
            unblocked = (traceBlocked4Gen(nodes, geom, entry, o, d, id, oid, rp.ao_radius, s_stack, g_spill) < 0);
            if (unblocked) {
                TriMat m = mat[hit_id];
                float ca = through * (1.0f - m.mirror) * rp.inv_spp * (0.20f / float(rp.ao));
                ar = ca * m.r; ag = ca * m.g; ab = ca * m.b;
            }
        }

        if (__any_sync(0xffffffff, unblocked)) {
            warpReducePixelAdd(unblocked ? pixel : -1,
                               unblocked ? ar : 0.0f,
                               unblocked ? ag : 0.0f,
                               unblocked ? ab : 0.0f, out);
        }
    }
}

} // namespace

static int queryResidentBlocks(const void* kernel) {
    int bpsm = 0;
    ck(cudaOccupancyMaxActiveBlocksPerMultiprocessor(&bpsm, kernel, BLOCK_THREADS, 0));
    return std::min(g_max_blocks, std::max(1, g_num_sms * std::max(1, bpsm)));
}

void init(int max_triangles, int max_pixels, int max_samples) {
    (void)max_samples;
    int mt = std::max(2, max_triangles);
    int mr = (mt <= 1048000) ? std::min(1048000, mt + std::max(64, mt / 3)) : mt;
    g_cap_tris = mt;
    g_cap_refs = mr;

    ck(cudaMalloc(&d_tris_in, size_t(mt) * sizeof(Triangle)));
    ck(cudaMallocHost(&h_cnt_pinned, 32 * sizeof(int)));

    g_prof_env = (std::getenv("RT_PROF") != nullptr);
    int dev = 0;
    ck(cudaGetDevice(&dev));
    ck(cudaDeviceGetAttribute(&g_num_sms, cudaDevAttrMultiProcessorCount, dev));
    g_max_blocks = g_num_sms * 12;
        ck(cudaFuncSetAttribute((const void*)kPrimaryTrace, cudaFuncAttributePreferredSharedMemoryCarveout, 65));
    ck(cudaFuncSetAttribute((const void*)kBounceTrace, cudaFuncAttributePreferredSharedMemoryCarveout, 65));
    ck(cudaFuncSetAttribute((const void*)kShadeAndShadow, cudaFuncAttributePreferredSharedMemoryCarveout, 65));
    ck(cudaFuncSetAttribute((const void*)kAOTraceDirect, cudaFuncAttributePreferredSharedMemoryCarveout, 65));
    ck(cudaFuncSetAttribute((const void*)kShadeShadowAndAO1, cudaFuncAttributePreferredSharedMemoryCarveout, 65));
    g_blk_prim   = queryResidentBlocks((const void*)kPrimaryTrace);
    g_blk_bounce = queryResidentBlocks((const void*)kBounceTrace);
    g_blk_shadow = queryResidentBlocks((const void*)kShadeAndShadow);
    g_blk_ao     = queryResidentBlocks((const void*)kAOTraceDirect);
    g_blk_fused  = queryResidentBlocks((const void*)kShadeShadowAndAO1);

    ck(cudaMalloc(&d_tri_geom, size_t(mr) * sizeof(TriGeom)));
    ck(cudaMalloc(&d_eye_tris, size_t(mr) * sizeof(EyeTri)));
    ck(cudaMalloc(&d_sh_tris, size_t(mr) * sizeof(ShadowTri)));
    ck(cudaMalloc(&d_tri_mat, size_t(mr) * sizeof(TriMat)));
    ck(cudaMalloc(&d_bvh4_nodes, (size_t(mr) + size_t(AO_SLOTS) * 5 + size_t(SH_CELLS) * 5 + 1024) * sizeof(BVH4Node)));
    ck(cudaMalloc(&d_ao_cell_entry, AO_SLOTS * sizeof(uint32_t)));
    ck(cudaMalloc(&d_sh_cell_entry, SH_CELLS * sizeof(uint32_t)));
    ck(cudaStreamCreate(&s_bnc_stream));
    ck(cudaEventCreateWithFlags(&ev_pack_d0, cudaEventDisableTiming));
    ck(cudaEventCreateWithFlags(&ev_bnc_ready, cudaEventDisableTiming));
    size_t spill_threads = size_t(g_max_blocks) * BLOCK_THREADS;
    ck(cudaMalloc(&d_spill, spill_threads * SPILL_STRIDE * sizeof(uint32_t)));

    g_cap_pixels = std::max(1, max_pixels);
    g_cap_tiles4 = std::max(64, (g_cap_pixels + 3) / 4);
    ck(cudaMalloc(&d_hint_tri, size_t(g_cap_pixels) * sizeof(int)));
    ck(cudaMalloc(&d_shadow_hint, size_t(g_cap_pixels) * sizeof(int)));
    ck(cudaMalloc(&d_tile_mode, size_t(g_cap_tiles4) * sizeof(int)));
    ck(cudaMalloc(&d_tile_entry, size_t(g_cap_tiles4) * sizeof(uint32_t)));
    ck(cudaMalloc(&d_tile_tris, size_t(g_cap_tiles4) * MAX_TILE_TRIS * sizeof(uint32_t)));

    ck(cudaMalloc(&d_hit_t, size_t(CHUNK_SAMPLES) * sizeof(float)));
    ck(cudaMalloc(&d_hit_id, size_t(CHUNK_SAMPLES) * sizeof(int)));
    ck(cudaMalloc(&d_diff_rays, size_t(CHUNK_SAMPLES) * sizeof(int)));
    ck(cudaMalloc(&d_bounce_src, size_t(CHUNK_SAMPLES) * sizeof(int)));
    ck(cudaMalloc(&d_warp_diff_mask, size_t(NUM_WARPS_MAX) * sizeof(uint32_t)));
    ck(cudaMalloc(&d_warp_bounce_mask, size_t(NUM_WARPS_MAX) * sizeof(uint32_t)));
    ck(cudaMalloc(&d_warp_diff_off, size_t(NUM_WARPS_MAX) * sizeof(int)));
    ck(cudaMalloc(&d_warp_bnc_off, size_t(NUM_WARPS_MAX) * sizeof(int)));
    ck(cudaMalloc(&d_pack_blk, (4 * PACK_BLOCKS) * sizeof(int)));
    ck(cudaMalloc(&d_bounce_a, size_t(CHUNK_SAMPLES) * sizeof(BounceItem)));
    ck(cudaMalloc(&d_bounce_b, size_t(CHUNK_SAMPLES) * sizeof(BounceItem)));

    ck(cudaMalloc(&d_scene_vbox, 6 * sizeof(int)));
    ck(cudaMalloc(&d_ref_lo, size_t(mr) * sizeof(float4)));
    ck(cudaMalloc(&d_ref_hi, size_t(mr) * sizeof(float4)));
    ck(cudaMalloc(&d_ref_tri, size_t(mr) * sizeof(int)));
    ck(cudaMalloc(&d_morton_a, size_t(mr) * sizeof(uint64_t)));
    ck(cudaMalloc(&d_morton_b, size_t(mr) * sizeof(uint64_t)));
    ck(cudaMalloc(&d_idx_a, size_t(mr) * sizeof(int)));
    ck(cudaMalloc(&d_idx_b, size_t(mr) * sizeof(int)));

    ck(cudaMalloc(&d_left, size_t(mr) * sizeof(int)));
    ck(cudaMalloc(&d_right, size_t(mr) * sizeof(int)));
    ck(cudaMalloc(&d_parent, (2 * size_t(mr) + 1) * sizeof(int)));
    ck(cudaMalloc(&d_visits, size_t(mr) * sizeof(int)));
    ck(cudaMalloc(&d_bmin, (2 * size_t(mr) + 1) * sizeof(float4)));
    ck(cudaMalloc(&d_bmax, (2 * size_t(mr) + 1) * sizeof(float4)));
    ck(cudaMalloc(&d_tri_cnt, (2 * size_t(mr) + 1) * sizeof(int)));
    ck(cudaMalloc(&d_dp_cost, (2 * size_t(mr) + 1) * sizeof(float4)));
    ck(cudaMalloc(&d_dp_choice, (2 * size_t(mr) + 1) * sizeof(uchar4)));

    ck(cudaMalloc(&d_q_a, size_t(mr) * sizeof(QueueItem)));
    ck(cudaMalloc(&d_q_b, size_t(mr) * sizeof(QueueItem)));
    ck(cudaMalloc(&d_counters, 32 * sizeof(int)));
    ck(cudaMalloc(&d_root_ref, sizeof(uint32_t)));

    size_t sort_bytes = 0;
    cub::DeviceRadixSort::SortPairs(nullptr, sort_bytes, d_morton_a, d_morton_b, d_idx_a, d_idx_b, mr);
    g_cub_temp_bytes = std::max(size_t(1024), sort_bytes);
    ck(cudaMalloc(&d_cub_temp, g_cub_temp_bytes));
}

void render(const Scene& s, float* out) {
    PhaseTimers pt;
    bool prof = (s.width == 1920) && g_prof_env;
    cudaEvent_t e0, e1;
    if (prof) { cudaEventCreate(&e0); cudaEventCreate(&e1); cudaEventRecord(e0); }
    int N = s.triangle_count;
    size_t tris_bytes = size_t(N) * sizeof(Triangle);
    ck(cudaMemcpyAsync(d_tris_in, s.triangles, tris_bytes, cudaMemcpyHostToDevice));

    size_t out_bytes = size_t(s.width) * s.height * 3 * sizeof(float);
    ck(cudaMemsetAsync(out, 0, out_bytes));

    if (prof) { cudaEventRecord(e1); pt.h2d += ev_ms(e0, e1); cudaEventRecord(e0); }
    int h_tri_used_outer = 1;
    int h_vb_cached[6] = {0, 0, 0, 0, 0, 0};
    if (N == 1) {
        kSingleTriInit<<<1, 1>>>(d_tris_in, d_tri_geom, d_tri_mat, d_root_ref);
    } else {
        int init_vbox[6] = {0x7fffffff, 0x7fffffff, 0x7fffffff, int(0x80000000u), int(0x80000000u), int(0x80000000u)};
        ck(cudaMemcpyAsync(d_scene_vbox, init_vbox, sizeof(init_vbox), cudaMemcpyHostToDevice));
        ck(cudaMemsetAsync(&d_counters[10], 0, 2 * sizeof(int)));

        int cbox_blocks = std::min(512, (N + 255) / 256);
        kComputeVertexBounds<<<cbox_blocks, 256>>>(d_tris_in, N, d_scene_vbox);

        int extra_budget = std::max(0, std::min(g_cap_refs - N, N / 3));
        int n_blocks = (N + 255) / 256;
        kPreSplitEmit<<<n_blocks, 256>>>(d_tris_in, N, d_scene_vbox, extra_budget, d_ref_lo, d_ref_hi, d_ref_tri, d_counters);
        ck(cudaMemcpyAsync(h_cnt_pinned + 8, d_scene_vbox, 6 * sizeof(int), cudaMemcpyDeviceToHost));
        ck(cudaMemcpy(h_cnt_pinned, &d_counters[11], sizeof(int), cudaMemcpyDeviceToHost));
        int R = h_cnt_pinned[0];
        for (int k = 0; k < 6; k++) h_vb_cached[k] = h_cnt_pinned[8 + k];

        int r_blocks = (R + 255) / 256;
        kComputeMortonRefs<<<r_blocks, 256>>>(d_ref_lo, d_ref_hi, R, d_scene_vbox, d_morton_a, d_idx_a);

        size_t temp_bytes = g_cub_temp_bytes;
        cub::DeviceRadixSort::SortPairs(d_cub_temp, temp_bytes, d_morton_a, d_morton_b, d_idx_a, d_idx_b, R, 0, 63);

        int int_blocks = (R - 1 + 255) / 256;
        kBuildKarras<<<int_blocks, 256>>>(d_morton_b, R, d_left, d_right, d_parent);

        ck(cudaMemsetAsync(d_visits, 0, size_t(R - 1) * sizeof(int)));
        kInitLeavesAndRefitRefs<<<r_blocks, 256>>>(d_ref_lo, d_ref_hi, d_idx_b, R, d_left, d_right, d_parent, d_visits, d_bmin, d_bmax);

        for (int pass = 0; pass < 3; pass++) {
            ck(cudaMemsetAsync(d_visits, 0, size_t(R - 1) * sizeof(int)));
            kTreeletOptimize<<<r_blocks, 256>>>(R, d_left, d_right, d_parent, d_visits, d_bmin, d_bmax);
        }

        ck(cudaMemsetAsync(d_visits, 0, size_t(R - 1) * sizeof(int)));
        kBuildBVH4DP<<<r_blocks, 256>>>(R, d_left, d_right, d_parent, d_visits, d_bmin, d_tri_cnt, d_dp_cost, d_dp_choice);

        kPackBVH4Top6<<<1, 256>>>(R, d_left, d_right, d_bmin, d_bmax, d_tri_cnt, d_dp_choice,
                                  d_idx_b, d_ref_tri, d_tris_in, d_bvh4_nodes, d_tri_geom, d_tri_mat,
                                  d_q_a, d_q_b, d_counters, d_root_ref);
        ck(cudaMemcpyAsync(h_cnt_pinned + 14, &d_counters[13], sizeof(int), cudaMemcpyDeviceToHost));
        ck(cudaMemcpy(h_cnt_pinned, &d_counters[0], 3 * sizeof(int), cudaMemcpyDeviceToHost));
        int q_cnt = h_cnt_pinned[0];
        h_tri_used_outer = h_cnt_pinned[2];
        int parity = h_cnt_pinned[14];
        QueueItem* q_in = (parity & 1) ? d_q_b : d_q_a;
        QueueItem* q_out = (parity & 1) ? d_q_a : d_q_b;
        while (q_cnt > 0) {
            ck(cudaMemsetAsync(&d_counters[0], 0, sizeof(int)));
            int q_blocks = (q_cnt + 127) / 128;
            kPackBVH4Level<<<q_blocks, 128>>>(R, q_cnt, q_in, d_left, d_right, d_bmin, d_bmax, d_tri_cnt, d_dp_choice,
                                              d_idx_b, d_ref_tri, d_tris_in, d_bvh4_nodes, d_tri_geom, d_tri_mat, q_out, d_counters);
            ck(cudaMemcpy(h_cnt_pinned, &d_counters[0], 3 * sizeof(int), cudaMemcpyDeviceToHost));
            q_cnt = h_cnt_pinned[0];
            h_tri_used_outer = h_cnt_pinned[2];
            std::swap(q_in, q_out);
        }
    }

    if (prof) { cudaEventRecord(e1); pt.bvh += ev_ms(e0, e1); }
    RenderParams rp{};
    rp.width = s.width;
    rp.height = s.height;
    rp.spp = s.spp;
    rp.ao = s.ao;
    rp.max_depth = s.max_depth;
    rp.seed = s.seed;
    rp.ao_radius = s.ao_radius;
    rp.inv_width = 1.0f / float(s.width);
    rp.inv_height = 1.0f / float(s.height);
    rp.inv_spp = 1.0f / float(s.spp);
    rp.eye = make_float3(s.eye[0], s.eye[1], s.eye[2]);
    rp.u = make_float3(s.u[0], s.u[1], s.u[2]);
    rp.v = make_float3(s.v[0], s.v[1], s.v[2]);
    rp.w = make_float3(s.w[0], s.w[1], s.w[2]);
    float lnorm = 1.0f / std::sqrt(s.light[0] * s.light[0] + s.light[1] * s.light[1] + s.light[2] * s.light[2]);
    rp.unit_light = make_float3(s.light[0] * lnorm, s.light[1] * lnorm, s.light[2] * lnorm);
    rp.light_inv_d = make_float3(
        1.0f / (std::fabs(rp.unit_light.x) > 1e-18f ? rp.unit_light.x : 1e-18f),
        1.0f / (std::fabs(rp.unit_light.y) > 1e-18f ? rp.unit_light.y : 1e-18f),
        1.0f / (std::fabs(rp.unit_light.z) > 1e-18f ? rp.unit_light.z : 1e-18f)
    );
    rp.light_neg = (rp.light_inv_d.x < 0.0f ? 1u : 0u) |
                   (rp.light_inv_d.y < 0.0f ? 2u : 0u) |
                   (rp.light_inv_d.z < 0.0f ? 4u : 0u);
    rp.tiles4_x = (s.width + 1) >> 1;
    rp.tiles4_y = (s.height + 1) >> 1;
    rp.total_tiles4 = rp.tiles4_x * rp.tiles4_y;
    rp.use_tile_cache = (s.spp >= 4);

    if (prof) cudaEventRecord(e0);
    {
        float vlo[3] = {1e30f, 1e30f, 1e30f}, vhi[3] = {-1e30f, -1e30f, -1e30f};
        if (N == 1) {
            const Triangle& t = s.triangles[0];
            for (int k=0;k<3;k++){ vlo[k]=std::min({t.v0[k],t.v1[k],t.v2[k]}); vhi[k]=std::max({t.v0[k],t.v1[k],t.v2[k]}); }
        } else {
            const int* h_vb = h_vb_cached;
            auto o2f = [](int iv){ int b=(iv>=0)?iv:(iv^0x7fffffff); float f; std::memcpy(&f,&b,4); return f; };
            for (int k=0;k<3;k++){ vlo[k]=o2f(h_vb[k]); vhi[k]=o2f(h_vb[3+k]); }
        }
        GridConst hc{};
        hc.ao_lo = make_float3(vlo[0] - 0.01f, vlo[1] - 0.01f, vlo[2] - 0.01f);
        hc.ao_inv = make_float3(float(AO_GX)/std::max(1e-3f, vhi[0]-vlo[0]+0.02f),
                                float(AO_GY)/std::max(1e-3f, vhi[1]-vlo[1]+0.02f),
                                float(AO_GZ)/std::max(1e-3f, vhi[2]-vlo[2]+0.02f));
        float3 ax = (std::fabs(rp.unit_light.z) < 0.8f) ? make_float3(0.0f, 0.0f, 1.0f) : make_float3(0.0f, 1.0f, 0.0f);
        auto hc3 = [](float3 a, float3 b){ return make_float3(a.y*b.z-a.z*b.y, a.z*b.x-a.x*b.z, a.x*b.y-a.y*b.x); };
        auto hd3 = [](float3 a, float3 b){ return a.x*b.x + a.y*b.y + a.z*b.z; };
        float3 cvec = hc3(ax, rp.unit_light);
        float invc = 1.0f / std::sqrt(hd3(cvec, cvec));
        hc.sh_lu = make_float3(cvec.x * invc, cvec.y * invc, cvec.z * invc);
        hc.sh_lv = hc3(rp.unit_light, hc.sh_lu);
        hc.sh_lw = rp.unit_light;
        float umin=1e30f,umax=-1e30f,vmin=1e30f,vmax=-1e30f,wmin=1e30f,wmax=-1e30f;
        for (int m=0;m<8;m++){
            float3 cr = make_float3((m&1)?vhi[0]:vlo[0], (m&2)?vhi[1]:vlo[1], (m&4)?vhi[2]:vlo[2]);
            float uu=hd3(cr,hc.sh_lu), vv=hd3(cr,hc.sh_lv), ww=hd3(cr,hc.sh_lw);
            umin=std::min(umin,uu); umax=std::max(umax,uu);
            vmin=std::min(vmin,vv); vmax=std::max(vmax,vv);
            wmin=std::min(wmin,ww); wmax=std::max(wmax,ww);
        }
        hc.sh_lo = make_float3(umin - 0.05f, vmin - 0.05f, wmin - 0.05f);
        hc.sh_inv = make_float3(float(SH_GX)/std::max(1e-3f, umax-umin+0.1f),
                                float(SH_GY)/std::max(1e-3f, vmax-vmin+0.1f),
                                float(SH_GZ)/std::max(1e-3f, wmax-wmin+0.1f));
        hc.ao_bias = make_float3(-hc.ao_lo.x * hc.ao_inv.x, -hc.ao_lo.y * hc.ao_inv.y, -hc.ao_lo.z * hc.ao_inv.z);
        hc.sh_bias = make_float3(-hc.sh_lo.x * hc.sh_inv.x, -hc.sh_lo.y * hc.sh_inv.y, -hc.sh_lo.z * hc.sh_inv.z);
                auto makeDivU32 = [](uint32_t d, uint32_t& m, uint32_t& sh) {
            if (d <= 1u) { m = 0u; sh = 0u; return; }
            if ((d & (d - 1u)) == 0u) {
                m = 0u; sh = 0u; while ((1u << sh) < d) sh++; return;
            }
            uint32_t l = 1u; while ((1ULL << l) < d) l++;
            uint64_t m64 = ((1ULL << (32 + l)) / d) - (1ULL << 32) + 1ULL;
            m = uint32_t(m64);
            sh = l - 1u;
        };
        makeDivU32(uint32_t(s.spp), hc.spp_m, hc.spp_sh);
        makeDivU32(uint32_t(rp.tiles4_x), hc.t4x_m, hc.t4x_sh);
        makeDivU32(uint32_t(std::max(1, s.ao)), hc.ao_m, hc.ao_sh);
        ck(cudaMemcpyToSymbol(c_grid, &hc, sizeof(GridConst)));
        int h_tri_used = h_tri_used_outer;
        ck(cudaEventRecord(ev_pack_d0, 0));
        ck(cudaStreamWaitEvent(s_bnc_stream, ev_pack_d0, 0));
        kBuildEyeAndShadowTris<<<(h_tri_used + 255) / 256, 256, 0, s_bnc_stream>>>(h_tri_used, d_tri_geom, rp.eye, rp.unit_light, d_eye_tris, d_sh_tris);
        kBuildShadowCellNodes<<<(SH_CELLS + 127) / 128, 128, 0, s_bnc_stream>>>(d_bvh4_nodes, d_root_ref, &d_counters[1], d_sh_cell_entry);
        ck(cudaEventRecord(ev_bnc_ready, s_bnc_stream));
        int n_bvh_base = 0;
        if (prof) ck(cudaMemcpy(&n_bvh_base, &d_counters[1], sizeof(int), cudaMemcpyDeviceToHost));
        if (s.ao > 0) {
            kBuildAOCellNodes<<<(AO_SLOTS + 127) / 128, 128>>>(s.ao_radius, d_bvh4_nodes, d_root_ref, &d_counters[1], d_ao_cell_entry);
        }
    }
    ck(cudaStreamWaitEvent(0, ev_bnc_ready, 0));
    if (prof) { cudaEventRecord(e1); pt.frustum += ev_ms(e0, e1); }

    if (rp.use_tile_cache) {
        int total_px = s.width * s.height;
        if (total_px > g_cap_pixels) {
            cudaFree(d_hint_tri);
            cudaFree(d_shadow_hint);
            g_cap_pixels = total_px;
            ck(cudaMalloc(&d_hint_tri, size_t(g_cap_pixels) * sizeof(int)));
            ck(cudaMalloc(&d_shadow_hint, size_t(g_cap_pixels) * sizeof(int)));
        }
        if (rp.total_tiles4 > g_cap_tiles4) {
            cudaFree(d_tile_mode);
            cudaFree(d_tile_entry);
            cudaFree(d_tile_tris);
            g_cap_tiles4 = rp.total_tiles4;
            ck(cudaMalloc(&d_tile_mode, size_t(g_cap_tiles4) * sizeof(int)));
            ck(cudaMalloc(&d_tile_entry, size_t(g_cap_tiles4) * sizeof(uint32_t)));
            ck(cudaMalloc(&d_tile_tris, size_t(g_cap_tiles4) * MAX_TILE_TRIS * sizeof(uint32_t)));
        }
        if (prof) cudaEventRecord(e0);
        int hint_grid = std::min(g_max_blocks, (rp.total_tiles4 + BLOCK_THREADS - 1) / BLOCK_THREADS);
        kPrimaryHints<<<hint_grid, BLOCK_THREADS>>>(rp, d_bvh4_nodes, d_tri_geom, d_eye_tris, d_sh_tris, d_tri_mat, d_root_ref, d_sh_cell_entry,
                                                    d_spill, d_hint_tri, d_shadow_hint);
        if (prof) { cudaEventRecord(e1); pt.hints += ev_ms(e0, e1); cudaEventRecord(e0); }
        int t4_blocks = (rp.total_tiles4 + 127) / 128;
        kBuildTileFrustum<<<t4_blocks, 128>>>(rp, d_bvh4_nodes, d_tri_geom, d_root_ref, d_hint_tri,
                                              d_tile_mode, d_tile_entry, d_tile_tris);
    }

    if (prof && rp.use_tile_cache) { cudaEventRecord(e1); pt.frustum += ev_ms(e0, e1); }
    long long total_threads = (long long)rp.total_tiles4 * 4LL * (long long)s.spp;
    long long chunk_samples = (s.ao <= 1)
        ? (long long)CHUNK_SAMPLES
        : std::max(16384LL, std::min<long long>(CHUNK_SAMPLES, 8388608LL / s.ao));
    chunk_samples = (chunk_samples / BLOCK_THREADS) * BLOCK_THREADS;

    const int* shadow_hint0 = rp.use_tile_cache ? d_shadow_hint : nullptr;
    for (long long off = 0; off < total_threads; off += chunk_samples) {
        int chunk_len = int(std::min(chunk_samples, total_threads - off));
        ck(cudaMemsetAsync(&d_counters[9], 0, sizeof(int)));

        if (prof) cudaEventRecord(e0);
        kPrimaryTrace<<<g_blk_prim, BLOCK_THREADS>>>(
            rp, d_bvh4_nodes, d_eye_tris, d_tri_mat, d_root_ref,
            d_hint_tri, d_tile_mode, d_tile_entry, d_tile_tris,
            d_counters, d_spill, d_hit_t, d_hit_id, d_warp_diff_mask, d_warp_bounce_mask, off, chunk_len, out);

        if (prof) { cudaEventRecord(e1); pt.prim += ev_ms(e0, e1); cudaEventRecord(e0); }
        int scatter_blocks = (((chunk_len + 31) >> 5) + 7) >> 3;
        kPackCount<<<PACK_BLOCKS, PACK_THREADS>>>(d_warp_diff_mask, d_warp_bounce_mask, nullptr, chunk_len,
                                         d_warp_diff_off, d_warp_bnc_off, d_pack_blk);
        kPackScanBlocks<<<1, PACK_BLOCKS>>>(4, d_pack_blk, d_counters);
        kPackScatter<<<scatter_blocks, 256>>>(d_warp_diff_mask, d_warp_bounce_mask,
                                              d_warp_diff_off, d_warp_bnc_off, d_pack_blk,
                                              nullptr, chunk_len, d_diff_rays, d_bounce_src);

        if (prof) { cudaEventRecord(e1); pt.pack += ev_ms(e0, e1); }
        ck(cudaMemcpy(h_cnt_pinned, &d_counters[3], 3 * sizeof(int), cudaMemcpyDeviceToHost));
        int diff_cnt = h_cnt_pinned[0];
        int bnc_cnt  = h_cnt_pinned[1];

        bool queued_bnc = (bnc_cnt > 0 && rp.max_depth > 1);
        if (queued_bnc) {
            ck(cudaEventRecord(ev_pack_d0, 0));
            ck(cudaStreamWaitEvent(s_bnc_stream, ev_pack_d0, 0));
            int b_blk = (bnc_cnt + BLOCK_THREADS - 1) / BLOCK_THREADS;
            kBuildBounceItems<<<b_blk, BLOCK_THREADS, 0, s_bnc_stream>>>(
                rp, 0, d_tri_geom, d_tri_mat, d_bounce_src, &d_counters[4],
                d_hit_t, d_hit_id, nullptr, d_bounce_a, off);
            ck(cudaEventRecord(ev_bnc_ready, s_bnc_stream));
        }
        if (diff_cnt > 0) {
            if (rp.ao == 1) {
                if (prof) cudaEventRecord(e0);
                int f_blk = std::min(g_blk_fused, std::max(1, (diff_cnt + BLOCK_THREADS - 1) / BLOCK_THREADS));
                kShadeShadowAndAO1<<<f_blk, BLOCK_THREADS>>>(
                    rp, 0, diff_cnt, d_bvh4_nodes, d_tri_geom, d_sh_tris, d_tri_mat, d_sh_cell_entry, d_ao_cell_entry,
                    d_diff_rays, d_hit_t, d_hit_id, nullptr, shadow_hint0, d_counters, d_spill, off, out);
                if (prof) { cudaEventRecord(e1); pt.ao_trace += ev_ms(e0, e1); }
            } else {
                if (prof) cudaEventRecord(e0);
                int sh_blk = std::min(g_blk_shadow, std::max(1, (diff_cnt + BLOCK_THREADS - 1) / BLOCK_THREADS));
                kShadeAndShadow<<<sh_blk, BLOCK_THREADS>>>(
                    rp, 0, diff_cnt, d_bvh4_nodes, d_tri_geom, d_sh_tris, d_tri_mat, d_sh_cell_entry,
                    d_diff_rays, d_hit_t, d_hit_id, nullptr, shadow_hint0, d_counters, d_spill, off, out);

                if (prof) { cudaEventRecord(e1); pt.shadow += ev_ms(e0, e1); }
                if (rp.ao > 0) {
                    if (prof) cudaEventRecord(e0);
                    long long tot_ao = (long long)diff_cnt * rp.ao;
                    int ao_blk = (int)std::min<long long>(g_blk_ao, std::max(1LL, (tot_ao + BLOCK_THREADS - 1) / BLOCK_THREADS));
                    kAOTraceDirect<<<ao_blk, BLOCK_THREADS>>>(
                        rp, 0, diff_cnt, d_bvh4_nodes, d_tri_geom, d_tri_mat, d_ao_cell_entry,
                        d_diff_rays, d_hit_t, d_hit_id, nullptr, d_counters, d_spill, off, out);
                    if (prof) { cudaEventRecord(e1); pt.ao_trace += ev_ms(e0, e1); }
                }
            }
        }

        BounceItem* b_in = d_bounce_a;
        BounceItem* b_out = d_bounce_b;
        int cur_cnt = bnc_cnt;
        int cur_cnt_idx = 4;
        if (queued_bnc) ck(cudaStreamWaitEvent(0, ev_bnc_ready, 0));
        for (int depth = 1; depth < rp.max_depth && cur_cnt > 0; depth++) {
            int nxt_cnt_idx = cur_cnt_idx ^ 1;
            ck(cudaMemsetAsync(&d_counters[9], 0, sizeof(int)));
            int trace_blk = std::min(g_blk_bounce, std::max(1, (cur_cnt + BLOCK_THREADS - 1) / BLOCK_THREADS));
            if (prof) cudaEventRecord(e0);
            kBounceTrace<<<trace_blk, BLOCK_THREADS>>>(
                rp, depth, d_bvh4_nodes, d_tri_geom, d_tri_mat, d_root_ref,
                b_in, &d_counters[cur_cnt_idx], d_counters, d_spill, d_hit_t, d_hit_id,
                d_warp_diff_mask, d_warp_bounce_mask, out);

            if (prof) { cudaEventRecord(e1); pt.bnc_trace += ev_ms(e0, e1); cudaEventRecord(e0); }
            int sb = std::max(1, (((cur_cnt + 31) >> 5) + 7) >> 3);
            kPackCount<<<PACK_BLOCKS, PACK_THREADS>>>(d_warp_diff_mask, d_warp_bounce_mask, &d_counters[cur_cnt_idx], 0,
                                             d_warp_diff_off, d_warp_bnc_off, d_pack_blk);
            kPackScanBlocks<<<1, PACK_BLOCKS>>>(nxt_cnt_idx, d_pack_blk, d_counters);
            kPackScatter<<<sb, 256>>>(d_warp_diff_mask, d_warp_bounce_mask,
                                      d_warp_diff_off, d_warp_bnc_off, d_pack_blk,
                                      &d_counters[cur_cnt_idx], 0, d_diff_rays, d_bounce_src);

            if (prof) { cudaEventRecord(e1); pt.pack += ev_ms(e0, e1); }
            ck(cudaMemcpy(h_cnt_pinned, &d_counters[3], 3 * sizeof(int), cudaMemcpyDeviceToHost));
            diff_cnt = h_cnt_pinned[0];
            int next_bnc = h_cnt_pinned[nxt_cnt_idx - 3];

            if (next_bnc > 0 && depth + 1 < rp.max_depth) {
                int b_blk = (next_bnc + BLOCK_THREADS - 1) / BLOCK_THREADS;
                if (prof) cudaEventRecord(e0);
                kBuildBounceItems<<<b_blk, BLOCK_THREADS>>>(
                    rp, depth, d_tri_geom, d_tri_mat, d_bounce_src, &d_counters[nxt_cnt_idx],
                    d_hit_t, d_hit_id, b_in, b_out, off);
            }

            if (prof && next_bnc > 0 && depth + 1 < rp.max_depth) { cudaEventRecord(e1); pt.bnc_bld += ev_ms(e0, e1); }
            if (diff_cnt > 0) {
                if (rp.ao == 1) {
                    if (prof) cudaEventRecord(e0);
                    int f_blk = std::min(g_blk_fused, std::max(1, (diff_cnt + BLOCK_THREADS - 1) / BLOCK_THREADS));
                    kShadeShadowAndAO1<<<f_blk, BLOCK_THREADS>>>(
                        rp, depth, diff_cnt, d_bvh4_nodes, d_tri_geom, d_sh_tris, d_tri_mat, d_sh_cell_entry, d_ao_cell_entry,
                        d_diff_rays, d_hit_t, d_hit_id, b_in, nullptr, d_counters, d_spill, off, out);
                    if (prof) { cudaEventRecord(e1); pt.ao_trace += ev_ms(e0, e1); }
                } else {
                    if (prof) cudaEventRecord(e0);
                    int sh_blk = std::min(g_blk_shadow, std::max(1, (diff_cnt + BLOCK_THREADS - 1) / BLOCK_THREADS));
                    kShadeAndShadow<<<sh_blk, BLOCK_THREADS>>>(
                        rp, depth, diff_cnt, d_bvh4_nodes, d_tri_geom, d_sh_tris, d_tri_mat, d_sh_cell_entry,
                        d_diff_rays, d_hit_t, d_hit_id, b_in, nullptr, d_counters, d_spill, off, out);

                    if (prof) { cudaEventRecord(e1); pt.shadow += ev_ms(e0, e1); }
                    if (rp.ao > 0) {
                        if (prof) cudaEventRecord(e0);
                        long long tot_ao = (long long)diff_cnt * rp.ao;
                        int ao_blk = (int)std::min<long long>(g_blk_ao, std::max(1LL, (tot_ao + BLOCK_THREADS - 1) / BLOCK_THREADS));
                        kAOTraceDirect<<<ao_blk, BLOCK_THREADS>>>(
                            rp, depth, diff_cnt, d_bvh4_nodes, d_tri_geom, d_tri_mat, d_ao_cell_entry,
                            d_diff_rays, d_hit_t, d_hit_id, b_in, d_counters, d_spill, off, out);
                        if (prof) { cudaEventRecord(e1); pt.ao_trace += ev_ms(e0, e1); }
                    }
                }
            }

            std::swap(b_in, b_out);
            cur_cnt_idx = nxt_cnt_idx;
            cur_cnt = next_bnc;
        }
    }
    if (prof) {
        double sum = pt.h2d + pt.bvh + pt.hints + pt.frustum + pt.prim + pt.pack + pt.bnc_bld + pt.shadow + pt.ao_trace + pt.bnc_trace;
        int n_tot=0; cudaMemcpy(&n_tot, &d_counters[1], sizeof(int), cudaMemcpyDeviceToHost);
        fprintf(stderr, "NODES: total=%d (%.2f MB)\n", n_tot, n_tot * 128.0 / 1048576.0);
        int rcnt=0; cudaMemcpy(&rcnt, &d_counters[11], sizeof(int), cudaMemcpyDeviceToHost); fprintf(stderr, "REFS=%d BLKS: prim=%d bnc=%d sh=%d ao=%d f=%d\n", rcnt, g_blk_prim, g_blk_bounce, g_blk_shadow, g_blk_ao, g_blk_fused);
        fprintf(stderr, "PROF: h2d=%.2f bvh=%.2f hints=%.2f frustum=%.2f prim=%.2f pack=%.2f bnc_bld=%.2f shadow=%.2f ao_trace=%.2f bnc_trace=%.2f | SUM=%.2f\n",
                pt.h2d, pt.bvh, pt.hints, pt.frustum, pt.prim, pt.pack, pt.bnc_bld, pt.shadow, pt.ao_trace, pt.bnc_trace, sum);
        cudaEventDestroy(e0); cudaEventDestroy(e1);
    }
    ck(cudaGetLastError());
}
