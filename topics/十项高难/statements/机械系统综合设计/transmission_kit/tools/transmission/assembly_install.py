"""Local installation rules requiring verified joint or catalogue geometry."""

from __future__ import annotations

import math

import cadquery as cq
import numpy as np

from common.model import direction, finite, located
from common.resolution import FIT


ANGLE = 0.01
EPS = 1e-9


def _error(v, u):
    return math.degrees(math.atan2(math.hypot(*np.cross(v, u)), abs(v @ u)))


def catalogue(ctx, name):
    return ctx.library[ctx.standard[name]] if name in ctx.standard else {}


def _extra_axes(ctx, step, jid):
    if not isinstance(jid, str) or jid not in ctx.valid_joints:
        return []
    joint, mate = ctx.joints[jid], ctx.mates.get(jid, {})
    if not mate.get("ok"):
        return []
    kind = joint["type"]
    if kind == "fixed":
        # A fixed joint can have several hole axes. Only the fastener actually
        # in this step can select one. Every segment must share a single choice.
        axes = [direction(data["axis"]) for n, data in mate["hardware"].items()
                if n in step.names]
        if not axes and mate.get("pilot") and set(joint["parts"]).intersection(step.names):
            axes.append(direction(mate["pilot"]["axis"]))
        return axes
    involved = set(joint["parts"]) | set(joint.get("opposite", {}).get("parts", []))
    if involved.isdisjoint(step.names):
        return []
    if kind in {"revolute", "prismatic", "thread"} or (
        kind == "weld" and mate.get("surface") == "cylinder"
    ) or (
        kind == "bearing" and joint.get("side") in {"inner", "outer"}
    ) or (
        kind == "seat" and mate.get("kind") in {"groove", "contact", "locator"}
        and not (catalogue(ctx, joint["parts"][0]).get("role") == "o_ring"
                 and mate.get("kind") == "contact")
    ):
        return [direction(mate["axis"])]
    return []


def path_axes(ctx, step):
    if not step.path:
        return dict(ok=False, missing=True, reason=step.path_error or "缺少路径")
    if len(step.path) == 1:
        return dict(ok=True, datum=True, offsets=[step.path[0].tolist()], lengths_mm=[])
    vectors = [(b - a) / math.dist(a, b) for a, b in zip(step.path, step.path[1:])]
    if not all(np.isfinite(v).all() and np.any(v) for v in vectors):
        return dict(ok=False, reason="非有限装入方向")
    jid = step.raw.get("axis_joint")
    extra = _extra_axes(ctx, step, jid)
    if "axis_joint" in step.raw and not extra:
        return dict(ok=False, reason="axis_joint 不是本步涉及的已核验圆柱配合、导向或紧固孔",
                    axis_joint=jid, **({"dependency": "joint/" + jid}
                    if isinstance(jid, str) and jid in ctx.joints else {"missing": True}))
    records = []
    for axis in extra or [None]:
        choices = list(np.eye(3))
        if axis is not None:
            choices.append(axis)
        selected = [min((_error(v, u), i) for i, u in enumerate(choices)) for v in vectors]
        records.append((max(q[0] for q in selected), selected, axis))
    worst, angles, axis = min(records, key=lambda r: r[0])
    out = dict(ok=worst <= ANGLE + EPS, value=worst, max_value=ANGLE, unit="deg",
               offsets=[p.tolist() for p in step.path], lengths_mm=[math.dist(a, b)
               for a, b in zip(step.path, step.path[1:])],
               axes=["XYZ"[i] if i < 3 else jid for _, i in angles],
               errors_deg=[e for e, _ in angles])
    if axis is not None:
        out.update(joint=jid, axis=axis.tolist())
    if not out["ok"]:
        out["reason"] = "装入方向偏离整机坐标轴或同一条实测附加轴线"
    return out


def _clip(vertices, a, b, c):
    """Clip the (segment fraction, rod coordinate) domain to a*t+b*s+c>=0."""
    result = []
    for p, q in zip(vertices[-1:] + vertices[:-1], vertices):
        u = a*p[0] + b*p[1] + c
        v = a*q[0] + b*q[1] + c
        if (u < 0) != (v < 0):
            result.append(p + (u / (u - v)) * (q - p))
        if v >= 0:
            result.append(q)
    return result


def _bore_approach(o, u, length, f, start, end):
    """Extreme transverse offsets of the rod axis over the axial overlap.

    The fitting cylinder and rod may both be oblique in world coordinates.
    Clipping retains only rod locations actually inside the finite bore's
    axial extent. The norm of the transverse offset is convex, so its maximum
    is attained at one of the clipped polygon's vertices.
    """
    delta = end - start
    d = f.axis
    base = o + start - f.p
    a, b, c = delta @ d, u @ d, base @ d
    if max(c, c + a) + max(0., b * length) <= f.low or (
            min(c, c + a) + min(0., b * length) >= f.high):
        return None
    vertices = list(np.array([[0., 0.], [0., length], [1., length], [1., 0.]]))
    vertices = _clip(vertices, a, b, c - f.low)
    vertices = _clip(vertices, -a, -b, f.high - c)
    if not vertices:
        return None
    positions = np.array([base + t * delta + s * u for t, s in vertices])
    radial = positions - np.outer(positions @ d, d)
    far = float(np.linalg.norm(radial, axis=1).max())
    # The image is a (possibly collapsed) convex polygon in a 2D plane.
    # Find its distance to the bore centre, allowing a centre crossing.
    near, sides = math.inf, []
    for p, q in zip(radial, np.roll(radial, -1, axis=0)):
        v = q - p
        n = v @ v
        r = p + (float(np.clip((-p @ v) / n, 0., 1.)) * v if n > 0 else 0.)
        near = min(near, math.hypot(*r))
        sides.append(np.cross(p, q) @ d)
    if min(sides) >= 0 and max(sides) > 0 or max(sides) <= 0 and min(sides) < 0:
        near = 0.
    return near, far


def bores(ctx, *, threads_only=False):
    """Index actual, verified shank/host cylinder faces, not hole hints."""
    holes = {}
    for jid, joint in ctx.joints.items():
        if jid not in ctx.valid_joints:
            continue
        data = ctx.mates.get(jid, {})
        if not data.get("ok"):
            continue
        if joint["type"] == "fixed":
            for unit, mount in data["hardware"].items():
                targets = list(zip(joint["parts"], mount["ib"]))
                if threads_only:
                    if catalogue(ctx, unit).get("role") != "screw":
                        continue
                    # The verified span touching the head is the through
                    # hole. A screw can be mounted with either joint order.
                    ranges = mount.get("ranges", ())
                    if len(ranges) != 2 or len(targets) != 2:
                        continue
                    targets = [targets[int(ranges[1][0] > ranges[0][0])]]
                for host, ids in targets:
                    holes.setdefault(unit, {}).setdefault(host, set()).update(ids)
        elif joint["type"] == "thread":
            unit, host = joint["parts"]
            holes.setdefault(unit, {}).setdefault(host, set()).update(data["ib"])
    return holes


def hardware(ctx, step, holes):
    unit, = step.names
    spec = catalogue(ctx, unit)
    if not step.path:
        return dict(ok=False, missing=True, reason="没有可验证的紧固件路径")
    if unit not in holes:
        return dict(ok=False, dependency="joint/" + unit, reason="紧固件无已核验的配合孔")
    o = ctx.parts[unit].initial[:3, 3]
    u = direction(ctx.parts[unit].initial[:3, 0])
    data, failures = [], []
    for host, faces in holes[unit].items():
        if host not in step.installed:
            continue
        candidates = [f for f in ctx.reg.features(host)
                      if f.index in faces and f.kind == "cylinder" and f.bore]
        if not candidates or len(candidates) != len(faces):
            return dict(ok=False, dependency="joint/" + host, reason="缺失实测紧固件圆柱孔")
        for f in candidates:
            entered = False
            for k, (start, end) in enumerate(zip(step.path, step.path[1:]), 1):
                overlap = _bore_approach(o, u, spec["length_mm"], f, start, end)
                if overlap is not None and overlap[0] < f.radius + spec["shank_mm"] / 2:
                    entered = True
                if not entered:
                    continue
                travel = end - start
                transverse = math.hypot(*np.cross(travel, f.axis))
                # A tiny transverse correction has no resolvable direction.
                # Retain the rod angle, offset and actual swept solids.
                angle = _error(u, f.axis)
                if transverse > FIT + EPS:
                    angle = max(angle, _error(travel, f.axis))
                off = overlap[1] if overlap is not None else max(
                    math.hypot(*np.cross(p + o - f.p, f.axis)) for p in (start, end))
                datum = dict(host=host, face=f.index, segment=k, angle_deg=angle, offset_mm=off,
                             transverse_mm=transverse)
                data.append(datum)
                if angle > ANGLE + EPS or off > .002 + EPS:
                    failures.append(datum)
            if not entered:
                return dict(ok=False, reason="杆部未进入目标配合孔", host=host, face=f.index)
    result = dict(ok=not failures, bores=data, max_angle_deg=ANGLE, max_offset_mm=.002,
                  pending_hosts=sorted(set(holes[unit]) - set(step.installed)))
    if failures:
        result.update(reason="进入实测配合孔后未保持同轴", violations=failures)
    return result


def mount(ctx, step):
    """Resolve a single groove host. A working seal contact is not a groove."""
    mounts = step.raw.get("mounts", [])
    if not isinstance(mounts, list) or not all(isinstance(m, str) for m in mounts):
        return dict(ok=False, reason="mounts 须为实例引用数组")
    if not mounts:
        return dict(ok=True, hosts=[])
    if step.group or len(step.names) != 1:
        return dict(ok=False, reason="预装组不能继承弹性安装豁免")
    n, = step.names
    if catalogue(ctx, n).get("elastic") is not True:
        return dict(ok=False, reason="本件不具备库内弹性安装许可")
    try:
        hosts = [ctx.ref(name) for name in mounts]
    except (TypeError, ValueError, KeyError) as exc:
        return dict(ok=False, missing=True, reason=str(exc))
    if len(hosts) != 1 or hosts[0] not in step.installed:
        return dict(ok=False, reason="须指定本层已装的唯一槽宿主", hosts=hosts)
    eligible = [(jid, j["parts"][1]) for jid, j in ctx.joints.items()
                if j["type"] == "seat" and j["parts"][0] == n and jid in ctx.valid_joints
                and ctx.mates.get(jid, {}).get("ok") and ctx.mates[jid].get("kind") == "groove"]
    if len(eligible) != 1 or eligible[0][1] != hosts[0]:
        return dict(ok=False, reason="mounts 与已核验的唯一槽宿主不符", hosts=hosts,
                    **({} if eligible else {"dependency": "seat/" + n}))
    return dict(ok=True, hosts=hosts, joint=eligible[0][0])


def _seal_gate(ctx, sweeper, step, n, host, start, end, groove):
    """Actual RS/PS clearance channel over the entire coaxial closing run.

    A nominal seal fills all material between the seat and contact radius.
    Cutting that annulus would erase it and allow crossing a solid partition.
    Check the displaced, full-thickness annulus as a second moving solid. A
    separate boss farther inside an I seal or outside an E seal is harmless
    only if it really clears this channel. Never erase an adjacent component.
    """
    spec = catalogue(ctx, n)
    external = spec["side"] == "E"
    radius = spec["contact_diameter_mm"] / 2
    h = abs(float(groove.radius) - radius)
    ri, ro = (radius, radius + h) if external else (radius - h, radius)
    if ri <= 0 or ro <= ri:
        return dict(ok=False, missing=True, method="seal_gate", reason="密封让位通带半径无效")
    key = ("channel", n)
    if key not in sweeper.shapes:
        ring = (cq.Workplane("YZ").circle(ro).circle(ri)
                .extrude(spec["groove_width_mm"]).val())
        sweeper.shapes[key] = located(ring, ctx.parts[n].initial)

    ring_axis = direction(ctx.parts[n].initial[:3, 0])
    axis = groove.axis if groove.axis @ ring_axis > 0 else -groove.axis
    lo, hi = sorted((float(start @ axis), float(end @ axis)))
    tilt = ro * math.hypot(*np.cross(axis, ring_axis))
    lo -= tilt
    hi += spec["groove_width_mm"] * float(ring_axis @ axis) + tilt
    details = dict(radius_mm=radius, side=spec["side"], span_mm=[float(lo), float(hi)],
                   channel_mm=[ri, ro], width_mm=spec["groove_width_mm"],
                   groove_radius_mm=float(groove.radius), height_mm=h)
    methods = {}
    for target in (host, *(p for p in step.installed if p not in (host, n))):
        result = sweeper.check(key, target, start, end)
        method = result["method"]
        methods[method] = methods.get(method, 0) + 1
        if not result["ok"]:
            details["methods"] = methods
            return dict(result, ok=False, reason="密封让位通带受阻" if not result.get("unresolved")
                        else "密封让位通带未解", pair=[n, target], seal_gate=details)
    details["methods"] = methods
    return dict(ok=True, method="seal_gate", seal_gate=details)


def elastic(ctx, sweeper, step, jid, k):
    """Narrow relief for a verified groove land, only during coaxial entry.

    Use the real (possibly split) ring less the permitted radial band. Other
    objects, a transverse approach, and the final seated pose retain the
    entire installed solid. No tool or component group receives this relief.
    """
    n, = step.names
    host = ctx.joints[jid]["parts"][1]
    spec, data = catalogue(ctx, n), ctx.mates[jid]
    start, end = step.path[k - 1:k + 1]
    if k == len(step.path) - 1:
        final = sweeper.check(n, host, end, end)
        if not final["ok"]:
            return dict(final, t=1., final=True)
    if spec.get("role") not in ("snap_ring", "rotary_seal", "piston_seal"):
        # A face groove (OR) has no cylindrical land to traverse.
        return sweeper.check(n, host, start, end)
    d = direction(ctx.parts[n].initial[:3, 0])
    o = ctx.parts[n].initial[:3, 3]
    width = spec["groove_width_mm"]
    grooves = [f for f in ctx.reg.features(host)
               if f.kind == "cylinder" and f.index in data["ib"]]
    if not grooves:
        return dict(ok=False, dependency="seat/" + jid, reason="未能定位槽宿主的实测圆柱面")
    # Restrict the exemption to the closing, coaxial run. Even a declared
    # mount cannot pass through an unrelated web on a transverse dog-leg.
    for a, b in zip(step.path[k - 1:], step.path[k:]):
        if (a @ d) * (b @ d) < 0 or abs(a @ d) <= abs(b @ d):
            return sweeper.check(n, host, start, end)
        for g in grooves:
            offsets = (math.hypot(*np.cross(o + p + x*d - g.p, g.axis))
                       for p in (a, b) for x in (0., width))
            if _error(b - a, g.axis) > ANGLE + EPS or max(offsets) > .002 + EPS:
                return sweeper.check(n, host, start, end)
    if spec["role"] in ("rotary_seal", "piston_seal"):
        # Split cylindrical faces of an equivalent groove must not shrink
        # the height used for the installation envelope.
        contact = spec["contact_diameter_mm"] / 2
        groove = max(grooves, key=lambda f: abs(f.radius - contact))
        result = _seal_gate(ctx, sweeper, step, n, host, start, end, groove)
        return dict(result, elastic_joint=jid,
                    relief_mm=sorted((float(groove.radius), contact)),
                    seated=k == len(step.path) - 1)
    side = int(start @ d > 0)
    land = float(finite(data["land_diameters"], (2,))[side]) / 2
    seat = max((float(f.radius) for f in grooves), key=lambda r: abs(r - land))
    ri, ro = sorted((seat, land))
    if ri <= 0 or ro <= ri:
        return dict(ok=False, dependency="seat/" + jid, reason="无法确定弹性安装槽口带")
    key = ("elastic", n, host, side)
    if key not in sweeper.shapes:
        length = spec["groove_width_mm"]
        sleeve = (cq.Workplane("YZ", origin=(-1, 0, 0)).circle(ro).circle(ri)
                  .extrude(length + 2).val())
        rem = ctx.parts[n].solid.cut(sleeve)
        if not rem.isValid():
            raise ValueError("弹性安装让位带布尔运算产生无效实体")
        if not rem.Solids() or rem.Volume() <= 0:
            return dict(ok=False, missing=True, reason="去除允许径向带后缺失可核验的剩余实体")
        sweeper.shapes[key] = located(rem, ctx.parts[n].initial)
    result = sweeper.check(key, host, start, end)
    return dict(result, relief_mm=[ri, ro], elastic_joint=jid, seated=k == len(step.path) - 1)
