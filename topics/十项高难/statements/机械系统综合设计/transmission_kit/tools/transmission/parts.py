"""Transmission installation and working envelope checks. See PARTS.md."""

from __future__ import annotations

from collections import defaultdict
from itertools import combinations
import math

import networkx as nx
import numpy as np

from .joints_geometry import X, EPS, AREA, DIM, FIT, HINT, aligned
from . import parts_deviation as dev
from .parts_faces import (
    front, valve, stator_seat, stator_back, stator_gap, free_thread, land_band, boxes,
)


def _emit(ctx, key, ok, reason, **details):
    if not ok:
        details.setdefault("reason", reason)
    return ctx.emit("interface", key, ok, **details)


def _names(*names):
    return sorted({n for n in names if n is not None})


def _connected(ctx, a, b):
    g = ctx.reg.graph
    return a in g and b in g and nx.has_path(g, a, b)


def _base(ctx, n):
    return ctx.base is not None and ctx.body_of.get(n) == ctx.base


def _anchored(ctx, n):
    return _base(ctx, n) and any(_base(ctx, a) and _connected(ctx, n, a)
                                 for a in front(ctx)["parts"])


def _face(ctx, which, f, *, extra=True, **details):
    anchored = [n for n in f["parts"] if _anchored(ctx, n)]
    if f.get("checker_error"):
        details["checker_error"] = f["checker_error"]
    return _emit(ctx, which+".face", f["face_ok"] and anchored == f["parts"] and extra,
                 f.get("reason", "incomplete or unconnected finite mating surface"),
                 parts=f["parts"], anchored=anchored,
                 value=f.get("missing_mm2"), max_value=AREA, unit="mm2", flatness_mm=f.get("flatness_mm"),
                 covered_plane_offsets_mm=f["offsets_mm"], blocked_mm2=f.get("obstructed_mm2"),
                 missing_box_mm=f.get("missing_box_mm"),
                 unresolved=bool(f.get("unresolved") or details.get("checker_error")), **details)


def _check_front(ctx, space=None):
    f = front(ctx)
    _face(ctx, "front", f)
    table = ctx.interface["front_face"]["threads"]
    for i in range(table["count"]):
        key = f"front.thread.{i+1:02d}"
        if i >= len(f["threads"]):
            ctx.issue("interface", key, "missing measured entrance", missing=True)
            continue
        hole = f["threads"][i]
        try:
            occupied = free_thread(ctx, hole) if hole["ok"] else {}
            initial = bool(hole["ok"] and not occupied and _base(ctx, hole["part"]))
            moving = space.thread_motion(hole) if initial and space else {}
            missing = bool(moving) and all(b.get("missing") for b in moving.values())
            reason = ("missing motion near thread" if missing else
                      "moving material inside thread" if moving else
                      "front thread outside tolerance, occupied or not on housing")
            _emit(ctx, key, initial and not moving, hole.get("reason", reason),
                  parts=_names(hole["part"], *occupied, *moving), nominal_center_mm=table["centers_mm"][i],
                  value=hole["depth"], min_value=table["depth_mm"]-DIM, max_value=table["depth_mm"]+DIM,
                  occupied_mm3=occupied, moving=moving, initial_ok=initial,
                  missing=missing or not hole.get("part"), measured=hole,
                  **dev.if_failed(initial and not moving, dev.front_thread, ctx, f, hole, space))
        except Exception as exc:
            ctx.issue("interface", key, str(exc), parts=_names(hole["part"]),
                      unresolved=True, checker_error=type(exc).__name__)


def shaft_interface(ctx, role):
    n = ctx.inputs.get(role)
    profile = "IN-SPLINE" if role == "input" else "OUT-SPLINE"
    spec = ctx.interface["shaft_profiles"][profile]
    data = getattr(ctx, "shaft_splines", {}).get(role, {})
    body = ctx.body_of.get(n)
    ok = (n in ctx.world and n not in ctx.standard and data.get("ok", False)
          and data.get("part") == n and ctx.bodies.get(body, {}).get("motion") == "spin")
    if ok:
        lo, hi = spec["x_mm"]
        x0, x1 = data["x_mm"]
        extent = boxes(ctx)[n][:, 0]
        crosses = (extent[1] > ctx.interface["envelope"]["x_mm"][0] if role == "input"
                   else extent[0] < ctx.interface["envelope"]["x_mm"][1])
        ok = (crosses and x0 <= lo+DIM+EPS and x1 >= hi-DIM-EPS
              and data["teeth"] == spec["teeth"]
              and np.linalg.norm(data["center"][1:]) <= DIM+EPS
              and (body not in ctx.axes or np.linalg.norm(ctx.axes[body][1:]) <= HINT+EPS))
    return ok, n, profile, data, spec


def _shaft(ctx, role):
    ok, n, profile, data, spec = shaft_interface(ctx, role)
    _emit(ctx, role+".shaft", ok, "missing, misaligned or incomplete shaft-end spline",
          parts=_names(n), profile=profile, rim=data.get("rim"), x_mm=data.get("x_mm"),
          center=data.get("center"), value=data.get("profile_error_mm"), max_value=DIM,
          phase_error_deg=data.get("phase_error_deg"), teeth=data.get("teeth"),
          **dev.if_failed(ok, dev.shaft, ctx, role, data, spec))


def _pose(ctx, role):
    motor = ctx.interface["motor"]
    kind = motor[role]
    x = (ctx.interface["motor_zone"]["x_mm"][0] if role == "stator"
         else motor["rotor_bore"]["x_mm"][0])
    names = sorted(n for n, s in ctx.standard.items() if s == kind)
    n = names[0] if len(names) == 1 else None
    info = {}
    ok = False
    if n:
        m = ctx.parts[n].initial
        err = float(np.linalg.norm(m[:3, 3]-X*x))
        angles = [math.degrees(math.atan2(np.linalg.norm(np.cross(m[:3, i], np.eye(3)[i])),
                                           m[i, i])) for i in (0, 1)]
        ok = err <= DIM+EPS and max(angles) <= ctx.interface["tolerance"]["angle_deg"]+EPS
        info.update(origin=m[:3, 3], value=err, max_value=DIM, axis_angles_deg=angles)
    _emit(ctx, "motor."+role, ok, "expected one correctly located and oriented "+kind,
          parts=names, count=len(names), standard=kind, **info,
          **dev.if_failed(ok, dev.motor_pose, ctx, role, n, info.get("value"),
                          info.get("axis_angles_deg"), _anchored, _connected))
    return n, ok


def _matching_screws(ctx, st, through, thread, *, diagnostic=False):
    if not (st and (diagnostic or through.get("ok") and thread.get("ok"))):
        return []
    spec = ctx.interface["motor"]["stator_seat"]
    result = []
    for jid, j in ctx.joints.items():
        if (j["type"] != "fixed" or set(j["parts"]) != {st, through["part"]}
                or jid not in ctx.valid_joints):
            continue
        for name, h in ctx.mates.get(jid, {}).get("hardware", {}).items():
            if not ctx.standard.get(name, "").startswith(spec["screw_series"]+"-"):
                continue
            screw = ctx.parts[name]
            origin, d = screw.initial[:3, 3], screw.initial[:3, 0]
            if d[0] >= 0 or not aligned(X, d):
                continue
            engagement = float(screw.standard["length_mm"]-(np.array(thread["center"])-origin) @ d)
            depth = float((np.array(through["center"])-origin) @ d)
            error = max(float(np.linalg.norm(np.cross(np.array(b["center"])-origin, d)))
                        for b in (through, thread))
            if (error > HINT+EPS or abs(depth-through["depth"]) > FIT+EPS
                    or engagement < screw.standard["engagement_mm"]-EPS
                    or engagement > thread["depth"]+FIT+EPS):
                continue
            # Bind the verified bridge to these two measured openings. A second
            # same-diameter band farther down the axis must not earn the slot.
            if any(not set(h["ib"][j["parts"].index(b["part"])]).intersection(b["faces"])
                   for b in (through, thread)):
                continue
            result.append(dict(name=name, joint=jid, engagement_mm=engagement, offset_mm=error,
                               min_engagement_mm=screw.standard["engagement_mm"]))
    return result


def _stator(ctx, name, pose_ok, permits):
    seat, back = stator_seat(ctx), stator_back(ctx, name)
    spec = ctx.interface["motor"]["stator_seat"]
    table = spec["threads"]
    offsets = stator_gap(ctx, name) or []
    gap_ok = bool(offsets) and max(map(abs, offsets)) <= FIT+EPS
    _face(ctx, "motor", seat, extra=back["face_ok"] and gap_ok and _anchored(ctx, name),
          **({"checker_error": back["checker_error"]} if back.get("checker_error") else {}),
          stator=name, max_gap_mm=max(0., max(offsets)) if offsets else None,
          back_missing_mm2=back.get("missing_mm2"))
    seated = pose_ok and seat["face_ok"] and back["face_ok"] and gap_ok and _anchored(ctx, name)
    pilot = spec["pilot"]
    x0, x1 = pilot["x_mm"]
    od = ctx.library[ctx.interface["motor"]["stator"]]["pilot_diameter_mm"]
    try:
        # Use the actual installed pilot. The housing bore may continue beyond it.
        m = ctx.parts[name].initial if name else np.eye(4)
        p = m[:3, 3]+(x0-ctx.interface["motor_zone"]["x_mm"][0])*m[:3, 0]
        candidates = [n for n, b in boxes(ctx).items() if n not in ctx.standard
                      and b[0, 0] <= x0+DIM+EPS and b[1, 0] >= x1-DIM-EPS and _anchored(ctx, n)]
        band = land_band(ctx, candidates, 0., x1-x0, od, bore=True,
                         axis_origin=p, axis=m[:3, 0], allowed=(0., 2*DIM), end_tol=DIM,
                         counterpart=name)
        ok = (name and band["ok"] and abs(band["diameter"]-pilot["bore_diameter_mm"]) <= DIM+EPS
              and _connected(ctx, name, band["part"]))
        _emit(ctx, "motor.pilot", ok, "invalid stator pilot or continuous pilot seat",
              parts=_names(name, *band["parts"]), value=band.get("diameter"),
              min_value=pilot["bore_diameter_mm"]-DIM, max_value=pilot["bore_diameter_mm"]+DIM,
              measured=band, **dev.if_failed(ok, dev.pilot, ctx, name, seated, seat,
                                             p, m[:3, 0], x1-x0, pilot["bore_diameter_mm"], od))
    except Exception as exc:
        ctx.issue("interface", "motor.pilot", str(exc), parts=_names(name),
                  unresolved=True, checker_error=type(exc).__name__)

    for i, nom in enumerate(table["centers_mm"]):
        key = f"motor.screw.{i+1:02d}"
        try:
            through = seat["threads"][i] if i < len(seat["threads"]) else {}
            thread = back["threads"][i] if i < len(back["threads"]) else {}
            matches = _matching_screws(ctx, name, through, thread)
            ok = len(matches) == 1 and _anchored(ctx, name)
            hit = matches[0] if len(matches) == 1 else {}
            _emit(ctx, key, ok, "stator thread, through hole or verified screw bridge missing",
                  parts=_names(name, through.get("part"), *(m["name"] for m in matches)),
                  nominal_center_mm=nom, through=through, thread=thread, joint=hit.get("joint"),
                  value=hit.get("engagement_mm"), min_value=hit.get("min_engagement_mm"),
                  offset_mm=hit.get("offset_mm"),
                  **dev.if_failed(ok, dev.stator_screw, ctx, name, seated,
                                  through, thread, _matching_screws))
            if ok and pose_ok:
                permits[hit["name"]].append(("thread", thread))
        except Exception as exc:
            ctx.issue("interface", key, str(exc), parts=_names(name),
                      unresolved=True, checker_error=type(exc).__name__)


def _rotor(ctx, rotor, pose_ok, permits):
    data = getattr(ctx, "shaft_splines", {}).get("rotor", {})
    jid, hub = data.get("joint"), data.get("hub")
    inp = ctx.inputs.get("input")
    mate = ctx.mates.get(jid, {})
    spec = ctx.interface["motor"]["rotor_bore"]
    ok = (rotor and data.get("ok") and data.get("part") == rotor
          and data.get("teeth") == spec["teeth"]
          and ctx.joints.get(jid, {}).get("parts") == [hub, rotor]
          and ctx.joints[jid].get("mode") == "fixed"
          and jid in ctx.valid_joints and mate.get("ok")
          and _connected(ctx, rotor, hub) and _connected(ctx, inp, hub)
          and ctx.body_of.get(rotor) == ctx.body_of.get(hub) == ctx.body_of.get(inp)
          and ctx.bodies.get(ctx.body_of.get(inp), {}).get("motion") == "spin")
    _emit(ctx, "motor.hub", ok, "MG-HUB not located or not rigidly linked to the input",
          parts=_names(inp, rotor, hub), joint=jid, value=data.get("profile_error_mm"),
          max_value=DIM, phase_error_deg=data.get("phase_error_deg"), x_mm=data.get("x_mm"))
    if ok and pose_ok:
        permits[hub].append(("hub", ctx.interface["motor_zone"]["hub_exception"]))
    for i, label in enumerate(("front", "rear")):
        stops = []
        for stop in mate.get("stops", []):
            pair = stop["parts"]
            if rotor not in pair or stop["area"] <= AREA or stop["gap"] > .20+EPS:
                continue
            k = pair.index(rotor)
            normal = np.asarray(stop["n"]) * (-1 if k else 1)
            other = pair[1-k]
            if not aligned(normal, X) or (normal[0] < 0) != (i == 0):
                continue
            if (_connected(ctx, other, hub) and abs(stop["center"][0]-spec["x_mm"][i])
                    <= stop["gap"]+DIM+EPS):
                stops.append((other, stop))
        good = bool(ok and stops and 0 <= mate.get("axial_gap", math.inf) <= .20+EPS)
        _emit(ctx, "motor.shoulder."+label, good, "missing physical rotor end stop",
              parts=_names(rotor, *(n for n, _ in stops)), joint=jid,
              value=mate.get("axial_gap"), min_value=0, max_value=.20,
              contacts=[dict(part=n, area=s["area"], gap=s["gap"], center=s["center"])
                        for n, s in stops])
        if good and pose_ok:
            zone = ctx.interface["motor_zone"]["shoulder_exceptions"][i]
            for n, _ in stops:
                permits[n].append(("shoulder."+label, zone))


def _seal(ctx):
    spec = ctx.interface["output_seal"]
    std = ctx.library[spec["standard"]]
    candidates = []
    for n, code in ctx.standard.items():
        if code != spec["standard"]:
            continue
        m = ctx.parts[n].initial
        origin, axis = m[:3, 3], m[:3, 0]
        ends = sorted([origin, origin+axis*std["width_mm"]], key=lambda p: p[0])
        error = max(np.linalg.norm(q-x*X) for q, x in zip(ends, spec["x_mm"]))
        if aligned(axis, X) and error <= DIM+EPS:
            candidates.append((n, origin, axis, error))
    hit = candidates[0] if len(candidates) == 1 else None
    seal = hit[0] if hit else None
    _emit(ctx, "output.seal", hit is not None, "missing or ambiguous output oil seal",
          parts=[r[0] for r in candidates], standard=spec["standard"], count=len(candidates),
          value=hit[3] if hit else None, max_value=DIM, x_mm=spec["x_mm"],
          **dev.if_failed(hit, dev.seal_position, ctx,
                          [n for n, code in ctx.standard.items() if code == spec["standard"]],
                          _anchored, _connected))
    for field, kind, bore in (("journal", "contact", False), ("bore", "groove", True)):
        key = "output."+field
        try:
            hosts = [j["parts"][1] for jid, j in ctx.joints.items() if j["type"] == "seat"
                     and j["parts"][0] == seal and jid in ctx.valid_joints
                     and ctx.mates.get(jid, {}).get("kind") == kind]
            diameter = spec["bore_diameter_mm" if bore else "shaft_diameter_mm"]
            if not hit or not hosts:
                ctx.issue("interface", key, "no installed seal with verified "+kind,
                          parts=_names(seal, *hosts),
                          **dev.if_failed(False, dev.seal_land, ctx, hit, bore, _anchored, _connected))
                continue
            band = land_band(ctx, hosts, 0., std["width_mm"], diameter, bore=bore,
                             axis_origin=hit[1], axis=hit[2], counterpart=seal)
            host = band.get("part")
            installed = (_anchored(ctx, host) and _base(ctx, seal)) if bore else (
                _connected(ctx, host, ctx.inputs.get("output")))
            _emit(ctx, key, band["ok"] and installed,
                  "seal land not complete or host not mechanically connected",
                  parts=_names(seal, *hosts), value=band.get("diameter"), measured=band,
                  min_value=diameter-(0 if bore else DIM), max_value=diameter+(DIM if bore else 0),
                  **dev.if_failed(band["ok"] and installed, dev.seal_land,
                                  ctx, hit, bore, _anchored, _connected))
        except Exception as exc:
            ctx.issue("interface", key, str(exc), parts=_names(seal),
                      unresolved=True, checker_error=type(exc).__name__)


def _valve(ctx):
    f = valve(ctx)
    spec = ctx.interface["valve_face"]
    _face(ctx, "valve", f)
    pts = f["ports"]
    lo, hi = np.array(spec["box_mm"])[:, :2]
    margins = [float(min(min(np.array(b["center"][:2])-lo), min(hi-b["center"][:2]))
                     - b["diameter"]*.5) for b in pts]
    threshold = spec["min_edge_land_mm"]
    _emit(ctx, "valve.edge", margins and min(margins) >= threshold-EPS,
          "no port or insufficient edge land", parts=f["parts"], value=min(margins, default=None),
          min_value=threshold, edge_land_mm=margins)
    gaps = []
    for b, c in combinations(pts, 2):
        d = float(np.linalg.norm(np.subtract(b["center"][:2], c["center"][:2])))
        gaps.append((d, d-(b["diameter"]+c["diameter"])*.5))
    dmin = min((g[0] for g in gaps), default=None)
    gmin = min((g[1] for g in gaps), default=None)
    _emit(ctx, "valve.spacing", gaps and dmin >= spec["min_center_distance_mm"]-EPS
          and gmin >= spec["min_between_land_mm"]-EPS, "missing pair or inadequate port separation",
          parts=f["parts"], value=dmin, min_value=spec["min_center_distance_mm"],
          land_mm=gmin, min_land_mm=spec["min_between_land_mm"])

    # Match every real opening once, including unreported holes, against the
    # independently recovered circuit entrance. A port_hint alone is insufficient.
    matches = []
    for b in pts:
        matched = []
        for name, circuit in ctx.fluid.items():
            port = ctx.oil.get(name, {}).get("port") or {}
            if not port.get("ok") or port.get("host") != b["part"]:
                continue
            if (np.linalg.norm(np.subtract(port["center"], b["center"])) > DIM+EPS
                    or abs(port["diameter_mm"]-b["diameter"]) > DIM+EPS):
                continue
            kind = circuit["kind"]
            minimum = spec["min_lubrication_port_diameter_mm" if kind == "lube"
                           else "min_pressure_port_diameter_mm"]
            if kind in ("lube", "pressure") and b["diameter"] >= minimum-EPS:
                matched.append(name)
        matches.append(dict(b, circuits=sorted(matched)))
    used = [m["circuits"][0] for m in matches if len(m["circuits"]) == 1]
    lube = [k for k, c in ctx.fluid.items() if c.get("kind") == "lube"]
    pressure = [k for k, c in ctx.fluid.items() if c.get("kind") == "pressure"]
    assigned = [e.get("circuit") for e in ctx.elements.values()]
    ok = (len(lube) == 1 and len(pressure) == len(ctx.elements)
          and all(isinstance(c, str) for c in assigned) and sorted(assigned) == sorted(pressure)
          and len(pts) == len(used) and sorted(used) == sorted(ctx.fluid))
    _emit(ctx, "valve.ports", ok, "ports and verified circuits are not in one-to-one correspondence",
          parts=f["parts"], ports=matches, value=len(pts), expected=len(ctx.elements)+1,
          pressure_circuits=sorted(pressure), assigned=assigned)


def run(ctx):
    """Emit measurements independently. A failed feature never grants an exemption."""
    permits = defaultdict(list)
    stator, st_ok = _pose(ctx, "stator")
    rotor, rt_ok = _pose(ctx, "rotor")
    for key, check, args in (
        ("input.shaft", _shaft, ("input",)),
        ("output.shaft", _shaft, ("output",)),
        ("output.seal", _seal, ()),
        ("motor.seat", _stator, (stator, st_ok, permits)),
        ("motor.hub", _rotor, (rotor, rt_ok, permits)),
        ("valve", _valve, ()),
    ):
        try:
            check(ctx, *args)
        except Exception as exc:
            ctx.issue("interface", "unresolved."+key, str(exc), unresolved=True,
                      checker_error=type(exc).__name__)
    from .parts_space import check_space
    space = check_space(ctx, permits, _names(stator, rotor))
    _check_front(ctx, space)
