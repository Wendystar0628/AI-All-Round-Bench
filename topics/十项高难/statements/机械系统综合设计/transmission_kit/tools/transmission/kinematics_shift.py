"""Analytic, bidirectional proof of the prescribed quasi-static handover."""

from fractions import Fraction
from math import isfinite, tau

from .kinematics_model import BAD_DATA, MAX_ELEMENTS, strictly_positive


def logic(net):
    ctx = net.ctx
    neutral = ctx.states["N"]
    common = set(neutral["engaged"])
    starts = {}
    if neutral["ok"]:
        for name in ("1", "R1", "R2"):
            end = ctx.states[name]
            extra = set(end["engaged"]) - common
            if end["ok"] and len(extra) == 1 and common < set(end["engaged"]):
                starts[name] = next(iter(extra))
    raw_elements = ctx.raw.get("elements", [])
    unassigned = sorted({
        part for row in ctx.rows
        if row.get("group") == "element" and row.get("item") == "coverage" and not row["ok"]
        for part in row.get("parts", ())
    })
    incomplete = sorted(e for e in net.sides if not ctx.element_data[e].get("mechanical_ok"))
    legal = (
        isinstance(raw_elements, list)
        and 0 < len(raw_elements) == net.element_count == len(net.sides) <= MAX_ELEMENTS
        and not (net.element_errors or unassigned or incomplete)
    )
    ctx.logic = dict(
        neutral=neutral["ok"], park=ctx.states["P"]["ok"],
        starts=len(set(starts.values())) == 3,
        start_elements=starts, elements=bool(legal),
        element_count=net.element_count, unassigned=unassigned, incomplete=incomplete,
        errors=[*net.errors, *(f"{k}: {v}" for k, v in net.element_errors.items())],
    )


def _endpoint(state, input_torque, max_torque, n_out):
    i = Fraction(*state["ratio_exact"])
    return dict(
        rpm={k: float(i * n_out * v) for k, v in state["speed"].items()},
        mesh={k: float(x * input_torque / max_torque) for k, x in state["mesh"].items()},
        torque={k: float(x * input_torque / max_torque) for k, x in state["torque"].items()},
        output_Nm=float(i * input_torque),
        engaged=state["engaged"],
    )


_RATIOS = ("capacity_ratio", "pressure_ratio", "velocity_ratio")


def _empty_stage():
    return dict(
        ok=False, measured=False, positive=False, dissipative=False,
        capacity_ratio=None, pressure_ratio=None, velocity_ratio=None,
        min_output_Nm=None, max_generation_W=None, limiting={}, missing=[], elements={},
    )


def _stage(net, points):
    """Check every phase from its extrema, not a finite time discretization.

    At fixed high speed all torques and clutch powers are affine in the
    transfer parameter. During the speed ramp torques are constant, and
    every speed, slip and clutch power is affine. Thus absolute maxima and
    signed power bounds follow from the ends of these two intervals. The
    locked and slipping torque factors are both 0.8 in this kit.
    """
    ctx = net.ctx
    slip_factor = ctx.cases["shift"]["slip_friction_factor"]
    result = _empty_stage()
    result["min_output_Nm"] = min(t["output_Nm"] for _, t in points)
    result["positive"] = result["min_output_Nm"] > 0
    result["max_generation_W"] = 0.0
    missing = {k: set(ctx.elements) - set(net.sides) for k in _RATIOS}

    def record(item, e, value):
        if not isfinite(value):
            raise ValueError("non-finite load")
        if result[item] is None or result[item] < value:
            result[item] = value
            result["limiting"][item] = e

    for e, (a, b) in net.sides.items():
        data = ctx.element_data[e]
        bounds = result["elements"][e] = dict(
            peak_abs_torque_Nm=0.0, peak_abs_slip_rpm=0.0,
            peak_generation_W=0.0, peak_dissipation_W=0.0,
            outer_speed_m_s=None, normal_force_N=None, face_pressure_MPa=None,
            required_supply_MPa=None,
        )
        for speed, load in points:
            rpm_delta = speed["rpm"][a] - speed["rpm"][b]
            delta = rpm_delta * tau / 60
            torque = load["torque"][e]
            power = torque * delta
            bounds["peak_abs_torque_Nm"] = max(abs(torque), bounds["peak_abs_torque_Nm"])
            bounds["peak_abs_slip_rpm"] = max(abs(rpm_delta), bounds["peak_abs_slip_rpm"])
            bounds["peak_generation_W"] = max(power, bounds["peak_generation_W"])
            bounds["peak_dissipation_W"] = max(-power, bounds["peak_dissipation_W"])
            if power > result["max_generation_W"]:
                result["max_generation_W"] = power
                result["limiting"]["generation"] = e
            try:
                velocity = abs(delta) * strictly_positive(data["ro_mm"]) / 1000
                bounds["outer_speed_m_s"] = max(bounds["outer_speed_m_s"] or 0.0, velocity)
                record("velocity_ratio", e, velocity / strictly_positive(data["v_limit"]))
            except BAD_DATA:
                missing["velocity_ratio"].add(e)
            try:
                if e in load["engaged"]:
                    # Full pressure gives the largest static normal force.
                    # Reducing the pressure continuously reaches every
                    # smaller force down to zero at first contact.
                    factor = slip_factor if delta else 1 / 1.25
                    need = abs(torque) / (factor * strictly_positive(data["capacity_Nm"]))
                    record("capacity_ratio", e, need)
                    try:
                        force = strictly_positive(data["fa"]) * need
                        bounds["normal_force_N"] = max(bounds["normal_force_N"] or 0.0, force)
                        face_pressure = force / strictly_positive(data["af"])
                        bounds["face_pressure_MPa"] = max(
                            bounds["face_pressure_MPa"] or 0.0, face_pressure)
                        record("pressure_ratio", e, face_pressure / strictly_positive(data["p_limit"]))
                    except BAD_DATA:
                        missing["pressure_ratio"].add(e)
                elif torque:
                    raise ValueError("open pack transmitting torque")
            except BAD_DATA:
                missing["capacity_ratio"].add(e)
                missing["pressure_ratio"].add(e)
        # At the compressed stroke end, the spring and opposed chamber
        # offsets are constant. Invert the measured linear force law to
        # report a feasible supply pressure or the actual excess demand.
        if bounds["normal_force_N"] is not None:
            try:
                spec = ctx.cases
                full, zero = spec["engaged_MPa"], spec["released_MPa"]
                delta = strictly_positive(data["applied_oil_N"] - data["released_oil_N"])
                fraction = (data["fa"] - bounds["normal_force_N"]) / delta
                bounds["required_supply_MPa"] = full - fraction * (full - zero)
            except BAD_DATA:
                # Full-force evidence may still establish capacity without
                # a separate record of the two oil forces.
                pass
    for item, absent in missing.items():
        if absent:
            result[item] = None
            result["limiting"].pop(item, None)
    result["missing"] = sorted(set.union(*missing.values()))
    result["measured"] = all(result[k] is not None for k in _RATIOS)
    result["dissipative"] = result["max_generation_W"] <= 0
    result["ok"] = (
        result["measured"] and result["positive"] and result["dissipative"]
        and max(result[k] for k in _RATIOS) <= 1
    )
    return result


def _combine(left, right, order):
    """Envelope of two measured corners or intervals on the same edge."""
    result = _empty_stage()
    result["missing"] = sorted(set(left["missing"]).union(right["missing"]))
    result["min_output_Nm"] = min(left["min_output_Nm"], right["min_output_Nm"])
    for key in ("positive", "dissipative", "measured", "ok"):
        result[key] = left[key] and right[key]
    # A missing limit on either side stays missing. Equal extrema must
    # select the same first element as the original element-major scan.
    for key in (*_RATIOS, "max_generation_W"):
        a, b = left[key], right[key]
        if a is None or b is None:
            continue
        result[key] = max(a, b)
        if key == "max_generation_W":
            if not result[key]:
                continue
            key = "generation"
        if a == b:
            winner = min(left["limiting"][key], right["limiting"][key], key=order.get)
        else:
            winner = (left if a > b else right)["limiting"][key]
        result["limiting"][key] = winner

    # Open packs have no force or supply reading. These optional per-pack
    # fields cannot override the measured/ok flags of a failed corner.
    for part, x in left["elements"].items():
        y = right["elements"][part]
        result["elements"][part] = {
            k: v if y[k] is None or (v is not None and v >= y[k]) else y[k]
            for k, v in x.items()
        }
    return result


def handover(net, first, second):
    """Check both directions. The reverse path traverses the same points."""
    ctx = net.ctx
    a, b = ctx.states[first], ctx.states[second]
    common = sorted(set(a["engaged"]) & set(b["engaged"]))
    result = dict(
        a=first, b=second, high=None, low=None, common=common, off=None, on=None,
        endpoints_ok=bool(a["ok"] and b["ok"]), exchange=False, independent=False,
        dof=None, terminal_rank=None, hi={}, lo={}, n_out=None, slip_W=None,
        errors=[], ok=False,
        stages={k: _empty_stage() for k in ("endpoints", "transfer", "speed", "reverse")},
    )
    if not result["endpoints_ok"]:
        result["errors"].append("both forward drives must be physically solved")
        return result
    i1, i2 = Fraction(*a["ratio_exact"]), Fraction(*b["ratio_exact"])
    if i1 == i2 or min(i1, i2) <= 0:
        result["errors"].append("two distinct positive drive ratios required")
        return result
    if i1 < i2:
        i1, i2 = i2, i1
        first, second, a, b = second, first, b, a
    off = sorted(set(a["engaged"]) - set(common))
    on = sorted(set(b["engaged"]) - set(common))
    result.update(high=first, low=second, exchange=len(off) == len(on) == 1)
    if result["exchange"]:
        result.update(off=off[0], on=on[0])
    else:
        result["errors"].append("expected one outgoing and one incoming pack")
    free = net.state_space(common)
    projection = free.projection(net.input, net.output)
    result.update(dof=free.dof, terminal_rank=projection, independent=free.dof == projection == 2)
    if not result["independent"]:
        result["errors"].append("shared constraints do not give two independent terminals")
    if not (a["balance_ok"] and b["balance_ok"]):
        result["errors"].append("no verified torque balance at both endpoints")
    if result["errors"]:
        return result

    spec = ctx.cases["shift"]
    n_out = spec["output_rpm_fraction"] * min(spec["output_rpm_cap"], spec["input_rpm_cap"] / i1)
    torques = spec["input_torque_Nm"], ctx.cases["max_input_torque_Nm"]
    hi, lo = (_endpoint(s, *torques, n_out) for s in (a, b))
    e = result["on"]
    primary, secondary = net.sides[e]
    slip = hi["rpm"][primary] - hi["rpm"][secondary]
    dissipation = -lo["torque"][e] * slip * tau / 60
    expected = float(i1 - i2) * torques[0] * n_out * tau / 60
    result.update(hi=hi, lo=lo, n_out=n_out, slip_W=dissipation, ideal_slip_W=expected)
    if abs(dissipation - expected) > 1e-8 * max(expected, 1):
        result["errors"].append("shaft and clutch powers disagree")
        return result
    # The two ramps meet at high speed with the low-ratio torque split.
    # The reverse ramp visits exactly the same three extrema in reverse.
    high = _stage(net, ((hi, hi),))
    middle = _stage(net, ((hi, lo),))
    low = _stage(net, ((lo, lo),))
    order = {e: i for i, e in enumerate(net.sides)}
    stages = result["stages"]
    stages["endpoints"] = _combine(high, low, order)
    stages["transfer"] = _combine(high, middle, order)
    stages["speed"] = _combine(middle, low, order)
    stages["reverse"] = _combine(stages["transfer"], stages["speed"], order)
    for name, stage in stages.items():
        if not stage["ok"]:
            result["errors"].append(f"{name}: incomplete or out-of-limit handover")
    result["ok"] = not result["errors"]
    return result
