"""Parallel, ordered reduction of the powered rigid-body equilibrium checks."""

from copy import copy
from functools import lru_cache
from types import SimpleNamespace

import numpy as np
from transmission.stress import Envelope, Verifier
from transmission.stress_balance import Action
from . import parallel


def _pack_actions(actions):
    # External forces have only three short float vectors.
    # Avoid pickling hundreds of thousands of individual numpy arrays.
    return [(a.part, a.point.tobytes() + a.force.tobytes() + a.moment.tobytes(),
             a.source, a.ref, a.region) if len(vars(a)) == 7 else a for a in actions]


def _restore_actions(rows):
    for i, row in enumerate(rows):
        if isinstance(row, Action):
            continue
        # These nine doubles were already validated by Action on the
        # coordinator. Read-only views suffice for the equilibrium solve.
        a = Action.__new__(Action)
        a.part, raw, a.source, a.ref, a.region = row
        a.point, a.force, a.moment = np.frombuffer(raw, dtype=float).reshape(3, 3)
        rows[i] = a


class _Events:
    """Raw witnesses, not an envelope: ties must be resolved in original order."""

    certify = False

    def __init__(self, state, case):
        self.state, self.case = state, case
        self.events = []

    def __call__(self, check, key, row, **details):
        self.events.append((check, key, row, details))

    def defer_cut(self, bid, part, axis, limit, actions):
        self.events.append((None, bid, part, (tuple(axis), limit, _pack_actions(actions))))

    def omit_sections(self):
        return False


class _Drive(_Events):
    """Keep the real external and follower reactions ahead of their hosts."""

    def __init__(self, state, batches):
        self.state = state
        self.frames = []
        self.events = []
        self.case = {}
        self.batches = batches

    @property
    def case(self):
        return self.current

    @case.setter
    def case(self, value):
        if self.events:
            # Missing-case diagnostics and failed load construction do not
            # reach collect(). Retain their own case label, including {}.
            self.frames.append((self.current, self.events, None))
            self.events = []
        self.current = value

    def collect(self, verifier, applied):
        index = len(self.frames)
        self.frames.append((self.case, self.events, True))
        self.events = []
        for bid, batch in self.batches.items():
            actions = applied.actions.get(bid, ())
            if actions:
                actions = _pack_actions(actions)
            batch.append((self.state, index, self.case["kind"],
                          actions, applied.errors.get(bid, ())))

    def finish(self):
        self.case = {}


@lru_cache(maxsize=1)
def _scene(name):
    # This coordinator-owned snapshot is unique to the current pool. Unpack
    # matrices and weld geometry once per worker, not once per gear or part.
    bodies, links = parallel._read(name)
    links.ctx = parallel._inspection.ctx
    return bodies, links


def _solve(name, jobs, incoming):
    bodies, links = _scene(name)
    verifier = Verifier(links.ctx, section_links=links)
    output, cuts, warm = {}, [], {}
    for bid, frames in jobs.items():
        body = bodies[bid]
        solver = getattr(body, "solver", None)
        if solver is not None:
            solver.warm = incoming.get(bid, ())
        previous, cached = None, None
        for state, index, kind, actions, errors in frames:
            # The active contact set and the complete, ordered input wrench
            # list (including points and regions) must match byte for byte.
            key = None
            if solver is not None and not errors and all(type(a) is tuple for a in actions):
                key = state, kind, solver.warm, actions
                if key == previous:
                    if cached:
                        output[state, index, bid] = cached
                    continue
            previous, cached = key, None
            if actions:
                actions = list(actions)
                _restore_actions(actions)
            record = _Events(state, {"kind": kind})
            load = SimpleNamespace(actions={bid: actions}, errors={bid: errors})
            verifier.body(record, bid, body, load)
            if not record.events:
                continue
            # Only actual section requests can carry CAD faces. Numeric
            # evidence uses the standard process transport without a second
            # traversal through the shape-aware pickler.
            for i, (check, owner, part, data) in enumerate(record.events):
                if check is None:
                    record.events[i] = (None, owner, part, len(cuts))
                    cuts.append(data)
            if key is not None and solver.warm == key[2]:
                cached = record.events
            else:
                previous = None
            output[state, index, bid] = record.events
        if solver is not None and len(solver.pos):
            warm[bid] = solver.warm
    return output, parallel._pack(cuts) if cuts else None, warm


def _publish(verifier, record, events):
    for check, key, row, details in events:
        if check is None:
            if not record.omit_sections():
                verifier.ctx.checks.section(record, key, row, *details)
        else:
            record(check, key, row, **details)


def _windows(verifier, states):
    # Bound outstanding action/event histories. A large gear stays indivisible
    # so all measured poses always share one reduction.
    size = sum(1 + len(getattr(b, "joints", ())) for b in verifier.bodies.values())
    window, cost = [], 0
    for state in states:
        count = size * len(verifier.ctx.loads.get(state, {}).get("cases", ()))
        if window and (cost + count > 48000 or len(window) >= 4):
            yield window
            window, cost = [], 0
        window.append(state)
        cost += count
    if window:
        yield window


def _reduce(verifier, states, name, lanes, warm):
    ctx = verifier.ctx
    plans, futures, results = [], [], {}
    batches = {bid: [] for bid in verifier.bodies}
    for state in states:
        drive = _Drive(state, batches)
        verifier.state(state, collector=drive)
        plans.append(drive)
    for lane in lanes:
        jobs = {bid: batches.pop(bid) for bid in lane if batches[bid]}
        if jobs:
            futures.append(ctx.checks.pool.submit(
                _solve, name, jobs, {bid: warm[bid] for bid in jobs if bid in warm}))
    while futures:
        rows, packed, updated = futures.pop().result()
        warm.update(updated)
        if packed is not None:
            cuts = parallel._unpack(packed)
            for events in rows.values():
                for i, (check, bid, part, index) in enumerate(events):
                    # Repeated identical poses intentionally share events.
                    if check is None and isinstance(index, int):
                        events[i] = (None, bid, part, cuts[index])
            del cuts
        results.update(rows)
    # Collection and publication make the same first-encounter test. The
    # first actual cut is made here, after all earlier evidence is known.
    for drive in plans:
        record = Envelope(ctx, drive.state)
        for i, (case, events, collected) in enumerate(drive.frames):
            record.case = case
            _publish(verifier, record, events)
            if collected:
                for bid in verifier.bodies:
                    _publish(verifier, record, results.pop((drive.state, i, bid), ()))
        record.finish()


def distribute(verifier, states):
    ctx = verifier.ctx
    checks = ctx.checks
    # Balance by joint count, keeping all phases of one body together.
    # The active constraints follow the body into the next window even
    # when the process pool assigns it to a different worker.
    weights = {bid: 1 + len(getattr(b, "joints", ())) for bid, b in verifier.bodies.items()}
    lanes = [[] for _ in range(min(checks.count, len(weights)))]
    costs = [0] * len(lanes)
    for bid in sorted(weights, key=weights.get, reverse=True):
        i = min(range(len(lanes)), key=costs.__getitem__)
        lanes[i].append(bid)
        costs[i] += weights[bid]
    windows = list(_windows(verifier, states))
    checks.log("parallel equilibrium", len(states), "states", len(lanes), "lanes",
               len(windows), "batches")
    links = copy(verifier.links)
    links.ctx = None
    warm = {}
    with parallel._snapshot(ctx, (verifier.bodies, links)) as name:
        for window in windows:
            _reduce(verifier, window, name, lanes, warm)
