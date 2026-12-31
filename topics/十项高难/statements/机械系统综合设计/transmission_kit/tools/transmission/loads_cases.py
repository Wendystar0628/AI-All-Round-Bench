"""Assemble the certified drive and parking actions, solve, return cut loads."""

from __future__ import annotations

from collections import defaultdict
from math import fsum, isfinite
import numpy as np

from common.resolution import FIT, ROUND_OFF

from .loads_model import BAD, RPM, SOLVE_RTOL, MeshAction, error, finite, gamma, positive, turn, xyz, yz
from .loads_phase import Wave


# ISO 21940-11, Table 1, gear reference. Only the static first moment is
# assessed here. Both absolute angular rates excite a carried body.
BALANCE_G_MM_S = 6.3


def _torque_bound(signal):
    return fsum(abs(v) if k else abs(v.imag) for k, v in signal.items())


def _record(source, ref, part, x, point, force, *, local=None, width=0.0):
    row = dict(
        source=source, ref=ref, part=part, point_mm=xyz(x, point),
        force_N=xyz(0, force), moment_Nm=[0.0] * 3, x0=x-width/2, x1=x+width/2,
    )
    if local is not None:
        row["local_force_N"] = xyz(0, local)
    return row


def _travel(ctx, engaged):
    """Signed displacement, including the centre shift of a compressed spring."""
    shifts, followers = {}, {}
    for name in engaged:
        data = ctx.element_data.get(name, {})
        if not data.get("ok"):
            continue
        sign = finite(data.get("direction", [1.0])[0])
        for p, u in data.get("travel_mm", {}).items():
            shifts[p] = finite(u) * sign
            body = ctx.body_of.get(p)
            if ctx.bodies.get(body, {}).get("motion") in ("slide", "spin_slide"):
                followers[body] = shifts[p]
        for p, spring in data.get("springs", {}).items():
            shifts[p] = 0.5 * (finite(spring["dx0"]) + finite(spring["dx1"]))
    for part, body in ctx.body_of.items():
        if body in followers:
            shifts.setdefault(part, followers[body])
    return shifts


class Case:
    """One state and torque/speed level. Matrices map phase waves to forces."""

    def __init__(self, layout, state, kind):
        self.layout = layout
        self.state = state
        self.kind = kind
        self.ctx = ctx = layout.ctx
        self.kin = kin = ctx.states[state]
        prefix = "duty_" if kind == "duty" else ""
        self.speed = {**kin.get("speed", {}), ctx.base: 0.0}
        self.rpm = {**kin.get(prefix+"rpm", {}), ctx.base: 0.0}
        if kind == "zero":
            self.rpm = dict.fromkeys(self.rpm, 0.0)
        self.span = positive(kin["span"])
        self.errors = defaultdict(list, {b: list(v) for b, v in layout.body_errors.items()})
        self.failures = dict(layout.failures)
        self.nominal, self.local = {}, {}
        self.residuals, self.torsion, self.internal = {}, {}, {}
        self.orbit_balance, self.inertial_harmonics = {}, {}
        self.inertial_reference_Nm = defaultdict(float)
        self.waves, self.columns, self.owners = [], [], []
        self.meshes, self.inertias = [], []
        self.working_x = {}
        for b in layout.bodies:
            if b not in self.speed or b not in self.rpm:
                self.errors[b].append(f"{b} 未取得稳态转速")
        self._check_axial()
        self._meshes(kin.get(prefix+"mesh", {}))
        if kind != "zero":
            self._inertias()
        self._solve()

    def _check_axial(self):
        # The certified steel host contains BOTH cylinder and backplate, the
        # return seat and release stop. A friction plate has opposite face
        # forces at identical projected centres. Summing each body therefore
        # cancels all axial terms (including their bending moments) exactly.
        # Unloaded opposing stops may not be used to invent a preload couple.
        ctx = self.ctx
        for name in getattr(ctx, "logic", {}).get("physical_elements", ctx.elements):
            element = ctx.elements[name]
            data = self.ctx.element_data.get(name, {})
            # Pressure magnitude, oil-path and seal checks are independent
            # of the paired action along one axis. A measured force return
            # path suffices even on a dry bench.
            # An open pack returns against its measured release stop (in
            # data["ok"]). Only an applied pack reacts through the ring.
            released = "engaged" in self.kin and name not in self.kin["engaged"]
            ok = bool(data.get("mechanical_ok") or (
                data.get("ok") and (released or data.get("checks", {}).get("ring"))
                and data.get("fs0") is not None and data.get("fs1") is not None
            ))
            self.internal[name] = ok
            if not ok:
                for p in (element.get("cylinder"), element.get("backplate")):
                    body = self.layout.host_of(p)
                    if body in self.layout.bodies:
                        self.errors[body].append(f"{name} 的轴向合力及反力路径未证实")

    def _column(self, wave, jid=None):
        idx = len(self.waves)
        self.waves.append(wave)
        self.columns.append([])
        self.owners.append(jid)
        return idx

    def _meshes(self, forces):
        ctx = self.ctx
        for jid in self.layout.meshes:
            try:
                action = MeshAction.make(ctx, jid, forces[jid], self.speed)
                self.meshes.append(action)
                if not action.vector:
                    continue
                idx = self._column(Wave(self.speed[action.carrier]), jid)
                mod = self._column(action.wave, jid) if action.wave is not None else None
                for body, sign in zip(action.bodies, (1, -1)):
                    self.columns[idx].append((body, action.x, sign * action.vector))
                    if mod is not None:
                        self.columns[mod].append((body, action.x, sign * action.modulation))
            except BAD as exc:
                for p in ctx.joints[jid]["parts"]:
                    self.errors[self.layout.host_of(p)].append(f"{jid} {error(exc)}")

    def _inertias(self):
        ctx, layout = self.ctx, self.layout
        shift = _travel(ctx, self.kin.get("engaged", ()))
        slots = {}
        carried = defaultdict(list)
        incomplete = set(layout.incomplete_mass)

        def add(b, x, force, rotor):
            if not force:
                return
            if rotor not in slots:
                slots[rotor] = self._column(Wave(finite(self.speed[rotor])))
            self.columns[slots[rotor]].append((b, x, force))

        for part in sorted(ctx.parts):
            body = layout.host_of(part)
            if body not in layout.bodies:
                continue
            try:
                w = finite(self.rpm[body]) * RPM
                m = positive(ctx.mass[part])
                com = ctx.com[part]
                x0 = finite(com[0])
                x = x0 + shift.get(part, 0.0)
                own = yz(com) - layout.axes[body]
                # An eccentric spinning planet has two *absolute* angular
                # rates. Its orbital acceleration does not use the mesh rpm.
                spin = m * w*w * own / 1000
                orbital = 0j
                parent = layout.parent.get(body)
                if parent is not None:
                    orbit = layout.axes[body] - layout.axes[parent]
                    wp = finite(self.rpm[parent]) * RPM
                    orbital = m * wp*wp * orbit / 1000
                    add(body, x, orbital, parent)
                add(body, x, spin, body)
                if parent is not None:
                    carried[body].append((m, own))
                if orbital or spin:
                    self.working_x[part] = x
                    self.inertias.append((part, body, x0, yz(com), spin, orbital, parent))
            except BAD as exc:
                incomplete.add(body)
                self.errors[body].append(f"{part} {error(exc)}")
        torques = {}
        for body, parts in carried.items():
            if body in incomplete:
                continue
            parent = layout.parent[body]
            orbit = layout.axes[body] - layout.axes[parent]
            w1, w2 = self.rpm[body] * RPM, self.rpm[parent] * RPM
            omega = max(abs(w1), abs(w2))
            if not omega:
                continue
            mass = fsum(m for m, _ in parts)
            first = complex(fsum(m * v.real for m, v in parts),
                            fsum(m * v.imag for m, v in parts))
            offset = abs(first) / mass
            limit = max(FIT, BALANCE_G_MM_S / omega)
            ok = offset <= limit + ROUND_OFF
            arm = first.conjugate() * orbit / 1e6
            # Im(arm * exp(i dq theta)). The parent receives a different
            # moment, and simultaneous planets may cancel on that parent.
            delta = self.speed[parent] - self.speed[body]
            if delta < 0:
                delta, arm = -delta, -arm.conjugate()
            child, carrier = w2*w2 * arm, -w1*w1 * arm
            self.orbit_balance[body] = dict(
                ok=ok, carrier=parent, mass_kg=mass, eccentricity_mm=offset,
                spin_rad_s=w1, orbit_rad_s=w2, omega_rad_s=omega, limit_mm=limit,
                torque_bound_Nm=_torque_bound({delta: child}),
                carrier_torque_bound_Nm=_torque_bound({delta: carrier}))
            if not ok:
                self.errors[body].append(
                    f"{body} 偏轴构件质心偏心 {offset:.6g} mm 超过 G6.3 限值 {limit:.6g} mm")
            for host, amplitude, rate in ((body, child, w2), (parent, carrier, w1)):
                torques.setdefault(host, defaultdict(complex))[delta] += amplitude
                if ok:
                    self.inertial_harmonics.setdefault(host, defaultdict(complex))[delta] += amplitude
                    # Scale of m*w²*R² before subtracting the axis from the
                    # mass centres. The signed residual alone loses this scale.
                    self.inertial_reference_Nm[host] += mass * (rate * abs(orbit) / 1000)**2
        self.torsion = {b: _torque_bound(signal) for b, signal in torques.items()}

    def _solve(self):
        for frame in self.layout.frames:
            try:
                rhs = np.zeros((len(frame.indices)*2, len(self.waves)), dtype=complex)
                for k, actions in enumerate(self.columns):
                    for body, x, value in actions:
                        frame.add(rhs[:, k], body, x, value)
                answer, residual = frame.solve(rhs)
                for s in frame.supports:
                    # Unknown forces on a supporting shaft need not affect
                    # a child bearing. Accept independence only at exact
                    # zeros of the transfer matrix, never a small fitted value.
                    errors = set(self.errors[s.body])
                    if (s.other not in self.speed or s.other not in self.rpm
                            or s.other not in self.layout.axes):
                        errors.add(f"{s.other} 的运动未解")
                    if s.radial_points:
                        rows = frame.inverse[frame.map[s.sid], :]
                        for body, i in frame.indices.items():
                            if self.errors[body] and np.any(rows[:, i:i+2]):
                                errors.update(self.errors[body])
                    if errors:
                        self.failures[s.sid] = "，".join(sorted(errors))
                        continue
                    self.residuals[s.sid] = residual
                    if s.radial_points:
                        nominal = answer[frame.map[s.sid], :]
                        branch = self.layout.local[s.body]
                        # Exact superposition of the re-solve with only this
                        # branch's mesh columns amplified. Inertia stays fixed.
                        if branch:
                            factors = [gamma(self.ctx, j) if j in branch else 1.0
                                       for j in self.owners]
                            self.local[s.sid] = nominal * factors
                        else:
                            self.local[s.sid] = nominal
                        self.nominal[s.sid] = nominal
            except BAD as exc:
                for s in frame.supports:
                    self.failures[s.sid] = error(exc)

    def forces_at(self, theta):
        """Per-instance actions expressed back in assembly coordinates."""
        theta = finite(theta)
        if not 0 <= theta <= self.span + 1e-9:
            raise ValueError("转角在规定工作段之外")
        phase = {b: turn(finite(v) * theta) for b, v in self.speed.items()}
        axes = self.layout.axes

        def current_axis(b):
            if b not in self.layout.parent:
                return axes[b]
            parent = self.layout.parent[b]
            return axes[parent] + phase[parent] * (axes[b] - axes[parent])

        def original(b, point):
            return axes[b] + (point - current_axis(b)) * phase[b].conjugate()

        records = []
        for m in self.meshes:
            center = axes[m.carrier]
            point = center + (m.point - center) * phase[m.carrier]
            force = m.vector * phase[m.carrier]
            if m.wave is not None:
                force += m.modulation * m.wave.value(theta)
            for part, b, sign in zip(m.parts, m.bodies, (1, -1)):
                vector = sign * force * phase[b].conjugate()
                records.append(_record("mesh", m.jid, part, m.x, original(b, point),
                                       vector, local=vector*m.coeff, width=m.width))
        for part, body, x, com, own, orbital, parent in self.inertias:
            v = own
            if parent is not None:
                v += orbital * phase[parent] * phase[body].conjugate()
            row = _record("inertia", part, part, x, com, v)
            row["x_work_mm"] = self.working_x[part]
            records.append(row)
        values = np.array([w.value(theta) for w in self.waves], dtype=complex)
        for sid in sorted(self.nominal):
            s = self.layout.supports[sid]
            nominal, local = self.nominal[sid] @ values, self.local[sid] @ values
            for index, pt in enumerate(s.radial_points):
                # A rotating offset shaft centre belongs to the carrier.
                point = current_axis(s.body) + (yz(pt) - axes[s.body]) * phase[s.other]
                for p, b, sign in zip(s.point_parts[index], (s.body, s.other), (1, -1)):
                    v = sign * phase[b].conjugate()
                    records.append(_record("support", sid, p, pt[0], original(b, point),
                                           nominal[index]*v, local=local[index]*v))
        # Only certified first moments contribute to rotational inertia
        # relief. Never infer it from the net applied torque on the host.
        residual = {b: fsum((v * turn(k * theta)).imag for k, v in signal.items())
                    for b, signal in self.inertial_harmonics.items()}
        return dict(kind=self.kind, theta_rad=theta, forces=records, ok=not self.failures,
                    inertial_residual_Nm=residual,
                    inertial_reference_Nm=self.inertial_reference_Nm,
                    unresolved_supports=sorted(self.failures))


def _parking_record(layout, row, positions):
    ctx = layout.ctx
    part = row["part"]
    body = ctx.body_of[part]
    rec = dict(row)
    x, y, z = map(finite, row["point_mm"])
    p = complex(y, z)
    q = finite(positions.get(body, 0.0))
    r = 1+0j
    if body in layout.axes:
        r = turn(-q)
        axis = layout.axes[body]
        current = axis
        if body in layout.parent:
            parent = layout.parent[body]
            origin = layout.axes[parent]
            current = origin + turn(positions.get(parent, 0.0)) * (axis - origin)
        p = axis + r * (p - current)
    elif q:
        if body not in layout.guides:
            raise ValueError(f"{body}: 驻车位移缺少已验证的直线导向")
        p -= q * layout.guides[body]
    rec.update(point_mm=xyz(x, p), x0=row.get("x0", x), x1=row.get("x1", x))
    for key in ("force_N", "moment_Nm"):
        vec = row.get(key, [0.0] * 3)
        rec[key] = xyz(finite(vec[0]), r * yz(vec))
    return rec


def parking_case(layout, case_id, data):
    """Solve measured rotating joints for one adverse parking equilibrium.

    Contact, spring, rod and guide actions are supplied by the unilateral
    parking solve. Working forces on the rotating members must lie in YZ.
    """
    torque = finite(data["torque_Nm"])
    if not isfinite(torque) or torque not in layout.ctx.cases["parking"]["output_torques_Nm"]:
        raise ValueError("驻车外部扭矩与规定工况不符")
    output = layout.host_of(layout.ctx.inputs["output"])
    if output not in layout.bodies:
        raise ValueError("驻车扭矩缺少输出轴实体")
    # The input is held during parking engagement. Other rotating hosts move
    # with the independent unit-output neutral solution until the lock seats.
    positions = dict(data["positions"])
    output_angle = finite(positions.get(output, 0.0))
    for b, speed in layout.ctx.states.get("N", {}).get("speed_out", {}).items():
        positions.setdefault(b, finite(speed) * output_angle)
    records = [_parking_record(layout, r, positions) for r in data["loads"]]
    reactions, errors = {}, dict(layout.failures)
    torques = defaultdict(float)
    torques[output] = torque
    for row in data["loads"]:
        body = layout.host_of(row["part"])
        if body not in layout.bodies:
            continue
        arm = yz(row["point_mm"]) - layout.axes[body]
        torques[body] += (arm.conjugate() * yz(row["force_N"])).imag / 1000
        torques[body] += finite(row.get("moment_Nm", [0.0])[0])
    for frame in layout.frames:
        try:
            # Check the parking solve against its prescribed external torque.
            # The rotating balance grade does not apply to static reactions.
            if any(abs(torques[b]) > SOLVE_RTOL * abs(torque) for b in frame.bodies):
                raise ValueError("锁止工作面及外部载荷未满足转轴扭矩平衡")
            rhs = np.zeros(len(frame.indices)*2, dtype=complex)
            for row in data["loads"]:
                body = layout.host_of(row["part"])
                if body not in frame.indices:
                    continue
                force = row["force_N"]
                if abs(finite(force[0])) > SOLVE_RTOL * max(1., abs(yz(force))):
                    raise ValueError("驻车转动件存在非平面外力")
                frame.add(rhs, body, finite(row["point_mm"][0]), yz(force))
                # Convert transverse moments to an equivalent first moment
                # of force in N mm, scaled like the other bending rows.
                moment = yz(row.get("moment_Nm", [0.0] * 3))
                rhs[frame.indices[body]+1] += -1j * moment * 1000 / frame.scale[body]
            answer, _ = frame.solve(rhs)
            for s in frame.supports:
                fs = answer[frame.map.get(s.sid, [])]
                reactions[s.sid] = float(np.sum(np.abs(fs)))
                if not reactions[s.sid]:
                    continue
                for pt, pair, force in zip(s.radial_points, s.point_parts, fs):
                    for part, sign in zip(pair, (1, -1)):
                        row = _record("support", s.sid, part, pt[0], yz(pt), sign*force)
                        row = _parking_record(layout, row, positions)
                        row["local_force_N"] = row["force_N"]
                        records.append(row)
        except BAD as exc:
            for s in frame.supports:
                errors[s.sid] = error(exc)
    return dict(kind="park", case_id=case_id, torque_Nm=torque, forces=records,
                theta_rad=0.0, ok=not errors, unresolved_supports=sorted(errors),
                torque_residual_Nm=dict(torques)), reactions, errors
