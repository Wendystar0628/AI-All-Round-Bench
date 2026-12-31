"""Exact relative axial travel of two rigid parts after plate ordering."""
from __future__ import annotations

from dataclasses import dataclass, replace
from itertools import product
import math

from .motion_path import REST, X


_CORNERS = tuple(product((0, 1), repeat=3))


@dataclass(slots=True)
class Stroke:
    angle: object
    reference: object
    values: tuple
    lo: float
    hi: float
    floating: bool
    fixed: int | None

    def pose(self, t, progress, slack):
        """Lift an interval witness to the actual pressure and both plate offsets.

        Each cube edge varies exactly one coordinate and is therefore affine.
        The connected edge graph contains a path from minimum to maximum;
        every requested offset is attained on at least one edge.
        """
        s = float(slack if self.floating else progress)
        target = min(self.hi, max(self.lo, (1-s)*self.lo + s*self.hi))
        for i, start in enumerate(self.values):
            for j, bit in enumerate((4, 2, 1)):
                if i & bit:
                    continue
                end = self.values[i | bit]
                if min(start, end) <= target <= max(start, end):
                    params = list(_CORNERS[i])
                    if end != start:
                        params[j] = (target-start)/(end-start)
                    # ordered() fixes the downstream plate at full advance.
                    if self.fixed is not None:
                        params[self.fixed] = 1.
                    return (self.angle(t) if self.angle else t), *params
        raise ValueError("no attainable axial witness")


def reduce_stroke(a, b, angle):
    """Replace a pressure/float product by its full displacement interval.

    A(u,v)-B(u,w) is multi-affine on [0,1]^3. Its extrema occur at
    corners with the SAME pressure u on both members. Rotation t is
    independent of u,v,w and commutes with translation along X.
    """
    if ((a.move == REST and b.move == REST) or any(
            tr.axis != X or tr.end is not None or tr.uncertain for tr in (a, b))):
        return a, b, angle
    values = tuple(a.move[2*u+v] - b.move[2*u+w] for u, v, w in _CORNERS)
    lo, hi = min(values), max(values)
    if not all(map(math.isfinite, values)):
        return a, b, angle
    floating = a.floating or b.floating
    # Retain the floating flag so the assembly-only translation shortcut
    # never becomes newly available for a moving friction plate.
    offset = (lo, hi, lo, hi) if floating else (lo, lo, hi, hi)
    base = replace(a, move=REST, stack=None, rank=0 if floating else -1)
    other = replace(b, move=REST, stack=None, rank=-1)
    fixed = None
    if a.stack and a.stack == b.stack:
        if a.floating and not b.floating and b.rank > a.rank:
            fixed = 2
        elif b.floating and not a.floating and a.rank > b.rank:
            fixed = 1
    return replace(base, move=offset), other, Stroke(angle, base, values, lo, hi, floating, fixed)


class Coverage:
    """Only fully proven closed intervals with identical angular and contact laws."""
    def __init__(self):
        self.ranges = {}

    def lookup(self, key, stroke):
        family = (key[0], stroke.reference, *key[2:])
        for lo, hi, bound in self.ranges.get(family, ()):
            if lo <= stroke.lo and stroke.hi <= hi:
                return bound
        return None

    def add(self, key, stroke, row):
        if (not isinstance(stroke, Stroke) or not row.get("ok")
                or row.get("finite_stations") or row.get("sampled")
                or row.get("unresolved") or not row.get("no_penetration")
                or not row.get("clearance")):
            return
        family = (key[0], stroke.reference, *key[2:])
        lo, hi, bound = stroke.lo, stroke.hi, row["lower_bound_mm"]
        keep = []
        for a, b, limit in self.ranges.get(family, ()):
            if a > hi or b < lo:
                keep.append((a, b, limit))
            else:
                lo, hi, bound = min(a, lo), max(b, hi), min(bound, limit)
        keep.append((lo, hi, bound))
        self.ranges[family] = keep
