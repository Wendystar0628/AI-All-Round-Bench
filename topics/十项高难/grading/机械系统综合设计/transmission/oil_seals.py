"""Seals and joint geometry. All contacts refer to finite material patches."""

from __future__ import annotations

import itertools
import math

import cadquery as cq
import numpy as np
from common.geometry import bounds, nearest, surfaces
from common.joints import axial_range

from .joints_geometry import contact_depths, level
from .oil_features import drill_for
from .oil_geometry import (
    AXIS,
    EPS,
    HINT,
    LAND,
    OilError,
    Unresolved,
    X,
    annulus,
    area,
    boundary,
    common,
    compound,
    cut,
    cylinder,
    cylinder_lateral,
    disk,
    fuse,
    need,
    parallel,
    point,
    qdist,
    radius,
)
from .oil_model import identifier, normalized_refs, pressure_commands


def _verified_seats(t, seal, role, a, b):
    ctx = t.ctx
    need(
        ctx.parts[seal].standard.get("role") == role, "wrong catalog seal type", seal=seal, expected=role
    )
    hits = []
    for jid, row in ctx.joints.items():
        if (
            jid in ctx.valid_joints
            and row["type"] == "seat"
            and row["parts"][0] == seal
            and row["parts"][1] in (a, b)
        ):
            data = ctx.mates.get(jid, {})
            if data.get("kind") in ("groove", "contact") and data.get("ok", True):
                hits.append((row["parts"][1], data))
    need(
        len(hits) == 2
        and {h for h, _ in hits} == {a, b}
        and {d["kind"] for _, d in hits} == {"groove", "contact"},
        "seal lacks verified complete groove and mating surface",
        parts=[a, b, seal],
    )
    return dict(hits)


def _planes(t, name, origin, axis):
    return [
        g
        for g in t.ctx.reg.features(name)
        if g.kind == "plane" and parallel(axis, g.axis) and abs((g.p - origin) @ axis) <= LAND + EPS
    ]


def _planar_contact(t, a, b, origin, normal):
    pairs = []
    for f, g in itertools.product(_planes(t, a, origin, normal), _planes(t, b, origin, normal)):
        if f.axis @ g.axis >= 0 or not parallel(f.axis, g.axis):
            continue
        x = common(f.face, level(g.face, g.axis, f.axis, f.p))
        if not x.Faces():
            continue
        low, high = contact_depths(x, f.axis, g)
        if max(-low, high, high-low) <= LAND + EPS:
            pairs.append((max(0.0, high), level(x, f.axis, normal, origin)))
    need(pairs, "opening not on verified opposing planar lands", parts=[a, b])
    patches = [f for _, x in pairs for f in x.Faces()]
    if len(patches) > 1:
        # Merge actual planar split faces, without counting artificial seams.
        patches = fuse(patches).clean().Faces()
    return patches, max(g for g, _ in pairs)


def _inside(region, loop):
    return not cut(region, cq.Face.makeFromWires(loop)).Faces()


def _loop_width(loop, others):
    # Reuse the loaded OCCT loop, retaining a separate result for each wire.
    return min(loop.distances(*others), default=math.inf)


def _contact_width(patches, aperture):
    """Minimum loop-to-loop distance, including holes in a sealing land.

    The opening must be in an actual *hole* of the joined contact set. An
    annular pocket also needs a closing strip on every internal island.
    """
    outer = []
    for patch in patches:
        inners = patch.innerWires()
        for i, loop in enumerate(inners):
            if _inside(aperture, loop):
                others = [patch.outerWire(), *inners[:i], *inners[i + 1 :]]
                outer.append((_loop_width(loop, others), loop))
    need(outer, "no closed material contact around this aperture")
    width, enclosure = max(outer, key=lambda item: item[0])
    for face in aperture.Faces():
        for loop in face.innerWires():
            island = cq.Face.makeFromWires(loop)
            # A wholly solid island with no inner opening has no leak path.
            spans = [
                _loop_width(p.outerWire(), p.innerWires())
                for p in patches
                if _inside(p, loop) and common(p, island).Faces()
            ]
            need(spans, "pocket island is not closed by the cover")
            width = min(width, max(spans))
    return width, cq.Face.makeFromWires(enclosure)


def _o_ring(t, seal, a, b, aperture, p, axis):
    seats = _verified_seats(t, seal, "o_ring", a, b)
    contact = next(m for m in seats.values() if m["kind"] == "contact")
    center = point(contact["center"])
    normal = point(contact["axis"])
    need(
        parallel(normal, axis) and abs((p - center) @ normal) <= LAND + EPS,
        "O-ring is on a different sealing plane",
        seal=seal,
    )
    bore = disk(center + normal * ((p - center) @ normal), normal, float(contact["inner"]))
    need(not cut(aperture, bore).Faces(), "O-ring does not surround entire opening", seal=seal)
    return bore


def _cylindrical_band(t, a, b, aperture):
    """Measure a closed sealing strip directly on a cylindrical interface.

    Flood the *complement* of the contact cylinder to find the connected
    aperture, including the step at unequal hole sizes. A longitudinal slit
    or a hole that runs off the bearing land joins one of the free ends.
    """
    from .oil_volume import _patches

    planes = surfaces(aperture)
    if not planes or any(f.kind != "cylinder" for f in planes) or len(planes) != len(aperture.Faces()):
        raise OilError("nonplanar seam is not a circular cylinder", parts=[a, b])
    seed = planes[0]
    p, axis, r = seed.p, seed.axis, float(seed.radius)
    def mismatch(f, target):
        # A skew axis can be close at the origin but leave the fit band at
        # the far end. The maximum centre-line offset occurs at an endpoint.
        return abs(f.radius - target.radius) + max(
            radius(f.p + x * f.axis, target.p, target.axis) for x in (f.low, f.high)
        )

    for f in planes[1:]:
        need(
            parallel(axis, f.axis) and mismatch(f, seed) <= LAND + EPS,
            "mixed cylindrical surfaces at one fixed opening",
        )

    # Work on the finite cylinder clipped from the two mating surfaces,
    # without replacing its trimmed openings by a radial envelope.
    def lands(name):
        return [
            f
            for f in t.ctx.reg.features(name)
            if f.kind == "cylinder"
            and parallel(f.axis, axis)
            and mismatch(f, seed) <= LAND + EPS
        ]

    first, second = lands(a), lands(b)
    if not first or not second:
        raise OilError("fixed cylinder outside contact tolerance", parts=[a, b], max_gap_mm=LAND)
    contacts, gap = [], 0.
    for f, g in itertools.product(first, second):
        if f.bore == g.bore:
            continue
        separation = max(mismatch(f, g), mismatch(g, f))
        if separation > LAND + EPS:
            continue
        # OCCT retains the first support surface when joining near-coincident
        # trimmed cylinders. Use the actual aperture's reference radius.
        if mismatch(f, seed) > mismatch(g, seed):
            f, g = g, f
        patches = common(f.face, g.face, fit=separation).Faces()
        if patches:
            contacts.extend(patches)
            gap = max(gap, separation)
    need(contacts, "no actual cylindrical contact surrounding opening")
    limits = [axial_range(f, p, axis) for f in first + second]
    lo = min(ext[0] for ext in limits) - 1.0
    hi = max(ext[1] for ext in limits) + 1.0
    gauge = cylinder_lateral(p + axis * lo, p + axis * hi, r)
    holes = _patches(cut(gauge, *contacts))
    touched = [hole for hole in holes if common(hole, aperture).Faces()]
    need(len(touched) == 1, "ambiguous or blocked hole in fixed cylindrical contact")
    opening = touched[0]
    limits = [edge for edge in gauge.Edges() if edge.geomType() == "CIRCLE"]
    adjacent = compound([*limits, *[hole for hole in holes if hole is not opening]])
    lower, u, v = nearest(opening, adjacent)
    # Test the nearest boundary pair on the developed cylinder. Its
    # chord need not equal the actual width along the sealing surface.
    axial = abs(float((v - u) @ axis))
    chord = math.sqrt(max(0.0, lower * lower - axial * axial))
    width = math.hypot(axial, 2 * r * math.asin(min(1.0, chord / (2 * r))))
    need(
        width + EPS >= 2,
        "continuous cylindrical sealing land is narrower than 2 mm",
        value=width,
        min_value=2.0,
        chord_mm=lower,
        points_mm=[u, v],
    )
    return dict(
        value=width,
        min_value=2.0,
        chord_mm=lower,
        method="cylinder",
        gap_mm=gap,
        points_mm=[u, v],
        radius_mm=r,
    ), opening


def fixed_band(t, a, b, aperture, seals):
    need(t.fixed(a, b), "sealing parts have no measured rigid connection", parts=[a, b])
    faces = aperture.Faces()
    need(faces, "empty fixed opening")
    if not all(f.geomType() == "PLANE" for f in faces):
        need(not seals, "a face O-ring requires an end plane")
        return _cylindrical_band(t, a, b, aperture)
    n = np.asarray(faces[0].normalAt().toTuple())
    p = np.asarray(faces[0].Center().toTuple())
    if len(faces) > 1:
        levels = [float((np.asarray(f.Center().toTuple()) - p) @ n) for f in faces]
        need(
            all(parallel(n, np.asarray(f.normalAt().toTuple())) for f in faces[1:])
            and max(levels) - min(levels) <= LAND + EPS,
            "non-coplanar fixed opening",
        )
    if seals:
        limits = [_o_ring(t, seal, a, b, aperture, p, n) for seal in seals]
        return dict(seals=seals, method="OR"), limits[0]
    patches, gap = _planar_contact(t, a, b, p, n)
    width, enclosure = _contact_width(patches, aperture)
    need(
        width + EPS >= 2,
        "continuous sealing land is narrower than 2 mm",
        value=width,
        min_value=2.0,
        gap_mm=gap,
        parts=[a, b],
    )
    return dict(value=width, min_value=2.0, gap_mm=gap, method="land"), enclosure


def pocket_cover(t, feature):
    s = feature.segment
    g = feature.data
    cover = g["cover"]
    opening = g["mouth"]
    orings = set()
    for op in s.openings.values():
        if (
            op.mate
            and op.kind == "fixed"
            and op.mate.segment.host == cover
            and qdist(point(op.row["hint"]), opening) <= HINT + EPS
        ):
            orings.update(normalized_refs(t.ctx, op.row, "seals"))
    # With no corresponding feed through the cover the format has no
    # separate 'cover.seals'. Complete verified OR pairs can still enclose it.
    if not orings:
        for name, item in t.ctx.parts.items():
            if item.standard.get("role") == "o_ring":
                try:
                    _o_ring(
                        t, name, s.host, cover, opening, point(opening.Center().toTuple()), g["normal"]
                    )
                except Unresolved:
                    raise
                except (KeyError, OilError):
                    continue
                orings.add(name)
    result, _ = fixed_band(t, s.host, cover, opening, sorted(orings))
    # The land proves enclosure only. Close the measured gap solely under
    # the actual cover footprint, preserving every trimmed hole in it.
    origin, normal = point(opening.Center().toTuple()), g["normal"]
    for face in _planes(t, cover, origin, normal):
        if face.axis @ normal >= 0:
            continue
        patch = common(opening, level(face.face, face.axis, normal, origin))
        if patch.Faces() and max(map(abs, contact_depths(patch, normal, face))) <= LAND + EPS:
            s.seam_masks.append(patch)
    return dict(**result, parts=[s.host, cover], pocket=feature.name)


def plug(t, s, row):
    name = t.ctx.ref(row["part"])
    ref = identifier(row, "feature")
    f = s.features[ref]
    need(
        f.kind == "drill" and f.valid and name != s.host and name not in t.plugs,
        "invalid or repeated plug",
    )
    need(t.fixed(name, s.host), "plug lacks a verified fixed connection", parts=[s.host, name])
    seals = normalized_refs(t.ctx, row, "seals")
    p = point(row["hint"])
    g = f.data
    part = t.ctx.world[name]
    need(
        qdist(p, boundary(part)) <= HINT + EPS and qdist(p, f.shape) <= HINT + EPS,
        "plug hint is not on the actual closure",
    )
    need(
        s.actual is not None and common(boundary(s.actual), part).Faces(),
        "plug does not close a real opening of this segment",
    )
    proof = None
    if not seals:
        # For a plug seated inside the drill, both the host and the plug must
        # present a complete cylindrical belt of contact. A partial arc fails.
        for face in t.ctx.reg.features(name):
            if (
                face.kind != "cylinder"
                or face.bore
                or not parallel(g["axis"], face.axis)
            ):
                continue
            a, b = axial_range(face, g["a"], g["axis"])
            a, b = max(0.0, a), min(float((g["b"] - g["a"]) @ g["axis"]), b)
            if b - a + EPS < 2:
                continue
            u, v = [g["a"] + d * g["axis"] for d in (a, b)]
            # Radius error and eccentricity consume one contact allowance.
            # Keep the plug's actual axis for its complete material belt.
            offset = max(radius(p, face.p, face.axis) for p in (u, v))
            if abs(g["radius"] - face.radius) + offset > LAND + EPS:
                continue
            ends = [face.p + face.axis * (((p - face.p) @ g["axis"]) / (face.axis @ g["axis"]))
                    for p in (u, v)]
            inside = cylinder_lateral(*ends, face.radius)
            outside = cylinder_lateral(u, v, g["radius"])
            if not cut(inside, part).Faces() and not cut(outside, t.ctx.world[s.host]).Faces():
                # Only the annular clearance at an end of this verified
                # belt is sealed. Never cover a hole through the plug.
                if g["radius"] + offset > face.radius:
                    for center, tip in zip((u, v), ends):
                        rim = cut(disk(center, g["axis"], g["radius"]),
                                  disk(tip, g["axis"], face.radius))
                        s.seam_masks.extend(rim.Faces())
                proof = dict(method="cylindrical_land", value=b - a, min_value=2.0)
                break
    if proof is None:
        wet = common(boundary(s.actual), part)
        proof, _ = fixed_band(t, s.host, name, wet, seals)
    s.backers.add(name)
    s.plugs.add(name)
    t.plugs.add(name)
    return dict(**proof, parts=[s.host, name, *seals], feature=ref, plug=name)


def match_opening(t, op):
    s = op.segment
    mate = t.openings[identifier(op.row, "mate")]
    peer = mate.segment
    need(
        s is not peer
        and s.circuit is peer.circuit
        and op.kind == mate.kind
        and identifier(mate.row, "mate") == op.name
        and op.row["peer"] == peer.name
        and mate.row["peer"] == s.name,
        "nonreciprocal or cross-circuit opening",
    )
    need(
        (op.kind == "cut") == (s.host == peer.host),
        "cut requires one host, fixed or rotary requires different hosts",
    )
    need(s.chamber is None or peer.chamber is None, "two variable chambers cannot feed each other")
    if op.kind == "fixed":
        need(t.fixed(s.host, peer.host), "fixed pass-through lacks a verified rigid connection")
    if op.kind in ("fixed", "rotary"):
        seals = normalized_refs(t.ctx, op.row, "seals")
        need(
            set(seals) == set(normalized_refs(t.ctx, mate.row, "seals")),
            "the two sides reference different seals",
        )
    if op.kind == "rotary":
        need(s.chamber is None and peer.chamber is None, "a variable chamber cannot be a rotary joint")
        ring = t.features[identifier(op.row, "ring")]
        need(
            ring.valid
            and ring.kind == "annulus"
            and ring.segment in (s, peer)
            and mate.row["ring"] == ring.name,
            "rotary opening must use its actual annulus",
        )
        op.ring = mate.ring = ring
    op.mate = mate
    mate.mate = op
    return dict(peer=peer.name, mate=mate.name, kind=op.kind, parts=[s.host, peer.host])


def _rotating_axes(t, s, q, center):
    ctx = t.ctx
    need(
        s.body is not None and q.body is not None and s.body != q.body and not t.fixed(s.host, q.host),
        "rotary interface has no relative rotation",
    )
    for a, b in [(s, q), (q, s)]:
        motion = ctx.bodies[a.body]["motion"]
        need(motion in ("base", "spin", "carried"), "axial motion at rotary interface")
        if motion == "base":
            continue
        if motion == "carried":
            need(ctx.bodies[a.body]["parent"] == b.body, "unrelated carried rotary interface")
        elif ctx.bodies[b.body]["motion"] == "carried":
            continue
        if a.body not in ctx.axes:
            raise OilError("rotary interface lacks a measured support axis", dependency=f"body/{a.body}", body=a.body)
        origin = point(ctx.axes[a.body])
        need(
            radius(origin, center) <= AXIS + EPS,
            "groove off measured relative rotation axis",
            body=a.body,
            offset_mm=radius(origin, center),
        )


def _rs(t, seal, s, q, g):
    seats = _verified_seats(t, seal, "rotary_seal", s.host, q.host)
    std = t.ctx.parts[seal].standard
    pose = t.ctx.parts[seal].initial
    a, n = pose[:3, 3], pose[:3, 0]
    b = a + float(std["groove_width_mm"]) * n
    need(
        parallel(n, X) and max(radius(p, g["a"], g["axis"]) for p in (a, b)) <= AXIS + EPS,
        "RS is not coaxial with transfer groove",
        seal=seal,
    )
    groove = next(h for h, seat in seats.items() if seat["kind"] == "groove")
    mate = q.host if groove == s.host else s.host
    contact = float(seats[mate]["counter_diameter"])
    need(
        abs(contact - float(std["contact_diameter_mm"])) <= 2 * (LAND + EPS),
        "open radial gap at RS contact",
        seal=seal,
    )
    diameters = seats[groove]["land_diameters"]
    bore = g["bore"] if groove == s.host else not g["bore"]
    for diameter in diameters:
        gap = (float(diameter) - contact) * (1 if bore else -1)
        need(
            0.03 - EPS <= gap <= 0.15 + EPS,
            "invalid diametral guide gap at RS",
            seal=seal,
            value=gap,
            min_value=0.03,
            max_value=0.15,
        )
    # side_lands stores both shoulders in local seal-axis order. The annulus
    # lies entirely on one side of this seal, even on a reversed installation.
    wet = int((g["a"][0] - (a[0] + b[0]) / 2) * n[0] > 0)
    radii = {mate: contact / 2, groove: float(diameters[wet]) / 2}
    need(
        abs(radii[s.host] - g["land"]) <= LAND + EPS,
        "groove does not run on the RS guide journal",
        seal=seal,
    )
    return min(a[0], b[0]), max(a[0], b[0]), radii[q.host], seal


def rotary(t, op):
    """Authorize only an entire, coaxial, sealed circular transfer."""
    ring = op.ring
    if ring is None or op.mate is None:
        raise OilError("missing measured rotary pair", dependency="pair/" + op.name)
    if ring.segment is not op.segment:
        op = op.mate
    s = op.segment
    q = op.mate.segment
    g = ring.data
    need(parallel(g["axis"], X), "rotary groove axis not parallel to transmission axes")
    _rotating_axes(t, s, q, g["a"])
    seals = normalized_refs(t.ctx, op.row, "seals")
    need(len(seals) == 2, "rotary joint requires exactly two RS seals")
    left, right = sorted(_rs(t, seal, s, q, g) for seal in seals)
    x0, x1 = sorted([g["a"][0], g["b"][0]])
    need(
        left[1] <= x0 + LAND + EPS and right[0] + LAND + EPS >= x1,
        "RS pair does not straddle the full groove",
        groove_x_mm=[x0, x1],
        seal_edges_mm=[left[1], right[0]],
    )
    need(abs(left[2] - right[2]) <= LAND + EPS, "stepped cylinder opposite rotary groove")
    other_radius = left[2]
    if "opposite" in g:
        need(
            g["opposite"] == q.host and set(g["seals"]) == set(seals),
            "one rotary groove references conflicting counterfaces or seals",
        )
    else:
        y, z = g["a"][1:]
        u, v = [np.array([x, y, z]) for x in (left[1], right[0])]
        gap = annulus(u, v, *sorted([g["land"], other_radius]))
        ring.extra.append(gap)
        g.update(
            opposite=q.host,
            seals=seals,
            footprint=gap,
            opposite_r=other_radius,
            seal_edges=[left[1], right[0]],
            full=fuse([ring.shape, gap], single=True),
        )
    # Each opposing hole is a separate aperture, cut by the actual cylindrical
    # land opposite the groove. The whole hole stays opposite it at all angles.
    p = point(op.mate.row["hint"])
    drill = drill_for(q, p)
    span = float(np.linalg.norm(np.max(np.abs(t.material_boxes[q.host] - g["a"]), axis=0))) + 1
    a, b = g["a"] - span * X, g["a"] + span * X
    face = cylinder_lateral(a, b, other_radius)
    aperture = common(face, drill.shape)
    need(
        area(aperture) > 0 and qdist(p, aperture) <= HINT + EPS,
        "opposing rotary hole does not reach the measured guide cylinder",
        hint_mm=p,
    )
    extent = bounds(aperture)[:, 0]
    need(
        extent[0] + LAND + EPS >= x0 and extent[1] <= x1 + LAND + EPS,
        "rotary hole not fully exposed to the annular groove",
        span_mm=extent,
        groove_x_mm=[x0, x1],
        edge_tolerance_mm=LAND,
    )
    p2 = point(op.row["hint"])
    need(
        abs(radius(p2, g["a"], g["axis"]) - other_radius) <= HINT + EPS
        and x0 - HINT - EPS <= p2[0] <= x1 + HINT + EPS,
        "groove-side rotary hint is not on the counterface",
    )
    drill.data.setdefault("trim", []).append((cylinder(a, b, other_radius), g["bore"]))
    s.backers.update([q.host, *seals])
    op.cap = op.mate.cap = aperture
    g.setdefault("ports", {})[op.name] = (op, drill, aperture)
    for side, info in [(1, left), (-1, right)]:
        users = t.seal_users.setdefault(info[3], {})
        need(
            side not in users or users[side] is s.circuit,
            "adjacent grooves use the same side of one RS seal",
        )
        users[side] = s.circuit
    return dict(
        ring=ring.name,
        seals=seals,
        parts=[s.host, q.host, *seals],
        aperture_mm2=area(aperture),
        guide_gap_mm=2 * abs(g["land"] - other_radius),
        groove_x_mm=[x0, x1],
        seal_edges_mm=g["seal_edges"],
    )


def seal_pressures(t):
    """Each physical RS sees the greater static pressure on its two sides."""
    ctx = t.ctx
    commands = pressure_commands(ctx)

    def pressure(circuit, state):
        if circuit.kind == "lube":
            return float(ctx.cases["lube_MPa"])
        engaged = circuit.element in commands[state]
        return float(ctx.cases["engaged_MPa" if engaged else "released_MPa"])

    for seal, sides in t.seal_users.items():
        # Constant lube pressure is independent of shift commands. A seal
        # bordering a pressure chamber needs both sides for the same state.
        required = (commands if any(c.kind == "pressure" for c in sides.values())
                    else ctx.cases["state_limits"])
        physical = all(ctx.oil.get(c.name, {}).get("physical") for c in sides.values())
        pressures = {}
        if physical:
            for state in required:
                if all(state in ctx.oil[c.name]["pressure_states"] for c in sides.values()):
                    pressures[state] = max(pressure(c, state) for c in sides.values())
        ctx.seal_pressure[seal] = pressures
        # Invalid or absent commands leave their own losses unmeasured.
        # They are not evidence of a defect in a shared rotary seal.
        missing = [s for s in ctx.cases["state_limits"] if s not in pressures]
        known = physical and len(pressures) == len(required)
        t.emit(
            None,
            "rs_pressure",
            seal,
            known,
            parts=[seal],
            pressures_MPa=pressures,
            missing_states=missing,
            circuits=sorted({c.name for c in sides.values()}),
            **(
                {} if known else {"reason": "unknown pressure on a rotary seal side", "dependency": "oil pressure"}
            ),
        )
