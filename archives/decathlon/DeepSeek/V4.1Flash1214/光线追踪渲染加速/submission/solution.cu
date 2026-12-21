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
#define PAR_MIN 1024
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

static Triangle* g_raw = nullptr;
static TriG* g_geom = nullptr;
static TriM* g_mat = nullptr;
static Node* g_nodes = nullptr;
static uint32_t* g_order = nullptr;
static int g_maxNodes = 0;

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
    for (int i = b; i < e; i++) {
        const Prim& p = P[i];
        for (int k = 0; k < 3; k++) {
            if (p.lo[k] < lo[k]) lo[k] = p.lo[k];
            if (p.hi[k] > hi[k]) hi[k] = p.hi[k];
            float c = (p.lo[k] + p.hi[k]) * 0.5f;
            if (c < clo[k]) clo[k] = c;
            if (c > chi[k]) chi[k] = c;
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
    float best = 1e30f;
    int bestAxis = -1, bestBin = 0;
    float extv[3] = {chi[0] - clo[0], chi[1] - clo[1], chi[2] - clo[2]};
    int ax0 = 0, ax1 = 1;
    if (extv[1] > extv[0]) { ax0 = 1; ax1 = 0; }
    if (extv[2] > extv[ax0]) { ax1 = ax0; ax0 = 2; }
    else if (extv[2] > extv[ax1]) { ax1 = 2; }
    int axes[2] = {ax0, ax1};
    for (int aa = 0; aa < 2; aa++) {
        int k = axes[aa];
        float ext = chi[k] - clo[k];
        if (ext < 1e-9f) continue;
        int bc[BINS];
        float blo[BINS][3], bhi[BINS][3];
        for (int j = 0; j < BINS; j++) {
            bc[j] = 0;
            blo[j][0] = blo[j][1] = blo[j][2] = 1e30f;
            bhi[j][0] = bhi[j][1] = bhi[j][2] = -1e30f;
        }
        float scale = float(BINS) / ext * (1.0f - 1e-6f);
        for (int i = b; i < e; i++) {
            const Prim& p = P[i];
            float c = (p.lo[k] + p.hi[k]) * 0.5f;
            int j = int((c - clo[k]) * scale);
            if (j < 0) j = 0;
            if (j >= BINS) j = BINS - 1;
            bc[j]++;
            for (int q = 0; q < 3; q++) {
                if (p.lo[q] < blo[j][q]) blo[j][q] = p.lo[q];
                if (p.hi[q] > bhi[j][q]) bhi[j][q] = p.hi[q];
            }
        }
        float rarea[BINS];
        int rcnt[BINS];
        float alo[3] = {1e30f, 1e30f, 1e30f};
        float ahi[3] = {-1e30f, -1e30f, -1e30f};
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
    float inv = __fdividef(1.0f, det);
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
            float4 a0 = np[2 * l0], b0 = np[2 * l0 + 1];
            float4 a1 = np[2 * l1], b1 = np[2 * l1 + 1];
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
                                        float ix, float iy, float iz) {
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
                float d;
                if (triHit(geom[left + i], ro, rd, limit, d)) return true;
            }
            if (sp == 0) return false;
            int idx = stack[--sp];
            ca = np[2 * idx];
            cb = np[2 * idx + 1];
        } else {
            int l0 = left, l1 = left + 1;
            float4 a0 = np[2 * l0], b0 = np[2 * l0 + 1];
            float4 a1 = np[2 * l1], b1 = np[2 * l1 + 1];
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

__device__ __forceinline__ V<float> radiance_dev(const Scene& s, int pixel, int sid,
        const Node* __restrict__ nodes, const TriG* __restrict__ geom,
        const TriM* __restrict__ mat, const V<float>& lunit) {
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
                visible = blocked(nodes, geom, p, lunit, 1e20f, lix, liy, liz) ? 0.0f : 1.0f;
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
                                     inv_comp(dir.x), inv_comp(dir.y), inv_comp(dir.z));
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
        float* __restrict__ out, int totalSamples) {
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
        c = radiance_dev(s, pixel, sid, nodes, geom, mat, l);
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
    h_prim.resize(mt);
    h_nodes.resize(g_maxNodes);
    h_order.resize(mt);
    cudaFuncSetAttribute(traceKernel, cudaFuncAttributePreferredSharedMemoryCarveout, cudaSharedmemCarveoutMaxL1);
}

void render(const Scene& s, float* out) {
    const int N = s.triangle_count;
    const int W = s.width, H = s.height, SPP = s.spp;

    // Compute per-primitive bounds (parallel).
    {
        const Triangle* tris = s.triangles;
        Prim* P = h_prim.data();
        auto fillRange = [tris, P](int lo, int hi) {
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
        }
        };
        int nf = 8;
        std::thread fth[8];
        for (int k = 1; k < nf; k++) fth[k] = std::thread(fillRange, N * k / nf, N * (k + 1) / nf);
        fillRange(0, N / nf);
        for (int k = 1; k < nf; k++) fth[k].join();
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

    cudaMemcpy(g_raw, s.triangles, size_t(N) * sizeof(Triangle), cudaMemcpyHostToDevice);
    cudaMemcpy(g_order, ord, size_t(N) * sizeof(uint32_t), cudaMemcpyHostToDevice);
    cudaMemcpy(g_nodes, h_nodes.data(), size_t(nodeCount) * sizeof(Node), cudaMemcpyHostToDevice);

    const int threads = 256;
    k_reorder<<<(N + threads - 1) / threads, threads>>>(g_raw, g_order, g_geom, g_mat, N);

    int totalPixels = W * H;
    int totalSamples = totalPixels * SPP;
    cudaMemsetAsync(out, 0, size_t(totalPixels) * 3 * sizeof(float));
    int grid = (totalSamples + 255) / 256;
    traceKernel<<<grid, 256>>>(s, g_nodes, g_geom, g_mat, out, totalSamples);
}
