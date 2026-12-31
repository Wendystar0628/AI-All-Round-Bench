"""Recover complete spur rims from the *trimmed* lateral faces of a solid.

A transverse edge of a proven straight prism is the same section at every
interior x, including the two one-sided limits.  Keeping the edge identities
also keeps the root, working flank and top separate for contact and strength.
The coordinates in Piece are Y,Z in mm. No design parameters enter extraction.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, replace
from functools import lru_cache
import hashlib
import math

import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Curve, BRepAdaptor_Surface
from OCP.BRepClass import BRepClass_FaceClassifier
from OCP.GeomAbs import GeomAbs_Circle, GeomAbs_Line
from OCP.GeomConvert import GeomConvert_BSplineCurveToBezierCurve
from OCP.TopAbs import TopAbs_IN
from OCP.gp import gp_Pnt
from scipy.optimize import minimize_scalar
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Polygon, Point

from common.geometry import bounds
from common.gears import TAU, rotate_xy
from common.model import finite
from common.resolution import FIT

CHORD = 0.0002
# Independent limits on a full contour and on a mating pair's base pitches.
PROFILE = 0.005
BASE_PITCH = 0.005
JOIN = 2e-6
EPS = 1e-9


class Unresolved(ValueError):
    """An uncertified measurement, never usable as a positive fit."""

    def __init__(self, message, **measurements):
        super().__init__(message)
        self.measurements = measurements


def require(test, why):
    if not test:
        raise ValueError(why)


def norm(p):
    return np.hypot(p[..., 0], p[..., 1])


def angle(p):
    return np.arctan2(p[..., 1], p[..., 0])


def direction(a):
    return np.stack((np.cos(a), np.sin(a)), axis=-1)


def cross(a, b):
    return a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]


def dot(a, b):
    return (a * b).sum(axis=-1)


def wrap(t, period=TAU):
    return (t + period / 2) % period - period / 2


def join(paths):
    return np.concatenate([p[:-1] for p in paths] + [paths[-1][-1:]])


def circ_points(center, radius, a0, sweep, chord=CHORD):
    theta = 2 * math.acos(max(-1.0, 1.0 - chord / radius))
    n = max(1, math.ceil(abs(sweep) / max(theta, 1e-12)))
    if n > 1000000:
        raise Unresolved("circle chord subdivision limit")
    return center + radius * direction(np.linspace(a0, a0 + sweep, n + 1))


@lru_cache(maxsize=64)
def _halves(n):
    # de Casteljau at 1/2 for a batch of rational Bezier segments
    if n > 128:
        raise Unresolved("Bezier degree exceeds subdivision budget")
    m = np.zeros((n, n))
    for i in range(n):
        m[i, :i + 1] = [math.comb(i, j) / 2**i for j in range(i + 1)]
    return m, m[::-1, ::-1].copy()


def _bezier_points(b, chord):
    """Convex-hull certificate against finite chords, also for rational poles.

    Every curve point is in the chord's closed tube. Conversely orthogonal
    projection onto the chord covers the chord by continuity of the curve.
    The result therefore bounds both directed distances, including at knots.
    """
    n = b.NbPoles()
    p = np.array([b.Pole(i + 1).Coord()[1:] for i in range(n)])
    w = np.array([b.Weight(i + 1) for i in range(n)])
    if w.min() <= 0:
        raise Unresolved("non-positive rational pole weight")
    q = np.column_stack((p * w[:, None], w))[None, ...]
    left, right = _halves(n)
    for _ in range(17):
        xy = q[:, :, :2] / q[:, :, 2:]
        a, v = xy[:, :1], xy[:, -1:] - xy[:, :1]
        t = dot(xy - a, v) / np.maximum(dot(v, v), 1e-30)
        err = norm(xy - a - v * np.clip(t, 0, 1)[..., None])
        if err.max() <= chord:
            return np.vstack([xy[:, 0], xy[-1, -1]])
        if len(q) * n > 500000:
            break
        q = np.stack((left @ q, right @ q), axis=1).reshape(-1, n, 3)
    raise Unresolved("Bezier chord bound not closed")


def _rational_type(curves, xy):
    """Recognise a NURBS line or circular arc over *all* Bezier spans.

    For a rational arc with homogeneous poles X,Y,W the polynomial
    (X-cx W)^2 + (Y-cy W)^2 - r^2 W^2 vanishes. Product coefficients in
    Bernstein form and the minimum positive weight bound the radial error.
    A three-point circle is only a candidate, not the acceptance test.
    """
    if norm(xy[0] - xy[-1]) < 1e-9:
        return "curve", None, None
    if len(xy) <= 2 or len(curves) > 1:
        d = xy[-1] - xy[0]
        line = True
        for c in curves:
            p = np.array([c.Pole(i+1).Coord()[1:] for i in range(c.NbPoles())])
            if (np.max(abs(cross(p - xy[0], d))) > 1e-9 * norm(d)
                    or (np.diff(p, axis=0) @ d).min() < -1e-14):
                line = False
                break
        if line:
            return "line", None, None
    if len(xy) < 3:
        return "curve", None, None
    base = xy[0]
    rows = xy[[len(xy)//2, -1]] - base
    if abs(cross(*rows)) < 1e-12:
        return "curve", None, None
    center = base + np.linalg.solve(rows * 2, dot(rows, rows))
    r = norm(base - center)
    if r < 1e-6 or np.max(abs(norm(xy - center) - r)) > 2e-7:
        return "curve", None, None
    sign = np.sign(cross(xy[0] - center, xy[-1] - center))
    for c in curves:
        n = c.NbPoles() - 1
        p = np.array([c.Pole(i+1).Coord()[1:] for i in range(n+1)]) - center
        w = np.array([c.Weight(i+1) for i in range(n+1)])
        if sign == 0 or np.min(sign * cross(p[:-1], p[1:])) < -1e-9:
            return "curve", None, None
        fact = np.array([math.comb(n, i) for i in range(n+1)]) * w
        x, y = (fact[:, None] * p).T
        residual = np.convolve(x, x) + np.convolve(y, y) - r*r * np.convolve(fact, fact)
        scale = np.array([math.comb(2*n, i) for i in range(2*n+1)]) * r * w.min()**2
        if np.max(abs(residual) / scale) > 1e-8:
            return "curve", None, None
    return "arc", center, float(r)


def _edge(e, chord=CHORD, *, controls=None):
    c = BRepAdaptor_Curve(e.wrapped)
    u, v = c.FirstParameter(), c.LastParameter()
    p = np.array(c.Value(u).Coord()[1:])
    q = np.array(c.Value(v).Coord()[1:])
    kind = e.geomType()
    if kind == "LINE":
        return np.stack((p, q)), "line", None, None
    if kind == "CIRCLE":
        circle = c.Circle()
        if abs(circle.Axis().Direction().X()) < 1 - 1e-12:
            raise Unresolved("non-transverse circular trim")
        center = np.asarray(circle.Location().Coord()[1:])
        r = circle.Radius()
        sweep = math.copysign(v - u, circle.Axis().Direction().X())
        pts = circ_points(center, r, angle(p - center), sweep, chord)
        pts[0], pts[-1] = p, q
        return pts, "arc", center, r
    if kind == "BEZIER":
        bs = c.Bezier()
        if u != 0 or v != 1:
            bs.Segment(u, v)
        curves = [bs]
    elif kind == "BSPLINE":
        conv = GeomConvert_BSplineCurveToBezierCurve(c.BSpline(), u, v, 1e-12)
        curves = [conv.Arc(i + 1) for i in range(conv.NbArcs())]
    else:
        raise Unresolved("unsupported transverse curve: " + kind)
    xy = join([_bezier_points(b, chord) for b in curves])
    typ, center, radius = _rational_type(curves, xy)
    if typ == "curve" and controls is not None:
        for b in curves:
            controls.append(np.array([(*b.Pole(i+1).Coord()[1:], b.Weight(i+1))
                                      for i in range(b.NbPoles())]))
    return xy, typ, center, radius


@dataclass
class Piece:
    xy: np.ndarray
    kind: str
    center: np.ndarray | None
    radius: float | None
    faces: tuple
    normal: np.ndarray
    lo: float
    hi: float
    controls: tuple = ()

    def reverse(self):
        return replace(self, xy=self.xy[::-1], controls=tuple(c[::-1] for c in self.controls[::-1]))

    def relative(self, origin):
        return replace(self, xy=self.xy - origin,
                       center=None if self.center is None else self.center - origin,
                       controls=tuple(p - [*origin, 0] for p in self.controls))


def _prismatic(f):
    """Certify that the *support* is translated along X, prior to trimming."""
    s = BRepAdaptor_Surface(f.wrapped)
    typ = f.geomType()
    if typ == "PLANE":
        return abs(s.Plane().Axis().Direction().X()) < 1e-10
    if typ == "CYLINDER":
        d = s.Cylinder().Axis().Direction()
        return math.hypot(d.Y(), d.Z()) < 1e-10
    if typ == "EXTRUSION":
        d = s.Direction()
        return math.hypot(d.Y(), d.Z()) < 1e-10
    if typ not in ("BSPLINE", "BEZIER"):
        return False
    b = s.BSpline() if typ == "BSPLINE" else s.Bezier()
    if b.NbUPoles() * b.NbVPoles() > 100000:
        raise Unresolved("large spline surface")
    pw = np.array([[(*b.Pole(i + 1, j + 1).Coord(), b.Weight(i + 1, j + 1))
                    for j in range(b.NbVPoles())] for i in range(b.NbUPoles())])
    for a in (pw, pw.swapaxes(0, 1)):
        if (np.ptp(a[:, :, 1:3], axis=0).max() <= 1e-9 and
                np.ptp(a[:, :, 3] / a[:, :1, 3], axis=0).max() <= 1e-12):
            dx = np.diff(a[:, :, 0], axis=0)
            if dx.min() >= 0 or dx.max() <= 0:
                return True
    return False


def _trimmed_analytic(f, idx):
    """Split a support that OCC has unified with a neighbouring land.

    All trims must be parallel or normal to X. Therefore the winding of the
    face on an open axial slab is constant between adjacent generators.
    One face-classification query identifies each such *entire* interval.
    """
    typ = f.geomType()
    if typ not in ("PLANE", "CYLINDER"):
        return []
    axial, levels = [], set()
    for edge in f.Edges():
        a, b = np.array([p.toTuple() for p in (edge.startPoint(), edge.endPoint())])
        levels.update([round(a[0], 9), round(b[0], 9)])
        if abs(a[0] - b[0]) < 1e-8:
            if edge.geomType() not in ("LINE", "CIRCLE") or np.ptp(bounds(edge)[:, 0]) > 5e-7:
                return []
        elif edge.geomType() == "LINE" and norm(a[1:] - b[1:]) < 1e-8:
            axial.append((min(a[0], b[0]), max(a[0], b[0]), a[1:]))
        else:
            return []
    if len(axial) < 2:
        return []
    if typ == "CYLINDER":
        c = BRepAdaptor_Surface(f.wrapped).Cylinder()
        center, r = np.array(c.Location().Coord()[1:]), c.Radius()
        u0, u1, v0, v1 = f.uvBounds()
        normal, point = f.normalAt((u0 + u1) / 2, (v0 + v1) / 2)
        sign = np.sign(dot(np.array(normal.toTuple()[1:]), np.array(point.toTuple()[1:]) - center))
    else:
        normal = np.array(f.normalAt().toTuple()[1:])
        tangent = np.array([-normal[1], normal[0]])
    result = []
    levels = sorted(levels)
    for lo, hi in zip(levels, levels[1:]):
        x = (lo + hi) / 2
        pts = np.array([p for start, end, p in axial if start < x < end])
        if len(pts) < 2:
            continue
        if typ == "CYLINDER":
            phis = np.sort(angle(pts - center))
            ranges = zip(phis, np.r_[phis[1:], phis[0] + TAU])
        else:
            pts = pts[np.argsort(pts @ tangent)]
            ranges = zip(pts, pts[1:])
        for p, q in ranges:
            if typ == "CYLINDER":
                if not 1e-10 < q - p < TAU - 1e-10:
                    continue
                v = direction((p + q) / 2)
                mid = center + v * r
            else:
                if norm(q - p) < 1e-10:
                    continue
                mid = (p + q) / 2
            if BRepClass_FaceClassifier(f.wrapped, gp_Pnt(x, *mid), 1e-8).State() != TopAbs_IN:
                continue
            if typ == "CYLINDER":
                path = circ_points(center, r, p, q - p)
                result.append(Piece(path, "arc", center, r, (idx,), sign * v, lo, hi))
            else:
                result.append(Piece(np.stack((p, q)), "line", None, None, (idx,), normal, lo, hi))
    return result


def _piece_strip(f, idx):
    """Finite axial projections of uninterrupted generating curves.

    An inner trimming loop removes its
    entire axial projection from the complete width.  A non-rectangular outer
    trim is never silently extrapolated to a rectangle.
    """
    edges = f.Edges()
    rectangle = len(edges) == 4
    if not rectangle:
        edges = f.outerWire().Edges()
    along, across = [], []
    for e in edges:
        curve = BRepAdaptor_Curve(e.wrapped)
        a = curve.Value(curve.FirstParameter()).Coord()
        b = curve.Value(curve.LastParameter()).Coord()
        transverse = math.hypot(a[1] - b[1], a[2] - b[2])
        if abs(a[0] - b[0]) <= 1e-7:
            if curve.GetType() not in (GeomAbs_Line, GeomAbs_Circle):
                if np.ptp(bounds(e)[:, 0]) > 5e-7:
                    return []
            across.append((float((a[0] + b[0]) / 2), e if transverse > 1e-9 else None))
        elif transverse <= 1e-7:
            if curve.GetType() != GeomAbs_Line:
                if np.max(np.ptp(bounds(e)[:, 1:], axis=0)) > 5e-7:
                    return []
            along.append((min(a[0], b[0]), max(a[0], b[0])))
        else:
            return []
    if not across or not along:
        return []
    lo, hi = min(a[0] for a in across), max(a[0] for a in across)
    if hi <= lo + EPS or any(lo + EPS < x < hi - EPS for x, _ in across):
        return _trimmed_analytic(f, idx)
    if abs(sum(b - a for a, b in along) - 2 * (hi - lo)) > 5e-7:
        return _trimmed_analytic(f, idx)
    rectangle = rectangle and len(along) == 2 and all(e is not None for _, e in across)
    spans = [(lo, hi)]
    for hole in ([] if rectangle else f.innerWires()):
        start, end = bounds(hole)[:, 0]
        spans = [(a, b) for x, y in spans for a, b in
                 ((x, min(y, start)), (max(x, end), y)) if b > a + EPS]
    out = []
    for x, e in across:
        if abs(x - lo) > EPS or e is None:
            continue
        controls = []
        pts, typ, center, r = _edge(e, controls=controls)
        # Only tip and root arcs need an independent material-side normal.
        normal = np.array(f.normalAt().toTuple()[1:]) if typ == "arc" else np.zeros(2)
        if norm(pts[0] - pts[-1]) <= 1e-9:
            continue
        for a, b in spans:
            out.append(Piece(pts, typ, center, r, (idx,), normal, a, b, tuple(controls)))
    return out


def _cycles(pieces):
    """Connect endpoints, never by the arbitrary order of OCC face numbers."""
    if len(pieces) < 6:
        return
    ends = np.array([p.xy[[0, -1]] for p in pieces]).reshape(-1, 2)
    pairs = cKDTree(ends).query_ball_point(ends, JOIN)
    done = set()
    for start in range(0, len(ends), 2):
        if start // 2 in done:
            continue
        chain, at = [], start
        while at // 2 not in done:
            done.add(at // 2)
            p = pieces[at // 2]
            chain.append(p if at % 2 == 0 else p.reverse())
            j = at ^ 1
            if len(pairs[j]) != 2:
                break
            at = sum(pairs[j]) - j
            if at == start:
                if len(chain) >= 6:
                    xy = np.vstack([p.xy[:-1] for p in chain])
                    if cross(xy, np.roll(xy, -1, axis=0)).sum() < 0:
                        chain = [p.reverse() for p in reversed(chain)]
                    yield chain
                break


def _merge(chain):
    def mergeable(a, b):
        if a.kind == b.kind == "line":
            p, q = a.xy[-1] - a.xy[0], b.xy[-1] - b.xy[0]
            return dot(p, q) > 0 and abs(cross(p, q)) <= (norm(p) * norm(q)) * 1e-8
        return (a.kind == b.kind == "arc" and
                norm(a.center - b.center) < 1e-7 and abs(a.radius - b.radius) < 1e-7)

    def fuse(a, b):
        return replace(a, xy=join([a.xy, b.xy]), faces=a.faces + b.faces)

    out = []
    for p in chain:
        if out and mergeable(out[-1], p):
            out[-1] = fuse(out[-1], p)
        else:
            out.append(p)
    if len(out) > 1 and mergeable(out[-1], out[0]):
        out[0] = fuse(out[-1], out[0])
        out.pop()
    return out


@dataclass
class Band:
    center: np.ndarray
    internal: bool
    x: tuple
    pieces: list
    faces: tuple
    outline: LineString
    lo_r: float
    hi_r: float


def _band(chain):
    # A full train needs at least six separate tip/space arcs on one axis.
    chain = _merge(chain)
    arcs = [p for p in chain if p.kind == "arc"]
    if len(arcs) < 6:
        return None
    centers = np.array([p.center for p in arcs])
    # Only group possible tip and slot arcs here. The full profile check
    # below keeps each measured centre, radius and endpoint.
    groups = cKDTree(centers).query_ball_point(centers, FIT + EPS)
    ix = max(groups, key=len)
    if len(ix) < 6:
        return None
    center = np.median(centers[ix], axis=0)
    side = [np.sign(dot(arcs[i].normal, arcs[i].xy[0] - center)) for i in ix]
    # A merged split arc may have a normal from a subpatch far from its start.
    internal = np.median(side) < 0
    if any(a != (-1 if internal else 1) for a in side):
        raise Unresolved("inconsistent material sides on cylindrical tooth arcs")
    rr = [arcs[i].radius for i in ix]
    if max(rr) - min(rr) < 0.002 - EPS:
        return None
    pts = np.vstack([p.xy[:-1] for p in chain])
    line = LineString(np.vstack([pts, pts[0]]))
    if not line.is_simple or not Polygon(line).contains(Point(center)):
        return None
    return Band(center, bool(internal), (max(p.lo for p in chain), min(p.hi for p in chain)),
                [p.relative(center) for p in chain],
                tuple(sorted({i for p in chain for i in p.faces})), line, min(rr), max(rr))


def discover(shape):
    """Find every complete prismatic contour, union identical adjacent spans."""
    pieces, unresolved = [], []
    for idx, f in enumerate(shape.Faces()):
        try:
            if _prismatic(f):
                pieces.extend(_piece_strip(f, idx))
        except ValueError as exc:
            unresolved.append((idx, str(exc)))
    levels = sorted({round(x, 8) for p in pieces for x in (p.lo, p.hi)})
    out = []
    seen = set()
    for x0, x1 in zip(levels, levels[1:]):
        active = [p for p in pieces if p.lo < (x0 + x1) / 2 < p.hi]
        if len(active) < 12:
            continue
        for chain in _cycles(active):
            key = tuple(sorted((p.faces, p.lo, p.hi) for p in chain))
            if key in seen:
                continue
            seen.add(key)
            try:
                b = _band(chain)
            except ValueError as exc:
                unresolved.append((chain[0].faces[0], str(exc)))
                continue
            if b is None:
                continue
            for prev in out:
                if (prev.internal == b.internal and abs(prev.x[1] - b.x[0]) < 1e-7 and
                        norm(prev.center - b.center) < 1e-7 and
                        abs(prev.lo_r - b.lo_r) < 1e-7 and abs(prev.hi_r - b.hi_r) < 1e-7 and
                        prev.outline.hausdorff_distance(b.outline) < 1e-7):
                    prev.x = (prev.x[0], b.x[1])
                    prev.faces = tuple(sorted(set(prev.faces + b.faces)))
                    break
            else:
                out.append(b)
    return out, unresolved


def locate(record, bands):
    axis = finite(record["axis_hint"], (3,))
    section = finite(record["section_hint"], (3,))
    ends = finite(record["ends"], (2, 3))
    require(ends[0, 0] < ends[1, 0], "reversed rim end hints")
    require(record["kind"] in ("gear", "spline") and record["side"] in ("internal", "external"),
            "unknown rim kind or side")
    compatible = [b for b in bands if b.internal == (record["side"] == "internal")]
    if not compatible:
        raise Unresolved("no complete axial tooth band of the requested material side",
                         dependency="input.part")
    def rank(b):
        return (norm(axis[1:] - b.center), b.outline.distance(Point(section[1:])),
                abs(ends[0, 0] - b.x[0]) + abs(ends[1, 0] - b.x[1]))
    hits = sorted((b for b in compatible if b.x[0] < section[0] < b.x[1]), key=rank)
    require(hits, "section hint outside full tooth width")
    if len(hits) > 1 and np.max(abs(np.subtract(rank(hits[0]), rank(hits[1])))) < EPS:
        raise Unresolved("ambiguous rim hints", dependency="input.rims")
    best = hits[0]
    for b in compatible:
        if (b is not best and norm(b.center - best.center) < 1e-6 and
                abs(b.hi_r - best.hi_r) < PROFILE and abs(b.lo_r - best.lo_r) < PROFILE):
            if rank(b)[2] + EPS < rank(best)[2]:
                raise ValueError("section and end hints select different tooth bands")
    return best

def _paired_error(a, b):
    """Upper bound on symmetric polyline distance by normalized arclength.

    Between consecutive breakpoints the paired points move linearly. The
    distance is convex there, hence bounded by its two endpoint values.
    """
    if len(a) == len(b):
        same = float(norm(a - b).max())
        if same < 1e-6:
            return same
    def param(xy):
        u = np.r_[0, np.cumsum(norm(np.diff(xy, axis=0)))]
        return u / u[-1]
    t, u = param(a), param(b)
    def directed(x, tx, y, ty):
        return float(norm(x - np.stack([np.interp(tx, ty, col) for col in y.T], axis=1)).max())
    return max(directed(a, t, b, u), directed(b, u, a, t))


def _at_radius(xy, radius):
    """Intersections of a polyline and a circle, using half-open segments."""
    a = xy[:-1]
    d = np.diff(xy, axis=0)
    aa, ad = dot(d, d), dot(a, d)
    require(np.min(aa) > 1e-22, "degenerate tooth edge")
    discr = ad * ad - aa * (dot(a, a) - radius**2)
    q = []
    for s in (-1, 1):
        t = (-ad + s * np.sqrt(np.maximum(discr, 0))) / aa
        use = (discr > 0) & (t >= -1e-11) & (t < 1 - 1e-11)
        q.extend(a[use] + d[use] * t[use, None])
    if not q and abs(norm(xy[-1]) - radius) < 1e-8:
        q.append(xy[-1])
    require(len(q) == 1, "missing or multiple tooth flank crossings")
    return q[0]


@dataclass
class Tooth:
    tip: Piece
    gap: Piece
    sides: tuple  # minus and plus side, each from tip to gap
    working: tuple
    transition: tuple
    theta: float
    thickness: float
    mid: float


@dataclass
class Rim:
    band: Band
    kind: str
    teeth: int
    pitch: float
    phase: float   # material tooth centre in radians, also for internal rims
    tip: float
    root: float
    thickness: float
    train: list
    error: float
    base: float | None = None
    A: float | None = None
    active_root: float | None = None
    periodic_error: float = math.inf
    rolling_error: float = math.inf
    points: np.ndarray | None = None
    work: np.ndarray | None = None
    tooth_id: np.ndarray | None = None
    profile_hash: str = ""

    @property
    def internal(self):
        return self.band.internal

    @property
    def center(self):
        return self.band.center

    @property
    def x(self):
        return self.band.x

    def as_dict(self, part):
        phase = self.phase + (self.pitch / 2 if self.internal and self.kind == "spline" else 0)
        return dict(ok=True, part=part, kind=self.kind,
                    side="internal" if self.internal else "external",
                    center=[sum(self.x) / 2, *self.center], x_mm=list(self.x),
                    teeth=self.teeth, root_mm=self.root, tip_mm=self.tip,
                    phase_deg=math.degrees(wrap(phase, self.pitch)),
                    thickness_rad=self.thickness, faces=list(self.band.faces),
                    base_mm=self.base, A_rad=self.A, active_root_mm=self.active_root,
                    profile_hash=self.profile_hash, profile_bound_mm=self.error,
                    periodic_bound_mm=self.periodic_error,
                    measured_segments=len(self.points))


def _monotone(side, sign):
    """Bound the largest radial reversal on the *entire* tip-to-root path.

    Check the actual extrema of lines and arcs. A positive-weight rational
    Bezier lies in the convex hull of its poles and its derivative is a
    nonnegative combination of forward pole differences. Use these bounds
    in traversal order, without spending a fresh tolerance at each split.
    """
    peak = -math.inf

    def visit(value):
        nonlocal peak
        require(peak - value <= FIT + EPS, "radial reversal on tooth flank")
        peak = max(peak, value)

    for section in side:
        start, stop = section.xy[[0, -1]]
        visit(sign * norm(start))
        if section.kind == "line":
            d = stop - start
            t = -dot(start, d) / dot(d, d)
            if 0 < t < 1:
                visit(sign * norm(start + t*d))
            visit(sign * norm(stop))
            continue
        if section.kind == "arc":
            c = section.center
            first, last = np.unwrap(angle(section.xy - c))[[0, -1]]
            critical = angle(c) + np.arange(-4, 5)*np.pi
            for phi in critical if first < last else critical[::-1]:
                if min(first, last) < phi < max(first, last):
                    visit(sign * norm(c + section.radius * direction(phi)))
            visit(sign * norm(stop))
            continue
        stack = [(p, 0) for p in reversed(section.controls)]
        while stack:
            ctl, depth = stack.pop()
            xy = ctl[:, :2]
            delta = np.diff(xy, axis=0)
            slope = sign * (delta @ xy.T)
            if slope.min() >= 0 or slope.max() <= 0:
                visit(sign * norm(xy[-1]))
                continue
            # The projection onto the starting radius bounds every point
            # from below. The largest pole radius bounds it from above.
            low = (xy @ (xy[0] / norm(xy[0]))).min()
            high = norm(xy).max()
            if sign < 0:
                low, high = -high, -low
            if max(peak, high) - low <= FIT + EPS:
                peak = max(peak, high)
                continue
            require(peak - sign * norm(xy[-1]) <= FIT + EPS,
                    "radial reversal inside involute span")
            if depth == 18:
                raise Unresolved("radial order of rational flank not certified")
            h = np.column_stack((xy * ctl[:, 2:], ctl[:, 2]))
            for basis in reversed(_halves(len(ctl))):
                q = basis @ h
                q[:, :2] /= q[:, 2:]
                stack.append((q, depth + 1))


def _partition(band, kind):
    # All output teeth begin at the same physical contour marker. No fitting
    # of a phase per tooth is allowed in the shape verification.
    pieces = band.pieces
    low, high = band.lo_r, band.hi_r
    internal = band.internal
    mids = (low + high) / 2
    tips, roots = [], []
    for i, p in enumerate(pieces):
        if p.kind == "arc" and norm(p.center) <= FIT + EPS:
            (tips if (p.radius < mids) == internal else roots).append(i)
    n = len(tips)
    require(n >= 3 and len(roots) == n, "tip and root arcs do not alternate on a complete ring")
    def between(i, j, values):
        return [k for k in values if 0 < (k - i) % len(pieces) < (j - i) % len(pieces)]
    def after(i, j):
        return [pieces[k % len(pieces)] for k in range(i + 1, i + (j - i) % len(pieces))]
    train = []
    for i, start in enumerate(tips):
        slots = between(start, tips[(i + 1) % n], roots)
        require(len(slots) == 1, "missing or duplicated root arc")
        slot = slots[0]
        prior = between(tips[i - 1], start, roots)
        require(len(prior) == 1, "missing or duplicated preceding slot")
        neg = [p.reverse() for p in reversed(after(prior[0], start))]
        pos = after(start, slot)
        arc, gap = pieces[start], pieces[slot]
        ends = angle(arc.xy[[0, -1]])
        thickness = float(wrap(ends[1] - ends[0]))
        require(0 < thickness < TAU / n, "tooth arc has zero length or overlaps its neighbour")
        require(0 < wrap(np.diff(angle(gap.xy[[0, -1]]))[0]) < TAU / n,
                "invalid slot bottom arc")
        theta = float(ends[0] + thickness / 2)
        working, trans, crossings = [], [], []
        for side in (neg, pos):
            require(side, "missing flank between tip and root")
            xy = join([p.xy for p in side])
            crossings.append(float(angle(_at_radius(xy, mids))))
            _monotone(side, 1 if internal else -1)
            if kind == "spline":
                require(len(side) == 1 and side[0].kind == "line",
                        "spline flank is not a single radial plane")
                active = 1
            else:
                active = 0
                while active < len(side) and side[active].kind == "curve":
                    active += 1
                if not active:
                    raise Unresolved("no measurable curved involute from tip")
                require(len(side) - active <= 4 and
                        all(p.kind in ("line", "arc") for p in side[active:]),
                        "more than four transitions or a non-circular root relief")
            working.append(join([p.xy for p in side[:active]]))
            trans.append(side[active:])
        w = wrap(crossings[1] - crossings[0])
        require(0 < w < TAU / n, "unresolved tooth material arc at mid-radius")
        train.append(Tooth(arc, gap, (neg, pos), tuple(working), tuple(trans),
                           theta, thickness, float(crossings[0] + w / 2)))
    for k in range(2):
        phi = np.array([angle(_at_radius(join([p.xy for p in t.sides[k]]), mids))
                        for t in train])
        steps = wrap(np.diff(np.r_[phi, phi[0]]))
        require(np.max(abs(steps - TAU / n)) <= 0.12 * TAU / n + EPS,
                "missing tooth or side pitch error exceeds 12 percent")
    return train


def _involute(radius, base):
    t = np.sqrt(np.maximum((radius / base)**2 - 1, 0))
    return t - np.arctan(t)


def _fit(rim, force_base=None):
    """Fit only once for both flanks of every tooth. No mate-specific fits."""
    sign = -1 if rim.internal else 1
    xy, half = [], []
    starts = []
    for i, t in enumerate(rim.train):
        for k, points in enumerate(t.working):
            s = 2 * k - 1
            half.append(s * wrap(angle(points) - rim.phase - i * rim.pitch))
            xy.append(points)
            starts.append(norm(points[-1]))
    radii = norm(np.vstack(xy))
    angles = np.concatenate(half)
    require(np.min(angles) > 0 and np.max(angles) * 2 < rim.pitch,
            "working flank crosses a tooth or gap centre")
    weights = radii**2
    weight_sum = weights.sum()
    def fit_at(base):
        ai = angles + sign * _involute(radii, base)
        A = (ai * weights).sum() / weight_sum
        return float(A), float(np.sum((ai - A)**2 * weights))
    small = float(radii.min())
    if force_base is None:
        trial = minimize_scalar(lambda b: fit_at(b)[1], bounds=(small * 1e-5, small),
                                method="bounded", options={"xatol": 1e-11})
        if not trial.success:
            raise Unresolved("common involute fit did not converge")
        b = min((float(trial.x), small), key=lambda x: fit_at(x)[1])
    else:
        b = float(force_base)
    active_root = float(np.mean(starts))
    require(0 < b <= min(rim.tip, active_root) + EPS and
            abs(active_root - rim.tip) > 1e-8, "no positive involute radius interval")
    # Pair successive actual chord endpoints with ideal roll parameters. The
    # ideal arclength is b*(t1²-t0²)/2; all ideal tangents lie in a cone of
    # angle |t1-t0|. The ideal chord therefore deviates by at most L*angle/2.
    # Actual deviation was bounded by the rational convex hull in _edge.
    end = np.cumsum([len(p) for p in xy]) - 1
    rho = np.clip(radii, min(rim.tip, active_root), max(rim.tip, active_root))
    rho[np.r_[0, end[:-1] + 1]], rho[end] = rim.tip, active_root
    t = np.sqrt(np.maximum((rho / b)**2 - 1, 0))
    sag = b * abs(np.diff(t**2)) * abs(np.diff(t)) / 4
    sag[end[:-1]] = 0.0  # distinct flanks are not joined by a chord
    margin = np.maximum(np.r_[sag, 0], np.r_[0, sag]) + CHORD
    # The same A must explain *all* flanks. Intersect the angular intervals
    # permitted by each endpoint's remaining distance budget. This covers
    # asymmetric machining errors for which an unconstrained mean can fail.
    ai = angles + sign * (t - np.arctan(t))
    delta_r = radii - rho
    residual2 = np.maximum(0, PROFILE - margin)**2 - delta_r**2
    angular = 2*np.arcsin(np.minimum(1, np.sqrt(np.maximum(residual2, 0)/(4*radii*rho))))
    lo, hi = float(np.max(ai - angular)), float(np.min(ai + angular))
    A = float(np.clip(fit_at(b)[0], lo, hi)) if lo <= hi else (lo + hi)/2
    limits = A - sign * _involute(np.array([rim.tip, active_root]), b)
    require(limits.min() > 0 and limits.max() * 2 < rim.pitch,
            "fitted involute crosses tooth or gap centre")
    err_by_point = np.hypot(delta_r, 2*np.sqrt(radii*rho)*np.sin((ai - A)/2)) + margin
    err = float(err_by_point.max())
    if err > PROFILE + EPS:
        side = int(np.searchsorted(end, np.argmax(err_by_point)))
        raise Unresolved(f"common involute profile bound {err:.7g} mm "
                         f"(worst measured side {side})",
                         value=err, max_value=PROFILE, profile_bound_mm=err,
                         teeth=rim.teeth, base_mm=b, worst_tooth=side//2, worst_side=side%2)
    rim.base, rim.A, rim.active_root = b, A, active_root
    rim.error = max(rim.error, err)


def refit_base(rim, base):
    """Return a new certificate using the specified common base radius."""
    candidate = replace(rim)
    _fit(candidate, force_base=base)
    return candidate


def base_pitch_interval(rim):
    """Find a conservative interval of certified base pitches around the fit.

    The final chosen point is always re-certified. This only accelerates
    simultaneous compatibility search; an empty search is not a proof that
    no mathematical fit could exist.
    """
    limits = []
    for bound in (rim.base * 1e-4, min(rim.active_root, rim.tip)):
        sure, probe = rim.base, bound
        for _ in range(29):
            mid = (sure + probe)/2
            try:
                refit_base(rim, mid)
                sure = mid
            except ValueError:
                probe = mid
        limits.append(sure * TAU / rim.teeth)
    return limits


def _outlines(rim):
    points, work, which, hashes = [], [], [], []
    emax, rolling = 0.0, 0.0
    first = None
    for i, tooth in enumerate(rim.train):
        parts = []
        for k, p in enumerate(tooth.transition[0][::-1]):
            parts.append((p.xy[::-1], False))
        parts.extend(((tooth.working[0][::-1], True), (tooth.tip.xy, False),
                      (tooth.working[1], True)))
        parts.extend((p.xy, False) for p in tooth.transition[1])
        parts.append((tooth.gap.xy, False))
        seq = join([p for p, _ in parts])
        q = rotate_xy(seq, -rim.phase - i * rim.pitch)
        if first is None:
            first = q
        emax = max(emax, _paired_error(q, first))
        rolling = max(rolling, float(norm(q - first).max()) if len(q) == len(first) else math.inf)
        # Arclength landmarks, not a STEP filename, label the geometric shape.
        t = np.r_[0, np.cumsum(norm(np.diff(q, axis=0)))]
        grid = np.linspace(0, t[-1], 65)
        probe = np.array([np.interp(grid, t, v) for v in q.T])
        hashes.append(hashlib.sha256(np.rint(probe * 1e5).astype("<i8").tobytes()).digest())
        points.append(seq[:-1])
        work.extend(np.full(len(p) - 1, flag) for p, flag in parts)
        which.extend([i] * (len(seq) - 1))
    rim.points = np.vstack(points)
    rim.work = np.concatenate(work).astype(bool)
    rim.tooth_id = np.array(which, dtype=np.int32)
    rim.periodic_error, rim.rolling_error = emax, rolling
    rim.profile_hash = hashlib.sha256(b"".join(sorted(hashes))).hexdigest()
    require(np.all(norm(np.roll(rim.points, -1, axis=0) - rim.points) > 1e-10),
            "degenerate tooth contour segment")


def analyse(band, kind, *, tolerance=PROFILE):
    train = _partition(band, kind)
    count = len(train)
    pitch = TAU / count
    one = train[0].theta
    phase = one + np.mean([wrap(t.theta - one - i * pitch) for i, t in enumerate(train)])
    tip, root = (float(np.mean([getattr(t, a).radius for t in train])) for a in ("tip", "gap"))
    thickness = float(np.mean([t.thickness for t in train]))
    rim = Rim(band, kind, count, pitch, float(phase), tip, root, thickness, train, 0)
    if kind == "gear":
        _fit(rim)
    # Match the entire two-sided train to one nominal tip, root and relief.
    template, gap_width = None, []
    for i, tooth in enumerate(train):
        theta = phase + i * pitch
        g = angle(tooth.gap.xy[[0, -1]])
        gap_width.append(wrap(g[1] - g[0]))
        for k, trans in enumerate(tooth.transition):
            local = [rotate_xy(p.xy, -theta) * [1, 2 * k - 1] for p in trans]
            tags = [p.kind for p in trans]
            if template is None:
                template = (tags, local)
            require(tags == template[0], "inconsistent mirrored root transition order")
            for a, b in zip(local, template[1]):
                rim.error = max(rim.error, _paired_error(a, b) + 2 * CHORD)
        if kind == "spline":
            for k, p in enumerate(tooth.working):
                v = direction(theta + (2 * k - 1) * thickness / 2)
                ideal = np.array([tip, root])[:, None] * v
                rim.error = max(rim.error, _paired_error(p, ideal))
    width_gap = float(np.mean(gap_width))
    for i, tooth in enumerate(train):
        theta = phase + i * pitch
        for p, r, c, w in ((tooth.tip, tip, theta, thickness),
                           (tooth.gap, root, theta + pitch / 2, width_gap)):
            # Corresponding circular arcs have a linear angle map. Its maximum
            # mismatch is attained at one of the two ends.
            ends = c + np.array([-w / 2, w / 2])
            adiff = abs(wrap(angle(p.xy[[0, -1]] - p.center) - ends)).max()
            err = float(norm(p.center) + abs(p.radius - r) + r * adiff)
            rim.error = max(rim.error, err)
    if rim.error > tolerance + EPS:
        raise Unresolved(f"common full-tooth profile bound {rim.error:.7g} mm",
                         value=rim.error, max_value=tolerance, profile_bound_mm=rim.error,
                         teeth=rim.teeth)
    _outlines(rim)
    return rim


