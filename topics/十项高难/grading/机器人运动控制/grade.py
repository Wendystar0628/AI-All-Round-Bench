"""Grade one sport or the three-event meet. Does not register a test or a score."""
import argparse
from pathlib import Path
import sys

import mujoco

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parents[1] / "statements" / "机器人运动控制" / "sports"
sys.path[:0] = [str(HERE), str(PUBLIC)]

from sdk.trial import iter_meet, run_trial
from sdk.progress import LEVELS
from sdk.world import EVENTS, save_json
from scoring import aggregate, combine


def score_event(row, answer, out):
    event = row["event"]
    print(row["event_name"], row["reason"], f'{row["elapsed_ms"]}ms',
          f'{row["progress_units"]}/{LEVELS[event]}', flush=True)
    result = aggregate(row, preview=row["preview"])
    result.update(complete=not row["preview"], scope=f"{event}-only",
                  submission=answer.name, simulator=f"MuJoCo {mujoco.__version__}")
    save_json(out / "result.json", result)
    return result


def grade(answer, out, seconds=None, *, event="obstacle"):
    answer, out = Path(answer), Path(out)
    if event != "all":
        row = run_trial(answer, out, event=event, seconds=seconds)
        return score_event(row, answer, out)
    rows = iter_meet(answer, out, seconds=seconds)
    results = [score_event(row, answer, out / row["event"]) for row in rows]
    result = combine(results, preview=seconds is not None)
    result.update(submission=answer.name, simulator=f"MuJoCo {mujoco.__version__}")
    save_json(out / "result.json", result)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--event", choices=(*EVENTS, "all"), default="obstacle")
    parser.add_argument("--answer", type=Path, required=True, help="folder with controller.py")
    parser.add_argument("--out", type=Path, required=True, help="empty private output directory")
    parser.add_argument("--seconds", type=float, help="preview cutoff per event; omit for normal grading")
    args = parser.parse_args()
    result = grade(args.answer.resolve(), args.out.resolve(), args.seconds, event=args.event)
    print("预览" if result["preview"] else result.get("event_name", "三项合卷"),
          result["score_display"], (args.out / "result.json").resolve())


if __name__ == "__main__":
    main()
