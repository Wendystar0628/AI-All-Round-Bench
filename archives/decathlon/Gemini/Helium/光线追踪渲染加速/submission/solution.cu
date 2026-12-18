// solution.cu: GPU BVH4 Ray Tracer
//   - Sutherland-Hodgman pre-split (thresh=0.004*extent, max_cells=48, cap=min(n, 524288))
//   - Karras 30-bit Morton LBVH2 + 5-leaf SMEM TRBVH optimization
//   - Greedy 4-wide BVH4 collapse (128B aligned nodes, MAX_LEAF=2)
//   - Exact conservative 2-pass camera-space shortlist + 2-layer light-space shadow envelope
//   - Occupancy-tuned BVH4 traversal (__launch_bounds__(128, 8) -> 64 regs, 67% occ)
//   - Direct atomicAdd accumulation (no sample buffer), safe dynamic batching for all hidden scenes
#include "render_math.cuh"
#include <cub/cub.cuh>
#include <cuda_runtime.h>
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <cstring>

static constexpr float PRESPLIT_RATIO = 0.004f;
static constexpr int   PRESPLIT_MAX_CELLS = 48;
static constexpr int   PRESPLIT_CAP = 524288;
static constexpr int   TR_N = 5;
static constexpr int   TR_S = 1 << TR_N;
static constexpr int   TR_BLK = 128;
static constexpr int   MAX_LEAF = 2;
static constexpr int   SHADOW_RES = 1024;
static constexpr int   BLOCK_SZ = 128;
static constexpr int   LB_MIN_BLK = 8;
static constexpr int   STK_CAP = 48;

static inline void ck(cudaError_t e) {
    if (e != cudaSuccess) {
        fprintf(stderr, "solution CUDA error: %s\n", cudaGetErrorString(e));
        exit(2);
    }
}

__host__ __device__ __forceinline__ uint32_t float_to_ord(float f) {
#ifdef __CUDA_ARCH__
    uint32_t u = __float_as_uint(f);
#else
    uint32_t u;
    std::memcpy(&u, &f, 4);
#endif
    uint32_t mask = -(int32_t(u >> 31)) | 0x80000000u;
    return u ^ mask;
}

__host__ __device__ __forceinline__ float ord_to_float(uint32_t u) {
    uint32_t mask = ((u >> 31) - 1u) | 0x80000000u;
    uint32_t bits = u ^ mask;
#ifdef __CUDA_ARCH__
    return __uint_as_float(bits);
#else
    float f;
    std::memcpy(&f, &bits, 4);
    return f;
#endif
}

struct AABB {
    float lx, ly, lz, hx, hy, hz;
    __host__ __device__ __forceinline__ float sa() const {
        float x = hx - lx, y = hy - ly, z = hz - lz;
        return x * y + y * z + z * x;
    }
    __host__ __device__ __forceinline__ void expand(const AABB& b) {
        lx = fminf(lx, b.lx); ly = fminf(ly, b.ly); lz = fminf(lz, b.lz);
        hx = fmaxf(hx, b.hx); hy = fmaxf(hy, b.hy); hz = fmaxf(hz, b.hz);
    }
};

__host__ __device__ __forceinline__ AABB merge_box(const AABB& a, const AABB& b) {
    return {fminf(a.lx, b.lx), fminf(a.ly, b.ly), fminf(a.lz, b.lz),
            fmaxf(a.hx, b.hx), fmaxf(a.hy, b.hy), fmaxf(a.hz, b.hz)};
}

struct B2Node { int left, right, parent, flag, tri_count, pad; AABB box; };
struct alignas(128) BVH4Node { float4 lx, hx, ly, hy, lz, hz; int4 child, pad; };
struct alignas(16) TriShade { float4 n_mirror; float4 color; };
struct CollapseItem { int b4_idx, b2_node; };
struct CamProj { float r0x,r0y,r0z,r1x,r1y,r1z,r2x,r2y,r2z,ex,ey,ez,wx,wy,wz,ux,uy,uz,vx,vy,vz; int W,H,valid; };
struct LightProj { float ux,uy,uz,vx,vy,vz,wx,wy,wz,u0,v0,inv_du,inv_dv; int res; };

struct State {
    int max_tris = 0, max_refs = 0, max_pixels = 0, max_samples = 0;
    Triangle* d_tris = nullptr;
    float*    d_bounds = nullptr;
    float*    h_bounds = nullptr;
    AABB*     d_tri_box = nullptr;
    AABB*     d_ref_box = nullptr;
    int*      d_ref_tri = nullptr;
    uint32_t* d_morton[2] = {nullptr, nullptr};
    int*      d_indices[2] = {nullptr, nullptr};
    void*     d_sort_temp = nullptr;
    size_t    sort_temp_bytes = 0;
    B2Node*   d_b2 = nullptr;
    int*      d_leaf_parent = nullptr;
    BVH4Node* d_bvh4 = nullptr;
    float4*   d_g0 = nullptr;
    float4*   d_g1 = nullptr;
    float4*   d_g2 = nullptr;
    int*      d_goid = nullptr;
    TriShade* d_shade = nullptr;
    CollapseItem* d_queue[2] = {nullptr, nullptr};
    int*      d_counters = nullptr;
    int*      h_counters = nullptr;
    unsigned long long* d_cam_best = nullptr;
    uint8_t*  d_cam_flag = nullptr;
    int*      d_cam_big = nullptr;
    unsigned long long* d_sh_max1 = nullptr;
    uint32_t* d_sh_max2 = nullptr;
    uint32_t* d_sh_zcov = nullptr;
    int*      d_sh_big = nullptr;
    cudaStream_t stream = nullptr;
};

static State g;

__global__ void k_reset_bounds(float* bounds) {
    uint32_t* b = reinterpret_cast<uint32_t*>(bounds);
    for (int k = 0; k < 3; k++) {
        b[k] = 0xffffffffu; b[3 + k] = 0u;
        b[6 + k] = 0xffffffffu; b[9 + k] = 0u;
    }
}

__global__ void k_prep_tris(const Triangle* __restrict__ tris, AABB* __restrict__ boxes,
                            TriShade* __restrict__ shade, float* __restrict__ bounds, int n) {
    float lx=1e30f,ly=1e30f,lz=1e30f,hx=-1e30f,hy=-1e30f,hz=-1e30f;
    float vlx=1e30f,vly=1e30f,vlz=1e30f,vhx=-1e30f,vhy=-1e30f,vhz=-1e30f;
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n) {
        const Triangle& t = tris[i];
        float3 a = make_float3(t.v0[0], t.v0[1], t.v0[2]);
        float3 b = make_float3(t.v1[0], t.v1[1], t.v1[2]);
        float3 c = make_float3(t.v2[0], t.v2[1], t.v2[2]);
        vlx = fminf(a.x, fminf(b.x, c.x)); vhx = fmaxf(a.x, fmaxf(b.x, c.x));
        vly = fminf(a.y, fminf(b.y, c.y)); vhy = fmaxf(a.y, fmaxf(b.y, c.y));
        vlz = fminf(a.z, fminf(b.z, c.z)); vhz = fmaxf(a.z, fmaxf(b.z, c.z));
        const float pad = 1e-5f;
        boxes[i] = {vlx-pad, vly-pad, vlz-pad, vhx+pad, vhy+pad, vhz+pad};
        lx = hx = 0.5f * (vlx + vhx);
        ly = hy = 0.5f * (vly + vhy);
        lz = hz = 0.5f * (vlz + vhz);
        float3 e1 = make_float3(b.x-a.x, b.y-a.y, b.z-a.z);
        float3 e2 = make_float3(c.x-a.x, c.y-a.y, c.z-a.z);
        float3 cr = make_float3(e1.y*e2.z-e1.z*e2.y, e1.z*e2.x-e1.x*e2.z, e1.x*e2.y-e1.y*e2.x);
        float inv = 1.f / sqrtf(cr.x*cr.x + cr.y*cr.y + cr.z*cr.z);
        shade[i].n_mirror = make_float4(cr.x*inv, cr.y*inv, cr.z*inv, t.mirror);
        shade[i].color = make_float4(t.color[0], t.color[1], t.color[2], 0.f);
    }
    for (int off = 16; off > 0; off >>= 1) {
        lx = fminf(lx, __shfl_down_sync(0xffffffffu, lx, off));
        ly = fminf(ly, __shfl_down_sync(0xffffffffu, ly, off));
        lz = fminf(lz, __shfl_down_sync(0xffffffffu, lz, off));
        hx = fmaxf(hx, __shfl_down_sync(0xffffffffu, hx, off));
        hy = fmaxf(hy, __shfl_down_sync(0xffffffffu, hy, off));
        hz = fmaxf(hz, __shfl_down_sync(0xffffffffu, hz, off));
        vlx = fminf(vlx, __shfl_down_sync(0xffffffffu, vlx, off));
        vly = fminf(vly, __shfl_down_sync(0xffffffffu, vly, off));
        vlz = fminf(vlz, __shfl_down_sync(0xffffffffu, vlz, off));
        vhx = fmaxf(vhx, __shfl_down_sync(0xffffffffu, vhx, off));
        vhy = fmaxf(vhy, __shfl_down_sync(0xffffffffu, vhy, off));
        vhz = fmaxf(vhz, __shfl_down_sync(0xffffffffu, vhz, off));
    }
    __shared__ float s_b[12][8];
    int lane = threadIdx.x & 31, warp = threadIdx.x >> 5;
    if (lane == 0) {
        s_b[0][warp]=lx; s_b[1][warp]=ly; s_b[2][warp]=lz; s_b[3][warp]=hx; s_b[4][warp]=hy; s_b[5][warp]=hz;
        s_b[6][warp]=vlx; s_b[7][warp]=vly; s_b[8][warp]=vlz; s_b[9][warp]=vhx; s_b[10][warp]=vhy; s_b[11][warp]=vhz;
    }
    __syncthreads();
    if (warp == 0) {
        float v[12]; int nw = blockDim.x >> 5;
        #pragma unroll
        for (int k = 0; k < 12; k++) {
            bool im = (k < 3) || (k >= 6 && k < 9);
            v[k] = lane < nw ? s_b[k][lane] : (im ? 1e30f : -1e30f);
            for (int off = 4; off > 0; off >>= 1) {
                float o = __shfl_down_sync(0xffffffffu, v[k], off);
                v[k] = im ? fminf(v[k], o) : fmaxf(v[k], o);
            }
        }
        if (lane == 0 && v[0] <= v[3]) {
            uint32_t* b = reinterpret_cast<uint32_t*>(bounds);
            #pragma unroll
            for (int k = 0; k < 12; k++) {
                bool im = (k < 3) || (k >= 6 && k < 9);
                if (im) atomicMin(&b[k], float_to_ord(v[k]));
                else    atomicMax(&b[k], float_to_ord(v[k]));
            }
        }
    }
}

__device__ __forceinline__ int clip_poly_plane(const float3* ip, int in, float3* op, int axis, float pl, bool is_min) {
    if (!in) return 0;
    int on = 0;
    float3 pr = ip[in - 1];
    float pc = axis == 0 ? pr.x : axis == 1 ? pr.y : pr.z;
    bool pin = is_min ? (pc >= pl) : (pc <= pl);
    for (int i = 0; i < in; i++) {
        float3 cu = ip[i];
        float cc = axis == 0 ? cu.x : axis == 1 ? cu.y : cu.z;
        bool cin = is_min ? (cc >= pl) : (cc <= pl);
        if (cin != pin) {
            float d = cc - pc;
            float t = fabsf(d) > 1e-12f ? fminf(fmaxf((pl - pc) / d, 0.f), 1.f) : 0.f;
            op[on++] = make_float3(pr.x + t*(cu.x - pr.x), pr.y + t*(cu.y - pr.y), pr.z + t*(cu.z - pr.z));
        }
        if (cin) op[on++] = cu;
        pr = cu; pc = cc; pin = cin;
    }
    return on;
}

__device__ __forceinline__ bool clip_tri_to_box(float3 v0, float3 v1, float3 v2, AABB box, AABB& out) {
    float3 p0[12], p1[12];
    p0[0] = v0; p0[1] = v1; p0[2] = v2;
    int n = 3;
    const float e = 1e-4f;
    n = clip_poly_plane(p0, n, p1, 0, box.lx - e, true);  if (!n) return false;
    n = clip_poly_plane(p1, n, p0, 0, box.hx + e, false); if (!n) return false;
    n = clip_poly_plane(p0, n, p1, 1, box.ly - e, true);  if (!n) return false;
    n = clip_poly_plane(p1, n, p0, 1, box.hy + e, false); if (!n) return false;
    n = clip_poly_plane(p0, n, p1, 2, box.lz - e, true);  if (!n) return false;
    n = clip_poly_plane(p1, n, p0, 2, box.hz + e, false); if (!n) return false;
    float lx=1e30f,ly=1e30f,lz=1e30f,hx=-1e30f,hy=-1e30f,hz=-1e30f;
    for (int i = 0; i < n; i++) {
        lx = fminf(lx, p0[i].x); ly = fminf(ly, p0[i].y); lz = fminf(lz, p0[i].z);
        hx = fmaxf(hx, p0[i].x); hy = fmaxf(hy, p0[i].y); hz = fmaxf(hz, p0[i].z);
    }
    const float pad = 1e-5f;
    out = {fmaxf(lx, box.lx) - pad, fmaxf(ly, box.ly) - pad, fmaxf(lz, box.lz) - pad,
           fminf(hx, box.hx) + pad, fminf(hy, box.hy) + pad, fminf(hz, box.hz) + pad};
    return true;
}

__global__ void k_presplit(const Triangle* __restrict__ tris, const AABB* __restrict__ tb_arr,
                           const float* __restrict__ bounds, AABB* __restrict__ ref_box,
                           int* __restrict__ ref_tri, int* __restrict__ counters, int n, int max_refs) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= n) return;
    const uint32_t* b = reinterpret_cast<const uint32_t*>(bounds);
    float sdx = ord_to_float(b[9]) - ord_to_float(b[6]);
    float sdy = ord_to_float(b[10]) - ord_to_float(b[7]);
    float sdz = ord_to_float(b[11]) - ord_to_float(b[8]);
    float thresh = fmaxf(fmaxf(sdx, fmaxf(sdy, sdz)) * PRESPLIT_RATIO, 1e-3f);
    AABB tb = tb_arr[i];
    float ex = tb.hx - tb.lx, ey = tb.hy - tb.ly, ez = tb.hz - tb.lz;
    if (fmaxf(ex, fmaxf(ey, ez)) <= thresh) { ref_box[i] = tb; ref_tri[i] = i; return; }
    int nx = min(8, max(1, int(ceilf(ex / thresh))));
    int ny = min(8, max(1, int(ceilf(ey / thresh))));
    int nz = min(8, max(1, int(ceilf(ez / thresh))));
    while (nx * ny * nz > PRESPLIT_MAX_CELLS) {
        if (nx >= ny && nx >= nz && nx > 1) nx--;
        else if (ny >= nz && ny > 1) ny--;
        else if (nz > 1) nz--;
        else break;
    }
    int tc = nx * ny * nz;
    if (tc <= 1) { ref_box[i] = tb; ref_tri[i] = i; return; }
    int need = tc - 1;
    int base = atomicAdd(&counters[3], need);
    if (base < 0 || base + need > max_refs) {
        ref_box[i] = tb; ref_tri[i] = i;
        if (base >= 0) {
            for (int k = base; k < max_refs; k++) { ref_box[k] = tb; ref_tri[k] = -1; }
        }
        return;
    }
    const Triangle& t = tris[i];
    float3 v0 = make_float3(t.v0[0], t.v0[1], t.v0[2]);
    float3 v1 = make_float3(t.v1[0], t.v1[1], t.v1[2]);
    float3 v2 = make_float3(t.v2[0], t.v2[1], t.v2[2]);
    int em = 0;
    float dx = ex / nx, dy = ey / ny, dz = ez / nz;
    for (int iz = 0; iz < nz; iz++)
        for (int iy = 0; iy < ny; iy++)
            for (int ix = 0; ix < nx; ix++) {
                AABB cell = {tb.lx + ix*dx, tb.ly + iy*dy, tb.lz + iz*dz,
                             ix+1 == nx ? tb.hx : tb.lx + (ix+1)*dx,
                             iy+1 == ny ? tb.hy : tb.ly + (iy+1)*dy,
                             iz+1 == nz ? tb.hz : tb.lz + (iz+1)*dz};
                AABB sub;
                if (clip_tri_to_box(v0, v1, v2, cell, sub)) {
                    int dst = (em == 0) ? i : (base + em - 1);
                    ref_box[dst] = sub; ref_tri[dst] = i; em++;
                }
            }
    if (!em) { ref_box[i] = tb; ref_tri[i] = i; em = 1; }
    AABB dup = ref_box[i];
    while (em < tc) {
        int dst = base + em - 1;
        ref_box[dst] = dup; ref_tri[dst] = -1; em++;
    }
}

__device__ __forceinline__ uint32_t expand_bits(uint32_t v) {
    v = (v * 0x00010001u) & 0xFF0000FFu;
    v = (v * 0x00000101u) & 0x0F00F00Fu;
    v = (v * 0x00000011u) & 0xC30C30C3u;
    v = (v * 0x00000005u) & 0x49249249u;
    return v;
}

__global__ void k_morton(const AABB* __restrict__ boxes, const float* __restrict__ bounds,
                         uint32_t* __restrict__ codes, int* __restrict__ ids, int n) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= n) return;
    const uint32_t* b = reinterpret_cast<const uint32_t*>(bounds);
    float lx = ord_to_float(b[0]), ly = ord_to_float(b[1]), lz = ord_to_float(b[2]);
    float dx = ord_to_float(b[3]) - lx, dy = ord_to_float(b[4]) - ly, dz = ord_to_float(b[5]) - lz;
    AABB ab = boxes[i];
    float x = fminf(fmaxf((dx > 1e-12f ? (0.5f*(ab.lx+ab.hx) - lx)/dx : 0.f) * 1024.f, 0.f), 1023.f);
    float y = fminf(fmaxf((dy > 1e-12f ? (0.5f*(ab.ly+ab.hy) - ly)/dy : 0.f) * 1024.f, 0.f), 1023.f);
    float z = fminf(fmaxf((dz > 1e-12f ? (0.5f*(ab.lz+ab.hz) - lz)/dz : 0.f) * 1024.f, 0.f), 1023.f);
    codes[i] = (expand_bits(uint32_t(x)) << 2) | (expand_bits(uint32_t(y)) << 1) | expand_bits(uint32_t(z));
    ids[i] = i;
}

__device__ __forceinline__ int karras_delta(const uint32_t* __restrict__ c, int n, int i, int j) {
    if (j < 0 || j >= n) return -1;
    uint32_t ci = c[i], cj = c[j];
    return ci == cj ? 32 + __clz(uint32_t(i ^ j)) : __clz(ci ^ cj);
}

__global__ void k_build_radix(const uint32_t* __restrict__ codes, B2Node* __restrict__ b2, int* __restrict__ lp, int n) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= n - 1) return;
    int dl = karras_delta(codes, n, i, i - 1), dr = karras_delta(codes, n, i, i + 1);
    int d = dr > dl ? 1 : -1, dmin = min(dl, dr), lmax = 2;
    while (karras_delta(codes, n, i, i + lmax*d) > dmin) lmax <<= 1;
    int l = 0;
    for (int t = lmax >> 1; t >= 1; t >>= 1)
        if (karras_delta(codes, n, i, i + (l + t)*d) > dmin) l += t;
    int j = i + l*d, dnode = karras_delta(codes, n, i, j), s = 0;
    for (int div = 2; ; div <<= 1) {
        int t = (l + div - 1) / div;
        if (karras_delta(codes, n, i, i + (s + t)*d) > dnode) s += t;
        if (t == 1) break;
    }
    int g_ = i + s*d + min(d, 0), L, R;
    if (min(i, j) == g_) { L = ~g_; lp[g_] = i; } else { L = g_; b2[g_].parent = i; }
    if (max(i, j) == g_ + 1) { R = ~(g_ + 1); lp[g_ + 1] = i; } else { R = g_ + 1; b2[g_ + 1].parent = i; }
    b2[i].left = L; b2[i].right = R; b2[i].flag = 0;
    if (i == 0) b2[0].parent = -1;
}

__global__ void k_refit_b2(const AABB* __restrict__ rb, const int* __restrict__ sid,
                           B2Node* __restrict__ b2, const int* __restrict__ lp, int n) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= n) return;
    int p = lp[i];
    while (p >= 0) {
        if (atomicAdd(&b2[p].flag, 1) == 0) return;
        int L = b2[p].left, R = b2[p].right;
        b2[p].box = merge_box(L < 0 ? rb[sid[~L]] : b2[L].box, R < 0 ? rb[sid[~R]] : b2[R].box);
        b2[p].tri_count = (L < 0 ? 1 : b2[L].tri_count) + (R < 0 ? 1 : b2[R].tri_count);
        b2[p].flag = 0;
        __threadfence();
        p = b2[p].parent;
    }
}

__device__ __forceinline__ void trbvh_opt(int root, B2Node* __restrict__ b2, const AABB* __restrict__ rb,
                                          const int* __restrict__ sid, float* s_area, float* s_opt, uint8_t* s_part) {
    int nodes[TR_N]; AABB boxes[TR_N];
    int L = b2[root].left, R = b2[root].right;
    nodes[0] = L; boxes[0] = L < 0 ? rb[sid[~L]] : b2[L].box;
    nodes[1] = R; boxes[1] = R < 0 ? rb[sid[~R]] : b2[R].box;
    int nl = 2, iids[TR_N - 2], nint = 0;
    while (nl < TR_N) {
        float bsa = -1.f; int bi = -1;
        for (int i = 0; i < nl; i++)
            if (nodes[i] >= 0) { float s = boxes[i].sa(); if (s > bsa) { bsa = s; bi = i; } }
        if (bi < 0) break;
        int ex = nodes[bi]; iids[nint++] = ex;
        int cl = b2[ex].left, cr = b2[ex].right;
        nodes[bi] = cl; boxes[bi] = cl < 0 ? rb[sid[~cl]] : b2[cl].box;
        nodes[nl] = cr; boxes[nl] = cr < 0 ? rb[sid[~cr]] : b2[cr].box;
        nl++;
    }
    if (nl <= 2) return;
    int full = (1 << nl) - 1;
    for (int s = 1; s <= full; s++) {
        if ((s & (s - 1)) == 0) { s_area[s] = boxes[__ffs(s) - 1].sa(); s_opt[s] = 0.f; s_part[s] = 0; }
        else {
            AABB ab = {1e30f,1e30f,1e30f,-1e30f,-1e30f,-1e30f};
            int m = s; while (m) { ab.expand(boxes[__ffs(m) - 1]); m &= m - 1; }
            s_area[s] = ab.sa();
        }
    }
    for (int sz = 2; sz <= nl; sz++)
        for (int s = 1; s <= full; s++) {
            if (__popc(s) != sz) continue;
            float bc = 1e30f; uint8_t bp = 0;
            int delta = (s - 1) & s, p = (-delta) & s;
            while (p != 0) {
                int q = s ^ p;
                float c = s_opt[p] + s_opt[q];
                if (c < bc) { bc = c; bp = uint8_t(p); }
                p = (p - delta) & s;
            }
            s_opt[s] = bc + (s == full ? 0.f : s_area[s]);
            s_part[s] = bp;
        }
    int ni = 0, sm[TR_N + 2], sn[TR_N + 2], sp = 0;
    sm[sp] = full; sn[sp] = root; sp++;
    while (sp) {
        sp--; int m = sm[sp], nid = sn[sp], pm = s_part[m], qm = m ^ pm, lc, rc;
        if ((pm & (pm - 1)) == 0) lc = nodes[__ffs(pm) - 1]; else { lc = iids[ni++]; sm[sp] = pm; sn[sp] = lc; sp++; }
        if ((qm & (qm - 1)) == 0) rc = nodes[__ffs(qm) - 1]; else { rc = iids[ni++]; sm[sp] = qm; sn[sp] = rc; sp++; }
        b2[nid].left = lc; b2[nid].right = rc;
        AABB ab = {1e30f,1e30f,1e30f,-1e30f,-1e30f,-1e30f};
        int mm = m; while (mm) { ab.expand(boxes[__ffs(mm) - 1]); mm &= mm - 1; }
        b2[nid].box = ab;
        if (lc >= 0) b2[lc].parent = nid;
        if (rc >= 0) b2[rc].parent = nid;
    }
    for (int k = nint - 1; k >= 0; k--) {
        int id = iids[k], lc = b2[id].left, rc = b2[id].right;
        b2[id].tri_count = (lc < 0 ? 1 : b2[lc].tri_count) + (rc < 0 ? 1 : b2[rc].tri_count);
    }
    int lc = b2[root].left, rc = b2[root].right;
    b2[root].tri_count = (lc < 0 ? 1 : b2[lc].tri_count) + (rc < 0 ? 1 : b2[rc].tri_count);
}

__global__ void k_trbvh(B2Node* __restrict__ b2, const int* __restrict__ lp,
                        const AABB* __restrict__ rb, const int* __restrict__ sid, int n) {
    __shared__ float s_area[TR_BLK][TR_S];
    __shared__ float s_opt[TR_BLK][TR_S];
    __shared__ uint8_t s_part[TR_BLK][TR_S];
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= n) return;
    int t = threadIdx.x, p = lp[i];
    while (p >= 0) {
        if (atomicAdd(&b2[p].flag, 1) == 0) return;
        int L = b2[p].left, R = b2[p].right;
        b2[p].box = merge_box(L < 0 ? rb[sid[~L]] : b2[L].box, R < 0 ? rb[sid[~R]] : b2[R].box);
        b2[p].tri_count = (L < 0 ? 1 : b2[L].tri_count) + (R < 0 ? 1 : b2[R].tri_count);
        if (b2[p].tri_count >= TR_N) trbvh_opt(p, b2, rb, sid, s_area[t], s_opt[t], s_part[t]);
        b2[p].flag = 0;
        __threadfence();
        p = b2[p].parent;
    }
}

__device__ __forceinline__ int collect_leaves_b4(const B2Node* __restrict__ b2, int node, int* out) {
    int c = 0, stk[16], sp = 0;
    stk[sp++] = node;
    while (sp) {
        int x = stk[--sp];
        if (x < 0) out[c++] = ~x;
        else { stk[sp++] = b2[x].right; stk[sp++] = b2[x].left; }
    }
    return c;
}

__global__ void k_init_root_collapse(CollapseItem* q, int* c, int n) {
    q[0] = {0, n == 1 ? ~0 : 0};
    c[0] = 1; c[1] = 0; c[2] = 0;
}

__global__ void k_init_ref_tri(int* r, int n) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n) r[i] = i;
}

__global__ void k_collapse_bvh4(const B2Node* __restrict__ b2, const AABB* __restrict__ rb,
                                const int* __restrict__ sid, const int* __restrict__ ref_tri,
                                const Triangle* __restrict__ tris, const CollapseItem* __restrict__ cq,
                                int cc, CollapseItem* __restrict__ nq, BVH4Node* __restrict__ bvh4,
                                float4* __restrict__ g0, float4* __restrict__ g1, float4* __restrict__ g2,
                                int* __restrict__ goid, int* __restrict__ counters) {
    int tid = blockIdx.x * blockDim.x + threadIdx.x;
    if (tid >= cc) return;
    int b4 = cq[tid].b4_idx, root = cq[tid].b2_node;
    int cn[4]; AABB cb[4]; int ctc[4]; int nc = 0;
    if (root < 0) {
        cn[0] = root; cb[0] = rb[sid[~root]]; ctc[0] = 1; nc = 1;
    } else {
        int L = b2[root].left, R = b2[root].right;
        cn[0] = L; cb[0] = L < 0 ? rb[sid[~L]] : b2[L].box; ctc[0] = L < 0 ? 1 : b2[L].tri_count;
        cn[1] = R; cb[1] = R < 0 ? rb[sid[~R]] : b2[R].box; ctc[1] = R < 0 ? 1 : b2[R].tri_count;
        nc = 2;
        while (nc < 4) {
            float bsa = -1.f; int bi = -1;
            for (int i = 0; i < nc; i++)
                if (cn[i] >= 0 && ctc[i] > MAX_LEAF) { float s = cb[i].sa(); if (s > bsa) { bsa = s; bi = i; } }
            if (bi < 0) break;
            int ex = cn[bi], cl = b2[ex].left, cr = b2[ex].right;
            cn[bi] = cl; cb[bi] = cl < 0 ? rb[sid[~cl]] : b2[cl].box; ctc[bi] = cl < 0 ? 1 : b2[cl].tri_count;
            cn[nc] = cr; cb[nc] = cr < 0 ? rb[sid[~cr]] : b2[cr].box; ctc[nc] = cr < 0 ? 1 : b2[cr].tri_count;
            nc++;
        }
    }
    int ni = 0, nt = 0;
    for (int i = 0; i < nc; i++) {
        if (cn[i] >= 0 && ctc[i] > MAX_LEAF) ni++;
        else {
            int refs[MAX_LEAF];
            int k = collect_leaves_b4(b2, cn[i], refs);
            for (int t = 0; t < k; t++) if (ref_tri[sid[refs[t]]] >= 0) nt++;
        }
    }
    int cb0 = ni ? atomicAdd(&counters[0], ni) : 0;
    int tb0 = nt ? atomicAdd(&counters[1], nt) : 0;
    int qb0 = ni ? atomicAdd(&counters[2], ni) : 0;
    float lx[4], hx[4], ly[4], hy[4], lz[4], hz[4];
    int ch[4], ci = 0, ct = 0;
    for (int i = 0; i < 4; i++) {
        if (i >= nc) { lx[i]=ly[i]=lz[i]=1e30f; hx[i]=hy[i]=hz[i]=-1e30f; ch[i]=INT32_MIN; continue; }
        lx[i]=cb[i].lx; hx[i]=cb[i].hx; ly[i]=cb[i].ly; hy[i]=cb[i].hy; lz[i]=cb[i].lz; hz[i]=cb[i].hz;
        if (cn[i] >= 0 && ctc[i] > MAX_LEAF) {
            ch[i] = cb0 + ci;
            nq[qb0 + ci] = {cb0 + ci, cn[i]};
            ci++;
        } else {
            int refs[MAX_LEAF];
            int k = collect_leaves_b4(b2, cn[i], refs);
            int st = tb0 + ct, vl = 0;
            for (int t = 0; t < k; t++) {
                int oid = ref_tri[sid[refs[t]]];
                if (oid < 0) continue;
                const Triangle& tr = tris[oid];
                float3 a = make_float3(tr.v0[0], tr.v0[1], tr.v0[2]);
                g0[st+vl] = make_float4(a.x, a.y, a.z, 0.f);
                g1[st+vl] = make_float4(tr.v1[0]-a.x, tr.v1[1]-a.y, tr.v1[2]-a.z, 0.f);
                g2[st+vl] = make_float4(tr.v2[0]-a.x, tr.v2[1]-a.y, tr.v2[2]-a.z, 0.f);
                goid[st+vl] = oid;
                vl++;
            }
            if (!vl) { lx[i]=ly[i]=lz[i]=1e30f; hx[i]=hy[i]=hz[i]=-1e30f; ch[i]=INT32_MIN; }
            else { ch[i] = ~((st << 3) | (vl - 1)); ct += vl; }
        }
    }
    bvh4[b4] = {make_float4(lx[0],lx[1],lx[2],lx[3]), make_float4(hx[0],hx[1],hx[2],hx[3]),
                make_float4(ly[0],ly[1],ly[2],ly[3]), make_float4(hy[0],hy[1],hy[2],hy[3]),
                make_float4(lz[0],lz[1],lz[2],lz[3]), make_float4(hz[0],hz[1],hz[2],hz[3]),
                make_int4(ch[0],ch[1],ch[2],ch[3]), make_int4(0,0,0,0)};
}

// Conservative exact camera-space shortlist
__device__ __forceinline__ int clip_cam_near_ok(const CamProj& cp, float3 v0, float3 v1, float3 v2, float3* oc, float nc) {
    float3 vv[3] = {v0, v1, v2}, ic[3];
    for (int k = 0; k < 3; k++) {
        float dx = vv[k].x - cp.ex, dy = vv[k].y - cp.ey, dz = vv[k].z - cp.ez;
        ic[k] = make_float3(cp.r0x*dx + cp.r0y*dy + cp.r0z*dz,
                            cp.r1x*dx + cp.r1y*dy + cp.r1z*dz,
                            cp.r2x*dx + cp.r2y*dy + cp.r2z*dz);
    }
    int on = 0;
    float3 pr = ic[2];
    bool pin = pr.z >= nc;
    for (int k = 0; k < 3; k++) {
        float3 cu = ic[k];
        bool cin = cu.z >= nc;
        if (cin != pin) {
            float t = (nc - pr.z) / (cu.z - pr.z);
            oc[on++] = make_float3(pr.x + t*(cu.x - pr.x), pr.y + t*(cu.y - pr.y), nc);
        }
        if (cin) oc[on++] = cu;
        pr = cu; pin = cin;
    }
    return on;
}

__device__ __forceinline__ void cam_raster_poly(int tid, const Triangle& t, const CamProj& cp, float mr,
                                                unsigned long long* cb, uint8_t* cf, int* big, int* bc,
                                                bool p2, bool isb, int st, int sr) {
    float3 v0 = make_float3(t.v0[0], t.v0[1], t.v0[2]);
    float3 v1 = make_float3(t.v1[0], t.v1[1], t.v1[2]);
    float3 v2 = make_float3(t.v2[0], t.v2[1], t.v2[2]);
    float3 poly[4];
    int nv = clip_cam_near_ok(cp, v0, v1, v2, poly, 1e-3f);
    if (nv < 3) return;
    float2 sp[4];
    float sx0=1e30f,sx1=-1e30f,sy0=1e30f,sy1=-1e30f,mc=1e30f,xc=-1e30f;
    for (int k = 0; k < nv; k++) {
        float ic = 1.f / poly[k].z;
        float sx = (poly[k].x * ic + 1.f) * (0.5f * cp.W);
        float sy = (1.f - poly[k].y * ic) * (0.5f * cp.H);
        sp[k] = make_float2(sx, sy);
        sx0 = fminf(sx0, sx); sx1 = fmaxf(sx1, sx);
        sy0 = fminf(sy0, sy); sy1 = fmaxf(sy1, sy);
        mc = fminf(mc, poly[k].z); xc = fmaxf(xc, poly[k].z);
    }
    int x0 = max(0, int(floorf(sx0 - 0.1f))), x1 = min(cp.W - 1, int(ceilf(sx1 + 0.1f)));
    int y0 = max(0, int(floorf(sy0 - 0.1f))), y1 = min(cp.H - 1, int(ceilf(sy1 + 0.1f)));
    if (x0 > x1 || y0 > y1) return;
    int w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (!isb && (long long)w * h > 512) { big[atomicAdd(bc, 1)] = tid; return; }
    float area = (sp[1].x - sp[0].x)*(sp[2].y - sp[0].y) - (sp[1].y - sp[0].y)*(sp[2].x - sp[0].x);
    if (nv == 4 && fabsf(area) < 1e-4f)
        area = (sp[2].x - sp[0].x)*(sp[3].y - sp[0].y) - (sp[2].y - sp[0].y)*(sp[3].x - sp[0].x);
    float nx[4], ny[4], d[4], hd[4], hc[4];
    bool ue = fabsf(area) >= 1e-4f;
    if (ue) {
        float sg = area > 0 ? 1.f : -1.f;
        for (int k = 0; k < nv; k++) {
            float2 a = sp[k], b = sp[(k + 1) % nv];
            float ex = b.x - a.x, ey = b.y - a.y, ln = sqrtf(ex*ex + ey*ey);
            if (ln < 1e-6f) { nx[k]=ny[k]=0.f; d[k]=1e6f; hd[k]=hc[k]=0.f; continue; }
            float iv = sg / ln;
            nx[k] = -ey * iv; ny[k] = ex * iv;
            d[k] = -(nx[k]*a.x + ny[k]*a.y);
            float hg = 0.5f * (fabsf(nx[k]) + fabsf(ny[k]));
            hd[k] = -(hg + 0.04f); hc[k] = hg + 0.04f;
        }
    }
    float e1x=v1.x-v0.x, e1y=v1.y-v0.y, e1z=v1.z-v0.z;
    float e2x=v2.x-v0.x, e2y=v2.y-v0.y, e2z=v2.z-v0.z;
    float tx=e1y*e2z-e1z*e2y, ty=e1z*e2x-e1x*e2z, tz=e1x*e2y-e1y*e2x;
    float denom = tx*(v0.x-cp.ex) + ty*(v0.y-cp.ey) + tz*(v0.z-cp.ez);
    bool ud = ue && fabsf(denom) > 1e-9f;
    float ic00=0, dx_=0, dy_=0, hdic=0;
    if (ud) {
        float id = 1.f / denom;
        float nw = (tx*cp.wx + ty*cp.wy + tz*cp.wz) * id;
        float nu = (tx*cp.ux + ty*cp.uy + tz*cp.uz) * id;
        float nv2 = (tx*cp.vx + ty*cp.vy + tz*cp.vz) * id;
        dx_ = nu * (2.f / cp.W); dy_ = -nv2 * (2.f / cp.H);
        ic00 = nw - nu + nv2;
        hdic = 0.5f * (fabsf(dx_) + fabsf(dy_));
    }
    if (!p2 && !ud) return;
    float icf = 1.f / fmaxf(xc, 1e-4f), icc = 1.f / fmaxf(mc, 1e-4f);
    int tot = w * h;
    for (int idx = st; idx < tot; idx += sr) {
        int px = x0 + (idx % w), py = y0 + (idx / w), pi = py * cp.W + px;
        if (p2 && cf[pi]) continue;
        float cx = px + 0.5f, cy = py + 0.5f;
        if (ue) {
            bool sk = false;
            for (int k = 0; k < nv; k++) {
                float ev = nx[k]*cx + ny[k]*cy + d[k];
                if (p2 ? ev < hd[k] : ev < hc[k]) { sk = true; break; }
            }
            if (sk) continue;
        }
        if (!p2) {
            float ic = ic00 + dx_*cx + dy_*cy;
            float il = fmaxf(ic - hdic, icf), ih = fminf(ic + hdic, icc);
            if (il <= 1e-6f) continue;
            float cl = 1.f / ih, ch = 1.f / il;
            if (cl * mr < 0.002f) continue;
            atomicMin(&cb[pi], (uint64_t(__float_as_uint(ch)) << 32) | uint64_t(uint32_t(tid)));
        } else {
            unsigned long long best = cb[pi];
            if (best == 0xffffffffffffffffull) { cf[pi] = 1; continue; }
            if (int(uint32_t(best)) == tid) continue;
            float bch = __uint_as_float(uint32_t(best >> 32)), tcl = mc;
            if (ud) {
                float ih = fminf(ic00 + dx_*cx + dy_*cy + hdic, icc);
                if (ih <= 1e-6f) continue;
                tcl = fmaxf(mc, 1.f / ih);
            }
            if (tcl <= bch * 1.001f + 5e-4f) cf[pi] = 1;
        }
    }
}

__global__ void k_cam_p1(const Triangle* t, int n, CamProj cp, float mr, unsigned long long* cb, int* big, int* bc) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n) cam_raster_poly(i, t[i], cp, mr, cb, nullptr, big, bc, false, false, 0, 1);
}
__global__ void k_cam_p1_big(const Triangle* t, const int* big, CamProj cp, float mr, unsigned long long* cb) {
    cam_raster_poly(big[blockIdx.x], t[big[blockIdx.x]], cp, mr, cb, nullptr, nullptr, nullptr, false, true, threadIdx.x, blockDim.x);
}
__global__ void k_cam_p2(const Triangle* t, int n, CamProj cp, const unsigned long long* cb, uint8_t* cf, int* big, int* bc) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n) cam_raster_poly(i, t[i], cp, 0.f, const_cast<unsigned long long*>(cb), cf, big, bc, true, false, 0, 1);
}
__global__ void k_cam_p2_big(const Triangle* t, const int* big, CamProj cp, const unsigned long long* cb, uint8_t* cf) {
    cam_raster_poly(big[blockIdx.x], t[big[blockIdx.x]], cp, 0.f, const_cast<unsigned long long*>(cb), cf, nullptr, nullptr, true, true, threadIdx.x, blockDim.x);
}

// Conservative exact 2-layer light-space shadow depth envelope
__device__ __forceinline__ void sh_raster(int tid, const Triangle& t, const LightProj& lp,
                                          unsigned long long* m1, uint32_t* m2, uint32_t* zc,
                                          int* big, int* bc, bool is_p2, bool isb, int st, int sr) {
    float3 v0 = make_float3(t.v0[0], t.v0[1], t.v0[2]);
    float3 v1 = make_float3(t.v1[0], t.v1[1], t.v1[2]);
    float3 v2 = make_float3(t.v2[0], t.v2[1], t.v2[2]);
    auto pr = [&](float3 v) {
        return make_float3((lp.ux*v.x + lp.uy*v.y + lp.uz*v.z - lp.u0) * lp.inv_du,
                           (lp.vx*v.x + lp.vy*v.y + lp.vz*v.z - lp.v0) * lp.inv_dv,
                            lp.wx*v.x + lp.wy*v.y + lp.wz*v.z);
    };
    float3 p0 = pr(v0), p1 = pr(v1), p2 = pr(v2);
    int x0 = max(0, int(floorf(fminf(p0.x, fminf(p1.x, p2.x)) - 0.05f)));
    int x1 = min(lp.res - 1, int(ceilf(fmaxf(p0.x, fmaxf(p1.x, p2.x)) + 0.05f)));
    int y0 = max(0, int(floorf(fminf(p0.y, fminf(p1.y, p2.y)) - 0.05f)));
    int y1 = min(lp.res - 1, int(ceilf(fmaxf(p0.y, fmaxf(p1.y, p2.y)) + 0.05f)));
    if (x0 > x1 || y0 > y1) return;
    int w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (!isb && (long long)w * h > 512) { big[atomicAdd(bc, 1)] = tid; return; }
    float area = (p1.x - p0.x)*(p2.y - p0.y) - (p1.y - p0.y)*(p2.x - p0.x);
    float wmn = fminf(p0.z, fminf(p1.z, p2.z)), wmx = fmaxf(p0.z, fmaxf(p1.z, p2.z));
    bool ue = fabsf(area) > 1e-4f, cc = false;
    float n0x=0,n0y=0,d0=0,n1x=0,n1y=0,d1=0,n2x=0,n2y=0,d2=0,hd0=0,hd1=0,hd2=0,hc0=0,hc1=0,hc2=0,dwx=0,dwy=0,w00=0,hdw=0;
    if (ue) {
        float sg = area > 0 ? 1.f : -1.f;
        auto mk = [&](float3 a, float3 b, float& nx, float& ny, float& d, float& hd, float& hc) {
            float ex = b.x - a.x, ey = b.y - a.y, ln = sqrtf(ex*ex + ey*ey);
            if (ln < 1e-6f) return false;
            float iv = sg / ln; nx = -ey * iv; ny = ex * iv; d = -(nx*a.x + ny*a.y);
            float hg = 0.5f * (fabsf(nx) + fabsf(ny)); hd = -(hg + 0.05f); hc = hg + 0.05f;
            return true;
        };
        ue = mk(p0, p1, n0x, n0y, d0, hd0, hc0) && mk(p1, p2, n1x, n1y, d1, hd1, hc1) && mk(p2, p0, n2x, n2y, d2, hd2, hc2);
        if (ue) {
            float ia = 1.f / area;
            dwx = ((p1.z - p0.z)*(p2.y - p0.y) - (p2.z - p0.z)*(p1.y - p0.y)) * ia;
            dwy = ((p1.x - p0.x)*(p2.z - p0.z) - (p2.x - p0.x)*(p1.z - p0.z)) * ia;
            w00 = p0.z - dwx*p0.x - dwy*p0.y;
            hdw = 0.5f * (fabsf(dwx) + fabsf(dwy));
            float e1x=v1.x-v0.x, e1y=v1.y-v0.y, e1z=v1.z-v0.z;
            float e2x=v2.x-v0.x, e2y=v2.y-v0.y, e2z=v2.z-v0.z;
            cc = fabsf((e1y*e2z-e1z*e2y)*lp.wx + (e1z*e2x-e1x*e2z)*lp.wy + (e1x*e2y-e1y*e2x)*lp.wz) > 1e-6f;
        }
    }
    int tot = w * h;
    for (int idx = st; idx < tot; idx += sr) {
        int gx = x0 + (idx % w), gy = y0 + (idx / w);
        float cx = gx + 0.5f, cy = gy + 0.5f, e0=0, e1=0, e2=0;
        if (ue) {
            e0 = n0x*cx + n0y*cy + d0; if (e0 < hd0) continue;
            e1 = n1x*cx + n1y*cy + d1; if (e1 < hd1) continue;
            e2 = n2x*cx + n2y*cy + d2; if (e2 < hd2) continue;
        }
        int c = gy * lp.res + gx;
        float whi = wmx, wlo = wmn;
        if (ue) {
            float wc = w00 + dwx*cx + dwy*cy;
            whi = fminf(wmx, wc + hdw); wlo = fmaxf(wmn, wc - hdw);
        }
        uint32_t ho = float_to_ord(whi + 1e-3f);
        if (!is_p2) {
            atomicMax(&m1[c], (uint64_t(ho) << 32) | uint64_t(uint32_t(tid)));
            if (cc && e0 >= hc0 && e1 >= hc1 && e2 >= hc2) atomicMax(&zc[c], float_to_ord(wlo - 1e-3f));
        } else {
            if (int(uint32_t(m1[c])) != tid) atomicMax(&m2[c], ho);
        }
    }
}

__global__ void k_sh_p1(const Triangle* t, int n, LightProj lp, unsigned long long* m1, uint32_t* zc, int* big, int* bc) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n) sh_raster(i, t[i], lp, m1, nullptr, zc, big, bc, false, false, 0, 1);
}
__global__ void k_sh_p1_big(const Triangle* t, const int* big, LightProj lp, unsigned long long* m1, uint32_t* zc) {
    sh_raster(big[blockIdx.x], t[big[blockIdx.x]], lp, m1, nullptr, zc, nullptr, nullptr, false, true, threadIdx.x, blockDim.x);
}
__global__ void k_sh_p2(const Triangle* t, int n, LightProj lp, const unsigned long long* m1, uint32_t* m2, int* big, int* bc) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n) sh_raster(i, t[i], lp, const_cast<unsigned long long*>(m1), m2, nullptr, big, bc, true, false, 0, 1);
}
__global__ void k_sh_p2_big(const Triangle* t, const int* big, LightProj lp, const unsigned long long* m1, uint32_t* m2) {
    sh_raster(big[blockIdx.x], t[big[blockIdx.x]], lp, const_cast<unsigned long long*>(m1), m2, nullptr, nullptr, nullptr, true, true, threadIdx.x, blockDim.x);
}
__global__ void k_fill_u32(uint32_t* a, int n, uint32_t v) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n) a[i] = v;
}

__device__ __forceinline__ float safe_rcp(float d) {
    const float e = 8.271806125530277e-25f;
    return 1.f / (fabsf(d) > e ? d : (d < 0.f ? -e : e));
}

__device__ __forceinline__ bool tri_hit_mt(float4 v0, float4 e1, float4 e2,
                                           float3 ro, float3 rd, float limit, float& dist) {
    float px = rd.y*e2.z - rd.z*e2.y, py = rd.z*e2.x - rd.x*e2.z, pz = rd.x*e2.y - rd.y*e2.x;
    float det = e1.x*px + e1.y*py + e1.z*pz;
    if (fabsf(det) < 1e-10f) return false;
    float inv = 1.f / det;
    float sx = ro.x - v0.x, sy = ro.y - v0.y, sz = ro.z - v0.z;
    float u = (sx*px + sy*py + sz*pz) * inv;
    if (u < 0.f || u > 1.f) return false;
    float qx = sy*e1.z - sz*e1.y, qy = sz*e1.x - sx*e1.z, qz = sx*e1.y - sy*e1.x;
    float v = (rd.x*qx + rd.y*qy + rd.z*qz) * inv;
    if (v < 0.f || u + v > 1.f) return false;
    float d = (e2.x*qx + e2.y*qy + e2.z*qz) * inv;
    if (d <= 0.0002f || d >= limit) return false;
    dist = d;
    return true;
}

__device__ __forceinline__ bool tri_hit_raw(const Triangle& tr, float3 ro, float3 rd, float limit, float& dist) {
    float4 v0 = make_float4(tr.v0[0], tr.v0[1], tr.v0[2], 0.f);
    float4 e1 = make_float4(tr.v1[0]-v0.x, tr.v1[1]-v0.y, tr.v1[2]-v0.z, 0.f);
    float4 e2 = make_float4(tr.v2[0]-v0.x, tr.v2[1]-v0.y, tr.v2[2]-v0.z, 0.f);
    return tri_hit_mt(v0, e1, e2, ro, rd, limit, dist);
}

__device__ __forceinline__ void swap_ct(int& c0, float& t0, int& c1, float& t1) {
    if (t0 > t1) { int tc = c0; c0 = c1; c1 = tc; float tt = t0; t0 = t1; t1 = tt; }
}

__device__ __forceinline__ int bvh4_closest(const BVH4Node* __restrict__ bvh4,
                                            const float4* __restrict__ g0, const float4* __restrict__ g1,
                                            const float4* __restrict__ g2, const int* __restrict__ goid,
                                            float3 ro, float3 rd, float& hit_t) {
    float3 invd = make_float3(safe_rcp(rd.x), safe_rcp(rd.y), safe_rcp(rd.z));
    float3 ood = make_float3(-ro.x*invd.x, -ro.y*invd.y, -ro.z*invd.z);
    bool sx = invd.x < 0.f, sy = invd.y < 0.f, sz = invd.z < 0.f;
    float limit = 1e20f; int hit_id = -1;
    int stk[STK_CAP]; float tstk[STK_CAP]; int sp = 0, ni = 0;
    for (;;) {
        const BVH4Node nd = bvh4[ni];
        float4 x0=sx?nd.hx:nd.lx, x1=sx?nd.lx:nd.hx, y0=sy?nd.hy:nd.ly, y1=sy?nd.ly:nd.hy, z0=sz?nd.hz:nd.lz, z1=sz?nd.lz:nd.hz;
        float tn0=fmaxf(0.0002f,fmaxf(fmaf(x0.x,invd.x,ood.x),fmaxf(fmaf(y0.x,invd.y,ood.y),fmaf(z0.x,invd.z,ood.z))));
        float tx0=fminf(limit,  fminf(fmaf(x1.x,invd.x,ood.x),fminf(fmaf(y1.x,invd.y,ood.y),fmaf(z1.x,invd.z,ood.z))));
        float tn1=fmaxf(0.0002f,fmaxf(fmaf(x0.y,invd.x,ood.x),fmaxf(fmaf(y0.y,invd.y,ood.y),fmaf(z0.y,invd.z,ood.z))));
        float tx1=fminf(limit,  fminf(fmaf(x1.y,invd.x,ood.x),fminf(fmaf(y1.y,invd.y,ood.y),fmaf(z1.y,invd.z,ood.z))));
        float tn2=fmaxf(0.0002f,fmaxf(fmaf(x0.z,invd.x,ood.x),fmaxf(fmaf(y0.z,invd.y,ood.y),fmaf(z0.z,invd.z,ood.z))));
        float tx2=fminf(limit,  fminf(fmaf(x1.z,invd.x,ood.x),fminf(fmaf(y1.z,invd.y,ood.y),fmaf(z1.z,invd.z,ood.z))));
        float tn3=fmaxf(0.0002f,fmaxf(fmaf(x0.w,invd.x,ood.x),fmaxf(fmaf(y0.w,invd.y,ood.y),fmaf(z0.w,invd.z,ood.z))));
        float tx3=fminf(limit,  fminf(fmaf(x1.w,invd.x,ood.x),fminf(fmaf(y1.w,invd.y,ood.y),fmaf(z1.w,invd.z,ood.z))));
        int c0=nd.child.x, c1=nd.child.y, c2=nd.child.z, c3=nd.child.w;
        bool h0=tn0<=tx0, h1=tn1<=tx1, h2=tn2<=tx2, h3=tn3<=tx3;
        if ((h0&(c0<0))|(h1&(c1<0))|(h2&(c2<0))|(h3&(c3<0))) {
            auto tl = [&](int c) {
                int e=~c, b=e>>3, k=(e&7)+1;
                for (int j=0; j<k; j++) {
                    float d;
                    if (tri_hit_mt(g0[b+j], g1[b+j], g2[b+j], ro, rd, limit, d)) { limit = d; hit_id = goid[b+j]; }
                }
            };
            if (h0 && c0 < 0) { tl(c0); h0 = false; }
            if (h1 && c1 < 0) { tl(c1); h1 = false; }
            if (h2 && c2 < 0) { tl(c2); h2 = false; }
            if (h3 && c3 < 0) { tl(c3); h3 = false; }
        }
        int nint = int(h0) + int(h1) + int(h2) + int(h3);
        if (nint == 0) {
            int nx = -1; while (sp > 0) { sp--; if (tstk[sp] <= limit) { nx = stk[sp]; break; } }
            if (nx < 0) break; ni = nx; continue;
        }
        if (nint == 1) {
            ni = h0 ? c0 : h1 ? c1 : h2 ? c2 : c3;
            float tn = h0 ? tn0 : h1 ? tn1 : h2 ? tn2 : tn3;
            if (tn <= limit) continue;
            int nx = -1; while (sp > 0) { sp--; if (tstk[sp] <= limit) { nx = stk[sp]; break; } }
            if (nx < 0) break; ni = nx; continue;
        }
        if (!h0 || tn0 > limit) tn0 = 1e30f;
        if (!h1 || tn1 > limit) tn1 = 1e30f;
        if (!h2 || tn2 > limit) tn2 = 1e30f;
        if (!h3 || tn3 > limit) tn3 = 1e30f;
        swap_ct(c0, tn0, c1, tn1); swap_ct(c2, tn2, c3, tn3); swap_ct(c0, tn0, c2, tn2); swap_ct(c1, tn1, c3, tn3); swap_ct(c1, tn1, c2, tn2);
        if (tn0 < 1e30f) {
            if (tn3 < 1e30f && sp < STK_CAP) { stk[sp] = c3; tstk[sp] = tn3; sp++; }
            if (tn2 < 1e30f && sp < STK_CAP) { stk[sp] = c2; tstk[sp] = tn2; sp++; }
            if (tn1 < 1e30f && sp < STK_CAP) { stk[sp] = c1; tstk[sp] = tn1; sp++; }
            ni = c0; continue;
        }
        int nx = -1; while (sp > 0) { sp--; if (tstk[sp] <= limit) { nx = stk[sp]; break; } }
        if (nx < 0) break; ni = nx;
    }
    hit_t = limit;
    return hit_id;
}

__device__ __forceinline__ bool bvh4_any(const BVH4Node* __restrict__ bvh4,
                                         const float4* __restrict__ g0, const float4* __restrict__ g1,
                                         const float4* __restrict__ g2, float3 ro, float3 rd, float limit) {
    float3 invd = make_float3(safe_rcp(rd.x), safe_rcp(rd.y), safe_rcp(rd.z));
    float3 ood = make_float3(-ro.x*invd.x, -ro.y*invd.y, -ro.z*invd.z);
    bool sx = invd.x < 0.f, sy = invd.y < 0.f, sz = invd.z < 0.f;
    int stk[STK_CAP]; int sp = 0, ni = 0;
    for (;;) {
        const BVH4Node nd = bvh4[ni];
        float4 x0=sx?nd.hx:nd.lx, x1=sx?nd.lx:nd.hx, y0=sy?nd.hy:nd.ly, y1=sy?nd.ly:nd.hy, z0=sz?nd.hz:nd.lz, z1=sz?nd.lz:nd.hz;
        float tn0=fmaxf(0.0002f,fmaxf(fmaf(x0.x,invd.x,ood.x),fmaxf(fmaf(y0.x,invd.y,ood.y),fmaf(z0.x,invd.z,ood.z))));
        float tx0=fminf(limit,  fminf(fmaf(x1.x,invd.x,ood.x),fminf(fmaf(y1.x,invd.y,ood.y),fmaf(z1.x,invd.z,ood.z))));
        float tn1=fmaxf(0.0002f,fmaxf(fmaf(x0.y,invd.x,ood.x),fmaxf(fmaf(y0.y,invd.y,ood.y),fmaf(z0.y,invd.z,ood.z))));
        float tx1=fminf(limit,  fminf(fmaf(x1.y,invd.x,ood.x),fminf(fmaf(y1.y,invd.y,ood.y),fmaf(z1.y,invd.z,ood.z))));
        float tn2=fmaxf(0.0002f,fmaxf(fmaf(x0.z,invd.x,ood.x),fmaxf(fmaf(y0.z,invd.y,ood.y),fmaf(z0.z,invd.z,ood.z))));
        float tx2=fminf(limit,  fminf(fmaf(x1.z,invd.x,ood.x),fminf(fmaf(y1.z,invd.y,ood.y),fmaf(z1.z,invd.z,ood.z))));
        float tn3=fmaxf(0.0002f,fmaxf(fmaf(x0.w,invd.x,ood.x),fmaxf(fmaf(y0.w,invd.y,ood.y),fmaf(z0.w,invd.z,ood.z))));
        float tx3=fminf(limit,  fminf(fmaf(x1.w,invd.x,ood.x),fminf(fmaf(y1.w,invd.y,ood.y),fmaf(z1.w,invd.z,ood.z))));
        int c0=nd.child.x, c1=nd.child.y, c2=nd.child.z, c3=nd.child.w;
        bool h0=tn0<=tx0, h1=tn1<=tx1, h2=tn2<=tx2, h3=tn3<=tx3;
        if ((h0&(c0<0))|(h1&(c1<0))|(h2&(c2<0))|(h3&(c3<0))) {
            auto tl = [&](int c) -> bool {
                int e=~c, b=e>>3, k=(e&7)+1;
                for (int j=0; j<k; j++) {
                    float d;
                    if (tri_hit_mt(g0[b+j], g1[b+j], g2[b+j], ro, rd, limit, d)) return true;
                }
                return false;
            };
            if (h0 && c0 < 0) { if (tl(c0)) return true; h0 = false; }
            if (h1 && c1 < 0) { if (tl(c1)) return true; h1 = false; }
            if (h2 && c2 < 0) { if (tl(c2)) return true; h2 = false; }
            if (h3 && c3 < 0) { if (tl(c3)) return true; h3 = false; }
        }
        int nx = -1;
        if (h0) nx = c0;
        if (h1) { if (nx < 0) nx = c1; else if (sp < STK_CAP) stk[sp++] = c1; }
        if (h2) { if (nx < 0) nx = c2; else if (sp < STK_CAP) stk[sp++] = c2; }
        if (h3) { if (nx < 0) nx = c3; else if (sp < STK_CAP) stk[sp++] = c3; }
        if (nx >= 0) { ni = nx; continue; }
        if (sp == 0) return false;
        ni = stk[--sp];
    }
}

__launch_bounds__(BLOCK_SZ, LB_MIN_BLK)
__global__ void k_trace(Scene s, const Triangle* __restrict__ orig_tris, const BVH4Node* __restrict__ bvh4,
                        const float4* __restrict__ g0, const float4* __restrict__ g1,
                        const float4* __restrict__ g2, const int* __restrict__ goid,
                        const TriShade* __restrict__ shade,
                        const unsigned long long* __restrict__ cam_best, const uint8_t* __restrict__ cam_flag,
                        const unsigned long long* __restrict__ sh_max1, const uint32_t* __restrict__ sh_max2,
                        const uint32_t* __restrict__ sh_zcov,
                        LightProj lp, int use_cam, int use_sh,
                        float* __restrict__ out, int ps, int pc) {
    int local = blockIdx.x * blockDim.x + threadIdx.x;
    int total = pc * s.spp;
    if (local >= total) return;
    int pidx = ps + local / s.spp, sid = local % s.spp;
    int px = pidx % s.width, py = pidx / s.width;
    uint32_t key0 = s.seed + uint32_t(pidx) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu;
    float x = (float(px) + sample<float>(key0)) / float(s.width) * 2.f - 1.f;
    float y = 1.f - (float(py) + sample<float>(key0 ^ 0xa511e9b3u)) / float(s.height) * 2.f;
    float3 ro = make_float3(s.eye[0], s.eye[1], s.eye[2]);
    float3 rd = make_float3(s.w[0] + s.u[0]*x + s.v[0]*y,
                            s.w[1] + s.u[1]*x + s.v[1]*y,
                            s.w[2] + s.u[2]*x + s.v[2]*y);
    float rl = 1.f / sqrtf(rd.x*rd.x + rd.y*rd.y + rd.z*rd.z);
    rd.x *= rl; rd.y *= rl; rd.z *= rl;
    float3 ldir = make_float3(lp.wx, lp.wy, lp.wz);
    float3 res = make_float3(0.f, 0.f, 0.f);
    float thr = 1.f;

    for (int depth = 0; depth < s.max_depth; depth++) {
        float ht = 1e20f; int hid = -1; bool resolved = false;
        if (depth == 0 && use_cam && cam_flag[pidx] == 0) {
            unsigned long long best = cam_best[pidx];
            if (best == 0xffffffffffffffffull) { hid = -1; resolved = true; }
            else {
                int bid = int(uint32_t(best)); float d;
                if (tri_hit_raw(orig_tris[bid], ro, rd, 1e20f, d)) { hid = bid; ht = d; resolved = true; }
            }
        }
        if (!resolved) hid = bvh4_closest(bvh4, g0, g1, g2, goid, ro, rd, ht);
        if (hid < 0) {
            float a = 0.5f * (rd.y + 1.f), o = 1.f - a;
            res.x += thr * (0.95f*o + 0.40f*a);
            res.y += thr * (0.93f*o + 0.55f*a);
            res.z += thr * (0.95f*o + 0.85f*a);
            break;
        }
        TriShade sh = shade[hid];
        float3 n = make_float3(sh.n_mirror.x, sh.n_mirror.y, sh.n_mirror.z);
        float mir = sh.n_mirror.w;
        float ndr = n.x*rd.x + n.y*rd.y + n.z*rd.z;
        if (ndr > 0.f) { n.x = -n.x; n.y = -n.y; n.z = -n.z; ndr = -ndr; }
        float3 p = make_float3(ro.x + rd.x*ht + n.x*0.001f,
                               ro.y + rd.y*ht + n.y*0.001f,
                               ro.z + rd.z*ht + n.z*0.001f);
        float c = n.x*ldir.x + n.y*ldir.y + n.z*ldir.z;
        float vis = 0.f;
        if (c > 0.f) {
            bool sdone = false;
            if (use_sh) {
                int gx = int(floorf((lp.ux*p.x + lp.uy*p.y + lp.uz*p.z - lp.u0) * lp.inv_du));
                int gy = int(floorf((lp.vx*p.x + lp.vy*p.y + lp.vz*p.z - lp.v0) * lp.inv_dv));
                if (uint32_t(gx) >= lp.res || uint32_t(gy) >= lp.res) { vis = 1.f; sdone = true; }
                else {
                    float pw = lp.wx*p.x + lp.wy*p.y + lp.wz*p.z;
                    int cell = gy * lp.res + gx;
                    unsigned long long m1 = sh_max1[cell];
                    if (pw >= ord_to_float(uint32_t(m1 >> 32)) ||
                        (int(uint32_t(m1)) == hid && pw >= ord_to_float(sh_max2[cell]))) { vis = 1.f; sdone = true; }
                    else if (pw <= ord_to_float(sh_zcov[cell])) { vis = 0.f; sdone = true; }
                }
            }
            if (!sdone) vis = !bvh4_any(bvh4, g0, g1, g2, p, ldir, 1e20f) ? 1.f : 0.f;
        } else c = 0.f;

        int open = 0;
        if (s.ao > 0) {
            float3 ax = fabsf(n.z) < 0.8f ? make_float3(0.f, 0.f, 1.f) : make_float3(0.f, 1.f, 0.f);
            float3 tx = make_float3(ax.y*n.z - ax.z*n.y, ax.z*n.x - ax.x*n.z, ax.x*n.y - ax.y*n.x);
            float tl = 1.f / sqrtf(tx.x*tx.x + tx.y*tx.y + tx.z*tx.z);
            tx.x *= tl; tx.y *= tl; tx.z *= tl;
            float3 ty = make_float3(n.y*tx.z - n.z*tx.y, n.z*tx.x - n.x*tx.z, n.x*tx.y - n.y*tx.x);
            for (int a = 0; a < s.ao; a++) {
                uint32_t key = s.seed + uint32_t(pidx)*0x9e3779b9u + uint32_t(sid)*0x85ebca6bu +
                               uint32_t(depth)*0xc2b2ae35u + uint32_t(a)*0x27d4eb2du;
                float qx = 2.f * sample<float>(key ^ 0x68bc21ebu) - 1.f;
                float qy = 2.f * sample<float>(key ^ 0x02e5be93u) - 1.f;
                float qz = 0.25f + 0.75f * sample<float>(key ^ 0x967a889bu);
                float3 ad = make_float3(tx.x*qx + ty.x*qy + n.x*qz,
                                        tx.y*qx + ty.y*qy + n.y*qz,
                                        tx.z*qx + ty.z*qy + n.z*qz);
                float al = 1.f / sqrtf(ad.x*ad.x + ad.y*ad.y + ad.z*ad.z);
                ad.x *= al; ad.y *= al; ad.z *= al;
                if (!bvh4_any(bvh4, g0, g1, g2, p, ad, s.ao_radius)) open++;
            }
        }
        float amb = s.ao > 0 ? float(open) / float(s.ao) : 1.f;
        float val = (0.08f + 0.20f*amb + 0.72f*c*vis) * thr * (1.f - mir);
        res.x += sh.color.x * val; res.y += sh.color.y * val; res.z += sh.color.z * val;
        thr *= mir;
        if (mir == 0.f) break;
        ro = p;
        float t2 = 2.f * ndr;
        float3 rf = make_float3(rd.x - n.x*t2, rd.y - n.y*t2, rd.z - n.z*t2);
        float rfl = 1.f / sqrtf(rf.x*rf.x + rf.y*rf.y + rf.z*rf.z);
        rd = make_float3(rf.x*rfl, rf.y*rfl, rf.z*rfl);
    }
    float inv = 1.f / float(s.spp);
    atomicAdd(&out[3*pidx + 0], res.x * inv);
    atomicAdd(&out[3*pidx + 1], res.y * inv);
    atomicAdd(&out[3*pidx + 2], res.z * inv);
}

static CamProj make_cam_proj(const Scene& s, float& mr) {
    CamProj cp{};
    double u[3]={s.u[0],s.u[1],s.u[2]}, v[3]={s.v[0],s.v[1],s.v[2]}, w[3]={s.w[0],s.w[1],s.w[2]};
    double c00=v[1]*w[2]-v[2]*w[1], c01=-(v[0]*w[2]-v[2]*w[0]), c02=v[0]*w[1]-v[1]*w[0];
    double det = u[0]*c00 + u[1]*c01 + u[2]*c02;
    if (std::fabs(det) < 1e-12) { cp.valid = 0; mr = 1.f; return cp; }
    double id = 1.0 / det;
    cp.r0x=float(c00*id); cp.r0y=float(c01*id); cp.r0z=float(c02*id);
    cp.r1x=float(-(u[1]*w[2]-u[2]*w[1])*id); cp.r1y=float((u[0]*w[2]-u[2]*w[0])*id); cp.r1z=float(-(u[0]*w[1]-u[1]*w[0])*id);
    cp.r2x=float((u[1]*v[2]-u[2]*v[1])*id); cp.r2y=float(-(u[0]*v[2]-u[2]*v[0])*id); cp.r2z=float((u[0]*v[1]-u[1]*v[0])*id);
    cp.ex=s.eye[0]; cp.ey=s.eye[1]; cp.ez=s.eye[2];
    cp.wx=s.w[0]; cp.wy=s.w[1]; cp.wz=s.w[2];
    cp.ux=s.u[0]; cp.uy=s.u[1]; cp.uz=s.u[2];
    cp.vx=s.v[0]; cp.vy=s.v[1]; cp.vz=s.v[2];
    cp.W=s.width; cp.H=s.height; cp.valid=1;
    mr = float(1.0 / std::max(std::sqrt(double(cp.r2x)*cp.r2x + double(cp.r2y)*cp.r2y + double(cp.r2z)*cp.r2z), 1e-12));
    return cp;
}

static LightProj make_light_proj(const Scene& s, const float* vb) {
    LightProj lp{};
    double lx=s.light[0], ly=s.light[1], lz=s.light[2];
    double ll = 1.0 / std::sqrt(lx*lx + ly*ly + lz*lz);
    lx *= ll; ly *= ll; lz *= ll;
    double ax=0, ay=std::fabs(lz)<0.8?0:1, az=std::fabs(lz)<0.8?1:0;
    double ux=ay*lz-az*ly, uy=az*lx-ax*lz, uz=ax*ly-ay*lx;
    double ul = 1.0 / std::sqrt(ux*ux + uy*uy + uz*uz);
    ux *= ul; uy *= ul; uz *= ul;
    double vx=ly*uz-lz*uy, vy=lz*ux-lx*uz, vz=lx*uy-ly*ux;
    lp.ux=float(ux); lp.uy=float(uy); lp.uz=float(uz);
    lp.vx=float(vx); lp.vy=float(vy); lp.vz=float(vz);
    lp.wx=float(lx); lp.wy=float(ly); lp.wz=float(lz);
    float u0=1e30f, u1=-1e30f, v0=1e30f, v1=-1e30f;
    for (int m = 0; m < 8; m++) {
        float x = (m & 1) ? vb[3] : vb[0], y = (m & 2) ? vb[4] : vb[1], z = (m & 4) ? vb[5] : vb[2];
        float u = lp.ux*x + lp.uy*y + lp.uz*z, v = lp.vx*x + lp.vy*y + lp.vz*z;
        u0 = std::min(u0, u); u1 = std::max(u1, u); v0 = std::min(v0, v); v1 = std::max(v1, v);
    }
    u0 -= 0.01f; u1 += 0.01f; v0 -= 0.01f; v1 += 0.01f;
    lp.res = SHADOW_RES; lp.u0 = u0; lp.v0 = v0;
    lp.inv_du = float(lp.res) / std::max(u1 - u0, 1e-4f);
    lp.inv_dv = float(lp.res) / std::max(v1 - v0, 1e-4f);
    return lp;
}

void init(int max_triangles, int max_pixels, int max_samples) {
    g.max_tris = max_triangles;
    g.max_refs = max_triangles + std::min(max_triangles, PRESPLIT_CAP);
    g.max_pixels = max_pixels;
    g.max_samples = max_samples;
    ck(cudaStreamCreate(&g.stream));
    ck(cudaMalloc(&g.d_tris, size_t(std::max(1, max_triangles)) * sizeof(Triangle)));
    ck(cudaMalloc(&g.d_bounds, 16 * sizeof(float)));
    ck(cudaHostAlloc(&g.h_bounds, 16 * sizeof(float), cudaHostAllocDefault));
    ck(cudaMalloc(&g.d_tri_box, size_t(std::max(1, max_triangles)) * sizeof(AABB)));
    ck(cudaMalloc(&g.d_ref_box, size_t(std::max(1, g.max_refs)) * sizeof(AABB)));
    ck(cudaMalloc(&g.d_ref_tri, size_t(std::max(1, g.max_refs)) * sizeof(int)));
    ck(cudaMalloc(&g.d_morton[0], size_t(std::max(1, g.max_refs)) * sizeof(uint32_t)));
    ck(cudaMalloc(&g.d_morton[1], size_t(std::max(1, g.max_refs)) * sizeof(uint32_t)));
    ck(cudaMalloc(&g.d_indices[0], size_t(std::max(1, g.max_refs)) * sizeof(int)));
    ck(cudaMalloc(&g.d_indices[1], size_t(std::max(1, g.max_refs)) * sizeof(int)));
    ck(cudaMalloc(&g.d_b2, size_t(std::max(1, g.max_refs)) * sizeof(B2Node)));
    ck(cudaMalloc(&g.d_leaf_parent, size_t(std::max(1, g.max_refs)) * sizeof(int)));
    ck(cudaMalloc(&g.d_bvh4, size_t(std::max(1, g.max_refs)) * sizeof(BVH4Node)));
    ck(cudaMalloc(&g.d_g0, size_t(std::max(1, g.max_refs)) * sizeof(float4)));
    ck(cudaMalloc(&g.d_g1, size_t(std::max(1, g.max_refs)) * sizeof(float4)));
    ck(cudaMalloc(&g.d_g2, size_t(std::max(1, g.max_refs)) * sizeof(float4)));
    ck(cudaMalloc(&g.d_goid, size_t(std::max(1, g.max_refs)) * sizeof(int)));
    ck(cudaMalloc(&g.d_shade, size_t(std::max(1, max_triangles)) * sizeof(TriShade)));
    ck(cudaMalloc(&g.d_queue[0], size_t(std::max(1, g.max_refs)) * sizeof(CollapseItem)));
    ck(cudaMalloc(&g.d_queue[1], size_t(std::max(1, g.max_refs)) * sizeof(CollapseItem)));
    ck(cudaMalloc(&g.d_counters, 16 * sizeof(int)));
    ck(cudaHostAlloc(&g.h_counters, 16 * sizeof(int), cudaHostAllocDefault));
    ck(cudaMalloc(&g.d_cam_best, size_t(std::max(1, max_pixels)) * sizeof(unsigned long long)));
    ck(cudaMalloc(&g.d_cam_flag, size_t(std::max(1, max_pixels)) * sizeof(uint8_t)));
    ck(cudaMalloc(&g.d_cam_big, size_t(std::max(1, max_triangles)) * sizeof(int)));
    ck(cudaMalloc(&g.d_sh_max1, size_t(SHADOW_RES) * SHADOW_RES * sizeof(unsigned long long)));
    ck(cudaMalloc(&g.d_sh_max2, size_t(SHADOW_RES) * SHADOW_RES * sizeof(uint32_t)));
    ck(cudaMalloc(&g.d_sh_zcov, size_t(SHADOW_RES) * SHADOW_RES * sizeof(uint32_t)));
    ck(cudaMalloc(&g.d_sh_big, size_t(std::max(1, max_triangles)) * sizeof(int)));
    g.sort_temp_bytes = 0;
    ck(cub::DeviceRadixSort::SortPairs(nullptr, g.sort_temp_bytes, g.d_morton[0], g.d_morton[1],
                                       g.d_indices[0], g.d_indices[1], std::max(1, g.max_refs), 0, 30, g.stream));
    ck(cudaMalloc(&g.d_sort_temp, std::max<size_t>(1, g.sort_temp_bytes)));
}

void render(const Scene& s, float* device_rgb) {
    int n = s.triangle_count, npix = s.width * s.height;
    ck(cudaMemcpyAsync(g.d_tris, s.triangles, size_t(n) * sizeof(Triangle), cudaMemcpyHostToDevice, g.stream));
    ck(cudaMemsetAsync(device_rgb, 0, size_t(npix) * 3 * sizeof(float), g.stream));
    k_reset_bounds<<<1, 1, 0, g.stream>>>(g.d_bounds);
    k_prep_tris<<<(n + 255) / 256, 256, 0, g.stream>>>(g.d_tris, g.d_tri_box, g.d_shade, g.d_bounds, n);
    ck(cudaMemcpyAsync(g.h_bounds, g.d_bounds, 12 * sizeof(float), cudaMemcpyDeviceToHost, g.stream));

    AABB* rb = g.d_tri_box;
    int nrefs = n;
    if (n >= 256 && g.max_refs > n) {
        ck(cudaMemcpyAsync(&g.d_counters[3], &n, sizeof(int), cudaMemcpyHostToDevice, g.stream));
        k_presplit<<<(n + 255) / 256, 256, 0, g.stream>>>(g.d_tris, g.d_tri_box, g.d_bounds,
                                                          g.d_ref_box, g.d_ref_tri, g.d_counters, n, g.max_refs);
        ck(cudaMemcpyAsync(&nrefs, &g.d_counters[3], sizeof(int), cudaMemcpyDeviceToHost, g.stream));
        ck(cudaStreamSynchronize(g.stream));
        nrefs = std::min(std::max(nrefs, n), g.max_refs);
        rb = g.d_ref_box;
    } else {
        k_init_ref_tri<<<(n + 255) / 256, 256, 0, g.stream>>>(g.d_ref_tri, n);
        ck(cudaStreamSynchronize(g.stream));
    }

    if (nrefs == 1) {
        ck(cudaMemsetAsync(g.d_indices[1], 0, sizeof(int), g.stream));
    } else {
        k_morton<<<(nrefs + 255) / 256, 256, 0, g.stream>>>(rb, g.d_bounds, g.d_morton[0], g.d_indices[0], nrefs);
        size_t tb = g.sort_temp_bytes;
        ck(cub::DeviceRadixSort::SortPairs(g.d_sort_temp, tb, g.d_morton[0], g.d_morton[1],
                                           g.d_indices[0], g.d_indices[1], nrefs, 0, 30, g.stream));
        k_build_radix<<<(nrefs - 1 + 255) / 256, 256, 0, g.stream>>>(g.d_morton[1], g.d_b2, g.d_leaf_parent, nrefs);
        if (nrefs >= TR_BLK)
            k_trbvh<<<(nrefs + TR_BLK - 1) / TR_BLK, TR_BLK, 0, g.stream>>>(g.d_b2, g.d_leaf_parent, rb, g.d_indices[1], nrefs);
        else
            k_refit_b2<<<(nrefs + 255) / 256, 256, 0, g.stream>>>(rb, g.d_indices[1], g.d_b2, g.d_leaf_parent, nrefs);
    }

    k_init_root_collapse<<<1, 1, 0, g.stream>>>(g.d_queue[0], g.d_counters, nrefs);
    int cc = 1, qi = 0;
    while (cc > 0) {
        int ni = qi ^ 1;
        ck(cudaMemsetAsync(&g.d_counters[2], 0, sizeof(int), g.stream));
        k_collapse_bvh4<<<(cc + 127) / 128, 128, 0, g.stream>>>(
            g.d_b2, rb, g.d_indices[1], g.d_ref_tri, g.d_tris,
            g.d_queue[qi], cc, g.d_queue[ni], g.d_bvh4,
            g.d_g0, g.d_g1, g.d_g2, g.d_goid, g.d_counters);
        ck(cudaMemcpyAsync(g.h_counters, g.d_counters, 3 * sizeof(int), cudaMemcpyDeviceToHost, g.stream));
        ck(cudaStreamSynchronize(g.stream));
        cc = g.h_counters[2];
        qi = ni;
    }

    uint32_t* hb = reinterpret_cast<uint32_t*>(g.h_bounds);
    float vb[6];
    for (int k = 0; k < 6; k++) vb[k] = ord_to_float(hb[6 + k]);
    LightProj lp = make_light_proj(s, vb);
    int use_cam = (s.spp >= 4 && n >= 16);
    int use_sh  = (s.spp >= 4 && n >= 16);
    float mr = 1.f;
    CamProj cp = make_cam_proj(s, mr);
    if (!cp.valid) use_cam = 0;

    if (use_cam) {
        ck(cudaMemsetAsync(g.d_cam_best, 0xff, size_t(npix) * sizeof(unsigned long long), g.stream));
        ck(cudaMemsetAsync(g.d_cam_flag, 0, size_t(npix) * sizeof(uint8_t), g.stream));
        ck(cudaMemsetAsync(&g.d_counters[4], 0, sizeof(int), g.stream));
        k_cam_p1<<<(n + 255) / 256, 256, 0, g.stream>>>(g.d_tris, n, cp, mr, g.d_cam_best, g.d_cam_big, &g.d_counters[4]);
        int nb = 0;
        ck(cudaMemcpyAsync(&nb, &g.d_counters[4], sizeof(int), cudaMemcpyDeviceToHost, g.stream));
        ck(cudaStreamSynchronize(g.stream));
        if (nb > 0) k_cam_p1_big<<<nb, 256, 0, g.stream>>>(g.d_tris, g.d_cam_big, cp, mr, g.d_cam_best);
        ck(cudaMemsetAsync(&g.d_counters[4], 0, sizeof(int), g.stream));
        k_cam_p2<<<(n + 255) / 256, 256, 0, g.stream>>>(g.d_tris, n, cp, g.d_cam_best, g.d_cam_flag, g.d_cam_big, &g.d_counters[4]);
        ck(cudaMemcpyAsync(&nb, &g.d_counters[4], sizeof(int), cudaMemcpyDeviceToHost, g.stream));
        ck(cudaStreamSynchronize(g.stream));
        if (nb > 0) k_cam_p2_big<<<nb, 256, 0, g.stream>>>(g.d_tris, g.d_cam_big, cp, g.d_cam_best, g.d_cam_flag);
    }

    if (use_sh) {
        int cells = lp.res * lp.res;
        uint32_t neg = float_to_ord(-1e30f);
        ck(cudaMemsetAsync(g.d_sh_max1, 0, size_t(cells) * sizeof(unsigned long long), g.stream));
        k_fill_u32<<<(cells + 255) / 256, 256, 0, g.stream>>>(g.d_sh_max2, cells, neg);
        k_fill_u32<<<(cells + 255) / 256, 256, 0, g.stream>>>(g.d_sh_zcov, cells, neg);
        ck(cudaMemsetAsync(&g.d_counters[5], 0, sizeof(int), g.stream));
        k_sh_p1<<<(n + 255) / 256, 256, 0, g.stream>>>(g.d_tris, n, lp, g.d_sh_max1, g.d_sh_zcov, g.d_sh_big, &g.d_counters[5]);
        int nb = 0;
        ck(cudaMemcpyAsync(&nb, &g.d_counters[5], sizeof(int), cudaMemcpyDeviceToHost, g.stream));
        ck(cudaStreamSynchronize(g.stream));
        if (nb > 0) k_sh_p1_big<<<nb, 256, 0, g.stream>>>(g.d_tris, g.d_sh_big, lp, g.d_sh_max1, g.d_sh_zcov);
        ck(cudaMemsetAsync(&g.d_counters[5], 0, sizeof(int), g.stream));
        k_sh_p2<<<(n + 255) / 256, 256, 0, g.stream>>>(g.d_tris, n, lp, g.d_sh_max1, g.d_sh_max2, g.d_sh_big, &g.d_counters[5]);
        ck(cudaMemcpyAsync(&nb, &g.d_counters[5], sizeof(int), cudaMemcpyDeviceToHost, g.stream));
        ck(cudaStreamSynchronize(g.stream));
        if (nb > 0) k_sh_p2_big<<<nb, 256, 0, g.stream>>>(g.d_tris, g.d_sh_big, lp, g.d_sh_max1, g.d_sh_max2);
    }

    Scene ds = s;
    ds.triangles = nullptr;
    int wps = std::max(1, (s.ao + 1) * s.max_depth);
    int max_sb = std::max(s.spp, std::min(1 << 24, (1 << 26) / wps));
    int pb = std::max(1, max_sb / s.spp);
    for (int ps = 0; ps < npix; ps += pb) {
        int pc = std::min(pb, npix - ps), tot = pc * s.spp;
        k_trace<<<(tot + BLOCK_SZ - 1) / BLOCK_SZ, BLOCK_SZ, 0, g.stream>>>(
            ds, g.d_tris, g.d_bvh4, g.d_g0, g.d_g1, g.d_g2, g.d_goid, g.d_shade,
            g.d_cam_best, g.d_cam_flag, g.d_sh_max1, g.d_sh_max2, g.d_sh_zcov,
            lp, use_cam, use_sh, device_rgb, ps, pc);
    }
    ck(cudaGetLastError());
}
