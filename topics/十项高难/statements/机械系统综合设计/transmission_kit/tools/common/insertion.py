"""Exact translation sweep for planar faces and axial cylinders."""

import math

import cadquery as cq
import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism
from OCP.gp import gp_Vec


def swept_pieces(shape, delta):
    """The initial solid and prisms of its leading faces, with their time laws.

    Return None when the sweep needs the general station test. Classify
    the entire boundary before building any expensive prisms.
    """
    length = math.hypot(*delta)
    if not length:
        return None
    leading = []
    for face in shape.Faces():
        if face.geomType() == "PLANE":
            n = np.array(face.normalAt().toTuple())
            v = float(n @ delta)
            if v > 0:
                if v <= 1e-12 * length or len(leading) >= 64:
                    return None
                leading.append((face, (n, n @ face.Center().toTuple(), v)))
        elif face.geomType() == "CYLINDER":
            d = BRepAdaptor_Surface(face.wrapped).Cylinder().Axis().Direction().Coord()
            if np.any(np.cross(d, delta)):
                return None
        else:
            return None
    pieces = [(shape, None)]
    for face, law in leading:
        op = BRepPrimAPI_MakePrism(face.wrapped, gp_Vec(*delta))
        piece = cq.Shape.cast(op.Shape())
        if piece.Volume() < 0:
            piece = cq.Shape.cast(piece.wrapped.Reversed())
        if not piece.isValid():
            return None
        pieces.append((piece, law))
    return pieces
