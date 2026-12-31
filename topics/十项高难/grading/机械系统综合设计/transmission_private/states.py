"""Determine which physical duties are independent and which states were solved."""
from __future__ import annotations

from fractions import Fraction


def drives(ctx, *, network=True, invalid_controls=()):
    """Duties stay in their published order, even when the measured row is missing."""
    rows = {}
    count = ctx.logic.get("element_count")
    permitted = network and type(count) is int and 0 <= count <= 8
    eligible = []
    for i, (name, duty) in enumerate(ctx.duty.items()):
        state = ctx.states.get(name, {})
        measured = state.get("ratio_exact")
        result = rows[name] = dict(usable=False, measured=measured, duplicate_of=None)
        if not permitted or not all(state.get(x) for x in ("solved", "command_ok")):
            continue
        if set(invalid_controls).intersection(state.get("engaged", ())):
            continue
        if not measured or state.get("dof") != 1:
            continue
        actual = Fraction(*measured)
        target = Fraction(str(duty["target_ratio"]))
        error = float(abs(actual / target - 1))
        result["usable"] = bool(state.get("ok") and actual * target > 0)
        key = tuple(sorted(state["engaged"]))
        # Break duplicate ties in published order inside the two flat
        # accuracy bands. Other candidates are ordered by relative error.
        priority = min(.50, max(.01, error)) if result["usable"] else .50
        eligible.append((not result["usable"], priority, i, name, actual, key))
    seen_speed, seen_command = {}, {}
    for _, _, _, name, ratio, key in sorted(eligible):
        duplicate = seen_speed.get(ratio) or seen_command.get(key)
        if duplicate:
            rows[name]["duplicate_of"] = duplicate
            continue
        seen_speed[ratio] = seen_command[key] = name
    return rows


def admission(ctx, network, invalid_controls):
    ratios = drives(ctx, network=network, invalid_controls=invalid_controls)
    blocked = {k for k, state in ctx.states.items()
               if set(invalid_controls).intersection(state.get("engaged", ()))}
    valid = {k for k, r in ratios.items() if r["usable"] and not r["duplicate_of"]}
    n = bool(network and "N" not in blocked and ctx.logic.get("neutral") and ctx.states.get("N", {}).get("ok"))
    p = bool(n and ctx.logic.get("park") and ctx.states.get("P", {}).get("ok"))
    # Wrong-way but unique motion can be measured; its ratio and edges have no
    # credit. A repeated power command contributes to exactly one duty.
    resolved = {k for k, row in ratios.items() if network and k not in blocked and not row["duplicate_of"]
                and row.get("measured") and ctx.states.get(k, {}).get("solved")
                and ctx.states[k].get("command_ok")}
    if n:
        resolved.add("N")
    if p:
        resolved.add("P")

    return dict(network=network, powered=sorted(valid), solved=sorted(resolved), duties=ratios,
                drive_meshes=ctx.logic.get("drive_meshes"))
