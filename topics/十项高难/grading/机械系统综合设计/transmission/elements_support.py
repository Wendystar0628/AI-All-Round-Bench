"""Witnesses for floating plate teeth, piston guides and axial stops."""

from __future__ import annotations

import math
import cadquery as cq
import networkx as nx
import numpy as np
from common.resolution import FIT
from scipy.spatial import ConvexHull

from common.geometry import basis
from common.joints import constraint_bounds
from .joints_geometry import covers_width, merge_spans
from .elements_geometry import (
    ANGLE, CIRCLE, COAX, CONTACT, EPS, X, along_x, axis_check, inside,
    near, require, stations, std_band, covered_band, plane_coverage,
)


def joined(ctx, a, b):
    """A body label on its own says nothing about a torque path."""
    return (ctx.body_of.get(a) is not None and ctx.body_of.get(a) == ctx.body_of.get(b)
            and nx.has_path(ctx.reg.graph, a, b))


def joint(ctx, jid, kind):
    require(jid in ctx.joints and jid in ctx.valid_joints, f"{jid} not a verified {kind}",
            dependency="joint")
    j = ctx.joints[jid]
    require(j["type"] == kind, f"{jid} not a verified {kind}")
    data = ctx.gear[jid] if kind == "spline" else ctx.mates[jid]
    require(data.get("ok", True), f"{jid} failed real joint check")
    return j, data


def _surface_list(ctx, name, ids):
    lookup = {f.index: f for f in ctx.reg.features(name)}
    faces = [lookup[i] for i in ids]
    require(faces, f"no verified faces for {name}")
    return faces


def _require_slide(ctx, part, side, single=False):
    require(part in ctx.body_of, f"{part} has no body assignment", dependency="body")
    body = ctx.body_of[part]
    row = ctx.bodies[body]
    motion = "slide" if side == ctx.base else "spin_slide"
    require(row["motion"] == motion and row["parent"] == side,
            f"{part} must slide on its measured host")
    require(not single or row["parts"] == [part], f"{part} requires an individual body")
    require(all(joined(ctx, part, p) for p in row["parts"]), f"{part} has unjoined followers")
    return body


def _spline(ctx, e, jid, part, host):
    j, data = joint(ctx, jid, "spline")
    require(j["mode"] == "slide" and part in j["parts"], f"{part} requires a sliding spline")
    idx = j["parts"].index(part)
    mate = j["parts"][1-idx]
    require(joined(ctx, mate, host), f"{mate} not mechanically joined to {host}")
    a, b = (ctx.rim_data[j["rims"][i]] for i in (idx, 1-idx))
    for rim, key in ((a, part), (b, mate)):
        require(rim["ok"] and rim["part"] == key and rim["kind"] == "spline"
                and np.linalg.norm(np.array(rim["center"])[1:] - e["yz"]) <= COAX+EPS,
                f"{key} incompatible measured spline axis")
    require(data["h_mm"] > EPS and data["width_mm"] > EPS, f"{part} no spline area")
    return a, b


def _spline_rows(ctx, jid, part, interval=None):
    """Map grip points onto the 1% and 99% stations of a moving spline."""
    from .gears import spline_gaps
    points, normals, gaps = spline_gaps(ctx, jid, part)
    points = np.array(points, float, copy=True)
    require(len(points) > 0, f"{jid} has no small-motion witnesses")
    if interval is not None:
        a, b = ctx.gear[jid]["x_mm"]
        require(b > a, f"{jid} has empty spline width")
        x0, x1 = interval
        points[:, 0] = x0+(points[:, 0]-a)*(x1-x0)/(b-a)
    return points, np.asarray(normals, float), np.asarray(gaps, float)


def _box(rows, origin, *, exact=True):
    """LP bounds in the five non-working coordinates, retaining tooth flanks."""
    points = np.vstack([p for p, _, _ in rows])
    normals = np.vstack([n for _, n, _ in rows])
    gaps = np.concatenate([np.asarray(g, float) for _, _, g in rows])
    require(len(points) == len(normals) == len(gaps) and len(gaps)
            and np.isfinite(points).all() and np.isfinite(normals).all()
            and np.isfinite(gaps).all() and gaps.min() >= -EPS, "invalid support witnesses")
    result = constraint_bounds(normals, points-np.asarray(origin), np.maximum(0., gaps),
                               [[1., 0., 0., 0., 0., 0.]], .8, math.radians(.5))
    if not result["bounded"] and not exact:
        return None
    require(result["bounded"], f"excess non-working displacement ({result['max_fraction']})")
    return float(result["max_fraction"]), len(gaps)


def _flat(points, n, gap):
    p = np.asarray(points, float).reshape(-1, 3)
    return p, np.tile(n, (len(p), 1)), np.full(len(p), gap)


def _set_body(ctx, body, x, e):
    ctx.axes[body] = [float(x), *e["yz"]]
    ctx.guides[body] = list(e["direction"])
    ctx.valid_bodies.add(body)


def plate(ctx, e, index, slide_indices, ends):
    """Prove tooth overlap for every admissible axial redistribution of oil gaps."""
    part = e["plates"][index]
    side = index % 2
    bid = _require_slide(ctx, part, e["sides"][side], single=True)
    ids = slide_indices[part]
    require(len(ids) == 1, f"{part} needs one sliding spline, found {len(ids)}")
    jid = ids[0]
    own, host = _spline(ctx, e, jid, part, e["hosts"][side])
    spec = ctx.parts[part].standard
    x0, x1 = own["x_mm"]
    length = spec["spline_length_mm"]
    a, b = host["x_mm"]
    low, high = e["floats"][part]
    require(near(x1-x0, length, CONTACT), f"{part} incomplete tooth thickness")
    require(x0+low >= a-CONTACT-EPS and x1+high <= b+CONTACT+EPS,
            f"{part} needs full tooth engagement on [{x0+low:g}, {x1+high:g}] mm",
            joint=jid,host_x_mm=[a,b],required_x_mm=[x0+low,x1+high],
            value=min(x0+low-a,b-x1-high),min_value=-CONTACT)
    require(own["side"] == ("external" if spec["spline_side"] == "E" else "internal"),
            f"{part} tooth-side mismatch")
    e["plate_joints"][part] = jid
    e["plate_torque"][part] = ((-1 if side else 1)
                              * (1 if index in (0, e["z"]) else 2)/e["z"])
    center = (x0+x1)/2
    rows = [_spline_rows(ctx, jid, part)]
    # Tooth engagement is complete so these inequalities in the moving
    # reference frame are unchanged. All nominal end gaps only decrease.
    for step in (-1, 1):
        sign = step*e["direction"][0]
        if 0 <= index + step <= e["z"]:
            yz = np.vstack([CIRCLE*radius + e["yz"] for radius in (e["ri"], e["ro"])])
            x = center+sign*spec["thickness_mm"]/2
            # Retain the measured clearance on this side of the actual plate.
            gap = e["gaps"][min(index, index+step)]
            rows.append(_flat(np.column_stack((np.full(len(yz), x), yz)), sign*X, gap))
        else:
            points = ends[0 if step < 0 else 1]
            require(points, f"{part} missing end stop witnesses", dependency="element.end_face")
            rows.append((np.array([p for p, _ in points]), np.tile(sign*X, (len(points), 1)),
                         np.array([gap for _, gap in points])))
    ratio, count = _box(rows, [center, *e["yz"]])
    _set_body(ctx, bid, center, e)
    return dict(joint=jid, body=bid, lower_dx=low, upper_dx=high,
                engagement_mm=length, host_x_mm=[a, b], required_x_mm=[x0+low, x1+high],
                witnesses=count, max_fraction=ratio)


def _guide(ctx, e, jid):
    j, m = joint(ctx, jid, "prismatic")
    a, b = j["parts"]
    require(j["guide"] == "cylinder" and joined(ctx, e["piston"], a)
            and joined(ctx, b, e["hosts"][0]), f"{jid} piston guide endpoints")
    require(along_x(j["direction"]) and axis_check(m["origin"], m["axis"], e["yz"],
            *m["span_b"]), f"{jid} cylinder guide axis mismatch")
    require(inside(m["diametral"], .03, .15), f"{jid} cylinder guide clearance")
    length = stations(m["span_a"], m["span_b"], e["dx"])
    require(length > EPS, f"{jid} guide loses overlap on stroke")
    return m, length


def guide_set(ctx, e, ids):
    body = _require_slide(ctx, e["piston"], e["a"])
    require(ids and len(set(ids)) == len(ids), "missing or repeated cylinder guides")
    returns = [_guide(ctx, e, i) for i in ids]
    return dict(body=body, min_overlap_mm=min(v for _,v in returns),
                diametral_mm=[m["diametral"] for m,_ in returns])


def _line_on(faces, a, b):
    """The entire straight witness path must stay on finite guide material."""
    dist = float(np.linalg.norm(b-a))
    if dist < EPS:
        return any(f.face.distance(cq.Vertex.makeVertex(*a)) <= CONTACT+EPS for f in faces)
    edge = cq.Edge.makeLine(tuple(a),tuple(b))
    cover = cq.Compound.makeCompound([f.face for f in faces])
    # A witness must trace a real continuous interval. Allow register
    # error at either end only, never bridge an interior slot.
    axis = (b-a) / dist
    spans = [sorted((np.asarray(p.toTuple()) - a) @ axis for p in (e.startPoint(), e.endPoint()))
             for e in edge.intersect(cover).Edges()]
    return covers_width(merge_spans(spans), 0., dist)


def _cylinder_rows(ctx, e, m, q0, q1):
    fa = _surface_list(ctx, m["parts"][0], m["ia"])
    fb = _surface_list(ctx, m["parts"][1], m["ib"])
    q = np.array([q0,q1])
    lo = np.maximum(m["span_a"][0]+q,m["span_b"][0])
    hi = np.minimum(m["span_a"][1]+q,m["span_b"][1])
    # A permitted angular mismatch can increase the lateral offset as a
    # short journal moves. Each centreline is affine in station. The norm
    # of the difference on an affine-overlap interval peaks at a corner.
    def centers(f, level):
        return f.p[1:] + np.outer((level-f.p[0])/f.axis[0],f.axis[1:])
    offset = 0.
    for end in (lo,hi):
        a, b = centers(fa[0],end-q),centers(fb[0],end)
        offset = max(offset,float(np.linalg.norm(a-b,axis=1).max()))
        require(offset <= COAX+EPS and all(np.max(np.linalg.norm(c-e["yz"],axis=1)) <= COAX+EPS
                                          for c in (a,b)), "guide axis offset on stroke")
    full_a = covered_band(fa, min(lo-q), max(hi-q))
    full_b = covered_band(fb, min(lo), max(hi))
    frame = np.array(basis(fa[0].axis)[:2])
    points, normals = [], []
    for t in (.01, .99):
        x = lo+(hi-lo)*t
        for uv in CIRCLE:
            radial = uv @ frame
            moving_point = None
            for fs, level, whole in ((fa, x-q, full_a), (fb, x, full_b)):
                s = fs[0]
                d = radial - (radial @ s.axis)*s.axis
                d /= np.linalg.norm(d)
                point = np.column_stack((level,centers(s,level))) + s.radius*d
                if fs is fa:
                    moving_point = point + np.outer(q,X)
                if not whole and not _line_on(fs, *point):
                    break
            else:
                points.append(moving_point)
                normals.append(-radial if fa[0].bore else radial)
    require(points, "no unbroken guide witnesses")
    gap = m["diametral"]/2 + offset
    return [(np.asarray(points)[:,i,:], np.asarray(normals), np.full(len(points),gap))
            for i in range(2)], (lo,hi)


def _plane_patch(ctx, plane, q):
    a = _surface_list(ctx, plane["a"], plane["ia"])
    b = _surface_list(ctx, plane["b"], plane["ib"])
    lhs = cq.Compound.makeCompound([f.face for f in a]).translate((q,0,0))
    rhs = cq.Compound.makeCompound([f.face for f in b])
    n = np.array(plane["n"])
    # The stored free play clips contact to zero. Projection needs the
    # signed displacement of the original faces at this stroke position.
    offset = float((b[0].p - a[0].p) @ n - n[0]*q)
    require(offset >= -FIT-EPS, "anti-rotation faces cross during stroke")
    patch = lhs.intersect(rhs.translate(tuple(-offset*n))).clean()
    area = sum(f.Area() for f in patch.Faces())
    require(area > 0, "anti-rotation faces disengage during stroke")
    pts = []
    for f in patch.Faces():
        pts.extend(v.Center().toTuple() for v in f.Vertices())
        c = f.Center()
        if f.distance(cq.Vertex.makeVertex(*c.toTuple())) < 1e-7:
            pts.append(c.toTuple())
    return _flat(pts, n, max(offset, 0.)), area


def _convex_plane(ctx, part, indices, n):
    """Sufficient convexity certificate, with an exact-area polygon test."""
    fs = _surface_list(ctx, part, indices)
    if not all(e.geomType() == "LINE" for f in fs for e in f.face.Edges()):
        return False
    v = np.array([pt.Center().toTuple() for f in fs for pt in f.face.Vertices()])
    u = np.cross(n, X)
    u /= np.linalg.norm(u)
    w = np.cross(n,u)
    area = ConvexHull(v @ np.array([u,w]).T).volume
    return abs(area-sum(f.face.Area() for f in fs)) <= 1e-7


def _anti_planes(ctx, e, jid, m):
    require(len(m["planes"]) == 2, f"{jid} needs two opposed guides")
    require(inside(sum(p["gap"] for p in m["planes"]), .03, .15),
            f"{jid} invalid summed anti-rotation gap")
    for plane in m["planes"]:
        n = np.asarray(plane["n"])
        require(abs(n[0]) <= math.sin(ANGLE)+EPS and joined(ctx, plane["a"], e["piston"])
                and joined(ctx, plane["b"], e["hosts"][0]), f"{jid} mislocated guide face")
        convex = (_convex_plane(ctx, plane["a"], plane["ia"], n)
                  and _convex_plane(ctx, plane["b"], plane["ib"], n))
        plane["convex"] = bool(convex)
        # For convex faces with parallel translation, interpolating any pair
        # of interior contact points proves positive overlap at all progress.
        # Otherwise use the perimeter bound on area lost in a translation.
        if not convex:
            perimeter = sum(edge.Length() for s in _surface_list(ctx, plane["a"], plane["ia"])
                            for edge in s.face.Edges())
            work = [(0., e["dx"], 0)]
            while work:
                lo, hi, depth = work.pop()
                mid = (lo+hi)*.5
                _, area = _plane_patch(ctx, plane, mid)
                if area - abs(hi-lo)*perimeter*.5 > 1e-7:
                    continue
                require(depth < 28 and abs(hi-lo) > 2*FIT, "unresolved guided overlap interval",
                        unresolved=True)
                work.extend(((lo,mid,depth+1), (mid,hi,depth+1)))


def _anti_spline(ctx, e, jid):
    parts = ctx.joints[jid]["parts"]
    candidates = [p for p in parts if joined(ctx, p, e["piston"])]
    require(len(candidates) == 1, f"{jid} not on piston body")
    p = candidates[0]
    a, b = _spline(ctx, e, jid, p, e["hosts"][0])
    length = stations(a["x_mm"], b["x_mm"], e["dx"])
    require(length > EPS, f"{jid} no anti-rotation tooth engagement on stroke")
    return p, a, b


def _matched_planes(ctx, plane, q0, q1):
    """Interpolate convex patch witnesses, or certify both finite trajectories."""
    left, right = (_plane_patch(ctx,plane,q)[0] for q in (q0,q1))
    d = np.linalg.norm(left[0][:,None] - right[0][None,:],axis=2)
    pairs = set(enumerate(d.argmin(axis=1)))
    pairs.update((i,j) for j,i in enumerate(d.argmin(axis=0)))
    pairs = sorted(pairs)
    if not plane["convex"]:
        fs = _surface_list(ctx,plane["a"],plane["ia"])
        gs = _surface_list(ctx,plane["b"],plane["ib"])
        n = np.array(plane["n"])
        def on_host(p):
            return p + n * ((gs[0].p - p) @ n)
        pairs = [(i,j) for i,j in pairs if
                 _line_on(fs,left[0][i]-q0*X,right[0][j]-q1*X) and
                 _line_on(gs,on_host(left[0][i]),on_host(right[0][j]))]
    require(pairs, "unresolved planar anti-rotation witness trajectory", unresolved=True)
    return [tuple(column[list(indices)] for column in row)
            for row,indices in zip((left,right),zip(*pairs))]


def _continuous_box(left, right, origins):
    """Bound the moving LP over an interval with affine witness trajectories.

    A twist violating a normalized limit can be scaled down onto the limit
    box because all gaps are nonnegative. At that norm, the change in each
    row is bounded by its coefficient 1-norm times the box radius. Relax
    midpoint constraints by this amount. If the relaxed LP stays inside
    the box, no intermediate posture can violate it. Otherwise subdivide.
    """
    start, end = origins
    blocks = []
    for (p0,n,g0),(p1,n1,g1) in zip(left,right):
        require(n.shape == n1.shape and np.allclose(n,n1,atol=1e-11,rtol=0),
                "non-translational piston guide")
        blocks.append((p0-start,p1-end,n,g0,g1))
    certificates = []
    work = [(0.,1.,0)]
    while work:
        low,high,depth = work.pop()
        middle = (low+high)*.5
        relaxed, actual = [], []
        for a,b,n,g0,g1 in blocks:
            p = a+(b-a)*middle
            gap = g0+(g1-g0)*middle
            drift = (np.abs(np.cross(b-a,n)).sum(axis=1)*math.radians(.5)*(1+1e-8)
                     +np.abs(g1-g0))*(high-low)*.5
            relaxed.append((p,n,gap+drift))
            actual.append((p,n,gap))
        res = _box(relaxed,[0,0,0],exact=False)
        if res is not None and res[0] < 1+1e-8:
            certificates.append(res)
            continue
        _box(actual,[0,0,0])
        require(depth < 28 and np.linalg.norm(end-start)*(high-low) > 2*FIT,
                "unresolved continuous piston small-motion interval", unresolved=True)
        work.extend(((low,middle,depth+1),(middle,high,depth+1)))
    return max(ratio for ratio,_ in certificates),min(count for _,count in certificates)


def anti_rotation(ctx, e, guides, ids):
    require(ids and len(set(ids)) == len(ids), "missing or repeated anti-rotation guides")
    splines, planes = [], []
    for jid in ids:
        require(jid in ctx.joints, f"{jid} missing anti-rotation joint", dependency="joint")
        j = ctx.joints[jid]
        if j["type"] == "spline":
            splines.append((jid, *_anti_spline(ctx, e, jid)))
        else:
            j, m = joint(ctx, jid, "prismatic")
            require(j["guide"] == "planes" and along_x(j["direction"]), f"{jid} guide type")
            pair = dict(m,planes=[dict(plane) for plane in m["planes"]])
            _anti_planes(ctx, e, jid, pair)
            planes.extend(pair["planes"])
    ratios, counts = [], []
    # Include the switching stations where an axial overlap acquires or
    # loses a moving endpoint. The working translation is projected out.
    positions = {0., e["dx"]}
    bands = [(ctx.mates[j]["span_a"], ctx.mates[j]["span_b"]) for j in guides]
    bands.extend((a["x_mm"], b["x_mm"]) for _, _, a, b in splines)
    for a,_ in bands:
        for _,b in bands:
            positions.update(y-x for x, y in zip(a,b) if 0 < (y-x)/e["dx"] < 1)
    center = None
    positions = sorted(positions)
    for q0,q1 in zip(positions,positions[1:]):
        rows, spans = [[],[]],[]
        for jid in guides:
            guide_rows, span = _cylinder_rows(ctx, e, ctx.mates[jid], q0,q1)
            for block,guide in zip(rows,guide_rows):
                block.append(guide)
            spans.append(span)
        centers = .5*(np.min([a for a,b in spans],axis=0)+np.max([b for a,b in spans],axis=0))
        origins = []
        for block,q,x in zip(rows,(q0,q1),centers):
            if q == 0:
                center = x
            origins.append(np.array([x,*e["yz"]]))
            for jid, p, a, b in splines:
                low = max(a["x_mm"][0]+q, b["x_mm"][0])
                high = min(a["x_mm"][1]+q, b["x_mm"][1])
                block.append(_spline_rows(ctx, jid, p, (low, high)))
        arms = []
        for plane in planes:
            pair = _matched_planes(ctx,plane,q0,q1)
            trace = []
            for block,row,origin in zip(rows,pair,origins):
                block.append(row)
                trace.append(np.cross(row[0]-origin,row[1])[:,0])
            arms.extend(np.array(trace).T)
        if planes:
            require(min(max(pair) for pair in arms) < -EPS and max(min(pair) for pair in arms) > EPS,
                    "plane guides cannot react both torque directions")
        ratio,count = _continuous_box(*rows,origins)
        ratios.append(ratio)
        counts.append(count)
    _set_body(ctx, ctx.body_of[e["piston"]], center, e)
    return dict(max_fraction=max(ratios), witnesses=min(counts), positions=positions)


def seat_index(ctx):
    out = {}
    for jid, j in ctx.joints.items():
        if j["type"] == "seat" and jid in ctx.valid_joints and jid in ctx.mates:
            m = ctx.mates[jid]
            if m.get("ok", True):
                out.setdefault(j["parts"][0], []).append((jid,m))
    return out


def _ring_host(ctx, part, seats):
    grooves = [m for _,m in seats.get(part, []) if m.get("kind") == "groove"]
    require(len(grooves) == 1, f"{part} has no unique ring groove")
    return grooves[0]["parts"][1]


def release(ctx, e, ids, seats):
    require(ids and len(set(ids)) == len(ids), "missing or repeated release stop")
    parts = []
    for jid in ids:
        require(jid in ctx.joints, f"{jid} missing release stop", dependency="joint")
        j = ctx.joints[jid]
        typ = j["type"]
        require(typ in ("stop","seat"), f"{jid} is not a stop")
        _, m = joint(ctx, jid, typ)
        a,b = j["parts"]
        n = np.asarray(m["n"])
        if typ == "seat":
            require(m["kind"] == "stop" and ctx.parts[a].role == "snap_ring",
                    f"{jid} not a physical retaining seat")
            if joined(ctx, b, e["piston"]):
                p, fixed, n = b, _ring_host(ctx,a,seats), -n
                parts.append(a)
            else:
                p, fixed = _ring_host(ctx,a,seats), b
                parts.append(b)
        else:
            p,fixed = a,b
            parts.append(b)
        require(joined(ctx,p,e["piston"]) and joined(ctx,fixed,e["hosts"][0]),
                f"{jid} wrong bodies at release stop")
        require(n[0]*e["direction"][0] <= -math.cos(ANGLE)+EPS and inside(m["gap"], 0, CONTACT)
                and m["area"] > 0, f"{jid} not seated against return at release")
    e["release_parts"] = parts
    return dict(stops=parts)


def ring(ctx, e, seats):
    r = e["ring"]
    require(r in ctx.parts, "missing retaining ring", dependency="input.part")
    spec = ctx.parts[r].standard
    require(spec.get("role") == "snap_ring", "missing catalog retaining ring")
    x0, x1 = std_band(ctx, r, spec["groove_width_mm"], e["yz"])
    host = _ring_host(ctx,r,seats)
    require(joined(ctx,host,e["hosts"][0]), f"{r} groove not in steel host")
    matches = [m for _,m in seats[r] if m.get("kind") == "stop"
               and m["parts"][1] == e["backplate"]]
    require(len(matches) == 1, f"{r} missing backplate load face")
    m = matches[0]
    require(m["n"][0]*e["direction"][0] <= -math.cos(ANGLE)+EPS and m["area"] > 0
            and inside(m["gap"],0,CONTACT), f"{r} not seated on loaded side")
    require(m.get("width",0.) >= 2.-EPS, f"{r} missing 2 mm continuous loaded band")
    # The seated ring must sit on the face carrying thrust, not on an
    # unrelated ledge elsewhere in the same body.
    plus = e["direction"][0] > 0
    require(near(m["center"][0], x0 if plus else x1, CONTACT),
            f"{r} retaining shoulder on wrong side")
    e["ring_host"] = host
    e["ring_limit"] = float(spec["axial_limit_N"])
    return dict(host=host, width_mm=m["width"], area_mm2=m["area"], axial_limit_N=e["ring_limit"])


def spring(ctx, e, part):
    spec = ctx.parts[part].standard
    require(spec.get("role") == "return_spring", f"{part} not an RT")
    m = ctx.spring_data.get(part)
    require(m and m.get("ok",True), f"{part} invalid spring seats", dependency="mount")
    anchor, axis = np.asarray(m["origin"]), np.asarray(m["axis"])
    length = float(m["length"])
    x0, x1 = float(anchor[0]), float(anchor[0]+axis[0]*length)
    require(axis_check(anchor,axis,e["yz"],x0,x1), f"{part} off-axis RT")
    a,b = m["parts"]
    follow = [joined(ctx,p,e["piston"]) for p in (a,b)]
    require(sum(follow) == 1 and joined(ctx, (a,b)[follow.index(False)],e["hosts"][0]),
            f"{part} endpoints do not connect piston to steel host")
    dx0, dx1 = (e["dx"] if v else 0. for v in follow)
    length1 = float(length+(dx1-dx0)*axis[0])
    require(length1 < length and near(length-length1, e["s"], CONTACT),
            f"{part} does not shorten with piston")
    require(inside(length1, spec["solid_length_mm"], spec["free_length_mm"])
            and inside(length, spec["solid_length_mm"], spec["free_length_mm"]),
            f"{part} spring length {length:g} to {length1:g} out of limits",
            value=length1,released_mm=length,applied_mm=length1,
            min_value=spec["solid_length_mm"],max_value=spec["free_length_mm"])
    ri, ro = spec["inner_diameter_mm"]/2, spec["outer_diameter_mm"]/2
    for host,x,n in ((a,x0,axis[0]),(b,x1,-axis[0])):
        plane_coverage(ctx,host,x,n,anchor[1:],ri,ro)
    overlaps = []
    for guide in m["locators"]:
        if not inside(guide["diametral"], .03,.15):
            continue
        p = guide["host"]
        if joined(ctx, p, a):
            shift = 0.
        elif joined(ctx, p, b):
            shift = length1-length
        else:
            continue
        lo, hi = guide["lo"],guide["hi"]
        overlaps.append(min(min(hi,length)-max(lo,0.),
                            min(hi+shift,length1)-max(lo+shift,0.)))
    require(overlaps and max(overlaps) >= 1.-EPS, f"{part} loses locating band during stroke")
    k = spec["k_N_mm"]
    f0, f1 = k*(spec["free_length_mm"]-length), k*(spec["free_length_mm"]-length1)
    e["springs"][part] = dict(parts=[a,b], x0=x0, x1=x1, dx0=dx0, dx1=dx1, ri=ri, ro=ro,
                              yz=anchor[1:].tolist(), f0=f0, f1=f1, length=length,
                              length1=length1, axis=axis.tolist(), k=k)
    return dict(released_mm=length, applied_mm=length1, solid_mm=spec["solid_length_mm"],
                free_mm=spec["free_length_mm"], released_N=f0, applied_N=f1,
                locator_min_mm=max(overlaps))
