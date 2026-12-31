"""Windows tree accounting. Official launch assigns a suspended worker to a bounded job."""
import ctypes as c
from ctypes import wintypes as w


class _Limits(c.Structure):
    _fields_ = [("time", c.c_int64*2), ("flags", w.DWORD), ("working_set", c.c_size_t*2),
                ("active", w.DWORD), ("affinity", c.c_size_t), ("priority", w.DWORD),
                ("scheduling", w.DWORD), ("io", c.c_uint64*6), ("memory", c.c_size_t*4)]


class _Accounting(c.Structure):
    _fields_ = [("user", c.c_int64), ("kernel", c.c_int64), ("period", c.c_int64*2),
                ("faults", w.DWORD), ("processes", w.DWORD), ("active", w.DWORD), ("terminated", w.DWORD)]


k = c.WinDLL("kernel32", use_last_error=True)
k.CreateJobObjectW.restype = w.HANDLE
k.CreateJobObjectW.argtypes = (w.LPVOID, w.LPCWSTR)
k.AssignProcessToJobObject.argtypes = (w.HANDLE, w.HANDLE)
k.SetInformationJobObject.argtypes = (w.HANDLE, c.c_int, w.LPVOID, w.DWORD)
k.QueryInformationJobObject.argtypes = (w.HANDLE, c.c_int, w.LPVOID, w.DWORD, w.LPVOID)
k.TerminateJobObject.argtypes = (w.HANDLE, w.UINT)
k.CloseHandle.argtypes = (w.HANDLE,)


def checked(result):
    if not result:
        raise c.WinError(c.get_last_error())
    return result


class ControllerJob:
    def __init__(self, process=None, *, affinity=None):
        self.handle = checked(k.CreateJobObjectW(None, None))
        args = _Limits()
        args.flags = 0x2000 | 0x200  # kill on last handle close, aggregate commit limit
        args.memory[1] = 8 << 30
        try:
            if affinity is not None:
                if type(affinity) is not int or not 0 < affinity < (1 << (8*c.sizeof(c.c_size_t))):
                    raise ValueError("controller affinity must be a nonempty processor mask")
                args.flags |= 0x10  # JOB_OBJECT_LIMIT_AFFINITY
                args.affinity = affinity
            checked(k.SetInformationJobObject(self.handle, 9, c.byref(args), c.sizeof(args)))
            if process is not None:
                checked(k.AssignProcessToJobObject(self.handle, int(process._handle)))
        except Exception:
            self.close()
            raise

    def elapsed(self):
        a = _Accounting()
        checked(k.QueryInformationJobObject(self.handle, 1, c.byref(a), c.sizeof(a), None))
        return (a.user+a.kernel) * 1.e-7

    def kill(self):
        if self.handle:
            checked(k.TerminateJobObject(self.handle, 1))

    def close(self):
        if self.handle:
            checked(k.CloseHandle(self.handle))
            self.handle = None
