"""Transmission joint verifier. Measurements feed kinematics, loads and sweep checks."""

from __future__ import annotations

import numpy as np

from . import joints_fixed, joints_library, joints_support
from .joints_geometry import (
    VerificationError,
    X,
    EPS,
    FIT,
    ANGLE,
    aligned,
    check,
    common_seat,
    projected_union,
    cylinder_contact,
    Plane,
    face_contact,
    interval,
    permit,
    plane_candidates,
)
from common.model import direction


class Runner:
    """A failed registration grants no new kinematic relation or contact patch."""

    def __init__(self, ctx):
        self.ctx = ctx
        self.geometry = {}
        self.hardware = {}
        self.signatures = {}
        self.mounts = {}
        self.support_rows = {}
        self.guide_patches = {}
        self.rigid = {}
        self.base = None

    def failure(self, group, key, error, **details):
        if isinstance(error, VerificationError):
            details.update(error.measurements)
            reason = str(error)
        else:
            details["unresolved"] = True
            details["checker_error"] = type(error).__name__
            reason = f"{type(error).__name__}: {error}"
        return self.ctx.issue(group, key, reason, **details)

    def reject(self, jid, error):
        ctx = self.ctx
        row = ctx.joints[jid]
        ctx.valid_joints.discard(jid)
        result = self.failure("joint", jid, error, parts=row["parts"], kind=row["type"], joint=jid)
        ctx.mates[jid] = {k: v for k, v in result.items() if k not in ("group", "id")}

    def attempt(self, jid, function):
        try:
            function()
            return jid in self.ctx.valid_joints
        except Exception as e:
            self.reject(jid, e)
            return False

    def accept(self, jid, data, regions=(), rigid=False):
        ctx = self.ctx
        row = ctx.joints[jid]
        a, b = row["parts"]
        rec = dict(parts=[a, b], kind=row["type"], rigid=rigid)
        rec.update(data)
        check(rec["parts"] == [a, b], "measured mate has incorrect order")
        if regions:
            f, ia, g, ib = regions[0].key
        elif "ia" in rec and "ib" in rec:
            f, ia, g, ib = a, tuple(rec["ia"]), b, tuple(rec["ib"])
        else:
            f = None
        if f is not None:
            signature = tuple(sorted([(f, tuple(ia)), (g, tuple(ib))]))
            if row["type"] == "weld":
                signature += (tuple(round(float(x), 7) for x in rec["center"]),)
            check(
                signature not in self.signatures,
                "duplicate physical contact",
                previous_joint=self.signatures.get(signature),
            )
            self.signatures[signature] = jid
            if regions:
                for ix, region in enumerate(regions):
                    permit(ctx, jid, region, rigid and ix == 0)
            else:
                ctx.allow(jid, f, g, ia, ib, rigid=rigid)
        self.geometry[jid] = list(regions)
        ctx.mates[jid] = dict(rec, ok=True)
        ctx.valid_joints.add(jid)
        ctx.emit("joint", jid, True, joint=jid, **rec)


def _runner(ctx):
    if not hasattr(ctx, "_joint_runner"):
        ctx._joint_runner = Runner(ctx)
    return ctx._joint_runner


def springs(ctx):
    """Preload installed springs for a viewer or a complete check. Safe to call twice."""
    joints_library.springs(_runner(ctx))


def _cylinder(runner, jid):
    ctx = runner.ctx
    row = ctx.joints[jid]
    a, b = row["parts"]
    check(
        not ctx.parts[a].standard and not ctx.parts[b].standard,
        "self-made bearing/guide cannot be replaced by unrelated standard surfaces",
    )
    pair = cylinder_contact(ctx, row)
    interval(pair.gap, 0.03, 0.15, "diametral clearance")
    check(aligned(pair.d, X), "shaft/guide axis is not parallel to X")
    check(ctx.body_of.get(a) != ctx.body_of.get(b), "motion pair cannot be in one rigid body")
    data = pair.data()
    if row["type"] == "prismatic":
        hint = direction(row["direction"])
        motion = ctx.bodies[ctx.body_of[a]]
        check(
            aligned(pair.d, hint)
            and motion["motion"] in ("slide", "spin_slide")
            and motion.get("parent") == ctx.body_of[b],
            "invalid piston slide axis or parent",
        )
        data["axis"] = (pair.d if pair.d @ hint > 0 else -pair.d).tolist()
        data["guide"] = "cylinder"
    runner.accept(jid, data, [pair])


def _stop(runner, jid):
    ctx, row = runner.ctx, runner.ctx.joints[jid]
    a, b = row["parts"]
    check(
        not ctx.parts[a].standard or ctx.parts[a].role in ("rotor", "pin"),
        "catalogue stop must use its prescribed seat or bearing relationship",
    )
    check(
        not ctx.parts[b].standard or ctx.parts[b].role in ("rotor", "stator"),
        "catalogue counterface must use its prescribed seat or bearing relationship",
    )
    axis = joints_library.local_axis(ctx, a)[1] if ctx.parts[a].role == "pin" else X
    pair = face_contact(ctx, row, limit=0.40, axis=axis)
    runner.accept(jid, pair.data(), [pair])


def _slide_stops(ctx, row):
    moving = ctx.bodies[ctx.body_of[row["parts"][0]]]["parts"]
    stops = row.get("stops")
    check(
        stops and all(ctx.body_of.get(s) == ctx.base for s in stops),
        "parking slide must name its axial stops on the base",
    )
    choices = {-1: [], 1: []}
    for name in moving:
        for host in stops:
            for _, pair in plane_candidates(ctx, name, host, 0.4, X):
                choices[1 if pair.n[0] > 0 else -1].append(pair)
    check(all(choices.values()), "missing axial guide on one side")
    chosen = []
    for sign, options in choices.items():
        gap = min(p.gap for p in options)
        nearest = sorted((p for p in options if p.gap <= gap + FIT + EPS), key=lambda p: p.gap)
        # Co-planar pads are one and only one projected bearing rectangle.
        while nearest:
            first = nearest.pop(0)
            pads, rest = [first], []
            for p in nearest:
                (pads if common_seat([*pads, p]) else rest).append(p)
            nearest = rest
            chosen.append(pads)
    total = sum(min(p.gap for p in options) for options in choices.values())
    interval(total, 0.02, 0.40, "parking slide axial play")
    return chosen, total


def _merged_rectangle(pads):
    first = pads[0]
    if len(pads) == 1:
        return first, first.data(guide=True, rectangle=True)
    # Test the common projected footprint. Keep each actual pad for contact.
    merged = Plane(first.a, first.b, first.fa, first.fb, min(p.gap for p in pads), projected_union(pads))
    result = merged.data(guide=True, rectangle=True)
    result["sources"] = [dict(a=p.a, b=p.b, ia=list(p.key[1]), ib=list(p.key[3])) for p in pads]
    return merged, result


def _planes(runner, jid):
    ctx = runner.ctx
    row = ctx.joints[jid]
    a, b = row["parts"]
    bid = ctx.body_of[a]
    motion = ctx.bodies[bid]
    park = motion["motion"] == "park_slide"
    check(
        motion["motion"] in ("slide", "spin_slide", "park_slide")
        and motion.get("parent") == ctx.body_of[b],
        "guide has no prescribed translating body and parent",
    )
    hint = direction(row["direction"])
    first = face_contact(ctx, row, limit=0.15)
    check(abs(first.n @ X) <= ANGLE + EPS, "guide plane not parallel to X")
    guide = direction(np.cross(X, first.n)) if park else X
    if guide @ hint < 0:
        guide = -guide
    check(aligned(hint, guide), "direction does not match physical guide")
    if "opposite" in row:
        other = row["opposite"]
        second = face_contact(ctx, other, limit=0.15, n=-first.n)
        check(
            all(ctx.body_of.get(u) == ctx.body_of.get(v) for u, v in zip(row["parts"], other["parts"])),
            "opposite faces belong to unrelated rigid bodies",
        )
    else:
        options = list(plane_candidates(ctx, a, b, 0.15, n=-first.n))
        check(
            len(options) == 1,
            "missing or ambiguous opposite face, use opposite for split guides",
            candidates=len(options),
        )
        second = options[0][1]
    gap = first.gap + second.gap
    interval(gap, 0.03, 0.15, "opposed guide clearance")
    regions = [first, second]
    constraints = [first, second]
    planes = [p.data(guide=True, rectangle=park) for p in regions]
    axial = None
    if park:
        stops, axial = _slide_stops(ctx, row)
        for pads in stops:
            patch, record = _merged_rectangle(pads)
            regions.extend(pads)
            constraints.append(patch)
            planes.append(record)
    origin = np.average(
        [p["center"] for p in planes[:2]], axis=0, weights=[p["area"] for p in planes[:2]]
    )
    data = dict(
        axis=guide.tolist(),
        origin=origin.tolist(),
        planes=planes,
        guide="planes",
        gap=gap,
        axial_gap=axial,
    )
    runner.accept(jid, data, regions)
    runner.guide_patches[jid] = constraints


def _prismatic(runner, jid):
    ctx = runner.ctx
    row = ctx.joints[jid]
    check(all(ctx.body_of.get(part) in ctx.bodies for part in row["parts"]),
          "a sliding guide requires two assigned bodies")
    guide = row.get("guide")
    check(guide in ("planes", "cylinder"), "unsupported prismatic guide type")
    if guide == "planes":
        _planes(runner, jid)
    else:
        _cylinder(runner, jid)


def _mounts(runner):
    ctx = runner.ctx
    for unit, item in ctx.parts.items():
        role = item.standard.get("role")
        if role in joints_library.RINGS:
            try:
                data = joints_library.ring_mount(runner, unit)
                runner.mounts[unit] = data
                ctx.emit("mount", unit, True, kind=role, **data)
            except Exception as error:
                runner.failure("mount", unit, error, parts=[unit], kind=role)
        elif role in ("screw", "pin"):
            jid = runner.hardware.get(unit)
            if jid:
                ctx.emit(
                    "mount", unit, True, kind=role, joint=jid, parts=[unit, *ctx.joints[jid]["parts"]]
                )
            else:
                ctx.issue(
                    "mount",
                    unit,
                    "no verified fixed connection uses this hardware",
                    kind=role,
                    parts=[unit],
                )


def run(ctx, *, geometry_only=False):
    """Install, verify and register all non-gear and non-parking-profile relations."""
    from .assembly import weld_schedule

    runner = _runner(ctx)
    springs(ctx)
    schedule = None if geometry_only else weld_schedule(ctx)
    if not geometry_only and isinstance(ctx.raw.get("principle"), dict) and any(
        row["type"] == "weld" and tuple(sorted(row["parts"])) not in schedule
        for row in ctx.joints.values()
    ):
        from .principle import joint_view
        ctx._principle_view = joint_view(ctx, runner)
    for kind, verify in (
        ("thread", joints_fixed.thread),
        ("weld", lambda r, j: joints_fixed.weld(r, j, schedule)),
        ("fixed", joints_fixed.fixed),
        ("seat", joints_library.seat),
        ("stop", _stop),
        ("bearing", joints_support.bearing),
        ("revolute", _cylinder),
        ("prismatic", _prismatic),
    ):
        for jid, row in ctx.joints.items():
            if row["type"] != kind or jid in ctx.mates or kind == "stop" and "profiles" in row:
                continue
            runner.attempt(jid, lambda: verify(runner, jid))
    for jid, row in ctx.joints.items():
        if row["type"] == "spring" and jid not in ctx.mates:
            runner.reject(jid, VerificationError("spring relationship missing a catalogue spring"))
    joints_fixed.splines(runner)
    _mounts(runner)
    joints_support.run(runner)
