"""Measure a manually placed local solid against selected parts of one public frame."""
import argparse
import json
import math
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'viewer'))
import manifold3d as mf
import numpy as np
from machine.model import Model, matrix
from machine.motion import Track, route, settings
from machine.shapes import M, circle, ext, solid


def helix():
    """Closed triangular mesh of the end sleeve in local coordinates."""
    a = np.arange(48) * math.tau / 48
    u = np.linspace(40.5, 60., 126)
    phase = ((u[:, None]-40.5)/3.6 - a/math.tau) % 1.
    depth = np.clip(3.*abs(phase-.5)-.2, 0., 1.)
    depth *= np.clip(2.*np.minimum(u-40.5, 60.-u)[:, None], 0., 1.)
    rings = [(40.5, 6.), *zip(u, 9.5-1.24*depth), (60., 6.)]
    xyz = np.concatenate([np.c_[np.full_like(a, x), r*np.cos(a), r*np.sin(a)] for x, r in rings])
    i = np.arange(len(xyz)).reshape(-1, len(a))
    j = np.roll(i, -1, 1)
    triangles = np.concatenate([np.stack((i, j, np.roll(i, -1, 0)), axis=-1),
                                np.stack((j, np.roll(j, -1, 0), np.roll(i, -1, 0)), axis=-1)])
    return M(mf.Mesh64(xyz, triangles.reshape(-1, 3).astype('uint64')))


def gauge(shape):
    def hexagon(lo, hi):
        return solid(['poly', 6, 26/math.sqrt(3), 0, hi-lo]).translate(((lo+hi)/2, 0, 0))
    if shape == 'raw':
        return hexagon(-4, 60)
    if shape != 'final':
        raise ValueError('形态须为 raw 或 final')
    s = hexagon(0, 17.5) + ext(circle(8), 3, 19)
    s += ext(circle(11), 7.5, 24.25)
    s += ext(circle(9.5), 12.5, 34.25)
    s -= ext(circle(6, 48), 70, 28)
    s += helix()
    return s - M.cylinder(38, 2.5, 2.5, 32, True).translate((16, 0, 0))


def measure(o):
    if not np.isfinite([o.p, o.r]).all() or np.max(np.abs([o.p, o.r])) > 1e6:
        raise ValueError('位置或角度越界')
    demo = [dict(type='meta', format='kine-5', units='mm-deg'),
            dict(type='part', id='a', g=['box', 2, 2, 2], p=[8, 0, 0]),
            dict(type='part', id='b', g=['box', 2, 2, 2], p=[63, 8, 0])]
    m = Model(demo if o.model == 'demo' else Path(o.model))
    if m.load_errors:
        raise ValueError(m.load_errors[0])
    tr = Track(m, route(o.route), o.step)
    i = o.frame if o.frame >= 0 else o.frame + tr.count
    if not 0 <= i < tr.count:
        raise ValueError(f'帧号越界，共 {tr.count} 帧')
    world = tr.world(i)
    inv = np.linalg.inv(matrix(o.p, o.r))
    g = gauge(o.shape)
    rows = []
    for key in dict.fromkeys(o.id):
        if key not in m.parts:
            raise ValueError('未找到实体 ' + key)
        t = inv @ m.place(key, world)
        v = solid(m.parts[key]['g']).transform(np.ascontiguousarray(t[:3]))
        hit = g ^ v
        if hit.status().name != 'NoError':
            raise ValueError('实体求交失败 ' + key)
        volume = max(hit.volume(), 0.)
        gap = 0. if volume > 0. else g.min_gap(v, 3000.)
        rows.append(dict(id=key, origin_uvw=t[:3, 3].round(7).tolist(),
                         gap_mm=round(gap, 7), capped=gap >= 3000., intersection_mm3=round(volume, 7)))
    return dict(shape=o.shape, p=o.p, r=o.r, route=o.route, frame=i, frames=tr.count,
                input=tr.inputs[i].tolist(), parts=rows, issues=m.issues+tr.issues, detached=sorted(tr.broken))


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description='单帧局部量规。请自选形态、位姿和被测实体。')
    ap.add_argument('model', help='装配文件路径或 demo')
    ap.add_argument('--shape', choices=['raw', 'final'], required=True)
    ap.add_argument('--p', nargs=3, type=float, required=True, metavar=('X', 'Y', 'Z'))
    ap.add_argument('--r', nargs=3, type=float, default=[0., 0., 0.], metavar=('RX', 'RY', 'RZ'))
    ap.add_argument('--id', action='append', required=True, help='实体编号，可重复')
    ap.add_argument('--route', choices=[p['id'] for p in settings()['paths']], default='operation_1')
    ap.add_argument('--step', type=float, default=6.)
    ap.add_argument('--frame', type=int, default=0)
    try:
        result = measure(ap.parse_args())
        print(json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2))
    except Exception as exc:
        ap.error(str(exc))
    sys.exit(int(bool(result['issues'] or result['detached'])))
