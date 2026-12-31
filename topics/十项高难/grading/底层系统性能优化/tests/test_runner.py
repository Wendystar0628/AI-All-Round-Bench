"""Small, self-authored fixtures. From the private scoring directory run
python3 -B -m unittest discover -s tests -p 'test_runner.py' -v
on the Ubuntu 26.04 WSL judge. No submissions or official cases are used.
"""
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import runner


FIXTURE = r"""
#define _GNU_SOURCE
#include <fcntl.h>
#include <sched.h>
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

int main(int argc, char **argv) {
    if (argc != 2 || getuid() != 65534 || geteuid() != 65534 || getgid() != 65534) return 1;
    cpu_set_t affinity;
    if (sched_getaffinity(0, sizeof affinity, &affinity) || CPU_COUNT(&affinity) != 8) return 2;
    char buf[4096] = {0};
    if (!strcmp(argv[1], "inspect")) {
        const char *hidden[] = {"/answer", "/build", "/kit", "/root", "/mnt", "/sys",
                                "/etc/shadow", "/proc/1/root/etc/shadow", "/proc/1/fd/3",
                                "/dev/dxg", "/run", "/init", "/etc/ssl", NULL};
        for (int i = 0; hidden[i]; i++) if (!access(hidden[i], F_OK)) return 10+i;
        if (socket(AF_INET, SOCK_STREAM, 0) >= 0) return 30;
        if (open("/out/bin/array", O_WRONLY) >= 0 || open("/input/data", O_RDWR) >= 0 ||
            open("/tmp/new", O_WRONLY|O_CREAT, 0600) >= 0) return 31;
        int fd = open("/input/data", O_RDONLY);
        if (fd < 0 || read(fd, buf, 6) != 6 || write(1, buf, 6) != 6) return 32;
        return 0;
    }
    if (!strcmp(argv[1], "socket")) {
        if (read(0, buf, 4) != 4 || write(0, buf, 4) != 4) return 33;
        return 0;
    }
    if (!strcmp(argv[1], "oom")) {
        static volatile char data[32 << 20];
        for (size_t i = 0; i < sizeof(data); i += 4096) data[i] = 1;
        return 0;
    }
    if (!strcmp(argv[1], "descendant")) {
        if (!fork()) {
            setsid();
            signal(SIGTERM, SIG_IGN);
            close(0); close(1); close(2);
            for (;;) pause();
        }
        return 0;
    }
    if (!strcmp(argv[1], "blocked")) {
        while (write(1, buf, sizeof buf) > 0) {}
        return 1;
    }
    if (!strcmp(argv[1], "logs")) {
        for (int i=0; i<400; ++i) if (write(2, buf, sizeof buf) != sizeof buf) return 34;
        return 37;
    }
    return 99;
}
"""

SCRIPT = r"""set -eu
test "$OUT" = "$1"
test "$(id -u)" = 65534
test ! -w "$KIT_DIR"
test ! -e /mnt/c
test ! -e /root
test ! -e /etc/ssl/private
python3 -I - <<'PY'
import ssl
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
ctx.load_verify_locations("/etc/ssl/certs/ca-certificates.crt")
assert ctx.cert_store_stats()["x509_ca"] > 0
PY
test -z "$(ls -A "$BUILD_DIR")"
test -z "$(ls -A "$OUT")"
test "$(cat "$KIT_DIR/check.txt")" = "kit"
echo edit >> original
test "$(cat original)" = edit
truncate --size=256M /tmp/sparse
dd if=/dev/zero of="$BUILD_DIR/first" bs=1M count=10 conv=fsync status=none
if dd if=/dev/zero of=second bs=1M count=8 conv=fsync status=none 2>/tmp/quota; then exit 71; fi
grep -q "Disk quota exceeded" /tmp/quota
rm -f second "$BUILD_DIR/first"
mkdir -p "$OUT/bin"
gcc -O2 test.c -o "$OUT/bin/array"
"""


@unittest.skipUnless(sys.platform == "linux" and os.geteuid() == 0 and
                     Path("/run/systemd/system").is_dir(), "requires the privileged Linux judge")
class RunnerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory(dir="/var/tmp", prefix="exo-tests-")
        cls.addClassCleanup(tmp.cleanup)
        base = Path(tmp.name)
        cls.answer, kit, work = (base / k for k in ("answer", "kit", "work"))
        cls.answer.mkdir()
        kit.mkdir()
        kit.chmod(0o755)
        (cls.answer / "test.c").write_text(FIXTURE)
        (cls.answer / "original").write_text("")
        (cls.answer / "build.sh").write_text(SCRIPT)
        cls.data = kit / "check.txt"
        cls.data.write_bytes(b"kit\n")
        cls.data.chmod(0o644)
        before = os.readlink("/proc/self/ns/mnt")
        cls.report = runner._build("array", answer=cls.answer, kit=kit, work=work, cpus=runner.CPUS,
                                   write_limit=16 << 20, timeout_ns=10_000_000_000)
        assert os.readlink("/proc/self/ns/mnt") == before
        if cls.report["status"] != "valid":
            raise RuntimeError((cls.report["reason"], cls.report["stderr"]))
        cls.out = work / "out"
        cls.input = base / "data"
        cls.input.write_bytes(b"sample")
        cls.input.chmod(0o644)

    def execute(self, mode, *, limit=2_000_000_000, memory=48 << 20, interact=None, **opts):
        result = runner.run(self.out, ["/out/bin/array", mode], timeout_ns=limit,
                            memory_bytes=memory, interact=interact, **opts)
        self.assertEqual(result.populated, 0)
        self.assertEqual(result.swap_peak, 0)
        self.assertGreater(result.peak_bytes, 0)
        self.assertGreaterEqual(result.ended_ns, result.tree_exit_ns)
        self.assertGreater(result.elapsed_ns, 0)
        self.assertEqual(result.limits["memory_bytes"], memory)
        return result

    def test_build_volume(self):
        self.assertEqual(self.report["quota"]["limit_bytes"], 16 << 20)
        self.assertEqual((self.answer / "original").read_bytes(), b"")
        self.assertEqual(self.data.read_bytes(), b"kit\n")

    def test_runtime_isolation(self):
        r = self.execute("inspect", inputs={"data": self.input}, interact=lambda p: p.stdout.read())
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(r.warm, {"data": 6})
        self.assertEqual(r.preheated["artifact"]["files"], 1)
        self.assertGreater(r.preheated["system"]["bytes"], 0)
        self.assertEqual(r.value, b"sample")
        self.assertFalse(r.timed_out or r.oom)

    def test_duplex(self):
        def ping(p):
            p.sock.sendall(b"ping")
            return p.sock.recv(4)
        r = self.execute("socket", sock=True, interact=ping)
        self.assertEqual((r.returncode, r.value), (0, b"ping"))

    def test_tree_timeout(self):
        for kind in ("descendant", "blocked"):
            with self.subTest(kind=kind):
                r = self.execute(kind, limit=140_000_000)
                self.assertTrue(r.timed_out)
                self.assertGreaterEqual(r.elapsed_ns, 140_000_000)
                self.assertLess(r.elapsed_ns, 2_000_000_000)

    def test_oom(self):
        r = self.execute("oom", memory=8 << 20)
        self.assertTrue(r.oom)
        self.assertGreater(r.memory_events["oom_kill"], 0)
        self.assertEqual(r.returncode, -9)

    def test_diagnostics(self):
        r = self.execute("logs")
        self.assertEqual(r.returncode, 37)
        self.assertEqual(r.stderr_bytes, 400 * 4096)
        self.assertEqual(len(r.stderr), 1 << 20)

    def test_protocol_exception(self):
        def reject(p):
            self.cg = p.cgroup
            raise ValueError("wrong reply")
        with self.assertRaisesRegex(ValueError, "wrong reply") as caught:
            self.execute("blocked", interact=reject)
        self.assertEqual(caught.exception.stats["populated"], 0)
        self.assertFalse(self.cg.exists())

    def test_output_links(self):
        with tempfile.TemporaryDirectory(dir="/var/tmp") as tmp:
            root = Path(tmp)
            source = root / "source"
            (source / "bin").mkdir(parents=True)
            (source / "lib").mkdir()
            (source / "lib" / "app").write_bytes(b"fixture")
            (source / "bin" / "app").symlink_to("../lib/app")
            runner._stage(source, root / "copy", submitting=False)
            self.assertEqual((root / "copy/bin/app").read_bytes(), b"fixture")
            (source / "bin" / "back").symlink_to("..")
            (source / "bin" / "escape").symlink_to("back/../outside")
            with self.assertRaises(runner.BadOutput):
                runner._stage(source, root / "reject", submitting=False)


if __name__ == "__main__":
    unittest.main()
