"""Expand optional assembly array shorthand. No CAD imports or design defaults."""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import sys


_ARRAYS = set((
    "parts poses joints contacts bodies rims supports assembly_sequence children welds "
    "hardware stops plates springs seals guides anti_rotation release_stops members engaged"
).split())


def _number(x):
    return type(x) in (int, float) and math.isfinite(x)


def _xyz(a):
    if not isinstance(a, list) or len(a) != 3 or not all(map(_number, a)):
        raise ValueError("array transform requires three finite numbers")
    return a


def _cs(degrees):
    # Exact quadrant turns keep declared axial paths and zero offsets exact.
    degrees %= 360
    if degrees % 90 == 0:
        return ((1, 0), (0, 1), (-1, 0), (0, -1))[int(degrees // 90)]
    angle = math.radians(degrees)
    return math.cos(angle), math.sin(angle)


class _Pattern:
    def __init__(self, row):
        if not isinstance(row, dict) or row.keys() - {
            "count", "delta", "center", "step_deg", "phase_deg"
        }:
            raise ValueError("unknown pattern fields")
        self.count = row.get("count")
        if type(self.count) is not int or not 1 <= self.count <= 512:
            raise ValueError("pattern count must be an integer in 1..512")
        self.delta = self.center = (0, 0, 0)
        self.step = 0
        if "delta" in row:
            if "center" in row or "step_deg" in row:
                raise ValueError("use either delta or center and step_deg")
            self.delta = _xyz(row["delta"])
        else:
            self.center = _xyz(row.get("center"))
            self.step = row.get("step_deg")
            if not _number(self.step):
                raise ValueError("expected finite step_deg")
        self.phases = row.get("phase_deg")
        if "phase_deg" in row and not (
            isinstance(self.phases, list) and len(self.phases) == self.count
            and all(map(_number, self.phases))
        ):
            raise ValueError("phase_deg requires one finite angle per copy")


class _Copy:
    def __init__(self, pattern, i):
        self.i = i
        self.c, self.s = _cs(pattern.step * i)
        self.cp, self.sp = _cs(pattern.phases[i] if pattern.phases else 0)
        center = pattern.center
        self.offset = [d * i + a - b for d, a, b in
                       zip(pattern.delta, center, self.vector(list(center)))]

    def vector(self, a):
        x, y, z = _xyz(a)
        return [x, self.c*y - self.s*z, self.s*y + self.c*z]

    def point(self, a):
        return [x + d for x, d in zip(self.vector(a), self.offset)]

    def pose(self, m):
        if not (isinstance(m, list) and len(m) == 4 and all(
            isinstance(r, list) and len(r) == 4 and all(map(_number, r)) for r in m
        )):
            raise ValueError("expected 4x4 numeric pose in pattern")
        # Preserve the submitted rotation and last row. The normal rigid-pose
        # validation still runs on every occurrence after expansion.
        x, y, z, p = (list(col) for col in zip(*m[:3]))
        cols = (self.vector(x), self.vector(y), self.vector(z), self.point(p))
        return [[a, self.cp*b + self.sp*c, self.cp*c - self.sp*b, d]
                for a, b, c, d in zip(*cols)] + [m[3][:]]

    def render(self, value, key=""):
        if key == "pose":
            return self.pose(value)
        if key in ("hint", "other_hint", "section_hint", "axis_hint"):
            return self.point(value)
        if key == "direction":
            return self.vector(value)
        if isinstance(value, dict):
            if "$repeat" in value:
                raise ValueError("nested $repeat is not allowed")
            return {k: self.render(v, k) for k, v in value.items()}
        if isinstance(value, list):
            fn = {"ends": self.point, "axis_hints": self.point, "poses": self.pose, "path": self.vector,
                  "segments": self.vector}.get(key, self.render)
            return [fn(v) for v in value]
        if isinstance(value, str):
            return value.replace("{i}", str(self.i)).replace("{n}", str(self.i + 1))
        return value


def expand(assembly: dict) -> dict:
    """Expand one level of array macros without modifying the source object."""
    if not isinstance(assembly, dict):
        raise ValueError("assembly must be a JSON object")
    patterns = assembly.get("patterns", {})
    if not isinstance(patterns, dict):
        raise ValueError("patterns must be a JSON object")
    definitions = {}
    for name, row in patterns.items():
        if not isinstance(name, str) or not name.strip():
            raise ValueError("invalid pattern name")
        definitions[name] = _Pattern(row)

    # Limit both tiny rows and oversized templates before constructing copies.
    slots, chars = 8192, 8_000_000

    def charge(items, count=1):
        nonlocal slots, chars
        slots -= len(items) * count
        chars -= len(json.dumps(items, ensure_ascii=False, separators=(",", ":"))) * count
        if slots < 0 or chars < 0:
            raise ValueError("assembly pattern expansion limit exceeded")

    def group(row, key):
        if key not in _ARRAYS or row.keys() - {"$repeat", "items", "reverse"}:
            raise ValueError(f"unsupported $repeat syntax in {key}")
        name, items, reverse = row["$repeat"], row.get("items"), row.get("reverse", False)
        if not isinstance(name, str) or name not in definitions:
            raise ValueError(f"undefined pattern {name!r}")
        if not isinstance(items, list) or not items or type(reverse) is not bool:
            raise ValueError("$repeat needs nonempty items and optional boolean reverse")
        pattern = definitions[name]
        charge(items, pattern.count)
        indices = range(pattern.count)
        for i in reversed(indices) if reverse else indices:
            copy = _Copy(pattern, i)
            for item in items:
                yield copy.render(item, "pose" if key == "poses" else "")

    def visit(value, key=""):
        if isinstance(value, dict):
            if "$repeat" in value:
                raise ValueError("$repeat must be an array entry")
            return {k: visit(v, k) for k, v in value.items()}
        if isinstance(value, list):
            result = []
            for item in value:
                if isinstance(item, dict) and "$repeat" in item:
                    result.extend(group(item, key))
                else:
                    result.append(visit(item))
            return result
        return value

    result = visit({k: v for k, v in assembly.items() if k != "patterns"})
    # Order matters: references can name instances created by a different
    # pattern, including a pattern written after the installation steps.
    lookup = None

    def install(steps):
        nonlocal lookup
        expanded = []
        for step in steps:
            if not isinstance(step, dict) or "$install" not in step:
                if isinstance(step, dict) and isinstance(step.get("children"), list):
                    step["children"] = install(step["children"])
                expanded.append(step)
                continue
            if lookup is None:
                lookup = _hardware_index(result)
            for row in _installation(step, *lookup):
                charge([row])
                expanded.append(row)
        return expanded

    if isinstance(result.get("assembly_sequence"), list):
        result["assembly_sequence"] = install(result["assembly_sequence"])
    return result


def _hardware_index(assembly):
    parts, joints = {}, {}
    for field, key, table in (("parts", "name", parts), ("joints", "id", joints),
                              ("contacts", "id", joints)):
        rows = assembly.get(field, [])
        for row in rows if isinstance(rows, list) else ():
            name = row.get(key) if isinstance(row, dict) else None
            if isinstance(name, str):
                table[name] = row if name not in table else None
    return parts, joints


def _installation(step, parts, joints):
    """Expand only the submitted hardware and its own declared insertion axes."""
    jid, distance = step.get("$install"), step.get("distance")
    reverse = step.get("reverse", False)
    if (step.keys() - {"$install", "distance", "reverse"} or not isinstance(jid, str)
            or not jid.strip() or not _number(distance) or distance <= 0 or type(reverse) is not bool):
        raise ValueError("$install requires fixed id, positive distance and optional boolean reverse")
    joint = joints.get(jid) or {}
    refs = joint.get("hardware")
    if joint.get("type") != "fixed" or not isinstance(refs, list) or not refs:
        raise ValueError("$install needs one fixed joint with hardware")
    for ref in reversed(refs) if reverse else refs:
        if not isinstance(ref, str):
            raise ValueError("$install hardware requires instance names")
        name, sep, tail = ref.partition("#")
        part = parts.get(name) or {}
        poses = part.get("poses", [part.get("pose")])
        if (not part.get("standard") or not isinstance(poses, list) or not poses
                or ("pose" in part and "poses" in part)
                or (not sep and len(poses) != 1)
                or (sep and (not tail.isascii() or not tail.isdigit() or tail.startswith("0")
                             or int(tail) > len(poses)))):
            raise ValueError(f"invalid or ambiguous $install instance {ref!r}")
        pose = poses[int(tail) - 1 if sep else 0]
        if not (isinstance(pose, list) and len(pose) == 4 and all(
                isinstance(row, list) and len(row) == 4 for row in pose)):
            raise ValueError("$install requires 4x4 hardware poses")
        yield dict(part=ref, direction=_xyz([row[0] for row in pose[:3]]),
                   distance=distance, axis_joint=jid)


def read_assembly(path) -> dict:
    """Read strict JSON and expand in memory. Never change the submitted bytes."""
    def unique(entries):
        obj = dict(entries)
        if len(entries) != len(obj):
            raise ValueError("duplicate JSON key")
        return obj

    def number(s):
        v = float(s)
        if not math.isfinite(v):
            raise ValueError("nonfinite JSON number")
        return v

    try:
        obj = json.loads(Path(path).read_text(encoding="utf-8-sig"), object_pairs_hook=unique,
                         parse_float=number, parse_constant=number)
        return expand(obj)
    except (ArithmeticError, RecursionError) as exc:
        raise ValueError(f"invalid assembly array or number: {exc}") from exc


def _check_duplicates(obj):
    # CLI diagnostic only. The normal checker preserves independent rows and
    # rejects duplicates with its existing per-table validation.
    names = set()
    for table, key in (("parts", "name"), ("joints", "id"), ("contacts", "id"),
                       ("bodies", "id"), ("rims", "id"), ("supports", "id")):
        src = obj.get("features") if table in {"bodies", "rims", "supports"} else obj
        rows = src.get(table) if isinstance(src, dict) else None
        if table != "contacts":
            names.clear()
        for row in rows if isinstance(rows, list) else ():
            name = row.get(key) if isinstance(row, dict) else None
            if isinstance(name, str):
                if name in names:
                    raise ValueError(f"duplicate {table}.{key}: {name}")
                names.add(name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("assembly", type=Path)
    parser.add_argument("--out", type=Path, help="new JSON file outside the answer directory")
    args = parser.parse_args()
    try:
        obj = read_assembly(args.assembly)
        _check_duplicates(obj)
        data = json.dumps(obj, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
        if args.out:
            if args.out.resolve().is_relative_to(args.assembly.resolve().parent):
                raise ValueError("keep --out outside the answer directory")
            args.out.parent.mkdir(parents=True, exist_ok=True)
            with args.out.open("x", encoding="utf-8") as f:
                f.write(data)
        else:
            sys.stdout.buffer.write(data.encode("utf-8"))
    except (ValueError, OSError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
