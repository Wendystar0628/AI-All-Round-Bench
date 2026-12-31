"""整机相邻对照的单例适配器。调度、重试及计分由外层负责。"""
import importlib.util
import math
import os
import time

from measurement import digest, read
import qemu_grade as qemu
from scoring import VERSIONS, check


def _check_serial(trace, serial, valid):
    """原始串口仅含客体输出。错误帧也须能在原文定位，允许最后一次接收中断。"""
    replies, commands = qemu.script(trace["rounds"])
    events = trace["events"]
    check(len(events) <= len(replies) + len(commands), "串口事件数异常")
    lines = iter(serial.split(b"\n")[:-1])
    first = True
    last = trace["process"]["started_ns"]
    for index, event in enumerate(events):
        k, tx = divmod(index, 2)
        check(type(event["ns"]) is int and last <= event["ns"] <= trace["process"]["ended_ns"],
              "事件时间超出实例范围")
        last = event["ns"]
        if tx:
            check(event["direction"] == "tx" and event["line"] == commands[k], "串口指令不符")
            continue
        line = next(lines, None)
        if first:
            while line is not None and not line.startswith(b"@"):
                line = next(lines, None)
            first = False
        check(line is not None and event["direction"] == "rx" and event["expected"] == replies[k]
              and event["line"] == line[:256].decode("ascii", "backslashreplace"), "串口原文与轨迹不符")
        if valid or index + 1 < len(events):
            check(line == replies[k].encode("ascii"), "串口挑战或结果不符")
    if valid:
        check(serial.endswith(b"\n") and next(lines, None) is None, "串口末尾有多余输出")


def _replay(case, trace, serial, row, cpus, limit, tick, page, inputs):
    proc = trace["process"]
    valid = row["status"] == "valid"
    check(row["status"] in ("valid", "invalid") and "error" not in trace, "整机实例未结案")
    check(proc["limits"] == dict(cpus=cpus, cpu_max="800000 100000", memory_bytes=qemu.LIMIT,
                                 swap_max=0, timeout_ns=limit)
          and proc["populated"] == 0 and proc["swap_peak"] in (0, None), "资源限额或退出状态不符")
    check(proc["warm"] == {k: path.stat().st_size for k, path in inputs.items()}
          and all(proc["preheated"][k]["bytes"] > 0 and proc["preheated"][k]["files"] > 0
                  for k in ("system", "artifact")), "预热记录不符")
    check(all(type(proc[k]) is int for k in ("started_ns", "ended_ns", "elapsed_ns",
                                             "tree_exit_ns", "peak_bytes", "returncode"))
          and proc["started_ns"] <= proc["tree_exit_ns"] <= proc["ended_ns"]
          and proc["ended_ns"] - proc["started_ns"] == proc["elapsed_ns"] == row["elapsed_ns"]
          and row["elapsed_ns"] > 0 and proc["peak_bytes"] >= 0, "整机进程原始计量不符")
    _check_serial(trace, serial, valid)
    timeout = proc["timed_out"] or proc["elapsed_ns"] > limit
    oom = proc["oom"] or proc["peak_bytes"] > qemu.LIMIT
    if valid:
        check(not (timeout or oom or proc["returncode"] or trace.get("failure")), "无效的成功记录")
        measured = qemu.case_metrics(trace, tick, page)
        check(all(row[k] == value for k, value in measured.items()), "实例原始量不能复现")
    else:
        failure = trace["failure"]
        check(failure and row["reason"] == case["id"] + " " + failure, "实例失败原因不符")
        if timeout:
            check(failure == "实例实际墙钟超限", "超时证据不符")
        elif oom:
            check(failure == "资源组 OOM 或峰值超限", "超限证据不符")
        else:
            check(failure not in ("实例实际墙钟超限", "资源组 OOM 或峰值超限"), "缺失超限证据")
            if failure.startswith("退出码 "):
                check(proc["returncode"] and failure == f"退出码 {proc['returncode']}", "退出码不符")


def prepare(stage, *, out, kit, cases, cpus, settings, params):
    """构造同机、同题、独立资源组的两种角色。两者各有完整的单例时限。"""
    data = qemu.manifest(cases)
    selected = {c["id"]: c for c in data["cases"] if c["group"] == stage}
    check(selected and params.get("instances", {}).keys() == selected.keys()
          and all(params.get(k) == v for k, v in VERSIONS.items())
          and all(item.get("source") == "baseline" for item in params["instances"].values()),
          "整机参数与场次、版本或原版来源不符")
    limits = qemu._limits(list(selected.values()), settings, True)
    outputs = {"reference": kit/"baseline", "candidate": out}
    files = {key: kit/"guest"/key for key in qemu.FIRMWARE}
    versions = read(cases/"versions.json")
    for key, path in files.items():
        qemu.verified(path, versions[key])
    guest_file = kit/"public"/"guest.py"
    spec = importlib.util.spec_from_file_location("kit_guest", guest_file)
    guest = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(guest)
    tick = max(1, math.ceil(time.clock_getres(time.CLOCK_MONOTONIC_RAW)*1e9))
    page = os.sysconf("SC_PAGE_SIZE")
    # 临测不改变冻结参数。静态输入与产物指纹也须随原始计量进入恢复记录。
    def sources():
        return {"manifest": digest(cases/"manifest.json"), "versions": digest(cases/"versions.json"),
                "guest": digest(guest_file)}

    origin = sources()
    artifacts = {role: digest(path) for role, path in outputs.items()}

    def fields(role):
        return dict(role=role, stage=stage, task="qemu", cpus=cpus, tick_ns=tick, page_bytes=page)

    def paths(ident, role):
        check(ident in selected and role in outputs, "实例或角色不符")
        target = outputs[role]
        check((target/qemu.ENTRY).is_file() and os.access(target/qemu.ENTRY, os.X_OK), "整机产物入口无效")
        return selected[ident], target

    def evidence(ident, role, folder):
        trace, serial = folder/(ident+".json"), folder/(ident+".serial")
        check(all(path.is_file() and not path.is_symlink() for path in (trace, serial)), "原始轨迹缺失")
        return dict(suite=data["suite"], artifact=artifacts[role], inputs=origin.copy(),
                    trace=digest(trace), serial=digest(serial))

    def run(ident, role, folder):
        case, target = paths(ident, role)
        check(not any(folder.iterdir()), "每次测量须使用空目录")
        row = qemu._instance(case, folder, out=target, files=files, cases=cases, cpus=cpus,
                             guest=guest, tick=tick, page=page, limit=limits[ident])
        row.update(fields(role))
        if row["status"] != "pending":
            row["live_qemu"] = evidence(ident, role, folder)
        return row

    def verify(ident, role, folder, row):
        try:
            case, target = paths(ident, role)
            limit = limits[ident]
            check(row["id"] == ident and row["trace"] == ident+".json" and row["timeout_ns"] == limit
                  and all(row[k] == v for k, v in {**VERSIONS, **fields(role)}.items()),
                  "实例、角色、版本或时限不符")
            check(row["live_qemu"] == evidence(ident, role, folder)
                  and digest(target) == artifacts[role] and sources() == origin, "临测证据、工件或输入已变化")
            trace = read(folder/row["trace"])
            check(case.items() <= trace.items() and trace["serial"] == ident+".serial"
                  and trace["timeout_ns"] == limit and trace["argv"] == guest.command(
                      "/out/"+qemu.ENTRY, "/input", "/input/work.raw", case["cpus"]),
                  "整机命令、工作盘或轮次记录不符")
            disk = qemu.verified(cases/case["disk"], case["disk_sha256"])
            for key, path in files.items():
                qemu.verified(path, versions[key])
            _replay(case, trace, (folder/trace["serial"]).read_bytes(), row, cpus, limit,
                    tick, page, {**files, "work.raw": disk})
        except (KeyError, TypeError, IndexError, OSError, ValueError, AttributeError, ArithmeticError) as exc:
            raise ValueError(f"{ident} {role} 证据核对失败：{exc}") from exc

    return run, verify
