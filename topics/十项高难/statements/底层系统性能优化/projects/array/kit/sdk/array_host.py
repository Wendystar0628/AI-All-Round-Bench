"""Host implementation of the array ABI for Linux x86-64.

run_case(exe, case, *, limit_ns=..., runner=None) consumes a writable source
buffer. On return it contains the reference array after all commits. Sessions
contain only online operations. Encode, open and close are added by this module.
"""
import ctypes as ct
from dataclasses import dataclass
from functools import cache
from importlib.util import module_from_spec, spec_from_file_location
from math import prod
import mmap
import os
from pathlib import Path
from struct import Struct, pack
import time


MiB = 1 << 20
WIDTH = dict(U8=1, I8=1, U16=2, I16=2, U32=4, I32=4, U64=8, I64=8,
             F16=2, BF16=2, F32=4, F64=8)
MEMORY = dict(C=(512,), R=(2048,), L=(48, 192), U=(512,), M=(512,))
OPS = {"encode": 1, "open": 2, "read": 3, "gather": 4, "commit": 5, "close": 6}
SOURCE, SIZE, LOAD, STORE, RESIZE, EMIT = range(11, 17)
FRAME = Struct("<IIQQ")
ACK = b"\0"


class CaseError(RuntimeError):
    """An invalid response, process failure or budget violation."""
    def __init__(self, message):
        super().__init__(message)
        self.evidence = {}


def _require(ok, message):
    if not ok:
        raise ValueError(message)


def _axes(values):
    return (*values, *((0,) * (6 - len(values))))


def _box(req, shape, width):
    lo, hi = req["lo"], req["hi"]
    _require(len(lo) == len(hi) == len(shape) and
             all(type(a) is type(b) is int and 0 <= a < b <= size
                 for a, b, size in zip(lo, hi, shape)), "invalid box")
    return (pack("<12Q", *_axes(lo), *_axes(hi)),
            width * prod(b - a for a, b in zip(lo, hi)))


@dataclass
class _Command:
    op: str
    version: int
    kind: str = ""
    count: int = 0
    length: int = 0
    args: bytes = b""
    patches: tuple = ()

    def prepare(self, budget):
        self.token = int.from_bytes(os.urandom(8), "little") or 1
        header = FRAME.pack(OPS[self.op], self.count, 0, self.token)
        if self.op == "encode":
            self.wire = header + self.args + budget
        elif self.op in ("open", "close"):
            self.wire = header
        else:
            self.wire = header + budget + self.args


class _Plan:
    def __init__(self, case):
        stage, dtype, shape = case["stage"], case["type"], case["shape"]
        _require(stage in MEMORY and dtype in WIDTH, "invalid stage or type")
        _require(2 <= len(shape) <= 6 and
                 all(type(n) is int and 1 <= n <= 1 << 24 for n in shape), "invalid shape")
        self.width = WIDTH[dtype]
        n = self.width * prod(shape)
        self.source = memoryview(case["source"]).cast("B")
        _require(n <= 16 << 30 and len(self.source) == n and not self.source.readonly,
                 "source must be writable and exactly match shape and type (maximum 16 GiB)")
        self.spec = pack("<II6Q", len(shape), tuple(WIDTH).index(dtype) + 1, *_axes(shape))
        self.memory, self.saved = case["memory_bytes"], case["saved_bytes"]
        _require(type(self.memory) is int and self.memory in [m * MiB for m in MEMORY[stage]],
                 "invalid memory_bytes")
        eighth = (n + 7) // 8
        maximum = n + eighth + 8 * MiB
        _require(type(self.saved) is int and eighth <= self.saved <= maximum and
                 (stage != "C" or self.saved == maximum), "invalid saved_bytes")
        self.work = self.saved + eighth + 8 * MiB
        rate = (64 if stage == "C" else 32) * MiB
        self.encode_ns = 10**9 + (10**9 * n + rate - 1) // rate
        self.budget = pack("<II4Q", tuple(MEMORY).index(stage) + 1, 8, self.memory, self.saved,
                           self.work, self.encode_ns)

        self.sessions = []
        reads = full = output = patched = version = 0
        sessions = case["sessions"]
        _require(1 <= len(sessions) <= 6, "invalid session count")
        for i, session in enumerate(sessions):
            _require(1 <= len(session) <= 8192 + 64, "invalid session length")
            commands = []
            final_full = False
            for req in session:
                op = req["op"]
                cmd = _Command(op, version, kind=req.get("kind", op))
                if op == "read":
                    cmd.args, cmd.length = _box(req, shape, self.width)
                    if cmd.length == n:
                        full += 1
                        final_full = True
                elif op == "gather":
                    indices = req["indices"]
                    cmd.count = len(indices)
                    _require(1 <= cmd.count <= 65536 and
                             all(type(j) is int and 0 <= j < n // self.width for j in indices),
                             "invalid gather indices")
                    cmd.args = pack(f"<{cmd.count}Q", *indices)
                    cmd.length = cmd.count * self.width
                elif op == "commit":
                    _require(i != len(sessions) - 1, "must reopen after final commit")
                    version += 1
                    cmd.version = version
                    cmd.count = len(req["patches"])
                    _require(1 <= cmd.count <= 256, "invalid patch count")
                    batch = 0
                    patches = []
                    for patch in req["patches"]:
                        box, size = _box(patch, shape, self.width)
                        batch += size
                        data = memoryview(patch["data"]).cast("B")
                        _require(batch <= 8 * MiB and len(data) == size, "invalid patch length")
                        patches.append((box, bytes(data)))
                    patched += batch
                    cmd.patches = tuple(patches)
                    cmd.args = (b"".join(box + pack("<Q", len(blob)) for box, blob in patches)
                                + b"".join(blob for _, blob in patches))
                else:
                    raise ValueError(f"unknown operation {op!r}")
                _require(req.get("version", cmd.version) == cmd.version, "invalid request version")
                reads += int(op != "commit")
                output += cmd.length
                _require(reads <= 8192 and full <= 5 and output <= 8*n + 64*MiB,
                         "read count or byte limit exceeded")
                _require(version <= 64 and patched <= min(64*MiB, eighth + MiB),
                         "commit count or byte limit exceeded")
                commands.append(cmd)
            self.sessions.append(commands)
        _require(final_full, "last session must include a full read")


def validate(case):
    """Check a single case against the ABI. Raises ValueError on invalid limits."""
    _Plan(case)


def _now():
    return time.clock_gettime_ns(time.CLOCK_MONOTONIC_RAW)


def _pointer(buf, offset=0):
    return ct.addressof(ct.c_char.from_buffer(buf, offset))


@cache
def _public_runner():
    # Resolve from this SDK even when loaded by absolute path under python -I.
    spec = spec_from_file_location("array_public", Path(__file__).with_name("array_public.py"))
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.run


def _reference():
    lib = ct.CDLL(str(Path(__file__).with_name("reference.so")))
    lib.reference_box.argtypes = [ct.c_void_p, ct.c_void_p, ct.c_uint, ct.c_void_p,
                                  ct.c_void_p, ct.c_int]
    lib.reference_points.argtypes = [ct.c_void_p, ct.c_void_p, ct.c_uint, ct.c_void_p, ct.c_uint]
    lib.reference_box.restype = lib.reference_points.restype = ct.c_uint64
    return lib


class _Archive:
    """A fresh anonymous map. Holes are zero even after truncation and regrowth."""
    def __init__(self, data):
        self.data = data
        self.size = 0

    def resize(self, length):
        if length < self.size:
            # Drop whole pages without writing every byte of a sparse hole.
            page = mmap.PAGESIZE
            aligned = (length + page - 1) // page * page
            partial = min(aligned, self.size) - length
            if partial:
                self.data[length:length + partial] = bytes(partial)
            if aligned < self.size:
                self.data.madvise(mmap.MADV_DONTNEED, aligned, self.size - aligned)
        self.size = length


class _Host:
    def __init__(self, plan, archive):
        self.plan = plan
        self.archive = archive
        self.ref = _reference()
        self.result = dict(elapsed_ns=0, encode_ns=0, peak_bytes=0, sizes=[], sessions=[],
                           processes=[], peak_source="memory.peak")
        self.where = {}
        self.header = bytearray(FRAME.size)

    def _timeout(self):
        remaining = self.deadline - _now()
        if remaining <= 0:
            raise CaseError("time limit exceeded")
        self.sock.settimeout(remaining * 1e-9)

    def _receive(self, dest, pos, n):
        while n:
            self._timeout()
            with memoryview(dest)[pos:pos+n] as chunk:
                count = self.sock.recv_into(chunk)
            if not count:
                raise CaseError("driver disconnected before completing operation")
            n -= count
            pos += count

    def _issue(self, cmd):
        store = self.archive
        sent = 0
        writable = cmd.op in ("encode", "commit")
        start = _now()
        self._timeout()
        self.sock.sendall(cmd.wire)
        while True:
            self._receive(self.header, 0, FRAME.size)
            op, count, offset, token = FRAME.unpack(self.header)
            if token != cmd.token:
                raise CaseError("out-of-order driver frame")
            if op == 0:
                if count or offset:
                    raise CaseError(f"ar_{cmd.op} failed (status {ct.c_int32(count).value})")
                if cmd.op == "open":
                    spec = bytearray(len(self.plan.spec))
                    self._receive(spec, 0, len(spec))
                    if spec != self.plan.spec:
                        raise CaseError("ar_open returned a different specification")
                if sent != cmd.length:
                    raise CaseError(f"ar_emit sent {sent} bytes, expected {cmd.length}")
                if writable:
                    if store.size > self.plan.saved:
                        raise CaseError(f"saved_bytes exceeded ({store.size} > {self.plan.saved})")
                    self.result["sizes"].append(store.size)
                self._timeout()
                self.sock.sendall(ACK)
                return start, _now()

            if op in (SIZE, RESIZE):
                if count or (op == SIZE and offset):
                    raise CaseError("malformed size or resize request")
            elif not 1 <= count <= 8 * MiB:
                raise CaseError(f"invalid transfer length {count}")

            if op == SOURCE and cmd.op == "encode":
                if offset + count > len(self.plan.source):
                    raise CaseError("ar_source_read outside input")
                self.sock.sendall(self.plan.source[offset:offset+count])
            elif op == SIZE:
                self.sock.sendall(pack("<Q", store.size))
            elif op == LOAD:
                if offset + count > store.size:
                    raise CaseError("ar_load outside current archive")
                with memoryview(store.data)[offset:offset+count] as chunk:
                    self.sock.sendall(chunk)
            elif op == STORE and writable:
                if offset + count > self.plan.work:
                    raise CaseError("ar_store exceeds work_bytes")
                self._receive(store.data, offset, count)
                store.size = max(store.size, offset + count)
                self.sock.sendall(ACK)
            elif op == RESIZE and writable:
                if offset > self.plan.work:
                    raise CaseError("ar_resize exceeds work_bytes")
                store.resize(offset)
                self.sock.sendall(ACK)
            elif op == EMIT and cmd.op in ("read", "gather"):
                if offset or sent + count > cmd.length:
                    raise CaseError("excess or malformed ar_emit")
                self._receive(self.outputs, self.cursor + sent, count)
                sent += count
                self.sock.sendall(ACK)
            else:
                raise CaseError(f"forbidden storage operation {op} in ar_{cmd.op}")

    def interact(self, proc):
        self.sock, self.deadline = proc.sock, proc.deadline_ns
        self.cursor = 0
        try:
            for i, cmd in enumerate(self.commands):
                self.where = dict(session=self.session, request=i-1, op=cmd.op, version=cmd.version)
                start, end = self._issue(cmd)
                if cmd.op in ("read", "commit", "gather"):
                    self.timings.append(dict(op=cmd.op, kind=cmd.kind, version=cmd.version,
                                             started_ns=start, ended_ns=end, raw_ns=end-start))
                    self.cursor += cmd.length
            self._timeout()
            if self.sock.recv(1):
                raise CaseError("unexpected data after final response")
        except TimeoutError as exc:
            raise CaseError("driver timeout") from exc
        except ConnectionError as exc:
            raise CaseError(f"driver connection lost ({exc})") from exc

    def _verify(self, commands):
        at = 0
        source, width = _pointer(self.plan.source), self.plan.width
        for index, cmd in enumerate(commands):
            if cmd.op == "commit":
                for box, data in cmd.patches:
                    self.ref.reference_box(source, data, width, self.plan.spec, box, 1)
                continue
            received = _pointer(self.outputs, at)
            if cmd.op == "read":
                equal = self.ref.reference_box(source, received, width, self.plan.spec, cmd.args, 0)
            else:
                equal = self.ref.reference_points(source, received, width, cmd.args, cmd.count)
            if equal != cmd.length:
                self.where = dict(session=self.session, request=index, version=cmd.version,
                                  op=cmd.op, offset=equal)
                raise CaseError(f"wrong output at byte {equal}, version {cmd.version}, "
                                f"session {self.session}, request {index}")
            at += cmd.length

    def _observe(self, stats, limit):
        elapsed = stats["ended_ns"] - stats["started_ns"]
        if elapsed <= 0:
            raise RuntimeError("non-positive measured duration")
        stats["elapsed_ns"] = elapsed
        self.result["processes"].append(stats)
        self.result["elapsed_ns"] += elapsed
        self.result["peak_bytes"] = max(self.result["peak_bytes"], stats["peak_bytes"])
        if stats.get("peak_source") == "ru_maxrss":
            self.result["peak_source"] = "ru_maxrss"
        if self.session < 0:
            self.result["encode_ns"] = elapsed
        if stats.get("timed_out") or elapsed > limit:
            raise CaseError("process time limit exceeded")
        if stats.get("oom") or stats["peak_bytes"] > self.plan.memory:
            raise CaseError("memory limit exceeded")
        if stats["returncode"] != 0:
            raise CaseError(f"process exited with status {stats['returncode']}")
        if self.timings:
            overhead = elapsed - sum(t["raw_ns"] for t in self.timings)
            if overhead < 0:
                raise RuntimeError("request times exceed process duration")
            for t in self.timings:
                t["ns"] = t["raw_ns"] + overhead / len(self.timings)

    def _process(self, exe, limit, runner):
        if limit <= 0:
            raise CaseError("stage time limit exceeded")
        for cmd in self.commands:
            cmd.prepare(self.plan.budget)
        kwargs = dict(memory_bytes=self.plan.memory, timeout_ns=limit, interact=self.interact)
        try:
            if runner is None:
                stats = _public_runner()(exe, **kwargs)
            else:
                stats = runner(exe.parent.parent, ["/out/bin/array"], sock=True, **kwargs).as_dict()
        except (CaseError, ChildProcessError) as exc:
            if hasattr(exc, "stats"):
                try:
                    self._observe(exc.stats, limit)
                except CaseError as cause:
                    if exc.stats.get("oom") or exc.stats.get("timed_out"):
                        raise cause from exc
            if isinstance(exc, ChildProcessError):
                raise CaseError(str(exc)) from exc
            raise
        self._observe(stats, limit)

    def run(self, exe, limit_ns, runner):
        self.session, self.timings = -1, []
        self.commands = [_Command("encode", 0, args=self.plan.spec)]
        self._process(exe, min(limit_ns, self.plan.encode_ns), runner)
        for i, session in enumerate(self.plan.sessions):
            self.session, self.timings = i, []
            self.result["sessions"].append(self.timings)
            self.commands = [_Command("open", len(self.result["sizes"])-1),
                             *session, _Command("close", session[-1].version)]
            # Fault in the response buffer before starting the process clock.
            size = max(1, sum(cmd.length for cmd in session))
            flags = mmap.MAP_PRIVATE | mmap.MAP_ANONYMOUS | mmap.MAP_POPULATE
            with mmap.mmap(-1, size, flags=flags) as self.outputs:
                self._process(exe, limit_ns - self.result["elapsed_ns"], runner)
                self._verify(session)
        return self.result


def run_case(exe, case, *, limit_ns=120_000_000_000, runner=None):
    """Run a complete case. limit_ns is the remaining cumulative stage time."""
    plan = _Plan(case)
    with mmap.mmap(-1, plan.work, flags=mmap.MAP_PRIVATE | mmap.MAP_ANONYMOUS) as archive:
        host = _Host(plan, _Archive(archive))
        try:
            return host.run(Path(exe).absolute(), limit_ns, runner)
        except CaseError as exc:
            exc.evidence = dict(host.result, failure=host.where, error=str(exc))
            raise
