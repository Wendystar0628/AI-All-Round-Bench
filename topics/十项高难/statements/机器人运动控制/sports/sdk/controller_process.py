"""Run a local controller in a separate process with numeric-only action replies.

The Windows Job caps commit and accounts for all child processes. This is not an
OS security sandbox. Never load untrusted code under an administrative account.
"""
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
import time

import numpy as np
from .actions import packet_for
from .world import WorldError, _plain

RESET_TIMEOUT = 90.
STEP_TIMEOUT = 15.
INIT_CPU = 30.
CPU_BASE = 1.
CPU_FRAME = .005


class ControllerError(Exception):
    def __init__(self, reason, message):
        super().__init__(message)
        self.reason = reason


class Controller:
    # Practice uses the published baseline. Only the judge's host selects the allowance.
    step_cpu_multiplier = 1

    @property
    def step_cpu_limit_s(self):
        return round(self.step_cpu_multiplier * (CPU_BASE + self.requests * CPU_FRAME), 7)

    def __init__(self, answer, log_path):
        self.answer = Path(answer).resolve()
        self.log_path = log_path
        self.job = None
        self.proc = None
        self.ready = False
        self.calls = self.requests = 0
        self.init_cpu = self.control_cpu = 0.
        self.cpu_by_request = []
        self.expired = None
        self.lock = threading.Lock()
        self.deadline = None
        self.stopped = threading.Event()
        self.thread = None

    def _launch(self):
        env = dict(os.environ)
        for k in ("MKL_NUM_THREADS", "OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS",
                  "NUMEXPR_NUM_THREADS", "BLIS_NUM_THREADS"):
            env[k] = "1"
        script = Path(__file__).with_name("_controller.py")
        with self.log_path.open("wb") as output:
            self.proc = subprocess.Popen(
                [sys.executable, "-I", "-B", "-X", "utf8", "-u", str(script)],
                cwd=self.answer, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=output,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), env=env, bufsize=65536)
        if sys.platform == "win32":
            from ._job import ControllerJob
            self.job = ControllerJob(self.proc)

    def __enter__(self):
        if not (self.answer / "controller.py").is_file():
            raise ControllerError("controller_error", "Missing controller.py")
        try:
            self._launch()
            self.thread = threading.Thread(target=self._watch, daemon=True)
            self.thread.start()
            return self
        except BaseException:
            if self.proc is not None:
                self.proc.kill()
                self.proc.wait()
            if self.job:
                self.job.close()
            raise

    def _watch(self):
        while not self.stopped.wait(.05):
            with self.lock:
                if self.deadline is None or time.monotonic() <= self.deadline:
                    continue
                self.expired = "step" if self.ready else "initialization"
                if self.job:
                    self.job.kill()
                elif self.proc.poll() is None:
                    self.proc.kill()
                return

    def __exit__(self, *exc):
        with self.lock:
            self.deadline = None
        self.stopped.set()
        self.thread.join()
        try:
            if self.job:
                self.job.close()
            elif self.proc.poll() is None:
                self.proc.terminate()
            self.proc.wait(timeout=5)
        finally:
            try:
                self.proc.stdin.close()
            except OSError:
                pass
            self.proc.stdout.close()

    def _request(self, payload, count):
        raw = json.dumps(payload, ensure_ascii=False, allow_nan=False, default=_plain,
                         separators=(",", ":")).encode("utf8") + b"\n"
        with self.lock:
            self.deadline = time.monotonic() + (STEP_TIMEOUT if self.ready else RESET_TIMEOUT)
        packet, error = b"", None
        booted = self.ready
        try:
            self.proc.stdin.write(raw)
            self.proc.stdin.flush()
            if not self.ready:
                # A broken SDK/interpreter must not be marked as a failed submission.
                booted = self.proc.stdout.read(2) == b"RD"
            packet = self.proc.stdout.read(count)
        except OSError as exc:
            error = exc
        finally:
            with self.lock:
                late = time.monotonic() > self.deadline
                self.deadline = None
        if not booted:
            raise WorldError("Controller runtime failed before loading controller.py; see controller.log") from error
        if self.job:
            if not self.ready:
                self.init_cpu = self.job.elapsed()
            else:
                # Windows job times have 100 ns resolution. Preserve inclusive
                # frame limits even when subtracting a long initialization time.
                self.control_cpu = round(self.job.elapsed() - self.init_cpu, 7)
                self.cpu_by_request.append(self.control_cpu)
        # A killed worker can report EOF or a broken pipe. Classify the cause first.
        if self.expired or late:
            stage = "step" if self.ready else "initialization"
            raise ControllerError("budget", f"controller {stage} response timeout")
        if self.init_cpu > INIT_CPU:
            raise ControllerError("budget", "initialization exceeded 30 CPU seconds")
        if self.control_cpu > self.step_cpu_limit_s:
            raise ControllerError("budget", "cumulative controller CPU limit")
        if error is not None:
            raise ControllerError("controller_error", f"controller channel: {error}") from error
        if len(packet) != count:
            raise ControllerError("controller_error", "early exit, see controller.log")
        return packet

    def reset(self, course):
        self.event = course.get("event", "obstacle")
        self.action_packet = packet_for(self.event)
        packet = self._request({"course": course}, 2)
        if packet != b"OK":
            raise ControllerError("controller_error", "startup failed")
        self.ready = True

    def step(self, observation):
        self.requests += 1
        packet = self._request(observation, self.action_packet.size)
        array = np.frombuffer(packet, dtype="<f8")
        if not np.isfinite(array).all():
            raise ControllerError("invalid_action", "invalid action, see controller.log")
        result = {"target": array[:43], "feedforward": array[43:86]}
        if self.event == "bmx":
            if not 0. <= array[86] <= 1.:
                raise ControllerError("invalid_action", "brake outside [0, 1]")
            result["brake"] = float(array[86])
        self.calls += 1
        return result
