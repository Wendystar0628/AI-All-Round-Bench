"""终末地 · 字以外的构件：塔架、梁的延伸线、ENDFIELD 字母、台阶等高线、小字。版面坐标，y 朝下。"""
import cv2
import numpy as np
from kit import G, fx, font, latin
from endfield_glyphs import BASE, BEAM, CX, H, PILE, TIP, W, GAP, X1

DECK = BEAM - 30                 # 主梁的上沿，也是平台面
EN_TOP, EN_BOT = 762, 986        # ENDFIELD 的字高
EL = 10                          # 细线的粗细＝全套最细的构件


def derrick():
    """塔架：立在主梁上，桩从里面穿下来"""
    y0, y1, b0, b1 = 100, DECK, 34, 108

    def leg(y):
        t = (y - y0) / (y1 - y0)
        return b0 + (b1 - b0) * t
    ys = [y0, 146, 196, 252, y1]
    p = []
    for sg in (-1, 1):
        p.append(G.taper((CX + sg * b0, y0), (CX + sg * b1, y1), 11, 13))
        p.append(G.rect(CX + sg * b1 - 17, y1 - 12, CX + sg * b1 + 17, y1))
    for y in ys[1:-1]:
        p.append(G.rect(CX - leg(y), y - 3.5, CX + leg(y), y + 3.5))
    for a, b in zip(ys[:-1], ys[1:]):
        for sg in (-1, 1):
            p.append(G.slab((CX - sg * leg(a), a), (CX + sg * leg(b), b), 6))
    p.append(G.rect(CX - 46, y0 - 14, CX + 46, y0 + 4))
    p.append(G.rect(CX - 15, y0 - 34, CX + 15, y0 - 14))
    body = G.union(p)
    # 桩和塔架之间让开一道缝
    return G.diff(body, G.rect(CX - 15 - 6, 124, CX + 15 + 6, 256), G.rect(CX - PILE / 2 - 19, 249, CX + PILE / 2 + 19, 292), G.rect(CX - PILE / 2 - 9, 284, CX + PILE / 2 + 9, y1 + 1))


def beacon():
    """塔顶信标：一枚倒放的桩尖"""
    y = 66
    return G.polygon([(CX - 13, y), (CX + 13, y), (CX + 13, y - 18), (CX, y - 31), (CX - 13, y - 18)])


def wires():
    """拉索和梁的延伸线。延伸线是主梁上沿往两边长出去的，三级收细。"""
    p = []
    for sg in (-1, 1):
        p.append(G.slab((CX + sg * 40, 92), (CX + sg * 266, DECK), 4))                       # 45° 拉索
        a, b = CX + sg * 294, CX + sg * 740
        p.append(G.rect(min(a, a + sg * 96), DECK, max(a, a + sg * 96), DECK + 24))
        p.append(G.rect(min(a, b), DECK, max(a, b), DECK + EL))
        p.append(G.rect(min(b, b - sg * EL), DECK, max(b, b - sg * EL), DECK + 30))
    return G.union(p)


def ground():
    """地面线：±0.000，从左端走到右端，被桩穿过"""
    p = [G.rect(X1 - 70, BASE + 4, CX - PILE / 2 - 20, BASE + 10), G.rect(CX + PILE / 2 + 20, BASE + 4, 1964, BASE + 10)]
    return G.union(p)


def datum():
    """标高符号 ▽，和桩尖同形"""
    x, y = 1918, BASE + 4
    return G.diff(G.polygon([(x - 21, y - 21), (x + 21, y - 21), (x, y)]), G.polygon([(x - 11, y - 17), (x + 11, y - 17), (x, y - 6)]))


# ---------------------------------------------------------------- ENDFIELD：同一套构件拼的西文，比中文轻
def _letter(c, x, w, y0, y1, v=43, h=38, g=8):
    """→ (外形, 缝)"""
    P, Q = [], []
    R = G.rect

    def bar(xa, xb, y):
        P.append(R(xa, y - h / 2, xb, y + h / 2))
        Q.append(R(x + v, y - h / 2 - 1, x + v + g, y + h / 2 + 1))
    ym = (y0 + y1) / 2 - 4
    if c in 'EFLDIN':
        P.append(R(x, y0, x + v, y1))
    if c in 'EF':
        bar(x + v, x + w, y0 + h / 2)
        bar(x + v, x + w - 16, ym)
    if c in 'EL':
        bar(x + v, x + w, y1 - h / 2)
    if c == 'D':
        k = 40
        ring = G.polygon([(x + v, y0), (x + w - k, y0), (x + w, y0 + k), (x + w, y1 - k), (x + w - k, y1), (x + v, y1)])
        k2 = k - 16
        hole = G.polygon([(x + v - 5, y0 + h), (x + w - v - k2 + 6, y0 + h), (x + w - v, y0 + h + k2 - 6), (x + w - v, y1 - h - k2 + 6), (x + w - v - k2 + 6, y1 - h), (x + v - 5, y1 - h)])
        P.append(G.diff(ring, hole))
        Q.append(R(x + v, y0 - 1, x + v + g, y1 + 1))
    if c == 'N':
        P.append(R(x + w - v, y0, x + w, y1))
        m = w - 2 * v
        P.append(G.polygon([(x + v, y0 + 66), (x + v + m, y0 + 66 + m), (x + v + m, y0 + 66 + m + 62), (x + v, y0 + 66 + 62)]))
        Q += [R(x + v, y0, x + v + g, y1), R(x + w - v - g, y0, x + w - v, y1)]
    return G.diff(G.union(P), Q)


EN_W = {'E': 134, 'N': 150, 'D': 146, 'F': 128, 'I': 43, 'L': 122}


def endfield():
    """END 和 FIELD 分在桩的两边。返回逐个字母（入场时一个个升起来）"""
    gap, side = 23, 72
    out = []
    x = CX - side - (sum(EN_W[c] for c in 'END') + 2 * gap)
    for c in 'END':
        out.append((c, _letter(c, x, EN_W[c], EN_TOP, EN_BOT)))
        x += EN_W[c] + gap
    x = CX + side
    word = 'FIELD'
    tot = sum(EN_W[c] for c in word)
    gap2 = (1840 - x - tot) / 4
    for c in word:
        out.append((c, _letter(c, x, EN_W[c], EN_TOP, EN_BOT)))
        x += EN_W[c] + gap2
    return out


def small_text():
    """ARKNIGHTS: ENDFIELD 坐在主梁右段上沿，右端对齐「地」的右沿；左端让开塔架"""
    F = font('BarlowCondensed-SemiBold.ttf')
    size, base = 47, 299
    t = 'ARKNIGHTS: ENDFIELD'
    w0 = latin.text_width(F, t, size, 0)
    track = (1840 - 1424 - w0) / (len(t) - 1) / size
    p, w = latin.text_line(F, t, size, 1424, base, tracking=track)
    F2 = font('BarlowCondensed-Medium.ttf')
    q, _ = latin.text_line(F2, '±0.000', 36, 1946, BASE - 5, tracking=0.06)
    return p, q


# ---------------------------------------------------------------- 台阶等高线：把连续的地形切成 0/45/90 的台地
def terraces(seed=11, cell=20):
    """从外到内的台地轮廓。中心是桩的落点，越往里越密，像被一锤震出来的圈。"""
    w, h = int(W / cell) + 20, int(H / cell) + 20
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    X, Y = (xx - 10 + 0.5) * cell, (yy - 10 + 0.5) * cell
    n1 = fx.fbm(h, w, 17, seed, 3) - 0.5
    n2 = fx.fbm(h, w, 8, seed + 5, 3) - 0.5
    out = []
    L = 8
    for i in range(L):
        t = i / (L - 1)                                  # 0 最外，1 最内
        cy = 612 + (TIP - 44 - 612) * t ** 0.92
        rx = 868 * (1 - t) ** 0.96 + 90
        ry = 430 * (1 - t) ** 1.06 + 40
        dx, dy = np.abs(X - CX - 6 * (1 - t)) / rx, np.abs(Y - cy) / ry
        k = np.where(Y > cy, 1.60, 1.40 + 0.2 * t)                   # 下半方一些，托得住 ENDFIELD；上半收成斜肩
        d = np.maximum(np.maximum(dx, dy), (dx + dy) / k)            # 八边形距离
        amp = 0.13 * (1 - t) + 0.09
        m = (d + n1 * amp + n2 * amp * 0.55 < 1).astype(np.uint8)
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        nl, lab, st, _ = cv2.connectedComponentsWithStats(m, connectivity=4)
        k = 1 + int(np.argmax(st[1:, 4]))
        m = (lab == k).astype(np.uint8)
        fl = cv2.copyMakeBorder(1 - m, 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=1)
        _, lab2 = cv2.connectedComponents(fl, connectivity=4)
        m = (lab2 != lab2[0, 0]).astype(np.uint8)[1:-1, 1:-1]        # 填孔
        big = cv2.resize(m, (w * 8, h * 8), interpolation=cv2.INTER_NEAREST)
        cs, _ = cv2.findContours(big, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        c = max(cs, key=cv2.contourArea)[:, 0, :].astype(float)
        c = np.round((c + 0.5) / 8.0)                                # 格点
        c = c[np.any(c != np.roll(c, 1, 0), axis=1)]
        q = []
        for a, b, e in zip(np.roll(c, 1, 0), c, np.roll(c, -1, 0)):  # 每个直角切 45°，切掉半格
            va, ve = a - b, e - b
            q += [b + va / np.linalg.norm(va) * 0.5, b + ve / np.linalg.norm(ve) * 0.5]
        q = (np.array(q) - 10) * cell
        out.append(G.polygon(q))
    out[0] = G.inter(out[0], G.polygon([(150, 46), (W - 150, 46), (W - 46, 150), (W - 46, H - 150), (W - 150, H - 46), (150, H - 46), (46, H - 150), (46, 150)]))
    for i in range(1, L):                                            # 内圈一定在外圈里面
        out[i] = G.inter(out[i], G.offset(out[i - 1], -13, 'bevel'))
    return out


if __name__ == '__main__':
    from kit import quick
    import endfield_glyphs as E
    strokes, seams, sseams, bands, info = E.build()
    cut = [E.seam_path(s) for s in seams + sseams]
    fin = G.diff(G.union([s.final for s in strokes]), cut)
    ter = terraces()
    items = [(p, 70 + i * 6) for i, p in enumerate(ter)]
    items = [x for i, p in enumerate(ter) for x in ((p, 105 - i * 8), (G.diff(p, G.offset(p, -3, 'bevel')), 140))]
    en = G.union([p for _, p in endfield()])
    t, d = small_text()
    items += [(en, 120), (ground(), 190), (derrick(), 225), (wires(), 225), (G.offset(fin, 9, 'miter'), 40), (fin, 245), (t, 225), (d, 200), (datum(), 230), (beacon(), 235)]
    quick(items, W, H, 'scratch/endfield/bw.png', 0.8, bg=128)
