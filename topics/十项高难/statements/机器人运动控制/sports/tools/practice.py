"""Practice one event or run the complete meet, without assigning a score."""
import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sdk.world import ROOT, EVENTS, save_json, _plain
from sdk.trial import iter_meet, run_trial
from sdk.progress import LEVELS


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--event", choices=(*EVENTS, "all"), default="obstacle")
    parser.add_argument("--answer", type=Path, default=ROOT / "examples" / "stand")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--seconds", type=float, help="preview cutoff in seconds, to 0.001 s")
    args = parser.parse_args()
    if args.event == "all":
        rows = list(iter_meet(args.answer, args.out, seconds=args.seconds))
        summary = dict(scope="sports-all", preview=args.seconds is not None,
                       events={row["event"]: row for row in rows})
        save_json(args.out / "summary.json", summary)
        for row in rows:
            print(row["event_name"], row["reason"], f'{row["elapsed_ms"]} ms',
                  f'{row["progress_units"]}/{LEVELS[row["event"]]}')
    else:
        row = run_trial(args.answer, args.out, event=args.event, seconds=args.seconds)
        print(json.dumps(row, ensure_ascii=False, indent=2, default=_plain))
        rows = [row]
    print("Output:", args.out.resolve())
    return int(any(r["reason"] in ("invalid_action", "controller_error", "budget") for r in rows))


if __name__ == "__main__":
    sys.exit(main())
