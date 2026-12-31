"""Containment and motor keep-out checks in world mm.

A per-part subset or disjointness proof suffices for all simultaneous stages.
If the bound overlaps, check actual material at fixed engineering positions.
Only a measured violating placement is reported as an actual excursion.
"""

from __future__ import annotations

from dataclasses import replace
from functools import lru_cache
import math

import cadquery as cq
import numpy as np

from common.geometry import bounds
from common.model import direction, located
from . import motion_path as path
from .joints_geometry import EPS
from .oil_geometry import annulus, common, cut, cylinder, volume
from .parts_faces import bore_core, boxes, touches
from common.resolution import ASSEMBLY, FIT, VOLUME


STATIONS = (0., 1., .5, .5-math.sqrt(3.)/6, .5+math.sqrt(3.)/6)


def stations(*spans):
    """Endpoints, midpoint, two offset points and 16 phases per first turn.

    Use the same fraction for the orbit and spin, even if their rates differ.
    The cost is independent of the number of turns in a rational gear cycle.
    """
    points = dict.fromkeys(STATIONS)
    for span in spans:
        if span:
            for i in range(1, 17):
                t = math.tau * i / (16 * abs(span))
                if t < 1.:
                    points[t] = None
    return tuple(points)


def axial_stations(shape, lo, hi, limits, resolution):
    """Clip at physical shoulders, including steps hidden inside the AABB."""
    if hi == lo:
        return (lo,)
    events = set()
    ends = set(bounds(shape)[:, 0])
    for f in shape.Faces():
        if f.geomType() == "PLANE" and abs(f.normalAt().x) >= 1.-EPS:
            ends.add(f.Center().x)
    for edge in limits:
        events.update(edge-x for x in ends if lo < edge-x < hi)
    levels = [lo]
    for d in sorted(events):
        if d-levels[-1] > resolution and hi-d > resolution:
            levels.append(float(d))
    levels.append(hi)
    poses = [lo+(hi-lo)*t for t in STATIONS]
    poses.extend(levels[1:-1])
    poses.extend((a+b)/2 for a, b in zip(levels, levels[1:]))
    return tuple(dict.fromkeys(poses))


def _box(lo, hi):
    return cq.Solid.makeBox(*np.subtract(hi, lo), tuple(lo))


@lru_cache(maxsize=256)
def _tube(x0, x1, ri, ro, y=0., z=0.):
    a, b = np.array([x0, y, z]), np.array([x1, y, z])
    return annulus(a, b, ri, ro) if ri > 0 else cylinder(a, b, ro)


def _radius(box, center):
    lo, hi = box[:, 1:]-np.asarray(center)
    minimum = np.maximum(np.maximum(lo, -hi), 0.)
    maximum = np.maximum(abs(lo), abs(hi))
    return math.hypot(*minimum), math.hypot(*maximum)


def _max_radius_bound(shape, bb, center, limit):
    """Support planes form a *circumscribed* bound of the actual material.

    Each of the 16 support distances is a B-rep extremum. Multiplication by
    sec(pi/16) bounds even the points between normals, unlike radial sampling.
    """
    if limit <= 0:
        return False
    if _radius(bb, center)[1] <= limit:
        return True
    lim = limit*math.cos(math.pi/16)
    if np.max(abs(bb[:, 1:]-center)) > lim:
        return False
    for angle in (22.5, 45., 67.5):
        a = math.radians(angle)
        s, c = math.sin(a), math.cos(a)
        m = np.eye(4)
        m[1:3, 1:3] = ((c, -s), (s, c))
        m[1:3, 3] = -m[1:3, 1:3] @ center
        if np.max(abs(bounds(located(shape, m))[:, 1:])) > lim:
            return False
    return True


def _material(shape):
    """Return volume and an actual finite witness region. Never count faces."""
    v = volume(shape)
    if v and not shape.isValid():
        raise ValueError("invalid material Boolean")
    return v, bounds(shape).tolist() if v >= VOLUME else None


def _radial_frame(track):
    """Local centre and min/max distance of its moving axis to the X axis."""
    if not track.has_rotation:
        return path.ZERO, 0., 0.
    if track.orbit == path.ZERO:
        d = math.hypot(*track.center)
        return track.center, d, d
    base = math.hypot(*track.parent)
    orbit = math.dist(track.center, track.parent)
    return track.center, abs(base-orbit), base+orbit


def _displacement(track):
    if track.transverse:
        return (0., 0.)
    moves = np.array(track.move)*track.axis[0]
    return float(np.min(moves)), float(np.max(moves))


def _swept_spring(ctx, n, track):
    """Union of all installed lengths on a fixed seat line, before rotation."""
    if track.end is None:
        return ctx.world[n], track
    spec = ctx.parts[n].standard
    d, p = np.array(track.axis), np.array(track.anchor)
    a = p+d*(min(track.move)-track.err_move)
    b = p+d*(track.length+max(track.end)+track.err_move)
    solid = annulus(a, b, spec["inner_diameter_mm"]*.5, spec["outer_diameter_mm"]*.5)
    return solid, replace(track, move=path.REST, end=None, err_move=0.)


def seat_positions(ctx, n, row):
    """Two seats measured in one guide frame at each end of the same path."""
    data = ctx.spring_data[n]
    axis = direction(data["axis"])
    hosts = [ctx.body_of[p] for p in data["parts"]]
    def shift(pos, host):
        if host == ctx.base:
            return 0.
        return float(pos[host]) * float(axis @ direction(ctx.guides[host]))
    return tuple(np.array([shift(pos, hosts[0]), data["length"]+shift(pos, hosts[1])])
                 for pos in (row["a"], row["b"]))


def _tracks(ctx):
    """Independent ranges covering steady operation, application and reversal.

    Use a different full-circle marker on planets so Track.normalized cannot
    mistakenly drop their spin when both carrier and planet rotate. Subsequent
    bounds do not assume that the two angular motions are synchronized.
    """
    stage = path.Stage("interface", "bounds", pressure={e: (0., 1.) for e in ctx.elements})
    ranges = ctx.park.get("body_ranges", {})
    missing = set()
    for body, obj in ctx.bodies.items():
        motion = obj["motion"]
        if motion == "park_slide" or motion == "spin" and body in ranges:
            if body in ranges:
                lo, hi = map(float, ranges[body])
                if not math.isfinite(lo+hi) or hi < lo:
                    missing.add(body)
                    continue
                ab = (min(0., lo), max(0., hi))
                if motion == "park_slide":
                    stage.parking[body] = ab
                else:
                    stage.angles[body] = ab
            else:
                missing.add(body)
        elif motion == "spin":
            stage.angles[body] = (0., math.tau)
        elif motion == "carried":
            stage.angles[body] = (0., 2*math.tau)
    tracks, problems, _ = path.tracks_for(ctx, stage)
    for n, b in ctx.body_of.items():
        if b in missing:
            problems[n] = "no verified parking travel interval"
    for n, row in ctx.spring_data.items():
        if any(ctx.body_of.get(p) in missing for p in row.get("parts", ())):
            problems[n] = "no verified spring seat travel"
    return tracks, problems


def _zone_intervals(zone, auth):
    """Piecewise annuli left after *this member's* verified mounting strips."""
    a, b = zone["x_mm"]
    ri, ro = zone["radius_mm"]
    bands = [spec for kind, spec in auth if kind != "thread"]
    xs = sorted({a, b, *(x for spec in bands for x in spec["x_mm"] if a < x < b)})
    for l, h in zip(xs, xs[1:]):
        lower = ri
        for r in bands:
            if r["x_mm"][0] <= l and r["x_mm"][1] >= h and r["radius_mm"][0] == ri:
                lower = max(lower, r["radius_mm"][1])
        if lower < ro:
            yield l, h, lower, ro


class Space:
    def __init__(self, ctx, permits, motors):
        self.ctx = ctx
        self.env = ctx.interface["envelope"]
        self.zone = ctx.interface["motor_zone"]
        self.box = np.array(self.env["valve_box_mm"], float)
        self.bb = boxes(ctx)
        self.permits = permits
        self.motors = set(motors)
        # An input label by itself is not a right to occupy a shaft extension.
        self.extend = {}
        for role in ("input", "output"):
            n = ctx.inputs.get(role)
            shaft = getattr(ctx, "shaft_splines", {}).get(role, {})
            body = ctx.bodies.get(ctx.body_of.get(n), {})
            if (n in ctx.world and n not in ctx.standard and shaft.get("ok")
                    and shaft.get("part") == n and body.get("motion") == "spin"):
                self.extend[n] = self.env[role+"_extension"]
        self.tracks, self.problems = _tracks(ctx)
        self._stages = None
        self._front_clear = {}

    def _near_thread(self, n, shape, tr, p, d, depth, r):
        """Conservative annulus about a moving part's axis for a front bore."""
        center, _, far = _radial_frame(tr)
        dx0, dx1 = _displacement(tr)
        end = p+d*depth
        transverse = max(abs(tr.move[0]), abs(tr.move[2])) if tr.transverse else 0.
        extra = r*math.hypot(*d[1:])
        a, b = p[0]-extra-dx1, end[0]+extra-dx0
        bb = self.bb[n] if shape is self.ctx.world[n] else bounds(shape)
        if bb[1, 0] <= a or bb[0, 0] >= b:
            return False
        if tr.orbit != path.ZERO:
            y, z = (0., 0.)
            transverse += far
        else:
            y, z = center
        radius = math.dist((y, z), p[1:])
        span = r+transverse+math.dist(p[1:], end[1:])
        lo, hi = max(0., radius-span), radius+span
        r0, r1 = _radius(bb, center)
        if r1 <= lo or r0 >= hi:
            return False
        # Round outwards for cache sharing only. A positive result is always
        # refined against each real bore with its original dimensions.
        a, lo = (math.floor(v*1000)/1000 for v in (a, lo))
        b, hi = (math.ceil(v*1000)/1000 for v in (b, hi))
        key = (n, a, b, lo, hi, center)
        if key not in self._front_clear:
            band = _tube(a, b, lo, hi, *center)
            self._front_clear[key] = _material(common(shape, band))[0] < VOLUME
        return not self._front_clear[key]

    def thread_motion(self, hole):
        """Clearance of an external screw bore throughout the work strokes."""
        p, d = np.array(hole["center"]), np.array(hole["axis"])
        length, r = hole["depth"], hole["diameter"]*.5
        start, depth, radius = bore_core(p, d, length, r)

        def probe(n, solid, bb, tr, margin):
            lo, hi = _displacement(tr)
            e = margin+max(abs(lo), abs(hi))*math.hypot(*d[1:])
            a, b = start-d*(hi*d[0]+margin), start+d*(depth-lo*d[0]+margin)
            return _material(common(solid, cylinder(a, b, radius+e)))

        blocks = {}
        for n, track in self.tracks.items():
            if not track.has_motion or n == hole["part"]:
                continue
            if self.bb[n][0, 0]+_displacement(track)[0] > p[0]+length+r and track.end is None:
                continue
            shape, tr = _swept_spring(self.ctx, n, track)
            if not self._near_thread(n, shape, tr, p, d, length, r):
                continue
            if n in self.problems:
                blocks[n] = dict(missing=True, reason=self.problems[n])
                continue
            limits = (p[0], p[0]+d[0]*length)
            result = self.stations(n, track, probe, limits, FIT)
            if not result["ok"]:
                blocks[n] = result
        return blocks

    def envelope(self, n, shape, bb, track, margin=0.):
        """Subset of a union of finite cylinders and the valve plenum.

        A complete turn about X preserves radii but not the bottom valve box.
        A local cylinder displaced by D is safe if its radius plus D fits.
        """
        margin -= ASSEMBLY
        center, _, offset = _radial_frame(track)
        dx0, dx1 = _displacement(track)
        x0, x1 = self.env["x_mm"]
        r = self.env["radius_mm"]-offset-margin
        if bb[0, 0]+dx0 >= x0 and bb[1, 0]+dx1 <= x1 and _max_radius_bound(shape, bb, center, r):
            return 0., None
        tools = []
        for spec in (self.env, self.extend.get(n)):
            if not spec:
                continue
            a, b = spec["x_mm"]
            radius = spec["radius_mm"]-offset-margin
            a, b = a-dx0-ASSEMBLY, b-dx1+ASSEMBLY
            if a < b and radius > 0 and bb[1, 0] >= a and bb[0, 0] <= b:
                tools.append(_tube(a, b, 0., radius, *center))
        # For a stationary or translating member containment in the eroded
        # valve box is also sufficient. Rotating cases refine at actual poses.
        if not track.has_rotation:
            lo = self.box[0]+[-dx0-ASSEMBLY, margin, margin]
            hi = self.box[1]-[dx1-ASSEMBLY, margin, margin]
            if np.all(hi > lo) and touches(bb, np.array([lo, hi])):
                tools.append(_box(lo, hi))
        v, at = _material(cut(shape, *tools))
        return v, at

    def keepout(self, n, shape, bb, track, margin=0.):
        """Disjointness from the strict motor zone at every attainable radius."""
        if n in self.motors:
            return 0., None
        margin -= ASSEMBLY
        center, nearest, farthest = _radial_frame(track)
        r0, r1 = _radius(bb, center)
        dx0, dx1 = _displacement(track)
        allowed = self.permits.get(n, ())
        tools = []
        for kind, spec in allowed:
            if kind == "thread" and not track.has_motion:
                p = np.array(spec["center"])
                tools.append(cylinder(p, p+np.array(spec["axis"])*spec["depth"], spec["diameter"]*.5))
        total, region = 0., None
        for a, b, lo, hi in _zone_intervals(self.zone, allowed):
            a, b = a-dx1+ASSEMBLY, b-dx0-ASSEMBLY
            if a >= b or bb[1, 0] <= a or bb[0, 0] >= b:
                continue
            ri = max(0., lo-farthest-margin if lo else 0., nearest-hi-margin)
            ro = hi+farthest+margin
            if ri >= ro or r0 >= ro or r1 <= ri or _max_radius_bound(shape, bb, center, ri):
                continue
            mask = _tube(a, b, ri, ro, *center)
            material = common(shape, mask)
            if tools and material.Solids():
                material = cut(material, *tools)
            v, at = _material(material)
            total += v
            if at is not None:
                region = at
        return total, region

    def _real_tracks(self, n):
        """Correlated planet angles for exceptional cases near the boundary."""
        if self._stages is None:
            self._stages = []
            for state in self.ctx.cases["state_limits"]:
                for second in ((False, True) if state == "N" else (False,)):
                    try:
                        stage = path.drive(self.ctx, state, output=second)
                        self._stages.append((stage, path.tracks_for(self.ctx, stage)))
                    except (KeyError, ValueError):
                        self._stages.append((None, None))
        for stage, data in self._stages:
            if not stage or n in data[1]:
                yield None
            else:
                yield data[0].get(n)

    def _candidates(self, n, tr):
        body = self.ctx.body_of.get(n)
        if tr.orbit != path.ZERO or (tr.has_rotation
                and body not in self.ctx.park.get("body_ranges", {})
                and (not self._turns(body) or any(tr.move) or tr.end is not None)):
            # At engagement the entire stroke is possible at zero rotation.
            if any(tr.move) or tr.end is not None:
                yield replace(tr, angle=path.ZERO, orbit=path.ZERO)
            yield from self._real_tracks(n)
        else:
            yield tr

    def _springs(self, n, track):
        """Keep both seat displacements correlated at each measured position."""
        if track.transverse and any(track.move) and any(track.end):
            rows = self.ctx.park.get("_paths", ())
            for row in rows:
                a, b = seat_positions(self.ctx, n, row)
                for t in STATIONS:
                    yield a+t*(b-a)
            if not rows or not self.ctx.park.get("paths_complete", True):
                yield None
        else:
            for t in STATIONS:
                yield np.array([path.blend(track.move, t, 0.),
                                 track.length + path.blend(track.end, t, 0.)])

    def stations(self, n, track, test, limits, resolution=ASSEMBLY):
        """Narrow phase on the original part. Swept masks are only screens."""
        shape = self.ctx.world[n]
        missing = False
        count = 0
        for tr in self._candidates(n, track):
            if tr is None:
                missing = True
                continue
            pivot = replace(tr, move=tr.move if tr.transverse and tr.end is None else path.REST,
                            end=None)
            angular = stations(tr.angle[1]-tr.angle[0], tr.orbit[1]-tr.orbit[0])
            times = angular if pivot.has_motion else (0.,)
            if tr.end is not None:
                spec = self.ctx.parts[n].standard
                seats = list(self._springs(n, tr))
            else:
                shifts = axial_stations(shape, *_displacement(tr), limits, resolution)
            for t in times:
                matrix = pivot.matrix(t, 0.)
                if tr.end is not None:
                    for ends in seats:
                        if ends is None:
                            missing = True
                            continue
                        a, b = (np.asarray(tr.anchor)+s*np.asarray(tr.axis) for s in ends)
                        spring = annulus(a, b, spec["inner_diameter_mm"]*.5,
                                         spec["outer_diameter_mm"]*.5)
                        at = located(spring, matrix)
                        count += 1
                        v, box = test(n, at, bounds(at), path.Track(), 0.)
                        if v >= VOLUME:
                            return dict(ok=False, value=v, box_mm=box,
                                        spring_extent_mm=ends.tolist(), fraction=t)
                    continue
                at = located(shape, matrix)
                if len(shifts) > 1:
                    # One conservative query can still prove every axial position.
                    v, _ = test(n, at, bounds(at), path.Track(move=tr.move, axis=tr.axis), 0.)
                    if v < VOLUME:
                        continue
                for shift in shifts:
                    current = at.translate((shift, 0., 0.)) if shift else at
                    count += 1
                    v, box = test(n, current, bounds(current), path.Track(), 0.)
                    if v >= VOLUME:
                        return dict(ok=False, value=v, box_mm=box, fraction=t, dx_mm=shift)
        if missing:
            return dict(ok=False, missing=True, reason="missing correlated motion")
        return dict(ok=True, value=0., evaluations=count)

    def _working(self, n, track, test):
        shape, tr = _swept_spring(self.ctx, n, track)
        bb = self.bb[n] if shape is self.ctx.world[n] else bounds(shape)
        if tr.transverse and tr.has_motion:
            # The YZ cylinder is convex. For a straight translation, checking
            # both ends against that cylinder proves the full material sweep.
            if test == self.envelope and not tr.has_rotation and not tr.err_move:
                good = True
                for q in (min(tr.move), max(tr.move)):
                    at = shape.translate(tuple(np.asarray(tr.axis)*q))
                    # Forbid relying on a different member of the non-convex
                    # union at either endpoint. A full spin marker suppresses
                    # the box here but leaves the central cylinder unchanged.
                    if test(n, at, bounds(at), path.Track(angle=(0., math.tau)))[0] >= VOLUME:
                        good = False
                        break
                if good:
                    return dict(ok=True, value=0., proof="convex-endpoints")
            margin = max(map(abs, tr.move))+tr.err_move
        else:
            margin = 0.
        v, region = test(n, shape, bb, tr, margin)
        if v < VOLUME:
            return dict(ok=True, value=v, proof="swept-bound")
        if test == self.keepout:
            limits = [v for band in _zone_intervals(self.zone, self.permits.get(n, ()))
                      for v in band[:2]]
        else:
            limits = [*self.env["x_mm"], *self.box[:, 0], *self.extend.get(n, {}).get("x_mm", ())]
        result = self.stations(n, track, test, limits)
        result["proof"] = "work-positions"
        return result

    def _turns(self, body):
        return any(row.get("solved") and any(
            abs(row.get("speed"+suffix, {}).get(body, 0.)*float(row.get("span"+suffix) or 0.))
            >= math.tau-EPS for suffix in ("", "_out")) for row in self.ctx.states.values())

    def measure(self, n, test):
        shape = self.ctx.world[n]
        v, region = test(n, shape, self.bb[n], path.Track())
        if v >= VOLUME:
            return dict(ok=False, value=v, initial_ok=False, box_mm=region, proof="assembly")
        if n in self.problems or n not in self.tracks:
            return dict(ok=False, initial_ok=True, missing=True,
                        reason=self.problems.get(n, "unverified motion"))
        tr = self.tracks[n]
        if not tr.has_motion:
            return dict(ok=True, initial_ok=True, value=v, proof="stationary")
        # Rotation around the datum axis preserves every occupied (X,r)
        # exactly. Neither a tangential screw passage nor the valve box has
        # this symmetry. Do not reuse a proof that needed one of them.
        if (tr.center == path.ZERO and tr.orbit == path.ZERO and tr.move == path.REST
                and tr.end in (None, path.REST) and not tr.uncertain
                and ((test == self.envelope and not touches(self.bb[n], self.box))
                     or (test == self.keepout and
                         not any(k == "thread" for k, _ in self.permits.get(n, ()))))):
            return dict(ok=True, initial_ok=True, value=v, proof="coaxial-invariant")
        result = self._working(n, tr, test)
        result["initial_ok"] = True
        if any(tr.move) or tr.end:
            result["axial_mm"] = _displacement(tr) if not tr.transverse else None
            if tr.transverse:
                result["travel_mm"] = [min(tr.move), max(tr.move)]
        return result


def check_space(ctx, permits, motors):
    space = Space(ctx, permits, motors)
    for n in sorted(ctx.world):
        for group, test in (("envelope", space.envelope), ("keepout", space.keepout)):
            try:
                result = space.measure(n, test)
                ok = result.pop("ok")
                if not ok:
                    result.setdefault("reason", "missing motion" if result.get("missing")
                                      else "material outside envelope" if group == "envelope"
                                      else "unauthorized material in motor zone")
                if group == "keepout" and n in permits:
                    result["exceptions"] = [kind for kind, _ in permits[n]]
                ctx.emit(group, n, ok, parts=[n], unit="mm3", max_value=VOLUME,
                         strict_upper_mm3=VOLUME, **result)
            except Exception as exc:
                ctx.issue(group, n, str(exc), parts=[n], unresolved=True, checker_error=type(exc).__name__)
    if not ctx.park.get("external"):
        from .parts_access import parking_access
        parking_access(ctx, space)
    return space
