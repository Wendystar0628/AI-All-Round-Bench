"""从 limits.json 读取配额，启动一棵受限的 Windows 原生进程树。"""

import argparse
from contextlib import ExitStack
import ctypes as C
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys


CREATE_SUSPENDED = 0x00000004
JOB_OBJECT_LIMIT_AFFINITY = 0x10
JOB_OBJECT_LIMIT_SUBSET_AFFINITY = 0x4000
JOB_OBJECT_LIMIT_JOB_MEMORY = 0x200
JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000
JobObjectExtendedLimitInformation = 9
JobObjectCpuRateControlInformation = 15
CPU_HARD_CAP = 0x1 | 0x4  # JOB_OBJECT_CPU_RATE_CONTROL_ENABLE | HARD_CAP


class CpuRate(C.Structure):
    _fields_ = [("flags", C.c_uint32), ("rate", C.c_uint32)]


class Limits(C.Structure):
    """Windows x64 JOBOBJECT_EXTENDED_LIMIT_INFORMATION。"""
    _fields_ = [
        ("time_limits", C.c_int64 * 2), ("flags", C.c_uint32),
        ("working_set", C.c_size_t * 2), ("active_process_limit", C.c_uint32),
        ("affinity", C.c_size_t), ("priority", C.c_uint32), ("scheduling", C.c_uint32),
        ("io_counters", C.c_uint64 * 6), ("process_memory", C.c_size_t),
        ("job_memory", C.c_size_t), ("peak_process", C.c_size_t), ("peak_job", C.c_size_t),
    ]


def read_record(path):
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(data, dict) or not {"task", "cpus", "memory_mib"} <= data.keys():
        raise ValueError("限额文件必须包含 task、cpus 和 memory_mib")
    task, cpus, memory = data["task"], data["cpus"], data["memory_mib"]
    if not isinstance(task, str) or not task.strip() or not task.isprintable():
        raise ValueError("task 应为非空任务键")
    if (not isinstance(cpus, list) or not cpus
            or any(type(n) is not int or not 0 <= n < 64 for n in cpus)
            or len(cpus) != len(set(cpus))):
        raise ValueError("cpus 应为不重复的逻辑处理器编号列表，范围 0–63")
    if memory is not None and (type(memory) is not int or not 0 < memory < 2**44):
        raise ValueError("memory_mib 应为正整数或 null，字节数须在 64 位范围内")
    rate = data.get("cpu_rate")
    if rate is not None and (type(rate) is not int or not 1 <= rate <= 10000):
        raise ValueError("cpu_rate 应为 1 至 10000 的整机份额整数或 null")
    device = data.get("cuda_visible_devices")
    if device is not None:
        if (type(device) not in (str, int) or not str(device).isascii()
                or not str(device).isdecimal() or str(int(device)) != str(device)):
            raise ValueError("cuda_visible_devices 仅支持一个非负 CUDA 卡号或 null")
        device = str(device)
    return task, cpus, memory, rate, device


def kernel():
    if (sys.platform != "win32" or C.sizeof(C.c_void_p) != 8
            or platform.machine().upper() not in ("AMD64", "X86_64")):
        raise RuntimeError("需要 Windows x64 和 64 位 Python")
    k = C.WinDLL("kernel32", use_last_error=True)
    handle, dword, mask = C.c_void_p, C.c_uint32, C.POINTER(C.c_size_t)
    k.GetActiveProcessorGroupCount.restype = C.c_ushort
    if k.GetActiveProcessorGroupCount() != 1:
        raise RuntimeError("只支持单处理器组，无法安全映射本机编号")
    k.GetActiveProcessorCount.argtypes = [C.c_ushort]
    k.GetActiveProcessorCount.restype = dword
    k.GetProcessAffinityMask.argtypes = [handle, mask, mask]
    k.IsProcessInJob.argtypes = [handle, handle, C.POINTER(C.c_int)]
    k.CreateJobObjectW.argtypes = [handle, C.c_wchar_p]
    k.CreateJobObjectW.restype = handle
    k.SetInformationJobObject.argtypes = [handle, dword, C.c_void_p, dword]
    k.QueryInformationJobObject.argtypes = [handle, dword, C.c_void_p, dword, handle]
    k.AssignProcessToJobObject.argtypes = [handle, handle]
    k.ResumeThread.argtypes = [handle]
    k.ResumeThread.restype = dword
    return k


def check(result):
    if not result:
        raise C.WinError(C.get_last_error())
    return result


def affinity(k, process=-1):
    current, system = C.c_size_t(), C.c_size_t()
    check(k.GetProcessAffinityMask(process, C.byref(current), C.byref(system)))
    return current.value


def query_limits(k, job=None):
    actual = Limits()
    check(k.QueryInformationJobObject(job, JobObjectExtendedLimitInformation,
                                     C.byref(actual), C.sizeof(actual), None))
    return actual


def system_threads(k):
    """整机分母不随当前进程或父 Job 的亲和性缩小。"""
    return check(k.GetActiveProcessorCount(0xFFFF))


def query_rate(k, job=None):
    actual = CpuRate()
    check(k.QueryInformationJobObject(job, JobObjectCpuRateControlInformation,
                                     C.byref(actual), C.sizeof(actual), None))
    return actual


def set_rate(k, job, rate, threads):
    count = system_threads(k)
    if rate * count > 10000 * threads:
        raise ValueError(f"cpu_rate 超出 {threads}/{count} 整机份额，请按整机逻辑处理器数折算")
    # 存在限制时子配额会相对于父配额计算，不能按整机份额解释。
    nested = C.c_int()
    check(k.IsProcessInJob(-1, None, C.byref(nested)))
    if nested.value and query_rate(k).flags & 1:
        raise RuntimeError("外层 Job 已控制 CPU 份额，请换用无上层限速的启动环境")
    target = CpuRate(CPU_HARD_CAP, rate)
    check(k.SetInformationJobObject(job, JobObjectCpuRateControlInformation,
                                    C.byref(target), C.sizeof(target)))
    actual = query_rate(k, job)
    if actual.flags != CPU_HARD_CAP or actual.rate != rate:
        raise RuntimeError("Windows Job 的实际 CPU 份额与记录不符")


def create_suspended(exe, command, device=None):
    """只向新进程传递标准流，保留主线程句柄以便核验后启动。"""
    import _winapi as win

    with ExitStack() as stack:
        info = subprocess.STARTUPINFO()
        this = win.GetCurrentProcess()
        streams = []
        for index in (win.STD_INPUT_HANDLE, win.STD_OUTPUT_HANDLE, win.STD_ERROR_HANDLE):
            handle = win.GetStdHandle(index)
            if handle:
                handle = win.DuplicateHandle(this, handle, this, 0, True, win.DUPLICATE_SAME_ACCESS)
                stack.callback(win.CloseHandle, handle)
            streams.append(handle)
        info.dwFlags = win.STARTF_USESTDHANDLES
        info.hStdInput, info.hStdOutput, info.hStdError = streams
        handles = [h for h in streams if h and (h & 3 != 3 or win.GetFileType(h) != win.FILE_TYPE_CHAR)]
        if handles:
            info.lpAttributeList = {"handle_list": handles}
        env = None if device is None else dict(os.environ, CUDA_VISIBLE_DEVICES=device)
        return win.CreateProcess(exe, subprocess.list2cmdline(command), None, None,
                                 bool(handles), CREATE_SUSPENDED, env, None, info)


def run(record, command):
    task, cpus, memory, rate, device = read_record(record)
    k = kernel()
    import _winapi as win

    exe = shutil.which(command[0])
    if not exe or Path(exe).suffix.lower() != ".exe":
        raise ValueError("请指定可找到的 Windows .exe 程序，脚本需显式指定解释器")
    if Path(exe).name.lower() == "wsl.exe":
        raise ValueError("Windows Job 无法约束 WSL 内的进程，请另行配置 Linux 资源")

    cfg = Limits()
    # 允许探针的每个工作进程选用分配集合中的单核，仍不得突破整组掩码。
    cfg.flags = JOB_OBJECT_LIMIT_AFFINITY | JOB_OBJECT_LIMIT_SUBSET_AFFINITY | JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    cfg.affinity = sum(1 << n for n in cpus)
    if cfg.affinity & ~affinity(k):
        raise ValueError("当前进程无法使用记录中的全部 CPU，请重新规划")
    if memory is not None:
        cfg.flags |= JOB_OBJECT_LIMIT_JOB_MEMORY
        cfg.job_memory = memory << 20

    with ExitStack() as stack:
        job = check(k.CreateJobObjectW(None, None))
        stack.callback(win.CloseHandle, job)
        check(k.SetInformationJobObject(job, JobObjectExtendedLimitInformation,
                                        C.byref(cfg), C.sizeof(cfg)))
        actual = query_limits(k, job)
        if (actual.flags & cfg.flags != cfg.flags or actual.affinity != cfg.affinity
                or actual.job_memory != cfg.job_memory):
            raise RuntimeError("Windows Job 的实际资源限制与记录不符")

        if rate is not None:
            set_rate(k, job, rate, len(cpus))
        process, thread, pid, _ = create_suspended(exe, command, device)
        stack.callback(win.CloseHandle, process)
        stack.callback(win.CloseHandle, thread)
        try:
            check(k.AssignProcessToJobObject(job, process))
        except BaseException:
            # 分配失败时，关闭 Job 无法回收尚未加入的挂起进程。
            win.TerminateProcess(process, 1)
            raise
        if affinity(k, process) != cfg.affinity:
            raise RuntimeError("挂起进程的实际 CPU 集与记录不符")
        if rate is not None:
            actual_rate = query_rate(k, job)
            if actual_rate.flags != CPU_HARD_CAP or actual_rate.rate != rate:
                raise RuntimeError("进程加入后 CPU 份额与记录不符")
        print(f"[limit] task={task} pid={pid} cpus={cpus} mask={actual.affinity:#x} "
              f"memory_mib={memory if memory is not None else 'null'} "
              f"cpu_rate={rate or 'null'} cuda_visible_devices={device or 'inherit'}",
              file=sys.stderr, flush=True)
        if k.ResumeThread(thread) != 1:
            raise RuntimeError("无法正常恢复主线程")
        # 短等待让 Python 有机会响应 Ctrl+C，不设置作答时限。
        while win.WaitForSingleObject(process, 250) == win.WAIT_TIMEOUT:
            pass
        return C.c_int32(win.GetExitCodeProcess(process)).value


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--record", type=Path, required=True)
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    if len(args.command) < 2 or args.command[0] != "--":
        parser.error("请在 -- 后指定可执行程序及参数")
    try:
        return run(args.record, args.command[1:])
    except (OSError, ValueError, RuntimeError) as exc:
        parser.error(str(exc))
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    sys.exit(main())
