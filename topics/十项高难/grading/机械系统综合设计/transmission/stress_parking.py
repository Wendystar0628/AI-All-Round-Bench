"""Batch identical parking footprints without dropping any load case.

A locked output can be reached through many distinct phases.  Equilibrium
is solved for every one.  Repeated cuts are certified by a component-wise
variation bound over the actual wrench set, with subdivision on ambiguity.
"""

from __future__ import annotations

from collections import defaultdict
from copy import copy
from math import hypot
import numpy as np

from .stress_phase import Variation
from .stress_sections import Distribution


class _Capture:
    def __init__(self,state,case,provisional=False,verified=()):
        self.state = state
        self.case = case
        self.rows = []
        self.provisional = provisional
        self.verified = verified

    def __call__(self,check,key,ans,**kw):
        self.rows.append((check,key,ans,kw))


def _split(group):
    """Separate the largest signed load variation, in consistent N mm.

    Spatially distinct footprints were separated by Locked.add. An
    off-axis patch also responds to transverse load, not only torque.
    Keep the children balanced in the presence of isolated outliers.
    No phase is dropped or interpolated.
    """
    def components(row):
        for _,w in row:
            yield w.T
            if w.patch is not None and not w.ring:
                yield w.patch.arm*w.force[0]
                yield w.patch.arm*w.force[1]
    loads = np.array([list(components(row)) for _,row in group])
    values = loads[:,np.ptp(loads,axis=0).argmax()]
    order = np.argsort(values,kind="stable")
    n = len(group)
    mid = n//2
    margin = max(1,n//4)
    split = max(range(margin,n-margin+1),
                key=lambda i:(values[order[i]]-values[order[i-1]],-abs(i-mid)))
    return [group[i] for i in order[:split]], [group[i] for i in order[split:]]


class Locked:
    def __init__(self):
        self.slots = defaultdict(list)

    def add(self,case,bid,p,actions,axis):
        tag = [bid,p,case.get("torque_Nm",case.get("torq_Nm"))]
        active = []
        for a in actions:
            w = Distribution(a,axis)
            if not (w.T or w.partial_arm_moment):
                continue
            # Localized contacts may occupy different spokes as the locked
            # member turns. Keep their actual angular locations distinct.
            yz = () if w.ring else tuple(w.yz)
            coord = tuple(float(v) for v in (*w.x,*w.r,*yz))
            tag.append((a.source,a.ref,coord,id(w.patch),w.ring))
            active.append((a,w))
        if active:
            self.slots[tuple(tag)].append((case,active))

    def finish(self,verifier,record):
        saved = record.case
        verifier.continuous = False
        for key,group in self.slots.items():
            if record.omit_sections():
                break
            bid,p = key[:2]
            try:
                self._solve(verifier,record,bid,p,group)
            except Exception as exc:
                from .stress import _error
                record.case = group[0][0]
                for check in ("section_plane","section_cylinder"):
                    record(check,p,_error(exc),
                           member=p,body=bid,parts=[p])
        record.case = saved

    def _solve(self,verifier,record,bid,p,group,verified=()):
        # Always use a real phase as the witness. Variation bounds are only
        # proof aids and are never reported as a measured overload.
        def measure(case):
            return sum(abs(w.T)+w.partial_arm_moment for _,w in case[1])
        case,base = max(group,key=measure)
        actions = []
        variable = False
        for i,(a,w) in enumerate(base):
            others = [row[i] for _,row in group]
            dF = max(hypot(*(q.force[1:]-a.force[1:])) for q,_ in others)
            dT = max(abs(t.T-w.T) for _,t in others)
            # The group key already includes the exact contact coordinates.
            variable |= (dT > 0. or (w.patch is not None and dF > 0.))
            act = copy(a)
            act.variation = Variation(force=dF,twist=dT)
            actions.append(act)
        provisional = bool(record.policy and len(group)>1 and variable)
        trial = _Capture(record.state,case,provisional,verified)
        trial.certify = record.certify
        verifier._section(trial,bid,p,actions)
        # A bound alone never disproves compliance. A real failed cut of
        # the selected phase does, and P has no numeric worst-cut points.
        if record.policy and record.state == "P" and record.state not in record.ctx.duty:
            failures = [(check,key,ans,kw) for check,key,ans,kw in trial.rows
                        if not ans["ok"] and not ans.get("unresolved") and not ans.get("split_group")]
            if failures:
                record.case = case
                for check,key,ans,kw in failures:
                    record(check,key,ans,**kw,parking_cases=1)
                record.omit_sections()
                return
        if len(group)>1 and variable and any(not ans["ok"] for _,_,ans,_ in trial.rows):
            if provisional:
                # A family already proved for the parent covers every
                # descendant. Only the other family still needs work.
                verified = set(verified)
                record.case = case
                for check,key,ans,kw in trial.rows:
                    if ans.get("ok") and ans.get("certified_by_bound"):
                        verified.add(check)
                        record(check,key,ans,**kw,parking_cases=len(group))
                left,right = _split(group)
            else:
                m = len(group)//2
                left,right = group[:m],group[m:]
            self._solve(verifier,record,bid,p,left,verified)
            if not record.omit_sections():
                self._solve(verifier,record,bid,p,right,verified)
            return
        record.case = case
        for check,key,ans,kw in trial.rows:
            record(check,key,ans,**kw,parking_cases=len(group))
