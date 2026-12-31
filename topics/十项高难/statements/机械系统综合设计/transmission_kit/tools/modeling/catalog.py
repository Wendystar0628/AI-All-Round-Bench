"""Plain assembly records for the catalogue interfaces selected by the caller."""

import json
from math import cos, isfinite, radians, sin
from pathlib import Path

import numpy as np

from .splines import _spline_angles


def _pose(x, y=0, z=0, sign=1):
    return [[sign, 0, 0, x], [0, 1, 0, y], [0, 0, sign, z], [0, 0, 0, 1]]


def _matrix(pose):
    m = np.asarray(pose, dtype=float)
    if m.shape != (4, 4) or not np.isfinite(m).all():
        raise ValueError("Expected a finite 4x4 pose")
    return m


class Catalog:
    """Read the published tables once. The results contain ordinary JSON data."""

    def __init__(self, kit=None):
        root = Path(kit) if kit is not None else Path(__file__).resolve().parents[2]
        self.library = json.loads((root / "library/library.json").read_bytes())
        self.interface = json.loads((root / "interface/interface.json").read_bytes())

    def seal_mount(self, name, standard, pose, host, mate, *, angle_deg=0, floor_end=0):
        """Locate the two seats from the mounted dimensions of a stock seal."""
        spec = self.library[standard]
        m = _matrix(pose)
        if not isfinite(angle_deg) or floor_end not in (0, 1) or host == mate:
            raise ValueError("Invalid seal references or locator")
        if spec["role"] == "o_ring":
            r = spec["pitch_diameter_mm"] / 2
            points = [(i * spec["groove_depth_mm"], r) for i in (floor_end, 1 - floor_end)]
        elif spec["role"] == "oil_seal":
            points = [(spec["width_mm"] / 2, spec[k] / 2)
                      for k in ("bore_diameter_mm", "shaft_diameter_mm")]
        elif spec["role"] in {"piston_seal", "rotary_seal"}:
            points = [(spec["groove_width_mm"] / 2, spec[k] / 2)
                      for k in ("seat_diameter_mm", "contact_diameter_mm")]
        else:
            raise ValueError("Expected a catalogue seal")
        angle = radians(angle_deg)
        joints = []
        for (x, r), key, owner in zip(points, ("host", "mate"), (host, mate)):
            p = (m[:3] @ [x, r * cos(angle), r * sin(angle), 1]).tolist()
            joints.append(dict(id=f"{name}.{key}", type="seat", parts=[name, owner],
                               hint=p, other_hint=p.copy()))
        return dict(parts=[dict(name=name, standard=standard, pose=m.tolist())], joints=joints)

    def screw_group(self, name, standard, poses, clamped, tapped, hint, *, thread_x_mm):
        """One clamp and one measured thread per screw. The user supplies the holes."""
        spec = self.library[standard]
        matrices = [_matrix(pose) for pose in poses]
        contact = np.asarray(hint, dtype=float)
        if (spec["role"] != "screw" or not 0 < thread_x_mm < spec["length_mm"]
                or len(matrices) < 2 or clamped == tapped
                or contact.shape != (3,) or not np.isfinite(contact).all()):
            raise ValueError("Invalid screw group or thread locator")
        hardware, joints = [], []
        for i, m in enumerate(matrices, 1):
            ref = f"{name}#{i}"
            hardware.append(ref)
            p = (m[:3] @ [thread_x_mm, spec["shank_mm"] / 2, 0, 1]).tolist()
            joints.append(dict(id=f"{name}.thread.{i}", type="thread", parts=[ref, tapped],
                               hint=p, direction=m[:3, 0].tolist()))
        joints.append(dict(id=f"{name}.fixed", type="fixed", parts=[clamped, tapped],
                           hint=contact.tolist(), hardware=hardware))
        return dict(parts=[dict(name=name, standard=standard, poses=[m.tolist() for m in matrices])],
                    joints=joints)

    def stator_mount(self, name, housing, screw, head_x_mm):
        """Use the prescribed hole centres and a caller-selected screw and head plane."""
        motor = self.interface["motor"]
        plate = motor["stator_seat"]
        stud = self.library[screw]
        x = plate["x_mm"]
        if (stud["role"] != "screw" or not screw.startswith(plate["screw_series"] + "-")
                or not x < head_x_mm < x + stud["length_mm"]):
            raise ValueError("Invalid stator screw series or head plane")
        poses = [_pose(head_x_mm, y, z, sign=-1) for _, y, z in plate["threads"]["centers_mm"]]
        hint = [x, sum(plate["radius_mm"]) / 2, 0]
        records = self.screw_group(f"{name}.screws", screw, poses, housing, name, hint,
                                   thread_x_mm=(stud["length_mm"] + head_x_mm - x) / 2)
        code = motor["stator"]
        records["parts"].insert(0, dict(name=name, standard=code,
                                       pose=_pose(x - self.library[code]["length_mm"])))
        return records

    def rotor_mount(self, name, hub, hub_rim, stops):
        """Index the catalogue rotor bore. The mating rim and axial seats remain explicit."""
        motor = self.interface["motor"]
        spec = motor["rotor_bore"]
        x0, x1 = spec["x_mm"]
        start, span, _ = _spline_angles(spec, True, None)
        r = (spec["external_root_radius_mm"] + spec["external_tip_radius_mm"]) / 2
        r += spec["radial_clearance_mm"]
        y, z = r * cos(start + span), r * sin(start + span)
        center = (x0 + x1) / 2
        axis = [center, 0, 0]
        rim = dict(id=f"{name}.bore", part=name, kind="spline", side="internal",
                   axis_hint=axis, section_hint=[center, y, z], ends=[[x0, y, z], [x1, y, z]])
        joint = dict(id=f"{name}.spline", type="spline", mode="fixed", parts=[hub, name],
                     rims=[hub_rim, rim["id"]], hint=[center, y, z], stops=list(stops))
        return dict(parts=[dict(name=name, standard=motor["rotor"], pose=_pose(x0))],
                    joints=[joint], features=dict(rims=[rim]))
