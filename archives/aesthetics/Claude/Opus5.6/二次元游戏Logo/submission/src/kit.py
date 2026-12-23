"""三枚 Logo 共用的工具：笔画表、逐笔形变配对、材质、分层输出、网页数据。
字形底座（素材\\字形底座\\glyphbase）负责取字形、布尔运算、栅格化；这里只放它没有的东西。

一枚 Logo 的字形数据是一张笔画表，每一笔有一串“形”：
    forms[0]  底字原样切出来的这一笔
    forms[k]  执行完第 k 条规则以后的样子
    forms[-1] 成品
成品图由最后一个形合成，展示片在相邻两个形之间形变，两边用的是同一份矢量。
"""
import json
import math
import os
import sys
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, '素材', '字形底座'))
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

from glyphbase import Canvas, Char, Font, Path, S, Word  # noqa: E402,F401
from glyphbase import fx, geom as G, latin, output, proof  # noqa: E402,F401

FD = os.path.join(os.environ.get('WINDIR', r'C:\Windows'), 'Fonts')


# ================================================================ 提速：逐像素的运算按行切块，多线程一起算（结果和原来逐位相同）

POOL = ThreadPoolExecutor(12)


def rows(fn, block=96):
    def g(*a, **k):
        big = [x for x in (*a, *k.values()) if isinstance(x, np.ndarray) and x.ndim >= 2]
        h = max((x.shape[0] for x in big), default=0)
        if h < 400 or any(x.shape[0] not in (h, 1) for x in big):
            return fn(*a, **k)

        def cut(x, s):
            return x[s] if isinstance(x, np.ndarray) and x.ndim >= 2 and x.shape[0] == h else x

        def run(s):
            return fn(*[cut(x, s) for x in a], **{q: cut(v, s) for q, v in k.items()})
        sl = [slice(i, min(h, i + block)) for i in range(0, h, block)]
        first = run(sl[0])
        out = np.empty((h,) + first.shape[1:], first.dtype)
        out[sl[0]] = first

        def put(s):
            out[s] = run(s)
        list(POOL.map(put, sl[1:]))
        return out
    g.__name__, g.__doc__ = fn.__name__, fn.__doc__
    return g


for _n in ('solid', 'over', 'mix', 'smoothstep', 'ramp', 'unpremul'):
    setattr(fx, _n, rows(getattr(fx, _n)))


class FontX(Font):
    """底座的 Font 画不了复合字形（冒号、带符号的字母），这里先拆成普通轮廓再画"""

    def outline(self, ch):
        if ch not in self._outlines:
            from fontTools.pens.recordingPen import DecomposingRecordingPen
            rec = DecomposingRecordingPen(self.gs)
            self.gs[self.gname(ch)].draw(rec)
            p = Path()
            rec.replay(p.getPen())
            if self.k != 1.0:
                p = p.transform(self.k, 0, 0, self.k, 0, 0)
            self._outlines[ch] = G.simplify(p)
        return Path(self._outlines[ch])


def font(name, index=0, **axes):
    return FontX(os.path.join(FD, name), index, **axes)


# ================================================================ 几何

def half(p, d, big=6000):
    """过点 p、朝方向 d 一侧的半平面（用来平切端头）"""
    p, d = np.asarray(p, float), np.asarray(d, float)
    d = d / np.linalg.norm(d)
    n = np.array([-d[1], d[0]])
    return G.polygon([p + n * big, p + n * big + d * big, p - n * big + d * big, p - n * big])


def poly_area(q):
    x, y = q[:, 0], q[:, 1]
    return 0.5 * float(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1)))


def polys(path, tol=0.15):
    """Path → 多边形列表，去掉碎渣"""
    return [c for c in G.flatten(path, tol) if abs(poly_area(c)) > 2.0]


# ================================================================ 逐笔形变：两个轮廓之间找点的对应

def _resample(q, n):
    q = np.asarray(q, float)
    c = np.vstack([q, q[:1]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))])
    L = s[-1]
    t = np.linspace(0, L, n, endpoint=False)
    return np.stack([np.interp(t, s, c[:, 0]), np.interp(t, s, c[:, 1])], 1), s / L, c


def _at(c, s, t):
    t = np.mod(t, 1.0)
    return np.stack([np.interp(t, s, c[:, 0]), np.interp(t, s, c[:, 1])], 1)


def match_poly(A, B, n=180):
    """两个多边形配对，返回等长的两串点。两边原有的顶点全部保留，首尾两帧就是原形，不走样。
    做法：均匀取样 → 循环对齐 → 动态规划找单调的对应（位置 + 走向）→ 把两边的顶点按对应关系并在一起。"""
    A, B = np.asarray(A, float), np.asarray(B, float)
    if poly_area(A) < 0:
        A = A[::-1]
    if poly_area(B) < 0:
        B = B[::-1]
    a, sa, ca = _resample(A, n)
    b, sb, cb = _resample(B, n)

    def norm(p):
        lo, hi = p.min(0), p.max(0)
        return (p - (lo + hi) / 2) / max(1e-6, (hi - lo).max())

    na, nb = norm(a), norm(b)

    def tang(p):
        d = np.roll(p, -2, 0) - np.roll(p, 2, 0)
        return d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)

    ta, tb = tang(a), tang(b)
    # 循环对齐
    cost = [(((na - np.roll(nb, -k, 0)) ** 2).sum(1) + 0.10 * (1 - (ta * np.roll(tb, -k, 0)).sum(1))).sum() for k in range(n)]
    k0 = int(np.argmin(cost))
    nb2, tb2 = np.roll(nb, -k0, 0), np.roll(tb, -k0, 0)
    D = ((na[:, None] - nb2[None]) ** 2).sum(-1) + 0.10 * (1 - ta @ tb2.T)
    # 单调对应，限制在对角线附近
    W = n // 3
    INF = 1e9
    acc = np.full((n + 1, n + 1), INF)
    acc[0, 0] = 0
    pen = 0.012
    for i in range(1, n + 1):
        lo, hi = max(1, i - W), min(n, i + W)
        for j in range(lo, hi + 1):
            acc[i, j] = D[i - 1, j - 1] + min(acc[i - 1, j - 1], acc[i - 1, j] + pen, acc[i, j - 1] + pen)
    i, j = n, n
    path = []
    while i > 0 and j > 0:
        path.append((i - 1, j - 1))
        m = min((acc[i - 1, j - 1], 0), (acc[i - 1, j] + pen, 1), (acc[i, j - 1] + pen, 2))
        if m[1] == 0:
            i, j = i - 1, j - 1
        elif m[1] == 1:
            i -= 1
        else:
            j -= 1
    path = np.array(path[::-1], float)
    u, v = path[:, 0] / n, (path[:, 1] + k0) / n     # a 上的位置、b 上的位置（可超过 1，取模）
    u = np.concatenate([u, [u[0] + 1]])
    v = np.concatenate([v, [v[0] + 1]])
    q = np.linspace(0, 1, len(u))                     # 公共参数
    eps = np.arange(len(u)) * 1e-9
    # 顶点并入：A 的顶点、B 的顶点都换到公共参数上
    va = sa[:-1]
    qa = np.interp(np.where(va < u[0], va + 1, va), u + eps, q)
    vb = sb[:-1]
    vb = v[0] + np.mod(vb - v[0], 1.0)
    qb = np.interp(vb, v + eps, q)
    base = np.linspace(0, 1, 60, endpoint=False)
    Q = np.concatenate([base, qa, qb])
    tagA = np.concatenate([np.full(len(base), -1), np.arange(len(qa)), np.full(len(qb), -1)])
    tagB = np.concatenate([np.full(len(base), -1), np.full(len(qa), -1), np.arange(len(qb))])
    od = np.argsort(Q, kind='stable')
    Q, tagA, tagB = Q[od], tagA[od], tagB[od]
    PA = _at(ca, sa, np.interp(Q, q, u))
    PB = _at(cb, sb, np.interp(Q, q, v))
    PA = np.where(tagA[:, None] >= 0, ca[np.maximum(tagA, 0)], PA)
    PB = np.where(tagB[:, None] >= 0, cb[np.maximum(tagB, 0)], PB)
    return PA, PB


def match_paths(p0, p1):
    """两个 Path 配对 → [(点串A, 点串B)…]。轮廓个数不同时，多出来的从最近的点里长出来。"""
    A, B = polys(p0), polys(p1)
    A.sort(key=lambda c: -abs(poly_area(c)))
    B.sort(key=lambda c: -abs(poly_area(c)))
    out = []
    used = set()
    for a in A:
        ca = a.mean(0)
        best = None
        for j, b in enumerate(B):
            if j in used:
                continue
            d = np.linalg.norm(ca - b.mean(0)) + 0.5 * abs(math.sqrt(abs(poly_area(a))) - math.sqrt(abs(poly_area(b))))
            if best is None or d < best[0]:
                best = (d, j)
        if best is None:
            out.append((a, np.repeat(ca[None], len(a), 0)))
        else:
            used.add(best[1])
            out.append(match_poly(a, B[best[1]]))
    for j, b in enumerate(B):
        if j not in used:
            out.append((np.repeat(b.mean(0)[None], len(b), 0), b))
    return out


# ================================================================ 笔画表

class Str:
    """一笔：id（字+笔序）、字、类型、部件、全名，以及一串形（版面坐标的 Path）"""

    def __init__(self, sid, ch, type_, part, name, forms, group='main', tags=()):
        self.id, self.ch, self.type, self.part, self.name = sid, ch, type_, part, name
        self.forms = forms
        self.group = group
        self.tags = tuple(tags)

    @property
    def final(self):
        return self.forms[-1]


def pack_pts(p):
    return [round(float(v), 2) for v in np.asarray(p).ravel()]


def export_strokes(strokes):
    """笔画表 → 网页数据。相邻两个形配好对；没变的那一步记成 null。"""
    out = []
    for s in strokes:
        steps = []
        for a, b in zip(s.forms[:-1], s.forms[1:]):
            if a is b:
                steps.append(None)
            else:
                steps.append([[pack_pts(x), pack_pts(y)] for x, y in match_paths(a, b)])
        b = s.final.bounds
        out.append({'id': s.id, 'ch': s.ch, 'type': s.type, 'part': s.part, 'name': s.name, 'group': s.group, 'tags': list(s.tags),
                    'base': [pack_pts(q) for q in polys(s.forms[0])], 'steps': steps,
                    'final': [pack_pts(q) for q in polys(s.final)], 'box': [round(v, 1) for v in b]})
    return out


def pack(path, tol=0.15):
    """Path → 网页用的多边形点串"""
    return [pack_pts(q) for q in polys(path, tol)]


# ================================================================ 看字：快速黑白图

def RM(C, paths, ss=2):
    """很多个 Path 画进同一张遮罩（枕木、轨道这类上百个小件，省掉布尔运算）"""
    img = np.zeros((C.H * ss, C.W * ss), np.uint8)
    k = C.scale * ss
    for p in ([paths] if isinstance(paths, Path) else paths):
        cs = [np.round((c - (C.ox, C.oy)) * k * 16).astype(np.int32).reshape(-1, 1, 2) for c in G.flatten(p, 0.15 / C.scale) if len(c) > 2]
        if cs:
            cv2.fillPoly(img, cs, 255, lineType=cv2.LINE_AA, shift=4)
    if ss > 1:
        img = cv2.resize(img, (C.W, C.H), interpolation=cv2.INTER_AREA)
    return img.astype(np.float32) / 255


def quick(items, w, h, path, scale=0.6, bg=245):
    """items = [(Path 或 [Path…], 灰度 0–255, 可选：暗边宽)…]，从后往前画，快速看形"""
    C = Canvas(w, h, scale)
    img = np.full((C.H, C.W), float(bg), np.float32)
    for p, g, *r in items:
        m = RM(C, p)
        if r:
            e = grow(m, C.px(r[0]))
            img = img * (1 - e) + 34 * e
        img = img * (1 - m) + g * m
    os.makedirs(os.path.dirname(path), exist_ok=True)
    cv2.imencode('.png', np.clip(img, 0, 255).astype(np.uint8))[1].tofile(path)
    return path


# ================================================================ 材质用的小工具

def fbm(H, W, cell, seed, octaves=5, gain=0.5, aniso=(1.0, 1.0)):
    """和底座的 fbm 同一套噪声，拉开对比时用抽样求分位数，快一倍"""
    out = np.zeros((H, W), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        c = cell / (2 ** o)
        if c < 1.0 and o:
            break
        out += np.float32(amp) * fx.value_noise(H, W, max(c, 1.0), seed * 131 + o * 17, aniso)
        tot += amp
        amp *= gain
    lo, hi = np.percentile(out[::4, ::4], (1, 99))
    out -= np.float32(lo)
    out *= np.float32(1 / (hi - lo + 1e-6))
    return np.clip(out, 0, 1, out=out)


class Tex:
    """一张画布上的噪声场，按版面单位给格子大小；同一枚 Logo 共用，纹理跨层连续"""

    wanted = None                                    # prefetch 记下来的清单

    def __init__(self, C):
        self.C = C
        self._c = {}
        self.log = []
        if Tex.wanted:
            with ThreadPoolExecutor(8) as ex:
                list(ex.map(lambda k: self.fbm(*k[1:]) if k[0] == 'f' else self.grain(*k[1:]), Tex.wanted))

    @staticmethod
    def prefetch(render):
        """先用很小的比例跑一遍 render，记下用到哪些噪声场；正式渲染时一开始就并行算好"""
        Tex.wanted, seen = None, []
        init = Tex.__init__

        def spy(self, C):
            init(self, C)
            self.log = seen
        Tex.__init__ = spy
        try:
            render(0.12)
        finally:
            Tex.__init__ = init
        Tex.wanted = list(dict.fromkeys(seen))

    def fbm(self, cell, seed, octaves=5, gain=0.5, aniso=(1, 1)):
        k = ('f', cell, seed, octaves, gain, aniso)
        self.log.append(k)
        if k not in self._c:
            C = self.C
            # 低频噪声先小图算再放大，省时间
            f = max(1, int(C.px(cell) / 48))
            h, w = C.H // f + 1, C.W // f + 1
            a = fbm(h, w, C.px(cell) / f, seed, octaves, gain, aniso)
            if f > 1:
                a = cv2.resize(a, (w * f, h * f), interpolation=cv2.INTER_CUBIC)
            self._c[k] = np.clip(a[:C.H, :C.W], 0, 1).astype(np.float32)
        return self._c[k]

    def grain(self, seed, sigma=0.35):
        """颗粒大小按版面单位（成品图和小图看上去一样粗）"""
        k = ('g', seed, sigma)
        self.log.append(k)
        if k not in self._c:
            C = self.C
            self._c[k] = fx.grain(C.H, C.W, seed, max(0.35, C.px(sigma)))
        return self._c[k]


def din(mask, scale):
    """形内到边的距离，换算成版面单位（整像素精度，做磨损、渐晕够用，比底座的亚像素版快几十倍）"""
    d = cv2.distanceTransform((mask > 0.5).astype(np.uint8), cv2.DIST_L2, 5) - 0.5
    return np.maximum(d, 0).astype(np.float32) / scale


def dout(mask, scale):
    """形外到边的距离（版面单位）"""
    d = cv2.distanceTransform((mask <= 0.5).astype(np.uint8), cv2.DIST_L2, 5) - 0.5
    return np.maximum(d, 0).astype(np.float32) / scale


def grow(mask, r):
    """外扩 r 像素（整像素距离场，底座 fx.dilate 的快版）"""
    d = cv2.distanceTransform((mask <= 0.5).astype(np.uint8), cv2.DIST_L2, 5) - 0.5
    return np.clip(np.maximum(mask, r + 0.5 - np.maximum(d, 0)), 0, 1).astype(np.float32)


def edge_light(mask, C, dx, dy, sigma):
    """朝 (−dx, −dy) 那一侧的内边：形往 (dx, dy) 挪开后露出来的一条"""
    return fx.inner_shadow(mask, C.px(dx), C.px(dy), C.px(sigma))


def ss(a, b, x):
    return fx.smoothstep(a, b, x)


@rows
def _paint(base, amount, c):
    a = np.clip(amount, 0, 1)[..., None].astype(np.float32)
    return base * (1 - a) + c * a


def paint(base, amount, color):
    """在颜色场 base（H×W×3）上按 amount 刷一层颜色"""
    return _paint(base, amount, fx.rgb(color))


@rows
def tint(base, k):
    """颜色场按 k（H×W）整体变亮变暗"""
    return base * k[..., None]


@rows
def lerp3(a, b, m):
    """两个颜色场按 m（H×W）混合"""
    return a * (1 - m[..., None]) + b * m[..., None]


def screen(dst, amount, color):
    """在预乘图层上加光（滤色），不改透明度以外的东西；形外也可以发光"""
    return fx.blend(dst, fx.solid(np.clip(amount, 0, 1), color), 'screen')


def lum_scale(rgb_, k):
    return np.clip(rgb_ * k[..., None], 0, 1)


def seg_field(C, p0, p1, w):
    """到线段 p0–p1 的距离场转成柔和的带子（0–1），w 是半宽（版面单位）"""
    x, y = C.XX, C.YY
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    L2 = dx * dx + dy * dy + 1e-6
    t = np.clip(((x - p0[0]) * dx + (y - p0[1]) * dy) / L2, 0, 1)
    d = np.sqrt((x - p0[0] - t * dx) ** 2 + (y - p0[1] - t * dy) ** 2)
    return np.clip(1 - d / w, 0, 1)


def star4(cx, cy, r, r2=None, waist=0.10, rot=0.0):
    """四角星：四边内凹。r 竖臂长，r2 横臂长，waist 是腰的粗细（相对短臂）"""
    r2 = r if r2 is None else r2
    m = waist * min(r, r2)
    p = Path()
    tips = [(0, -r), (r2, 0), (0, r), (-r2, 0)]
    waists = [(m, -m), (m, m), (-m, m), (-m, -m)]
    p.moveTo(*tips[0])
    for i in range(4):
        w, t = waists[i], tips[(i + 1) % 4]
        p.quadTo(w[0] * 0.55, w[1] * 0.55, t[0], t[1])
    p.close()
    if rot:
        p = G.rotate(p, rot)
    return G.simplify(G.move(p, cx, cy))


# ================================================================ 输出

def save_u8(path, rgba):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    a = rgba
    if a.ndim == 3 and a.shape[2] == 4:
        a = cv2.cvtColor(a, cv2.COLOR_RGBA2BGRA)
    elif a.ndim == 3:
        a = cv2.cvtColor(a, cv2.COLOR_RGB2BGR)
    ext = os.path.splitext(path)[1]
    par = [cv2.IMWRITE_PNG_COMPRESSION, 6] if ext == '.png' else [cv2.IMWRITE_WEBP_QUALITY, 90]
    cv2.imencode(ext, a, par)[1].tofile(path)


def bleed_u8(L):
    """预乘 → 8 位直通透明度；透明处的颜色取邻近的颜色，缩放时边上不发黑"""
    a = L[..., 3]
    u = fx.unpremul(L)
    low = cv2.GaussianBlur(L, (0, 0), 3)
    c = np.where(low[..., 3:4] > 1e-4, low[..., :3] / np.maximum(low[..., 3:4], 1e-4), 0)
    m = (a < 0.02)[..., None]
    u[..., :3] = np.where(m, np.clip(c, 0, 1), u[..., :3])
    return (u * 255 + 0.5).astype(np.uint8)


def save_logo(layers, name, tones, web_key, meta, out_root=None, web_width=3000):
    """交付图：final.png、mono.png、layers\\*.png；网页图：assets\\<key>\\*.webp（按内容裁边）＋ logo.json"""
    out = os.path.join(out_root or ROOT, 'logos', name)
    web = os.path.join(out_root or ROOT, 'assets', web_key)
    os.makedirs(os.path.join(out, 'layers'), exist_ok=True)
    os.makedirs(web, exist_ok=True)
    for d in (os.path.join(out, 'layers'), web):
        for f in os.listdir(d):
            if f.lower().endswith(('.png', '.webp')):
                os.remove(os.path.join(d, f))
    full = output.composite(layers)
    H, W = full.shape[:2]
    k = web_width / W
    u8 = lambda L: (fx.unpremul(L) * 255 + 0.5).astype(np.uint8)

    def one(job):
        i, nm, L = job
        save_u8(os.path.join(out, 'layers', f'{i + 1:02d}_{nm}.png'), u8(L))
        sm = cv2.resize(L, (web_width, int(round(H * k))), interpolation=cv2.INTER_AREA)
        ys, xs = np.nonzero(sm[..., 3] > 0.004)
        if len(xs) == 0:
            return None
        x0, x1 = max(0, xs.min() - 2), min(sm.shape[1], xs.max() + 3)
        y0, y1 = max(0, ys.min() - 2), min(sm.shape[0], ys.max() + 3)
        f = f'{i + 1:02d}.webp'
        save_u8(os.path.join(web, f), bleed_u8(sm[y0:y1, x0:x1]))
        return {'name': nm, 'file': f, 'tone': float(tones.get(nm, 0)),
                'rect': [round(float(v), 5) for v in (x0 / sm.shape[1], y0 / sm.shape[0], x1 / sm.shape[1], y1 / sm.shape[0])]}
    with ThreadPoolExecutor(5) as ex:                                 # 编码 PNG 最费时间，几张一起写
        j1 = ex.submit(lambda: save_u8(os.path.join(out, 'final.png'), u8(full)))
        j2 = ex.submit(lambda: save_u8(os.path.join(out, 'mono.png'), u8(output.mono(layers, tones=tones))))
        info = [q for q in ex.map(one, [(i, nm, L) for i, (nm, L) in enumerate(layers.items())]) if q]
        j1.result(), j2.result()
    th = cv2.resize(full, (1400, int(round(1400 * H / W))), interpolation=cv2.INTER_AREA)
    save_u8(os.path.join(web, 'thumb.webp'), bleed_u8(th))
    meta = dict(meta, layers=info)
    with open(os.path.join(web, 'logo.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, separators=(',', ':'))
    return full
