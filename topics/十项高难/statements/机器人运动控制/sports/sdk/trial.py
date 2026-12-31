"""Practice and grading use the same world, controller, and single-event clock."""
from pathlib import Path
import json
import math
import time
import numpy as np

from .controller_process import Controller, ControllerError
from .measurements import Measurements
from .progress import TIMEOUTS, EVENT_NAMES
from .world import CONTROL_STEPS, EVENTS, World, WorldError, event_dir, save_json, _plain


def duration_ms(seconds, event="obstacle"):
    limit = min(TIMEOUTS.values()) if event == "all" else TIMEOUTS[event]
    if seconds is None:
        return limit
    if not math.isfinite(seconds) or not .001 <= seconds <= limit / 1000:
        raise ValueError(f"duration must be between 0.001 and {limit / 1000:g} seconds")
    ms = round(seconds * 1000)
    if abs(seconds * 1000 - ms) > 1e-7:
        raise ValueError("duration must be a whole number of milliseconds")
    return ms


def new_judge(course):
    if course["event"] == "obstacle":
        from .referee import RaceJudge
    elif course["event"] == "climb":
        from .climb_referee import RaceJudge
    elif course["event"] == "bmx":
        from .bmx_referee import RaceJudge
    else:
        raise ValueError("Invalid event")
    return RaceJudge(course)


def iter_meet(answer, out, *, seconds=None):
    duration_ms(seconds, "all")
    out = Path(out)
    if out.exists() and any(out.iterdir()):
        raise FileExistsError(f"Use a new or empty meet directory: {out}")
    # Each event starts a fresh process, including after a controller failure.
    for event in EVENTS:
        yield run_trial(answer, out/event, event=event, seconds=seconds, _preview=seconds is not None)


def run_trial(answer, out, *, event="obstacle", seconds=None, _preview=False, controller_factory=None):
    duration = duration_ms(seconds, event)
    preview = _preview or duration < TIMEOUTS[event]
    out = Path(out)
    if out.exists() and any(out.iterdir()):
        raise FileExistsError(f"Use a new or empty trial directory: {out}")
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.perf_counter()
    source = event_dir(event)
    world = World(event=event, source=source)
    # The cycling judge alone may continue past its main clock to verify an
    # existing finish candidate. A shortened preview never extends past its cap.
    deadline = duration if preview else world.max_ms
    judge = new_judge(world.course)
    events = judge.consume(world.reset())
    world.verify_start(source / "start.json")
    if not judge.entry:
        raise WorldError("Ready pose lacks starting support")
    measurements = Measurements(world)
    controller = (controller_factory or Controller)(answer, out/"controller.log")
    times, trajectory = [0], [world.data.qpos.copy()]
    cpu_fault = None
    reason = "stopped"
    with (out / "actions.f64").open("wb") as commands:
        try:
            with controller:
                controller.reset(world.course)
                while not judge.done and world.time_ms < deadline:
                    if world.time_ms % CONTROL_STEPS == 0:
                        observation = world.observe(events)
                        observation["race"] = judge.status()
                        observation["race"]["load_quality_ppm"] = judge.load_quality.copy()
                        action = controller.step(observation)
                        events = []
                        commands.write(action["target"].tobytes())
                        commands.write(action["feedforward"].tobytes())
                        if event == "bmx":
                            commands.write(np.asarray(action["brake"], dtype="<f8").tobytes())
                    events.extend(judge.consume(world.advance(action)))
                    measurements.sample()
                    if world.time_ms % 20 == 0:
                        times.append(world.time_ms)
                        trajectory.append(world.data.qpos.copy())
        except ControllerError as exc:
            reason = exc.reason
            cpu_fault = str(exc)
    if times[-1] != world.time_ms:
        times.append(world.time_ms)
        trajectory.append(world.data.qpos.copy())
    if not preview and not judge.done and reason == "stopped":
        raise WorldError(f"{event} judge did not close at the simulation deadline")
    summary = judge.finish(reason)
    if cpu_fault is not None:
        summary["controller_message"] = cpu_fault
    summary.update(event_name=EVENT_NAMES[event], controller_frames=controller.calls,
                   controller_requests=controller.requests,
                   cpu_init_s=controller.init_cpu, cpu_steps_s=controller.control_cpu,
                   step_cpu_multiplier=controller.step_cpu_multiplier,
                   step_cpu_limit_s=controller.step_cpu_limit_s,
                   elapsed_wall_s=round(time.perf_counter() - t0, 4),
                   energy_remaining_J=float(world.servo.energy_left),
                   preview=preview)
    replay = out / "replay"
    replay.mkdir()
    # Write once, outside the control loop. Include a rejected request if it was metered.
    np.save(out / "cpu_steps.npy", np.asarray(controller.cpu_by_request, dtype="<f8"))
    np.savez(out / "measurements.npz", **measurements.arrays())
    np.savez(replay / "states.npz", time_ms=np.array(times, dtype=np.int32),
             qpos=np.asarray(trajectory, dtype="<f8"))
    (out / "events.jsonl").write_text(
        "".join(json.dumps(item, ensure_ascii=False, allow_nan=False, default=_plain)+"\n" for item in judge.events),
        encoding="utf8")
    # Publish the completed summary last. A partial write must never mark a finished run.
    draft = out/"summary.json.tmp"
    save_json(draft, summary)
    draft.replace(out/"summary.json")
    return summary
