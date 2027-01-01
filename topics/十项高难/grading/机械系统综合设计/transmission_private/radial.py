"""Conservative full-orbit clearance for rigid parts with ruled boundary faces."""

from __future__ import annotations

import math
from multiprocessing.shared_memory import SharedMemory
import pickle

import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Curve

from common.geometry import bounds
from common.resolution import FIT
from transmission.motion import Scene as BaseScene
from transmission.motion_faces import FaceSearch, Station, _gaps as box_gaps
from transmission.motion_local import _data, _gaps, _separation
from transmission.motion_path import X
from transmission.motion_profile import GAP, MIN_GAP, TOL, Profile, _edge_r, local_pivot
from transmission.motion_sweep import Sweep, success


def _measure(ctx, name):
    """Precompute common X projections from the same immutable worker scene."""
    solid = ctx.world[name]
    try:
        box = bounds(solid)
    except Exception:
        return None
    centers = {(0., 0., 0.)}
    try:
        pivot = local_pivot(solid)
        centers.add((0., *pivot))
    except Exception:
        pivot = None
    axis = ctx.axes.get(ctx.body_of.get(name))
    if axis is not None:
        centers.add((0., *map(float, axis[1:])))
    profiles = {}
    for origin in sorted(centers):
        try:
            p = Profile(solid, X, origin)
            profiles[origin] = p.faces, p.cells, p.round, p.prismatic
        except Exception:
            # Leave failed or unsupported projections to the usual verifier.
            continue
    return box, pivot, profiles


def _prefetch(name):
    from .parallel import _inspection
    return name, _measure(_inspection.ctx, name)


def prefetch(checks, ctx):
    """One pool job per part, overlapping the coordinator's other checks."""
    if getattr(checks, "_envelopes", None) is None and not hasattr(checks, "_profile_jobs"):
        checks._profile_jobs = checks.pool.map(_prefetch, sorted(ctx.world))


def publish(checks, scene=None):
    """Share only numerical data, never serialized CAD shapes or answer files."""
    block = getattr(checks, "_envelopes", None)
    if block is not None:
        return block.name
    jobs = getattr(checks, "_profile_jobs", None)
    if jobs is None:
        return None
    checks._profile_jobs = None
    table = {name: data for name, data in jobs if data is not None}
    if not table:
        return None
    if scene is not None:
        scene.index_radii(table)
    data = pickle.dumps(table, protocol=5)
    try:
        block = SharedMemory(create=True, size=len(data))
    except OSError:
        return None
    checks._envelopes = block
    block.buf[:] = data
    checks.log("shared motion profiles", sum(len(v[2]) for v in table.values()),
               "parts", len(table), "bytes", len(data))
    return block.name


def _read(name):
    block = SharedMemory(name=name)
    try:
        return pickle.loads(block.buf)
    finally:
        block.close()


def close(checks):
    block = getattr(checks, "_envelopes", None)
    if block is not None:
        checks._envelopes = None
        block.close()
        block.unlink()


def _spline_hull(edge):
    """Axial and radial enclosure in the profile's own shaft frame."""
    if edge.geomType() != "BSPLINE":
        return None
    spline = BRepAdaptor_Curve(edge.wrapped).BSpline()
    if spline.IsPeriodic() or spline.NbPoles() < 2:
        return None
    # With positive weights the entire trimmed curve lies in the convex
    # hull of the located poles. Radius is convex; its projection onto
    # any fixed unit vector is a lower bound, including between poles.
    poles = []
    for i in range(1, spline.NbPoles() + 1):
        p, w = spline.Pole(i).Coord(), spline.Weight(i)
        if w <= 0 or not all(map(math.isfinite, (*p, w))):
            return None
        poles.append(p)
    x, y, z = zip(*poles)
    radii = list(map(math.hypot, y, z))
    r = min(radii)
    j = radii.index(r)
    low = min((y[j]*u + z[j]*v)/r for u, v in zip(y, z)) if r else 0.
    return min(x), max(x), max(0., low), max(radii)


def outer_radius(profile):
    """A closed solid reaches its largest radius on its boundary.

    Each point of a bounded plane, cylinder or linear extrusion face lies
    on a straight generator ending on the trimmed boundary. The radius is
    convex along that line, so the largest edge radius covers every face.
    """
    if profile.axis != X or not profile.brep or any(
        f.geomType() not in {"PLANE", "CYLINDER", "EXTRUSION"} for f in profile.brep
    ):
        return None
    if not profile.shape.isValid() or len(profile.shape.Solids()) != 1:
        return None
    radii = [(_spline_hull(edge) or _edge_r(edge))[-1] for edge in profile.shape.Edges()]
    if not radii or not all(math.isfinite(r) and r >= 0 for r in radii):
        return None
    return max(radii) + FIT


def _face_hulls(profile):
    """Tighten the finite faces, leaving the original topology and witnesses intact."""
    if hasattr(profile, "_face_hulls"):
        return profile._face_hulls
    edges, cells = {}, []
    for f, face in zip(profile.faces, profile.brep, strict=True):
        if f.kind != "end" and not (f.kind == "side" and face.geomType() == "EXTRUSION"):
            cells.append(f.cell)
            continue
        # A straight axial generator reaches the trim at the same radius.
        # On a planar cap the minimum can also be at the axis: preserve
        # the original face classifier's zero in that case.
        trim = face.Edges()
        for e in trim:
            if e not in edges:
                edges[e] = _spline_hull(e) or (*bounds(e)[:, 0], *_edge_r(e))
        a, b, u, v = zip(*(edges[e] for e in trim))
        lo, hi = f.lo, f.hi
        if f.kind == "side":
            lo, hi = max(lo, min(a)), min(hi, max(b))
        ri, ro = max(f.ri, min(u)) if f.ri else 0., min(f.ro, max(v))
        if lo > hi or ri > ro:
            raise ValueError("inconsistent finite face enclosure")
        cells.append((lo, hi, ri, ro))
    profile._face_hulls = cells
    return cells


def _band_separation(pair, required, candidates):
    """Exclude only proven products, even when a finite sweep is still needed."""
    if (required != GAP or len(pair.bands) != 1 or len(pair.patches) != 1
            or any(p.axis != X for p in pair.profiles)):
        return None
    band, = pair.bands
    patch = band.patch
    if patch not in pair.certified or patch != pair.patches[0]:
        return None
    tables, work, spans = [], [], []
    for profile, shift, ids, rim in zip(pair.profiles, pair.shifts,
                                        (patch.left, patch.right), band.rims):
        cells = _face_hulls(profile)
        tables.append(_data(cells, shift))
        x0, x1 = rim["x_mm"]
        # A land continuing past the measured rim stays ordinary. It may
        # be harmless, but must clear the other part on its own merits.
        valid = {k for k in ids if profile.faces[k].kind in ("wall", "side")
                 and x0-TOL <= cells[k][0] < cells[k][1] <= x1+TOL}
        if not valid:
            return None
        work.append(valid)
        # Actual trim vertices witness the axial depth, unlike a padded box.
        limits = [[v.X for v in profile.brep[k].Vertices()] for k in valid]
        spans.append((max(map(min, limits)), min(map(max, limits))))
    # Every opposing pair must overlap throughout the stroke. Subfaces
    # on the SAME part need not overlap each other.
    if any(pair._delta(i, spans[i][0], 1-i, spans[1-i][1]) >= -TOL for i in (0, 1)):
        return None
    # Only a finite lower bound can exclude a product.
    gaps = _gaps(*_separation(*tables, pair.d, pair.error))
    if not np.isfinite(gaps).all():
        return None
    near = gaps < MIN_GAP + FIT
    # Reuse the finite transition rule on the unmasked product. A nearby
    # non-working exit, including a shoulder or a bore, blocks the proof.
    left, right = work
    a = pair._prism_ends(0, left, right, near, common=True)
    b = pair._prism_ends(1, right, left, near.T, common=True)
    near[np.ix_([*left, *a], [*right, *b])] = False
    if candidates is not None:
        candidates &= near
        near = candidates
    if not near.any():
        return success("continuous tooth phase and finite radial hulls", required)
    return None


def separation(pair, required, candidates=None):
    if (not pair.no_overlap or required <= 0 or not all(map(math.isfinite, pair.d))
            or any(t.axis != X or t.end is not None or t.uncertain for t in pair.tracks)):
        return None
    if pair.patches or pair.bands:
        return _band_separation(pair, required, candidates)
    if pair.d[0] <= required:
        return None
    radii = []
    for profile in pair.profiles:
        if not hasattr(profile, "_certified_radius"):
            profile._certified_radius = outer_radius(profile)
        if profile._certified_radius is None:
            return None
        radii.append(profile._certified_radius)
    lower = pair.d[0] - math.fsum(radii)
    if lower >= required:
        return success("full orbit, ruled-face radial hulls", lower,
                       center_min_mm=pair.d[0], outer_radii_mm=radii)
    return None


class _ShaftSearch(FaceSearch):
    """Bound the actual trims along the line of centres at each original pose."""

    def station(self, matrices, moved):
        s = super().station(matrices, moved)
        y, z = (s.frames[1] - s.frames[0])[1:3, 3]
        distance = math.hypot(y, z)
        if not len(s.i) or not distance:
            return s
        # Rotating the old boxes inflates both the gear and the full ring.
        # Re-box only the surviving tiles in one common orthonormal frame.
        rotate = np.eye(4)
        rotate[1:3, 1:3] = np.array([[y, z], [-z, y]]) / distance
        boxes = []
        for side, frame, indices in zip(s.sides, s.frames, (s.i, s.j)):
            transform = rotate @ frame
            ids, inverse = np.unique(indices, return_inverse=True)
            bb = np.stack([bounds(moved(side.tiles[k], transform)) for k in ids])
            boxes.append(bb[inverse])
        # Keep original order, tie-breaking and world-space witnesses.
        keep = ~(box_gaps(*boxes) >= MIN_GAP + FIT)
        return Station(s.sides, s.frames, moved, s.i[keep], s.j[keep], s.lower[keep], s.axial)


class Scene(BaseScene):
    def __init__(self, ctx, name=None):
        super().__init__(ctx, envelopes=_read(name) if name else None)

    def _projection(self, names, tr, required, patches, bands):
        result, check, near = super()._projection(names, tr, required, patches, bands)
        if result is None and check is not None:
            try:
                result = separation(check, required, near)
                if result is not None:
                    self.counts["radial_hull_certificates"] += 1
                elif required and check.no_overlap and check.certified and check.d[0] > 0:
                    sweep = Sweep([self.ctx.world[n] for n in names], [self.boxes[n] for n in names],
                                  check, near, required)
                    sweep.search = _ShaftSearch(check.profiles, near)
                    self.counts["sweeps"] += 1
                    # Finite stations never certify a different angular law.
                    return sweep.run(names, self.sample_surfaces), check, near
            except Exception:
                # Failure of either optional proof leaves the full sweep intact.
                result = None
        # Only a successful projection can be shared across angular laws.
        # Narrow-phase witnesses and parking arcs always keep their own key.
        if (result and result["ok"] and required and not result.get("sampled")
                and not any(n in self.parked for n in names)):
            result = dict(result, _projection_proved=True)
        return result, check, near
