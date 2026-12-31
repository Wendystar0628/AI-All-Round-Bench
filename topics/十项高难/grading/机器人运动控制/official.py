"""Isolated judge for a meet or a separate single-event reassessment."""
import argparse
from contextlib import contextmanager
import ctypes
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import sys
from uuid import uuid4

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parents[1] / "statements" / "机器人运动控制" / "sports"
sys.path[:0] = [str(HERE), str(PUBLIC)]
import mujoco
from isolated import GRADING_STEP_CPU_MULTIPLIER, MeetRuntime, controller_factory, entries
from scoring import aggregate, combine, SCORING_RULE
from sdk.trial import run_trial
from sdk.world import EVENTS

PAPER = "sports-meet-4-r8"
SIMULATOR = f"MuJoCo {mujoco.__version__}"


def require(ok, detail):
    if not ok:
        raise ValueError(detail)


def read(path):
    return json.loads(path.read_bytes())


def write(path, value):
    tmp = path.with_name(path.name + ".tmp")
    with tmp.open("w", encoding="utf-8", newline="\n") as f:
        json.dump(value, f, ensure_ascii=False, allow_nan=False, indent=2)
        f.flush()
        os.fsync(f.fileno())
    tmp.replace(path)


def digest(path):
    h = sha256()
    with path.open("rb") as f:
        for buf in iter(lambda: f.read(2**20), b""):
            h.update(buf)
    return h.hexdigest()


def answer_files(directory):
    if not directory.is_dir():
        return {}
    return {p.relative_to(directory).as_posix(): digest(p) for p in entries(directory)}


@contextmanager
def single_writer(path):
    import msvcrt
    with (path/".judge.lock").open("a+b") as f:
        f.seek(0)
        msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        try:
            yield
        finally:
            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)


def prepare(src, root, affinity, scope="sports-all"):
    """Copy the answer once. An interrupted round goes on, a changed one starts again."""
    index = answer_files(src / "answer")
    stamp = dict(paper_version=PAPER, scoring_rule=SCORING_RULE, simulator=SIMULATOR,
                 step_cpu_multiplier=GRADING_STEP_CPU_MULTIPLIER, affinity=affinity,
                 submission="answer", isolation="AppContainer")
    record, copy = root/"round.json", root/"received"/"answer"
    if record.exists():
        saved = read(record)
        if (saved["stamp"], saved["files"], saved["scope"]) == (stamp, index, scope):
            return copy, dict(stamp, round_id=saved["round_id"])
    record.unlink(missing_ok=True)
    (root/"result.json").unlink(missing_ok=True)
    for name in ("received", *EVENTS, *(".pending-" + event for event in EVENTS)):
        if (root/name).exists():
            shutil.rmtree(root/name)
    copy.mkdir(parents=True)
    for name in index:
        target = copy/name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src/"answer"/name, target)
    token = uuid4().hex
    write(record, dict(round_id=token, stamp=stamp, files=index, scope=scope))
    return copy, dict(stamp, round_id=token)


def execute(event, answer, target, stamp, runtime):
    """No controller, ACL, interpreter or timing fallbacks for a real entry."""
    with runtime.container(answer, stamp["affinity"]) as box:
        run_trial(box.answer, target, event=event, controller_factory=controller_factory(box))


def judge_event(root, answer, event, stamp, runtime):
    """A finished event keeps its result. An event cut off halfway is run again."""
    final, pending = root/event, root/(".pending-" + event)
    if final.exists():
        return read(final/"result.json")
    if not (pending/"summary.json").exists():
        if pending.exists():
            shutil.rmtree(pending)
        pending.mkdir()  # run_trial requires an empty directory.
        execute(event, answer, pending, stamp, runtime)
    data = aggregate(read(pending/"summary.json"))
    data.update(stamp, complete=True, scope=event+"-only")
    write(pending/"result.json", data)
    pending.rename(final)
    print(event, data["progress_units"], data["score_display"], flush=True)
    return data


def process_affinity():
    current, system = ctypes.c_size_t(), ctypes.c_size_t()
    if not ctypes.windll.kernel32.GetProcessAffinityMask(
            ctypes.c_void_p(-1), ctypes.byref(current), ctypes.byref(system)):
        raise ctypes.WinError()
    return current.value


def grade_all(src, root, affinity, *, event=None):
    if event is not None and event not in EVENTS:
        raise ValueError("Unknown event")
    require(type(affinity) is int and affinity > 0 and affinity & ~process_affinity() == 0,
            "CPU allocation must be a nonempty subset of the judge's available processors")
    require(src.is_dir() and not root.is_relative_to(src) and not src.is_relative_to(root),
            "Separate private output from the answer workspace")
    root.mkdir(parents=True, exist_ok=True)
    with single_writer(root), MeetRuntime(1 if event else len(EVENTS)) as runtime:
        answer, stamp = prepare(src, root, affinity, event+"-only" if event else "sports-all")
        if event is not None:
            return judge_event(root, answer, event, stamp, runtime)
        meet = combine([judge_event(root, answer, key, stamp, runtime) for key in EVENTS])
        meet.update(stamp)
        write(root/"result.json", meet)
        return meet


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--mask", required=True, type=int)
    parser.add_argument("--event", choices=EVENTS, help="single-event evidence only, no meet registration")
    opt = parser.parse_args()
    print(grade_all(opt.workspace.absolute(), opt.out.resolve(), opt.mask, event=opt.event)["score_display"])
