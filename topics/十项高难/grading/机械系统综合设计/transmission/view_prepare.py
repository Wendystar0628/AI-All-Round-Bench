"""Build a drawing from normalized instance keys and measured displacements."""

from __future__ import annotations

from fnmatch import fnmatchcase
import math

import numpy as np

from common.geometry import bounds
from common.model import finite
from .view_scene import ORANGE, STEEL, PALETTE, UNIT, Item, Plane, Scene, Trace, transform
from .view_measure import measure_pair, measure_profile
from .view_sheet import fmt, mix, TEAL, RED


ROLE = dict(
    housing="壳体",
    gear="齿轮",
    shaft="轴",
    drum="鼓",
    hub="毂",
    support="支承",
    gear_pin="齿轮轴销",
    piston="活塞",
    backplate="背板",
    lock="锁止件",
    rod="驻车杆",
    guide="导向件",
    spacer="隔套",
    plug="堵头",
    screw="螺钉",
    pin="销",
    snap_ring="卡环",
    bearing="轴承",
    return_spring="回位弹簧",
    parking_spring="驻车弹簧",
    stator="定子",
    rotor="转子",
    steel_plate="钢片",
    friction_plate="摩擦片",
    bushing="衬套",
    rotary_seal="旋转密封",
    piston_seal="活塞密封",
    o_ring="O 形圈",
    oil_seal="油封",
)

# Role colours must be the same after filtering a component group.
ROLE_COLORS = dict(
    zip(
        ROLE,
        (
            (94, 132, 159),
            (211, 138, 62),
            (44, 119, 146),
            (57, 150, 142),
            (126, 102, 162),
            (165, 116, 94),
            (114, 126, 150),
            (198, 102, 58),
            (96, 150, 106),
            (197, 108, 100),
            (52, 145, 180),
            (144, 126, 171),
            (132, 146, 112),
            (166, 131, 76),
            (180, 191, 202),
            (114, 132, 166),
            (87, 102, 109),
            (126, 160, 100),
            (173, 153, 69),
            (192, 128, 152),
            (99, 103, 159),
            (199, 104, 68),
            (108, 160, 179),
            (174, 82, 86),
            (160, 124, 58),
            (147, 101, 132),
            (71, 101, 110),
            (78, 109, 106),
            (120, 136, 71),
        ),
        strict=True,
    )
)


def _values(ctx, name):
    return dict(
        instance=name,
        part=name,
        group=name.split("#")[0],
        body=ctx.body_of.get(name, ""),
        role=ctx.parts[name].role,
        standard=ctx.standard.get(name, ""),
        material=ctx.parts[name].material,
    )


def select(ctx, specs):
    names = set()
    for spec in specs:
        group, mark, value = spec.partition(":")
        if spec in ctx.parts or spec in ctx.asm.alias:
            matches = {ctx.ref(spec)}
        else:
            if not mark or group not in (
                "part",
                "instance",
                "group",
                "body",
                "role",
                "standard",
                "material",
            ):
                group, value = "instance", spec
            matches = set()
            for n in ctx.parts:
                key = _values(ctx, n)[group]
                if key and (value == key or fnmatchcase(key, value)):
                    matches.add(n)
        if not matches:
            raise ValueError(f"选择器无匹配实例 {spec!r}")
        names.update(matches)
    return names


def _state(ctx, opt, scene):
    if opt.state is None:
        return {}
    from .motion import poses

    d = ctx.states.get(opt.state)
    if not d or not d.get("solved"):
        reason = "；".join(d.get("errors", [])) if d else str(ctx.errors or "无状态记录")
        raise ValueError(f"{opt.state} 挡无唯一位姿 · {reason}")
    if opt.state == "P" and (not d.get("ok") or not ctx.park.get("locked")):
        raise ValueError("缺少可核实的驻车锁止位姿")
    theta = math.radians(opt.angle)
    try:
        m = poses(ctx, opt.state, theta, output=opt.drive == "output", progress=opt.progress)
    except ValueError:
        # An unverified accessory must not hide another solved mechanism.
        # Use the same driver, pressure, and nominal plate float as poses().
        from .motion_path import drive, tracks_for

        pressure = {key: (opt.progress, opt.progress) for key in d["engaged"]}
        stage = drive(
            ctx,
            opt.state,
            interval=(theta, theta),
            output=opt.drive == "output",
            pressure=pressure,
            check=False,
        )
        tracks, problems, _ = tracks_for(ctx, stage, nominal=True)
        if not problems:
            raise
        scene.data["unsolved"] = problems
        m = {n: track.matrix(0.0, 0.0) for n, track in tracks.items() if n not in problems}
    if not m:
        raise ValueError("运动模块未返回实测位姿")
    scene.state = (
        f"{opt.state} 挡    /    "
        + ("输出" if opt.drive == "output" else "输入")
        + f" {opt.angle:g}°"
    )
    if opt.progress != 1:
        scene.state += f"    /    行程 {opt.progress:.1%}"
    if not d.get("ok"):
        scene.warnings.append("状态存在异常，仅显示诊断位姿。")
    scene.data["operating_point"] = dict(
        state=opt.state,
        angle_deg=opt.angle,
        drive=opt.drive,
        progress=opt.progress,
        engaged=d.get("engaged"),
        ratio=d.get("ratio"),
        ok=d.get("ok"),
        errors=d.get("errors", []),
    )
    return m


def _element(ctx, scene, opt):
    e = ctx.elements[opt.element]
    names = [e[k] for k in ("cylinder", "piston", "backplate", "ring")]
    names += e["plates"] + e["springs"] + e["seals"] + e["sides"]
    scene.title = ("离合器" if e["type"] == "clutch" else "制动器") + "  /  " + opt.element
    scene.subtitle = "片组及执行机构    /    " + e["circuit"]
    record = ctx.element_data.get(opt.element, {})
    scene.metric("片数", len(e["plates"]))
    if opt.state:
        engaged = opt.element in ctx.states[opt.state]["engaged"]
        scene.metric("指令", "接合" if engaged else "分离")
        for tag, label, unit in (
            ("interfaces", "摩擦面数", ""),
            ("stroke_mm", "活塞全行程", "mm"),
            ("capacity_Nm", "扭矩容量", "N·m"),
        ):
            if record.get(tag) is not None:
                scene.metric(label, fmt(record[tag], 4), unit)
        torque = ctx.states[opt.state].get("torque", {}).get(opt.element)
        if torque is not None and opt.progress == 1:
            scene.metric("钢片侧扭矩", fmt(torque, 3), "N·m")
    if not scene.plane and not scene.clip and opt.camera == "iso" and not opt.solid:
        axis = ctx.axes.get(ctx.body_of.get(e["cylinder"]))
        y = axis[1] if axis is not None else bounds(ctx.world[e["piston"]]).mean(0)[1]
        scene.plane = Plane.axial("Y", y)
        if scene.center is None and scene.span is None:
            # A longitudinal cut spans two symmetric annular bands and
            # leaves the thin stack too small. Frame the upper working band.
            boxes = np.array(
                [bounds(ctx.world[i]) for i in [e["piston"], e["backplate"], *e["plates"]]]
            )
            z0 = axis[2] if axis is not None else boxes[0, :, 2].mean()
            x0, x1 = boxes[:, 0, 0].min(), boxes[:, 1, 0].max()
            z1 = boxes[:, 1, 2].max()
            z_mid = z0 + 0.57 * (z1 - z0)
            scene.center = np.asarray([(x0 + x1) / 2, y, z_mid])
            scene.span = max(1.6 * (x1 - x0), 1.48 * (z1 - z0), 1.0)
            scene.notes.append("上侧工作区，完整剖面可用 --section。")
    return names


def _parking(ctx, scene, opt):
    if ctx.cases.get("parking", {}).get("external"):
        name = ctx.inputs.get("output")
        if name not in ctx.world:
            raise ValueError("无实测输出轴")
        scene.title = "台架驻车"
        scene.subtitle = f"输出轴    /    {name}"
        for label, key in (("锁止带", "lock_x_mm"), ("加载带", "load_x_mm")):
            left, right = ctx.cases["parking"][key]
            scene.metric(label, f"{left}–{right}", "mm")
        scene.metric("锁止实证", "已确认" if ctx.park.get("locked") else "未确认")
        return [name]
    e = ctx.parking
    names = [e["output_lock"]] + e["members"] + e["springs"]
    scene.title = "驻车锁"
    scene.subtitle = f"输出锁止件    /    {e['output_lock']}"
    scene.metric("机构成员", len(e["members"]), "件")
    if opt.state:
        if ctx.states[opt.state].get("rod_mm") is not None:
            scene.metric("驻车杆指令", fmt(ctx.states[opt.state]["rod_mm"]), "mm")
        if opt.state == "P":
            scene.metric("锁止实证", "已确认" if ctx.park.get("locked") else "未确认")
    return names


def _step(ctx, scene, opt, poses, colors):
    from .assembly import steps

    op = steps(ctx)[opt.step]
    if not op.path or not op.names:
        raise ValueError(
            f"{opt.step} 无法确定装入路径 · " + (op.path_error or "、".join(op.errors))
        )
    path = np.asarray(op.path)
    lengths = np.linalg.norm(np.diff(path, axis=0), axis=1)
    cumulative = np.r_[0.0, np.cumsum(lengths)]
    distance = opt.progress * cumulative[-1]
    seg = min(np.searchsorted(cumulative, distance, side="right") - 1, len(lengths) - 1)
    t = (distance - cumulative[seg]) / lengths[seg]
    offset = path[seg] + t * (path[seg + 1] - path[seg])
    movement = UNIT.copy()
    movement[:3, 3] = offset
    for n in op.names:
        poses[n] = movement
        colors[n] = ("正在装入", ORANGE)
    for n in op.installed:
        colors[n] = ("同层已装", STEEL)
    boxes = np.array([bounds(ctx.world[n]) for n in op.names])
    ref = (boxes[:, 0].min(0) + boxes[:, 1].max(0)) / 2
    scene.traces.append(Trace(path + ref, "insertion", op.label))
    scene.title = "装入步骤  /  " + op.label
    scene.state = f"已行进 {opt.progress:.1%}"
    scene.subtitle = "、".join(op.names)
    scene.metric("已装实例", len(op.installed))
    scene.metric("移动实例", len(op.names))
    scene.metric("当前直线段", f"{seg + 1} / {len(lengths)}")
    scene.metric("累计路程", fmt(distance, 3), "mm")
    scene.metric("全程", fmt(cumulative[-1], 3), "mm")
    scene.notes.extend(["偏移 X、Y、Z（mm）", ",  ".join(fmt(x, 4) for x in offset)])
    scene.details = "箭头为移动组包围盒中心的完整装入路径。子步仅显示本层已装件，连续扫掠和工具空间由 check.py 核验。"
    scene.warnings.extend(op.errors + op.weld_errors)
    scene.data["insertion"] = dict(
        step=op.label,
        moving=op.names,
        installed=op.installed,
        segment=int(seg + 1),
        progress=opt.progress,
        offset_mm=offset,
        path_mm=path,
        path_length_mm=cumulative[-1],
    )
    return list(op.installed) + list(op.names)


def _circuit(ctx, scene, opt, poses, selected, colors):
    from .oil import load_domain

    circuit = ctx.fluid[opt.circuit]
    engaged = set(ctx.states[opt.state]["engaged"]) if opt.state else set()
    segments = []
    hosts = {}
    opening_host = {}
    submitted = {}
    if not hasattr(ctx, "_view_domains"):
        ctx._view_domains = {}
    for i, seg in enumerate(circuit["segments"]):
        try:
            n = ctx.ref(seg["host"])
            name = seg["name"]
            if name in submitted:
                raise ValueError("重复段名")
            submitted[name] = n
            for o in seg.get("openings", []):
                opening_host[o["id"]] = n
            if n not in selected:
                continue
            compressed = seg.get("element") in engaged and opt.progress > 0
            if compressed and opt.progress < 1:
                raise ValueError("变容段只有两个端位 STEP，中间位置未绘制")
            if opt.state and n not in poses:
                raise ValueError("宿主位姿未解")
            key = (opt.circuit, name, n, compressed)
            if key not in ctx._view_domains:
                ctx._view_domains[key] = load_domain(ctx, seg, compressed=compressed)
            domain = ctx._view_domains[key]
            ident = "fluid/" + name
            while ident in ctx.parts:
                ident = "fluid/" + ident
            segment = Item(ident, name, PALETTE[i % len(PALETTE)], domain, poses.get(n, UNIT), n)
            scene.items.append(segment)
            hosts[n] = None
            colors[n] = ("油道宿主", STEEL)
            segments.append(dict(name=name, host=n, compressed=compressed))
        except Exception as exc:
            scene.warnings.append(f"第 {i + 1} 段未绘制 · {exc}")
    if not segments:
        raise ValueError("无可显示的流体域 · " + ("；".join(scene.warnings) or "请检查筛选"))
    found = False
    markers = []
    port_seen = set()
    routes = circuit.get("routes", [])
    for index, route in enumerate(routes, 1):
        try:
            if opt.target is not None and route["target"] != opt.target:
                continue
            found = True
            for leg_index, leg in enumerate(route["legs"]):
                n = opening_host[leg["from"]]
                if n not in selected:
                    continue
                xyz = np.array([finite(p, (3,)) for p in leg["path"]])
                if len(xyz) < 2:
                    raise ValueError("通路折点不足")
                if opt.state and n not in poses:
                    raise ValueError("通路宿主位姿未解")
                xyz = transform(poses.get(n, UNIT), xyz)
                scene.traces.append(Trace(xyz, "route", route["target"]))
                if leg_index == 0 and leg["from"] not in port_seen:
                    port_seen.add(leg["from"])
                    markers.append(dict(kind="port", id=leg["from"], label="油口", point_mm=xyz[0]))
                if leg_index == len(route["legs"]) - 1:
                    caption = route["target"] if opt.target or len(routes) <= 4 else f"{index:02d}"
                    markers.append(
                        dict(kind="target", id=route["target"], label=caption, point_mm=xyz[-1])
                    )
        except Exception as exc:
            scene.warnings.append("通路标注不完整 · " + str(exc))
    if opt.target is not None and not found:
        raise ValueError("无该终点的球心通路")
    scene.title = (
        ("压力油路" if circuit["kind"] == "pressure" else "润滑油路") + "  /  " + opt.circuit
    )
    scene.subtitle = "流体域 STEP    /    " + ("目标 " + opt.target if opt.target else "全部支路")
    scene.metric("流体域", len(segments), "段")
    scene.metric("宿主", len(hosts), "件")
    scene.metric("球心折线", len(scene.traces), "段")
    scene.metric("通路终点", sum(m["kind"] == "target" for m in markers), "处")
    if scene.traces:
        scene.notes.append("红线为提交的球心路径投影。")
    if not opt.target and len(routes) > 4:
        scene.notes.append("数字为通路顺序，终点名见图内数据。")
    if any(seg["compressed"] for seg in segments):
        scene.notes.append("接合油腔取压紧端 STEP。")
    scene.details = "路径随各段宿主变换，跨旋转接缝和活塞补长段未补绘。实际连通、封闭及最小截面由 check.py 核验。"
    scene.data["fluid"] = dict(
        circuit=opt.circuit,
        kind=circuit["kind"],
        target=opt.target,
        segments=segments,
        markers=markers,
    )
    return list(hosts) if opt.hosts else []


def prepare(ctx, opt):
    scene = Scene()
    if not hasattr(ctx, "_view_mesh"):
        ctx._view_mesh = {}
    scene.mesh_cache = ctx._view_mesh
    if not hasattr(ctx, "_view_sections") or len(ctx._view_sections) > 1536:
        ctx._view_sections = {}
    scene.shared_sections = ctx._view_sections
    if opt.section:
        scene.plane = Plane.axial(*opt.section)
    if opt.cut:
        scene.clip = Plane.axial(*opt.cut)
    if opt.center is not None:
        scene.center = finite(opt.center, (3,))
    scene.span = opt.span
    scene.data["input_failures"] = ctx.asm.failures
    if ctx.asm.failures:
        scene.warnings.append(f"有 {len(ctx.asm.failures)} 个零件记录读取失败。")
    if ctx.errors:
        scene.warnings.extend(f"{k} 未解 · {v}" for k, v in ctx.errors.items())
    selected = (select(ctx, opt.show) if opt.show else set(ctx.parts)) - select(ctx, opt.hide)
    poses = _state(ctx, opt, scene)
    overrides = {}
    focus = False
    joint = opt.joint or opt.profile
    if opt.step:
        names = _step(ctx, scene, opt, poses, overrides)
    elif opt.element:
        names = _element(ctx, scene, opt)
    elif opt.parking:
        names = _parking(ctx, scene, opt)
    elif opt.circuit:
        names = _circuit(ctx, scene, opt, poses, selected, overrides)
    elif joint or opt.pair:
        names = ctx.joints[joint]["parts"] if joint else [ctx.ref(p) for p in opt.pair]
        if len(set(names)) != 2 or not selected.issuperset(names):
            raise ValueError("局部配合必须同时显示两个不同的实例")
        focus = True
    else:
        names = list(ctx.parts)
        if opt.show or opt.hide:
            scene.title = "局部装配"
        if scene.plane:
            scene.title += "剖面"
        elif scene.clip:
            scene.title += "剖切"
    names = [n for n in dict.fromkeys(names) if n in selected]
    if not names and not scene.items:
        raise ValueError("没有可显示的实物实例")
    mode = opt.color or ("instance" if focus or len(names) <= 8 else "role")
    palette = {}
    if mode == "speed":
        speeds = ctx.states[opt.state]["speed_out" if opt.drive == "output" else "speed"]
        scene.data["normalized_speed"] = speeds
        scene.notes.append("颜色表示构件相对驱动轴的稳态转速倍率。")
        scene.notes.append("青色为正，红色为负，灰色为静止。")
        peak = max([abs(x) for x in speeds.values() if x is not None] + [1.0])
        for n in names:
            v = speeds.get(ctx.body_of.get(n))
            if v is None:
                overrides[n] = ("转速未解", (143, 123, 144))
            elif abs(v) < 1e-12:
                overrides[n] = ("静止", STEEL)
            else:
                shade = mix(
                    (188, 202, 211), TEAL if v > 0 else RED, 0.36 + 0.64 * math.sqrt(abs(v) / peak)
                )
                overrides[n] = (f"{v:+.5g} ×", shade)
    for n in names:
        if opt.state and n not in poses:
            if focus:
                raise ValueError(f"{n} 位姿未解")
            scene.warnings.append(f"{n} 位姿未解，未绘制。")
            continue
        tag = _values(ctx, n).get(mode) or n
        if mode == "role":
            tag = ROLE.get(tag, tag)
        if tag not in palette:
            palette[tag] = (
                ROLE_COLORS.get(ctx.parts[n].role, STEEL)
                if mode == "role"
                else PALETTE[len(palette) % len(PALETTE)]
            )
        label, color = overrides.get(n, (tag, palette[tag]))
        scene.items.append(Item(n, label, color, ctx.world[n], poses.get(n, UNIT)))
        if n in ctx.free_solids and not ctx.spring_data.get(n, {}).get("ok"):
            scene.warnings.append(f"{n} 未核实预压，显示自由形状。")
    if not scene.items:
        raise ValueError("没有已解的实例位姿")
    if focus:
        if opt.profile or joint and ctx.joints[joint]["type"] in ("mesh", "spline"):
            measure_profile(scene, ctx, joint)
        else:
            measure_pair(scene, ctx, joint)
    elif not opt.circuit and not opt.step and not opt.element and not opt.parking:
        shown = [i.name for i in scene.items]
        scene.metric("选中实例", len(shown), "件")
        scene.metric("其中标准件", sum(n in ctx.standard for n in shown), "件")
        scene.metric("选中质量", fmt(sum(ctx.mass[n] for n in shown), 3), "kg")
        if opt.state:
            record = ctx.states[opt.state]
            if record.get("ratio") is not None:
                scene.metric("稳态速比", fmt(record["ratio"], 6))
            scene.metric("接合指令", "、".join(record["engaged"]) or "无")
            rpm = record.get("rpm", {})
            if opt.drive == "input" and opt.progress == 1:
                for key, text in (("input", "最高输入"), ("output", "对应输出")):
                    n = ctx.body_of.get(ctx.inputs.get(key))
                    if n in rpm:
                        scene.metric(text, fmt(rpm[n], 2), "rpm")
        scene.subtitle = "    /    ".join(
            [
                "实体剖面" if scene.plane else "三维剖切" if scene.clip else "实体投影",
                "按"
                + dict(
                    instance="实例",
                    role="用途",
                    body="构件",
                    group="零件组",
                    material="材料",
                    speed="转速倍率",
                )[mode]
                + "着色",
            ]
        )
    return scene
