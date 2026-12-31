"""Analytic contact events of two finite line/arc boundaries.

At a first contact either a vertex is on the other boundary or the two smooth
interiors are tangent. An arc centre therefore travels on an offset support
(line or circle). A slide cuts that locus by a line, a pivot by a circle.
Coaxial arcs and collinear flats use interval overlap, including trim events.
"""

from __future__ import annotations

import cmath
from dataclasses import dataclass
import math
from math import atan2, cos, pi, sin, sqrt, tau

from .parking_profiles import Curve, EPS, FORM, ANGLE, cross, dot, turn, unit, sorted_unique

RAD_EPS = 2.0e-11


def _circle_roots(a, b, value):
    # Solve a*cos(t)+b*sin(t)=value without a sampled-angle search.
    h = math.hypot(a, b)
    if h < 1e-13 or abs(value) > h + 1e-10:
        return ()
    center = atan2(b, a)
    half = math.acos(max(-1.0, min(1.0, value / h)))
    return (center - half, center + half)


def _line_circle(p, v, c, r):
    rel = p - c
    h = dot(v, v)
    if h < 1e-24:
        return ()
    t = -dot(v, rel) / h
    z = r * r - cross(rel, v) ** 2 / h
    if z < -1e-9:
        return ()
    if z <= 0:
        return (t,)
    d = sqrt(z / h)
    return (t - d, t + d)


def _point_roots(p, axis, edge, offset=0.0):
    """Events where the moving point meets the offset *support* of edge."""
    if edge.c is None:
        n = edge.normal(edge.a)
        if axis.center is None:
            v = dot(axis.direction, n)
            return () if abs(v) < 1e-13 else ((dot(edge.a - p, n) + offset) / v,)
        v = p - axis.center
        return _circle_roots(dot(v, n), cross(v, n), dot(edge.a - axis.center, n) + offset)
    c, r = edge.c, edge.r + offset
    if axis.center is None:
        return _line_circle(p, axis.direction, c, r)
    d, z = c - axis.center, p - axis.center
    if abs(r) <= EPS and abs(abs(d) - abs(z)) <= EPS and abs(z) > EPS:
        return (cmath.phase(d / z),)
    return _circle_roots(dot(z, d), cross(z, d), 0.5 * (abs(z) ** 2 + abs(d) ** 2 - r * r))


def _equal_point(p, target, axis):
    if axis.center is None:
        v = axis.direction
        if abs(cross(target - p, v)) > EPS or abs(v) < EPS:
            return ()
        return (dot(target - p, v) / dot(v, v),)
    a, b = p - axis.center, target - axis.center
    if abs(abs(a) - abs(b)) > EPS or abs(a) <= EPS:
        return ()
    return (cmath.phase(b / a),)


def _tips_on(a, axis, b):
    for p in a.ends:
        for t in _point_roots(p, axis, b):
            q = axis.move(p, t)
            if b.contains(q):
                yield t
        # A whole locus can coincide with the support. In that case the
        # point-on-support equation has no isolated roots, but the trims do.
        for q in b.ends:
            yield from _equal_point(p, q, axis)
    if a.c is None:
        return
    for t in _point_roots(a.c, axis, b, a.r):
        c = axis.move(a.c, t)
        if b.c is not None:
            if abs(a.r + b.r) <= EPS:
                if abs(b.c - c) <= EPS:
                    yield t
                continue
            n = (c - b.c) / (a.r + b.r)
        else:
            n = b.normal(c)
        q = c - a.r * n
        if b.contains(q) and a.contains(axis.move(q, -t)):
            yield t


def _box(s):
    pts = [s.a, s.b]
    if s.c is not None:
        for z in (1, 1j, -1, -1j):
            p = s.c + s.r * z
            if s.contains(p):
                pts.append(p)
    return (
        min(p.real for p in pts),
        max(p.real for p in pts),
        min(p.imag for p in pts),
        max(p.imag for p in pts),
    )


def _boxes_touch(a, b, tol):
    return not (a[0] > b[1] + tol or b[0] > a[1] + tol or a[2] > b[3] + tol or b[2] > a[3] + tol)


def _swept_box(s, axis, lo, hi):
    if axis.center is None:
        box = _box(s)
        a, b = lo * axis.direction, hi * axis.direction
        return (
            box[0] + min(a.real, b.real),
            box[1] + max(a.real, b.real),
            box[2] + min(a.imag, b.imag),
            box[3] + max(a.imag, b.imag),
        )
    if hi - lo >= tau:
        r = s.radial(axis.center)[1]
        y, z = axis.center.real, axis.center.imag
        return y - r, y + r, z - r, z + r
    # Arc swept by the bounding box corners. A linear objective on a
    # rigidly transformed box attains its extreme at one of the corners.
    y0, y1, z0, z1 = _box(s)
    boxes = []
    for y in (y0, y1):
        for z in (z0, z1):
            p = complex(y, z)
            if abs(p - axis.center) < EPS:
                boxes.append((y, y, z, z))
            else:
                boxes.append(_box(Curve(axis.move(p, lo), axis.move(p, hi), axis.center, hi - lo)))
    return tuple(fn(b[i] for b in boxes) for i, fn in enumerate((min, max, min, max)))


def roots(a, b, axis, lo, hi, indices=False):
    """All transition positions when a moves relative to b along axis."""
    if hi < lo:
        lo, hi = hi, lo
    if hi - lo < 1e-14:
        return []
    stationary = [_box(s) for s in b]
    values = []
    for i, s in enumerate(a):
        swept = _swept_box(s, axis, lo, hi)
        for j, q in enumerate(b):
            if not _boxes_touch(swept, stationary[j], EPS):
                continue
            if axis.center is not None and hi - lo >= tau - 0.001:
                x1, x2 = s.radial(axis.center)
                y1, y2 = q.radial(axis.center)
                if y1 > x2 + EPS or x1 > y2 + EPS:
                    continue
            v = [*_tips_on(s, axis, q), *(-w for w in _tips_on(q, axis, s))]
            for t in v:
                if axis.center is not None:
                    t += tau * math.ceil((lo - t - RAD_EPS) / tau)
                while t <= hi + RAD_EPS:
                    if t >= lo - RAD_EPS:
                        t1 = min(hi, max(lo, t))
                        values.append((t1, i, j) if indices else t1)
                    if axis.center is None:
                        break
                    t += tau
    if indices:
        return sorted(set(values))
    return sorted_unique(values, RAD_EPS)


@dataclass(frozen=True, slots=True)
class Patch:
    """Contact resultant. n points out of B and gives the force on A."""

    p: complex
    n: complex
    length: float = 0.0
    i: int = 0
    j: int = 0
    span: float = 0.0

    def flipped(self):
        return Patch(self.p, -self.n, self.length, self.j, self.i, self.span)


def _common_arcs(a, b):
    if a.full and b.full:
        # A complete symmetric annulus has no defined resultant normal.
        raise ValueError("fully wrapped contact has no unique pressure direction")
    alpha = cmath.phase(a.a - a.c)
    beta = cmath.phase(b.a - b.c)
    lo, hi = sorted((alpha, alpha + a.sweep))
    x, y = sorted((beta, beta + b.sweep))
    spans = []
    if a.full:
        spans.append((x, y))
    elif b.full:
        spans.append((lo, hi))
    else:
        for k in range(-2, 3):
            left_bound, right_bound = max(lo, x + k * tau), min(hi, y + k * tau)
            if right_bound >= left_bound - RAD_EPS:
                spans.append((left_bound, right_bound))
    return spans


def _conformal(a, b, i, j):
    if a.c is None and b.c is None:
        na, n = a.normal(a.a), b.normal(b.a)
        if abs(na + n) > 2 * sin(ANGLE / 2) + 1e-12:
            return
        t = 1j * n
        left_bound, right_bound = sorted(dot(z - b.a, t) for z in (a.a, a.b))
        left_bound, right_bound = max(left_bound, 0.0), min(right_bound, b.length)
        if right_bound - left_bound <= EPS:
            return
        # Positive separation cannot support pressure. The form tolerance
        # applies only to the length of a patch already touching somewhere.
        g = [dot(z - b.a, n) for z in (a.a, a.b)]
        if min(map(abs, g)) > EPS or max(map(abs, g)) > FORM + 1e-9:
            return
        if abs(na + n) > 1e-8:
            # An actual isolated tilted edge gives a line contact, even if
            # the departure is small over the whole face.
            return
        yield Patch(b.a + t * (left_bound + right_bound) / 2, n, right_bound - left_bound, i, j)
    elif a.c is not None and b.c is not None and abs(a.c - b.c) <= EPS and abs(a.r + b.r) <= EPS:
        for lo, hi in _common_arcs(a, b):
            if (hi - lo) * abs(a.r) <= EPS:
                continue
            h = (hi - lo) / 2
            m = turn((lo + hi) / 2)
            # Integrate |cos(theta)| over the actual interval. First
            # moment = integral cos(theta)*|cos(theta)| ds.
            u = h + sin(h) * cos(h)
            den = 2 * sin(h)
            if h > pi / 2:
                den = 4 - den
                u = pi - u
            p = b.c + abs(b.r) * m * (u / den)
            yield Patch(p, math.copysign(1.0, b.r) * m, abs(b.r) * den, i, j, hi - lo)


def _on(side, p, n):
    """The material at a supporting endpoint must lie on the correct side."""
    ns = side.normal(p)
    if side.full or min(abs(p - side.a), abs(p - side.b)) > EPS:
        return abs(n + ns) < 5e-7
    inward = 1j * ns if abs(p - side.a) < EPS else -1j * ns
    g = dot(inward, n)
    return g > 1e-10 or (abs(g) <= 1e-10 and dot(n, ns) < 0.0)


def _candidates(a, b):
    for p in a.ends:
        if b.contains(p):
            n = b.normal(p)
            if _on(a, p, n):
                yield p, n
    if a.c is None:
        return
    if b.c is None:
        n = b.normal(b.a)
    elif abs(a.r + b.r) > EPS and abs(a.c - b.c) > EPS:
        n = unit((a.c - b.c) / (a.r + b.r))
    else:
        return
    p = a.c - n * a.r
    if a.contains(p) and b.contains(p):
        yield p, n


def patches(a, b):
    """Complete contact intervals and isolated point contacts at one pose."""
    faces, points = [], []
    stationary = [_box(s) for s in b]
    for i, s in enumerate(a):
        box = _box(s)
        for j, q in enumerate(b):
            if not _boxes_touch(box, stationary[j], EPS):
                continue
            area = list(_conformal(s, q, i, j))
            if area:
                faces.extend(area)
            else:
                points.extend(Patch(p, n, 0.0, i, j) for p, n in _candidates(s, q))
                points.extend(Patch(p, -n, 0.0, i, j) for p, n in _candidates(q, s))
    result = list(faces)
    for p in points:
        if any(a[f.i].contains(p.p) and b[f.j].contains(p.p) for f in faces):
            continue
        if any(abs(p.p - f.p) <= EPS and abs(p.n - f.n) < 1e-7 for f in result):
            continue
        result.append(p)
    return result


def _intersections(a, b):
    if a.c is None:
        d = a.b - a.a
        if b.c is None:
            w = b.b - b.a
            h = cross(d, w)
            if abs(h) < 1e-13:
                return
            t = cross(b.a - a.a, w) / h
            if -1e-10 <= t <= 1 + 1e-10:
                p = a.a + d * t
                if b.contains(p):
                    yield p
        else:
            for t in _line_circle(a.a, d, b.c, b.r):
                if -1e-10 <= t <= 1 + 1e-10:
                    p = a.a + d * t
                    if b.contains(p):
                        yield p
    elif b.c is None:
        yield from _intersections(b, a)
    else:
        d = b.c - a.c
        if abs(d) <= EPS:
            return
        r = abs(a.r)
        h = (r * r - b.r * b.r + abs(d) ** 2) / (2 * abs(d))
        if abs(h) > r + EPS:
            return
        v = sqrt(max(0.0, r * r - h * h))
        for p in (a.c + (h + 1j * v) * unit(d), a.c + (h - 1j * v) * unit(d)):
            if a.contains(p) and b.contains(p):
                yield p


def signed_area(loop):
    # Green's formula, including each primitive's circular segment.
    return (
        sum(
            cross(s.a, s.b) + (s.r * s.r * (s.sweep - sin(s.sweep)) if s.c is not None else 0.0)
            for s in loop
        )
        / 2
    )


def _inside(p, loop, external):
    hits = 0
    for s in loop:
        if s.contains(p):
            return False
        if s.c is None:
            if (s.a.imag > p.imag) != (s.b.imag > p.imag):
                t = (p.imag - s.a.imag) / (s.b.imag - s.a.imag)
                hits += s.position(t).real > p.real
        else:
            # Split at horizontal tangencies to keep the endpoint rule
            # identical to the half-open ray crossing on finite segments.
            vals = [0.0, 1.0]
            for z in (s.c + 1j * s.r, s.c - 1j * s.r):
                if s.contains(z):
                    t = s.param(z)
                    if 0 < t < 1:
                        vals.append(t)
            vals.sort()
            for left_bound, right_bound in zip(vals, vals[1:]):
                a, b = s.position(left_bound), s.position(right_bound)
                if (a.imag > p.imag) != (b.imag > p.imag):
                    d = sqrt(max(0.0, s.r * s.r - (p.imag - s.c.imag) ** 2))
                    sign = math.copysign(
                        1.0, (s.position((left_bound + right_bound) / 2) - s.c).real
                    )
                    hits += s.c.real + sign * d > p.real
    return (hits % 2 == 1) == external


def blocked(a, b, external=True):
    """Test an open/closed probe A against a *closed* material boundary B.

    Exact finite intersections split A into cells of constant membership.
    The orientation of B handles internal lock rings too.
    """
    boxes = [_box(s) for s in b]
    for s in a:
        box = _box(s)
        ts = [0.0, 1.0]
        for j, q in enumerate(b):
            if _boxes_touch(box, boxes[j], EPS):
                for p in _intersections(s, q):
                    ts.append(max(0.0, min(1.0, s.param(p))))
                for p in q.ends:
                    if s.contains(p):
                        ts.append(max(0.0, min(1.0, s.param(p))))
        ts = sorted_unique(ts)
        if any(
            _inside(s.position((left_bound + right_bound) / 2), b, external)
            for left_bound, right_bound in zip(ts, ts[1:])
            if (right_bound - left_bound) * s.length > EPS
        ):
            return True
    return False
