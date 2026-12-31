"""Loaded withdrawal force at the specified contact and guide stations."""

from __future__ import annotations

from math import ceil, tau
import numpy as np
from scipy.optimize import linprog

from .parking_profiles import EPS, dot, cross, sorted_unique
from .parking_events import roots, _circle_roots
from .parking_path import Piece, Unresolved
from .parking_balance import Balance
from .parking_cycle import STROKE_STATIONS


def _cuts(m, guides, piece, theta, crest, stationary=True):
    lo, hi = piece.lo, piece.hi
    cuts = [lo, hi]

    def insert(value, j=-1):
        if piece.moving(j):
            q = (value - piece.x[j]) / piece.v[j]
            if lo + 1e-8 < q < hi - 1e-8:
                cuts.append(q)

    insert(crest * m.sign)
    for body, faces in guides.items():
        for face in faces:
            for t in face.cuts:
                insert(m.projections[body].value(t) if body in m.projections else t, m.index[body])
    # Split at all rolling/sliding sign changes. Multiplying by the
    # nonzero projection derivative leaves A cos(phi)+B sin(phi)=C.
    for pivot, proj in m.projections.items():
        if m.axes[pivot].center is None:
            continue
        j = m.index[pivot]
        al, ah = sorted(proj.angle(x[j]) for x in piece.ends)
        for pair in m.cams:
            if pair.a.body != pivot:
                continue
            arc, flat = pair.a.segments[0], pair.b.segments[0]
            v = arc.c - m.axes[pivot].center
            n = flat.normal(flat.a)
            h = piece.v[m.index[pair.b.body]] * dot(m.axes[pair.b.body].direction, 1j * n)
            w = piece.v[j]
            a = w * dot(v, n) - h * proj.b
            b = w * cross(v, n) + h * proj.a
            if pair.b.body in m.projections:
                natural = m.projections[pair.b.body].natural
                t = dot(m.axes[pair.b.body].direction, 1j * n)
                a = w * (dot(v, n) - natural.b * t)
                b = w * (cross(v, n) + natural.a * t)
            for t in _circle_roots(a, b, w * arc.r):
                t += tau * ceil((al - t) / tau)
                if al < t < ah:
                    insert(proj.value(t), j)
    # The loaded contact interval is bounded by *finite* flank events.
    for pair in m.locks if stationary else ():
        low, high = (m.axial(x[-1]) for x in piece.ends)
        opposite = pair.b.at(m.axes[m.output], theta)
        for t in roots(pair.a.segments, opposite, m.axes[m.lock], low, high):
            insert(m.projection.value(t) if m.projection else t)
    return sorted_unique(cuts, 1.0e-8)


def _force_motion(m, piece):
    """Withdrawal must actually compel the loaded follower to retreat."""
    if not piece.moving(-1):
        return
    x = piece.at((piece.lo + piece.hi) / 2)
    active = [c.a for c in m.constraints if abs(c.at(x)) <= EPS]
    if not active:
        raise ValueError("withdrawal is not geometrically coupled to the locking member")
    # Among all velocities with fixed return speed, no one may leave the
    # loaded follower behind on this contact mode.
    obj = np.zeros(m.n)
    obj[-1] = -m.sign
    sol = linprog(
        obj,
        A_ub=-np.array(active),
        b_ub=np.zeros(len(active)),
        bounds=[(-1.0, -1.0)] + [(None, None)] * (m.n - 1),
        method="highs",
    )
    if not sol.success and sol.status not in (2, 3):
        raise Unresolved("withdrawal coupling solver failed")
    if not sol.success or abs(sol.fun - m.sign * piece.v[-1]) > 1e-7:
        raise ValueError("loaded return needs a non-kinematic release branch")


def release_geometry(m, cycle, theta, torque, path):
    from .parking_follow import Follow, needs_follow

    start = path[-1].at(m.Q)
    if hasattr(cycle, "units"):
        follow_needed = any(
            c.m.sign * start[ids[-1]] > c.crest + EPS and needs_follow(c.m, theta, start[ids])
            for c, ids in zip(cycle.units, m.gather)
        )
    else:
        follow_needed = needs_follow(m, theta, start)
    follow = Follow(m, cycle, theta, torque, path) if follow_needed else None

    if follow is not None:
        follow.place_paths(cycle, path)
    return follow


def withdrawal(m, cycle, guides, theta, torque, mu, limit, *, path, follow):
    """Check the driven branch to separation and the unloaded return to zero."""
    count = 0
    worst = -1.0
    best = None
    witness = None
    cells = []

    def trial(piece, q, loaded, mode, arriving):
        nonlocal count, worst, best, witness
        x = piece.at(q)
        if follow is not None and loaded:
            root = mode
            state, contact = root.reaction(m.axial(x[-1]), m.velocity(x, -piece.v)[m.lock], mu)
            bal = Balance(m, guides, x, state.theta, torque, mu, -piece.v,
                          locks_override=[contact], arriving=arriving)
            bal.follow = root, state
        else:
            bal = Balance(
                m,
                guides,
                x,
                follow.end if follow is not None else theta,
                torque if loaded else 0.0,
                mu,
                -piece.v,
                detached=not loaded,
                arriving=arriving,
            )
        r, _ = bal.rod(withdraw=True)
        count += 1
        value = max(0.0, -r)
        if value > worst:
            worst, best, witness = value, bal, float(q)
        return dict(rod_mm=float(q), pull_N=value, output_rad=bal.theta)

    for p in reversed(path):
        if hasattr(cycle, "units"):
            branches = [
                (c, Piece(p.lo, p.hi, p.x[ids], p.v[ids])) for c, ids in zip(cycle.units, m.gather)
            ]
        else:
            branches = [(cycle, p)]
        cuts = sorted_unique(
            [
                t
                for c, v in branches
                for t in _cuts(
                    c.m,
                    {k: g for k, g in guides.items() if k in c.m.index},
                    v,
                    theta,
                    c.crest,
                    stationary=follow is None,
                )
            ],
            1.0e-8,
        )
        if follow is not None:
            cuts = sorted_unique([*cuts, *follow.cuts(p)], 1.0e-8)
        for left_bound, right_bound in reversed(list(zip(cuts, cuts[1:]))):
            loaded = False
            for c, v in branches:
                if c.m.sign * v.at((left_bound + right_bound) / 2)[-1] > c.crest + 1.0e-10:
                    _force_motion(c.m, v)
                    loaded = True
            # Both one-sided contact laws are evaluated at a shared endpoint.
            mode = follow.mode(p, (left_bound + right_bound) / 2) if follow and loaded else None
            points = []
            cells.append(dict(rod_mm=[left_bound, right_bound], loaded=loaded, stations=points))
            for u in STROKE_STATIONS:
                q = (1. - u) * right_bound + u * left_bound
                points.append(trial(p, q, loaded, mode, u == 1.))
    if best is None:
        raise Unresolved("empty parking withdrawal trajectory")
    _, alloc = best.rod(withdraw=True, allocate=True)
    return dict(
        ok=worst <= limit + 1.e-9,
        value=worst,
        upper_N=worst,
        method="station_max",
        max_value=limit,
        rod_mm=witness,
        samples=count,
        intervals=len(cells),
        certificates=cells,
        load_Nm=torque,
        angle_deg=float(np.degrees(theta)),
        output_change_deg=float(np.degrees(follow.end - theta)) if follow else 0.0,
    ), best.export(alloc)
