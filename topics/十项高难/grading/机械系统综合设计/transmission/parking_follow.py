"""Loaded withdrawal with a moving output contact.

A follower tip or a circular centre against a moving line/circle gives an
analytic scalar rotation equation. A change of branch can occur only at a
finite trim, an endpoint normal-cone boundary, a radial tangency, a second
simultaneous support, or an end of the angular search sector. The first three
are resolved by eliminating the output angle and intersecting a point path
with a circle or a support-height equation. A contact cell is used only if a
single admissible load-facing branch remains on its entire open interval.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
from math import ceil, tau

import numpy as np

from .parking_profiles import EPS, dot, cross, unit, xyz, sorted_unique
from .parking_events import (
    _boxes_touch,
    _circle_roots,
    _line_circle,
    _on,
    _swept_box,
    blocked,
    patches,
    roots,
    signed_area,
)
from .parking_path import ScopeViolation, Unresolved
from .parking_balance import Contact, _vector, _friction


@dataclass(frozen=True, slots=True)
class Feature:
    index: int
    point: complex
    radius: float | None
    normal: complex | None
    trims: tuple
    incident: tuple

    @property
    def flat(self):
        return self.radius is None


def _features(segments):
    corners = []
    for i, s in enumerate(segments):
        trims = tuple((p, s.normal(p)) for p in s.ends)
        if s.c is None:
            yield Feature(i, s.a, None, s.normal(s.a), trims, ())
        else:
            yield Feature(i, s.c, s.r, None, trims, ())
        for p in s.ends:
            if not any(abs(p - q) < EPS for _, q in corners):
                corners.append((i, p))
    for i, p in corners:
        incident = tuple(s for s in segments if any(abs(p - z) < EPS for z in s.ends))
        limits = tuple((p, n) for s in incident for n in (s.normal(p), -s.normal(p)))
        yield Feature(i, p, 0.0, None, limits, incident)


def _periodic(roots, lo, hi):
    for t in roots:
        t += tau * ceil((lo - t - 1.0e-11) / tau)
        while t <= hi + 1.0e-11:
            yield min(hi, max(lo, t))
            t += tau


def _radius(p, r, axis, origin, lo, hi):
    if axis.center is None:
        return [t for t in _line_circle(p, axis.direction, origin, r) if lo < t < hi]
    a, b = p - axis.center, origin - axis.center
    return _periodic(
        _circle_roots(dot(a, b), cross(a, b), 0.5 * (abs(a) ** 2 + abs(b) ** 2 - r * r)), lo, hi
    )


def _height(p, n, h, axis, origin, lo, hi):
    if axis.center is None:
        v = dot(axis.direction, n)
        if abs(v) > 1.0e-13:
            t = (h - dot(p - origin, n)) / v
            if lo < t < hi:
                yield t
    else:
        v = axis.center - origin
        yield from _periodic(
            _circle_roots(dot(v, n), cross(n, v), h - dot(p - axis.center, n)), lo, hi
        )


def _changes(a, b, axis, origin, lo, hi):
    """Critical follower positions, with the freely rotating output eliminated."""

    def radial(p, r):
        return _radius(p, r, axis, origin, lo, hi)

    if a.flat:
        if b.flat:
            return
        for sign in (-1, 1):
            yield from _height(
                a.point, a.normal, sign * abs(b.point - origin) - b.radius, axis, origin, lo, hi
            )
    elif b.flat:
        yield from radial(a.point, abs(dot(b.point - origin, b.normal) + a.radius))
    else:
        r = abs(a.radius + b.radius)
        for sign in (-1, 1):
            yield from radial(a.point, abs(abs(b.point - origin) + sign * r))
    for p, n in a.trims:
        if b.flat:
            yield from _height(p, n, -dot(b.point - origin, b.normal), axis, origin, lo, hi)
        else:
            yield from radial(p + n * b.radius, abs(b.point - origin))
    for p, n in b.trims:
        if a.flat:
            yield from _height(a.point, a.normal, -dot(p - origin, n), axis, origin, lo, hi)
        else:
            yield from radial(a.point, abs(p + n * a.radius - origin))


def _valid(feature, profile, p, n, rotation, offset):
    local = (p - offset) / rotation
    if feature.incident:
        return all(_on(edge, local, n / rotation) for edge in feature.incident)
    return profile.segments[feature.index].contains(local)


@dataclass(frozen=True, slots=True)
class State:
    theta: float
    p: complex
    n: complex
    lever: float


@dataclass(frozen=True, slots=True)
class Root:
    a: Feature
    b: Feature
    follower: object
    output: object
    pair: object
    theta0: float
    theta1: float
    sign: int

    def states(self, pos, validate=True):
        a, b = self.a, self.b
        ra, ta = self.follower.transform(pos)
        u = a.point * ra + ta
        output_axis = self.output.center
        x = u - output_axis
        y = b.point - output_axis
        if a.flat:
            na = ra * a.normal
            z = _circle_roots(dot(y, na), cross(y, na), dot(x, na) + b.radius)
        elif b.flat:
            z = _circle_roots(dot(x, b.normal), cross(b.normal, x), dot(y, b.normal) + a.radius)
        else:
            d = a.radius + b.radius
            if abs(d) < EPS:
                return
            z = _circle_roots(dot(y, x), cross(y, x), 0.5 * (abs(x) ** 2 + abs(y) ** 2 - d * d))
        for theta in _periodic(z, self.theta0, self.theta1):
            rb, tb = self.output.transform(theta)
            v = b.point * rb + tb
            if a.flat:
                normal = -ra * a.normal
                p = v + normal * b.radius
            elif b.flat:
                normal = rb * b.normal
                p = u - normal * a.radius
            else:
                normal = unit((u - v) / (a.radius + b.radius))
                p = u - normal * a.radius
            lever = cross(p - output_axis, normal)
            if lever * self.sign <= 1.0e-9:
                continue
            if validate and (
                not _valid(a, self.pair.a, p, normal, ra, ta)
                or not _valid(b, self.pair.b, p, -normal, rb, tb)
            ):
                continue
            yield State(float(theta), p, normal, lever)

    def at(self, pos):
        found = list(self.states(pos, False))
        if len(found) != 1:
            raise Unresolved(f"{self.pair.key}: ambiguous rolling support at follower {pos:.11g}")
        return found[0]

    def reaction(self, pos, velocity, mu):
        s = self.at(pos)
        vf = self.follower.speed(s.p) * velocity
        omega = dot(vf, s.n) / s.lever
        slip = dot(vf - omega * self.output.speed(s.p), 1j * s.n)
        pair = self.pair
        contact = Contact(
            pair.key,
            "park_lock",
            pair.a.part,
            pair.b.part,
            np.asarray(xyz(pair.x, s.p)),
            _vector(s.n),
            _vector(1j * s.n),
            _friction(mu, slip),
            0.0,
            pair.lo,
            pair.hi,
            (self.a.index, self.b.index),
        )
        return s, contact

    def enclosure(self, s, variation):
        """Implicit-function bound over the whole parameter interval.

        The derivative denominator is the normal's output moment arm. Bound
        the normal and point deviations first, then verify that the maximum
        integrated angular speed fits *strictly inside* the proposed tube.
        """
        a, b = self.a, self.b
        F, output_axis = self.follower, self.output.center
        if variation < 1.0e-14:
            return (0.0, 0.0, 0.0)
        if F.center is None:
            da = variation
        elif not a.flat:
            da = variation * abs(a.point - F.center)
        else:
            da = variation * abs(s.p - F.center)
        dtheta = max(1e-13, 1.25 * da / abs(s.lever))
        for _ in range(8):
            db = dtheta * abs(b.point - output_axis)
            if a.flat:
                dn = 0.0 if F.center is None else variation
                dp = db + abs(b.radius) * dn
                da = variation if F.center is None else variation * (abs(s.p - F.center) + dp)
            elif b.flat:
                dn = dtheta
                dp = da + abs(a.radius) * dn
            else:
                dn = (da + db) / abs(a.radius + b.radius)
                dp = min(da + abs(a.radius) * dn, db + abs(b.radius) * dn)
            lower = abs(s.lever) - dp - abs(s.p - output_axis) * dn
            if lower <= 1.0e-9:
                return None
            required = da / lower
            if required <= dtheta:
                # slip = -dot(p-output_axis,v_f)/lever. Its sign cannot change while
                # the following linear functional excludes zero.
                d = F.direction if F.center is None else 1j * (output_axis - F.center)
                if abs(dot(s.p - output_axis, d)) <= abs(d) * dp + 1.0e-10:
                    return None
                return dp, dn, dtheta
            dtheta = required * 1.125
        return None


def needs_follow(m, theta, x):
    """Conformal stationary flanks remain in the simpler invariant solver."""
    pose = m.positions(x)
    for pair in m.locks:
        axis = m.axes[pair.a.body]
        f = pair.a.at(axis, pose[pair.a.body])
        b = pair.b.at(m.axes[m.output], theta)
        for p in patches(f, b):
            edge = f[p.i]
            if axis.center is not None:
                if edge.c is None or abs(edge.c - axis.center) > EPS:
                    return True
            elif edge.c is not None or abs(dot(edge.normal(edge.a), axis.direction)) > 1.0e-9:
                return True
    return False


def _barrier(cycle, theta, sign):
    """A fixed angle obstructed until the final radial disengagement."""
    m = cycle.m
    F = m.axes[m.lock]
    output_axis = m.axes[m.output]
    first, last = sorted((m.lock_pos(m.U), m.lock_pos(cycle.crest)))
    candidates = []
    for lo, hi in cycle.coverage:
        if hi - lo <= 1.0e-11:
            continue
        for u in (0.05, 0.5, 0.95):
            d = (sign * (lo + (hi - lo) * u - theta)) % cycle.period
            if d > 1e-10:
                candidates.append(d)
    for d in sorted(candidates):
        angle = theta + sign * d
        cuts = [first, last]
        pairs = []
        for pair in m.locks:
            b = pair.b.at(output_axis, angle)
            cuts.extend(roots(pair.a.segments, b, F, first, last))
            pairs.append((pair.a, b, signed_area(b) > 0))
        cuts = sorted_unique(cuts, 1.0e-10)
        if all(
            any(blocked(a.at(F, (x + y) / 2), b, external) for a, b, external in pairs)
            for x, y in zip(cuts, cuts[1:])
        ):
            return angle
    raise ScopeViolation(f"no persistent loaded angular boundary near output {theta:.11g}")


def _leading(active, m, lo, hi, sign, previous):
    """Separate competing supports by angular distance or one-sided slope.

    At breakaway from a conformal patch, both endpoints have the same
    output angle. The smaller forward derivative is the active unilateral
    bound. An interval enclosure must separate the two rates throughout
    the cell before this reduces the candidate set.
    """
    first, last = m.lock_pos(hi), m.lock_pos(lo)
    mid = m.lock_pos((lo + hi) / 2)
    direction = math.copysign(1.0, last - first)
    bounds = []
    for root, s in active:
        tube = root.enclosure(s, max(abs(first - mid), abs(last - mid)))
        if tube is None:
            return active
        dp, dn, da = tube
        F = root.follower
        v = F.speed(s.p) * direction
        slope = sign * dot(v, s.n) / s.lever
        dl = dp + abs(s.p - root.output.center) * dn
        dg = abs(v) * dn + (dp if F.center is not None else 0.0)
        error = (dg + abs(slope) * dl) / (abs(s.lever) - dl)
        initial = sign * (root.at(first).theta - previous)
        bounds.append((sign * s.theta, da, initial, slope - error, slope + error))
    for j, (v, d, start, _, high) in enumerate(bounds):
        if all(
            k == j or v + d < w - r or (start <= t + 2.0e-11 and high < low)
            for k, (w, r, t, low, _) in enumerate(bounds)
        ):
            return [active[j]]
    return active


class Follow:
    """An ordered list of exact moving contact supports for one torque sign."""

    def __init__(self, m, cycle, theta, torque, path):
        if hasattr(cycle, "units"):
            raise ScopeViolation("simultaneously moving output contact on independent pawls")
        self.m = m
        self.start = theta
        self.sign = 1 if torque > 0 else -1
        self.modes = []
        a0, a1 = sorted((m.lock_pos(m.U), m.lock_pos(cycle.crest)))
        output_axis = m.axes[m.output]
        F = m.axes[m.lock]
        limit = _barrier(cycle, theta, self.sign)
        lo, hi = sorted((theta, limit))
        cuts = [a0, a1]
        supports = []
        for pair in m.locks:
            for t in (lo, hi):
                cuts.extend(roots(pair.a.segments, pair.b.at(output_axis, t), F, a0, a1))
            left = list(_features(pair.a.segments))
            right = list(_features(pair.b.segments))
            boxA = [_swept_box(e, F, a0, a1) for e in pair.a.segments]
            boxB = [_swept_box(e, output_axis, lo, hi) for e in pair.b.segments]
            for a in left:
                for b in right:
                    if not _boxes_touch(boxA[a.index], boxB[b.index], EPS):
                        continue
                    cuts.extend(_changes(a, b, F, output_axis.center, a0, a1))
                    if (a.flat and b.flat) or (a.radius == 0.0 and b.radius == 0.0):
                        continue
                    supports.append(Root(a, b, F, output_axis, pair, lo, hi, self.sign))
        values = sorted_unique([m.u(phi) for phi in cuts], 5e-8)
        if not values:
            raise Unresolved("no finite withdrawal cells")
        values[0], values[-1] = cycle.crest, m.U
        self.events = values
        previous = theta
        for left_bound, right_bound in reversed(list(zip(values, values[1:]))):
            mid = (left_bound + right_bound) / 2
            pos = m.lock_pos(mid)
            active = []
            for root in supports:
                for state in root.states(pos):
                    if any(
                        abs(state.p - s.p) < EPS and abs(state.n - s.n) < 1.0e-8 for _, s in active
                    ):
                        continue
                    active.append((root, state))
            if len(active) > 1:
                active = _leading(active, m, left_bound, right_bound, self.sign, previous)
            if len(active) != 1:
                raise ScopeViolation(
                    f"{len(active)} load-facing branches between follower travel "
                    f"{left_bound:.10g} and {right_bound:.10g} at {theta:.10g} rad"
                )
            root, state = active[0]
            upper = root.at(m.lock_pos(right_bound))
            lower = root.at(m.lock_pos(left_bound))
            if abs(upper.theta - previous) > 2e-9:
                raise ScopeViolation(
                    f"loaded contact jumps by {upper.theta - previous:.10g} rad "
                    f"at travel {right_bound:.10g}"
                )
            previous = lower.theta
            for pair in m.locks:
                shape = pair.b.at(output_axis, state.theta)
                if blocked(pair.a.at(F, pos), shape, signed_area(shape) > 0):
                    raise ValueError(
                        f"unilateral branch enters material near {state.theta:.11g} rad"
                    )
            if self.modes and self.modes[-1][2] == root:
                self.modes[-1] = (left_bound, self.modes[-1][1], root)
            else:
                self.modes.append((left_bound, right_bound, root))
        self.end = previous
        self.events = sorted_unique([x for a, b, _ in self.modes for x in (a, b)])

    def cuts(self, piece):
        if not piece.moving(-1):
            return []
        return [
            (self.m.sign * u - piece.x[-1]) / piece.v[-1]
            for u in self.events
            if piece.lo + 1e-8 < (self.m.sign * u - piece.x[-1]) / piece.v[-1] < piece.hi - 1e-8
        ]

    def mode(self, piece, mid):
        u = self.m.sign * piece.at(mid)[-1]
        return next(root for lo, hi, root in self.modes if lo - EPS <= u <= hi + EPS)

    def place_paths(self, cycle, path):
        """Evaluate rolling support on the same rod coordinate as every seat.

        Geometry precedes the force test, so exceeding the permitted pull
        cannot truncate the geometric trajectory or erase a real position.
        """
        m = self.m
        rows = m.ctx.park["_paths"]
        output = []
        visited = set()
        for row in rows:
            if row["stage"] != "release" or row["side"] != self.sign:
                output.append(row)
                continue
            start = row["a"][m.output]
            shift = start - self.start
            if abs(math.remainder(shift, cycle.period)) > 1.e-10:
                output.append(row)
                continue
            if start in visited:
                continue
            visited.add(start)
            for piece in reversed(path):
                cuts = sorted_unique([piece.lo, *self.cuts(piece), piece.hi], 1.e-8)
                for lo, hi in reversed(list(zip(cuts, cuts[1:]))):
                    x, y = piece.at(hi), piece.at(lo)
                    if m.sign * piece.at((lo + hi) / 2)[-1] <= cycle.crest + EPS:
                        theta = self.end + shift
                        output.extend(cycle.segment(x, y, theta, theta, "release", side=self.sign))
                        continue
                    mode = self.mode(piece, (lo + hi) / 2)
                    def theta_at(z):
                        return mode.at(m.axial(z[-1])).theta + shift
                    output.extend(cycle.segment(x, y, theta_at(x), theta_at(y),
                                                "release", theta_at, side=self.sign))
        if not visited:
            raise Unresolved("no matching output position for rolling release")
        rows[:] = output
