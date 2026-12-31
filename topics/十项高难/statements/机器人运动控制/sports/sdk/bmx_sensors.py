"""自行车障碍赛。使用未量化的几何状态和车辆求解器的接触力合计。"""
from math import hypot, isfinite

from .sensors import Sensors as BodySensors
from .bmx_referee import _check_frame, _start_pose


class Sensors(BodySensors):
    def __init__(self, model, course):
        super().__init__(model, course)
        self.chassis = model.body("bike_frame").id
        self.wheels = [model.body(n).id for n in ("bike_front", "bike_rear")]
        self.rider_mass = float(model.body_subtreemass[self.pelvis])
        self.bike_mass = float(model.body_subtreemass[self.chassis])
        if (abs(self.rider_mass - 60.) > 1.e-7 or abs(self.bike_mass - 9.4) > 1.e-7):
            raise ValueError("小轮车或骑手机体质量不符合比赛规格")

    def _extra_frame(self, data, frame):
        # The base sensor has advanced body kinematics but retained contact
        # wrenches from the solve. Use no gate, stand, or track mass in the COM.
        joint = ((self.rider_mass * data.subtree_com[self.pelvis] +
                  self.bike_mass * data.subtree_com[self.chassis]) /
                 (self.rider_mass + self.bike_mass))
        B = data.xmat[self.chassis].reshape(3, 3)
        hip = B.T @ (data.xpos[self.pelvis] - data.xpos[self.chassis])
        frame["_bmx_pose"] = (
            joint.tolist(), hip.tolist(),
            [data.xpos[i].tolist() for i in self.wheels],
            [data.xmat[i, 1::3].tolist() for i in self.wheels],
        )


def finalize_frame(frame, course):
    """Bind solved loads to the same step's end pose. Never count contacts twice."""
    frame["com"], frame["pelvis_b"], frame["axles"], frame["axes"] = frame.pop("_bmx_pose")
    # Bike.capture collected rider and non-tyre bike contacts against both the
    # track and the gate. The general contact telemetry includes a subset of
    # those contacts. Do not add them twice to the support comparison.
    b = frame["bike"]
    if frame["t_ms"] > 0 and b["stand"]:
        raise ValueError("小轮车支架未在发令时撤除")
    if not 0. <= b["brake"] <= 1.:
        raise ValueError("小轮车实际制动行程无效")
    return frame


def validate_start(frames, course):
    """Check every millisecond of the last 100 ms before release."""
    if len(frames) < 100:
        raise ValueError("小轮车预热采样不足")
    for t, f in enumerate(frames[-100:], -99):
        _check_frame(f)
        b = f["bike"]
        if f["t_ms"] != t:
            raise ValueError("小轮车预热采样不连续")
        if not b["stand"] or b["brake"] != 0.:
            raise ValueError(f"预热 {t} ms 的支架或刹车状态异常")
        if not (_start_pose(f) and all(f["latched"]) and len(b["grip_ready"]) == 2 and
                all(b["grip_ready"])):
            raise ValueError(f"预热 {t} ms 的骑行姿态、锁踏或握把未达标")
        if not (min(f["tyre_normal"]) >= 60. and abs(b["front_gate_gap_m"]) <= .002):
            raise ValueError(f"预热 {t} ms 的轮胎支撑或贴门间隙未达标")
        if not (len(b["frame_vel"]) == len(b["frame_omega"]) == 3 and
                hypot(*b["frame_vel"]) < .01 and hypot(*b["frame_omega"]) < .02):
            raise ValueError(f"预热 {t} ms 的车架未稳定")
        rates = (*b["wheel_rate"], b["steer_rate"], b["crank_rate"], *b["pedal_rate"])
        if (len(b["wheel_rate"]) != 2 or len(b["pedal_rate"]) != 2 or
                not all(isfinite(v) and abs(v) < .05 for v in rates)):
            raise ValueError(f"预热 {t} ms 的车轮、转向、曲柄或踏板未稳定")
    frames[-1]["start_valid"] = True
    return True
