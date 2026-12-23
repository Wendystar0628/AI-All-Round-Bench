"""终末地 · 上色、材质、分层。
    python src/endfield.py [scale] [out]     scale 是每个版面单位几个像素；给 final 出交付图（4400 宽）"""
import sys
import time

import numpy as np

import endfield_glyphs as E
import endfield_parts as P
from endfield_glyphs import BASE, BEAM, CX, H, PILE, TIP, W
from kit import (Canvas, G, Tex, din, dout, edge_light, export_strokes, fx, grow, lerp3, output, pack, paint, save_logo, ss, tint)

# 颜色角色
FACE, FACE_LO = '#F3F1E8', '#CFCDC0'      # 字面：旧白漆
STEEL, STEEL_D = '#7C827E', '#2A2F2D'     # 金属：漆掉了露出来的钢
ROCK = '#262A29'                          # 主题：玄武岩灰
INK = '#070908'                           # 阴影
YEL, YEL_D, YEL_H = '#FFD20A', '#C98A00', '#FFF0A0'    # 点缀：工程黄


def shapes():
    strokes, seams, sseams, bands, info = E.build()
    cut = [E.seam_path(s) for s in seams]
    scut = [E.seam_path(s) for s in sseams]
    by = {s.id: s for s in strokes}
    main = [s for s in strokes if s.group == 'main']
    pick = lambda ch: [s.final for s in main if s.ch == ch and s.id != '末3']
    sh = {
        '终': G.diff(G.union(pick('终')), cut), '地': G.diff(G.union(pick('地')), cut), '末': G.diff(G.union(pick('末')), cut, G.rect(CX - PILE / 2 - E.GAP, 0, CX + PILE / 2 + E.GAP, H)),
        '桩': by['末3'].final,
        '系列': G.diff(G.union([s.final for s in strokes if s.group == 'series']), scut),
        'bands': G.union([b['path'] for b in bands]),
        'terr': P.terraces(), 'en': P.endfield(), 'derrick': P.derrick(), 'beacon': P.beacon(), 'wires': P.wires(), 'ground': P.ground(), 'datum': P.datum(),
    }
    sh['small'], sh['pm'] = P.small_text()
    sh['bands'] = G.diff(sh['bands'], cut)
    return sh, strokes, seams, sseams, bands, info


def steel_paint(C, T, m, hi, lo, seed, chip=1.0, y0=300, y1=830):
    """旧漆：上亮下灰的漆面，边角磕掉露出钢，斜的划痕，下沿挂灰"""
    s = C.scale
    d = din(m, s)
    t = np.clip((C.YY - y0) / (y1 - y0), 0, 1)
    col = fx.ramp(t * 0.85 + 0.15 * T.fbm(90, seed), [(0, hi), (0.55, fx.mix(fx.rgb(hi), fx.rgb(lo), 0.35)), (1, lo)])
    mott = T.fbm(38, seed + 1) - 0.5
    col = tint(col, 1 + 0.10 * mott + 0.05 * (T.grain(seed + 2, 0.5) - 0.5))
    # 灰尘从下沿往上积
    dust = ss(0.45, 1.0, t) * ss(0.35, 0.8, T.fbm(60, seed + 3, aniso=(0.6, 1.6)))
    col = paint(col, dust * 0.30, '#8F8A74')
    # 磕漆：贴边、成片，深色漆层边 + 露出的钢
    n = T.fbm(34, seed + 4, 4) * 0.60 + T.fbm(6, seed + 5, 3) * 0.40
    big = ss(0.52, 0.86, T.fbm(150, seed + 10, 2))                       # 大范围上有的地方磕得多，有的地方完好
    w = np.clip((n - 0.60 + 0.07 * big) * 40, 0, 6.5) * chip
    ch = ss(-0.35, 0.35, w - d) * (w > 0.05)
    spot = ss(0.0, 0.03, T.fbm(13, seed + 6, 5) * 0.70 + T.fbm(3.6, seed + 7, 2) * 0.30 - (0.868 - 0.05 * big * chip))
    ch = np.maximum(ch, spot)
    rim = np.clip(fx.blur(ch, C.px(0.9)) * 1.5, 0, 1) * (1 - ch)
    st = tint(np.broadcast_to(fx.rgb(STEEL), col.shape), 0.62 + 0.62 * T.fbm(9, seed + 8, 3))
    col = lerp3(paint(col, rim * 0.42, '#3B3F3A'), st, ch)
    return col, ch


def scratches(C, seed, dens, ang, L=(30, 190), w=0.8):
    """划痕：按版面单位给密度和长度，成品和小图看上去一样"""
    s = C.scale
    rng = np.random.default_rng(seed)
    import cv2
    img = np.zeros((C.H, C.W), np.float32)
    n = int(C.w * C.h * dens)
    a = np.radians(ang)
    for _ in range(n):
        x, y, l = rng.random() * C.w, rng.random() * C.h, rng.uniform(*L)
        a1 = a + rng.normal(0, 0.05)
        p, q = ((x + C.ox * 0) * s, y * s), ((x + np.cos(a1) * l) * s, (y + np.sin(a1) * l) * s)
        cv2.line(img, (int(p[0] * 16), int(p[1] * 16)), (int(q[0] * 16), int(q[1] * 16)), float(rng.uniform(.35, 1)), max(1, int(round(w * s))), cv2.LINE_AA, 4)
    return img


def lit(C, col, m, k=1.0):
    """左上受光：亮边一道，右下暗边一道"""
    hl = edge_light(m, C, 1.7, 2.2, 0.55)
    sh = edge_light(m, C, -2.0, -2.8, 0.9)
    col = paint(col, sh * 0.42 * k, '#23261F')
    return paint(col, hl * 0.85 * k, '#FFFFFF')


def render(scale, log=False):
    t0 = time.time()

    def tick(n):
        if log:
            print(f'  {time.time() - t0:5.1f}s {n}', flush=True)
    sh, strokes, seams, sseams, bands, info = shapes()
    C = Canvas(W, H, scale)
    T = Tex(C)
    R = C.R
    s = C.scale
    layers = {}
    tick('形')

    # ------------------------------------------------------------ 底板：叠层板切出来的矿坑沙盘
    ter = sh['terr']
    m0 = R(ter[0])
    sd = dout(m0, s) - din(m0, s)
    big = ss(0.42, 0.72, T.fbm(210, 20, 2))                              # 外缘：板材的直边，有几处被风蚀出缺口，缺口外掉一点渣
    bite = ss(0.52, 0.80, T.fbm(40, 21, 4)) * 17 * big
    rag = bite + T.fbm(4, 22, 3) * 2.6 - 1.4
    edge = ss(1.2, -1.2, sd + rag)
    dust0 = np.exp(-np.clip(sd, 0, 200) / (7 + 24 * big))
    spray = ss(0.0, 0.10, dust0 * 0.95 - T.grain(23, 0.7) * 0.92) * (sd > -3) * ss(70, 30, sd)
    a_plate = np.clip(np.maximum(edge, spray * 0.92), 0, 1)
    glow = np.exp(-(((C.XX - CX) / 330) ** 2 + ((C.YY - (TIP - 60)) / 175) ** 2))
    col = np.ones((C.H, C.W, 3), np.float32) * fx.rgb('#343938')
    n1, n2, gr = T.fbm(120, 24), T.fbm(16, 25, 4), T.grain(26, 0.45)
    for i, p in enumerate(ter):
        m = R(p) if i else np.ones_like(m0)
        t = i / (len(ter) - 1)
        c = fx.mix(fx.rgb('#3A403E'), fx.rgb('#121514'), t ** 0.62)
        lay = tint(np.broadcast_to(c.astype(np.float32), (C.H, C.W, 3)), 1 + 0.34 * (n1 - 0.5) + 0.16 * (n2 - 0.5) + 0.10 * (gr - 0.5))
        if i:
            drop = edge_light(m, C, 9, 13, 8) * 0.80                 # 上一层板投下来的影子
            lay = tint(lay, 1 - drop)
            face = edge_light(m, C, -2.4, -3.2, 0.5)                 # 朝光的断面
            lay = paint(lay, face * (0.55 - 0.15 * t), '#929A93')
            col = lerp3(col, lay, m)
        else:
            col = lay
    col = paint(col, glow * 0.20, YEL_D)
    sc = scratches(C, 31, 0.00016, -45, (40, 260), 0.7) + scratches(C, 32, 0.00010, 0, (30, 160), 0.7)
    col = paint(col, sc * 0.10, '#C9CEC6')
    rimo = np.clip(1 - np.abs(sd + rag + 3.2) / 2.2, 0, 1) * edge
    col = paint(col, rimo * 0.26, '#A9AFA6')
    layers['底板_矿坑台地'] = fx.solid(a_plate * 0.985, np.clip(col, 0, 1))
    tick('底板')

    # ------------------------------------------------------------ 等高线：从落点荡开，越近越黄
    line = np.zeros_like(m0)
    for i, p in enumerate(ter[1:], 1):
        line = np.maximum(line, R(G.diff(p, G.offset(p, -2.2, 'bevel'))) * (0.35 + 0.65 * i / len(ter)))
    dist = np.sqrt(((C.XX - CX) / 1.35) ** 2 + (C.YY - (TIP - 20)) ** 2)
    near = np.exp(-dist / 210)
    lc = fx.mix(fx.rgb('#8D948D'), fx.rgb(YEL), np.clip(near * 1.7, 0, 1)[..., None])
    layers['细线_等高线'] = fx.solid(line * np.clip(0.42 + near * 1.0, 0, 1) * a_plate, lc)

    # ------------------------------------------------------------ 背景巨字 ENDFIELD
    m = R(G.union([p for _, p in sh['en']]))
    wear = 1 - ss(0.0, 0.08, T.fbm(20, 41, 5) - 0.78) * 0.7
    c = fx.ramp(np.clip((C.YY - P.EN_TOP) / (P.EN_BOT - P.EN_TOP), 0, 1), [(0, '#4B524F'), (0.45, '#666E69'), (1, '#525955')])
    c = c * (1 + 0.14 * (T.fbm(30, 42) - 0.5) + 0.08 * (gr - 0.5))[..., None]
    c = paint(c, edge_light(m, C, 1.4, 1.8, 0.5) * 0.45, '#A7AEA6')
    c = paint(c, np.exp(-np.abs(C.XX - CX) / 90) * 0.35, YEL_D)
    layers['背景巨字_ENDFIELD'] = fx.over(fx.solid(fx.drop_shadow(m, C.px(3), C.px(5), C.px(4)) * 0.5, INK), fx.solid(m * wear * 0.96, np.clip(c, 0, 1)))
    tick('巨字')

    # ------------------------------------------------------------ 主体元素：塔架（和字同一层漆）
    m = R(sh['derrick'])
    col, _ = steel_paint(C, T, m, '#E9E7DD', '#BDBCB0', 51, 0.8, 60, 330)
    col = lit(C, col, m, 0.8)
    L = fx.over(fx.solid(np.clip(fx.drop_shadow(m, C.px(4), C.px(6), C.px(4)) * 0.6 + fx.blur(grow(m, C.px(3.4)), C.px(0.8)) * 0.92, 0, 1), INK), fx.solid(m, np.clip(col, 0, 1)))
    mb = R(sh['beacon'])
    halo = fx.blur(mb, C.px(9)) * 1.3 + fx.blur(mb, C.px(26)) * 1.3
    L = fx.over(L, fx.solid(np.clip(halo, 0, 0.8) * 0.9, YEL))
    L = fx.over(L, fx.solid(mb, fx.mix(fx.rgb(YEL), fx.rgb('#FFFBE0'), edge_light(mb, C, 3, 3, 3)[..., None])))
    layers['主体元素_塔架'] = L

    # ------------------------------------------------------------ 细线：梁的延伸线、拉索、地面线、标高
    m = R(G.union(sh['wires'], sh['ground'], sh['datum'], sh['pm']))
    c = np.ones((C.H, C.W, 3), np.float32) * fx.rgb('#D4D4C9')
    c = c * (1 + 0.14 * (T.fbm(40, 61) - 0.5))[..., None]
    c = paint(c, R(G.union(sh['datum'], sh['pm'])), YEL)
    layers['细线_延伸线与标高'] = fx.over(fx.solid(fx.drop_shadow(m, C.px(3), C.px(4), C.px(3)) * 0.6, INK), fx.solid(m * (1 - 0.6 * ss(0.62, 0.74, T.fbm(14, 62, 3)) * (1 - R(G.union(sh['datum'], sh['pm'])))), c))
    tick('塔架与细线')

    # ------------------------------------------------------------ 字的厚度和投影
    txt = G.union(sh['终'], sh['地'], sh['末'], sh['桩'], sh['系列'])
    small = sh['系列']
    big = G.union(sh['终'], sh['地'], sh['末'], sh['桩'])
    mt = R(txt)
    ext = np.zeros_like(mt)
    n = max(6, int(9 * s))
    mbg, msm = R(big), R(small)
    for i in range(1, n + 1):
        ext = np.maximum(ext, fx.shift(mbg, C.px(7) * i / n, C.px(10) * i / n))
        if i <= n // 2:
            ext = np.maximum(ext, fx.shift(msm, C.px(7) * i / n, C.px(10) * i / n))
    keep = np.clip(fx.blur(grow(mt, C.px(3.2)), C.px(0.8)), 0, 1)
    shade = np.clip(fx.blur(fx.shift(mt, C.px(12), C.px(20)), C.px(11)) * 0.85 + fx.blur(mt, C.px(26)) * 0.42, 0, 1)
    L = fx.solid(shade, INK)
    L = fx.over(L, fx.solid(keep * 0.92, INK))
    side = fx.rgb('#3C423F') * (0.75 + 0.6 * T.fbm(30, 71))[..., None]
    side = paint(side, edge_light(ext, C, -1.2, -1.6, 0.4) * 0.8, '#79817B')
    L = fx.over(L, fx.solid(np.clip(ext - mt, 0, 1), np.clip(side, 0, 1)))
    layers['字_厚度与投影'] = L
    tick('厚度投影')

    # ------------------------------------------------------------ 字面
    def face(path, seed, chip=1.0, y0=300, y1=830):
        m = R(path)
        col, _ = steel_paint(C, T, m, FACE, FACE_LO, seed, chip, y0, y1)
        col = paint(col, scratches(C, seed + 9, 0.00022, -45, (18, 120), 0.6) * 0.30, '#77786C')
        return m, np.clip(lit(C, col, m), 0, 1)
    m1, c1 = face(G.union(sh['终'], sh['地']), 81)
    mb = R(sh['bands'])
    yb = fx.rgb(YEL) * (0.92 + 0.16 * T.fbm(20, 83))[..., None]
    c1 = c1 * (1 - mb[..., None]) + np.clip(yb, 0, 1) * mb[..., None]
    layers['字_终地'] = fx.solid(m1, c1)
    m2, c2 = face(sh['末'], 91)
    layers['签名字_末'] = fx.solid(m2, c2)
    m3, c3 = face(sh['系列'], 95, 0.35, 200, 302)
    layers['系列名_明日方舟'] = fx.solid(m3, c3)
    tick('字面')

    # ------------------------------------------------------------ 高潮：桩
    m = R(sh['桩'])
    body = R(G.rect(CX - 60, 284, CX + 60, BASE - 4)) * m
    auger = R(G.rect(CX - 70, BASE + 20, CX + 70, TIP + 5)) * m
    col, chp = steel_paint(C, T, m, '#FFD71C', '#EDB000', 101, 0.9, 260, 830)
    u = np.clip((C.XX - CX) / (PILE / 2), -1, 1)
    cyl = np.clip(np.cos((u + 0.30) * 1.35), 0, 1)                             # 圆桩：左侧受光
    col = col * (0.70 + 0.36 * cyl)[..., None]
    col = paint(col, body * np.exp(-((u + 0.42) / 0.10) ** 2) * 0.55, '#FFF6C4')
    collar = R(G.union(G.rect(CX - 60, 254, CX + 60, 285), G.rect(CX - 60, BASE - 5, CX + 60, BASE + 21), G.rect(CX - 30, 110, CX + 30, 256))) * m
    st = fx.ramp(np.clip((u + 1) / 2, 0, 1), [(0, '#8E958F'), (0.24, '#E8EAE4'), (0.5, '#8B928C'), (1, '#3A403D')]) * (0.86 + 0.3 * T.fbm(12, 103, 3))[..., None]
    col = lerp3(col, st, collar)
    st2 = fx.ramp(np.clip(((C.XX - CX) / 58 + 1) / 2, 0, 1), [(0, '#9AA19B'), (0.3, '#F2F3EE'), (0.55, '#A3AAA3'), (1, '#4A504C')])
    hot = ss(BASE + 60, TIP - 6, C.YY)
    st2 = paint(st2, hot * 0.92, YEL)
    col = lerp3(col, st2, auger)
    rings = np.zeros_like(m)
    for y in (420, 596, 760):                                                    # 桩身刻度环
        rings = np.maximum(rings, R(G.rect(CX - 50, y, CX + 50, y + 5)))
    col = paint(col, rings * body * 0.75, '#5A4200')
    col = np.clip(lit(C, col, m, 0.8), 0, 1)
    gl = np.exp(-(((C.XX - CX) / 95) ** 2 + ((C.YY - (TIP - 26)) / 80) ** 2)) * 0.62
    g2 = fx.blur(R(G.rect(CX - 39, 284, CX + 39, BASE)), C.px(20)) * 0.30
    L = fx.solid(np.clip(gl + g2, 0, 0.8) * np.clip(fx.blur(edge, C.px(9)) * 2 - 1, 0, 1), YEL)
    layers['高潮_桩'] = fx.over(L * (1 - np.clip(m1 + m2, 0, 1))[..., None], fx.solid(m, col))
    tick('桩')

    # ------------------------------------------------------------ 点缀扩散：喷桩时过喷到旁边构件上的黄漆，颗粒越远越稀
    face_m = np.clip(m1 + m2, 0, 1)
    dx = np.abs(C.XX - CX) - PILE / 2
    low = ss(300, 820, C.YY)
    att = np.exp(-np.clip(dx, 0, None) / (30 + 26 * low)) * (0.55 + 0.42 * low)
    nz = T.fbm(46, 111, 5)
    dens = np.clip(att * (0.35 + 1.25 * nz) - 0.05, 0, 1)
    g1, g2 = T.grain(112, 0.55), T.grain(113, 1.5)
    dots = ss(0.0, 0.10, dens - g1 * 0.9 + 0.10) * 0.9 + ss(0.0, 0.06, dens * 0.55 - np.clip(g2 - 0.12, 0, 1)) * 0.9
    wash = ss(0.35, 0.95, dens) * 0.92
    amt = np.clip(np.maximum(dots * ss(0.04, 0.5, dens), wash), 0, 1) * face_m
    yc = fx.ramp(np.clip(dens, 0, 1), [(0, '#E0A400'), (0.6, YEL), (1, '#FFDC3A')])
    layers['点缀扩散_过喷的黄'] = fx.solid(amt, yc)

    # ------------------------------------------------------------ 英文小字
    m = R(sh['small'])
    layers['英文小字_ARKNIGHTS'] = fx.over(fx.solid(np.clip(fx.blur(grow(m, C.px(2.5)), C.px(2)) * 0.85, 0, 1), INK), fx.solid(m, np.clip(fx.rgb('#E4E3D8') * (1 + 0.10 * (T.fbm(20, 121) - 0.5))[..., None], 0, 1)))

    # ------------------------------------------------------------ 高光与碎屑：落桩那一下崩起来的方碎片
    rng = np.random.default_rng(7)
    ps, py = [], []
    for i in range(120):
        sg = rng.choice((-1, 1))
        r = rng.exponential(125) + 58
        ang = np.radians(rng.uniform(4, 58))
        x, y = CX + sg * r * np.cos(ang) * 1.25, BASE + 2 - r * np.sin(ang) * 0.62
        z = rng.uniform(1.6, 6.4) * (1 if r < 300 else 0.6)
        q = G.ngon(x, y, z, 4, 45 if rng.random() < 0.6 else 0)
        (py if rng.random() < 0.55 else ps).append(q)
    mp, my = R(G.union(ps)), R(G.union(py))
    clear = 1 - np.clip(grow(mt, C.px(1.5)), 0, 1)
    dustc = np.exp(-(((C.XX - CX) / 330) ** 2 + ((C.YY - (BASE + 2)) / 30) ** 2)) * ss(0.25, 0.8, T.fbm(48, 131, 5, aniso=(2.2, 0.8))) * 0.42
    L = fx.solid(dustc * (1 - mt * 0.72), '#CFC59A')
    L = fx.over(L, fx.solid(mp * clear, '#EDEBDD'))
    L = fx.over(L, fx.solid(np.clip(my * clear + fx.blur(my, C.px(5)) * 0.8 * clear, 0, 1), YEL))
    corner = np.zeros_like(m)
    for (x, y, k) in ((806, 318, 1.0), (1394, 318, 0.75), (1414 + 278, 360, 0.8), (360, 432, 0.8)):
        corner += np.exp(-np.abs(C.XX - x) / (15 * k) - np.abs(C.YY - y) / 1.3) * 0.95 * k + np.exp(-np.abs(C.YY - y) / (15 * k) - np.abs(C.XX - x) / 1.3) * 0.95 * k
    L = fx.over(L, fx.solid(np.clip(corner, 0, 1), '#FFFFFF'))
    layers['高光与碎屑'] = L
    tick('完成')
    return C, layers, dict(strokes=strokes, seams=seams, sseams=sseams, bands=bands, info=info, sh=sh)


TONES = {'底板_矿坑台地': 0.13, '细线_等高线': 0.42, '背景巨字_ENDFIELD': 0.34, '主体元素_塔架': 0.80, '细线_延伸线与标高': 0.72, '字_厚度与投影': 0.0,
         '字_终地': 1.0, '签名字_末': 1.0, '系列名_明日方舟': 1.0, '高潮_桩': 1.0, '点缀扩散_过喷的黄': 1.0, '英文小字_ARKNIGHTS': 0.9, '高光与碎屑': 0.9}
READ = ['字_终地', '签名字_末', '系列名_明日方舟', '高潮_桩']


def check(layers, out):
    full = output.composite(layers)
    output.save_png(out + 'final.png', full, bg='#6E7276')
    output.check_sheet(layers, out + '检查图.png', read=READ, bg='#808080')
    return full


LAYER_OF = {'终': '字_终地', '地': '字_终地', '末': '签名字_末'}


def meta(D):
    """网页和展示片要的矢量数据"""
    sh = D['sh']
    st = export_strokes(D['strokes'])
    for q in st:
        q['layer'] = '高潮_桩' if q['id'] == '末3' else LAYER_OF.get(q['ch'], '系列名_明日方舟')
    sm = lambda ss_: [[round(v, 2) for v in (*a, *b, w)] for a, b, w in ss_]
    return {
        'key': 'endfield', 'size': [W, H], 'strokes': st, 'seams': sm(D['seams']), 'seams2': sm(D['sseams']),
        'bands': [{'id': b['id'], 'poly': pack(b['path'])} for b in D['bands']],
        'shapes': {'derrick': pack(sh['derrick']), 'beacon': pack(sh['beacon']), 'wires': pack(sh['wires']), 'ground': pack(sh['ground']),
                   'terr': [pack(p) for p in sh['terr']], 'en': [[c, pack(p)] for c, p in sh['en']]},
        'chars': {k: [round(v, 1) for v in b] for k, b in D['info']['chars'].items()},
    }


if __name__ == '__main__':
    a = sys.argv[1] if len(sys.argv) > 1 else '0.7'
    if a == 'final':
        Tex.prefetch(render)
    C, layers, D = render(2.0 if a == 'final' else float(a), log=True)
    if a == 'final':
        save_logo(layers, '终末地', TONES, 'endfield', meta(D))
    else:
        check(layers, 'scratch/endfield/')
