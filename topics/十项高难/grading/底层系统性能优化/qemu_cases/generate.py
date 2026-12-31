"""Prepare and cross-check RV64 ext4 cases in trusted WSL before scoring."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import signal
import struct
import subprocess as sp
import tempfile
import time

import packages
import oracle

HERE = Path(__file__).resolve().parent
ALL = "G1 G2 G3 G4 P1 P2 C1 C2 C3 M1 M2 S1 S2".split()
QUICK = ["C1", "P2", "S1", "S2"]


def identity(master, suite, name):
    """Only the host knows the branch before it hands out the fifth nonce."""
    disk = "S" if name in ("S1", "S2") else name
    key = hashlib.sha256(master + suite.encode() + disk.encode()).digest()
    count = 8 if disk == "S" else 1
    nonces = []
    for i in range(count):
        prefix = key + b"/challenge/" + bytes([i])
        for salt in range(65536):
            row = prefix if i < 4 else prefix + name.encode() + salt.to_bytes(2, "little")
            nonce = hashlib.sha256(row).hexdigest()[:32]
            if i < 4 or oracle.seed(nonce) & 1 == int(name == "S2"):
                nonces.append(nonce)
                break
        else:
            raise ValueError("could not construct a branch challenge")
    return disk, key, nonces


def kit_module(kit):
    spec = importlib.util.spec_from_file_location("kit_guest", kit / "public/guest.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def boot(mod, opt, case, disk, *, options=(), on_step=None):
    """No replay into the guest, one frame at a time. Only trusted baseline here."""
    exe = opt.baseline / "bin/qemu-system-riscv64"
    cmd = mod.command(exe, opt.kit / "guest", disk, case["cpus"])
    env = dict(os.environ, LD_LIBRARY_PATH=str(opt.baseline / "lib"))
    frames = []
    t = time.monotonic()
    def alarm(*_):
        raise TimeoutError(f"no reply from trusted baseline {case['id']}")
    with sp.Popen([*cmd, *options], stdin=sp.PIPE, stdout=sp.PIPE, env=env) as p:
        signal.signal(signal.SIGALRM, alarm)
        signal.alarm(150)
        try:
            def send(line):
                p.stdin.write(line.encode() + b"\n")
                p.stdin.flush()

            def receive():
                data = p.stdout.readline(8192)
                if not data:
                    raise RuntimeError(f"{case['id']} EOF, frames {frames[-5:]}")
                frames.append(data)
                return data

            while receive() != b"@READY 1\n":
                if frames[-1].startswith(b"@"):
                    raise ValueError(frames[-1])
            for i, item in enumerate(case["rounds"], 1):
                prefix = f"{i} {item['nonce']}"
                send("@RUN " + prefix)
                reply = receive()
                m = re.fullmatch(rb"@STEP " + prefix.encode() + rb" 0 ([a-f0-9]{64})\n", reply)
                if not m:
                    raise RuntimeError((case["id"], reply))
                actual = m[1].decode()
                if item["sha256"] != actual:
                    raise ValueError((case["id"], i, item["sha256"], actual))
                if on_step:
                    on_step(i)
            send("@STOP")
            if receive() != f"@DONE {i}\n".encode() or p.stdout.read() or p.wait():
                raise RuntimeError(frames[-5:])
        finally:
            signal.alarm(0)
            if p.poll() is None:
                p.kill()
                p.wait()
    return round(time.monotonic() - t, 3)


def build(root, sysroot, name, variant, small, holdout, *, flags_extra=()):
    flags = ["clang", "--target=riscv64-linux-gnu", "-march=rv64gcv", "-static", "-O2",
             "-ffp-contract=off", "-fuse-ld=lld", f"--sysroot={sysroot}",
             f"--gcc-toolchain={sysroot}/usr", "-Wl,--build-id=none,--gc-sections",
             f"-falign-functions={8 << (variant % 3)}", f"-DHOLDOUT={int(holdout)}",
             "-s", "-Wall", "-Wno-unused-function", "-Wno-unused-parameter"]
    if name == "C2":
        for cmd in range(32):
            sp.run([*flags, f"-DPROGRAM={cmd}", HERE / "short.c", "-o", root / f"cmd{cmd}"],
                   check=True)
    define = "STRESS" if name == "S" else name
    sp.run([*flags, *flags_extra, "-D" + define, f"-DVARIANT={variant}u", f"-DQUICK={int(small)}",
            HERE / "guest.c", "-lnettle", "-lzstd", "-pthread", "-o", root / "run"], check=True)


def prepare(opt, mod, tmp, sysroot, pool, name, master):
    small = opt.suite == "smoke"
    image, key, nonces = identity(master, opt.suite, name)
    cpus = 4 if name[0] in "PS" else 1
    variant = int.from_bytes(key[:4], "little")
    case = dict(id=name, group=name[0], cpus=cpus, disk=image + ".raw",
                variant=variant, rounds=[])
    tree = tmp / image
    disk = tmp / case["disk"]
    if name in ("G1", "G2"):
        import apps
        names = (["libc6", "libc6-dev", "libgcc-s1", "libgcc-15-dev"] + packages.GCC
                 if name == "G1" else ["libc6"] + packages.PYTHON)
        packages.extract(opt.cache, pool, tree, names)
        apps.prepare(name, tree, key)
    if not disk.exists():
        for d in ("tmp", "proc", "dev"):
            (tree / d).mkdir(parents=True, exist_ok=True)
        build(tree, sysroot, image, variant, small, opt.suite == "holdout")
    raw = tmp / f"{name}.results"
    if name == "G1":
        import apps_truth
        result = apps_truth.reference(tree, nonces[0], sysroot=sysroot,
                                      kit=opt.kit, baseline=opt.baseline)
        signature = result[:-512]
        salt = (tree / "salt").read_bytes()
        body = b"".join(signature + apps_truth.expected_rows(salt, token)
                        for token in oracle.tokens(nonces[0], 3))
        Path(str(raw) + ".1").write_bytes(oracle.dispatch(variant, oracle.seed(nonces[0])) + body)
    else:
        oracle.calculate(image, tree, raw, key, nonces, small, opt.suite == "holdout")
    previous = bytes(32)
    for i, nc in enumerate(nonces, 1):
        plain = Path(str(raw) + f".{i}")
        with plain.open("rb") as stream:
            h = hashlib.sha256(struct.pack("<I32s32sI", i, nc.encode(), previous, 15))
            for chunk in iter(lambda: stream.read(1 << 20), b""):
                h.update(chunk)
        previous = h.digest()
        case["rounds"].append(dict(nonce=nc, sha256=mod.digest(nc, previous, cpus)))
        if opt.raw:
            dest = opt.raw / opt.suite
            dest.mkdir(exist_ok=True, parents=True)
            shutil.copyfile(plain, dest / f"{name}-{i}.bin")
    total = sum(f.stat().st_size for f in tree.rglob("*") if not f.is_symlink() and f.is_file())
    if not disk.exists():
        mod.make_disk(tree, disk, max(16, (total * 5 // 4 >> 20) + 16))
    case["disk_sha256"] = packages.sha256(disk)
    for _ in range(2 if name == "G1" else 1):
        elapsed = boot(mod, opt, case, disk)
        print(name, "trusted boot", elapsed, "s", flush=True)
    if not (opt.output / disk.name).exists():
        shutil.copyfile(disk, opt.output / disk.name)
        # The top-level case directory remains private. The runner exposes
        # only the selected read-only image to its unprivileged process.
        (opt.output / disk.name).chmod(0o444)
    return case


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True, help="offline .deb cache")
    parser.add_argument("--kit", type=Path, required=True)
    parser.add_argument("--baseline", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True, help="new private directory")
    parser.add_argument("--suite", required=True, choices=("smoke", "development", "holdout", "official"))
    parser.add_argument("--seed", help="private 32-byte hex seed, defaults to fresh entropy")
    parser.add_argument("--only", nargs="+", choices=ALL, help="diagnostic subset")
    parser.add_argument("--raw", type=Path, help="keep host result buffers here, outside disk")
    opt = parser.parse_args()
    mod = kit_module(opt.kit)
    names = opt.only or (QUICK if opt.suite == "smoke" else ALL)
    opt.output.mkdir(mode=0o700, parents=True, exist_ok=False)
    master = bytes.fromhex(opt.seed) if opt.seed else secrets.token_bytes(32)
    if len(master) != 32:
        raise ValueError("--seed must be 32 bytes")
    (opt.output / "seed.txt").write_text(master.hex() + "\n")
    pool = packages.index(opt.cache)
    meta = dict(suite="diagnostic" if opt.only else opt.suite, cases=[])
    with tempfile.TemporaryDirectory(prefix="rv64-private-") as d:
        tmp = Path(d)
        sysroot = tmp / "cross"
        packages.extract(opt.cache, pool, sysroot, packages.CORE)
        for name in names:
            meta["cases"].append(prepare(opt, mod, tmp, sysroot, pool, name, master))
    (opt.output / "manifest.json").write_text(json.dumps(meta, indent=2) + "\n")
    versions = {n: pool[n]["Version"] for n in packages.CORE + packages.GCC + packages.PYTHON}
    for path in [opt.kit / "guest" / f for f in ("fw_dynamic.bin", "Image", "initramfs.cpio.gz")] + [
            opt.baseline / "bin/qemu-system-riscv64"]:
        versions[path.name] = packages.sha256(path)
    versions["clang"] = sp.check_output(["clang", "--version"], text=True).splitlines()[0]
    (opt.output / "versions.json").write_text(json.dumps(versions, indent=2) + "\n")


if __name__ == "__main__":
    main()
