"""Fast sweep certificates and finite material checks for assembly translations."""

from __future__ import annotations

import math

import cadquery as cq
import numpy as np
from OCP.BOPAlgo import BOPAlgo_BOP, BOPAlgo_COMMON, BOPAlgo_CUT
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps
from OCP.TopLoc import TopLoc_Location

from common.geometry import bounds, nearest, read_step, surfaces
from common.insertion import swept_pieces
from common.model import finite, located, relative_file
from common.resolution import ASSEMBLY, FIT, ROUND_OFF, VOLUME, clear_boxes, material_overlap

from .assembly_caps import Facing
from .assembly_axial import axial_overlap
from .context import sample_measurement


TOOL_GAP = ASSEMBLY


def _shift(solid, offset):
    if not np.any(offset):
        return solid
    return solid.moved(cq.Location(cq.Vector(*offset)))


def _apart(a, b, gap):
    d = np.maximum(a[0] - b[1], b[0] - a[1]).max()
    return d > gap if gap else d >= 0


def _intersection(a, b, operation=BOPAlgo_COMMON):
    """Like Shape.intersect, but require the kernel to report success.

    A failed boolean, or an invalid common solid, cannot certify an empty set.
    Use actual closed material, not unsigned boundary distances.
    """
    op = BOPAlgo_BOP()
    op.AddArgument(a.wrapped)
    op.AddTool(b.wrapped)
    op.SetOperation(operation)
    op.SetNonDestructive(True)
    op.SetRunParallel(False)
    op.SetToFillHistory(False)
    op.Perform()
    if op.HasErrors() or op.HasWarnings() or op.Shape().IsNull():
        raise ValueError("实体求交未可靠完成")
    solids = cq.Shape.cast(op.Shape()).Solids()
    volume = 0.0
    for solid in solids:
        if not solid.isValid():
            raise ValueError("求交所得材料域无效")
        p = GProp_GProps()
        BRepGProp.VolumeProperties_s(solid.wrapped, p, 1e-8, True)
        v = float(p.Mass())
        if not (0 < v < math.inf):
            raise ValueError("无效的公共体积")
        volume += v
    return volume, solids


def _witness(solid):
    vertices = solid.Vertices()
    return list((vertices[0] if vertices else solid).Center().toTuple())


def _clip_window(a, b, start, delta, gap):
    """Time range with intersecting boxes (expanded for the fastening tool)."""
    lo, hi = 0.0, 1.0
    for i, v in enumerate(delta):
        if v:
            u = (b[0, i] - a[1, i] - start[i] - gap) / v
            w = (b[1, i] - a[0, i] - start[i] + gap) / v
            lo, hi = max(lo, min(u, w)), min(hi, max(u, w))
    return max(0., lo - 1e-12), min(1., hi + 1e-12)


def _stations(ba, bb, start, end, gap, resolution, ca=None, cb=None):
    """Prescribed straight-entry positions, independent of length / clearance ratio.

    Use dimensionless path fractions, never rounded part coordinates. A long
    approach is clipped to the actual encounter, so a small obstacle is still
    examined in its local window. Flat shoulder events are linear in the
    number of faces, not a Cartesian product of two tessellations.
    """
    delta = end - start
    speed = math.hypot(*delta)
    if not speed:
        return (0.,)
    lo, hi = _clip_window(ba, bb, start, delta, gap)
    if hi < lo:
        return (0., 1.)
    axis = int(np.argmax(abs(delta)))
    events = set()
    for cap, other, sign in ((ca, bb, 1.), (cb, ba, -1.)):
        if cap is None:
            continue
        for faces in cap.sides.values():
            for face in faces:
                if not face.flat:
                    continue
                x = face.box[0, axis]
                for edge in other[:, axis]:
                    t = float((sign * (edge - x) - start[axis]) / delta[axis])
                    if lo < t < hi:
                        events.add(t)
    levels = [lo]
    for t in sorted(events):
        if (t - levels[-1]) * speed > resolution and (hi - t) * speed > resolution:
            levels.append(t)
    levels.append(hi)
    middle, skew = (lo+hi)/2, (hi-lo)*math.sqrt(3.)/6
    points = [0., 1., middle, lo, hi, middle-skew, middle+skew, *levels[1:-1]]
    points.extend((a+b)/2 for a, b in zip(levels, levels[1:]) if (b-a)*speed > resolution)
    return tuple(dict.fromkeys(map(float, points)))


def _contact(a, b, resolution):
    """Measure a station's material intrusion, retaining only resolved pieces."""
    try:
        _, pieces = _intersection(a, b)
    except (ValueError, RuntimeError):
        # A tangent trim can raise warnings in the general BOP builder.
        # Retry this same pose with an independent, checked common operation.
        from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
        op = BRepAlgoAPI_Common(a.wrapped, b.wrapped)
        if not op.IsDone() or op.Shape().IsNull():
            raise
        pieces = cq.Shape.cast(op.Shape()).Solids()
        if not all(s.isValid() for s in pieces):
            raise
    return material_overlap(pieces, bounds, resolution)


def _cylinder_cover(shape, start, end):
    """A conservative swept cylinder for a straight, full cylindrical plug.

    The centre path projected across its actual axis lies in a disc of half
    its transverse displacement. This bound also handles an oblique bore in
    a part whose STEP frame differs from the inserted plug's frame.
    """
    faces = shape.Faces()
    if len(faces) != 3 or sorted(f.geomType() for f in faces) != ["CYLINDER", "PLANE", "PLANE"]:
        return None
    profile = surfaces(shape)
    wall = next(f for f in profile if f.kind == "cylinder")
    if wall.bore or abs(wall.face.uvBounds()[1] - wall.face.uvBounds()[0] - math.tau) > 1e-12:
        return None
    for plane in (f for f in profile if f.kind == "plane"):
        edges = plane.face.Edges()
        if len(edges) != 1 or edges[0].geomType() != "CIRCLE" or not edges[0].IsClosed():
            return None
    half = (end - start) / 2
    axial = abs(half @ wall.axis)
    radial = math.hypot(*np.cross(half, wall.axis))
    origin = wall.p + (start + end) / 2 + (wall.low - axial) * wall.axis
    return cq.Solid.makeCylinder(wall.radius + radial, wall.high - wall.low + 2 * axial,
                                 tuple(origin), tuple(wall.axis))


def _cover_clear(cover, target, gap):
    """A superset is useful solely as a proof of safety."""
    if gap:
        return nearest(cover, target)[0] > gap
    return _intersection(cover, target)[0] <= VOLUME


def _stepped_clear(body, target, start, end, axis):
    """Prove a whole straight path with overlapping cylinder supersets.

    The faces only propose covers. Cut every cover out of the actual body:
    a protrusion, an invalid boolean or a remaining solid defeats the proof.
    The swept covers must all clear the fixed part, including every shoulder.
    """
    spans = []
    direction = np.eye(3)[axis]
    for wall in surfaces(body):
        if wall.kind != "cylinder" or wall.bore or abs(wall.axis[axis]) < .999999:
            continue
        lo, hi = bounds(wall.face)[:, axis]
        if hi <= lo:
            continue
        point = np.array(wall.p, dtype=float)
        point[axis] = lo - FIT
        spans.append((wall.radius + FIT, hi - lo + 2 * FIT, point))
        if len(spans) > 16:
            return False
    if not spans:
        return False
    distance = abs(end[axis] - start[axis])
    first = np.minimum(start, end)
    remain = [body]
    for radius, length, origin in sorted(spans, key=lambda s: -s[0] * s[1]):
        swept = cq.Solid.makeCylinder(radius, length + distance, tuple(origin + first), tuple(direction))
        if not _cover_clear(swept, target, 0.):
            return False
        block = cq.Solid.makeCylinder(radius, length, tuple(origin), tuple(direction))
        remain = [piece for solid in remain
                  for piece in _intersection(solid, block, BOPAlgo_CUT)[1]]
        if not remain:
            return True
    return False


class Sweeper:
    """One per Context, after spring installation. Never uses working masks."""

    def __init__(self, ctx):
        self.ctx = ctx
        self.shapes = dict(ctx.world)
        self.fits = {frozenset(j["parts"]) for j in getattr(ctx, "joints", {}).values()
                     if "parts" in j}
        self.boxes = {}
        self.caps = {}
        self.tools = {}
        self.prisms = {}
        self.frames = {}
        self.envelopes = {}
        self.radial = {}
        self.tight_cells = {}
        self.extrema = {}

    def box(self, name):
        if name not in self.boxes:
            box = bounds(self.shapes[name])
            if not np.isfinite(box).all() or np.any(box[0] >= box[1]):
                raise ValueError("无法确定实体包围盒")
            self.boxes[name] = box
        return self.boxes[name]

    def group_box(self, names):
        boxes = np.array([self.box(name) for name in names])
        return np.array([boxes[:, 0].min(axis=0), boxes[:, 1].max(axis=0)])

    def extreme(self, names, axis, side):
        """Refine a near-limit group bound by an actual supporting plane.

        BRepBndLib may enlarge an analytic end station by the fitting
        tolerance of an unrelated trimmed spline. Choose a remote finite
        plane covering the full projection before measuring to the solid.
        """
        sign = 1 if side else -1
        best = -math.inf
        for name in sorted(names, key=lambda n: -sign * self.box(n)[side, axis]):
            bb = self.box(name)
            if sign * bb[side, axis] <= best:
                break
            key = (name, axis, side)
            if key not in self.extrema:
                center = bb.mean(axis=0)
                center[axis] = bb[side, axis] + sign * 2.
                width = 2 * (1. + math.hypot(*(bb[1] - bb[0])))
                plane = cq.Face.makePlane(width, width, tuple(center), tuple(np.eye(3)[axis]))
                gap, point, _ = nearest(self.shapes[name], plane)
                if not math.isfinite(gap) or abs(abs(point[axis] - center[axis]) - gap) > 1e-8:
                    raise ValueError("无法核实起点投影端值")
                self.extrema[key] = float(sign * point[axis])
            best = max(best, self.extrema[key])
        return sign * best

    def tool(self, name):
        key = ("tool", name)
        if key not in self.shapes:
            filename = self.ctx.library[self.ctx.standard[name]]["tool"]
            if filename not in self.tools:
                self.tools[filename] = read_step(relative_file(self.ctx.kit, filename))
            self.shapes[key] = located(self.tools[filename], self.ctx.parts[name].initial)
        return key

    def _caps(self, name, axis):
        key = name, axis
        if key not in self.caps:
            self.caps[key] = Facing(self.shapes[name], axis)
        return self.caps[key]

    def _cells(self, name):
        """Reuse motion's conservative axial/radial projection of finite faces."""
        if name not in self.radial:
            from .motion_profile import Profile

            solids = self.shapes[name].Solids()
            if len(solids) != 1:
                return None
            cells = np.array(Profile(solids[0]).cells)
            if not len(cells) or not np.isfinite(cells).all():
                raise ValueError("无有效径向包络")
            self.radial[name] = cells
        return self.radial[name]

    def _refined_cells(self, name):
        """Intersect the radial projection with independently proven limits.

        A transverse oil drilling breaks a cylinder wall but cannot add
        material into the bore. Establish a through-hole by testing the
        complete cylinder against the *entire* submitted solid. A catalogue
        radius or the mere presence of a hole feature never suffices.
        """
        if name in self.tight_cells:
            return self.tight_cells[name]
        from OCP.BRepAdaptor import BRepAdaptor_Surface

        shape = self.shapes[name]
        cells = self._cells(name).copy()
        self.tight_cells[name] = cells
        lo, hi = self.box(name)[:, 0]
        radii = []
        for face in shape.Faces():
            if face.geomType() == "CYLINDER":
                c = BRepAdaptor_Surface(face.wrapped).Cylinder()
                if not any(c.Axis().Direction().Coord()[1:] + c.Location().Coord()[1:]):
                    radii.append(c.Radius())
        if radii:
            for side, r in ((2, min(radii)), (3, max(radii))):
                if (side == 2 and cells[:, 2].min() >= r or
                        side == 3 and cells[:, 3].max() <= r):
                    continue
                cylinder = cq.Solid.makeCylinder(r, hi - lo + 2, (lo - 1, 0., 0.), (1., 0., 0.))
                try:
                    operation = BOPAlgo_COMMON if side == 2 else BOPAlgo_CUT
                    if not _intersection(shape, cylinder, operation)[1]:
                        fn = np.maximum if side == 2 else np.minimum
                        cells[:, side] = fn(cells[:, side], r)
                except Exception:
                    continue
        valid = (cells[:, 1] > cells[:, 0]) & (cells[:, 3] > cells[:, 2])
        if not np.any(valid):
            self.tight_cells[name] = self._cells(name)
        else:
            self.tight_cells[name] = cells[valid]
        return self.tight_cells[name]

    def _radial_clear(self, a, b, start, end, gap, resolution=0.):
        # Treat each (x, r) cell as a complete annulus. A transverse path
        # component can move a point's radius by at most its own norm.
        aa, bb = self._cells(a), self._cells(b)
        if aa is None or bb is None:
            return False
        left, right = sorted((start[0], end[0]))
        radial = max(math.hypot(*start[1:]), math.hypot(*end[1:]))

        def excluded(aa, bb):
            # A profile can partition one connected shoulder into many cells.
            # Only grant contact tolerance to a slab or cylindrical layer
            # enclosing the entire possible common material.
            x0 = r0 = math.inf
            x1 = r1 = -math.inf
            for i in range(0, len(aa), 128):
                cells = aa[i:i + 128]
                xl = np.maximum(cells[:, None, 0] + left, bb[:, 0])
                xh = np.minimum(cells[:, None, 1] + right, bb[:, 1])
                rl = np.maximum(cells[:, None, 2] - radial, bb[:, 2])
                rh = np.minimum(cells[:, None, 3] + radial, bb[:, 3])
                distance = np.maximum(xl - xh, rl - rh)
                if gap:
                    if np.any(distance <= gap):
                        return False
                    continue
                overlap = distance < 0
                if overlap.any():
                    x0, x1 = min(x0, xl[overlap].min()), max(x1, xh[overlap].max())
                    r0, r1 = min(r0, rl[overlap].min()), max(r1, rh[overlap].max())
                    if x1 - x0 > resolution and (r0 <= 0 or r1 - r0 > resolution):
                        return False
            return True
        if excluded(aa, bb):
            return True
        if getattr(self.ctx, "score_samples", None) is not None:
            return False
        return excluded(self._refined_cells(a), self._refined_cells(b))

    def _frame(self, name):
        """Actual OCC placement. It need not equal a user's input matrix."""
        if name not in self.frames:
            shape = self.shapes[name].wrapped
            tr = shape.Location().Transformation()
            rot = np.array([[tr.Value(i, j) for j in (1, 2, 3)] for i in (1, 2, 3)])
            origin = np.array(tr.TranslationPart().Coord())
            key = ("no_location", name)
            self.shapes[key] = cq.Shape.cast(shape.Located(TopLoc_Location()))
            self.frames[name] = rot, origin, key
        return self.frames[name]

    def _profile(self, name, axis):
        """Try a finite planar face as a *verified* enclosing prism.

        In particular a radial oil drilling need not force time subdivision
        during otherwise straight insertion. An end face without the drilled
        cut can be extruded through the entire part. We use this only after
        proving by a directional solid difference that no material is lost.
        """
        key = name, axis
        if key in self.envelopes:
            return self.envelopes[key]
        shape = self.shapes[name]
        box = self.box(name)
        cap = self._caps(name, axis)
        options = [f for faces in cap.sides.values() for f in faces if f.flat]
        options.sort(key=lambda c: -np.prod(c.rect[1] - c.rect[0]))
        vec = np.eye(3)[axis]
        self.envelopes[key] = None
        for candidate in options[:3]:
            face = candidate.face
            outer = face.outerWire()
            if len(outer.Edges()) > 256:
                continue
            holes = face.innerWires()
            if holes:
                hole = max(holes, key=lambda w: cq.Face.makeFromWires(w).Area())
                holes = [hole] if len(hole.Edges()) <= 256 else []
            for keep in ([holes, []] if holes else [[]]):
                try:
                    offset = float(candidate.box[0, axis])
                    lo, hi = box[:, axis]
                    prism = cq.Solid.extrudeLinear(outer, keep, tuple((hi - lo) * vec))
                    if not prism.isValid() or prism.Volume() <= 0:
                        continue
                    prism = _shift(prism, (lo - offset) * vec)
                    if _intersection(shape, prism, BOPAlgo_CUT)[1]:
                        continue
                    self.envelopes[key] = outer, keep, offset
                    return self.envelopes[key]
                except Exception:
                    continue
        return None

    def _profile_sweep(self, a, b, start, end, axis, gap):
        profile = self._profile(a, axis)
        if profile is None:
            return False
        outer, holes, x = profile
        lo, hi = self.box(a)[:, axis]
        travel = end[axis] - start[axis]
        direction = np.eye(3)[axis]
        shift = start + direction * (lo + min(0., travel) - x)
        solid = cq.Solid.extrudeLinear(outer, holes, tuple((hi - lo + abs(travel)) * direction))
        if not solid.isValid() or solid.Volume() <= 0:
            return False
        return _cover_clear(_shift(solid, shift), self.shapes[b], gap)

    def _common_frame(self, a, b, start, end, gap):
        """Co-rotated tilted bolts and their mating bores have a common frame.

        Rotate the *submitted displacement* into it as well. Leaving its
        transverse component in the proof is essential for a long approach.
        """
        r, p, loc_a = self._frame(a)
        s, q, loc_b = self._frame(b)
        if not np.array_equal(r, s) or np.array_equal(r, np.eye(3)):
            return False
        lo = r.T @ (start + (p - q))
        hi = r.T @ (end + (p - q))
        axis = int(np.argmax(abs(hi - lo)))
        ca, cb = self._caps(loc_a, axis), self._caps(loc_b, axis)
        return any(ca.test(cb, sign, lo, hi, gap) is True for sign in (1, -1))

    def _pieces(self, a, start, delta):
        """Cache valid leading-face prisms for repeated tests of this motion."""
        key = a, tuple(start), tuple(delta)
        if key not in self.prisms:
            pieces = swept_pieces(_shift(self.shapes[a], start), delta)
            if pieces is None:
                return None
            if len(self.prisms) >= 64:
                self.prisms.pop(next(iter(self.prisms)))
            self.prisms[key] = pieces
        return self.prisms[key]

    def check(self, a, b, start, end, *, tool=False, certificates_only=False):
        """A translated from start to end against B in its assembly position.

        a and b are instance keys. tool=True substitutes A's library tool.
        Returns a JSON-compatible result. Only an actual failed measurement
        is unresolved. Finite station passes are labelled separately.
        Motion certificates use running clearance resolution on every pair.
        Lack of proof defers to the caller's motion stations.
        """
        if a not in self.shapes or b not in self.shapes:
            return dict(ok=False, method="missing_solid", missing=True,
                        dependency="input.part/" + str(a if a not in self.shapes else b),
                        reason="缺少装入实体或装配位")
        try:
            mover = self.tool(a) if tool else a
            return self._check(mover, b, finite(start, (3,)), finite(end, (3,)),
                               tool, certificates_only)
        except Exception as exc:
            return dict(ok=False, method="unresolved", reason=f"装入扫掠未解：{exc}",
                        unresolved=True, checker_error=type(exc).__name__, interval=[0, 1])

    def _check(self, a, b, start, end, tool, certificates_only=False):
        gap = TOOL_GAP + ROUND_OFF if tool else 0.
        ba, bb = self.box(a), self.box(b)
        box = ba + np.stack([np.minimum(start, end), np.maximum(start, end)])
        fit = certificates_only or not isinstance(a, str) or frozenset((a, b)) in self.fits
        resolution = FIT if fit else ASSEMBLY
        if _apart(box, bb, gap):
            return dict(ok=True, method="aabb")
        if not tool and clear_boxes(box, bb, resolution):
            return dict(ok=True, method="support_planes", resolution_mm=resolution)

        delta = end - start
        speed = math.hypot(*delta)
        if not math.isfinite(speed):
            raise ValueError("平移长度溢出")
        axis = int(np.argmax(abs(delta)))
        sign = 1 if delta[axis] >= 0 else -1
        ca = cb = None
        try:
            ca = self._caps(a, axis)
            cb = self._caps(b, axis)
            candidate = ca.test(cb, sign, start, end, gap, resolution=resolution)
            if candidate is True or ca.test(cb, -sign, start, end, gap, resolution=resolution) is True:
                return dict(ok=True, method="facing", axis=axis)
            if not tool:
                result = axial_overlap(ca, cb, start, end, resolution)
                if result is not None:
                    return result
            if self._common_frame(a, b, start, end, gap):
                return dict(ok=True, method="local_facing")
        except Exception:
            # An optional screen cannot settle the pair on failure.
            pass

        moving, fixed = self.shapes[a], self.shapes[b]
        samples = getattr(self.ctx, "score_samples", None)
        if axis == 0:
            try:
                if self._radial_clear(a, b, start, end, gap, resolution):
                    return dict(ok=True, method="radial_cover")
            except Exception:
                pass
        if samples is None and np.count_nonzero(delta) == 1:
            for left, right, p, q in ((a, b, start, end), (b, a, -start, -end)):
                try:
                    if self._profile_sweep(left, right, p, q, axis, gap):
                        return dict(ok=True, method="profile" if left == a else "reverse_profile")
                except Exception:
                    continue
        if certificates_only:
            return dict(ok=False, method="no_certificate")
        tested = {}

        def position(t):
            t = float(np.clip(t, 0., 1.))
            if t in tested:
                return tested[t]
            offset = start if t == 0 else end if t == 1 else start + t * delta
            hit = None
            if _apart(ba + offset, bb, gap) or (
                    not tool and clear_boxes(ba + offset, bb, resolution)):
                dist = max(0., float(np.maximum(ba[0] + offset - bb[1],
                                                bb[0] - ba[1] - offset).max()))
            else:
                shape = _shift(moving, offset)
                # Solid insertion has no positive gap criterion. Measure
                # resolved common material directly instead of minimizing
                # distance over two complete, often highly toothed B-reps.
                dist = None
                if tool or samples is not None:
                    dist, point, _ = nearest(shape, fixed)
                    if not math.isfinite(dist):
                        raise ValueError("最短距离未解")
                if tool and dist <= gap:
                    hit = dict(ok=False, method="pose", reason="紧固工具通道受阻", t=t,
                               gap_mm=dist, point=point.tolist(), offset=offset.tolist())
                elif not tool and (dist is None or dist <= 1e-7):
                    volume, piece = _contact(shape, fixed, resolution)
                    if volume > VOLUME:
                        hit = dict(ok=False, method="pose", reason="装入时实体穿透", t=t,
                                   overlap_mm3=volume, point=_witness(piece), offset=offset.tolist())
            tested[t] = hit, dist
            return hit, dist

        # Test the meeting window even when both outer endpoints are clear.
        lo, hi = _clip_window(ba, bb, start, delta, gap)
        if hi < lo:
            return dict(ok=True, method="moving_aabb")
        if samples is not None:
            # Assembly credit depends on any real obstruction, not a global
            # optimum of the swept distance. Do not build prisms or subdivide.
            samples["insertion_paths"] += 1
            with sample_measurement(self.ctx, "insertion"):
                for t in ((0., .25, .5, .75, 1.) if speed else (0.,)):
                    hit, _ = position(t)
                    if hit:
                        return dict(hit, sampled=True, poses=len(tested))
            return dict(ok=True, method="sampled insertion", sampled=True, poses=len(tested))
        # Facing retains every boundary face except walls parallel to this
        # axis. If no retained face enters the swept slab, the fixed solid's
        # section is constant throughout it. Every translated intersection
        # is then congruent, even for toothed sections with several bores.
        if not tool and cb is not None and np.count_nonzero(delta) == 1:
            left, right = box[:, axis]
            if all(np.all((faces[:, 1, axis] < left) | (faces[:, 0, axis] > right))
                   for faces in cb.boxes.values()):
                hit, _ = position(1.)
                return hit or dict(ok=True, method="uniform_section", axis=axis)
        for t in ((1., 0., (lo + hi) / 2) if speed else (0.,)):
            hit, _ = position(t)
            if hit:
                return hit
        if speed == 0:
            return dict(ok=True, method="stationary", **({"gap_mm": position(0.)[1]} if tool else {}))

        for body, target, p, q in ((moving, fixed, start, end), (fixed, moving, -start, -end)):
            try:
                cover = _cylinder_cover(body, p, q)
                if cover is not None and _cover_clear(cover, target, gap):
                    return dict(ok=True, method="cylinder_cover")
            except Exception:
                continue

        # The union of the start solid and all forward face prisms is the
        # exact translation sweep. Reversing the relative frame exchanges
        # moving/fixed roles, useful when only one member is prismatic.
        for reverse in (False, True):
            mover, target, shift, travel = (b, a, -start, -delta) if reverse else (a, b, start, delta)
            try:
                pieces = self._pieces(mover, shift, travel)
                if not pieces:
                    continue
                volume_bound = 0.
                for piece, face in pieces:
                    if _apart(bounds(piece), self.box(target), gap):
                        continue
                    if tool:
                        distance, p, _ = nearest(piece, self.shapes[target])
                        if not math.isfinite(distance):
                            raise ValueError("工具距离未解")
                        if distance > gap:
                            continue
                        t = 0. if face is None else float(np.clip((p @ face[0] - face[1]) / face[2], 0, 1))
                        hit, _ = position(t)
                        if hit:
                            return hit
                        # The complete swept tool is a closed union; a point
                        # on it violating strict clearance is itself evidence.
                        if reverse:
                            p += start + t * delta
                        return dict(ok=False, method="prism", reason="紧固工具扫掠受阻",
                                    gap_mm=distance, point=p.tolist(), interval=[0., 1.])
                    v, solids = _intersection(piece, self.shapes[target])
                    volume_bound += v
                    if v and face is not None:
                        for solid in solids:
                            p = np.asarray(solid.Center().toTuple())
                            hit, _ = position((p @ face[0] - face[1]) / face[2])
                            if hit:
                                return hit
                # An integral over the union bounds every individual pose.
                # The converse is false. Require a pose to report a collision.
                if volume_bound <= VOLUME:
                    return dict(ok=True, method="reverse_prism" if reverse else "prism")
            except Exception:
                continue

        # A blind hole or a transverse cut can prevent construction of an
        # exact prism even though an opposite flat wall lies entirely clear
        # of the other member's swept box. This also handles tangential
        # insertion across a compressed spring end.
        for box0, target, p, q in ((ba, fixed, start, end), (bb, moving, -start, -end)):
            try:
                lower = box0[0] + np.minimum(p, q)
                upper = box0[1] + np.maximum(p, q)
                cover = cq.Solid.makeBox(*(upper - lower), tuple(lower))
                if _cover_clear(cover, target, gap):
                    return dict(ok=True, method="box_cover")
            except Exception:
                continue

        if not tool and np.count_nonzero(delta) == 1:
            for body, target, p, q in ((moving, fixed, start, end), (fixed, moving, -start, -end)):
                try:
                    if _stepped_clear(body, target, p, q, axis):
                        return dict(ok=True, method="stepped_cylinders", axis=axis)
                except Exception:
                    continue

        # Inconclusive sweep enclosures revert to the prescribed finite test.
        # A small positive gap does not trigger further subdivisions.
        for t in _stations(ba, bb, start, end, gap, resolution, ca, cb):
            hit, _ = position(t)
            if hit:
                return hit
        return dict(ok=True, method="insertion_stations", finite_stations=True,
                    resolution_mm=resolution, poses=len(tested))
