"""Pressure and lubrication checks for the assembled transmission.

Public entry points are run(ctx) and load_domain(ctx, segment, compressed).
Oil measurements are independent of the score and of the mechanism solver.
"""

from __future__ import annotations

from copy import copy

import networkx as nx

from . import (
    oil_features,
    oil_isolation,
    oil_routes,
    oil_seals,
    oil_terminals,
    oil_volume,
)
from .oil_contacts import publish, rotary_contacts
from .oil_geometry import OilError, need, point, volume
from .oil_model import (
    Circuit,
    Feature,
    Inspection,
    Opening,
    Segment,
    identifier,
    load_domain as _load_step,
    pressure_commands,
    pressure_elements,
    records,
)

__all__ = ["run", "load_domain", "rotary_contacts"]


def _index_segment(t, c, row):
    name = identifier(row, "name")
    if name in t.segments:
        t.segments[name].valid = False
        raise OilError("nonunique segment name", segment=name)
    host = t.ctx.ref(identifier(row, "host"))
    s = Segment(row, c, host, t.ctx.body_of.get(host))
    c.segments[name] = t.segments[name] = s
    c.graph.add_node(name)
    c.rigid.add_node(name)
    need(
        not t.ctx.parts[host].standard and s.body is not None,
        "oil segment not assigned to a real custom host",
        parts=[host],
    )
    need(
        t.ctx.bodies[s.body]["motion"] in ("base", "spin", "carried"),
        "fixed passages and chamber hosts may not translate",
    )
    return dict(segment=name, parts=[host], body=s.body)


def _index_item(t, s, row, kind):
    item = kind(row, s)
    if kind is Feature:
        registries = [t.features, s.features]
    else:
        registries = [t.openings, s.openings, s.circuit.openings]
        point(row["hint"])
        need(
            item.kind in ("port", "cut", "fixed", "rotary", "chamber", "outlet"),
            "unrecognized oil opening",
        )
        if item.kind not in ("cut", "fixed", "rotary"):
            need(
                "peer" not in row and "mate" not in row,
                "a terminal cannot be paired with another segment",
            )
    if item.name in registries[0]:
        registries[0][item.name].segment.valid = False
        raise OilError("nonunique oil feature or opening identifier", item=item.name)
    for registry in registries:
        registry[item.name] = item
    return dict(item=item.name, kind=item.kind)


def _load(t, s, end):
    shape = _load_step(t.ctx, s.row, end)
    if end:
        s.compressed = shape
    else:
        s.actual = s.declared = shape
    return dict(compressed=end, volume_mm3=volume(shape))


def _inventory(t):
    ctx = t.ctx
    # An invalid element index has its own mechanical failure. It cannot
    # occupy a pressure line or displace a verified piston from that line.
    elements = pressure_elements(ctx)
    assigned = {}
    for name in elements:
        e = ctx.elements[name]
        if e.get("circuit"):
            assigned.setdefault(e["circuit"], []).append(name)
    for name, row in ctx.fluid.items():
        try:
            c = Circuit(row)
            t.circuits[name] = c
            if c.kind == "pressure":
                owners = assigned.get(name, [])
                if len(owners) == 1:
                    c.element = owners[0]
                else:
                    c.valid = False
                    t.emit(
                        c,
                        "owner",
                        None,
                        False,
                        reason="pressure inlet not assigned to one element",
                        elements=owners,
                    )
            for i, seg in enumerate(records(row, "segments", True)):
                t.check(c, "index_segment", i, _index_segment, c, seg)
        except (KeyError, TypeError, ValueError) as exc:
            if name in t.circuits:
                t.circuits[name].valid = False
            t.emit(None, "circuit_input", name, False, reason=str(exc), circuit=name)
    for name in elements:
        e = ctx.elements[name]
        c = t.circuits.get(e.get("circuit"))
        ok = c is not None and c.kind == "pressure" and c.element == name
        t.emit(
            c,
            "pressure",
            name,
            ok,
            element=name,
            **({} if ok else {"reason": "missing or shared dedicated pressure circuit"}),
        )
    lube = [c for c in t.circuits.values() if c.kind == "lube"]
    t.emit(
        None,
        "lube_count",
        None,
        len(lube) == 1,
        value=len(lube),
        min_value=1,
        max_value=1,
        **({} if len(lube) == 1 else {"reason": "one common lubrication circuit required"}),
    )
    if len(lube) != 1:
        for c in lube:
            c.valid = False
    if not elements:
        t.emit(None, "pressure_count", None, False, reason="no indexed pressure-actuated element")
    for s in t.segments.values():
        for field, kind, mandatory in [("features", Feature, True), ("openings", Opening, False)]:
            try:
                rows = records(s.row, field, mandatory)
            except (KeyError, TypeError, ValueError) as exc:
                t.emit(s, "index_" + field, None, False, reason=str(exc))
                s.valid = False
                continue
            for i, row in enumerate(rows):
                t.check(s, "index_" + field, i, _index_item, s, row, kind)
        variable = any(f.kind == "chamber" for f in s.features.values())
        if "domain" in s.row:
            if (s.row["domain"] != "measured" or "file" in s.row
                    or "compressed_file" in s.row or ("element" in s.row) != variable):
                s.valid = s.step_ok = False
                t.emit(s, "domain", "source", False,
                       reason="domain=measured replaces both STEP fields, element only for chambers")
            continue
        if ("compressed_file" in s.row) != variable or ("element" in s.row) != variable:
            s.valid = False
            t.emit(
                s,
                "variable",
                None,
                False,
                reason="only a variable chamber has element and compressed_file",
            )
        for end in [False, True] if variable else [False]:
            s.step_ok &= t.check(
                s, "domain", "compressed" if end else "initial", _load, s, end, affect=False
            )


def _from_features(t, s):
    # The plug body only trims the candidate. Its seating, closure and
    # retention are checked against the resulting wet face in oil_seals.plug.
    plugs = {t.ctx.ref(identifier(p, "part")) for p in records(s.row, "plugs")}
    need(s.host not in plugs, "a host cannot be its own closure")
    s.actual = oil_features.reconstructed_segment(t, s, plugs=plugs)
    need(s.actual is not None, "missing measured fluid domain")
    # Mixed STEP/indexed junctions still compare both submitted boundaries.
    s.declared, s.compressed = s.actual, s.actual_end
    return dict(source="measured", volume_mm3=volume(s.actual))


def _recover_domains(t):
    # Opening measurements have now provided the journal trims and RS gaps.
    # Chamber and explicit STEP boundaries are already in their world frames.
    for s in sorted(t.segments.values(), key=lambda item: item.name):
        if s.row.get("domain") == "measured" and s.step_ok:
            s.step_ok = t.check(s, "domain", "initial", _from_features, s)
            if s.step_ok and s.actual_end is not None:
                t.emit(s, "domain", "compressed", True, source="measured",
                       volume_mm3=volume(s.actual_end))


def _verify_plugs(t):
    for s in t.segments.values():
        try:
            plugs = records(s.row, "plugs")
        except (KeyError, TypeError, ValueError) as exc:
            s.valid = False
            t.emit(s, "plug_list", None, False, reason=str(exc))
            continue
        for i, row in enumerate(plugs):
            t.check(s, "plug", i, oil_seals.plug, s, row, seal=True)


def _measure(t):
    for feature in t.features.values():
        t.check(
            feature.segment, "feature", feature.name, oil_features.measure, feature, kind=feature.kind
        )
    oil_terminals.expected_supports(t)
    oil_terminals.check_ports(t)
    for op in t.openings.values():
        s = op.segment
        if op.kind in ("cut", "fixed", "rotary") and op.mate is None:
            if t.check(s, "pair", op.name, oil_seals.match_opening, op) and op.kind == "rotary":
                if not t.check(s, "rotary", op.name, oil_seals.rotary, op, seal=True):
                    op.mate.segment.sealed = False
        elif op.kind == "outlet":
            t.check(s, "outlet", op.name, oil_terminals.outlet, op)
    _recover_domains(t)
    _verify_plugs(t)
    for f in t.features.values():
        if f.valid and f.kind == "pocket":
            t.check(f.segment, "cover", f.name, oil_seals.pocket_cover, f, seal=True)


def load_domain(ctx, seg, compressed=False):
    """View an indexed domain without changing the main inspection's evidence."""
    if "domain" not in seg:
        return _load_step(ctx, seg, compressed)
    if not hasattr(ctx, "_preview_oil"):
        preview = copy(ctx)
        preview.chambers = {key: {side: data.copy() for side, data in chambers.items()}
                            for key, chambers in ctx.chambers.items()}
        t = Inspection(preview)
        t.emit = lambda *args, **kwargs: None
        _inventory(t)
        _measure(t)
        ctx._preview_oil = {s.name: (s.actual, s.actual_end) for s in t.segments.values()
                            if s.step_ok and s.row.get("domain") == "measured"}
    shape = ctx._preview_oil.get(seg["name"], (None, None))[int(compressed)]
    need(shape is not None, "cannot reconstruct measured oil segment")
    return shape


def _connection(t, c):
    source = c.port.segment if c.port is not None and c.port.valid else None
    measured = [s.name for s in c.segments.values() if s.measured and s.valid]
    graph = c.graph.subgraph(measured)
    connected = (
        nx.node_connected_component(graph, source.name) if source and source.name in graph else set()
    )
    targets = [op for op in c.openings.values() if op.kind in ("outlet", "chamber")]
    if c.kind == "pressure":
        legitimate = bool(
            len(targets) == 1
            and c.element
            and targets[0].kind == "chamber"
            and targets[0].row.get("side") == "apply"
            and targets[0].segment.row.get("element") == c.element
        )
    else:
        legitimate = bool(
            targets and all(o.kind == "outlet" or o.row.get("side") == "return" for o in targets)
        )
    if not legitimate:
        c.valid = False
        t.emit(
            c,
            "destinations",
            None,
            False,
            reason="wrong or missing terminal on this circuit",
            targets=[o.name for o in targets],
        )
    for op in targets:
        s = op.segment
        reached = bool(op.valid and s.name in connected)
        args = dict(
            target=op.name,
            kind=op.kind,
            segment=s.name,
            part=op.row.get("part"),
            valid=op.valid,
            connected=reached,
            support=op.support,
        )
        if op.kind == "chamber":
            args.update(element=s.row.get("element"), side=op.row.get("side"))
            if s.chamber and op.valid:
                t.check(s, "radius", op.name, oil_routes.centrifugal, c, op, affect=False)
        c.targets[op.name] = args
        t.emit(
            c,
            "connection",
            op.name,
            reached,
            **args,
            **(
                {} if reached else {"reason": "target not reached in measured positive-area oil network"}
            ),
        )
    c.connected = bool(
        source
        and legitimate
        and len(connected) == len(c.segments)
        and all(d["connected"] for d in c.targets.values())
    )
    c.sealed &= bool(c.segments and all(s.sealed and s.measured for s in c.segments.values()))
    t.emit(
        c,
        "network",
        None,
        c.connected,
        connected_segments=sorted(connected),
        missing_segments=sorted(set(c.segments) - connected),
        **({} if c.connected else {"reason": "disconnected or unauthenticated branch"}),
    )


def _summary(t, c):
    ctx = t.ctx
    geometry = bool(c.segments and all(s.valid and s.measured for s in c.segments.values()))
    submitted = bool(c.segments and all(s.step_ok for s in c.segments.values()))
    required = sorted(t.expected_supports) if c.kind == "lube" else []
    absent = sorted(t.missing_support_bodies) if c.kind == "lube" else []
    supplied = {d["support"] for d in c.targets.values() if d.get("ok") and d.get("support")}
    missing = sorted(set(required) - supplied)
    port_ok = bool(c.port_data.get("ok"))
    physical = bool(c.valid and geometry and c.connected and c.sealed and c.separate)
    demand = ctx.cases["state_limits"] if c.kind == "lube" else pressure_commands(ctx)
    states = list(demand) if physical else []
    known = bool(physical and len(states) == len(ctx.cases["state_limits"]))
    ok = bool(
        physical and port_ok and submitted and c.isolated and c.flow and not missing and not absent
    )
    result = dict(
        ok=ok,
        physical=physical,
        pressure_known=known,
        pressure_states=states,
        connected=c.connected,
        sealed=c.sealed,
        isolated=c.isolated,
        separate=c.separate,
        port=c.port_data,
        geometry=geometry,
        submitted=submitted,
        flow=c.flow,
        segments=list(c.segments),
        kind=c.kind,
        element=c.element,
        targets=c.targets,
        required_supports=required,
        missing_supports=missing,
        missing_support_bodies=absent,
    )
    ctx.oil[c.name] = result
    for name, data in c.targets.items():
        s = c.openings[name].segment
        if data["kind"] == "chamber" and s.chamber is not None:
            s.chamber.update(
                physical=physical,
                pressure_known=known,
                pressure_states=states,
                connected=data["connected"],
                sealed=c.sealed and c.separate,
                flow=data["flow"],
            )
        t.emit(
            c,
            "terminal",
            name,
            data["ok"],
            **{k: v for k, v in data.items() if k != "ok"},
            **({} if data["ok"] else {"reason": "endpoint or equivalent ball failed"}),
        )
    t.emit(
        c,
        "summary",
        None,
        ok,
        **{k: v for k, v in result.items() if k not in ("ok", "targets", "element", "port")},
        port_ok=port_ok,
        terminals=len(c.targets),
        supplied=sum(1 for v in c.targets.values() if v.get("ok")),
        **({"dependency": "lubrication outlets"} if missing else {}),
        **({} if ok else {"reason": "incomplete circuit checks"}),
    )


def run(ctx):
    """Update ctx.oil, ctx.chambers, ctx.seal_pressure and per-check rows."""
    ctx.oil.clear()
    ctx.seal_pressure.clear()
    ctx.oil_work = {}
    ctx.oil_work_errors = {}
    for chamber_map in ctx.chambers.values():
        for d in chamber_map.values():
            d.update(
                connected=False,
                sealed=False,
                local_sealed=False,
                flow=False,
                physical=False,
                pressure_known=False,
                pressure_states=[],
                r0=None,
            )
    t = Inspection(ctx)
    _inventory(t)
    _measure(t)
    oil_volume.audit(t)
    oil_volume.joins(t)
    publish(t)
    # Queue complete, connected routes before the independent assembly work.
    # Evidence and all threshold decisions remain in circuit/terminal order.
    routes = {}
    for c in t.circuits.values():
        _connection(t, c)
        routes[c] = oil_routes.plan(t, c)
    work = oil_isolation.prepare(t) if getattr(ctx, "checks", None) else None
    for c, prepared in routes.items():
        oil_routes.routes(t, c, prepared)
    oil_isolation.isolation(t, work)
    for c in t.circuits.values():
        _summary(t, c)
    oil_terminals.coverage(t)
    oil_seals.seal_pressures(t)
