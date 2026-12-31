// verify.exe [placement_file] [--json report.json] [--all]
// Legality check and height for the 3D irregular strip packing task (no score; scoring is on the grading side).
//
// Every part is a union of interior-disjoint convex pieces. The generator's exact pieces are compiled
// into this exe (pieces_data.h, written by make_pieces_data.py); verify does not read the STL files.
// Each piece is shrunk by moving all its face planes inward by tol/2; two placed parts overlap iff some
// pair of their shrunk pieces intersects (GJK). Flush contact leaves shrunk pieces ~tol apart.
// Bounds and height use the piece vertices (their extremes are the part's).
//
// Built with -DCROSSCHECK this file is crosscheck.exe (grading side only, see the end of the file):
// it checks the compiled-in pieces against the STL meshes and against the meshes' own convex
// decomposition (solid BSP, the method verify used before the pieces were compiled in).
#include "common.h"
#include "pieces_data.h"

#include <atomic>
#include <chrono>
#include <climits>
#include <memory_resource>
#include <thread>

// ======================================================================
// Convex polytope with indexed faces
// ======================================================================
static const double CLIP_EPS = 1e-9;  // vertex-on-plane tolerance when clipping polytopes (mm)

// A clipped polytope and its scratch vectors never escape the current worker.
// Pool the short-lived face lists, avoiding millions of global heap allocations.
// PartGeom, which is shared after the workers finish, always owns plain vectors.
static thread_local std::pmr::unsynchronized_pool_resource clipPool;

struct Polytope {
  std::pmr::vector<V3> v{&clipPool};
  std::pmr::vector<std::pmr::vector<int>> f{&clipPool};  // CCW seen from outside
  std::pmr::vector<Plane> fp{&clipPool};                 // outward plane of each face
  bool empty() const { return f.empty(); }
};

static Polytope makeBox(const V3& lo, const V3& hi) {
  Polytope P;
  for (int i = 0; i < 8; ++i) P.v.push_back({(i & 1) ? hi.x : lo.x, (i & 2) ? hi.y : lo.y, (i & 4) ? hi.z : lo.z});
  P.f = {{0, 4, 6, 2}, {1, 3, 7, 5}, {0, 1, 5, 4}, {2, 6, 7, 3}, {0, 2, 3, 1}, {4, 5, 7, 6}};
  P.fp = {{{-1, 0, 0}, -lo.x}, {{1, 0, 0}, hi.x}, {{0, -1, 0}, -lo.y},
          {{0, 1, 0}, hi.y},   {{0, 0, -1}, -lo.z}, {{0, 0, 1}, hi.z}};
  return P;
}

// Keeps the part of P with dot(n, x) - d <= 0; the cut face gets plane pl.
static Polytope clipBack(const Polytope& P, const Plane& pl, double eps) {
  const int nv = (int)P.v.size();
  std::pmr::vector<double> dist(nv, &clipPool);
  std::pmr::vector<signed char> side(nv, &clipPool);
  bool anyF = false, anyB = false;
  for (int i = 0; i < nv; ++i) {
    const auto& v = P.v[i];
    double d = static_cast<double>((long double)pl.n.x*v.x + (long double)pl.n.y*v.y + (long double)pl.n.z*v.z - pl.d);
    dist[i] = d;
    side[i] = d > eps ? 1 : (d < -eps ? -1 : 0);
    anyF |= side[i] > 0;
    anyB |= side[i] < 0;
  }
  if (!anyF) return P;
  if (!anyB) return Polytope();
  Polytope R;
  R.v.reserve(nv + 6);
  R.f.reserve(P.f.size() + 1);
  R.fp.reserve(P.fp.size() + 1);
  std::pmr::vector<int> remap(nv, -1, &clipPool);
  std::pmr::vector<char> onPl(&clipPool);
  onPl.reserve(nv + 6);
  for (int i = 0; i < nv; ++i)
    if (side[i] <= 0) {
      remap[i] = (int)R.v.size();
      R.v.push_back(P.v[i]);
      onPl.push_back(side[i] == 0);
    }
  std::pmr::vector<std::pair<uint64_t, int>> cuts(&clipPool);
  auto cutVertex = [&](int a, int b) {
    if (a > b) std::swap(a, b);
    uint64_t key = ((uint64_t)a << 32) | (uint32_t)b;
    for (auto& c : cuts)
      if (c.first == key) return c.second;
    double t = dist[a] / (dist[a] - dist[b]);
    int id = (int)R.v.size();
    R.v.push_back(P.v[a] + (P.v[b] - P.v[a]) * t);
    onPl.push_back(1);
    cuts.push_back({key, id});
    return id;
  };
  for (size_t k = 0; k < P.f.size(); ++k) {
    const auto& F = P.f[k];
    std::pmr::vector<int> out(&clipPool);
    const size_t m = F.size();
    out.reserve(m + 1);
    for (size_t j = 0; j < m; ++j) {
      int a = F[j], b = F[(j + 1) % m];
      if (side[a] <= 0) out.push_back(remap[a]);
      if (side[a] * side[b] < 0) out.push_back(cutVertex(a, b));
    }
    if (out.size() >= 3) {
      R.f.push_back(std::move(out));
      R.fp.push_back(P.fp[k]);
    }
  }
  std::pmr::vector<char> used(R.v.size(), 0, &clipPool);
  for (auto& F : R.f)
    for (int i : F) used[i] = 1;
  std::pmr::vector<int> cap(&clipPool);
  for (size_t i = 0; i < R.v.size(); ++i)
    if (used[i] && onPl[i]) cap.push_back((int)i);
  if (cap.size() >= 3) {
    V3 c;
    for (int i : cap) c += R.v[i];
    c = c * (1.0 / cap.size());
    V3 ax = std::fabs(pl.n.x) < 0.6 ? V3(1, 0, 0) : (std::fabs(pl.n.y) < 0.6 ? V3(0, 1, 0) : V3(0, 0, 1));
    V3 u = normalize(cross(pl.n, ax)), w = cross(pl.n, u);  // (u, w, n) right-handed
    std::pmr::vector<std::pair<double, int>> ang(&clipPool);
    for (int i : cap) {
      V3 d = R.v[i] - c;
      ang.push_back({std::atan2(dot(d, w), dot(d, u)), i});
    }
    std::sort(ang.begin(), ang.end());
    std::pmr::vector<int> F(&clipPool);
    for (auto& a : ang) F.push_back(a.second);
    R.f.push_back(std::move(F));  // CCW around +n = outward
    R.fp.push_back(pl);
  }
  if (R.f.size() < 4) return Polytope();
  // drop unreferenced vertices
  std::pmr::vector<int> map(R.v.size(), -1, &clipPool);
  std::pmr::vector<V3> nvtx(&clipPool);
  nvtx.reserve(R.v.size());
  for (auto& F : R.f)
    for (int& i : F) {
      if (map[i] < 0) { map[i] = (int)nvtx.size(); nvtx.push_back(R.v[i]); }
      i = map[i];
    }
  R.v.swap(nvtx);
  return R;
}

static double polyVolume(const Polytope& P) {
  if (P.v.empty()) return 0;
  V3 c;
  for (auto& v : P.v) c += v;
  c = c * (1.0 / P.v.size());
  double v6 = 0;
  for (auto& F : P.f) {
    V3 a = P.v[F[0]] - c;
    for (size_t k = 1; k + 1 < F.size(); ++k) v6 += dot(a, cross(P.v[F[k]] - c, P.v[F[k + 1]] - c));
  }
  return v6 / 6.0;
}

// ======================================================================
// Convex pieces of the parts
// ======================================================================
struct Piece {
  std::vector<V3> v;                    // unshrunk vertices (local)
  std::vector<V3> n;                    // outward face normals (local)
  std::vector<std::pair<int, int>> e;   // edges (vertex index pairs)
  std::vector<V3> sv;                   // vertices of the shrunk piece (local); empty if it vanished
};
struct PartGeom {
  std::vector<Piece> pieces;
  std::vector<V3> hv;  // vertices whose extremes are the part's (bounds, height)
  double vol = 0;      // total volume of the unshrunk pieces
  int vanished = 0;    // pieces whose shrunk polytope is empty
};

// Piece from a convex polytope P: P itself for the SAT depth estimate, and the shrunk polytope
// (every face plane of P moved inward by `shrink`, clipped from P's bounding box) for the overlap test.
static Piece makePiece(const Polytope& P, double shrink) {
  Piece pc;
  pc.v.assign(P.v.begin(), P.v.end());
  for (auto& fp : P.fp) {
    bool dup = false;
    for (auto& n : pc.n) dup |= dot(n, fp.n) > 1 - 1e-12;
    if (!dup) pc.n.push_back(fp.n);
  }
  for (auto& F : P.f)
    for (size_t k = 0; k < F.size(); ++k) {
      int a = F[k], b = F[(k + 1) % F.size()];
      pc.e.push_back({std::min(a, b), std::max(a, b)});
    }
  std::sort(pc.e.begin(), pc.e.end());
  pc.e.erase(std::unique(pc.e.begin(), pc.e.end()), pc.e.end());
  AABB pb;
  for (auto& v : P.v) pb.add(v);
  Polytope S = makeBox(pb.lo, pb.hi);
  for (auto& fp : P.fp) {
    S = clipBack(S, Plane{fp.n, fp.d - shrink}, CLIP_EPS);
    if (S.empty()) break;
  }
  if (!S.empty() && polyVolume(S) > 0) pc.sv.assign(S.v.begin(), S.v.end());
  return pc;
}

static V3 pdVertex(int i) { return V3(PD_V[i][0], PD_V[i][1], PD_V[i][2]); }

// The compiled-in data must be the data of this instance: one entry per part id 0 .. PD_PARTS-1.
static bool checkEmbedded(const Instance& I, std::string& err) {
  if (I.N() != PD_PARTS) {
    err = fmt("parts_meta.json lists %d parts, but this exe was built for an instance with %d parts", I.N(), PD_PARTS);
    return false;
  }
  for (long long id : I.ids)
    if (id < 0 || id >= PD_PARTS) {
      err = fmt("parts_meta.json: part id %lld is not in the instance this exe was built for (ids 0..%d)", id,
                PD_PARTS - 1);
      return false;
    }
  return true;
}

// Part `id` from the compiled-in data: each piece is clipped from a box by its face planes.
// Returns false if a piece comes out empty (broken data).
static bool embeddedPart(int id, double shrink, PartGeom& G) {
  for (int k = PD_PART[id]; k < PD_PART[id + 1]; ++k) {
    AABB bb;
    for (int i = PD_PV[k]; i < PD_PV[k + 1]; ++i) {
      G.hv.push_back(pdVertex(i));
      bb.add(G.hv.back());
    }
    if (!bb.valid()) return false;
    const V3 origin = pdVertex(PD_PV[k]);
    Polytope P = makeBox(bb.lo - origin - V3(1, 1, 1), bb.hi - origin + V3(1, 1, 1));
    // Keep the reconstruction tolerance below the 1e-9 mm vertex audit
    // even near acute support-plane junctions. The subsequent inward clip
    // and GJK tests retain their own original 1e-9 mm tolerances.
    for (int j = PD_PP[k]; j < PD_PP[k + 1] && !P.empty(); ++j)
      P = clipBack(P, Plane{V3(PD_P[j][0], PD_P[j][1], PD_P[j][2]), PD_P[j][3]}, 1e-12);
    for (auto& v : P.v) v += origin;
    for (auto& fp : P.fp) fp.d += dot(fp.n, origin);
    double vol = polyVolume(P);
    if (P.empty() || !(vol > 0)) return false;
    G.vol += vol;
    G.pieces.push_back(makePiece(P, shrink));
    G.vanished += G.pieces.back().sv.empty();
  }
  return true;
}

// ======================================================================
// GJK intersection test between two convex vertex sets
// ======================================================================
struct Simplex {
  V3 p[4];
  int n = 0;
};

// Closest point of triangle abc to the origin; mask = used vertices (bit 0 a, 1 b, 2 c).
static V3 closestTri(const V3& a, const V3& b, const V3& c, int& mask) {
  V3 ab = b - a, ac = c - a, ap = -a;
  double d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) { mask = 1; return a; }
  V3 bp = -b;
  double d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) { mask = 2; return b; }
  double vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { mask = 3; return a + ab * (d1 / (d1 - d3)); }
  V3 cp = -c;
  double d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) { mask = 4; return c; }
  double vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { mask = 5; return a + ac * (d2 / (d2 - d6)); }
  double va = d3 * d6 - d5 * d4;
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
    mask = 6;
    return b + (c - b) * ((d4 - d3) / ((d4 - d3) + (d5 - d6)));
  }
  double den = va + vb + vc;
  if (!(std::fabs(den) > 0)) { mask = 1; return a; }
  mask = 7;
  return a + ab * (vb / den) + ac * (vc / den);
}

// Replaces the simplex by its sub-simplex closest to the origin; returns that point.
// Returns false in `outside` when the origin is inside the tetrahedron.
static V3 closestSimplex(Simplex& s, bool& inside) {
  inside = false;
  if (s.n == 1) return s.p[0];
  if (s.n == 2) {
    V3 a = s.p[0], ab = s.p[1] - s.p[0];
    double L = dot(ab, ab);
    double t = L > 0 ? -dot(a, ab) / L : 0;
    if (t <= 0) { s.n = 1; return a; }
    if (t >= 1) { s.p[0] = s.p[1]; s.n = 1; return s.p[0]; }
    return a + ab * t;
  }
  if (s.n == 3) {
    int mask;
    V3 r = closestTri(s.p[0], s.p[1], s.p[2], mask);
    Simplex t;
    for (int k = 0; k < 3; ++k)
      if (mask & (1 << k)) t.p[t.n++] = s.p[k];
    s = t;
    return r;
  }
  // tetrahedron
  static const int faces[4][4] = {{0, 1, 2, 3}, {0, 2, 3, 1}, {0, 3, 1, 2}, {1, 3, 2, 0}};
  const V3* P = s.p;
  double vol6 = dot(P[1] - P[0], cross(P[2] - P[0], P[3] - P[0]));
  double scale = 0;
  for (int k = 1; k < 4; ++k) scale = std::max(scale, len(P[k] - P[0]));
  bool degenerate = std::fabs(vol6) <= 1e-12 * scale * scale * scale;
  double best = 1e300;
  V3 bestP;
  Simplex bestS;
  bool any = false;
  for (auto& f : faces) {
    const V3 &a = P[f[0]], &b = P[f[1]], &c = P[f[2]], &d = P[f[3]];
    V3 n = cross(b - a, c - a);
    double so = dot(-a, n), sd = dot(d - a, n);
    if (!degenerate && so * sd > 0) continue;  // origin on the inner side of this face
    any = true;
    int mask;
    V3 r = closestTri(a, b, c, mask);
    double dd = dot(r, r);
    if (dd < best) {
      best = dd;
      bestP = r;
      bestS.n = 0;
      const V3* tri[3] = {&a, &b, &c};
      for (int k = 0; k < 3; ++k)
        if (mask & (1 << k)) bestS.p[bestS.n++] = *tri[k];
    }
  }
  if (!any) { inside = true; return V3(); }
  s = bestS;
  return bestP;
}

static V3 supportDiff(const V3* A, int na, const V3* B, int nb, const V3& d) {
  int ia = 0, ib = 0;
  double ma = -1e300, mb = 1e300;
  for (int i = 0; i < na; ++i) { double x = dot(A[i], d); if (x > ma) { ma = x; ia = i; } }
  for (int i = 0; i < nb; ++i) { double x = dot(B[i], d); if (x < mb) { mb = x; ib = i; } }
  return A[ia] - B[ib];
}

// true if the convex hulls of A and B are closer than tol (i.e. intersect)
static bool gjkIntersect(const V3* A, int na, const V3* B, int nb, double tol) {
  Simplex s;
  V3 v = A[0] - B[0];
  const double tol2 = tol * tol;
  for (int it = 0; it < 96; ++it) {
    double vv = dot(v, v);
    if (vv <= tol2) return true;
    V3 w = supportDiff(A, na, B, nb, -v);
    double vw = dot(v, w);
    if (vw > 0 && vw * vw > vv * tol2) return false;  // separating plane: distance > tol
    if (vv - vw <= 1e-11 * vv) return false;          // converged at distance |v| > tol
    bool dup = false;
    for (int k = 0; k < s.n; ++k) dup |= (s.p[k].x == w.x && s.p[k].y == w.y && s.p[k].z == w.z);
    if (dup) return false;
    s.p[s.n++] = w;
    bool inside;
    v = closestSimplex(s, inside);
    if (inside) return true;
  }
  return dot(v, v) <= tol2;
}

// ======================================================================
// SAT penetration depth estimate between two (unshrunk) convex pieces
// ======================================================================
struct WPiece {
  std::vector<V3> v, n, e;
  AABB box;
};
static WPiece worldPiece(const Piece& P, const Mat3& R, const V3& t) {
  WPiece W;
  for (auto& v : P.v) { W.v.push_back(R * v + t); W.box.add(W.v.back()); }
  for (auto& n : P.n) W.n.push_back(R * n);
  for (auto& e : P.e) W.e.push_back(normalize(W.v[e.second] - W.v[e.first]));
  return W;
}
static double satDepth(const WPiece& A, const WPiece& B) {
  double best = 1e300;
  auto test = [&](const V3& ax0) {
    double l = len(ax0);
    if (l < 1e-6) return true;
    V3 ax = ax0 * (1.0 / l);
    double a0 = 1e300, a1 = -1e300, b0 = 1e300, b1 = -1e300;
    for (auto& p : A.v) { double x = dot(p, ax); a0 = std::min(a0, x); a1 = std::max(a1, x); }
    for (auto& p : B.v) { double x = dot(p, ax); b0 = std::min(b0, x); b1 = std::max(b1, x); }
    best = std::min(best, std::min(a1 - b0, b1 - a0));
    return best > 0;
  };
  for (auto& n : A.n) if (!test(n)) return 0;
  for (auto& n : B.n) if (!test(n)) return 0;
  for (auto& ea : A.e)
    for (auto& eb : B.e)
      if (!test(cross(ea, eb))) return 0;
  return best;
}

// ======================================================================
// Placed parts, bounds, overlaps
// ======================================================================
struct Placed {
  int entry = -1, part = -1;
  AABB box;                 // world AABB of the part
  std::vector<V3> sv;       // shrunk piece vertices (world), all pieces concatenated
  std::vector<int> off;     // piece k uses sv[off[k] .. off[k+1])
  std::vector<AABB> sbox;   // world AABB of each shrunk piece
  std::vector<int> live;    // pieces whose shrunk polytope is non-empty
};

static Placed placePart(const PartGeom& g, const Entry& e) {
  Placed P;
  P.entry = e.pos;
  P.part = e.part;
  for (auto& v : g.hv) P.box.add(e.R * v + e.T);
  P.off.push_back(0);
  for (size_t k = 0; k < g.pieces.size(); ++k) {
    AABB b;
    for (auto& v : g.pieces[k].sv) { P.sv.push_back(e.R * v + e.T); b.add(P.sv.back()); }
    P.off.push_back((int)P.sv.size());
    P.sbox.push_back(b);
    if (!g.pieces[k].sv.empty()) P.live.push_back((int)k);
  }
  return P;
}

struct OutSide { const char* name; double by; };
struct OutRec { int entry; std::vector<OutSide> sides; };
struct OverlapRec { int ea, eb; double depth; V3 loc; };

static OutRec outSides(const Placed& P, const Instance& I) {
  const double tol = I.tol;
  OutRec o{P.entry, {}};
  if (P.box.lo.x < -tol) o.sides.push_back({"x<0", -P.box.lo.x});
  if (P.box.hi.x > I.W + tol) o.sides.push_back({"x>W", P.box.hi.x - I.W});
  if (P.box.lo.y < -tol) o.sides.push_back({"y<0", -P.box.lo.y});
  if (P.box.hi.y > I.D + tol) o.sides.push_back({"y>D", P.box.hi.y - I.D});
  if (P.box.lo.z < -tol) o.sides.push_back({"z<0", -P.box.lo.z});
  return o;
}

static bool pieceHit(const Placed& A, int i, const Placed& B, int j) {
  return A.sbox[i].overlaps(B.sbox[j]) &&
         gjkIntersect(&A.sv[A.off[i]], A.off[i + 1] - A.off[i], &B.sv[B.off[j]], B.off[j + 1] - B.off[j], 1e-9);
}

static bool pairOverlaps(const Placed& A, const Placed& B) {
  for (int i : A.live) {
    if (!A.sbox[i].overlaps(B.box)) continue;
    for (int j : B.live)
      if (pieceHit(A, i, B, j)) return true;
  }
  return false;
}

template <class F>
static void parallelFor(int n, F fn) {
  int nt = std::max(1u, std::thread::hardware_concurrency());
  nt = std::min(nt, std::max(1, n));
  // Optional cap for author-side checks on a shared host. Does not change any predicates.
  if (const char* limit = std::getenv("NESTING_THREADS")) {
    char* end;
    const long threads = std::strtol(limit, &end, 10);
    if (!*end && threads > 0 && threads < nt) nt = static_cast<int>(threads);
  }
  std::atomic<int> next(0);
  std::vector<std::thread> th;
  for (int k = 0; k < nt; ++k)
    th.emplace_back([&]() {
      for (int i; (i = next.fetch_add(1)) < n;) fn(i);
    });
  for (auto& t : th) t.join();
}

// Overlapping pairs of placed parts (broad phase: sweep on x; narrow phase: shrunk pieces, parallel),
// with a depth estimate and a location, deepest first. nCand = broad-phase candidate pairs.
static std::vector<OverlapRec> findOverlaps(const std::vector<Placed>& PL, const std::vector<PartGeom>& G,
                                            const std::vector<Entry>& E, size_t& nCand) {
  std::vector<std::pair<int, int>> cand;
  {
    std::vector<int> ord(PL.size());
    for (size_t i = 0; i < ord.size(); ++i) ord[i] = (int)i;
    std::sort(ord.begin(), ord.end(), [&](int a, int b) { return PL[a].box.lo.x < PL[b].box.lo.x; });
    for (size_t a = 0; a < ord.size(); ++a)
      for (size_t b = a + 1; b < ord.size() && PL[ord[b]].box.lo.x <= PL[ord[a]].box.hi.x; ++b)
        if (PL[ord[a]].box.overlaps(PL[ord[b]].box))
          cand.push_back({std::min(ord[a], ord[b]), std::max(ord[a], ord[b])});
  }
  nCand = cand.size();
  std::vector<char> hit(cand.size(), 0);
  parallelFor((int)cand.size(), [&](int k) { hit[k] = pairOverlaps(PL[cand[k].first], PL[cand[k].second]); });
  std::vector<std::pair<int, int>> hits;
  for (size_t k = 0; k < cand.size(); ++k)
    if (hit[k]) hits.push_back(cand[k]);
  // depth estimate + location for the overlapping pairs
  std::vector<OverlapRec> ovl(hits.size());
  parallelFor((int)hits.size(), [&](int k) {
    const Placed& A = PL[hits[k].first];
    const Placed& B = PL[hits[k].second];
    const Entry &ea = E[A.entry], &eb = E[B.entry];
    double best = -1;
    V3 loc;
    for (int i : A.live)
      for (int j : B.live) {
        if (!pieceHit(A, i, B, j)) continue;
        WPiece wa = worldPiece(G[A.part].pieces[i], ea.R, ea.T);
        WPiece wb = worldPiece(G[B.part].pieces[j], eb.R, eb.T);
        double d = satDepth(wa, wb);
        if (d > best) {
          best = d;
          loc = V3((std::max(wa.box.lo.x, wb.box.lo.x) + std::min(wa.box.hi.x, wb.box.hi.x)) / 2,
                   (std::max(wa.box.lo.y, wb.box.lo.y) + std::min(wa.box.hi.y, wb.box.hi.y)) / 2,
                   (std::max(wa.box.lo.z, wb.box.lo.z) + std::min(wa.box.hi.z, wb.box.hi.z)) / 2);
        }
      }
    ovl[k] = {A.entry, B.entry, std::max(0.0, best), loc};
  });
  std::sort(ovl.begin(), ovl.end(), [](const OverlapRec& a, const OverlapRec& b) { return a.depth > b.depth; });
  return ovl;
}

// Per-entry violations (independent of the geometry).
struct EntryChecks {
  std::vector<std::vector<int>> occ;  // entries per part index
  std::vector<int> unknownE, badE, badQ, missing, dupl;
  bool ok() const { return missing.empty() && dupl.empty() && unknownE.empty() && badE.empty() && badQ.empty(); }
};
static EntryChecks entryChecks(const Instance& I, const std::vector<Entry>& E) {
  EntryChecks C;
  C.occ.resize(I.N());
  for (auto& e : E) {
    if (e.part >= 0) C.occ[e.part].push_back(e.pos);
    if (!e.idOk || e.part >= 0) {
      if (!e.bad.empty()) C.badE.push_back(e.pos);
      else if (e.badQuat) C.badQ.push_back(e.pos);
    } else C.unknownE.push_back(e.pos);
  }
  for (int p = 0; p < I.N(); ++p) {
    if (C.occ[p].empty()) C.missing.push_back(p);
    if (C.occ[p].size() > 1) C.dupl.push_back(p);
  }
  return C;
}

#ifndef CROSSCHECK
// ======================================================================
// verify.exe
// ======================================================================
static std::string jstr(const std::string& s) {
  std::string o = "\"";
  for (char c : s) {
    if (c == '"' || c == '\\') { o += '\\'; o += c; }
    else if ((unsigned char)c < 0x20) o += fmt("\\u%04x", (unsigned char)c);
    else o += c;
  }
  return o + "\"";
}
static std::string jnumOut(double x) {
  if (!std::isfinite(x)) return "null";
  return fmt("%.17g", x);
}

extern "C" int wmain(int argc, wchar_t** argv) {
  auto t0 = std::chrono::steady_clock::now();
  auto secs = [&]() { return std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(); };
  std::wstring placementPath = L"answer\\solution.json", jsonPath;
  bool all = false;
  for (int i = 1; i < argc; ++i) {
    std::wstring a = argv[i];
    if (a == L"--json") {
      if (i + 1 >= argc) { fprintf(stderr, "input error: --json needs a file name\n"); return 2; }
      jsonPath = argv[++i];
    } else if (a == L"--all") all = true;
    else if (a == L"--help" || a == L"-h" || a == L"/?") {
      printf("usage: verify.exe [placement_file] [--json report.json] [--all]\n"
             "  placement_file defaults to answer\\solution.json (relative to the current folder)\n"
             "  exit code: 0 legal, 1 not legal, 2 input error\n");
      return 0;
    } else if (a.size() > 1 && a[0] == L'-' && a[1] == L'-') {
      fprintf(stderr, "input error: unknown option %s\n", disp(a).c_str());
      return 2;
    } else placementPath = a;
  }

  Instance I;
  std::string err;
  if (!loadInstance(I, err, false) || !checkEmbedded(I, err)) {
    fprintf(stderr, "input error: %s\n", err.c_str());
    return 2;
  }
  const int N = I.N();
  const double tol = I.tol, shrink = tol / 2;
  printf("instance: %d parts, floor %g x %g mm, tolerance %g mm\n", N, I.W, I.D, tol);

  // ---- convex pieces of all parts from the compiled-in data (parallel)
  std::vector<PartGeom> G(N);
  std::vector<char> okG(N, 0);
  parallelFor(N, [&](int p) { okG[p] = embeddedPart((int)I.ids[p], shrink, G[p]); });
  double tDecomp = secs();
  size_t nPieces = 0, nVanished = 0;
  for (int p = 0; p < N; ++p) {
    if (!okG[p]) {
      fprintf(stderr, "internal error: the compiled-in convex pieces of part %lld are broken\n", I.ids[p]);
      return 2;
    }
    I.totalVol += G[p].vol;
    nPieces += G[p].pieces.size();
    nVanished += G[p].vanished;
  }
  if (I.totalVolMeta > 0 && std::fabs(I.totalVol - I.totalVolMeta) > 1e-6 * I.totalVolMeta)
    printf("warning: the parts total %.6f mm3 but chamber.json says %.6f mm3\n", I.totalVol, I.totalVolMeta);

  std::vector<Entry> E;
  if (!loadPlacement(placementPath, I, E, err)) {
    fprintf(stderr, "input error: placement file %s: %s\n", disp(placementPath).c_str(), err.c_str());
    return 2;
  }
  printf("placement: %s, %d entries\n", disp(placementPath).c_str(), (int)E.size());

  // ---- per-entry violations
  EntryChecks C = entryChecks(I, E);
  const std::vector<std::vector<int>>& occ = C.occ;
  const std::vector<int> &missing = C.missing, &dupl = C.dupl, &unknownE = C.unknownE, &badE = C.badE,
                         &badQ = C.badQ;

  // ---- world placement, chamber bounds, height
  std::vector<Placed> PL;
  std::vector<OutRec> outs;
  double H = 0;
  bool anyUsable = false;
  for (auto& e : E) {
    if (!e.usable) continue;
    Placed P = placePart(G[e.part], e);
    H = anyUsable ? std::max(H, P.box.hi.z) : P.box.hi.z;
    anyUsable = true;
    OutRec o = outSides(P, I);
    if (!o.sides.empty()) outs.push_back(o);
    PL.push_back(std::move(P));
  }

  // ---- overlaps
  size_t nCand = 0;
  std::vector<OverlapRec> ovl = findOverlaps(PL, G, E, nCand);

  // ---- legality
  bool legal = C.ok() && outs.empty() && ovl.empty();
  double elapsed = secs();

  // ---- console report
  printf("violations: missing %d, duplicate %d, unknown_id %d, bad_entry %d, bad_quaternion %d, out_of_chamber %d, "
         "overlap %d\n",
         (int)missing.size(), (int)dupl.size(), (int)unknownE.size(), (int)badE.size(), (int)badQ.size(),
         (int)outs.size(), (int)ovl.size());
  const size_t LIM = all ? SIZE_MAX : 50;
  auto more = [&](size_t n) {
    if (n > LIM) printf("  ... %d more (use --all to list all)\n", (int)(n - LIM));
  };
  auto idOf = [&](int entry) { return (long long)E[entry].id; };
  if (!missing.empty()) {
    printf("missing (%d parts):", (int)missing.size());
    for (size_t k = 0; k < missing.size() && k < LIM; ++k) printf("%s %lld", k ? "," : "", I.ids[missing[k]]);
    printf("\n");
    more(missing.size());
  }
  if (!dupl.empty()) {
    printf("duplicate (%d parts):\n", (int)dupl.size());
    for (size_t k = 0; k < dupl.size() && k < LIM; ++k) {
      printf("  id %lld in entries", I.ids[dupl[k]]);
      for (size_t j = 0; j < occ[dupl[k]].size(); ++j) printf("%s %d", j ? "," : "", occ[dupl[k]][j]);
      printf("\n");
    }
    more(dupl.size());
  }
  if (!unknownE.empty()) {
    printf("unknown_id (%d entries):\n", (int)unknownE.size());
    for (size_t k = 0; k < unknownE.size() && k < LIM; ++k) printf("  entry %d: id %lld\n", unknownE[k], idOf(unknownE[k]));
    more(unknownE.size());
  }
  if (!badE.empty()) {
    printf("bad_entry (%d entries):\n", (int)badE.size());
    for (size_t k = 0; k < badE.size() && k < LIM; ++k) {
      const Entry& e = E[badE[k]];
      if (e.idOk) printf("  entry %d (id %lld): %s\n", e.pos, e.id, e.bad.c_str());
      else printf("  entry %d: %s\n", e.pos, e.bad.c_str());
    }
    more(badE.size());
  }
  if (!badQ.empty()) {
    printf("bad_quaternion (%d entries, |q| must be 1 +- 0.001):\n", (int)badQ.size());
    for (size_t k = 0; k < badQ.size() && k < LIM; ++k) {
      const Entry& e = E[badQ[k]];
      printf("  entry %d (id %lld): |q| = %.6g\n", e.pos, e.id, e.qnorm);
    }
    more(badQ.size());
  }
  if (!outs.empty()) {
    printf("out_of_chamber (%d parts):\n", (int)outs.size());
    for (size_t k = 0; k < outs.size() && k < LIM; ++k) {
      printf("  entry %d (id %lld):", outs[k].entry, idOf(outs[k].entry));
      for (size_t j = 0; j < outs[k].sides.size(); ++j)
        printf("%s %s by %.4f mm", j ? "," : "", outs[k].sides[j].name, outs[k].sides[j].by);
      printf("\n");
    }
    more(outs.size());
  }
  if (!ovl.empty()) {
    printf("overlap (%d pairs, deepest first):\n", (int)ovl.size());
    for (size_t k = 0; k < ovl.size() && k < LIM; ++k)
      printf("  id %lld (entry %d) x id %lld (entry %d): depth ~%.4f mm near (%.3f, %.3f, %.3f)\n", idOf(ovl[k].ea),
             ovl[k].ea, idOf(ovl[k].eb), ovl[k].eb, ovl[k].depth, ovl[k].loc.x, ovl[k].loc.y, ovl[k].loc.z);
    more(ovl.size());
  }
  printf("height: %.6f mm\n", H);
  printf("LEGAL: %s\n", legal ? "yes" : "no");
  printf("elapsed: %.2f s\n", elapsed);

  // ---- JSON report
  if (!jsonPath.empty()) {
    std::string j = "{\n";
    j += "  \"legal\": " + std::string(legal ? "true" : "false") + ",\n";
    j += "  \"height_mm\": " + jnumOut(H) + ",\n";
    j += "  \"total_volume_mm3\": " + jnumOut(I.totalVol) + ",\n";
    j += "  \"tolerance_mm\": " + jnumOut(tol) + ",\n";
    j += "  \"chamber_mm\": [" + jnumOut(I.W) + ", " + jnumOut(I.D) + "],\n";
    j += "  \"part_count\": " + std::to_string(N) + ",\n";
    j += "  \"entries\": " + std::to_string(E.size()) + ",\n";
    j += "  \"counts\": {\"missing\": " + std::to_string(missing.size()) + ", \"duplicate\": " +
         std::to_string(dupl.size()) + ", \"unknown_id\": " + std::to_string(unknownE.size()) +
         ", \"bad_entry\": " + std::to_string(badE.size()) + ", \"bad_quaternion\": " + std::to_string(badQ.size()) +
         ", \"out_of_chamber\": " + std::to_string(outs.size()) + ", \"overlap\": " + std::to_string(ovl.size()) +
         "},\n";
    j += "  \"violations\": {\n    \"missing\": [";
    for (size_t k = 0; k < missing.size(); ++k) j += (k ? ", " : "") + std::to_string(I.ids[missing[k]]);
    j += "],\n    \"duplicate\": [";
    for (size_t k = 0; k < dupl.size(); ++k) {
      j += std::string(k ? ", " : "") + "{\"id\": " + std::to_string(I.ids[dupl[k]]) + ", \"entries\": [";
      for (size_t i = 0; i < occ[dupl[k]].size(); ++i) j += (i ? ", " : "") + std::to_string(occ[dupl[k]][i]);
      j += "]}";
    }
    j += "],\n    \"unknown_id\": [";
    for (size_t k = 0; k < unknownE.size(); ++k)
      j += std::string(k ? ", " : "") + "{\"entry\": " + std::to_string(unknownE[k]) +
           ", \"id\": " + std::to_string(idOf(unknownE[k])) + "}";
    j += "],\n    \"bad_entry\": [";
    for (size_t k = 0; k < badE.size(); ++k) {
      const Entry& e = E[badE[k]];
      j += std::string(k ? ", " : "") + "{\"entry\": " + std::to_string(e.pos) +
           ", \"id\": " + (e.idOk ? std::to_string(e.id) : std::string("null")) + ", \"reason\": " + jstr(e.bad) + "}";
    }
    j += "],\n    \"bad_quaternion\": [";
    for (size_t k = 0; k < badQ.size(); ++k) {
      const Entry& e = E[badQ[k]];
      j += std::string(k ? ", " : "") + "{\"entry\": " + std::to_string(e.pos) + ", \"id\": " + std::to_string(e.id) +
           ", \"norm\": " + jnumOut(e.qnorm) + "}";
    }
    j += "],\n    \"out_of_chamber\": [";
    for (size_t k = 0; k < outs.size(); ++k) {
      j += std::string(k ? ", " : "") + "{\"entry\": " + std::to_string(outs[k].entry) +
           ", \"id\": " + std::to_string(idOf(outs[k].entry)) + ", \"sides\": {";
      for (size_t i = 0; i < outs[k].sides.size(); ++i)
        j += std::string(i ? ", " : "") + jstr(outs[k].sides[i].name) + ": " + jnumOut(outs[k].sides[i].by);
      j += "}}";
    }
    j += "],\n    \"overlap\": [";
    for (size_t k = 0; k < ovl.size(); ++k)
      j += std::string(k ? ",\n      " : "") + "{\"id_a\": " + std::to_string(idOf(ovl[k].ea)) +
           ", \"entry_a\": " + std::to_string(ovl[k].ea) + ", \"id_b\": " + std::to_string(idOf(ovl[k].eb)) +
           ", \"entry_b\": " + std::to_string(ovl[k].eb) + ", \"depth_mm\": " + jnumOut(ovl[k].depth) +
           ", \"location\": [" + jnumOut(ovl[k].loc.x) + ", " + jnumOut(ovl[k].loc.y) + ", " +
           jnumOut(ovl[k].loc.z) + "]}";
    j += "]\n  },\n";
    j += "  \"stats\": {\"convex_pieces\": " + std::to_string(nPieces) + ", \"shrunk_pieces\": " +
         std::to_string(nPieces - nVanished) + ", \"vanished_shrunk_pieces\": " + std::to_string(nVanished) +
         ", \"candidate_pairs\": " + std::to_string(nCand) + ", \"decomposition_s\": " + fmt("%.3f", tDecomp) +
         "},\n";
    j += "  \"elapsed_s\": " + fmt("%.3f", elapsed) + "\n}\n";
    if (!writeFile(jsonPath, j)) {
      fprintf(stderr, "input error: cannot write %s\n", disp(jsonPath).c_str());
      return 2;
    }
  }
  return legal ? 0 : 1;
}

#else  // CROSSCHECK
// ======================================================================
// crosscheck.exe <placement> [--nesting DIR] [--points N] [--all]
// Grading side only. Compares, for every part, the compiled-in pieces with the STL mesh and with the
// mesh's own solid-BSP convex decomposition (volumes, vertices, random point membership), then runs
// the overlap / bounds / height check of the placement with both decompositions.
// ======================================================================
static const double POLY_EPS = 1e-7;  // vertex-on-plane tolerance when splitting BSP polygons (mm)

// Generalized winding number (Van Oosterom-Strackee solid angles); ~1 inside, ~0 outside.
static double windingNumber(const std::vector<V3>& tri, const V3& p) {
  double sum = 0;
  for (size_t i = 0; i < tri.size(); i += 3) {
    V3 a = tri[i] - p, b = tri[i + 1] - p, c = tri[i + 2] - p;
    double la = len(a), lb = len(b), lc = len(c);
    double num = dot(a, cross(b, c));
    double den = la * lb * lc + dot(a, b) * lc + dot(a, c) * lb + dot(b, c) * la;
    sum += 2.0 * std::atan2(num, den);
  }
  return sum / (4.0 * 3.14159265358979323846);
}

// ---- solid BSP convex decomposition of a mesh
struct BPoly {
  std::vector<V3> v;
  int pl;
};

struct BspCtx {
  const std::vector<V3>* tri = nullptr;
  const std::vector<Plane>* planes = nullptr;
  std::vector<Polytope> pieces;
  double vol = 0;
  std::vector<int> seen;
  int stamp = 0;
};

// 0 coplanar, 1 front, 2 back, 3 straddling
static int classifyPoly(const BPoly& p, const Plane& P, int pid) {
  if (p.pl == pid) return 0;
  bool pos = false, neg = false;
  for (auto& x : p.v) {
    double d = dot(P.n, x) - P.d;
    if (d > POLY_EPS) pos = true;
    else if (d < -POLY_EPS) neg = true;
  }
  if (pos && neg) return 3;
  return pos ? 1 : (neg ? 2 : 0);
}

static void splitPoly(const BPoly& p, const Plane& P, std::vector<BPoly>& F, std::vector<BPoly>& B) {
  BPoly fr{{}, p.pl}, bk{{}, p.pl};
  const size_t n = p.v.size();
  std::vector<double> d(n);
  for (size_t i = 0; i < n; ++i) d[i] = dot(P.n, p.v[i]) - P.d;
  for (size_t i = 0; i < n; ++i) {
    size_t j = (i + 1) % n;
    if (d[i] >= -POLY_EPS) fr.v.push_back(p.v[i]);
    if (d[i] <= POLY_EPS) bk.v.push_back(p.v[i]);
    if ((d[i] > POLY_EPS && d[j] < -POLY_EPS) || (d[i] < -POLY_EPS && d[j] > POLY_EPS)) {
      V3 x = p.v[i] + (p.v[j] - p.v[i]) * (d[i] / (d[i] - d[j]));
      fr.v.push_back(x);
      bk.v.push_back(x);
    }
  }
  if (fr.v.size() >= 3) F.push_back(std::move(fr));
  if (bk.v.size() >= 3) B.push_back(std::move(bk));
}

static void bspLeaf(BspCtx& C, Polytope& cell) {
  double vol = polyVolume(cell);
  if (!(vol > 1e-15)) return;
  V3 c;
  for (auto& v : cell.v) c += v;
  c = c * (1.0 / cell.v.size());
  if (windingNumber(*C.tri, c) > 0.5) {
    C.vol += vol;
    C.pieces.push_back(std::move(cell));
  }
}

static void bspBuild(BspCtx& C, std::vector<BPoly>& polys, Polytope& cell) {
  if (polys.empty()) { bspLeaf(C, cell); return; }
  // candidate splitters: the planes of the remaining polygons
  ++C.stamp;
  std::vector<int> cand;
  for (auto& p : polys)
    if (C.seen[p.pl] != C.stamp) { C.seen[p.pl] = C.stamp; cand.push_back(p.pl); }
  if (cand.size() > 32) {
    std::vector<int> sub;
    for (int k = 0; k < 32; ++k) sub.push_back(cand[k * cand.size() / 32]);
    cand.swap(sub);
  }
  // heuristic: fewest split polygons first, then best front/back balance
  int best = cand[0];
  long long bestCost = LLONG_MAX;
  for (int pid : cand) {
    const Plane& P = (*C.planes)[pid];
    long long fr = 0, bk = 0, sp = 0;
    for (auto& p : polys) {
      int c = classifyPoly(p, P, pid);
      if (c == 1) ++fr; else if (c == 2) ++bk; else if (c == 3) ++sp;
    }
    long long cost = sp * 1000000 + std::llabs(fr - bk);
    if (cost < bestCost) { bestCost = cost; best = pid; }
  }
  const Plane P = (*C.planes)[best];
  std::vector<BPoly> F, B;
  for (auto& p : polys) {
    int c = classifyPoly(p, P, best);
    if (c == 1) F.push_back(std::move(p));
    else if (c == 2) B.push_back(std::move(p));
    else if (c == 3) splitPoly(p, P, F, B);
  }
  std::vector<BPoly>().swap(polys);
  Polytope cf = clipBack(cell, Plane{-P.n, -P.d}, CLIP_EPS);
  Polytope cb = clipBack(cell, P, CLIP_EPS);

  cell = Polytope();
  if (!cf.empty()) bspBuild(C, F, cf);
  if (!cb.empty()) bspBuild(C, B, cb);
}

// Part from its mesh: convex pieces by a solid BSP of the mesh's own face planes
// (leaves classified by generalized winding number); bounds and height from the mesh vertices.
static void meshPart(const Mesh& m, double shrink, PartGeom& G) {
  std::vector<int> triPl;
  std::vector<Plane> planes = clusterPlanes(m.t, 1e-9, 1e-7, triPl);
  std::vector<BPoly> polys;
  AABB bb;
  for (auto& v : m.t) bb.add(v);
  for (size_t t = 0; t < triPl.size(); ++t)
    if (triPl[t] >= 0) polys.push_back({{m.t[3 * t], m.t[3 * t + 1], m.t[3 * t + 2]}, triPl[t]});
  BspCtx C;
  C.tri = &m.t;
  C.planes = &planes;
  C.seen.assign(planes.size(), 0);
  Polytope box = makeBox(bb.lo - V3(1, 1, 1), bb.hi + V3(1, 1, 1));
  bspBuild(C, polys, box);
  G.vol = C.vol;
  G.hv = m.t;
  for (auto& P : C.pieces) {
    G.pieces.push_back(makePiece(P, shrink));
    G.vanished += G.pieces.back().sv.empty();
  }
}

// ---- per-part comparisons
struct Rng {
  uint64_t s;
  explicit Rng(uint64_t seed) : s(seed) {}
  double next() {
    uint64_t z = (s += 0x9E3779B97F4A7C15ull);
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBull;
    z ^= z >> 31;
    return (double)(z >> 11) * (1.0 / 9007199254740992.0);
  }
  V3 in(const AABB& b) {
    double x = next(), y = next(), z = next();
    return V3(b.lo.x + (b.hi.x - b.lo.x) * x, b.lo.y + (b.hi.y - b.lo.y) * y, b.lo.z + (b.hi.z - b.lo.z) * z);
  }
};

// Is x inside compiled-in piece k (all its planes, with slack eps)?
static bool inPiece(int k, const V3& point, double eps) {
  const V3 x = point - pdVertex(PD_PV[k]);
  for (int j = PD_PP[k]; j < PD_PP[k + 1]; ++j)
    if (PD_P[j][0] * x.x + PD_P[j][1] * x.y + PD_P[j][2] * x.z - PD_P[j][3] > eps) return false;
  return true;
}

struct PartCheck {
  bool dataOk = false;
  double volMesh = 0, volPieces = 0, volBsp = 0;
  double vtxDev = 0;                          // compiled-in vertices vs plane-clipped piece vertices (both ways), mm
  long long inPts = 0, inOut = 0;             // random points in pieces / of those outside the mesh
  long long boxPts = 0, meshIn = 0, meshNoPiece = 0, pieceNoMesh = 0;  // random points in the mesh's box
  double windDev = 0;                         // largest |w - round(w)| of the winding numbers
};

static void checkPart(const Mesh& m, int id, int points, double shrink, PartGeom& GP, PartGeom& GB, PartCheck& c) {
  c.dataOk = embeddedPart(id, shrink, GP);
  meshPart(m, shrink, GB);
  c.volMesh = m.vol;
  c.volPieces = GP.vol;
  c.volBsp = GB.vol;
  if (!c.dataOk) return;
  const int k0 = PD_PART[id], k1 = PD_PART[id + 1];
  // the planes reproduce the compiled-in vertices
  for (int k = k0; k < k1; ++k) {
    const std::vector<V3>& pv = GP.pieces[k - k0].v;
    for (int i = PD_PV[k]; i < PD_PV[k + 1]; ++i) {
      double best = 1e300;
      for (auto& u : pv) best = std::min(best, len(u - pdVertex(i)));
      c.vtxDev = std::max(c.vtxDev, best);
    }
    for (auto& u : pv) {
      double best = 1e300;
      for (int i = PD_PV[k]; i < PD_PV[k + 1]; ++i) best = std::min(best, len(u - pdVertex(i)));
      c.vtxDev = std::max(c.vtxDev, best);
    }
  }
  Rng rng(0x5EED0000ull + (uint64_t)id * 7919ull);
  auto wind = [&](const V3& x) {
    double w = windingNumber(m.t, x);
    c.windDev = std::max(c.windDev, std::fabs(w - std::round(w)));
    return w > 0.5;
  };
  // random points in each piece must be inside the mesh
  const int per = std::max(20, points / std::max(1, k1 - k0));
  for (int k = k0; k < k1; ++k) {
    AABB bb;
    for (int i = PD_PV[k]; i < PD_PV[k + 1]; ++i) bb.add(pdVertex(i));
    int got = 0;
    for (long long t = 0; got < per && t < 1000LL * per; ++t) {
      V3 x = rng.in(bb);
      if (!inPiece(k, x, 0)) continue;
      ++got;
      if (!wind(x)) ++c.inOut;
    }
    c.inPts += got;
  }
  // random points in the mesh's box: inside the mesh <=> inside some piece
  AABB mb;
  for (auto& v : m.t) mb.add(v);
  for (int t = 0; t < points; ++t) {
    V3 x = rng.in(mb);
    bool inM = wind(x), inP = false;
    for (int k = k0; k < k1 && !inP; ++k) inP = inPiece(k, x, 1e-9);
    ++c.boxPts;
    c.meshIn += inM;
    c.meshNoPiece += inM && !inP;
    c.pieceNoMesh += inP && !inM;
  }
}

static double relDiff(double a, double b) { return std::fabs(a - b) / std::max(std::fabs(b), 1e-300); }

extern "C" int wmain(int argc, wchar_t** argv) {
  auto t0 = std::chrono::steady_clock::now();
  auto secs = [&]() { return std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count(); };
  // default: the contestant nesting\ folder, seen from tools_src\ (where crosscheck.exe is built)
  std::wstring placementPath, nestDir = joinPath(
      exeDir(), L"..\\..\\..\\..\\题面\\NP困难算法\\三维不规则排样\\nesting");
  int points = 2000;
  bool all = false;
  for (int i = 1; i < argc; ++i) {
    std::wstring a = argv[i];
    if (a == L"--nesting" || a == L"--points") {
      if (i + 1 >= argc) { fprintf(stderr, "input error: %s needs a value\n", disp(a).c_str()); return 2; }
      if (a == L"--nesting") nestDir = argv[++i];
      else points = std::max(0, _wtoi(argv[++i]));
    } else if (a == L"--all") all = true;
    else if (a == L"--help" || a == L"-h" || a == L"/?") {
      printf("usage: crosscheck.exe <placement_file> [--nesting DIR] [--points N] [--all]\n"
             "  DIR: the instance's nesting folder (default: the contestant nesting folder, where build.cmd\n"
             "       puts verify.exe by default)\n"
             "  N: random points per part for each membership check (default 2000)\n"
             "  --all: one line per part and every overlapping pair\n"
             "  exit code: 0 all checks agree, 1 a check disagrees, 2 input error\n");
      return 0;
    } else if (a.size() > 1 && a[0] == L'-' && a[1] == L'-') {
      fprintf(stderr, "input error: unknown option %s\n", disp(a).c_str());
      return 2;
    } else placementPath = a;
  }
  if (placementPath.empty()) { fprintf(stderr, "input error: no placement file (see --help)\n"); return 2; }

  Instance I;
  I.nestDir = nestDir;
  std::string err;
  if (!loadInstance(I, err, true) || !checkEmbedded(I, err)) { fprintf(stderr, "input error: %s\n", err.c_str()); return 2; }
  const int N = I.N();
  const double tol = I.tol, shrink = tol / 2;
  printf("instance: %s\n  %d parts, floor %g x %g mm, tolerance %g mm; compiled-in data: %d "
         "parts, %d pieces\n",
         disp(I.nestDir).c_str(), N, I.W, I.D, tol, PD_PARTS, PD_PIECES);

  // ---- per part
  std::vector<PartGeom> GP(N), GB(N);
  std::vector<PartCheck> PC(N);
  parallelFor(N, [&](int p) { checkPart(I.mesh[p], (int)I.ids[p], points, shrink, GP[p], GB[p], PC[p]); });
  const double VOL_TOL = 1e-9, BSP_TOL = 1e-6, VTX_TOL = 1e-9;
  bool clean = true;
  double mxPM = 0, mxBM = 0, mxPB = 0, mxVtx = 0, mxWind = 0;
  long long inPts = 0, inOut = 0, boxPts = 0, meshIn = 0, meshNoPiece = 0, pieceNoMesh = 0;
  size_t nP = 0, nB = 0, vanP = 0, vanB = 0;
  int bad = 0;
  if (all) printf("part  pieces  bsp   volume (mesh)    rel pieces  rel bsp    vertex dev  in-piece out  box mismatch\n");
  for (int p = 0; p < N; ++p) {
    const PartCheck& c = PC[p];
    double rPM = relDiff(c.volPieces, c.volMesh), rBM = relDiff(c.volBsp, c.volMesh);
    mxPM = std::max(mxPM, rPM);
    mxBM = std::max(mxBM, rBM);
    mxPB = std::max(mxPB, relDiff(c.volPieces, c.volBsp));
    mxVtx = std::max(mxVtx, c.vtxDev);
    mxWind = std::max(mxWind, c.windDev);
    inPts += c.inPts; inOut += c.inOut; boxPts += c.boxPts; meshIn += c.meshIn;
    meshNoPiece += c.meshNoPiece; pieceNoMesh += c.pieceNoMesh;
    nP += GP[p].pieces.size(); nB += GB[p].pieces.size(); vanP += GP[p].vanished; vanB += GB[p].vanished;
    bool ok = c.dataOk && rPM <= VOL_TOL && rBM <= BSP_TOL && c.vtxDev <= VTX_TOL && c.inOut == 0 &&
              c.meshNoPiece == 0 && c.pieceNoMesh == 0 && GP[p].vanished == 0;
    if (!ok) { clean = false; ++bad; }
    if (all || !ok)
      printf("%4lld  %6d  %4d  %14.6f  %10.2e  %9.2e  %10.2e  %4lld/%-5lld  %lld+%lld/%lld%s\n", I.ids[p],
             (int)GP[p].pieces.size(), (int)GB[p].pieces.size(), c.volMesh, rPM, rBM, c.vtxDev, c.inOut, c.inPts,
             c.meshNoPiece, c.pieceNoMesh, c.boxPts, c.dataOk ? (ok ? "" : "  <-- PROBLEM") : "  <-- BROKEN DATA");
  }
  printf("parts: %d checked, %d with problems\n", N, bad);
  printf("  pieces: compiled-in %d, mesh BSP %d; shrunk pieces vanished: compiled-in %d, mesh BSP %d\n", (int)nP,
         (int)nB, (int)vanP, (int)vanB);
  printf("  volume, relative difference (largest over parts): compiled-in vs mesh %.3g, mesh BSP vs mesh %.3g, "
         "compiled-in vs mesh BSP %.3g\n",
         mxPM, mxBM, mxPB);
  printf("  compiled-in vertices vs pieces rebuilt from the planes: largest distance %.3g mm\n", mxVtx);
  printf("  random points in pieces: %lld, outside the mesh %lld\n", inPts, inOut);
  printf("  random points in the mesh boxes: %lld (%lld inside the mesh); in the mesh but in no piece %lld, "
         "in a piece but not in the mesh %lld\n",
         boxPts, meshIn, meshNoPiece, pieceNoMesh);
  printf("  winding numbers: largest |w - round(w)| %.3g\n", mxWind);
  double tParts = secs();

  // ---- the placement with both decompositions
  std::vector<Entry> E;
  if (!loadPlacement(placementPath, I, E, err)) {
    fprintf(stderr, "input error: placement file %s: %s\n", disp(placementPath).c_str(), err.c_str());
    return 2;
  }
  EntryChecks C = entryChecks(I, E);
  printf("placement: %s, %d entries\n", disp(placementPath).c_str(), (int)E.size());
  printf("  entry checks: missing %d, duplicate %d, unknown_id %d, bad_entry %d, bad_quaternion %d\n",
         (int)C.missing.size(), (int)C.dupl.size(), (int)C.unknownE.size(), (int)C.badE.size(), (int)C.badQ.size());
  struct Side {
    const char* name;
    const std::vector<PartGeom>* G;
    std::vector<Placed> PL;
    double H = 0;
    std::vector<int> outs;
    std::vector<OverlapRec> ovl;
    std::vector<std::pair<int, int>> pairs;
    size_t nCand = 0;
    bool legal = false;
  } S[2] = {{"compiled-in pieces", &GP}, {"mesh BSP pieces", &GB}};
  for (auto& s : S) {
    bool any = false;
    for (auto& e : E) {
      if (!e.usable) continue;
      Placed P = placePart((*s.G)[e.part], e);
      s.H = any ? std::max(s.H, P.box.hi.z) : P.box.hi.z;
      any = true;
      if (!outSides(P, I).sides.empty()) s.outs.push_back(e.pos);
      s.PL.push_back(std::move(P));
    }
    s.ovl = findOverlaps(s.PL, *s.G, E, s.nCand);
    for (auto& o : s.ovl) s.pairs.push_back({std::min(o.ea, o.eb), std::max(o.ea, o.eb)});
    std::sort(s.pairs.begin(), s.pairs.end());
    s.legal = C.ok() && s.outs.empty() && s.ovl.empty();
  }
  bool sameH = std::fabs(S[0].H - S[1].H) <= 1e-9, sameOut = S[0].outs == S[1].outs,
       samePairs = S[0].pairs == S[1].pairs, sameLegal = S[0].legal == S[1].legal;
  printf("  height: compiled-in pieces %.9f mm, mesh %.9f mm -- %s by %.3g mm\n", S[0].H, S[1].H,
         sameH ? "same, differing" : "DIFFERENT", S[0].H - S[1].H);
  printf("  out_of_chamber: compiled-in pieces %d, mesh %d -- %s\n", (int)S[0].outs.size(), (int)S[1].outs.size(),
         sameOut ? "same entries" : "DIFFERENT entries");
  printf("  overlap: compiled-in pieces %d pairs, mesh BSP pieces %d pairs -- %s\n", (int)S[0].pairs.size(),
         (int)S[1].pairs.size(), samePairs ? "same pairs" : "DIFFERENT pairs");
  auto idOf = [&](int entry) { return (long long)E[entry].id; };
  for (int a = 0; a < 2; ++a) {
    const Side &s = S[a], &o = S[1 - a];
    size_t shown = 0;
    for (auto& r : s.ovl) {
      std::pair<int, int> pr{std::min(r.ea, r.eb), std::max(r.ea, r.eb)};
      bool both = std::binary_search(o.pairs.begin(), o.pairs.end(), pr);
      if (both && (!all || a == 1)) continue;
      if (!all && ++shown > 50) { printf("    ... more\n"); break; }
      printf("    %s id %lld (entry %d) x id %lld (entry %d): depth ~%.4f mm near (%.3f, %.3f, %.3f)\n",
             both ? "both:" : (a == 0 ? "only compiled-in:" : "only mesh BSP:"), idOf(r.ea), r.ea, idOf(r.eb), r.eb,
             r.depth, r.loc.x, r.loc.y, r.loc.z);
    }
  }
  printf("  LEGAL: compiled-in pieces %s, mesh BSP pieces %s -- %s\n", S[0].legal ? "yes" : "no",
         S[1].legal ? "yes" : "no", sameLegal ? "agree" : "DISAGREE");
  bool agree = sameH && sameOut && samePairs && sameLegal;
  printf("crosscheck: %s\n", clean && agree ? "OK (data clean, verdicts agree)"
                                            : (clean ? "verdicts DISAGREE" : (agree ? "DATA PROBLEMS" : "DATA PROBLEMS, verdicts DISAGREE")));
  printf("elapsed: %.2f s (per-part checks %.2f s)\n", secs(), tParts);
  return clean && agree ? 0 : 1;
}
#endif
