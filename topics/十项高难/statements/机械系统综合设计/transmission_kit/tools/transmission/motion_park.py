"""Finite X-prism clearance outside the measured parking contact profiles.

At a fixed world X the YZ material sections move continuously. A first new
overlap of the interiors needs a crossing/tangency of two lateral boundaries.
The parking solver checks this for the working profiles over the whole contact
mode. We independently separate every other possible pair of finite faces.
"""

from __future__ import annotations

import math
import numpy as np
from common.resolution import FIT
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepClass import BRepClass_FaceClassifier
from OCP.TopAbs import TopAbs_OUT
from OCP.gp import gp_Pnt

from common.collision import placed_box, aabb_gap
from common.geometry import bounds
from .motion_profile import MIN_GAP, TOL, radial_box, radial_gap
from .motion_path import X, ZERO, REST
from .motion_sweep import rates
from .parking_profiles import Curve, turn, unit, yz
from .parking_events import _intersections


def _curve(profile, i):
    """Finite support of a lateral face, in the profile's local coordinates."""
    curves = profile.__dict__.setdefault("_parking_curves", {})
    if i not in curves:
        curves[i] = _read_curve(profile, i)
    return curves[i]


def _read_curve(profile, i):
    f, face = profile.faces[i], profile.brep[i]
    if f.kind not in ("side", "wall"):
        return None
    if face.geomType() == "CYLINDER":
        c = BRepAdaptor_Surface(face.wrapped).Cylinder()
        u, v = face.uvBounds()[:2]
        a, b = yz(c.XAxis().Direction().Coord()), yz(c.YAxis().Direction().Coord())
        center = yz(c.Location().Coord())
        def at(t):
            return center + c.Radius()*(a*math.cos(t)+b*math.sin(t))
        sweep = math.copysign(v-u, (a.conjugate()*b).imag)
        return Curve(at(u), at(v), center, sweep)
    if face.geomType() == "PLANE" and all(e.geomType() == "LINE" for e in face.Edges()):
        pts = [yz(v.Center().toTuple()) for v in face.Vertices()]
        a, b = max(((p, q) for p in pts for q in pts), key=lambda ab: abs(ab[1]-ab[0]))
        if abs(a-b) > TOL:
            return Curve(a, b)
    return None


def _range(s, arc):
    """Exact extrema between a trimmed curve and a circular arc.

    In addition to endpoint extrema the only interior events are
    intersections and common normals of the two support curves.
    """
    if isinstance(arc, complex):
        return s.radial(arc)
    values = [*arc.radial(s.a), *arc.radial(s.b), *s.radial(arc.a), *s.radial(arc.b)]
    if next(_intersections(s, arc), None) is not None:
        values.append(0.)
    if s.c is None:
        n = s.normal(s.a)
        for q in (arc.c + abs(arc.r)*n, arc.c - abs(arc.r)*n):
            if arc.contains(q):
                values.extend(s.radial(q))
    elif abs(s.c-arc.c) > 1e-11:
        n = unit(s.c-arc.c)
        for q in (arc.c + abs(arc.r)*n, arc.c - abs(arc.r)*n):
            if arc.contains(q):
                values.extend(s.radial(q))
    else:
        # Concentric arcs attain the extreme angular difference at an
        # endpoint of at least one of the two finite angular intervals.
        # Including a full circle would introduce unrelated material.
        err = 2*abs(s.c-arc.c)
        values.extend((max(0., min(values)-err), max(values)+err))
    return min(values), max(values)


def sweep_radii(profile, track, center, angular_range=None):
    """Per-face radial intervals about the *other* body's axis."""
    if (profile.axis != X or not profile.prismatic or track.orbit != ZERO or track.err_orbit
            or track.transverse or track.move != REST or track.end is not None):
        return None
    pivot = complex(*track.center) - yz(profile.origin)
    target = complex(*center) - yz(profile.origin)
    low, high = min(track.angle)-track.err_angle, max(track.angle)+track.err_angle
    if angular_range is not None:
        low, high = min(low, angular_range[0]), max(high, angular_range[1])
    locus = target
    if abs(target-pivot) > 1e-12:
        if high-low >= math.tau:
            # A full orbit is independent of start angle and turn count.
            locus = Curve(target, target, pivot, -math.tau)
        elif high-low > 1e-14:
            x = pivot+turn(-low)*(target-pivot)
            y = pivot+turn(-high)*(target-pivot)
            locus = Curve(x, y, pivot, low-high)
        else:
            locus = pivot+turn(-low)*(target-pivot)
    memo = profile.__dict__.setdefault("_polar", {})
    key = pivot, locus
    if key in memo:
        return memo[key]
    out = np.zeros((len(profile.faces), 2))
    for f in profile.faces:
        if f.kind == "end":
            continue
        curve = _curve(profile, f.i)
        if not curve:
            memo[key] = None
            return None
        if isinstance(locus, Curve) and abs(locus.sweep) == math.tau:
            # Every radial direction occurs. Distances to a circle of
            # radius R from a connected curve with radii [r0,r1] have
            # extrema max(0,r0-R,R-r1) and r1+R.
            r0, r1 = curve.radial(pivot)
            radius = abs(locus.r)
            out[f.i] = max(0., r0-radius, radius-r1), r1+radius
        else:
            out[f.i] = _range(curve, locus)
    for f in profile.faces:
        if f.kind != "end":
            continue
        sides = [j for j, _ in profile.adjacent(f.i) if profile.faces[j].kind != "end"]
        if not sides:
            return None
        lo, hi = min(out[sides, 0]), max(out[sides, 1])
        # An interior stationary point in a filled cap is the axis itself.
        # It cannot enter a finite cap during the arc without meeting an edge.
        if lo > 0:
            z = locus if isinstance(locus, complex) else locus.a
            s = BRepClass_FaceClassifier(profile.brep[f.i].wrapped,
                                        gp_Pnt(f.lo, z.real, z.imag), 1e-8)
            if s.State() != TopAbs_OUT:
                lo = 0.
        out[f.i] = lo, hi
    memo[key] = out
    return out


def _linear_apart(pair, i, j):
    """Independent interval check for two finite swept face boxes."""
    boxes, tr = [], pair.tracks
    for p, idx in zip(pair.profiles, (i, j)):
        cache = p.__dict__.setdefault("_raw_face_boxes", {})
        if idx not in cache:
            cache[idx] = bounds(p.brep[idx]) + np.asarray(p.origin)
        boxes.append(cache[idx])
    k = [rates(t, bb) for t, bb in zip(tr, boxes)]
    if any(r[1] or r[2] for r in k):
        return False
    rate, error = k[0][0]+k[1][0], k[0][3]+k[1][3]
    stack = [(0., 1., 0)]
    while stack:
        lo, hi, depth = stack.pop()
        m = (lo+hi)/2
        a, b = [placed_box(bb, t.matrix(m, 0.)) for bb, t in zip(boxes, tr)]
        if aabb_gap(a, b) >= MIN_GAP + rate*(hi-lo)/2 + error:
            continue
        if depth >= 12 or rate*(hi-lo) <= 2*FIT:
            return False
        stack.extend(((lo, m, depth+1), (m, hi, depth+1)))
    return True


def _cap_edges(p, cap, ids, other, mate_ids):
    """Return an X-cap's incident eligible edges at the actual overlap."""
    f = p.faces[cap]
    if f.kind != "end":
        return None
    adjacent = {k for k, _ in p.adjacent(cap)}
    if not (adjacent & ids):
        return None
    # The opposite contour is confirmed to extend all the way to this
    # station. No automatic extension past a shorter mating band.
    if any(other.faces[k].lo > f.lo+TOL or other.faces[k].hi < f.lo-TOL for k in mate_ids):
        return None
    return adjacent


def _edges_allowed(p, i, ii, q, j, jj, possible):
    if i in ii:
        return True
    edges = _cap_edges(p, i, ii, q, jj)
    if not edges:
        return False
    # For a point p on the end plane, the segment to the projection of
    # its mate must first leave the material through a boundary edge.
    # If only work edges are reachable, that is a certified <=g path
    # along the actual cap. Disconnected cap holes remain independent.
    return not any(possible[e, j] for e in edges-ii)


def filter_parking(pair, near, anchors, ranges):
    """Strengthen clearance at a continuous working contour, never mask volume."""
    contacts = [m for m in pair.patches if m.kind == "park_contact"]
    if not contacts or not any(t.has_rotation for t in pair.tracks):
        return
    a, b = pair.profiles
    if any(p.axis != X for p in (a, b)):
        return
    if any(t.orbit != ZERO or t.err_orbit or t.end is not None or t.move != REST
           and not t.transverse for t in pair.tracks):
        return
    na, nb = len(a.faces), len(b.faces)
    if na*nb > 1_000_000:
        return
    x, y = [np.asarray([(f.lo, f.hi) for f in p.faces]) for p in (a, b)]
    dx = np.maximum(x[:, 0, None]-y[None, :, 1], y[None, :, 0]-x[:, 1, None])
    possible = dx < MIN_GAP
    if not any(t.transverse for t in pair.tracks):
        for k in (0, 1):
            center = pair.tracks[k].center
            r, s = [sweep_radii(p, tr, center, span)
                    for p, tr, span in zip((a, b), pair.tracks, ranges)]
            if r is None or s is None:
                continue
            gap = np.maximum(r[:, 0, None]-s[None, :, 1], s[None, :, 0]-r[:, 1, None])
            possible &= np.hypot(np.maximum(0., dx), np.maximum(0., gap)) < MIN_GAP
    else:
        possible &= near
        for contact in contacts:
            possible[np.ix_(sorted(contact.left), sorted(contact.right))] = True
        for i, j in zip(*np.nonzero(possible & near)):
            if _linear_apart(pair, int(i), int(j)):
                possible[i, j] = False
    near &= possible
    side_pairs = ((x[:, 1, None] > x[:, 0, None]) & (y[None, :, 1] > y[None, :, 0]))
    if (near & side_pairs).any():
        return
    for patch in contacts:
        ii, jj = patch.left, patch.right
        for i, j in zip(*np.nonzero(near)):
            if (_edges_allowed(a, i, ii, b, j, jj, possible)
                    and _edges_allowed(b, j, jj, a, i, ii, possible.T)):
                near[i, j] = False
    # A new intersection would have to start on a pair of lateral walls.
    # Each remaining close lateral product was proven noncrossing by the
    # solver, and a disjoint starting section is independently required.
    if anchors and not (near & side_pairs).any():
        pair.no_overlap = True


def _rotor_cells(profile, track, center, limits):
    """A whole arc of a parking lever, split at every actual shoulder."""
    radii = sweep_radii(profile, track, center, limits)
    if radii is None:
        return ()
    away = float(radii[:, 0].min()) > 0.
    levels = sorted({f.lo for f in profile.faces if f.kind == "end"})
    out = []
    for x, y in zip(levels, levels[1:]):
        active = [f.i for f in profile.faces if f.lo <= (x+y)*.5 <= f.hi]
        if not active:
            continue
        # A continuous axial line free of boundary for all X is exterior.
        # Thus the first material on every radial ray is a lateral wall.
        lo = float(radii[active, 0].min()) if away else 0.
        hi = float(radii[active, 1].max())
        out.append((x, y, lo, hi))
    return out


def extra_bound(scene, names, tracks):
    """Enclose all phases of any rotating shaft against a parking-only part.

    Work in the shaft frame, not the remote lever frame. A small plug fixed
    deep in a rotating shaft remains at its *actual* radius for every turn.
    No face product is granted contact by this broad phase.
    """
    ia, ib = [n in scene.parked for n in names]
    if ia == ib:
        return None
    i = 0 if ia else 1
    lever, shaft = tracks[i], tracks[1-i]
    name, other = names[i], names[1-i]
    if (shaft.transverse or shaft.move != REST or shaft.end is not None
            or shaft.err_move or lever.orbit != ZERO or lever.err_orbit):
        return None
    # For a stationary shell, the measured output line is a useful
    # projection axis as well. The inequality holds for any chosen line.
    if shaft.orbit != ZERO or shaft.err_orbit:
        center, pivot = shaft.parent, shaft.center
    elif shaft.has_rotation:
        center = pivot = shaft.center
    else:
        bid = scene.ctx.body_of.get(scene.ctx.inputs.get("output"))
        center = pivot = tuple(scene.ctx.axes.get(bid, (0., 0., 0.))[1:])
    block = scene.profile(other, X, (0., *pivot))
    arm = math.dist(center, pivot)
    if lever.transverse:
        bb = scene.boxes[name].copy()
        vals = (*lever.move, *(lever.end or ()))
        delta = np.outer((min(vals)-lever.err_move, max(vals)+lever.err_move), lever.axis)
        bb[0] += delta.min(0)
        bb[1] += delta.max(0)
        bb[:, 1:] -= center
        coverage = [(bb[0, 0], bb[1, 0], *radial_box(bb))]
    else:
        if lever.move != REST or lever.end is not None:
            return None
        member = scene.ctx.body_of.get(name)
        span = scene.ctx.park.get("body_ranges", {}).get(member, lever.angle)
        limits = min(min(span), min(lever.angle)-lever.err_angle), max(
            max(span), max(lever.angle)+lever.err_angle)
        shape = scene.profile(name, X, (0., *lever.center))
        cache = shape.__dict__.setdefault("_park_cells", {})
        key = (limits, center)
        if key not in cache:
            cache[key] = _rotor_cells(shape, lever, center, limits)
        coverage = cache[key]
    if not coverage:
        return None
    return min(math.hypot(max(0., a[0]-b[1], b[0]-a[1]),
                          max(0., radial_gap(a, b, arm, arm)))
               for a in coverage for b in block.cells)

