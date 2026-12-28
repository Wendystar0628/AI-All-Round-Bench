"""01 ヒバナ -Reloaded- · 主体元素：门闩上的一把心形挂锁（舞台坐标）。

一颗被锁住的心：锁身是一颗刻面的心（两瓣是几刀切出来的硬面，没有圆），正中一个锁眼；一道裂缝从心口的凹处劈到心尖，
裂开的两半错开一点，缝里和锁眼里透出猩红的光（和「ナ」的火花同一种光）。锁梁是方折的 U，挂在「ナ」伸出来的门闩上：
左腿压在门闩前面、右腿绕到门闩后面，门闩从锁梁里穿过去。
放法：当连接件——「ナ」的横伸成门闩，锁挂在门闩上，门闩穿过锁梁再伸进画面。
"""
import math
from lockupkit.geom import union, diff, inter, poly, circle, stroke_line


def heart_pts(cx, top, w, h, facets=5):
    """刻面的心：两瓣各是一段切成 facets 刀的弧，侧边直线收到心尖。返回一圈点（屏幕坐标，y 朝下）：凹处 → 右瓣 → 心尖 → 左瓣"""
    r = w * 0.265                      # 瓣的半径
    rx = cx + w * 0.235
    cy = top + r
    tip = (cx, top + h)
    notch = (cx, top + r * 0.62)
    a0, a1 = 200.0, 378.0              # 右瓣的弧：从里侧（左上）绕过顶，到外侧偏下（屏幕坐标的角度，-90 朝上）
    right = [(rx + r * math.cos(math.radians(a0 + (a1 - a0) * i / facets)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / facets)))
             for i in range(facets + 1)]
    left = [(2 * cx - x, y) for (x, y) in right][::-1]
    return [notch] + right + [tip] + left


def emblem(c, w=176, h=168, bolt_y=None):
    """c：心的中心（锁身外框的中点）。bolt_y：门闩的高度（舞台 y）"""
    cx, cy = c
    top = cy - h / 2
    e = {'c': c, 'w': w, 'h': h, 'top': top}
    pts = heart_pts(cx, top, w, h)
    body = poly(pts)
    e['body_pts'] = pts
    # 锁眼：圆头 + 往下收的梯形
    ky = cy - 6
    key = union(circle(cx, ky, 12.5), poly([(cx - 6.5, ky + 4), (cx + 6.5, ky + 4), (cx + 10, ky + 36), (cx - 10, ky + 36)]))
    e['keyhole'] = key
    # 裂缝：心口的凹处劈到锁眼，再从锁眼下沿劈到心尖（折线，刀角和字一致：几段斜刀）
    notch_y = pts[0][1]
    crack_a = [(cx, notch_y - 2), (cx - 7, notch_y + 20), (cx + 6, notch_y + 38), (cx - 3, ky - 10)]
    crack_b = [(cx + 2, ky + 34), (cx - 8, ky + 54), (cx + 7, ky + 76), (cx - 2, top + h - 18), (cx, top + h + 2)]
    e['crack_pts'] = [crack_a, crack_b]
    crack = union(stroke_line(crack_a, 3.4, cap='butt'), stroke_line(crack_b, 3.4, cap='butt'))
    e['crack'] = crack
    # 沿裂缝切成两半（折线左边的归左半）；渲染时右半往右下错开一点（裂开）
    left_poly = poly([(cx - w, top - 20)] + list(crack_a) + list(crack_b) + [(cx - w, top + h + 20)])
    half_l = diff(inter(body, left_poly), crack, key)
    half_r = diff(body, left_poly, crack, key)
    e['half_l'] = half_l
    e['half_r'] = half_r
    e['shift_r'] = (1.6, 1.2)
    # 锁梁：方折的 U，两腿插进锁身，顶上两角倒 45°
    lx, rx = cx - w * 0.25, cx + w * 0.25
    sw = 15.0
    st = (bolt_y - 34) if bolt_y is not None else top - 70
    ch = 16
    outer = poly([(lx - sw / 2, top + 26), (lx - sw / 2, st + ch), (lx - sw / 2 + ch, st), (rx + sw / 2 - ch, st), (rx + sw / 2, st + ch), (rx + sw / 2, top + 26)])
    inner = poly([(lx + sw / 2, top + 30), (lx + sw / 2, st + sw + ch * 0.55), (lx + sw / 2 + ch * 0.55, st + sw), (rx - sw / 2 - ch * 0.55, st + sw), (rx - sw / 2, st + sw + ch * 0.55), (rx - sw / 2, top + 30)])
    shackle = diff(outer, inner)
    e['shackle'] = shackle
    e['shackle_top'] = st
    e['legs'] = (lx, rx, sw)          # 门闩画在锁梁前面、在左腿那里断开（__init__.py 的 bolt_vis）：左腿在前、右腿在后
    return e
