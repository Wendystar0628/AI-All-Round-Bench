"""十项高难复测的跨机采集、配对、部署和开考前检查。仅作用于外部新卷。"""
import argparse
import hashlib
import importlib
import json
import math
from pathlib import Path
import platform
import shutil
import subprocess
import sys
from datetime import datetime, timezone

import answer_time
import auto_cpu
import machine
import retest as api

HERE = Path(__file__).resolve().parent
SCHEMA = "decathlonhard-calibration-1"
CUSTOM = {"arena": "auto_arena", "go-engine": "auto_go", "sports": "auto_sports",
          "software": "auto_software"}
MATCHES = {"go-engine": "diagnostic.json", "arena": "verification.json"}
DEFAULT_REFERENCE = HERE / "reference/reference.json"
RECOVERABLE = (OSError, ValueError, TypeError, KeyError, ImportError, RuntimeError, ArithmeticError,
               subprocess.SubprocessError)


def module(key):
    return importlib.import_module(CUSTOM.get(key, "auto_products"))


def fingerprint(value):
    content = json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    return hashlib.sha256(content.encode("utf-8")).hexdigest()


def tool_id():
    # 文本按 LF 核对，Windows 检出时自动换行不算算法变更。
    return fingerprint({p.name: p.read_text("utf-8-sig") for p in HERE.iterdir()
                        if p.suffix in {".py", ".cpp"} and not p.name.startswith("test_")})


def host_id(hw, python_version=None):
    return fingerprint({k: hw.get(k) for k in ("os", "cpu", "cores", "affinity", "memory_mib",
                                              "gpu", "gpu_memory_mib")} | {"python": python_version or platform.python_version()})


def check_numbers(rates):
    api.require(isinstance(rates, dict) and all(isinstance(k, str) and type(v) in (int, float)
                and v > 0 and math.isfinite(v) for k, v in rates.items()), "无效吞吐比")
    return rates


def metadata(hw):
    return {"schema": SCHEMA, "utc": datetime.now(timezone.utc).isoformat(), "revision": api.revision(),
            "manifest_sha256": api.digest(api.MANIFEST), "tools_sha256": tool_id(),
            "host": host_id(hw), "machine": hw, "python": platform.python_version()}


def load_reference(args, meta):
    if args.capture_reference:
        return {}, None, None
    path = args.reference or DEFAULT_REFERENCE
    if not args.reference and not path.is_file():
        return {}, None, None
    data = api.read(path)
    api.require(data.get("kind") == "reference" and isinstance(data.get("samples"), dict),
                "须使用 --capture-reference 生成的 reference.json")
    for k in ("schema", "manifest_sha256"):
        api.require(data.get(k) == meta[k], f"参考记录与本版 {k} 不一致，请使用配套发行版本")
    if data.get("tools_sha256") != meta["tools_sha256"]:
        # 随包数据保留采样当时的工具摘要。仅接受登记过的发布入口及完整原始样本。
        pins = api.read(HERE / "reference/tool_bindings.json")
        api.require(data.get("tools_sha256") == pins["measured_tools"]
                    and meta["tools_sha256"] == pins["published_tools"]
                    and data.get("samples_sha256") == pins["samples"]
                    and data["manifest_sha256"] == pins["manifest"],
                    "参考记录与工具不匹配，请使用配套发行材料")
    api.require(fingerprint(data["samples"]) == data["samples_sha256"], "参考数据摘要不符")
    api.require(host_id(data["machine"], data["python"]) == data["host"], "参考机登记信息不符")
    return data["samples"], api.digest(path), data["machine"]


def matches_cpu_source(hw):
    """随包合成 CPU 样本只对应登记机的原核组，不混用其他参考机的数据。"""
    return (hw is None or ("14700KF" in hw["cpu"].upper() and
            [sorted(c["cpus"]) for c in sorted(hw["cores"], key=lambda c: min(c["cpus"]))] ==
            [[k, k + 1] for k in range(0, 16, 2)] + [[k] for k in range(16, 28)]))


def share_sample(key, raw):
    # 对照赛引用此摘要。两端统一移除仅部署时需要的绝对路径，原始记录保留在私有目录。
    private = {"go-engine": {"deployment"}, "sports": {"python"}}
    return {k: v for k, v in raw.items() if k not in private.get(key, set())}


def measure_one(task, hw, row, out, args, reference, evidence):
    key = task["key"]
    special = module(key)
    notes = []
    cpu = {"cpus": row["cpus"], "cpu_rate": None, "ratios": {}, "status": "original",
           "notes": [], "validation": {}}
    # 参考端必须保留实际登记的作答配额，不能先按已有的合成样本自动降速。
    if key in api.PROFILES and row.get("custom_reference"):
        cpu.update(status="fallback", notes=["另选的参考机与随包 CPU 核组不同，不混用原机通用样本。"])
    elif key in api.PROFILES and not args.capture_reference:
        try:
            scratch = out / "cpu"
            scratch.mkdir()
            tuned = auto_cpu.tune(api.TOPIC, hw, task, row.copy(), scratch, args)
            api.validate_selection(hw, task, row | {"cpus": tuned["cpus"]})
            check_numbers(tuned["ratios"])
            cpu = tuned
        except RECOVERABLE as exc:
            cpu.update(status="fallback", notes=[f"CPU 调整未完成，使用原核组。{exc}"])
    row.update(cpus=cpu["cpus"], cpu_rate=cpu.get("cpu_rate"))
    notes.extend(cpu.get("notes", []))
    folder = out / "special"
    folder.mkdir()
    raw = special.measure(api.TOPIC, hw, row.copy(), folder, args)
    api.require(isinstance(raw, dict), f"{key} 专项没有返回记录")
    fingerprint(raw)
    api.save(out / "measurement.json", raw)
    decision = special.derive(reference, raw)
    api.require(isinstance(decision, dict) and type(decision["applied"]) is bool, "无效的专项校准决策")
    if reference is None:
        api.require(not decision["applied"], "缺少专用参考样本，不能改比赛或控制预算")
        notes.append("参考机采集，保留原预算。" if args.capture_reference else "无本题专用参考，保留原专项预算。")
    notes.extend(decision.get("notes", []))
    rates = dict(check_numbers(cpu["ratios"]))
    # 双艇的独立赛位吞吐只决定回合预算，不能拿来延缩整个合卷。
    if reference is not None and key != "arena":
        for k, v in check_numbers(decision.get("ratios", {})).items():
            api.require(k not in rates, f"速率键重复 {k}")
            rates[k] = v
    timing = answer_time.estimate(task, rates, evidence if not args.capture_reference else None)
    notes.extend(timing.get("notes", []))
    minutes = timing["minutes"]
    api.require(type(minutes) is int and minutes > 0, "作答分钟数无效")
    if minutes != task["minutes"]:
        api.require(evidence and not args.capture_reference and timing["adjusted"], "缺少作答时长调整依据")
    sample = share_sample(key, raw)
    result = {"schema": SCHEMA, "task": key, "cpu": cpu, "special": decision, "time": timing,
              "rates": rates, "notes": notes, "measurement_sha256": fingerprint(sample),
              "reference_sample_sha256": fingerprint(reference) if reference is not None else None,
              "time_evidence_sha256": fingerprint(evidence) if evidence else None,
              "original_minutes": task["minutes"], "minutes": minutes, "halfway_seconds": minutes * 30,
              "changed_budget": bool(decision["applied"] or cpu.get("cpu_rate") or minutes != task["minutes"])}
    row.update(minutes=minutes, calibration=result)
    return sample


def plan_integrity(plan):
    return fingerprint({k: v for k, v in plan.items() if k != "plan_id"})


def validate_plan(data, row, hw, key):
    if "calibration" not in row and "plan_id" not in data:
        return
    api.require(data.get("kind") in ("capture", "local") and data.get("plan_id") == plan_integrity(data),
                "校准计划已改变，请重新生成，不能手调已冻结的参数")
    api.require(data["tools_sha256"] == tool_id() and data["host"] == host_id(hw),
                "系统、解释器、硬件或校准工具变化，请重新校准")
    api.require(not row["blocked"], " / ".join(row["blocked"]))
    api.require("calibration" in row, "缺少本题测量，补齐材料后重新执行 calibrate")
    api.require(key != "go-engine" or sorted(row["cpus"]) == sorted(hw["affinity"]),
                "围棋作答应开放可见整组，对局分区只在比赛期间使用")
    cal = row["calibration"]
    api.require(cal["schema"] == SCHEMA and cal["task"] == key and cal["minutes"] == row["minutes"]
                and row["cpus"] == cal["cpu"]["cpus"], "校准记录不匹配")


def summarize(plan, out, errors, states):
    lines = ["# 本机校准记录", "", "以下为开考前资源与预算建议。未判卷，不能据此认定跨机成绩等效。", "",
             "| 题目 | Windows 编号 | 整机 CPU 上限 | 分钟 | 专项预算 |", "|---|---|---:|---:|---|"]
    notes = []
    for key, row in plan["tasks"].items():
        cal = row.get("calibration", {})
        rate = row.get("cpu_rate")
        quota = f"{rate/100:g}%" if rate else "未限速"
        mode = "未就绪" if not cal else ("已调整" if cal["special"]["applied"] else "原规则")
        if states[key]["prepared"] == "failed":
            mode += "，制卷失败"
        lines.append(f"| {key} | {','.join(map(str, row['cpus']))} | {quota} | {row['minutes']} | {mode} |")
        issues = row["blocked"] + row["missing"] + row["grading_missing"] + row["authoring_missing"]
        state = states[key]
        detail = row["notes"] + cal.get("notes", []) + issues
        if cal:
            special = cal["special"]
            detail.append(f"原卷 {cal['original_minutes']} 分钟，本轮 {cal['minutes']} 分钟，"
                          f"半程累计 {cal['halfway_seconds']} 秒。")
            if special.get("prompt"):
                detail.append(special["prompt"])
            if key == "go-engine":
                detail.append(f"选手核组 {special['candidate_cpus']}，对手核组 {special['opponent_cpus']}，"
                              f"可见显卡编号 {special['cuda_visible_devices']}。")
            if key == "arena":
                detail.append(f"WSL 核组 {special['cpus']}，并发 {special['workers']} 局。"
                              "本地对手的独立计时记录见制卷后的 judge/arena.json。")
        detail.append(f"副本核验 {state['prepared']}，独立对照 {state['matches']}。")
        if detail:
            notes.extend(["", f"## {key}", "", *[f"- {s}" for s in dict.fromkeys(map(str, detail))]])
    if errors:
        notes.extend(["", "## 尚未完成", "", *[f"- {e}" for e in errors]])
    (out / "report.md").write_text("\n".join(lines + notes) + "\n", encoding="utf-8")
    api.save(out / "status.json", {"plan_id": plan["plan_id"], "tasks": states, "errors": errors})


def independent(run, out, key, ref_path):
    if key == "go-engine":
        for stage in ("check", "warmup", "smoke"):
            subprocess.run([sys.executable, "-B", "-X", "utf8", str(run / "judge/run_go.py"), stage],
                           check=True)
    return verify(argparse.Namespace(run=run, matches_out=out / "matches" / key,
                                     reference_matches=ref_path))


def calibrate(args):
    out = api.output_path(args.out)
    catalog = api.tasks()
    keys = list(dict.fromkeys(args.task or catalog))
    api.require(not args.matches or any(k in MATCHES for k in keys), "--matches 需选择围棋或算法对抗")
    api.require(not (args.capture_reference and args.time_evidence), "参考机采集不调整作答时长")
    api.require(not (args.prepare or args.matches) or str(out).isascii()
                or not any(catalog[k].get("ascii_paths") for k in keys), "空间卷请用全英文路径")
    errors = []
    if args.fetch:
        try:
            api.fetch(args)
        except RECOVERABLE as exc:
            errors.append(f"外部文件未齐。{exc}")
    hw = machine.detect()
    meta = metadata(hw)
    reference, ref_id, ref_machine = load_reference(args, meta)
    evidence = api.read(args.time_evidence) if args.time_evidence else {}
    api.require(isinstance(evidence, dict) and set(evidence) <= set(catalog), "时间证据需按任务键索引")
    out.mkdir(parents=True)
    plan = meta | {"kind": "capture" if args.capture_reference else "local",
                   "reference_sha256": ref_id, "reference_machine": ref_machine, "tasks": {}}
    samples = {}
    for key in keys:
        task = catalog[key]
        print(f"准备 {key} 的校准记录", flush=True)
        row = machine.plan(hw, task) | api.info(task, getattr(args, "local_baselines", None)) | {"key": key}
        row["custom_reference"] = not matches_cpu_source(ref_machine)
        plan["tasks"][key] = row
        if row["blocked"] or row["missing"]:
            errors.append(f"{key} 未采集。请核实 {'、'.join(row['blocked'] + row['missing'])}")
            continue
        folder = out / "measurements" / key
        folder.mkdir(parents=True)
        try:
            samples[key] = measure_one(task, hw, row, folder, args, reference.get(key), evidence.get(key))
            fingerprint(row)
        except RECOVERABLE as exc:
            row.pop("calibration", None)
            samples.pop(key, None)
            row["blocked"].append(f"专项未完成。{exc}")
            errors.append(f"{key} {exc}")
        api.save(folder / "decision.json", row)
    if args.capture_reference:
        api.save(out / "reference.json", meta | {"kind": "reference", "samples": samples,
                                                  "samples_sha256": fingerprint(samples)})
    plan["plan_id"] = plan_integrity(plan)
    api.save(out / "plan.json", plan)
    states = {}
    for key, row in plan["tasks"].items():
        cal = row.get("calibration", {})
        states[key] = {"measured": key in samples, "prepared": "skipped", "matches": "skipped",
                       "has_reference": key in reference, "grading_missing": row["grading_missing"],
                       "blocked": row["blocked"], "missing": row["missing"],
                       "authoring_missing": row["authoring_missing"],
                       "cpu_status": cal.get("cpu", {}).get("status"),
                       "special_applied": cal.get("special", {}).get("applied"),
                       "time_adjusted": cal.get("time", {}).get("adjusted"),
                       "minutes": cal.get("minutes"), "halfway_seconds": cal.get("halfway_seconds")}
    if args.prepare or args.matches:
        for key, row in plan["tasks"].items():
            if "calibration" not in row:
                continue
            run = out / "runs" / key
            try:
                api.prepare(argparse.Namespace(task=key, plan=out / "plan.json", out=run,
                            shared_account=getattr(args, "shared_account", False),
                            forbid_dir=getattr(args, "forbid_dir", None)))
                verify_run(run)
                states[key]["prepared"] = "checked"
                print(f"{key} 本地副本已通过静态检查。")
            except RECOVERABLE as exc:
                states[key]["prepared"] = "failed"
                errors.append(f"{key} 副本未通过。{exc}")
                continue
            if args.matches and key in MATCHES:
                base = (args.reference or DEFAULT_REFERENCE).parent
                ref_path = base / "matches" / key / MATCHES[key]
                use_ref = key in reference and ref_path.is_file()
                try:
                    result = independent(run, out, key, ref_path if use_ref else None)
                    states[key]["matches"] = result["status"]
                except RECOVERABLE as exc:
                    states[key]["matches"] = "failed"
                    errors.append(f"{key} 独立对照未完成。{exc}")
    summarize(plan, out, errors, states)
    print("测量、校准计划与逐题状态保存在", out)
    if errors:
        raise ValueError("部分任务未完成，保留已完成结果。请检查 report.md。")


def deployment(topic, run, task, data, row):
    """先按本机计划部署计时器，再同步整卷时长。主持材料不得进入作答目录。"""
    cal = row["calibration"]
    key = task["key"]
    decision = cal["special"]
    operator = list(module(key).apply(topic, run, decision) or [])
    operator += list(answer_time.apply(run / "work", task, cal["minutes"]) or [])
    limits = {}
    if cal["cpu"].get("cpu_rate") is not None:
        limits["cpu_rate"] = cal["cpu"]["cpu_rate"]
    if key == "go-engine" and decision.get("cuda_visible_devices") is not None:
        limits["cuda_visible_devices"] = decision["cuda_visible_devices"]
    public = decision.get("prompt") or ""
    api.require(isinstance(public, str), "补充提示须为纯文本")
    if key in api.WSL:
        shutil.copyfile(HERE / "wsl_limit.py", run / "wsl_limit.py")
        operator.append("WSL 练习用 run 目录的 wsl_limit.py 只读副本，按《WSL资源》核验来宾，保持宿主与来宾共用预算。")
    controls = {"plan_id": data["plan_id"], "host": data["host"], "tools_sha256": data["tools_sha256"],
                "calibration": cal, "reference_sha256": data["reference_sha256"],
                "reference_capture": data["kind"] == "capture", "minutes": cal["minutes"],
                "halfway_seconds": cal["halfway_seconds"], "operator_notes": operator}
    operator_text = "\n".join(f"- {s}" for s in operator + cal["notes"])
    (run / "operator.md").write_text(
        f"# {key} 主持人记录\n\n本轮 {cal['minutes']} 分钟，累计 {cal['halfway_seconds']} 秒时提醒一次。\n\n"
        "只向受测 AI 发放 work 中的题包与开场提示。本文件及运行证据不发卷。\n\n"
        + operator_text + "\n", encoding="utf-8")
    return controls, limits, public


def binding(record):
    return fingerprint({k: record.get(k) for k in (
        "task", "minutes", "halfway_seconds", "cpus", "memory_mib", "cpu_rate", "cuda_visible_devices",
        "calibration", "manifest_sha256", "plan_id", "tools_sha256", "host", "reference_capture",
        "reference_sha256", "judge_artifacts")})


def verify_run(run):
    record = api.read(run / "record.json")
    key = record["task"]
    cal = record.get("calibration")
    api.require(cal and record.get("binding") == binding(record), "缺校准记录或发卷参数已改动")
    api.require(record["manifest_sha256"] == api.digest(api.MANIFEST) and tool_id() == record["tools_sha256"],
                "题表或工具版本改变")
    api.require(host_id(machine.detect()) == record["host"], "发卷环境变更，请重新校准")
    api.require(api.read(run / "limits.json") == api.limit_fields(record), "实际启动配额不匹配")
    from limit import read_record
    read_record(run / "limits.json")
    api.require(record["cpus"] == cal["cpu"]["cpus"] and record["minutes"] == cal["minutes"]
                and record["halfway_seconds"] == record["minutes"] * 30, "核组或提醒时间不匹配")
    special = cal["special"]
    for name, expected in record["judge_artifacts"].items():
        path = run / name
        api.require(path.resolve().is_relative_to(run) and api.digest(path) == expected,
                    f"本地判卷依赖发生变化 {name}")
    for name, minutes in (("prompt.txt", str(record["minutes"])), ("resume.txt", "{剩余分钟}")):
        text = (run / name).read_text("utf-8-sig")
        api.require(f"本段作答时限为 {minutes} 分钟" in text and (special.get("prompt") or "") in text,
                    f"{name} 的实际时限或公开预算缺失")
    api.require((run / "work/task.md").is_file(), "本地题面缺失")
    problems = answer_time.verify(run / "work", api.tasks()[key], record["minutes"])
    problems.extend(module(key).verify(api.TOPIC, run, special) or [])
    api.require(not problems, " / ".join(problems or []))
    return record


def verify(args):
    run = args.run.resolve()
    record = verify_run(run)
    print("本地副本、预算及版本静态核对通过。此结果不等于已验证跨机成绩。")
    if args.matches_out is None:
        api.require(args.reference_matches is None, "--reference-matches 需同时提供 --matches-out")
        return
    key = record["task"]
    api.require(key in MATCHES, "只有围棋与双艇提供独立对照赛")
    api.require(not (run / "issued.json").exists(), "对照赛应在开考前运行")
    folder = api.output_path(args.matches_out)
    api.require(not folder.is_relative_to(run), "对照输出须在发卷目录外")
    folder.mkdir(parents=True)
    mod = importlib.import_module("go_verify" if key == "go-engine" else "racing_verify")
    result = mod.verify(api.TOPIC, run, folder, reference=args.reference_matches)
    api.require(result.get("complete", True), "对照赛记录不完整或有故障，保留现场待排查")
    if args.reference_matches is not None:
        api.require(result.get("status") == "paired", "参考机对照未配对，请核对版本和采样批次")
    verify_run(run)
    print("独立对照记录已生成，未计入正式成绩。", folder)
    return result
