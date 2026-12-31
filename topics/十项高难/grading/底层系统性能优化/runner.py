"""Private Linux process host for the two extreme-optimization tasks.

Run only the trusted judge as Linux root. All entries from a submission, including
build.sh, cross the same uid, mount, PID, network and resource boundaries.
"""

import argparse
import ctypes
import dataclasses
import errno
import functools
import json
import os
from pathlib import Path
import re
import shutil
import socket
import stat
import struct
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from contextlib import contextmanager, ExitStack
from typing import Any, BinaryIO

CPUS = "0,2,4,6,8,10,12,14"
GIB = 1 << 30
SYS = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LANG": "C.UTF-8"}
UID = 65534
CGROUP = Path("/sys/fs/cgroup/system.slice")
ENTRY = {"array": "array", "qemu": "qemu-system-riscv64"}


class RunnerError(RuntimeError):
    """Judge/environment failure. Never replace this with a submission zero."""


class BadOutput(ValueError):
    pass


def raw_ns():
    return time.clock_gettime_ns(time.CLOCK_MONOTONIC_RAW)


def _suspend_ns():
    return time.clock_gettime_ns(time.CLOCK_BOOTTIME) - time.monotonic_ns()


def _checked(argv, *, timeout=30):
    result = subprocess.run(argv, stdin=subprocess.DEVNULL, capture_output=True,
                            env=SYS, timeout=timeout, cwd="/")
    if result.returncode:
        raise RunnerError(f"{argv[0]} failed ({result.returncode}): "
                          + result.stderr[-2048:].decode("utf8", "replace"))
    return result.stdout.decode().strip()


@functools.cache
def _launcher():
    if sys.platform != "linux" or os.uname().machine != "x86_64" or os.geteuid():
        raise RunnerError("requires the x86-64 Linux judge with namespace and cgroup privileges")
    if not Path("/sys/fs/cgroup/cgroup.controllers").is_file():
        raise RunnerError("requires cgroup v2")
    private = tempfile.TemporaryDirectory(prefix="exo-host-", dir="/var/tmp")
    exe = Path(private.name) / "launch"
    source = Path(__file__).resolve().parent / "runner" / "launch.c"
    _checked(["/usr/bin/gcc", "-O2", "-Wall", "-Wextra", "-Werror", source, "-o", exe])
    return private, exe


def _values(path):
    return {key: int(value) for key, value in
            (line.split() for line in path.read_text().splitlines())}


def _cpu_set(spec):
    cpus = set()
    for part in spec.split(","):
        if not re.fullmatch(r"[0-9]{1,4}(-[0-9]{1,4})?", part):
            raise RunnerError("invalid CPU list")
        bounds = list(map(int, part.split("-")))
        cpus.update(range(bounds[0], bounds[-1]+1))
    if len(cpus) != 8:
        raise RunnerError("expected exactly eight CPUs")
    return cpus


def _kill(cg):
    (cg / "cgroup.kill").write_text("1")


def _empty(cg):
    for _ in range(200):
        if not _values(cg / "cgroup.events")["populated"]:
            return
        time.sleep(0.005)
    raise RunnerError("cgroup remained populated after exit")


@contextmanager
def _resources(cpus, memory, duration):
    """systemd delegates this transient subtree only. Its keeper is never measured."""
    allowed = _cpu_set(cpus)
    unit = f"exo-{uuid.uuid4().hex}.service"
    root = CGROUP / unit
    cg, admin = root / "job", root / "keeper"
    _checked(["systemd-run", "--quiet", "--unit=" + unit, "-p", "Type=exec",
              "-p", "AllowedCPUs=" + cpus, "-p", "Delegate=yes",
              "-p", f"RuntimeMaxSec={duration // 10**9 + 90}", "-p", "TimeoutStopSec=2",
              "/bin/sleep", "infinity"])
    try:
        admin.mkdir()
        (admin / "cgroup.procs").write_text((root / "cgroup.procs").read_text())
        (root / "cgroup.subtree_control").write_text("+cpuset +cpu +memory +pids")
        cg.mkdir()
        for name, value in {"cpuset.cpus": cpus, "cpu.max": "800000 100000",
                            "memory.max": str(memory), "memory.swap.max": "0",
                            "memory.oom.group": "1", "pids.max": "4096"}.items():
            (cg / name).write_text(value)
            if name != "cpuset.cpus" and (cg / name).read_text().strip() != value:
                raise RunnerError(f"could not verify {name} = {value}")
        if _cpu_set((cg / "cpuset.cpus.effective").read_text().strip()) != allowed:
            raise RunnerError("CPU selection unavailable")
        yield cg
    finally:
        try:
            if cg.exists():
                _kill(cg)
                _empty(cg)
                cg.rmdir()
        finally:
            _checked(["systemctl", "stop", unit])


def warm_file(path, *, cached_ok=False):
    """Pre-read inputs. Library pages that are already resident need no second I/O."""
    import mmap
    size = path.stat().st_size
    if not size:
        return 0
    pages = (size + mmap.PAGESIZE - 1) // mmap.PAGESIZE
    vec = (ctypes.c_ubyte * pages)()
    libc = ctypes.CDLL(None, use_errno=True)
    with path.open("rb", buffering=0) as source:
        with mmap.mmap(source.fileno(), size, access=mmap.ACCESS_COPY) as mapping:
            addr = ctypes.addressof(ctypes.c_char.from_buffer(mapping))
            def resident():
                if libc.mincore(ctypes.c_void_p(addr), ctypes.c_size_t(size), vec) < 0:
                    raise RunnerError(f"mincore failed ({ctypes.get_errno()})")
                return bytes(vec).count(1) == pages or all(v & 1 for v in vec)
            if cached_ok and resident():
                return size
            buf = bytearray(min(size, 4 << 20))
            while source.readinto(buf):
                pass
            if not resident():
                raise RunnerError(f"incomplete warmup for {path.name}")
    return size


def preheat(out):
    """Warm the same system library set for both tasks, without loading any submission."""
    result = {}
    for label, paths in (("artifact", out.rglob("*")),
                         ("system", Path("/usr/lib/x86_64-linux-gnu").glob("*.so*"))):
        total = count = 0
        for path in paths:
            if stat.S_ISREG(path.lstat().st_mode):
                total += warm_file(path, cached_ok=label=="system")
                count += 1
        if not total:
            raise RunnerError(f"no readable files in {label}")
        result[label] = {"files": count, "bytes": total}
    return result


@dataclasses.dataclass
class Process:
    pid: int
    stdin: BinaryIO | None
    stdout: BinaryIO | None
    started_ns: int
    deadline_ns: int
    cgroup: Path
    sock: socket.socket | None


@dataclasses.dataclass
class Result:
    started_ns: int
    ended_ns: int
    tree_exit_ns: int
    peak_bytes: int
    returncode: int
    timed_out: bool
    oom: bool
    stderr: str
    stderr_bytes: int
    memory_stat: dict
    memory_events: dict
    swap_peak: int | None
    cpu_stat: dict
    populated: int
    warm: dict
    limits: dict
    cpu_pressure: list
    value: Any
    preheated: dict

    @property
    def elapsed_ns(self):
        return self.ended_ns - self.started_ns

    def as_dict(self):
        return {k: v for k, v in vars(self).items() if k != "value"} | {"elapsed_ns": self.elapsed_ns}


def _receive_pid(ctl):
    msg, extras, _, _ = ctl.recvmsg(64, socket.CMSG_SPACE(12))
    if msg != b"ready":
        raise RunnerError("launcher did not report ready")
    for level, kind, data in extras:
        if level == socket.SOL_SOCKET and kind == socket.SCM_CREDENTIALS:
            pid, uid, gid = struct.unpack("3i", data)
            if pid > 1 and uid == gid == UID:
                return pid
    raise RunnerError("missing low-privilege worker credentials")


class _Log:
    """Continuously drain diagnostics. Keep the final MiB, including compiler errors."""
    def __init__(self):
        self.tail = bytearray()
        self.size = 0

    def drain(self, pipe):
        while chunk := pipe.read(65536):
            self.size += len(chunk)
            self.tail.extend(chunk)
            if len(self.tail) > 1 << 20:
                del self.tail[:len(self.tail) - (1 << 20)]

    def text(self):
        return self.tail.decode("utf8", "replace")


def _execute(*, argv, mounts, memory, limit, interact, cpus, sock, warm, build=False, preheated=None):
    private, launcher = _launcher()
    if not (memory > 0 and limit > 0):
        raise RunnerError("nonpositive resource budget")
    env = dict(SYS, HOME="/tmp", TMPDIR="/tmp", OUT="/out", USER="nobody", LOGNAME="nobody")
    if build:
        env.update(KIT_DIR="/kit", BUILD_DIR="/build", PATH="/kit/bin:" + SYS["PATH"],
                   PYTHONDONTWRITEBYTECODE="1")
    with ExitStack() as stack:
        root = stack.enter_context(tempfile.TemporaryDirectory(dir=private.name))
        cg = stack.enter_context(_resources(cpus, memory, limit))
        ctl, worker = socket.socketpair(type=socket.SOCK_SEQPACKET)
        stack.enter_context(ctl)
        stack.enter_context(worker)
        ctl.setsockopt(socket.SOL_SOCKET, socket.SO_PASSCRED, 1)
        ctl.settimeout(15)
        host = child = None
        if sock:
            host, child = socket.socketpair()
            stack.enter_context(host)
            stack.enter_context(child)
        args = [launcher, str(worker.fileno()), root, str(int(build)), str(len(mounts))]
        for item in mounts:
            args.extend(item)
        args.extend(argv)
        proc = subprocess.Popen(args, env=env, cwd="/", bufsize=0,
                                pass_fds=(worker.fileno(),),
                                stdin=child if sock else subprocess.DEVNULL if build else subprocess.PIPE,
                                stdout=subprocess.DEVNULL if sock else subprocess.PIPE,
                                stderr=subprocess.STDOUT if build else subprocess.PIPE)
        worker.close()
        if child:
            child.close()
        try:
            log = _Log()
            reader = threading.Thread(target=log.drain, args=(proc.stdout if build else proc.stderr,),
                                      daemon=True)
            reader.start()
            try:
                pid = _receive_pid(ctl)
            except (OSError, RunnerError) as exc:
                reader.join(0.2)
                raise RunnerError(f"worker setup failed: {log.text()}") from exc
            (cg / "cgroup.procs").write_text(str(pid))
            if set((cg / "cgroup.procs").read_text().split()) != {str(pid)}:
                raise RunnerError("worker is not in a fresh cgroup")
            pressure = Path("/proc/pressure/cpu")
            before = pressure.read_text()
            suspend = _suspend_ns()
            runner = Process(pid, proc.stdin, None if build else proc.stdout, 0, 0, cg, host)
            failure = None
            value = None
            armed, expired, finished = threading.Event(), threading.Event(), threading.Event()

            def watchdog():
                armed.wait()
                while not finished.is_set():
                    left = runner.deadline_ns - raw_ns()
                    if left <= 0:
                        expired.set()
                        _kill(cg)
                        break
                    finished.wait(left * 1e-9)

            ctl.settimeout(limit * 1e-9 + 5)
            timer = threading.Thread(target=watchdog, daemon=True)
            timer.start()
            try:
                runner.started_ns = raw_ns()
                runner.deadline_ns = runner.started_ns + limit
                ctl.sendall(b"g")
                armed.set()
                if interact:
                    try:
                        value = interact(runner)
                    except BaseException as exc:
                        failure = exc
                        _kill(cg)
                received = raw_ns()
                if proc.stdin and not proc.stdin.closed:
                    proc.stdin.close()
                if host:
                    host.close()
                record = ctl.recv(96)
                try:
                    rc, tree_exit = map(int, record.split())
                except ValueError as exc:
                    raise RunnerError(f"lost process-tree exit status: {record!r}") from exc
            finally:
                finished.set()
                armed.set()
                timer.join()
            ended = max(received, tree_exit)
            after = pressure.read_text()
            if proc.wait(timeout=5) != 0:
                raise RunnerError("PID namespace supervisor failed")
            reader.join(3)
            if reader.is_alive():
                raise RunnerError("diagnostic channel failed to close")
            _empty(cg)
            if _suspend_ns() - suspend > 1_000_000_000:
                raise RunnerError("host was suspended during measurement")
            if _values(cg / "pids.events")["max"]:
                raise RunnerError("emergency process-count guard reached; inspect before scoring")
            events = _values(cg / "memory.events")
            swap = cg / "memory.swap.peak"
            swap_peak = int(swap.read_text()) if swap.exists() else None
            if swap_peak or int((cg / "memory.swap.current").read_text()):
                raise RunnerError("unexpected swap usage in the job")
            result = Result(
                runner.started_ns, ended, tree_exit, int((cg / "memory.peak").read_text()), rc,
                ended > runner.deadline_ns or (expired.is_set() and rc == -9),
                bool(events["oom_kill"] or events["oom"]), log.text(), log.size,
                _values(cg / "memory.stat"), events, swap_peak, _values(cg / "cpu.stat"),
                _values(cg / "cgroup.events")["populated"], warm,
                dict(cpus=cpus, cpu_max="800000 100000", memory_bytes=memory,
                     swap_max=0, timeout_ns=limit), [before, after], value, preheated or {})
            if failure is not None:
                failure.stats = result.as_dict()
                raise failure
            return result
        finally:
            if proc.poll() is None:
                _kill(cg)
                proc.kill()
                proc.wait(timeout=5)
            for pipe in (proc.stdin, proc.stdout, proc.stderr):
                if pipe:
                    pipe.close()


def run(out, argv, *, memory_bytes, timeout_ns, interact, inputs=None, env=None, cpus=CPUS,
        sock=False):
    """Host a single process tree. Caller uses proc.sock or proc.stdin/proc.stdout."""
    if not argv or argv[0] not in ("/out/bin/array", "/out/bin/qemu-system-riscv64"):
        raise RunnerError("unexpected runtime entry")
    if env and env != {"LD_LIBRARY_PATH": "/out/lib"}:
        raise RunnerError("unexpected runtime environment")
    out = Path(out).resolve(strict=True)
    mounts = [("r", "out", out)]
    warm = {}
    for name, path in (inputs or {}).items():
        if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9._-]*", name):
            raise RunnerError("invalid input name")
        path = Path(path).resolve(strict=True)
        if not path.is_file() or not path.stat().st_mode & stat.S_IROTH:
            raise RunnerError(f"missing or unreadable judge input: {name}")
        warm[name] = warm_file(path)
        mounts.append(("r", f"input/{name}", path))
    return _execute(argv=argv, mounts=mounts, memory=memory_bytes, limit=timeout_ns,
                    interact=interact, cpus=cpus, warm=warm, sock=sock, preheated=preheat(out))


def _quota(mount, *, limit=None):
    """Linux x86-64 quotactl_fd. QIF_BLIMITS uses KiB, dqb_curspace uses bytes."""
    libc = ctypes.CDLL(None, use_errno=True)
    dq = (ctypes.c_uint64 * 9)()
    fd = os.open(mount, os.O_RDONLY | os.O_DIRECTORY)
    try:
        def request(command):
            if libc.syscall(443, fd, ctypes.c_uint(command << 8), UID, ctypes.byref(dq)) < 0:
                raise RunnerError(f"quotactl_fd: {os.strerror(ctypes.get_errno())}")
        if limit is not None:
            dq[0], dq[8] = limit // 1024, 1
            request(0x800008)  # Q_SETQUOTA
        request(0x800007)  # Q_GETQUOTA
        if limit is not None and dq[0] * 1024 != limit:
            raise RunnerError("could not enforce build write limit")
        return {"limit_bytes": dq[0] * 1024, "used_bytes": dq[2]}
    finally:
        os.close(fd)


@contextmanager
def _volume(path, max_bytes):
    """A sparse loop filesystem in the judge thread's private mount namespace."""
    if max_bytes % 1024:
        raise RunnerError("build quota must be an integral number of KiB")
    image = path / "scratch.img"
    with image.open("xb") as f:
        f.truncate(max(128 << 20, max_bytes + max(64 << 20, max_bytes // 16)))
    _checked(["mkfs.ext4", "-q", "-m", "0", "-i", "65536", "-O", "quota", "-E",
              "quotatype=usrquota,lazy_itable_init=1,lazy_journal_init=1", "-J", "size=32", image])
    volume = path / "volume"
    volume.mkdir()
    oldns = os.open("/proc/self/ns/mnt", os.O_RDONLY)
    try:
        os.unshare(os.CLONE_NEWNS)
        try:
            _checked(["mount", "--make-rprivate", "/"])
            _checked(["mount", "-o", "loop,nodev,nosuid,usrquota", image, volume])
            try:
                if shutil.disk_usage(volume).free < max_bytes:
                    raise RunnerError("insufficient usable build space")
                _quota(volume, limit=max_bytes)
                yield volume
            finally:
                _checked(["umount", volume])
        finally:
            os.setns(oldns, os.CLONE_NEWNS)
    finally:
        os.close(oldns)


def _copy_regular(src, dst, size):
    """Preserve holes. A tiny allocation can represent a very large sparse file."""
    with src.open("rb", buffering=0) as source, dst.open("xb", buffering=0) as target:
        pos = 0
        target.truncate(size)
        while pos < size:
            try:
                start = os.lseek(source.fileno(), pos, os.SEEK_DATA)
            except OSError as exc:
                if exc.errno == errno.ENXIO:
                    break
                raise
            end = os.lseek(source.fileno(), start, os.SEEK_HOLE)
            target.seek(start)
            pos = start
            while pos < end:
                count = os.sendfile(target.fileno(), source.fileno(), pos, end - pos)
                if count <= 0:
                    raise RunnerError("short read when exporting build tree")
                pos += count


def _stage(source, dest, *, submitting):
    """Copy only file content and execute bits. No xattrs, special files or setuid."""
    links = {}
    seen = {}
    pending = [(source, dest)]
    while pending:
        src, dst = pending.pop()
        info = src.lstat()
        mode = info.st_mode
        if stat.S_ISLNK(mode):
            links[dst] = os.readlink(src)
            continue
        if stat.S_ISDIR(mode):
            dst.mkdir(mode=0o755)
            dst.chmod(0o755)
            pending.extend((entry, dst / entry.name) for entry in src.iterdir())
        elif stat.S_ISREG(mode):
            key = (info.st_dev, info.st_ino)
            if key in seen:
                os.link(seen[key], dst)
                continue
            _copy_regular(src, dst, info.st_size)
            dst.chmod(0o755 if mode & 0o111 else 0o644)
            if info.st_nlink > 1:
                seen[key] = dst
        else:
            raise BadOutput(f"special file in tree: {src.name}")
        if submitting:
            os.chown(dst, UID, UID)
    if not submitting:
        # Resolve links using only the inventoried tree, including nested links
        # followed by "..". Never probe a path outside OUT on the host.
        for path, name in links.items():
            parent = list(path.parent.relative_to(dest).parts)
            suffix = list(reversed(Path(name).parts))
            hops = 0
            while suffix:
                part = suffix.pop()
                if part.startswith("/") or (part == ".." and not parent):
                    raise BadOutput(f"unsafe link in OUT: {path.name}")
                if part == "..":
                    parent.pop()
                elif (link := links.get(dest.joinpath(*parent, part))) is not None:
                    hops += 1
                    if hops > 40:
                        raise BadOutput(f"link loop in OUT: {path.name}")
                    suffix.extend(reversed(Path(link).parts))
                else:
                    parent.append(part)
    for path, name in links.items():
        path.symlink_to(name)


def _build(task, *, answer, kit, work, cpus, write_limit=64*GIB, timeout_ns=900*10**9):
    if task not in ENTRY:
        raise RunnerError("unknown build task")
    answer, kit, work = map(Path, (answer, kit, work))
    if not kit.is_dir() or kit.is_symlink() or (kit.stat().st_mode & 5) != 5:
        raise RunnerError("missing or unreadable trusted kit")
    if answer.is_symlink() or not answer.is_dir():
        return {"status": "invalid_task", "reason": "answer/ missing"}
    work.mkdir(parents=True, exist_ok=True)
    if any(work.iterdir()) or work.is_symlink():
        raise RunnerError("a fresh build directory is required")
    if _checked(["findmnt", "-T", work.resolve(), "-n", "-o", "FSTYPE"]) != "ext4":
        raise RunnerError("the build work directory must be on Linux ext4")
    status = {"task": task, "command": ["/bin/bash", "./build.sh", "/out"],
              "cwd": "/answer", "uid": UID}
    with tempfile.TemporaryDirectory(prefix="exo-build-", dir="/var/tmp") as td:
        base = Path(td)
        lower = base / "lower"
        _stage(answer, lower, submitting=True)
        with _volume(base, write_limit) as vol:
            # Copy-on-write keeps the supplied tree free of charge, including
            # when the build removes files. The changed files share OUT's quota.
            merged = base / "answer"
            merged.mkdir()
            upper, overlay_work = vol / "upper", vol / "overlay-work"
            upper.mkdir()
            upper.chmod(0o1777)
            overlay_work.mkdir()
            # Debian's offline pip imports requests and loads this PEM at import
            # time. Use only packaged Mozilla roots, never the host's local CAs.
            bundle = base / "ca-bundle.crt"
            roots = Path("/usr/share/ca-certificates/mozilla")
            ca_files = sorted(p for p in roots.glob("*.crt") if stat.S_ISREG(p.lstat().st_mode))
            if not ca_files:
                raise RunnerError("missing distribution CA certificates")
            bundle.write_bytes(b"\n".join(p.read_bytes() for p in ca_files))
            bundle.chmod(0o644)
            mounts = [("r", "kit", kit.resolve()), ("w", "answer", merged),
                      ("r", "etc/ssl/certs/ca-certificates.crt", bundle)]
            for name in ("build", "out", "tmp"):
                folder = vol / name
                folder.mkdir()
                folder.chmod(0o1777)
                mounts.append(("w", name, folder))
            _checked(["mount", "-t", "overlay", "overlay", "-o",
                      f"lowerdir={lower},upperdir={upper},workdir={overlay_work},nodev,nosuid", merged])
            try:
                result = _execute(argv=status["command"], mounts=mounts,
                                  memory=16*GIB, limit=timeout_ns, interact=None,
                                  cpus=cpus, warm={}, sock=False, build=True)
            finally:
                _checked(["umount", merged])
            status.update(result.as_dict(), quota=_quota(vol))
            (work / "build.log").write_bytes(result.stderr.encode())
            if result.timed_out or result.oom or result.returncode:
                reason = ("build timeout" if result.timed_out else
                          "out of memory" if result.oom else f"build exited {result.returncode}")
                return status | {"status": "invalid_task", "reason": reason}
            try:
                _stage(vol / "out", work / "out", submitting=False)
                entry = work / "out" / "bin" / ENTRY[task]
                if not entry.is_file() or not entry.stat().st_mode & 0o111:
                    raise BadOutput(f"missing executable bin/{ENTRY[task]}")
            except BadOutput as exc:
                return status | {"status": "invalid_task", "reason": str(exc)}
    return status | {"status": "valid", "reason": ""}


def build(task, *, answer, kit, work, cpus=CPUS):
    """One clean build. Public inputs only. A host failure always remains pending."""
    try:
        return _build(task, answer=answer, kit=kit, work=work, cpus=cpus)
    except BadOutput as exc:
        return {"status": "invalid_task", "reason": str(exc)}
    except (RunnerError, OSError, subprocess.SubprocessError) as exc:
        return {"status": "pending", "reason": str(exc)}


def main():
    cli = argparse.ArgumentParser(description="Run one isolated clean build on the trusted WSL judge.")
    cli.add_argument("task", choices=ENTRY)
    for name in ("answer", "kit", "work"):
        cli.add_argument("--" + name, required=True, type=Path)
    cli.add_argument("--cpus", default=CPUS)
    report = build(**vars(cli.parse_args()))
    print(json.dumps(report, ensure_ascii=True))
    return {"valid": 0, "invalid_task": 1, "pending": 2}[report["status"]]


if __name__ == "__main__":
    raise SystemExit(main())
