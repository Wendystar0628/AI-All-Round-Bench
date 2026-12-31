"""Shared display geometry. All point coordinates are in mm in the assembly frame."""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import cached_property

import cadquery as cq
import numpy as np
from shapely import affinity

from common import geometry
from common.model import direction, finite, located


AXES = np.eye(3)
UNIT = np.eye(4)
PALETTE = (
    (34, 122, 154),
    (222, 139, 60),
    (74, 152, 129),
    (138, 115, 184),
    (204, 101, 110),
    (92, 126, 177),
    (159, 152, 80),
    (74, 160, 180),
    (184, 115, 85),
    (119, 141, 157),
    (134, 164, 97),
    (172, 104, 157),
    (69, 94, 136),
    (172, 85, 55),
    (89, 144, 103),
    (192, 154, 60),
    (98, 86, 149),
    (121, 164, 185),
    (154, 98, 129),
    (142, 110, 88),
    (65, 139, 136),
    (204, 126, 150),
    (123, 131, 81),
    (79, 142, 189),
    (120, 101, 167),
    (172, 155, 121),
    (48, 106, 113),
    (206, 102, 75),
    (136, 159, 161),
)
STEEL = (143, 163, 179)
BLUE, ORANGE, GREEN, VIOLET = PALETTE[:4]


def transform(m, xyz):
    return np.asarray(xyz, dtype=float) @ m[:3, :3].T + m[:3, 3]


def affine_solid(shape, m):
    if np.array_equal(m, UNIT):
        return shape
    a = m[:3, :3]
    if np.allclose(a.T @ a, np.eye(3), atol=1e-10, rtol=0) and np.linalg.det(a) > 0:
        return located(shape, m)
    return shape.transformGeometry(cq.Matrix(m.tolist()))


@dataclass
class Item:
    name: str
    label: str
    color: tuple
    shape: cq.Shape
    delta: np.ndarray = field(default_factory=lambda: UNIT.copy())
    host: str | None = None

    def __post_init__(self):
        self.delta = finite(self.delta, (4, 4))
        if not np.array_equal(self.delta[3], UNIT[3]) or np.linalg.det(self.delta[:3, :3]) <= 0:
            raise ValueError(f"无效变换 {self.name}")

    @cached_property
    def solid(self):
        return affine_solid(self.shape, self.delta)

    @cached_property
    def local(self):
        # Instances created by common.model.located share a TShape. The STEP
        # root can itself have a placement, so use the complete OCC location.
        p = UNIT.copy()
        tr = self.shape.location().wrapped.Transformation()
        for i in range(3):
            for j in range(4):
                p[i, j] = tr.Value(i + 1, j + 1)
        return self.shape.located(cq.Location()), self.delta @ p

    def mesh(self, cache):
        local, m = self.local
        if local not in cache:
            # OCC stores triangulation on the source TShape. Keep that
            # mutation private to the display geometry, even in batch mode.
            verts, triangles = local.copy(mesh=False).tessellate(0.002, 0.065)
            if not verts or not triangles:
                raise ValueError(f"无法三角化 {self.name}")
            cache[local] = (
                np.asarray([v.toTuple() for v in verts]),
                np.asarray(triangles, np.int32),
            )
        vertices, triangles = cache[local]
        return transform(m, vertices), triangles

    def section(self, plane, cache):
        # Map the plane into local STEP coordinates, including any travel
        # or spring compression, then reuse the exact cut for repeated parts.
        local, m = self.local
        a, p = m[:3, :3], m[:3, 3]
        n = a.T @ plane.n
        d = (plane.offset - p @ plane.n) / np.linalg.norm(n)
        n = direction(n)
        key = local, tuple(n), d
        if key not in cache:
            if local not in cache:
                cache[local] = geometry.bounds(local)
            box = cache[local]
            mid, half = box.mean(0), (box[1] - box[0]) / 2
            if abs(mid @ n - d) > half @ abs(n) + 1e-7:
                return None
            cache[key] = geometry.section(local, n * d, n, chord=0.0002)
        cut = cache[key]
        if cut.is_empty:
            return None
        u, v, _ = geometry.basis(n)
        linear = plane.uv @ a @ np.stack((u, v)).T
        offset = plane.uv @ (p + a @ (n * d))
        return affinity.affine_transform(cut, [*linear.ravel(), *offset])


@dataclass
class Plane:
    """Coordinate frame on a world plane, also used for camera projection."""

    uv: np.ndarray
    n: np.ndarray
    offset: float
    label: str
    axes: tuple[str, str] = ("u", "v")

    @classmethod
    def axial(cls, axis, value):
        k = "XYZ".index(axis.upper())
        uv = np.delete(AXES, k, axis=0)
        normal = np.cross(*uv)
        return cls(
            uv,
            normal,
            value * normal[k],
            f"{'XYZ'[k]} = {value:g} mm",
            tuple("XYZ".replace(axis.upper(), "")),
        )

    @classmethod
    def manual(cls, normal, point):
        u, v, n = geometry.basis(normal)
        return cls(np.stack((u, v)), n, float(n @ point), "局部剖面")

    @classmethod
    def camera(cls, side):
        normals = {
            "iso": [-0.55, -1.0, 0.48],
            "rear": [0.55, 1.0, 0.48],
            "x": AXES[0],
            "y": -AXES[1],
            "z": AXES[2],
            "nx": -AXES[0],
            "ny": AXES[1],
            "nz": -AXES[2],
        }
        n = direction(normals[side])
        up = AXES[2] if abs(n[2]) < 0.99 else AXES[1]
        u = direction(np.cross(up, n))
        v = np.cross(n, u)
        return cls(np.stack((u, v)), n, 0.0, side.upper())

    def project(self, xyz):
        return np.asarray(xyz) @ self.uv.T

    def lift(self, uv):
        return np.asarray(uv) @ self.uv + self.n * self.offset

    def contains(self, xyz):
        return np.all(np.abs(np.asarray(xyz) @ self.n - self.offset) < 1e-6)

    def data(self):
        return dict(
            u=self.uv[0], v=self.uv[1], normal=self.n, offset_mm=self.offset, axes=self.axes
        )


@dataclass
class Trace:
    points: np.ndarray
    kind: str
    label: str = ""


@dataclass
class Scene:
    title: str = "整机装配"
    subtitle: str = ""
    state: str = "装配位"
    items: list[Item] = field(default_factory=list)
    traces: list[Trace] = field(default_factory=list)
    rings: list = field(default_factory=list)
    plane: Plane | None = None
    clip: Plane | None = None
    center: np.ndarray | None = None
    span: float | None = None
    metrics: list = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    data: dict = field(default_factory=dict)
    details: str = ""
    witness: np.ndarray | None = None
    section_cache: dict | None = field(default=None, repr=False)
    mesh_cache: dict = field(default_factory=dict, repr=False)
    shared_sections: dict = field(default_factory=dict, repr=False)

    def metric(self, name, value, unit=""):
        self.metrics.append((name, str(value), unit))

    def sections(self):
        if self.section_cache is not None:
            return self.section_cache
        cache, cuts = self.shared_sections, {}
        for item in self.items:
            try:
                g = item.section(self.plane, cache)
                if g is not None:
                    cuts[item.name] = g
            except Exception as exc:
                self.warnings.append(f"{item.name} 截面未解 · {exc}")
        if not cuts:
            msg = self.warnings[0] if self.warnings else "剖面未切到所选实体"
            raise ValueError(msg)
        return cuts

    def export(self):
        return dict(
            title=self.title,
            state=self.state,
            **self.data,
            metrics=[dict(label=k, value=v, unit=u) for k, v, u in self.metrics],
            notes=self.notes,
            warnings=self.warnings,
            items=[
                dict(name=i.name, host=i.host, label=i.label, color=i.color, world_delta=i.delta)
                for i in self.items
            ],
            traces=[dict(kind=t.kind, label=t.label, points_mm=t.points) for t in self.traces],
            pitch_circles=self.rings,
            section=self.plane.data() if self.plane else None,
            cut=self.clip.data() if self.clip else None,
        )
