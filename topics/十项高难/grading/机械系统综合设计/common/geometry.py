"""OpenCascade-native surfaces and planar sections, lengths in millimetres."""

from dataclasses import dataclass
from pathlib import Path
import cadquery as cq
import numpy as np
from scipy.optimize import least_squares
from shapely.geometry import Polygon, GeometryCollection
from OCP.BRep import BRep_Tool
from OCP.BRepAlgoAPI import BRepAlgoAPI_Section
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from OCP.BRepGProp import BRepGProp_Face
from OCP.gp import gp_Dir, gp_Pln, gp_Pnt, gp_Vec
from OCP.IFSelect import IFSelect_RetDone
from OCP.STEPControl import STEPControl_Reader
from OCP.TColStd import TColStd_SequenceOfAsciiString
from OCP.TopAbs import TopAbs_REVERSED
from .model import direction


def read_step(path):
    reader = STEPControl_Reader()
    if reader.ReadFile(str(path)) != IFSelect_RetDone:
        raise ValueError("STEP read failed")
    schema = Path(path).read_bytes().split(b"ENDSEC;", 1)[0].upper()
    if not any(
        s in schema for s in (b"AUTOMOTIVE_DESIGN", b"AP242_MANAGED_MODEL_BASED_3D_ENGINEERING")
    ):
        raise ValueError("expected AP214 or AP242 schema")
    units = [TColStd_SequenceOfAsciiString() for _ in range(3)]
    reader.FileUnits(*units)
    u = units[0]
    if not u.Length() or any(
        u.Value(i).ToCString().lower() not in ("millimetre", "millimeter", "mm")
        for i in range(1, u.Length() + 1)
    ):
        raise ValueError("STEP length units must be millimetres")
    if not reader.TransferRoots():
        raise ValueError("empty STEP transfer")
    root = cq.Shape.cast(reader.OneShape())
    while root.ShapeType() == "Compound":
        children = list(root)
        if len(children) != 1:
            raise ValueError("expected one solid without loose geometry")
        root = children[0]
    if (
        root.ShapeType() != "Solid"
        or not root.isValid()
        or root.Volume() <= 0
        or not all(BRep_Tool.IsClosed_s(s.wrapped) for s in root.Shells())
    ):
        raise ValueError("expected one closed valid positive-volume solid")
    return root


def bounds(shape):
    box = Bnd_Box()
    BRepBndLib.AddOptimal_s(shape.wrapped, box, False, False)
    return np.array(box.Get()).reshape(2, 3)


def nearest(a, b):
    q = BRepExtrema_DistShapeShape(a.wrapped, b.wrapped)
    if not q.IsDone() or not q.NbSolution():
        raise ValueError("distance unresolved")
    return (
        float(q.Value()),
        np.array(q.PointOnShape1(1).Coord()),
        np.array(q.PointOnShape2(1).Coord()),
    )


def basis(axis):
    n = direction(axis)
    v = np.eye(3)[np.argmin(abs(n))]
    x = direction(v - n * np.dot(n, v))
    return x, np.cross(n, x), n


def canonical(v):
    v = direction(v)
    return v if v[np.argmax(abs(v))] >= 0 else -v


@dataclass
class Surface:
    index: int
    face: cq.Face
    kind: str
    p: np.ndarray
    axis: np.ndarray
    radius: float = 0
    bore: bool = False
    low: float = 0
    high: float = 0
    residual: float = 0


def _fit_grid(face):
    """Evaluate the full grid once in the placed face's oriented frame."""
    u0, u1, v0, v1 = face.uvBounds()
    us, vs = np.linspace(u0, u1, 15), np.linspace(v0, v1, 13)
    # CadQuery positionAt and normalAt both call this same OCC operation.
    # Keep its face orientation and its failure on a singular normal.
    sample = BRepGProp_Face(face.wrapped).Normal
    point, normal = gp_Pnt(), gp_Vec()
    points, normals = [], []
    for u in us:
        for v in vs:
            sample(u, v, point, normal)
            points.append(point.Coord())
            normals.append(normal.Normalized().Coord())
    return np.asarray(points), np.asarray(normals)


def _fit(face, tol):
    points, normals = _fit_grid(face)
    _, s, vec = np.linalg.svd(normals, full_matrices=False)
    if s[1] < 0.08 * s[0] or s[-1] > 0.02 * s[1]:
        return None
    x, y, axis = basis(canonical(vec[-1]))
    origin = points.mean(axis=0)
    xy = (points - origin) @ np.stack((x, y)).T
    center = np.linalg.lstsq(2 * xy, (xy**2).sum(1) - (xy**2).sum(1).mean(), rcond=None)[0]
    fit = least_squares(
        lambda q: np.linalg.norm(xy - q[:2], axis=1) - q[2],
        [*center, np.mean(np.linalg.norm(xy - center, axis=1))],
    )
    p = origin + fit.x[0] * x + fit.x[1] * y
    radius = fit.x[2]
    residual = max(abs(fit.fun))
    radial = points - p - np.outer((points - p) @ axis, axis)
    alignment = (radial * normals).sum(1) / np.linalg.norm(radial, axis=1)
    if residual > tol or min(abs(alignment)) < 0.99999 or radius <= tol:
        return None
    return p, axis, radius, alignment.mean() < 0, residual


from .resolution import FIT


def surfaces(solid, fit_tol=FIT):
    out = []
    for i, f in enumerate(solid.Faces()):
        a = BRepAdaptor_Surface(f.wrapped)
        if f.geomType() == "PLANE":
            pl = a.Plane()
            # A revolved plane can have a left-handed parameter frame.
            # normalAt incorporates both handedness and the face orientation.
            n = np.asarray(f.normalAt().toTuple(), dtype=float)
            out.append(Surface(i, f, "plane", np.array(pl.Location().Coord()), n))
            continue
        if f.geomType() == "CYLINDER":
            c = a.Cylinder()
            p = np.array(c.Location().Coord())
            n = canonical(c.Axis().Direction().Coord())
            u0, u1, v0, v1 = f.uvBounds()
            normal, point = f.normalAt((u0 + u1) / 2, (v0 + v1) / 2)
            radial = np.array(point.toTuple()) - p
            radial -= n * (radial @ n)
            result = (p, n, c.Radius(), np.dot(normal.toTuple(), radial) < 0, 0.0)
        elif f.geomType() in ("BSPLINE", "BEZIER", "EXTRUSION", "REVOLUTION"):
            result = _fit(f, fit_tol)
        else:
            continue
        if result is None:
            continue
        p, n, r, hole, err = result
        # Rotate into an axis-aligned frame before taking exact axial extrema.
        plane = cq.Plane(tuple(p), normal=tuple(n))
        local = f.transformShape(plane.fG)
        z = bounds(local)[:, 2]
        out.append(Surface(i, f, "cylinder", p, n, r, hole, *z, err))
    return out


def section(solid, origin, axis=(0, 0, 1), chord=0.0002):
    x, y, n = basis(axis)
    o = np.asarray(origin, float)
    op = BRepAlgoAPI_Section(solid.wrapped, gp_Pln(gp_Pnt(*o), gp_Dir(*n)), False)
    op.Approximation(True)
    op.Build()
    if not op.IsDone():
        raise ValueError("section failed")
    edges = cq.Shape.cast(op.Shape()).Edges()
    result = GeometryCollection()
    for wire in cq.Wire.combine(edges) if edges else []:
        if not wire.IsClosed():
            raise ValueError("open intersection wire")
        vertices = []
        for e in wire:
            pts = np.array([v.toTuple() for v in e.sample(float(chord))[0]])
            if e.IsClosed() and np.linalg.norm(pts[0] - pts[-1]) > 1e-8:
                pts = np.vstack([pts, pts[0]])
            if e.wrapped.Orientation() == TopAbs_REVERSED:
                pts = pts[::-1]
            if len(vertices) and np.linalg.norm(vertices[-1] - pts[0]) > 1e-6:
                if np.linalg.norm(vertices[-1] - pts[-1]) < 1e-6:
                    pts = pts[::-1]
                else:
                    raise ValueError("disconnected section edge")
            vertices.extend(pts if not vertices else pts[1:])
        coords = (np.array(vertices) - o) @ np.stack((x, y)).T
        if np.linalg.norm(coords[-1] - coords[0]) < 1e-7:
            coords[-1] = coords[0]
        ring = Polygon(coords)
        if not ring.is_valid:
            raise ValueError("invalid section polygon")
        result = result.symmetric_difference(ring)
    return result


def layers(solid, chord=0.0002, volume_tol=1e-7):
    # Verify the full slab against an extrusion of its exact middle wire.
    levels = sorted(set(round(v.Center().z, 9) for v in solid.Vertices()))
    out = []
    for lo, hi in zip(levels, levels[1:]):
        z = (lo + hi) / 2
        profile = section(solid, (0, 0, z), chord=chord)
        if profile.is_empty:
            continue
        wires = cq.Workplane("XY").newObject([solid]).section(z).wires().vals()
        pieces = []
        for face in cq.sortWiresByBuildOrder(wires):
            pieces.append(
                cq.Solid.extrudeLinear(face[0], face[1:], (0, 0, hi - lo)).translate((0, 0, lo - z))
            )
        prism = cq.Compound.makeCompound(pieces)
        bb = bounds(solid)
        slab = cq.Solid.makeBox(
            *(bb[1, :2] - bb[0, :2] + 2), hi - lo, cq.Vector(*(bb[0, :2] - 1), lo)
        )
        actual = solid.intersect(slab)
        if actual.cut(prism).Volume() + prism.cut(actual).Volume() > volume_tol:
            raise ValueError("side contour varies within layer")
        out.append((lo, hi, profile))
    if not out:
        raise ValueError("no prismatic layers")
    return out
