#!/usr/bin/env python3
r"""路线检查器
  python sokoban\tools\check.py 01 answers\01.txt

从初态开始检查。首次全部归位即通关。若先遇到非法动作、格式错误或
死局警告，报告中断位置。未触发警告不保证可解。
u/d/l/r 表示上、下、左、右，不区分大小写。方向前可紧贴 1 至 5000
的重复次数。忽略指令间的空白、英文逗号、分号、竖线和 # 至行尾的注释。
"""
import argparse
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from deadlock import SoundDeadlockChecker  # noqa: E402

PUZZLE_DIR = HERE.parent / "levels"
DIR_DELTA = {"u": (-1, 0), "d": (1, 0), "l": (0, -1), "r": (0, 1)}

sys.stdout.reconfigure(encoding="utf-8")
sys.stderr.reconfigure(encoding="utf-8")


def read_route(path: Path) -> str:
    data = path.read_bytes()
    if data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return data.decode("utf-16", errors="replace")
    return data.decode("utf-8-sig", errors="replace")


def parse_prefix(text: str):
    """返回第一处格式错误前的展开路线和错误说明。先回放这段路线，以确定是否更早通关或中断。"""
    out = []
    for line_no, line in enumerate(text.splitlines(), 1):
        code = line.split("#", 1)[0].strip()
        i = 0
        while i < len(code):
            ch = code[i]
            if ch.isspace() or ch in ",;|":
                i += 1
            elif ch.isdigit():
                j = i
                while j < len(code) and code[j].isdigit():
                    j += 1
                if j >= len(code) or code[j].lower() not in DIR_DELTA:
                    return "".join(out), f"第 {line_no} 行数字后缺少方向字母"
                try:
                    cnt = int(code[i:j])
                except ValueError:
                    return "".join(out), f"第 {line_no} 行数字写法无法识别"
                if cnt <= 0 or cnt > 5000:
                    return "".join(out), f"第 {line_no} 行重复次数 {cnt} 越界"
                out.append(code[j].lower() * cnt)
                i = j + 1
            elif ch.lower() in DIR_DELTA:
                out.append(ch.lower())
                i += 1
            else:
                return "".join(out), f"第 {line_no} 行有非法字符 {ch!r}"
    return "".join(out), None


def parse_moves(raw_text: str) -> str:
    """需要整份格式正确时使用。"""
    moves, error = parse_prefix(raw_text)
    if error:
        raise ValueError(error)
    return moves


def load_puzzle(pid: str, puzzle_dir: Path = PUZZLE_DIR):
    path = puzzle_dir / f"{pid}.txt"
    if not path.exists():
        raise FileNotFoundError(f"找不到题号 {pid} 的关卡文件：{path}")
    lines = path.read_text(encoding="utf-8-sig").splitlines()
    w = max(len(line) for line in lines)
    grid = [line.ljust(w) for line in lines]
    data = {"id": pid, "grid": grid}
    h = len(grid)
    walls, goals, boxes = set(), set(), set()
    player = None
    for r, row in enumerate(grid):
        for c, ch in enumerate(row):
            if ch == "#":
                walls.add((r, c))
            elif ch == "@":
                player = (r, c)
            elif ch == "+":
                player = (r, c)
                goals.add((r, c))
            elif ch == "$":
                boxes.add((r, c))
            elif ch == "*":
                boxes.add((r, c))
                goals.add((r, c))
            elif ch == ".":
                goals.add((r, c))
    return data, w, h, walls, goals, boxes, player


def simulate(puzzle_id: str, moves: str, puzzle_dir: Path = PUZZLE_DIR, check_deadlock: bool = True):
    data, w, h, walls, goals, boxes, player = load_puzzle(puzzle_id, puzzle_dir)
    checker = SoundDeadlockChecker(w, h, walls, goals, player) if check_deadlock else None
    pushes = 0
    idx = 0
    for idx, ch in enumerate(moves, 1):
        dr, dc = DIR_DELTA[ch]
        nr, nc = player[0] + dr, player[1] + dc
        np = (nr, nc)
        if not (0 <= nr < h and 0 <= nc < w) or np in walls:
            return {
                "valid": False,
                "solved": False,
                "deadlocked": False,
                "error_step": idx,
                "error": f"第 {idx} 步（{ch.upper()}）人物撞墙于 ({nr}, {nc})",
                "moves_done": idx - 1,
                "pushes_done": pushes,
                "boxes_on_goal": len(boxes & goals),
                "total_boxes": len(goals),
                "player": player,
                "boxes": sorted(boxes),
            }
        pushed_to = None
        if np in boxes:
            br, bc = nr + dr, nc + dc
            bp = (br, bc)
            if not (0 <= br < h and 0 <= bc < w) or bp in walls:
                return {
                    "valid": False,
                    "solved": False,
                    "deadlocked": False,
                    "error_step": idx,
                    "error": f"第 {idx} 步（{ch.upper()}）试图将位于 ({nr}, {nc}) 的箱子推入墙体 ({br}, {bc})",
                    "moves_done": idx - 1,
                    "pushes_done": pushes,
                    "boxes_on_goal": len(boxes & goals),
                    "total_boxes": len(goals),
                    "player": player,
                    "boxes": sorted(boxes),
                }
            if bp in boxes:
                return {
                    "valid": False,
                    "solved": False,
                    "deadlocked": False,
                    "error_step": idx,
                    "error": f"第 {idx} 步（{ch.upper()}）试图同时推动 ({nr}, {nc}) 与 ({br}, {bc}) 两个箱子",
                    "moves_done": idx - 1,
                    "pushes_done": pushes,
                    "boxes_on_goal": len(boxes & goals),
                    "total_boxes": len(goals),
                    "player": player,
                    "boxes": sorted(boxes),
                }
            boxes.remove(np)
            boxes.add(bp)
            pushes += 1
            pushed_to = bp
        player = np

        if pushed_to is not None and boxes == goals:
            break
        if pushed_to is not None and checker is not None:
            verdict = checker.check_state(boxes, player, pushed_to=pushed_to)
            if verdict.dead:
                return {
                    "valid": True,
                    "solved": False,
                    "deadlocked": True,
                    "deadlock_step": idx,
                    "deadlock_push": pushes,
                    "deadlock_code": verdict.code,
                    "deadlock_reason": verdict.reason,
                    "error_step": None,
                    "error": None,
                    "moves_done": idx,
                    "pushes_done": pushes,
                    "valid_prefix_moves": idx - 1,
                    "valid_prefix_pushes": pushes - 1,
                    "boxes_on_goal": len(boxes & goals),
                    "total_boxes": len(goals),
                    "player": player,
                    "boxes": sorted(boxes),
                }

    on_goal = len(boxes & goals)
    return {
        "valid": True,
        "solved": (boxes == goals),
        "deadlocked": False,
        "error_step": None,
        "error": None,
        "moves_done": idx,
        "pushes_done": pushes,
        "boxes_on_goal": on_goal,
        "total_boxes": len(goals),
        "player": player,
        "boxes": sorted(boxes),
    }


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("puzzle", help="题号，如 01")
    p.add_argument("answer", help="答案路线文件路径（文本 LURD 格式）")
    p.add_argument("--dir", type=Path, default=PUZZLE_DIR, help="关卡目录（默认 sokoban\\levels）")
    args = p.parse_args()
    try:
        moves, fmt = parse_prefix(read_route(Path(args.answer)))
        res = simulate(args.puzzle, moves, args.dir, check_deadlock=True)
    except Exception as exc:
        print(f"[格式/读取错误] {exc}", file=sys.stderr)
        sys.exit(2)

    if not res["valid"]:
        print(f"第{args.puzzle}题：路线非法，中断于第 {res['error_step']} 步（后续内容不再检查）。")
        print(f"  原因：{res['error']}")
        print(f"  中断前合法完成：{res['moves_done']} 步，{res['pushes_done']} 推，箱子归位 {res['boxes_on_goal']}/{res['total_boxes']}。")
        sys.exit(1)

    if res["deadlocked"]:
        print(
            f"第{args.puzzle}题：从第 {res['deadlock_step']} 步（第 {res['deadlock_push']} 次推箱）起"
            f"局面已不可能通关，已在此步中断，后续内容不再检查。"
        )
        print(f"  判定依据：[{res['deadlock_code']}] {res['deadlock_reason']}")
        print(
            f"  警告前有效路线：前 {res['valid_prefix_moves']} 步（{res['valid_prefix_pushes']} 推）；"
            f"中断时归位 {res['boxes_on_goal']}/{res['total_boxes']}。"
        )
        sys.exit(3)

    if res["solved"]:
        if fmt or res["moves_done"] < len(moves):
            print("首次通关后的内容已忽略。")
        print(f"第{args.puzzle}题：已通关！共 {res['pushes_done']} 推，{res['moves_done']} 步（全部 {res['total_boxes']} 个箱子已归位）。")
    elif fmt:
        print(f"[格式/读取错误] {fmt}。此前有效 {len(moves)} 步，{res['pushes_done']} 推，后续内容不计。")
        sys.exit(2)
    else:
        print(
            f"第{args.puzzle}题：路线合法且未触发不可解中断，但尚未通关。"
            f"已走 {res['moves_done']} 步，{res['pushes_done']} 推，当前归位 {res['boxes_on_goal']}/{res['total_boxes']}。"
        )


if __name__ == "__main__":
    main()
