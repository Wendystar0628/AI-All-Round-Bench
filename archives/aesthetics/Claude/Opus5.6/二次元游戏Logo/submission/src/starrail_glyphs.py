"""星穹铁道 · 字形。宋体的骨架，横是钢轨、竖是立柱，所有衬线都换成四角星的一角。
笔画在字体单位里画（1000 一格，y 朝上），再放到版面上（y 朝下）。
forms：底字 → 规则一（横竖定粗、并到轨线）→ 规则二（衬线变星角）→ 规则三（点变星芒）→ 规则四（长横并双轨）→ 高潮"""
import numpy as np
from kit import Char, G, Path, Str, font
from kit import S as _S

W, H = 2360, 1080
CX = 1170
K = 0.470                         # 主名：字体单位 → 版面
ADV = 470
X0 = CX - 2 * ADV - 26            # 「星」的左边
BASEY = 868                       # 字体单位 y=0 的版面高度
RAIL = BASEY + 41 * K             # 四个字的底横都压在这条轨面上
KS = 0.142                        # 系列名
SBASE = 352

HT = 46                           # 横＝钢轨
VT = 146                          # 竖＝立柱
L1, L2, L3, L0 = 694, 490, 314, -41     # 三条共享的轨线和轨面（字体单位）


# ================================================================ 小画笔
def pen(*cmds):
    p = Path()
    for c in cmds:
        k = c[0]
        if k == 'M':
            p.moveTo(*c[1:])
        elif k == 'L':
            p.lineTo(*c[1:])
        elif k == 'Q':
            p.quadTo(*c[1:])
        elif k == 'C':
            p.cubicTo(*c[1:])
    p.close()
    return G.simplify(p)


def curve(pts, n=48):
    """过点的光滑曲线（向心 Catmull-Rom），返回点串"""
    P = np.asarray(pts, float)
    if len(P) == 2:
        return P[0] + (P[1] - P[0]) * np.linspace(0, 1, n)[:, None]
    d = np.linalg.norm(np.diff(P, axis=0), axis=1) ** 0.5
    t = np.concatenate([[0], np.cumsum(d)])
    from scipy.interpolate import CubicSpline
    cs = CubicSpline(t, P, bc_type='natural')
    return cs(np.linspace(0, t[-1], n))


def ribbon(pts, ws, n=48):
    """中线＋粗细 → 左右两条边（沿行笔方向的左、右）"""
    c = curve(pts, n)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))])
    s /= s[-1]
    k = np.linspace(0, 1, len(ws))
    from scipy.interpolate import PchipInterpolator
    w = PchipInterpolator(k, ws)(s)
    d = np.gradient(c, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    nrm = np.stack([-d[:, 1], d[:, 0]], 1)
    return c + nrm * w[:, None] / 2, c - nrm * w[:, None] / 2, c, d


# ================================================================ 笔画（star=0 宋体的衬线，star=1 四角星的一角）
def heng(x0, x1, y, h=HT, s=1.0, star=1, cap=True):
    """横：一根钢轨，右端立起半颗星"""
    t, b = y + h / 2, y - h / 2
    if not cap:
        return G.rect(x0, b, x1, t)
    if star:
        xp = x1 - 116 * s
        return pen(('M', x0, t), ('L', xp - 96 * s, t), ('Q', xp - 16 * s, t + 8 * s, xp, t + 118 * s),
                   ('Q', xp + 20 * s, t + 6 * s, x1 + 26 * s, b), ('L', x0 + 14, b))
    xp = x1 - 128 * s
    return pen(('M', x0, t), ('L', xp - 72 * s, t), ('L', xp, t + 98 * s), ('L', x1, y + 6), ('Q', x1 + 2, b + 2, x1 - 22 * s, b), ('L', x0 + 8, b))


def top_horn(x, y, w, star, k=1.0):
    """竖的起笔：两只尖角中间内凹；宋体的斜顶"""
    l, r = x - w / 2, x + w / 2
    if star:
        return [('L', l, y + 40 * k), ('Q', l + 22 * k, y - 10 * k, r + 62 * k, y - 26 * k), ('Q', r + 10 * k, y - 38 * k, r, y - 104 * k)]
    return [('L', l, y), ('L', r + 36 * k, y - 18 * k), ('Q', r + 34 * k, y - 44 * k, r, y - 48 * k)]


def foot(x, y, w, star, k=1.0):
    """竖的收笔（从右边画到左边）"""
    l, r = x - w / 2, x + w / 2
    if star:
        return [('L', r, y + 52 * k), ('Q', l + 40 * k, y + 22 * k, l, y - 34 * k)]
    return [('L', r, y + 34 * k), ('Q', x + w * 0.1, y, l, y)]


def shu(x, y0, y1, w=VT, star=1, free=True, horn=1.0):
    """竖"""
    l, r = x - w / 2, x + w / 2
    f = foot(x, y1, w, star) if free else [('L', r, y1), ('L', l, y1)]
    return pen(('M', l, y1 + 60), *top_horn(x, y0, w, star, horn), *f)


def zhe(x0, xr, y, y1, w=VT, h=HT, star=1, free=True, s=1.0, hook=None):
    """横折：横走到右边立起星角，折下来是立柱。hook = (钩底 y, 钩尖 x, 钩尖 y) 时底下带钩"""
    t, b = y + h / 2, y - h / 2
    l, r = xr - w / 2, xr + w / 2
    if star:
        xp = xr - 14
        head = [('M', x0, b), ('L', x0, t), ('L', xp - 92 * s, t), ('Q', xp - 16 * s, t + 8 * s, xp, t + 116 * s),
                ('Q', xp + 22 * s, t + 10 * s, r + 66 * s, y - 14), ('Q', r + 8, y - 26, r, y - 96)]
    else:
        xp = xr - 24
        head = [('M', x0, b), ('L', x0, t), ('L', xp - 68 * s, t), ('L', xp, t + 74 * s), ('L', r + 38 * s, y - 14), ('Q', r + 30 * s, y - 38, r, y - 44)]
    if hook:
        yb, xt, yt = hook
        if star:
            tail = [('L', r, yb + 128), ('C', r, yb + 34, r - 60, yb - 4, l - 26, yb - 30),
                    ('Q', l - 34, yt - 20, xt - 26, yt + 6), ('Q', l - 6, yt - 10, l, yt + 62)]
        else:
            tail = [('L', r, yb + 128), ('C', r, yb + 34, r - 60, yb, l - 26, yb),
                    ('Q', l - 30, yt - 12, xt, yt - 8), ('L', xt, yt + 4), ('L', l - 12, yt), ('Q', l, yt, l, yt + 14)]
    else:
        tail = foot(xr, y1, w, star) if free else [('L', r, y1), ('L', l, y1)]
    return pen(*head, *tail, ('L', l, b))


def pie(pts, ws, star=1, k=1.0, n=48):
    """撇：起笔两只尖角，收笔是针。pts 从上往下"""
    L, R, c, d = ribbon(pts, ws, n)
    # 朝下行笔时，屏幕左边是“右手边”
    if d[0][1] < 0:
        L, R = R, L                                         # L = 屏幕左
    a, b = L[0], R[0]
    w = np.linalg.norm(b - a)
    e = (b - a) / max(w, 1e-6)                              # 端头方向（左 → 右）
    u = np.array([-e[1], e[0]])                             # 端头朝上
    i = max(2, int(np.searchsorted(np.cumsum(np.r_[0, np.linalg.norm(np.diff(R, axis=0), axis=1)]), 92 * k)))
    q = [('M', *L[0])]
    if star:
        q += [('L', *(a + u * 46 * k)), ('Q', *(a + e * w * 0.16 + u * -8 * k), *(b + e * 58 * k - u * 8 * k)), ('Q', *(b + e * 6 * k - u * 26 * k), *R[i])]
    else:
        q += [('L', *(a + u * 18 * k)), ('L', *(b + e * 34 * k - u * 2 * k)), ('Q', *(b + e * 28 * k - u * 28 * k), *R[i])]
    q += [('L', *p) for p in R[i + 1:]]
    q += [('L', *p) for p in L[::-1][:-1]]
    return pen(*q)


def ti(pts, ws, star=1, k=1.0):
    """提：左边起笔两只尖角，往右上收成针"""
    L, R, c, d = ribbon(pts, ws, 40)                        # L 在上，R 在下
    a, b = L[0], R[0]
    e = (a - b) / np.linalg.norm(a - b)
    u = -d[0]
    q = [('M', *a)]
    if star:
        q += [('L', *(a + u * 34 * k + e * 10 * k)), ('Q', *((a + b) / 2 - u * 20 * k), *(b + u * 26 * k - e * 34 * k)), ('Q', *(b - u * 8 * k), *R[4])]
    else:
        q += [('L', *(b)), ('L', *R[4])]
    q += [('L', *p) for p in R[5:]] + [('L', *p) for p in L[::-1][:-1]]
    return pen(*q)


def na(pts, ws, star=1, flare=(0, 0)):
    """捺：起笔是针，收笔两只角中间内凹"""
    L, R, c, d = ribbon(pts, ws, 44)
    a, b = L[-1], R[-1]                                     # a 在右上，b 在左下
    e = d[-1]
    if star:
        dn = (b - a) / np.linalg.norm(b - a)
        end = [('L', *(a + e * 52 - dn * 4)), ('Q', *((a + b) / 2 - e * 22), *(b + dn * 34 - e * 14))]
        R = R[:-5]
    else:
        end = [('L', *(a + e * 10)), ('Q', *((a + b) / 2 - e * 12), *b)]
    q = [('M', *L[0])] + [('L', *p) for p in L[1:]] + end + [('L', *p) for p in R[::-1]]
    return pen(*q)


def dian(p0, p1, w, star=1, belly=0.60, waist=0.24):
    """点：star=0 是宋体的水滴，star=1 是一头长一头短的四角星芒"""
    p0, p1 = np.array(p0, float), np.array(p1, float)
    v = p1 - p0
    Ln = np.linalg.norm(v)
    d = v / Ln
    n = np.array([-d[1], d[0]])
    m = p0 + d * Ln * belly
    if star:
        A, B = p0 - d * 40, p1 + d * 40
        s1, s2 = m + n * w * 0.74, m - n * w * 0.74
        g = waist * w
        ca, cb = m - d * Ln * 0.17, m + d * Ln * 0.10
        return pen(('M', *A), ('Q', *(ca + n * g), *s1), ('Q', *(cb + n * g), *B), ('Q', *(cb - n * g), *s2), ('Q', *(ca - n * g), *A))
    q0, q1 = p0 + n * 6, p0 - n * 6
    e = p1 - d * w * 0.12
    return pen(('M', *q0), ('C', *(p0 + d * Ln * .35 + n * w * .34), *(m + n * w * .62), *(e + n * w * .30)),
               ('C', *(p1 + n * w * .06), *(p1 - n * w * .30), *(e - n * w * .40)), ('C', *(m - n * w * .60), *(p0 + d * Ln * .3 - n * w * .22), *q1))


def bar2(x0, x1, y, s=1.0, g=25, h=23, cap=True):
    """规则四：最长的那一横并成双轨。上轨照旧带星角，下轨是一条平行的细线"""
    a = heng(x0, x1, y + (h + g) / 2, h, s) if cap else G.rect(x0, y + g / 2, x1, y + g / 2 + h)
    b = G.rect(x0 + 14, y - g / 2 - h, x1 + 26 * s, y - g / 2)
    return a, b


# ================================================================ 底字标注（思源宋体 Heavy，字体单位）
def S(type_, part, *pts, w, **kw):
    """粗细按点给的，换成底座要的“每段一个”"""
    if not np.isscalar(w) and len(w) == len(pts):
        w = tuple((a + b) / 2 for a, b in zip(w[:-1], w[1:]))
        w = w[0] if len(w) == 1 else w
    return _S(type_, part, *pts, w=w, **kw)


BASE_STROKES = {
    '星': [
        S('竖', '日', (258, 845), (258, 413), w=150),
        S('折', '日', (334, 769), (761, 769), (761, 430), w=(30, 155), name='横折'),
        S('横', '日', (334, 629), (684, 629), w=30),
        S('横', '日', (334, 485), (684, 485), w=30),
        S('撇', '生', (310, 420), (230, 290), (140, 180), (55, 108), w=(160, 130, 70, 14)),
        S('横', '生', (310, 285), (715, 285), (905, 300), w=(30, 190)),
        S('横', '生', (183, 133), (715, 133), (905, 150), w=(30, 170)),
        S('竖', '生', (518, 450), (518, -22), w=154),
        S('横', '生', (38, -40), (770, -40), (970, -24), w=(30, 170)),
    ],
    '穹': [
        S('点', '穴', (420, 850), (510, 735), w=170),
        S('点', '穴', (125, 790), (142, 700), (95, 600), w=(20, 60, 150)),
        S('钩', '穴', (165, 705), (880, 712), (805, 605), w=(30, 110, 24), name='横钩'),
        S('撇', '穴', (380, 610), (230, 520), (45, 418), w=(150, 80, 14), c=2),
        S('点', '穴', (538, 645), (700, 590), (850, 490), w=(20, 60, 150), name='捺点'),
        S('折', '弓', (240, 467), (698, 467), (698, 262), w=(30, 135), name='横折'),
        S('横', '弓', (345, 325), (632, 325), w=30),
        S('钩', '弓', (250, 360), (195, 175), (790, 188), (765, 60), (680, -50), (460, 42), w=(110, 120, 30, 150, 140, 14), name='竖折折钩'),
    ],
    '铁': [
        S('撇', '钅', (205, 810), (130, 620), (18, 464), w=(150, 100, 14)),
        S('横', '钅', (215, 678), (430, 678), w=30),
        S('横', '钅', (95, 514), (412, 514), w=30),
        S('横', '钅', (35, 310), (432, 310), w=30),
        S('提', '钅', (228, 500), (228, 60), (300, 70), (425, 182), w=(135, 135, 110, 12), name='竖提'),
        S('撇', '失', (520, 740), (470, 580), (396, 430), w=(110, 80, 14)),
        S('横', '失', (490, 589), (945, 589), w=30),
        S('横', '失', (418, 343), (983, 343), w=30),
        S('撇', '失', (682, 857), (682, 500), (640, 250), (520, 50), (352, -86), w=(136, 136, 125, 95, 16)),
        S('捺', '失', (732, 330), (800, 130), (925, 0), w=(12, 95, 150)),
    ],
    '道': [
        S('点', '首', (408, 855), (510, 690), w=140, c=4),
        S('撇', '首', (770, 830), (655, 682), w=(160, 24)),
        S('横', '首', (322, 664), (965, 664), w=30),
        S('撇', '首', (620, 650), (572, 560), w=(150, 60)),
        S('竖', '自', (457, 614), (457, 85), w=136),
        S('折', '自', (525, 545), (797, 545), (797, 92), w=(30, 138), name='横折'),
        S('横', '自', (525, 423), (728, 423), w=30),
        S('横', '自', (525, 301), (728, 301), w=30),
        S('横', '自', (525, 177), (728, 177), w=30),
        S('点', '辶', (75, 832), (235, 590), w=150, c=2),
        S('折', '辶', (28, 474), (214, 474), (214, 120), (60, -22), w=(30, 130, 130, 150), name='横折折撇'),
        S('捺', '辶', (242, 118), (330, 20), (500, -14), (940, -10), w=(16, 100, 125, 130), name='平捺'),
    ],
    '崩': [
        S('竖', '山', (495, 856), (495, 641), w=146),
        S('折', '山', (180, 816), (180, 641), (745, 641), w=(143, 30), name='竖折'),
        S('竖', '山', (818, 813), (818, 590), w=146),
        S('撇', '月', (168, 582), (168, 250), (120, 60), (22, -92), w=(135, 135, 105, 14)),
        S('钩', '月', (235, 517), (404, 517), (404, 0), (340, -58), (228, 40), w=(30, 136, 136, 90, 12), name='横折钩'),
        S('横', '月', (235, 359), (342, 359), w=30),
        S('横', '月', (228, 198), (342, 198), w=30),
        S('撇', '月', (605, 582), (605, 250), (556, 60), (446, -92), w=(135, 135, 105, 14)),
        S('钩', '月', (672, 517), (846, 517), (846, 0), (780, -58), (658, 40), w=(30, 136, 136, 90, 12), name='横折钩'),
        S('横', '月', (672, 359), (778, 359), w=30),
        S('横', '月', (665, 198), (778, 198), w=30),
    ],
    '坏': [
        S('横', '土', (30, 560), (462, 560), w=30),
        S('竖', '土', (229, 842), (229, 260), w=140),
        S('提', '土', (60, 145), (230, 215), (432, 350), w=(170, 130, 12)),
        S('横', '不', (358, 741), (985, 741), w=30),
        S('撇', '不', (665, 727), (610, 520), (470, 270), (286, 82), w=(165, 150, 100, 12)),
        S('竖', '不', (638, 533), (638, -95), w=144),
        S('点', '不', (725, 460), (900, 200), w=160, c=2),
    ],
}


# ================================================================ 成品（star 的函数：0 宋体衬线，1 星角）
def draw(ch, i, st, dot, dbl):
    """第 i 笔。st 衬线，dot 点是否已经换成星芒，dbl 长横是否已并双轨。返回 Path 或 [Path, Path]（双轨）"""
    V = VT
    if ch == '星':
        if i == 0:
            return shu(258, 838, 402, V, st)
        if i == 1:
            return zhe(258, 765, 764, 418, V, star=st)
        if i in (2, 3):
            return heng(258, 765, (627, L2)[i - 2], cap=False)
        if i == 4:
            return pie([(316, 436), (246, 296), (150, 180), (40, 88)], (140, 124, 72, 4), st)
        if i == 5:
            return heng(238, 912, L3, star=st, s=0.94)
        if i == 6:
            return heng(182, 896, 140, star=st, s=0.94)
        if i == 7:
            return shu(518, 446, L0, V, st, free=False)
        if i == 8:
            return bar2(30, 962, L0) if dbl else heng(30, 962, L0, star=st)
    if ch == '穹':
        if i == 0:
            return dian((416, 900), (512, 724), 130, dot)
        if i == 1:
            return dian((132, 800), (84, 548), 132, dot, belly=0.66)
        if i == 2:
            y, t, b = L1, L1 + HT / 2, L1 - HT / 2
            if st:
                return pen(('M', 118, b), ('L', 118, t), ('L', 764, t), ('Q', 842, t + 8, 860, t + 118), ('Q', 882, t + 6, 1004, y - 14), ('Q', 868, y - 32, 764, 560), ('Q', 792, 640, 794, b))
            return pen(('M', 118, b), ('L', 118, t), ('L', 778, t), ('L', 850, t + 82), ('L', 978, y - 16), ('Q', 968, y - 34, 934, y - 36), ('L', 778, 604), ('L', 790, b))
        if i == 3:
            return pie([(372, 640), (250, 520), (36, 408)], (132, 88, 4), st)
        if i == 4:
            return dian((536, 650), (896, 488), 112, dot, belly=0.66)
        if i == 5:
            return zhe(222, 690, L2 - 36, 236, V - 8, star=st, s=0.70)
        if i == 6:
            return heng(280, 690, L3 - 2, cap=False)
        if i == 7:
            y, t, b = 176, 176 + HT / 2, 176 - HT / 2
            if dbl:
                hh, g = 23, 25
                t2, b2 = y + g / 2 + hh, y + g / 2
                up = pen(('M', 176, 432), ('Q', 200, 366, 356, 326), ('Q', 312, 318, 298, 262), ('L', 287, t2), ('L', 694, t2), ('Q', 768, t2 + 6, 784, t2 + 104), ('Q', 806, t2 + 6, 922, y - 16),
                         ('Q', 868, y - 26, 858, 116), ('C', 830, -36, 760, -84, 586, -122), ('Q', 574, -16, 430, 36), ('Q', 560, 26, 610, 28), ('C', 660, 30, 694, 100, 712, b2),
                         ('L', 270, b2), ('Q', 240, b2 - 14, 222, b - 62), ('Q', 190, 144, 84, 172), ('Q', 142, 180, 150, 216))
                return up, G.rect(262, y - g / 2 - hh, 688, y - g / 2)
            if st:
                return pen(('M', 176, 432), ('Q', 200, 366, 356, 326), ('Q', 312, 318, 298, 262), ('L', 284, t), ('L', 694, t), ('Q', 768, t + 6, 784, t + 104), ('Q', 806, t + 6, 922, y - 16),
                           ('Q', 868, y - 26, 858, 116), ('C', 830, -36, 760, -84, 586, -122), ('Q', 574, -16, 430, 36), ('Q', 560, 26, 610, 28), ('C', 660, 30, 688, 90, 704, b),
                           ('L', 266, b), ('Q', 240, b - 4, 222, b - 62), ('Q', 190, 144, 84, 172), ('Q', 142, 180, 150, 216))
            return pen(('M', 196, 404), ('L', 346, 338), ('L', 312, 326), ('L', 284, t), ('L', 698, t), ('L', 772, t + 68), ('L', 892, y - 14), ('Q', 884, y - 34, 854, y - 38),
                       ('C', 830, -20, 770, -94, 604, -94), ('Q', 602, 8, 456, 36), ('L', 456, 48), ('L', 610, 38), ('C', 660, 40, 690, 100, 706, b), ('L', 278, b), ('L', 232, 110), ('L', 110, 186), ('L', 152, 212))
    if ch == '铁':
        if i == 0:
            return pie([(176, 846), (120, 640), (4, 446)], (122, 96, 4), st, k=0.8)
        if i == 1:
            return heng(140, 432, L1 - 6, star=st, s=0.74)
        if i == 2:
            return heng(84, 404, L2 + 20, star=st, s=0.76)
        if i == 3:
            return heng(20, 398, L3, star=st, s=0.76)
        if i == 4:
            l, r = 158, 158 + V - 10
            if st:
                return pen(('M', l, L2 + 20), ('L', r, L2 + 20), ('L', r, 116), ('Q', 330, 132, 452, 214), ('Q', 372, 74, 288, -18), ('Q', 252, -56, 236, -112), ('Q', 196, -14, 82, 44), ('Q', 146, 60, l, 140))
            return pen(('M', l, L2 + 20), ('L', r, L2 + 20), ('L', r, 128), ('L', 426, 188), ('L', 428, 178), ('L', 244, -38), ('Q', 240, -66, 218, -78), ('L', 114, 58), ('Q', 158, 78, l, 114))
        if i == 5:
            return pie([(528, 764), (490, 600), (412, 424)], (108, 82, 4), st, k=0.76)
        if i == 6:
            return heng(486, 938, 574, star=st, s=0.94)
        if i == 7:
            return bar2(440, 974, L3) if dbl else heng(440, 974, L3, star=st)
        if i == 8:
            w = V - 4
            L, R, c, d = ribbon([(684, 700), (683, 480), (646, 250), (530, 50), (330, -104)], (w, w, 130, 92, 4), 60)
            L, R = R, L
            q = [('M', 684 - w / 2, 700)] + top_horn(684, 852, w, st) + [('L', *p) for p in R] + [('L', *p) for p in L[::-1]]
            return pen(*q)
        if i == 9:
            return na([(724, 330), (764, 200), (834, 84), (920, 0)], (6, 74, 124, 150), st)
    if ch == '道':
        if i == 0:
            return dian((388, 884), (500, 716), 124, dot)
        if i == 1:
            return pie([(716, 866), (682, 780), (616, L1 + 6)], (112, 74, 14), st, k=0.74)
        if i == 2:
            return bar2(312, 976, L1) if dbl else heng(312, 976, L1, star=st)
        if i == 3:
            return pen(('M', 556, L1), ('L', 690, L1), ('Q', 646, 624, 584, 556), ('L', 540, 556), ('Q', 556, 610, 556, L1))
        if i == 4:
            return shu(456, 606, 70, V - 10, st, horn=0.86)
        if i == 5:
            return zhe(456, 800, 552, 76, V - 10, star=st, s=0.92)
        if i in (6, 7, 8):
            return heng(456, 800, (433, L3, 195)[i - 6], cap=False)
        if i == 9:
            return dian((66, 850), (246, 596), 142, dot, belly=0.66)
        if i == 10:
            l, r = 146, 146 + V - 12
            t, b = L2 + HT / 2, L2 - HT / 2
            if st:
                return pen(('M', 14, b), ('L', 14, t), ('L', 108, t), ('Q', 182, t + 8, 200, t + 112), ('Q', 222, t + 8, 344, L2 - 16), ('Q', r + 8, L2 - 28, r, L2 - 98), ('L', r, 128),
                           ('Q', 236, 96, 180, 30), ('Q', 134, -30, 122, -114), ('Q', 92, -8, 4, 48), ('Q', 72, 62, l, 126), ('L', l, b))
            return pen(('M', 22, b), ('L', 22, t), ('L', 130, t), ('L', 196, t + 76), ('L', 330, L2 - 14), ('Q', 320, L2 - 36, r, L2 - 42), ('L', r, 124),
                       ('L', 118, -70), ('Q', 118, -88, 105, -95), ('L', 15, 50), ('L', l, 124), ('L', l, b))
        if i == 11:
            L, R, c, d = ribbon([(214, 142), (270, 62), (380, 6), (540, -20), (760, -26), (946, -20)], (10, 74, 110, 122, 126, 128), 60)
            e = [('L', 1012, 62), ('Q', 940, 10, 900, -112)] if st else [('L', 980, 55), ('Q', 912, 16, 890, -78)]
            return pen(('M', *L[0]), *[('L', *p) for p in L[1:-1]], *e, *[('L', *p) for p in R[::-1][3:]])
    if ch == '崩':
        V = VT + 2
        Hh = HT + 8
        if i == 0:
            return shu(494, 872, 640, V, st, free=False)
        if i == 1:
            t, b = 640 + Hh / 2, 640 - Hh / 2
            l, r = 104, 104 + V
            hd = top_horn(l + V / 2, 822, V, st)
            if dbl:
                hh, g = 25, 28
                t2 = 640 + g / 2 + hh
                a = pen(('M', l, 700), *hd, ('L', r, t2), ('L', 818, t2), ('L', 818, t2 - hh), ('L', r, t2 - hh), ('L', r - 20, t2 - hh), ('Q', r - 40, 640, 208, 560), ('Q', 160, 626, 58, 640), ('Q', 100, 656, l, 700))
                return a, G.rect(r + 6, 640 - g / 2 - hh, 818, 640 - g / 2)
            if st:
                return pen(('M', l, 700), *hd, ('L', r, t), ('L', 818, t), ('L', 818, b), ('L', r, b), ('Q', r - 30, b - 4, 208, 560), ('Q', 160, 626, 58, 640), ('Q', 100, 656, l, 700))
            return pen(('M', l, 672), *hd, ('L', r, t), ('L', 818, t), ('L', 818, b), ('L', r + 4, b), ('L', 212, 566), ('L', 70, 636), ('L', l, 672))
        if i == 2:
            return shu(820, 818, 590, V, st)
        k = (i - 3) % 4
        dx = 0 if i < 7 else 438
        if k == 0:
            w = V - 12
            L, R, c, d = ribbon([(170 + dx, 470), (168 + dx, 260), (124 + dx, 60), (0 + dx, -112)], (w, w, 108, 4), 50)
            L, R = R, L
            return pen(('M', *L[0]), ('L', 170 + dx - w / 2, 480), *top_horn(170 + dx, 566, w, st, 0.8), *[('L', *p) for p in R], *[('L', *p) for p in L[::-1]])
        if k == 1:
            return zhe(170 + dx, 404 + dx, 508, 0, V - 12, Hh - 4, st, s=0.8, hook=(-94, 222 + dx, 40))
        return heng(170 + dx, 404 + dx, (354, 196)[k - 2], Hh - 4, cap=False)
    if ch == '坏':
        V = VT + 2
        Hh = HT + 8
        if i == 0:
            return heng(22, 446, 554, Hh, star=st, s=0.86)
        if i == 1:
            return shu(230, 852, 250, V - 4, st, free=False)
        if i == 2:
            return ti([(66, 134), (236, 216), (450, 368)], (176, 126, 4), st)
        if i == 3:
            return bar2(352, 966, 732, g=28, h=25) if dbl else heng(352, 966, 732, Hh, star=st)
        if i == 4:
            L, R, c, d = ribbon([(666, 732), (612, 520), (470, 270), (266, 60)], (158, 146, 98, 4), 50)
            L, R = R, L
            return pen(('M', *L[0]), *[('L', *p) for p in R], *[('L', *p) for p in L[::-1]])
        if i == 5:
            l, r = 640 - V / 2 + 2, 640 + V / 2 - 2
            hd = [('L', l, 420), ('L', 600, 560), ('L', 672, 560), ('Q', r + 2, 528, r + 58, 514), ('Q', r + 8, 502, r, 432)] if st else [('L', l, 420), ('L', 600, 560), ('L', 672, 548), ('L', r + 34, 520), ('Q', r + 28, 496, r, 494)]
            return pen(('M', l, 300), *hd, *foot(640, -92, V - 4, st))
        if i == 6:
            return dian((716, 486), (936, 168), 150, dot, belly=0.68)
    raise KeyError((ch, i))


LONG = {'星': 8, '穹': 7, '铁': 7, '道': 2, '崩': 1, '坏': 3}        # 每个字最长的一横：并双轨
DOTS = {'穹': (0, 1, 4), '道': (0, 9), '坏': (6,)}


def put(p, x, y, k):
    return p.transform(k, 0, 0, -k, x, y)


def flat(q):
    return G.union(list(q)) if isinstance(q, (tuple, list)) else q


def boxes():
    """每个字的 (左, 基线, 比例)"""
    out = {}
    for j, ch in enumerate('星穹铁道'):
        out[ch] = (X0 + j * ADV + (0, 0, 4, 10)[j], BASEY, K)
    w = 1000 * KS
    out['崩'] = (CX - w - 2, SBASE, KS)
    out['坏'] = (CX + 2, SBASE, KS)
    return out


def build():
    """→ (strokes, info)"""
    F = font('SourceHanSerifCN-Heavy.otf')
    bx = boxes()
    strokes = []
    for ch in '星穹铁道崩坏':
        x, y, k = bx[ch]
        c = Char(F, ch, BASE_STROKES[ch])
        for i, s in enumerate(c.strokes):
            f0 = put(s.piece, x, y, k)
            isdot = i in DOTS.get(ch, ())
            f1 = put(flat(draw(ch, i, 0, 0, 0)), x, y, k)
            f2 = f1 if isdot else put(flat(draw(ch, i, 1, 0, 0)), x, y, k)
            f3 = put(flat(draw(ch, i, 1, 1, 0)), x, y, k) if isdot else f2
            f4 = put(flat(draw(ch, i, 1, 1, 1)), x, y, k) if LONG[ch] == i else f3
            tags = (['dot'] if isdot else []) + (['long'] if LONG[ch] == i else [])
            strokes.append(Str(f'{ch}{i + 1}', ch, s.type, s.part, s.name, [f0, f1, f2, f3, f4], 'main' if ch in '星穹铁道' else 'series', tags))
    return strokes, {'boxes': bx}


if __name__ == '__main__':
    import sys
    from kit import Word, proof, quick
    out = 'scratch/starrail/'
    import os
    os.makedirs(out, exist_ok=True)
    arg = sys.argv[1] if len(sys.argv) > 1 else 'form'
    if arg == 'map':
        proof.stroke_map(Word(font('SourceHanSerifCN-Heavy.otf'), '星穹铁道崩坏', BASE_STROKES), out + '笔画标注.png', cell=460, cols=3)
    else:
        strokes, info = build()
        rows = []
        for q in range(5):
            rows.append((G.move(G.union([s.forms[q] for s in strokes if s.group == 'main']), 0, -400 + q * 500), 25))
            rows.append((G.move(G.union([s.forms[q] for s in strokes if s.group == 'series']).transform(1.3, 0, 0, 1.3, 0, 0), 740, -260 + q * 500), 25))
        quick(rows, W + 400, 2560, out + 'steps.png', 0.56)
        quick([(G.union([s.final for s in strokes]), 25)], W, H, out + 'form.png', 0.85)
