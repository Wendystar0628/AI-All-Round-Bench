"""Smoke-test a local run.cmd with the same GTP reader and board as arena.py."""
import argparse
from pathlib import Path
import subprocess
import sys
import time

from arena import available_cpus, local_engine
from go_board import Board, normalize_vertex
from gtp_engine import Engine, EngineFailure
from practice_kata import is_practice

REQUIRED = ("protocol_version", "name", "version", "known_command", "list_commands",
            "quit", "boardsize", "clear_board", "komi", "play", "genmove")


def check_side(spec, side):
    started = time.perf_counter()
    engine = Engine(spec, 1)
    try:
        engine.initialize(started + 60)
        startup = time.perf_counter() - started
        board = Board()
        if side == "W":
            if engine.ask("play B D4", 1):
                raise ValueError("play 的成功回应应当没有正文")
            board.play("B", "D4")
        move = engine.ask("genmove " + side, 1)
        elapsed = engine.last_elapsed
        if move.lower() != "resign":
            board.play(side, normalize_vertex(move))
            if side == "B" and move.lower() != "pass" and engine.ask("play W pass", 1):
                raise ValueError("play W pass 的成功回应应当没有正文")

        # Auxiliary checks follow the first move so they cannot warm up the engine.
        commands = set(engine.ask("list_commands", 5).splitlines())
        missing = [name for name in REQUIRED if name not in commands]
        if missing:
            raise ValueError("list_commands 缺少 " + ", ".join(missing))
        for name in (*REQUIRED, "unknown_gtp_test_command"):
            response = engine.ask("known_command " + name, 5)
            if response.lower() != str(name in commands).lower():
                raise ValueError(f"known_command {name} 返回了 {response!r}")
        if engine.ask("quit", 5):
            raise ValueError("quit 的成功回应应当没有正文")
        engine.process.wait(timeout=5)
        print(f"{side}  {engine.name} {engine.version}  启动 {startup:.3f}s  "
              f"genmove {move} ({elapsed:.3f}s)")
    finally:
        engine.close()


def main():
    parser = argparse.ArgumentParser(description="本地检查 GTP 入口、必需命令和黑白首手，不评棋力")
    parser.add_argument("engine", type=Path, nargs="?", default=Path("engine"),
                        help="含 run.cmd 的目录或该启动脚本，默认 .\\engine")
    parser.add_argument("--example", action="store_true", help="仅检查随题随机示例")
    args = parser.parse_args()
    target = args.engine
    if args.example:
        target = Path(__file__).with_name("random_engine.py")
    else:
        if target.is_dir():
            target /= "run.cmd"
        if target.name.lower() != "run.cmd" or is_practice(target):
            parser.error("请选择自己的 engine 目录或 run.cmd")
    try:
        cpus = [cpu for cpu in available_cpus() if cpu < 16]
        if not cpus:
            raise ValueError("当前进程无法使用 0–15 号处理器")
        spec = local_engine(target, cpus)
        for side in ("B", "W"):
            check_side(spec, side)
    except (OSError, ValueError, EngineFailure, subprocess.TimeoutExpired) as exc:
        print(f"接口检查未通过：{exc}", file=sys.stderr)
        return 1
    print("两次独立启动的接口检查通过。此检查不覆盖整局，也不检查提交规则。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
