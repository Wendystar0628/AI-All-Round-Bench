"""Seed-packet lithographs, painted with numpy.  Lettering is taken from Blender's built-in font and rasterised here."""
import math
import os
import numpy as np
from . import textures as tx

W, H = 1152, 816                      # 136 x 96 mm
F = np.float32


def hexc(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], F)


class Sheet:
    """Origin bottom left, units are pixels, y upwards."""

    def __init__(self, paper, wash, seed):
        self.n1 = tx.spec(H, W, 1.5, seed)
        self.n2 = tx.spec(H, W, 0.9, seed + 1)
        y, x = np.mgrid[0:H, 0:W].astype(F)
        self.x, self.y = x, y
        self.c = np.ones((H, W, 3), F) * hexc(paper)
        d = np.hypot((x - 0.36 * W) / (0.40 * W), (y - 0.50 * H) / (0.52 * H))
        k = tx.smooth(1.15 - d + (self.n1 - 0.5) * 0.5, 0.0, 0.9) * 0.80
        self.c = self.c * (1 - k[..., None]) + hexc(wash) * k[..., None]

    def lay(self, a, col):
        a = np.clip(a, 0, 1)[..., None]
        self.c = self.c * (1 - a) + col * a

    def shape(self, pts, inner, outer, org, reach, line="#3A2418", lw=2.6, streak=0.0, ang0=0.0):
        """Filled polygon with a radial wash, printed streaks and a dark key line."""
        p = np.asarray(pts, F)
        x0, y0 = np.floor(p.min(0) - 6).astype(int)
        x1, y1 = np.ceil(p.max(0) + 6).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, W), min(y1, H)
        if x1 <= x0 or y1 <= y0:
            return
        x, y = self.x[y0:y1, x0:x1], self.y[y0:y1, x0:x1]
        ins, d = np.zeros(x.shape, bool), np.full(x.shape, 1e9, F)
        for a, b in zip(p, np.roll(p, -1, 0)):
            ab = b - a
            t = np.clip(((x - a[0]) * ab[0] + (y - a[1]) * ab[1]) / (ab @ ab + 1e-9), 0, 1)
            d = np.minimum(d, (x - a[0] - ab[0] * t) ** 2 + (y - a[1] - ab[1] * t) ** 2)
            c = (a[1] > y) != (b[1] > y)
            with np.errstate(divide="ignore", invalid="ignore"):
                ins ^= c & (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0])
        d = np.sqrt(d)
        s = np.where(ins, d, -d)
        r = np.hypot(x - org[0], y - org[1]) / reach
        n = self.n1[y0:y1, x0:x1]
        k = np.clip(r + (n - 0.5) * 0.35, 0, 1)[..., None]
        col = hexc(inner) * (1 - k) + hexc(outer) * k
        if streak:
            th = np.arctan2(y - org[1], x - org[0]) + ang0
            q = 0.5 + 0.5 * np.sin(th * 34 + n * 4)
            col = col * (1 - streak * (q ** 3)[..., None])
        col = col * (0.90 + 0.20 * self.n2[y0:y1, x0:x1])[..., None]
        ln = np.clip(1.0 - np.maximum(s - lw * 0.5, 0) / (lw * 0.55), 0, 1)[..., None] * 0.80
        col = col * (1 - ln) + hexc(line) * ln
        a = np.clip(s + 0.5, 0, 1)[..., None]
        self.c[y0:y1, x0:x1] = self.c[y0:y1, x0:x1] * (1 - a) + col * a

    def curve(self, pts, w, col, line="#2C3216"):
        """Tapered stem through control points (Catmull-Rom)."""
        p = np.asarray(pts, F)
        q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
        out = []
        for i in range(1, len(q) - 2):
            for t in np.linspace(0, 1, 14, endpoint=False):
                a, b, c, d = q[i - 1], q[i], q[i + 1], q[i + 2]
                out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
        out.append(p[-1])
        o = np.array(out)
        tg = np.gradient(o, axis=0)
        nr = np.stack([-tg[:, 1], tg[:, 0]], 1) / (np.linalg.norm(tg, axis=1, keepdims=True) + 1e-6)
        ws = np.linspace(w, w * 0.55, len(o))[:, None] / 2
        self.shape(np.vstack([o + nr * ws, (o - nr * ws)[::-1]]), col, col, o[0], 400, line, 1.6)

    def leaf(self, base, ang, L, wid, c0="#7C9A46", c1="#3F6230", vein=True, wave=0.0):
        s = np.linspace(0, 1, 22)
        half = wid * L * 0.5 * np.sin(np.pi * s ** 0.80) ** 0.9
        bend = 0.10 * L * np.sin(s * math.pi * 0.9)
        jag = 1 + wave * np.sin(s * 40)
        ca, sa = math.cos(ang), math.sin(ang)
        f = lambda a, b: np.stack([base[0] + ca * a - sa * b, base[1] + sa * a + ca * b], 1)
        self.shape(np.vstack([f(s * L, bend + half * jag), f(s * L, bend - half * jag)[::-1]]), c0, c1, base, L, "#22331A", 2.2)
        if vein:
            self.curve(f(np.array([0.02, 0.35, 0.7, 0.95]) * L, np.interp([0.02, 0.35, 0.7, 0.95], s, bend)), 3.0, "#C5CF8E", "#8FA45A")

    def petal(self, org, ang, L, wid, inner, outer, notch=0.0, ruffle=0.02, tip=1.0, seed=0, streak=0.25, line="#4A1F1A", start=0.0):
        rng = np.random.default_rng(seed)
        s = np.linspace(0, 1, 26)
        half = wid * L * 0.5 * np.sin(np.pi * np.clip(s, 0, 1) ** tip) ** 0.62
        half[0] = half[-1] = 0
        w1, w2 = (1 + ruffle * np.sin(s * rng.uniform(14, 26) + rng.uniform(0, 6)) for _ in range(2))
        a = start * L + s * L * (1 - start)
        ca, sa = math.cos(ang), math.sin(ang)
        A = np.concatenate([a, (a - notch * L * (s ** 8))[::-1]])
        B = np.concatenate([half * w1, -(half * w2)[::-1]])
        P = np.stack([org[0] + ca * A - sa * B, org[1] + sa * A + ca * B], 1)
        self.shape(P, inner, outer, org, L, line, 2.4, streak)

    def dots(self, org, r, n, size, col, seed, ring=0.0):
        rng = np.random.default_rng(seed)
        for i in range(n):
            a, q = rng.uniform(0, 6.283), r * (ring + (1 - ring) * math.sqrt(rng.random()))
            t = np.linspace(0, 6.283, 9)[:-1]
            c = (org[0] + q * math.cos(a), org[1] + q * math.sin(a))
            s = size * rng.uniform(0.7, 1.2)
            self.shape(np.stack([c[0] + s * np.cos(t), c[1] + s * np.sin(t)], 1), col, col, c, s, "#3A2414", 1.0)

    def border(self, col, inset=30, w=5, gap=11, thin=2):
        d = np.minimum(np.minimum(self.x, W - 1 - self.x), np.minimum(self.y, H - 1 - self.y))
        self.lay(np.clip(1 - np.abs(d - inset) / (w / 2) + 0.5, 0, 1) * 0.9, hexc(col))
        self.lay(np.clip(1 - np.abs(d - inset - gap) / (thin / 2) + 0.5, 0, 1) * 0.8, hexc(col))

    def text(self, s, cx, cy, size, col, track=1.15, stretch=1.0, fit=None):
        """Centred line of capitals, size = cap height in pixels."""
        import bpy
        cu = bpy.data.curves.new("tmp_text", "FONT")
        cu.body, cu.align_x, cu.space_character, cu.resolution_u = s, "CENTER", track, 4
        ob = bpy.data.objects.new("tmp_text", cu)
        me = bpy.data.meshes.new_from_object(ob)
        me.calc_loop_triangles()
        v = np.array([p.co[:2] for p in me.vertices], F)
        tr = np.array([t.vertices[:] for t in me.loop_triangles])
        bpy.data.objects.remove(ob)
        bpy.data.curves.remove(cu)
        bpy.data.meshes.remove(me)
        k = size / 0.70
        v = v * (k * stretch, k)
        if fit and np.ptp(v[:, 0]) > fit:
            v[:, 0] *= fit / np.ptp(v[:, 0])
        v[:, 0] += cx - (v[:, 0].min() + v[:, 0].max()) / 2
        v[:, 1] += cy - size / 2
        S = 3
        m = np.zeros((H * S // 1, W * S // 1), bool)
        for t in tr:
            p = v[t] * S
            x0, y0 = np.maximum(np.floor(p.min(0)).astype(int), 0)
            x1, y1 = np.ceil(p.max(0)).astype(int) + 1
            yy, xx = np.mgrid[y0:y1, x0:x1] + 0.5
            e = [(p[(i + 1) % 3][0] - p[i][0]) * (yy - p[i][1]) - (p[(i + 1) % 3][1] - p[i][1]) * (xx - p[i][0]) for i in range(3)]
            ins = ((e[0] >= -0.01) & (e[1] >= -0.01) & (e[2] >= -0.01)) | ((e[0] <= 0.01) & (e[1] <= 0.01) & (e[2] <= 0.01))
            m[y0:y1, x0:x1] |= ins[:max(0, m.shape[0] - y0), :max(0, m.shape[1] - x0)]
        a = m.reshape(H, S, W, S).mean((1, 3)).astype(F)
        self.lay(a * (0.80 + 0.35 * self.n2), hexc(col))

    def done(self):
        """Printed ink never covers perfectly: a little paper shows through the grain."""
        a = np.clip(0.90 + 0.10 * self.n2, 0, 1)
        d = np.minimum(np.minimum(self.x, W - 1 - self.x), np.minimum(self.y, H - 1 - self.y))
        a = a * tx.smooth(d + self.n2 * 6, 3, 12)
        return np.dstack([np.clip(self.c, 0, 1), a])


def lettering(s, title, latin, col, col2):
    cx, r = 0.765 * W, 0.345 * W
    s.text("FLOWER SEEDS", cx, 0.40 * H, 21, col2, 1.35, 1.0, r)
    s.text(title, cx, 0.275 * H, 62, col, 1.10, 1.0, r)
    s.text(latin, cx, 0.17 * H, 18, col2, 1.25, 1.0, r)
    for y in (0.345, 0.215):
        s.lay((np.abs(s.y - y * H) < 1.6) * (np.abs(s.x - cx) < r * 0.42) * 0.8, hexc(col2))


def seed_a():
    """Field poppy."""
    s = Sheet("#EFE2C4", "#BFD0C4", 611)
    c1, c2, bud = (0.33 * W, 0.62 * H), (0.17 * W, 0.40 * H), (0.47 * W, 0.80 * H)
    s.curve([(0.30 * W, 0.05 * H), (0.27 * W, 0.28 * H), (0.32 * W, 0.45 * H), c1], 10, "#6E8A48")
    s.curve([(0.29 * W, 0.05 * H), (0.22 * W, 0.18 * H), c2], 9, "#6E8A48")
    s.curve([(0.31 * W, 0.12 * H), (0.42 * W, 0.42 * H), (0.50 * W, 0.70 * H), (0.485 * W, 0.86 * H), bud], 8, "#6E8A48")
    for b, a, L, w in (((0.29 * W, 0.16 * H), 0.35, 190, 0.30), ((0.27 * W, 0.24 * H), 2.7, 170, 0.32), ((0.36 * W, 0.30 * H), 0.8, 150, 0.30), ((0.25 * W, 0.12 * H), 2.95, 200, 0.26)):
        s.leaf(b, a, L, w, "#8AA357", "#42683A", True, 0.22)
    for (c, R, k) in ((c2, 118, 3), (c1, 168, 7)):
        for i, a in enumerate((0.5, 2.1, 3.65, 5.2)):
            s.petal(c, a + 0.15 * k, R, 1.18, "#8E1A14", "#E8442A", 0.05, 0.05, 1.45, 40 + i + k, 0.28)
        for i, a in enumerate((1.3, 2.9, 4.4, 6.0)):
            s.petal(c, a + 0.15 * k, R * 0.82, 1.08, "#6E120F", "#F25A34", 0.05, 0.05, 1.45, 60 + i + k, 0.28)
        s.dots(c, R * 0.30, 34, R * 0.030, "#2A1A20", 5 + k, 0.55)
        s.dots(c, R * 0.10, 1, R * 0.13, "#6D7F46", 9, 0.0)
    s.petal((bud[0], bud[1] + 26), -1.45, 92, 0.62, "#7F9A54", "#4F6E3A", 0, 0.02, 1.0, 5, 0.3, "#26351C")
    s.petal((bud[0] + 6, bud[1] - 52), 1.35, 42, 0.5, "#E8442A", "#B22A1C", 0, 0.05, 1.0, 6, 0.2)
    lettering(s, "POPPY", "PAPAVER RHOEAS", "#A02818", "#2F4A3A")
    s.border("#A02818")
    return s.done()


def seed_b():
    """Sweet pea."""
    s = Sheet("#EEE4CC", "#D9CFA8", 631)
    s.curve([(0.27 * W, 0.05 * H), (0.30 * W, 0.35 * H), (0.26 * W, 0.62 * H), (0.32 * W, 0.93 * H)], 10, "#6F9150")
    s.curve([(0.29 * W, 0.28 * H), (0.40 * W, 0.42 * H), (0.46 * W, 0.62 * H)], 7, "#7C9A56")
    s.curve([(0.28 * W, 0.45 * H), (0.17 * W, 0.58 * H), (0.13 * W, 0.80 * H)], 7, "#7C9A56")
    for b, a, L in (((0.285 * W, 0.24 * H), 2.75, 185), ((0.285 * W, 0.22 * H), 3.35, 165), ((0.30 * W, 0.33 * H), -0.35, 170), ((0.275 * W, 0.56 * H), 0.30, 120)):
        s.leaf(b, a, L, 0.44, "#93AE66", "#4C7442")
    for sx, x0, y0 in ((1, 0.32, 0.90), (-1, 0.27, 0.66)):
        t = np.linspace(0, 11, 26)
        r = 46 * np.exp(-t * 0.16)
        s.curve(np.stack([x0 * W + sx * (18 + t * 9 + r * np.sin(t)), y0 * H + r * np.cos(t) - 34], 1), 3.6, "#7C9A56")
    fl = [((0.13, 0.79), "#B43A78", "#F0A8C4", 1.0), ((0.195, 0.605), "#7E4AA0", "#D2B0E0", 0.92), ((0.46, 0.63), "#C24E86", "#F6BECF", 1.04), ((0.375, 0.445), "#6E4AA8", "#C8B4E8", 0.95), ((0.33, 0.815), "#D0587E", "#FAD0D0", 0.85)]
    for i, ((x, y), a, b, k) in enumerate(fl):
        c = (x * W, y * H)
        for da in (0.62, -0.62):
            s.petal(c, math.pi / 2 + da, 118 * k, 1.05, a, b, 0.10, 0.05, 1.35, 11 + i, 0.30, "#5A2048")
        s.petal(c, math.pi / 2, 104 * k, 1.20, a, b, 0.12, 0.04, 1.4, 21 + i, 0.32, "#5A2048")
        for da in (1.0, -1.0):
            s.petal((c[0], c[1] + 4), -math.pi / 2 + da * 0.55, 66 * k, 0.80, b, a, 0.0, 0.04, 1.2, 31 + i, 0.2, "#5A2048")
        s.petal((c[0], c[1] + 6), -math.pi / 2, 48 * k, 0.62, "#FBEFD8", b, 0.0, 0.02, 1.0, 41 + i, 0.1, "#5A2048")
    lettering(s, "SWEET PEA", "LATHYRUS ODORATUS", "#5B3A7C", "#3E5B3A")
    s.border("#4E7048")
    return s.done()


def seed_c():
    """Pot marigold."""
    s = Sheet("#F0E3BE", "#B9CBD0", 651)
    c1, c2, c3 = (0.33 * W, 0.68 * H), (0.16 * W, 0.46 * H), (0.45 * W, 0.43 * H)
    for c, m in ((c1, 0.31), (c2, 0.22), (c3, 0.40)):
        s.curve([(0.30 * W, 0.04 * H), (m * W, 0.24 * H), (c[0], c[1] - 60), c], 11, "#6C8842")
    for b, a, L, w in (((0.29 * W, 0.14 * H), 2.5, 190, 0.28), ((0.31 * W, 0.12 * H), 0.55, 200, 0.28), ((0.32 * W, 0.34 * H), 1.9, 150, 0.30), ((0.33 * W, 0.38 * H), 0.9, 130, 0.30)):
        s.leaf(b, a, L, w, "#8EA64E", "#4A6A30")
    for k, (c, R) in enumerate(((c2, 104), (c3, 112), (c1, 160))):
        for ring, (n, q, a, b) in enumerate(((21, 1.0, "#C8590F", "#F59A1E"), (17, 0.80, "#B94A0C", "#F8AE2C"), (13, 0.58, "#A23C0A", "#F6A024"))):
            for i in range(n):
                s.petal(c, 6.283 * (i + 0.5 * ring) / n + 0.03 * math.sin(i * 7.0), R * q, 0.30, a, b, 0.03, 0.02, 1.25, 100 * k + 10 * ring + i, 0.22, "#6A2C0C", 0.12)
        s.dots(c, 0.0, 1, R * 0.20, "#7A3E12", 2)
        s.dots(c, R * 0.22, 40, R * 0.028, "#5A2A0C", 3 + k)
        s.dots(c, R * 0.24, 22, R * 0.022, "#E8B640", 8 + k, 0.7)
    lettering(s, "MARIGOLD", "CALENDULA OFFICINALIS", "#B4520E", "#274B5C")
    s.border("#274B5C")
    return s.done()


ART = {"art_seed_a": seed_a, "art_seed_b": seed_b, "art_seed_c": seed_c}


def ensure(out):
    os.makedirs(out, exist_ok=True)
    for k, fn in ART.items():
        p = os.path.join(out, k + ".png")
        if not os.path.exists(p):
            tx.write(p, fn()[::-1])
