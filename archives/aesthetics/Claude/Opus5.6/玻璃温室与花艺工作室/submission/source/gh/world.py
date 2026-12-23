"""Golden-hour sky: gradient + sun, high cirrus and low bars of cloud, all drifting slowly."""
import bpy
from . import core
from .nodes import T


def build():
    w = bpy.data.worlds.new("GH Golden Hour")
    bpy.context.scene.world = w
    t = T(w.node_tree)
    d = t.norm(t._one("tc", "ShaderNodeTexCoord", "Generated"))
    tm = core.time(t)
    sky = t.group(bpy.data.node_groups["GH Sky Gradient"], Direction=d)
    base, glow = t.out(sky, 0), t.out(sky, 1)
    h = d.z
    c = t.max(t.dot(d, tuple(core.SKY_SUN)), 0.0)

    # high cirrus on a plane far above
    inv = 1.0 / (t.max(h, 0.0) + 0.085)
    px, py = d.x * inv, d.y * inv
    q = t.rot2(t.xyz(px, py, 0), 0.62)
    cir = t.img("clouds", t.xyz(q.x * 0.115 + tm * 0.00042 + 0.13, q.y * 0.115 + 0.42, 0), interp="Cubic").r
    cir2 = t.img("clouds", t.xyz(q.x * 0.31 + tm * 0.00070 + 0.61, q.y * 0.27 + 0.17, 0), interp="Cubic").r
    near = t.step(c, 0.55, 0.98) * 0.16                       # a few more streaks gather around the sun
    patch = t.step(t.img("noise_a", t.xyz(q.x * 0.050 + tm * 0.0002 + 0.35, q.y * 0.085 + 0.12, 0), interp="Cubic").r + near, 0.42, 0.68)
    cirm = t.sat(t.step(cir, 0.18, 0.95) * 0.95 + cir2 * 0.28) * patch * t.step(h, 0.015, 0.16) * (1.0 - t.step(h, 0.72, 1.0) * 0.5)
    warm = t.step(c, 0.10, 0.97)
    ccol = t.mix(warm, (0.52, 0.30, 0.40), (1.55, 0.66, 0.20))
    col = t.mix(cirm * 0.70, base, ccol)

    # low bars nearer the horizon, violet bodies with burning rims
    inv2 = 1.0 / (t.max(h, 0.0) + 0.045)
    r = t.rot2(t.xyz(d.x * inv2, d.y * inv2, 0), 0.733)
    lo = t.img("clouds", t.xyz(r.x * 0.042 + tm * 0.00032 + 0.27, r.y * 0.060 + 0.23, 0), interp="Cubic")
    den = lo.g * t.step(h, 0.012, 0.075) * (1.0 - t.step(h, 0.26, 0.52))
    lit = lo.b
    body = t.mix(warm, (0.205, 0.165, 0.275), (0.44, 0.205, 0.165))
    rim = t.mix(warm, (0.58, 0.31, 0.35), (2.5, 0.98, 0.26))
    bars = t.mix(t.step(lit, 0.46, 0.92), body, rim)
    thin = t.step(den, 0.0, 0.55) * (1.0 - t.step(den, 0.55, 1.0))
    bars = bars + t.scale((1.1, 0.42, 0.11), thin * warm * 0.50)
    col = t.mix(den * 0.80, col, bars)

    # the sun itself, veiled a little by the clouds
    disc = t.step(c, 0.999918, 0.999955)
    halo = c ** 2600.0
    col = col + t.scale((1.0, 0.50, 0.13), (disc * 7.0 + halo * 2.0) * (1.0 - den * 0.6))
    # below the horizon: dim warm ground bounce for probes that see past the terrain
    col = t.mix(t.step(h, -0.03, 0.0), (0.11, 0.085, 0.05), col)
    # what lights matt surfaces is a bluer, stronger sky than the one the camera sees: cool shadows against golden sun
    cool = t.mix(t.step(h, -0.02, 0.62), (0.17, 0.135, 0.235), (0.27, 0.36, 0.98))
    fill = col * 0.40 + cool * 1.05
    col = t.mix(t.lightpath("Is Diffuse Ray"), col, fill)
    bg = t.new("ShaderNodeBackground")
    t.set(bg.inputs["Color"], col)
    bg.inputs["Strength"].default_value = 1.0
    out = t.new("ShaderNodeOutputWorld")
    t.t.links.new(bg.outputs[0], out.inputs["Surface"])
    t.layout()
    w.sun_threshold = 0.0            # the sun lamp does the lighting; never extract a second sun
    w.probe_resolution = "1024"
    return w
