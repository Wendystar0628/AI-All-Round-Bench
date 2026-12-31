"""Transmission clearance, from installed position to every operating path."""

from __future__ import annotations

from collections import Counter
from dataclasses import replace
from fractions import Fraction
from functools import partial
from hashlib import sha256
import math

import numpy as np
from shapely import STRtree, box

from common.collision import aabb_gap
from common.geometry import bounds
from .motion_axial import Coverage, Stroke, reduce_stroke
from .motion_guides import filter_linear, translations
from .motion_park import extra_bound, filter_parking
from .motion_oil import oil_contacts, filter_rotary
from .motion_local import ProjectedPair, gearing, permissions
from .motion_path import (Stage, Track, ZERO, X, REST, SPRINGS, change, drive, engage, ordered, parking_path,
                          poses, tracks_for)
from .motion_profile import GAP, MIN_GAP, TOL, Profile, common_axis, local_basis, local_pivot, radial_gap
from .motion_sweep import (Sweep, axial_extreme, canonical, clearance_sample, collision,
                           failure, installed_pose, relative, shift_range, success)

__all__ = ["run", "poses"]

_AXIAL = (X, (-1., 0., 0.))


def _subset(ctx):
    names = set(ctx.only.get("members", ()))
    for eid in ctx.only.get("elements", ()):
        e = ctx.elements.get(eid, {})
        names.update(e.get("plates", ()))
        names.update(e.get("springs", ()))
        names.update(e.get("seals", ()))
        names.update(e[k] for k in ("piston", "cylinder", "backplate", "ring") if k in e)
    for jid in ctx.only.get("joints", ()):
        names.update(ctx.joints.get(jid, {}).get("parts", ()))
    return names


def _swept_box(box, tr):
    lo, hi = shift_range(tr)
    bb = box.copy()
    bb[0, 0] += lo
    bb[1, 0] += hi
    if tr.has_rotation:
        y, z = tr.center
        r = math.hypot(max(y-box[0, 1], box[1, 1]-y),
                       max(z-box[0, 2], box[1, 2]-z))
        if tr.orbit != ZERO or tr.err_orbit:
            r += math.dist(tr.center, tr.parent)
            y, z = tr.parent
        bb[0, 1:] = y-r, z-r
        bb[1, 1:] = y+r, z+r
    if tr.transverse:
        q = (*tr.move, *(tr.end or ()))
        for i in (1, 2):
            x = tr.axis[i]
            bb[0, i] += min(x*min(q), x*max(q))-tr.err_move
            bb[1, i] += max(x*min(q), x*max(q))+tr.err_move
    return bb


def _remap(result, mapper, a, first):
    if not mapper or "t" not in result:
        return result
    out = result.copy()
    t, u = float(result["t"]), result.get("progress", 0.)
    v = result.get("slack", [0., 0.])[0]
    if isinstance(mapper, Stroke):
        t1, u1, v1, w1 = mapper.pose(t, u, v)
        out.update(progress=u1, slack=[v1, w1])
    else:
        t1, u1, v1 = mapper(t), u, v
    out["t"] = t1
    actual = a.matrix(t1, u1, v1) @ np.linalg.inv(first.matrix(t, u, v))
    for key in ("point", "other_point"):
        if out.get(key) is not None:
            out[key] = actual[:3, :3] @ out[key] + actual[:3, 3]
    if "interval" in out:
        out["relative_interval"] = out.pop("interval")
    return out


def _projection_key(names, tr, required, patches, bands):
    """The same annuli and stroke imply the same separation proof.

    Revalidate each phase's finite patches and gearing *before* lookup.
    Fixed end-face contacts use their actual orientation. Limit sharing
    across angular laws to ordinary, exact axial motion starting at rest.
    """
    basis = bands[0].axis() if bands else common_axis(*tr)
    if (any(p.kind == "park_contact" for p in patches)
            or any(t.uncertain or t.axis != X or t.end is not None
                   or t.angle[0] or t.orbit[0] for t in tr)):
        travel = tuple(tr)
    else:
        travel = tuple((t.move, t.has_rotation) for t in tr)
    return names, basis, required, travel, tuple(patches), tuple(b.patch for b in bands)


def _frame(m):
    """Rigid X rotation and translation, taken directly from the measured pose."""
    return tuple(map(float, (*m[:3, 3], m[1, 1], m[2, 1])))


def _relative_frame(a, b):
    """A^-1 B, keeping distinct endpoints distinct without rounding to a grid."""
    identity = (0., 0., 0., 1., 0.)
    if a == b:
        return identity
    if a == identity:
        return b
    # Use the exact ratios of the binary coordinates for cache identity only.
    # No position, clearance or rotation in the actual solver is changed.
    x, y, z, c, s = map(Fraction.from_float, a)
    u, v, w, h, k = map(Fraction.from_float, b)
    d = c*c + s*s
    return (u-x, (c*(v-y)+s*(w-z))/d, (c*(w-z)-s*(v-y))/d,
            (c*h+s*k)/d, (c*k-s*h)/d)


def _face_key(groups):
    if groups is None:
        return None  # whole solids, separate from every finite face product
    # Include lengths and order: a different partition can change the first
    # witness in a distance tie. Do not copy large face lists between workers.
    code = sha256()
    for left, right in groups:
        code.update(np.asarray((len(left), len(right)), dtype="<u4"))
        code.update(np.asarray(left, dtype="<u4"))
        code.update(np.asarray(right, dtype="<u4"))
    return code.digest()


class _Endpoint:
    """Raw geometry at a single rigid pose, never a sweep or contact verdict."""

    def __init__(self, table, counts, ma, mb):
        self.table, self.counts = table, counts
        self.frame = _frame(ma)
        self.relative = _relative_frame(self.frame, _frame(mb))

    def _point(self, p, old):
        if p is None or old == self.frame:
            return p
        # Restore the world witness in the new common frame.
        x, y, z, c, s = old
        u, v, w, h, k = self.frame
        ratio = complex(h, k) / complex(c, s)
        yz = complex(p[1]-y, p[2]-z) * ratio
        return (u+(p[0]-x), v+yz.real, w+yz.imag)

    def _read(self, kind, measure):
        key = self.relative, kind
        if key not in self.table:
            result = measure()
            if len(self.table) < 32 and math.isfinite(result[0]):
                points = tuple(None if p is None else tuple(map(float, p)) for p in result[1:])
                self.table[key] = self.frame, result[0], points
            return result
        old, value, points = self.table[key]
        self.counts["endpoint_common_hits" if kind == b"" else "endpoint_distance_hits"] += 1
        return (value, *(self._point(p, old) for p in points))

    def distance(self, groups, measure):
        return self._read(_face_key(groups), measure)

    def common(self, measure):
        return self._read(b"", measure)


class Scene:
    """One assembly. All caches are private to this measured context."""

    def __init__(self, ctx, *, envelopes=None):
        self.ctx = ctx
        self.boxes, self.failed = {}, {}
        self.pivots, self.measured = {}, {}
        for n, solid in sorted(ctx.world.items()):
            try:
                if envelopes and n in envelopes:
                    box, pivot, profiles = envelopes[n]
                    if pivot is not None:
                        self.pivots[n] = pivot
                    for origin, data in profiles.items():
                        self.measured[n, X, origin] = data
                else:
                    box = bounds(solid)
                if not np.isfinite(box).all():
                    raise ValueError("nonfinite material bounds")
                self.boxes[n] = box
            except Exception as exc:
                self.failed[n] = str(exc)
        self.masks = permissions(ctx)
        self.crossings = oil_contacts(ctx)
        self.profiles = {}
        self.local_pairs = {}
        self.radial_cells = {}
        self.radial_clear = {}
        self.sample_surfaces = {}
        self.installed = {}
        self.sweeps = {}
        self.endpoints = {}
        self.coverage = Coverage()
        self.reductions = {}
        self.projected = {}
        self.translator = None
        self.anchors = {}
        self.counts = Counter()
        self.selection = _subset(ctx)
        self.requested = {tuple(sorted(p)) for p in ctx.only.get("pairs", ())}
        self.floating = {n for data in ctx.element_data.values() for n in data.get("floats", {})}
        self.parked = set()
        bodies = set(ctx.park.get("bodies", ()))
        bodies.update(ctx.body_of.get(p) for p in ctx.parking.get("members", ())
                      if p in ctx.body_of)
        bodies.difference_update((None, ctx.base, ctx.body_of.get(ctx.inputs.get("output"))))
        self.parked.update(n for n, b in ctx.body_of.items() if b in bodies)
        self.parked.update(n for n, p in ctx.parts.items() if p.role == "parking_spring")

    def profile(self, n, axis, origin):
        key = n, axis, origin
        if key not in self.profiles:
            self.counts["profiles"] += 1
            try:
                p = Profile(self.ctx.world[n], axis, origin, measured=self.measured.pop(key, None))
            except Exception as exc:
                self.profiles[key] = str(exc)
                raise
            self.profiles[key] = p
        p = self.profiles[key]
        if isinstance(p, str):
            raise ValueError(p)
        return p

    def candidates(self, tracks, partition=None):
        """Batch swept XY boxes in GEOS, then reject by all three axes."""
        boxes = {k: _swept_box(self.boxes[k], t) for k, t in tracks.items() if k in self.boxes}
        if self.requested:
            for a, b in sorted(self.requested):
                if a in boxes and b in boxes:
                    involved = a in self.parked or b in self.parked
                    if partition is None or partition == involved:
                        yield a, b, aabb_gap(boxes[a], boxes[b])
            return
        keys = sorted((k for k in boxes if partition is not False or k not in self.parked),
                      key=lambda k: (boxes[k][0, 0], k))
        if len(keys) < 2:
            return
        lo, hi = np.stack([boxes[k] for k in keys]).transpose(1, 0, 2)
        tree = STRtree(box(*lo[:, :2].T, *hi[:, :2].T))
        # The stationary transmission has its own whole-interval proof.
        # On a parking segment only moving parking parts initiate queries.
        probe = np.array([partition is not True or k in self.parked for k in keys])
        ids = np.flatnonzero(probe)
        pad = GAP + TOL
        i, j = tree.query(box(*(lo[ids, :2]-pad).T, *(hi[ids, :2]+pad).T))
        i = ids[i]
        keep = (i > j) | ~probe[j]
        if self.selection:
            selected = np.array([k in self.selection for k in keys])
            keep &= selected[i] | selected[j]
        i, j = np.maximum(i[keep], j[keep]), np.minimum(i[keep], j[keep])
        keep = ((hi[j, 0]+GAP >= lo[i, 0])
                & np.all(lo[i, 1:]-hi[j, 1:] < GAP, axis=1)
                & np.all(lo[j, 1:]-hi[i, 1:] < GAP, axis=1))
        i, j = i[keep], j[keep]
        for index in np.lexsort((j, i)):
            a, b = keys[i[index]], keys[j[index]]
            yield (a, b, None) if a < b else (b, a, None)

    def _anchor(self, names):
        """Independent no-overlap proof at the start of a parking path."""
        if names not in self.anchors:
            output = self.ctx.body_of.get(self.ctx.inputs.get("output"))
            if output and output in (self.ctx.body_of.get(n) for n in names):
                origin = (0., *self.ctx.axes[output][1:])
                p, q = (self.profile(n, X, origin) for n in names)
                released = ProjectedPair(p, q, Track(), Track(), ZERO)
                released.material()
                self.anchors[names] = released.no_overlap
            else:
                initial = self.installed.get(names)
                if initial is None:
                    initial = collision(*(self.ctx.world[n] for n in names))
                    self.installed[names] = dict(initial, required_mm=0.)
                self.anchors[names] = bool(initial["ok"])
        return self.anchors[names]

    def index_radii(self, table):
        """Retain only the radial spans of the measured material, in assembly coordinates."""
        for name, (_, pivot, profiles) in table.items():
            if pivot is not None:
                self.pivots[name] = pivot
            for origin, (_, cells, _, _) in profiles.items():
                if cells:
                    self.radial_cells[name, origin[1:]] = (
                        0., 0., min(c[2] for c in cells), max(c[3] for c in cells))

    def _radial_bound(self, names, a, b):
        """A fixed shaft's radial projection is invariant under spin and axial stroke.

        This includes spring compression in either direction. Orbits and lateral
        movement need their own path check. No failed bound is a collision.
        """
        if any(t.uncertain or t.orbit != ZERO or t.axis not in _AXIAL for t in (a, b)):
            return None
        i, j = names
        ca = a.center if a.has_rotation else self.pivots.get(i)
        cb = b.center if b.has_rotation else self.pivots.get(j)
        key = names, ca, cb
        if key in self.radial_clear:
            self.counts["radial_reuses"] += 1
            return self.radial_clear[key]
        left, right = self.radial_cells.get((i, ca)), self.radial_cells.get((j, cb))
        if left is None or right is None:
            return None
        distance = math.dist(ca, cb)
        gap = radial_gap(left, right, distance, distance)
        if gap >= MIN_GAP:
            self.counts["radial_proofs"] += 1
            self.radial_clear[key] = gap
            return gap
        return None

    def _local_projection(self, names, tr, required):
        """An optional separation proof, independent of contact exceptions.

        No overlap of outer envelopes is proof only in one direction.
        Ambiguous pairs still require the original projection and narrow
        phase. In particular this never creates a collision by itself.
        """
        if (all(t.has_rotation for t in tr)
                or any(t.axis not in _AXIAL and t.has_motion for t in tr)):
            return None
        centers = []
        for n,t in zip(names,tr):
            if t.has_rotation:
                centers.append(t.center)
            else:
                if n not in self.pivots:
                    self.pivots[n] = local_pivot(self.ctx.world[n])
                centers.append(self.pivots[n])
        axis,ca,cb,d = basis = local_basis(*tr,*centers)
        if basis == common_axis(*tr):
            return None
        # Spin angles cannot improve or weaken the full annular bound.
        # Include the exact relative travel, compression and center ranges.
        key = (names,basis,tuple((t.axis,t.move,t.end,t.err_move,t.anchor,t.length)
                                 for t in tr))
        if key not in self.local_pairs:
            one,two = (self.profile(n,axis,o) for n,o in zip(names,(ca,cb)))
            test = ProjectedPair(one,two,*tr,d)
            test.material()
            # A zero gap is allowed in the installed position. Keep it
            # distinct from a failed separation proof.
            bound = test.bound if test.no_overlap else None
            if len(self.local_pairs)<100_000:
                self.local_pairs[key] = bound
        else:
            bound = self.local_pairs[key]
            self.counts["local_hits"] += 1
        if bound is not None and bound >= (MIN_GAP if required else 0.):
            self.counts["local_separations"] += 1
            return success("parallel-shaft material envelopes",bound)
        return None

    def _projection(self, names, tr, required, patches, bands):
        key = _projection_key(names, tr, required, patches, bands)
        axis, ca, cb, centers = key[1]
        park = any(p.kind == "park_contact" for p in patches)
        # This envelope depends on the parking arc, so check it before
        # looking up or recording an angle-independent annular proof.
        if not park and any(t.has_motion for t in tr) and any(n in self.parked for n in names):
            bound = extra_bound(self, names, tr)
            if bound is not None and bound > 0. and (not required or bound >= MIN_GAP):
                self.counts["park_radial"] += 1
                return success("complete parking arc about shaft", bound), None, None
        if key in self.projected:
            self.counts["projection_hits"] += 1
            return self.projected[key], None, None
        self.counts["projections"] += 1
        a, b = (self.profile(n, axis, o) for n, o in zip(names, (ca, cb)))
        check = ProjectedPair(a, b, *tr, centers, patches, bands)
        check.material()
        result, near = None, None
        if check.no_overlap and (not required or check.bound >= MIN_GAP):
            result = success(check.method, check.bound)
        elif required or park:
            near = check.near_faces()
            if check.violation is not None:
                if not check.no_overlap:
                    result = clearance_sample([self.ctx.world[n] for n in names], tr, check.violation)
                    return dict(result, finite_stations=True), check, near
                return failure("insufficient clearance beyond local transition",
                               no_penetration=True, **check.violation), check, near
            if near.any() and any(t.transverse for t in tr):
                filter_linear(check, near)
            if patches and names in self.crossings and near.any():
                filter_rotary(check, names, self.crossings[names], near)
            if patches and not park and near.any():
                check.circular_shadow(near)
            if park and any(t.has_rotation for t in tr):
                ranges = [self.ctx.park.get("body_ranges", {}).get(self.ctx.body_of.get(n))
                          for n in names]
                filter_parking(check, near, self._anchor(names), ranges)
            if check.no_overlap and (not required or not near.any()):
                if patches:
                    result = success("local contact and disjoint material cells", required,
                                     working_bound_mm=check.bound)
                else:
                    result = success("disjoint material and finite face bounds", MIN_GAP)
        if result:
            self.projected[key] = result
        return result, check, near

    def _pair(self, names, tr, required, patches, bands, *, same=False):
        if not bands:
            try:
                separated = self._local_projection(names,tr,required)
            except Exception:
                self.counts["local_fallbacks"] += 1
            else:
                if separated is not None:
                    return separated
        try:
            result, check, near = self._projection(names, tr, required, patches, bands)
        except Exception as exc:
            if same:
                self.counts["booleans"] += 1
                return collision(*(self.ctx.world[n] for n in names))
            return failure("projection unresolved: "+str(exc), unresolved=True,
                           checker_error=type(exc).__name__)
        if result is not None:
            return result
        if same:
            self.counts["booleans"] += 1
            return collision(*(self.ctx.world[n] for n in names))
        if not check.no_overlap and (cert := axial_extreme(check)) is not None:
            (dx, u, v, w), depth = cert
            n, m = names
            if not dx and names in self.installed:
                proof = self.installed[names]
            else:
                proof = collision(self.ctx.world[n].translate((dx, 0., 0.)), self.ctx.world[m])
            if not proof["ok"]:
                return dict(proof, t=0., progress=u, slack=[v,w])
            check.no_overlap = True
            if not required or near is not None and not near.any():
                return success("terminal layer and finite contact", required,
                               closest_axial_offset_mm=dx)
        if not check.no_overlap and (path := translations(*tr)) is not None:
            from .assembly_sweep import Sweeper
            if self.translator is None:
                self.translator = Sweeper(self.ctx)
            if np.any(path[0] != path[1]):
                # A translation bound can settle penetration for the whole
                # path. Only the motion stations can settle the remaining cases.
                proof = self.translator.check(*names, *path, certificates_only=True)
                if proof.get("ok"):
                    check.no_overlap = True
                    if not required or near is not None and not near.any():
                        return success("translation and local working faces", required)
        self.counts["sweeps"] += 1
        narrow = Sweep([self.ctx.world[n] for n in names], [self.boxes[n] for n in names],
                       check, near, required)
        if all(t.axis == X and t.end is None and not t.uncertain for t in tr):
            narrow.endpoints = partial(_Endpoint, self.endpoints.setdefault(names, {}), self.counts)
        return narrow.run(names, self.sample_surfaces)

    def test(self, a, b, tracks, stage, box_gap=None, *, queue=None):
        names = a, b
        if a == b:
            return failure("pair requires two different instances", unresolved=True, missing=True)
        # Nonlinear parking stations carry the parent segment for deciding
        # relative motion only. Geometry always uses the simultaneous pose.
        u, v = tracks[a], tracks[b]
        start, end = u.sweep or u, v.sweep or v
        bid = self.ctx.body_of.get(a)
        rigid = (bid in self.ctx.valid_bodies and bid == self.ctx.body_of.get(b)
                 and u == v and u.end is None and start.end is None
                 and all(self.ctx.parts[n].role not in SPRINGS for n in names))
        same = rigid or (installed_pose(start, end) and installed_pose(u, v))
        required = GAP if not same and relative(start, end) else 0.
        first, second = ordered(*(replace(t, sweep=None) if t.sweep else t
                                 for t in (u, v)))
        if box_gap is not None and box_gap >= (MIN_GAP if required else 0.):
            # A zero box gap can mean complete containment.
            if box_gap > 0:
                return dict(success("swept boxes", box_gap), required_mm=required)
        if same and names in self.installed:
            self.counts["installed_hits"] += 1
            return self.installed[names]
        if same and aabb_gap(self.boxes[a], self.boxes[b]) > 0.:
            result = dict(success("separate installed boxes"), required_mm=0.)
            self.installed[names] = result
            return result
        try:
            masks = self.masks.get(names, ())
            if self.radial_cells and not masks and not same and not (u.sweep or v.sweep):
                gap = self._radial_bound(names, u, v)
                if gap is not None:
                    return dict(success("radial separation for every axial position", gap),
                                required_mm=required)
            bands = gearing(self.ctx, a, b, tracks, masks) if masks else []
            verified = {band.patch for band in bands}
            active = [p for p in masks
                      if (p.kind not in ("mesh", "spline") or p in verified)
                      and (p.kind != "park_contact" or stage.state == "P" and
                           self.ctx.park.get("contact_certified", {}).get(p.joint))]
            if same:
                # Host motion cancels; retain any local tooth certificate.
                if queue is not None:
                    queue[True, names] = names, (Track(), Track()), 0., active, bands, True, None
                    return True, names, None, None, None
                result = self._pair(names, (Track(), Track()), 0., active, bands, same=True)
            else:
                axial = (a not in self.parked and b not in self.parked
                         and not any(p.kind == "park_contact" for p in active))
                law = first, second, axial
                if law not in self.reductions:
                    pair = canonical(first, second)
                    self.reductions[law] = reduce_stroke(*pair) if axial else pair
                x, y, mapper = self.reductions[law]
                key = (names, x, y, required, tuple(active))
                if key not in self.sweeps:
                    if isinstance(mapper, Stroke):
                        bound = self.coverage.lookup(key, mapper)
                        if bound is not None:
                            self.counts["axial_coverage_hits"] += 1
                            return success("certified axial interval", bound, required_mm=required,
                                           relative_axial_mm=[mapper.lo, mapper.hi])
                        self.counts["axial_ranges"] += 1
                    if queue is not None:
                        envelope = None
                        if required and a not in self.parked and b not in self.parked:
                            envelope = _projection_key(names, (x, y), required, active, bands)
                            if envelope in self.projected:
                                self.counts["shared_envelope_hits"] += 1
                                return dict(self.projected[envelope], required_mm=required)
                        queue[False, key] = (names, (x, y), required, active, bands, False,
                                             self.installed.get(names))
                        return False, key, mapper, first, envelope
                    result = self._pair(names, (x, y), required, active, bands)
                    self.coverage.add(key, mapper, result)
                    if len(self.sweeps) < 100_000:
                        self.sweeps[key] = result
                else:
                    result = self.sweeps[key]
                    self.counts["sweep_hits"] += 1
                result = _remap(result, mapper, first, x)
        except Exception as exc:
            result = failure("motion geometry unresolved: " + str(exc), unresolved=True,
                             checker_error=type(exc).__name__)
        result = dict(result, required_mm=required)
        if same:
            self.installed[names] = result
        return result

    def resolved(self, request):
        """Restore a queued witness without rebuilding its tracks or permissions."""
        if isinstance(request, dict):
            return request
        same, key, mapper, first, envelope = request
        if same:
            return self.installed[key]
        result = self.sweeps[key]
        if result.pop("_projection_proved", False) and envelope is not None:
            self.projected[envelope] = result
        self.coverage.add(key, mapper, result)
        try:
            return dict(_remap(result, mapper, first, key[1]), required_mm=key[3])
        except Exception as exc:
            return failure("motion geometry unresolved: " + str(exc), unresolved=True,
                           checker_error=type(exc).__name__, required_mm=key[3])


def _missing(ctx, stage, reason):
    summary = dict(ok=False, solved=False, no_penetration=False, clearance=False,
                   unresolved=True, dependency="motion.path", reason=str(reason), covered=[], parts=[], pairs=0,
                   failed_pairs=0, checked_pairs=0)
    ctx.issue("motion", stage.key, reason, **stage.tags(), dependency="motion.path", unresolved=True)
    ctx.issue("clearance", stage.key, reason, **stage.tags(), dependency="motion.path", unresolved=True,
              no_penetration=False, clearance=False)
    return summary


def _prepare(scene, stage, tracks, partition, queue, envelopes=None):
    pairs = list(scene.candidates(tracks, partition))
    prepared = [scene.test(a, b, tracks, stage, gap, queue=queue)
                for a, b, gap in pairs]
    if envelopes is not None:
        for request in prepared:
            if not isinstance(request, dict) and request[-1] is not None:
                envelopes[request[1]] = request[-1]
    return pairs, iter(prepared)


def _check(scene, stage, *, partition=None, quiet=False, plan=None, remaining=0):
    ctx = scene.ctx
    if plan is None:
        tracks, problems, springs = tracks_for(ctx, stage)
    else:
        (tracks, problems, springs), (pairs, prepared) = plan
    problems.update(scene.failed)
    tags = stage.tags()
    if scene.requested:
        needed = {n for pair in scene.requested for n in pair}
        problems = {k: v for k, v in problems.items() if k in needed}
    else:
        needed = (set(scene.selection) & set(ctx.world)) if scene.selection else set(ctx.world)
        if scene.selection:
            problems = {k: v for k, v in problems.items() if k in needed}
    if partition is True:
        springs = {n: v for n, v in springs.items() if n in scene.parked}
    if partition is False:
        springs = {n: v for n, v in springs.items() if n not in scene.parked}
    for spring, info in sorted(springs.items()):
        if spring in needed and (not quiet or not info["ok"]):
            if info.get("unresolved") and not info.get("checker_error"):
                info = dict(info, dependency="motion.spring")
            ctx.emit("motion.spring", stage.key + "/" + spring, **info, **tags)
    issues = set(problems)
    solved = bool(needed) and not issues and stage.solved
    if not quiet or not solved:
        ctx.emit("motion", stage.key, solved, span_rad=stage.span, **tags, parts=sorted(issues),
                 **({} if solved else dict(reason=stage.reason or "missing measured degrees of freedom",
                                           unresolved=True, dependency="motion.tracks", problems=problems)))
    penetration, clearance, uncertain = solved, solved, not solved
    minimum = math.inf
    failures = count = floats = 0
    checker_error = None
    float_issues = set()
    float_unresolved = False
    float_penetration = float_clearance = True
    progress = getattr(ctx, "on_motion", None)
    if plan is None:
        if getattr(ctx, "checks", None) is None:
            pairs, prepared = scene.candidates(tracks, partition), None
        else:
            queue = {}
            pairs, prepared = _prepare(scene, stage, tracks, partition, queue)
            ctx.checks.motion(scene, queue)
    for a, b, gap in pairs:
        count += 1
        if progress is not None:
            progress(stage.key, count, (a, b), scene.counts)
        result = (scene.test(a, b, tracks, stage, gap) if prepared is None
                  else scene.resolved(next(prepared)))
        is_float = tracks[a].floating or tracks[b].floating
        if is_float:
            floats += 1
        if not result["ok"]:
            issues.update((a, b))
            failures += 1
            uncertain |= bool(result["unresolved"])
            checker_error = checker_error or result.get("checker_error")
            penetration &= bool(result["no_penetration"])
            clearance &= bool(result["clearance"])
            if is_float:
                float_issues.update((a, b))
                float_unresolved |= bool(result["unresolved"])
                float_penetration &= bool(result["no_penetration"])
                float_clearance &= bool(result["clearance"])
        if result.get("gap_mm") is not None and result.get("required_mm"):
            minimum = min(minimum, result["gap_mm"])
        if not result["ok"] or scene.requested and not quiet:
            row = dict(result)
            if row.get("gap_mm") is not None:
                row.update(value=row["gap_mm"], min_value=row["required_mm"])
            ctx.emit("clearance.pair", stage.key + "/" + str(count), **row, **tags,
                     parts=[a, b], floating=is_float)
    ok = solved and failures == 0
    summary = dict(ok=ok, solved=solved, no_penetration=penetration, clearance=clearance,
                   unresolved=uncertain, parts=sorted(issues), covered=sorted(needed-issues),
                   pairs=len(scene.requested) if scene.requested else len(needed)*(len(needed)-1)//2,
                   checked_pairs=count, failed_pairs=failures, floating_pairs=floats,
                   floating_parts=sorted(float_issues), floating_unresolved=float_unresolved,
                   floating_no_penetration=float_penetration, floating_clearance=float_clearance)
    if remaining:
        # One actual violation is sufficient for this phase. Do not
        # certify unmeasured material or turn a partial check into a pass.
        assert failures and not ok
        summary.update(remaining_pairs_not_needed=remaining, covered=[])
    if minimum != math.inf:
        summary["gap_mm"] = minimum
    if not ok:
        summary["reason"] = "missing motion or clearance" if uncertain else "motion interference"
        if uncertain:
            if checker_error:
                summary["checker_error"] = checker_error
            else:
                summary["dependency"] = "motion.tracks"
    if not quiet:
        _report(ctx, stage, summary)
    return summary


def _report(ctx, stage, summary):
    ctx.emit("clearance", stage.key, **stage.tags(), **{k: v for k, v in summary.items()
             if k not in ("covered", "floating_parts")})


def _combine(summaries):
    flags = ("ok", "solved", "clearance", "no_penetration",
             "floating_no_penetration", "floating_clearance")
    result = {key: bool(summaries) and all(s.get(key) for s in summaries) for key in flags}
    for key in ("unresolved", "floating_unresolved"):
        result[key] = not summaries or any(s.get(key) for s in summaries)
    for key in ("checked_pairs", "failed_pairs", "floating_pairs"):
        result[key] = sum(s.get(key, 0) for s in summaries)
    result["pairs"] = max((s.get("pairs", 0) for s in summaries), default=0)
    for key in ("parts", "floating_parts"):
        result[key] = sorted({n for s in summaries for n in s.get(key, ())})
    result["covered"] = sorted(set.intersection(*(set(s.get("covered", ())) for s in summaries))
                               if summaries else ())
    gaps = [s["gap_mm"] for s in summaries if s.get("gap_mm") is not None]
    if gaps:
        result["gap_mm"] = min(gaps)
    if not result["ok"]:
        result["reason"] = "incomplete or unsafe motion stations"
        if result["unresolved"]:
            error = next((s["checker_error"] for s in summaries if s.get("checker_error")), None)
            if error:
                result["checker_error"] = error
            else:
                result["dependency"] = "motion.path"
    return result


def _parking_candidates(scene, tracks, cache):
    """Reuse only the broad phase. An angle changes the exact pair test."""
    if scene.requested:
        return list(scene.candidates(tracks, True))
    # _swept_box uses the complete circle for every nonzero rotation.
    # Its XY/XYZ candidates depend on the pivots and translations but not
    # on the number of turns. Keep both orbit and stationary cases distinct.
    key = tuple((n, t.has_rotation, t.center, t.parent,
                 bool(t.orbit != ZERO or t.err_orbit), t.axis, t.move,
                 t.end, t.err_move) for n, t in tracks.items())
    if key not in cache:
        if len(cache) >= 128:
            cache.clear()
        cache[key] = list(scene.candidates(tracks, True))
    return cache[key]


def _parking_segments(scene, rows, results):
    """Pool independent parking stations while preserving every segment ID."""
    ctx = scene.ctx
    width = getattr(getattr(ctx, "checks", None), "motion_window", 1)
    if width <= 1:
        for i, row in enumerate(rows):
            stage = parking_path(ctx, i+1, row)
            results.append(_check(scene, stage, partition=True, quiet=True))
        return

    # The moving parking group has far fewer candidates per segment than
    # a complete drive phase. Use longer windows with a candidate cap.
    width = min(128, width * 12)
    n = 0
    candidates, verified = {}, {}
    while n < len(rows):
        frames, queue, pending = {}, {}, []
        size = 0
        while n < len(rows) and len(pending) < width and size < 50_000:
            row = rows[n]
            n += 1
            # Nonlinear stations with the same coordinates but different
            # reference travel can require different clearances.
            key = (row.get("linear"), "err" in row, *(frozenset(p.items()) for p in
                   (row["a"], row["b"], row.get("err") or {}, *row.get("sweep", ()))))
            if key in verified:
                pending.append((key, None, None))
                continue
            stage = parking_path(ctx, n, row)
            if key not in frames:
                motion = tracks_for(ctx, stage)
                tracks = motion[0]
                pairs = _parking_candidates(scene, tracks, candidates)
                requests = [scene.test(a, b, tracks, stage, gap, queue=queue)
                            for a, b, gap in pairs]
                frames[key] = motion, pairs, requests
                size += len(pairs)
            else:
                scene.counts["parking_frame_hits"] += 1
            pending.append((key, stage, frames[key]))
        if queue:
            scene.window_keys = (f"P/parking/{n-len(pending)+1}..{n}",)
            try:
                ctx.checks.motion(scene, queue)
            finally:
                scene.window_keys = ()
        for key, stage, frame in pending:
            if key in verified:
                results.append(verified[key])
                scene.counts["parking_result_hits"] += 1
                continue
            # Re-emit failures and spring evidence with this station's own
            # label and keep each station in the aggregate coverage counts.
            motion, pairs, requests = frame
            plan = motion, (pairs, iter(requests))
            result = _check(scene, stage, partition=True, quiet=True, plan=plan)
            results.append(result)
            if result["ok"] and not getattr(ctx, "on_motion", None):
                verified[key] = result


def _parking(scene):
    ctx = scene.ctx
    whole = Stage("P/parking", "parking", state="P")
    rows = ctx.park.get("_paths") or []
    if not rows:
        return _missing(ctx, whole, "missing measured parking motion")
    results = []
    try:
        out = ctx.body_of[ctx.inputs["output"]]
        x = [float(row[k][out])+s*abs(float(row.get("err", {}).get(out, 0.)))
             for row in rows for k in ("a", "b") for s in (-1., 1.)]
        # On every path the other transmission bodies obey the same neutral
        # output law. Check their shared angular range once.
        common = drive(ctx, "N", output=True, interval=(min(x), max(x)))
        common.key, common.phase, common.state = "P/parking/drive", "parking", "P"
        results.append(_check(scene, common, partition=False, quiet=True))
        _parking_segments(scene, rows, results)
    except Exception as exc:
        return _missing(ctx, whole, "parking path unresolved: " + str(exc))
    summary = _combine(results)
    summary["segments"] = len(rows)
    if not ctx.park.get("paths_complete"):
        summary.update(ok=False, solved=False, unresolved=True, dependency="parking.path", clearance=False,
                       no_penetration=False, covered=[], reason="incomplete parking path coverage")
    ctx.emit("motion", whole.key, summary["solved"], **whole.tags(), segments=len(rows),
             **({} if summary["solved"] else dict(reason=summary["reason"], dependency="parking.path", unresolved=True)))
    _report(ctx, whole, summary)
    return summary


_DRIVE_ERRORS = (ValueError, KeyError, TypeError, ArithmeticError, IndexError)


class _Window:
    """Dispatch a bounded group of stages together, reduce in the original order."""

    def __init__(self, scene):
        self.scene = scene
        self.width = getattr(getattr(scene.ctx, "checks", None), "motion_window", 1)
        self.pending = []
        self.queue = {}
        self.envelopes = {}
        self.size = 0

    def _screen(self, stage, batch, requests):
        """Order ordinary end gaps first. A box alone never decides a path."""
        scene = self.scene
        early = {}
        for key, (names, _, required, patches, *_) in requests.items():
            if required and not patches:
                a, b = (scene.boxes[n] for n in names)
                gap = max(a[0, 0] - b[1, 0], b[0, 0] - a[1, 0])
                if -GAP <= gap <= GAP:
                    early[key] = requests[key]
        if early:
            scene.window_keys = (stage.key,)
            try:
                scene.ctx.checks.motion(scene, early)
            finally:
                scene.window_keys = ()
            for key in early:
                del requests[key]
        pairs, iterator = batch
        results = list(iterator)
        measured = []
        failed = False
        for i, r in enumerate(results):
            if not isinstance(r, dict):
                if r[:2] not in early:
                    continue
                r = results[i] = scene.resolved(r)
            measured.append(i)
            failed |= not r["ok"] and not r.get("unresolved") and not r.get("checker_error")
        if not failed:
            return (pairs, iter(results)), 0
        requests.clear()
        return ([pairs[i] for i in measured], (results[i] for i in measured)), len(pairs) - len(measured)

    def add(self, records, marker, builder):
        try:
            stage = builder()
            if self.width <= 1:
                records[marker.phase] = _check(self.scene, stage)
                return
            motion = tracks_for(self.scene.ctx, stage)
            requests = {}
            envelopes = {}
            batch = _prepare(self.scene, stage, motion[0], None, requests, envelopes)
            remaining = 0
            if getattr(self.scene.ctx.checks, "grading", False):
                batch, remaining = self._screen(stage, batch, requests)
            # A shared key identifies only geometric work. Each occurrence
            # keeps its own mapper, spring records, coverage and phase labels.
            for key, args in requests.items():
                self.queue.setdefault(key, args)
                if not key[0] and key[1] in envelopes:
                    self.envelopes[key[1]] = envelopes[key[1]]
            self.size += len(batch[0])
            evaluate = partial(_check, self.scene, stage, plan=(motion, batch), remaining=remaining)
        except _DRIVE_ERRORS as exc:
            evaluate = partial(_missing, self.scene.ctx, marker, "unresolved drive: " + str(exc))
        self.pending.append((records, marker, evaluate))
        if len(self.pending) >= self.width or self.size >= 100_000:
            self.flush()

    def _dispatch(self):
        """Share the same all-angle proof within a window as across windows."""
        scene = self.scene
        submit = scene.ctx.checks.motion
        leaders, deferred = {}, {}
        for key, envelope in self.envelopes.items():
            leader = leaders.setdefault(envelope, key)
            if leader != key:
                deferred[key] = leader, self.queue.pop((False, key))
        submit(scene, self.queue)
        # A station result describes only that path. In particular, the
        # partial last turn must be tested for every distinct angular law.
        remaining = {}
        for key, (leader, args) in deferred.items():
            row = scene.sweeps[leader]
            if (row.get("_projection_proved") and row.get("ok")
                    and not row.get("finite_stations") and not row.get("sampled")):
                scene.sweeps[key] = row
                scene.counts["window_envelope_hits"] += 1
            else:
                remaining[False, key] = args
        if remaining:
            submit(scene, remaining)

    def flush(self):
        if self.queue:
            self.scene.window_keys = tuple(marker.key for _, marker, _ in self.pending)
            try:
                self._dispatch()
            finally:
                self.scene.window_keys = ()
        for records, marker, evaluate in self.pending:
            try:
                records[marker.phase] = evaluate()
            except _DRIVE_ERRORS as exc:
                records[marker.phase] = _missing(
                    self.scene.ctx, marker, "unresolved drive: " + str(exc))
        self.pending.clear()
        self.queue = {}
        self.envelopes.clear()
        self.size = 0


def run(ctx):
    """Check all submitted solids, with independent state / edge diagnostics."""
    skip = getattr(getattr(ctx, "checks", None), "skip_motion", None)
    if skip is not None and skip(ctx):
        return
    scene = Scene(ctx)
    initial = _check(scene, Stage("initial", "initial"))
    result = dict(initial=initial, states={}, edges={})
    ctx.motion.update(result)
    # All scored motion paths include this very same installed position.
    # Public diagnostics still report the remaining phases independently.
    if (getattr(getattr(ctx, "checks", None), "grading", False)
            and not initial["ok"] and not initial["unresolved"]):
        ctx.motion["shortcut"] = "initial"
        return
    choice = set(ctx.only.get("states", ()))
    window = _Window(scene)
    def blocked(path, *states):
        # A failed endpoint already rules out both an adjacent shift
        # and whole-machine motion. Never infer failure from absent rows.
        if getattr(getattr(ctx, "checks", None), "grading", False):
            for state in states:
                for phase in ("engage", "steady"):
                    row = result["states"].get(state, {}).get(phase)
                    if row and not row["ok"] and not row.get("unresolved") and row.get("failed_pairs"):
                        ctx.motion.setdefault("omitted", {})[path] = state + "/" + phase
                        return True
        return False

    for name in ctx.cases["state_limits"]:
        if choice and name not in choice:
            continue
        records = result["states"][name] = {}
        for phase in ("engage", "steady", "output"):
            if phase == "output" and name != "N":
                continue
            marker = Stage(name+"/"+phase, phase, state=name)
            builder = (lambda: engage(ctx, name)) if phase == "engage" else (
                lambda: drive(ctx, name, output=phase == "output"))
            window.add(records, marker, builder)
        if name == "P" and not ctx.park.get("external"):
            window.flush()
            if not blocked("P/parking", "P"):
                records["parking"] = _parking(scene)
    if getattr(getattr(ctx, "checks", None), "grading", False):
        window.flush()
    for i in range(1, 12):
        edge = str(i)
        if choice and not choice.intersection((edge, str(i+1))):
            continue
        if blocked("edge/" + edge, edge, str(i+1)):
            continue
        records = result["edges"][edge] = {}
        for phase in ("apply", "release"):
            marker = Stage("edge/"+edge+"/"+phase, phase, edge=edge)
            window.add(records, marker, lambda: change(ctx, edge, phase))
    window.flush()
    phases = [row for table in (result["states"], result["edges"])
              for records in table.values() for row in records.values()]
    data = _combine(phases)
    if ctx.motion.get("omitted") or any(r.get("remaining_pairs_not_needed") for r in phases):
        ctx.motion["statistics"] = dict(scene.counts)
        return
    floating = dict(solved=data["solved"], no_penetration=data["floating_no_penetration"],
                    clearance=data["floating_clearance"], unresolved=data["floating_unresolved"],
                    parts=data["floating_parts"], checked_pairs=data["floating_pairs"],
                    covered=sorted(scene.floating.intersection(data["covered"])))
    floating["ok"] = bool(scene.floating) and floating["solved"] and not floating["parts"]
    if not floating["ok"]:
        floating["reason"] = "missing or unsafe complete plate travel"
    if floating["unresolved"]:
        if data.get("checker_error"):
            floating["checker_error"] = data["checker_error"]
        else:
            floating["dependency"] = "motion.float"
    ctx.motion["floating"] = floating
    ctx.motion["statistics"] = dict(scene.counts)
    ctx.emit("motion.float", "floating", **floating)
