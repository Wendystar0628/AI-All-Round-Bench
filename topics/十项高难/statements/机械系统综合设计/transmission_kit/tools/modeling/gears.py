"""One straight involute rim at a time. Local axis +X, sizes in mm, angles in degrees."""
from math import atan2, cos, hypot, isfinite, radians, sin, tan

import cadquery as cq

from .vendor.spur_gear import SpurGear


def _profile(gear, x, phase):
    """Turn CQ_Gears flank coordinates into a closed planar wire."""
    flank = gear.t_lflank_pts[:, :2]
    start = atan2(flank[0, 1], flank[0, 0])
    end = atan2(flank[-1, 1], flank[-1, 0])
    if not 0 < end < start < gear.tau / 2:
        raise ValueError("Pointed tip or vanishing root space")
    extension = hypot(*flank[0]) > gear.rd + 1e-7
    params = list(range(len(flank)))

    def point(r, a):
        return cq.Vector(x, r * cos(a), r * sin(a))

    edges = []
    for i in range(gear.z):
        a = phase + i * gear.tau
        c, s = cos(a), sin(a)
        left = [cq.Vector(x, c*y + s*z, s*y - c*z) for y, z in flank]
        right = [cq.Vector(x, c*y - s*z, s*y + c*z) for y, z in flank]
        if extension:
            edges.append(cq.Edge.makeLine(point(gear.rd, a-start), left[0]))
        edges.append(cq.Edge.makeSpline(left, parameters=params))
        edges.append(cq.Edge.makeThreePointArc(left[-1], point(gear.ra, a), right[-1]))
        edges.append(cq.Edge.makeSpline(right[::-1], parameters=params))
        if extension:
            edges.append(cq.Edge.makeLine(right[0], point(gear.rd, a+start)))
        edges.append(cq.Edge.makeThreePointArc(
            point(gear.rd, a+start), point(gear.rd, a+gear.tau/2),
            point(gear.rd, a+gear.tau-start)))
    return cq.Wire.assembleEdges(edges)


def _solid(m, z, width, pressure_deg, backlash_mm, shift, addendum, dedendum,
           x0, phase_deg, radius, internal):
    if type(z) is not int or z < 3 or not all(map(isfinite, (
            m, width, pressure_deg, backlash_mm, shift, addendum, dedendum, x0, phase_deg, radius))):
        raise ValueError("Expected integer tooth count >= 3 and finite dimensions")
    if min(m, width, addendum, dedendum) <= 0 or backlash_mm < 0 or not 0 < pressure_deg < 90:
        raise ValueError("Invalid pressure angle, backlash, module, width or tooth heights")
    # Each member takes half the specified pitch-circle backlash. In an
    # internal gear CQ_Gears describes the removed space, not the material.
    adjustment = backlash_mm / (2*m*tan(radians(pressure_deg))) - 2*shift
    a, d = addendum + shift, dedendum - shift
    if internal:
        a, d, adjustment = d, a, -adjustment
    gear = SpurGear(m, z, width, pressure_angle=pressure_deg, backlash=adjustment,
                    addendum_coeff=a, dedendum_coeff=d)
    if internal:
        if gear.rd < gear.rb:
            raise ValueError("Internal tip below the base circle")
        if radius <= gear.ra:
            raise ValueError("Outside radius must exceed the internal root radius")
        phase_deg += 180 / z
    elif not 0 <= radius < gear.rd:
        raise ValueError("Bore must lie inside the external root")
    profile = _profile(gear, x0, radians(phase_deg % 360))
    plain = cq.Wire.makeCircle(radius, (x0, 0, 0), (1, 0, 0)) if radius else None
    outer, holes = (plain, [profile]) if internal else (profile, [plain] if plain else [])
    return cq.Solid.extrudeLinear(outer, holes, (width, 0, 0))


def involute_gear(module, teeth, width, *, bore_radius=0, pressure_deg=20, backlash_mm=0,
                  shift=0, addendum=1, dedendum=1.25, x0=0, phase_deg=0):
    """External spur blank. phase_deg locates a tooth centre."""
    return _solid(module, teeth, width, pressure_deg, backlash_mm, shift,
                  addendum, dedendum, x0, phase_deg, bore_radius, False)


def internal_gear(module, teeth, width, *, outer_radius, pressure_deg=20, backlash_mm=0,
                  shift=0, addendum=1, dedendum=1.25, x0=0, phase_deg=0):
    """Internal spur blank. phase_deg locates a material tooth centre."""
    return _solid(module, teeth, width, pressure_deg, backlash_mm, shift,
                  addendum, dedendum, x0, phase_deg, outer_radius, True)
