"""Continuous motion permission at a physically verified rotary oil crossing."""

from __future__ import annotations

from collections import defaultdict
import math

import numpy as np
from common.resolution import FIT
from OCP.BRepAdaptor import BRepAdaptor_Surface

from common.geometry import bounds
from .motion_profile import GAP, TOL, _edge_r
from .motion_path import X, REST


def _verified(ctx, row):
    """Do not apply a stale or incomplete oil measurement to a pair of hosts."""
    a, b = row["hosts"]
    if a == b or not row["apertures"] or not all(v["area_mm2"] > 0 for v in row["apertures"]):
        return False
    seals = row["seals"]
    if len(seals) != 2 or len(set(seals)) != 2:
        return False
    low, high = row["x_mm"]
    before, after = row["guide_x_mm"]
    if not before-TOL <= low < high <= after+TOL:
        return False
    spans = []
    for seal in seals:
        part = ctx.parts[seal]
        if part.role != "rotary_seal":
            return False
        pairs = [(j["parts"][1], ctx.mates[jid].get("kind"))
                 for jid, j in ctx.joints.items()
                 if j["type"] == "seat" and j["parts"][0] == seal
                 and jid in ctx.valid_joints and ctx.mates.get(jid, {}).get("ok")]
        if len(pairs) != 2 or {x for x, _ in pairs} != {a, b} or {
                k for _, k in pairs} != {"groove", "contact"}:
            return False
        start = float(part.initial[0, 3])
        end = start + part.initial[0, 0]*part.standard["groove_width_mm"]
        spans.append(sorted((start, end)))
    left, right = sorted(spans)
    return (abs(left[1]-before) <= TOL and abs(right[0]-after) <= TOL
            and .015-TOL <= abs(row["land"]-row["opposite_r"]) <= .075+TOL)


def oil_contacts(ctx):
    records = defaultdict(list)
    for _, row in sorted(getattr(ctx, "oil_work", {}).items()):
        try:
            if _verified(ctx, row):
                records[tuple(sorted(row["hosts"]))].append(row)
        except (KeyError, TypeError, ValueError, IndexError):
            continue
    return records


def _hole_transition(profile, hole_id, row, bore, land):
    """Prove that the relevant hole wall lies within g along its generator.

    The aperture must meet the very cylinder measured on the opposite side
    of the slot. Any other exit from this finite drill face must be too far
    from the land. This prevents a second, unrelated opening from borrowing
    a permission merely because it belongs to the same machining operation.
    """
    q = profile.brep[hole_id]
    if q.geomType() != "CYLINDER":
        return False
    drill = BRepAdaptor_Surface(q.wrapped).Cylinder()
    axis = np.array(drill.Axis().Direction().Coord())
    lateral = math.hypot(*axis[1:])
    if lateral < 1e-10:
        return False
    n = axis[1:]/lateral
    center = np.array(drill.Location().Coord())[1:]
    off = abs(center[0]*n[1]-center[1]*n[0])+drill.Radius()
    inner = bore < land  # a drill in the inner shaft exits outwards
    target = land-GAP if inner else land+GAP
    if min(bore, target) <= off:
        return False
    max_path = abs(math.sqrt(target**2-off**2)-math.sqrt(bore**2-off**2))/lateral
    low, high = row["x_mm"]
    mouth = False
    remote = True
    for k, edge in profile.adjacent(hole_id):
        f = profile.faces[k]
        if k in row["opposite_faces"] and f.kind == "wall":
            if max(abs(f.ri-bore), abs(f.ro-bore)) > TOL:
                return False
            a, b = bounds(edge)[:, 0]
            # The mouth is on a verified drill. Bound its actual X support
            # by the drill as well as the (possibly padded) trim box.
            if abs(axis[0]) <= 1e-13:
                x = drill.Location().X()
                a, b = max(a, x-drill.Radius()), min(b, x+drill.Radius())
            if a < low-TOL or b > high+TOL:
                return False
            mouth = True
            continue
        a, b = _edge_r(edge)
        if ((inner and min(b, f.ro) > land-2*GAP)
                or (not inner and max(a, f.ri) < land+2*GAP)):
            remote = False
        if inner and min(b, f.ro) > target+TOL:
            return False
        if not inner and max(a, f.ri) < target-TOL:
            return False
    if not mouth:
        return False
    if max_path <= GAP+TOL:
        return True
    if not remote or abs(axis[0]) > 1e-13:
        return False
    return _developed_bore(bore, land, low, high, drill.Location().X(),
                           off-drill.Radius(), drill.Radius())


def _developed_bore(R, L, low, high, x, offset, radius):
    """Develop a transverse drilled cylinder into (r*phi, depth).

    Affine support and a Lipschitz enclosure for both trigonometric
    components cover a whole angular cell. A single exit parameter is a
    witness for *every* close point in the cell extending farther than
    g along a generator. Shorter walks use the generator itself. Other
    exits are at least g beyond this region, checked by the caller.
    """
    inner = R < L
    if min(R, L-GAP) <= offset+radius:
        return False
    stack = [(0., math.tau, 0)]
    while stack:
        left, right, depth = stack.pop()
        t = (left+right)*.5
        uncertainty = radius*(right-left)*.5
        y = abs(offset + radius*math.sin(t))
        xmin = x+radius*math.cos(t)-uncertainty
        xmax = xmin + 2*uncertainty
        delta = max(0., min(xmin-low, high-xmax))
        if delta >= GAP:
            continue
        along = math.sqrt(GAP**2-delta**2)
        target = L-along if inner else L+along
        if (inner and target >= R) or (not inner and target <= R):
            continue
        ymax = min(offset+radius, y+uncertainty)
        if abs(math.sqrt(R**2-ymax**2)-math.sqrt(target**2-ymax**2)) <= GAP+TOL:
            continue
        ymin = max(0., y-uncertainty)
        if inner:
            p0, p1 = math.sqrt(target**2-ymax**2), math.sqrt(R**2-ymin**2)-GAP
        else:
            p0, p1 = math.sqrt(R**2-ymax**2)+GAP, math.sqrt(target**2-ymin**2)
        proven = False
        for k in range(-20, 21):
            move = k*GAP/20.
            h = offset+radius*math.sin(t+move/radius)
            exit_y = math.sqrt(R**2-h**2)
            if math.hypot(abs(move)+uncertainty,
                          max(abs(p0-exit_y), abs(p1-exit_y))) <= GAP+TOL:
                proven = True
                break
        if not proven:
            if depth >= 12 or uncertainty <= FIT:
                return False
            stack.extend(((left, t, depth+1), (t, right, depth+1)))
    return True


def _aperture_faces(profile, claimed, opposite):
    """A transverse passage can be split by another physical drill.

    Recover the actual cylinder portion incident to the verified mouth
    using the same measured support and a continuous aperture edge.
    """
    candidates = {k for i in opposite for k, _ in profile.adjacent(i)}
    for idx in claimed:
        f = profile.brep[idx]
        if f.geomType() != "CYLINDER":
            continue
        c = BRepAdaptor_Surface(f.wrapped).Cylinder()
        for j in sorted(candidates):
            g = profile.brep[j]
            if g.geomType() != "CYLINDER":
                continue
            d = BRepAdaptor_Surface(g.wrapped).Cylinder()
            if abs(c.Radius()-d.Radius()) > TOL:
                continue
            v = np.asarray(c.Axis().Direction().Coord())
            if (np.linalg.norm(np.cross(v, d.Axis().Direction().Coord())) < 1e-11
                and np.linalg.norm(np.cross(v, np.subtract(
                    c.Location().Coord(), d.Location().Coord()))) <= TOL):
                yield j


def filter_rotary(projected, names, records, near):
    if (not near.any() or projected.d[1] > TOL
            or any(t.move != REST or t.end is not None for t in projected.tracks)):
        return
    for row in records:
        groove, counter = row["hosts"]
        i = names.index(groove)
        a, b = projected.profiles[i], projected.profiles[1-i]
        if a.axis != X or b.axis != X:
            continue
        if max(math.dist(p.origin[1:], row["origin"][1:]) for p in (a, b)) > TOL:
            continue
        bore, land = row["opposite_r"], row["land"]
        low, high = row["x_mm"]
        accepted = set()
        for idx in row["land_faces"]:
            f = a.faces[idx]
            if f.kind == "wall" and max(abs(f.ro-land), abs(f.ri-land)) <= TOL:
                accepted.add(idx)
        # A flank is not a blanket exemption: only its connected portion
        # within g of the actual mouth is near enough to affect this proof.
        for idx in row["ring_faces"]:
            f = a.faces[idx]
            if f.kind != "end" or min(abs(f.lo-low), abs(f.lo-high)) > TOL:
                continue
            if any(k in accepted and projected._access(i, f, a.faces[k]) >= GAP-TOL
                   for k, _ in a.adjacent(idx)):
                accepted.add(idx)
        local = near.T if i else near
        for hole in _aperture_faces(b, row.get("holes", {}).get(counter, ()), row["opposite_faces"]):
            if _hole_transition(b, hole, row, bore, land):
                local[sorted(accepted), hole] = False

