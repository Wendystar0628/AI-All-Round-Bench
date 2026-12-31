"""Measured geometry, inertia and the shared bearing equilibrium.

Use Y+iZ for transverse forces and X in mm for locations.  Transverse
equilibrium is sum(F) = sum((x-x0) F) = 0.  The latter is exactly the pair
of bending equations after a 90 degree basis change.  Reactions are shared
columns even when their two hosts are moving on different axes.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from math import cos, isfinite, sin, tau
import numpy as np

from common.resolution import ROUND_OFF

from .body_frames import ROTATING, body_frame
from .kinematics_model import AXIS_TOL, measured_mesh
from .loads_phase import Wave, pressure_wave


BAD = (KeyError, TypeError, IndexError, ValueError, ArithmeticError, np.linalg.LinAlgError)
RPM = tau / 60
# Relative backward error for linear equilibrium and its transfer matrix.
# This tests the solve, not geometric accuracy or a load dead band.
SOLVE_RTOL = 1e-9


def finite(value):
    if isinstance(value, (bool, str)) or not isfinite(value):
        raise ValueError("实测量不是有限数值")
    return float(value)


def positive(value):
    value = finite(value)
    if value <= 0:
        raise ValueError("实测量必须为正")
    return value


def yz(point):
    _, y, z = point
    return complex(finite(y), finite(z))


def xyz(x, vector):
    return [float(x), float(vector.real), float(vector.imag)]


def turn(phi):
    return complex(cos(phi), sin(phi))


def error(exc):
    return f"缺少数据 {exc}" if isinstance(exc, KeyError) else str(exc)


def gamma(ctx, jid):
    coefficient = finite(ctx.kgamma[jid])
    if not 1.0 <= coefficient <= 1.20:
        raise ValueError("分载系数无效")
    return coefficient


def gear_stresses(force, width, teeth, radii, internal, roots):
    """Checks 3.2, with a factored Ft in N. Return MPa and isolate bad chords."""
    ft = abs(finite(force))
    width = positive(width)
    count = list(map(positive, teeth))
    diameter = 2 * min(map(positive, radii))
    u = max(count) / min(count)
    if internal and u <= 1:
        raise ValueError("内啮合齿数比无效")
    multiplier = (u + (-1 if internal else 1)) / u
    contact = 189.8 * 2.5 * (1.5 * ft * multiplier / width / diameter) ** 0.5
    bending = []
    for i in (0, 1):
        try:
            root = roots[i]
            chord = positive(root["s_mm"])
            h = positive(root["h_mm"])
            bending.append(finite(9 * ft * h / width / chord**2))
        except BAD:
            bending.append(None)
    return finite(contact), bending


def _flank(g, parts, spin, ft, carrier):
    """Boundary in follower displacement, determined by the follower torque.

    The driven gear receives a positive torque at its *lower* angular stop.
    Input/output and reverse ratios alone say nothing about local power flow.
    """
    if ft == 0:
        return 0.0, None, None, None
    sweeps = g.get("sweeps")
    if not sweeps:
        # Geometry modules may supply a single, constant measured normal.
        from math import radians, tan
        alpha = finite(g["alpha_deg"])
        if not 0 <= alpha < 90:
            raise ValueError("齿面法向不能提供切向分力")
        return tan(radians(alpha)), None, None, None
    signs = (1, -1 if any(g["internal"]) else 1)
    drivers = [side for side in (0, 1) if (spin[side] - carrier) * ft * signs[side] < 0]
    if not drivers:
        # Both wheels can be locked relative to the carrier with nonzero load.
        drivers = [0, 1]
    candidates = []
    for side in drivers:
        key = "lower" if ft * signs[1 - side] > 0 else "upper"
        rows = [s for s in sweeps if s["driver"] == parts[side]]
        if len(rows) != 1:
            raise ValueError("缺少主动轮受力边界")
        sweep = rows[0]
        angles = np.asarray(sweep[key + "_alpha_deg"], float)
        if (angles.shape != (int(sweep["samples"]),) or not len(angles)
                or len(angles) != 24 * int(g["teeth"][side])
                or not np.isfinite(angles).all() or np.min(angles) < 0 or np.max(angles) >= 90):
            raise ValueError("齿面法线测站不可解")
        offset, wave = pressure_wave(carrier, spin[side] - carrier, np.tan(np.radians(angles)))
        candidates.append((offset, wave, parts[side], key))
    return max(candidates, key=lambda item: item[0])


@dataclass
class MeshAction:
    jid: str
    parts: tuple
    bodies: tuple
    carrier: str
    point: complex
    x: float
    width: float
    vector: complex
    modulation: complex
    wave: Wave | None
    driver: str | None
    boundary: str | None
    coeff: float

    @classmethod
    def make(cls, ctx, jid, ft, speed):
        data = ctx.gear[jid]
        mesh = measured_mesh(ctx, jid)
        parts = tuple(ctx.joints[jid]["parts"])
        a, b = [complex(*point) for point in mesh.centers]
        x = sum(finite(pt[0]) for pt in data["centers"]) / 2
        width = positive(data["width_mm"])
        center_line = (b - a) / positive(abs(b - a))
        # For an internal second wheel the pitch point is on the far side
        # of the first wheel, away from the ring centre.
        arm = -center_line if mesh.internal[1] else center_line
        point = a + positive(data["radii_mm"][0]) * arm
        ft = finite(ft)
        spins = [finite(speed[body]) for body in mesh.bodies]
        pressure, wave, driver, boundary = _flank(
            data, parts, spins, ft, finite(speed[mesh.carrier])
        )
        radial = (1 if any(mesh.internal) else -1) * center_line * abs(ft)
        vector = 1j * arm * ft + radial * pressure
        return cls(jid, parts, mesh.bodies, mesh.carrier, point, x, width, vector,
                   radial, wave, driver, boundary, gamma(ctx, jid))


@dataclass
class Support:
    sid: str
    body: str
    other: str
    parts: tuple
    unit: str | None
    catalog: dict | None
    radial_points: tuple
    point_parts: tuple
    signs: tuple
    kind: str
    raw: dict

    @classmethod
    def make(cls, ctx, sid):
        data = ctx.support_data[sid]
        spec = ctx.supports[sid]
        if not data.get("ok"):
            raise ValueError("实体支承未证实")
        body, other = data["body"], data["other"]
        parts = tuple(data["parts"])
        if (body == other or body != spec["body"] or other != spec["other"]
                or len(parts) != 2 or tuple(ctx.body_of[p] for p in parts) != (body, other)):
            raise ValueError("支承受力双方不匹配")
        kind = data["kind"]
        if kind != spec["kind"]:
            raise ValueError("支承类别与实测不符")
        signs = tuple(sorted(set(data.get("axial", ()))))
        if not set(signs) <= {-1, 1}:
            raise ValueError("轴向受力方向无效")
        points = ()
        if data.get("radial"):
            points = tuple(tuple(map(finite, pt)) for pt in data["radial_points"])
            if (len(points) != 2 or any(len(p) != 3 for p in points)
                    or points[0][0] == points[1][0]):
                raise ValueError("未能实测两个支承作用点")
        if not points and not signs:
            raise ValueError("不存在有效承力方向")
        point_parts = []
        # An oil break can leave several measured seats on the same band.
        # Put each load on the instance which actually contains its station.
        for index, pt in enumerate(points):
            pair = parts
            if data.get("point_parts"):
                pair = tuple(data["point_parts"][index])
            elif kind == "journal" and len(spec.get("joints", ())) > 1:
                # joints_support owns the actual working intervals, including
                # oil breaks. A nominal axial span cannot recover a lost owner.
                raise ValueError("支承四分位点对应的实体对无法唯一确定")
            if len(pair) != 2 or tuple(ctx.body_of[p] for p in pair) != (body, other):
                raise ValueError("支承作用点实例归属不一致")
            point_parts.append(pair)
        unit = data.get("unit")
        catalog = None
        if kind == "catalog":
            if unit != spec["unit"]:
                raise ValueError("支承库件不唯一")
            catalog = ctx.library[ctx.standard[unit]]
            if catalog.get("type") not in ("BB", "NR", "TN", "BU", "TR"):
                raise ValueError("库件无轴承或衬套额定")
            if points and not catalog["static_radial_N"] or signs and not catalog["static_axial_N"]:
                raise ValueError("库件在此方向无额定能力")
            if len(signs) > 1 and catalog["type"] != "BB":
                raise ValueError("库件无法承担双向止推")
        elif kind not in ("journal", "thrust") or (kind == "journal") != bool(points) or unit:
            raise ValueError("滑动支承作用区无效")
        return cls(sid, body, other, parts, unit, catalog, points, tuple(point_parts),
                   signs, kind, data)

    def speed(self, rpm):
        return abs(finite(rpm[self.body]) - finite(rpm[self.other]))

    def owners(self):
        owners = dict.fromkeys((*self.parts, *(p for pair in self.point_parts for p in pair)))
        return list(owners) + ([self.unit] if self.unit else [])


def pin_groups(ctx):
    """Same physical pin for peak selection and bending, whether fixed or orbiting."""
    gears = {ctx.body_of.get(m["part"]) for m in getattr(ctx, "rim_data", {}).values()
             if m.get("ok") and m.get("kind") == "gear"}
    groups = defaultdict(list)
    for sid, row in sorted(ctx.support_data.items()):
        if not row.get("ok") or not row.get("radial") or row.get("body") not in gears:
            continue
        pin, other = row.get("journal"), row.get("other")
        if not pin or other is None or ctx.body_of.get(pin) != other or pin in ctx.standard:
            continue
        host = (0., 0., 0.) if other == ctx.base else ctx.axes.get(other)
        if host is None:
            continue
        axis = yz(row["origin"])
        if abs(axis - yz(host)) <= AXIS_TOL + ROUND_OFF:
            continue
        for origin, group in groups[pin]:
            if abs(axis - origin) <= AXIS_TOL + ROUND_OFF:
                group.append(sid)
                break
        else:
            groups[pin].append((axis, [sid]))
    for pin, axes in groups.items():
        for _, group in axes:
            yield pin, group


def _components(nodes, edges):
    graph = {node: set() for node in nodes}
    for a, b in edges:
        if a in nodes and b in nodes:
            graph[a].add(b)
            graph[b].add(a)
    todo = set(nodes)
    while todo:
        stack, seen = [min(todo)], set()
        while stack:
            item = stack.pop()
            if item in seen:
                continue
            seen.add(item)
            stack += list(graph[item] - seen)
        todo -= seen
        yield sorted(seen)


class Frame:
    """One radial connected component, cut at the fixed base to isolate errors."""

    def __init__(self, bodies, supports, base):
        self.bodies = tuple(bodies)
        self.supports = supports
        self.indices = {body: 2 * i for i, body in enumerate(bodies)}
        self.base = base
        self.points = [(s, pt[0]) for s in supports if s.body in self.indices
                       for pt in s.radial_points]
        self.map = {}
        self.mid = {}
        self.scale = {}
        for body in self.bodies:
            xs = [x for s, x in self.points if body in (s.body, s.other)]
            if len(xs) < 2 or max(xs) == min(xs):
                raise ValueError(f"{body} 缺少有效径向支点")
            self.mid[body] = (max(xs) + min(xs)) / 2
            self.scale[body] = max(xs) - min(xs)
        self.matrix = np.zeros((len(self.indices) * 2, len(self.points)))
        for col, (support, x) in enumerate(self.points):
            self.map.setdefault(support.sid, []).append(col)
            self.add(self.matrix[:, col], support.body, x, 1.0)
            self.add(self.matrix[:, col], support.other, x, -1.0)
        # The row scaling only conditions the exact equations. No support
        # weight or duplicate residual column enters the minimum force norm.
        eye = np.eye(len(self.indices) * 2)
        if len(self.points) == len(eye):
            inverse = self._tree_inverse(eye)
        else:
            inverse, _, rank, _ = np.linalg.lstsq(self.matrix, eye, rcond=None)
            if rank != len(eye):
                raise ValueError("径向支承链缺失独立受力方向")
        if not np.isfinite(inverse).all() or np.max(np.abs(self.matrix @ inverse - eye)) > SOLVE_RTOL:
            raise ValueError("径向支承链不能独立平衡横向力和弯矩")
        self.inverse = inverse

    def _tree_inverse(self, eye):
        """Exact support sparsity for one radial bearing per rotating body.

        Pass each subtree's force and first moment to its parent. This avoids
        contaminating uncoupled bearings with tiny dense SVD round-off terms
        at an unrelated wheel's much faster phase.
        """
        parent = {s.body:s for s in self.supports if s.radial_points}
        if set(parent) != set(self.bodies):
            raise ValueError("独立转动构件缺少径向支承")
        children = Counter(s.other for s in parent.values())
        ready = [b for b in self.bodies if not children[b]]
        rhs = eye.copy()
        inverse = np.zeros_like(eye)
        visited = 0
        while ready:
            b = ready.pop()
            visited += 1
            s = parent[b]
            i = self.indices[b]
            force, moment = rhs[i], rhs[i+1] * self.scale[b]
            lo, hi = self.map[s.sid]
            x0, x1 = self.points[lo][1], self.points[hi][1]
            inverse[hi] = (moment + (self.mid[b]-x0)*force) / (x1-x0)
            inverse[lo] = force - inverse[hi]
            p = s.other
            if p != self.base:
                j = self.indices[p]
                rhs[j] += force
                rhs[j+1] += (moment + (self.mid[b]-self.mid[p])*force) / self.scale[p]
                children[p] -= 1
                if not children[p]:
                    ready.append(p)
        if visited != len(self.bodies):
            raise ValueError("径向支承链不能循环定位")
        return inverse

    def add(self, target, body, x, value):
        if body in self.indices:
            i = self.indices[body]
            target[i] += value
            target[i + 1] += value * ((x - self.mid[body]) / self.scale[body])

    def solve(self, rhs):
        answer = -(self.inverse @ rhs)
        residual = self.matrix @ answer + rhs
        absolute = float(np.max(np.abs(residual), initial=0))
        scale = float(np.max(np.abs(rhs), initial=1))
        if not np.isfinite(answer).all() or not isfinite(absolute) or absolute > SOLVE_RTOL * scale:
            raise ValueError("支承平衡残差过大")
        return answer, absolute


def load_bodies(ctx):
    """Keep the entire drive and all independently mounted hardware.

    A detached, unlocated declaration cannot supply a load or a reaction.
    A real seat, even on an incomplete axis, still needs a load check.
    """
    active = getattr(ctx, "logic", {}).get("active")
    if active is None:
        return set(ctx.bodies)
    bodies = set(active).union(ctx.valid_bodies)
    for seat in ctx.support_data.values():
        if seat.get("ok"):
            bodies.update((seat["body"], seat["other"]))
    return bodies.intersection(ctx.bodies)


def load_supports(ctx):
    """Coverage includes missing measurements on installed rotating hosts."""
    if "active" not in getattr(ctx, "logic", {}):
        return set(ctx.supports)
    rotors = load_bodies(ctx) - {ctx.base}
    return {k for k, s in ctx.supports.items()
            if s.get("body") in rotors or s.get("other") in rotors}


class Layout:
    """Topology is read once from the certified supports and measured contacts."""

    def __init__(self, ctx):
        self.ctx = ctx
        self.bodies = {b for b in load_bodies(ctx) if ctx.bodies[b]["motion"] in ROTATING}
        self.support_ids = sorted(load_supports(ctx))
        self.supports = {}
        self.failures = {}
        self.body_errors = defaultdict(list)
        self.incomplete_mass = set()
        self.frames = []
        self.axes = {ctx.base: 0j}
        self.guides = {}
        self.parent = {}
        self.host = {}
        self.geared = set()
        self.meshes = []
        self.local = defaultdict(set)
        for bid, rec in ctx.bodies.items():
            self.host[bid] = rec.get("parent") if rec["motion"] in ("slide", "spin_slide") else bid
            try:
                if rec["motion"] == "park_slide" and bid in ctx.valid_bodies:
                    self.guides[bid] = yz(body_frame(ctx, bid).guide)
                if bid not in self.bodies:
                    continue
                if rec["motion"] == "carried":
                    self.parent[bid] = rec["parent"]
                self.axes[bid] = yz(body_frame(ctx, bid).shaft_origin)
            except BAD as exc:
                self.body_errors[bid].append(error(exc))
        units = Counter(ctx.supports[sid].get("unit") for sid in self.support_ids)
        for sid in self.support_ids:
            spec = ctx.supports[sid]
            try:
                support = Support.make(ctx, sid)
                if support.unit and units[support.unit] > 1:
                    raise ValueError("同一库件重复登记")
                if support.body not in self.bodies or support.other not in self.bodies | {ctx.base}:
                    raise ValueError("支承不在独立转动构件与其宿主之间")
                self.supports[sid] = support
            except BAD as exc:
                self.failures[sid] = error(exc)
                if spec.get("kind") != "thrust":
                    for b in (spec.get("body"), spec.get("other")):
                        if b in self.bodies:
                            self.body_errors[b].append(f"{sid} 的支承能力未证实")
        support_list = list(self.supports.values())
        edges = [(s.body, s.other) for s in support_list if s.radial_points]
        for group in _components(self.bodies, edges):
            supports = [s for s in support_list if s.body in group]
            try:
                self.frames.append(Frame(group, supports, ctx.base))
            except BAD as exc:
                for body in group:
                    self.body_errors[body].append(error(exc))
                for s in supports:
                    self.failures[s.sid] = error(exc)
        drive_meshes = getattr(ctx, "logic", {}).get("drive_meshes")
        for jid, j in sorted(ctx.joints.items()):
            if j["type"] == "mesh" and (drive_meshes is None or jid in drive_meshes):
                self.meshes.append(jid)
                if ctx.gear.get(jid, {}).get("ok") and jid in ctx.valid_joints:
                    self.geared.update(ctx.body_of.get(p) for p in j["parts"])
        self.pin_groups = list(pin_groups(ctx))
        self._branches()
        self._mass_hosts()

    def _mass_hosts(self):
        # Unresolved placement of a mounted standard part cannot be treated
        # as a massless body on the rotational axes it could belong to.
        ctx = self.ctx
        absent = set(ctx.parts) - set(ctx.body_of)
        if not absent:
            return
        for row in ctx.joints.values():
            parts = [*row["parts"], *row.get("hardware", ())]
            for missing in sorted(absent.intersection(parts)):
                for p in parts:
                    body = self.host_of(p)
                    if body in self.bodies:
                        self.incomplete_mass.add(body)
                        self.body_errors[body].append(f"{missing} 的质心随动归属未证实")

    def _branches(self):
        ctx = self.ctx
        branches = getattr(ctx, "branches", {})
        same = getattr(ctx, "share_group", {})

        def ends(meshes):
            return {ctx.body_of.get(p) for j in meshes for p in ctx.joints[j]["parts"]}

        for jid in self.meshes:
            if ctx.kgamma.get(jid, 1.0) <= 1.0:
                continue
            branch = set(branches.get(jid, (jid,)))
            peers = {k for j in same.get(jid, ()) if j != jid for k in branches.get(j, (j,))}
            exclusive = ends(branch) - ends(peers)
            if not peers:
                exclusive &= set(self.parent)
            for body in exclusive:
                self.local[body].update(branch)

    def host_of(self, part):
        return self.host.get(self.ctx.body_of.get(part))
