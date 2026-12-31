"""Rigid connection evidence: joint hardware, implemented welds and located splines."""

from __future__ import annotations

import math
import networkx as nx
import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Surface

from common.joints import axial_range, coaxial
from common.model import direction
from common.geometry import nearest
from .joints_geometry import (
    AREA,
    EPS,
    FIT,
    HINT,
    X,
    Plane,
    VerificationError,
    aligned,
    as_point,
    check,
    compound,
    continuous_group,
    coverage,
    cyl_pair,
    distance,
    feature,
    interval,
    line_margin,
    maximum_radius,
    merge_spans,
    overlap,
    plane_candidates,
    props,
    separated,
    small_motion,
    unique,
    vertex,
)
from .joints_library import local_axis


def plane_strength(plane):
    data = plane.data()
    area, center, inertia = props(plane.shape)
    n = plane.n
    data.update(
        area=area,
        center=center.tolist(),
        J=float(n @ inertia @ n),
        max_r=maximum_radius(plane.shape, center, n),
        surface="plane",
    )
    check(data["J"] > EPS and data["max_r"] > EPS, "undefined weld/connection section")
    return data


def connection_planes(ctx, a, b, hint):
    return [(distance(patch.shape, hint), patch) for _, patch in plane_candidates(ctx, a, b, FIT)]


def concentric_pairs(ctx, a, b, max_gap, *, min_gap=0.):
    """Only welds tolerate a small radial intrusion. Pilots require clearance."""
    fa, fb = feature(ctx, a, "cylinder"), feature(ctx, b, "cylinder")
    seen = set()
    for f in fa:
        for g in fb:
            if (
                (f.index, g.index) in seen
                or f.bore == g.bore
                or abs(f.radius - g.radius) > max_gap + EPS
            ):
                continue
            if not aligned(f.axis, g.axis):
                continue
            off, length = coaxial(f, g)
            gap = (f.radius - g.radius) if f.bore else (g.radius - f.radius)
            if length <= EPS or off > HINT + EPS or gap - off < min_gap - EPS:
                continue
            pair = cyl_pair(ctx, a, b, f, g)
            seen.update((left.index, right.index) for left in pair.fa for right in pair.fb)
            yield pair


def _curved(ctx, name):
    """Candidate non-planar, non-cylindrical welds on approved analytic surfaces."""
    if not hasattr(ctx, "_joint_curved"):
        ctx._joint_curved = {}
    if name not in ctx._joint_curved:
        from .forms_surface import support

        faces = [
            (i, face, support(face))
            for i, face in enumerate(ctx.world[name].Faces())
            if face.geomType() in ("CONE", "SPHERE", "TORUS")
        ]
        ctx._joint_curved[name] = faces
    return ctx._joint_curved[name]


def _curved_contacts(ctx, a, b, hint):
    for i, fa, sa in _curved(ctx, a):
        for j, fb, sb in _curved(ctx, b):
            if sa.kind != sb.kind or sa.sign == sb.sign:
                continue
            if (
                np.linalg.norm(sa.origin - sb.origin) > FIT + EPS
                or abs(sa.radius - sb.radius) > FIT + EPS
            ):
                continue
            if sa.kind != "SPHERE" and not aligned(sa.axis, sb.axis):
                continue
            if abs(sa.minor - sb.minor) > FIT + EPS:
                continue
            # Exact material intersection excludes coincident infinite supports
            # with disjoint trims. Only one connected patch is selected per weld.
            for face in fa.intersect(fb).clean().Faces():
                area, center, inertia = props(face)
                if area <= AREA:
                    continue
                _, point, _ = nearest(face, vertex(center))
                _, n = sa.distance_and_normal(point)
                if sa.kind != "SPHERE" and separated(center, sa.origin, sa.axis) <= EPS:
                    # A complete axisymmetric seam is evaluated about its
                    # measured symmetry axis, like a cylindrical sleeve seam.
                    n = sa.axis if n @ sa.axis >= 0 else -sa.axis
                data = dict(
                    surface=sa.kind.lower(),
                    n=n.tolist(),
                    area=area,
                    center=center.tolist(),
                    J=float(n @ inertia @ n),
                    max_r=maximum_radius(face, center, n),
                    ia=[i],
                    ib=[j],
                )
                yield distance(face, hint), (data, None)


def weld(runner, jid, schedule):
    ctx = runner.ctx
    row = ctx.joints[jid]
    a, b = row["parts"]
    key = tuple(sorted((a, b)))
    # Only an isolated kinematic measurement may omit the installation schedule.
    if schedule is not None:
        check(key in schedule, "weld missing, repeated or scheduled before both parts are present")
    check(
        not ctx.parts[a].standard and not ctx.parts[b].standard,
        "standard parts must use the catalogue mounting method",
    )
    families = {ctx.materials.get(ctx.parts[n].material, {}).get("weld_family") for n in (a, b)}
    check(families in ({"steel"}, {"aluminium"}), "weld requires steel to steel or aluminium to aluminium")
    hint = as_point(row["hint"])
    options = []
    for score, plane in connection_planes(ctx, a, b, hint):
        faces = plane.shape.Faces()
        if len(faces) == 1:
            options.append((score, (plane, None)))
        else:
            for face in faces:
                separate = Plane(plane.a, plane.b, plane.fa, plane.fb, plane.gap, face)
                options.append((distance(face, hint), (separate, None)))
    for pair in concentric_pairs(ctx, a, b, FIT, min_gap=-FIT):
        if pair.gap / 2 + pair.off > FIT + EPS:
            continue
        # A common material patch proves the overlap of partial sectors.
        # Otherwise only two complete bands establish the entire contact.
        fa, fb = compound(f.face for f in pair.fa), compound(f.face for f in pair.fb)
        shape = fa.intersect(fb)
        if shape.Faces() and shape.Area() > AREA:
            for face in shape.clean().Faces():
                options.append((distance(face, hint), (pair, face)))
            continue
        try:
            for group, rad in ((pair.fa, pair.f.radius), (pair.fb, pair.g.radius)):
                coverage(group, pair.p, pair.d, rad, pair.low, pair.high)
        except VerificationError:
            continue
        t = np.clip((hint - pair.p) @ pair.d, pair.low, pair.high)
        score = math.hypot(
            float((hint - pair.p) @ pair.d) - t, separated(hint, pair.p, pair.d) - pair.f.radius
        )
        options.append((score, (pair, None)))
    options.extend(_curved_contacts(ctx, a, b, hint))
    pair, shape = unique(options, "weld interface")
    if isinstance(pair, dict):
        data = pair
    elif isinstance(pair, Plane):
        data = plane_strength(pair)
    else:
        data = pair.data()
        axis, radius = pair.d, pair.f.radius
        if shape is not None:
            area, center, inertia = props(shape)
            J = float(axis @ inertia @ axis)
            rmax = maximum_radius(shape, center, axis)
        else:
            area = math.tau * radius * (pair.high - pair.low)
            center = pair.p + axis * (pair.low + pair.high) / 2
            J, rmax = area * radius * radius, radius
        data.update(
            surface="cylinder",
            n=axis.tolist(),
            area=area,
            center=center.tolist(),
            J=J,
            max_r=rmax,
            x_span=[data["x0"], data["x1"]],
        )
    check(data["area"] >= 12.0 - EPS, "weld area below 12 mm²", value=data["area"], min_value=12.0)
    data.update(step=schedule[key] if schedule is not None else None, hardware={})
    runner.accept(jid, data, [] if isinstance(pair, dict) else [pair], rigid=True)


def hardware_shank(ctx, unit):
    spec = ctx.parts[unit].standard
    check(spec.get("role") in ("screw", "pin"), "not a catalogue screw or pin")
    o, d = local_axis(ctx, unit)
    radius = spec["shank_mm"] / 2
    length = spec["length_mm"]
    fs = [
        f
        for f in feature(ctx, unit, "cylinder")
        if not f.bore
        and aligned(f.axis, d)
        and abs(f.radius - radius) <= FIT + EPS
        and line_margin(f, o, d, 0.0, length) <= HINT + EPS
    ]
    coverage(fs, o, d, radius, 0.0, length)
    return spec, o, d, fs


def hardware_ranges(ctx, host, o, d, spec, kind):
    """All uninterrupted full-circumference cylindrical mating segments."""
    nominal = spec["shank_mm"]
    length = spec["length_mm"]
    tolerance = spec["thread_tol_mm"] if kind == "thread" else spec["max_hole_delta_mm"]
    used = set()
    for f in feature(ctx, host, "cylinder"):
        if f.index in used or not f.bore or not aligned(f.axis, d):
            continue
        error = 2 * f.radius - nominal
        if (abs(error) > tolerance + EPS or kind == "pin" and error < -EPS
                or kind == "through" and error <= EPS):
            continue
        lo, hi = overlap((0.0, length), axial_range(f, o, d))
        # The minor diameter is bilateral. Eccentricity and negative radial
        # clearance must fit together within ONE contact resolution.
        allowance = error / 2 + (FIT if kind == "thread" else 0.)
        if hi <= lo + EPS or line_margin(f, o, d, lo, hi) > min(allowance, HINT) + EPS:
            continue
        group = continuous_group(ctx, host, f)
        used.update(g.index for g in group)
        spans = merge_spans([overlap((0.0, length), axial_range(g, o, d)) for g in group])
        if len(spans) != 1:
            continue
        lo, hi = spans[0]
        try:
            coverage(group, o, d, f.radius, lo, hi)
        except VerificationError:
            continue
        yield dict(
            lo=lo, hi=hi, diametral=error, ids=[f.index for f in group], length=hi - lo, faces=group
        )


def thread(runner, jid):
    ctx = runner.ctx
    row = ctx.joints[jid]
    unit, host = row["parts"]
    spec, o, d, fs = hardware_shank(ctx, unit)
    check(spec["role"] == "screw", "thread requires a screw")
    check("direction" not in row or aligned(direction(row["direction"]), d), "wrong screw axis")
    options = [
        (min(distance(f.face, row["hint"]) for f in band["faces"]), band)
        for band in hardware_ranges(ctx, host, o, d, spec, "thread")
    ]
    band = unique(options, "minor-diameter thread")
    interval(band["length"], spec["engagement_mm"], spec["length_mm"], "thread engagement")
    data = dict(
        axis=d.tolist(),
        origin=o.tolist(),
        length=band["length"],
        diameter=spec["shank_mm"],
        diametral=band["diametral"],
        span=[band["lo"], band["hi"]],
        ia=[f.index for f in fs],
        ib=band["ids"],
    )
    runner.accept(jid, data)


def retention(ctx, unit, hosts, axis):
    candidates = {-1: [], 1: []}
    for host in hosts:
        if host == unit or not any(nx.has_path(ctx.reg.graph, host, end) for end in hosts[:2]):
            continue
        for _, p in plane_candidates(ctx, unit, host, 0.20, axis):
            candidates[1 if p.n @ axis > 0 else -1].append(p)
    check(all(candidates.values()), "pin lacks solid retention at both ends", hardware_part=unit)
    first, second = (min(v, key=lambda p: p.gap) for v in candidates.values())
    gap = first.gap + second.gap
    interval(gap, 0.0, 0.20, "pin axial float")
    return gap, [first, second]


def _reaches_plane(ctx, host, band, side, plane, o, d):
    """A straight bore may end in a measured, full cone at its mouth.

    Check only gaps at an actual interface. A relief, missing wall or step
    cannot substitute for a chamfer. The cone never adds bearing length.
    """
    end = band[side]
    if abs(end - plane) <= FIT + EPS:
        return True
    if (end - plane) * (1 if side == "lo" else -1) < 0:
        return False
    if not hasattr(ctx, "_bore_cones"):
        ctx._bore_cones = {}
    if host not in ctx._bore_cones:
        ctx._bore_cones[host] = [f for f in ctx.world[host].Faces() if f.geomType() == "CONE"]
    edges = {e for f in band["faces"] for e in f.face.Edges()}
    bore = band["faces"][0]
    coverage_fraction = 0.
    for face in ctx._bore_cones[host]:
        if not any(e in edges for e in face.Edges()):
            continue
        cone = BRepAdaptor_Surface(face.wrapped).Cone()
        axis = np.asarray(cone.Axis().Direction().Coord())
        if not aligned(axis, bore.axis):
            continue
        p = np.asarray(cone.Location().Coord())
        beta, radius = cone.SemiAngle(), cone.RefRadius()
        v0, v1 = face.uvBounds()[2:]
        (ri, a), (ro, b) = sorted(
            ((radius + v*math.sin(beta), p + v*math.cos(beta)*axis) for v in (v0, v1)),
            key=lambda item: item[0])
        if (ro <= ri or abs(ri - bore.radius) > FIT + EPS
                or abs((a-o) @ d - end) > FIT + EPS or abs((b-o) @ d - plane) > FIT + EPS
                or max(separated(q, bore.p, bore.axis) for q in (a, b)) > FIT + EPS):
            continue
        coverage_fraction += face.Area() / (math.pi * (ri + ro) * (v1-v0))
    return abs(coverage_fraction - 1.) <= 1.e-7


def bridge(ctx, row, unit, patch):
    a, b = row["parts"]
    spec, o, d, fs = hardware_shank(ctx, unit)
    pin = spec["role"] == "pin"
    check(aligned(d, patch.n), "fastener is not normal to mating face", hardware_part=unit)
    t = float(((patch.fa[0].p - o) @ patch.n) / (d @ patch.n))
    length = spec["length_mm"]
    check(EPS < t < length - EPS, "shank does not cross the clamped interface", hardware_part=unit)
    crossed = o + t * d
    front = 0 if d @ patch.n > 0 else 1
    parts = [a, b] if front == 0 else [b, a]
    options = []
    gap = None
    extra = []
    if pin:
        gap, extra = retention(ctx, unit, list(dict.fromkeys([a, b] + row.get("stops", []))), d)
    else:
        seat = [
            p
            for _, p in plane_candidates(ctx, unit, parts[0], FIT, n=d)
            if abs(float((p.fa[0].p - o) @ d)) <= FIT + EPS
        ]
        check(seat, "no actual screw-head bearing area", hardware_part=unit)
        extra += seat
    for ix, host in enumerate(parts):
        kind = "pin" if pin else ("through" if ix == 0 else "thread")
        hits = []
        for band in hardware_ranges(ctx, host, o, d, spec, kind):
            if kind == "thread" and band["length"] < spec["engagement_mm"] - EPS:
                continue
            if not _reaches_plane(ctx, host, band, "lo" if ix else "hi", t, o, d):
                continue
            if not ix and not pin and not _reaches_plane(ctx, host, band, "lo", 0., o, d):
                continue
            hits.append(band)
        check(
            len(hits) == 1,
            "missing or ambiguous hole across fastening interface",
            hardware_part=unit,
            host=host,
            hole=kind,
        )
        options.append(hits[0])
    if not pin:
        threads = [
            jid for jid, j in ctx.joints.items() if j["type"] == "thread" and j["parts"][0] == unit
        ]
        if threads:
            check(
                len(threads) == 1
                and threads[0] in ctx.valid_joints
                and ctx.joints[threads[0]]["parts"][1] == parts[1]
                and ctx.mates[threads[0]]["ib"] == options[1]["ids"],
                "screw engagement conflicts with its thread index",
                hardware_part=unit,
            )
    if front:
        options.reverse()
    data = dict(
        origin=o.tolist(),
        axis=d.tolist(),
        diameter=spec["shank_mm"],
        center=crossed.tolist(),
        lengths=[s["length"] for s in options],
        ranges=[[s["lo"], s["hi"]] for s in options],
        diametral=[s["diametral"] for s in options],
        ia=[f.index for f in fs],
        ib=[s["ids"] for s in options],
        axial_gap=gap,
        role=spec["role"],
        seats=[p.data() for p in extra],
    )
    return data, extra


def fixed(runner, jid):
    ctx = runner.ctx
    row = ctx.joints[jid]
    hardware = row.get("hardware", [])
    a, b = row["parts"]
    check(
        all(not ctx.parts[n].standard or ctx.parts[n].role == "stator" for n in (a, b)),
        "standard component cannot be clamped this way",
    )
    check(
        len(hardware) >= 2 and len(hardware) == len(set(hardware)),
        "each joint requires two distinct screws",
    )
    patch = unique(connection_planes(ctx, a, b, row["hint"]), "clamped interface")
    data = plane_strength(patch)
    mounts = {}
    extras = []
    for unit in hardware:
        check(
            unit not in (a, b) and unit not in runner.hardware,
            "duplicate or reused fastener",
            hardware_part=unit,
        )
        m, contacts = bridge(ctx, row, unit, patch)
        for other in mounts.values():
            dist = separated(np.array(other["origin"]), np.array(m["origin"]), np.array(m["axis"]))
            check(dist >= HINT - EPS, "coincident fastening axes", value=dist, min_value=HINT)
        mounts[unit] = m
        extras.extend(contacts)
    screws = sum(item["role"] == "screw" for item in mounts.values())
    check(screws >= 2, "fewer than two measured screws", value=screws, min_value=2)
    pins = len(mounts) - screws
    pilot = None
    if not pins:
        for candidate in concentric_pairs(ctx, a, b, 0.02):
            if not aligned(candidate.d, patch.n) or candidate.high - candidate.low <= 0.001 + EPS:
                continue
            try:
                for group, f in ((candidate.fa, candidate.f), (candidate.fb, candidate.g)):
                    coverage(group, candidate.p, candidate.d, f.radius, candidate.low, candidate.high)
            except VerificationError:
                continue
            pilot = candidate
            break
        check(pilot is not None, "no locating pin or valid pilot")
    data.update(hardware=mounts, screws=screws, pins=pins, pilot=pilot.data() if pilot else None)
    runner.accept(jid, data, [patch] + ([pilot] if pilot else []), rigid=True)
    for unit, m in mounts.items():
        for idx, host in enumerate((a, b)):
            ctx.allow(jid, unit, host, m["ia"], m["ib"][idx], rigid=True)
        runner.hardware[unit] = jid
        ctx.body_of[unit] = ctx.body_of.get(a)
    for p in extras:
        ctx.allow(jid, p.a, p.b, list(p.key[1]), list(p.key[3]))


def spline_stops(runner, jid):
    """Each stop must be rooted to the other half independently of this spline."""
    ctx, row = runner.ctx, runner.ctx.joints[jid]
    check(ctx.gear.get(jid, {}).get("ok"), "missing measured spline pair")
    a, b = row["parts"]
    stops = row.get("stops")
    check(stops, "fixed spline requires candidate end stops")
    candidates = []
    for moving, other in ((a, b), (b, a)):
        sides = {-1: [], 1: []}
        for sid, m in ctx.mates.items():
            if not m.get("ok"):
                continue
            kind = ctx.joints[sid]["type"]
            if not (kind == "stop" or kind in ("seat", "bearing") and m.get("kind") == "stop"):
                continue
            pair = runner.geometry[sid][0]
            reverse = kind in ("seat", "bearing")
            limited, block = (pair.b, pair.a) if reverse else (pair.a, pair.b)
            if not (
                block in stops
                and nx.has_path(ctx.reg.graph, limited, moving)
                and nx.has_path(ctx.reg.graph, block, other)
            ):
                continue
            if pair.gap > 0.20 + EPS or not aligned(pair.n, X):
                continue
            normal = -pair.n if reverse else pair.n
            sides[1 if normal[0] > 0 else -1].append((pair.gap, sid, pair, reverse))
        if not all(sides.values()):
            continue
        best = [min(item[0] for item in values) for values in sides.values()]
        active = [item for k, gap in zip((-1, 1), best) for item in sides[k] if item[0] <= gap + FIT + EPS]
        candidates.append((sum(best), moving, active))
    check(candidates, "no two opposed stops independently retained by opposite spline half")
    gap, moving, active = min(candidates, key=lambda entry: entry[0])
    interval(gap, 0.0, 0.20, "fixed spline axial travel")
    return moving, active, gap


def fixed_spline(runner, jid, measured):
    from .gears import spline_gaps

    ctx = runner.ctx
    row = ctx.joints[jid]
    gear = ctx.gear[jid]
    moving, active, gap = measured
    sides = []
    rows = []
    for _, sid, pair, reverse in active:
        sides.append(dict(pair.data(), joint=sid, inverted=reverse))
        rows.extend(pair.rows(invert=reverse))
        # A whole annulus may have just one seam vertex per boundary.
        # Add points on the *trimmed, common* arcs. The gap inequalities
        # at those material points cannot invent contact across a slot.
        normal = -pair.n if reverse else pair.n
        for edge in pair.shape.Edges():
            if edge.geomType() == "CIRCLE" and edge.Length() >= 0.5*math.pi*edge.radius():
                for t in (.25, .5, .75):
                    pt = np.asarray(edge.positionAt(t).toTuple())
                    offset = pair.offset_at(pt)
                    if reverse:
                        pt = pt + offset*pair.n
                    rows.append((pt,normal,max(0., offset)))
    points, normals, gaps = spline_gaps(ctx, jid, moving)
    check(
        len(points) > 0 and len(points) == len(normals) == len(gaps),
        "missing measured spline flank gaps",
    )
    rows.extend(zip(points, normals, gaps))
    # Both sets of tooth boundaries are real constraints. The opposing row
    # reverses its normal when expressed on this body. Moving a force witness
    # along that same normal leaves its moment arm cross product unchanged.
    opposite = next(name for name in row["parts"] if name != moving)
    other_points, other_normals, other_gaps = spline_gaps(ctx, jid, opposite)
    check(
        len(other_points) > 0 and len(other_points) == len(other_normals) == len(other_gaps),
        "missing opposing spline flank gaps",
    )
    rows.extend(zip(other_points, -np.asarray(other_normals), other_gaps))
    origin = as_point(gear["centers"][row["parts"].index(moving)])
    valid = small_motion(ctx, "spline/" + jid, row["parts"], rows, origin, [])
    check(valid, "fixed spline does not restrain all non-working degrees of freedom")
    data = dict(
        stops=sides,
        axial_gap=gap,
        moving=moving,
        origin=origin.tolist(),
        axis=X.tolist(),
        tooth_witnesses=[len(points), len(other_points)],
    )
    runner.accept(jid, data, rigid=True)
    ctx.reg.graph.add_edge(*row["parts"])


def splines(runner):
    ctx = runner.ctx
    pending = [
        jid for jid, r in ctx.joints.items() if r["type"] == "spline" and r.get("mode") == "fixed"
    ]
    # Resolve dependencies monotonically. A closed ring of unretained splines is
    # never allowed to prove its own axial restraint.
    while pending:
        progress = False
        errors = {}
        for jid in pending[:]:
            ctx.valid_joints.discard(jid)
            try:
                measured = spline_stops(runner, jid)
            except Exception as exc:
                errors[jid] = exc
                continue
            runner.attempt(jid, lambda: fixed_spline(runner, jid, measured))
            pending.remove(jid)
            progress = True
        if not progress:
            for jid in pending:
                runner.reject(jid, errors[jid])
            break
