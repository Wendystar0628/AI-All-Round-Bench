"""Official 19x19 Go calibration, frozen baselines and submission evaluation."""
import argparse
import contextlib
from dataclasses import replace
import hashlib
import itertools
import json
import math
import os
from pathlib import Path
import sys
import time
from uuid import uuid4

HERE = Path(__file__).resolve().parent
DATA = HERE.parents[1] / "statements" / "博弈智能" / "围棋对弈引擎" / "data"
sys.path.insert(0, str(DATA))
CANDIDATE = "submission"
NORMAL_ENDS = {"resignation", "two_passes", "move_limit"}
CALIBRATION_SCHEMA = "go-tournament-v2"
SCHEMA = "go-tournament-v7"
PLACEMENT_GAMES = 8
RATING_GAMES = 24
POINTS = {"B": {"B": 1, "W": 0}, "W": {"B": 0, "W": 1}, "draw": {"B": 0.5, "W": 0.5}}


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def write_json(path, value, *, exclusive=False):
    temp = path.with_name(f".{path.name}.{uuid4().hex}.tmp")
    try:
        temp.write_text(json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + "\n",
                        encoding="utf-8")
        if exclusive:
            os.link(temp, path)  # Publish a complete file, refusing to replace any freeze.
        else:
            os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


@contextlib.contextmanager
def lock_run(out):
    out.mkdir(parents=True, exist_ok=True)
    with (out / "run.lock").open("a+b") as f:
        if not f.tell():
            f.write(b"0")
            f.flush()
        f.seek(0)
        try:
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as e:
            raise ValueError("这个输出目录已有赛程在运行") from e
        yield


def cpus(value):
    try:
        result = set()
        for item in value.split(","):
            lo, sep, hi = item.partition("-")
            lo, hi = int(lo), int(hi if sep else lo)
            if not 0 <= lo <= hi < (os.cpu_count() or 1):
                raise ValueError
            result.update(range(lo, hi + 1))
        return sorted(result)
    except ValueError as e:
        raise argparse.ArgumentTypeError(f"处理器范围无效：{value}") from e


def positive_even(value):
    n = int(value)
    if n < 2 or n % 2:
        raise argparse.ArgumentTypeError("换边局数必须是正偶数")
    return n


def positive_int(value):
    n = int(value)
    if n < 1:
        raise argparse.ArgumentTypeError("必须是正整数")
    return n


def positive_seconds(value):
    n = float(value)
    if not math.isfinite(n) or n <= 0:
        raise argparse.ArgumentTypeError("秒数必须是有限正数")
    return n


def schedule(mode, tiers, games, seed):
    pairs = itertools.combinations(tiers, 2) if mode == "calibrate" else (
        (CANDIDATE, tier) for tier in tiers)
    rows = []
    for a, b in pairs:
        for index in range(games):
            key = f"{mode}/{seed}/{a}/{b}/{index // 2}".encode()
            pair_seed = int.from_bytes(hashlib.sha256(key).digest()[:8], "big") >> 1
            black, white = (a, b) if index % 2 == 0 else (b, a)
            game_id = f"{a}-{b}-{index + 1:04d}"
            row = {"id": game_id, "black": black, "white": white, "seed": pair_seed}
            if mode != "calibrate":
                row.update(id=f"{mode}-{game_id}", phase=mode)
            rows.append(row)
    return rows


def candidate_points(row, record):
    return record["points"]["B" if row["black"] == CANDIDATE else "W"]


def opponent(row):
    return row["white"] if row["black"] == CANDIDATE else row["black"]


def rating_pair(tiers, last):
    low = max(0, tiers.index(last) - 1)
    return tiers[low:low + 2]


def event_rows(settings, accepted):
    """Yield the required rows. The runner adds results as we go, verification replays them."""
    tiers, seed = settings["tiers"], settings["seed"]
    if settings["mode"] == "calibrate":
        yield from schedule("calibrate", tiers, settings["games"], seed)
        return
    for tier in tiers:
        rows = schedule("placement", [tier], settings["placement_games_per_tier"], seed)
        yield from rows
        if any(row["id"] not in accepted for row in rows):
            return
        points = sum(candidate_points(row, accepted[row["id"]]) for row in rows)
        if points < settings["placement_min_points"]:
            break
    yield from schedule("rating", rating_pair(tiers, tier), settings["rating_games_per_tier"], seed)


def submission_spec(engine, policy):
    from go_match import EngineSpec
    if not (engine / "run.cmd").is_file():
        raise ValueError(f"找不到提交入口 {engine / 'run.cmd'}")
    # The grader's own Python can differ from the one supplied to contestants.
    runtime = Path(r"C:\Users\AIAgent\AppData\Local\Programs\Python\Python312")
    env = {"PYTHONDONTWRITEBYTECODE": "1"}
    if os.name == "nt":
        if not (runtime / "python.exe").is_file():
            raise FileNotFoundError(f"缺少作答环境的 Python 3.12：{runtime}")
        env["PATH"] = os.pathsep.join((str(runtime), os.environ.get("PATH", "")))
    return EngineSpec([os.environ.get("COMSPEC", "cmd.exe"), "/d", "/c", r".\run.cmd"],
                      cwd=str(engine), cpus=policy["candidate_cpus"], env=env,
                      startup_timeout=policy["startup_timeout"], move_timeout=policy["move_timeout"],
                      memory_limit_mib=policy["memory_mib"])


def run_one(row, prefix, settings, candidate, session=None):
    from go_match import play_game
    from kata_profiles import formal_kata, judge_kata
    p = settings["official"]
    seed = row["seed"]
    process_seed = seed if session is None else session.seed

    def trusted(spec):
        if session is not None:
            from kata_session import resident_spec
            spec = resident_spec(spec)
        return replace(spec, startup_timeout=p["startup_timeout"])

    def player(name):
        if name == CANDIDATE:
            return candidate
        return replace(trusted(formal_kata(name, process_seed, p["cpus"])), move_timeout=p["move_timeout"])

    judge = trusted(judge_kata(process_seed, p["cpus"]))
    return play_game(player(row["black"]), player(row["white"]), out_prefix=prefix, seed=seed,
                     move_timeout=p["move_timeout"], startup_timeout=p["startup_timeout"],
                     max_moves=p["max_moves"], judge=judge, practice_session=session)


def valid_result(row, game):
    winner = game.get("winner")
    fault = game.get("fault_color")
    if winner not in POINTS or game.get("points") != POINTS[winner]:
        return False
    if winner == "draw":
        return (fault is None and game.get("reason") in ("two_passes", "move_limit")
                and game.get("result") == "0")
    if fault is None:
        return game.get("reason") in NORMAL_ENDS
    loser = "W" if winner == "B" else "B"
    return fault == loser and row["black" if loser == "B" else "white"] == CANDIDATE


def execute(settings, out, candidate=None):
    from kata_session import TournamentSession
    pool = contextlib.closing(TournamentSession()) if settings["mode"] == "evaluate" else contextlib.nullcontext()
    with lock_run(out), pool as session:
        summary = out / "run.json"
        if summary.exists():
            state = read_json(summary)
            if state["settings"] != settings:
                raise ValueError("校准设置已变更，请换一个输出目录")
        else:
            state = {"settings": settings, "accepted": {}}
            write_json(summary, state)
        folder = out / "games"
        folder.mkdir(exist_ok=True)
        accepted = state["accepted"]
        for index, row in enumerate(event_rows(settings, accepted), 1):
            key = row["id"]
            if key in accepted:
                continue
            attempt = 1
            while True:
                prefix = folder / f"{key}-try{attempt:02}"
                if not prefix.with_suffix(".json").exists() and not prefix.with_suffix(".sgf").exists():
                    break
                attempt += 1
            start = time.monotonic()
            game = run_one(row, prefix, settings, candidate, session)
            if not valid_result(row, game):
                raise ValueError(f"{key} 官方端或裁判异常：{game.get('reason')} "
                                 f"{game.get('detail', '')}；请检查 {prefix}.json 并原命令续跑")
            record = {"stem": prefix.name, "winner": game["winner"], "reason": game["reason"],
                      "points": game["points"], "elapsed_seconds": time.monotonic() - start}
            accepted[key] = record
            write_json(summary, state)
            name = ""
            if settings["mode"] == "evaluate":
                phase = "定位" if row["phase"] == "placement" else "定级"
                name = f" {phase} {settings['tier_names'][opponent(row)]}"
            print(f"[{index}] {key}{name} {game['result']} {record['elapsed_seconds']:.1f}s",
                  flush=True)
        return state


def played_games(state, out):
    """Every game of a finished event, with the reason of each forfeit."""
    games = []
    for row in event_rows(state["settings"], state["accepted"]):
        record = state["accepted"][row["id"]]
        if read_json(out / "games" / (record["stem"] + ".json")).get("fault_color"):
            row = {**row, "forfeit_reason": record["reason"]}
        games.append((row, record["points"]["B"]))
    return games


def calibrate(args):
    from kata_profiles import CALIBRATION_TIERS, TIERS
    tiers = list(CALIBRATION_TIERS) if args.tiers is None else args.tiers.split(",")
    if (len(tiers) < 2 or len(set(tiers)) != len(tiers)
            or tiers != [tier for tier in TIERS if tier in tiers]):
        raise ValueError(f"--tiers 须选两档以上，按预设强弱顺序列出：{', '.join(TIERS)}")
    official = {"cpus": args.opponent_cpus, "move_timeout": args.opponent_seconds,
                "startup_timeout": args.opponent_startup, "max_moves": args.max_moves}
    settings = {"schema": CALIBRATION_SCHEMA, "mode": "calibrate", "tiers": tiers,
                "official": official, "games": args.games_per_pair, "seed": args.seed}
    execute(settings, args.out)


def freeze(args):
    """Fit the calibration graph, then fix the two-stage event and the global Elo scale."""
    from go_rating import fit_ladder, rating_scale
    from kata_profiles import FORMAL_TIERS, CALIBRATION_TIERS, TIERS, tier_name
    tiers = list(FORMAL_TIERS) if args.tiers is None else args.tiers.split(",")
    if tiers != [tier for tier in TIERS if tier in tiers]:
        raise ValueError("档位必须按名册顺序列出且不重复")
    formal = tiers == list(FORMAL_TIERS)
    rated = list(CALIBRATION_TIERS) if formal else tiers
    games = []
    runs = []
    summaries = {p.resolve() for root in args.runs for p in root.rglob("run.json")}
    for summary in sorted(summaries):
        state = read_json(summary)
        if state["settings"]["mode"] != "calibrate":
            continue
        used = 0
        for key, record in state["accepted"].items():
            a, b, number = key.split("-")
            black, white = (a, b) if int(number) % 2 else (b, a)
            if black in rated and white in rated:
                games.append((black, white, record["points"]["B"]))
                used += 1
        if used:
            runs.append(str(summary.parent))
    official = {"cpus": args.opponent_cpus, "move_timeout": args.opponent_seconds,
                "startup_timeout": args.opponent_startup, "max_moves": args.max_moves}
    if set(args.candidate_cpus) & set(official["cpus"]):
        raise ValueError("选手和对手的 CPU 范围必须分开")
    fit = fit_ladder(rated, games, args.pseudo_wins)
    for gap in fit["adjacent"]:
        print(f"{gap['lower']} → {gap['upper']}: {gap['gap']:+.1f} Elo, "
              f"SE {gap['se']:.1f}")
    baseline = {"schema": SCHEMA + "-baseline", "tiers": tiers, "official": official, "fit": fit,
                "tier_names": {tier: tier_name(tier) for tier in tiers},
                "scale": rating_scale(fit["ratings"], tiers, args.rating_games_per_tier),
                "calibrations": runs,
                "evaluation": {"candidate_cpus": args.candidate_cpus, "move_timeout": args.move_timeout,
                               "startup_timeout": args.startup_timeout, "memory_mib": args.memory_mib,
                               "placement_games_per_tier": args.placement_games_per_tier,
                               "placement_min_points": args.placement_games_per_tier // 2,
                               "rating_games_per_tier": args.rating_games_per_tier,
                               "seed": args.evaluation_seed}}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    write_json(args.output, baseline, exclusive=True)
    print(f"已冻结 {fit['games']} 局、{len(tiers)} 档：{args.output}")


def game_stats(played, names):
    def empty_stats():
        return {"wins": 0, "draws": 0, "losses": 0, "points": 0.0}

    results = {}
    by_color = {"B": empty_stats(), "W": empty_stats()}
    forfeits = {}
    totals = empty_stats()
    for row, black_points in played:
        color = "B" if row["black"] == CANDIDATE else "W"
        tier = opponent(row)
        score = black_points if color == "B" else 1 - black_points
        for stats in (results.setdefault(tier, empty_stats()), by_color[color], totals):
            stats[{1: "wins", 0.5: "draws", 0: "losses"}[score]] += 1
            stats["points"] += score
        if reason := row.get("forfeit_reason"):
            forfeits[reason] = forfeits.get(reason, 0) + 1
    for tier, stats in results.items():
        stats["name"] = names[tier]
    return {"games": len(played), **totals, "opponents": results,
            "by_color": by_color, "forfeits": forfeits}


def summarize(baseline, played):
    from go_rating import performance_rating, rating_se, score_from_elo
    names = baseline["tier_names"]
    policy = baseline["evaluation"]
    placement = game_stats([(r, p) for r, p in played if r["phase"] == "placement"], names)
    match = game_stats([(r, p) for r, p in played if r["phase"] == "rating"], names)
    last = next(reversed(placement["opponents"]))
    below = placement["opponents"][last]["points"] < policy["placement_min_points"]
    placement.update(stop_tier=last, stop_tier_name=names[last],
                     stop_reason="below_half" if below else "all_passed")
    tiers = rating_pair(baseline["tiers"], last)
    n = policy["rating_games_per_tier"]
    scale = baseline["scale"]
    pair = [scale["opponent_elo"][t] for t in tiers]
    points = match["points"]
    rating = performance_rating(pair, n, points)
    return {"rating": rating, "score": score_from_elo(rating, scale),
            "rating_tiers": tiers, "rating_games": match["games"], "rating_points": points,
            "rating_se": rating_se(rating, pair, n), "rating_extreme": points in (0, 2 * n),
            "placement": placement, "rating_match": match, **game_stats(played, names)}


def evaluate(args):
    baseline = read_json(args.baselines)
    policy = baseline["evaluation"]
    engine = args.engine.resolve()
    settings = {"schema": SCHEMA, "mode": "evaluate", "tiers": baseline["tiers"],
                "official": baseline["official"], "tier_names": baseline["tier_names"],
                "baseline_sha256": hashlib.sha256(args.baselines.read_bytes()).hexdigest(),
                "engine": str(engine), "seed": policy["seed"],
                "placement_games_per_tier": policy["placement_games_per_tier"],
                "placement_min_points": policy["placement_min_points"],
                "rating_games_per_tier": policy["rating_games_per_tier"]}
    saved = args.out / "run.json"
    if saved.exists() and read_json(saved)["settings"] != settings:
        saved.unlink()  # The engine or the baseline changed. Play the event again.
    state = execute(settings, args.out, submission_spec(engine, policy))
    report = {**summarize(baseline, played_games(state, args.out)), "baseline_sha256": settings["baseline_sha256"]}
    write_json(args.out / "score.json", report)
    print(json.dumps(report, ensure_ascii=False, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    cal = sub.add_parser("calibrate", help="运行或续跑所列档位两两换边对局，一般一次一对")
    cal.add_argument("--out", type=Path, required=True)
    cal.add_argument("--tiers", help="默认全部校准档，常用两档，逗号分隔")
    cal.add_argument("--games-per-pair", type=positive_even, default=4)
    cal.add_argument("--seed", type=int, default=20261208)
    cal.add_argument("--max-moves", type=positive_int, default=400)
    cal.add_argument("--opponent-cpus", type=cpus, default="16-27")
    cal.add_argument("--opponent-seconds", type=positive_seconds, default=60.0)
    cal.add_argument("--opponent-startup", type=positive_seconds, default=300.0)
    cal.set_defaults(func=calibrate)
    fr = sub.add_parser("freeze", help="用目录下已下的校准对局拟合名册各档实力，冻结基线和正式评测设置")
    fr.add_argument("runs", type=Path, nargs="+", help="校准输出目录或它们的上级目录")
    fr.add_argument("--output", type=Path, required=True)
    fr.add_argument("--tiers", help="默认正式七档，使用全部 15 档校准记录；自定义子集仅拟合所选档位")
    fr.add_argument("--pseudo-wins", type=float, default=0.5,
                    help="下过的每对档位各方加入的伪胜数；0 为纯最大似然")
    fr.add_argument("--max-moves", type=positive_int, default=400)
    fr.add_argument("--opponent-cpus", type=cpus, default="16-27")
    fr.add_argument("--opponent-seconds", type=positive_seconds, default=60.0)
    fr.add_argument("--opponent-startup", type=positive_seconds, default=300.0)
    fr.add_argument("--placement-games-per-tier", type=positive_even, default=PLACEMENT_GAMES,
                    help="定位每档局数，得分率至少一半才晋级")
    fr.add_argument("--rating-games-per-tier", type=positive_even, default=RATING_GAMES,
                    help="两档定级对手各自的新局数")
    fr.add_argument("--evaluation-seed", type=int, default=20261209)
    fr.add_argument("--candidate-cpus", type=cpus, default="0-15")
    fr.add_argument("--move-timeout", type=positive_seconds, default=1.0)
    fr.add_argument("--startup-timeout", type=positive_seconds, default=60.0)
    fr.add_argument("--memory-mib", type=positive_int, default=None)
    fr.set_defaults(func=freeze)
    ev = sub.add_parser("evaluate", help="按同一冻结基线对一个提交正式评分")
    ev.add_argument("--engine", type=Path, required=True, help="含 run.cmd 的 engine 目录")
    ev.add_argument("--baselines", type=Path, required=True)
    ev.add_argument("--out", type=Path, required=True)
    ev.set_defaults(func=evaluate)
    args = parser.parse_args()
    try:
        args.func(args)
    except (OSError, KeyError, ValueError) as e:
        parser.exit(2, f"{e}\n")


if __name__ == "__main__":
    if os.name == "nt":
        import ctypes
        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        if not k32.SetPriorityClass(ctypes.c_void_p(-1), 0x40):
            raise ctypes.WinError(ctypes.get_last_error())
    else:
        os.setpriority(os.PRIO_PROCESS, 0, 19)
    main()
