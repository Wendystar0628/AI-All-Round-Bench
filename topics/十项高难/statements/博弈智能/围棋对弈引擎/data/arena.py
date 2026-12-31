"""Play complete local 19x19 matches. Run arena.py --help for examples."""
import argparse
import concurrent.futures
import ctypes
import json
import math
import os
from pathlib import Path
import sys
from datetime import datetime

from go_match import EngineSpec, PracticeSession, play_game
from practice_kata import (PAIRING_RULE, PRACTICE_TIERS, is_practice, practice_judge,
                           practice_kata, simulated_rank)


def available_cpus():
    if os.name == "nt":
        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        proc, system = ctypes.c_size_t(), ctypes.c_size_t()
        if not k32.GetProcessAffinityMask(ctypes.c_void_p(-1), ctypes.byref(proc),
                                          ctypes.byref(system)):
            raise ctypes.WinError(ctypes.get_last_error())
        return [i for i in range(proc.value.bit_length()) if proc.value >> i & 1]
    if hasattr(os, "sched_getaffinity"):
        return sorted(os.sched_getaffinity(0))
    return list(range(os.cpu_count() or 1))


def cpu_list(value):
    indices = []
    for part in value.split(","):
        bounds = part.strip().split("-")
        if len(bounds) not in (1, 2) or not all(v.isdecimal() for v in bounds):
            raise argparse.ArgumentTypeError("处理器写成 0-7 或 0,2,4-7")
        left, right = int(bounds[0]), int(bounds[-1])
        if left > right or right >= 1024:
            raise argparse.ArgumentTypeError("处理器范围无效")
        indices.extend(range(left, right + 1))
    if len(set(indices)) != len(indices):
        raise argparse.ArgumentTypeError("处理器编号有重复")
    return indices


def split_cpus(available, a, b, jobs):
    if (a is None) != (b is None):
        raise ValueError("--cpus-a 和 --cpus-b 须一起指定")
    if a is None:
        if len(available) == 1 and jobs == 1:
            return [(available, available)]
        middle = len(available) // 2
        a, b = available[:middle], available[middle:]
    if set(a) & set(b) or (set(a) | set(b)) - set(available):
        raise ValueError("双方处理器需互不重叠且在当前进程可用范围内")
    if jobs > min(len(a), len(b)):
        raise ValueError("每个并行席位至少需要双方各一个可用处理器")
    def chunk(pool, i):
        return pool[i * len(pool) // jobs:(i + 1) * len(pool) // jobs]
    return [(chunk(a, i), chunk(b, i)) for i in range(jobs)]


def local_engine(path, cpus):
    # Resolve the entry before switching to its own working directory.
    path = Path(path).resolve(strict=True)
    if path.is_dir():
        path = (path / "run.cmd").resolve(strict=True)
    if path.suffix.lower() == ".py":
        argv = [sys.executable, "-B", str(path)]
    elif os.name == "nt" and path.name.lower() == "run.cmd":
        argv = [os.environ.get("COMSPEC", "cmd.exe"), "/d", "/c", r".\run.cmd"]
    else:
        argv = [str(path)]
    return EngineSpec(argv=argv, cwd=str(path.parent), cpus=cpus)


def practice_side(value):
    """Describe a command-line side that names a supplied practice partner, else None."""
    if value in PRACTICE_TIERS and not Path(value).exists():
        return f"陪练档位 {value}"
    if is_practice(value):
        return f"陪练运行包里的 {value}"
    return None


def pairing_error(args):
    """Refuse games without the player's own program on at least one side."""
    a = practice_side(args.engine)
    b = practice_side(args.opponent) if args.opponent else None
    if args.practice:
        b = "陪练档位 " + "、".join(args.practice)
    if a and b:
        return (f"不能开局：对局双方都是给出的陪练（A 方是{a}，B 方是{b}）。{PAIRING_RULE}。"
                "和陪练对局请把 A 方写成你自己程序的路径，例如："
                r"python -B data\arena.py .\engine --practice 7d")
    for role, side in (("A 方", a), ("--opponent ", b if args.opponent else None)):
        if side:
            return (f"不能开局：{role}是{side}。给出的陪练只能用 --practice 指定档位来对局，"
                    f"不能当作 A 方或 --opponent 直接启动；{role}请写你自己程序的路径。{PAIRING_RULE}。")
    return None


def opponent_label(tier):
    return f"{simulated_rank(tier)}（{tier}）" if tier in PRACTICE_TIERS else tier


def describe(rows, tiers):
    for tier in tiers:
        group = [r for r in rows if r["opponent"] == tier]
        wins = sum(r["outcome"] == "win" for r in group)
        losses = sum(r["outcome"] == "loss" for r in group)
        draws = sum(r["outcome"] == "draw" for r in group)
        rated = wins + draws + losses
        invalid = len(group) - rated
        detail = f"{opponent_label(tier)}  {wins} 胜 {draws} 和 {losses} 负，{invalid} 局无效"
        if tier in PRACTICE_TIERS and rated:
            points = wins + draws / 2
            delta = 400 * math.log10((points + .5) / (rated - points + .5))
            detail += f"；相对该陪练约 {delta:+.0f} Elo（半胜半负平滑，{rated} 局）"
        print(detail)


def main():
    p = argparse.ArgumentParser(description=(
        "19 路整局对弈与换边测试，以 A 为受测引擎。A 必须是你自己的程序；B 是你自己的另一个程序"
        "（--opponent）或给出的陪练（--practice）。给出的陪练之间不能对局。每局自动保存棋谱。"))
    p.add_argument("engine", help="你自己的程序 A：.cmd、.exe、.py 或含 run.cmd 的目录")
    other = p.add_mutually_exclusive_group(required=True)
    other.add_argument("--opponent", help="你自己的另一个程序 B 的路径")
    other.add_argument("--practice", nargs="+", choices=PRACTICE_TIERS,
                       help="、".join(map(opponent_label, PRACTICE_TIERS)))
    p.add_argument("--games", type=int, default=2, help="每个对手的局数，默认 2（轮流执黑）")
    p.add_argument("--jobs", type=int, default=1, help="同时进行的整局数")
    p.add_argument("--fresh", action="store_true",
                   help="陪练和裁判每局重启，按单局种子复现；默认陪练模式下每个席位常驻")
    p.add_argument("--cpus-a", type=cpu_list, help="A 使用的逻辑处理器，如 0-7")
    p.add_argument("--cpus-b", type=cpu_list, help="B 及该局终局裁判使用的逻辑处理器")
    p.add_argument("--seed", type=int, default=1, help="首对种子；每对换边后加 1")
    p.add_argument("--move-timeout", type=float, default=1,
                   help="你的程序每步的墙钟秒数，默认 1，与正式评测相同")
    p.add_argument("--startup-timeout", type=float, default=60, help="每个引擎启动秒数")
    p.add_argument("--max-moves", type=int, default=400, help="每局手数上限")
    p.add_argument("--raw-area", action="store_true",
                   help="仅自备引擎 CPU 调试：双停或到上限时按盘面直接数子")
    p.add_argument("--out", type=Path, help="新建的输出目录，默认 scratch/go/时间")
    args = p.parse_args()
    refusal = pairing_error(args)
    if refusal:
        p.error(refusal)
    if min(args.jobs, args.games, args.max_moves) < 1:
        p.error("jobs、games、max-moves 均须为正整数")
    if not all(math.isfinite(t) and t > 0 for t in (args.move_timeout, args.startup_timeout)):
        p.error("时限须为正的有限秒数")
    if args.practice and len(set(args.practice)) != len(args.practice):
        p.error("陪练档位不能重复")
    if args.practice and (args.raw_area or args.max_moves != 400):
        p.error("陪练从空盘进行整局比赛，固定 400 手上限并使用终局裁判")
    if args.seed < 0:
        p.error("种子须为非负整数")
    try:
        pools = split_cpus(available_cpus(), args.cpus_a, args.cpus_b, args.jobs)
        local_engine(args.engine, pools[0][0])
        if args.opponent:
            local_engine(args.opponent, pools[0][1])
        out = args.out or Path("scratch/go") / datetime.now().strftime("%Y%m%d-%H%M%S-%f")
        out.mkdir(exist_ok=False, parents=True)
    except (OSError, ValueError) as exc:
        p.error(str(exc))

    tiers = args.practice or ["custom"]
    schedule = [(tier, i) for tier in tiers for i in range(args.games)]

    def worker(slot):
        session = PracticeSession(args.seed + slot) if args.practice and not args.fresh else None
        try:
            return run_slot(slot, session)
        finally:
            if session is not None:
                session.close()

    def run_slot(slot, session):
        cpu_a, cpu_b = pools[slot]
        rows = []
        for index in range(slot, len(schedule), args.jobs):
            tier, i = schedule[index]
            seed = args.seed + i // 2
            kata_seed = session.seed if session is not None else seed
            a_black = i % 2 == 0
            a = local_engine(args.engine, cpu_a)
            b = (local_engine(args.opponent, cpu_b) if args.opponent else
                 practice_kata(tier, kata_seed, cpu_b))
            judge = None if args.raw_area else practice_judge(kata_seed, cpu_b)
            prefix = out / f"{index + 1:04d}-{tier}"
            black, white = (a, b) if a_black else (b, a)
            result = play_game(black, white, out_prefix=prefix, seed=seed, judge=judge,
                               move_timeout=args.move_timeout, startup_timeout=args.startup_timeout,
                               max_moves=args.max_moves, practice_session=session)
            color = "B" if a_black else "W"
            player_points = result["points"][color]
            outcome = {None: "invalid", 0: "loss", 0.5: "draw", 1: "win"}[player_points]
            # A broken supplied sparring partner cannot give the player a rated win.
            if args.practice and outcome == "win" and result.get("fault_color") not in (None, color):
                outcome = "invalid"
            times = result["max_move_seconds"]
            row = dict(game=index + 1, opponent=tier, a_color=color, seed=seed,
                       slot=slot, kata_seed=kata_seed if args.practice else None,
                       persistent=session is not None,
                       result=result["result"], reason=result["reason"], outcome=outcome,
                       a_points=player_points if outcome != "invalid" else None,
                       moves=len(result["moves"]), max_move_seconds=times,
                       record=prefix.name + ".json", sgf=prefix.name + ".sgf")
            if args.practice:
                row["opponent_name"] = simulated_rank(tier)
            rows.append(row)
            print(f"#{index+1} {opponent_label(tier)}  A={color}  {row['result']}  {row['reason']}  "
                  f"{row['moves']} 手  最慢 B {times['B']:.3f}s / W {times['W']:.3f}s", flush=True)
        return rows

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.jobs) as pool:
        rows = sorted((row for group in pool.map(worker, range(min(args.jobs, len(schedule))))
                       for row in group), key=lambda r: r["game"])
    (out / "summary.json").write_text(json.dumps(rows, ensure_ascii=False, indent=2), encoding="utf-8")
    describe(rows, tiers)
    print(out.resolve())
    return int(any(r["outcome"] == "invalid" for r in rows))


if __name__ == "__main__":
    sys.exit(main())
