"""公开原版实测、作答核组选择和离线分析。不会启动判卷或变更标尺。"""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re
from statistics import median
import subprocess


PAPER = "extreme-opt-2-v2"
POLICY = "live-tiered-log15-v2"
METHOD = "software-public-wsl-1"
WORKER = Path(__file__).with_name("_software_wsl.py")
TRAIN = ("boot", "smp", "pages", "encode", "region", "gather", "update")
HOLDOUT = ("mixed", "switch", "patches")
SOURCE = Path("statements") / "底层系统性能优化"


def _require(test, msg):
    if not test:
        raise ValueError(msg)


def _positive(value):
    _require(type(value) in (int, float) and math.isfinite(value) and value > 0,
             "要求正且有限的计时、目标或倍率")
    return value


def _unique(items):
    data = {}
    for key, value in items:
        _require(key not in data, f"JSON 键重复 {key}")
        data[key] = value
    return data


def _read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=_unique)


def _save(path, data):
    content = json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x", encoding="utf-8") as out:
        out.write(content)


def _hash(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def _distro(name):
    _require(isinstance(name, str) and re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]*", name),
             "请选择名称仅含字母、数字、下划线、点和连字符的专用 WSL 发行版")
    return name


def _cpu_key(cpus):
    _require(isinstance(cpus, list) and len(cpus) == 8
             and all(type(c) is int and c >= 0 for c in cpus)
             and sorted(set(cpus)) == cpus, "WSL 必须选择 8 个不同、递增的逻辑处理器")
    return ",".join(map(str, cpus))


def _timings(row):
    qrows, arows = row["qemu"], row["array"]
    _require([r["case"] for r in qrows] == ["boot", "smp", "pages", "mixed", "switch"]
             and [Path(r["case"]).stem for r in arows] == ["planes", "stations", "revisit", "patches"],
             "公开样例缺项、重复或顺序不符")
    for item in qrows:
        _require(item["ok"] is True and item["mode"] == "release" and item["seed"] == 0
                 and item["cpus"] == (4 if item["case"] == "smp" else 1)
                 and item["baseline_cached"] is False and item["current"] is None
                 and item["verification"] == "expected", "整机原版校验失败或混入缓存")
    for item in arows:
        _require(item["ok"] is True and item["target"] == "baseline" and item["seed"] == 1,
                 "数组原版校验失败")
    times = {r["case"]: r["baseline"]["elapsed_ms" if r["case"] == "boot" else "work_ms"]
             for r in qrows}
    planes, stations, revisit, patches = arows
    times.update(encode=planes["metrics"]["encode_ms"], region=planes["metrics"]["region_total_ms"],
                 gather=stations["metrics"]["gather_total_ms"], update=revisit["metrics"]["update_total_ms"],
                 patches=_positive(patches["elapsed_ns"]) / 1e6)
    return {key: _positive(times[key]) for key in TRAIN + HOLDOUT}


def _aggregate(data):
    groups = data["groups"]
    visible = data["available"]
    _require(len(visible) >= 8 and sorted(set(visible)) == visible and
             all(type(c) is int and c >= 0 for c in visible), "WSL 可用核集合无效")
    _require(groups == [visible[:8]] + ([visible[:15:2]] if len(visible) >= 15 else []),
             "候选核集合与实际可见编号不符")
    result = {_cpu_key(g): {name: [] for name in TRAIN + HOLDOUT} for g in groups}
    expected = [(n, cpus) for n in range(1, 4) for cpus in (groups if n % 2 else groups[::-1])]
    _require([(r["round"], r["cpus"]) for r in data["rounds"]] == expected, "公开样例的轮次不全或顺序不符")
    for row in data["rounds"]:
        group = result[_cpu_key(row["cpus"])]
        for name, ms in _timings(row).items():
            group[name].append(ms)
    return result


def measure(topic, hw, row, folder, options):
    """Only for explicitly requested measurements on the chosen machine."""
    distro = _distro(getattr(options, "distro", "Ubuntu"))
    worker = WORKER.read_text(encoding="utf-8-sig").encode("utf-8")
    base = dict(method=METHOD, distro=distro, paper_version=PAPER, scoring_version=7,
                worker_sha256=hashlib.sha256(worker).hexdigest(), windows_cpus=row.get("cpus", []))
    try:
        _require(len(row["cpus"]) == 8 and row["memory_mib"] == 16384, "请先核对 Windows 作答资源")
        proc = subprocess.run(["wsl.exe", "-d", distro, "--user", "nobody", "--exec", "/usr/bin/python3", "-IB", "-",
                               "public-baselines"], input=worker, cwd=topic / SOURCE / "projects",
                              capture_output=True, timeout=1500)
        if proc.returncode:
            raise ValueError((proc.stderr or proc.stdout)[-1200:].decode("utf-8", "replace").replace("\0", ""))
        data = json.loads(proc.stdout, object_pairs_hook=_unique)
        groups = _aggregate(data)
        raw = folder / "public-runs.json"
        _save(raw, data)
        return base | {"available": True, "raw_sha256": _hash(raw), "samples_ms": groups,
                       **{k: data[k] for k in ("materials", "compiler", "guest_sha256",
                                                "kernel", "python", "groups")},
                       "visible": data["available"]}
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as exc:
        return base | {"available": False, "reason": f"WSL 公开原版测量未完成，{exc}"}


def _medians(sample):
    _require(sample["method"] == METHOD and sample["paper_version"] == PAPER and
             sample["scoring_version"] == 7 and sample["available"] is True, "系统优化测量协议或卷号不符")
    for key in ("worker_sha256", "materials", "guest_sha256", "raw_sha256"):
        _require(re.fullmatch("[a-f0-9]{64}", sample[key]), f"缺少有效的 {key}")
    groups = sample["groups"]
    visible = sample["visible"]
    _require(groups == [visible[:8]] + ([visible[:15:2]] if len(visible) >= 15 else []),
             "实测核组和可见 CPU 不符")
    _require(set(sample["samples_ms"]) == {_cpu_key(group) for group in groups}, "核组样本缺失")
    result = {}
    for group, values in sample["samples_ms"].items():
        _require(set(values) == set(TRAIN + HOLDOUT), "必须完成同一套公开样例")
        for readings in values.values():
            _require(isinstance(readings, list) and len(readings) == 3, "须保留三轮原版计时")
        result[group] = {name: median(map(_positive, readings)) for name, readings in values.items()}
    return result


def _prompt(distro, cpus):
    if not cpus:
        return ""
    return (f"本卷 Linux 入口为 wsl.exe -d {_distro(distro)} --exec taskset -c {_cpu_key(cpus)} ./linux 。"
            "母题中的 wsl.exe --exec ./linux 统一换用此入口，其余参数、标准输入用法均保留。"
            "Windows 与 WSL 合计限 8 个逻辑处理器、16 GiB 内存。两题共用同一段作答时间。")


def derive(reference, local):
    local = local or {}
    distro = _distro(local.get("distro", "Ubuntu"))
    result = dict(applied=False, notes=[], ratios={}, validation={}, distro=distro, wsl_cpus=[],
                  prompt="", concurrency=8, quota_percent=None)
    notes = result["notes"]
    if not local.get("available"):
        notes.append(local.get("reason") or "缺少 WSL 样本，按原卷准备，先在专用环境核验核组。")
        return result
    readings = _medians(local)
    cpus = local["groups"][0]
    result.update(wsl_cpus=cpus, prompt=_prompt(distro, cpus))
    if not reference or not reference.get("available"):
        notes.append("无同版参考机 WSL 样本，使用本机前八个可用逻辑处理器和原预算。")
        return result
    ref = _medians(reference)[_cpu_key(reference["groups"][0])]
    for tag in ("worker_sha256", "materials", "compiler", "guest_sha256"):
        if reference[tag] != local[tag]:
            notes.append(f"两侧 {tag} 不同，保留本机默认资源，不作速度折算。")
            return result
    if (reference["kernel"], reference["python"]) != (local["kernel"], local["python"]):
        notes.append("两侧内核或 Python 版本不同，记录环境差异。")
    ranking = []
    for cpus in local["groups"]:
        group = readings[_cpu_key(cpus)]
        rates = {k: _positive(ref[k] / group[k]) for k in TRAIN}
        gaps = [abs(math.log(r)) for r in rates.values()]
        ranking.append((max(gaps), sum(gaps), cpus, rates))
    _, _, chosen, ratios = min(ranking)
    group = readings[_cpu_key(chosen)]
    validation = {k: dict(reference_ms=ref[k], local_ms=group[k], r=_positive(ref[k] / group[k]))
                  for k in HOLDOUT}
    result.update(applied=True, wsl_cpus=chosen, prompt=_prompt(distro, chosen),
                  ratios=ratios, validation=validation,
                  candidates={_cpu_key(c): rates for _, _, c, rates in ranking})
    # A shared quota cannot improve slow tasks. Only suggest a conservative trial if all are faster.
    slowest = min(ratios.values())
    if slowest > 1:
        result.update(concurrency=max(1, math.ceil(8 / slowest)),
                      quota_percent=max(1, math.ceil(100 / slowest)))
        notes.append("各校准项均偏快。并发与 CPU 配额为饱和负载的独立试验建议，未经复验不自动施加。")
    else:
        notes.append("保留八线程预算。出现慢项时避免统一降速，专项测量不直接决定作答时长。")
    notes.append("验证样例独立保留。核组只用于作答，评分沿用 原版配对。")
    return result


def _config(decision):
    cpus = decision["wsl_cpus"]
    if cpus:
        _cpu_key(cpus)
    return {"distro": _distro(decision["distro"]), "wsl_cpus": cpus,
            "memory_mib_total": 16384, "logical_cpus_total": 8, "reference_minutes": 90,
            "paper_version": PAPER, "scoring_version": 7,
            "trial_only": {k: decision[k] for k in ("concurrency", "quota_percent")}}


def apply(topic, run, decision):
    config = _config(decision)
    _save(run / "judge" / "software.json", config)
    messages = ["按《系统优化》用普通账户另行展开 Linux 工程，核实 Windows 与 WSL 合计限额后发卷。",
                "判卷另用独立环境，不沿用作答核组或配额。"]
    if not config["wsl_cpus"]:
        messages.append("未取得 WSL 有效核集合，须先手动确认实际八线程和入口。")
    return messages


def verify(topic, run, decision):
    errors = []
    try:
        config = _config(decision)
        if _read(run / "judge" / "software.json") != config:
            errors.append("软件卷部署记录与校准决定不同")
        if decision["prompt"] != _prompt(config["distro"], config["wsl_cpus"]):
            errors.append("本地 WSL 入口与核集合不一致")
        if decision["applied"] and not config["wsl_cpus"]:
            errors.append("已校准的作答记录缺少核集合")
        source = topic / SOURCE
        files = {"task.md": source / "底层系统性能优化.md", "linux": source / "linux"}
        files.update({p.relative_to(source).as_posix(): p for p in (source / "projects").rglob("*")
                      if p.is_file() and p.suffix != ".pyc" and "__pycache__" not in p.parts})
        names = b"\0".join(name.encode() for name in sorted(files))
        if hashlib.sha256(names).hexdigest() != "37885ec21bca589c001736d1ec5f3f48980ef2809d26b3db2a83f84b19df95a4":
            errors.append("系统优化原版公开材料路径清单不匹配")
        for name, original in files.items():
            copy = run / "work" / name
            if not copy.is_file() or copy.is_symlink() or _hash(original) != _hash(copy):
                errors.append(f"受保护的公开材料变更或缺失 {name}")
    except (OSError, ValueError, KeyError, TypeError) as error:
        errors.append(f"系统优化部署记录不可用，{error}")
    return errors


# Offline evidence only. Do not import the judge or run code from any report directory.
STAGES = {"qemu": {"G": 4, "P": 2, "C": 3, "M": 2, "S": 2},
          "array": {"C": 4, "R": 5, "L": 4, "U": 4, "M": 4}}
TRIPLES = {"qemu": {"G2", "G3"}, "array": {"R0", "R1", "R2", "R3", "L0", "L1", "L2", "M0", "M1"}}
ARRAY_TIMES = {"C": set(), "R": {"gather", "slice", "full"},
               "L": {"gather", "slice", "full", "encode", "commit", "tail"},
               "U": {"gather", "slice", "full", "commit", "tail"},
               "M": {"gather", "slice", "full", "encode", "commit", "tail"}}


def _time_metric(cell, repeats):
    target = _positive(cell["target_speedup"])
    _require(cell["unit"] == "ns" and target > 1 and cell["repeat_observations"] == repeats,
             "时间项单位、目标或配对次数不符")
    t, x = _positive(cell["T"]), _positive(cell["X"])
    for side, cost in (("reference", t), ("candidate", x)):
        values = cell[side + "_samples"]
        _require(len(values) == repeats and median(map(_positive, values)) == cost,
                 "计时和原始中位数不符")
    ratio = _positive(t / x)
    _require(math.isclose(_positive(cell["ratio"]), ratio), "摘要倍率不符")
    return {"T_ns": t, "X_ns": x, "ratio": ratio, "target_speedup": target, "pairs": repeats}


def timing_rows(summary):
    _require(summary["paper_version"] == PAPER and summary["scoring_version"] == 7
             and summary["comparison"] == POLICY and summary["pending"] == {}
             and set(summary["tasks"]) == set(STAGES), "需完整结案的 同机配对摘要")
    times, excluded = {}, []
    for task, stages in STAGES.items():
        report = summary["tasks"][task]
        if report["status"] == "invalid_task":
            excluded.append(task)
            continue
        _require(report["status"] == "done" and set(report["stages"]) == set(stages), "分题未结案或缺场")
        for stage, count in stages.items():
            part = report["stages"][stage]
            if part["status"] == "invalid":
                excluded.append(f"{task}/{stage}")
                continue
            start = int(task == "qemu")
            ids = {stage + str(i) for i in range(start, start + count)}
            _require(part["status"] in ("valid", "partial") and set(part["instances"]) == ids,
                     f"{task}/{stage} 未结案或缺实例")
            for ident in sorted(ids):
                case = part["instances"][ident]
                key = f"{task}/{stage}/{ident}"
                if case["status"] == "invalid" and part["status"] == "partial":
                    excluded.append(key)
                    continue
                _require(case["status"] == "valid" and case["comparison"] == POLICY, f"{key} 未经配对")
                metrics = (ARRAY_TIMES[stage] if task == "array" else
                           {"time"} if stage == "C" else {"time", "work"})
                costs = case["costs"]
                _require({k for k, cell in costs.items() if cell["unit"] == "ns"} == metrics,
                         f"{key} 时间项不符")
                for name in sorted(metrics):
                    times[f"{key}/{name}"] = _time_metric(costs[name], 3 if ident in TRIPLES[task] else 1)
    return times, excluded


def _receipt(summary_path):
    receipt = _read(summary_path.with_name("receipt.json"))
    _require(receipt["comparison"] == POLICY and receipt["inputs"]["tar"] is True, "需要收卷归档对应的回执")
    files = receipt["inputs"]["files"]
    _require(files and set(files) <= set(STAGES) and all(
        re.fullmatch("[a-f0-9]{64}", digest) for digest in [receipt["config_digest"], *files.values()]),
        "收卷或配置摘要无效")
    return receipt["config_digest"], files


def _pair(local, reference, target_receipt):
    receipt = _receipt(local)
    _require(local.resolve() != reference.resolve() and receipt == _receipt(reference)
             and receipt[0] == target_receipt[0], "同卷对照要求两份独立记录、相同归档和同一冻结表")
    a, _ = timing_rows(_read(local))
    b, _ = timing_rows(_read(reference))
    result = {}
    for key in sorted(a.keys() & b.keys()):
        x, y = a[key], b[key]
        _require(x["target_speedup"] == y["target_speedup"] and key.split("/")[0] in receipt[1],
                 "两侧端点不一致或缺答卷凭据")
        result[key] = {"local": x["ratio"], "reference": y["ratio"],
                       "baseline_speed": _positive(y["T_ns"] / x["T_ns"]),
                       "candidate_speed": _positive(y["X_ns"] / x["X_ns"]),
                       "log_shift": math.log(y["ratio"]) - math.log(x["ratio"])}
    return result, receipt[1]


def _factor(profile, rates):
    _require(isinstance(profile, dict) and profile and set(profile) <= set(rates),
             "成本分解缺少对应的独立测量")
    _require(math.isclose(math.fsum(map(_positive, profile.values())), 1.0, rel_tol=1e-9),
             "独占阶段的本机耗时份额须合计为 1")
    return _positive(math.fsum(rates[name] * fraction for name, fraction in profile.items()))


def theory(times, document, summary_hash):
    _require(document["summary_sha256"] == summary_hash and document["metrics"],
             "成本分解需绑定本次摘要并指定时间项")
    rates = {}
    for name, sample in document["measurements"].items():
        ref, here = sample["reference_ms"], sample["local_ms"]
        _require(name and isinstance(sample["source"], str) and sample["source"].strip()
                 and isinstance(ref, list) and isinstance(here, list) and len(ref) == len(here) >= 3,
                 "需注明测量来源并提供至少三轮同工作量两机实测")
        rates[name] = _positive(median(map(_positive, ref)) / median(map(_positive, here)))
    items = {}
    for key, spec in document["metrics"].items():
        _require(key in times and not key.endswith("/tail")
                 and not (key.startswith("qemu/S/") and key.endswith("/work")),
                 f"不能用串行分解校正 {key}")
        _require(spec["serial_complete"] is True and isinstance(spec["source"], str)
                 and spec["source"].strip(), "需有覆盖完整且互不重叠的两侧独立剖析记录")
        kt = _factor(spec["baseline"], rates)
        kx = _factor(spec["candidate"], rates)
        items[key] = {"baseline_factor": kt, "candidate_factor": kx,
                      "conditional_ratio": _positive(times[key]["ratio"] * kt / kx)}
    return {"measured_speed": rates, "items": items}


def analyze(local, reference=None, profiles=None, controls=()):
    times, excluded = timing_rows(_read(local))
    report = {"kind": "software-timing-only", "summary_sha256": _hash(local),
              "time_metrics": times, "excluded": excluded}
    if profiles:
        report["theory"] = theory(times, _read(profiles), report["summary_sha256"])
        report["profiles_sha256"] = _hash(profiles)
    if reference or controls:
        receipt = _receipt(local)
    if reference:
        report["same_submission"], _ = _pair(local, reference, receipt)
        report["reference_sha256"] = _hash(reference)
    if controls:
        # Distinct per-project archives only. Never extrapolate a target from control scores.
        used = {task: {digest} for task, digest in receipt[1].items()}
        report["controls"] = []
        for first, second in controls:
            pairs, files = _pair(first, second, receipt)
            _require(pairs, "对照卷没有共同有效的时间指标")
            for task in {key.split("/")[0] for key in pairs}:
                _require(files[task] not in used.setdefault(task, set()), "对照与目标或另一份对照重复")
                used[task].add(files[task])
            report["controls"].append({"local_sha256": _hash(first), "reference_sha256": _hash(second),
                                       "inputs": files, "observed": pairs})
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    cmd = parser.add_subparsers(required=True).add_parser("analyze", help="离线核对 summary.json")
    cmd.add_argument("--local", type=Path, required=True)
    cmd.add_argument("--reference", type=Path)
    cmd.add_argument("--profiles", type=Path)
    cmd.add_argument("--control", type=Path, nargs=2, action="append", default=[])
    cmd.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    try:
        _save(args.out, analyze(args.local, args.reference, args.profiles, args.control))
    except (OSError, ArithmeticError, TypeError, ValueError, KeyError, AttributeError) as exc:
        parser.error(f"无法完成 离线分析，{exc}")


if __name__ == "__main__":
    main()
