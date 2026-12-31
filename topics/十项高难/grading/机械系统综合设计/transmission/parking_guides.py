"""Full-stroke bearing rectangles, infinitesimal support and spring locators."""

from __future__ import annotations

from dataclasses import dataclass
from itertools import product
import math

import cadquery as cq
import numpy as np
from common.resolution import FIT
from numpy.polynomial import Polynomial
from scipy.optimize import linprog
from shapely import Polygon, Point, get_parts, union_all
from shapely.affinity import translate

from .parking_path import ScopeViolation, Unresolved
from .parking_profiles import EPS, _edge_points, sorted_unique


def _plane(g, side, ctx, d, e):
    """Recover the actual outer and inner wires, never a bounding rectangle."""
    from .joints_geometry import boundary

    if g.get("sources"):
        return union_all([_plane(src, side, ctx, d, e) for src in g["sources"]])
    faces = ctx.world[g[side]].Faces()
    group = [faces[j] for j in g["i" + side]]
    if len(group) > 1:
        group = cq.Compound.makeCompound(group).clean().Faces()
    frame = np.array([d, e]).T
    regions = []
    for face in group:
        for edge in face.Edges():
            if edge.geomType() == "LINE":
                continue
            pts = _edge_points(edge)
            chord = pts[-1] - pts[0]
            length = np.linalg.norm(chord)
            if length < FIT or np.max(np.linalg.norm(
                np.cross(pts - pts[0], chord / length), axis=1
            )) > FIT:
                raise ScopeViolation("guide and stop boundaries must be straight")
        outer = np.asarray(boundary(face)) @ frame
        holes = [np.asarray(boundary(cq.Face.makeFromWires(w))) @ frame for w in face.innerWires()]
        p = Polygon(outer, holes)
        if not p.is_valid or abs(p.area - face.Area()) > max(1e-7, p.length * FIT):
            raise ValueError("guide has no finite planar material region")
        regions.append(p)
    if not regions:
        raise ValueError("empty guide region")
    return union_all(regions)


def _events(a, b):
    """Translations at which a polygon vertex passes a finite edge of b."""
    def wires(region):
        return [w for p in get_parts(region) for w in (p.exterior, *p.interiors)]

    fixed = wires(b)
    for w in wires(a):
        for x, y in list(w.coords)[:-1]:
            for v in fixed:
                pts = list(v.coords)
                for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
                    if min(y0, y1) - EPS <= y <= max(y0, y1) + EPS:
                        if abs(y1 - y0) > 1e-10:
                            yield x0 - x + (x1 - x0) * (y - y0) / (y1 - y0)
                        else:
                            yield x0 - x
                            yield x1 - x


def _rectangle(a, b, t):
    area = translate(a, xoff=t).intersection(b)
    if area.is_empty or area.area <= 1e-7 or area.geom_type != "Polygon" or area.interiors:
        raise ValueError(f"guide overlap vanishes or is disconnected at {t:.9g} mm")
    coords = np.array(area.simplify(1e-9).exterior.coords[:-1])
    # A STEP split can leave a vertex inside the first straight edge.
    if len(coords) > 4:
        v = np.roll(coords, -1, axis=0) - coords
        coords = coords[abs(v[:, 0] * np.roll(v[:, 1], 1) - v[:, 1] * np.roll(v[:, 0], 1)) > 1e-9]
    if len(coords) != 4:
        raise ValueError(f"guide overlap at {t:.9g} mm is not a filled rectangle")
    edges = np.roll(coords, -1, axis=0) - coords
    unit = edges / np.linalg.norm(edges, axis=1)[:, None]
    if np.max(abs(np.sum(unit * np.roll(unit, 1, axis=0), axis=1))) > 1e-8:
        raise ValueError(f"non-rectangular bearing region at {t:.9g} mm")
    # A physical face keeps its straight edge directions on an event cell.
    # Sorting by the outgoing edge direction makes the correspondence stable.
    start = int(np.argmin(np.round(np.arctan2(unit[:, 1], unit[:, 0]) % (2 * math.pi), 9)))
    return np.roll(coords, -start, axis=0)


@dataclass(slots=True)
class Rectangle:
    lo: float
    hi: float
    a: np.ndarray
    b: np.ndarray

    def corners(self, t):
        if self.hi - self.lo < 1e-12:
            return self.a
        return self.a + (self.b - self.a) * ((t - self.lo) / (self.hi - self.lo))


def _align(a, b):
    options = [np.roll(q, j, axis=0) for q in (b, b[::-1]) for j in range(4)]
    return min(options, key=lambda x: np.linalg.norm(x - a))


class Face:
    def __init__(self, ctx, guide, body, jid, d, lo, hi):
        self.g = guide
        self.jid, self.body = jid, body
        self.d = d
        self.n = np.array(guide["n"], float)
        v = np.cross(self.n, d)
        if abs(np.linalg.norm(v) - 1.0) > 1.0e-7:
            raise ValueError("guide direction is not parallel to its side")
        self.e = v / np.linalg.norm(v)
        a = _plane(guide, "a", ctx, d, self.e)
        b = _plane(guide, "b", ctx, d, self.e)
        self.sources = [
            (src, _plane(src, "a", ctx, d, self.e), _plane(src, "b", ctx, d, self.e))
            for src in guide.get("sources", [])
        ]
        p = np.array(guide["center"], float)
        self.gap = float(guide["gap"])
        origin = self.n * (p @ self.n)
        basis = np.array([d, self.e])
        ev = [*_events(a, b), *(-t for t in _events(b, a))]
        self.cuts = sorted_unique([lo, hi] + [t for t in ev if lo < t < hi], 1e-9)
        if len(self.cuts) < 2:
            self.cuts = [lo, hi]
        self.pieces = []
        for x, y in zip(self.cuts, self.cuts[1:]):
            r0 = _rectangle(a, b, x)
            r1 = _align(r0, _rectangle(a, b, y))
            rm = _align((r0 + r1) / 2, _rectangle(a, b, (x + y) / 2))
            # On a fixed intersection topology the coordinates are affine.
            # Check the endpoint pairing, including degenerate event order.
            if np.max(abs(rm - (r0 + r1) / 2)) > 1e-7:
                raise Unresolved(f"{jid}: guide rectangle changes branch on [{x},{y}]")
            self.pieces.append(Rectangle(x, y, r0 @ basis + origin, r1 @ basis + origin))

    def corners(self, t):
        for p in self.pieces:
            if p.lo - EPS <= t <= p.hi + EPS:
                return p.corners(t)
        raise ValueError(f"{self.jid}: outside verified guide travel")

    def hosts(self, p, t):
        """Find actual contacting instances when a guide spans a fixed seam."""
        if not self.sources:
            return self.g["a"], self.g["b"]
        x, y = p @ self.d, p @ self.e
        for src, a, b in self.sources:
            if a.distance(Point(x - t, y)) <= EPS and b.distance(Point(x, y)) <= EPS:
                return src["a"], src["b"]
        raise ValueError(f"{self.jid}: no material at a prescribed guide reaction point")

    def points(self, t):
        c = self.corners(t)
        # The mating plane was projected to the nominal moving face. Guide
        # play is checked separately and does not offset the ideal path.
        return np.array(
            [
                c[0] + u * (c[1] - c[0]) + v * (c[3] - c[0])
                for u, v in product((0.25, 0.75), repeat=2)
            ]
        )


def _area(c):
    return np.linalg.norm(np.cross(c[1] - c[0], c[3] - c[0]))


def _origin_bound(faces, lo, hi):
    """Rational centroid extrema, area quadratic and first moment cubic."""
    M = [Polynomial([0.0]) for _ in range(3)]
    mass = Polynomial([0.0])
    for f in faces:
        c0, c1 = f.corners(lo), f.corners(hi)
        a, b, h = _area(c0), _area(c1), _area((c0 + c1) / 2)
        e = 2 * (a + b - 2 * h)
        area = Polynomial([a, b - a - e, e])
        mass += area
        for j, (x, y) in enumerate(zip(c0.mean(axis=0), c1.mean(axis=0))):
            M[j] += area * Polynomial([x, y - x])
    limits = []
    for poly in M:
        roots = (poly.deriv() * mass - poly * mass.deriv()).roots()
        ts = [0.0, 1.0, *(z.real for z in roots if abs(z.imag) < 1e-7 and 0 < z.real < 1)]
        vals = [poly(t) / mass(t) for t in ts]
        limits.append([min(vals), max(vals)])
    return np.asarray(limits).T


def _small_motion(faces, left_bound, right_bound, depth=0):
    # Normalized one-step displacements. If any feasible point crosses a
    # face of the unit box, scaling it back reaches the box boundary. At
    # |z|<=1 each varying row is relaxed by its L1 uncertainty. This proves
    # all intermediate positions when the resulting LP lies in the box.
    origin_lo, origin_hi = _origin_bound(
        [f for f in faces if abs(f.n[0]) < 0.5], left_bound, right_bound
    )
    centre = (origin_lo + origin_hi) / 2
    radius = (origin_hi - origin_lo) / 2
    theta = math.radians(0.5)
    rows, rhs = [], []
    for f in faces:
        c0, c1 = f.corners(left_bound), f.corners(right_bound)
        for p, q in zip(c0, c1):
            radial = (p + q) / 2 - centre
            err = abs(p - q) / 2 + radius
            r = np.array(
                [abs(f.n[1]) + abs(f.n[2]), abs(f.n[2]) + abs(f.n[0]), abs(f.n[0]) + abs(f.n[1])]
            )
            rows.append(np.r_[0.8 * f.n, theta * np.cross(radial, f.n)])
            rhs.append(max(f.gap, 0.0) + theta * (err @ r))
    eq = [np.r_[faces[0].d, np.zeros(3)]]
    # Bounding the auxiliary search to twice the admissible box keeps
    # singular unsupported directions finite without accepting them.
    worst = 0.0
    for c in np.vstack((np.eye(6), -np.eye(6))):
        sol = linprog(
            c, A_ub=rows, b_ub=rhs, A_eq=eq, b_eq=[0.0], bounds=(-2.0, 2.0), method="highs"
        )
        if not sol.success:
            raise Unresolved("guide small-motion bound could not be solved")
        worst = max(worst, -float(sol.fun))
        if worst > 1 + 1e-8:
            break
    if worst <= 1 + 1e-8:
        return worst
    if right_bound - left_bound < 1.0e-8:
        raise ValueError(f"guide permits excessive non-working displacement at {left_bound:.9g} mm")
    mid = (left_bound + right_bound) / 2
    if depth >= 20 or right_bound - left_bound <= 2*FIT:
        raise Unresolved(f"guide local bounds undecided on [{left_bound:.9g},{right_bound:.9g}]")
    _small_motion(faces, mid, mid, depth + 1)
    return max(
        _small_motion(faces, left_bound, mid, depth + 1),
        _small_motion(faces, mid, right_bound, depth + 1),
    )


def support(ctx, m, ranges):
    guides = {}
    for body in m.names:
        if m.axes[body].center is not None:
            continue
        lo, hi = ranges[body]
        d = np.array(ctx.guides[body], float)
        faces, seen = [], set()
        for jid, row in ctx.joints.items():
            if row["type"] != "prismatic" or ctx.body_of[row["parts"][0]] != body:
                continue
            mate = ctx.mates[jid]
            if not mate.get("ok") or mate.get("guide") != "planes":
                raise ValueError(f"{jid}: missing verified parking guide")
            if np.linalg.norm(np.asarray(mate["axis"]) - d) > 1e-7:
                raise ValueError(f"{jid}: guides disagree on direction")
            for g in mate["planes"]:
                token = tuple(
                    (p["a"], p["b"], tuple(p["ia"]), tuple(p["ib"])) for p in g.get("sources", [g])
                )
                if token in seen:
                    continue
                seen.add(token)
                faces.append(Face(ctx, g, body, jid, d, lo, hi))
        if len(faces) < 4:
            raise ValueError(f"{body}: missing side or axial guide")
        cuts = sorted_unique([t for f in faces for t in f.cuts], 1e-9)
        if len(cuts) == 1:
            cuts.append(cuts[0])
        bound = max(
            _small_motion(faces, left_bound, right_bound)
            for left_bound, right_bound in zip(cuts, cuts[1:])
        )
        ctx.emit(
            "parking",
            f"guide/{body}",
            True,
            state="P",
            parts=ctx.bodies[body]["parts"],
            travel_mm=[lo, hi],
            intervals=len(cuts) - 1,
            bearing_rectangles=len(faces),
            normalized_motion_upper=bound,
        )
        guides[body] = faces
    return guides


def spring_travel(ctx, m, paths):
    """The minimum of overlap lengths of translating finite guide lands."""
    records = {}
    for key, s in m.springs.items():
        sizes, overlaps = [], []
        for piece in paths:
            # Each overlap is a min of affine functions. A change of the
            # best locator requires a separate check at the crossing.
            laws = []
            for loc in s["locators"]:
                if not 0.03 - 1e-9 <= loc["diametral"] <= 0.15 + 1e-9:
                    continue
                host = ctx.body_of[loc["host"]]
                seats = [ctx.body_of[part] for part in s["parts"]]
                if host not in seats or host not in ctx.valid_bodies:
                    raise ValueError(f"{key}: locator detached from either spring seat")
                a, b = (
                    (0.0, 0.0)
                    if host == seats[0]
                    else (
                        m.lengths[key].at(piece.x) - s["length"],
                        float(m.lengths[key].a @ piece.v),
                    )
                )
                laws.extend(
                    [
                        (0.0, 0.0),
                        (loc["lo"] + a, b),
                        (loc["hi"] + a, b),
                        (m.lengths[key].at(piece.x), float(m.lengths[key].a @ piece.v)),
                    ]
                )
            ts = [piece.lo, piece.hi]
            for i, (x, v) in enumerate(laws):
                for y, w in laws[:i]:
                    if abs(w - v) > 1e-12:
                        t = (x - y) / (w - v)
                        if piece.lo < t < piece.hi:
                            ts.append(t)
            for t in ts:
                length = m.lengths[key].at(piece.at(t))
                sizes.append(length)
                vals = [a + b * t for a, b in laws]
                spans = [
                    min(vals[i + 2], length) - max(0.0, vals[i + 1]) for i in range(0, len(vals), 4)
                ]
                overlaps.append(max(spans, default=0.0))
        lo, hi = min(sizes), max(sizes)
        minimum = min(overlaps)
        if lo < s["solid"] - 1e-9 or hi > s["free"] + 1e-9 or minimum < 1 - 1e-9:
            raise ValueError(f"{key}: seat travel [{lo:.9g},{hi:.9g}], pilot overlap {minimum:.9g}")
        item = dict(
            length_mm=[lo, hi],
            pilot_min_mm=minimum,
            force_N=[s["k"] * (s["free"] - hi), s["k"] * (s["free"] - lo)],
        )
        records[key] = item
        ctx.emit("parking", f"spring/{key}", True, state="P", parts=[key, *s["parts"]], **item)
    return records
