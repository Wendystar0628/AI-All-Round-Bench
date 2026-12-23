"""Living details added on top of the white-box: dust, steam, fire, falling and fallen petals, dew, moss pile, turf, chimney smoke."""
import math
import re
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
from . import core, lights, materials as M

FPS = core.FPS


# ------------------------------------------------------------------ helpers
def mesh(name, V, F, mat, uv=None, attrs=None, smooth=True):
    """V (n,3); F (m,k) with constant k; uv (n,2) per vertex; attrs {name: per-vertex floats}."""
    V, F = np.asarray(V, np.float32), np.asarray(F, np.int32)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(V))
    me.vertices.foreach_set("co", V.ravel())
    k = F.shape[1]
    me.loops.add(F.size)
    me.loops.foreach_set("vertex_index", F.ravel())
    me.polygons.add(len(F))
    me.polygons.foreach_set("loop_start", np.arange(0, F.size, k, dtype=np.int32))
    if uv is not None:
        lay = me.uv_layers.new(name="UVMap")
        lay.data.foreach_set("uv", np.asarray(uv, np.float32)[F.ravel()].ravel())
    for n, a in (attrs or {}).items():
        at = me.attributes.new(n, "FLOAT", "POINT")
        at.data.foreach_set("value", np.asarray(a, np.float32))
    me.update(calc_edges=True)
    me.validate()
    if smooth:
        me.polygons.foreach_set("use_smooth", np.ones(len(F), bool))
    me.materials.append(M.build(mat))
    return me


def put(name, me, col, loc=(0, 0, 0), rot=None, scale=None, shadow=True, probes=False):
    o = bpy.data.objects.new(name, me)
    o.location = loc
    if rot is not None:
        o.rotation_euler = rot
    if scale is not None:
        o.scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    col.objects.link(o)
    o.visible_shadow = shadow
    if not probes:
        o.hide_probe_volume = o.hide_probe_sphere = o.hide_probe_plane = True
    return o


def grid(nu, nv):
    """Unit grid u,v in 0..1 with quad faces."""
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1))
    i = np.arange((nu + 1) * nv).reshape(nv, nu + 1)[:, :-1].ravel()
    return u.ravel(), v.ravel(), np.stack([i, i + 1, i + nu + 2, i + nu + 1], 1)


class Ground:
    """Vertical ray casts on the unmodified scene."""

    def __init__(self):
        self.dg = bpy.context.evaluated_depsgraph_get()
        self.sc = bpy.context.scene

    def __call__(self, x, y, z=3.0, skip=None):
        p = Vector((x, y, z))
        for _ in range(12):
            ok, loc, n, _i, o, _m = self.sc.ray_cast(self.dg, p, Vector((0, 0, -1)))
            if not ok:
                return None
            if skip and skip.match(o.name):
                p = loc - Vector((0, 0, 1e-3))
                continue
            return loc, n, o
        return None


# ------------------------------------------------------------------ dust in the shafts
def dust(col):
    rng = np.random.default_rng(5)
    d = np.array(core.SUN_DIR)
    u, v = (np.array(a) for a in lights.basis(core.SUN_DIR))
    P, S = [], []
    for x, y, z, w, h in lights.SHAFTS:
        n = int(430 * (w * h / 0.08) ** 0.5)
        s = rng.uniform(0.0, 11.5, n)
        q = np.array((x, y, z)) + d * s[:, None] + u * rng.uniform(-w, w, n)[:, None] * 1.5 + v * rng.uniform(-h, h, n)[:, None] * 1.6
        q = q[(np.hypot(q[:, 0], q[:, 1]) < 6.5) & (q[:, 2] > 0.1) & (q[:, 2] < 9.0)]
        P.append(q)
    P = np.concatenate(P)
    S = 0.0008 + 0.0017 * rng.random(len(P)) ** 2.6
    me = bpy.data.meshes.new("GH_Dust")
    me.from_pydata(P.tolist(), [], [])
    for n, a in (("size", S), ("tw", rng.random(len(P)))):
        at = me.attributes.new(n, "FLOAT", "POINT")
        at.data.foreach_set("value", a.astype(np.float32))
    o = put("GH_Dust", me, col, shadow=False)

    ng = bpy.data.node_groups.new("GH Dust Drift", "GeometryNodeTree")
    ng.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    N, L = ng.nodes, ng.links.new
    def new(t, **k):
        n = N.new(t)
        for a, b in k.items():
            setattr(n, a, b)
        return n
    def m(op, a, b=None, c=None):
        n = new("ShaderNodeMath", operation=op)
        for i, x in enumerate((a, b, c)):
            if x is None:
                continue
            if isinstance(x, (int, float)):
                n.inputs[i].default_value = x
            else:
                L(x, n.inputs[i])
        return n.outputs[0]
    def vm(op, a, b=None, scale=None):
        n = new("ShaderNodeVectorMath", operation=op)
        for i, x in enumerate((a, b)):
            if x is None:
                continue
            if isinstance(x, tuple):
                n.inputs[i].default_value = x
            else:
                L(x, n.inputs[i])
        if scale is not None:
            if isinstance(scale, (int, float)):
                n.inputs["Scale"].default_value = scale
            else:
                L(scale, n.inputs["Scale"])
        return n.outputs["Value"] if op in ("DOT_PRODUCT", "LENGTH") else n.outputs["Vector"]
    gi, go = new("NodeGroupInput"), new("NodeGroupOutput")
    tm = new("GeometryNodeInputSceneTime").outputs["Seconds"]
    pos = new("GeometryNodeInputPosition").outputs[0]
    idx = new("GeometryNodeInputIndex").outputs[0]
    ph = new("ShaderNodeTexNoise", noise_dimensions="4D")
    L(vm("ADD", vm("SCALE", pos, scale=0.55), vm("SCALE", (0.37, 0.71, 0.13), scale=m("MULTIPLY", idx, 0.013))), ph.inputs["Vector"])
    L(m("MULTIPLY", tm, 0.085), ph.inputs["W"])
    ph.inputs["Scale"].default_value = 1.0
    ph.inputs["Detail"].default_value = 1.0
    off = vm("SCALE", vm("SUBTRACT", ph.outputs["Color"], (0.5, 0.5, 0.47)), scale=1.5)
    sp = new("GeometryNodeSetPosition")
    L(gi.outputs[0], sp.inputs["Geometry"])
    L(off, sp.inputs["Offset"])
    # brightness = soft membership of the nearest shaft
    p2 = new("GeometryNodeInputPosition").outputs[0]
    acc = None
    for x, y, z, w, h in lights.SHAFTS:
        rel = vm("SUBTRACT", p2, (x, y, z))
        a = m("ABSOLUTE", vm("DOT_PRODUCT", rel, tuple(u)))
        b = m("ABSOLUTE", vm("DOT_PRODUCT", rel, tuple(v)))
        k = m("MAXIMUM", m("DIVIDE", a, w), m("DIVIDE", b, h))
        r = new("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        L(k, r.inputs[0])
        r.inputs[1].default_value, r.inputs[2].default_value, r.inputs[3].default_value, r.inputs[4].default_value = 1.12, 0.86, 0.0, 1.0
        acc = r.outputs[0] if acc is None else m("MAXIMUM", acc, r.outputs[0])
    st = new("GeometryNodeStoreNamedAttribute", data_type="FLOAT", domain="POINT")
    L(sp.outputs[0], st.inputs["Geometry"])
    st.inputs["Name"].default_value = "lit"
    L(acc, st.inputs["Value"])
    size = new("GeometryNodeInputNamedAttribute", data_type="FLOAT")
    size.inputs["Name"].default_value = "size"
    lit = new("GeometryNodeInputNamedAttribute", data_type="FLOAT")
    lit.inputs["Name"].default_value = "lit"
    ico = new("GeometryNodeMeshIcoSphere")
    ico.inputs["Radius"].default_value = 1.0
    ico.inputs["Subdivisions"].default_value = 1
    inst = new("GeometryNodeInstanceOnPoints")
    L(st.outputs[0], inst.inputs["Points"])
    L(ico.outputs[0], inst.inputs["Instance"])
    L(m("MULTIPLY", size.outputs[0], lit.outputs[0]), inst.inputs["Scale"])
    re_ = new("GeometryNodeRealizeInstances")
    L(inst.outputs[0], re_.inputs[0])
    sm = new("GeometryNodeSetMaterial")
    sm.inputs["Material"].default_value = M.build("MAT_Dust")
    L(re_.outputs[0], sm.inputs["Geometry"])
    L(sm.outputs[0], go.inputs[0])
    mod = o.modifiers.new("Drift", "NODES")
    mod.node_group = ng
    me.materials.append(M.build("MAT_Dust"))
    return o


# ------------------------------------------------------------------ steam, smoke, fire
def ribbon(name, w0, w1, h, mat, col, loc, rotz=0.0, lean=(0.0, 0.0), nu=6, nv=18, bow=0.0):
    u, v, F = grid(nu, nv)
    w = w0 + (w1 - w0) * v
    x = (u - 0.5) * w + lean[0] * v ** 1.4
    y = bow * np.sin(v * math.pi) + lean[1] * v ** 1.4
    me = mesh(name, np.stack([x, y, v * h], 1), F, mat, np.stack([u, v], 1))
    return put(name, me, col, loc, (0, 0, rotz), shadow=False)


def tongues(name, n, rad, w, h, seed, col, loc, depth=1.0):
    rng = np.random.default_rng(seed)
    VV, FF, UU, II = [], [], [], []
    k = 0
    for i in range(n):
        u, v, F = grid(5, 9)
        a = 2 * math.pi * (i + rng.uniform(-0.3, 0.3)) / n
        r = rad * rng.uniform(0.15, 1.0)
        ww, hh = w * rng.uniform(0.75, 1.25), h * rng.uniform(0.70, 1.15) * (1.15 - 0.45 * r / rad)
        face = rng.uniform(0, math.pi)
        x = (u - 0.5) * ww * (1 - 0.30 * v)
        c, s = math.cos(face), math.sin(face)
        bend = 0.12 * h * v ** 2 * rng.uniform(-1, 1)
        X = r * math.cos(a) * (1 - 0.35 * v) + x * c - bend * s
        Y = (r * math.sin(a) * (1 - 0.35 * v) + x * s + bend * c) * depth
        VV.append(np.stack([X, Y, v * hh], 1))
        FF.append(F + k)
        UU.append(np.stack([u, v], 1))
        II.append(np.full(len(u), (i + 0.5) / n))
        k += len(u)
    me = mesh(name, np.concatenate(VV), np.concatenate(FF), "MAT_Emitter_Fire", np.concatenate(UU), {"isl": np.concatenate(II)})
    return put(name, me, col, loc, shadow=False)


# ------------------------------------------------------------------ petals
def petal_mesh(name, L, W, cup, curl, mat):
    u, v, F = grid(6, 8)
    s = (u - 0.5) * 2
    prof = np.sin(np.pi * np.clip(v, 0, 1) ** 0.72) ** 0.62 * (1 - 0.10 * (v > 0.94))
    x = s * W * 0.5 * np.maximum(prof, 0.10)
    z = cup * (s ** 2) * W * prof + curl * L * (v - 0.35) ** 2
    return mesh(name, np.stack([x, (v - 0.5) * L, z], 1), F, mat, np.stack([u, v], 1))


def fallen(col, g):
    """Petals and leaves already lying about, each dropped on to whatever is below it."""
    rng = np.random.default_rng(12)
    kinds = {}
    for key, mat, L, W in (("rose", "MAT_Petal_Fallen", 0.030, 0.027), ("ger", "MAT_Petal_Geranium", 0.014, 0.012), ("gerp", "MAT_Petal_Geranium_Pink", 0.014, 0.012), ("hyd", "MAT_Petal_Hydrangea", 0.015, 0.014)):
        kinds[key] = [petal_mesh(f"GH_Petal_{key}_{i}", L * k, W * k, c, q, mat) for i, (k, c, q) in enumerate(((1.0, 0.22, 0.5), (0.86, 0.34, 0.9), (1.12, 0.14, -0.35)))]
    n = [0]
    skip = re.compile(r"Leaf_|Petal_|Stem_|Glass_|GH_|Water_|Flower_|Iron_Basket|Moss_Basket")
    def drop(x, y, z, kind, sk=skip):
        r = g(x, y, z, sk)
        if not r:
            return
        loc, nr, o = r
        if nr.z < 0.6:
            return
        q = nr.to_track_quat("Z", "Y").to_matrix() @ Matrix.Rotation(rng.uniform(0, 6.28), 3, "Z") @ Euler((rng.normal(0, 0.18), rng.normal(0, 0.18), 0)).to_matrix()
        me = kinds[kind][rng.integers(3)]
        n[0] += 1
        put(f"GH_FallenPetal_{n[0]:03d}", me, col, loc + nr * 0.0025, q.to_euler(), rng.uniform(0.85, 1.2), shadow=False)
    for o in list(bpy.data.objects):
        k = None
        if o.name.startswith("Petal_HydrangeaMophead") and rng.random() < 0.55:
            k, cnt, sp = "hyd", 2, 0.30
        elif o.name.startswith("Petal_GeraniumFloret") and rng.random() < 0.085:
            k, cnt, sp = ("ger" if "Pink" not in o.material_slots[0].material.name else "gerp"), 2, 0.24
        elif re.match(r"Stem_(BenchBouquet|VaseBouquet|TeaVase)", o.name) and rng.random() < 0.55:
            k, cnt, sp = "rose", 1, 0.26
        elif re.match(r"Stem_(Bucket|FloorBasket)", o.name) and rng.random() < 0.18:
            k, cnt, sp = "rose", 1, 0.35
        if k:
            p = o.matrix_world.translation
            for _ in range(cnt):
                drop(p.x + rng.normal(0, sp), p.y + rng.normal(0, sp), p.z + 0.03, k)
    # a few on the water and the coping, a loose trail on the paving
    for x, y in ((0.62, -1.62), (-0.98, -1.52), (1.45, -0.62), (-1.62, 0.35), (0.25, 1.75), (-0.35, -1.95), (1.12, 1.35)):
        n[0] += 1
        put(f"GH_FallenPetal_{n[0]:03d}", kinds["rose"][n[0] % 3], col, (x, y, 0.3335), (rng.normal(0, 0.06), rng.normal(0, 0.06), rng.uniform(0, 6.28)), 1.0, shadow=False)
    for _ in range(26):
        a, r = rng.uniform(0, 6.28), rng.uniform(2.3, 4.3)
        drop(r * math.cos(a), r * math.sin(a), 1.2, "rose" if rng.random() < 0.7 else "hyd")
    return kinds, n[0]


# start xyz, drift xy, landing z, first frame, last frame, sway, seed
FALLS = [
    ((-1.35, -3.35, 2.75), (0.35, -0.18), 0.012, 196, 306, 0.16, 1), ((1.55, -2.95, 2.30), (-0.25, 0.30), 0.460, 236, 312, 0.13, 2),
    ((-0.55, -1.30, 1.75), (0.30, -0.20), 0.334, 340, 414, 0.12, 3), ((1.15, -0.55, 2.10), (-0.22, -0.32), 0.334, 392, 470, 0.13, 4),
    ((4.55, 0.55, 1.75), (-0.30, 0.15), 0.012, 650, 726, 0.11, 5), ((4.35, -0.55, 2.05), (-0.22, 0.22), 0.012, 696, 780, 0.12, 6),
    ((0.40, 5.55, 1.55), (-0.18, -0.12), 0.754, 800, 850, 0.08, 7), ((-10.60, 0.32, 1.42), (-0.16, -0.10), 0.925, 1214, 1240, 0.05, 8),
    ((-10.05, -0.06, 1.40), (-0.14, 0.06), 0.925, 1268, 1292, 0.05, 9),
]


def falling(col, kinds):
    """Key-framed petals: they swing from side to side as they sink and then lie still."""
    out = []
    for i, (p, dr, zl, f0, f1, sway, seed) in enumerate(FALLS):
        me = kinds["rose"][i % 3]
        o = put(f"GH_FallingPetal_{i + 1:02d}", me, col, p, shadow=False)
        o.rotation_mode = "XYZ"
        rng = np.random.default_rng(seed)
        ph, w = rng.uniform(0, 6.28, 3), rng.uniform(0.85, 1.15)
        T = (f1 - f0) / FPS
        for f in range(f0, f1 + 1, 2):
            t = (f - f0) / FPS
            k = t / T
            a = 2 * math.pi * 0.72 * w * t + ph[0]
            soft = 1.0 - max(0.0, (k - 0.86) / 0.14) ** 2
            x = p[0] + dr[0] * k + sway * (math.sin(a) - math.sin(ph[0])) * soft
            y = p[1] + dr[1] * k + sway * 0.7 * (math.cos(a * 0.83 + ph[1]) - math.cos(ph[1])) * soft
            z = p[2] + (zl - p[2]) * k + 0.030 * math.sin(2 * a) * soft * min(1.0, k * 5)
            o.location = (x, y, max(z, zl))
            o.rotation_euler = (0.75 * math.cos(a) * soft + 0.05, 0.60 * math.sin(a + 0.7) * soft + 0.04, ph[2] + 1.3 * t * w * soft)
            o.keyframe_insert("location", frame=f)
            o.keyframe_insert("rotation_euler", frame=f)
        for fr, hid in ((1, True), (f0 - 1, True), (f0, False)):
            o.hide_render = hid
            o.keyframe_insert("hide_render", frame=fr)
        for fc in core.fcurves(o):
            if fc.data_path == "hide_render":
                for q in fc.keyframe_points:
                    q.interpolation = "CONSTANT"
        out.append(o)
    return out


# ------------------------------------------------------------------ dew and moss
def surface_points(o, n, rng, up=0.6):
    """Random points on the upward faces of an object, in world space: position, normal."""
    me = o.data
    me.calc_loop_triangles()
    tr = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get("vertices", tr)
    tr = tr.reshape(-1, 3)
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    W = np.array(o.matrix_world)
    co = co.reshape(-1, 3) @ W[:3, :3].T + W[:3, 3]
    a, b, c = co[tr[:, 0]], co[tr[:, 1]], co[tr[:, 2]]
    nr = np.cross(b - a, c - a)
    ar = np.linalg.norm(nr, axis=1) + 1e-12
    nr = nr / ar[:, None]
    w = ar * (nr[:, 2] > up)
    if w.sum() <= 0:
        return np.zeros((0, 3)), np.zeros((0, 3))
    i = rng.choice(len(tr), n, p=w / w.sum())
    r1, r2 = np.sqrt(rng.random(n)), rng.random(n)
    P = a[i] * (1 - r1)[:, None] + b[i] * (r1 * (1 - r2))[:, None] + c[i] * (r1 * r2)[:, None]
    return P, nr[i]


def dew(col):
    rng = np.random.default_rng(21)
    P, N, R = [], [], []
    for o in bpy.data.objects:
        if o.name.startswith("Leaf_LilyPad"):
            k = rng.integers(9, 22)
            p, n = surface_points(o, k, rng, 0.8)
            P.append(p), N.append(n), R.append(0.0011 + 0.0042 * rng.random(len(p)) ** 2.6)
        elif o.name.startswith("Petal_Lily_F") and rng.random() < 0.35:
            p, n = surface_points(o, 2, rng, 0.3)
            P.append(p), N.append(n), R.append(0.0008 + 0.0010 * rng.random(len(p)))
        elif o.name.startswith("Leaf_HostaClump") and rng.random() < 0.22:
            p, n = surface_points(o, 4, rng, 0.5)
            P.append(p), N.append(n), R.append(0.0010 + 0.0018 * rng.random(len(p)) ** 2)
        elif o.name.startswith("Leaf_Seedling_"):
            p, n = surface_points(o, 3, rng, 0.5)
            P.append(p), N.append(n), R.append(0.0005 + 0.0008 * rng.random(len(p)) ** 2)
    P, N, R = np.concatenate(P), np.concatenate(N), np.concatenate(R)
    # one flattened dome per bead
    nu, nv = 10, 4
    th = np.linspace(0, 2 * math.pi, nu, endpoint=False)
    V, F = [(0, 0, 1.0)], []
    for j in range(1, nv + 1):
        e = j / nv * math.pi / 2
        V += [(math.sin(e) * math.cos(a), math.sin(e) * math.sin(a), math.cos(e)) for a in th]
    V = np.array(V)
    for i in range(nu):
        F.append((0, 1 + i, 1 + (i + 1) % nu))
        for j in range(nv - 1):
            a, b = 1 + j * nu + i, 1 + j * nu + (i + 1) % nu
            F += [(a, a + nu, b + nu), (a, b + nu, b)]
    F = np.array(F)
    t1 = np.cross(N, np.array((0.31, 0.95, 0.02)))
    t1 /= np.linalg.norm(t1, axis=1, keepdims=True) + 1e-9
    t2 = np.cross(N, t1)
    W = P[:, None] + R[:, None, None] * (V[None, :, :1] * t1[:, None] + V[None, :, 1:2] * t2[:, None] + V[None, :, 2:] * 0.62 * N[:, None])
    FF = (F[None] + (np.arange(len(P)) * len(V))[:, None, None]).reshape(-1, 3)
    return put("GH_Dew", mesh("GH_Dew", W.reshape(-1, 3), FF, "MAT_Dew"), col, shadow=False), len(P)


def moss_pile(col):
    """Short strands standing on the visible moss cushions so their silhouettes are soft."""
    rng = np.random.default_rng(31)
    P, N, H = [], [], []
    for o in bpy.data.objects:
        if o.name.startswith("Moss_CopingPatch"):
            k, h = 5200, 0.0065
        elif o.name.startswith("Moss_CushionBall"):
            k, h = 4200, 0.0050
        else:
            continue
        p, n = surface_points(o, k, rng, -0.9)
        P.append(p), N.append(n), H.append(h * (0.45 + 0.9 * rng.random(k)))
    P, N, H = np.concatenate(P), np.concatenate(N), np.concatenate(H)
    m = len(P)
    d = N + rng.normal(0, 0.42, (m, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    s = np.cross(d, rng.normal(0, 1, (m, 3)))
    s /= np.linalg.norm(s, axis=1, keepdims=True) + 1e-9
    w = H[:, None] * 0.10 + 0.00025
    V = np.stack([P - s * w, P + s * w, P + d * H[:, None]], 1).reshape(-1, 3)
    F = np.arange(m * 3).reshape(-1, 3)
    uv = np.tile(np.array([(0, 0), (1, 0), (0.5, 1)]), (m, 1))
    return put("GH_MossPile", mesh("GH_MossPile", V, F, "MAT_Moss_Strand", uv, {"isl": np.repeat(rng.random(m), 3)}), col, shadow=False), m


# ------------------------------------------------------------------ turf
def turf(col, g):
    """Grass blades near the drive and in front of the south-east camera; six tiles, instanced."""
    rng = np.random.default_rng(41)
    tiles = []
    SZ, NB = 2.0, 5200
    for k in range(6):
        c = rng.random((60, 2)) * SZ
        x = rng.random((NB, 2)) * SZ
        near = np.min(np.hypot(x[:, None, 0] - c[None, :, 0], x[:, None, 1] - c[None, :, 1]), 1)
        h = (0.030 + 0.045 * rng.random(NB)) * (1.35 - np.clip(near / 0.28, 0, 1) * 0.70)
        a = rng.uniform(0, 6.283, NB)
        lean = rng.uniform(0.10, 0.75, NB) * h
        w = 0.0016 + 0.0016 * rng.random(NB)
        dx, dy = np.cos(a), np.sin(a)
        base = np.stack([x[:, 0], x[:, 1], np.full(NB, -0.004)], 1)
        sd = np.stack([-dy, dx, np.zeros(NB)], 1)
        up = lambda t: base + np.stack([dx * lean * t ** 2, dy * lean * t ** 2, h * t + 0.004], 1)
        V = np.stack([base - sd * w[:, None], base + sd * w[:, None], up(0.55) - sd * w[:, None] * 0.8, up(0.55) + sd * w[:, None] * 0.8, up(1.0)], 1).reshape(-1, 3)
        i = np.arange(NB)[:, None] * 5
        F = np.concatenate([i + np.array([[0, 1, 3]]), i + np.array([[0, 3, 2]]), i + np.array([[2, 3, 4]])])
        uv = np.tile(np.array([(0, 0), (1, 0), (0, 0.55), (1, 0.55), (0.5, 1)]), (NB, 1))
        tiles.append(mesh(f"GH_Turf_{k}", V, F, "MAT_Grass_Blade", uv, {"isl": np.repeat(rng.random(NB), 5)}))
    n = 0
    def want(x, y):
        if abs(x) < 2.75 and y < -9.0:
            return False
        if 2.6 <= abs(x) < 9.0 and -30.0 < y < -10.0:
            return abs(x) < 5.2 or (x > 0 and y > -26)
        return x > 0 and ((8.0 <= x < 12.5 and -21.5 < y < -6.0) or (2.6 < x < 9 and -12 < y < -9.6))
    for i in range(-10, 14):
        for j in range(-31, -2):
            x, y = i * SZ / 2 * 1.0, j * 1.0
            if (i + j) % 2 or i % 2:
                continue
            if not want(x + 1.0, y + 1.0):
                continue
            r = g(x + 1.0, y + 1.0, 4.0)
            if not r or not r[2].name.startswith("Lawn"):
                continue
            q = rng.integers(4)
            off = [(0, 0), (SZ, 0), (SZ, SZ), (0, SZ)][q]
            put(f"GH_TurfTile_{n:03d}", tiles[rng.integers(6)], col, (x + off[0], y + off[1], r[0].z), (0, 0, q * math.pi / 2), shadow=False)
            n += 1
    return n


def build():
    c = lights.coll("GH_Atmosphere")
    g = Ground()
    kinds, n = fallen(lights.coll("GH_FallenPetals", c), g)
    falling(lights.coll("GH_FallingPetals", c), kinds)
    d, nd = dew(lights.coll("GH_Dew", c))
    m, nm = moss_pile(lights.coll("GH_MossPile", c))
    nt = turf(lights.coll("GH_Turf", c), g)
    f = lights.coll("GH_Fire", c)
    tongues("GH_BrazierFlames", 11, 0.115, 0.120, 0.235, 3, f, (-3.064, 2.571, 0.455))
    tongues("GH_StoveFlames", 9, 0.085, 0.075, 0.115, 4, f, (-14.72, -2.565, 0.490), depth=0.45)
    a = lights.coll("GH_Vapour", c)
    ribbon("GH_TeapotSteam", 0.050, 0.150, 0.330, "MAT_Steam", a, (-0.150, 5.690, 0.855), 0.0, (-0.045, 0.02), bow=0.015)
    ribbon("GH_ChimneySmoke", 0.30, 1.50, 3.2, "MAT_Smoke", a, (-14.72, -2.82, 4.62), math.radians(38), (1.15, 0.0), nu=10, nv=24)
    dust(lights.coll("GH_DustMotes", c))
    print(f"[fx] petals {n}, dew {nd}, moss strands {nm}, turf tiles {nt}", flush=True)
