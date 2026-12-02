from __future__ import annotations

import json
import math
import os
import random
import shutil
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "素材" / "字形底座"))
import glyphbase as gb
from glyphbase import Font
from glyphbase import geom as G
from glyphbase import latin

W, H = 1800, 900
OUT_W = 4000
SCALE = OUT_W / W
FONT_DIR = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"
SEED = 20261201


# ---------------------------------------------------------------------------
# 基础几何：把每一笔显式做成可形变的多边形。
# 所有字形都先按 1000 em、y 向上的坐标定义，再放入 1800×900 的版面。
# ---------------------------------------------------------------------------

def _catmull(points: np.ndarray, per_seg: int = 12) -> np.ndarray:
    if len(points) < 3:
        return points
    p = np.vstack([points[0], points, points[-1]])
    out = []
    for i in range(1, len(p) - 2):
        p0, p1, p2, p3 = p[i - 1], p[i], p[i + 1], p[i + 2]
        t = np.linspace(0, 1, per_seg, endpoint=False)[:, None]
        q = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t**2
                   + (-p0 + 3 * p1 - 3 * p2 + p3) * t**3)
        out.append(q)
    out.append(points[-1:])
    return np.vstack(out)


def sample_centerline(points, smooth=False, per_seg=10):
    p = np.asarray(points, dtype=np.float64)
    if smooth and len(p) > 2:
        return _catmull(p, per_seg)
    out = []
    for a, b in zip(p[:-1], p[1:]):
        t = np.linspace(0, 1, per_seg, endpoint=False)[:, None]
        out.append(a + (b - a) * t)
    out.append(p[-1:])
    return np.vstack(out)


def width_at(t: float, widths):
    if np.isscalar(widths):
        return float(widths)
    a = np.asarray(widths, dtype=np.float64)
    if len(a) == 1:
        return float(a[0])
    return float(np.interp(t, np.linspace(0, 1, len(a)), a))


def _cap_points(p, d, n, width, style):
    """返回端帽上的两个点。p 是端点，d 是朝外方向，n 是法线。"""
    d = np.asarray(d, float)
    n = np.asarray(n, float)
    w = float(width)
    if style == "butt":
        return [p - d * w * 0.03 + n * w * 0.20, p - d * w * 0.03 - n * w * 0.20]
    if style == "square":
        return [p + d * w * 0.48 + n * w * 0.12, p + d * w * 0.48 - n * w * 0.12]
    if style == "chisel":
        return [p + d * w * 0.24 + n * w * 0.30, p + d * w * 0.40 - n * w * 0.18]
    if style == "point":
        return [p + d * w * 0.78 + n * w * 0.06, p + d * w * 0.92 - n * w * 0.04]
    if style == "flare":
        return [p + d * w * 0.10 + n * w * 0.46, p + d * w * 0.28 - n * w * 0.34]
    if style == "drop":
        return [p + d * w * 0.38 + n * w * 0.28, p + d * w * 0.54 - n * w * 0.20]
    # round：用两个点近似半圆端帽
    return [p + d * w * 0.26 + n * w * 0.36, p + d * w * 0.26 - n * w * 0.36]


def stroke_polygon(points, widths, cap0="butt", cap1="butt", smooth=False):
    p = sample_centerline(points, smooth=smooth, per_seg=12)
    if len(p) < 2:
        return np.zeros((0, 2))
    tang = np.gradient(p, axis=0)
    tang /= np.maximum(np.linalg.norm(tang, axis=1, keepdims=True), 1e-9)
    normal = np.column_stack([-tang[:, 1], tang[:, 0]])
    ts = np.linspace(0, 1, len(p))
    ws = np.array([width_at(float(t), widths) for t in ts])
    left = p + normal * (ws[:, None] / 2)
    right = p - normal * (ws[:, None] / 2)
    d0 = -(p[1] - p[0]); d0 /= max(np.linalg.norm(d0), 1e-9)
    d1 = p[-1] - p[-2]; d1 /= max(np.linalg.norm(d1), 1e-9)
    c0 = _cap_points(p[0], d0, normal[0], ws[0], cap0)
    c1 = _cap_points(p[-1], d1, normal[-1], ws[-1], cap1)
    poly = np.vstack([left, c1[::-1], right[::-1], c0])
    return orient_poly(poly)


def orient_poly(poly):
    p = np.asarray(poly, dtype=np.float64)
    if len(p) < 3:
        return p
    a = np.dot(p[:, 0], np.roll(p[:, 1], -1)) - np.dot(p[:, 1], np.roll(p[:, 0], -1))
    return p if a >= 0 else p[::-1]


def path_from_polys(polys):
    path = G.Path()
    for poly in polys:
        p = orient_poly(np.asarray(poly, float))
        if len(p) < 3:
            continue
        path.moveTo(*map(float, p[0]))
        for q in p[1:]:
            path.lineTo(*map(float, q))
        path.close()
    return path


def resample_poly(poly, n=72, anchor=None):
    p = np.asarray(poly, float)
    if len(p) == 0:
        return np.zeros((n, 2))
    if np.allclose(p[0], p[-1]):
        p = p[:-1]
    else:
        p = np.vstack([p, p[0]])
    d = np.linalg.norm(np.roll(p, -1, axis=0) - p, axis=1)
    s = np.r_[0, np.cumsum(d)]
    if s[-1] < 1e-9:
        return np.repeat(p[:1], n, axis=0)
    u = np.linspace(0, s[-1], n, endpoint=False)
    q = np.column_stack([np.interp(u, s[:-1], p[:, 0]), np.interp(u, s[:-1], p[:, 1])])
    if anchor is not None:
        k = int(np.argmin(np.linalg.norm(q - np.asarray(anchor), axis=1)))
        q = np.roll(q, -k, axis=0)
    return q


def transform_poly(poly, placement):
    p = np.asarray(poly, dtype=np.float64).copy()
    x, baseline, size = placement[:3]
    slant = math.radians(placement[3]) if len(placement) > 3 else 0.0
    # 先在字体坐标里斜切，再翻到屏幕坐标。
    p[:, 0] += math.tan(slant) * p[:, 1]
    p[:, 0] = x + p[:, 0] * size / 1000.0
    p[:, 1] = baseline - p[:, 1] * size / 1000.0
    return p


def transform_point(point, placement):
    return transform_poly(np.asarray(point, float)[None, :], placement)[0]


def regular_poly(cx, cy, r, n=6, rot=0):
    a = np.linspace(0, 2 * math.pi, n, endpoint=False) + rot
    return np.column_stack([cx + r * np.cos(a), cy + r * np.sin(a)])


def circle_poly(cx, cy, r, n=72):
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    return np.column_stack([cx + r * np.cos(a), cy + r * np.sin(a)])


def ring_poly(cx, cy, r0, r1, a0=0, a1=2 * math.pi, n=100):
    a = np.linspace(a0, a1, n)
    outer = np.column_stack([cx + r1 * np.cos(a), cy + r1 * np.sin(a)])
    inner = np.column_stack([cx + r0 * np.cos(a[::-1]), cy + r0 * np.sin(a[::-1])])
    return orient_poly(np.vstack([outer, inner]))


def bezier_poly(p0, p1, p2, p3, n=40):
    t = np.linspace(0, 1, n)[:, None]
    p0, p1, p2, p3 = map(lambda q: np.asarray(q, float), (p0, p1, p2, p3))
    return (1 - t)**3 * p0 + 3 * (1 - t)**2 * t * p1 + 3 * (1 - t) * t**2 * p2 + t**3 * p3


def combine_beziers(segments):
    return np.vstack([bezier_poly(*s, n=36) for s in segments])


# ---------------------------------------------------------------------------
# 笔画数据
# ---------------------------------------------------------------------------

def S(points, w, typ="横", part="", name="", rules=(1, 2, 3), echo=False,
      accent=False, smooth=False, caps=("butt", "butt"), stage_caps=None,
      stage_widths=None, label=""):
    return {
        "points": points, "w": w, "type": typ, "part": part, "name": name or typ,
        "rules": list(rules), "echo": echo, "accent": accent, "smooth": smooth,
        "caps": caps, "stage_caps": stage_caps, "stage_widths": stage_widths,
        "label": label or name or typ,
    }


END_STROKES = {
    "终": [
        S([(250, 770), (150, 630), (310, 590)], 92, "折", "纟", "撇折", caps=("chisel", "chisel")),
        S([(300, 555), (205, 455), (365, 425)], 88, "折", "纟", "撇折", caps=("chisel", "chisel")),
        S([(155, 355), (390, 500)], 86, "提", "纟", "提", echo=True, caps=("chisel", "point")),
        S([(725, 800), (510, 610)], 86, "撇", "夂", "撇", echo=True, caps=("chisel", "point")),
        S([(560, 655), (805, 655), (675, 535)], 84, "折", "夂", "横撇", caps=("chisel", "chisel")),
        S([(600, 575), (855, 345)], 82, "捺", "夂", "捺", echo=True, smooth=True, caps=("chisel", "point")),
        S([(545, 455), (590, 405)], 72, "点", "冬", "左点", rules=(3,), echo=True, caps=("chisel", "chisel")),
        S([(690, 455), (735, 405)], 72, "点", "冬", "右点", rules=(3,), echo=True, caps=("chisel", "chisel")),
    ],
    "末": [
        S([(155, 760), (855, 760)], 78, "横", "木", "天横", caps=("chisel", "chisel")),
        S([(205, 635), (805, 635)], 72, "横", "木", "中横", caps=("chisel", "chisel")),
        S([(505, 815), (505, 215)], 94, "竖", "木", "垂露竖", echo=True, caps=("chisel", "chisel")),
        S([(495, 420), (190, 165)], 78, "撇", "木", "撇", echo=True, caps=("chisel", "point")),
        S([(515, 420), (825, 165)], 80, "捺", "木", "捺", echo=True, caps=("chisel", "point")),
    ],
    "地": [
        S([(105, 735), (405, 735)], 76, "横", "土", "土横", caps=("chisel", "chisel")),
        S([(255, 790), (255, 365)], 92, "竖", "土", "土竖", echo=True, caps=("chisel", "chisel")),
        S([(95, 360), (400, 465)], 78, "提", "土", "提", echo=True, caps=("chisel", "point")),
        S([(470, 650), (860, 650), (860, 430), (805, 395)], 86, "钩", "也", "横折钩", caps=("chisel", "chisel")),
        S([(610, 610), (610, 235)], 82, "竖", "也", "中竖", echo=True, caps=("chisel", "chisel")),
        S([(735, 585), (735, 285), (790, 235), (910, 235), (940, 295), (905, 350)],
          84, "钩", "也", "竖弯钩·测深塔", rules=(3,), accent=True, smooth=True,
          caps=("chisel", "chisel"), label="高潮：竖弯钩 → 测深塔"),
    ],
    "明": [
        S([(140, 770), (140, 215)], 66, "竖", "日", "竖", caps=("chisel", "chisel")),
        S([(140, 770), (440, 770), (440, 215)], 64, "折", "日", "横折", caps=("chisel", "chisel")),
        S([(145, 495), (435, 495)], 58, "横", "日", "中横", caps=("chisel", "chisel")),
        S([(145, 215), (435, 215)], 62, "横", "日", "底横", caps=("chisel", "chisel")),
        S([(610, 780), (515, 190)], 70, "撇", "月", "撇", smooth=True, caps=("chisel", "point")),
        S([(565, 705), (855, 705), (855, 220), (795, 185)], 68, "钩", "月", "横折钩", caps=("chisel", "chisel")),
        S([(575, 505), (835, 505)], 56, "横", "月", "上横", caps=("chisel", "chisel")),
        S([(550, 345), (835, 345)], 56, "横", "月", "下横", caps=("chisel", "chisel")),
    ],
    "日": [
        S([(170, 770), (170, 215)], 66, "竖", "日", "竖", caps=("chisel", "chisel")),
        S([(170, 770), (830, 770), (830, 215)], 64, "折", "日", "横折", caps=("chisel", "chisel")),
        S([(175, 495), (825, 495)], 58, "横", "日", "中横", caps=("chisel", "chisel")),
        S([(175, 215), (825, 215)], 62, "横", "日", "底横", caps=("chisel", "chisel")),
    ],
    "方": [
        S([(350, 805), (410, 715)], 76, "点", "方", "点", rules=(3,), caps=("chisel", "chisel")),
        S([(155, 665), (845, 665)], 74, "横", "方", "横", caps=("chisel", "chisel")),
        S([(565, 665), (665, 585), (665, 225), (585, 190)], 82, "钩", "方", "横折钩", caps=("chisel", "chisel")),
        S([(515, 565), (165, 165)], 82, "撇", "方", "撇", echo=True, caps=("chisel", "point")),
    ],
    "舟": [
        S([(330, 830), (205, 625)], 66, "撇", "舟", "撇", caps=("chisel", "point")),
        S([(505, 790), (450, 185)], 76, "竖", "舟", "竖撇", echo=True, caps=("chisel", "point")),
        S([(300, 655), (770, 655), (770, 205), (695, 175)], 72, "钩", "舟", "横折钩", caps=("chisel", "chisel")),
        S([(350, 520), (405, 455)], 58, "点", "舟", "上点", rules=(3,), caps=("chisel", "chisel")),
        S([(300, 425), (715, 425)], 58, "横", "舟", "中横", caps=("chisel", "chisel")),
        S([(350, 315), (405, 250)], 58, "点", "舟", "下点", rules=(3,), caps=("chisel", "chisel")),
    ],
}


STAR_STROKES = {
    "星": [
        S([(120, 790), (120, 505)], 62, "竖", "日", "竖", caps=("flare", "flare")),
        S([(120, 790), (450, 790), (450, 505)], 58, "折", "日", "横折", caps=("flare", "flare")),
        S([(125, 650), (445, 650)], 48, "横", "日", "中横", caps=("flare", "flare")),
        S([(125, 505), (445, 505)], 56, "横", "日", "底横", caps=("flare", "flare")),
        S([(300, 480), (155, 300)], 58, "撇", "生", "撇", echo=True, caps=("flare", "point")),
        S([(160, 415), (820, 415)], 52, "横", "生", "上横", caps=("flare", "flare")),
        S([(185, 315), (790, 315)], 50, "横", "生", "中横", caps=("flare", "flare")),
        S([(505, 805), (505, 145)], 74, "竖", "生", "竖", echo=True, caps=("flare", "flare")),
        S([(110, 145), (870, 145)], 58, "横", "生", "底横", caps=("flare", "flare")),
    ],
    "穹": [
        S([(500, 875), (540, 810)], 72, "点", "穴", "穴顶·环行星", rules=(3,), accent=True,
          caps=("flare", "flare"), label="高潮：穴顶点 → 环行星"),
        S([(255, 785), (300, 705)], 64, "点", "穴", "左点", rules=(3,), echo=True, caps=("flare", "flare")),
        S([(180, 750), (820, 750), (775, 680)], 58, "钩", "穴", "横钩", caps=("flare", "flare")),
        S([(385, 670), (245, 545)], 60, "撇", "穴", "撇", echo=True, caps=("flare", "point")),
        S([(615, 670), (755, 545)], 60, "捺", "穴", "捺", echo=True, caps=("flare", "point")),
        S([(195, 525), (785, 525), (785, 410)], 58, "折", "弓", "横折", caps=("flare", "flare")),
        S([(215, 410), (785, 410)], 46, "横", "弓", "横", caps=("flare", "flare")),
        S([(215, 410), (215, 265), (785, 265), (785, 145), (705, 115)], 62, "钩", "弓", "竖折折钩", echo=True, caps=("flare", "flare")),
    ],
    "铁": [
        S([(300, 800), (170, 605)], 62, "撇", "钅", "撇", echo=True, caps=("flare", "point")),
        S([(165, 660), (395, 660)], 50, "横", "钅", "上横", caps=("flare", "flare")),
        S([(145, 535), (375, 535)], 50, "横", "钅", "中横", caps=("flare", "flare")),
        S([(125, 405), (365, 405)], 50, "横", "钅", "下横", caps=("flare", "flare")),
        S([(250, 660), (250, 215), (415, 305)], 68, "提", "钅", "竖提", echo=True, caps=("flare", "point")),
        S([(620, 795), (495, 605)], 62, "撇", "失", "撇", echo=True, caps=("flare", "point")),
        S([(495, 635), (855, 635)], 52, "横", "失", "上横", caps=("flare", "flare")),
        S([(455, 455), (885, 455)], 52, "横", "失", "中横", caps=("flare", "flare")),
        S([(655, 635), (605, 410), (420, 175)], 64, "撇", "失", "撇", echo=True, caps=("flare", "point")),
        S([(650, 455), (865, 175)], 66, "捺", "失", "捺", echo=True, caps=("flare", "point")),
    ],
    "道": [
        S([(375, 845), (420, 770)], 58, "点", "首", "点", rules=(3,), echo=True, caps=("flare", "flare")),
        S([(250, 780), (205, 680)], 54, "撇", "首", "撇", echo=True, caps=("flare", "point")),
        S([(175, 690), (605, 690)], 50, "横", "首", "横", caps=("flare", "flare")),
        S([(255, 650), (255, 245)], 60, "竖", "自", "竖", caps=("flare", "flare")),
        S([(255, 650), (575, 650), (575, 245)], 56, "折", "自", "横折", caps=("flare", "flare")),
        S([(260, 525), (570, 525)], 44, "横", "自", "上横", caps=("flare", "flare")),
        S([(260, 405), (570, 405)], 44, "横", "自", "中横", caps=("flare", "flare")),
        S([(260, 245), (570, 245)], 50, "横", "自", "底横", caps=("flare", "flare")),
        S([(105, 520), (175, 455)], 54, "点", "辶", "点", rules=(3,), echo=True, caps=("flare", "flare")),
        S([(95, 385), (255, 385), (220, 305), (280, 260), (250, 190)], 54, "折", "辶", "横折折撇", echo=True, caps=("flare", "flare")),
        S([(115, 235), (300, 145), (865, 145)], 58, "捺", "辶", "平捺·星轨", echo=True, smooth=True, caps=("flare", "point")),
    ],
    "崩": [
        S([(500, 865), (500, 690)], 58, "竖", "山", "中竖", caps=("flare", "flare")),
        S([(215, 790), (215, 685), (785, 685)], 54, "折", "山", "竖折", caps=("flare", "flare")),
        S([(155, 635), (95, 175)], 58, "撇", "月", "撇", smooth=True, caps=("flare", "point")),
        S([(125, 575), (420, 575), (420, 185), (355, 155)], 54, "钩", "月", "横折钩", caps=("flare", "flare")),
        S([(135, 420), (405, 420)], 42, "横", "月", "上横", caps=("flare", "flare")),
        S([(115, 300), (405, 300)], 42, "横", "月", "下横", caps=("flare", "flare")),
        S([(585, 635), (525, 175)], 58, "撇", "月", "撇", smooth=True, caps=("flare", "point")),
        S([(555, 575), (850, 575), (850, 185), (785, 155)], 54, "钩", "月", "横折钩", caps=("flare", "flare")),
        S([(565, 420), (835, 420)], 42, "横", "月", "上横", caps=("flare", "flare")),
        S([(545, 300), (835, 300)], 42, "横", "月", "下横", caps=("flare", "flare")),
    ],
    "坏": [
        S([(80, 665), (385, 665)], 50, "横", "土", "横", caps=("flare", "flare")),
        S([(230, 745), (230, 250)], 64, "竖", "土", "竖", echo=True, caps=("flare", "flare")),
        S([(70, 245), (385, 350)], 52, "提", "土", "提", echo=True, caps=("flare", "point")),
        S([(425, 665), (905, 665)], 52, "横", "不", "横", caps=("flare", "flare")),
        S([(610, 700), (400, 180)], 62, "撇", "不", "撇", echo=True, caps=("flare", "point")),
        S([(655, 625), (655, 165)], 68, "竖", "不", "竖", echo=True, caps=("flare", "flare")),
        S([(765, 505), (865, 385)], 58, "点", "不", "点", rules=(3,), echo=True, caps=("flare", "point")),
    ],
}


WAVE_STROKES = {
    "鸣": [
        S([(105, 705), (105, 345)], 78, "竖", "口", "竖", smooth=True, caps=("drop", "drop")),
        S([(105, 705), (385, 705), (385, 345)], 74, "折", "口", "横折", smooth=True, caps=("drop", "drop")),
        S([(110, 345), (380, 345)], 70, "横", "口", "底横", smooth=True, caps=("drop", "drop")),
        S([(535, 810), (420, 595)], 76, "撇", "鸟", "撇", echo=True, smooth=True, caps=("drop", "point")),
        S([(485, 665), (865, 665), (865, 255), (785, 215)], 76, "钩", "鸟", "横折钩", echo=True, smooth=True, caps=("drop", "drop")),
        S([(605, 535), (665, 455)], 68, "点", "鸟", "点", rules=(3,), echo=True, smooth=True, caps=("drop", "drop")),
        S([(525, 425), (525, 285), (855, 285), (855, 180), (785, 150)], 72, "钩", "鸟", "竖折折钩", echo=True, smooth=True, caps=("drop", "drop")),
    ],
    "潮": [
        S([(165, 790), (235, 700)], 72, "点", "氵", "上点", rules=(3,), echo=True, smooth=True, caps=("drop", "drop")),
        S([(130, 585), (210, 505)], 70, "点", "氵", "中点", rules=(3,), echo=True, smooth=True, caps=("drop", "drop")),
        S([(105, 375), (275, 500)], 76, "提", "氵", "提·浪刃", rules=(3,), accent=True, smooth=True,
          caps=("drop", "point"), label="高潮：提 → 浪刃与珠"),
        S([(350, 720), (710, 720)], 62, "横", "龺", "顶横", smooth=True, caps=("drop", "drop")),
        S([(475, 785), (475, 440)], 70, "竖", "龺", "左竖", echo=True, smooth=True, caps=("drop", "drop")),
        S([(625, 785), (625, 440)], 70, "竖", "龺", "右竖", echo=True, smooth=True, caps=("drop", "drop")),
        S([(345, 440), (715, 440)], 58, "横", "龺", "中横", smooth=True, caps=("drop", "drop")),
        S([(345, 330), (715, 330)], 58, "横", "龺", "底横", smooth=True, caps=("drop", "drop")),
        S([(805, 745), (725, 175)], 74, "撇", "月", "撇", echo=True, smooth=True, caps=("drop", "point")),
        S([(765, 665), (930, 665), (930, 185), (850, 150)], 72, "钩", "月", "横折钩", echo=True, smooth=True, caps=("drop", "drop")),
        S([(775, 505), (915, 505)], 52, "横", "月", "上横", smooth=True, caps=("drop", "drop")),
        S([(750, 350), (915, 350)], 52, "横", "月", "下横", smooth=True, caps=("drop", "drop")),
    ],
}


# ---------------------------------------------------------------------------
# 三枚 Logo 的版式与风格
# ---------------------------------------------------------------------------

LOGOS = [
    {
        "id": "endfield", "name": "终末地", "series": "明日方舟", "en": "ARKNIGHTS: ENDFIELD",
        "duration": 30, "font": "NotoSansSC-VF.ttf", "weight": 850,
        "latin_font": "bahnschrift.ttf", "display_font": "impact.ttf",
        "colors": {
            "base": "#101C24", "base2": "#1B2C35", "text": "#E8E4D5", "text2": "#AEBFC1",
            "shadow": "#050B10", "motif": "#7FA6AD", "accent": "#FF6B2C", "highlight": "#FFF4CF",
            "ghost": "#38515B", "guide": "#88A5AB", "paper": "#EDE7D8",
        },
        "slant": 3.0,
        "main": [("终", 255, 690, 390), ("末", 650, 690, 390), ("地", 1045, 690, 440)],
        "series_layout": [("明", 245, 330, 105), ("日", 360, 330, 105), ("方", 475, 330, 105), ("舟", 590, 330, 105)],
        "strokes": END_STROKES,
        "rules": [
            ("端头 · 全组统一 12° 斜切", "所有起收笔切出同一个工业切角。"),
            ("骨架 · 横细竖粗，只用 0° / 90° / 12°", "横竖对比与倾斜来自测绘图纸。"),
            ("构造 · 点变为铆接切角", "每一个点都像铸件上的固定点。"),
        ],
        "climax": ("地", 5), "echo_tag": "echo",
        "english": [
            {"text": "ARKNIGHTS", "size": 30, "x": 770, "baseline": 302, "tracking": 0.34, "font": "latin", "color": "text2", "align": "left"},
            {"text": "ENDFIELD", "size": 172, "x": 900, "baseline": 825, "tracking": 0.02, "font": "display", "color": "ghost", "align": "center"},
            {"text": "TALOS-II  /  CIVILIZATION BELT", "size": 23, "x": 1690, "baseline": 820, "tracking": 0.20, "font": "latin", "color": "guide", "align": "right"},
        ],
        "guides": {"h": [330, 500, 690, 825], "angle": 12, "x": [255, 650, 1045, 1485]},
        "motif_kind": "beacon",
    },
    {
        "id": "starrail", "name": "星穹铁道", "series": "崩坏", "en": "HONKAI: STAR RAIL",
        "duration": 30, "font": "NotoSerifSC-VF.ttf", "weight": 620,
        "latin_font": "georgia.ttf", "display_font": "times.ttf",
        "colors": {
            "base": "#101629", "base2": "#1D2747", "text": "#F1E6C9", "text2": "#B9C7E2",
            "shadow": "#070A18", "motif": "#8FA7D8", "accent": "#E88BD7", "highlight": "#FFF7DC",
            "ghost": "#35446E", "guide": "#9AAED8", "paper": "#EEE7D7",
        },
        "slant": -2.0,
        "main": [("星", 185, 710, 325), ("穹", 520, 675, 385), ("铁", 920, 640, 345), ("道", 1280, 605, 345)],
        "series_layout": [("崩", 190, 320, 105), ("坏", 305, 320, 105)],
        "strokes": STAR_STROKES,
        "rules": [
            ("端头 · 所有笔画展开为星图衬线", "细三角端头像星图上被刻出的针点。"),
            ("骨架 · 横细竖粗，保留月与弓的高反差", "水平的星轨细，竖直的桅杆重。"),
            ("特征 · 所有点化为四角星", "同一母题在整组字里重复出现。"),
        ],
        "climax": ("穹", 0), "echo_tag": "echo",
        "english": [
            {"text": "HONKAI", "size": 27, "x": 470, "baseline": 292, "tracking": 0.42, "font": "latin", "color": "text2", "align": "left"},
            {"text": "STAR RAIL", "size": 176, "x": 905, "baseline": 842, "tracking": 0.03, "font": "display", "color": "ghost", "align": "center"},
            {"text": "ASTRAL EXPRESS  /  EVER-VOYAGE", "size": 22, "x": 1690, "baseline": 820, "tracking": 0.18, "font": "latin", "color": "guide", "align": "right"},
        ],
        "guides": {"h": [292, 430, 605, 710, 842], "angle": -8, "x": [185, 520, 920, 1280, 1625]},
        "motif_kind": "train",
    },
    {
        "id": "wuthering", "name": "鸣潮", "series": "", "en": "WUTHERING WAVES",
        "duration": 30, "font": "NotoSerifSC-VF.ttf", "weight": 520,
        "latin_font": "trebuc.ttf", "display_font": "georgiai.ttf",
        "colors": {
            "base": "#0B2428", "base2": "#164148", "text": "#E7F0E7", "text2": "#A9D1CB",
            "shadow": "#041417", "motif": "#73B8B1", "accent": "#FF7E6B", "highlight": "#FFF6DC",
            "ghost": "#2A5A5D", "guide": "#8CC3BB", "paper": "#E9EEE5",
        },
        "slant": -4.0,
        "main": [("鸣", 230, 705, 470), ("潮", 745, 705, 545)],
        "series_layout": [],
        "strokes": WAVE_STROKES,
        "rules": [
            ("端头 · 所有收笔化为水滴", "粗细沿笔画流动，末端自然收拢。"),
            ("骨架 · 撇轻捺重，弧线承托字重", "力的方向像潮水越过肩线。"),
            ("特征 · 点与提变成液滴和浪刃", "共鸣从同一处频率扩散。"),
        ],
        "climax": ("潮", 2), "echo_tag": "echo",
        "english": [
            {"text": "WUTHERING", "size": 33, "x": 255, "baseline": 300, "tracking": 0.36, "font": "latin", "color": "text2", "align": "left"},
            {"text": "Waves", "size": 190, "x": 1030, "baseline": 835, "tracking": 0.0, "font": "display", "color": "ghost", "align": "center"},
            {"text": "RESONANCE  /  ECHO", "size": 22, "x": 1690, "baseline": 820, "tracking": 0.22, "font": "latin", "color": "guide", "align": "right"},
        ],
        "guides": {"h": [300, 455, 705, 835], "angle": -14, "x": [230, 745, 1290, 1510]},
        "motif_kind": "shell",
    },
]


# ---------------------------------------------------------------------------
# 高潮笔画：同一位置、同一走向的具象置换
# ---------------------------------------------------------------------------

def endfield_tower():
    # 开放式井架：中央主柱保留原竖笔，底横保留原弯钩；
    # 两侧斜撑与横梁留出真实负空间，远看仍是一笔，近看是测深塔。
    bars = [
        [(728, 600), (758, 600), (752, 245), (734, 245)],
        [(733, 520), (684, 252), (702, 252), (748, 486)],
        [(747, 520), (806, 252), (788, 252), (742, 486)],
        [(700, 455), (792, 455), (792, 469), (700, 469)],
        [(708, 355), (784, 355), (784, 369), (708, 369)],
        [(716, 274), (776, 274), (776, 288), (716, 288)],
        [(680, 245), (930, 245), (930, 318), (908, 318), (908, 269), (680, 269)],
        [(715, 620), (740, 660), (765, 620), (740, 580)],
    ]
    return [orient_poly(np.asarray(p, float)) for p in bars]


def star_planet():
    # 环行星占住原穴顶点的位置与体量。
    cx, cy, r = 505, 820, 54
    sphere = circle_poly(cx, cy, r, 84)
    a = np.linspace(0, 2 * math.pi, 110)
    ex, ey = 96 * np.cos(a), 30 * np.sin(a)
    rot = math.radians(-18)
    x = cx + ex * math.cos(rot) - ey * math.sin(rot)
    y = cy + ex * math.sin(rot) + ey * math.cos(rot)
    a2 = np.linspace(2 * math.pi, 0, 110)
    ex2, ey2 = 70 * np.cos(a2), 18 * np.sin(a2)
    x2 = cx + ex2 * math.cos(rot) - ey2 * math.sin(rot)
    y2 = cy + ex2 * math.sin(rot) + ey2 * math.cos(rot)
    ring = orient_poly(np.vstack([np.column_stack([x, y]), np.column_stack([x2, y2])]))
    return [sphere, ring]


def wave_blade():
    upper = bezier_poly((95, 350), (155, 500), (285, 590), (410, 555), 48)
    curl = bezier_poly((410, 555), (452, 532), (438, 492), (402, 500), 30)
    lower = bezier_poly((402, 500), (300, 515), (215, 430), (125, 405), 48)
    blade = orient_poly(np.vstack([upper, curl, lower]))
    pearl = circle_poly(418, 536, 24, 56)
    return [blade, pearl]


SPECIALS = {"endfield": endfield_tower, "starrail": star_planet, "wuthering": wave_blade}


def special_holes(logo):
    if logo["id"] != "endfield":
        return []
    # 两座三角负空间切开横梁，让竖弯钩在高潮状态下读成开放式井架。
    return [
        orient_poly(np.asarray([(727, 440), (699, 300), (731, 300)], float)),
        orient_poly(np.asarray([(759, 440), (789, 300), (755, 300)], float)),
    ]


# ---------------------------------------------------------------------------
# 状态生成
# ---------------------------------------------------------------------------

def stage_style(logo, spec, stage):
    """stage 0 底字；1 端头；2 骨架；3 特征与高潮。"""
    typ = spec["type"]
    w = spec["w"]
    caps = list(spec["caps"])
    # 各款方言的累积规则。
    if logo["id"] == "endfield":
        if stage >= 1:
            caps = ["chisel", "point" if typ in ("撇", "捺", "提") else "chisel"]
        if stage >= 2:
            if typ in ("横", "提"):
                w = w * 0.80
            elif typ in ("竖", "钩", "折"):
                w = w * 1.08
        if stage >= 3 and typ == "点":
            caps = ["chisel", "chisel"]
    elif logo["id"] == "starrail":
        if stage >= 1:
            caps = ["flare", "point" if typ in ("撇", "捺") else "flare"]
        if stage >= 2:
            if typ in ("横", "提"):
                w = w * 0.76
            elif typ in ("竖", "钩", "折"):
                w = w * 1.10
        if stage >= 3 and typ == "点":
            caps = ["flare", "flare"]
    else:
        if stage >= 1:
            caps = ["drop", "point" if typ in ("撇", "捺", "提") else "drop"]
        if stage >= 2:
            if typ in ("横", "提"):
                w = w * 0.86
            elif typ in ("竖", "钩", "折"):
                w = w * 1.06
            if typ in ("撇", "捺"):
                w = w * (0.90 if typ == "撇" else 1.10)
        if stage >= 3 and typ in ("点", "提"):
            caps = ["drop", "drop"]
    if spec["stage_caps"] and stage in spec["stage_caps"]:
        caps = list(spec["stage_caps"][stage])
    if spec["stage_widths"] and stage in spec["stage_widths"]:
        w = spec["stage_widths"][stage]
    return w, caps


def build_char_states(logo, ch, placement):
    specs = logo["strokes"][ch]
    climax_idx = logo["climax"][1] if ch == logo["climax"][0] else -1
    special = SPECIALS[logo["id"]]() if climax_idx >= 0 else None
    holes = special_holes(logo) if climax_idx >= 0 else []
    out = []
    for i, spec in enumerate(specs):
        states = []
        for stage in range(4):
            if stage == 3 and i == climax_idx and special is not None:
                polys = special
            else:
                w, caps = stage_style(logo, spec, stage)
                polys = [stroke_polygon(spec["points"], w, caps[0], caps[1], spec["smooth"])]
            laid = [transform_poly(p, placement) for p in polys]
            anchor = transform_point(spec["points"][0], placement)
            # 每个状态都重采样到同一点数，保证逐帧线性形变。
            states.append([resample_poly(p, 72, anchor).round(2).tolist() for p in laid])
        hole_layout = []
        if i == climax_idx:
            hole_layout = [resample_poly(transform_poly(p, placement), 72, anchor).round(2).tolist() for p in holes]
        out.append({
            "id": f"{ch}{i+1}", "index": i + 1, "type": spec["type"], "part": spec["part"],
            "name": spec["name"], "label": spec["label"], "rules": spec["rules"],
            "echo": spec["echo"], "accent": spec["accent"], "states": states, "holes": hole_layout,
            "center": [transform_point(q, placement).round(2).tolist() for q in spec["points"]],
        })
    return out


def font_for(logo):
    return Font(str(FONT_DIR / logo["font"]), wght=logo["weight"])


def latin_font(logo, kind="latin"):
    return Font(str(FONT_DIR / (logo["display_font"] if kind == "display" else logo["latin_font"])))


def build_logo_data(logo):
    F = font_for(logo)
    chars = []
    for ch, x, baseline, size in logo["main"]:
        placement = (x, baseline, size, logo["slant"])
        base = G.place(F.outline(ch), x, baseline, size)
        chars.append({
            "ch": ch, "placement": placement, "baseD": G.to_svg_d(base, 2),
            "strokes": build_char_states(logo, ch, placement),
        })
    series = []
    for ch, x, baseline, size in logo["series_layout"]:
        placement = (x, baseline, size, logo["slant"] * 0.6)
        base = G.place(F.outline(ch), x, baseline, size)
        series.append({
            "ch": ch, "placement": placement, "baseD": G.to_svg_d(base, 2),
            "strokes": build_char_states(logo, ch, placement),
        })
    # 英文路径同时供静态矢量导出使用。
    en_paths = []
    for item in logo["english"]:
        ft = latin_font(logo, item["font"])
        p, width = latin.text_line(ft, item["text"], item["size"], item["x"], item["baseline"],
                                   tracking=item["tracking"], align=item["align"])
        en_paths.append({"text": item["text"], "d": G.to_svg_d(p, 2), "width": round(width, 2),
                         "color": item["color"], "font": item["font"]})
    return {
        "id": logo["id"], "name": logo["name"], "series": logo["series"], "en": logo["en"],
        "duration": logo["duration"], "canvas": [W, H], "colors": logo["colors"],
        "chars": chars, "series": series, "english": en_paths,
        "rules": [{"title": r[0], "sub": r[1]} for r in logo["rules"]],
        "climax": {"char": logo["climax"][0], "stroke": logo["climax"][1] + 1},
        "guides": logo["guides"], "motifKind": logo["motif_kind"],
        "basePolys": [resample_poly(p, 260).round(2).tolist() for p in rough_slab(logo)],
        "motif": {
            "polys": [resample_poly(p, 120).round(2).tolist() for p in motif_for(logo)["polys"]],
            "rings": [resample_poly(p, 160).round(2).tolist() for p in motif_for(logo)["rings"]],
            "lines": [[[round(x, 2), round(y, 2)] for x, y in ln] for ln in motif_for(logo)["lines"]],
            "cuts": [resample_poly(p, 60).round(2).tolist() for p in motif_for(logo).get("cuts", [])],
        },
        "marks": [resample_poly(p, 48).round(2).tolist() for p in small_marks_for(logo)],
        "motifAccents": [resample_poly(p, 48).round(2).tolist() for p in motif_accent_for(logo)],
        "guideLines": [[[[round(x, 2), round(y, 2)] for x, y in pts], width] for pts, width in guides_for(logo)],
        "layers": [],
    }


# ---------------------------------------------------------------------------
# 母题、底板、细线
# ---------------------------------------------------------------------------

def rough_slab(logo):
    rng = random.Random(SEED + len(logo["id"]))
    if logo["id"] == "endfield":
        pts = [(95, 335), (300, 245), (930, 235), (1320, 255), (1695, 320),
               (1740, 500), (1715, 735), (1510, 800), (980, 815), (360, 805), (105, 745)]
    elif logo["id"] == "starrail":
        pts = [(105, 360), (310, 255), (760, 225), (1210, 245), (1660, 300),
               (1735, 470), (1710, 720), (1480, 810), (930, 830), (390, 810), (95, 735)]
    else:
        pts = [(95, 390), (260, 280), (610, 235), (1020, 220), (1430, 255), (1705, 350),
               (1740, 540), (1680, 740), (1380, 815), (880, 835), (370, 805), (90, 710)]
    dense = []
    for a, b in zip(pts, pts[1:] + pts[:1]):
        n = max(8, int(math.dist(a, b) / 18))
        for t in np.linspace(0, 1, n, endpoint=False):
            x = a[0] + (b[0] - a[0]) * t
            y = a[1] + (b[1] - a[1]) * t
            dense.append((x + rng.uniform(-5, 5), y + rng.uniform(-5, 5)))
    return [orient_poly(np.asarray(dense, float))]


def beacon_paths():
    cx, base = 1575, 690
    polys = [
        [(cx - 72, base), (cx - 30, base - 250), (cx - 12, base - 250), (cx - 42, base)],
        [(cx + 72, base), (cx + 30, base - 250), (cx + 12, base - 250), (cx + 42, base)],
        [(cx - 6, base), (cx - 6, base - 315), (cx + 6, base - 315), (cx + 6, base)],
        [(cx - 54, base - 90), (cx + 54, base - 90), (cx + 54, base - 75), (cx - 54, base - 75)],
        [(cx - 40, base - 165), (cx + 40, base - 165), (cx + 40, base - 150), (cx - 40, base - 150)],
        regular_poly(cx, base - 345, 26, 4, math.pi / 4),
        [(cx - 95, base), (cx + 95, base), (cx + 95, base + 12), (cx - 95, base + 12)],
    ]
    rings = [ring_poly(cx, base - 345, 44, 47, -0.9, 0.9, 42),
             ring_poly(cx, base - 345, 62, 64, 2.2, 4.1, 42)]
    return polys, rings


def train_paths():
    cx, cy = 1515, 285
    # 星门：两层开口环与放射刻度，放在道字上方，列车完整露出。
    rings = [ring_poly(cx, cy, 150, 156, -2.65, 2.25, 120),
             ring_poly(cx, cy, 122, 126, -2.2, 1.8, 100)]
    ticks = []
    for a in np.linspace(-2.5, 2.1, 22):
        r0, r1 = 134, 143 if int(round(a * 10)) % 2 else 149
        ticks.append([(cx + r0 * math.cos(a), cy + r0 * math.sin(a)),
                      (cx + r1 * math.cos(a), cy + r1 * math.sin(a))])
    # 列车剪影：两节车厢、透明窗、尾部推进光。
    body = [(-150, -18), (-118, -42), (95, -42), (135, -12), (135, 20), (-135, 20), (-160, 5)]
    body2 = [(42, -14), (72, -32), (172, -32), (198, -8), (198, 18), (48, 18)]
    windows = []
    for x in (-112, -72, -32, 8, 48):
        windows.append([(x, -25), (x + 24, -25), (x + 24, -7), (x, -7)])
    for x in (82, 122, 162):
        windows.append([(x, -18), (x + 22, -18), (x + 22, -2), (x, -2)])
    thruster = regular_poly(-178, 2, 13, 4, math.pi / 4)
    # 旋转 -12°，与主字的上升线一致。
    def rot(p):
        q = np.asarray(p, float)
        a = math.radians(-12)
        m = np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]])
        return (q @ m.T + np.array([cx, cy])).tolist()
    polys = [rot(body), rot(body2), rot(thruster)]
    cuts = [rot(w) for w in windows]
    return polys, rings, ticks, cuts


def spiral_band(cx, cy, r0=12, r1=185, turns=2.25, width0=8, width1=30, rot=-0.7, n=220):
    t = np.linspace(0, 1, n)
    a = rot + t * turns * 2 * math.pi
    r = r0 + (r1 - r0) * t
    p = np.column_stack([cx + r * np.cos(a), cy + r * np.sin(a)])
    tang = np.gradient(p, axis=0)
    tang /= np.maximum(np.linalg.norm(tang, axis=1, keepdims=True), 1e-9)
    normal = np.column_stack([-tang[:, 1], tang[:, 0]])
    w = width0 + (width1 - width0) * t
    left = p + normal * w[:, None] / 2
    right = (p - normal * w[:, None] / 2)[::-1]
    return orient_poly(np.vstack([left, right]))


def shell_paths():
    cx, cy = 1485, 410
    shell = spiral_band(cx, cy)
    # 外缘唇口与放射肋，让海螺轮廓一眼可辨。
    lip = bezier_poly((cx - 155, cy + 115), (cx - 90, cy + 210), (cx + 105, cy + 220), (cx + 180, cy + 95), 60)
    lip2 = bezier_poly((cx + 180, cy + 95), (cx + 205, cy + 35), (cx + 110, cy - 15), (cx + 55, cy + 15), 60)
    lip_poly = orient_poly(np.vstack([lip, lip2]))
    ribs = []
    for a in np.linspace(-2.7, 0.7, 9):
        r0, r1 = 55, 165
        ribs.append([(cx + r0 * math.cos(a), cy + r0 * math.sin(a)),
                     (cx + r1 * math.cos(a), cy + r1 * math.sin(a))])
    pearl = circle_poly(cx + 8, cy + 4, 22, 64)
    echoes = [ring_poly(cx, cy, 220, 222, -2.9, -0.3, 70),
              ring_poly(cx, cy, 244, 245.5, -2.5, -0.7, 60)]
    return [shell, lip_poly, pearl], ribs, echoes


def motif_for(logo):
    kind = logo["motif_kind"]
    if kind == "beacon":
        polys, rings = beacon_paths()
        return {"polys": polys, "rings": rings, "lines": [], "cuts": []}
    if kind == "train":
        polys, rings, ticks, cuts = train_paths()
        return {"polys": polys, "rings": rings, "lines": ticks, "cuts": cuts}
    polys, ribs, echoes = shell_paths()
    return {"polys": polys, "rings": echoes, "lines": ribs, "cuts": []}


def motif_accent_for(logo):
    if logo["id"] == "endfield":
        return [regular_poly(1575, 345, 10, 4, math.pi / 4)]
    if logo["id"] == "starrail":
        return [regular_poly(1338, 322, 8, 4, math.pi / 4)]
    return [circle_poly(1493, 414, 10, 40)]


def line_path(points, width):
    p = np.asarray(points, float)
    if len(p) < 2:
        return []
    tang = np.gradient(p, axis=0)
    tang /= np.maximum(np.linalg.norm(tang, axis=1, keepdims=True), 1e-9)
    normal = np.column_stack([-tang[:, 1], tang[:, 0]])
    left = p + normal * width / 2
    right = (p - normal * width / 2)[::-1]
    return [orient_poly(np.vstack([left, right]))]


def guides_for(logo):
    lines = []
    color = logo["colors"]["guide"]
    # 共享水平线：只出现在两侧，避免穿过中文。
    for y in logo["guides"]["h"]:
        if y in (330, 292, 300):
            lines.append(([(95, y), (215, y)], 1.2))
            lines.append(([(1660, y), (1735, y)], 1.2))
        else:
            lines.append(([(95, y), (190, y)], 1.0))
            lines.append(([(1640, y), (1735, y)], 1.0))
    # 角度线。
    a = math.radians(logo["guides"]["angle"])
    for x, y in [(120, 770), (1650, 770)]:
        dx, dy = 150 * math.cos(a), 150 * math.sin(a)
        lines.append(([(x, y), (x + dx, y + dy)], 1.0))
    # 英文结构线：贴着主名底横与字高。
    lines.append(([(160, 795), (1715, 795)], 1.0))
    return lines


def small_marks_for(logo):
    marks = []
    rng = random.Random(SEED + 77)
    if logo["id"] == "endfield":
        for x, y in [(150, 380), (1675, 380), (150, 755), (1675, 755)]:
            marks.append(regular_poly(x, y, 5, 4, math.pi / 4))
        for i in range(18):
            x = rng.uniform(120, 1710); y = rng.choice([760, 775]) + rng.uniform(-4, 4)
            marks.append([(x, y), (x + rng.uniform(8, 22), y)])
    elif logo["id"] == "starrail":
        for x, y, r in [(150, 360, 5), (1680, 360, 6), (155, 760, 4), (1665, 755, 5), (1120, 265, 4)]:
            marks.append(regular_poly(x, y, r, 4, math.pi / 4))
        for i in range(11):
            x = rng.uniform(130, 1700); y = rng.uniform(270, 780)
            marks.append(circle_poly(x, y, rng.uniform(1.2, 2.4), 12))
    else:
        for x, y, r in [(145, 365, 6), (1685, 365, 5), (150, 755, 4), (1670, 760, 6)]:
            marks.append(regular_poly(x, y, r, 4, math.pi / 4))
        for i in range(8):
            x = 120 + i * 18
            marks.append([(x, 770), (x + 9, 758), (x + 18, 770), (x + 9, 782)])
    return marks


# ---------------------------------------------------------------------------
# 栅格化与材质
# ---------------------------------------------------------------------------

def mask_from_polys(C, polys):
    if not polys:
        return C.zeros()
    return C.R(path_from_polys(polys), ss=2)


def mask_from_paths(C, paths):
    m = C.zeros()
    for p in paths:
        if list(p):
            m = np.maximum(m, C.R(p, ss=2))
    return m


def shift_mask(mask, dx, dy):
    # dx/dy 为像素。
    M = np.float32([[1, 0, dx], [0, 1, dy]])
    return cv2.warpAffine(mask, M, (mask.shape[1], mask.shape[0]), flags=cv2.INTER_LINEAR,
                          borderMode=cv2.BORDER_CONSTANT, borderValue=0)


def hex_rgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i+2], 16) / 255 for i in (0, 2, 4)], dtype=np.float32)


def gradient_colors(C, c0, c1, vertical=True, x0=0, y0=0, x1=0, y1=H):
    a, b = hex_rgb(c0), hex_rgb(c1)
    if vertical:
        t = np.clip((np.arange(C.H, dtype=np.float32) / max(1, C.H - 1) - y0 / H) / ((y1 - y0) / H), 0, 1)
        row = a[None, :] * (1 - t[:, None]) + b[None, :] * t[:, None]
        return np.broadcast_to(row[:, None, :], (C.H, C.W, 3))
    t = np.clip((np.arange(C.W, dtype=np.float32) / max(1, C.W - 1) - x0 / W) / ((x1 - x0) / W), 0, 1)
    row = a[None, :] * (1 - t[:, None]) + b[None, :] * t[:, None]
    return np.broadcast_to(row[None, :, :], (C.H, C.W, 3))


def rgba_from_mask(mask, color, opacity=1.0, colors=None):
    if colors is None:
        c = hex_rgb(color) if isinstance(color, str) else np.asarray(color, dtype=np.float32)
        rgb = c[None, None, :] * mask[..., None]
    else:
        rgb = colors * mask[..., None]
    alpha = np.clip(mask * opacity, 0, 1)
    return np.concatenate([rgb * opacity, alpha[..., None]], axis=-1).astype(np.float32)


def add_grain(mask, seed, amount=0.10, cell=3):
    rng = np.random.default_rng(seed)
    h, w = mask.shape
    small = rng.random((max(2, h // (cell * 8)), max(2, w // (cell * 8)))).astype(np.float32)
    noise = cv2.resize(small, (w, h), interpolation=cv2.INTER_CUBIC)
    noise = cv2.GaussianBlur(noise, (0, 0), 0.6)
    return np.clip(mask * (1 - amount + amount * noise * 2), 0, 1)


def save_layer(path, layer):
    path.parent.mkdir(parents=True, exist_ok=True)
    u = gb.fx.to_u8(layer)
    Image.fromarray(u, "RGBA").save(path, compress_level=6)


def text_material(C, mask, logo, kind="main"):
    cols = logo["colors"]
    if kind == "series":
        colors = gradient_colors(C, cols["text"], cols["text2"], True, 0, 180, 0, 420)
    else:
        colors = gradient_colors(C, cols["highlight"], cols["text"], True, 0, 220, 0, 760)
        colors = colors * 0.93 + gradient_colors(C, cols["text2"], cols["text2"], True, 0, 500, 0, 800) * 0.07
    layer = rgba_from_mask(mask, cols["text"], colors=colors)
    # 一个统一光源：左上受光，右下内阴影。
    light = np.clip(mask - shift_mask(mask, C.px(2.4), C.px(2.4)), 0, 1)
    shade = np.clip(mask - shift_mask(mask, -C.px(2.0), -C.px(2.0)), 0, 1)
    hi = rgba_from_mask(light, cols["highlight"], 0.62)
    sh = rgba_from_mask(shade, cols["shadow"], 0.34)
    layer = gb.fx.over(layer, hi)
    layer = gb.fx.over(layer, sh)
    return layer


def render_logo(logo, data):
    outdir = ROOT / "logos" / logo["name"]
    layerdir = outdir / "layers"
    web_layerdir = ROOT / "web" / "layers" / logo["id"]
    if layerdir.exists():
        shutil.rmtree(layerdir)
    if web_layerdir.exists():
        shutil.rmtree(web_layerdir)
    layerdir.mkdir(parents=True, exist_ok=True)
    web_layerdir.mkdir(parents=True, exist_ok=True)
    C = gb.Canvas(W, H, SCALE)
    cols = logo["colors"]
    final = C.empty()
    layer_records = []

    def emit(name, layer, mono_tone=0.0, web=True):
        nonlocal final
        save_layer(layerdir / f"{len(layer_records)+1:02d}_{name}.png", layer)
        final = gb.fx.over(final, layer)
        rec = {"name": name, "file": f"layers/{len(layer_records)+1:02d}_{name}.png", "tone": mono_tone}
        layer_records.append(rec)
        if web:
            u = gb.fx.to_u8(layer)
            im = Image.fromarray(u, "RGBA").resize((1600, 800), Image.Resampling.LANCZOS)
            im.save(web_layerdir / f"{len(layer_records):02d}_{name}.png", compress_level=6)
        print(f"  [{logo['id']}] {name}", flush=True)

    # 01 底板：单一主题色、切角/潮汐轮廓、干笔颗粒。
    slab = rough_slab(logo)[0]
    base_mask = add_grain(mask_from_polys(C, [slab]), SEED + 1, 0.16, 4)
    base_cols = gradient_colors(C, cols["base2"], cols["base"], True, 0, 220, 0, 850)
    base_layer = rgba_from_mask(base_mask, cols["base"], colors=base_cols)
    # 底板内侧的一道极细受光边。
    edge = np.clip(base_mask - shift_mask(base_mask, C.px(2), C.px(2)), 0, 1)
    base_layer = gb.fx.over(base_layer, rgba_from_mask(edge, cols["guide"], 0.20))
    emit("底板", base_layer, 0.10)

    # 02 背景巨字：英文退到中文后面，明度贴近底板。
    ghost_paths = [G.from_svg_d(e["d"]) for e in data["english"] if e["font"] == "display"]
    ghost_mask = mask_from_paths(C, ghost_paths)
    emit("背景巨字", rgba_from_mask(ghost_mask, cols["ghost"], 0.34), 0.16)

    # 03 主体元素：线框/剪影，体量服从中文。
    motif = motif_for(logo)
    motif_mask = mask_from_polys(C, motif["polys"])
    motif_mask = np.maximum(motif_mask, mask_from_polys(C, motif["rings"]))
    for ln in motif["lines"]:
        motif_mask = np.maximum(motif_mask, mask_from_polys(C, line_path(ln, 2.2)))
    if motif.get("cuts"):
        cut_mask = mask_from_polys(C, motif["cuts"])
        motif_mask = motif_mask * (1 - cut_mask)
    motif_cols = gradient_colors(C, cols["text2"], cols["base2"], True, 0, 250, 0, 760)
    emit("主体元素", rgba_from_mask(motif_mask, cols["motif"], 0.82, motif_cols), 0.28)

    # 04 细线与结构标记。
    guide_mask = C.zeros()
    for pts, width in guides_for(logo):
        guide_mask = np.maximum(guide_mask, mask_from_polys(C, line_path(pts, width)))
    emit("细线", rgba_from_mask(guide_mask, cols["guide"], 0.56), 0.36)

    # 05 中文字投影：由字形外扩、偏移得到。
    main_polys, series_polys, accent_polys, accent_holes = collect_final_polys(data)
    main_mask = mask_from_polys(C, main_polys)
    series_mask = mask_from_polys(C, series_polys)
    text_mask = np.maximum(main_mask, series_mask)
    shadow_mask = shift_mask(text_mask, C.px(8), C.px(11))
    shadow_mask = cv2.GaussianBlur(shadow_mask, (0, 0), C.px(3.0))
    emit("字形投影", rgba_from_mask(shadow_mask, cols["shadow"], 0.72), 0.04)

    # 06 主名与 07 系列名：同一支笔、同一材质。
    emit("中文主名", text_material(C, main_mask, logo, "main"), 0.92)
    emit("中文系列名", text_material(C, series_mask, logo, "series"), 0.78)

    # 08 签名笔画：唯一一处具象高潮。
    if accent_polys:
        accent_mask = mask_from_polys(C, accent_polys)
        if accent_holes:
            accent_mask = accent_mask * (1 - mask_from_polys(C, accent_holes))
        accent_cols = gradient_colors(C, cols["accent"], cols["highlight"], True, 0, 250, 0, 700)
        accent_layer = rgba_from_mask(accent_mask, cols["accent"], colors=accent_cols)
        aedge = np.clip(accent_mask - shift_mask(accent_mask, C.px(1.8), C.px(1.8)), 0, 1)
        accent_layer = gb.fx.over(accent_layer, rgba_from_mask(aedge, cols["highlight"], 0.72))
        emit("签名笔画", accent_layer, 0.58)
    else:
        emit("签名笔画", C.empty(), 0.58, web=False)

    # 09 英文：小号作底线，巨号作背景，边缘竖排由细线层承担。
    en_small_paths = [G.from_svg_d(e["d"]) for e in data["english"] if e["font"] == "latin"]
    en_mask = mask_from_paths(C, en_small_paths)
    emit("英文", rgba_from_mask(en_mask, cols["text2"], 0.92), 0.72)

    # 10 星芒、点与高潮的弱化呼应。
    marks = small_marks_for(logo)
    mark_mask = mask_from_polys(C, marks)
    # 呼应只取高潮字附近的少量收笔，不覆盖字面；其余星芒使用细线色。
    echo_polys = []
    fallback_echo = []
    for group in [data["chars"], data["series"]]:
        for ch in group:
            for st in ch["strokes"]:
                if st["echo"] and not st["accent"]:
                    polys = [np.asarray(p, float) for p in st["states"][3]]
                    fallback_echo.extend(polys)
                    if ch["ch"] == logo["climax"][0]:
                        echo_polys.extend(polys)
    if not echo_polys:
        echo_polys = fallback_echo
    echo_polys = echo_polys[:2]
    echo_mask = C.zeros()
    for poly in echo_polys:
        end = np.asarray(poly[int(len(poly) * 0.18)])
        echo_mask = np.maximum(echo_mask, mask_from_polys(C, [circle_poly(end[0], end[1], 3.2, 18)]))
    accent_mask = np.maximum(echo_mask, mask_from_polys(C, motif_accent_for(logo)))
    glint_layer = gb.fx.over(rgba_from_mask(mark_mask, cols["guide"], 0.56),
                             rgba_from_mask(accent_mask, cols["accent"], 0.88))
    emit("星芒与呼应", glint_layer, 0.50)

    # 11 全局颗粒：只压在已有覆盖上，让整块像一个物体。
    cover = np.clip(final[..., 3], 0, 1)
    grain = add_grain(cover, SEED + 99, 0.10, 2)
    grain_layer = rgba_from_mask(grain, cols["highlight"], 0.035)
    emit("全局颗粒", grain_layer, 0.50, web=True)

    # 保存成品与黑白稿。成品直接由已保存的 8-bit 分层重新合成，
    # 保证交付的 final.png 与 layers/ 逐像素完全一致。
    recomposed = Image.new("RGBA", (C.W, C.H), (0, 0, 0, 0))
    for rec in layer_records:
        recomposed = Image.alpha_composite(recomposed, Image.open(layerdir / Path(rec["file"]).name).convert("RGBA"))
    recomposed.save(outdir / "final.png", compress_level=6)
    # mono：按角色给每层一个灰阶，保留透明底。
    mono = C.empty()
    for rec in layer_records:
        L = gb.output.load_png(layerdir / Path(rec["file"]).name)
        g = rec["tone"]
        mono = gb.fx.over(mono, gb.fx.solid(L[..., 3], (g, g, g)))
    save_layer(outdir / "mono.png", mono)
    # 供网页与检查使用的小图。
    u = np.asarray(recomposed)
    Image.fromarray(u, "RGBA").resize((1600, 800), Image.Resampling.LANCZOS).save(
        ROOT / "web" / f"final-{logo['id']}.png", compress_level=6)
    Image.fromarray(u, "RGBA").resize((900, 450), Image.Resampling.LANCZOS).save(
        ROOT / "web" / f"card-{logo['id']}.png", compress_level=6)
    # 矢量总图：包含底板、巨字、主体、细线、中文、签名笔画、英文与星芒。
    motif_path = path_from_polys(motif["polys"] + motif["rings"])
    if motif.get("cuts"):
        motif_path = G.diff(motif_path, path_from_polys(motif["cuts"]))
    motif_line_polys = []
    for ln in motif["lines"]:
        motif_line_polys.extend(line_path(ln, 2.2))
    guide_polys = []
    for pts, width in guides_for(logo):
        guide_polys.extend(line_path(pts, width))
    svg_items = [("base", path_from_polys([slab]), cols["base"])]
    for i, e in enumerate(data["english"]):
        if e["font"] == "display":
            svg_items.append((f"ghost{i}", G.from_svg_d(e["d"]), cols["ghost"] + "55"))
    svg_items.extend([
        ("motif", motif_path, cols["text2"]),
        ("motif_lines", path_from_polys(motif_line_polys), cols["text2"]),
        ("guides", path_from_polys(guide_polys), cols["guide"] + "88"),
        ("main", path_from_polys(main_polys), cols["text"]),
        ("series", path_from_polys(series_polys), cols["text2"]),
        ("accent", G.diff(path_from_polys(accent_polys), path_from_polys(accent_holes)) if accent_holes else path_from_polys(accent_polys), cols["accent"]),
    ])
    for i, e in enumerate(data["english"]):
        if e["font"] == "latin":
            svg_items.append((f"en{i}", G.from_svg_d(e["d"]), cols["text2"]))
    svg_items.append(("marks", path_from_polys(small_marks_for(logo)), cols["guide"]))
    svg_items.append(("motif_accents", path_from_polys(motif_accent_for(logo)), cols["accent"]))
    gb.output.save_svg(outdir / "final.svg", svg_items, (W, H))
    data["layers"] = layer_records
    return final


def collect_final_polys(data):
    main, series, accent, holes = [], [], [], []
    for group, target in [(data["chars"], main), (data["series"], series)]:
        for ch in group:
            for st in ch["strokes"]:
                dest = accent if st["accent"] else target
                dest.extend([np.asarray(p, float) for p in st["states"][3]])
                if st["accent"]:
                    holes.extend([np.asarray(p, float) for p in st.get("holes", [])])
    return main, series, accent, holes


# ---------------------------------------------------------------------------
# 笔画标注图与检查图
# ---------------------------------------------------------------------------

def label_font(size):
    return ImageFont.truetype(str(FONT_DIR / "msyh.ttc"), size)


def draw_stroke_map(logo, data, chars=None, suffix=""):
    cols = ["#FF6B6B", "#FFD166", "#06D6A0", "#118AB2", "#8E6CFF", "#FF8FAB", "#77D4E8"]
    cell_w, cell_h = 250, 300
    chars = chars or data["chars"]
    cols_n = len(chars)
    img = Image.new("RGB", (cols_n * cell_w + 40, cell_h + 90), "#111820")
    d = ImageDraw.Draw(img)
    d.text((20, 18), f"{logo['name']} · {suffix or '主名'}笔画标注 / 笔顺核对", font=label_font(24), fill="#F2F2F2")
    for j, ch in enumerate(chars):
        ox = 20 + j * cell_w
        d.text((ox + 12, 58), ch["ch"], font=label_font(26), fill="#FFFFFF")
        x, baseline, size, slant = ch["placement"]
        # 统一缩到单元格。
        k = 210 / max(size, 1)
        bx = ox + 20
        by = 95
        for i, st in enumerate(ch["strokes"]):
            poly = np.asarray(st["states"][3][0], float)
            # 以该字 placement 的原点为中心缩放。
            local = (poly - np.array([x + size * 0.5, baseline - size * 0.45])) * k + np.array([bx + 105, by + 105])
            d.polygon([tuple(q) for q in local], fill=cols[i % len(cols)], outline="#FFFFFF")
            mid = np.mean(local, axis=0)
            d.text((mid[0] + 3, mid[1] - 8), str(i + 1), font=label_font(14), fill="#111111")
            center = np.asarray(st["center"], float)
            center = (center - np.array([x + size * 0.5, baseline - size * 0.45])) * k + np.array([bx + 105, by + 105])
            if len(center) > 1:
                d.line([tuple(q) for q in center], fill="#FFFFFF", width=1)
        d.text((ox + 12, by + 225), f"{len(ch['strokes'])} 笔", font=label_font(16), fill="#AAB7C4")
    path = ROOT / "checks" / f"{logo['id']}{suffix}_strokes.png"
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)


def make_check_sheet(logo):
    outdir = ROOT / "logos" / logo["name"]
    final = Image.open(outdir / "final.png").convert("RGBA")
    mono = Image.open(outdir / "mono.png").convert("RGBA")
    # 只留字：主名 + 系列名 + 签名笔画。
    text_only = Image.new("RGBA", final.size, (0, 0, 0, 0))
    for p in sorted((outdir / "layers").glob("*.png")):
        if any(k in p.name for k in ["中文主名", "中文系列名", "签名笔画"]):
            im = Image.open(p).convert("RGBA")
            text_only = Image.alpha_composite(text_only, im)
    cw, ch = 760, 380
    pad, lab = 14, 34
    sheet = Image.new("RGB", (3 * (cw + pad) + pad, 2 * (ch + lab + pad) + pad), "#0C1015")
    d = ImageDraw.Draw(sheet)

    def on_bg(im, bg, size=(cw, ch)):
        base = Image.new("RGBA", size, bg)
        im2 = im.resize(size, Image.Resampling.LANCZOS)
        return Image.alpha_composite(base, im2).convert("RGB")

    gray = on_bg(final, "#777777").convert("L")
    two_tone = gray.point(lambda p: 255 if p >= 128 else 0).convert("RGB")
    cells = [
        ("去色 · 灰底", on_bg(final, "#777777").convert("L").convert("RGB")),
        ("只留字", on_bg(text_only, "#777777")),
        ("高 64 像素", None),
        ("白底", on_bg(final, "#FFFFFF")),
        ("黑底", on_bg(final, "#000000")),
        ("两档黑白", two_tone),
    ]
    for i, (title, im) in enumerate(cells):
        x = pad + (i % 3) * (cw + pad)
        y = pad + (i // 3) * (ch + lab + pad)
        d.rectangle([x, y, x + cw, y + ch + lab], fill="#151B22")
        d.text((x + 12, y + 7), title, font=label_font(18), fill="#E7EDF2")
        if im is None:
            thumb_h = 64
            thumb_w = int(final.width * thumb_h / final.height)
            thumb = final.resize((thumb_w, thumb_h), Image.Resampling.LANCZOS)
            bg = Image.new("RGBA", (cw, ch), "#777777")
            left = Image.new("RGBA", (cw // 2, ch), "#ECECEC")
            right = Image.new("RGBA", (cw // 2, ch), "#181818")
            bg.alpha_composite(left, (0, 0)); bg.alpha_composite(right, (cw // 2, 0))
            bg.alpha_composite(thumb, ((cw - thumb_w) // 2, (ch - thumb_h) // 2))
            im = bg.convert("RGB")
        sheet.paste(im, (x, y + lab))
    path = ROOT / "checks" / f"{logo['id']}_check.png"
    sheet.save(path)

    # 分层展开：使用网页尺寸的分层小图。
    layer_imgs = sorted((ROOT / "web" / "layers" / logo["id"]).glob("*.png"))
    ew, eh = 400, 200
    cols_n = 3
    rows = math.ceil((len(layer_imgs) + 1) / cols_n)
    exp = Image.new("RGB", (cols_n * (ew + 16) + 16, rows * (eh + 46) + 16), "#0C1015")
    ed = ImageDraw.Draw(exp)
    checker = Image.new("RGBA", (ew, eh), "#2A3138")
    cd = ImageDraw.Draw(checker)
    for yy in range(0, eh, 16):
        for xx in range(0, ew, 16):
            if (xx // 16 + yy // 16) % 2 == 0:
                cd.rectangle([xx, yy, xx + 15, yy + 15], fill="#343D45")
    for i, p in enumerate(layer_imgs + [None]):
        x = 16 + (i % cols_n) * (ew + 16)
        y = 16 + (i // cols_n) * (eh + 46)
        ed.text((x, y + 5), "合成" if p is None else p.stem, font=label_font(17), fill="#DCE6EE")
        im = Image.open(outdir / "final.png").convert("RGBA") if p is None else Image.open(p).convert("RGBA")
        im = im.resize((ew, eh), Image.Resampling.LANCZOS)
        checker2 = checker.copy()
        checker2.alpha_composite(im)
        exp.paste(checker2.convert("RGB"), (x, y + 32))
    exp.save(ROOT / "checks" / f"{logo['id']}_exploded.png")


# ---------------------------------------------------------------------------
# 主流程
# ---------------------------------------------------------------------------

def main():
    (ROOT / "web").mkdir(exist_ok=True)
    (ROOT / "checks").mkdir(exist_ok=True)
    all_data = []
    for logo in LOGOS:
        print(f"Building {logo['name']} ...", flush=True)
        data = build_logo_data(logo)
        render_logo(logo, data)
        draw_stroke_map(logo, data)
        if data["series"]:
            draw_stroke_map(logo, data, data["series"], "系列名")
        make_check_sheet(logo)
        all_data.append(data)
    # 普通 script 引入，保证 file:// 下可用。
    js = "window.LOGO_DATA = " + json.dumps(all_data, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (ROOT / "web" / "logos.js").write_text(js, encoding="utf-8")
    print("Done.", flush=True)


if __name__ == "__main__":
    main()
