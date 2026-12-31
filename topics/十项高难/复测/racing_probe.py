"""双艇计时探针。只用固定工作量，不运行提交或比赛。比值均为本机速率 / 参考机速率。"""

import hashlib
import inspect
import json
import math
from pathlib import Path
import statistics
import subprocess

from build_racing import FLAGS


VERSION = "racing-probe-v1"
ROUNDS = 5
TRAIN = (142703, 988049)
HOLDOUT = (736879,)
PILOT = ("physics", "collision", "trajectory", "search")
KINDS = PILOT + ("network", "hybrid")
PHASES = ("first", "step")
# 每个批次写入轨迹校验值的次数，与 racing_probe.cpp 的固定循环对应。
COUNTS = dict(physics=16*16*4, collision=512*4, trajectory=64*16,
              search=6*32+4, network=512, hybrid=6*32+4)


def select_cpus(topology):
    """按 WSL 允许的虚拟核选择同类核心，每局占两颗，最多六局。"""
    if len(topology) < 2:
        raise ValueError("双艇探针至少需要两个可用的 WSL 虚拟处理器")
    notes = ["WSL 编号只表示虚拟处理器，无法据此断定宿主物理核或 P/E 核。"]
    cores = {}
    known = all(t["siblings"] for t in topology)
    for t in sorted(topology, key=lambda t: t["cpu"]):
        cores.setdefault(t["siblings"] if known else t["cpu"], t)
    if not known:
        notes.append("WSL 核拓扑不完整，按可用逻辑处理器选核，保守限制为一局并发。")
    if len(cores) < 2:
        raise ValueError("WSL 中没有可独立分配的两个核组")
    choices = list(cores.values())
    if all(t["capacity"] for t in choices):
        # 同类核优先。只在同样能容纳目标并发时优先低容量核。
        pools = {}
        for t in choices:
            pools.setdefault(t["capacity"], []).append(t)
        pool = min(pools.values(), key=lambda p: (-min(6, len(p)//2), p[0]["capacity"]))
        if len(pool) >= 2:
            choices = pool
    count = min(12 if known else 2, len(choices) // 2 * 2)
    if count < 12:
        notes.append(f"双艇同时 {count // 2} 局，低于参考排班的 6 局。")
    return [t["cpu"] for t in choices[:count]], notes


def _guest():
    """通过 stdin 接收公开题包和探针，在 WSL 内编译、绑核、并发采集。"""
    from concurrent.futures import ThreadPoolExecutor
    import hashlib
    import json
    import os
    from pathlib import Path
    import platform
    import subprocess
    import sys
    import tempfile
    import threading
    import time

    if not os.getuid() or not os.geteuid():
        raise ValueError("探针不使用 root 账户")
    features = next((line.split()[2:] for line in Path("/proc/cpuinfo").read_text().splitlines()
                     if line.startswith("flags")), [])
    if platform.machine() != "x86_64" or not {"avx2", "fma", "bmi2"} <= set(features):
        raise ValueError("双艇目标环境要求 WSL x86-64 和 AVX2、FMA、BMI2")
    topology = []
    for cpu in sorted(os.sched_getaffinity(0)):
        folder = Path(f"/sys/devices/system/cpu/cpu{cpu}")

        def read(rel):
            try:
                return (folder / rel).read_text().strip()
            except OSError:
                return ""

        capacity = read("cpu_capacity")
        topology.append(dict(cpu=cpu, siblings=read("topology/thread_siblings_list"),
                             capacity=int(capacity) if capacity.isdigit() else 0))
    cpus, notes = select_cpus(topology)
    payload = json.load(sys.stdin.buffer)
    with tempfile.TemporaryDirectory(prefix="racing-probe-", dir="/tmp") as tmp:
        env = dict(PATH="/usr/bin:/bin", LANG="C.UTF-8", TMPDIR=tmp)
        binary = Path(tmp) / "probe"
        (Path(tmp) / "player.cpp").write_bytes(payload["cpp"].encode())
        (Path(tmp) / "racing.hpp").write_bytes(payload["header"].encode())
        compiler = subprocess.check_output(["g++", "--version"], env=env, text=True).splitlines()[0]
        subprocess.run(["g++", *payload["flags"], "player.cpp", "-lm", "-o", "probe"],
                       cwd=tmp, env=env, check=True, stdout=subprocess.DEVNULL, timeout=90)
        gate = threading.Barrier(len(cpus), timeout=30)

        def lane(cpu):
            try:
                # Linux pid=0 表示调用线程。每个子进程继承该线程的单核亲和性。
                os.sched_setaffinity(0, {cpu})
                if os.sched_getaffinity(0) != {cpu}:
                    raise ValueError("WSL 亲和性读回不符")
                rows = []
                for kind, seed in payload["schedule"]:
                    gate.wait()
                    started = time.clock_gettime_ns(time.CLOCK_MONOTONIC)
                    reply = subprocess.check_output([str(binary), kind, str(seed), str(started)],
                                                    env=env, cwd=tmp, timeout=20, stdin=subprocess.DEVNULL)
                    observed, *row = map(int, reply.split())
                    if observed != cpu or len(row) != 8:
                        raise ValueError("探针运行核或返回内容不符")
                    rows.append(row)
                return rows
            except Exception:
                gate.abort()
                raise

        with ThreadPoolExecutor(len(cpus)) as pool:
            lanes = list(pool.map(lane, cpus))
        print(json.dumps(dict(cpus=cpus, workers=len(cpus)//2, topology=topology, notes=notes,
                              compiler=compiler, kernel=platform.release(), lanes=lanes,
                              binary_sha256=hashlib.sha256(binary.read_bytes()).hexdigest())))


def _schedule():
    # 预热一轮，随后轮换起始项目，减少每次总是同一项目受冷启动或长时负载影响。
    cases = [(kind, seed) for seed in TRAIN + HOLDOUT for kind in KINDS]
    return [case for n in range(ROUNDS + 1) for case in cases[n:] + cases[:n]]


def _pack(lanes):
    schedule = _schedule()
    warmup = len(KINDS) * len(TRAIN + HOLDOUT)
    if not lanes or any(len(lane) != len(schedule) for lane in lanes):
        raise ValueError("双艇探针采样不完整")
    samples = {}
    for index, (kind, seed) in enumerate(schedule):
        case = samples.setdefault(f"{kind}-{seed}", {})
        for offset, phase in ((0, "first"), (4, "step")):
            row = case.setdefault(phase, {"cpu_ns": [], "wall_ns": []})
            cpu, wall = [], []
            for lane in lanes:
                count, check, c, w = lane[index][offset:offset+4]
                if count != COUNTS[kind] * (320 if phase == "first" else 160):
                    raise ValueError(f"{kind} 工作量不同")
                if row.setdefault("check", str(check)) != str(check):
                    raise ValueError(f"{kind} 各轮、各核的轨迹校验不一致")
                if min(c, w) <= 0:
                    raise ValueError("无效的双艇计时")
                cpu.append(c)
                wall.append(w)
            if index >= warmup:
                row["cpu_ns"].append(cpu)
                row["wall_ns"].append(wall)
    return samples


def _digest(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def measure(topic: Path, work: Path, distro: str = "Ubuntu") -> dict:
    """在 WSL 中执行一次采集，结果保存为 work/racing-raw.json。"""
    if not isinstance(distro, str) or not distro.strip() or distro.startswith("-"):
        raise ValueError("请指定已安装的 WSL Ubuntu 名称")
    if not work.is_dir() or any(work.iterdir()):
        raise ValueError("双艇探针需要新建的空工作目录")
    kit = topic / "statements/算法对抗/racing"
    cpp = Path(__file__).with_suffix(".cpp").read_text(encoding="utf-8-sig")
    header = (kit / "racing.hpp").read_text(encoding="utf-8-sig")
    config = json.loads((kit / "config.json").read_text(encoding="utf-8-sig"))
    if not isinstance(config, dict) or config.get("compile_flags") != list(FLAGS):
        raise ValueError("双艇编译参数与探针版本不符，不能套用参考速率")
    payload = dict(cpp=cpp, header=header, flags=FLAGS, schedule=_schedule())
    guest = inspect.getsource(select_cpus) + "\n" + inspect.getsource(_guest) + "\n_guest()"
    command = ["wsl.exe", "--distribution", distro, "--user", "nobody", "--cd", "/tmp",
               "--exec", "/usr/bin/python3", "-I", "-B", "-c", guest]
    try:
        result = subprocess.run(command, input=json.dumps(payload).encode(), capture_output=True, timeout=300)
    except subprocess.TimeoutExpired as exc:
        raise ValueError("双艇采集超时，保留原预算并标记未校准") from exc
    if result.returncode:
        detail = (result.stderr or result.stdout).decode("utf-8", errors="replace")[-1200:]
        raise ValueError(f"双艇未校准，请核对 WSL、g++ 静态库、指令集和可用核。{detail}")
    data = json.loads(result.stdout)
    if len(data["lanes"]) != len(data["cpus"]):
        raise ValueError("双艇采样并发与实际核组不符")
    data.update(version=VERSION, distro=distro, samples=_pack(data.pop("lanes")),
                source_sha256=_digest(cpp), header_sha256=_digest(header), flags=list(FLAGS))
    validate(data)
    with (work / "racing-raw.json").open("x", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2, allow_nan=False)
        f.write("\n")
    return data


def validate(data):
    if (not isinstance(data, dict) or data.get("version") != VERSION
            or data.get("flags") != list(FLAGS)):
        raise ValueError("需要同版双艇专用探针数据和编译选项")
    for field in ("source_sha256", "header_sha256", "binary_sha256"):
        value = data.get(field)
        if not isinstance(value, str) or len(value) != 64 or set(value) - set("0123456789abcdef"):
            raise ValueError(f"双艇探针缺少有效 {field}")
    cpus, workers = data.get("cpus"), data.get("workers")
    if (type(workers) is not int or not 1 <= workers <= 6 or not isinstance(cpus, list)
            or len(cpus) != 2*workers or any(type(i) is not int or i < 0 for i in cpus)
            or len(set(cpus)) != len(cpus)):
        raise ValueError("双艇虚拟处理器或并发局数不符")
    records = data.get("samples")
    expected = {f"{kind}-{seed}" for kind in KINDS for seed in TRAIN + HOLDOUT}
    if not isinstance(records, dict) or records.keys() != expected:
        raise ValueError("双艇训练或独立留出样例不完整")
    for name, case in records.items():
        if not isinstance(case, dict) or case.keys() != set(PHASES):
            raise ValueError(f"{name} 首回合或稳态缺测")
        for row in case.values():
            if (not isinstance(row, dict) or not isinstance(row.get("check"), str)
                    or not row["check"].isdigit() or len(row["check"]) > 20):
                raise ValueError(f"{name} 轨迹校验缺失")
            for timer in ("cpu_ns", "wall_ns"):
                waves = row.get(timer)
                if (not isinstance(waves, list) or len(waves) != ROUNDS
                        or any(not isinstance(w, list) or len(w) != len(cpus)
                               or any(type(x) is not int or not 0 < x < 2**63 for x in w) for w in waves)):
                    raise ValueError(f"{name} 的 {timer} 需要完整正整数纳秒记录")


def differences(reference, local):
    """返回逐负载速率和独立留出实测 / 预测速率。只有训练输入用于推算。"""
    for data in (reference, local):
        validate(data)
    for key in ("source_sha256", "header_sha256"):
        if reference[key] != local[key]:
            raise ValueError("双艇探针或物理引擎版本不一致")

    def elapsed(row, clock):
        return statistics.median(statistics.median(wave) for wave in row[clock + "_ns"])

    def rates(seeds):
        table = {}
        for kind in KINDS:
            table[kind] = {}
            for phase in PHASES:
                pairs = [(reference["samples"][f"{kind}-{s}"][phase],
                          local["samples"][f"{kind}-{s}"][phase]) for s in seeds]
                if any(a["check"] != b["check"] for a, b in pairs):
                    raise ValueError(f"{kind} {phase} 双机轨迹不一致，不能换算预算")
                for clock in ("cpu", "wall"):
                    table[kind][f"{clock}_{phase}"] = statistics.geometric_mean(
                        elapsed(a, clock)/elapsed(b, clock) for a, b in pairs)
        return table

    def combine(table):
        # 选手禁用神经网络。纯搜索和混合策略的对手分别取对应分支的墙钟。
        out = {key: statistics.geometric_mean(table[k][key] for k in PILOT)
               for key in table["physics"]}
        for phase in PHASES:
            for kind in ("search", "hybrid"):
                out[f"{kind}_{phase}"] = table[kind][f"wall_{phase}"]
        return out

    training, holdout = rates(TRAIN), rates(HOLDOUT)
    predicted, observed = combine(training), combine(holdout)
    return dict(training=training, holdout=holdout, ratios=predicted,
                holdout_over_prediction={k: observed[k]/v for k, v in predicted.items()},
                same_binary=reference["binary_sha256"] == local["binary_sha256"],
                same_workers=reference["workers"] == local["workers"])


def ratios(reference: dict, local: dict) -> dict:
    return differences(reference, local)["ratios"]
