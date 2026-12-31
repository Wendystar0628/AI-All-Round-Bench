"""Duty-cycle mechanical loss ledger and installed mass (spec §§3.5, 7).

Only measured facts from the physical stages enter the ledger. An unavailable
term remains None. No redistribution, assumed best case or private scoring.
"""
from __future__ import annotations
import math

from .loads_model import load_supports


def _finite(x):
    return x is not None and isinstance(x, (float, int)) and math.isfinite(x)


def _nonnegative(x):
    return _finite(x) and x >= 0


def _unit(ctx, code):
    items = [n for n, ident in ctx.standard.items() if ident == code]
    return items[0] if len(items) == 1 else None


def _speed(ctx, table, seats):
    if len(seats) != 2:
        return None
    a, b = (ctx.body_of.get(n) for n in seats)
    if a not in ctx.valid_bodies or b not in ctx.valid_bodies:
        return None
    n, m = table.get(a), table.get(b)
    return abs(n - m) if _finite(n) and _finite(m) else None


def _seats(ctx):
    """Physical speed pairs are independent of acceptance at the nominal pose."""
    data = {}
    detached = getattr(ctx, "detached_base", ())
    for row in ctx.rows:
        if row["group"] == "mount" and row["ok"] and row.get("host") and row.get("mate"):
            pair = (row["host"], row["mate"])
            if all(n not in detached and ctx.body_of.get(n) in ctx.valid_bodies for n in pair):
                data[row["id"]] = pair
    stator = _unit(ctx, "MG-450-S")
    rotor = _unit(ctx, "MG-450-R")
    pos = {row["id"] for row in ctx.rows if row["group"] == "interface" and row["ok"]}
    input_body = ctx.body_of.get(ctx.inputs.get("input"))
    if (rotor and stator
            and ctx.base in ctx.valid_bodies and input_body in ctx.valid_bodies
            and input_body != ctx.base and ctx.body_of.get(stator) == ctx.base
            and stator not in detached
            and ctx.body_of.get(rotor) == input_body):
        data[rotor] = (rotor, stator)
    return data, pos


def _specific_losses(ctx, seats, n, spec):
    """Per-unit maximum relative speeds and duty power, independently measured."""
    role = spec["role"]
    sid = seats.get(n, ())
    result = {}
    for state in ctx.cases["state_limits"]:
        sol = ctx.states.get(state, {})
        measured = _speed(ctx, sol.get("rpm") or {}, sid) if sol.get("solved") else None
        limit = float(spec["rpm_limit"])
        outcome = measured is not None and measured <= limit + 1.e-9
        ctx.emit("unit.speed", f"{state}/{n}", outcome, parts=sorted({n, *sid}),
                 state=state, unit=n, role=role, installed=bool(sid),
                 value=measured, max_value=limit, units="rpm",
                 **({"dependency": f"mount/{n}" if len(sid) != 2 else f"kinematics/{state}"}
                    if measured is None else {}),
                 reason=None if outcome else "relative speed unavailable" if measured is None
                 else "relative speed exceeds rated value")
        if state not in ctx.duty:
            continue
        rpm = _speed(ctx, sol.get("duty_rpm") or {}, sid) if sol.get("solved") else None
        p = ctx.seal_pressure.get(n, {}).get(state) if role == "rotary_seal" else 0.0
        moment = (spec["friction_Nm"] + spec.get("friction_Nm_MPa", 0.0) * p
                  if _nonnegative(p) else None)
        watts = moment * rpm * math.pi / 30 if rpm is not None and moment is not None else None
        result[state] = watts
        ctx.emit("loss.unit", f"{state}/{n}", _nonnegative(watts), parts=sorted({n, *sid}),
                 state=state, unit=n, role=role, installed=bool(sid),
                 rpm=rpm, pressure_MPa=p if role == "rotary_seal" else None,
                 torque_Nm=moment, value=watts, units="W",
                 **({"dependency": f"unit.speed/{state}/{n}" if rpm is None else f"oil/rs_pressure/{n}"}
                    if watts is None else {}),
                 reason="missing relative speed or seal pressure" if watts is None else None)
    return result


def _sources(ctx):
    """Use the same physical coverage as the kinematic and support solvers."""
    logic = getattr(ctx, "logic", {})
    meshes = logic.get("drive_meshes")
    if meshes is None:
        meshes = [jid for jid, row in ctx.joints.items() if row["type"] == "mesh"]
    return {"mesh": sorted(meshes),
            "drag": sorted(logic.get("physical_elements", ctx.elements)),
            "support": sorted(load_supports(ctx))}


def _missing_sources(ctx, seats, sources):
    """Only missing sources in checks §7.1 invalidate every duty.

    The oil circuit contributes through the actual pressure at each rotary
    seal in each state. Circuit acceptance and interface dimensions do not
    enter the loss equations.
    """
    missing = []
    if _unit(ctx, "MG-450-R") not in seats:
        missing.append("motor")
    if not any(ctx.standard.get(n) == ctx.interface["output_seal"]["standard"] for n in seats):
        missing.append("output_seal")
    if not sources["support"]:
        missing.append("supports")
    if not sources["mesh"]:
        missing.append("mesh")
    if not sources["drag"]:
        missing.append("shift_elements")
    units = [ctx.supports[k].get("unit") for k in sources["support"]
             if ctx.supports[k]["kind"] == "catalog"]
    for n, item in ctx.parts.items():
        if item.role in {"bushing", "bearing"} and units.count(n) != 1:
            missing.append("support/" + n)
        if item.role in {"oil_seal", "rotary_seal", "rotor"} and n not in seats:
            missing.append("mount/" + n)
    return sorted(set(missing))


def _sum(mapping):
    return math.fsum(mapping.values()) if all(map(_nonnegative, mapping.values())) else None


def _source(table, keys):
    return {k: table.get(k) for k in keys}


def _power(ctx, extras, sources, missing):
    weighted = []
    for name, case in ctx.duty.items():
        state = ctx.states.get(name, {})
        supports = ctx.duty_loads.get(name, {})
        terms = {
            "mesh": _source(state.get("mesh_loss") or {}, sources["mesh"]),
            "drag": _source(state.get("drag_loss") or {}, sources["drag"]),
            "support": _source(supports.get("loss_W") or {}, sources["support"]),
            "seal_motor": {n: t[name] for n, t in extras.items()},
        }
        failed = missing.copy()
        if not state.get("solved"):
            failed.append("transmission")
        for source, detail in terms.items():
            failed.extend(f"{source}/{k}" for k, watts in detail.items() if not _nonnegative(watts))
        subtotals = {k: _sum(group) if group else None for k, group in terms.items()}
        total = _sum(subtotals) if not failed else None
        # At fixed speed, clutch state and circuit pressures, mesh power
        # scales with transmitted torque. Journal loss uses the second
        # vector solve saved by loads, not a multiple of the full-load loss.
        half_terms = dict(terms,
            mesh={k: w * .5 if _nonnegative(w) else None for k, w in terms["mesh"].items()},
            support=_source(supports.get("half_loss_W") or {}, sources["support"]))
        failed.extend(f"half_support/{k}" for k, watts in half_terms["support"].items()
                      if not _nonnegative(watts))
        half_subtotals = {k: _sum(group) if group else None for k, group in half_terms.items()}
        half = _sum(half_subtotals) if not failed else None
        input_W = math.pi / 30 * case["input_rpm"] * case["input_torque_Nm"]
        ctx.losses[name] = {"terms_W": terms, "subtotal_W": subtotals, "loss_W": total,
                            "half_terms_W": half_terms, "half_subtotal_W": half_subtotals,
                            "half_loss_W": half, "half_input_W": .5 * input_W,
                            "input_W": input_W, "missing": failed, "time_fraction": case["time_fraction"]}
        if total is not None:
            weighted.append(case["time_fraction"] * total)
        complete = total is not None and half is not None
        ok = complete and total < input_W and half < .5 * input_W
        ctx.emit("loss", name, ok, state=name, value=total,
                 units="W", input_W=input_W, subtotal_W=subtotals, missing=failed,
                 half_loss_W=half, half_input_W=.5 * input_W, half_subtotal_W=half_subtotals,
                 **({"dependency": failed[0] if failed else "loss terms"} if not complete else {}),
                 reason="required loss sources missing" if not complete else
                 "loss reaches input power" if not ok else None)
    return math.fsum(weighted) if len(weighted) == len(ctx.duty) else None


def run(ctx):
    seats, pos = _seats(ctx)
    extras = {n: _specific_losses(ctx, seats, n, item.standard)
              for n, item in ctx.parts.items()
              if item.role in {"oil_seal", "rotary_seal", "rotor"} and item.standard}
    sources = _sources(ctx)
    missing = _missing_sources(ctx, seats, sources)
    watts = _power(ctx, extras, sources, missing)
    subtotal = math.fsum(m for m in ctx.mass.values() if _nonnegative(m))
    measurable = bool(ctx.parts and ctx.mass.keys() == ctx.parts.keys() and not ctx.asm.failures
                      and all(_nonnegative(v) for v in ctx.mass.values()))
    has_motor = bool(_unit(ctx, "MG-450-R") and _unit(ctx, "MG-450-S"))
    installed = (_unit(ctx, "MG-450-R") in seats
                 and {"motor.rotor", "motor.stator", "motor.hub"} <= pos)
    mass = subtotal if measurable and has_motor else None
    ctx.metrics.update(measured_mass_kg=subtotal, mass_kg=mass, mass_complete=measurable,
                       motor_pair=has_motor, motor_installed=installed,
                       loss_W=watts, instances=len(ctx.parts),
                       inventory_gaps=missing)
    ctx.emit("metrics", "mass", mass is not None, value=mass, units="kg",
             instances=len(ctx.parts), subtotal_kg=subtotal, motor_pair=has_motor,
             **({"dependency": "parts" if not measurable else "motor",
                 "reason": "incomplete inventory or motor pair"} if mass is None else {}))
    ctx.emit("metrics", "loss", watts is not None, value=watts, units="W",
             **({"dependency": missing[0] if missing else "loss",
                 "reason": "incomplete loss ledger"} if watts is None else {}))
