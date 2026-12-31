"""Register measured contacts and compute bounds on the constrained motion."""

from dataclasses import dataclass, field
import math
import networkx as nx
import numpy as np
from scipy.optimize import linprog
from .geometry import surfaces


@dataclass
class Mate:
    a: str
    b: str
    kind: str
    measures: dict
    faces: list = field(default_factory=list)  # (part, index, part, index)
    rigid: bool = False
    patches: list = field(default_factory=list)  # (part, tuple[faces], part, tuple[faces])


def parallel(a, b, angle=0.01):
    return np.linalg.norm(np.cross(a, b)) <= math.sin(math.radians(angle))


def axial_range(f, origin, axis):
    root = np.dot(f.p - origin, axis)
    return sorted((root + f.low * np.dot(f.axis, axis), root + f.high * np.dot(f.axis, axis)))


def coaxial(f, g):
    lo, hi = axial_range(g, f.p, f.axis)
    start = max(f.low, lo)
    end = min(f.high, hi)
    # Offset at both ends of the actual overlap, also for slightly tilted axes.
    errors = []
    for z in (start, end):
        p = f.p + z * f.axis
        errors.append(np.linalg.norm(np.cross(p - g.p, g.axis)))
    return max(errors), end - start


class Joints:
    def __init__(self, assembly):
        self.world = {p.name: p.world() for p in assembly.parts.values()}
        self._features = {}
        self.checked = []
        self.graph = nx.Graph()
        self.graph.add_nodes_from(assembly.parts)

    def features(self, name):
        if name not in self._features:
            self._features[name] = surfaces(self.world[name])
        return self._features[name]

    def accept(self, m):
        self.checked.append(m)
        if m.rigid:
            self.graph.add_edge(m.a, m.b)
        return m


def constraint_bounds(normals, levers, gaps, allowed, translation_mm, rotation_rad):
    """Bound small twist coordinates by contact halfspaces n.(u+w x r)<=gap.
    Rows and gaps must come from measured opposing geometry in the task adapter.
    Allowed columns are free twists expressed in the same scaled coordinates.
    """
    n = np.asarray(normals, float)
    h = np.c_[n * translation_mm, np.cross(levers, n) * rotation_rad]
    from scipy.linalg import null_space

    free = np.asarray(allowed, float).reshape(-1, 6)
    complement = null_space(free) if len(free) else np.eye(6)
    h = h @ complement
    ext = []
    for row in complement:
        for sign in (-1, 1):
            if not np.any(row):
                ext.append(0.0)
                continue
            sol = linprog(
                -sign * row, A_ub=h, b_ub=gaps, bounds=[(None, None)] * len(row), method="highs"
            )
            if sol.status == 3:
                return {"bounded": False, "max_fraction": None}
            if not sol.success:
                raise ValueError("inconsistent contact inequalities")
            ext.append(-sol.fun)
    return {"bounded": max(ext, default=0) <= 1 + 1e-8, "max_fraction": max(ext, default=0)}
