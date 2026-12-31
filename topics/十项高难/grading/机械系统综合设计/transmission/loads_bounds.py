"""Continuous intervals for stresses using the same order as Case.forces_at."""

from __future__ import annotations

from collections import defaultdict
from math import pi, sin

import numpy as np

from .loads_model import finite, yz
from .loads_phase import Wave


def _terms(items, rotor):
    """Cancel coincident harmonics first. Derivatives are in assembly axes."""
    base = defaultdict(complex)
    charts = {}
    for w, c in items:
        if c == 0:
            continue
        freq = w.spin - rotor
        if w.table is None:
            base[freq] += c
        else:
            key = (freq, w.rate, len(w.table))
            charts[key] = charts.get(key, 0.0) + c * w.table
    terms = []
    for (freq, rate, _), vals in charts.items():
        # Include a coincident constant in the same amplitude maximum.
        vals += base.pop(freq, 0j)
        amplitude = float(np.max(np.abs(vals)))
        derivative = rate * float(np.max(np.abs(vals - np.roll(vals, 1))))
        diameter = float(np.hypot(np.ptp(vals.real), np.ptp(vals.imag)))
        terms.append((amplitude, abs(freq), derivative, diameter))
    terms.extend((abs(c),abs(f),0.,0.) for f,c in base.items() if c != 0)
    return terms


def _extent(terms, half):
    amplitude = derivative = spread = 0.0
    for a, w, d, diameter in terms:
        amplitude += a
        derivative += a*w + d
        # Chord of the rigid rotation plus the maximum change in the
        # piecewise affine contact signal, each bounded over the interval.
        rotated = 2*a*sin(min(pi,w*half)/2)
        spread += min(2*a, rotated + min(d*half,diameter))
    return float(amplitude), float(derivative), float(spread)


def _profiles(case):
    speed = case.speed
    axes = case.layout.axes
    rows = []
    for m in case.meshes:
        carrier = m.carrier
        for p, b in zip(m.parts,m.bodies):
            terms = [(Wave(speed[carrier]),m.vector)]
            if m.wave is not None:
                terms.append((m.wave,m.modulation))
            forces = _terms(terms, speed[b])
            local = [(a*m.coeff, w, d*m.coeff, r*m.coeff) for a,w,d,r in forces]
            if b in case.layout.parent:
                position = [(Wave(speed[carrier]),m.point-axes[b])]
            else:
                position = [(Wave(speed[carrier]),m.point-axes[carrier]),
                            (Wave(0),axes[carrier]-axes[b])]
            rows.append(("mesh",m.jid,p,forces,local,_terms(position,speed[b])))
    for p,b,_,_,own,orbital,parent in case.inertias:
        terms = [(Wave(speed[b]),own)]
        if parent is not None:
            terms.append((Wave(speed[parent]),orbital))
        force = _terms(terms,speed[b])
        rows.append(("inertia",p,p,force,force,()))
    for sid in sorted(case.nominal):
        s = case.layout.supports[sid]
        for i, pt in enumerate(s.radial_points):
            for p,b in zip(s.point_parts[i], (s.body,s.other)):
                forces = _terms(zip(case.waves,case.nominal[sid][i]),speed[b])
                local = (forces if case.local[sid] is case.nominal[sid]
                         else _terms(zip(case.waves,case.local[sid][i]),speed[b]))
                terms = [(Wave(speed[s.other]),yz(pt)-axes[s.body])]
                if b != s.body and s.body not in case.layout.parent:
                    terms.append((Wave(0),axes[s.body]-axes[s.other]))
                rows.append(("support",sid,p,forces,local,_terms(terms,speed[b])))
    return rows


def bounds(ctx, state, kind, lo, hi):
    """List in exact at_phase order. Spread bounds variation from the midpoint."""
    case = ctx._load_models[(str(state),kind)]
    lo,hi = finite(lo),finite(hi)
    if not 0 <= lo <= hi <= case.span+1e-9:
        raise ValueError("反力区间在规定转角之外")
    if not hasattr(case,"_profiles"):
        case._profiles = _profiles(case)
    half = (hi-lo)/2
    result = []
    for source,ref,p,force,local,point in case._profiles:
        a,d,s = _extent(force,half)
        al,dl,sl = (a,d,s) if local is force else _extent(local,half)
        _,dp,ds = _extent(point,half)
        result.append(dict(source=source,ref=ref,part=p,fmax_N=a,df_N_rad=d,
                           spread_N=s,dp_mm_rad=dp,spread_mm=ds,
                           local_fmax_N=al,local_df_N_rad=dl,local_spread_N=sl))
    return result
