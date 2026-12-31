"""Radial spline pairing, interface dimensions and actual normal clearances."""
from __future__ import annotations

import math
import numpy as np

from common.resolution import FIT
from .gears_profile import EPS, PROFILE, angle, cross, direction, dot, norm, require, wrap
from .gears_sweep import Station
from .kinematics_model import AXIS_TOL


def _dimensions(spec):
    a = spec["external_root_radius_mm"]
    b = spec["external_tip_radius_mm"]
    c = spec["radial_clearance_mm"]
    j = spec["backlash_mm"]
    z = spec["teeth"]
    total = a + b + c
    require(z >= 3 and 0 < a < a + c < b and j > 0, "invalid radial spline dimensions")
    thickness = math.pi / z - j / total
    require(0 < thickness < math.pi / z, "non-positive tooth or slot angle")
    return a, b, c, thickness


def match(rim, spec, *, absolute=True, tol=0.02):
    """Check every corresponding tip, slot and line; compare phase modulo pitch."""
    require(rim.kind == "spline", "not a radial spline")
    require(rim.teeth == spec["teeth"], "spline tooth count differs from required profile")
    a, b, c, thick = _dimensions(spec)
    tip, root = (a + c, b + c) if rim.internal else (b, a)
    shift = rim.pitch / 2 if rim.internal else 0.0
    ref = "first_space_deg" if rim.internal else "first_tooth_deg"
    delta = wrap(rim.phase + shift - math.radians(spec.get(ref, 0)), rim.pitch) if absolute else 0
    ph = rim.phase - delta
    err = 0.0
    for i, t in enumerate(rim.train):
        theta = ph + i * rim.pitch
        for k, working in enumerate(t.working):
            u = direction(theta + (k - .5) * thick)
            pred = np.array([tip, root])[:, None] * u
            # The maximum between two line segments under affine endpoint
            # pairing is bounded by the worse endpoint distance.
            err = max(err, float(norm(pred - working[[0, -1]]).max()))
        for p, r, start, width in ((t.tip, tip, theta - thick / 2, thick),
                                    (t.gap, root, theta + thick / 2, rim.pitch - thick)):
            actual = angle(p.xy[[0, -1]] - p.center)
            da = abs(wrap(actual - [start, start + width])).max()
            mismatch = math.hypot(p.radius - r, 2 * math.sqrt(p.radius * r) * math.sin(da / 2))
            err = max(err, float(norm(p.center)) + mismatch)
    rlo = max(a, max(t.tip.radius for t in rim.train)) if rim.internal else max(
        a + c, max(t.gap.radius for t in rim.train))
    rhi = min(b, min(t.gap.radius for t in rim.train)) if rim.internal else min(
        b + c, min(t.tip.radius for t in rim.train))
    lo, hi = spec.get("x_mm", rim.x)
    width = max(0.0, min(rim.x[1], hi) - max(rim.x[0], lo))
    phase_error = float(abs(math.degrees(delta)))
    return dict(ok=bool(err <= tol + EPS and phase_error <= .01 + EPS and rhi > rlo),
                profile_error_mm=err, phase_error_deg=phase_error,
                width_mm=width, teeth=rim.teeth, h_mm=rhi - rlo, dm_mm=rhi + rlo)


def pair(a, b, specs):
    """Check two real spline rings, with no assumption of centred free play."""
    require(not a.internal and b.internal, "spline needs the external part first")
    require(a.teeth == b.teeth, "unequal spline tooth counts")
    off = float(norm(a.center - b.center))
    require(off <= AXIS_TOL + EPS, "non-coaxial spline")
    if not specs:
        clearance = (b.tip - a.root + b.root - a.tip) / 2
        root, tip = (a.root + b.tip - clearance) / 2, (a.tip + b.root - clearance) / 2
        thick = (a.thickness + b.thickness) / 2
        specs = [dict(teeth=a.teeth, external_root_radius_mm=root, external_tip_radius_mm=tip,
                      radial_clearance_mm=clearance,
                      backlash_mm=(root + tip + clearance) * (a.pitch / 2 - thick))]
        tol = PROFILE
    else:
        tol = 0.02
    checks = [match(r, spec, absolute=False, tol=tol) for r in (a, b) for spec in specs]
    require(all(c["ok"] for c in checks), "no common radial spline section dimensions")
    lo_r = max(max(t.tip.radius for t in b.train), max(t.gap.radius for t in a.train) + off)
    hi_r = min(min(t.gap.radius for t in b.train), min(t.tip.radius for t in a.train) - off)
    require(hi_r > lo_r, "no common radial flank overlap")
    # Analytic radial bounds protect against very small tip-to-root clearances
    # that a chord approximation to a circular arc could otherwise conceal.
    radial_gap = min(min(t.tip.radius for t in b.train) - max(t.gap.radius for t in a.train),
                     min(t.gap.radius for t in b.train) - max(t.tip.radius for t in a.train)) - off
    require(radial_gap >= -FIT - EPS, "spline tip cuts the opposing groove bottom")
    radii = [(r.root + r.tip) / 2 for r in (a, b)]
    station = Station(a, b, radii)
    p, offset = station.transform(0.0)
    (low, high), _ = station.pocket(0.0, p, offset)
    require(station.nominal(low, high), "spline phase outside actual free interval")
    free = radii[1] * (high - low)
    return dict(radii_mm=radii, h_mm=float(hi_r - lo_r), dm_mm=float(hi_r + lo_r),
                radial_overlap_mm=[float(lo_r), float(hi_r)], radial_clearance_mm=float(radial_gap),
                backlash_min_mm=free, backlash_max_mm=free, lower_rad=low, upper_rad=high,
                profile_error_mm=max(c["profile_error_mm"] for c in checks), alpha_deg=0.0,
                continuous_ok=True, contact_ok=True)


def _probes(rim):
    """Use true arc length on circular arcs and on finite radial side lines."""
    q = np.array([.01, .5, .99])
    points, normals = [], []
    for t in rim.train:
        for arc in (t.tip, t.gap):
            ends = angle(arc.xy[[0, -1]] - arc.center)
            unit = direction(ends[0] + q * wrap(ends[1] - ends[0]))
            points.append(arc.center + arc.radius * unit)
            normals.append(unit * (-1 if rim.internal else 1))
        for k, side in enumerate(t.sides):
            a, b = side[0].xy[[0, -1]]
            n = np.array([-(b - a)[1], (b - a)[0]])
            n *= (2 * k - 1) * (1 if rim.internal else -1) / norm(n)
            points.append(a + q[:, None] * (b - a))
            normals.append(np.tile(n, (len(q), 1)))
    return np.vstack(points) + rim.center, np.vstack(normals)


def _targets(rim):
    arcs = [p for t in rim.train for p in (t.tip, t.gap)]
    centre = np.array([p.center for p in arcs])
    radii = np.array([p.radius for p in arcs])
    ends = angle(np.array([p.xy[[0, -1]] for p in arcs]) - centre[:, None])
    widths = wrap(ends[:, 1] - ends[:, 0])
    sides = np.array([s[0].xy[[0, -1]] for t in rim.train for s in t.sides])
    return centre, radii, ends[:, 0] + widths / 2, widths / 2, sides[:, 0], sides[:, 1] - sides[:, 0]


def _rays(points, normals, target):
    """First finite surface hit. Sub-resolution intrusion gives zero play."""
    c, r, mid, half, a, v = _targets(target)
    gaps = []
    for i in range(0, len(points), 128):
        p = points[i:i + 128, None, :] - target.center
        n = normals[i:i + 128, None, :]
        k = cross(n, v)
        t = np.divide(cross(a - p, v), k, where=abs(k) > 1e-14, out=np.full(k.shape, np.inf))
        u = np.divide(cross(a - p, n), k, where=abs(k) > 1e-14, out=np.full(k.shape, np.inf))
        valid = (t >= -FIT - EPS) & (u >= -1e-10) & (u <= 1 + 1e-10)
        best = np.min(np.where(valid, t, np.inf), axis=1)
        d = p - c
        b = dot(d, n)
        disc = b * b - dot(d, d) + r**2
        for sign in (1, -1):
            t = -b + sign * np.sqrt(np.maximum(disc, 0))
            hit = (disc >= -EPS) & (t >= -FIT - EPS)
            phi = angle(d + t[..., None] * n)
            hit &= abs(wrap(phi - mid)) <= half + 1e-11
            best = np.minimum(best, np.min(np.where(hit, t, np.inf), axis=1))
        gaps.append(np.maximum(0, best))
    return np.concatenate(gaps)


def gaps(source, target, x):
    p, n = _probes(source)
    g = _rays(p, n, target)
    use = np.isfinite(g)
    rows = int(use.sum())
    xx = [x[0] + k * (x[1] - x[0]) for k in (.01, .99)]
    return (np.column_stack((np.repeat(xx, rows), np.tile(p[use], (2, 1)))),
            np.column_stack((np.zeros(2 * rows), np.tile(n[use], (2, 1)))),
            np.tile(g[use], 2))

