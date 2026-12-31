"""State, neutral, shift and parking paths in the assembled world frame.

The independent parameters are a drive fraction t, pressure progress u and
one slack coordinate per floating plate in a pair. For parking t is the
segment coordinate and pressure is constant. All angular increments are
absolute, never relative to the carrier. Dimensions are mm and rad.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from fractions import Fraction
import math

import numpy as np

from common.model import direction

X = (1., 0., 0.)
ZERO = (0, 0)
TURN = Fraction(math.tau)
REST = (0., 0., 0., 0.)
SPRINGS = {"parking_spring", "return_spring"}
EPS = 1e-9


def lerp(ab, t):
    return ab[0] + (ab[1] - ab[0]) * t


def blend(q, u, v):
    a, b, c, d = q
    return (a + v * (b-a)) * (1-u) + (c + v * (d-c)) * u


def axis_yz(ctx, body):
    x, y, z = map(float, ctx.axes[body])
    if not math.isfinite(x+y+z):
        raise ValueError("nonfinite measured axis")
    return y, z


def _pair(v):
    a, b = map(float, v)
    if not math.isfinite(a+b):
        raise ValueError("nonfinite trajectory")
    return a, b


@dataclass(frozen=True, slots=True)
class Track:
    center: tuple = ZERO  # YZ pivot in the assembly
    angle: tuple = ZERO   # absolute rotation at t=0 and 1
    parent: tuple = ZERO  # YZ center of the carrier's axis
    orbit: tuple = ZERO   # rotation of the carrier
    axis: tuple = X       # translation unit, expressed in world coordinates
    # Corner values, first u=0, then u=1. Each adjacent pair is the
    # permissible range of float at that pressure, in stack order.
    move: tuple = REST
    # Spring end 1 moves independently. Compression acts ONLY along axis.
    end: tuple | None = None
    anchor: tuple | None = None
    length: float = 0.
    stack: str | None = None
    rank: int = -1
    err_angle: float = 0.
    err_orbit: float = 0.
    err_move: float = 0.
    sweep: Track | None = None  # actual travel across a point-sampled nonlinear stroke

    @property
    def floating(self):
        return self.rank >= 0 and (self.move[0] != self.move[1] or self.move[2] != self.move[3])

    @property
    def uncertain(self):
        return max(self.err_angle, self.err_orbit, self.err_move) > 0

    @property
    def has_rotation(self):
        return self.angle != ZERO or self.orbit != ZERO or self.err_angle or self.err_orbit

    @property
    def has_motion(self):
        return self.has_rotation or self.move != REST or self.err_move or self.end not in (None, REST)

    @property
    def transverse(self):
        return abs(self.axis[0]) <= 1e-10

    def matrix(self, t, u, v=0.):
        """Assembly-world displacement. A spring gets an axial affine map."""
        m = np.eye(4)
        if self.has_rotation:
            a = lerp(self.angle, t)
            c, s = math.cos(a), math.sin(a)
            m[1:3, 1:3] = ((c, -s), (s, c))
            y, z = self.center
            cy, cz = y, z
            if self.orbit != ZERO:
                b = lerp(self.orbit, t)
                cb, sb = math.cos(b), math.sin(b)
                py, pz = self.parent
                cy = py + (y-py)*cb - (z-pz)*sb
                cz = pz + (y-py)*sb + (z-pz)*cb
            m[1, 3] = cy - c*y + s*z
            m[2, 3] = cz - s*y - c*z
        h = t if self.transverse else u
        shift = blend(self.move, h, v)
        if self.end is not None:
            ext = blend(self.end, h, v) - shift
            if self.length + ext <= 0:
                raise ValueError("nonpositive spring seat distance")
            if ext:
                e = np.asarray(self.axis)
                # Shift the first end by 'shift', the second by 'shift + ext'.
                strain = (ext / self.length) * np.outer(e, e)
                m[:3, 3] -= strain @ self.anchor
                m[:3, :3] += strain
        if shift:
            m[:3, 3] += shift * np.asarray(self.axis)
        return m

    def fixed_slack(self, v):
        a, b, c, d = self.move
        x, y = lerp((a, b), v), lerp((c, d), v)
        return replace(self, move=(x, x, y, y))

    def normalized(self):
        """Drop unused pivots. A planet rigidly following a carrier is one spin."""
        if self.orbit == ZERO and not self.err_orbit:
            return replace(self, parent=ZERO,
                           center=self.center if self.angle != ZERO or self.err_angle else ZERO)
        if self.angle == self.orbit and not self.err_orbit and not self.err_angle:
            return replace(self, center=self.parent, parent=ZERO, orbit=ZERO).normalized()
        return self


def ordered(a, b):
    """Exact feasible relative float interval, without crossing adjacent plates.

    Write a plate offset as d_i - s*r_i, where d_i is its pressed travel,
    0 <= r_i <= 1-u and r_i is non-increasing in the order of the stack.
    All relative offsets of two plates are obtained by setting the downstream
    plate to its most advanced position. This also handles reversed X stacks.
    """
    if a.stack and a.stack == b.stack and a.floating and b.floating:
        if a.rank < b.rank:
            return a, b.fixed_slack(1.)
        return a.fixed_slack(1.), b
    return a, b


@dataclass
class Stage:
    key: str
    phase: str
    state: str | None = None
    edge: str | None = None
    angles: dict = field(default_factory=dict)
    pressure: dict = field(default_factory=dict)
    parking: dict = field(default_factory=dict)
    error: dict = field(default_factory=dict)
    solved: bool = True
    reason: str = ""
    span: float = 0.
    require_speed: bool = False
    sweep: Stage | None = None

    def tags(self):
        tags = dict(phase=self.phase)
        if self.state:
            tags["state"] = self.state
        if self.edge:
            tags["edge"] = self.edge
        return tags


def _solution(ctx, state, *, second=False):
    record = ctx.states[state]
    if not record.get("solved"):
        raise ValueError("drive increments are not uniquely determined")
    if state == "P" and (not ctx.park.get("locked") or not ctx.states.get("N", {}).get("ok")
                         or set(record["engaged"]) != set(ctx.states["N"]["engaged"])):
        raise ValueError("P requires verified locking and the N command")
    stem = "_out" if second else ""
    speed = record["speed"+stem]
    span = float(record["span"+stem])
    if not isinstance(speed, dict) or not speed or not math.isfinite(span) or span <= 0:
        raise ValueError("missing drive rates or angular interval")
    # Independent check that the supplied angular range covers every pair.
    numbers = sorted(set([0.] + [float(v) for v in speed.values()]))
    if not all(math.isfinite(v) for v in numbers):
        raise ValueError("nonfinite body rate")
    delta = min((y-x for x, y in zip(numbers, numbers[1:])), default=1.)
    if delta * span < math.tau - 1e-8:
        # Rationally computed spans may lose a few ulps after speed conversion.
        if (delta + 4*math.ulp(max(map(abs, numbers)))) * span < math.tau - EPS:
            raise ValueError("rotation interval omits a relative revolution")
    return speed, span


def _cmd(ctx, state):
    record = ctx.states[state]
    if record.get("command_ok") is False:
        raise ValueError("invalid state or unverified engagement command")
    return {k: (1., 1.) for k in record["engaged"]}


def _park(ctx, start, end, err=None):
    """Extend output lock motion through the neutral solution at zero input."""
    out = ctx.body_of[ctx.inputs["output"]]
    rate, _ = _solution(ctx, "N", second=True)
    positions, motion, errors = {}, {}, {}
    if not isinstance(start, dict) or not isinstance(end, dict):
        raise ValueError("no locked parking pose")
    lo, hi = _pair((start.get(out, 0.), end.get(out, 0.)))
    errors.update({k: abs(float(v)) for k, v in (err or {}).items()})
    for bid, val in rate.items():
        motion[bid] = _pair((lo * val, hi * val))
        if bid != out and errors.get(out) and val:
            errors[bid] = max(errors.get(bid, 0.), abs(val)*errors[out])
    bodies = set(ctx.body_of[k] for k in ctx.parking.get("members", ())
                 if k in ctx.body_of) - {ctx.base, out}
    for bid in bodies:
        value = _pair((start[bid], end[bid]))
        if ctx.bodies[bid]["motion"] == "park_slide":
            positions[bid] = value
        elif ctx.bodies[bid]["motion"] == "spin":
            motion[bid] = value
        else:
            raise ValueError("unsupported moving parking body")
    if not all(math.isfinite(e) for e in errors.values()):
        raise ValueError("invalid parking interval")
    return motion, positions, errors


def drive(ctx, state, *, output=False, interval=None, pressure=None, parking=None, check=True):
    """Construct the two poses delimiting a steady phase, or a requested point."""
    if output and state != "N":
        raise ValueError("only N has an independent output drive")
    stage = Stage(state + ("/output" if output else "/steady"),
                  "output" if output else "steady", state=state, require_speed=True)
    if check:
        speed, span = _solution(ctx, state, second=output)
    else:
        speed = ctx.states[state]["speed_out" if output else "speed"]
        span = float(interval[1])
    a, b = _pair(interval if interval is not None else (0., span))
    stage.span = b-a
    stage.pressure = _cmd(ctx, state) if pressure is None else pressure
    if state == "P" or parking is not None:
        p = ctx.park.get("pose", ctx.park.get("P")) if parking is None else parking
        stage.angles, stage.parking, stage.error = _park(ctx, p, p)
    # A full drive is given by tooth counts. Keep a common unit of radians
    # so carrier subtraction and period tests use exact ratios. Explicit
    # subintervals and nonzero lock offsets retain their measured phases.
    turns = getattr(ctx, "drive_turns", {}).get((state, output), {})
    for bid, val in speed.items():
        lo, hi = stage.angles.get(bid, ZERO)
        if interval is None and lo == hi == 0 and bid in turns:
            stage.angles[bid] = (0, turns[bid] * TURN)
        else:
            stage.angles[bid] = _pair((lo + a*val, hi + b*val))
    return stage


def engage(ctx, state):
    cmd = _cmd(ctx, "N" if state == "P" else state)
    return Stage(state + "/engage", "engage", state=state, pressure={k: (0., 1.) for k in cmd})


def change(ctx, edge, phase):
    record = ctx.edges[edge]
    if not record.get("exchange") or not record.get("endpoints_ok"):
        raise ValueError("missing two drive solutions or a single engagement exchange")
    base = drive(ctx, str(record["high"]))
    added, removed = record["on"], record["off"]
    common = set(record["common"])
    if (not added or not removed or set(base.pressure) != common | {removed}
            or set(_cmd(ctx, str(record["low"]))) != common | {added}):
        raise ValueError("measured exchange does not match endpoint commands")
    # Cartesian product of the entire high-ratio phase and independent
    # one-at-a-time plate travel. Reverse shift visits the very same set.
    base.pressure[added] = (0., 1.) if phase == "apply" else (1., 1.)
    if phase == "release":
        base.pressure[removed] = (1., 0.)
    base.key, base.phase = "edge/" + edge + "/" + phase, phase
    base.state, base.edge = None, edge
    return base


def parking_path(ctx, index, row):
    stage = Stage("P/parking/" + str(index), "parking", state="P", require_speed=True)
    stage.pressure = _cmd(ctx, "N")
    if not row.get("linear") and "err" not in row:
        raise ValueError("missing enclosure of nonlinear parking segment")
    stage.angles, stage.parking, stage.error = _park(ctx, row["a"], row["b"], row.get("err"))
    if "sweep" in row:
        angles, parking, error = _park(ctx, *row["sweep"])
        stage.sweep = replace(stage, angles=angles, parking=parking, error=error)
    return stage


def _body(ctx, stage, bid):
    obj = ctx.bodies[bid]
    motion = obj["motion"]
    if motion == "base":
        return Track()
    if motion == "park_slide":
        q, r = stage.parking.get(bid, ZERO)
        if q == r == 0. and bid not in stage.error:
            return Track()
        axis = direction(ctx.guides[bid])
        if abs(axis[0]) > 1e-10:
            raise ValueError("parking guide not resolved in YZ")
        return Track(axis=tuple(axis), move=(q, q, r, r),
                     err_move=stage.error.get(bid, 0.))
    if motion in ("slide", "spin_slide"):
        host = obj["parent"]
        angle = stage.angles.get(host, ZERO)
        if stage.angles.get(bid, angle) != angle:
            raise ValueError("plate or piston rotation differs from host")
        if motion == "slide":
            if angle != ZERO:
                raise ValueError("fixed slide has angular motion")
            return Track()
        bid = host
    if stage.require_speed and bid not in stage.angles:
        raise ValueError("no solved speed for body " + bid)
    center = axis_yz(ctx, bid)
    track = Track(center, stage.angles.get(bid, ZERO), err_angle=stage.error.get(bid, 0.))
    if motion == "carried":
        parent = obj["parent"]
        if stage.require_speed and parent not in stage.angles:
            raise ValueError("missing carrier rate")
        track = replace(track, parent=axis_yz(ctx, parent), orbit=stage.angles.get(parent, ZERO),
                        err_orbit=stage.error.get(parent, 0.))
    return track.normalized()


def _axial(ctx, stage, nominal, problems):
    """Resolved axial displacement by body, including hardware on moving seats."""
    result = {}
    for name, record in ctx.elements.items():
        data = ctx.element_data.get(name, {})
        plates = record.get("plates", ())
        try:
            p, q = _pair(stage.pressure.get(name, ZERO))
            if not (0 <= min(p, q) <= max(p, q) <= 1):
                raise ValueError("invalid engagement progress")
            if not data.get("ok") and not nominal:
                raise ValueError("working stroke is not physically verified")
            axis = direction(data["direction"])
            if math.hypot(*axis[1:]) > 1e-10:
                raise ValueError("stroke direction is not axial")
            sign = 1. if axis[0] > 0 else -1.
            stroke = float(data["stroke_mm"])
            if not math.isfinite(stroke) or stroke <= 0:
                raise ValueError("invalid stroke")
            travel = data["travel_mm"]
            if any(n not in travel for n in (record["piston"], *plates)):
                raise ValueError("incomplete measured displacement table")
            for part, d in travel.items():
                bid = ctx.body_of[part]
                if ctx.bodies[bid]["motion"] not in ("spin_slide", "slide"):
                    if abs(d) > EPS:
                        raise ValueError("non-sliding part has axial travel")
                    continue
                d = float(d)
                if not math.isfinite(d):
                    raise ValueError("nonfinite stroke")
                rank = plates.index(part) if part in plates else -1
                if nominal or rank < 0:
                    moves = tuple(sign*d*h for h in (p, p, q, q))
                else:
                    # The displacement is forced to d when pressed. Released
                    # play can be apportioned to any gap, including the ends.
                    lo, hi = sorted(map(float, data["floats"][part]))
                    expected = sorted((sign*(d-stroke), sign*d))
                    if max(abs(lo-expected[0]), abs(hi-expected[1])) > EPS:
                        raise ValueError("inconsistent full plate play")
                    moves = (sign*(d-(1-p)*stroke), sign*d, sign*(d-(1-q)*stroke), sign*d)
                value = (moves, name, rank)
                if bid in result and result[bid] != value:
                    # A piece of hardware shares its host displacement.
                    x, owner, old_rank = result[bid]
                    if owner != name or x != moves:
                        raise ValueError("conflicting axial body displacements")
                    value = (moves, name, max(rank, old_rank))
                result[bid] = value
        except Exception as exc:
            if stage.pressure.get(name, ZERO) != ZERO or not nominal:
                for n in (record.get("piston"), *plates, *record.get("springs", ())):
                    if n in ctx.parts:
                        problems[n] = str(exc)
    return result


def _parallel(track, axis):
    if track.move == REST and not track.err_move:
        return REST
    if math.dist(track.axis, axis) < 1e-12:
        return track.move
    if math.dist(track.axis, tuple(-v for v in axis)) < 1e-12:
        return tuple(-v for v in track.move)
    raise ValueError("spring seat departs from straight guide")


def _spring(ctx, n, tracks):
    data = ctx.spring_data[n]
    if not data.get("ok"):
        raise ValueError("unverified spring seats or locator")
    a, b = (tracks[p] for p in data["parts"])
    axis = tuple(direction(data["axis"]))
    if (a.angle, a.orbit, a.center, a.parent) != (b.angle, b.orbit, b.center, b.parent):
        raise ValueError("spring seats have different rotations")
    if a.has_rotation and math.hypot(*axis[1:]) > 1e-12:
        raise ValueError("spring rotation is not coaxial")
    if a.floating or b.floating:
        raise ValueError("unconstrained seat displacement")
    start, finish = _parallel(a, axis), _parallel(b, axis)
    origin, length = tuple(data["origin"]), float(data["length"])
    if not length > 0 or not math.isfinite(length):
        raise ValueError("unknown installed spring length")
    track = replace(a, axis=axis, move=start, end=finish, anchor=origin, length=length,
                    err_move=max(a.err_move, b.err_move), stack=None, rank=-1)
    lengths = [length + y - x for x, y in zip(start, finish)]
    err = a.err_move + b.err_move
    low, high = min(lengths)-err, max(lengths)+err
    # The overlap of two affine intervals is concave in their endpoints.
    # Its minimum over the full path is attained at a corner. A verified
    # locator must support the spring for the entire stroke.
    overlaps = []
    for loc in data["locators"]:
        host = tracks[loc["host"]]
        delta = _parallel(host, axis)
        # Uncertainty common to a rigidly shared seat cancels.
        same_a = ctx.body_of[loc["host"]] == ctx.body_of[data["parts"][0]]
        same_b = ctx.body_of[loc["host"]] == ctx.body_of[data["parts"][1]]
        ea = 0. if same_a else a.err_move+host.err_move
        eb = 0. if same_b else b.err_move+host.err_move
        overlaps.append(min(min(loc["hi"]-loc["lo"], low,
                                loc["hi"]+h-x-ea, length+y-loc["lo"]-h-eb)
                            for h, x, y in zip(delta, start, finish)))
    valid = (low >= data["solid"]-EPS and high <= data["free"]+EPS
             and max(overlaps, default=0.) >= 1.-EPS)
    row = dict(ok=valid, parts=[n, *data["parts"]], value=low, min_value=data["solid"],
               length_max_mm=high, max_value=data["free"],
               locator_mm=max(overlaps, default=0.),
               force_N=[data["k"]*(data["free"]-v) for v in (high, low)])
    if not valid:
        row.update(reason="spring height, seat or locating overlap outside limits",
                   unresolved=err > 0)
    return track, row


def _attachments(ctx):
    """Only verified, physically seated hardware is a measured follower."""
    witnessed = set()
    fixed = {m.measures.get("id") for m in ctx.reg.checked if m.rigid}
    for jid in ctx.valid_joints:
        row = ctx.joints.get(jid)
        if not row:
            continue
        unit, host = row["parts"]
        if row["type"] == "fixed":
            witnessed.update(n for n in row.get("hardware", ())
                             if ctx.body_of.get(n) == ctx.body_of.get(unit))
        if ctx.body_of.get(unit) != ctx.body_of.get(host):
            continue
        if row["type"] == "bearing":
            side = "minus" if ctx.parts[unit].standard.get("type") == "TN" else "outer"
            if row.get("side") == side:
                witnessed.add(unit)
        if row["type"] == "seat" and jid in fixed:
            witnessed.add(unit)
    return witnessed


def tracks_for(ctx, stage, *, nominal=False):
    """Return individually solvable tracks, missing evidence and spring tests."""
    tracks, problems, springs = {}, {}, {}
    initial = stage.phase == "initial"
    axial = {} if initial else _axial(ctx, stage, nominal, problems)
    attached = set() if initial or nominal else _attachments(ctx)
    by_body = {}
    for n, part in ctx.parts.items():
        if part.role in SPRINGS:
            continue
        if initial:
            tracks[n] = Track()
            continue
        try:
            bid = ctx.body_of[n]
            if (not nominal and part.standard and n not in attached
                    and part.role not in ("stator", "rotor", "steel_plate", "friction_plate")):
                raise ValueError("no verified standard part host")
            if not nominal and bid not in ctx.valid_bodies:
                raise ValueError("body support or rigid group unverified")
            if bid not in by_body:
                tr = _body(ctx, stage, bid)
                if bid in axial:
                    move, name, rank = axial[bid]
                    tr = replace(tr, move=move, stack=name, rank=rank)
                elif ctx.bodies[bid]["motion"] in ("slide", "spin_slide"):
                    raise ValueError("slide has no measured stroke")
                by_body[bid] = tr
            tracks[n] = by_body[bid]
        except Exception as exc:
            problems[n] = str(exc)
    for n, part in ctx.parts.items():
        if part.role not in SPRINGS:
            continue
        try:
            tracks[n], springs[n] = _spring(ctx, n, tracks)
            if not springs[n]["ok"]:
                problems[n] = springs[n]["reason"]
        except Exception as exc:
            problems[n] = str(exc)
            springs[n] = dict(ok=False, parts=[n], unresolved=True,
                              reason="cannot recover spring motion: " + str(exc))
    if stage.sweep is not None:
        # Measure only this reachable station. The reference track is used
        # solely to distinguish relative travel from a rigid displacement.
        spans, _, _ = tracks_for(ctx, stage.sweep, nominal=nominal)
        tracks = {n: replace(tr, sweep=spans[n]) if n in spans and tr != spans[n] else tr
                  for n, tr in tracks.items()}
    return tracks, problems, springs


def poses(ctx, state, theta, *, output=False, progress=1., parking=None):
    """World-to-world matrices for the verified displacement from assembly.

    theta is an absolute *increment* of the driven shaft in radians. A
    missing displacement raises ValueError to prevent displaying an invalid
    member as stationary. For a partially graded answer, tracks_for() exposes
    the independent displacements and their diagnostics.
    """
    state = str(state)
    if not (math.isfinite(theta) and 0. <= progress <= 1.):
        raise ValueError("invalid drive position")
    cmd = {k: (progress, progress) for k in ctx.states[state]["engaged"]}
    stage = drive(ctx, state, output=output, interval=(theta, theta),
                  pressure=cmd, parking=parking, check=False)
    tracks, problems, _ = tracks_for(ctx, stage, nominal=True)
    if problems:
        n = sorted(problems)[0]
        raise ValueError("unknown displacement for " + n + ": " + problems[n])
    return {n: tr.matrix(0., 0.) for n, tr in tracks.items()}

