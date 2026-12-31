"""Local contact rules for the transmission clearance solver.

A permission is a product of *finite* face sets recorded by a geometry
verifier. A new product never inherits permission by transitivity. In
particular the support on a shaft and the seal on that shaft are independent.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
import math

import cadquery as cq
import numpy as np
from common.resolution import ASSEMBLY, FIT, VOLUME
from OCP.BRepAdaptor import BRepAdaptor_Surface
from shapely import LineString, Point
from shapely.ops import substring

from common.geometry import bounds, nearest
from common.model import located
from .motion_faces import Boundary, project
from .motion_path import X, ZERO, REST
from .motion_profile import EDGE_LIMIT, GAP, MIN_GAP, TOL, row_offsets, outward, cell_gap, cell_distance, _edge_r


@dataclass(frozen=True, slots=True)
class Patch:
    left: frozenset
    right: frozenset
    joint: str
    kind: str


def permissions(ctx):
    result = defaultdict(list)
    for mate in ctx.reg.checked:
        jid = mate.measures.get("id", "")
        row = ctx.joints.get(jid, {})
        kind = row.get("type", mate.kind)
        if kind == "stop" and "profiles" in row:
            kind = "park_contact"
        entries = list(mate.patches)
        entries.extend((a, (i,), b, (j,)) for a, i, b, j in mate.faces)
        for a, ii, b, jj in entries:
            if a == b or not ii or not jj:
                continue
            if a > b:
                a, b, ii, jj = b, a, jj, ii
            patch = Patch(frozenset(ii), frozenset(jj), jid, kind)
            if patch not in result[a, b]:
                result[a, b].append(patch)
    return result


def _follows(tr, center, carrier):
    """Does an actual journal center stay fixed in this carrier's frame?"""
    if tr.uncertain or carrier.uncertain or carrier.orbit != ZERO:
        return False
    if tr.orbit != ZERO:
        return (math.dist(tr.center, center) <= 1e-9 and tr.orbit == carrier.angle
                and math.dist(tr.parent, carrier.center) <= 1e-9)
    if tr.angle == carrier.angle and (tr.angle == ZERO
                                      or math.dist(tr.center, carrier.center) <= 1e-9):
        return True
    return ((tr.angle == ZERO or math.dist(tr.center, center) <= 1e-9)
            and (carrier.angle == ZERO or math.dist(carrier.center, center) <= 1e-9))


@dataclass(frozen=True, slots=True)
class Band:
    patch: Patch
    rims: tuple
    centers: tuple

    def axis(self):
        a, b = self.centers
        d = math.dist(a, b)
        return X, (0., *a), (0., *b), (d, d)


def gearing(ctx, a, b, tracks, patches):
    """Accept a band proof only for the same absolute assembled phase law."""
    bands = []
    for patch in patches:
        if patch.kind not in ("mesh", "spline"):
            continue
        row = ctx.joints.get(patch.joint, {})
        data = ctx.gear.get(patch.joint, {})
        if not data.get("continuous_ok") or not data.get("ok"):
            continue
        try:
            order = (0, 1) if row["parts"] == [a, b] or tuple(row["parts"]) == (a, b) else (1, 0)
            rims = tuple(ctx.rim_data[row["rims"][k]] for k in order)
            if any(not rim.get("ok") or rim.get("part") != n
                   for rim, n in zip(rims, (a, b))):
                continue
            centers = tuple(tuple(map(float, r["center"][1:])) for r in rims)
            u, v = tracks[a], tracks[b]
            if u.transverse or v.transverse or u.uncertain or v.uncertain:
                continue
            if patch.kind == "spline":
                if ((u.angle, u.center, u.orbit, u.parent)
                        != (v.angle, v.center, v.orbit, v.parent)):
                    continue
            else:
                carrier = tracks[row["carrier"]]
                if (u.move != REST or v.move != REST
                        or not all(_follows(tr, c, carrier)
                                   for tr, c in zip((u, v), centers))):
                    continue
                z1, z2 = (int(r["teeth"]) for r in rims)
                sign = -1 if any(r["side"] == "internal" for r in rims) else 1
                verified = True
                for x, y, z in zip(u.angle, v.angle, carrier.angle):
                    scale = max(1., abs(x), abs(y), abs(z))
                    residual = (x-z)*z1 + sign*(y-z)*z2
                    if abs(residual) > 8*math.ulp(scale)*(z1+z2):
                        verified = False
                if not verified:
                    continue
            bands.append(Band(patch, rims, centers))
        except (KeyError, TypeError, IndexError, ValueError, OverflowError):
            continue
    return bands


def _group_cells(profile, ids, span, rim, cells):
    """Certify which material boxes are on the measured side of the tooth rim.

    Reject other boundary components in the active radial band. An additional
    disk or lug beside a gear cannot be hidden by a valid gear contact.
    """
    root = float(rim["root_mm"])
    internal = rim["side"] == "internal"
    x0, x1 = span
    forbidden = []
    for f in profile.faces:
        if f.i in ids or f.kind == "end" or f.lo >= x1 or f.hi <= x0:
            continue
        beyond = f.ri < root-TOL if internal else f.ro > root+TOL
        if beyond:
            forbidden.append((f.lo, f.hi))
    return {ix for ix, (lo, hi, r0, r1) in enumerate(cells)
            if lo >= x0-TOL and hi <= x1+TOL
            and not any(lo < b and hi > a for a, b in forbidden)}


def _data(rows, shift):
    """[x_min, x_max] at both progress endpoints; radial bounds are invariant."""
    a = np.asarray(rows, dtype=float)
    low = np.asarray([shift(x) for x in a[:, 0]]).reshape(-1, 2, 2).min(2)
    high = np.asarray([shift(x) for x in a[:, 1]]).reshape(-1, 2, 2).max(2)
    return a[:, 0, None]+low, a[:, 1, None]+high, a[:, 2], a[:, 3]


def _separation(one, two, centers, axial_error):
    lo, hi = centers
    a, b, c, d = one
    e, f, g, h = two
    # Avoid allocating an (n, m, 2) temporary for every bound.
    gx = np.maximum(np.minimum(a[:, 0, None]-f[None, :, 0], a[:, 1, None]-f[None, :, 1]),
                    np.minimum(e[None, :, 0]-b[:, 0, None], e[None, :, 1]-b[:, 1, None]))
    gx -= axial_error
    gr = np.maximum(np.maximum(c[:, None]-h[None, :], g[None, :]-d[:, None])-hi,
                    lo-d[:, None]-h[None, :])
    return gx, gr


def _gaps(gx, gr):
    return np.hypot(np.maximum(gx, 0.), np.maximum(gr, 0.))


def _transverse_boxes(profile, indices):
    """World YZ bounds of actual trimmed faces, shared across axial strokes."""
    if not hasattr(profile, "_yz_boxes"):
        profile._yz_boxes = np.full((len(profile.faces), 2, 2), np.nan)
    table = profile._yz_boxes
    for i in indices[np.isnan(table[indices, 0, 0])]:
        box = bounds(profile.brep[i])[:, 1:] + profile.origin[1:]
        if not np.isfinite(box).all() or np.any(box[0] > box[1]):
            raise ValueError("invalid transverse face bounds")
        table[i] = box
    return table[indices]


def _axial_shadow(profiles, tracks, near, gx):
    """Remove only face pairs proven clear for the entire axial path.

    An annulus forgets tooth phase. For a pure axial translation, including
    independently floating plates, each finite YZ shadow stays fixed. Its
    box distance and the existing worst-case axial separation are orthogonal
    lower bounds for every common progress and every admissible slack.
    """
    if (any(t.axis != X or t.has_rotation or t.end is not None for t in tracks)
            or any(p.axis != X for p in profiles)
            or profiles[0].origin[0] != profiles[1].origin[0] or not near.any()):
        return
    rows, cols = np.flatnonzero(near.any(1)), np.flatnonzero(near.any(0))
    try:
        a, b = (_transverse_boxes(p, ids) for p, ids in zip(profiles, (rows, cols)))
    except Exception:
        # The optional bound cannot turn a geometry failure into clearance.
        return
    # Limit temporary arrays even on highly detailed rim products.
    chunk = max(1, 131072 // len(cols))
    for i in range(0, len(rows), chunk):
        left = a[i:i+chunk]
        select = np.ix_(rows[i:i+chunk], cols)
        squared = np.maximum(0., gx[select])**2
        for k in (0, 1):
            gap = np.maximum(left[:, None, 0, k] - b[None, :, 1, k],
                             b[None, :, 0, k] - left[:, None, 1, k])
            squared += np.maximum(0., gap)**2
        # Leave near-threshold decisions to the original narrow phase.
        near[select] &= ~(squared >= (GAP + FIT)**2)


def _volume_bound(gx, gr, a, b):
    """Resolved volume bound for a near-tangent annulus product.

    Axial overlap is at most -gx. Either external disk separation or
    containment in one of the holes limits the intersection to an outer
    or inner shell of thickness at most -gr. Subdivide by material cell
    and SUM these bounds before using the volume tolerance.
    """
    if gx >= -FIT or gr >= -FIT:
        return 0.
    area = min(math.pi*(a[3]**2-a[2]**2), math.pi*(b[3]**2-b[2]**2),
               math.tau*max(a[3], b[3])*(-gr))
    return (-gx)*area


class ProjectedPair:
    """Whole-interval material and face bounds, in parallel axial frames."""

    def __init__(self, p, q, a, b, centers, patches=(), bands=()):
        self.profiles = p, q
        self.tracks = a, b
        self.shifts = row_offsets(p, a), row_offsets(q, b)
        self.d = centers
        self.error = sum(abs(np.dot(t.axis, s.axis))*t.err_move
                         for s, t in zip(self.profiles, self.tracks))
        self.patches = patches
        self.bands = bands
        self.no_overlap = False
        self.bound = 0.
        self.method = "annular cells"
        self.certified = set()
        self._ends = {}
        self.violation = None

    def material(self):
        one, two = self.profiles
        u, v = self.shifts
        if len(one.cells)*len(two.cells) <= 8 and not self.bands:
            minimum = math.inf
            volume = 0.
            for a in one.cells:
                for b in two.cells:
                    gx, gr = cell_gap(a, b, u, v, self.d, self.error)
                    minimum = min(minimum, cell_distance(gx, gr))
                    volume += _volume_bound(gx, gr, a, b)
            self.bound, self.no_overlap = minimum, volume <= VOLUME
            return
        def split(profile, i):
            levels = sorted({x for band in self.bands for x in band.rims[i]["x_mm"]})
            if not levels:
                return profile.cells
            result = []
            for x0, x1, ri, ro in profile.cells:
                cuts = [x0, *(x for x in levels if x0 < x < x1), x1]
                result.extend((a, b, ri, ro) for a, b in zip(cuts, cuts[1:]))
            return result
        cells = split(one, 0), split(two, 1)
        table = _data(cells[0], u), _data(cells[1], v)
        gx, gr = _separation(*table, self.d, self.error)
        bad = (gx < 0.) & (gr < 0.)
        self.bound = float(np.min(_gaps(gx, gr)))
        if bad.any():
            for band in self.bands:
                p = band.patch
                valid = [_group_cells(profile, ids, rim["x_mm"], rim, rows)
                         for profile, ids, rim, rows in zip(
                             self.profiles, (p.left, p.right), band.rims, cells)]
                if all(valid):
                    bad[np.ix_(*[sorted(s) for s in valid])] = False
                    self.certified.add(p)
                    self.method = "annular cells and continuous tooth phase"
        self.no_overlap = not bad.any() or sum(
            _volume_bound(gx[i, j], gr[i, j], cells[0][i], cells[1][j])
            for i, j in zip(*np.nonzero(bad))) <= VOLUME

    def _delta(self, i, x, j, y):
        """Upper bound on the signed axial difference x_i - y_j."""
        a, b = self.shifts[i], self.shifts[j]
        if i == j:
            return x-y + max(v-w for v, w in zip(a(x), b(y)))
        return x-y - outward(a(x), b(y)) + self.error

    def _radial_cost(self, i, p, q, r, g=GAP):
        """Largest radial distance from a possible close point of p to r."""
        high = min(p.ro, q.ro + g + self.d[1])
        low = max(p.ri, q.ri - g - self.d[1])
        return max(0., high-r, r-low)

    def _axial_cost(self, i, p, q, x, g=GAP):
        high = min(self._delta(i, p.hi, i, x), self._delta(1-i, q.hi, i, x) + g)
        low = min(self._delta(i, x, i, p.lo), self._delta(i, x, 1-i, q.lo) + g)
        return max(0., high, low)

    def _access(self, i, f, work):
        """A direct meridional path to the shared edge must stay on the face."""
        key = i, f.i, work.i
        if key in self._ends:
            return self._ends[key]
        profile = self.profiles[i]
        others = []
        shared = []
        for k, edge in profile.adjacent(f.i):
            if k == work.i:
                shared.append(edge)
            else:
                others.append(edge)
        result = -math.inf
        if (shared and f.kind in ("wall", "end") and work.kind in ("wall", "end")
                and work.kind != f.kind):
            if profile.full_ring(f.i):
                result = math.inf
            elif f.kind == "end" and any(e.geomType() == "CIRCLE" and e.IsClosed() for e in shared):
                radius = .5*(work.ri+work.ro)
                # A slot or second hole can break the radial route.
                result = min((max(0., l-radius, radius-h)
                              for l, h in map(_edge_r, others)), default=math.inf)
            elif f.kind == "wall" and any(e.IsClosed() for e in shared):
                x = work.lo
                result = min((max(0., l-x, x-h) for l, h in
                              (bounds(e)[:, 0] for e in others)), default=math.inf)
            elif f.kind == "wall" and len(shared) == 1 and shared[0].geomType() == "CIRCLE":
                # STEP often cuts a bore at two seams. An arc spanning the
                # full U range has the same axial access as a closed circle.
                # Axial generators do not interrupt a meridian, but a hole,
                # a sloping trim or an unmatched arc must still limit it.
                a, b, _, _ = profile.brep[f.i].uvBounds()
                if abs(shared[0].Length() - abs(b-a)*f.ro) <= TOL:
                    result = math.inf
                    for e in others:
                        l, h = bounds(e)[:, 0]
                        if e.geomType() == "LINE" and abs(h-l-e.Length()) <= TOL:
                            continue
                        result = min(result, max(0., l-work.lo, work.lo-h))
        self._ends[key] = result
        return result

    def _reaches(self, i, p, q, w, z, gx, gr):
        """Both witness points must reach the *same* working region.

        The bounds are in surface arclength. Across a right-angle edge,
        the two lengths add; a Euclidean ball around an infinite support
        cylinder would incorrectly clear a nearby, unrelated shoulder.
        """
        if w.kind != z.kind or w.kind not in ("end", "wall"):
            return False
        direct = p.i == w.i
        g_r = math.sqrt(max(0., GAP*GAP-max(0., gx)**2))
        g_x = math.sqrt(max(0., GAP*GAP-max(0., gr)**2))
        d = self.d[1]
        if w.kind == "wall":
            # A face-to-face overlap must actually exist over this stroke.
            if max(self._delta(i, w.lo, 1-i, z.hi), self._delta(1-i, z.lo, i, w.hi)) > TOL:
                return False
            if direct:
                before = min(self._delta(1-i, z.lo, i, w.lo),
                             self._delta(1-i, z.lo, 1-i, q.lo)+g_x)
                after = min(self._delta(i, w.hi, 1-i, z.hi),
                            self._delta(1-i, q.hi, 1-i, z.hi)+g_x)
                return max(before, after) < EDGE_LIMIT
            if p.kind != "end":
                return False
            length = self._radial_cost(i, p, q, w.ri, g_r)
            extra = max(0., self._delta(i, p.lo, 1-i, z.hi),
                        self._delta(1-i, z.lo, i, p.lo))
        else:
            lo, hi = max(w.ri, z.ri+d), min(w.ro, z.ro-d)
            if lo > hi + TOL:
                return False
            if direct:
                start, end = max(w.ri, q.ri-g_r-d), min(w.ro, q.ro+g_r+d)
                return max(end-hi, lo-start) < EDGE_LIMIT
            if p.kind != "wall":
                return False
            length = self._axial_cost(i, p, q, w.lo, g_x)
            extra = max(0., p.ro-hi, lo-p.ri)
        if length+extra >= EDGE_LIMIT or self._access(i, p, w)+TOL < length:
            return False
        # When walking beyond the common edge on the *work* face ensure
        # that face is a complete annulus without intervening grooves.
        return extra <= TOL or self.profiles[i].full_ring(w.i)

    def _radial_transition(self, patch, near, gx, gr):
        # Only a common axis supports straight meridian lengths.
        if self.d[1] > 1e-9:
            return
        a, b = self.profiles
        for u in sorted(patch.left):
            f = a.faces[u]
            if f.kind not in ("end", "wall"):
                continue
            for v in sorted(patch.right):
                g = b.faces[v]
                if f.kind != g.kind:
                    continue
                if f.kind == "end":
                    self._flat_ends(f, g, near)
                if f.kind == "wall":
                    self._recessed_bore(0, f, g, near)
                    self._recessed_bore(1, g, f, near.T)
                columns = np.unique([v, *(k for k, _ in b.adjacent(v))])
                for i in {u, *(k for k, _ in a.adjacent(u))}:
                    for j in columns[near[i, columns]]:
                        if not near[i, j]:
                            continue
                        p, q = a.faces[i], b.faces[j]
                        dx, dr = gx[i, j], gr[i, j]
                        if (self._reaches(0, p, q, f, g, dx, dr) and
                                self._reaches(1, q, p, g, f, dx, dr)):
                            near[i, j] = False
                if (self.violation is None and len(self.patches) == 1
                        and len(patch.left) == len(patch.right) == 1
                        and not any(t.axis != X or t.uncertain or t.end is not None
                                    or t.angle[0] or t.orbit[0] for t in self.tracks)):
                    self._outside_step(0, f, g, near)
                    self._outside_step(1, g, f, near.T)

    def _outside_step(self, i, work, mate, near):
        """Find an actual point outside a right-angle transition band.

        On an intact annulus a path to the working zone must leave through
        one of the two edges. Clip away the full allowance at the far edge
        and the allowance remaining after reaching the overlap at the near
        edge. Only a finite OCCT face witness can fail the part pair here.
        """
        profile, other = self.profiles[i], self.profiles[1-i]
        a, b = self.tracks[i], self.tracks[1-i]
        for k, _ in profile.adjacent(work.i):
            face = profile.faces[k]
            if (not near[k, mate.i] or face.kind not in ("end", "wall")
                    or face.kind == work.kind or not profile.full_ring(k)):
                continue
            start = (work.lo, face.ri) if face.kind == "wall" else (face.lo, work.ri)
            far = max(((face.lo, face.ri), (face.hi, face.ro)), key=lambda p: math.dist(start, p))
            surface = LineString((start, far))
            if surface.length < EDGE_LIMIT:
                continue
            for u in (0, 1) if a.move[0] != a.move[2] or b.move[0] != b.move[2] else (0,):
                shift = a.move[2*u] - b.move[2*u]
                land = LineString(((mate.lo-shift, mate.ri), (mate.hi-shift, mate.ro)))
                # Project onto the other work face's enclosing station
                # interval. Ignoring the normal gap gives a *lower* bound.
                p = (start[0], mate.ri) if work.kind == "wall" else (mate.lo-shift, start[1])
                extra = land.distance(Point(p))
                if extra <= FIT:
                    continue
                begin, end = max(FIT, EDGE_LIMIT+TOL-extra), surface.length-EDGE_LIMIT-TOL
                if begin > end:
                    continue
                exposed = substring(surface, begin, end)
                if exposed.distance(land) >= MIN_GAP:
                    continue
                x, r = exposed.coords[0]
                probe = cq.Vertex.makeVertex(x+shift, r, 0.)
                d, _, q = nearest(probe, other.brep[mate.i])
                if d < MIN_GAP:
                    self._label(i, np.array((x, r, 0.)), q, u=u,
                                surface_exit_lower_mm=min(begin+extra, surface.length-begin),
                                method="finite annular edge outside transition")
                    return

    def _label(self, i, point, other, t=0., u=0., gap=None, **details):
        one, two = self.profiles[i], self.profiles[1-i]
        def world(profile, tr, xyz):
            m = tr.matrix(t, u) @ np.linalg.inv(profile.transform)
            return m[:3, :3] @ xyz + m[:3, 3]
        p = world(one, self.tracks[i], point)
        q = world(two, self.tracks[1-i], other)
        d = math.dist(p, q)
        if d < MIN_GAP and (self.violation is None or d < self.violation["gap_mm"]):
            self.violation = dict(t=t, progress=u, slack=[0., 0.], gap_mm=d,
                                  point=q if i else p, other_point=p if i else q, **details)

    def _recessed_bore(self, i, wall, mate, near):
        """A transverse port cut into a verified journal is not a projecting solid.

        Only discard the local bore/interior-ring comparison. The journal,
        ends, other edges, third parts and the penetration test stay active.
        """
        profile, opposite = self.profiles[i], self.profiles[1-i]
        if wall.ro > mate.ri + TOL or not opposite.full_ring(mate.i):
            return
        for j, _ in profile.adjacent(wall.i):
            f = profile.faces[j]
            if (not near[j, mate.i] or f.kind != "other" or f.ro > wall.ro + TOL
                    or profile.brep[j].geomType() != "CYLINDER"):
                continue
            axis = BRepAdaptor_Surface(profile.brep[j].wrapped).Cylinder().Axis()
            if abs(axis.Direction().X()) > TOL:
                continue
            if max(self._delta(i, f.hi, 1-i, mate.hi),
                   self._delta(1-i, mate.lo, i, f.lo)) > TOL:
                continue
            # Other rims must be recessed clear of this ring. Never construct
            # a clearance witness by projecting through the journal material.
            limit = mate.ri - MIN_GAP - self.d[1]
            if all(k == wall.i or min(profile.faces[k].ro, _edge_r(edge)[1]) <= limit
                   for k, edge in profile.adjacent(j)):
                near[j, mate.i] = False

    def _flat_ends(self, f, g, near):
        """A straight wall receding from an end can approach the other
        member no closer than its edge on that end. At the closest pair
        both witnesses therefore lie on the registered finite ends. Their
        lateral distance to the opposite end is bounded by the pair gap,
        even if the outlines differ or the plates rotate relative to one
        another. Other faces and material penetration still need checking.
        """
        if any(t.uncertain or t.end is not None or t.axis != X for t in self.tracks):
            return
        a, b = self.profiles
        if a.axis != X or b.axis != X:
            return

        def sides(p, cap, sign):
            memo = p.__dict__.setdefault("_end_sides", {})
            key = cap.i, sign
            if key in memo:
                return memo[key]
            ids = [cap.i]
            for k, e in p.adjacent(cap.i):
                h = p.faces[k]
                if (h.kind not in ("wall", "side") or h.lo >= h.hi
                        or abs((h.hi if sign > 0 else h.lo)-cap.lo) > TOL
                        or e.geomType() not in ("LINE", "CIRCLE")):
                    continue
                # Rectangular generator strip or entire cylinder. Reject
                # slots, clipped teeth and partial shared edges.
                edges = p.brep[k].Edges()
                if len(edges) not in (3, 4):
                    continue
                cross = []
                for edge in edges:
                    dx = abs(edge.endPoint().x - edge.startPoint().x)
                    if edge.geomType() == "LINE" and dx > TOL and abs(dx-edge.Length()) <= TOL:
                        continue
                    cross.append(edge)
                if (len(cross) != 2 or not any(e.isSame(z) for z in cross)
                        or any(z.geomType() != e.geomType() or np.ptp(bounds(z)[:, 0]) > TOL
                               for z in cross)
                        or abs((h.hi-h.lo)*e.Length()-p.brep[k].Area()) > 1e-7):
                    continue
                ids.append(k)
            memo[key] = ids
            return ids

        for sign, sep in ((1, self._delta(0, f.lo, 1, g.lo)),
                          (-1, self._delta(1, g.lo, 0, f.lo))):
            if sep <= TOL:
                near[np.ix_(sides(a, f, sign), sides(b, g, -sign))] = False

    def _prism_ends(self, i, ids, other, near, common=False):
        """An end point close to a *disjoint* extruded profile must reach
        the opposing projection by first exiting through a boundary edge.
        Only accept that argument if every possible exit is an actual work
        edge within reach of the common axial contact interval.
        """
        profile, mate = self.profiles[i], self.profiles[1-i]
        groups = defaultdict(set)
        for ix in ids:
            f = profile.faces[ix]
            for k, edge in profile.adjacent(ix):
                if profile.faces[k].kind == "end":
                    groups[k].add(ix)
        good = []
        if not groups or not other:
            return good
        start = max(mate.faces[j].lo for j in other)
        finish = min(mate.faces[j].hi for j in other)
        for k, edges in groups.items():
            p = profile.faces[k]
            if not common and (self._delta(i, p.lo, 1-i, finish) > TOL
                               or self._delta(1-i, start, i, p.lo) > TOL):
                continue
            if any(profile.faces[j].lo > p.lo+TOL or profile.faces[j].hi < p.lo-TOL
                   for j in edges):
                continue
            # No unapproved exit into a nearby hole, lug or second band.
            if any(j not in ids and near[j].any() for j, _ in profile.adjacent(k)):
                continue
            good.append(k)
        return good

    def _prism_transition(self, patch, near, raw, band=None):
        ii, jj = sorted(patch.left), sorted(patch.right)
        common = False
        if (band is not None and self.no_overlap and patch in self.certified
                and all(t.axis == X and t.end is None and not t.uncertain for t in self.tracks)):
            # Keep only verified straight teeth with a common working depth
            # along the full stroke. A near point beyond that depth can be
            # displaced axially by at most its actual gap (< EDGE_LIMIT).
            spans = []
            for profile, ids, rim in zip(self.profiles, (ii, jj), band.rims):
                faces = [profile.faces[k] for k in ids]
                if any(f.kind not in ("wall", "side") for f in faces):
                    break
                lo = max(rim["x_mm"][0], max(f.lo for f in faces))
                hi = min(rim["x_mm"][1], min(f.hi for f in faces))
                if lo >= hi or any(f.lo < lo-TOL or f.hi > hi+TOL for f in faces):
                    break
                spans.append((lo, hi))
            common = len(spans) == 2 and all(
                self._delta(i, spans[i][0], 1-i, spans[1-i][1]) < -TOL for i in (0, 1))
        extra_a = self._prism_ends(0, ii, jj, raw, common)
        extra_b = self._prism_ends(1, jj, ii, raw.T, common)
        if extra_a or extra_b:
            near[np.ix_(ii+extra_a, jj+extra_b)] = False

    def _finite_teeth(self, band, near, raw):
        """Trim the permission even when a CAD wall continues past the rim.

        A face merged with a cylindrical pilot cannot exempt another contact
        in that pilot. Either the face itself or the opposite side must be
        entirely inside this rim's measured axial support. Otherwise the
        unresolved finite product remains in the B-rep narrow phase.
        """
        patch = band.patch
        ids = sorted(patch.left), sorted(patch.right)
        eligible = []
        for i in (0, 1):
            x0, x1 = band.rims[i]["x_mm"]
            p = self.profiles[i]
            valid = []
            for k in ids[i]:
                f = p.faces[k]
                if f.lo >= x0-TOL and f.hi <= x1+TOL:
                    valid.append(k)
                    continue
                q = self.profiles[1-i]
                if (f.kind == "wall" and p.full_ring(k)
                        and all(self._delta(i, x0, 1-i, q.faces[j].lo) <= TOL
                                and self._delta(1-i, q.faces[j].hi, i, x1) <= TOL
                                for j in ids[1-i])):
                    valid.append(k)
            eligible.append(valid)
        left, right = eligible
        if not left or not right:
            return
        near[np.ix_(left, right)] = False
        if eligible[0] == ids[0] and eligible[1] == ids[1]:
            self._prism_transition(patch, near, raw, band)

    def circular_shadow(self, near):
        """Distance from a finite opposed face to a complete swept ring.

        The shadow is a superset even for a port interrupted by holes.
        This recovers the correlation between R and X on an oblique wall
        without periodic samples. No access to the contact mask is needed.
        """
        if self.d[1] > TOL or any(t.move != REST or t.end is not None for t in self.tracks):
            return
        if not near.any() or np.count_nonzero(near) > 192:
            return
        for side in (0, 1):
            p, q = self.profiles[side], self.profiles[1-side]
            local = near.T if side else near
            for i in np.flatnonzero(local.any(1)):
                f = p.faces[i]
                if f.kind not in ("wall", "end"):
                    continue
                if f.kind == "wall":
                    if f.ro <= 0 or f.hi <= f.lo:
                        continue
                    tube = cq.Solid.makeCylinder(f.ro, f.hi-f.lo, (f.lo, 0., 0.), X)
                    swept = next(e for e in tube.Faces() if e.geomType() == "CYLINDER")
                    extra = f.ro-f.ri
                else:
                    if f.ro-f.ri <= TOL:
                        continue
                    c = cq.Vector(f.lo, 0, 0)
                    outer = cq.Wire.makeCircle(f.ro, c, cq.Vector(*X))
                    holes = ([cq.Wire.makeCircle(f.ri, c, cq.Vector(*X))]
                             if f.ri > TOL else [])
                    swept = cq.Face.makeFromWires(outer, holes)
                    extra = 0.
                for j in np.flatnonzero(local[i]):
                    if nearest(swept, q.brep[j])[0] >= MIN_GAP+extra+self.d[1]:
                        local[i, j] = False

    def near_faces(self):
        profiles = self.profiles
        data = [_data([f.cell for f in p.faces], shift)
                for p, shift in zip(profiles, self.shifts)]
        rows, cols = (len(p.faces) for p in profiles)
        if rows*cols > 8_000_000:
            if self.patches:
                raise ValueError("local face product too large for a certified separation")
            # Ordinary products only need the mask, not all the signed
            # separations used by the local transition proofs.
            near = np.empty((rows, cols), dtype=bool)
            step = max(1, 1_000_000 // cols)
            for i in range(0, rows, step):
                block = tuple(x[i:i+step] for x in data[0])
                near[i:i+step] = _gaps(*_separation(block, data[1], self.d, self.error)) < MIN_GAP
            return near
        gx, gr = _separation(*data, self.d, self.error)
        raw = _gaps(gx, gr) < MIN_GAP
        # A face may be discarded only if every strip clears its mate.
        # Keep the original face indices and whole-face transition bounds.
        for i, profile in enumerate(profiles):
            mask = raw.T if i else raw
            for f in profile.faces:
                if f.strips and mask[f.i].any():
                    ids = np.flatnonzero(mask[f.i])
                    other = tuple(a[ids] for a in data[1-i])
                    parts = _data(f.strips, self.shifts[i])
                    gap = _gaps(*_separation(parts, other, self.d, self.error))
                    mask[f.i, ids] = (gap < MIN_GAP).any(axis=0)
        near = raw.copy() if self.bands or self.patches else raw
        prisms = {band.patch: band for band in self.bands}
        for patch in self.patches:
            if patch in prisms:
                self._finite_teeth(prisms[patch], near, raw)
                continue
            ii, jj = sorted(patch.left), sorted(patch.right)
            near[np.ix_(ii, jj)] = False
            if patch.kind == "park_contact":
                self._prism_transition(patch, near, raw)
            else:
                self._radial_transition(patch, near, gx, gr)
        _axial_shadow(profiles, self.tracks, near, gx)
        # The raw 'bound' may be the small specialized working clearance.
        # Do not report it as the ordinary minimum of unrelated patches.
        return near



def _guide_end_opening(pair, side, hole, mates):
    """A hole beside the sliding land may approach its end, never cut across it."""
    other = 1-side
    for k in mates:
        land = pair.profiles[other].faces[k]
        if land.kind != "wall" or min(pair._delta(side, hole.hi, other, land.lo),
                                      pair._delta(other, land.hi, side, hole.lo)) >= ASSEMBLY/2:
            return False
    return True


class StationBands:
    """Finite neighbour strips for one verified interface at a time.

    Only face products left by the broad phase are considered. A neighbouring
    face must share an edge or a split guide corner with the work face.
    Distances to that boundary and along the working land add. An unrelated
    feature on either part always stays in the ordinary distance product.
    """

    def __init__(self, pair, near):
        self.pair = pair
        self.ordinary = near.copy()
        self.products = []
        self.rims = {b.patch: b.rims for b in pair.bands}
        corners = [None, None]
        for patch in pair.patches:
            sides = []
            groups = patch.left, patch.right
            for i, (profile, ids) in enumerate(zip(pair.profiles, groups)):
                side = defaultdict(list)
                for k in sorted(ids):
                    side[k].append((k, None))
                    for j, edge in profile.adjacent(k):
                        if j in ids:
                            continue
                        # Keep bearing drills and oil crossings under their
                        # dedicated checks. Only an external guide-end rim
                        # can use the finite strip at the piston edge.
                        if (profile.faces[k].kind == "wall" and profile.faces[j].kind == "other"
                                and profile.brep[j].geomType() == "CYLINDER"):
                            if patch.kind != "prismatic" or not _guide_end_opening(
                                    pair, i, profile.faces[j], groups[1-i]):
                                continue
                        side[j].append((k, edge))
                    if patch.kind == "prismatic" and profile.faces[k].kind == "side":
                        # STEP can split a corner into faces sharing only a
                        # topological vertex. Never join by coordinate proximity.
                        if corners[i] is None:
                            corners[i] = defaultdict(list)
                            for j in np.flatnonzero(near.any(axis=1-i)):
                                for v in profile.brep[j].Vertices():
                                    corners[i][v].append(j)
                        direct = {j for j, _ in profile.adjacent(k)}
                        for v in profile.brep[k].Vertices():
                            for j in corners[i].get(v, ()):
                                if j not in ids and j not in direct:
                                    side[j].append((k, v))
                sides.append(side)
            ii, jj = map(lambda side: np.asarray(sorted(side), dtype=int), sides)
            hit = near[np.ix_(ii, jj)]
            if hit.any():
                self.ordinary[np.ix_(ii, jj)] = False
                self.products.append((patch, [
                    {j: Boundary(entries) for j, entries in side.items()
                     if table[j].any()} for side, table in zip(sides, (near, near.T))]))
        self.local = near & ~self.ordinary

    @staticmethod
    def _contacts(boundary, point, frame, inverse, radius):
        x = inverse[:3,:3] @ point + inverse[:3,3]
        for k, foot in boundary.around(x, radius):
            length = np.linalg.norm(frame[:3,:3] @ (x-foot))
            if length < EDGE_LIMIT:
                yield k, foot, length

    def _within(self, patch, side, work, mate, frames, inverse):
        """Remaining strip length after reaching the shared finite edge."""
        i, j = side, 1-side
        k, x, length = work
        l = mate[0]
        a, b = self.pair.profiles[i], self.pair.profiles[j]
        f, g = a.faces[k], b.faces[l]
        ma, mb = frames[i], frames[j]
        # Measure the part of the working face which actually overlaps its
        # partner. Axial shifts and deformation belong to the SAME station.
        p = ma[:3, :3] @ x + ma[:3, 3]
        y = inverse[j][:3,:3] @ p + inverse[j][:3,3]
        if patch.kind in ("mesh", "spline", "park_contact") or f.kind == g.kind == "wall":
            lo, hi = (f.lo, g.lo), (f.hi, g.hi)
            if patch in self.rims:
                rims = self.rims[patch]
                lo = max(lo[0], rims[i]["x_mm"][0]), max(lo[1], rims[j]["x_mm"][0])
                hi = min(hi[0], rims[i]["x_mm"][1]), min(hi[1], rims[j]["x_mm"][1])
            scale = np.linalg.norm(ma[:3, 0]), np.linalg.norm(mb[:3, 0])
            left = max((lo[0]-x[0])*scale[0], (lo[1]-y[0])*scale[1])
            right = min((hi[0]-x[0])*scale[0], (hi[1]-y[0])*scale[1])
            if left > right + FIT/2:
                return False
            extra = max(0., left, -right)
        elif f.kind == g.kind == "end" and self.pair.d[1] <= FIT/2 and b.full_ring(l):
            r = math.hypot(*y[1:])
            extra = max(0., g.ri-r, r-g.ro)
        else:
            # Project the point to the actual finite opposite land, ignoring
            # only its normal clearance. This also handles off-axis guides.
            q = project(b, l, y)
            vec = mb[:3, :3] @ (q-y)
            normal = np.asarray(b.brep[l].normalAt(cq.Vector(*q)).toTuple())
            axis = np.linalg.solve(mb[:3, :3].T, normal)
            extra = np.linalg.norm(np.cross(vec, axis)) / np.linalg.norm(axis)
        return length + extra < EDGE_LIMIT

    def _allowed(self, i, j, p, q, frames, inverse, radii):
        for patch, (left, right) in self.products:
            if i not in left or j not in right:
                continue
            first = self._contacts(left[i], p, frames[0], inverse[0], radii[0])
            second = None
            for f in first:
                if second is None:
                    second = list(self._contacts(right[j], q, frames[1], inverse[1], radii[1]))
                for g in second:
                    if (self._within(patch, 0, f, g, frames, inverse)
                            and self._within(patch, 1, g, f, frames, inverse)):
                        return True
        return False

    def outside(self, station):
        """Only original work edges can exempt an original pair of faces."""
        if not self.products:
            return None
        frames = station.frames
        inverse = [np.linalg.inv(m) for m in frames]
        radii = [(EDGE_LIMIT + TOL)*np.linalg.norm(m[:3,:3], 2) for m in inverse]
        for i, j, d, p, q in station.local(self.local):
            if not self._allowed(i, j, p, q, frames, inverse, radii):
                return dict(face_indices=[int(i), int(j)], point=p, other_point=q, gap_mm=d)
        return None
