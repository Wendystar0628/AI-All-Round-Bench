"""Transverse YZ coordinates for measured tooth profiles (angles in radians)."""

import math
import numpy as np

TAU = math.tau


def rotate_xy(v, angle):
    c, s = math.cos(angle), math.sin(angle)
    return v @ np.array([[c, s], [-s, c]])
