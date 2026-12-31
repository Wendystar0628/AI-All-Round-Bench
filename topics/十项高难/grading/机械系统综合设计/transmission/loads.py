"""Transmission tooth stresses, reactions, ratings, life and bearing losses.

Only measured upstream geometry and prescribed conditions enter these checks.
See LOADS.md for report fields and the signed interface to the section solver.
"""
from __future__ import annotations

from collections import defaultdict
from math import hypot
from urllib.parse import quote

import numpy as np

from .kinematics_model import measured_mesh
from .loads_bounds import bounds
from .loads_cases import Case, parking_case
from .loads_model import BAD, RPM, Layout, error, finite, gamma, gear_stresses, positive
from .loads_phase import Measure, PhaseTable, INTERVALS

__all__ = ["run", "at_phase", "bounds", "life_row"]


def _key(*pieces):
    return "/".join(quote(str(v), safe="") for v in pieces)


def _blocked(exc, dependency):
    """Preserve the upstream cause separately from a failed computation."""
    if isinstance(exc, (ArithmeticError, np.linalg.LinAlgError, TypeError, IndexError)):
        return dict(unresolved=True, checker_error=type(exc).__name__)
    return dict(unresolved=True, dependency=dependency)


def _limit(ctx, group, key, quantity, value, limit, **info):
    value = finite(value)
    limit = finite(limit)
    details = dict(quantity=quantity, value=value, max_value=limit, **info)
    ok = value <= limit + 1e-9
    if not ok:
        details["reason"] = "超过规定上限"
    ctx.emit(group, key, ok, **details)
    return ok


def _teeth(layout, state, kin):
    ctx = layout.ctx
    for jid in layout.meshes:
        joint = ctx.joints[jid]
        parts = joint["parts"]
        details = dict(parts=parts, joint=jid, state=state)
        try:
            if not kin.get("balance_ok"):
                raise ValueError("未取得无损传力平衡")
            mesh = measured_mesh(ctx, jid)
            g = ctx.gear[jid]
            nominal = finite(kin["mesh"][jid])
            k = gamma(ctx, jid)
            width = positive(g["width_mm"])
            details.update(tangential_N=nominal, factor=k, factored_N=k*abs(nominal),
                           width_mm=width, internal=any(mesh.internal))
            contact, bending = gear_stresses(
                nominal*k, width, mesh.teeth, g["radii_mm"], any(mesh.internal), g.get("roots")
            )
        except BAD as exc:
            ctx.issue("gear_contact", _key(state, jid), error(exc), **_blocked(exc,"mesh"), **details)
            for i, p in enumerate(parts):
                ctx.issue("gear_bending", _key(state, jid, i), error(exc), **_blocked(exc,"mesh"),
                          part=p, side=i, **details)
            continue
        limits = []
        for i, p in enumerate(parts):
            try:
                material = ctx.materials[ctx.parts[p].material]
                limit = min(500, positive(material["bending_MPa"]))
                limits.append(positive(material["contact_MPa"]))
                if bending[i] is None:
                    raise ValueError("危险截面或有效齿根颈部未证实")
                root = g["roots"][i]
                _limit(ctx, "gear_bending", _key(state, jid, i), "bending_MPa", bending[i],
                       limit, part=p, side=i, s_mm=root["s_mm"], h_mm=root["h_mm"],
                       **details)
            except BAD as exc:
                ctx.issue("gear_bending", _key(state, jid, i), error(exc), part=p,
                          side=i, **_blocked(exc,"gear_root"), **details)
        if len(limits) == 2:
            _limit(ctx, "gear_contact", _key(state, jid), "contact_MPa", contact,
                   min(1450, *limits), **details)
        else:
            ctx.issue("gear_contact", _key(state, jid), "缺少齿面材料许用值",
                      unresolved=True, missing=True, **details)


def _metadata(s, state, kind):
    return dict(state=state, case=kind, support=s.sid, body=s.body, other=s.other,
                parts=s.owners(), unit=s.unit, kind=s.kind)


def _envelope(case, s, table):
    sid = s.sid
    rpm = s.speed(case.rpm)
    avg = case.kind == "duty" and s.catalog is None
    if sid in case.failures:
        raise ValueError(case.failures[sid])
    if not s.radial_points:
        zero = 0.0 if avg else None
        local = nominal = Measure(0., 0., 0., 0., zero)
    else:
        nominal = table.measure(case.nominal[sid], average=avg)
        local = nominal if case.local[sid] is case.nominal[sid] else table.measure(case.local[sid])
    half_mean = None
    if avg and s.radial_points:
        # Same rpm and same reaction matrix. Halve the mesh columns, never
        # the inertial forces. Sum the vectors before taking their norms.
        weights = case.nominal[sid]
        factors = [.5 if owner is not None else 1. for owner in case.owners]
        half_mean = table.measure(weights * factors, average=True).mean
    return dict(ok=True, kind=case.kind, rpm=rpm, Fr_N=nominal.radial, Fx_N=0.0,
                Fr_local_N=local.radial, Fr_upper_N=local.radial, Fx_local_N=0.0,
                pin_N=local.net, pin_upper_N=local.net, theta_rad=local.angle,
                pin_theta_rad=local.net_angle, nominal_theta_rad=nominal.angle,
                mean_Fr_N=nominal.mean, half_mean_Fr_N=half_mean,
                mean_Fx_N=0.0, stations=len(table.angles),
                mean_stations=INTERVALS if avg else None,
                residual_N=case.residuals[sid])


def _ratings(ctx, s, rec, meta):
    kind = meta["case"]
    state = meta["state"]
    key = _key(state, kind, s.sid)
    fr, fx, rpm = rec["Fr_local_N"], rec["Fx_local_N"], rec["rpm"]
    if s.catalog is not None:
        result = []
        for field, quantity, value in (
            ("static_radial_N", "radial_N", fr),
            ("static_axial_N", "axial_N", fx),
            ("rpm_limit", "relative_rpm", rpm),
        ):
            result.append(_limit(ctx, "support_rating", key+"/"+quantity,
                                 quantity, value, s.catalog[field], **meta))
        return all(result)
    if s.kind == "journal":
        area = positive(s.raw["diameter"]) * positive(s.raw["length"])
        force = fr
    else:
        area = positive(s.raw["area"])
        force = fx
    v = positive(s.raw["radius"]) * RPM * rpm / 1000
    p = force / area
    rec.update(speed_m_s=v, pressure_MPa=p, pv_MPa_m_s=p*v)
    passed = []
    for qty, value, limit in (
        ("pressure_MPa", p, 55.),
        ("speed_m_s", v, 65.),
        ("pv_MPa_m_s", p*v, 90.),
    ):
        passed.append(_limit(ctx, "support_sliding", key+"/"+qty, qty, value, limit,
                             area_mm2=area, **meta))
    return all(passed)


def _speed_only(ctx, s, kind, kin, key, meta):
    """A missing gear force does not erase independently solved speeds."""
    if not kin.get("solved"):
        return
    try:
        rpm = s.speed({**kin["duty_rpm" if kind == "duty" else "rpm"], ctx.base: 0.0})
        if kind == "zero":
            rpm = 0.0
        if s.catalog:
            _limit(ctx, "support_rating", key+"/relative_rpm", "relative_rpm",
                   rpm, s.catalog["rpm_limit"], **meta)
        else:
            v = positive(s.raw["radius"]) * RPM * rpm / 1000
            _limit(ctx, "support_sliding", key+"/speed_m_s", "speed_m_s", v, 65., **meta)
    except BAD as exc:
        ctx.issue("support_rating", key+"/speed", error(exc), **_blocked(exc, "support_balance"), **meta)


def life_row(dynamic_N, radial, axial, rpm, hours):
    """Return equivalent N, finite L10 rev or None for infinity, and damage."""
    c = positive(dynamic_N)
    p = hypot(finite(radial), finite(axial))
    n = abs(finite(rpm))
    t = finite(hours)
    if t < 0:
        raise ValueError("工况小时数为负")
    if p == 0:
        return p, None, 0.0
    rev = 1e6 * (c / p)**(10/3)
    return p, positive(rev), finite(t * 60 * n / rev)


def _duty(layout, state, kin, result):
    ctx = layout.ctx
    hours = positive(ctx.cases["duty_hours"]) * positive(ctx.duty[state]["time_fraction"])
    for sid, s in layout.supports.items():
        meta = _metadata(s, state, "duty")
        key = _key(state, sid)
        rec = result["supports"].get(sid, {})
        try:
            # Unloaded rolling bearings still incur drag. Static failure is
            # not a loss formula, nor does it turn a missing joint into zero.
            if not kin.get("solved"):
                raise ValueError("相对转速未解")
            rpm = s.speed({**kin["duty_rpm"], ctx.base: 0.0})
            if s.catalog:
                watts = half = finite(s.catalog["friction_Nm"]) * rpm * RPM
            else:
                vel = positive(s.raw["radius"]) * rpm * RPM / 1000
                if not rec.get("ok"):
                    raise ValueError(rec.get("reason") or "支承平均反力未解")
                mean = rec["mean_Fr_N"] if s.radial_points else rec["mean_Fx_N"]
                watts = 0.004 * vel * finite(mean)
                # Axial closure is internal to the same drum at both loads.
                half = 0.004 * vel * finite(rec["half_mean_Fr_N"] if s.radial_points else mean)
            result["loss_W"][sid] = finite(watts)
            result["half_loss_W"][sid] = finite(half)
            ctx.emit("support_loss", key, True, value=watts, quantity="loss_W",
                     half_loss_W=half, rpm=rpm, mean_stations=rec.get("mean_stations"), **meta)
        except BAD as exc:
            ctx.issue("support_loss", key, error(exc), **_blocked(exc, "support_balance"), **meta)
        if s.catalog and s.body in layout.geared:
            try:
                if not rec.get("ok"):
                    raise ValueError(rec.get("reason") or "支承峰值反力未解")
                c = s.catalog["dynamic_N"]
                p, rev, damage = life_row(c, rec["Fr_local_N"], rec["Fx_local_N"],
                                          rec["rpm"], hours)
                rec.update(P_N=p, L10_rev=rev, damage=damage, damage_upper=damage)
                ctx.emit("support_damage", key, True, quantity="damage", value=damage,
                         hours=hours, rpm=rec["rpm"], P_N=p, dynamic_N=c,
                         L10_rev=rev, infinite_revolutions=rev is None, **meta)
            except BAD as exc:
                ctx.issue("support_damage", key, error(exc), **_blocked(exc, "support_balance"), **meta)


def _life(layout):
    ctx = layout.ctx
    for sid, s in layout.supports.items():
        if not s.catalog or s.body not in layout.geared:
            continue
        meta = dict(support=sid, parts=s.owners(), unit=s.unit, body=s.body)
        records = {state: ctx.duty_loads.get(state, {}).get("supports", {}).get(sid, {})
                   for state in ctx.duty}
        missing = [state for state, rec in records.items() if "damage" not in rec]
        if missing or not records:
            ctx.issue("support_life", _key(sid), "寿命谱缺少可解的支承载荷",
                      unresolved=True, dependency="support_damage", missing_states=missing, **meta)
            continue
        damage = sum(r["damage"] for r in records.values())
        time = positive(ctx.cases["duty_hours"])
        _limit(ctx, "support_life", _key(sid), "damage", damage, 1.0,
               life_hours=time / damage if damage else None, infinite_life=not damage,
               required_hours=time, dynamic_N=s.catalog["dynamic_N"], **meta)


def _pin_angles(case, recs, angles, table=None):
    # If two distinct bearings act on the same journal, test the actual
    # simultaneous resultant. The sum of independent peaks is not a load case.
    for _, group in case.layout.pin_groups:
        if not all(s in case.local and recs[s].get("ok") for s in group):
            continue
        if len(group) == 1:
            row = recs[group[0]]
            mag, high, angle = row["pin_N"], row["pin_upper_N"], row["pin_theta_rad"]
        else:
            # Every journal is on the supporting side. All reaction signs
            # therefore reverse together, leaving the resultant norm unchanged.
            weights = np.sum([case.local[s] for s in group], axis=(0, 1))
            net = (table or PhaseTable(case.waves, case.span)).measure(weights[None, :])
            mag, high, angle = net.net, net.net, net.net_angle
        if mag > 0:
            angles.add(angle)
        for sid in group:
            recs[sid].update(journal_N=mag, journal_upper_N=high, journal_theta_rad=angle,
                             journal_supports=group)


def _solve_case(layout, state, kind, kin):
    ctx = layout.ctx
    result = dict(ok=False, ratings_ok=False, supports={}, cases=[])
    if kind == "duty":
        result["loss_W"] = dict.fromkeys(layout.support_ids)
        result["half_loss_W"] = dict.fromkeys(layout.support_ids)
    reasons = dict(layout.failures)
    phase_errors = {}
    case = None
    try:
        if not kin.get("solved") or not kin.get("balance_ok"):
            raise ValueError("状态转速或无损平衡未证实")
        case = Case(layout, state, kind)
        ctx._load_models[(state, kind)] = case
        reasons.update(case.failures)
        result.update(axial_closure=case.internal, eccentric_torque_Nm=case.torsion,
                      orbit_balance=case.orbit_balance)
        result["flanks"] = {m.jid: dict(driver=m.driver, boundary=m.boundary)
                            for m in case.meshes}
    except BAD as exc:
        reasons.update(dict.fromkeys(layout.supports, error(exc)))
        phase_errors.update(dict.fromkeys(layout.supports, exc))
        result["reason"] = error(exc)
    angles = {0.0}
    ratings = []
    if case is not None:
        table = PhaseTable(case.waves, case.span)
        angles.update(map(float, table.fixed))
        for sid, s in layout.supports.items():
            if sid in reasons:
                continue
            try:
                result["supports"][sid] = _envelope(case, s, table)
            except BAD as exc:
                reasons[sid] = error(exc)
                phase_errors[sid] = exc
    for sid in layout.support_ids:
        s = layout.supports.get(sid)
        key = _key(state, kind, sid)
        if s is None:
            candidate = ctx.support_data.get(sid, {})
            meta = dict(state=state, case=kind, support=sid, parts=candidate.get("parts", []),
                        body=ctx.supports[sid].get("body"), other=ctx.supports[sid].get("other"))
        else:
            meta = _metadata(s, state, kind)
        witness = {}
        if case is not None and meta["body"] in case.orbit_balance:
            witness["orbit_balance"] = case.orbit_balance[meta["body"]]
        if case is not None and meta["body"] in case.torsion:
            witness["eccentric_torque_bound_Nm"] = case.torsion[meta["body"]]
        if sid in reasons or sid not in result["supports"]:
            reason = reasons.get(sid, "支承载荷未证实")
            result["supports"][sid] = dict(ok=False, reason=reason)
            ctx.issue("support_balance", key, reason, **meta, **witness,
                      **_blocked(phase_errors.get(sid), "support"))
            if s is not None:
                _speed_only(ctx, s, kind, kin, key, meta)
            if kind == "duty" and s is None:
                ctx.issue("support_loss", _key(state, sid), reason, unresolved=True, dependency="support_balance", **meta)
            continue
        rec = result["supports"][sid]
        if rec["Fr_local_N"] > 0:
            angles.add(rec["theta_rad"])
        ctx.emit("support_balance", key, True, **meta, **witness,
                 **{k: v for k, v in rec.items() if k not in ("ok", "kind")})
        try:
            rec["ratings_ok"] = _ratings(ctx, s, rec, meta)
        except BAD as exc:
            ctx.issue("support_rating", key, error(exc), **_blocked(exc, "support_balance"), **meta)
            rec["ratings_ok"] = False
        ratings.append(rec["ratings_ok"])
    if case is not None:
        try:
            _pin_angles(case, result["supports"], angles, table)
            if kind != "duty":
                result["cases"] = [case.forces_at(theta) for theta in sorted(angles)]
            result["ok"] = bool(layout.supports) and not reasons
        except BAD as exc:
            ctx.issue("support_balance", _key(state, kind, "angles", "unresolved"),
                      error(exc), state=state, case=kind, **_blocked(exc, "support_balance"))
    result["ratings_ok"] = bool(result["ok"] and ratings and all(ratings))
    if kind == "duty":
        _duty(layout, state, kin, result)
    return result


def _carried(layout, state, kin):
    ctx = layout.ctx
    for sid, s in layout.supports.items():
        if s.body not in layout.geared or s.body not in layout.parent or not s.radial_points:
            continue
        meta = _metadata(s, state, "max")
        key = _key(state, "max", sid, "rated_orbit")
        try:
            parent = layout.parent[s.body]
            revolving = finite(kin["speed"][parent]) != 0
            relative = finite(kin["speed"][s.body]) != finite(kin["speed"][parent])
            if revolving and relative:
                c = finite(s.catalog["dynamic_N"]) if s.catalog else 0.0
                info = {} if c > 0 else dict(reason="公转偏轴齿轮须有额定动载荷的库件支承")
                ctx.emit("support_rating", key, c > 0, quantity="rated_orbit",
                         dynamic_N=c, **meta, **info)
        except BAD as exc:
            ctx.issue("support_rating", key, error(exc), quantity="rated_orbit",
                      **_blocked(exc, "kinematics"), **meta)


def _parking(layout, result):
    ctx = layout.ctx
    peaks = defaultdict(dict)
    failures = defaultdict(dict)
    counts = defaultdict(int)
    for case_id, data in sorted(ctx.park.get("loaded", {}).items()):
        key = _key(case_id)
        try:
            case, reactions, errors = parking_case(layout, case_id, data)
            result["cases"].append(case)
            torque = case["torque_Nm"]
            counts[torque] += 1
            for sid, reason in errors.items():
                failures[torque].setdefault(sid, (case_id, reason))
            for sid, fr in reactions.items():
                if sid not in peaks[torque] or fr > peaks[torque][sid][1]:
                    peaks[torque][sid] = (case_id, fr)
        except BAD as exc:
            ctx.issue("support_parking", key, error(exc), state="P", parking_case=case_id,
                      **_blocked(exc, "parking"))
            result["ratings_ok"] = False
    result["parking_supports"] = {}
    if ctx.park.get("locked"):
        for torque in ctx.cases["parking"]["output_torques_Nm"]:
            if torque not in counts:
                ctx.issue("support_parking", _key("missing", torque), "未取得该方向受载平衡",
                          state="P", torque_Nm=torque, unresolved=True, dependency="parking")
                result["ratings_ok"] = False
    for torque, count in sorted(counts.items()):
        summary = result["parking_supports"][str(int(torque))] = {}
        for sid, s in layout.supports.items():
            if sid in failures[torque]:
                witness, reason = failures[torque][sid]
                meta = _metadata(s, "P", "park/" + str(witness))
                ctx.issue("support_parking", _key(torque, sid), reason, unresolved=True, dependency="parking",
                          parking_case=witness, torque_Nm=torque, **meta)
                result["ratings_ok"] = False
                continue
            witness, fr = peaks[torque][sid]
            meta = _metadata(s, "P", "park/" + str(witness))
            meta.update(parking_case=witness, torque_Nm=torque, count=count)
            rec = dict(Fr_local_N=fr, Fx_local_N=0.0, rpm=0.0, Fr_upper_N=fr,
                       case_id=witness)
            ctx.emit("support_parking", _key(torque, sid), True, radial_N=fr, **meta)
            summary[sid] = rec
            try:
                rec["ratings_ok"] = _ratings(ctx, s, rec, meta)
            except BAD as exc:
                ctx.issue("support_rating", _key(torque, sid), error(exc), **_blocked(exc, "support_balance"), **meta)
                rec["ratings_ok"] = False
            if not rec["ratings_ok"]:
                result["ratings_ok"] = False


def at_phase(ctx, state, kind, theta_rad):
    """Return a per-part load case at this input angle, in initial coordinates."""
    return ctx._load_models[(str(state), kind)].forces_at(theta_rad)


def _state(layout, state):
    """One complete input state. Life is integrated after all states return."""
    ctx = layout.ctx
    kin = ctx.states.get(state, {})
    _teeth(layout, state, kin)
    _carried(layout, state, kin)
    maximum = _solve_case(layout, state, "max", kin)
    static = _solve_case(layout, state, "zero", kin)
    result = dict(maximum, cases=maximum["cases"] + static["cases"],
                  supports=dict(maximum["supports"]), max_supports=maximum["supports"],
                  zero_supports=static["supports"])
    for sid, rec in static["supports"].items():
        q = result["supports"][sid]
        if q.get("ok") and (not rec.get("ok") or rec["Fr_local_N"] > q["Fr_local_N"]):
            result["supports"][sid] = rec
    result["ok"] = maximum["ok"] and static["ok"]
    result["ratings_ok"] = maximum["ratings_ok"] and static["ratings_ok"]
    ctx.loads[state] = result
    if state == "P":
        _parking(layout, result)
    if state in ctx.duty:
        ctx.duty_loads[state] = _solve_case(layout, state, "duty", kin)


def run(ctx):
    """Measure reactions for each physically solved state, no private scoring."""
    ctx._load_models = {}
    ctx.loads.clear()
    ctx.duty_loads.clear()
    layout = Layout(ctx)
    only = set(ctx.only.get("states", ()))
    checks = getattr(ctx, "checks", None)
    if not only and checks is not None and getattr(checks, "drive_jobs", None):
        checks.collect_loads(layout)
        _life(layout)
        return
    for state in ctx.cases["state_limits"]:
        if only and state not in only:
            continue
        _state(layout, state)
    if not only or set(ctx.duty) <= only:
        _life(layout)
