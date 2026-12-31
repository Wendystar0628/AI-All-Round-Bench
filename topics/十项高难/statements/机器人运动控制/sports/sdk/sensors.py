"""Sports telemetry. Sample once per solved millisecond, including warmup.

Read contacts and geom poses together at the solve pose. Refresh kinematics
and subtree COM only afterwards to sample the integrated end of the interval.
Never call forward dynamics here: it would replace the forces being measured.
"""
from __future__ import annotations

from collections import deque
from itertools import product

import mujoco as mj
import numpy as np

from .loads import Loads

from .robot import joint_indices, robot_geom_metadata


_G = mj.mjtGeom
_CORNERS = np.array(list(product((-1., 1.), repeat=3)))
_ANGLES = (np.arange(48) + .5) * (2. * np.pi / 48)
_OUTER = np.column_stack((np.cos(_ANGLES), np.sin(_ANGLES))) / np.cos(np.pi / 48)


def _anchors(model, g):
    """Local points whose convex hull, expanded by radius, is the solid."""
    shape, size = model.geom_type[g], model.geom_size[g]
    radius = 0.
    if shape == _G.mjGEOM_BOX:
        pts = _CORNERS * size
    elif shape == _G.mjGEOM_CAPSULE:
        pts = np.array([[0., 0., -size[1]], [0., 0., size[1]]])
        radius = float(size[0])
    elif shape == _G.mjGEOM_MESH:
        mesh = model.geom_dataid[g]
        first = model.mesh_vertadr[mesh]
        pts = model.mesh_vert[first:first + model.mesh_vertnum[mesh]]
    elif shape == _G.mjGEOM_SPHERE:
        pts, radius = np.zeros((1, 3)), float(size[0])
    elif shape == _G.mjGEOM_ELLIPSOID:
        pts = np.zeros((1, 3))  # exact directional radii evaluated per pose
    else:
        raise ValueError(f"Unknown robot shape for {model.geom(g).name}")
    mat = np.empty(9)
    mj.mju_quat2Mat(mat, model.geom_quat[g])
    rot = mat.reshape(3, 3)
    return pts @ rot.T + model.geom_pos[g], radius, rot


class _Bounds:
    """Transform all collision solids from their parent bodies in one batch."""

    def __init__(self, model, geoms, stations):
        self.walls = [(s["a"] - 2., s["b"] + 2.) for s in stations
                      if s["station"] in (4, 8)]
        anchors, parents, starts, self.labels = [], [], [], []
        self.rot, self.ellipsoids, self.radii = {}, [], []
        for i, (g, meta) in enumerate(geoms.items()):
            pts, radius, rot = _anchors(model, g)
            b = model.geom_bodyid[g]
            self.rot[g] = rot
            if model.geom_type[g] == _G.mjGEOM_ELLIPSOID:
                self.ellipsoids.append((i, b, rot * model.geom_size[g]))
            starts.append(len(parents))
            anchors.append(pts)
            parents.extend([b] * len(pts))
            self.radii.append(radius)
            part = meta["part"]
            self.labels.append("torso" if part in ("pelvis", "chest") else
                               "sole" if part in ("sole", "toe", "heel") else
                               "head" if part == "head" else "other")
        self.points = np.concatenate(anchors)
        self.parents = np.asarray(parents)
        self.starts = np.asarray(starts)
        self.ranges = list(zip(starts, starts[1:] + [len(parents)]))
        self.extent = np.repeat(np.asarray(self.radii)[:, None], 3, axis=1)
        self.boxes = np.empty((len(geoms), 6))

    def extract(self, d, frame):
        p = np.einsum("nij,nj->ni", d.xmat[self.parents].reshape(-1, 3, 3),
                      self.points) + d.xpos[self.parents]
        self.anchors = p
        for i, b, axes in self.ellipsoids:
            A = d.xmat[b].reshape(3, 3) @ axes
            self.extent[i] = np.sqrt(np.einsum("ij,ij->i", A, A))
        self.boxes[:, ::2] = np.minimum.reduceat(p, self.starts, axis=0) - self.extent
        self.boxes[:, 1::2] = np.maximum.reduceat(p, self.starts, axis=0) + self.extent
        frame["body_bounds"] = [(k, *v) for k, v in zip(self.labels, self.boxes.tolist())]
        x = frame["pelvis"][0]
        if any(a <= x <= b for a, b in self.walls):
            points = p.tolist()
            shapes = [(r, points[a:b]) for r, (a, b) in zip(self.radii, self.ranges)]
            for i, b, axes in self.ellipsoids:
                # Wall sweep tests x-y and x-z separately. Their projected
                # ellipses share x. Pack both 48-sided outer polygons into one
                # array (under 0.25 mm excess per projection for this head).
                A = d.xmat[b].reshape(3, 3) @ axes
                C = A @ A.T
                axis = C[:, 0] / self.extent[i, 0]
                cross = np.sqrt(np.maximum(0., C.diagonal() - axis * axis))
                cross[0] = 0.
                poly = p[self.starts[i]] + _OUTER @ np.stack((axis, cross))
                shapes[i] = (0., poly.tolist())
            frame["body_shapes"] = shapes


class Sensors:
    """One instance per reset. The public observation contains no live views."""

    def __init__(self, model, course):
        self.model = model
        self.limit = round(1000 * course.get("time_limit", 180.))
        self.pelvis = model.body("pelvis").id
        head = model.site("head").id
        self.head = model.site_bodyid[head]
        self.offset = model.site_pos[head]
        self.qadr, self.vadr = joint_indices(model)
        robot = course.get("body", {}).get("geoms") or robot_geom_metadata()
        geoms = {model.geom(name).id: info for name, info in robot.items()}
        self.loads = Loads(model, geoms, course["event"])
        self.pedal_wrenches = ()
        self.course = course
        stations = course["stations"] if course.get("event", "obstacle") == "obstacle" else []
        self.bounds = _Bounds(model, geoms, stations)
        self.robot = {}
        for index, (g, info) in enumerate(geoms.items()):
            kind, part, side = info["kind"], info["part"], info["side"]
            limb = "body"
            if kind == "hand":
                limb = side + "_hand"
                part = "palm" if part == "palm" else "finger"
            elif part in ("sole", "toe", "heel"):
                part, limb = "sole", side + "_foot"
            elif part == "knee":
                limb = side + "_knee"
            elif part in ("chest", "pelvis"):
                part = "torso"
            elif part not in ("head", "instep", "forearm", "knee"):
                part = "other"
            self.robot[g] = model.geom(g).name, limb, part, index
        self.scene = {model.geom(name).id: (name, item["id"])
                      for name, item in course["geoms"].items()}
        self.buttons = {g for g, (name, _) in self.scene.items()
                        if course["geoms"][name].get("kind") == "button"}
        self.wall_pairs = []
        for st in stations:
            if st["station"] not in (4, 8):
                continue
            walls = [g for g, (name, _) in self.scene.items()
                     if course["geoms"][name].get("station") == st["station"]
                     and course["geoms"][name].get("kind") in ("wall", "lip", "under")]
            pairs = [(g, [h for h in walls if model.geom_contype[g] & model.geom_conaffinity[h]])
                     for g in geoms]
            centre = st["wall_x"]
            half = st["thickness"] * .5
            self.wall_pairs.append((centre - half, centre + half, st["clearance"],
                                    st["height"], pairs))
        app = course["apparatus"] if stations else {}
        self.joints = [*app["hinges"], app["button"]] if stations else []
        ids = [model.joint(n).id for n in self.joints]
        self.aq, self.av = model.jnt_qposadr[ids], model.jnt_dofadr[ids]
        self.trigger = app.get("trigger")
        self.wrench = np.empty(6)
        self.history = deque(maxlen=10)
        self.velocity = deque(maxlen=11)
        self.last_quat = None

    def _surface(self, d, g, part, normal):
        """The object-to-robot normal points into the loaded robot surface."""
        if part not in ("palm", "finger", "sole"):
            return part
        # geom_xmat and geom_xpos belong to the contact solve, unlike xpos.
        M = d.geom_xmat[g].reshape(3, 3) @ self.bounds.rot[g].T
        if part == "sole":
            up = normal @ M[:, 2]
            if up < -.5:
                return "instep"
            if self.robot[g][0].endswith(("_toe", "_heel")) or up < .5:
                return "edge"
            return "sole"
        inward = -(normal @ M[:, 0])
        if "_thumb_" in self.robot[g][0]:
            inward = -inward
        return part if inward > 1.e-9 else "back"

    def _contacts(self, d):
        self.loads.begin(d)
        contacts, internal = [], []
        out = self.wrench
        for i, c in enumerate(d.contact):
            if c.efc_address < 0:
                continue
            g1, g2 = c.geom
            first, second = self.robot.get(g1), self.robot.get(g2)
            if first is None and second is None:
                continue
            mj.mj_contactForce(self.model, d, i, out)
            if out[0] <= 0.:
                continue
            if first and second:
                internal.append((first[0], second[0], float(out[0])))
                continue
            # MuJoCo reports the force on geom2 in the contact frame.
            g, other, sign = (g2, g1, 1.) if second else (g1, g2, -1.)
            name, limb, part, index = self.robot[g]
            geom, obj = self.scene[other]
            axes = c.frame.reshape(3, 3)
            direction = sign * axes[0]
            force = sign * (out[:3] @ axes)
            group = self.loads.group.get(g)
            if group is not None:
                self.loads.add(group, c.pos, force, sign * (out[3:] @ axes))
            surface = self._surface(d, g, part, direction)
            if surface in ("back", "instep"):
                limb, part = "body", surface
            row = dict(robot_geom=name, geom=geom, id=obj, limb=limb,
                       part=part, surface=surface, normal=float(out[0]),
                       direction=direction.tolist(), force=force.tolist(),
                       pos=c.pos.tolist(), dist=float(c.dist), bound_index=index)
            if other in self.buttons:
                row["button_face"] = self._button_face(d, other, c, direction)
            contacts.append(row)
        return contacts, internal

    def _button_face(self, d, other, c, direction):
        # The reported position is the midpoint between the two surfaces.
        p = c.pos - .5 * c.dist * direction - d.geom_xpos[other]
        radius, half = self.model.geom_size[other, :2]
        return bool(abs(p[0] + half) <= 1.e-5 and p[1:] @ p[1:] <= (radius + 1.e-5) ** 2)

    def _wall_depth(self, d, frame):
        """Measure end-pose compression only against actual wall colliders."""
        x = frame["pelvis"][0]
        depths = {}
        for left, right, bottom, top, pairs in self.wall_pairs:
            if not left - 2. <= x <= right + 2.:
                continue
            for i, (box, (g, walls)) in enumerate(zip(frame["body_bounds"], pairs)):
                # At perfect ellipsoid/mesh tangency the distance solver can
                # report penetration. It cannot exceed axis-aligned overlap.
                cap = min(box[2] - left, right - box[1], box[6] - bottom, top - box[5])
                if cap <= 0.:
                    continue
                for h in walls:
                    dist = mj.mj_geomDistance(self.model, d, g, h, .001, None)
                    if dist < 0.:
                        depths[i] = max(depths.get(i, 0.), min(cap, -dist))
        return depths

    def sample(self, data, t_ms):
        """Capture one completed millisecond, without advancing the simulation."""
        contacts, internal = self._contacts(data)
        for item in self.pedal_wrenches:
            self.loads.add(*item)
        self.pedal_wrenches = ()
        load = self.loads.sample(t_ms)
        mj.mj_kinematics(self.model, data)
        mj.mj_comPos(self.model, data)
        self.history.append(contacts)
        self.velocity.append(data.qvel[:3].copy())
        head = data.xpos[self.head] + data.xmat[self.head].reshape(3, 3) @ self.offset
        frame = dict(t_ms=int(t_ms), load=load, com=data.subtree_com[self.pelvis].tolist(),
                     pelvis=data.xpos[self.pelvis].tolist(), head=head.tolist(),
                     contacts=contacts, self_contacts=internal)
        self.bounds.extract(data, frame)
        self._extra_frame(data, frame)
        return frame

    def _extra_frame(self, data, frame):
        if not self.joints:
            return
        pos = data.qpos[self.aq].tolist()
        vel = data.qvel[self.av].tolist()
        frame.update(actives=dict(zip(self.joints, zip(pos, vel))), button=pos[-1])
        if "body_shapes" in frame:
            frame["wall_depth"] = self._wall_depth(data, frame)

    def _touch(self):
        # All manifolds on a physical object contribute impulse. Several solver
        # points in the same millisecond still count as one occupied step.
        groups = {}
        for tick, contacts in enumerate(self.history):
            for c in contacts:
                key = (c["robot_geom"], c["id"], c["surface"])
                if key not in groups:
                    groups[key] = [-1, 0, 0., np.zeros(3), np.zeros(3)]
                row = groups[key]
                row[1] += row[0] != tick
                row[0] = tick
                row[2] += c["normal"]
                row[3] += c["force"]
                row[4] += np.asarray(c["pos"]) * c["normal"]
        result = []
        for (name, obj, surface), (tick, steps, load, force, pos) in sorted(groups.items()):
            result.append(dict(robot_geom=name, id=obj, surface=surface,
                               active=tick == len(self.history) - 1, steps=steps,
                               normal=float(np.round(load / 10., 1)),
                               force=np.round(force / 10., 1).tolist(),
                               pos=np.round(pos / load, 3).tolist()))
        return result

    def _apparatus(self, data):
        if not self.joints:
            return {}
        q, v = data.qpos[self.aq], data.qvel[self.av]
        return dict(q=np.round(q[:-1], 4).tolist(), dq=np.round(v[:-1], 3).tolist(),
                    button=float(np.round(q[-1], 4)), button_vel=float(np.round(v[-1], 3)),
                    triggered=bool(q[-1] >= self.trigger))

    def observation(self, data, t_ms, servo, events):
        """Public 100 Hz sample with nearest-even rounding and a trailing window."""
        quat = np.round(data.qpos[3:7], 5)
        quat /= np.linalg.norm(quat)
        dot = quat[np.flatnonzero(quat)[0]] if self.last_quat is None else quat @ self.last_quat
        if dot < 0.:
            quat *= -1.
        self.last_quat = quat
        dv = data.qvel[:3] - self.velocity[0]
        specific = data.xmat[self.pelvis].reshape(3, 3).T @ (dv / .010 - self.model.opt.gravity)
        apparatus = self._apparatus(data)
        return dict(time_ms=int(t_ms), remaining_ms=max(0, self.limit - int(t_ms)),
                    q=np.round(data.qpos[self.qadr], 4).tolist(),
                    dq=np.round(data.qvel[self.vadr], 3).tolist(),
                    tau=np.round(data.qfrc_actuator[servo.motor_vadr], 2).tolist(),
                    transmission=servo.state(data), loads=self.loads.observe(),
                    peak_left=np.round(servo.peak_left, 3).tolist(),
                    energy_left=round(float(servo.energy_left)),
                    power_debt_j=np.round(servo.power_debt_j, 6).tolist(),
                    pelvis_pos=np.round(data.qpos[:3], 3).tolist(),
                    pelvis_quat=quat.tolist(), pelvis_vel=np.round(data.qvel[:3], 3).tolist(),
                    gyro=np.round(data.qvel[3:6], 3).tolist(),
                    specific_force=np.round(specific, 2).tolist(),
                    contacts=self._touch(), apparatus=apparatus, events=list(events))
