"""The sports robot. SI units, radian MJCF compiler, local right-handed joint axes.

Actuator and telemetry order follows JOINT_NAMES. MuJoCo instead lays qpos out
depth-first (left arm, left hand, right arm, right hand). Use joint_indices.
"""
from __future__ import annotations

import csv
import math
from pathlib import Path
import xml.etree.ElementTree as ET

import numpy as np

# name, axis, lower/upper (degrees), continuous/peak Nm, unloaded speed,
# Kp, Kd, reflected inertia in 1e-3 kg m². Both sides use the listed axes.
_LEG = (
    ("hip_yaw", "z", -60, 60, 80, 170, 16, 700, 28, 42),
    ("hip_roll", "x", -35, 75, 125, 260, 18, 1100, 50, 72),
    ("hip_pitch", "y", -145, 50, 150, 320, 20, 1400, 62, 90),
    ("knee", "y", 0, 155, 160, 340, 24, 1500, 55, 80),
    ("ankle_pitch", "y", -40, 60, 110, 240, 24, 1000, 28, 36),
    ("ankle_roll", "x", -30, 30, 70, 150, 18, 670, 20, 26),
)
_WAIST = (
    ("waist_yaw", "z", -70, 70, 95, 205, 13, 950, 55, 85),
    ("waist_roll", "x", -40, 40, 105, 225, 13, 1050, 62, 95),
    ("waist_pitch", "y", -40, 60, 125, 265, 14, 1200, 65, 105),
)
_ARM = (
    ("shoulder_pitch", "y", -200, 90, 90, 200, 14, 740, 29, 38),
    ("shoulder_roll", "x", -55, 160, 90, 200, 14, 740, 29, 38),
    ("upperarm_roll", "z", -110, 110, 50, 110, 16, 450, 15, 24),
    ("elbow", "-y", 0, 155, 72, 160, 17, 580, 18, 28),
    ("forearm_roll", "z", -150, 150, 55, 105, 21, 245, 6, 9),
    ("wrist_pitch", "y", -80, 80, 50, 100, 21, 235, 5, 8),
    ("wrist_roll", "x", -45, 45, 50, 100, 21, 235, 5, 8),
)
_HAND = (
    ("thumb_opposition", "x", -35, 35, 8, 14, 20, 45, .28, .60),
    ("thumb_1", "-y", -50, 35, 12, 20, 22, 68, .36, .70),
    ("thumb_2", "-y", -110, 15, 9, 16, 26, 52, .26, .42),
    ("index_1", "-y", 0, 110, 18, 30, 22, 78, .40, .80),
    ("index_2", "-y", 0, 125, 16, 26, 26, 68, .32, .55),
    ("middle_1", "-y", 0, 110, 18, 30, 22, 78, .40, .80),
    ("middle_2", "-y", 0, 125, 16, 26, 26, 68, .32, .55),
)


def _both(limb):
    for prefix in ("L_", "R_"):
        for name, axis, lo, hi, *motor in limb:
            if prefix == "R_" and name in ("hip_roll", "shoulder_roll"):
                lo, hi = -hi, -lo
            yield (prefix + name, axis, lo, hi, *motor)


JOINT_SPECS = (*_both(_LEG), *_WAIST, *_both(_ARM), *_both(_HAND))
JOINT_NAMES = tuple(row[0] for row in JOINT_SPECS)
_LOW, _HIGH, _TC, _TP, _SPEED, _KP, _KD, _J = np.array(
    [row[2:] for row in JOINT_SPECS], dtype=float
).T
_LOW, _HIGH = np.deg2rad(_LOW), np.deg2rad(_HIGH)
_DELTA = _TP**2 - _TC**2
_POWER = _TP * _SPEED / 2
_BUDGET = np.r_[_POWER, 8000., 10000., 12000.]
_AXES = {"x": "1 0 0", "y": "0 1 0", "z": "0 0 1", "-y": "0 -1 0"}
_CAPACITY = 360 * 3600.0

# Output-referred motor coordinates. Each virtual rotor gets HALF the
# published inertia. The six passive tendons apply equal/opposite torques.
SEA = (3, 4, 9, 10, 18, 25)
SEA_K = np.array([4000., 3000., 4000., 3000., 2000., 2000.])
SEA_D = np.array([23., 13., 23., 13., 8., 8.])
PAIRS = ((4, 5), (10, 11), (15, 16), (22, 23))
SHARED_CAP = 1.20
_PAIR_INDEX = np.asarray(PAIRS)
_PAIR_PEAK = _TP[_PAIR_INDEX]
_ARMATURE = _J * .001
_ARMATURE[list(SEA)] *= .5


def transmission():
    return dict(shared_pairs=[list(pair) for pair in PAIRS], shared_limit=SHARED_CAP,
                order=["target", "pd", "speed_heat", "axis_power", "paired",
                       "legs", "whole", "braking", "energy"],
                peak_Nm=_TP.tolist(), sea_axes=list(SEA), sea_k=SEA_K.tolist(),
                sea_d=SEA_D.tolist(), rotor_inertia=_ARMATURE[list(SEA)].tolist(),
                link_armature=_ARMATURE.tolist(), feedback="link_angle_and_rate",
                work="motor_angle_rate", rotor_names=["rotor_"+JOINT_NAMES[i] for i in SEA])


def couple(tau):
    """Reduce a pair by one common factor, including during braking."""
    values = tau[_PAIR_INDEX]
    used = (np.abs(values) / _PAIR_PEAK).sum(axis=1)
    scale = SHARED_CAP / np.maximum(SHARED_CAP, used)
    tau[_PAIR_INDEX] = values * scale[:, None]
    return used, scale


def joint_indices(model):
    """qpos and qvel address arrays in command order."""
    ids = [model.joint(name).id for name in JOINT_NAMES]
    return model.jnt_qposadr[ids], model.jnt_dofadr[ids]


def neutral(model):
    """Flat-footed idle pose. Small lateral arm clearance keeps palms off thighs."""
    q = np.zeros(43)
    q[[16, 23]] = .11, -.11
    return q


class Servo:
    """Call step before mj_step and settle immediately after it.

    The 46 power accounts cover absolute work per motor, positive work of both
    legs, positive work of all motors, and absorbed work of all motors.
    """

    def __init__(self, model):
        self.qadr, self.vadr = joint_indices(model)
        self._act = np.array([model.actuator("m_" + n).id for n in JOINT_NAMES])
        self.dt = float(model.opt.timestep)
        self.motor_qadr, self.motor_vadr = self.qadr.copy(), self.vadr.copy()
        self.link_q, self.link_v = self.qadr[list(SEA)], self.vadr[list(SEA)]
        rotor_ids = [model.joint("rotor_"+JOINT_NAMES[i]).id for i in SEA]
        self.rotor_q, self.rotor_v = model.jnt_qposadr[rotor_ids], model.jnt_dofadr[rotor_ids]
        self.motor_qadr[list(SEA)] = self.rotor_q
        self.motor_vadr[list(SEA)] = self.rotor_v
        self.used = np.zeros(4)
        self.scale = np.ones(4)
        self.min_scale = np.ones(4)
        self.link_tau = np.zeros(43)
        self.peak_left = np.empty(43)
        self.tau = np.empty(43)
        self.power_debt_j = np.empty(46)
        self._power_start = np.empty(43)
        self.reset()

    def reset(self):
        self.peak_left.fill(2.)
        self.energy_left = _CAPACITY
        self.tau.fill(0.)
        self.power_debt_j.fill(0.)
        self._pending = False
        self.min_scale.fill(1.)
        self.scale.fill(1.)
        self.used.fill(0.)
        self.link_tau.fill(0.)

    def preload(self, data, target, ff):
        """Initialise once before settling. Never re-centre at the gun."""
        q = data.qpos[self.qadr]
        effort = _KP*(np.clip(target, _LOW, _HIGH)-q) + np.clip(ff, -_TP, _TP)
        np.clip(effort, -_TP, _TP, out=effort)
        couple(effort)
        data.qpos[self.rotor_q] = q[list(SEA)] + effort[list(SEA)] / SEA_K
        data.qvel[self.rotor_v] = data.qvel[self.link_v]

    def state(self, data, *, exact=False):
        delta = data.qpos[self.rotor_q] - data.qpos[self.link_q]
        rates = data.qvel[self.rotor_v] - data.qvel[self.link_v]
        def vec(x, digits=6):
            return (x if exact else x.round(digits)).tolist()
        return dict(angle=vec(data.qpos[self.rotor_q]), rate=vec(data.qvel[self.rotor_v], 5),
                    twist=vec(delta), twist_rate=vec(rates, 5),
                    spring_j=vec(.5 * SEA_K * delta**2),
                    link_tau=vec(self.link_tau, 3),
                    paired_ratio=vec(self.used), paired_scale=vec(self.scale),
                    paired_min_scale=vec(self.min_scale))

    def step(self, data, target, feedforward):
        """Apply clipped PD + feedforward. Return the last torque buffer."""
        if self._pending and data.time != self._step_time:
            # Also cover callers that advance repeatedly without observing.
            self.settle(data)
        target = np.asarray(target)
        feedforward = np.asarray(feedforward)
        if (target.shape != (43,) or feedforward.shape != (43,)
                or target.dtype.kind not in "iuf" or feedforward.dtype.kind not in "iuf"
                or not np.isfinite(target).all() or not np.isfinite(feedforward).all()):
            raise ValueError("Expected two finite arrays of 43 joint commands")
        q, w = data.qpos[self.qadr], data.qvel[self.motor_vadr]
        demand = (_KP * (np.clip(target, _LOW, _HIGH) - q)
                  - _KD * data.qvel[self.vadr] + np.clip(feedforward, -_TP, _TP))
        heat = np.sqrt(_TC**2 + _DELTA * np.minimum(1., self.peak_left / self.dt))
        speed = np.abs(w)
        drive = _TP * np.clip(2 - 2 * speed / _SPEED, 0., 1.)
        limit = np.minimum(heat, np.where(w * demand >= 0., drive, _TP))
        available = np.maximum(0., _BUDGET - self.power_debt_j / self.dt)
        limit = np.minimum(limit, available[:43] / np.maximum(speed, 1.e-15))
        tau = self.tau
        np.clip(demand, -limit, limit, out=tau)
        self.used, self.scale = couple(tau)
        if round(data.time / self.dt) % 10 == 0:
            self.min_scale.fill(1.)
        np.minimum(self.min_scale, self.scale, out=self.min_scale)
        power = w * tau
        legs = np.maximum(power[:12], 0.).sum()
        if legs > available[43]:
            scale = available[43] / legs
            tau[:12] *= np.where(power[:12] > 0., scale, 1.)
            power[:12] = tau[:12] * w[:12]
        positive = np.maximum(power, 0.).sum()
        negative = -np.minimum(power, 0.).sum()
        if positive > available[44]:
            tau[power > 0.] *= available[44] / positive
        if negative > available[45]:
            tau[power < 0.] *= available[45] / negative
        watts = 120 + min(positive, available[44]) / .85 + 8 * np.square(tau / _TC).sum()
        if self.energy_left < self.dt * watts:
            tau.fill(0.)
            self.energy_left = 0.
        else:
            self.energy_left -= self.dt * watts
        self.peak_left -= self.dt * (tau**2 - _TC**2) / _DELTA
        np.clip(self.peak_left, 0., 2., out=self.peak_left)
        np.multiply(tau, w, out=self._power_start)
        self._step_time = data.time
        self._pending = True
        self.link_tau[:] = tau
        self.link_tau[list(SEA)] = (SEA_K*(data.qpos[self.rotor_q]-data.qpos[self.link_q])
                                    + SEA_D*(data.qvel[self.rotor_v]-data.qvel[self.link_v]))
        data.ctrl[self._act] = tau
        return tau

    def settle(self, data):
        """Integrate positive and negative work separately, even across zero.

        Torque is held for one step. With linearly changing velocity the area
        under absolute power is a trapezoid, or two triangles on reversal.
        Replace only the provisional mechanical draw. Heating and copper losses
        already used the applied torque and cannot be charged a second time.
        """
        if not self._pending:
            return
        start = self._power_start
        end = self.tau * data.qvel[self.motor_vadr]
        signed = .5 * (start + end)
        absolute = .5 * (np.abs(start) + np.abs(end))
        cross = start * end < 0.
        if cross.any():
            absolute[cross] += start[cross] * end[cross] / (2 * absolute[cross])
        positive = .5 * (absolute + signed)
        total = positive.sum()
        absorbed = .5 * (absolute - signed).sum()
        correction = (total - np.maximum(start, 0.).sum()) * self.dt / .85
        self.energy_left = max(0., self.energy_left - correction)
        debt = self.power_debt_j
        debt[:43] += (absolute - _POWER) * self.dt
        debt[43] += (positive[:12].sum() - _BUDGET[43]) * self.dt
        debt[44] += (total - _BUDGET[44]) * self.dt
        debt[45] += (absorbed - _BUDGET[45]) * self.dt
        np.maximum(debt, 0., out=debt)
        self._pending = False


# Physical geometry names are independent of the optional decorative geometry.
_CENTER = {"pelvis": ("pelvis",), "torso": ("chest", "neck", "head")}
_SIDES_FINGERS = tuple(row[0] for row in _HAND[1:])
_SIDES = {
    "thigh": ("thigh", "knee"), "shin": ("shin", "ankle"),
    "foot": ("sole", "toe", "heel", "instep"), "upperarm": ("upperarm", "elbow"),
    "forearm": ("forearm", "wrist"), "hand": ("palm",),
    **{n: (n,) for n in _SIDES_FINGERS},
}
_BITS = {"body": 1, "shoe": 2, "hand": 4}


def robot_geom_metadata():
    """Collision geom name -> owning body, segment, side and material class."""
    out = {}
    for side, groups in (("", _CENTER), ("L", _SIDES), ("R", _SIDES)):
        prefix = side + "_" if side else ""
        for body, parts in groups.items():
            kind = ("shoe" if body == "foot" else
                    "hand" if body == "hand" or body in _SIDES_FINGERS else "body")
            for part in parts:
                out["rb_" + prefix + part] = dict(body=prefix + body, side=side,
                                                   part=part, kind=kind)
    return out


def save_tables(folder):
    """Export public control order, mounting axes and contact mapping."""
    folder = Path(folder)
    folder.mkdir(exist_ok=True, parents=True)
    with (folder / "joints.csv").open("w", newline="", encoding="utf8") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(("index", "joint", "axis_before_mount", "min_deg", "max_deg",
                         "continuous_Nm", "peak_Nm", "speed_rad_s", "kp_Nm_rad",
                         "kd_Nms_rad", "armature_kg_m2", "neutral_rad", "rotor_kg_m2", "spring_Nm_rad", "damper_Nms_rad"))
        stance = neutral(None)
        for i, (name, axis, lo, hi, tc, tp, speed, kp, kd, inertia) in enumerate(JOINT_SPECS):
            writer.writerow((i, name, axis, lo, hi, tc, tp, speed, kp, kd,
                             f"{_ARMATURE[i]:.9g}", stance[i],
                             *([_ARMATURE[i], SEA_K[SEA.index(i)], SEA_D[SEA.index(i)]]
                               if i in SEA else [0., 0., 0.])))
    with (folder / "contacts.csv").open("w", newline="", encoding="utf8") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(("geom", "body", "side", "part", "kind", "contype",
                         "conaffinity", "self_mu", "torsional_m"))
        for geom, meta in robot_geom_metadata().items():
            writer.writerow((geom, meta["body"], meta["side"], meta["part"], meta["kind"],
                             _BITS[meta["kind"]], 7, .45, .002))


_CONTACTS = robot_geom_metadata()
_PALETTE = {
    "shell": (.80, .88, .91), "joint": (.055, .092, .15),
    "pad": (.105, .165, .21), "cobalt": (.055, .29, .77),
    "cyan": (.12, .86, .99), "amber": (1., .38, .095),
    "visor": (.018, .052, .10), "edge": (.36, .51, .59),
}


def _vec(numbers):
    return " ".join(f"{n:.13g}" for n in numbers)


def _mm(*numbers):
    return _vec(np.array(numbers) * .001)


def _inertia(body, *parts):
    """Uniform boxes merged by parallel-axis theorem. All centers on local z
    for the single multi-part torso. Single-component links may have x offset.
    """
    mass, center, dims = (np.asarray(v, dtype=float) for v in zip(*parts))
    center *= .001
    dims *= .001
    com = np.average(center, axis=0, weights=mass)
    squared = dims**2 / 12 + (center - com)**2
    diag = mass @ (squared.sum(axis=1, keepdims=True) - squared)
    ET.SubElement(body, "inertial", pos=_vec(com), mass=str(mass.sum()),
                  diaginertia=_vec(diag))


def _rim_vertices(sign):
    # Separate half-rounds leave the flat tread to box/box contact. Trim
    # the two seam vertices by 0.08 mm to avoid redundant flat contacts.
    # 24 segments give 0.039 mm circular sag away from the seam.
    vertices = []
    for y in (-55, 55):
        for j in range(25):
            a = j * math.pi / 24
            radius = 17.92 if j in (0, 24) else 18.
            vertices.extend((sign * radius * math.sin(a), y, radius * math.cos(a)))
    return _mm(*vertices)


def _link(parent, name, pos, axes, mass, com, dims, *fixed, **kw):
    body = ET.SubElement(parent, "body", name=name, pos=_mm(*pos), **kw)
    _inertia(body, (mass, com, dims), *fixed)
    for i in axes:
        joint, axis = JOINT_SPECS[i][:2]
        # The thumb's proximal frame is already rotated -90 degrees about Y.
        # Its local -Z maps to the wrist's +X opposition axis.
        axis = "0 0 -1" if i in (29, 36) else _AXES[axis]
        ET.SubElement(body, "joint", name=joint, type="hinge", axis=axis,
                      limited="true", range=_vec((_LOW[i], _HIGH[i])),
                      armature=f"{_ARMATURE[i]:.9g}", damping="0", frictionloss="0",
                      stiffness="0", margin="0", solreflimit=".005 1",
                      solimplimit=".95 .99 .001 .5 2")
    return body


def _geom(body, part, shape, material, size=None, pos=None, ends=None, **kw):
    """Millimetre geometry, with MuJoCo half lengths. None part is trim."""
    if part is None:
        kw.update(contype="0", conaffinity="0", group="2")
    else:
        side = body.get("name")[:2]
        name = "rb_" + (side if side in ("L_", "R_") else "") + part
        meta = _CONTACTS[name]
        assert meta["body"] == body.get("name")
        kw.update(name=name, contype=str(_BITS[meta["kind"]]), conaffinity="7",
                  condim="4", friction=".45 .002 0", solref=".005 1",
                  solimp=".95 .99 .001 .5 2", margin="0", gap="0")
    if size is not None:
        kw["size"] = _mm(*size)
    if pos is not None:
        kw["pos"] = _mm(*pos)
    if ends is not None:
        kw["fromto"] = _mm(*ends)
    ET.SubElement(body, "geom", type=shape, material="rb_" + material, **kw)


def _site(body, name, *pos):
    ET.SubElement(body, "site", name=name, pos=_mm(*pos), size=".003", rgba="0 0 0 0")


def _trim(pelvis, torso):
    # Render-only seams, visor and side markers. Collision and inertia always
    # come from the unadorned geometry and explicit link inertials.
    _geom(torso, None, "ellipsoid", "visor", (91,88,60), (21,0,568))
    _geom(torso, None, "ellipsoid", "cyan", (16,64,5), (98,0,573))
    _geom(torso, None, "box", "cobalt", (1.5,139,44), (105,0,303))
    _geom(torso, None, "box", "joint", (1.5,77,92), (-105,0,257))
    _geom(torso, None, "box", "cyan", (1,46,4), (-107,0,318))
    _geom(torso, None, "box", "joint", (1.5,78,8), (105,0,157))
    _geom(pelvis, None, "ellipsoid", "pad", (99,133,78), (0,0,120))
    _geom(pelvis, None, "box", "cobalt", (1.5,140,12), (100,0,64))
    for s, side, marker in ((1, "L_", "cyan"), (-1, "R_", "amber")):
        # The two halves of the chest chevron meet on the sagittal line.
        _geom(torso, None, "box", "cyan", (1.3,48,7), (107,44*s,300),
              euler=f"{s*.31} 0 0")
        _geom(torso, None, "cylinder", "joint", (32,7), (0,88*s,565),
              quat=".70710678 .70710678 0 0")
        _geom(torso, None, "cylinder", marker, (16,1), (0,95*s,565),
              quat=".70710678 .70710678 0 0")
        _geom(torso, None, "box", "pad", (70,1.5,72), (0,140*s,135))
        _geom(torso, None, "box", "edge", (1.5,16,90), (-105,107*s,215))
        for part, radius, axis in (("thigh",70,-174), ("upperarm",55,-51)):
            link = pelvis.find(f".//body[@name='{side+part}']")
            _geom(link, None, "cylinder", marker, (radius+.75,10), (0,0,axis))
            _geom(link, None, "cylinder", "joint", (radius+.75,5), (0,0,axis-19))
        thigh = pelvis.find(f".//body[@name='{side}thigh']")
        _geom(thigh, None, "ellipsoid", "pad", (22,8,74), (0,65*s,-270))
        _geom(thigh, None, "ellipsoid", "joint", (14,45,49), (51,0,-435))
        shin = pelvis.find(f".//body[@name='{side}shin']")
        _geom(shin, None, "ellipsoid", "shell", (13,37,159), (43,0,-204))
        _geom(shin, None, "cylinder", "joint", (50.75,13), (0,0,-363))
        fore = pelvis.find(f".//body[@name='{side}forearm']")
        _geom(fore, None, "cylinder", marker, (42.75,9), (0,0,-199))
        _geom(fore, None, "ellipsoid", "shell", (29,10,74), (0,36*s,-105))
        foot = pelvis.find(f".//body[@name='{side}foot']")
        _geom(foot, None, "box", marker, (40,1,6), (58,48*s,-32))


def _leg(pelvis, side, s, i):
    thigh = _link(pelvis, side+"thigh", (0, 95*s, 0), range(i, i+3),
                  7.2, (0, 0, -200), (121, 121, 420))
    _geom(thigh, "thigh", "capsule", "shell", (70,), ends=(0,0,-40,0,0,-350))
    _geom(thigh, "knee", "sphere", "joint", (60,), (0,0,-435))
    shin = _link(thigh, side+"shin", (0,0,-435), [i+3],
                 4.15, (0,0,-190), (91,91,410))
    _geom(shin, "shin", "capsule", "cobalt", (50,), ends=(0,0,-40,0,0,-380))
    _geom(shin, "ankle", "sphere", "joint", (40,), (0,0,-425))
    foot = _link(shin, side+"foot", (0,0,-425), [i+4, i+5],
                 1.25, (40,0,-52), (242,96,70))
    _geom(foot, "sole", "box", "pad", (117,55,18), (50,0,-72))
    _geom(foot, "toe", "mesh", "pad", pos=(167,0,-72), mesh="rb_toe")
    _geom(foot, "heel", "mesh", "pad", pos=(-67,0,-72), mesh="rb_heel")
    _geom(foot, "instep", "box", "shell", (104.5,48,22), (37.5,0,-32))
    _site(foot, side+"ankle", 0,0,0)
    _site(foot, side+"sole", 50,0,-90)
    _site(foot, side+"cleat", 105,0,-90)
    _site(foot, side+"pedal", 105,0,-105)


def _arm(torso, side, s, i, j):
    arm = _link(torso, side+"upperarm", (0,205*s,360), range(i, i+3),
                2., (0,0,-148), (96,96,310))
    _geom(arm, "upperarm", "capsule", "shell", (55,), ends=(0,0,0,0,0,-270))
    _geom(arm, "elbow", "sphere", "joint", (45,), (0,0,-315))
    fore = _link(arm, side+"forearm", (0,0,-315), [i+3, i+4],
                 1.3, (0,0,-127), (74,74,258))
    _geom(fore, "forearm", "capsule", "cobalt", (42,), ends=(0,0,-30,0,0,-230))
    _geom(fore, "wrist", "sphere", "joint", (22,), (0,0,-265))
    hand = _link(fore, side+"hand", (0,0,-265), [i+5, i+6],
                 .54, (0,0,-52), (30,88,94))
    _geom(hand, "palm", "box", "pad", (16,46,44), (0,0,-52))
    _site(hand, side+"wrist", 0,0,0)
    _site(hand, side+"palm", 16,0,-52)
    _site(hand, side+"grip", 32,0,-100)
    thumb = _link(hand, side+"thumb_1", (16,0,-30), [j,j+1], .055,
                  (0,0,-21), (18,18,42), quat=".707106781186548 0 -.707106781186548 0")
    tip = _link(thumb, side+"thumb_2", (0,0,-42), [j+2], .035,
                (0,0,-17.5), (17,17,35))
    _geom(thumb, "thumb_1", "capsule", "edge", (10,), ends=(0,0,0,0,0,-42))
    _geom(tip, "thumb_2", "capsule", "joint", (10,), ends=(0,0,0,0,0,-35))
    for finger, y, k in (("index", 24*s, j+3), ("middle", -24*s, j+5)):
        base = _link(hand, side+finger+"_1", (0,y,-90), [k], .08,
                     (0,0,-22.5), (18,18,45))
        tip = _link(base, side+finger+"_2", (0,0,-45), [k+1], .055,
                    (0,0,-22), (18,18,44))
        _geom(base, finger+"_1", "capsule", "edge", (11,), ends=(0,0,0,0,0,-45))
        _geom(tip, finger+"_2", "capsule", "joint", (11,), ends=(0,0,0,0,0,-44))


def add_robot(root, position=(0,0,.95), quat=(1,0,0,0)):
    """Add a free-standing robot to the caller's radian MJCF scene."""
    asset = root.find("asset")
    for name, rgb in _PALETTE.items():
        ET.SubElement(asset, "material", name="rb_"+name, rgba=_vec((*rgb,1)),
                      specular=".45" if name == "visor" else ".21",
                      shininess=".55" if name == "visor" else ".28",
                      emission=".38" if name == "cyan" else "0")
    ET.SubElement(asset, "mesh", name="rb_toe", vertex=_rim_vertices(1))
    ET.SubElement(asset, "mesh", name="rb_heel", vertex=_rim_vertices(-1))
    pelvis = ET.SubElement(root.find("worldbody"), "body", name="pelvis",
                           pos=_vec(position), quat=_vec(quat))
    ET.SubElement(pelvis, "freejoint", name="root")
    _inertia(pelvis, (9., (0,0,35), (190,260,155)))
    _geom(pelvis, "pelvis", "box", "joint", (100,145,85), (0,0,33))
    _leg(pelvis, "L_", 1, 0)
    _leg(pelvis, "R_", -1, 6)
    torso = _link(pelvis, "torso", (0,0,120), range(12,15),
                  13.6, (0,0,215), (195,262,370),
                  (.4, (0,0,445), (85,85,100)), (3.4, (0,0,565), (168,146,185)))
    _geom(torso, "chest", "box", "shell", (105,140,195), (0,0,215))
    _geom(torso, "neck", "capsule", "joint", (57,), ends=(0,0,370,0,0,500))
    _geom(torso, "head", "ellipsoid", "shell", (108,92,115), (0,0,565))
    _site(torso, "head", 0,0,565)
    _arm(torso, "L_", 1, 15, 29)
    _arm(torso, "R_", -1, 22, 36)
    _trim(pelvis, torso)
    contact = root.find("contact")
    for parent in pelvis.iter("body"):
        for child in parent.findall("body"):
            ET.SubElement(contact, "exclude", body1=parent.get("name"),
                          body2=child.get("name"))
    actuator = root.find("actuator")
    tendons = root.find("tendon")
    if tendons is None:
        tendons = ET.SubElement(root, "tendon")
    for i, (name, peak) in enumerate(zip(JOINT_NAMES, _TP)):
        drive = name
        if i in SEA:
            j = SEA.index(i)
            drive = "rotor_"+name
            # A scalar gear-side coordinate, outside the pelvis and its COM.
            # The fixed centre has no translational DOF or collision geometry.
            rotor = ET.SubElement(root.find("worldbody"), "body", name=drive)
            ET.SubElement(rotor, "inertial", pos="0 0 0", mass="1e-11",
                          diaginertia=_vec([_ARMATURE[i]]*3))
            ET.SubElement(rotor, "joint", name=drive, type="hinge", axis="0 0 1",
                          limited="false", damping="0", armature="0")
            tendon = ET.SubElement(tendons, "fixed", name="sea_"+name, springlength="0",
                                  stiffness=str(SEA_K[j]), damping=str(SEA_D[j]))
            ET.SubElement(tendon, "joint", joint=drive, coef="1")
            ET.SubElement(tendon, "joint", joint=name, coef="-1")
        ET.SubElement(actuator, "motor", name="m_"+name, joint=drive, gear="1",
                      ctrllimited="true", ctrlrange=_vec((-peak,peak)))
    return pelvis
