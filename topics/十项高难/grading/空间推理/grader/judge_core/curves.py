"""Scoring uses a bounded linear ramp. Long-tailed affinities are for candidate search only."""
from __future__ import annotations

from math import isfinite
import numpy as np

SCALES = {
    "outline": (3., 33.), "length": (1., 11.), "point": (2., 22.),
    "hole": (.2, 2.2), "closure": (.3, 3.3), "angle": (1., 11.),
    "turn": (.5, 5.5), "ratio": (.01, .11), "phase": (.005, .055),
}
RHO = .95


def scales(scale):
    a, h = SCALES[scale] if isinstance(scale, str) else scale
    if not 0 <= a < h or not isfinite(h):
        raise ValueError(f"Invalid scale {scale!r}")
    return float(a), float(h)


def smooth(z):
    z = min(1., max(0., z))
    return z*z*(3.-2.*z)


def quality(error, scale="point"):
    if error is None or not isfinite(error):
        return 0.
    a, h = scales(scale)
    x = max(0., abs(error)-a)/(h-a)
    return 1./(1.+x*x)


def qualities(error, scale):
    a, h = scales(scale)
    with np.errstate(over="ignore", invalid="ignore"):
        x = np.maximum(0., np.abs(error)-a)/(h-a)
        return np.nan_to_num(1./(1.+x*x), nan=0.)


def linear(error, scale="point"):
    """Score a measured signed residual. None is explicit absence, non-finite is a fault."""
    a, b = scales(scale)
    if error is None:
        return 0.
    if not isfinite(error):
        raise ArithmeticError('测量误差不是有限数')
    return max(0., min(1., (b - abs(float(error))) / (b - a)))


def linears(error, scale):
    a, b = scales(scale)
    residual = np.asarray(error, dtype=float)
    if not np.isfinite(residual).all():
        raise ArithmeticError('测量误差不是有限数')
    return np.clip((b - np.abs(residual)) / (b - a), 0., 1.)


grade_curve = linear
grade_curves = linears
