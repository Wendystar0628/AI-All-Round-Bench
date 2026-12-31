"""Rebuild the selected public competition package from its model and rules."""
import argparse
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import mujoco as mj
import numpy as np

from sdk.world import ROOT, EVENTS, WARMUP, World, build_body, event_dir, save_json, robot
from sdk.trial import new_judge


def build(event="obstacle"):
    w = World(event)
    course = w.course
    first = w.reset()
    judge = new_judge(course)
    judge.consume(first)
    observation = w.observe()
    if not judge.entry or judge.done:
        raise RuntimeError(f"Initial support not validated: {event}")
    if event == "obstacle":
        if (w.model.nq, w.model.nv, w.model.nu) != (74, 73, 43):
            raise RuntimeError("Obstacle scene dimensions")
        body_xml = build_body()
        body = mj.MjModel.from_xml_string(body_xml)
        if (body.nq, body.nv, body.nu) != (56, 55, 43) or abs(body.body_mass.sum() - 60.) > 1e-8:
            raise RuntimeError("Body mismatch")
        path = ROOT / "data" / "body"
        path.mkdir(exist_ok=True, parents=True)
        (path / "robot.xml").write_text(body_xml, encoding="utf8")
        robot.save_tables(path)
    state = {"version": 4, "event": event,
             "transmission": w.servo.state(w.data, exact=True), "loads": observation["loads"], "t_ms": 0, "preparation_steps": WARMUP, "qpos": w.data.qpos,
             "qvel": w.data.qvel, "target": w.neutral, "feedforward": w.feedforward,
             "q": w.data.qpos[w.servo.qadr], "tau": w.data.qfrc_actuator[w.servo.motor_vadr],
             "peak_left": w.servo.peak_left, "energy_left": w.servo.energy_left,
             "power_debt_j": w.servo.power_debt_j,
             "warmup_peak_speeds": w.warm_rates, "contacts": observation["contacts"],
             "mujoco": mj.__version__}
    state.update(event_name=course["event_name"], apparatus=observation["apparatus"])
    folder = event_dir(event)
    folder.mkdir(exist_ok=True, parents=True)
    (folder / "scene.xml").write_text(w.xml, encoding="utf8")
    save_json(folder / "course.json", course)
    save_json(folder / "start.json", state)
    frozen = World(event, source=folder)
    frozen.reset()
    frozen.verify_start(folder / "start.json")
    np.testing.assert_array_equal(frozen.data.qpos, w.data.qpos)
    np.testing.assert_array_equal(frozen.data.qvel, w.data.qvel)
    if frozen.observe() != observation:
        raise RuntimeError(f"Initial observations differ in {event}")
    print(f"{course['event_name']} | MuJoCo {mj.__version__} | {w.model.nu} drives | {w.model.ngeom} geoms | "
          f"{w.model.ncam} cameras | peak speeds {w.warm_rates}")
    print("Verified exported scene and starting state in", folder)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--event", choices=(*EVENTS, "all"), default="obstacle")
    options = parser.parse_args()
    for key in EVENTS if options.event == "all" else (options.event,):
        build(key)
