"""使用冻结的 probe.py 在同一 Windows Job 条件下对照不同核组与整组 CPU 份额。"""

import hashlib
import json
import math
from pathlib import Path
import statistics
import subprocess
import sys

import limit
import probe


def candidates(hw, selected):
    """用原计划、各类核的前段和后段，始终保留每类核的数量和每核占用线程数。"""
    cores = hw["cores"]
    labels = {}
    for core in cores:
        ids = [i for i in core["cpus"] if i in selected]
        if ids:
            label = (core["kind"], core.get("efficiency_class"), len(ids))
            labels[label] = labels.get(label, 0) + 1
    if (not selected or len(set(selected)) != len(selected)
            or sum(width * n for (_, _, width), n in labels.items()) != len(selected)):
        raise ValueError("核组编号重复或与本机可见物理核不符")
    groups = [list(selected)]
    for reverse in (False, True):
        cpus = []
        for (kind, level, width), count in sorted(labels.items(), key=lambda p: -p[0][2]):
            # 先满足双线程，再用剩余的独立核满足单线程。
            available = [c for c in cores if c["kind"] == kind and c.get("efficiency_class") == level
                         and len(c["cpus"]) >= width and set(c["cpus"]).isdisjoint(cpus)]
            for c in sorted(available, key=lambda c: c["cpus"][0], reverse=reverse)[:count]:
                cpus.extend(c["cpus"][:width])
        if len(cpus) == len(selected) and all(set(cpus) != set(g) for g in groups):
            groups.append(sorted(cpus))
    return groups


def _reference(root, profile, task):
    script = root / "probe.py"
    digest = hashlib.sha256(script.read_text(encoding="utf-8").encode()).hexdigest()
    batches, hashes = [], {}
    expected = probe.cpu_ids(task["answer_resources"]["cpus"])
    for number in range(1, 4):
        path = root / "reference" / profile / f"{number}.json"
        data = probe.load(path)
        probe.validate(data)
        if data["source"] != digest or data["cpus"] != expected:
            raise ValueError("参考样本的探针摘要或核组与本卷不一致")
        if batches and any(data[k] != batches[0][k] for k in ("cpu", "os", "python", "zlib", "checks")):
            raise ValueError("三批样本的参考机、运行环境或输出校验值不一致")
        batches.append(data)
        hashes[path.name] = hashlib.sha256(path.read_bytes()).hexdigest()
    if len({b["utc"] for b in batches}) != 3:
        raise ValueError("参考批次重复")
    return batches, hashes


def _interpreter(exe, reference):
    if not exe.is_file():
        raise ValueError("找不到指定的 Windows 采样解释器")
    cmd = [str(exe), "-B", "-X", "utf8", "-c",
           "import sys,platform,zlib; print(sys.implementation.name,platform.python_version(),"
           "zlib.ZLIB_RUNTIME_VERSION,sys.maxsize.bit_length())"]
    versions = subprocess.check_output(cmd, text=True, encoding="utf-8", timeout=20).split()
    if versions != ["cpython", reference["python"], reference["zlib"], "63"]:
        raise ValueError(f"采样需 64 位 CPython {reference['python']} 和 zlib {reference['zlib']}，"
                         "可用 --probe-python 指定匹配的 python.exe")


def _sample(root, hw, exe, folder, config):
    """每次启动全新的受限 Job。原始计时、资源文件和启动日志均留在卷外。"""
    folder.mkdir()
    limits = folder / "limits.json"
    record = folder / "sample.json"
    limits.write_text(json.dumps(config, ensure_ascii=False, indent=2), encoding="utf-8")
    command = [sys.executable, "-B", "-X", "utf8", str(root / "limit.py"), "--record", str(limits),
               "--", str(exe), "-B", "-X", "utf8", str(root / "probe.py"), "sample",
               "--cpus", ",".join(map(str, config["cpus"])), "--out", str(record)]
    log = folder / "probe.log"
    with log.open("xb") as stream:
        result = subprocess.run(command, stdout=stream, stderr=subprocess.STDOUT, timeout=180)
    rate = config["cpu_rate"]
    if result.returncode or f"cpu_rate={rate or 'null'} " not in log.read_text(encoding="utf-8", errors="replace"):
        raise RuntimeError(f"{folder.name}/probe.log 中的启动、限额回读或采样未通过")
    sample = probe.load(record)
    probe.validate(sample)
    if sample["cpus"] != config["cpus"] or any(sample[k] != hw[k] for k in ("cpu", "os")):
        raise ValueError("本地样本的核组、处理器或系统版本与计划不符")
    # probe 在受限进程中探测，只能看到 Job 允许的核。
    expected = {tuple(i for i in c["cpus"] if i in config["cpus"]) for c in hw["cores"]} - {()}
    if {tuple(c["cpus"]) for c in sample["cores"]} != expected:
        raise ValueError("采样进程可见的物理核与计划不符")
    return sample


def _ratios(references, local):
    # 每批都走原版配对校验。参考端共 15 个读数，本地每项仅用一次五轮采样。
    for batch in references:
        probe.pair(batch, [local])
    return {name: statistics.median(t for ref in references for t in ref["times_s"][name])
            / statistics.median(times) for name, times in local["times_s"].items()}


def _rank(trial):
    # 先最小化最坏倍率，再比较平均绝对对数偏差。相同优先不降速。
    delta = [abs(math.log(r)) for r in trial["ratios"].values()]
    return max(delta), statistics.mean(delta), trial["cpu_rate"] is not None


def _suggest(trial, total):
    """从整组的实测偏差估算下一候选。单线程组只有 single 读数。"""
    threads = len(trial["cpus"])
    mode = "group-" if threads > 1 else "single-"
    factors = [r for name, r in trial["ratios"].items() if name.startswith(mode)]
    # 仅在整组两项都较快时开始限速。单个慢项不能靠再限速恢复。
    if trial["cpu_rate"] is None and min(factors) <= 1:
        return None
    ceiling = 10000 * threads / total
    current = trial["cpu_rate"] or ceiling
    candidate = round(current / statistics.geometric_mean(factors))
    return candidate if 0 < candidate < ceiling and candidate != current else None


def tune(topic, hw, task, row, folder, options):
    """单题串行执行，任一必要步骤失败就保留原核组，明确报告未配对。"""
    root = Path(topic) / "复测"
    key = task["key"]
    notes, trials = [], []
    output = {"status": "fallback", "cpus": list(row["cpus"]), "cpu_rate": None,
              "ratios": {}, "validation": {}, "notes": notes, "trials": trials}
    if key == "go-engine" or row.get("blocked"):
        notes.append("围棋共享资源或作答资源未就绪，未运行 CPU 自动校准。")
        return output
    if key in {"software", "hardware", "arena"}:
        notes.append("选核和整组速率只覆盖 Windows 作答宿主，WSL 内的 CPU 与内存仍须另行核对。")
    if options.no_cap:
        notes.append("按 --no-cap 仅比较未限速核组。")
    try:
        profile = row["cpu_profile"]
        if not profile or Path(profile).name != profile or profile in {".", ".."}:
            raise ValueError("无可用的参考核组")
        references, hashes = _reference(root, profile, task)
        output.update(profile=profile, references_sha256=hashes)
        exe = Path(options.probe_python or sys.executable).resolve()
        _interpreter(exe, references[0])
        total = limit.system_threads(limit.kernel())
        output["system_threads"] = total
        groups = candidates(hw, row["cpus"])
        validations = {}

        def measure(cpus, rate):
            label = f"{len(trials) + 1:02d}"
            cfg = {"task": key, "memory_mib": row["memory_mib"], "cpus": cpus, "cpu_rate": rate}
            measured = _sample(root, hw, exe, Path(folder) / label, cfg)
            ratios = _ratios(references, measured)
            train = {k: r for k, r in ratios.items() if k.split("-")[1] in probe.TRAIN}
            validations[label] = {k: r for k, r in ratios.items() if k.split("-")[1] in probe.HOLDOUT}
            trial = {"sample": label, "cpus": cpus, "cpu_rate": rate, "ratios": train}
            trials.append(trial)
            return trial

        raw = [measure(group, None) for group in groups]
        if not options.no_cap:
            for trial in raw:
                # 最多两次。第二次按受限实测速率修正，理论值永不直接交付。
                for _ in range(2):
                    rate = _suggest(trial, total)
                    if rate is None:
                        break
                    trial = measure(trial["cpus"], rate)
        winner = min(trials, key=_rank)
        output.update(winner)
        output.update(status="measured", validation=validations[winner["sample"]])
        notes.append("Windows 通用 CPU 校准只选择核组与份额，独立验证使用字节映射。作答时长与专项预算另行核实。")
        if winner["cpu_rate"] is not None:
            notes.append("作答须按 limits.json 启动同一棵 Windows Job 进程树。整组速率不保证单线程等速。")
    except (ArithmeticError, KeyError, OSError, RuntimeError, TypeError, ValueError,
            subprocess.SubprocessError) as exc:
        notes.append(f"CPU 自动校准未完成，保留原核组且不限速。请核对样本和日志。原因是 {exc}")
    return output
