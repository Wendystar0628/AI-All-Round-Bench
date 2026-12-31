"""Reconcile measured axes, contacts and independently operable elements."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from math import dist, isfinite

from .kinematics_math import Relation, Space


AXIS_TOL = 0.002
MAX_ELEMENTS = 8
BAD_DATA = (KeyError, ValueError, TypeError, IndexError, ArithmeticError)


def strictly_positive(value):
    if isinstance(value, (str, bool)) or not isfinite(value) or value <= 0:
        raise ValueError("expected a positive measurement")
    return float(value)


def yz(point):
    x, y, z = point
    if not all(map(isfinite, (x, y, z))):
        raise ValueError("invalid measured axis")
    return float(y), float(z)


@dataclass(frozen=True)
class Mesh:
    key: str
    bodies: tuple[str, str]
    carrier: str
    rims: tuple[str, str]
    centers: tuple[tuple[float, float], tuple[float, float]]
    teeth: tuple[int, int]
    internal: tuple[bool, bool]
    pitch_m: float

    @property
    def relation(self):
        a, b = self.bodies
        s, t = self.teeth
        if any(self.internal):
            t = -t
        return Relation(
            self.key, ((a, s), (b, t), (self.carrier, -s - t)), self.pitch_m
        )


def _check_axes(ctx, body, center, carrier):
    """Return True for an axis which orbits, as distinct from a fixed shaft."""
    motion = ctx.bodies[body]["motion"]
    if motion == "carried":
        if ctx.bodies[body].get("parent") != carrier or carrier == ctx.base:
            raise ValueError("orbit does not belong to the reference body")
        if dist(center, yz(ctx.axes[body])) > AXIS_TOL:
            raise ValueError("gear and carried journal axes disagree")
        if dist(yz(ctx.axes[body]), yz(ctx.axes[carrier])) <= AXIS_TOL:
            raise ValueError("zero carrier eccentricity")
        return True
    if motion == "spin":
        if dist(center, yz(ctx.axes[body])) > AXIS_TOL:
            if carrier != body:
                raise ValueError("unaccounted eccentric gear axis")
            # A wheel fixed eccentrically on the carrier has zero spin
            # relative to that carrier and an orbiting centre.
            return True
    elif body != ctx.base:
        raise ValueError("ineligible rotating body")
    if carrier != ctx.base and dist(center, yz(ctx.axes[carrier])) > AXIS_TOL:
        raise ValueError("axis not stationary in the carrier frame")
    return False


def measured_mesh(ctx, jid):
    joint = ctx.joints[jid]
    geometry = ctx.gear[jid]
    if not geometry.get("ok") or jid not in ctx.valid_joints:
        raise ValueError("unverified mating teeth")
    p, q = joint["parts"]
    a, b, c = (ctx.body_of[k] for k in (p, q, joint["carrier"]))
    if a == b or not {a, b, c}.issubset(ctx.valid_bodies):
        raise ValueError("unverified or identical rotating bodies")
    if c != ctx.base and ctx.bodies[c]["motion"] != "spin":
        raise ValueError("unverified mesh reference frame")
    u, v = map(yz, geometry["centers"])
    u_moves = _check_axes(ctx, a, u, c)
    v_moves = _check_axes(ctx, b, v, c)
    if (u_moves or v_moves) != (c != ctx.base):
        raise ValueError("two stationary axes require the housing frame")
    r1, r2 = geometry.get("rims", joint["rims"])
    if [r1, r2] != list(joint["rims"]) or r1 == r2:
        raise ValueError("inconsistent rim identity")
    ia, ib = geometry["internal"]
    za, zb = geometry["teeth"]
    if not all(isinstance(flag, bool) for flag in (ia, ib)):
        raise ValueError("missing internal/external measurements")
    if not all(strictly_positive(z) == int(z) for z in (za, zb)):
        raise ValueError("non-integral tooth count")
    za, zb = int(za), int(zb)
    if (ia and ib) or (ia and za <= zb) or (ib and zb <= za):
        raise ValueError("impossible internal gearing")
    ra, rb = map(strictly_positive, geometry["radii_mm"])
    strictly_positive(geometry["width_mm"])
    pitch = strictly_positive(dist(u, v)) / (abs(za - zb) if ia or ib else za + zb)
    if max(abs(ra - za * pitch), abs(rb - zb * pitch)) > AXIS_TOL:
        raise ValueError("measured radii disagree with spacing and tooth counts")
    return Mesh(jid, (a, b), c, (r1, r2), (u, v), (za, zb), (ia, ib), pitch / 1000)


def measured_element(ctx, name):
    record = ctx.elements[name]
    evidence = ctx.element_data[name]
    if not evidence.get("ok"):
        raise ValueError("no verified stroke and mechanical engagement")
    a, b = evidence["sides"]
    if (a, b) != tuple(ctx.body_of[p] for p in record["sides"]):
        raise ValueError("measured plate and command sides disagree")
    if a == b or not {a, b}.issubset(ctx.valid_bodies):
        raise ValueError("unverified or identical plate hosts")
    for host in (a, b):
        if host != ctx.base and ctx.bodies[host]["motion"] != "spin":
            raise ValueError("element requires fixed-axis hosts")
    brake = ctx.base in (a, b)
    if record["type"] != ("brake" if brake else "clutch"):
        raise ValueError("invalid clutch/brake assignment")
    if not brake and dist(yz(ctx.axes[a]), yz(ctx.axes[b])) > AXIS_TOL:
        raise ValueError("element hosts are not coaxial")
    return a, b


class Network:
    """Measured transmission component containing either terminal.

    Axes touching a rejected mesh are *not* silently detached. The entire
    connected train remains unresolved if an extra gear constraint could
    change its mobility. A failed clutch only affects states needing it.
    """

    def __init__(self, ctx):
        self.ctx = ctx
        self.base = ctx.base
        self.errors = []
        self.element_errors = {}
        self.mesh_errors = {}
        self.meshes = {}
        self.sides = {}
        self.radial_parents = defaultdict(set)
        self.supports = {}
        self.gear_bodies = set()
        self.followers = {}
        self.input = ctx.body_of.get(ctx.inputs.get("input"))
        self.output = ctx.body_of.get(ctx.inputs.get("output"))
        self.elements()
        self.active, candidates = self.component()
        self.check_bodies()
        self.check_meshes(candidates)
        self.check_followers()
        self.space = Space(sorted(self.active), self.base)
        if not self.errors:
            for m in self.meshes.values():
                self.space.add(m.relation)

    def elements(self):
        ctx = self.ctx
        seen = defaultdict(set)
        actuators = set()
        for name, record in sorted(ctx.elements.items()):
            try:
                # An independently actuated physical pack counts once even
                # if its index is repeated or its declared type is wrong.
                if ctx.element_data.get(name, {}).get("ok"):
                    actuators.add(record["piston"])
                pair = measured_element(ctx, name)
                exclusive = [record["piston"], record["backplate"], record["ring"]]
                for field in ("plates", "springs", "seals"):
                    exclusive.extend(record[field])
                if len(set(exclusive)) != len(exclusive):
                    raise ValueError("repeated physical pack part")
                for part in exclusive:
                    seen[part].add(name)
                self.sides[name] = pair
            except BAD_DATA as exc:
                self.element_errors[name] = str(exc)
        for owners in seen.values():
            if len(owners) > 1:
                for name in sorted(owners):
                    self.sides.pop(name, None)
                    self.element_errors[name] = "shared actuator or plate pack"
        self.element_count = len(actuators)
        if self.element_count > MAX_ELEMENTS:
            self.errors.append(f"more than {MAX_ELEMENTS} independent physical packs")

    def component(self):
        ctx = self.ctx
        links = defaultdict(set)
        meshes = {}

        def connect(series):
            names = set(series) - {self.base, None}
            for name in names:
                links[name].update(names)
            return names

        for jid, joint in sorted(ctx.joints.items()):
            if joint.get("type") == "mesh":
                parts = [*joint["parts"], joint.get("carrier")]
                meshes[jid] = connect(ctx.body_of.get(k) for k in parts)
        for pair in self.sides.values():
            connect(pair)
        # A declared carrier is a constraint to verify, not a connection.
        # Its physical supports and possible tooth contacts establish reachability.
        for sid, data in sorted(ctx.support_data.items()):
            if not data.get("ok"):
                continue
            body, other = data["body"], data["other"]
            connect((body, other))
            self.supports[sid] = (body, other)
            if data.get("radial"):
                self.radial_parents[body].add(other)
        unresolved = [
            connect(ctx.body_of.get(p) for p in pair)
            for pair in getattr(ctx, "unresolved_meshes", ())
        ]
        active = {self.input, self.output} - {self.base, None}
        stack = list(active)
        while stack:
            new = links[stack.pop()] - active
            active.update(new)
            stack.extend(new)
        if any(active & pair for pair in unresolved):
            self.errors.append("unverified potential mating teeth in the transmission")
        for name, pair in list(self.sides.items()):
            if not active.intersection(pair):
                self.element_errors[name] = "element isolated from input and output"
                del self.sides[name]
        return active, [k for k, names in meshes.items() if names & active]

    def check_bodies(self):
        ctx = self.ctx
        if self.base is None or self.base not in ctx.valid_bodies:
            self.errors.append("no verified housing")
        for label, terminal in (("input", self.input), ("output", self.output)):
            try:
                if terminal not in self.active or ctx.bodies[terminal]["motion"] != "spin":
                    raise ValueError("no spinning shaft")
                if dist(yz(ctx.axes[terminal]), (0, 0)) > AXIS_TOL:
                    raise ValueError("shaft off the common axis")
                self.check_terminal(label, terminal)
            except BAD_DATA as exc:
                self.errors.append(f"{label}: {exc}")
        for body in sorted(self.active):
            try:
                if body not in ctx.valid_bodies:
                    raise ValueError("unverified rigid group or supports")
                point = yz(ctx.axes[body])
                motion = ctx.bodies[body]["motion"]
                if motion == "carried":
                    parent = ctx.bodies[body]["parent"]
                    if (
                        parent not in self.active
                        or ctx.bodies[parent]["motion"] != "spin"
                        or self.radial_parents[body] != {parent}
                        or dist(point, yz(ctx.axes[parent])) <= AXIS_TOL
                    ):
                        raise ValueError("carried shaft lacks its measured carrier")
                elif motion != "spin":
                    raise ValueError("not an independent rotating shaft")
            except BAD_DATA as exc:
                self.errors.append(f"{body}: {exc}")

    def check_terminal(self, label, terminal):
        """A physical external spline cannot be relabelled to obtain a ratio.

        The interface checker rates the tooth profile and external extension.
        A local transmission with no outside hardware remains diagnosable, but
        a contradictory external shaft on another body may never be ignored.
        """
        ctx = self.ctx
        key = "IN-SPLINE" if label == "input" else "OUT-SPLINE"
        nominal = getattr(ctx, "interface", {}).get("shaft_profiles", {}).get(key)
        if not nominal:
            return
        lo, hi = nominal["x_mm"]
        for rim in ctx.rim_data.values():
            if not rim.get("ok") or rim["kind"] != "spline" or rim["side"] != "external":
                continue
            x0, x1 = rim["x_mm"]
            if min(x1, hi) <= max(x0, lo) or dist(yz(rim["center"]), (0, 0)) > 0.02:
                continue
            if ctx.body_of.get(rim["part"]) != terminal:
                raise ValueError(f"indexed shaft differs from measured {key} host")

    def check_meshes(self, candidates):
        ctx = self.ctx
        seen = set()
        for jid in candidates:
            try:
                mesh = measured_mesh(ctx, jid)
                pair = frozenset(mesh.rims)
                if pair in seen:
                    self.mesh_errors[jid] = "duplicate pair of physical gear bands"
                    continue
                seen.add(pair)
                self.meshes[jid] = mesh
                self.gear_bodies.update(set(mesh.bodies) - {self.base})
            except BAD_DATA as exc:
                self.mesh_errors[jid] = str(exc)
                self.errors.append(f"{jid}: unverified gear constraint ({exc})")

    def check_followers(self):
        ctx = self.ctx
        for name in self.sides:
            data = ctx.element_data[name]
            # The pack verifier supplies a physical seat/anti-rotation
            # witness for each of these moving parts.
            for part in data.get("travel_mm", {}):
                body = ctx.body_of.get(part)
                row = ctx.bodies.get(body, {})
                if row.get("motion") in ("slide", "spin_slide"):
                    parent = row.get("parent")
                    if parent in self.sides[name]:
                        self.followers[body] = parent
        for body, row in ctx.bodies.items():
            if row.get("motion") in ("slide", "spin_slide") and body in ctx.valid_bodies:
                if row.get("parent") in self.active | {self.base}:
                    self.followers[body] = row["parent"]
        parking = set(ctx.park.get("bodies", ()))
        # A separately supported pawl with measured output clearance at
        # every phase stays in its released pose during a steady drive.
        # It need not lose this local evidence when a different actuator
        # fails. An arbitrary disconnected body is never assigned zero rpm.
        clearance = ctx.park.get("clearance_mm")
        if isinstance(clearance, (int, float)) and clearance >= 1.5:
            indexed = getattr(ctx, "parking", {}).get("members", ())
            if isinstance(indexed, list) and all(isinstance(x, str) for x in indexed):
                for contact in ctx.park.get("contacts", {}).values():
                    if not contact.get("lock") or contact.get("width_mm", 0) <= 0:
                        continue
                    pair = [ctx.body_of.get(p) for p in contact["parts"]]
                    if self.output not in pair:
                        continue
                    for body in pair:
                        row = ctx.bodies.get(body, {})
                        if (row.get("motion") == "spin"
                                and self.radial_parents[body] == {self.base}
                                and set(row["parts"]) <= set(indexed)):
                            parking.add(body)
        for body in sorted(parking):
            if body in ctx.valid_bodies and body not in self.active:
                self.followers[body] = self.base

    def extend(self, speeds):
        return {**speeds, **{k: speeds[v] for k, v in self.followers.items()}}

    def state_space(self, engaged, *, park=False):
        result = self.space.branch()
        for name in sorted(engaged):
            a, b = self.sides[name]
            result.add(Relation(name, ((a, 1), (b, -1))))
        if park:
            result.add(Relation("", ((self.output, 1),)))
        return result
