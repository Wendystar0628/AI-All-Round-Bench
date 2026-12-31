"""Independent followers of one actuator reacting on the same output.

Kinematics can be factored by deleting the commanded rod, frame and output.
The force problem cannot: the reactions at a shared rod or output are solved
simultaneously including all contact points and the complete 3D guide wrench.
"""

from __future__ import annotations

from math import gcd, tau
import numpy as np

from .parking_cycle import Cycle, _circular
from .parking_path import Linear, Mechanism, Piece, ScopeViolation
from .parking_profiles import sorted_unique
from .parking_stagger import Arrangement


def _branches(ctx, axes, rod, output, locks, pairs, springs):
    boundaries = {ctx.base, rod, output}
    nodes = set(axes) - boundaries
    adj = {k: set() for k in nodes}
    links = [{p.a.body, p.b.body} - boundaries for p in pairs]
    mounts = {k: {ctx.body_of[p] for p in s["parts"]} - boundaries for k, s in springs.items()}
    for link in [*links, *mounts.values()]:
        if len(link) > 1:
            a, b = sorted(link)
            adj[a].add(b)
            adj[b].add(a)
    components = []
    while nodes:
        seed = min(nodes)
        group = {seed}
        active = [seed]
        while active:
            for k in sorted(adj[active.pop()] - group):
                group.add(k)
                active.append(k)
        nodes -= group
        components.append(group)
    groups = [s for s in components if s & locks]
    if len(groups) != len(locks):
        raise ScopeViolation("coupled locking coordinates share a movable intermediate member")
    for s in components:
        if not s & locks:
            groups[0].update(s)
    for i, group in enumerate(groups):

        def belongs(link):
            return bool(link & group) if link else i == 0

        sub = [p for p, link in zip(pairs, links) if belongs(link)]
        pk = {k: s for k, s in springs.items() if belongs(mounts[k])}
        ax = {k: v for k, v in axes.items() if k in group | boundaries}
        yield Mechanism(ctx, ax, rod, next(iter(group & locks)), output, sub, pk)


def _compose(m, paths):
    """Merge simultaneous affine paths in their actual common parameter."""
    events = sorted_unique([t for pp in paths for p in pp for t in (p.lo, p.hi)], 1e-9)
    result = []
    for a, b in zip(events, events[1:]):
        x, v = np.zeros(m.n), np.zeros(m.n)
        for indices, pp in zip(m.gather, paths):
            mid = (a + b) / 2
            p = next(p for p in pp if p.lo <= mid <= p.hi)
            x[indices] = p.x
            v[indices] = p.v
        result.append(Piece(a, b, x, v))
    return result


class Parallel:
    def __init__(self, ctx, axes, rod, locks, output, pairs, springs):
        self.ctx, self.axes, self.rod, self.output, self.base = ctx, axes, rod, output, ctx.base
        self.Q = ctx.park["rod_mm"]
        self.all_pairs = pairs
        self.springs = springs
        self.names = (rod, *sorted(set(axes) - {rod, ctx.base, output}))
        self.index = {n: j for j, n in enumerate(self.names)}
        self.n = len(self.names)
        self.units = list(_branches(ctx, axes, rod, output, set(locks), pairs, springs))
        self.gather = [[self.index[n] for n in unit.names] for unit in self.units]
        self.constraints = []
        self.lengths = {}
        self.pairs = []
        self.cams = []
        self.locks = []
        for unit, ids in zip(self.units, self.gather):

            def extend(linear):
                d = np.zeros(self.n)
                d[ids] = linear.a
                return Linear(d, linear.b, linear.source)

            self.lengths.update({k: extend(w) for k, w in unit.lengths.items()})
            self.constraints.extend(extend(a) for a in unit.constraints)
            self.pairs.extend(unit.pairs)
            self.cams.extend(unit.cams)
            self.locks.extend(unit.locks)
        self.free = _compose(self, [unit.free for unit in self.units])

    def positions(self, x):
        out = {}
        for unit, ids in zip(self.units, self.gather):
            out.update(unit.positions(x[ids]))
        return out

    def velocity(self, x, v):
        out = {}
        for unit, ids in zip(self.units, self.gather):
            out.update(unit.velocity(x[ids], v[ids]))
        return out

    def error(self, x0, x1):
        result = {}
        for unit, ids in zip(self.units, self.gather):
            result.update(unit.error(x0[ids], x1[ids]))
        return result


def _family(child, period):
    times = round(period / child.period)
    intervals = _circular(
        [
            (left_bound + j * child.period, right_bound + j * child.period)
            for left_bound, right_bound in child.windows
            for j in range(times)
        ],
        period,
    )
    if len(intervals) > 1 and intervals[0][0] < 1e-10 and intervals[-1][1] > period - 1e-10:
        intervals = [(intervals[-1][0] - period, intervals[0][1]), *intervals[1:-1]]
    return intervals


class Collective(Cycle):
    def __init__(self, m):
        self.m = m
        self.units = [Cycle(unit) for unit in m.units]
        self.repeats = gcd(*(child.repeats for child in self.units))
        self.period = tau / self.repeats
        self.arrange = Arrangement(self.period, [_family(c, self.period) for c in self.units])
        self.windows = self.arrange.reachable
        self.blocked = self.arrange.blocked
        self.play, self.delay = self.arrange.play, self.arrange.delay
        self.events = sorted_unique(
            [
                t + j * child.period
                for child in self.units
                for t in child.events
                for j in range(round(self.period / child.period))
            ]
        )
        self.paths, self.top, self.drop, self.extra_paths = [], [], [], []
        self.cells, self.boundary_values = [], []

    def enter(self):
        for c in self.units:
            c.enter()
        self.arrange.configure(self, _compose)
        self.top = _compose(self.m, [c.top for c in self.units])

        self.drop = self.dropping([False] * len(self.units), [True] * len(self.units))
        # Include every branch's two-parameter cells when evaluating pilot
        # and guide travel. At fixed q the branches are independent.
        for child, ids in zip(self.units, self.m.gather):
            for p in child.extra_paths:
                ends = []
                for state in p.ends:
                    q = state[0]
                    shared = next(
                        piece for piece in self.m.free if piece.lo - 1e-9 <= q <= piece.hi + 1e-9
                    )
                    x = shared.at(q)
                    x[ids] = state
                    ends.append(x)
                self.extra_paths.append(Piece(0.0, 1.0, ends[0], ends[1] - ends[0]))
            self.cells.extend(child.cells)
            self.boundary_values.extend(child.boundary_values)

    def dropping(self, before, after):
        """Falling branches share progress, all other branches stay seated."""
        paths = []
        for child, old, new in zip(self.units, before, after):
            if old == new:
                q = child.m.Q
                x = (child.m.free if old else child.top)[-1].at(q)
                paths.append([Piece(0., 1., x, np.zeros_like(x))])
            else:
                start = child.crest
                travel = child.m.U - start
                paths.append([
                    Piece((p.lo - start) / travel, (p.hi - start) / travel,
                          p.at(start), travel * p.v)
                    for p in child.drop
                ])
        return _compose(self.m, paths)

    def crest_path(self, theta):
        return _compose(self.m, [c.cap_path(theta) for c in self.units])

    def endpoints(self, positive):
        return self.arrange.release[int(positive)]

    def selected(self):
        return self.arrange.selected(self)

    def emit_paths(self):
        if self.arrange.partial or self.cells:
            self.paths = self.arrange.paths(self)
            return self.paths
        self.windows = _family(self.units[0], self.period)
        rows = super().emit_paths()
        self.windows = self.arrange.reachable
        return rows


def construct(ctx, axes, rod, locks, output, pairs, springs):
    if len(locks) == 1:
        m = Mechanism(ctx, axes, rod, next(iter(locks)), output, pairs, springs)
        return m, Cycle(m)
    m = Parallel(ctx, axes, rod, locks, output, pairs, springs)
    return m, Collective(m)
