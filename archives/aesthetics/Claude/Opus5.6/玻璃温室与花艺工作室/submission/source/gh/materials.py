"""Every surface in the scene.  One function per material; each returns the surface closure and writes its own output node."""
import bpy
from . import core
from .core import C, caustics, cloud, flicker, haze, time
from .nodes import T

MATS = {}


def mat(name, **settings):
    """Register a material builder.  settings are bpy.types.Material properties."""
    def deco(fn):
        MATS[name] = (fn, settings)
        return fn
    return deco


def build(name):
    m = bpy.data.materials.get(name)
    if m and m.get("gh_built"):
        return m
    fn, st = MATS[name]
    m = m or bpy.data.materials.new(name)
    t = T(m.node_tree)
    r = fn(t)
    surf, extra = r if isinstance(r, tuple) else (r, {})
    t.output(surf, **extra)
    t.layout()
    for k, v in dict(dict(surface_render_method="DITHERED", use_backface_culling=False), **st).items():
        setattr(m, k, v)
    m["gh_built"] = True
    return m


# ---------------------------------------------------------------- helpers
def r2(t, k):
    """Decorrelated per-object random numbers."""
    return t.frac(t.rnd * k + 0.137 * k)


def world_uv(t, size, jitter=False):
    p = t.pos * (1.0 / size)
    if jitter:
        p = p + t.xyz(t.rnd * 7.3, t.rnd * 3.1, t.rnd * 5.7)
    return p


def obj_uv(t, size):
    return t.obj * (1.0 / size) + t.xyz(t.rnd * 7.3, t.rnd * 3.1, t.rnd * 5.7)


def shade(c, k):
    return tuple(x * k for x in c)


THIN = dict(thickness_mode="SLAB")


# ================================================================ iron, copper, brass, zinc
def _painted_iron(t, paint, warm, rust=1.0, gloss=0.40, size=1.1):
    p = t.img("paint", world_uv(t, size), box=0.25)
    peel, relief, run = p.r, p.g, p.b
    big = t.img("noise_a", world_uv(t, 3.3), box=0.3)
    fine = t.img("noise_a", world_uv(t, 0.21), box=0.3)
    cav, cvx = t.attr("cav"), t.attr("cvx")
    thr = 0.985 - 0.15 * rust * big.r - cav * 0.30 - cvx * 0.05 * rust - (fine.g - 0.5) * 0.16
    bare = t.step(peel, thr, thr + 0.02)
    halo = t.step(peel, thr - 0.09, thr) * (1.0 - bare)
    grime = t.sat(cav * 1.45 + t.step(run, 0.55, 0.95) * 0.34 + t.step(big.g, 0.55, 0.95) * 0.14)
    col = t.mix(big.g * 0.5, paint, warm)
    col = t.mix(halo * 0.42, col, C("#B08A62"))
    col = t.mix(grime * 0.62, col, C("#5F543C"))
    rustc = t.mix(fine.r, C("#3B1D12"), C("#7C4524"))
    col = t.mix(bare, col, rustc)
    rough = t.lerp(bare, gloss + grime * 0.22 + (1.0 - relief) * 0.10, 0.88)
    n = t.bump(relief, 0.45, 0.004)
    return t.principled(col, rough, 0.0, n, spec=0.45)


@mat("MAT_CastIron")
def _(t):
    return _painted_iron(t, C("#E9E4D6"), C("#D6CEB9"), size=0.62)


@mat("MAT_CastIron_Sage")         # door jambs, garden furniture: old sage-green paint
def _(t):
    return _painted_iron(t, C("#84998A"), C("#6C8272"), rust=1.0, size=0.5)


@mat("MAT_CastIron_Black")        # stove, garden gate, grates
def _(t):
    p = t.img("stone", world_uv(t, 0.7), box=0.25)
    big = t.img("noise_a", world_uv(t, 0.9), box=0.3).g
    cvx, cav = t.attr("cvx"), t.attr("cav")
    rust = t.step(big + cav * 0.35, 0.66, 0.92)
    col = t.mix(p.r, C("#15151A"), C("#2B2A2C"))
    col = t.mix(cvx * 0.6, col, C("#55504C"))
    col = t.mix(rust * 0.75, col, C("#5A2C16"))
    return t.principled(col, 0.42 + rust * 0.4 + p.g * 0.08, 0.35, t.bump(p.g, 0.35, 0.002))


@mat("MAT_Iron_Wire")             # basket wires, chains, orchid mesh
def _(t):
    n = t.img("noise_a", world_uv(t, 0.4), box=0.3).g
    return t.principled(t.mix(t.step(n, 0.55, 0.8), C("#4A443C"), C("#6B3A1E")), 0.55, 0.6)


@mat("MAT_Steel_Tool")            # blades, tines
def _(t):
    p = t.img("patina", obj_uv(t, 0.5), box=0.25)
    rust = t.step(p.r + p.b * 0.25, 0.74, 0.95)
    col = t.mix(p.g, C("#8D8A86"), C("#B9B6B0"))
    return t.principled(t.mix(rust, col, C("#6A3517")), 0.28 + p.g * 0.18 + rust * 0.45, 1.0 - rust * 0.85, t.bump(p.b, 0.15, 0.001))


def _copper(t, patina_level, wet=0.0, size=0.6, bright="#D98A5E", brown="#6E3A22", bump=0.5):
    p = t.img("patina", world_uv(t, size), box=0.25)
    cav, cvx = t.attr("cav"), t.attr("cvx")
    ao = t.ao(0.07, 6)
    crease = t.sat((1.0 - ao) * 1.25 + cav * 0.7)
    m = p.r * 0.62 + crease * 0.62 + t.step(p.g, 0.5, 0.95) * 0.16 - cvx * 0.42 + patina_level
    verd = t.step(m, 0.52, 0.80)
    rim = t.step(m, 0.36, 0.56) * (1.0 - verd)
    metalc = t.mix(t.sat(cvx * 1.9 + p.b * 0.55 + 0.10), C(brown), C(bright))
    metalc = t.mix(rim * 0.60, metalc, C("#4A2A1C"))
    vc = t.mix(p.g, C("#35786A"), C("#7DB8A2"))
    vc = t.mix(t.step(p.b, 0.55, 0.9) * 0.55, vc, C("#B4D2BC"))
    col = t.mix(verd, metalc, vc)
    rough = t.lerp(verd, 0.24 + p.b * 0.16 - cvx * 0.06, 0.74)
    n = t.bump(p.b * 0.55 + verd * 0.45, bump, 0.0018)
    kw = {}
    if wet:
        kw = dict(coat=t.sat(wet * (0.55 + p.g * 0.6)), coat_rough=0.06)
    return t.principled(col, rough, 1.0 - verd * 0.92, n, **kw)


@mat("MAT_Copper")                # the fountain: verdigris in the creases, polished lips, a film of water
def _(t):
    return _copper(t, 0.20, wet=0.40, size=0.42, bright="#E2A585", brown="#8A5D47")


@mat("MAT_Copper_Bright")         # watering can, brazier, sconce, trowels: handled every day
def _(t):
    return _copper(t, -0.22, size=0.30, bright="#E9AE8C", brown="#84503A", bump=0.25)


@mat("MAT_Copper_Roof")           # the lantern cap: fully weathered
def _(t):
    return _copper(t, 0.34, size=1.3, bump=0.6)


@mat("MAT_Brass")
def _(t):
    p = t.img("patina", obj_uv(t, 0.30), box=0.25)
    cav, cvx = t.attr("cav"), t.attr("cvx")
    dark = t.step(p.r * 0.75 + p.b * 0.35 + cav * 0.8 - cvx * 0.25, 0.58, 0.95)
    col = t.mix(p.g * 0.6, C("#C9973F"), C("#E3BC6A"))
    col = t.mix(dark * 0.80, col, C("#5B3A18"))
    return t.principled(col, 0.20 + dark * 0.30 + p.b * 0.10, 1.0, t.bump(p.b, 0.10, 0.0008))


@mat("MAT_Galvanized")
def _(t):
    p = t.img("galv", t.uv * (1.0 / 0.42) + t.xyz(t.rnd * 5, t.rnd * 9, 0))
    st = t.step(p.b, 0.55, 0.95)
    col = t.mix(p.r, C("#878E92"), C("#C3C9CB"))
    col = t.mix(st * 0.45, col, C("#E4E2DA"))
    col = t.mix(t.step(p.b * 0.6 + t.attr("cav"), 0.62, 0.95) * 0.5, col, C("#6F6352"))
    return t.principled(col, 0.34 + (1.0 - p.r) * 0.16 + st * 0.22, 0.92 - st * 0.35, t.bump(p.r, 0.08, 0.001))


@mat("MAT_Mirror")
def _(t):
    p = t.img("patina", t.obj * 1.6, box=0.2)
    spot = t.step(p.r * 0.7 + t.length(t.obj) * 1.2, 0.86, 1.15)
    return t.principled(t.mix(spot, C("#DCE0DC"), C("#6B6254")), 0.035 + spot * 0.4, 1.0)


# ================================================================ stone, brick, plaster, tile
def _stone_tex(t, size, jitter=True):
    v = world_uv(t, size)
    if jitter:
        v = v + t.xyz(t.rnd * 5.1, t.rnd * 8.7, t.rnd * 3.3)
    return t.img("stone", v, box=0.25)


def _pond_wet(t, z0=0.33, reach=0.16):
    """Wetness around the pond: strongest at the waterline, fading outwards over the coping."""
    r = t.length(t.xyz(t.pos.x, t.pos.y, 0))
    n = t.img("noise_a", t.xyz(t.pos.x / 0.9, t.pos.y / 0.9, 0)).g
    near = 1.0 - t.step(r + (n - 0.5) * 0.30, 2.18, 2.18 + reach * 2.6)
    return t.sat(near)


@mat("MAT_Stone_Flag")
def _(t):
    p = _stone_tex(t, 1.5)
    k = 1.0 / (2 * 6.9)
    fm = t.img("floor_map", t.xyz(t.pos.x * k + 0.5, t.pos.y * k + 0.5, 0), interp="Cubic")
    edge, wet, mossy = fm.r, fm.g, fm.b
    top = t.step(t.gnrm.z, 0.5, 0.9)
    tone = t.ramp(t.rnd, [(0.0, C("#8C8271")), (0.22, C("#A2947C")), (0.42, C("#7B766C")), (0.60, C("#978672")), (0.80, C("#6F7069")), (1.0, C("#A89C88"))], "CONSTANT")
    tone = t.mix(0.35, tone, C("#8F8675"))
    col = t.mix(p.r, tone * 0.62, tone * 1.22)
    col = t.mix(p.b * 0.35, col, C("#A9A48C"))
    dirt = (1.0 - t.step(edge, 0.05, 0.75))
    col = t.mix(dirt * 0.62, col, C("#3E3525"))
    ms = t.step((1.0 - edge) * 1.05 + mossy * 0.55 + p.g * 0.22, 0.98, 1.22) * top
    mt = t.img("moss", t.pos * (1 / 0.16), box=0.2)
    mcol = t.mix(mt.r, C("#2E3E12"), C("#728A2C"))
    w = wet * top * (1.0 - ms)
    col = t.mix(w * 0.55, col, col * 0.42)
    col = t.mix(ms, col, mcol)
    col = col * cloud(t, 0.26)
    puddle = t.step(wet + (1.0 - p.g) * 0.35, 0.80, 1.10) * (1.0 - ms)
    rough = t.lerp(t.sat(w * 0.75), 0.60 + p.g * 0.18, 0.20)
    rough = t.lerp(puddle, rough, 0.07)
    h = p.g * 0.55 * (1.0 - puddle * 0.9) + ms * (0.5 + mt.g * 0.6) + edge * 0.5
    n = t.bump(h, 0.55, 0.006)
    s = t.principled(col, rough, 0.0, n, spec=0.5)
    r = t.length(t.xyz(t.pos.x, t.pos.y, 0))
    ring = (1.0 - t.step(r, 2.75, 3.75)) * top * t.step(t.pos.x - t.pos.y, -3.4, 2.8)
    return t.adds(s, t.emission(t.scale((1.0, 0.62, 0.30), caustics(t, 1.35) * ring), t.sepc(col)[0] * 0.55))


def _coping(t, base, pond=False):
    p = _stone_tex(t, 1.6)
    top = t.step(t.gnrm.z, 0.3, 0.9)
    tone = t.mix(t.rnd, shade(C(base), 0.80), shade(C(base), 1.12))
    col = t.mix(p.r, tone * 0.66, tone * 1.16)
    col = t.mix(p.b * 0.55, col, C("#8E8D68"))
    streak = t.img("patina", t.xyz(t.pos.x + t.pos.y, t.pos.z, 0) * 1.4).g
    col = t.mix(t.step(streak, 0.55, 0.95) * (1.0 - top) * 0.45, col, C("#4A4534"))
    big = t.img("noise_a", world_uv(t, 1.9), box=0.3)
    green = t.step(big.r * 0.7 + big.g * 0.5 + p.b * 0.3, 0.86, 1.18)
    col = t.mix(green * 0.55, col, C("#5B6B2C"))
    rough = 0.66 + p.g * 0.16
    hgt = p.g
    extra = None
    if pond:
        wet = _pond_wet(t)
        col = t.mix(wet * 0.80, col, col * 0.36)
        rough = t.lerp(wet, rough, 0.13)
        c = caustics(t, 1.9)
        r = t.length(t.xyz(t.pos.x, t.pos.y, 0))
        lee = (0.15 + 0.85 * t.step(t.pos.x - t.pos.y, -1.6, 2.6)) * (1.0 - t.step(r, 2.25, 2.62) * 0.75)
        extra = t.emission(t.scale((1.0, 0.62, 0.30), c * lee * t.sepc(p)[0]), 0.34)
    n = t.bump(hgt, 0.55, 0.005)
    s = t.principled(col, rough, 0.0, n)
    return t.adds(s, extra) if extra else s


@mat("MAT_Stone_Coping")
def _(t):
    return _coping(t, "#B4A78E")


@mat("MAT_Stone_Coping_Pond")
def _(t):
    return _coping(t, "#B0A289", pond=True)


@mat("MAT_Stone_Rough")
def _(t):
    p = _stone_tex(t, 1.2)
    big = t.img("noise_a", world_uv(t, 0.8), box=0.3)
    col = t.mix(p.r, C("#4E473B"), C("#A39781"))
    green = t.step(big.r * 0.6 + big.g * 0.6 + t.nrm.z * 0.12, 0.72, 1.0)
    col = t.mix(green * 0.6, col, C("#4C5B24"))
    return t.principled(col, 0.72, 0.0, t.bump(p.g, 0.7, 0.008))


@mat("MAT_Stone_Submerged")       # pond lining, island rocks: wet above the waterline, lit by caustics below it
def _(t):
    p = _stone_tex(t, 1.1, False)
    big = t.img("noise_a", world_uv(t, 0.9), box=0.3)
    z = t.pos.z
    col = t.mix(p.r, C("#5A5140"), C("#AFA083"))
    alg = t.step(big.r * 0.7 + big.g * 0.5, 0.55, 0.95)
    col = t.mix(alg * 0.55, col, C("#4F5E2A"))
    wetline = 1.0 - t.step(z + (big.g - 0.5) * 0.10, 0.36, 0.47)
    r = t.length(t.xyz(t.pos.x, t.pos.y, 0))
    inside = 1.0 - t.step(r, 2.30, 2.40)
    wet = wetline * inside
    col = t.mix(wet * 0.7, col, col * 0.45)
    rough = t.lerp(wet, 0.74, 0.16)
    under = (1.0 - t.step(z, 0.28, 0.40)) * inside
    rocks = t.step(z, 0.33, 0.37) * inside * 0.45
    c = caustics(t, 1.7)
    lee = 0.35 + 0.65 * t.step(t.pos.x - t.pos.y, -2.0, 2.4)
    e = t.emission(t.scale((1.0, 0.72, 0.40), c * lee * (under * 1.5 + rocks * 0.45)) * col, 1.0)
    return t.adds(t.principled(col, rough, 0.0, t.bump(p.g, 0.7, 0.007)), e)


def _brick(t, isl=False, exterior=0.0, pal=("#7C3A26", "#9C5236", "#8A4529", "#B0704E", "#5F3024")):
    rn = t.frac(t.rnd + t.attr("isl") * 3.7) if isl else t.rnd
    v = (t.obj * (1 / 0.62)) + t.xyz(rn * 17.0, rn * 11.0, rn * 23.0)
    p = t.img("stone", v, box=0.25)
    tone = t.ramp(rn, [(0.0, C(pal[0])), (0.24, C(pal[1])), (0.46, C(pal[2])), (0.66, C(pal[3])), (0.76, C(pal[1])), (0.92, C(pal[4]))], "CONSTANT")
    tone = t.mix(0.25, tone, C(pal[2]))
    col = t.mix(p.r, tone * 0.70, tone * 1.22)
    big = t.img("noise_a", world_uv(t, 2.6), box=0.3)
    salt = t.step(big.g * 0.7 + p.b * 0.4, 0.72, 1.05)
    col = t.mix(salt * 0.30, col, C("#CDBBA4"))
    low = 1.0 - t.step(t.pos.z + (big.r - 0.5) * 0.5, -0.1, 0.42)
    col = t.mix(low * (0.28 + 0.25 * exterior), col, C("#46442A"))
    if exterior:
        lich = t.step(big.r * 0.7 + p.b * 0.6, 0.78, 1.1)
        col = t.mix(lich * 0.4 * exterior, col, C("#7E8355"))
    return t.principled(col, 0.80 - p.r * 0.10, 0.0, t.bump(p.g, 0.65, 0.004), spec=0.3)


@mat("MAT_Brick")
def _(t):
    return _brick(t)


@mat("MAT_Brick_Dwarf")           # many bricks per mesh: colour by island
def _(t):
    return _brick(t, isl=True)


@mat("MAT_Brick_Garden")
def _(t):
    return haze(t, _brick(t, exterior=1.0), 1 / 420.0, 14.0)


@mat("MAT_Mortar")
def _(t):
    p = _stone_tex(t, 0.8, False)
    big = t.img("noise_a", world_uv(t, 1.7), box=0.3)
    col = t.mix(p.r, C("#8F8674"), C("#C4BAA6"))
    low = 1.0 - t.step(t.pos.z + (big.g - 0.5) * 0.4, -0.05, 0.36)
    col = t.mix(low * 0.55, col, C("#565336"))
    return t.principled(col, 0.92, 0.0, t.bump(p.g, 0.8, 0.004), spec=0.2)


def _plaster(t, a, b, stain, outdoor=False):
    p = t.img("plaster", world_uv(t, 2.4), box=0.2)
    big = t.img("noise_a", world_uv(t, 5.2), box=0.3)
    col = t.mix(p.r, C(a), C(b))
    z = t.pos.z
    low = 1.0 - t.step(z + (big.g - 0.5) * 0.5, 0.92, 1.45)
    st = t.step(big.r * 0.55 + p.r * 0.55, 0.62, 0.95)
    drip = t.img("patina", t.xyz((t.pos.x + t.pos.y) * 0.55, z * 0.40, 0)).g
    col = t.mix(low * 0.35 + st * 0.22 + t.step(drip, 0.62, 0.98) * (0.30 if outdoor else 0.13), col, C(stain))
    col = t.mix(p.b * 0.6, col, C("#7A6A52"))
    s = t.principled(col, 0.86, 0.0, t.bump(p.g, 0.35, 0.006), spec=0.25)
    return s


@mat("MAT_Plaster")
def _(t):
    return _plaster(t, "#E9DDC6", "#D6C6A8", "#A38C68")


@mat("MAT_Plaster_Exterior")
def _(t):
    return _plaster(t, "#E3D6BC", "#CDBC9C", "#8B7A58", True)


def _glaze(t, body, dark, crackle=0.6, rough=0.10, size=0.25, gloss_var=0.08):
    p = t.img("noise_b", obj_uv(t, size), box=0.2)
    q = t.img("noise_a", obj_uv(t, 0.5), box=0.2)
    col = t.mix(q.g, dark, body)
    n = t.bump(q.r, 0.25, 0.004)
    return col, rough + q.g * gloss_var, n, p, q


@mat("MAT_Tile_Black")
def _(t):
    k = 1.0 / (2 * 6.9)
    p = t.img("stone", world_uv(t, 0.9), box=0.2)
    col = t.mix(p.r, C("#131418"), C("#2A2A2E"))
    wear = t.img("noise_a", world_uv(t, 1.3), box=0.2).g
    col = t.mix(t.step(wear, 0.45, 0.9) * 0.45, col, C("#5C564A"))
    return t.principled(col, 0.16 + t.step(wear, 0.35, 0.9) * 0.40, 0.0, t.bump(p.g, 0.18, 0.002))


@mat("MAT_Tile_Ivory")
def _(t):
    p = t.img("stone", world_uv(t, 0.9), box=0.2)
    col = t.mix(p.r, C("#B9A987"), C("#DCCFB2"))
    wear = t.img("noise_a", world_uv(t, 1.3), box=0.2).g
    col = t.mix(t.step(wear, 0.5, 0.95) * 0.45, col, C("#7D6E52"))
    return t.principled(t.mix(t.rnd * 0.3, col, C("#C9B48A")), 0.18 + t.step(wear, 0.35, 0.9) * 0.36, 0.0, t.bump(p.g, 0.18, 0.002))


@mat("MAT_Tile")                  # washstand: hand-made celadon glaze
def _(t):
    col, rough, n, p, q = _glaze(t, C("#8DB3A2"), C("#4E7F78"))
    col = t.mix(t.rnd * 0.55, col, C("#6E9C94"))
    cr = t.step(p.r, 0.72, 0.9)
    col = t.mix(cr * 0.35, col, C("#38483F"))
    return t.principled(col, rough, 0.0, n, spec=0.6)


@mat("MAT_Tile_Roof")
def _(t):
    p = t.img("stone", obj_uv(t, 0.8), box=0.2)
    tone = t.ramp(t.rnd, [(0.0, C("#7A4431")), (0.2, C("#95553A")), (0.45, C("#84492F")), (0.65, C("#A4674A")), (0.85, C("#5F382B"))], "CONSTANT")
    tone = t.mix(0.35, tone, C("#87503A"))
    col = t.mix(p.r, tone * 0.62, tone * 1.18)
    big = t.img("noise_a", world_uv(t, 2.2), box=0.3)
    lich = t.step(big.r * 0.6 + big.g * 0.35 + p.b * 0.35, 0.68, 0.98)
    col = t.mix(lich * 0.55, col, t.mix(p.g, C("#5E6432"), C("#A8A47C")))
    return t.principled(col * cloud(t, 0.30), 0.80, 0.0, t.bump(p.g, 0.5, 0.004), spec=0.3)


@mat("MAT_Marble")
def _(t):
    p = t.img("marble", t.xyz(t.obj.x, t.obj.y + t.obj.z, 0) * 1.55)
    col = t.mix(p.g, C("#F0ECE4"), C("#D9D6D2"))
    col = t.mix(p.r * 0.80, col, C("#6E7078"))
    col = t.mix(t.step(p.g, 0.7, 1.0) * p.r * 0.5, col, C("#A98F63"))
    return t.principled(col, 0.14 + p.b * 0.05, 0.0, spec=0.6, sss=0.06, sss_radius=(0.02, 0.018, 0.015), sss_scale=0.4)


@mat("MAT_Terracotta")
def _(t):
    p = t.img("stone", obj_uv(t, 0.55), box=0.2)
    q = t.img("noise_a", obj_uv(t, 0.42), box=0.25)
    tone = t.ramp(t.rnd, [(0.0, C("#B4603C")), (0.3, C("#C27249")), (0.55, C("#A7553A")), (0.8, C("#C98360"))])
    col = t.mix(p.r, tone * 0.72, tone * 1.12)
    zl = t.obj.z
    salt = t.step(q.g * 0.6 + q.b * 0.12 + r2(t, 5.3) * 0.30 + t.step(zl, 0.02, 0.16) * 0.14, 0.62, 0.92)
    col = t.mix(salt * 0.62, col, C("#DCCDB6"))
    damp = 1.0 - t.step(zl + (q.r - 0.5) * 0.05, 0.012, 0.065 + 0.05)
    col = t.mix(damp * 0.65, col, C("#5B2D1D"))
    alg = t.step(q.r + r2(t, 9.1) * 0.35, 0.86, 1.1) * (1.0 - t.step(zl, 0.05, 0.22))
    col = t.mix(alg * 0.5, col, C("#56642F"))
    turn = t.sin(zl * 900.0) * 0.5 + 0.5
    n = t.bump(p.g * 0.6 + turn * 0.10, 0.40, 0.002)
    return t.principled(col, 0.80 - damp * 0.28, 0.0, n, spec=0.35)


@mat("MAT_Ceramic_Glazed")        # palm urns: deep teal glaze breaking to amber over the flutes
def _(t):
    p = t.img("patina", world_uv(t, 0.8), box=0.25)
    q = t.img("noise_b", world_uv(t, 0.30), box=0.25)
    cvx = t.attr("cvx")
    col = t.mix(p.r, C("#0C3440"), C("#1F6A70"))
    col = t.mix(t.step(p.g, 0.5, 0.95) * 0.55, col, C("#4FA096"))
    col = t.mix(t.sat(t.step(cvx, 0.12, 0.55) * 0.75), col, C("#B07A3C"))
    col = t.mix(t.step(q.r, 0.80, 0.95) * 0.25, col, C("#0A2228"))
    return t.principled(col, 0.09 + p.b * 0.06, 0.0, t.bump(p.r * 0.7 + q.r * 0.1, 0.18, 0.004), spec=0.65, coat=0.6, coat_rough=0.03)


@mat("MAT_Ceramic_Mug")
def _(t):
    q = t.img("noise_b", t.obj * 9.0, box=0.25)
    p = t.img("patina", t.obj * 6.0, box=0.25)
    z = t.obj.z
    dip = t.step(z + (p.r - 0.5) * 0.02, 0.028, 0.036)
    col = t.mix(dip, C("#A98A66"), t.mix(p.r, C("#3C5C78"), C("#6E93A8")))
    col = t.mix(q.g * 0.65, col, C("#3A2A20"))
    return t.principled(col, t.lerp(dip, 0.62, 0.12), 0.0, spec=0.6)


@mat("MAT_Porcelain")
def _(t):
    """Cream porcelain with a cobalt line and a worn gilt rim (bands follow the lathe profile)."""
    v = t.uv.y
    q = t.img("noise_b", t.obj * 7.0, box=0.25)
    base = t.mix(q.b * 0.25, C("#F3EDDF"), C("#E4DAC6"))
    cvx = t.attr("cvx")
    gilt = t.step(cvx, 0.55, 0.80)
    col = t.mix(gilt * 0.0, base, C("#C79A45"))
    crack = t.step(q.r, 0.86, 0.98) * 0.12
    col = t.mix(crack, col, C("#8C7A5C"))
    return t.principled(col, 0.09, 0.0, spec=0.65, coat=0.5, coat_rough=0.03, sss=0.10, sss_radius=(0.01, 0.009, 0.007), sss_scale=0.3)


@mat("MAT_Porcelain_Blue")
def _(t):
    q = t.img("noise_b", t.obj * 7.0, box=0.25)
    col = t.mix(q.b, C("#1D3A78"), C("#3A5FA6"))
    return t.principled(col, 0.10, 0.0, spec=0.65, coat=0.5, coat_rough=0.03)


# ================================================================ timber, wicker
def _wood(t, tex, dark, mid, light, rough=0.45, wear=None, bump=0.35, coat=0.0, var=0.22, scale=1.0):
    g = t.uvmap("Grain")
    o1, o2 = r2(t, 7.7), r2(t, 17.3)
    v = t.xyz(g.x * 0.5 * scale + o1 * 3.0, g.y * 2.0 * scale + o2 * 5.0, 0)
    p = t.img(tex, v)
    q = t.img("noise_a", t.xyz(g.x * 0.42 + o2 * 9, g.y * 1.9 + o1 * 7, 0))
    f = t.sat(p.r * 0.95 + (q.r - 0.5) * 0.35 + (o1 - 0.5) * var)
    col = t.ramp(f, [(0.05, C(dark)), (0.42, C(mid)), (0.92, C(light))])
    col = t.mix(p.b * 0.72, col, shade(C(dark), 0.45))
    col = t.hsv(col, 0.5 + (o2 - 0.5) * 0.018, 0.92 + o1 * 0.16, 0.86 + o2 * 0.28)
    r = rough + (1.0 - p.g) * 0.16 + (q.g - 0.5) * 0.14
    if wear is not None:
        col = t.mix(wear * 0.40, col, col * 1.45)
        r = t.lerp(wear, r, 0.20 + (1.0 - p.g) * 0.12)
    n = t.bump(p.g, bump, 0.0022)
    kw = dict(coat=coat, coat_rough=0.12) if coat else {}
    return col, r, n, p, q, kw


@mat("MAT_Wood_Floor")
def _(t):
    x, y = t.pos.x, t.pos.y
    big = t.img("noise_a", world_uv(t, 2.7), box=0.3)
    # worn path: from the arch, around both sides of the workbench, towards the sink
    a = 1.0 - t.step(t.abs(y - 0.0) + (big.r - 0.5) * 0.5, 0.45, 0.95)
    a = a * t.step(x, -9.6, -8.6)
    b = 1.0 - t.step(t.abs(t.abs(y - 0.2) - 1.18) + (big.r - 0.5) * 0.5, 0.20, 0.62)
    b = b * (1.0 - t.step(x, -9.2, -8.4)) * t.step(x, -13.8, -12.8)
    path = t.sat(a + b)
    col, r, n, p, q, kw = _wood(t, "wood_old", "#3B2414", "#6E4626", "#9A6A3E", 0.52, wear=path, bump=0.45)
    grime = t.step(big.g, 0.45, 0.95)
    col = t.mix(grime * 0.30 * (1.0 - path), col, C("#2A1D12"))
    return t.principled(col, r, 0.0, n, spec=0.45)


@mat("MAT_Wood_Furniture")
def _(t):
    col, r, n, p, q, kw = _wood(t, "wood", "#5E3516", "#9A6231", "#C58E51", 0.40, coat=0.18)
    return t.principled(col, r, 0.0, n, **kw)


@mat("MAT_Wood_Bench")            # the florist's workbench: pale, scrubbed, stained
def _(t):
    col, r, n, p, q, kw = _wood(t, "wood", "#7C5330", "#A2744A", "#C29A6E", 0.46)
    big = t.img("noise_a", world_uv(t, 0.75), box=0.25)
    ring = t.step(big.g * 0.65 + big.r * 0.35, 0.58, 0.80)
    col = t.mix(ring * 0.32, col, C("#4B2D17"))
    scr = t.step(t.img("noise_b", world_uv(t, 0.5), box=0.25).r, 0.80, 0.95)
    col = t.mix(scr * 0.35, col, C("#D9B98B"))
    return t.principled(col, r + ring * 0.10, 0.0, n)


@mat("MAT_Wood_Dark")             # cabinets
def _(t):
    col, r, n, p, q, kw = _wood(t, "wood", "#3A2010", "#6D4122", "#93602F", 0.34, coat=0.30)
    return t.principled(col, r, 0.0, n, **kw)


@mat("MAT_Wood_Weathered")        # nursery bench, staging, ladder, seed flats: silvered by water
def _(t):
    col, r, n, p, q, kw = _wood(t, "wood_old", "#5A3D24", "#97704A", "#C19C70", 0.58, bump=0.55)
    big = t.img("noise_a", world_uv(t, 0.9), box=0.25)
    grey = t.step(big.r * 0.6 + big.g * 0.4, 0.45, 0.85)
    col = t.mix(grey * 0.42, col, C("#9A8E7A"))
    damp = t.step(big.g * 0.6 + big.b * 0.1 + (1.0 - big.r) * 0.3, 0.62, 0.86)
    col = t.mix(damp * 0.40, col, C("#4A3420"))
    return t.principled(col, r - damp * 0.18, 0.0, n)


@mat("MAT_Wood_Structure")        # roof trusses
def _(t):
    col, r, n, p, q, kw = _wood(t, "wood_old", "#26170D", "#4E321C", "#74502F", 0.66, bump=0.6)
    return t.principled(col, r, 0.0, n, spec=0.35)


@mat("MAT_Wood_Door")             # glasshouse doors and the arch: varnished mahogany
def _(t):
    col, r, n, p, q, kw = _wood(t, "wood", "#38200F", "#653D24", "#8E603C", 0.36, coat=0.30)
    low = 1.0 - t.step(t.pos.z + (q.g - 0.5) * 0.3, 0.05, 0.40)
    col = t.mix(low * 0.45, col, C("#3A281A"))
    return t.principled(col, r + low * 0.2, 0.0, n, **kw)


@mat("MAT_Wood_Painted")          # studio windows and garden door: chalky sage paint over old timber
def _(t):
    col, r, n, p, q, kw = _wood(t, "wood_old", "#5B4026", "#8C6A45", "#B08E63", 0.55, bump=0.5)
    pt = t.img("paint", world_uv(t, 0.75), box=0.25)
    bare = t.step(pt.r + (1.0 - p.g) * 0.20, 0.80, 0.84)
    paint = t.mix(pt.b, C("#6F8772"), C("#8DA38B"))
    paint = t.mix(p.b * 0.4, paint, C("#4C5D4C"))
    return t.principled(t.mix(bare, paint, col), t.lerp(bare, 0.52, 0.7), 0.0, n)


@mat("MAT_Firewood")
def _(t):
    p = t.img("bark", t.xyz(t.obj.x + t.obj.y, t.obj.z, 0) * 5.0)
    return t.principled(t.mix(p.r, C("#6B4524"), C("#C39A63")), 0.85, 0.0, t.bump(p.g, 0.6, 0.004))


@mat("MAT_Wicker")
def _(t):
    g = t.uv
    st = t.img("bark", t.xyz(g.y * 9.0 + t.rnd * 3, g.x * 2.0, 0))
    q = t.img("noise_a", obj_uv(t, 0.25), box=0.25)
    col = t.mix(st.r, C("#7A5128"), C("#C99A5A"))
    col = t.mix(t.rnd * 0.35, col, C("#8F6233"))
    col = t.mix(t.step(q.g, 0.55, 0.95) * 0.4, col, C("#5A3A1C"))
    return t.principled(col, 0.52, 0.0, t.bump(st.g, 0.45, 0.0015), spec=0.4)


@mat("MAT_Straw")                 # the hanging hat, broom rushes
def _(t):
    g = t.uv
    b = t.sin(g.y * 620.0) * 0.5 + 0.5
    st = t.img("bark", t.xyz(g.y * 14.0, g.x * 6.0 + t.rnd, 0))
    col = t.mix(st.r, C("#A97F42"), C("#E0C184"))
    col = t.mix(b * 0.30, col, C("#8A6230"))
    return t.principled(col, 0.60, 0.0, t.bump(b * 0.6 + st.g * 0.4, 0.5, 0.0012))


# ================================================================ glass
def _pane_grime(t, fog_amt, dirt_amt):
    """Per-pane condensation, water runs and dust gathered in the corners; returns scattering opacity and its colour."""
    pu = t.uvmap("Pane")
    u, v = pu.x, pu.y
    g = t.img("glassdirt", t.xyz(u * 0.95 + t.rnd * 7.1, v * 0.95 + r2(t, 5.9), 0))
    n = t.img("noise_a", t.xyz(u * 0.6 + r2(t, 3.7) * 5, v * 0.6 + t.rnd * 9, 0))
    e = t.min(t.min(u, 1.0 - u), t.min(v, 1.0 - v))
    corner = (1.0 - t.step(t.min(u, 1.0 - u), 0.0, 0.22)) * (1.0 - t.step(t.min(v, 1.0 - v), 0.0, 0.22))
    level = t.step(r2(t, 11.3), 0.42, 1.0)
    fog = t.step(g.r * 0.75 + level * 0.50 + (1.0 - v) * 0.24 - 0.34, 0.34, 0.92) * level * fog_amt
    fog = fog * (1.0 - t.step(g.b, 0.35, 0.8) * 0.75)                     # drips clear a track through the mist
    dust = (1.0 - t.step(e + (n.g - 0.5) * 0.05, 0.0, 0.055)) * 0.75 + corner * t.step(n.g, 0.25, 0.8) * 0.55
    stain = t.step(g.b, 0.25, 0.9) * 0.10 + t.step(n.r, 0.55, 0.95) * 0.05
    a_dirt = t.sat((dust * 0.52 + stain) * dirt_amt)
    a = t.sat(fog + a_dirt)
    col = t.mix(t.sat(a_dirt / (a + 0.001)), (0.80, 0.84, 0.86), C("#8F8566"))
    return a, col, g, n


def _tilt(t, amt):
    """Old glazing never sits perfectly flat: a small random tilt per pane plus a slow ripple."""
    n = t.img("noise_a", t.pos * 0.55, box=0.3)
    ripple = t.bump(n.r, 0.06, 0.02)
    k = t.xyz(t.rnd - 0.5, r2(t, 7.9) - 0.5, r2(t, 3.3) - 0.5)
    return t.norm(ripple + t.scale(k, amt))


def _pane(t, tint, fog=0.42, dirt=1.0, ior=1.72, rough=0.010, tilt=0.05, body=0.0, body_col=None):
    a, dcol, g, n = _pane_grime(t, fog, dirt)
    nn = _tilt(t, tilt)
    f = t.fresnel(ior, nn)
    clear = t.transparent(tint)
    if body:
        clear = t.mixs(body, clear, t.adds(t.mixs(0.75, t.diffuse(body_col), t.translucent(body_col)), t.emission(body_col, 0.05)))
    base = t.mixs(t.sat(f), clear, t.glossy((1, 1, 1), rough, nn))
    haze_ = t.mixs(0.62, t.diffuse(dcol), t.translucent(dcol))
    return t.mixs(a, base, haze_)


PANE = dict(surface_render_method="BLENDED", use_backface_culling=True, use_transparency_overlap=False, **THIN)


@mat("MAT_Glass_Pane", use_transparent_shadow=True, **PANE)
def _(t):
    return _pane(t, (0.925, 0.972, 0.925)), dict(thickness=t.value(0.004))


@mat("MAT_Glass_Pane_Studio", use_transparent_shadow=True, **PANE)
def _(t):
    return _pane(t, (0.94, 0.97, 0.94), fog=0.16, dirt=1.15, tilt=0.03), dict(thickness=t.value(0.004))


@mat("MAT_Glass_Door", use_transparent_shadow=True, **PANE)
def _(t):
    return _pane(t, (0.93, 0.97, 0.93), fog=0.10, dirt=0.8, ior=2.1, tilt=0.02), dict(thickness=t.value(0.004))


def _stained(t, tint, body):
    g = t.img("noise_a", t.pos * 2.6 + t.xyz(t.rnd * 5, t.rnd * 3, t.rnd * 9), box=0.3)
    c = t.mix(g.r, tint, tuple(x ** 1.6 for x in tint))
    c = t.mix(t.rnd * 0.35, c, tuple(x ** 1.9 for x in tint))
    return _pane(t, c, fog=0.05, dirt=0.75, ior=1.75, rough=0.02, tilt=0.05, body=0.05, body_col=body)


@mat("MAT_Glass_Colored_Candidate", use_transparent_shadow=False, **PANE)      # amber
def _(t):
    return _stained(t, (1.0, 0.585, 0.155), (1.0, 0.46, 0.08)), dict(thickness=t.value(0.004))


@mat("MAT_Glass_Colored_Aqua", use_transparent_shadow=False, **PANE)
def _(t):
    return _stained(t, (0.52, 0.88, 0.84), (0.30, 0.70, 0.66)), dict(thickness=t.value(0.004))


def _vessel(t, tint, dense=1.0, mist=0.0, rim=0.55, rough=0.02, f_ior=1.52, uvs=2.6):
    """Thin-walled vessel: clear in the middle, absorbing and refracting towards the silhouette."""
    nn = None
    drops = None
    if mist:
        g = t.img("glassdirt", t.xyz(t.uv.x * uvs + t.rnd * 5, t.uv.y * uvs, 0), interp="Cubic")
        zone = t.step(t.uv.y * 2.4 + (g.r - 0.5) * 0.6, 0.30, 0.95)
        drops = g.g * t.step(g.r + zone * 0.35, 0.45, 0.85)
        nn = t.bump(drops, 0.9, 0.0016)
    k = t.facing(0.5, nn)                      # 0 facing .. 1 silhouette
    edge = k ** 2.6
    col = t.mix(t.sat(edge * dense), tuple(1 - (1 - x) * 0.16 for x in tint), tuple(x ** 1.5 for x in tint))
    f = t.fresnel(f_ior, nn)
    body = t.mixs(t.sat(k ** 5.0 * rim), t.transparent(col), t.refraction(t.mix(0.5, tint, (1, 1, 1)), 0.04, 1.35, nn))
    s = t.mixs(t.sat(f * 1.15), body, t.glossy((1, 1, 1), rough, nn))
    if mist:
        fog = t.step(g.r * 0.8 + zone * 0.4 - 0.25, 0.35, 0.95) * mist
        w = (0.86, 0.90, 0.88)
        s = t.mixs(t.sat(fog + drops * 0.10), s, t.mixs(0.6, t.diffuse(w), t.translucent(w)))
    return s


VESSEL = dict(surface_render_method="BLENDED", use_backface_culling=False, use_transparency_overlap=True, use_transparent_shadow=True, **THIN)


@mat("MAT_Glass_Vessel", **VESSEL)            # preserve jars, vases
def _(t):
    return _vessel(t, (0.74, 0.90, 0.84)), dict(thickness=t.value(0.003))


@mat("MAT_Glass_Cloche", **VESSEL)            # bell glass with a breath of condensation inside
def _(t):
    return _vessel(t, (0.76, 0.92, 0.84), dense=1.0, mist=0.045, rim=0.45, uvs=2.9), dict(thickness=t.value(0.004))


def _bottle(name, tint):
    @mat(name, **VESSEL)
    def _(t):
        return _vessel(t, tint, dense=1.6, rim=0.45), dict(thickness=t.value(0.004))


_bottle("MAT_Glass_Bottle_Aqua", (0.42, 0.80, 0.78))
_bottle("MAT_Glass_Bottle_Green", (0.26, 0.62, 0.24))
_bottle("MAT_Glass_Bottle_Amber", (0.86, 0.42, 0.08))
_bottle("MAT_Glass_Bottle_Cobalt", (0.12, 0.24, 0.80))


@mat("MAT_Lamp_Shade_Glass", surface_render_method="BLENDED", use_backface_culling=True, use_transparency_overlap=False, use_transparent_shadow=True, **THIN)
def _(t):
    """Milky lantern glass, lit from within; the glow is strongest at flame height."""
    z = t.gen.z
    n = t.img("noise_a", t.pos * 1.9, box=0.3)
    glow = t.exp(((z - 0.44) * (z - 0.44)) * -7.5) * (0.80 + n.g * 0.35)
    fl = flicker(t, 0.3, 0.16)
    em = t.emission(t.mix(glow, (1.0, 0.30, 0.055), (1.0, 0.52, 0.17)), glow * fl * 2.3 + 0.12)
    milk = t.adds(t.mixs(0.5, t.diffuse((0.46, 0.40, 0.31)), t.translucent((0.50, 0.42, 0.30))), em)
    dirt = 1.0 - t.step(t.min(z, 1.0 - z), 0.0, 0.12)
    body = t.mixs(0.46 + dirt * 0.22 + n.r * 0.10, t.transparent((1.0, 0.93, 0.80)), milk)
    f = t.fresnel(1.5)
    return t.mixs(f, body, t.glossy((1, 1, 1), 0.10)), dict(thickness=t.value(0.003))


@mat("MAT_Lamp_Opal", **THIN)                 # the sconce globe
def _(t):
    k = t.facing(0.45)
    em = t.emission(t.mix(k, (1.0, 0.66, 0.34), (1.0, 0.42, 0.13)), (1.0 - k * 0.65) * 4.2)
    return t.adds(t.principled((0.86, 0.80, 0.70), 0.14, spec=0.5), em), dict(thickness=t.value(0.01))


# ================================================================ water
RING_SITES = [(1.42, 0.0), (0.0, 1.42), (-1.42, 0.0), (0.0, -1.42)]


def _pond_height(t, amp=1.0):
    """Metres.  Slow swell + crossing ripples + circular waves running out from the four lion jets."""
    tm = time(t)
    x, y = t.pos.x, t.pos.y
    a = t.noise(t.xyz(x * 2.3 + tm * 0.05, y * 2.3 + tm * 0.03, 0), 1.0, 0.0, 0.5, w=tm * 0.21)
    b = t.noise(t.xyz(y * 5.2 - tm * 0.06, x * 5.2 + tm * 0.05, 0), 1.0, 0.0, 0.5, w=tm * 0.42)
    c = t.noise(t.xyz(x * 12.0, y * 12.0, 0), 1.0, 0.0, 0.5, w=tm * 0.75)
    near = 1.0 / (1.0 + (t.viewdist * 0.30) ** 2.0)                     # fine ripples fade before they alias
    h = (a - 0.5) * 0.0062 + (b - 0.5) * 0.0030 + (c - 0.5) * 0.0017 * near
    for i, (sx, sy) in enumerate(RING_SITES):
        d = t.length(t.xyz(x - sx, y - sy, 0))
        env = t.exp(d * -3.4) * t.step(d, 0.015, 0.09)
        ph = d * 62.0 - tm * (17.0 + i * 0.7) + i * 1.9
        h = h + t.sin(ph) * env * 0.00105 * (0.35 + near * 0.9)
    return h * amp


@mat("MAT_Water", use_raytrace_refraction=True, thickness_mode="SLAB", use_transparent_shadow=True)
def _(t):
    n = t.bump(_pond_height(t), 1.0, 1.0)
    f = t.fresnel(1.36, n)
    refr = t.refraction((0.86, 0.96, 0.92), 0.0, 1.055, n)                # small bend: the screen trace always finds the pond floor
    refl = t.glossy((1, 1, 1), 0.0, n)
    return t.mixs(t.sat(f * 1.15 + 0.015), refr, refl), dict(thickness=t.value(0.0))


@mat("MAT_Water_Basin", use_raytrace_refraction=True, thickness_mode="SLAB")
def _(t):
    tm = time(t)
    x, y = t.pos.x, t.pos.y
    r = t.length(t.xyz(x, y, 0))
    c = t.noise(t.xyz(x * 26.0, y * 26.0, 0), 1.0, 1.5, 0.55, w=tm * 1.7)
    h = (c - 0.5) * 0.0045 + t.sin(r * 120.0 - tm * 24.0) * 0.0006
    n = t.bump(h, 1.0, 1.0)
    f = t.fresnel(1.38, n)
    return t.mixs(t.sat(f * 1.1), t.refraction((0.86, 0.95, 0.90), 0.0, 1.30, n), t.glossy((1, 1, 1), 0.02, n)), dict(thickness=t.value(0.0))


STREAM = dict(surface_render_method="BLENDED", use_backface_culling=False, use_transparency_overlap=True, use_transparent_shadow=True, **THIN)


@mat("MAT_Water_Stream", **STREAM)
def _(t):
    """Falling water: ropes of highlight that race down the jet, breaking into beads near the bottom."""
    tm = time(t)
    p = t.pos
    fall = p.z * 1.0
    around = t.xyz(p.x * 210.0, p.y * 210.0, fall * 15.0 + tm * 26.0)
    a = t.noise(around, 1.0, 2.0, 0.55)
    b = t.noise(t.xyz(p.x * 90.0, p.y * 90.0, fall * 46.0 + tm * 62.0), 1.0, 1.0, 0.5)
    n = t.bump(a * 0.6 + b * 0.5, 0.9, 0.006)
    k = t.facing(0.5, n)
    f = t.sat(t.fresnel(1.45, n) * 1.25)
    body = t.mixs(t.sat(k ** 2.5 * 0.75), t.transparent((0.90, 0.955, 0.93)), t.refraction((0.92, 0.97, 0.95), 0.05, 1.33, n))
    s = t.mixs(f, body, t.glossy((1, 1, 1), 0.05, n))
    foam = t.step(b * 0.55 + a * 0.55, 0.60, 0.86)
    w = (0.92, 0.95, 0.96)
    return t.mixs(foam * 0.42, s, t.mixs(0.65, t.diffuse(w), t.translucent(w))), dict(thickness=t.value(0.006))


@mat("MAT_Water_Splash", **STREAM)
def _(t):
    tm = time(t)
    p = t.pos
    a = t.noise(t.xyz(p.x * 95.0, p.y * 95.0, p.z * 95.0), 1.0, 2.0, 0.6, w=tm * 6.0)
    n = t.bump(a, 0.9, 0.006)
    f = t.sat(t.fresnel(1.45, n) * 1.2)
    s = t.mixs(f, t.transparent((0.92, 0.97, 0.95)), t.glossy((1, 1, 1), 0.06, n))
    w = (0.93, 0.95, 0.96)
    return t.mixs(t.step(a, 0.46, 0.72) * 0.75, s, t.mixs(0.55, t.diffuse(w), t.translucent(w))), dict(thickness=t.value(0.004))


@mat("MAT_Water_Vase", use_raytrace_refraction=True, thickness_mode="SPHERE")
def _(t):
    f = t.fresnel(1.33)
    return t.mixs(f, t.refraction((0.84, 0.95, 0.91), 0.0, 1.20), t.glossy((1, 1, 1), 0.01)), dict(thickness=t.value(0.10))


@mat("MAT_Dew", surface_render_method="BLENDED", use_transparent_shadow=True, **THIN)
def _(t):
    k = t.facing(0.5)
    f = t.sat(t.fresnel(1.4) * 1.3 + (k ** 3.0) * 0.25)
    return t.mixs(f, t.transparent((0.90, 0.98, 0.92)), t.glossy((1, 1, 1), 0.03)), dict(thickness=t.value(0.003))


# ================================================================ cloth, paper, leather
def _cloth(t, col, weave, scale, bump, rough=0.88, sheen=0.25, trans=0.0, uv=None, contrast=0.35, dist=0.0008):
    v = (uv or t.uv) * scale
    w = t.img(weave, v)
    c = t.mix(w.r * contrast, col, col * 0.52)
    c = t.mix((1.0 - w.g) * contrast * 1.1, c, c * 0.35)
    n = t.bump(w.g, bump, dist)
    s = t.principled(c, rough, 0.0, n, spec=0.18, sheen=sheen, sheen_rough=0.45)
    if trans:
        s = t.mixs(trans, s, t.translucent(c * 1.25, n))
    return s, w, n


def _as(t, c):
    return t.rgb(c) if isinstance(c, tuple) else c


@mat("MAT_Linen", **THIN)
def _(t):
    q = t.img("noise_a", t.uv * 0.8 + t.xyz(t.rnd * 5, t.rnd * 7, 0))
    col = t.mix(q.g, C("#E3D8C0"), C("#C6B695"))
    s, *_ = _cloth(t, col, "linen", 14.0, 0.55, trans=0.18)
    return s, dict(thickness=t.value(0.001))


@mat("MAT_Linen_Stripe", **THIN)
def _(t):
    q = t.img("noise_a", t.uv * 1.3)
    s, *_ = _cloth(t, t.mix(q.g, C("#2C3E6B"), C("#46598A")), "linen", 14.0, 0.55, trans=0.10)
    return s, dict(thickness=t.value(0.001))


@mat("MAT_Linen_Curtain", **THIN)             # ticking stripe, glowing where the window is behind it
def _(t):
    u = t.uv.x
    a = t.frac(u * 11.0)
    band = t.step(a, 0.10, 0.13) * (1.0 - t.step(a, 0.36, 0.39))
    pin = t.step(a, 0.62, 0.64) * (1.0 - t.step(a, 0.68, 0.70))
    q = t.img("noise_a", t.uv * 0.9)
    col = t.mix(q.g * 0.6, C("#E9DEC6"), C("#CFBE9C"))
    col = t.mix(t.sat(band + pin) * 0.85, col, C("#4A5E86"))
    s, *_ = _cloth(t, col, "linen", 14.0, 0.5, trans=0.42)
    return s, dict(thickness=t.value(0.001))


@mat("MAT_Linen_Apron", **THIN)
def _(t):
    q = t.img("noise_a", t.uv * 1.7)
    col = t.mix(q.g, C("#33465C"), C("#54697E"))
    col = t.mix(t.step(q.r, 0.60, 0.9) * 0.5, col, C("#6E6A58"))
    s, *_ = _cloth(t, col, "linen", 12.0, 0.6)
    return s, dict(thickness=t.value(0.001))


@mat("MAT_Rug", **THIN)
def _(t):
    x, y = t.obj.x, t.obj.y
    s1 = t.frac(y * 2.6 + 0.5)
    bands = t.ramp(s1, [(0.0, C("#C9B48C")), (0.30, C("#8E3B2A")), (0.38, C("#C9B48C")), (0.46, C("#2F4660")), (0.60, C("#C9B48C")), (0.70, C("#A9742F")), (0.76, C("#8E3B2A"))], "CONSTANT")
    q = t.img("noise_a", world_uv(t, 0.7), box=0.2)
    wear = t.step(q.r * 0.6 + q.g * 0.5, 0.52, 0.95)
    col = t.mix(wear * 0.55, bands, C("#A6957A"))
    s, *_ = _cloth(t, col, "burlap", 7.0, 0.9, contrast=0.45, uv=t.xyz(x, y, 0), dist=0.002)
    return s, dict(thickness=t.value(0.004))


@mat("MAT_Linen_Umbrella", **THIN)
def _(t):
    q = t.img("noise_a", t.uv * 2.0)
    s, *_ = _cloth(t, t.mix(q.g, C("#24402F"), C("#3C5E45")), "linen", 14.0, 0.3, rough=0.6)
    return s, dict(thickness=t.value(0.001))


@mat("MAT_Lampshade", **THIN)
def _(t):
    z = t.gen.z
    s, w, n = _cloth(t, t.rgb(C("#EAD9B4")), "linen", 14.0, 0.4, trans=0.5)
    g = t.exp(((z - 0.42) * (z - 0.42)) * -5.5)
    em = t.emission(t.mix(g, (1.0, 0.36, 0.10), (1.0, 0.60, 0.26)), g * (0.65 + w.g * 0.5) * 2.3)
    return t.adds(s, em), dict(thickness=t.value(0.001))


@mat("MAT_Ribbon", **THIN)
def _(t):
    col = t.ramp(t.rnd, [(0.0, C("#B5474E")), (0.18, C("#D9A6A0")), (0.36, C("#6E7F5C")), (0.52, C("#C9A24B")), (0.68, C("#55678F")), (0.84, C("#E2D3B4"))], "CONSTANT")
    l = t.sin(t.obj.z * 1900.0) * 0.5 + 0.5
    return t.principled(col, 0.34, 0.0, t.bump(l, 0.2, 0.0006), spec=0.5, sheen=0.4), dict(thickness=t.value(0.001))


@mat("MAT_Burlap", **THIN)
def _(t):
    q = t.img("noise_a", t.uv * 1.5)
    col = t.mix(q.g, C("#8D6B42"), C("#BE9A66"))
    s, *_ = _cloth(t, col, "burlap", 10.0, 1.0, contrast=0.6, sheen=0.35, dist=0.002)
    return s, dict(thickness=t.value(0.003))


@mat("MAT_Wool", **THIN)
def _(t):
    """Folded travelling rug: madder red plaid with ochre and cream lines."""
    x, y = t.uv.x, t.uv.y
    def line(v, f, a, b):
        s = t.frac(v * f)
        return t.step(s, a, a + 0.02) * (1.0 - t.step(s, b, b + 0.02))
    col = t.rgb(C("#8A3226"))
    dk = t.sat(line(x, 7.0, 0.10, 0.42) * 0.55 + line(y, 7.0, 0.10, 0.42) * 0.55)
    col = t.mix(dk, col, C("#43181A"))
    oc = t.max(line(x, 7.0, 0.62, 0.68), line(y, 7.0, 0.62, 0.68))
    cr = t.max(line(x, 7.0, 0.80, 0.83), line(y, 7.0, 0.80, 0.83))
    col = t.mix(oc * 0.8, col, C("#C08A3A"))
    col = t.mix(cr * 0.8, col, C("#E2D2B0"))
    f = t.img("fibre", t.uv * 9.0)
    col = t.mix((1.0 - f.g) * 0.5, col, col * 0.45)
    return t.principled(col, 0.95, 0.0, t.bump(f.g, 0.8, 0.0025), spec=0.1, sheen=0.7, sheen_rough=0.5), dict(thickness=t.value(0.004))


@mat("MAT_Coir")
def _(t):
    f = t.img("fibre", t.xyz(t.pos.x, t.pos.y, 0) * 7.0)
    q = t.img("noise_a", world_uv(t, 0.6), box=0.2)
    col = t.mix(f.r, C("#4E331A"), C("#A9814C"))
    col = t.mix(q.g * 0.35, col, C("#6E5638"))
    return t.principled(col, 0.95, 0.0, t.bump(f.g, 1.0, 0.004), spec=0.1, sheen=0.3)


@mat("MAT_Twine")
def _(t):
    p = t.obj
    tw = t.sin((p.x + p.y + p.z * 1.6) * 1500.0) * 0.5 + 0.5
    f = t.img("fibre", obj_uv(t, 0.10), box=0.2)
    col = t.mix(f.r, C("#8A6A3C"), C("#C8A871"))
    col = t.mix((1.0 - tw) * 0.55, col, C("#5C4425"))
    return t.principled(col, 0.90, 0.0, t.bump(tw * 0.7 + f.g * 0.3, 0.8, 0.0009), spec=0.15, sheen=0.3)


@mat("MAT_Twine_Wick")
def _(t):
    return t.adds(t.principled(C("#1C130D"), 0.9), t.emission((1.0, 0.25, 0.04), t.step(t.gen.z, 0.70, 1.0) * 2.0))


@mat("MAT_Leather")
def _(t):
    q = t.img("noise_b", obj_uv(t, 0.16), box=0.25)
    n = t.img("noise_a", obj_uv(t, 0.30), box=0.25)
    col = t.mix(n.g, C("#4A2A16"), C("#8C5A32"))
    col = t.mix(q.r * 0.45, col, C("#2C180D"))
    return t.principled(col, 0.46 + n.g * 0.14, 0.0, t.bump(n.g * 0.5 - q.r * 0.6, 0.6, 0.002), spec=0.45)


@mat("MAT_Leather_Glove")
def _(t):
    q = t.img("noise_b", obj_uv(t, 0.12), box=0.25)
    n = t.img("noise_a", obj_uv(t, 0.22), box=0.25)
    col = t.mix(n.g, C("#A8773F"), C("#CFA66B"))
    col = t.mix(t.step(n.r, 0.5, 0.9) * 0.6, col, C("#6B4B2B"))
    col = t.mix(q.r * 0.4, col, C("#5E3E20"))
    return t.principled(col, 0.72, 0.0, t.bump(n.g * 0.6 - q.r * 0.8, 0.9, 0.003), spec=0.3, sheen=0.2)


@mat("MAT_Book_Cover")
def _(t):
    n = t.img("linen", t.uv * 22.0)
    q = t.img("noise_a", obj_uv(t, 0.3), box=0.25)
    col = t.mix(q.g, C("#24413A"), C("#3C5F52"))
    return t.principled(col, 0.62, 0.0, t.bump(n.g, 0.35, 0.0005), spec=0.3)


@mat("MAT_Rubber")
def _(t):
    n = t.img("noise_a", obj_uv(t, 0.5), box=0.25)
    z = t.pos.z
    mud = 1.0 - t.step(z + (n.g - 0.5) * 0.10, 0.05, 0.16)
    col = t.mix(n.r, C("#1F3226"), C("#34503B"))
    col = t.mix(mud * 0.8, col, C("#6A563A"))
    return t.principled(col, 0.38 + n.g * 0.14 + mud * 0.4, 0.0, t.bump(n.g * mud, 0.3, 0.003), spec=0.5)


def _paper(t, a, b, uv=None, trans=0.18, bump=0.25, foxing=0.2, scale=4.0):
    v = (uv or t.uv) * scale + t.xyz(t.rnd * 5, t.rnd * 9, 0)
    p = t.img("paper", v)
    col = t.mix(p.r, C(a), C(b))
    q = t.img("noise_a", (uv or t.uv) * 2.3 + t.xyz(t.rnd * 7, 0, 0))
    col = t.mix(t.step(q.g * 0.7 + q.r * 0.4, 0.62, 1.0) * foxing, col, C("#9C7440"))
    return col, t.bump(p.g, bump, 0.0006), p


def _paper_out(t, col, n, trans, rough=0.86):
    s = t.principled(col, rough, 0.0, n, spec=0.18)
    return t.mixs(trans, s, t.translucent(col, n)), dict(thickness=t.value(0.0004))


@mat("MAT_Paper", **THIN)
def _(t):
    col, n, p = _paper(t, "#EFE3C8", "#D8C6A0")
    return _paper_out(t, col, n, 0.15)


@mat("MAT_Paper_Kraft", **THIN)
def _(t):
    col, n, p = _paper(t, "#B98B58", "#96693C", foxing=0.10, bump=0.4)
    cr = t.img("noise_b", t.uv * 1.9 + t.xyz(t.rnd * 5, 0, 0)).r
    n2 = t.bump(cr, 0.25, 0.003, n)
    lam = t.sin(t.uv.x * 900.0) * 0.5 + 0.5
    col = t.mix(lam * 0.06, col, C("#6E4A28"))
    return _paper_out(t, col, n2, 0.20, 0.72)


@mat("MAT_Paper_Printed", **THIN)             # book pages, newspaper
def _(t):
    col, n, p = _paper(t, "#EDE0C2", "#D6C39A", foxing=0.30)
    pr = t.img("print", t.xyz(t.obj.x * 5.2 + 0.5 + t.floor(t.rnd * 9), t.obj.y * 3.9 + 0.5, 0)).r
    col = t.mix(pr * 0.72 * t.step(t.nrm.z, 0.2, 0.7), col, C("#2E241A"))
    return _paper_out(t, col, n, 0.10)


@mat("MAT_Newspaper", **THIN)
def _(t):
    col, n, p = _paper(t, "#D4CAB2", "#B9AD92", foxing=0.25)
    pr = t.img("print", t.xyz(t.obj.x * 6.0, t.obj.y * 4.4, 0)).r
    col = t.mix(pr * 0.70, col, C("#28241F"))
    return _paper_out(t, col, n, 0.10)


def _ink(name, a, b):
    @mat(name)
    def _(t):
        q = t.img("paper", t.pos * 5.0, box=0.2)
        return t.principled(t.mix(q.r, C(a), C(b)), 0.82, 0.0, spec=0.15)


_ink("MAT_Ink_Sepia", "#3A2616", "#6B4B30")
_ink("MAT_Ink_Green", "#44602E", "#7B8F4E")
_ink("MAT_Ink_Rose", "#A2455A", "#D28A92")
_ink("MAT_Ink_Ochre", "#A87423", "#D9AE4E")


@mat("MAT_Wax")
def _(t):
    z = t.gen.z
    q = t.img("noise_a", t.obj * 9.0 + t.xyz(t.rnd * 3, 0, 0), box=0.3)
    col = t.mix(q.g * 0.6, C("#F6E8C6"), C("#E5CB97"))
    glow = t.sat(z) ** 3.2
    em = t.emission(t.mix(glow, (1.0, 0.30, 0.06), (1.0, 0.56, 0.20)), glow * 1.15 * flicker(t, 0.7, 0.12))
    s = t.principled(col, 0.34, 0.0, t.bump(q.g, 0.2, 0.002), spec=0.5, sss=0.6, sss_radius=(1.0, 0.5, 0.22), sss_scale=0.012)
    return t.adds(s, em)


# ================================================================ foliage
def _rn(t, isl):
    """Per-leaf random: object random, plus the island attribute where many leaves share a mesh."""
    return t.frac(t.rnd + t.attr("isl") * 5.31) if isl else t.rnd


def _leaf(t, dark, mid, light, tex="leaf_pinnate", isl=False, trans=0.40, rough=0.42, vein=0.40, vein_col="#A8BF78", tips=0.5, spots=0.4,
          bump=0.40, glow="#9DB83A", glow_k=1.0, uv=None, post=None, coat=0.0, thick=0.0015, detail=0.0025, spec=0.45, under=0.40):
    """Leaf blade: veins, mottling, ageing tips, spots, paler underside, and light passing through it."""
    rn = _rn(t, isl)
    q1, q2, q3 = t.frac(rn * 7.71 + 0.13), t.frac(rn * 17.33 + 0.57), t.frac(rn * 29.17 + 0.31)
    uv = uv or t.uv
    v = uv.y
    p = t.img(tex, uv)
    f = t.sat(q1 * 0.72 + (p.b - 0.5) * 0.55 + 0.14)
    col = t.ramp(f, [(0.0, C(dark)), (0.5, C(mid)), (1.0, C(light))])
    col = t.mix(p.r * vein, col, C(vein_col))
    if post:
        col = post(t, col, uv, p, (q1, q2, q3))
    if tips:
        old = t.step(q2, 0.58, 0.96) * tips
        edge = t.step(v + (p.b - 0.5) * 0.40, 0.66, 1.02)
        col = t.mix(edge * old, col, C("#B8A03A"))
        col = t.mix(t.step(edge * old, 0.34, 0.50) * 0.8, col, C("#7B5628"))
    if spots:
        s = t.img("noise_b", uv * 1.6 + t.xyz(q3 * 9.0, q2 * 5.0, 0)).g
        col = t.mix(t.step(s, 0.60, 0.78) * t.step(q3, 0.40, 0.95) * spots, col, C("#5F4C22"))
    front = 1.0 - t.backface
    pale = t.mix(0.42, col, C("#8FA577"))
    col = t.mix((1.0 - front) * under, col, pale)
    n = t.bump(p.g, bump, detail)
    kw = dict(coat=coat, coat_rough=0.12) if coat else {}
    surf = t.principled(col, rough + (p.b - 0.5) * 0.12 + (1.0 - front) * 0.18, 0.0, n, spec=spec, **kw)
    through = t.mix(0.55, col * 2.6, C(glow, glow_k))
    through = t.mix(p.r * 0.55, through, through * 0.35)              # veins read darker against the light
    return t.mixs(trans, surf, t.translucent(through, n)), dict(thickness=t.value(thick))


@mat("MAT_Leaf_Fern", **THIN)
def _(t):
    return _leaf(t, "#2E5518", "#4C7A28", "#7BA03C", trans=0.46, rough=0.48, glow="#A9C43C", tips=0.8, spots=0.2, bump=0.25)


@mat("MAT_Leaf_Ivy", **THIN)
def _(t):
    return _leaf(t, "#16331A", "#27502A", "#4A7434", tex="leaf_palmate", trans=0.30, rough=0.30, vein=0.62, vein_col="#9FB67E", glow="#8FB035", tips=0.35, spots=0.3, coat=0.15)


@mat("MAT_Leaf_IvyWall", **THIN)
def _(t):
    s, e = _leaf(t, "#1D3818", "#31562A", "#5E7434", tex="leaf_palmate", isl=True, trans=0.28, rough=0.40, vein=0.5, glow="#8FA535", tips=0.6)
    return haze(t, s, 1 / 420.0, 14.0), e


@mat("MAT_Leaf_Palm", **THIN)
def _(t):
    return _leaf(t, "#2B521D", "#477632", "#6F9743", tex="leaf_parallel", isl=True, trans=0.42, rough=0.36, vein=0.22, glow="#A2BE3C", tips=0.9, spots=0.35, bump=0.5, coat=0.1)


@mat("MAT_Leaf_Orchid", **THIN)
def _(t):
    return _leaf(t, "#21451F", "#35632F", "#557F3A", tex="leaf_parallel", isl=True, trans=0.18, rough=0.24, vein=0.16, glow="#7FA32F", tips=0.3, spots=0.35, bump=0.3, coat=0.35, thick=0.003)


@mat("MAT_Leaf_Broad", **THIN)       # cut-flower foliage, trimmings
def _(t):
    return _leaf(t, "#2C4F22", "#456F2F", "#6C8F45", trans=0.36, rough=0.40, glow="#98B63C", tips=0.4)


@mat("MAT_Leaf_Hosta", **THIN)       # cream-edged, blue-green heart
def _(t):
    def margin(t, col, uv, p, q):
        s = t.abs(uv.x - 0.5) * 2.0
        e = t.step(t.max(s, uv.y * 1.02) + (p.b - 0.5) * 0.30, 0.70, 0.82)
        streak = t.step(p.b, 0.62, 0.85) * t.step(s, 0.35, 0.7) * 0.4
        return t.mix(t.sat(e + streak) * 0.86, col, t.mix(q[0], C("#D9DCA0"), C("#C3CE86")))
    return _leaf(t, "#28503A", "#3C6A3E", "#5E8A48", tex="leaf_parallel", trans=0.36, rough=0.44, vein=0.18, post=margin, glow="#A6C04A", tips=0.35, spots=0.3, bump=0.9, detail=0.004)


@mat("MAT_Leaf_Hydrangea", **THIN)
def _(t):
    return _leaf(t, "#234A20", "#3A6A2C", "#5E8B3A", isl=True, trans=0.36, rough=0.40, vein=0.50, vein_col="#9DB86E", glow="#9ABA36", tips=0.6, spots=0.45, bump=0.8)


@mat("MAT_Leaf_Geranium", **THIN)    # round leaf with the dark zonal ring
def _(t):
    def zone(t, col, uv, p, q):
        r = uv.y + (p.b - 0.5) * 0.10
        z = t.step(r, 0.40, 0.52) * (1.0 - t.step(r, 0.62, 0.74))
        return t.mix(z * 0.62, col, C("#3A3A1C"))
    return _leaf(t, "#35612A", "#4E7D38", "#7CA04C", tex="leaf_polar", isl=True, trans=0.36, rough=0.58, vein=0.42, vein_col="#A9C07C", post=zone, glow="#A2BE40", tips=0.55, spots=0.2, bump=0.5)


@mat("MAT_Leaf_Seedling", **THIN)
def _(t):
    return _leaf(t, "#6B9E36", "#8DBB4A", "#B2D565", trans=0.50, rough=0.38, vein=0.35, vein_col="#CFE394", glow="#C4DE4E", glow_k=1.15, tips=0.0, spots=0.0, bump=0.35, coat=0.12)


@mat("MAT_Leaf_Lavender", **THIN)
def _(t):
    s, e = _leaf(t, "#5E7260", "#7A8C74", "#98A585", isl=True, trans=0.28, rough=0.62, vein=0.15, glow="#A3AE62", tips=0.3, spots=0.0, bump=0.2)
    return s, e


@mat("MAT_Leaf_LilyPad", **THIN)
def _(t):
    """Floating pad: planar UV with the petiole in the middle; radial veins, bronzed rim, wet waxy top."""
    x, y = t.obj.x, t.obj.y
    r = t.length(t.xyz(x, y, 0))
    a = t.math("ARCTAN2", y, x)
    k = r / 0.125
    ang = a * (13.0 / 6.28318)
    d = t.abs(t.frac(ang) - 0.5)
    ve = t.exp(t.math("POWER", d * k * 20.0, 2.0) * -1.0) * (1.0 - t.step(k, 0.80, 1.0))
    q = t.img("noise_a", t.obj * 6.0 + t.xyz(t.rnd * 5, t.rnd * 9, 0), box=0.2)
    s = t.img("noise_b", t.obj * 9.0 + t.xyz(t.rnd * 3, 0, 0), box=0.2)
    col = t.ramp(t.sat(t.rnd * 0.7 + (q.g - 0.5) * 0.7 + 0.15), [(0.0, C("#28522A")), (0.5, C("#477A32")), (1.0, C("#7C9A3E"))])
    col = t.mix(ve * 0.45, col, C("#A9BE6A"))
    rim = t.step(k + (q.r - 0.5) * 0.25, 0.74, 1.02)
    col = t.mix(rim * 0.62, col, C("#7A3A26"))
    col = t.mix(t.step(s.g, 0.60, 0.78) * t.step(r2(t, 5.1), 0.35, 0.9) * 0.6, col, C("#6B5324"))
    n = t.bump(q.g * 0.4 + ve * -0.35 + s.b * 0.15, 0.6, 0.003)
    surf = t.principled(col, 0.24 + q.g * 0.10, 0.0, n, spec=0.55, coat=0.5, coat_rough=0.05)
    return t.mixs(0.14, surf, t.translucent(t.mix(0.5, col * 2.4, C("#9DB83A")), n)), dict(thickness=t.value(0.002))


@mat("MAT_Leaf_Tree", use_transparent_shadow=True, **THIN)      # each card becomes a leafy twig
def _(t):
    p = t.img("spray", t.uv, ext="CLIP")
    isl = t.attr("isl")
    f = t.sat(p.r * 0.62 + isl * 0.42)
    col = t.ramp(f, [(0.0, C("#22380F")), (0.45, C("#44621E")), (0.8, C("#6D8229")), (1.0, C("#8E8A34"))])
    n = t.bump(p.g, 0.5, 0.004)
    s = t.principled(col, 0.50, 0.0, n, spec=0.35)
    s = t.mixs(0.44, s, t.translucent(t.mix(0.5, col * 2.4, C("#A8AE34")), n))
    s = haze(t, s, 1 / 300.0, 14.0)
    return t.mixs(t.math("GREATER_THAN", p.b, 0.45), t.transparent(), s), dict(thickness=t.value(0.002))


@mat("MAT_Leaf_Conifer", use_transparent_shadow=True, **THIN)
def _(t):
    p = t.img("needles", t.uv, ext="CLIP")
    isl = t.attr("isl")
    f = t.sat(p.r * 0.45 + isl * 0.6)
    col = t.ramp(f, [(0.0, C("#14261A")), (0.6, C("#28442A")), (1.0, C("#4B5E30"))])
    s = t.principled(col, 0.55, 0.0, spec=0.35)
    s = t.mixs(0.30, s, t.translucent(col * 2.0))
    s = haze(t, s, 1 / 260.0, 14.0)
    return t.mixs(t.math("GREATER_THAN", p.b, 0.40), t.transparent(), s), dict(thickness=t.value(0.002))


@mat("MAT_Hedge")                    # clipped boxwood: the solid body under the leaves
def _(t):
    p = t.img("moss", world_uv(t, 0.30), box=0.3)
    v = t.voronoi(t.pos, 46.0, "F1", "Color")
    big = t.img("noise_a", world_uv(t, 1.7), box=0.3)
    f = t.sat(p.r * 0.45 + v.r * 0.40 + (big.g - 0.5) * 0.7 + 0.08)
    col = t.ramp(f, [(0.0, C("#14230B")), (0.45, C("#2F4C1C")), (0.85, C("#567028")), (1.0, C("#7B8436"))])
    s = t.principled(col * cloud(t, 0.30), 0.62, 0.0, t.bump(p.g * 0.7 + v.g * 0.5, 1.0, 0.02), spec=0.35)
    return haze(t, s, 1 / 420.0, 14.0)


@mat("MAT_Hedge_Leaf", **THIN)
def _(t):
    s, e = _leaf(t, "#22400F", "#3D5F20", "#7A8E36", isl=True, trans=0.32, rough=0.55, vein=0.25, glow="#9CB036", tips=0.4, spots=0.0, bump=0.2, spec=0.18)
    return haze(t, s, 1 / 420.0, 14.0), e


@mat("MAT_Leaf_Fallen", **THIN)
def _(t):
    p = t.img("leaf_pinnate", t.uv)
    q1, q2 = r2(t, 7.7), r2(t, 17.3)
    col = t.ramp(t.sat(q1 * 0.85 + (p.b - 0.5) * 0.6 + 0.1), [(0.0, C("#6B3E1C")), (0.3, C("#9C6226")), (0.55, C("#BE8E34")), (0.8, C("#8C4A24")), (1.0, C("#7C7A36"))])
    col = t.mix(p.r * 0.4, col, C("#4A2C16"))
    n = t.bump(p.g, 0.6, 0.004)
    return t.mixs(0.28, t.principled(col, 0.58, 0.0, n, spec=0.35), t.translucent(col * 1.8, n)), dict(thickness=t.value(0.001))


# ================================================================ petals
def _petal(t, base, tip, throat, rn, trans=0.46, rough=0.55, streak=0.25, streak_col=None, throat_w=0.22, edge=0.0, edge_col=None, thick=0.0008, sheen=0.35, glow=1.5, uv=None):
    uv = uv or t.uv
    p = t.img("petal", uv)
    v = uv.y
    col = t.mix(t.step(v + (p.g - 0.5) * 0.25, 0.15, 0.95), base, tip)
    if streak:
        col = t.mix(p.r * streak, col, streak_col or (col * 0.55))
    if throat is not None:
        col = t.mix((1.0 - t.step(v, 0.0, throat_w)) * 0.85, col, throat)
    if edge:
        s = t.abs(uv.x - 0.5) * 2.0
        col = t.mix(t.step(t.max(s, v) + (p.g - 0.5) * 0.2, 0.80, 1.0) * edge, col, edge_col)
    n = t.bump(p.g, 0.35, 0.0015)
    s = t.principled(col, rough, 0.0, n, spec=0.30, sheen=sheen, sheen_rough=0.4)
    return t.mixs(trans, s, t.translucent(col * glow, n)), dict(thickness=t.value(thick))


@mat("MAT_Petal_Hydrangea", **THIN)
def _(t):
    """Mopheads drift from cornflower blue to violet across the shrub; every floret varies a little."""
    isl = t.attr("isl")
    n = t.img("noise_a", t.pos * 0.85, box=0.3).r
    f = t.sat(t.rnd * 0.62 + (n - 0.5) * 0.85 + (isl - 0.5) * 0.24 + 0.20)
    base = t.ramp(f, [(0.0, C("#3F62CE")), (0.30, C("#5C70DC")), (0.55, C("#7E62D0")), (0.78, C("#A265C8")), (1.0, C("#CC86C6"))])
    base = t.hsv(base, 0.5, 0.92 + isl * 0.16, 0.80 + isl * 0.45)
    pale = t.mix(0.38, base, (0.80, 0.78, 0.95))
    s, e = _petal(t, pale, base, C("#D8E0B0"), isl, trans=0.44, streak=0.22, throat_w=0.20, glow=1.35)
    return s, e


def _geranium(name, a, b, c, throat):
    @mat(name, **THIN)
    def _(t):
        f = t.rnd
        base = t.ramp(f, [(0.0, C(a)), (0.5, C(b)), (1.0, C(c))])
        return _petal(t, base * 0.85, base, C(throat), f, trans=0.42, streak=0.40, streak_col=C(a, 0.40), throat_w=0.26, glow=1.6)


_geranium("MAT_Petal_Geranium", "#B80E22", "#D2182C", "#E33A34", "#7A0A1C")
_geranium("MAT_Petal_Geranium_Pink", "#E0608C", "#F0829F", "#F7A9B8", "#B02C62")
_geranium("MAT_Petal_Geranium_Coral", "#DE4A3C", "#EE6A50", "#F59078", "#A02420")


@mat("MAT_Petal_Orchid", **THIN)
def _(t):
    """White moth orchid, blushing pink at the throat, with a magenta lip; buds are greener."""
    p = t.obj
    r = t.length(p)
    pet = t.img("petal", t.uv)
    white = t.mix(t.rnd * 0.35, C("#FBF6F2"), C("#F6DCE6"))
    blush = t.exp(r * r * -2600.0)
    col = t.mix(blush * 0.80, white, C("#E27FA8"))
    col = t.mix(pet.r * (0.16 + blush * 0.4), col, C("#D24E8C"))
    lip = t.step(p.y * -1.0, 0.0045, 0.0085) * t.step(p.z * -1.0, -0.002, 0.004)
    lipc = t.mix(t.uv.y, C("#E9B23C"), C("#B81F6A"))
    col = t.mix(lip, col, lipc)
    n = t.bump(pet.g, 0.3, 0.0015)
    s = t.principled(col, 0.46, 0.0, n, spec=0.35, sheen=0.35)
    return t.mixs(0.44, s, t.translucent(t.mix(0.35, col * 1.25, (1.0, 0.62, 0.70)), n)), dict(thickness=t.value(0.001))


@mat("MAT_Petal_OrchidBud")
def _(t):
    z = t.gen.z
    col = t.mix(t.step(z, 0.2, 0.9), C("#A9B86C"), C("#E7B7C4"))
    return t.principled(col, 0.42, 0.0, spec=0.4, sss=0.35, sss_radius=(0.8, 0.5, 0.3), sss_scale=0.006, sheen=0.3)


def _rose(name, stops, throat, glow=1.5):
    @mat(name, **THIN)
    def _(t):
        f = t.frac(t.rnd * 5.17 + 0.21)
        base = t.ramp(f, [(p, C(h)) for p, h in stops])
        r = t.length(t.xyz(t.obj.x, t.obj.y, 0))
        heart = 1.0 - t.step(r, 0.004, 0.030)
        deep = t.mix(heart * 0.60, base, base * C(throat, 1.0))
        s, e = _petal(t, deep * 0.90, base, C("#C9CF8C"), f, trans=0.40, streak=0.16, throat_w=0.12, edge=0.35, edge_col=t.mix(0.5, base, (1.0, 0.86, 0.78)), glow=glow)
        return s, e


_rose("MAT_Petal_Rose", [(0.0, "#F4D9C0"), (0.30, "#F0B79B"), (0.60, "#E89A94"), (1.0, "#F6E6CE")], "#E8A070")
_rose("MAT_Petal_Rose_Burgundy", [(0.0, "#7E1430"), (0.40, "#A02040"), (0.70, "#C0486A"), (1.0, "#8C1A38")], "#803040", 1.9)
_rose("MAT_Petal_Rose_Cream", [(0.0, "#FBF3E0"), (0.45, "#F7E3BE"), (0.8, "#F3D49C"), (1.0, "#FAEFE4")], "#F0C070")
_rose("MAT_Petal_Rose_Blush", [(0.0, "#F3C3C6"), (0.45, "#E99FB0"), (0.8, "#D9798F"), (1.0, "#F6DAD6")], "#E07A8C")


@mat("MAT_Petal_Lavender", **THIN)
def _(t):
    isl = t.attr("isl")
    base = t.ramp(t.sat(isl * 0.8 + t.rnd * 0.2), [(0.0, C("#5B4A9C")), (0.5, C("#7A64BC")), (1.0, C("#9F88D2"))])
    return _petal(t, base * 0.8, base, None, isl, trans=0.34, streak=0.15, glow=1.4)


@mat("MAT_Petal_Lily", **THIN)
def _(t):
    f = t.frac(t.rnd * 3.7)
    base = t.mix(f, C("#F7DDE4"), C("#F2B9CC"))
    tip = t.mix(f, C("#E884A8"), C("#D9658F"))
    return _petal(t, base, tip, C("#F8F0D8"), f, trans=0.46, rough=0.38, streak=0.18, streak_col=C("#CF5C88"), throat_w=0.18, glow=1.3)


@mat("MAT_Lily_Stamen")
def _(t):
    z = t.gen.z
    col = t.mix(t.step(z, 0.25, 0.95), C("#F3C63A"), C("#DE7E1E"))
    return t.principled(col, 0.5, 0.0, sss=0.3, sss_radius=(1, 0.6, 0.2), sss_scale=0.004)


@mat("MAT_Dried_Flower", **THIN)
def _(t):
    """Bunches hung from the beam: faded rose, straw, statice violet, sage and rust, browner towards the stems."""
    f = t.rnd
    head = t.ramp(f, [(0.0, C("#B98A80")), (0.16, C("#CDB282")), (0.32, C("#8E80A0")), (0.46, C("#D6C6A2")), (0.60, C("#A9684C")), (0.74, C("#94996F")), (0.88, C("#C6A0A2")), (1.0, C("#A98F58"))], "CONSTANT")
    p = t.img("petal", t.uv)
    q = t.img("noise_a", obj_uv(t, 0.22), box=0.25)
    head = t.mix(q.g * 0.55, head, head * 0.55)
    head = t.mix(t.step(q.r, 0.55, 0.9) * 0.5, head, C("#7C6040"))
    z = t.obj.z
    stem = t.mix(q.g, C("#6E5E38"), C("#94834F"))
    col = t.mix(t.step(t.gen.z, 0.40, 0.62), stem, head)
    n = t.bump(p.g + q.g, 0.5, 0.002)
    s = t.principled(col, 0.82, 0.0, n, spec=0.2, sheen=0.3)
    return t.mixs(0.30, s, t.translucent(col * 1.2, n)), dict(thickness=t.value(0.001))


@mat("MAT_Petal_Fallen", **THIN)
def _(t):
    base = t.ramp(t.rnd, [(0.0, C("#F0C3B4")), (0.4, C("#E9A0AA")), (0.7, C("#F6E3CC")), (1.0, C("#C94A5C"))])
    return _petal(t, base * 0.9, base, C("#E9D9A8"), t.rnd, trans=0.42, streak=0.2, glow=1.4)


# ================================================================ stems, bark, moss
@mat("MAT_Stem")
def _(t):
    q = t.img("noise_a", t.xyz(t.uv.x * 0.7 + t.rnd * 3, t.uv.y * 3.0, 0))
    col = t.ramp(t.sat(t.rnd * 0.6 + q.g * 0.5 - 0.05), [(0.0, C("#3F5A26")), (0.5, C("#5F7C38")), (1.0, C("#8A8B4A"))])
    st = t.sin(t.uv.x * 75.0) * 0.5 + 0.5
    return t.principled(col, 0.48, 0.0, t.bump(st * 0.4 + q.g * 0.6, 0.35, 0.0012), spec=0.4, sss=0.12, sss_radius=(0.4, 0.8, 0.2), sss_scale=0.004)


@mat("MAT_Stem_Woody")
def _(t):
    p = t.img("bark", t.xyz(t.uv.x * 1.0 + t.rnd * 3, t.uv.y * 4.0, 0))
    col = t.mix(p.r, C("#4B3A24"), C("#8B7348"))
    col = t.mix(p.b * 0.4, col, C("#66703A"))
    return t.principled(col, 0.72, 0.0, t.bump(p.g, 0.5, 0.002), spec=0.3)


@mat("MAT_Bark")
def _(t):
    p = t.img("bark", t.uv * 1.7)
    big = t.img("noise_a", world_uv(t, 1.4), box=0.3)
    col = t.mix(p.r, C("#3A2C1E"), C("#8A7355"))
    col = t.mix(t.step(big.g * 0.7 + p.b * 0.4, 0.58, 0.92) * 0.5, col, C("#6B7340"))
    s = t.principled(col * (0.45 + p.g * 0.65), 0.85, 0.0, t.bump(p.g, 0.9, 0.012), spec=0.2)
    return haze(t, s, 1 / 420.0, 14.0)


@mat("MAT_Moss")
def _(t):
    p = t.img("moss", t.pos * (1.0 / 0.13), box=0.3)
    f = t.img("fibre", t.pos * (1.0 / 0.05), box=0.3)
    big = t.img("noise_a", world_uv(t, 0.45), box=0.3)
    k = t.sat(p.r * 0.45 + p.g * 0.45 + (big.g - 0.5) * 0.7)
    col = t.ramp(k, [(0.0, C("#1E2B0B")), (0.40, C("#4A6320")), (0.75, C("#7E9434")), (1.0, C("#AEB84E"))])
    col = t.mix(t.step(big.r, 0.62, 0.95) * 0.35, col, C("#8A7A3A"))
    col = col * (0.55 + f.g * 0.75)
    n = t.bump(p.g * 0.65 + f.g * 0.35, 1.0, 0.012)
    k2 = t.facing(0.35)
    return t.principled(col, 0.95, 0.0, n, spec=0.08, sheen=0.9, sheen_rough=0.6, sheen_tint=(0.78, 0.92, 0.42, 1), emit=col * k2, emit_str=0.0)


# ================================================================ earth, gravel, lawn
def _soil(t, damp=0.55, size=0.9):
    p = t.img("soil", world_uv(t, size), box=0.25)
    big = t.img("noise_a", world_uv(t, 0.8), box=0.3)
    col = t.mix(p.r, C("#1E130B"), C("#4C3422"))
    col = t.mix(t.step(p.b, 0.35, 0.8) * 0.75, col, t.mix(big.b, C("#7C5A36"), C("#A58556")))
    w = t.step(big.g + (1.0 - p.g) * 0.35, 0.45, 0.95) * damp
    col = t.mix(w * 0.65, col, col * 0.42)
    return col, 0.88 - w * 0.42, t.bump(p.g, 1.0, 0.018), p, big, w


@mat("MAT_Soil")
def _(t):
    col, r, n, p, big, w = _soil(t)
    ms = t.step(big.r * 0.7 + p.g * 0.35 + t.nrm.z * 0.08, 0.80, 0.98)
    col = t.mix(ms * 0.6, col, C("#46561F"))
    return t.principled(col, r, 0.0, n, spec=0.4)


@mat("MAT_Soil_Joint")               # packed earth and moss between the flags
def _(t):
    col, r, n, p, big, w = _soil(t, 0.7, 0.5)
    m = t.img("moss", t.pos * (1.0 / 0.12), box=0.3)
    ms = t.step(big.g * 0.65 + big.r * 0.45 + m.g * 0.25, 0.42, 0.72)
    mc = t.mix(m.r, C("#2C3E10"), C("#7C9430"))
    return t.principled(t.mix(ms, col, mc * (0.5 + m.g * 0.8)), t.lerp(ms, r, 0.95), 0.0, t.bump(m.g * ms + p.g * 0.4, 1.0, 0.010), spec=0.25, sheen=ms * 0.6)


GRAVEL_PAL = [(0.0, "#8C7F6C"), (0.16, "#B9A888"), (0.30, "#6E6A66"), (0.44, "#A98C68"), (0.58, "#D2C4A6"), (0.70, "#83705C"), (0.82, "#9C9A94"), (0.92, "#B07A58")]


def _gravel(t, size, pal, uv=None):
    p = t.img("gravel", uv or world_uv(t, size), box=None if uv else 0.2)
    col = t.ramp(p.r, [(a, C(h)) for a, h in pal], "CONSTANT")
    col = t.mix(0.25, col, C(pal[1][1]))
    col = col * (0.62 + p.b * 0.55)
    crev = 1.0 - t.step(p.g, 0.08, 0.46)
    col = t.mix(crev * 0.80, col, C("#3E3324"))
    return col, p


@mat("MAT_Gravel")
def _(t):
    col, p = _gravel(t, 0.80, GRAVEL_PAL)
    big = t.img("noise_a", world_uv(t, 5.0), box=0.3)
    x = t.pos.x
    rut = t.exp(t.math("POWER", (t.abs(x + (big.g - 0.5) * 0.25) - 0.72) * 4.2, 2.0) * -1.0)
    col = t.mix(rut * 0.42, col, C("#8A7757"))
    edge = t.step(t.abs(x) + (big.r - 0.5) * 0.7, 1.05, 1.55)
    col = t.mix(edge * 0.42, col, C("#4E5226"))
    mid = 1.0 - t.step(t.abs(x) + (big.g - 0.5) * 0.4, 0.05, 0.40)
    col = t.mix(mid * 0.28, col, C("#566026"))
    col = col * cloud(t, 0.34)
    s = t.principled(col, 0.82, 0.0, t.bump(p.g, 1.0, 0.016 * 1.0), spec=0.3)
    return haze(t, s, 1 / 420.0, 14.0)


@mat("MAT_Gravel_Stone")             # loose stones on the drive, one tone each
def _(t):
    isl = t.attr("isl")
    p = t.img("stone", obj_uv(t, 0.25), box=0.25)
    col = t.ramp(t.frac(isl + t.rnd), [(a, C(h)) for a, h in GRAVEL_PAL], "CONSTANT")
    col = col * (0.65 + p.r * 0.6) * cloud(t, 0.34)
    return haze(t, t.principled(col, 0.78, 0.0, t.bump(p.g, 0.5, 0.003), spec=0.35), 1 / 420.0, 14.0)


@mat("MAT_Pebble")                   # river pebbles in the pond, brightened by water and caustics
def _(t):
    p = t.img("stone", obj_uv(t, 0.20), box=0.25)
    m = t.img("marble", t.obj * 3.0 + t.xyz(t.rnd * 4, t.rnd * 9, 0), box=0.3)
    col = t.ramp(t.rnd, [(0.0, C("#C9B694")), (0.14, C("#8E8A84")), (0.28, C("#A77C58")), (0.42, C("#E2D6BE")), (0.56, C("#6C6E70")), (0.68, C("#B8A27C")), (0.80, C("#8B5F48")), (0.90, C("#D6CBB6"))], "CONSTANT")
    col = col * (0.70 + p.r * 0.55)
    col = t.mix(m.r * 0.5, col, C("#EFE6D4"))
    z = t.pos.z
    alg = t.step(t.img("noise_a", world_uv(t, 0.7), box=0.3).g + t.nrm.z * 0.12, 0.58, 0.95)
    col = t.mix(alg * 0.35, col, C("#5B6A32"))
    depth = t.step(z, -0.55, 0.25)
    col = t.mix((1.0 - depth) * 0.45, col, col * C("#5FA08C"))
    r = t.length(t.xyz(t.pos.x, t.pos.y, 0))
    pond = (1.0 - t.step(r, 2.3, 2.4)) * (1.0 - t.step(z, 0.28, 0.34))
    lee = 0.45 + 0.55 * t.step(t.pos.x - t.pos.y, -2.6, 2.4)
    c = caustics(t, 1.15) * t.sat(t.nrm.z * 0.8 + 0.25)
    e = t.emission(t.scale((1.0, 0.74, 0.42), (c * 1.7 + 0.16) * lee * pond) * col, 1.0)
    return t.adds(t.principled(col, 0.16, 0.0, spec=0.5), e)


@mat("MAT_Lawn")
def _(t):
    """Turf: blades close to the camera, broad mowing and drought patches further out, then aerial haze."""
    d = t.viewdist
    g = t.img("grass", world_uv(t, 0.9), box=None)
    g2 = t.img("grass", t.xyz(t.pos.y * 0.31 + 0.3, t.pos.x * 0.31, 0))
    b1 = t.img("noise_a", t.xyz(t.pos.x / 7.0, t.pos.y / 7.0, 0))
    b2 = t.img("noise_a", t.xyz(t.pos.x / 31.0 + 0.4, t.pos.y / 31.0, 0))
    f = t.sat(g.r * 0.42 + g2.r * 0.22 + (b1.g - 0.5) * 0.75 + (b2.r - 0.5) * 0.55 + 0.18)
    col = t.ramp(f, [(0.0, C("#1F3A10")), (0.35, C("#35591A")), (0.65, C("#577326")), (1.0, C("#8A8C3C"))])
    bare = t.step(b1.r * 0.6 + b1.b * 0.15 + g.b * 0.3, 0.72, 0.92)
    col = t.mix(bare * 0.28, col, C("#7A7040"))
    far = t.step(d, 14.0, 60.0)
    col = col * t.lerp(far, 0.36 + g.g * 0.85, 0.62)
    col = col * cloud(t, 0.38)
    n = t.bump(g.g * 0.7 + g2.g * 0.4, 1.0 - far * 0.8, 0.03)
    s = t.principled(col, 0.90, 0.0, n, spec=0.05, sheen=0.25, sheen_rough=0.6, sheen_tint=(0.8, 0.85, 0.35, 1))
    return haze(t, s, 1 / 260.0, 18.0)


@mat("MAT_Lawn_Ridge")               # far hills: woodland and pasture dissolving into evening haze
def _(t):
    v = t.voronoi(t.pos, 0.11, "F1", "Color")
    b = t.img("noise_a", t.xyz(t.pos.x / 95.0, t.pos.y / 95.0, 0))
    col = t.mix(t.step(b.g + (v.r - 0.5) * 0.2, 0.36, 0.50), C("#3C4C20"), t.mix(v.g, C("#101C0C"), C("#24341A")))
    s = t.principled(col, 0.9, 0.0, spec=0.05)
    return haze(t, s, 1 / 210.0, 20.0, 0.90)


@mat("MAT_Grass_Blade", **THIN)
def _(t):
    isl = t.attr("isl")
    v = t.uv.y
    b1 = t.img("noise_a", t.xyz(t.pos.x / 7.0, t.pos.y / 7.0, 0))
    f = t.sat(isl * 0.65 + (b1.g - 0.5) * 0.7 + 0.2)
    col = t.ramp(f, [(0.0, C("#32491A")), (0.45, C("#5C7826")), (0.8, C("#8E9638")), (1.0, C("#B9A65C"))])
    col = t.mix(1.0 - t.step(v, 0.0, 0.55), col, C("#24330F")) * cloud(t, 0.38)
    s = t.principled(col, 0.5, 0.0, spec=0.3)
    s = t.mixs(0.45, s, t.translucent(t.mix(0.5, col * 2.4, C("#B4B83C"))))
    return haze(t, s, 1 / 300.0, 12.0), dict(thickness=t.value(0.001))


# ================================================================ lamps and fire
def _flame(t, seed, k=1.0, amp=1.0, h=0.045):
    """Candle flame: blue root, bright core, orange skin; the body leans and stretches with its own rhythm."""
    z = t.sat(t.obj.z / h)
    f = t.facing(0.5)
    core = (1.0 - f) ** 1.3
    fl = flicker(t, seed, 0.22, 1.2)
    ramp = t.ramp(z, [(0.0, (0.05, 0.07, 0.30)), (0.10, (0.25, 0.12, 0.10)), (0.22, (1.0, 0.36, 0.06)), (0.55, (1.0, 0.50, 0.12)), (1.0, (1.0, 0.27, 0.03))])
    col = t.mix(core * t.step(z, 0.12, 0.40) * (1.0 - t.step(z, 0.72, 1.0)), ramp, (1.0, 0.68, 0.27))
    a = t.sat((core * 1.25 + 0.10) * t.step(z, 0.0, 0.16) * (1.05 - z * 0.45))
    e = t.emission(col, t.scale((1, 1, 1), fl).x * 13.0 * k)
    s = t.mixs(a, t.transparent(), e)
    tm = time(t) * 1.0
    p = t.objloc
    sx = t.noise(None, 1.0, 1.0, 0.5, w=tm * 2.1 + seed * 13.0 + p.x * 3.0, dims="1D") - 0.5
    sy = t.noise(None, 1.0, 1.0, 0.5, w=tm * 1.8 + seed * 29.0 + p.y * 3.0, dims="1D") - 0.5
    sz = t.noise(None, 1.0, 1.0, 0.5, w=tm * 3.4 + seed * 7.0 + p.x * 5.0, dims="1D") - 0.35
    disp = t.xyz(sx * z * z * h * 0.62 * amp, sy * z * z * h * 0.62 * amp, sz * z * h * 0.60 * amp)
    return s, dict(displacement=disp, thickness=t.value(0.0))


FLAME = dict(surface_render_method="BLENDED", use_backface_culling=True, use_transparency_overlap=False, displacement_method="DISPLACEMENT", use_transparent_shadow=True)


@mat("MAT_Emitter_Flame", **FLAME)          # candles in lanterns and on the cabinet
def _(t):
    return _flame(t, 0.31)


@mat("MAT_Emitter_Fire", **FLAME)           # added flame tongues for the brazier and the stove
def _(t):
    """Sheets of fire: rising noise eats into the tongue from the tip."""
    tm = time(t)
    u, v = t.uv.x, t.uv.y
    sd = t.attr("isl")
    a = t.noise(t.xyz(u * 2.4 + sd * 13.0, v * 1.7 - tm * 1.55, sd * 7.0), 1.0, 2.0, 0.55, w=tm * 0.8)
    b = t.noise(t.xyz(u * 5.5 + sd * 31.0, v * 3.6 - tm * 2.9, sd * 3.0), 1.0, 1.0, 0.5)
    w = (1.0 - t.abs(u - 0.5) * 2.0)
    body = t.step(w * 1.25 + (a - 0.5) * 1.3 - v * 0.95 + 0.02, 0.10, 0.62)
    body = body * (0.55 + b * 0.8) * t.step(v, 0.0, 0.10)
    col = t.ramp(t.sat(body * 1.1 - v * 0.25), [(0.0, (0.75, 0.05, 0.005)), (0.35, (1.0, 0.19, 0.02)), (0.7, (1.0, 0.42, 0.07)), (1.0, (1.0, 0.66, 0.24))])
    fl = flicker(t, 0.9, 0.25, 0.9)
    e = t.emission(col, body * fl * 7.5)
    return t.mixs(t.sat(body * 0.85), t.transparent(), e), dict(thickness=t.value(0.0))


@mat("MAT_Emitter_Embers")                  # the coal bed and logs under the fire
def _(t):
    tm = time(t)
    p = t.img("stone", t.obj * 4.2, box=0.25)
    q = t.noise(t.obj * 13.0, 1.0, 2.0, 0.6, w=tm * 0.35)
    q2 = t.voronoi(t.obj, 38.0, "DISTANCE_TO_EDGE")
    crack = 1.0 - t.step(q2, 0.0, 0.16)
    heat = t.sat(t.step(q, 0.38, 0.66) * 0.9 + crack * t.step(q, 0.30, 0.55) * 0.8)
    ash = t.mix(p.r, C("#1A1412"), C("#6E645C"))
    col = t.ramp(heat, [(0.0, (0.35, 0.02, 0.003)), (0.45, (1.0, 0.13, 0.012)), (0.8, (1.0, 0.32, 0.045)), (1.0, (1.0, 0.55, 0.16))])
    fl = flicker(t, 0.52, 0.18, 0.7)
    return t.adds(t.principled(ash, 0.95, 0.0, t.bump(p.g, 0.8, 0.006)), t.emission(col, heat * fl * 7.0))


def _bulb(name, core, rim, k, seed, h):
    @mat(name, surface_render_method="BLENDED", use_backface_culling=True, use_transparency_overlap=False, **THIN)
    def _(t):
        """Early filament lamp: glowing coil inside clear warm glass."""
        f = t.facing(0.5)
        z = t.sat(t.obj.z / h)
        glow = (1.0 - f) ** 1.6 * t.exp((z - 0.52) * (z - 0.52) * -7.0)
        c = t.mix(glow, rim, core)
        fl = flicker(t, seed, 0.05, 0.6)
        e = t.emission(c, (glow * 11.0 + 1.6) * fl * k)
        fr = t.fresnel(1.5)
        s = t.mixs(t.sat(0.34 + glow * 0.70), t.transparent((1.0, 0.86, 0.66)), e)
        return t.adds(s, t.glossy((0.9, 0.9, 0.9), 0.05)) if False else t.mixs(t.sat(fr * 0.8), s, t.glossy((1, 1, 1), 0.04)), dict(thickness=t.value(0.002))


_bulb("MAT_Emitter_Bulb", (1.0, 0.64, 0.28), (1.0, 0.30, 0.05), 1.0, 0.11, 0.182)           # pendants
_bulb("MAT_Emitter_Bulb_Desk", (1.0, 0.58, 0.22), (1.0, 0.27, 0.04), 0.9, 0.23, 0.090)
_bulb("MAT_Emitter_Bulb_Street", (1.0, 0.60, 0.25), (1.0, 0.27, 0.045), 1.0, 0.47, 0.158)   # street, walk and tea lanterns
_bulb("MAT_Emitter_Bulb_Sconce", (1.0, 0.62, 0.27), (1.0, 0.30, 0.05), 0.8, 0.77, 0.080)


# ================================================================ air
@mat("MAT_Dust")
def _(t):
    """Motes glow only while a shaft crosses them; geometry nodes shrink them to nothing elsewhere."""
    tw = t.attr("tw")
    return t.emission((1.0, 0.70, 0.38), t.attr("lit") * (0.7 + tw * 2.2))


@mat("MAT_Steam", surface_render_method="BLENDED", use_transparent_shadow=True, use_backface_culling=False)
def _(t):
    tm = time(t)
    u, v = t.uv.x, t.uv.y
    a = t.noise(t.xyz(u * 1.7 + 3.0, v * 2.2 - tm * 0.42, tm * 0.11), 1.0, 2.0, 0.55)
    wisp = t.exp(t.math("POWER", (u - 0.5 + (a - 0.5) * (0.35 + v * 0.75)) * (7.5 - v * 4.4), 2.0) * -1.0)
    fine = t.noise(t.xyz(u * 5.0, v * 4.4 - tm * 0.75, tm * 0.2), 1.0, 2.0, 0.6)
    k = wisp * t.step(fine, 0.28, 0.75) * t.step(v, 0.0, 0.10) * (1.0 - t.step(v, 0.42, 1.0)) * t.step(u, 0.0, 0.12) * (1.0 - t.step(u, 0.88, 1.0))
    return t.mixs(t.sat(k * 0.30), t.transparent(), t.emission((1.0, 0.80, 0.60), 0.85))


@mat("MAT_GH_Card")                         # shadow-only cards that cut the sun into panes; never seen by the camera
def _(t):
    return t.diffuse((0, 0, 0))


# ================================================================ odds and ends
@mat("MAT_CastIron_Green")                  # lantern frames and lamp posts: bottle-green enamel over iron
def _(t):
    return _painted_iron(t, C("#1E3A30"), C("#2B4A3A"), rust=0.8, gloss=0.30, size=0.9)


@mat("MAT_Bulb_Skin")                       # papery daffodil bulbs, scattered seeds
def _(t):
    p = t.img("bark", t.xyz(t.uv.x * 6.0 + t.rnd * 3, t.uv.y * 3.0, 0))
    col = t.mix(p.r, C("#7A4B26"), C("#C08A52"))
    col = t.mix(t.step(p.b, 0.5, 0.9) * 0.5, col, C("#D9BE92"))
    return t.principled(col, 0.55, 0.0, t.bump(p.g, 0.4, 0.002), spec=0.4)


@mat("MAT_Brick_Pattern")                   # solid piers and porch wings: bond drawn in the shader
def _(t):
    p3 = t.pos
    u = p3.x + p3.y
    n = t.new("ShaderNodeTexBrick")
    n.offset, n.squash = 0.5, 1.0
    t.set(n.inputs["Vector"], t.xyz(u, p3.z, 0))
    for k, v in (("Scale", 1.0), ("Mortar Size", 0.006), ("Mortar Smooth", 0.25), ("Bias", 0.0), ("Brick Width", 0.225), ("Row Height", 0.075)):
        n.inputs[k].default_value = v
    n.inputs["Color1"].default_value = (0, 0, 0, 1)
    n.inputs["Color2"].default_value = (1, 1, 1, 1)
    n.inputs["Mortar"].default_value = (0.5, 0.5, 0.5, 1)
    cell, mort = t.out(n, "Color"), t.out(n, "Factor" if "Factor" in n.outputs else "Fac")
    s = t.img("stone", world_uv(t, 0.62) + t.xyz(cell.r * 3.0, cell.r * 7.0, 0), box=0.25)
    tone = t.ramp(cell.r, [(0.0, C("#5F3024")), (0.3, C("#8A4529")), (0.6, C("#9C5236")), (1.0, C("#B0704E"))])
    col = t.mix(s.r, tone * 0.72, tone * 1.18)
    col = t.mix(mort, col, t.mix(s.r, C("#8F8674"), C("#C4BAA6")))
    h = s.g * 0.4 + (1.0 - mort)
    return haze(t, t.principled(col, 0.82, 0.0, t.bump(h, 0.6, 0.006), spec=0.3), 1 / 420.0, 14.0)


def _seed_packet(name, art, tint):
    @mat(name, **THIN)
    def _(t):
        """Lithographed seed packets; the artwork is drawn by source/gh/art.py."""
        col, n, p = _paper(t, "#EBDDBE", "#D3BE94", foxing=0.35, bump=0.35)
        a = t.img(art, t.uvmap("Label"), ext="CLIP") if art in bpy.data.images else None
        if a:
            k = t.alpha_of(a) * (0.92 - t.step(p.b, 0.62, 0.95) * 0.25)
            col = t.mix(k, col, a)
        else:
            col = col * C(tint)
        return _paper_out(t, col, n, 0.12, 0.62)


_seed_packet("MAT_Paper_Seed_A", "art_seed_a", "#E8C8C0")
_seed_packet("MAT_Paper_Seed_B", "art_seed_b", "#C8D8C0")
_seed_packet("MAT_Paper_Seed_C", "art_seed_c", "#E8D8A8")


@mat("MAT_Moss_Strand", **THIN)
def _(t):
    v = t.uv.y
    isl = t.attr("isl")
    col = t.ramp(isl, [(0.0, C("#3B5218")), (0.5, C("#6F8A2C")), (1.0, C("#A8B64A"))])
    col = t.mix(1.0 - t.step(v, 0.0, 0.7), col, C("#26340F"))
    s = t.principled(col, 0.8, 0.0, spec=0.1)
    return t.mixs(0.5, s, t.translucent(col * 1.8)), dict(thickness=t.value(0.0005))


@mat("MAT_Smoke", surface_render_method="BLENDED", use_transparent_shadow=True, use_backface_culling=False)
def _(t):
    """Wood smoke from the stove flue, thinning as it drifts into the light."""
    tm = time(t)
    u, v = t.uv.x, t.uv.y
    a = t.noise(t.xyz(u * 1.3, v * 2.6 - tm * 0.30, tm * 0.07), 1.0, 3.0, 0.6)
    b = t.noise(t.xyz(u * 3.4, v * 5.2 - tm * 0.52, tm * 0.12), 1.0, 2.0, 0.6)
    body = t.exp(t.math("POWER", (u - 0.5 + (a - 0.5) * (0.20 + v * 0.55)) * (6.5 - v * 3.6), 2.0) * -1.0)
    k = body * t.step(a * 0.55 + b * 0.45, 0.30, 0.72) * t.step(v, 0.0, 0.05) * (1.0 - t.step(v, 0.35, 1.0)) * t.step(u, 0.0, 0.10) * (1.0 - t.step(u, 0.90, 1.0))
    return t.mixs(t.sat(k * 0.42), t.transparent(), t.emission(t.mix(v, (0.44, 0.34, 0.36), (0.80, 0.52, 0.38)), 0.8))
