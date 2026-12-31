"""Continuous equivalent-ball tests, restricted rigid legs and rotary transfer."""

from __future__ import annotations

import math

import cadquery as cq
import networkx as nx
import numpy as np
from common.resolution import FIT
from OCP.BRepAlgoAPI import BRepAlgoAPI_Section

from .oil_features import drill_for
from .oil_geometry import (
    EPS,
    KERNEL,
    OilError,
    Unresolved,
    X,
    annulus,
    axis_distance,
    boolean,
    common,
    cut,
    cylinder,
    fuse,
    need,
    path_clearance,
    point,
    qdist,
    radius,
)
from .oil_model import identifier, records


def _component(c, start, terminal=None):
    # A chamber may not bridge two static passages.
    allowed = [
        s.name for s in c.segments.values() if s.measured and (s.chamber is None or s is terminal)
    ]
    graph = c.rigid.subgraph(allowed)
    need(start.name in graph, "leg starts in an unproved oil segment")
    return tuple(sorted(nx.node_connected_component(graph, start.name)))


def _working_chamber(s):
    d = s.chamber
    if d is None or not d["valid"]:
        raise OilError("no independently measured pressure annulus", dependency="chamber/" + s.name)
    a = np.array([d["x_floor"], *d["yz"]])
    x = d["x_face"]
    if (x - a[0]) * d["dx"] < 0:
        x += d["dx"]
    b = np.array([x, *d["yz"]])
    return a, b, float(d.get("wet_ri", d["ri"])), float(d.get("wet_ro", d["ro"]))


def _terminal(op, p, r):
    if op.kind == "outlet":
        need(op.valid and op.cap is not None, "unverified lubrication outlet")
        # Compare to the finite aperture once. The original, unshifted
        # polyline must still pass the independent swept-ball test.
        distance = qdist(p, op.cap)
        need(
            distance <= FIT + EPS,
            "ball path does not end on actual outlet",
            value=distance,
            max_value=FIT,
            center_mm=p,
        )
        return {"terminal_error_mm": distance}
    need(op.kind == "chamber" and op.valid, "wrong terminal opening")
    a, b, ri, ro = _working_chamber(op.segment)
    width = abs(b[0] - a[0])
    dx = op.segment.chamber["dx"]
    expected = b[0] - math.copysign(r, b[0] - a[0])
    need(
        abs(p[0] - expected) <= FIT + EPS,
        "ball not tangent to minimum-width piston face",
        expected_x_mm=expected,
        center_mm=p,
    )
    rho = radius(p, a)
    clearance = min(rho - ri, ro - rho)
    floor_clearance = math.copysign(1.0, b[0] - a[0]) * (p[0] - a[0])
    need(
        min(clearance, floor_clearance) > EPS,
        "terminal center leaves the working annulus",
        clearance_kind="outside",
        center_mm=p,
    )
    # Along the extension the moving plane stays at distance r, the fixed
    # floor recedes, and both cylindrical clearances remain constant.
    end = p + math.copysign(abs(dx), b[0] - a[0]) * X
    return dict(
        tangent_x_mm=b[0],
        min_width_mm=width,
        radial_clearance_mm=clearance,
        floor_clearance_mm=floor_clearance,
        terminal_clearance_mm=min(r, clearance, floor_clearance, width - r),
        added_stroke_mm=abs(dx),
        expanded_end_mm=end,
    )


def _torus(op, a, b, r):
    ring = op.ring
    need(op.valid and op.mate and op.mate.valid and ring and ring.valid, "unproved rotary transfer")
    g = ring.data
    if "full" not in g or not ring.segment.measured:
        raise OilError("actual continuous annulus is not closed", dependency="wet/" + ring.segment.name)
    h = [float((p - g["a"]) @ g["axis"]) for p in (a, b)]
    rho = [radius(p, g["a"], g["axis"]) for p in (a, b)]
    delta = max(abs(h[0] - h[1]), abs(rho[0] - rho[1]))
    need(
        delta <= FIT + EPS,
        "rotary leg centers do not share one circular locus",
        value=delta,
        max_value=FIT,
        axial_mm=h,
        radii_mm=rho,
    )
    # An axisymmetric rectangular slot contains the whole torus iff the
    # meridian circle fits. Every interpolated circle fits by convexity.
    margin = min(min(h), g["width"] - max(h), min(rho) - g["ri"], g["ro"] - max(rho))
    need(
        margin > EPS,
        "rotary centerline leaves the actual groove",
        clearance_kind="outside",
        ring=ring.name,
        radii_mm=rho,
        axial_mm=h,
    )
    if r is not None:
        need(
            margin + EPS >= r,
            "full swept sphere ring does not fit the actual groove",
            value=margin,
            min_value=r,
            ring=ring.name,
            radii_mm=rho,
            axial_mm=h,
        )
    return dict(
        ring=ring.name, radial_mm=rho, stations_mm=h, min_clearance_mm=margin, matching_error_mm=delta
    )


def _crossing(p, op):
    if op.kind != "rotary" or op.ring.segment is op.segment:
        return
    need(op.cap is not None and op.valid, "unknown rotary mouth")
    edges = [cq.Edge.makeLine(tuple(a), tuple(b)) for a, b in zip(p, p[1:])]
    # A real crossing is topological. Near misses cannot be accepted by a
    # positional tolerance on the path vertices or by a clearance radius.
    # Sectioning all edges together would also return their mutual bends.
    if not any(boolean(BRepAlgoAPI_Section, op.cap, [edge]).Vertices() for edge in edges):
        raise OilError("path misses its opposing rotary hole", opening=op.name,
                       distance_mm=min(op.cap.distances(*edges)), clearance_kind="disconnected")


def _rotary_access(op):
    # Only the facing oil gap at *this* measured hole may supplement the
    # groove. No part of the other rotor's drilled network is borrowed.
    feature = op.ring
    g = feature.data
    drill = drill_for(op.segment, point(op.row["hint"]))
    d = drill.data
    span = g["ro"] - g["ri"] + d["radius"] + 1
    extended = cylinder(d["a"] - span * d["axis"], d["b"] + span * d["axis"], d["radius"])
    mouth = common(g["footprint"], extended)
    need(mouth.Solids(), "no physical opening through rotary guide gap")
    return [feature.shape, mouth]


def _region(t, c, start, finish):
    terminal = finish.segment if finish.kind == "chamber" else None
    members = _component(c, start.segment, terminal)
    need(
        finish.segment.name in members,
        "leg is not continuous on one rigid component",
        clearance_kind="disconnected",
    )
    transfer = [
        op for op in (start, finish) if op.kind == "rotary" and op.ring.segment is not op.segment
    ]
    cache_key = (c.name, members, tuple(op.name for op in transfer))
    if cache_key not in t.region_cache:
        solids = []
        for name in members:
            s = c.segments[name]
            if s.actual is None or not s.measured:
                raise OilError("uncertified wet boundary on a required rigid leg",
                               dependency="wet/" + name, segment=name)
            if s.chamber is not None:
                solids.append(annulus(*_working_chamber(s)))
            else:
                gaps = [f.data["footprint"] for f in s.features.values() if "footprint" in f.data]
                solids.append(cut(s.actual, *gaps) if gaps else s.actual)
        included = set()
        for op in transfer:
            slot, mouth = _rotary_access(op)
            if op.ring.name not in included:
                solids.append(slot)
                included.add(op.ring.name)
            solids.append(mouth)
        fit = max((d for _, _, d in c.rigid.subgraph(members).edges(data="fit", default=0.)),
                  default=0.)
        t.region_cache[cache_key] = fuse(solids, single=True, fit=fit)
    core = t.region_cache[cache_key]
    ends = [op for op in (start, finish) if op.kind in ("port", "outlet")]
    region_key = (cache_key, tuple(o.name for o in ends))
    if region_key not in t.region_cache:
        for op in ends:
            need(op.extension is not None, "missing measured normal extension", opening=op.name)
        t.region_cache[region_key] = fuse([core, *[o.extension for o in ends]], single=True)
    return t.region_cache[region_key], (core if ends else None), region_key


def _measure_route(t, c, target, row, observe):
    need(
        target.valid and c.port and c.port.valid,
        "real inlet or endpoint unavailable",
        clearance_kind="disconnected",
    )
    if not target.segment.measured or not c.port.segment.measured:
        segment = c.port.segment if not c.port.segment.measured else target.segment
        raise OilError("required inlet or endpoint does not have a verified wet domain",
                       dependency="wet/" + segment.name)
    need(
        c.targets.get(target.name, {}).get("connected", True),
        "target not reached through the measured openings",
        clearance_kind="disconnected",
    )
    legs = records(row, "legs", required=True)
    r = c.ball_r
    previous = None
    previous_end = None
    facts = []
    transfers = []
    terminal = {}
    for i, leg in enumerate(legs):
        try:
            start = c.openings[identifier(leg, "from")]
            finish = c.openings[identifier(leg, "to")]
            need(
                start is (c.port if previous is None else previous.mate),
                "broken port-to-rotary leg sequence",
                clearance_kind="disconnected",
            )
            need(
                finish is target if i == len(legs) - 1 else finish.kind == "rotary",
                "wrong intermediate or terminal opening",
            )
            need(start.valid and finish.valid, "unverified leg opening", clearance_kind="disconnected")
            need(
                isinstance(leg["path"], list) and len(leg["path"]) >= 2,
                "ball path must contain at least two points",
            )
            pts = [point(q) for q in leg["path"]]
            need(
                all(np.linalg.norm(a - b) > KERNEL for a, b in zip(pts, pts[1:])),
                "coincident consecutive centers in ball path",
            )
            if previous is None:
                err = qdist(pts[0], start.cap)
                need(
                    err <= FIT + EPS,
                    "sphere path starts off actual inlet",
                    center_mm=pts[0],
                    value=err,
                    max_value=FIT,
                )
            else:
                transfers.append(_torus(previous, previous_end, pts[0], None))
                observe(transfers[-1]["min_clearance_mm"])
            if finish is target:
                terminal = _terminal(target, pts[-1], r)
                if "terminal_clearance_mm" in terminal:
                    observe(terminal["terminal_clearance_mm"])
            _crossing(pts, start)
            _crossing(pts, finish)
            region, core, cache_key = _region(t, c, start, finish)
            swept = path_clearance(
                pts,
                region,
                None,
                unextended=core,
                extensions=[op.extension for op in (start, finish) if op.kind in ("port", "outlet")],
                cache=t.path_cache.setdefault(cache_key, {}),
                observe=observe,
            )
            facts.append(
                dict(
                    index=i, start=start.name, finish=finish.name, edges=len(pts) - 1, **swept.details()
                )
            )
            previous, previous_end = finish, pts[-1]
        except OilError as exc:
            exc.values.update(leg=i, completed_legs=facts, transfers=transfers)
            raise
        except (KeyError, IndexError, TypeError) as exc:
            raise OilError("invalid route record: " + str(exc), leg=i, completed_legs=facts) from exc
        except Exception as exc:
            raise Unresolved(str(exc) or type(exc).__name__, leg=i, completed_legs=facts) from exc
    clearance = min(
        [f["value"] for f in facts]
        + [u["min_clearance_mm"] for u in transfers]
        + [terminal.get("terminal_clearance_mm", math.inf)]
    )
    if target.kind == "chamber" and clearance + EPS < r:
        # The supplied endpoint remains the required nominal tangent
        # center. A smaller ball can be advanced axially to the same
        # loaded plane. Radial clearance is constant, floor clearance
        # increases, face clearance decreases to the measured radius.
        a, b, _, _ = _working_chamber(target.segment)
        advance = math.copysign(r - clearance, b[0] - a[0])
        terminal["tangent_advance_mm"] = abs(advance)
        terminal["reduced_tangent_center_mm"] = previous_end + advance * X
        terminal["reduced_expanded_end_mm"] = terminal["expanded_end_mm"] + advance * X
    return dict(
        target=target.name,
        value=clearance,
        min_value=r,
        legs=facts,
        transfers=transfers,
        **terminal,
    )


def _evidence(c, kind, *, measured=None, upper=None):
    """Only a complete certified path supplies a usable equivalent area.

    A partial witness bounds the radius from above. It must never be
    treated as an attained radius or converted to a flow area.
    """
    return dict(
        clearance_kind=kind,
        clearance_mm=measured,
        clearance_upper_mm=upper,
        required_radius_mm=c.ball_r,
        area_required_mm2=16 if c.kind == "lube" else 10,
        area_mm2=None if measured is None else math.pi * measured**2,
        aperture_only=bool(kind == "continuous" and measured + EPS < c.ball_r),
    )


def route(t, c, target, row, measured=None):
    upper = math.inf

    def observe(value):
        nonlocal upper
        upper = min(upper, float(value))

    def attach(info):
        if target.name in c.targets:
            c.targets[target.name].update(info)
        return info

    try:
        if isinstance(measured, OilError):
            upper = measured.upper
            raise measured
        result = measured if measured is not None else _measure_route(t, c, target, row, observe)
    except OilError as exc:
        if isinstance(exc, Unresolved):
            kind = "upper_bound" if math.isfinite(upper) else "unresolved"
        else:
            kind = exc.values.get("clearance_kind", "invalid")
        fields = attach(_evidence(c, kind, upper=upper if kind == "upper_bound" else None))
        exc.values.update(fields)
        raise
    radius_mm = float(result["value"])
    result.update(attach(_evidence(c, "continuous", measured=radius_mm)))
    # Do not relax any rated condition. This is still an explicit failure
    # even when an entire smaller swept ball is physically demonstrated.
    if radius_mm + EPS < c.ball_r:
        raise OilError("continuous ball clearance below requirement", **result)
    return result


def plan(t, c):
    requested = {}
    raw = c.row.get("routes")
    if not isinstance(raw, list):
        t.emit(c, "routes", None, False, reason="expected per-target routes array")
        raw = []
        # Invalid proof syntax does not change the actual static pressure.
    valid = True
    for i, row in enumerate(raw):
        name = row.get("target") if isinstance(row, dict) else None
        if not isinstance(name, str) or name not in c.targets:
            t.emit(c, "extra_route", i, False, reason="route does not name a circuit terminal")
            valid = False
        else:
            requested.setdefault(name, []).append(i)
    submit = getattr(getattr(t.ctx, "checks", None), "oil_routes", None)
    jobs = [(name, indices[0]) for name, indices in requested.items()
            if len(indices) == 1 and c.targets[name]["connected"]]
    tasks = submit(c, jobs) if jobs and submit else ()
    return requested, valid, tasks


def routes(t, c, prepared=None):
    requested, valid, tasks = prepared if prepared is not None else plan(t, c)
    measured = {}
    for task in tasks:
        measured.update(task.result())
    for name, data in c.targets.items():
        rows = requested.get(name, [])
        op = c.openings[name]
        data.update(_evidence(c, "invalid"))
        if len(rows) != 1:
            t.emit(
                c,
                "route",
                name,
                False,
                target=name,
                count=len(rows),
                reason="expected one route to this endpoint",
                **_evidence(c, "invalid"),
            )
            data["flow"] = False
        else:
            data["flow"] = t.check(
                c,
                "route",
                name,
                route,
                c,
                op,
                c.row["routes"][rows[0]],
                measured.get(name),
                affect=False,
                target=name,
                **_evidence(c, "invalid"),
            )
        data["ok"] = data["connected"] and data["flow"] and data["valid"]
        valid &= data["ok"]
    c.flow = bool(valid and c.targets)


def centrifugal(t, c, op):
    """Minimum radius on same-body connected fluid, never the pump line."""
    s = op.segment
    d = s.chamber
    if not d or not s.measured or not op.valid:
        raise OilError("unmeasured pressure chamber", dependency="chamber/" + op.name)
    d.update(r0=None, local_sealed=False)
    members = nx.node_connected_component(c.rigid, s.name)
    center = np.array([d["x_floor"], *d["yz"]])
    values = {}
    for name in sorted(members):
        seg = c.segments[name]
        if not seg.measured or not seg.sealed or not t.fixed(seg.host, s.host):
            raise OilError("unverified co-rotating fluid boundary",
                           dependency="wet/" + name, segment=name)
        if any(not o.valid for o in seg.openings.values() if o.kind in ("fixed", "cut")):
            raise OilError("unverified internal chamber aperture",
                           dependency="junction/" + name, segment=name)
        values[name] = min(axis_distance(shape, center) for shape in seg.ends())
    r0 = min(values.values())
    d.update(r0=r0, local_sealed=True)
    return dict(
        element=d["element"],
        side=d["side"],
        value=r0,
        r0_mm=r0,
        radial_minima_mm=values,
        axis_point_mm=center,
    )
