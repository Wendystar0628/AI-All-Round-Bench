"""Physical contacts used only for the ideal, kinematic transmission.

The caller resolves instance names and joins measured axes to rigid groups.
Nothing here adds a joint or a permitted collision to the engineering model.
"""

from __future__ import annotations

import math

import cadquery as cq
import numpy as np

from common.geometry import bounds
from common.resolution import FIT, clear_boxes, material_overlap
from .joints_geometry import (
    EPS, HINT, X, aligned, as_point, check, coverage, cylinder_contact,
    interval, ring_layers, unique,
)


def _number(value):
    check(type(value) in (int, float) and math.isfinite(value), "expected finite millimetres")
    return float(value)


def _pair(ctx, names):
    check(isinstance(names, (list, tuple)) and len(names) == 2
          and all(isinstance(k, str) and k in ctx.world and k not in ctx.invalid_parts for k in names)
          and names[0] != names[1], "expected two distinct usable parts")
    return names


def _separate(a, b):
    if clear_boxes(bounds(a), bounds(b)):
        return
    _, overlap = material_overlap(a.intersect(b).Solids(), bounds)
    check(overlap is None, "interpenetrating contact solids")


def journal(ctx, row):
    """Return the measured shaft centre at midspan of a complete journal."""
    a, b = _pair(ctx, row.get("parts"))
    # Use the same two independent finite-face hints as production bearings.
    for key in ("hint", "other_hint"):
        p = row.get(key)
        check(isinstance(p, list) and len(p) == 3, "expected journal position " + key)
        for x in p:
            _number(x)
    seat = cylinder_contact(ctx, {k: row[k] for k in ("parts", "hint", "other_hint")})
    check(not seat.f.bore and seat.g.bore, "list the inner shaft before the outer bore")
    check(aligned(seat.d, X) and aligned(seat.g.axis, X), "journal not parallel to X")
    interval(seat.gap, 0.03, 0.15, "journal diametral clearance")
    check(seat.high - seat.low >= 1.0 - EPS, "journal span under 1 mm")
    for group, radius in ((seat.fa, seat.f.radius), (seat.fb, seat.g.radius)):
        coverage(group, seat.p, seat.d, radius, seat.low, seat.high)
    _separate(ctx.world[a], ctx.world[b])
    return (seat.p + (seat.low + seat.high) / 2 * seat.d).tolist()


def _bands(ctx, name, axis, x, ri, ro):
    """Locate each physical ring by the middle of its axial extent."""
    # Reject impossible radii before constructing a CAD circle from user data.
    lo, hi = bounds(ctx.world[name])
    if np.any(axis[1:] - lo[1:] + FIT + EPS < ro) or np.any(hi[1:] - axis[1:] + FIT + EPS < ro):
        return
    center = np.array([x, *axis[1:]])
    for sign in (-1, 1):
        for low, high, _ in ring_layers(ctx, name, center, sign*X, ri, ro, limit=.2 + HINT + FIT):
            yield x + sign*(low + high)/2, sign


def _clear_gap(ctx, centre, ri, ro, gap):
    # No intervening layer inside this band could exceed the contact
    # resolution. Keep the measured positive clearance in the report.
    if gap <= FIT + EPS:
        return
    band = cq.Solid.makeCylinder(ro, gap, centre, tuple(X)).cut(
        cq.Solid.makeCylinder(ri, gap, centre, tuple(X))
    )
    lo, hi = bounds(band)
    # No ideal face may close through an intervening plate. The complete
    # mechanism's dynamic interference test remains an independent check.
    for solid in ctx.world.values():
        lower, upper = bounds(solid)
        if np.all(lower < hi) and np.all(upper > lo):
            _separate(band, solid)


def coupling(ctx, row, axis):
    """Measure two opposing, unbroken annular faces on the physical axis."""
    a, b = _pair(ctx, row.get("sides"))
    axis = as_point(axis)
    x, ri, ro = (_number(row.get(k)) for k in ("x_mm", "r_inner_mm", "r_outer_mm"))
    check(ri > 0 and ro - ri >= 1 - EPS, "require positive inner radius and 1 mm annular width")
    left = list(_bands(ctx, a, axis, x, ri, ro))
    right = list(_bands(ctx, b, axis, x, ri, ro))
    choices = []
    for xa, sign in left:
        for xb, other in right:
            gap = sign * (xb - xa)
            offset = abs((xa + xb) / 2 - x)
            if sign == -other and -FIT - EPS <= gap <= 0.4 + EPS and offset <= HINT + EPS:
                choices.append((offset, (xa, xb, max(0., gap))))
    xa, xb, gap = unique(choices, "opposed complete annuli at coupling midpoint")
    _separate(ctx.world[a], ctx.world[b])
    _clear_gap(ctx, (min(xa, xb), *axis[1:]), ri, ro, gap)
    return dict(x_mm=(xa + xb) / 2, gap_mm=gap, r_inner_mm=ri, r_outer_mm=ro)
