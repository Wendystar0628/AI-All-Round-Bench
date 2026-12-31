"""Steady load diagnostics for a shaft-level draft. No CAD or search."""
from __future__ import annotations

import argparse
import csv
from fractions import Fraction
import json
from math import cos, pi, radians, sin, tan, tau
from pathlib import Path
from types import SimpleNamespace

import numpy as np

from .kinematics_math import Relation, Space
from .kinematics_model import Mesh
from .kinematics_sharing import factor, parallel_paths
from .loads_model import Frame, finite, gear_stresses, positive


def _name(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError("编号须为非空字符串")
    return value


def _pair(value):
    if not isinstance(value, list) or len(value) != 2:
        raise ValueError("须提供长度为 2 的数组")
    return value


def _ids(rows):
    if not isinstance(rows, list):
        raise ValueError("应提供带 id 的对象数组")
    entries = {_name(row["id"]): row for row in rows}
    if len(entries) != len(rows):
        raise ValueError("重复的 id")
    return entries


def _root_approx(z, radius, internal):
    # Half a pitch at the working circle and one working module of addendum.
    angle = pi / (2 * z)
    sag = radius * (1 - cos(angle))
    return dict(s_mm=2 * radius * sin(angle),
                h_mm=2 * radius / z + (-sag if internal else sag))


class Draft:
    def __init__(self, raw, kit):
        self.cases = json.loads((kit / "conditions/cases.json").read_bytes())
        with (kit / "conditions/duty.csv").open(encoding="utf-8-sig", newline="") as f:
            self.target = {r["state"]: Fraction(r["target_ratio"]) for r in csv.DictReader(f)}
        self.materials = json.loads((kit / "materials.json").read_bytes())
        self.base, self.ip, self.op = (_name(raw[k]) for k in ("base", "input", "output"))
        bodies = raw["bodies"]
        if not isinstance(bodies, dict) or len({self.ip, self.op, self.base}) != 3:
            raise ValueError("bodies 须为对象，机架、输入和输出须不同")
        self.centers = {_name(b): complex(*map(finite, _pair(v["yz_mm"])))
                        for b, v in bodies.items()}
        if not {self.ip, self.op, self.base} <= self.centers.keys():
            raise ValueError("找不到机架、输入或输出")
        self.parent = {b: _name(v["parent"]) for b, v in bodies.items() if "parent" in v}
        self.orbit = {}
        self.notes = []
        for b, p in self.parent.items():
            if (p not in bodies or p == self.base or p in self.parent
                    or b in (self.base, self.ip, self.op) or self.centers[b] == self.centers[p]):
                raise ValueError(f"{b} 的公转关系无效")
            v = bodies[b]
            if "mass_kg" in v or "x_mm" in v:
                self.orbit[b] = positive(v["mass_kg"]), finite(v["x_mm"])
            else:
                self.notes.append(f"{b} 未提供质量与质心，支承估算未计该构件公转惯性力")
        if self.centers[self.ip] or self.centers[self.op]:
            self.notes.append("输入或输出轴偏离整机中心线，按所给位置计算局部机构")
        entries = _ids(raw.get("meshes", []))
        self.meshes = {k: self._mesh(k, r) for k, r in entries.items()}
        self.geared = {b for m in self.meshes.values() for b in m.gear.bodies if b != self.base}
        self.space = Space(sorted(set(bodies) - {self.base}), self.base,
                           (m.gear.relation for m in self.meshes.values()))
        self.packs = {}
        terminals = {self.base, self.ip, self.op}
        for k, row in _ids(raw.get("elements", [])).items():
            a, b = self._ends(row["sides"])
            if (a in self.parent or b in self.parent or
                    self.base not in (a, b) and self.centers[a] != self.centers[b]):
                raise ValueError(f"{k} 的接合轴线无效")
            self.packs[k] = Relation(k, ((a, 1), (b, -1)))
            terminals.update((a, b))
        if len(self.packs) > 8:
            raise ValueError("接合元件多于 8 个")
        # Match the rating calculation. A legacy count cannot create or hide a path.
        paths = parallel_paths((m.gear for m in self.meshes.values()), terminals)
        counts = {k: len(group) for group in paths for branch in group for k in branch}
        for k, item in self.meshes.items():
            n = counts.get(k, 1)
            item.branch_count, item.gamma = n, factor(n)
            if entries[k].get("branch_count", n) != n:
                self.notes.append(f"{k} 的 branch_count 与草案不符，按识别出的 {n} 条路径计算")
        self.supports = []
        for k, r in _ids(raw.get("supports", [])).items():
            b, p = self._ends([r["body"], r["other"]])
            if (b == self.base or p in self.parent or
                    (p != self.parent[b] if b in self.parent else
                     p != self.base and self.centers[p] != self.centers[b])):
                raise ValueError(f"{k} 的径向支承关系无效")
            x, quarter = finite(r["x_mm"]), positive(r["width_mm"]) / 4
            self.supports.append(SimpleNamespace(
                sid=k, body=b, other=p, radial_points=((x - quarter,), (x + quarter,))))
        self.frame = None
        if not set(self.space.index) <= {s.body for s in self.supports}:
            self.notes.append("未列齐各转动构件的径向支承，不估算支承反力")
        else:
            try:
                self.frame = Frame(self.space.index, self.supports, self.base)
            except (ValueError, np.linalg.LinAlgError) as exc:
                self.notes.append(f"未解出径向支承布局，{exc}")

    def _ends(self, value):
        a, b = map(_name, _pair(value))
        if a == b or a not in self.centers or b not in self.centers:
            raise ValueError(f"构件不存在或重合，{a}、{b}")
        return a, b

    def _mesh(self, k, r):
        a, b = self._ends(r["bodies"])
        c = _name(r.get("carrier", self.base))
        if c not in self.centers or c in self.parent:
            raise ValueError(f"{k} 的参考构件无效")
        for body in (a, b):
            if (body in self.parent and self.parent[body] != c or
                    body not in self.parent and c != self.base and
                    self.centers[body] != self.centers[c]):
                raise ValueError(f"{k} 的轴线不随指定参考构件运动")
        teeth = tuple(_pair(r["teeth"]))
        inner = tuple(_pair(r.get("internal", [False, False])))
        if any(type(t) is not int or t <= 0 for t in teeth):
            raise ValueError(f"{k} 齿数须为正整数")
        if (any(type(v) is not bool for v in inner) or all(inner)
                or any(inner[i] and teeth[i] <= teeth[1-i] for i in (0, 1))):
            raise ValueError(f"{k} 的内外齿与齿数不相容")
        line = self.centers[b] - self.centers[a]
        distance = positive(abs(line))
        pitch = distance / (abs(teeth[0] - teeth[1]) if any(inner) else sum(teeth))
        radii = [pitch * z for z in teeth]
        yz = tuple((self.centers[u].real, self.centers[u].imag) for u in (a, b))
        gear = Mesh(k, (a, b), c, (a, b), yz, teeth, inner, pitch / 1000)
        alpha = finite(r["alpha_deg"])
        n = r.get("branch_count", 1)
        if not 0 <= alpha < 90 or type(n) is not int or n < 1:
            raise ValueError(f"{k} 工作压力角或并联支路数无效")
        roots = ([_root_approx(z, rw, i) for z, rw, i in zip(teeth, radii, inner)]
                 if "roots" not in r else _pair(r["roots"]))
        for root in roots:
            positive(root["s_mm"])
            positive(root["h_mm"])
        materials = ([self.materials[name] for name in _pair(r["materials"])]
                     if "materials" in r else [{}, {}])
        return SimpleNamespace(
            gear=gear, radii=radii, line=line / distance, pressure=tan(radians(alpha)),
            width=positive(r["width_mm"]), x=finite(r["x_mm"]),
            roots=roots, approx="roots" not in r, by_material="materials" in r,
            bending_limits=[min(500, positive(m.get("bending_MPa", 500))) for m in materials],
            contact_limit=min(1450, *(positive(m.get("contact_MPa", 1450)) for m in materials)))

    def state(self, name, command):
        engaged = command["engaged"]
        if (not isinstance(engaged, list) or not all(k in self.packs for k in engaged)
                or len(set(engaged)) != len(engaged)):
            raise ValueError(f"{name} 的接合指令无效")
        space = self.space.branch(self.packs[k] for k in sorted(engaged))
        if name == "P":
            space.add(Relation("", ((self.op, 1),)))
        result = dict(dof=space.dof, terminal_rank=space.projection(self.ip, self.op),
                      redundant_rows=len(space.rows) - (space.n - space.dof))
        basis = space.drive(self.ip, self.op) if name == "N" else space.drive(self.ip)
        if basis is None:
            return dict(result, error="给定端轴转速后机构锁止或存在未约束自由度")
        speeds = basis[0]
        speed_limit = self.cases["state_limits"][name]
        rpm = speed_limit["input_rpm_cap"]
        if name in self.target:
            if not speeds[self.op]:
                return dict(result, error="输出轴转速为零")
            ratio = 1 / speeds[self.op]
            rpm = min(rpm, abs(ratio) * speed_limit["output_abs_rpm_cap"])
            deviation = abs(ratio / self.target[name] - 1)
            result.update(ratio=float(ratio), relative_error=float(deviation),
                          ratio_ok=deviation <= Fraction(str(self.cases["ratio_relative_tolerance"])))
        elif name == "N":
            result["speed_per_output"] = {k: float(v) for k, v in basis[1].items()}
        result["speed_per_input"] = {k: float(v) for k, v in speeds.items()}
        result["rpm"] = {k: float(v * rpm) for k, v in speeds.items()}
        relative = {s.sid: float(abs(speeds[s.body] - speeds[s.other]))
                    for s in self.supports if s.body in self.geared}
        result["gear_relative_factor"] = relative
        covered = self.geared <= {s.body for s in self.supports}
        result["relative_ok"] = (max(relative.values(), default=0.) <=
                                 self.cases["relative_gear_speed_factor"] if covered else None)
        if name in self.target:
            self._loads(space, ratio, speeds, result)
        return result

    def _loads(self, space, ratio, speeds, result):
        torque = self.cases["max_input_torque_Nm"]
        tangential, packs, _ = space.balance(self.ip, self.op, ratio, torque)
        transmitted = {k: abs(packs.get(k, 0.)) for k in self.packs}
        result.update(input_Nm=torque, output_external_Nm=-float(ratio * torque),
                      pack_transmitted_abs_Nm=transmitted,
                      pack_min_static_capacity_Nm={k: 1.25*t for k, t in transmitted.items()},
                      pack_required_Nm=transmitted,  # original field, unchanged units and values
                      meshes={}, supports=None)
        actions = []
        for k, item in self.meshes.items():
            g = item.gear
            ft = tangential[k]
            contact, bending = gear_stresses(ft * item.gamma, item.width,
                                             g.teeth, item.radii, any(g.internal), item.roots)
            result["meshes"][k] = dict(
                tangential_N=ft, branch_count=item.branch_count, factor=item.gamma,
                torque_Nm=[ft * g.pitch_m * term for _, term in g.relation.terms],
                bending_MPa=bending, bending_limits_MPa=item.bending_limits,
                contact_MPa=contact, contact_limit_MPa=item.contact_limit,
                assumed_root=item.approx, material_specified=item.by_material)
            # Same centre-line and pitch-point signs as MeshAction. No CAD
            # flank tracing: the draft supplies one working pressure angle.
            radial = abs(ft) * item.pressure * (1 if any(g.internal) else -1)
            vector = item.line * complex(radial, -ft if g.internal[1] else ft)
            for body, force in zip(g.bodies, (vector, -vector)):
                actions.append((body, item.x, force, speeds[g.carrier]))
        if self.frame is not None:
            result["supports"] = self._bearing_loads(actions, speeds, result["rpm"])

    def _bearing_loads(self, actions, speeds, rpm):
        # Keep phases of the same angular velocity together, including
        # stationary meshes. The triangle bound covers all relative phases.
        frame = self.frame
        rates = sorted({w for _, _, _, w in actions} |
                       {speeds[self.parent[b]] for b in self.orbit} | {0})
        mode = {w: i for i, w in enumerate(rates)}
        force = np.zeros((2 * len(frame.bodies), len(mode)), complex)
        for body, x, load, rate in actions:
            frame.add(force[:, mode[rate]], body, x, load)
        static, _ = frame.solve(force)
        for b, (mass, x) in self.orbit.items():
            p = self.parent[b]
            f = mass * (rpm[p] * tau / 60)**2 * (self.centers[b] - self.centers[p]) / 1000
            frame.add(force[:, mode[speeds[p]]], b, x, f)
        running, _ = frame.solve(force)
        out = {}
        for s in self.supports:
            idx = frame.map[s.sid]
            out[s.sid] = dict(
                relative_rpm=abs(rpm[s.body] - rpm[s.other]),
                zero_reference_N=float(abs(static[idx].sum(axis=1)).sum()),
                running_reference_N=float(abs(running[idx].sum(axis=1)).sum()),
                radial_bound_N=float(max(abs(static[idx]).sum(), abs(running[idx]).sum())))
        return out


def analyze(raw, kit):
    """Compute shaft-level estimates without opening any solid files."""
    draft = Draft(raw, Path(kit))
    table = raw["shift_table"]
    if not isinstance(table, dict) or not table or table.keys() - draft.cases["state_limits"].keys():
        raise ValueError("shift_table 须为包含已知挡位的非空对象")
    states = {name: draft.state(name, row) for name, row in table.items()}
    return dict(mode="draft", states=states, notes=draft.notes,
                assumptions=["无损稳态，冗余反力取最小加权范数，按草案传动关系识别并联路径，未验证实体",
                             "pack_required_Nm 与 pack_transmitted_abs_Nm 均为片组传递扭矩绝对值，"
                             "pack_min_static_capacity_Nm 为其 1.25 倍的最低静态容量要求，实有容量未测",
                             "工作压力角恒定，缺省齿根仅作量级估算",
                             "径向支承按名义啮合力求解，未计局部分载放大与轴向力",
                             "未核验换挡瞬态、驻车强度或耐久"])


def main(argv=None):
    parser = argparse.ArgumentParser(allow_abbrev=False, description=__doc__)
    parser.add_argument("--kit", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("draft", type=Path, help="结构草案 JSON")
    parser.add_argument("--out", type=Path, help="新建报告文件，省略则写入标准输出")
    args = parser.parse_args(argv)
    try:
        report = analyze(json.loads(args.draft.read_bytes()), args.kit)
        text = json.dumps(report, ensure_ascii=False, allow_nan=False, indent=2)
        if args.out is None:
            print(text)
        else:
            with args.out.open("x", encoding="utf-8") as f:
                print(text, file=f)
    except (ValueError, TypeError, KeyError, AttributeError, ArithmeticError, OSError) as exc:
        parser.error(str(exc))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
