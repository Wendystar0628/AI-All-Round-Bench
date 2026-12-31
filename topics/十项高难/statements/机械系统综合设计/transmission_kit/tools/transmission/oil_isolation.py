"""Pairwise oil-space separation under rotation and the full piston stroke."""

from __future__ import annotations

import itertools
import math
from dataclasses import dataclass

import numpy as np
from common.model import located
from common.geometry import bounds, nearest
from .context import sample_measurement

from .oil_geometry import (
    AXIS,
    EPS,
    KERNEL,
    SEP,
    OilError,
    Unresolved,
    X,
    annulus,
    axis_distance,
    bbox_gap,
    cut,
    cylinder,
    point,
    radius,
    volume,
)


def _largest(s):
    if s.actual is None or not s.measured:
        raise OilError("unmeasured fluid segment on isolation pair", dependency="wet/" + s.name)
    if s.actual_end is None:
        return s.actual
    d = s.chamber
    # A chamber and both linear PS lip intervals vary monotonically. Their
    # largest envelope over the stroke is exactly one of these two solids.
    reverse = (d["x_face"] - d["x_floor"]) * d["dx"] < 0
    small, large = (s.actual_end, s.actual) if reverse else (s.actual, s.actual_end)
    if volume(cut(small, large)) > EPS:
        raise OilError("chamber not nested over measured piston stroke", segment=s.name)
    return large


@dataclass
class Range:
    x0: float
    x1: float
    ri: float
    ro: float


def _range(t, s, shape, center):
    ref = (s, tuple(center[1:]))
    if ref in t.range_cache:
        return t.range_cache[ref]
    box = bounds(shape)
    offset = np.maximum(abs(box[0, 1:] - center[1:]), abs(box[1, 1:] - center[1:]))
    high = float(np.linalg.norm(offset))
    # Tight analytic upper bounds on measured operation solids. The whole
    # wet boundary was checked for machining coverage before using these.
    if s.chamber:
        delta = float(np.linalg.norm(np.subtract(s.chamber["yz"], center[1:])))
        high = min(high, delta + float(s.chamber["wet_ro"]))
        low = max(0.0, float(s.chamber["wet_ri"]) - delta, delta - float(s.chamber["wet_ro"]))
    else:
        low = axis_distance(shape, center)
        maximum = []
        for feature in s.features.values():
            g = feature.data
            if feature.kind == "drill" and feature.valid:
                maximum.append(max(radius(g[q], center) for q in ("start", "stop")) + g["radius"])
            elif feature.kind == "annulus" and feature.valid:
                maximum.append(
                    max(radius(g[q], center) for q in ("a", "b"))
                    + max(g["ro"], g.get("opposite_r", 0.0))
                )
            else:
                maximum.append(high)
        if maximum and s.valid:
            high = min(high, max(maximum))
    result = Range(float(box[0, 0]), float(box[1, 0]), low, high)
    t.range_cache[ref] = result
    return result


def _gap(a, b, d=0.0):
    axial = max(0.0, a.x0 - b.x1, b.x0 - a.x1)
    radial = max(0.0, d - a.ro - b.ro, a.ri - d - b.ro, b.ri - d - a.ro)
    return math.hypot(axial, radial)


def _tool_profiles(t, s, center, outer):
    """Cover each verified tool by meridian rectangles over a full revolution.

    The whole-segment cylinder can be very loose for a long gallery with a
    radial branch. Localizing each operation avoids fine angular subdivisions.
    """
    ref = (s, tuple(center[1:]))
    if ref in t.profiles:
        return t.profiles[ref]
    if s.chamber is not None or not s.valid or not s.measured:
        return [outer]
    ranges = []

    def add(x0, x1, ri, ro):
        bound = Range(max(x0, outer.x0), min(x1, outer.x1), max(ri, outer.ri), min(ro, outer.ro))
        if bound.x1 > bound.x0 and bound.ro > bound.ri:
            ranges.append(bound)

    for feature in s.features.values():
        g = feature.data
        if feature.kind == "drill":
            r = g["radius"]
            n = g["axis"]
            dx = r * float(np.linalg.norm(n[1:]))
            a, b = g["start"], g["stop"]
            count = 8 if 0.001 < abs(n[0]) < 0.999999 else 1
            for i in range(count):
                p = a + (b - a) * (i / count)
                q = a + (b - a) * ((i + 1) / count)
                v, w = p[1:] - center[1:], q[1:] - center[1:]
                tangent = w - v
                f = float(np.clip(-(v @ tangent) / max(float(tangent @ tangent), 1e-30), 0.0, 1.0))
                lo = float(np.linalg.norm(v + f * tangent))
                hi = max(float(np.linalg.norm(v)), float(np.linalg.norm(w)))
                # rho²=|p|²+2p.u+|u_yz|². The displacement u belongs to
                # the disk perpendicular to the bore. The projection of
                # p onto that disk bounds the linear term at both ends.
                cross = max(float(np.linalg.norm(np.cross([0.0, *y], n))) for y in (v, w))
                ri = max(0.0, lo - r, math.sqrt(max(0.0, lo * lo - 2 * r * cross)))
                ro = math.sqrt(hi * hi + 2 * r * cross + r * r)
                add(min(p[0], q[0]) - dx, max(p[0], q[0]) + dx, ri, ro)
        elif feature.kind == "annulus" and np.linalg.norm(g["axis"][1:]) <= 1e-12:
            offset = radius(g["a"], center)

            def slot(x0, x1, ri, ro):
                add(x0, x1, max(0.0, ri - offset, offset - ro), ro + offset)

            slot(*sorted([g["a"][0], g["b"][0]]), g["ri"], g["ro"])
            if "footprint" in g:
                slot(*g["seal_edges"], *sorted([g["land"], g["opposite_r"]]))
        else:
            for piece in (feature.shape, *feature.extra):
                b = bounds(piece)
                add(
                    b[0, 0],
                    b[1, 0],
                    axis_distance(piece, center),
                    float(np.linalg.norm(np.max(abs(b[:, 1:] - center[1:]), axis=0))),
                )
    t.profiles[ref] = ranges or [outer]
    return t.profiles[ref]


def _tight_bound(t, s, q, a, b, axis, u, v):
    first, second = _tool_profiles(t, s, axis, u), _tool_profiles(t, q, axis, v)
    gaps = [(_gap(left, right), i, j) for i, left in enumerate(first) for j, right in enumerate(second)]
    lower = min(d for d, _, _ in gaps)
    if lower + EPS >= SEP:
        return lower
    # A curved bore can be shorter than its nominal tool solid. Recheck
    # the few ambiguous rectangles against the finite opposing B-rep.
    near = [{k[side] for k in gaps if k[0] + EPS < SEP} for side in (1, 2)]
    outside = min((d for d, _, _ in gaps if d + EPS >= SEP), default=math.inf)
    for side in sorted(range(2), key=lambda j: len(near[j])):
        if len(near[side]) > 5:
            continue
        result = outside
        for index in sorted(near[side]):
            part = (first, second)[side][index]
            if min(part.x1 - part.x0, part.ro - part.ri) < KERNEL:
                result = 0.0
                break
            p, r = [np.array([x, *axis[1:]]) for x in (part.x0, part.x1)]
            probe = annulus(p, r, part.ri, part.ro) if part.ri > KERNEL else cylinder(p, r, part.ro)
            result = min(result, float(nearest((b, a)[side], probe)[0]))
            if result + EPS < SEP:
                break
        if result + EPS >= SEP:
            return result
    return lower


def _axis(ctx, body):
    if body not in ctx.axes:
        raise OilError("no measured oil-host rotation axis", dependency=f"body/{body}")
    return point(ctx.axes[body])


def _about_parent(t, s, shape):
    b = s.body
    ctx = t.ctx
    axis = _axis(ctx, b)
    r = _range(t, s, shape, axis)
    if ctx.bodies[b]["motion"] == "carried":
        origin = _axis(ctx, ctx.bodies[b]["parent"])
        d = radius(axis, origin)
        return origin, Range(r.x0, r.x1, max(0.0, r.ri - d, d - r.ro), d + r.ro)
    return axis, r


def _annular_pair(t, s, q):
    # The two sides of a single piston are not independently compressible.
    # Each pressure annulus is the union of three meridian rectangles. The
    # two X endpoints of each are affine in the common stroke fraction.
    def strips(seg):
        d = seg.chamber
        data = t.ctx.element_data.get(d["element"], {}).get("seals", {})
        if any(name not in data for name in d["seals"]):
            raise OilError("PS guide strokes unavailable for coupled chambers",
                           dependency="element/" + d["element"])
        i, o = [data[n] for n in d["seals"]]
        for ri, ro, end, dx in (
            (i["cylinder_r"], i["piston_r"], i["wet_x"], i["dx"]),
            (i["piston_r"], o["piston_r"], d["x_face"], d["dx"]),
            (o["piston_r"], o["cylinder_r"], o["wet_x"], o["dx"]),
        ):
            a, b = (d["x_floor"], 0.0), (end, dx)
            yield ri, ro, *sorted([a, b])

    offset = math.dist(s.chamber["yz"], q.chamber["yz"])
    if offset > AXIS + EPS:
        raise OilError("coupled pressure chambers not coaxial")
    best = math.inf
    for (ri, ro, a, b), (ui, uo, c, d) in itertools.product(strips(s), strips(q)):
        # Axis acceptance does not erase eccentricity from the clearance.
        # Annuli are disjoint only by external separation or containment.
        radial = max(0.0, offset - ro - uo, ri - uo - offset, ui - ro - offset)
        lines = [(0.0, 0.0), (a[0] - d[0], a[1] - d[1]), (c[0] - b[0], c[1] - b[1])]
        candidates = [0.0, 1.0]
        for (x, k), (y, slope) in itertools.combinations(lines, 2):
            if k != slope and 0 < (x - y) / (slope - k) < 1:
                candidates.append((x - y) / (slope - k))
        axial = min(max(x + u * k for x, k in lines) for u in candidates)
        best = min(best, math.hypot(radial, axial))
    return best


# Seventy-two stations and one interleaved midpoint per sector.
STATIONS = 144


def _drill_rays(seg, origin):
    rays = set()
    for feature in seg.features.values():
        if feature.kind == "drill" and feature.valid:
            for end in ("start", "stop"):
                y, z = feature.data[end][1:] - origin[1:]
                if math.hypot(y, z) > KERNEL:
                    rays.add(math.atan2(z, y))
    return rays


def _distance(a, b):
    gap = float(nearest(a, b)[0])
    if not math.isfinite(gap) or gap < 0:
        raise ValueError("invalid oil clearance measurement")
    return gap


def _rotational_interval(a, b, origin, first=(), second=()):
    """Measure one relative revolution plus alignments of real drill ends."""
    from .motion_path import Track
    angles = {math.tau * i / STATIONS for i in range(STATIONS)}
    angles.update((u-v) % math.tau for u in first for v in second)
    turn = Track(center=tuple(origin[1:]), angle=(0., 1.))
    best = math.inf
    for count, angle in enumerate(sorted(angles), 1):
        other = located(b, turn.matrix(angle, 0.)) if angle else b
        best = min(best, _distance(a, other))
        if best == 0:
            break
    return best, count


def _linked_stations(a, b, paths):
    """The two hosts and their carriers follow one shared drive position."""
    best = math.inf
    count = 0
    for u, v in dict.fromkeys(paths):
        times = {i / STATIONS for i in range(STATIONS + 1)}
        span = max(abs(y - x) for x, y in (u.angle, v.angle, u.orbit, v.orbit))
        if span > math.tau:
            # Also cover the fastest first revolution if every grid step
            # happens to be an integer number of turns.
            times.update(i * math.tau / (8 * span) for i in range(1, 9))
        for t in sorted(times):
            gap = _distance(located(a, u.matrix(t, 0.)), located(b, v.matrix(t, 0.)))
            best = min(best, gap)
            count += 1
            if best == 0:
                return best, count
    return best, count


def _rotation_samples(a, b, origin, paths=()):
    """One relative revolution, or synchronized poses on measured drive paths."""
    minimum = math.inf
    for i in range(16):
        if paths:
            u, v = paths[i % len(paths)]
            # Large integer drive ratios may alias a uniform input-angle grid.
            t = (i * .6180339887498949) % 1.
            x, y = located(a, u.matrix(t, 0.)), located(b, v.matrix(t, 0.))
        else:
            x = a
            y = b if not i else b.rotate(tuple(origin), tuple(origin + X), 360. * i / 16)
        minimum = min(minimum, _distance(x, y))
    return minimum


def _pair(t, s, q):
    ctx = t.ctx
    a, b = t.largest[s], t.largest[q]
    if s.chamber and q.chamber and s.chamber["element"] == q.chamber["element"]:
        d = _annular_pair(t, s, q)
        return d, d, "coupled_piston", 1
    if t.fixed(s.host, q.host):
        d = _distance(a, b)
        return d, d, "rigid", 1
    m, n = [ctx.bodies.get(z.body, {}).get("motion") for z in (s, q)]
    if m not in ("spin", "base", "carried") or n not in ("spin", "base", "carried"):
        raise OilError("unverified relative motion of two fluid hosts", dependency="body motion")
    if m == n == "base" or s.body == q.body:
        raise OilError("claimed same-body fluid hosts are not joined", dependency="rigid_group")
    axis = None
    if m == "spin" and n == "base":
        axis = _axis(ctx, s.body)
    elif m == "base" and n == "spin":
        axis = _axis(ctx, q.body)
    elif m == "carried" and ctx.bodies[s.body]["parent"] == q.body:
        axis = _axis(ctx, s.body)
    elif n == "carried" and ctx.bodies[q.body]["parent"] == s.body:
        axis = _axis(ctx, q.body)
    elif m == n == "spin":
        p, r = _axis(ctx, s.body), _axis(ctx, q.body)
        if radius(p, r) <= KERNEL:
            axis = p
    if axis is not None:
        u, v = _range(t, s, a, axis), _range(t, q, b, axis)
        lower = _gap(u, v)
        if lower + EPS >= SEP:
            return lower, None, "annular_envelope", 0
        if (
            s.chamber
            and radius(np.array([0.0, *s.chamber["yz"]]), axis) <= KERNEL
            or q.chamber
            and radius(np.array([0.0, *q.chamber["yz"]]), axis) <= KERNEL
        ):
            d = _distance(a, b)
            return d, d, "full_revolution_symmetry", 1
        tighter = _tight_bound(t, s, q, a, b, axis, u, v)
        if tighter + EPS >= SEP:
            return tighter, None, "machining_envelopes", 0
        samples = getattr(ctx, "score_samples", None)
        if samples is not None:
            samples["oil_rotations"] += 1
            with sample_measurement(ctx, "oil"):
                sample = _rotation_samples(a, b, axis)
            # No certified lower bound between samples.
            return None, sample, "sampled_rotation", 16
        sample, calls = _rotational_interval(
            a, b, axis, _drill_rays(s, axis), _drill_rays(q, axis)
        )
        return None, sample, "relative_stations", calls
    # Overlap of independent envelopes is not a collision. Measure both
    # pieces on the same drive, never the Cartesian product of rotations.
    if n == "base":
        p, u = _about_parent(t, s, a)
        r, v = p, _range(t, q, b, p)
    elif m == "base":
        r, v = _about_parent(t, q, b)
        p, u = r, _range(t, s, a, r)
    else:
        p, u = _about_parent(t, s, a)
        r, v = _about_parent(t, q, b)
    lower = _gap(u, v, radius(p, r))
    if lower + EPS >= SEP:
        return lower, None, "independent_rotation_envelopes", 0
    from .motion_path import _body, drive
    samples = getattr(ctx, "score_samples", None)
    paths = []
    for name in dict.fromkeys((*ctx.duty, "N")):
        state = ctx.states.get(name, {})
        if not state.get("solved"):
            continue
        for output in ((False, True) if name == "N" else (False,)):
            rates = state.get("speed_out" if output else "speed") or {}
            required = {z.body for z in (s, q) if ctx.bodies[z.body]["motion"] != "base"}
            required.update(ctx.bodies[z.body]["parent"] for z in (s, q)
                            if ctx.bodies[z.body]["motion"] == "carried")
            if not required.issubset(rates):
                raise OilError("missing drive rates for oil host", dependency=f"kinematics/{name}")
            stage = drive(ctx, name, output=output, pressure={})
            paths.append((_body(ctx, stage, s.body), _body(ctx, stage, q.body)))
    if not paths:
        raise OilError("no measured joint motion for oil separation", dependency="kinematics")
    if samples is not None:
        samples["oil_rotations"] += 1
        with sample_measurement(ctx, "oil"):
            sample = _rotation_samples(a, b, None, paths)
        return None, sample, "sampled_joint_rotation", 16
    sample, calls = _linked_stations(a, b, paths)
    return None, sample, "linked_stations", calls


def _box_gap(t, s, q):
    ab, bb = t.actual_boxes[s], t.actual_boxes[q]
    # X is invariant under every admitted oil-host rotation.
    d = max(
        0.0,
        min(a[0, 0] for a in ab) - max(b[1, 0] for b in bb),
        min(b[0, 0] for b in bb) - max(a[1, 0] for a in ab),
    )
    if t.fixed(s.host, q.host):
        d = max(d, min(bbox_gap(a, b) for a, b in itertools.product(ab, bb)))
    return d


def prepare(t):
    t.largest, t.range_cache, t.profiles = {}, {}, {}
    for s in t.segments.values():
        try:
            t.largest[s] = _largest(s)
        except OilError as exc:
            t.emit(s, "sweep", None, False, reason=str(exc), **exc.values)
        except Exception as exc:
            t.emit(s, "sweep", None, False, reason=str(exc), unresolved=True,
                   checker_error=type(exc).__name__)
    checks = getattr(t.ctx, "checks", None)
    if checks is not None:
        # Only a pair involving an altered or invalid segment needs local
        # handling. Other pairs still match the immutable worker snapshot.
        shared = {s for s in t.largest if s.measured and s.valid and not s.reconstructed}
        jobs = []
        for c, other in itertools.combinations(t.circuits.values(), 2):
            for s, q in itertools.product(c.segments.values(), other.segments.values()):
                if s in shared and q in shared and _box_gap(t, s, q) < SEP - EPS:
                    jobs.append(((s.name, t.largest[s] is s.actual_end, s.measured),
                                 (q.name, t.largest[q] is q.actual_end, q.measured)))
        return checks.separation(jobs)
    return None


def isolation(t, work=None):
    if not hasattr(t, "largest"):
        work = prepare(t)
    precomputed = {} if work is None else dict(work)
    for c, other in itertools.combinations(t.circuits.values(), 2):
        closest, minimum = {}, math.inf
        sampled = False
        gaps, checks, tested, separate = [], 0, 0, True
        fault = None
        violation = False
        witness = math.inf
        for s, q in itertools.product(c.segments.values(), other.segments.values()):
            if s not in t.largest or q not in t.largest:
                gaps.append(dict(segments=[s.name, q.name], dependency="sweep"))
                separate = False
                continue
            tests = 0
            d = _box_gap(t, s, q)
            if d >= SEP - EPS:
                lower, sample, method = d, None, "bounding_box"
            else:
                try:
                    prior = precomputed.get((s.name, q.name))
                    if isinstance(prior, OilError):
                        raise prior
                    lower, sample, method, tests = prior if prior is not None else _pair(t, s, q)
                except Exception as exc:
                    if isinstance(exc, Unresolved) or not isinstance(exc, OilError):
                        fault = type(exc).__name__
                    separate = False
                    gaps.append(dict(segments=[s.name, q.name], reason=str(exc),
                                     **getattr(exc, "values", {})))
                    continue
            tested += 1
            checks += tests
            sampled |= lower is None
            distance = sample if lower is None else lower
            separate &= distance > EPS
            violation |= sample is not None and sample + EPS < SEP
            if sample is not None:
                witness = min(witness, sample)
            if distance < minimum:
                minimum = distance
                closest = dict(
                    segments=[s.name, q.name],
                    parts=[s.host, q.host],
                    method=method,
                    lower_bound_mm=lower,
                    measured_mm=sample,
                )
        ok = bool(tested and minimum + EPS >= SEP and not gaps and not violation)
        separate = bool(separate and tested)
        # A complete station test can decide a score but is not a
        # certificate for intermediate angles. An incomplete set of
        # physical domains cannot earn credit for a positive gap.
        complete = bool(tested and not gaps and math.isfinite(minimum))
        certificate = minimum if complete and not sampled else None
        gap_only = bool(complete and separate and violation)
        for first, second in [(c, other), (other, c)]:
            first.isolated &= ok
            first.separate &= separate
            info = dict(
                peer_circuit=second.name,
                min_value=SEP,
                pairs=tested,
                distance_tests=checks,
                separate=separate,
                certified_lower_mm=certificate,
                witness_upper_mm=witness if math.isfinite(witness) else None,
                separation_only=gap_only,
                **closest,
            )
            if sampled:
                info.update(sampled=True, sampled_min_mm=witness if complete else None)
            if math.isfinite(minimum):
                info["value"] = witness if sampled and complete else minimum
            if not ok:
                info["reason"] = (
                    "minimum circuit separation violated"
                    if violation
                    else "circuit separation not certified"
                )
                if gaps or not tested:
                    info["intervals"] = gaps
                    dependencies = sorted({g["dependency"] for g in gaps if "dependency" in g})
                    if dependencies or not tested and not gaps:
                        info["dependency"] = ", ".join(dependencies) or "segments"
                    if fault:
                        info.update(checker_error=fault, unresolved=True)
                    elif getattr(t.ctx, "score_samples", None) is not None:
                        info["unresolved"] = True
            t.emit(first, "isolation", second.name, ok, **info)
