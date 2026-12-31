"""围棋作答和对局资源探针。只生成自造样本，不读取棋谱、权重、答卷或裁判。"""

import argparse
import copy
import hashlib
import json
import math
import multiprocessing
import platform
import random
import statistics
import subprocess
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path

from machine import detect
from probe import cpu_ids, pin


VERSION = "go-probe-v1"
ROUNDS = 5
SEEDS = {"calibration": 37211, "validation": 68773}
CPU = ("board_single", "board_multi", "search_single", "search_multi")
GPU = ("infer_1", "infer_32", "train_32", "mixed")
POINTS = 361
ADJ = tuple(tuple(q for q in (p - 19, p - 1, p + 1, p + 19)
                  if 0 <= q < POINTS and (q // 19 == p // 19 or q % 19 == p % 19))
            for p in range(POINTS))


def block(board, point):
    """返回连通棋块及其是否有气。"""
    todo, group, alive = [point], {point}, False
    while todo:
        for q in ADJ[todo.pop()]:
            if not board[q]:
                alive = True
            elif board[q] == board[point] and q not in group:
                group.add(q)
                todo.append(q)
    return group, alive


def play(board, point, color, seen):
    if board[point]:
        return None
    new = bytearray(board)
    new[point] = color
    for q in ADJ[point]:
        if new[q] == 3 - color:
            group, alive = block(new, q)
            if not alive:
                for stone in group:
                    new[stone] = 0
    if not block(new, point)[1]:
        return None
    result = bytes(new)
    return None if result in seen else result


def walk(board, history, color, rng, count):
    seen = set(history)
    for _ in range(count):
        for _ in range(32):
            nxt = play(board, rng.randrange(POINTS), color, seen)
            if nxt is not None:
                break
        else:
            for point in range(POINTS):
                nxt = play(board, point, color, seen)
                if nxt is not None:
                    break
            else:
                raise RuntimeError("固定轨迹未取到合法着")
        board = nxt
        seen.add(board)
        color = 3 - color
    return board, frozenset(seen)


@lru_cache(maxsize=2)
def root(seed):
    empty = bytes(POINTS)
    return walk(empty, (empty,), 1, random.Random(seed), 80 if seed == SEEDS["calibration"] else 158)


def search(board, history, rng):
    """平坦蒙特卡洛，8 个不同合法候选，各 8 条固定深度采样，按盘面子差选点。"""
    scores = []
    for point in rng.sample(range(POINTS), POINTS):
        after = play(board, point, 1, history)
        if after is None:
            continue
        total = 0
        seen = history | {after}
        for _ in range(8):
            leaf, _ = walk(after, seen, 2, rng, 20)
            total += leaf.count(1) - leaf.count(2)
        scores.append((total, point))
        if len(scores) == 8:
            return max(scores)
    raise RuntimeError("固定局面中没有足够的合法候选")


def shard(args):
    seed, kind, i = args
    board, history = root(seed)
    rng = random.Random(seed * 10000 + i)
    digest = hashlib.sha256()
    if kind == "board":
        for _ in range(16):
            leaf, _ = walk(board, history, 1, rng, 96)
            digest.update(leaf)
    else:
        digest.update(str(search(board, history, rng)).encode())
    return digest.digest()


def measure(cases, sync=lambda: None):
    """cases 为 {名称: (工作, 取摘要)}。各项按轮交错并逐轮倒序，持续几秒的干扰只落在个别轮次上。首轮预热，不计时。"""
    times, checks = {key: [] for key in cases}, {}
    for n in range(ROUNDS + 1):
        for key in (list(cases) if n % 2 == 0 else list(cases)[::-1]):
            work, inspect = cases[key]
            sync()
            start = time.perf_counter_ns()
            output = work()
            sync()
            delta = (time.perf_counter_ns() - start) / 1e9
            result = inspect(output)
            if n == 0:
                checks[key] = result
            elif matches(checks[key], result):
                times[key].append(delta)
            else:
                raise RuntimeError("固定工作在重复运行时产生了不同结果")
    return times, checks


def cpu_cases(pool, cpus, seed):
    times, checks = {}, {}
    for key in CPU:
        kind, mode = key.split("_")
        single = mode == "single"
        # 总量与本机线程数无关。每次读数持续零点几秒，避免升频和调度的瞬时波动盖过实际速度。
        work = [(seed, kind, i) for i in range(60 if single else 960)]

        def run():
            parts = map(shard, work) if single else pool.map(shard, work)
            return hashlib.sha256(b"".join(parts)).hexdigest()

        if single:
            pin([cpus[0]])
        try:
            for total, part in zip((times, checks), measure({key: (run, str)})):
                total.update(part)
        finally:
            if single:
                pin(cpus)
    return times, checks


def leaves(args):
    seed, index = args
    board, history = root(seed)
    rng = random.Random(1_000_000_000 + seed * 10000 + index)
    return b"".join(walk(board, history, 1, rng, 12)[0] for _ in range(4))


def driver():
    try:
        rows = subprocess.check_output(
            ["nvidia-smi.exe", "--query-gpu=driver_version", "--format=csv,noheader"],
            text=True, timeout=8, stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
        return ", ".join(sorted(set(rows.strip().splitlines()))) or "unknown"
    except (OSError, subprocess.SubprocessError):
        return "unknown"


def gpu_cases(torch, dev, pool, seed):
    """单卡固定卷积网络。推理 FP16，训练 FP32，混合项计入跨进程收集及双向传输。"""
    nn = torch.nn
    with torch.random.fork_rng(devices=[]):
        torch.default_generator.manual_seed(84019)
        layers = []
        for c in (8, 64, 64, 64, 64):
            layers.extend((nn.Conv2d(c, 64, 3, padding=1), nn.ReLU()))
        net = nn.Sequential(*layers, nn.Conv2d(64, 2, 1)).to(dev)

    def encode(raw):
        # 黑白、空点、占用、四个相邻方向平移后的黑子平面。边界补零。
        x = torch.frombuffer(bytearray(raw), dtype=torch.uint8).reshape(-1, 19, 19).to(dev)
        b = x == 1
        pad = nn.functional.pad(b, (1, 1, 1, 1))
        return torch.stack((b, x == 2, x == 0, x != 0, pad[:, 2:, 1:-1],
                            pad[:, :-2, 1:-1], pad[:, 1:-1, 2:], pad[:, 1:-1, :-2]), 1).float()

    def fingerprint(output):
        out = output.detach().float()
        result = [out.mean().item(), out.abs().mean().item(), out.square().mean().item(),
                  out.min().item(), out.max().item()]
        if not all(map(math.isfinite, result)) or result[1] == 0:
            raise RuntimeError("网络输出无效")
        return result

    raw = b"".join(leaves((seed, i)) for i in range(1000, 1008))
    batch = encode(raw)
    target = batch[:, :2]
    frozen = {k: v.clone() for k, v in net.state_dict().items()}
    fast, half = copy.deepcopy(net).eval().half(), batch.half()

    def train():
        # 每 16 步回到初始权重，读数拉长后不同显卡的数值结果仍可核对。
        for _ in range(16):
            net.load_state_dict(frozen)
            for _ in range(16):
                net.zero_grad(set_to_none=True)
                loss = nn.functional.mse_loss(net(batch), target)
                loss.backward()
                with torch.no_grad():
                    for param in net.parameters():
                        param.add_(param.grad, alpha=-0.01)
        return torch.stack((loss.detach(), net[-1].weight.detach().abs().mean()))

    @torch.inference_mode()
    def infer(count):
        inputs = half[:count]
        for _ in range(2048):
            output = fast(inputs)
        return output

    @torch.inference_mode()
    def mixed():
        # 共 240 批叶子，每批 32 个。CPU 生成下一批的同时 GPU 处理当前批。
        def submit(n):
            return [pool.submit(leaves, (seed, 8 * n + j)) for j in range(8)]

        pending, scores = submit(0), []
        for n in range(240):
            data = b"".join(f.result() for f in pending)
            if n < 239:
                pending = submit(n + 1)
            output = fast(encode(data).half())
            scores.append(output[:, 1].float().mean(dim=(1, 2)).cpu())
        return torch.stack(scores).mean(0)

    return {"train_32": (train, fingerprint), "infer_1": (lambda: infer(1), fingerprint),
            "infer_32": (lambda: infer(32), fingerprint), "mixed": (mixed, fingerprint)}


def gpu_samples(device, pool):
    info = {"status": "unavailable", "device": device, "driver": driver()}
    try:
        import torch
        info.update(torch=str(torch.__version__), cuda=torch.version.cuda)
        if not torch.cuda.is_available() or device >= torch.cuda.device_count():
            raise RuntimeError("指定 CUDA 设备不可用，请核对卡号、驱动和 PyTorch CUDA 构建")
        dev = torch.device("cuda", device)
        with torch.cuda.device(dev), torch.backends.cudnn.flags(
                enabled=True, benchmark=False, deterministic=True, allow_tf32=False):
            props = torch.cuda.get_device_properties(dev)
            free, total = torch.cuda.mem_get_info(dev)
            info.update(name=props.name, capability=f"{props.major}.{props.minor}", total_mib=total // 2**20,
                        free_mib=free // 2**20, cudnn=torch.backends.cudnn.version())
            torch.cuda.reset_peak_memory_stats(dev)
            cases = {(stage, key): case for stage, seed in SEEDS.items()
                     for key, case in gpu_cases(torch, dev, pool, seed).items()}
            parts = measure(cases, lambda: torch.cuda.synchronize(dev))
            results = {stage: [{key: part[stage, key] for key in GPU} for part in parts] for stage in SEEDS}
            info.update(status="ok", peak_mib=torch.cuda.max_memory_allocated(dev) / 2**20)
            return info, results
    except (ImportError, OSError, AssertionError, RuntimeError, ValueError, AttributeError, TypeError) as exc:
        info["reason"] = f"{type(exc).__name__}: {exc}"
        return info, {}


def sample(cpus, device=0):
    if sys.implementation.name != "cpython" or sys.version_info[:2] != (3, 12):
        raise ValueError("采样须使用 Windows x64 CPython 3.12，GPU 采样另需 PyTorch CUDA")
    host = detect()
    check_cpus(cpus)
    if not set(cpus) <= set(host["affinity"]) or type(device) is not int or device < 0:
        raise ValueError("请核对 CPU 掩码或 CUDA 设备号")
    data = {"version": VERSION, "source": hashlib.sha256(Path(__file__).read_text(encoding="utf-8").encode()).hexdigest(),
            "python": platform.python_version(), "cpu": host["cpu"], "os": host["os"], "cpus": cpus,
            "cores": host["cores"], "utc": datetime.now(timezone.utc).isoformat(), "checks": {}}
    pin(cpus)
    try:
        with ProcessPoolExecutor(max_workers=len(cpus), mp_context=multiprocessing.get_context("spawn"),
                                 initializer=pin, initargs=(cpus,)) as pool:
            for stage, seed in SEEDS.items():
                data[stage], data["checks"][stage] = cpu_cases(pool, cpus, seed)
            # 小网络的耗时主要在 CPU 派发。0 号核常要处理系统中断，主线程停在上面会整段变慢。
            busy = next((c["cpus"] for c in host["cores"] if 0 in c["cpus"]), [])
            pin([i for i in cpus if i not in busy] or cpus)
            data["gpu"], extra = gpu_samples(device, pool)
            for stage, (times, checks) in extra.items():
                data[stage].update(times)
                data["checks"][stage].update(checks)
    finally:
        pin(host["affinity"])
    validate(data)
    return data


def check_cpus(cpus):
    if (not isinstance(cpus, list) or not 1 <= len(cpus) <= 61
            or any(type(i) is not int or not 0 <= i < 64 for i in cpus) or len(set(cpus)) != len(cpus)):
        raise ValueError("需要 1 至 61 个不同的 Windows 逻辑处理器编号")


def finite(x):
    return type(x) in (int, float) and math.isfinite(x)


def matches(a, b):
    if isinstance(a, str):
        return a == b
    return len(a) == len(b) and all(math.isclose(x, y, rel_tol=0.02, abs_tol=0.0002) for x, y in zip(a, b))


def validate(data):
    if not isinstance(data, dict) or data.get("version") != VERSION:
        raise ValueError("围棋采样版本不符")
    check_cpus(data.get("cpus"))
    for field in ("source", "python", "cpu", "os", "utc"):
        if not isinstance(data.get(field), str) or not data[field].strip():
            raise ValueError(f"缺少 {field}")
    info = data.get("gpu")
    if not isinstance(info, dict) or info.get("status") not in ("ok", "unavailable"):
        raise ValueError("缺少 GPU 状态")
    enabled = info["status"] == "ok"
    if enabled:
        if not all(info.get(k) for k in ("torch", "cuda", "driver", "name", "total_mib", "peak_mib")):
            raise ValueError("GPU 样本缺少运行环境")
    elif not info.get("reason"):
        raise ValueError("缺少无法完成 GPU 测量的原因")
    keys = set(CPU + GPU if enabled else CPU)
    if not isinstance(data.get("checks"), dict):
        raise ValueError("缺少输出校验值")
    for stage in SEEDS:
        times, checks = data.get(stage), data["checks"].get(stage)
        if any(not isinstance(d, dict) or d.keys() != keys for d in (times, checks)):
            raise ValueError(f"{stage} 工作负载不完整")
        for k, seq in times.items():
            if not isinstance(seq, list) or len(seq) != ROUNDS or not all(finite(t) and t > 0 for t in seq):
                raise ValueError(f"{stage} {k} 需要 {ROUNDS} 次有效计时")
            val = checks[k]
            if k in CPU:
                if not isinstance(val, str) or len(val) != 64 or any(c not in "0123456789abcdef" for c in val):
                    raise ValueError(f"{k} 输出摘要不完整")
            elif not isinstance(val, list) or len(val) != 5 or not all(map(finite, val)) or val[1] <= 0:
                raise ValueError(f"{k} 输出校验值无效")
    if any(data["checks"]["calibration"][k] == data["checks"]["validation"][k] for k in CPU):
        raise ValueError("围棋校准与验证局面不能相同")


def compare(reference, local):
    """逐项返回参考机秒数中位数 / 本机秒数中位数。缺 GPU 时仅返回 CPU 项。"""
    validate(reference)
    validate(local)
    if any(reference[k] != local[k] for k in ("source", "python")):
        raise ValueError("探针或 Python 版本不一致")
    rates = {}
    for stage in SEEDS:
        rates[stage] = {}
        for k in reference[stage]:
            if k not in local[stage]:
                continue
            if not matches(reference["checks"][stage][k], local["checks"][stage][k]):
                raise ValueError(f"{stage} {k} 的计算结果与参考机不符")
            r = statistics.median(reference[stage][k]) / statistics.median(local[stage][k])
            if not math.isfinite(r) or r <= 0:
                raise ValueError("计时倍率无效")
            rates[stage][k] = r
    return rates


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cpus", required=True, help="本轮被测核组，如 0-15，单线程使用首项")
    parser.add_argument("--device", type=int, default=0, help="可见 CUDA 设备号，默认 0")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    try:
        if args.out.exists():
            raise ValueError("请为新样本指定未使用的文件名")
        data = sample(cpu_ids(args.cpus), args.device)
        args.out.parent.mkdir(parents=True, exist_ok=True)
        with args.out.open("x", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, allow_nan=False, indent=2)
            f.write("\n")
        if data["gpu"]["status"] != "ok":
            print("仅完成 CPU 采样，缺少 GPU 与混合对照。", data["gpu"]["reason"], file=sys.stderr)
        print(f"已保存 {args.out}")
    except (OSError, ValueError, RuntimeError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
