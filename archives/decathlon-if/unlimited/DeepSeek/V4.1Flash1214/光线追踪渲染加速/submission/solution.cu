// Accelerated CUDA ray tracer: parallel CPU SAH BVH build + optimized GPU traversal.
#include "rt.h"
#include "render_math.cuh"
#include <cuda_runtime.h>
#include <cstdint>
#include <cmath>
#include <vector>
#include <algorithm>
#include <thread>
#include <mutex>
#include <condition_variable>
#include <deque>
#include <atomic>
#include <xmmintrin.h>
#include <cstring>

#ifndef LEAF_SIZE
#define LEAF_SIZE 8
#endif
#ifndef BINS
#define BINS 4
#endif
#ifndef CT_VAL
#define CT_VAL 1.0f
#endif
#ifndef PAR_MIN
#define PAR_MIN 256
#endif
#define STACK_SIZE 80
#define NODE_CHUNK 512

struct alignas(16) Node {
    float lo[3];
    int left;
    float hi[3];
    int count;
};
static_assert(sizeof(Node) == 32, "node size");

struct TriG { float v0[3], e1[3], e2[3]; };
struct TriM { float color[3], mirror; };
struct alignas(16) Tri2D { float4 c0; float4 c1; }; // c0=(uA,uB,vA,vB), c1=(a0,b0,flag,0)
struct ShadowGrid {
    const Tri2D* tri2d;
    const int* cellStart;
    const int* refs;
    const int* state;
    float ux, uy, uz, vx, vy, vz;
    float minA, minB, invCell;
    int nx, ny;
};
#define GRID_MAX_DIM 512
#define GRID_MAX_CELLS (GRID_MAX_DIM * GRID_MAX_DIM)

static Triangle* g_raw = nullptr;
static TriG* g_geom = nullptr;
static TriM* g_mat = nullptr;
static Node* g_nodes = nullptr;
static uint32_t* g_order = nullptr;
static Tri2D* g_tri2d = nullptr;
static int* g_cellStart = nullptr;
static int* g_cursor = nullptr;
static int* g_refs = nullptr;
static int* g_gridState = nullptr;
static int* g_gridBad = nullptr;
static unsigned long long* g_totalSpans = nullptr;
static size_t g_maxRefs = 0;
static int g_maxNodes = 0;
static int g_gridNx = 1, g_gridNy = 1;
static float g_gridInvCell = 1.0f;
static float g_gridMinA = 0.0f, g_gridMinB = 0.0f;

struct Prim { float lo[3], hi[3]; int id; };
static std::vector<Prim> h_prim;
static std::vector<Node> h_nodes;
static std::vector<uint32_t> h_order;

struct Task { int b, e, depth, id; };

static std::mutex g_mtx;
static std::condition_variable g_cv;
static std::deque<Task> g_queue;
static int g_active = 0;
static bool g_done = false;
static std::atomic<int> g_nextId;
static Prim* g_P;
static Node* g_N;

static thread_local int tl_base = 0, tl_count = 0;

static inline int allocPair() {
    if (tl_count == 0) {
        tl_base = g_nextId.fetch_add(NODE_CHUNK, std::memory_order_relaxed);
        tl_count = NODE_CHUNK;
    }
    int id = tl_base;
    tl_base += 2;
    tl_count -= 2;
    return id;
}

static inline float area3(const float* a, const float* b) {
    float x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
    return x * y + y * z + z * x;
}

static void pushTask(const Task& t) {
    std::lock_guard<std::mutex> lk(g_mtx);
    g_queue.push_back(t);
    g_cv.notify_one();
}

static void buildRec(int b, int e, int depth, int id) {
    Prim* P = g_P;
    Node& nd = g_N[id];
    float lo[3] = {1e30f, 1e30f, 1e30f};
    float hi[3] = {-1e30f, -1e30f, -1e30f};
    float clo[3] = {1e30f, 1e30f, 1e30f};
    float chi[3] = {-1e30f, -1e30f, -1e30f};
    {
        __m128 vlo = _mm_set1_ps(1e30f), vhi = _mm_set1_ps(-1e30f);
        __m128 vclo = _mm_set1_ps(1e30f), vchi = _mm_set1_ps(-1e30f);
        const __m128 half = _mm_set1_ps(0.5f);
        const __m128 mask = _mm_castsi128_ps(_mm_set_epi32(0, -1, -1, -1));
        for (int i = b; i < e; i++) {
            const Prim& p = P[i];
            __m128 l = _mm_and_ps(_mm_loadu_ps(p.lo), mask);
            __m128 h = _mm_and_ps(_mm_loadu_ps(p.hi), mask);
            vlo = _mm_min_ps(vlo, l);
            vhi = _mm_max_ps(vhi, h);
            __m128 c = _mm_mul_ps(_mm_add_ps(l, h), half);
            vclo = _mm_min_ps(vclo, c);
            vchi = _mm_max_ps(vchi, c);
        }
        alignas(16) float t0[4], t1[4], t2[4], t3[4];
        _mm_store_ps(t0, vlo); _mm_store_ps(t1, vhi);
        _mm_store_ps(t2, vclo); _mm_store_ps(t3, vchi);
        for (int k = 0; k < 3; k++) {
            lo[k] = t0[k]; hi[k] = t1[k]; clo[k] = t2[k]; chi[k] = t3[k];
        }
    }
    nd.lo[0] = lo[0] - 1e-5f; nd.lo[1] = lo[1] - 1e-5f; nd.lo[2] = lo[2] - 1e-5f;
    nd.hi[0] = hi[0] + 1e-5f; nd.hi[1] = hi[1] + 1e-5f; nd.hi[2] = hi[2] + 1e-5f;
    nd.left = 0;
    nd.count = 0;
    int cnt = e - b;
    if (cnt <= 2 || (depth >= 60 && cnt <= 15)) {
        nd.left = b;
        nd.count = cnt;
        return;
    }
    if (depth >= 60) {
        int axis = 0;
        for (int k = 1; k < 3; k++) {
            if (chi[k] - clo[k] > chi[axis] - clo[axis]) axis = k;
        }
        int mid = (b + e) / 2;
        std::nth_element(P + b, P + mid, P + e, [axis](const Prim& a, const Prim& bb) {
            return (a.lo[axis] + a.hi[axis]) < (bb.lo[axis] + bb.hi[axis]);
        });
        int l = allocPair();
        nd.left = l;
        nd.count = 0;
        buildRec(b, mid, depth + 1, l);
        buildRec(mid, e, depth + 1, l + 1);
        return;
    }
    float extv[3] = {chi[0] - clo[0], chi[1] - clo[1], chi[2] - clo[2]};
    int ax0 = 0, ax1 = 1;
    if (extv[1] > extv[0]) { ax0 = 1; ax1 = 0; }
    if (extv[2] > extv[ax0]) { ax1 = ax0; ax0 = 2; }
    else if (extv[2] > extv[ax1]) { ax1 = 2; }
    int axes[2] = {ax0, ax1};
    float best = 1e30f;
    int bestAxis = -1, bestBin = 0;
    {
        const int k0 = axes[0], k1 = axes[1];
        const float ext0 = chi[k0] - clo[k0];
        const float ext1 = chi[k1] - clo[k1];
        const bool do0 = ext0 >= 1e-9f;
        const bool do1 = ext1 >= 1e-9f;
        const float scale0 = do0 ? float(BINS) / ext0 * (1.0f - 1e-6f) : 0.0f;
        const float scale1 = do1 ? float(BINS) / ext1 * (1.0f - 1e-6f) : 0.0f;
        int bc0[BINS], bc1[BINS];
        alignas(16) float blo0[BINS][4], bhi0[BINS][4], blo1[BINS][4], bhi1[BINS][4];
        for (int j = 0; j < BINS; j++) {
            bc0[j] = 0; bc1[j] = 0;
            blo0[j][0] = blo0[j][1] = blo0[j][2] = blo0[j][3] = 1e30f;
            bhi0[j][0] = bhi0[j][1] = bhi0[j][2] = bhi0[j][3] = -1e30f;
            blo1[j][0] = blo1[j][1] = blo1[j][2] = blo1[j][3] = 1e30f;
            bhi1[j][0] = bhi1[j][1] = bhi1[j][2] = bhi1[j][3] = -1e30f;
        }
        if (do0 || do1) {
            const float c00 = clo[k0], c10 = clo[k1];
            const __m128 mask = _mm_castsi128_ps(_mm_set_epi32(0, -1, -1, -1));
            for (int i = b; i < e; i++) {
                const Prim& p = P[i];
                __m128 l = _mm_and_ps(_mm_loadu_ps(p.lo), mask);
                __m128 h = _mm_and_ps(_mm_loadu_ps(p.hi), mask);
                if (do0) {
                    float c = (p.lo[k0] + p.hi[k0]) * 0.5f;
                    int j = int((c - c00) * scale0);
                    if (j < 0) j = 0;
                    if (j >= BINS) j = BINS - 1;
                    bc0[j]++;
                    __m128 bl = _mm_load_ps(blo0[j]);
                    __m128 bh = _mm_load_ps(bhi0[j]);
                    _mm_store_ps(blo0[j], _mm_min_ps(bl, l));
                    _mm_store_ps(bhi0[j], _mm_max_ps(bh, h));
                }
                if (do1) {
                    float c = (p.lo[k1] + p.hi[k1]) * 0.5f;
                    int j = int((c - c10) * scale1);
                    if (j < 0) j = 0;
                    if (j >= BINS) j = BINS - 1;
                    bc1[j]++;
                    __m128 bl = _mm_load_ps(blo1[j]);
                    __m128 bh = _mm_load_ps(bhi1[j]);
                    _mm_store_ps(blo1[j], _mm_min_ps(bl, l));
                    _mm_store_ps(bhi1[j], _mm_max_ps(bh, h));
                }
            }
        }
        for (int aa = 0; aa < 2; aa++) {
            int k = axes[aa];
            bool dok = (aa == 0) ? do0 : do1;
            if (!dok) continue;
            int* bc = (aa == 0) ? bc0 : bc1;
            float (*blo)[4] = (aa == 0) ? blo0 : blo1;
            float (*bhi)[4] = (aa == 0) ? bhi0 : bhi1;
            float rarea[BINS];
            int rcnt[BINS];
            float alo[4] = {1e30f, 1e30f, 1e30f, 1e30f};
            float ahi[4] = {-1e30f, -1e30f, -1e30f, -1e30f};
            int ac = 0;
            for (int j = BINS - 1; j > 0; j--) {
                ac += bc[j];
                for (int q = 0; q < 3; q++) {
                    if (blo[j][q] < alo[q]) alo[q] = blo[j][q];
                    if (bhi[j][q] > ahi[q]) ahi[q] = bhi[j][q];
                }
                rcnt[j] = ac;
                rarea[j] = ac ? area3(alo, ahi) : 0.0f;
            }
            alo[0] = alo[1] = alo[2] = 1e30f;
            ahi[0] = ahi[1] = ahi[2] = -1e30f;
            ac = 0;
            for (int j = 1; j < BINS; j++) {
                ac += bc[j - 1];
                for (int q = 0; q < 3; q++) {
                    if (blo[j - 1][q] < alo[q]) alo[q] = blo[j - 1][q];
                    if (bhi[j - 1][q] > ahi[q]) ahi[q] = bhi[j - 1][q];
                }
                if (!ac || !rcnt[j]) continue;
                float c = area3(alo, ahi) * ac + rarea[j] * rcnt[j];
                if (c < best) {
                    best = c;
                    bestAxis = k;
                    bestBin = j;
                }
            }
        }
    }
    float parentArea = area3(lo, hi);
    float splitCost = CT_VAL + (parentArea > 0.0f ? best / parentArea : float(cnt));
    if (cnt <= LEAF_SIZE && float(cnt) <= splitCost) {
        nd.left = b;
        nd.count = cnt;
        return;
    }
    int mid = -1;
    if (bestAxis >= 0) {
        int k = bestAxis;
        float ext = chi[k] - clo[k];
        float scale = float(BINS) / ext * (1.0f - 1e-6f);
        float c0 = clo[k];
        int i = b, j = e - 1;
        while (i <= j) {
            while (i <= j) {
                const Prim& p = P[i];
                float c = (p.lo[k] + p.hi[k]) * 0.5f;
                int bin = int((c - c0) * scale);
                if (bin >= BINS) bin = BINS - 1;
                if (bin >= bestBin) break;
                i++;
            }
            while (i <= j) {
                const Prim& p = P[j];
                float c = (p.lo[k] + p.hi[k]) * 0.5f;
                int bin = int((c - c0) * scale);
                if (bin >= BINS) bin = BINS - 1;
                if (bin < bestBin) break;
                j--;
            }
            if (i < j) {
                Prim tmp = P[i];
                P[i] = P[j];
                P[j] = tmp;
                i++;
                j--;
            } else break;
        }
        mid = i;
    }
    if (mid <= b || mid >= e) {
        if (cnt <= 15) {
            nd.left = b;
            nd.count = cnt;
            return;
        }
        int axis = 0;
        for (int k = 1; k < 3; k++) {
            if (chi[k] - clo[k] > chi[axis] - clo[axis]) axis = k;
        }
        mid = (b + e) / 2;
        std::nth_element(P + b, P + mid, P + e, [axis](const Prim& a, const Prim& bb) {
            return (a.lo[axis] + a.hi[axis]) < (bb.lo[axis] + bb.hi[axis]);
        });
    }
    int l = allocPair();
    nd.left = l;
    nd.count = 0;
    int lc = mid - b, rc = e - mid;
    if (lc > PAR_MIN && rc > PAR_MIN) {
        pushTask({b, mid, depth + 1, l});
        pushTask({mid, e, depth + 1, l + 1});
    } else if (lc > PAR_MIN) {
        pushTask({b, mid, depth + 1, l});
        buildRec(mid, e, depth + 1, l + 1);
    } else if (rc > PAR_MIN) {
        buildRec(b, mid, depth + 1, l);
        pushTask({mid, e, depth + 1, l + 1});
    } else {
        buildRec(b, mid, depth + 1, l);
        buildRec(mid, e, depth + 1, l + 1);
    }
}

static void workerLoop() {
    for (;;) {
        Task t;
        {
            std::unique_lock<std::mutex> lk(g_mtx);
            g_cv.wait(lk, [] { return !g_queue.empty() || g_done; });
            if (g_queue.empty()) return;
            t = g_queue.front();
            g_queue.pop_front();
            g_active++;
        }
        buildRec(t.b, t.e, t.depth, t.id);
        {
            std::lock_guard<std::mutex> lk(g_mtx);
            g_active--;
            if (g_queue.empty() && g_active == 0) {
                g_done = true;
                g_cv.notify_all();
            }
        }
    }
}


__global__ void k_gridPre(const TriG* __restrict__ geom, Tri2D* __restrict__ t2d,
                          float ux, float uy, float uz, float vx, float vy, float vz,
                          float minA, float minB, float invCell, int nx, int ny,
                          unsigned long long* __restrict__ totalSpans, int* __restrict__ bad, int N) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    unsigned long long span = 0;
    int badLocal = 0;
    if (i < N) {
        const TriG& g = geom[i];
        float p0x = g.v0[0], p0y = g.v0[1], p0z = g.v0[2];
        float p1x = p0x + g.e1[0], p1y = p0y + g.e1[1], p1z = p0z + g.e1[2];
        float p2x = p0x + g.e2[0], p2y = p0y + g.e2[1], p2z = p0z + g.e2[2];
        float a0 = p0x*ux + p0y*uy + p0z*uz;
        float b0 = p0x*vx + p0y*vy + p0z*vz;
        float a1 = p1x*ux + p1y*uy + p1z*uz;
        float b1 = p1x*vx + p1y*vy + p1z*vz;
        float a2 = p2x*ux + p2y*uy + p2z*uz;
        float b2 = p2x*vx + p2y*vy + p2z*vz;
        Tri2D td;
        float a10 = a1 - a0, b10 = b1 - b0;
        float a20 = a2 - a0, b20 = b2 - b0;
        float det = a10 * b20 - a20 * b10;
        if (fabsf(det) < 1e-10f) {
            td.c0 = make_float4(0.f, 0.f, 0.f, 0.f);
            td.c1 = make_float4(a0, b0, 1.f, 0.f);
        } else {
            float invDet = 1.0f / det;
            td.c0 = make_float4(b20 * invDet, -a20 * invDet, -b10 * invDet, a10 * invDet);
            td.c1 = make_float4(a0, b0, 0.f, 0.f);
        }
        t2d[i] = td;
        const float eps = 2e-3f;
        float mina = fminf(fminf(a0, a1), a2) - eps;
        float maxa = fmaxf(fmaxf(a0, a1), a2) + eps;
        float minb = fminf(fminf(b0, b1), b2) - eps;
        float maxb = fmaxf(fmaxf(b0, b1), b2) + eps;
        int x0 = (int)floorf((mina - minA) * invCell);
        int x1 = (int)floorf((maxa - minA) * invCell);
        int y0 = (int)floorf((minb - minB) * invCell);
        int y1 = (int)floorf((maxb - minB) * invCell);
        if (x0 < 0) x0 = 0;
        if (y0 < 0) y0 = 0;
        if (x1 >= nx) x1 = nx - 1;
        if (y1 >= ny) y1 = ny - 1;
        if (x0 <= x1 && y0 <= y1) {
            int sx = x1 - x0 + 1, sy = y1 - y0 + 1;
            int sp = sx * sy;
            if (sp > 32768) badLocal = 1;
            else span = (unsigned long long)sp;
        }
    }
    __shared__ unsigned long long shs[256];
    __shared__ int shb[256];
    int tid = threadIdx.x;
    shs[tid] = span;
    shb[tid] = badLocal;
    __syncthreads();
    for (int off = 128; off > 0; off >>= 1) {
        if (tid < off) { shs[tid] += shs[tid + off]; shb[tid] |= shb[tid + off]; }
        __syncthreads();
    }
    if (tid == 0) {
        if (shs[0]) atomicAdd(totalSpans, shs[0]);
        if (shb[0]) *bad = 1;
    }
}

__global__ void k_gridPrep(int* __restrict__ state, unsigned long long* __restrict__ totalSpans,
                           const int* __restrict__ bad, unsigned long long maxRefs) {
    if (threadIdx.x == 0) {
        unsigned long long t = *totalSpans;
        *state = ((*bad == 0) && t > 0 && t <= maxRefs && t < 0x7fffffffULL) ? 1 : 0;
    }
}

__global__ void k_gridCount(const TriG* __restrict__ geom, const int* __restrict__ state,
                            int* __restrict__ counts,
                            float ux, float uy, float uz, float vx, float vy, float vz,
                            float minA, float minB, float invCell, int nx, int ny, int N) {
    if (*state != 1) return;
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= N) return;
    const TriG& g = geom[i];
    float p0x = g.v0[0], p0y = g.v0[1], p0z = g.v0[2];
    float p1x = p0x + g.e1[0], p1y = p0y + g.e1[1], p1z = p0z + g.e1[2];
    float p2x = p0x + g.e2[0], p2y = p0y + g.e2[1], p2z = p0z + g.e2[2];
    float a0 = p0x*ux + p0y*uy + p0z*uz;
    float b0 = p0x*vx + p0y*vy + p0z*vz;
    float a1 = p1x*ux + p1y*uy + p1z*uz;
    float b1 = p1x*vx + p1y*vy + p1z*vz;
    float a2 = p2x*ux + p2y*uy + p2z*uz;
    float b2 = p2x*vx + p2y*vy + p2z*vz;
    const float eps = 2e-3f;
    float mina = fminf(fminf(a0, a1), a2) - eps;
    float maxa = fmaxf(fmaxf(a0, a1), a2) + eps;
    float minb = fminf(fminf(b0, b1), b2) - eps;
    float maxb = fmaxf(fmaxf(b0, b1), b2) + eps;
    int x0 = (int)floorf((mina - minA) * invCell);
    int x1 = (int)floorf((maxa - minA) * invCell);
    int y0 = (int)floorf((minb - minB) * invCell);
    int y1 = (int)floorf((maxb - minB) * invCell);
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 >= nx) x1 = nx - 1;
    if (y1 >= ny) y1 = ny - 1;
    for (int y = y0; y <= y1; y++) {
        int base = y * nx;
        for (int x = x0; x <= x1; x++) atomicAdd(&counts[base + x], 1);
    }
}

__global__ void k_gridScan(int* __restrict__ cellStart, int* __restrict__ cursor,
                           const int* __restrict__ state, const unsigned long long* __restrict__ totalSpans,
                           int nCells) {
    if (*state != 1) return;
    int tid = threadIdx.x;
    int nthreads = blockDim.x;
    int chunk = (nCells + nthreads - 1) / nthreads;
    int lo = tid * chunk;
    int hi = lo + chunk;
    if (hi > nCells) hi = nCells;
    int sum = 0;
    for (int i = lo; i < hi; i++) sum += cellStart[i];
    __shared__ int sh[1024];
    sh[tid] = sum;
    __syncthreads();
    for (int off = 1; off < nthreads; off <<= 1) {
        int v = (tid >= off) ? sh[tid - off] : 0;
        __syncthreads();
        sh[tid] += v;
        __syncthreads();
    }
    int running = (tid > 0) ? sh[tid - 1] : 0;
    for (int i = lo; i < hi; i++) {
        int c = cellStart[i];
        cellStart[i] = running;
        cursor[i] = running;
        running += c;
    }
    if (tid == 0) cellStart[nCells] = (int)(*totalSpans);
}

__global__ void k_gridScatter(const TriG* __restrict__ geom, const int* __restrict__ state,
                              int* __restrict__ cursor, int* __restrict__ refs,
                              float ux, float uy, float uz, float vx, float vy, float vz,
                              float minA, float minB, float invCell, int nx, int ny, int N) {
    if (*state != 1) return;
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= N) return;
    const TriG& g = geom[i];
    float p0x = g.v0[0], p0y = g.v0[1], p0z = g.v0[2];
    float p1x = p0x + g.e1[0], p1y = p0y + g.e1[1], p1z = p0z + g.e1[2];
    float p2x = p0x + g.e2[0], p2y = p0y + g.e2[1], p2z = p0z + g.e2[2];
    float a0 = p0x*ux + p0y*uy + p0z*uz;
    float b0 = p0x*vx + p0y*vy + p0z*vz;
    float a1 = p1x*ux + p1y*uy + p1z*uz;
    float b1 = p1x*vx + p1y*vy + p1z*vz;
    float a2 = p2x*ux + p2y*uy + p2z*uz;
    float b2 = p2x*vx + p2y*vy + p2z*vz;
    const float eps = 2e-3f;
    float mina = fminf(fminf(a0, a1), a2) - eps;
    float maxa = fmaxf(fmaxf(a0, a1), a2) + eps;
    float minb = fminf(fminf(b0, b1), b2) - eps;
    float maxb = fmaxf(fmaxf(b0, b1), b2) + eps;
    int x0 = (int)floorf((mina - minA) * invCell);
    int x1 = (int)floorf((maxa - minA) * invCell);
    int y0 = (int)floorf((minb - minB) * invCell);
    int y1 = (int)floorf((maxb - minB) * invCell);
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 >= nx) x1 = nx - 1;
    if (y1 >= ny) y1 = ny - 1;
    for (int y = y0; y <= y1; y++) {
        int base = y * nx;
        for (int x = x0; x <= x1; x++) {
            int pos = atomicAdd(&cursor[base + x], 1);
            refs[pos] = i;
        }
    }
}

__global__ void k_reorder(const Triangle* __restrict__ raw, const uint32_t* __restrict__ order,
                          TriG* __restrict__ geom, TriM* __restrict__ mat, int n) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i >= n) return;
    uint32_t id = order[i];
    Triangle t = raw[id];
    TriG g;
    g.v0[0] = t.v0[0]; g.v0[1] = t.v0[1]; g.v0[2] = t.v0[2];
    g.e1[0] = t.v1[0] - t.v0[0]; g.e1[1] = t.v1[1] - t.v0[1]; g.e1[2] = t.v1[2] - t.v0[2];
    g.e2[0] = t.v2[0] - t.v0[0]; g.e2[1] = t.v2[1] - t.v0[1]; g.e2[2] = t.v2[2] - t.v0[2];
    geom[i] = g;
    TriM m;
    m.color[0] = t.color[0]; m.color[1] = t.color[1]; m.color[2] = t.color[2];
    m.mirror = t.mirror;
    mat[i] = m;
}

struct HitR { float t; int id; };

__device__ __forceinline__ bool triHit(const TriG& g, const V<float>& o, const V<float>& d,
                                       float limit, float& dist) {
    V<float> a(g.v0[0], g.v0[1], g.v0[2]);
    V<float> e1(g.e1[0], g.e1[1], g.e1[2]);
    V<float> e2(g.e2[0], g.e2[1], g.e2[2]);
    V<float> p = d.cross(e2);
    float det = e1.dot(p);
    if (fabsf(det) < 1e-10f) return false;
    float inv; asm("rcp.approx.ftz.f32 %0, %1;" : "=f"(inv) : "f"(det));
    V<float> s = o - a;
    float u = s.dot(p) * inv;
    if (u < 0.0f || u > 1.0f) return false;
    V<float> q = s.cross(e1);
    float v = d.dot(q) * inv;
    if (v < 0.0f || u + v > 1.0f) return false;
    float dd = e2.dot(q) * inv;
    if (dd <= 0.0002f || dd >= limit) return false;
    dist = dd;
    return true;
}

__device__ __forceinline__ float inv_comp(float x) {
    return (fabsf(x) < 1e-30f) ? copysignf(1e30f, x) : 1.0f / x;
}

__device__ __forceinline__ bool boxHit(const float4& a, const float4& b,
                                       float oix, float oiy, float oiz,
                                       float ix, float iy, float iz, float limit, float& tnear) {
    float t1 = __fmaf_rn(a.x, ix, oix), t2 = __fmaf_rn(b.x, ix, oix);
    float txlo = fminf(t1, t2), txhi = fmaxf(t1, t2);
    t1 = __fmaf_rn(a.y, iy, oiy); t2 = __fmaf_rn(b.y, iy, oiy);
    float tylo = fminf(t1, t2), tyhi = fmaxf(t1, t2);
    t1 = __fmaf_rn(a.z, iz, oiz); t2 = __fmaf_rn(b.z, iz, oiz);
    float tzlo = fminf(t1, t2), tzhi = fmaxf(t1, t2);
    float tmin = fmaxf(fmaxf(0.0002f, txlo), fmaxf(tylo, tzlo));
    float tmax = fminf(fminf(limit, txhi), fminf(tyhi, tzhi));
    tnear = tmin;
    return tmin <= tmax;
}

__device__ __forceinline__ HitR closest(const Node* __restrict__ nodes, const TriG* __restrict__ geom,
                                        const V<float>& ro, const V<float>& rd, float limit,
                                        float ix, float iy, float iz) {
    HitR hit;
    hit.t = limit;
    hit.id = -1;
    const float4* np = reinterpret_cast<const float4*>(nodes);
    float oix = -ro.x * ix, oiy = -ro.y * iy, oiz = -ro.z * iz;
    float tn;
    float4 ca = np[0], cb = np[1];
    if (!boxHit(ca, cb, oix, oiy, oiz, ix, iy, iz, limit, tn)) return hit;
    int stack[STACK_SIZE];
    int sp = 0;
    while (true) {
        int count = __float_as_int(cb.w);
        int left = __float_as_int(ca.w);
        if (count > 0) {
            for (int i = 0; i < count; i++) {
                float d;
                if (triHit(geom[left + i], ro, rd, hit.t, d)) {
                    hit.t = d;
                    hit.id = left + i;
                }
            }
            if (sp == 0) break;
            int idx = stack[--sp];
            ca = np[2 * idx];
            cb = np[2 * idx + 1];
        } else {
            int l0 = left, l1 = left + 1;
            const float4* cp = np + 2 * l0;
            float4 a0 = cp[0], b0 = cp[1];
            float4 a1 = cp[2], b1 = cp[3];
            float s0, s1;
            bool h0 = boxHit(a0, b0, oix, oiy, oiz, ix, iy, iz, hit.t, s0);
            bool h1 = boxHit(a1, b1, oix, oiy, oiz, ix, iy, iz, hit.t, s1);
            if (h0 && h1) {
                if (s0 < s1) { stack[sp++] = l1; ca = a0; cb = b0; }
                else { stack[sp++] = l0; ca = a1; cb = b1; }
            } else if (h0) {
                ca = a0; cb = b0;
            } else if (h1) {
                ca = a1; cb = b1;
            } else {
                if (sp == 0) break;
                int idx = stack[--sp];
                ca = np[2 * idx];
                cb = np[2 * idx + 1];
            }
        }
    }
    return hit;
}

__device__ __forceinline__ bool blocked(const Node* __restrict__ nodes, const TriG* __restrict__ geom,
                                        const V<float>& ro, const V<float>& rd, float limit,
                                        float ix, float iy, float iz, int skipId) {
    const float4* np = reinterpret_cast<const float4*>(nodes);
    float oix = -ro.x * ix, oiy = -ro.y * iy, oiz = -ro.z * iz;
    float tn;
    float4 ca = np[0], cb = np[1];
    if (!boxHit(ca, cb, oix, oiy, oiz, ix, iy, iz, limit, tn)) return false;
    int stack[STACK_SIZE];
    int sp = 0;
    while (true) {
        int count = __float_as_int(cb.w);
        int left = __float_as_int(ca.w);
        if (count > 0) {
            for (int i = 0; i < count; i++) {
                int tid = left + i;
                if (tid == skipId) continue;
                float d;
                if (triHit(geom[tid], ro, rd, limit, d)) return true;
            }
            if (sp == 0) return false;
            int idx = stack[--sp];
            ca = np[2 * idx];
            cb = np[2 * idx + 1];
        } else {
            int l0 = left, l1 = left + 1;
            const float4* cp = np + 2 * l0;
            float4 a0 = cp[0], b0 = cp[1];
            float4 a1 = cp[2], b1 = cp[3];
            float s0, s1;
            bool h0 = boxHit(a0, b0, oix, oiy, oiz, ix, iy, iz, limit, s0);
            bool h1 = boxHit(a1, b1, oix, oiy, oiz, ix, iy, iz, limit, s1);
            if (h0 && h1) {
                if (s0 < s1) { stack[sp++] = l1; ca = a0; cb = b0; }
                else { stack[sp++] = l0; ca = a1; cb = b1; }
            } else if (h0) {
                ca = a0; cb = b0;
            } else if (h1) {
                ca = a1; cb = b1;
            } else {
                if (sp == 0) return false;
                int idx = stack[--sp];
                ca = np[2 * idx];
                cb = np[2 * idx + 1];
            }
        }
    }
}


__device__ __forceinline__ bool gridBlocked(const ShadowGrid& g, const TriG* __restrict__ geom,
                                            const V<float>& p, const V<float>& lunit, float limit) {
    float a = p.x * g.ux + p.y * g.uy + p.z * g.uz;
    float b = p.x * g.vx + p.y * g.vy + p.z * g.vz;
    int cx = (int)floorf((a - g.minA) * g.invCell);
    int cy = (int)floorf((b - g.minB) * g.invCell);
    if (cx < 0) cx = 0; else if (cx >= g.nx) cx = g.nx - 1;
    if (cy < 0) cy = 0; else if (cy >= g.ny) cy = g.ny - 1;
    int cell = cy * g.nx + cx;
    int st = g.cellStart[cell], en = g.cellStart[cell + 1];
    const Tri2D* t2 = g.tri2d;
    const int* refs = g.refs;
    for (int k = st; k < en; k++) {
        int tri = refs[k];
        Tri2D td = t2[tri];
        float da = a - td.c1.x, db = b - td.c1.y;
        float u = td.c0.x * da + td.c0.y * db;
        float v = td.c0.z * da + td.c0.w * db;
        if (td.c1.z > 0.5f || (u >= -1e-2f && v >= -1e-2f && u + v <= 1.01f)) {
            float d;
            if (triHit(geom[tri], p, lunit, limit, d)) return true;
        }
    }
    return false;
}

__device__ __forceinline__ V<float> radiance_dev(const Scene& s, int pixel, int sid,
        const Node* __restrict__ nodes, const TriG* __restrict__ geom,
        const TriM* __restrict__ mat, const V<float>& lunit,
        const ShadowGrid& grid, int useGrid) {
    V<float> result;
    V<float> through(1.0f, 1.0f, 1.0f);
    Ray<float> r = camera<float>(s, pixel, sid);
    float lix = inv_comp(lunit.x), liy = inv_comp(lunit.y), liz = inv_comp(lunit.z);
    for (int depth = 0; depth < s.max_depth; depth++) {
        float idx = inv_comp(r.d.x), idy = inv_comp(r.d.y), idz = inv_comp(r.d.z);
        HitR hit = closest(nodes, geom, r.o, r.d, 1e20f, idx, idy, idz);
        if (hit.id < 0) {
            result = result + through * sky(r.d);
            break;
        }
        const TriG& g = geom[hit.id];
        const TriM& m = mat[hit.id];
        V<float> e1(g.e1[0], g.e1[1], g.e1[2]);
        V<float> e2(g.e2[0], g.e2[1], g.e2[2]);
        V<float> n = e1.cross(e2).unit();
        if (n.dot(r.d) > 0) n = n * (-1.0f);
        V<float> p = r.o + r.d * hit.t + n * 0.001f;
        float mirror = m.mirror;
        V<float> col(m.color[0], m.color[1], m.color[2]);
        if (mirror != 1.0f) {
            float cosine = n.dot(lunit);
            if (cosine < 0) cosine = 0;
            float visible = 0.0f;
            if (cosine > 0) {
                bool blow;
                if (useGrid) blow = gridBlocked(grid, geom, p, lunit, 1e20f);
                else blow = blocked(nodes, geom, p, lunit, 1e20f, lix, liy, liz, -1);
                visible = blow ? 0.0f : 1.0f;
            }
            int open = 0;
            if (s.ao > 0) {
                V<float> axis = fabsf(n.z) < 0.8f ? V<float>(0, 0, 1) : V<float>(0, 1, 0);
                V<float> tx = axis.cross(n).unit();
                V<float> ty = n.cross(tx);
                for (int a = 0; a < s.ao; a++) {
                    uint32_t key = s.seed + uint32_t(pixel) * 0x9e3779b9u + uint32_t(sid) * 0x85ebca6bu
                                 + uint32_t(depth) * 0xc2b2ae35u + uint32_t(a) * 0x27d4eb2du;
                    float x = 2.0f * sample<float>(key ^ 0x68bc21ebu) - 1.0f;
                    float y = 2.0f * sample<float>(key ^ 0x02e5be93u) - 1.0f;
                    float z = 0.25f + 0.75f * sample<float>(key ^ 0x967a889bu);
                    V<float> dir = (tx * x + ty * y + n * z).unit();
                    open += !blocked(nodes, geom, p, dir, s.ao_radius,
                                     inv_comp(dir.x), inv_comp(dir.y), inv_comp(dir.z), hit.id);
                }
            }
            float ambient = s.ao ? float(open) / float(s.ao) : 1.0f;
            float value = 0.08f + 0.20f * ambient + 0.72f * cosine * visible;
            result = result + through * col * (value * (1.0f - mirror));
        }
        through = through * mirror;
        if (mirror == 0.0f) break;
        V<float> rd = r.d - n * (2.0f * r.d.dot(n));
        r = {p, rd.unit()};
    }
    return result;
}

__global__ __launch_bounds__(256, 5) void traceKernel(Scene s, const Node* __restrict__ nodes,
        const TriG* __restrict__ geom, const TriM* __restrict__ mat,
        float* __restrict__ out, int totalSamples, ShadowGrid grid) {
    const int tid = threadIdx.x;
    const int g = blockIdx.x * 256 + tid;
    const bool valid = g < totalSamples;
    int pixel = 0;
    int sid = 0;
    V<float> c(0.0f, 0.0f, 0.0f);
    if (valid) {
        pixel = g / s.spp;
        sid = g - pixel * s.spp;
        V<float> l = V<float>(s.light[0], s.light[1], s.light[2]).unit();
        int useGrid = (grid.state && (*grid.state == 1)) ? 1 : 0;
        c = radiance_dev(s, pixel, sid, nodes, geom, mat, l, grid, useGrid);
    }
    uint32_t pix = valid ? (uint32_t)pixel : 0xffffffffu;
    const uint32_t mask = 0xffffffffu;
    for (int off = 16; off > 0; off >>= 1) {
        uint32_t opix = __shfl_down_sync(mask, pix, off);
        float ox = __shfl_down_sync(mask, c.x, off);
        float oy = __shfl_down_sync(mask, c.y, off);
        float oz = __shfl_down_sync(mask, c.z, off);
        int lane = tid & 31;
        if (lane + off < 32 && opix == pix) {
            c.x += ox; c.y += oy; c.z += oz;
        }
    }
    uint32_t prev = __shfl_up_sync(mask, pix, 1);
    int lane = tid & 31;
    if (valid && (lane == 0 || prev != pix)) {
        float invs = 1.0f / float(s.spp);
        atomicAdd(&out[3 * (size_t)pixel], c.x * invs);
        atomicAdd(&out[3 * (size_t)pixel + 1], c.y * invs);
        atomicAdd(&out[3 * (size_t)pixel + 2], c.z * invs);
    }
}

void init(int max_triangles, int max_pixels, int max_samples) {
    (void)max_pixels; (void)max_samples;
    int mt = max_triangles;
    g_maxNodes = 2 * mt + 8192;
    cudaMalloc(&g_raw, size_t(mt) * sizeof(Triangle));
    cudaMalloc(&g_geom, size_t(mt) * sizeof(TriG));
    cudaMalloc(&g_mat, size_t(mt) * sizeof(TriM));
    cudaMalloc(&g_nodes, size_t(g_maxNodes) * sizeof(Node));
    cudaMalloc(&g_order, size_t(mt) * sizeof(uint32_t));
    cudaMalloc(&g_tri2d, size_t(mt) * sizeof(Tri2D));
    cudaMalloc(&g_cellStart, size_t(GRID_MAX_CELLS + 1) * sizeof(int));
    cudaMalloc(&g_cursor, size_t(GRID_MAX_CELLS) * sizeof(int));
    g_maxRefs = std::min<size_t>((size_t)mt * 64, (size_t)16 * 1024 * 1024);
    cudaMalloc(&g_refs, g_maxRefs * sizeof(int));
    cudaMalloc(&g_gridState, sizeof(int));
    cudaMalloc(&g_gridBad, sizeof(int));
    cudaMalloc(&g_totalSpans, sizeof(unsigned long long));
    h_prim.resize(mt);
    h_nodes.resize(g_maxNodes);
    h_order.resize(mt);
    cudaFuncSetAttribute(traceKernel, cudaFuncAttributePreferredSharedMemoryCarveout, cudaSharedmemCarveoutMaxL1);
}

void render(const Scene& s, float* out) {
    const int N = s.triangle_count;
    const int W = s.width, H = s.height, SPP = s.spp;
    std::thread rawCopyTh([&] {
        cudaMemcpy(g_raw, s.triangles, size_t(N) * sizeof(Triangle), cudaMemcpyHostToDevice);
    });

    // Light-space orthonormal basis (float)
    float gux, guy, guz, gvx, gvy, gvz;
    {
        double lx = s.light[0], ly = s.light[1], lz = s.light[2];
        double ll = sqrt(lx*lx + ly*ly + lz*lz);
        if (ll < 1e-30) { lx = 0; ly = 0; lz = -1; ll = 1; }
        lx /= ll; ly /= ll; lz /= ll;
        double rx = 0, ry = 0, rz = 1;
        if (fabs(lz) > 0.9) { rx = 0; ry = 1; rz = 0; }
        double ux = ly*rz - lz*ry, uy = lz*rx - lx*rz, uz = lx*ry - ly*rx;
        double ul = sqrt(ux*ux + uy*uy + uz*uz);
        ux /= ul; uy /= ul; uz /= ul;
        double vx = ly*uz - lz*uy, vy = lz*ux - lx*uz, vz = lx*uy - ly*ux;
        gux = (float)ux; guy = (float)uy; guz = (float)uz;
        gvx = (float)vx; gvy = (float)vy; gvz = (float)vz;
    }
    float pminA[8], pmaxA[8], pminB[8], pmaxB[8];
    // Compute per-primitive bounds and projected bbox (parallel).
    {
        const Triangle* tris = s.triangles;
        Prim* P = h_prim.data();
        auto fillRange = [tris, P, &pminA, &pmaxA, &pminB, &pmaxB, gux, guy, guz, gvx, gvy, gvz](int lo, int hi, int ti) {
        float mnA = 1e30f, mxA = -1e30f, mnB = 1e30f, mxB = -1e30f;
        for (int i = lo; i < hi; i++) {
            const Triangle& t = tris[i];
            float lo0 = t.v0[0], lo1 = t.v0[1], lo2 = t.v0[2];
            float hi0 = lo0, hi1 = lo1, hi2 = lo2;
            #define UPD(v) do { if(v[0]<lo0)lo0=v[0]; if(v[0]>hi0)hi0=v[0]; \
                if(v[1]<lo1)lo1=v[1]; if(v[1]>hi1)hi1=v[1]; if(v[2]<lo2)lo2=v[2]; if(v[2]>hi2)hi2=v[2]; } while(0)
            UPD(t.v1); UPD(t.v2);
            #undef UPD
            P[i].lo[0] = lo0; P[i].lo[1] = lo1; P[i].lo[2] = lo2;
            P[i].hi[0] = hi0; P[i].hi[1] = hi1; P[i].hi[2] = hi2;
            P[i].id = i;
            const float* vp[3] = {t.v0, t.v1, t.v2};
            for (int vi = 0; vi < 3; vi++) {
                const float* q = vp[vi];
                float a = q[0]*gux + q[1]*guy + q[2]*guz;
                float b = q[0]*gvx + q[1]*gvy + q[2]*gvz;
                if (a < mnA) mnA = a; if (a > mxA) mxA = a;
                if (b < mnB) mnB = b; if (b > mxB) mxB = b;
            }
        }
        pminA[ti] = mnA; pmaxA[ti] = mxA; pminB[ti] = mnB; pmaxB[ti] = mxB;
        };
        int nf = 8;
        std::thread fth[8];
        for (int k = 1; k < nf; k++) fth[k] = std::thread(fillRange, N * k / nf, N * (k + 1) / nf, k);
        fillRange(0, N / nf, 0);
        for (int k = 1; k < nf; k++) fth[k].join();
    }
    float gridMinA = 1e30f, gridMaxA = -1e30f, gridMinB = 1e30f, gridMaxB = -1e30f;
    for (int k = 0; k < 8; k++) {
        if (pminA[k] < gridMinA) gridMinA = pminA[k];
        if (pmaxA[k] > gridMaxA) gridMaxA = pmaxA[k];
        if (pminB[k] < gridMinB) gridMinB = pminB[k];
        if (pmaxB[k] > gridMaxB) gridMaxB = pmaxB[k];
    }
    {
        float ea = gridMaxA - gridMinA, eb = gridMaxB - gridMinB;
        float pad = 0.01f * (ea > eb ? ea : eb) + 0.01f;
        gridMinA -= pad; gridMaxA += pad; gridMinB -= pad; gridMaxB += pad;
        ea = gridMaxA - gridMinA; eb = gridMaxB - gridMinB;
        float extmax = ea > eb ? ea : eb;
        float cellSize = extmax / float(GRID_MAX_DIM);
        if (!(cellSize > 0.0f)) cellSize = 1.0f;
        int nx = (int)ceilf(ea / cellSize); if (nx < 1) nx = 1; if (nx > GRID_MAX_DIM) nx = GRID_MAX_DIM;
        int ny = (int)ceilf(eb / cellSize); if (ny < 1) ny = 1; if (ny > GRID_MAX_DIM) ny = GRID_MAX_DIM;
        g_gridNx = nx; g_gridNy = ny;
        g_gridInvCell = 1.0f / cellSize;
        g_gridMinA = gridMinA; g_gridMinB = gridMinB;
    }
    g_P = h_prim.data();
    g_N = h_nodes.data();
    g_nextId.store(2, std::memory_order_relaxed);
    g_queue.clear();
    g_active = 0;
    g_done = false;
    tl_count = 0; tl_base = 0;
    g_queue.push_back({0, N, 0, 0});
    int nthreads = 12;
    std::thread th[12];
    for (int i = 1; i < nthreads; i++) th[i] = std::thread(workerLoop);
    workerLoop();
    for (int i = 1; i < nthreads; i++) th[i].join();
    int nodeCount = g_nextId.load();
    if (nodeCount > g_maxNodes) nodeCount = g_maxNodes;

    uint32_t* ord = h_order.data();
    for (int i = 0; i < N; i++) ord[i] = (uint32_t)g_P[i].id;

    rawCopyTh.join();
    cudaMemcpy(g_order, ord, size_t(N) * sizeof(uint32_t), cudaMemcpyHostToDevice);
    cudaMemcpy(g_nodes, h_nodes.data(), size_t(nodeCount) * sizeof(Node), cudaMemcpyHostToDevice);

    const int threads = 256;
    k_reorder<<<(N + threads - 1) / threads, threads>>>(g_raw, g_order, g_geom, g_mat, N);

    int nCells = g_gridNx * g_gridNy;
    cudaMemsetAsync(g_totalSpans, 0, sizeof(unsigned long long));
    cudaMemsetAsync(g_gridBad, 0, sizeof(int));
    cudaMemsetAsync(g_cellStart, 0, size_t(nCells) * sizeof(int));
    k_gridPre<<<(N + threads - 1) / threads, threads>>>(g_geom, g_tri2d,
        gux, guy, guz, gvx, gvy, gvz, g_gridMinA, g_gridMinB, g_gridInvCell,
        g_gridNx, g_gridNy, g_totalSpans, g_gridBad, N);
    k_gridPrep<<<1, 1>>>(g_gridState, g_totalSpans, g_gridBad, (unsigned long long)g_maxRefs);
    k_gridCount<<<(N + threads - 1) / threads, threads>>>(g_geom, g_gridState, g_cellStart,
        gux, guy, guz, gvx, gvy, gvz, g_gridMinA, g_gridMinB, g_gridInvCell,
        g_gridNx, g_gridNy, N);
    k_gridScan<<<1, 1024>>>(g_cellStart, g_cursor, g_gridState, g_totalSpans, nCells);
    k_gridScatter<<<(N + threads - 1) / threads, threads>>>(g_geom, g_gridState, g_cursor, g_refs,
        gux, guy, guz, gvx, gvy, gvz, g_gridMinA, g_gridMinB, g_gridInvCell,
        g_gridNx, g_gridNy, N);

    ShadowGrid sgrid;
    sgrid.tri2d = g_tri2d; sgrid.cellStart = g_cellStart; sgrid.refs = g_refs; sgrid.state = g_gridState;
    sgrid.ux = gux; sgrid.uy = guy; sgrid.uz = guz; sgrid.vx = gvx; sgrid.vy = gvy; sgrid.vz = gvz;
    sgrid.minA = g_gridMinA; sgrid.minB = g_gridMinB; sgrid.invCell = g_gridInvCell;
    sgrid.nx = g_gridNx; sgrid.ny = g_gridNy;

    int totalPixels = W * H;
    int totalSamples = totalPixels * SPP;
    cudaMemsetAsync(out, 0, size_t(totalPixels) * 3 * sizeof(float));
    int grid = (totalSamples + 255) / 256;
    traceKernel<<<grid, 256>>>(s, g_nodes, g_geom, g_mat, out, totalSamples, sgrid);
}
