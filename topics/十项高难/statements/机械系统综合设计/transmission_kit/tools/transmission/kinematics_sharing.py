"""Determine local load factors from independent kinematic paths.

This pass never changes the nominal equilibrium or its power flow. Only the
tooth, pin and local bearing ratings use the parallel-path allowance.
"""

from collections import defaultdict
from fractions import Fraction


def factor(n):
    if n <= 3:
        return 1.0
    if n == 4:
        return 1.10
    if n == 5:
        return 1.15
    return 1.20


def parallel_paths(meshes, terminals):
    """Yield groups of edge-disjoint paths imposing the same speed constraint.

    Within one carrier frame a mesh maps one relative angular speed to the
    other by a signed rational tooth ratio. Only unbranched intermediate
    bodies without another torque port can be eliminated. Axial offsets,
    profile details and the angles between planets do not change that map.
    """
    links = defaultdict(list)
    stops = set(terminals)
    for mesh in meshes:
        stops.add(mesh.carrier)
        for body in mesh.bodies:
            links[body].append(mesh)
    for body, edges in links.items():
        if len(edges) != 2 or edges[0].carrier != edges[1].carrier:
            stops.add(body)

    groups = defaultdict(list)
    seen = set()
    # Starting from sorted boundary bodies gives a common direction even
    # when the two sides of an individual mesh were registered in reverse.
    for start in sorted(stops.intersection(links)):
        for first in links[start]:
            if first.key in seen:
                continue
            path = []
            ratio = Fraction(1)
            body, edge = start, first
            while True:
                seen.add(edge.key)
                path.append(edge.key)
                i = edge.bodies.index(body)
                ratio *= Fraction(edge.teeth[i], edge.teeth[1 - i])
                if not any(edge.internal):
                    ratio = -ratio
                body = edge.bodies[1 - i]
                if body in stops:
                    break
                a, b = links[body]
                edge = b if a is edge else a
            if body != start:
                groups[first.carrier, start, body, ratio].append(tuple(path))

    for paths in groups.values():
        if len(paths) > 1:
            yield paths


def classify(net):
    ctx = net.ctx
    ctx.branches = {j: [j] for j in net.meshes}
    ctx.share_group = {j: [j] for j in net.meshes}
    terminals = {net.base, net.input, net.output}
    for sides in net.sides.values():
        terminals.update(sides)

    for paths in parallel_paths(net.meshes.values(), terminals):
        for path in paths:
            branch = sorted(path)
            for i, key in enumerate(path):
                ctx.branches[key] = branch
                # One representative per path, including this mesh. Layout
                # expands each representative to its entire branch to exclude
                # shared end bodies from the local reaction amplification.
                ctx.share_group[key] = sorted(p[min(i, len(p) - 1)] for p in paths)
    ctx.kgamma = {j: factor(len(group)) for j, group in ctx.share_group.items()}
