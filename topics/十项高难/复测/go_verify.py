"""围棋异机对照赛。只用受信参考程序，不读选手提交，不生成登记分。"""
from __future__ import annotations

import argparse
from contextlib import closing, contextmanager
from dataclasses import replace
import hashlib
import json
import math
import os
from pathlib import Path
from statistics import median
import sys


TOPIC = Path(__file__).resolve().parents[1]
SCHEMA = "go-controls-v1"
ROLES = ("cpu", "gpu", "mixed")
SEED = 90403183


def _read(path):
    return json.loads(Path(path).read_bytes())


def _write(path, obj):
    with path.open("x", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2, allow_nan=False)
        f.write("\n")


def _sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def _text_sha(path):
    return hashlib.sha256(path.read_text("utf-8-sig").encode("utf-8")).hexdigest()


def _tree(path):
    """按内容核对自备程序，包含依赖文件与权重，不把安装目录计入版本。"""
    if not (path / "run.cmd").is_file():
        raise ValueError(f"缺少参考引擎入口 {path / 'run.cmd'}")
    h = hashlib.sha256()
    for p in sorted(path.rglob("*")):
        if p.is_symlink() or p.is_junction():
            raise ValueError(f"参考引擎目录内不接受链接 {p}")
        if p.is_file():
            h.update(p.relative_to(path).as_posix().encode() + b"\0" + _sha(p).encode())
    return h.hexdigest()


def _outside(path, forbidden):
    if any(path == root or root in path.parents or path in root.parents for root in forbidden):
        raise ValueError(f"对照程序、报告、仓库和作答轮次须相互隔离 {path}")


def _separate(path, run, topic):
    root = topic.parent.parent
    allowed = path.is_relative_to(root / "Probe") and path != root / "Probe"
    _outside(path, (run,) if allowed else (run, root))


def _baseline(original, local, decision):
    """仅允许资源与时间变化，不允许另换档位、计分定义或正式种子。"""
    if original.get("schema") != "go-tournament-v7-baseline":
        raise ValueError("需要本版 配套基线")
    candidate = original["evaluation"] | {
        "candidate_cpus": decision["candidate_cpus"], "move_timeout": decision["move_timeout"],
        "startup_timeout": decision["startup_timeout"],
    }
    expected = original | {"evaluation": candidate,
                           "official": original["official"] | {"cpus": decision["opponent_cpus"]}}
    if local != expected:
        raise ValueError("本地围棋赛程与已核对的资源、时限或原版基线不符")


def _panel(base, tiers, pairs):
    chosen = tiers.split(",")
    if chosen != [tier for tier in base["tiers"] if tier in chosen]:
        raise ValueError("请从正式档位中按顺序选择，档位不可重复")
    if type(pairs) is not int or pairs <= 0:
        raise ValueError("每档换边对数须是正整数")
    return chosen


def _results(games, move_timeout):
    if type(move_timeout) not in (int, float) or not math.isfinite(move_timeout) or move_timeout <= 0:
        raise ValueError("对照回执的单手预算无效")
    totals = {}
    for item in games:
        if (type(item["points"]) not in (int, float) or item["points"] not in (0, .5, 1)
                or type(item["timeout"]) is not bool or (item["timeout"] and item["points"] != 0)
                or type(item["genmove_calls"]) is not int or item["genmove_calls"] < 0
                or not all(type(item[k]) in (int, float) and math.isfinite(item[k]) and item[k] >= 0
                           for k in ("genmove_total_s", "genmove_max_s", "startup_s"))):
            raise ValueError("对照回执中的战绩或耗时无效")
        key = item["role"] + "/" + item["tier"]
        row = totals.setdefault(key, dict(wins=0, draws=0, losses=0, timeouts=0,
                                          calls=0, elapsed=0.0, max_s=0.0, startup=[]))
        row[{1: "wins", 0.5: "draws", 0: "losses"}[item["points"]]] += 1
        row["timeouts"] += int(item["timeout"])
        row["calls"] += item["genmove_calls"]
        row["elapsed"] += item["genmove_total_s"]
        row["max_s"] = max(row["max_s"], item["genmove_max_s"])
        row["startup"].append(item["startup_s"])
    for row in totals.values():
        row["startup_median_s"] = median(row.pop("startup"))
        total = row.pop("elapsed")
        row["mean_s"] = total / row["calls"] if row["calls"] else None
        row["mean_budget_fraction"] = row["mean_s"] / move_timeout if row["calls"] else None
    return totals


def _check_reference(local, reference):
    if (reference.get("schema") != SCHEMA or reference.get("status") != "reference_missing"
            or reference.get("identity") != local["identity"]):
        raise ValueError("对照记录须来自独立参考端，且对照引擎、档位、规则、裁判及模型必须一致")
    if (reference.get("reference_capture") is not True or local["reference_capture"]
            or not local["reference_sample_sha256"]
            or reference.get("measurement_sha256") != local["reference_sample_sha256"]):
        raise ValueError("对照赛与本轮校准使用的围棋参考样本不匹配")
    return _results(reference["games"], reference["evaluation"]["move_timeout"])


def _paired(local, reference):
    old_stats = _check_reference(local, reference)
    old, new = reference["games"], local["games"]
    if len(old) != len(new) or not old:
        raise ValueError("对照赛未成对完成")
    result = {}
    for a, b in zip(old, new, strict=True):
        if any(a[k] != b[k] for k in ("role", "tier", "color", "seed")):
            raise ValueError("两端对照的角色、种子或换边位置不匹配")
        key = a["role"] + "/" + a["tier"]
        row = result.setdefault(key, {"changed_outcomes": 0, "game_points_delta": 0,
                                      "timeouts_delta": 0})
        row["changed_outcomes"] += int(a["points"] != b["points"])
        row["game_points_delta"] += b["points"] - a["points"]
        row["timeouts_delta"] += int(b["timeout"]) - int(a["timeout"])
    new_stats = _results(new, local["evaluation"]["move_timeout"])
    for key, row in result.items():
        for field in ("startup_median_s", "mean_s", "max_s", "mean_budget_fraction"):
            x, y = old_stats[key][field], new_stats[key][field]
            row[field + "_ratio"] = y / x if x and y is not None else None
    return result


def _record(row, game, role, tier, valid_result):
    if not valid_result(row, game) or game.get("seed") != row["seed"]:
        raise ValueError(f"裁判或对手故障，检查 {row['id']} 的原始记录")
    color = "B" if row["black"] == "submission" else "W"
    if game["fault_color"] and game["reason"] != "timeout":
        raise ValueError(f"参考程序未正常运行 {row['id']} {game['reason']}")
    clock = game["timing"][color]
    return {"role": role, "tier": tier, "color": color, "seed": row["seed"],
            "points": game["points"][color], "reason": game["reason"],
            "timeout": game["fault_color"] == color and game["reason"] == "timeout",
            "startup_s": clock["startup"], "genmove_calls": clock["genmove_calls"],
            "genmove_total_s": clock["total_genmove"], "genmove_max_s": clock["max_genmove"],
            "opponent_s": game["timing"]["W" if color == "B" else "B"]["total_genmove"],
            "receipt": "games/" + row["id"] + ".json"}


@contextmanager
def _runtime(grader, visible):
    # 用可信判卷副本。不要让此前导入的练习模块或另一轮的 CUDA 配置混入赛程。
    old_path = sys.path[:]
    previous = os.environ.get("CUDA_VISIBLE_DEVICES")
    modules = ("go_tournament", "go_rating", "go_match", "go_board", "gtp_engine", "practice_kata",
               "win_job", "kata_profiles", "kata_session")
    prior = {name: sys.modules.pop(name) for name in modules if name in sys.modules}
    try:
        sys.path.insert(0, str(grader))
        if visible is not None:
            os.environ["CUDA_VISIBLE_DEVICES"] = str(visible)
        import go_tournament as tournament
        from kata_session import TournamentSession, RESIDENT
        from go_match import EngineSpec
        yield tournament, TournamentSession, RESIDENT, EngineSpec
    finally:
        for name in modules:
            sys.modules.pop(name, None)
        sys.modules.update(prior)
        sys.path[:] = old_path
        if previous is None:
            os.environ.pop("CUDA_VISIBLE_DEVICES", None)
        else:
            os.environ["CUDA_VISIBLE_DEVICES"] = previous


def _roster(engines, run, topic, out, has_gpu):
    if engines is None:
        return {r: None for r in (ROLES if has_gpu else ("cpu",))}
    config = Path(engines).resolve()
    _separate(config, run, topic)
    _outside(config, (out,))
    mapping = _read(config)
    if not isinstance(mapping, dict) or not mapping or not set(mapping) <= set(ROLES):
        raise ValueError("对照清单应只含 cpu、gpu、mixed 中一项或多项")
    roster = {}
    for role in ROLES:
        if role in mapping:
            path = (config.parent / mapping[role]).resolve()
            _separate(path, run, topic)
            _outside(path, (out,))
            roster[role] = path
    return roster


def verify(topic, run, out, *, reference=None, engines=None, tiers="1d", pairs=1):
    """显式启动独立对照赛。两端都用相同的参考引擎、非正式种子和档位。"""
    import auto_go
    topic, run, out = (Path(p).resolve() for p in (topic, run, out))
    _separate(out, run, topic)
    record = _read(run / "record.json")
    if os.name != "nt" or record["task"] != "go-engine" or (run / "issued.json").exists():
        raise ValueError("围棋对照需要 Windows 及已准备、尚未发卷的围棋复测轮次")
    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        raise ValueError("对照赛请使用新的空目录")
    judge = run / "judge"
    decision = _read(judge / "go.json")
    cal = record["calibration"]
    if decision != cal["special"]:
        raise ValueError("裁判的围棋校准参数与本轮记录不一致")
    problems = auto_go.verify(topic, run, decision)
    if problems:
        raise ValueError("围棋判卷副本未通过核对 " + "、".join(problems))
    grader = judge / "grading" / "博弈智能"
    data = judge / "statements" / "博弈智能" / "围棋对弈引擎" / "data"
    original = topic / "grading" / "博弈智能"
    local = _read(grader / "baselines.local.json")
    _baseline(_read(original / "baselines.json"), local, decision)
    chosen = _panel(local, tiers, pairs)
    policy = local["evaluation"]
    roster = _roster(engines, run, topic, out, decision.get("gpu_status") == "ok")
    external = {r: _tree(path) if path else "builtin" for r, path in roster.items()}
    if reference is not None:
        _outside(Path(reference).resolve(), (run, out))
    raw = Path(reference).read_bytes() if reference is not None else None
    old = json.loads(raw) if raw is not None else None
    if reference is not None and not isinstance(old, dict):
        raise ValueError("参考端诊断记录格式无效")
    report = {"schema": SCHEMA, "status": "reference_missing" if old is None else "paired",
              "comparison": None, "games": [], "evaluation": policy, "summary": {},
              "reference_capture": record["reference_capture"], "measurement_sha256": cal["measurement_sha256"],
              "reference_sample_sha256": cal["reference_sample_sha256"], "applied": decision["applied"],
              "opponent_cpus": local["official"]["cpus"], "gpu_status": decision.get("gpu_status")}
    with _runtime(grader, decision.get("cuda_visible_devices")) as (t, Session, resident, Spec):
        models = resident.parent / "models"
        from kata_profiles import SMALL_MODEL, MEDIUM_MODEL
        from practice_kata import HUMAN_MODEL
        identity = report["identity"] = {
            "tiers": chosen, "pairs": pairs, "controls": external, "seed": SEED,
            "adapter": _text_sha(Path(__file__)),
            "tools": record["tools_sha256"],
            "baseline": _text_sha(original / "baselines.json"),
            "resident": _sha(resident), "networks": {m: _sha(models / m) for m in (SMALL_MODEL, MEDIUM_MODEL, HUMAN_MODEL)},
            "grader": {p.name: _text_sha(p) for p in original.iterdir() if p.suffix in (".py", ".cfg")},
            "gtp": {p.name: _text_sha(p) for p in (topic / "statements/博弈智能/围棋对弈引擎/data").glob("*.py")},
        }
        schedule = {role: t.schedule("control-" + role, chosen, pairs * 2, SEED) for role in roster}
        if old is not None:
            _check_reference(report, old)
            expected = [(r, t.opponent(g), "B" if g["black"] == "submission" else "W", g["seed"])
                        for r, rows in schedule.items() for g in rows]
            if [(g["role"], g["tier"], g["color"], g["seed"]) for g in old["games"]] != expected:
                raise ValueError("参考赛局与预定档位、种子、换边或局数不匹配")
        _write(out / "settings.json", identity)
        (out / "games").mkdir()
        for role, directory in roster.items():
            if directory:
                spec = t.submission_spec(directory, policy)
                spec = replace(spec, env={**(spec.env or {}), "GO_CONTROL_SECONDS": str(policy["move_timeout"])})
            else:
                python = decision["python" if role == "cpu" else "torch_python"]
                spec = Spec([str(python), "-E", "-P", "-B", "-X", "utf8",
                             str(Path(__file__).resolve()), "--fixture", role, str(data)],
                            cwd=str(out), cpus=policy["candidate_cpus"], startup_timeout=policy["startup_timeout"],
                            move_timeout=policy["move_timeout"], memory_limit_mib=policy["memory_mib"])
            with closing(Session()) as session:
                for row in schedule[role]:
                    tier = t.opponent(row)
                    game = t.run_one(row, out / "games" / row["id"], local, spec, session)
                    report["games"].append(_record(row, game, role, tier, t.valid_result))
            if directory and _tree(directory) != external[role]:
                raise ValueError(f"{role} 引擎文件已在比赛中变化，请在独立副本重新核对")
    report["summary"] = _results(report["games"], policy["move_timeout"])
    if old is not None:
        report["comparison"] = _paired(report, old)
        report["reference_sha256"] = hashlib.sha256(raw).hexdigest()
    _write(out / "diagnostic.json", report)
    return report


def _fixture(mode, data):
    """固定工作量的 GTP 冒烟对照。使用独立棋盘评价，不加载模型答卷或正式对手。"""
    sys.path.insert(0, data)
    from go_board import Board
    board = Board()
    if mode != "cpu":
        import torch
        from torch.nn.functional import avg_pool2d
        torch.set_num_threads(1)

        def influence(stone, positions):
            # 每个合法候选棋面做一次独立推演，按批量计算稳定的短程控制力。
            cells = torch.frombuffer(bytearray().join(positions), dtype=torch.uint8).to("cuda:0")
            x = (cells == stone).float() - (cells == 3 - stone).float()
            plane = x.reshape(-1, 1, 19, 19)
            y = plane
            for _ in range(6):
                y = avg_pool2d(y, 3, stride=1, padding=1) * .8 + plane * .2
            return (y * 4).tanh().mul(8).sum((1, 2, 3)).round().int().tolist()

        influence(1, [board._cells] * 361)  # 工作区预热计入引擎启动

    def choose(color):
        stone = 1 if color == "B" else 2
        moves, positions = [], []
        for point, old in enumerate(board._cells):
            if old:
                continue
            try:
                after, captures = board._after(stone, point)
            except ValueError:
                continue
            adjacent = board._adj[point]
            liberties = sum(after[n] == 0 for n in adjacent)
            if not captures and not liberties and all(after[n] == stone for n in adjacent):
                continue
            score = 300 * captures + 3 * liberties
            if mode != "gpu":
                allies, _ = board._group(after, point)
                free = {n for p in allies for n in board._adj[p] if not after[n]}
                score += min(8, len(free)) * 3 - 50 * (len(free) <= 1)
            moves.append((score, -abs(point % 19 - 9) - abs(point // 19 - 9), point))
            positions.append(after)
        if moves and mode != "cpu":
            moves = [(s + v, tie, p) for (s, tie, p), v in zip(moves, influence(stone, positions), strict=True)]
        return board._vertex(max(moves)[-1]) if moves else "pass"

    for line in sys.stdin:
        number, command, *args = line.split()
        answer = ""
        if command == "protocol_version":
            answer = "2"
        elif command == "name":
            answer = "Retest-" + mode
        elif command == "version":
            answer = "1"
        elif command == "clear_board":
            board = Board()
        elif command == "play":
            board.play(*args)
        elif command == "genmove":
            answer = choose(args[0])
            board.play(args[0], answer)
        elif command not in ("quit", "komi", "boardsize"):
            print("?" + number + " unsupported\n", flush=True)
            continue
        print("=" + number + (" " + answer if answer else "") + "\n", flush=True)
        if command == "quit":
            return


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--reference", type=Path)
    parser.add_argument("--engines", type=Path)
    parser.add_argument("--tiers", default="1d")
    parser.add_argument("--pairs", type=int, default=1)
    args = parser.parse_args()
    try:
        from autocal import verify_run
        verify_run(args.run.resolve())
        result = verify(TOPIC, **vars(args))
    except (OSError, ValueError, KeyError, TypeError, RuntimeError, ImportError) as error:
        parser.error(str(error))
    print(json.dumps({k: result[k] for k in ("status", "summary", "comparison")}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "--fixture" and sys.argv[2] in ROLES:
        _fixture(*sys.argv[2:])
    else:
        main()
