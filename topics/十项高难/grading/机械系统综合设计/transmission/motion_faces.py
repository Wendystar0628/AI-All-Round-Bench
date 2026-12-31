"""Indexed finite B-rep distance queries. A tile is geometry, never a permission."""
from __future__ import annotations

import math
from collections import defaultdict

import cadquery as cq
import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Curve2d, BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Line
from OCP.BRepAlgoAPI import BRepAlgoAPI_Splitter
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeFace
from OCP.TopTools import TopTools_ListOfShape
from OCP.gp import gp_Dir, gp_Pln, gp_Pnt
from shapely import STRtree, box

from common.geometry import bounds, nearest
from common.resolution import FIT
from .motion_profile import MIN_GAP, TOL


# Cuts are made on the original trimmed geometry, never on a display mesh.
_MAX_EDGES = 16


def _cuts(boxes):
    """Prefer balanced splits in clear intervals between edge extrema."""
    candidates = []
    for axis in range(3):
        low, high = boxes[:, 0, axis], boxes[:, 1, axis]
        marks = np.unique(boxes[:, :, axis])
        mid = (marks[1:] + marks[:-1]) * .5
        mid = mid[np.diff(marks) > FIT]
        if not mid.size:
            continue
        below = np.searchsorted(np.sort(high), mid)
        above = len(low) - np.searchsorted(np.sort(low), mid)
        score = np.minimum(below, above)
        for n in np.argsort(-score, kind="stable")[:3]:
            if score[n]:
                candidates.append((int(score[n]), axis, float(mid[n])))
    return sorted(candidates, reverse=True)


def _split(face, boxes):
    lo, hi = boxes[:, 0].min(0), boxes[:, 1].max(0)
    span = float(np.linalg.norm(hi-lo)) + 1.
    args = TopTools_ListOfShape()
    args.Append(face.wrapped)
    for _, axis, position in _cuts(boxes):
        center = (lo + hi) * .5
        center[axis] = position
        plane = gp_Pln(gp_Pnt(*center), gp_Dir(*np.eye(3)[axis]))
        tools = TopTools_ListOfShape()
        tools.Append(BRepBuilderAPI_MakeFace(plane, -span, span, -span, span).Face())
        op = BRepAlgoAPI_Splitter()
        op.SetRunParallel(False)
        op.SetNonDestructive(True)
        op.SetArguments(args)
        op.SetTools(tools)
        op.Build()
        if not op.IsDone():
            continue
        children = cq.Shape.cast(op.Shape()).Faces()
        if len(children) > 1 and all(len(c.Edges()) < len(boxes) for c in children):
            return children
    raise ValueError("could not partition the trimmed clearance surface")


def _cylinder_strips(face, edges):
    """Exact UV rectangles for collars pierced by axial slots.

    Sweep the angular endpoints of horizontal trims. Between events, the
    axial material intervals are the even/odd fill of those trims. Keeping
    each angular cell separate prevents a full-width bounding box on a rim.
    Other trim curves use the same spatial partition as general surfaces.
    """
    events = []
    for edge in edges:
        c = BRepAdaptor_Curve2d(edge.wrapped, face.wrapped)
        if c.GetType() != GeomAbs_Line:
            return
        u, v = c.Value(c.FirstParameter()).Coord()
        w, z = c.Value(c.LastParameter()).Coord()
        if abs(u-w) <= TOL:
            continue
        if abs(v-z) > TOL:
            return
        events.extend(((min(u,w), v, True), (max(u,w), v, False)))
    if not events:
        return
    cyl = BRepAdaptor_Surface(face.wrapped).Cylinder()
    active, pieces = set(), []
    last = min(events)[0]
    for u, v, entering in sorted(events):
        if u-last > TOL:
            levels = sorted(active)
            if len(levels) % 2:
                return
            for lo, hi in zip(levels[::2], levels[1::2]):
                if hi-lo <= TOL:
                    return
                patch = BRepBuilderAPI_MakeFace(cyl, last, u, lo, hi)
                if not patch.IsDone():
                    return
                pieces.append(cq.Face(patch.Face()))
        if entering == (v in active):
            return
        active.symmetric_difference_update((v,))
        last = u
    if not active and pieces:
        return pieces


def _tiles(face):
    todo, result = [face], []
    while todo:
        f = todo.pop()
        edges = f.Edges()
        if len(edges) <= _MAX_EDGES:
            result.append(f)
        else:
            if f.geomType() == "CYLINDER":
                cells = _cylinder_strips(f, edges)
                if cells:
                    result.extend(cells)
                    continue
            todo.extend(_split(f, np.array([bounds(e) for e in edges])))
    if len(result) > 1 and not math.isclose(math.fsum(t.Area() for t in result),
                                             face.Area(), rel_tol=1.e-6, abs_tol=FIT**2):
        raise ValueError("clearance surface partition changed the material area")
    return [(f, bounds(f)) for f in result]


def _pieces(profile, index):
    # Profiles, including their topology, are owned by one scene in one worker.
    cache = profile.__dict__.setdefault("_distance_tiles", {})
    if index not in cache:
        cache[index] = _tiles(profile.brep[index])
    return cache[index]


def _gaps(a, b):
    return np.linalg.norm(np.maximum(0., np.maximum(
        a[..., 0, :] - b[..., 1, :], b[..., 0, :] - a[..., 1, :])), axis=-1)


def _windows(boxes, extra=0.):
    return box(boxes[:, 0, 1]-extra, boxes[:, 0, 2]-extra,
               boxes[:, 1, 1]+extra, boxes[:, 1, 2]+extra)


class Boundary:
    """A work face itself or the finite edges/vertices incident on it."""

    def __init__(self, works):
        self.works = works
        self.boxes = None
        if works[0][1] is not None:
            self.boxes = np.array([bounds(e) for _, e in works])
            self.tree = STRtree(_windows(self.boxes)) if len(works) > 8 else None

    def around(self, x, radius):
        if self.boxes is None:
            yield self.works[0][0], x
            return
        indices = (self.tree.query(box(x[1]-radius, x[2]-radius, x[1]+radius, x[2]+radius))
                   if self.tree is not None else range(len(self.works)))
        probe = None
        for idx in indices:
            lo, hi = self.boxes[idx]
            if np.any(x < lo-radius) or np.any(x > hi+radius):
                continue
            k, edge = self.works[idx]
            if isinstance(edge, cq.Vertex):
                yield k, np.asarray(edge.toTuple())
            else:
                if probe is None:
                    probe = cq.Vertex.makeVertex(*x)
                yield k, nearest(probe, edge)[2]


def project(profile, index, point):
    """Project onto a finite land. Artificial cuts confer no working rights."""
    pieces = _pieces(profile, index)
    vertex = cq.Vertex.makeVertex(*point)
    if len(pieces) == 1:
        return nearest(vertex, pieces[0][0])[2]
    lower = _gaps(np.stack([point, point]), np.asarray([b for _, b in pieces]))
    best = math.inf
    for i in np.argsort(lower):
        if lower[i] >= best:
            break
        d, _, q = nearest(vertex, pieces[i][0])
        if d < best:
            best, foot = d, q
    return foot


def _span(face, kind):
    """Certify a finite cross section times an X interval, irrespective of tooth shape."""
    if kind == "end":
        x = BRepAdaptor_Surface(face.wrapped).Plane().Location().X()
        return x, x
    if kind not in ("side", "wall"):
        return None
    # The profile established an axial plane, cylinder or extrusion. Every
    # trim must be a generator or lie in one of two transverse end planes.
    levels = []
    for edge in face.Edges():
        lo, hi = bounds(edge)
        if hi[0]-lo[0] <= TOL:
            levels.append(lo[0])
        elif edge.geomType() != "LINE" or np.max(hi[1:]-lo[1:]) > TOL:
            return None
    if not levels:
        return None
    a, b = min(levels), max(levels)
    if b-a <= TOL or any(a+TOL < level < b-TOL for level in levels):
        return None
    return a, b


class _Side:
    def __init__(self, profile, ids):
        self.profile = profile
        self.spans = {}
        self.tiles, faces, boxes = [], [], []
        for i in ids:
            for tile, bounds_ in _pieces(profile, i):
                self.tiles.append(tile)
                faces.append(i)
                boxes.append(bounds_)
        self.ids = np.asarray(faces)
        b = np.asarray(boxes)
        self.center = (b[:, 0]+b[:, 1])*.5
        self.half = (b[:, 1]-b[:, 0])*.5

    def span(self, n):
        if n not in self.spans:
            self.spans[n] = _span(self.tiles[n], self.profile.faces[self.ids[n]].kind)
        return self.spans[n]

    def place(self, m):
        rot = m[:3, :3]
        c = self.center @ rot.T + m[:3, 3]
        h = self.half @ np.abs(rot).T
        return np.stack((c-h, c+h), axis=1)


class FaceSearch:
    """Reuse the trimmed pieces and the transverse neighbour graph over a stroke."""
    def __init__(self, profiles, mask):
        self.sides = [_Side(p, np.flatnonzero(mask.any(axis=1-i)))
                      for i, p in enumerate(profiles)]
        self.transforms = [np.linalg.inv(p.transform) for p in profiles]
        self.mask = mask
        self.shadow = None

    def station(self, matrices, moved):
        frames = [m @ t for m, t in zip(matrices, self.transforms)]
        a, b = self.sides
        u, v = [s.place(m) for s, m in zip(self.sides, frames)]
        # The YZ rows include translations. A spin, orbit or transverse stroke
        # changes the key; an axial displacement alone reuses the query.
        key = tuple(m[1:3].tobytes() for m in frames)
        if self.shadow is None or self.shadow[0] != key:
            i, j = STRtree(_windows(v)).query(_windows(u, MIN_GAP+TOL))
            keep = self.mask[a.ids[i], b.ids[j]]
            i, j = i[keep], j[keep]
            self.shadow = key, i, j
            self.axial = {}
        _, i, j = self.shadow
        lower = _gaps(u[i], v[j])
        keep = np.flatnonzero(lower < MIN_GAP+TOL)
        order = keep[np.argsort(lower[keep], kind="stable")]
        # A spring can change its axial scale without changing its YZ rows.
        rigid_x = all(np.array_equal(m[:3, 0], [1., 0., 0.])
                      and np.array_equal(m[0, :3], [1., 0., 0.]) for m in frames)
        return Station(self.sides, frames, moved, i[order], j[order], lower[order],
                       self.axial if rigid_x else None)


class Station:
    def __init__(self, sides, frames, moved, i, j, lower, axial):
        self.axial = axial
        self.sides, self.frames, self.moved = sides, frames, moved
        self.i, self.j, self.lower = i, j, lower
        self.left, self.right = sides[0].ids[i], sides[1].ids[j]
        self.placed = {}, {}

    def _tile(self, side, n):
        cache = self.placed[side]
        if n not in cache:
            cache[n] = self.moved(self.sides[side].tiles[n], self.frames[side])
        return cache[n]

    def _measure(self, n):
        i, j = self.i[n], self.j[n]
        if self.axial is not None:
            spans = self.sides[0].span(i), self.sides[1].span(j)
            if None not in spans:
                # One finite solve fixes the transverse minimum. Recompute
                # the axial interval distance AND both witnesses at every pose.
                if (i, j) not in self.axial:
                    d, p, q = nearest(self._tile(0, i), self._tile(1, j))
                    if not math.isfinite(d):
                        raise ValueError("invalid material distance")
                    self.axial[i, j] = p[0]-self.frames[0][0, 3], p[1:], q[1:]
                start, yz, uv = self.axial[i, j]
                a, b = self.frames[0][0, 3], self.frames[1][0, 3]
                (x0, x1), (y0, y1) = spans
                x = min(max(a+start, b+y0), b+y1)
                x = min(max(x, a+x0), a+x1)
                y = min(max(x, b+y0), b+y1)
                p, q = np.array((x, *yz)), np.array((y, *uv))
                return math.dist(p, q), p, q
        result = nearest(self._tile(0, i), self._tile(1, j))
        if not math.isfinite(result[0]):
            raise ValueError("invalid material distance")
        return result

    def ordinary(self, mask):
        indices = np.flatnonzero(mask[self.left, self.right])
        best = (math.inf, None, None)
        for n in indices:
            if self.lower[n] >= best[0]:
                break
            trial = self._measure(n)
            if trial[0] < best[0]:
                best = trial
        return best

    def local(self, mask):
        # The decision unit is an original face pair. A clipping edge cannot
        # create a new face pair, a work edge, or a separate clearance test.
        products = defaultdict(list)
        for n in np.flatnonzero(mask[self.left, self.right]):
            products[self.left[n], self.right[n]].append(n)
        for (i, j), indices in sorted(products.items()):
            best = (MIN_GAP, None, None)
            for n in indices:
                if self.lower[n] >= best[0]:
                    break
                trial = self._measure(n)
                if trial[0] < best[0]:
                    best = trial
            if best[0] < MIN_GAP:
                yield i, j, *best
