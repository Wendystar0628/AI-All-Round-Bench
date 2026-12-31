"""Annotated engineering sheets in PNG. No desktop window or OpenGL context."""

from __future__ import annotations

from collections import Counter
from functools import lru_cache
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import box
from shapely.ops import nearest_points

from .view_scene import Plane, Trace

INK = (25, 45, 61)
SLATE = (77, 98, 114)
MUTED = (82, 105, 123)
RULE = (204, 216, 225)
BG = (247, 250, 252)
GRID = (229, 236, 242)
WHITE = (255, 255, 255)
TEAL = (0, 111, 125)
RED = (179, 63, 46)
GOLD = (198, 106, 30)
W, H = 1800, 1080
LEFT, TOP, PW, PH = 78, 157, 1246, 800
RIGHT = 1375
SS = 2


def mix(a, b, t):
    return tuple(round((1 - t) * x + t * y) for x, y in zip(a, b))


def fmt(x, digits=5):
    if x is None:
        return "—"
    if abs(x) < 0.5 * 10 ** (-digits):
        return "0"
    return f"{x:.{digits}f}".rstrip("0").rstrip(".")


@lru_cache(maxsize=128)
def font(size, bold=False, mono=False):
    for family in (
        ("consolab.ttf" if bold else "consola.ttf", "DejaVuSansMono.ttf")
        if mono
        else ("msyhbd.ttc" if bold else "msyh.ttc", "simhei.ttf", "DejaVuSans.ttf")
    ):
        try:
            return ImageFont.truetype(family, size)
        except OSError:
            pass
    return ImageFont.load_default(size=size)


class Canvas:
    def __init__(self, width, height, color=WHITE, scale=SS):
        self.width, self.height, self.scale = width, height, scale
        self.img = Image.new("RGB", (width * scale, height * scale), color)
        self.draw = ImageDraw.Draw(self.img)

    def xy(self, p):
        return tuple(round(float(v) * self.scale) for v in p)

    def line(self, points, color=RULE, width=1):
        self.draw.line(
            [self.xy(p) for p in points],
            fill=color,
            width=max(1, round(width * self.scale)),
            joint="curve",
        )

    def rect(self, rect, color, outline=None, width=1):
        self.draw.rectangle(
            self.xy(rect), fill=color, outline=outline, width=max(1, round(width * self.scale))
        )

    def dot(self, p, r, color, outline=None, width=1):
        x, y = p
        self.draw.ellipse(
            self.xy((x - r, y - r, x + r, y + r)),
            fill=color,
            outline=outline,
            width=max(1, round(width * self.scale)),
        )

    def text(self, p, text, size=20, color=INK, bold=False, anchor="lm", limit=None, mono=False):
        text = " ".join(str(text).splitlines())[:2048]
        f = font(round(size * self.scale), bold, mono)
        if limit is not None and f.getlength(text) > limit * self.scale:
            lo, hi = 0, len(text)
            while lo < hi:
                mid = (lo + hi + 1) // 2
                if f.getlength(text[:mid] + "…") <= limit * self.scale:
                    lo = mid
                else:
                    hi = mid - 1
            text = text[:lo] + "…"
        self.draw.text(self.xy(p), text, fill=color, font=f, anchor=anchor)

    def paste(self, child, x, y):
        self.img.paste(child.img, self.xy((x, y)))

    def finish(self, width=None):
        width = width or self.width
        target = (width, round(self.height * width / self.width))
        if self.img.size == target:
            return self.img
        return self.img.resize(target, Image.Resampling.LANCZOS)


def nice(target):
    power = 10 ** math.floor(math.log10(max(target, 1e-14)))
    return max(i * power for i in (1, 2, 5, 10) if i * power <= target * (1 + 1e-9))


class Projection:
    def __init__(self, plane, limits, center, span):
        self.plane = plane
        lo, hi = np.asarray(limits)
        self.mid = (lo + hi) / 2 if center is None else plane.project(center)
        half = np.maximum(hi - self.mid, self.mid - lo)
        self.span = span if span is not None else max(half[0], half[1] * PW / PH, 0.01) * 2.23
        if not np.isfinite(self.span) or self.span <= 0:
            raise ValueError("视窗宽度无效")
        self.scale = PW / self.span
        self.origin = np.array([PW / 2, PH / 2]) - self.mid * [self.scale, -self.scale]

    def xy(self, uv):
        return np.asarray(uv) * [self.scale, -self.scale] + self.origin

    def xyz(self, points):
        return self.xy(self.plane.project(points))

    def uv(self, xy):
        return (np.asarray(xy) - self.origin) / [self.scale, -self.scale]

    def clipbox(self, margin=4):
        x0, y1 = self.uv([-margin, -margin])
        x1, y0 = self.uv([PW + margin, PH + margin])
        return box(x0, y0, x1, y1)


def grid(plot, sheet, proj):
    step = nice(proj.span / 7)
    x0, y0, x1, y1 = proj.clipbox(0).bounds
    for k, (start, end) in enumerate(((x0, x1), (y0, y1))):
        for i in range(math.ceil(start / step), math.floor(end / step) + 1):
            value = i * step
            p = proj.xy([value, value])[k]
            a, b = ((p, 0), (p, PH)) if k == 0 else ((0, p), (PW, p))
            plot.line((a, b), GRID if i else RULE, 0.8 if i else 1.2)
            pos, anchor = (
                ((LEFT + p, TOP + PH + 20), "mm") if k == 0 else ((LEFT - 10, TOP + p), "rm")
            )
            sheet.text(
                pos, fmt(value, 7), 15, MUTED, anchor=anchor, limit=75 if k == 0 else 61, mono=True
            )


def polygons(g):
    if g.geom_type == "Polygon" and not g.is_empty:
        yield g
    elif hasattr(g, "geoms"):
        for part in g.geoms:
            yield from polygons(part)


def draw_sections(plot, scene, proj, cuts):
    region = proj.clipbox()
    shown = Counter()
    clipped = {}
    for i, item in enumerate(scene.items):
        g = cuts.get(item.name)
        if g is None:
            continue
        g = g.intersection(region)
        regions = list(polygons(g))
        if not regions:
            continue
        clipped[item.name] = g
        shown[(item.label, item.color)] += 1
        x0, y0, x1, y1 = g.bounds
        left, t = np.maximum(np.floor(proj.xy([x0, y1]) * SS) - 3, 0).astype(int)
        r, b = np.minimum(np.ceil(proj.xy([x1, y0]) * SS) + 4, [PW * SS, PH * SS]).astype(int)
        if r <= left or b <= t:
            continue
        mask = Image.new("L", (r - left, b - t))
        outline = []
        md = ImageDraw.Draw(mask)
        for poly in sorted(regions, key=lambda p: -p.area):
            for idx, ring in enumerate((poly.exterior, *poly.interiors)):
                px = np.rint(proj.xy(np.asarray(ring.coords)) * SS - [left, t]).astype(int)
                points = list(map(tuple, px.tolist()))
                md.polygon(points, fill=0 if idx else 255)
                outline.append(points)
        fill = mix(item.color, WHITE, 0.54)
        tile = Image.new("RGB", mask.size, fill)
        td = ImageDraw.Draw(tile)
        spacing = (12 + 3 * (i % 3)) * SS
        hatch = mix(item.color, WHITE, 0.16)
        for x in range(-(b - t), r - left, spacing):
            if i % 2:
                td.line([(x, b - t), (x + b - t, 0)], fill=hatch, width=SS)
            else:
                td.line([(x, 0), (x + b - t, b - t)], fill=hatch, width=SS)
        plot.img.paste(tile, (int(left), int(t)), mask)
        for points in outline:
            plot.draw.line(
                [(int(x + left), int(y + t)) for x, y in points],
                fill=mix(item.color, INK, 0.52),
                width=3,
                joint="curve",
            )
    if not shown:
        raise ValueError("视窗未覆盖任何实物截面，请调整 --center 或 --span")
    # Use the actual polygon intersection, not shared antialiased pixels.
    if scene.witness is not None and len(clipped) == 2:
        a, b = clipped.values()
        overlap = a.intersection(b)
        _local_distance(scene, proj, cuts)
        for poly in (
            polygons(overlap) if scene.data.get("pair", {}).get("common_mm3", 0.0) > 1e-9 else ()
        ):
            if poly.area <= 1e-9:
                continue
            mask = Image.new("L", plot.img.size)
            md = ImageDraw.Draw(mask)
            for idx, ring in enumerate((poly.exterior, *poly.interiors)):
                px = proj.xy(np.asarray(ring.coords)) * SS
                md.polygon(list(map(tuple, px.tolist())), fill=0 if idx else 228)
            plot.img.paste(RED, (0, 0, *plot.img.size), mask)
    return shown


def _local_distance(scene, proj, cuts):
    """Add a section-only callout when the global minimum is outside this crop."""
    pixels = proj.xyz(scene.witness)
    on_screen = np.all((pixels >= 0) & (pixels <= [PW, PH]))
    if on_screen and proj.plane.contains(scene.witness):
        return
    region = proj.clipbox(0)
    # Intersect *boundaries* with the window. Taking the boundary of the
    # intersection would add four artificial edges at the crop limits.
    a, b = [cuts[i.name].boundary.intersection(region) for i in scene.items]
    if a.is_empty or b.is_empty:
        return
    p, q = nearest_points(a, b)
    uv = np.asarray([p.coords[0], q.coords[0]])
    gap = float(np.linalg.norm(uv[0] - uv[1]))
    points = proj.plane.lift(uv)
    scene.data["section_gap"] = dict(boundary_distance_mm=gap, points_mm=points, chord_mm=0.0002)
    scene.metric("截面轮廓约距", fmt(gap, 4), "mm")
    scene.traces = [trace for trace in scene.traces if trace.kind != "witness"]
    scene.traces.append(Trace(points, "section_gap", "截面约 " + fmt(gap, 4) + " mm"))
    scene.details = (
        "红线量取视窗内两条截面轮廓的最近点，弦偏差 0.0002 mm。A、B 坐标与三维距离另列。"
    )


def draw_solids(plot, scene, proj, meshes):
    from .view_raster import render_solids

    eye = proj.plane.n
    cap = None
    if scene.clip:
        plane = scene.clip
        along = plane.n @ eye
        if abs(along) < 1e-6:
            raise ValueError("三维剖切面与观察方向平行，请换用 --camera iso 或 --section")
        u, v = plane.n @ proj.plane.uv.T
        origin = proj.origin * SS
        cap = [
            -u / along,
            v / along,
            (plane.offset * proj.scale * SS + u * origin[0] - v * origin[1]) / along,
        ]

    def projected():
        for item, (xyz, triangles) in zip(scene.items, meshes, strict=True):
            points = np.empty((len(xyz), 4))
            points[:, :2] = proj.xyz(xyz) * SS
            points[:, 2] = (xyz @ eye) * proj.scale * SS
            points[:, 3] = ((plane.offset - xyz @ plane.n) * np.sign(along)) if scene.clip else 1.0
            yield points, triangles, item.color

    rgb, counts = render_solids(projected(), np.asarray(plot.img), cap, SS)
    plot.img = Image.fromarray(rgb)
    plot.draw = ImageDraw.Draw(plot.img)
    shown = Counter()
    for item, count in zip(scene.items, counts, strict=True):
        if count:
            shown[(item.label, item.color)] += 1
    if not shown:
        raise ValueError("没有可见的实体，请检查筛选、剖切方向和视窗")
    return shown


def arrow(plot, p0, p1, color, width=2, tip=10):
    vec = np.subtract(p1, p0)
    length = np.linalg.norm(vec)
    if length < 1:
        return
    unit = vec / length
    side = np.array([-unit[1], unit[0]])
    root = p1 - unit * min(tip, length)
    plot.line((p0, p1), color, width)
    plot.draw.polygon(
        [plot.xy(p1), plot.xy(root + side * tip * 0.4), plot.xy(root - side * tip * 0.4)],
        fill=color,
    )


def _route_markers(plot, scene, proj):
    """Keep route legends legible even when a gallery feeds many outlets."""
    markers = scene.data.get("fluid", {}).get("markers", ())
    points = [proj.xyz(m["point_mm"]) for m in markers]
    used = []
    for marker, pt in zip(markers, points):
        x, y = pt
        if x < 0 or y < 0 or x > PW or y > PH:
            continue
        label = str(marker["label"])[:100]
        w = min(170, 16 + font(16 * SS, True).getlength(label) / SS)
        color = TEAL if marker["kind"] == "port" else INK
        outward = 1 if x > PW / 2 else -1
        candidate = None
        for dy in (-29, 29, 0, -57, 57, -88, 88):
            for sign in (outward, -outward):
                start = x + sign * 23
                left = start if sign > 0 else start - w
                t = y + dy - 14
                if left < 2 or t < 2 or left + w > PW - 2 or t + 28 > PH - 2:
                    continue
                if any(left - 8 < p[0] < left + w + 8 and t - 8 < p[1] < t + 36 for p in points):
                    continue
                if any(
                    left < r + 4 and u < left + w + 4 and t < b + 4 and v < t + 32
                    for u, v, r, b in used
                ):
                    continue
                candidate = (left, t, start)
                break
            if candidate:
                break
        if candidate is None:
            continue
        x0, y0, anchor = candidate
        used.append((x0, y0, x0 + w, y0 + 28))
        plot.line((pt, (anchor, y0 + 14)), WHITE, 3.5)
        plot.line((pt, (anchor, y0 + 14)), color, 1.4)
        plot.dot(pt, 4.5, color, WHITE, 1.3)
        plot.rect((x0, y0, x0 + w, y0 + 28), WHITE, color)
        plot.text((x0 + w / 2, y0 + 14), label, 16, color, True, "mm", w - 8)


def annotate(plot, scene, proj):
    for center, radius in scene.rings:
        if not radius or radius <= 0:
            continue
        xy = proj.xyz(center)
        r = radius * proj.scale
        plot.line((xy - [8, 0], xy + [8, 0]), INK, 1.3)
        plot.line((xy - [0, 8], xy + [0, 8]), INK, 1.3)
        # Clip the pitch circle to the view before dashing. Sampling step
        # bounds screen chord error and is independent of STEP tolerances.
        n = min(16000, max(128, math.ceil(math.pi * math.sqrt(r / 0.2))))
        t = np.linspace(0.0, 2 * math.pi, n + 1)
        pts = xy + r * np.column_stack((np.cos(t), np.sin(t)))
        for a, b in zip(pts, pts[1:]):
            if not (-r * 7 / n < a[0] < PW + r * 7 / n and -r * 7 / n < a[1] < PH + r * 7 / n):
                continue
            length = np.linalg.norm(b - a)
            for k in range(0, math.ceil(length), 14):
                first = a + (b - a) * (k / max(length, 1e-9))
                last = a + (b - a) * (min(k + 8, length) / max(length, 1e-9))
                plot.line((first, last), INK, 1.2)
    for trace in scene.traces:
        points = proj.xyz(trace.points)
        if trace.kind in ("witness", "section_gap"):
            a, b = points
            mid = (a + b) / 2
            if not (-20 < mid[0] < PW + 20 and -20 < mid[1] < PH + 20):
                continue
            x, y = mid
            width = min(275, 24 + font(18 * SS, True).getlength(trace.label) / SS)
            direction = 1 if x < PW / 2 else -1
            x0 = x + 69 * direction
            y0 = max(37, min(PH - 37, y + (-70 if y > PH / 2 else 70)))
            left = x0 if direction > 0 else x0 - width
            plot.line((mid, (x0, y0)), WHITE, 4)
            plot.line((mid, (x0, y0)), RED, 1.7)
            plot.rect((left, y0 - 19, left + width, y0 + 19), RED)
            plot.text((left + width / 2, y0), trace.label, 18, WHITE, True, "mm", width - 10)
            plot.line((a, b), RED, 3)
            for p in (a, b):
                plot.dot(p, 4.5, RED, WHITE, 1.4)
            continue
        color = RED if trace.kind == "route" else GOLD
        plot.line(points, WHITE, 5.3)
        plot.line(points, color, 2.8)
        for a, b in zip(points, points[1:]):
            if np.linalg.norm(b - a) > 31:
                arrow(
                    plot,
                    (a + b) / 2,
                    (a + b) / 2 + 13 * (b - a) / np.linalg.norm(b - a),
                    color,
                    2.5,
                    11,
                )
        for q, p in enumerate(points):
            plot.dot(p, 5 if q in (0, len(points) - 1) else 3.4, color, WHITE, 1.3)
    _route_markers(plot, scene, proj)
    if scene.plane is None:
        origin = np.array([67, PH - 66])
        for axis, label, color in zip(np.eye(3), "XYZ", (RED, TEAL, SLATE)):
            t = proj.plane.project(axis) * [1, -1]
            if np.linalg.norm(t) > 0.04:
                arrow(plot, origin, origin + t * 40, color, 2, 8)
                plot.text(origin + t * 54, label, 15, color, True, "mm", mono=True)
        plot.dot(origin, 3, INK, WHITE, 1)


def notes(sheet, scene, shown):
    x = RIGHT + 23
    bound = W - 38
    width = bound - x
    y = TOP + 13
    if scene.metrics:
        for key, value, unit in scene.metrics[:7]:
            sheet.text((x, y + 8), key, 18, SLATE, limit=137)
            sheet.text(
                (bound, y + 8),
                value + (" " + unit if unit else ""),
                19,
                INK,
                True,
                "rm",
                width - 138,
            )
            y += 45
        sheet.line(((x, y - 10), (bound, y - 10)))
        y += 21
    messages = [(line, RED) for line in scene.warnings[:2]] + [
        (line, SLATE) for line in scene.notes[:4]
    ]
    if len(scene.warnings) > 2:
        messages.insert(2, (f"另有 {len(scene.warnings) - 2} 条提示，详见数据。", RED))
    available = TOP + PH - y - 44 - 40 * len(messages)
    maximum = max(2, int(available // 37))
    sheet.text((x, y), "图例", 19, TEAL, True)
    sheet.text((bound, y), f"{sum(shown.values())} 个可见实体", 17, SLATE, anchor="rm")
    y += 41
    columns = 2 if len(shown) > maximum else 1
    step = width if columns == 1 else (width + 15) / 2
    cell = width if columns == 1 else step - 15
    rows = min(maximum, math.ceil(len(shown) / columns))
    for i, ((label, color), count) in enumerate(shown.items()):
        col, row = divmod(i, rows)
        xp = x + col * step
        yp = y + row * 37
        if len(shown) > maximum * columns and i == maximum * columns - 1:
            sheet.text((xp, yp), f"另 {len(shown) - i} 类见数据", 16, SLATE, limit=cell)
            break
        sheet.rect((xp, yp - 7, xp + 16, yp + 9), color)
        sheet.text(
            (xp + 25, yp),
            label,
            18 if columns == 1 else 16,
            INK,
            limit=cell - 70 if count > 1 else cell - 25,
        )
        if count > 1:
            sheet.text((xp + cell, yp), f"×{count}", 16, MUTED, anchor="rm", mono=True)
    y += 37 * rows
    if messages:
        y = max(y + 17, TOP + PH - 40 * len(messages) + 10)
        sheet.line(((x, y - 25), (bound, y - 25)))
        for line, color in messages:
            sheet.text((x, y), line, 17, color, limit=width)
            y += 40


def sheet_png(scene, camera="iso", width=W):
    sheet = Canvas(W, H)
    plot = Canvas(PW, PH, BG)
    if scene.plane:
        plane = scene.plane
        cuts = scene.sections()
        if len(cuts) < 2 and scene.witness is not None:
            scene.warnings.append("本剖面只切到一件，请调整剖面位置。")
        bb = np.array([c.bounds for c in cuts.values()])
        limits = bb[:, :2].min(0), bb[:, 2:].max(0)
        proj = Projection(plane, limits, scene.center, scene.span)
        grid(plot, sheet, proj)
        shown = draw_sections(plot, scene, proj, cuts)
        caption = f"{plane.label}    /    横轴 {plane.axes[0]}    纵轴 {plane.axes[1]}"
        scene.data["areas_mm2"] = {k: g.area for k, g in cuts.items()}
    else:
        plane = Plane.camera(camera)
        cache = scene.mesh_cache
        meshes = [item.mesh(cache) for item in scene.items]
        bounds = []
        for points in [xyz for xyz, _ in meshes] + [t.points for t in scene.traces]:
            q = plane.project(points)
            bounds.extend([q.min(0), q.max(0)])
        proj = Projection(
            plane, (np.min(bounds, axis=0), np.max(bounds, axis=0)), scene.center, scene.span
        )
        shown = draw_solids(plot, scene, proj, meshes)
        caption = "正交投影    /    " + plane.label
        if scene.clip:
            caption += "    /    剖切 " + scene.clip.label
    annotate(plot, scene, proj)
    sheet.paste(plot, LEFT, TOP)
    sheet.rect((LEFT, TOP, LEFT + PW, TOP + PH), None, RULE)
    sheet.line(((RIGHT, TOP), (RIGHT, TOP + PH)), RULE)
    sheet.rect((LEFT, 41, LEFT + 6, 115), TEAL)
    sheet.text((LEFT + 27, 58), scene.title, 34, INK, True, limit=1000)
    sheet.text((LEFT + 27, 104), scene.subtitle or caption, 19, SLATE, limit=1120)
    if scene.subtitle:
        sheet.text((W - 38, 104), caption, 18, SLATE, anchor="rm", limit=550)
    sheet.text((W - 38, 61), scene.state, 25, TEAL, True, "rm", 630)
    notes(sheet, scene, shown)
    unit = nice(proj.span * 0.135)
    length = unit * proj.scale
    y = 1022
    sheet.line(
        (
            (LEFT, y - 5),
            (LEFT, y + 5),
            (LEFT, y),
            (LEFT + length, y),
            (LEFT + length, y - 5),
            (LEFT + length, y + 5),
        ),
        INK,
        2,
    )
    sheet.text((LEFT + length + 14, y), fmt(unit, 8) + " mm", 17, INK, True, mono=True)
    sheet.text(
        (W - 38, y),
        scene.details or "单个位姿的几何视图，完整检查结果见 check.py",
        17,
        SLATE,
        anchor="rm",
        limit=1290,
    )
    scene.data["view"] = dict(
        width_mm=proj.span,
        center_uv_mm=proj.mid,
        bounds_uv_mm=proj.clipbox(0).bounds,
        frame=plane.data(),
        visible=[dict(label=k[0], color=k[1], count=n) for k, n in shown.items()],
    )
    return sheet.finish(width)
