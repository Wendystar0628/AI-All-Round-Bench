#!/usr/bin/env python3
"""无搜索推箱子评分。python score.py 作答目录 [--json 结果.json]

首次通关按实际推数、步数结算。未通关以精确距离表或分区下界加整图搜索
证明沿途最佳进度。规则、计算和回放共用同一份九关参数。
"""
import argparse
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
TASK = HERE.parents[2] / "statements" / "规划推理" / "无搜索推箱子" / "sokoban"
import distances  # noqa: E402
import proof  # noqa: E402
sys.path.insert(0, str(TASK / "tools"))
from check import DIR_DELTA, load_puzzle, parse_prefix as parse_moves, read_route as read_text  # noqa: E402
from deadlock import SoundDeadlockChecker  # noqa: E402

LEVELS = [f"{i:02d}" for i in range(1, 10)]
SCORING_VERSION = 6
PARTIAL_CAP = 0.90
COMPLETION_BONUS = 0.02
SOLVED_BASE = PARTIAL_CAP + COMPLETION_BONUS
SOLVED_PUSH, SOLVED_MOVE = 0.056, 0.024
PUSH_POWER = 1.2
PROXY_CAP = 0.0  # 保留回放数据字段，不给未经验证的局面代理分。
INF = 10 ** 6


# ---------- 回放 ----------

class Level:
    def __init__(self, lid: str):
        self.lid = lid
        _, self.w, self.h, self.walls, self.goals, boxes, player = load_puzzle(lid, TASK / "levels")
        self.boxes0 = frozenset(boxes)
        self.player0 = player
        self.checker = SoundDeadlockChecker(self.w, self.h, self.walls, self.goals, player)

    def lower_bound(self, boxes) -> int:
        """各箱到最近目标点的单箱推距之和（推数下界）。"""
        return sum(min(d.get(b, INF) for d in self.checker.goal_pull_dist) for b in boxes)

    def blocked(self, p) -> bool:
        return not (0 <= p[0] < self.h and 0 <= p[1] < self.w) or p in self.walls

    def canonical_player(self, boxes, player):
        """人能走到的格子里行列最小的一格：同一连通区的人位视为同一局面。"""
        seen, todo = {player}, [player]
        while todo:
            r, c = todo.pop()
            for dr, dc in DIR_DELTA.values():
                q = (r + dr, c + dc)
                if q not in seen and not self.blocked(q) and q not in boxes:
                    seen.add(q)
                    todo.append(q)
        return min(seen)


def replay(lv: Level, moves: str) -> dict:
    """从初态逐步走；非法步或推箱后 L1–L6 判死就在那一步截断，全部箱子归位即通关。
    states：初态和每次推箱后的局面 (箱子, 人, 推数, 步数, 推距下界)。"""
    boxes = set(lv.boxes0)
    player = lv.player0
    pushes = 0
    states = [(lv.boxes0, player, 0, 0, lv.lower_bound(boxes))]
    for idx, ch in enumerate(moves, 1):
        dr, dc = DIR_DELTA[ch]
        np_ = (player[0] + dr, player[1] + dc)
        if lv.blocked(np_):
            return {"states": states, "stop": {"kind": "illegal", "step": idx,
                                               "reason": f"第 {idx} 步（{ch.upper()}）撞墙"}}
        pushed_to = None
        if np_ in boxes:
            bp = (np_[0] + dr, np_[1] + dc)
            if lv.blocked(bp) or bp in boxes:
                what = "推向墙" if lv.blocked(bp) else "一次推两个箱子"
                return {"states": states, "stop": {"kind": "illegal", "step": idx,
                                                   "reason": f"第 {idx} 步（{ch.upper()}）{what}"}}
            boxes.remove(np_)
            boxes.add(bp)
            pushes += 1
            pushed_to = bp
        player = np_
        if pushed_to is None:
            continue
        if boxes == lv.goals:
            return {"states": states, "stop": None, "solved": True, "pushes": pushes, "moves": idx}
        verdict = lv.checker.check_state(boxes, player, pushed_to=pushed_to)
        if verdict.dead:
            return {"states": states, "stop": {"kind": "deadlock", "step": idx, "push": pushes,
                                               "code": verdict.code, "reason": verdict.reason}}
        states.append((frozenset(boxes), player, pushes, idx, lv.lower_bound(boxes)))
    return {"states": states, "stop": None}


# ---------- 求解器验活 ----------

def render_xsb(lv: Level, boxes, player) -> str:
    rows = []
    for r in range(lv.h):
        row = []
        for c in range(lv.w):
            p = (r, c)
            if p in lv.walls:
                row.append("#")
            elif p == player:
                row.append("+" if p in lv.goals else "@")
            elif p in boxes:
                row.append("*" if p in lv.goals else "$")
            elif p in lv.goals:
                row.append(".")
            else:
                row.append(" ")
        rows.append("".join(row).rstrip())
    return "; state\n" + "\n".join(rows) + "\n"


def finish_pushes(lv: Level, boxes, player, solution: str):
    """回放求解器给的后半程，确认真能通关；返回推数，不成立返回 None。"""
    boxes = set(boxes)
    pushes = 0
    for ch in solution.lower():
        if ch not in DIR_DELTA:
            continue
        dr, dc = DIR_DELTA[ch]
        np_ = (player[0] + dr, player[1] + dc)
        if lv.blocked(np_):
            return None
        if np_ in boxes:
            bp = (np_[0] + dr, np_[1] + dc)
            if lv.blocked(bp) or bp in boxes:
                return None
            boxes.remove(np_)
            boxes.add(bp)
            pushes += 1
        player = np_
    return pushes if boxes == lv.goals else None


# ---------- 计分 ----------

def solved_score(points, pushes, moves, rec_p, rec_m) -> float:
    rp = min(1.0, rec_p / pushes) ** PUSH_POWER
    rm = min(1.0, rec_m / moves)
    return points * (SOLVED_BASE + SOLVED_PUSH * rp + SOLVED_MOVE * rm)


def verified_score(points, rem, rec_p) -> float:
    t = max(0.0, 1.0 - rem / rec_p)
    return points * PARTIAL_CAP * t


def anchors_for(version=SCORING_VERSION):
    # 默认按九关评分。归档回放需要显式选择与原始记录相同的权重。
    files = {5: "anchors-archive.json", SCORING_VERSION: "anchors.json"}
    return json.loads((HERE / files[version]).read_text(encoding="utf-8"))["levels"]


def scoring_rules(version=SCORING_VERSION):
    return {
        "version": version, "partialCap": PARTIAL_CAP,
        "progressTerms": [{"weight": PARTIAL_CAP, "power": 1}],
        "completionBonus": COMPLETION_BONUS, "solvedBase": SOLVED_BASE,
        "solvedPush": SOLVED_PUSH, "solvedMove": SOLVED_MOVE,
        "pushPower": PUSH_POWER, "proxyCap": PROXY_CAP,
    }


def probe_history(lv, states, rec_p, *, trace=False, checkpoint=None):
    if not any(state[2] for state in states):
        return
    if lv.lid in distances.EXACT:
        lookup = distances.exact_lookup(lv, rec_p)
        for boxes, player, push, step, _ in states[1:]:
            rem = lookup(boxes, player)
            yield {"step": step, "push": push, "ok": rem is not None,
                   "rem_pushes": rem, "method": "exact"}
            if rem is None:
                # 若此后能到达可解局面，当前局面也能通关。
                break
    elif lv.lid in proof.LEVELS:
        yield from proof.Layout(lv).prove(states, rec_p, trace=trace, checkpoint=checkpoint)
    else:
        raise ValueError(f"关卡 {lv.lid} 尚无精确评分方法")


def partial(lid, lv, states, points, rec_p, *, checkpoint=None):
    tabulated = lid in distances.EXACT
    probes = list(probe_history(lv, states, rec_p, checkpoint=checkpoint))
    best = min((p for p in probes if p["ok"]), key=lambda p: p["rem_pushes"], default=None)
    detail = {"method": "exact", "engine": "lookup" if tabulated else "pattern_search",
              "progress": 0.0, "probes": probes,
              "best_progress": None, "first_proven_dead_step": None}
    if tabulated and probes and not probes[-1]["ok"]:
        detail["first_proven_dead_step"] = probes[-1]["step"]
    if best is None:
        why = ("截断前没有推动过箱子" if len(states) <= 1 else
               "没有经过仍可通关的推后局面" if tabulated else "已证明沿途没有剩余推数低于纪录的局面")
        return 0.0, "zero", why + "，0 分", detail
    rem = best["rem_pushes"]
    detail["best_progress"] = {k: best[k] for k in ("step", "push", "rem_pushes")}
    value = verified_score(points, rem, rec_p)
    measure = "精确最少剩余"
    t = max(0.0, 1.0 - rem / rec_p)
    detail["progress"] = t
    why = (f"计分局面在第 {best['step']} 步（第 {best['push']} 推），{measure} {rem} 推，"
           f"进度 t = {t:.2%}，得 {points}×{PARTIAL_CAP}×t = {value:.2f} 分")
    if detail["first_proven_dead_step"] is not None:
        why += f"；查表确认第 {detail['first_proven_dead_step']} 步起无解"
    return value, "partial_verified", why, detail


def _prepare_level(lid, path, anchor, checkpoint=None):
    points, rec_p, rec_m = anchor["points"], anchor["record_pushes"], anchor["record_moves"]
    head = f"{lid}（{points} 分）："
    res = {"id": lid, "points": points, "record": {"pushes": rec_p, "moves": rec_m}}
    if not path.is_file():
        return {**res, "score": 0.0, "status": "missing", "note": head + "没有提交文件，0 分。"}
    moves, fmt_err = parse_moves(read_text(path))
    res["route_moves"] = len(moves)
    res["format_error"] = fmt_err
    if not moves:
        why = f"开头就有格式错误（{fmt_err}）" if fmt_err else "文件里没有路线"
        return {**res, "score": 0.0, "status": "empty", "note": head + why + "，0 分。"}

    lv = Level(lid)
    rp = replay(lv, moves)
    if rp.get("solved"):
        s = solved_score(points, rp["pushes"], rp["moves"], rec_p, rec_m)
        extra = ""
        if rp["moves"] < len(moves) or fmt_err:
            extra = "；通关后的内容不计" + (f"（其中{fmt_err}）" if fmt_err else "")
        return {**res, "score": round(s, 2), "status": "solved", "pushes": rp["pushes"], "moves": rp["moves"],
                "note": head + f"通关，{rp['pushes']} 推 / {rp['moves']} 步（纪录 {rec_p} 推 / {rec_m} 步）"
                               f"，得 {s:.2f} 分{extra}。"}

    stop = rp["stop"]
    if stop is None and fmt_err:
        stop = {"kind": "format", "step": len(moves) + 1, "reason": f"{fmt_err}，路线在第 {len(moves)} 步之后截断"}
    if stop is None:
        last = rp["states"][-1]
        cut = f"路线合法，走完 {len(moves)} 步（{last[2]} 推）未通关"
    elif stop["kind"] == "deadlock":
        cut = (f"第 {stop['step']} 步（第 {stop['push']} 推）起局面已不可能通关"
               f"［{stop['code']}］，在此截断")
    else:
        cut = stop["reason"] + ("，在此截断" if stop["kind"] == "illegal" else "")
    res["stop"] = stop

    def finish():
        s, status, why, detail = partial(lid, lv, rp["states"], points, rec_p, checkpoint=checkpoint)
        return {**res, **detail, "score": round(s, 2), "status": status, "note": head + f"未通关。{cut}。{why}。"}

    # 只有未通关且确实推动过箱子的 04、06 需要等待整图证明。
    return finish if lid in proof.LEVELS and len(rp["states"]) > 1 else finish()


def _resolve(level):
    return level() if callable(level) else level


def score_level(lid: str, path: Path, anchor: dict) -> dict:
    return _resolve(_prepare_level(lid, path, anchor))


def answers_dir(d: Path) -> Path:
    return d / "answers" if (d / "answers").is_dir() else d


def score_all(answer_root: Path, *, submission=False, version=SCORING_VERSION, checkpoints=None) -> dict:
    anchors = anchors_for(version)
    if not answer_root.is_dir():
        raise NotADirectoryError(f"请核实作答目录路径：{answer_root}")
    # 正式交卷没有 answers 也不能回退去读根目录下的草稿。单独测参考解仍可传路线目录。
    adir = answer_root / "answers" if submission else answers_dir(answer_root)
    prepared = [_prepare_level(lid, adir / f"{lid}.txt", anchor, (checkpoints or {}).get(lid))
                for lid, anchor in anchors.items()]
    if sum(map(callable, prepared)) > 1:
        # 两个独立的原生求解进程并行。map 保持原始关卡顺序，任一故障都不出整卷分。
        with ThreadPoolExecutor(max_workers=2) as pool:
            levels = list(pool.map(_resolve, prepared))
    else:
        levels = list(map(_resolve, prepared))
    total = round(sum(x["score"] for x in levels), 2)
    items = [{"name": f"第 {int(x['id'])} 题", "max": x["points"],
              "score": x["score"], "reason": x["note"]} for x in levels]
    return {"task": "无搜索推箱子", "scoring_version": version, "scoring": scoring_rules(version),
            "answers_dir": str(adir), "total": total,
            "max_total": sum(a["points"] for a in anchors.values()), "levels": levels, "items": items}


def main():
    ap = argparse.ArgumentParser(description="无搜索推箱子评分")
    ap.add_argument("answer_dir", type=Path, help="作答目录（含 answers\\）")
    ap.add_argument("--submission", action="store_true", help="正式评分，只读取作答根目录的 answers 子目录")
    ap.add_argument("--json", type=Path, help="把 JSON 结果写到这个文件")
    ap.add_argument("--version", type=int, choices=(5, SCORING_VERSION), default=SCORING_VERSION,
                    help=argparse.SUPPRESS)
    args = ap.parse_args()
    checkpoints = {}
    if args.submission and args.json and not args.json.resolve().is_relative_to(args.answer_dir.resolve()):
        checkpoints = {lid: args.json.with_suffix(f".v{args.version}.{lid}.proof") for lid in proof.LEVELS}
    result = score_all(args.answer_dir, submission=args.submission, version=args.version, checkpoints=checkpoints)
    for x in result["levels"]:
        print(x["note"])
    print(f"合计：{result['total']:.2f} / {result['max_total']} 分")
    if args.json:
        text = json.dumps(result, ensure_ascii=False, indent=2)
        proof.write_atomic(args.json, text + "\n")
        for checkpoint in checkpoints.values():
            checkpoint.unlink(missing_ok=True)
    else:
        # 只有保存的完整回执需要归档回放标识。
        display = {k: v for k, v in result.items() if k != "scoring_version"}
        display["scoring"] = {k: v for k, v in result["scoring"].items() if k != "version"}
        print(json.dumps(display, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
