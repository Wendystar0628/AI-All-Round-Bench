"""Finite working faces and wet annuli of an axial wet clutch or brake.

All coordinates are assembled X,Y,Z in mm. Nominal library dimensions are
used only on library solids. The custom wall radii and end positions come
from the actual finite faces, never a submitted fluid solid or its bounds.
"""

from __future__ import annotations

from math import cos, pi, radians, sin
import cadquery as cq
import numpy as np

from common.geometry import bounds
from common.resolution import FIT as CONTACT, clear_boxes, material_overlap

from .joints_geometry import (
    VerificationError, annulus, contact_depths, coverage, full_ring_faces, level,
)
from .joints_library import unbroken_land

EPS = 1e-9
COAX = 0.002
ANGLE = radians(0.01)
X = np.array([1.0, 0.0, 0.0])
CIRCLE = np.column_stack((np.cos(np.arange(8)*pi/4), np.sin(np.arange(8)*pi/4)))


class MeasurementError(ValueError):
    """A measured violation retains its numerical margin in the public report."""
    def __init__(self, message, **measurements):
        super().__init__(message)
        self.measurements = measurements


def require(condition, message, **measurements):
    if not condition:
        raise MeasurementError(message, **measurements)


def near(a, b, tol):
    return abs(a-b) <= tol + EPS


def inside(x, lo, hi):
    return lo-EPS <= x <= hi+EPS


def along_x(vector):
    v = np.asarray(vector, float)
    return (v.shape == (3,) and np.isfinite(v).all() and np.linalg.norm(v) > 0
            and np.linalg.norm(v[1:]) <= np.linalg.norm(v)*sin(ANGLE) + 1e-12)


def xyz(point):
    require(isinstance(point, (list, tuple, np.ndarray))
            and len(point) == 3 and all(not isinstance(v, (str, bool)) for v in point),
            "expected a numeric point")
    a = np.asarray(point, float)
    require(a.shape == (3,) and np.isfinite(a).all(), "invalid point")
    return a


def axis_check(loc, axis, yz, x0, x1):
    """The axis offset is convex in station, so both ends suffice."""
    loc = np.asarray(loc, float)
    axis = np.asarray(axis, float)
    if not along_x(axis):
        return False
    return max(np.linalg.norm(loc[1:] + axis[1:] * ((x-loc[0])/axis[0]) - yz)
               for x in (x0, x1)) <= COAX + EPS


def std_band(ctx, part, length, yz):
    m = ctx.parts[part].initial
    x = m[0, 3]
    x0, x1 = sorted((float(x), float(x + length*m[0, 0])))
    require(axis_check(m[:3, 3], m[:3, 0], yz, x0, x1), f"{part} axis")
    return x0, x1


def xspan(f):
    if np.linalg.norm(f.axis[1:]) < 1e-11:
        return tuple(sorted((f.p[0]+f.low*f.axis[0], f.p[0]+f.high*f.axis[0])))
    return tuple(bounds(f.face)[:, 0])


def stations(span_a, span_b, dx):
    """Worst overlap of two translating intervals, without endpoint sampling.

    The overlap is min of four affine functions. Its minimum is at an end.
    """
    a, b = span_a
    c, d = span_b
    return min(b-a, d-c, b-c+min(dx, 0), d-a-max(dx, 0))


def axial_planes(ctx, part, sign, x=None, tol=CONTACT):
    return [f for f in ctx.reg.features(part) if f.kind == "plane"
            and sign*f.axis[0] >= cos(ANGLE) - 1e-12
            and (x is None or near(f.face.Center().x, x, tol))]


def _point_on(f, p, tol):
    return f.face.distance(cq.Vertex.makeVertex(*p)) <= tol+EPS


def plane_at(ctx, part, hint, sign):
    p = xyz(hint)
    matches = [f for f in axial_planes(ctx, part, sign) if _point_on(f, p, 0.02)]
    require(matches, f"{part} has no chamber end plane at hint")
    x = matches[0].face.Center().x
    require(all(near(f.face.Center().x, x, CONTACT) for f in matches),
            f"{part} chamber end hint is ambiguous")
    return x


def _pieces_area(shape):
    # OCC's compound mass property fallback can return edge *lengths* on
    # tangency. Only genuine 2-D intersections carry load or seal a wall.
    return sum(f.Area() for f in shape.Faces())


def plane_coverage(ctx, part, x, sign, yz, ri, ro, *, full=True):
    origin = np.array([x, *yz])
    normal = np.sign(sign)*X
    if full:
        full_ring_faces(ctx, part, origin, normal, ri, ro)
        return
    # The fixed chamber floor may have ports. Its open pieces must be
    # closed independently by verified apertures in the wet-wall test.
    gauge = annulus(origin, normal, ri, ro)
    for f in axial_planes(ctx, part, sign, x):
        patch = gauge.intersect(level(f.face, f.axis, normal, origin))
        if patch.Faces() and max(map(abs, contact_depths(patch, normal, f))) <= CONTACT + EPS:
            return
    raise MeasurementError(f"{part} missing seat at X={x:g}")


def cylinders(ctx, part, yz, bore, radius, tol=CONTACT):
    return [f for f in ctx.reg.features(part)
            if f.kind == "cylinder" and f.bore == bore and near(f.radius, radius, tol)
            and axis_check(f.p, f.axis, yz, *xspan(f))]


def covered_band(faces, x0, x1):
    """Use the same finite annular coverage proof as the seal mounting."""
    x0, x1 = sorted((x0, x1))
    relevant = [f for f in faces if xspan(f)[1] > x0 and xspan(f)[0] < x1]
    if not relevant or np.ptp([f.radius for f in relevant]) > CONTACT + EPS:
        return False
    try:
        coverage(relevant, np.zeros(3), X, relevant[0].radius, x0, x1)
    except VerificationError:
        return False
    return True


def _witnesses(patch, yz):
    """Actual planar patch vertices and interior centroid, plus annular rims."""
    out = []
    for face in patch.Faces():
        out.extend(v.Center().toTuple() for v in face.Vertices())
        center = face.Center().toTuple()
        if face.distance(cq.Vertex.makeVertex(*center)) < 1e-7:
            out.append(center)
        for ed in face.Edges():
            if ed.geomType() == "CIRCLE" and ed.IsClosed():
                c = ed.arcCenter()
                if np.linalg.norm(np.array([c.y, c.z])-yz) <= COAX+EPS:
                    out.extend((c.x, c.y+ed.radius()*u, c.z+ed.radius()*v)
                               for u, v in CIRCLE)
    return out


def end_contact(ctx, plate, part, sign, x, yz, jid):
    """Resolve the real bearing patch of an end steel and piston/backplate."""
    hits = []
    for f in axial_planes(ctx, plate, sign, x):
        for g in axial_planes(ctx, part, -sign, x):
            # Register the finite footprint in the steel's plane. A small
            # angle is admissible only if the *whole* patch remains seated.
            patch = f.face.intersect(level(g.face, g.axis, f.axis, f.p))
            if not patch.Faces():
                continue
            low, high = contact_depths(patch, f.axis, g)
            if max(-low, high, high-low) > CONTACT + EPS:
                continue
            area = _pieces_area(patch)
            if area > 0:
                ctx.allow(jid, plate, part, [f.index], [g.index])
                points = [(p, max(0., float((g.p-p) @ g.axis / (f.axis @ g.axis))))
                          for p in _witnesses(patch, yz)]
                hits.append((area, points))
    require(hits, f"no loaded end face on {plate} and {part} at X={x:g}")
    return sum(v[0] for v in hits), [point for _, pts in hits for point in pts]


def adjacent_faces(ctx, left, right, sign, jid):
    """Only the facing end planes. Include the recessed lining carrier face."""
    ids = []
    for part, side in ((left, sign), (right, -sign)):
        ids.append([f.index for f in axial_planes(ctx, part, side)])
    require(all(ids), "missing facing plate surfaces")
    ctx.allow(jid, left, right, *ids)


def _area_clear(shape, obstacle, where):
    a, b = bounds(shape), bounds(obstacle)
    if clear_boxes(a, b, CONTACT):
        return
    common = shape.intersect(obstacle)
    require(not material_overlap(common.Solids(), bounds, CONTACT)[0],
            f"material inside chamber at {where}")


def measured_seal(ctx, element, part, inner, floor, face, sign, seats):
    """Identify the groove by verified seat relation and the mating land
    by its full swept axial contact, for both moving and stationary grooves.
    """
    spec = ctx.parts[part].standard
    require(spec.get("role") == "piston_seal", f"{part} is not a PS seal")
    yz = element["yz"]
    piston = element["piston"]
    cylinder = element["cylinder"]
    groove = [(jid, m) for jid, m in seats if m.get("kind") == "groove"]
    contact = [(jid, m) for jid, m in seats if m.get("kind") == "contact"]
    require(len(groove) == len(contact) == 1, f"{part} requires a groove and mating wall")
    host = groove[0][1]["parts"][1]
    mate = contact[0][1]["parts"][1]
    require({host, mate} == {piston, cylinder}, f"{part} must seal the specified piston and cylinder")
    moving = host == piston
    # I seals fit a bore groove, E seals a shaft groove.
    i_seal = spec["side"] == "I"
    require(i_seal == (inner == moving), f"{part} seals the wrong wall")
    x0, x1 = std_band(ctx, part, spec["groove_width_mm"], yz)
    dx = element["dx"]
    shift = dx if moving else 0.
    sweep = dx if moving else -dx
    radius = spec["contact_diameter_mm"]/2
    # Compare each measured surface directly with the installed seal.
    # Includes centre displacement at both ends of its swept contact.
    mating = cylinders(ctx, mate, yz, not i_seal, radius)
    intercept = [f for f in mating if xspan(f)[0] < x1+max(0, sweep)
                 and xspan(f)[1] > x0+min(0, sweep)]
    require(intercept, f"{part} missing mating cylinder")
    r = min(intercept, key=lambda f: abs(f.radius-radius)).radius
    for f in intercept:
        a, b = xspan(f)
        limits = (max(a, x0+min(0, sweep)), min(b, x1+max(0, sweep)))
        center = ctx.parts[part].initial[:3, 3]
        offset = max(np.linalg.norm(f.p[1:] + f.axis[1:] * ((x-f.p[0])/f.axis[0])
                                    - center[1:]) for x in limits)
        require(abs(f.radius-radius) + offset <= CONTACT + EPS,
                f"{part} open or interfering seal at mating wall")
    require(covered_band(mating, x0+min(0, sweep), x1+max(0, sweep)),
            f"{part} contact cylinder interrupted on stroke")
    # Locate guide lands at both lips. The wet-side land must extend from
    # the seal up to the piston end (or fixed chamber end if on cylinder).
    land_sign = 1 if i_seal else -1
    lands = [f for f in cylinders(ctx, host, yz, i_seal, r, .075)
             if inside(2*land_sign*(f.radius-r), .03, .15)]
    wet_x = x0 if sign > 0 else x1
    guide_r = None
    for x, side in ((wet_x, -sign), (x1 if sign > 0 else x0, sign)):
        options = []
        for f in lands:
            a, b = xspan(f)
            if a-CONTACT-EPS <= x <= b+CONTACT+EPS and (b-x if side > 0 else x-a) > EPS:
                options.append(f)
        require(options, f"{part} missing land at X={x:g}")
        # The mating cylinder must extend past the lip at both extremes,
        # including the dry side. A fully covered seal alone cannot locate
        # a guide that loses all overlap just at the end of the stroke.
        lip = x + (max(0,sweep) if side > 0 else min(0,sweep))
        spans = [xspan(f) for f in mating]
        extensions = [side*((b if side > 0 else a)-lip) for a,b in spans
                      if a-CONTACT-EPS <= lip <= b+CONTACT+EPS]
        require(extensions and max(extensions) > EPS,
                f"{part} loses guide land at end of stroke")
        check_length = min(max(extensions),
                           max(side*((xspan(f)[1 if side > 0 else 0])-x) for f in options))
        # Trim at the first real opening, as for the installed seal. An
        # oil drilling elsewhere on a longer band does not break this lip.
        lo, hi = sorted((lip, lip+side*check_length))
        unbroken_land(mating, np.zeros(3), X, lo, hi, side > 0)
        if side == -sign:
            guide_r = options[0].radius
            require(np.ptp([f.radius for f in options]) <= CONTACT + EPS,
                    f"{part} inconsistent wet-side land")
    piston_r, cylinder_r = (guide_r, r) if moving else (r, guide_r)
    for u in (0, 1):
        require(sign*(wet_x+shift*u-face-dx*u) > EPS,
                f"{part} not beyond piston face throughout stroke")
    wall_sign = inner
    p_faces = cylinders(ctx, piston, yz, wall_sign, piston_r)
    c_faces = cylinders(ctx, cylinder, yz, not wall_sign, cylinder_r)
    # In the piston frame this includes the largest axial guide gap at any u.
    p_end = wet_x + (shift-dx if sign*(shift-dx) > 0 else 0)
    require(covered_band(p_faces, face, p_end), f"{part} incomplete piston wet wall")
    c_end = wet_x + (shift if sign*shift > 0 else 0)
    # Floor-side feed holes on the fixed cylinder are allowed. The oil
    # verifier closes only indexed apertures against the reconstructed wall.
    c_start = face + (dx if sign*dx < 0 else 0)
    require(covered_band(c_faces, c_start, c_end), f"{part} uncovered cylinder wet guide")
    require(any(a-CONTACT-EPS <= floor <= b+CONTACT+EPS for a,b in map(xspan,c_faces)),
            f"{part} no cylinder wall at chamber floor")
    # The seal is geometrically confined between a moving and fixed wall.
    return dict(r=float(r), piston_r=float(piston_r), cylinder_r=float(cylinder_r),
                host=host, mate=mate, x0=x0, x1=x1, wet_x=wet_x, dx=shift,
                seat_r=float(spec["seat_diameter_mm"]/2), side=spec["side"],
                contact=contact[0][0], groove=groove[0][0], ok=True)


def annular_chamber(yz, floor, face, inner, outer, u):
    """Revolve one meridian, including both exposed PS guide microgaps."""
    ci, co = inner["cylinder_r"], outer["cylinder_r"]
    pi_, po = inner["piston_r"], outer["piston_r"]
    xi = inner["wet_x"] + inner["dx"]*u
    xo = outer["wet_x"] + outer["dx"]*u
    require(0 < ci < pi_ < po < co, "degenerate pressure/guide annulus")
    require((face-floor)*(xi-face) > 0 and (face-floor)*(xo-face) > 0,
            "nonpositive chamber or exposed seal")
    profile = [(floor, ci), (xi, ci), (xi, pi_), (face, pi_),
               (face, po), (xo, po), (xo, co), (floor, co)]
    shape = (cq.Workplane("XY").polyline(profile).close()
             .revolve(360, (0, 0), (1, 0), combine=False).val().translate((0, *yz)))
    require(len(shape.Solids()) == 1 and shape.isValid(), "invalid reconstructed chamber")
    return shape.Solids()[0]


def chamber(ctx, element, circuit, segment, feature, opening, seats):
    """Measure variable geometry independently of the submitted fluid domain."""
    side = opening["side"]
    apply = side == "apply"
    piston, cylinder, dx = element["piston"], element["cylinder"], element["dx"]
    yz = element["yz"]
    require(side in ("apply", "return"), "unknown chamber side")
    require(opening["kind"] == "chamber" and opening["part"] == piston
            and feature["opening"] == opening["id"], "chamber opening mismatch")
    require(segment["host"] == cylinder and segment["element"] == element["name"],
            "chamber on wrong cylinder")
    require(len(segment["features"]) == 1, "variable segment must contain one chamber")
    if apply:
        require(circuit["name"] == element["circuit"] and circuit["kind"] == "pressure",
                "apply chamber on wrong pressure circuit")
    else:
        require(circuit["kind"] == "lube", "return chamber outside lube circuit")
    sign = (1 if dx > 0 else -1) * (1 if apply else -1)
    floor = plane_at(ctx, cylinder, feature["floor_hint"], sign)
    face = plane_at(ctx, piston, feature["face_hint"], -sign)
    require(near(plane_at(ctx, piston, opening["hint"], -sign), face, CONTACT),
            "chamber opening off piston pressure face")
    require(min(sign*(face-floor), sign*(face+dx-floor)) > EPS, "nonpositive chamber width")
    sids = [feature["inner_seal"], feature["outer_seal"]]
    require(len(set(sids)) == 2 and set(sids) <= set(element["seal_ids"]),
            "wrong or repeated PS seal")
    inner, outer = [measured_seal(ctx, element, sid, i == 0, floor, face, sign, seats.get(sid,[]))
                    for i, sid in enumerate(sids)]
    ri, ro = inner["r"], outer["r"]
    require(0 < ri < ro, "invalid PS pressure projection")
    plane_coverage(ctx, piston, face, -sign, yz, inner["piston_r"], outer["piston_r"])
    plane_coverage(ctx, cylinder, floor, sign, yz, inner["cylinder_r"], outer["cylinder_r"],
                   full=False)
    for p, low, high in ((feature["floor_hint"], inner["cylinder_r"], outer["cylinder_r"]),
                         (feature["face_hint"], inner["piston_r"], outer["piston_r"]),
                         (opening["hint"], inner["piston_r"], outer["piston_r"])):
        require(inside(np.linalg.norm(xyz(p)[1:]-yz), low-.02, high+.02),
                "chamber hint outside actual annulus")
    shapes = []
    for u in (0, 1):
        shape = annular_chamber(yz, floor, face + dx*u, inner, outer, u)
        _area_clear(shape, ctx.world[piston].translate((dx*u, 0, 0)), piston)
        _area_clear(shape, ctx.world[cylinder], cylinder)
        shapes.append(shape)
    element["seals"].update(zip(sids, (inner, outer)))
    return dict(valid=True, segment=segment["name"], circuit=circuit["name"],
                opening=opening["id"], side=side, element=element["name"],
                yz=yz, dx=dx, x_floor=floor, x_face=face, ri=ri, ro=ro,
                shape=shapes[0], compressed_shape=shapes[1], seals=sids,
                width_mm=min(abs(face-floor), abs(face+dx-floor)),
                area_mm2=pi*(ro**2-ri**2), cylinder=cylinder, piston=piston,
                wet_ri=inner["cylinder_r"], wet_ro=outer["cylinder_r"])
