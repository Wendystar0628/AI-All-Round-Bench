"""Variable tooth-top lift: two-parameter unilateral equilibrium cells.

At fixed output angle the first interference limits the insertion coordinate
to C. Its value need not be the same for every initial angle. Cover the whole
(q,C) rectangle independently of the lower envelope and prove continuity of
the first obstruction on each open angular sector.
"""

from __future__ import annotations

from itertools import combinations
import math

import numpy as np
from shapely import Polygon, box, union_all

from .parking_events import roots, blocked, patches, signed_area, _on
from .parking_path import Piece, Unresolved, _deduplicate, _full_rank_rows
from .parking_profiles import EPS, dot, sorted_unique


def _clip(vertices, row):
    if not vertices:
        return []
    result = []
    p = vertices[-1]
    u = float(row @ p)
    for q in vertices:
        v = float(row @ q)
        if (u < 0.0) != (v < 0.0):
            result.append(p + (q - p) * (u / (u - v)))
        if v >= 0.0:
            result.append(q)
        p, u = q, v
    return result


def _equilibrium(m, cmin):
    """KKT regions clipped to the rectangle q in [0,Q], C in [cmin,U]."""
    laws = _deduplicate(m.constraints)
    n = m.n - 1
    A = np.zeros((len(laws) + 1, n))
    right = np.zeros((len(laws) + 1, 3))
    for i, g in enumerate(laws):
        A[i] = g.a[1:]
        right[i, :2] = g.b, g.a[0]
    A[-1, -1] = -m.sign
    right[-1, 2] = 1.0
    H = m.H[1:, 1:]
    grad = np.column_stack((m.gradient[1:], m.H[1:, 0], np.zeros(n)))
    eigen, U = np.linalg.eigh(H)
    null = U[:, eigen < 1.0e-9]
    rect = [np.array([1.0, q, c]) for q, c in ((0.0, cmin), (m.Q, cmin), (m.Q, m.U), (0.0, m.U))]
    boxes = []
    seen = set()
    for k in range(min(n, len(A)) + 1):
        for idx in combinations(range(len(A)), k):
            ids = list(idx)
            E = A[ids]
            K = np.block([[H, -E.T], [E, np.zeros((k, k))]])
            rhs = -np.vstack([grad, right[ids]])
            try:
                sol = np.linalg.solve(K, rhs)
            except np.linalg.LinAlgError:
                continue
            if np.linalg.cond(K) > 1.0e13 or np.max(abs(K @ sol - rhs)) > 1.0e-7:
                continue
            equations = np.vstack([A @ sol[:n] + right, sol[n:]])
            polygon = rect[:]
            for row in equations:
                if np.max(abs(row)) > 1e-10:
                    polygon = _clip(polygon, row)
                if len(polygon) < 3:
                    break
            if len(polygon) < 3:
                continue
            points = np.asarray(polygon)
            shape = Polygon(points[:, 1:]).buffer(0)
            if shape.area < 1.0e-11:
                continue
            probe = points.mean(axis=0)
            active = tuple(np.flatnonzero(abs(equations[: len(A)] @ probe) < EPS))
            if active in seen:
                continue
            if null.shape[1] and not _full_rank_rows([A[j] @ null for j in active], null.shape[1]):
                raise ValueError(f"free follower at q={probe[1]:.9g}, cap={probe[2]:.9g}")
            seen.add(active)
            values = np.column_stack([points[:, 1], points @ sol[:n].T])
            paths = []
            for p, q in zip(values, np.roll(values, -1, axis=0)):
                if np.max(abs(p - q)) > 1.0e-9:
                    paths.append(Piece(0.0, 1.0, p, q - p))
            # The linear quantities and the endpoint-vs-cam trim tests have
            # their extrema on a polygon edge, including stationary tangencies.
            m.validate(paths)
            boxes.append((shape, values, paths))
    domain = box(0.0, cmin, m.Q, m.U)
    if not boxes:
        raise ValueError("no feasible two-parameter compression region")
    missing = domain.difference(union_all([r[0] for r in boxes]))
    if not missing.is_empty and missing.area > 1e-8:
        x = missing.representative_point()
        raise Unresolved(f"undetermined spring/contact mode near q={x.x:.9g}, cap={x.y:.9g}")
    return boxes


def _first(cycle, theta):
    m = cycle.m
    axis = m.axes[m.lock]
    stop = m.lock_pos(m.U)
    levels = [0.0, m.U]
    pairs = []
    for p in m.locks:
        b = p.b.at(m.axes[m.output], theta)
        levels.extend(m.u(v) for v in roots(p.a.segments, b, axis, 0.0, stop))
        pairs.append((p.a, b, signed_area(b) > 0.0))
    levels = sorted_unique(levels, 1e-8)
    for left_bound, right_bound in zip(levels, levels[1:]):
        probe = m.lock_pos((left_bound + right_bound) / 2)
        inside = any(blocked(a.at(axis, probe), b, external) for a, b, external in pairs)
        if left_bound <= EPS and not inside:
            continue
        contacts = []
        for part, b, _ in pairs:
            a = part.at(axis, m.lock_pos(left_bound))
            for p in patches(a, b):
                contacts.append(p)
                # A first transversal point against an interior wall
                # blocks locally. Test both incident edge cones explicitly.
                # Shared STEP vertices can produce two almost equal roots
                # between which there is no resolvable area of overlap.
                if (
                    left_bound < cycle.crest - EPS
                    or math.copysign(1.0, stop) * dot(axis.speed(p.p), p.n) >= -1e-9
                ):
                    continue
                if any(
                    not _on(s, p.p, n)
                    for boundary, n in ((a, p.n), (b, -p.n))
                    for s in boundary
                    if s.contains(p.p)
                ):
                    continue
                if any(s.full or all(abs(z - p.p) > EPS for z in s.ends) for s in (a[p.i], b[p.j])):
                    return left_bound
        if inside:
            if left_bound < cycle.crest - EPS or not any(
                math.copysign(1.0, stop) * dot(axis.speed(p.p), p.n) < -1e-10 for p in contacts
            ):
                raise ValueError(f"no stable compressive reaction at angle {theta:.10g} rad")
            return left_bound
        if contacts:
            raise ValueError(
                f"grazing before first support at angle {theta:.10g} rad, travel {left_bound:.9g}"
            )
    raise ValueError(f"no reachable tooth-top reaction at output angle {theta:.10g} rad")


def support_height(cycle, theta):
    phase = theta % cycle.period
    if any(a - 2.e-11 <= phase <= b + 2.e-11 for a, b in cycle.coverage):
        return cycle.crest
    return _first(cycle, phase)


def certify(cycle):
    # A discontinuity of the first obstruction strictly inside a blocked
    # sector would require an isolated earlier grazing configuration.
    # Such a grazing lies on a singular sweep generator or the trajectory
    # of a trimmed endpoint. Cycle.events already includes every such angle.
    checks = []
    for lo, hi in cycle.blocked:
        events = [lo, hi]
        for t in cycle.events:
            t += cycle.period * math.ceil((lo - t) / cycle.period)
            if lo + 1.0e-10 < t < hi - 1.0e-10:
                events.append(t)
        events = sorted_unique(events)
        for t in [*events[1:-1], *((x + y) / 2 for x, y in zip(events, events[1:]))]:
            # The exact swept radial extremum already proves the first
            # contact wherever the gear crest covers the moving tip. Tiny
            # differences between duplicate trim roots at this tangency
            # are not additional pre-contact branches.
            checks.append([t, support_height(cycle, t)])
    if not checks:
        raise Unresolved("no finite angular cell for variable tooth-top support")
    cells = _equilibrium(cycle.m, cycle.crest)
    cycle.boundary_values = checks
    cycle.cells = [r[1] for r in cells]
    cycle.extra_paths = [p for r in cells for p in r[2]]
