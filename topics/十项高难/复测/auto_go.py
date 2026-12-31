"""围棋复测的赛前分区、独立计量和发卷适配。只有 measure 会运行探针。"""
from __future__ import annotations

import hashlib
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys

import go_probe

VERSION = "go-local-v1"
GRADE = Path("grading/博弈智能")
DATA = Path("statements/博弈智能/围棋对弈引擎/data")
PACKAGE = "katago-v1.17.2-trt10.16.1-cuda13.2"
MODELS = {
    "b10c384h6nbttflrs.bin.gz": "0ba27eced5180b3e3d0b898b280c541112989765e789d1eb6cd0d31b2b2c1229",
    "b18c384nbt-humanv0.bin.gz": "637746e44f0efe00ad1245a50aa9bbf0716efe364c43965ead97bd6835d84ab5",
    "b10c512h8nbt3tflrs-fson-silu-rsnh.bin.gz": "c04db4a503721d948bb720324f3cbdac6088cc9eb243632f020e4b6846f58995",
}
# 不用训练吞吐决定对局时限。以每组最偏离的实际工作负载限制折算。
PLAY = ("board_single", "board_multi", "search_single", "search_multi",
        "infer_1", "infer_32", "mixed")


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def partitions(hw, cpus=None):
    """按物理核分区。首项是无专用样本时的后备分区，其他项用于赛前筛选。"""
    ids = list(hw["affinity"] if cpus is None else cpus)
    go_probe.check_cpus(ids)
    require(set(ids) <= set(hw["affinity"]), "围棋核号不在作答进程可见范围内")
    cores = sorted(hw["cores"], key=lambda c: (
        "PUE".index(c["kind"]), -c.get("efficiency_class", 0), c["cpus"][0]))
    groups = [[i for i in c["cpus"] if i in ids] for c in cores]
    groups = [g for g in groups if g]
    require(len(groups) >= 2 and sorted(sum(groups, [])) == sorted(ids),
            "围棋选手与对手至少需要两个互不重叠的物理核")
    n = len(groups)
    count = min(8, n - (2 if n >= 4 else 1))
    options = []
    for k in dict.fromkeys([count, min(count + 1, n - 1, 8), max(1, count - 2)]):
        options.append({"candidate_cpus": sum(groups[:k], []),
                        "opponent_cpus": sum(groups[k:], [])})
    return options


def visible_gpu(device):
    allowed = os.environ.get("CUDA_VISIBLE_DEVICES")
    if allowed is None:
        return str(device)
    devices = [s.strip() for s in allowed.split(",")]
    require(0 <= device < len(devices) and all(x.isascii() and x.isdecimal() and x == str(int(x)) for x in devices)
            and len(set(devices)) == len(devices), "CUDA_VISIBLE_DEVICES 需要可用且不重复的数字卡号")
    return devices[device]


def measure(topic, hw, row, folder, options):
    """独立子进程测比赛候选分区与整组开发负载，不向作答者发放原始读数。"""
    groups = partitions(hw, row["cpus"])
    device = options.gpu
    require(type(device) is int and device >= 0, "GPU 序号必须是非负整数")
    python = Path(options.torch_python or sys.executable).resolve()
    require(python.is_file(), "找不到供围棋开发和测量使用的 Python")
    runtime = (Path(options.go_runtime) if options.go_runtime else
               topic.parents[1] / "orchestrator/tools/go" / PACKAGE).resolve()
    practice = Path(os.environ.get("ONESHOT_GO_PRACTICE", runtime.parent / "go-practice")).resolve()
    cuda = os.environ.get("CUDA_PATH_V13_2") or os.environ.get("CUDA_PATH") or (
        r"C:\Program Files\NVIDIA GPU Computing Toolkit\CUDA\v13.2")
    deployment = {"torch_python": str(python), "python": str(Path(sys.executable).resolve()),
                  "cuda_visible_devices": visible_gpu(device), "gpu": device,
                  "go_runtime": str(runtime), "go_practice": str(practice),
                  "copy_practice": bool(options.go_runtime and not practice.exists()),
                  "cuda_path": str(Path(cuda).resolve())}
    folder.mkdir(parents=True, exist_ok=True)

    def take(ids, name):
        path = folder / (name + ".json")
        require(not path.exists(), "请使用空的围棋采样目录")
        command = [str(python), "-B", "-X", "utf8", str(topic / "复测/go_probe.py"),
                   "--cpus", ",".join(map(str, ids)), "--device", str(device), "--out", str(path)]
        subprocess.run(command, check=True)
        data = read(path)
        go_probe.validate(data)
        require(data["cpus"] == ids and data["cores"] == hw["cores"] and data["cpu"] == hw["cpu"]
                and data["gpu"]["device"] == device, "围棋采样设备或 CPU 分区与计划不符")
        return data

    measurements = [take(g["candidate_cpus"], f"match-{i}") for i, g in enumerate(groups)]
    return {"version": VERSION, "machine": {k: hw[k] for k in ("cpu", "os", "memory_mib", "gpu")},
            "deployment": deployment, "groups": groups, "samples": measurements,
            "development": take(row["cpus"], "development")}


def _check(data):
    require(isinstance(data, dict) and data.get("version") == VERSION, "不是围棋专用测量记录")
    dev = data["development"]
    go_probe.validate(dev)
    topology = {"cores": dev["cores"], "affinity": dev["cpus"]}
    require(data["groups"] == partitions(topology) and len(data["groups"]) == len(data["samples"]),
            "围棋候选分区与开发期拓扑不符")
    for group, sample in zip(data["groups"], data["samples"]):
        go_probe.validate(sample)
        require(sample["cpus"] == group["candidate_cpus"] and
                all(dev[key] == sample[key] for key in ("cpu", "cores", "os", "source", "python"))
                and sample["gpu"]["device"] == dev["gpu"]["device"], "围棋样本不属于同一台本机或同版本")
        if sample["gpu"]["status"] == dev["gpu"]["status"] == "ok":
            require(all(dev["gpu"][k] == sample["gpu"][k] for k in ("name", "driver", "torch", "cuda")),
                    "围棋采样期间 GPU 或运行环境发生变化")


def _loss(rates, seconds):
    return max(abs(math.log(rates[k]) + math.log(seconds)) for k in PLAY)


def _budget(rates):
    """最小化七类实测负载的最大对数偏差。只用 calibration 选择分区与秒数。"""
    values = [rates[k] for k in PLAY]
    lo, hi = min(values), max(values)
    # 两倍是拒绝在极端配置上外推的工程边界，与 Elo 或分数误差无关。
    if hi / lo > 2 or lo < 0.5 or hi > 2:
        return None
    return round(1 / math.sqrt(lo * hi), 3)


def derive(reference, local):
    _check(local)
    first = local["groups"][0]
    result = {**local["deployment"], **first, "version": VERSION, "machine": local["machine"],
              "answer_cpus": local["development"]["cpus"], "applied": False, "ratios": {},
              "move_timeout": 1.0, "startup_timeout": 60.0, "validation": {}, "notes": [],
              "development": {}, "match_ratios": {}, "gpu_status": local["development"]["gpu"]["status"],
              "gpu_info": local["development"]["gpu"]}
    notes = result["notes"]

    def finish():
        result["prompt"] = (f"对局启动与初始化合计限 60 秒，genmove 和 play 各自限 "
                            f"{result['move_timeout']:g} 秒墙钟。")
        return result

    if result["gpu_status"] != "ok":
        notes.append("围棋未完成本机 GPU 测量，请核查 PyTorch、CUDA 与陪练。")
    if reference is None:
        notes.append("缺少围棋专用参考机样本，使用拓扑分区和每条命令 1 秒。")
        return finish()
    _check(reference)
    ref = reference["samples"][0]
    try:
        result["development"] = go_probe.compare(reference["development"], local["development"])
        comparisons = [go_probe.compare(ref, sample) for sample in local["samples"]]
    except ValueError as exc:
        notes.append(f"围棋探针无法配对，保留原时限与拓扑分区。{exc}")
        return finish()
    # 顶层 rates 供作答等待时间估算器使用，不能拿比赛核组代替整组开发资源。
    result["ratios"] = result["development"]["calibration"]
    result["match_ratios"] = comparisons[0]["calibration"]
    result["validation"] = {"ratios": comparisons[0]["validation"]}
    if ("train_32" not in result["development"]["calibration"] or
            any(not set(PLAY) <= item["calibration"].keys() for item in comparisons)):
        notes.append("缺少成对的 GPU 或混合工作量，比赛不折算。开发期仅按有证据的负载估算等待。")
        return finish()
    choices = []
    for i, item in enumerate(comparisons):
        rates = item["calibration"]
        seconds = _budget(rates)
        if seconds is not None:
            choices.append((_loss(rates, seconds), abs(math.log(seconds)), i, seconds))
    if not choices:
        notes.append("各分区均出现过大的速率差异，保留原时限与拓扑分区。")
        return finish()
    _, _, index, seconds = min(choices)
    validation = comparisons[index]["validation"]
    residuals = {k: validation[k] * seconds for k in PLAY}
    result["validation"].update(trial_cpus=local["groups"][index]["candidate_cpus"],
                                trial_seconds=seconds, trial_work_ratios=residuals)
    if (_budget(validation) is None
            or _loss(validation, seconds) > _loss(comparisons[0]["validation"], 1.0) + 1e-12
            or _loss(validation, seconds) > _loss(validation, 1.0) + 1e-12):
        notes.append("留出负载不支持统一折算，回到首选拓扑与每条命令 1 秒，不再挑选。")
        return finish()
    result.update(local["groups"][index], match_ratios=comparisons[index]["calibration"],
                  move_timeout=seconds, applied=(index != 0 or seconds != 1.0))
    result["validation"]["ratios"] = validation
    notes.append("用独立局面核对了统一预算。开发吞吐另报，未按胜率、引擎或档位动态调时。")
    return finish()


def _once(text, old, new):
    require(text.count(old) == 1, f"围棋原件已变，未找到唯一的 {old!r}")
    return text.replace(old, new)


def _practice(run, d):
    return run / "practice" if d["copy_practice"] else Path(d["go_practice"])


def _deploy(topic, run, d):
    """只在指定了正式运行包且缺少独立陪练时，组装新卷的公开陪练。"""
    root = Path(d["go_runtime"])
    dst = _practice(run, d)
    if not d["copy_practice"]:
        return
    require(root.is_dir() and root.resolve() != dst.resolve(), "未找到独立的正式运行包")
    files = {Path("katago.exe"): root / "katago.exe",
             Path("practice.cfg"): topic / GRADE / "kata_human.cfg",
             Path("judge.cfg"): topic / GRADE / "kata_judge.cfg"}
    for model in list(MODELS)[:2]:
        rel = Path("models") / model
        files[rel] = root / rel
    # 只复制运行所需的动态库族，不复制缓存、专用程序、正式终局模型或日志。
    for leaf in root.glob("*.dll"):
        if leaf.name.lower().startswith(("nvinfer", "nvonnxparser", "libprotobuf", "zlib",
                                         "zip.", "z.", "libssl", "libcrypto", "msvcp",
                                         "vcruntime", "abseil", "bz2", "cudart", "cublas")):
            files[Path(leaf.name)] = leaf
    require(all(src.is_file() and not src.is_symlink() for src in files.values()), "陪练源文件缺失或为链接")
    dst.mkdir()
    (dst / "KataGoData/trtcache").mkdir(parents=True)
    (dst / "models").mkdir()
    for rel, src in files.items():
        shutil.copyfile(src, dst / rel)


def _package_errors(topic, run, d):
    errors = []
    formal, practice = Path(d["go_runtime"]), _practice(run, d)
    if (formal.resolve().is_relative_to(practice.resolve()) or
            (practice / "katago-bench.exe").exists()):
        errors.append("请把公开陪练与正式常驻程序分开部署")
    for root, models, executables in (
            (formal, MODELS, ("katago.exe", "katago-bench.exe")),
            (practice, list(MODELS)[:2], ("katago.exe",))):
        for exe in executables:
            path = root / exe
            if not path.is_file() or not path.stat().st_size:
                errors.append(f"缺少围棋程序 {path}")
        for name in models:
            path = root / "models" / name
            if not path.is_file() or sha(path) != MODELS[name]:
                errors.append(f"缺失或模型摘要不符 {path}")
        if not (root / "KataGoData/trtcache").is_dir():
            errors.append(f"缺少本地缓存目录 {root / 'KataGoData/trtcache'}")
    for src, name in (("kata_human.cfg", "practice.cfg"), ("kata_judge.cfg", "judge.cfg")):
        cfg = practice / name
        if not cfg.is_file() or cfg.read_text(encoding="utf-8") != (topic / GRADE / src).read_text(encoding="utf-8"):
            errors.append(f"公开陪练配置与题包不同 {cfg}")
    for key in ("python", "torch_python"):
        if not Path(d[key]).is_file():
            errors.append(f"复测解释器不可用 {d[key]}")
    return errors


def _baseline(topic, d):
    path = topic / GRADE / "baselines.json"
    base = read(path)
    ev, official = base["evaluation"], base["official"]
    require(base["schema"] == "go-tournament-v7-baseline" and ev["startup_timeout"] == 60
            and ev["move_timeout"] == 1 and ev["rating_games_per_tier"] == 24
            and ev["placement_games_per_tier"] == 8 and ev["placement_min_points"] == 4
            and ev["candidate_cpus"] == list(range(16)) and official["cpus"] == list(range(16, 28)),
            "围棋冻结版本已变，请核对基线")
    require(d["startup_timeout"] == 60 and 0.5 <= d["move_timeout"] <= 2 and
            (d["applied"] or d["move_timeout"] == 1), "围棋时限超出校准范围")
    a, b = d["candidate_cpus"], d["opponent_cpus"]
    go_probe.check_cpus(a + b)
    require(a and b and set(a + b) == set(d["answer_cpus"]), "围棋双方核组无效")
    ev.update(candidate_cpus=a, move_timeout=d["move_timeout"])
    official["cpus"] = b
    if base == read(path):
        return path.read_bytes()
    return json.dumps(base, ensure_ascii=False, indent=2, allow_nan=False).encode("utf-8")


def _check_issued_limits(run, decision):
    """核对实际交给启动器的整组核号与比赛子集，不能把同核线程分给双方。"""
    record = read(run / "record.json")
    limits = read(run / "limits.json")
    require(record["task"] == limits["task"] == "go-engine"
            and record["calibration"]["special"] == decision, "围棋判卷参数与发卷记录不一致")
    require(record["cpus"] == limits["cpus"] == decision["answer_cpus"]
            and record["cuda_visible_devices"] == limits["cuda_visible_devices"] == decision["cuda_visible_devices"],
            "作答进程的 CPU 或 GPU 与围棋采样设备不同")
    group = {name: decision[name] for name in ("candidate_cpus", "opponent_cpus")}
    require(group in partitions(record["machine"], limits["cpus"]), "比赛分区与发卷物理核拓扑不符")
    return record["minutes"]


def _handout(text, d):
    move = f"{d['move_timeout']:g}"
    start, end = "## 四、评测环境", "## 五、正式对局的时限与资源"
    require(text.count(start) == text.count(end) == 1, "未找到围棋题面环境段落")
    m, g = d["machine"], d["gpu_info"]
    gpu = g.get("name", m["gpu"])
    if d["gpu_status"] == "ok":
        gpu += f"（{g['total_mib']} MiB，PyTorch {g['torch']}，CUDA {g['cuda']}）"
    else:
        gpu += "（本机尚未核验 PyTorch CUDA）"
    a, b = (",".join(map(str, d[key])) for key in ("candidate_cpus", "opponent_cpus"))
    env = f"""{start}

作答进程共享本题分配的 {len(d['answer_cpus'])} 个逻辑处理器、可用内存和一张显卡的可用算力与显存。交卷后的比赛独占整机，双方按第五节分配资源。

| 项目 | 配置 |
|---|---|
| 系统 | {m['os']} |
| CPU | {m['cpu']}，可用编号 {','.join(map(str, d['answer_cpus']))} |
| 内存 | {m['memory_mib']} MiB，按实际可用量共享 |
| GPU | {gpu}，进程内使用可见设备 0 |
| 工具 | 使用本机已安装的编译器和通用库。默认 Python 为 `{d['python']}`，深度学习环境解释器为 `{d['torch_python']}` |

"""
    text = text[:text.index(start)] + env + text[text.index(end):]
    text = _once(text, "每手限时 1 秒", f"每手限时 {move} 秒")
    text = _once(text, "各有 1 秒墙钟时限", f"各有 {move} 秒墙钟时限")
    text = _once(text, "选手使用 0–15 号逻辑处理器，对手使用 16–27 号。",
                 f"选手使用 {a} 号逻辑处理器，对手和裁判使用 {b} 号。")
    return _once(text, "合计不超过 60 秒", f"合计不超过 {d['startup_timeout']:g} 秒")


def _tools(path, text, run, d):
    a, b = d["candidate_cpus"], d["opponent_cpus"]
    move, startup = f"{d['move_timeout']:g}", f"{d['startup_timeout']:g}"
    if path == "practice_kata.py":
        text = _once(text, r'PRACTICE_ROOT = Path(r"H:\AI_OneShot_Model\.oneshot\tools\go-practice")',
                     f"PRACTICE_ROOT = Path({str(_practice(run, d))!r})")
        return _once(text, r'cuda = Path(r"C:\Program Files\NVIDIA GPU Computing Toolkit\CUDA\v13.2")',
                     f"cuda = Path({d['cuda_path']!r})")
    if path == "arena.py":
        text = _once(text, '"--move-timeout", type=float, default=1,',
                     f'"--move-timeout", type=float, default={move},')
        text = _once(text, "默认 1，与正式评测相同", f"默认 {move}，与正式评测相同")
        text = _once(text, '"--startup-timeout", type=float, default=60,',
                     f'"--startup-timeout", type=float, default={startup},')
        # 两个选项原来成对使用，保留单独指定一个时的诊断。
        return _once(text, "pools = split_cpus(available_cpus(), args.cpus_a, args.cpus_b, args.jobs)",
                     "if args.cpus_a is None and args.cpus_b is None:\n"
                     f"            args.cpus_a, args.cpus_b = {a}, {b}\n"
                     "        pools = split_cpus(available_cpus(), args.cpus_a, args.cpus_b, args.jobs)")
    if path == "check_engine.py":
        text = _once(text, "engine.initialize(started + 60)", f"engine.initialize(started + {startup})")
        for what in ('"play B D4"', '"genmove " + side', '"play W pass"'):
            text = _once(text, f"engine.ask({what}, 1)", f"engine.ask({what}, {move})")
        text = _once(text, "if cpu < 16", f"if cpu in {a}")
        return _once(text, "当前进程无法使用 0–15 号处理器", "当前进程无法使用选手核组")
    if path == "README.md":
        text = _once(text, "默认 1 秒，和正式评测", f"默认 {move} 秒，和正式评测")
        text = _once(text, "默认为 60 秒、400 手", f"默认为 {startup} 秒、400 手")
        text = _once(text, "省略时各取可用处理器的一半。", f"省略时 A 使用 {a}，B 和终局裁判使用 {b}。")
        text = _once(text, "--jobs 2 --cpus-a 0-7 --cpus-b 8-15",
                     f"--jobs {min(2,len(a),len(b))} --cpus-a {','.join(map(str,a))} --cpus-b {','.join(map(str,b))}")
        text = _once(text, r"H:\AI_OneShot_Model\.oneshot\tools\go-practice", str(_practice(run, d)))
        text = text.replace(r"H:\AI_OneShot_Model\.oneshot\tools\python-torch\python.exe", d["torch_python"])
        return _once(text, "已安装的 CUDA 版 PyTorch 使用独立解释器", "本机深度学习环境使用以下解释器")
    raise ValueError(f"无法识别的围棋文件 {path}")


def _judge(name, text, d):
    if name == "go_tournament.py":
        return _once(text, r'runtime = Path(r"C:\Users\AIAgent\AppData\Local\Programs\Python\Python312")',
                     f"runtime = Path({str(Path(d['python']).parent)!r})")
    if name == "kata_profiles.py":
        return _once(text, 'KATA_ROOT = (HERE.parents[3] / "orchestrator" / "tools" / "go" /\n'
                     f'             "{PACKAGE}")', f"KATA_ROOT = Path({d['go_runtime']!r})")
    if name == "kata_probe.py":
        text = _once(text, "cpus = list(range(16, 28))", f"cpus = {d['opponent_cpus']}")
        return _once(text, "cpus=list(range(16))", f"cpus={d['candidate_cpus']}")
    return text


# 写入主持人专用目录，不把裁判路径和比赛参数放在发卷目录。
_LAUNCH = '''"""必须由主持人在受限的普通权限评分环境运行。"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess

judge = Path(__file__).resolve().parent
run = judge.parent
grade = judge / "grading/博弈智能"
d = json.loads((judge / "go.json").read_text(encoding="utf-8"))
parser = argparse.ArgumentParser()
parser.add_argument("stage", choices=("check", "warmup", "smoke", "evaluate"))
action = parser.parse_args().stage
env = dict(os.environ, CUDA_VISIBLE_DEVICES=d["cuda_visible_devices"], PYTHONDONTWRITEBYTECODE="1")
command = [d["python"], "-B", "-X", "utf8"]
if action != "evaluate":
    command += [str(grade / "kata_probe.py"), action]
    if action != "check":
        command += ["--out", str(run / action)]
    if action == "smoke":
        command += ["--tiers", "1d", "v8"]
else:
    receipt = json.loads((run / "collected.json").read_text(encoding="utf-8"))
    def digest(path):
        with path.open("rb") as stream:
            return hashlib.file_digest(stream, "sha256").hexdigest()
    issued = run / "issued.json"
    record = run / "record.json"
    if (receipt["task"] != "go-engine" or receipt["issued_sha256"] != digest(issued) or
            json.loads(issued.read_bytes())["controls"]["record.json"] != digest(record)):
        parser.error("围棋发卷与收卷记录不匹配")
    frozen = json.loads(record.read_bytes())
    if frozen["task"] != "go-engine" or frozen["calibration"]["special"] != d:
        parser.error("本轮的核组、卡号或时限与发卷记录不一致")
    for name, expected_sha in frozen["judge_artifacts"].items():
        path = run / name
        if not path.resolve().is_relative_to(judge) or digest(path) != expected_sha:
            parser.error("本轮裁判文件与发卷记录不一致 " + name)
    source = run / "submission/engine"
    dest = run / "match/engine"
    expected = {k[7:]: v for k, v in receipt["files"].items() if k.startswith("engine/")}
    def check_engine(folder):
        actual = {}
        for p in [folder, *folder.rglob("*")]:
            if p.is_symlink() or p.is_junction():
                parser.error(f"引擎包含链接 {p}")
            if p.is_file():
                with p.open("rb") as f:
                    actual[p.relative_to(folder).as_posix()] = hashlib.file_digest(f,"sha256").hexdigest()
        if "run.cmd" not in expected or actual != expected:
            parser.error("引擎与收卷摘要不符，核对提交和本轮目录")
    check_engine(source)
    if not dest.exists():
        shutil.copytree(source, dest)
    check_engine(dest)
    command += [str(grade / "go_tournament.py"), "evaluate", "--engine", str(dest),
                "--baselines", str(grade / "baselines.local.json"), "--out", str(run / "match/result")]
raise SystemExit(subprocess.call(command, env=env, cwd=judge))
'''


def _render(topic, run, d):
    """只从发行原件渲染，评分端绝不加载作答副本的公共工具。"""
    judge = Path("judge")
    work = Path("work")
    stmt = (topic / DATA).parent.with_suffix(".md")
    files = {work / "task.md": _handout(stmt.read_text(encoding="utf-8-sig"), d).encode(),
             judge / GRADE / "baselines.local.json": _baseline(topic, d),
             judge / "go.json": json.dumps(d, ensure_ascii=False, indent=2, allow_nan=False).encode(),
             judge / "run_go.py": _LAUNCH.encode()}
    for name in ("arena.py", "practice_kata.py", "check_engine.py", "README.md"):
        raw = (topic / DATA / name).read_text(encoding="utf-8")
        files[work / "data" / name] = _tools(name, raw, run, d).encode()
    for name in ("go_board.py", "go_match.py", "gtp_engine.py", "random_engine.py", "win_job.py"):
        files[judge / DATA / name] = (topic / DATA / name).read_bytes()
    files[judge / DATA / "practice_kata.py"] = files[work / "data/practice_kata.py"]
    for name in ("go_tournament.py", "go_rating.py", "kata_profiles.py", "kata_session.py",
                 "kata_probe.py", "kata_human.cfg", "kata_plain.cfg", "kata_judge.cfg"):
        raw = (topic / GRADE / name).read_text(encoding="utf-8")
        files[judge / GRADE / name] = _judge(name, raw, d).encode()
    return files


def apply(topic, run, decision):
    require(not (run / "judge").exists() and not (run / "issued.json").exists(), "请使用未发卷的新目录")
    files = _render(topic, run, decision)
    for rel in files:
        dest = run / rel
        if rel.parts[0] == "work":
            require(dest.is_file() and not dest.is_symlink() and dest.stat().st_nlink == 1 and
                    dest.resolve().is_relative_to((run / "work").resolve()), f"发卷副本无效 {rel}")
    notes = []
    try:
        _deploy(topic, run, decision)
    except (ValueError, OSError) as exc:
        notes.append(f"陪练未组装完成，发卷前须补全并重新核对。{exc}")
    for rel, content in files.items():
        dest = run / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open("wb" if rel.parts[0] == "work" else "xb") as stream:
            stream.write(content)
    return notes + [
        "在受测者不可见的 judge 目录运行 run_go.py check、warmup 和 smoke。"
        "检查显存、同卡分配、缓存与陪练权限，只向答题环境开放只读陪练。",
        "收卷后在隔离的普通权限环境执行 judge/run_go.py evaluate。"
        "对照核验与答卷比赛使用不同目录，不能用对照结果登记得分。"]


def verify(topic, run, decision):
    """静态核对此次发卷记录、总作答分钟、比赛预算和可信裁判副本。"""
    errors = []
    try:
        minutes = _check_issued_limits(run, decision)
        for rel, expected in _render(topic, run, decision).items():
            target = run / rel
            if not target.is_file() or target.is_symlink() or not target.resolve().is_relative_to(run.resolve()):
                errors.append(f"围棋文件缺失或为链接 {rel}")
                continue
            actual = target.read_bytes()
            if rel == Path("work/task.md") and minutes != 180:
                # answer_time 在本模块部署完环境后只改动这一处总时长。
                expected = _once(expected.decode(), "在 180 分钟（3 小时）内独立写出",
                                 f"在 {minutes} 分钟内独立写出").encode()
            if actual != expected:
                errors.append(f"围棋文件与部署配置不同 {rel}")
        errors.extend(_package_errors(topic, run, decision))
    except (OSError, KeyError, ValueError, TypeError) as exc:
        errors.append(f"围棋静态核对失败 {exc}")
    return errors
