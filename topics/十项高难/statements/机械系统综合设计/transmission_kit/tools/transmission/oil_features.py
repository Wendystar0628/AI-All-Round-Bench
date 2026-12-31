"""Recover drill, groove, milled pocket and chamber geometry from material."""

from __future__ import annotations

import math

import cadquery as cq
import numpy as np
from common.geometry import nearest
from common.joints import axial_range

from .oil_geometry import (
    AXIS,
    EPS,
    HINT,
    KERNEL,
    LAND,
    OilError,
    annulus,
    area,
    boundary,
    common,
    cut,
    cylinder,
    cylinder_lateral,
    fuse,
    intrusion,
    need,
    parallel,
    point,
    project,
    qdist,
    radius,
    unique_surface,
    volume,
)
from .oil_model import identifier


def _same_bore(g, wall):
    return (abs(g.radius - wall.radius) <= KERNEL and parallel(g.axis, wall.axis, KERNEL)
            and radius(g.p, wall.p, wall.axis) <= KERNEL)


def _drill_wall(fs, f, start):
    """Use a finite, unique bore. Never extend a selector through another diameter."""
    axial = [g for g in fs if g.kind == "cylinder" and g.bore
             and radius(start, g.p, g.axis) <= AXIS + EPS]
    if "end" not in f:
        wall = unique_surface(axial, f["wall_hint"], "cylinder", bore=True)
        # A larger cross-drill can split one cylindrical wall. The full
        # diameter access check below rejects disconnected coaxial holes.
        spans = [axial_range(g, start, wall.axis) for g in axial if _same_bore(g, wall)]
        lo, hi = min(a for a, _ in spans), max(b for _, b in spans)
        need((abs(lo) <= HINT + EPS) != (abs(hi) <= HINT + EPS),
             "entry must identify one end of the bore, otherwise specify end")
        stop = project(start, wall.p, wall.axis) + (hi if abs(lo) < abs(hi) else lo) * wall.axis
        return wall, stop
    stop = point(f["end"])
    axial = [g for g in axial if radius(stop, g.p, g.axis) <= AXIS + EPS]
    if "wall_hint" in f:
        return unique_surface(axial, f["wall_hint"], "cylinder", bore=True), stop
    hits = []
    for g in axial:
        a, b = sorted((float((p - g.p) @ g.axis) for p in (start, stop)))
        if min(g.high, b) - max(g.low, a) > KERNEL:
            hits.append(g)
    need(hits, "no measured bore in the indexed drill span")
    wall = hits[0]
    need(all(_same_bore(g, wall) for g in hits[1:]),
         "drill axis spans distinct bore walls, specify wall_hint")
    return wall, stop


def _drill(t, feature):
    s, f = feature.segment, feature.row
    start = point(f["entry"])
    wall, stop = _drill_wall(t.ctx.reg.features(s.host), f, start)
    error = max(radius(p, wall.p, wall.axis) for p in (start, stop))
    need(error <= AXIS + EPS, "drill axis points off measured bore", value=error, max_value=AXIS)
    a, b = (project(p, wall.p, wall.axis) for p in (start, stop))
    axis = wall.axis if (b - a) @ wall.axis > 0 else -wall.axis
    length = float((b - a) @ axis)
    need(length > KERNEL, "empty drill span")
    r = float(wall.radius)
    lo, hi = axial_range(wall, a, axis)
    h = float((point(f["wall_hint"]) - a) @ axis) if "wall_hint" in f else None
    need(
        (h is None or -HINT - EPS <= h <= length + HINT + EPS)
        and min(hi, length) > max(lo, 0.0) + EPS,
        "wall hint outside indexed drill span",
        wall_span_mm=[lo, hi],
        length_mm=length,
        hint_station_mm=h,
    )
    # Keep the entire curved intersection near a mouth. An actual bore may
    # extend beyond the station where the drill axis crosses a curved wall.
    left = min(0.0, lo) if lo >= -r - HINT else 0.0
    right = max(length, hi) if hi <= length + r + HINT else length
    for other in t.features.values():
        if not (
            other is not feature
            and other.kind == "drill"
            and other.valid
            and other.segment.host == s.host
        ):
            continue
        g = other.data
        if (
            parallel(g["axis"], axis, KERNEL)
            and abs(g["radius"] - r) <= KERNEL
            and radius(g["a"], a, axis) <= KERNEL
        ):
            c, d = sorted(float((p - a) @ axis) for p in (g["a"], g["b"]))
            need(
                min(length, d) < max(0.0, c) - KERNEL,
                "duplicate or artificially split constant-diameter drill",
                other=other.name,
            )
    box = t.material_boxes[s.host]
    reach = float(np.linalg.norm(np.max(np.abs(box - a), axis=0))) + r + 1
    tool = cylinder(a - reach * axis, b, r)
    obstruction = intrusion(common(tool, t.ctx.world[s.host]))
    need(
        not obstruction,
        "full-diameter reverse drilling access crosses material",
        value=obstruction,
        max_value=0.,
        contact_resolution_mm=LAND,
        entry_mm=a,
        end_mm=b,
        radius_mm=r,
    )
    feature.shape = cylinder(a + left * axis, a + right * axis, r)
    feature.data.update(
        a=a, b=b, axis=axis, radius=r, wall=wall, start=a + left * axis, stop=a + right * axis
    )
    return dict(
        radius_mm=r,
        length_mm=length,
        wall_face=wall.index,
        entry_mm=a,
        end_mm=b,
        axis_error_mm=error,
        tool_overlap_mm3=obstruction,
    )


def _circle_radii(face, origin, axis):
    result = []
    for edge in face.Edges():
        if edge.geomType() == "CIRCLE":
            p = np.asarray(edge.arcCenter().toTuple())
            if radius(p, origin, axis) <= AXIS + EPS:
                result.append(float(edge.radius()))
    return result


def _bore_access(host, surfaces, box, a, b, axis, ri, ro):
    """A radial cut into a bore still needs an axially open approach.

    An integral centre post is permitted if a complete annular lane remains
    open. Require a strictly positive free corridor to the single part's
    exterior, in addition to clearance of the whole radial cutter.
    """
    midpoint = (a + b) / 2
    span = float(np.linalg.norm(np.max(np.abs(box - midpoint), axis=0))) + 1
    clear = intrusion(common(cylinder(a, b, ro), host))
    if not clear:
        for side in (-1, 1):
            edge = cq.Edge.makeLine(tuple(midpoint), tuple(midpoint + side * span * axis))
            if nearest(edge, host)[0] > EPS:
                return clear
    radii = {0.0, ri}
    for surface in surfaces:
        if (
            surface.kind == "cylinder"
            and surface.radius < ri
            and parallel(surface.axis, axis)
            and radius(a, surface.p, surface.axis) <= AXIS + EPS
        ):
            radii.add(surface.radius)
    stations = sorted(radii, reverse=True)
    for outer, inner in zip(stations, stations[1:]):
        lane = (outer + inner) / 2
        if lane <= KERNEL:
            continue
        blocked = intrusion(common(annulus(a, b, lane, ro), host))
        if blocked:
            # A smaller radial station only adds more material to the sweep.
            break
        for side in (-1, 1):
            path = cylinder_lateral(midpoint, midpoint + span * side * axis, lane)
            if nearest(path, host)[0] > EPS:
                return blocked
    raise OilError("no verified open coaxial entry to internal annular slot")


def _annulus(t, feature):
    s, f = feature.segment, feature.row
    fs = t.ctx.reg.features(s.host)
    wall = unique_surface(fs, f["wall_hint"], "cylinder")
    need(isinstance(f["flanks"], list) and len(f["flanks"]) == 2, "a groove needs two flank hints")
    axis = wall.axis
    p = wall.p
    flanks = [unique_surface(fs, q, "plane") for q in f["flanks"]]
    flanks.sort(key=lambda side: (side.p - p) @ axis)
    for sign, side in zip((1, -1), flanks):
        need(
            parallel(axis, side.axis) and sign * (side.axis @ axis) > 0,
            "groove flanks must bound a rectangular recess",
        )
    a, b = [project(side.p, p, axis) for side in flanks]
    width = float((b - a) @ axis)
    need(
        width > KERNEL and -HINT <= (point(f["wall_hint"]) - a) @ axis <= width + HINT,
        "groove bottom outside flank stations",
    )
    # A recess on a shaft faces outwards. One on a bore faces inwards.
    u, v = [_circle_radii(side.face, p, axis) for side in flanks]
    sign = -1 if wall.bore else 1
    possible = sorted(
        {r for r in u if sign * (r - wall.radius) > 0 and any(abs(r - q) <= LAND + EPS for q in v)},
        key=lambda r: abs(r - wall.radius),
    )
    land = None
    for r in possible:
        adjacent = [
            g
            for g in fs
            if g.kind == "cylinder"
            and g.bore == wall.bore
            and abs(g.radius - r) <= LAND + EPS
            and parallel(g.axis, axis)
            and radius(a, g.p, g.axis) <= AXIS + EPS
        ]
        spans = [axial_range(g, a, axis) for g in adjacent]
        # Bounds on trimmed intersection curves include the OCC box gap.
        # Check adjacency against the actual flank as well as its station.
        left = any(
            abs(d) <= LAND + EPS and nearest(flanks[0].face, h.face)[0] <= LAND + EPS
            for (c, d), h in zip(spans, adjacent)
        )
        right = any(
            abs(c - width) <= LAND + EPS and nearest(flanks[1].face, h.face)[0] <= LAND + EPS
            for (c, d), h in zip(spans, adjacent)
        )
        if left and right and max(g.radius for g in adjacent) - min(g.radius for g in adjacent) <= LAND + EPS:
            land = r
            break
    need(land is not None, "groove lacks measurable cylindrical mouth lands")
    ri, ro = sorted((float(wall.radius), land))
    groove = annulus(a, b, ri, ro)
    box = t.material_boxes[s.host]
    if wall.bore:
        blocked = _bore_access(t.ctx.world[s.host], fs, box, a, b, axis, ri, ro)
    else:
        reach = float(np.linalg.norm(np.max(np.abs(box - a), axis=0))) + 1
        access = annulus(a, b, ri, reach)
        blocked = intrusion(common(access, t.ctx.world[s.host]))
    need(
        not blocked,
        "annular slot is interrupted or radially inaccessible",
        value=blocked,
        max_value=0.,
        contact_resolution_mm=LAND,
    )
    for other in t.features.values():
        if (
            other is not feature
            and other.kind == "annulus"
            and other.valid
            and other.segment.host == s.host
        ):
            need(
                not common(groove, other.shape).Solids(),
                "same annular slot indexed more than once",
                other=other.name,
            )
    feature.shape = groove
    feature.data.update(
        a=a,
        b=b,
        axis=axis,
        wall=wall,
        ri=ri,
        ro=ro,
        land=land,
        width=width,
        bore=wall.bore,
        flanks=flanks,
        lands=adjacent,
    )
    return dict(
        width_mm=width,
        radii_mm=[ri, ro],
        mouth_radius_mm=land,
        flank_faces=[g.index for g in flanks],
        bottom_face=wall.index,
        tool_overlap_mm3=blocked,
        axis=axis,
        origin_mm=a,
    )


def _extrude(wire, inner, v):
    return cq.Solid.extrudeLinear(wire, inner, tuple(v))


def _pocket(t, feature):
    s, f = feature.segment, feature.row
    fs = t.ctx.reg.features(s.host)
    cover = t.ctx.ref(f["cover"])
    need(cover != s.host and t.fixed(cover, s.host), "milled cover lacks a verified rigid joint")
    floor = unique_surface(fs, f["floor_hint"], "plane")
    land = unique_surface(fs, f["land_hint"], "plane")
    normal = floor.axis
    depth = float((land.p - floor.p) @ normal)
    need(
        depth > KERNEL and parallel(normal, land.axis) and normal @ land.axis > 0,
        "pocket floor and mouth are not parallel with positive depth",
    )
    for other in t.features.values():
        if (
            other is not feature
            and other.kind == "pocket"
            and other.valid
            and other.segment.host == s.host
        ):
            need(
                other.data["floor"].index != floor.index, "pocket floor indexed twice", other=other.name
            )
    for edge in floor.face.Edges():
        need(edge.geomType() in ("LINE", "CIRCLE"), "milled pocket contains non-line/non-arc outline")
    host = t.ctx.world[s.host]
    islands = []
    for wire in floor.face.innerWires():
        column = _extrude(wire, [], normal * depth)
        if common(column, host).Solids():
            # A central island can itself have a shaft bore. Only its entire
            # *outer* perimeter is a wet wall of this milled pocket.
            sides = [
                side
                for side in column.Faces()
                if side.geomType() != "PLANE"
                or not parallel(np.asarray(side.normalAt().toTuple()), normal)
            ]
            need(
                all(not cut(side, host).Faces() for side in sides),
                "open or stepped island wall inside equal-depth pocket",
            )
            islands.append(wire)
    outer = floor.face.outerWire()
    pocket = _extrude(outer, islands, normal * depth)
    box = t.material_boxes[s.host]
    reach = float(np.linalg.norm(np.max(np.abs(box - floor.p), axis=0))) + 1
    tool = _extrude(outer, islands, normal * reach)
    blocked = intrusion(common(tool, host))
    need(not blocked, "overhang in direct pocket milling approach", value=blocked,
         max_value=0., contact_resolution_mm=LAND)
    mouth = cq.Face.makeFromWires(outer, islands).translate(tuple(normal * depth))
    feature.shape = pocket
    feature.data.update(floor=floor, land=land, depth=depth, mouth=mouth, cover=cover, normal=normal)
    s.backers.add(cover)
    return dict(
        depth_mm=depth,
        cover=cover,
        floor_face=floor.index,
        land_face=land.index,
        mouth_area_mm2=mouth.Area(),
        tool_overlap_mm3=blocked,
    )


def _chamber(t, feature):
    s, f = feature.segment, feature.row
    element = identifier(s.row, "element")
    name = identifier(f, "opening")
    op = s.openings[name]
    side = identifier(op.row, "side")
    need(side in ("apply", "return") and op.kind == "chamber", "invalid chamber opening")
    c = s.circuit
    need(
        (side == "apply" and c.kind == "pressure" and c.element == element)
        or (side == "return" and c.kind == "lube"),
        "chamber on wrong supply or wrong piston side",
    )
    need(
        len(s.features) == 1 and len([o for o in s.openings.values() if o.kind == "chamber"]) == 1,
        "a variable segment must contain a single chamber and terminal",
    )
    data = t.ctx.chambers.get(element, {}).get(side)
    if not data or not data.get("valid"):
        raise OilError("no independently measured piston and PS annulus", dependency=f"chamber/{element}/{side}",
                       element=element, side=side)
    seals = [t.ctx.ref(f[k]) for k in ("inner_seal", "outer_seal")]
    piston = t.ctx.ref(op.row["part"])
    need(
        data["segment"] == s.name
        and data["circuit"] == c.name
        and data["opening"] == name
        and data["cylinder"] == s.host
        and data["piston"] == piston
        and data["seals"] == seals,
        "variable segment does not match the measured element, PS pair or host",
    )
    s.chamber = data
    s.actual = feature.shape = data["shape"]
    s.actual_end = data["compressed_shape"]
    s.backers.update([piston, *seals])
    s.chamber.update(connected=False, r0=None, flow=False, sealed=False)
    op.valid = True
    return dict(
        element=element,
        side=side,
        radii_mm=[data["ri"], data["ro"]],
        projected_area_mm2=math.pi * (data["ro"] ** 2 - data["ri"] ** 2),
        min_width_mm=data["width_mm"],
        signed_travel_mm=data["dx"],
        piston=piston,
        seals=seals,
        parts=[s.host, piston, *seals],
    )


def measure(t, feature):
    methods = {"drill": _drill, "pocket": _pocket, "annulus": _annulus, "chamber": _chamber}
    need(feature.kind in methods, "unknown oil machining operation")
    result = methods[feature.kind](t, feature)
    feature.valid = True
    return {"kind": feature.kind, "feature": feature.name, **result}


def primitive_solids(segment):
    return [solid for f in segment.features.values() if f.valid for solid in [f.shape, *f.extra]]


def drill_for(segment, p):
    """Locate a finite measured bore at the aperture, never an extended axis."""
    hits = []
    for feature in segment.features.values():
        if not (feature.valid and feature.kind == "drill"):
            continue
        g = feature.data
        radial = radius(p, g["a"], g["axis"])
        start = float((p - g["start"]) @ g["axis"])
        stop = float((p - g["stop"]) @ g["axis"])
        if radial <= g["radius"] + HINT + EPS and start >= -HINT - EPS and stop <= HINT + EPS:
            hits.append(feature)
    need(
        len(hits) == 1,
        "aperture does not identify one finite drilled hole",
        point_mm=p,
        candidates=[h.name for h in hits],
    )
    return hits[0]


def machining_coverage(t, s, shape):
    """Every wet volume and *every* host wet surface needs a machining cause.

    A fabricated STEP cap cannot excuse an unreported blind branch. Conversely
    a point on one real bore does not authenticate the rest of a made-up duct.
    """
    tools = primitive_solids(s)
    if not tools or any(not f.valid for f in s.features.values()):
        raise OilError("missing or unmeasured machining feature", dependency="feature/" + s.name)
    if s.chamber is not None:
        return dict(measured_chamber=True)
    unlisted = volume(cut(shape, *tools))
    need(
        not unlisted,
        "wet volume outside the measured indexed operations",
        value=unlisted,
        max_value=0.,
    )
    wet = common(boundary(shape), t.ctx.world[s.host])
    if not wet.Faces():
        raise OilError("no real wet wall on the indexed host")
    for f in s.features.values():
        hint = f.row.get("wall_hint") if f.kind in ("drill", "annulus") else f.row["floor_hint"]
        d = qdist(point(hint), wet) if hint is not None else None
        # A drill can be plugged over part of its length. A hint on the
        # covered part of the same finite wall is still a valid selector.
        if d is None or d > HINT + EPS:
            measured = f.data["floor"] if f.kind == "pocket" else f.data["wall"]
            need(
                common(wet, measured.face).Faces(),
                "selected machining wall is absent from this oil segment",
                feature=f.name,
                distance_to_oil_mm=d,
            )
    # Cap and flank edges can be split by intersections, hence the union.
    synthetic = area(cut(wet, *[boundary(tool) for tool in tools]))
    need(
        not synthetic, "unindexed or non-machined part of a wet wall", value=synthetic, max_value=0.
    )
    return dict(
        measured_wet_area_mm2=area(wet), unindexed_volume_mm3=unlisted, unindexed_wall_mm2=synthetic
    )


def reconstructed_segment(t, s, *, plugs=None):
    """Rebuild a domain from measured tools and real closures.

    Curved apertures add their own trimming solids in the opening pass. This
    candidate is still subjected to the full wet-wall and material tests.
    """
    if s.chamber is not None:
        return s.actual
    pieces = []
    for feature in s.features.values():
        if not feature.valid:
            raise OilError("machining profile not measured", dependency="feature/" + feature.name)
        tool = feature.shape
        for obj, keep_inside in feature.data.get("trim", []):
            tool = common(tool, obj) if keep_inside else cut(tool, obj)
        pieces.extend([tool, *feature.extra])
    need(pieces, "missing oil tools", dependency="feature/" + s.name)
    result = fuse(pieces)
    excludes = [t.ctx.world[p] for p in sorted(s.plugs if plugs is None else plugs)]
    # The declared junction partitions *shared* tool volume only. It can
    # never serve as an outer wall in the subsequent closure proof.
    for op in s.openings.values():
        if op.mate and op.kind == "cut" and op.mate.segment.actual is not None:
            excludes.append(op.mate.segment.actual)
    if excludes:
        result = cut(result, *excludes)
    solids = result.Solids()
    need(result.isValid() and len(solids) == 1, "measured oil operations do not form a single solid")
    return solids[0]
