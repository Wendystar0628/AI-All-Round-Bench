"""Material-only power paths for a supplied model and one operation."""
from collections import defaultdict

import numpy as np

from .model import canonical, solid
from .motion import drive_sources


def carrier(m, b):
    while b in m.bodies and m.bodies[b].get('j', 'fix') == 'fix':
        b = m.base[b]
    return canonical(m, b)


def groups(m):
    material = defaultdict(list)
    for p in m.parts:
        if p not in m.bad:
            b = carrier(m, m.owner(p))
            if b != 'world':
                material[b].append(p)
    return material


def _support(m, b):
    """Take out the common moving frame. Relative slides are dealt with below."""
    slides = []
    for parent in m.chain(m.base[b]):
        j = m.bodies[parent].get('j', 'fix')
        if j.startswith('r') or j=='ss':
            return parent, slides
        if j.startswith('t'):
            slides.append(parent)
    return 'world', slides


def _envelope(m, b, parts):
    # Each solid of the rotor sweeps at most a cylinder. Take the outer
    # radius from actual vertices so the diagonal of a square bounding
    # box cannot inflate a circular wheel by a factor of sqrt(2).
    pose = m.rest[b]
    axis = pose[:3, 'xyz'.index(m.bodies[b]['j'][1])]
    origin = pose[:3, 3]
    cylinders = []
    for p in parts:
        T = m.home[p]
        shape = solid(m.parts[p]['g'])
        xyz = np.asarray(shape.to_mesh().vert_properties[:, :3], dtype=float)
        points = xyz @ T[:3, :3].T + (T[:3, 3] - origin)
        projection = points @ axis
        radius = np.linalg.norm(np.cross(points, axis), axis=1).max()
        cylinders.append((projection.min(), projection.max(), radius))
    return origin, axis, np.asarray(cylinders)


def _separation(t, a, b, slides):
    """Lower bound only. If we cannot prove separation, keep the link."""
    origin, u, left = a
    other, v, right = b
    d = other - origin
    directions = [u, v, d, np.cross(u, v), d - u*(u @ d), d - v*(v @ d)]
    def bounds(cylinders, axis, n):
        lo, hi, radius = cylinders.T
        cs = float(n @ axis)
        r = radius * np.sqrt(max(0., 1. - cs*cs))
        return (lo*cs-r, hi*cs+r) if cs >= 0 else (hi*cs-r, lo*cs+r)
    best = np.zeros((len(left), len(right)))
    for vector in directions:
        size = np.linalg.norm(vector)
        if size < 1.e-8:
            continue
        n = vector / size
        lo, hi = bounds(left, u, n)
        a0, a1 = bounds(right, v, n)
        low = high = float(n @ d)
        for key, direction in slides:
            j = t.m.bodies[key]['j']
            delta = direction * (n @ t.m.rest[key][:3, 'xyz'.index(j[1])])
            q = t.q[key]
            x, y = delta*float(q.min()), delta*float(q.max())
            low += min(x, y)
            high += max(x, y)
        gap = np.maximum(a0 + low - hi[:, None], lo[:, None] - a1 - high)
        np.maximum(best, gap, out=best)
    return float(best.min())


def separated(t, material):
    """Reject only contacts impossible throughout the operation, even over full turns."""
    m = t.m
    bad = {}
    cache = getattr(m, '_drive_envelopes', None)
    if cache is None:
        cache = m._drive_envelopes = {}
    for b, row in m.bodies.items():
        law = row.get('law', {})
        if law.get('k') != 'mesh' or b in t.broken:
            continue
        a = canonical(m, law['src'])
        if a in t.broken or not material.get(a) or not material.get(b):
            continue
        if not all(m.bodies[k].get('j', 'fix').startswith('r') for k in (a, b)):
            continue
        ua, sa = _support(m, a)
        ub, sb = _support(m, b)
        if ua != ub or len(material[a]) * len(material[b]) > 50000:
            continue
        slides = [(k, -1) for k in sa if k not in sb] + [(k, 1) for k in sb if k not in sa]
        if any(k not in t.q or k in t.broken for k, _ in slides):
            continue
        for k in (a, b):
            if k not in cache:
                cache[k] = _envelope(m, k, material[k])
        gap = _separation(t, cache[a], cache[b], slides)
        if gap > 2.:
            bad[b] = dict(source=a, body=b, gap_lower_mm=round(gap, 6))
    return bad


def reachable(m, root, blocked, material):
    graph = defaultdict(set)
    for k in m.order:
        if k in blocked:
            continue
        for source in drive_sources(m, k):
            if source in m.bodies and source not in blocked:
                graph[canonical(m, source)].add(canonical(m, k))
    seen = {root} if root in material and root not in blocked else set()
    queue = list(seen)
    for u in queue:
        for v in graph[u] - seen:
            if v in material and v not in blocked:
                seen.add(v)
                queue.append(v)
    return seen


def driven(t, material, gaps):
    power = t.drivers.get('power')
    if not power or power in t.broken or np.ptp(t.q[power]) <= 1.e-6:
        return []
    live = reachable(t.m, power, t.broken.union(gaps), material)
    return sorted(k for k in live if k != power and np.ptp(t.q[k]) > 1.e-5)
