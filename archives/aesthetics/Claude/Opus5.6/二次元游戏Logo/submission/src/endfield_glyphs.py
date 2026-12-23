"""终末地 · 字形。一套预制构件：梁（横）、柱（竖）、45° 斜撑（撇捺点），接口留装配缝。
版面坐标，y 朝下。forms：底字 → 规则一 → 规则二 → 规则三 → （高潮／呼应）成品；装配缝单独存，按宽度生长。"""
import numpy as np
from kit import Char, G, S, Str, font, half

# ---------------------------------------------------------------- 版面上的结构线
W, H = 2200, 1130
CX = 1100                       # 桩的中线
TOP, BASE = 360, 820            # 终、地的上下沿
BEAM = 348                      # 主梁（末的顶横）中线
L2 = 505                        # 二梁：三个字的横都对到这条线
L3 = 795                        # 底梁
GAP = 11                        # 装配缝
V, HB, DG = 58, 50, 54          # 柱、梁、斜撑的粗细
PILE = 78                       # 桩
BOXW = 426
X1, X3 = 360, 1840 - BOXW       # 终、地的左沿
SER = 0.2130                    # 系列名的缩放
SX, SY = 360, 300 - 460 * SER   # 系列名的左上角
SADV = 426 * SER + 15


def u(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v) + 1e-12)


def rot(d, deg):
    t = np.radians(deg)
    return np.array([d[0] * np.cos(t) - d[1] * np.sin(t), d[0] * np.sin(t) + d[1] * np.cos(t)])


def member(pts, w, e0='n', e1='n', clip=None):
    """一根构件：沿折线扫出来，转角尖接。端头 n 平头 / h 水平切 / v 竖直切 / t 桩尖（两个 45° 斜面）"""
    P = [np.array(p, float) for p in pts]
    d0, d1 = u(P[0] - P[1]), u(P[-1] - P[-2])
    Q = [p.copy() for p in P]
    if e0 != 'n':
        Q[0] = P[0] + d0 * 160
    if e1 != 'n':
        Q[-1] = P[-1] + d1 * 160
    p = G.sweep(Q, w, miter=8)
    ws = [w, w] if np.isscalar(w) else [w[0], w[-1]]
    for e, a, d, ww in ((e0, P[0], d0, ws[0]), (e1, P[-1], d1, ws[1])):
        near = G.slab(a - d * ww * 0.9, a + d * 420, ww * 1.6)      # 只在端头这一小块里切
        if e == 'h':
            p = G.diff(p, G.inter(near, half(a, (0, np.sign(d[1])))))
        elif e == 'v':
            p = G.diff(p, G.inter(near, half(a, (np.sign(d[0]), 0))))
        elif e == 't':
            p = G.diff(p, G.inter(near, half(a, rot(d, 45))), G.inter(near, half(a, rot(d, -45))))
    if clip:
        x0, y0, x1, y1 = clip
        p = G.inter(p, G.rect(x0, y0, x1, y1))
    return p


def band(a, d, w, near, far):
    """桩尖上的反光带：离尖 near–far 的一段"""
    a, d = np.array(a, float), u(d)
    return G.slab(a - d * far, a - d * near, w)


# ---------------------------------------------------------------- 底字标注（思源黑体 Heavy，字体单位）
BASE_STROKES = {
    '终': [
        S('折', '纟', (262, 832), (190, 680), (110, 530), (62, 478), (250, 498), w=(145, 140, 130, 130), name='撇折'),
        S('折', '纟', (335, 625), (260, 480), (170, 340), (62, 228), (220, 262), (380, 290), w=(125, 130, 130, 125, 125), name='撇折'),
        S('提', '纟', (30, 15), (410, 88), w=130, c=2),
        S('撇', '冬', (630, 842), (560, 700), (480, 590), (415, 535), w=(140, 140, 120)),
        S('折', '冬', (600, 703), (880, 703), (820, 590), (700, 460), (560, 370), (405, 312), w=(125, 140, 140, 140, 135), name='横撇'),
        S('捺', '冬', (500, 585), (600, 490), (700, 430), (830, 355), (950, 315), w=(110, 135, 135, 140)),
        S('点', '冬', (590, 272), (815, 165), w=125, c=3),
        S('点', '冬', (480, 115), (865, -35), w=125, c=1),
    ],
    '末': [
        S('横', '一', (62, 639), (945, 639), w=146),
        S('横', '木', (105, 388), (902, 388), w=143),
        S('竖', '木', (499, 855), (499, -95), w=156),
        S('撇', '木', (440, 330), (330, 190), (200, 85), (70, 5), w=140),
        S('捺', '木', (560, 330), (670, 190), (800, 85), (930, 12), w=140),
    ],
    '地': [
        S('横', '土', (30, 560), (368, 560), w=136),
        S('竖', '土', (207, 840), (207, 250), w=135),
        S('提', '土', (45, 110), (375, 255), w=140),
        S('钩', '也', (350, 395), (580, 490), (868, 612), (868, 330), (840, 245), (760, 243), w=(130, 130, 138, 130, 118), name='横折钩'),
        S('竖', '也', (676, 855), (676, 145), w=137),
        S('钩', '也', (485, 757), (485, 60), (560, -12), (830, -12), (905, 30), (922, 140), w=(138, 135, 130, 130, 125), name='竖弯钩'),
    ],
    '明': [
        S('竖', '日', (128, 803), (128, 98), w=135),
        S('折', '日', (62, 738), (347, 738), (347, 180), w=(130, 135), name='横折'),
        S('横', '日', (195, 494), (281, 494), w=130),
        S('横', '日', (195, 247), (281, 247), w=133),
        S('撇', '月', (565, 816), (565, 430), (530, 200), (395, -50), w=145),
        S('钩', '月', (495, 749), (866, 749), (866, 20), (820, -28), (670, -25), w=(134, 146, 140, 140), name='横折钩'),
        S('横', '月', (635, 516), (795, 516), w=132),
        S('横', '月', (625, 283), (795, 283), w=130),
    ],
    '日': [
        S('竖', '日', (216, 799), (216, -83), w=151),
        S('折', '日', (141, 726), (784, 726), (784, -83), w=(147, 158), name='横折'),
        S('横', '日', (290, 397), (706, 397), w=145),
        S('横', '日', (290, 57), (706, 57), w=148),
    ],
    '方': [
        S('点', '方', (475, 845), (540, 700), w=155),
        S('横', '方', (43, 630), (957, 630), w=143),
        S('钩', '方', (430, 390), (793, 390), (775, 150), (735, 10), (620, -15), (470, -13), w=(140, 158, 150, 140, 140), name='横折钩'),
        S('撇', '方', (368, 560), (350, 400), (290, 200), (85, -40), w=160),
    ],
    '舟': [
        S('撇', '舟', (513, 853), (465, 740), w=170),
        S('撇', '舟', (254, 743), (254, 400), (225, 180), (80, -50), w=147),
        S('钩', '舟', (181, 677), (757, 677), (757, 20), (700, -28), (588, -25), w=(134, 150, 140, 140), name='横折钩'),
        S('点', '舟', (420, 575), (570, 455), w=125, c=0),
        S('横', '舟', (43, 357), (958, 357), w=134),
        S('点', '舟', (415, 240), (585, 105), w=130, c=1),
    ],
}

# ---------------------------------------------------------------- 骨架：每一笔沿中线搬到新位置，粗细和弯度先不动
def _res(P, n):
    P = np.asarray(P, float)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    t = np.linspace(0, L[-1], n)
    return np.stack([np.interp(t, L, P[:, 0]), np.interp(t, L, P[:, 1])], 1)


def carry(axis, ws, k, target, keep=0.45, n=44):
    """底字的一笔搬到 target 中线上：位置到位，粗细照旧，走向还留着一部分原来的弯度"""
    A = _res(np.asarray(axis, float) * (1, -1), n)
    B = _res(target, n)

    def tg(P):
        d = np.gradient(P, axis=0)
        return d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    ta, tb = tg(A), tg(B)
    q = np.linspace(0, 1, n)
    D = (1 - ta @ tb.T) + 2.2 * (q[:, None] - q[None]) ** 2
    acc = np.full((n + 1, n + 1), 1e9)
    acc[0, 0] = 0
    for i in range(1, n + 1):
        for j in range(1, n + 1):
            acc[i, j] = D[i - 1, j - 1] + min(acc[i - 1, j - 1], acc[i - 1, j] + .01, acc[i, j - 1] + .01)
    i, j, m = n, n, {}
    while i > 0 and j > 0:
        m.setdefault(i - 1, []).append(j - 1)
        c = min((acc[i - 1, j - 1], 0), (acc[i - 1, j] + .01, 1), (acc[i, j - 1] + .01, 2))[1]
        i, j = (i - 1, j - 1) if c == 0 else (i - 1, j) if c == 1 else (i, j - 1)
    jj = np.array([np.mean(m[i]) for i in range(n)])
    jj = np.convolve(np.pad(jj, 2, mode='edge'), np.ones(5) / 5, 'valid')
    jj[0], jj[-1] = 0, n - 1
    T = np.stack([np.interp(jj, np.arange(n), B[:, 0]), np.interp(jj, np.arange(n), B[:, 1])], 1)
    za, zb = complex(*(A[-1] - A[0])), complex(*(B[-1] - B[0]))
    r = zb / za if abs(za) > 1e-6 else 1
    Z = (A - A[0]) @ np.array([1, 1j]) * r
    N = (np.stack([Z.real, Z.imag], 1) + B[0]) * keep + T * (1 - keep)
    return G.sweep(N, float(np.mean(ws)) * k, miter=2.2)


# ---------------------------------------------------------------- 成品中线（局部坐标 426×460）
# (点列, 粗细, 起端, 收端, 裁框)
FINAL = {
    '终': [
        ([(116, 0), (24, 92), (146, 92)], (DG, HB), 'h', 'n', (0, -1, 999, 999)),
        ([(142, 134), (12, 264), (156, 264)], (DG, HB), 'h', 'n', (0, -1, 999, 999)),
        ([(0, 435), (160, 435)], HB, 'n', 'n', None),
        ([(288, 0), (186, 102)], DG, 'h', 'v', None),
        ([(236, 92), (406, 92), (174, 324)], (HB, DG), 'n', 'v', (-9, -9, 426, 999)),
        ([(226, 122), (426, 322)], DG, 'v', 'v', None),
        ([(280, 281), (354, 355)], DG, 'n', 't', None),
        ([(226, 335), (351, 460)], DG, 'n', 't', None),
    ],
    '地': [
        ([(0, 145), (156, 145)], HB, 'n', 'n', None),
        ([(78, 0), (78, 412)], V, 'n', 'n', None),
        ([(0, 435), (168, 435)], HB, 'n', 'n', None),
        ([(178, 145), (397, 145), (397, 268), (352, 313)], (HB, V, DG), 'n', 'v', None),
        ([(307, 0), (307, 338)], V, 'n', 't', None),
        ([(207, 58), (207, 435), (397, 435), (397, 364)], (V, HB, V), 'n', 'n', None),
    ],
    '明': [
        ([(29, 44), (29, 402)], V, 'n', 'n', None),
        ([(0, 69), (143, 69), (143, 402)], (HB, V), 'n', 'n', None),
        ([(58, 223), (114, 223)], HB, 'n', 'n', None),
        ([(58, 377), (114, 377)], HB, 'n', 'n', None),
        ([(236, 0), (236, 376), (152, 460)], (V, DG), 'n', 'h', None),
        ([(207, 25), (397, 25), (397, 396), (340, 453)], (HB, V, DG), 'n', 'v', (0, -9, 999, 460)),
        ([(265, 145), (368, 145)], HB, 'n', 'n', None),
        ([(265, 262), (368, 262)], HB, 'n', 'n', None),
    ],
    '日': [
        ([(75, 0), (75, 460)], V, 'n', 'n', None),
        ([(46, 25), (351, 25), (351, 460)], (HB, V), 'n', 'n', None),
        ([(104, 230), (322, 230)], HB, 'n', 'n', None),
        ([(104, 435), (322, 435)], HB, 'n', 'n', None),
    ],
    '方': [
        ([(176, 0), (250, 74)], DG, 'h', 'h', None),
        ([(0, 112), (426, 112)], HB, 'n', 'n', None),
        ([(180, 240), (352, 240), (352, 396), (296, 452)], (HB, V, DG), 'n', 'v', (0, 0, 999, 460)),
        ([(166, 130), (166, 300), (6, 460)], (V, DG), 'n', 'h', None),
    ],
    '舟': [
        ([(238, 0), (166, 72)], DG, 'h', 'h', None),
        ([(94, 72), (94, 376), (10, 460)], (V, DG), 'n', 'h', None),
        ([(65, 97), (343, 97), (343, 396), (286, 453)], (HB, V, DG), 'n', 'v', (0, 0, 999, 460)),
        ([(172, 152), (238, 218)], DG, 'n', 't', None),
        ([(0, 266), (426, 266)], HB, 'n', 'n', None),
        ([(172, 318), (238, 384)], DG, 'n', 't', None),
    ],
}


def place_local(p, x, y, k=1.0):
    return p.transform(k, 0, 0, k, x, y)


def base_char(F, ch, box):
    """底字放进成品字的外框里：等比缩放到同样的高，水平居中"""
    c = Char(F, ch, BASE_STROKES[ch])
    x0, y0, x1, y1 = c.src.bounds
    bx0, by0, bx1, by1 = box
    k = (by1 - by0) / (y1 - y0)
    k = min(k, (bx1 - bx0) * 1.06 / (x1 - x0))
    ox = (bx0 + bx1) / 2 - k * (x0 + x1) / 2
    oy = (by0 + by1) / 2 + k * (y0 + y1) / 2
    return c, [s.piece.transform(k, 0, 0, -k, ox, oy) for s in c.strokes], (k, ox, oy)


def seam(a, b, w=GAP):
    return (tuple(map(float, a)), tuple(map(float, b)), float(w))


def col_seams(xc, w, y0, y1, g=GAP):
    """梁在柱的两侧各让开一道缝"""
    return [seam((xc - w / 2 - g / 2, y0 - 2), (xc - w / 2 - g / 2, y1 + 2), g), seam((xc + w / 2 + g / 2, y0 - 2), (xc + w / 2 + g / 2, y1 + 2), g)]


def miter(a, v, b, w0, w1, g=GAP):
    """直角转角 45° 斜接：从内角出发、正 45° 的一道缝"""
    a, v, b = (np.array(q, float) for q in (a, v, b))
    d0, d1 = u(v - a), u(b - v)
    n0, n1 = np.array([-d0[1], d0[0]]), np.array([-d1[1], d1[0]])
    M = np.array([n0, n1])
    X = np.linalg.solve(M, np.array([n0 @ v + w0 / 2, n1 @ v + w1 / 2]))
    Y = np.linalg.solve(M, np.array([n0 @ v - w0 / 2, n1 @ v - w1 / 2]))
    inner, outer = (Y, X) if np.linalg.norm(X - (a + b) / 2) > np.linalg.norm(Y - (a + b) / 2) else (X, Y)
    e = u(np.sign(outer - inner))
    return seam(inner - e * 7, inner + e * (max(w0, w1) * 1.42 + 9), g)


def seam_path(s, k=1.0):
    a, b, w = s
    return G.slab(a, b, max(0.01, w * k))


def build():
    """→ (strokes, seams, bands, info)"""
    F = font('SourceHanSansCN-Heavy.otf')
    strokes, seams, bands = [], [], []
    info = {'chars': {}}

    def add_main(ch, x, y):
        box = (x, y, x + BOXW, y + 460)
        c, pieces, (kb, _, _) = base_char(F, ch, box)
        for i, (s, pc) in enumerate(zip(c.strokes, pieces)):
            pts, w, e0, e1, clip = FINAL[ch][i]
            k1 = carry(s.axis, s.ws, kb, np.add(pts, (x, y)))
            wt = w if np.isscalar(w) else tuple(w)
            uni = 53 if np.isscalar(w) else tuple(53 for _ in w)
            k2 = place_local(member(pts, uni, 'n', 'n'), x, y)
            e1b = 'n' if e1 == 't' else e1
            pts3 = [np.array(p, float) for p in pts]
            if e1 == 't':                                   # 规则三时还是平头，呼应那一步才收成桩尖
                d = u(pts3[-1] - pts3[-2])
                pts3[-1] = pts3[-1] - d * 16
            k3 = place_local(member(pts3, wt, e0, e1b, clip), x, y)
            forms = [pc, k1, k2, k3]
            if e1 == 't':
                forms.append(place_local(member(pts, wt, e0, 't', clip), x, y))
                d = u(np.array(pts[-1], float) - np.array(pts[-2], float))
                a = np.array(pts[-1], float) + (x, y)
                bands.append({'id': f'{ch}{i + 1}', 'path': G.inter(band(a, d, (w if np.isscalar(w) else w[-1]) + 2, 40, 56), forms[-1])})
            strokes.append(Str(f'{ch}{i + 1}', ch, s.type, s.part, s.name, forms, 'main', ['tip'] if e1 == 't' else []))
        info['chars'][ch] = box
        return c

    # ------------------------------------------------ 终
    x, y = X1, TOP
    add_main('终', x, y)
    f = FINAL['终']
    for i in (0, 1):                                             # 撇折：斜撑坐在梁上
        yb = f[i][0][1][1] - HB / 2 - GAP / 2
        seams.append(seam((x - 8, y + yb), (x + 168, y + yb)))
    yb = f[4][0][0][1] + HB / 2 + GAP / 2                        # 横撇：斜撑挂在梁下
    seams.append(seam((x + 206, y + yb), (x + 434, y + yb)))
    s4 = sum(f[3][0][0]) + DG / np.sqrt(2) + GAP / np.sqrt(2)    # 冬字头：撇贯通，横和捺从它右侧断开
    seams.append(seam((x + s4 - 60, y + 60), (x + s4 - 162, y + 162)))
    d = u((-1, 1))                                               # 捺在横撇两侧断开
    n = np.array([1, 1]) / np.sqrt(2)
    s1, s2 = sum(f[4][0][1]), f[5][0][0][0] - f[5][0][0][1]
    c0 = np.array([(s1 + s2) / 2 + x, (s1 - s2) / 2 + y])
    for sg in (-1, 1):
        q = c0 + n * sg * (DG / 2 + GAP / 2)
        seams.append(seam(q - d * 29, q + d * 29))

    # ------------------------------------------------ 地
    x, y = X3, TOP
    add_main('地', x, y)
    f = FINAL['地']
    seams += col_seams(x + 78, V, y + 120, y + 170)
    seams.append(seam((x + 47, y + 410 - GAP / 2), (x + 109, y + 410 - GAP / 2)))
    seams += col_seams(x + 307, V, y + 120, y + 170)
    seams.append(miter(*[np.add(p, (x, y)) for p in f[3][0][:3]], HB, V))
    seams.append(miter(*[np.add(p, (x, y)) for p in f[5][0][:3]], V, HB))
    seams.append(miter(*[np.add(p, (x, y)) for p in f[5][0][1:4]], HB, V))

    # ------------------------------------------------ 末：打桩机
    c, pieces, (kb, _, _) = base_char(F, '末', (820, 300, 1380, BASE))
    hb1, hb2, dg = 60, 52, 64
    half_b = 294
    foot = 280                               # 撑脚外沿到中线
    hw = dg * np.sqrt(2)
    L = CX - foot + hw / 2                   # 撑脚在地面上的中线
    y_in = BASE - ((CX - PILE / 2) - L)      # 斜撑到桩边的高度
    beam = member([(CX - half_b, BEAM), (CX + half_b, BEAM)], hb1)
    b2 = member([(CX - 196, L2), (CX + 196, L2)], hb2)
    legL = member([(CX - PILE / 2, y_in), (L, BASE)], dg, 'v', 'h')
    legR = member([(CX + PILE / 2, y_in), (2 * CX - L, BASE)], dg, 'v', 'h')
    pile_flat = G.rect(CX - PILE / 2, 268, CX + PILE / 2, BASE)

    U = 60
    fin = [beam, b2, pile_flat, legL, legR]
    mid = [member([(CX - 270, BEAM), (CX + 270, BEAM)], U), member([(CX - 196, L2), (CX + 196, L2)], U),
           G.rect(CX - U / 2, 268, CX + U / 2, BASE - 6),
           member([(CX - PILE / 2 + 6, y_in - 6), (L, BASE)], U), member([(CX + PILE / 2 - 6, y_in - 6), (2 * CX - L, BASE)], U)]
    ax = [[(CX - half_b, BEAM), (CX + half_b, BEAM)], [(CX - 196, L2), (CX + 196, L2)], [(CX, 268), (CX, BASE)],
          [(CX - 24, y_in - 24), (L, BASE)], [(CX + 24, y_in - 24), (2 * CX - L, BASE)]]
    for i, (s, pc) in enumerate(zip(c.strokes, pieces)):
        forms = [pc, carry(s.axis, s.ws, kb * 0.94, ax[i]), mid[i], fin[i]]
        if i == 2:
            forms.append(pile())
        strokes.append(Str(f'末{i + 1}', '末', s.type, s.part, s.name, forms, 'main', ['pile'] if i == 2 else []))
    seams += col_seams(CX, PILE, BEAM - hb1 / 2, BEAM + hb1 / 2) + col_seams(CX, PILE, L2 - hb2 / 2, L2 + hb2 / 2)
    for sg in (-1, 1):
        seams.append(seam((CX + sg * (PILE / 2 + GAP / 2), y_in - 70), (CX + sg * (PILE / 2 + GAP / 2), y_in + 70)))
    info['chars']['末'] = (CX - foot, 268, CX + foot, BASE)

    # ------------------------------------------------ 系列名
    k = SER
    sseams = []
    for j, ch in enumerate('明日方舟'):
        x, y = SX + j * SADV, SY
        c, pieces, _ = base_char(F, ch, (x, y, x + 426 * k, y + 460 * k))
        for i, (s, pc) in enumerate(zip(c.strokes, pieces)):
            pts, w, e0, e1, clip = FINAL[ch][i]
            put = lambda p: place_local(p, x, y, k)
            k1 = carry(s.axis, s.ws, _[0], np.multiply(pts, k) + (x, y))
            k2 = put(member(pts, 53 if np.isscalar(w) else tuple(53 for _q in w), 'n', 'n'))
            pts3 = [np.array(p, float) for p in pts]
            if e1 == 't':
                pts3[-1] = pts3[-1] - u(pts3[-1] - pts3[-2]) * 16
            forms = [pc, k1, k2, put(member(pts3, w, e0, 'n' if e1 == 't' else e1, clip))]
            if e1 == 't':
                forms.append(put(member(pts, w, e0, 't', clip)))
            strokes.append(Str(f'{ch}{i + 1}', ch, s.type, s.part, s.name, forms, 'series', ['tip'] if e1 == 't' else []))
        info['chars'][ch] = (x, y, x + 426 * k, y + 460 * k)

        def loc(ss):
            for a, b, w in ss:
                sseams.append(seam((x + a[0] * k, y + a[1] * k), (x + b[0] * k, y + b[1] * k), w * k))
        g = 16
        f = FINAL[ch]

        def tee(xl, yc):                                         # 框里的横：左端让开柱子一道缝
            return seam((xl + g / 2, yc - HB / 2 - 2), (xl + g / 2, yc + HB / 2 + 2), g)
        if ch == '明':
            loc([miter(*f[1][0], HB, V, g), miter(*f[5][0][:3], HB, V, g), tee(58, 69), tee(58, 223), tee(58, 377), tee(265, 145), tee(265, 262)])
        if ch == '日':
            loc([miter(*f[1][0], HB, V, g), tee(104, 25), tee(104, 230), tee(104, 435)])
        if ch == '方':
            loc([miter(*f[2][0][:3], HB, V, g), tee(195, 240)])
        if ch == '舟':
            loc([miter(*f[2][0][:3], HB, V, g), tee(123, 97)])
            loc(col_seams(94, V, 241, 291, g) + col_seams(343, V, 241, 291, g))
    info['seams_main'], info['seams_series'] = seams, sseams
    info['legs'] = (L, y_in)
    return strokes, seams, sseams, bands, info


# ---------------------------------------------------------------- 桩：高潮那一笔
TIP = 1040
SLOPE = 0.34


def _flight(i):
    """第 i 片螺旋叶：(半宽, 中线高)"""
    return [53, 45, 36, 26][i], BASE + 50 + i * 37


def pile():
    """从塔架里穿下来的桩：导杆 → 桩帽 → 桩身 → 套箍 → 螺旋钻尖。桩身那一段就是原来的竖。"""
    w = PILE / 2
    parts = [G.rect(CX - 15, 118, CX + 15, 262), G.rect(CX - w, 256, CX + w, BASE + 10),
             G.rect(CX - w - 10, 256, CX + w + 10, 284), G.rect(CX - w - 10, BASE - 4, CX + w + 10, BASE + 20),
             G.rect(CX - 17, BASE + 10, CX + 17, TIP - 30)]
    for i in range(4):
        r, y = _flight(i)
        parts.append(G.polygon([(CX - r, y + r * SLOPE - 9), (CX + r, y - r * SLOPE - 9), (CX + r, y - r * SLOPE + 11), (CX - r, y + r * SLOPE + 11)]))
    parts.append(G.polygon([(CX - 17, TIP - 34), (CX + 17, TIP - 34), (CX + 17, TIP - 17), (CX, TIP), (CX - 17, TIP - 17)]))
    p = G.union(parts)
    cuts = []
    for i in range(4):                                          # 叶片下沿和轴之间的缝：看得出是绕着轴转的
        r, y = _flight(i)
        cuts.append(G.polygon([(CX - 18, y + 18 * SLOPE + 11), (CX + 18, y - 18 * SLOPE + 11), (CX + 18, y - 18 * SLOPE + 16), (CX - 18, y + 18 * SLOPE + 16)]))
    return G.diff(p, cuts)


if __name__ == '__main__':
    import sys
    from kit import Word, proof, quick
    strokes, seams, sseams, bands, info = build()
    out = 'scratch/endfield/'
    arg = sys.argv[1] if len(sys.argv) > 1 else 'form'
    if arg == 'map':
        F = font('SourceHanSansCN-Heavy.otf')
        proof.stroke_map(Word(F, '终末地明日方舟', BASE_STROKES), out + '笔画标注.png', cell=420, cols=4)
    else:
        cut = [seam_path(s) for s in seams + sseams]
        fin = G.union([s.final for s in strokes])
        quick([(G.diff(fin, cut), 20)] + [(b['path'], 150) for b in bands], W, H, out + 'form.png', 0.8)
        # 每条规则一行
        rows = []
        for k in range(4):
            q = [s.forms[min(k, len(s.forms) - 1 - (1 if len(s.forms) == 5 else 0))] for s in strokes if s.group == 'main']
            rows.append((G.move(G.union(q), 0, -230 + k * 560), 30))
        quick(rows, W, 2300, out + 'steps.png', 0.45)
        print({k: tuple(round(v) for v in b) for k, b in info['chars'].items()}, info['legs'])
