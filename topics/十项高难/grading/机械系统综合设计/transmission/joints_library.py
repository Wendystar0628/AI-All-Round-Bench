"""Measured standard-part mounting. Library dimensions choose the physical tests."""

from __future__ import annotations

import math
import cadquery as cq
import numpy as np

from common.joints import axial_range
from .joints_geometry import (
    X,
    ANGLE,
    AREA,
    EPS,
    FIT,
    HINT,
    DIM,
    VerificationError,
    aligned,
    annulus,
    as_point,
    check,
    compound,
    coverage,
    cylinder_contact,
    circular_end_limits,
    cylindrical_faces,
    distance,
    face_contact,
    feature,
    full_ring_faces,
    ring_layers,
    interval,
    line_margin,
    local_candidates,
    maximum_radius,
    cyl_pair,
    merge_spans,
    unique,
)

SPRINGS = {"return_spring", "parking_spring"}
SEALS = {"rotary_seal", "piston_seal"}
RINGS = SEALS | {"snap_ring", "o_ring", "oil_seal"}


def local_axis(ctx, name):
    pose = np.asarray(ctx.parts[name].initial)
    return pose[:3, 3], pose[:3, 0]


def installed_spring(ri, ro, length):
    # Work in the library frame. A rigid pose must never scale the installed part.
    return cq.Workplane("YZ").circle(ro).circle(ri).extrude(length).val()


def spring_plane(ctx, row, origin, axis, ri, ro):
    host = row["parts"][1]
    end = row["end"]
    n = axis if not end else -axis
    hint = as_point(row["hint"])
    candidates = {}
    planes = {f.index: f for f in feature(ctx, host, "plane")}
    for f in planes.values():
        if not aligned(f.axis, n) or n @ f.axis < 0:
            continue
        x = float(((f.p - origin) @ f.axis) / (axis @ f.axis))
        if (not end and abs(x) > FIT + EPS) or (end and x <= EPS):
            continue
        center = origin + x * axis
        layers = ring_layers(ctx, host, center, n, ri, ro)
        if len(layers) != 1:
            continue
        _, raised, ids = layers[0]
        if f.index not in ids:
            continue
        # Spring length is fixed by the first finite contact, including any
        # tilt. Do not credit extra stroke from a lower, split seat.
        x += raised if not end else -raised
        if (not end and abs(x) > FIT + EPS) or (end and x <= EPS):
            continue
        score = distance(annulus(origin + x * axis, axis, ri, ro), hint)
        candidates.setdefault(tuple(ids), (score, (x, ids)))
    return unique(list(candidates.values()), "complete spring end seat")


def seat_spring(runner, unit, rows, seats):
    ctx = runner.ctx
    spec = ctx.parts[unit].standard
    o, d = local_axis(ctx, unit)
    ri, ro = spec["inner_diameter_mm"] / 2, spec["outer_diameter_mm"] / 2
    record = dict(
        ok=False,
        origin=o.tolist(),
        axis=d.tolist(),
        inner=ri,
        outer=ro,
        free=spec["free_length_mm"],
        solid=spec["solid_length_mm"],
        k=spec["k_N_mm"],
        locators=[],
        parts=[],
    )
    ctx.spring_data[unit] = record
    ends = [r.get("end") for _, r in rows]
    check(
        len(rows) == 2 and all(type(v) is int for v in ends) and sorted(ends) == [0, 1],
        "spring must name exactly one seat at each end",
    )
    rows = sorted(rows, key=lambda item: item[1]["end"])
    hosts = [row["parts"][1] for _, row in rows]
    record.update(parts=hosts)
    check(
        hosts[0] != hosts[1]
        and all(h in ctx.body_of for h in hosts)
        and ctx.body_of[hosts[0]] != ctx.body_of[hosts[1]],
        "spring ends require different physical bodies",
    )
    if spec["role"] == "parking_spring":
        check(abs(d @ X) <= ANGLE + EPS, "parking spring not in YZ plane")
        motion = {ctx.bodies[ctx.body_of[h]]["motion"] for h in hosts}
        check(
            motion <= {"base", "park_slide"} and "park_slide" in motion,
            "parking spring must bear on fixed or translating seats",
        )
    else:
        check(aligned(d, X), "return spring not parallel to X")
    measured = [spring_plane(ctx, row, o, d, ri, ro) for jid, row in rows]
    start, finish = (plane[0] for plane in measured)
    length = finish - start
    record.update(length=length, force_N=record["k"] * (record["free"] - length))
    interval(length, record["solid"], record["free"], "installed spring length")
    # The submitted spring origin is fixed. A seat offset cannot be added
    # to a second contact allowance at either end of the installed spring.
    if start:
        for end, host in enumerate(hosts):
            p = o + end * length * d
            ids = full_ring_faces(ctx, host, p, -d if end else d, ri, ro)
            check(ids == measured[end][1], "spring seat differs at the installed position")
    ctx.set_solid(unit, installed_spring(ri, ro, length))
    ctx.body_of[unit] = ctx.body_of[hosts[0]]
    for end, (jid, row) in enumerate(rows):
        n = d if end else -d
        p = o + end * length * d
        face_ids = full_ring_faces(ctx, unit, p, n, ri, ro)
        data = dict(
            end=end,
            axis=d.tolist(),
            origin=o.tolist(),
            length=length,
            n=n.tolist(),
            center=p.tolist(),
            area=math.pi * (ro * ro - ri * ri),
            ia=face_ids,
            ib=measured[end][1],
        )
        runner.accept(jid, data)
    # A bad additional locator does not erase a physically supported spring.
    for jid, row in seats:

        def locate():
            pair = cylinder_contact(ctx, row)
            host = row["parts"][1]
            check(
                ctx.body_of.get(host) in (ctx.body_of[h] for h in hosts),
                "locator is not attached to either end seat",
            )
            interval(pair.gap, 0.03, 0.15, "spring locator diametral clearance")
            interval(pair.high - pair.low, 1.0, record["free"], "spring locator overlap")
            spans = merge_spans([axial_range(f, o, d) for f in pair.fb])
            check(len(spans) == 1, "discontinuous spring locator")
            lo, hi = spans[0]
            check(lo <= DIM + EPS or hi >= length - DIM - EPS, "locator does not reach a spring end")
            coverage(pair.fb, o, d, pair.g.radius, max(0.0, lo), min(length, hi))
            data = pair.data()
            data.update(kind="locator", host=host, lo=lo, hi=hi, axis=d.tolist(), origin=o.tolist())
            runner.accept(jid, data, [pair])
            record["locators"].append(
                dict(host=host, diametral=pair.gap, lo=lo, hi=hi, joint=jid, inner=bool(pair.f.bore))
            )

        runner.attempt(jid, locate)
    check(record["locators"], "no verified radial spring locator")
    record["ok"] = True
    return record


def springs(runner):
    ctx = runner.ctx
    for unit, part in ctx.parts.items():
        if part.standard.get("role") not in SPRINGS or unit in ctx.spring_data:
            continue
        rows = [
            (jid, j) for jid, j in ctx.joints.items() if j["parts"][0] == unit and j["type"] == "spring"
        ]
        seats = [
            (jid, j) for jid, j in ctx.joints.items() if j["parts"][0] == unit and j["type"] == "seat"
        ]
        try:
            d = seat_spring(runner, unit, rows, seats)
            ctx.emit(
                "mount",
                unit,
                True,
                parts=[unit, *d["parts"]],
                kind=part.role,
                value=d["length"],
                min_value=d["solid"],
                max_value=d["free"],
                force_N=d["force_N"],
                locators=d["locators"],
            )
        except Exception as e:
            for jid, _ in rows + seats:
                if jid not in ctx.mates:
                    runner.reject(jid, e)
            rec = ctx.spring_data.get(unit, {})
            runner.failure(
                "mount",
                unit,
                e,
                parts=[unit, *rec.get("parts", [])],
                kind=part.role,
                length=rec.get("length"),
            )


def radial_band(ctx, name, origin, axis, diameter, bore, width, *, full=True, delta=DIM):
    faces = list(cylindrical_faces(ctx, name, origin, axis, diameter / 2, bore, tol=delta / 2))
    faces = [
        f
        for f in faces
        if axial_range(f, origin, axis)[0] < width - EPS and axial_range(f, origin, axis)[1] > EPS
    ]
    check(faces, "no matching seat cylinder", required_diameter=diameter, bore=bool(bore))
    radii = [f.radius for f in faces]
    check(max(radii) - min(radii) <= FIT + EPS, "stepped nominally constant cylinder")
    coverage(faces, origin, axis, radii[0], 0, width, complete=full)
    return faces


def unbroken_land(band, o, d, low, high, end):
    """The guide ends at the first cut, not necessarily at a STEP face edge."""
    from common.geometry import bounds

    seed = band[0]
    try:
        coverage(band, o, d, seed.radius, low, high)
        return low, high
    except VerificationError:
        # A feed drilling can trim the middle of the very same finite face while
        # leaving an uninterrupted cylindrical guide against each ring flank.
        axis = seed.axis if seed.axis @ d > 0 else -seed.axis
        start = seed.p + axis * ((o + low * d - seed.p) @ d) / (d @ axis)
        target = cq.Solid.makeCylinder(
            seed.radius, (high - low) / (d @ axis), tuple(start), tuple(axis)
        )
        lateral = next(f for f in target.Faces() if f.geomType() == "CYLINDER")
        holes = lateral.cut(compound(s.face for s in band))
        frame = cq.Plane(tuple(o), normal=tuple(d))
        for aperture in holes.Faces():
            if aperture.Area() <= AREA:
                continue
            lower, upper = bounds(aperture.transformShape(frame.fG))[:, 2]
            if end:
                high = min(high, float(lower))
            else:
                low = max(low, float(upper))
        check(high > low + EPS, "groove flank has no uninterrupted cylindrical land", end=end)
        coverage(band, o, d, seed.radius, low, high)
        return low, high


def side_lands(ctx, name, o, d, width, seat_radius, inner, role, spec):
    """Measure both shoulders and the uncut cylinder immediately beyond each one."""
    planes, lands, diameters, extents = [], [], [], []
    for end in (0, 1):
        x = end * width
        sign = 1 if end else -1
        side = -sign * d
        candidates = []
        for f in feature(ctx, name, "cylinder"):
            if f.bore != inner or not aligned(f.axis, d):
                continue
            if (f.radius - seat_radius) * (-1 if inner else 1) <= EPS:
                continue
            f = circular_end_limits(f)
            lo, hi = axial_range(f, o, d)
            if line_margin(f, o, d, lo, hi) > HINT + EPS:
                continue
            gap = (lo - x) if end else (x - hi)
            if not -EPS <= gap <= DIM + EPS:
                continue
            if role == "snap_ring":
                if abs(2 * f.radius - spec["land_diameter_mm"]) > DIM + EPS:
                    continue
            else:
                # Only the actual mate diameter determines final compliance.
                approx = (2 * f.radius - spec["contact_diameter_mm"]) * (1 if inner else -1)
                if not 0.03 - DIM - EPS <= approx <= 0.15 + DIM + EPS:
                    continue
            candidates.append((gap, f, lo, hi))
        check(candidates, "missing cylindrical land alongside groove", end=end)
        candidates.sort(key=lambda t: t[0])
        gap, seed, lo, hi = candidates[0]
        same = [
            (f, start, stop)
            for val, f, start, stop in candidates
            if abs(val - gap) <= FIT + EPS and abs(seed.radius - f.radius) <= FIT + EPS
        ]
        ri, ro = sorted((seed.radius, seat_radius))
        flank = full_ring_faces(ctx, name, o + (x + sign * gap) * d, side, ri, ro)
        planes.append(flank)
        # The immediate land must be continuous around the full circumference.
        low, high = max(p[1] for p in same), min(p[2] for p in same)
        check(high > low + EPS, "land has no axial length", end=end)
        band = [p[0] for p in same]
        low, high = unbroken_land(band, o, d, low, high, end)
        lands.append([f.index for f in band])
        diameters.append(2 * seed.radius)
        extents.append([low, high])
    actual_width = extents[1][0] - extents[0][1]
    interval(actual_width, width - DIM, width + DIM, "groove width")
    return dict(
        flanks=planes,
        lands=lands,
        land_diameters=diameters,
        land_spans=extents,
        groove_width=actual_width,
    )


def radial_seat(ctx, row, pair=None):
    unit, host = row["parts"]
    spec = ctx.parts[unit].standard
    o, d = local_axis(ctx, unit)
    role = spec["role"]
    width = spec.get("groove_width_mm", spec.get("width_mm"))
    if pair is None:
        pair = cylinder_contact(ctx, row)
    check(aligned(d, pair.d), "non-axial library mounting")
    # Reject an undersize bore even if its catalogue dimensional tolerance is larger.
    interval(pair.gap, 0.0, DIM, "catalogue seat diametral fit")
    check(
        pair.off - pair.gap / 2 <= FIT + EPS,
        "catalogue ring interferes with its mating cylinder",
        radial_clearance=pair.gap / 2,
        offset=pair.off,
    )
    coverage(pair.fb, o, d, pair.g.radius, 0., width, complete=False)
    data = pair.data()
    data.update(
        axis=d.tolist(),
        origin=o.tolist(),
        radius=pair.f.radius,
        host=host,
        counter_diameter=2 * pair.g.radius,
    )
    if role == "oil_seal":
        kind = "contact" if pair.f.bore else "groove"
        nominal = spec["shaft_diameter_mm" if pair.f.bore else "bore_diameter_mm"]
    else:
        inner = spec["side"] == "I"
        kind = "contact" if pair.f.bore == inner else "groove"
        check(kind != "contact" or role in SEALS, "snap ring free edge is not a sliding seal")
        nominal = spec["contact_diameter_mm" if kind == "contact" else "seat_diameter_mm"]
    check(abs(2 * pair.f.radius - nominal) <= FIT + EPS, "wrong catalogue mating surface")
    radial_band(ctx, host, o, d, nominal, pair.g.bore, width)
    data["kind"] = kind
    if kind == "groove" and role != "oil_seal":
        data.update(side_lands(ctx, host, o, d, width, pair.g.radius, inner, role, spec))
    return data, pair


def shoulder_seat(ctx, row):
    """A shoulder hint identifies the entire groove only if both flanks really exist."""
    unit, host = row["parts"]
    spec = ctx.parts[unit].standard
    o, d = local_axis(ctx, unit)
    flank = face_contact(ctx, row, limit=DIM, axis=d)
    bore = spec["side"] == "E"
    radius = spec["seat_diameter_mm"] / 2
    width = spec["groove_width_mm"]
    left = list(cylindrical_faces(ctx, unit, o, d, radius, bore))
    right = radial_band(ctx, host, o, d, 2 * radius, not bore, width)
    check(left, "groove cannot be located at this shoulder")
    pair = cyl_pair(ctx, unit, host, left[0], right[0])
    data, _ = radial_seat(ctx, row, pair)
    index = int(flank.n @ d > 0)
    check(
        data["kind"] == "groove" and set(data["flanks"][index]).intersection(flank.key[3]),
        "hinted face is not a groove shoulder",
    )
    return data, pair


def stop_width(pair, o, d, ri, ro):
    """Longest unbroken annular width, excluding only the ring's own manufactured gap."""
    face = pair.fa[0]
    pos = o + d * float(((face.p - o) @ face.axis) / (d @ face.axis))
    strip = annulus(pos, d, ri, ro).intersect(compound(f.face for f in pair.fa))
    check(strip.intersect(pair.shape).Area() > AREA, "stop does not reach the free portion of the ring")
    missing = strip.cut(pair.shape)
    uncovered = []
    for f in missing.Faces():
        if f.Area() > AREA:
            uncovered.append((distance(f, pos), maximum_radius(f, pos, d)))
    cursor = ri
    result = 0.0
    for lo, hi in merge_spans(uncovered):
        result = max(result, lo - cursor)
        cursor = max(cursor, hi)
    return max(0.0, result, ro - cursor)


def axial_seat(ctx, row):
    unit, host = row["parts"]
    spec = ctx.parts[unit].standard
    o, d = local_axis(ctx, unit)
    pair = face_contact(ctx, row, limit=0.40, axis=d)
    data = pair.data()
    data.update(kind="stop", axis=d.tolist(), origin=o.tolist(), host=host)
    if spec["role"] == "snap_ring":
        ri, ro = sorted((spec["land_diameter_mm"] / 2, spec["edge_diameter_mm"] / 2))
        data["width"] = stop_width(pair, o, d, ri, ro)
    return data, pair


def o_ring(ctx, row):
    unit, host = row["parts"]
    spec = ctx.parts[unit].standard
    o, d = local_axis(ctx, unit)
    ri = (spec["pitch_diameter_mm"] - spec["groove_width_mm"]) / 2
    ro = ri + spec["groove_width_mm"]
    depth = spec["groove_depth_mm"]
    # The hint may select either the groove floor or one of its two side walls.
    hint_a = [
        f for kind in ("cylinder", "plane") for _, f in local_candidates(ctx, unit, kind, row["hint"])
    ]
    hint_b = [
        f
        for kind in ("cylinder", "plane")
        for _, f in local_candidates(ctx, host, kind, row["other_hint"])
    ]
    check(hint_a and hint_b, "O-ring hints are not on the installed mating surfaces")
    candidates = []
    for sign in (-1, 1):
        center = o + d * (depth if sign == 1 else 0.0)
        try:
            ia = full_ring_faces(ctx, unit, center, sign * d, ri, ro)
            ib = full_ring_faces(ctx, host, center, -sign * d, ri, ro)
        except VerificationError:
            continue
        groove = []
        for r, bore in ((ri, True), (ro, False)):
            try:
                walls = radial_band(ctx, host, o, d, 2 * r, not bore, depth)
            except VerificationError:
                break
            radial_gap = (r - walls[0].radius) if bore else (walls[0].radius - r)
            interval(2 * radial_gap, 0.0, DIM, "O-ring side fit")
            matching = list(cylindrical_faces(ctx, unit, o, d, r, bore))
            groove.append(([f.index for f in matching], [g.index for g in walls]))
        is_groove = len(groove) == 2
        patches = [(ia, ib)] + (groove if is_groove else [])
        if not any(
            any(f.index in left for f in hint_a) and any(g.index in right for g in hint_b)
            for left, right in patches
        ):
            continue
        if is_groove:
            profile = [
                g
                for g in feature(ctx, host, "cylinder")
                if any(g.index in right for _, right in groove)
            ]
            for g in profile:
                lo, hi = axial_range(g, o, d)
                check(
                    abs((lo if sign > 0 else hi) - (0 if sign > 0 else depth)) <= DIM + EPS,
                    "groove walls do not terminate at the O-ring cover",
                )
            actual_ri = next(f.radius for f in profile if not f.bore)
            actual_ro = next(f.radius for f in profile if f.bore)
            interval(actual_ro - actual_ri, ro - ri - DIM, ro - ri + DIM, "O-ring groove width")
            interval(actual_ro + actual_ri, ro + ri - DIM, ro + ri + DIM, "O-ring pitch diameter")
        data = dict(
            kind="groove" if is_groove else "contact",
            axis=d.tolist(),
            origin=o.tolist(),
            n=(sign * d).tolist(),
            center=center.tolist(),
            area=math.pi * (ro * ro - ri * ri),
            gap=0.0,
            ia=ia,
            ib=ib,
            wall_faces=groove if is_groove else [],
            host=host,
            inner=ri,
            outer=ro,
            radius=(ri + ro) / 2,
            x0=min(o[0], o[0] + d[0] * depth),
            x1=max(o[0], o[0] + d[0] * depth),
        )
        candidates.append((0.0, (data, None)))
    return unique(candidates, "O-ring groove or complete cover")


def seat(runner, jid):
    ctx, row = runner.ctx, runner.ctx.joints[jid]
    unit, host = row["parts"]
    role = ctx.parts[unit].standard.get("role")
    check(role in RINGS | {"pin"}, "seat requires an eligible catalogue part")
    if role == "o_ring":
        data, pair = o_ring(ctx, row)
    elif role == "pin":
        data, pair = axial_seat(ctx, row)
    else:
        if any(True for _ in local_candidates(ctx, unit, "cylinder", row["hint"])):
            data, pair = radial_seat(ctx, row)
        else:
            check(role in SEALS | {"snap_ring"}, "missing matching seal cylinder")
            try:
                data, pair = shoulder_seat(ctx, row)
            except VerificationError:
                if role != "snap_ring":
                    raise
                data, pair = axial_seat(ctx, row)
    groove = data["kind"] == "groove"
    # Grooves and O-ring covers have dedicated local contact patches. Never grant
    # a general collision waiver to the fastener, host or a whole body.
    if groove:
        check(host in ctx.body_of, "groove without rigid host")
    runner.accept(jid, data, [pair] if pair else [], rigid=groove)
    if groove:
        ctx.body_of[unit] = ctx.body_of[host]
        if "flanks" in data:
            d = np.asarray(data["axis"])
            for end, flank in enumerate(data["flanks"]):
                n = d if end else -d
                fs = [
                    f.index
                    for f in feature(ctx, unit, "plane")
                    if f.axis @ n > 0 and aligned(f.axis, n)
                ]
                if fs:
                    ctx.allow(jid, unit, host, fs, flank)
    for ia, ib in data.get("wall_faces", []):
        ctx.allow(jid, unit, host, ia, ib)


def ring_mount(runner, unit):
    ctx = runner.ctx
    spec = ctx.parts[unit].standard
    role = spec["role"]
    good = [
        (jid, ctx.mates[jid])
        for jid, r in ctx.joints.items()
        if r["type"] == "seat" and r["parts"][0] == unit and jid in ctx.valid_joints
    ]
    grooves = [v for _, v in good if v["kind"] == "groove"]
    contacts = [v for _, v in good if v["kind"] == "contact"]
    check(len(grooves) == 1, "catalogue ring needs exactly one measured groove", grooves=len(grooves))
    seat = grooves[0]
    host = seat["parts"][1]
    if role == "snap_ring":
        return dict(parts=[unit, host], host=host, joints=[j for j, _ in good])
    check(
        len(contacts) == 1, "seal needs exactly one measured opposing surface", contacts=len(contacts)
    )
    touch = contacts[0]
    mate = touch["parts"][1]
    check(host != mate and mate in ctx.body_of, "invalid seal counterpart")
    if role == "o_ring":
        import networkx as nx

        check(
            np.dot(seat["n"], touch["n"]) < 0 and nx.has_path(ctx.reg.graph, host, mate),
            "O-ring cover is not rigidly retained opposite groove floor",
        )
    if role in SEALS:
        sign = 1 if spec["side"] == "I" else -1
        gaps = [(diam - touch["counter_diameter"]) * sign for diam in seat["land_diameters"]]
        for gap in gaps:
            interval(gap, 0.03, 0.15, "seal guide diametral clearance")
        seat["guide_gaps"] = gaps
        mate_lo, mate_hi = sorted((np.asarray(touch["span_b"]) - seat["origin"][0]) / seat["axis"][0])
        for land, span in zip(seat["lands"], seat["land_spans"]):
            check(
                min(mate_hi, span[1]) > max(mate_lo, span[0]) + EPS,
                "seal landing not guided on each side",
            )
            jid = next(j for j, v in good if v is touch)
            ctx.allow(jid, host, mate, land, touch["ib"])
        a, b = ctx.body_of[host], ctx.body_of[mate]
        ma, mb = ctx.bodies[a]["motion"], ctx.bodies[b]["motion"]
        if role == "piston_seal":
            check(
                (ma in ("slide", "spin_slide") and ctx.bodies[a].get("parent") == b)
                or (mb in ("slide", "spin_slide") and ctx.bodies[b].get("parent") == a),
                "piston seal has no relative axial slide",
            )
        else:
            check(
                a != b and ma in ("base", "spin", "carried") and mb in ("base", "spin", "carried"),
                "rotary seal lacks a rotary pair",
            )
    return dict(
        parts=[unit, host, mate],
        host=host,
        mate=mate,
        joints=[j for j, _ in good],
        guide_gaps=seat.get("guide_gaps"),
    )
