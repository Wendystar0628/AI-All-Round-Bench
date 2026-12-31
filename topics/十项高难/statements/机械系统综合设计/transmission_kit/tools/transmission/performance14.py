"""Read the measured two-load drive map and common-output handovers.

No solid, transmission or force solve is repeated here. The same read-only
export is usable after the per-angle stress histories have been released.
"""
from math import fsum, pi

from .body_frames import ROTATING, body_frame
from .loads_model import finite, positive, yz


def _rotors(ctx):
    """Spin, orbit and cross terms about measured parallel axes, in kg m²."""
    for part in sorted(ctx.parts):
        if ctx.standard.get(part) == "MG-450-R":
            continue
        host = ctx.body_of[part]
        spec = ctx.bodies[host]
        if spec["motion"] in ("slide", "spin_slide"):
            host = spec["parent"]
            spec = ctx.bodies[host]
        if host == ctx.base or spec["motion"] == "park_slide":
            continue
        if spec["motion"] not in ROTATING:
            raise ValueError(f"{part} 的回转宿主未确定")
        axis = yz(body_frame(ctx, host).shaft_origin)
        parent = spec["parent"] if spec["motion"] == "carried" else None
        orbit = axis - yz(body_frame(ctx, parent).shaft_origin) if parent else 0j
        offset = yz(ctx.com[part]) - axis
        # Context already rotates the centroidal tensor to assembly axes
        # and substitutes the catalog value in each standard part's frame.
        ix = positive(ctx.inertia[part][0, 0])
        m = positive(ctx.mass[part]) * 1e-6  # both transverse vectors in mm
        yield (host, parent, ix + m * abs(offset)**2, m * abs(orbit)**2,
               2 * m * (offset.conjugate() * orbit).real)


def _sync(rotors, shaft, edge):
    hi, lo = edge["hi"]["rpm"], edge["lo"]["rpm"]
    delta = positive(hi[shaft] - lo[shaft])
    c = {b: finite((n - lo[b]) / delta) for b, n in hi.items()}
    terms = []
    for body, parent, spin, orbit, cross in rotors:
        terms.append(spin * c[body]**2)
        if parent:
            terms.append(orbit * c[parent]**2)
            # The mixed term averages to zero over one relative revolution.
            # Co-rotating bodies keep their assembled phase at both endpoints.
            if hi[body] == hi[parent] and lo[body] == lo[parent]:
                terms.append(cross * c[body] * c[parent])
    return positive(fsum(terms))


def _pack(ctx, name):
    e = ctx.element_data[name]
    chamber = ctx.chambers[name]["apply"]
    if not e["mechanical_ok"] or not chamber["valid"]:
        raise ValueError(f"{name} 的片组或受压腔未通过核验")
    count = positive(e["interfaces"])
    ri, ro = positive(e["ri_mm"]), positive(e["ro_mm"])
    if not count.is_integer() or ro <= ri:
        raise ValueError(f"{name} 的工作界面无效")
    return dict(active_mm2=positive(count * pi * (ro**2 - ri**2)),
                piston_mm2=positive(chamber["area_mm2"]), stroke_mm=positive(e["stroke_mm"]))


def measure(ctx):
    """Export JSON-compatible readings. Missing evidence is never a zero."""
    ratios, loss_W, handovers = {}, {}, {}
    try:
        for g in (*map(str, range(1, 13)), "R1", "R2"):
            state, ledger = ctx.states[g], ctx.losses[g]
            if not (state["solved"] and state["ratio_ok"] and state["balance_ok"]):
                raise ValueError(f"{g} 挡传动未证实")
            ratios[g] = finite(state["ratio"])
            half, full = finite(ledger["half_loss_W"]), finite(ledger["loss_W"])
            power = positive(ledger["input_W"])
            if ledger["missing"] or not (0 <= half < power / 2 and 0 <= full < power):
                raise ValueError(f"{g} 挡损失不完整或达到输入功率")
            loss_W[g] = [half, full]
        packs = {name: _pack(ctx, name) for name in ctx.elements}
        shaft = ctx.body_of[ctx.inputs["input"]]
        rotors = tuple(_rotors(ctx))
        for i in range(1, 12):
            a, b = str(i), str(i + 1)
            edge = ctx.edges[a]
            off, on = edge["off"], edge["on"]
            if (not edge["ok"] or (edge["high"], edge["low"]) != (a, b)
                    or off == on or off not in packs or on not in packs):
                raise ValueError(f"{a} 与 {b} 挡交接未证实")
            handovers[f"{a}-{b}"] = dict(high_only=off, low_only=on,
                                          inertia_kg_m2=_sync(rotors, shaft, edge))
    except (KeyError, TypeError, IndexError, ArithmeticError) as exc:
        raise ValueError(f"整机物理量未完整测得 ({exc})") from exc
    return dict(ratios=ratios, loss_W=loss_W, packs=packs, handovers=handovers)
