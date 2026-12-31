"""Finite interface surfaces, measured openings and annular seat bands.

These queries are independent of the motion solution. They may also be called
by material and load checks before the rest of the interface checks run.
"""

from __future__ import annotations

from collections import Counter, defaultdict
import math

import cadquery as cq
import numpy as np
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Curve

from common.geometry import bounds
from common.joints import axial_range
from common.resolution import VOLUME, material_overlap
from .joints_geometry import (
    X, EPS, AREA, HINT, DIM, FIT, aligned, angle_error, annulus as ring_face,
    continuous_group, covers_width, feature, level, line_margin, plane_range,
)
from .oil_geometry import Z, area, cut, common, cylinder, disk, volume


def boxes(ctx):
    """Per-context bounds. Replacing a spring invalidates only its own box."""
    cache = getattr(ctx, "_interface_boxes", None)
    if cache is None:
        cache = ctx._interface_boxes = {}
    for name, shape in ctx.world.items():
        if name not in cache or cache[name][0] is not shape:
            cache[name] = shape, bounds(shape)
    return {name: cache[name][1] for name in ctx.world}


def touches(a, b, gap=0.):
    return bool(np.all(a[1] >= b[0]-gap) and np.all(b[1] >= a[0]-gap))


def _patches(ctx, target, origin, axis, only=None):
    """Positive-area housing contact, independent of the submitted role string."""
    tb = bounds(target)
    k = int(np.argmax(abs(axis)))
    for name, bb in boxes(ctx).items():
        if only is not None:
            if name not in only:
                continue
        elif name in ctx.standard:
            continue
        if not touches(bb, tb, DIM+EPS):
            continue
        for s in feature(ctx, name, "plane"):
            if s.axis @ axis >= 0 or not aligned(s.axis, axis):
                continue
            if np.max(abs(bounds(s.face)[:, k]-origin[k])) > DIM+EPS:
                continue
            flat = level(s.face, s.axis, axis, origin)
            if area(common(target, flat)) > AREA:
                yield name, s, flat


def _axial_bounds(e, p, d):
    if e.geomType() == "BSPLINE":
        # AddOptimal pads a non-analytic edge even when *every* pole is at
        # the same axial station. Such a rational curve is exactly planar.
        spline = BRepAdaptor_Curve(e.wrapped).BSpline()
        z = [float((np.array(spline.Pole(i).Coord())-p) @ d)
             for i in range(1, spline.NbPoles()+1)]
        if max(z)-min(z) <= EPS:
            return min(z), max(z)
    if np.count_nonzero(d) == 1:
        k = int(np.argmax(abs(d)))
        return sorted((bounds(e)[:, k]-p[k])*d[k])
    return bounds(e.transformShape(cq.Plane(tuple(p), normal=tuple(d)).fG))[:, 2]


def _plane_range(patches, p, normal):
    values = []
    for _, surface, _ in patches:
        if np.linalg.norm(np.cross(normal, surface.axis)) <= 1e-12:
            values.append(float((surface.p-p) @ normal))
        else:
            values.extend(plane_range(surface.face, p, normal))
    return (min(values), max(values)) if values else None


def stator_gap(ctx, stator):
    """Distance range from the finite casing pads to the actual stator rear."""
    if not stator:
        return None
    table = ctx.interface["motor"]["stator_seat"]
    matrix = ctx.parts[stator].initial
    normal = matrix[:3, 0]
    back = matrix[:3, 3] + ctx.parts[stator].standard["length_mm"]*normal
    return _plane_range(_patches(ctx, _ring(table), X*table["x_mm"], X), back, normal)


def _boundary(group):
    counts = Counter(e for g in group for e in g.face.Edges()
                     if not BRep_Tool.IsClosed_s(e.wrapped, g.face.wrapped))
    return [e for e, incidence in counts.items() if incidence == 1]


def regular_end(ctx, hole):
    """A shortened blind bore and a broken side wall both have a depth.

    Only the first can be reported as a pure nominal depth deviation. Remove
    the measured mouth and require a single circumferential end station.
    This diagnostic does not change the effective depth or acceptance test.
    """
    if not hole.get("part") or not hole.get("land_faces"):
        return False
    name = hole["part"]
    walls = [f for f in feature(ctx, name, "cylinder") if f.index in hole["faces"]]
    mouth = {e for f in feature(ctx, name, "plane") if f.index in hole["land_faces"]
             for e in f.face.Edges()}
    ends = [e for e in _boundary(walls) if e not in mouth]
    if not ends:
        return False
    p, d = np.array(hole["center"]), np.array(hole["axis"])
    vertices = Counter(v for e in ends if not e.IsClosed() for v in e.Vertices())
    perimeter = math.pi*hole["diameter"]
    return (all(k == 2 for k in vertices.values())
            and abs(math.fsum(e.Length() for e in ends)-perimeter) <= math.tau*FIT+2.e-8*perimeter
            and all(abs(z-hole["depth"]) <= FIT+EPS for e in ends for z in _axial_bounds(e, p, d)))


def _complete(group, p, d, lo, hi):
    """Prove coverage by trims, independently of surface quadrature.

    A nonempty material patch on the connected open band S¹ x (lo,hi)
    covers it iff the patch has no trim boundary inside that band. This
    distinguishes even a small oil opening in a rational cylindrical face
    whose approximate area integral may exceed that of an uncut ideal face.
    """
    if hi-lo <= EPS or not any(
        a < hi-EPS and b > lo+EPS for a, b in (axial_range(g, p, d) for g in group)
    ):
        return False
    return not any(a < hi-EPS and b > lo+EPS for a, b in (
        _axial_bounds(e, p, d) for e in _boundary(group)
    ))


def _bore(name, group, edges, axis):
    """Measure depth to the first break in the actual 360-degree cylindrical wall.

    Interior split edges and the periodic seam are not depth boundaries. This
    also catches a transverse drilling halfway down an otherwise deep thread.
    """
    f = group[0]
    d = f.axis if axis @ f.axis > 0 else -f.axis
    sides = _boundary(group)
    rim = [e for e in sides if e in edges]
    if not rim:
        return
    # Each entrance edge is on both the actual planar land and the bore wall.
    plane = edges[rim[0]]
    center = f.p + d*((plane.p-f.p) @ plane.axis)/(d @ plane.axis)
    perimeter = math.fsum(e.Length() for e in rim)
    required = math.tau*f.radius
    vertices = Counter(v for e in rim if not e.IsClosed() for v in e.Vertices())
    if any(n != 2 for n in vertices.values()) or abs(perimeter-required) > math.tau*FIT+2e-8*required:
        return
    ends = [_axial_bounds(e, center, d)[0] for e in sides if e not in edges]
    if not ends:
        return
    depth = float(min(ends))
    if depth <= EPS:
        return
    # For a slightly tilted bore the intersection with the plane is elliptical.
    entry = max(_axial_bounds(e, center, d)[1] for e in rim)
    if depth <= entry + EPS:
        return
    if not _complete(group, center, d, max(0., entry), depth):
        return
    return dict(part=name, center=center.tolist(), diameter=2*f.radius, axis=d.tolist(),
                depth=depth, faces=[g.index for g in group],
                land_faces=sorted({edges[e].index for e in rim}))


def _openings(ctx, patches, axis):
    edges = defaultdict(dict)
    for name, s, _ in patches:
        for e in s.face.Edges():
            edges[name][e] = s
    for name, rim in edges.items():
        used = set()
        for f in feature(ctx, name, "cylinder"):
            if not f.bore or f.index in used or not aligned(f.axis, axis):
                continue
            if not any(e in rim for e in f.face.Edges()):
                continue
            group = continuous_group(ctx, name, f)
            used.update(g.index for g in group)
            bore = _bore(name, group, rim, axis)
            if bore:
                yield bore


def _identify(bore, nom, diameter, tol, axis, depth=None):
    delta = float(np.linalg.norm(np.subtract(bore["center"], nom)))
    da = angle_error(bore["axis"], axis)
    ok = (delta <= DIM+EPS and abs(bore["diameter"]-diameter) <= tol+EPS
          and aligned(bore["axis"], axis) and np.dot(bore["axis"], axis) > 0
          and (depth is None or abs(bore["depth"]-depth) <= DIM+EPS))
    return dict(bore, ok=bool(ok), position_error_mm=delta, angle_deg=da)


def _match(bore_list, table, through_diameter, tolerance):
    axis = np.array(table["axis"], float)
    through = through_diameter is not None
    diameter = through_diameter if through else table["diameter_mm"]
    for nom in table["centers_mm"]:
        near = [b for b in bore_list if np.linalg.norm(np.subtract(b["center"], nom)) <= 1.]
        if len(near) != 1:
            yield dict(ok=False, part=None, center=nom, faces=[], diameter=None, depth=None,
                       reason="missing or ambiguous full circular entrance", candidates=len(near))
            continue
        tol = tolerance["length_mm"] if through else tolerance["thread_diameter_mm"]
        yield _identify(near[0], nom, diameter, tol, -axis if through else axis,
                        None if through else table["depth_mm"])


def _ring(target):
    return ring_face([target["x_mm"], 0, 0], X, *target["radius_mm"])


def _rectangle(a, b):
    x, y, z = a
    xx, yy, _ = b
    return cq.Face.makeFromWires(cq.Wire.makePolygon(
        [(x, y, z), (xx, y, z), (xx, yy, z), (x, yy, z)], close=True))


def _landing(ctx, spec, *, only=None, back=False):
    valve_face = "box_mm" in spec
    if valve_face:
        target = _rectangle(*spec["box_mm"])
        origin = np.array(spec["box_mm"][0], float)
        axis = Z
    else:
        target = _ring(spec)
        origin = X*spec["x_mm"]
        axis = -X if back else X
    patches = list(_patches(ctx, target, origin, axis, only))
    names = sorted({name for name, _, _ in patches})
    planes = [flat for _, _, flat in patches]
    bores = list(_openings(ctx, patches, axis))
    if valve_face:
        lo, hi = np.array(spec["box_mm"])[:, :2]
        holes = sorted([dict(b, ok=True) for b in bores
                        if np.all(np.array(b["center"][:2]) >= lo)
                        and np.all(np.array(b["center"][:2]) <= hi)],
                       key=lambda b: (b["center"], b["part"]))
    else:
        holes = list(_match(bores, spec["threads"], None if back else spec.get("through_diameter_mm"),
                            ctx.interface["tolerance"]))
    # Cut both the actual finite pads and the admitted openings. A second
    # comparison rejects an island inside a nominally clear bore. Failed
    # dimensions are reported per hole, independently of the land continuity.
    openings = []
    for b in holes:
        if b["part"] is None:
            continue
        p = np.array(b["center"])
        openings.append(disk(p+axis*((origin-p) @ axis), axis, b["diameter"]*.5))
    unknown = cut(target, *planes, *openings)
    missing = area(unknown)
    blocked = sum(area(common(p, o)) for p in planes for o in openings
                  if touches(bounds(p), bounds(o), EPS))
    levels = {name: {s.index: float((np.array(s.face.Center().toTuple())-origin) @ axis)
                     for n, s, _ in patches if n == name} for name in names}
    flatness = None
    if patches:
        ref = patches[0][1]
        a, b = _plane_range(patches, ref.p, ref.axis)
        flatness = b-a
    face_ok = bool(names and missing <= AREA and blocked <= AREA and flatness <= FIT+EPS)
    return dict(ok=face_ok and all(b["ok"] for b in holes), face_ok=face_ok,
                flatness_mm=flatness,
                parts=names, offsets_mm=levels, threads=holes if not valve_face else [],
                ports=holes if valve_face else [], area_mm2=target.Area(), missing_mm2=missing,
                obstructed_mm2=blocked, missing_box_mm=bounds(unknown).tolist() if missing > AREA else None)


def _cached(ctx, key, spec, **args):
    result = getattr(ctx, key, None)
    if not isinstance(result, dict) or "face_ok" not in result:
        try:
            result = _landing(ctx, spec, **args)
        except Exception as exc:
            result = dict(ok=False, face_ok=False, parts=[], threads=[], ports=[], offsets_mm={},
                          reason=f"finite face unresolved: {exc}", unresolved=True,
                          checker_error=type(exc).__name__)
        setattr(ctx, key, result)
    return result


def front(ctx):
    return _cached(ctx, "front", ctx.interface["front_face"])


def valve(ctx):
    return _cached(ctx, "valve", ctx.interface["valve_face"])


def stator_seat(ctx):
    return _cached(ctx, "stator_seat", ctx.interface["motor"]["stator_seat"])


def stator_back(ctx, name):
    return _cached(ctx, "stator_back", ctx.interface["motor"]["stator_seat"],
                   only={name} if name else set(), back=True)


def bore_core(origin, axis, length, radius):
    """Finite cylindrical passage after one contact allowance on each boundary."""
    if length <= 2*FIT or radius <= FIT:
        raise ValueError("passage smaller than the working resolution")
    return origin + FIT*axis, length - 2*FIT, radius - FIT


def free_thread(ctx, hole):
    """Report occupied material, including a plug or pin in an unbroken bore."""
    axis = np.array(hole["axis"])
    p, length, radius = bore_core(np.array(hole["center"]), axis, hole["depth"], hole["diameter"]/2)
    probe = cylinder(p, p+length*axis, radius)
    bb = bounds(probe)
    return {name: v for name, b in boxes(ctx).items() if touches(bb, b)
            and (v := volume(common(ctx.world[name], probe))) >= VOLUME}


def land_band(ctx, candidates, lo, hi, diameter, *, bore, axis_origin=None,
              axis=X, allowed=(0., DIM), end_tol=None, counterpart=None):
    """Check full cylindrical wall against the measured mating axis and ends.

    Candidate names originate from actual supporting relationships. The finite
    band must be present throughout, even if the STEP writer split its seam.
    """
    p = np.zeros(3) if axis_origin is None else np.array(axis_origin, float)
    d = np.asarray(axis, float)
    found = []
    for name in sorted(set(candidates)):
        used = set()
        for f in feature(ctx, name, "cylinder"):
            if not aligned(f.axis, d) or f.index in used or f.bore != bore:
                continue
            gap = (2*f.radius-diameter)*(1 if bore else -1)
            if not allowed[0]-EPS <= gap <= allowed[1]+EPS:
                continue
            offset = line_margin(f, p, d, lo, hi)
            if offset > HINT+EPS:
                continue
            group = continuous_group(ctx, name, f)
            used.update(g.index for g in group)
            spans = [axial_range(g, p, d) for g in group]
            l = max(min(a for a, _ in spans), lo)
            h = min(max(b for _, b in spans), hi)
            covered = (covers_width([(l, h)], lo, hi) if end_tol is None
                       else l-lo+hi-h <= end_tol+EPS)
            if h-l <= EPS or not covered:
                continue
            if not _complete(group, p, d, l, h):
                continue
            # Conformance to a diameter tolerance alone does not exclude
            # offset-induced penetration. Test the original solids whenever
            # the worst displacement is not smaller than the radial play.
            if counterpart is not None and (offset > .5*gap+EPS or not np.array_equal(
                    np.abs(f.axis), np.abs(d)) or f.residual > EPS):
                overlap = common(ctx.world[name], ctx.world[counterpart])
                if material_overlap(overlap.Solids(), bounds, FIT)[0] > VOLUME:
                    continue
            found.append(dict(part=name, faces=[g.index for g in group], diameter=2*f.radius,
                              length_mm=h-l, offset_mm=offset, angle_deg=angle_error(f.axis, d),
                              diametral_mm=gap))
    if len(found) != 1:
        return dict(ok=False, candidates=len(found), parts=sorted(set(candidates)),
                    reason="missing, interrupted or ambiguous cylindrical land")
    return dict(found[0], ok=True, parts=[found[0]["part"]])
