"""Windows process-tree ownership, affinity and Idle scheduling, set before first instruction."""
import ctypes
import time
from ctypes import wintypes as w

kernel = ctypes.WinDLL("kernel32", use_last_error=True)
HANDLE = w.HANDLE
SIZE = ctypes.c_size_t
DWORD = w.DWORD


def _api(name, result, *arguments):
    function = getattr(kernel, name)
    function.restype = result
    function.argtypes = arguments
    return function


_create = _api("CreateJobObjectW", HANDLE, w.LPVOID, w.LPCWSTR)
_set = _api("SetInformationJobObject", w.BOOL, HANDLE, ctypes.c_int, w.LPVOID, DWORD)
_assign = _api("AssignProcessToJobObject", w.BOOL, HANDLE, HANDLE)
_close = _api("CloseHandle", w.BOOL, HANDLE)
_snapshot = _api("CreateToolhelp32Snapshot", HANDLE, DWORD, DWORD)
_open_thread = _api("OpenThread", HANDLE, DWORD, w.BOOL, DWORD)
_resume = _api("ResumeThread", DWORD, HANDLE)


_terminate = _api("TerminateJobObject", w.BOOL, HANDLE, w.UINT)
_query = _api("QueryInformationJobObject", w.BOOL, HANDLE, ctypes.c_int, w.LPVOID, DWORD, w.LPVOID)


class Accounting(ctypes.Structure):
    _fields_ = [
        ("TotalUserTime", ctypes.c_longlong), ("TotalKernelTime", ctypes.c_longlong),
        ("ThisPeriodTotalUserTime", ctypes.c_longlong), ("ThisPeriodTotalKernelTime", ctypes.c_longlong),
        ("TotalPageFaultCount", DWORD), ("TotalProcesses", DWORD),
        ("ActiveProcesses", DWORD), ("TotalTerminatedProcesses", DWORD),
    ]


class BasicLimits(ctypes.Structure):
    _fields_ = [
        ("PerProcessUserTimeLimit", ctypes.c_longlong), ("PerJobUserTimeLimit", ctypes.c_longlong),
        ("LimitFlags", DWORD), ("MinimumWorkingSetSize", SIZE), ("MaximumWorkingSetSize", SIZE),
        ("ActiveProcessLimit", DWORD), ("Affinity", SIZE), ("PriorityClass", DWORD),
        ("SchedulingClass", DWORD),
    ]


class ExtendedLimits(ctypes.Structure):
    _fields_ = [
        ("BasicLimitInformation", BasicLimits), ("IoInfo", ctypes.c_ulonglong * 6),
        ("ProcessMemoryLimit", SIZE), ("JobMemoryLimit", SIZE),
        ("PeakProcessMemoryUsed", SIZE), ("PeakJobMemoryUsed", SIZE),
    ]


class ThreadEntry(ctypes.Structure):
    _fields_ = [
        ("dwSize", DWORD), ("cntUsage", DWORD), ("th32ThreadID", DWORD),
        ("th32OwnerProcessID", DWORD), ("tpBasePri", w.LONG), ("tpDeltaPri", w.LONG),
        ("dwFlags", DWORD),
    ]


_first = _api("Thread32First", w.BOOL, HANDLE, ctypes.POINTER(ThreadEntry))
_next = _api("Thread32Next", w.BOOL, HANDLE, ctypes.POINTER(ThreadEntry))


def _check(value):
    if not value:
        raise ctypes.WinError(ctypes.get_last_error())
    return value


class Job:
    """Closing our private job terminates only the processes of this engine."""

    def __init__(self, cpus, memory_limit_mib):
        limits = ExtendedLimits()
        limits.BasicLimitInformation.LimitFlags = 0x2000 | 0x20  # KILL_ON_JOB_CLOSE | PRIORITY_CLASS
        limits.BasicLimitInformation.PriorityClass = 0x40  # IDLE_PRIORITY_CLASS
        if cpus is not None:
            mask = sum(1 << cpu for cpu in set(cpus))
            if mask <= 0 or mask.bit_length() > ctypes.sizeof(SIZE) * 8:
                raise ValueError("CPU affinity does not fit this Windows processor group")
            limits.BasicLimitInformation.LimitFlags |= 0x10  # AFFINITY
            limits.BasicLimitInformation.Affinity = mask
        if memory_limit_mib is not None:
            limits.BasicLimitInformation.LimitFlags |= 0x200  # JOB_MEMORY
            limits.JobMemoryLimit = memory_limit_mib * 1024 * 1024
        self.handle = _check(_create(None, None))
        try:
            _check(_set(self.handle, 9, ctypes.byref(limits), ctypes.sizeof(limits)))
        except BaseException:
            self.close()
            raise

    def attach_and_start(self, process):
        # Popen closes the primary thread handle. Locate the still-suspended initial
        # thread using Toolhelp so no cmd.exe child can escape during job assignment.
        _check(_assign(self.handle, int(process._handle)))
        threads = _snapshot(0x04, 0)  # TH32CS_SNAPTHREAD
        if threads == HANDLE(-1).value:
            raise ctypes.WinError(ctypes.get_last_error())
        try:
            entry = ThreadEntry()
            entry.dwSize = ctypes.sizeof(entry)
            found = _first(threads, ctypes.byref(entry))
            while found:
                if entry.th32OwnerProcessID == process.pid:
                    thread = _check(_open_thread(0x02, False, entry.th32ThreadID))
                    try:
                        if _resume(thread) == 0xFFFFFFFF:
                            raise ctypes.WinError(ctypes.get_last_error())
                    finally:
                        _close(thread)
                    return
                entry.dwSize = ctypes.sizeof(entry)
                found = _next(threads, ctypes.byref(entry))
            raise OSError(f"suspended engine has no primary thread (PID {process.pid})")
        finally:
            _close(threads)

    def close(self):
        if not self.handle:
            return
        try:
            _check(_terminate(self.handle, 1))
            info = Accounting()
            deadline = time.monotonic() + 10
            while True:
                _check(_query(self.handle, 1, ctypes.byref(info), ctypes.sizeof(info), None))
                if not info.ActiveProcesses:
                    return
                if time.monotonic() >= deadline:
                    raise OSError("Windows has not released all engine processes")
                time.sleep(0.01)
        finally:
            _close(self.handle)
            self.handle = None

