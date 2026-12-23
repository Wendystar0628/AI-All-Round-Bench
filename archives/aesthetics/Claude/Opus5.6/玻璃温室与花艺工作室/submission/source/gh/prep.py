"""Shading data derived from the white-box meshes.  Geometry is never touched: only extra attributes / UV layers are added."""
import os
import re
import bpy
import numpy as np


def verts(me):
    a = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", a)
    return a.reshape(-1, 3)


def edges(me):
    a = np.empty(len(me.edges) * 2, np.int32)
    me.edges.foreach_get("vertices", a)
    return a.reshape(-1, 2)


def loops(me):
    a = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", a)
    return a


def polys(me):
    n = len(me.polygons)
    s, t, nr = np.empty(n, np.int32), np.empty(n, np.int32), np.empty(n * 3, np.float32)
    me.polygons.foreach_get("loop_start", s)
    me.polygons.foreach_get("loop_total", t)
    me.polygons.foreach_get("normal", nr)
    return s, t, nr.reshape(-1, 3)


def islands(me):
    """Connected component index (0..n-1, ordered by first vertex) for every vertex."""
    e = edges(me)
    lab = np.arange(len(me.vertices))
    while True:
        m = np.minimum(lab[e[:, 0]], lab[e[:, 1]])
        new = lab.copy()
        np.minimum.at(new, e[:, 0], m)
        np.minimum.at(new, e[:, 1], m)
        new = new[new]
        if (new == lab).all():
            break
        lab = new
    _, idx = np.unique(lab, return_inverse=True)
    return idx


def put(me, name, data):
    a = me.attributes.get(name)
    if a:
        me.attributes.remove(a)
    a = me.attributes.new(name, "FLOAT", "POINT")
    a.data.foreach_set("value", np.asarray(data, np.float32))


def meshes(pattern, material=None):
    """Unique meshes (with one representative object) for objects whose name matches."""
    r, seen = re.compile(pattern), {}
    for o in bpy.data.objects:
        if o.type == "MESH" and r.match(o.name) and o.data.name not in seen:
            if material is None or any(m and m.name == material for m in o.data.materials):
                seen[o.data.name] = o
    return [(o.data, o) for o in seen.values()]


def random_per_island(pattern, group=1):
    for me, _ in meshes(pattern):
        idx = islands(me) // group
        r = np.random.default_rng(len(me.vertices)).random(idx.max() + 1)
        put(me, "isl", r[idx])


def curvature(pattern, gain=1.0, it=2):
    """cav > 0 in creases, cvx > 0 on exposed edges."""
    for me, _ in meshes(pattern):
        nv = len(me.vertices)
        if nv < 40:
            continue
        p, e = verts(me), edges(me)
        n = np.empty(nv * 3, np.float32)
        me.vertices.foreach_get("normal", n)
        n = n.reshape(-1, 3)
        i, j = e[:, 0], e[:, 1]
        cnt = np.bincount(np.r_[i, j], minlength=nv).astype(np.float32)
        cnt[cnt == 0] = 1
        d = p[j] - p[i]
        ln = np.linalg.norm(d, axis=1) + 1e-9
        c = np.bincount(i, (d * n[i]).sum(1) / ln, nv) + np.bincount(j, -(d * n[j]).sum(1) / ln, nv)
        c = c / cnt
        for _k in range(it):
            c = 0.5 * c + 0.5 * (np.bincount(i, c[j], nv) + np.bincount(j, c[i], nv)) / cnt
        put(me, "cav", np.clip(c * 2.2 * gain, 0, 1))
        put(me, "cvx", np.clip(-c * 2.2 * gain - 0.10, 0, 1))


def grain_uv(material_names):
    """UV layer 'Grain' in metres: U follows the longest axis of every board, V runs across it."""
    done = set()
    for o in bpy.data.objects:
        if o.type != "MESH" or o.data.name in done or not any(m and m.name in material_names for m in o.data.materials):
            continue
        me = o.data
        done.add(me.name)
        p = verts(me) * np.abs(np.array(o.scale, np.float32))
        li = loops(me)
        ls, lt, pn = polys(me)
        lab = islands(me)
        nl = np.repeat(pn, lt, axis=0)
        out = np.zeros((len(li), 2), np.float32)
        rng = np.random.default_rng(len(li) + int(abs(p).sum() * 1000) % 100000)
        ll = lab[li]
        for k in range(lab.max() + 1):
            vs = p[lab == k]
            c = vs.mean(0)
            q = vs - c
            w, ax = np.linalg.eigh(q.T @ q)
            main, mid, thin = ax[:, 2], ax[:, 1], ax[:, 0]
            s = ll == k
            P, N = p[li[s]] - c, nl[s]
            side = np.cross(N, main)
            L = np.linalg.norm(side, axis=1, keepdims=True)
            end = L[:, 0] < 0.45
            side /= np.maximum(L, 1e-6)
            u = P @ main
            v = (P * side).sum(1)
            u = np.where(end, (P @ thin) * 0.05, u)
            v = np.where(end, P @ mid, v)
            out[s, 0] = u + rng.random() * 2
            out[s, 1] = v + rng.random() * 0.5
        act = me.uv_layers.active_index
        lay = me.uv_layers.get("Grain") or me.uv_layers.new(name="Grain", do_init=False)
        lay.data.foreach_set("uv", out.ravel())
        me.uv_layers.active_index = act
        for u_ in me.uv_layers:
            u_.active_render = u_.name == me.uv_layers[act].name


def pane_uv(pattern):
    """UV layer 'Pane': 0-1 across every glass pane, V upwards, so grime can collect along the edges."""
    for me, o in meshes(pattern):
        p = verts(me)
        c = p.mean(0)
        q = p - c
        w, ax = np.linalg.eigh(q.T @ q)
        a, b = ax[:, 2], ax[:, 1]
        z = np.array(o.matrix_world.to_3x3().inverted() @ __import__("mathutils").Vector((0, 0, 1)))
        if abs(a @ z) > abs(b @ z):
            a, b = b, a
        if b @ z < 0:
            b = -b
        u, v = q @ a, q @ b
        u = (u - u.min()) / max(np.ptp(u), 1e-6)
        v = (v - v.min()) / max(np.ptp(v), 1e-6)
        li = loops(me)
        act = me.uv_layers.active_index
        lay = me.uv_layers.get("Pane") or me.uv_layers.new(name="Pane", do_init=False)
        lay.data.foreach_set("uv", np.stack([u[li], v[li]], 1).astype(np.float32).ravel())
        me.uv_layers.active_index = act


FLOOR_HALF = 6.9


def floor_map(path, n=2048):
    """R distance to the nearest flag joint (0..7 cm), G wetness, B moss likelihood; world XY in +-6.9 m."""
    from . import textures as tx
    H = FLOOR_HALF
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32)
    X = (xs + 0.5) / n * 2 * H - H
    Y = (ys + 0.5) / n * 2 * H - H
    dist = np.zeros((n, n), np.float32)
    for o in bpy.data.objects:
        if not o.name.startswith("Floor_Flag"):
            continue
        me = o.data
        M = np.array(o.matrix_world)
        p = verts(me) @ M[:3, :3].T + M[:3, 3]
        top = p[:, 2].max()
        cnt = {}
        for f in me.polygons:
            vs = list(f.vertices)
            if p[vs, 2].min() > top - 0.02:
                for a, b in zip(vs, vs[1:] + vs[:1]):
                    k = (min(a, b), max(a, b))
                    cnt[k] = cnt.get(k, 0) + 1
        seg = np.array([(p[a, :2], p[b, :2]) for (a, b), c in cnt.items() if c == 1])
        lo, hi = seg.min((0, 1)), seg.max((0, 1))
        i0, i1 = np.clip(((np.array([lo[1], hi[1]]) + H) / (2 * H) * n).astype(int) + (0, 2), 0, n)
        j0, j1 = np.clip(((np.array([lo[0], hi[0]]) + H) / (2 * H) * n).astype(int) + (0, 2), 0, n)
        x, y = X[i0:i1, j0:j1], Y[i0:i1, j0:j1]
        d = np.full(x.shape, 9.0, np.float32)
        ins = np.zeros(x.shape, bool)
        for a, b in seg:
            ab = b - a
            t = np.clip(((x - a[0]) * ab[0] + (y - a[1]) * ab[1]) / (ab @ ab + 1e-12), 0, 1)
            d = np.minimum(d, np.hypot(x - a[0] - ab[0] * t, y - a[1] - ab[1] * t))
            c = (a[1] > y) != (b[1] > y)
            with np.errstate(divide="ignore", invalid="ignore"):
                ins ^= c & (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0])
        dist[i0:i1, j0:j1] = np.maximum(dist[i0:i1, j0:j1], np.where(ins, d, 0))
    r = np.hypot(X, Y)
    n1, n2, n3 = tx.spec(n, n, 1.7, 501), tx.spec(n, n, 1.35, 502), tx.spec(n, n, 1.5, 503)
    splash = np.clip(1 - np.abs(r - 2.62) / 1.05, 0, 1) ** 1.3
    can = np.clip(1 - np.hypot(X - 1.05, Y + 2.95) / 0.75, 0, 1)
    wet = tx.smooth(0.62 * n1 + 0.20 * n2 + 0.55 * splash + 0.55 * can, 0.60, 0.98)
    moss = tx.smooth(0.55 * n3 + 0.30 * n2 + 0.22 * splash + 0.22 * np.clip((r - 3.6) / 0.9, 0, 1), 0.42, 0.88)
    tx.write(path, tx.stack(np.clip(dist / 0.07, 0, 1), wet, moss)[::-1])


WOOD = {"MAT_Wood_Floor", "MAT_Wood_Furniture", "MAT_Wood_Structure"}


def run(cache):
    random_per_island(r"Leaf_(Deciduous|Conifer|Hydrangea|Kentia|WallIvy|Lavender|Geranium|RackHerb|Phalaenopsis)|Hedge_BoxwoodLeaves|Flower_Lavender|Brick_DwarfWall|Stem_(Bench|Vase|Bucket|Floor|Shelf|Tea|Window)|Stem_BoxwoodShoots")
    random_per_island(r"Petal_HydrangeaMophead", group=4)
    curvature(r"Iron_(Column|FanArch|SpandrelScroll|RingBeam|DomeVolute|DomeHook|DomeSpring|CrestVines|FleurCrest|TeaTable|ParkBench|VentHardware|Archivolt)|CastIron_(Salon|Ward|Staging)|Iron_\w+_Pedestal|Copper_(Fountain|Scallop|Lion|Pineapple|Acanthus|Octagonal|Watering|Can|Lantern|Cap)|Brazier_|Brass_|Pot_|Stone_IslandCrag|Porcelain_|Wood_Wheelbarrow|CastIron_(Stove|Firebox)")
    grain_uv(WOOD)
    pane_uv(r"Glass_(DomePane|FanPane|WallPane|DoorPane|Fan|Porch|Overdoor|Pane_|Garden|Passage|Skylight)")
    p = os.path.join(cache, "floor_map.png")
    if not os.path.exists(p):
        floor_map(p)
