"""Piecewise quasistatic travel from measured unilateral contacts and PK seats.

Slide/slide constraints are expressed as actual contact half spaces. A rotary
follower driven by flats against circular rollers has the same representation
in its monotone normal-projection coordinate. In each mode the least spring
energy problem has affine KKT equations. The code intersects their *whole*
valid intervals and tests for gaps, ambiguous branches and zero-energy modes.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
import cmath
from itertools import combinations
import math
from math import tau

import numpy as np
from scipy.optimize import linprog

from .parking_events import patches, roots, _circle_roots
from .parking_profiles import Curve, EPS, cross, dot, turn, unit, yz, sorted_unique


class ScopeViolation(ValueError):
    """A measured mechanism falls outside a published parking restriction."""

    def __init__(self, reason):
        super().__init__("驻车机构超出题定范围：" + reason)


class Unresolved(ValueError):
    """The geometry is outside the proven contact cells or numerically ambiguous."""


@dataclass(slots=True)
class Linear:
    a: np.ndarray
    b: float
    source: str

    def at(self, x):
        return self.b + float(self.a @ x)


@dataclass(slots=True)
class Piece:
    lo: float
    hi: float
    x: np.ndarray
    v: np.ndarray
    active: tuple = ()

    def at(self, t):
        return self.x + t * self.v

    def moving(self, index):
        """Same slope resolution for withdrawal and its contact events."""
        return abs(self.v[index]) > 1e-10

    @property
    def ends(self):
        return self.at(self.lo), self.at(self.hi)


class Projection:
    """w = a (cos(phi)-1) + b sin(phi), on the branch containing zero."""

    def __init__(self, a, b):
        self.a, self.b = a, b
        self.r = math.hypot(a, b)
        self.beta = math.atan2(b, a)
        if abs(b) < 1e-8:
            raise ScopeViolation("roller at a dead centre in the assembly pose")
        self.low = min(self.beta, self.beta - math.copysign(math.pi, b))
        self.high = max(self.beta, self.beta - math.copysign(math.pi, b))

    def value(self, angle):
        return self.a * (math.cos(angle) - 1) + self.b * math.sin(angle)

    def angle(self, w):
        c = (w + self.a) / self.r
        if abs(c) >= 1 - 1e-12:
            raise ScopeViolation("projection branch reaches or crosses a dead centre")
        return self.beta - math.copysign(math.acos(c), self.b)

    def derivative(self, w):
        return math.copysign(1.0 / math.sqrt(self.r**2 - (w + self.a) ** 2), self.b)

    def error(self, w0, w1):
        # Linear interpolation remainder, max |phi''| * delta_w^2 / 8.
        r = max(abs(w0 + self.a), abs(w1 + self.a))
        return r * (w1 - w0) ** 2 / (8 * (self.r**2 - r * r) ** 1.5)


class Captured:
    """A second, spring-free carriage captured by a separate roller.

    Its travel is a different projection of the same pivot angle. Eliminating
    the exact capture in the energy problem leaves the physical displacement
    available for swept geometry, flank events and individual contact forces.
    """

    def __init__(self, source, natural):
        self.source, self.natural = source, natural

    def angle(self, w):
        phi = self.source.angle(w)
        if not self.natural.low + 1.0e-11 < phi < self.natural.high - 1.0e-11:
            raise ScopeViolation("captured follower crosses its own projection dead centre")
        return self.natural.value(phi)

    def value(self, s):
        return self.source.value(self.natural.angle(s))

    def derivative(self, w):
        phi = self.source.angle(w)
        return self.source.derivative(w) * (
            self.natural.b * math.cos(phi) - self.natural.a * math.sin(phi)
        )

    def error(self, w0, w1):
        # d²s/dw² has constant numerator and denominator (dw/dphi)^3.
        determinant = abs(self.source.a * self.natural.b - self.source.b * self.natural.a)
        d = max(abs(self.source.derivative(w)) for w in (w0, w1))
        return determinant * d**3 * (w1 - w0) ** 2 / 8


def _extreme(edge, n):
    """Minimum on a finite contour in the given normal direction."""
    options = [edge.a, edge.b]
    if edge.c is not None:
        p = edge.c - n * abs(edge.r)
        if edge.contains(p):
            options.append(p)
    return min(dot(p, n) for p in options)


def _cam_features(pair):
    """Select an actual supporting flat and its rounded or sharp follower."""
    options = []
    for flat in pair.b.segments:
        if flat.c is not None:
            continue
        n = flat.normal(flat.a)
        if any(_extreme(s, -n) < dot(flat.a, -n) - EPS for s in pair.b.segments):
            continue
        low = min(_extreme(s, n) for s in pair.a.segments)
        choices = []
        for s in pair.a.segments:
            if s.c is not None and s.r > 0 and s.contains(s.c - s.r * n):
                if abs(dot(s.c, n) - s.r - low) < EPS:
                    choices.append(s)
        if not choices:
            points = []
            for s in pair.a.segments:
                for p in s.ends:
                    if abs(dot(p, n) - low) < EPS and not any(abs(p - q) < EPS for q in points):
                        points.append(p)
            for p in points:
                faces = tuple(i for s in pair.a.segments if s.contains(p) for i in s.faces)
                # A sharp supported vertex is the exact zero-radius limit.
                # This representation is for kinematics only. Contact force
                # and pressure always use the original finite boundaries.
                choices.append(Curve(p, p, p, 0.0, faces))
        for arc in choices:
            t = dot(arc.c - flat.a, unit(flat.b - flat.a))
            if -EPS <= t <= flat.length + EPS:
                options.append(
                    replace(
                        pair,
                        a=replace(pair.a, segments=(arc,)),
                        b=replace(pair.b, segments=(flat,)),
                    )
                )
    if len(options) != 1:
        raise ScopeViolation(f"{pair.key}: ambiguous roller, vertex or supporting cam flat")
    return options[0]


def _support_interval(s, origin, n, radius, lo, hi):
    """Normal support over the whole angular interval.

    Endpoint projections are sinusoidal. An interior extreme of an arc
    follows its centre, with changes of branch only at the two arc ends.
    """

    def extrema(v):
        for root in _circle_roots(cross(v, n), -dot(v, n), 0.0):
            p = root + tau * math.ceil((lo - root) / tau)
            if lo < p < hi:
                yield p

    choices = [lo, hi]
    for z in s.ends:
        choices.extend(extrema(z - origin))
        if s.c is not None:
            root = cmath.phase(-n / (z - s.c))
            t = root + tau * math.ceil((lo - root) / tau)
            if lo < t < hi:
                choices.append(t)
    if s.c is not None:
        choices.extend(extrema(s.c - origin))
    for angle in choices:
        d = turn(-angle) * n
        if _extreme(s, d) - dot(origin, d) + radius < -EPS:
            return False
    return True


def _full_rank_rows(rows, n):
    # Only the active normals matter for a possible zero-energy freedom.
    if n == 0:
        return True
    if not rows:
        return False
    mat = np.asarray(rows)
    if np.linalg.matrix_rank(mat, 1e-9) < n:
        return False
    # A positive spanning test. A finite cone contains no nonzero direction
    # iff each extremal coordinate on its intersection with a box is zero.
    if any(any(np.linalg.norm(a + b) < 1e-9 for b in mat) for a in mat):
        tied = [a for a in mat if any(np.linalg.norm(a + b) < 1e-9 for b in mat)]
        if np.linalg.matrix_rank(tied, 1e-9) == n:
            return True
    for d in np.eye(n):
        for direction in (d, -d):
            lp = linprog(
                direction, A_ub=-mat, b_ub=np.zeros(len(mat)), bounds=(-1.0, 1.0), method="highs"
            )
            if not lp.success or lp.fun < -1e-7:
                return False
    return True


def _deduplicate(ineq):
    short = []
    for e in ineq:
        size = np.linalg.norm(e.a)
        if size < 1e-12:
            if e.b < -EPS:
                raise ValueError(f"{e.source}: incompatible fixed stops")
            continue
        k = Linear(e.a / size, e.b / size, e.source)
        for i, p in enumerate(short):
            if np.max(abs(p.a - k.a)) < 1e-11:
                if k.b < p.b:
                    short[i] = k
                break
        else:
            short.append(k)
    return short


def continuation(H, gradient, constraints, q0, qv, lo, hi, cap=None):
    """Solve all equilibrium modes for q=q0+t*qv, optionally u<=c0+t*cv."""
    active = _deduplicate(constraints)
    n = len(gradient) - 1
    A = np.array([g.a for g in active], float).reshape((-1, n + 1))
    b = np.array([g.b for g in active], float)
    keys = [g.source for g in active]
    base = b + A[:, 0] * q0
    slope = A[:, 0] * qv
    A = A[:, 1:]
    if cap is not None:
        orientation, c0, cv = cap
        a = np.zeros(n)
        a[-1] = -orientation
        A = np.vstack([A, a])
        base = np.r_[base, c0]
        slope = np.r_[slope, cv]
        keys.append("output contour")
    # At most n independent active constraints are needed to represent
    # stationarity, including the nonnegative reactions at redundant stops.
    if sum(math.comb(len(A), k) for k in range(min(n, len(A)) + 1)) > 120000:
        raise Unresolved("too many independent stop modes to certify")
    pieces = []
    Hf = H[1:, 1:]
    g0, gv = gradient[1:] + H[1:, 0] * q0, H[1:, 0] * qv
    for k in range(min(n, len(A)) + 1):
        for mode in combinations(range(len(A)), k):
            idx = list(mode)
            E = A[idx]
            K = np.block([[Hf, -E.T], [E, np.zeros((k, k))]])
            rhs = -np.stack((np.r_[g0, base[idx]], np.r_[gv, slope[idx]]), axis=1)
            try:
                sol = np.linalg.solve(K, rhs)
            except np.linalg.LinAlgError:
                continue
            if np.max(abs(K @ sol - rhs), initial=0.0) > 1e-7 or np.linalg.cond(K) > 1e13:
                continue
            x, v = sol[:n, 0], sol[:n, 1]
            b0 = np.r_[base + A @ x, sol[n:, 0]]
            dv = np.r_[slope + A @ v, sol[n:, 1]]
            if np.any((abs(dv) < 1e-11) & (b0 < -EPS)):
                continue
            t0 = dv > 1e-11
            t1 = dv < -1e-11
            left_bound = max(lo, max(-b0[t0] / dv[t0], default=lo))
            right_bound = min(hi, min(-b0[t1] / dv[t1], default=hi))
            if right_bound < left_bound - 1e-9:
                continue
            pieces.append(
                Piece(
                    float(left_bound),
                    float(right_bound),
                    np.r_[q0, x],
                    np.r_[qv, v],
                    tuple(keys[j] for j in mode),
                )
            )
    if not pieces:
        raise ValueError("no quasistatic successor determined by the spring and contacts")
    # Compare all coexisting active sets on their whole intersection. Affine
    # solutions attain their maximal separation at one of its two endpoints.
    ends = sorted_unique([lo, hi] + [z for p in pieces for z in (p.lo, p.hi) if lo < z < hi], 1e-9)
    result = []
    eigen, U = np.linalg.eigh(Hf)
    null = U[:, eigen < 1e-9]
    seen = set()
    for left_bound, right_bound in zip(ends, ends[1:]):
        mid = (left_bound + right_bound) / 2
        valid = [p for p in pieces if p.lo <= mid <= p.hi]
        if not valid:
            raise ValueError(
                f"no feasible spring continuation on [{left_bound:.9g}, {right_bound:.9g}]"
            )
        branch = valid[0]
        for t in (left_bound, right_bound):
            z = branch.at(t)
            if any(
                np.max(abs(p.at(t) - z)) > 1e-7 for p in pieces if p.lo - 1e-9 <= t <= p.hi + 1e-9
            ):
                raise ValueError(f"multiple distinct stable positions at travel {t:.9g}")
        if null.shape[1]:
            gaps = base + mid * slope + A @ branch.at(mid)[1:]
            ids = tuple(np.flatnonzero(abs(gaps) < EPS))
            if ids not in seen:
                projected = [A[j] @ null for j in ids]
                if not _full_rank_rows(projected, null.shape[1]):
                    raise ValueError(
                        f"unrestrained follower on [{left_bound:.9g}, {right_bound:.9g}]"
                    )
                seen.add(ids)
        if result and np.max(abs(result[-1].at(left_bound) - branch.at(left_bound))) > EPS:
            raise ValueError("discontinuous passive branch not reached by spring release")
        if result and np.max(abs(result[-1].v - branch.v)) < 1e-10:
            result[-1].hi = right_bound
        else:
            result.append(Piece(left_bound, right_bound, branch.x, branch.v, branch.active))
    return result


class Mechanism:
    def __init__(self, ctx, axes, rod, lock, output, pairs, springs):
        self.ctx = ctx
        self.axes, self.rod, self.lock, self.output = axes, rod, lock, output
        self.base = ctx.base
        self.all_pairs = pairs
        self.locks = []
        self.pairs = []
        self.springs = springs
        for pair in pairs:
            if output in (pair.a.body, pair.b.body):
                self.locks.append(pair if pair.a.body == lock else pair.swapped())
            else:
                self.pairs.append(pair)
        if rod == lock:
            raise ValueError("a rigid rod cannot finish the same stroke through an opposed tooth")
        other = sorted(set(axes) - {ctx.base, output, rod, lock})
        self.names = (rod, *other, lock)
        self.index = {n: i for i, n in enumerate(self.names)}
        self.n = len(self.names)
        self.Q = ctx.park["rod_mm"]
        self.constraints = []
        self.surfaces = {}
        self.H = np.zeros((self.n, self.n))
        self.gradient = np.zeros(self.n)
        self.lengths = {}
        self.projection = None
        self.projections = {}
        self.captures = {}
        self.cams = []
        self.cam_profiles = {}
        self.flats = []
        self.fixed_rot = []
        for key, s in springs.items():
            row = np.zeros(self.n)
            for sign, seat in zip((-1, 1), s["parts"]):
                body = ctx.body_of[seat]
                if body in self.index:
                    row[self.index[body]] += sign * dot(axes[body].direction, yz(s["axis"]))
            self.lengths[key] = Linear(row, s["length"], key)
            self.H += s["k"] * np.outer(row, row)
            self.gradient += s["k"] * (s["length"] - s["free"]) * row

        def priority(pair):
            sides = (pair.a.body, pair.b.body)
            if self.rod in sides:
                return 0
            if any(n in self.index and self.H[self.index[n], self.index[n]] > 0 for n in sides):
                return 1
            return 2

        for pair in sorted(self.pairs, key=priority):
            self._pair(pair)
        for name, signs in self.captures.items():
            if len(signs) != 2:
                raise ScopeViolation(f"{name}: a secondary roller needs opposed capturing faces")
        for name in self.names:
            if axes[name].center is not None and name not in self.projections:
                raise ScopeViolation(f"{name}: rotary follower has no measured driving cam")
        self.projection = self.projections.get(lock)
        for pair in self.fixed_rot:
            self._angular_stop(pair)
        self.free = continuation(self.H, self.gradient, self.constraints, 0.0, 1.0, 0.0, self.Q)
        if np.max(abs(self.free[0].at(0.0))) > EPS:
            raise ValueError("assembly follower positions are not the stable released positions")
        x = self.free[-1].at(self.Q)
        self.sign = math.copysign(1.0, x[-1])
        self.U = abs(float(x[-1]))
        if self.U < 1e-8:
            raise ValueError("rod does not advance the locking member")
        if any(self.sign * p.v[-1] < -1e-10 for p in self.free):
            raise ScopeViolation("nonmonotone lock travel needs a separate contact branch")
        self.validate(self.free)

    def axial(self, x):
        return self.projection.angle(x) if self.projection else x

    def u(self, pos):
        return self.sign * (self.projection.value(pos) if self.projection else pos)

    def lock_pos(self, u):
        return self.axial(self.sign * u)

    def positions(self, x):
        return {
            n: float(self.projections[n].angle(v) if n in self.projections else v)
            for n, v in zip(self.names, x)
        }

    def velocity(self, x, v):
        return {
            n: float(
                k
                if n not in self.projections
                else k * self.projections[n].derivative(x[self.index[n]])
            )
            for n, k in zip(self.names, v)
        }

    def error(self, x0, x1):
        errors = {}
        for n, proj in self.projections.items():
            j = self.index[n]
            e = proj.error(x0[j], x1[j])
            if e > 1e-14:
                errors[n] = float(e)
        return errors

    def _col(self, body):
        out = np.zeros(self.n)
        if body in self.index:
            out[self.index[body]] = 1.0
        return out

    def _pair(self, pair):
        a, b = pair.a.body, pair.b.body
        first, second = self.axes[a], self.axes[b]
        if second.center is not None or a == self.base:
            pair = pair.swapped()
            a, b, first, second = b, a, second, first
        if first.center is not None:
            if b == self.base:
                self.fixed_rot.append(pair)
            elif second.center is not None:
                raise ScopeViolation(
                    f"{pair.key}: direct cam contact couples two moving angular supports"
                )
            else:
                self._cam(pair)
        elif abs(cross(first.direction, second.direction)) < 1e-10:
            # Exact relative travel of arbitrary finite linear/arc contours
            # when both slides share an axis, or the second part is fixed.
            row = self._col(a) - dot(first.direction, second.direction) * self._col(b)
            self._relative(pair, first, row)
        else:
            self._flat(pair)

    def _relative(self, pair, axis, row):
        a, b = pair.a.segments, pair.b.segments
        reach = max(abs(p) for s in (*a, *b) for p in (s.a, s.b)) + max(abs(s.r) for s in (*a, *b))
        span = 4 * max(reach, 1.0)
        candidates = roots(a, b, axis, -span, span)
        found = False
        for sign in (-1, 1):
            for t in sorted((t for t in candidates if sign * t >= -EPS), key=abs):
                moved = tuple(s.moved(*axis.transform(t)) for s in a)
                touches = patches(moved, b)
                if any(sign * dot(axis.speed(p.p), p.n) < -1e-10 for p in touches):
                    self.constraints.append(Linear(-sign * row, sign * t, pair.key))
                    found = True
                    break
        if not found:
            raise ValueError(f"{pair.key}: no finite travel limit at the indexed profiles")

    def _angular_stop(self, pair):
        axis = self.axes[pair.a.body]
        proj = self.projections[pair.a.body]
        a, b = pair.a.segments, pair.b.segments
        events = roots(a, b, axis, proj.low, proj.high)
        found = False
        for sign in (-1, 1):
            for t in sorted((t for t in events if sign * t >= -1e-11), key=abs):
                moved = tuple(s.moved(*axis.transform(t)) for s in a)
                if any(sign * dot(axis.speed(p.p), p.n) < -1e-9 for p in patches(moved, b)):
                    sense = sign * math.copysign(1.0, proj.b)
                    self.constraints.append(
                        Linear(-sense * self._col(pair.a.body), sense * proj.value(t), pair.key)
                    )
                    found = True
                    break
        if not found:
            raise ValueError(f"{pair.key}: no angular stop before a dead centre")

    def _flat(self, pair):
        if len(pair.a.segments) != 1 or len(pair.b.segments) != 1:
            raise ScopeViolation(f"{pair.key}: oblique finite cam changes support")
        a, b = pair.a.segments[0], pair.b.segments[0]
        n = b.normal(b.a)
        if a.c is not None or b.c is not None or abs(a.normal(a.a) + n) > 1e-10:
            raise ScopeViolation(f"{pair.key}: oblique cam has no common flat")
        row = sum(
            sign * self._col(p.body) * dot(n, self.axes[p.body].direction)
            for sign, p in ((1, pair.a), (-1, pair.b))
        )
        self.constraints.append(Linear(row, dot(n, a.a - b.a), pair.key))
        self.flats.append(pair)

    def _cam(self, pair):
        self.cam_profiles[pair.key] = pair.a.segments
        pair = _cam_features(pair)
        a, b = pair.a.segments[0], pair.b.segments[0]
        n = b.normal(b.a)
        v = a.c - self.axes[pair.a.body].center
        x, y = dot(v, n), cross(v, n)
        if pair.a.body not in self.projections:
            self.projections[pair.a.body] = Projection(x, y)
        proj = self.projections[pair.a.body]
        fraction = (x * proj.a + y * proj.b) / proj.r**2
        if math.hypot(x - fraction * proj.a, y - fraction * proj.b) > 1e-8:
            slider = pair.b.body
            k = dot(n, self.axes[slider].direction)
            if (
                slider == self.rod
                or self.H[self.index[slider], self.index[slider]] > 0
                or abs(k) < 1e-9
                or abs(dot(a.c - b.a, n) - a.r) > EPS
                or any(
                    slider in (q.a.body, q.b.body) and pair.a.body not in (q.a.body, q.b.body)
                    for q in self.pairs
                )
            ):
                raise ScopeViolation(f"{pair.key}: independent cam projection coupled to another load")
            if slider not in self.projections:
                self.projections[slider] = Captured(proj, Projection(x / k, y / k))
            driven = self.projections[slider]
            if (
                not isinstance(driven, Captured)
                or driven.source is not proj
                or math.hypot(x / k - driven.natural.a, y / k - driven.natural.b) > EPS
            ):
                raise ScopeViolation(f"{pair.key}: incompatible secondary roller projections")
            sign = math.copysign(1.0, k * driven.derivative(0.0))
            self.captures.setdefault(slider, set()).add(sign)
            self.constraints.append(
                Linear(sign * (self._col(pair.a.body) - self._col(slider)), 0.0, pair.key)
            )
            self.cams.append(pair)
            return
        if pair.b.body in self.captures:
            raise ScopeViolation(f"{pair.key}: a carriage crosses two different roller laws")
        row = fraction * self._col(pair.a.body)
        row -= dot(n, self.axes[pair.b.body].direction) * self._col(pair.b.body)
        self.constraints.append(Linear(row, dot(a.c - b.a, n) - a.r, pair.key))
        self.cams.append(pair)

    def validate(self, path):
        """Verify finite trims and spring travel over whole solution cells."""
        for piece in path:
            for x in piece.ends:
                for key, s in self.springs.items():
                    length = self.lengths[key].at(x)
                    if length < s["solid"] - 1e-9 or length > s["free"] + 1e-9:
                        raise ValueError(
                            f"{key}: seat length {length:.9g} mm outside "
                            f"[{s['solid']},{s['free']}] at q={x[0]:.9g}"
                        )
            for pair in self.flats:
                a, b = pair.a.segments[0], pair.b.segments[0]
                t = unit(b.b - b.a)
                for x in piece.ends:
                    pos = self.positions(x)
                    d = (
                        self.axes[pair.a.body].direction * pos[pair.a.body]
                        - self.axes[pair.b.body].direction * pos[pair.b.body]
                    )
                    v = sorted(dot(z + d - b.a, t) for z in (a.a, a.b))
                    if min(b.length, v[1]) - max(0.0, v[0]) <= EPS:
                        raise ValueError(f"{pair.key}: wedge leaves a finite guide edge")
            for pair in self.cams:
                self._verify_cam(pair, piece)

    def _verify_cam(self, pair, piece):
        a, b = pair.a.segments[0], pair.b.segments[0]
        axis = self.axes[pair.a.body]
        pivot = self.index[pair.a.body]
        proj = self.projections[pair.a.body]
        t = unit(b.b - b.a)
        n = b.normal(b.a)
        # For a projection-affine slide, tangential contact position has
        # the form h sin(phi)+k cos(phi)+c. Its extrema are analytic.
        left_bound, right_bound = sorted(proj.angle(x[pivot]) for x in piece.ends)
        idx = self.index[pair.b.body]
        direction = self.axes[pair.b.body].direction
        w0, wv = piece.x[pivot], piece.v[pivot]
        moving = piece.moving(pivot)
        ratio = piece.v[idx] / wv if moving else 0.0
        d = dot(t, direction)
        v = a.c - axis.center
        k = dot(v, t) - ratio * d * proj.a
        j = cross(v, t) - ratio * d * proj.b
        driven = self.projections.get(pair.b.body)
        if driven is not None:
            k = dot(v, t) - d * driven.natural.a
            j = cross(v, t) - d * driven.natural.b
        cands = [left_bound, right_bound]
        for angle in _circle_roots(j, -k, 0.0):
            value = angle + tau * math.ceil((left_bound - angle) / tau)
            if left_bound < value < right_bound:
                cands.append(value)
        for phi in cands:
            roller = axis.move(a.c, phi)
            slide = [piece.x[idx] + ratio * (proj.value(phi) - w0)]
            if driven is not None:
                slide = [driven.angle(proj.value(phi))]
            elif not moving:
                slide = [x[idx] for x in piece.ends]
            for move in slide:
                s = dot(roller - b.a, t) - move * d
                if s < -EPS or s > b.length + EPS:
                    raise ValueError(f"{pair.key}: projected contact leaves the cam face")
        if not a.full and a.r > 0:
            # The normal rotates continuously through right_bound-left_bound on the roller.
            mid = (left_bound + right_bound) / 2
            p = a.c - turn(-mid) * n * a.r
            if (
                not a.contains(p)
                or min(a.param(p), 1 - a.param(p)) * abs(a.sweep)
                < (right_bound - left_bound) / 2 - 1e-10
            ):
                raise ValueError(f"{pair.key}: required roller arc is trimmed")
        if not all(
            _support_interval(s, a.c, n, a.r, left_bound, right_bound)
            for s in self.cam_profiles[pair.key]
        ):
            raise ScopeViolation(f"{pair.key}: cam support changes along the stroke")

    def blocked_path(self, c):
        path = continuation(
            self.H, self.gradient, self.constraints, 0.0, 1.0, 0.0, self.Q, (self.sign, c, 0.0)
        )
        self.validate(path)
        if self.sign * path[-1].at(self.Q)[-1] < c - EPS:
            raise ValueError("no stable contact on the tooth crest")
        return path

    def escape(self, c):
        path = continuation(
            self.H, self.gradient, self.constraints, self.Q, 0.0, c, self.U, (self.sign, 0.0, 1.0)
        )
        self.validate(path)
        for p in path:
            for t in (p.lo, p.hi):
                x = p.at(t)
                if abs(x[-1] * self.sign - t) > EPS:
                    raise ValueError("spring cannot bring the follower into the opening pocket")
            # dE/dt is affine and nondecreasing because the Hessian is PSD.
            if (self.H @ p.at(p.hi) + self.gradient) @ p.v > 1e-8 or (
                self.H @ p.at((p.lo + p.hi) / 2) + self.gradient
            ) @ p.v >= -1e-10:
                raise ValueError("elastic energy does not strictly fall on release into the pocket")
        if not any(
            self.lengths[k].at(path[-1].at(self.U)) - self.lengths[k].at(path[0].at(c)) > EPS
            for k in self.springs
        ):
            raise ValueError("no measured spring compression available for crest overtravel")
        return path
