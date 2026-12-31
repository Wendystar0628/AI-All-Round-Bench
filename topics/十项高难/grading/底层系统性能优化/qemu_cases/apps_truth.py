"""G1 only, before grading. A disposable diagnostic guest sends the actual ELF files."""
import bisect
import importlib.util
import os
from pathlib import Path
import shutil
import signal
import struct
import subprocess
import tempfile


# The public init still owns the protocol. On this separate trusted boot only,
# send the produced files via a second fd before reporting completion to init.
DIAGNOSTIC = r"""
#define _GNU_SOURCE
#include <stdlib.h>
#include <stdint.h>
#include <stdio.h>
#include <unistd.h>
#define CHECK(ok) do { if (!(ok)) _exit(1); } while (0)
static char nonce[33];
static void emit(const void *p, size_t n) {}
#include "apps.h"
int main(void) {
    CHECK(!chroot("/work") && !chdir("/tmp") && read(0, nonce, 32) == 32);
    workload();
    FILE *serial = fopen("/dev/ttyS0", "w");
    CHECK(serial);
    const char *names[] = {"pixels.o", "filter.o", "cdf.o", "equalize.o", "driver.o",
                           "transform", "result"};
    for (int i = 0; i < 7; i++) {
        FILE *file = fopen(names[i], "rb");
        CHECK(file);
        fprintf(serial, "@FILE %s ", names[i]);
        int c;
        while ((c = fgetc(file)) != EOF) fprintf(serial, "%02x", c);
        fputc('\n', serial);
        CHECK(!ferror(file) && !fclose(file));
    }
    CHECK(!fclose(serial) && write(1, nonce, 32) == 32 && read(0, nonce, 32) == 0);
}
"""


def elf_code(blob):
    if blob[:6] != b"\x7fELF\x02\x01" or struct.unpack_from("<H", blob, 18)[0] != 243:
        raise ValueError("expected RV64 ELF")
    start, = struct.unpack_from("<Q", blob, 40)
    stride, count = struct.unpack_from("<HH", blob, 58)
    parts = []
    for i in range(count):
        kind, flags, _, offset, n = struct.unpack_from("<IQQQQ", blob, start + stride*i + 4)
        if flags & 4 and n:
            if kind != 1 or offset + n > len(blob):
                raise ValueError("bad code section")
            parts.append(struct.pack("<Q", n) + blob[offset:offset+n])
    if not parts:
        raise ValueError("no code")
    return b"".join(parts) + bytes(8)


def expected_rows(salt, nonce):
    x = int.from_bytes(salt, "little")
    for c in nonce.encode():
        x = (257*x + c) % 2**32
    data = []
    for _ in range(65536):
        x = (1664525*x + 1013904223) % 2**32
        data.append(x >> 24)
    values = [(l + 2*m + r + 2)//4 for l, m, r in
              zip(data[-1:] + data[:-1], data, data[1:] + data[:1])]
    ordered = sorted(values)
    lut = [(bisect.bisect_right(ordered, v)*255 + 32768)//65536 for v in range(256)]
    return struct.pack("<64Q", *(sum((i+1)*lut[values[i]] for i in range(j, j+1024))
                                  for j in range(0, 65536, 1024)))


def reference(root: Path, nonce: str, *, sysroot: Path, kit: Path, baseline: Path) -> bytes:
    spec = importlib.util.spec_from_file_location("kit_guest", kit / "public/guest.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    with tempfile.TemporaryDirectory(dir=root.parent) as work:
        work = Path(work)
        tree = work / "tree"
        shutil.copytree(root, tree, symlinks=True, copy_function=os.link,
                        ignore=shutil.ignore_patterns("run"))
        subprocess.run(["clang", "--target=riscv64-linux-gnu", "-static", "-O2", "-DG1",
                        "-fuse-ld=lld", f"--sysroot={sysroot}", f"--gcc-toolchain={sysroot}/usr",
                        "-I", Path(__file__).parent, "-o", tree / "run", "-x", "c", "-"],
                       input=DIAGNOSTIC.encode(), check=True)
        disk = work / "diagnostic.raw"
        mod.make_disk(tree, disk, 512)
        cmd = mod.command(baseline / "bin/qemu-system-riscv64", kit / "guest", disk, 1)
        # Wait for READY before writing. Boot firmware can otherwise consume the challenge.
        def timeout(*_):
            raise TimeoutError("G1 diagnostic boot")

        env = dict(os.environ, LD_LIBRARY_PATH=str((baseline / "lib").resolve()))
        with subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env) as p:
            old = signal.signal(signal.SIGALRM, timeout)
            signal.alarm(150)
            try:
                files, line = {}, b""
                for line in p.stdout:
                    if line == b"@READY 1\n":
                        p.stdin.write(f"@RUN 1 {nonce}\n".encode())
                        p.stdin.flush()
                    elif line.startswith(b"@FILE "):
                        _, key, hexdata = line.split()
                        files[key.decode()] = bytes.fromhex(hexdata.decode())
                    elif line.startswith(b"@STEP "):
                        p.stdin.write(b"@STOP\n")
                        p.stdin.flush()
                if p.wait() or line != b"@DONE 1\n" or len(files) != 7:
                    raise ValueError(f"G1 diagnostic failed: {list(files)}, {line[:120]!r}")
            finally:
                signal.alarm(0)
                signal.signal(signal.SIGALRM, old)
                if p.poll() is None:
                    p.kill()
    rows = expected_rows((root / "salt").read_bytes(), nonce)
    if files.pop("result") != rows:
        raise ValueError("G1 pixel equalization mismatch")
    return b"".join(elf_code(blob) for blob in files.values()) + rows
