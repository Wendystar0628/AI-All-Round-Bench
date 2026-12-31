"""Angular arrangement for independently seated locking fingers.

A pawl that has reached its stop cannot be expelled along a lower-energy
branch. At a new window an unseated finger may fall and add a stop. The
first upper (lower) edge reached in the positive (negative) direction then
bounds the connected travel. In particular, requiring every angular window
to coincide would discard legitimate staggered detents.
"""

from __future__ import annotations

from math import ceil, remainder, tau

from .parking_cycle import _circular
from .parking_path import ScopeViolation
from .parking_profiles import sorted_unique


def _union(intervals, period):
    merged = _circular(intervals, period)
    if len(merged) > 1 and merged[0][0] < 1e-11 and merged[-1][1] >= period - 1e-11:
        merged = [(merged[-1][0] - period, merged[0][1]), *merged[1:-1]]
    return merged


class Arrangement:
    def __init__(self, period, families):
        self.period, self.families = period, families
        all_windows = [pair for group in families for pair in group]
        self.direct = _union(all_windows, period)
        self.blocked = [
            (
                w[1],
                self.direct[(j + 1) % len(self.direct)][0]
                + (period if j == len(self.direct) - 1 else 0.0),
            )
            for j, w in enumerate(self.direct)
        ]
        self.edges = [sorted_unique([w[j] % period for w in all_windows]) for j in (0, 1)]
        self.events = sorted_unique([0.0, period, *self.edges[0], *self.edges[1]], 2.0e-11)
        midpoints = [(a + b) / 2 for a, b in zip(self.events, self.events[1:])]
        self.reachable = []
        self.states = set()
        self.initial = None
        for t in [*midpoints, *self.events[:-1]]:
            active = self.active(t)
            self.states.add(active)
            if not any(active):
                continue
            if self.initial is None or sum(active) > sum(self.initial[1]):
                self.initial = t, active
            lower = t - min(
                (t - edge) % period if abs(t - edge) > 2.0e-11 else 0.0 for edge in self.edges[0]
            )
            upper = t + min(
                (edge - t) % period if abs(t - edge) > 2.0e-11 else 0.0 for edge in self.edges[1]
            )
            if not any(
                abs(lower - a) < 2.0e-11 and abs(upper - b) < 2.0e-11 for a, b in self.reachable
            ):
                self.reachable.append((lower, upper))
        if not self.reachable:
            raise ValueError("no reachable locking mode on the output circumference")
        self.play = max(b - a for a, b in self.reachable)
        self.delay = max(b - a for a, b in self.blocked)
        self.partial = any(any(state) and not all(state) for state in self.states)

    def active(self, angle):
        tick = angle % self.period
        return tuple(
            any(
                a - 2.0e-11 <= tick + j * self.period <= b + 2.0e-11
                for a, b in family
                for j in (-1, 0, 1)
            )
            for family in self.families
        )

    def configure(self, cycle, compose):
        self.routes = {}
        m = cycle.m
        if self.partial and any(c.cells for c in cycle.units):
            # The inactive pawl can vary its stored energy while another
            # pawl is seated. A varying cap is harmless if its variation
            # never overlaps a *different* pawl's angular window.
            for i, c in enumerate(cycle.units):
                if not c.cells:
                    continue
                for t in range(round(self.period / c.period)):
                    for a, b in c.missing:
                        a, b = a + t * c.period, b + t * c.period
                        if any(
                            min(v + j * self.period, b) > max(u + j * self.period, a) + 2e-11
                            for k, group in enumerate(self.families)
                            if k != i
                            for u, v in group
                            for j in (-1, 0, 1)
                        ):
                            raise ScopeViolation(
                                f"{c.m.lock}: variable unseated lift overlaps an active "
                                f"pawl on [{a:.9g},{b:.9g}] rad"
                            )
        for state in self.states:
            self.routes[state] = compose(
                m, [c.m.free if seated else c.top for seated, c in zip(state, cycle.units)]
            )
        self.release = []
        for side in (0, 1):
            cases = []
            for angle in self.edges[side]:
                state = self.active(angle)
                cases.append((angle, self.routes[state]))
            self.release.append(cases)

    def selected(self, cycle):
        angle, state = self.initial
        return cycle.positions(self.routes[state][-1].at(cycle.m.Q), angle)

    def paths(self, cycle):
        m = cycle.m
        cycle.paths = []

        all_events = sorted_unique(
            [t + k * self.period for t in self.events for k in range(-1, cycle.repeats + 1)],
            2.0e-11,
        )
        # Cover the seam on the unwrapped motion law and the adjacent stop
        # that can be reached starting exactly at either limiting phase.
        lo_limit = max(t for t in all_events if t < -1.0e-11)
        hi_limit = min(t for t in all_events if t > tau + 1.0e-11)
        for lo, hi in zip(all_events, all_events[1:]):
            if hi <= lo_limit + 1e-11 or lo >= hi_limit - 1e-11:
                continue
            state = self.active((lo + hi) / 2)
            path = self.routes[state]
            a, b = max(0.0, lo), min(tau, hi)
            if not any(state) and cycle.cells and a < b - 1e-12:
                extra = []
                for child in cycle.units:
                    for tick, _ in child.boundary_values:
                        t = tick + child.period * ceil((a - tick) / child.period)
                        while t < b - 2.e-11:
                            if t > a + 2.e-11:
                                extra.append(t)
                            t += child.period
                def cap(theta):
                    if theta in (lo, hi) and any(self.active(theta)):
                        return path
                    return cycle.crest_path(theta)
                cycle.top_stations(a, b, extra, cap)
            else:
                if a < b - 1e-12:
                    for t in cycle.stations(a, b):
                        cycle.approach(path, t)
                at = path[-1].at(m.Q)
                stage = "lock" if any(state) else "top"
                cycle.paths.extend(cycle.segment(at, at, lo, hi, stage))
            for t in (lo, hi):
                exact = self.active(t)
                if state != exact:
                    for piece in cycle.dropping(state, exact):
                        cycle.paths.extend(cycle.segment(*piece.ends, t, t, "drop"))
        for t in all_events:
            if t < lo_limit - 1.0e-11 or t > hi_limit + 1.0e-11:
                continue
            state = self.active(t)
            if any(state):
                # A zero-width angular cell has its own directly reachable
                # insertion path, even if neither neighbouring cell does.
                cycle.approach(self.routes[state], t)
                for side, edges in zip((-1, 1), self.edges):
                    if any(abs(remainder(t - e, self.period)) <= 2.e-11 for e in edges):
                        cycle.release(self.routes[state], t, side)
        return cycle.paths
