"""鸣潮 · 上色、材质、分层。冰和水：字是一刀刀凿出来的冰刃，尾巴化成水色；海倒悬在天上。
    python src/wuthering.py [scale|final]"""
import sys
import time

import cv2
import numpy as np

import wuthering_glyphs as E
import wuthering_parts as P
from wuthering_glyphs import H, K, LEAN, W
from kit import RM, Canvas, Tex, din, dout, edge_light, export_strokes, fx, grow, output, pack, paint, save_logo, ss, tint

ICE, ICE_LO = '#FFFFFF', '#A9E4E2'                    # 字面：冰白 → 余音里的水色
SEA, SEA_D = '#2FA3A6', '#06222B'                     # 主题：墨青
INK = '#03141A'                                       # 阴影
RED, RED_H = '#E63A22', '#FF9A6A'                     # 点缀：朱砂


def shapes():
    st = E.build()
    body, nd = P.plate()
    ln, bd = P.risers()
    by = {s.id: s.final for s in st}
    return dict(ming=[by[f'鸣{i}'] for i in (1, 2, 3, 4, 5, 6, 7)], chao=[s.final for s in st if s.ch == '潮'], cry=by['鸣8'], eye=by['鸣6'], by=by,
                plate=[body] + [P.needle(*q) for q in nd], sea=P.sea_layers(), sea_open=P.sea_layers(False), lines=[P.sea_line(0, 3.6), P.sea_line(1, 2.2)], foam=P.foam(),
                waves=P.big_waves(), rain=P.rain(), risers=ln, beads=bd, echo=P.echoes(), small=P.small_text()), st


def low_field(C, pts, vals, step=8.0, sm=1.0):
    """按最近的点把 vals 铺成整张图（先小图算再放大）"""
    from scipy.spatial import cKDTree
    gx, gy = np.meshgrid(np.arange(0, W + step, step), np.arange(0, H + step, step))
    d, ix = cKDTree(pts).query(np.stack([gx.ravel(), gy.ravel()], 1), workers=4)
    M = np.float32([[C.scale * step, 0, 0], [0, C.scale * step, 0]])
    f = lambda a: cv2.warpAffine(cv2.GaussianBlur(a.reshape(gx.shape).astype(np.float32), (0, 0), sm), M, (C.W, C.H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return f(vals[ix]), f(d)


def caustic(T, cell, seed, w=0.10):
    """水底的光网：两层噪声的零线叠在一起"""
    a = 1 - np.abs(T.fbm(cell, seed, 3) - 0.5) / w
    b = 1 - np.abs(T.fbm(cell * 0.8, seed + 7, 3) - 0.5) / w
    return np.clip(np.maximum(a, b), 0, 1) ** 1.6


def chisel(C, m, size, soft=1.0):
    """凿出来的刃：高度＝到边的距离，两侧的面朝向不同，中间自然有一条棱"""
    d = cv2.distanceTransform((m > 0.5).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE).astype(np.float32) / C.scale
    h = fx.blur(np.minimum(d, size), C.px(soft))
    gx = cv2.Sobel(h, cv2.CV_32F, 1, 0, ksize=3) * C.scale / 8
    gy = cv2.Sobel(h, cv2.CV_32F, 0, 1, ksize=3) * C.scale / 8
    return -(gx * -0.62 + gy * -0.78), d                 # 面朝左上为正


def render(scale, log=False):
    t0 = time.time()

    def tick(n):
        if log:
            print(f'  {time.time() - t0:5.1f}s {n}', flush=True)
    sh, strokes = shapes()
    C = Canvas(W, H, scale)
    T = Tex(C)
    s = C.scale
    R = lambda p: RM(C, p)
    layers = {}
    xr = C.XX + LEAN * (C.YY - 640)                                            # 沿雨的方向拉直的横坐标
    tick('形')

    # ------------------------------------------------------------ 底板：这一声的波形，一根根雨针
    m = R(sh['plate'])
    v = np.clip((C.YY - 60) / 1150, 0, 1)
    col = fx.ramp(v, [(0, '#0F3F49'), (0.30, '#0B323C'), (0.62, '#072129'), (1, '#04141A')])
    streak = T.fbm(16, 11, 4, aniso=(0.55, 16))
    fog = np.exp(-(((C.XX - 1170) / 640) ** 2 + ((C.YY - 560) / 300) ** 2)) * (0.35 + 0.9 * T.fbm(210, 12, 5))
    col = paint(col, np.clip(fog, 0, 1) * 0.40, '#2B7F88')
    col = tint(col, 0.86 + 0.42 * (streak - 0.5) + 0.10 * (T.grain(13, 0.45) - 0.5) + 0.12)
    col = paint(col, edge_light(m, C, 1.4, 0.8, 0.7) * 0.30, '#5FC7C6')
    pl_ = R(sh['plate'][:1])
    layers['底板_声波'] = fx.solid(m * 0.985, np.clip(col, 0, 1))
    tick('底板')

    # ------------------------------------------------------------ 主体元素：倒悬之海
    top = P.sea_top(C.XX[0])[None, :]
    cau = caustic(T, 74, 21, 0.10)
    nz = T.fbm(120, 22, 5, aniso=(2.2, 0.7))
    far, m_all = R(sh['sea'][1]), R(sh['sea'][0])
    sx = P._span()
    ex_, ey_ = P.sea_xy(sx, 0)
    hh, _ = low_field(C, np.stack([ex_, ey_], 1), P._sea(sx, 0)[3].astype(np.float32), 8.0, 1.4)      # 离得最近的那段浪有多高
    # 后面那一排：只在浪谷里露出来，隔着水气
    dk = din(R(sh['sea_open'][1]), s)
    c = fx.ramp(np.clip(dk / 90, 0, 1), [(0, '#2C7F89'), (0.35, '#185763'), (1, '#0C3440')])
    c = tint(c, 0.90 + 0.45 * (nz - 0.5) + 0.05)
    c = paint(c, np.clip(1.25 - np.abs(dk - 13) / 0.95, 0, 1) * 0.34 * ss(0.36, 0.62, T.fbm(85, 27, 4, aniso=(2.4, 1))), '#9FE6E0')
    L = fx.solid(far, np.clip(c, 0, 1))
    L = fx.over(L, fx.solid(R(sh['lines'][1]) * 0.62, '#A9EAE5'))
    # 近处这一整片：上沿最深，越往浪头越薄、越透光
    sdw = np.clip(fx.blur(fx.shift(m_all, C.px(4), C.px(12)), C.px(13)), 0, 1)
    L[..., :3] *= (1 - 0.80 * sdw * L[..., 3])[..., None]
    L = fx.over(L, fx.solid(np.clip(fx.blur(grow(m_all, C.px(4.6)), C.px(0.9)), 0, 1), INK))
    d = din(R(sh['sea_open'][0]), s)
    c = fx.ramp(np.clip(d / 118, 0, 1), [(0, '#2B98A0'), (0.30, '#1A7480'), (0.68, '#0F4F5C'), (1, '#0A3642')])
    c = paint(c, np.clip((hh - 0.10) / 0.72, 0, 1) ** 1.4 * np.exp(-d / 46) * 0.90, '#63D8CF')
    c = tint(c, 0.90 + 0.46 * (nz - 0.5) + 0.05)
    c = paint(c, cau * np.exp(-d / 60) * 0.26, '#CFFFF6')
    brk = ss(0.32, 0.60, T.fbm(85, 26, 4, aniso=(2.4, 1)))
    for j, dd in enumerate((13, 23, 35)):                                       # 贴着浪线往里走的水纹，只在浪谷和浪背上
        c = paint(c, np.clip(1.25 - np.abs(d - dd) / 0.95, 0, 1) * brk * (0.52 - 0.13 * j) * ss(0.62, 0.20, hh), '#C9FBF4')
    L = fx.over(L, fx.solid(m_all, np.clip(c, 0, 1)))
    up = np.clip(1 - np.abs(C.YY - top - 2.6) / 1.5, 0, 1) * m_all            # 上沿一道细亮边
    L = fx.over(L, fx.solid(up * 0.55, '#6FCFCF'))
    # 白沫和浪线
    fo = R(sh['foam'])
    L = fx.over(L, fx.solid(np.clip(fx.blur(grow(fo, C.px(3.0)), C.px(2.2)) * m_all * 0.62, 0, 1), '#0B4350'))
    fc = fx.ramp(np.clip(d / 34, 0, 1), [(0, '#FFFFFF'), (0.55, '#F1FFFD'), (1, '#A8EDE6')])
    fc = paint(fc, ss(0.55, 0.80, T.fbm(13, 62, 4)) * 0.45, '#7FDAD5')
    L = fx.over(L, fx.solid(fo * m_all, np.clip(fc, 0, 1)))
    L = fx.over(L, fx.solid(np.clip(R(sh['lines'][0]), 0, 1), '#F4FFFD'))
    under = fx.solid(np.clip(fx.blur(fx.shift(m_all, 0, C.px(12)), C.px(13)) * 0.75, 0, 1) * np.clip(m + m_all, 0, 1), INK)
    layers['主体元素_倒悬之海'] = fx.over(under, L)
    m_all = np.maximum(m_all, far)
    tick('海')

    # ------------------------------------------------------------ 背景巨字：WAVES 的倒影，一个字母灌满一个浪头
    m = R([p for _, p in sh['waves']])
    m = fx.warp(m, T.fbm(46, 31, 3, aniso=(3, 0.5)), np.full_like(m, 0.5), C.px(5.5))    # 被水晃了一下
    c = fx.ramp(np.clip(d / 105, 0, 1), [(0, '#E4FFFA'), (0.35, '#8FE3DB'), (0.75, '#4CB4B5'), (1, '#358F97')])
    c = tint(c, 0.94 + 0.30 * (nz - 0.5) + 0.03)
    band = 0.80 + 0.20 * np.sin(C.YY / 3.9 + 7 * nz)                          # 一道道水纹把倒影切开
    layers['背景巨字_WAVES倒影'] = fx.solid(np.clip(m * band * 0.90, 0, 1), np.clip(c, 0, 1))

    # ------------------------------------------------------------ 细线：往上落的雨、从笔头接进海里的线、余波
    m = np.zeros((C.H, C.W), np.float32)
    lv = {}
    for p, b in sh['rain']:
        lv.setdefault(round(b * 5) / 5, []).append(p)
    for b, ps in lv.items():
        m = np.maximum(m, R(ps) * b)
    mr = R(sh['risers'] + sh['beads'])
    me = R(sh['echo'])
    off_ = 1 - np.clip(fx.blur(np.maximum(m_all, 0), C.px(1.2)), 0, 1)
    m, mr = m * off_ * np.clip(fx.blur(pl_, C.px(9)) * 1.5 - 0.5, 0, 1), mr * off_
    L = fx.solid(m * 0.62, '#BFF3EF')
    L = fx.over(L, fx.solid(np.clip(fx.blur(mr, C.px(5)) * 0.8, 0, 1), '#58C9C8'))
    L = fx.over(L, fx.solid(np.clip(mr, 0, 1) * 0.95, '#F2FFFD'))
    ec = fx.ramp(np.clip((C.XX - 230) / 700, 0, 1), [(0, '#9FE3E0'), (0.6, '#D7F6F3'), (1, '#FF9A78')])
    L = fx.over(L, fx.solid(me * 0.90, ec))
    layers['细线_雨与余波'] = L
    tick('雨')

    # ------------------------------------------------------------ 字的暗边、水光、回声
    mm, mc, my = R(sh['ming']), R(sh['chao']), R(sh['cry'])
    mt = np.clip(np.maximum(np.maximum(mm, mc), my), 0, 1)
    do = dout(mt, s)
    pm = np.clip(np.maximum(R(sh['plate']), m_all), 0, 1)
    inside = np.clip(fx.blur(pm, C.px(10)) * 1.6 - 0.3, 0, 1)
    halo = np.exp(-do / 30) * 0.80
    L = fx.solid(np.clip((fx.blur(fx.shift(mt, C.px(5), C.px(12)), C.px(13)) * 0.9 + halo) * inside, 0, 0.94), INK)
    L = fx.over(L, fx.solid(np.clip(fx.blur(grow(mt, C.px(6.5)), C.px(1.2)), 0, 1) * 0.96, INK))
    r_ = 46                                                                    # 先把字怀填掉，回声只从外形往外传
    fat = grow(mt, C.px(r_))
    shell = 1 - grow(1 - fat, C.px(r_))
    from scipy.ndimage import binary_fill_holes
    q_ = max(1, int(round(2 * s)))                                             # 小图上填洞就够了
    sm_ = np.maximum(shell, mt)[::q_, ::q_] > 0.5
    full_ = cv2.resize(binary_fill_holes(sm_).astype(np.float32), (C.W, C.H), interpolation=cv2.INTER_LINEAR)
    de_ = dout(np.clip(np.maximum(np.maximum(shell, mt), full_), 0, 1), s)
    for r0, w0, a0 in ((13, 1.5, 0.80), (27, 1.2, 0.46), (45, 1.0, 0.26)):
        ln = np.clip(1.2 - np.abs(de_ - r0) / w0, 0, 1) * a0 * ss(0.30, 0.75, T.fbm(130, 41, 4)) * inside * (do > 8)
        L = fx.over(L, fx.solid(np.clip(ln, 0, 1), '#63D3D1'))
    layers['字_暗边与回声'] = L
    tick('暗边')

    # ------------------------------------------------------------ 字面：冰刃。起音处是白的，余音里化成水色
    cen = E.centers()
    pts = np.vstack([c for _, c in cen])
    tv = np.concatenate([np.linspace(0, 1, len(c)) for _, c in cen]).astype(np.float32)
    tt, _ = low_field(C, pts, tv, 6.0, 1.6)
    cau3 = caustic(T, 46, 51, 0.085)

    def ice(m, k=1.0):
        sd, d = chisel(C, m, 60, 0.9)
        u = np.clip(tt * k, 0, 1)
        c = fx.ramp(np.clip(u ** 1.35, 0, 1), [(0, '#FFFFFF'), (0.42, '#F1FDFC'), (0.72, '#C4EFEC'), (1, '#86D3D3')])
        c = paint(c, ss(0.10, 0.75, -sd) * (0.26 + 0.20 * u), '#4FA6AC')      # 背光的那一面
        c = paint(c, ss(0.25, 0.85, sd) * 0.55, '#FFFFFF')
        c = paint(c, cau3 * ss(0.12, 0.75, u) * 0.22, '#FFFFFF')
        c = paint(c, (1 - cau3) * ss(0.25, 0.9, u) * 0.12, '#1E7F88')
        c = paint(c, ss(0.60, 0.80, T.fbm(26, 52, 4)) * ss(0.0, 0.5, u) * 0.10, '#2F8F96')
        c = paint(c, np.clip(1 - np.abs(d - 1.2) / 1.1, 0, 1) * 0.45 * ss(0.1, 0.8, -sd), '#2C8088')
        c = paint(c, edge_light(m, C, 1.2, 1.6, 0.4) * 0.95, '#FFFFFF')
        return np.clip(c, 0, 1)
    layers['签名字_鸣'] = fx.solid(mm, ice(mm))
    layers['字_潮'] = fx.solid(mc, ice(mc))
    tick('字面')

    # ------------------------------------------------------------ 高潮：那一声
    c = ice(my, 0.9)
    foam = ss(0.55, 0.9, T.fbm(20, 61, 4)) * ss(560, 260, C.XX)
    layers['高潮_那一声'] = fx.solid(my, np.clip(paint(c, foam * 0.2, '#6CC6C8'), 0, 1))

    # ------------------------------------------------------------ 点缀扩散：朱砂从鸟的眼睛和那一声的起点渗开
    ex, ey = E.put_pts([(578, 590)], '鸣')[0]
    qx, qy = E.put_pts([(770, 150)], '鸣')[0]
    me_ = R(sh['eye'])
    d1 = np.sqrt((C.XX - ex) ** 2 + (C.YY - ey) ** 2)
    n5 = T.fbm(120, 71, 3)
    # 竖条纹（沿雨的方向）：离声源越远，条越细、间隔越大，最后断成几根细线
    def stripes(q, pitch):
        """q：0 声源处（实的）→ 1 散尽"""
        ph = (xr / pitch) % 1.0
        duty = np.clip(1.10 - 1.18 * q, 0, 1.1) + 0.10 * (T.fbm(9, 72, 2, aniso=(0.7, 14)) - 0.5)
        w_ = 0.9 / pitch
        return ss(-w_, w_, duty / 2 - np.abs(ph - 0.5)) * ss(1.0, 0.92, q)
    q_w = np.clip((qx - 130 - C.XX) / 330, 0, 1) ** 0.9                        # 头两个浪头是实的
    a_w = stripes(q_w, 10.5) * my
    q_e = np.clip((d1 - 40) / 104 + 0.16 * (n5 - 0.5), 0, 1)
    a_e = stripes(0.42 + 0.58 * q_e, 8.5) * mm * (1 - me_) * ss(1.0, 0.75, q_e)
    d2 = np.sqrt((C.XX - qx - 24) ** 2 + ((C.YY - qy + 6) * 0.8) ** 2)
    q_h = np.clip((d2 - 20) / 120, 0, 1)
    a_h = stripes(0.38 + 0.62 * q_h, 8.5) * mm * (1 - me_) * ss(1.0, 0.75, q_h)
    amt = np.clip(np.maximum(np.maximum(a_w, a_e), np.maximum(a_h, me_)), 0, 1)
    rc = fx.ramp(np.clip(0.50 + 0.30 * np.clip((C.YY - ey) / 300, -1, 1) + 0.25 * (n5 - 0.5) - 0.35 * q_w * my, 0, 1), [(0, '#FF8A5C'), (0.5, '#F04A2A'), (1, '#CC2A1A')])
    sde, de = chisel(C, np.maximum(me_, my), 40, 1.0)
    rc = paint(rc, ss(0.2, 0.9, sde) * 0.34, '#FFA27C')
    rc = paint(rc, ss(0.2, 0.9, -sde) * 0.26, '#8E1A10')
    L = fx.solid(np.clip(fx.blur(me_, C.px(17)) * 0.62 + fx.blur(a_w, C.px(15)) * 0.30, 0, 0.55) * (1 - mt), RED)
    for r0, a0 in ((62, 0.85), (84, 0.55), (110, 0.32)):                       # 眼睛周围一圈圈传开的声音，只落在字怀里
        L = fx.over(L, fx.solid(np.clip(1.2 - np.abs(d1 * (1 + 0.04 * np.sin(np.arctan2(C.YY - ey, C.XX - ex) * 2)) - r0) / 1.3, 0, 1) * a0 * (1 - np.clip(grow(mt, C.px(5)), 0, 1)) * ss(150, 60, C.YY - ey), '#FF6B46'))
    L = fx.over(L, fx.solid(amt * 0.98, np.clip(rc, 0, 1)))
    rng = np.random.default_rng(4)
    layers['点缀扩散_朱砂'] = L
    tick('朱砂')

    # ------------------------------------------------------------ 英文小字
    m = R([p for _, p in sh['small']])
    c = fx.ramp(np.clip((C.XX - 300) / 560, 0, 1), [(0, '#C5EFEC'), (0.7, '#F4FFFE'), (1, '#FFFFFF')])
    layers['英文小字_WUTHERING_WAVES'] = fx.over(fx.solid(np.clip(fx.blur(grow(m, C.px(2.6)), C.px(2.2)) * 0.85, 0, 1), INK), fx.solid(m, c))

    # ------------------------------------------------------------ 高光：浪尖的水沫、海面上雨落进去的圈、笔头的光
    foam_p = []
    for j, (px, py, _) in enumerate(P.crests(0)):
        for _ in range((7, 6, 5, 4, 3)[j]):                                   # 浪尖上甩出来的水珠，顺着浪头去的方向
            o = np.array([px, py]) + (rng.exponential(17) - 6, rng.normal(6, 13) + 4)
            r = rng.uniform(1.3, 2.6) if rng.random() < 0.66 else rng.uniform(3.4, 5.6)
            foam_p.append(E.drop(o + P.RAIN * r * 1.3, o - P.RAIN * r * 3.2, r))
    mf = R(foam_p) * np.clip((do - 7) / 3, 0, 1)                                  # 不压在笔画上
    L = fx.solid(np.clip(fx.blur(mf, C.px(4)) * 0.8, 0, 1), '#7CE0DC')
    L = fx.over(L, fx.solid(mf, '#FFFFFF'))
    # 三滴水和眼睛上的反光
    gl = np.zeros_like(mt)
    for ch, i in (('潮', 0), ('潮', 1), ('鸣', 5)):
        h, t, r = E.DROPS[ch, i]
        c0 = E.put_pts([(h[0] - r * 0.42, h[1] - r * 0.72)], ch)[0]
        q = ((C.XX - c0[0]) / (r * K * 0.17)) ** 2 + ((C.YY - c0[1] - 0.2 * (C.XX - c0[0])) / (r * K * 0.36)) ** 2
        gl = np.maximum(gl, ss(1.3, 0.6, q))
    L = fx.over(L, fx.solid(gl * 0.95, '#FFFFFF'))
    hi = np.zeros_like(mt)
    for ch, p, r in (('潮', (420, 1010), 30), ('鸣', (572, 1018), 24), ('潮', (872, 884), 26), ('鸣', (716, 856), 16)):
        x, y = E.put_pts([p], ch)[0]
        hi += np.exp(-np.abs(C.YY - y) / (r * 0.75) - (np.abs(C.XX - x - LEAN * (y - C.YY)) / 1.2) ** 1.3) + 0.7 * np.exp(-np.abs(C.XX - x) / (r * 0.36) - (np.abs(C.YY - y) / 1.1) ** 1.3)
    L = fx.over(L, fx.solid(np.clip(hi, 0, 1), '#FFFFFF'))
    layers['高光_水珠与反光'] = L
    tick('完成')
    return C, layers, dict(strokes=strokes, sh=sh)


TONES = {'底板_声波': 0.14, '主体元素_倒悬之海': 0.46, '背景巨字_WAVES倒影': 0.62, '细线_雨与余波': 0.62, '字_暗边与回声': 0.0, '签名字_鸣': 1.0, '字_潮': 1.0,
         '高潮_那一声': 1.0, '点缀扩散_朱砂': 1.0, '英文小字_WUTHERING_WAVES': 0.88, '高光_水珠与反光': 1.0}
READ = ['签名字_鸣', '字_潮', '高潮_那一声']


def check(layers, out):
    full = output.composite(layers)
    output.save_png(out + 'final.png', full, bg='#6E7276')
    output.check_sheet(layers, out + '检查图.png', read=READ, bg='#808080')
    return full


def meta(D):
    """网页和展示片要的矢量数据"""
    sh, st = D['sh'], D['strokes']
    q = export_strokes(st)
    for v in q:
        v['layer'] = '高潮_那一声' if v['id'] == '鸣8' else {'鸣': '签名字_鸣'}.get(v['ch'], '字_潮')
    r2 = lambda a: [round(float(v), 2) for v in np.ravel(a)]
    X = np.linspace(P.SEA_X0, P.SEA_X1, 460)
    rows = []
    for k in range(P.NSEA):
        y0, T, c, h = P._sea(X, k)
        rows.append({'T': r2(T), 'c': r2(c), 'h': [round(float(v), 3) for v in h]})
    grow_ = [r2(E.put_pts(E.cry_grow(g), '鸣')) for g in np.linspace(0, 1, 22)]
    flat = [f for f in next(s for s in st if s.id == '鸣8').forms][4]
    from kit import match_paths, pack_pts
    pair = [[pack_pts(a), pack_pts(b)] for a, b in match_paths(flat, E.G.polygon(E.put_pts(E.cry_grow(0.0), '鸣')))]
    ch = {}
    for s in st:
        b = s.final.bounds if s.id != '鸣8' else s.forms[4].bounds
        o = ch.get(s.ch, (9e9, 9e9, -9e9, -9e9))
        ch[s.ch] = (min(o[0], b[0]), min(o[1], b[1]), max(o[2], b[2]), max(o[3], b[3]))
    body, nd = P.plate()
    return {
        'key': 'wuthering', 'size': [W, H], 'strokes': q, 'cry': grow_, 'cry0': pair,
        'sea': {'x': r2(X), 'top': r2(P.sea_top(X)), 'rows': rows, 'crests': [r2(c) for c in P.crests(0)]},
        'bars': [r2(b) for b in nd], 'mid': P.Y_MID,
        'shapes': {'body': pack(body, 0.4), 'waves': [[c, pack(p, 0.3)] for c, p in sh['waves']], 'foam': [pack(p, 0.3) for p in sh['foam']], 'echo': [pack(p, 0.2) for p in sh['echo']],
                   'en': [[c, pack(p)] for c, p in sh['small']], 'risers': [pack(p) for p in sh['risers']]},
        'eye': r2(E.put_pts([(578, 590)], '鸣')[0]), 'src': r2(E.put_pts([(770, 150)], '鸣')[0]), 'lean': LEAN,
        'chars': {k: r2(v) for k, v in ch.items()},
    }


if __name__ == '__main__':
    a = sys.argv[1] if len(sys.argv) > 1 else '0.7'
    if a == 'final':
        Tex.prefetch(render)
    C, layers, D = render(2.0 if a == 'final' else float(a), log=True)
    if a == 'final':
        save_logo(layers, '鸣潮', TONES, 'wuthering', meta(D))
    else:
        check(layers, 'scratch/wuthering/')
