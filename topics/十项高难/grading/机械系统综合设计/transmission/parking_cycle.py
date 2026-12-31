"""Complete output-phase coverage and approach/retraction geometry.

The angular cells are delimited by all finite contour contact events, including
events against the *swept* follower. No tooth count or sampling pitch is taken
from the submission. Rotational symmetry is used only after matching every
oriented primitive, including the centre and length of every circular trim.
"""

from __future__ import annotations

import cmath
import math
from math import tau
import numpy as np

from .parking_profiles import Curve, EPS, dot, unit, turn, sorted_unique
from .parking_events import roots, blocked, signed_area, _inside, _circle_roots
from .parking_path import ScopeViolation


STROKE_STATIONS = (0., .5 - math.sqrt(3) / 6, .25, .5, .75, .5 + math.sqrt(3) / 6, 1.)


def repeats(segments, center):
    """Largest verified rotational symmetry group of a closed profile."""
    n = len(segments)
    for step in range(1, n // 2 + 1):
        if n % step:
            continue
        k = n // step
        for shift in (step, -step):
            rot = turn(tau / k)
            d = center * (1 - rot)
            for i, s in enumerate(segments):
                q = segments[(i + shift) % n]
                if (
                    abs(s.a * rot + d - q.a) > 1e-9
                    or abs(s.b * rot + d - q.b) > 1e-9
                    or (s.c is None) != (q.c is None)
                    or abs(s.sweep - q.sweep) * max(abs(s.r), 1.0) > 1e-9
                    or (s.c is not None and abs(s.c * rot + d - q.c) > 1e-9)
                ):
                    break
            else:
                return k
    return 1


def _sweep(segments, axis, end):
    """All boundaries of the ruled sweep: endpoints and singular generators."""
    result = list(segments)
    result.extend(s.moved(*axis.transform(end)) for s in segments)
    tips = set()
    for s in segments:
        tips.update(s.ends)
        if axis.center is None:
            if s.c is not None:
                for p in (s.c + 1j * s.r * axis.direction, s.c - 1j * s.r * axis.direction):
                    if s.contains(p):
                        tips.add(p)
        elif s.c is None:
            n = s.normal(s.a)
            p = axis.center + n * dot(s.a - axis.center, n)
            if s.contains(p):
                tips.add(p)
        elif abs(s.c - axis.center) > EPS:
            t = unit(s.c - axis.center) * s.r
            for p in (s.c + t, s.c - t):
                if s.contains(p):
                    tips.add(p)
    for p in sorted(tips, key=lambda z: (z.real, z.imag)):
        q = axis.move(p, end)
        if abs(p - q) > EPS:
            result.append(Curve(p, q, axis.center, end if axis.center is not None else 0.0))
    return tuple(result)


def _radial_events(pair, center, axis, end, external):
    radius = pair.b.radial(center)[int(external)]
    circle = Curve(center + radius, center + radius, center, tau if external else -tau)
    events = roots(pair.a.segments, [circle], axis, 0.0, end)
    return radius, events


def _merge(intervals, tol=1e-11):
    result = []
    for lo, hi in sorted(intervals):
        if result and result[-1][1] + tol >= lo:
            result[-1] = (result[-1][0], max(result[-1][1], hi))
        else:
            result.append((lo, hi))
    return result


def _circular(intervals, period):
    items = []
    for lo, hi in intervals:
        if hi - lo >= period - 1e-11:
            return [(0.0, period)]
        shift = math.floor(lo / period) * period
        a, b = lo - shift, hi - shift
        if b > period:
            items.extend([(a, period), (0.0, b - period)])
        else:
            items.append((a, b))
    return _merge(items)


def _radial_arcs(segments, center, radius, external, velocity=None):
    """Polar intervals attaining the extreme radius, including isolated tips."""
    sign = 1 if external else -1
    intervals = []
    for s in segments:
        if s.c is not None and abs(s.c - center) < EPS and abs(abs(s.r) - radius) < EPS:
            if math.copysign(1.0, s.r) != (sign if velocity is None else -sign):
                continue
            phi = cmath.phase(s.a - center)
            left_bound, right_bound = sorted((phi, phi + s.sweep))
            if velocity is None:
                intervals.append((left_bound, right_bound))
                continue
            # The normal component of a rigid motion on a concentric arc
            # is a sinusoid. Split at all zeroes, not at a fixed phase grid.
            v = velocity(center)
            cuts = [left_bound, right_bound]
            for u in _circle_roots(v.real, v.imag, 0.0):
                u += tau * math.ceil((left_bound - u) / tau)
                if left_bound < u < right_bound:
                    cuts.append(u)
            cuts.sort()
            for i, j in zip(cuts, cuts[1:]):
                n = sign * turn((i + j) / 2)
                if dot(v, n) < -1e-10:
                    intervals.append((i, j))
            continue
        pts = list(s.ends)
        if s.c is None:
            n = s.normal(s.a)
            p = center + n * dot(s.a - center, n)
            if s.contains(p):
                pts.append(p)
        elif abs(s.c - center) > EPS:
            v = s.r * unit(s.c - center)
            pts.extend(z for z in (s.c + v, s.c - v) if s.contains(z))
        for p in pts:
            if abs(abs(p - center) - radius) > EPS:
                continue
            n = unit(p - center) * sign
            if velocity is None or dot(n, velocity(p)) < -1e-10:
                angle = cmath.phase(p - center)
                intervals.append((angle, angle))
    return intervals


def _crest_intervals(pair, center, radius, axis, pos, end, external):
    moving = _radial_arcs(
        pair.a.at(axis, pos),
        center,
        radius,
        external,
        lambda p: math.copysign(1.0, end) * axis.speed(p),
    )
    fixed = _radial_arcs(pair.b.segments, center, radius, external)
    return [(a - d, b - c) for a, b in moving for c, d in fixed]


def _clear(probes, theta, output_axis):
    transform = output_axis.transform(-theta)
    for boundary, wheel, external in probes:
        moving = tuple(s.moved(*transform) for s in boundary)
        if blocked(moving, wheel, external):
            return False
    return True


class Cycle:
    """One continuous connection from q=0 to every admissible lock pocket."""

    def __init__(self, m):
        self.m = m
        axis = m.axes[m.lock]
        output = m.axes[m.output]
        center = output.center
        end = m.lock_pos(m.U)
        self.repeats = math.gcd(*(repeats(p.b.segments, center) for p in m.locks))
        self.period = tau / self.repeats
        probe, final, events = [], [], [0.0, self.period]
        crest_hits = []
        for p in m.locks:
            wheel = p.b.segments
            external = signed_area(wheel) > 0.0
            if not _inside(center, wheel, True):
                raise ScopeViolation(f"{p.key}: output-lock loop does not surround measured axis")
            sweep = _sweep(p.a.segments, axis, end)
            # A closed ring about the axis cannot hide wholly inside this
            # sweep when the sweep lies in one strict radial half-plane.
            z = unit(sweep[0].a - center)
            for s in sweep:
                q = [s.a, s.b]
                if s.c is not None:
                    lowest = s.c - z * abs(s.r)
                    if s.contains(lowest):
                        q.append(lowest)
                if min(dot(w - center, z) for w in q) <= EPS:
                    raise ScopeViolation(f"{p.key}: sweep encloses more than a radial half-plane")
            probe.append((sweep, wheel, external))
            final.append((p.a.at(axis, end), wheel, external))
            events.extend(roots(wheel, sweep, output, 0.0, self.period))
            radius, hits = _radial_events(p, center, axis, end, external)
            for pos in hits:
                u = m.u(pos)
                if u > EPS:
                    crest_hits.append((u, p, pos, radius, external))
        if not crest_hits:
            raise ValueError("fully advanced lock cannot reach output teeth")
        self.crest = min(x[0] for x in crest_hits)
        if self.crest >= m.U - EPS:
            raise ValueError("only tip contact at full advance, no locking pocket")
        phase_cover = []
        for u, p, pos, radius, external in crest_hits:
            if abs(u - self.crest) < 1e-7:
                phase_cover.extend(_crest_intervals(p, center, radius, axis, pos, end, external))
        self.coverage = _circular(phase_cover, self.period)
        events.extend(u for segment in self.coverage for u in segment)
        cuts = sorted_unique(events, 2.0e-11)
        self.events = cuts
        windows = []
        blocked_cells = []
        self.missing = []
        for left_bound, right_bound in zip(cuts, cuts[1:]):
            theta = (left_bound + right_bound) / 2
            if _clear(final, theta, output):
                if not _clear(probe, theta, output):
                    raise ValueError(
                        f"obstruction before a possible pocket on [{left_bound:.10g},{right_bound:.10g}] rad"
                    )
                windows.append((left_bound, right_bound))
            else:
                blocked_cells.append((left_bound, right_bound))
                if not any(a <= theta <= b for a, b in self.coverage):
                    self.missing.append((left_bound, right_bound))
        # Isolated exact lock positions also count. They can occur between
        # two blocked cells when the permitted backlash is exactly zero.
        for i, t in enumerate(cuts[:-1]):
            if not any(
                left_bound - 1e-11 <= t <= right_bound + 1e-11
                for left_bound, right_bound in windows
            ) and _clear(final, t, output):
                if not _clear(probe, t, output):
                    raise ValueError(f"disconnected exact lock at {t:.10g} rad")
                windows.append((t, t))
        windows = _merge(windows)
        if not windows or not blocked_cells:
            raise ValueError("no pair of geometric flanks bounds a locking position")
        if len(windows) > 1 and windows[0][0] < 1e-11 and windows[-1][1] >= self.period - 2e-11:
            windows = [(windows[-1][0] - self.period, windows[0][1]), *windows[1:-1]]
        self.windows = windows
        self.play = max(b - a for a, b in windows)
        self.blocked = [
            (
                w[1],
                (
                    windows[(i + 1) % len(windows)][0]
                    + (self.period if i == len(windows) - 1 else 0.0)
                ),
            )
            for i, w in enumerate(windows)
        ]
        self.delay = max(b - a for a, b in self.blocked)
        self.paths = []
        self.loaded = []
        self.top = []
        self.drop = []
        self.cells = []
        self.extra_paths = []
        self.boundary_values = []
        self.cap_paths = {}

    def enter(self):
        m = self.m
        if self.missing:
            from .parking_cells import certify

            certify(self)
        self.top = m.blocked_path(self.crest)
        self.drop = m.escape(self.crest)
        if np.max(abs(self.top[-1].at(m.Q) - self.drop[0].at(self.crest))) > EPS:
            raise ValueError("top-to-pocket branch is discontinuous")
        if np.max(abs(self.drop[-1].at(m.U) - m.free[-1].at(m.Q))) > EPS:
            raise ValueError("spring release does not reach the free lock position")
        # Actual movement at the stationary flanks is checked at all the
        # transition events of the swept profile, not just at a family centre.
        for a, b in self.windows:
            for angle in (a, b):
                self._verify_shoulder(angle)

    def _verify_shoulder(self, angle):
        m = self.m
        axis = m.axes[m.lock]
        end = m.lock_pos(m.U)
        for pair in m.locks:
            wb = pair.b.at(m.axes[m.output], angle)
            if blocked(_sweep(pair.a.segments, axis, end), wb, signed_area(wb) > 0):
                raise ValueError(f"{pair.key}: contact-edge insertion blocked at {angle:.10g} rad")

    def positions(self, x, theta):
        result = self.m.positions(x)
        result[self.m.output] = float(theta)
        return result

    def endpoints(self, positive):
        return [(window[int(positive)], self.m.free) for window in self.windows]

    def selected(self):
        return self.positions(self.m.free[-1].at(self.m.Q), sum(self.windows[0]) / 2)

    def ranges(self):
        m = self.m
        all_poses = [
            m.positions(x)
            for p in (*m.free, *self.top, *self.drop, *self.extra_paths)
            for x in p.ends
        ]
        return {n: [min(v[n] for v in all_poses), max(v[n] for v in all_poses)] for n in m.names}

    @staticmethod
    def stations(lo, hi):
        return [lo, *(lo + (hi - lo) * j / 4 for j in (1, 2, 3)), hi] if hi > lo else [lo]

    @staticmethod
    def row(a, b, stage, **details):
        return dict(a=a, b=b, linear=True, err={}, stage=stage, **details)

    def segment(self, x, y, start, end, stage, angle=None, **details):
        """Preserve a single mechanism coordinate, including through a roller.

        An affine stroke can be swept as one row. For nonlinear motion give
        the 3D checker the actual poses, retaining the end-to-end travel only
        to distinguish moving pairs from a rigid assembly at a station.
        """
        a, b = self.positions(x, start), self.positions(y, end)
        if angle is None and not self.m.error(x, y):
            yield self.row(a, b, stage, **details)
            return
        sweep = (a, b)
        for u in STROKE_STATIONS:
            pos = x + u * (y - x)
            theta = angle(pos) if angle else start + u * (end - start)
            pose = self.positions(pos, theta)
            yield self.row(pose, pose, stage, sweep=sweep, **details)

    def approach(self, path, theta):
        for piece in path:
            self.paths.extend(self.segment(*piece.ends, theta, theta, "enter"))

    def release(self, path, theta, side):
        for piece in reversed(path):
            self.paths.extend(self.segment(*reversed(piece.ends), theta, theta, "release", side=side))

    def cap_path(self, theta):
        """Actual support at this phase; the energy cells are not poses."""
        if not self.cells:
            return self.top
        from .parking_cells import support_height

        phase = theta % self.period
        height = next((v for t, v in self.boundary_values
                       if abs(math.remainder(phase - t, self.period)) < 2.e-11), None)
        if height is None:
            for previous, route in self.cap_paths.items():
                if abs(math.remainder(previous - phase, self.period)) < 2.e-11:
                    return route
            height = support_height(self, phase)
        if abs(height - self.crest) <= EPS:
            return self.top
        if phase not in self.cap_paths:
            self.cap_paths[phase] = self.m.blocked_path(height)
        return self.cap_paths[phase]

    def top_stations(self, lo, hi, extra, route):
        """Move along a changing crest without combining independent ranges."""
        angles = sorted_unique([*self.stations(lo, hi), *extra], 2.e-11)
        poses = []
        for theta in angles:
            path = route(theta)
            self.approach(path, theta)
            poses.append(self.positions(path[-1].at(self.m.Q), theta))
        for a, b in zip(poses, poses[1:]):
            for pose in (a, b):
                self.paths.append(self.row(pose, pose, "top", sweep=(a, b)))

    def emit_paths(self):
        m = self.m
        self.paths = []
        # Keep absolute phase, including both sides of the seam. A neutral
        # output revolution need not be a revolution for the other bodies.
        n = len(self.windows)
        for k in range(-1, self.repeats + 1):
            offset = k * self.period
            for i, (window, blocked) in enumerate(zip(self.windows, self.blocked)):
                left, right = (v + offset for v in window)
                t, s = (v + offset for v in blocked)
                previous = self.windows[(i - 1) % n][1] + offset - (self.period if not i else 0.)
                if s < 0.0 or previous > tau:
                    continue
                if right >= 0.0 and left <= tau:
                    for theta in self.stations(max(left, 0.), min(right, tau)):
                        self.approach(m.free, theta)
                x = m.free[-1].at(m.Q)
                self.paths.extend(self.segment(x, x, left, right, "lock"))
                for side, theta in zip((-1, 1), (left, right)):
                    self.release(m.free, theta, side)
                if s < 0.0 or t > tau:
                    continue
                lo, hi = max(t, 0.), min(s, tau)
                if self.cells:
                    extra = [u + offset for u, _ in self.boundary_values if lo < u + offset < hi]
                    # At the exact opening both the departing crest and the
                    # pocket are tested; the latter has its own approach.
                    self.top_stations(lo, hi, extra, lambda th: self.top
                                      if th in (t, s) else self.cap_path(th))
                else:
                    for theta in self.stations(lo, hi):
                        self.approach(self.top, theta)
                    y = self.top[-1].at(m.Q)
                    self.paths.extend(self.segment(y, y, t, s, "top"))
                for theta in (t, s):
                    for p in self.drop:
                        self.paths.extend(self.segment(*p.ends, theta, theta, "drop"))
        return self.paths
