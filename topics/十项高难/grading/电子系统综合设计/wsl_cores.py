"""Bind the guest CPUs used by this judge to distinct Windows cores."""
from contextlib import ExitStack, contextmanager
import ctypes as C
from ctypes import wintypes as W
import subprocess

import psutil


CPUS = range(0, 28, 2)
K = C.WinDLL('kernel32', use_last_error=True)
K.OpenThread.argtypes = [W.DWORD, W.BOOL, W.DWORD]
K.OpenThread.restype = W.HANDLE
K.GetProcessIdOfThread.argtypes = [W.HANDLE]
K.GetProcessIdOfThread.restype = W.DWORD
K.GetThreadTimes.argtypes = [W.HANDLE] + [C.POINTER(C.c_uint64)] * 4
K.SetThreadAffinityMask.argtypes = [W.HANDLE, C.c_size_t]
K.SetThreadAffinityMask.restype = C.c_size_t
K.CloseHandle.argtypes = [W.HANDLE]


class Processor(C.Structure):
    _fields_ = [('mask', C.c_size_t), ('relationship', W.DWORD), ('reserved', C.c_uint64 * 2)]


def check_topology():
    size = W.DWORD()
    K.GetLogicalProcessorInformation(None, C.byref(size))
    info = (Processor * (size.value // C.sizeof(Processor)))()
    if not K.GetLogicalProcessorInformation(info, C.byref(size)):
        raise C.WinError(C.get_last_error())
    mask = sum(1 << cpu for cpu in CPUS)
    cores = [p for p in info if p.relationship == 0 and p.mask & mask]
    if len(cores) != len(CPUS):
        raise OSError('登记的处理器不对应 14 个独立物理核')


# WSL virtual processors are scheduled as VmmemWSL threads. Windows thread
# IDs change on restart and their enumeration order is not the guest CPU ID.
PROBE = """import os, sys, time
print('ready', flush=True)
for line in sys.stdin:
    cpu = int(line)
    os.sched_setaffinity(0, {cpu})
    stop = time.thread_time() + .14
    while time.thread_time() < stop:
        pass
    print(cpu, flush=True)
"""


def thread_time(handle):
    created, exited, kernel, user = (C.c_uint64() for _ in range(4))
    if not K.GetThreadTimes(handle, C.byref(created), C.byref(exited), C.byref(kernel), C.byref(user)):
        raise C.WinError(C.get_last_error())
    return (kernel.value + user.value) * 1e-7


def cpu_threads(probe):
    if probe.stdout.readline().strip() != 'ready':
        raise OSError('WSL 核映射启动失败')
    with ExitStack() as stack:
        # Enumerate once. Polling the system thread list for every pulse
        # also counts unrelated work done while the snapshots are taken.
        threads = {}
        for p in psutil.process_iter(['name']):
            if p.info['name'] != 'vmmemWSL' or not p.memory_info().rss:
                continue
            for t in p.threads():
                handle = K.OpenThread(0x40, False, t.id)
                if handle:
                    stack.callback(K.CloseHandle, handle)
                    threads[p.pid, t.id] = handle
        return identify(probe, threads)


def identify(probe, threads):
    # Each Windows account runs its own WSL virtual machine and the probe
    # lives in only one of them. Match every machine on its own, so work left
    # over in another account's machine cannot blur the result.
    machines = {pid: {} for pid, _ in threads}
    # A guest-only pulse normally accrues nine Windows clock ticks. Defer
    # ambiguous probes to the next sweep. Threads already identified can
    # then be excluded even if that vCPU happens to have background work.
    for _ in range(3):
        for cpu in CPUS:
            if all(cpu in mapping for mapping in machines.values()):
                continue
            before = {key: thread_time(h) for key, h in threads.items()}
            print(cpu, file=probe.stdin, flush=True)
            if probe.stdout.readline().strip() != str(cpu):
                raise OSError(f'WSL 无法使用 CPU {cpu}')
            busy = {key for key, h in threads.items() if thread_time(h) - before[key] >= .09375}
            for pid, mapping in machines.items():
                hits = {key for key in busy if key[0] == pid} - set(mapping.values())
                if cpu not in mapping and len(hits) == 1:
                    mapping[cpu] = hits.pop()
        found = [m for m in machines.values() if len(m) == len(CPUS)]
        if len(found) == 1:
            return found[0]
    best = max(machines.values(), key=len, default={})
    raise OSError(f'无法唯一识别 WSL CPU {sorted(set(CPUS)-best.keys())} 的宿主线程')


def affinity(handle, mask):
    old = K.SetThreadAffinityMask(handle, mask)
    if not old:
        raise C.WinError(C.get_last_error())
    return old


@contextmanager
def judge_cores():
    check_topology()
    with ExitStack() as stack:
        probe = stack.enter_context(subprocess.Popen(
            ['wsl.exe', '--exec', '/usr/bin/python3', '-I', '-B', '-u', '-c', PROBE],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True))
        stack.callback(probe.stdin.close)
        mapping = cpu_threads(probe)
        for cpu, (pid, tid) in mapping.items():
            handle = K.OpenThread(0x20 | 0x40, False, tid)  # SET_INFORMATION | QUERY_INFORMATION
            if not handle:
                raise C.WinError(C.get_last_error())
            stack.callback(K.CloseHandle, handle)
            if K.GetProcessIdOfThread(handle) != pid:
                raise OSError('WSL 宿主线程已退出')
            previous = affinity(handle, 1 << cpu)
            stack.callback(affinity, handle, previous)
        print(f'vmmemWSL {pid}，客体与宿主同号，CPU/线程',
              ' '.join(f'{cpu}/{tid}' for cpu, (_, tid) in mapping.items()), flush=True)
        yield
    print('已恢复 WSL 宿主线程原亲和性', flush=True)
