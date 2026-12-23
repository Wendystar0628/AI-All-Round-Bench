"""星穹铁道 · 上色、材质、分层。象牙珐琅填面、鎏金包边、阴刻内线；底板是一扇看得见星空的穹顶窗。
    python src/starrail.py [scale|final]"""
import sys
import time

import cv2
import numpy as np

import starrail_glyphs as E
import starrail_parts as P
from starrail_glyphs import BASEY, CX, H, W
from kit import (RM, Canvas, G, Tex, din, dout, edge_light, export_strokes, fx, grow, lerp3, output, pack, paint, save_logo, ss, tint)

IVORY, IVORY_LO = '#FFF8E8', '#E9D3C4'                # 字面：象牙珐琅
GOLD, GOLD_D, GOLD_H = '#E6BE7C', '#8A5A2B', '#FFF1CC'   # 金属：香槟金
NIGHT, NIGHT_HI = '#120C30', '#3A2A86'                # 主题：靛紫夜空
INK = '#070418'                                       # 阴影
ROSE, ROSE_H = '#FF6E5A', '#FFD9B8'                   # 点缀：星核的玫瑰橙


def shapes():
    strokes, info = E.build()
    by = lambda chs: [s.final for s in strokes if s.ch in chs and s.id != '道12']
    ties = P.tie_list()
    return dict(main=by('星穹铁'), dao=by('道'), series=by('崩坏'), rails=P.rails(), ties=[p for _, p in ties], train=P.train(), star=P.star(),
                dome=P.dome_outline(), fan=P.fan_letters(), ribs=P.ribs(), unlaid=P.unlaid(), small=P.small_text()), strokes, info


def metal(C, T, m, seed, y0, y1, k=1.0):
    """香槟金：天空带亮、地平线暗、地面带回亮，再加一道受光边"""
    t = np.clip((C.YY - y0) / (y1 - y0), 0, 1) + 0.10 * (T.fbm(60, seed) - 0.5)
    col = fx.ramp(t, [(0, '#FFF3D2'), (0.30, '#EBC784'), (0.52, '#A87439'), (0.60, '#C8944F'), (0.84, '#F3D59A'), (1, '#C79655')])
    col = tint(col, 1 + 0.10 * (T.fbm(5, seed + 1, 3) - 0.5) * k)
    col = paint(col, edge_light(m, C, -1.3, -1.8, 0.7) * 0.55, '#5E3415')
    return paint(col, edge_light(m, C, 1.1, 1.5, 0.45) * 0.95, '#FFFCEC')


def starfield(C, seed, dens, r=(0.5, 1.5)):
    rng = np.random.default_rng(seed)
    n = int(C.w * C.h * dens)
    img = np.zeros((C.H, C.W), np.float32)
    for _ in range(n):
        x, y = rng.random() * C.w * C.scale, rng.random() * C.h * C.scale
        q = r[0] + (r[1] - r[0]) * rng.random() ** 4
        cv2.circle(img, (int(x * 16), int(y * 16)), max(8, int(q * C.scale * 16)), float(0.25 + 0.75 * rng.random() ** 1.6), -1, cv2.LINE_AA, 4)
    return img


def flare(C, x, y, r, w=1.1):
    """十字星芒"""
    dx, dy = np.abs(C.XX - x), np.abs(C.YY - y)
    return np.exp(-dy / (r * 0.30) - (dx / w) ** 1.2 / (1 + dy * 0.004)) + np.exp(-dx / (r * 0.18) - (dy / w) ** 1.2)


def enamel(C, T, m, seed, y0, y1):
    """象牙珐琅：中间饱满、靠边略深，上半有一道柔光；厚笔画里阴刻一圈细金线"""
    s = C.scale
    d = din(m, s)
    t = np.clip((C.YY - y0) / (y1 - y0), 0, 1)
    col = fx.ramp(t + 0.10 * (T.fbm(120, seed) - 0.5), [(0, '#FFFDF6'), (0.45, IVORY), (0.78, '#F4E2D2'), (1, '#D9BFCB')])
    col = tint(col, 1 + 0.045 * (T.fbm(18, seed + 1) - 0.5) + 0.05 * (T.grain(seed + 2, 0.5) - 0.5))
    col = paint(col, np.exp(-d / 3.4) * 0.34, '#A9764A')                       # 珐琅靠近金边的地方积得深
    gloss = np.exp(-((C.YY - (y0 + (y1 - y0) * 0.20) + 22 * (T.fbm(260, seed + 3) - 0.5)) / ((y1 - y0) * 0.10)) ** 2)
    col = paint(col, gloss * 0.60, '#FFFFFF')
    thick = grow((d > 16.5).astype(np.float32), C.px(17.5))                   # 够厚的地方才刻线
    ln = np.clip(1.15 - np.abs(d - 11.2) / 1.15, 0, 1) * ss(0.35, 0.9, fx.blur(thick, C.px(4)))
    ln2 = np.clip(1.15 - np.abs(d - 12.7) / 0.9, 0, 1) * ss(0.35, 0.9, fx.blur(thick, C.px(4)))
    col = paint(col, ln2 * 0.65, '#FFFFFF')
    col = paint(col, ln * 0.88, '#B57F45')
    # 下沿映着夜空
    col = paint(col, ss(0.62, 1.05, t) * ss(0.45, 0.85, T.fbm(70, seed + 4, 4)) * 0.38, '#8E74C8')
    col = paint(col, edge_light(m, C, 1.3, 1.9, 0.5) * 0.85, '#FFFFFF')
    return np.clip(paint(col, edge_light(m, C, -1.2, -1.8, 0.8) * 0.35, '#7A4B3C'), 0, 1)


def render(scale, log=False):
    t0 = time.time()

    def tick(n):
        if log:
            print(f'  {time.time() - t0:5.1f}s {n}', flush=True)
    sh, strokes, info = shapes()
    C = Canvas(W, H, scale)
    T = Tex(C)
    s = C.scale
    R = lambda p: RM(C, p)
    layers = {}
    sx, sy = P.TRACK[-1]
    tick('形')

    # ------------------------------------------------------------ 底板：穹顶窗外的夜空
    m0 = R(sh['dome'])
    sd = dout(m0, s) - din(m0, s)
    low = ss(800, 1000, C.YY)                                                   # 下沿和左脚散成星尘，其余的边是干净的窗框
    left = ss(420, 150, C.XX) * ss(560, 800, C.YY)
    soft = np.clip(low + left * 0.8, 0, 1)
    rag = ((T.fbm(120, 11, 6) - 0.5) * 60 + (T.fbm(22, 12, 4) - 0.5) * 16) * soft
    dq = sd + rag + 12 * soft
    edge = ss(1.2, -1.2, dq)
    veil = np.exp(-np.clip(dq, 0, None) / (2 + 16 * soft)) * soft * 0.55        # 一层薄雾
    grit = ss(0.0, 0.10, np.exp(-np.clip(dq, 0, None) / 7) * 0.72 - T.grain(13, 0.6)) * soft
    rng = np.random.default_rng(77)                                             # 飞散的星尘：大小不一的亮点
    dustm = np.zeros_like(m0)
    for _ in range(2600):
        x, y = rng.uniform(40, W - 40), rng.uniform(560, H - 22)
        q = float(dq[min(C.H - 1, int(y * s)), min(C.W - 1, int(x * s))])
        if -6 < q < 80 and rng.random() < np.exp(-max(q, 0) / 24) * float(soft[min(C.H - 1, int(y * s)), min(C.W - 1, int(x * s))]):
            cv2.circle(dustm, (int(x * s * 16), int(y * s * 16)), int((0.7 + 2.3 * rng.random() ** 3) * s * 16), 1.0, -1, cv2.LINE_AA, 4)
    lim = ss(16, 40, C.YY) * ss(H - 14, H - 34, C.YY) * ss(16, 40, C.XX)
    a_plate = np.clip(np.maximum(np.maximum(edge, np.maximum(veil, grit * 0.9)), dustm), 0, 1) * lim
    rr = np.sqrt(((C.XX - CX) / P.AX) ** 2 + ((C.YY - P.YC) / P.BY) ** 2)
    v = np.clip((C.YY - 130) / 900, 0, 1)
    col = fx.ramp(v, [(0, '#191046'), (0.34, '#2C1F70'), (0.60, '#221659'), (1, '#0E0828')])
    n1, n2 = T.fbm(330, 14, 6), T.fbm(150, 15, 6)
    neb = ss(0.42, 0.95, n1 * 0.62 + n2 * 0.38 + 0.10 * np.exp(-((C.YY - 330) / 210) ** 2))
    col = paint(col, neb * 0.62, '#6A4FC6')
    col = paint(col, ss(0.62, 1.0, neb * (0.5 + 0.7 * T.fbm(80, 16, 5))) * 0.50, '#B08CF0')
    col = paint(col, ss(0.55, 1.0, T.fbm(240, 17, 5)) * 0.42, '#0B0626')
    col = paint(col, np.exp(-(((C.XX - sx) / 330) ** 2 + ((C.YY - sy) / 240) ** 2)) * 0.34, '#D0567A')     # 星核的光照亮近处的夜空
    shade = 1 - 0.38 * np.exp(-((C.YY - 690) / 210) ** 2)                       # 主字背后压暗
    col = tint(col, shade * (1 + 0.10 * (T.grain(18, 0.5) - 0.5)))
    st = np.maximum(starfield(C, 19, 0.0011, (0.45, 1.1)) * 0.62, starfield(C, 20, 0.00016, (0.9, 2.4)))
    col = paint(col, st * (0.45 + 0.7 * n2), '#F6EBFF')
    rim = np.clip(1 - np.abs(sd + 5.5) / 1.5, 0, 1) * (1 - soft)
    col = paint(col, rim * 0.85, GOLD)
    col = paint(col, np.clip(1 - np.abs(sd + 1.5) / 3.0, 0, 1) * (1 - soft) * 0.8, '#0A0522')
    col = paint(col, dustm * (1 - edge) * 0.55, '#A58BEA')
    layers['底板_穹顶夜空'] = fx.solid(a_plate * 0.992, np.clip(col, 0, 1))
    tick('底板')

    # ------------------------------------------------------------ 背景巨字：STAR RAIL，一格玻璃一个字母，字母是更亮的那片星云
    m = R([p for _, p in sh['fan']])
    g = np.clip((rr - P.R0) / (P.R1 - P.R0), 0, 1)
    c = fx.ramp(g, [(0, '#3E2F8E'), (0.55, '#6C59BE'), (1, '#9A86DE')])
    c = tint(c, 0.86 + 0.42 * (T.fbm(120, 21, 5) - 0.5) + 0.14 * (T.fbm(14, 22, 4) - 0.5))
    c = paint(c, starfield(C, 23, 0.0016, (0.5, 1.3)) * 0.8, '#FFFFFF')
    c = paint(c, np.exp(-(((C.XX - sx) / 250) ** 2 + ((C.YY - sy) / 190) ** 2)) * 0.45, '#FF9C86')
    c = paint(c, edge_light(m, C, 1.0, 1.3, 0.5) * 0.55, '#D9CCFF')
    layers['背景巨字_STAR_RAIL'] = fx.over(fx.solid(fx.blur(m, C.px(9)) * 0.30, '#8A72E8'), fx.solid(m * 0.88, np.clip(c, 0, 1)))

    # ------------------------------------------------------------ 细线：窗棂、星轨、底线
    small, ln = sh['small']
    m = R([sh['ribs']] + sh['unlaid'] + [ln])
    c = metal(C, T, m, 31, 150, 480, 0.5)
    c = paint(c, np.ones_like(m) * 0.35, GOLD)
    fade = 0.80 + 0.2 * np.clip(R(sh['unlaid'] + [ln]), 0, 1)
    layers['细线_窗棂与星点'] = fx.over(fx.solid(np.clip(fx.drop_shadow(m, C.px(1.5), C.px(2.5), C.px(2)) * 0.7, 0, 1), INK), fx.solid(m * fade, c))
    tick('窗')

    # ------------------------------------------------------------ 字的厚度、包边、投影（连同银轨）
    mb, ms, md = R(sh['main']), R(sh['series']), R(sh['dao'])
    mr = R(sh['rails'] + sh['ties'])
    mt = np.clip(np.maximum(np.maximum(mb, md), ms), 0, 1)
    big = np.maximum(mb, md)
    gold = np.maximum(grow(big, C.px(4.2)), grow(ms, C.px(2.4)))
    ext = np.zeros_like(mt)
    n = max(6, int(8 * s))
    for i in range(1, n + 1):
        ext = np.maximum(ext, fx.shift(gold, C.px(6.5) * i / n, C.px(10) * i / n))
    keep = np.clip(fx.blur(grow(np.maximum(gold, ext), C.px(4.5)), C.px(1.2)), 0, 1)
    shadow = np.clip(fx.blur(fx.shift(np.maximum(gold, mr), C.px(12), C.px(20)), C.px(14)) * 0.9 + fx.blur(gold, C.px(30)) * 0.45, 0, 1)
    L = fx.solid(shadow, INK)
    L = fx.over(L, fx.solid(keep * 0.95, '#0B0626'))
    side = fx.ramp(np.clip((C.YY - 420) / 500, 0, 1), [(0, '#6B4AB0'), (0.5, '#3E2A84'), (1, '#251757')])
    L = fx.over(L, fx.solid(np.clip(ext - gold, 0, 1), side))
    gc = metal(C, T, gold, 41, 400, 930)
    gc = lerp3(gc, metal(C, T, gold, 42, 215, 370), grow(ms, C.px(6)))
    L = fx.over(L, fx.solid(gold, np.clip(gc, 0, 1)))
    layers['字_厚度与金边'] = L
    tick('厚度')

    # ------------------------------------------------------------ 字面
    layers['字_星穹铁'] = fx.solid(mb, enamel(C, T, mb, 51, 420, 925))
    layers['签名字_道'] = fx.solid(md, enamel(C, T, md, 51, 420, 925))
    ca = fx.ramp(np.clip((C.YY - 220) / 150, 0, 1), [(0, '#FFFFFF'), (0.5, IVORY), (1, '#EAD3CE')])
    ca = paint(ca, edge_light(ms, C, -0.8, -1.1, 0.4) * 0.35, '#7A4B3C')
    layers['系列名_崩坏'] = fx.solid(ms, ca)
    tick('字面')

    # ------------------------------------------------------------ 高潮：银轨
    mrl, mti = R(sh['rails']), R(sh['ties'])
    # 沿轨道的位置（近 0 → 星 1），用来由象牙亮色过渡到金、再到星光
    tr = P.TRACK
    lowres = 6.0 / s if s > 0.5 else 8.0
    gx, gy = np.meshgrid(np.arange(0, W, 8.0), np.arange(0, H, 8.0))
    from scipy.spatial import cKDTree
    _, ix = cKDTree(tr).query(np.stack([gx.ravel(), gy.ravel()], 1))
    pos = (ix.reshape(gx.shape) / (len(tr) - 1)).astype(np.float32)
    pos = cv2.resize(pos, (C.W, C.H), interpolation=cv2.INTER_LINEAR)
    rc = fx.ramp(pos, [(0, '#FFF6E0'), (0.17, '#FFEFCF'), (0.32, '#F0CE90'), (0.62, '#E9C080'), (0.86, '#FFE2B8'), (0.97, '#FFFFFF')])
    rc = tint(rc, 0.90 + 0.30 * (T.fbm(40, 61, 4) - 0.5) + 0.20 * np.cos((C.XX * 0.6 - C.YY) / 90))
    rc = paint(rc, edge_light(mrl, C, 1.0, 1.4, 0.4) * 0.9, '#FFFFFF')
    rc = paint(rc, edge_light(mrl, C, -1.1, -1.6, 0.6) * 0.6, '#6A3E1C')
    tc = fx.ramp(pos, [(0, '#F1DDBB'), (0.17, '#DDB984'), (0.32, '#B98548'), (0.70, '#A9743C'), (0.95, '#FFE8C8')])
    tc = paint(tc, edge_light(mti, C, 0.9, 1.2, 0.4) * 0.7, '#FFF0CF')
    out = np.clip(fx.blur(grow(mr, C.px(4.4)), C.px(0.9)), 0, 1)
    inner = P.at(np.linspace(0, P.LEN, 400))
    bed = R([P.rail_band(0, P.LEN, -0.5, 0.5)])
    L = fx.solid(np.clip(fx.blur(fx.shift(mr, C.px(5), C.px(9)), C.px(7)) * 0.55, 0, 1), INK)
    L = fx.over(L, fx.solid(np.clip(np.maximum(out, grow(bed, C.px(1.5))) * 0.96, 0, 1), '#0B0626'))
    L = fx.over(L, fx.solid(mti, np.clip(tc, 0, 1)))
    L = fx.over(L, fx.solid(mrl, np.clip(rc, 0, 1)))
    layers['高潮_银轨'] = L
    tick('银轨')

    # ------------------------------------------------------------ 主体元素：列车
    t = sh['train']
    mbd, mw, mgl, mdk = R(t['body']), R(t['wheels']), R(t['glass']), R(t['dark'])
    whole = np.maximum(mbd, mw)
    _, hv = P.train_uv(C)
    c = fx.ramp(np.clip(hv / 80, 0, 1) + 0.06 * (T.fbm(30, 71) - 0.5), [(0.12, '#7A4A22'), (0.34, '#C08C48'), (0.50, '#8E5A2A'), (0.58, '#E8BE78'), (0.80, '#FFE9B8'), (0.98, '#FFF9E6')])
    c = paint(c, edge_light(mbd, C, 1.0, 1.4, 0.4) * 0.95, '#FFFFFF')
    c = paint(c, edge_light(mbd, C, -1.0, -1.5, 0.6) * 0.5, '#4E2A18')
    c = paint(c, mdk * 0.9, '#4A2A5A')
    c = paint(c, mgl, '#3A1E46')
    gl = R(sh['train']['glass'])
    c = paint(c, ss(0.55, 1.0, fx.blur(gl, C.px(0.7))) * 1.0, '#FFF3C8')
    cw = metal(C, T, mw, 72, 90, 150, 1.0) * 0.86
    L = fx.solid(np.clip(fx.blur(grow(whole, C.px(4.2)), C.px(0.9)), 0, 1) * 0.97, '#0B0626')
    L = fx.over(L, fx.solid(mw, np.clip(cw, 0, 1)))
    L = fx.over(L, fx.solid(mbd, np.clip(c, 0, 1)))
    L = fx.over(L, fx.solid(np.clip(fx.blur(gl, C.px(5)) * 0.42, 0, 1) * grow(whole, C.px(3)), '#FFD890'))
    lx, ly = t['lamp']
    layers['主体元素_列车'] = L
    tick('列车')

    # ------------------------------------------------------------ 英文小字
    m = R(small)
    layers['英文小字_HONKAI_STAR_RAIL'] = fx.over(fx.solid(np.clip(fx.blur(grow(m, C.px(2.4)), C.px(2)) * 0.8, 0, 1), INK), fx.solid(m, metal(C, T, m, 81, 955, 996, 0.4)))

    # ------------------------------------------------------------ 点缀扩散：星核的玫瑰橙从星往下渗进「星」的字面，越远越稀，碎成小星
    face = np.clip(mb + ms, 0, 1)
    dd = np.sqrt((C.XX - sx) ** 2 + ((C.YY - sy) * 1.05) ** 2)
    nz = T.fbm(60, 91, 5)
    dens = np.clip(np.exp(-dd / 150) * 1.35 * (0.45 + 1.1 * nz), 0, 1)
    wash = ss(0.16, 0.85, dens) * 0.92
    rng = np.random.default_rng(5)
    pts = []
    from kit import star4
    for i in range(210):
        r = rng.exponential(120) + 60
        a = np.radians(rng.uniform(15, 120))
        x, y = sx + r * np.cos(a), sy + r * np.sin(a)
        z = rng.uniform(1.6, 5.2) * max(0.45, 1 - r / 620)
        pts.append(star4(x, y, z * 1.6, z * 1.15, 0.2))
    mg = R(pts)
    amt = np.clip(np.maximum(wash, mg * 0.95), 0, 1) * face
    yc = fx.ramp(np.clip(dens * 1.2, 0, 1), [(0, '#F2A07C'), (0.5, ROSE), (1, '#FF8A66')])
    L = fx.solid(amt * 0.94, yc)
    # 车头灯在前方轨道上照出来的那一段
    ds = np.sqrt((C.XX - lx + 26) ** 2 + (C.YY - ly - 8) ** 2)
    L = fx.over(L, fx.solid(np.clip(np.exp(-ds / 26) * 0.75, 0, 1) * np.clip(mr + out, 0, 1), ROSE))
    layers['点缀扩散_星核的光'] = L

    # ------------------------------------------------------------ 星芒与高光
    a, b = sh['star']
    m1, m2 = R(a), R(b)
    L = fx.solid(np.clip(np.exp(-dd / 46) * 0.62 + fx.blur(m1, C.px(16)) * 0.55, 0, 1) * np.clip(ss(300, 40, dd), 0, 1), ROSE)
    core = np.exp(-dd / 24)
    sc = fx.ramp(np.clip(dd / 120, 0, 1), [(0, '#FFFFFF'), (0.20, '#FFF6E4'), (0.55, '#FFD8B0'), (1, '#FFB08A')])
    L = fx.over(L, fx.solid(np.maximum(m1, m2), sc))
    L = fx.over(L, fx.solid(np.clip(core, 0, 1), '#FFFFFF'))
    # 车头灯
    dl = np.sqrt((C.XX - lx) ** 2 + (C.YY - ly) ** 2)
    L = fx.over(L, fx.solid(np.clip(np.exp(-dl / 9) * 1.1, 0, 1), ROSE_H))
    L = fx.over(L, fx.solid(np.clip(np.exp(-dl / 26) * 0.55, 0, 1), ROSE))
    # 几处笔尖上的星芒；列车后面拖出来的星尘
    hi = np.zeros_like(mt)
    for x, y, r in ((625, 446, 30), (1147, 476, 26), (1437, 450, 22), (1938, 440, 28), (2093, 542, 20), (1310, 232, 14)):
        hi += flare(C, x, y, r) * 0.9
    tail, rng = [], np.random.default_rng(9)
    for i in range(150):
        q = P.T_NOSE - 800 - rng.exponential(210)
        if q < 700:
            continue
        o = P.at(q) + P.nrm(q) * (P.GAUGE(q) * 0.7 + rng.exponential(17) + 3)
        z = rng.uniform(1.2, 4.6) * (0.5 + 0.5 * np.exp(-(P.T_NOSE - 800 - q) / 300))
        tail.append(star4(o[0], o[1], z * 1.5, z, 0.2))
    mtail = R(tail)
    L = fx.over(L, fx.solid(np.clip(mtail + fx.blur(mtail, C.px(4)) * 0.6, 0, 1), GOLD_H))
    L = fx.over(L, fx.solid(np.clip(hi, 0, 1), '#FFFFFF'))
    layers['星芒与高光'] = L
    tick('完成')
    return C, layers, dict(strokes=strokes, info=info, sh=sh)


TONES = {'底板_穹顶夜空': 0.14, '背景巨字_STAR_RAIL': 0.33, '细线_窗棂与星点': 0.56, '字_厚度与金边': 0.0, '字_星穹铁': 1.0, '签名字_道': 1.0, '系列名_崩坏': 1.0,
         '高潮_银轨': 0.86, '主体元素_列车': 0.86, '英文小字_HONKAI_STAR_RAIL': 0.86, '点缀扩散_星核的光': 1.0, '星芒与高光': 1.0}
READ = ['字_星穹铁', '签名字_道', '系列名_崩坏', '高潮_银轨']


def check(layers, out):
    full = output.composite(layers)
    output.save_png(out + 'final.png', full, bg='#6E7276')
    output.check_sheet(layers, out + '检查图.png', read=READ, bg='#808080')
    return full


def meta(D):
    """网页和展示片要的矢量数据"""
    sh = D['sh']
    st = export_strokes(D['strokes'])
    for q in st:
        q['layer'] = '高潮_银轨' if q['id'] == '道12' else {'道': '签名字_道', '崩': '系列名_崩坏', '坏': '系列名_崩坏'}.get(q['ch'], '字_星穹铁')
    s_ = np.append(np.arange(0, P.LEN, 10.0), P.LEN)
    c, n, g = P.at(s_), P.nrm(s_), P.GAUGE(s_)
    r2 = lambda a: [round(float(v), 2) for v in np.ravel(a)]
    loc = P.train_local()
    return {
        'key': 'starrail', 'size': [W, H], 'strokes': st,
        'track': {'s': r2(s_), 'c': r2(c), 'n': [round(float(v), 4) for v in n.ravel()], 'g': r2(g), 'ties': [round(float(q), 2) for q, _ in P.tie_list()], 'len': round(float(P.LEN), 2), 'nose': round(float(P.T_NOSE), 2)},
        'train': {k: pack(v, 0.1) for k, v in loc.items() if k != 'length'},
        'shapes': {'dome': pack(sh['dome'], 0.4), 'fan': [[c_, pack(p, 0.3)] for c_, p in sh['fan']], 'ribs': pack(sh['ribs'], 0.3), 'star': pack(sh['star'][0]), 'star2': pack(sh['star'][1])},
        'ell': [CX, P.YC, P.AX, P.BY], 'panes': [[c_, round(a0, 3), round(a1, 3)] for c_, a0, a1 in P.pane_angles()], 'rr': [P.R0, P.R1],
        'chars': {ch: [round(v, 2) for v in b] for ch, b in D['info']['boxes'].items()},
        'rails': [round(BASEY - v * E.K, 2) for v in (E.L1, E.L2, E.L3, E.L0)],
    }


if __name__ == '__main__':
    a = sys.argv[1] if len(sys.argv) > 1 else '0.68'
    if a == 'final':
        Tex.prefetch(render)
    C, layers, D = render(1.9 if a == 'final' else float(a), log=True)
    if a == 'final':
        save_logo(layers, '星穹铁道', TONES, 'starrail', meta(D))
    else:
        check(layers, 'scratch/starrail/')
