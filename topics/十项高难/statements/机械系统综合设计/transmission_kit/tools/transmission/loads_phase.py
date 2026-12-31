"""Input-angle extrema and means of the *vector* reactions (checks 3.5, 7).

Represent transverse vectors in the Y+iZ plane.  Kinematics contributes a
rotation, and a measured flank can modulate one component.  The two quarter
points of a bearing stay separate through the solve and through integration.
"""
from __future__ import annotations

from dataclasses import dataclass
from math import isfinite, tau
import numpy as np


@dataclass
class Wave:
    spin: float
    rate: float = 0.0  # samples per radian, always positive
    table: np.ndarray | None = None

    def value(self, theta):
        result = np.exp((1j * self.spin) * theta)
        if self.table is not None:
            result *= interpolate(self.table, self.rate * theta)
        return result


def interpolate(values, position):
    """Periodic interpolation of measured radial/tangential ratios."""
    i = np.floor(position).astype(np.int64)
    w = position - i
    v = values[i % len(values)]
    return v + w * (values[(i + 1) % len(values)] - v)


def pressure_wave(spin, relative, tangent):
    """Split a measured pressure chart into constant and varying parts.

    The mean belongs to the carrier harmonic. Only true repeated periods of
    the measured series can be collapsed, never just the declared tooth count.
    """
    t = np.asarray(tangent, dtype=float)
    if t.ndim != 1 or not len(t) or not np.isfinite(t).all() or np.any(t < 0):
        raise ValueError("工作压力角测站数据不完整")
    if relative == 0 or np.min(t) == np.max(t):
        return float(t[0]), None
    if relative < 0:
        t = t[-np.arange(len(t))]
    rate = abs(relative) * len(t) / tau
    # Repeated sections are common with identical CAD teeth.
    for n in (24, *[int(k) for k in np.nonzero(t[1:] == t[0])[0][:32] + 1]):
        if n < len(t) and len(t) % n == 0 and np.all(t.reshape(-1, n) == t[:n]):
            t = t[:n]
            break
    offset = float(np.mean(t))
    return offset, Wave(spin, rate, t - offset)


@dataclass
class Measure:
    radial: float
    angle: float
    net: float
    net_angle: float
    mean: float | None


# One common finite test for every branch; means use only the midpoints.
INTERVALS = 512
_FIXED = np.linspace(0., 1., 9)
_MID = (np.arange(INTERVALS) + .5) / INTERVALS


class PhaseTable:
    """All measured pressure traces and rotor phases for a single duty row."""

    def __init__(self, waves, span):
        if not isfinite(span) or span < 0:
            raise ValueError("反力相位区间无效")
        self.fixed = span * _FIXED
        # Include the first attainable extrema of each loaded flank trace.
        # Preserve the full angular mean on its separate, equal-width grid.
        peaks = []
        for w in waves:
            if w.table is not None and w.rate > 0:
                trace = w.table[:int(span*w.rate)+1]
                peaks.extend([int(trace.argmax())/w.rate, int(trace.argmin())/w.rate])
        mids = span * _MID
        self.angles = np.unique(np.r_[self.fixed, mids, np.minimum(peaks,span)])
        self.mid_index = np.searchsorted(self.angles, mids)
        self.values = np.asarray([w.value(self.angles) for w in waves], dtype=complex
                                 ).reshape(len(waves), len(self.angles))

    def measure(self, weights, *, average=False):
        """Evaluate both quarter-point forces at the SAME angle throughout."""
        weights = np.asarray(weights, dtype=complex)
        if (weights.ndim != 2 or not weights.shape[0] or weights.shape[1] != len(self.values)
                or not np.isfinite(weights).all()):
            raise ValueError("反力谱无效")
        # Each branch usually depends on only a small subset of the waves.
        active = np.flatnonzero(np.any(weights, axis=0))
        values = weights[:, active] @ self.values[active]
        radial = np.abs(values).sum(axis=0)
        net = np.abs(values.sum(axis=0))
        if not np.isfinite(radial).all() or not np.isfinite(net).all():
            raise ArithmeticError("非有限支承反力")
        # Avoid thousands of essentially arbitrary phase choices for a
        # constant force vector under rigid rotation. Keep the raw maxima.
        def peak(v):
            high = v.max()
            i = int(np.argmax(v >= high - 1.e-9))
            return float(high), float(self.angles[i])
        mean = float(radial[self.mid_index].mean()) if average else None
        return Measure(*peak(radial), *peak(net), mean)


def measure(waves, weights, span, *, average=False):
    return PhaseTable(waves, span).measure(weights, average=average)
