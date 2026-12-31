"""轻量检查，使用临时记录和短命 Python 子进程。"""

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import limit


class RecordTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.record = Path(directory.name) / "含 空格.json"

    def write_record(self, **fields):
        data = dict(task="sample", cpus=[0], memory_mib=128)
        data.update(fields)
        self.record.write_text(json.dumps(data), encoding="utf-8")

    def test_invalid(self):
        for changes in (dict(cpus=[]), dict(cpus=[-1]), dict(cpus=[64]),
                        dict(cpus=[True]), dict(cpus=[0, 0]), dict(cpus="0"),
                        dict(memory_mib=True), dict(memory_mib=0), dict(memory_mib=1.5),
                        dict(memory_mib=2**44), dict(task=" "), dict(cpu_rate=True),
                        dict(cpu_rate=0), dict(cpu_rate=10001), dict(cpu_rate="500"),
                        dict(cpu_rate=2.1), dict(cuda_visible_devices=-1),
                        dict(cuda_visible_devices="0,1"), dict(cuda_visible_devices=False),
                        dict(cuda_visible_devices=" 0"), dict(cuda_visible_devices="")):
            with self.subTest(**changes):
                self.write_record(**changes)
                with self.assertRaises(ValueError):
                    limit.read_record(self.record)
        self.record.write_text('{"task":"example","cpus":[1]}', encoding="utf-8")
        with self.assertRaises(ValueError):
            limit.read_record(self.record)

    def test_optional_limits(self):
        self.write_record()
        self.assertEqual(limit.read_record(self.record)[3:], (None, None))
        for device in ("0", 0, "21", 21):
            self.write_record(cpu_rate=1000, cuda_visible_devices=device)
            self.assertEqual(limit.read_record(self.record)[3:], (1000, str(device)))


@unittest.skipUnless(sys.platform == "win32" and sys.maxsize > 2**32, "需要 Windows x64")
class JobTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.record = Path(directory.name) / "record.json"
        self.k = limit.kernel()
        self.before = limit.affinity(self.k)
        self.cpu = self.before.bit_length() - 1
        self.write_record(self.cpu, 128)

    def write_record(self, cpu, memory, **optional):
        self.record.write_text(json.dumps(dict(task="sample", cpus=[cpu], memory_mib=memory, **optional)),
                               encoding="utf-8")

    def call(self, *argv):
        return subprocess.run([sys.executable, "-B", "-X", "utf8", limit.__file__,
                               "--record", str(self.record), "--", *argv],
                              cwd=Path(__file__).parent, capture_output=True, encoding="utf-8",
                              timeout=15)

    def test_descendants_and_exit_code(self):
        # 父进程与孙进程都从内核回读所属 Job 的全组内存限制和实际 CPU 掩码。
        probe = ("import limit,sys,json; k=limit.kernel(); j=limit.query_limits(k); "
                 "print(json.dumps([limit.affinity(k),j.affinity,j.job_memory,sys.argv[1:]]),flush=True)")
        program = (probe + "; import subprocess; "
                   "subprocess.check_call([sys.executable,'-B','-c'," + repr(probe) + ",*sys.argv[1:]]); "
                   "sys.exit(37)")
        args = ["with spaces", 'a"b', "", "中文", "--record"]
        result = self.call(sys.executable, "-B", "-c", program, *args)
        self.assertEqual(result.returncode, 37, result.stderr)
        self.assertIn("memory_mib=128", result.stderr)
        rows = [json.loads(line) for line in result.stdout.splitlines()]
        self.assertEqual(rows, [[1 << self.cpu, 1 << self.cpu, 128 << 20, args]] * 2)
        self.assertEqual(limit.affinity(self.k), self.before)

    def test_null_memory(self):
        self.write_record(self.cpu, None)
        result = self.call(sys.executable, "-B", "-c",
                           "import limit;print(limit.query_limits(limit.kernel()).job_memory)")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.strip(), "0")

    def test_workers_can_narrow_but_not_expand_mask(self):
        ids = [i for i in range(64) if self.before & (1 << i)]
        if len(ids) < 3:
            self.skipTest("至少三个可见逻辑处理器")
        self.record.write_text(json.dumps(dict(task="sample", cpus=ids[:2], memory_mib=128)),
                               encoding="utf-8")
        child = ("import ctypes as c,limit; k=limit.kernel(); "
                 "k.SetProcessAffinityMask.argtypes=[c.c_void_p,c.c_size_t]; "
                 f"limit.check(k.SetProcessAffinityMask(-1, {1 << ids[0]})); "
                 "print(limit.affinity(k)); "
                 f"k.SetProcessAffinityMask(-1, {1 << ids[2]}); print(limit.affinity(k))")
        result = self.call(sys.executable, "-B", "-c", child)
        self.assertEqual(result.returncode, 0, result.stderr)
        observed, after = map(int, result.stdout.splitlines())
        self.assertEqual(observed, 1 << ids[0])
        self.assertFalse(after & (1 << ids[2]))

    def test_rate_and_cuda_in_job_only(self):
        rate = 7500 // limit.system_threads(self.k)
        self.write_record(self.cpu, 128, cpu_rate=rate, cuda_visible_devices=0)
        child = ("import os,limit,json; info=limit.query_rate(limit.kernel()); "
                 "print(json.dumps([info.flags,info.rate,os.environ.get('CUDA_VISIBLE_DEVICES')]),flush=True)")
        program = (child + "; import subprocess,sys; "
                   "subprocess.check_call([sys.executable,'-B','-c'," + repr(child) + "])")
        with patch.dict(os.environ, {"CUDA_VISIBLE_DEVICES": "2"}):
            result = self.call(sys.executable, "-B", "-c", program)
            self.assertEqual(os.environ["CUDA_VISIBLE_DEVICES"], "2")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual([json.loads(line) for line in result.stdout.splitlines()],
                         [[limit.CPU_HARD_CAP, rate, "0"]] * 2)
        self.assertIn(f"cpu_rate={rate} cuda_visible_devices=0", result.stderr)

    def test_reject_group_percentage_as_machine_rate(self):
        self.write_record(self.cpu, 128, cpu_rate=7500)
        with patch.object(limit, "system_threads", return_value=16), \
                patch.object(limit, "create_suspended") as create:
            with self.assertRaises(ValueError):
                limit.run(self.record, [sys.executable, "-c", "pass"])
            create.assert_not_called()

    def test_no_uncapped_launch_after_failed_readback(self):
        self.write_record(self.cpu, 128, cpu_rate=5000 // limit.system_threads(self.k))
        with patch.object(limit, "query_rate", return_value=limit.CpuRate()), \
                patch.object(limit, "create_suspended") as create:
            with self.assertRaises(RuntimeError):
                limit.run(self.record, [sys.executable, "-c", "pass"])
            create.assert_not_called()

    def test_unavailable_cpu(self):
        self.write_record(self.cpu, 128)
        with patch.object(limit, "affinity", return_value=0), patch.object(limit, "create_suspended") as create:
            with self.assertRaises(ValueError):
                limit.run(self.record, [sys.executable, "-c", "pass"])
            create.assert_not_called()

    def test_assignment_failure(self):
        marker = self.record.with_name("unexpected.txt")
        with patch.object(limit, "kernel", return_value=self.k), \
                patch.object(self.k, "AssignProcessToJobObject", return_value=0), \
                patch.object(self.k, "ResumeThread") as resume:
            with self.assertRaises(OSError):
                limit.run(self.record, [sys.executable, "-c", f"open({str(marker)!r},'w').close()"])
            resume.assert_not_called()
            self.assertFalse(marker.exists())

    def test_executable_required(self):
        for command in ("missing-limit-test.exe", "wsl.exe"):
            self.assertEqual(self.call(command).returncode, 2)


if __name__ == "__main__":
    unittest.main()
