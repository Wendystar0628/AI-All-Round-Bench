"""Connectivity on both sides of every polar or axial cut.

Nodes are actual connected pieces of a plane, or connected angular spans
through one axial layer.  A union sweep in each direction restricts the
area to material connected to a loaded region on *both* sides.  Thus a
large dead rim joined only at one end cannot increase the section modulus.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from math import hypot, tau
import numpy as np
from shapely.geometry import Point
import cadquery as cq
from common.geometry import nearest

from .stress_geometry import Profile, Sector, distinct, _boolean, EPS, CHORD, turn_radii


@dataclass
class Piece:
    index: int
    layer: int
    p: Profile
    span: Sector | None = None


@dataclass
class Band:
    a: float
    b: float
    nodes: list
    # Within-band axial links and links back to the preceding band.
    across: list
    back: list


def _adjacent(a, b):
    if min(a.rmax, b.rmax) - max(a.rmin, b.rmin) <= EPS:
        return False
    if not a.branches and not b.branches:
        return True
    # Only positive-area overlap connects the interiors of adjacent layers.
    # A common tangent, an isolated edge, and two near misses do not.
    try:
        poly = a.polygon.intersection(b.polygon)
        if poly.area>1e-5 and not poly.buffer(-CHORD).is_empty:
            return True
        if a.polygon.distance(b.polygon)>2*CHORD:
            return False
    except (ValueError,RuntimeError):
        pass
    # Small loops and exact tangencies can collapse a chord polygon.
    # Recheck the finite analytic faces in a single common plane.
    dx = b.face.Center().x-a.face.Center().x
    return _boolean(a.face.translate((dx,0,0)),b.face).Area()>1e-7


def _touch(r, left, right):
    if not left or not right:
        return []
    # Ordered angular windows with the periodic seam made explicit.
    def intervals(nodes):
        result = []
        for u in nodes:
            a, b = u.span.angles(r)
            length = b - a
            if length < 1e-10:
                continue
            a %= tau
            end = a + length
            result.append((a, min(tau, end), u.index))
            if end > tau:
                result.append((0., end-tau, u.index))
        result.sort()
        return result
    x, y = intervals(left), intervals(right)
    out = []
    i = j = 0
    while i < len(x) and j < len(y):
        a, b, k = x[i]
        c, d, m = y[j]
        if min(b,d)-max(a,c) > 1e-9:
            out.append((k, m))
        if b < d:
            i += 1
        else:
            j += 1
    return out


def _gap(a, b, c, d):
    return max(0., a-d, c-b)


def _angle_distance(t, s, r):
    a, b = s.angles(r)
    t += round(((a+b)/2-t)/tau) * tau
    return max(0., a-t, t-b)


class Network:
    def __init__(self, model, radial):
        self.model = model
        self.radial = radial
        self.count = 0
        self.bands = self._radial() if radial else self._axial()
        self.nontrivial = any(len(b.nodes) > 1 or (i and not b.back and b.nodes
                                  and self.bands[i-1].nodes)
                              for i, b in enumerate(self.bands))
        self._hits = {}
        # The fixed material partition survives changes of torque and phase.
        self.metrics = {}
        self._plan = None

    def _add(self, i, p, s=None):
        u = Piece(self.count, i, p, s)
        self.count += 1
        return u

    def _axial(self):
        result, prev = [], []
        saved = getattr(self.model, "_layer_links", {})
        links = {}
        def joined(a, b):
            key = a, b
            value = saved.get(key)
            if value is None:
                value = _adjacent(a, b)
            links[key] = value
            return value
        for i, L in enumerate(self.model.layers):
            nodes = [self._add(i, p) for p in L.pieces]
            back = [(u.index, v.index) for u in prev for v in nodes if joined(u.p, v.p)]
            result.append(Band(L.a, L.b, nodes, [], back))
            prev = nodes
        self.model._layer_links = links
        return result

    def _radial(self):
        result = []
        # A profile can recur at many load sites. Cache only by the actual profile and cut.
        saved = getattr(self.model, "_sector_cuts", {})
        cuts = {}
        # Reuse relative links only for identical profiles and radii.
        old_links = getattr(self.model, "_sector_links", {})
        links = {}
        def touch(r, left, right, left_key, right_key):
            if not left or not right:
                return ()
            if not self.model._vary or len(left)+len(right) < 4:
                return _touch(r, left, right)
            key = r, left_key, right_key
            x, y = left[0].index, right[0].index
            edges = old_links.get(key)
            if edges is None:
                edges = tuple((i-x, j-y) for i,j in _touch(r,left,right))
            links[key] = edges
            return ((x+i,y+j) for i,j in edges)
        events = [0.]
        for L in self.model.layers:
            coeffs = turn_radii(self.model,L)
            if coeffs is None:
                events.extend(r for p in L.pieces for r in p.events)
            else:
                base,slope = coeffs
                events.extend([*base, *(base+slope*(L.b-L.a))])
        radii = distinct(r for r in events if r >= 0)
        prev = {}
        prev_mid = None
        for a, b in zip(radii, radii[1:]):
            mid = (a+b)/2
            nodes, back, across = [], [], []
            this = {}
            last = []
            last_key = None
            for i, L in enumerate(self.model.layers):
                row = []
                row_key = tuple(L.pieces), mid
                taper = getattr(L,"turn_coeffs",None) is not None
                lo,hi = L.cylinder_span(mid)
                for p in L.pieces:
                    if hi-lo <= EPS or (not taper and not p.rmin < mid < p.rmax):
                        continue
                    key = (p, mid)
                    spans = saved.get(key)
                    if spans is None:
                        spans = [Sector()] if taper else p.sectors(mid)
                    cuts[key] = spans
                    new = [self._add(i, p, k) for k in spans]
                    if new:
                        this[p] = new
                        back.extend(touch(a,prev.get(p),new,(p,prev_mid),key))
                        row.extend(new)
                if lo <= L.a+EPS:
                    across.extend(touch(mid,last,row,last_key,row_key))
                last, last_key = (row if hi >= L.b-EPS else []), row_key
                nodes.extend(row)
            result.append(Band(a, b, nodes, across, back))
            prev = this
            prev_mid = mid
        self.model._sector_cuts = cuts
        self.model._sector_links = links
        return result

    def _where(self, load):
        key = load.geometry_key
        if key in self._hits:
            return self._hits[key]
        out = []
        best, closest = float("inf"), []
        # Where the actual resultant lies on a void centreline (a journal,
        # bored screw hole or a pin), use its closest material boundary.
        yz = load.yz
        for band in self.bands:
            a, b = band.a, band.b
            q0, q1 = load.r if self.radial else load.x
            gap = _gap(a,b,q0,q1)
            if gap > max(EPS, best):
                continue
            r = min(b, max(a, (max(q0,a)+min(q1,b))/2))
            local_best, here = float("inf"), []
            for v in band.nodes:
                p = v.p
                if self.radial:
                    L = self.model.layers[v.layer]
                    dx = _gap(*L.cylinder_span(r), *load.x)
                    angle = 0. if load.ring else _angle_distance(load.angle, v.span, r)
                    distance = hypot(dx, angle*r)
                elif load.ring:
                    distance = _gap(*load.r, p.rmin, p.rmax)
                elif not p.branches:
                    distance = _gap(*load.r, p.rmin, p.rmax)
                else:
                    try:
                        distance = p.polygon.distance(Point(*yz))
                    except (ValueError,RuntimeError):
                        distance = nearest(p.face,cq.Vertex.makeVertex(p.face.Center().x,*yz))[0]
                if distance < local_best - EPS:
                    local_best, here = distance, [v.index]
                elif distance <= local_best + EPS:
                    here.append(v.index)
            if gap <= EPS and (local_best <= CHORD*2 or load.distributed):
                out.extend(here)
            dist = hypot(local_best, gap)
            if dist < best - EPS:
                best, closest = dist, here
            elif dist <= best + EPS:
                closest.extend(here)
        where = tuple(sorted(set(out or closest)))
        if len(self._hits) < 2048:
            self._hits[key] = where
        return where

    def _sweep(self, marks, reverse):
        parent, rank = list(range(self.count)), [1]*self.count
        flags = list(marks)
        result = [0]*self.count
        def find(i):
            while parent[i] != i:
                parent[i] = parent[parent[i]]
                i = parent[i]
            return i
        def join(i,j):
            a, b = find(i), find(j)
            if a != b:
                if rank[a] < rank[b]:
                    a, b = b, a
                parent[b] = a
                rank[a] += rank[b]
                flags[a] |= flags[b]
        ids = range(len(self.bands))
        for k in reversed(ids) if reverse else ids:
            band = self.bands[k]
            for i, j in band.across:
                join(i,j)
            edge = k+1 if reverse else k
            if edge < len(self.bands):
                for i, j in self.bands[edge].back:
                    join(i,j)
            for v in band.nodes:
                result[v.index] = flags[find(v.index)]
        return result

    def effective(self, loads):
        """Reuse connectivity only. Applied moments and forces remain live."""
        intervals = tuple(w.r if self.radial else w.x for w in loads)
        hits = tuple(self._where(w) for w in loads) if self.nontrivial else ()
        key = intervals, hits
        if self._plan is None or self._plan[0] != key:
            self._plan = key, tuple(self._effective(intervals, hits))
        yield from self._plan[1]

    def _effective(self, intervals, hits):
        levels = distinct(t for pair in intervals for t in pair)
        if not levels:
            return
        qmin, qmax = levels[0], levels[-1]
        if self.nontrivial:
            if hits != getattr(self, "_last_hits", None):
                marks = [0] * self.count
                for i, indices in enumerate(hits):
                    for j in indices:
                        marks[j] |= 1 << i
                self._sides = self._sweep(marks, False), self._sweep(marks, True)
                self._last_hits = hits
            left, right = self._sides
        bands = list(self.bands)
        if not bands:
            bands = [Band(qmin,qmax,[],[],[])]
        if bands[0].a > qmin+EPS:
            bands.insert(0, Band(qmin, bands[0].a, [], [], []))
        if bands[-1].b < qmax-EPS:
            bands.append(Band(bands[-1].b, qmax, [], [], []))
        for band in bands:
            lo, hi = max(band.a, qmin), min(band.b, qmax)
            # A load site and its material edge can differ by the last
            # digits of a STEP export. This does not create a hollow gap.
            if hi-lo <= EPS or (not band.nodes and hi-lo < CHORD):
                continue
            cuts = [lo] + [q for q in levels if lo+EPS < q < hi-EPS] + [hi]
            for a,b in zip(cuts, cuts[1:]):
                nodes = band.nodes
                if self.nontrivial and nodes:
                    u, v = 0, 0
                    for i, (s,t) in enumerate(intervals):
                        if s <= a+EPS:
                            u |= 1 << i
                        if t >= b-EPS:
                            v |= 1 << i
                    selected = [p for p in nodes if left[p.index] & u and right[p.index] & v]
                    if len(selected) != len(nodes):
                        nodes = selected
                yield a,b,nodes,band
