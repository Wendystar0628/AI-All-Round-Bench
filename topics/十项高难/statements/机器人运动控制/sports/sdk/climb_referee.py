"""固定线路抱石逐毫秒公开判定。只读取赛事进程的原始接触和位姿。"""
from collections import defaultdict, deque
from itertools import combinations
from math import dist, fsum, hypot, isfinite

from .progress import LEVELS, TIMEOUTS, speed_ratio
from .loads import Protected

LIMIT = TIMEOUTS['climb']
COUNT = LEVELS['climb']
GROUPS = ('ground', 'wall')


class _Force:
    __slots__ = ('n', 'x', 'y', 'z')

    def __init__(self):
        self.n = self.x = self.y = self.z = 0.

    def add(self, c):
        x, y, z = c['force']
        self.n += c['normal']
        self.x += x
        self.y += y
        self.z += z

    def bearing(self):
        return hypot(self.x, self.y, self.z) >= 60.

    def hold(self):
        return self.n >= 30. and self.z >= 60. and self.bearing()


class _Loads:
    """每个实际接触只归入一个许可或禁用组。保护只看许可支撑的带符号竖直和。"""
    def __init__(self, frame, geoms, released):
        self.support = defaultdict(_Force)
        self.wall_up = defaultdict(float)
        self.bad = defaultdict(_Force)
        self.up = self.hand_up = self.left_start = self.plate = self.right_ground = 0.
        for c in frame['contacts']:
            g = geoms[c['geom']]
            kind, obj = g['kind'], g['id']
            limb, part = c['limb'], c['part']
            load = c['normal']
            if not all(map(isfinite, (load, *c['force'], *c['pos'], *c['direction'], c['dist']))):
                raise ValueError('nonfinite solved contact')
            if load <= 0:
                continue
            hand = limb in ('L_hand', 'R_hand') and part in ('palm', 'finger')
            shoe = limb in ('L_foot', 'R_foot') and part in ('sole', 'edge')
            up = c['force'][2]
            if kind in ('start', 'ground'):
                # 离板检测包含右鞋面。违规判定只豁免离板前右鞋底、鞋缘压在板内的部分。
                if limb == 'R_foot':
                    self.right_ground += load
                if not released and kind == 'start' and shoe and limb == 'R_foot':
                    self.plate += load
                    self.up += up
                else:
                    self.bad['ground'].add(c)
            elif kind in ('grip', 'cheek', 'foothold', 'wall', 'press', 'step'):
                top = c.get('on_face',False)
                if hand and kind in ('grip','press') and top:
                    self.hand_up += up
                elif shoe and (kind in ('grip','cheek','foothold') or top):
                    if limb == 'L_foot' and obj == 'F01':
                        self.left_start += up
                else:
                    self.bad['wall'].add(c)
                    continue
                self.support[limb,obj].add(c)
                self.wall_up[g['wall']] += up
                self.up += up
            else:
                raise ValueError(f'unknown climbing surface {kind}')

    def ready(self):
        return (self.plate >= 90. and self.left_start >= 60.
                and self.support['L_hand', 'H01'].hold() and self.support['R_hand', 'H02'].hold()
                and not any(f.bearing() for f in self.bad.values()))


def outside(frame):
    for box in frame['body_bounds']:
        if not all(map(isfinite, box[1:])):
            raise ValueError('nonfinite collision body')
        if box[3] < -42.50 or box[4] > 1.45:
            return True
    return frame.get('crossed_solid', False)


class RouteJudge:
    def __init__(self, course):
        self.geoms = course['geoms']
        self.gates = course['gates']
        self.holds = course['holds']
        if len(self.gates) != COUNT or [g['i'] for g in self.gates] != list(range(1,COUNT+1)):
            raise ValueError('invalid climbing gates')
        self.last_positions = deque(maxlen=self.gates[-1]['dwell_ms'])
        self.receive_ms = 0
        self.evidence = []
        self.t = -1
        self.entry = False
        self.reason = self.release_ms = self.z0_mm = None
        self.events = []
        self.units = self.progress_ms = self.off = 0
        self.checkpoint_ms = [None] * COUNT
        self.checkpoint_speed = [0.] * COUNT
        self.windows = {}
        self.streak = dict.fromkeys(GROUPS, 0)
        self.impulses = {g: deque(maxlen=20) for g in GROUPS}
        self.unsupported_ms = self.recovery = 0
        self.high = 0.

    @property
    def done(self):
        return self.reason is not None

    def status(self):
        return dict(entry=self.entry, released=self.release_ms is not None,
                    release_ms=self.release_ms, z0_mm=self.z0_mm,
                    next_gate=self.units+1 if self.units < COUNT else None,
                    hold_ms=max(self.windows.values(), default=len(self.last_positions)),
                    receive_ms=self.receive_ms,
                    unsupported_ms=self.unsupported_ms, protection=self.reason == 'fall',
                    finished=self.reason == 'finish', progress_units=self.units,
                    progress_ms=self.progress_ms, progress=self.units / COUNT,
                    checkpoint_ms=self.checkpoint_ms.copy(),
                    checkpoint_speed=self.checkpoint_speed.copy())

    def _event(self, kind, **fields):
        self.events.append(dict(seq=len(self.events), t_ms=self.t, type=kind,
                                **self.status(), **fields))

    def _stop(self, reason, **fields):
        self.reason = reason
        self._event('end', reason=reason, **fields)

    def _record(self, keys):
        n = self.units
        gate = self.gates[n]
        row = dict(i=n+1, mode=gate['mode'], t_ms=self.t,
                   contacts=[list(key) for key in keys])
        self.evidence.append(row)
        self.checkpoint_ms[n] = self.t
        self.checkpoint_speed[n] = float(speed_ratio('climb', n+1, self.t))
        self.units, self.progress_ms = n+1, self.t
        self._reset()
        self._event('progress', proof=row)
        if self.units == COUNT:
            self._stop('finish')

    def _reset(self):
        self.windows.clear()
        self.last_positions.clear()
        self.receive_ms = 0

    def _forbidden(self, loads):
        interrupted = False
        for group in GROUPS:
            f = loads.bad.get(group)
            strong = f is not None and f.bearing()
            interrupted |= strong
            self.streak[group] = self.streak[group] + 1 if strong else 0
            recent = self.impulses[group]
            recent.append(f.n if f else 0.)
            # 每步1 ms，6000 N·ms = 6 N·s。空白步也必须让旧冲量过期。
            if self.streak[group] >= 20 or (f and fsum(recent) >= 6000.):
                self._stop('forbidden', group=group)
                break
        return interrupted

    def _fall(self, net_z, z, vz):
        if not self.unsupported_ms:
            if net_z >= 117.72:
                return False
            self.high = z
        self.high = max(z, self.high)
        self.unsupported_ms += 1
        self.recovery = self.recovery + 1 if net_z >= 117.72 else 0
        if self.recovery >= 20:
            self.recovery = self.unsupported_ms = 0
            return False
        return self.unsupported_ms >= 80 and z <= self.high - .40 and vz <= -.50

    def _climb(self, loads, pelvis):
        gate = self.gates[self.units]
        mode = gate['mode']
        inside = all(abs(a-b)*1000. <= h+1e-9
                     for a,b,h in zip(pelvis,gate['center'],gate['half_mm']))
        if loads.up < 117.72:
            return self._reset()
        if mode == 'catch':
            if loads.wall_up[gate['wall']] < 294.30:
                return self._reset()
            self.receive_ms += 1
            if not inside:
                self.windows.clear()
                return
        elif not inside:
            return self._reset()
        good = {k:f for k,f in loads.support.items() if k[1] in gate['eligible'] and f.hold()}
        hands = [k for k in good if k[0].endswith('_hand')]
        required = gate['dwell_ms']
        if mode == 'finish':
            if not hands or loads.up < 294.30:
                return self._reset()
            self.last_positions.append(tuple(pelvis))
            if len(self.last_positions) == required:
                home = self.last_positions[0]
                if all(dist(home,p) <= .080+1e-12 for p in self.last_positions):
                    self._record((min(hands),))
            return
        if mode == 'bear':
            keys = [(k,) for k in hands if loads.hand_up >= 323.73]
        elif mode == 'press':
            keys = [(k,) for k in hands if good[k].z >= 147.15]
        elif mode == 'step':
            keys = [(k,) for k in good if k[0].endswith('_foot') and good[k].z >= 264.87]
        elif mode == 'split':
            keys = [(x,y) for x,y in combinations(sorted(good),2) if x[0]!=y[0] and x[1]!=y[1]
                    and dist(self.holds[x[1]]['P'],self.holds[y[1]]['P']) >= .65]
        elif mode == 'catch':
            keys = [(k,) for k in hands]
            required = 20
        elif mode == 'open':
            keys = [(k,) for k in good]
        else:
            raise ValueError(f'unknown gate {mode}')
        self.windows = {k:self.windows.get(k,0)+1 for k in keys}
        if mode != 'catch' or self.receive_ms >= gate['dwell_ms']:
            for k in sorted(keys):
                if self.windows[k] >= required:
                    self._record(k)
                    return

    def _step(self, frame):
        z, vz = frame['pelvis'][2], frame['pelvis_vz']
        eligible = self.release_ms is not None
        loads = _Loads(frame, self.geoms, eligible)
        if outside(frame):
            return self._stop('outside')
        interrupted = self._forbidden(loads)
        if self.done:
            return
        if self._fall(loads.up, z, vz):
            return self._stop('fall')
        if not eligible:
            self.off = self.off + 1 if loads.right_ground < 15. else 0
            if self.off == 10:
                self.release_ms = self.t
                self._event('release')
        if eligible and not interrupted:
            self._climb(loads, frame['pelvis'])
        else:
            self._reset()

    def consume(self, frame):
        if self.done:
            raise RuntimeError('race already ended')
        t = frame['t_ms']
        if type(t) is not int or t != self.t + 1:
            raise ValueError('expected consecutive 1 ms frames starting at t=0')
        if not all(map(isfinite, (*frame['pelvis'], frame['pelvis_vz']))):
            raise ValueError('nonfinite pose')
        first = len(self.events)
        self.t = t
        if not t:
            self.z0_mm = round(1000 * frame['pelvis'][2])
            self.entry = (_Loads(frame, self.geoms, False).ready()
                          and not outside(frame))
            self._event('start')
        elif not self.entry:
            raise ValueError('invalid climbing start')
        else:
            self._step(frame)
            if not self.done and t == LIMIT:
                self._stop('timeout')
        return self.events[first:]

    def finish(self, reason='timeout'):
        if not self.done:
            if reason not in ('timeout', 'controller_error', 'stopped', 'invalid_action', 'budget'):
                raise ValueError('invalid external termination')
            self.t = max(self.t, 0)
            self._stop(reason)
        return dict(event='climb', reason=self.reason, elapsed_ms=self.t, gate_proofs=list(self.evidence),
                    time_ms=self.t if self.reason == 'finish' else None, **self.status())


class RaceJudge(Protected, RouteJudge):
    """Official race including structural protection and checkpoint evidence."""
