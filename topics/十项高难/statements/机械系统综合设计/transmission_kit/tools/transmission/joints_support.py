"""Actual radial/axial reactions, bearing direction, constraint chains and rigid groups."""

from __future__ import annotations

from collections import Counter, defaultdict
import math

import cadquery as cq
import networkx as nx
import numpy as np
from common.joints import axial_range

from .joints_geometry import (
    AREA,
    DIM,
    EPS,
    FIT,
    HINT,
    X,
    VerificationError,
    aligned,
    annulus,
    as_point,
    at_x,
    check,
    compound,
    coverage,
    covers_width,
    common_seat,
    projected_union,
    cylinder_contact,
    distance,
    face_contact,
    feature,
    interval,
    merge_spans,
    props,
    separated,
    small_motion,
    span_at,
    span_length,
)
from .joints_library import local_axis


def _oil_points(ctx, owners):
    for fluid in ctx.fluid.values():
        if fluid.get("kind") != "lube":
            continue
        for seg in fluid.get("segments", ()):
            if not isinstance(seg, dict) or seg.get("host") not in owners:
                continue
            for opening in seg.get("openings", ()):
                if not isinstance(opening, dict) or opening.get("kind") not in ("outlet", "rotary"):
                    continue
                try:
                    yield as_point(opening.get("hint"))
                except (ValueError, TypeError):
                    continue
            for feat in seg.get("features", ()):
                if not isinstance(feat, dict) or feat.get("kind") not in ("drill", "annulus"):
                    continue
                for key in ("end", "entry", "wall_hint"):
                    if key in feat:
                        try:
                            yield as_point(feat[key])
                        except (ValueError, TypeError):
                            continue


def _inside_drill(ctx, void, owners):
    """Prove an aperture by a neighbouring finite cylindrical bore in this solid.

    A missing supply index is an oil failure. It does not turn a measured cross
    drilling into a broken radial support. Conversely a claimed opening cannot
    excuse a flat, cutaway, interrupted band or a non-existent bore.
    """
    center = np.asarray(void.Center().toTuple())
    for owner in owners:
        for f in feature(ctx, owner, "cylinder"):
            if not f.bore:
                continue
            if separated(center, f.p, f.axis) > f.radius + FIT:
                continue
            t = float((center - f.p) @ f.axis)
            if t < f.low - f.radius or t > f.high + f.radius:
                continue
            # The cut must have the drill's actual circular sidewall, not just
            # be enclosed by a remote or much larger hole on that shaft.
            boundary = [
                e
                for e in void.Edges()
                if e.geomType() != "LINE"
                and all(
                    distance(f.face, e.positionAt(q).toTuple()) <= FIT + EPS
                    for q in (0.01, 0.25, 0.5, 0.75, 0.99)
                )
            ]
            if not boundary:
                continue
            extra = max(1.0, f.radius)
            tool = cq.Solid.makeCylinder(
                f.radius + FIT,
                f.high - f.low + 2 * extra,
                tuple(f.p + (f.low - extra) * f.axis),
                tuple(f.axis),
            )
            if void.cut(tool).Area() <= AREA:
                return True
    return False


def _missing_allowed(ctx, shape, owners, band=None):
    """Detect real drilled openings before the separate fluid connectivity audit."""
    points = list(_oil_points(ctx, owners))
    for void in shape.Faces():
        if void.Area() <= AREA:
            continue
        if band is not None:
            p, d, lo, hi = band
            from common.geometry import bounds

            local = void.transformShape(cq.Plane(tuple(p), normal=tuple(d)).fG)
            a, b = bounds(local)[:, 2]
            check(
                a >= lo - FIT - EPS and b <= hi + FIT + EPS and b - a < hi - lo - FIT - EPS,
                "aperture crosses the full axial bearing band",
                missing_area=void.Area(),
            )
        indexed = any(distance(void, p) <= DIM + EPS for p in points)
        check(
            _inside_drill(ctx, void, owners),
            "working band interrupted outside a physical lubrication drilling",
            missing_area=void.Area(),
            indexed=indexed,
        )


def _covered(ctx, group, owner, p, d, r, lo, hi):
    owners = [owner] if isinstance(owner, str) else owner
    try:
        spans = coverage(group, p, d, r, lo, hi)
    except VerificationError:
        spans = coverage(group, p, d, r, lo, hi, complete=False)
    else:
        if len(owners) == 1:
            return
        # Several housing pieces can share one working band. The area sum
        # alone would count a repeated sector twice while missing a gap.
    if group:
        lo, hi = spans[0]
        cyl = cq.Solid.makeCylinder(r, hi - lo, tuple(p + lo * d), tuple(d))
        side = next(f for f in cyl.Faces() if f.geomType() == "CYLINDER")
        missing = side.cut(compound(s.face for s in group))
        _missing_allowed(ctx, missing, owners, (p, d, lo, hi))
        check(missing.Area() < side.Area() - AREA, "empty cylindrical bearing surface")


def bearing(runner, jid):
    ctx = runner.ctx
    row = ctx.joints[jid]
    unit, host = row["parts"]
    spec = ctx.parts[unit].standard
    check(spec.get("type") in ("BB", "BU", "NR", "TN", "TR"), "first part is not a catalogue bearing")
    side = row.get("side")
    check(side in ("inner", "outer", "minus", "plus"), "unknown bearing side")
    p, d = local_axis(ctx, unit)
    check(aligned(d, X), "bearing axis is not parallel to X")
    w = spec["width_mm"]
    tn = spec["type"] == "TN"
    divided = (
        sum(
            r["type"] == "bearing" and r["parts"][0] == unit and r.get("side") == side
            for r in ctx.joints.values()
        )
        > 1
    )
    if side in ("inner", "outer"):
        check(not tn or side == "inner", "TN has no rated outer cylindrical seat")
        pair = cylinder_contact(ctx, row)
        check(bool(pair.f.bore) == (side == "inner"), "incorrect selected bearing surface")
        expected = 0.1 if tn else 0.0
        interval(pair.gap, max(0.0, expected - DIM), expected + DIM, "bearing diametral clearance")
        check(
            pair.off - pair.gap / 2 <= FIT + EPS,
            "bearing seat intersects its mating cylinder",
            offset=pair.off,
            radial_clearance=pair.gap / 2,
        )
        if not divided:
            _covered(ctx, pair.fb, host, p, d, pair.g.radius, 0.0, w)
        data = pair.data()
        data.update(
            side=side,
            axis=d.tolist(),
            origin=p.tolist(),
            radius=pair.f.radius,
            local_range=[
                min(axial_range(f, p, d)[0] for f in pair.fb),
                max(axial_range(f, p, d)[1] for f in pair.fb),
            ],
        )
    else:
        n = d if side == "plus" else -d
        pair = face_contact(ctx, row, axis=d, n=n)
        data = pair.data()
        data.update(side=side, kind="stop", axis=d.tolist(), origin=p.tolist())
        if tn:
            check(
                pair.gap <= FIT + EPS, "TN requires seated thrust faces", value=pair.gap, max_value=FIT
            )
            if not divided:
                ring = annulus(
                    p + (w if side == "plus" else 0.0) * d,
                    d,
                    spec["inner_diameter_mm"] / 2,
                    spec["outer_diameter_mm"] / 2,
                )
                _missing_allowed(ctx, ring.cut(pair.shape), [host])
    runner.accept(jid, data, [pair])
    if side == ("minus" if tn else "outer") and host in ctx.body_of:
        ctx.body_of[unit] = ctx.body_of[host]


def _radial_data(p, d, spans, diameter, radius):
    lo, hi = spans[0][0], spans[-1][1]
    c = at_x(p, d, (lo + hi) / 2)
    points = [at_x(p, d, span_at(spans, x)).tolist() for x in (0.25, 0.75)]
    true_length = span_length(spans) / abs(d[0])
    return dict(
        origin=c.tolist(),
        axis=d.tolist(),
        x0=float(lo),
        x1=float(hi),
        center=c.tolist(),
        radius=radius,
        diameter=diameter,
        length=true_length,
        spans=spans,
        radial=True,
        radial_points=points,
        area=diameter * true_length,
    )


def _face_details(sides, sign):
    first, last = sides
    return dict(
        parts=[first["b"], last["b"]],
        area=min(first["area"], last["area"]),
        center=np.mean([first["center"], last["center"]], axis=0).tolist(),
        points=[first["center"], last["center"]],
        sign=sign,
        gap=first["gap"] + last["gap"],
    )


def _common_owner(ctx, entries):
    hosts = [r["parts"][1] for r, _ in entries]
    check(
        len({ctx.body_of[h] for h in hosts}) == 1
        and all(nx.has_path(ctx.reg.graph, hosts[0], h) for h in hosts[1:]),
        "divided bearing seat is not a single measured body",
        hosts=hosts,
    )
    return hosts


def _race(ctx, entries, p, d, w):
    """Recover one reaction band even when two bolted covers carry one race."""
    hosts = _common_owner(ctx, entries)
    pairs = [pair for _, pair in entries]
    if len(entries) == 1:
        return entries[0][0], pairs
    spans = merge_spans([rec["local_range"] for rec, _ in entries])
    check(
        covers_width(spans, 0., w),
        "interrupted bearing race coverage",
        spans=spans,
        required_width=w,
    )
    seed = pairs[0].g
    check(
        all(abs(pair.g.radius - seed.radius) <= FIT + EPS for pair in pairs),
        "inconsistent diameters in split bearing seat",
    )
    group = list({(pair.b, f.index): f for pair in pairs for f in pair.fb}.values())
    axis = seed.axis if d @ seed.axis > 0 else -seed.axis
    origin = seed.p + axis * ((p - seed.p) @ d) / (axis @ d)
    _covered(ctx, group, hosts, origin, axis, seed.radius, 0.0, w)
    # Carry only measured full-circumference overhang as additional float.
    lo, hi = spans[0]
    for index, (a, b) in enumerate(((lo, 0.0), (w, hi))):
        if b - a <= EPS:
            continue
        try:
            _covered(ctx, group, hosts, origin, axis, seed.radius, a, b)
        except VerificationError:
            if index == 0:
                lo = 0.0
            else:
                hi = w
    main = next(
        rec for rec, _ in entries if rec["local_range"][0] - EPS <= w / 2 <= rec["local_range"][1] + EPS
    )
    return dict(main, local_range=[lo, hi], hosts=hosts), pairs


def _bearing_end(ctx, entries, ring=None):
    """Opposed fragments at one level determine a single center of pressure."""
    if len(entries) == 1:
        return entries[0]
    hosts = _common_owner(ctx, entries)
    first, seed = min(entries, key=lambda item: item[0]["gap"])
    pads = [pair for _, pair in entries]
    check(common_seat(pads), "discontinuous bearing shoulder level")
    total = projected_union(pads)
    if ring is not None:
        _missing_allowed(ctx, ring.cut(total), hosts)
    area, center, _ = props(total)
    source = [
        dict(part=host, area=r["area"], center=r["center"]) for host, (r, _) in zip(hosts, entries)
    ]
    from .joints_geometry import Plane

    geom = Plane(seed.a, seed.b, seed.fa, seed.fb, seed.gap, total)
    return dict(first, area=area, center=center.tolist(), sources=source), geom


def _hosts_at(geometries, point):
    return next(
        g.b for g in geometries if g.low - EPS <= (np.asarray(point) - g.p) @ g.d <= g.high + EPS
    )


def _catalog(ctx, support, records, geometries):
    unit = support["unit"]
    body, other = support["body"], support["other"]
    check(all(row["parts"][0] == unit for row in records), "bearing index names another standard unit")
    spec = ctx.parts[unit].standard
    p, d = local_axis(ctx, unit)
    w = spec["width_mm"]
    typ = spec["type"]
    tn = typ == "TN"
    axis = d if d[0] > 0 else -d
    orientation = 1 if d[0] > 0 else -1
    lo, hi = sorted((float(p[0]), float(p[0] + d[0] * w)))
    center = p + d * w / 2
    by_side = defaultdict(list)
    for record, geom in zip(records, geometries):
        host = record["parts"][1]
        check(ctx.body_of.get(host) in (body, other), "bearing mounted to unrelated body", host=host)
        by_side[record["side"]].append((record, geom))
    check(by_side["inner"] and bool(by_side["outer"]) == (not tn), "missing cylindrical bearing seat")
    check(by_side["minus"] and by_side["plus"], "bearing has no two-sided retention")
    inner, ci = _race(ctx, by_side["inner"], p, d, w)
    journal = inner["parts"][1]
    rows = []
    faces = {}
    if tn:
        ri, ro = spec["inner_diameter_mm"] / 2, spec["outer_diameter_mm"] / 2
        minus, m = _bearing_end(ctx, by_side["minus"], annulus(p, d, ri, ro))
        plus, u = _bearing_end(ctx, by_side["plus"], annulus(p + w * d, d, ri, ro))
        check(ctx.body_of[minus["b"]] != ctx.body_of[plus["b"]], "TN endpoints on one body")
        # Minus face is pushed towards +local X. Bearing reaction on that body
        # therefore opposes local X.
        minus_supported = ctx.body_of[minus["b"]] == body
        sign = -orientation if minus_supported else orientation
        contact = (minus, plus) if minus_supported else (plus, minus)
        faces[str(sign)] = _face_details(contact, sign)
        rows.extend((m if minus_supported else u).rows(invert=True))
        result = dict(
            parts=faces[str(sign)]["parts"],
            radial=False,
            radial_points=[],
            axis=axis.tolist(),
            origin=center.tolist(),
            center=faces[str(sign)]["center"],
            x0=lo,
            x1=hi,
            radius=spec["outer_diameter_mm"] / 2,
            diameter=spec["inner_diameter_mm"],
            length=w,
            area=faces[str(sign)]["area"],
            spans=[[lo, hi]],
        )
    else:
        outer, co = _race(ctx, by_side["outer"], p, d, w)
        bore = outer["parts"][1]
        inner_body, outer_body = ctx.body_of[journal], ctx.body_of[bore]
        check(inner_body != outer_body, "same body on inner and outer bearing seats")
        body_inner = body == inner_body
        result = _radial_data(
            p, axis, [[lo, hi]], spec["inner_diameter_mm"], spec["outer_diameter_mm"] / 2
        )
        result.update(parts=[journal, bore] if body_inner else [bore, journal], bore=bore)
        # The two serial cylindrical clearances add. Use the measured working
        # witnesses of the supported seat and include the other ring's free play.
        chosen, opposite = (ci, co) if body_inner else (co, ci)
        result["point_parts"] = [
            [_hosts_at(chosen, q), _hosts_at(opposite, q)] for q in result["radial_points"]
        ]
        other_gap = max(max(0.0, pair.gap / 2) + pair.off for pair in opposite)
        for geom in chosen:
            for point, n, g in geom.rows(invert=True):
                rows.append((point, n, g + other_gap))
        for sense in (1, -1):
            if typ != "BB" and not (typ == "TR" and sense == 1):
                continue
            # sense=+1 means force of the shaft on the inner race along +local X.
            first, last = ("minus", "plus") if sense > 0 else ("plus", "minus")
            left = [
                (r, g)
                for r, g in by_side[first]
                if ctx.body_of[r["b"]] == inner_body and r["gap"] <= FIT + EPS
            ]
            right = [
                (r, g)
                for r, g in by_side[last]
                if ctx.body_of[r["b"]] == outer_body and r["gap"] <= FIT + EPS
            ]
            if not left or not right:
                continue
            left_end, right_end = _bearing_end(ctx, left), _bearing_end(ctx, right)
            active, opposing = (left_end, right_end) if body_inner else (right_end, left_end)
            sign = -sense * orientation if body_inner else sense * orientation
            faces[str(sign)] = _face_details((active[0], opposing[0]), sign)
            rows.extend((point, n, 0.0) for point, n, _ in active[1].rows(invert=True))
        # These inequalities are re-evaluated after the complete assembly play
        # is known. They constrain bearing position, not the rotor's nominal DOF.
        limits = []
        for entry in (inner, outer):
            low, high = entry["local_range"]
            limits.append([ctx.body_of[entry["parts"][1]], low - FIT, high - w + FIT])
        for side in ("minus", "plus"):
            for seat, _ in by_side[side]:
                low, high = (-seat["gap"], None) if side == "minus" else (None, seat["gap"])
                limits.append([ctx.body_of[seat["b"]], low, high])
        result.update(float_limits=limits, orientation=orientation)
    result.update(
        journal=journal,
        unit=unit,
        catalog_type=typ,
        axial_faces=faces,
        axial=sorted(map(int, faces)),
        axial_gaps={k: 0.0 for k in faces},
    )
    return result, rows


def _annular_lube_break(ctx, first, second):
    """Two same-diameter bands separated by a real indexed lubrication groove."""
    a, b = first["parts"]
    for circuit in ctx.fluid.values():
        for seg in circuit.get("segments", ()):
            if not isinstance(seg, dict) or seg.get("host") not in (a, b):
                continue
            for item in seg.get("features", ()):
                if not isinstance(item, dict) or item.get("kind") != "annulus":
                    continue
                try:
                    flanks = sorted(as_point(p)[0] for p in item["flanks"])
                    if (
                        len(flanks) != 2
                        or max(abs(flanks[0] - first["x1"]), abs(flanks[1] - second["x0"])) > DIM + EPS
                    ):
                        continue
                    from .joints_geometry import local_candidates

                    wall = [
                        f for _, f in local_candidates(ctx, seg["host"], "cylinder", item["wall_hint"])
                    ]
                    if any(
                        aligned(f.axis, X)
                        and abs(f.radius - first["radius"]) > FIT
                        and separated(f.p, np.asarray(first["origin"]), X) < HINT + EPS
                        for f in wall
                    ):
                        return True
                except (KeyError, ValueError, TypeError):
                    continue
    return False


def _journal(ctx, support, records, geometries):
    first = records[0]
    a, b = first["parts"]
    shaft = b if first["bore_a"] else a
    bore = a if first["bore_a"] else b
    p, d = as_point(first["origin"]), as_point(first["axis"])
    rows = []
    bands = [{}, {}]
    for entry, pair in zip(records, geometries):
        check(
            abs(entry["diameter"] - first["diameter"]) <= 2 * FIT + EPS
            and abs(entry["diametral"] - first["diametral"]) <= 2 * FIT + EPS
            and entry["bore_a"] == first["bore_a"]
            and aligned(pair.d, d)
            and separated(p, pair.p, d) <= HINT + EPS,
            "different journals counted as one",
        )
        for target, group, owner in ((bands[0], pair.fa, pair.a), (bands[1], pair.fb, pair.b)):
            for f in group:
                target[(owner, f.index)] = f
        rows.extend(pair.rows())
    ordered = sorted(records, key=lambda entry: entry["x0"])
    for left, right in zip(ordered, ordered[1:]):
        check(
            right["x0"] <= left["x1"] + FIT + EPS or _annular_lube_break(ctx, left, right),
            "distinct bearing bands require separate support entries",
        )
    spans = merge_spans([(r["x0"], r["x1"]) for r in records])
    # Split shells can supply complementary sectors of one journal. Preserve
    # gaps between contact bands and count a shared shaft face only once.
    for group in bands:
        seed = next(iter(group.values()))
        owners = sorted({name for name, index in group})
        for start, end in spans:
            ext = sorted(((x - seed.p[0]) / seed.axis[0]) for x in (start, end))
            _covered(ctx, list(group.values()), owners, seed.p, seed.axis, seed.radius, *ext)
    length = span_length(spans) / abs(d[0])
    check(
        length >= 0.4 * first["diameter"] - EPS,
        "journal overlap below 0.4 diameters",
        value=length,
        min_value=0.4 * first["diameter"],
    )
    result = _radial_data(p, d, spans, first["diameter"], first["radius"] + first["diametral"] / 2)
    result.update(
        parts=[a, b], journal=shaft, bore=bore, unit=None, axial=[], axial_gaps={}, axial_faces={}
    )
    result["point_parts"] = [
        next(rec["parts"] for rec in ordered if rec["x0"] - EPS <= point[0] <= rec["x1"] + EPS)
        for point in result["radial_points"]
    ]
    return result, rows


def _circle_data(wire):
    edges = wire.Edges()
    if not edges or not all(e.geomType() == "CIRCLE" for e in edges):
        from .joints_geometry import equivalent_circle

        return equivalent_circle(wire)
    edge = edges[0]
    c, r = np.array(edge.arcCenter().toTuple()), edge.radius()
    check(
        all(
            abs(e.radius() - r) <= FIT + EPS
            and np.linalg.norm(c - np.array(e.arcCenter().toTuple())) <= FIT + EPS
            for e in edges
        )
        and abs(wire.Length() - math.tau * r) <= FIT + EPS,
        "incomplete thrust annulus",
    )
    return c, r


def _thrust(ctx, support, records, geometries):
    first = records[0]
    n = as_point(first["n"])
    check(aligned(n, X), "thrust plane is not perpendicular to X")
    check(common_seat(geometries), "separate thrust planes must not be merged")
    gap = min(entry["gap"] for entry in records)
    merged = projected_union(geometries)
    all_faces = merged.Faces()
    check(all_faces, "no projected thrust footprint")
    axes, outer = [], []
    for face in all_faces:
        center, radius = _circle_data(face.outerWire())
        concentric = []
        for wire in face.innerWires():
            try:
                c, r = _circle_data(wire)
                if np.linalg.norm(c - center) <= HINT + EPS:
                    concentric.append(r)
            except VerificationError:
                continue
        check(len(concentric) == 1, "thrust face lacks complete concentric inner boundary")
        ring = annulus(center, n, concentric[0], radius)
        _missing_allowed(ctx, ring.cut(face), list(first["parts"]))
        axes.append(center)
        outer.append(radius)
    check(all(np.linalg.norm(c - axes[0]) <= HINT + EPS for c in axes), "off-axis thrust faces")
    area, center, _ = props(merged)
    sign = -1 if n[0] > 0 else 1
    parts = first["parts"]
    side = dict(parts=parts, sign=sign, center=center.tolist(), area=area, gap=gap)
    result = dict(
        parts=parts,
        unit=None,
        journal=None,
        origin=axes[0].tolist(),
        axis=X.tolist(),
        x0=float(center[0]),
        x1=float(center[0]),
        center=center.tolist(),
        radius=max(outer),
        diameter=2 * max(outer),
        length=0.0,
        area=area,
        radial=False,
        radial_points=[],
        spans=[],
        axial=[sign],
        axial_gaps={str(sign): gap},
        axial_faces={str(sign): side},
    )
    rows = [row for pair in geometries for row in pair.rows()]
    return result, rows


def _measure(runner, sid, joint_count, unit_count):
    ctx = runner.ctx
    support = ctx.supports[sid]
    kind, body, other = support["kind"], support["body"], support["other"]
    check(body in ctx.bodies and other in ctx.bodies, "support points to an unknown body",
          dependency="body")
    check(ctx.bodies[body]["motion"] in ("spin", "carried"), "only rotating bodies have these supports")
    required = {"catalog": "bearing", "journal": "revolute", "thrust": "stop"}[kind]
    records, geometries = [], []
    for jid in support["joints"]:
        check(joint_count[jid] == 1, "repeated contact in support table", joint=jid)
        check(jid in ctx.valid_joints, "missing or invalid support relationship",
              joint=jid, dependency="joint")
        check(ctx.joints[jid]["type"] == required, "wrong support relationship", joint=jid)
        rec = ctx.mates[jid]
        if kind != "catalog":
            check(
                [ctx.body_of.get(n) for n in rec["parts"]] == [body, other],
                "support endpoints do not match actual participants",
                joint=jid,
            )
        records.append(rec)
        geometries.append(runner.geometry[jid][0])
    if kind == "catalog":
        unit = support["unit"]
        check(unit_count[unit] == 1, "catalogue unit counted twice")
        expected = {
            j for j, r in ctx.joints.items() if r["type"] == "bearing" and r["parts"][0] == unit
        }
        check(set(support["joints"]) == expected, "catalogue support omitted bearing interfaces")
    measure = {"catalog": _catalog, "journal": _journal, "thrust": _thrust}[kind]
    data, rows = measure(ctx, support, records, geometries)
    data.update(body=body, other=other, joints=support["joints"], kind=kind)
    runner.support_rows[sid] = rows
    return data


def _same_action(ctx, a, b):
    if {a["body"], a["other"]} != {b["body"], b["other"]}:
        return False
    if a["kind"] != b["kind"] or a["kind"] == "catalog":
        return False
    if separated(as_point(a["origin"]), as_point(b["origin"]), X) > HINT + EPS:
        return False
    if a["kind"] == "thrust":
        flip = -1 if a["body"] != b["body"] else 1
        return a["axial"][0] == flip * b["axial"][0] and abs(a["x0"] - b["x0"]) <= FIT + EPS
    if abs(a["diameter"] - b["diameter"]) > 2 * FIT + EPS:
        return False
    first, second = sorted((a, b), key=lambda r: r["x0"])
    return second["x0"] <= first["x1"] + FIT + EPS or _annular_lube_break(ctx, first, second)


def support_data(runner):
    ctx = runner.ctx
    joint_count = Counter(j for v in ctx.supports.values() for j in v["joints"])
    unit_count = Counter(s["unit"] for s in ctx.supports.values() if s["kind"] == "catalog")
    measured = {}
    errors = {}
    for sid, s in ctx.supports.items():
        try:
            measured[sid] = _measure(runner, sid, joint_count, unit_count)
        except Exception as e:
            errors[sid] = e
    for pos, (sid, data) in enumerate(measured.items()):
        for other in list(measured)[:pos]:
            if _same_action(ctx, data, measured[other]):
                errors[sid] = errors[other] = VerificationError(
                    "one physical support counted more than once", repeated=[other, sid]
                )
    for sid, s in ctx.supports.items():
        if sid in errors:
            parts = list(
                dict.fromkeys(n for j in s["joints"] for n in ctx.joints.get(j, {}).get("parts", []))
            )
            rec = dict(
                parts=parts,
                body=s["body"],
                other=s["other"],
                kind=s["kind"],
                joints=s["joints"],
                unit=s.get("unit"),
            )
            failure = runner.failure("support", sid, errors[sid], **rec)
            ctx.support_data[sid] = {k:v for k,v in failure.items() if k not in ("group", "id")}
        else:
            rec = measured[sid]
            ctx.support_data[sid] = dict(ok=True, **rec)
            ctx.emit("support", sid, True, **rec)
    for unit, item in ctx.parts.items():
        if item.role not in ("bearing", "bushing"):
            continue
        supports = [k for k, s in ctx.support_data.items() if s.get("unit") == unit and s["ok"]]
        if len(supports) == 1:
            sid = supports[0]
            ctx.emit(
                "mount",
                unit,
                True,
                kind=item.role,
                support=sid,
                parts=[unit, *ctx.support_data[sid]["parts"]],
            )
        else:
            ctx.issue(
                "mount", unit, "missing complete verified bearing support", parts=[unit], kind=item.role
            )
    for jid, row in ctx.joints.items():
        if row["type"] in ("bearing", "revolute") and joint_count[jid] != 1:
            ctx.issue(
                "support_index",
                jid,
                "unlisted or repeated physical support",
                joint=jid,
                parts=row["parts"],
                value=joint_count[jid],
                min_value=1,
                max_value=1,
            )


def _base_seat(ctx):
    """Share the finite front-face measurement with interface and strength checks."""
    from .parts_faces import front

    face = front(ctx)
    hosts = sorted(set(face["parts"]).intersection(ctx.bodies[ctx.base]["parts"]))
    ctx.emit("base_seat", ctx.base, bool(hosts), body=ctx.base, parts=hosts,
             nominal_area=face.get("area_mm2"), missing_mm2=face.get("missing_mm2"),
             normal=ctx.interface["front_face"]["normal"],
             **({} if hosts else dict(reason=face.get("reason", "base lacks an installed front-interface seating area"))))
    return hosts


def _exclude_detached(ctx):
    # Contact geometry remains visible. No reaction, mesh or guide can use a
    # free member as its fixed frame, even via a secondary face or stop.
    detached = ctx.detached_base
    blocked = []
    for jid, row in ctx.joints.items():
        if jid not in ctx.valid_joints:
            continue
        if (detached.intersection(row["parts"]) or row.get("carrier") in detached
                or detached.intersection(row.get("opposite", {}).get("parts", ()))
                or detached.intersection(row.get("stops", ()))):
            ctx.valid_joints.remove(jid)
            blocked.append(jid)
    return blocked


def rigid_groups(runner):
    """Every declared group must coincide with a connected set of real rigid joints."""
    ctx = runner.ctx
    comp = {}
    for component in nx.connected_components(ctx.reg.graph):
        for part in component:
            comp[part] = component
    declared = {n for body in ctx.bodies.values() for n in body["parts"]}
    hosts = _base_seat(ctx) if ctx.base else []
    ctx.detached_base = set()
    for bid, body in ctx.bodies.items():
        parts = body["parts"]
        seated = bid == ctx.base and hosts
        actual = comp.get(hosts[0] if seated else parts[0], set()) & declared
        missing = sorted(set(parts) - actual)
        outside = sorted(actual - set(parts))
        plates = [n for n in parts if ctx.parts[n].role in ("steel_plate", "friction_plate")]
        plate_ok = not plates or (len(parts) == 1 and body["motion"] in ("slide", "spin_slide"))
        owned = not outside and all(ctx.body_of.get(p) == bid for p in parts) and plate_ok
        absent = body.get("missing_parts", [])
        ok = not (missing or absent) and owned
        runner.rigid[bid] = ok
        details = {"missing": absent} if absent else {}
        if not ok and owned and seated and actual.issuperset(hosts):
            # Only the physically seated component may be used for local motion.
            # The full submitted group still fails the assembly requirement.
            ctx.detached_base = set(missing)
            runner.base = sorted(actual)
            runner.rigid[bid] = True
            details.update(grounded=runner.base, ungrounded_joints=_exclude_detached(ctx))
        ctx.emit(
            "rigid_group",
            bid,
            ok,
            parts=parts,
            body=bid,
            motion=body["motion"],
            disconnected=missing,
            extra=outside,
            **details,
            **(
                {}
                if ok
                else dict(
                    reason="each plate must be an independent slide"
                    if not plate_ok
                    else "declared group differs from verified rigid component"
                )
            ),
        )


def _actual_axis(ctx, supports):
    radial = [s for s in supports if s["radial"]]
    check(radial, "no measured radial support")
    lo = min(s["x0"] for s in radial)
    hi = max(s["x1"] for s in radial)
    ref = radial[0]
    d = as_point(ref["axis"])
    o = at_x(as_point(ref["origin"]), d, (lo + hi) / 2)
    for row in supports:
        p, axis = as_point(row["origin"]), as_point(row["axis"])
        off = max(separated(at_x(o, d, t), p, axis) for t in (row["x0"], row["x1"]))
        check(
            aligned(d, axis) and off <= HINT + EPS, "support centers do not share an axis", offset=off
        )
    return o, d


def _floating_valid(support, q):
    """Full-width slip is possible iff the bearing displacement intervals intersect.

    Every bound is affine in the rotor displacement, so checking the two limits
    of its play certifies the complete interval.
    """
    lo, hi = -math.inf, math.inf
    for body, low, high in support["float_limits"]:
        x = q * support["orientation"] if body == support["body"] else 0.0
        if low is not None:
            lo = max(lo, x + low)
        if high is not None:
            hi = min(hi, x + high)
    return hi >= lo - EPS


def _rotor(runner, bid, entries, axes):
    ctx, body = runner.ctx, runner.ctx.bodies[bid]
    support_ids = [sid for sid, s in ctx.supports.items() if s["body"] == bid]
    check(len(entries) == len(support_ids), "unverified entries in body support table",
          dependency="support")
    radial = [(sid, s) for sid, s in entries if s["radial"]]
    check(
        1 <= len(radial) <= 2,
        "need one or two radial supports",
        value=len(radial),
        min_value=1,
        max_value=2,
    )
    if len(radial) == 2:
        check(
            abs(radial[0][1]["origin"][0] - radial[1][1]["origin"][0]) > FIT + EPS,
            "two radial supports have coincident midpoints",
        )
    check(bid in axes, "no common verified rotation axis", dependency="support_axis")
    p, d = axes[bid]
    motion = body["motion"]
    parking = ctx.parking.get("members", [])
    parking = (
        set(parking)
        if isinstance(parking, list) and all(isinstance(n, str) for n in parking)
        else set()
    )
    is_parking = bool(parking.intersection(body["parts"]))
    if motion == "carried":
        parent = body["parent"]
        check(
            ctx.bodies.get(parent, {}).get("motion") == "spin" and parent in axes,
            "carried rotor has no measured fixed-axis carrier",
        )
        pp, dd = axes[parent]
        check(
            aligned(dd, d) and separated(p, pp, dd) > HINT + EPS, "coaxial or nonparallel carried axis"
        )
        gear_parts = {r["part"] for r in ctx.rims.values() if r["kind"] == "gear"}
        if any(n in gear_parts or ctx.parts[n].role == "gear" for n in body["parts"]):
            check(
                all(
                    s.get("unit") and ctx.parts[s["unit"]].standard.get("dynamic_N", 0) > 0
                    for _, s in radial
                ),
                "orbiting gear requires rated radial bearings",
            )
    for sid, s in entries:
        other = s["other"]
        check(runner.rigid.get(other), "supporting parts not a single physical component", support=sid)
        if motion == "carried":
            check(
                other == body["parent"], "carried-body support is not fixed to its carrier", support=sid
            )
        elif is_parking:
            check(other == ctx.base, "parking support must go directly to the base", support=sid)
        elif other != ctx.base:
            check(
                ctx.bodies[other]["motion"] == "spin" and other in axes,
                "spin support does not have a measured fixed axis",
                support=sid,
            )
            pp, dd = axes[other]
            off = max(separated(at_x(p, d, t), pp, dd) for t in (s["x0"], s["x1"]))
            check(
                aligned(dd, d) and off <= HINT + EPS,
                "non-coaxial rotating support",
                support=sid,
                offset=off,
            )
    active = {}
    for sign in (-1, 1):
        hits = [(sid, s) for sid, s in entries if sign in s["axial"]]
        check(
            len(hits) == 1,
            "rotor requires one axial locator in each direction",
            reaction_sign=sign,
            value=len(hits),
            min_value=1,
            max_value=1,
        )
        active[sign] = hits[0][1]
    gaps = {k: s["axial_gaps"][str(k)] for k, s in active.items()}
    minimum = 0.0 if all(s["kind"] == "catalog" for s in active.values()) else 0.02
    interval(sum(gaps.values()), minimum, 0.40, "two-sided axial play")
    for sid, s in radial:
        if "float_limits" in s:
            for travel in (-gaps[1], gaps[-1]):
                check(
                    _floating_valid(s, travel),
                    "floating race loses coverage or interferes at axial limit",
                    support=sid,
                    travel_mm=travel,
                )
    # A spurious revolute or an omitted thrust designation must not establish a
    # physically stronger rotor than the registered reaction model.
    listed = {j for _, s in entries for j in s["joints"]}
    for jid, row in ctx.joints.items():
        if row["type"] not in ("revolute", "stop") or jid in listed or "profiles" in row:
            continue
        a, b = row["parts"]
        if ctx.body_of.get(a) != bid or ctx.body_of.get(b) == bid:
            continue
        other = ctx.body_of.get(b)
        if row["type"] == "revolute" or (
            jid in ctx.valid_joints
            and ctx.bodies.get(other, {}).get("motion") in ("base", "spin")
            and ctx.mates[jid]["gap"] <= gaps[-1 if ctx.mates[jid]["n"][0] > 0 else 1] + FIT + EPS
        ):
            raise VerificationError("unregistered bearing or active thrust face", joint=jid)
    rows = [w for sid, _ in entries for w in runner.support_rows[sid]]
    valid = small_motion(ctx, "rotor/" + bid, body["parts"], rows, p, [np.r_[np.zeros(3), d]])
    check(valid, "excessive local displacement of rotor")
    return dict(
        origin=p.tolist(),
        axis=d.tolist(),
        radial=[sid for sid, _ in radial],
        axial_gap=sum(gaps.values()),
        axial_play=[-gaps[1], gaps[-1]],
        supports=support_ids,
    )


def _guide(runner, bid):
    ctx, body = runner.ctx, runner.ctx.bodies[bid]
    parent = body["parent"]
    check(parent == ctx.base, "sliding parking part must be guided by base")
    entries = [
        (j, ctx.mates[j])
        for j, row in ctx.joints.items()
        if row["type"] == "prismatic"
        and ctx.body_of.get(row["parts"][0]) == bid
        and j in ctx.valid_joints
    ]
    check(entries, "missing actual parking guide", dependency="joint")
    axis = as_point(entries[0][1]["axis"])
    patches = [p for _, entry in entries for p in entry["planes"][:2]]
    p = np.average([p["center"] for p in patches], axis=0, weights=[p["area"] for p in patches])
    rows = []
    for jid, entry in entries:
        check(
            entry["guide"] == "planes" and aligned(axis, as_point(entry["axis"])),
            "parking guides do not define a common translation axis",
        )
        guide_regions = getattr(runner, "guide_patches", {}).get(jid, runner.geometry[jid])
        rows.extend(w for patch in guide_regions for w in patch.rows())
    # The slide has no common rotation axis. A non-working translation is
    # limited at the moving group's centre of mass, not at the guide pads.
    members = body["parts"]
    weights = [ctx.mass[n] for n in members]
    check(all(math.isfinite(w) and w > 0 for w in weights), "missing parking slide mass")
    com = np.average([ctx.com[n] for n in members], axis=0, weights=weights)
    valid = small_motion(ctx, "slide/" + bid, members, rows, com, [np.r_[axis, np.zeros(3)]])
    check(valid, "excessive non-working parking slide motion")
    check(runner.rigid.get(parent), "parking guide lacks a rigid base")
    return dict(origin=p.tolist(), axis=axis.tolist(), guides=[j for j, _ in entries])


def _paths(ctx, by_body):
    """For each reaction type all branches must reach ground without a cycle."""
    nodes = [bid for bid, b in ctx.bodies.items() if b["motion"] in ("spin", "carried")]
    good = {n: True for n in nodes}
    for label, sign in (("radial", 0), ("negative", -1), ("positive", 1)):
        graph = nx.DiGraph()
        graph.add_nodes_from(ctx.bodies)
        for bid in nodes:
            for _, s in by_body.get(bid, []):
                if s["radial"] if sign == 0 else sign in s["axial"]:
                    graph.add_edge(bid, s["other"])
        resolved = {ctx.base} if ctx.base else set()
        pending = set(nodes)
        while pending:
            ready = {b for b in pending if graph.out_degree(b) and set(graph.successors(b)) <= resolved}
            if not ready:
                break
            resolved.update(ready)
            pending -= ready
        for bid in nodes:
            ok = bid in resolved
            good[bid] &= ok
            ctx.emit(
                "support_chain",
                f"{bid}/{label}",
                ok,
                body=bid,
                parts=ctx.bodies[bid]["parts"],
                direction=label,
                other=sorted(graph.successors(bid)),
                **({} if ok else dict(reason="missing ground path or cyclic support chain")),
            )
    return good


def bodies(runner):
    ctx = runner.ctx
    ctx.guide_origins = {}
    by_body = defaultdict(list)
    for sid, s in ctx.support_data.items():
        if s["ok"]:
            by_body[s["body"]].append((sid, s))
    axes = {}
    for bid, entries in by_body.items():
        try:
            axes[bid] = _actual_axis(ctx, [s for _, s in entries])
            ctx.axes[bid] = axes[bid][0].tolist()
        except Exception as e:
            runner.failure("support_axis", bid, e, body=bid, parts=ctx.bodies[bid]["parts"])
    chains = _paths(ctx, by_body)
    local, errors = {}, {}
    for bid, body in ctx.bodies.items():
        try:
            motion = body["motion"]
            if motion in ("spin", "carried"):
                record = _rotor(runner, bid, by_body.get(bid, []), axes)
                check(chains.get(bid), "incomplete reaction path to base")
            elif motion == "park_slide":
                record = _guide(runner, bid)
            elif motion == "base":
                check(bid == ctx.base, "no unique base")
                record = {}
            else:
                # Shifting piston and plate constraints need the physical stack.
                # elements.run verifies them and publishes their final validity.
                claims = [
                    (name, n)
                    for name, element in ctx.elements.items()
                    for n in [element["piston"], *element["plates"]]
                    if n in body["parts"]
                ]
                check(
                    len(claims) == 1,
                    "slide must contain exactly one indexed piston or floating plate",
                    claims=claims,
                )
                parent = body["parent"]
                check(
                    parent in ctx.bodies
                    and ctx.bodies[parent]["motion"] == ("base" if motion == "slide" else "spin"),
                    "slide has incompatible parent motion",
                )
                continue
            check(runner.rigid[bid], "declared component is not a verified connected rigid group",
                  dependency="rigid_group")
            local[bid] = record
        except Exception as e:
            errors[bid] = e
    # A nominally coaxial seat does not locate a rotor when its physical support
    # is itself floating. All three reaction paths have already been checked.
    alive = set(local)
    while alive:
        dead = set()
        for bid in sorted(alive):
            if bid == ctx.base:
                continue
            others = {s["other"] for _, s in by_body.get(bid, [])}
            if ctx.bodies[bid]["motion"] == "park_slide":
                others.add(ctx.base)
            if not others <= alive:
                dead.add(bid)
                errors[bid] = VerificationError(
                    "unstable supporting body", unstable=sorted(others - alive)
                )
        if not dead:
            break
        alive -= dead
    for bid, body in ctx.bodies.items():
        if bid in errors:
            runner.failure(
                "body", bid, errors[bid], body=bid, motion=body["motion"], parts=body["parts"]
            )
        elif bid in alive:
            if body["motion"] == "park_slide":
                ctx.guides[bid] = local[bid]["axis"]
                ctx.guide_origins[bid] = local[bid]["origin"]
            ctx.emit(
                "body", bid, True, body=bid, motion=body["motion"],
                parts=runner.base if bid == ctx.base and runner.base else body["parts"], **local[bid]
            )
            ctx.valid_bodies.add(bid)


def run(runner):
    rigid_groups(runner)
    support_data(runner)
    bodies(runner)
