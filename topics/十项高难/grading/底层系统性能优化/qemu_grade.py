"""整机模拟。一个启动实例只结算一次，八轮压力任务必须连续完成。"""
import hashlib
import importlib.util
import json
import math
import os
from pathlib import Path
import re
import select
import shutil
import time

from scoring import VERSIONS, check


CASES = "G1 G2 G3 G4 P1 P2 C1 C2 C3 M1 M2 S1 S2".split()
FIRMWARE = ("fw_dynamic.bin", "Image", "initramfs.cpio.gz")
RAM = 2 << 30
LIMIT = 4 << 30
STAGE_NS = 120_000_000_000
ENTRY = "bin/qemu-system-riscv64"


def manifest(cases):
    data = json.loads((cases / "manifest.json").read_text(encoding="utf8"))
    suite, rows = data["suite"], data["cases"]
    names = [row["id"] for row in rows]
    if suite == "diagnostic":
        check(names and len(set(names)) == len(names) and set(names) <= set(CASES), "诊断实例无效")
    elif suite == "smoke":
        check(names == ["C1", "P2", "S1", "S2"], "快验工作盘不完整")
    else:
        check(suite in ("official", "development", "holdout") and names == CASES,
              "场次、实例数或次序有误")
    seen = set()
    stress = None
    for case in rows:
        name = case["id"]
        check(case["group"] == name[0] and case["cpus"] == (4 if name[0] in "PS" else 1),
              f"{name} 分组或 vCPU 不符")
        is_stress = case["group"] == "S"
        check(case["disk"] == ("S.raw" if is_stress else name + ".raw")
              and re.fullmatch("[0-9a-f]{64}", case["disk_sha256"]),
              f"{name} 工作盘记录有误")
        check(len(case["rounds"]) == (8 if is_stress else 1), f"{name} 轮次不符")
        if is_stress and stress:
            check(case["disk_sha256"] == stress["disk_sha256"] and case["variant"] == stress["variant"],
                  "压力场须使用同一工作盘和同一程序变体")
            check(case["rounds"][:4] == stress["rounds"][:4], "压力场前四轮必须一致")
            check(all(a["sha256"] != b["sha256"] for a, b in
                      zip(case["rounds"][4:], stress["rounds"][4:], strict=True)),
                  "压力场后四轮缺少独立结果")
        for i, item in enumerate(case["rounds"]):
            if is_stress and stress and i < 4:
                continue  # 已核对与首例逐轮相同，只有这四次允许复用挑战
            nonce = item["nonce"]
            check(nonce not in seen and re.fullmatch("[0-9a-f]{32}", nonce)
                  and re.fullmatch("[0-9a-f]{64}", item["sha256"]), f"{name} 重复或无效挑战")
            seen.add(nonce)
        if is_stress:
            stress = case
    return data


def stages(cases):
    return tuple(dict.fromkeys(row["group"] for row in manifest(cases)["cases"]))


def verified(path, expected):
    with path.open("rb") as stream:
        actual = hashlib.file_digest(stream, "sha256").hexdigest()
    check(expected == actual, f"{path.name} 与制卷记录不符")
    return path


def sample(proc, label, clock):
    """Quick cgroup snapshots at the protocol boundaries, never used instead of memory.peak."""
    cg = proc.cgroup
    counts = dict(line.split() for line in (cg/"memory.stat").read_text().splitlines())
    return dict(phase=label, ns=clock(), anon=int(counts["anon"]), file=int(counts["file"]),
                current=int((cg/"memory.current").read_text()))


class ProtocolError(Exception):
    """Proven protocol mismatch. The runner stops the group and attaches its final counters."""


def script(rounds):
    incoming = ["@READY 1"]
    outgoing = []
    for i, item in enumerate(rounds, 1):
        token = f"{i} {item['nonce']}"
        outgoing.append(f"@RUN {token}")
        incoming.append(f"@STEP {token} 0 {item['sha256']}")
    outgoing.append("@STOP")
    incoming.append(f"@DONE {len(rounds)}")
    return incoming, outgoing


def exchange(proc, trace, raw):
    """Reader is unbuffered. Each received LF is stamped before logging or checking it."""
    from runner import raw_ns
    incoming, outgoing = script(trace["rounds"])
    events, memory = trace["events"], trace["residency"]
    index = 0
    partial = b""
    sample_work = False
    while True:
        # On long rounds also observe anon memory between challenge and result.
        if sample_work and not select.select([proc.stdout], [], [], .005)[0]:
            memory.append(sample(proc, "working", raw_ns))
            sample_work = False
        block = proc.stdout.read(65536)
        ns = raw_ns()
        if not block:
            if index != len(incoming):
                raise ProtocolError(f"串口提前结束，缺少 {incoming[index]}")
            return
        raw.write(block)
        if raw.tell() > 8 << 20:
            raise RuntimeError("串口原始日志过大，须复核并扩大留存容量")
        partial += block
        if index == len(incoming):
            raise ProtocolError("@DONE 后有多余输出")
        # Only pre-READY boot logs may contain arbitrary lines. A response or
        # even a partial next frame already queued before our write is premature.
        while b"\n" in partial:
            line, _, partial = partial.partition(b"\n")
            if not index and not line.startswith(b"@"):
                continue
            expected = incoming[index]
            events.append(dict(direction="rx", ns=ns, expected=expected,
                               line=line[:256].decode("ascii", "backslashreplace")))
            if line != expected.encode():
                raise ProtocolError(f"串口第 {index+1} 帧不符，期望 {expected}")
            if partial:
                raise ProtocolError(f"串口第 {index+1} 帧后提前或多余输出")
            if index < len(outgoing):
                if index == 0 or index == len(outgoing)-1:
                    memory.append(sample(proc, "ready" if index == 0 else "before_stop", raw_ns))
                message = outgoing[index]
                buf = (message + "\n").encode()
                try:
                    sent = raw_ns()
                    if proc.stdin.write(buf) != len(buf):
                        raise ProtocolError("串口命令未完整发送")
                except BrokenPipeError as exc:
                    raise ProtocolError("提前关闭输入") from exc
                events.append(dict(direction="tx", ns=sent, line=message))
                sample_work = index == 0
            index += 1
        if index and partial and not (incoming[index] + "\n").encode().startswith(partial):
            raise ProtocolError(f"串口第 {index+1} 帧前缀不符")


def work_cost(rounds_ns, reference_ns):
    """工作段 J。单轮直接用间隔，多轮按冻结的各轮原版中位数归一。"""
    check(rounds_ns and len(rounds_ns) == len(reference_ns)
          and all(type(x) in (float, int) and math.isfinite(x) and x > 0
                  for x in (*rounds_ns, *reference_ns)), "工作段计时或原版参照有误")
    if len(rounds_ns) == 1:
        return rounds_ns[0]
    return math.sqrt(math.fsum(reference_ns) * math.fsum(
        e * e / r for e, r in zip(rounds_ns, reference_ns, strict=True)))


def case_metrics(trace, tick_ns, page_bytes):
    """Replay from the external timestamps. @DONE is checked, never counted as a work round."""
    stats = trace["process"]
    start, end = stats["started_ns"], stats["ended_ns"]
    expected, commands = script(trace["rounds"])
    events = trace["events"]
    check([e["line"] for e in events[::2]] == expected and
          [e["line"] for e in events[1::2]] == commands, "协议证据不完整")
    stamps = [e["ns"] for e in events]
    check(all(type(t) is int for t in (start, end, *stamps))
          and [start, *stamps, end] == sorted([start, *stamps, end]), "时钟顺序矛盾")
    ready, *steps, done = stamps[::2]
    intervals = [b-a for a, b in zip([ready]+steps[:-1], steps, strict=True)]
    boot, shutdown = ready-start, end-steps[-1]
    elapsed = end-start
    check(steps[-1] < done and min(boot, *intervals, shutdown) > 0
          and boot + sum(intervals) + shutdown == elapsed == stats["elapsed_ns"], "整机计时矛盾")
    check(stats["populated"] == 0 and not stats["swap_peak"]
          and stats["limits"]["memory_bytes"] == LIMIT and stats["limits"]["swap_max"] == 0,
          "资源控制异常")
    extra = stats["peak_bytes"] - RAM
    check(extra > 0, "峰值不大于 2 GiB 扣除量")
    snapshots = trace["residency"]
    check({s["phase"] for s in snapshots} >= {"ready", "before_stop"}
          and all(s["anon"] >= RAM and s["current"] >= RAM for s in snapshots),
          "2 GiB 匿名内存驻留需要复核")
    peak_round = intervals.index(max(intervals))
    row = dict(id=trace["id"], elapsed_ns=elapsed, boot_ns=boot, rounds_ns=intervals,
               shutdown_ns=shutdown, extra_bytes=extra, worst_round=peak_round+1,
               neighbors_ns=intervals[max(0, peak_round-1):peak_round+2])
    for sign, side in ((0, "samples"), (-1, "lower"), (1, "upper")):
        # time 只记录全程 W。工作成本 J 由计分程序用相同的原版逐轮参照重建。
        shift = sign * 2 * tick_ns
        row[side] = dict(time=elapsed+shift, peak=extra+sign*page_bytes)
    return row


def stage_metrics(rows):
    """场级开发诊断。按每个实例的全程、工作段和峰值独立换算。"""
    result = {}
    for side in ("samples", "lower", "upper"):
        result[side] = dict(time=[r[side]["time"] for r in rows],
                            peak=max(r[side]["peak"] for r in rows))
    result["peak_case"] = max(rows, key=lambda r: r["extra_bytes"])["id"]
    result["slowest_case"] = max(rows, key=lambda r: r["elapsed_ns"])["id"]
    return result


def _limits(selected, calibration, allow_partial):
    limits = calibration.get("limits_ns")
    if limits is None and not allow_partial:
        return None  # 标定开发用 120 秒累计预算，不在不同观测间复用实例。
    check(isinstance(limits, dict) and set(limits) == {c["id"] for c in selected}
          and all(type(n) is int and n > 0 for n in limits.values())
          and sum(limits.values()) <= STAGE_NS, "须完整预分配场内各实例的正整数时限")
    if "S1" in limits and "S2" in limits:
        check(limits["S1"] == limits["S2"], "压力场两例时限必须相同")
    return limits


def _instance(case, folder, *, out, files, cases, cpus, guest, tick, page, limit):
    from runner import run
    from measurement import save
    name = case["id"]
    argv = guest.command("/out/"+ENTRY, "/input", "/input/work.raw", case["cpus"])
    trace = dict(case, argv=argv, timeout_ns=limit, events=[], residency=[], serial=name+".serial")
    row = dict(**VERSIONS, id=name, trace=name+".json", timeout_ns=limit)
    try:
        disk = verified(cases/case["disk"], case["disk_sha256"])
        failure = None
        with (folder/trace["serial"]).open("xb") as raw:
            try:
                proc = run(out, argv, inputs={**files, "work.raw": disk}, memory_bytes=LIMIT,
                           timeout_ns=limit, cpus=cpus, interact=lambda p: exchange(p, trace, raw))
                stats = proc.as_dict()
            except ProtocolError as exc:
                stats = exc.stats
                failure = str(exc)
        trace["process"] = stats
        row["elapsed_ns"] = stats["elapsed_ns"]
        check(type(row["elapsed_ns"]) is int and row["elapsed_ns"] > 0
              and stats["ended_ns"] - stats["started_ns"] == row["elapsed_ns"]
              and stats["limits"]["timeout_ns"] == limit and stats["limits"]["cpus"] == cpus
              and stats["limits"]["cpu_max"] == "800000 100000"
              and stats["limits"]["memory_bytes"] == LIMIT and stats["limits"]["swap_max"] == 0
              and not stats["populated"] and not stats["swap_peak"], "资源控制或进程计时异常")
        if stats["timed_out"] or row["elapsed_ns"] > limit:
            failure = "实例实际墙钟超限"
        elif stats["oom"] or stats["peak_bytes"] > LIMIT:
            failure = "资源组 OOM 或峰值超限"
        elif stats["returncode"] and not failure:
            failure = f"退出码 {stats['returncode']}"
        if failure:
            trace["failure"] = failure
            return dict(row, status="invalid", reason=f"{name} {failure}")
        row.update(case_metrics(trace, tick, page))
        return dict(row, status="valid")
    except Exception as exc:
        if hasattr(exc, "stats"):
            trace["process"] = exc.stats
        trace["error"] = f"{type(exc).__name__}: {exc}"
        return dict(row, status="pending", reason=f"{name} {trace['error']}")
    finally:
        save(folder/row["trace"], trace)


def _settle(work, case, action, limit):
    """原始证据和回执按实例保存。恢复后仍按场级路径提供完整轨迹供独立复核。"""
    from measurement import checkpoint, read
    name = case["id"]
    directory = work.parent/"instances"/name
    row = checkpoint(directory, action)
    if row["status"] == "pending":
        return dict(row, id=name, timeout_ns=limit)
    check(all(row.get(k) == v for k, v in VERSIONS.items())
          and row["status"] in ("valid", "invalid") and row["id"] == name
          and row["timeout_ns"] == limit and row["trace"] == name+".json", "实例检查点不符")
    source = directory/row["attempt"]
    evidence = read(source/row["trace"])
    check(case.items() <= evidence.items() and evidence["serial"] == name+".serial"
          and evidence["timeout_ns"] == limit and evidence["process"]["elapsed_ns"] == row["elapsed_ns"]
          and bool(evidence.get("failure")) == (row["status"] == "invalid"),
          "恢复记录与本次工作盘、挑战、实例限额或原始计量不符")
    for filename in (row["trace"], evidence["serial"]):
        shutil.copyfile(source/filename, work/filename)
    return row


def measure(stage, *, out, kit, cases, work, cpus, calibration, allow_partial=False):
    """正式测量逐实例结案。故障保留其他结果，下一次只重做未结案的完整启动。"""
    data = manifest(cases)
    selected = [c for c in data["cases"] if c["group"] == stage]
    check(selected, "本卷缺少该场次")
    limits = _limits(selected, calibration or {}, allow_partial)
    if not (out / ENTRY).is_file() or not os.access(out / ENTRY, os.X_OK):
        return dict(status="invalid_task", reason=f"缺少可执行入口 {ENTRY}")
    versions = json.loads((cases/"versions.json").read_text(encoding="utf8"))
    files = {key: verified(kit/"guest"/key, versions[key]) for key in FIRMWARE}
    spec = importlib.util.spec_from_file_location("kit_guest", kit/"public"/"guest.py")
    guest = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(guest)
    tick = max(1, math.ceil(time.clock_getres(time.CLOCK_MONOTONIC_RAW)*1e9))
    page = os.sysconf("SC_PAGE_SIZE")
    rows = []
    result = dict(**VERSIONS, task="qemu", stage=stage, suite=data["suite"], elapsed_ns=0, cases=rows,
                  tick_ns=tick, page_bytes=page)
    for case in selected:
        name = case["id"]
        limit = limits[name] if limits else STAGE_NS - result["elapsed_ns"]
        if limit <= 0:
            return dict(result, status="invalid", reason=f"{name} 无剩余时间")

        def action(folder):
            return _instance(case, folder, out=out, files=files, cases=cases, cpus=cpus,
                             guest=guest, tick=tick, page=page, limit=limit)

        try:
            row = _settle(work, case, action, limit) if allow_partial else action(work)
        except Exception as exc:
            row = dict(id=name, status="pending", timeout_ns=limit,
                       reason=f"{name} {type(exc).__name__}: {exc}")
        rows.append(row)
        result["elapsed_ns"] += row.get("elapsed_ns", 0)
        if row["status"] != "valid" and not allow_partial:
            return dict(result, status=row["status"], reason=row["reason"])

    for status, verdict in (("pending", "pending"), ("invalid", "partial")):
        reasons = [row["reason"] for row in rows if row["status"] == status]
        if reasons:
            return dict(result, status=verdict, reason="。".join(reasons))
    return dict(result, status="valid", **stage_metrics(rows))
