"""Local views measured on installed STEP geometry, never display triangles."""

from __future__ import annotations

import math
import cadquery as cq
import numpy as np

from common.geometry import nearest, bounds
from common.joints import coaxial, parallel
from common.model import direction
from .view_scene import AXES, Plane, Trace, transform, affine_solid
from .view_sheet import fmt


def _probe(q):
    return cq.Vertex.makeVertex(*map(float, q))


def _closest_faces(ctx, row, items):
    from .joints_geometry import local_candidates, unique

    out = []
    for item, key in zip(items, ("hint", "other_hint"), strict=True):
        f = unique(
            [
                entry
                for kind in ("plane", "cylinder")
                for entry in local_candidates(ctx, item.name, kind, row[key])
            ],
            "配合面",
        )
        out.append((f, affine_solid(f.face, item.delta)))
    return out


def _dimensions(scene, ctx, row):
    ((f, a), (g, b)) = _closest_faces(ctx, row, scene.items)
    gap, p, q = nearest(a, b)
    # Prefer a point close to the hint only if it realizes the same finite
    # face-to-face minimum. Arbitrary OCC ties often lie on the end edge.
    start = transform(scene.items[0].delta, row["hint"])
    u = nearest(a, _probe(start))[1]
    _, v, _ = nearest(b, _probe(u))
    if abs(np.linalg.norm(v - u) - gap) <= 1e-7:
        p, q = u, v
    scene.metric("指定面间距", fmt(gap, 6), "mm")
    scene.data["faces"] = dict(
        indices=[f.index, g.index], types=[f.kind, g.kind], gap_mm=gap, points_mm=[p, q]
    )
    if f.kind == g.kind == "cylinder" and f.bore != g.bore:
        fi, gi = scene.items
        # A diameter is rigid-motion invariant. Compute axial overlap and
        # axis separation in the requested pose, not the original one.
        from dataclasses import replace

        if all(
            np.allclose(t.delta[:3, :3].T @ t.delta[:3, :3], np.eye(3), rtol=0, atol=1e-9)
            for t in scene.items
        ):
            first, second = [
                replace(s, p=transform(i.delta, s.p), axis=i.delta[:3, :3] @ s.axis)
                for s, i in ((f, fi), (g, gi))
            ]
            hole, shaft = (f, g) if f.bore else (g, f)
            dia = 2 * (hole.radius - shaft.radius)
            scene.metric("孔径减轴径", fmt(dia, 6), "mm")
            scene.data["faces"].update(
                diametral_mm=dia,
                hole_diameter_mm=hole.radius * 2,
                shaft_diameter_mm=shaft.radius * 2,
            )
            if parallel(first.axis, second.axis):
                deviation, overlap = coaxial(first, second)
                if overlap > 0:
                    scene.metric("轴向重合", fmt(overlap, 4), "mm")
                    scene.metric("轴线偏差", fmt(deviation, 6), "mm")
                    scene.data["faces"].update(
                        axial_overlap_mm=overlap, axis_deviation_mm=deviation
                    )
    return gap, p, q


def _auto_plane(a, b, items):
    """Find a material section through a witness, avoiding tangent cuts."""
    diff = b - a
    mid = (a + b) / 2
    if np.linalg.norm(diff) < 1e-8:
        # An exact contact has no distance direction. Include both centres
        # where possible, otherwise try the three principal sections.
        delta = [np.asarray(item.solid.Center().toTuple()) - mid for item in items]
        normals = [np.cross(*delta), *AXES]
    else:
        e = direction(diff)
        normals = [axis - e * (axis @ e) for axis in AXES]
    planes = []
    for n in normals:
        if np.linalg.norm(n) < 1e-7:
            continue
        n = direction(n)
        k = int(np.argmax(abs(n)))
        if abs(n[k]) > 1 - 1e-14 and abs(diff[k]) < 1e-8:
            candidate = Plane.axial("XYZ"[k], mid[k])
        else:
            candidate = Plane.manual(n, mid)
        if any(abs(candidate.n @ p.n) > 1 - 1e-12 for p in planes):
            continue
        planes.append(candidate)
    # The first plane usually succeeds. Probe the exact material rather
    # than assuming a non-empty bounding box implies a non-tangent cut.
    cache = {}
    for plane in planes:
        try:
            sections = [item.section(plane, cache) for item in items]
            if all(g is not None and not g.is_empty and g.area > 1e-9 for g in sections):
                return plane, dict(zip((i.name for i in items), sections))
        except Exception:
            continue
    return planes[0], None


def measure_pair(scene, ctx, jid=None):
    a, b = scene.items
    d, p, q = nearest(a.solid, b.solid)
    scene.title = ("配合局部  /  " + jid) if jid else "零件间隙"
    scene.subtitle = f"{a.name}    /    {b.name}"
    scene.metric("整件最短距离", fmt(d, 6), "mm")
    scene.data["pair"] = dict(parts=[a.name, b.name], distance_mm=d, points_mm=[p, q])
    if d < 1e-9:
        try:
            common = a.solid.intersect(b.solid)
            volume = sum(s.Volume() for s in common.Solids())
            if not math.isfinite(volume) or volume < -1e-9:
                raise ValueError("公共体积异常")
            scene.data["pair"]["common_mm3"] = max(0.0, volume)
            scene.metric("公共体积", f"{max(0.0, volume):.7g}", "mm³")
            if volume > 1e-9:
                scene.warnings.append("存在材料重叠，授权过盈另由检查器核验。")
        except Exception as exc:
            scene.warnings.append("公共体积未解 · " + str(exc))
    gap = d
    if jid:
        row = ctx.joints[jid]
        if "other_hint" in row:
            try:
                gap, p, q = _dimensions(scene, ctx, row)
            except Exception as exc:
                scene.warnings.append("局部面未解 · " + str(exc))
        if "faces" not in scene.data:
            scene.notes.append("标注取整件最近点。")
    scene.witness = np.asarray([p, q])
    mid = scene.witness.mean(0)
    if scene.plane is None and scene.clip is None:
        scene.plane, scene.section_cache = _auto_plane(p, q, scene.items)
    if scene.plane is None or scene.plane.contains(scene.witness):
        scene.traces.append(Trace(scene.witness, "witness", fmt(gap, 6) + " mm"))
        if scene.center is None:
            scene.center = mid
        if scene.span is None:
            scene.span = max(1.0, min(gap * 39, 80.0), gap * 2.5) if gap > 1e-8 else 10.0
    else:
        scene.notes.append("最近点在本剖面外，未投影标线。")
    scene.notes.extend(
        ["A   " + ",  ".join(fmt(k, 4) for k in p), "B   " + ",  ".join(fmt(k, 4) for k in q)]
    )
    scene.details = (
        "A、B 为整机坐标下的实测点（mm）。距离只对应这一位姿，配合例外和全行程由 check.py 核验。"
    )


def measure_profile(scene, ctx, jid):
    row = ctx.joints[jid]
    if row["type"] not in ("mesh", "spline"):
        raise ValueError("--profile 仅支持 mesh 或 spline 关系")
    scene.title = ("齿轮啮合" if row["type"] == "mesh" else "花键齿廓") + "  /  " + jid
    scene.subtitle = "    /    ".join(row["parts"])
    gear = ctx.gear.get(jid)
    if gear is None:
        try:
            from .gears import measure_joint

            gear = measure_joint(ctx, jid)
        except Exception as exc:
            scene.warnings.append("齿带量取失败 · " + str(exc))
    gear = gear or {}
    keys = (
        "ok",
        "teeth",
        "centers",
        "internal",
        "radii_mm",
        "width_mm",
        "alpha_deg",
        "x_mm",
        "backlash_min_mm",
        "backlash_max_mm",
        "lower_pp_mm",
        "upper_pp_mm",
    )
    scene.data["profile"] = {key: gear[key] for key in keys if key in gear}
    if not gear.get("ok"):
        scene.warnings.append("啮合关系未证实，仅显示实物轮廓。")
    if scene.plane is not None and abs(scene.plane.n[0]) < 1 - 1e-9:
        raise ValueError("--profile 只能使用垂直于 X 的截面")
    if scene.clip is not None:
        raise ValueError("齿廓图使用实际剖面，不能再指定 --cut")
    if scene.plane is None:
        x = row["hint"][0]
        if gear.get("x_mm") is not None:
            lo, hi = gear["x_mm"]
            # Both parts may slide axially. In that case intersect the
            # translated width intervals before selecting a common plane.
            intervals = [
                np.asarray(ctx.rim_data.get(rid, {}).get("x_mm", [lo, hi])) + item.delta[0, 3]
                for item, rid in zip(scene.items, row["rims"])
            ]
            lo = max(v[0] for v in intervals)
            hi = min(v[1] for v in intervals)
            if hi > lo:
                x = (lo + hi) / 2
            else:
                scene.warnings.append("当前位姿没有共同工作齿宽。")
        else:
            boxes = [bounds(item.solid) for item in scene.items]
            lo = max(b[0, 0] for b in boxes)
            hi = min(b[1, 0] for b in boxes)
            if not lo < x < hi and hi > lo:
                x = (lo + hi) / 2
        scene.plane = Plane.axial("X", x)
    teeth = gear.get("teeth")
    if teeth is not None and len(teeth) == 2:
        scene.metric("实测齿数", f"{teeth[0]} / {teeth[1]}")
    radii = gear.get("radii_mm")
    centers = gear.get("centers")
    if centers is not None and radii is not None and len(centers) == len(radii) == 2:
        centers = np.array([transform(item.delta, c) for item, c in zip(scene.items, centers)])
        if np.isfinite(centers).all() and all(r and r > 0 for r in radii):
            scene.rings = list(zip(centers, radii))
            if scene.span is not None and scene.center is None:
                delta = centers[1] - centers[0]
                delta[0] = 0
                if np.linalg.norm(delta) > 1e-6:
                    sign = -1.0 if gear.get("internal", [False, False])[1] else 1.0
                    scene.center = centers[0] + sign * radii[0] * direction(delta)
                else:
                    scene.center = centers[0] + np.array([0.0, radii[0], 0.0])
            scene.metric("工作半径", " / ".join(fmt(r, 3) for r in radii), "mm")
            scene.notes.append("虚线为工作圆，实线为 STEP 截面。")
    for key, name in (
        ("width_mm", "装配齿宽"),
        ("backlash_min_mm", "最小侧隙"),
        ("backlash_max_mm", "最大侧隙"),
        ("lower_pp_mm", "下边界峰峰值"),
        ("upper_pp_mm", "上边界峰峰值"),
    ):
        if gear.get(key) is not None:
            scene.metric(name, fmt(gear[key], 6), "mm")
    scene.details = "齿廓按所选位姿截取，齿带量与两侧受力边界数据取自装配位的几何核验。"
