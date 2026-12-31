"""Deterministic scene assembly, event-specific warmup and the common 1 ms clock."""
from __future__ import annotations

import json
from pathlib import Path
import xml.etree.ElementTree as ET

import mujoco as mj
import numpy as np

from . import robot
from . import progress, loads
from .actions import action_arrays
from .referee import LEVELS, SPEED_RULES, TIMEOUT

ROOT = Path(__file__).resolve().parents[1]
EVENT = ROOT / "data" / "events" / "obstacle"
START = (-0.30, 0.0, 1.15)
DT = .001
CONTROL_STEPS = 10
WARMUP = 500
LIMIT = TIMEOUT
EVENTS = ("obstacle", "bmx", "climb")
EVENT_NAMES = progress.EVENT_NAMES
POST_FINISH_MS = 5000


class WorldError(RuntimeError):
    """Failure of the apparatus or solver, separate from a submission error."""


def _tree(name):
    root = ET.Element("mujoco", model=name)
    ET.SubElement(root, "compiler", angle="radian", autolimits="true", inertiafromgeom="auto")
    ET.SubElement(root, "option", timestep="0.001", gravity="0 0 -9.81", integrator="implicitfast",
                  solver="Newton", cone="elliptic", jacobian="dense", iterations="100",
                  tolerance="1e-10", ls_iterations="50", ls_tolerance="0.01",
                  impratio="5", noslip_iterations="0")
    defaults = ET.SubElement(root, "default")
    soft = "0.95 0.99 0.001 0.5 2"
    ET.SubElement(defaults, "geom", condim="4", friction="0.5 0.002 0",
                  solref="0.005 1", solimp=soft, margin="0", gap="0")
    ET.SubElement(defaults, "joint", solreflimit="0.005 1", solimplimit=soft, margin="0")
    visual = ET.SubElement(root, "visual")
    ET.SubElement(visual, "global", offwidth="1600", offheight="1000", fovy="48")
    ET.SubElement(visual, "map", znear="0.0002", zfar="8", fogstart="4", fogend="8")
    ET.SubElement(visual, "quality", shadowsize="2048", offsamples="4")
    ET.SubElement(visual, "headlight", ambient=".46 .46 .48", diffuse=".50 .50 .50",
                  specular=".20 .20 .20")
    asset = ET.SubElement(root, "asset")
    ET.SubElement(asset, "texture", type="skybox", builtin="gradient",
                  rgb1="0.24 0.42 0.58", rgb2="0.93 0.97 1", width="256", height="512")
    scene = ET.SubElement(root, "worldbody")
    ET.SubElement(scene, "light", name="daylight", type="directional", pos="2 -3 12",
                  dir="-.35 .45 -1", diffuse=".44 .43 .39", castshadow="false")
    ET.SubElement(root, "contact")
    ET.SubElement(root, "actuator")
    return root


def _xml(root):
    ET.indent(root, space="  ")
    return ET.tostring(root, encoding="unicode") + "\n"


def build_body():
    root = _tree("sports_body")
    robot.add_robot(root, position=(0., 0., .95))
    return _xml(root)


def event_dir(event):
    if event not in EVENTS:
        raise ValueError(f"unknown sports event {event!r}")
    return EVENT.parent / event


def speed_rules(event):
    return SPEED_RULES if event == "obstacle" else progress.SPEED_RULES[event]


def build_scene(event="obstacle"):
    event_dir(event)
    root = _tree(f"sports_{event}_v4")
    if event == "obstacle":
        from . import course as layout
        robot.add_robot(root, position=START)
        info = layout.build_obstacle(root)
        if len(info["stations"]) != 12 or len(info["apparatus"]["hinges"]) != 17:
            raise WorldError("Incomplete course")
    else:
        if event == "bmx":
            from . import bmx, bike as layout
            root.find("visual/map").set("znear", "0.00008")
        else:
            from . import climb as layout
        robot.add_robot(root, position=layout.START, quat=layout.START_QUAT)
        if event == "bmx":
            info = bmx.build_bmx(root)
            layout.add_bike(root, info)
        else:
            info = layout.build_climb(root)
        target, ff = layout.start_command()
        info.setdefault("base_state", {}).update(
            pelvis=list(layout.START), quat=list(layout.START_QUAT), t_ms=-WARMUP,
            pose=np.asarray(layout.start_pose()).tolist(), target=np.asarray(target).tolist(),
            feedforward=np.asarray(ff).tolist())
        info.setdefault("rules", {}).update(progress_units=progress.LEVELS[event],
            timing_ms=1, speed=dict(speed_rules(event)))
    info.update(version=4, event=event, event_name=EVENT_NAMES[event], time_limit=progress.TIMEOUTS[event] / 1000.,
                control_dt=CONTROL_STEPS * DT,
                body={"joints": list(robot.JOINT_NAMES), "geoms": robot.robot_geom_metadata(),
                      "transmission": robot.transmission(), "loads": loads.rules(event)})
    if event == "obstacle":
        info.setdefault("objects", info["geoms"])
        info.setdefault("gates", info["stations"])
        info["rules"] = {"retry_per_station": 1, "progress_units": LEVELS,
                         "button_stroke": info["apparatus"]["trigger"], "timing_ms": 1,
                         "speed": dict(SPEED_RULES), "levels_per_station": 4,
                         "checkpoint_clock": "first_confirmation_from_start"}
        info["base_state"] = {"pelvis": list(START), "quat": [1., 0., 0., 0.],
                              "t_ms": -WARMUP, "target": robot.neutral(None).tolist()}
    return _xml(root), info


def _plain(value):
    if isinstance(value, np.ndarray):
        return value.tolist()
    if isinstance(value, np.generic):
        return value.item()
    raise TypeError(type(value).__name__)


def save_json(path: Path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False,
                               default=_plain) + "\n", encoding="utf8")


class World:
    def __init__(self, event="obstacle", *, source=None):
        event_dir(event)
        self.event = event
        self.limit_ms = progress.TIMEOUTS[event]
        self.max_ms = self.limit_ms + (POST_FINISH_MS if event == "bmx" else 0)
        if source is None:
            xml, course = build_scene(event)
        else:
            base = Path(source)
            xml = (base / "scene.xml").read_text(encoding="utf8")
            course = json.loads((base / "course.json").read_text(encoding="utf8"))
        self.xml = xml
        self.course = course
        self.model = m = mj.MjModel.from_xml_string(xml)
        if (m.nu != 43 or m.jnt_qposadr[m.joint("root").id] != 0 or abs(m.opt.timestep - DT) > 1.e-12
                or course.get("version") != 4
                or course["body"].get("transmission") != robot.transmission()
                or course["body"].get("loads") != loads.rules(event)
                or course["event"] != event or course["time_limit"] != self.limit_ms * DT
                or course["control_dt"] != CONTROL_STEPS * DT
                or course["rules"]["speed"] != speed_rules(event)
                or course["body"]["joints"] != list(robot.JOINT_NAMES)):
            raise WorldError(f"Model does not match {event} V4")
        self.data = mj.MjData(m)
        self.servo = robot.Servo(m)
        self.bike = None
        if event == "bmx":
            from . import bmx, bike, bmx_sensors as telemetry
            self.road = bmx
            self.bike = bike.Bike(m, course)
        elif event == "climb":
            from . import climb_sensors as telemetry
        else:
            from . import sensors as telemetry
        self.telemetry = telemetry
        base = course["base_state"]
        self.zero = np.zeros(43)
        self.neutral, self.feedforward = action_arrays({
            "target": base["target"], "feedforward": base.get("feedforward", self.zero)})
        self.initial_pose = np.asarray(base.get("pose", self.neutral), dtype=np.float64)
        self.time_ms = -WARMUP
        self.sensors = None
        self._last = None

    def _physics(self, target, ff, brake=0.):
        m, d = self.model, self.data
        if self.bike is not None:
            self.road.position_gate(m, d, self.time_ms)
        self.servo.step(d, target, ff)
        if self.bike is not None:
            self.bike.before_step(d, self.time_ms, brake)
        mj.mj_step(m, d)
        self.time_ms += 1
        # Sensors capture forces in the solver pose before updating end-of-step
        # kinematics. Do not call mj_forward or touch contact frames here.
        if (d.warning.number.any() or not np.isfinite(d.qpos).all() or not np.isfinite(d.qvel).all()
                or not abs(d.time - self.time_ms * DT) <= 1.e-7):
            raise WorldError(f"Invalid physics at {self.time_ms} ms: {d.warning.number.tolist()}")
        self.servo.settle(d)
        if self.bike is not None:
            self.bike.capture(d)
            self.sensors.pedal_wrenches = self.bike.pedal_wrenches
        frame = self.sensors.sample(d, self.time_ms)
        if self.bike is not None:
            self.bike.after_step(d, self.time_ms, frame)
            frame["bike"]["gate_angle"] = self.road.gate_angle(self.time_ms)
            frame["bike"]["gate_rate"] = self.road.gate_rate(self.time_ms)
            self.telemetry.finalize_frame(frame, self.course)
        return frame

    def reset(self):
        m, d = self.model, self.data
        mj.mj_resetData(m, d)
        self.servo.reset()
        self.sensors = self.telemetry.Sensors(m, self.course)
        self.time_ms = -WARMUP
        self._last = None
        qadr, vadr = robot.joint_indices(m)
        d.qpos[qadr] = self.initial_pose
        self.servo.preload(d, self.neutral, self.feedforward)
        d.time = -WARMUP * DT
        if self.bike is not None:
            self.bike.reset(d)
            self.road.position_gate(m, d, -WARMUP)
        mj.mj_forward(m, d)
        self.warm_rates = np.zeros(3)
        frames = []
        for tick in range(WARMUP):
            frame = self._physics(self.neutral, self.feedforward)
            if tick >= WARMUP-250 and frame["load"][0] > 0:
                raise WorldError(f"Warmup load {loads.detail(frame['load'], self.event)}")
            if self.event != "obstacle" and tick >= WARMUP - 300:
                frames.append(frame)
            if tick >= WARMUP - 100:
                vel = d.qvel
                self.warm_rates = np.maximum(self.warm_rates, [np.linalg.norm(vel[:3]),
                    np.linalg.norm(vel[3:6]), np.max(abs(vel[vadr]))])
        d.time = 0.
        if np.any(self.warm_rates > [.01, .02, .05]):
            raise WorldError(f"Unstable start: {self.warm_rates.tolist()}")
        if frames:
            try:
                ok = self.telemetry.validate_start(frames, self.course)
            except ValueError as error:
                raise WorldError(f"{self.event} start failed: {error}") from error
            if ok is False:
                raise WorldError(f"{self.event} start validation failed")
        # Reset accounting alone. The solved motor torques and compression stay.
        last = self.servo.state(d, exact=True)
        self.servo.reset()
        self.servo.link_tau[:] = last["link_tau"]
        self.servo.tau[:] = d.qfrc_actuator[self.servo.motor_vadr]
        self.servo.used[:] = last["paired_ratio"]
        self.servo.scale[:] = last["paired_scale"]
        self.servo.min_scale[:] = last["paired_min_scale"]
        return frame

    def verify_start(self, reference):
        """Check the public pose, velocity and drive accounts before accepting commands."""
        state = json.loads(Path(reference).read_bytes())
        if self.time_ms != 0:
            raise WorldError("Verify the start before advancing the simulation")
        observed = self.observe()
        if (state.get("version") != 4 or state.get("event") != self.event
                or state.get("event_name") != EVENT_NAMES[self.event]
                or state.get("contacts") != observed["contacts"]
                or state.get("apparatus") != observed["apparatus"]
                or state.get("transmission") != self.servo.state(self.data, exact=True)
                or state.get("loads") != self.sensors.loads.observe()
                or state["t_ms"] != 0 or state["preparation_steps"] != WARMUP
                or state["mujoco"] != mj.__version__ or state["energy_left"] != self.servo.energy_left):
            raise WorldError("Starting clock, engine or energy does not match start.json")
        for key, value in (("qpos", self.data.qpos), ("qvel", self.data.qvel),
                           ("q", self.data.qpos[self.servo.qadr]), ("tau", self.servo.tau),
                           ("warmup_peak_speeds", self.warm_rates),
                           ("target", self.neutral), ("feedforward", self.feedforward),
                           ("peak_left", self.servo.peak_left),
                           ("power_debt_j", self.servo.power_debt_j)):
            expected = np.asarray(state[key])
            if expected.shape != value.shape or not np.allclose(value, expected, atol=1e-7, rtol=0):
                raise WorldError(f"Starting {key} does not match start.json")

    def observe(self, events=()):
        if self.time_ms < 0 or self.time_ms % CONTROL_STEPS:
            raise ValueError("Sensor frame is not on the 10 ms grid")
        obs = self.sensors.observation(self.data, self.time_ms, self.servo, list(events))
        if self.bike is not None:
            app = self.bike.observation(self.data)
            app.update(gate_angle=round(float(self.road.gate_angle(self.time_ms)), 4),
                       gate_rate=round(float(self.road.gate_rate(self.time_ms)), 3))
            obs["apparatus"] = app
        return obs

    def advance(self, action):
        if self.time_ms < 0 or self.time_ms >= self.max_ms:
            raise WorldError("World must be reset or trial has already ended")
        if self.time_ms % CONTROL_STEPS == 0:
            self._last = action_arrays(action, self.event)
        return self._physics(*self._last)
