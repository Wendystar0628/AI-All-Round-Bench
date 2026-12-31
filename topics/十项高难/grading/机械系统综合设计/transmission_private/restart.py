"""Authenticated, atomic stage snapshots for the Windows examiner only.

A snapshot is not a score. Bind the serialized solver graph to this user's
Windows credential, input, version and output before allowing any restoration.
"""

from __future__ import annotations

import ctypes as ct
from hashlib import sha256
import os
from time import perf_counter
from pathlib import Path
from tempfile import NamedTemporaryFile

from transmission.runner import STAGES
from .parallel import _pack, _unpack

FILE = "stage.resume"
SAVE = {"gears", "joints", "principle", "oil", "loads", "stress", "assembly", "motion"}


class _Blob(ct.Structure):
    _fields_ = [("size", ct.c_uint32), ("ptr", ct.c_void_p)]


def _protect(data, *, opening=False):
    # Protect just the input binding and the digest, not hundreds of MB of CAD.
    buf = ct.create_string_buffer(data)
    value = _Blob(len(data), ct.addressof(buf))
    out = _Blob()
    dll = ct.WinDLL("crypt32", use_last_error=True)
    call = dll.CryptUnprotectData if opening else dll.CryptProtectData
    if not call(ct.byref(value), None, None, None, None, 1, ct.byref(out)):
        raise ct.WinError(ct.get_last_error())
    try:
        return ct.string_at(out.ptr, out.size)
    finally:
        ct.windll.kernel32.LocalFree(ct.c_void_p(out.ptr))


class Snapshot:
    def __init__(self, folder, binding, log):
        self.path = Path(folder) / FILE
        self.binding = binding.encode("ascii")
        self.log = log

    def save(self, ctx, seconds):
        if os.name != "nt" or ctx.completed[-1] not in SAVE or ctx.errors:
            return
        started = perf_counter()
        # Process pools, in-flight work and progress callbacks are transient.
        checks = vars(ctx).pop("checks", None)
        try:
            blob = _pack((ctx, seconds))
        finally:
            if checks is not None:
                ctx.checks = checks
        seal = _protect(self.binding + sha256(blob).digest())
        with NamedTemporaryFile(dir=self.path.parent, suffix=".partial", delete=False) as f:
            temp = Path(f.name)
            f.write(len(seal).to_bytes(4, "little"))
            f.write(sha256(seal).digest())
            f.write(seal)
            f.write(blob)
        try:
            os.replace(temp, self.path)
        finally:
            temp.unlink(missing_ok=True)
        self.log("checkpoint", ctx.completed[-1], len(blob), "seconds", round(perf_counter()-started, 2))

    def load(self, answer, kit, cache):
        """A checkpoint that cannot be used only costs a fresh measurement."""
        try:
            return self._load(answer, kit, cache)
        except ValueError as exc:
            self.log("checkpoint discarded:", exc)
            return None

    def _load(self, answer, kit, cache):
        if not self.path.is_file() or os.name != "nt":
            return None
        if self.path.is_symlink() or self.path.resolve() != self.path:
            raise ValueError("checkpoint path redirected")
        with self.path.open("rb") as f:
            n = int.from_bytes(f.read(4), "little")
            if not 0 < n <= 8192:
                raise ValueError("invalid checkpoint header")
            checksum, seal = f.read(32), f.read(n)
            if len(seal) != n or sha256(seal).digest() != checksum:
                raise ValueError("damaged checkpoint header")
            try:
                signed = _protect(seal, opening=True)
            except OSError as exc:
                raise ValueError("invalid checkpoint seal") from exc
            if signed[:-32] != self.binding:
                self.log("checkpoint invalidated: changed input or judge")
                return None
            blob = f.read()
        if signed[-32:] != sha256(blob).digest():
            raise ValueError("checkpoint content changed")
        ctx, seconds = _unpack(blob)
        done = tuple(ctx.completed)
        if (ctx.answer != answer or ctx.kit != kit or not done
                or done != STAGES[:len(done)] or done[-1] not in SAVE
                or set(seconds) != set(done) or ctx.errors or any(ctx.only.values())
                or ctx.stage_rows[done[-1]][1] != len(ctx.rows)):
            raise ValueError("inconsistent stage checkpoint")
        ctx.cache = Path(cache)
        self.log("resume after", done[-1], len(done), "stages", len(ctx.rows), "rows")
        return ctx, seconds
