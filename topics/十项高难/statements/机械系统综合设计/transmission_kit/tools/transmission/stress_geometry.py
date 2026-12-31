"""Geometry behind section 3.4.

Coordinates of a section model have their origin on the part's own axis.
Plane faces are OCCT common faces or translated caps of straight prisms.
Their area and moments retain
holes, trimmed arcs and the exact STEP curves.  Circular cuts through an
axially constant layer use analytic intersections with every boundary edge.
Non-circular edges are sampled at the ordinary engineering resolution.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import cached_property
from math import acos, atan2, ceil, cos, hypot, pi, sin, sqrt, tau

import cadquery as cq
import numpy as np
from common.resolution import ASSEMBLY
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepClass import BRepClass_FaceClassifier
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common, BRepAlgoAPI_Section
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps
from OCP.TopAbs import TopAbs_REVERSED, TopAbs_IN
from OCP.gp import gp_Pnt, gp_Pln, gp_Dir
from shapely.geometry import Polygon

from common.geometry import bounds

CHORD = ASSEMBLY
EPS = 1e-8
EX = (1, 0, 0)


class SectionGeometryError(ValueError):
    """A failure to measure a cut, not evidence of a missing design input."""


def _boolean(a, b, operator=BRepAlgoAPI_Common):
    # Use a serial operation and leave the shared input shapes unchanged.
    from OCP.TopTools import TopTools_ListOfShape
    op = operator()
    aa, bb = TopTools_ListOfShape(), TopTools_ListOfShape()
    aa.Append(a.wrapped)
    bb.Append(b.wrapped)
    op.SetArguments(aa)
    op.SetTools(bb)
    op.SetNonDestructive(True)
    op.SetRunParallel(False)
    op.Build()
    if not op.IsDone() or op.Shape().IsNull():
        raise SectionGeometryError("切面与实体求交未完成")
    return cq.Shape.cast(op.Shape())


def props(face):
    p = GProp_GProps()
    BRepGProp.SurfaceProperties_s(face.wrapped, p, 1e-10, False)
    a = float(p.Mass())
    g = np.array(p.CentreOfMass().Coord())
    m = p.MatrixOfInertia()
    i = np.array([[m.Value(j+1, k+1) for k in range(3)] for j in range(3)])
    if a <= 0 or not np.isfinite(i).all():
        raise SectionGeometryError("截面积或惯性矩未解")
    return a, g, i


def distinct(values, eps=EPS):
    out = []
    for v in sorted(float(x) for x in values if np.isfinite(x)):
        if not out or v > out[-1] + eps:
            out.append(v)
    return out


def _proj_radial_bounds(bb):
    lo, hi = bb[:, 1:].copy()
    return (np.linalg.norm(np.maximum(0, np.maximum(lo, -hi))),
            np.linalg.norm(np.maximum(abs(lo), abs(hi))))


def _angle(p):
    return atan2(p[1], p[0])


def _arg(a):
    return (a + pi) % tau - pi


def _arc_angles(a, b, candidates):
    """Interior positions on a directed arc of absolute span <= 2*pi."""
    d = 1 if b > a else -1
    return [a + d*s for c in candidates
            if EPS*1e-3 < (s := (d*(c-a)) % tau) < abs(b-a)-EPS*1e-3]


class PolarArc:
    """Endpoint of an occupied azimuth interval, analytic between events.

    In polar coordinates a line or offset circle has the form
    cos(theta-base) = m*r + k/r.  The branch sign and the unwrapping
    integer are fixed on any one open sweep interval.
    """

    __slots__ = ("lo", "hi", "m", "k", "sign", "base", "enter")

    def __init__(self, a, b, m, k, sign, base):
        self.lo, self.hi = sorted((a, b))
        self.m, self.k, self.sign, self.base = m, k, sign, base
        self.enter = b > a

    def at(self, r):
        v = self.m*r + self.k/r if r > 1e-14 else 0.0
        return self.base + self.sign*acos(min(1.0, max(-1.0, v)))

@dataclass
class Sector:
    left: PolarArc | None = None
    right: PolarArc | None = None
    shift: float = 0.0

    def angles(self, r):
        if self.left is None:
            return 0.0, tau
        return self.left.at(r), self.right.at(r) + self.shift

    def width(self, r):
        x, y = self.angles(r)
        return min(tau, max(0.0, y-x))

class Profile:
    """One connected plane material face, including all interior loops."""

    def __init__(self, face):
        self.face = face if face.normalAt().x > 0 else face.reverse()
        self.area, centroid, inertia = props(self.face)
        self.center = centroid[1:]
        self.J = float(inertia[0, 0] + self.area * (self.center @ self.center))
        self.cov = np.trace(inertia)/2 * np.eye(2) - inertia[1:, 1:]
        self.events = []
        self.branches = []
        self.points, self.circles = [], []
        self.curved = False
        edges = self.face.Edges()
        self.junctions = {}
        # Reuse the physical vertex shared by successive trims. OCCT's
        # per-edge parameter bounds need not project to the same point.
        # This is common where a drilled ellipse meets an arc. Anchor
        # BOTH incident edges to the same point, including sampled curves.
        for e in edges:
            if e.geomType()!="CIRCLE":
                continue
            circle = e._geomAdaptor().Circle()
            center = np.asarray(circle.Location().Coord()[1:])
            for v in e.Vertices():
                d = np.asarray(v.Center().toTuple()[1:])-center
                if abs(hypot(*d)-circle.Radius())<=1e-5 and hypot(*d)>1e-12:
                    if v not in self.junctions or hypot(*center)<1e-9:
                        self.junctions[v] = center+d*(circle.Radius()/hypot(*d))
        for edge in edges:
            self._edge(edge)
        del self.junctions
        if (min(self.events, default=0) > EPS and BRepClass_FaceClassifier(
                self.face.wrapped, gp_Pnt(float(centroid[0]),0,0), 1e-9).State() == TopAbs_IN):
            self.events.append(0.)
        self.events = distinct(self.events)
        if len(self.events) < 2 or self.J <= 0:
            raise SectionGeometryError("平面截面没有正径向宽度或正极惯性矩")
        self.rmin, self.rmax = self.events[0], self.events[-1]
        self.points = np.array(self.points)
        self._rlo = np.array([b.lo for b in self.branches])
        self._rhi = np.array([b.hi for b in self.branches])

    def _edge(self, edge):
        rev = edge.wrapped.Orientation() == TopAbs_REVERSED
        kind = edge.geomType()
        ad = edge._geomAdaptor()
        t0, t1 = ad.FirstParameter(), ad.LastParameter()
        if rev:
            t0, t1 = t1, t0
        p = np.array(ad.Value(t0).Coord()[1:])
        q = np.array(ad.Value(t1).Coord()[1:])
        v = edge.Vertices()
        if len(v)==2:
            y,z = (self.junctions.get(u,np.asarray(u.Center().toTuple()[1:])) for u in v)
            if hypot(*(p-y)) > hypot(*(p-z)):
                y,z = z,y
            if max(hypot(*(p-y)),hypot(*(q-z))) < CHORD:
                p,q = y,z
        self.points.extend([p, q])
        if kind == "LINE":
            self._line(p, q)
        elif kind == "CIRCLE":
            c = ad.Circle()
            origin = np.array(c.Location().Coord()[1:])
            rad = c.Radius()
            start = _angle(p - origin)
            end = start + (t1-t0)*np.sign(c.Axis().Direction().X())
            end += _arg(_angle(q-origin)-end)
            self.circles.append((origin, rad, start, end))
            off = hypot(*origin)
            if off < 1e-9:
                self.events.append(rad)
                return
            beta = _angle(origin)
            cut = [start, end] + _arc_angles(start, end, (beta, beta+pi))
            cut.sort(reverse=end < start)
            m, k = 0.5 / off, (off*off - rad*rad) / (2*off)
            for a, b in zip(cut, cut[1:]):
                low, high = (hypot(origin[0]+rad*cos(t), origin[1]+rad*sin(t)) for t in (a,b))
                if a==start:
                    low = hypot(*p)
                if b==end:
                    high = hypot(*q)
                self.events.extend((low, high))
                if abs(low-high) > EPS:
                    s = 1 if sin((a+b)/2 - beta) > 0 else -1
                    self.branches.append(PolarArc(low, high, m, k, s, beta))
        else:
            self.curved = True
            seq = [np.array(p.toTuple()[1:]) for p in edge.sample(float(CHORD))[0]]
            if not seq:
                raise SectionGeometryError("截面曲线无可测弦段")
            if edge.IsClosed():
                # The sampler omits the repeated closing vertex. Close
                # first and orient exactly once. Nearest-end matching
                # would flip a reversed bore back into a solid island.
                seq = [p, *seq[1:], p]
                if rev:
                    seq.reverse()
            else:
                if np.linalg.norm(seq[0]-p) > np.linalg.norm(seq[-1]-p):
                    seq.reverse()
                # Replace the sampled endpoints. Prepending a nearly
                # coincident vertex would add its own polar crossing.
                seq = [p, *seq[1:-1], q]
            self.points.extend(seq)
            for a, b in zip(seq, seq[1:]):
                self._line(a, b)

    def _line(self, p, q):
        d = q-p
        ll = d @ d
        if ll < 1e-22:
            return
        s0 = -(p @ d) / ll
        normal = np.array((d[1], -d[0])) / sqrt(ll)
        k = p @ normal
        if k < 0:
            k, normal = -k, -normal
        if k < 1e-11:
            k = 0.0
        base = _angle(normal)
        pieces = [p, q] if not 1e-12 < s0 < 1-1e-12 else [p, p+s0*d, q]
        for a, b in zip(pieces, pieces[1:]):
            lo, hi = hypot(*a), hypot(*b)
            self.events.extend((lo, hi))
            if abs(lo-hi) > EPS:
                sign = 1 if normal[0]*(a[1]+b[1])-normal[1]*(a[0]+b[0]) > 0 else -1
                self.branches.append(PolarArc(lo, hi, 0, k, sign, base))

    def sectors(self, r):
        """Occupied angular spans at a non-critical radius."""
        if not self.rmin < r < self.rmax:
            return []
        idx = np.flatnonzero((self._rlo < r) & (r < self._rhi))
        if not len(idx):
            return [Sector()]
        raw = sorted((((u := self.branches[i]).at(r) % tau, u) for i in idx),
                     key=lambda v: v[0])
        # A tangential cut can leave overlapping parameter intervals on
        # consecutive, exactly collinear trims.  Such a seam is one crossing.
        clean = []
        for t, u in raw:
            if clean:
                s, v = clean[-1]
                if (t-s < 1e-11 and u.enter == v.enter and abs(u.m-v.m) < 1e-12
                        and abs(u.k-v.k) < 1e-10 and u.sign == v.sign
                        and abs(_arg(u.base-v.base)) < 1e-11):
                    continue
            clean.append((t,u))
        raw = clean
        spans = []
        for i, (t, a) in enumerate(raw):
            if not a.enter:
                continue
            phi, b = raw[(i+1) % len(raw)]
            if b.enter:
                raise SectionGeometryError("同轴圆与实测截面交点的内外侧不一致")
            shift = round(((phi-t) % tau - (b.at(r)-a.at(r))) / tau)*tau
            spans.append(Sector(a, b, shift))
        if 2*len(spans) != len(raw):
            raise SectionGeometryError("同轴截面出现奇数个交点")
        return spans

    def extreme(self, d):
        """Maximum signed material coordinate along a unit vector in YZ."""
        best = float(np.max(self.points @ d))
        x = _angle(d)
        for o, radius, a, b in self.circles:
            if _arc_angles(a, b, [x]):
                best = max(best, o @ d + radius)
        return best

    @cached_property
    def polygon(self):
        # Used only to identify connectivity. Areas and inertias are from
        # the original face above; polygonal area never replaces them.
        def loop(w):
            coords = []
            for e in w:
                pts = [v.toTuple()[1:] for v in e.sample(float(CHORD))[0]]
                if e.geomType()!="LINE" and len(pts)<=2:
                    pts = [v.toTuple()[1:] for v in e.sample(6)[0]]
                if e.IsClosed() and len(pts) and hypot(*(np.subtract(pts[0], pts[-1]))) > 1e-8:
                    pts.append(pts[0])
                if e.wrapped.Orientation() == TopAbs_REVERSED:
                    pts.reverse()
                if coords and pts:
                    if hypot(*np.subtract(coords[-1], pts[0])) > 1e-6:
                        pts.reverse()
                    if hypot(*np.subtract(coords[-1], pts[0])) > 1e-6:
                        raise SectionGeometryError("截面轮廓未闭合")
                    pts = pts[1:]
                coords.extend(pts)
            if len(coords) < 3:
                raise SectionGeometryError("截面多边形退化")
            coords[-1] = coords[0]
            return coords
        p = Polygon(loop(self.face.outerWire()), [loop(w) for w in self.face.innerWires()])
        if not p.is_valid:
            raise SectionGeometryError("截面材料轮廓拓扑无效")
        return p


@dataclass
class Layer:
    a: float
    b: float
    pieces: list
    nominal: list
    r_upper: float
    varying: bool = False

    def cylinder_span(self, r):
        """Length interval actually cut by a cylinder through a linear taper."""
        coeffs = getattr(self, "turn_coeffs", None)
        if coeffs is None:
            return self.a, self.b
        base, slope = coeffs
        lo, hi = self.a, self.b
        for sign, c, m in zip((1, -1), base, slope):
            # Inner radius <= r <= outer radius.
            if abs(m) < 1e-12:
                if sign*(c-r) > EPS:
                    return lo, lo
                continue
            x = self.a + (r-c)/m
            if sign*m > 0:
                hi = min(hi,x)
            else:
                lo = max(lo,x)
        return lo,max(lo,hi)


def _axial_direction(d):
    return hypot(d.Y(), d.Z()) < 1e-10


def turn_radii(model,layer):
    """Measured left radii and their slopes for a coaxial shaft or tube."""
    if not layer.varying or len(layer.nominal)!=1 or layer.nominal[0].branches:
        return None
    if not hasattr(layer,"turn_coeffs"):
        layer.turn_coeffs = None
        for f,bb in model._vary:
            if min(layer.b,bb[1,0])-max(layer.a,bb[0,0])<=2e-7:
                continue
            if f.geomType()!="CONE":
                return None
            cone = BRepAdaptor_Surface(f.wrapped).Cone()
            if (not _axial_direction(cone.Axis().Direction())
                    or hypot(*cone.Location().Coord()[1:])>1e-9):
                return None
        radii = []
        for q in (.25,.75):
            pieces = model.plane(layer.a+(layer.b-layer.a)*q)
            if len(pieces)!=1 or pieces[0].branches:
                return None
            radii.append(np.array([pieces[0].rmin,pieces[0].rmax]))
        delta = 2*(radii[1]-radii[0])/(layer.b-layer.a)
        layer.turn_coeffs = radii[0]-.25*delta*(layer.b-layer.a),delta
    return layer.turn_coeffs


def turned_extreme(model,layer,a,b,t0,t1):
    """Analytic tapered pin control used by the separate bending test."""
    coeffs = turn_radii(model,layer)
    if coeffs is None:
        return None
    base,slope = coeffs
    P = np.polynomial.Polynomial
    ri,ro = (P([c+(a-layer.a)*m,m*(b-a)]) for c,m in zip(base,slope))
    torque = P([t0,t1-t0])
    j = pi/2*(ro**4-ri**4)
    if min(j(0.),j(1.)) <= 1e-12:
        return None
    numerator = torque*ro
    stationary = numerator.deriv()*j - j.deriv()*numerator
    qs = [0.,1.] + [r.real for r in stationary.roots() if abs(r.imag)<1e-8 and 0.<r.real<1.]
    q = max(qs,key=lambda q:abs(numerator(q)/j(q)))
    stats = (float(j(q)),float(ro(q)),float(pi*(ro(q)**2-ri(q)**2)))
    return float(abs(numerator(q)/j(q))),float(a+(b-a)*q),float(torque(q)),stats


def _variable(face, bb):
    kind = face.geomType()
    surf = BRepAdaptor_Surface(face.wrapped)
    if bb[1, 0] - bb[0, 0] < EPS:
        return False
    if kind == "PLANE":
        return abs(surf.Plane().Axis().Direction().X()) > 1e-10
    if kind == "CYLINDER":
        return not _axial_direction(surf.Cylinder().Axis().Direction())
    if kind == "EXTRUSION":
        return not _axial_direction(surf.Direction())
    if kind in ("BSPLINE", "BEZIER"):
        # STEP often expresses tooth extrusions as tensor-product splines.
        # Constant transverse control points and proportional weights prove
        # an invariant generating curve; checking the end curves is weaker.
        s = surf.BSpline() if kind == "BSPLINE" else surf.Bezier()
        if s.NbUPoles() * s.NbVPoles() <= 50000:
            pts = np.array([[(*s.Pole(i+1, j+1).Coord(), s.Weight(i+1, j+1))
                             for j in range(s.NbVPoles())] for i in range(s.NbUPoles())])
            for arr in [pts, pts.transpose(1, 0, 2)]:
                if (np.max(abs(arr[:, :, 1:3] - arr[:1, :, 1:3])) < 1e-10
                        and np.max(abs(arr[:, :, 3] / arr[:, :1, 3]
                                       - arr[:1, :, 3] / arr[0, 0, 3])) < 1e-10):
                    return False
    return True


class SectionModel:
    """Fixed feature layers shared by bending, plane and cylindrical cuts.

    Keep the actual connected net faces at the layer midpoint. A swept
    bounding box of a lateral drill can erase a whole load path and is
    never used as a substitute for material.
    """
    def __init__(self, shape, axis=(0, 0, 0), limits=None):
        self.axis = np.asarray(axis, float)
        self.shape = shape.translate((0, -self.axis[1], -self.axis[2]))
        box = bounds(self.shape)
        self.r_upper = float(_proj_radial_bounds(box)[1])
        a, b = box[:, 0] if limits is None else limits
        self.x0, self.x1 = a, b
        self._planes = {}
        self._cylinders = {}
        self._vary = []
        self.centers = set()
        self._faces = []
        levels = [a,b]
        for f in self.shape.Faces():
            bb = bounds(f)
            lo, hi = bb[:, 0]
            if hi < a - EPS or lo > b + EPS:
                continue
            self._faces.append((f, bb))
            levels.extend([lo, hi])
            if _variable(f, bb):
                self._vary.append((f, bb))
                center = (lo+hi)/2
                levels.append(center)
                self.centers.add(center)
                if f.geomType() == "TORUS":
                    # The root of a rounded, possibly trimmed, turned groove.
                    torus = BRepAdaptor_Surface(f.wrapped).Torus()
                    x = torus.Location().X()
                    if _axial_direction(torus.Axis().Direction()) and lo < x < hi:
                        levels.append(x)
                        self.centers.add(x)
                for e in f.Edges():
                    levels.extend(bounds(e)[:, 0])
        # Vertices capture trimmed changes even if two adjacent pieces
        # have identical axial extents.
        # OCCT's optimal boxes may contain a confusion padding for trimmed
        # B-spline edges. Prefer the exact vertex over that padded value.
        exact = distinct(v.Center().x for v in self.shape.Vertices())
        if limits is not None:
            exact = distinct([*exact, a, b])
        values = exact.copy()
        for x in levels:
            k = np.searchsorted(exact, x)
            if not any(abs(y-x) < 3e-7 for y in exact[max(0,k-1):k+1]):
                values.append(x)
        self.levels = distinct((x for x in values if a-EPS < x < b+EPS), 3e-7)
        if limits is None and len(self.levels) == 2:
            self._prism_plane(*self.levels)
        self.layers = []
        for lo, hi in zip(self.levels, self.levels[1:]):
            if hi-lo > EPS:
                self.layers.append(self.layer(lo, hi))

    def _prism_plane(self, a, b):
        """A straight extrusion has the same entire trimmed face at every X.

        Require a single planar cap at each end, no shoulders and no varying
        lateral surface. A split cap, taper or transverse hole keeps the
        normal OCCT intersection path. Use a location, not a copied solid.
        """
        caps = []
        for face, bb in self._faces:
            if bb[1,0] - bb[0,0] > 3e-7:
                continue
            if face.geomType() != "PLANE":
                return
            plane = BRepAdaptor_Surface(face.wrapped).Plane()
            if not _axial_direction(plane.Axis().Direction()):
                return
            caps.append((plane.Location().X(), face))
        if len(caps) != 2:
            return
        (lo, left), (hi, right) = sorted(caps, key=lambda cap: cap[0])
        if (abs(a-lo) > EPS or abs(b-hi) > EPS or left.normalAt().x >= 0
                or right.normalAt().x <= 0 or any(f not in (left, right) for f, _ in self._vary)):
            return
        x = (a+b)/2
        try:
            self._planes[x] = [Profile(right.moved(cq.Location((x-hi,0,0))))]
        except (ValueError, RuntimeError):
            # A problematic trim must still be measured independently.
            return

    def _plane(self, x):
        side = 2*self.r_upper + 10
        face = cq.Face.makePlane(side, side, (x, 0, 0), EX)
        return _boolean(self.shape, face)

    def plane(self, x):
        if x not in self._planes:
            faces = self._plane(x).Faces()
            if not faces and self.x0+1e-7<x<self.x1-1e-7:
                # The projection of a connected solid onto X is an interval.
                # Near tangencies a face/solid Boolean can nevertheless
                # return no faces. Try the independent intersection curves.
                plane = gp_Pln(gp_Pnt(float(x),0,0),gp_Dir(1,0,0))
                op = BRepAlgoAPI_Section(self.shape.wrapped,plane,False)
                op.Approximation(True)
                op.Build()
                if op.IsDone():
                    edges = cq.Shape.cast(op.Shape()).Edges()
                    rings = cq.Wire.combine(edges) if edges else []
                    if rings and all(w.IsClosed() for w in rings):
                        faces = [cq.Face.makeFromWires(outer,holes)
                                 for outer,*holes in cq.sortWiresByBuildOrder(rings)]
                if not faces:
                    raise SectionGeometryError("实体内部平面交面未解")
            self._planes[x] = [Profile(f) for f in faces if f.Area() > 1e-10]
        return self._planes[x]

    def cylinder(self, r):
        if r <= 0:
            return 0.0
        if r not in self._cylinders:
            def sector(angle,start):
                cyl = cq.Solid.makeCylinder(r,self.x1-self.x0+2,(self.x0-1,0,0),EX,angle)
                side = next(f for f in cyl.Faces() if f.geomType()=="CYLINDER")
                if start:
                    side = side.rotate((0.,0.,0.),EX,start)
                section = _boolean(self.shape,side)
                return sum(props(f)[0] for f in section.Faces())
            area = sector(360.,0.)
            if not area:
                # A periodic seam can coincide with a drilled intersection.
                # Recut at two independent seams before accepting an empty
                # result. A missing Boolean must never imply material loss.
                for shift in (27.,73.):
                    area = sector(180.,shift)+sector(180.,shift+180.)
                    if area>0.:
                        break
            self._cylinders[r] = area
        return self._cylinders[r]

    def layer(self, a, b):
        nominal = self.plane((a+b)/2)
        rmax = max((p.rmax for p in nominal), default=0.)
        varying = any(min(bb[1,0], b) - max(bb[0,0], a) > 2e-7
                      for _, bb in self._vary)
        return Layer(a, b, nominal, nominal, rmax, varying)
