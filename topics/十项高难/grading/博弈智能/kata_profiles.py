"""Fixed profiles for official matches and the separate terminal adjudicator."""

from dataclasses import replace
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
DATA = HERE.parents[1] / "statements" / "博弈智能" / "围棋对弈引擎" / "data"
sys.path.insert(0, str(DATA))

from practice_kata import SMALL_MODEL, _kata_spec, simulated_rank

KATA_ROOT = (HERE.parents[3] / "orchestrator" / "tools" / "go" /
             "katago-v1.17.2-trt10.16.1-cuda13.2")
MEDIUM_MODEL = "b10c512h8nbt3tflrs-fson-silu-rsnh.bin.gz"

# Every opponent the scripts can field, weakest first: name -> (config, network, visits, extra).
# Human-style tiers play the human SL policy of rank_<name> with kata_human.cfg's 40 visits.
# Plain tiers play the ordinary network with a small fixed number of visits. p<n> sample their
# move the way the human tiers sample theirs; v<n> keep KataGo's usual low temperature.
# t<k> play one visit with a fixed temperature k/100 on every move, between p1 and v1.
HUMAN = ("10k", "1k", "1d", "3d", "5d", "7d", "9d")
HUMAN_SAMPLING = ("chosenMoveTemperatureEarly=0.85", "chosenMoveTemperature=0.70",
                  "chosenMoveTemperatureHalflife=80", "chosenMoveTemperatureOnlyBelowProb=0.01")
PLAIN = {f"p{n}": ("kata_plain.cfg", SMALL_MODEL, n, HUMAN_SAMPLING) for n in (1, 2, 4, 8, 16, 64)}
TIERS = {**{rank: ("kata_human.cfg", SMALL_MODEL, 40, ()) for rank in HUMAN},
         "p1": PLAIN.pop("p1"),
         **{f"t{k}": ("kata_plain.cfg", SMALL_MODEL, 1,
                      (f"chosenMoveTemperatureEarly={k / 100}", f"chosenMoveTemperature={k / 100}"))
            for k in (85, 78, 70, 50)},
         **PLAIN,
         **{f"v{n}": ("kata_plain.cfg", SMALL_MODEL, n, ()) for n in (1, 8, 16, 32, 64, 128)}}
# Retain the 491-game calibration graph even for opponents not in the live schedule.
CALIBRATION_TIERS = ("1d", "3d", "5d", "7d", "9d", "p1", "t78", "t70", "t50",
                     "v1", "v8", "v16", "v32", "v64", "v128")
FORMAL_TIERS = ("1d", "3d", "5d", "7d", "t78", "v8", "v32")
PRO_NAMES = {"t78": "职业入门级", "v8": "职业五段级", "v32": "9段世界冠军级"}


def tier_name(tier):
    """Use stable tier IDs for scheduling and seeds, Chinese names for display."""
    if tier in HUMAN:
        return simulated_rank(tier)
    return PRO_NAMES.get(tier, tier)


def formal_kata(tier, seed, cpus=None):
    if tier not in TIERS:
        raise ValueError(f"未知正式档位 {tier!r}")
    config, model, visits, extra = TIERS[tier]
    human = tier in HUMAN
    spec = _kata_spec(KATA_ROOT, HERE / config, model, tier if human else None, seed, cpus,
                      extra=[f"maxVisits={visits}", *extra])
    return spec if human else replace(spec, display_name=tier_name(tier))


def judge_kata(seed, cpus=None):
    return _kata_spec(KATA_ROOT, HERE / "kata_judge.cfg", MEDIUM_MODEL, None, seed, cpus)
