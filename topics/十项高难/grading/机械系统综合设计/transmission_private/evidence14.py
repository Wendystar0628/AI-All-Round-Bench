"""十二速实测记录到固定判据。这里只读物理证据，不重跑 CAD 或增载试验。"""
from __future__ import annotations

from math import fsum, isclose

from race_score import DRIVES, PAIRS, SHIFTS
from transmission.endurance import DOUBLED, good, require, valid
from transmission.runner import STAGES
from .functions import Evidence, STATE_TESTS


def needs_motion(states, logic, rows):
    """Do not let a load failure hide independent motion or neutral credit."""
    commanded = {k for k, s in states.items() if s.get("command_ok")}
    if commanded.issuperset((*DRIVES, "N", "P")):
        return True
    drives = {k for k in DRIVES if k in commanded and states[k].get("ratio_ok")}
    if drives and (logic.get("neutral") or logic.get("park")):
        return True
    return any(a in drives and b in drives for a, b in PAIRS)


def _inspect(data):
    """投影、自检抽样和程序异常不能作为完整判卷。缺件则由受影响的检查正常失败。"""
    scope = data["scope"]
    rows = data["checks"]
    require(scope["whole_machine"] is True and not scope["failures_only"]
            and not scope["groups"] and not any(scope["filters"].values())
            and "score_samples" not in scope and not data["errors"]
            and tuple(scope["stages"]) == tuple(data["completed"]) == STAGES
            and rows and len(rows) == data["measured"]
            and not data["input_and_dependency_failures"], "缺少完整整机测量")
    require(not data["unresolved"] and all(
        type(r.get("ok")) is bool and r["group"] != "checker"
        and not (r.get("checker_error") or r.get("numerical_error") or r.get("unresolved"))
        for r in rows), "测量异常或仍有未确认项")
    failed = sum(not r["ok"] for r in rows)
    require(data["failed"] == failed and data["ok"] is (failed == 0), "实测结论与明细不符")
    shortcut = scope.get("motion_shortcut")
    if shortcut == "no_eligible_path":
        require(failed and not needs_motion(data["states"], data["logic"], rows),
                "运动检查仍影响独立分项")
    elif shortcut is not None:
        require(shortcut == "initial" and any(r["group"] == "clearance"
                and r["id"] == "initial" and not r["ok"] for r in rows),
                "缺少初装位置不合格的实测证据")
    witnessed = {r["id"].rsplit("/", 1)[0] for r in rows if r["group"] == "clearance.pair"
                 and not r["ok"] and not r.get("dependency") and not r.get("missing")}
    for r in rows:
        if r.get("remaining_steps_not_needed"):
            require(r["group"] == "assembly" and not r["ok"], "省略装入步骤但缺少装入失败记录")
        if r["group"] == "clearance" and r.get("remaining_pairs_not_needed"):
            require(not r["ok"] and r.get("failed_pairs") and r["id"] in witnessed,
                    "提前结束的运动工位缺少实测干涉")
    for path, cause in scope.get("paths_not_needed", {}).items():
        states = ("P",) if path == "P/parking" else next(
            ((a, b) for a, b in PAIRS if path == "edge/" + a), ())
        require(cause in {s + "/" + p for s in states for p in ("engage", "steady")}
                and any(r["group"] == "clearance" and r["id"] == cause and not r["ok"]
                        and r.get("failed_pairs") and not r.get("dependency") for r in rows),
                "缺少对应端点的实测干涉")
    for state, decision in scope.get("stress_shortcuts", {}).items():
        if decision.get("scope") == "state_strength":
            require(state in DRIVES and decision.get("group") in ("gear_bending", "gear_contact") and any(
                r["group"] == decision["group"] and r["id"] == decision.get("id")
                and r.get("state") == state and not r["ok"]
                and not r.get("dependency") and not r.get("missing") for r in rows),
                "强度检查缺少同工况实测失效证据")
            continue
        # 已有本工况的明确失效，可省去其余截面。其他工况的失效不能作证。
        require(decision.get("scope") == "remaining_sections"
                and decision.get("group") == "stress"
                and any(r["group"] == "stress" and r["id"] == decision.get("id")
                        and r.get("state") == state and not good(r) for r in rows),
                "截面检查跳过但缺少同工况失效证据")


def _local(ev):
    facts = ev.facts
    verified = set(facts["verified_joints"])
    gears = any(
        good(r) and r["id"] in verified and r.get("contact_ok")
        and r.get("continuous_ok") and r.get("accuracy_ok") and r.get("roots_ok")
        and len(set(r["rims"])) == 2
        and all(ev.passed("rim", rim) and ev.passed("rim_material", rim)
                and ev.passed("gear_root", f"{r['id']}/{i}")
                for i, rim in enumerate(r["rims"]))
        for r in ev.groups["mesh"])
    # rotor 约束在确认实测支座、径向跨距、双向轴向限位之后才生成。
    # 不要求局部答卷已把该约束链延伸到整台壳体。
    mounts = any(good(r) and r.get("radial") and ev.passed("constraint", "rotor/" + r["body"])
                 for r in ev.groups["support"])
    connections = any(
        good(r) and r["id"] in verified and r.get("rigid")
        and r.get("kind") in ("fixed", "weld", "spline")
        and (r["kind"] != "spline" or ev.passed("spline", r["id"])
             and ev.passed("spline_accuracy", r["id"] + "/backlash_mm"))
        for r in ev.groups["joint"])
    packs = any(
        good(r) and r.get("item") == "press"
        and facts["controls"].get(r["element"], {}).get("installed")
        and ev.passed("element", r["element"] + ":mechanism")
        and ev.passed("element", r["element"] + ":lock")
        and 0 < (r.get("value") or 0) <= (r.get("force_limit_N") or 0) + 1e-9
        and (r.get("capacity_Nm") or 0) > 0
        for r in ev.groups["element"])
    return dict(gears=gears, mounts=mounts, connections=connections, packs=packs,
                hydraulics=any(ev.circuits_ok.values()))


_SLIDING = ("pressure_MPa", "pv_MPa_m_s", "speed_m_s")


def _durability(ev):
    """寿命只消费各谱载荷。损失不全不会抹去已经完成的寿命试验。"""
    spectra = ev.data["endurance"]["spectra"]
    require(set(spectra) == set(DOUBLED), "寿命谱缺失")
    for spectrum in spectra.values():
        require(not any(x.get("unresolved") for x in spectrum["supports"].values()),
                "支承损伤区间跨限，须完成复测")
    if not ev.seated or not ev.whole(("support_life", "support_damage"), ()):
        return False
    # 与 loads._life 的适用范围相同。纯滑动支承按压力、PV 和转速检查，
    # 不能要求它提供不存在的滚动寿命，也不能通过漏掉额定轴承免检。
    gears = {p for r in ev.groups["mesh"] for p in r.get("parts", ())}
    bodies = {r["id"] for r in ev.groups["body"] if gears.intersection(r.get("parts", ()))}
    expected = {r["id"] for r in ev.supports
                if r.get("kind") == "catalog" and r.get("body") in bodies}
    life = {r["support"] for r in ev.groups["support_life"]}
    damage = {(r["support"], r["state"]) for r in ev.groups["support_damage"]}
    if not expected <= life or damage != {(k, s) for k in life for s in DRIVES}:
        return False
    duty = {(r.get("support"), r.get("state")) for r in ev.groups["support_balance"]
            if r.get("case") == "duty" and good(r)}
    if not all((sid, s) in duty for sid in ev.support_ids for s in DRIVES):
        return False
    # All three spectra use the same nominal points with different durations.
    # Plain journals and thrust faces have limits at each point, no fatigue law.
    sliding = {r["id"] for r in ev.supports if r.get("kind") in ("journal", "thrust")}
    limits = set()
    for r in ev.groups["support_sliding"]:
        if r.get("case") == "duty" and r.get("state") in DRIVES:
            if not good(r):
                return False
            limits.add((r.get("support"), r["state"], r.get("quantity")))
    if not all((sid, s, q) in limits for sid in sliding for s in DRIVES for q in _SLIDING):
        return False
    for spec in spectra.values():
        if spec["hours"] != 6000 or not spec["life_ok"] or set(spec["supports"]) != life:
            return False
        for x in spec["supports"].values():
            terms = x["by_state"]
            if not (good(x) and not x["missing"] and set(terms) == set(DRIVES)
                    and valid(x["damage"]) and valid(x["upper"]) and x["damage"] <= x["upper"] <= 1 + 1e-9
                    and all(valid(t["upper"]) and valid(t["damage"])
                            and t["damage"] <= t["upper"] and t["hours"] > 0
                            for t in terms.values())
                    and isclose(fsum(t["hours"] for t in terms.values()), 6000)
                    and isclose(fsum(t["damage"] for t in terms.values()), x["damage"])
                    and isclose(fsum(t["upper"] for t in terms.values()), x["upper"])):
                return False
    return True


def _support_cases(ev, rows, cases, reaction):
    """同挡、同支承、同载荷，另一件上的试验不能填补缺测。"""
    if not ev.seated or not all(good(r) for r in rows
                               if r["group"] in (reaction, "support_rating", "support_sliding")):
        return False
    ratings = {(r.get("support"), r.get("case"), r.get("quantity")) for r in rows
               if r["group"] in ("support_rating", "support_sliding")}
    balances = {(r.get("support"), r.get("case")) for r in rows if r["group"] == reaction}
    for support in ev.supports:
        sid = support["id"]
        required = (("radial_N", "axial_N", "relative_rpm") if support.get("kind") == "catalog"
                    else _SLIDING)
        if not all((sid, case) in balances and all((sid, case, q) in ratings for q in required)
                   for case in cases):
            return False
    return True


def _support_load(ev, s):
    rows = ev.states[s]
    cases = ("max", "zero") if s == "P" else ("max", "zero", "duty")
    measured_units = {r.get("unit") for r in rows if r["group"] == "unit.speed"}
    if (measured_units != ev.speed_units
            or not all(good(r) for r in rows if r["group"] in ("unit.speed", "element_rating"))
            or not ev.passed("kinematics", f"state/{s}/balance")
            or not _support_cases(ev, rows, cases, "support_balance")):
        return False
    measured = {(r.get("element"), r.get("item")) for r in rows if r["group"] == "element_rating"}
    engaged = ev.data["states"][s]["engaged"]
    for e in ev.controls:
        items = (("speed", "capacity", "pressure", "ring_load", "end_pressure")
                 if e in engaged else ("speed", "return"))
        if not all((e, item) in measured for item in items):
            return False
    return {e for e, _ in measured} == ev.controls.keys()


def _gear_speed(ev, s):
    return (ev.data["states"][s].get("relative_ok") is True
            and ev.passed("kinematics", f"state/{s}/relative"))


def _tooth_load(ev, s):
    proof = ev.facts["gear_strength"][s]
    rows = [r for r in ev.states[s] if r["group"] in {"gear_contact", "gear_bending"}]
    return bool(len(rows) == proof["expected"] and all(map(good, rows))
                and ev.passed("kinematics", f"state/{s}/balance")
                and _gear_speed(ev, s))


def _sections(rows):
    return {"balance", "section_plane", "section_cylinder"} <= {r["check"] for r in rows} and all(map(good, rows))


def _static_lock(ev):
    """Each lock band needs its own applied torque, reactions and structural proof."""
    if not ev.passed("parking", "structure") or not ev.whole(("parking",), ("parking",)):
        return False
    for side, torque in (("+", 9000), ("-", -9000)):
        applied = ev.keys["parking", "external/" + side]
        if (len(applied) != 1 or applied[0].get("torque_Nm") != torque
                or applied[0].get("reaction_Nm") != -torque):
            return False
        rows = [r for r in ev.states["P"] if r.get("parking_case") == side]
        reactions = [r for r in rows if r["group"] == "support_parking"]
        if (any(r.get("torque_Nm") != torque for r in reactions)
                or not _support_cases(ev, rows, ("park/" + side,), "support_parking")):
            return False
        structure = [r for r in rows if r["group"] == "stress" and r.get("case") == "park"
                     and r.get("parking_torque_Nm") == torque]
        if not _sections(structure) or not any(
                r["check"] == "spline" and r.get("interface") == "output" and r.get("torque_Nm") == torque
                for r in structure):
            return False
    return all(map(good, ev.groups["support_parking"]))


# Remaining structure and engagement have their own witnesses. A new check
# elsewhere cannot silently become another reason to deny this item.
_STRUCTURE = {
    "input", "base_seat", "body", "rigid_group", "constraint", "support", "support_chain",
    "mount", "rim", "mesh", "gear_index", "mesh_accuracy", "gear_root", "spline",
    "spline_accuracy", "element",
}


def _integrity(ev):
    if not (ev.data["logic"].get("elements") and ev.passed("kinematics", "structure")
            and all(ev.passed("loss", s) for s in DRIVES)):
        return False
    if not ev.whole(_STRUCTURE, ("body", "support", "element")):
        return False
    if not all(good(r) for r in ev.groups["joint"] if r.get("kind") != "weld"):
        return False
    # Kinematic accuracy and limiting gear speed are already tested on
    # the individual drive. Check the command, actual solution and balance
    # independently, including irregularities in a transmission branch.
    if not all(ev.passed("kinematics", f"state/{s}/{key}")
               for s in DRIVES for key in ("command", "solution", "balance")):
        return False
    for r in ev.groups["kinematics"]:
        s = r.get("state")
        if ((s in DRIVES and r["id"] == f"state/{s}/ratio")
                or (s in (*DRIVES, "P") and r["id"] == f"state/{s}/relative")):
            continue
        if not good(r):
            return False
    return all(good(r) for r in ev.states["N"] if r["group"] in STATE_TESTS)


def _whole(ev, actions, durable):
    f, data = ev.facts, ev.data
    # The minimum common object is a physical driveline, not a bag of parts.
    machine = bool(f["admitted"]["network"] and all(f["areas"].get(k) for k in
                   ("housing", "input", "output", "gearing", "supports")))
    commanded = all(data["states"].get(s, {}).get("command_ok") for s in (*DRIVES, "N", "P"))
    covered = (machine and commanded and not f["unclassified"]
               and f["areas"].get("elements") and f["areas"].get("oil")
               and 0 < len(ev.controls) <= 8 and ev.controls.keys() == f["controls"].keys())
    manufacture = {"input.part", "rim_material", "interface", "shaft_spline", "envelope", "keepout", "forms"}
    movement = {"motion", "motion.spring", "motion.float", "clearance", "clearance.pair"}
    m = data["metrics"]
    def weld(r):
        return r["group"] == "joint" and r.get("kind") == "weld"

    interfaces = bool(machine and ev.whole(manufacture, manufacture) and m.get("mass_complete")
                      and m.get("motor_installed")
                      and not any(r.get("diameter_only") for r in ev.groups["oil"])
                      and all(ev.passed("shaft_spline", role) for role in ("input", "output", "rotor"))
                      and all(good(r) for r in ev.groups["joint"] if weld(r))
                      and all(len(ev.groups[g]) == f["installed"] for g in ("envelope", "keepout"))
                      and ev.passed("metrics", "mass"))
    assembly = machine and ev.passed("assembly", "coverage") and all(map(good, ev.groups["assembly"]))
    running = (machine and commanded and ev.whole(movement, ("motion", "clearance"))
               and all(a["motion"] for a in actions["powered"].values())
               and ev.path("N/engage", "N/steady", "N/output", "P/engage", "P/steady")
               and all(ev.path(f"edge/{a}/apply", f"edge/{a}/release") for a, _ in PAIRS))
    oil = bool(machine and data["logic"].get("element_count") == len(ev.controls) and actions["system_oil"])
    integrity = bool(covered and _integrity(ev))
    return dict(interfaces=interfaces, assembly=assembly, movement=running, oil=oil,
                durability=machine and durable, integrity=integrity)


def checks(data):
    """仅按本卷、该挡或该系统的实测证据授分。全机合格另查所有硬要求。"""
    _inspect(data)
    ev = Evidence(data)
    actions = ev.functions()
    powered = actions["powered"]
    logic = data["logic"]
    count = logic.get("element_count")
    legal = type(count) is int and 0 <= count <= 8
    ratio = {s: legal and powered[s]["ratio"] and ev.passed("kinematics", f"state/{s}/command")
             and ev.passed("kinematics", f"state/{s}/solution") for s in DRIVES}
    teeth = {s: ratio[s] and powered[s]["rated"] and _tooth_load(ev, s) for s in DRIVES}
    shafts = {s: teeth[s] and _sections([r for r in ev.states[s] if r["group"] == "stress"])
              for s in DRIVES}
    supports = {s: ratio[s] and count == len(ev.controls) and powered[s]["actuators"]
                and powered[s]["oil"] and _support_load(ev, s) for s in DRIVES}
    shift, exchange = {}, {}
    for a, b in PAIRS:
        result = actions["adjacent"][a]
        exchange[a, b] = ratio[a] and ratio[b] and result["exchange"]
        both = exchange[a, b] and all(powered[s]["actuators"] and powered[s]["oil"]
                                      and powered[s]["motion"] for s in (a, b))
        shift[a, b] = both and result["up"]
        shift[b, a] = both and result["down"]
    aux = actions["auxiliary"]
    neutral = bool(any(ratio.values()) and aux["N"] and data["states"]["N"].get("command_ok"))
    starts = {s: neutral and ratio[s] and v for s, v in aux["starts"].items()}
    park_static = bool(any(ratio.values()) and aux["P"] and _static_lock(ev))
    park = bool(park_static and ev.path("P/steady") and _gear_speed(ev, "P") and _support_load(ev, "P")
                and any(r["group"] == "stress" and r["check"] == "balance" and r.get("case") in ("max", "zero")
                        for r in ev.states["P"])
                and all(good(r) for r in ev.states["P"] if r["group"] in STATE_TESTS))
    return dict(local=_local(ev), ratio=ratio, exchange=exchange, teeth=teeth, shafts=shafts, supports=supports,
                shift=shift, logic=dict(neutral=neutral, park_static=park_static, park=park), starts=starts,
                whole=_whole(ev, actions, _durability(ev)),
                acceptance=dict(physical=data["ok"],
                                spectra=all(good(t) for t in data["endurance"]["spectra"].values())))


_STRESS = {"pin_bending", "spline", "weld", "pin_shear", "screw_shear", "screw_tension",
           "hole_bearing", "section_plane", "section_cylinder"}


def _ratio(r):
    g = r["group"]
    if g == "stress":
        if r.get("check") not in _STRESS or r.get("interface") in ("input", "output", "rotor"):
            return None
    elif g == "support_rating":
        if r.get("quantity") not in ("radial_N", "axial_N"):
            return None
        if r["max_value"] == 0 and r["value"] == 0:  # 无该方向的支承作用
            return None
    elif g == "support_sliding":
        if r.get("quantity") not in ("pressure_MPa", "pv_MPa_m_s"):
            return None
    elif g == "element_rating":
        if r.get("item") not in ("capacity", "ring_load", "pressure", "end_pressure"):
            return None
    elif g not in ("gear_bending", "gear_contact"):
        return None
    if g == "element_rating" and r["item"] == "capacity":
        # min_value 已含 1.25 倍静摩擦裕量。
        demand, limit = r.get("min_value"), r.get("value")
    else:
        demand, limit = r.get("value"), r.get("max_value")
    require(good(r) and valid(demand) and valid(limit) and limit > 0 and demand <= limit + 1e-9,
            "额定承载无有效实测或超限 " + r["id"])
    u = min(demand / limit, 1.)
    return u * u if g == "gear_contact" else u


def utilization(data, *, details=None):
    """只取可设计的承载极限。保留每个方向自己的实测阶段与限制部件。"""
    require(data["ok"] and not data["scope"].get("stress_shortcuts"), "整机检查未通过")
    peaks = dict.fromkeys(DRIVES + SHIFTS, 0.)
    for r in data["checks"]:
        s = r.get("state")
        if s not in DRIVES:
            continue
        u = _ratio(r)
        if u is not None and u > peaks[s]:
            peaks[s] = u
            if details is not None:
                details[s] = {k: r[k] for k in ("id", "group", "case", "parts", "support", "element",
                                                 "check", "joint", "item", "quantity") if k in r}
                details[s]["utilization"] = u
    for a, b in PAIRS:
        phases = data["edges"][a]["stages"]
        for edge, names in (((a, b), ("endpoints", "transfer", "speed")),
                            ((b, a), ("endpoints", "reverse"))):
            for name in names:
                stage = phases[name]
                # _stage 已按相对滑差区分静态与滑摩容量。转速只是合格限值。
                for field in ("capacity_ratio", "pressure_ratio"):
                    u = stage.get(field)
                    require(good(stage) and stage.get("measured") and valid(u) and u <= 1,
                            f"交接承载不完整 {edge} {name}")
                    if u > peaks[edge]:
                        peaks[edge] = u
                        if details is not None:
                            details[edge] = dict(id=f"edge/{a}/{name}", group="shift", case=name,
                                                 element=stage["limiting"][field], check=field,
                                                 utilization=u)
    require(all(peaks.values()), "额定工况缺少正承载证据")
    return peaks
