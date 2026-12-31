"""Shared action contract for the direct Python API and the worker process."""
import struct

import numpy as np

PACK = struct.Struct("<86d")
BMX_PACK = struct.Struct("<87d")


def packet_for(event):
    return BMX_PACK if event == "bmx" else PACK


def action_arrays(action, event="obstacle"):
    expected = {"target", "feedforward"}
    if not isinstance(action, dict) or not (
            set(action) == expected or (event == "bmx" and set(action) == expected | {"brake"})):
        raise ValueError("Invalid keys for " + event)
    out = []
    for key in ("target", "feedforward"):
        values = action[key]
        # Mixing a boolean into a list of floats would silently turn it into 0/1.
        if isinstance(values, (list, tuple)) and any(isinstance(x, (bool, np.bool_)) for x in values):
            raise ValueError(f"{key} contains a boolean")
        arr = np.asarray(values)
        if arr.shape != (43,) or arr.dtype.kind not in "iuf":
            raise ValueError(f"{key} must be a vector of 43 real numbers")
        with np.errstate(over="ignore", invalid="ignore"):
            arr = np.array(arr, dtype="<f8", copy=True)
        if not np.isfinite(arr).all():
            raise ValueError(f"{key} must contain finite float64 values")
        out.append(arr)
    if event == "bmx":
        x = action.get("brake", 0.)
        if (not np.isscalar(x) or np.asarray(x).dtype.kind not in "iuf"
                or not 0 <= x <= 1):
            raise ValueError("brake must be a scalar between 0 and 1")
        out.append(float(x))
    return tuple(out)
