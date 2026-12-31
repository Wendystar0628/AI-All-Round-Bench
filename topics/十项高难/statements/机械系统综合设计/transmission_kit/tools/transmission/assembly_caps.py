"""Conservative directional separation of the actual finite material faces.

For a solid and a ray parallel to +X through an interior point, the final exit
lies on a +X facing surface (up to limits of regular rays). The first entrance
of the other solid lies on a -X facing surface. At an overlap these events
have to occur on the same ray and in the wrong order. This criterion can
exclude penetration for a *whole translation*, including axial sliding fits
with zero clearance. Use the submitted offsets, including all transverse
drift. No axisymmetry or nominal tooth shape is assumed.
"""

from __future__ import annotations

from functools import cached_property
import math

import numpy as np
from shapely import Point, Polygon, affinity, box, prepare

from OCP.BRepAdaptor import BRepAdaptor_Curve, BRepAdaptor_Surface
from OCP.GeomAbs import (
    GeomAbs_BSplineCurve, GeomAbs_BSplineSurface, GeomAbs_BezierCurve,
    GeomAbs_Circle, GeomAbs_Cylinder, GeomAbs_Line, GeomAbs_Plane,
    GeomAbs_SurfaceOfExtrusion,
)
from OCP.GeomConvert import GeomConvert_BSplineCurveToBezierCurve
from OCP.TopAbs import TopAbs_REVERSED

from common.geometry import bounds


# The chords here give a one-sided proof of *separation* only. Inconclusive
# comparisons go back to actual B-reps. No tessellation is used for overlap.
_CHORD = 0.001
_GUARD = 2e-8


def _bezier_chords(arc, axes):
    """Bound the error by the hull of each positive-weight Bezier span."""
    poles = np.array([arc.Pole(i + 1).Coord() for i in range(arc.NbPoles())])[:, axes]
    weights = np.array([arc.Weight(i + 1) for i in range(arc.NbPoles())])
    if not np.all(weights > 0):
        raise ValueError("invalid rational curve")
    stack = [(np.column_stack((poles * weights[:, None], weights)), 0)]
    result = []
    while stack:
        points, depth = stack.pop()
        p = points[:, :2] / points[:, 2, None]
        delta = p[-1] - p[0]
        d2 = delta @ delta
        t = np.clip((p - p[0]) @ delta / d2, 0, 1) if d2 > 0 else np.zeros(len(p))
        diff = p - p[0] - t[:, None] * delta
        if np.max(np.sum(diff**2, axis=1)) <= _CHORD**2:
            result.append(p[0])
            continue
        if depth >= 24:
            raise ValueError("curve bound unresolved")
        left, right = [points[0]], [points[-1]]
        while len(points) > 1:
            points = (points[:-1] + points[1:]) / 2
            left.append(points[0])
            right.append(points[-1])
        stack.append((np.array(right[::-1]), depth + 1))
        stack.append((np.array(left), depth + 1))
    return np.array([*result, poles[-1]])


def _chords(edge, axes):
    g = BRepAdaptor_Curve(edge.wrapped)
    first, last = g.FirstParameter(), g.LastParameter()
    kind = g.GetType()
    if kind == GeomAbs_Line:
        v = np.array([g.Value(t).Coord() for t in (first, last)])[:, axes]
    elif kind == GeomAbs_Circle:
        c = g.Circle()
        r = c.Radius()
        # The sagitta is at most r * angle**2 / 8.
        n = max(4, math.ceil((last - first) * math.sqrt(r / (8 * _CHORD))))
        t = np.linspace(first, last, n + 1)[:, None]
        center = np.asarray(c.Location().Coord())[axes]
        u, v0 = [np.asarray(x.Direction().Coord())[axes] for x in (c.XAxis(), c.YAxis())]
        v = center + r * (np.cos(t) * u + np.sin(t) * v0)
    elif kind == GeomAbs_BSplineCurve:
        c = GeomConvert_BSplineCurveToBezierCurve(g.BSpline(), first, last, 0.0)
        arcs = [_bezier_chords(c.Arc(i + 1), axes) for i in range(c.NbArcs())]
        if any(math.dist(u[-1], w[0]) > _GUARD for u, w in zip(arcs, arcs[1:])):
            raise ValueError("discontinuous spline")
        v = np.vstack([*[arc[:-1] for arc in arcs], arcs[-1][-1]])
    elif kind == GeomAbs_BezierCurve:
        c = g.Bezier()
        c.Segment(first, last)
        v = _bezier_chords(c, axes)
    else:
        raise ValueError("unsupported chord bound")
    return v[::-1] if edge.wrapped.Orientation() == TopAbs_REVERSED else v


def _wire(wire, axes):
    pts = [_chords(edge, axes) for edge in wire]
    if not pts or len(pts) != len(wire.Edges()):
        raise ValueError("incomplete bounded wire")
    for prior, curr in zip(pts[-1:] + pts[:-1], pts):
        if math.dist(prior[-1], curr[0]) > _GUARD:
            raise ValueError("discontinuous wire")
    # Adjacent STEP curves can differ by their topology tolerance. Retain
    # one copy per joint; the displacement is included in the error budget.
    return np.vstack([p[:-1] for p in pts])


def _circle(wire, axes):
    """Recognize an entire circle. A partial arc is never treated as a hole."""
    edges = wire.Edges()
    if len(edges) != 1 or not edges[0].IsClosed():
        return None
    curve = BRepAdaptor_Curve(edges[0].wrapped)
    if curve.GetType() != GeomAbs_Circle:
        return None
    c = curve.Circle()
    if np.any(np.asarray(c.Axis().Direction().Coord())[axes] != 0):
        return None
    if abs(curve.LastParameter() - curve.FirstParameter() - 2 * math.pi) > 1e-13:
        return None
    return np.asarray(c.Location().Coord())[axes], c.Radius()


class Cap:
    def __init__(self, face, axes, box, flat):
        self.face, self.axes, self.box, self.flat = face, axes, box, flat
        self.rect = box[:, axes]

    @cached_property
    def outer(self):
        if self.flat:
            disc = _circle(self.face.outerWire(), self.axes)
            if disc is not None:
                return disc
        center = self.rect.mean(axis=0)
        return center, math.hypot(*(self.rect[1] - center))

    @cached_property
    def holes(self):
        if not self.flat:
            return ()
        return tuple(c for wire in self.face.innerWires() if (c := _circle(wire, self.axes)))

    @cached_property
    def polygon(self):
        if not self.flat:
            return None
        try:
            p = Polygon(_wire(self.face.outerWire(), self.axes),
                        [_wire(w, self.axes) for w in self.face.innerWires()])
            if p.is_empty or not p.is_valid:
                return None
            prepare(p)
            return p
        except Exception:
            return None

    @cached_property
    def radial(self):
        # Bounds only. They can cull a small pin inside a toothed ring even
        # when neither profile has a single circular outside/inside wire.
        center, radius = self.outer
        poly = self.polygon
        if poly is None:
            return center, 0., radius
        err = _CHORD + 2 * _GUARD
        outer = np.linalg.norm(np.asarray(poly.exterior.coords) - center, axis=1).max() + err
        inner = poly.distance(Point(center)) - err
        return center, max(inner, 0.), min(float(outer), radius)

    def apart(self, other, shift, drift, gap, resolution=0.):
        # The entire transverse displacement is inside this disc. Closed
        # tangency is safe only for solid/solid insertion, never for a tool.
        def enough(distance):
            return distance >= drift - resolution if gap == 0 else distance > drift + gap

        x, r = self.outer
        y, s = other.outer
        if enough(math.dist(x + shift, y) - (r + s)):
            return True
        for center, radius in self.holes:
            if enough(radius - (math.dist(center + shift, y) + s)):
                return True
        for center, radius in other.holes:
            if enough(radius - (math.dist(center, x + shift) + r)):
                return True
        a, b = self.polygon, other.polygon
        # A non-flat face can fit inside the aperture of a verified toothed end face.
        # Both its box and its enclosing disc are supersets of the shadow.
        if a is None and b is None:
            return False
        _, inner_a, outer_a = self.radial
        _, inner_b, outer_b = other.radial
        sep = math.dist(x + shift, y)
        if enough(max(inner_a - (sep + outer_b), inner_b - (sep + outer_a),
                      sep - (outer_a + outer_b))):
            return True
        if a is None or b is None:
            poly, cap, offset = (a, other, -shift) if a is not None else (b, self, shift)
            center, radius = cap.outer
            margin = drift + gap + _CHORD + 2 * _GUARD
            if poly.distance(Point(center + offset)) > radius + margin:
                return True
            return poly.distance(box(*(cap.rect + offset).ravel())) > margin
        if shift[0] or shift[1]:
            a = affinity.translate(a, *shift)
        # Winding numbers are unchanged off each curve's chord-error tube.
        # A positive separation after both error budgets excludes intersection.
        return not a.dwithin(b, drift + gap + 2 * (_CHORD + 2 * _GUARD))


def _shadow(surface, axes):
    """A certified zero-area projection of a straight extruded side wall."""
    kind = surface.GetType()
    if kind == GeomAbs_Cylinder:
        d = surface.Cylinder().Axis().Direction()
    elif kind == GeomAbs_SurfaceOfExtrusion:
        d = surface.Direction()
    elif kind == GeomAbs_BSplineSurface:
        sp = surface.BSpline()
        if sp.IsURational() or sp.IsVRational():
            return False
        p = np.array([[sp.Pole(i + 1, j + 1).Coord() for i in range(sp.NbUPoles())]
                      for j in range(sp.NbVPoles())])[:, :, axes]
        return np.array_equal(p, np.broadcast_to(p[:1], p.shape)) or np.array_equal(
            p, np.broadcast_to(p[:, :1], p.shape))
    else:
        return False
    return not np.any(np.asarray(d.Coord())[axes])


class Facing:
    """Cache positive/negative candidate faces for both directions of an axis."""

    def __init__(self, shape, axis):
        self.axis = axis
        self.axes = [i for i in range(3) if i != axis]
        self.sides = {1: [], -1: []}
        for face in shape.Faces():
            surf = BRepAdaptor_Surface(face.wrapped)
            sign = 0
            flat = False
            if surf.GetType() == GeomAbs_Plane:
                plane = surf.Plane()
                n = np.asarray(plane.Axis().Direction().Coord())
                # A revolved end can have an indirect parameter frame. Its
                # geometric normal is U x V, before applying face orientation.
                if not plane.Direct():
                    n = -n
                if n[axis] == 0:
                    continue
                sign = (1 if n[axis] > 0 else -1) * (
                    -1 if face.wrapped.Orientation() == TopAbs_REVERSED else 1)
                flat = not np.any(n[self.axes])
            elif _shadow(surf, self.axes):
                continue
            box = bounds(face)
            if flat:
                box[:, axis] = plane.Location().Coord()[axis]
            cap = Cap(face, self.axes, box, flat)
            for side in (1, -1):
                if sign in (0, side):
                    self.sides[side].append(cap)
        if not all(self.sides.values()):
            raise ValueError("no bounding faces")
        self.boxes = {s: np.array([c.box for c in cs]) for s, cs in self.sides.items()}

    def test(self, other, sign, start, end, gap=0.0, *, resolution=0.):
        """Return True only on a complete separation proof, else candidate caps."""
        axis, axes = self.axis, self.axes
        a, b = self.sides[sign], other.sides[-sign]
        ba, bb = self.boxes[sign], other.boxes[-sign]
        low, high = np.minimum(start, end), np.maximum(start, end)
        center = (start[axes] + end[axes]) / 2
        drift = math.dist(start[axes], end[axes]) / 2
        # Block the pairing to keep peak memory linear even with many teeth.
        for left in range(0, len(a), 96):
            aa = ba[left:left + 96]
            if sign == 1:
                d = bb[None, :, 0, axis] - (aa[:, None, 1, axis] + high[axis])
            else:
                d = (aa[:, None, 0, axis] + low[axis]) - bb[None, :, 1, axis]
            maybe = d < -resolution if gap == 0 else d <= gap
            if not maybe.any():
                continue
            for i in axes:
                dist = np.maximum(bb[None, :, 0, i] - (aa[:, None, 1, i] + high[i]),
                                  (aa[:, None, 0, i] + low[i]) - bb[None, :, 1, i])
                maybe &= dist < -resolution if gap == 0 else dist <= gap
            for i, j in zip(*np.nonzero(maybe)):
                c, q = a[left + i], b[j]
                if not c.apart(q, center, drift, gap, resolution):
                    return c, q
        return True
