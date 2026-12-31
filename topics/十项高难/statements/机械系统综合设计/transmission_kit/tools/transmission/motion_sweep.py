"""Finite, repeatable relative motion tests on actual solid geometry."""

from __future__ import annotations

from dataclasses import replace
from fractions import Fraction
import itertools
import math

import cadquery as cq
import fcl
import numpy as np
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common

from common.collision import aabb_gap, placed_box
from common.geometry import bounds
from common.resolution import FIT, VOLUME, clear_boxes, material_overlap
from common.geometry import nearest
from common.model import located

from .motion_path import Track, X, ZERO, REST, TURN
from .motion_local import StationBands
from .motion_faces import FaceSearch
from .motion_profile import MIN_GAP, TOL


def success(method, bound=0., **info):
    return dict(ok=True, no_penetration=True, clearance=True, method=method,
                lower_bound_mm=float(bound), **info)


def failure(reason, *, unresolved=False, no_penetration=False, clearance=False, **info):
    return dict(ok=False, reason=reason, unresolved=unresolved,
                no_penetration=no_penetration, clearance=clearance, **info)


def _slope(q):
    return q[1]-q[0]


def relative(a, b):
    """Do any material points move in the other member's frame?"""
    if a.uncertain or b.uncertain or a.floating or b.floating:
        return True
    for tr in (a, b):
        if tr.end is not None and tr.end[2]-tr.end[0] != tr.move[2]-tr.move[0]:
            return True
    if a.axis != b.axis:
        if a.move[2] != a.move[0] or b.move[2] != b.move[0]:
            return True
    elif a.move[2]-a.move[0] != b.move[2]-b.move[0]:
        return True
    if _slope(a.angle) != _slope(b.angle):
        return True
    if not (_slope(a.orbit) or _slope(b.orbit) or _slope(a.angle)):
        return False
    return (a.center, a.orbit, a.parent) != (b.center, b.orbit, b.parent)


def installed_pose(a, b):
    """True iff both tracks are the same rigid displacement, not just periodic."""
    if a.uncertain or b.uncertain or a.floating or b.floating:
        return False
    return (a.end in (None, a.move) and b.end in (None, b.move)
            and a.move == b.move and (a.axis == b.axis or a.move == REST)
            and (a.angle, a.center, a.orbit, a.parent) == (b.angle, b.center, b.orbit, b.parent))


def _in_carrier(track, parent, orbit):
    """Remove one rigid X rotation, including its effect on the spin."""
    if track.orbit != ZERO:
        if (track.parent, track.orbit) != (parent, orbit):
            return None
        center = track.center
    else:
        # A stationary body has no stored pivot. In the rotating frame
        # it turns about the actual carrier axis, even off the machine axis.
        if track.angle != ZERO and track.center != parent:
            return None
        if track.angle[0] != orbit[0]:
            return None
        center = parent
    angle = tuple(x-y for x, y in zip(track.angle, orbit))
    return replace(track, angle=angle, center=center if angle != ZERO else ZERO,
                   orbit=ZERO, parent=ZERO)


def canonical(a, b):
    """Cancel common spin, keeping one equivalent full turn and any remainder.

    The pressure and plate coordinates are independent of the drive angle.
    The reverse map recovers a real point of the requested drive interval.
    """
    if a.transverse or b.transverse or a.uncertain or b.uncertain:
        return a, b, None
    frame = a if a.orbit != ZERO else b
    if frame.orbit != ZERO:
        x, y = (_in_carrier(tr, frame.parent, frame.orbit) for tr in (a, b))
        if x is None or y is None:
            return a, b, None
        a, b = x, y
    if a.has_rotation and b.has_rotation and a.center != b.center:
        # Two fixed axes share a clock. Remap witnesses only when we
        # rotated the reference frame, without changing that clock.
        return a, b, (lambda t: t) if frame.orbit != ZERO else None
    center = a.center if a.has_rotation else b.center
    da = b.angle[0]-a.angle[0]
    db = b.angle[1]-a.angle[1]
    delta = db-da
    first = replace(a, angle=ZERO, center=ZERO, orbit=ZERO, parent=ZERO)
    span = abs(delta)
    if span >= math.tau:
        # Equal full turns share the same seven stations. The partial last
        # turn has its own endpoints and progress fractions, even though its
        # angular interval lies inside the first turn.
        if isinstance(span, Fraction):
            tail = span % TURN
            kept = TURN + tail
        else:
            tail = span % math.tau
            if min(tail, math.tau-tail) <= 4*math.ulp(span):
                tail = 0.
            kept = math.tau + tail
        new = da, da + (kept if delta > 0 else -kept)
        def mapper(t):
            if tail and t*kept > math.tau:
                return 1.-(1.-t)*kept/span
            return min(1., t*kept/span)
    else:
        new = da, db
        mapper = lambda t: t
    second = replace(b, angle=new, orbit=ZERO, parent=ZERO,
                     center=center if new != ZERO else ZERO)
    return first, second, mapper


def shift_range(tr):
    q = (*tr.move, *(tr.end or ()))
    x = tr.axis[0]
    return min(x*min(q), x*max(q))-abs(x)*tr.err_move, max(x*min(q), x*max(q))+abs(x)*tr.err_move


def rates(track, box, *, ignore_spin=False):
    """Coordinate-wise Lipschitz bounds, valid for *every* material point."""
    y, z = track.center
    radius = math.hypot(max(y-box[0, 1], box[1, 1]-y),
                        max(z-box[0, 2], box[1, 2]-z))
    arm = math.dist(track.parent, track.center)
    omega = 0. if ignore_spin else abs(_slope(track.angle))*radius
    radial = omega + abs(_slope(track.orbit))*arm
    qs = [track.move] if track.end is None else [track.move, track.end]
    progress = max(max(abs(c-a), abs(d-b)) for a, b, c, d in qs)
    slack = max(max(abs(b-a), abs(d-c)) for a, b, c, d in qs)
    err = track.err_move + track.err_orbit*arm
    if not ignore_spin:
        err += radius*track.err_angle
    return (radial+progress, 0., slack, err) if track.transverse else (
        radial, progress, slack, err)


def _common(a, b):
    """Physical intersection including containment. No installation exceptions."""
    op = BRepAlgoAPI_Common(a.wrapped, b.wrapped)
    if not op.IsDone() or op.Shape().IsNull():
        raise ValueError("unresolved solid intersection")
    result = cq.Shape.cast(op.Shape())
    pieces = result.Solids()
    volume, largest = material_overlap(pieces, bounds)
    if not math.isfinite(volume) or any(not s.isValid() for s in pieces):
        raise ValueError("invalid solid intersection")
    point = None
    if volume > VOLUME:
        vertices = largest.Vertices()
        point = (vertices[0].Center() if vertices else largest.Center()).toTuple()
    return volume, point


def collision(a, b):
    if clear_boxes(bounds(a), bounds(b)):
        return success("support planes", overlap_mm3=0.)
    volume, point = _common(a, b)
    if volume > VOLUME:
        return failure("solid penetration", overlap_mm3=volume, gap_mm=0., point=point)
    return success("solid intersection", overlap_mm3=volume)


def axial_extreme(projected):
    """One B-rep check can dominate an entire axial travel.

    For two prismatic bodies meeting at their extreme end faces with a
    fixed transverse phase, the intersection of their terminal layers is
    monotone in the amount of approach until the first internal shoulder.
    Return the actual most advanced signed displacement and layer depth.
    """
    if any(not p.prismatic or p.axis != X for p in projected.profiles):
        return None
    if any(t.has_rotation or t.transverse or t.uncertain or t.end is not None
           for t in projected.tracks):
        return None
    p, q = projected.profiles
    u, v = projected.shifts
    a, b = p.high, q.low
    limits = []
    for k in (0, 2):
        for i, j in itertools.product((0, 1), repeat=2):
            limits.append((u(a)[k+i]-v(b)[k+j], k//2, i, j))
    upper = max(limits)
    lower = min(limits)
    if upper[0] + p.high - q.low <= q.high-p.low-lower[0]:
        corner = upper
        approach = upper[0]+p.high-q.low
        left, right = p, q
    else:
        corner = lower
        approach = q.high-p.low-lower[0]
        left, right = q, p
    span_left = min((left.high-f.lo for f in left.faces
                     if f.kind == "end" and f.lo < left.high), default=0.)
    span_right = min((f.lo-right.low for f in right.faces
                      if f.kind == "end" and f.lo > right.low), default=0.)
    if approach > min(span_left, span_right):
        return None
    return corner, approach


def _moved(solid, m):
    r = m[:3, :3]
    if abs(np.linalg.det(r)-1.) <= 1e-13:
        return located(solid, m)
    # Springs alone can have a non-rigid transform. Keep exact concentric
    # cylinders instead of the spline approximations of transformGeometry.
    return solid.transformGeometry(cq.Matrix(m.tolist()))


def _penetration(a, b, sample, *, pose=None):
    volume, point = (_common(a, b) if pose is None
                     else pose.common(lambda: _common(a, b)))
    if volume > VOLUME:
        return failure("solid penetration", point=point,
                       overlap_mm3=volume, gap_mm=0., **sample)
    return None


def clearance_sample(shapes, tracks, violation):
    """Resolve material overlap at the observed gap, not at a different pose."""
    pose = {k: violation[k] for k in ("t", "progress", "slack")}
    a, b = (_moved(s, tr.matrix(pose["t"], pose["progress"], slack))
            for s, tr, slack in zip(shapes, tracks, pose["slack"]))
    hit = _penetration(a, b, pose)
    return hit or failure("insufficient clearance beyond local transition",
                          no_penetration=True, **violation)


def _groups(mask):
    groups = {}
    for i in range(len(mask)):
        indices = tuple(np.flatnonzero(mask[i]))
        if indices:
            groups.setdefault(indices, []).append(i)
    return [(ii, jj) for jj, ii in groups.items()]


def _sample_mesh(solid, matrix, cache, key):
    """Reuse a rigid surface for the whole submission."""
    if key not in cache:
        verts, faces = solid.tessellate(.005, .08)
        if not verts or not faces:
            raise ValueError("empty surface mesh")
        vertices = np.array([v.toTuple() for v in verts])
        model = fcl.BVHModel()
        model.beginModel(len(faces),len(verts))
        model.addSubModel(vertices,np.asarray(faces,dtype=np.int32))
        model.endModel()
        cache[key] = model
    return fcl.CollisionObject(cache[key], fcl.Transform(matrix[:3,:3], matrix[:3,3]))



# Both end stops, centre, quarter stops and a deterministic off-phase pair.
_Q = .5-math.sqrt(3.)/6.
_STOPS = (0., 1., .5, .25, .75, _Q, 1.-_Q)


def _turn_indices(n, period):
    """Unique full turns. Never iterate over the span of the machine."""
    if min(n, period) <= 7:
        return range(min(n, period))
    last = n-1
    k = int(_Q*last)
    selected = {}
    for i in (0, last, 1, last-1, last//2, k, last-k, *range(7)):
        selected.setdefault(i % period, i)
        if len(selected) == 7:
            break
    return sorted(selected.values())


def _linked_events(a, b, boxes):
    """Actual times at which two rotating offsets align or oppose.

    Each world-space box centre is a fixed point plus up to two rotating
    vectors (carrier arm and local offset). Their phases share one clock.
    """
    rays = []
    for tr, box in zip((a, b), boxes):
        spin = box.mean(axis=0)[1:] - tr.center
        orbit = np.subtract(tr.center, tr.parent)
        for vec, law in ((spin, tr.angle), (orbit, tr.orbit)):
            if _slope(law):
                phase = math.atan2(vec[1], vec[0]) if math.hypot(*vec) > FIT else 0.
                rays.append((phase + law[0], _slope(law)))
    for (p, u), (q, v) in itertools.combinations(rays, 2):
        rate = u-v
        if not rate:
            continue
        for target in (0., math.pi):
            phase = (target - (p-q)) * math.copysign(1., rate) % math.tau
            if phase <= abs(rate):
                yield phase/abs(rate)
                rest = abs(rate)-phase
                if rest >= math.tau:
                    yield 1. - (rest % math.tau)/abs(rate)


def _phase_times(a, b, boxes):
    rates = [_slope(q) for q in (a.angle, b.angle, a.orbit, b.orbit)]
    turns = max(map(abs, rates))
    for tr, other, own, target in ((a, b, *boxes), (b, a, *boxes[::-1])):
        if other.has_rotation or other.transverse or tr.transverse:
            continue
        if tr.orbit == ZERO:
            center, law = tr.center, tr.angle
            origin = own.mean(axis=0)[1:]
        elif tr.angle == ZERO:
            center, law = tr.parent, tr.orbit
            origin = tr.center
        else:
            continue
        span = _slope(law)
        if not span:
            continue
        x = complex(*origin)-complex(*center)
        y = complex(*target.mean(axis=0)[1:])-complex(*center)
        if min(abs(x), abs(y)) > FIT:
            angle = math.atan2((y/x).imag, (y/x).real)
            t = ((angle-law[0]) * math.copysign(1., span) % math.tau)/abs(span)
            if 0. < t < 1.:
                yield t
    if isinstance(turns, Fraction):
        steps = max(1, turns / TURN)
    else:
        steps = max(1., turns / math.tau)
        if abs(steps-round(steps)) <= 4*math.ulp(steps):
            steps = float(round(steps))
    n = math.floor(steps)
    period = n
    if n > 1 and not a.transverse and not b.transverse:
        # Only exact commensurability permits period reuse. Close ratios must
        # retain their phase drift, even when the difference is very small.
        period = math.lcm(*((Fraction(x)/Fraction(turns)).denominator for x in rates))
    if min(period, n) > 7:
        yield from _linked_events(a, b, boxes)
    intervals = _turn_indices(n, period)
    if n < steps:
        intervals = (*intervals, n)
    for i in intervals:
        left, right = i/steps, min(1., (i+1)/steps)
        for t in _STOPS:
            yield (1.-t)*left + t*right


def _angular_stations(a, b, boxes):
    """Keep the same joint poses and stroke indices when traversed backwards."""
    laws = (a.angle, b.angle, a.orbit, b.orbit)
    start, stop = zip(*laws)
    reverse = (max(map(abs, start)), start) > (max(map(abs, stop)), stop)
    if reverse:
        a, b = (replace(tr, angle=tr.angle[::-1], orbit=tr.orbit[::-1]) for tr in (a, b))
    seen = set()
    for t in _phase_times(a, b, boxes):
        time = 1.-t if reverse else t
        if time not in seen:
            seen.add(time)
            yield time


def _stroke_stations(active, angle_count):
    """All small products, otherwise endpoint corners and pairwise coverage.

    At each angle each independent coordinate visits all seven stops. Across
    seven angles the cyclic shifts form every ordered pair, since 7 is prime.
    """
    dims = sum(active)
    if angle_count * 7**dims <= 343:
        grid = itertools.product(*(_STOPS if flag else (0.,) for flag in active))
        return (tuple(grid),)
    corners = tuple(itertools.product(*((0., 1.) if flag else (0.,) for flag in active)))
    center = tuple(.5 if flag else 0. for flag in active)
    rows = []
    for shift in range(7):
        samples = dict.fromkeys((*corners, center))
        for j in range(7):
            samples[tuple(_STOPS[(j+k*shift) % 7] if flag else 0.
                          for k, flag in enumerate(active))] = None
        rows.append(tuple(samples))
    return rows


class Sweep:
    """Use whole-path bounds first, then all designated physical stations."""

    def __init__(self, shapes, boxes, projected, near, required):
        self.shapes, self.boxes = shapes, boxes
        self.a, self.b = projected.tracks
        self.required = required
        self.apart = projected.no_overlap
        self.clear = not required or not near.any()
        self.profiles, self.mask, self.search = projected.profiles, near, None
        self.bands = None
        if not self.clear and projected.patches:
            self.bands = StationBands(projected, near)
            near = self.bands.ordinary
        self.ordinary = near
        # Without permissions every possible close point is ordinary.
        # A separated boundary still needs a solid check for containment.
        self.groups = _groups(near) if self.bands else None
        # A round solid can suppress its spin only if the domains of the
        # tested finite faces also stay invariant. Never suppress an orbit.
        ignore = []
        for i, profile in enumerate(projected.profiles):
            tr = projected.tracks[i]
            pivot = tr.center if tr.has_rotation else projected.tracks[1-i].center
            axis = profile.axis == X and profile.origin[1:] == pivot
            invariant = self.clear or not projected.patches
            if not invariant and axis and profile.round:
                invariant = all(profile.full_ring(k) for k in range(len(profile.faces)))
            ignore.append(bool(invariant and profile.round and axis))
        if (any(ignore) and projected.d == ZERO and self.a.orbit == self.b.orbit == ZERO
                and not self.a.transverse and not self.b.transverse):
            ignore = [True, True]
        ra, rb = [rates(t, bb, ignore_spin=flag) for t, bb, flag in
                  zip((self.a, self.b), boxes, ignore)]
        self.active = (bool(ra[0]+rb[0]), bool(ra[1]+rb[1]), bool(ra[2]), bool(rb[2]))
        # A symmetric fast shaft must not set the schedule for a slow lug.
        # Only change the station clock. Witnesses still use the original poses.
        self.phase_tracks = tuple(
            replace(tr, angle=ZERO) if flag and abs(_slope(tr.angle)) > 7*math.tau else tr
            for tr, flag in zip(projected.tracks, ignore))
        self.endpoints = None

    def stations(self):
        turn, *other = self.active
        angles = tuple(_angular_stations(*self.phase_tracks, self.boxes)) if turn else (0.,)
        paths = _stroke_stations(other, len(angles))
        for i, t in enumerate(angles):
            for u, v, w in paths[i % len(paths)]:
                yield t, u, v, w

    def _sample(self, params, names, surfaces, *, penetration_only=False):
        t, u, v, w = params
        ma, mb = self.a.matrix(t, u, v), self.b.matrix(t, u, w)
        matrices = ma, mb
        ba, bb = [placed_box(box, m) for box, m in zip(self.boxes, matrices)]
        box_gap = aabb_gap(ba, bb)
        sample = dict(t=t, progress=u, slack=[v, w])
        clear = self.clear or penetration_only or box_gap >= MIN_GAP
        apart = self.apart or clear_boxes(ba, bb)
        if clear and apart:
            return None
        nested = any((x[0] >= y[0]-TOL).all() and (x[1] <= y[1]+TOL).all()
                     for x, y in ((ba, bb), (bb, ba)))
        if (any(self.active) and self.bands is None and not nested
                and self.a.end is None and self.b.end is None):
            # Rigid translations can reuse the same surface as rotations.
            # Screen only this station. Near or unsupported surfaces still
            # go through the solid checks below.
            try:
                x, y = [_sample_mesh(s, m, surfaces, k) for s, m, k in
                        zip(self.shapes, matrices, names)]
                gap = fcl.distance(x, y, fcl.DistanceRequest(), fcl.DistanceResult())
            except (RuntimeError, ValueError):
                gap = None
            if gap is not None and math.isfinite(gap) and gap > (.05 if clear else MIN_GAP+.05):
                return None
        a, b = [_moved(s, m) for s, m in zip(self.shapes, matrices)]
        pose = self.endpoints(ma, mb) if self.endpoints else None
        station = None
        def query():
            nonlocal station
            if station is None:
                if self.search is None:
                    self.search = FaceSearch(self.profiles, self.mask)
                station = self.search.station(matrices, _moved)
            return station

        def distance():
            return query().ordinary(self.ordinary)

        gap = math.inf
        if not clear and self.groups is None:
            gap, p, q = distance() if pose is None else pose.distance(None, distance)
        if not apart and (self.groups is not None or clear or gap <= TOL or nested):
            hit = _penetration(a, b, sample, pose=pose)
            if hit:
                return hit
        if clear:
            return None
        if self.groups:
            gap, p, q = distance() if pose is None else pose.distance(self.groups, distance)
        if self.bands and gap >= MIN_GAP:
            outside = self.bands.outside(query())
            if outside:
                return failure("insufficient clearance beyond local transition",
                               no_penetration=True, **outside, **sample)
        if gap < MIN_GAP:
            return failure("insufficient ordinary clearance", no_penetration=True, gap_mm=gap,
                           point=p, other_point=q, **sample)
        return None

    def run(self, names, surfaces):
        if self.a.uncertain or self.b.uncertain:
            return failure("missing physical motion station", unresolved=True,
                           dependency="motion.station")
        first = None
        for count, params in enumerate(self.stations(), 1):
            result = self._sample(params, names, surfaces, penetration_only=first is not None)
            if result:
                if self.apart or not result["no_penetration"]:
                    return dict(result, finite_stations=True, samples=count)
                first = result
        if first:
            return dict(first, finite_stations=True, samples=count)
        return success("finite relative stations", finite_stations=True, samples=count)
