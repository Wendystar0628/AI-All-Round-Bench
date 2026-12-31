"""攀岩专用感知。接触面用解算位，边界、骨盆和速度用同毫秒末位。"""
from math import isfinite

import numpy as np

from .climb_referee import _Loads, outside
from .robot import robot_geom_metadata
from .sensors import Sensors as BaseSensors

# 数值容差仅用于从求解器接触中重建面，不改变计时和载荷门槛。
FACE_EPS = 5.e-5


def validate_start(frames, course):
    """题方预热验收。传末300个原始帧或完整预热流，末帧为t=0。"""
    if len(frames) < 300:
        raise ValueError('missing climbing warmup')
    for t, f in zip(range(-299, 1), list(frames)[-300:]):
        rates = f['rates']
        if (f['t_ms'] != t or not all(map(isfinite, (*rates, *f['pelvis'])))
                or rates[0] > .01 or rates[2] > .03 or (t > -100 and rates[1] >= .02)
                or outside(f)
                or not _Loads(f, course['geoms'], False).ready()):
            raise ValueError(f'unstable climbing start at {t} ms, rates={rates}')
    return True


class Sensors(BaseSensors):
    def __init__(self, model, course):
        super().__init__(model, course)
        self.geoms = course['geoms']
        self.parts = course.get('body', {}).get('geoms') or robot_geom_metadata()
        self.panels = [(r['s_limits'],r['z_limits'],np.asarray(r['P']),np.asarray(r['N']),
                        r['thickness_x']) for r in course['apparatus']['panels']]
        self.faces = {k: (np.asarray(g['P']), np.asarray(g['N']), np.asarray(g['U']))
                      for k, g in self.geoms.items() if 'P' in g}
        self.offsets = np.repeat(self.bounds.radii, [b-a for a,b in self.bounds.ranges])
        self.previous = None
        self.start_pressure = 0.

    def _contacts(self, d):
        rows, internal = super()._contacts(d)
        self.start_pressure = 0.
        for c in rows:
            g = self.geoms[c['geom']]
            kind = g['kind']
            if c['part'] in ('back', 'instep'):
                meta = self.parts[c['robot_geom']]
                c['limb'] = meta['side'] + ('_hand' if c['part'] == 'back' else '_foot')
            if kind == 'start':
                self.start_pressure += c['normal']
            if kind in ('press', 'step'):
                # 水平实心台的上表面由朝上的接触法向和顶面投影确定。
                # 盒体接触流形各点的压入深度不能用来还原统一的面高。
                center = g['top_center']
                c['on_face'] = (c['direction'][2] > .5 and
                                all(abs(c['pos'][i] - center[i]) <= half + FACE_EPS
                                    for i, half in enumerate(g['top_half'])))
            elif kind in ('wall', 'grip'):
                direction = np.asarray(c['direction'])
                pt = np.asarray(c['pos']) - .5 * c['dist'] * direction
                p, n, u = self.faces[c['geom']]
                if kind == 'wall':
                    c['on_face'] = bool(direction @ n > .5 and abs((pt-p) @ n) <= FACE_EPS)
                else:
                    c['on_face'] = bool(abs((pt-p) @ u) <= .100 + FACE_EPS and abs(direction @ u) < .5)
        return rows, internal

    def _swept(self, data):
        # Linear inter-sample sweep of each solid's witnesses against finite back planes.
        # Clip in s,z: a missing wall must never behave as a supporting plane.
        b = self.bounds
        shapes = [(b.starts[i], data.xmat[parent].reshape(3,3) @ axes)
                  for i,parent,axes in b.ellipsoids]
        span = (-b.boxes[:,3].max(),-b.boxes[:,2].min(),b.boxes[:,4].min(),b.boxes[:,5].max())
        pose = (b.anchors,shapes,span)
        before, self.previous = self.previous, pose
        if before is None:
            before = pose
        def support(state,n):
            anchors,ellipses,_ = state
            pts = anchors - self.offsets[:,None]*n
            for i, A in ellipses:
                u = A.T @ n
                pts[i] -= A @ u / np.linalg.norm(u)
            return pts
        for (s0,s1),(z0,z1),p,n,thick in self.panels:
            a,b1,c,d = before[2]
            if (s0 > max(b1,span[1]) or s1 < min(a,span[0]) or
                    z0 > max(d,span[3]) or z1 < min(c,span[2])):
                continue
            back = p @ n + n[0]*thick - FACE_EPS
            cur = support(pose,n)
            dep = cur @ n - back
            if not np.any(dep < 0):
                continue
            mask = (dep < 0) & (-cur[:,1] >= s0) & (-cur[:,1] <= s1)
            if np.any(mask & (cur[:,2] >= z0) & (cur[:,2] <= z1)):
                return True
            old = support(before,n)
            prev = old @ n - back
            for i in np.flatnonzero((prev >= 0) & (dep < 0)):
                pt = old[i] + prev[i]/(prev[i]-dep[i])*(cur[i]-old[i])
                if s0 <= -pt[1] <= s1 and z0 <= pt[2] <= z1:
                    return True
        return False

    def _extra_frame(self, data, frame):
        frame.update(actives={}, pelvis_vz=float(data.qvel[2]),
                     start_pressure=self.start_pressure, crossed_solid=self._swept(data))
        if frame['t_ms'] <= 0:
            frame['rates'] = (float(np.linalg.norm(data.qvel[:3])),
                              float(np.linalg.norm(data.qvel[3:6])),
                              float(np.max(np.abs(data.qvel[self.vadr]))))

    def _apparatus(self, data):
        return dict(start_pressure=round(float(self.start_pressure), 1))
