"""六项交付物复测。只改新卷的机器说明，作答时长和评分规则独立处理。"""
from contextlib import ExitStack
import ctypes
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

from calibrate import evaluate, name, seconds, unique_object


VERSION = "products-2"
# 每核只取一线程。编号是参考宿主上的偏好，不能据此猜测其他机器的拓扑。
JUDGES = {
    "nesting": (26,), "sokoban": (24, 25), "frontier-math": (17, 19),
    "spatial": (21, 23), "transmission": tuple(range(0, 16, 2)),
    "hardware": tuple(range(0, 28, 2)),
}
DEADLINES = {"spatial": 1200, "transmission": 1200, "hardware": 1200,
             "frontier-math": 3600}  # Lean 核验程序内部保护
PHASES = ("development", "validation", "judge")
HANDOUTS = {"nesting", "transmission", "hardware"}
OPERATOR = {
    "nesting": "在受测账户核实可用编译器、Python 和 NumPy。将实际版本与调用方式另附在本地题面的工具说明中。",
    "transmission": "确认 CAD Python 已安装且能导入题定依赖，在 work/task.md 把原机 H 盘解释器路径替换为本机入口。",
    "hardware": "核对主持和受测账户的 WSL 发行版、KJ_TOOLS 与离线工具包摘要。"
                "按工具包说明核实 runtime.json 中的路径和四核映射，不把宿主核号当作 WSL 核号。",
    "frontier-math": "核实 Lean 与 Mathlib 4.35.0。将本地题面的 C 盘工具入口、允许读取的库路径和"
                     "核分副本的 LAKE、MATHLIB 改为同一套环境。",
    "sokoban": "确认受测账户的 python 可启动随题三种工具。若命令不同，在本地题面第四节写明等效入口，保留禁搜索约束。",
    "spatial": "使用全英文路径，核对当前公开包的图册和 viewer 下两个程序。保留原包字节和目录结构，勿改题面或工具。",
}


def _check(condition, why):
    if not condition:
        raise ValueError(why)


def _read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=unique_object)


def _sha(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, allow_nan=False,
                                     separators=(",", ":")).encode()).hexdigest()


def _label(text):
    text = name(text, "名称")
    _check(text.isprintable() and not any(c in text for c in "/\\:|<>`"), "校准记录只接受不含路径的简短标识")
    return text


def _simd():
    """仅记录 Windows 明确报告可用的指令集，不根据型号推测。"""
    if sys.platform != "win32":
        return []
    try:
        available = ctypes.WinDLL("kernel32").IsProcessorFeaturePresent
        return [label for flag, label in ((40, "AVX2"), (41, "AVX-512F")) if available(flag)]
    except (AttributeError, OSError):
        return []


def _host(hw, cpus, key):
    by_cpu = {i: (n, core["kind"]) for n, core in enumerate(hw["cores"]) for i in core["cpus"]}
    _check(len({by_cpu[i][0] for i in cpus}) == len(cpus), "六道交付物作答须每个物理核只用一条线程")
    host = {"kinds": [by_cpu[i][1] for i in cpus]}
    if key == "nesting":
        host.update(cpu=_label(hw.get("cpu") or "处理器型号未确认"),
                    os=_label(hw.get("os") or "系统版本未确认"), simd=_simd())
    return host


def _judge_cpus(hw, key):
    pool = list(hw["cores"])
    visible = [i for core in pool for i in core["cpus"]]
    _check(pool and all(c["cpus"] and c["kind"] in ("P", "E", "U") for c in pool)
           and all(type(i) is int and 0 <= i < 64 for i in visible)
           and len(set(visible)) == len(visible) and set(visible) == set(hw["affinity"]),
           "判卷核拓扑与可用 CPU 不符")
    selected = []
    for target in JUDGES[key]:
        if not pool:
            break
        order = "PUE" if target < 16 else "EUP"
        core = min(pool, key=lambda c: (order.index(c["kind"]), target not in c["cpus"],
                                       -c.get("efficiency_class", 0), c["cpus"][0]))
        pool.remove(core)
        selected.append(target if target in core["cpus"] else core["cpus"][0])
    return sorted(selected)


def _fixture(size):
    # 各层故意重叠，不能作为有效摆法。独立验证更换每层件数和姿态。
    return {"placements": [
        {"id": i, "q": [1, 0, 0, 0] if size == 2 else [0.5, 0.5, 0.5, 0.5],
         "t": [80, 80, 80 + (i // size) * 160]}
        for i in range(960)]}


def _signature(data, code):
    counts, stats = data["counts"], data["stats"]
    _check(code == 1 and data["legal"] is False and data["part_count"] == data["entries"] == 960
           and 0 < counts["overlap"] <= stats["candidate_pairs"]
           and all(counts[k] == 0 for k in ("missing", "duplicate", "unknown_id", "bad_entry",
                                            "bad_quaternion", "out_of_chamber")),
           "排样校准未完成预期的 960 件几何检查")
    # 报告中耗时和并发输出顺序不参与一致性校验。
    return {"counts": counts, "candidate_pairs": stats["candidate_pairs"],
            "height_mm": data["height_mm"], "pieces": stats["shrunk_pieces"]}


def _geometry(topic, folder, row):
    kit = topic / "statements/NP困难算法/三维不规则排样/nesting"
    pins = _read(topic / "grading/NP困难算法/三维不规则排样/generator/issued.json")
    hashes = {}
    for file in ("tools/verify.exe", "chamber.json", "parts_meta.json"):
        hashes[file] = hashlib.sha256((kit / file).read_bytes()).hexdigest()
        _check(hashes[file] == pins["nesting/" + file], f"排样发行材料摘要不符 {file}")
    # 两端都在 Windows Job 内启动。只读取校验器记录的几何检查墙钟，排除 Python 启动。
    result = {}
    limits = folder / "geometry-limits.json"
    with limits.open("x", encoding="utf-8") as stream:
        json.dump(dict(task="nesting", cpus=row["cpus"], memory_mib=row.get("memory_mib", 8192),
                       cpu_rate=row.get("cpu_rate")), stream)
    launcher = Path(__file__).resolve().with_name("limit.py")
    command = [sys.executable, "-I", "-B", "-X", "utf8", str(launcher), "--record", str(limits),
               "--", str(kit / "tools/verify.exe")]
    for phase, size in (("development", 2), ("validation", 4)):
        case = _fixture(size)
        src = folder / f"{phase}.json"
        with src.open("x", encoding="utf-8") as stream:
            json.dump(case, stream)
        times, expected = [], None
        for i in range(4):
            report = folder / f"{phase}-{i}.json"
            _check(not report.exists(), f"排样采样目录中已有 {report.name}")
            try:
                run = subprocess.run([*command, str(src), "--json", str(report)],
                                     cwd=folder, timeout=60, stdout=subprocess.DEVNULL,
                                     stderr=subprocess.PIPE, stdin=subprocess.DEVNULL)
            except subprocess.TimeoutExpired as exc:
                raise RuntimeError("排样几何检查超时，未取得完整样本，禁止按未限速数据替代") from exc
            log = folder / f"{phase}-{i}.log"
            with log.open("xb") as stream:
                stream.write(run.stderr)
            _check(run.returncode == 1 and report.is_file(),
                   f"排样限额或几何检查异常，退出码 {run.returncode}。未使用未限速样本，请核对 {log.name}")
            data = _read(report)
            output = _signature(data, run.returncode)
            if not i:
                expected = output
            else:
                _check(output == expected, "排样重复几何检查的结果不同")
                times.append(data["elapsed_s"])
        result[phase] = {"id": f"geometry-{size}", "times_s": times,
                         "protocol_sha256": _sha([VERSION, hashes, case]),
                         "output_sha256": _sha(expected)}
    return result


def _validate(sample):
    _check(sample["version"] == VERSION and sample["key"] in JUDGES, "交付物采样版本或任务不符")
    rate = sample["cpu_rate"]
    _check(rate is None or (type(rate) is int and 1 <= rate <= 10000), "作答 CPU 份额无效")
    for group in ("cpus", "judge_cpus"):
        ids = sample[group]
        _check(isinstance(ids, list) and ids and all(type(i) is int and 0 <= i < 64 for i in ids)
               and len(ids) == len(set(ids)), "交付物采样核组无效")
    host = sample["answer_host"]
    _check(len(host["kinds"]) == len(sample["cpus"]) and all(k in ("P", "U", "E") for k in host["kinds"]),
           "作答核型与核号不匹配")
    if sample["key"] in HANDOUTS:
        _check(len(sample["cpus"]) == 4, "本版题面要求四个独立物理核")
    if sample["key"] == "nesting":
        _label(host["cpu"])
        _label(host["os"])
        _check(isinstance(host["simd"], list) and set(host["simd"]) <= {"AVX2", "AVX-512F"},
               "排样指令集标识不符")
    inputs = set()
    for phase in PHASES:
        rows = sample[phase]
        _check(isinstance(rows, list), f"{phase} 需要分段数组")
        ids = set()
        for row in rows:
            _check(isinstance(row, dict) and not row.keys() - {
                "id", "times_s", "protocol_sha256", "output_sha256", "block"}, "分段记录字段不符")
            label = _label(row.get("id"))
            _check(label not in ids, f"{phase} 段名重复 {label}")
            ids.add(label)
            for field in ("protocol_sha256", "output_sha256"):
                _check(isinstance(row.get(field), str) and re.fullmatch("[0-9a-f]{64}", row[field]),
                       f"{label} 缺少有效的 {field}")
            if phase != "judge":
                _check(row["protocol_sha256"] not in inputs, "作答和验证须使用独立的工作负载")
                inputs.add(row["protocol_sha256"])
            if "block" in row:
                _label(row["block"])
            seconds(row.get("times_s"), label)


def measure(topic, hw, row, folder, options):
    key = row["key"]
    cpus = row["cpus"]
    judge = _judge_cpus(hw, key)
    _check(cpus and len(cpus) == len(set(cpus)) and set(cpus) <= set(hw["affinity"]),
           "作答核组不可用")
    sample = {"version": VERSION, "key": key, "cpus": list(cpus), "judge_cpus": judge,
              "cpu_rate": row.get("cpu_rate"), "answer_host": _host(hw, cpus, key),
              "development": [], "validation": [], "judge": []}
    path = getattr(options, "product_timings", None)
    if path:
        source = _read(Path(path))
        _check(isinstance(source, dict) and not source.keys() - JUDGES.keys(), "对照计时须按任务键索引")
        extra = source.get(key, {})
        _check(isinstance(extra, dict) and not extra.keys() - set(PHASES), "对照计时阶段不符")
        for phase, data in extra.items():
            expected = judge if phase == "judge" else cpus
            expected_rate = None if phase == "judge" else sample["cpu_rate"]
            _check(isinstance(data, dict) and not data.keys() - {"complete", "cpus", "cpu_rate", "segments"}
                   and data.get("cpu_rate") == expected_rate
                   and (expected_rate is None or type(data.get("cpu_rate")) is int)
                   and data.get("complete") is True and data.get("cpus") == expected
                   and isinstance(data.get("segments"), list) and data["segments"],
                   f"{key} {phase} 需要同配额的完整实测，核组 {expected}、cpu_rate={expected_rate}")
            sample[phase] = data["segments"]
    _validate(sample)
    if key == "nesting":
        for phase, data in _geometry(topic, folder.resolve(), row).items():
            sample[phase].append(data)
        _validate(sample)
    return sample


def _pair(phase, reference, local):
    old = {r["id"]: r for r in reference[phase]}
    new = {r["id"]: r for r in local[phase]}
    _check(old.keys() == new.keys(), f"{phase} 两端分段不同，不能略去缺测项")
    rows = []
    for key, entry in new.items():
        ref = old[key]
        _check(all(entry.get(k) == ref.get(k) for k in ("protocol_sha256", "output_sha256", "block")),
               f"{phase} {key} 的负载、结果或并发分组不一致")
        values = {"id": key, "reference_s": ref["times_s"], "local_s": {"local": entry["times_s"]}}
        if "block" in entry:
            values["block"] = entry["block"]
        rows.append(values)
    return evaluate(rows, "local") if rows else None


def derive(reference, local):
    _validate(local)
    key, cpus = local["key"], local["judge_cpus"]
    limit = DEADLINES.get(key)
    notes = [f"判卷建议使用 Windows 逻辑处理器 {cpus}，各取一个物理核的单线程。此建议未绑定进程。"]
    if len(cpus) < len(JUDGES[key]):
        notes.append("独立核数少于参考机，减少判卷并发，保持工况和精度。")
    if key == "hardware":
        notes.append("须在独占时段确认 WSL 与宿主核映射。换流夹具预留四核，至少另留一核。")
        if len(cpus) < 5:
            notes.append("独立核不足，不能按现有夹具与主窗调度判卷。请转到可支持的机器。")
    if key == "transmission":
        notes.append("CAD 进程数不超过可用物理核和内存支持的并发量，每进程数值库线程设为 1。")
    result = {"key": key, "applied": False, "prompt": "", "notes": notes, "ratios": {},
              "validation": {}, "judge_cpus": cpus,
              "answer_host": local["answer_host"] | {"cpus": local["cpus"]},
              "judge": {"deadline_s": limit, "estimate_s": None}}
    if reference is None:
        notes.append("无参考端配对数据，保留原条件，不估算速率或判卷耗时。")
        return result
    _validate(reference)
    _check(reference["key"] == key, "两端不是同一任务")
    for phase in PHASES:
        if not reference[phase] or not local[phase]:
            if phase == "judge":
                notes.append("无成对的完整判卷计时，不能用作答速率或核数折算判卷耗时。")
            elif phase == "development":
                notes.append("没有该题作答负载的成对实测，保留原资源和时限。")
            continue
        paired = _pair(phase, reference, local)
        if phase == "development":
            result["ratios"] = {label: data["r"] for label, data in paired["cases"].items()}
        elif phase == "validation":
            result["validation"] = paired["cases"]
        else:
            measured = paired["by_block"]
            estimate = measured["local_s"]
            result["judge"].update(estimate_s=estimate, reference_s=measured["reference_s"],
                                   segments=paired["cases"], elapsed_factor=measured["K"])
            notes.append(f"同一对照卷的分段墙钟估计为 {estimate:.2f} 秒。仅用于安排等待和并发。")
            if limit and estimate >= limit:
                notes.append(f"预计达到 {limit} 秒保护时限，建议预先换机。超时按技术未决处理。")
    if result["ratios"] and not result["validation"]:
        notes.append("未取得独立验证负载，作答实测仅描述已测样例。")
    return result


def _plan(decision):
    return {field: decision[field] for field in ("key", "judge_cpus", "judge")}


def _edits(decision):
    key = decision["key"]
    if key not in HANDOUTS:
        return {}
    host = decision["answer_host"]
    labels = {"P": "性能核", "E": "能效核", "U": "核型未区分"}
    ids = host["cpus"]
    _check(len(ids) == 4 and len(set(ids)) == 4 and all(type(i) is int and 0 <= i < 64 for i in ids),
           "本版题目必须分配四个不同的逻辑编号")
    kinds = "、".join(f"{i}（{labels[k]}）" for i, k in zip(ids, host["kinds"], strict=True))
    cpu = f"4 个独立物理核，每核 1 个逻辑处理器，宿主 Windows 编号为 {kinds}"
    if key == "nesting":
        simd = "、".join(host["simd"])
        instruction = f"系统已确认可用的指令集包括 {simd}" if simd else "未确认可用的 SIMD 扩展，请按本机实际支持情况编译"
        return {"task.md": [
            ("本题与其他题目并行作答，下表列出本题可用的资源。", "下表列出本次作答可用的资源。"),
            ("| 操作系统 | Windows 11 专业版（内部版本 26300） |", f"| 操作系统 | {_label(host['os'])} |"),
            ("| CPU | Intel Core i7-14700KF。整个作答进程树合计最多使用 4 个 CPU 核心（均为性能核），"
             "每核 1 个逻辑处理器。支持 AVX2，不支持 AVX-512 |",
             f"| CPU | {_label(host['cpu'])}。整个作答进程树合计最多使用 {cpu}。{instruction} |"),
            ("| 编译器 | g++ 16.1.0（MSYS2）、MSVC 14.44（Visual Studio 2022 Build Tools） |",
             "| 编译器 | 使用本机已安装、当前账户可用的通用编译工具 |"),
            ("| Python | 3.12，带 NumPy |", "| Python | 解释器与库以当前账户可用的离线环境为准 |"),
        ]}
    # 不触碰 handout_note、时限、图形预览以及同一预算下的 Windows 与 WSL 合计约束。
    edits = [("4 个 CPU 性能核（每核 1 个逻辑处理器）", f"4 个独立物理核（每核 1 个逻辑处理器，宿主 Windows 编号为 {kinds}）")]
    return {file: edits for file in (("task.md", "kit/README.md") if key == "hardware" else ("task.md",))}


def _target(topic, run, file):
    work = run / "work"
    _check(work.is_dir() and work.resolve() == run.resolve() / "work"
           and not work.resolve().is_relative_to(topic.resolve()), "只能适配仓库外的新建作答副本")
    path = work
    for part in Path(file).parts:
        path = path / part
        _check(not path.is_symlink() and not path.is_junction(), f"作答副本不能含链接 {file}")
    _check(path.is_file() and path.stat().st_nlink == 1, f"文件缺失或有硬链接 {file}")
    return path


def apply(topic, run, decision):
    _check(not any((run / file).exists() for file in ("issued.json", "submission", "collected.json")),
           "禁止改写已发卷或已收卷的资源说明")
    edits = _edits(decision)
    dest = run / "judge"
    dest.mkdir(exist_ok=True)
    _check(dest.resolve() == run.resolve() / "judge", "判卷建议目录不能指向别处")
    with ExitStack() as stack:
        staged = []
        for file, pairs in edits.items():
            stream = stack.enter_context(_target(topic, run, file).open("r+b"))
            original = stream.read()
            text = original.decode("utf-8")
            for before, after in pairs:
                _check(text.count(before) == 1 and (before == after or after not in text),
                       f"{file} 的资源说明已变化或重复，未写入，请核实发行卷")
                text = text.replace(before, after)
            staged.append((stream, original, text.encode("utf-8")))
        touched = []
        try:
            for stream, original, updated in staged:
                touched.append((stream, original))
                stream.seek(0)
                stream.write(updated)
                stream.truncate()
                stream.flush()
            with (dest / "products.json").open("x", encoding="utf-8") as stream:
                json.dump(_plan(decision), stream, ensure_ascii=False, indent=2, allow_nan=False)
        except (OSError, ValueError, TypeError):
            for stream, original in reversed(touched):
                stream.seek(0)
                stream.write(original)
                stream.truncate()
            raise
    notes = [OPERATOR[decision["key"]], "判卷核组和等待估计见 judge/products.json。按《交付物判卷》单独落实，不改答卷或分值。"]
    if edits:
        notes.insert(0, f"已同步资源说明至 {', '.join(edits)}。")
    return notes


def verify(topic, run, decision):
    path = run / "judge/products.json"
    try:
        if path.is_symlink() or path.resolve().parent != run.resolve() / "judge" or _read(path) != _plan(decision):
            return ["判卷资源建议与本轮决定不符"]
        if (run / "limits.json").is_file() and _read(run / "limits.json")["cpus"] != decision["answer_host"]["cpus"]:
            return ["作答核号与实际启动配额不符"]
        for file, pairs in _edits(decision).items():
            text = _target(topic, run, file).read_text(encoding="utf-8")
            for before, after in pairs:
                if text.count(after) != 1 or (before != after and before in text):
                    return [f"{file} 的资源说明与本机校准计划不符"]
        if decision["key"] == "nesting":
            pins = _read(topic / "grading/NP困难算法/三维不规则排样/generator/issued.json")
            for file in ("nesting/tools/verify.exe", "nesting/chamber.json", "nesting/parts_meta.json"):
                if hashlib.sha256((run / "work" / file).read_bytes()).hexdigest() != pins[file]:
                    return [f"发卷材料与排样校准版本不符 {file}"]
    except (OSError, ValueError, KeyError, TypeError) as exc:
        return [f"无法核对判卷资源建议 {exc}"]
    return []
