"""Check the installed public packages and optionally exercise a trusted controller."""
import argparse
import json
import sys
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import mujoco as mj

from sdk.world import ROOT, EVENTS, World, event_dir, build_body, build_scene, _plain
from sdk.trial import new_judge, run_trial


@contextmanager
def scratch():
    # Windows may release the log handle a few ticks after a worker exits.
    folder = tempfile.TemporaryDirectory(prefix="sports-check-")
    try:
        yield folder.name
    finally:
        for delay in (.02,.05,.10,.25,.50,None):
            try:
                folder.cleanup()
                break
            except PermissionError as error:
                if getattr(error,"winerror",None) != 32 or delay is None:
                    raise
                time.sleep(delay)


def check(event, answer=None):
    folder = event_dir(event)
    xml, info = build_scene(event)
    if (folder / "scene.xml").read_text(encoding="utf8") != xml:
        raise ValueError(f"{event}: scene.xml differs from its generator")
    if json.loads((folder / "course.json").read_bytes()) != json.loads(json.dumps(info, default=_plain)):
        raise ValueError(f"{event}: course.json does not describe this scene")
    w = World(event, source=folder)
    initial = w.reset()
    w.verify_start(folder / "start.json")
    judge = new_judge(w.course)
    judge.consume(initial)
    if not judge.entry or judge.done:
        raise ValueError(f"{event}: event-specific initial support failed")
    m = w.model
    print(f"{w.course['event_name']} | MuJoCo {mj.__version__} | {m.body_subtreemass[m.body('pelvis').id]:.3f} kg | "
          f"{m.nu} drives | {m.ncam} cameras | stable, {m.ngeom} geoms")
    if answer:
        with scratch() as tmp:
            path = Path(tmp)
            row = run_trial(answer, path, event=event, seconds=.1)
            print("Controller:", row["reason"], row["elapsed_ms"], "ms,", row["controller_frames"], "frames")
            if row["reason"] in ("budget", "invalid_action", "controller_error"):
                log = path / "controller.log"
                if log.is_file():
                    print(log.read_text(encoding="utf8", errors="replace")[-2048:], file=sys.stderr)
                print(row.get("controller_message"), file=sys.stderr)
                return False
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--event", choices=(*EVENTS, "all"), default="obstacle")
    parser.add_argument("--answer", type=Path, help="optional trusted controller for a 0.1 s check")
    args = parser.parse_args()
    if (ROOT / "data/body/robot.xml").read_text(encoding="utf8") != build_body():
        parser.error("robot.xml differs from its generator")
    keys = EVENTS if args.event == "all" else (args.event,)
    passed = [check(key, args.answer) for key in keys]
    return 0 if all(passed) else 1


if __name__ == "__main__":
    sys.exit(main())
