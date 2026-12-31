"""Independent, unscored reopen checks for two intermediate U archives.

Prepare the backing file before the worker starts. At the selected commit the
host changes its mapping, not the archive's contents. Later writes are private
to the measured trajectory, so snapshot size does not determine the time spent
copying a buffer between requests. No handle is passed to the worker.
"""
import mmap
import os
from contextlib import ExitStack
from pathlib import Path


AUDIT_NS = 5_000_000_000


def selected_versions(case):
    pair = case.get("snapshot_versions", [])
    if case["edge"] or case["stage"] != "U":
        if pair:
            raise ValueError("unexpected U snapshot plan")
        return ()
    if (len(pair) != 2 or any(type(v) is not int for v in pair) or
            not 0 < pair[0] < 8 < pair[1] < 16 or any(v % 4 == 0 for v in pair)):
        raise ValueError("incomplete U snapshot plan")
    return tuple(pair)


class _FileArchive:
    """MADV_DONTNEED on a file mapping would bring back truncated bytes."""
    def __init__(self, data, size):
        self.data, self.size = data, size

    def resize(self, length):
        if length < self.size:
            # Clear only the truncated interval, without allocating a large bytes object.
            block = bytes(min(1 << 20, self.size - length))
            for p in range(length, self.size, len(block)):
                end = min(p + len(block), self.size)
                self.data[p:end] = block[:end-p]
        self.size = length


def _audit(sdk, plan, image, commands, expected, exe, runner, audits):
    """The primary bytes have already passed the independent SDK truth check."""
    version = commands[0].version
    audit = sdk._Host(plan, image)
    audit.session, audit.timings = 0, []
    audit.commands = [sdk._Command("open", version), *commands, sdk._Command("close", version)]
    detail = {"version": version, "saved_bytes": image.size, "limit_ns": AUDIT_NS,
              "checked_bytes": len(expected), "processes": audit.result["processes"]}
    audits.append(detail)
    try:
        audit.outputs = bytearray(len(expected))
        audit._process(exe, AUDIT_NS, runner)
        if audit.outputs != expected:
            offset = next(i for i, (a, b) in enumerate(zip(audit.outputs, expected)) if a != b)
            detail["offset"] = offset
            raise sdk.CaseError(f"wrong output at byte {offset}")
    except sdk.CaseError as exc:
        detail.update(status="invalid", failure=audit.where, reason=str(exc))
        raise sdk.CaseError(f"reopen snapshot v{version}: {exc}") from exc
    if (audit.result["peak_source"] != "memory.peak" or
            len(audit.result["processes"]) != 1 or len(audit.timings) != len(commands)):
        raise ValueError("incomplete snapshot evidence")
    detail.update(status="valid", elapsed_ns=audit.result["elapsed_ns"])


def run_case(sdk, exe, case, *, limit_ns, runner, plan=None):
    versions = selected_versions(case)
    if not versions and plan is None:
        return sdk.run_case(exe, case, limit_ns=limit_ns, runner=runner)
    if plan is None:
        plan = sdk._Plan(case)
    exe = Path(exe).absolute()

    class Host(sdk._Host):
        pending = None

        def _process(self, exe, limit, runner):
            wanted = [c for c in self.commands if c.op == "commit" and c.version in versions]
            if not wanted:
                return super()._process(exe, limit, runner)
            if len(wanted) != 1:
                raise ValueError("U snapshots must belong to different sessions")
            self.pending = wanted[0].version
            self.image = None
            self.base = self.archive
            # The descriptors and mappings remain local to this judge process.
            with ExitStack() as stack:
                self.fd = os.memfd_create("array-U", os.MFD_CLOEXEC)
                stack.callback(os.close, self.fd)
                os.ftruncate(self.fd, plan.work)
                data = stack.enter_context(mmap.mmap(self.fd, plan.work, flags=mmap.MAP_SHARED))
                with memoryview(self.base.data) as source:
                    data[:self.base.size] = source[:self.base.size]
                self.archive = _FileArchive(data, self.base.size)
                self.stack = stack
                super()._process(exe, limit, runner)
                if self.image is None:
                    raise ValueError("missing snapshot at commit")
                # Only after the primary clock stops, save the selected bytes
                # and restore the main trajectory to its anonymous mapping.
                size = self.image.size
                self.image = _FileArchive(data[:size], size)
                self.base.resize(self.archive.size)
                with memoryview(self.archive.data) as final:
                    self.base.data[:self.base.size] = final[:self.base.size]
                self.archive = self.base

        def _issue(self, cmd):
            timing = super()._issue(cmd)
            if cmd.op == "commit" and cmd.version == self.pending:
                self.image = self.archive
                data = self.stack.enter_context(mmap.mmap(self.fd, plan.work, flags=mmap.MAP_PRIVATE))
                self.archive = _FileArchive(data, self.image.size)
            return timing

        def _verify(self, commands):
            super()._verify(commands)
            if self.pending is None:
                return
            reads, expected = [], bytearray()
            offset = 0
            for c in commands:
                if c.version == self.pending and c.kind == "recheck":
                    reads.append(c)
                    expected.extend(self.outputs[offset:offset+c.length])
                offset += c.length
            if len(reads) != 5:
                raise ValueError("snapshot missing dedicated reads")
            self.where = dict(session=self.session, op="reopen_snapshot", version=self.pending)
            _audit(sdk, plan, self.image, reads, expected, exe, runner, self.result["audits"])
            self.image = self.pending = None

    with mmap.mmap(-1, plan.work, flags=mmap.MAP_PRIVATE | mmap.MAP_ANONYMOUS) as data:
        host = Host(plan, sdk._Archive(data))
        host.result["audits"] = []
        try:
            return host.run(exe, limit_ns, runner)
        except sdk.CaseError as exc:
            exc.evidence = dict(host.result, failure=host.where, error=str(exc))
            raise
