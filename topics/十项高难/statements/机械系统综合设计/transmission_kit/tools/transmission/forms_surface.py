"""Measure primitive supports at the specified trimmed-face feature stations."""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from itertools import combinations, product
import math

import numpy as np
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Curve2d, BRepAdaptor_Surface
from OCP.BRepGProp import BRepGProp, BRepGProp_Face
from OCP.BRepTopAdaptor import BRepTopAdaptor_FClass2d
from OCP.GProp import GProp_GProps
from OCP.TopAbs import TopAbs_OUT
from OCP.gp import gp_Pnt, gp_Pnt2d, gp_Vec

from common.geometry import _fit, canonical


EPS = 1.e-9
from common.resolution import FIT as DEVIATION
TILT = math.radians(.01)
ANALYTIC = {"PLANE", "CYLINDER", "CONE", "SPHERE", "TORUS"}


@dataclass
class Support:
    kind: str
    origin: np.ndarray
    axis: np.ndarray           # Outward plane normal, cone apex -> base, unsigned otherwise
    radius: float = 0.         # Torus major radius, cone half-angle (rad)
    minor: float = 0.
    sign: int = 1              # +1 outside a round solid, -1 bore
    error: float = 0.          # Sample maxima, millimetres and radians
    tilt: float = 0.
    equivalent: bool = False

    def distance_and_normal(self, points):
        d = np.asarray(points) - self.origin
        z = d @ self.axis
        if self.kind == "PLANE":
            return z, np.broadcast_to(self.axis, d.shape)
        if self.kind == "SPHERE":
            q = np.linalg.norm(d, axis=-1)
            return q - self.radius, self.sign * d / np.maximum(q, 1.e-30)[..., None]
        radial = d - z[..., None] * self.axis
        rho = np.linalg.norm(radial, axis=-1)
        e = radial / np.maximum(rho, 1.e-30)[..., None]
        if self.kind == "CONE":
            c, s = math.cos(self.radius), math.sin(self.radius)
            return rho*c - z*s, self.sign * (c*e - s*self.axis)
        if self.kind == "TORUS":
            h = d - self.radius*e
            norm = np.linalg.norm(h, axis=-1)
            return norm - self.minor, self.sign*h / np.maximum(norm, 1.e-30)[..., None]
        return rho - self.radius, self.sign*e


def _reference(face):
    u, U, v, V = face.uvBounds()
    n, p = face.normalAt(.41*u + .59*U, .43*v + .57*V)
    return np.array(p.toTuple()), np.array(n.toTuple())


def _native(face, kind):
    a = BRepAdaptor_Surface(face.wrapped)
    obj = getattr(a, kind.title())()
    o = np.array(obj.Location().Coord())
    p, n = _reference(face)
    if kind == "PLANE":
        return Support(kind, o, n)
    axis = np.array(obj.Position().Direction().Coord())
    if kind == "CONE":
        o = np.array(obj.Apex().Coord())
        if (p-o) @ axis < 0:
            axis = -axis
        result = Support(kind, o, axis, abs(obj.SemiAngle()))
    elif kind == "TORUS":
        result = Support(kind, o, canonical(axis), obj.MajorRadius(), obj.MinorRadius())
    else:
        result = Support(kind, o, canonical(axis), obj.Radius())
    if result.distance_and_normal(p)[1] @ n < 0:
        result.sign = -1
    return result


def _same(a, b):
    if a is None or b is None or a.kind != b.kind or a.sign != b.sign:
        return False
    delta = b.origin - a.origin
    if a.kind == "PLANE":
        return np.linalg.norm(a.axis-b.axis) <= 1.e-11 and abs(delta @ a.axis) <= EPS
    if abs(a.radius-b.radius) > EPS or abs(a.minor-b.minor) > EPS:
        return False
    if a.kind == "SPHERE":
        return np.linalg.norm(delta) <= EPS
    if np.linalg.norm(np.cross(a.axis, b.axis)) > 1.e-11:
        return False
    if a.kind == "CYLINDER":
        return np.linalg.norm(np.cross(a.axis, delta)) <= EPS
    if a.kind == "CONE" and a.axis @ b.axis < 0:
        return False
    return np.linalg.norm(delta) <= EPS


def _span_points(lo, hi, knots, period):
    """Three interior stations per knot span, including partial periodic spans."""
    cuts = {lo, hi}
    for k in knots:
        if period:
            k += math.ceil((lo-k)/period)*period
        if lo < k < hi:
            cuts.add(k)
    ends = sorted(cuts)
    return [a+(b-a)*f for a,b in zip(ends,ends[1:]) for f in (.25,.5,.75)]


def _samples(face):
    u, U, v, V = face.uvBounds()
    grid = set(product(np.linspace(u,U,17)[1:-1], np.linspace(v,V,15)[1:-1]))
    if face.geomType() == "BSPLINE":
        s = BRepAdaptor_Surface(face.wrapped).BSpline()
        us = _span_points(u,U,s.UKnots(),s.UPeriod() if s.IsUPeriodic() else None)
        vs = _span_points(v,V,s.VKnots(),s.VPeriod() if s.IsVPeriodic() else None)
        grid.update(product(us,vs))
    trim = BRepTopAdaptor_FClass2d(face.wrapped,1.e-10)
    valid = {uv for uv in grid if trim.Perform(gp_Pnt2d(*uv)) != TopAbs_OUT}
    for e in face.Edges():
        if BRep_Tool.Degenerated_s(e.wrapped):
            continue
        c = BRepAdaptor_Curve2d(e.wrapped,face.wrapped)
        a,b = c.FirstParameter(), c.LastParameter()
        valid.update(c.Value(a+f*(b-a)).Coord() for f in (.25,.5,.75))

    sample = BRepGProp_Face(face.wrapped).Normal
    p,n = gp_Pnt(),gp_Vec()
    normals,points = [],[]
    for uv in sorted(valid):
        sample(*uv,p,n)
        if n.SquareMagnitude() > 0:
            points.append(p.Coord())
            normals.append(n.Normalized().Coord())
    return np.asarray(normals), np.asarray(points)


def _candidates(face, n, p):
    """Propose one primitive support for the whole set of stations."""
    center = p.mean(axis=0)
    q = p-center
    _, _, vt = np.linalg.svd(q, full_matrices=False)
    axis = vt[-1].copy()
    if axis @ n.mean(axis=0) < 0:
        axis *= -1
    yield Support("PLANE", center, axis)
    # The additional 15 x 13 normal/radial tests are mandatory even for exact
    # non-native cylinders. Reuse the public feature recognizer.
    try:
        cyl = _fit(face, DEVIATION)
    except Exception:
        # At a cone apex the cylindrical trial has no well-defined normal.
        cyl = None
    if cyl is not None:
        c, a, r, hole, _ = cyl
        yield Support("CYLINDER", c, a, r, sign=-1 if hole else 1)

    # Sphere and cone. Normals of a right cone have constant axial component.
    x = np.linalg.lstsq(np.column_stack([2*q, np.ones(len(q))]),
                        (q*q).sum(axis=1), rcond=None)[0]
    yield Support("SPHERE", center+x[:3], np.array([1., 0., 0.]),
                  math.sqrt(max(0., x[3] + x[:3] @ x[:3])))
    _, _, vt = np.linalg.svd(n-n.mean(axis=0), full_matrices=False)
    d = vt[-1]
    angle = math.asin(min(1., abs(float(n.mean(axis=0) @ d))))
    if 1.e-8 < angle < math.pi/2 - 1.e-8:
        apex = np.linalg.lstsq(n, (q*n).sum(axis=1), rcond=None)[0]
        tip = center+apex
        for vertex in face.Vertices():
            xyz = np.asarray(vertex.toTuple())
            if np.linalg.norm(xyz-tip) <= 1.e-11:
                # A fitted apex even one ULP off the actual singularity
                # would have a different limiting normal from each side.
                tip = xyz
                break
        yield Support("CONE", tip, d if apex @ d < 0 else -d, angle)

    # Every normal of a torus intersects its axis. Recover the axis in line
    # coordinates (d, o x d), then solve for the meridian's circle.
    _, _, vt = np.linalg.svd(np.column_stack((np.cross(q, n), n)), full_matrices=False)
    w = vt[-1]
    length = np.linalg.norm(w[:3])
    if length < 1.e-13:
        return
    d = w[:3] / length
    o = np.cross(d, w[3:]/length)
    z = (q-o) @ d
    rho = np.linalg.norm(q-o-z[:, None]*d, axis=1)
    rr = np.linalg.lstsq(np.column_stack((2*rho, 2*z, np.ones(len(q)))),
                         rho*rho+z*z, rcond=None)[0]
    if rr[0] > 0 and rr[2] + rr[:2] @ rr[:2] > 0:
        yield Support("TORUS", center+o+rr[1]*d, canonical(d), rr[0],
                      math.sqrt(rr[2] + rr[:2] @ rr[:2]))


def support(face):
    kind = face.geomType()
    if kind in ANALYTIC:
        return _native(face, kind)
    normals, points = _samples(face)
    if len(points) < 3:
        return None
    for m in _candidates(face, normals, points):
        delta, normal = m.distance_and_normal(points)
        align = np.sum(normal*normals,axis=1)
        m.error = float(np.max(abs(delta)))
        signed = align if align.mean() >= 0 else -align
        if not (m.error <= DEVIATION+EPS and np.min(signed) >= math.cos(TILT+math.radians(EPS))-1.e-14):
            continue
        if align.mean() < 0:
            if m.kind == "PLANE":
                m.axis *= -1
            else:
                m.sign = -1
        m.tilt = float(np.max(np.arctan2(np.linalg.norm(np.cross(normal,normals),axis=1), signed)))
        m.equivalent = True
        return m
    return None


def boundary(faces, special):
    """Connected components of *equal material-side supports* sharing an edge."""
    models, errors, areas = {}, {}, {}
    edges = defaultdict(list)
    for i, face in enumerate(faces):
        if i in special:
            continue
        try:
            models[i] = support(face)
        except Exception as exc:
            models[i] = None
            errors[i] = f"{type(exc).__name__}: {exc}"[:120]
        props = GProp_GProps()
        BRepGProp.SurfaceProperties_s(face.wrapped, props, 1.e-10)
        areas[i] = props.Mass()
        if not math.isfinite(areas[i]):
            raise ValueError("nonfinite face area")
        for e in face.Edges():
            edges[e].append(i)
    parent = {i:i for i in areas}

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    angles = []
    for e, neighbors in edges.items():
        if len(neighbors) < 2 or e.Length() <= 0:
            continue
        for i, j in combinations(neighbors, 2):
            a, b = models[i], models[j]
            if a is None or b is None:
                continue
            if _same(a, b):
                parent[find(j)] = find(i)
            elif a.kind == b.kind == "PLANE":
                sine = np.linalg.norm(np.cross(a.axis, b.axis))
                if sine > 1.e-11:
                    angles.append((math.degrees(math.atan2(sine, abs(a.axis @ b.axis))), i, j))

    regions = defaultdict(list)
    for i in areas:
        regions[find(i)].append(i)
    ordered = sorted((math.fsum(areas[i] for i in ids), ids) for ids in regions.values())
    missing = [i for i, m in models.items() if m is None]
    fitted = [(i, m) for i, m in models.items() if m is not None and m.equivalent]
    surface = dict(ok=not missing, value=len(missing), max_value=0, faces=len(faces),
                   recognized=dict(Counter(m.kind for m in models.values() if m)),
                   special_faces=len(special), equivalent_faces=len(fitted),
                   max_sampled_deviation_mm=max((m.error for _,m in fitted), default=0.),
                   max_sampled_normal_deg=math.degrees(max((m.tilt for _,m in fitted), default=0.)))
    if missing:
        surface.update(reason="规定特征点未匹配同一允许的支承曲面",
                       indices=missing[:16], types=dict(Counter(faces[i].geomType() for i in missing)),
                       errors=dict(list(errors.items())[:4]))
        if errors:
            surface.update(unresolved=True, checker_error="support", reason="支承面测量异常")
    area = dict(ok=True, value=ordered[0][0] if ordered else None, min_value=.01,
                regions=len(ordered), merged_faces=len(areas)-len(ordered),
                indices=ordered[0][1] if ordered else [], units="mm²")
    angle = dict(ok=True, value=min(angles)[0] if angles else None, min_value=.5,
                 indices=list(min(angles)[1:]) if angles else [], pairs=len(angles), units="deg")
    if angles and angle["value"] < .5-EPS:
        angle.update(ok=False, reason="相邻非共面平面无向夹角不足")
    elif missing:
        angle.update(ok=False, dependency="surface", reason="未识别的面可能影响相邻平面夹角")
    if ordered and area["value"] < .01-EPS:
        unknown = set(missing)
        affected = set(unknown)
        for neighbors in edges.values():
            if any(i in unknown for i in neighbors):
                affected.update(neighbors)
        confirmed = [(value,ids) for value,ids in ordered if value < .01-EPS
                     and not set(ids) & affected]
        if not confirmed:
            area.update(ok=False, dependency="surface", reason="未识别的面可能影响同支承面合并")
        else:
            area.update(ok=False, value=confirmed[0][0],indices=confirmed[0][1],
                        reason="同支承面合并后仍有过小的连通面区")
    elif missing:
        # An extra merge can only increase the area of an existing region.
        area["measurement"] = "lower"
    return models, dict(surface=surface, area=area, angle=angle)
