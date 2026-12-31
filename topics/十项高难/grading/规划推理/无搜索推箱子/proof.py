"""04、06 的分区代价下界与整图最优推数证明。仅用标准库。"""
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path

import distances

ROOT = Path(__file__).resolve().parent
ENGINE = ROOT / ("push_proof.exe" if os.name == "nt" else "push_proof")
LEVELS = ("04", "06")

# 06 静态活格按行、列排序后的整数势。来自单箱运输问题的对偶可行解。
# 无需信任生成过程，下面对所有推动检查 1 - phi(x) + phi(y) >= 0。
PHI_06 = (
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 9,
    0, 1, 2, 10, 11,
    0, 1, 2, 3, 2, 1, 9, 12,
    3, 4, 3, 7, 13,
    4, 5, 8, 14,
    5, 6, 7, 8, 9, 15,
    5, 8, 16, 9, 17, 8, 18,
    25, 26, 25, 24, 23, 22, 21, 20, 19,
    28, 27, 24, 21, 22, 28, 23, 20,
    28, 29, 30, 31, 32, 33, 34, 33, 32,
)


def partition(lv):
    live = lv.checker.alive
    if lv.lid == "04":
        gate = (7, 4)
        upper = {p for p in live if p[0] <= 6} | {gate}
        lower = (live - upper) | {gate}
        # 窄口在两张表中共享。每次推动只在包含起点和终点的表中收费。
        parts = [sorted(upper), [gate] + sorted(lower - {gate})]
        return parts, {p: 0 for p in live}
    if lv.lid == "06":
        left = {(r, c) for r, c in live if r <= 10 and c <= 7 and (r != 2 or c <= 4)}
        bottom = {p for p in live if p[0] >= 11}
        parts = [sorted(left), sorted(live - left - bottom), sorted(bottom)]
        return parts, dict(zip(sorted(live), PHI_06, strict=True))
    raise ValueError(lv.lid)


def numbers(*values):
    return " ".join(map(str, values))


def write_atomic(path, text):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
    try:
        tmp.write_text(text, encoding="utf-8", newline="\n")
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def read_proof(path, key):
    try:
        checksum, body = path.read_bytes().split(b"\n", 1)
        if checksum == hashlib.sha256(key + body).hexdigest().encode():
            return body.decode("ascii").splitlines()
    except (OSError, ValueError):
        pass
    return None


class Layout:
    """将地图、分区、推箱动作同步编码给建表和查表程序。"""

    def __init__(self, lv):
        self.lv = lv
        self.parts, phi = partition(lv)
        live, inside = lv.checker.alive, lv.checker.inside
        self.cells = list(dict.fromkeys(p for part in self.parts for p in part)) + sorted(inside - live)
        self.index = {p: i for i, p in enumerate(self.cells)}
        if set(self.cells) != inside or not lv.goals <= live or not lv.boxes0 <= live:
            raise ValueError("地图与分区不匹配")
        adjacent, pushes = [], []
        local = [[] for _ in self.parts]
        for x in self.cells:
            r, c = x
            for dr, dc in distances.DELTAS:
                y, stand = (r + dr, c + dc), (r - dr, c - dc)
                if y in inside:
                    adjacent.append((x, y))
                if x not in live or y not in live or stand not in inside:
                    continue
                cost = 1 - phi[x] + phi[y]
                if cost < 0:
                    raise ValueError("负边权，需重建势函数")
                total = 0
                for part, edges in zip(self.parts, local):
                    if x not in part and y not in part:
                        continue
                    charge = x in part and (lv.lid == "06" or y in part)
                    weight = cost if charge else 0
                    edges.append((x, y, stand, weight))
                    total += weight
                if total != cost:
                    raise ValueError("分区代价相加与整图不符")
                # 排序只控制同一深度内的尝试顺序，不排除任何合法推法。
                if lv.lid == "04":
                    upper = self.parts[0]
                    side = {(7, 3), (7, 5)}
                    rank = (-1000 * (x in upper and y not in upper)
                            + 100 * ((y in side) - (x in side))
                            + 10 * ((y[0] == 8) - (r == 8)) - dr)
                else:
                    rank = phi[y] * 10 - 40 * (y in lv.goals)
                pushes.append(numbers(self.index[x], self.index[y], self.index[stand], rank))
        lines = [numbers(len(inside), len(live), len(self.parts))]
        for cells, edges in zip(self.parts, local):
            lines.extend(self.pattern(cells, adjacent, edges))
        lines.append(numbers(*(phi[p] for p in self.cells[:len(live)])))
        lines.append(numbers(len(lv.goals), *self.ids(lv.goals)))
        lines.append(numbers(len(adjacent), *(self.index[p] for pair in adjacent for p in pair)))
        lines.append(numbers(len(pushes), *pushes))
        self.header = "\n".join(lines) + "\n"
        self.fingerprint = hashlib.sha256(self.header.encode()).hexdigest()

    def ids(self, positions):
        return sorted(self.index[p] for p in positions)

    def pattern(self, cells, adjacent, edges):
        lv = self.lv
        offset = self.index[cells[0]]
        if self.cells[offset:offset + len(cells)] != cells:
            raise ValueError("分区格子必须连续")
        # 区外箱子在投影中消失。把区外相连地面收缩为零代价行走节点。
        bits = {p: 1 << i for i, p in enumerate(cells)}
        rest = lv.checker.inside - set(cells)
        size = len(cells)
        while rest:
            comp = distances.connected(rest, min(rest))
            rest -= comp
            bits.update((p, 1 << size) for p in comp)
            size += 1
        graph = [0] * size
        for x, y in adjacent:
            graph[bits[x].bit_length() - 1] |= bits[y]
        goals = sum(bits[g] for g in lv.goals.intersection(cells))
        yield numbers(len(cells), offset, size, len(lv.boxes0), goals, len(edges))
        yield numbers(*graph)
        yield numbers(*(bits[p] for p in self.cells))
        for x, y, stand, w in edges:
            yield numbers(bits[x], bits[y] if y in cells else 0, bits[stand], w)

    def run(self, mode, prefix, data=""):
        result = subprocess.run(
            [str(ENGINE), mode, str(prefix)], cwd=ROOT, input=self.header + data,
            text=True, encoding="ascii", capture_output=True,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        if result.returncode:
            raise RuntimeError(f"整图验证程序失败 {result.returncode} {result.stderr}")
        return result.stdout.splitlines()

    def files(self):
        return [f"{self.lv.lid}-{i}.pdb" for i in range(len(self.parts))]

    def build(self):
        folder = distances.DIRECTORY
        folder.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=folder) as tmp:
            prefix = Path(tmp).relative_to(ROOT) / (self.lv.lid + "-")
            rows = self.run("build", prefix)
            if len(rows) != len(self.parts):
                raise RuntimeError("分区表数目有误")
            meta = {"input": self.fingerprint, "tables": {}}
            for name, count in zip(self.files(), rows):
                path = Path(tmp) / name
                meta["tables"][name] = {"entries": int(count), "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
                path.replace(folder / name)
            (folder / (self.lv.lid + ".json")).write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
        print(self.lv.lid, "分区下界表记录数", *rows)

    def verify_files(self):
        folder = distances.DIRECTORY
        meta = json.loads((folder / (self.lv.lid + ".json")).read_text(encoding="utf-8"))
        if meta["input"] != self.fingerprint:
            raise ValueError("地图、分区或势函数变更，请核实后重建下界表")
        for name in self.files():
            if hashlib.sha256((folder / name).read_bytes()).hexdigest() != meta["tables"][name]["sha256"]:
                raise ValueError(f"{name} 校验失败")
        return meta

    def replay_witness(self, state, route):
        boxes, player = state[:2]
        for u, v in zip(route[::2], route[1::2]):
            x, y = self.cells[u], self.cells[v]
            stand = 2*x[0]-y[0], 2*x[1]-y[1]
            free = self.lv.checker.inside - boxes
            if (x not in boxes or y not in free or abs(x[0]-y[0])+abs(x[1]-y[1]) != 1
                    or stand not in distances.connected(free, player)):
                raise ValueError("最优续解回放遇到非法推箱")
            boxes, player = (boxes - {x}) | {y}, x
        if boxes != self.lv.goals:
            raise ValueError("最优续解回放未通关")

    def prove(self, states, record, trace=False, *, checkpoint=None):
        jobs = {}
        seen = set()
        for state in states:
            b, p, push = state[:3]
            key = (b, self.lv.canonical_player(b, p))
            if key in seen:
                continue
            seen.add(key)
            if push:
                jobs[push] = state
        if not jobs:
            return []
        meta = self.verify_files()
        lines = [numbers(record, len(jobs))]
        for push, (b, p, *_) in jobs.items():
            lines.append(numbers(push, self.index[p], len(b), *self.ids(b)))
        data = "\n".join(lines) + "\n"
        # 仅在本轮裁判工作目录保存已核验的原始证明。恢复时仍检查表、回放续解并核对 DONE。
        saved = None
        if checkpoint is not None and not trace:
            key = (hashlib.sha256(ENGINE.read_bytes()).digest()
                   + json.dumps(meta, sort_keys=True).encode() + data.encode())
            saved = read_proof(checkpoint, key)
        results = saved if saved is not None else self.run(
            "trace" if trace else "score", f"distances/{self.lv.lid}-", data)
        best = record
        records = []
        for line in results[:-1]:
            i, d, h, expanded, *path = map(int, line.split())
            if not (0 <= h <= d < best and len(path) == 2*d):
                raise ValueError("证明输出无效")
            self.replay_witness(jobs[i], path)
            best = d
            records.append(dict(step=jobs[i][3], push=i, ok=True, rem_pushes=d, method="optimal",
                                lower_bound=h, expanded=expanded))
        if not results or results[-1] != f"DONE {best}":
            raise RuntimeError("最优性验证未完成，不能结算")
        if checkpoint is not None and not trace and saved is None:
            body = "\n".join(results) + "\n"
            write_atomic(checkpoint, hashlib.sha256(key + body.encode()).hexdigest() + "\n" + body)
        return records


if __name__ == "__main__":
    import score
    for lid in LEVELS:
        Layout(score.Level(lid)).build()
