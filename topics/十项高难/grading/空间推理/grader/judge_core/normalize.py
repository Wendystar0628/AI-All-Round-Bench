"""Coalesce full-face cuts on a rigid carrier before matching or finding contacts.

No reference dimensions or identifiers are used. Every accepted run has the
same cross section and rigid motion and spans one continuous interval.
Keep each mechanical reference intact, including the centre of a follower.
"""
from collections import defaultdict
import math

import numpy as np

from machine.model import Model, solid
from machine.motion import law_parts


def _rectangle(profile):
    """Prove that the whole contour winds exactly once around its rectangle.

    Looking at extrema or volume alone would accept notches, chamfers and
    diagonals. Collinear intermediate vertices and either winding are legal.
    """
    points = np.asarray(profile, dtype=float)
    lo, hi = points.min(axis=0), points.max(axis=0)
    if np.any(hi <= lo):
        return None
    unit = (points - lo) / (hi - lo)
    end = np.roll(unit, -1, axis=0)
    border = ((unit == 0) | (unit == 1)) & (unit == end)
    if not np.all(border.any(axis=1)):
        return None
    area = math.fsum(unit[:, 0] * (end[:, 1] - unit[:, 1]))
    if abs(abs(area) - 1.) > 1e-12:
        return None
    return lo, hi


def _primitive(row, transform):
    """Recognize an analytic extrusion or straight sleeve, keeping its material in place."""
    g = row['g']
    centre = np.zeros(3)
    if g[0] in ('prism', 'revolve'):
        rect = _rectangle(g[1])
        if rect is None:
            return row
        lo, hi = rect
        if g[0] == 'prism':
            centre[1:] = .5 * (lo + hi)
            shape = ['box', g[2], *(hi - lo).tolist()]
        else:
            centre[0] = .5 * (lo[0] + hi[0])
            shape = ['tube', float(hi[1]), float(lo[1]), float(hi[0] - lo[0])]
    elif g[0] == 'cone' and g[1] == g[2]:
        shape = ['tube', g[1], g[4] if len(g) > 4 else 0, g[3]]
    else:
        return row
    # The coordinate origin of a profile is arbitrary; its offset is in
    # the part's own rotated frame, not necessarily the body's YZ plane.
    p = transform[:3, 3] + transform[:3, :3] @ centre
    if max(shape[1:]) > 1e6 or np.any(abs(p) > 1e6):
        return row
    try:
        solid(shape)
    except ValueError:
        # A valid swept profile might exceed a primitive's allowed radius.
        return row
    return dict(row, g=shape, p=p.tolist())


def _frame(m, key, row):
    # Work in the moving carrier's coordinates even for fixed subdivisions.
    # Signs and names of the local axes, and the paint, are not physical seams.
    body = m.owner(key)
    root = next((k for k in m.chain(body) if m.bodies[k].get('j','fix') != 'fix'), 'world')
    frame = m.rest[root][:3, :3].T
    fixed = frame @ m.rest[body][:3, :3]
    offset = frame @ (m.rest[body][:3, 3] - m.rest[root][:3, 3])
    local = m.pm[key][:3, :3]
    centre = fixed @ row.get('p', [0,0,0]) + offset
    rotation = fixed @ local
    tube = row['g'][0] == 'tube'
    axes = []
    for j in range(1 if tube else 3):
        v = rotation[:,j]
        sign = 1 if v[np.argmax(abs(v).round(10))] >= 0 else -1
        axes.append((tuple((sign*v).round(10)), 3 if tube else 1+j, sign*local[:,j], sign*v))
    axes.sort(key=lambda item:item[0], reverse=True)
    return root, centre, axes


def _join(parts, pose, axis, rotors):
    groups = defaultdict(list)
    for key, row in parts.items():
        root, centre, axes = pose[key]
        if axis >= len(axes):
            continue
        g = row['g']
        direction, index, _, unit = axes[axis]
        width = g[index]
        location = float(centre @ unit)
        line = tuple((centre - unit*location).round(8))
        if g[0] == 'tube':
            # A declared spindle lip is itself the length datum. Coalesce
            # cuts within its nominal 2 mm, never across its rear face.
            lip = (root in rotors and g[2] > 0 and abs(unit[rotors[root]]) > .999
                   and max(map(abs,line)) < 1.e-8 and abs(location)+width/2 <= 2.+1.e-8)
            section = (*g[:3],lip)
        else:
            section = tuple((v, g[i]) for v,i,_,_ in axes if i != index)
        group = root, direction, line, section
        groups[group].append((location - width / 2, location + width / 2, key))

    for spans in groups.values():
        if len(spans) < 2:
            continue
        spans.sort()
        start = 0
        for stop in range(1, len(spans) + 1):
            if stop < len(spans) and abs(spans[stop - 1][1] - spans[stop][0]) < 1e-8:
                continue
            run = spans[start:stop]
            start = stop
            if len(run) < 2:
                continue
            key = run[0][2]
            row = parts[key]
            g = row['g'].copy()
            _, centre, axes = pose[key]
            _, index, local, unit = axes[axis]
            width = math.fsum(parts[p]['g'][pose[p][2][axis][1]] for _, _, p in run)
            if width > 1e6:
                continue
            step = .5*(width - g[index])
            point = np.asarray(row.get('p', [0,0,0])) + local*step
            if np.max(abs(point)) > 1e6:
                continue
            centre += unit*step
            g[index] = width
            parts[key] = dict(row, g=g, p=point.tolist())
            for _, _, other in run[1:]:
                del parts[other]


def canonicalize(m):
    """Return a separate scoring model when equivalent primitives or cuts occur."""
    stats = dict(submitted=len(m.parts), merged=0)
    if m.load_errors:
        return m, stats
    keep = {p for b in m.bodies.values() if 'law' in b for p in law_parts(b['law'])}
    for probe in getattr(m, 'work', {}).values():
        keep.add(probe['part'])
        keep.update(probe.get('jaws', ()))
    # A named law operand must use the original public shape and origin.
    # Never turn an invalid follower or a broken linkage into a working one.
    parts = {}
    for key, row in m.parts.items():
        if key in keep or key in m.bad:
            continue
        piece = _primitive(row, m.pm[key])
        if piece is not row:
            stats['equivalent'] = stats.get('equivalent', 0) + 1
        if piece['g'][0] in ('box', 'tube'):
            parts[key] = piece
    rotors = {k:'xyz'.index(b['j'][1]) for k,b in m.bodies.items()
              if b.get('j','fix').startswith('r')}
    candidates = set(parts)
    pose = {k:_frame(m,k,piece) for k,piece in parts.items()}

    # A transverse grid can expose an additional complete face after a pass.
    # Bound rescans for irregular staircases. Any remaining pieces stay intact.
    for _ in range(8):
        count = len(parts)
        for axis in range(3):
            _join(parts, pose, axis, rotors)
        if len(parts) == count:
            break
    stats['merged'] = len(candidates) - len(parts)
    if not stats['merged'] and not stats.get('equivalent'):
        return m, stats
    rows = [dict(type='meta', format=m.format, units='mm-deg'), *m.bodies.values()]
    rows.extend(parts.get(k, z) for k, z in m.parts.items() if k not in candidates or k in parts)
    normalized = Model(rows, check=m.check)
    if normalized.load_errors or normalized.bad != m.bad:
        # A new centre could exceed the format's coordinate range.
        return m, dict(submitted=len(m.parts), merged=0)
    if hasattr(m, 'work'):
        normalized.work = m.work.copy()
    return normalized, stats
