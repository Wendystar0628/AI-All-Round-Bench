"""Measured 30-degree root tangencies and through-material bending cuts."""
from __future__ import annotations

import math
import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Curve, BRepAdaptor_Surface

from common.geometry import bounds
from .gears_profile import (CHORD, EPS, Unresolved, _at_radius, _edge, _prismatic,
                            angle, cross, direction,
                            dot, join, norm, require, wrap)


def certify_stock(solid, rim, inner=None, outer=None):
    """Do not treat an unbroken outer outline as proof of a solid tooth.

    Exclude every additional finite surface from the measured tooth annulus.
    A shoulder at an end plane is allowed. The root chord in an external
    tooth can run slightly *below* the root circle, so callers may extend the
    interval into the backing stock. Ambiguous trimmed surfaces do not pass.
    """
    inner = min(rim.tip, rim.root) if inner is None else inner
    outer = max(rim.tip, rim.root) if outer is None else outer
    skip = set(rim.band.faces)
    for i, f in enumerate(solid.Faces()):
        if i in skip:
            continue
        bb = bounds(f)
        if bb[0, 0] >= rim.x[1] - 5e-7 or bb[1, 0] <= rim.x[0] + 5e-7:
            continue
        lo, hi = bb[:, 1:] - rim.center
        minr = float(norm(np.maximum(np.maximum(lo, -hi), 0)))
        maxr = float(norm(np.maximum(abs(lo), abs(hi))))
        if maxr < inner - EPS or minr > outer + EPS:
            continue
        if f.geomType() == "CYLINDER":
            c = BRepAdaptor_Surface(f.wrapped).Cylinder()
            axis = np.array(c.Axis().Direction().Coord())
            if norm(axis[1:]) < 1e-10:
                delta = norm(np.array(c.Location().Coord()[1:]) - rim.center)
                minr = max(minr, abs(delta - c.Radius()))
                maxr = min(maxr, delta + c.Radius())
        if f.geomType() in ("BSPLINE", "BEZIER", "EXTRUSION") and _prismatic(f):
            # A translated rational cylinder may surround the tooth stock
            # even though its axis-aligned box contains the entire gear.
            lower, upper = [], []
            for edge in f.outerWire().Edges():
                span = np.ptp(bounds(edge), axis=0)
                if np.max(span[1:]) < 5e-7:
                    continue
                if span[0] > 5e-7:
                    lower = []
                    break
                coords = _edge(edge)[0] - rim.center
                q, d = coords[:-1], np.diff(coords, axis=0)
                t = np.clip(-dot(q, d) / np.maximum(dot(d, d), 1e-24), 0, 1)
                lower.append(float(norm(q + d * t[:, None]).min()) - CHORD)
                upper.append(float(norm(coords).max()) + CHORD)
            if lower:
                minr = max(minr, min(lower))
                maxr = min(maxr, max(upper))
        if f.geomType() == "PLANE":
            # An annular shoulder's enclosing square gives an unnecessarily
            # large outer radius and incorrectly fills its through bore.
            ext = []
            for edge in f.outerWire().Edges():
                if edge.geomType() == "LINE":
                    ext.extend(norm(np.array(v.toTuple()[1:]) - rim.center)
                               for v in (edge.startPoint(), edge.endPoint()))
                elif edge.geomType() == "CIRCLE":
                    circle = BRepAdaptor_Curve(edge.wrapped).Circle()
                    ext.append(norm(np.array(circle.Location().Coord()[1:]) - rim.center)
                               + circle.Radius())
                else:
                    ext = []
                    break
            if ext:
                maxr = min(maxr, max(ext))
            for wire in f.innerWires():
                edges = wire.Edges()
                if len(edges) == 1 and edges[0].geomType() == "CIRCLE":
                    circle = BRepAdaptor_Curve(edges[0].wrapped).Circle()
                    if abs(circle.Axis().Direction().X()) > 1 - 1e-12:
                        offset = norm(np.array(circle.Location().Coord()[1:]) - rim.center)
                        minr = max(minr, circle.Radius() - offset)
        if maxr > inner + 1e-7 and minr < outer - 1e-7:
            raise Unresolved(f"additional face {i} may interrupt tooth stock "
                             f"between radii {inner:.7g} and {outer:.7g} mm")


def _intercept(path, incoming, radial_axis, pitch_r, toward):
    """First root-to-tip passage through ±30°, including the root corner."""
    v = np.diff(path, axis=0)
    tangent = np.vstack([incoming, v])
    angles = np.arctan2(cross(radial_axis, tangent), dot(radial_axis, tangent))
    delta = wrap(np.diff(angles))
    hit = np.zeros(len(delta), bool)
    for a in (math.pi / 6, -math.pi / 6, 5 * math.pi / 6, -5 * math.pi / 6):
        da = wrap(a - angles[:-1])
        hit |= ((da >= np.minimum(delta, 0) - 1e-10) &
                (da <= np.maximum(delta, 0) + 1e-10))
    hit &= (norm(path[:-1]) - pitch_r) * toward <= EPS
    if not np.any(hit):
        raise Unresolved("no root-side 30 degree tangent before the pitch circle")
    return int(np.flatnonzero(hit)[0])


def _through_pitch(path, radius, sign):
    if abs(norm(path[-1]) - radius) < 1e-8:
        return path
    q = _at_radius(path, radius)
    end = np.flatnonzero((norm(path) - radius) * sign >= -1e-8)
    if not len(end):
        raise Unresolved("pitch circle outside measured flank")
    return np.vstack([path[:end[0]], q])


def _tooth(rim, idx, radius):
    tooth = rim.train[idx]
    e = -1 if rim.internal else 1
    radial_axis = e * direction(tooth.mid)
    sides, cut, pts = [], [], []
    for j in range(2):
        side = join([p.xy for p in tooth.sides[j]])[::-1]
        slot = rim.train[idx - 1].gap if j == 0 else tooth.gap
        radial = side[0] - slot.center
        incoming = (1 - 2 * j) * np.array([-radial[1], radial[0]])
        k = _intercept(side, incoming, radial_axis, radius, e)
        sides.append(_through_pitch(side, radius, e))
        pts.append(side[k:])
        cut.append(side[k])
    along = cut[1] - cut[0]
    s0 = float(norm(along))
    require(s0 > EPS, "zero root chord")
    along /= s0
    normal = np.array([along[1], -along[0]])
    normal *= math.copysign(1, dot(normal, radial_axis))
    base = (cut[0] + cut[1]) / 2
    cap = np.vstack([*pts, tooth.tip.xy])
    h0 = float(((cap - base) @ normal).max())
    if abs(wrap(angle(normal) - tooth.theta)) <= tooth.thickness / 2:
        h0 = max(h0, float(dot(tooth.tip.center - base, normal) + tooth.tip.radius))
    require(h0 > 0, "non-positive bending height")
    # At a parallel cut x the measured width is piecewise linear. Include
    # all breakpoints and the stationary points of (h0-x)/(m*x+c)^2.
    sides = [(p - base) @ np.stack((normal, along), axis=1) for p in sides]
    xs, ys = [], []
    for p in sides:
        x, y = p.T
        if np.min(np.diff(x), initial=1.0) < -1e-9:
            raise Unresolved("re-entrant tooth neck, parallel chord not certified")
        xs.append(x)
        ys.append(y)
    lo, hi = max(x[0] for x in xs), min(x[-1] for x in xs)
    if lo > 1e-6 or hi < -1e-6:
        raise Unresolved("30 degree chord not bracketed by both measured flanks")
    grid = np.unique(np.clip(np.r_[0.0, *xs], lo, hi))
    def width(x):
        return np.interp(x, xs[1], ys[1]) - np.interp(x, xs[0], ys[0])
    s = width(grid)
    require(s.min() > EPS, "interrupted or reversed tooth neck")
    if len(grid) > 1:
        ix = np.flatnonzero((np.diff(grid) > 1e-8) & (abs(np.diff(s)) > EPS))
        trial = 2 * h0 - grid[ix] + s[ix] * np.diff(grid)[ix] / np.diff(s)[ix]
        trial = trial[(grid[ix] < trial) & (trial < grid[ix + 1])]
        grid = np.r_[grid, trial]
        s = width(grid)
    use = (s < s0 - EPS) & (grid < h0)
    offsets = np.r_[0.0, grid[use]]
    ss = np.r_[s0, s[use]]
    hh = h0 - offsets
    worst = int(np.argmax(hh / ss**2))
    inner = min(float(norm(p)) for p in cut)
    outer = max(float(norm(p)) for p in cut)
    closest = base - along * dot(base, along)
    if abs(dot(base, along)) <= s0 / 2:
        inner = min(inner, float(norm(closest)))
    return dict(tooth=idx, s_mm=float(ss[worst]), h_mm=float(hh[worst]),
                parallel_offset_mm=float(offsets[worst]), tangent_s_mm=s0, tangent_h_mm=h0,
                h_over_s2=float(hh[worst] / ss[worst]**2),
                tangent_yz_mm=(np.array(cut) + rim.center).tolist(),
                stock_inner_mm=inner, stock_outer_mm=outer)


def bending(solid, rim, radius):
    """Measure every tooth. Return the largest actual h/s², not a mean."""
    data = []
    for i in range(rim.teeth):
        try:
            data.append(_tooth(rim, i, radius))
        except ValueError as exc:
            raise type(exc)(f"tooth {i}: {exc}") from exc
    inner = min(min(rim.tip, rim.root), min(q["stock_inner_mm"] for q in data))
    outer = max(max(rim.tip, rim.root), max(q["stock_outer_mm"] for q in data))
    certify_stock(solid, rim, inner, outer)
    worst = max(data, key=lambda q: q["h_over_s2"])
    return {**worst, "teeth_checked": len(data), "section_chord_mm": 0.0002}

