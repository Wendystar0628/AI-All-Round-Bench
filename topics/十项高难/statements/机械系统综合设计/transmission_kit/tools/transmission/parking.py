"""Public entry point for geometry-derived parking-lock checks (checks §6)."""

from __future__ import annotations

from collections import Counter
import math
import numpy as np
import cadquery as cq
from common.geometry import nearest

from .body_frames import body_frame
from .parking_profiles import Axis, Curve, EPS, ANGLE, Pair, Walls, point, sorted_unique, unit, xyz, yz
from .parking_events import _intersections, blocked, patches, signed_area
from .parking_path import ScopeViolation, Unresolved
from .parking_parallel import construct
from .parking_guides import spring_travel, support


def _check(ok, message):
    if not ok:
        raise ValueError(message)


def _problem(ctx, key, exc, **details):
    if isinstance(exc, ScopeViolation):
        details["scope_violation"] = True
    elif isinstance(exc, KeyError) and key not in ("entry", "backlash", "solver"):
        details.update(missing=True, missing_field=str(exc))
    elif isinstance(exc, Unresolved) or not isinstance(exc, ValueError):
        details.update(unresolved=True, checker_error=type(exc).__name__)
    ctx.issue("parking", key, str(exc), state="P", **details)


def _emit(ctx, key, passed, reason, **details):
    if not passed:
        details["reason"] = reason
    return ctx.emit("parking", key, passed, state="P", **details)


def _hole(ctx):
    rod = ctx.inputs["rod"]
    body = ctx.body_of[rod]
    direction = point(body_frame(ctx, body).guide)
    hint = point(ctx.parking["hole_hint"])
    data = ctx.interface["parking_link"]
    nominal = ctx.interface["tolerance"]["length_mm"]
    target = np.asarray(data["hole_axis"], float)
    groups = []
    for f in ctx.reg.features(rod):
        if (
            f.kind != "cylinder"
            or not f.bore
            or np.linalg.norm(np.cross(f.axis, target)) > math.sin(ANGLE)
        ):
            continue
        if np.linalg.norm(np.cross(hint - f.p, f.axis)) > nominal + 1e-9:
            continue
        for g in groups:
            a = g[0]
            if (
                abs(f.radius - a.radius) < EPS
                and np.linalg.norm(np.cross(f.axis, a.axis)) < 1e-9
                and np.linalg.norm(np.cross(f.p - a.p, a.axis)) < EPS
            ):
                g.append(f)
                break
        else:
            groups.append([f])
    candidates = []
    for group in groups:
        orig, axis = group[0].p, group[0].axis
        r = group[0].radius
        intervals = []
        for f in group:
            ends = sorted(float((f.p + z * f.axis - orig) @ axis) for z in (f.low, f.high))
            intervals.append((*ends, f))
        pieces = []
        for lo, hi, f in sorted(intervals, key=lambda item: item[:2]):
            if not pieces or lo > pieces[-1][1] + EPS:
                pieces.append([lo, hi, [f]])
            else:
                pieces[-1][1] = max(pieces[-1][1], hi)
                pieces[-1][2].append(f)
        for lo, hi, fs in pieces:
            length = hi - lo
            center = orig + axis * ((lo + hi) / 2)
            if np.linalg.norm(center - hint) > nominal + 1e-9:
                continue
            area = sum(f.face.Area() for f in fs)
            if abs(area - math.tau * r * length) > max(1e-6, area * 1e-9):
                continue
            candidates.append((center, axis, r, length, fs))
    _check(len(candidates) == 1, f"{rod}: expected one complete cylindrical actuator hole at hint")
    center, axis, r, length, fs = candidates[0]
    # The rod itself must not cap the bore. Test both mouths; the full
    # external +Y access cylinder is checked against the machine by parts.
    hole = cq.Solid.makeCylinder(
        r, length + 0.02, tuple(center - axis * (length / 2 + 0.01)), tuple(axis)
    )
    _check(ctx.world[rod].intersect(hole).Volume() < 1e-9, "actuator hole has a blind end")
    a, b = np.asarray(data["center_box_mm"])
    q = ctx.park["rod_mm"]
    ends = np.array([center, center + q * direction])
    ok = (
        data["working_length_mm"][0] - 1e-9 <= length <= data["working_length_mm"][1] + 1e-9
        and abs(2 * r - data["hole_diameter_mm"]) <= nominal + 1e-9
        and bool(np.all(ends >= a - 1e-9) and np.all(ends <= b + 1e-9))
    )
    rec = dict(
        center=center.tolist(),
        diameter=float(2 * r),
        length=float(length),
        end=ends[1].tolist(),
        faces=[f.index for f in fs],
    )
    ctx.park["hole"] = dict(rec, ok=ok)
    _emit(
        ctx, "hole", ok, "hole dimensions or swept midpoint outside interface", parts=[rod], **rec
    )


def _teeth(profile, center, low, high):
    """Count true mid-radius crossings, excluding exact tangencies."""
    if high - low < 0.002 or len(profile.segments) < 2:
        return 0
    radius = (low + high) / 2
    circle = Curve(center + radius, center + radius, center, math.tau)
    hits = []
    for s in profile.segments:
        for p in _intersections(s, circle):
            if abs((s.normal(p).conjugate() * (p - center)).imag) < 1e-9:
                continue
            if not any(abs(p - q) < EPS for q in hits):
                hits.append(p)
    return len(hits) // 2 if len(hits) >= 4 and len(hits) % 2 == 0 else 0


def _index(ctx, output):
    p = ctx.parking
    rows = p["profiles"]
    _check(isinstance(rows, list) and rows, "missing parking work profiles")
    counts = Counter(
        row.get("id") for row in rows if isinstance(row, dict) and isinstance(row.get("id"), str)
    )
    profiles, parts, seen = {}, {}, {}
    errors = []
    for k, row in enumerate(rows):
        key = f"item-{k + 1}"
        try:
            pid = row["id"]
            _check(
                isinstance(pid, str) and pid.strip() and counts[pid] == 1,
                "duplicate or empty profile id",
            )
            key = pid
            name = row["part"]
            is_output = ctx.body_of[name] == output
            if is_output:
                _check(name == p["output_lock"], "profile on an unindexed output-lock part")
            if name not in parts:
                parts[name] = Walls(ctx, name)
            prof = parts[name].profile(row, require_closed=is_output)
            indices = prof.faces
            if any((name, i) in seen for i in indices):
                raise ValueError("same working surface repeated under another profile id")
            for i in indices:
                seen[name, i] = pid
            details = dict(
                part=name,
                body=prof.body,
                faces=indices,
                x0=prof.lo,
                x1=prof.hi,
                output=is_output,
                closed=prof.closed,
                segments=len(prof.segments),
            )
            if is_output:
                center = yz(point(ctx.axes[output]))
                low, high = prof.radial(center)
                internal = signed_area(prof.segments) < 0
                details.update(
                    center=xyz((prof.lo + prof.hi) / 2, center),
                    internal=internal,
                    teeth=_teeth(prof, center, low, high),
                    r_root=high if internal else low,
                    r_tip=low if internal else high,
                )
            profiles[pid] = prof
            ctx.park["profiles"][pid] = details
            _emit(ctx, "profiles/" + key, True, "", parts=[name], **details)
        except Exception as exc:
            _problem(ctx, "profiles/" + key, exc)
            errors.append(str(exc))
    pairs, used, registered = [], set(), set()
    for jid, row in ctx.joints.items():
        if row["type"] != "park_contact" and not (row["type"] == "stop" and "profiles" in row):
            continue
        try:
            ids = row["profiles"]
            _check(
                isinstance(ids, list) and len(ids) == 2 and ids[0] != ids[1], "invalid profile pair"
            )
            pair = Pair(jid, *(profiles[i] for i in ids), row["type"] == "stop")
            _check(pair.a.body != pair.b.body, "working profiles belong to one rigid body")
            _check([pair.a.part, pair.b.part] == row["parts"], "profile order differs from parts")
            sides = frozenset(ids)
            _check(sides not in registered, "working profile pair repeated")
            _check(pair.width > 1.0e-10, "no positive common axial working interval")
            parts[pair.a.part].select(row["hint"], interior=False, allowed=pair.a.faces)
            registered.add(sides)
            lock = output in (pair.a.body, pair.b.body)
            _check(not lock or not pair.stop, "output lock must be a park_contact")
            pairs.append(pair)
            used.update(ids)
            desc = dict(
                profiles=ids,
                parts=row["parts"],
                x0=pair.lo,
                x1=pair.hi,
                lock=lock,
                width_mm=pair.width,
            )
            ctx.park["contacts"][jid] = desc
            _emit(ctx, "contacts/" + jid, True, "", joint=jid, **desc)
        except Exception as exc:
            _problem(ctx, "contacts/" + jid, exc, parts=row.get("parts", []), joint=jid)
            errors.append(str(exc))
    if set(profiles) - used:
        errors.append("unused working profiles: " + ", ".join(sorted(set(profiles) - used)))
    return pairs, errors


def _axes(ctx, out, pairs):
    p = ctx.parking
    rod = ctx.body_of[ctx.inputs["rod"]]
    axis = ctx.axes[out]
    axes = {ctx.base: Axis(), out: Axis(center=yz(point(axis)))}
    raw = p["members"]
    _check(isinstance(raw, list) and len(raw) == len(set(raw)), "invalid parking member list")
    members = set(raw)
    _check(ctx.inputs["rod"] in members, "actuator rod is missing from members")
    _check(
        all(
            n in ctx.body_of and not ctx.parts[n].standard and ctx.body_of[n] != out
            for n in members
        ),
        "unknown or ineligible parking member",
    )
    bodies = {ctx.body_of[n] for n in members}
    bodies.update(p.body for pair in pairs for p in (pair.a, pair.b))
    bodies.update(k for k, row in ctx.bodies.items() if row["motion"] == "park_slide")
    bodies -= {ctx.base, out}
    _check(
        rod in bodies and ctx.bodies[rod]["motion"] == "park_slide",
        "rod must be an independent slide",
    )
    _check(1 <= len(bodies) <= 6, f"independent moving body count {len(bodies)} outside 1..6")
    dedicated = []
    forbidden = {ctx.body_of[k] for k in ctx.inputs.values() if k != ctx.inputs["rod"]}
    forbidden.update(
        ctx.body_of[i]
        for r in ctx.joints.values()
        if r["type"] == "mesh"
        for i in r["parts"]
        if i in ctx.body_of
    )
    _check(not (bodies & forbidden), "a transmission axis is also declared as a parking follower")
    for n in sorted(bodies):
        row = ctx.bodies[n]
        _check(n in ctx.valid_bodies, f"{n}: unverified physical support or rigid grouping")
        _check(all(k in members for k in row["parts"]), f"{n}: unindexed moving part")
        dedicated.extend(row["parts"])
        frame = body_frame(ctx, n)
        if frame.motion == "park_slide":
            _check(row.get("parent") == ctx.base, f"{n}: slide is not frame-supported")
            d = point(frame.guide)
            _check(abs(d[0]) <= math.sin(ANGLE) + 1e-9, f"{n}: slide out of YZ plane")
            axes[n] = Axis(direction=unit(yz(d)))
            guide_rows = [
                j
                for j, r in ctx.joints.items()
                if r["type"] == "prismatic" and ctx.body_of.get(r["parts"][0]) == n
            ]
            _check(
                guide_rows
                and all(
                    j in ctx.valid_joints
                    and ctx.mates[j].get("ok")
                    and ctx.mates[j].get("guide") == "planes"
                    and ctx.body_of[ctx.joints[j]["parts"][1]] == ctx.base
                    for j in guide_rows
                ),
                f"{n}: no valid opposed planar guide",
            )
        elif frame.motion == "spin":
            supports = [s for s, r in ctx.supports.items() if r["body"] == n]
            _check(
                supports
                and all(
                    ctx.supports[s]["other"] == ctx.base and ctx.support_data.get(s, {}).get("ok")
                    for s in supports
                ),
                f"{n}: pivot not directly supported by frame",
            )
            axes[n] = Axis(center=yz(point(frame.shaft_origin)))
        else:
            raise ValueError(f"{n}: unsupported parking motion")
    ctx.park.update(members=sorted(dedicated), bodies=sorted(bodies))
    locks = {
        side.body
        for pair in pairs
        if out in (pair.a.body, pair.b.body)
        for side in (pair.a, pair.b)
        if side.body != out
    }
    _check(locks and locks <= bodies, "no independently supported locking member")
    return axes, rod, locks


def _springs(ctx, axes, rod, locks, pairs):
    ids = ctx.parking["springs"]
    _check(isinstance(ids, list) and len(set(ids)) == len(ids), "duplicate parking spring")
    pk = {k for k, v in ctx.standard.items() if ctx.library[v]["role"] == "parking_spring"}
    _check(set(ids) == pk, "unindexed PK spring or non-PK parking spring")
    springs = {}
    # Treat the base and output as boundaries, not as possible bridges
    # between unrelated movable parts.
    connected = {rod}
    links = [{p.a.body, p.b.body} for p in pairs]
    for k in sorted(pk):
        s = ctx.spring_data[k]
        _check(s["ok"], f"{k}: unverified PK mount")
        specs = ctx.library[ctx.standard[k]]
        _check(
            specs["role"] == "parking_spring" and ctx.standard[k].startswith("PK-"),
            f"{k}: spring not in the PK series",
        )
        a, b = [ctx.body_of[name] for name in s["parts"]]
        d = point(s["axis"])
        _check(abs(d[0]) <= math.sin(ANGLE) + 1e-9 and a != b, f"{k}: invalid spring ends or axis")
        for n in (a, b):
            if n == ctx.base:
                continue
            _check(
                n in axes
                and axes[n].center is None
                and abs(abs(axes[n].direction.real * d[1] + axes[n].direction.imag * d[2]) - 1)
                < 2e-8,
                f"{k}: moving seat is not an axial slide",
            )
        links.append({a, b})
        springs[k] = dict(
            s, k=specs["k_N_mm"], free=specs["free_length_mm"], solid=specs["solid_length_mm"]
        )
    for _ in axes:
        for link in links:
            if connected & link:
                connected.update(link & set(ctx.park["bodies"]))
    _check(
        connected == set(ctx.park["bodies"]) and locks <= connected,
        "disconnected or unactuated parking follower",
    )
    return springs


def _clearance(ctx, pairs, out, cycle=None):
    """Only the published non-P phases may disprove the released clearance.

    Disjoint radial bands suffice for a pass even before a command exists.
    Otherwise measure each indexed finite pair with OCCT at the actual entry
    phases. Rotating the smaller follower back leaves the wheel stationary.
    """
    center = yz(point(ctx.axes[out]))
    tests = []
    for p in pairs:
        if out not in (p.a.body, p.b.body):
            continue
        a, b = (p.a, p.b) if p.b.body == out else (p.b, p.a)
        u, v = a.radial(center)
        low, high = b.radial(center)
        lower = max(u - high, low - v, 0.)
        tests.append((lower, p.key, a, b, u, v, low, high))
    if not tests:
        raise ValueError("no released locking contact to measure")
    bound, j, _, _, u, v, low, high = min(tests)
    details = dict(method="radial_lower_bound", output_radii_mm=[low, high],
                   member_radii_mm=[u, v], phase_deg=[0., 360.])
    value = bound
    if bound < 1.5 - 1.e-9:
        if cycle is None:
            return False
        # The symmetry of the actual wheel contour was verified in Cycle.
        phases = sorted_unique(
            [math.remainder(row["a"][out], cycle.period)
             for row in cycle.paths if row["stage"] == "enter"], 2.e-11)
        if not phases:
            raise Unresolved("missing released parking stations")
        axis = Axis(center=center)
        origin = xyz(0., center)
        direction = xyz(1., center)
        def region(profile):
            faces = ctx.world[profile.part].Faces()
            return cq.Compound.makeCompound([faces[i] for i in profile.faces])
        value = math.inf
        for lower, key, a, b, *_ in sorted(tests):
            if lower >= value:
                continue
            follower, wheel = region(a), region(b)
            external = signed_area(b.segments) > 0.
            for theta in phases:
                if lower <= EPS and blocked(a.at(axis, -theta), b.segments, external):
                    gap = 0.
                else:
                    try:
                        gap = nearest(follower.rotate(origin, direction, -math.degrees(theta)), wheel)[0]
                    except ValueError as exc:
                        raise Unresolved("released profile distance unavailable") from exc
                if not math.isfinite(gap):
                    raise Unresolved("nonfinite released profile distance")
                if gap < value:
                    value, j = gap, key
                    details = dict(method="entry_stations", phase_deg=math.degrees(theta),
                                   stations=len(phases), period_deg=math.degrees(cycle.period))
                if value == 0.:
                    break
    ctx.park["clearance_mm"] = value
    _emit(ctx, "clearance", value >= 1.5 - 1.e-9, "released clearance below 1.5 mm",
          joint=j, value=value, min_value=1.5, parts=ctx.joints[j]["parts"], **details)
    return True


def _register(ctx, m, cycle):
    measured = set()
    paths = [*m.free, *cycle.top, *cycle.drop, *cycle.extra_paths]
    for c in m.constraints:
        if any(abs(c.at(x)) <= EPS for piece in paths for x in piece.ends):
            measured.add(c.source)
    full = m.free[-1].at(m.Q)
    for pair in m.locks:
        f = pair.a.at(m.axes[pair.a.body], m.positions(full)[pair.a.body])
        for win in cycle.windows:
            if any(patches(f, pair.b.at(m.axes[m.output], angle)) for angle in win):
                measured.add(pair.key)
    selected = {cam.key: cam for cam in m.cams}
    for pair in m.all_pairs:
        valid = pair.key in measured
        if valid:
            actual = selected.get(pair.key, pair)
            if actual.a.part != pair.a.part:
                actual = actual.swapped()
            ctx.allow(pair.key, pair.a.part, pair.b.part, actual.a.faces, actual.b.faces)
            ctx.valid_joints.add(pair.key)
            ctx.park["swept_joints"].append(pair.key)
        ctx.park["contact_certified"][pair.key] = valid
        _emit(
            ctx,
            "contact_path/" + pair.key,
            valid,
            "indexed contact never limits physical motion",
            parts=[pair.a.part, pair.b.part],
            joint=pair.key,
        )
    return all(ctx.park["contact_certified"].values())


def _external(ctx, spec):
    """Two separate test collars on the same measured shaft-end spline."""
    from .kinematics_model import AXIS_TOL
    from .parts import shaft_interface
    from .stress_connections import spline_region, spline_result

    ctx.park["external"] = True
    ok, part, _, measured, _ = shaft_interface(ctx, "output")
    ip, op = (ctx.body_of.get(ctx.inputs.get(k)) for k in ("input", "output"))
    valid = bool(ok and ip != op and all(
        b in ctx.valid_bodies and ctx.bodies[b]["motion"] == "spin"
        and b in ctx.axes and np.linalg.norm(ctx.axes[b][1:]) <= AXIS_TOL
        for b in (ip, op)))
    _emit(ctx, "structure", valid, "missing separate coaxial shafts or measured output spline",
          parts=[part] if part else [], external=True, missing=not valid)
    if not valid:
        return

    def collar(field):
        # Clip the nominal fixture to the actual ends, including the
        # permissible small setback of an otherwise valid external spline.
        x0, x1 = spec[field]
        lo, hi = max(x0, measured["x_mm"][0]), min(x1, measured["x_mm"][1])
        _check(hi > lo, "no contact between fixture and output spline")
        return dict(measured, x_mm=[lo, hi], width_mm=hi-lo)

    lock, load = collar("lock_x_mm"), collar("load_x_mm")
    _check(lock["x_mm"][1] < load["x_mm"][0], "overlapping test collars")
    center, region = spline_region(lock)
    ctx.park.update(locked=True, load_band=load)
    for torque in spec["output_torques_Nm"]:
        side = "+" if torque > 0 else "-"
        effort = spline_result(ctx, load, [part], torque)
        reaction = spline_result(ctx, lock, [part], -torque)
        _emit(ctx, "external/" + side, effort["ok"] and reaction["ok"],
              "output spline bearing pressure exceeds limit", parts=[part],
              torque_Nm=torque, reaction_Nm=-torque,
              load_x_mm=load["x_mm"], lock_x_mm=lock["x_mm"],
              load_MPa=effort["value"], lock_MPa=reaction["value"],
              max_value=effort["max_value"], value=max(effort["value"], reaction["value"]))
        # parking_case closes the moment balance against the applied output
        # torque. The same two load bands then enter the ordinary shaft cuts.
        row = dict(source="bench_lock", ref="external/" + side, part=part,
                   point_mm=center.tolist(), force_N=[0., 0., 0.], moment_Nm=[-torque, 0., 0.],
                   x0=region["x"][0], x1=region["x"][1], r_mm=region["r"])
        ctx.park["loaded"][side] = dict(torque_Nm=torque, positions={}, loads=[row])


def run(ctx):
    """Populate independently measurable rows even on an incomplete submission."""
    ctx.park.clear()
    ctx.park.update(
        locked=False,
        profiles={},
        contacts={},
        members=[],
        bodies=[],
        body_ranges={},
        contact_certified={},
        swept_joints=[],
        pose={},
        P={},
        _paths=[],
        paths_complete=False,
        loaded={},
        rod_mm=0.0,
        hole={},
    )
    spec = ctx.cases.get("parking", {})
    if spec.get("external"):
        _external(ctx, spec)
        return
    pending = {
        "structure",
        "hole",
        "clearance",
        "entry",
        "backlash",
        "zero_friction/+",
        "zero_friction/-",
        "hold/+",
        "hold/-",
        "pressure/+",
        "pressure/-",
        "release/+",
        "release/-",
    }
    reason = "dependent parking evidence unavailable"
    dependency = "parking.structure"
    try:
        command = ctx.shift.get("P", {})
        q = command.get("rod_mm") if isinstance(command, dict) else None
        has_position = type(q) in (int, float) and math.isfinite(q) and q > 0.0
        if has_position:
            ctx.park["rod_mm"] = float(q)
        lo, hi = ctx.interface["parking_link"]["stroke_mm"]
        stroke_ok = has_position and lo - 1e-9 <= q <= hi + 1e-9
        _emit(
            ctx,
            "command",
            stroke_ok,
            "actuator travel outside the interface range",
            value=q if has_position else None,
            missing=not has_position,
            min_value=lo,
            max_value=hi,
        )
        try:
            _hole(ctx)
        except Exception as exc:
            _problem(ctx, "hole", exc)
        pending.discard("hole")
        out = ctx.body_of[ctx.parking["output_lock"]]
        pairs, errors = _index(ctx, out)
        try:
            if _clearance(ctx, pairs, out):
                pending.discard("clearance")
        except Exception as exc:
            _problem(ctx, "clearance", exc)
            pending.discard("clearance")
        axes, rod, locks = _axes(ctx, out, pairs)
        springs = _springs(ctx, axes, rod, locks, pairs)
        _check(
            ctx.body_of.get(ctx.inputs.get("output")) == out
            and ctx.bodies[out]["motion"] == "spin"
            and out in ctx.valid_bodies,
            "output-lock contour has no verified output-shaft connection",
        )
        _check(ctx.base in ctx.valid_bodies, "no verified parking frame")
        for p in pairs:
            for item in (p.a, p.b):
                if item.body == ctx.base:
                    continue
                role = "rod" if item.part == ctx.inputs["rod"] else "lock"
                material = ctx.parts[item.part].material
                _check(
                    role in ctx.materials[material]["roles"],
                    f"{item.part}: material {material} cannot be used for {role}",
                )
        if errors:
            raise ValueError("invalid parking index: " + errors[0])
        _emit(
            ctx,
            "structure",
            True,
            "",
            value=len(ctx.park["bodies"]),
            max_value=6,
            bodies=ctx.park["bodies"],
            parts=ctx.park["members"],
            springs=sorted(springs),
        )
        pending.discard("structure")
        if not has_position:
            dependency = "parking.command"
            reason = "the P command does not specify a positive finite actuator stroke"
            return
        m, cycle = construct(ctx, axes, rod, locks, out, pairs, springs)
        play, delay = map(math.degrees, (cycle.play, cycle.delay))
        ctx.park.update(
            period_rad=cycle.period,
            repeats=cycle.repeats,
            windows_rad=cycle.windows,
            backlash_deg=play,
            entry_deg=delay,
        )
        _emit(
            ctx,
            "backlash",
            play <= 3.0 + 1e-9,
            "locked angular play exceeds 3 degrees",
            value=play,
            max_value=3.0,
            period_deg=math.degrees(cycle.period),
            windows_deg=np.degrees(cycle.windows),
            repeats=cycle.repeats,
        )
        pending.discard("backlash")
        cycle.enter()
        paths = cycle.emit_paths()
        if "clearance" in pending:
            try:
                _clearance(ctx, pairs, out, cycle)
            except Exception as exc:
                _problem(ctx, "clearance", exc)
            pending.discard("clearance")
        ranges = cycle.ranges()
        ctx.park["body_ranges"] = ranges
        guides = support(ctx, m, ranges)
        ctx.park["spring_travel"] = spring_travel(
            ctx, m, [*m.free, *cycle.top, *cycle.drop, *cycle.extra_paths]
        )
        touched = _register(ctx, m, cycle)
        pose = cycle.selected()
        ctx.park.update(pose=pose, P=pose, _paths=paths)
        full, top = m.free[-1].at(m.Q), cycle.top[-1].at(m.Q)
        delta = {k: m.lengths[k].at(full) - m.lengths[k].at(top) for k in springs}
        _emit(
            ctx,
            "entry",
            stroke_ok and ctx.park["hole"].get("ok") and delay <= 12.0 + 1e-9 and touched,
            "invalid actuator interface, unreachable contact or entry delay over 12 degrees",
            value=delay,
            max_value=12.0,
            rod_mm=q,
            crest=m.positions(top),
            positions={k: pose[k] for k in m.names},
            angular_modes=len(cycle.arrange.states) if hasattr(cycle, "arrange") else 2,
            elastic_overtravel_mm=delta,
            phase_deg=[0.0, 360.0],
            events_deg=np.degrees(cycle.events),
            compression_cells=len(cycle.top),
            release_cells=len(cycle.drop),
            repeats=cycle.repeats,
            variable_crest_cells=len(cycle.cells),
            boundary_samples=cycle.boundary_values,
        )
        pending.discard("entry")
        if not ctx.park["hole"].get("ok"):
            dependency = "parking.hole"
            reason = "actuator load point not verified"
            return
        from .parking_forces import evaluate

        evaluate(ctx, m, cycle, guides)
    except Exception as exc:
        reason = str(exc)
        what = next((k for k in ("structure", "backlash", "entry") if k in pending), "solver")
        if isinstance(exc, ScopeViolation):
            what = "scope"
        _problem(ctx, what, exc)
        dependency = "parking." + what
        pending.discard(what)
    finally:
        existing = {r["id"] for r in ctx.rows if r["group"] == "parking"}
        for key in sorted(pending - existing):
            ctx.issue("parking", key, reason, unresolved=True, dependency=dependency, state="P")
