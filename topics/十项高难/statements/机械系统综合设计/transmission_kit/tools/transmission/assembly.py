"""Assembly sequence, verified connections and actual straight-line insertion."""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass, field, replace
import math

import networkx as nx
import numpy as np

from common.geometry import nearest
from common.resolution import ASSEMBLY, FIT, ROUND_OFF, assembly_threshold

from . import assembly_install as install
from .assembly_sweep import Sweeper, TOOL_GAP


@dataclass
class Step:
    """All coordinates are world translations relative to the assembly position."""

    label: str
    raw: dict
    names: tuple[str, ...]
    installed: tuple[str, ...]
    path: tuple[np.ndarray, ...] = ()
    children: tuple[str, ...] = ()
    errors: list[str] = field(default_factory=list)
    path_error: str = ""
    welds: list[tuple[str, str]] = field(default_factory=list)
    weld_errors: list[str] = field(default_factory=list)
    present: tuple[str, ...] = ()

    @property
    def group(self):
        return "parts" in self.raw or "children" in self.raw


def _number(x):
    return type(x) in (float, int) and math.isfinite(x)


def _vector(v):
    if not isinstance(v, list) or len(v) != 3 or not all(_number(x) for x in v):
        raise ValueError("位移或方向须为三个有限数值")
    return np.asarray(v, dtype=float)


def _unit(v):
    scale = max(abs(v))
    if not (0 < scale < math.inf):
        raise ValueError("方向或行程为零或非有限")
    w = v / scale
    return w / math.hypot(*w)


def _path(raw):
    keys = "path" in raw, "segments" in raw, "direction" in raw or "distance" in raw
    if sum(keys) != 1:
        raise ValueError("须且只可选一种装入路径写法")
    if keys[2]:
        length = raw.get("distance")
        if not _number(length) or length <= 0:
            raise ValueError("distance 须为正数")
        direction = _unit(_vector(raw.get("direction")))
        return -direction * float(length), np.zeros(3)
    vectors = raw["path" if keys[0] else "segments"]
    if not isinstance(vectors, list) or not 1 <= len(vectors) - int(keys[0]) <= 3:
        raise ValueError("每步限一至三段直线")
    vectors = tuple(_vector(v) for v in vectors)
    if keys[0] and vectors[-1].any():
        raise ValueError("路径终点偏移须为零")
    with np.errstate(over="raise", invalid="raise"):
        if keys[0]:
            path = vectors
        else:
            points = [np.zeros(3)]
            for delta in reversed(vectors):
                points.append(points[-1] - delta)
            path = tuple(reversed(points))
        for a, b in zip(path, path[1:]):
            _unit(b - a)
    return path


def _ref(ctx, name):
    if not isinstance(name, str) or not name:
        raise ValueError("实例引用须为非空字符串")
    k = ctx.ref(name)
    if k not in ctx.parts or ctx.parts[k].interface:
        raise ValueError("不能装入外部或缺失的实体")
    return k


def _datum(ctx, step):
    """Only a lone stationary housing can establish the empty bench datum."""
    raw = step.raw
    if "datum" in raw:
        if raw["datum"] is not True or set(raw) != {"part", "datum"}:
            raise ValueError("基准件只能指定 part 和 datum=true")
    elif not (set(raw) == {"part", "path"} and isinstance(raw["path"], list)
              and len(raw["path"]) == 2 and all(not _vector(v).any() for v in raw["path"])):
        return False
    if step.label != "1" or step.installed or len(step.names) != 1:
        raise ValueError("只有顶层首步可原地放置单个基准壳体")
    n = step.names[0]
    if (not getattr(ctx, "base", None) or ctx.body_of.get(n) != ctx.base or n in ctx.standard
            or ctx.parts[n].role != "housing"):
        raise ValueError("原地放置要求属于基体的自制壳体")
    return True


def _weld(ctx, pair):
    if not isinstance(pair, list) or len(pair) != 2:
        raise ValueError("welds 每项应为两个实例引用")
    a, b = (_ref(ctx, x) for x in pair)
    if a == b:
        raise ValueError("不能自焊")
    return tuple(sorted((a, b)))


def steps(ctx) -> dict[str, Step]:
    """Decode steps in completion order, isolated from malformed siblings.

    The installed prefix starts empty for each nested group. Neither the parts
    of an enclosing group nor a later welding operation are available there.
    """
    result = {}
    seams = {tuple(sorted(j["parts"])) for j in ctx.joints.values() if j["type"] == "weld"}
    declared = defaultdict(list)

    def walk(seq, prefix, level):
        installed = {}
        present = set()
        labels = []
        if not isinstance(seq, list):
            return ()
        for index, item in enumerate(seq, 1):
            label = prefix + str(index)
            labels.append(label)
            raw = item if isinstance(item, dict) else {}
            step = Step(label, raw, (), tuple(installed))
            if not isinstance(item, dict):
                step.errors.append("装配步须为对象")
            if ("part" in raw) == ("parts" in raw):
                step.errors.append("须且只可选 part 或 parts")
            if "angle" in raw or "state" in raw or raw.get("package", False) is not False:
                step.errors.append("本题禁止指定 angle、state 或省略预装过程")
            names = raw.get("parts", [raw.get("part")])
            if not isinstance(names, list) or not names:
                names = []
                step.errors.append("零件列表须为非空数组")
            local = {}
            for part in names:
                try:
                    name = _ref(ctx, part)
                except (ValueError, TypeError, KeyError) as exc:
                    step.errors.append(str(exc))
                    continue
                if name in local or name in installed:
                    step.errors.append("本层重复装入 " + name)
                local[name] = None
            step.names = tuple(local)
            if step.group:
                children = raw.get("children")
                if "parts" not in raw or len(local) < 2:
                    step.errors.append("子装配须用 parts 列出互异成员")
                if not isinstance(children, list) or len(children) < 2:
                    step.errors.append("子装配至少有两个直接子步骤")
                if level >= 4:
                    step.errors.append("预装嵌套超过四层")
                else:
                    step.children = walk(children, label + ".", level + 1)
                members = Counter(n for sub in step.children for n in result[sub].names)
                if members != Counter(step.names):
                    step.errors.append("子步骤须不重不漏覆盖父步成员")
                actual = {n for child in step.children for n in result[child].present}
                step.present = tuple(name for name in step.names if name in actual)
            elif "part" in raw and len(step.names) == 1:
                step.present = step.names
            try:
                step.path = (np.zeros(3),) if _datum(ctx, step) else _path(raw)
            except (TypeError, ValueError, ArithmeticError) as exc:
                step.path_error = str(exc)

            installed.update(local)
            present.update(step.present)
            welds = raw.get("welds", [])
            if not isinstance(welds, list):
                step.weld_errors.append("welds 须为实例对数组")
                welds = []
            for value in welds:
                try:
                    pair = _weld(ctx, value)
                except (ValueError, KeyError, TypeError) as exc:
                    step.weld_errors.append(str(exc))
                    continue
                declared[pair].append(step)
                if pair not in seams:
                    step.weld_errors.append(f"焊区 {pair} 未登记 weld")
                elif not all(n in present for n in pair):
                    step.weld_errors.append(f"焊区 {pair} 两端尚未在本层到位")
                else:
                    step.welds.append(pair)
            result[label] = step
        return tuple(labels)

    walk(ctx.raw.get("assembly_sequence"), "", 0)
    for pair, occurrences in declared.items():
        if len(occurrences) > 1:
            for label in dict.fromkeys(s.label for s in occurrences):
                step = result[label]
                step.weld_errors.append(f"同一对实例重复施焊 {pair}")
                step.welds = [v for v in step.welds if v != pair]
    return result


def weld_schedule(ctx) -> dict[tuple[str, str], str]:
    """Legal timing only. Actual physical welds are authenticated by joints."""
    return {pair: s.label for s in steps(ctx).values() for pair in s.welds}



def _coverage(ctx, plan):
    wanted = {name for name, part in ctx.parts.items() if not part.interface}
    top = [s for s in plan.values() if "." not in s.label]
    counts = Counter(n for s in top for n in s.names)
    missing = sorted(wanted - counts.keys())
    duplicate = sorted(n for n, k in counts.items() if k > 1)
    unmeasured = [str(n) for n, _ in getattr(getattr(ctx, "asm", None), "failures", ())]
    ok = bool(top and wanted and not missing and not duplicate and not unmeasured)
    ctx.emit("assembly", "coverage", ok, kind="coverage", value=len(wanted & counts.keys()),
             min_value=len(wanted), missing=missing, duplicate=duplicate,
             parts=missing + duplicate, top_steps=len(top), steps=len(plan), unmeasured=unmeasured,
             **({"dependency": "input.part"} if unmeasured else {}),
             **({} if ok else {"reason": "顶层步骤须不重不漏覆盖全部实例"}))


def _start(sweeper, step):
    if not step.names or not step.path:
        return dict(ok=False, missing=True, reason="缺少待装成员或起点偏移")
    for name in (*step.names, *step.installed):
        if name not in sweeper.shapes:
            return dict(ok=False, missing=True, dependency="input.part/" + name,
                        reason="缺少装入实体或装配位")
    if not step.installed:
        return dict(ok=True, empty_prefix=True)
    moving = sweeper.group_box(step.names) + step.path[0]
    fixed = sweeper.group_box(step.installed)
    distance = np.maximum(moving[0] - fixed[1], fixed[0] - moving[1])
    threshold = assembly_threshold(5.)
    for axis in np.flatnonzero(abs(distance - threshold) <= ASSEMBLY):
        side = int(fixed[0, axis] > moving[1, axis])
        moving[side, axis] = sweeper.extreme(step.names, axis, side) + step.path[0][axis]
        fixed[1 - side, axis] = sweeper.extreme(step.installed, axis, 1 - side)
        distance[axis] = max(moving[0, axis] - fixed[1, axis], fixed[0, axis] - moving[1, axis])
    k = int(np.argmax(distance))
    ok = distance[k] >= threshold
    return dict(ok=ok, value=float(distance[k]), min_value=5., resolution_mm=ASSEMBLY,
                unit="mm", axis="XYZ"[k],
                projections_mm=distance.tolist(), moving_box=moving.tolist(), fixed_box=fixed.tolist(),
                **({} if ok else {"reason": "两组整体起点包围盒无一轴分开至少 5 mm"}))


def _connections(ctx, step, schedule):
    """Connectivity uses only physical pairs already present in this group."""
    graph = nx.Graph()
    graph.add_nodes_from(step.names)
    sources = []

    def add(a, b, source):
        if a in graph and b in graph and a != b:
            if not graph.has_edge(a, b):
                sources.append([a, b, source])
            graph.add_edge(a, b)

    for jid, j in ctx.joints.items():
        a, b = j["parts"]
        kind = j["type"]
        if kind in ("mesh", "spline") and ctx.gear.get(jid, {}).get("ok"):
            # Physical tooth engagement suffices for carrying together. The
            # final axial stops need not be present yet.
            add(a, b, jid)
        if jid not in ctx.valid_joints:
            continue
        if kind == "weld":
            moment = schedule.get(tuple(sorted((a, b))), "")
            if moment.startswith(step.label + "."):
                add(a, b, jid)
        elif kind == "fixed":
            fasteners = ctx.mates.get(jid, {}).get("hardware", {})
            if fasteners and set(fasteners) <= graph.nodes:
                add(a, b, jid)
            # A present pin or screw also has its own verified cylindrical
            # fits. A missing fastener can never join two other members.
            for n in fasteners:
                add(n, a, jid)
                add(n, b, jid)
        elif kind == "park_contact" or (kind == "stop" and "profiles" in j):
            # A path contact in some other parking state is not present now.
            if a in graph and b in graph and nearest(ctx.world[a], ctx.world[b])[0] <= FIT + ROUND_OFF:
                add(a, b, jid)
        elif kind in ("revolute", "prismatic", "thread", "mesh", "spline", "bearing",
                      "seat", "spring", "stop"):
            add(a, b, jid)
            if kind == "prismatic" and j.get("opposite"):
                add(*j["opposite"]["parts"], jid)
    for element, rec in ctx.element_data.items():
        for a, b in rec.get("adjacent", ()):
            add(a, b, "element/" + element)
    components = sorted(sorted(c) for c in nx.connected_components(graph))
    ok = len(components) == 1 and len(graph) >= 2
    return dict(ok=ok, value=len(components), max_value=1, components=components,
                evidence=sources, **({} if ok else {"reason": "搬入前子装配尚未由内部实测关系连通"}))


def _spring_ready(ctx, name):
    rec = ctx.spring_data.get(name, {})
    if rec.get("ok"):
        return True
    # A separately invalid radial locator does not undo a certified seat
    # distance. joints installs the measured shape before accepting both ends.
    ends = {j.get("end") for jid, j in ctx.joints.items()
            if j["type"] == "spring" and j["parts"][0] == name and jid in ctx.valid_joints}
    return ends == {0, 1} and "length" in rec


def _tool_actions(ctx, step, holes):
    """Yield each fastening action, including late joining of a parent group."""
    moving = set(step.names)
    fixed = set(step.installed)
    for name in step.names:
        if "tool" in install.catalogue(ctx, name):
            if not step.group or fixed.intersection(holes.get(name, {})):
                yield name, False
    for name in step.installed:
        if name in holes and moving.intersection(holes[name]) and "tool" in install.catalogue(ctx, name):
            yield name, True


def _measurement(fn, *args):
    try:
        return fn(*args)
    except Exception as exc:
        return dict(ok=False, unresolved=True, checker_error=type(exc).__name__,
                    reason=f"装配几何未解：{exc}")


def _inherit_causes(record, failures):
    """Keep missing inputs and checker faults visible even after a measured hit."""
    for row in failures:
        if row.get("checker_error"):
            record.setdefault("checker_error", row["checker_error"])
            record["unresolved"] = True
        if row.get("missing"):
            record["missing"] = True
        if row.get("dependency"):
            record.setdefault("dependency", row["dependency"])


class _Verifier:
    def __init__(self, ctx, plan):
        self.ctx, self.plan = ctx, plan
        self.schedule = {pair: s.label for s in plan.values() for pair in s.welds}
        self.holes = install.bores(ctx)
        self.threads = install.bores(ctx, threads_only=True)
        self.sweeper = Sweeper(ctx)
        self.focus_pairs = {frozenset(pair) for pair in ctx.only.get("pairs", ())}
        self.focus_members = set(ctx.only.get("members", ()))
        self.bad_springs = {n for n in ctx.standard
                            if install.catalogue(ctx, n).get("role") in ("return_spring", "parking_spring")
                            and not _spring_ready(ctx, n)}

    def row(self, kind, result, suffix=""):
        record = dict(step=self.step.label, parts=list(self.step.names), kind=kind)
        record.update(result)
        passed = bool(record.pop("ok"))
        if not passed:
            record.setdefault("reason", "装配项未通过")
        key = kind + suffix
        self.checks[key] = passed
        self.ctx.emit("assembly", self.step.label + "/" + key, passed, **record)

    def _ordinary_pairs(self, start, end, mounting, counts):
        """Batch the exact first solid/solid AABB test over the installed prefix."""
        step = self.step
        boxes = self.sweeper.boxes
        # _start warms all boxes. Keep per-pair diagnostics when it could not,
        # and for elastic hosts, selection filters or invalid repeated members.
        if (len(step.installed) < 16 or self.focus_pairs or self.focus_members
                or mounting.get("hosts") or not set(step.names).isdisjoint(step.installed)
                or not all(n in boxes for n in (*step.names, *step.installed))):
            yield from ((a, b, False) for a in step.names for b in step.installed if a != b)
            return
        fixed = np.array([boxes[n] for n in step.installed])
        travel = np.array([np.minimum(start, end), np.maximum(start, end)])
        for a in step.names:
            moving = boxes[a] + travel
            # A zero gap accepts tangency. Tool sweeps (strict gap), support
            # plane allowances and every uncertain pair stay on the scalar path.
            apart = np.any((moving[0] >= fixed[:, 1]) | (fixed[:, 0] >= moving[1]), axis=1)
            if apart.any():
                counts["aabb"] += int(np.count_nonzero(apart))
            for i in np.flatnonzero(~apart):
                yield a, step.installed[i], False

    def _range(self, index, mounting, tool=None, stationary=False):
        step, ctx = self.step, self.ctx
        start, end = step.path[index - 1:index + 1]
        counts, errors, relief, selected = Counter(), [], [], []
        if tool is not None:
            # Validate the kit file even for the first installation.
            self.sweeper.tool(tool)
            pairs = [(tool, n, stationary) for n in step.installed if n != tool]
            pairs.extend((tool, n, not stationary) for n in step.names if n != tool)
        else:
            pairs = self._ordinary_pairs(start, end, mounting, counts)
        for a, b, together in pairs:
            if together:
                p = q = np.zeros(3)
            elif stationary:
                # Tool attached to a screw in the prefix, target being brought
                # to it. Express motion in the target's translating frame.
                p, q = -start, -end
            else:
                p, q = start, end
            if tool is None and mounting.get("ok") and b in mounting.get("hosts", ()):
                result = _measurement(install.elastic, ctx, self.sweeper, step,
                                      mounting["joint"], index)
                if "relief_mm" in result:
                    proof = dict(host=b, joint=mounting["joint"],
                                 radii_mm=result["relief_mm"], seated=result["seated"])
                    if "seal_gate" in result:
                        proof["seal_gate"] = result["seal_gate"]
                    relief.append(proof)
            else:
                result = self.sweeper.check(a, b, p, q, tool=tool is not None)
            springs = self.bad_springs.intersection((a, b))
            if springs and result.get("method") != "aabb" and not result.get("checker_error"):
                # The full free length includes every allowed compressed
                # shape; only a disjoint bounding box is used without the seats.
                result = dict(ok=False, method="spring_dependency",
                              dependency="spring/" + min(springs), reason="弹簧装配位座距未解")
            counts[result.get("method", "installation")] += 1
            if self.focus_pairs or self.focus_members:
                tested = frozenset((a, b))
                if ((not self.focus_pairs or tested in self.focus_pairs)
                        and (not self.focus_members or not tested.isdisjoint(self.focus_members))):
                    selected.append(dict(result, pair=result.get("pair", [a, b])))
            if not result["ok"]:
                if stationary and not together and "point" in result and "t" in result:
                    disp = start + result["t"] * (end - start)
                    result["point"] = (np.asarray(result["point"]) + disp).tolist()
                    result["offset"] = disp.tolist()
                errors.append(dict(result, pair=result.get("pair", [a, b])))
        record = dict(ok=not errors, segment=index, from_mm=start.tolist(), to_mm=end.tolist(),
                      pairs_checked=sum(counts.values()), methods=dict(counts))
        if tool is not None:
            record.update(tool_for=tool, strict_min_mm=TOOL_GAP, stationary=stationary)
        if relief:
            record["elastic"] = relief
        if selected:
            record["selected_pairs"] = selected
        if errors or selected:
            record["parts"] = list(dict.fromkeys(
                [*step.names, *(n for e in errors + selected for n in e["pair"])]))
        if errors:
            record.update(reason=errors[0]["reason"], pair=errors[0]["pair"], violations=errors)
            for key in ("point", "t", "offset", "gap_mm", "overlap_mm3", "interval",
                        "overlap_lower_bound_mm3", "overlap_box_mm"):
                if key in errors[0]:
                    record[key] = errors[0][key]
            _inherit_causes(record, errors)
        return record

    def prerequisites(self, step):
        yield "format", dict(ok=not step.errors, **(
            {"reason": "，".join(step.errors), "errors": step.errors} if step.errors else {}))
        yield "path", _measurement(install.path_axes, self.ctx, step)
        yield "start", _measurement(_start, self.sweeper, step)

    def verify(self, step, *, defer=False, prepared=None):
        self.step, self.checks = step, {}
        ctx = self.ctx
        for kind, result in prepared if prepared is not None else self.prerequisites(step):
            self.row(kind, result)
        if step.group:
            self.row("preassembly", _measurement(_connections, ctx, step, self.schedule))
        if step.weld_errors or step.welds:
            # Only the operation and its timing belong to this step. Joint
            # checks establish weld quality, and _connections uses only
            # verified joints when a group must be carried together.
            self.row("weld", dict(ok=not step.weld_errors, seams=step.welds,
                                  errors=step.weld_errors, **(
                {"reason": "，".join(step.weld_errors)} if step.weld_errors else {})))
        mounting = _measurement(install.mount, ctx, step)
        if "mounts" in step.raw or not mounting["ok"]:
            self.row("mounts", mounting)
        if len(step.names) == 1 and not step.group:
            n = step.names[0]
            role = install.catalogue(ctx, n).get("role")
            if role in ("screw", "pin"):
                self.row("hardware", _measurement(install.hardware, ctx, step, self.holes))
            if role in ("return_spring", "parking_spring"):
                solved = n not in self.bad_springs
                record = dict(ok=solved, length_mm=ctx.spring_data.get(n, {}).get("length"))
                if not solved:
                    record.update(reason="缺少装配位两端实测座距", dependency="spring/" + n)
                self.row("spring", record)
        if step.path and step.names:
            actions = list(_tool_actions(ctx, step, self.holes))
            for num, (tool, stationary) in enumerate(actions, 1):
                if not stationary and not step.group:
                    # Single installation was checked above, including
                    # its ordinary through holes as well as the thread.
                    continue
                opposite = step.names if stationary else step.installed
                threaded = tuple(h for h in opposite if h in self.threads.get(tool, {}))
                if not threaded:
                    continue
                # The thread has to engage axially in relative coordinates
                # even when a later step brings the nut side to a fixed screw.
                relative = tuple(-p for p in step.path) if stationary else step.path
                insertion = replace(step, names=(tool,), installed=threaded, path=relative)
                result = _measurement(install.hardware, ctx, insertion, self.threads)
                result.update(parts=[tool, *threaded], relative_thread=True, stationary=stationary)
                self.row("hardware", result, f"/thread/{num}")
            for segment in range(1, len(step.path)):
                self.row("sweep", _measurement(self._range, segment, mounting), f"/{segment}")
                for num, (tool, stationary) in enumerate(actions, 1):
                    record = _measurement(self._range, segment, mounting, tool, stationary)
                    record.setdefault("tool_for", tool)
                    self.row("tool", record, f"/{segment}/{num}")
        else:
            self.row("sweep", dict(ok=False, missing=True, reason="无可用装入路径或待装件"))
        if not defer:
            self.finish(step, self.checks)

    def finish(self, step, checks):
        # Children precede their parent. Consolidate after every local test
        # has run, even when an earlier part could not be installed.
        ctx = self.ctx
        self.step, self.checks = step, checks
        failed_children = [child for child in step.children
                           if not ctx.assembly.get(child, {}).get("ok")]
        local = all(self.checks.values())
        ok = local and not failed_children
        summary = dict(ok=ok, local_ok=local, parts=list(step.names), children=list(step.children),
                       failed_children=failed_children, checks=dict(self.checks),
                       prefix_count=len(step.installed))
        if not ok:
            summary["reason"] = "内部装配步未通过" if local else "本步存在未通过的装入检查"
            # Serial and deferred workers both append this step's rows immediately
            # before finish(). Keep the worker's checks map strictly boolean.
            _inherit_causes(summary, (row for row in ctx.rows[-len(checks):]
                                      if row.get("step") == step.label and not row["ok"]))
            _inherit_causes(summary, (ctx.assembly.get(k, {"dependency": "assembly/" + k + "/step"})
                                      for k in failed_children))
        ctx.assembly[step.label] = summary
        self.row("step", summary)


def run(ctx):
    """Evaluate all assembly steps, or selected subtrees, with local failures."""
    plan = steps(ctx)
    verifier = _Verifier(ctx, plan)
    filters = tuple(map(str, ctx.only.get("steps", ())))
    members = set(ctx.only.get("members", ()))
    for label in dict.fromkeys(filters):
        if label not in plan:
            ctx.issue("assembly", "unknown/" + label, "不存在该装配步", step=label,
                      kind="selection", missing=True)
    start = len(ctx.rows)
    _coverage(ctx, plan)
    # Check completeness separately, since missing operations have no step.
    for jid, j in ctx.joints.items():
        if j["type"] == "weld":
            label = verifier.schedule.get(tuple(sorted(j["parts"])))
            if not label:
                ctx.issue("assembly", "missing_weld/" + jid, "焊接关系缺少唯一合法实施时点",
                          joint=jid, parts=j["parts"], kind="weld", missing=True)
    if getattr(ctx, "checks", None) is not None:
        if getattr(ctx.checks, "grading", False):
            failed = next((r for r in ctx.rows[start:] if not r["ok"]), None)
            if failed is not None:
                failed["remaining_steps_not_needed"] = len(plan)
                return
        return ctx.checks.assembly(verifier)
    selected = [s.label for s in plan.values()
                if (not filters or s.label in filters)
                and (not members or not members.isdisjoint(s.names)
                     or not members.isdisjoint(s.installed))]
    for label, step in plan.items():
        if (filters or members) and not any(label == prefix or label.startswith(prefix + ".")
                                            for prefix in selected):
            continue
        try:
            verifier.verify(step)
        except Exception as exc:
            # Retain diagnostics already emitted and continue checking the
            # following steps against the original, unmodified prefix scene.
            failure = dict(ok=False, local_ok=False, unresolved=True, parts=list(step.names),
                           checker_error=type(exc).__name__,
                           children=list(step.children), reason=f"装配步核验未解：{exc}")
            ctx.assembly[label] = failure
            ctx.emit("assembly", label + "/step", step=label, kind="step", **failure)
