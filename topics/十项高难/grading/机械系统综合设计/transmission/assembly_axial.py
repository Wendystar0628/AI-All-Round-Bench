"""Positive, cancellation-free overlap volumes for simple axial material cells.

For axial boxes and stacks of full concentric annuli, overlap volume is a continuous piecewise
linear function of displacement. Its maximum is at one of the face events
or at a path endpoint. Near a contact limit, measure the actual connected
intersection rather than treating a partition boundary as a material face.
"""

from __future__ import annotations

import math

import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Curve
from OCP.GeomAbs import GeomAbs_Line

from common.resolution import VOLUME
from .assembly_caps import _circle


def _rectangle(cap):
    if not cap.flat or len(cap.face.Edges()) != 4 or cap.face.innerWires():
        return False
    for edge in cap.face.Edges():
        curve = BRepAdaptor_Curve(edge.wrapped)
        if curve.GetType() != GeomAbs_Line:
            return False
        if np.count_nonzero(curve.Line().Direction().Coord()) != 1:
            return False
    return True


def _box(facing):
    lo, hi = facing.sides[-1], facing.sides[1]
    if len(lo) != 1 or len(hi) != 1:
        return None
    a, b = lo[0], hi[0]
    if np.array_equal(a.rect, b.rect) and _rectangle(a) and _rectangle(b):
        return a.box[0, facing.axis], b.box[0, facing.axis], a.rect
    return None


def _layers(facing):
    changes = {}
    radii = set()
    center = None
    for side, faces in facing.sides.items():
        if len(faces) > 96:
            return None
        for face in faces:
            if not face.flat:
                return None
            outer = _circle(face.face.outerWire(), facing.axes)
            if outer is None:
                return None
            if center is None:
                center = outer[0]
            if not np.array_equal(center, outer[0]):
                return None
            holes = face.face.innerWires()
            if len(holes) > 1:
                return None
            ri, ro = 0., outer[1]
            if holes:
                inner = _circle(holes[0], facing.axes)
                if inner is None or not np.array_equal(inner[0], center):
                    return None
                ri = inner[1]
            if ri >= ro:
                return None
            radii.update((ri, ro))
            changes.setdefault(float(face.box[0, facing.axis]), []).append((ri, ro, -side))

    # At each material entrance add its complete radial span. At each exit
    # remove it. The facing certificate excludes any unaccounted side walls.
    radii = sorted(radii)
    index = {v: i for i, v in enumerate(radii)}
    levels = sorted(changes)
    occupancy = np.zeros(len(radii) - 1, dtype=int)
    result = []
    for i, level in enumerate(levels):
        for ri, ro, sign in changes[level]:
            occupancy[index[ri]:index[ro]] += sign
        if np.any((occupancy < 0) | (occupancy > 1)):
            return None
        if i + 1 == len(levels):
            break
        starts, = np.nonzero(np.diff(np.r_[0, occupancy, 0]) == 1)
        ends, = np.nonzero(np.diff(np.r_[0, occupancy, 0]) == -1)
        result.extend((level, levels[i + 1], radii[l], radii[h]) for l, h in zip(starts, ends))
    if np.any(occupancy) or not result:
        return None
    return center, result


def _cells(facing):
    # Facing belongs to one installed shape and projection axis. Reuse the
    # measured cells (including a failed recognition), never a pair verdict.
    if not hasattr(facing, "_axial_cells"):
        block = _box(facing)
        facing._axial_cells = block, _layers(facing) if block is None else None
    return facing._axial_cells


def _annular_pairs(first, second, lateral, resolution):
    if first is None or second is None:
        return None
    p, aa = first
    q, bb = second
    if not np.array_equal(p + lateral, q) or len(aa) * len(bb) > 2048:
        return None
    pairs = []
    for al, ah, ai, ao in aa:
        for bl, bh, bi, bo in bb:
            ri, ro = max(ai, bi), min(ao, bo)
            if ri < ro:
                if ri > 0 and ro - ri <= resolution + 1.e-9:
                    # A single cylindrical layer bounds the entire contact.
                    # With steps it can connect to material at other radii.
                    if len(aa) == len(bb) == 1:
                        return []
                    return None
                pairs.append((al, ah, bl, bh, math.pi*(ro - ri)*(ro + ri),
                              q + np.array([(ri + ro) / 2, 0.])))
    return pairs


def _pairs(a, b, lateral, resolution):
    (x, first), (y, second) = _cells(a), _cells(b)
    if x is not None and y is not None:
        lo = np.maximum(x[2][0] + lateral, y[2][0])
        hi = np.minimum(x[2][1] + lateral, y[2][1])
        if np.any(lo >= hi):
            return []
        return [(x[0], x[1], y[0], y[1], float(np.prod(hi - lo)), (lo + hi) / 2)]
    return _annular_pairs(first, second, lateral, resolution)


def axial_overlap(a, b, start, end, resolution=0.):
    """Return a whole-segment verdict or None for a more general geometry."""
    if not np.array_equal(start[a.axes], end[a.axes]):
        return None
    pairs = _pairs(a, b, start[a.axes], resolution)
    if pairs is None:
        return None
    p, q = float(start[a.axis]), float(end[a.axis])
    low, high = sorted((p, q))
    events = {p, q}
    for al, ah, bl, bh, _, _ in pairs:
        events.update(t for t in (bl - al, bl - ah, bh - al, bh - ah) if low < t < high)
    best = 0.
    witness = None
    if len(events) * len(pairs) > 100000:
        return None
    for displacement in sorted(events):
        volumes = []
        for al, ah, bl, bh, area, lateral in pairs:
            x = max(al + displacement, bl)
            y = min(ah + displacement, bh)
            if y > x:
                volumes.append((area * (y - x), (x + y) / 2, lateral, y - x))
        total = math.fsum(row[0] for row in volumes)
        if total > best:
            best = total
            witness = displacement, volumes
    if not math.isfinite(best):
        return None
    if best <= VOLUME:
        return dict(ok=True, method="axial_cells", max_overlap_mm3=best)
    displacement, volumes = witness
    # Thin slices at the maximum can join across steps. Neither summing their
    # volumes nor discarding them separately proves a resolved interference.
    if any(row[3] <= resolution + 1.e-9 for row in volumes):
        return None
    _, x, yz, _ = max(volumes, key=lambda r: r[0])
    point = np.zeros(3)
    point[a.axis], point[a.axes] = x, yz
    offset = start.copy()
    offset[a.axis] = displacement
    t = 0. if p == q else (displacement - p) / (q - p)
    return dict(ok=False, method="axial_cells", reason="装入时实体穿透", t=t,
                overlap_mm3=best, point=point.tolist(), offset=offset.tolist())
