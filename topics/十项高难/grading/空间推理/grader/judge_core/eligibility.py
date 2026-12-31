"""Whole-file decisions. A small motion error or a failed workpiece is never a veto."""
from __future__ import annotations

from collections import Counter
import networkx as nx
import numpy as np

from machine.model import solid
from machine import drive
from machine.linkage import planetary
from machine.motion import control_inputs
from .interventions import translated
from .match import canonical
from .scenarios import drive_sources
from machine.playback import validate_playback


def preview(tr):
    """Check the actual player meshes and both public histories in memory."""
    return validate_playback(tr.M.ans,[tr.A.tr(name) for name in ('operation_1','operation_2')])


class Paths:
    """Separate the actual transmission from all observed dependencies, including stops."""
    def __init__(self, m, t):
        self.m=m
        # Fold fixed subdivisions only. A sensor can block a shaft but cannot turn it.
        self.parts=drive.groups(m)
        self.gaps=drive.separated(t,self.parts)
        self.moving=set(drive.driven(t,self.parts,self.gaps))
        self.drive=nx.DiGraph()
        self.control=nx.DiGraph()
        for k in m.order:
            if k in t.broken:continue
            v=canonical(m,k)
            self.drive.add_node(v)
            for graph,refs in ((self.drive,drive_sources),(self.control,control_inputs)):
                for src in refs(m,k):
                    if src not in m.bodies or src in t.broken:continue
                    u=canonical(m,src)
                    if u!=v:graph.add_edge(u,v)
        self.control.add_nodes_from(self.drive)
        self.ports={name:canonical(m,k) for name,k in t.drivers.items() if k not in t.broken}
        self.power=self.ports.get('power')
        # Keep the declared graph as evidence for investigating shortcuts.
        # Only physically possible edges carry power in the effective graph.
        self.driven=drive.reachable(m,self.power,t.broken.union(self.gaps),self.parts)-{self.power}
        self.dominators=nx.immediate_dominators(self.drive,self.power) if self.power in self.drive else {}

    def summary(self):
        return dict(power_edges=self.drive.number_of_edges(),
                    control_only_edges=sum(not self.drive.has_edge(u,v) for u,v in self.control.edges),
                    reachable=len(self.driven),ports=self.ports,separated=list(self.gaps.values()))

    def visible_driven(self,t,display):
        if self.power not in display['moving']:return []
        return sorted(self.moving.intersection(display['moving']))

    def separated(self,t,src,dst):
        """Positive separation of all material at a moving sample. A close pair proves nothing."""
        q=t.q[dst];i=int(np.argmax(np.abs(np.diff(q))))
        world=t.world(i)
        def bounds(k):
            boxes=[]
            for p in self.parts[k]:
                s=solid(self.m.parts[p]['g'])
                box=np.asarray(s.bounding_box())
                T=self.m.place(p,world)
                c=T[:3,:3]@((box[:3]+box[3:])*.5)+T[:3,3]
                h=abs(T[:3,:3])@((box[3:]-box[:3])*.5)
                boxes.append((c-h,c+h))
            return np.array(boxes)
        if not self.parts[src] or not self.parts[dst]:return None
        # Fail open when a large union would exceed the budget for a veto.
        if len(self.parts[src])*len(self.parts[dst])>50000:return None
        a,b=bounds(src),bounds(dst)
        sep=np.maximum(a[:,None,0]-b[None,:,1],b[None,:,0]-a[:,None,1])
        gap=float(np.linalg.norm(np.maximum(0.,sep),axis=2).min())
        return dict(frame=i,gap_lower_mm=gap) if gap>2. else None


def verified(M,*keys):
    """A reference role is usable for a veto only with independent mounting evidence."""
    return all(k in M.bodies and M.joint_fit.get(k,0.)>=.75 and
               M.present.get(k,0.)>=.33 and M.body_score(k)>=.30 for k in keys)


def fixed_ratio_carrier(tr,row):
    """An output rigidly fused to another shaft may have no separate mapped axis.
    Locate it independently from the physical planet pins and recheck the mesh.
    """
    M=tr.M;m=M.ans
    ref=M.ref.bodies[row['output']]['law']
    if ref['k']!='planetary':return
    keys=[ref['sun'],ref['ring'],*ref['pads']]
    if not all(k in M.parts and min(M.form[k],M.seats[k])>.85 for k in keys):return
    sun,ring,*pads=(M.parts[k] for k in keys)
    wheel=m.owner(pads[0])
    if wheel not in m.base:return
    carrier=m.base[wheel]
    if (carrier not in m.bodies or m.bodies[carrier].get('law',{}).get('k')
            not in ('shaft','mesh','lever','gear','gate')):return
    if any(m.owner(k) not in m.bodies for k in [sun,ring,*pads]):return
    test=tr.A.tr(row['case'])
    held=tr.A.restricted(row['case'],*translated(tr,row['limits'],row['retain']))
    if carrier in test.broken or carrier in held.broken or np.ptp(test.q[carrier])<1.:return
    spec=dict(sun=sun,ring=ring,pads=pads)
    try:
        change=float(np.max(abs(planetary(test,carrier,spec)-planetary(held,carrier,spec))))
    except ValueError:
        return
    seen=float(np.max(abs(test.q[carrier]-held.q[carrier])))
    if change>1. and seen<1.e-7*change:
        return dict(carrier=carrier,sun=sun,ring=ring,planets=pads,required_delta=change,measured_delta=seen)


def latch_effect(tr,paths,axis,test,peak,returned):
    """A returning handle alone says nothing about whether an interlock was bypassed."""
    M=tr.M
    downstream=nx.descendants(paths.control,axis).intersection(paths.driven)
    # A second, independent holding device is an allowed design. Only count
    # actual extra movement after return which disappears under retention.
    targets=sorted((M.reverse[k],k) for k in downstream if k in M.reverse and
                   k not in test.broken and verified(M,M.reverse[k]))
    if not targets:return None
    retained=test.q[axis].copy()
    retained[peak:]=retained[peak]
    held=tr.A.counterfactual(test,override={axis:retained})
    for role,b in targets:
        if b in held.broken:continue
        q=test.q[b][returned:];r=held.q[b][returned:]
        scale=float(np.ptp(q))
        if scale<1.e-4:continue
        change=float(np.max(abs((q-q[0])-(r-r[0]))))
        if change>.1*scale and np.ptp(r)<.9*scale:
            return dict(downstream=role,driven_body=b,free_span=scale,
                        retained_span=float(np.ptp(r)),response=change)


def forbidden_motion(tr,row,u,v):
    """Require real output travel while the guard is constrained and the target is still."""
    free=tr.A.tr(row['case'])
    held=tr.A.tr(row['restricted'])
    if u in held.broken or v in held.broken:return
    blocked=abs(free.q[v]-held.q[v])>1.e-6
    target=tr.R.tr(row['restricted']).q[row['output']]
    active=blocked[1:] & blocked[:-1] & (abs(np.diff(target))<1.e-7)
    travel=abs(np.diff(held.q[u]))
    forbidden=float(travel[active].sum())
    # A slot may still have its small seating correction after removal of
    # the actual interlock. That correction cannot stop the indexing stroke.
    law=tr.M.ans.bodies[u]['law']
    bound=0.
    if law['k']=='slot' and 'trim' in law:
        pad,_,_,stroke,amount=law['trim']
        if pad==v:
            delta=np.clip(free.q[v]/stroke,0,1)-np.clip(held.q[v]/stroke,0,1)
            bound=float(abs(amount)*np.max(abs(delta)))
    need=row['target_change']
    if row['observed_change']>bound+1.e-7*need or forbidden<=bound+.25*need:return
    first=np.flatnonzero(active & (travel>1.e-7))
    if len(first):
        return dict(forbidden_motion=forbidden,first_forbidden=int(first[0]+1),trim_bound=bound)


def violations(tr,probes,paths,review):
    M=tr.M;m=M.ans;ref=M.ref
    for port,n in Counter(b['law']['port'] for b in m.bodies.values()
                          if b.get('law',{}).get('k')=='input').items():
        if n>1:yield dict(code='duplicate_input',port=port,count=n)
    t=tr.A.tr('run')
    gaps={'operation_1':paths.gaps}
    for axis,u in M.bodies.items():
        if u=='world' or u in t.broken:continue
        actual=m.bodies[u].get('law',{});expected=ref.bodies[axis]['law']
        if not actual:continue
        kind=actual['k'];leg=expected['k']
        if leg=='input':continue
        if kind=='input':continue
        route,reach=max(((name,float(np.ptp(tr.A.tr(name).q[u]))) for name in
                         ('run','latch','cold')),key=lambda x:x[1])
        if reach<1.e-6:continue
        if axis=='hold' and verified(M,axis):
            # A genuinely maintained latch does not retrace the hand stroke when released.
            deps=nx.ancestors(paths.control,u)
            if paths.ports.get('port_B') in deps and paths.ports.get('port_C') not in deps:
                test=tr.A.tr('hang');y=test.q[u]
                i,j,h=test.marks[1:4]
                if (j-i==h-j and np.ptp(y[i:h+1])>1.e-6 and abs(y[-1])<1.e-7
                        and np.allclose(y[i:j+1],y[j:h+1][::-1],atol=1.e-7,rtol=1.e-6)):
                    effect=latch_effect(tr,paths,u,test,j,h)
                    if effect:
                        yield dict(code='direct_latch',output=axis,body=u,case='hang',
                                   travel=reach,released=float(y[h]),held=float(y[-1]),**effect)
        # A missing reference gear or omitted handle lever is a local mismatch.
        # Only a live scalar shortcut can be investigated as fictitious transmission.
        if kind not in ('shaft','mesh','lever','range','gate') or 'src' not in actual:continue
        src=canonical(m,actual['src'])
        empty=[]
        while src not in paths.parts and src in paths.drive and paths.drive.in_degree(src)==1:
            if src in empty:break
            empty.append(src);src=next(paths.drive.predecessors(src))
        origin=M.reverse.get(src)
        truth={canonical(ref,z) for z in drive_sources(ref,axis)}
        direct=src==paths.power and 'power' not in truth and paths.dominators.get(u) in [src,*empty]
        mesh=leg in ('gear','mesh') and kind=='mesh' and origin in truth
        if not (direct or mesh):continue
        if not verified(M,axis) or not origin or origin=='world' or not verified(M,origin):
            review.append(dict(code='uncertain_pair',output=axis,body=u,source=src,relation=kind))
            continue
        track=tr.A.tr(route)
        if u in track.broken or src in track.broken:continue
        # Confirm the live output really copies that source. A switched or
        # independent alternative train cannot be rejected from its name.
        x=track.q[src];y=track.q[u]
        d=float(x@x)
        if not d:continue
        ratio=float(x@y)/d
        if not np.allclose(y,ratio*x,atol=1.e-6,rtol=1.e-6):continue
        if kind=='mesh' and not empty:
            # One snapshot can catch a legitimate disengagement. A veto
            # requires separation throughout the operation.
            if route not in gaps:gaps[route]=drive.separated(track,paths.parts)
            broken=gaps[route].get(u)
            gap=dict(gap_lower_mm=broken['gap_lower_mm']) if broken else None
        else:
            gap=paths.separated(track,src,u)
        if mesh and not direct:
            if not gap or empty:continue
            # An unfinished pair only loses its branch. For a fictitious
            # train, also prove that a real load responds to this very link.
            loads=[k for k in sorted(nx.descendants(paths.drive,u))
                   if k in paths.parts and k not in track.broken and k in M.reverse
                   and verified(M,M.reverse[k]) and np.ptp(track.q[k])>1.e-5]
            if not loads:continue
            stopped=tr.A.counterfactual(track,override={u:np.full_like(y,y[0])})
            load=next((k for k in loads if k not in stopped.broken and
                       np.ptp(track.q[k]-stopped.q[k])>1.e-5),None)
            if not load:continue
            gap['driven_body']=load
        if gap is None:
            if direct:review.append(dict(code='alternative_drive',output=axis,body=u,source=src,relation=kind))
            continue
        yield dict(code='direct_drive' if direct else 'missing_mesh',output=axis,body=u,
                   driver=origin,source=src,intermediates=empty,relation=kind,
                   case=route,travel=reach,ratio=ratio,**gap)
    # Only a paired stop with a verified independent moving branch can prove bypass.
    for row in probes:
        if len(row['guards'])!=1 or row['parallel_motion']<.87:continue
        axis=row['output'];barrier=row['guards'][0];stop=barrier['axis']
        if (min(barrier['free'],barrier['held'])<.86 or
            barrier['delta']<.80*barrier['expected']):continue
        if verified(M,stop,row['parallel']):
            gearing=fixed_ratio_carrier(tr,row)
            if gearing:
                yield dict(code='bypass',label=row['label'],case=row['case'],output=axis,stop=stop,
                           guard=M.bodies[stop],stop_delta=barrier['delta'],**gearing)
                continue
        if row['baseline']<.94:continue
        if not row['safety'] and row['observed_change']>1.e-7*row['target_change']:continue
        u=M.bodies.get(axis);v=M.bodies.get(stop)
        if not u or not v or u not in paths.drive or v not in paths.drive:continue
        a=tr.A.tr(row['case'])
        if np.ptp(a.q[u])<.25*row['target_change']:continue
        evidence=dict(label=row['label'],case=row['case'],output=axis,stop=stop,
                      body=u,guard=v,parallel=row['parallel'],stop_delta=barrier['delta'],
                      expected=row['target_change'],observed=row['observed_change'])
        if not verified(M,axis,stop,row['parallel']):
            review.append(dict(code='uncertain_stop',**evidence))
            continue
        # A guard can also act indirectly on a brake or clutch. Ignore the
        # direct edge when asking whether that alternative actually exists.
        linked=nx.has_path(paths.drive,v,u)
        checks=m.bodies[u].get('law',{}).get('checks',[])
        alternate=nx.restricted_view(paths.control,[],[(v,u)])
        via=nx.has_path(alternate,v,u)
        found=[(lo,hi) for x,lo,hi in checks if x==v]
        empty=bool(found and all(lo<=float(a.q[v].min()) and hi>=float(a.q[v].max()) for lo,hi in found))
        if row['safety']:
            if (not found or empty) and not via and not linked:
                forbidden=forbidden_motion(tr,row,u,v)
                if forbidden:
                    yield dict(code='missing_guard',tautology=empty,**evidence,**forbidden)
        elif not linked and not nx.has_path(paths.control,v,u):
            # A different upstream design (e.g. a bistable with its own
            # threshold) may omit a reference lever. Deduct locally.
            review.append(dict(code='alternative_path',**evidence))


def inspect(tr,probes):
    m=tr.M.ans
    display=preview(tr)
    # The published minimum is tested at the same initial state as check.exe.
    # Only the additional operating trials apply the private channel presets.
    t=tr.A.tr('operation_1')
    paths=Paths(m,t)
    driven=paths.visible_driven(t,display)
    faults=[];review=[]
    if m.load_errors:faults.append(dict(code='load',errors=list(m.load_errors[:8])))
    if not display['renderable']:faults.append(dict(code='display',reason=display['reason']))
    if not driven:faults.append(dict(code='run',reason='未测到真实从动件的正常运动'))
    faults.extend(violations(tr,probes,paths,review))
    return dict(eligible=not faults,violations=faults,display=display,driven=driven,
                review=review,paths=paths.summary())
