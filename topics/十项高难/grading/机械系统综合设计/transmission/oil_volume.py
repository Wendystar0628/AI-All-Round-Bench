"""Prove wet closure, nonpenetration, true apertures and physical connectivity."""

from __future__ import annotations

import itertools

import networkx as nx
import numpy as np
from common.geometry import bounds, nearest

from .oil_features import machining_coverage, reconstructed_segment
from .oil_geometry import (
    EPS,
    HINT,
    KERNEL,
    LAND,
    OilError,
    Unresolved,
    X,
    area,
    axis_distance,
    bbox_gap,
    boundary,
    common,
    compound,
    cut,
    intrusion,
    material_overlaps,
    need,
    point,
    qdist,
    vertex,
    volume,
    wall_match,
)
from .oil_model import normalized_refs
from .oil_seals import fixed_band


def end_material(t):
    """Assemble the second chamber endpoint without modifying ctx.world."""
    deltas = {}
    for element in t.ctx.element_data.values():
        axis = point(element.get("direction", [1, 0, 0]))
        for name, signed in element.get("travel_mm", {}).items():
            if name in t.ctx.world and signed is not None:
                deltas[name] = axis * float(signed)
        for name, info in element.get("seals", {}).items():
            if info.get("dx") is not None:
                deltas[name] = float(info["dx"]) * X
    for s in t.segments.values():
        if s.chamber is not None:
            d = s.chamber
            deltas[d["piston"]] = float(d["dx"]) * X
            for seal in d["seals"]:
                if t.fixed(seal, d["piston"]):
                    deltas[seal] = float(d["dx"]) * X
    for name, delta in deltas.items():
        if name in t.ctx.world and np.any(delta):
            t.end_world[name] = t.ctx.world[name].translate(tuple(delta))
            t.end_boxes[name] = t.material_boxes[name] + delta


def _penetration(t, s, shape, end, *, candidate=False):
    world, boxes = (t.end_world, t.end_boxes) if end else (t.ctx.world, t.material_boxes)
    box = bounds(shape)
    count = 0

    # AABB overlap is common for concentric shafts nested in annular
    # chambers. The cylinder enclosing an AABB and the opposing measured
    # minimum radius can exclude them without a large BOP on every pair.
    def radial_min(obj, name=None):
        cache_key = obj
        if name is not None and obj is t.ctx.world[name]:
            # A stack of identical steel plates at different X stations
            # has the same distance to this line in each local frame.
            part = t.ctx.parts[name]
            rot = part.initial[:3, :3]
            offset = -part.initial[:3, 3].copy()
            offset[0] = 0.0
            cache_key = (part.digest, tuple(rot.T @ X), tuple(rot.T @ offset))
        if cache_key not in t.radial_min:
            try:
                t.radial_min[cache_key] = axis_distance(obj, np.zeros(3))
            except Exception:
                t.radial_min[cache_key] = 0.0
        return t.radial_min[cache_key]

    def radial_max(b):
        return float(np.linalg.norm(np.max(np.abs(b[:, 1:]), axis=0)))

    high = radial_max(box)
    # The independently revolved piston chamber includes both guide gaps.
    # Its radii apply only to that measured solid, never to a submitted STEP.
    chamber = s.chamber if shape is s.actual or shape is s.actual_end else None
    if chamber:
        offset = float(np.linalg.norm(chamber["yz"]))
        high = min(high, offset + chamber["wet_ro"])
        inner = max(0., chamber["wet_ri"] - offset, offset - chamber["wet_ro"])
    for name in material_overlaps(box, boxes):
        if end and s.actual_end is None and world[name] is t.ctx.world[name]:
            continue
        if name not in s.backers:
            other = radial_max(boxes[name])
            if (
                high < other
                and high + KERNEL < radial_min(world[name], name)
                or other < high
                and other + KERNEL < (inner if chamber else radial_min(shape))
            ):
                continue
        count += 1
        intersection = common(shape, world[name])
        shared = intrusion(intersection)
        need(
            not shared,
            "oil occupies material",
            value=shared,
            max_value=0.,
            contact_resolution_mm=LAND,
            parts=sorted(set([name, s.host])),
            compressed=end,
        )
        # A submitted extension within the contact resolution still cannot
        # increase the working bore. Reconstruct the physical domain before
        # testing the route or comparing the submitted wall against it.
        if candidate and intersection.Solids():
            raise OilError("reconstruct oil wall at material contact", parts=[name])
    return count


def _closers(t, s, end):
    """Permitted walls, seams and real apertures only, never the engine void."""
    world = t.end_world if end else t.ctx.world
    materials = [world[n] for n in sorted(s.backers)]
    caps = list(s.seam_masks)
    for o in s.openings.values():
        if o.kind in ("port", "outlet") and o.cap is not None and o.valid:
            caps.append(o.cap)
        if o.mate:
            peer = o.mate.segment
            adjacent = peer.actual_end if end and peer.actual_end is not None else peer.actual
            if adjacent is not None:
                materials.append(adjacent)
    return materials, caps


def _exposed(t, s, shape, end):
    # Boundary subtraction runs on trimmed faces. Positive exposed patches,
    # including very small ones, are leaks. 0.05 does not enter this test.
    materials, caps = _closers(t, s, end)
    skin = boundary(shape)
    rest = cut(skin, *materials)
    if rest.Faces() and caps:
        rest = cut(rest, *caps)
    # A larger bore can meet a smaller one. The annular shoulder is a
    # real wet face of the peer; admit only the part inside the physically
    # enclosed opening, never arbitrary faces of that other part.
    if rest.Faces():
        for op in s.openings.values():
            if op.kind != "fixed" or not op.mate:
                continue
            peer = op.mate.segment
            if not t.fixed(s.host, peer.host):
                continue
            try:
                proof, enclosure = _band(t, op)
            except Unresolved:
                raise
            except (OilError, KeyError):
                continue
            fit = proof.get("gap_mm", 0.)
            backed = [common(enclosure, t.ctx.world[peer.host], fit=fit)]
            if fit:
                # Only the measured, sealed junction can bridge a contact
                # gap. Intersect the two independently: OCCT may drop the
                # shoulder at a shared edge of a compound of adjacent solids.
                adjacent = peer.actual_end if end and peer.actual_end is not None else peer.actual
                backed.append(common(enclosure, adjacent, fit=fit))
            rest = cut(rest, *(f for f in backed if f.Faces()), fit=fit)
            if not rest.Faces():
                break
    missing = area(rest)
    if missing > 0:
        face = max(rest.Faces(), key=lambda f: f.Area())
        witness = nearest(vertex(face.Center().toTuple()), face)[2]
        raise OilError(
            "unsealed or unregistered opening on true wet boundary",
            value=missing,
            max_value=0.,
            exposed_mm2=missing,
            point_mm=witness,
            compressed=end,
        )
    return missing


def _fixture(t, s):
    if s.actual is None:
        raise OilError("missing oil segment solid", dependency="domain/" + s.name)
    checks, uncovered = 0, 0.0
    for i, shape in enumerate(s.ends()):
        need(len(shape.Solids()) == 1 and volume(shape) > 0, "segment is not a single positive solid")
        candidate = shape is s.declared and s.chamber is None and "domain" not in s.row
        checks += _penetration(t, s, shape, bool(i), candidate=candidate)
        uncovered += _exposed(t, s, shape, bool(i))
    if s.actual_end is None:
        checks += _penetration(t, s, s.actual, True)
    if s.chamber is None:
        for feature in s.features.values():
            if "full" in feature.data:
                missing = volume(cut(feature.data["full"], s.actual))
                need(
                    not missing,
                    "full ring or oil-side RS gap is missing",
                    feature=feature.name,
                    missing_mm3=missing,
                )
    return dict(
        exposed_mm2=uncovered,
        material_tests=checks,
        volumes_mm3=[volume(v) for v in s.ends()],
        reconstructed=s.reconstructed,
    )


def _step(t, s, end):
    actual, given = (s.actual_end, s.compressed) if end else (s.actual, s.declared)
    if s.row.get("domain") == "measured":
        need(s.step_ok and actual is not None and s.measured,
             "no proved wet boundary for measured domain", dependency="wet/" + s.name)
        return dict(source="measured", compressed=end)
    if actual is None or given is None or not s.measured:
        raise OilError("cannot compare STEP to an unproved physical domain",
                       dependency=("domain/" if given is None else "wet/") + s.name)
    # Even within the bilateral tolerance a submitted segment may not intrude.
    def check_extension():
        _penetration(t, s, given, end)
    return dict(**wall_match(given, actual, check_extension=check_extension),
                compressed=end, max_value=0.05)


def _observed(fn, *args):
    """A rejected domain is a measurement too. Keep it until its geometry changes."""
    try:
        return fn(*args)
    except OilError as exc:
        if exc.__cause__ is not None:
            exc.cause_name = type(exc.__cause__).__name__
        return exc.with_traceback(None)


def _reuse(t, result):
    if isinstance(result, OilError):
        raise result
    return result


def audit(t):
    """Reconstruction fallback never treats 'small leak' as 'wall tolerance'.

    The normal path certifies the proposed shape itself, with whole-surface
    B-rep coverage by material plus verified real openings. When it misses a
    wall, rebuild the tool union and repeat that exact proof. Only *then*
    consider whether the proposal is within 0.05 of the real cavity.
    """
    end_material(t)
    t.radial_min = {}
    results, changed = {}, {}
    def closures(s):
        # Only the openings listed by _closers and _band consult other
        # segments. Each peer is either its original or its one rebuilt
        # solid. Retain which version was in use, including later rollbacks.
        return frozenset(o.mate.segment for o in s.openings.values()
                         if o.mate and o.mate.segment in changed)

    checks = getattr(t.ctx, "checks", None)
    first = checks.wet(t) if checks is not None else None
    machining = {}
    for s in t.segments.values():
        initial, operations = next(first) if first is not None else (None, None)
        if operations is not None:
            machining[s] = operations
        peers = closures(s)
        if initial is None or peers:
            initial = _observed(_fixture, t, s)
        results[s] = peers, initial
        if isinstance(initial, OilError) and not isinstance(initial, Unresolved):
            if s.chamber is not None or "domain" in s.row:
                continue
            try:
                rebuilt = reconstructed_segment(t, s)
            except OilError as exc:
                t.emit(s, "rebuild", None, False, reason=str(exc), **exc.values)
                continue
            changed[s] = s.actual
            s.actual = rebuilt
            s.reconstructed = True
    if checks is not None:
        checks.start_steps(t.ctx)
    # Keep the submitted solid as the diagnostic witness whenever the
    # inferred replacement also fails closure. A guessed tool extension
    # must never introduce a spurious overlap in a neighboring passage.
    rejected = []
    for s in changed:
        try:
            results[s] = closures(s), _fixture(t, s)
        except Unresolved as exc:
            t.emit(s, "rebuild", None, False, reason=str(exc), **exc.values)
            rejected.append(s)
        except OilError:
            rejected.append(s)
    for s in rejected:
        s.actual = changed.pop(s)
        s.reconstructed = False
    for s in t.segments.values():
        if s in results and results[s][0] == closures(s):
            s.measured = t.check(s, "wet", None, _reuse, results[s][1], seal=True)
        else:
            s.measured = t.check(s, "wet", None, _fixture, s, seal=True)
        if s.actual is not None:
            t.actual_boxes[s] = [bounds(sh) for sh in s.ends()]
            if s in machining and s not in changed:
                t.check(s, "machining", None, _reuse, machining[s])
            else:
                t.check(s, "machining", None, machining_coverage, s, s.actual)
        for end in [False, True] if s.actual_end is not None else [False]:
            success = t.check(s, "wall", "compressed" if end else "initial", _step, s, end, affect=False)
            s.step_ok &= success


def _patches(surface):
    """Keep distinct holes distinct, but join a cut split at a periodic seam."""
    faces = surface.Faces()
    if len(faces) <= 1:
        return faces
    graph = nx.Graph()
    graph.add_nodes_from(range(len(faces)))
    by_edge = {}
    for i, face in enumerate(faces):
        for edge in face.Edges():
            if edge.Length() > EPS:
                if edge in by_edge:
                    graph.add_edge(i, by_edge[edge])
                else:
                    by_edge[edge] = i
    return [compound([faces[i] for i in sorted(group)]) for group in nx.connected_components(graph)]


def _common_wall(s, q, *, fixed=0):
    if s.actual is None or q.actual is None:
        raise OilError("missing solid on a pass-through", dependency="domain")
    left, right = boundary(s.actual), boundary(q.actual)
    start = common(left, right)
    fit = 0.
    if fixed and len(_patches(start)) < fixed:
        # Candidate junction only. The finite opposing material lands must
        # independently prove enclosure and their actual gap in fixed_band.
        fit = LAND
        start = common(left, right, fit=fit)
    if s.actual_end is not None or q.actual_end is not None:
        a = s.actual_end if s.actual_end is not None else s.actual
        b = q.actual_end if q.actual_end is not None else q.actual
        finish = common(boundary(a), boundary(b), fit=fit)
        need(
            not cut(start, finish).Faces() and not cut(finish, start).Faces(),
            "piston changes or covers the chamber inlet on its stroke",
            initial_mm2=area(start),
            compressed_mm2=area(finish),
        )
        chamber = s.chamber or q.chamber
        floor = chamber["x_floor"]
        face = chamber["x_face"]
        dx = chamber["dx"]
        piston = face if (face - floor) * dx >= 0 else face + dx
        low, high = sorted([floor, piston])
        if start.Faces():
            span = bounds(start)[:, 0]
            need(
                span[0] >= low - LAND - EPS and span[1] <= high + LAND + EPS,
                "feed runs through a moving PS guide gap",
                span_mm=span,
                working_interval_mm=[low, high],
            )
    return _patches(start)


def _overlaps(t, s, q):
    worst = 0.0
    for i, a in enumerate(s.ends()):
        for j, b in enumerate(q.ends()):
            if a is None or b is None:
                raise OilError("missing solid at segment boundary", dependency="domain")
            if s.chamber and q.chamber and s.chamber["element"] == q.chamber["element"] and i != j:
                continue
            box_a, box_b = t.actual_boxes[s][i], t.actual_boxes[q][j]
            if np.any(np.minimum(box_a[1], box_b[1]) - np.maximum(box_a[0], box_b[0]) <= LAND):
                continue
            overlap = intrusion(common(a, b))
            worst = max(worst, overlap)
            need(
                not overlap,
                "overlap between oil segments",
                value=overlap,
                max_value=0.,
                contact_resolution_mm=LAND,
                peer=q.name,
                compressed=[bool(i), bool(j)],
            )
    return worst


def _declared_overlap(t, s, q):
    for i, a in enumerate([s.declared, s.compressed]):
        for j, b in enumerate([q.declared, q.compressed]):
            if a is None or b is None:
                continue
            if s.chamber and q.chamber and s.chamber["element"] == q.chamber["element"] and i != j:
                continue
            # The exact path was already checked above.
            if (a is s.actual or a is s.actual_end) and (b is q.actual or b is q.actual_end):
                continue
            if bbox_gap(bounds(a), bounds(b)) > KERNEL:
                continue
            overlap = intrusion(common(a, b))
            need(
                not overlap,
                "submitted fluid segments overlap",
                value=overlap,
                max_value=0.,
                contact_resolution_mm=LAND,
                peer=q.name,
                compressed=[bool(i), bool(j)],
            )


def _pair(t, s, q, ops):
    if s.actual is None or q.actual is None:
        raise OilError("missing peer fluid solid", peer=q.name, dependency="domain/" + q.name)
    worst = _overlaps(t, s, q)
    pieces = _common_wall(s, q, fixed=sum(op.kind == "fixed" for op in ops))
    need(
        len(pieces) == len(ops),
        "positive-area junction count differs from index",
        peer=q.name,
        actual_openings=len(pieces),
        declared_openings=len(ops),
        shared_area_mm2=sum(area(x) for x in pieces),
    )
    entries = []
    for op in ops:
        mate = op.mate
        if op.kind == "rotary":
            if op.cap is None:
                raise OilError("missing measured rotary aperture", opening=op.name, dependency="rotary/" + op.name)
            matching = [f for f in pieces if common(f, op.cap).Faces()]
        else:
            a, b = point(op.row["hint"]), point(mate.row["hint"])
            matching = [f for f in pieces if qdist(a, f) <= HINT + EPS and qdist(b, f) <= HINT + EPS]
        need(
            len(matching) == 1,
            "opening hints do not select one physical pass-through",
            opening=op.name,
            peer=q.name,
            mate=mate.name,
        )
        patch = matching[0]
        pieces.remove(patch)
        need(area(patch) > 0, "line or point contact is not a fluid passage")
        if op.kind == "rotary":
            need(
                not cut(patch, op.cap).Faces() and not cut(op.cap, patch).Faces(),
                "rotary interface differs from its complete drilled aperture",
            )
        op.cap = mate.cap = patch
        op.valid = mate.valid = True
        c = s.circuit
        c.graph.add_edge(s.name, q.name)
        if op.kind != "rotary":
            c.rigid.add_edge(s.name, q.name)
        entries.append(dict(opening=op.name, mate=mate.name, area_mm2=area(patch)))
        if op.kind == "fixed":
            # Connectivity and sealing remain separate measurements.
            if not t.check(s, "seal", op.name, _seal, op, seal=True):
                q.sealed = False
    return dict(peer=q.name, parts=sorted(set([s.host, q.host])), apertures=entries, overlap_mm3=worst)


def _band(t, op):
    s, peer = op.segment, op.mate.segment
    stamp = tuple(sorted([(op.name, id(s.actual)), (op.mate.name, id(peer.actual))]))
    if stamp not in t.seam_cache:
        patch = op.cap
        if patch is None:
            p, q = point(op.row["hint"]), point(op.mate.row["hint"])
            faces = [
                g
                for g in _common_wall(s, peer, fixed=sum(
                    o.kind == "fixed" and o.mate is not None and o.mate.segment is peer
                    for o in s.openings.values()
                ))
                if qdist(p, g) <= HINT + EPS and qdist(q, g) <= HINT + EPS
            ]
            need(len(faces) == 1, "fixed opening not located at one wet junction")
            patch = faces[0]
        ids = normalized_refs(t.ctx, op.row, "seals")
        t.seam_cache[stamp] = fixed_band(t, s.host, peer.host, patch, ids)
    return t.seam_cache[stamp]


def _seal(t, op):
    s, peer = op.segment, op.mate.segment
    ids = normalized_refs(t.ctx, op.row, "seals")
    result, _ = _band(t, op)
    s.circuit.rigid[s.name][peer.name]["fit"] = result.get("gap_mm", 0.)
    return dict(**result, peer=peer.name, parts=[s.host, peer.host, *ids])


def joins(t):
    for s, q in itertools.combinations(t.segments.values(), 2):
        if s.actual is None or q.actual is None:
            continue
        ops = [o for o in s.openings.values() if o.mate and o.mate.segment is q]
        lower = min(bbox_gap(a, b) for a, b in itertools.product(t.actual_boxes[s], t.actual_boxes[q]))
        if not ops and lower > 0.1 + KERNEL:
            continue
        if s.circuit is q.circuit:
            if not t.check(s, "junction", q.name, _pair, s, q, ops):
                q.valid = False
        if s.reconstructed or q.reconstructed or s.chamber or q.chamber:
            if not t.check(s, "step_overlap", q.name, _declared_overlap, s, q, affect=False):
                s.step_ok = q.step_ok = False
