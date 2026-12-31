"""Shared 19x19 referee for the practice arena and the official tournament."""
import json
import math
import os
import time
import uuid
from contextlib import ExitStack
from datetime import datetime, timezone
from pathlib import Path

from go_board import Board, KOMI, normalize_vertex, to_sgf
from gtp_engine import Engine, EngineFailure, EngineSpec
from practice_kata import PAIRING_RULE, is_practice


COLORS = ("B", "W")
OTHER = {"B": "W", "W": "B"}
RULES = "Chinese (area, positional superko, no suicide)"


def _end(record, reason, winner=None, suffix=None, detail="", fault_color=None):
    if winner == "draw":
        result, points = "0", {"B": 0.5, "W": 0.5}
    elif winner is None:
        result, points = "Void", {"B": None, "W": None}
    else:
        result = f"{winner}+{suffix}"
        points = {c: int(c == winner) for c in COLORS}
    record.update(reason=reason, winner=winner, result=result, points=points,
                  detail=detail, fault_color=fault_color)


def _player_info(spec, move_timeout, startup_timeout):
    return {"name": spec.display_name or Path(spec.argv[0]).name, "version": "", "cpus": spec.cpus,
            "memory_limit_mib": spec.memory_limit_mib,
            "move_timeout": spec.move_timeout or move_timeout,
            "startup_timeout": spec.startup_timeout or startup_timeout}


def _forfeit(record, side, failure):
    _end(record, failure.reason, OTHER[side], "T" if failure.reason == "timeout" else "F",
         detail=str(failure)[:2048], fault_color=side)


class EngineSession:
    """Reuse only explicitly selected engines, at most one player and one judge."""

    def __init__(self, seed):
        self.seed = seed
        self.cached = {}

    def accepts(self, spec):
        raise NotImplementedError

    def compatible(self, previous, spec):
        return previous == spec

    def initialize(self, role, engine, spec, seed, deadline, timing):
        engine.initialize(deadline)

    def take(self, role, spec):
        old = self.cached.pop(role, None)
        if old:
            previous, engine = old
            if self.compatible(previous, spec) and engine.can_quit and engine.process.poll() is None:
                return engine
            engine.close()
        return None

    def discard(self, role):
        old = self.cached.pop(role, None)
        if old:
            old[1].close()

    def close(self):
        try:
            self.discard("player")
        finally:
            self.discard("judge")


def _replay(engine, moves, timeout):
    for move in moves:
        cmd = f"play {move['color']} {move['vertex']}"
        if engine.ask(cmd, timeout):
            raise EngineFailure("protocol_error", f"{cmd}: expected empty success response")


class PracticeSession(EngineSession):
    def accepts(self, spec):
        return is_practice(spec)

    def replay(self, engine, moves, timeout, seed):
        _replay(engine, moves, timeout)


def _launch(stack, spec, seed, info, timing, session=None, role="player"):
    start = time.perf_counter()
    engine = None
    process_seed = seed
    if session is not None and session.accepts(spec):
        engine = session.take(role, spec)
        process_seed = session.seed
        timing.update(reused=engine is not None, process_seed=process_seed)
    else:
        session = None
    try:
        if engine is None:
            engine = Engine(spec, process_seed)
        deadline = start + info["startup_timeout"]
        if session is None:
            engine.initialize(deadline)
        else:
            session.initialize(role, engine, spec, seed, deadline, timing)
    except BaseException:
        timing["startup"] = time.perf_counter() - start
        if engine is not None:
            engine.close()
        raise
    timing["startup"] = time.perf_counter() - start
    info["gtp_name"] = engine.name
    info["name"], info["version"] = spec.display_name or engine.name, engine.version
    if session is None:
        stack.callback(engine.close)
    else:
        session.cached[role] = (spec, engine)
    return engine


def _run_players(record, board, specs, session):
    timing = record["timing"]
    with ExitStack() as stack:
        engines = {}
        failures = {}
        for color in COLORS:
            try:
                engines[color] = _launch(stack, specs[color], record["seed"], record["players"][color],
                                         timing[color], session)
            except EngineFailure as exc:
                failures[color] = exc
        if len(failures) == 2:
            _end(record, "double_failure", detail=" | ".join(f"{c}: {e}" for c, e in failures.items()))
            return
        if failures:
            side, error = next(iter(failures.items()))
            _forfeit(record, side, error)
            return
        color = "B"
        passes = 0
        while True:
            engine = engines[color]
            opponent = OTHER[color]
            budget = record["players"][color]["move_timeout"]
            try:
                try:
                    response = engine.ask(f"genmove {color}", budget)
                finally:
                    elapsed = engine.last_elapsed
                    timing[color]["max_genmove"] = max(timing[color]["max_genmove"], elapsed)
                    timing[color]["total_genmove"] += elapsed
                    timing[color]["genmove_calls"] += 1
            except EngineFailure as exc:
                record["last_attempt"] = {"color": color, "command": engine.last_command, "time": elapsed}
                _forfeit(record, color, exc)
                return
            if response.lower() == "resign":
                record["last_attempt"] = {"color": color, "vertex": "resign", "time": elapsed}
                _end(record, "resignation", opponent, "R")
                return
            try:
                vertex = normalize_vertex(response)
                captures = board.play(color, vertex)
            except ValueError as exc:
                record["last_attempt"] = {"color": color, "vertex": response[:256], "time": elapsed}
                _forfeit(record, color, EngineFailure("illegal_move", f"{response[:256]!r}: {str(exc)[:256]}"))
                return
            record["moves"].append({"color": color, "vertex": vertex, "time": elapsed, "captures": captures})
            passes = passes + 1 if vertex == "pass" else 0
            if passes == 2 or len(record["moves"]) == record["limits"]["max_moves"]:
                record["reason"] = "two_passes" if passes == 2 else "move_limit"
                return
            try:
                peer = engines[opponent]
                if peer.ask(f"play {color} {vertex}", record["players"][opponent]["move_timeout"]):
                    raise EngineFailure("protocol_error", "play: expected empty success response")
            except EngineFailure as exc:
                record["last_attempt"] = {"color": opponent, "command": peer.last_command, "time": peer.last_elapsed}
                _forfeit(record, opponent, exc)
                return
            color = opponent


def _adjudicate(record, board, judge, session):
    trigger = record["reason"]
    dead = []
    verdict = {"trigger": trigger, "mode": "raw_area" if judge is None else "engine_dead_list"}
    record["adjudication"] = verdict
    if judge is not None:
        # Submitted players are always closed before adjudication.
        start = time.perf_counter()
        info = _player_info(judge, 60.0, 120.0)
        verdict["engine"] = info
        try:
            with ExitStack() as stack:
                engine = _launch(stack, judge, record["seed"], info, verdict, session, "judge")
                if session is not None and session.accepts(judge):
                    session.replay(engine, record["moves"], info["move_timeout"], record["seed"])
                else:
                    _replay(engine, record["moves"], info["move_timeout"])
                raw = engine.ask("final_status_list dead", info["move_timeout"])
                dead = board.dead_stones(raw.split())
        except (EngineFailure, ValueError, OSError) as exc:
            if session is not None:
                session.discard("judge")
            _end(record, "judge_error", detail=f"{type(exc).__name__}: {exc}"[:2048])
            return
        finally:
            verdict["elapsed"] = time.perf_counter() - start
    score = board.score(dead=dead, komi=record["komi"])
    verdict.update(dead=dead, score=score)
    margin = score["margin"]
    if margin == 0:
        _end(record, trigger, "draw")
    else:
        _end(record, trigger, "B" if margin > 0 else "W", f"{abs(margin):g}")


def _sgf_value(value):
    return "[" + str(value).replace("\\", "\\\\").replace("]", "\\]").replace("\r", "") + "]"


def _to_sgf(record):
    prop = _sgf_value
    colors = record["players"]
    nodes = [f"(;GM[1]FF[4]CA[UTF-8]AP[GoMatch:1]SZ[19]KM[{record['komi']:g}]RU{prop(RULES)}"
             f"DT{prop(record['started_at'][:10])}PB{prop(colors['B']['name'])}PW{prop(colors['W']['name'])}"
             f"RE{prop(record['result'])}GC{prop('seed=' + str(record['seed']))}"]
    for move in record["moves"]:
        nodes.append(f";{move['color']}{prop(to_sgf(move['vertex']))}TS[{move['time']:.6f}]")
    verdict = record["adjudication"]
    text = [record["reason"], record["result"]]
    if record["detail"]:
        text.append(record["detail"])
    if verdict:
        text.append(verdict["mode"])
        if "engine" in verdict:
            info = verdict["engine"]
            text.append(f"judge={info['name']} {info['version']}")
        if "score" in verdict:
            score = verdict["score"]
            text.append(f"black={score['black_area']} white={score['white_area']} neutral={score['neutral']} komi={score['komi']:g}")
        if verdict.get("dead"):
            nodes[-1] += "MA" + "".join(prop(to_sgf(v)) for v in verdict["dead"])
    if record["last_attempt"]:
        text.append(json.dumps(record["last_attempt"], ensure_ascii=False))
    nodes[-1] += "C" + prop("\n".join(text)) + ")"
    return "\n".join(nodes) + "\n"


def _save(prefix, record):
    prefix = Path(prefix)
    prefix.parent.mkdir(parents=True, exist_ok=True)
    # Write JSON last so its presence signals a complete, readable game to a batch runner.
    for ext, contents in ((".sgf", _to_sgf(record)),
                          (".json", json.dumps(record, ensure_ascii=False, indent=2, allow_nan=False) + "\n")):
        target = Path(str(prefix) + ext)
        tmp = target.with_name(f"{target.name}.{uuid.uuid4().hex}.tmp")
        try:
            tmp.write_text(contents, encoding="utf-8")
            os.replace(tmp, target)
        finally:
            tmp.unlink(missing_ok=True)


def play_game(black, white, *, out_prefix, seed=1, move_timeout=2.0, startup_timeout=60.0,
              max_moves=400, judge=None, practice_session=None):
    """Play a complete game, returning exactly the JSON record written to out_prefix.json.

    A judge (EngineSpec) is required for official scoring. With judge=None all stones
    on the final board are provisionally counted alive for offline CPU development.
    Draws have winner="draw" and result="0". A Void result has no winner. fault_color identifies an engine's forfeit.
    """
    if not isinstance(max_moves, int) or max_moves < 1:
        raise ValueError("max_moves must be a positive integer")
    if any(not math.isfinite(t) or t <= 0 for t in (move_timeout, startup_timeout)):
        raise ValueError("timeouts must be positive and finite")
    if is_practice(black) and is_practice(white):
        raise ValueError(PAIRING_RULE)
    specs = {"B": black, "W": white}
    start = time.perf_counter()
    record = {"schema_version": 1, "seed": seed, "started_at": datetime.now(timezone.utc).isoformat(),
              "size": 19, "komi": KOMI, "rules": RULES,
              "limits": {"max_moves": max_moves, "move_timeout": move_timeout, "startup_timeout": startup_timeout},
              "players": {c: _player_info(s, move_timeout, startup_timeout) for c, s in specs.items()},
              "moves": [], "last_attempt": None, "adjudication": None,
              "timing": {c: {"startup": 0.0, "max_genmove": 0.0, "total_genmove": 0.0,
                             "genmove_calls": 0} for c in COLORS}}
    board = Board()
    try:
        _run_players(record, board, specs, practice_session)
        fault = record.get("fault_color")
        if practice_session is not None and fault and practice_session.accepts(specs[fault]):
            practice_session.discard("player")
        if record["reason"] in ("two_passes", "move_limit"):
            _adjudicate(record, board, judge, practice_session)
    except OSError as exc:
        if practice_session is not None:
            practice_session.close()
        _end(record, "infrastructure_error", detail=str(exc)[:2048])
    record["captures"] = board.captures.copy()
    record["max_move_seconds"] = {c: record["timing"][c]["max_genmove"] for c in COLORS}
    record["move_count"] = len(record["moves"])
    record["duration_seconds"] = time.perf_counter() - start
    _save(out_prefix, record)
    return record

