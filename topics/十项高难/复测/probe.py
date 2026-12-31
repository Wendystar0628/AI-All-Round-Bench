"""作答核组筛选。sample 在 Windows 上采样，pair 离线配对，不改答题或评分参数。"""

import argparse
import ctypes as C
import hashlib
import json
import multiprocessing
import platform
import random
import sys
import threading
import time
import zlib
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

from calibrate import calibrate, unique_object
from machine import detect


VERSION = "cpu-probe-v1"
ROUNDS = 5
TRAIN = ("scalar", "deflate")
HOLDOUT = ("stream",)


def cpu_ids(spec):
    """顺序有意义，第一个逻辑处理器用于单线程。"""
    cpus = []
    for term in spec.split(","):
        first, sep, last = term.strip().partition("-")
        lo, hi = int(first), int(last if sep else first)
        if not 0 <= lo <= hi < 64:
            raise ValueError("逻辑处理器编号应在 0 到 63 之间，区间须按升序")
        cpus.extend(range(lo, hi + 1))
    if len(cpus) != len(set(cpus)):
        raise ValueError("核组有重复编号")
    return cpus


def pin(cpus):
    """只绑定正在执行此函数的进程，并立即读回掩码。"""
    mask = sum(1 << i for i in cpus)
    k = C.WinDLL("kernel32", use_last_error=True)
    proc = C.c_void_p(-1)  # 当前进程伪句柄
    active, system = C.c_size_t(), C.c_size_t()
    if not (k.SetProcessAffinityMask(proc, C.c_size_t(mask))
            and k.GetProcessAffinityMask(proc, C.byref(active), C.byref(system))):
        raise C.WinError(C.get_last_error())
    if active.value != mask:
        raise RuntimeError("进程亲和性读回值不符")


def scalar():
    x, total = 4721, 0
    for _ in range(500_000):
        x = (1103515245 * x + 12345) & 0x7fffffff
        if x & 0x40000000:
            total += x >> 16
        else:
            total -= x & 0x7fff
    return total


def workloads():
    rng = random.Random(571)
    data = b"".join(rng.randbytes(2048) * 2 for _ in range(1024))
    src = bytes(range(256)) * 32768
    table = bytes((i * 13 + 77) % 256 for i in range(256))

    def deflate():
        return zlib.crc32(zlib.compress(data, 6))

    def stream():
        buf = src
        for _ in range(10):
            buf = buf.translate(table)
        return zlib.crc32(buf)

    return {"scalar": scalar, "deflate": deflate, "stream": stream}


def init_worker(gate):
    global barrier
    barrier = gate


def worker(cpu, first):
    pin([cpu])
    jobs = workloads()
    stamps, checks = {}, {}
    barrier.wait()  # 所有进程初始化后才做单线程测试
    for mode in ("single", "group"):
        if mode == "single" and not first or mode == "group" and barrier.parties == 1:
            continue
        for name, job in jobs.items():
            timings = stamps[f"{mode}-{name}"] = []
            for turn in range(ROUNDS + 1):
                if mode == "group":
                    barrier.wait()
                start = time.perf_counter_ns()
                result = job()
                end = time.perf_counter_ns()
                if result != checks.setdefault(name, result):
                    raise RuntimeError(f"{name} 重复运行结果不一致")
                if turn:  # 第一次只预热
                    timings.append((start, end))
    return stamps, checks


def collect(cpus):
    ctx = multiprocessing.get_context("spawn")
    gate = ctx.Barrier(len(cpus), timeout=60)
    with ProcessPoolExecutor(len(cpus), mp_context=ctx, initializer=init_worker, initargs=(gate,)) as pool:
        workers = list(pool.map(worker, cpus, [i == 0 for i in range(len(cpus))]))
    stamps, checks = workers[0]
    if any(result != checks for _, result in workers):
        raise RuntimeError("不同工作进程的输出校验值不一致")
    times = {}
    for key in stamps:
        rows = [s[key] for s, _ in workers if key in s]
        # Windows 上 perf_counter_ns 在本机各进程间共用时钟。
        times[key] = [(max(end for _, end in wave) - min(start for start, _ in wave)) / 1e9
                      for wave in zip(*rows, strict=True)]
    return times, checks


def sample(spec):
    if sys.implementation.name != "cpython" or sys.version_info[:2] != (3, 12):
        raise ValueError("采样请使用 Windows x64 CPython 3.12")
    cpus = cpu_ids(spec)
    host = detect()
    if not set(cpus) <= set(host["affinity"]):
        raise ValueError(f"本进程仅可使用 {host['affinity']}")
    if len(cpus) > 61:  # Windows ProcessPoolExecutor 上限
        raise ValueError("一次采样最多 61 个逻辑处理器")
    pin(cpus)
    try:
        times, checks = collect(cpus)
    finally:
        pin(host["affinity"])
    return {
        "version": VERSION, "source": hashlib.sha256(Path(__file__).read_text(encoding="utf-8").encode()).hexdigest(),
        "python": platform.python_version(), "zlib": zlib.ZLIB_RUNTIME_VERSION,
        "utc": datetime.now(timezone.utc).isoformat(), "cpu": host["cpu"], "os": host["os"],
        "cores": host["cores"], "cpus": cpus, "checks": checks, "times_s": times,
    }


def validate(data):
    if not isinstance(data, dict) or data.get("version") != VERSION:
        raise ValueError("需要同版 probe.py 的采样文件")
    for key in ("source", "python", "zlib", "cpu", "os", "utc"):
        if not isinstance(data.get(key), str) or not data[key].strip():
            raise ValueError(f"缺少采样信息 {key}")
    cpus = data.get("cpus")
    if (not isinstance(cpus, list) or not cpus or len(cpus) > 61
            or any(type(i) is not int or not 0 <= i < 64 for i in cpus) or len(cpus) != len(set(cpus))):
        raise ValueError("采样文件中的逻辑处理器编号有误")
    modes = ("single", "group") if len(cpus) > 1 else ("single",)
    keys = {f"{mode}-{name}" for mode in modes for name in TRAIN + HOLDOUT}
    times, checks = data.get("times_s"), data.get("checks")
    if (not isinstance(times, dict) or times.keys() != keys
            or any(not isinstance(t, list) or len(t) != ROUNDS for t in times.values())):
        raise ValueError("工作负载或重复次数不匹配")
    if (not isinstance(checks, dict) or checks.keys() != set(TRAIN + HOLDOUT)
            or any(type(c) is not int for c in checks.values())):
        raise ValueError("缺少输出校验值")


def pair(reference, samples):
    validate(reference)
    groups = {}
    for local in samples:
        validate(local)
        if any(local[k] != reference[k] for k in ("source", "python", "zlib", "checks")):
            raise ValueError("脚本、解释器、zlib 版本或工作结果不同，不可配对")
        if len(local["cpus"]) != len(reference["cpus"]):
            raise ValueError("参考机与本地的逻辑处理器数量必须相等")
        if local["cpu"] != samples[0]["cpu"] or local["os"] != samples[0]["os"]:
            raise ValueError("请在同一台本地机器上比较核组")
        label = ",".join(map(str, local["cpus"]))
        if label in groups:
            raise ValueError(f"重复核组 {label}")
        groups[label] = local["times_s"]

    def rows(names):
        return [{"id": key, "reference_s": times, "local_s": {g: t[key] for g, t in groups.items()}}
                for key, times in reference["times_s"].items() if key.split("-")[1] in names]

    result = {"kind": "measured", "reference": f"{reference['cpu']} {reference['cpus']} {reference['utc']}",
              "calibration": rows(TRAIN), "validation": rows(HOLDOUT)}
    calibrate(result)
    return result


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=unique_object)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    cmds = parser.add_subparsers(dest="cmd", required=True)
    run = cmds.add_parser("sample", help="按指定 Windows 逻辑处理器采样")
    run.add_argument("--cpus", required=True, help="例如 0,2,4,6 或 16-19,24-25。第一项用于单线程")
    join = cmds.add_parser("pair", help="用两端样本生成 calibrate.py 的输入")
    join.add_argument("--reference", type=Path, required=True)
    join.add_argument("--local", type=Path, required=True, nargs="+")
    for sub in (run, join):
        sub.add_argument("--out", type=Path, required=True, help="新 JSON 文件，不覆盖已有记录")
    args = parser.parse_args()
    try:
        if args.out.exists():
            raise ValueError(f"文件已存在，请指定新路径 {args.out}")
        data = sample(args.cpus) if args.cmd == "sample" else pair(load(args.reference), list(map(load, args.local)))
        args.out.parent.mkdir(parents=True, exist_ok=True)
        with args.out.open("x", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, allow_nan=False, indent=2)
            f.write("\n")
        print(f"已保存 {args.out}")
    except (ValueError, OSError, ArithmeticError, RuntimeError, threading.BrokenBarrierError) as exc:
        parser.error(str(exc) or "工作进程同步超时，未完成采样")


if __name__ == "__main__":
    main()
