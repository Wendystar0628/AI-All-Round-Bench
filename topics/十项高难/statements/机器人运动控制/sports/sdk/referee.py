"""百米障碍单项裁判。只接收题方物理采样，不接受控制器申报的事件或成绩。"""
from collections import defaultdict, deque
from math import cos, hypot, isfinite, pi, sin, sqrt

from . import progress as _progress
from .loads import Protected


HANG = {2, 3, 5, 7, 9, 11}
STEPS = {1, 6, 10}
HEIGHTS = {4: (25.20, 1.50), 8: (61.00, 0.70)}
APPARATUS = {'grip', 'beam', 'step', 'wall', 'under', 'curve', 'lip', 'deck', 'button', 'frame'}
TIMEOUT = _progress.TIMEOUTS['obstacle']
LEVELS = _progress.LEVELS['obstacle']
SPEED_RULES = _progress.SPEED_RULES['obstacle']
REFERENCE_MS = int(SPEED_RULES['reference_ms'])
REFERENCE_POINTS_MS = _progress.REFERENCE_POINTS_MS


def speed_ratio(i, t_ms, *, station_start_ms=None):
    """百米第 i 级。t_ms 是发令至该级的累计时间，本站统一从前站出口起算。"""
    return _progress.speed_ratio('obstacle', i, t_ms, station_start_ms=station_start_ms)


def _breach(points, radius, left, right, axis, sign, limit):
    """凸包加球在 x 截带内是否超过有向坐标上界。仅在包围盒可疑时调用。"""
    verts = [(p[0], sign * p[axis]) for p in points]
    if max(v for _, v in verts) + radius <= limit:
        return False
    for i, (x, v) in enumerate(verts):
        d = max(0., left - x, x - right)
        if d <= radius and v + sqrt(max(0., radius * radius - d * d)) > limit:
            return True
        # 投影凸包的极值在顶点或边。圆端在边外的支撑距离由边的斜率给出。
        for y, w in verts[:i]:
            if y == x or max(v, w) + radius <= limit:
                continue
            m = (w - v) / (y - x)
            k = (left if m <= 0 else right) + radius * m / hypot(1., m)
            if min(x, y) <= k <= max(x, y) and v + m * (k - x) + radius / hypot(1., m) > limit:
                return True
    return False


def _hull(points):
    """按逆时针方向取二维投影凸包。"""
    def chain(seq):
        out = []
        for x, z in seq:
            while len(out) >= 2:
                a, b = out[-2]
                c, d = out[-1]
                if (c-a)*(z-b) > (d-b)*(x-a):
                    break
                out.pop()
            out.append((x,z))
        return out
    pts = sorted(set(points))
    if len(pts) <= 2:
        return pts
    return chain(pts)[:-1] + chain(reversed(pts))[:-1]


def _profile(r):
    # 由中心线向左右量 60 mm。与场地的两侧圆角完全同向、同分段。
    return [(side * (.06 - r + r*cos(j*pi/14)), r * (1 - sin(j*pi/14)))
            for side in (-1, 1) for j in (range(8) if side == -1 else range(7,-1,-1))]


_PROFILES = {4: _profile(.02), 8: _profile(.01)}


def _in_wall(vertices, radius, station, depth, *, head=False):
    """把钻墙翻转到越墙的方向。检测两个投影凸体的内部相交，允许恰好相切。"""
    centre, height = HEIGHTS[station]
    sign = -1 if station == 4 else 1
    part = _hull((x-centre, sign*(z-height)) for x, _, z in vertices)
    # 墙的禁止半空间延伸到运动体之外，防止从第 8 站上方翻过。
    far = max(1., max(z for _, z in part) + radius + 1.)
    wall = _PROFILES[station] + [(.06, far), (-.06, far)]
    # 头部椭球使用48边外接投影。其他部位只留50微米供连续两帧的旋转包络误差。
    gap = radius - min(.02, max(depth, 0.)) - (.00025 if head else .00005)

    def separated(nx, nz):
        length = hypot(nx, nz)
        if not length:
            return False
        a = [nx*x+nz*z for x,z in part]
        b = [nx*x+nz*z for x,z in wall]
        return max(min(a)-max(b), min(b)-max(a)) >= gap*length

    if separated(1., 0.) or separated(0., 1.):
        return False
    for poly in (wall, part):
        for (x,z), (u,v) in zip(poly, poly[1:]+poly[:1]):
            if separated(v-z, x-u):
                return False
    # 球、胶囊的圆端也可能在两个顶点之间有最近距离。
    if gap > 0 and any(separated(x-u,z-v) for x,z in part for u,v in wall):
        return False
    return True


def _wall(previous, frame, station):
    """返回 (违规, 已进入, 全身已过)。扫掠前后碰撞体，不用根节点替代全身。"""
    centre, height = HEIGHTS[station]
    left, right = centre - .06, centre + .06
    over = station == 4
    prior, now = previous['body_bounds'], frame['body_bounds']
    if not now or len(prior) != len(now):
        raise ValueError('body_bounds missing or reordered')
    entered, clear = False, True
    for j, (p, q) in enumerate(zip(prior, now)):
        clear &= q[1] > right
        if min(p[1], q[1]) > right or max(p[2], q[2]) < left:
            continue
        if (over or (q[0] in ('head', 'torso') and min(p[5], q[5]) < height)) and max(p[2],q[2]) > left:
            entered = True
        if (min(p[3], q[3]) >= -1.2 and max(p[4], q[4]) <= 1.2 and
                (min(p[5], q[5]) >= height if over else max(p[6], q[6]) <= height)):
            continue
        shapes = previous.get('body_shapes'), frame.get('body_shapes')
        if all(shapes):
            radius, a = shapes[0][j]
            vertices = list(a) + list(shapes[1][j][1])
        else:
            # 在只有边界框的夹具上，使用两帧端点的凸包作保守扫掠。
            radius = 0
            vertices = [(x, y, z) for b in (p, q) for x in b[1:3] for y in b[3:5] for z in b[5:7]]
        if any(_breach(vertices, radius, left, right, 1, sign, 1.2) for sign in (1, -1)):
            return 'wall_side', entered, False
        depth = 0.
        for f in (previous, frame):
            if 'wall_depth' in f:
                depth = max(depth, f['wall_depth'].get(j, 0.))
            else:
                for c in f['contacts']:
                    if (c.get('bound_index') == j and left - .03 <= c['pos'][0] <= right + .03
                            and (c['pos'][2] > 0 if over else c['pos'][2] >= height - .02)):
                        depth = max(depth, -c.get('dist', 0.))
        if _in_wall(vertices, radius, station, depth, head=q[0] == 'head'):
            # A single hull joining the old toe and new heel can extend
            # deeper into the corner than the moving sole. Split the sweep
            # without dropping a time interval or raising the depth allowance.
            if all(shapes) and q[0] == 'sole':
                b = shapes[1][j][1]
                mid = [tuple((x+y)*.5 for x,y in zip(u,v)) for u,v in zip(a,b)]
                if (not _in_wall(list(a)+mid, radius, station, depth) and
                        not _in_wall(mid+list(b), radius, station, depth)):
                    continue
            return 'wall_crossing', entered, False
    return None, entered, bool(clear)


class _Load:
    __slots__ = ('x', 'y', 'z', 'n', 'index')

    def __init__(self):
        self.x = self.y = self.z = self.n = 0.
        self.index = 0

    def add(self, contact, index=0):
        x, y, z = contact['force']
        self.x += x
        self.y += y
        self.z += z
        self.n += contact['normal']
        self.index = index

    def bearing(self):
        return self.x**2 + self.y**2 + self.z**2 >= 3600.


class RouteJudge:
    """一趟一个对象。第一帧为预热末时刻，后继帧是连续 1 ms 的求解结果。"""
    def __init__(self, course):
        self.geoms = course['geoms']
        self.anatomy = course.get('body', {}).get('geoms', {})
        self.rows = {s['station']: s for s in course['stations']}
        if sorted(self.rows) != list(range(1, 13)):
            raise ValueError('expected all twelve obstacle stations')
        self.events = []
        self.reason = None
        self.previous = None
        self.t = -1
        self.station, self.passed = 1, 0
        self.level, self.progress_ms = 0, 0
        # 只随本场初始化，回退、过站、回返、再次起跳都不能清空。
        self.checkpoint_ms = [None] * LEVELS
        self.checkpoint_speed = [0.] * LEVELS
        self.attempt = 1
        self._reset()

    @property
    def done(self):
        return self.reason is not None

    @property
    def units(self):
        return 4 * self.passed + self.level

    def _reset(self, entry=False, keep_bad=False):
        self.entry = entry
        self.air = self.exit = self.crossed = self.acted = False
        self.returning = self.top = self.cleared = self.in_wall = False
        self.wrong_press = self.pressing = self.descend = False
        self.return_side = 0
        self.high_x = -1e9
        self.waiting = {}
        self.vertical = {}
        # 过站不能切断仍在作用的同一禁面接触。有效动作则须由当前站确认。
        if keep_bad:
            self.counts = {k:v for k,v in self.counts.items() if k[0] == 'bad'}
        else:
            self.counts = {}
            self.impulses = defaultdict(deque)
        self.row = self.rows[self.station]
        self.a, self.b = self.row['a'], self.row['b']

    def status(self):
        checkpoint_elapsed, station_elapsed = _progress.obstacle_splits(self.checkpoint_ms)
        return dict(checkpoint_elapsed_ms=checkpoint_elapsed, station_elapsed_ms=station_elapsed,
                    station=self.station, passed=self.passed, level=self.level,
                    attempt=self.attempt, returning=self.returning, progress_units=self.units,
                    progress=self.units / LEVELS, progress_ms=self.progress_ms,
                    checkpoint_ms=self.checkpoint_ms.copy(),
                    checkpoint_speed=self.checkpoint_speed.copy())

    def _event(self, kind, **extra):
        self.events.append(dict(seq=len(self.events), t_ms=self.t, type=kind,
                                **self.status(), **extra))

    def _stop(self, reason):
        self.reason = reason
        self._event('end', reason=reason)

    def _fail(self, reason):
        self._event('failure', reason=reason)
        if self.attempt == 2:
            self._stop('second_failure')
        else:
            descend = self.station == 12 and (self.top or self.previous['pelvis'][0] >= 98)
            self._reset()
            self.descend = descend
            self.returning = True
            self._event('return', reason=reason)

    def _stamp(self, level):
        # 跳级只从实际确认这一刻计，绝不插值估计更早的经过时刻。
        start = self.checkpoint_ms[4 * self.passed - 1] if self.passed else 0
        for i in range(self.units, self.passed * 4 + level):
            v = speed_ratio(i + 1, self.t, station_start_ms=start)
            self.checkpoint_ms[i] = self.t
            self.checkpoint_speed[i] = float(v)
        self.progress_ms = self.t

    def _record(self, level):
        if level > self.level:
            self._stamp(level)
            self.level = level
            self._event('progress')

    def _pass(self):
        self._stamp(4)
        self.passed += 1
        self.level = 0
        self._event('passed')
        if self.station == 12:
            self._stop('finish')
            return
        self.station += 1
        self.attempt = 1
        self._reset(entry=self.station == 2, keep_bad=True)
        self._event('station')

    def _loads(self, frame):
        good = defaultdict(_Load)
        bad = defaultdict(_Load)
        button, wrong_button = False, False
        s = self.station
        for c in frame['contacts']:
            m = self.geoms[c['geom']]
            k, st, obj = m['kind'], m['station'], m['id']
            limb, part = c['limb'], c['part']
            hand = limb in ('L_hand', 'R_hand') and part in ('palm', 'finger')
            foot = limb in ('L_foot', 'R_foot') and part == 'sole'
            dx, _, dz = c['direction']
            x, y, z = c['pos']
            if not all(map(isfinite, (*c['direction'], *c['pos'], *c['force'], c['normal'], c.get('dist', 0.)))):
                raise ValueError('nonfinite solved contact')
            if c['normal'] <= 0:
                continue
            if st > s and k in APPARATUS:
                bad['skip', st].add(c)
                continue
            if self.returning:
                if k == 'return' and abs(y) > 2.75 and foot and dz > .5 and not self.descend:
                    good[('walkback', 1 if y > 0 else -1, limb)].add(c)
                    continue
                if not self.return_side or k not in ('entry', 'exit'):
                    continue
            entrance = (st == s and k == 'entry') or (s == 2 and st == 1 and k == 'exit')
            # 真实接触的中点可能低于表面，允许实测压陷。平台侧壁不算落脚。
            top = dz > .5
            if top and k in ('entry','exit','deck','step','beam') and 'surface' in m and 'dist' in c:
                top = z >= m['surface'][4] + min(0., c['dist']) - 1.e-6
            if k == 'pad':
                bad['pad', st].add(c)
            elif k in ('return', 'side', 'ramp_return') or abs(y) > 1.2:
                bad['outside_lane', st].add(c)
            elif k == 'frame' or m.get('forbidden'):
                bad['forbidden', st].add(c)
            elif k in ('entry', 'exit', 'transit', 'deck'):
                if not top:
                    bad['forbidden', st].add(c)
                elif entrance and self.air and s in HANG and not self.exit:
                    bad['landed_back', st].add(c)
                elif entrance and foot:
                    good[('entry', obj, limb)].add(c)
                elif k == 'exit' and st == s and (foot or (s == 8 and part in ('palm', 'knee', 'torso'))):
                    good[('exit', obj, limb if foot else (part, limb))].add(c)
                elif k == 'deck' and s == 12 and foot:
                    good[('top', 'deck', limb)].add(c)
                elif s in HANG and self.air and not self.exit:
                    bad['forbidden', st].add(c)
            elif st < s and k in ('step', 'beam', 'grip') and not self.air:
                # 前脚已经过站，后脚或手尚未离开上一件合法器械。
                if not (foot and k != 'grip' and dz > .5 or hand and k == 'grip'):
                    bad['forbidden', st].add(c)
            elif st != s:
                bad['forbidden', st].add(c)
            elif k in ('step', 'beam'):
                if foot and top:
                    good[('step', obj, limb)].add(c, m['index'])
                    if k == 'beam':
                        for level, edge in ((2,43.05),(3,45.10)):
                            if x >= edge:
                                good[('beam', (obj,level), limb)].add(c, level)
                else:
                    bad['forbidden', st].add(c)
            elif k == 'grip':
                if hand:
                    good[('grip', obj, limb)].add(c)
                else:
                    bad['forbidden', st].add(c)
            elif s == 4 and k in ('wall', 'lip'):
                if hand or foot:
                    good[('wall', 'wall', limb)].add(c)
                elif part in ('back', 'instep'):
                    # 墙面允许整只手或足扶撑。不能将左右手背凑成一个承重窗。
                    side = self.anatomy.get(c.get('robot_geom'), {}).get('side')
                    if side in ('L', 'R'):
                        limb = side + ('_hand' if part == 'back' else '_foot')
                        good[('wall', 'wall', limb)].add(c)
            elif s == 8 and k == 'under':
                pass
            elif s == 12 and k in ('curve', 'lip'):
                if abs(c['direction'][1]) > .5 or dz < -.1 or dx > .5:
                    bad['forbidden', st].add(c)
                elif foot and k == 'lip' and x >= 98 and dz > .99 and z >= 3.5 + c.get('dist', 0):
                    good[('top', 'deck', limb)].add(c)
                elif foot:
                    for level, edge in ((1,.60),(2,1.50)):
                        if z >= edge:
                            good[('arc', ('curve',level), limb)].add(c, level)
                elif hand and k == 'lip':
                    good[('grip', obj, limb)].add(c)
            elif s == 12 and k == 'button':
                # back 在本体接触表中只指手背或指端。按钮不要求握持。
                if c['force'][0] < 0:
                    if (hand or part in ('forearm','back')) and dx < -.5 and c.get('button_face',True):
                        button = True
                    else:
                        wrong_button = True
            else:
                raise ValueError(f'unclassified geometry {c["geom"]}: {k}')
        return good, bad, button, wrong_button

    def _windows(self, good, bad):
        active, valid = {}, defaultdict(list)
        vertical = {}
        # 首次承重必须在空中独立成立。仍抓着落台合法，但不能踏稳后补手部时间。
        suspended = False
        if self.air:
            floor_load = sum(max(0., f.z) for k,f in good.items() if k[0] in ('entry','exit'))
            floor_load += sum(max(0., f.z) for k,f in bad.items() if k[0] == 'landed_back')
            suspended = floor_load < 60 and not any(f.bearing() for f in bad.values())

        def advance(key):
            n = self.counts.get(key, 0) + 1
            active[key] = n
            return n
        for key, load in good.items():
            kind, obj, limb = key
            if not self.entry and not self.returning and kind not in ('entry', 'grip'):
                continue
            if kind == 'grip':
                if load.n < 30:
                    continue
                if advance(('hold', obj, limb)) == 20:
                    self._event('hold', object=obj, limb=limb)
                if (self.station in HANG and not suspended) or not load.bearing():
                    continue
                if self.station in HANG:
                    # 同一只手在同一握区的完整悬空窗。保留有符号分量，不能用绝对值抵销。
                    lift = self.vertical.get(key)
                    if lift is None:
                        lift = deque(maxlen=20)
                    lift.append(load.z)
                    vertical[key] = lift
                    if len(lift) < 20 or sum(lift) < 20 * 60:
                        continue
            elif kind == 'wall':
                if not load.bearing():
                    continue
            elif (load.n if kind == 'arc' else load.z) < 60:
                continue
            # 悬挂手承重已在滑动窗中核对20个物理步，不能再等第二个确认窗。
            if key in vertical:
                valid[kind].append((obj, load))
                if advance(key) == 1:
                    self._event('bearing', surface=kind, object=obj, limb=limb)
                continue
            n = advance(key)
            if n >= 20:
                valid[kind].append((obj, load))
                if n == 20:
                    self._event('bearing', surface=kind, object=obj, limb=limb)
        failed = set()
        for reason, load in bad.items():
            hist = self.impulses[reason]
            while hist and hist[0][0] <= self.t - 20:
                hist.popleft()
            hist.append((self.t, load.n))
            if ((load.bearing() and advance(('bad', reason)) >= 20)
                    or sum(n for _, n in hist) >= 6000.):
                failed.add(reason[0])
        self.counts = active
        self.vertical = vertical
        return valid, failed

    def _missed(self, kind, boundary, x):
        # 骨盆先过线只给已经开始的接触窗机会，不能靠不断换脚延长宽限。
        if kind not in self.waiting:
            if x <= boundary:
                return False
            self.waiting[kind] = {k for k in self.counts if k[0] == kind}
        self.waiting[kind].intersection_update(self.counts)
        return not self.waiting[kind]

    def _return(self, frame, valid):
        x, y, _ = frame['pelvis']
        if self.descend:
            if abs(y) > 1.2:
                return self._stop('return_side_exit')
            if x <= self.a:
                self.descend = False
            return
        if not self.return_side and valid['walkback']:
            side = valid['walkback'][0][0]
            if y * side > 0:
                self.return_side = side
                self._event('walkback', side=side)
        if self.return_side:
            side = self.return_side
            # 不能从另一侧折返，或从中段落上器材。
            if y * side < -1.2:
                self.return_side = 0
                return
            old_x, old_y, _ = self.previous['pelvis']
            if old_y * side > 1.2 >= y * side:
                lateral_x = old_x + (x - old_x) * (old_y - 1.2 * side) / (old_y - y)
                if not self.row['entry'][0] <= lateral_x <= self.a:
                    self.return_side = 0
                    self._event('missed_return_ramp')
                    return
            if valid['entry'] and self.row['entry'][0] <= x < self.a and abs(y) <= 1.2:
                self.attempt = 2
                self._reset(entry=True)
                self._event('retry')

    def _last(self, frame, valid, button, wrong_button):
        x = frame['pelvis'][0]
        bounds = frame['body_bounds']
        if x >= self.a:
            if max(b[6] for b in bounds if b[0] == 'sole') > max(b[6] for b in bounds if b[0] == 'head'):
                return self._fail('feet_above_head')
            if any(b[1] <= 98 <= b[2] and (b[3] < -1.2 or b[4] > 1.2) for b in bounds):
                return self._fail('lip_side')
        if x < 98 and not valid['top']:
            self.top = False
        old, now = self.previous['button'], frame['button']
        # 顶台确认后由合法手/前臂从正面压入。松手后同向惯行也属于这次按压。
        ready = self.top or bool(valid['top'])
        if now <= 0:
            self.wrong_press = self.pressing = False
        elif now < old:
            self.pressing = False
        elif now > old:
            if wrong_button or (button and not ready):
                self.wrong_press = True
            if button and ready:
                self.pressing = True
        trigger = old < .012 <= now
        if trigger and (self.wrong_press or not self.pressing or not self.top):
            return self._fail('invalid_button')
        if trigger:
            self._event('button')
            return self._pass()
        for _, load in valid['arc']:
            self._record(load.index)
        if valid['grip']:
            self._record(2)
        if valid['top']:
            self.top = True
        if self.top and x >= 98:
            self._record(3)

    def _step(self, frame):
        s = self.station
        x, y, z = frame['pelvis']
        if not -1.5 <= x <= 100.5 or abs(y) > 3.95:
            return self._stop('outside')
        if s < 12 and x >= self.rows[s + 1]['a']:
            return self._stop('skip')
        good, bad, button, wrong_button = self._loads(frame)
        if self.entry and s in HANG and not self.air and sum(
                max(0., load.z) for k, load in good.items() if k[0] == 'entry') < 60:
            # 台内助跑也会有双足腾空。越起跳边，或已实际向握区移交负载才进入悬空段。
            if (x >= self.a or any(b[0] == 'sole' and b[2] >= self.a for b in frame['body_bounds'])
                    or any(k[0] == 'grip' and load.n >= 30 and load.bearing() for k, load in good.items())):
                self.air = True
                good, bad, button, wrong_button = self._loads(frame)
                self._event('takeoff')
        valid, failed = self._windows(good, bad)
        if 'skip' in failed:
            return self._stop('skip')
        if self.returning:
            return self._return(frame, valid)
        if abs(y) > 1.2:
            return self._fail('lane')
        if failed:
            return self._fail(sorted(failed)[0])
        if not self.entry:
            if valid['entry']:
                self.entry = True
                self._event('entry')
            elif self._missed('entry', self.a, x):
                return self._fail('missed_entry')
            else:
                return
        if s == 12:
            return self._last(frame, valid, button, wrong_button)
        level = 0
        if s in HEIGHTS:
            error, entered, clear = _wall(self.previous, frame, s)
            if error:
                return self._fail(error)
            self.in_wall |= entered
            centre, height = HEIGHTS[s]
            self.cleared = clear and self.in_wall
            if self.cleared:
                level = 3
            elif x >= centre and (z > height if s == 4 else z < height):
                level = 2
            elif (s == 4 and (valid['wall'] or (entered and x >= centre - .06 and z > height))) or (s == 8 and entered):
                level = 1
        elif s in STEPS:
            for _, load in valid['step']:
                self.acted = True
                level = max(level, 1 if s == 6 else min(3, load.index))
            for _, load in valid['beam']:
                level = max(level, load.index)
        elif self.air:
            self.high_x = max(self.high_x, x)
            if valid['grip']:
                self.acted = True
                third = (self.b - self.a) / 3
                level = 3 if self.high_x >= self.a + 2 * third else 2 if self.high_x >= self.a + third else 1
        if not self.exit:
            if valid['exit']:
                if s not in HEIGHTS and not self.acted:
                    return self._fail('missing_action')
                self.exit = True
                self._event('exit')
            elif self._missed('exit', self.row['exit'][1], x):
                return self._fail('missed_exit')
        if self.previous['pelvis'][0] <= self.b <= x and self.previous['pelvis'][0] < x:
            self.crossed = True
        self._record(level)
        if self.crossed and self.exit and (s not in HEIGHTS or self.cleared):
            self._pass()

    def consume(self, frame):
        if self.done:
            raise RuntimeError('race already ended')
        t = frame['t_ms']
        if type(t) is not int or t != self.t + 1:
            raise ValueError('a complete 1 ms simulation stream starting at t=0 is required')
        if not all(map(isfinite, (*frame['pelvis'], frame['button']))):
            raise ValueError('nonfinite pose or button')
        if self.station in (4, 8, 12):
            if any(not all(map(isfinite, b[1:])) for b in frame['body_bounds']):
                raise ValueError('nonfinite collision body')
        first = len(self.events)
        self.t = t
        if t == 0:
            # 预热后的起台支撑仅可在首台成立。0 帧本身不增加任何得分窗口。
            good, _, _, _ = self._loads(frame)
            feet = {k[2] for k, f in good.items() if k[0] == 'entry' and f.z >= 60}
            self.entry = feet == {'L_foot', 'R_foot'}
            self._event('start', entry=self.entry)
        else:
            self._step(frame)
            if not self.done and self.t == TIMEOUT:
                self._stop('timeout')
        self.previous = frame
        return self.events[first:]

    def finish(self, reason='timeout'):
        if not self.done:
            if reason not in ('timeout', 'controller_error', 'stopped', 'invalid_action', 'budget'):
                raise ValueError('external callers may not declare a finish')
            if self.t < 0:
                self.t = 0
            self._stop(reason)
        return dict(event='obstacle', reason=self.reason, finished=self.reason == 'finish',
                    elapsed_ms=self.t, time_ms=self.t if self.reason == 'finish' else None,
                    **self.status())


class RaceJudge(Protected, RouteJudge):
    """Official race including structural protection and checkpoint evidence."""
