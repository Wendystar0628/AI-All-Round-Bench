"""Physical valve inlets, mandatory bearings and genuine outlet cuts."""

from __future__ import annotations

import itertools

import cadquery as cq
import numpy as np
from common.geometry import bounds
from common.model import direction
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism
from OCP.gp import gp_Vec

from .loads_model import load_bodies
from .oil_features import drill_for
from .oil_geometry import (
    AXIS,
    EPS,
    HINT,
    KERNEL,
    LAND,
    OilError,
    Unresolved,
    X,
    Z,
    area,
    boundary,
    common,
    compound,
    cut,
    cylinder,
    cylinder_lateral,
    disk,
    fuse,
    intrusion,
    need,
    parallel,
    point,
    project,
    qdist,
    radius,
)


def _mouth_wire(t, host, center, normal, r):
    # Only actual closed boundaries count. A partial arc on the housing or
    # another nearly aligned bore must never create a valve aperture.
    arcs = []
    for face in t.ctx.reg.features(host):
        if (
            face.kind != "plane"
            or not parallel(face.axis, normal)
            or face.axis @ normal < 0
            or abs((center - face.p) @ normal) > KERNEL
        ):
            continue
        for e in face.face.Edges():
            if e.geomType() != "CIRCLE" or abs(e.radius() - r) > KERNEL:
                continue
            if np.linalg.norm(np.asarray(e.arcCenter().toTuple()) - center) <= KERNEL:
                arcs.append(e)
    if not arcs:
        return False
    circle = cq.Wire.makeCircle(r, tuple(center), tuple(normal))
    return sum(e.Length() for e in cut(circle, *arcs).Edges()) <= KERNEL


def _minimum_diameter(t, c):
    return t.ctx.interface["valve_face"][
        "min_pressure_port_diameter_mm" if c.kind == "pressure" else "min_lubrication_port_diameter_mm"
    ]


def _measure_port(t, c):
    entries = [o for o in c.openings.values() if o.kind == "port"]
    need(len(entries) == 1, "exactly one inlet is required per circuit", count=len(entries))
    op = entries[0]
    c.port = op
    s = op.segment
    ctx = t.ctx
    need(s.body is not None and s.body == ctx.base, "valve inlet not on fixed housing")
    valve = ctx.interface["valve_face"]
    box = np.asarray(valve["box_mm"], float)
    hint = point(c.row["port_hint"])
    drill = drill_for(s, hint)
    g = drill.data
    need(parallel(g["axis"], Z), "valve bore not normal to valve mounting face")
    center = g["a"] + (box[0, 2] - g["a"][2]) / g["axis"][2] * g["axis"]
    r = g["radius"]
    offset = float(np.linalg.norm(hint - center))
    need(
        offset <= HINT + EPS,
        "valve center hint misses measured aperture",
        value=offset,
        max_value=HINT,
        center_mm=center,
    )
    if _mouth_wire(t, s.host, center, -Z, r):
        normal = -Z
        cap = disk(center, normal, r)
    else:
        # The interface verifier also handles rational representations of
        # circular trims and small admissible angular deviations. Keep the
        # actual plane and its finite aperture for the ball test.
        from .parts_faces import valve

        openings = [
            b
            for b in valve(ctx).get("ports", [])
            if b.get("part") == s.host
            and g["wall"].index in b.get("faces", [])
            and np.linalg.norm(point(b["center"]) - hint) <= HINT + EPS
        ]
        need(len(openings) == 1, "incomplete or intersected valve mouth", center_mm=center, radius_mm=r)
        bore = openings[0]
        center = point(bore["center"])
        offset = float(np.linalg.norm(center - hint))
        plane = next(f for f in ctx.reg.features(s.host) if f.index in bore["land_faces"])
        normal = plane.axis
        guide = cylinder(center - 2 * r * g["axis"], center + 2 * r * g["axis"], r)
        cap = common(disk(center, normal, 1.01 * r), guide)
        need(area(cap) > 0, "empty measured valve aperture")
    need(qdist(point(op.row["hint"]), cap) <= HINT + EPS, "port hint off measured disk")
    op.cap = cap
    op.extension = _extruded(cap, normal, 2 * c.ball_r + 1)
    op.valid = True
    minimum = _minimum_diameter(t, c)
    edge = min(float(v) for v in [*(center[:2] - box[0, :2]), *(box[1, :2] - center[:2])]) - r
    c.port_data = dict(
        ok=False,
        host=s.host,
        segment=s.name,
        opening=op.name,
        center=center.tolist(),
        diameter_mm=2 * r,
        required_diameter_mm=minimum,
        diameter_only=False,
        spacing_ok=True,
    )
    values = dict(
        value=2 * r,
        min_value=minimum,
        diameter_mm=2 * r,
        required_diameter_mm=minimum,
        center_mm=center,
        edge_mm=edge,
        min_edge_mm=valve["min_edge_land_mm"],
        opening=op.name,
        parts=[s.host],
    )
    return values


def _rate_port(t, c, measurement):
    if isinstance(measurement, Exception):
        raise measurement
    d_ok = measurement["diameter_mm"] + EPS >= measurement["required_diameter_mm"]
    edge_ok = measurement["edge_mm"] + EPS >= measurement["min_edge_mm"]
    spacing_ok = c.port_data["spacing_ok"]
    status = dict(
        diameter_only=bool(not d_ok and edge_ok and spacing_ok),
        diameter_ok=d_ok,
        edge_ok=edge_ok,
        spacing_ok=spacing_ok,
    )
    c.port_data.update(status, ok=bool(d_ok and edge_ok and spacing_ok))
    values = measurement | status
    need(d_ok, "undersize valve port", **values)
    need(edge_ok, "valve port too near plate edge", **values)
    return values


def port(t, c):
    return _rate_port(t, c, _measure_port(t, c))


def check_ports(t):
    """Measure each real aperture once before classifying diameter-only cases."""
    results = {}
    for c in t.circuits.values():
        try:
            results[c] = _measure_port(t, c)
        except Exception as exc:
            results[c] = exc
    valve = t.ctx.interface["valve_face"]
    ports = [c for c in t.circuits.values() if c.port_data]
    pairs = []
    for a, b in itertools.combinations(ports, 2):
        p, q = a.port_data, b.port_data
        dist = float(np.linalg.norm(np.subtract(p["center"], q["center"])))
        land = dist - (p["diameter_mm"] + q["diameter_mm"]) / 2
        ok = dist + EPS >= valve["min_center_distance_mm"] and land + EPS >= valve["min_between_land_mm"]
        pairs.append((a, b, dist, land, ok))
        if not ok:
            p["spacing_ok"] = q["spacing_ok"] = False
    for c, measurement in results.items():
        t.check(
            c,
            "port",
            None,
            _rate_port,
            c,
            measurement,
            affect=False,
            diameter_only=False,
            diameter_mm=None,
            required_diameter_mm=_minimum_diameter(t, c),
        )
    for a, b, dist, land, ok in pairs:
        for first, other in [(a, b), (b, a)]:
            t.emit(
                first,
                "port_spacing",
                other.name,
                ok,
                peer_circuit=other.name,
                value=dist,
                min_value=valve["min_center_distance_mm"],
                land_mm=land,
                min_land_mm=valve["min_between_land_mm"],
                **({} if ok else {"reason": "valve port spacing or land too small"}),
            )


def _journal(ctx, support, data):
    journal = data.get("journal")
    if journal in ctx.parts:
        return journal
    for jid in support.get("joints", []):
        j = ctx.joints.get(jid, {})
        if j.get("type") == "bearing" and j.get("side") == "inner":
            return j["parts"][1]
        if j.get("type") == "revolute":
            a, b = j["parts"]
            # Candidate only. The outlet still requires the measured support.
            return b if data.get("bore", True) else a
    return None


def expected_supports(t):
    ctx = t.ctx
    bodies = {ctx.body_of.get(r["part"]) for r in ctx.rims.values() if r.get("kind") == "gear"}
    # The geometry pass also identifies complete gears omitted from both
    # index tables. Dropping a rim and its mesh cannot remove a real feed.
    for row in ctx.rows:
        if (
            row.get("group") == "gear_index"
            and row.get("kind") == "gear"
            and row.get("id", "").startswith("unlisted/")
        ):
            bodies.update(ctx.body_of.get(part) for part in row.get("parts", ()))
    for j in ctx.joints.values():
        if j.get("type") == "mesh":
            bodies.update(ctx.body_of.get(part) for part in j["parts"])
    # Include all mounted gearing, even outside a power path. A detached
    # declaration with no measured support is not a lubrication endpoint.
    bodies.intersection_update(load_bodies(ctx))
    supported = set()
    for sid, record in ctx.supports.items():
        body = record["body"]
        if body not in bodies:
            continue
        journal = _journal(ctx, record, ctx.support_data.get(sid, {}))
        if journal and ctx.body_of.get(journal) != body:
            supported.add(body)
    # A missing support must not make every carried-gear terminal disappear.
    supported.update(b for b in bodies if ctx.bodies.get(b, {}).get("motion") == "carried")
    for body in sorted(supported):
        # A flat locating face without a journal band shares the coaxial
        # radial feed. TN has a real pilot band and remains a distinct target.
        names = [
            sid for sid, row in ctx.supports.items() if row["body"] == body and row["kind"] != "thrust"
        ]
        if not names:
            t.missing_support_bodies.add(body)
            t.emit(
                None,
                "missing_support",
                body,
                False,
                body=body,
                reason="gear rotating about a pin lacks any registered support",
            )
        t.expected_supports.update(names)


def _support_candidates(ctx, part, journal):
    for sid, record in ctx.supports.items():
        d = ctx.support_data.get(sid, {})
        if not d.get("ok") or record["kind"] == "thrust":
            continue
        if record["kind"] == "catalog":
            if record.get("unit") != part:
                continue
        else:
            moving = {ctx.joints[j]["parts"][0] for j in record["joints"] if j in ctx.joints}
            if part not in moving or ctx.body_of.get(part) == ctx.body_of.get(journal):
                continue
        if _journal(ctx, record, d) != journal:
            continue
        yield sid, d


def _extruded(cap, normal, length):
    shapes = []
    for face in cap.Faces():
        made = BRepPrimAPI_MakePrism(face.wrapped, gp_Vec(*(normal * length)), True)
        if not made.IsDone():
            raise Unresolved("cannot extend real outlet along its normal")
        shapes.append(cq.Shape.cast(made.Shape()))
    return fuse(shapes, single=True)


def _journal_cap(t, s, drill, p, data):
    # Locate the finite shaft land, then reconstruct the actual curved cut
    # through it. The hint alone, or a nearby point on the bearing, is not a cap.
    origin = point(data["origin"])
    axis = direction(data["axis"])
    x0, x1 = sorted([float(data["x0"]), float(data["x1"])])
    need(parallel(axis, X) and x1 - x0 > KERNEL, "invalid journal support span")
    choices = []
    for face in t.ctx.reg.features(s.host):
        if face.kind != "cylinder" or face.bore or not parallel(axis, face.axis):
            continue
        if radius(origin, face.p, face.axis) > AXIS + EPS:
            continue
        if abs(radius(p, face.p, face.axis) - face.radius) > HINT + EPS:
            continue
        if not (
            min(x1, face.p[0] + face.high * face.axis[0])
            > max(x0, face.p[0] + face.low * face.axis[0]) + EPS
        ):
            continue
        choices.append(face)
    need(
        choices and max(g.radius for g in choices) - min(g.radius for g in choices) <= LAND + EPS,
        "outlet not on one measured journal cylinder",
        hint_mm=p,
    )
    f = choices[0]
    r = f.radius
    ctr = project(p, f.p, f.axis)
    n = direction(p - ctr)
    reach = float(np.linalg.norm(np.max(np.abs(t.material_boxes[s.host] - ctr), axis=0))) + 1
    a, b = ctr - reach * f.axis, ctr + reach * f.axis
    carrier = cylinder(a, b, r)
    surface = cylinder_lateral(a, b, r)
    raw = common(surface, drill.shape)
    hits = [part for part in raw.Faces() if (point(part.Center().toTuple()) - ctr) @ n > 0.0]
    need(hits, "drill stops before the journal surface")
    cap = compound(hits)
    need(qdist(p, cap) <= HINT + EPS, "journal outlet hint misses actual aperture", hint_mm=p)
    box = bounds(cap)
    if box[0, 0] + LAND + EPS < x0 or box[1, 0] > x1 + LAND + EPS:
        # B-spline intersection edges expand an OCC box at both ends.
        # Test the actual trimmed surface against the full support slab.
        slab = cq.Solid.makeBox(
            x1 - x0 + 2 * LAND,
            box[1, 1] - box[0, 1] + 2.0,
            box[1, 2] - box[0, 2] + 2.0,
            (x0 - LAND, box[0, 1] - 1.0, box[0, 2] - 1.0),
        )
        outside = area(cut(cap, slab))
        need(
            not outside,
            "part of outlet outside the bearing or sliding span",
            required_span_mm=[x0, x1],
            outlet_span_mm=box[:, 0],
            outside_mm2=outside,
        )
    # An axial edge allowance never enlarges the usable aperture.
    # The entire cut must be bounded by real material on the journal. A
    # truncated or fictitious central disk cannot validate a larger live hole.
    rim = compound(
        [
            e
            for face in hits
            for e in face.Edges()
            if not any(e.isSame(z) for other in hits if other is not face for z in other.Edges())
        ]
    )
    # Seam edges on a periodic surface can appear on an otherwise valid cut.
    unbacked_edges = cut(rim, *[g.face for g in choices]).Edges()
    need(
        sum(e.Length() for e in unbacked_edges) <= KERNEL,
        "journal outlet perimeter interrupted or obstructed",
    )
    drill.data.setdefault("trim", []).append((carrier, True))
    return cap, n, r, box[:, 0], [x0, x1]


def outlet(t, op):
    s, ctx = op.segment, t.ctx
    need(s.circuit.kind == "lube", "a pressure circuit cannot have a bearing outlet")
    p = point(op.row["hint"])
    part, journal = (ctx.ref(op.row[k]) for k in ("part", "journal"))
    need(s.host == journal and journal != part, "outlet must emerge from the supplying journal itself")
    drill = drill_for(s, p)
    matches = []
    errors = []
    for sid, data in _support_candidates(ctx, part, journal):
        try:
            matches.append((sid, *_journal_cap(t, s, drill, p, data)))
        except Unresolved:
            raise
        except (OilError, KeyError) as exc:
            errors.append(exc)
    if not matches and errors:
        raise errors[0]
    need(
        len(matches) == 1,
        "outlet has no unique verified matching bearing or sliding support",
        parts=[part, journal],
        candidates=[v[0] for v in matches],
    )
    sid, cap, n, r, span, required = matches[0]
    # Project the real curved cap towards the supported inner surface. A
    # small journal clearance (including TN) is not a licence for a blockage.
    gauge = _extruded(cap, n, 0.2)
    reach = area(common(boundary(gauge), ctx.world[part]))
    if not reach and not common(gauge, ctx.world[part]).Solids():
        raise OilError("outlet does not meet the supported inner surface", support=sid)
    gb = bounds(gauge)
    for other, box in t.material_boxes.items():
        if other in (journal, part):
            continue
        if np.any(gb[1] < box[0] - EPS) or np.any(gb[0] > box[1] + EPS):
            continue
        need(
            not intrusion(common(gauge, ctx.world[other])),
            "material blocks the bearing outlet",
            parts=[part, journal, other],
        )
    for other in t.support_outlets.get(sid, []):
        need(not common(other.cap, cap).Faces(), "the same outlet is indexed twice", other=other.name)
    op.support = sid
    op.cap = cap
    op.extension = _extruded(cap, n, 2 * s.circuit.ball_r + 1)
    op.valid = True
    t.support_outlets.setdefault(sid, []).append(op)
    return dict(
        support=sid,
        part=part,
        journal=journal,
        parts=[journal, part],
        aperture_mm2=area(cap),
        journal_radius_mm=r,
        span_mm=span,
        support_span_mm=required,
        normal=n,
    )


def coverage(t):
    lube = [c for c in t.circuits.values() if c.kind == "lube"]
    owner = lube[0] if len(lube) == 1 else None
    for sid in sorted(t.expected_supports):
        ops = t.support_outlets.get(sid, [])
        # The summary carries every absent ID and the complete denominator.
        # Keep each row if there is no unique circuit to own that summary.
        if not ops and owner is not None:
            continue
        reached = any(op.segment.circuit.targets.get(op.name, {}).get("ok") for op in ops)
        row = t.ctx.supports[sid]
        details = dict(
            support=sid,
            body=row["body"],
            openings=[o.name for o in ops],
            measured=bool(ops),
            connected=any(op.segment.circuit.targets.get(op.name, {}).get("connected") for op in ops),
        )
        if "unit" in row:
            details["parts"] = [row["unit"]]
        if not reached:
            details["reason"] = (
                "missing physical lubrication outlet"
                if not ops
                else "lubrication terminal not reached by a valid supply"
            )
        t.emit(owner, "support", sid, reached, **details)
