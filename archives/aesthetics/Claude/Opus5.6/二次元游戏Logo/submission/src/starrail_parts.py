"""星穹铁道 · 字以外的构件：从「道」的平捺长出去的银轨、星、列车、穹顶窗、窗格里的 STAR RAIL、底线小字。"""
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d

from kit import G, Path, font, latin, star4
from starrail_glyphs import BASEY, CX, H, K, W, boxes, ribbon

YC, AX, BY = 690, 1046, 560                  # 穹顶：椭圆中心高、横半径、竖半径
TH_STAR = 141.5                              # 星在穹顶上的角度


def ell(th, r=1.0):
    """穹顶坐标：角度（度，0 在右、90 在顶）＋半径比例 → 版面"""
    t = np.radians(th)
    return np.stack([CX + AX * r * np.cos(t), YC - BY * r * np.sin(t)], -1)


# ================================================================ 银轨的中线：平捺 → 离地 → 绕过穹顶 → 星
def _track():
    x, y, k = boxes()['道']
    f = lambda px, py: (x + k * px, y - k * py)
    _, _, c, _ = ribbon([(214, 142), (270, 62), (380, 6), (540, -20), (760, -26), (946, -20)], [1] * 6, 60)
    head = np.array([f(*p) for p in c])
    P = head[-1]
    Q = ell(9)
    d = ell(10) - ell(8)
    d /= np.linalg.norm(d)
    t = np.linspace(0, 1, 60)[1:-1, None]
    p1, p2 = P + (np.array([1, 0]) * 176), Q - d * 176
    corner = (1 - t) ** 3 * P + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * Q
    up = ell(np.linspace(9, TH_STAR, 260))
    p = np.vstack([head, corner, up])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    u = np.arange(0, s[-1], 4.0)
    q = np.stack([np.interp(u, s, p[:, i]) for i in (0, 1)], 1)
    n0 = int(s[len(head) - 1] / 4) - 12              # 平捺那一段不动，只把离地后的弯磨顺
    sm = np.stack([gaussian_filter1d(q[:, i], 26, mode='nearest') for i in (0, 1)], 1)
    w = np.clip((np.arange(len(q)) - n0) / 26, 0, 1) * np.clip((len(q) - 1 - np.arange(len(q))) / 26, 0, 1)
    return q * (1 - w[:, None]) + sm * w[:, None]


TRACK = _track()
_S = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(TRACK, axis=0), axis=1))])
LEN = _S[-1]
_d = np.gradient(TRACK, axis=0)
_d /= np.linalg.norm(_d, axis=1, keepdims=True)
_n = np.stack([-_d[:, 1], _d[:, 0]], 1)              # 外侧（在穹顶上朝天）
S_FOOT = float(np.interp(946, np.linspace(214, 946, 60), np.linspace(0, 1, 60)))
_foot = 372 * 1.0                                    # 平捺那一段的弧长（约）


def at(s):
    s = np.asarray(s, float)
    return np.stack([np.interp(s, _S, TRACK[:, i]) for i in (0, 1)], -1)


def nrm(s):
    v = np.stack([np.interp(s, _S, _n[:, i]) for i in (0, 1)], -1)
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


# 轨距：起笔窄，到捺脚最宽，离地以后越远越窄，到星只剩一点
_gs = np.concatenate([[0, 60, 170, 330], 440 + (LEN - 440) * np.array([0, 0.13, 0.30, 0.52, 0.74, 0.90, 0.975, 1])])
_gw = np.array([6, 24, 42, 49, 51, 46, 38, 28, 19, 11, 4.6, 3.0])
GAUGE = PchipInterpolator(_gs, _gw)
S_TOP = float(_S[int(np.argmin(TRACK[:, 1]))])       # 穹顶最高点


def rail_band(s0, s1, off0, off1, n=None):
    """沿轨道的一条带子：两边离中线 off0、off1（轨距的倍数）"""
    n = n or max(12, int((s1 - s0) / 9))
    s = np.linspace(s0, s1, n)
    c, m, g = at(s), nrm(s), GAUGE(s)[:, None]
    return G.polygon(np.vstack([c + m * g * off1, (c + m * g * off0)[::-1]]))


def rails(s0=0.0, s1=None):
    s1 = LEN if s1 is None else s1
    return [rail_band(s0, s1, 0.37, 0.61), rail_band(s0, s1, -0.61, -0.37)]


def tie_list(s0=16.0, s1=None):
    """枕木：间距跟轨距走，越远越密。返回 [(s, Path)]"""
    s1 = LEN - 30 if s1 is None else s1
    out, s = [], s0
    while s < s1:
        g = float(GAUGE(s))
        c, m = at(s), nrm(s)
        d = np.array([-m[1], m[0]])
        h, t = g * 0.80, max(0.9, g * 0.115)
        out.append((s, G.polygon([c + m * h + d * t, c + m * h - d * t, c - m * h - d * t, c - m * h + d * t])))
        s += max(3.2, g * 0.50)
    return out


def star():
    """终点的星"""
    x, y = TRACK[-1]
    a = star4(x, y, 148, 84, 0.085)
    b = star4(x, y, 46, 46, 0.16, 45)
    return a, b


# ================================================================ 列车：在 (弧长, 高) 里画，再贴到轨道上
T_NOSE = S_TOP + 330
REF = 26.0                                            # 轨距等于它时列车是原尺寸


def _on_track(p, s_nose):
    """列车局部坐标 (u, v)：u 从车头往后，v 朝上 → 版面"""
    def f(u, v):
        u = np.asarray(u, float)
        s = s_nose - u * 1.0
        g = GAUGE(s)
        k = 0.62 + 0.38 * g / REF                     # 远处略小
        q = at(s) + nrm(s) * (g * 0.61 + 1.0 + np.asarray(v, float) * k)[..., None]
        return q
    q = Path()
    from kit import polys
    out = []
    for c in polys(p, 0.1):
        # 沿长边加密，好让直线跟着弧弯
        r = []
        for a, b in zip(c, np.roll(c, -1, 0)):
            n = max(1, int(np.linalg.norm(b - a) / 7))
            r += [a + (b - a) * t for t in np.linspace(0, 1, n, endpoint=False)]
        r = np.array(r)
        out.append(f(r[:, 0], r[:, 1]))
    for c in out:
        q.moveTo(*map(float, c[0]))
        for a in c[1:]:
            q.lineTo(*map(float, a))
        q.close()
    return G.simplify(q)


def _wheel(u, r):
    return G.circle(u, r + 1, r)


def train_local():
    """→ dict：body 车身、dark 车身上的暗线、glass 窗、lamp 头灯、wheels"""
    R, P = G.rect, G.polygon
    body, dark, glass, wheels, gold = [], [], [], [], []
    # 机车
    body += [P([(-12, 4), (22, 4), (22, 22)]), R(18, 24, 118, 54), G.circle(20, 39, 15), R(8, 34, 20, 44),
             P([(34, 52), (46, 52), (46, 66), (52, 78), (28, 78), (34, 66)]), G.circle(70, 53, 10), R(62, 40, 78, 54), G.circle(94, 53, 7),
             R(114, 16, 162, 72), P([(106, 70), (170, 70), (166, 78), (112, 78)]), R(14, 17, 162, 25)]
    glass += [R(121, 48, 136, 65), R(141, 48, 156, 65)]
    dark += [R(24, 36, 112, 38.5), R(52, 24, 54, 54), R(84, 24, 86, 54), R(121, 28, 156, 30.5), R(121, 36, 156, 38.5)]
    wheels += [(24, 8), (42, 8), (66, 13), (95, 13), (124, 13), (150, 8)]
    # 煤水车
    body += [R(172, 14, 222, 52), P([(172, 52), (222, 52), (216, 60), (178, 60)]), R(160, 16, 176, 22)]
    dark += [R(180, 30, 214, 32.5), R(180, 39, 214, 41.5)]
    wheels += [(184, 8), (210, 8)]
    # 车厢 ×4：拱顶、连排拱窗
    x = 232
    for i in range(4):
        L = 132
        body += [R(x, 14, x + L, 58), P([(x - 3, 58), (x + L + 3, 58), (x + L - 6, 68), (x + 6, 68)]), P([(x + 22, 67), (x + L - 22, 67), (x + L - 28, 75), (x + 28, 75)]), R(x - 10, 17, x, 24)]
        n = 6
        pw = (L - 16) / n
        for j in range(n):
            a = x + 8 + pw * j + 3.2
            b = a + pw - 6.4
            glass.append(G.union(R(a, 32, b, 46), G.circle((a + b) / 2, 46, (b - a) / 2)))
        dark += [R(x + 5, 25, x + L - 5, 27.2)]
        wheels += [(x + 16, 8), (x + 34, 8), (x + L - 34, 8), (x + L - 16, 8)]
        x += L + 10
    wh = [G.diff(_wheel(u, r), G.circle(u, r + 1, r * 0.36)) for u, r in wheels]
    return dict(body=G.union(body), dark=G.union(dark), glass=G.union(glass), wheels=G.union(wh), length=x)


def train_uv(C, s_nose=None):
    """每个像素在列车局部坐标里的 (u, v)，给车身上金属的明暗分区用"""
    import cv2
    from scipy.spatial import cKDTree
    s_nose = T_NOSE if s_nose is None else s_nose
    gx, gy = np.meshgrid(np.arange(0, W + 6, 6.0), np.arange(0, H + 6, 6.0))
    q = np.stack([gx.ravel(), gy.ravel()], 1)
    _, ix = cKDTree(TRACK).query(q)
    v = ((q - TRACK[ix]) * _n[ix]).sum(1)
    g = GAUGE(_S[ix])
    v = (v - g * 0.61 - 1) / (0.62 + 0.38 * g / REF)
    u = s_nose - _S[ix]
    M = np.float32([[C.scale * 6, 0, 0], [0, C.scale * 6, 0]])
    f = lambda a: cv2.warpAffine(a.reshape(gx.shape).astype(np.float32), M, (C.W, C.H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return f(u), f(v)


def train(s_nose=None):
    s_nose = T_NOSE if s_nose is None else s_nose
    q = train_local()
    out = {k: _on_track(v, s_nose) for k, v in q.items() if k != 'length'}
    s = s_nose + 14
    g = GAUGE(s)
    lp = at(s_nose - 4) + nrm(s_nose - 4) * (g * 0.61 + 1 + 40 * (0.62 + 0.38 * g / REF))
    out['lamp'] = (float(lp[0]), float(lp[1]))
    return out


# ================================================================ 穹顶窗
def dome_outline(grow=0.0):
    """底板的外形：穹顶立在一座站台上。上面和右边贴着银轨走，左边是同一条弧落到地面；
    右下角让给银轨——它从站台边上离开地面，挂在底板外面"""
    s = np.linspace(330, LEN, 220)
    a = at(s) + nrm(s) * (GAUGE(s) * 0.7 + 15 + grow)[:, None]
    th = np.linspace(TH_STAR + 0.4, 181, 60)
    b = ell(th) + np.stack([np.cos(np.radians(th)), -np.sin(np.radians(th))], 1) * (17 + grow)
    yb, x0, x1 = 1026 + grow, b[-1][0], a[0][0]
    y0, y1 = b[-1][1] + 60, a[0][1] - 4
    bez = lambda p0, p1, p2, p3: G.bezier(p0, p1, p2, p3, 40)
    lc = bez((x0, y0), (x0, y0 + 190), (x0 + 120, yb - 10), (x0 + 330, yb))
    mid = bez((x0 + 330, yb), (CX - 300, yb + 16), (CX + 200, yb + 16), (x1 - 250, yb))
    rc = bez((x1 - 250, yb), (x1 - 130, yb - 8), (x1 - 90, y1 + 40), (x1, y1))
    return G.polygon(np.vstack([a, b, lc, mid[1:], rc[1:-1]]))


R0, R1 = 0.565, 0.905                                  # 窗格的内外弧
PANE = [(TH_STAR - 1.5, 'S'), (0, 'T'), (0, 'A'), (0, 'R')]
GAPC = 13.2                                            # 正中一格的半角：留给「崩坏」


def pane_angles():
    """每个字母一格：左边 S T A R，右边 R A I L。外侧的格子宽一些（那里椭圆弯得急）"""
    lw = {'S': 9.6, 'T': 10.4, 'A': 11.0, 'R': 11.2, 'I': 6.6, 'L': 10.0}
    left, right = [], []
    a = 90 + GAPC
    for c in 'RATS':
        left.append((c, a, a + lw[c]))
        a += lw[c]
    a = 90 - GAPC
    for c in 'RAIL':
        right.append((c, a, a - lw[c]))
        a -= lw[c]
    # 角度从左到右递减：字母左边 = 大角度
    return [(c, hi, lo) for c, lo, hi in left[::-1]] + [(c, a0, a1) for c, a0, a1 in right]


def fan_letters():
    """STAR / RAIL：每个字母灌满一格玻璃，顺着穹顶弯"""
    F = font('PlayfairDisplay-Black.ttf')
    out = []
    from kit import polys
    for c, a0, a1 in pane_angles():
        o = F.outline(c)
        x0, y0, x1, y1 = o.bounds
        pad = 0.085 * (a0 - a1)
        q = Path()
        for poly in polys(o, 0.6):
            r = []
            for p, p2 in zip(poly, np.roll(poly, -1, 0)):
                n = max(1, int(np.linalg.norm(p2 - p) / 22))
                r += [p + (p2 - p) * t for t in np.linspace(0, 1, n, endpoint=False)]
            r = np.array(r)
            u, v = (r[:, 0] - x0) / (x1 - x0), (r[:, 1] - y0) / (y1 - y0)
            pts = ell(a0 - pad + (a1 - a0 + 2 * pad) * u, R0 + 0.022 + (R1 - R0 - 0.044) * v)
            q.moveTo(*map(float, pts[0]))
            for t in pts[1:]:
                q.lineTo(*map(float, t))
            q.close()
        out.append((c, G.simplify(q)))
    return out


def ribs():
    """窗棂：两道弧、每格之间一根放射的棂条；末端是和笔画同族的小星"""
    p = []

    def arc(r, w, a0, a1):
        th = np.linspace(a0, a1, 160)
        return G.polygon(np.vstack([ell(th, r + w), ell(th, r)[::-1]]))
    A = pane_angles()
    hi, lo = A[0][1], A[-1][2]
    p += [arc(R1, 0.0062, lo - 9, hi + 9), arc(R1 + 0.020, 0.0030, lo - 9, hi + 9), arc(R0 - 0.006, 0.0062, lo, hi)]
    angs = sorted({round(a, 3) for _, a0, a1 in A for a in (a0, a1)})
    for a in angs:
        u, v = ell(a, R0 - 0.006), ell(a, R1 + 0.022)
        p.append(G.slab(u, v, 3.2))
        p.append(star4(v[0], v[1], 13, 9, 0.18, 90 - a))
    return G.union(p)


def unlaid():
    """星的另一边，还没铺轨的那段弧：一串越来越稀的点"""
    p, th, i = [], TH_STAR + 9.0, 0
    while th < 186:
        x, y = ell(th, 0.985)
        if i % 5 == 4:
            p.append(star4(x, y, 11, 7, 0.18))
        else:
            p.append(G.circle(x, y, 2.3))
        th += 1.55 + 0.10 * i
        i += 1
    return p


def small_text():
    """HONKAI: STAR RAIL：四个字下面的一行底线，左右各一条细线，端头是星"""
    F = font('PlayfairDisplay-Bold.ttf')
    t, size = 'HONKAI: STAR RAIL', 47
    base = 992
    x0, x1 = 742, 2 * CX - 742
    w0 = latin.text_width(F, t, size, 0)
    tr = (x1 - x0 - w0) / (len(t) - 1) / size
    p, w = latin.text_line(F, t, size, x0, base, tracking=tr)
    cap = 0.708 * size
    ym = base - cap / 2
    ln = []
    for sg in (-1, 1):
        a, b = CX + sg * (CX - x0 + 44), CX + sg * 770
        ln.append(G.taper((a, ym), (b, ym), 3.6, 1.2))
        ln.append(star4(a, ym, 15, 11, 0.16))
        ln.append(star4(CX + sg * 670, ym, 9, 7, 0.18))
    return p, G.union(ln)


if __name__ == '__main__':
    import time
    from kit import quick
    import starrail_glyphs as E
    t0 = time.time()

    def tk(n):
        print(f'{time.time() - t0:5.1f}s {n}')
    strokes, info = E.build()
    txt = [s.final for s in strokes if s.id != '道12']
    tk('字')
    tr = train()
    tk('列车')
    a, b = star()
    t, ln = small_text()
    dome = dome_outline()
    fl = [p for _, p in fan_letters()]
    tk('窗')
    rl = rails() + [p for _, p in tie_list()]
    items = [(dome, 62), (fl, 98), (ribs(), 135), (rl, 200, 7), ([tr['body'], tr['wheels']], 215, 5), (tr['dark'], 70), (tr['glass'], 250), (unlaid(), 160),
             (txt, 245, 9), (t, 215), (ln, 180), ([a, b], 250)]
    quick(items, W, H, 'scratch/starrail/bw.png', 0.85, bg=128)
    tk('出图')
    print('轨道长', round(LEN), '最高点', round(S_TOP), '星', TRACK[-1].round(), '右缘', TRACK[:, 0].max().round())
