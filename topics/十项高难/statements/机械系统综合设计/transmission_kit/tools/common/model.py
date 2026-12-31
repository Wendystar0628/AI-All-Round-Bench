"""Input normalization. A kit and its numeric rules belong to the examiner."""

from __future__ import annotations
from dataclasses import dataclass
from pathlib import Path
import hashlib
import json
import numpy as np
import cadquery as cq
from OCP.gp import gp_Trsf


def finite(value, shape):
    a = np.asarray(value, dtype=float)
    if a.shape != shape or not np.isfinite(a).all():
        raise ValueError(f"expected finite array of shape {shape}")
    return a


def direction(value):
    v = finite(value, (3,))
    if np.linalg.norm(v) < 1e-12:
        raise ValueError("zero direction")
    return v / np.linalg.norm(v)


def pose(value):
    a = finite(value, (4, 4))
    r = a[:3, :3]
    if not (
        np.allclose(a[3], [0, 0, 0, 1], atol=1e-10, rtol=0)
        and np.allclose(r.T @ r, np.eye(3), atol=1e-9, rtol=0)
        and abs(np.linalg.det(r) - 1) < 1e-9
    ):
        raise ValueError("expected right-handed rigid pose")
    return a


def located(shape, m):
    tr = gp_Trsf()
    tr.SetValues(*m[:3].ravel().tolist())
    return shape.moved(cq.Location(tr))


def relative_file(root, name):
    p = (root / name).resolve()
    if not p.is_relative_to(root.resolve()) or not p.is_file():
        raise ValueError(f"missing or out-of-root file: {name}")
    return p


def read_json(path):
    def unique(entries):
        obj = dict(entries)
        if len(obj) != len(entries):
            raise ValueError("duplicate JSON key")
        return obj

    return json.loads(
        Path(path).read_text(encoding="utf-8-sig"),
        object_pairs_hook=unique,
        parse_constant=lambda s: (_ for _ in ()).throw(ValueError(s)),
    )


@dataclass
class Instance:
    name: str
    digest: str
    solid: cq.Shape
    initial: np.ndarray
    material: str
    role: str
    standard: dict
    interface: bool = False

    def world(self):
        return located(self.solid, self.initial)


class Assembly:
    def __init__(self, answer, kit):
        from .geometry import read_step

        self.kit_root = Path(kit).resolve().parent
        self.kit = read_json(kit)
        self.raw = read_json(answer)
        self.parts, self.alias, self.failures = {}, {}, []
        cache = {}
        root = Path(answer).resolve().parent
        if not isinstance(self.raw, dict) or not isinstance(self.kit, dict):
            raise ValueError("assembly and kit must be JSON objects")
        specs = self.raw["parts"]
        if not isinstance(specs, list) or not specs:
            raise ValueError("parts must be a nonempty list")
        names = set()
        for row, interface in [(s, False) for s in specs] + [
            (dict(r, name="if:" + n), True) for n, r in self.kit.get("interfaces", {}).items()
        ]:
            if not isinstance(row, dict) or not isinstance(row.get("name"), str):
                self.failures.append(("part", "expected a named part object"))
                continue
            name = row["name"]
            try:
                if (
                    not name
                    or "#" in name
                    or name in names
                    or (not interface and name.startswith("if:"))
                ):
                    raise ValueError("duplicate or reserved part name")
                names.add(name)
                std = self.kit.get("library", {})[row["standard"]] if "standard" in row else {}
                if "standard" in row and "file" in row:
                    raise ValueError("standard part must reference library geometry only")
                path = relative_file(
                    self.kit_root if std or interface else root, std["file"] if std else row["file"]
                )
                if not (std or interface) and not path.is_relative_to((root / "parts").resolve()):
                    raise ValueError("expected STEP under parts/")
                if path not in cache:
                    cache[path] = (hashlib.sha256(path.read_bytes()).hexdigest(), read_step(path))
                digest, solid = cache[path]
                matrices = row.get("poses", row.get("pose"))
                if interface and matrices is None:
                    matrices = np.eye(4)
                if np.asarray(matrices).shape == (4, 4):
                    matrices = [matrices]
                if not len(matrices) or row.get("quantity", len(matrices)) != len(matrices):
                    raise ValueError("quantity disagrees with poses")
                mat = row.get("material", std.get("material", ""))
                role = row.get("role", std.get("role", ""))
                material = self.kit.get("materials", {}).get(mat)
                if not interface and (
                    material is None
                    or material.get("roles")
                    and role not in material["roles"]
                    or std
                    and mat != std["material"]
                ):
                    raise ValueError("material or application outside kit table")
                poses = [pose(m) for m in matrices]
                for i, m in enumerate(poses, 1):
                    ident = name if interface else f"{name}#{i}"
                    self.parts[ident] = Instance(ident, digest, solid, m, mat, role, std, interface)
                    if len(poses) == 1:
                        self.alias[name] = ident
            except (KeyError, ValueError, TypeError, RuntimeError, OSError) as e:
                self.failures.append((str(name), str(e)))
        self.joints = []
        if not all(isinstance(v, list) for v in (self.raw["joints"], self.raw.get("contacts", []))):
            raise ValueError("joints and contacts must be lists")
        for j in self.raw["joints"] + self.raw.get("contacts", []):
            try:
                a, b = [self.ref(n) for n in j["parts"]]
                if a == b or not isinstance(j["type"], str):
                    raise ValueError("invalid joint endpoints or type")
                self.joints.append(dict(j, parts=(a, b), hint=finite(j["hint"], (3,))))
            except (KeyError, TypeError, ValueError) as e:
                self.failures.append(("joint", str(e)))
        self.inputs = self.raw["inputs"]
        if not isinstance(self.inputs, dict):
            raise ValueError("inputs must be a mapping")
        self.inputs = {key: self.ref(name) for key, name in self.inputs.items()}
        self.sequence = self.raw["assembly_sequence"]
        if not isinstance(self.sequence, list):
            raise ValueError("assembly_sequence must be a list")

    def ref(self, name):
        ident = self.alias.get(name, name)
        if ident not in self.parts:
            raise ValueError(f"unknown or ambiguous instance {name}")
        return ident
