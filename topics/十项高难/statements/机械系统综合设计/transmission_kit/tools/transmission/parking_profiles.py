"""Finite X-extruded working contours read from the submitted solids.

YZ is a complex plane. Edges are oriented with material on the left, regardless
of STEP winding or which way the index traverses the boundary. All kinematic
intersections use the original circular/linear primitives, never the display mesh.
"""

from __future__ import annotations

from dataclasses import dataclass
import cmath
import math
from math import tau
from itertools import chain

import cadquery as cq
import numpy as np

from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps
from OCP.ShapeAnalysis import ShapeAnalysis_CanonicalRecognition
from OCP.gp import gp_Pln, gp_Cylinder

from common.geometry import Surface, bounds, nearest


# Numerical root/rejoin tolerance, not a design allowance.
EPS = 2e-8
from common.resolution import FIT as FORM
ANGLE = math.radians(0.01)


def dot(a, b):
    return a.real * b.real + a.imag * b.imag


def cross(a, b):
    return a.real * b.imag - a.imag * b.real


def turn(a):
    return complex(math.cos(a), math.sin(a))


def yz(v):
    return complex(v[1], v[2])


def xyz(x, p):
    return [float(x), float(p.real), float(p.imag)]


def unit(z):
    if abs(z) < 1e-13:
        raise ValueError("zero in-plane direction")
    return z / abs(z)


def point(v):
    if (
        not isinstance(v, (list, tuple, np.ndarray))
        or len(v) != 3
        or any(isinstance(x, (bool, str)) or not math.isfinite(float(x)) for x in v)
    ):
        raise ValueError("expected a finite three-dimensional hint")
    return np.asarray(v, dtype=float)


def sorted_unique(values, tol=1e-10):
    ans = []
    for v in sorted(values):
        if not ans or v - ans[-1] > tol:
            ans.append(float(v))
    return ans


@dataclass(frozen=True, slots=True)
class Curve:
    a: complex
    b: complex
    c: complex | None = None
    sweep: float = 0.0
    faces: tuple = ()

    @property
    def r(self):
        """Signed radius. A concave side is negative."""
        return math.copysign(abs(self.a - self.c), self.sweep) if self.c is not None else 0.0

    @property
    def length(self):
        return self.r * self.sweep if self.c is not None else abs(self.b - self.a)

    @property
    def full(self):
        return abs(self.sweep) >= tau - 1e-11

    @property
    def ends(self):
        return () if self.full else (self.a, self.b)

    def normal(self, p):
        return (
            -1j * unit(self.b - self.a)
            if self.c is None
            else math.copysign(1, self.sweep) * unit(p - self.c)
        )

    def position(self, t):
        if self.c is None:
            return self.a + t * (self.b - self.a)
        return self.c + turn(t * self.sweep) * (self.a - self.c)

    def param(self, p):
        if self.c is None:
            v = self.b - self.a
            return dot(p - self.a, v) / dot(v, v)
        alpha = math.copysign(1.0, self.sweep) * cmath.phase((p - self.c) / (self.a - self.c))
        # Return the closest of the two possible parameters at a branch cut.
        if alpha < -(tau - abs(self.sweep)) / 2:
            alpha += tau
        return alpha / abs(self.sweep)

    def contains(self, p, tol=EPS):
        """Finite trimming check, including the support surface."""
        if self.c is not None:
            if abs(abs(p - self.c) - abs(self.r)) > tol:
                return False
            if self.full:
                return True
        elif abs(dot(p - self.a, self.normal(p))) > tol:
            return False
        h = tol / self.length
        return -h <= self.param(p) <= 1 + h

    def radial(self, center=0j):
        """Exact radial range, including interior stationary points."""
        radii = [abs(z - center) for z in (self.a, self.b)]
        if self.c is None:
            v = self.b - self.a
            t = dot(center - self.a, v) / dot(v, v)
            if 0 < t < 1:
                radii.append(abs(self.position(t) - center))
        elif abs(self.c - center) > EPS:
            d = unit(self.c - center) * self.r
            for q in (self.c + d, self.c - d):
                if self.contains(q):
                    radii.append(abs(q - center))
        return min(radii), max(radii)

    def moved(self, rot=1 + 0j, offset=0j):
        return Curve(
            self.a * rot + offset,
            self.b * rot + offset,
            None if self.c is None else self.c * rot + offset,
            self.sweep,
            self.faces,
        )


@dataclass(frozen=True, slots=True)
class Axis:
    """A measured unit slide or an X pivot. Position is signed mm or rad."""

    center: complex | None = None
    direction: complex = 0j

    def transform(self, value):
        if self.center is None:
            return 1 + 0j, self.direction * value
        r = turn(value)
        return r, (1 - r) * self.center

    def speed(self, p):
        return self.direction if self.center is None else 1j * (p - self.center)

    def move(self, p, value):
        r, d = self.transform(value)
        return p * r + d


@dataclass(frozen=True, slots=True)
class Profile:
    key: str
    part: str
    body: str
    lo: float
    hi: float
    segments: tuple[Curve, ...]

    @property
    def closed(self):
        return abs(self.segments[-1].b - self.segments[0].a) < EPS

    @property
    def faces(self):
        return sorted(set(chain.from_iterable(s.faces for s in self.segments)))

    def radial(self, center=0j):
        rs = [s.radial(center) for s in self.segments]
        return min(r[0] for r in rs), max(r[1] for r in rs)

    def at(self, axis, value):
        if not value:
            return self.segments
        transform = axis.transform(value)
        return tuple(s.moved(*transform) for s in self.segments)


@dataclass(frozen=True, slots=True)
class Pair:
    key: str
    a: Profile
    b: Profile
    stop: bool = False

    @property
    def lo(self):
        return max(self.a.lo, self.b.lo)

    @property
    def hi(self):
        return min(self.a.hi, self.b.hi)

    @property
    def width(self):
        return self.hi - self.lo

    @property
    def x(self):
        return (self.hi + self.lo) / 2

    def swapped(self):
        return Pair(self.key, self.b, self.a, self.stop)


def _edge_points(edge):
    if edge.geomType() == "LINE":
        return np.array([p.toTuple() for p in (edge.startPoint(), edge.endPoint())])
    if edge.geomType() == "CIRCLE":
        return np.array([edge.positionAt(x).toTuple() for x in (0.0, 0.25, 0.5, 0.75, 1.0)])
    pts = edge.sample(float(FORM / 4))[0]
    if len(pts) < 2:
        raise ValueError("undetermined trim edge")
    return np.array([p.toTuple() for p in pts])


def _equivalent(index, face):
    """Recover equivalent support surfaces; finite trims are checked below."""
    analyzer = ShapeAnalysis_CanonicalRecognition(face.wrapped)
    plane = gp_Pln()
    if analyzer.IsPlane(FORM, plane):
        point = np.asarray(plane.Location().Coord())
        normal = np.asarray(plane.Axis().Direction().Coord())
        if normal @ np.array(face.normalAt().toTuple()) < 0:
            normal = -normal
        return Surface(index, face, "plane", point, normal, residual=analyzer.GetGap())
    analyzer.ClearStatus()
    cyl = gp_Cylinder()
    if not analyzer.IsCylinder(FORM, cyl):
        return None
    point = np.asarray(cyl.Location().Coord())
    axis = np.asarray(cyl.Axis().Direction().Coord())
    u0, u1, v0, v1 = face.uvBounds()
    n, p = face.normalAt((u0 + u1) / 2, (v0 + v1) / 2)
    bore = float(np.array(n.toTuple()) @ (np.array(p.toTuple()) - point)) < 0.0
    return Surface(
        index, face, "cylinder", point, axis, cyl.Radius(), bore, residual=analyzer.GetGap()
    )


def _make_strip(f):
    """Reject interruptions, axial tilt, redrawn tapers and trimmed-out material.

    A complete strip has equal end profiles and area equal to the arc-length
    times the width. Boundary classification also excludes a hole with the
    same extrema and arbitrary slanted end trims.
    """
    if f.kind == "plane":
        if abs(f.axis[0]) > math.sin(ANGLE):
            raise ValueError("working wall not parallel to X")
    elif f.kind == "cylinder":
        if math.hypot(*f.axis[1:]) > math.sin(ANGLE):
            raise ValueError("working cylinder not parallel to X")
    else:
        raise ValueError("working strip is not linear or circular")
    if f.face.innerWires():
        raise ValueError("an interior trim interrupts the axial work strip")
    vertices = [np.asarray(v.Center().toTuple()) for v in f.face.Vertices()]
    lo = min(p[0] for p in vertices)
    hi = max(p[0] for p in vertices)
    if hi <= lo + EPS:
        raise ValueError("empty axial working width")
    if f.kind == "plane":
        n = unit(yz(f.axis))
        if any(abs(dot(yz(v) - yz(f.p), n)) > FORM + 1e-9 for v in vertices):
            raise ValueError("working wall has excessive taper")
    else:
        center = yz(f.p) + yz(f.axis) * ((lo + hi) / 2 - f.p[0]) / f.axis[0]
        if (hi - lo) * abs(yz(f.axis)) / 2 + abs(f.residual) > FORM + 1e-9:
            raise ValueError("working cylinder is not a constant extrusion")

    end_pts = [[], []]
    lengths = [0.0, 0.0]
    for edge in f.face.Edges():
        pts = _edge_points(edge)
        low, high = np.min(pts[:, 0]), np.max(pts[:, 0])
        if high - low <= EPS:
            j = int(abs(low - hi) < abs(low - lo))
            if max(abs(low - (lo, hi)[j]), abs(high - (lo, hi)[j])) > EPS:
                raise ValueError("interrupted work strip")
            end_pts[j].extend(yz(p) for p in pts)
            if edge.geomType() in ("CIRCLE", "LINE"):
                lengths[j] += edge.Length()
            else:
                from OCP.GCPnts import GCPnts_AbscissaPoint
                from OCP.BRepAdaptor import BRepAdaptor_Curve

                lengths[j] += GCPnts_AbscissaPoint.Length_s(BRepAdaptor_Curve(edge.wrapped), 1e-11)
        elif np.max(np.linalg.norm(pts[:, 1:] - pts[0, 1:], axis=1)) > FORM + 1e-9:
            raise ValueError("slanted or interrupted axial trim")
    if not all(end_pts) or abs(lengths[0] - lengths[1]) > FORM + 1e-9:
        raise ValueError("different end trims")
    pts = end_pts[0] + end_pts[1]
    if f.kind == "plane":
        tangent = n * 1j
        a, b = (fn(pts, key=lambda z: dot(tangent, z)) for fn in (min, max))
        s = Curve(a, b, faces=(f.index,))
    else:
        radius = f.radius
        if min(radius, lengths[0]) <= EPS:
            raise ValueError("invalid arc")
        sweep = (-1 if f.bore else 1) * lengths[0] / radius
        if abs(sweep) > tau + 1e-8:
            raise ValueError("repeated arc")
        if abs(abs(sweep) - tau) < 1e-9:
            sweep = math.copysign(tau, sweep)
        # The sampled support includes end and interior points. Exactly one
        # endpoint choice covers the finite interval, except at a full circle.
        ends = [yz(v) for v in vertices if abs(v[0] - lo) <= EPS]
        s = None
        for a in ends:
            cand = Curve(a, center + turn(sweep) * (a - center), center, sweep, (f.index,))
            if all(cand.contains(z, FORM + 1e-9) for z in pts):
                s = cand
                break
        if s is None:
            raise ValueError("cannot recover finite circular interval")
    area = f.face.Area()
    area_tol = max(1.0e-7, 1.0e-9 * area)
    if f.face.geomType() not in ("PLANE", "CYLINDER"):
        props = GProp_GProps()
        BRepGProp.SurfaceProperties_s(f.face.wrapped, props, 1.0e-13)
        area = props.Mass()
        # OCC's quadrature of rational parameterizations retains a small
        # residual even for a mathematically exact full cylinder. Complete
        # edge and hole tests above are independent of this area cross-check.
        area_tol = max(area_tol, area * 2.0e-8)
    if (
        s.length < EPS
        or abs(s.length - lengths[0]) > FORM + 1e-9
        or abs(s.length * (hi - lo) - area) > area_tol
    ):
        raise ValueError("trimmed out material in the working band")
    return float(lo), float(hi), s


def _join(a, b):
    if abs(a.b - b.a) > EPS or (a.c is None) != (b.c is None):
        return None
    if a.c is None:
        if abs(a.normal(a.a) - b.normal(b.a)) > 1e-9:
            return None
        return Curve(a.a, b.b, faces=a.faces + b.faces)
    if abs(a.c - b.c) > EPS or abs(a.r - b.r) > EPS or abs(a.sweep + b.sweep) > tau + 1e-10:
        return None
    return Curve(a.a, b.b, a.c, a.sweep + b.sweep, a.faces + b.faces)


class Walls:
    """Index finite surfaces once, then merge artificial face partitions."""

    def __init__(self, ctx, name):
        self.name = name
        self.body = ctx.body_of[name]
        shape = ctx.world[name]
        self.features = {f.index: f for f in ctx.reg.features(name)}
        for i, face in enumerate(shape.Faces()):
            if i in self.features or face.geomType() not in (
                "BSPLINE",
                "BEZIER",
                "EXTRUSION",
                "REVOLUTION",
            ):
                continue
            try:
                support = _equivalent(i, face)
            except (ValueError, RuntimeError):
                continue
            if support is not None:
                self.features[i] = support
        self.boxes = {}
        self.strips = {}
        self.errors = {}
        self.faces = {}
        for i, f in self.features.items():
            # Perpendicular caps, fillets, bores transverse to X etc. cannot
            # be selected by a profile. Retain the actual trimmed face for
            # finite hint checks only on plausible extrusion supports.
            if f.kind == "plane" and abs(f.axis[0]) > math.sin(ANGLE):
                continue
            if f.kind == "cylinder" and abs(yz(f.axis)) > math.sin(ANGLE):
                continue
            self.boxes[i] = bounds(f.face)
            self.faces[i] = f.face

    def _raw(self, i):
        if i not in self.strips and i not in self.errors:
            try:
                self.strips[i] = _make_strip(self.features[i])
            except (ValueError, RuntimeError, IndexError) as exc:
                self.errors[i] = str(exc)
        return self.strips.get(i)

    def _strip(self, i):
        record = self._raw(i)
        if record is None:
            raise ValueError(self.errors[i])
        lo, hi, s = record
        if s.full:
            return record
        # Join only adjacent strips with the same X span and material side.
        changed = True
        while changed and not s.full:
            changed = False
            for j, box in self.boxes.items():
                if j in s.faces or not any(
                    box[0, 1] - EPS <= z.real <= box[1, 1] + EPS
                    and box[0, 2] - EPS <= z.imag <= box[1, 2] + EPS
                    for z in (s.a, s.b)
                ):
                    continue
                test = self._raw(j)
                if test is None or abs(lo - test[0]) > EPS or abs(hi - test[1]) > EPS:
                    continue
                merged = _join(s, test[2]) or _join(test[2], s)
                if merged:
                    s, changed = merged, True
                    break
        for j in s.faces:
            self.strips[j] = lo, hi, s
        return lo, hi, s

    def select(self, hint, interior=True, allowed=None):
        p = point(hint)
        vertex = cq.Vertex.makeVertex(*p)
        found = {}
        for i in self.boxes if allowed is None else allowed:
            box = self.boxes[i]
            if np.any(p < box[0] - 0.002000001) or np.any(p > box[1] + 0.002000001):
                continue
            dist, _, q = nearest(vertex, self.faces[i])
            if dist > 0.002 + 1e-9:
                continue
            lo, hi, s = self._strip(i)
            if interior and (
                min(q[0] - lo, hi - q[0]) <= EPS
                or (not s.full and min(abs(yz(q) - z) for z in s.ends) <= EPS)
            ):
                continue
            found[tuple(sorted(s.faces))] = lo, hi, s
        if len(found) != 1:
            raise ValueError(f"{self.name}: {len(found)} finite working walls at {p.tolist()}")
        return next(iter(found.values()))

    def profile(self, row, require_closed=False):
        more = row.get("more", [])
        if not isinstance(more, list):
            raise ValueError("profile.more is not an array")
        data = [self.select(p) for p in [row["seed"], *more]]
        lo, hi, _ = data[0]
        seg = [s for _, _, s in data]
        ids = list(chain.from_iterable(s.faces for s in seg))
        if len(set(ids)) != len(ids):
            raise ValueError("a merged working wall is repeated")
        if any(abs(x - lo) > EPS or abs(y - hi) > EPS for x, y, _ in data):
            raise ValueError("axial ranges disagree")

        def follows(seq):
            return all(abs(a.b - b.a) <= EPS for a, b in zip(seq, seq[1:]))

        if not follows(seg):
            seg.reverse()
        if not follows(seg):
            raise ValueError("disconnected or unordered profile")
        profile = Profile(row["id"], self.name, self.body, lo, hi, tuple(seg))
        if require_closed and not profile.closed:
            raise ValueError("incomplete output-lock loop")
        # The surfaces belong to a valid solid at the same interior section.
        # Repeated vertices still indicate self-contact/non-simple loops.
        ends = [s.a for s in seg] + ([] if profile.closed else [seg[-1].b])
        for i, p in enumerate(ends):
            if any(abs(p - q) < EPS for q in ends[i + 1 :]):
                raise ValueError("self-touching profile")
        return profile
