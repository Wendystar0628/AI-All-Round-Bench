"""One set of trusted, warm KataGo processes per submission. Never cache a contestant."""
from dataclasses import replace
import json
from pathlib import Path
import time

from kata_profiles import KATA_ROOT
from go_match import EngineFailure, EngineSession

RESIDENT = KATA_ROOT / "katago-bench.exe"


def resident_spec(spec):
    # Only redirect our own KataGo. CPU fixtures and the submitted run.cmd are independent.
    if spec.argv[0] != str(KATA_ROOT / "katago.exe"):
        return spec
    if not RESIDENT.is_file():
        raise FileNotFoundError(f"缺少正式评分专用的 KataGo：{RESIDENT}")
    return replace(spec, argv=[str(RESIDENT), *spec.argv[1:]])


def _parameters(spec):
    """Return a complete profile, including temperatures when switching back from t78."""
    overrides = dict(item.split("=", 1) for item in spec.argv[-1].split(","))
    params = {"maxVisits": int(overrides["maxVisits"])}
    if "humanSLProfile" in overrides:
        params["humanSLProfile"] = overrides["humanSLProfile"]
    else:
        config = Path(spec.argv[spec.argv.index("-config") + 1])
        defaults = dict(line.replace(" ", "").split("=", 1)
                        for line in config.read_text(encoding="utf-8").splitlines()
                        if line.startswith(("chosenMoveTemperatureEarly ", "chosenMoveTemperature ")))
        for key in ("chosenMoveTemperatureEarly", "chosenMoveTemperature"):
            params[key] = float(overrides.get(key, defaults[key]))
    return params


def _reset(engine, seed, timeout, moves=()):
    # The private command replaces the whole search object including its RNG. A judge
    # may receive all alternating vertices here; only the independent final query remains.
    command = f"kata-bench-reset {seed}"
    if moves:
        command += " " + " ".join(m["vertex"] for m in moves)
    if engine.ask(command, timeout) != str(seed):
        raise EngineFailure("protocol_error", "KataGo 未确认本局种子")


class TournamentSession(EngineSession):
    def __init__(self):
        super().__init__(0)
        self.profile = None

    def accepts(self, spec):
        return spec.argv[0] == str(RESIDENT)

    def compatible(self, previous, spec):
        # The fixed engine, network(s), config and resource settings must still match.
        return (previous.argv[-2] == spec.argv[-2] == "-override-config" and
                replace(previous, argv=previous.argv[:-1], display_name=None) ==
                replace(spec, argv=spec.argv[:-1], display_name=None))

    def initialize(self, role, engine, spec, seed, deadline, timing):
        if not timing["reused"]:
            engine.initialize(deadline)
        if role == "player":
            if timing["reused"] and self.profile != spec:
                args = json.dumps(_parameters(spec), separators=(",", ":"))
                if engine.ask("kata-set-params " + args, deadline - time.perf_counter()):
                    raise EngineFailure("protocol_error", "KataGo 切换档位失败")
            self.profile = spec
            _reset(engine, seed, deadline - time.perf_counter())
        timing["game_seed"] = seed

    def replay(self, engine, moves, timeout, seed):
        _reset(engine, seed, timeout, moves)
