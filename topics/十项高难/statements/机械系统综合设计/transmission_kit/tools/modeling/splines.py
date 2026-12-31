"""Analytic X-axis straight splines, shared with the standard part catalog.

The caller supplies all dimensions.
All angles in the public API are in degrees. Radii and axial stations are in mm.
"""

from math import isfinite, radians, tau

import cadquery as cq
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge, BRepBuilderAPI_MakeWire
from OCP.ElCLib import ElCLib
from OCP.gp import gp_Ax2, gp_Circ, gp_Dir, gp_Pnt


def _spline_angles(spec, internal, phase_deg):
    z = spec["teeth"]
    a = spec["external_root_radius_mm"]
    b = spec["external_tip_radius_mm"]
    c = spec["radial_clearance_mm"]
    j = spec["backlash_mm"]
    if type(z) is not int or z < 1 or not 0 < a < a + c < b or not j > 0:
        raise ValueError("Invalid spline parameters")
    pitch = tau / z
    # 2R = a + b + c. Each flank gets half the tooth-angle correction.
    span = pitch / 2 + (j if internal else -j) / (a + b + c)
    if not 0 < span < pitch:
        raise ValueError("Spline angular span outside its pitch")
    if phase_deg is None:
        phase_deg = spec.get("first_tooth_deg", spec.get("first_space_deg", 0))
    if not isfinite(phase_deg):
        raise ValueError("Invalid spline phase")
    start = radians(phase_deg % 360) - span / 2
    return start, span, pitch


def spline_wire(spec, *, internal=False, x=0, phase_deg=None):
    """Return an oriented YZ wire. A high-radius arc is a tooth or a bore space.

    Use the same spec for both mates. At default phase the first external tooth
    is centered on the first internal space, including for an MG-HUB spec.
    """
    start, span, pitch = _spline_angles(spec, internal, phase_deg)
    z = spec["teeth"]
    a = spec["external_root_radius_mm"]
    b = spec["external_tip_radius_mm"]
    c = spec["radial_clearance_mm"]
    frame = gp_Ax2(gp_Pnt(x, 0, 0), gp_Dir(1, 0, 0), gp_Dir(0, 1, 0))
    low = gp_Circ(frame, a + (c if internal else 0))
    high = gp_Circ(frame, b + (c if internal else 0))

    # Trim true circles in a fixed frame. The points at the ends of the two arcs
    # lie on the same radial ray by construction, also across the periodic seam.
    def point(circle, angle):
        return ElCLib.Value_s(angle, circle)

    result = BRepBuilderAPI_MakeWire()
    for i in range(z):
        lo = start + i * pitch
        hi = lo + span
        end = start + (i + 1) * pitch
        result.Add(BRepBuilderAPI_MakeEdge(high, lo, hi).Edge())
        result.Add(BRepBuilderAPI_MakeEdge(point(high, hi), point(low, hi)).Edge())
        result.Add(BRepBuilderAPI_MakeEdge(low, hi, end).Edge())
        result.Add(BRepBuilderAPI_MakeEdge(point(low, end), point(high, end)).Edge())
    wire = cq.Wire(result.Wire())
    if not wire.IsClosed():
        raise ValueError("Spline wire failed to close")
    return wire


def spline_solid(spec, x0, x1, *, internal=False, plain_radius=0, phase_deg=None):
    """Extrude a spline as a cq.Solid over [x0,x1].

    For an external spline plain_radius is the bore (0 gives a full shaft).
    For an internal spline it is the required outside radius of the ring.
    """
    if not x1 > x0:
        raise ValueError("Expected x1 > x0")
    teeth = spline_wire(spec, internal=internal, x=x0, phase_deg=phase_deg)
    plain = cq.Wire.makeCircle(plain_radius, (x0, 0, 0), (1, 0, 0)) if plain_radius > 0 else None
    if internal:
        if not plain_radius > spec["external_tip_radius_mm"] + spec["radial_clearance_mm"]:
            raise ValueError("Outer radius must clear the internal spline root")
        outer, holes = plain, [teeth]
    else:
        if not 0 <= plain_radius < spec["external_root_radius_mm"]:
            raise ValueError("Bore must lie inside the external spline root")
        outer, holes = teeth, [plain] if plain is not None else []
    return cq.Solid.extrudeLinear(outer, holes, (x1 - x0, 0, 0))
