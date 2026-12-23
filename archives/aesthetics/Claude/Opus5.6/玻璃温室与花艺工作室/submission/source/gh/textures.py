"""Tileable texture synthesis (numpy only).

Every map packs up to three masks into R/G/B.  Image textures are used instead of procedural noise
for all fine detail because they are mip-mapped, which keeps moving shots free of shimmer.

    python textures.py <out_dir> [name ...]
"""
import os
import sys
import numpy as np

F = np.float32
REG = {}


def tex(name):
    def deco(fn):
        REG[name] = fn
        return fn
    return deco


# ---------------------------------------------------------------- primitives
def norm(a, lo=1.0, hi=99.0):
    p, q = np.percentile(a[::3, ::3], (lo, hi))
    return np.clip((a - p) / max(q - p, 1e-9), 0, 1).astype(F)


def smooth(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return (t * t * (3 - 2 * t)).astype(F)


def spec(n, m, p, seed, ax=1.0, ay=1.0, lo=0.0, hi=1e9, raw=False):
    """Spectral noise, amplitude ~ f^-p.  ax/ay > 1 shorten features along that axis' frequency,
    i.e. ax large => long streaks along x."""
    rng = np.random.default_rng(seed)
    f = np.fft.rfft2(rng.standard_normal((n, m)).astype(F))
    fy = np.fft.fftfreq(n)[:, None] * n
    fx = np.fft.rfftfreq(m)[None, :] * m
    r = np.sqrt((fx * ax) ** 2 + (fy * ay) ** 2)
    r[0, 0] = 1
    amp = r ** (-p)
    amp[(r < lo) | (r > hi)] = 0
    amp[0, 0] = 0
    a = np.fft.irfft2(f * amp, s=(n, m)).astype(F)
    a /= a.std() + 1e-9
    return a if raw else norm(a)


def blur(a, s, sx=None):
    n, m = a.shape
    fy = np.fft.fftfreq(n)[:, None]
    fx = np.fft.rfftfreq(m)[None, :]
    g = np.exp(-2 * np.pi ** 2 * ((fy * s) ** 2 + (fx * (s if sx is None else sx)) ** 2))
    return np.fft.irfft2(np.fft.rfft2(a) * g, s=(n, m)).astype(F)


def samp(a, y, x):
    """Bilinear wrap sample; y/x in pixels."""
    n, m = a.shape
    y0 = np.floor(y).astype(np.int64)
    x0 = np.floor(x).astype(np.int64)
    fy = (y - y0).astype(F)
    fx = (x - x0).astype(F)
    y1, x1 = (y0 + 1) % n, (x0 + 1) % m
    y0 %= n
    x0 %= m
    return (a[y0, x0] * (1 - fy) * (1 - fx) + a[y0, x1] * (1 - fy) * fx + a[y1, x0] * fy * (1 - fx) + a[y1, x1] * fy * fx).astype(F)


def warp(a, amt, seed, p=1.6, amtx=None):
    n, m = a.shape
    y, x = np.mgrid[0:n, 0:m].astype(F)
    return samp(a, y + spec(n, m, p, seed, raw=True) * amt, x + spec(n, m, p, seed + 1, raw=True) * (amt if amtx is None else amtx))


def worley(n, cells, seed, m=None, cellsx=None, jitter=1.0, wy=None, wx=None):
    """Periodic Worley noise in units of one cell: F1, F2, per-cell random, dy, dx."""
    m = m or n
    cx = cellsx or cells
    rng = np.random.default_rng(seed)
    py = 0.5 + (rng.random((cells, cx)) - 0.5) * jitter
    px = 0.5 + (rng.random((cells, cx)) - 0.5) * jitter
    rid = rng.random((cells, cx)).astype(F)
    y, x = np.mgrid[0:n, 0:m].astype(F)
    y = (y + 0.5) * cells / n
    x = (x + 0.5) * cx / m
    if wy is not None:
        y = y + wy
        x = x + wx
    iy, ix = np.floor(y).astype(np.int64), np.floor(x).astype(np.int64)
    f1 = np.full((n, m), 9.0, F)
    f2 = np.full((n, m), 9.0, F)
    idd = np.zeros((n, m), F)
    ddy = np.zeros((n, m), F)
    ddx = np.zeros((n, m), F)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            jy, jx = (iy + oy) % cells, (ix + ox) % cx
            dy = iy + oy + py[jy, jx] - y
            dx = ix + ox + px[jy, jx] - x
            d = np.sqrt(dy * dy + dx * dx).astype(F)
            near = d < f1
            f2 = np.where(near, f1, np.minimum(f2, d))
            f1 = np.where(near, d, f1)
            idd = np.where(near, rid[jy, jx], idd)
            ddy = np.where(near, dy, ddy)
            ddx = np.where(near, dx, ddx)
    return f1, f2, idd, ddy, ddx


def slope(h):
    return np.roll(h, -1, 0) - np.roll(h, 1, 0), np.roll(h, -1, 1) - np.roll(h, 1, 1)


def stack(r, g, b):
    return np.stack([np.clip(r, 0, 1), np.clip(g, 0, 1), np.clip(b, 0, 1)], -1).astype(F)


def strokes(n, m, count, seed, length, width, ang=None, curve=0.0, taper=True):
    """Splat many thin tapered strokes; returns (tone, height) with later strokes on top. Periodic."""
    rng = np.random.default_rng(seed)
    tone = np.zeros((n, m), F)
    hgt = np.zeros((n, m), F)
    steps = int(max(length) * 1.3)
    t = np.linspace(0, 1, steps, dtype=F)[None, :]
    chunk = 4000
    for c0 in range(0, count, chunk):
        k = min(chunk, count - c0)
        y0, x0 = rng.random((k, 1)) * n, rng.random((k, 1)) * m
        a = (rng.random((k, 1)) * 2 * np.pi if ang is None else ang[0] + rng.standard_normal((k, 1)) * ang[1])
        L = rng.uniform(*length, (k, 1))
        cv = rng.standard_normal((k, 1)) * curve
        aa = a + cv * t
        dy, dx = np.sin(aa) * L * t, np.cos(aa) * L * t
        w = rng.uniform(*width, (k, 1)) * ((1 - t * 0.85) if taper else np.ones_like(t))
        val = rng.random((k, 1)) * np.ones_like(t)
        h = (0.25 + 0.75 * t) * rng.uniform(0.6, 1, (k, 1))
        rad = int(np.ceil(max(width)))
        for o in range(-rad, rad + 1):
            on = np.abs(o) <= w
            yy = np.round(y0 + dy + np.cos(aa) * o).astype(np.int64) % n
            xx = np.round(x0 + dx - np.sin(aa) * o).astype(np.int64) % m
            yy, xx, vv, hh = yy[on], xx[on], val[on], h[on]
            better = hh > hgt[yy, xx]
            tone[yy[better], xx[better]] = vv[better]
            hgt[yy[better], xx[better]] = hh[better]
    return tone, hgt


# ---------------------------------------------------------------- general noise
@tex("noise_a")
def _():
    n = 1024
    return stack(spec(n, n, 1.7, 1), spec(n, n, 1.15, 2), spec(n, n, 0.55, 3))


@tex("noise_b")
def _():
    n = 1024
    rid = 1 - np.abs(warp(spec(n, n, 1.75, 11, raw=True), 10, 15)) / 0.9
    f1, *_ = worley(n, 24, 12)
    f1b, *_ = worley(n, 61, 13)
    spots = np.maximum(smooth(0.30 - f1, 0, 0.12), 0.7 * smooth(0.26 - f1b, 0, 0.12))
    bil = np.abs(spec(n, n, 1.2, 14, raw=True)) / 2.2
    return stack(np.clip(rid, 0, 1) ** 3, spots, bil)


# ---------------------------------------------------------------- wood, 2.0 m x 0.5 m, grain along U
def _wood(seed, rings, wob, pore=1.0):
    n, m = 1024, 2048
    y, x = np.mgrid[0:n, 0:m].astype(F)
    big = spec(n, m, 1.9, seed, ax=5.0, raw=True)
    med = spec(n, m, 1.4, seed + 1, ax=14.0, raw=True)
    ph = y / n * rings + big * wob + med * 0.10
    fr = ph - np.floor(ph)
    ring = np.where(fr < 0.78, (fr / 0.78) ** 1.8, 1 - (fr - 0.78) / 0.22)          # early -> late wood
    fib = spec(n, m, 0.75, seed + 2, ax=42.0)
    fib2 = spec(n, m, 0.35, seed + 3, ax=26.0, lo=60)
    tone = 0.50 * (1 - ring) + 0.36 * fib + 0.14 * norm(big)
    po = smooth(spec(n, m, 0.30, seed + 4, ax=17.0, lo=40), 0.80, 0.97) * (0.35 + 0.65 * (1 - ring)) * pore
    hgt = 0.62 * fib + 0.22 * (1 - ring) + 0.16 * fib2 - 0.55 * po
    return stack(norm(tone), norm(hgt, 0.2, 99.8), po)


@tex("wood")
def _():
    return _wood(21, 7, 0.55)


@tex("wood_old")
def _():
    a = _wood(31, 11, 0.8, 1.2)
    n, m = a.shape[:2]
    crack = smooth(1 - np.abs(spec(n, m, 1.1, 35, ax=30.0, raw=True)) * 7.0, 0.35, 1.0) * smooth(spec(n, m, 1.6, 36, ax=3.0), 0.50, 0.72)
    a[..., 0] = np.clip(a[..., 0] * (1 - 0.55 * crack), 0, 1)
    a[..., 1] = np.clip(a[..., 1] * (1 - 0.85 * crack), 0, 1)
    a[..., 2] = np.maximum(a[..., 2], crack)
    return a


# ---------------------------------------------------------------- stone, 1.6 m
@tex("stone")
def _():
    n = 2048
    a = spec(n, n, 1.35, 41)
    lay = warp(spec(n, n, 1.2, 42, ax=3.2), 30, 43)
    f1, f2, rid, *_ = worley(n, 150, 44)
    pits = smooth(0.26 - f1, 0, 0.13) * (rid > 0.62)
    f1b, *_ = worley(n, 46, 45)
    chip = smooth(0.22 - f1b, 0, 0.14) * smooth(spec(n, n, 1.5, 46), 0.5, 0.8)
    fine = spec(n, n, 0.45, 47)
    tone = 0.46 * a + 0.30 * lay + 0.24 * fine
    hgt = 0.50 * norm(0.6 * a + 0.6 * lay) + 0.34 * fine + 0.16 * spec(n, n, 0.8, 48) - 0.55 * pits - 0.4 * chip
    lic = smooth(warp(spec(n, n, 1.25, 49), 24, 50), 0.58, 0.80)
    f1c, f2c, ric, *_ = worley(n, 26, 51, wy=spec(n, n, 1.15, 52, raw=True) * 0.16, wx=spec(n, n, 1.15, 53, raw=True) * 0.16)
    lic = np.maximum(lic * 0.70, smooth(0.34 - f1c, 0, 0.16) * smooth(f2c - f1c, 0.0, 0.12) * (ric > 0.74) * (0.35 + 0.65 * fine))
    return stack(norm(tone), norm(hgt, 0.3, 99.7), lic)


# ---------------------------------------------------------------- plaster, 2.4 m
@tex("plaster")
def _():
    n = 2048
    tr = spec(n, n, 1.5, 61, raw=True)
    st, sh = strokes(n, n, 5200, 62, (90, 330), (6, 22), curve=1.1, taper=False)
    trowel = blur(sh * (0.35 + st), 3.0)
    fine = spec(n, n, 0.5, 63)
    hgt = 0.5 * norm(tr) + 0.36 * norm(trowel) + 0.14 * fine
    crack = 1 - np.abs(warp(spec(n, n, 1.35, 64, raw=True), 14, 66)) * 26
    crack = smooth(crack, 0.1, 0.9) * smooth(spec(n, n, 1.8, 65), 0.66, 0.82)
    stain = warp(spec(n, n, 1.75, 67), 40, 68)
    return stack(stain, np.clip(norm(hgt) - 0.45 * crack, 0, 1), crack)


# ---------------------------------------------------------------- flaking paint, 1.1 m
@tex("paint")
def _():
    n = 2048
    base = warp(spec(n, n, 1.05, 71), 9, 72)
    region = spec(n, n, 1.9, 73)
    f1, f2, rid, *_ = worley(n, 90, 74, wy=spec(n, n, 1.2, 75, raw=True) * 0.35, wx=spec(n, n, 1.2, 76, raw=True) * 0.35)
    flake = rid * 0.45 + base * 0.55
    peel = np.clip(0.55 * flake + 0.60 * region - 0.08, 0, 1)                         # threshold with ~0.8
    crack = smooth(0.09 - (f2 - f1), 0, 0.06) * smooth(region, 0.42, 0.75)
    orange = spec(n, n, 0.95, 77, lo=50)
    hgt = 0.62 + 0.20 * (orange - 0.5) - 0.35 * crack - 0.45 * smooth(peel, 0.70, 0.74)
    run = warp(spec(n, n, 0.95, 78, ay=11.0), 5, 79)
    return stack(peel, np.clip(hgt, 0, 1), run)


# ---------------------------------------------------------------- foliage; U across the blade, V from stalk to tip
def _veins(n, m, pairs, ang, arc, width, seed, reticulate=1.0):
    y, x = np.mgrid[0:n, 0:m].astype(F)
    v = (y + 0.5) / n
    u = (x + 0.5) / m
    s = np.abs(u - 0.5) * 2
    mid = np.exp(-(s / (0.050 * (1.15 - v))) ** 2)
    q = (v - s * ang - (s ** 2) * arc) * pairs
    d = np.abs(q - np.round(q)) / pairs
    side = np.exp(-(d / (width * (1.15 - 0.75 * s))) ** 2) * smooth(q, 0.3, 0.8) * (1 - smooth(s, 0.90, 1.0))
    f1, f2, rid, *_ = worley(n, 34, seed, m=m, cellsx=max(8, int(34 * m / n)))
    ret = smooth(0.13 - (f2 - f1), 0, 0.13)
    vein = np.maximum(np.maximum(mid, 0.72 * side), 0.30 * ret * reticulate)
    puff = np.clip(1 - np.maximum(mid, side) - 0.35 * ret * reticulate, 0, 1)
    mot = 0.6 * spec(n, m, 1.3, seed + 5) + 0.4 * rid
    return vein, blur(puff, 2.2), mot, s, v


@tex("leaf_pinnate")
def _():
    ve, hg, mot, s, v = _veins(1024, 512, 11, 0.30, 0.12, 0.0085, 81)
    return stack(ve, hg, mot)


@tex("leaf_parallel")
def _():
    n, m = 1024, 512
    y, x = np.mgrid[0:n, 0:m].astype(F)
    v, u = (y + 0.5) / n, (x + 0.5) / m
    s = np.abs(u - 0.5) * 2
    mid = np.exp(-(s / 0.035) ** 2)
    rib = 0.5 + 0.5 * np.cos(s * np.pi * 2 * 8.5)
    fine = 0.5 + 0.5 * np.cos(s * np.pi * 2 * 34)
    ve = np.maximum(mid, 0.62 * rib ** 7 + 0.14 * fine ** 3)
    hg = np.clip((1 - rib) ** 0.8 * (1 - mid), 0, 1)
    mot = 0.6 * spec(n, m, 1.3, 91, ay=3.0) + 0.4 * spec(n, m, 0.6, 92, ay=9.0)
    return stack(ve, blur(hg, 1.5), mot)


@tex("leaf_palmate")
def _():
    n = m = 1024
    y, x = np.mgrid[0:n, 0:m].astype(F)
    v, u = (y + 0.5) / n, (x + 0.5) / m
    dx, dy = u - 0.5, v - 0.03
    r = np.hypot(dx, dy) + 1e-5
    th = np.arctan2(dx, dy)
    ve = np.zeros((n, m), F)
    for a in (0, 0.62, -0.62, 1.22, -1.22):
        off = np.abs(np.sin(th - a)) * r
        fw = np.cos(th - a) > 0
        ve = np.maximum(ve, np.exp(-(off / (0.0105 * (1.25 - r))) ** 2) * fw)
        al = np.cos(th - a) * r
        q = (al - off * 0.9) * 15
        d = np.abs(q - np.round(q)) / 15
        ve = np.maximum(ve, 0.45 * np.exp(-(d / 0.0055) ** 2) * fw * (off < 0.20) * (al > 0.10) * smooth(0.21 - off, 0, 0.1))
    f1, f2, rid, *_ = worley(n, 40, 95)
    ret = smooth(0.12 - (f2 - f1), 0, 0.12)
    hg = np.clip(1 - ve - 0.3 * ret, 0, 1)
    return stack(np.maximum(ve, 0.28 * ret), blur(hg, 2.2), 0.6 * spec(n, m, 1.3, 96) + 0.4 * rid)


@tex("leaf_polar")   # U = angle, V = centre -> rim
def _():
    n, m = 512, 1024
    y, x = np.mgrid[0:n, 0:m].astype(F)
    v, u = (y + 0.5) / n, (x + 0.5) / m
    k = 9
    q = u * k + spec(n, m, 1.8, 98, raw=True) * 0.03
    d = np.abs(q - np.floor(q) - 0.5)
    main = np.exp(-(d / (0.018 + 0.05 * (1 - v))) ** 2)
    br = np.abs(((v - d * 0.75) * 7) - np.round((v - d * 0.75) * 7))
    side = 0.5 * np.exp(-(br / 0.05) ** 2) * smooth(v, 0.25, 0.5)
    ve = np.maximum(main, side)
    f1, f2, rid, *_ = worley(n, 22, 99, m=m, cellsx=66)
    ret = smooth(0.13 - (f2 - f1), 0, 0.13)
    return stack(np.maximum(ve, 0.25 * ret), blur(np.clip(1 - ve - 0.3 * ret, 0, 1), 2), 0.6 * spec(n, m, 1.3, 100) + 0.4 * rid)


@tex("spray")        # leafy twig filling the rhombus-shaped foliage cards: R tone, G vein/height, B coverage
def _():
    n = m = 1024
    y, x = np.mgrid[0:n, 0:m].astype(F)
    v, u = (y + 0.5) / n, (x + 0.5) / m
    rng = np.random.default_rng(401)
    rim = lambda a, b: np.abs(a - 0.5) / 0.5 + np.where(b < 0.48, (0.48 - b) / 0.48, (b - 0.48) / 0.52)      # 1 on the card's edge
    tone, hgt, cov = (np.zeros((n, m), F) for _ in range(3))
    twig = np.abs(u - 0.5 - 0.03 * np.sin(v * 5)) < 0.010 * (1.2 - v)
    cov[twig & (v < 0.93)] = 1
    tone[twig] = 0.05
    card = rim(u, v) < 1.0
    leaves = [(0.05 + 0.78 * i / 15, (-1 if i % 2 else 1) * rng.uniform(0.55, 1.25)) for i in range(16)] + [(0.66, 0.06), (0.60, 0.42), (0.60, -0.45)]
    extra = [(rng.uniform(0.06, 0.70), rng.choice([-1, 1]) * rng.uniform(0.2, 1.7)) for _ in range(40)]
    for k, (t, a) in enumerate(extra[:14] + leaves + extra[14:]):
        if k > 33 and (cov * card).sum() / card.sum() > 0.80:
            break
        s = np.linspace(0.02, 0.6, 120)
        L = s[np.argmax(rim(0.5 + s * np.sin(a), t + s * np.cos(a)) > rng.uniform(0.92, 1.03))]
        L = float(np.clip(L, 0.14, 0.34))
        asp = rng.uniform(0.42, 0.56)
        dx, dy = u - 0.5, v - t
        al, ac = dx * np.sin(a) + dy * np.cos(a), dx * np.cos(a) - dy * np.sin(a)
        q = np.clip(al / L, 0, 1)
        half = L * asp * 0.5 * np.sin(np.pi * q ** 0.75) ** 0.9
        inside = (al > 0) & (al < L) & (np.abs(ac) < half)
        val = rng.uniform(0.22, 1.0)
        mid = np.exp(-(ac / 0.006) ** 2)
        w = (q - np.abs(ac) / L * 1.2) * 8
        ht = 0.55 + 0.45 * (1 - np.maximum(mid, np.exp(-((np.abs(w - np.round(w))) / 0.07) ** 2) * 0.6))
        # each leaf casts a little shade on the ones beneath it
        near = np.clip(1 - (np.abs(ac) - half) / 0.012, 0, 1) * (al > -0.01) * (al < L + 0.01)
        tone *= 1 - 0.35 * near
        tone[inside] = (val * (0.85 + 0.3 * (ac / (half + 1e-6))))[inside]
        hgt[inside] = ht[inside]
        cov[inside] = 1
    return stack(np.clip(tone, 0, 1), hgt, cov)


@tex("needles")      # conifer fan: R tone, G height, B coverage; V along the twig
def _():
    n, m = 1024, 256
    y, x = np.mgrid[0:n, 0:m].astype(F)
    v, u = (y + 0.5) / n, (x + 0.5) / m
    s = np.abs(u - 0.5) * 2
    side = (u > 0.5).astype(F)
    q = (v - s * 0.085) * 88 + side * 0.5
    i = np.floor(q)
    rng = np.random.default_rng(402)
    r = rng.random((2, 200)).astype(F)
    rr = r[side.astype(int), np.clip(i, 0, 199).astype(int)]
    d = np.abs(q - i - 0.5)
    cov = ((d < 0.30 * (1.15 - s)) & (s < 0.62 + 0.38 * rr)) | (s < 0.075)
    return stack(np.where(s < 0.075, 0.1, rr), 1 - d, cov.astype(F))


@tex("petal")
def _():
    n, m = 1024, 512
    y, x = np.mgrid[0:n, 0:m].astype(F)
    v, u = (y + 0.5) / n, (x + 0.5) / m
    wob = spec(n, m, 1.8, 101, raw=True) * 0.006
    k = (u - 0.5) / (0.35 + 0.65 * np.sqrt(v)) + wob
    st = 0
    for i, (f, a) in enumerate(((9, 0.5), (17, 0.3), (39, 0.2))):
        st = st + a * (0.5 + 0.5 * np.cos(2 * np.pi * (k * f + i * 0.21))) ** 3
    cr = spec(n, m, 1.25, 103, ay=4.0)
    f1, _, rid, *_ = worley(n, 40, 104, m=m, cellsx=20)
    return stack(st * (0.35 + 0.65 * smooth(1 - v, 0, 0.9)), 0.55 * cr + 0.45 * (1 - st), smooth(0.33 - f1, 0, 0.1) * (rid > 0.45))


# ---------------------------------------------------------------- cloth
def _weave(n, k, seed, irr, gap):
    y, x = np.mgrid[0:n, 0:n].astype(F)
    wy = spec(n, n, 1.2, seed, ax=7.0, raw=True) * irr
    wx = spec(n, n, 1.2, seed + 1, ay=7.0, raw=True) * irr
    a, b = x / n * k + wx, y / n * k + wy
    ia, ib = np.floor(a), np.floor(b)
    ua, ub = a - ia - 0.5, b - ib - 0.5
    over = ((ia + ib) % 2) > 0.5
    warp_h = np.sqrt(np.clip(1 - (ua / gap) ** 2, 0, 1)) * (0.55 + 0.45 * np.cos(ub * np.pi) * np.where(over, 1, -1))
    weft_h = np.sqrt(np.clip(1 - (ub / gap) ** 2, 0, 1)) * (0.55 + 0.45 * np.cos(ua * np.pi) * np.where(over, -1, 1))
    top = warp_h > weft_h
    rng = np.random.default_rng(seed + 2)
    ra, rb = rng.random(k).astype(F), rng.random(k).astype(F)
    tone = np.where(top, ra[ia.astype(int) % k], rb[ib.astype(int) % k])
    fib = np.where(top, spec(n, n, 0.4, seed + 3, ay=12.0), spec(n, n, 0.4, seed + 4, ax=12.0))
    h = np.maximum(warp_h, weft_h)
    return stack(0.5 * tone + 0.5 * fib, h, top.astype(F))


@tex("linen")       # 40 threads = 5 cm
def _():
    return _weave(1024, 40, 111, 0.10, 0.47)


@tex("burlap")      # 26 threads = 10 cm
def _():
    return _weave(1024, 26, 121, 0.16, 0.40)


@tex("fibre")       # matted fibres (wool, coir, moss, paper) 12 cm
def _():
    t1, h1 = strokes(1024, 1024, 46000, 131, (24, 90), (0.6, 1.5), curve=2.4)
    t2, h2 = strokes(1024, 1024, 26000, 132, (10, 34), (0.5, 1.1), curve=3.0)
    return stack(t1 * (0.35 + 0.65 * h1), norm(0.7 * h1 + 0.3 * h2, 0, 100), t2 * h2)


# ---------------------------------------------------------------- ground
@tex("gravel")      # 1.0 m
def _():
    n = 2048
    hgt = np.zeros((n, n), F)
    rid = np.zeros((n, n), F)
    for i, (c, amp, keep) in enumerate(((84, 0.55, 0.0), (52, 0.80, 0.25), (31, 1.0, 0.62))):
        f1, f2, r, dy, dx = worley(n, c, 141 + i, jitter=0.92, wy=spec(n, n, 1.3, 150 + i, raw=True) * 0.10, wx=spec(n, n, 1.3, 160 + i, raw=True) * 0.10)
        dome = np.sqrt(np.clip(1 - (f1 / np.clip(0.30 + (f2 - f1) * 0.42 + 0.16, 0.05, 0.62)) ** 2, 0, 1)) * amp * (0.75 + 0.25 * r)
        dome = dome * (((r * 7.13) % 1) > keep)
        up = dome > hgt
        hgt = np.where(up, dome, hgt)
        rid = np.where(up, (r * 13.7 + i * 0.37) % 1, rid)
    fine = spec(n, n, 0.6, 171)
    return stack(rid, 0.90 * hgt + 0.10 * fine, 0.65 * fine + 0.35 * spec(n, n, 1.2, 172))


@tex("soil")        # 0.9 m
def _():
    n = 2048
    f1, f2, r1, *_ = worley(n, 46, 181, wy=spec(n, n, 1.2, 182, raw=True) * 0.3, wx=spec(n, n, 1.2, 183, raw=True) * 0.3)
    g1, g2, r2, *_ = worley(n, 130, 184, wy=spec(n, n, 1.0, 185, raw=True) * 0.3, wx=spec(n, n, 1.0, 186, raw=True) * 0.3)
    clump = (1 - f1) * (0.4 + 0.6 * r1)
    crumb = (1 - g1) * (0.3 + 0.7 * r2)
    hgt = 0.34 * spec(n, n, 1.6, 187) + 0.30 * norm(clump) + 0.26 * norm(crumb) + 0.10 * spec(n, n, 0.3, 188)
    st, sh = strokes(n, n, 2600, 189, (8, 46), (1.0, 3.4), curve=0.7)
    deb = (sh > 0) * (0.35 + 0.65 * st)
    return stack(0.55 * r1 + 0.45 * r2, norm(hgt + 0.10 * (sh > 0)), deb)


@tex("grass")       # 1.0 m, seen from above
def _():
    t, h = strokes(2048, 2048, 150000, 191, (22, 95), (0.8, 2.3), curve=1.3)
    return stack(t, h, spec(2048, 2048, 1.4, 192))


@tex("moss")        # 0.16 m
def _():
    n = 1024
    f1, f2, r, *_ = worley(n, 15, 201, wy=spec(n, n, 1.2, 202, raw=True) * 0.12, wx=spec(n, n, 1.2, 203, raw=True) * 0.12)
    st, sh = strokes(n, n, 60000, 204, (7, 22), (0.6, 1.5), curve=1.0)
    cush = np.clip(1 - f1 * 1.15, 0, 1)
    return stack(0.45 * r + 0.55 * st, norm(0.62 * cush + 0.38 * sh), spec(n, n, 1.5, 205))


# ---------------------------------------------------------------- glazing dirt and condensation, 1.0 m
@tex("glassdirt")
def _():
    n = 2048
    fog = warp(spec(n, n, 1.55, 211), 34, 212)
    drop = np.zeros((n, n), F)
    for i, (c, k, lo) in enumerate(((210, 0.34, 0.45), (110, 0.36, 0.68), (56, 0.30, 0.86))):
        f1, _, r, *_ = worley(n, c, 213 + i)
        rad = k * (0.45 + 0.55 * ((r * 5.3) % 1))
        drop = np.maximum(drop, np.sqrt(np.clip(1 - (f1 / rad) ** 2, 0, 1)) * (r > lo) * (0.5 + 0.25 * i))
    run = np.zeros((n, n), F)
    rng = np.random.default_rng(219)
    y = np.arange(n)
    for _k in range(120):
        x0, y0, L = rng.random() * n, int(rng.random() * n), int(rng.uniform(120, 760))
        path = x0 + np.cumsum(rng.standard_normal(L)) * 0.35
        for w in range(-3, 4):
            run[(y0 - y[:L]) % n, np.round(path + w).astype(int) % n] = np.maximum(run[(y0 - y[:L]) % n, np.round(path + w).astype(int) % n], (1 - (w / 3.6) ** 2) * (0.35 + 0.65 * np.linspace(0.2, 1, L)))
    stain = 0.6 * spec(n, n, 0.95, 220, ay=6.0) + 0.4 * spec(n, n, 0.5, 221)
    return stack(np.clip(fog, 0, 1), drop, np.maximum(0.75 * run, 0.5 * smooth(stain, 0.55, 0.95)))


@tex("caustic")     # photon-mapped wave field, 1.0 m
def _():
    n, g = 1024, 4096
    h = spec(n, n, 1.0, 231, lo=3, hi=11, raw=True) + 0.35 * spec(n, n, 1.0, 232, lo=9, hi=24, raw=True)
    gy, gx = slope(h)
    k = 5.2 / (np.hypot(gy, gx).mean() + 1e-9)
    y, x = np.mgrid[0:g, 0:g].astype(F) * (n / g)
    acc = np.zeros(n * n)
    yy = np.floor((y + samp(gy, y, x) * k * 5.0) % n).astype(np.int64) % n
    xx = np.floor((x + samp(gx, y, x) * k * 5.0) % n).astype(np.int64) % n
    acc += np.bincount((yy * n + xx).ravel(), minlength=n * n)
    a = acc.reshape(n, n).astype(F) / (g / n) ** 2
    a = blur(a, 0.9)
    lo_ = np.clip(a / 7.0, 0, 1) ** 0.8
    return stack(lo_, blur(lo_, 5) * 1.6, blur(lo_, 14) * 2.0)


@tex("clouds")      # R high cirrus, G low bars, B sun-side light for the bars
def _():
    n = 2048
    y, x = np.mgrid[0:n, 0:n].astype(F)
    wy, wx = spec(n, n, 2.2, 241, raw=True) * 58, spec(n, n, 2.2, 242, raw=True) * 58
    fy = spec(n, n, 1.5, 249, raw=True) * 5
    st = samp(spec(n, n, 0.95, 243, ax=9.0), y + wy + fy, x + wx)
    st2 = samp(spec(n, n, 0.75, 244, ax=20.0), y + wy + fy * 1.6, x + wx)
    puff = samp(spec(n, n, 1.5, 250, ax=2.2), y + wy, x + wx)
    cov = spec(n, n, 2.2, 245, ax=1.8)
    cir = smooth(st * 0.42 + st2 * 0.26 + puff * 0.32, 0.42, 0.92) * smooth(cov, 0.44, 0.86)
    c = samp(spec(n, n, 1.55, 246, ax=2.3), y + wy * 0.5, x + wx * 0.5) * 0.76 + 0.24 * spec(n, n, 1.05, 247, ax=1.4)
    cov2 = spec(n, n, 2.0, 248, ax=1.4)
    den = smooth(c + 0.55 * (cov2 - 0.5), 0.52, 0.90)
    s = blur(den, 7)
    lit = np.clip(0.5 + 2.6 * (s - np.roll(np.roll(blur(den, 12), -22, 0), 20, 1)), 0, 1)
    return stack(cir, den, lit)


# ---------------------------------------------------------------- metals, mineral surfaces
@tex("galv")        # 0.6 m
def _():
    n = 1024
    wy, wx = spec(n, n, 1.0, 251, raw=True) * 0.10, spec(n, n, 1.0, 252, raw=True) * 0.10
    f1, f2, r, dy, dx = worley(n, 26, 253, wy=wy, wx=wx)
    ang = r * 6.283
    fern = 0.5 + 0.5 * np.cos((dy * np.sin(ang) + dx * np.cos(ang)) * 44)
    tone = 0.66 * r + 0.16 * fern + 0.18 * spec(n, n, 0.7, 254)
    stain = warp(spec(n, n, 1.2, 255, ay=5.0), 12, 256)
    return stack(tone, np.clip((f2 - f1) * 2.2, 0, 1), stain)


@tex("marble")      # 0.9 m
def _():
    n = 1024
    y, x = np.mgrid[0:n, 0:n].astype(F) / n
    w1, w2 = spec(n, n, 1.75, 261, raw=True), spec(n, n, 1.75, 262, raw=True)
    rough = spec(n, n, 1.1, 263, raw=True)
    a = np.abs(np.sin(np.pi * (2 * x + 3 * y + w1 * 0.34 + rough * 0.012)))
    b = np.abs(np.sin(np.pi * (5 * x - 2 * y + w2 * 0.42 + rough * 0.02)))
    c = np.abs(np.sin(np.pi * (3 * x + 7 * y + (w1 - w2) * 0.40)))
    mask = spec(n, n, 1.8, 264)
    v = np.maximum.reduce([smooth(1 - a * 9.0, 0, 1) * smooth(mask, 0.25, 0.8), 0.6 * smooth(1 - b * 16, 0, 1) * smooth(1 - mask, 0.35, 0.8), 0.35 * smooth(1 - c * 22, 0, 1)])
    v = np.maximum(v, 0.30 * smooth(1 - a * 2.2, 0, 1) * mask)
    return stack(v, spec(n, n, 1.7, 266), spec(n, n, 0.6, 267))


@tex("patina")      # 0.6 m; R verdigris field, G drips, B crust
def _():
    n = 1024
    a = warp(spec(n, n, 1.05, 271), 14, 272)
    d = warp(spec(n, n, 0.95, 273, ay=9.0), 6, 274)
    f1, *_ = worley(n, 74, 275)
    return stack(a, d, norm(0.6 * spec(n, n, 0.6, 276) + 0.4 * (1 - f1)))


@tex("bark")        # 0.5 m, V along the trunk
def _():
    n = 1024
    r = 1 - np.abs(warp(spec(n, n, 1.25, 281, ay=5.0, raw=True), 12, 282)) * 1.3
    f = spec(n, n, 0.6, 283, ay=7.0)
    return stack(0.5 * spec(n, n, 1.3, 284) + 0.5 * f, norm(0.75 * np.clip(r, 0, 1) + 0.25 * f), spec(n, n, 1.7, 285))


@tex("paper")       # 0.25 m
def _():
    n = 1024
    t, h = strokes(n, n, 15000, 291, (10, 60), (0.5, 1.0), curve=1.6)
    band = spec(n, n, 0.7, 292, ax=18.0)
    return stack(0.55 * spec(n, n, 0.8, 293) + 0.45 * t * h, 0.5 * spec(n, n, 1.0, 294) + 0.3 * h + 0.2 * band, spec(n, n, 1.9, 295))


@tex("print")       # a printed page: greeked text columns, 1 tile = one page
def _():
    n, m = 1024, 768
    rng = np.random.default_rng(301)
    a = np.zeros((n, m), F)
    y = 110
    while y < n - 90:
        ind = 86 + (40 if rng.random() < 0.18 else 0)
        end = m - 86 - (int(rng.random() * 260) if rng.random() < 0.16 else 0)
        x = ind
        while x < end:
            w = int(rng.integers(10, 58))
            for q in range(x, min(x + w, end), 7):
                hh = int(rng.choice([6, 6, 6, 9, 9]))
                a[y - hh:y, q:q + int(rng.integers(3, 6))] = rng.uniform(0.6, 1)
            x += w + 9
        y += 17 if rng.random() > 0.06 else 40
    a[58:66, 300:470] = 0.8
    return stack(blur(a, 0.8), spec(n, m, 0.8, 302), spec(n, m, 1.8, 303))


# ---------------------------------------------------------------- output
def write(path, a):
    import OpenImageIO as oiio
    a8 = (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    s = oiio.ImageSpec(a.shape[1], a.shape[0], a.shape[2], oiio.UINT8)
    s.attribute("png:compressionLevel", 9)
    o = oiio.ImageOutput.create(path)
    o.open(path, s)
    o.write_image(np.ascontiguousarray(a8))
    o.close()


def ensure(out, names=None):
    os.makedirs(out, exist_ok=True)
    for k in names or REG:
        p = os.path.join(out, k + ".png")
        if not os.path.exists(p):
            write(p, REG[k]()[::-1])      # image row 0 is the top; texture V grows upwards


if __name__ == "__main__":
    import time
    for k in sys.argv[2:] or list(REG):
        t = time.time()
        ensure(sys.argv[1], [k])
        print(k, round(time.time() - t, 1), "s", flush=True)
