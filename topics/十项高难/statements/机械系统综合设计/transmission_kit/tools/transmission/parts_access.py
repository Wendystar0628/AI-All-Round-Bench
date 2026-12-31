"""The positive-Y pin approach is a solid sweep, not an axis or ray test."""

from __future__ import annotations

import math

import cadquery as cq
import numpy as np

from common.geometry import bounds
from common.model import direction, located
from common.resolution import FIT, VOLUME
from .joints_geometry import EPS, VerificationError
from . import motion_path as path
from .motion_path import SPRINGS
from .oil_geometry import annulus, cylinder, common
from .parts_faces import bore_core, touches
from .parts_space import (
    _displacement, _material, _max_radius_bound, _radius,
    _swept_spring, _tube, STATIONS, stations, seat_positions,
)


Y = np.array([0., 1., 0.])


def approach(a, b, r, reach):
    """Exact union of vertical cylinders from every point on segment a--b.

    The two endpoint cylinders and the rectangle swept by their common
    tangent generators cover the vertical and horizontal cases. With an
    oblique stroke the moving circular *lower cap* also sweeps a prism.
    Keeping these solids separate avoids constructing a tangent Boolean
    union. The resulting set has no gap or extra chord in its lower edge.
    """
    a, b = np.asarray(a, float), np.asarray(b, float)
    v = b-a
    lateral = np.cross(v, Y)
    if np.linalg.norm(lateral) <= 1.e-12:
        o = a if a[1] <= b[1] else b
        return [cylinder(o, o+reach*Y, r)]
    out = [cylinder(c, c+reach*Y, r) for c in (a, b)]
    w = r*direction(lateral)
    rectangle = cq.Wire.makePolygon(
        [tuple(p) for p in (a-w, a+w, a+w+reach*Y, a-w+reach*Y)], close=True)
    out.append(cq.Solid.extrudeLinear(rectangle, [], tuple(v)))
    if abs(v[1]) > 1.e-12:
        cap = cq.Wire.makeCircle(r, tuple(a), tuple(Y))
        out.append(cq.Solid.extrudeLinear(cap, [], tuple(v)))
    return out


def _tools(a, b, radius, reach, margin=0.):
    start, depth, r = bore_core(a, Y, reach, radius)
    start -= margin*Y
    return [(bounds(o), o) for o in approach(start, start+(b-a), r+margin, depth+2*margin)]


def _test(shape, box, tools):
    for tb, probe in tools:
        if touches(box, tb):
            v, region = _material(common(shape, probe))
            if v >= VOLUME:
                return dict(ok=False, value=v, box_mm=region)
    return dict(ok=True)


class Access:
    def __init__(self, ctx, space, spec, hole):
        self.ctx, self.space = ctx, space
        self.rod = ctx.inputs["rod"]
        self.body = ctx.body_of[self.rod]
        self.axis = direction(ctx.guides[self.body])
        if abs(self.axis[0]) > 1.e-10 or ctx.bodies[self.body]["motion"] != "park_slide":
            raise VerificationError("rod not on a verified YZ slide")
        self.r = spec["access_diameter_mm"]/2
        self.q = float(ctx.park["rod_mm"])
        self.a = np.array(hole["center"], float)
        self.b = self.a + self.q*self.axis
        box = np.array(spec["center_box_mm"])
        if (not spec["stroke_mm"][0]-EPS <= self.q <= spec["stroke_mm"][1]+EPS
                or not all(np.all(p >= box[0]-EPS) and np.all(p <= box[1]+EPS)
                           for p in (self.a, self.b))):
            raise VerificationError("actuation centre or stroke outside specified range")
        self.reach = float(space.env["radius_mm"]+self.r)
        self.rest = _tools(self.a, self.a, self.r, self.reach)
        self.full = _tools(self.a, self.b, self.r, self.reach)
        self.box = np.stack([np.min([x[0][0] for x in self.full], axis=0),
                             np.max([x[0][1] for x in self.full], axis=0)])
        self.members = {ctx.body_of.get(n) for n in ctx.parking.get("members", ())}
        self.members.discard(ctx.base)

    def _rotating(self, n, shape, bb, tr):
        # Measure the tunnel about the actual shaft. For a planet, the
        # pivot stays on a circle about the carrier, so the reverse triangle
        # inequality bounds the distance to it at every orbital phase.
        center = tr.center
        base = tr.parent if tr.orbit != path.ZERO else center
        orbit = math.dist(center, base)
        lo, hi = _radius(self.box, base)
        lower, high = max(0., lo-orbit, orbit-hi), hi+orbit
        if _max_radius_bound(shape, bb, center, lower):
            return dict(ok=True)
        dx0, dx1 = _displacement(tr)
        a, b = self.box[0, 0]-dx1, self.box[1, 0]-dx0
        mask = _tube(a, b, lower, high, *center)
        if _material(common(shape, mask))[0] < VOLUME:
            return dict(ok=True)
        # Independently swept volumes only exclude candidates. Resolve
        # possible obstructions with the rod and part at the same station.
        if self.ctx.body_of.get(n) not in self.members:
            def rest(name, moved, box, track, margin):
                delta = max(map(abs, _displacement(track)))
                probes = self.rest if not delta else _tools(self.a, self.a, self.r, self.reach, delta)
                hit = _test(moved, box, probes)
                return hit.get("value", 0.), hit.get("box_mm")
            measured = self.space.stations(n, self.space.tracks[n], rest, self.box[:, 0], FIT)
            if not measured["ok"] and not measured.get("missing"):
                return measured
        return self._parking_segments(n, shape, bb, tr)

    def _parking_segments(self, n, shape, bb, tr):
        """Measured slide and hinge poses relative to the rod."""
        body = self.ctx.body_of.get(n)
        rows = self.ctx.park.get("_paths", ())
        missing = not rows or not self.ctx.park.get("paths_complete", True)
        for index, row in enumerate(rows):
            a, b = row["a"], row["b"]
            if self.body not in a or self.body not in b:
                missing = True
                continue
            c0, c1 = (self.a+float(p[self.body])*self.axis for p in (a, b))
            if body in self.members:
                if body not in a or body not in b:
                    missing = True
                    continue
                lo, hi = float(a[body]), float(b[body])
                if tr.transverse:
                    ax = np.asarray(tr.axis)
                    c0, c1 = c0-ax*lo, c1-ax*hi
                    if row.get("linear"):
                        hit = _test(shape, bb, _tools(c0, c1, self.r, self.reach))
                        if not hit["ok"]:
                            return dict(hit, segment=index)
                        continue
                    segment = path.Track()
                else:
                    segment = path.Track(angle=(lo, hi), center=tr.center)
            else:
                # Non-parking trains move with the output via the N solution.
                try:
                    stage = path.parking_path(self.ctx, index, row)
                except (KeyError, ValueError):
                    missing = True
                    continue
                tracks, failures, _ = path.tracks_for(self.ctx, stage)
                if n in failures or n not in tracks:
                    missing = True
                    continue
                segment = tracks[n]
            for t in stations(segment.angle[1]-segment.angle[0], segment.orbit[1]-segment.orbit[0]):
                c = c0+t*(c1-c0)
                tools = _tools(c, c, self.r, self.reach)
                for shift in dict.fromkeys(segment.move if segment.floating else (segment.move[0],)):
                    m = segment.matrix(t, 0.)
                    if segment.floating:
                        m[0, 3] += shift-segment.move[0]
                    current = located(shape, m)
                    hit = _test(current, bounds(current), tools)
                    if not hit["ok"]:
                        return dict(hit, segment=index, fraction=t)
        return dict(ok=False, missing=True, reason="missing correlated parking path") if missing else dict(ok=True)

    def _spring_segments(self, n):
        """Check both measured seats and the rod at the same path fraction."""
        data = self.ctx.spring_data[n]
        std = self.ctx.parts[n].standard
        rows = self.ctx.park.get("_paths", ())
        if not rows or std["role"] != "parking_spring":
            return dict(ok=False, missing=True, reason="missing spring and rod path")
        origin, axis = np.array(data["origin"]), direction(data["axis"])
        radii = (std["inner_diameter_mm"]*.5, std["outer_diameter_mm"]*.5)
        for i, row in enumerate(rows):
            a, b = seat_positions(self.ctx, n, row)
            q0, q1 = row["a"][self.body], row["b"][self.body]
            # A common seat and rod displacement cancels exactly.
            if np.all((b-a)[:, None]*axis == (q1-q0)*self.axis):
                points = (0.,)
            else:
                points = STATIONS
            for t in points:
                start, end = a+t*(b-a)
                q = q0+t*(q1-q0)
                c = self.a+q*self.axis
                spring = annulus(origin+axis*start, origin+axis*end, *radii)
                hit = _test(spring, bounds(spring), _tools(c, c, self.r, self.reach))
                if not hit["ok"]:
                    return dict(hit, segment=i, rod_mm=q, spring_length_mm=end-start)
        if not self.ctx.park.get("paths_complete", True):
            return dict(ok=False, missing=True, reason="incomplete spring and rod path")
        return dict(ok=True)

    def check(self, n):
        shape = self.ctx.world[n]
        bb = self.space.bb[n]
        body = self.ctx.body_of.get(n)
        kind = self.ctx.bodies.get(body, {}).get("motion")
        # All admissible parking motion, including spring compression, has
        # zero X displacement. Ordinary rotation has the same invariant.
        if kind in ("park_slide", "spin", "carried", "base") and (
            bb[1, 0] <= self.box[0, 0] or bb[0, 0] >= self.box[1, 0]
        ) and self.ctx.parts[n].role not in SPRINGS:
            return dict(ok=True)
        if (body == self.body and self.ctx.parts[n].role not in SPRINGS
                and (n == self.rod or n not in self.space.problems and n in self.space.tracks)):
            return _test(shape, bb, self.rest)
        tr = self.space.tracks.get(n)
        if not tr or n in self.space.problems:
            initial = _test(shape, bb, self.rest)
            return initial if not initial["ok"] else dict(
                ok=False, missing=True, reason=self.space.problems.get(n, "no verified motion"))
        if tr.end is not None:
            initial = _test(shape, bb, self.rest)
            if not initial["ok"]:
                return initial
            shape, tr = _swept_spring(self.ctx, n, tr)
            bb = bounds(shape)
        dx0, dx1 = _displacement(tr)
        if bb[1, 0]+dx1 <= self.box[0, 0] or bb[0, 0]+dx0 >= self.box[1, 0]:
            return dict(ok=True)
        if not tr.has_motion:
            hit = _test(shape, bb, self.full)
            if not hit["ok"] and n in self.ctx.spring_data:
                return self._spring_segments(n)
            return hit
        initial = _test(self.ctx.world[n], self.space.bb[n], self.rest)
        if not initial["ok"]:
            return initial
        if tr.transverse and not tr.has_rotation:
            # Straight relative sweep. Both strokes may be correlated, so a
            # hit in the Cartesian product requires the actual segment data.
            shifts = np.outer([min(tr.move), max(tr.move)], tr.axis)
            full_bb = bb+np.stack([shifts.min(axis=0), shifts.max(axis=0)])
            if not touches(full_bb, self.box):
                return dict(ok=True)
            return self._parking_segments(n, shape, bb, tr)
        return self._rotating(n, shape, bb, tr)


def parking_access(ctx, space):
    rod = ctx.inputs.get("rod")
    hole = ctx.park.get("hole", {})
    key = "parking.access"
    if not rod or not hole.get("ok"):
        ctx.issue("interface", key, "missing verified actuation through hole",
                  parts=[rod] if rod else [], missing=True)
        return
    if (ctx.body_of.get(rod) not in ctx.guides or ctx.park.get("rod_mm") is None
            or "center" not in hole):
        ctx.issue("interface", key, "missing measured rod guide or stroke", parts=[rod], missing=True)
        return
    try:
        access = Access(ctx, space, ctx.interface["parking_link"], hole)
        failures = []
        for n in sorted(ctx.world):
            try:
                r = access.check(n)
            except Exception as exc:
                r = dict(ok=False, unresolved=True, checker_error=type(exc).__name__, reason=str(exc))
            if not r["ok"]:
                failures.append(dict(r, part=n))
        details = {}
        if failures:
            errors = [v["checker_error"] for v in failures if v.get("checker_error")]
            missing = all(v.get("missing") for v in failures)
            if errors:
                details.update(checker_error=errors[0])
            details.update(reason="access measurement failed" if errors else
                           "missing access trajectory" if missing else "obstructed +Y pin access",
                           missing=missing, unresolved=bool(errors), witnesses=failures)
        ctx.emit("interface", key, not failures, parts=sorted({rod, *(v["part"] for v in failures)}),
                 centers_mm=[access.a, access.b], diameter_mm=2*access.r, travel_mm=access.q, **details)
    except VerificationError as exc:
        ctx.issue("interface", key, str(exc), parts=[rod])
    except Exception as exc:
        ctx.issue("interface", key, str(exc), parts=[rod], unresolved=True, checker_error=type(exc).__name__)
