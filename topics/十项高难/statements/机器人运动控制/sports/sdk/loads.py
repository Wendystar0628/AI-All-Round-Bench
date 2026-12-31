"""External limb wrenches, true rolling loads and grouped progress evidence."""
from collections import deque
from math import floor, isfinite
import numpy as np

from .progress import SCORING_RULE

CHANNELS = ("L_foot_N", "L_ankle_Nm", "R_foot_N", "R_ankle_Nm", "feet_up_N",
            "L_hand_N", "L_wrist_Nm", "R_hand_N", "R_wrist_Nm")
WINDOWS = (20, 250)
# Per channel: 20ms quality and stop, 250ms quality and stop.
_LIMITS = np.array([(3200,4800,1200,1800), (360,800,145,220)]*2
                   + [(4200,6000,1500,2200)]
                   + [(1200,1800,900,1300), (100,160,70,110)]*2, dtype=float)
A, H = _LIMITS[:, ::2].T.copy(), _LIMITS[:, 1::2].T.copy()
PPM = 1_000_000


# New technical courses use weight-normalised scoring onsets; protection is unchanged.
TECH = np.array([[920,108,920,108,1380,470,38,470,38],
                 [510, 68,510, 68, 780,330,26,330,26]],dtype=float)


def soft(event):
    return TECH if event in ('bmx', 'climb') else A


def rules(event='obstacle'):
    return dict(channels=list(CHANNELS), windows_ms=list(WINDOWS),
                soft=soft(event).tolist(), hard=H.tolist(), quality_scale=PPM,
                references=["L_foot", "R_foot", "L_hand", "R_hand"])


def severity(window, channel, value, event='obstacle'):
    onset = soft(event)[window,channel]
    return max(0., min(1., (value-onset) /
                       (H[window,channel]-onset)))


def quality(severe):
    return PPM - floor(severe*PPM + .5)


def detail(sample, event='obstacle'):
    ratio, t, index, value = sample
    win, c = divmod(index, len(CHANNELS))
    return dict(t_ms=t, channel=CHANNELS[c], window_ms=WINDOWS[win],
                start_ms=t-WINDOWS[win]+1, value=value, soft=float(soft(event)[win,c]),
                hard=float(H[win,c]), severity=float(ratio))


class Loads:
    """One sample at the solve pose. No secondary forward solve or sensor quantisation."""
    def __init__(self, model, geoms, event='obstacle'):
        self.event = event
        self.onset = soft(event)
        self.origins = [model.body(name).id for name in rules()["references"]]
        self.group = {}
        for gid, info in geoms.items():
            part = info["part"]
            if info["kind"] == "shoe" or part == "ankle":
                g = 0
            elif info["kind"] == "hand" or part == "wrist":
                g = 2
            else:
                continue
            self.group[gid] = g + int(info["side"] == "R")
        self.wrench = np.zeros((4, 6))
        self.history = np.zeros((250, 9))
        self.sums = np.zeros((2, 9))
        self.index = 0
        self.window = self.sums.copy()
        self.recent = deque(maxlen=10)
        self.last = None

    def begin(self, d):
        self.origin = d.xpos[self.origins]
        self.wrench.fill(0.)

    def add(self, group, point, force, moment=None):
        # Accumulate vectors before taking norms. Opposed finger forces cancel.
        w = self.wrench[group]
        w[:3] += force
        x, y, z = point - self.origin[group]
        a, b, c = force
        w[3] += y*c - z*b
        w[4] += z*a - x*c
        w[5] += x*b - y*a
        if moment is not None:
            w[3:] += moment

    def sample(self, t):
        w = self.wrench
        norms = np.sqrt(np.einsum('ij,ij->i', w.reshape(8,3), w.reshape(8,3)))
        pair = max(0., w[0,2]) + max(0., w[1,2])
        reading = np.array((*norms[:4], pair, *norms[4:]))
        return self.push(t, reading)

    def push(self, t, reading):
        if not np.isfinite(reading).all() or np.min(reading) < 0:
            raise ValueError("Invalid limb load")
        i = self.index
        self.sums[0] += reading - self.history[(i-20) % 250]
        self.sums[1] += reading - self.history[i]
        self.history[i] = reading
        self.index = (i + 1) % 250
        if not self.index:
            self.sums[0] = self.history[-20:].sum(axis=0)
            self.sums[1] = self.history.sum(axis=0)
        self.window[0] = self.sums[0] / 20
        self.window[1] = self.sums[1] / 250
        np.maximum(self.window, 0., out=self.window)
        raw = (self.window - self.onset) / (H - self.onset)
        k = int(raw.argmax())
        worst = (float(np.clip(raw.flat[k], 0., 1.)), int(t), k, float(self.window.flat[k]))
        self.recent.append(worst)
        self.last = worst
        return worst

    def observe(self):
        return dict(means=self.window.round(4).tolist(),
                    worst=detail(max(self.recent, key=lambda item: item[0]), self.event))

class Protected:
    """Common race wrapper. RouteJudge handles geometry only, without a score receipt."""
    def __init__(self, course):
        super().__init__(course)
        self.load_event = course['event']
        self.load_groups = []
        self.load_quality = [None] * len(self.checkpoint_ms)
        self.hard_stop = None
        self._worst = None
        self._last_confirm = 0

    def consume(self, frame):
        t = frame["t_ms"]
        if self.done:
            raise RuntimeError("Race already ended")
        if type(t) is not int or t != self.t + 1:
            raise ValueError("Expected a complete physical stream")
        sample = frame.get("load")
        if not isinstance(sample, (tuple,list)) or len(sample) != 4:
            raise ValueError("Missing structural load evidence")
        r, clock, index, value = sample
        if (type(clock) is not int or clock != t or type(index) is not int or not 0 <= index < 18
                or type(value) not in (int,float) or type(r) not in (int,float)
                or not isfinite(value) or value < 0 or not isfinite(r)
                or severity(*divmod(index,9), value, self.load_event) != r):
            raise ValueError("Inconsistent structural load evidence")
        if t == 0:
            if r:
                raise ValueError("Excessive warmup load")
            return super().consume(frame)
        if r >= 1.:
            self.t = t
            self.hard_stop = detail(sample, self.load_event)
            first = len(self.events)
            self._event("overload", load=self.hard_stop)
            self._stop("overload")
            return self.events[first:]
        if self._worst is None or self._worst[0] < r:
            self._worst = sample
        before = self.units
        changes = super().consume(frame)
        if self.units > before:
            # Attribute each measured severity to exactly one confirmation group.
            # The sensor's physical 20/250 ms moving averages stay continuous.
            start = self._last_confirm + 1
            worst = self._worst
            ppm = quality(worst[0])
            self.load_quality[before:self.units] = [ppm]*(self.units-before)
            group = dict(first=before+1, last=self.units, from_ms=start, confirm_ms=t,
                         quality_ppm=ppm, peak=detail(worst, self.load_event))
            self.load_groups.append(group)
            self._last_confirm = t
            self._worst = None
            # Keep end as the last event, including at a finish.
            for event in changes:
                if event["type"] in ("progress", "passed", "end", "level", "finish"):
                    event["quality_ppm"] = ppm
        return changes

    def finish(self, reason="timeout"):
        row = super().finish(reason)
        row.update(rules_version=4, scoring_rule=SCORING_RULE, load_quality_ppm=self.load_quality.copy(),
                   load_groups=list(self.load_groups), overload=self.hard_stop)
        return row
