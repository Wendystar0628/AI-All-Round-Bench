"""Part-level six-component equilibrium, with unilateral reaction directions.

Length is mm.  A wrench is stored as (Fx,Fy,Fz,Mx,My,Mz), the moments
being in N mm about its own point.  Each column carries one newton of
a force or 100 N mm of a free couple per unit coefficient, so the Euclidean
norm is exactly the section 3.5 objective.  Neither a STEP seam nor a second
declaration of the same fastener should add a column.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import numpy as np
from scipy.optimize import linprog, minimize


def vector(v):
    a = np.asarray(v, float)
    if a.shape != (3,) or not np.isfinite(a).all():
        raise ValueError("无效的三维矢量")
    return a


def unit(v):
    v = vector(v)
    n = np.linalg.norm(v)
    if n < 1e-10:
        raise ValueError("受力方向未确定")
    return v / n


def perpendicular(axis):
    d = unit(axis)
    a = unit(np.cross(d, np.eye(3)[np.argmin(abs(d))]))
    return np.asarray((a, np.cross(d, a)))


def _skew(p):
    x, y, z = p
    return np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]], float)


@dataclass
class Action:
    """An oriented action on a single part in the initial body frame."""

    part: str
    point: np.ndarray
    force: np.ndarray
    moment: np.ndarray
    source: str
    ref: str
    region: dict = field(default_factory=dict)

    def __post_init__(self):
        self.point = vector(self.point)
        self.force = vector(self.force)
        self.moment = vector(self.moment)

    def about(self, origin):
        m = self.moment + _skew(self.point - origin) @ self.force
        return np.concatenate((self.force, m / 100))

    def twist(self, axis):
        return float(self.moment[0] + (self.point[1] - axis[1]) * self.force[2]
                     - (self.point[2] - axis[2]) * self.force[1])


@dataclass
class Joint:
    """One physical junction.  Directions are actions on parts[0].

    A missing second part denotes the front face's external fixture.
    The second part receives equal and opposite actions, at the same point.
    """

    parts: tuple
    source: str
    ref: str
    point: np.ndarray
    directions: np.ndarray
    positive: tuple = ()
    data: dict = field(default_factory=dict)

    def __post_init__(self):
        self.point = vector(self.point)
        self.directions = np.asarray(self.directions, float)
        if (len(self.parts) not in (1, 2) or len(set(self.parts)) != len(self.parts)
                or self.directions.ndim != 2 or self.directions.shape[1] != 6
                or not np.isfinite(self.directions).all()):
            raise ValueError("无效的接头或受力基向量")

    @classmethod
    def make(cls, parts, source, ref, point, forces=(), moments=(), positive=(), **data):
        vectors = []
        for a in forces:
            vectors.append(np.r_[unit(a), np.zeros(3)])
        for a in moments:
            vectors.append(np.r_[np.zeros(3), 100 * unit(a)])
        return cls(tuple(parts), source, ref, point, np.asarray(vectors), tuple(positive), data)

    def actions(self, coeff, reference_N=0.):
        v = coeff @ self.directions
        for i, part in enumerate(self.parts):
            sign = -1 if i else 1
            region = self.data.get("regions", {}).get(part, {})
            yield Action(part, self.point, sign * v[:3], sign * v[3:], self.source, self.ref,
                         dict(region, solve_reference_N=reference_N))


class InfeasibleBalance(ValueError):
    """The assembled equations admit no physical reaction vector."""


class MinNorm:
    """Projection onto Ax=b and x[positive]>=0, with a reusable factorization.

    The row-space solution is orthogonal to every feasible correction.
    SciPy solves the dual QP over unilateral directions only.  Independently
    check the contact set against the original equilibrium and KKT conditions.
    """

    def __init__(self, A, positive=()):
        self.A = np.asarray(A, float)
        self.pos = np.asarray(positive, int)
        if self.A.ndim != 2 or not np.isfinite(self.A).all():
            raise ValueError("非法平衡矩阵")
        u, s, v = np.linalg.svd(self.A, full_matrices=False)
        rank = int(np.count_nonzero(s > max(s, default=0.0) * 2e-12))
        self.rank = rank
        self.right = v[:rank]
        self.project = u[:, :rank].T / s[:rank, None]
        self.basis = self.right[:, self.pos]
        self.gram = np.eye(len(self.pos)) - self.basis.T @ self.basis
        self.gram = (self.gram + self.gram.T) / 2
        self.warm = ()

    def _certify(self, x, h, active):
        # A warm set saves the optimisation only if it is still optimal for
        # this load. Solve once on the proposed face, including redundant stops.
        if not len(active):
            return None
        g = self.gram[np.ix_(active, active)]
        y = np.linalg.lstsq(g, -h[active], rcond=1e-11)[0]
        if (np.min(y) < -2e-11 or np.max(abs(g @ y + h[active])) > 1e-10
                or np.min(h + self.gram[:, active] @ y) < -2e-11):
            return None
        out = x - self.right.T @ (self.basis[:, active] @ y)
        out[self.pos[active]] += y
        self.warm = tuple(active)
        return out

    def _unilateral(self, x, rhs):
        h = x[self.pos]
        if min(h, default=0) >= -2e-11:
            return x
        if self.warm:
            cached = self._certify(x, h, list(self.warm))
            if cached is not None:
                return cached

        # G is the restriction of the orthogonal nullspace projector to
        # unilateral directions.  The dual is min 1/2 y'G y + h'y, y >= 0.
        # Scaling h changes the multiplier scale but not its support.
        linear = h / np.max(abs(h))
        sol = minimize(lambda y: (0.5 * (self.gram @ y) + linear) @ y,
                       np.zeros_like(h), jac=lambda y: self.gram @ y + linear,
                       bounds=[(0., None)] * len(h), method="SLSQP",
                       options={"ftol": 1.e-10, "maxiter": 80})
        if sol.success and np.isfinite(sol.x).all():
            candidate = self._certify(x, h, np.flatnonzero(sol.x > 1.e-9).tolist())
            if candidate is not None:
                return candidate
        # A singular dual or failed optimiser is not proof of infeasibility.
        return self._degenerate(rhs)

    def _degenerate(self, rhs):
        n = self.A.shape[1]
        bounds = [(None, None)] * n
        for j in self.pos:
            bounds[j] = (0, None)
        r = linprog(np.zeros(n), A_eq=self.right, b_eq=rhs, bounds=bounds, method="highs")
        if r.status == 2:
            raise InfeasibleBalance("单向接触与平衡条件不相容")
        if not r.success:
            raise RuntimeError(f"solver failed: HiGHS 反力可行性未确认 ({r.message})")
        cons = {"type": "eq", "fun": lambda x: self.right @ x - rhs,
                "jac": lambda x: self.right}
        opt = minimize(lambda x: 0.5 * (x @ x), r.x, jac=lambda x: x,
                       constraints=cons, method="SLSQP", bounds=bounds,
                       options={"ftol": 1e-13, "maxiter": max(200, 3*n)})
        # Solve again on the free set.  Check both primal and dual
        # feasibility; optimizer termination alone is not evidence.
        active = self.pos[opt.x[self.pos] <= 1e-9]
        free = np.ones(n, dtype=bool)
        free[active] = False
        sub = self.right[:, free]
        x = np.zeros(n)
        x[free] = np.linalg.lstsq(sub, rhs, rcond=2e-12)[0]
        if (not np.isfinite(x).all() or np.max(abs(self.right @ x - rhs), initial=0) > 3e-10
                or np.min(x[self.pos], initial=0) < -2e-10):
            raise RuntimeError("solver failed: 单向反力求解未收敛")
        dual = linprog(np.zeros(self.rank), A_eq=sub.T, b_eq=x[free],
                       A_ub=self.right[:, active].T, b_ub=np.zeros(len(active)),
                       bounds=(None, None), method="highs")
        if not dual.success:
            raise RuntimeError("solver failed: 未证实冗余接头的最小范数分载")
        return x

    def solve(self, b, reference=1.):
        b = np.asarray(b, float)
        if b.shape != (self.A.shape[0],) or not np.isfinite(b).all():
            raise ValueError("外载矢量无效")
        # The data for the backward error are the applied wrenches.
        # Near perfect cancellation, the tiny assembled RHS alone does
        # not have their scale (or their floating-point accuracy).
        scale = max(1.0,float(reference),np.max(abs(b), initial=0.0))
        f = b / scale
        rhs = self.project @ f
        x = self.right.T @ rhs
        if np.max(abs(self.A @ x - f), initial=0.0) > 5e-10:
            raise InfeasibleBalance("实体连接无法平衡各件受力和力矩")
        x = self._unilateral(x, rhs)
        if (not np.isfinite(x).all() or np.max(abs(self.A @ x - f), initial=0.0) > 8e-10
                or np.min(x[self.pos], initial=0.0) < -2e-10):
            raise RuntimeError("solver failed: 接头反力残差超限")
        x[self.pos] = np.maximum(0.0, x[self.pos])
        return x * scale


class Body:
    """An assembly of rigidly joined massive parts and physical reactions."""

    def __init__(self, parts, joints, origin=(0, 0, 0)):
        self.org = vector(origin)
        self.parts = tuple(parts)
        self.joints = tuple(joints)
        self.rows = {p: slice(6*i, 6*i+6) for i, p in enumerate(self.parts)}
        self.cols = []
        n = sum(len(j.directions) for j in self.joints)
        a = np.zeros((6 * len(self.parts), n))
        k, positive = 0, []
        for j in self.joints:
            c = slice(k, k + len(j.directions))
            self.cols.append(c)
            d = j.directions.T.copy()
            d[3:] = (d[3:] + _skew(j.point - self.org) @ d[:3]) / 100
            for i, p in enumerate(j.parts):
                a[self.rows[p], c] = d if i == 0 else -d
            positive.extend(k+i for i in j.positive)
            k = c.stop
        self.solver = MinNorm(a, positive)
        self._last = None

    def _loads(self, actions):
        f = np.zeros(6 * len(self.parts))
        if isinstance(actions, (list, tuple)) and len(actions) >= 8:
            # Apply the same skew matrices to the entire stack of wrenches.
            # Unbuffered subtraction preserves repeated members and the
            # original order, including near-cancelling force pairs.
            x, y, z = (np.asarray([a.point for a in actions]) - self.org).T
            skew = np.zeros((len(actions), 3, 3))
            skew[:,0,1], skew[:,0,2] = -z, y
            skew[:,1,0], skew[:,1,2] = z, -x
            skew[:,2,0], skew[:,2,1] = -y, x
            force = np.asarray([a.force for a in actions])
            moment = np.asarray([a.moment for a in actions]) + (skew @ force[...,None])[...,0]
            w = np.concatenate((force, moment/100), axis=1)
            indices = [self.rows[a.part].start // 6 for a in actions]
            np.subtract.at(f.reshape(-1,6), indices, w)
            return f, max(1., float(np.max(abs(w))))
        reference = 1.
        for e in actions:
            w = e.about(self.org)
            rows = self.rows[e.part]
            f[rows] -= w
            reference = max(reference,float(np.max(abs(w))))
        return f, reference

    def _coefficients(self, actions):
        f, reference = self._loads(actions)
        # The factorization is immutable. A repeated right-hand side is
        # reusable only with the same error scale and contact active set.
        key = f.tobytes(), reference, self.solver.warm
        if self._last is not None and self._last[0] == key:
            _, coeff, self.solver.warm, self.evidence = self._last
            return coeff
        coeff = self.solver.solve(f,reference)
        residual = abs(self.solver.A @ coeff - f).reshape(-1,6)
        peak = float(np.max(residual,initial=0.))
        datum = max(reference,float(np.max(abs(f),initial=0.)))
        self.evidence = dict(
            residual_N=float(np.max(residual[:,:3],initial=0.)),
            residual_Nm=float(np.max(residual[:,3:],initial=0.))*.1,
            reference_N=datum, relative_residual=peak/datum,
        )
        if peak > 1e-9*datum:
            raise RuntimeError("solver failed: 单向力投影后平衡残差超限")
        self._last = key, coeff, self.solver.warm, self.evidence
        return coeff

    def reactions(self, actions, *, rated_only=False):
        coeff = self._coefficients(actions)
        for j, c in zip(self.joints, self.cols):
            if rated_only and j.source not in ("spline", "fastener", "weld"):
                continue
            yield j, tuple(j.actions(coeff[c], self.evidence["reference_N"]))
