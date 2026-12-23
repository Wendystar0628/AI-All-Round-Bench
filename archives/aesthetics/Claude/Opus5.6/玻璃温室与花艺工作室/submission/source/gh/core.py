"""Shared constants and shader groups: time, sky gradient, cloud shade, aerial haze, caustics."""
import math
import bpy
from mathutils import Vector
from .nodes import T, V, new_group

FPS, FRAMES = 24, 1440


def azel(az, el):
    """Unit vector for compass azimuth (clockwise from +Y/north) and elevation in degrees."""
    a, e = math.radians(az), math.radians(el)
    return Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))


SUN_AZ, SUN_EL = -42.0, 21.5
SUN_DIR = azel(SUN_AZ, SUN_EL)              # towards the sun lamp
SKY_SUN = azel(SUN_AZ, 15.5)                # the visible sun in the sky, just above the conifer tops
SUN_RGB = (1.0, 0.655, 0.335)


def C(h, k=1.0):
    """sRGB hex -> scene linear."""
    h = h.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append((c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) * k)
    return tuple(out)


def linear_keys(owner, path, k0, k1, index=-1):
    """Two keys, linear, extrapolated: a constant-rate animation that needs no scripts at render time."""
    owner.keyframe_insert(path, index=index, frame=k0)
    ad = owner.id_data.animation_data if hasattr(owner, "id_data") else owner.animation_data
    return ad


def fcurves(idb):
    """All f-curves of an ID, for layered (4.4+) and legacy actions."""
    ad = idb.animation_data
    if not ad or not ad.action:
        return []
    act = ad.action
    if hasattr(act, "layers") and act.layers:
        out = []
        for lay in act.layers:
            for st in lay.strips:
                for cb in st.channelbags:
                    out += list(cb.fcurves)
        return out
    return list(act.fcurves)


def build_time():
    ng, t, i, o = new_group("GH Time", outputs=[("Seconds", "Float")])
    v = t.new("ShaderNodeValue", "Seconds (linear keys)")
    s = v.outputs[0]
    s.default_value = 0.0
    s.keyframe_insert("default_value", frame=1)
    s.default_value = (FRAMES - 1) / FPS
    s.keyframe_insert("default_value", frame=FRAMES)
    for fc in fcurves(ng):
        fc.extrapolation = "LINEAR"
        for k in fc.keyframe_points:
            k.interpolation = "LINEAR"
    t.t.links.new(s, o.inputs["Seconds"])
    t.layout()
    return ng


def time(t):
    key = "_time"
    if key not in t._single:
        t._single[key] = t.group(bpy.data.node_groups["GH Time"])
    return t.out(t._single[key], 0)


def build_sky():
    """Golden-hour gradient without clouds; shared by the world and by aerial haze."""
    ng, t, i, o = new_group("GH Sky Gradient", inputs=[("Direction", "Vector", (0, 0, 1))], outputs=[("Color", "Color"), ("Glow", "Float")])
    d = t.norm(i["Direction"])
    h = t.sat(d.z)
    flat = t.norm(t.xyz(d.x, d.y, 0.0))
    s2 = Vector((SKY_SUN.x, SKY_SUN.y, 0)).normalized()
    side = t.dot(flat, tuple(s2)) * 0.5 + 0.5
    k = 0.5
    sunward = t.ramp(h, [(0.0, (1.02 * k, 0.335 * k, 0.070 * k)), (0.05, (1.02 * k, 0.40 * k, 0.105 * k)), (0.13, (0.80 * k, 0.40 * k, 0.175 * k)),
                         (0.25, (0.47 * k, 0.315 * k, 0.275 * k)), (0.40, (0.250 * k, 0.225 * k, 0.345 * k)), (0.66, (0.120 * k, 0.150 * k, 0.345 * k)), (1.0, (0.072 * k, 0.110 * k, 0.300 * k))])
    anti = t.ramp(h, [(0.0, (0.300 * k, 0.205 * k, 0.255 * k)), (0.06, (0.385 * k, 0.225 * k, 0.265 * k)), (0.15, (0.320 * k, 0.225 * k, 0.335 * k)),
                      (0.32, (0.185 * k, 0.185 * k, 0.370 * k)), (0.60, (0.105 * k, 0.140 * k, 0.335 * k)), (1.0, (0.068 * k, 0.105 * k, 0.290 * k))])
    base = t.mix(t.step(side, 0.10, 1.0), anti, sunward) * 2.0
    c = t.max(t.dot(d, tuple(SKY_SUN)), 0.0)
    g1, g2, g3 = c ** 7.0, c ** 55.0, c ** 900.0
    glow = t.scale((1.0, 0.36, 0.07), g1 * 0.26) + t.scale((1.0, 0.42, 0.095), g2 * 0.72) + t.scale((1.0, 0.50, 0.140), g3 * 1.7)
    col = base + glow
    t.set(o.inputs["Color"], col)
    t.set(o.inputs["Glow"], g1)
    t.layout()
    return ng


def build_cloud_shade():
    """Slow, very soft cloud shadows drifting over roof, lawn, drive and paving."""
    ng, t, i, o = new_group("GH Cloud Shade", inputs=[("Position", "Vector", (0, 0, 0)), ("Strength", "Float", 0.34)], outputs=[("Fac", "Float")])
    tm = time(t)
    p = i["Position"]
    q = t.xyz(p.x * (1 / 34.0) + tm * 0.030 + 0.31, p.y * (1 / 34.0) - tm * 0.018 + 0.10, 0.0)      # about 1.2 m/s
    n = t.img("noise_a", q, interp="Cubic").r
    m = t.step(n, 0.48, 0.74)
    t.set(o.inputs["Fac"], 1.0 - m * i["Strength"])
    t.layout()
    return ng


def cloud(t, strength=0.34):
    n = t.group(bpy.data.node_groups["GH Cloud Shade"], Position=t.pos, Strength=strength)
    return t.out(n, 0)


def build_haze():
    ng, t, i, o = new_group("GH Haze", inputs=[("Shader", "Shader"), ("Density", "Float", 1 / 260.0), ("Start", "Float", 12.0), ("Amount", "Float", 1.0)], outputs=[("Shader", "Shader"), ("Color", "Color")])
    d = t.scale(t.incoming, -1.0)
    d = t.xyz(d.x, d.y, t.max(d.z, 0.035))
    sky = t.out(t.group(bpy.data.node_groups["GH Sky Gradient"], Direction=d), 0)
    # evening haze is the horizon colour with the fire taken out of it: rose and mauve rather than orange
    lum = t.dot(sky, (0.30, 0.60, 0.10))
    air = t.mix(0.52, sky, t.scale((0.92, 0.80, 0.98), lum)) * 0.66
    f = 1.0 - t.exp(t.max(t.viewdist - i["Start"], 0.0) * i["Density"] * -1.0)
    cam = t.lightpath("Is Camera Ray")
    s = t.mixs(t.sat(f * i["Amount"]) * cam, i["Shader"], t.emission(air, 1.0))
    t.set(o.inputs["Shader"], s)
    t.set(o.inputs["Color"], air)
    t.layout()
    return ng


def haze(t, shader, density=1 / 260.0, start=12.0, amount=1.0):
    n = t.group(bpy.data.node_groups["GH Haze"], Density=density, Start=start, Amount=amount)
    t.t.links.new(shader.s, n.inputs["Shader"])
    return t.out(n, 0)


POND_Z, POND_R = 0.33, 2.15


def build_caustics():
    """Sunlight focused by the pond.  Every point is traced back along its ray to the water surface: refracted rays
    below the water line, mirrored ones above it.  Two drifting photon-mapped layers are combined with min(), so the
    net crawls instead of sliding.

    Fac        the bare net, for the pond floor and the wet stone beside it
    Reflected  light thrown upwards by the surface, already masked to where the mirrored sun can reach"""
    ng, t, i, o = new_group("GH Caustics", inputs=[("Position", "Vector", (0, 0, 0)), ("Normal", "Vector", (0, 0, 1)), ("Scale", "Float", 1.0)], outputs=[("Fac", "Float"), ("Reflected", "Float")])
    tm = time(t)
    p = i["Position"]
    a, e = math.radians(SUN_AZ), math.radians(SUN_EL)
    hx, hy = math.sin(a), math.cos(a)                       # horizontal direction towards the sun
    dz = p.z - POND_Z
    k = t.max(dz / math.tan(e), dz * -0.98)                 # mirrored above, refracted (44 degrees) below
    qx, qy = p.x + k * hx, p.y + k * hy
    u, v = qx * i["Scale"], qy * i["Scale"]
    wob = t.sin(tm * 0.9 + qx * 2.1) * 0.012
    c1 = t.img("caustic", t.xyz(u * 1.02 + tm * 0.021, v * 1.02 + tm * 0.013 + wob, 0), interp="Cubic")
    c2 = t.img("caustic", t.xyz(v * 0.93 - tm * 0.017 + 0.37 + wob, u * 0.93 + tm * 0.019 + 0.11, 0), interp="Cubic")
    f = t.min(c1.r * 0.75 + c1.g * 0.35, c2.r * 0.75 + c2.g * 0.35)
    net = t.sat((f - 0.035) * 3.4) ** 1.25
    t.set(o.inputs["Fac"], net)
    soft = t.sat((t.min(c1.b, c2.b) - 0.16) * 2.2)
    up = t.lerp(t.sat(dz * 0.8), net, soft)                 # the pattern softens as it travels
    rq = t.length(t.xyz(qx, qy, 0))
    pond = (1.0 - t.step(rq, POND_R - 0.25, POND_R)) * t.step(rq, 0.45, 0.75)
    lam = t.sat(t.dot(i["Normal"], (hx * math.cos(e), hy * math.cos(e), -math.sin(e))) * 1.15)
    t.set(o.inputs["Reflected"], up * pond * lam * t.step(dz, -0.005, 0.015) * t.exp(t.max(dz, 0.0) * -0.40))
    t.layout()
    return ng


def caustics(t, scale=1.0, pos=None, out=0, nrm=None):
    n = t.group(bpy.data.node_groups["GH Caustics"], Position=pos or t.pos, Normal=nrm or t.nrm, Scale=scale)
    return t.out(n, out)


def build_reflections():
    """What old glazing mirrors, worked out from the direction instead of a blurry probe.

    Outdoors  the evening sky with a few wisps, a dark line of trees and the lawn
    Dome      the same sky chopped up by the iron lattice, for bell glasses and jars inside the hall"""
    ng, t, i, o = new_group("GH Reflections", inputs=[("Direction", "Vector", (0, 0, 1))], outputs=[("Outdoors", "Color"), ("Dome", "Color")])
    d = t.norm(i["Direction"])
    h = d.z
    sky = t.out(t.group(bpy.data.node_groups["GH Sky Gradient"], Direction=d), 0)
    inv = 1.0 / (t.max(h, 0.0) + 0.16)
    w = t.img("clouds", t.xyz(d.x * inv * 0.21 + 0.13, d.y * inv * 0.21 + 0.42, 0)).r
    side = t.step(t.dot(d, tuple(SKY_SUN)), 0.0, 0.95)
    sky2 = t.mix(t.step(w, 0.30, 0.95) * 0.55, sky, t.mix(side, (0.50, 0.29, 0.36), (1.5, 0.70, 0.24)))
    az = t.math("ARCTAN2", d.x, d.y)
    edge = t.noise(None, 1.0, 3.0, 0.6, w=az * 9.0, dims="1D") * 0.16 + 0.01
    trees = t.mix(t.step(h, -0.05, -0.01), (0.075, 0.090, 0.026), (0.040, 0.048, 0.030))
    out = t.mix(t.step(h, edge - 0.02, edge + 0.02), trees, sky2)
    t.set(o.inputs["Outdoors"], out)
    el = t.math("ARCSINE", h)
    fa, fe = t.abs(t.frac(az * (24 / (2 * math.pi))) - 0.5), t.abs(t.frac(el * (7 / (math.pi / 2))) - 0.5)
    bars = t.max(t.step(fa, 0.415, 0.465), t.step(fe, 0.435, 0.475))
    inside = t.mix(t.step(h, -0.30, 0.25), (0.050, 0.036, 0.020), (0.20, 0.135, 0.085))
    t.set(o.inputs["Dome"], t.mix(t.step(h, 0.18, 0.40), inside, sky * (1.0 - bars * 0.82)))
    t.layout()
    return ng


def mirrored(t, which=0, normal=None):
    """Colour seen by the mirror ray: 0 garden and sky, 1 the dome from inside."""
    r = t.vmath("REFLECT", t.scale(t.incoming, -1.0), normal or t.nrm)
    return t.out(t.group(bpy.data.node_groups["GH Reflections"], Direction=r), which)


def build_flicker():
    """Fire-like flicker around 1.0; Seed offsets each lamp."""
    ng, t, i, o = new_group("GH Flicker", inputs=[("Seed", "Float", 0.0), ("Amount", "Float", 0.2), ("Speed", "Float", 1.0)], outputs=[("Fac", "Float")])
    tm = time(t) * i["Speed"]
    a = t.noise(None, 1.0, 2.0, 0.6, w=tm * 2.3 + i["Seed"] * 37.0, dims="1D")
    b = t.noise(None, 1.0, 0.0, 0.5, w=tm * 7.1 + i["Seed"] * 91.0, dims="1D")
    t.set(o.inputs["Fac"], 1.0 + ((a - 0.5) * 1.7 + (b - 0.5) * 0.6) * i["Amount"])
    t.layout()
    return ng


def flicker(t, seed, amount=0.2, speed=1.0):
    return t.out(t.group(bpy.data.node_groups["GH Flicker"], Seed=seed, Amount=amount, Speed=speed), 0)


def load_images(cache):
    import os
    for f in sorted(os.listdir(cache)):
        if f.endswith(".png"):
            im = bpy.data.images.load(os.path.join(cache, f), check_existing=True)
            im.name = f[:-4]
            im.colorspace_settings.name = "sRGB" if f.startswith("art_") else "Non-Color"
            im.pack()
            im.filepath = im.filepath_raw = "//" + f          # packed; no path into the build machine


def build_groups():
    build_time()
    build_sky()
    build_cloud_shade()
    build_haze()
    build_caustics()
    build_reflections()
    build_flicker()
