"""Verify tooth stress evidence and synchronous direct-drive load paths."""
from __future__ import annotations

from collections import Counter, defaultdict
from fractions import Fraction
import math
from urllib.parse import quote

from numbers import Real
from race_score import DRIVES


def finite(x):
    return isinstance(x, Real) and not isinstance(x, bool) and math.isfinite(x)


def _eligible(admitted, states):
    duties = admitted["duties"]
    allowed = Counter(admitted["powered"])
    solved = Counter(admitted["solved"])
    candidates = {}
    for s in DRIVES:
        row, state = duties.get(s, {}), states.get(s, {})
        exact = state.get("ratio_exact")
        engaged = state.get("engaged")
        if (admitted.get("network") is not True or allowed[s] != 1 or solved[s] != 1
                or row.get("usable") is not True
                or row.get("duplicate_of") is not None or type(state.get("dof")) is not int
                or state["dof"] != 1
                or not all(state.get(k) is True for k in ("command_ok", "solved", "ok", "balance_ok"))
                or not isinstance(engaged, list) or not all(isinstance(k, str) for k in engaged)
                or len(engaged) != len(set(engaged))
                or not isinstance(exact, list) or len(exact) != 2
                or not all(type(x) is int for x in exact) or exact != row.get("measured")
                or exact[1] == 0):
            continue
        ratio = Fraction(*exact)
        if ratio * (-1 if s.startswith("R") else 1) > 0:
            candidates[s] = ratio, tuple(sorted(engaged))
    # Admission has already chosen one representative of a repeated command or ratio.
    # If the input labels both as winners, neither is an independent proof.
    ratios = Counter(r for r, _ in candidates.values())
    commands = Counter(k for _, k in candidates.values())
    return {s for s, (r, k) in candidates.items() if ratios[r] == commands[k] == 1}


def _proof(row, state, joint, parts, force, side):
    root = side is not None
    quantity, cap = ("bending_MPa", 500.) if root else ("contact_MPa", 1450.)
    key = state + "/" + quote(joint, safe="") + (f"/{side}" if root else "")
    x, limit = row.get("value"), row.get("max_value")
    high = row.get("upper_bound", x)
    return (row.get("ok") is True and not row.get("unresolved")
            and row.get("id") == key and row.get("quantity") == quantity
            and row.get("parts") == parts and (not root or row.get("part") == parts[side])
            and finite(row.get("tangential_N")) and row["tangential_N"] == force
            and finite(x) and finite(limit) and finite(high)
            and 0 < limit <= cap and 0 <= x <= high <= limit + 1.e-9)


def _direct_drive(checks, state, s):
    """A zero-load gear set is not a witness. Require a positive, rated 1:1 path."""
    if Fraction(*state["ratio_exact"]) != 1 or state["external_Nm"].get("output") != -1600:
        return False
    rows = defaultdict(list)
    for r in checks:
        if r.get("state", s) == s:
            rows[r["group"]].append(r)

    def good(r):
        return r.get("ok") is True and not r.get("unresolved")

    def unique(group, **fields):
        matches = [r for r in rows[group] if all(r.get(k) == v for k, v in fields.items())]
        return matches[0] if len(matches) == 1 and good(matches[0]) else {}

    balance = unique("kinematics", id=f"state/{s}/balance", state=s)
    power = balance.get("flow_W") or {}
    torque = state.get("torque")
    if (not isinstance(torque, dict) or balance.get("torque_Nm") != torque
            or balance.get("mesh_N") != state["mesh"]
            or not _close(power.get("input"), power.get("output")) or power["input"] <= 0):
        return False

    def shaft(key):
        # Use the physical endpoint identity. Position and extension are
        # installation checks. The rated spline row below must still bind
        # this exact instance to the prescribed torque on its rigid group.
        matches = [r for r in rows["interface"] if r["id"] == key]
        if len(matches) != 1 or matches[0].get("unresolved"):
            return None
        parts = matches[0].get("parts", ())
        return parts[0] if len(parts) == 1 else None

    source, sink, motor = map(shaft, ("input.shaft", "output.shaft", "motor.rotor"))
    owner = {}
    for r in rows["rigid_group"]:
        if good(r):
            for part in r.get("parts", ()):
                if part in owner:
                    return False
                owner[part] = r["body"]
    if (not all(x and x in owner for x in (source, sink, motor))
            or owner[source] != owner[motor] or owner[source] == owner[sink]):
        return False
    # Every transmitting coupling needs a rated capacity witness. Build the
    # physical connection from actual clutch sides, never from equal speeds.
    network = defaultdict(Counter)
    transmitting = set()
    for k, t in torque.items():
        if not finite(t):
            return False
        if t == 0:
            continue
        caps = unique("element_rating", item="capacity", element=k, state=s)
        sides = unique("element", item="sides", element=k)
        ends = sides.get("bodies", ())
        if (k not in state["engaged"] or sides.get("type") != "clutch" or len(ends) != 2
                or not finite(caps.get("torque_Nm")) or not _close(abs(t), abs(caps["torque_Nm"]))
                or not finite(caps.get("value")) or caps["value"] + 1.e-9 < 1.25*abs(t)):
            return False
        u, v = ends
        network[u][v] += abs(t)
        network[v][u] += abs(t)
        transmitting.add(k)

    # No cut of the direct-drive path may carry less than the rated torque.
    # At most eight clutches are present, so all bipartitions are small.
    entry, exit_body = owner[source], owner[sink]
    connected = {entry}
    for _ in range(len(transmitting)):
        connected |= {b for a in connected for b in network[a]}
    if exit_body not in connected:
        return False
    middle = sorted(connected - {entry, exit_body})
    for mask in range(1 << len(middle)):
        left = {entry} | {v for i, v in enumerate(middle) if mask & (1 << i)}
        if math.fsum(t for u in left for v, t in network[u].items() if v not in left) < 1600.-1.e-6:
            return False

    # Check the load path itself, including its real shafts and connections.
    members = {p for p, b in owner.items() if b in connected}
    stress = [r for r in rows["stress"] if r.get("state") == s and
              (r.get("body") in connected or r.get("element") in transmitting
               or members.intersection(r.get("parts", ())))]
    if not all(good(r) for r in stress):
        return False
    if any(not _close(state.get("speed", {}).get(b), 1)
           or not unique("stress", state=s, body=b, check="balance")
           for b in connected):
        return False
    for name, shaft_part, required in (("input", source, 1150.), ("rotor", motor, 450.),
                                       ("output", sink, 1600.)):
        spline = unique("stress", state=s, check="spline", interface=name)
        t = spline.get("torque_Nm")
        if shaft_part not in spline.get("parts", ()) or not finite(t) or not _close(abs(t), required):
            return False
    for kind in ("section_plane", "section_cylinder"):
        tested = {r.get("member") for r in stress if r.get("check") == kind}
        if not {source, sink} <= tested or not connected <= {owner.get(p) for p in tested}:
            return False
    # Match stress_connections: groove seats (e.g. oil seals) are rigid
    # installations but are not load-bearing shaft joints.
    joints = {r.get("joint") for r in stress if r.get("joint")}
    return all(good(r) and r.get("joint") in joints for r in rows["joint"]
               if r.get("rigid") and r.get("kind") in ("fixed", "weld", "spline")
               and members.intersection(r.get("parts", ())))


def gear_strength(admitted, checks, states):
    """Cover every physical drive mesh, including branches with zero load."""
    required = admitted.get("drive_meshes")
    if required is not None:
        required = set(required)
    meshes = {}
    invalid_mesh = False
    by_state = defaultdict(list)
    for r in checks:
        group = r.get("group")
        if group == "mesh":
            joint, parts = r.get("joint"), r.get("parts")
            if required is not None and isinstance(joint, str) and joint not in required:
                continue
            if (not isinstance(joint, str) or not joint or joint in meshes
                    or r.get("id") != joint or r.get("ok") is not True or r.get("unresolved")
                    or not isinstance(parts, (list, tuple)) or len(parts) != 2 or parts[0] == parts[1]):
                invalid_mesh = True
            else:
                meshes[joint] = parts
        elif group in ("gear_contact", "gear_bending"):
            by_state[r.get("state")].append(r)
    if required is not None and required != meshes.keys():
        invalid_mesh = True
    eligible = _eligible(admitted, states)
    duties = {}
    for s in DRIVES:
        state = states.get(s, {})
        load = state.get("external_Nm") or {}
        forces = state.get("mesh") or {}
        rated = (load.get("input") == 1150 and load.get("rotor") == 450
                 and isinstance(state.get("mesh"), dict) and not invalid_mesh
                 and forces.keys() == meshes.keys() and all(finite(f) for f in forces.values()))
        # kinematics_math.balance solves reaction forces by rational elimination.
        # A small nonzero force still calls for a full tooth assessment.
        loaded = rated and any(f != 0 for f in forces.values())
        seen = set()
        valid = bool(rated)
        for r in by_state[s]:
            joint = r.get("joint")
            side = r.get("side")
            if (not rated or joint not in meshes
                    or (r["group"] == "gear_bending" and (type(side) is not int or side not in (0, 1)))
                    or (r["group"] == "gear_contact" and side is not None)
                    or (joint, side) in seen
                    or not _proof(r, s, joint, meshes[joint], forces[joint], side)):
                valid = False
                continue
            seen.add((joint, side))
        direct = (valid and s in eligible and not loaded and _direct_drive(checks, state, s))
        complete = (valid and len(seen) == 3*len(meshes))
        passed = s in eligible and complete and (loaded or direct)
        duties[s] = dict(eligible=s in eligible, rated=rated, direct=direct,
                         expected=3*len(meshes), checks=len(by_state[s]), accepted=len(seen),
                         passed=passed)
    return duties


def _close(a, b):
    return finite(a) and finite(b) and math.isclose(a, b, rel_tol=1.e-12, abs_tol=1.e-12)
