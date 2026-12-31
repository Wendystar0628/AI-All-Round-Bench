"""自行车障碍赛。裁判只使用未量化的物理步末记录。"""
from collections import deque
from math import fsum, isfinite, sqrt

from . import bmx
from .progress import LEVELS, TIMEOUTS, BMX_MARKS, BMX_WEIGHTS, speed_ratio
from .loads import Protected

LIMIT = TIMEOUTS["bmx"]
VERIFY = bmx.VERIFY_MS
COUNT = LEVELS["bmx"]
GATES = COUNT - 1
EPS = 1.e-9   # numerical tolerance for a point on a plane, in metres


def _start_pose(frame):
    x, y, z = frame["pelvis_b"]
    return (any(frame["latched"]) and -.15 <= x <= .95 and
            abs(y) <= .60 and .42 <= z <= 1.45)


def _distance(p, gate):
    c, n = gate["center"], gate["normal"]
    return (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1]


def _rim(p, axis, gate):
    # Support function of an inclined torus, measured along the finish normal.
    nx, ny, _ = gate["normal"]
    dot = nx * axis[0] + ny * axis[1]
    return _distance(p, gate) + .230 * sqrt(max(0., 1. - dot * dot)) + .025


def _crossing(p, q, gate):
    """A forward crossing of the finite gate. Reject a crossing past either edge."""
    old, new = _distance(p, gate), _distance(q, gate)
    if not old < -EPS <= new:
        return False
    u = min(1., -old / (new - old))
    x = p[0] + u * (q[0] - p[0]) - gate["center"][0]
    y = p[1] + u * (q[1] - p[1]) - gate["center"][1]
    nx, ny, _ = gate["normal"]
    return abs(y * nx - x * ny) <= gate["half_width"] + EPS


def _check_frame(f):
    front, rear = f["tyre_normal"]
    actual = [0.,0.]
    for wheel, kind, s, v, normal in f["patches"]:
        if (wheel not in (0,1) or kind != "road"
                or not all(map(isfinite,(s,v,normal))) or normal <= 0.):
            raise ValueError("invalid bicycle contact patch")
        actual[wheel] += normal
    if max(abs(actual[0]-front),abs(actual[1]-rear)) > 1e-7:
        raise ValueError("contact evidence and tyre load differ")
    if (len(f["solved_axles"]) != 2
            or any(len(p)!=3 or not all(map(isfinite,p)) for p in f["solved_axles"])):
        raise ValueError("invalid solved axle positions")
    if type(f.get("rider_contact")) is not bool:
        raise ValueError("无效的人车接触标记")
    for v in (f["com"], f["pelvis"], f["pelvis_b"],
              *f["axles"], *f["axes"]):
        if len(v) != 3 or not all(map(isfinite, v)):
            raise ValueError("小轮车位姿或接触力无效")
    for field in ("axles", "axes", "latched", "tyre_normal", "tyre_s"):
        if len(f[field]) != 2:
            raise ValueError("小轮车采样缺少车轮或锁踏")
    if any(abs(x*x + y*y + z*z - 1.) > 1.e-6 for x, y, z in f["axes"]):
        raise ValueError("小轮车轮轴方向无效")
    for n in (*f["tyre_normal"], f["other_normal"]):
        if not isfinite(n) or n < 0.:
            raise ValueError("小轮车法向载荷无效")
    for n, s in zip(f["tyre_normal"], f["tyre_s"]):
        if (s is None and n > 0.) or (s is not None and not isfinite(s)):
            raise ValueError("小轮车轮胎接地点无效")


class RouteJudge:
    """One race. Time zero is the last pre-start pose; one frame per ms thereafter."""

    def __init__(self, course):
        self.gates = course["gates"]
        if (len(self.gates) != COUNT or
                tuple(g["s"] for g in self.gates) != BMX_MARKS):
            raise ValueError("自行车障碍赛须使用 25 个公开计分断面")
        self.line = self.gates[-1]
        self.events = []
        self.t = -1
        self.entry = False
        self.reason = self.candidate_ms = None
        self.units = self.seen = self.confirmed = 0
        self.checkpoint_ms = [None] * COUNT
        self.actual_confirm_ms = [None] * COUNT
        self.checkpoint_speed = [0.] * COUNT
        self.support = 0
        self.balance = deque(maxlen=bmx.RIDE_WINDOW_MS)
        self.riding = True
        self.spans = []  # Disjoint station intervals on the latest forward pass.
        self.ridden_m = [None] * COUNT
        self.aborted_candidate_ms = None
        self.axle_s = [0., 0.]
        self.s = 0.
        self.rims = [float("-inf")] * 2
        self.buffer_ticks = 0
        self.buffer_ready = False

    @property
    def done(self):
        return self.reason is not None

    def status(self):
        return dict(progress_units=self.units, progress=self.units / COUNT,
                    confirmed_weight=sum(BMX_WEIGHTS[:self.units]),
                    progress_ms=self.checkpoint_ms[self.units - 1] if self.units else 0,
                    checkpoint_ms=self.checkpoint_ms.copy(),
                    checkpoint_speed=self.checkpoint_speed.copy(),
                    actual_confirm_ms=self.actual_confirm_ms.copy(),
                    candidate_ms=self.candidate_ms)

    def _event(self, kind, **fields):
        self.events.append(dict(type=kind, seq=len(self.events), t_ms=self.t,
                                progress_units=self.units, **fields))

    def _stop(self, reason):
        self.reason = reason
        self._event("end", reason=reason)

    def _award(self, start, end, timestamp, actual):
        """Award the 0-based half-open range. Only verified finish may redate gates."""
        for i in range(start, end):
            self.checkpoint_ms[i] = timestamp
            self.actual_confirm_ms[i] = actual
            self.checkpoint_speed[i] = float(speed_ratio("bmx", i+1, timestamp))
        self.units = end

    def _confirm(self):
        if self.seen <= self.confirmed:
            return
        self.confirmed = self.seen
        first = self.units + 1
        self._award(self.units, self.confirmed, self.t, self.t)
        self._event("progress", first=first, last=self.confirmed)

    def _travel(self, old_s, linked, tyre, other):
        # A touch is never a stop. Compare impulses only to distinguish riding
        # from walking with the bike. Preserve the take-off state during flight.
        self.balance.append((tyre if linked else -tyre) - other)
        if tyre + other > 0.:
            self.riding = fsum(self.balance) > 0.
        a, b = max(0., old_s), max(0., self.s)
        if b < a:
            # Going back unrolls the latest traversal, never a confirmed award.
            while self.spans and self.spans[-1][0] >= b:
                self.spans.pop()
            if self.spans:
                self.spans[-1][1] = min(self.spans[-1][1], b)
        elif b > a and self.riding:
            if self.spans and self.spans[-1][1] == a:
                self.spans[-1][1] = b
            else:
                self.spans.append([a, b])

    def _qualifies(self, i):
        a, b = BMX_MARKS[i-1] if i else 0., BMX_MARKS[i]
        ridden = fsum(max(0., min(v,b)-max(u,a)) for u,v in self.spans)
        if ridden + EPS < bmx.RIDE_FRACTION * (b-a):
            self._event("miss", gate=i+1, reason="riding_distance", ridden_m=ridden)
            return False
        self.ridden_m[i] = ridden
        return True

    def _cancel(self, why):
        old = self.candidate_ms
        self._event("candidate_cancelled", candidate_ms=old, reason=why)
        self.candidate_ms = None
        self.buffer_ready = False
        self.buffer_ticks = 0
        self.ridden_m[-1] = None
        # A post-deadline withdrawal closes the extension immediately.
        if self.t > LIMIT:
            self.aborted_candidate_ms = old

    def _course(self, f):
        for i, q in enumerate(f["axles"]):
            self.axle_s[i] = bmx.locate(q[0], q[1], self.axle_s[i])[0]
        old_axles, self.axles = self.axles, f["axles"]
        old_s, p = self.s, self.com
        self.com = f["com"]
        self.s = bmx.locate(self.com[0], self.com[1], old_s)[0]
        if not all(map(isfinite, (*self.axle_s, self.s))):
            raise ValueError("小轮车赛道投影无效")
        loads = f["tyre_normal"]
        together = any(f["latched"]) or f["rider_contact"]
        self._travel(old_s, together, sum(loads), f["other_normal"])
        self.support = self.support + 1 if together and sum(loads) >= bmx.SUPPORT_N else 0
        supported = self.support >= bmx.SUPPORT_MS

        while self.seen > self.confirmed and self.s < self.gates[self.seen-1]["s"] - EPS:
            self.seen -= 1
            self.ridden_m[self.seen] = None
        while self.seen < GATES:
            g = self.gates[self.seen]
            if not old_s < g["s"] - EPS <= self.s:
                break
            if not _crossing(p, self.com, g):
                self._event("miss", gate=self.seen+1, reason="width")
                break
            if not self._qualifies(self.seen):
                break
            self.seen += 1
        if supported and self.t <= LIMIT:
            self._confirm()

        # Only a forward pass through the finite finish on the last straight
        # starts verification. Moving back re-arms it with a fresh clock.
        old = self.rims
        self.rims = [_rim(q, a, self.line) if s >= BMX_MARKS[-2] - EPS else float("-inf")
                     for q, a, s in zip(self.axles, f["axes"], self.axle_s)]
        if self.candidate_ms is not None and (max(self.rims) < -EPS or self.seen < GATES):
            self._cancel("reversed")
        if (self.candidate_ms is None and self.t <= LIMIT and self.seen == GATES
                and max(old) < -EPS <= max(self.rims)):
            # Either wheel may lead. Interpolate the two sweeps separately
            # if the leader changes during this millisecond.
            u, i = min((min(1., -a / (b-a)) if isfinite(a) else 1., i)
                       for i,(a,b) in enumerate(zip(old,self.rims)) if b >= -EPS)
            y = old_axles[i][1] + u*(self.axles[i][1] - old_axles[i][1])
            if abs(y - self.line["center"][1]) > self.line["half_width"] + EPS:
                self._event("miss", gate=COUNT, reason="width")
            elif self._qualifies(GATES):
                self.candidate_ms = self.t
                self.buffer_ready = supported
                self._event("candidate", candidate_ms=self.t)
        if self.candidate_ms is None:
            return
        if not self.buffer_ready:
            load = sum(n for n, s in zip(loads, f["tyre_s"])
                       if s is not None and 160. - EPS <= s <= bmx.BUFFER + EPS)
            self.buffer_ticks = self.buffer_ticks + 1 if together and load >= bmx.SUPPORT_N else 0
            self.buffer_ready = self.buffer_ticks >= bmx.SUPPORT_MS
        if (self.buffer_ready and supported and self.seen == GATES and
                all(_distance(q, self.line) >= -EPS for q in (*self.axles, f["pelvis"]))):
            first = self.units + 1
            for i in range(self.units):
                if self.checkpoint_ms[i] > self.candidate_ms:
                    self.checkpoint_ms[i] = self.candidate_ms
                    self.checkpoint_speed[i] = float(speed_ratio("bmx",i+1,self.candidate_ms))
            self._award(self.units, COUNT, self.candidate_ms, self.t)
            self._event("progress", first=first, last=COUNT, candidate_ms=self.candidate_ms)
            self._stop("finish")
        elif self.t >= self.candidate_ms + VERIFY:
            self._cancel("expired")

    def _step(self, f):
        # Street level is below every part of the course, including both banks.
        if f["pelvis"][2] <= bmx.STREET_Z or max(q[2] for q in f["axles"]) <= bmx.STREET_Z:
            return self._stop("fall")
        self._course(f)
        if not self.done and self.candidate_ms is None and self.t >= LIMIT:
            self._stop("timeout")

    def consume(self, frame):
        if self.done:
            raise RuntimeError("小轮车比赛已结束")
        t = frame["t_ms"]
        if type(t) is not int or t != self.t + 1:
            raise ValueError("小轮车必须从零时刻起每毫秒提供一帧")
        _check_frame(frame)
        first = len(self.events)
        self.t = t
        if t == 0:
            self.entry = bool(frame.get("start_valid") and _start_pose(frame) and
                              all(frame["latched"]) and min(frame["tyre_normal"]) >= bmx.SUPPORT_N)
            if not self.entry:
                raise ValueError("小轮车发车状态不合格")
            self.com, self.axles = frame["com"], frame["axles"]
            self.s = bmx.locate(self.com[0], self.com[1], 0.)[0]
            self.axle_s = [bmx.locate(p[0], p[1], 0.)[0] for p in self.axles]
            self.support = bmx.SUPPORT_MS
            self.balance.append(sum(frame["tyre_normal"]))
            self._event("start", entry=True)
        else:
            self._step(frame)
        return self.events[first:]

    def finish(self, reason="timeout"):
        if not self.done:
            if self.t < 0 or reason not in ("timeout", "controller_error", "invalid_action",
                                             "budget", "stopped"):
                raise ValueError("小轮车终止原因无效")
            self._stop(reason)
        success = self.reason == "finish"
        return dict(event="bmx", reason=self.reason, finished=success, elapsed_ms=self.t,
                    time_ms=self.candidate_ms if success else None,
                    ridden_m=self.ridden_m[:self.units] + [None]*(COUNT-self.units),
                    aborted_candidate_ms=self.aborted_candidate_ms, **self.status())


class RaceJudge(Protected, RouteJudge):
    """Official race including structural protection and checkpoint evidence."""
