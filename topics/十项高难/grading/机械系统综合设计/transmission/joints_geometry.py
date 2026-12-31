"""Finite-face measurements shared by transmission joint and support checks.

Distances, areas, directions and all set operations are evaluated on the installed
material. A hint selects a face, never an infinite plane or a nominal fit.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
import math

import cadquery as cq
import numpy as np
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps

from common.geometry import Surface, basis, bounds, nearest
from common.joints import axial_range, coaxial, constraint_bounds, parallel
from common.model import direction, finite

X = np.array([1.0, 0.0, 0.0])
EPS = 1.0e-9
AREA = 1.0e-7
from common.resolution import FIT
HINT = 0.002
DIM = 0.02
ANGLE = math.sin(math.radians(0.01))


class VerificationError(ValueError):
    def __init__(self, message, **measurements):
        super().__init__(message)
        self.measurements = measurements


def check(condition, message, **evidence):
    if not condition:
        raise VerificationError(message, **evidence)


def interval(value, low, high, label):
    check(
        low - EPS <= value <= high + EPS,
        f"{label} outside [{low:g}, {high:g}]",
        measured=label,
        value=float(value),
        min_value=float(low),
        max_value=float(high),
    )


def as_point(value):
    return finite(value, (3,))


def axis_error(a, b):
    return float(np.linalg.norm(np.cross(a, b)))


def aligned(a, b):
    return axis_error(a, b) <= ANGLE + 2e-11


def angle_error(a, b):
    return math.degrees(math.asin(min(1.0, axis_error(a, b))))


def at_x(p, d, x):
    return p + ((x - p[0]) / d[0]) * d


def separated(p, q, d):
    return float(np.linalg.norm(np.cross(p - q, d)))


def line_margin(f, p, d, low, high):
    return max(separated(p + x * d, f.p, f.axis) for x in (low, high))


def vertex(point):
    return cq.Vertex.makeVertex(*map(float, point))


def distance(shape, point):
    return nearest(shape, vertex(point))[0]


def _integral(shape):
    # Fixed-order integration changes both area and center of the same annulus
    # when its trims are reparameterized as exact rational arcs.
    gp = GProp_GProps()
    BRepGProp.SurfaceProperties_s(shape.wrapped, gp, 1e-11, False)
    return gp


def measured_area(shape):
    return _integral(shape).Mass()


def props(shape):
    """Surface area, centroid and centroidal inertia, including compound patches."""
    gp = _integral(shape)
    m = gp.MatrixOfInertia()
    return (
        gp.Mass(),
        np.array(gp.CentreOfMass().Coord()),
        np.array([[m.Value(i, j) for j in (1, 2, 3)] for i in (1, 2, 3)]),
    )


def maximum_radius(shape, center, axis):
    """Farthest perpendicular material distance, retaining all curved boundaries."""
    # Projecting to the section makes this an edge-extremum problem. Exact for
    # circles and lines, bounded scalar optimisation for trimmed conics/splines.
    from scipy.optimize import minimize_scalar

    maximum = 0.0
    for edge in shape.Edges():

        def radius(t):
            return separated(np.array(edge.positionAt(float(t)).toTuple()), center, axis)

        maximum = max(maximum, radius(0.0), radius(1.0))
        if edge.geomType() == "LINE":
            continue
        if edge.geomType() == "CIRCLE" and aligned(np.array(edge.normal().toTuple()), axis):
            c = np.array(edge.arcCenter().toTuple())
            v = c - center - ((c - center) @ axis) * axis
            dist = float(np.linalg.norm(v))
            if dist <= 1e-11:
                maximum = max(maximum, edge.radius())
            elif distance(edge, c + edge.radius() * v / dist) < 1e-7:
                maximum = max(maximum, dist + edge.radius())
            continue
        # Bracket every observed local maximum on a deflection-controlled edge.
        pts, _ = edge.sample(0.0002)
        count = max(8, len(pts))
        values = [radius(t / count) for t in range(count + 1)]
        if max(values) - min(values) < EPS:
            maximum = max(maximum, max(values))
            continue
        for i in range(1, count):
            if values[i] >= max(values[i - 1], values[i + 1]):
                opt = minimize_scalar(
                    lambda t: -radius(t),
                    bounds=((i - 1) / count, (i + 1) / count),
                    method="bounded",
                    options={"xatol": 1e-12},
                )
                maximum = max(maximum, -opt.fun)
    return maximum


def annulus(center, axis, ri, ro):
    check(0 <= ri < ro, "empty ring")
    outer = cq.Wire.makeCircle(float(ro), tuple(center), tuple(axis))
    inner = [cq.Wire.makeCircle(float(ri), tuple(center), tuple(axis))] if ri else []
    return cq.Face.makeFromWires(outer, inner)


def _bernstein_product(a, b):
    """Exact polynomial product in Bernstein form (apart from floating point)."""
    n, m = len(a) - 1, len(b) - 1
    left = np.array([math.comb(n, i) for i in range(n + 1)], float)
    right = np.array([math.comb(m, i) for i in range(m + 1)], float)
    out = np.array([math.comb(n + m, i) for i in range(n + m + 1)], float)
    return np.convolve(a * left, b * right) / out


def _circle_piece(ctrl, radius):
    x, y, z, w = ctrl.T
    check(np.min(w) > 0 and len(w) > 1, "invalid rational arc weights")
    # Convex hull bounds apply on the complete Bezier interval. This tests the
    # original rational boundary, not the polygon used to propose its radius.
    sq = _bernstein_product
    error = max(abs(sq(x, x) + sq(y, y) - radius * radius * sq(w, w)))
    radial = error / max((2 * radius - FIT) * min(w) ** 2, 1e-30)
    axial = max(abs(z / w))
    check(math.hypot(radial, axial) <= FIT + EPS, "noncircular rational thrust edge")
    angular = sq(x, np.diff(y)) - sq(y, np.diff(x))
    check(min(angular) > 0 or max(angular) < 0, "non-monotone rational thrust edge")
    # Positive weights and a common open half-plane exclude an unnoticed turn.
    direction0 = ctrl[0, :2] / w[0]
    direction1 = ctrl[-1, :2] / w[-1]
    check(np.min(ctrl[:, :2] @ (direction0 + direction1)) > 0, "unresolved long rational arc")
    return abs(
        math.atan2(
            direction0[0] * direction1[1] - direction0[1] * direction1[0],
            float(direction0 @ direction1),
        )
    )


def equivalent_circle(wire):
    """Recover a STEP circle exported as trimmed, piecewise rational curves."""
    from OCP.BRepAdaptor import BRepAdaptor_Curve
    from OCP.GeomConvert import GeomConvert_BSplineCurveToBezierCurve

    edges = wire.Edges()
    check(
        wire.IsClosed()
        and edges
        and all(e.geomType() in ("CIRCLE", "BSPLINE", "BEZIER") for e in edges),
        "thrust band is not circular",
    )
    samples = np.array([e.positionAt(t).toTuple() for e in edges for t in np.arange(12) / 12.0])
    base = samples.mean(axis=0)
    _, _, matrix = np.linalg.svd(samples - base, full_matrices=False)
    check(aligned(matrix[2], X), "thrust band does not lie in an axial plane")
    xy = (samples - base) @ matrix[:2].T
    u, v, c = np.linalg.lstsq(np.c_[2 * xy, np.ones(len(xy))], np.sum(xy * xy, axis=1), rcond=None)[0]
    center = base + u * matrix[0] + v * matrix[1]
    radius = math.sqrt(max(0.0, c + u * u + v * v))
    check(radius > FIT, "degenerate rational thrust edge")
    total = 0.0
    for e in edges:
        if e.geomType() == "CIRCLE":
            check(
                abs(e.radius() - radius) <= FIT + EPS
                and np.linalg.norm(center - np.array(e.arcCenter().toTuple())) <= FIT + EPS,
                "nonconcentric arcs in thrust boundary",
            )
            total += e.Length() / e.radius()
            continue
        adaptor = BRepAdaptor_Curve(e.wrapped)
        if e.geomType() == "BSPLINE":
            intervals = GeomConvert_BSplineCurveToBezierCurve(
                adaptor.BSpline(), adaptor.FirstParameter(), adaptor.LastParameter(), 1e-12
            )
            pieces = [intervals.Arc(k + 1) for k in range(intervals.NbArcs())]
        else:
            curve = adaptor.Bezier().Copy()
            curve.Segment(adaptor.FirstParameter(), adaptor.LastParameter())
            pieces = [curve]
        for piece in pieces:
            weights = np.array([piece.Weight(k + 1) for k in range(piece.NbPoles())])
            poles = np.array([piece.Pole(k + 1).Coord() for k in range(piece.NbPoles())])
            ctrl = np.c_[(poles - center) @ matrix.T, np.ones(len(poles))] * weights[:, None]
            total += _circle_piece(ctrl, radius)
    check(abs(total - math.tau) * radius <= FIT + EPS, "incomplete rational thrust circle")
    return center, radius


def compound(faces):
    faces = list(faces)
    check(faces, "empty finite face set")
    return faces[0] if len(faces) == 1 else cq.Compound.makeCompound(faces)


def merge_spans(spans, tol=EPS):
    result = []
    for low, high in sorted(spans):
        low, high = float(low), float(high)
        if high <= low + EPS:
            continue
        if result and low <= result[-1][1] + tol:
            result[-1][1] = max(result[-1][1], high)
        else:
            result.append([low, high])
    return result


def span_length(spans):
    return sum(hi - lo for lo, hi in merge_spans(spans))


def span_at(spans, fraction):
    spans = merge_spans(spans)
    remaining = span_length(spans) * fraction
    for lo, hi in spans:
        if remaining <= hi - lo:
            return lo + remaining
        remaining -= hi - lo
    return spans[-1][1]


def overlap(a, b):
    return max(a[0], b[0]), min(a[1], b[1])


def feature(ctx, name, kind):
    """Use standard recognition plus certified, geometrically planar spline faces."""
    source = ctx.reg.features(name)
    if not hasattr(ctx, "_mate_surfaces"):
        ctx._mate_surfaces = {}
    old = ctx._mate_surfaces.get(name)
    if old is not None and old[0] is source:
        return old[1].get(kind, [])
    found = {s.index for s in source}
    # Preserve the common registry's cylinder candidates. Other modules use
    # continuous_group with those exact surfaces, including NURBS cylinders.
    # Classification of the whole trimmed domain belongs to the forms audit.
    surfaces = list(source)
    for i, face in enumerate(ctx.world[name].Faces()):
        if i in found or face.geomType() not in ("BSPLINE", "BEZIER", "EXTRUSION", "REVOLUTION"):
            continue
        # Filter nonplanar gear flanks inexpensively. Sampling proposes only:
        # forms_surface.support must certify the complete trimmed domain.
        u, U, v, V = face.uvBounds()
        try:
            normals = [
                np.array(face.normalAt(u + a * (U - u), v + b * (V - v))[0].toTuple())
                for a, b in ((0.15, 0.15), (0.85, 0.15), (0.15, 0.85), (0.85, 0.85), (0.5, 0.5))
            ]
            if any(axis_error(n, normals[0]) > 2 * ANGLE + EPS for n in normals[1:]):
                continue
            from .forms_surface import support

            m = support(face)
            if m is not None and m.kind == "PLANE":
                surfaces.append(Surface(i, face, "plane", m.origin, m.axis, residual=m.error))
        except (ValueError, RuntimeError, ArithmeticError, NotImplementedError):
            # The owning shape verifier reports unsupported surfaces. They supply
            # no candidate here, and a hint naming only such a face must fail.
            continue
    by_kind = {}
    for s in sorted(surfaces, key=lambda s: s.index):
        by_kind.setdefault(s.kind, []).append(s)
    ctx._mate_surfaces[name] = (source, by_kind)
    return by_kind.get(kind, [])


def local_candidates(ctx, name, kind, hint):
    """Material side, analytic support and *finite* face proximity must all match."""
    p = as_point(hint)
    q = vertex(p)
    for f in feature(ctx, name, kind):
        delta = p - f.p
        if kind == "plane":
            if abs(delta @ f.axis) > HINT + FIT + EPS:
                continue
        else:
            along = delta @ f.axis
            if not f.low - HINT - EPS <= along <= f.high + HINT + EPS:
                continue
            if abs(np.linalg.norm(np.cross(delta, f.axis)) - f.radius) > HINT + FIT + EPS:
                continue
        error = nearest(f.face, q)[0]
        if error <= HINT + EPS:
            yield error, f


def unique(candidates, what):
    check(candidates, f"no matching {what}")
    candidates.sort(key=lambda item: item[0])
    check(
        len(candidates) == 1 or candidates[1][0] - candidates[0][0] > EPS,
        "ambiguous " + what,
        closest_mm=candidates[0][0],
    )
    return candidates[0][1]


def level(face, n, axis, origin):
    """Rotate the finite pad about its own centroid and seat it on the datum."""
    n = n if n @ axis >= 0 else -n
    rot = np.cross(n, axis)
    sine = float(np.linalg.norm(rot))
    c = np.array(face.Center().toTuple())
    if sine > 1.e-12:
        face = face.rotate(tuple(c), tuple(c + rot / sine), math.degrees(math.asin(sine)))
    dz = float((origin - c) @ axis)
    return face.translate(tuple(dz * axis)) if abs(dz) > 1.e-12 else face


def plane_range(face, plane_point, normal):
    """Signed distances of a finite face or compound from the datum plane."""
    local = face.transformShape(cq.Plane(tuple(plane_point), normal=tuple(normal)).fG)
    return tuple(bounds(local)[:, 2])


def contact_depths(patch, axis, other):
    """Signed separations along axis to the actual opposing plane over the patch."""
    lo, hi = plane_range(patch, other.p, other.axis)
    a, b = -lo / (axis @ other.axis), -hi / (axis @ other.axis)
    return min(a, b), max(a, b)


def same_plane(f, g):
    """Coincident STEP subdivisions for one Boolean, not the gap between mates."""
    return (
        f.axis @ g.axis > 0
        and axis_error(f.axis, g.axis) < 1.0e-8
        and abs((g.p - f.p) @ f.axis) < 1.0e-7
    )


def joined(ctx, name, seed):
    """Find only connected coplanar subdivisions; touching at one point is insufficient."""
    candidates = [
        f for f in feature(ctx, name, "plane") if f.index != seed.index and same_plane(f, seed)
    ]
    out, queue = [seed], [seed]
    while queue and candidates:
        cur = queue.pop()
        edges = cur.face.Edges()
        remaining = []
        for f in candidates:
            if any(a.isSame(b) for a in edges for b in f.face.Edges()):
                out.append(f)
                queue.append(f)
            else:
                remaining.append(f)
        candidates = remaining
    return sorted(out, key=lambda f: f.index)


def as_faces(shapes):
    return compound([f.face for f in shapes])


def clean_face_union(fs):
    if len(fs) == 1:
        return fs[0].face
    return as_faces(fs).clean()


def boundary(face):
    """Ordered outer wire points. Consumers can recover exact inner wires via face IDs."""
    out = []
    for e in face.outerWire().Edges():
        v = e.startPoint().toTuple()
        w = e.endPoint().toTuple()
        if not out:
            out.extend((v, w))
        elif np.linalg.norm(np.subtract(v, out[-1])) < 1e-6:
            out.append(w)
        elif np.linalg.norm(np.subtract(w, out[-1])) < 1e-6:
            out.append(v)
        else:
            # Some imported faces keep OCC edge orientation rather than wire order.
            from OCP.BRepTools import BRepTools_WireExplorer

            walk = BRepTools_WireExplorer(face.outerWire().wrapped)
            out = []
            while walk.More():
                out.append(cq.Vertex(walk.CurrentVertex()).Center().toTuple())
                walk.Next()
            break
    if len(out) > 1 and np.linalg.norm(np.subtract(out[-1], out[0])) < 1e-7:
        out.pop()
    return [list(p) for p in out]


def rectangle_points(shape):
    """Four nonnegative reaction positions for a genuine solid rectangular patch."""
    faces = shape.clean().Faces()
    check(
        len(faces) == 1 and not faces[0].innerWires(), "guide overlap is not a single filled rectangle"
    )
    face = faces[0]
    check(
        len(face.Edges()) == 4 and all(e.geomType() == "LINE" for e in face.Edges()),
        "non-rectangular guide edges",
    )
    verts = np.array(boundary(face))
    check(len(verts) == 4, "unresolved guide rectangle")
    sides = np.roll(verts, -1, axis=0) - verts
    lengths = np.linalg.norm(sides, axis=1)
    check(min(lengths) > EPS, "collapsed rectangle")
    edges = sides / lengths[:, None]
    check(
        np.max(abs((edges * np.roll(edges, 1, axis=0)).sum(axis=1))) <= ANGLE + EPS
        and abs(lengths[0] * lengths[1] - face.Area()) <= AREA + 1e-10 * face.Area(),
        "guide overlap is not rectangular",
    )
    return [
        (verts[0] + a * sides[0] - b * sides[-1]).tolist() for a in (0.25, 0.75) for b in (0.25, 0.75)
    ]


@dataclass
class Plane:
    a: str
    b: str
    fa: list
    fb: list
    gap: float
    shape: cq.Shape  # overlap projected back to the moving (a) side

    @property
    def n(self):
        return self.fa[0].axis

    def offset_at(self, point):
        other = self.fb[0]
        return float(((other.p - point) @ other.axis) / (self.n @ other.axis))

    @property
    def key(self):
        return self.a, tuple(f.index for f in self.fa), self.b, tuple(g.index for g in self.fb)

    def data(self, guide=False, rectangle=False):
        area, center, _ = props(self.shape)
        d = dict(
            a=self.a,
            b=self.b,
            parts=[self.a, self.b],
            n=self.n.tolist(),
            gap=self.gap,
            area=area,
            center=center.tolist(),
            ia=list(self.key[1]),
            ib=list(self.key[3]),
        )
        if guide:
            for key, group in (("va", self.fa), ("vb", self.fb)):
                faces = clean_face_union(group).Faces()
                d[key] = boundary(max(faces, key=lambda f: f.Area()))
            d["points"] = (
                rectangle_points(self.shape) if rectangle else [p.tolist() for p, _, _ in self.rows()]
            )
        return d

    def rows(self, invert=False):
        for face in self.shape.Faces():
            pts = [np.array(v.Center().toTuple()) for v in face.Vertices()]
            center = props(face)[1]
            if distance(face, center) <= 1.0e-7:
                pts.append(center)
            for point in pts:
                offset = self.offset_at(point)
                if invert:
                    yield point + offset * self.n, -self.n, max(0., offset)
                else:
                    yield point, self.n, max(0., offset)


def common_seat(pads):
    """Both sides of a split seat must be within one depth across all pieces."""
    first = pads[0]
    p, n = first.fa[0].p, first.n
    left, right, gaps = [], [], []
    for pad in pads:
        if n @ pad.n <= 0 or not aligned(n, pad.n):
            return False
        if axis_error(pad.n, n) <= 1.e-12:
            a = b = float((pad.fa[0].p - p) @ n)
        else:
            a, b = plane_range(pad.shape, p, n)
        left.extend((a, b))
        if axis_error(pad.fb[0].axis, pad.n) <= 1.e-12:
            c = d = float((pad.fb[0].p - pad.fa[0].p) @ pad.n)
        else:
            c, d = contact_depths(pad.shape, pad.n, pad.fb[0])
        gaps.extend((c, d))
        # The second side spans its own plane. Do not add unrelated extrema
        # from the first plane when both pads tilt together.
        if axis_error(pad.fb[0].axis, n) <= 1.e-12:
            right.append(float((pad.fb[0].p - p) @ n))
        else:
            on_b = level(pad.shape, pad.n, pad.fb[0].axis, pad.fb[0].p)
            right.extend(plane_range(on_b, p, n))
    return all(max(v) - min(v) <= FIT + EPS for v in (left, right, gaps))


def projected_union(pads):
    """Union on the datum of side A without crediting overlapping material twice."""
    first = pads[0]
    others = [level(pad.shape, pad.n, first.n, first.fa[0].p) for pad in pads[1:]]
    return first.shape.fuse(*others).clean() if others else first.shape


def plane_pair(ctx, a, b, f, g, limit):
    if f.axis @ g.axis >= 0 or not aligned(f.axis, g.axis):
        return None
    tilted = axis_error(f.axis, g.axis) > 1.e-12
    offset = float((g.p - f.p) @ f.axis)
    if not tilted and not -FIT - EPS <= offset <= limit + EPS:
        return None
    fa, fb = joined(ctx, a, f), joined(ctx, b, g)
    a_face, b_face = clean_face_union(fa), clean_face_union(fb)
    if tilted:
        projected = level(b_face, g.axis, f.axis, f.p)
    else:
        projected = b_face.translate(tuple(-offset * f.axis)) if offset else b_face
    common = a_face.intersect(projected)
    if not common.Faces() or measured_area(common) <= AREA:
        return None
    if tilted:
        # A tilted planar overlap alone is a line. Use the actual depth
        # envelope over the finite contact, not the arbitrary STEP origin.
        offset, high = contact_depths(common, f.axis, g)
        if offset < -FIT - EPS or high > limit + EPS or high - offset > FIT + EPS:
            return None
    return Plane(a, b, fa, fb, max(0., offset), common.clean())


def plane_candidates(ctx, a, b, limit, axis=None, n=None, hints=None):
    fs = (
        local_candidates(ctx, a, "plane", hints[0])
        if hints
        else [(0.0, f) for f in feature(ctx, a, "plane")]
    )
    gs = (
        list(local_candidates(ctx, b, "plane", hints[1]))
        if hints
        else [(0.0, g) for g in feature(ctx, b, "plane")]
    )
    seen = set()
    for left, f in fs:
        if axis is not None and not aligned(f.axis, axis):
            continue
        if n is not None and (not aligned(f.axis, n) or n @ f.axis < 0):
            continue
        for right, g in gs:
            if (f.index, g.index) in seen:
                continue
            pair = plane_pair(ctx, a, b, f, g, limit)
            if pair:
                seen.update((ff.index, gg.index) for ff in pair.fa for gg in pair.fb)
                yield left + right, pair


def face_contact(ctx, row, limit=math.inf, axis=None, n=None):
    a, b = row["parts"]
    candidates = list(plane_candidates(ctx, a, b, limit, axis, n, (row["hint"], row["other_hint"])))
    return unique(candidates, "opposed finite planes at both hints")


def cylindrical_faces(ctx, name, p, d, r, bore, tol=FIT, margin=HINT):
    for f in feature(ctx, name, "cylinder"):
        if f.bore != bore or abs(f.radius - r) > tol + EPS or not aligned(f.axis, d):
            continue
        lo, hi = axial_range(f, p, d)
        if line_margin(f, p, d, lo, hi) <= margin + EPS:
            yield f


def circular_end_limits(f):
    """Recover precise end stations when a curved trim padded OCC's bounding box.

    An interior cross-drill can add the modelling tolerance to both bounding
    box limits. A complete circular end edge defines that end independently.
    """
    levels = []
    for edge in f.face.Edges():
        if not edge.IsClosed():
            continue
        if edge.geomType() != "CIRCLE":
            if (
                edge.geomType() in ("BSPLINE", "BEZIER")
                and abs(edge.Length() - math.tau * f.radius) <= FIT
            ):
                try:
                    center, radius = equivalent_circle(cq.Wire.assembleEdges([edge]))
                    if abs(radius - f.radius) <= FIT:
                        levels.append(float((center - f.p) @ f.axis))
                except VerificationError:
                    pass
            continue
        if abs(edge.radius() - f.radius) > FIT + EPS or not aligned(
            np.array(edge.normal().toTuple()), f.axis
        ):
            continue
        levels.append(float((np.asarray(edge.arcCenter().toTuple()) - f.p) @ f.axis))
    if not levels:
        return f
    lo, hi = min(levels), max(levels)
    return replace(
        f, low=lo if abs(lo - f.low) <= FIT else f.low, high=hi if abs(hi - f.high) <= FIT else f.high
    )


def cylindrical_area(faces, p, d, r, low, high):
    """Area remaining on a finite cylindrical band after cuts in its material."""
    total = 0.0
    for f in faces:
        lo, hi = axial_range(f, p, d)
        if hi <= low + EPS or lo >= high - EPS:
            continue
        if lo >= low - EPS and hi <= high + EPS:
            total += measured_area(f.face) * r / f.radius
        else:
            # Intersect identical supporting cylinders, never a mesh or inferred hull.
            origin = f.p + (((p + low * d - f.p) @ d) / (f.axis @ d)) * f.axis
            axis = f.axis if d @ f.axis >= 0 else -f.axis
            cyl = cq.Solid.makeCylinder(
                f.radius, (high - low) / abs(f.axis @ d), tuple(origin), tuple(axis)
            )
            lateral = next(v for v in cyl.Faces() if v.geomType() == "CYLINDER")
            total += measured_area(f.face.intersect(lateral)) * r / f.radius
    return total


def covers_width(spans, low, high):
    """Only exterior ends have a position tolerance. Never span an internal cut."""
    return (len(spans) == 1 and spans[0][0] <= low + FIT + EPS
            and spans[0][1] >= high - FIT - EPS)


def coverage(faces, p, d, r, low, high, *, complete=True):
    check(high > low + EPS and faces, "missing cylindrical band")
    spans = merge_spans([overlap(axial_range(f, p, d), (low, high)) for f in faces])
    check(
        covers_width(spans, low, high),
        "cylindrical seat does not cover full width",
        covered_mm=span_length(spans),
        required_mm=high - low,
        spans=spans,
    )
    if complete:
        lo, hi = spans[0]
        actual = cylindrical_area(faces, p, d, r, lo, hi)
        required = math.tau * r * (hi - lo)
        check(
            actual >= required - max(AREA, 1e-10 * required),
            "interrupted cylindrical surface",
            area=actual,
            required_area=required,
        )
    return spans


def ring_layers(ctx, name, center, normal, ri, ro, limit=FIT):
    """Complete annular seats in one contact depth, preserving distinct layers."""
    center, normal = np.asarray(center), np.asarray(normal)
    candidates = []
    # A radius locates a boundary. A missing sector or hole in the working
    # band is not interchangeable with a small error of the same area.
    margin = FIT if ro - ri > 2 * FIT else 0.
    target = annulus(center, normal, ri + margin if ri else 0., ro - margin)
    required = target.Area()
    for f in feature(ctx, name, "plane"):
        if f.axis @ normal <= 0 or not aligned(f.axis, normal):
            continue
        sine = axis_error(f.axis, normal)
        z = float((f.p - center) @ f.axis / (normal @ f.axis))
        if abs(z) > limit + ro * sine / (normal @ f.axis) + EPS:
            continue
        if sine > 1.e-12:
            patch = level(f.face, f.axis, normal, center).intersect(target)
            if not patch.Faces():
                continue
            low, high = contact_depths(patch, normal, f)
            if low < -limit - EPS or high > limit + EPS or high - low > FIT + EPS:
                continue
        else:
            low = high = z
            patch = f.face.translate(tuple(-z * normal)) if abs(z) > 1.e-12 else f.face
        area = measured_area(patch) if sine > 1.e-12 else measured_area(patch.intersect(target))
        if area > AREA:
            candidates.append((low, high, f.index, patch, area))
    # Keep the minimal covering layer for each end. A complete second
    # layer is ambiguous even if both would fit inside a single FIT window.
    candidates.sort(key=lambda c: (c[0], c[1], c[2]))
    groups = {}
    for i, (low, *_) in enumerate(candidates):
        if i and low == candidates[i-1][0]:
            continue
        total = 0.
        high = low
        for j in range(i, len(candidates)):
            start, finish, _, _, area = candidates[j]
            high = max(high, finish)
            if high - low > FIT + EPS:
                break
            total += area
            if j+1 < len(candidates) and (start, finish) == candidates[j+1][:2]:
                continue
            if total < required - AREA:
                continue
            layer = candidates[i:j+1]
            missing = target
            for row in layer:
                if not missing.Faces():
                    break
                missing = missing.cut(row[3])
            if measured_area(missing) <= AREA:
                groups[j] = (float(low), float(high), sorted(row[2] for row in layer))
                break
    return list(groups.values())


def full_ring_faces(ctx, name, center, normal, ri, ro):
    layers = ring_layers(ctx, name, center, normal, ri, ro)
    return unique([(0.0, ids) for _, _, ids in layers], "fully covered annular plane")


@dataclass
class Cyl:
    a: str
    b: str
    f: object
    g: object
    fa: list
    fb: list
    p: np.ndarray
    d: np.ndarray
    low: float
    high: float
    off: float

    @property
    def gap(self):
        return 2 * ((self.f.radius - self.g.radius) if self.f.bore else (self.g.radius - self.f.radius))

    @property
    def key(self):
        return self.a, tuple(f.index for f in self.fa), self.b, tuple(g.index for g in self.fb)

    @property
    def shaft(self):
        return self.g if self.f.bore else self.f

    def data(self):
        def xspan(faces):
            return [
                min(min(axial_range(f, np.zeros(3), X)) for f in faces),
                max(max(axial_range(f, np.zeros(3), X)) for f in faces),
            ]

        ends = sorted((self.p[0] + self.low * self.d[0], self.p[0] + self.high * self.d[0]))
        return dict(
            parts=[self.a, self.b],
            origin=self.p.tolist(),
            axis=self.d.tolist(),
            x0=float(ends[0]),
            x1=float(ends[1]),
            span_a=xspan(self.fa),
            span_b=xspan(self.fb),
            length=float(self.high - self.low),
            diameter=2 * self.shaft.radius,
            radius=self.shaft.radius,
            diametral=float(self.gap),
            offset=float(self.off),
            angle_deg=angle_error(self.f.axis, self.g.axis),
            bore_a=bool(self.f.bore),
            ia=list(self.key[1]),
            ib=list(self.key[3]),
        )

    def rows(self, invert=False):
        x, y, z = basis(self.d)
        for level in (0.01, 0.99):
            along = self.low + level * (self.high - self.low)
            base = self.p + along * z
            for index in range(8):
                vec = math.cos(math.pi * index / 4) * x + math.sin(math.pi * index / 4) * y
                points = []
                for f, group in ((self.f, self.fa), (self.g, self.fb)):
                    center = f.p + ((base - f.p) @ f.axis) * f.axis
                    q = center + f.radius * direction(vec - (vec @ f.axis) * f.axis)
                    if not any(distance(part.face, q) <= FIT + EPS for part in group):
                        break
                    points.append(q)
                if len(points) != 2:
                    continue
                normal = -vec if self.f.bore else vec
                yield (
                    points[int(invert)],
                    (-normal if invert else normal),
                    max(0.0, self.gap / 2) + self.off,
                )


def continuous_group(ctx, name, f):
    """Same diameter and material side. Do not silently bridge an axial gap."""
    candidates = [
        circular_end_limits(g) for g in cylindrical_faces(ctx, name, f.p, f.axis, f.radius, f.bore)
    ]
    f = next((entry for entry in candidates if entry.index == f.index), f)
    bands = merge_spans([axial_range(g, f.p, f.axis) for g in candidates])
    found = [(lo, hi) for lo, hi in bands if lo <= f.low + EPS and hi >= f.high - EPS]
    check(len(found) == 1, "cylindrical working interval could not be located", part=name, face=f.index)
    band = found[0]
    return [
        g
        for g in candidates
        if min(axial_range(g, f.p, f.axis)[1], band[1])
        > max(axial_range(g, f.p, f.axis)[0], band[0]) + EPS
    ]


def cyl_pair(ctx, a, b, f, g):
    check(
        f.bore != g.bore and aligned(f.axis, g.axis),
        "need parallel shaft and bore",
        angle_deg=angle_error(f.axis, g.axis),
    )
    off, length = coaxial(f, g)
    check(
        length > EPS and off <= HINT + EPS,
        "axes or overlap out of tolerance",
        offset=off,
        overlap_mm=length,
    )
    shaft = g if f.bore else f
    p, d = shaft.p, shaft.axis
    fa, fb = continuous_group(ctx, a, f), continuous_group(ctx, b, g)
    for surface in fa + fb:
        if surface.face.geomType() == "CYLINDER":
            continue
        from .forms_surface import support

        m = support(surface.face)
        check(
            m is not None and m.kind == "CYLINDER" and (m.sign < 0) == bool(surface.bore),
            "candidate fails full-surface cylinder test",
            face=surface.index,
        )
    spans = []
    for group in (fa, fb):
        span = merge_spans([axial_range(s, p, d) for s in group])
        check(len(span) == 1, "ambiguous axial band")
        spans.append(span[0])
    lo, hi = overlap(*spans)
    off = max(line_margin(face, p, d, lo, hi) for face in (f, g))
    check(hi - lo > EPS and off <= HINT + EPS, "invalid support on full span", offset=off)
    return Cyl(a, b, f, g, fa, fb, p, d, lo, hi, off)


def cylinder_contact(ctx, row):
    a, b = row["parts"]
    axis = direction(row["direction"]) if "direction" in row else None
    fs = list(local_candidates(ctx, a, "cylinder", row["hint"]))
    gs = list(local_candidates(ctx, b, "cylinder", row["other_hint"]))
    candidates = {}
    for left, f in fs:
        if axis is not None and not parallel(f.axis, axis, 2):
            continue
        for right, g in gs:
            if g.bore == f.bore or not aligned(f.axis, g.axis):
                continue
            off, length = coaxial(f, g)
            if off > HINT + EPS or length <= EPS:
                continue
            pair = cyl_pair(ctx, a, b, f, g)
            if pair.key not in candidates or left + right < candidates[pair.key][0]:
                candidates[pair.key] = left + right, pair
    return unique(list(candidates.values()), "shaft/bore at both hints")


def permit(ctx, jid, pair, rigid=False):
    a, ia, b, ib = pair.key
    ctx.allow(jid, a, b, list(ia), list(ib), rigid=rigid)


def small_motion(ctx, name, parts, rows, origin, allowed):
    """Solve all 12 signed coordinate extrema in the normalized free complement."""
    rows = list(rows)
    result = dict(bounded=False, max_fraction=None)
    origin = as_point(origin)
    if rows:
        points, normals, gaps = map(np.asarray, zip(*rows))
        check(
            np.isfinite(points).all()
            and np.isfinite(normals).all()
            and np.isfinite(gaps).all()
            and min(gaps) >= -EPS,
            "invalid contact inequality",
        )
        result = constraint_bounds(
            normals, points - origin, np.maximum(gaps, 0.0), allowed, 0.8, math.radians(0.5)
        )
    ok = bool(result["bounded"])
    ctx.emit(
        "constraint",
        name,
        ok,
        parts=parts,
        origin=origin.tolist(),
        allowed=np.asarray(allowed).tolist(),
        witnesses=len(rows),
        value=result["max_fraction"],
        max_value=1.0,
        **result,
        **({} if ok else dict(reason="unbounded or excessive non-working displacement")),
    )
    return ok
