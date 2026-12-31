"""Signed endpoint torque and power-flow drawing from the physical solution."""

from __future__ import annotations

from collections import defaultdict
import math

from .view_sheet import Canvas, TEAL, INK, RULE, RED, SLATE, BG, GRID, fmt


def relations(ctx, state, duty=False):
    record = ctx.states.get(state, {})
    if not record.get("solved") or not record.get("balance_ok"):
        raise ValueError(
            f"{state} 挡传扭未解 · " + ("；".join(record.get("errors", [])) or "缺少无损平衡")
        )
    if state == "P" and not ctx.park.get("locked"):
        raise ValueError("P 挡无驻车锁止实证")
    prefix = "duty_" if duty else ""
    rpm = record[prefix + "rpm"]
    flow = record[prefix + "flow_W"]
    external = record[prefix + "external_Nm"]
    mesh = record[prefix + "mesh"]
    torque = record[prefix + "torque"]
    rows = []
    balance = defaultdict(float)

    def endpoint(member, load):
        balance[member] += load
        return dict(body=member, rpm=rpm[member], torque_Nm=load)

    ip = ctx.body_of[ctx.inputs["input"]]
    op = ctx.body_of[ctx.inputs["output"]]
    sources = dict(
        input=endpoint(ip, external["input"]),
        rotor=endpoint(ip, external["rotor"]),
        output=endpoint(op, external["output"]),
        stator=endpoint(ctx.base, external["stator"]),
    )
    for jid, force in sorted(mesh.items()):
        joint = ctx.joints[jid]
        gear = ctx.gear[jid]
        if not gear.get("ok"):
            raise ValueError(f"传扭缺少已核实的齿轮关系 {jid}")
        a, b = (ctx.body_of[k] for k in joint["parts"])
        carrier = ctx.body_of[joint["carrier"]]
        r1, r2 = gear["radii_mm"]
        inner = any(gear["internal"])
        ta = force * r1 / 1000
        tb = (-1 if inner else 1) * force * r2 / 1000
        rows.append(
            dict(
                name=jid,
                kind="内啮合" if inner else "外啮合",
                force_N=force,
                endpoints=[endpoint(a, ta), endpoint(b, tb), endpoint(carrier, -ta - tb)],
                power_W=flow["mesh"][jid],
            )
        )
    for name, t in sorted(
        torque.items(), key=lambda pair: (pair[0] not in record["engaged"], pair[0])
    ):
        sides = ctx.element_data[name]["sides"]
        engaged = name in record["engaged"]
        kind = "离合器" if ctx.elements[name]["type"] == "clutch" else "制动器"
        rows.append(
            dict(
                name=name,
                kind=kind,
                engaged=engaged,
                endpoints=[endpoint(sides[0], t), endpoint(sides[1], -t)],
                power_W=flow["elements"][name],
            )
        )
    errors = [f"{k} · {v}" for k, v in getattr(ctx, "errors", {}).items()]
    if not record.get("ok"):
        errors.append("方向或状态约束异常，仅显示无损平衡诊断结果。")
    # Frame torque is balanced by the external mount. It is not an
    # equilibrium residual on a free member.
    residual = max((abs(v) for k, v in balance.items() if k != ctx.base), default=0.0)
    if residual > 1e-5:
        errors.append("构件合力矩残差大于 0.00001 N·m，请复核实测关系。")
    return dict(
        title="稳态传扭关系",
        state=state,
        ratio=record["ratio"],
        duty=duty,
        engaged=record["engaged"],
        sources=sources,
        entry_W=flow["input"],
        exit_W=flow["output"],
        rows=rows,
        residual_Nm=residual,
        frame_Nm=balance[ctx.base],
        warnings=errors,
    )


def signed(value):
    if abs(value) < 0.005:
        return "0"
    return f"{value:+,.2f}" if abs(value) < 1e7 else f"{value:+.3e}"


def torque_sheet(ctx, state, duty=False, width=None):
    data = relations(ctx, state, duty)
    source = data["sources"]
    rows = data["rows"]
    maximum = max((abs(p["torque_Nm"]) for row in rows for p in row["endpoints"]), default=0.0)
    W = 1800
    row_h = 72
    top = 321
    H = top + row_h * len(rows) + 153
    # Very large designs can have many parallel planets. Avoid allocating
    # multiple supersampled pages at once while retaining all the relations.
    sheet = Canvas(W, H, scale=2 if H < 2700 else 1)
    sheet.rect((42, 41, 48, 111), TEAL)
    sheet.text((68, 59), data["title"] + f"    /    {state} 挡", 34, INK, True)
    label = "运行谱" if duty else "极限载荷"
    sheet.text(
        (68, 100),
        label + "    /    接合指令  " + ("、".join(data["engaged"]) or "无"),
        19,
        SLATE,
        limit=1120,
    )
    sheet.text((W - 44, 60), "速比   " + fmt(data["ratio"], 6), 27, TEAL, True, "rm")
    sheet.text(
        (W - 44, 100),
        "输入功率   " + fmt(data["entry_W"] / 1000, 3) + " kW",
        20,
        SLATE,
        anchor="rm",
    )
    sheet.rect((42, 141, W - 42, 232), BG)
    for i, (key, title) in enumerate(
        (
            ("input", "发动机"),
            ("rotor", "电机转子"),
            ("stator", "定子反力矩"),
            ("output", "输出端负载"),
        )
    ):
        x = 65 + 429 * i
        e = source[key]
        if i:
            sheet.line(((x - 23, 153), (x - 23, 219)))
        sheet.text((x, 164), title + "    /    " + e["body"], 17, SLATE, limit=390)
        sheet.text((x, 200), signed(e["torque_Nm"]) + " N·m", 22, INK, True, limit=208)
        sheet.text(
            (x + 386, 200), fmt(e["rpm"], 1) + " rpm", 18, SLATE, anchor="rm", limit=160, mono=True
        )
    cols = (346, 687, 1028)
    for x, text in zip(
        (52, *cols, 1377, 1584),
        ("实测关系", "A 轮 / 钢片侧", "B 轮 / 摩擦片侧", "支承构件", "切向力  N", "功率  kW"),
    ):
        sheet.text((x, 274), text, 20, INK, True)
    sheet.text((52, 302), "名称及类型", 15, SLATE)
    for x in cols:
        sheet.text((x, 302), "构件 · rpm", 15, SLATE)
        sheet.text((x + 308, 302), "扭矩  N·m", 15, SLATE, anchor="rm")
    sheet.text((1377, 302), "名义值", 15, SLATE)
    sheet.text((1584, 302), "A 轮或钢片侧", 15, SLATE)
    sheet.line(((42, top), (W - 42, top)), INK, 1.4)
    last_kind = None
    for i, row in enumerate(rows):
        y = top + i * row_h
        if i % 2:
            sheet.rect((42, y, W - 42, y + row_h), BG)
        is_pack = "engaged" in row
        quiet = not any(abs(p["torque_Nm"]) > 1e-8 for p in row["endpoints"])
        if is_pack and last_kind is False:
            sheet.line(((42, y), (W - 42, y)), INK, 1.3)
        last_kind = is_pack
        sheet.text((52, y + 23), row["name"], 19, SLATE if quiet else INK, True, limit=262)
        caption = row["kind"] + (" · 接合" if row.get("engaged") else " · 分离" if is_pack else "")
        sheet.text((52, y + 49), caption, 16, TEAL if row.get("engaged") else SLATE)
        for k, e in enumerate(row["endpoints"]):
            x = cols[k]
            t = e["torque_Nm"]
            active = abs(t) > 1e-8
            color = (TEAL if t > 0 else RED) if active else SLATE
            sheet.text((x, y + 21), e["body"], 18, INK, True, limit=149)
            sheet.text((x, y + 47), fmt(e["rpm"], 1), 16, SLATE, mono=True, limit=149)
            sheet.text((x + 308, y + 21), signed(t), 19, color, True, "rm", 155, True)
            middle = x + 228
            sheet.line(((middle - 80, y + 47), (middle + 80, y + 47)), RULE, 2)
            if active:
                length = math.copysign(max(2, 80 * abs(t) / maximum), t)
                sheet.line(((middle, y + 47), (middle + length, y + 47)), color, 5)
            sheet.line(((middle, y + 41), (middle, y + 53)), SLATE)
        if is_pack:
            sheet.text((cols[-1] + 120, y + 35), "—", 18, SLATE)
            sheet.text((1516, y + 35), "—", 18, SLATE, anchor="rm")
        else:
            sheet.text(
                (1546, y + 35),
                signed(row["force_N"]),
                19,
                SLATE if quiet else INK,
                anchor="rm",
                mono=True,
                limit=176,
            )
        sheet.text(
            (1748, y + 35),
            signed(row["power_W"] / 1000),
            19,
            SLATE if quiet else INK,
            anchor="rm",
            mono=True,
            limit=164,
        )
        sheet.line(((42, y + row_h), (W - 42, y + row_h)), GRID)
    foot = top + row_h * len(rows)
    sheet.line(((42, foot), (W - 42, foot)), RULE, 1.5)
    sheet.text((50, foot + 34), "正扭矩  +X", 17, TEAL, True)
    sheet.text((188, foot + 34), "负扭矩  −X", 17, RED, True)
    sheet.text(
        (338, foot + 34),
        "力矩为该关系施加于各构件的值，横条共用比例尺。支承构件取两轮力矩之和的相反数。",
        17,
        SLATE,
    )
    sheet.text((W - 45, foot + 34), f"满刻度  {fmt(maximum, 2)} N·m", 17, SLATE, anchor="rm")
    sheet.text(
        (50, foot + 71),
        "功率正号表示 A 轮在支承构件系受功，或钢片侧在整机系受功。啮合切向力未乘分载系数。",
        17,
        SLATE,
    )
    note = "构件力矩平衡最大残差  " + f"{data['residual_Nm']:.3g} N·m"
    if state in ("N", "P"):
        note = "N、P 按输入转动、输出静止的无外部驱动扭矩状态绘制，驻车载荷另计。"
    sheet.text(
        (50, foot + 110),
        data["warnings"][0] if data["warnings"] else note,
        17,
        RED if data["warnings"] else SLATE,
        limit=W - 94,
    )
    return sheet.finish(width), data
