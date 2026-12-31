#!/usr/bin/env python3
r"""状态查看工具
  python sokoban\tools\board.py 01
  python sokoban\tools\board.py 01 answers\01.txt
  python sokoban\tools\board.py 01 answers\01.txt --step 25

显示从初态执行到指定步数或首次通关的局面。遇到非法动作或格式错误时
显示此前的局面，遇到死局警告时显示触发警告后的局面。未报警不保证可解。
"""
import argparse
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from check import load_puzzle, parse_prefix, read_route, simulate, PUZZLE_DIR  # noqa: E402


def render_board(w, h, walls, goals, boxes, player) -> str:
    header = "    " + "".join(f"{c % 10}" for c in range(w))
    lines = [header]
    for r in range(h):
        row = []
        for c in range(w):
            p = (r, c)
            if p in walls:
                row.append("#")
            elif p == player:
                row.append("+" if p in goals else "@")
            elif p in boxes:
                row.append("*" if p in goals else "$")
            elif p in goals:
                row.append(".")
            else:
                row.append(" ")
        lines.append(f"{r:2d}  " + "".join(row))
    return "\n".join(lines)


def display(puzzle, result, puzzle_dir=PUZZLE_DIR):
    _, w, h, walls, goals, _, _ = load_puzzle(puzzle, puzzle_dir)
    boxes, player = set(result["boxes"]), tuple(result["player"])
    print(render_board(w, h, walls, goals, boxes, player))
    print(f"人物坐标：{list(player)}")
    print(f"未归位箱子（$）：{[list(b) for b in sorted(boxes - goals)]}")
    print(f"已归位箱子（*）：{[list(b) for b in sorted(boxes & goals)]}")
    print(f"未放箱子的目标点（. 或 +）：{[list(g) for g in sorted(goals - boxes)]}")
    if result["solved"]:
        print("全部箱子已归位，本题已通关。")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("puzzle", help="题号，如 01")
    p.add_argument("record", nargs="?", help="可选的路线文件，留空显示初态")
    p.add_argument("--step", type=int, help="查看前 N 步，0 表示初态")
    p.add_argument("--dir", type=Path, default=PUZZLE_DIR, help="关卡目录（默认 sokoban\\levels）")
    args = p.parse_args()
    if args.step is not None and args.step < 0:
        p.error("--step 不能为负数")
    try:
        moves, fmt = parse_prefix(read_route(Path(args.record)) if args.record else "")
        res = simulate(args.puzzle, moves[:args.step], args.dir)
    except (OSError, ValueError) as exc:
        print(f"[格式/读取错误] {exc}")
        sys.exit(2)

    status = 0
    print(f"第{args.puzzle}题｜已演进 {res['moves_done']} 步，{res['pushes_done']} 推｜归位 {res['boxes_on_goal']}/{res['total_boxes']}")
    if not res["valid"]:
        print(f"[非法中断] {res['error']}。以下显示该步之前的局面。")
        status = 1
    elif res["deadlocked"]:
        print(f"[不可解中断] 第 {res['deadlock_step']} 步（第 {res['deadlock_push']} 推）触发死局警告。"
              f"以下显示该步之后的局面，计分只取之前的 {res['valid_prefix_moves']} 步。")
        print(f"判定依据：[{res['deadlock_code']}] {res['deadlock_reason']}")
        status = 3
    elif not res["solved"] and fmt and (args.step is None or args.step > len(moves)):
        print(f"[格式/读取错误] {fmt}。以下显示格式错误前的局面。")
        status = 2
    display(args.puzzle, res, args.dir)
    sys.exit(status)


if __name__ == "__main__":
    main()
