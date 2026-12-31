"""Measured rotary-oil working patches for the motion checker.

Local verification is possible before any pressure route is complete. It
uses the same measured rotary apertures, cylinder lands, annuli and RS seats
as the full oil inspection. No whole-part exemptions are granted.
"""

from __future__ import annotations

import numpy as np
from common.geometry import nearest
from common.joints import axial_range

from . import oil_features, oil_seals
from .oil_geometry import (
    AXIS,
    EPS,
    KERNEL,
    LAND,
    OilError,
    Unresolved,
    X,
    area,
    boundary,
    common,
    cut,
    intrusion,
    need,
    parallel,
    radius,
)
from .oil_model import Inspection


def _face_set(ctx, name, seed):
    """All adjacent STEP fragments of this measured cylindrical surface."""
    from .joints_geometry import continuous_group

    return {f.index for f in continuous_group(ctx, name, seed)}


def _mouth_faces(ctx, drill, opening):
    """Find the real mouth, even if a transverse bore split the hinted wall.

    Topological adjacency to the selector is insufficient when a larger
    cross-hole completely interrupts one constant-diameter operation.
    """
    g = drill.data
    axis = g["axis"]
    start = g["start"]
    span = float((g["stop"] - start) @ axis)
    hits = set()
    for face in ctx.reg.features(drill.segment.host):
        if (
            face.kind != "cylinder"
            or not face.bore
            or not parallel(face.axis, axis)
            or abs(g["radius"] - face.radius) > LAND + EPS
            or radius(start, face.p, face.axis) > AXIS + EPS
        ):
            continue
        lo, hi = axial_range(face, start, axis)
        if hi < -LAND or lo > span + LAND:
            continue
        if nearest(face.face, opening)[0] <= KERNEL + EPS:
            hits.add(face.index)
    need(hits, "indexed drilling has no finite wall at the rotary aperture")
    return hits


def _codes(t, feature, diagnostic):
    g = feature.data
    s = feature.segment
    ctx = t.ctx
    other = g["opposite"]
    pins = g["ports"]
    expected = {
        o.name for o in s.openings.values() if o.kind == "rotary" and o.row.get("ring") == feature.name
    }
    need(expected and expected == set(pins), "incomplete set of rotary apertures")
    area_rows = []
    holes = {s.host: set(), other: set()}
    for name, (op, drill, cap) in pins.items():
        q = op.mate.segment
        if diagnostic:
            # The local pass does not run the global connectivity check, so
            # prove the complete facing patch and unobstructed transfer here.
            need(s.actual is not None and q.actual is not None, "missing rotary oil segment")
            need(not intrusion(common(s.actual, q.actual)), "overlapping rotary segments")
            both = common(boundary(s.actual), boundary(q.actual))
            need(
                not cut(cap, both).Faces() and area(cap) > 0,
                "rotary aperture not open through both fluid boundaries",
            )
        else:
            need(
                op.valid and op.mate.valid and s.measured and q.measured,
                "unverified rotary aperture or wet domain",
            )
        area_rows.append(dict(opening=name, mate=op.mate.name, area_mm2=area(cap)))
        holes[other].update(_mouth_faces(ctx, drill, cap))
    lo, hi = g["seal_edges"]
    left, right = sorted([float(g["a"][0]), float(g["b"][0])])

    def in_span(f):
        a, b = axial_range(f, np.zeros(3), X)
        return b > lo + EPS and a < hi - EPS

    lands = [f.index for f in g["lands"] if in_span(f)]
    opposite = [
        f.index
        for f in ctx.reg.features(other)
        if f.kind == "cylinder"
        and f.bore != g["bore"]
        and parallel(f.axis, g["axis"])
        and radius(g["a"], f.p, f.axis) <= AXIS + EPS
        and abs(f.radius - g["opposite_r"]) <= LAND + EPS
        and in_span(f)
    ]
    need(lands and opposite, "no finite guide patches at measured slot")
    local_drills = []
    for f in s.features.values():
        if f.kind != "drill" or not f.valid:
            continue
        if feature.shape.distance(f.shape) > KERNEL:
            continue
        mouth = common(boundary(feature.shape), f.shape)
        if mouth.Faces():
            holes[s.host].update(_mouth_faces(ctx, f, mouth))
            local_drills.append(f.shape)
    if diagnostic:
        need(not cut(g["full"], s.actual).Solids(), "incomplete annulus or guide gap")
        for host in [s.host, other, *g["seals"]]:
            need(not intrusion(common(g["full"], ctx.world[host])), "obstructed rotary transfer")
        # Every possible communication with the counterpart must have been
        # identified. A hidden counter-drill cannot create a working patch.
        from .oil_geometry import cylinder_lateral

        wall = cylinder_lateral(
            np.array([lo, *g["a"][1:]]), np.array([hi, *g["a"][1:]]), g["opposite_r"]
        )
        exposed = cut(wall, ctx.world[other], *[cap for _, _, cap in pins.values()])
        need(not exposed.Faces(), "unlisted hole on opposite guide")
        # The groove itself must not be broken by an unindexed drilled
        # branch, even in the independent motion-only diagnostic.
        backed = [ctx.world[n] for n in (s.host, other, *g["seals"])]
        rest = cut(boundary(g["full"]), *backed, *local_drills)
        if rest.Faces():
            rest = cut(rest, *[cap for _, _, cap in pins.values()])
        need(not rest.Faces(), "unregistered opening in rotary slot")
    bottom = sorted(_face_set(ctx, s.host, g["wall"]))
    return dict(
        hosts=[s.host, other],
        origin=g["a"].tolist(),
        axis=g["axis"].tolist(),
        x_mm=[left, right],
        guide_x_mm=[float(lo), float(hi)],
        ri=float(g["ri"]),
        ro=float(g["ro"]),
        land=float(g["land"]),
        opposite_r=float(g["opposite_r"]),
        seals=list(g["seals"]),
        ring_faces=sorted(set(bottom + [f.index for f in g["flanks"]])),
        land_faces=sorted(set(lands)),
        opposite_faces=sorted(set(opposite)),
        holes={h: sorted(faces) for h, faces in holes.items()},
        apertures=area_rows,
        circuit=s.circuit.name,
    )


def publish(t, diagnostic=False):
    ctx = t.ctx
    out = {}
    failures = {}
    for f in t.features.values():
        if f.kind != "annulus" or "ports" not in f.data:
            continue
        try:
            out[f.name] = _codes(t, f, diagnostic)
        except Exception as exc:
            failures[f.name] = str(exc)
            if not diagnostic and (isinstance(exc, Unresolved) or not isinstance(exc, OilError)):
                t.emit(f.segment, "contact", f.name, False, reason=str(exc),
                       checker_error=type(exc).__name__, unresolved=True)
    ctx.oil_work = out
    ctx.oil_work_errors = failures
    return out


def rotary_contacts(ctx):
    """Run just the annulus/RS and opening tests needed for local motion.

    Requires measured joints, axes and seal mates. No new rows are appended
    to the main report, and this helper never modifies ctx.oil or chambers.
    """
    from .oil import _inventory, _recover_domains

    t = Inspection(ctx)
    bad = {}

    def local(owner, category, name, ok, **values):
        if not ok and category in ("pair", "rotary", "feature"):
            bad[name] = values.get("reason", "unverified local oil feature")

    t.emit = local
    _inventory(t)
    ports = [op for op in t.openings.values() if op.kind == "rotary"]
    involved = {op.segment for op in ports}
    ids = {o.row["ring"] for o in ports if isinstance(o.row.get("ring"), str)}
    for s in t.segments.values():
        if s not in involved:
            continue
        for f in s.features.values():
            if f.name in ids or f.kind == "drill" or (
                s.row.get("domain") == "measured" and f.kind in ("annulus", "pocket")
            ):
                t.check(s, "feature", f.name, oil_features.measure, f)
    for op in ports:
        if op.mate is None and t.check(op.segment, "pair", op.name, oil_seals.match_opening, op):
            t.check(op.segment, "rotary", op.name, oil_seals.rotary, op, seal=True)
    _recover_domains(t)
    result = publish(t, diagnostic=True)
    ctx.oil_work_errors.update(bad)
    return result
