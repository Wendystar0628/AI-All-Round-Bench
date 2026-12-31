#!/usr/bin/env python3
r"""接着走工具
  python sokoban\tools\play.py 01             查看当前局面
  python sokoban\tools\play.py 01 --back 5    撤回最后 5 步，不保留注释

追加时，在题号后输入一段指令。首次通关只保存到通关那一步。
此前若遇非法移动、格式错误或死局警告，新段整段不写入。
未触发警告不保证可解。退出码 0 正常，1 走不了，2 格式或读取错误，3 死局警告。
"""
import argparse
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from check import parse_prefix, read_route, simulate  # noqa: E402
from board import display  # noqa: E402


def show(pid, result, title):
    print(f"{title}｜共 {result['moves_done']} 步，{result['pushes_done']} 推｜归位 {result['boxes_on_goal']}/{result['total_boxes']}")
    display(pid, result)


def write_route(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def wrap(moves: str, width: int = 60) -> str:
    return "\n".join(moves[i:i + width] for i in range(0, len(moves), width)) + ("\n" if moves else "")


def appended_text(raw, text, moves, fmt, count):
    """整段保存时保留原有写法。中途通关时只追加实际执行的单步。"""
    sep = "" if not raw or raw.endswith("\n") else "\n"
    added = moves[:count] if fmt or count < len(moves) else text.strip()
    return raw + sep + added + "\n"


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("puzzle", choices=[f"{i:02d}" for i in range(1, 10)], help="两位关卡编号")
    p.add_argument("moves", nargs="?", default="", help="接着走的指令串")
    p.add_argument("--back", type=int, help="撤回答案文件最后 N 步")
    args = p.parse_args()
    if args.back is not None and (args.moves or args.back <= 0):
        print("[格式/读取错误] --back 须为正整数，不能和追加指令同时使用。")
        sys.exit(2)

    pid = args.puzzle
    path = Path.cwd() / "answers" / f"{pid}.txt"
    try:
        raw = read_route(path).replace("\r\n", "\n").replace("\r", "\n") if path.exists() else ""
        old, old_fmt = parse_prefix(raw)
        new, fmt = parse_prefix(args.moves)
        res = simulate(pid, old)
    except (OSError, ValueError) as exc:
        print(f"[格式/读取错误] {exc}")
        sys.exit(2)

    if args.back is not None:
        if old_fmt:
            print(f"[格式/读取错误] {old_fmt}。请先用文本编辑器修正原文件。")
            sys.exit(2)
        n = min(args.back, len(old))
        old = old[:len(old) - n]
        write_route(path, wrap(old))
        print(f"已撤回最后 {n} 步，answers\\{pid}.txt 现在是 {len(old)} 步的纯路线。")
        res = simulate(pid, old)

    if not res["valid"] or res["deadlocked"]:
        k = res["deadlock_step"] if res["deadlocked"] else res["error_step"]
        why = res["deadlock_reason"] if res["deadlocked"] else res["error"]
        print(f"[答案文件有问题] answers\\{pid}.txt 第 {k} 步中断。{why}")
        show(pid, simulate(pid, old[:k - 1]), "中断前的最后局面")
        sys.exit(3 if res["deadlocked"] else 1)
    if res["solved"]:
        if args.moves:
            print("[没有写入] 现有路线已经通关。")
        show(pid, res, "首次通关局面")
        return
    if old_fmt:
        print(f"[格式/读取错误] {old_fmt}。请先用文本编辑器修正原文件。")
        show(pid, res, "格式错误前的最后局面")
        sys.exit(2)
    if not new and not fmt:
        show(pid, res, "当前局面")
        return

    res = simulate(pid, old + new)
    if not res["valid"] or res["deadlocked"]:
        k = res["deadlock_step"] if res["deadlocked"] else res["error_step"]
        why = res["deadlock_reason"] if res["deadlocked"] else res["error"]
        print(f"[没有写入] 新段第 {k - len(old)} 步（整条路线第 {k} 步）中断。{why}")
        print(f"新段全部未保存，answers\\{pid}.txt 保持原样。")
        show(pid, simulate(pid, (old + new)[:k - 1]), "中断前的临时局面")
        sys.exit(3 if res["deadlocked"] else 1)
    if fmt and not res["solved"]:
        print(f"[格式/读取错误] 新段{fmt}。整段未保存。")
        show(pid, res, "格式错误前的临时局面")
        sys.exit(2)

    count = res["moves_done"] - len(old)
    write_route(path, appended_text(raw, args.moves, new, fmt, count))
    print(f"已写入 {count} 步到 answers\\{pid}.txt。")
    if fmt or count < len(new):
        print("首次通关后的内容已忽略。")
    show(pid, res, "当前局面")


if __name__ == "__main__":
    main()
