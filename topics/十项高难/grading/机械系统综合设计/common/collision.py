"""Bounds used to reject separated pairs before a motion test."""

import numpy as np


def aabb_gap(a, b):
    return np.linalg.norm(np.maximum(0, np.maximum(a[0] - b[1], b[0] - a[1])))


def placed_box(box, m):
    center = m[:3, :3] @ box.mean(axis=0) + m[:3, 3]
    half = abs(m[:3, :3]) @ ((box[1] - box[0]) / 2)
    return np.stack((center - half, center + half))
