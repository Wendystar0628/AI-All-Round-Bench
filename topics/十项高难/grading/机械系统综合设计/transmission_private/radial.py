"""Conservative full-orbit clearance for rigid parts with ruled boundary faces."""

from __future__ import annotations

import math
from multiprocessing.shared_memory import SharedMemory
import pickle

from OCP.BRepAdaptor import BRepAdaptor_Curve

from common.geometry import bounds
from common.resolution import FIT
from transmission.motion import Scene as BaseScene
from transmission.motion_path import X
from transmission.motion_profile import Profile, _edge_r, local_pivot
from transmission.motion_sweep import success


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


def _edge_outer(edge):
    if edge.geomType() != "BSPLINE":
        return _edge_r(edge)[1]
    # A trimmed positive-weight spline is contained in the convex hull of
    # all its poles. BRepAdaptor applies the edge's actual location.
    spline = BRepAdaptor_Curve(edge.wrapped).BSpline()
    if spline.IsPeriodic() or spline.NbPoles() < 2:
        return _edge_r(edge)[1]
    bound = 0.0
    for i in range(1, spline.NbPoles() + 1):
        w = spline.Weight(i)
        y, z = spline.Pole(i).Coord()[1:]
        if not (math.isfinite(w) and w > 0 and math.isfinite(y) and math.isfinite(z)):
            return _edge_r(edge)[1]
        bound = max(bound, math.hypot(y, z))
    return bound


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
    bounds = [_edge_outer(edge) for edge in profile.shape.Edges()]
    if not bounds or not all(math.isfinite(r) and r >= 0 for r in bounds):
        return None
    return max(bounds) + FIT


def separation(pair, required):
    if (not pair.no_overlap or required <= 0 or pair.patches or pair.bands
            or not math.isfinite(pair.d[0]) or pair.d[0] <= required
            or any(t.axis != X or t.end is not None or t.uncertain for t in pair.tracks)):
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


class Scene(BaseScene):
    def __init__(self, ctx, name=None):
        super().__init__(ctx, envelopes=_read(name) if name else None)

    def _projection(self, names, tr, required, patches, bands):
        result, check, near = super()._projection(names, tr, required, patches, bands)
        if result is None and check is not None:
            try:
                result = separation(check, required)
            except Exception:
                # A failed optional bound leaves the normal narrow phase intact.
                result = None
            if result is not None:
                self.counts["radial_hull_certificates"] += 1
        # Only a successful projection can be shared across angular laws.
        # Narrow-phase witnesses and parking arcs always keep their own key.
        if (result and result["ok"] and required and not result.get("sampled")
                and not any(n in self.parked for n in names)):
            result = dict(result, _projection_proved=True)
        return result, check, near
