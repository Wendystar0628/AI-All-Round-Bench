"""Supervised GTP v2 process. Only the standard library is used."""
import math
import os
import queue
import re
import signal
import subprocess
import threading
import time
from dataclasses import dataclass

from go_board import KOMI


@dataclass(frozen=True)
class EngineSpec:
    argv: list[str]
    cwd: str | None = None
    cpus: list[int] | None = None
    env: dict[str, str] | None = None
    startup_timeout: float | None = None
    move_timeout: float | None = None
    memory_limit_mib: int | None = None
    display_name: str | None = None

    def __post_init__(self):
        if isinstance(self.argv, (str, bytes)) or not self.argv:
            raise ValueError("argv must be a nonempty sequence of arguments")
        if self.cpus is not None and (not self.cpus or any(
                not isinstance(cpu, int) or not 0 <= cpu < (os.cpu_count() or 1) for cpu in self.cpus)):
            raise ValueError("invalid CPU affinity")
        if self.memory_limit_mib is not None and (
                not isinstance(self.memory_limit_mib, int) or self.memory_limit_mib < 1):
            raise ValueError("memory_limit_mib must be a positive integer")
        for timeout in (self.startup_timeout, self.move_timeout):
            if timeout is not None and (not math.isfinite(timeout) or timeout <= 0):
                raise ValueError("timeouts must be positive and finite")


class EngineFailure(Exception):
    def __init__(self, reason, detail):
        super().__init__(detail)
        self.reason = reason


class Engine:
    def __init__(self, spec, seed):
        self.process = None
        self.job = None
        self.worker = None
        self.commands = queue.SimpleQueue()
        self.answers = queue.SimpleQueue()
        self.sequence = 0
        self.can_quit = False
        self.last_command = "launch"
        self.last_elapsed = 0.0
        self.name = os.path.basename(str(spec.argv[0]))
        self.version = ""
        env = dict(os.environ)
        env.update(spec.env or {})
        env["GO_MATCH_SEED"] = str(seed)
        options = {}
        if os.name == "nt":
            from win_job import Job
            self.job = Job(spec.cpus, spec.memory_limit_mib)
            options["creationflags"] = subprocess.IDLE_PRIORITY_CLASS | subprocess.CREATE_NO_WINDOW | 0x4
        else:
            if spec.memory_limit_mib is not None:
                raise ValueError("process-tree memory limit requires Windows Job Objects")
            options["start_new_session"] = True
        try:
            try:
                self.process = subprocess.Popen(
                    spec.argv, cwd=spec.cwd, env=env, stdin=subprocess.PIPE,
                    stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, **options)
            except OSError as exc:
                raise EngineFailure("start_failure", str(exc)) from exc
            if self.job is not None:
                self.job.attach_and_start(self.process)
            elif os.name == "posix":
                os.setpriority(os.PRIO_PROCESS, self.process.pid, 19)
                if spec.cpus is not None:
                    os.sched_setaffinity(self.process.pid, spec.cpus)
            self.worker = threading.Thread(target=self._serve, name=f"GTP-{self.process.pid}", daemon=True)
            self.worker.start()
        except BaseException:
            self.close()
            raise

    def _response(self, sequence):
        # Bound malformed output without waiting indefinitely for a newline or an end marker.
        limit = 128 * 1024
        total = 0
        head = None
        lines = []
        while True:
            line = self.process.stdout.readline(limit + 1)
            if not line:
                raise EngineFailure("crash", f"stdout closed, exit code {self.process.poll()}")
            total += len(line)
            if total > limit:
                raise EngineFailure("protocol_error", "GTP response exceeded 128 KiB")
            line = line.rstrip(b"\r\n")
            if head is None:
                if not line:
                    continue
                head = re.fullmatch(rb"([=?])([0-9]+)(?:[ \t]+(.*))?", line)
                if head is None or head[2] != str(sequence).encode("ascii"):
                    raise EngineFailure("protocol_error", "invalid GTP response header or command ID")
                lines.append(head[3] or b"")
            elif line:
                lines.append(line)
            else:
                payload = b"\n".join(lines).decode("utf-8", errors="replace").strip()
                if head[1] == b"?":
                    raise EngineFailure("protocol_error", f"command rejected: {payload[:500]}")
                return payload

    def _serve(self):
        while True:
            request = self.commands.get()
            if request is None:
                return
            sequence, command = request
            try:
                self.process.stdin.write(f"{sequence} {command}\n".encode("ascii"))
                self.process.stdin.flush()
                reply = self._response(sequence)
            except EngineFailure as exc:
                reply = exc
            except (OSError, ValueError) as exc:
                reply = EngineFailure("crash", str(exc))
            self.answers.put((time.perf_counter(), reply))
            if isinstance(reply, Exception):
                return

    def ask(self, command, timeout):
        self.last_command = command
        self.can_quit = False
        self.sequence += 1
        start = time.perf_counter()
        message = f"{command}: timed out after {max(0.0, timeout):.3f}s"
        self.commands.put((self.sequence, command))
        try:
            end, reply = self.answers.get(timeout=max(0.0, timeout - (time.perf_counter() - start)))
        except queue.Empty:
            self.last_elapsed = time.perf_counter() - start
            raise EngineFailure("timeout", message) from None
        self.last_elapsed = end - start
        if self.last_elapsed > timeout:
            raise EngineFailure("timeout", message)
        if isinstance(reply, EngineFailure):
            raise EngineFailure(reply.reason, f"{command}: {reply}") from reply
        self.can_quit = command != "quit"
        return reply

    def initialize(self, deadline):
        def ask(command):
            return self.ask(command, deadline - time.perf_counter())

        if ask("protocol_version") != "2":
            raise EngineFailure("protocol_error", "protocol_version must return 2")
        for command in ("name", "version"):
            value = ask(command)
            if not value or "\n" in value:
                raise EngineFailure("protocol_error", f"invalid {command}")
            setattr(self, command, value[:512])
        for command in ("boardsize 19", "clear_board", f"komi {KOMI:g}"):
            if ask(command):
                raise EngineFailure("protocol_error", f"{command}: expected empty success response")

    def close(self):
        if self.can_quit and self.process.poll() is None:
            # Permit orderly teardown and flushing on normal completion. Broken GTP
            # pipes and hung players go directly to process-tree termination.
            try:
                self.ask("quit", 0.25)
                self.process.wait(timeout=0.25)
            except (EngineFailure, subprocess.TimeoutExpired):
                pass
        self.can_quit = False
        self.commands.put(None)
        if self.job:
            self.job.close()
        if self.process is None:
            return
        if os.name == "posix":
            try:
                os.killpg(self.process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        if self.process.poll() is None:
            # Also handles failed job attachment while the initial thread was suspended.
            self.process.kill()
        self.process.wait()
        if self.worker is not None:
            self.worker.join()
        self.process.stdin.close()
        self.process.stdout.close()

