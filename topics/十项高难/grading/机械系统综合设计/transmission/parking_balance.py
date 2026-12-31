"""Three-dimensional §6.2 equilibrium, Coulomb friction and tie-breaking.

Each normal has one generator in sliding contact or the two edges of the
closed friction interval at rest. Their nonnegative coefficients add to the
normal force. The rod direction is eliminated analytically about the measured
hole centre. A rotary support's four transverse equilibrium equations decouple
from its free X moment; its actual reactions are allocated by loads.py.
"""

from __future__ import annotations

from dataclasses import dataclass
import math
import numpy as np
from scipy.linalg import qr
from scipy.optimize import linprog, minimize

from .parking_profiles import dot, xyz
from .parking_events import patches
from .parking_path import Unresolved

NORMAL_TOL_N = 1e-7


def _vector(z):
    return np.array([0.0, z.real, z.imag])


def _moment(r, f):
    # Exact cross product without the overhead of numpy.cross in tight loops.
    return np.array(
        [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
    )


def _friction(mu, slip):
    if not mu:
        return (0.0,)
    if abs(slip) < 1e-10:
        return (-mu, mu)
    return (-math.copysign(mu, slip),)


@dataclass(slots=True)
class Contact:
    key: str
    source: str
    a: str
    b: str
    p: np.ndarray
    n: np.ndarray
    t: np.ndarray
    friction: tuple
    area: float = 0.0
    x0: float | None = None
    x1: float | None = None
    seg: tuple = ()

    def generators(self):
        return np.array([self.n + k * self.t for k in self.friction])


def _record(part, point, force, source, ref, lo=None, hi=None):
    return dict(
        part=part,
        source=source,
        ref=ref,
        point_mm=point.tolist(),
        force_N=force.tolist(),
        moment_Nm=[0.0, 0.0, 0.0],
        x0=float(point[0]) if lo is None else lo,
        x1=float(point[0]) if hi is None else hi,
    )


def _solve(c, A, b):
    sol = linprog(
        c,
        A_eq=A,
        b_eq=b,
        method="highs-ds",
        bounds=(0.0, None),
        options={"primal_feasibility_tolerance": 1e-8, "dual_feasibility_tolerance": 1e-8},
    )
    if not sol.success:
        # Redundant opposed guides and the optimum-face equality are
        # sometimes classified as inconsistent by the presolver.
        sol = linprog(
            c,
            A_eq=A,
            b_eq=b,
            method="highs-ds",
            bounds=(0.0, None),
            options={
                "presolve": False,
                "primal_feasibility_tolerance": 1.0e-8,
                "dual_feasibility_tolerance": 1.0e-9,
            },
        )
    if not sol.success:
        if sol.status == 2:
            raise ValueError("no compressive equilibrium under the applied torque and friction")
        if sol.status == 3:
            raise ValueError("unbounded reaction at the specified parking position")
        raise Unresolved(f"contact equilibrium unresolved ({sol.message})")
    residual = np.max(abs(A @ sol.x - b), initial=0.0)
    if residual > 1e-6 or min(sol.x, default=0.0) < -1e-7:
        raise Unresolved(f"parking equilibrium residual {residual:.8g} N")
    return sol


def _independent(A, b):
    _, R, p = qr(A.T, mode="economic", pivoting=True)
    rank = int(np.count_nonzero(abs(np.diag(R)) > 1e-10 * max(1.0, np.linalg.norm(R, np.inf))))
    return A[p[:rank]], b[p[:rank]]


def _refine(A, b, x):
    """Improve wrench residuals without changing the physical contact set.

    Project the reactions back onto the equilibrium equalities on each
    positive support. The outer LP optimum must be preserved to roundoff.
    """
    best = x.copy()
    error = np.linalg.norm(A @ best - b, np.inf)
    for cutoff in (1.0e-7, 1.0e-11, 0.0):
        keep = x > cutoff
        if not np.any(keep):
            continue
        z = np.where(keep, x, 0.0)
        for _ in range(3):
            change = np.linalg.lstsq(A[:, keep], b - A @ z, rcond=2.0e-12)[0]
            z[keep] += change
            if np.min(z) < -1.0e-10:
                break
            z = np.maximum(z, 0.0)
            residual = np.linalg.norm(A @ z - b, np.inf)
            if residual < error and np.linalg.norm(z - x, np.inf) <= 2.0e-7:
                best, error = z.copy(), residual
        if error < 2e-11:
            break
    return best


def _min_norm(Q, A, b, seed):
    """Project onto the extremal face with the specified squared-force norm."""
    M, u = _independent(A, b)
    if len(u) == len(seed):
        return seed
    # Bound variables forced to zero by equilibrium are initially free.
    # A primal active-set projection permits degeneracy at zero reactions.
    x = seed.copy()
    frozen = set()
    seen = set()
    for _ in range(len(x) * 5 + 10):
        token = tuple(sorted(frozen))
        if token in seen:
            break
        seen.add(token)
        free = [j for j in range(len(x)) if j not in frozen]
        E = M[:, free]
        H = Q[np.ix_(free, free)]
        K = np.block([[H, -E.T], [E, np.zeros((len(u), len(u)))]])
        # Constraints may lose rank on a lower-dimensional simplex face.
        z = np.linalg.lstsq(K, np.r_[np.zeros(len(free)), u], rcond=2e-12)[0]
        trial = np.zeros_like(x)
        trial[free] = z[: len(free)]
        if np.max(abs(A @ trial - b), initial=0.0) > 1e-6:
            break
        bad = [i for i in free if trial[i] < -1e-7]
        if bad:
            alpha, j = min((max(0.0, x[i]) / (max(0.0, x[i]) - trial[i]), i) for i in bad)
            x = (1 - alpha) * x + alpha * trial
            frozen.add(j)
            x[j] = 0.0
            continue
        x = np.maximum(trial, 0.0)
        multipliers = Q @ x - M.T @ z[len(free) :]
        neg = [(multipliers[j], j) for j in frozen if multipliers[j] < -1e-7]
        if not neg:
            if np.max(abs(A @ x - b), initial=0.0) <= 2e-6:
                return x
            break
        frozen.remove(min(neg)[1])
    # Degenerate bases with equivalent contact generators can cycle. Solve
    # the same positive-definite problem in scaled coordinates in that case.
    size = max(1.0, np.max(seed))
    x0 = seed / size
    sol = minimize(
        lambda y: 0.5 * y @ Q @ y,
        x0,
        jac=lambda y: Q @ y,
        method="SLSQP",
        constraints={"type": "eq", "fun": lambda y: M @ y - u / size, "jac": lambda y: M},
        bounds=[(0.0, None)] * len(x0),
        options={"ftol": 1.0e-13, "maxiter": 350},
    )
    candidate = size * sol.x
    if sol.success and np.max(abs(A @ candidate - b), initial=0.0) < 1e-6:
        return candidate
    raise Unresolved("minimum-norm support allocation did not converge")


class Balance:
    """Construct one actual equilibrium and expose each prescribed extremum."""

    def __init__(
        self, m, guides, x, theta, torque, mu, velocity=None, *, detached=False,
        locks_override=None, arriving=False
    ):
        self.m = m
        self.x = x
        self.pos = m.positions(x)
        self.pos[m.output] = float(theta)
        self.pos[m.base] = 0.0
        self.v = {} if velocity is None else m.velocity(x, velocity)
        self.mu, self.torque, self.theta = mu, torque, theta
        self.guides = guides
        self.contacts = []
        self.fixed = []
        self.ctx = m.ctx
        self.hole = np.array(self.ctx.park["hole"]["center"], float)
        self.hole += _vector(m.axes[m.rod].direction) * self.pos[m.rod]
        self.rod_dir = _vector(m.axes[m.rod].direction)
        self.origins = {}
        self.slices = {}
        start = 0
        for body in (*m.names, m.output):
            axis = m.axes[body]
            if axis.center is not None:
                origin = np.array(xyz(0.0, axis.center))
                count = 1
            elif body == m.rod:
                # The actuator travels on a line passing through this point.
                # Keeping the origin fixed also simplifies interval bounds.
                origin = np.asarray(self.ctx.park["hole"]["center"], float)
                count = 5
            else:
                origin = np.asarray(guides[body][0].g["center"])
                count = 6
            self.origins[body] = origin
            self.slices[body] = slice(start, start + count)
            start += count
        self.dim = start
        self.arriving = arriving
        self._working(m.pairs, False)
        if not detached:
            if locks_override is not None:
                self.contacts.extend(locks_override)
            else:
                self._working(m.locks, True)
        self.guide_sources = []
        for body, faces in guides.items():
            slip = self.v.get(body, 0.0)
            for f in faces:
                for j, p in enumerate(f.points(self.pos[body])):
                    self.guide_sources.append((f, j))
                    self.contacts.append(
                        Contact(
                            f.jid,
                            "guide",
                            *f.hosts(p, self.pos[body]),
                            p,
                            -f.n,
                            f.d,
                            _friction(mu, slip),
                        )
                    )
        self._assemble()

    def _working(self, pairs, lock):
        for pair in pairs:
            a, b = pair.a.body, pair.b.body
            A, B = self.m.axes[a], self.m.axes[b]
            p1 = pair.a.at(A, self.pos[a])
            p2 = pair.b.at(B, self.pos[b])
            for p in patches(p1, p2):
                speed = A.speed(p.p) * self.v.get(a, 0.0) - B.speed(p.p) * self.v.get(b, 0.0)
                vn = dot(speed, p.n)
                if vn > 1.0e-8:
                    continue  # contact has opened in the attempted direction
                if vn < -1.0e-8:
                    # Evaluate the incoming one-sided force before a stop
                    # closes. The next segment checks its own outgoing law.
                    if self.arriving:
                        continue
                    raise ValueError(f"{pair.key}: attempted release enters solid material")
                tang = 1j * p.n
                self.contacts.append(
                    Contact(
                        pair.key,
                        "park_lock" if lock else "park_contact",
                        pair.a.part,
                        pair.b.part,
                        np.asarray(xyz(pair.x, p.p)),
                        _vector(p.n),
                        _vector(tang),
                        _friction(self.mu, dot(speed, tang)),
                        p.length * pair.width,
                        pair.lo,
                        pair.hi,
                        (p.i, p.j),
                    )
                )

    def _wrench(self, col, body, p, force):
        if body == self.m.base:
            return 0.0
        moment = _moment(p - self.origins[body], force) / 100.0
        idx = self.slices[body]
        if self.m.axes[body].center is not None:
            col[idx] += moment[0]
        elif body == self.m.rod:
            # Remove translation along the rod. Its residual is precisely
            # the negative of the force required at the measured hole.
            side = -self.rod_dir[2] * force[1] + self.rod_dir[1] * force[2]
            col[idx] += np.array([force[0], side, *moment])
            return -float(force @ self.rod_dir)
        else:
            col[idx.start : idx.start + 3] += force
            col[idx.start + 3 : idx.stop] += moment
        return 0.0

    def _assemble(self):
        m = self.m
        B = self.ctx.body_of
        known = np.zeros(self.dim)
        known[self.slices[m.output]] = self.torque * 10.0
        self.r0 = 0.0
        for key, s in m.springs.items():
            length = m.lengths[key].at(self.x)
            f = s["k"] * (s["free"] - length)
            d = np.asarray(s["axis"], float)
            p = np.asarray(s["origin"], float)
            seat = B[s["parts"][0]]
            p = p + _vector(m.axes[seat].direction) * self.pos[seat]
            for j, name in enumerate(s["parts"]):
                q = p + d * length * j
                force = d * (f if j else -f)
                self.r0 += self._wrench(known, B[name], q, force)
                self.fixed.append(_record(name, q, force, "spring", key))
        self.b = -known
        n = sum(len(c.friction) for c in self.contacts)
        self.A = np.zeros((self.dim, n))
        self.r = np.zeros(n)
        self.Q = np.zeros((n, n))
        self.groups = []
        self.lock_groups = []
        i = 0
        for c in self.contacts:
            G = c.generators()
            idx = slice(i, i + len(G))
            self.Q[idx, idx] = G @ G.T
            self.groups.append((c, idx, G))
            if c.source == "park_lock":
                self.lock_groups.append((c, idx))
            for f in G:
                self.r[i] = self._wrench(self.A[:, i], B[c.a], c.p, f) + self._wrench(
                    self.A[:, i], B[c.b], c.p, -f
                )
                i += 1
        if self.torque and not self.lock_groups:
            raise ValueError("no locking flank available to react the applied output torque")
        self.primary = None

    def minimum(self):
        if self.primary is None:
            self.primary = _solve(np.ones_like(self.r), self.A, self.b)
        return self.primary

    def extreme(self, objective, *, allocate=False):
        """Maximize a linear functional over the minimum-normal-force face."""
        first = self.minimum()
        A = np.vstack([self.A, np.ones(len(self.r))])
        b = np.r_[self.b, first.fun]
        try:
            sol = _solve(-objective, A, b)
            x = sol.x
            dual = sol.lower.marginals
        except ValueError as err:
            # The primary optimum is already a feasibility witness. If
            # the extra sum row is algebraically redundant or nearly so,
            # use complementary slackness instead. Every optimum has zero
            # reaction on generators with strictly positive reduced cost.
            active = (first.lower.marginals <= 1.0e-8) | (first.x > 1.0e-9)
            try:
                compact, rhs = _independent(self.A[:, active], self.b)
                sol = _solve(-objective[active], compact, rhs)
                x = np.zeros_like(objective)
                x[active] = sol.x
                dual = np.full_like(objective, np.inf)
                dual[active] = sol.lower.marginals
                if np.max(abs(A @ x - b), initial=0.0) > 1.0e-6:
                    raise Unresolved("reduced contact face no longer satisfies primary optimum")
            except ValueError as secondary:
                raise Unresolved(
                    f"minimum-normal face is ill-conditioned at q={self.x[0]:.10g} mm: {secondary}"
                ) from err
        if allocate:
            # Positive reduced costs at either optimum force those
            # generators to zero. Removing them prevents singular sets of
            # opposing guide normals from cycling in the norm projection.
            E, rhs = np.vstack([A, objective]), np.r_[b, -sol.fun]
            active = ((first.lower.marginals <= 1.0e-8) & (dual <= 1.0e-8)) | (x > 1.0e-9)
            try:
                z = np.zeros_like(x)
                z[active] = _min_norm(self.Q[np.ix_(active, active)], E[:, active], rhs, x[active])
                if np.max(abs(E @ z - rhs), initial=0.0) > 1.0e-6:
                    raise Unresolved("residual on restricted optimal contact face")
                x = z
            except (Unresolved, np.linalg.LinAlgError):
                x = _min_norm(self.Q, E, rhs, x)
            x = _refine(self.A, self.b, x)
        return float(-sol.fun), x

    def rod(self, withdraw=False, *, allocate=False):
        _, x = self.extreme(-self.r if withdraw else self.r, allocate=allocate)
        return float(self.r @ x + self.r0), x

    def pressure(self, *, allocate=False):
        rows = []
        for c, idx in self.lock_groups:
            objective = np.zeros(len(self.r))
            objective[idx] = 1.0
            value, x = self.extreme(objective, allocate=allocate)
            limit = min(
                float(self.ctx.materials[self.ctx.parts[n].material]["bearing_MPa"])
                for n in (c.a, c.b)
            )
            p = value / c.area if c.area > 1e-10 else (math.inf if value > NORMAL_TOL_N else 0.0)
            rows.append(
                (
                    dict(
                        joint=c.key,
                        parts=[c.a, c.b],
                        normal_N=value,
                        area_mm2=c.area,
                        stress_MPa=p,
                        limit_MPa=limit,
                        utilization=p / limit,
                        point_mm=c.p.tolist(),
                        normal=c.n.tolist(),
                        segments=list(c.seg),
                    ),
                    x,
                )
            )
        if not rows or not any(r["normal_N"] > NORMAL_TOL_N for r, _ in rows):
            raise ValueError("no effective loaded locking surface")
        return rows

    def export(self, x):
        loads = list(self.fixed)
        for c, idx, G in self.groups:
            if x[idx].sum() <= NORMAL_TOL_N:
                continue
            force = x[idx] @ G
            for part, f in ((c.a, force), (c.b, -force)):
                loads.append(_record(part, c.p, f, c.source, c.key, c.x0, c.x1))
        R = float(self.r0 + self.r @ x)
        loads.append(_record(self.ctx.inputs["rod"], self.hole, R * self.rod_dir, "rod", "rod"))
        return dict(
            torque_Nm=float(self.torque),
            positions={k: v for k, v in self.pos.items() if k != self.m.base},
            loads=loads,
            rod_N=R,
            normal_sum_N=float(x.sum()),
            equilibrium_residual_N=float(np.max(abs(self.A @ x - self.b), initial=0.0)),
        )
