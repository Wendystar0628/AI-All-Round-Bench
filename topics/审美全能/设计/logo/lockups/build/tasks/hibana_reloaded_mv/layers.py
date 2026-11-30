"""01 ヒバナ -Reloaded- · 颜色层：每层一个 render(C, G, tok) -> 预乘 RGBA。

颜色角色（报告 2.4）：
  字面色    冷白：ヒバ、-Reloaded- 是硬光下的冷白字，左上一圈利边（逆光），字面一层极淡的扫描线
  主题色    炭灰：底板的暗渍、锁身
  阴影色    炭灰的暗调；「ナ」的影子是猩红的暗调（不用纯黑）
  高光      受光一侧的利边、火花的白芯
  点缀色    猩红（tok['lit']）：签名字「ナ」自发光（芯子发白、扫描线、一圈余辉）为主，心口的裂缝和锁眼里透出的光为呼应；
            火花溅出的余烬是暖白；冷白字面里一层冷青的霜从左下洇开（主色之外的纹理扩散）
  共用金属  冷钢：门闩、锁梁、锁身的刻面
"""
import math
import numpy as np
import cv2
from lockupkit import fx as F
from lockupkit.geom import union, rect, stroke_line, poly

INK_DARK = '#07080A'


# ====================================================================== 共用画法


def scan(C, period=3.0, phase=0.0):
    """扫描线：每 period 个舞台像素一道（0–1，线上为 1）"""
    y = C.YY
    return (0.5 + 0.5 * np.cos(2 * math.pi * (y + phase) / period)) ** 3


def char_t(C, glyphs, tops):
    """每个字自己的竖向位置 t（0 顶 1 底）"""
    t = C.zeros()
    for p, (y0, y1) in zip(glyphs, tops):
        m = C.R(p)
        t = np.where(m > 0.01, np.clip((C.YY - y0) / (y1 - y0), 0, 1), t)
    return t


def _cache(store, G, make):
    k = id(G)
    if k not in store:
        store.clear()
        store[k] = make()
    return store[k]


# ====================================================================== 冷白字：ヒバ


def cold_face(C, A, t, seed=5, frost=0.32, ridge=0.0):
    """冷白的字面：上亮下沉、冷青的霜从左下洇开、极淡的扫描线、左上一圈利边。
    ridge > 0：每一笔沿中线起一道刃脊（两个面一明一暗，像刀身），方言「冷刃」的材质"""
    col = F.ramp(t, [(0.0, '#FBFCFD'), (0.45, '#EEF1F4'), (0.85, '#D3D9E0'), (1.0, '#B9C2CC')])
    src = np.clip(1.15 - (C.XX - 80) / 900 - (1 - t) * 0.55, 0, 1)
    fr = F.diffuse(C.H, C.W, seed, src * A, cell=46, threshold=0.6, softness=0.16, warp_px=C.px(9), edge=0.5, granule=0.45)
    col = F.mix(col, F.rgb('#9CCFE0')[None, None], (fr * frost)[..., None])
    col = col * (1 - (scan(C) * 0.05)[..., None])
    gl = F.sparkles(C.H, C.W, seed + 9, A * np.clip(1.0 - t * 1.4, 0, 1), 70, size=(0.4, 1.0), flare=0)
    col = col + (1 - col) * np.clip(gl * 0.55, 0, 1)[..., None]
    if ridge:
        rh, rs = F.bevel(A, C.px(18), chisel=True, angle=125, altitude=52)
        col = col + (1 - col) * rh[..., None] * 0.5 * ridge
        col = col * (1 - rs[..., None] * 0.34 * ridge) + F.rgb('#6E7A88') * rs[..., None] * 0.34 * ridge
    hi, sh = F.bevel(A, C.px(1.2), chisel=True, angle=120, altitude=36)
    col = col + (1 - col) * hi[..., None] * 0.55
    col = col * (1 - sh[..., None] * 0.3) + F.rgb('#5A6470') * sh[..., None] * 0.3
    col = col + (1 - col) * F.rim_light(A, C.px(0.8), angle=120, power=2.2)[..., None]
    return col


def render_text(C, G, tok):
    """ヒバ：冷白的刃，身下一道短而实的炭灰影子、一圈很窄的冷光（逆光）"""
    gl = G['glyphs'][:2]
    A = C.R(union(gl), ss=3)
    t = char_t(C, gl, G['char_y'][:2])
    col = cold_face(C, A, t, ridge=1.0)
    shadow = F.drop_shadow(A, C.px(2.2), C.px(3.4), C.px(2.6), spread=C.px(0.6))
    edge = F.outer_stroke(A, C.px(1.1))
    back = F.outer_glow(A, C.px(9), spread=C.px(1.0))
    return F.stack([F.glow_layer(back * 0.16, '#B8C8DA'), F.solid(shadow * 0.9, '#030405'), F.solid(edge, INK_DARK),
                    F.solid(A, np.clip(col, 0, 1))])


# ====================================================================== 签名字：ナ（自发光的猩红）


def phosphor_face(C, A, spark_c, lit, seed=31, scan_amt=0.16, ridge=0.35):
    """自发光的猩红：边沉一点、芯子发白；火花那一点烧成暖白，热往外退成一片琥珀的晕（前沿一道积色）；
    一层扫描线；余烬从火花往外溅进字面；很淡的一道刃脊（和ヒバ同一把刀）"""
    d = F.dist_in(A)
    core = np.clip((d - C.px(1.4)) / C.px(5.5), 0, 1)
    edge = np.clip(1 - d / C.px(1.3), 0, 1) * (A > 0.02)
    r, _ = C.polar(spark_c)
    col = np.zeros((C.H, C.W, 3), np.float32) + F.rgb(lit)
    col = F.mix(col, F.rgb('#FF7C8E')[None, None], (core * 0.4)[..., None])
    # 热：火花周围一片琥珀的晕，噪声定形、前沿一道积色；芯子烧成暖白
    hsrc = np.clip(1.0 - r / 92.0, 0, 1)
    hn = F.fbm(C.H, C.W, 46, seed + 3, octaves=4)
    hf = hsrc * 0.95 + (hn - 0.5) * 0.22
    amber = F.smoothstep(0.38, 0.5, hf) * A
    front = np.exp(-((hf - 0.4) / 0.03) ** 2) * A
    col = F.mix(col, F.rgb('#FF8A5C')[None, None], (amber * 0.42)[..., None])
    col = col * (1 - front[..., None] * 0.12)
    heat = np.exp(-(r / 38.0) ** 2)
    col = F.mix(col, F.rgb('#FFE6D0')[None, None], (heat * np.clip(core * 1.2 + 0.25, 0, 1) * 0.9)[..., None])
    col = F.mix(col, F.rgb('#8E0B22')[None, None], (edge * 0.55)[..., None])
    if ridge:
        rh, rs = F.bevel(A, C.px(18), chisel=True, angle=125, altitude=52)
        col = col + (F.rgb('#FFB3BE') - col) * (rh * ridge * 0.5)[..., None]
        col = col * (1 - (rs * ridge * 0.4)[..., None])
    col = col * (1 - (scan(C) * scan_amt * (1 - heat * 0.8))[..., None])
    em = F.sparkles(C.H, C.W, seed, F.erode(A, C.px(1.6)) * np.exp(-r / 110.0), 60, size=(0.5, 1.4), flare=0)
    col = col + (F.rgb('#FFE7D6') - col) * np.clip(em * 0.85, 0, 1)[..., None]
    return np.clip(col, 0, 1)


def phosphor_small(C, mask, tone, tok):
    """小形态里的「ナ」：暗底、深色布上是自发光的猩红（芯子发白、一圈余辉）；纸面、浅色布上收成深一档的猩红墨"""
    if tone in ('ink', 'stamp-ink'):
        return F.solid(mask, '#A3142F')
    d = F.dist_in(mask)
    h = np.clip((d - C.px(0.8)) / C.px(2.5), 0, 1)[..., None]
    col = F.rgb(tok['lit'])[None, None] * (1 - h * 0.35) + F.rgb('#FFD0D6')[None, None] * (h * 0.35)
    return F.stack([F.glow_layer(F.blur(mask, C.px(3)) * 0.5, tok['lit']), F.solid(mask, np.clip(col, 0, 1))])


def render_hero(C, G, tok):
    """ナ：点亮色的实心，芯子发白，火花处烧白；暗处一圈猩红的余辉；影子是猩红的暗调"""
    A = C.R(G['hero'], ss=3)
    col = phosphor_face(C, A, G['spark_c'], tok['lit'])
    glow1 = F.outer_glow(A, C.px(6), spread=C.px(0.8))
    glow2 = F.outer_glow(A, C.px(22), spread=C.px(2.0))
    shadow = F.drop_shadow(A, C.px(2.2), C.px(3.4), C.px(3.0), spread=C.px(0.6))
    return F.stack([F.glow_layer(glow2 * 0.3, '#B3102C'), F.solid(shadow * 0.85, '#1E0207'),
                    F.glow_layer(glow1 * 0.45, '#FF3552'), F.solid(F.outer_stroke(A, C.px(0.9)), '#3A0410'),
                    F.solid(A, col)])


# ====================================================================== 火花


def render_spark(C, G, tok):
    """ナ十字交叉的缝里那颗四芒火花：白芯、猩红的边；一圈光、一道顺着门闩的横光；几道迸出去的火星和余烬"""
    sx, sy = G['spark_c']
    r, th = C.polar((sx, sy))
    XX, YY = C.XX, C.YY
    M = C.R(G['spark'], ss=3)
    core = np.exp(-(r / 9.0) ** 2)
    d = F.dist_in(M)
    col = F.ramp(np.clip(1 - d / C.px(3.2) + (1 - core) * 0.2, 0, 1), [(0, '#FFFFFF'), (0.45, '#FFE3E6'), (0.8, '#FF6B80'), (1.0, '#E8213F')])
    col = F.mix(col, F.rgb('#FFFFFF')[None, None], (core * 0.9)[..., None])
    star = F.solid(M, np.clip(col, 0, 1))
    bloom = np.exp(-(r / 46.0) ** 2) * 0.42 + np.exp(-(r / 14.0) ** 2) * 0.8
    # 顺着横画、门闩的一道横光（硬光的拉丝），往右长一点（沿着门闩跑过去）
    ay = np.abs(YY - sy)
    ax = XX - sx
    reach = np.where(ax > 0, 240.0, 46.0)
    streak = np.exp(-(ay / 0.9) ** 2) * np.exp(-np.abs(ax) / reach) * 0.85 + np.exp(-(ay / 3.5) ** 2) * np.exp(-np.abs(ax) / (reach * 0.4)) * 0.3
    # 迸出去的火星：多数顺着刀角往右下，几道往左上、往上
    rng = np.random.default_rng(7)
    sparks = C.zeros()
    S = 16
    for ang, L, w in ((32, 74, 1.6), (40, 52, 1.3), (25, 40, 1.1), (55, 34, 1.0), (-150, 48, 1.3), (-128, 30, 1.0),
                      (-62, 38, 1.0), (118, 30, 0.9), (12, 58, 1.1)):
        a = math.radians(ang)
        r0 = 22 + rng.uniform(0, 8)
        x0, y0 = sx + r0 * math.cos(a), sy + r0 * math.sin(a)
        x1, y1 = sx + (r0 + L) * math.cos(a), sy + (r0 + L) * math.sin(a)
        n = 10
        for i in range(n):
            u0, u1 = i / n, (i + 1) / n
            v = (1 - u0) ** 1.2
            cv2.line(sparks, (int((x0 + (x1 - x0) * u0) * C.scale * S), int((y0 + (y1 - y0) * u0) * C.scale * S)),
                     (int((x0 + (x1 - x0) * u1) * C.scale * S), int((y0 + (y1 - y0) * u1) * C.scale * S)),
                     float(v), max(1, int(C.px(w) * (1 - u0 * 0.6))), cv2.LINE_AA, 4)
    sparks = F.blur(sparks, 0.6)
    near = np.exp(-(r / 120.0) ** 2) * (r > 26)
    embers = F.sparkles(C.H, C.W, 41, near, 22, size=(0.5, 1.5), flare=0.0)
    return F.stack([
        F.glow_layer(np.clip(bloom, 0, 1.3), '#FF3A56'),
        F.glow_layer(np.clip(streak, 0, 1.2), '#FFD6DC'),
        F.glow_layer(np.clip(sparks * 0.95, 0, 1.4), '#FFB9A8'),
        F.glow_layer(np.clip(embers * 0.9, 0, 1.2), '#FFC6A8'),
        F.glow_layer(F.outer_glow(M, C.px(3)) * 0.8, '#FF5068'),
        star,
    ])


# ====================================================================== 主体：心形挂锁


def steel_bar(C, mask, base, top, rim=1.0):
    """冷钢的杆（锁梁、门闩）：圆杆的明暗（中间一道亮、两边沉）、左上一线利边"""
    hi, sh = F.bevel(mask, C.px(3.5), chisel=False, angle=120, altitude=30)
    col = np.zeros((C.H, C.W, 3), np.float32) + F.rgb(base)
    col = col + (F.rgb(top) - col) * hi[..., None]
    col = col * (1 - sh[..., None] * 0.55)
    col = col + (1 - col) * F.rim_light(mask, C.px(0.7), angle=120, power=2.0)[..., None] * rim
    return np.clip(col, 0, 1)


def facet_shade(C, pts, apex, height):
    """刻面：心的外圈每一段和中间的顶点连成一个三角面，按面朝光的程度给一档明暗。返回 (明暗 0–1, 棱线)"""
    L = np.array([-0.55, -0.62, 0.56])
    L = L / np.linalg.norm(L)
    shade = C.zeros()
    ridges = C.zeros()
    ax, ay = apex
    n = len(pts)
    for i in range(n):
        p, q = pts[i], pts[(i + 1) % n]
        tri = poly([apex, p, q])
        m = C.R(tri, ss=3)
        v1 = np.array([p[0] - ax, p[1] - ay, -height])
        v2 = np.array([q[0] - ax, q[1] - ay, -height])
        nn = np.cross(v1, v2)
        if nn[2] < 0:
            nn = -nn
        nn = nn / (np.linalg.norm(nn) + 1e-9)
        s = float(np.clip(nn @ L, 0, 1))
        shade = shade * (1 - m) + s * m
        ridges = np.maximum(ridges, C.R(stroke_line([apex, p], 0.9), ss=3))
    return shade, ridges


def _lock_parts(C, G, tok):
    E = G['emblem']
    c = E['c']
    lit = tok['lit']
    sx, sy = E['shift_r']
    kc = (c[0], c[1] - 6)
    hl = C.R(E['half_l'], ss=3)
    hr = F.shift(C.R(E['half_r'], ss=3), C.px(sx), C.px(sy))
    body = np.clip(hl + hr, 0, 1)
    apex = (c[0] - E['w'] * 0.06, c[1] - E['h'] * 0.08)
    shade, ridges = facet_shade(C, E['body_pts'], apex, 54.0)
    shade_r = F.shift(shade, C.px(sx), C.px(sy))
    ridges_r = F.shift(ridges, C.px(sx), C.px(sy))
    mask_l = (hl > 0.01).astype(np.float32)
    shade = np.where(hr > 0.01, shade_r, shade) * np.maximum(mask_l, (hr > 0.01))
    ridges = np.where(hr > 0.01, ridges_r, ridges)
    col = F.ramp(shade, [(0.0, '#16181C'), (0.3, '#2C3138'), (0.62, '#59616B'), (0.85, '#9AA3AD'), (1.0, '#D9DFE5')])
    col = col * (1 - (scan(C) * 0.05)[..., None])
    col = col + (1 - col) * (ridges * body * 0.18)[..., None]
    # 沿心的外沿往里一圈刻线（机加工的倒边）：一道暗、紧贴一道亮
    inner = F.erode(body, C.px(5.0))
    groove = np.clip(F.dilate(inner, C.px(0.7)) - inner, 0, 1) * body
    lip = np.clip(inner - F.erode(inner, C.px(0.8)), 0, 1)
    col = col * (1 - groove[..., None] * 0.55)
    col = col + (1 - col) * (lip * 0.35)[..., None]
    # 刻面的边：左上利边、整圈一道很细的暗线
    col = col + (1 - col) * F.rim_light(body, C.px(0.8), angle=120, power=2.0)[..., None] * 0.85
    # 裂缝两侧被缝里的光照亮
    crack = C.R(E['crack'], ss=3)
    cr_rim = F.blur(crack, C.px(4.0)) * 3.0
    col = col + (F.rgb('#FF4560') - col) * (np.clip(cr_rim, 0, 1) * body * 0.55)[..., None]
    key = C.R(E['keyhole'], ss=3)
    k_rim = F.dilate(key, C.px(2.4)) * (1 - key) * body
    col = col * (1 - k_rim[..., None] * 0.55)
    shadow = F.drop_shadow(body, C.px(3.0), C.px(5.0), C.px(4.5), spread=C.px(1))
    outline = F.outer_stroke(body, C.px(1.0))
    # 缝和锁眼里的光：芯子白、边猩红；往外一圈红光
    r_k, _ = C.polar(kc)
    k_col = F.ramp(np.clip((C.YY - (kc[1] - 13)) / 50, 0, 1), [(0, '#140205'), (0.35, '#4A0714'), (0.7, '#B0122E'), (1.0, '#FF5A72')])
    k_col = F.mix(k_col, F.rgb('#050102')[None, None], (np.clip(1 - F.dist_in(key) / C.px(2.2), 0, 1) * 0.6)[..., None])
    k_glow = np.exp(-(r_k / 18.0) ** 2) * key
    crack_col = F.ramp(np.clip(F.dist_in(crack) / C.px(1.0), 0, 1), [(0, lit), (1, '#FFE0E4')])
    glow = F.outer_glow(np.maximum(crack, key * 0.6), C.px(7), spread=C.px(0.5))
    glow2 = F.outer_glow(np.maximum(crack, key), C.px(20), spread=C.px(1))
    return {
        'body': F.stack([F.solid(shadow * 0.85, '#020203'), F.solid(outline, INK_DARK), F.solid(body * (1 - key) * (1 - crack), np.clip(col, 0, 1)),
                         F.solid(key, k_col), F.glow_layer(k_glow * 0.35, '#FF6E82')]),
        'light': F.stack([F.glow_layer(glow2 * 0.35 * (1 - key), '#C8102E'), F.glow_layer(glow * 0.6 * (1 - key), '#FF3552'), F.solid(crack, crack_col)]),
    }


_LOCK = {}


def render_lock(C, G, tok):
    """锁身：刻面的冷钢心（右半裂开、错开一点），锁眼"""
    return _cache(_LOCK, G, lambda: _lock_parts(C, G, tok))['body']


def render_crack(C, G, tok):
    """心口的裂缝里烧出来的光（和ナ的火花同一种猩红）"""
    return _cache(_LOCK, G, lambda: _lock_parts(C, G, tok))['light']


def render_shackle(C, G, tok):
    """锁梁：方折的 U，冷钢；右腿在门闩后面、左腿在门闩前面（门闩在左腿那里断开）"""
    m = C.R(G['emblem']['shackle'], ss=3)
    col = steel_bar(C, m, '#4B525B', '#E3E8ED')
    sh = F.drop_shadow(m, C.px(2), C.px(3.5), C.px(3))
    return F.stack([F.solid(sh * 0.8, '#020203'), F.solid(F.outer_stroke(m, C.px(0.9)), INK_DARK), F.solid(m, col)])


def render_bolt(C, G, tok):
    """门闩：从ナ的横里抽出来的一根冷钢杆，左边贴着「ナ」的地方被它的余热烧红一段"""
    m = C.R(G['bolt_vis'], ss=3)
    col = steel_bar(C, m, '#59616A', '#EEF2F5')
    hot = np.clip(1 - (C.XX - G['bolt_x0']) / 70.0, 0, 1) ** 1.5
    col = F.mix(col, F.rgb('#FF5A70')[None, None], (hot * 0.7)[..., None])
    sh = F.drop_shadow(m, C.px(1.5), C.px(3), C.px(2.5))
    return F.stack([F.solid(sh * 0.8, '#020203'), F.solid(F.outer_stroke(m, C.px(0.8)), INK_DARK), F.solid(m, col)])


# ====================================================================== 细线


def render_ripples(C, G, tok):
    """锁后面两圈没画完的波纹（发丝，冷灰）：锁梁弹开时荡出去的那两圈，各缺一段"""
    m = np.maximum.reduce([C.R(p, ss=3) for p in G['ripples']])
    return F.solid(m * 0.5, '#8C96A2')


def render_seam(C, G, tok):
    """门缝里漏出的一线冷光：发丝，靠锁的一段亮、带一圈冷晕，贴近锁的地方被心里的猩红染一点"""
    m = C.R(G['seam'], ss=3)
    cx, cy = G['emblem']['c']
    near = np.exp(-((C.YY - cy) / 150.0) ** 2)
    col = F.mix(F.rgb('#DCE6F0')[None, None] + np.zeros((C.H, C.W, 3), np.float32), F.rgb('#FF8796')[None, None],
                (np.exp(-((C.YY - cy) / 95.0) ** 2) * 0.35)[..., None])
    glow = F.blur(m, C.px(3.0)) * near
    return F.stack([F.glow_layer(glow * 0.9, '#9FB4CC'), F.solid(m * (0.45 + 0.55 * near), col)])


def render_band(C, G, tok):
    """底线带的发丝和右端的火花碎片"""
    m = C.R(G['band_line'], ss=3)
    return F.solid(m * 0.8, '#A8B1BB')


# ====================================================================== 英文


def render_reloaded(C, G, tok):
    """-Reloaded-：冷白，比ヒバ低一档；两根连字符的发丝"""
    R = G['rel']
    A = C.R(R['word'], ss=3)
    t = np.clip((C.YY - R['top']) / (R['base'] - R['top']), 0, 1)
    col = cold_face(C, A, t, seed=17, frost=0.22) * 0.94
    dash = C.R(R['dash'], ss=3)
    sh = F.drop_shadow(A, C.px(1.6), C.px(2.6), C.px(2.0))
    return F.stack([F.solid(sh * 0.85, '#030405'), F.solid(F.outer_stroke(A, C.px(0.8)), INK_DARK), F.solid(A, np.clip(col, 0, 1)),
                    F.solid(dash * 0.92, '#C9D1D9')])


def render_popup(C, G, tok):
    """「UNFINISHED」：冷的引号弹窗——一块半透明的暗底、两只发丝的直角引号、一行冷灰的小型大写"""
    P = G['pop']
    x0, y0, x1, y1 = P['box']
    panel = C.R(rect(x0, y0, x1, y1)) * 0.55
    return F.stack([F.solid(panel, '#0B0D10'), F.solid(C.R(P['marks'], ss=3) * 0.95, '#D5DCE3'),
                    F.solid(C.R(P['text'], ss=3) * 0.92, '#B7C0C9')])


def render_caps(C, G, tok):
    return F.solid(C.R(G['caps'], ss=3) * 0.9, '#AAB3BD')


# ====================================================================== 底板


def render_plate(C, G, tok):
    """底板：炭灰的暗渍，贴着字和锁走（比字暗得多）；边被扫描的错帧切成几道横向的台阶；里面一层极淡的扫描线；
    火花和裂缝的猩红在暗渍里洇开一小片（主色的纹理扩散）；字的上沿一层冷的逆光"""
    XX, YY, px = C.XX, C.YY, C.px
    E = G['emblem']
    src = union(G['text'], E['half_l'], E['half_r'], E['shackle'], G['rel']['word'], G['bolt'])
    m = F.blur(C.R(src), px(22))
    n = F.fbm(C.H, C.W, 70, 3, octaves=6)
    n = F.warp(n, F.fbm(C.H, C.W, 100, 4), F.fbm(C.H, C.W, 100, 5), px(16))
    blobs = [np.clip(1.0 - (((XX - b[0]) / b[2]) ** 2 + ((YY - b[1]) / b[3]) ** 2), 0, 1) * b[4] for b in G['plate_blobs']]
    shape = np.maximum(np.maximum.reduce(blobs) * 1.15, m * 1.6)
    a = F.smoothstep(0.30, 0.37, shape + (n - 0.5) * 0.34)
    # 干净：只留连成一片的那一块，掉在外面的碎渣不要
    cnt, lab, stats, _ = cv2.connectedComponentsWithStats((a > 0.5).astype(np.uint8), 8)
    if cnt > 1:
        big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        keep = (lab == big).astype(np.float32)
        a = a * np.clip(F.dilate(keep, px(1.5)), 0, 1)
    hole = 1 - (a > 0.5).astype(np.uint8)
    cnt, lab, stats, _ = cv2.connectedComponentsWithStats(hole, 8)
    for i in range(1, cnt):
        if stats[i, cv2.CC_STAT_AREA] < px(40) ** 2:
            a = np.where(lab == i, 1.0, a)
    # 错帧：几道横条整条往左右错开（边成了横向的台阶）
    rng = np.random.default_rng(11)
    out = a.copy()
    y = 70.0
    while y < C.h - 50:
        hgt = rng.uniform(3, 12)
        if rng.random() < 0.5:
            dx = rng.choice([-1, 1]) * rng.uniform(10, 38)
            y0, y1 = int(y * C.scale), int((y + hgt) * C.scale)
            out[y0:y1] = F.shift(a[y0:y1], px(dx), 0)
        y += hgt + rng.uniform(6, 26)
    a = np.clip(out, 0, 1)
    a = a * F.smoothstep(0, 20, XX) * F.smoothstep(0, 20, C.w - XX) * F.smoothstep(0, 16, YY) * F.smoothstep(0, 16, C.h - YY)

    sm = F.fbm(C.H, C.W, 110, 7, octaves=4)
    col = F.mix(F.rgb('#0B0C0F')[None, None] + np.zeros((C.H, C.W, 3), np.float32), F.rgb('#1D2025')[None, None],
                (F.smoothstep(0.35, 0.9, sm) * 0.9)[..., None])
    col = col * (1 - (scan(C, 3.0) * 0.22)[..., None])
    # 猩红从火花、从心口洇开：一片干净的晕
    sx, sy = G['spark_c']
    r_s = np.sqrt((XX - sx) ** 2 + (YY - sy) ** 2)
    r_k = np.sqrt((XX - E['c'][0]) ** 2 + (YY - E['c'][1]) ** 2)
    src_r = np.clip(np.exp(-(r_s / 120.0) ** 2) + np.exp(-(r_k / 95.0) ** 2) * 0.75, 0, 1)
    red = F.diffuse(C.H, C.W, 23, src_r, cell=50, threshold=0.6, softness=0.14, warp_px=px(12), edge=0.7, granule=0.4)
    col = F.mix(col, F.rgb('#4A0716')[None, None], (red * 0.75)[..., None])
    # 字上沿的冷逆光：贴着ヒバ的上沿一层冷灰
    back = F.blur(C.R(union(G['glyphs'][:2])), px(12)) * np.clip(1 - (YY - 110) / 160, 0, 1)
    col = col + F.rgb('#55657A') * (np.clip(back * 1.4, 0, 1) * 0.35)[..., None]
    col = col * (1 + (F.grain(C.H, C.W, 21, 0.8)[..., None] - 0.5) * 0.06)
    return F.solid(a * 0.96, np.clip(col, 0, 1))
