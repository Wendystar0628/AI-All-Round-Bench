"""Neutral CadQuery features. X is axial, all lengths in mm and angles in degrees."""
from math import isfinite

import cadquery as cq

from .catalog import Catalog
from .gears import internal_gear, involute_gear
from .splines import spline_solid, spline_wire


def annulus(x0, x1, inner_radius, outer_radius, *, center_yz=(0, 0)):
    """Circular blank or annular cutting tool between two axial stations."""
    y, z = center_yz
    if not all(map(isfinite, (x0, x1, y, z, inner_radius, outer_radius))) or not (
            x1 > x0 and 0 <= inner_radius < outer_radius):
        raise ValueError("Expected x0 < x1 and 0 <= inner_radius < outer_radius")
    profile = cq.Workplane("YZ", origin=(x0, y, z)).circle(outer_radius)
    if inner_radius:
        profile = profile.circle(inner_radius)
    return profile.extrude(x1 - x0).val()


def bearing_seat(part, x0, x1, radius, *, center_yz=(0, 0)):
    """Bore a cylindrical seat. Its shoulders come from the caller's blank."""
    return part.cut(annulus(x0, x1, 0, radius, center_yz=center_yz))


def revolved_profile(points_xr, *, center_yz=(0, 0)):
    """Revolve one closed axial/radial outline about a parallel X axis."""
    y, z = center_yz
    points = [(float(x), float(r)) for x, r in points_xr]
    if points and points[-1] == points[0]:
        points.pop()
    if (len(points) < 3 or not all(map(isfinite, (y, z))) or any(
            not isfinite(x) or not isfinite(r) or r < 0 for x, r in points)):
        raise ValueError("Expected a finite outline with nonnegative radii")
    return (cq.Workplane("XY", origin=(0, y, z)).polyline(points).close()
            .revolve(360, (0, 0), (1, 0)).val())


def axial_holes(part, x0, x1, radius, centers_yz):
    """Bore a set of parallel holes at the given transverse coordinates."""
    centers = [(float(y), float(z)) for y, z in centers_yz]
    if (not centers or x1 <= x0 or radius <= 0 or not all(map(isfinite, (x0, x1, radius)))
            or not all(isfinite(v) for p in centers for v in p)):
        raise ValueError("Invalid axial hole dimensions")
    cutters = (cq.Workplane("YZ", origin=(x0, 0, 0)).pushPoints(centers)
               .circle(radius).extrude(x1 - x0, combine=False))
    return part.cut(*cutters.vals())


def seal_groove(part, x0, x1, inner_radius, outer_radius, *, center_yz=(0, 0)):
    """Cut a rectangular annular recess at explicit axial and radial bounds."""
    return part.cut(annulus(x0, x1, inner_radius, outer_radius, center_yz=center_yz))


# Both rectangular groove tools use identical geometry; the designer determines
# dimensions and accessibility for each specific seal or retaining ring.
retaining_ring_groove = seal_groove


def bolt_circle(part, x0, x1, pitch_radius, hole_radius, count, *, phase_deg=0, center_yz=(0, 0)):
    """Bore a circular pattern of parallel plain holes, optionally off-axis."""
    y, z = center_yz
    if (type(count) is not int or count < 1 or
            not all(map(isfinite, (x0, x1, y, z, pitch_radius, hole_radius, phase_deg))) or
            x1 <= x0 or pitch_radius <= 0 or hole_radius <= 0):
        raise ValueError("Invalid hole pattern dimensions")
    tools = (cq.Workplane("YZ", origin=(x0, y, z))
             .polarArray(pitch_radius, phase_deg, 360, count)
             .circle(hole_radius).extrude(x1 - x0, combine=False))
    return part.cut(*tools.vals())


def save_step(part, path):
    """Export one valid CadQuery solid. A boolean may return a one-solid compound."""
    solids = part.Solids()
    if len(solids) != 1 or not solids[0].isValid():
        raise ValueError("Expected one valid solid")
    solids[0].exportStep(str(path))


__all__ = [
    "Catalog", "annulus", "axial_holes", "bearing_seat", "bolt_circle", "internal_gear",
    "involute_gear", "revolved_profile",
    "retaining_ring_groove", "save_step", "seal_groove", "spline_solid", "spline_wire",
]
