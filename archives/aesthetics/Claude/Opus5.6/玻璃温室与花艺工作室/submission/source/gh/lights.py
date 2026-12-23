"""Sun, coloured-glass suns, light shafts, lamps, air volumes and light probes."""
import math
import re
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt
from . import core, materials as M
from .nodes import T

CARD_DIST = 17.0
CARD_SIZE = (46.0, 34.0)
CENTRE = Vector((-3.0, 0.0, 5.0))


def coll(name, parent=None):
    c = bpy.data.collections.get(name)
    if not c:
        c = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(c)
    return c


def free_coll(name, objs, state="EXCLUDE"):
    """A collection used only for light linking; not linked into the scene."""
    c = bpy.data.collections.new(name)
    for o in objs:
        c.objects.link(o)
    for co in c.collection_objects:
        co.light_linking.link_state = state
    return c


def basis(d):
    """Card axes: u to the right, v up, as seen looking along the light."""
    u = d.cross(Vector((0, 0, 1))).normalized()
    v = u.cross(d).normalized()
    return u, v


def outline(o):
    """World-space silhouette loop of a flat pane: convex hull in the pane's own plane."""
    me = o.data
    p = np.array([o.matrix_world @ v.co for v in me.vertices])
    return p


def hull2(pts):
    pts = sorted(set(map(tuple, np.round(pts, 5))))
    def half(ps):
        h = []
        for q in ps:
            while len(h) > 1 and (h[-1][0] - h[-2][0]) * (q[1] - h[-2][1]) - (h[-1][1] - h[-2][1]) * (q[0] - h[-2][0]) <= 0:
                h.pop()
            h.append(q)
        return h
    a, b = half(pts), half(pts[::-1])
    return a[:-1] + b[:-1]


def inside(poly, x, y):
    c = False
    n = len(poly)
    for i in range(n):
        (x1, y1), (x2, y2) = poly[i], poly[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def card(name, d, holes, col):
    """Opaque sheet perpendicular to the sun with holes; blocks one light only and is invisible to everything else."""
    u, v = basis(d)
    O = CENTRE + d * CARD_DIST
    W, H = CARD_SIZE[0] / 2, CARD_SIZE[1] / 2
    verts = [(-W, -H), (W, -H), (W, H), (-W, H)]
    edges = [(0, 1), (1, 2), (2, 3), (3, 0)]
    for h in holes:
        k = len(verts)
        verts += list(h)
        edges += [(k + i, k + (i + 1) % len(h)) for i in range(len(h))]
    vs, _, fs, *_ = delaunay_2d_cdt([Vector(p) for p in verts], edges, [], 1, 1e-5)
    keep = []
    for f in fs:
        cx = sum(vs[i].x for i in f) / len(f)
        cy = sum(vs[i].y for i in f) / len(f)
        if not any(inside(h, cx, cy) for h in holes):
            keep.append(list(f))
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(O + u * p.x + v * p.y) for p in vs], [], keep)
    me.materials.append(M.build("MAT_GH_Card"))
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    o.visible_camera = o.visible_diffuse = o.visible_glossy = o.visible_transmission = o.visible_volume_scatter = False
    o.hide_probe_volume = o.hide_probe_sphere = o.hide_probe_plane = True
    o.display_type = "WIRE"
    o.hide_select = True
    return o


def to_card(d, p):
    u, v = basis(d)
    O = CENTRE + d * CARD_DIST
    q = np.asarray(p, float) - np.array(O)
    return np.stack([q @ np.array(u), q @ np.array(v)], -1)


def sun(name, d, energy, color, angle, col):
    l = bpy.data.lights.new(name, "SUN")
    l.energy, l.color, l.angle = energy, color, math.radians(angle)
    l.use_shadow = True
    l.shadow_maximum_resolution = 0.004
    l.shadow_filter_radius = 1.0
    l.use_shadow_jitter = False
    o = bpy.data.objects.new(name, l)
    col.objects.link(o)
    o.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    o.location = CENTRE + d * 24.0
    return o


# where the volumetric shafts land: (x, y, z, half width, half height) in world metres
SHAFTS = [
    (0.10, -0.40, 0.33, 0.30, 0.20), (1.25, 0.72, 0.33, 0.22, 0.17), (-1.05, -1.35, 0.33, 0.20, 0.15),
    (3.55, -2.65, 0.30, 0.34, 0.26), (2.40, -4.45, 0.30, 0.24, 0.20), (5.00, -1.00, 0.40, 0.24, 0.20),
    (4.10, -4.60, 1.90, 0.32, 0.26), (5.70, -2.90, 2.70, 0.28, 0.26), (2.45, -5.70, 3.50, 0.28, 0.30), (4.65, -4.10, 4.60, 0.36, 0.30),
]


def suns(col):
    d = core.SUN_DIR
    amber = [o for o in bpy.data.objects if o.type == "MESH" and o.material_slots and o.material_slots[0].material and o.material_slots[0].material.name == "MAT_Glass_Colored_Candidate"]
    aqua = [o for o in bpy.data.objects if o.type == "MESH" and o.material_slots and o.material_slots[0].material and o.material_slots[0].material.name == "MAT_Glass_Colored_Aqua"]
    def holes(objs):
        out = []
        for o in objs:
            p = outline(o)
            c = p.mean(0)
            # only panes on the sunny side can throw colour into the hall
            if np.dot(c[:2], np.array(d)[:2]) < 0.4:
                continue
            h = hull2(to_card(d, c + (p - c) * 1.03))
            if len(h) >= 3:
                out.append(h)
        return out
    ca = card("GH_Card_Amber", d, holes(amber), col)
    cb = card("GH_Card_Aqua", d, holes(aqua), col)
    sh = []
    for x, y, z, w, h in SHAFTS:
        c = to_card(d, (x, y, z))
        sh.append([(c[0] - w, c[1] - h), (c[0] + w, c[1] - h * 0.92), (c[0] + w * 0.96, c[1] + h), (c[0] - w * 0.97, c[1] + h * 0.95)])
    cs = card("GH_Card_Shafts", d, sh, col)
    panes = amber + aqua
    # the four conifers stand exactly between the sun and the dome: they shade the garden wall, not the glasshouse
    firs = [o for o in bpy.data.objects if re.match(r"(Leaf_ConiferNeedleFans|Bark_Conifer|Leaf_Deciduous|Bark_Deciduous)", o.name)]
    inner = bpy.data.collections.new("LL_Glasshouse_Receivers")
    for n in ("10_GH_Structure", "20_Pond", "30_Floor", "40_Plants", "50_GH_Furniture", "60_Pots"):
        inner.children.link(bpy.data.collections[n])
    rooms = bpy.data.collections.new("LL_Building_Receivers")
    for n in ("10_GH_Structure", "11_GH_Glass", "20_Pond", "30_Floor", "50_GH_Furniture", "60_Pots", "90_Fixtures", "GH_Atmosphere"):
        rooms.children.link(bpy.data.collections[n])
    for c in bpy.data.collections["40_Plants"].children:
        if not c.name.startswith(("CutFlowers", "DriedFlowers")):
            rooms.children.link(c)
    for n in ("Propagation", "PropagationBottles"):
        for c in bpy.data.collections:
            if c.name == n and c.name not in rooms.children:
                rooms.children.link(c)
    atelier = bpy.data.collections.new("LL_Studio_Sun_Receivers")
    for n in ("70_WS_Structure", "80_WS_Props", "95_Glassware"):
        atelier.children.link(bpy.data.collections[n])
    for c in bpy.data.collections["40_Plants"].children:
        if c.name.startswith(("CutFlowers", "DriedFlowers")):
            atelier.children.link(c)
    garden = bpy.data.collections.new("LL_Garden_Receivers")
    for n in ("00_Exterior", "GH_Turf"):
        garden.children.link(bpy.data.collections[n])

    # one sun, two lamps: the buildings get clean lattice shadows, the garden keeps its long tree shadows
    key = sun("GH_Sun_Key", d, 12.0, core.SUN_RGB, 0.10, col)
    key.light_linking.blocker_collection = free_coll("LL_Key_Blockers", [ca, cb, cs] + firs)
    key.light_linking.receiver_collection = rooms
    key.data.volume_factor = 0.15
    kg = sun("GH_Sun_Garden", d, 9.0, core.SUN_RGB, 0.25, col)
    kg.light_linking.blocker_collection = free_coll("LL_Garden_Blockers", [ca, cb, cs])
    kg.light_linking.receiver_collection = garden
    kg.data.volume_factor = 0.0
    # the same evening light turned a little further west, so that it reaches the workbench through the studio windows
    ks = sun("GH_Sun_Studio", core.azel(-66.0, 13.0), 11.0, (1.0, 0.60, 0.27), 0.10, col)
    ks.light_linking.blocker_collection = free_coll("LL_Studio_Sun_Blockers", [ca, cb, cs] + firs)
    ks.light_linking.receiver_collection = atelier
    ks.data.volume_factor = 0.0
    sa = sun("GH_Sun_Amber", d, 11.0, (1.0, 0.42, 0.085), 0.10, col)
    sa.light_linking.blocker_collection = free_coll("LL_Amber_Blockers", panes + [cb, cs] + firs)
    sa.light_linking.receiver_collection = inner
    sb = sun("GH_Sun_Aqua", d, 6.0, (0.46, 0.82, 0.70), 0.10, col)
    sb.light_linking.blocker_collection = free_coll("LL_Aqua_Blockers", panes + [ca, cs] + firs)
    sb.light_linking.receiver_collection = inner
    ss = sun("GH_Sun_Shafts", d, 330.0, (1.0, 0.565, 0.235), 0.10, col)
    ss.light_linking.blocker_collection = free_coll("LL_Shaft_Blockers", panes + [ca, cb] + firs)
    ss.data.diffuse_factor = ss.data.specular_factor = ss.data.transmission_factor = 0.0
    ss.data.volume_factor = 1.0
    sa.data.volume_factor = sb.data.volume_factor = 0.5
    return key, sa, sb, ss


def lamp(name, loc, watt, color, radius, col, kind="POINT", dist=None, receivers=None, shadow=False, flick=0.0, seed=0.0, **kw):
    l = bpy.data.lights.new(name, kind)
    l.energy, l.color = watt, color
    l.shadow_soft_size = radius
    l.use_shadow = shadow
    l.specular_factor = 0.06            # the lit glass itself supplies most of the reflection
    if dist:
        l.use_custom_distance = True
        l.cutoff_distance = dist
    for k, v in kw.items():
        setattr(l, k, v)
    o = bpy.data.objects.new(name, l)
    o.location = loc
    col.objects.link(o)
    if receivers:
        o.light_linking.receiver_collection = receivers
    if flick:
        l.keyframe_insert("energy", frame=1)
        fc = [f for f in core.fcurves(l) if f.data_path == "energy"][0]
        for scale, stren, ph in ((3.4, 1.15, 13.1), (9.5, 0.9, 71.7)):
            m = fc.modifiers.new("NOISE")
            m.blend_type = "ADD"
            m.scale, m.strength, m.phase, m.depth = scale, watt * flick * stren, ph + seed * 41.0, 1
            m.offset = seed * 17.0
    return o


W1, W2, W3 = (1.0, 0.50, 0.185), (1.0, 0.44, 0.135), (1.0, 0.55, 0.235)      # filament, flame, desk lamp


def lamps(col):
    em = {o.name: o for o in bpy.data.objects if o.name.endswith("_Emitter")}
    ctr = lambda o: o.matrix_world @ (sum((Vector(c) for c in o.bound_box), Vector()) / 8)
    studio = bpy.data.collections.new("LL_Studio_Receivers")
    for n in ("70_WS_Structure", "80_WS_Props"):
        studio.children.link(bpy.data.collections[n])
    for n in ("CutFlowers", "DriedFlowers", "95_Glassware", "90_Fixtures"):
        for c in bpy.data.collections:
            if c.name == n or c.name.endswith(n):
                studio.children.link(c) if c.name not in studio.children else None
    out = {}
    i = 0
    for n, o in sorted(em.items()):
        p = ctr(o)
        i += 1
        s = i * 0.37
        if "DomeLantern" in n:
            r = lamp("GH_" + n[5:-8], p, 12.0, W2, 0.07, col, dist=5.5, flick=0.10, seed=s)
        elif "WalkLantern" in n:
            r = lamp("GH_" + n[5:-8], p, 17.0, W1, 0.06, col, dist=5.5, flick=0.03, seed=s)
        elif "TeaLantern" in n:
            r = lamp("GH_" + n[5:-8], p, 17.0, W1, 0.06, col, dist=5.0, flick=0.03, seed=s)
        elif "HandLantern" in n:
            r = lamp("GH_" + n[5:-8], p, 8.0, W2, 0.04, col, dist=3.5, flick=0.12, seed=s)
        elif "PorchLantern" in n:
            r = lamp("GH_" + n[5:-8], p, 22.0, W2, 0.08, col, dist=6.0, flick=0.08, seed=s)
        elif "StreetLantern" in n:
            r = lamp("GH_" + n[5:-8], p, 30.0, W1, 0.07, col, dist=9.0, flick=0.02, seed=s)
        elif "Brazier" in n:
            r = lamp("GH_Brazier", p + Vector((0, 0, 0.16)), 26.0, (1.0, 0.34, 0.075), 0.14, col, dist=5.0, flick=0.16, seed=s)
        elif "Stove" in n:
            r = lamp("GH_Stove", p + Vector((0.0, 0.30, 0.06)), 26.0, (1.0, 0.30, 0.055), 0.10, col, dist=5.0, flick=0.18, seed=s, receivers=studio)
        elif "Pendant" in n:
            r = lamp("GH_" + n[5:-8], p, 62.0, W1, 0.055, col, "SPOT", dist=8.0, receivers=studio, shadow=True, flick=0.015, seed=s, spot_size=math.radians(152), spot_blend=0.65)
            lamp("GH_" + n[5:-8] + "_Glow", p + Vector((0, 0, 0.05)), 9.0, W1, 0.10, col, dist=6.0, receivers=studio)
        elif "DeskLamp" in n:
            r = lamp("GH_" + n[5:-8], p, 12.0, W3, 0.06, col, dist=4.0, receivers=studio, flick=0.02, seed=s)
        elif "Sconce" in n:
            r = lamp("GH_" + n[5:-8], p, 15.0, W3, 0.08, col, dist=5.0, receivers=studio, flick=0.02, seed=s)
        elif "Candlestick" in n:
            r = lamp("GH_" + n[5:-8], p, 3.4, W2, 0.02, col, dist=3.0, receivers=studio, flick=0.16, seed=s)
        else:
            raise RuntimeError(n)
        out[n] = r
    return out


# ------------------------------------------------------------------ air
def _revolve(name, prof, seg, col):
    vs, fs = [], []
    for r, z in prof:
        for k in range(seg):
            a = 2 * math.pi * (k + 0.5) / seg
            vs.append((r * math.sin(a), r * math.cos(a), z))
    n = len(prof)
    for i in range(n - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            fs.append((i * seg + k, i * seg + k2, (i + 1) * seg + k2, (i + 1) * seg + k))
    fs.append(tuple(range(seg)))
    fs.append(tuple(reversed(range((n - 1) * seg, n * seg))))
    me = bpy.data.meshes.new(name)
    me.from_pydata(vs, [], fs)
    me.validate()
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    return o


def _air(name, density, aniso, color, noise_amt, emission=None):
    m = bpy.data.materials.new(name)
    t = T(m.node_tree)
    tm = core.time(t)
    p = t.pos
    a = t.noise(t.xyz(p.x * 0.42 + tm * 0.035, p.y * 0.42 - tm * 0.022, p.z * 0.62 - tm * 0.018), 1.0, 2.0, 0.55)
    k = 1.0 + (a - 0.5) * 2.0 * noise_amt
    low = 1.0 + (1.0 - t.step(p.z, 0.0, 2.2)) * 0.45
    n = t.new("ShaderNodeVolumePrincipled")
    t.set(n.inputs["Color"], color)
    t.set(n.inputs["Density"], k * low * density)
    t.set(n.inputs["Anisotropy"], aniso)
    if emission:
        t.set(n.inputs["Emission Color"], emission[0])
        t.set(n.inputs["Emission Strength"], emission[1])
    t.output(volume=t.out(n))
    t.layout()
    m["gh_built"] = True
    return m


def air(col):
    hall = _revolve("GH_Air_Hall", [(6.72, 0.02), (6.72, 4.6), (6.55, 5.6), (6.05, 6.8), (5.2, 8.0), (4.0, 9.1), (2.4, 10.1), (1.4, 10.5)], 12, col)
    hall.data.materials.append(_air("MAT_Air_Hall", 0.0065, 0.45, (1.0, 0.96, 0.90), 0.6))
    me = bpy.data.meshes.new("GH_Air_Studio")
    x0, x1, y0, y1, z0, z1, zr = -15.6, -7.25, -3.7, 3.7, 0.02, 3.2, 5.1
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), (x0, 0, zr), (x1, 0, zr)]
    f = [(0, 3, 2, 1), (0, 1, 5, 4), (3, 7, 6, 2), (0, 4, 8, 7, 3), (1, 2, 6, 9, 5), (4, 5, 9, 8), (7, 8, 9, 6)]
    me.from_pydata(v, [], f)
    st = bpy.data.objects.new("GH_Air_Studio", me)
    col.objects.link(st)
    me.materials.append(_air("MAT_Air_Studio", 0.012, 0.35, (1.0, 0.92, 0.82), 0.4))
    for o in (hall, st):
        o.display_type = "WIRE"
        o.hide_select = True
        o.hide_probe_volume = o.hide_probe_sphere = o.hide_probe_plane = True
        o.visible_shadow = False
    return hall, st


# ------------------------------------------------------------------ probes
def probes(col):
    def vol(name, loc, half, res, **kw):
        p = bpy.data.lightprobes.new(name, "VOLUME")
        p.resolution_x, p.resolution_y, p.resolution_z = res
        for k, v in kw.items():
            setattr(p, k, v)
        o = bpy.data.objects.new(name, p)
        col.objects.link(o)
        o.location, o.scale = loc, half
        return o
    base = dict(bake_samples=512, capture_world=True, capture_indirect=True, capture_emission=False, surfel_density=8, clamp_direct=0.0, clamp_indirect=6.0)
    vs = [
        vol("GH_Probe_Hall", (0, -0.55, 5.6), (7.4, 8.4, 6.0), (13, 14, 10), **base),
        vol("GH_Probe_Studio", (-11.45, 0, 2.7), (4.55, 4.1, 2.85), (13, 11, 8), **base),
        vol("GH_Probe_Garden", (0, -8, 6.5), (36, 34, 8.5), (12, 11, 4), **dict(base, surfel_density=2)),
    ]
    pl = bpy.data.lightprobes.new("GH_Probe_Pond", "PLANE")
    o = bpy.data.objects.new("GH_Probe_Pond", pl)
    col.objects.link(o)
    o.location, o.scale = (0, 0, 0.3305), (2.3, 2.3, 1.0)
    pl.influence_distance = 0.25
    pl.clip_start = 0.02
    def sph(name, loc, r):
        s = bpy.data.lightprobes.new(name, "SPHERE")
        s.influence_type = "ELIPSOID"
        s.influence_distance = r
        s.clip_start = 0.12
        q = bpy.data.objects.new(name, s)
        col.objects.link(q)
        q.location = loc
        return q
    sp = [sph("GH_Refl_Hall", (0.4, -1.2, 2.6), 7.2), sph("GH_Refl_Studio", (-11.2, -0.9, 1.75), 4.6)]
    return vs, o, sp


# reflections only need the big shapes: everything small or hidden is left out of the probe views to keep frames fast
PLANE_KEEP = re.compile(r"Copper_|Iron_(Column|FanArch|Spandrel|Ring|Dome|Lantern|Sash|Fleur|Crest|Basket|Tea|Walk|Porch|Street|DoorJamb|Transom)|Glass_(Dome|Fan|Walk|Tea|Porch|DomeLantern)|Lamp_|Leaf_(FountainFrond|PendantFrond|SpearFrond|Kentia|Hosta|Hydrangea|Geranium|Deciduous|Conifer|LilyPad)|"
                        r"Bark_|Petal_(Hydrangea|Lily|Phal|Geranium)|Stem_(Kentia|Hydrangea)|Stone_(Coping|Island)|Pot_(GlazedPalmUrn|Terracotta|UrnRaised)|Brick_(Dwarf|GardenWall|GardenPier)|CastIron_(Staging|Salon)|Wood_(Furniture_Staging|DoorStile|DoorRail|PassageArch)|"
                        r"Moss_(Basket|Cushion|Coping)|Lawn_|Hedge_Boxwood|Plaster_(Wall_East|Gable_East|Arch)|Floor_(Curb|Flag)|Water_(Stream|Splash|Fountain)|Brazier_|Soil_Bed|GH_")
SPHERE_DROP = re.compile(r"Leaf_Ivy|Pebble_|Moss_Floor|Tile_PlainClay|Brick_(Garden|Dado|Quoin|Reveal|Soldier)|Gravel_|Twine_|Galvanized_Plug|Paper_WS_FieldGuideEtch|Iron_(Gate|Basket|DomeLantern_\w+_Link)|Copper_Rose|Coir_|Tile_PorchDiamond|Stem_|Petal_(Geranium|Lily|Phal)|Bark_|Leaf_(Decid|Conifer|Fallen|Lavender|Rack)|"
                         r"Flower_|Wood_TileBatten|Pot_UrnRaised|Copper_(Lion|Pineapple|Acanthus)|CastIron_(Orchid|Salon)|Grate_|Hedge_|Stone_(Drive|Wall|Pier)")


def probe_flags():
    for o in bpy.data.objects:
        if o.type == "MESH":
            if not PLANE_KEEP.match(o.name):
                o.hide_probe_plane = True
            if SPHERE_DROP.match(o.name):
                o.hide_probe_sphere = True


def glass_flags():
    """Clear panes let the sun through; coloured panes stop the white sun so their own suns can replace it."""
    for o in bpy.data.objects:
        if o.type != "MESH" or not o.material_slots:
            continue
        ms = {s.material.name for s in o.material_slots if s.material}
        if ms & {"MAT_Glass_Pane", "MAT_Glass_Pane_Studio", "MAT_Glass_Door"}:
            o.visible_shadow = False
        if any(m.startswith("MAT_Glass") and not m.endswith("Vessel") for m in ms):
            o.hide_probe_volume = True
        if any(m.startswith(("MAT_Glass_Vessel", "MAT_Glass_Cloche", "MAT_Glass_Bottle", "MAT_Water_Stream", "MAT_Water_Splash", "MAT_Lamp_Shade", "MAT_Lamp_Opal", "MAT_Emitter_Bulb", "MAT_Emitter_Flame")) for m in ms):
            o.visible_shadow = False
            o.hide_probe_volume = True
        if ms & {"MAT_Water"}:
            o.visible_shadow = False
            o.hide_probe_plane = True


def bake(vols):
    import time
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for v in vols:
        v.select_set(True)
    bpy.context.view_layer.objects.active = vols[0]
    t = time.time()
    r = bpy.ops.object.lightprobe_cache_bake("EXEC_DEFAULT", subset="ALL")
    print("BAKE", r, round(time.time() - t, 1), "s", flush=True)


def build():
    c = coll("GH_Lighting")
    coll("GH_Turf", coll("GH_Atmosphere"))
    glass_flags()
    probe_flags()
    suns(coll("GH_Suns", c))
    L = lamps(coll("GH_Lamps", c))
    air(coll("GH_Air", c))
    P = probes(coll("GH_Probes", c))
    return L, P
