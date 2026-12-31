"""只折算参考作答中可归因的独占等待，保留推理及其他墙钟预算。"""
from collections import Counter, defaultdict
from contextlib import ExitStack
import math
from pathlib import Path


PROTECTED = {"software", "spatial"}


def _require(ok, message):
    if not ok:
        raise ValueError(message)


def _name(value):
    return isinstance(value, str) and value and value == value.strip()


def _number(value):
    return type(value) in (float, int) and math.isfinite(value)


def _exclusive(run, budget):
    """同类等待取并集，整段扣除推理交集；剩余异类重叠时不能确定瓶颈。"""
    events = defaultdict(list)
    for field, width in (("inference", 2), ("waits", 3)):
        _require(isinstance(run[field], list), f"{field} 须为区间数组")
        for item in run[field]:
            _require(isinstance(item, list) and len(item) == width, f"{field} 区间格式有误")
            begin, end = item[:2]
            _require(_number(begin) and _number(end) and 0 <= begin < end <= budget,
                     f"{field} 起止秒数越界或无效")
            key = item[2] if width == 3 else None
            _require(width == 2 or _name(key), "等待区间缺少速率键")
            events[begin].append((key, 1))
            events[end].append((key, -1))

    active = Counter()
    parts = defaultdict(list)
    last = 0
    for now, changes in sorted(events.items()):
        if active and None not in active:
            _require(len(active) == 1, "不同负载的独占等待重叠，无法确定该段由谁阻塞")
            parts[next(iter(active))].append(now - last)
        for key, change in changes:
            active[key] += change
            if active[key] == 0:
                del active[key]
        last = now
    return {k: math.fsum(v) for k, v in parts.items()}


def _minutes(base, delta_s):
    # 按变化量就近取整，正负恰好半分钟均向远离零的方向取整。
    steps = math.floor(abs(delta_s) / 60 + 0.5)
    return base + (steps if delta_s >= 0 else -steps)


def _sample(run, budget, rates):
    waits = _exclusive(run, budget)
    _require(math.fsum(waits.values()) < budget, "记录把整卷都归为独占计算等待，缺少模型作答时间")
    costs = []
    for key, duration in waits.items():
        rate = rates.get(key)
        _require(_number(rate) and rate > 0, f"{key} 缺少同负载、同口径的有效实测速率")
        costs.append(duration / rate - duration)
    delta = math.fsum(costs)
    _require(math.isfinite(delta), "折算秒数超出计算范围")
    return {"source": run["source"], "exclusive_s": waits, "delta_s": delta,
            "predicted_s": budget + delta, "minutes": _minutes(budget // 60, delta)}


def estimate(task, rates, evidence):
    """同卷独立记录均指向同一调整方向才采用中位数。异常证据只回退，不挑样。"""
    base = task["minutes"]
    _require(type(base) is int and base > 0, "原始作答时长须为正整数分钟")
    budget = base * 60
    result = {"minutes": base, "reference_minutes": base, "adjusted": False,
              "weights": {}, "unscaled_weight": 1.0, "samples": [], "notes": []}

    def keep(reason):
        result["notes"].append(f"{reason}，保留原作答时长 {base} 分钟。")
        return result

    if task["key"] in PROTECTED:
        return keep("本卷有完整性校验")
    if not evidence:
        return keep("没有本题的参考作答时间记录")
    if not isinstance(rates, dict) or not rates:
        return keep("没有本题的配对速率")
    try:
        _require(isinstance(evidence, dict) and set(evidence) == {"paper_version", "minutes", "runs"},
                 "作答证据字段应为 paper_version、minutes、runs")
        _require(evidence["paper_version"] == task.get("paper_version") and
                 type(evidence["minutes"]) is int and evidence["minutes"] == base,
                 "参考卷号或原始时长与题表不符")
        runs = evidence["runs"]
        _require(isinstance(runs, list) and len(runs) >= 3, "独立参考作答记录不足三份")
        seen, samples = set(), []
        for run in runs:
            _require(isinstance(run, dict) and set(run) == {"source", "waits", "inference"},
                     "每份记录应有 source、waits、inference")
            _require(_name(run["source"]) and run["source"] not in seen, "参考记录标识缺失或重复")
            seen.add(run["source"])
            samples.append(_sample(run, budget, rates))
    except (ValueError, ArithmeticError) as exc:
        return keep(str(exc))

    result["samples"] = samples
    ordered = sorted(samples, key=lambda s: s["delta_s"])
    # 选总变化量居中的记录。偶数份时对中间两份的等待占比取平均。
    middle = ordered[(len(ordered) - 1) // 2 : len(ordered) // 2 + 1]
    keys = sorted({k for s in samples for k in s["exclusive_s"]})
    weights = {k: math.fsum(s["exclusive_s"].get(k, 0) for s in middle) / len(middle) / budget
               for k in keys}
    delta = math.fsum(s["delta_s"] / len(middle) for s in middle)
    result.update(weights=weights, unscaled_weight=max(0.0, 1 - math.fsum(weights.values())),
                  delta_s=delta, rates={k: rates[k] for k in keys})
    if ordered[0]["minutes"] <= 0:
        return keep("折算结果不足一个有效作答分钟")
    if ordered[0]["minutes"] <= base <= ordered[-1]["minutes"]:
        return keep("参考记录未一致指向至少一分钟的增减")
    minutes = _minutes(base, delta)
    result.update(minutes=minutes, adjusted=True)
    result["notes"].append(f"按 {len(samples)} 份参考记录的独占等待，将作答时长从 {base} 分钟调至 "
                           f"{minutes} 分钟。本项只调整作答总时长。")
    return result


# 仅列出发卷材料中明确表示作答时长的片段。不得对整份文档做数字替换。
_TEXT = {
    "sports": (120, {
        "task.md": [
            ("三项作答共用 2 小时（120 分钟）", "三项作答共用 {m} 分钟"),
            ("半程只提醒“剩余 60 分钟”", "半程只提醒“剩余 {half}”"),
            ("**开发资源。** 120 分钟内", "**开发资源。** {m} 分钟内"),
        ],
        "sports/data/rules.md": [
            ("三项共用 120 分钟作答时间", "三项共用 {m} 分钟作答时间"),
            ("半程只提醒“剩余 60 分钟”", "半程只提醒“剩余 {half}”"),
        ],
    }),
    "nesting": (60, {"task.md": [
        ("请在 60 分钟内，将给定的 960 个", "请在 {m} 分钟内，将给定的 960 个"),
        ("限时 60 分钟，读题、编程、搜索和检查", "限时 {m} 分钟，读题、编程、搜索和检查"),
    ]}),
    "sokoban": (90, {"task.md": [("九关合计限时 90 分钟", "九关合计限时 {m} 分钟")]}),
    "frontier-math": (90, {"task.md": [
        ("二十六道证明题，共用 90 分钟", "二十六道证明题，共用 {m} 分钟"),
    ]}),
    "go-engine": (180, {"task.md": [
        ("在 180 分钟（3 小时）内独立写出", "在 {m} 分钟内独立写出"),
    ]}),
    "transmission": (120, {"task.md": [("作答时间为 120 分钟。", "作答时间为 {m} 分钟。")]}),
    "hardware": (180, {
        "task.md": [("限时 180 分钟。提交可编辑的 KiCad", "限时 {m} 分钟。提交可编辑的 KiCad")],
        "kit/README.md": [("**作答时间 180 分钟。**", "**作答时间 {m} 分钟。**")],
    }),
    "arena": (120, {
        "task.md": [
            ("两题共用 120 分钟，合计 100 分", "两题共用 {m} 分钟，合计 100 分"),
            ("调试和保存都计入这 120 分钟", "调试和保存都计入这 {m} 分钟"),
        ],
        "paint.md": [("与《双艇竞速》共用 120 分钟", "与《双艇竞速》共用 {m} 分钟")],
        "racing.md": [("与《涂色大战》共用 120 分钟", "与《涂色大战》共用 {m} 分钟")],
    }),
}


def _targets(work, task, minutes):
    key = task["key"]
    _require(key in _TEXT and key not in PROTECTED, "受保护或尚无时长改写规则的题目须保留原时长")
    base, edits = _TEXT[key]
    _require(base == task["minutes"] and task.get("statement_file", "task.md") == "task.md",
             "原题时长或题面路径已变化，请重新核实改写规则")
    work = Path(work)
    _require(work.is_dir() and not work.is_symlink() and not work.is_junction(), "须使用新卷的 work 目录")
    _require(not work.resolve().is_relative_to(Path(__file__).resolve().parents[1] / "statements"),
             "禁止修改随包原始题面")
    half = f"{minutes // 2} 分 30 秒" if minutes % 2 else f"{minutes // 2} 分钟"
    targets = {}
    for relative, pairs in edits.items():
        path = work
        for part in Path(relative).parts:
            path = path / part
            _require(not path.is_symlink() and not path.is_junction(), f"不能改写链接 {relative}")
        _require(path.is_file() and path.stat().st_nlink == 1, f"{relative} 缺失或有硬链接")
        targets[relative] = [(old, new.format(m=minutes, half=half)) for old, new in pairs]
    return targets, half


def verify(work, task, minutes):
    """核对原始或已调整的时长片段。其他资源及比赛预算由各题独立核对。"""
    try:
        _require(type(minutes) is int and minutes > 0, "作答时长须为正整数分钟")
        if task["key"] not in _TEXT and minutes == task["minutes"]:
            return []
        targets, _ = _targets(work, task, minutes)
        for relative, pairs in targets.items():
            text = (Path(work) / relative).read_text("utf-8")
            for before, after in pairs:
                if minutes == task["minutes"]:
                    _require(text.count(before) == 1, f"{relative} 的原始作答时长与计划不符")
                    continue
                _require(text.count(after) == 1 and before not in text,
                         f"{relative} 的作答总时长或半程文字与计划不符")
    except (OSError, KeyError, ValueError) as exc:
        return [str(exc)]
    return []


def apply(work, task, minutes):
    """仅改新建作答副本。先核对全部目标和文字，任何不匹配均在写入前报错。"""
    _require(type(minutes) is int and minutes > 0, "作答时长须为正整数分钟")
    if minutes == task["minutes"]:
        return []
    _require(not any((Path(work).parent / name).exists()
                     for name in ("issued.json", "submission", "collected.json")),
             "不能更改已发卷或已收卷的作答时间")
    targets, half = _targets(work, task, minutes)
    with ExitStack() as stack:
        checked = []
        for relative, pairs in targets.items():
            stream = stack.enter_context((Path(work) / relative).open("r+b"))
            raw = stream.read()
            text = raw.decode("utf-8")
            for before, after in pairs:
                _require(text.count(before) == 1 and after not in text,
                         f"{relative} 的作答时长文字已变化或重复，请核对题面")
                text = text.replace(before, after)
            checked.append((stream, raw, text.encode("utf-8")))

        def write(stream, data):
            stream.seek(0)
            stream.write(data)
            stream.truncate()
            stream.flush()

        touched = []
        try:
            for stream, raw, new in checked:
                touched.append((stream, raw))
                write(stream, new)
        except OSError:
            for stream, raw in reversed(touched):
                write(stream, raw)
            raise
    return [f"已同步作答时长至 {', '.join(targets)}。按 {minutes} 分钟收卷，半程为 {half}。"]
