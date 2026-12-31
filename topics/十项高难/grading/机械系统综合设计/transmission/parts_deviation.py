"""Supplementary nominal deviations, never used to alter interface acceptance."""

from __future__ import annotations

import math

import numpy as np

from .joints_geometry import (
    DIM, EPS, FIT, HINT, X, aligned, angle_error, cylinder_contact, feature,
)
from .parts_faces import boxes, free_thread, land_band, regular_end


def if_failed(ok, measure, *args):
    """A failed diagnostic cannot promote a mate or remove existing evidence."""
    if ok:
        return {}
    try:
        return measure(*args) or {}
    except Exception:
        # Ambiguous geometry or an unreadable datum is not a measured size.
        return {}


def deviation(**checks):
    # Every check supplies the actual scalar, nominal scalar and *absolute*
    # tolerance. A measured spatial/phase residual has nominal value zero.
    values, ratios = {}, {}
    outside = False
    for key, (actual, target, tol) in checks.items():
        if not all(math.isfinite(float(x)) for x in (actual, target, tol)) or tol <= 0:
            return {}
        error = abs(float(actual)-float(target))
        values[key] = dict(actual=float(actual), nominal=float(target), tolerance=float(tol))
        ratios[key] = error/tol
        outside |= error > tol+EPS
    if not outside:
        return {}
    return dict(dimension_only=True, normalized_error=max(ratios.values()),
                error_ratios=ratios, nominal_checks=values)


def _hole_checks(ctx, row, table, prefix, through=None):
    tol = ctx.interface["tolerance"]
    fields = {
        prefix+"center_mm": (row["position_error_mm"], 0., tol["length_mm"]),
        prefix+"angle_deg": (row["angle_deg"], 0., tol["angle_deg"]),
    }
    if through is None:
        fields[prefix+"diameter_mm"] = (row["diameter"], table["diameter_mm"],
                                         tol["thread_diameter_mm"])
        fields[prefix+"depth_mm"] = (row["depth"], table["depth_mm"], tol["length_mm"])
    else:
        fields[prefix+"diameter_mm"] = (row["diameter"], through, tol["length_mm"])
    return fields


def front_thread(ctx, face, hole, space):
    if (hole.get("ok") or not hole.get("part") or not face.get("face_ok")
            or ctx.base is None or ctx.body_of.get(hole["part"]) != ctx.base
            or not regular_end(ctx, hole)):
        return
    spec = ctx.interface["front_face"]
    ri, ro = spec["radius_mm"]
    r, h = math.hypot(*hole["center"][1:]), hole["diameter"]/2
    if (r-h < ri-EPS or r+h > ro+EPS or free_thread(ctx, hole)
            or space is not None and space.thread_motion(hole)):
        return
    return deviation(**_hole_checks(ctx, hole, spec["threads"], ""))


def stator_screw(ctx, name, seated, through, thread, match):
    if (not seated or not name or not regular_end(ctx, through) or not regular_end(ctx, thread)
            or len(match(ctx, name, through, thread, diagnostic=True)) != 1):
        return
    spec = ctx.interface["motor"]["stator_seat"]
    return deviation(**_hole_checks(ctx, through, spec["threads"], "through_",
                                    spec["through_diameter_mm"]),
                     **_hole_checks(ctx, thread, spec["threads"], "thread_"))


def pilot(ctx, name, seated, seat, p, axis, width, nominal, od):
    if not name or not seated:
        return
    # Keep the same required location, entire width and material side. Only
    # relax the positive diameter gap, never admit press fits or a remote shell.
    band = land_band(ctx, seat["parts"], 0., width, od, bore=True, axis_origin=p,
                     axis=axis, allowed=(0., math.inf), counterpart=name)
    if not band["ok"] or band["offset_mm"] > .5*band["diametral_mm"]+EPS:
        return
    part = band["part"]
    land_edges = {e for f in feature(ctx, part, "plane")
                  if f.index in seat["offsets_mm"][part] for e in f.face.Edges()}
    walls = [f for f in feature(ctx, part, "cylinder") if f.index in band["faces"]]
    # A dedicated locating step has a real edge at the entrance, with its
    # other end adjacent to the verified stator back plane. A plain shell
    # that happens to surround the pilot does not supply the same evidence.
    if (not any(e in land_edges for f in walls for e in f.face.Edges())
            or abs(min(float((f.p-p)@axis)+min(f.low*(f.axis@axis), f.high*(f.axis@axis))
                       for f in walls)) > DIM+EPS):
        return
    return deviation(diameter_mm=(band["diameter"], nominal, DIM),
                     axis_offset_mm=(band["offset_mm"], 0., HINT),
                     angle_deg=(band["angle_deg"], 0., ctx.interface["tolerance"]["angle_deg"]))


def seal_land(ctx, hit, bore, anchored, connected):
    """Re-measure an indexed OS pair rejected by the generic size filter.

    The measured diameter must be the *only* failure. Verify both hints,
    material sides, axial coverage, eccentricity and the opposite installation
    independently. Do not add this pair to any joint or permission registry.
    """
    if not hit:
        return
    seal, origin, axis, _ = hit
    spec = ctx.parts[seal].standard
    kind = "groove" if bore else "contact"
    other = "contact" if bore else "groove"
    diameter = spec["bore_diameter_mm" if bore else "shaft_diameter_mm"]
    out = ctx.inputs.get("output")
    width = spec["width_mm"]
    rows = [(jid, j) for jid, j in ctx.joints.items() if j["type"] == "seat"
            and j["parts"][0] == seal]
    # Two distinct registrations are necessary. Extra claims or a missing
    # counterface leave the physical role of the candidate unresolved.
    if len(rows) != 2 or len({j["parts"][1] for _, j in rows}) != 2:
        return
    opposite = [(jid, j) for jid, j in rows if jid in ctx.valid_joints
                and ctx.mates.get(jid, {}).get("kind") == other]
    if len(opposite) != 1:
        return
    jid, row = next((ident, r) for ident, r in rows if ident != opposite[0][0])
    if jid in ctx.valid_joints and ctx.mates.get(jid, {}).get("kind") != kind:
        return
    host = row["parts"][1]
    peer = opposite[0][1]["parts"][1]
    casing, journal = (host, peer) if bore else (peer, host)
    if (not anchored(ctx, casing) or not connected(ctx, journal, out)
            or ctx.body_of.get(seal) not in (None, ctx.base)):
        return
    pair = cylinder_contact(ctx, row)
    if (pair.f.bore == bore or pair.g.bore != bore or not aligned(axis, pair.d)
            or abs(2*pair.f.radius-diameter) > FIT+EPS or pair.gap <= DIM+EPS
            or pair.off > min(HINT, pair.gap/2)+EPS or pair.high-pair.low < width-EPS):
        return
    band = land_band(ctx, [host], 0., width, diameter, bore=bore, axis_origin=origin, axis=axis,
                     allowed=(0., math.inf), counterpart=seal)
    if not band["ok"] or pair.g.index not in band["faces"]:
        return
    return deviation(diameter_mm=(band["diameter"], diameter, DIM),
                     axis_offset_mm=(band["offset_mm"], 0., HINT),
                     angle_deg=(band["angle_deg"], 0., ctx.interface["tolerance"]["angle_deg"]))


def seal_position(ctx, names, anchored, connected):
    if len(names) != 1:
        return
    seal = names[0]
    mates = [(ctx.mates[jid].get("kind"), j["parts"][1]) for jid, j in ctx.joints.items()
             if j["type"] == "seat" and j["parts"][0] == seal and jid in ctx.valid_joints]
    if (len(mates) != 2 or not anchored(ctx, dict(mates).get("groove"))
            or not connected(ctx, dict(mates).get("contact"), ctx.inputs.get("output"))):
        return
    m = ctx.parts[seal].initial
    p, d = m[:3, 3], m[:3, 0]
    ends = sorted((p, p+ctx.parts[seal].standard["width_mm"]*d), key=lambda q: q[0])
    limits = ctx.interface["output_seal"]["x_mm"]
    offset = max(np.linalg.norm(pt-x*X) for pt, x in zip(ends, limits))
    return deviation(endpoint_mm=(offset, 0., DIM),
                     angle_deg=(angle_error(d, X), 0., ctx.interface["tolerance"]["angle_deg"]))


def shaft(ctx, role, data, spec):
    part = ctx.inputs.get(role)
    b = ctx.body_of.get(part)
    rim = ctx.rim_data.get(data.get("rim"), {})
    lo, hi = spec["x_mm"]
    if (part not in ctx.world or part in ctx.standard or data.get("part") != part
            or b not in ctx.valid_bodies or ctx.bodies[b]["motion"] != "spin"
            or b not in ctx.axes or np.linalg.norm(ctx.axes[b][1:]) > HINT+EPS
            or not rim.get("ok") or rim.get("part") != part or rim.get("side") != "external"
            or data.get("teeth") != spec["teeth"] or data.get("h_mm", 0.) <= 0
            or data["x_mm"][0] > lo+DIM+EPS or data["x_mm"][1] < hi-DIM-EPS):
        return
    x0, x1 = boxes(ctx)[part][:, 0]
    if (x1 <= ctx.interface["envelope"]["x_mm"][0] if role == "input"
            else x0 >= ctx.interface["envelope"]["x_mm"][1]):
        return
    return deviation(profile_mm=(data["profile_error_mm"], 0., DIM),
                     phase_deg=(data["phase_error_deg"], 0., ctx.interface["tolerance"]["angle_deg"]),
                     center_mm=(np.linalg.norm(data["center"][1:]), 0., DIM))


def motor_pose(ctx, role, name, origin_error, angles, anchored, connected):
    if not name:
        return
    if role == "stator":
        if not anchored(ctx, name):
            return
    else:
        data = getattr(ctx, "shaft_splines", {}).get("rotor", {})
        jid = data.get("joint")
        if (not data.get("ok") or data.get("part") != name or jid not in ctx.valid_joints
                or not ctx.mates.get(jid, {}).get("stops")
                or not connected(ctx, name, ctx.inputs.get("input"))):
            return
    tol = ctx.interface["tolerance"]["angle_deg"]
    return deviation(origin_mm=(origin_error, 0., DIM), axis_x_deg=(angles[0], 0., tol),
                     axis_y_deg=(angles[1], 0., tol))
