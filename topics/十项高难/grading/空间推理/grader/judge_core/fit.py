"""Local clearance witnesses at sampled changes of the machine's critical motions."""
from collections import defaultdict
import numpy as np

from tools.interfaces import Scan
from .curves import linear
from .match import host

# Count distinct solid intersections, independently of the process time limit.
# A normal two-cycle path has 961 samples. Eight spinning sleeves can meet the
# same index wheel in eight different poses at every sample (8 * 961 = 7688).
# Preserve their actual facets and small volume changes, with room for other pairs.
BUDGET=8192
MOVES=('drum','take.slide','eject.rod','flip.lift','flip.out','flip.lower','flip.left')
FEATURES=('roller.index','drum.star','drum.lock','advance.roller','draw.roller','orient.pin.roller',
          'flip.pin','flip.follower','flip.link','flip.socket.0','flip.socket.1')


def windows(tr):
    """Both endpoints of every active step, including mistimed submitted strokes."""
    t=tr.A.tr('run')
    active=np.zeros(t.count-1,dtype=bool)
    for k in MOVES:
        for track,u in ((tr.R.tr('run'),k),(t,tr.M.bodies.get(k))):
            if u in track.q:
                active|=abs(np.diff(track.q[u]))>1.e-7
    frames=np.flatnonzero(active)
    return np.unique(np.r_[0,frames,frames+1,t.count-1]).tolist()


def inspect_samples(track,ids,frames):
    """Mask only probe endpoints. Every submitted solid remains an obstacle."""
    risk=defaultdict(float)
    first={}
    if not ids:return risk,first,0
    scan=Scan(track.m,True,ids)
    for hit in scan.frames(track,frames,fast=True,budget=BUDGET,sweep_boxes=True):
        # Crossing surfaces and fully enclosed material both reach
        # the same exact solid intersection. Touch alone has no volume.
        severity=min(1.,hit['volume']/160.,hit['frac']/.12)
        if severity<=.02:continue
        for p in hit['pair'].split('|'):
            if p in ids:
                first.setdefault(p,hit)
                risk[p]=max(risk[p],severity)
    if scan.stats['exhausted']:
        raise ArithmeticError(f'净空精检未完成，正常工况第 {scan.exhausted_frame} 帧已用尽 {BUDGET} 次实体求交')
    return risk,first,scan.stats['csg']


def examine(tr,book):
    M=tr.M
    probes=[(M.group(p),p,None) for p in FEATURES if p in M.ref.parts]
    probes.extend((M.group(k),w['part'],k) for k,w in M.ref.work.items())
    chosen={}
    for group,p,work in probes:
        u=M.parts.get(p)
        if not u or u in M.ans.bad or (work and work not in M.work):continue
        k=host(M.ref,p)
        if host(M.ans,u)!=M.bodies.get(k):continue
        if k=='world':
            # The fixed shoe needs both a supported surface and an
            # approaching mechanism. A stationary shell has no clearance run.
            value=min(getattr(M,'support_quality',{}).get(u,0.),tr.observable.get('flip.lower',0.))
        else:
            value=tr.observable.get(k,0.)
        chosen[p]=(u,value)
    ids={u for u,value in chosen.values() if value>0.}
    frames=windows(tr)
    risk,first,csg=inspect_samples(tr.A.tr('run'),ids,frames)
    for group,p,work in probes:
        u,value=chosen.get(p,(None,0.))
        checked=u in ids
        evidence={}
        if u is None:evidence.update(state='missing',reason='未匹配到对应安装件或工作面')
        elif not checked:evidence.update(state='missing',reason='缺少有效运动或支承，无法核验让位')
        q=linear(risk.get(u,0.),(.02,.44))
        book.add(group,'F','clear/'+p,min(q,value),.09,kind='clearance',quality_when_clear=value,
                 part=u,intrusion=risk.get(u,0.) if checked else None,first=first.get(u),
                 coverage=float(checked),checked=checked,**evidence)
    return dict(frames=frames,checked_frames=frames if ids else [],budget_reached=False,
                verified=len(ids),identified=len(chosen),expected=len(probes),continuous=False,
                interval_check='aligned_box_translation',
                examples=list(first.values())[:20],booleans=csg,
                complete=not first and len(ids)==len(probes))
