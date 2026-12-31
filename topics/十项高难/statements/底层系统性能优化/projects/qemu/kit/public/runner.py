"""Single-process public test runner. Kernel, disk and input preparation are untimed."""
from contextlib import contextmanager
import os
from pathlib import Path
import re
import signal
import subprocess
import tempfile
import time

from guest import GUEST, command

MICRO = 64 << 20
LINUX = 2 << 30
GUEST_ERRORS = {
    1: "内核或架构不符", 2: "在线核数不符", 3: "挂载临时目录失败",
    4: "工作盘挂载或只读检查失败，请检查 ext4 根目录下的 run",
    5: "工作盘子目录挂载失败", 6: "进入 /tmp 失败", 7: "读串口设置失败",
    8: "写串口设置失败", 9: "创建管道失败", 10: "创建工作进程失败",
    11: "接收串口输入失败", 12: "发送 READY 失败", 13: "RUN 命令错误",
    14: "工作进程已关闭输入", 15: "未收到 32 字节，请检查 /work/run 的执行、断言和输出",
    16: "发送 STEP 失败", 17: "工作进程有多余输出", 18: "工作进程异常退出",
    19: "发送 DONE 失败",
}


def machine(exe, disk, cpus, bare):
    if not bare:
        return command(exe, GUEST, disk, cpus)
    return [str(exe), "-no-user-config", "-nodefaults", "-display", "none",
            "-monitor", "none", "-nic", "none", "-chardev", "stdio,id=uart0,mux=off,signal=off",
            "-serial", "chardev:uart0", "-machine", "virt,memory-backend=mem", "-object",
            "memory-backend-ram,id=mem,size=64M,prealloc=on,merge=off", "-m", "64M",
            "-cpu", "rva23s64", "-smp", "1", "-accel", "tcg,thread=multi",
            "-bios", "none", "-kernel", str(disk), "-no-reboot"]


@contextmanager
def resources():
    """Use a fresh v2 group when delegated. Otherwise show wait4 RSS explicitly."""
    root = os.environ.get("QEMU_CHECK_CGROUP", "/sys/fs/cgroup")
    cg = None
    try:
        cg = Path(tempfile.mkdtemp(dir=root, prefix="qemu-public-"))
        (cg/"memory.max").write_text(str(4 << 30))
        (cg/"memory.swap.max").write_text("0")
        (cg/"memory.peak").read_text()
    except OSError:
        if cg:
            cg.rmdir()
        cg = None
    try:
        yield cg
    finally:
        if cg:
            if "populated 1" in (cg/"cgroup.events").read_text():
                (cg/"cgroup.kill").write_text("1")
                for _ in range(100):
                    if "populated 0" in (cg/"cgroup.events").read_text():
                        break
                    time.sleep(.01)
            cg.rmdir()


def clock():
    return time.clock_gettime_ns(time.CLOCK_MONOTONIC_RAW)


def timeout(*_):
    raise TimeoutError("超过本次自测时限")


def run(out, disk, cpus, inputs, expected, bare, seconds):
    exe = out/"bin/qemu-system-riscv64"
    if not os.access(exe, os.X_OK):
        raise RuntimeError(f"找不到可执行文件 {exe}，请检查构建结果")
    argv = machine(exe, disk, cpus, bare)
    env = dict(os.environ, LD_LIBRARY_PATH=str(out/"lib"))
    files = [exe, disk]
    if not bare:
        files += [GUEST/name for name in ("fw_dynamic.bin", "Image", "initramfs.cpio.gz")]
    for path in files:
        with path.open("rb") as f:
            while f.read(1 << 20):
                pass

    def receive():
        line = p.stdout.readline(4096)
        when = clock()
        if not line:
            raise ValueError(f"串口提前关闭，末行 {last!r}")
        if re.fullmatch(rb"@ERROR \d\d\r?\n", line):
            code = int(line[7:9])
            raise ValueError(f"客体错误 {code}，{GUEST_ERRORS.get(code, '未知错误')}")
        return line, when

    def send(line):
        p.stdin.write(line.encode("ascii") + b"\n")
        p.stdin.flush()

    results, steps = [], []
    stage = "启动"
    last = b""
    with resources() as cg:
        def enter():
            (cg/"cgroup.procs").write_text("0")

        start = clock()
        p = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                             start_new_session=True, env=env, preexec_fn=enter if cg else None)
        old = signal.signal(signal.SIGALRM, timeout)
        signal.setitimer(signal.ITIMER_REAL, seconds)
        try:
            if bare:
                stage = "裸机输出"
                line, last_time = receive()
                if not re.fullmatch(rb"@BARE [0-9a-f]{16}\n", line):
                    raise ValueError(f"收到 {line[:200]!r}")
                results.append(line[6:-1].decode())
                if expected and results != expected:
                    raise ValueError(f"实得 {results}，预期 {expected}")
                ready = start
                steps.append((last_time - start)/1e6)
            else:
                while True:
                    last, ready = receive()
                    if last == b"@READY 1\n":
                        break
                    if last.startswith(b"@"):
                        raise ValueError(f"收到 {last[:200]!r}")
                last_time = ready
                for i, nonce in enumerate(inputs, 1):
                    stage = f"第 {i} 轮 nonce={nonce}"
                    send(f"@RUN {i} {nonce}")
                    last, when = receive()
                    steps.append((when - last_time)/1e6)
                    last_time = when
                    prefix = f"@STEP {i} {nonce} 0 ".encode()
                    if not re.fullmatch(prefix+rb"[0-9a-f]{64}\n", last):
                        raise ValueError(f"收到 {last[:200]!r}")
                    value = last[len(prefix):-1].decode()
                    if expected and value != expected[i-1]:
                        raise ValueError(f"实得 {value}，预期 {expected[i-1]}")
                    results.append(value)
                stage = "停止"
                send("@STOP")
                last, _ = receive()
                if last != f"@DONE {len(inputs)}\n".encode():
                    raise ValueError(f"收到 {last[:200]!r}")
            stage = "关机"
            if p.stdout.read(1):
                raise ValueError("结束消息后有额外输出")
            _, status, usage = os.wait4(p.pid, 0)
            p.returncode = os.waitstatus_to_exitcode(status)
            if p.returncode:
                raise ValueError(f"退出码 {p.returncode}")
            if cg:
                while "populated 1" in (cg/"cgroup.events").read_text():
                    time.sleep(.001)
            end = clock()
            peak = int((cg/"memory.peak").read_text()) if cg else usage.ru_maxrss*1024
        except (ValueError, OSError) as exc:
            raise RuntimeError(f"{stage}，已过 {(clock()-start)/1e6:.1f} ms，{exc}") from exc
        finally:
            signal.setitimer(signal.ITIMER_REAL, 0)
            signal.signal(signal.SIGALRM, old)
            if p.returncode is None:
                try:
                    os.killpg(p.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                p.wait()
            p.stdin.close()
            p.stdout.close()
    return dict(results=results, elapsed_ms=(end-start)/1e6, boot_ms=(ready-start)/1e6,
                steps_ms=steps, shutdown_ms=(end-last_time)/1e6,
                memory_source="memory.peak" if cg else "wait4/RSS",
                peak_bytes=peak, extra_bytes=peak-(MICRO if bare else LINUX))
