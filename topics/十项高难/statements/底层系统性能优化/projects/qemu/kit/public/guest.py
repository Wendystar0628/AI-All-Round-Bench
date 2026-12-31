"""Common RV64 image preparation and machine command."""
import gzip
import hashlib
from pathlib import Path
import struct
import subprocess
import tempfile

PUBLIC = Path(__file__).resolve().parent
GUEST = PUBLIC.parent / "guest"
CASES = ("boot", "mixed", "smp", "pages", "switch")


def command(exe, guest, disk, cpus):
    guest = Path(guest).resolve()
    disk = Path(disk).resolve()
    if "," in str(disk):
        raise ValueError("工作盘路径不能包含逗号")
    return [str(Path(exe).absolute()), "-no-user-config", "-nodefaults", "-display", "none",
            "-monitor", "none", "-nic", "none", "-chardev", "stdio,id=uart0,mux=off,signal=off",
            "-serial", "chardev:uart0", "-machine", "virt,memory-backend=mem", "-object",
            "memory-backend-ram,id=mem,size=2G,prealloc=on,merge=off", "-m", "2G",
            "-cpu", "rva23s64", "-smp", str(cpus), "-accel", "tcg,thread=multi",
            "-bios", str(guest/"fw_dynamic.bin"), "-kernel", str(guest/"Image"),
            "-initrd", str(guest/"initramfs.cpio.gz"),
            "-append", "console=ttyS0,115200n8 quiet loglevel=0 rdinit=/init panic=-1",
            "-drive", f"if=none,id=work,format=raw,file={disk},readonly=on",
            "-device", "virtio-blk-device,drive=work", "-no-reboot"]


def digest(nonce, result, cpus):
    if len(result) != 32:
        raise ValueError("每轮结果应为 32 字节")
    return hashlib.sha256(nonce.encode("ascii") + result + struct.pack("<Q", cpus)).hexdigest()


def compile_rv(source, output, flags=()):
    subprocess.run(["clang", "--target=riscv64-linux-gnu", "-march=rv64gc", "-mabi=lp64d",
                    "-mno-relax", "-fuse-ld=lld", "-nostdlib", "-static", "-ffreestanding",
                    "-fno-stack-protector", "-O2", "-Wl,--build-id=none", "-I", PUBLIC,
                    *flags, "-o", output, source, PUBLIC/"string.c"], check=True)


def make_disk(root, disk, size=16):
    """Build a raw ext4 disk in MiB. No host mount or elevated rights needed."""
    Path(root, "run").chmod(0o755)
    with Path(disk).open("wb") as f:
        f.truncate(size << 20)
    subprocess.run(["mke2fs", "-q", "-F", "-t", "ext4", "-d", root, disk], check=True)


def initramfs(init):
    data = bytearray()
    entries = [(name, 0o040755, 0, 0, b"") for name in ("dev", "proc", "tmp", "work")]
    entries += [("dev/console", 0o020600, 5, 1, b""), ("init", 0o100755, 0, 0, init),
                ("TRAILER!!!", 0, 0, 0, b"")]
    for ino, (name, mode, major, minor, content) in enumerate(entries, 1):
        fields = (ino, mode, 0, 0, 1, 0, len(content), 0, 0, major, minor, len(name)+1, 0)
        data += ("070701" + "".join(f"{x:08x}" for x in fields) + name + "\0").encode()
        data += bytes(-len(data) % 4)
        data += content
        data += bytes(-len(data) % 4)
    return gzip.compress(data + bytes(-len(data) % 512), mtime=0)


def setup():
    with tempfile.TemporaryDirectory() as scratch:
        work = Path(scratch)
        compile_rv(PUBLIC/"init.c", work/"init")
        (GUEST/"initramfs.cpio.gz").write_bytes(initramfs((work/"init").read_bytes()))
        tree = work/"tree"
        tree.mkdir()
        (tree/"data").write_bytes((PUBLIC/"input.txt").read_bytes())
        for name in CASES:
            compile_rv(PUBLIC/f"{name}.c", tree/"run")
            make_disk(tree, PUBLIC/f"{name}.raw")


if __name__ == "__main__":
    setup()
