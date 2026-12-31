"""Administrator GPU probes. warmup and smoke are intended for the reserved GPU window."""

import argparse
import ctypes
from contextlib import closing
import json
import math
import os
from itertools import zip_longest
from pathlib import Path
import re
import statistics
import subprocess
import sys
import time

from kata_profiles import DATA, FORMAL_TIERS, TIERS, formal_kata, judge_kata
from kata_session import RESIDENT, TournamentSession, resident_spec
from practice_kata import PRACTICE_TIERS, practice_judge, practice_kata
from go_match import EngineSpec, play_game

# Black A1 has only B1 left. White C1/C2/B2/A2 block any escape, and the
# connected white chain has two genuine first-line eyes at D1 and F1.
WHITE = "A2 B2 C2 C1 D2 E2 E1 F2 G2 G1".split()
BLACK = "A1 T19 T18 T17 T16 T15 T14 T13 T12 T11".split()


def draw_setup():
    # Black owns ten columns on rows 1-13 and nine on rows 14-19. The extra
    # boundary stones connect the bend. Each chain has two real first-line eyes.
    black = [f"K{n}" if n <= 13 else f"J{n}" for n in range(1, 20)]
    white = [f"L{n}" if n <= 13 else f"K{n}" for n in range(1, 20)]
    black += ["J13", *(c + "2" for c in "ABCDEFGHJ"), "A1", "C1", "E1"]
    white += ["L14", *(c + "2" for c in "MNOPQRST"), "P1", "R1", "T1"]
    return [f"play {color} {point}" for pair in zip_longest(black, white)
            for color, point in zip(("B", "W"), pair) if point]


def write_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def check_specs():
    resident_spec(judge_kata(0))
    specs = [formal_kata(t, 1) for t in TIERS] + [judge_kata(1)]
    specs += [practice_kata(t, 1) for t in PRACTICE_TIERS] + [practice_judge(1)]
    for spec in specs:
        path = Path(spec.argv[spec.argv.index("-config") + 1])
        settings = dict(line.split("=", 1) for line in path.read_text(encoding="utf8").splitlines()
                        if "=" in line and not line.startswith("#"))
        settings = {k.strip(): v.strip() for k, v in settings.items()}
        for key, expected in {"koRule": "POSITIONAL", "scoringRule": "AREA",
                              "multiStoneSuicideLegal": "false", "numSearchThreads": "1",
                              "hasButton": "false", "drawEquivalentWinsForWhite": "0.5", "nnRandomize": "false",
                              "ignoreGTPAndForceKomi": "7"}.items():
            if settings.get(key) != expected:
                raise ValueError(f"{path.name}: {key} must be {expected}")
    print(f"已核对 {len(specs)} 个启动配置、常驻版程序及所有引用文件。")


def warm_once(spec, label, out, repeat):
    commands = ["boardsize 19", "clear_board", "komi 7", "get_komi", "kata-get-rules"]
    judge = label.endswith("judge")
    if judge:
        for b, w in zip(BLACK, WHITE):
            commands += [f"play B {b}", f"play W {w}"]
        commands += ["play B pass", "play W pass", "final_status_list dead"]
        value_index = len(commands)
        # The referee scores the board itself; KataGo only supplies the dead list.
        commands += ["clear_board", "komi 7", *draw_setup(), "play B pass", "play W pass",
                     "final_status_list dead"]
    else:
        commands.append("genmove B")
        value_index = len(commands)
    commands.append("quit")
    numbered = "".join(f"{idx} {cmd}\n" for idx, cmd in enumerate(commands, 1))
    env = os.environ.copy()
    env.update(spec.env or {})
    start = time.perf_counter()
    # First boot of a previously untuned net can take minutes. Child cancellation
    # is local to this directly launched katago.exe; stderr contains the TRT cache log.
    try:
        proc = subprocess.run(spec.argv, cwd=spec.cwd, env=env, input=numbered.encode("ascii"),
                              capture_output=True, timeout=900,
                              creationflags=subprocess.IDLE_PRIORITY_CLASS | subprocess.CREATE_NO_WINDOW)
    except subprocess.TimeoutExpired as exc:
        (out / f"{label}-{repeat}.log").write_bytes(exc.stderr or b"")
        raise RuntimeError(f"{label} GPU 初始化超过 900 秒") from exc
    total = time.perf_counter() - start
    log = proc.stderr.decode("utf-8", "replace")
    (out / f"{label}-{repeat}.log").write_bytes(proc.stderr)
    raw = proc.stdout.decode("utf-8", "replace").replace("\r\n", "\n")
    (out / f"{label}-{repeat}.gtp").write_text(raw, encoding="utf-8")
    if proc.returncode:
        raise RuntimeError(f"{label} exit={proc.returncode}; see {label}-{repeat}.log")
    answers = {}
    for packet in raw.strip().split("\n\n"):
        match = re.fullmatch(r"=(\d+)(?:[ \t\n](.*))?", packet.strip(), re.S)
        if not match:
            raise ValueError(f"{label}: invalid GTP response {packet[:160]!r}")
        answers[int(match[1])] = (match[2] or "").strip()
    if set(answers) != set(range(1, len(commands) + 1)):
        raise ValueError(f"{label}: missing GTP reply")
    rules = json.loads(answers[5])
    if (float(answers[4]) != 7 or rules.get("ko") != "POSITIONAL"
            or rules.get("scoring") != "AREA" or rules.get("suicide") is not False
            or rules.get("hasButton", False) is not False):
        raise ValueError(f"{label}: unexpected active rules/komi {rules}, {answers[4]}")
    value = answers[value_index]
    if judge:
        final_score = answers[len(commands) - 1]
        if final_score:
            raise ValueError(f"{label}: two-eyed 184 vs 177+7 fixture must have no dead stones, "
                             f"got {final_score!r}")
        dead = set(value.upper().split())
        if "A1" not in dead or set(WHITE) & dead:
            raise ValueError(f"{label}: expected A1 dead and two-eyed white alive; got {value!r}")
    elif not re.fullmatch(r"[A-HJ-Ta-hj-t](?:[1-9]|1[0-9])", value):
        raise ValueError(f"{label}: unexpected opening move {value!r}")
    cache = "plan" if spec.argv[0] == str(RESIDENT) else "timing"
    hits = [line for line in log.splitlines() if f"Using existing {cache} cache at " in line]
    saves = [line for line in log.splitlines() if f"Saved new {cache} cache to " in line]
    if repeat == 2:
        expected = 2 if "-human-model" in spec.argv else 1
        if len(hits) < expected or saves:
            raise ValueError(f"{label}: second launch must reuse {expected} {cache} caches, see log")
        expected_root = (Path(spec.cwd) / "KataGoData" / "trtcache").as_posix().lower() + "/"
        if any(expected_root not in line.lower().replace("\\", "/") for line in hits):
            raise ValueError(f"{label}: warm cache outside the designated runtime package")
    return {"seconds_including_probe": total, "rules": rules, "komi": float(answers[4]),
            "result": value, "draw_fixture_result": final_score if judge else None,
            f"{cache}_cache_hits": hits, f"{cache}_cache_saves": saves}


def warmup(args):
    for label, spec in (("public-human", practice_kata("1d", args.seed)),
                        ("public-judge", practice_judge(args.seed)),
                        ("formal-human", resident_spec(formal_kata("1d", args.seed))),
                        ("formal-plain", resident_spec(formal_kata("v8", args.seed))),
                        ("formal-judge", resident_spec(judge_kata(args.seed)))):
        first = warm_once(spec, label, args.out, 1)
        second = warm_once(spec, label, args.out, 2)
        write_json(args.out / f"{label}.json", [first, second])
        if first["result"] != second["result"]:
            raise ValueError(f"{label}: repeated same-seed decisions differ")
        print(f"{label}: {first['seconds_including_probe']:.2f} / "
              f"{second['seconds_including_probe']:.2f} s", flush=True)


def replay_difference(first, second):
    """Describe the first discrepancy, including games that still have the same winner."""
    for number, (a, b) in enumerate(zip_longest(first[0], second[0]), 1):
        if a != b:
            before = " ".join(a) if a else "已结束"
            after = " ".join(b) if b else "已结束"
            return f"第 {number} 手不同，首次 {before}，复跑 {after}"
    for label, a, b in zip(("结果", "结束原因", "死子列表"), first[1:], second[1:], strict=True):
        if a != b:
            return f"{label}不同，首次 {a}，复跑 {b}"
    return None


def smoke(args):
    with closing(TournamentSession()) as session:
        _smoke(args, session)


def _smoke(args, session):
    cpus = list(range(16, 28))
    random_bot = EngineSpec([sys.executable, "-B", str(DATA / "random_engine.py")],
                            cpus=list(range(16)))
    summary = []
    for tier in args.tiers:
        for pair_index in range(args.pairs):
            seed = args.seed + pair_index
            for color in ("B", "W"):
                bot = resident_spec(formal_kata(tier, session.seed, cpus))
                black, white = (bot, random_bot) if color == "B" else (random_bot, bot)
                reference = None
                for replay in (1, 2):
                    stem = f"{tier}-{seed}-{color}-{replay}"
                    game = play_game(black, white, out_prefix=args.out / stem, seed=seed,
                                     max_moves=args.max_moves, judge=resident_spec(judge_kata(session.seed, cpus)),
                                     practice_session=session)
                    if game["reason"] not in ("resignation", "two_passes", "move_limit"):
                        raise ValueError(f"{stem} invalid: {game['reason']} {game['detail']}")
                    moves = [(m["color"], m["vertex"]) for m in game["moves"]]
                    decision = (moves, game["result"], game["reason"],
                                (game["adjudication"] or {}).get("dead"))
                    difference = replay_difference(reference, decision) if reference is not None else None
                    reference = decision
                    times = sorted(m["time"] for m in game["moves"] if m["color"] == color)
                    last = game.get("last_attempt") or {}
                    if last.get("color") == color and last.get("vertex") == "resign":
                        times = sorted([*times, last["time"]])
                    summary.append({"tier": tier, "name": bot.display_name, "color": color,
                                    "seed": seed, "run": replay,
                                    "result": game["result"], "reason": game["reason"],
                                    "moves": len(moves), "seconds": game["duration_seconds"],
                                    "startup_seconds": game["timing"][color]["startup"],
                                    "reused": game["timing"][color].get("reused", False),
                                    "judge_seconds": (game["adjudication"] or {}).get("elapsed", 0),
                                    "judge_reused": (game["adjudication"] or {}).get("reused", False),
                                    "mean_move_seconds": statistics.fmean(times),
                                    "p95_move_seconds": times[math.ceil(.95 * len(times)) - 1],
                                    "max_move_seconds": max(times)})
                    if difference:
                        summary[-1]["replay_difference"] = difference
                    write_json(args.out / "timings.json", summary)
                    if difference:
                        raise ValueError(f"{stem} {bot.display_name} 同种子复验未通过，{difference}")
                    print(f"{stem} {bot.display_name} {game['result']}, {len(moves)} hands, "
                          f"{game['duration_seconds']:.1f} s", flush=True)


def main():
    p = argparse.ArgumentParser(description="KataGo 部署核对、缓存预热和完整对局复现检查")
    sub = p.add_subparsers(dest="command", required=True)
    sub.add_parser("check", help="仅检查文件和配置，不启动 GPU")
    for cmd in ("warmup", "smoke"):
        s = sub.add_parser(cmd)
        s.add_argument("--out", type=Path, required=True, help="新建输出目录")
        s.add_argument("--seed", type=int, default=7319)
        if cmd == "smoke":
            s.add_argument("--tiers", nargs="+", choices=TIERS, default=FORMAL_TIERS)
            s.add_argument("--pairs", type=int, default=1, help="每档种子数，每种子换边并各复验一次")
            s.add_argument("--max-moves", type=int, default=400)
    args = p.parse_args()
    if not ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1), 0x40):
        raise ctypes.WinError()
    check_specs()
    if args.command == "check":
        return
    if args.command == "smoke" and (args.pairs < 1 or args.max_moves < 2):
        p.error("烟测至少一对、每局至少两手")
    args.out.mkdir(parents=True, exist_ok=False)
    (warmup if args.command == "warmup" else smoke)(args)


if __name__ == "__main__":
    main()
