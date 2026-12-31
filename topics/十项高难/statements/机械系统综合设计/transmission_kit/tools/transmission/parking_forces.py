"""Locked-load and driven-release tests, one result per direction and criterion."""

from __future__ import annotations

import math

from .parking_balance import Balance
from .parking_path import ScopeViolation, Unresolved
from .parking_proof import release_geometry, withdrawal


def _save(ctx, cycle, name, data):
    # Kinematically equivalent pockets have the same forces and application
    # points in world space. Keep their *distinct output positions* for any
    # downstream tests of material away from the measured contact section.
    output = cycle.m.output
    for k in range(cycle.repeats):
        pose = data["positions"].copy()
        pose[output] += k * cycle.period
        ctx.park["loaded"][f"{name}_{k + 1}"] = dict(data, positions=pose)


def _failure(exc, theta, torque):
    fault = isinstance(exc, Unresolved) or not isinstance(exc, ValueError)
    return dict(
        ok=False,
        reason=str(exc),
        unresolved=fault,
        scope_violation=isinstance(exc, ScopeViolation),
        **({"checker_error": type(exc).__name__} if fault else {}),
        angle_deg=math.degrees(theta),
        load_Nm=torque,
    )


def _report(ctx, key, rows, **extra):
    flags = [x for x in rows if not x.get("ok")]
    ok = bool(rows) and not flags
    if flags:
        fault = next((x for x in flags if x.get("checker_error")), None)
        scope = next((x for x in flags if x.get("scope_violation")), None)
        extra["reason"] = (fault or scope or flags[0])["reason"]
        extra["unresolved"] = fault is not None
        if fault:
            extra["checker_error"] = fault["checker_error"]
        if scope:
            extra["scope_violation"] = True
    if not rows:
        extra.update(reason="no load-bearing pocket", missing=True)
    ctx.emit("parking", key, ok, state="P", cases=rows, **extra)
    return ok


def evaluate(ctx, m, cycle, guides):
    rule = ctx.cases["parking"]
    limit = float(rule["hold_max_N"])
    pull = float(rule["release_max_N"])
    mu = float(rule["friction"])
    tests, complete = [], True
    ctx.park["withdrawal_cells"] = {}
    for torque in sorted(map(float, rule["output_torques_Nm"])):
        side = "+" if torque > 0 else "-"
        frictionless, hold, pressure, release = [], [], [], []
        for i, (theta, path) in enumerate(cycle.endpoints(torque > 0)):
            x = path[-1].at(m.Q)
            point = dict(load_Nm=torque, angle_deg=math.degrees(theta))
            prefix = f"P{side}{i + 1}"
            try:
                no_friction = Balance(m, guides, x, theta, torque, 0.0)
                r, z = no_friction.rod(allocate=True)
                _save(ctx, cycle, prefix + "_zero", no_friction.export(z))
                frictionless.append(dict(ok=True, rod_N=r, normal_sum_N=float(z.sum()), **point))
            except Exception as exc:
                frictionless.append(_failure(exc, theta, torque))
            rest = None
            try:
                rest = Balance(m, guides, x, theta, torque, mu)
                r, z = rest.rod(allocate=True)
                _save(ctx, cycle, prefix + "_hold", rest.export(z))
                row = dict(
                    ok=r <= limit + 1.0e-9,
                    rod_N=r,
                    value=max(0.0, r),
                    normal_sum_N=float(z.sum()),
                    **point,
                )
                if not row["ok"]:
                    row["reason"] = "outward rod reaction exceeds the hold limit"
                hold.append(row)
            except Exception as exc:
                hold.append(_failure(exc, theta, torque))
            try:
                if rest is None:
                    rest = Balance(m, guides, x, theta, torque, mu)
                for j, (row, z) in enumerate(rest.pressure(allocate=True)):
                    _save(ctx, cycle, prefix + f"_pressure{j + 1}", rest.export(z))
                    row.update(point, ok=row["stress_MPa"] <= row["limit_MPa"] + 1e-9)
                    if not row["ok"]:
                        row["reason"] = (
                            "loaded point or line has no nominal bearing area"
                            if not row["area_mm2"]
                            else "locking face exceeds the weaker material bearing stress"
                        )
                    pressure.append(row)
            except Exception as exc:
                pressure.append(_failure(exc, theta, torque))
            try:
                follow = release_geometry(m, cycle, theta, torque, path)
            except Exception as exc:
                complete = False
                release.append(_failure(exc, theta, torque))
                continue
            try:
                result, loads = withdrawal(m, cycle, guides, theta, torque, mu, pull,
                                           path=path, follow=follow)
                ctx.park["withdrawal_cells"][prefix] = result.pop("certificates")
                if not result["ok"]:
                    result["reason"] = "withdrawal force exceeds the allowed pull"
                release.append(result)
                _save(ctx, cycle, prefix + "_release", loads)
            except Exception as exc:
                release.append(_failure(exc, theta, torque))
        seen = [r["value"] for r in hold if "value" in r]
        samples = [r["value"] for r in release if "value" in r]
        upper = [r["upper_N"] for r in release if r.get("upper_N") is not None]
        most = max(
            (r for r in pressure if "utilization" in r), key=lambda r: r["utilization"], default={}
        )
        tests.append(_report(ctx, "zero_friction/" + side, frictionless, torque_Nm=torque))
        _report(
            ctx,
            "hold/" + side,
            hold,
            value=max(seen, default=None),
            max_value=limit,
            torque_Nm=torque,
            friction=mu,
        )
        stress = most.get("stress_MPa")
        no_area = stress is not None and not math.isfinite(stress)
        _report(
            ctx,
            "pressure/" + side,
            pressure,
            value=None if no_area else stress,
            no_area=no_area,
            max_value=most.get("limit_MPa"),
            torque_Nm=torque,
            utilization=most.get("utilization"),
            friction=mu,
        )
        complete &= bool(release)
        _report(
            ctx,
            "release/" + side,
            release,
            value=max(samples, default=None),
            max_value=pull,
            upper_N=max(upper) if len(upper) == len(release) else None,
            torque_Nm=torque,
            friction=mu,
        )
    ctx.park["locked"] = (
        len(tests) == 2 and all(tests) and all(ctx.park["contact_certified"].values())
    )
    ctx.park["paths_complete"] = bool(complete and len(tests) == 2 and ctx.park["_paths"])
