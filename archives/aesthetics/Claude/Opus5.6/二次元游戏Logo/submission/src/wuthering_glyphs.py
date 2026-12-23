"""鸣潮 · 字形。每一笔都是一声：起笔最重，沿笔势按指数衰减，收成针。点是往天上飞的水滴。
笔画在字体单位里画（1000 一格，y 朝上），整组向右斜切后放到版面上（y 朝下）。
forms：底字 → 规则一（重心上提、右倾）→ 规则二（包络）→ 规则三（点变水滴）→ 规则四（框留口）→ 高潮"""
import numpy as np
from scipy.interpolate import CubicSpline

from kit import Char, G, Path, Str, font
from kit import S as _S

W, H = 2200, 1250
K = 0.780                          # 字体单位 → 版面
LEAN = 0.115                       # 整组右倾：雨的方向
AXIS_Y = 330                       # 斜切的不动线（字体单位）
POS = {'鸣': (374, 1002), '潮': (1092, 962)}        # 每个字的 (左, 基线)；「潮」抬高一点，力往上走


def S(type_, part, *pts, w, **kw):
    if not np.isscalar(w) and len(w) == len(pts):
        w = tuple((a + b) / 2 for a, b in zip(w[:-1], w[1:]))
        w = w[0] if len(w) == 1 else w
    return _S(type_, part, *pts, w=w, **kw)


# ================================================================ 底字标注（朱雀仿宋，字体单位）
BASE_STROKES = {
    '鸣': [
        S('竖', '口', (112, 580), (128, 135), w=60),
        S('折', '口', (155, 525), (308, 555), (306, 265), w=(44, 70), name='横折'),
        S('横', '口', (155, 246), (360, 260), w=44),
        S('撇', '鸟', (585, 795), (540, 700), (485, 630), w=(100, 60, 40)),
        S('钩', '鸟', (480, 620), (640, 640), (745, 640), (712, 470), (680, 350), (572, 432), w=(42, 60, 90, 60, 60, 14), name='横折钩'),
        S('点', '鸟', (520, 562), (618, 460), w=70, c=4),
        S('钩', '鸟', (436, 660), (452, 255), (660, 278), (865, 290), (820, 80), (745, -90), (597, 26), w=(60, 60, 46, 80, 60, 70, 14), name='竖折折钩'),
        S('横', '鸟', (285, 88), (765, 112), w=60, c=3),
    ],
    '潮': [
        S('点', '氵', (140, 738), (245, 625), w=80, c=5),
        S('点', '氵', (66, 536), (180, 415), w=80, c=4),
        S('提', '氵', (130, 5), (280, 445), w=70, c=3),
        S('横', '十', (270, 590), (560, 612), (640, 612), w=(44, 80)),
        S('竖', '十', (450, 795), (462, 480), w=64),
        S('竖', '日', (325, 495), (345, 220), w=52),
        S('折', '日', (365, 465), (580, 485), (560, 235), w=(38, 62), name='横折'),
        S('横', '日', (365, 361), (520, 382), w=40),
        S('横', '日', (365, 264), (525, 276), w=40),
        S('横', '十', (210, 108), (540, 135), (615, 140), w=(40, 76)),
        S('竖', '十', (432, 245), (430, -72), w=56),
        S('撇', '月', (690, 670), (698, 400), (640, 140), (485, -78), w=(56, 50, 44, 24)),
        S('钩', '月', (725, 622), (872, 645), (858, 20), (820, -60), (690, 45), w=(42, 60, 56, 70, 14), name='横折钩'),
        S('横', '月', (725, 432), (825, 444), w=44),
        S('横', '月', (712, 252), (838, 264), w=44),
    ],
}


# ================================================================ 笔
def curve(pts, n=72):
    P = np.asarray(pts, float)
    if len(P) == 2:
        return P[0] + (P[1] - P[0]) * np.linspace(0, 1, n)[:, None]
    d = np.linalg.norm(np.diff(P, axis=0), axis=1) ** 0.5
    t = np.concatenate([[0], np.cumsum(d)])
    c = CubicSpline(t, P, bc_type='natural')(np.linspace(0, t[-1], 400))
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))])
    u = np.linspace(0, s[-1], n)
    return np.stack([np.interp(u, s, c[:, i]) for i in (0, 1)], 1)


def envelope(t, w0, keep, rate, tail):
    """一声的包络：起音后按指数往下掉，留一点余音，最后一截收成针"""
    e = keep + (1 - keep) * np.exp(-rate * t)
    cut = np.clip((1 - t) / tail, 0, 1) ** 0.72
    return w0 * e * cut


def _frame(c):
    d = np.gradient(c, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))])
    return d, np.stack([-d[:, 1], d[:, 0]], 1), s


def blade(pts, w0, keep=0.34, rate=2.3, tail=0.42, horn=0.62, side=1, n=72, hook=None):
    """一笔：起笔是斜切的刃口（一侧顶出尖角），沿笔势衰减成针。side=1 尖角在行笔的左侧。
    hook=(钩尖) 时收笔不成针，转过一个尖角挑出去"""
    c = curve(pts, n)
    d, nr, s = _frame(c)
    t = np.linspace(0, 1, n)
    w = envelope(t, w0, keep, rate, 1e-6 if hook is not None else tail)
    if hook is not None:
        w[-1] = w[-2]
    A, B = c + nr * w[:, None] / 2, c - nr * w[:, None] / 2          # A 左侧，B 右侧
    if side < 0:
        A, B = B, A
    q = Path()
    if horn > 0:
        a0 = A[0] - d[0] * w0 * horn                                  # 尖角：顺着起笔的反方向顶出去
        a1 = A[0] - d[0] * w0 * horn * 0.30 + (B[0] - A[0]) * 0.22
        k = max(1, int(np.searchsorted(s, w0 * 0.10)))
        q.moveTo(*a0)
        q.quadTo(*a1, *B[k])
    else:
        k = 0
        q.moveTo(*A[0])
        q.lineTo(*B[0])
    for p in B[k + 1:]:
        q.lineTo(*p)
    if hook is not None:                                              # B 是外侧（右），A 是内侧（左）
        T = np.array(hook, float)
        e, we = d[-1], w[-1]
        ap = (A[-1] + B[-1]) / 2 + e * we * 1.25 + (B[-1] - A[-1]) * 0.10
        q.quadTo(*(B[-1] + e * we * 0.55 + (B[-1] - A[-1]) * 0.05), *ap)
        q.quadTo(*(ap * 0.55 + T * 0.45 + (A[-1] - B[-1]) * -0.02 + e * we * 0.02), *T)
        q.quadTo(*(A[-1] * 0.66 + T * 0.34 + e * we * 0.34), *(A[-1] - e * we * 0.35))
        A = A[:-max(1, int(n * 0.03))]
    for p in A[::-1]:
        q.lineTo(*p)
    q.close()
    return G.simplify(q)


def flat(pts, w, n=48, hook=None, cap=True):
    """规则一时的样子：仿宋的匀粗笔画，斜切端头"""
    P = [np.array(p, float) for p in pts]
    if hook is not None:
        P.append(np.array(hook, float))
        body = curve(pts, n)
        T = P[-1]
        d, nr, s = _frame(body)
        A, B = body + nr * w / 2, body - nr * w / 2                  # 朝下走：A 在右，B 在左
        ap = body[-1] + d[-1] * w * 0.9
        return G.simplify(G.polygon(np.vstack([A, [ap, T], [B[-1] - d[-1] * w * 0.1], B[::-1]])))
    c = curve(pts, n)
    d, nr, s = _frame(c)
    A, B = c + nr * w / 2, c - nr * w / 2
    k = int(np.searchsorted(s, w * 0.5)) if cap else 0
    j = int(np.searchsorted(s, s[-1] - w * 0.3)) if cap else n
    return G.polygon(np.vstack([A[:max(j, 2)], B[k:][::-1]]))


def drop(head, tail, r, m=2.4, n=64):
    """水滴：圆头在前（朝天），尾巴拖在后面收成针"""
    h, t = np.array(head, float), np.array(tail, float)
    L = np.linalg.norm(h - t)
    d = (h - t) / L
    nr = np.array([-d[1], d[0]])
    u = np.linspace(0, np.pi, n)
    x = np.sin(u) * np.sin(u / 2) ** m
    x = x / x.max() * r
    y = (1 - np.cos(u)) / 2 * L
    c = t[None] + d[None] * y[:, None]
    return G.polygon(np.vstack([c + nr * x[:, None], (c - nr * x[:, None])[::-1][1:-1]]))


# ================================================================ 骨架和粗细。每一笔由一到四声组成：(点列, 起音粗细, 尖角在哪一侧, 选项)
HZ, VT = 68, 108
IN = dict(horn=0)                     # 从竖里长出来的横：不带尖角
PARTS = {
    '鸣': [
        [([(66, 662), (78, 420), (94, 176)], VT - 12, -1, dict(tail=0.5))],
        [([(80, 578), (300, 603)], HZ - 6, 1, dict(tail=0.10, keep=0.62, **IN)), ([(304, 672), (296, 470), (272, 236)], VT - 14, -1, dict(tail=0.55))],
        [([(88, 326), (294, 347)], HZ - 8, 1, dict(tail=0.34, keep=0.6, **IN))],
        [([(612, 926), (574, 802), (466, 672)], VT + 4, -1, dict(horn=0.9, tail=0.55))],
        [([(440, 676), (748, 712)], HZ, 1, dict(tail=0.10, keep=0.60, **IN)), ([(760, 796), (752, 640), (716, 474)], VT + 2, -1, dict(keep=0.42, hook=(612, 530)))],
        [([(530, 598), (622, 480)], 86, 1, {})],
        [([(422, 760), (428, 540), (440, 300)], VT, -1, dict(tail=0.06, keep=0.46)), ([(440, 330), (884, 374)], HZ + 6, 1, dict(tail=0.10, keep=0.60, **IN)),
         ([(902, 462), (884, 220), (796, -42)], VT + 8, -1, dict(keep=0.40, hook=(640, 52)))],
        [([(262, 112), (810, 146)], HZ + 10, 1, dict(tail=0.3, keep=0.6))],
    ],
    '潮': [
        [([(126, 806), (238, 668)], 92, 1, {})],
        [([(50, 584), (170, 442)], 92, 1, {})],
        [([(70, -6), (150, 160), (276, 450)], 96, 1, {})],
        [([(256, 650), (672, 700)], HZ + 2, 1, dict(tail=0.46))],
        [([(462, 952), (458, 720), (454, 498)], VT + 2, -1, dict(tail=0.10, keep=0.5, horn=0.8))],
        [([(318, 566), (322, 400), (338, 196)], VT - 20, -1, dict(tail=0.5, keep=0.42))],
        [([(322, 496), (586, 526)], HZ - 16, 1, dict(tail=0.10, keep=0.62, **IN)), ([(596, 592), (588, 420), (564, 206)], VT - 18, -1, dict(tail=0.55, keep=0.42))],
        [([(326, 408), (566, 434)], HZ - 24, 1, dict(tail=0.30, keep=0.62, **IN))],
        [([(332, 316), (566, 342)], HZ - 24, 1, dict(tail=0.30, keep=0.62, **IN))],
        [([(204, 152), (672, 204)], HZ, 1, dict(tail=0.46))],
        [([(444, 290), (442, 80), (434, -186)], VT - 8, -1, dict(tail=0.6, horn=0.3))],
        [([(720, 812), (724, 480), (672, 170), (500, -126)], VT - 6, -1, dict(tail=0.5, rate=1.7, keep=0.42))],
        [([(728, 706), (900, 730)], HZ - 8, 1, dict(tail=0.10, keep=0.62, **IN)), ([(916, 824), (908, 420), (888, -14)], VT + 6, -1, dict(keep=0.42, rate=1.9, hook=(742, 84)))],
        [([(722, 532), (890, 556)], HZ - 18, 1, dict(tail=0.32, keep=0.62, **IN))],
        [([(712, 352), (886, 376)], HZ - 18, 1, dict(tail=0.32, keep=0.62, **IN))],
    ],
}
DROPS = {('鸣', 5): ((588, 632), (552, 462), 42), ('潮', 0): ((186, 838), (136, 624), 50), ('潮', 1): ((106, 620), (52, 380), 47)}
# 规则四：框的收笔往回让，留一道口（这些笔画的收笔缩短多少）
OPEN = {('鸣', 2): 84, ('潮', 8): 88, ('潮', 14): 70, ('潮', 7): 40, ('潮', 13): 44}


def jet(p0, p1, w):
    """提：刚离开水面的一股水——底下宽、贴着水面摊开，往右上抽成针"""
    a, b = np.array(p0, float), np.array(p1, float)
    d = (b - a) / np.linalg.norm(b - a)
    n = np.array([-d[1], d[0]])
    q = Path()
    q.moveTo(*(a + n * w * 0.62 - d * 6))
    q.quadTo(*(a + n * w * 0.30 + d * 74), *(a + d * 210 + n * 15))
    q.quadTo(*(a + d * 340 + n * 3), *b)
    q.quadTo(*(a + d * 300 - n * 16), *(a + d * 150 - n * 25))
    q.quadTo(*(a + d * 40 - n * w * 0.36), *(a - n * w * 0.72 - d * 34))
    q.quadTo(*(a - d * 34), *(a + n * w * 0.62 - d * 6))
    q.close()
    return G.simplify(q)


def shorten(pts, by):
    P = [np.array(p, float) for p in pts]
    d = P[-1] - P[-2]
    L = np.linalg.norm(d)
    P[-1] = P[-1] - d / L * min(by, L * 0.7)
    return P


def stroke(ch, i, stage):
    """stage 1 骨架 / 2 包络 / 3 水滴 / 4 留口"""
    parts = PARTS[ch][i]
    if (ch, i) in DROPS:
        if stage >= 3:
            return drop(*DROPS[ch, i])
        pts, w, sd, _ = parts[0]
        p0, p1 = np.array(pts[0], float), np.array(pts[1], float)                    # 仿宋的点：尖头、往右下变重
        d = (p1 - p0) / np.linalg.norm(p1 - p0)
        n = np.array([-d[1], d[0]])
        q = Path()
        q.moveTo(*p0)
        q.quadTo(*(p0 + (p1 - p0) * 0.5 + n * w * 0.5), *(p1 + n * w * 0.46 - d * 10))
        q.quadTo(*(p1 + n * w * 0.30 + d * 26), *(p1 - n * w * 0.05 + d * 18))
        q.quadTo(*(p0 + (p1 - p0) * 0.6 - n * w * 0.30), *(p0 - n * 7))
        q.close()
        return G.simplify(q)
    if (ch, i) == ('潮', 2) and stage >= 2:
        return jet((104, 26), (292, 486), 100)
    out = []
    for pts, w, sd, o in parts:
        if stage >= 4 and (ch, i) in OPEN:
            pts = shorten(pts, OPEN[ch, i])
        if stage == 1:
            out.append(flat(pts, min(w * 0.72, 66) if w > 80 else w * 0.86, hook=o.get('hook'), cap=o.get('horn', 1) > 0))
        else:
            out.append(blade(pts, w, side=sd, **o))
    return G.union(out)


# ================================================================ 高潮：衰减的波。字里的一横和天上的海面用同一条公式，只差比例
def wave(x, lam=1.0, amp=1.0, decay=1.0, ph=0.0, p=1.12):
    """x ≥ 0 是离声源的距离，ph 是相位（以波长计）。返回波面高度：起音陡，按指数衰减；波峰尖（p 越大越尖）、波谷圆"""
    x = np.asarray(x, float) / lam
    att = 1 - np.exp(-(x / 0.22) ** 2)
    crest = (1 - np.abs(np.sin(np.pi * (x - 0.46 - ph)))) ** p
    return amp * att * np.exp(-decay * x) * (crest - 0.16)


def curl(h, amp, k=0.42, e=1.55):
    """浪头往前卷：越高的地方往传播方向多走一点"""
    return k * amp * (np.clip(h, 0, None) / amp) ** e


SRC = (800, 128)                    # 声源一侧（鸟脚下）的起点，字体单位
W_LAM, W_AMP, W_DEC = 128, 196, 0.36
W_END = 1060                        # 往左一直传到这里（字体单位的长度）


def cry(n=560, x_end=W_END):
    """「鸣」末一横：声音从鸟这边响起，往左传出去。上沿是波峰，下沿起伏小；越远越细，最后是一根线"""
    x = np.linspace(0, x_end, n)
    base = SRC[1] - 0.060 * x                                            # 横画本来就往右上走
    body = np.interp(x, [0, 60, 300, 560, 780, x_end], [58, 64, 46, 17, 6, 2.6])
    up = wave(x, W_LAM, W_AMP, W_DEC)
    lo = wave(x + 6, W_LAM, W_AMP * 0.20, W_DEC)
    cu = curl(up, W_AMP)
    px = SRC[0] - x
    tilt = np.interp(x, [0, 60], [1, 0])                                 # 起头顺着「鸟」的竖切齐
    top = base + body * 0.5 + up
    bot = base - body * 0.5 + lo
    bot = np.minimum(bot, top - np.interp(x, [0, 560, x_end], [4, 6, 2.6]))
    return np.stack([px + tilt * 16 - cu, top], 1), np.stack([px - tilt * 10, bot], 1)


def cry_grow(g, n=170):
    """声音传到一半的样子：g 从 0（还是平的一横）到 1（整道波）。每一帧点数相同，网页里直接插值"""
    x_end = 560 + (W_END - 560) * min(1, g * 1.15)
    x = np.linspace(0, 1, n) ** 1.0 * x_end
    a, b = cry(n, x_end)
    flat_top = SRC[1] - 0.060 * x + np.interp(x, [0, 60, 300, 560, 780, W_END], [58, 64, 46, 17, 6, 2.6]) * 0.5
    front = g * (W_END + W_LAM)                                          # 波走到哪了
    e = np.clip((front - x) / (W_LAM * 1.1), 0, 1)
    e = e * e * (3 - 2 * e)
    top = np.stack([SRC[0] - x + (a[:, 0] - (SRC[0] - x)) * e + np.interp(x, [0, 60], [16, 0]) * (1 - e), flat_top + (a[:, 1] - flat_top) * e], 1)
    fb = SRC[1] - 0.060 * x - (flat_top - (SRC[1] - 0.060 * x))
    bot = np.stack([b[:, 0], fb + (b[:, 1] - fb) * e], 1)
    return np.vstack([top, bot[::-1]])


def cry_path(x_end=W_END, n=900):
    a, b = cry(n, x_end)
    return G.polygon(np.vstack([a, b[::-1]]))


# ================================================================ 放到版面
def M(ch):
    x, y = POS[ch]
    # 斜切：x' = x + LEAN·(yf − AXIS_Y)
    return (K, 0, K * LEAN, -K, x - K * LEAN * AXIS_Y, y)


def put(p, ch):
    a, b, c, d, e, f = M(ch)
    return p.transform(a, b, c, d, e, f)


def put_pts(P, ch):
    a, b, c, d, e, f = M(ch)
    P = np.asarray(P, float)
    return np.stack([a * P[:, 0] + c * P[:, 1] + e, b * P[:, 0] + d * P[:, 1] + f], 1)


def put_base(p, ch):
    """底字：不斜切，正着放在同一个位置"""
    x, y = POS[ch]
    return p.transform(K, 0, 0, -K, x, y)


def build():
    F = font('ZhuqueFangsong-Regular.ttf')
    out = []
    for ch in '鸣潮':
        c = Char(F, ch, BASE_STROKES[ch])
        for i, s in enumerate(c.strokes):
            f0 = put_base(s.piece, ch)
            f1 = put(stroke(ch, i, 1), ch)
            isd = (ch, i) in DROPS
            f2 = f1 if isd else put(stroke(ch, i, 2), ch)
            f3 = put(stroke(ch, i, 3), ch) if isd else f2
            f4 = put(stroke(ch, i, 4), ch) if (ch, i) in OPEN else f3
            forms = [f0, f1, f2, f3, f4]
            tags = (['drop'] if isd or (ch, i) == ('潮', 2) else []) + (['open'] if (ch, i) in OPEN else [])
            if (ch, i) == ('鸣', 7):
                forms.append(put(cry_path(), ch))
                tags.append('cry')
            out.append(Str(f'{ch}{i + 1}', ch, s.type, s.part, s.name, forms, 'main', tags))
    return out


def centers():
    """每一声的中线（版面坐标）和起音粗细，给材质算“离起音多远”"""
    out = []
    for ch in '鸣潮':
        for i, parts in enumerate(PARTS[ch]):
            if (ch, i) in DROPS:
                h, t, r = DROPS[ch, i]
                out.append((f'{ch}{i + 1}', put_pts(curve([h, t], 24), ch)))
            elif (ch, i) == ('鸣', 7):
                a, b = cry(240, W_END)
                out.append((f'{ch}{i + 1}', put_pts((a + b) / 2, ch)))
            else:
                for pts, w, sd, o in parts:
                    out.append((f'{ch}{i + 1}', put_pts(curve(pts, 48), ch)))
    return out


if __name__ == '__main__':
    import sys
    from kit import Word, proof, quick
    out = 'scratch/wuthering/'
    arg = sys.argv[1] if len(sys.argv) > 1 else 'form'
    if arg == 'map':
        proof.stroke_map(Word(font('ZhuqueFangsong-Regular.ttf'), '鸣潮', BASE_STROKES), out + '笔画标注.png', cell=700, cols=2)
    else:
        st = build()
        quick([([s.final for s in st], 25)], W, H, out + 'form.png', 0.8)
        rows = []
        for q in range(6):
            dx, dy = (q % 3) * 1540 - 290, (q // 3) * 900 - 190
            rows += [(G.move(s.forms[min(q, len(s.forms) - 1)] if q < 5 or len(s.forms) > 5 else s.forms[-1], dx, dy), 25) for s in st]
        quick(rows, 4640, 1900, out + 'steps.png', 0.4)
