"""Linux launcher for public checks. Does not sandbox untrusted submissions."""
import contextlib
import os
from pathlib import Path
import signal
import socket
import subprocess
import time
from types import SimpleNamespace
import uuid


def now():
    return time.clock_gettime_ns(time.CLOCK_MONOTONIC_RAW)


@contextlib.contextmanager
def group(limit):
    root = Path("/sys/fs/cgroup")
    path = root / ("ar-check-" + uuid.uuid4().hex)
    try:
        path.mkdir()
    except OSError:
        yield None
        return
    try:
        try:
            (path / "memory.max").write_text(str(limit))
            (path / "memory.swap.max").write_text("0")
            (path / "memory.peak").read_text()
            (path / "cgroup.kill").stat()
        except OSError:
            yield None
            return
        yield path
    finally:
        if (path / "cgroup.kill").exists():
            (path / "cgroup.kill").write_text("1")
        for retry in range(100):
            try:
                path.rmdir()
                break
            except OSError:
                if retry == 99:
                    raise
                time.sleep(.002)


def run(exe, *, memory_bytes, timeout_ns, interact):
    """Return the host's process observations, including after a protocol error."""
    launcher = Path(__file__).with_name("public_exec")
    with group(memory_bytes) as cg, contextlib.ExitStack() as stack:
        parent, child = socket.socketpair()
        stack.enter_context(parent)
        stack.enter_context(child)
        args = [launcher, exe, str(cg / "cgroup.procs") if cg else ""]
        env = dict(os.environ, LD_LIBRARY_PATH=str(exe.parent.parent / "lib"))
        start = now()
        deadline = start + timeout_ns
        # Only the public launcher's wait4 status is sent to stdout. Its child
        # inherits the terminal's stderr for debugging during development.
        proc = subprocess.Popen(args, env=env, stdin=child, stdout=subprocess.PIPE,
                                close_fds=True, start_new_session=True)
        child.close()
        timed_out = False
        error = None
        status = b""
        try:
            try:
                interact(SimpleNamespace(sock=parent, started_ns=start, deadline_ns=deadline))
                status, _ = proc.communicate(timeout=max(0., (deadline - now()) * 1e-9))
            except subprocess.TimeoutExpired:
                timed_out = True
            except Exception as exc:
                error = exc
        finally:
            # A failed operation or a surviving child invalidates this process.
            # Leave neither sleepers nor descendants alive across reopen.
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            if cg and "populated 1" in (cg / "cgroup.events").read_text():
                (cg / "cgroup.kill").write_text("1")
                if not timed_out and error is None:
                    error = ChildProcessError("array left a live descendant")
            if proc.returncode is None:
                status, _ = proc.communicate()
            proc.stdout.close()
            end = now()

        code, peak = proc.returncode, 0
        if not code and status:
            child_status, peak = map(int, status.split())
            code = os.waitstatus_to_exitcode(child_status)
        events = {}
        if cg:
            peak = int((cg / "memory.peak").read_text())
            events = {key: int(value) for key, value in
                      (line.split() for line in (cg / "memory.events").read_text().splitlines())}
        stats = dict(started_ns=start, ended_ns=end, peak_bytes=peak, returncode=code,
                     timed_out=timed_out or end > deadline, oom=bool(events.get("oom")),
                     memory_events=events, peak_source="memory.peak" if cg else "ru_maxrss")
        if error is not None:
            error.stats = stats
            raise error
        return stats
