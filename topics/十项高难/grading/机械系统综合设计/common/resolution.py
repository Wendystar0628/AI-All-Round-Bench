"""Engineering length resolution (mm). Do not round source poses or accumulate slack."""

import math

import numpy as np

ASSEMBLY = 0.01
FIT = 0.001
# Numerical tie guard for subtraction of coordinates, never a fit tolerance.
ROUND_OFF = 1e-9
# A residual body below a cube of the working resolution has no useful
# volume measurement. A broad flat contact is assessed by depth first.
VOLUME = FIT ** 3


def assembly_threshold(reading):
    """Lowest raw distance whose nearest 0.01 mm reading reaches this mark."""
    return reading - ASSEMBLY / 2 - ROUND_OFF


def clear_boxes(a, b, resolution=FIT):
    """Upper bound on intrusion from opposed support planes, not box thickness."""
    return bool(np.any(a[0] >= b[1] - resolution) or np.any(b[0] >= a[1] - resolution))


def _thin_layer(solid, resolution):
    """Check the short direction of the actual intersection, ignoring display meshes."""
    from OCP.Bnd import Bnd_Box, Bnd_OBB
    from OCP.BRepBndLib import BRepBndLib
    from OCP.TopLoc import TopLoc_Location
    from OCP.gp import gp_Ax3, gp_Dir, gp_Pnt, gp_Trsf

    box = Bnd_OBB()
    BRepBndLib.AddOBB_s(solid.wrapped, box, False, False, False)
    if box.IsVoid():
        raise ValueError("empty oriented material bounds")
    half, direction = min(((box.XHSize(), box.XDirection()), (box.YHSize(), box.YDirection()),
                           (box.ZHSize(), box.ZDirection())), key=lambda v: v[0])
    if 2*half <= resolution:
        return True
    if 2*half > resolution + 1.e-6:
        return False
    # Curved trims can add OCCT box padding. Re-read a borderline layer
    # along the same normal without counting that padding as material.
    tr = gp_Trsf()
    tr.SetTransformation(gp_Ax3(gp_Pnt(), gp_Dir(direction)))
    measured = Bnd_Box()
    BRepBndLib.AddOptimal_s(solid.wrapped.Moved(TopLoc_Location(tr)), measured, False, False)
    values = measured.Get()
    return values[5]-values[2] <= resolution + 1.e-9


def material_overlap(solids, bounds, resolution=FIT):
    """Total resolved overlap and its largest retained witness component."""
    retained = []
    for solid in solids:
        x, y, z = np.ptp(bounds(solid), axis=0)
        if not math.isfinite(x+y+z):
            raise ValueError("invalid material bounds")
        if min(x, y, z) <= resolution:
            continue
        volume = abs(float(solid.Volume()))
        if not math.isfinite(volume) or volume <= 0:
            raise ValueError("invalid common volume")
        # In any direction a box projects to area <= ||(xy, yz, zx)||.
        # A thicker intersection therefore needs no oriented-box computation.
        if volume <= resolution*math.hypot(x*y, y*z, z*x) and _thin_layer(solid, resolution):
            continue
        # A long circumferential layer is not bounded by a flat slab.
        if radial_contact(solid, resolution):
            continue
        retained.append((volume, solid))
    return (math.fsum(v for v, _ in retained),
            max(retained, key=lambda entry: entry[0])[1] if retained else None)


def radial_contact(solid, resolution=FIT):
    """Prove that a common solid lies in one thin cylindrical layer.

    A closed shell can be long and have a large ordinary bounding box. Bound
    the actual radial span of its side walls, including any axial lead-in.
    A cap must close on those walls and exclude the axis, otherwise it could
    be a solid plug or the bottom of a blind bore.
    """
    from OCP.BRepAdaptor import BRepAdaptor_Surface
    from OCP.BRepClass import BRepClass_FaceClassifier
    from OCP.TopAbs import TopAbs_OUT
    from OCP.gp import gp_Pnt

    walls, caps = [], []
    reference = None
    for face in solid.Faces():
        kind = face.geomType()
        if kind == "PLANE":
            caps.append(face)
            continue
        if kind not in ("CYLINDER", "CONE"):
            return False
        surface = BRepAdaptor_Surface(face.wrapped)
        if kind == "CYLINDER":
            support = surface.Cylinder()
            radius, angle = support.Radius(), 0.
        else:
            support = surface.Cone()
            radius, angle = support.RefRadius(), support.SemiAngle()
        p = np.asarray(support.Location().Coord())
        d = np.asarray(support.Axis().Direction().Coord())
        if reference is None and kind == "CYLINDER":
            reference = p, d
        walls.append((face, p, d, radius, angle, support))
    if reference is None or len(walls) < 2:
        return False

    origin, axis = reference
    lo, hi = math.inf, 0.
    for face, p, d, radius, angle, support in walls:
        # Each circle projects to an ellipse. The centre displacement and
        # both semiaxes bound its radius. Extremes occur at trim V limits.
        factor = abs(float(axis @ d))
        u0, u1, v0, v1 = face.uvBounds()
        low, high = math.inf, 0.
        for v in (v0, v1):
            r = radius + v * math.sin(angle)
            shift = math.hypot(*np.cross(p - origin + d * (v * math.cos(angle)), axis))
            low, high = min(low, r*factor - shift), max(high, r + shift)
        if angle == 0 and high - low > resolution and u1-u0 < math.tau:
            # Eccentric mating cylinders often intersect only in a crescent.
            # Bound the actual trimmed arc, not its unused opposite side.
            c = p - origin + d * ((v0+v1)/2)
            c -= axis * (c @ axis)
            frame = support.Position()
            x = c @ np.asarray(frame.XDirection().Coord())
            y = c @ np.asarray(frame.YDirection().Coord())
            phase = math.atan2(y, x)
            angles = [u0, u1] + [u for u in (phase, phase + math.pi)
                                  if (u-u0) % math.tau <= u1-u0]
            projections = [x*math.cos(u) + y*math.sin(u) for u in angles]
            drift = (v1-v0)/2 * math.hypot(*np.cross(axis, d))
            low = math.sqrt(max(0., c @ c + (radius*factor)**2 + 2*radius*min(projections))) - drift
            high = math.sqrt(max(0., c @ c + radius**2 + 2*radius*max(projections))) + drift
        lo, hi = min(lo, low), max(hi, high)
        if lo <= 0 or hi - lo > resolution + 1.e-9:
            return False

    # On a plane transverse to the axis, the radius can only have an
    # interior minimum on the axis. All boundary edges must be on a wall.
    edges = {e for face, *_ in walls for e in face.Edges()}
    for cap in caps:
        if not all(e in edges for e in cap.Edges()):
            return False
        plane = BRepAdaptor_Surface(cap.wrapped).Plane()
        n = np.asarray(plane.Axis().Direction().Coord())
        if abs(n @ axis) < 1.e-8:
            return False
        point = origin + axis * (((np.asarray(plane.Location().Coord()) - origin) @ n) / (n @ axis))
        if BRepClass_FaceClassifier(cap.wrapped, gp_Pnt(*point), 1.e-8).State() != TopAbs_OUT:
            return False
    return True
