"""Normalize submission indices and load trusted kit geometry and measurements.

A broken row must not discard independent measurable work. Only resolved,
unambiguous indices become inputs to the mechanical solvers.
"""

from __future__ import annotations

from collections import Counter
from contextlib import contextmanager
import copy
import csv
import hashlib
import math
from pathlib import Path, PureWindowsPath
from typing import Any

import cadquery as cq
import numpy as np
from OCP.BRepGProp import BRepGProp
from OCP.GProp import GProp_GProps

from common import geometry
from .repeat import read_assembly as _raw_file
from .step_integrity import read_step as read_submission_step
from common.joints import Joints, Mate
from common.model import Assembly, Instance, pose, read_json, relative_file


@contextmanager
def sample_measurement(ctx, stage):
    """Keep a failed numerical operation distinct from a defective submission.

    Local geometry handlers retain unresolved evidence. The private grader
    must also withhold the score if a required sampling operation failed.
    """
    try:
        yield
    except Exception as exc:
        ctx.errors.setdefault(stage, f"{type(exc).__name__}: {exc}")
        raise


def clean(value: Any):
    """Convert measurement values to strict JSON without leaking shape objects."""
    if value is None or isinstance(value, (str, bool, int)):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, np.ndarray):
        return clean(value.tolist())
    if isinstance(value, np.generic):
        return clean(value.item())
    if isinstance(value, (set, frozenset)):
        return [clean(v) for v in sorted(value, key=str)]
    if isinstance(value, (tuple, list)):
        return [clean(v) for v in value]
    if isinstance(value, dict):
        return {str(k): clean(v) for k, v in value.items()}
    if isinstance(value, Path):
        return value.as_posix()
    if isinstance(value, cq.Vector):
        return clean(value.toTuple())
    raise TypeError(f"non-reportable measurement type {type(value).__name__}")


def _name(v, what="id"):
    if not isinstance(v, str) or not v.strip() or any(ord(c) < 32 or 0xD800 <= ord(c) <= 0xDFFF for c in v):
        raise ValueError(f"{what} must be a nonempty identifier")
    return v


def _array(v, what, *, required=True):
    if not isinstance(v, list) or (required and not v):
        raise ValueError(f"{what} must be {'a nonempty' if required else 'an'} array")
    return v


def _num(v):
    return type(v) in (float, int) and math.isfinite(v)


def _xyz(v):
    if not isinstance(v, list) or len(v) != 3 or not all(_num(t) for t in v):
        raise ValueError("expected a finite three-component point")
    return list(map(float, v))


def _matrix(m):
    if not isinstance(m, list) or not all(isinstance(r, list) and all(_num(t) for t in r) for r in m):
        raise ValueError("pose must use numeric entries")
    return pose(m)


def answer_file(root, folder, raw):
    """Only resolve files in the requested per-submission subdirectory."""
    key = _name(raw, "file")
    path = PureWindowsPath(key)
    if (path.root or path.drive or ":" in key or "\\" in key or ".." in path.parts
            or len(path.parts) < 2 or path.parts[0] != folder):
        raise ValueError(f"expected a relative path below {folder}/")
    folder_path = (root / folder).resolve()
    if not folder_path.is_relative_to(root.resolve()) or folder_path == root.resolve():
        raise ValueError("submission folder resolves outside the answer")
    return relative_file(folder_path, Path(*path.parts[1:]))


class _Assembly(Assembly):
    """common.model.Assembly's instance/ref interface with in-memory kit data."""

    def __init__(self, kit_root, materials, library, raw):
        self.kit_root = kit_root
        self.kit = dict(materials=materials, library=library, interfaces={},
                        clearance_mm=0.8, start_clearance_mm=5.0)
        self.raw = raw
        self.parts, self.alias, self.failures = {}, {}, []
        self.joints, self.inputs, self.sequence = [], {}, []


class Context:
    """One assembly, isolated cache root and one mutable set of measured facts."""

    def __init__(self, answer, kit, cache, *, only=None, preload=None):
        self.answer, self.kit, self.cache = (Path(p).resolve() for p in (answer, kit, cache))
        self.root = self.answer.parent
        self.cache.mkdir(parents=True, exist_ok=True)
        self.only = {k: tuple((only or {}).get(k, ())) for k in (
            "states", "pairs", "steps", "elements", "circuits", "joints", "members"
        )}
        self.rows = []
        self.completed, self.errors = [], {}
        self.library = read_json(self.kit / "library/library.json")
        self.materials = read_json(self.kit / "materials.json")
        self.interface = read_json(self.kit / "interface/interface.json")
        self.cases = read_json(self.kit / "conditions/cases.json")
        with (self.kit / "conditions/duty.csv").open(encoding="utf-8-sig", newline="") as f:
            self.duty = {row["state"]: {k: val if k == "state" else float(val)
                                        for k, val in row.items()} for row in csv.DictReader(f)}
        self.raw = _raw_file(self.answer)
        self.asm = _Assembly(self.kit, self.materials, self.library, self.raw)
        self.parts, self.ref, self.inputs = self.asm.parts, self.asm.ref, self.asm.inputs
        self.valid_joints, self.valid_bodies = set(), set()
        for key in (
            "standard free_solids mass com inertia volumes bodies body_of joints supports rims "
            "elements fluid parking shift gear rim_data axes guides support_data mates spring_data "
            "element_data oil chambers seal_pressure park states edges kgamma logic loads duty_loads "
            "force_data assembly motion losses metrics"
        ).split():
            setattr(self, key, {})
        self.invalid_parts = set()
        self.joint_data = self.mates
        self._shape_cache = {}
        self._prop_cache = {}
        if preload is not None:
            preload(self)
        self._read_parts()
        self.reg = Joints(self.asm)
        self.world = self.reg.world
        self._read_indices()
        self._attach_hosts()
        self._filters()

    def emit(self, group, key, ok, **details):
        measured = details.get("value")
        if isinstance(measured, (float, np.floating)) and not math.isfinite(measured):
            ok = False
            details.setdefault("reason", "nonfinite measurement")
            details["checker_error"] = "nonfinite"
            details["unresolved"] = True
        row = clean(dict(group=str(group), id=str(key), ok=bool(ok), **details))
        self.rows.append(row)
        return row

    def issue(self, group, key, reason, **details):
        return self.emit(group, key, False, reason=str(reason), **details)

    def allow(self, jid, a, b, faces_a, faces_b, rigid=False):
        a, b = self.ref(a), self.ref(b)
        indices = tuple(sorted(set(map(int, faces_a)))), tuple(sorted(set(map(int, faces_b))))
        for n, ids in zip((a, b), indices):
            if not ids or min(ids) < 0 or max(ids) >= len(self.world[n].Faces()):
                raise ValueError("missing or out-of-range verified face index")
        kind = self.joints.get(jid, {}).get("type", "contact")
        return self.reg.accept(Mate(a, b, kind, {"id": jid}, rigid=rigid,
                                    patches=[(a, indices[0], b, indices[1])]))

    def _physical(self, item):
        """Centroidal properties. Shape/pose is in mm; inertia is kg m²."""
        if item.digest not in self._prop_cache:
            pr = GProp_GProps()
            # Adaptive integration is important for eccentric drilled parts.
            BRepGProp.VolumeProperties_s(item.solid.wrapped, pr, 1e-9, True)
            v = pr.Mass()
            com = np.array(pr.CentreOfMass().Coord())
            t = pr.MatrixOfInertia()
            tensor = np.array([[t.Value(i, j) for j in (1, 2, 3)] for i in (1, 2, 3)])
            if not (np.isfinite(tensor).all() and np.isfinite(com).all() and v > 0 and math.isfinite(v)):
                raise ValueError("invalid solid volume or moment")
            self._prop_cache[item.digest] = v, com, tensor
        v, c, t = self._prop_cache[item.digest]
        density = self.materials.get(item.material, {}).get("density_kg_m3")
        kg = item.standard.get("mass_kg", density * v * 1e-9 if density else float("nan"))
        inertia = t * (kg / v * 1e-6)
        if "inertia_kg_m2" in item.standard:
            inertia[0, 0] = float(item.standard["inertia_kg_m2"])
        r, p = item.initial[:3, :3], item.initial[:3, 3]
        name = item.name
        self.volumes[name], self.mass[name] = float(v), float(kg)
        self.com[name] = r @ c + p
        self.inertia[name] = r @ inertia @ r.T

    def set_solid(self, name, local_shape):
        """Install the measured compressed shape of a spring in its local frame."""
        from common.model import located
        name = self.ref(name)
        item = self.parts[name]
        if item.role not in ("return_spring", "parking_spring"):
            raise ValueError("only verified catalog springs have an installation shape")
        # Avoid aliasing the free shape's cache entries or two different spring lengths.
        b = geometry.bounds(local_shape)
        key = self.standard[name] + ":spring:" + b.astype("<f8").tobytes().hex()
        item.solid = local_shape
        item.digest = hashlib.sha256(key.encode()).hexdigest()
        self._physical(item)
        self.world[name] = located(local_shape, item.initial)
        self.reg._features.pop(name, None)
        return self.world[name]

    def _load_row(self, row):
        if not isinstance(row, dict):
            raise ValueError("part row must be an object")
        name = _name(row.get("name"), "part name")
        if "#" in name or name.startswith("if:"):
            raise ValueError("reserved part name")
        if ("pose" in row) == ("poses" in row):
            raise ValueError("use exactly one of pose or poses")
        mats = row["poses"] if "poses" in row else [row["pose"]]
        _array(mats, "poses")
        count = row.get("quantity", len(mats))
        if type(count) is not int or count != len(mats):
            raise ValueError("quantity disagrees with poses")
        issue = None
        if "standard" in row:
            std = self.library[_name(row["standard"], "standard")]
            if {"file", "material", "role"} & row.keys():
                raise ValueError("do not override a library part")
            path = relative_file(self.kit, std["file"])
            mat, role = std["material"], std["role"]
        else:
            std = {}
            path = answer_file(self.root, "parts", row.get("file"))
            # An illegal stock choice never removes an obstacle from the scene.
            # An unknown density has no inferred value, even if the CAD shape is sound.
            mat, role = row.get("material"), row.get("role")
            if not isinstance(mat, str) or mat not in self.materials:
                mat = "(unknown)"
                issue = "unknown material"
            if not isinstance(role, str) or not role.strip():
                role = "(unknown)"
                issue = issue or "unknown role"
        material = self.materials.get(mat, {})
        if (not std and material.get("library_only")) or role not in material.get("roles", ()):
            issue = issue or "material or use not permitted"
        # No user-provided model object, mass, STEP transform or shape cache is imported.
        if path not in self._shape_cache:
            try:
                self._shape_cache[path] = (hashlib.sha256(path.read_bytes()).hexdigest(),
                                           geometry.read_step(path) if std else read_submission_step(path))
            except (ValueError, OSError) as exc:
                self._shape_cache[path] = None, str(exc)
        digest, solid = self._shape_cache[path]
        if digest is None:
            # Keep a separate failure row for every reference, without
            # parsing the same rejected solid again.
            raise ValueError(solid)
        for ix, matrix in enumerate(mats, 1):
            n = f"{name}#{ix}"
            try:
                item = Instance(n, digest, solid, _matrix(matrix), mat, role, std)
                self._physical(item)
            except Exception as exc:
                self._part_failure(n, exc)
                continue
            self.parts[n] = item
            if std:
                self.standard[n] = row["standard"]
            if role in ("return_spring", "parking_spring"):
                self.free_solids[n] = solid
            if count == 1:
                self.asm.alias[name] = n
            if issue:
                self.invalid_parts.add(n)
                self.asm.failures.append((n, issue))
            self.emit("input.part", n, issue is None, parts=[n], role=role, material=mat,
                      standard=self.standard.get(n), mass_kg=self.mass[n],
                      volume_mm3=self.volumes[n], **({"reason": issue} if issue else {}))

    def _part_failure(self, n, exc):
        self.asm.failures.append((n, str(exc)))
        self.issue("input.part", n, exc, parts=[n])

    def _read_parts(self):
        rows = self.raw.get("parts")
        if not isinstance(rows, list) or not rows:
            self._part_failure("parts", "parts must be a nonempty array")
            return
        counts = Counter(r.get("name") for r in rows if isinstance(r, dict)
                         and isinstance(r.get("name"), str))
        for ix, row in enumerate(rows, 1):
            n = row.get("name") if isinstance(row, dict) else None
            try:
                if isinstance(n, str) and counts[n] > 1:
                    raise ValueError("duplicate part name")
                self._load_row(row)
            except Exception as exc:
                self._part_failure(n if isinstance(n, str) and n else f"parts[{ix}]", exc)

    def _refs(self, xs, *, empty=False, repeated=False, missing=None):
        ans = []
        for x in _array(xs, "references", required=not empty):
            name = _name(x, "instance")
            try:
                ans.append(self.ref(name))
            except ValueError:
                # Only the housing permits a partial inventory. Never choose
                # one of several physical instances for an ambiguous alias.
                if missing is None or any(p.startswith(name + "#") for p in self.parts):
                    raise
                missing.append(name)
        if not repeated and (len(set(ans)) < len(ans) or (missing and len(set(missing)) < len(missing))):
            raise ValueError("duplicate instance reference")
        return ans

    def _table(self, tag, rows, key, normalize, *, nonempty=True):
        if not isinstance(rows, list) or (nonempty and not rows):
            self.issue("input", tag, f"expected {'a nonempty ' if nonempty else 'an '}array")
            return {}
        counts = Counter(r.get(key) for r in rows if isinstance(r, dict)
                         and isinstance(r.get(key), str))
        data = {}
        for ix, item in enumerate(rows, 1):
            name = f"[{ix}]"
            try:
                if not isinstance(item, dict):
                    raise ValueError("row must be an object")
                name = _name(item.get(key), key)
                if counts[name] != 1:
                    raise ValueError("duplicate identifier")
                row = copy.deepcopy(item)
                normalize(row)
                data[name] = row
            except Exception as exc:
                self.issue("input", f"{tag}/{ix}/{name}", exc, table=tag, item=name)
        return data

    def _body(self, d):
        mot = d["motion"]
        d.pop("missing_parts", None)
        missing = []
        d["parts"] = self._refs(d["parts"], missing=missing if mot == "base" else None)
        if missing:
            if not d["parts"]:
                raise ValueError("no installed housing members")
            d["missing_parts"] = missing
            self.issue("input", f"bodies/{d['id']}/parts", "missing housing members",
                       table="bodies", item=d["id"], missing=missing)
        if mot not in ("base", "spin", "carried", "slide", "spin_slide", "park_slide"):
            raise ValueError("unknown independent motion")
        if mot == "park_slide" and self.cases["parking"].get("external"):
            raise ValueError("the external parking fixture has no moving rod")
        if mot in ("base", "spin"):
            if "parent" in d:
                raise ValueError("parent is not used for base or spin")
        else:
            _name(d["parent"], "parent")

    def _joint(self, d):
        d["parts"] = self._refs(d["parts"])
        if len(d["parts"]) != 2:
            raise ValueError("a joint has exactly two parts")
        d["hint"] = _xyz(d["hint"])
        kind = d["type"]
        if kind not in ("revolute", "prismatic", "fixed", "weld", "thread", "mesh", "spline",
                        "bearing", "seat", "spring", "stop", "park_contact"):
            raise ValueError("unknown or unsupported joint type")
        if self.cases["parking"].get("external") and (
                kind == "park_contact" or (kind == "stop" and "profiles" in d)):
            raise ValueError("the external parking fixture has no internal contacts")
        if kind in ("revolute", "prismatic", "bearing", "seat", "stop") and not (
                kind == "stop" and "profiles" in d):
            d["other_hint"] = _xyz(d["other_hint"])
        if "direction" in d:
            d["direction"] = _xyz(d["direction"])
            if np.linalg.norm(d["direction"]) < 1e-12:
                raise ValueError("direction must be nonzero")
        for k in ("hardware", "stops"):
            if k in d:
                d[k] = self._refs(d[k], empty=True)
        if "opposite" in d:
            op = d["opposite"]
            op["parts"] = self._refs(op["parts"])
            if len(op["parts"]) != 2:
                raise ValueError("opposite.parts must be an instance pair")
            op["hint"], op["other_hint"] = _xyz(op["hint"]), _xyz(op["other_hint"])
        if kind == "mesh":
            d["carrier"] = self.ref(_name(d["carrier"], "carrier"))
        if kind in ("mesh", "spline"):
            ri = _array(d["rims"], "rims")
            if len(ri) != 2 or any(not _name(x) for x in ri) or ri[0] == ri[1]:
                raise ValueError("expected two distinct rim ids")

    def _support(self, d):
        for k in ("body", "other"):
            _name(d[k], k)
        if d["kind"] not in ("catalog", "journal", "thrust") or d["body"] == d["other"]:
            raise ValueError("invalid support type or endpoints")
        ids = [_name(v) for v in _array(d["joints"], "joints")]
        if len(ids) != len(set(ids)):
            raise ValueError("duplicate support joint")
        if d["kind"] == "catalog":
            d["unit"] = self.ref(_name(d["unit"]))

    def _rim(self, d):
        d["part"] = self.ref(_name(d["part"]))
        if d["kind"] not in ("gear", "spline") or d["side"] not in ("external", "internal"):
            raise ValueError("invalid toothed rim type")
        for k in ("section_hint", "axis_hint"):
            d[k] = _xyz(d[k])
        if len(_array(d["ends"], "ends")) != 2:
            raise ValueError("two end hints required")
        d["ends"] = [_xyz(e) for e in d["ends"]]

    def _element(self, d):
        for k in ("sides", "plates"):
            d[k] = self._refs(d[k])
        if len(d["sides"]) != 2 or d["type"] not in ("clutch", "brake"):
            raise ValueError("invalid shift element")
        for k in ("piston", "cylinder", "backplate"):
            d[k] = self.ref(_name(d[k]))
        for k in ("springs", "seals", "ring", "circuit"):
            try:
                if k in ("springs", "seals"):
                    d[k] = self._refs(d[k])
                elif k == "ring":
                    d[k] = self.ref(_name(d[k]))
                else:
                    _name(d[k])
            except (ValueError, KeyError, TypeError) as exc:
                self.issue("input", f"elements/{d['name']}/{k}", exc, element=d["name"])
                d[k] = [] if k in ("springs", "seals") else ""
        for k in ("guides", "anti_rotation", "release_stops"):
            if not all(_name(v) for v in _array(d[k], k)):
                raise ValueError(f"invalid {k}")

    def _circuit(self, d):
        d["port_hint"] = _xyz(d["port_hint"])
        if d["kind"] not in ("pressure", "lube"):
            raise ValueError("unknown oil circuit")
        # Broken routes are left for the endpoint-level checker. No missing
        # target can be turned into an empty but successful route list.
        for i, seg in enumerate(_array(d["segments"], "segments"), 1):
            tag = f"fluid/{d['name']}/{i}"
            try:
                _name(seg["name"])
                seg.setdefault("plugs", [])
                if not {"domain", "file", "compressed_file"}.intersection(seg):
                    seg["domain"] = "measured"
                seg["host"] = self.ref(_name(seg["host"]))
                for attr in ("file", "compressed_file"):
                    if attr in seg:
                        answer_file(self.root, "fluid", seg[attr])
                for table, attrs in (("features", ("cover", "inner_seal", "outer_seal")),
                                     ("plugs", ("part",)), ("openings", ("part", "journal"))):
                    for row in _array(seg[table], table, required=False):
                        for attr in attrs:
                            if attr in row:
                                row[attr] = self.ref(_name(row[attr]))
                        if "seals" in row:
                            row["seals"] = self._refs(row["seals"], empty=True)
            except Exception as exc:
                self.issue("input", tag, exc, circuit=d["name"])
                if isinstance(seg, dict):
                    # Never make an external file visible to downstream readers.
                    for attr in ("file", "compressed_file"):
                        if attr in seg:
                            try:
                                answer_file(self.root, "fluid", seg[attr])
                            except Exception:
                                seg.pop(attr, None)

    def _read_indices(self):
        src = self.raw
        ins = src.get("inputs")
        if not isinstance(ins, dict):
            ins = {}
        # Only the prescribed physical terminals are interpreted. Descriptive
        # fields cannot create an extra drive or replace an absent terminal.
        external = self.cases["parking"].get("external", False)
        if external and "rod" in ins:
            self.issue("input", "inputs/rod", "the external parking fixture has no rod")
        for k in (("input", "output") if external else ("input", "output", "rod")):
            try:
                self.inputs[k] = self.ref(_name(ins[k]))
            except Exception as exc:
                self.issue("input", "inputs/" + k, exc)
        if len(set(self.inputs.values())) != len(self.inputs):
            self.issue("input", "inputs/alias", "control instances must be different")

        feat = src.get("features")
        if not isinstance(feat, dict):
            self.issue("input", "features", "missing physical indices")
            feat = {}
        self.bodies = self._table("bodies", feat.get("bodies"), "id", self._body)
        bases = [b for b, row in self.bodies.items() if row["motion"] == "base"]
        self.base = bases[0] if len(bases) == 1 else None
        if not self.base:
            self.issue("input", "base", "one installed base required")
        owners = {}
        for b, row in self.bodies.items():
            for n in row["parts"]:
                owners.setdefault(n, []).append(b)
            if "parent" in row:
                want = ("spin" if row["motion"] in ("spin_slide", "carried") else "base")
                if self.bodies.get(row["parent"], {}).get("motion") != want:
                    self.issue("input", "parent/" + b, "missing or incompatible parent",
                               body=b, parts=row["parts"])
        for n, item in self.parts.items():
            user = not item.standard or item.role in ("stator", "rotor", "steel_plate", "friction_plate")
            ids = owners.get(n, [])
            if len(ids) != int(user):
                self.issue("input", "body/" + n, "incorrect number of body assignments",
                           parts=[n], bodies=ids)
            elif user:
                self.body_of[n] = ids[0]
        for role, field in (("stator", "MG-450-S"), ("rotor", "MG-450-R")):
            ns = [n for n, std in self.standard.items() if std == field]
            self.emit("input", role, len(ns) == 1, parts=ns, expected=1, count=len(ns))

        merged = []
        for name in ("joints", "contacts"):
            values = src.get(name, [] if name == "contacts" else None)
            if isinstance(values, list):
                merged.extend(values)
            else:
                self.issue("input", name, "expected array")
        self.joints = self._table("joints", merged, "id", self._joint)
        self.asm.joints = list(self.joints.values())
        self.rims = self._table("rims", feat.get("rims"), "id", self._rim)
        self.supports = self._table("supports", feat.get("supports"), "id", self._support)
        self.elements = self._table("elements", src.get("elements"), "name", self._element)
        self.fluid = self._table("fluid", src.get("fluid"), "name", self._circuit)
        raw_parking = src.get("parking")
        if external:
            if "parking" in src:
                self.issue("input", "parking", "the external parking fixture is part of the bench")
        elif isinstance(raw_parking, dict):
            self.parking = copy.deepcopy(raw_parking)
            try:
                d = self.parking
                d["output_lock"] = self.ref(_name(d["output_lock"]))
                d["members"] = self._refs(d["members"])
                d["springs"] = self._refs(d["springs"], empty=True)
                d["hole_hint"] = _xyz(d["hole_hint"])
                for pf in _array(d["profiles"], "profiles"):
                    pf["part"] = self.ref(_name(pf["part"]))
            except Exception as exc:
                self.issue("input", "parking", exc)
        else:
            self.issue("input", "parking", "expected parking object")
        self.shift = copy.deepcopy(src.get("shift_table", {}))
        if not isinstance(self.shift, dict) or set(self.shift) != set(self.cases["state_limits"]):
            self.issue("input", "shift_table", "expected all 16 state commands")
            if not isinstance(self.shift, dict):
                self.shift = {}
        seq = src.get("assembly_sequence")
        if not isinstance(seq, list) or not seq:
            self.issue("input", "assembly_sequence", "expected installation steps")
            seq = []
        self.asm.sequence = copy.deepcopy(seq)
        self.sequence = self.asm.sequence

    def _attach_hosts(self):
        """Infer candidate poses for installation hardware; joints must verify."""
        candidates = {}
        for j in self.joints.values():
            a, b = j["parts"]
            kind = j["type"]
            if kind == "fixed":
                for c in j.get("hardware", ()):
                    candidates.setdefault(c, []).append(a)
            elif kind == "bearing" and j.get("side") == (
                "minus" if self.parts[a].standard.get("type") == "TN" else "outer"
            ):
                candidates.setdefault(a, []).append(b)
            elif kind == "spring" and j.get("end") == 0:
                candidates.setdefault(a, []).append(b)
            elif kind == "seat":
                # A seal can have both a groove and a counterface. A unique host
                # is safe to infer here; competing claims must be resolved in joints.
                candidates.setdefault(a, []).append(b)
        for n, hosts in candidates.items():
            if n in self.body_of:
                continue
            ids = {self.body_of.get(h) for h in hosts}
            if len(ids) == 1 and None not in ids:
                self.body_of[n] = next(iter(ids))

    def _filters(self):
        self.only["states"] = tuple(map(str, self.only["states"]))
        for k in ("members", "pairs"):
            values = []
            for item in self.only[k]:
                if k == "pairs":
                    if len(item) != 2:
                        raise ValueError("expected pair of instances")
                    values.append(tuple(self.ref(x) for x in item))
                else:
                    values.append(self.ref(item))
            self.only[k] = tuple(values)
