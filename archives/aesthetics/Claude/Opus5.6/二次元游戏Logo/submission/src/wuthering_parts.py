"""鸣潮 · 字以外的构件：声波形的底板、倒悬之海、倒映的 WAVES、往上落的雨、余波线、小字。"""
import numpy as np
from scipy.ndimage import gaussian_filter1d

from kit import G, Path, font, polys
from wuthering_glyphs import H, K, LEAN, POS, W, W_DEC, W_LAM, cry, curl, drop, put_pts, wave

RAIN = np.array([LEAN, -1.0]) / np.hypot(LEAN, 1)          # 雨的方向：往上，略往右
SEA_X0, SEA_X1 = 96, 2168                                  # 天上那片海：从左上最响的一头，到右上收成一根针
SEA_LAM, SEA_AMP, SEA_DEC, SEA_CURL = 424, 372, 0.225, 0.74      # 波长、振幅、衰减、浪头往前卷多少
SEA_S = 22                                                 # 声源的位置

def needle(x, y0, y1, w, k=0.5):
    """一根针：两头尖，最粗处在 k。沿雨的方向斜"""
    top, bot = np.array([x + LEAN * (640 - y0), y0]), np.array([x + LEAN * (640 - y1), y1])
    m = top + (bot - top) * k
    p = Path()
    p.moveTo(*top)
    p.quadTo(*(m + ((top - m) * 0.25) + (w / 2, 0)), *(m + (w / 2, 0)))
    p.quadTo(*(m + ((bot - m) * 0.35) + (w / 2, 0)), *bot)
    p.quadTo(*(m + ((bot - m) * 0.35) - (w / 2, 0)), *(m - (w / 2, 0)))
    p.quadTo(*(m + ((top - m) * 0.25) - (w / 2, 0)), *top)
    p.close()
    return p


# ================================================================ 底板：这一声的波形
_EX = [112, 170, 235, 310, 390, 520, 640, 760, 900, 1030, 1180, 1320, 1480, 1620, 1760, 1880, 1960, 2030, 2096, 2156]
_EY = [.015, .17, .42, .74, 1.0, .96, 1.0, .90, 1.08, .92, 1.10, .92, 1.08, .92, 1.02, .98, .74, .44, .17, .015]
_BX = [118, 178, 232, 290, 400, 560, 720, 880, 1010, 1130, 1260, 1390, 1520, 1650, 1770, 1880, 1970, 2050, 2110, 2150]
_BY = [6, 90, 290, 418, 452, 440, 456, 436, 380, 350, 404, 466, 402, 416, 372, 250, 156, 74, 26, 6]            # 下半边：左边垫住英文，两个竖脚底下各鼓一下
Y_MID = 636


def _pchip(X, Y, x):
    from scipy.interpolate import PchipInterpolator
    return np.clip(PchipInterpolator(X, Y, extrapolate=False)(np.clip(x, X[0], X[-1])), 0, None)


def envelope(x):
    """上半边的包络（离中线的高度，1≈330）：左边起音陡，一个音节一个音节地鼓起来，右边慢慢落下去"""
    return _pchip(_EX, _EY, x)


def under(x):
    """下半边的包络（像素）"""
    return _pchip(_BX, _BY, x)


def plate(seed=3):
    """→ (实心的身子, 竖条列表)。竖条等距排开、长短跟着包络走，就是示波器上的一声，也是一排雨"""
    rng = np.random.default_rng(seed)
    gx = np.linspace(136, 2134, 320)
    e = envelope(gx)
    q = np.clip((gx - 262) / 190, 0, 1) * np.clip((1960 - gx) / 150, 0, 1)
    q = q * q * (3 - 2 * q)
    hi = np.maximum(330 * e, (Y_MID - sea_top(gx) - 14) * q)       # 中段一直接到海里，字背后不漏底
    top = np.stack([gx + LEAN * hi, Y_MID - hi], 1)
    bot = np.stack([gx - LEAN * under(gx), Y_MID + under(gx)], 1)
    body = G.polygon(np.vstack([top, bot[::-1]]))
    out = []
    pitch = 14.0
    n = int((2140 - 130) / pitch)
    walk = np.convolve(rng.normal(0, 1, n + 7), np.hanning(7) / np.hanning(7).sum(), 'valid')[:n + 1]
    walk = walk / np.abs(walk).max()
    for i in range(n + 1):
        x = 130 + pitch * i
        eb, et = float(under(x)), 330 * float(envelope(x))
        syl = 0.5 + 0.5 * np.sin(x / 47.0 + 1.5 * np.sin(x / 190.0))                  # 音节：一簇长、一簇短
        alt = 1.0 if i % 2 else 0.46
        dn = (11 + 178 * (syl ** 2.6) * (0.80 + 0.40 * walk[i]) * (0.42 + 0.58 * rng.random())) * alt * np.clip(eb / 130, 0.15, 1)
        up = (12 + 118 * ((1 - syl) ** 2.0) * (0.80 - 0.40 * walk[i]) * (0.42 + 0.58 * rng.random())) * alt * np.clip(et / 130, 0.15, 1)
        a, b = min(70.0, eb * 0.8), min(70.0, et * 0.8)
        out.append((x, Y_MID + eb - a, min(Y_MID + eb + dn, 1236), 10.0, a / (a + dn)))
        if x < 345 or x > 1925:                                                       # 上半边只有两头露在海外面
            out.append((x, Y_MID - et - up, Y_MID - et + b, 10.5, up / (up + b)))
    return body, out


# ================================================================ 倒悬之海
_TX = [96, 260, 520, 860, 1240, 1640, 1940, 2168]
_TY = [176, 112, 64, 44, 56, 104, 160, 214]


def sea_top(x):
    """海的上沿：一道往右沉下去的弧（天）"""
    from scipy.interpolate import PchipInterpolator, make_interp_spline
    x = np.asarray(x, float)
    return make_interp_spline(_TX, _TY, k=3)(np.clip(x, _TX[0], _TX[-1]))


# 前后两排浪：(振幅, 相位, 水有多厚, 小浪的比例)。0 是近处那一整片，1 是后面浪谷里露出来的一排
ROWS = [(1.00, 0.00, 94, 0.20), (0.52, 0.50, 116, 0.0)]
NSEA = len(ROWS)


def _sea(x, k=0):
    """→ 上沿 y、水的厚度、往前卷多少、浪高（0–1）。
    就是「鸣」最后那一横的同一条公式，转了 180°：从左上最响的一头往右衰减，浪头朝下、往右卷"""
    x = np.asarray(x, float)
    a, ph, base, sub = ROWS[k]
    u = np.clip(x - SEA_S, 0, None)
    amp = SEA_AMP * a
    h = wave(u, SEA_LAM, amp, SEA_DEC, ph, 1.75)
    h2 = wave(u, SEA_LAM, amp * sub, SEA_DEC, ph + 0.69, 3.2)                          # 大浪背上再起一个小浪
    tl, tr = np.clip((x - SEA_X0) / 190, 0, 1), np.clip((SEA_X1 - x) / 420, 0, 1)
    taper = tl ** 0.75 * tr ** 0.85
    y0 = sea_top(x)
    T = (base * np.exp(-0.16 * u / SEA_LAM) + h + h2 + 4 * np.sin(x / 97 + 1.7 * k)) * taper
    return y0, T, (curl(h, amp, SEA_CURL, 1.9) + (curl(h2, amp * sub, 0.75, 1.6) if sub else 0)) * taper, np.clip(h / (amp * np.exp(-SEA_DEC * u / SEA_LAM)), 0, 1)


def sea_xy(x, k=0, v=1.0):
    """第 k 排浪里的一点：x 是沿着海面的位置，v 从上沿 0 到浪线 1。浪越往下卷得越多"""
    y0, T, c, _ = _sea(x, k)
    return np.asarray(x, float) + c * np.asarray(v) ** 1.9, y0 + T * v


def _span(n=1100):
    return np.linspace(SEA_X0, SEA_X1, n)


def sea_curve(x, k=0):
    """给定 x 处海面有多低（浪头卷过来时取最低的那一层）"""
    a, b = sea_xy(_span(), k)
    x = np.atleast_1d(np.asarray(x, float))
    out = np.array([max([b[i] + (b[i + 1] - b[i]) * (v - a[i]) / (a[i + 1] - a[i] + 1e-9) for i in np.nonzero((a[:-1] - v) * (a[1:] - v) <= 0)[0]], default=float(sea_top(v))) for v in x])
    return out if out.size > 1 else float(out[0])


def crests(k=0):
    """每个浪尖：(x, y, 沿海面的位置)，从最响的数起"""
    X = _span(2200)
    x, y = sea_xy(X, k)
    T = y - sea_top(X)
    out = []
    for n in range(5):
        c = SEA_S + (0.46 + ROWS[k][1] + n) * SEA_LAM
        m = np.abs(X - c) < SEA_LAM * 0.2
        if m.any() and c < SEA_X1 - 40:
            j = np.nonzero(m)[0][np.argmax(T[m])]
            out.append((float(x[j]), float(y[j]), float(X[j])))
    return out


def bend(path, fn, step=5.0):
    """把一个形按 fn(N×2)->N×2 弯过去；直边先切碎，弯得顺"""
    p = Path()
    for c in G.flatten(path, 0.2):
        c = np.vstack([c, c[:1]])
        q = []
        for a, b in zip(c[:-1], c[1:]):
            n = max(1, int(np.ceil(np.linalg.norm(b - a) / step)))
            q.append(a + (b - a) * (np.arange(n) / n)[:, None])
        q = fn(np.vstack(q))
        p.moveTo(*q[0])
        for v in q[1:]:
            p.lineTo(*v)
        p.close()
    return G.simplify(p)


def ribbon(v, w, n=0, k=0, r=(0.03, 0.97)):
    """第 n 个浪头里顺着浪形走的一条亮纹：中间粗、两头收进浪谷"""
    c = SEA_S + (0.46 + ROWS[k][1] + n) * SEA_LAM
    x = np.linspace(c - SEA_LAM * (0.5 - r[0]), c + SEA_LAM * (r[1] - 0.5), 160)
    h = _sea(x, k)[3]
    g = np.clip(h / 0.55, 0, 1) ** 0.8
    a, b = np.stack(sea_xy(x, k, v + w * g), 1), np.stack(sea_xy(x, k, v - w * g), 1)
    return G.simplify(G.polygon(np.vstack([a, b[::-1]])))


def foam(k=0):
    """浪尖的白沫：浪线往里一层，尖上厚、谷里没有，里口是一瓣一瓣的"""
    out = []
    for n, (_, _, c) in enumerate(crests(k)):
        x = np.linspace(c - SEA_LAM * 0.42, c + SEA_LAM * 0.36, 420)
        _, T, _, h = _sea(x, k)
        P1 = np.stack(sea_xy(x, k), 1)
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P1, axis=0), axis=1))])
        lob = 0.45 + 0.55 * np.abs(np.sin(s / (15.5 - 1.4 * n) + 0.8 * np.sin(s / 41 + n))) ** 0.7
        face = np.where(x > c, 1.0, 0.52)                                              # 正面（往前卷的那一侧）厚，背面薄
        w = (3 + 52 * np.exp(-0.17 * n) * np.clip((h - 0.10) / 0.90, 0, 1) ** 1.05 * face) * lob * np.clip(np.minimum(x - x[0], x[-1] - x) / 60, 0, 1)
        P2 = np.stack(sea_xy(x, k, 1 - np.clip(w / np.maximum(T, 1), 0, 0.8)), 1)
        out.append(G.simplify(G.polygon(np.vstack([P1, P2[::-1]]))))
    return out


def sea_layers(top=True):
    """→ [Path…] 从最低一排到最高一排，每排是浪线和上沿之间的整片水。top=False 时上面不封口（算到浪线的距离用）"""
    out = []
    X = _span()
    for k in range(NSEA):
        x, y = sea_xy(X, k)
        p = np.stack([x, y], 1)
        up = np.stack([X, sea_top(X)], 1)[::-1] if top else np.array([[W + 400, sea_top(SEA_X1)], [W + 400, -600], [-400, -600], [-400, sea_top(SEA_X0)]])
        out.append(G.simplify(G.polygon(np.vstack([p, up]))))
    return out


def sea_line(k, w=2.4):
    """第 k 排的浪线：中间粗，两头收成针"""
    x, y = sea_xy(_span(), k)
    p = np.stack([x, y], 1)
    t = np.linspace(0, 1, len(p))
    q = np.stack([0 * t, w * np.clip(np.minimum(t, 1 - t) * 7, 0, 1) / 2], 1)
    return G.polygon(np.vstack([p + q, (p - q)[::-1]]))


# ================================================================ 倒映的 WAVES
def big_waves():
    """天上的海里倒映着 WAVES：上下翻过来，一个字母灌满一个浪头，笔画就是浪里的亮纹。返回 [(字母, Path)…]"""
    F = font('CormorantGaramond-SemiBold.ttf')
    out = []
    for n, c in enumerate('WAVES'):
        g = G.offset(G.simplify(F.outline(c)), 11, 'miter')                       # 加粗一点，压扁后不断
        x0, y0, x1, y1 = g.bounds
        cx = SEA_S + (0.46 + n) * SEA_LAM + (26, 0, -4, 0, -6)[n]
        w = SEA_LAM * (0.70, 0.66, 0.50, 0.50, 0.46)[n]
        lo, hi, flat = 0.13, (0.83, 0.86, 0.92, 0.82, 0.82)[n], (0, 0, 0.80, 0.25, 0.25)[n]
        Tb = float(np.mean(_sea(np.array([cx - w * 0.46, cx + w * 0.46]))[1]))            # 字母两侧那里水有多厚

        def f(p, cx=cx, w=w, b=(x0, y0, x1, y1), Tb=Tb, lo=lo, hi=hi, flat=flat):
            u, v = (p[:, 0] - b[0]) / (b[2] - b[0]), (p[:, 1] - b[1]) / (b[3] - b[1])
            x = cx + (u - 0.5) * w
            T = np.maximum(_sea(x)[1], 1)
            return np.stack(sea_xy(x, 0, (lo + (hi - lo) * v) * (1 - flat + flat * np.minimum(Tb / T, 1))), 1)
        out.append((c, bend(g, f)))
    return out


# ================================================================ 雨：往上落
def rain(seed=12, n=150):
    """→ [(Path 雨丝, 亮度)…]。头朝上，尾巴拖在下面"""
    rng = np.random.default_rng(seed)
    out = []
    for _ in range(n):
        x = rng.normal(1160, 470)
        if not 250 < x < 2010:
            continue
        ys = float(sea_curve(x))
        y0 = ys + rng.uniform(6, 760) ** 1.0
        L = rng.uniform(60, 240)
        y1 = y0 + L
        if y1 > Y_MID + 540 * float(envelope(x)):
            continue
        r = rng.uniform(1.5, 3.4)
        h = np.array([x + LEAN * (640 - y0), y0])
        t = np.array([x + LEAN * (640 - y1), y1])
        out.append((drop(h, t, r, m=5.0, n=30), float(rng.uniform(.35, 1))))
    return out


def risers(seed=5):
    """从每个竖画的笔头往上接进海里的细线，和刚离开笔头的水珠"""
    tips = [(('鸣', (612, 926)), 0), (('潮', (462, 952)), 0), (('潮', (720, 812)), 0), (('潮', (916, 824)), 0), (('鸣', (760, 796)), 0), (('鸣', (422, 760)), 0),
            (('鸣', (66, 662)), 0), (('鸣', (304, 672)), 0), (('潮', (596, 592)), 0)]
    rng = np.random.default_rng(seed)
    lines, beads = [], []
    for (ch, p), _ in tips:
        q = put_pts([p], ch)[0] + (-22, -34)
        x, y = q
        ys = float(sea_curve(x + LEAN * (y - 200)))
        if y - ys < 30:
            continue
        a, b = np.array([x, y - 14]), np.array([x + LEAN * (y - ys), ys])
        lines.append(G.taper(tuple(a), tuple(b), 4.2, 1.3))
        v = rng.uniform(0.30, 0.72)
        c = a + (b - a) * v
        beads.append(drop(c + RAIN * 9, c - RAIN * 30, 6.0))
    return lines, beads


# ================================================================ 余波线、小字
def echoes():
    """那一横底下跟着的两条余波：同一条波，更低更细"""
    out = []
    a, b = cry(700)
    for j, (off, amp) in enumerate(((34, 0.42), (60, 0.22))):
        x = np.linspace(150 + 60 * j, 880 - 30 * j, 500)
        y = 112 - 0.060 * x - off - np.interp(x, [150, 420], [14, 0])
        y = y + wave(x - 20, W_LAM, 150 * amp, W_DEC)
        w = np.interp(x, [150 + 60 * j, 300, 700, 880 - 30 * j], [0.6, 3.6 - j, 2.6 - j * 0.6, 1.0])
        P = np.stack([812 - x, y], 1)
        P = put_pts(P, '鸣')
        out.append(G.polygon(np.vstack([P + np.stack([0 * w, w / 2], 1), (P - np.stack([0 * w, w / 2], 1))[::-1]])))
    return out


def small_text():
    """WUTHERING WAVES：排在余波底下，越靠近声源，字母被波推得越高。返回 [(字母, Path)…]"""
    F = font('CormorantGaramond-SemiBold.ttf')
    t, size = 'WUTHERING WAVES', 56
    x0, x1, base = 300, 846, 1036
    k = size / 1000
    adv = [F.advance(c) * k if c != ' ' else size * 0.30 for c in t]
    tr = (x1 - x0 - sum(adv)) / (len(t) - 1)
    out, x = [], x0
    for c, a in zip(t, adv):
        if c != ' ':
            cx = x + a / 2
            q = (cx - x0) / (x1 - x0)                              # 0 在左（最远），1 靠近声源
            f = lambda u: 12 * u ** 1.3 * np.sin(2 * np.pi * (u - 1) * (x1 - x0) / 205 + 0.4)
            dy = float(f(q))
            sl = float((f(q + 0.02) - f(q - 0.02)) / (0.04 * (x1 - x0)))
            g = F.outline(c).transform(k, 0, 0, -k, -a / 2, 0)
            g = G.rotate(g, np.degrees(np.arctan(-sl)) * 0.8)
            out.append((c, G.simplify(g.transform(1, 0, 0, 1, cx, base - dy - 0.030 * (cx - x0)))))
        x += a + tr
    return out


if __name__ == '__main__':
    import time
    from kit import quick
    import wuthering_glyphs as E
    t0 = time.time()
    st = E.build()
    body, nd = plate()
    ns = [needle(*q) for q in nd]
    sea = sea_layers()
    ln, bd = risers()
    items = [([body] + ns, 60)]
    for p, g in zip(sea[::-1], (84, 112)):
        items += [(p, g)]
    lm = [sea_line(0)]
    items += [(lm, 190), ([p for _, p in big_waves()], 176), (foam(), 236), ([p for p, _ in rain()], 120), (ln + bd, 200), (echoes(), 170), ([s.final for s in st], 248, 8), ([p for _, p in small_text()], 215)]
    quick(items, W, H, 'scratch/wuthering/bw.png', 0.8, bg=140)
    print([tuple(round(v) for v in c) for c in crests(0)], round(time.time() - t0, 1), 's')
