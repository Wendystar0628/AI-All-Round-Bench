"""Trace phase power switches from fitted pad connectivity, independently of net labels."""
from collections import defaultdict


def _port(d, name):
    if name not in d.terminal:return None  # No path exists from a missing terminal.
    return next(iter(d.parts[d.terminal[name]].nets.values()))


def _conductors(d):
    """Power-path continuity for role discovery only. SPICE retains all impedances."""
    paths=defaultdict(set)
    for p in d.byref:
        if p.kind not in ('shunt','ind') and not (p.kind=='res' and p.par['ohm']<=.1):
            continue
        a,b=(p.nets['P'],p.nets['N']) if p.kind=='shunt' else p.nets.values()
        if a and b and a!=b:
            paths[a].add(b)
            paths[b].add(a)
    return paths


def _group(paths, net):
    reached=set()
    todo=[net] if net else []
    while todo:
        n=todo.pop()
        if n in reached:continue
        reached.add(n)
        todo.extend(paths[n]-reached)
    return reached


def phase_nodes(d):
    paths=_conductors(d)
    return {p:_group(paths,_port(d,p)) for p in 'UVW'}


def phase_fets(d):
    """Walk D-S arms from the phase nodes up to the shared DC junctions.

    Parallel devices form one graph edge. A chain of series switches is
    followed through its two-neighbour internal junctions. Unconnected
    pads do not create a shared node. No gate or feedback net is a path.
    """
    paths=_conductors(d)
    groups={}
    def group(n):
        if n not in groups:
            g=frozenset(_group(paths,n))
            for item in g:groups[item]=g
            return g
        return groups[n]
    graph=defaultdict(lambda:defaultdict(set))
    for part in d.byref:
        if part.kind!='fet':continue
        u,v=group(part.nets['D']),group(part.nets['S'])
        if u and v and u!=v:
            graph[u][v].add(part.ref)
            graph[v][u].add(part.ref)
    phases={p:group(_port(d,p)) for p in 'UVW'}
    terminals=set(phases.values())|{group(_port(d,p)) for p in ('PPLUS','PMINUS')}
    result={p:set() for p in phases}
    for p,origin in phases.items():
        # Permit one intermediate node before the first branch.
        split=set(graph[origin]) if len(graph[origin])==1 else set()
        seen={origin}
        todo=[origin]
        while todo:
            node=todo.pop()
            for other,refs in graph[node].items():
                result[p].update(refs)
                if other in seen or other in terminals:continue
                if len(graph[other])==2 or (other in split and len(graph[other])==3):
                    todo.append(other)
                    seen.add(other)
    return result


def motor_fets(d):
    return set().union(*phase_fets(d).values())
