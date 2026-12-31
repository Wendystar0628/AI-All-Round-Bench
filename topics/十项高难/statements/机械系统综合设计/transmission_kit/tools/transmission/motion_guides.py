"""Additional exact bounds for finite, rectilinear sliding contacts.

The working face of a guide and an adjacent perpendicular side can be
unfolded into one plane. A point h behind the edge and delta outside the
common face travels h + delta in that direction, plus any displacement
parallel to the edge. We use this fact only for verified rectangles on
the original trimmed faces, independently for each registered contact.
"""

from __future__ import annotations

import cadquery as cq
import numpy as np
from shapely import Polygon, box

from common.geometry import bounds
from common.model import located
from .motion_path import REST
from .motion_profile import GAP, MIN_GAP, TOL


def translations(a, b):
    if any(tr.has_rotation or tr.uncertain or tr.floating or tr.end not in (None, tr.move)
           for tr in (a, b)):
        return None
    if a.transverse != b.transverse and (a.move[0] != a.move[2] and b.move[0] != b.move[2]):
        return None
    return np.array([np.asarray(a.axis)*a.move[i] - np.asarray(b.axis)*b.move[i]
                     for i in (0, 2)])


def _basis(n, travel):
    v = travel - (n @ travel)*n
    if np.linalg.norm(v) < 1e-10:
        e = np.eye(3)[np.argmin(abs(n))]
        v = e - (e @ n)*n
    v /= np.linalg.norm(v)
    m = np.eye(4)
    m[:3, :3] = np.stack((np.cross(v, n), v, n))
    return m


def _clipped(face, transform, axes, clip):
    if face.geomType() != "PLANE":
        return None
    rows = []
    ignored_area = 0.
    for index, wire in enumerate([face.outerWire(), *face.innerWires()]):
        if index:
            # A guide can share an end face with a spring pilot or an
            # opening on the *other* side. Keep holes inside the shadow.
            wb = bounds(located(wire, transform))[:, list(axes)]
            if (np.any(wb[0] > clip[1, list(axes)]) or np.any(wb[1] < clip[0, list(axes)])):
                ignored_area += cq.Face.makeFromWires(wire).Area()
                continue
        points = []
        for edge in wire:
            if edge.geomType() != "LINE":
                return None
            p, q = [x.toTuple() for x in (edge.startPoint(), edge.endPoint())]
            points.append(p)
            if np.count_nonzero(abs((transform[:3, :3] @ np.subtract(p, q))[list(axes)]) > 1e-10) != 1:
                return None
        if len(points) < 4:
            return None
        rows.append((np.array(points) @ transform[:3, :3].T + transform[:3, 3])[:, list(axes)])
    area = Polygon(rows[0], rows[1:])
    if not area.is_valid or abs(area.area-face.Area()-ignored_area) > 1e-7:
        return None
    poly = area.intersection(box(*clip[0, list(axes)], *clip[1, list(axes)]))
    if poly.is_empty or poly.geom_type != "Polygon" or not poly.equals(poly.envelope):
        return None
    return np.array(poly.bounds).reshape(2, 2)


def _swept_shadow(profile, transform, displacements):
    bb = bounds(located(profile.shape, transform))
    return np.stack((bb[0]+displacements.min(0)-GAP, bb[1]+displacements.max(0)+GAP))


def _adjacent(profile, idx, rect, other, separation, shift, transform, shadow, sign):
    """Neighbor faces with a certified walk to the same rectangle."""
    ok = [idx]
    for k, edge in profile.adjacent(idx):
        p = profile.brep[k]
        if edge.geomType() != "LINE" or p.geomType() != "PLANE":
            continue
        n = transform[:3, :3] @ p.normalAt().toTuple()
        cross = int(np.argmax(np.abs(n[:2])))
        along = 1-cross
        if abs(n[along])+abs(n[2]) > 1e-11:
            continue
        ends = (np.array([edge.startPoint().toTuple(), edge.endPoint().toTuple()])
                @ transform[:3, :3].T + transform[:3, 3])
        if np.ptp(ends[:, cross]) > TOL or np.ptp(ends[:, 2]) > TOL:
            continue
        edge_value = ends[0, cross]
        if (min(ends[:, along]) > rect[0, along]+TOL
                or max(ends[:, along]) < rect[1, along]-TOL
                or min(abs(rect[:, cross]-edge_value)) > TOL):
            continue
        # In the direction normal to the edge, a projection offset at
        # most the physical gap is absorbed by the same straight-line
        # lower bound on the 3-D distance. The envelope of these affine
        # inequalities over a translation has its maximum at an end.
        # In a pure tangential translation the union of the active
        # rectangles is itself rectangular: V was chosen along travel.
        # The corresponding sub-g triples on these two flat contours are
        # connected (the norm of an affine displacement is convex).
        outside = max(other[0, cross]+min(shift[:, cross])-edge_value,
                      edge_value-other[1, cross]-max(shift[:, cross]))
        if outside > min(separation)+TOL:
            continue
        region = _clipped(p, transform, (along, 2), shadow)
        if region is None:
            continue
        if (max(abs(region[:, 0]-rect[:, along])) > TOL
                or abs(region[1 if sign > 0 else 0, 1]-ends[0, 2]) > TOL):
            continue
        ok.append(k)
    return ok


def _contact(a, b, i, j, path, near):
    left, right = a.brep[i], b.brep[j]
    if left.geomType() != "PLANE" or right.geomType() != "PLANE":
        return
    na, nb = (np.array(f.normalAt().toTuple()) for f in (left, right))
    if np.linalg.norm(na + nb) > 1e-11:
        return
    basis = _basis(na, path[1]-path[0])
    moving = path @ basis[:3, :3].T
    distances = na @ np.subtract(right.Center().toTuple(), left.Center().toTuple()) - moving[:, 2]
    if min(distances) < -TOL:
        return
    sa = _swept_shadow(b, basis, -moving)
    sb = _swept_shadow(a, basis, moving)
    x = _clipped(left, basis, (0, 1), sa)
    y = _clipped(right, basis, (0, 1), sb)
    if x is None or y is None:
        return
    if any(np.any(np.minimum(x[1]+d[:2], y[1]) <= np.maximum(x[0]+d[:2], y[0]))
           for d in moving):
        return
    ii = _adjacent(a, i, x, y, distances, -moving, basis, sa, 1)
    jj = _adjacent(b, j, y, x, distances, moving, basis, sb, -1)
    near[np.ix_(ii, jj)] = False


def filter_linear(projected, near):
    path = translations(*projected.tracks)
    a, b = projected.profiles
    if path is None or a.origin != b.origin or a.axis != b.axis:
        return
    path = path @ a.transform[:3, :3].T
    if not near.any():
        return
    # Finite swept boxes in all three dimensions. Pairing two independent
    # translational extrema is conservative.
    for p in (a, b):
        if not hasattr(p, "_boxes"):
            p._boxes = np.array([bounds(f) for f in p.brep])
    ii, jj = np.nonzero(near)
    low, high = path.min(0), path.max(0)
    for begin in range(0, len(ii), 2048):
        i, j = ii[begin:begin+2048], jj[begin:begin+2048]
        dx = np.maximum(a._boxes[i, 0]+low-b._boxes[j, 1],
                        b._boxes[j, 0]-a._boxes[i, 1]-high)
        away = np.linalg.norm(np.maximum(0., dx), axis=1) >= MIN_GAP
        near[i[away], j[away]] = False
    if near.any():
        for p in projected.patches:
            if p.kind in ("prismatic", "stop", "park_contact"):
                for i in p.left:
                    for j in p.right:
                        _contact(a, b, i, j, path, near)

