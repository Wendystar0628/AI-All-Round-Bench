"""State, speed, no-loss balance and shift diagnostics. See KIN.md."""

from __future__ import annotations

from fractions import Fraction
from math import isfinite, tau

from .kinematics_math import span
from .kinematics_model import BAD_DATA, Network, strictly_positive
from .kinematics_sharing import classify
from .kinematics_shift import handover, logic


def _state():
    return dict(
        ok=False, solved=False, balance_ok=False, command_ok=False, errors=[],
        engaged=[], rod_mm=None, dof=None, terminal_rank=None,
        ratio=None, ratio_exact=None, error=None, ratio_ok=False,
        speed={}, speed_out={}, span=None, span_out=None,
        rpm={}, duty_rpm={}, mesh={}, torque={}, duty_mesh={}, duty_torque={},
        relative={}, relative_max=None, relative_ok=False, mesh_loss={}, drag_loss={},
        external_Nm={}, duty_external_Nm={}, flow_W={}, duty_flow_W={},
        residual_Nm=None, duplicates=[],
    )


def _command(net, name, state):
    row = net.ctx.shift.get(name)
    external = net.ctx.cases["parking"].get("external", False)
    if not isinstance(row, dict) or set(row) not in ({"engaged"}, {"engaged", "rod_mm"}):
        raise ValueError("expected an engagement command")
    engaged = row["engaged"]
    if not isinstance(engaged, list) or not all(isinstance(x, str) and x for x in engaged):
        raise ValueError("expected pack names")
    state["engaged"] = sorted(set(engaged))
    if len(engaged) != len(set(engaged)):
        raise ValueError("repeated shift element")
    bad = set(engaged) - set(net.sides)
    if bad:
        raise ValueError(f"unverified engaged element(s): {', '.join(sorted(bad))}")
    rod = row.get("rod_mm", 0 if external else None)
    if type(rod) not in (int, float) or not isfinite(rod):
        raise ValueError("invalid rod displacement")
    if not external:
        state["rod_mm"] = rod
    if name == "P" and not external:
        if not 20 <= rod <= 40:
            raise ValueError("P requires 20 to 40 mm rod travel")
        travel = net.ctx.park.get("rod_mm")
        if travel is not None and abs(rod - travel) > 1e-8:
            raise ValueError("P rod travel disagrees with the measured stop")
    elif rod != 0:
        raise ValueError("parking rod must stay released")
    state["command_ok"] = True


def _numbers(values, factor=1):
    result = {k: float(v * factor) for k, v in values.items()}
    if not all(map(isfinite, result.values())):
        raise ValueError("non-finite transmission solution")
    return result


def _limits(net, name, state, speeds, ratio):
    cases = net.ctx.cases
    data = cases["state_limits"][name]
    limit = data["input_rpm_cap"]
    if ratio is not None:
        limit = min(limit, abs(ratio) * data["output_abs_rpm_cap"])
    state["rpm"] = _numbers(speeds, limit)
    relative = {
        sid: abs(speeds[a] - speeds[b]) for sid, (a, b) in net.supports.items()
        if a in net.gear_bodies and b in speeds
    }
    state["relative"] = _numbers(relative)
    if all(net.radial_parents[body] for body in net.gear_bodies):
        peak = max(relative.values(), default=Fraction())
        state["relative_max"] = float(peak)
        state["relative_ok"] = peak <= Fraction(str(cases["relative_gear_speed_factor"]))


def _reactions(net, space, ratio):
    """No losses fed back. Linearity allows changing torque by simple scaling."""
    mesh, torque, _ = space.balance(net.input, net.output, ratio, 1)
    residual = {k: 0.0 for k in space.index}
    residual[net.input] += 1
    residual[net.output] -= float(ratio)
    for relation, _ in space.rows:
        values = torque if relation.pitch_m is None else mesh
        for i, c in relation.terms:
            if i != net.base:
                residual[i] += c * relation.scale * values[relation.key]
    worst = max(map(abs, residual.values()))
    if not isfinite(worst) or worst > 1e-9 * max(1, abs(ratio)):
        raise ValueError("branch load allocation violates equilibrium")
    return mesh, {k: torque.get(k, 0.0) for k in net.sides}, worst


def _external(cases, ratio, torque):
    engine = torque * cases["engine_torque_Nm"] / cases["max_input_torque_Nm"]
    motor = torque * cases["motor_torque_Nm"] / cases["max_input_torque_Nm"]
    return dict(input=engine, rotor=motor, stator=-motor, output=-float(ratio * torque))


def _flow(net, rpm, mesh, torque, applied):
    """Signed power on wheel A in the carrier frame and on the steel side."""
    return dict(
        input=tau / 60 * rpm[net.input] * (applied["input"] + applied["rotor"]),
        output=-tau / 60 * rpm[net.output] * applied["output"],
        mesh={
            k: tau / 60 * m.pitch_m * m.teeth[0] * mesh[k] *
            (rpm[m.bodies[0]] - rpm[m.carrier]) for k, m in net.meshes.items()
        },
        elements={
            k: tau / 60 * torque[k] * rpm[a] for k, (a, _) in net.sides.items()
        },
    )


def _loss(net, state):
    # The signed mesh flow is Ft * rw * (wa - wc) before K-gamma.
    power = state["duty_flow_W"]["mesh"]
    state["mesh_loss"] = {
        k: (0.006 if any(m.internal) else 0.010) * abs(power[k])
        for k, m in net.meshes.items()
    }
    rpm = state["duty_rpm"]
    drag = state["drag_loss"]
    for name in net.ctx.elements:
        if name in state["engaged"]:
            drag[name] = 0.0
            continue
        try:
            a, b = net.sides[name]
            data = net.ctx.element_data[name]
            outer = strictly_positive(data["ro_mm"]) / 1000
            inner = strictly_positive(data["ri_mm"]) / 1000
            count = strictly_positive(data["interfaces"])
            gap = strictly_positive(data["stroke_mm"]) / (1000 * count)
            if not count.is_integer() or outer <= inner:
                raise ValueError("invalid friction geometry")
            delta = (rpm[a] - rpm[b]) * tau / 60
            value = 5e-4 * count * (outer**4 - inner**4) * delta**2 / gap
            drag[name] = value if isfinite(value) else None
        except BAD_DATA:
            drag[name] = None


def _drive(net, name, state, space, speeds):
    ctx = net.ctx
    if not speeds[net.output]:
        state["errors"].append("zero output speed under input drive")
        return
    ratio = 1 / speeds[net.output]
    duty = ctx.duty[name]
    target = Fraction(str(duty["target_ratio"]))
    error = abs(ratio / target - 1)
    polarity = ratio * target > 0
    tolerance = Fraction(str(ctx.cases["ratio_relative_tolerance"]))
    state.update(
        ratio=float(ratio), ratio_exact=[ratio.numerator, ratio.denominator],
        error=float(error), ratio_ok=polarity and error <= tolerance, ok=polarity,
    )
    if not polarity:
        state["errors"].append("wrong output direction")
    elif error > tolerance:
        state["errors"].append("ratio outside specified relative tolerance")
    _limits(net, name, state, speeds, ratio)
    state["duty_rpm"] = _numbers(speeds, duty["input_rpm"])
    force, element, residual = _reactions(net, space, ratio)
    maximum = ctx.cases["max_input_torque_Nm"]
    for prefix, t in (("", maximum), ("duty_", duty["input_torque_Nm"])):
        applied = state[prefix + "external_Nm"] = _external(ctx.cases, ratio, t)
        mesh = state[prefix + "mesh"] = _numbers(force, t)
        packs = state[prefix + "torque"] = _numbers(element, t)
        state[prefix + "flow_W"] = _flow(net, state[prefix + "rpm"], mesh, packs, applied)
    state.update(balance_ok=True, residual_Nm=residual * maximum)
    _loss(net, state)


def _solve(net, name):
    state = _state()
    ctx = net.ctx
    try:
        _command(net, name, state)
        if net.errors:
            state["errors"].append("unresolved transmission structure")
            return state
        space = net.state_space(state["engaged"], park=name == "P")
        ip, op = net.input, net.output
        state.update(dof=space.dof, terminal_rank=space.projection(ip, op))
        basis = space.drive(ip, op) if name == "N" else space.drive(ip)
        if basis is None:
            state["errors"].append("jammed shaft or undetermined internal rotation")
            return state
        speeds = net.extend(basis[0])
        turns = ctx.drive_turns[name, False] = {}
        state.update(speed=_numbers(speeds), span=span(speeds, turns=turns), solved=True)
        if name in ctx.duty:
            _drive(net, name, state, space, speeds)
            return state

        if name == "N":
            output = net.extend(basis[1])
            turns = ctx.drive_turns[name, True] = {}
            state.update(speed_out=_numbers(output), span_out=span(output, turns=turns), ok=True)
        else:
            neutral = ctx.states["N"]
            if not neutral["ok"] or state["engaged"] != neutral["engaged"]:
                state["errors"].append("parking requires the solved neutral combination")
            if not ctx.park.get("locked"):
                state["errors"].append("no verified parking lock")
            state["ok"] = not state["errors"]
        _limits(net, name, state, speeds, None)
        # The minimum-norm solution without applied shaft torque is zero.
        # The separate signed parking torques use the measured lock interface.
        state.update(
            balance_ok=True, mesh=dict.fromkeys(net.meshes, 0.0),
            torque=dict.fromkeys(net.sides, 0.0), residual_Nm=0.0,
            external_Nm=_external(ctx.cases, 0, 0),
        )
        state["flow_W"] = _flow(net, state["rpm"], state["mesh"], state["torque"], state["external_Nm"])
    except BAD_DATA as exc:
        state["errors"].append(str(exc))
    return state


def _duplicates(ctx):
    # Report all physical duplicates together.
    for name in ctx.duty:
        state = ctx.states[name]
        if not state["ok"]:
            continue
        state["duplicates"] = [
            other for other in ctx.duty if other != name and ctx.states[other]["ok"]
            and (ctx.states[other]["ratio_exact"] == state["ratio_exact"]
                 or ctx.states[other]["engaged"] == state["engaged"])
        ]


def _row(ctx, group, key, passed, failure, **data):
    if not passed:
        data["reason"] = failure
    ctx.emit(group, key, passed, **data)


def _diagnostics(net):
    ctx = net.ctx
    _row(ctx, "kinematics", "structure", not net.errors,
         "unresolved physical transmission", errors=net.errors, bodies=sorted(net.active),
         missing=bool(net.errors), input_body=net.input, output_body=net.output)
    for jid, reason in net.mesh_errors.items():
        ctx.issue("kinematics", "mesh/" + jid, reason, joint=jid,
                  parts=ctx.joints[jid]["parts"], dependency="transmission")
    for name, reason in net.element_errors.items():
        ctx.issue("shift", "element/" + name, reason, element=name, dependency="transmission")
    for jid, mesh in net.meshes.items():
        ctx.emit("kinematics", "branch/" + jid, True, joint=jid, parts=ctx.joints[jid]["parts"],
                 carrier=mesh.carrier, factor=ctx.kgamma[jid], branch=ctx.branches[jid],
                 parallel=ctx.share_group[jid])
    for name, state in ctx.states.items():
        tag = "state/" + name + "/"
        error = ", ".join(state["errors"])
        _row(ctx, "kinematics", tag + "command", state["command_ok"], error,
             state=name, engaged=state["engaged"], rod_mm=state["rod_mm"])
        _row(ctx, "kinematics", tag + "solution", state["solved"], error,
             state=name, dof=state["dof"], terminal_rank=state["terminal_rank"],
             speed=state["speed"], speed_out=state["speed_out"],
             span_rad=state["span"], span_out_rad=state["span_out"],
             missing=state["dof"] is None)
        if name in ctx.duty:
            _row(ctx, "kinematics", tag + "ratio", state["ratio_ok"], error,
                 state=name, ratio=state["ratio"], ratio_exact=state["ratio_exact"],
                 value=state["error"], min_value=0, max_value=ctx.cases["ratio_relative_tolerance"],
                 target=ctx.duty[name]["target_ratio"], dependency=None if state["ratio"] is not None else tag + "solution")
            _row(ctx, "kinematics", tag + "distinct", state["ok"] and not state["duplicates"],
                 "repeated drive or no usable ratio", state=name, duplicates=state["duplicates"])
        _row(ctx, "kinematics", tag + "balance", state["balance_ok"], error,
             state=name, mesh_N=state["mesh"], torque_Nm=state["torque"],
             residual_Nm=state["residual_Nm"], flow_W=state["flow_W"],
             dependency=None if state["solved"] else tag + "solution")
        _row(ctx, "kinematics", tag + "relative", state["relative_ok"],
             "unresolved or excessive relative gear speed", state=name, rpm=state["rpm"],
             by_support=state["relative"], value=state["relative_max"],
             max_value=ctx.cases["relative_gear_speed_factor"], missing=state["relative_max"] is None)

    for key in ("neutral", "park", "starts", "elements"):
        info = {}
        if key == "elements":
            info.update(parts=ctx.logic["unassigned"], incomplete=ctx.logic["incomplete"],
                        element_count=ctx.logic["element_count"])
        elif key == "starts":
            info.update(start_elements=ctx.logic["start_elements"])
        else:
            info.update(state="N" if key == "neutral" else "P")
        _row(ctx, "shift", "logic/" + key, ctx.logic[key], "unverified " + key, **info)
    for key, edge in ctx.edges.items():
        tag = "edge/" + key + "/"
        error = ", ".join(edge["errors"])
        _row(ctx, "shift", tag + "exchange", edge["exchange"], error, edge=key,
             off=edge["off"], on=edge["on"], common=edge["common"])
        _row(ctx, "shift", tag + "independent", edge["independent"], error,
             edge=key, dof=edge["dof"], terminal_rank=edge["terminal_rank"])
        for label, stage in edge["stages"].items():
            details = {k: v for k, v in stage.items() if k != "ok"}
            _row(ctx, "shift", tag + label, stage["ok"], error, edge=key,
                 n_out=edge["n_out"], high=edge["high"], low=edge["low"],
                 slip_W=edge["slip_W"], dependency=None if stage["measured"] else tag + "endpoints", **details)


def run(ctx):
    """Solve all states; neighboring, duty and duplicate checks need all rows."""
    net = Network(ctx)
    classify(net)
    ctx.states = {}
    ctx.drive_turns = {}
    for name in (*ctx.duty, "N", "P"):
        ctx.states[name] = _solve(net, name)
    _duplicates(ctx)
    logic(net)
    # Fix coverage before load evaluation. Zero or missing force readings
    # must never decide whether a physical branch needs to be tested.
    ctx.logic.update(
        active=sorted(net.active), drive_meshes=sorted(net.meshes),
        physical_elements=sorted(k for k in ctx.elements if ctx.element_data.get(k, {}).get("ok")),
    )
    ctx.edges = {str(i): handover(net, str(i), str(i + 1)) for i in range(1, 12)}
    _diagnostics(net)
