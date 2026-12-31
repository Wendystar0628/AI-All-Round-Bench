"""B-rep operations shared by the oil checks. Coordinates are world mm.

A submitted volume is a candidate only. Exact closure is proved on its *whole*
boundary and every material volume. A separate symmetric shell-distance check
handles otherwise legal STEP offsets. No sampling is used for path clearance.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import cadquery as cq
import numpy as np
from common.geometry import bounds, nearest
from common.model import direction
from common.resolution import FIT as LAND, material_overlap
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common, BRepAlgoAPI_Cut, BRepAlgoAPI_Fuse
from OCP.BRepOffsetAPI import BRepOffsetAPI_MakeOffsetShape
from OCP.TopTools import TopTools_ListOfShape

EPS = 1e-9
# Kernel resolution, never used to widen an engineering limit.
KERNEL = 1e-7
HINT = 0.02
AXIS = 0.002
WALL = 0.05
SEP = 1.5
ANGLE = math.sin(math.radians(0.01))
X = np.array([1.0, 0.0, 0.0])
Z = np.array([0.0, 0.0, 1.0])


class OilError(ValueError):
    """An identified violation with optional scalar measurements."""

    def __init__(self, message, **values):
        super().__init__(message)
        self.values = values


class Unresolved(OilError):
    """A kernel failure, separate from rejected input or a missing dependency."""

    def __init__(self, message, **values):
        super().__init__(message, unresolved=True, checker_error=type(self).__name__, **values)


def need(ok, reason, **values):
    if not ok:
        raise OilError(reason, **values)


def point(p):
    if (
        not isinstance(p, (list, tuple, np.ndarray))
        or len(p) != 3
        or any(
            isinstance(x, (bool, np.bool_)) or not isinstance(x, (int, float, np.integer, np.floating))
            for x in p
        )
    ):
        raise OilError("expected three numeric coordinates")
    a = np.asarray(p, float)
    need(np.isfinite(a).all(), "non-finite coordinate")
    return a


def vertex(p):
    return cq.Vertex.makeVertex(*point(p))


def qdist(p, shape):
    return nearest(vertex(p), shape)[0]


def parallel(a, b, tol=ANGLE):
    return float(np.linalg.norm(np.cross(a, b))) <= tol + EPS


def project(p, origin, axis):
    return origin + float((p - origin) @ axis) * axis


def radius(p, origin, axis=X):
    return float(np.linalg.norm(np.cross(p - origin, axis)))


def bbox_gap(a, b):
    return float(np.linalg.norm(np.maximum(0.0, np.maximum(a[0] - b[1], b[0] - a[1]))))


def material_overlaps(box, boxes):
    """Positive overlap on every axis also implies zero box distance."""
    if not boxes:
        return []
    bounds_array = np.asarray(list(boxes.values()))
    overlap = np.minimum(box[1], bounds_array[:, 1]) - np.maximum(box[0], bounds_array[:, 0])
    names = tuple(boxes)
    return [names[i] for i in np.flatnonzero(np.all(overlap > EPS, axis=1))]


def shape_list(shapes):
    result = TopTools_ListOfShape()
    for shape in shapes:
        result.Append(shape.wrapped)
    return result


def boolean(op_type, obj, tools, *, fit=0.):
    # Avoid CQ's default pooled boolean operations. Non-destructive mode
    # protects shared assembly tolerances from mutations by a diagnostic.
    op = op_type()
    op.SetNonDestructive(True)
    op.SetRunParallel(False)
    if fit:
        # Only fixed, mating interfaces may use the specified contact gap.
        op.SetFuzzyValue(min(float(fit), LAND))
    op.SetArguments(shape_list([obj]))
    op.SetTools(shape_list(tools))
    op.Build()
    if not op.IsDone() or op.Shape().IsNull():
        raise Unresolved("OpenCascade boolean did not complete", operation=op_type.__name__)
    return cq.Shape.cast(op.Shape())


def cut(shape, *tools, fit=0.):
    return boolean(BRepAlgoAPI_Cut, shape, tools, fit=fit) if tools else shape


def common(a, b, *, fit=0.):
    return boolean(BRepAlgoAPI_Common, a, [b], fit=fit)


def fuse(shapes, *, single=False, fit=0.):
    shapes = list(shapes)
    if not shapes:
        raise OilError("empty set of oil solids", dependency="oil solids")
    shape = boolean(BRepAlgoAPI_Fuse, shapes[0], shapes[1:], fit=fit) if len(shapes) > 1 else shapes[0]
    if single:
        solids = shape.Solids()
        need(
            len(solids) == 1,
            "oil volume not joined through positive-area openings",
            solid_count=len(solids),
        )
        shape = solids[0]
    if not shape.isValid():
        raise Unresolved("invalid result from union of oil solids")
    return shape


def volume(shape):
    # Compound.Volume on a compound of faces can report area. Only count
    # closed solids here, preserving the distinction between contact and overlap.
    result = 0.0
    for solid in shape.Solids():
        v = float(solid.Volume())
        if not math.isfinite(v) or v < -EPS:
            raise Unresolved("invalid intersection volume", volume_mm3=v)
        result += max(v, 0.0)
    return result


def intrusion(shape):
    """Volume of resolved material intrusion, component by component.

    Only use for a solid collision or a machining access envelope. An
    aperture, fluid passage, exposed wet wall or seal is a topology test.
    """
    try:
        return material_overlap(shape.Solids(), bounds, LAND)[0]
    except ValueError as exc:
        raise Unresolved("invalid material intersection") from exc


def area(shape):
    return sum(float(f.Area()) for f in shape.Faces())


def compound(shapes):
    return cq.Compound.makeCompound(list(shapes))


def boundary(shape):
    return compound(shape.Faces())


def cylinder(a, b, r):
    v = b - a
    need(r > 0 and np.linalg.norm(v) > KERNEL, "degenerate oil cylinder")
    return cq.Solid.makeCylinder(float(r), float(np.linalg.norm(v)), tuple(a), tuple(direction(v)))


def annulus(a, b, ri, ro):
    need(0 < ri < ro, "invalid oil annulus", radii_mm=[ri, ro])
    return cut(cylinder(a, b, ro), cylinder(a, b, ri)).Solids()[0]


def cylinder_lateral(a, b, r):
    return next(f for f in cylinder(a, b, r).Faces() if f.geomType() == "CYLINDER")


def disk(origin, axis, r):
    return cq.Face.makeFromWires(cq.Wire.makeCircle(float(r), tuple(origin), tuple(axis)))


def unique_surface(surfaces, seed, kind, *, bore=None, tol=HINT):
    """Select a *finite* surface. STEP seams may split the same work face."""
    p = point(seed)
    probe = vertex(p)
    hits = []
    for f in surfaces:
        if f.kind != kind or (bore is not None and f.bore != bore):
            continue
        if kind == "plane":
            residual = abs(float((p - f.p) @ f.axis))
        else:
            residual = abs(radius(p, f.p, f.axis) - f.radius)
        if residual > tol + f.residual + EPS:
            continue
        d = nearest(probe, f.face)[0]
        if d <= tol + EPS:
            hits.append((d, f))
    need(hits, "hint does not select a measured " + kind, point_mm=p, max_value=tol)
    hits.sort(key=lambda item: (item[0], item[1].index))
    winner = hits[0][1]
    for _, other in hits[1:]:
        equivalent = parallel(winner.axis, other.axis, KERNEL) and winner.bore == other.bore
        if kind == "plane":
            equivalent &= (
                winner.axis @ other.axis > 0 and abs((winner.p - other.p) @ winner.axis) <= KERNEL
            )
        else:
            equivalent &= (
                abs(winner.radius - other.radius) <= KERNEL
                and radius(winner.p, other.p, other.axis) <= KERNEL
            )
        if not equivalent or nearest(winner.face, other.face)[0] > KERNEL:
            raise OilError(
                "ambiguous finite surface hint", point_mm=p, face_indices=[h[1].index for h in hits]
            )
    return winner


def axis_distance(shape, origin, axis=X):
    """Minimum radius of the actual closed fluid, including interior points."""
    box = bounds(shape)
    m = np.max(np.abs(box - origin), axis=0)
    span = float(np.linalg.norm(m)) + 1.0
    line = cq.Edge.makeLine(tuple(origin - axis * span), tuple(origin + axis * span))
    return nearest(line, shape)[0]


def offset(shape, amount):
    op = BRepOffsetAPI_MakeOffsetShape()
    op.PerformByJoin(shape.wrapped, amount, KERNEL)
    if not op.IsDone() or op.Shape().IsNull():
        raise Unresolved("wet-wall parallel surface could not be constructed")
    result = cq.Shape.cast(op.Shape())
    if not result.isValid() or not result.Solids():
        raise Unresolved("wet-wall parallel surface is invalid")
    return result


def wall_match(submitted, actual, *, check_extension=None):
    """Symmetric shell bound using the two parallel solids of the target.

    On the exact fast path the symmetric difference vanishes. The tolerance
    path is used only *after* the independent physical closure audit. In
    particular an unsealed hole cannot be accepted as a small STEP offset.
    """
    if submitted.isSame(actual):
        return {"wall_bound_mm": 0.0}
    excess = cut(submitted, actual)
    # The entire measured volume has already passed material exclusion.
    # Only an empty solid difference proves containment. Even a tiny
    # additional solid must undergo the full independent penetration test.
    if check_extension is not None and excess.Solids():
        check_extension()
    extra = volume(excess)
    missing = volume(cut(actual, submitted))
    values = {"excess_mm3": extra, "missing_mm3": missing, "wall_bound_mm": 0.0}
    if max(extra, missing) <= EPS:
        return values
    for source, target in [(submitted, actual), (actual, submitted)]:
        # Bounding box mismatch is already a rigorous distance witness.
        delta = float(np.max(np.abs(bounds(source) - bounds(target))))
        need(
            delta <= WALL + EPS,
            "wet-wall extent differs by more than 0.05 mm",
            value=delta,
            max_value=WALL,
            excess_mm3=extra,
            missing_mm3=missing,
        )
        outer = offset(target, WALL)
        inner = offset(target, -WALL)
        if (
            volume(cut(target, outer)) > EPS
            or volume(cut(inner, target)) > EPS
            or volume(inner) >= volume(target)
            or volume(outer) <= volume(target)
        ):
            raise Unresolved("inconsistent inner or outer wet-wall offset")
        shell = boundary(source)
        outside = area(cut(shell, outer))
        # Face contact with the limiting inner parallel is allowed.
        inside = area(cut(common(shell, inner), boundary(inner)))
        need(
            max(outside, inside) <= EPS,
            "wet-wall shell exceeds bilateral tolerance",
            outside_mm2=outside,
            inside_mm2=inside,
            max_value=WALL,
        )
    values["wall_bound_mm"] = WALL
    return values


@dataclass
class Clearance:
    distance: float
    edge: int
    center: list
    wall: list

    def details(self):
        return {
            "value": self.distance,
            "edge_index": self.edge,
            "center_mm": self.center,
            "wall_mm": self.wall,
        }


def path_clearance(vertices, region, r, *, unextended=None, extensions=(), cache=None, observe=None):
    """A capsule is contained iff its spine lies inside and clears *all* shells.

    The exact edge/shell distance includes endpoints, inner shells, corners
    and the continuous linear sweep between waypoints. The centreline cannot
    turn around through the fictitious inlet or outlet extension. With
    r=None we measure the full leg before comparing to the required ball.
    """
    pts = [point(p) for p in vertices]
    need(len(pts) >= 2, "a ball path needs at least two points")
    shell = None
    best = None
    interior = False
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        need(float(np.linalg.norm(b - a)) > KERNEL, "coincident consecutive ball centers", edge_index=i)
        key = (tuple(a), tuple(b))
        item = None if cache is None else cache.get(key)
        if item is None:
            if shell is None:
                shell = boundary(region)
                boxes = [bounds(ext) for ext in extensions]
            edge = cq.Edge.makeLine(*key)
            d, c, w = nearest(edge, shell)
            if not math.isfinite(d) or d < 0:
                raise Unresolved("invalid continuous edge distance", edge_index=i)
            # A positive global edge-to-shell distance plus one interior
            # point proves that the *entire* connected edge is inside. If
            # the spine reaches the boundary, an interior midpoint alone
            # can miss a wall crossing further along the edge.
            need(
                d > EPS,
                "centerline touches or crosses a wet wall",
                clearance_kind="outside",
                edge_index=i,
                center_mm=c,
                wall_mm=w,
            )
            # Adjacent edges share a point. Once a strict interior
            # witness exists, a connected prefix disjoint from the entire
            # shell cannot leave the volume. Retain the original classifier
            # on near-contact edges where kernel tolerance could matter.
            if not interior or d <= KERNEL:
                mid = (a + b) / 2
                need(
                    region.isInside(tuple(mid), KERNEL),
                    "ball path outside the authorized cavity",
                    clearance_kind="outside",
                    edge_index=i,
                    center_mm=mid,
                )
            # The verified region is exactly the core plus its real end
            # extensions. A contained edge disjoint from every extension
            # box is already in the core; only near edges need a BRep cut.
            if unextended is not None and (not boxes or any(
                np.all(np.maximum(a, b) >= box[0] - KERNEL)
                and np.all(np.minimum(a, b) <= box[1] + KERNEL) for box in boxes
            )):
                escaped = sum(e.Length() for e in cut(edge, unextended).Edges())
                need(
                    escaped <= KERNEL,
                    "centerline leaves via an artificial extension",
                    clearance_kind="outside",
                    edge_index=i,
                    outside_mm=escaped,
                )
            item = d, c.tolist(), w.tolist()
            if cache is not None:
                cache[key] = item
        interior = item[0] > KERNEL
        if best is None or item[0] < best.distance:
            best = Clearance(item[0], i, item[1], item[2])
            if observe is not None:
                observe(best.distance)
    if r is not None and best.distance + EPS < r:
        raise OilError("swept ball intersects a wet wall", min_value=r, **best.details())
    return best
