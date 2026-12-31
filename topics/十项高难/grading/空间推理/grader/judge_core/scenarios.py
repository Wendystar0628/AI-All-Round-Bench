"""Paired operating histories. Only the two public paths enter the exam pack."""
from collections import defaultdict,Counter
from copy import copy
import numpy as np
from common import settings,condition
from machine.model import solid
from machine.motion import Track,drive_sources,control_inputs,settings as public_settings
from machine import drive
from simulation.material import Product
from judge_core.match import canonical,host,joint


# Positive limits are in the physical direction of the reference joint. These
# are interventions, never extra movement installed on the submitted machine.
SHORT_LIMITS = {
    'ring_limit': ('ph.8.arm', 0.),
    'fast_off': ('ph.3.fork', 0.),
    'stroke_limit': ('ph.2.push', 22.),
    'bolt_limit': ('bolt.open', 28.),
    'flip_limit': ('flip.in', 45.),
}
FEED_LIMITS = {'cold44': 44., 'cold62': 62.}
WITH_STOCK = ('run', 'cold', 'cold44', 'cold62', 'flip_limit')
CYCLE = 2880.

def scenario(name,stops,bars=None):
    return dict(id=name,stops=stops,bars=bars if bars is not None else [[704,i] for i in range(8)])

def additional():
    out={}
    def add(name,stops,bars=None):
        out[name]=condition(scenario(name,stops,bars))
    for name,pull in [('hang',2.3),('one',5.6),('full',9.5)]:
        add(name,[[0,0,0],[1332,0,0],[1332,8.9,0],[1332,0,0],[2880,0,0],
                  [3600,0,0],[3600,0,pull],[3600,0,0],[6480,0,0],[9360,0,0]])
    # Each of the eight tail sensors is exercised during 'enough'. Only slot
    # 6 differs between trials. It reaches the feeler after two index moves.
    for name,stock in [('short',49),('enough',98)]:
        add(name,[[0,0,0],[8*CYCLE,0,0]],[[stock if i==6 else 98,i] for i in range(8)])
    for name in ('cold',*FEED_LIMITS):
        add(name,[[0,0,0],[19*CYCLE,0,0]],[[704,0] for i in range(8)])
    return out

def routes():
    result={r['id']:r for r in public_settings()['paths']}
    run=next(r for r in settings()['paths'] if r['id']=='run')
    result['run']=run
    result.update(additional())
    result.update({name:dict(run,id=name) for name in SHORT_LIMITS})
    if len(result)!=16:raise ValueError('试驱计划未覆盖16项')
    return result

class Registry:
    def __init__(self,m,mapping=None,*,max_step=6.,limit_cycle=1):
        self.m=m;self.mapping=mapping
        self.routes=routes()
        self.max_step=max_step
        if not 1<=limit_cycle<=19:raise ValueError('限位窗口超出长程')
        self.limit_cycle=limit_cycle
        self._t={};self._p={};self.stops={}
        self._roots={};self._bounds={};self._resolved={}
        self._aux={};self._solved=Counter();self.unavailable={}
        self.material=defaultdict(list)
        for p in m.parts:
            if p not in m.bad:self.material[host(m,p)].append(p)

    def physical(self,axis,value):
        M=self.mapping
        if M is None:return axis,value
        if axis not in M.bodies:return None,None
        return M.bodies[axis],M.sign[axis]*value

    def trial_options(self,key):
        if key not in SHORT_LIMITS and key not in FEED_LIMITS:return {}
        feed=key in FEED_LIMITS
        axis,value=('advance',FEED_LIMITS[key]) if feed else SHORT_LIMITS[key]
        u,x=self.physical(axis,value)
        if u is None:
            self.unavailable[key]=axis
            return None
        lo,hi=min(0.,x),max(0.,x)
        if feed:
            end=self.limit_cycle*CYCLE
            return dict(windows={u:[(end-CYCLE,end,lo,hi)]})
        return dict(limits={u:(lo,hi)})

    def tr(self,key):
        if key=='latch':key='operation_2'
        if key not in self._t:
            opts=self.trial_options(key)
            if opts is None:
                # A missing target does not manufacture a new free baseline.
                # Mark it unexercised and retain the free signal for diagnostics.
                return self.tr('cold' if key in FEED_LIMITS else 'run')
            # The normal run used for working-surface identification is also
            # the one used to measure motion, carry stock and check clearance.
            normal=getattr(self.mapping,'normal',None)
            if key=='run' and normal is not None and self.max_step==6.:
                self._t[key]=normal
            else:
                self._t[key]=Track(self.m,self.routes[key],max_step=self.max_step,**opts)
            self._solved[key]+=1
        return self._t[key]

    def products(self,key):
        if key not in self._p:
            t=self.tr(key)
            if key in self.unavailable:return self.products(t.path['id'])
            if 'bars' not in t.path:raise ValueError('公开试驱不含工件初态')
            self._p[key]=Product(t)
        return self._p[key]

    def prepare(self):
        for k in self.routes:self.tr(k)
        for k in WITH_STOCK:self.products(k)
        if self.mapping is None:
            for k in (*SHORT_LIMITS,*FEED_LIMITS):
                u=SHORT_LIMITS[k][0] if k in SHORT_LIMITS else 'advance'
                normal=self.tr('run' if k in SHORT_LIMITS else 'cold')
                if np.max(abs(normal.q[u]-self.tr(k).q[u]))<1.e-6:
                    raise ValueError('未触发标准限位 '+k)
        return self

    def counts(self):
        return dict(planned=len(self.routes),distinct=len(self._t),solves=sum(self._solved.values()),
                    cases=dict(self._solved),products=sorted(self._p),
                    unexercised=dict(self.unavailable),counterfactuals=len(self._aux),extra_stops=len(self.stops))

    def restricted(self,route,limit,retain):
        if route=='run' and not retain:
            for k in SHORT_LIMITS:
                if self.trial_options(k)==dict(limits=limit):return self.tr(k)
        key=route,tuple(sorted(limit.items())),tuple(sorted(retain.items()))
        if key not in self.stops:
            self.stops[key]=Track(self.m,self.routes[route],max_step=self.max_step,limits=limit,retain=retain)
        return self.stops[key]

    def counterfactual(self,track,override):
        # Used only to corroborate a suspected invalid mechanical bypass.
        key=(track.path['id'],tuple(sorted((k,np.asarray(v,dtype=float).tobytes()) for k,v in override.items())))
        if key not in self._aux:
            self._aux[key]=Track(self.m,track.path,max_step=self.max_step,override=override,
                                 **self.trial_options(track.path['id']))
        return self._aux[key]

    def roots(self,key):
        """Reachability through actual material in this particular operation."""
        if key in self._resolved:return self._resolved[key]
        t=self.tr(key)
        blocked=t.broken.union(drive.separated(t,self.material))
        graph=frozenset(blocked),tuple(t.drivers.items())
        if graph not in self._roots:
            self._roots[graph]={p:drive.reachable(self.m,u,blocked,self.material) for p,u in t.drivers.items()}
        self._resolved[key]=self._roots[graph]
        return self._roots[graph]
    def bounds(self,u):
        """World envelopes and radial support, in the common installed pose.

        A rotating tube can have an invariant silhouette. Its material still
        travels, measured about its own bearing axis, never around a parent.
        """
        if u not in self._bounds:
            m=self.m;boxes=[];radius=0.
            rot=joint(m,u)[0]=='r'
            if rot:
                i='xyz'.index(joint(m,u)[1])
                basis=m.rest[u][:3,[(i+1)%3,(i+2)%3]].T
            for p in self.material[u]:
                box=np.asarray(solid(m.parts[p]['g']).bounding_box())
                T=m.home[p];centre=T[:3,:3]@((box[:3]+box[3:])*.5)+T[:3,3]
                half=(box[3:]-box[:3])*.5
                extent=abs(T[:3,:3])@half
                boxes.append((centre-extent,centre+extent))
                if rot:
                    offset=abs(basis@(centre-m.rest[u][:3,3]))
                    radius=max(radius,float(np.max(offset+abs(basis@T[:3,:3])@half)))
            self._bounds[u]=(np.asarray(boxes),radius)
        return self._bounds[u]
    def gap(self,u,sources):
        """Nearest box separation. Only an exclusion test for ideal pairs."""
        a=self.bounds(u)[0]
        best=None
        for v in sources:
            b=self.bounds(v)[0]
            if not len(a) or not len(b) or len(a)*len(b)>50000:continue
            d=np.maximum(a[:,None,0]-b[None,:,1],b[None,:,0]-a[:,None,1])
            gap=float(np.linalg.norm(np.maximum(d,0.),axis=2).min())
            best=gap if best is None else min(best,gap)
            if best==0.:break
        return best

def upstream(m,k,*,control=False):
    fn=control_inputs if control else drive_sources
    seen={k};queue=[k]
    for x in queue:
        if x not in m.bodies:continue
        for p in fn(m,x):
            if p not in seen:seen.add(p);queue.append(p)
    return seen-{k}

class Trial:
    def __init__(self,mapping,ref):
        self.M=M=mapping;self.R=ref;self.A=Registry(M.ans,mapping=M,max_step=ref.max_step,limit_cycle=ref.limit_cycle)
        self.power={};self.ports={};self.observable={};self.travel=self.observable
        t=self.A.tr('run')
        for port,axis in t.drivers.items():
            root=M.reverse.get(axis)
            if root in (None,'world') or M.ref.bodies[root].get('law',{}).get('port')!=port:continue
            if M.edges[root]<=0:continue
            self.ports[port]=axis
            self.power[port]=self.A.roots('run')[port]
        self.all=set().union(*self.power.values())
    def signal(self,t,k):
        M=self.M;u=M.bodies.get(k)
        if u is not None and u not in t.broken and self.live_ports(t.path['id'],u):
            return M.sign[k]*t.q[u]
        return None
    def live_ports(self,key,u):
        return sorted(p for p,axes in self.A.roots(key).items() if p in self.ports and u in axes)
    def confidence(self,k):
        # Compatibility for paired trials. No geometry or topology discount.
        return float(self.M.bodies.get(k) in self.all)
    def freeze_sources(self,key,u,sources):
        """Clamp the submission's immediate mechanical inputs in a private copy.

        Leave controls and stops unchanged. No reference displacements or
        upstream identities are needed, including for a different linkage.
        """
        act=self.A.tr(key)
        t=copy(act)
        t.q=act.q.copy()
        t.blocked={};t.tested={}
        t.frames=dict(getattr(act,'frames',{}))
        t.obstructed={};t.clamped={}
        law=t.m.bodies[u]['law']
        if law['k']=='gear' and 'frame' in law:
            # The mesh input is the pinion *relative to its carrier*.
            sources=[*sources,law['frame']]
        for v in sources:
            t.q[v]=np.full_like(act.z,act.q[v][0])
        try:
            with np.errstate(all='raise'):
                q=t.evaluate(u,law)
            if q.shape!=act.z.shape or not np.isfinite(q).all():return None
            return q
        except (ValueError,KeyError,IndexError,TypeError,ArithmeticError):
            return None
