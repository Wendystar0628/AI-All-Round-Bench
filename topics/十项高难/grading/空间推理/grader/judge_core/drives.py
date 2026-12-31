"""Progress along an actual driven path. Every family has a fixed denominator."""
from collections import Counter
from copy import copy
import math,re
import numpy as np
from machine.motion import control_inputs
from .curves import linear as quality,linears as qualities
from .match import canonical,joint,pair_contact
from .scenarios import drive_sources

def family(k):
    # A repeated head, jaw, satellite or whole phase module never gets
    # a larger budget just because a component was split into more pieces.
    return re.sub(r'(?<=\.)\d+(?=\.|$)','*',k)

def travel(ref,ans,rot=False):
    """A zero or reversed stroke cannot be rewarded for a long common rest."""
    if ans is None:return 0.
    extent=float(np.ptp(ref))
    if extent<1.e-7:raise ValueError('缺少有效的基准激励')
    scale=2. if rot else .55
    active=float(np.ptp(ans))
    if active<=1.e-9:return 0.
    # Compare increments, occupied positions and final registration. Downsample
    # the trace by lag windows, retaining the worst local transition as well.
    r=active/extent
    coverage=min(1.,min(r,1./r)/.965)
    coverage=coverage*(2-coverage)
    lag=max(1,min(12,len(ref)//80))
    d=ref[lag:]-ref[:-lag];u=ans[lag:]-ans[:-lag]
    mask=abs(d)+abs(u)>max(1.e-7,np.max(abs(d))*.005)
    if not np.any(mask):return 0.
    da,db=d[mask],u[mask]
    dot=float(da@db)
    norm=float(np.linalg.norm(da)*np.linalg.norm(db))
    correlation=min(1.,max(-1.,dot/max(norm,1.e-15)))
    cosine=max(0.,correlation)
    amount=float(np.max(abs(da)))
    steps=qualities(db-da,(max(.025*amount,.16*scale),max(.245*amount,.75*scale)))
    speed=float(np.mean(steps))
    # Preserve a local phase scale across multiple revolutions.
    p=min(360.,extent) if rot else extent
    band=max(.018*p,scale);limit=max(.16*p,3*scale)
    err=abs(ans-ref)
    mask_pos=(abs(ref-ref[0])+abs(ans-ans[0])>.015*extent)
    position=float(np.mean(qualities(err[mask_pos],(band,limit)))) if np.any(mask_pos) else 0.
    peak=quality(np.max(err),(band*2,limit*2))
    direction=min(1.,max(0.,(1.+correlation)/.999))
    if correlation< -1.+1.e-12:direction=0.
    # A timely stroke, correct travel and registration are distinct observations.
    # There is no credit for a reversed or parked actuator. A lagged stroke
    # can keep the amplitude contribution, never the timing contribution.
    final=quality(err[-1],(band,limit))
    score=coverage*direction*(.12+.24*min(1.,cosine/.97)+.18*speed+.26*position+.10*peak+.10*final)
    return float(np.clip(score,0,1))

def fidelity(a,b,scale,rot=False):
    if b is None:return 0.
    x=max(.5 if not rot else 2.,.025*min(scale,360.))
    y=max(x*4,.20*min(scale,360.))
    d=abs(a-b)
    return float(.55*np.mean(qualities(d,(x,y)))+.45*quality(np.max(d),(1.5*x,1.5*y)))

def compare(tr,k,ref,answer):
    return travel(ref,answer,joint(tr.M.ref,k)[0]=='r')

# Only this axis' distinguishable displacement is shared. The system
# averages are diagnostics and never enter a score.
RESOLUTION_MM=.8
LOCAL={'contact':.40,'transfer':.35,'relation':.25}
BASIC={'reachable':.10,'direction':.15,'stroke':.20,'intermittence':.15,
       'period':.15,'step':.15,'endpoint':.10}

def _portion(a,b,tolerance=.04):
    """A relative measure with a small band for discretisation, zero at rest."""
    if min(a,b)<=0:return 0.
    return quality(abs(a-b)/max(a,b),(tolerance,1.))

def _motion(span,radius=None):
    # A chord, rather than accumulated distance, suppresses repeated jitter.
    mm=span if radius is None else 2.*radius*math.sin(math.radians(min(span,180.))*.5)
    return mm,min(1., mm/RESOLUTION_MM)

def _pattern(q):
    """Coarse stroke statistics, independent of the input angle of a stroke.

    Split at rests and reversals. A movement crossing the boundary of a
    repeated run is a single stroke. Ignore tiny trim movements when counting
    strokes. Use the original unwrapped readings for range and end position.
    """
    span=float(np.ptp(q))
    d=np.diff(q)
    peak=float(np.max(abs(d)))
    if span<=1.e-9 or peak<=0.:return None
    velocity=abs(d)/peak
    duty=float(np.mean(np.minimum(1.,velocity/.004)))
    ids=np.flatnonzero(velocity>.002)
    starts=np.r_[0,np.flatnonzero((np.diff(ids)>2)|(d[ids[:-1]]*d[ids[1:]]<0))+1]
    strokes=np.add.reduceat(d[ids],starts)
    times=ids[starts].astype(float)
    if len(strokes)>1 and ids[0]+len(d)-ids[-1]<=2 and strokes[0]*strokes[-1]>0:
        strokes[-1]+=strokes[0]
        times=times[1:];strokes=strokes[1:]
    keep=abs(strokes)>.005*float(np.max(abs(strokes)))
    times=times[keep];strokes=strokes[keep]
    groups=[times[strokes>0],times[strokes<0]]
    intervals=[np.diff(x) for x in groups if len(x)>1]
    period=float(np.median(np.concatenate(intervals)))/len(d) if intervals else 1.
    return dict(balance=float((np.max(q)-q[0]-(q[0]-np.min(q)))/span),
                stroke=span,duty=duty,period=period,
                step=float(np.median(abs(strokes))),pulses=len(strokes),
                end=float(q[-1]-q[0]))

def basic(r,a,reachable,rot=False):
    """Compare separate basic actions. Never align or score individual frames."""
    x=_pattern(r);y=None if a is None else _pattern(a)
    if y is None:return dict.fromkeys(BASIC,0.),x,None
    direction=1.-min(1.,abs(x['balance']-y['balance'])/2.)
    stroke=_portion(x['stroke'],y['stroke'])
    intermittent=quality(x['duty']-y['duty'],(.035,.22))
    repeated=x['period']<1. and y['period']>=1.
    period=0. if repeated else quality(y['period']/x['period']-1.,(.05,.28))
    # Finishing a continuous turn at the correct total angle does not
    # demonstrate an individual step or a dwell.
    step=_portion(x['step'],y['step'])
    if x['duty']<.85 and y['pulses']==1:
        step=min(step,max(0.,(1.-y['duty'])/.15))
    scale=max(1.5 if rot else .4,min(360.,x['stroke'])*.04)
    endpoint=quality(x['end']-y['end'],(scale,scale*6.))
    return dict(reachable=float(reachable),direction=direction,stroke=stroke,
                intermittence=intermittent,period=period,step=step,endpoint=endpoint),x,y

def _local_gain(reg,key,u):
    """Only compare ratios across the same two bearings, without a phase."""
    t=reg.tr(key);m=reg.m
    e=m.bodies[u]['law']
    if e['k'] not in ('mesh','gear','shaft','rack','lever'):return None
    v=drive_sources(m,u)[0]
    inp=t.q[v]
    if e['k']=='gear' and 'frame' in e:inp=inp-t.q[e['frame']]
    if e['k']=='lever' and e.get('slack',0.):
        inp=np.sign(inp)*np.maximum(0.,abs(inp)-e['slack'])
    span=float(np.ptp(inp))
    if span<1.e-9:return None
    return canonical(m,v),float(np.ptp(t.q[u]))/span

def _contact(tr,key,k,u,sources):
    """Use solved physical constraints or the actual ideal-pair material.

    The solver checks geometry for slots, cams, links, gears and planetary
    meshes. Ideal links may span an implicit lever or engage after indexing.
    Allow that envelope without demanding the reference topology.
    """
    M=tr.M
    mech=M.ans.bodies[u]['law']
    kind=mech['k']
    measured=pair_contact(tr.A.tr(key),u)
    if measured is not None:
        return measured,dict(basis='surface')
    if kind in ('gear','slot','cam','rocker','tie','planetary','reader','rod','clutch','wrap','slotted','sliding','overrun'):
        return 1.,dict(basis='constraint')
    gap=tr.A.gap(u,sources)
    # Ideal shafts and levers may span a separation in the reference too.
    # A rolling mesh always requires the submitted pitch surfaces themselves.
    nearby=[canonical(M.ref,v) for v in drive_sources(M.ref,k)]
    active=[v for v in nearby if np.ptp(tr.R.tr(key).q[v])>1.e-9]
    room=0. if kind=='mesh' else (tr.R.gap(k,active or nearby) or 0.)
    fit=quality(None if gap is None else max(0.,gap-room),(1.5,8.+.1*room))
    if kind=='mesh':
        # Both claimed pitch surfaces must be reachable by actual material.
        radii=[tr.A.bounds(sources[0])[1],tr.A.bounds(u)[1]]
        for radius,field in zip(radii,('fromRadius','toRadius')):
            fit=min(fit,quality(max(0.,mech[field]-radius),(.8,4.)))
    return fit,dict(basis='ideal',gap_mm=gap,allowance_mm=room)

def _stopped_fraction(tr,key,u,sensor,unsafe):
    """Measure an inhibited stroke on a private copy of the local mechanism.

    The rest of the machine stays at the recorded coordinates. Follow additional
    relays between the two measured bearings, without feeding a new drum position
    back into the rest of the machine or relying on the names of submitted laws.
    """
    act=tr.A.tr(key)
    if u==sensor or sensor in act.broken or u in act.broken:return None
    m=act.m
    # Stop at the other independent measured coordinates. This also prevents a
    # second stop from impersonating one missing jaw on a common grip drive.
    graph={};queue=[u]
    for x in queue:
        if x in graph:continue
        graph[x]=set()
        for v in control_inputs(m,x):
            if v not in act.q or v in act.broken:continue
            if v==sensor:graph[x].add(v)
            elif v not in tr.M.reverse and v not in graph:
                graph[x].add(v);queue.append(v)
            elif v not in tr.M.reverse:graph[x].add(v)
    # Only recompute descendants of this sensor within the local subgraph.
    descendants={sensor}
    for _ in range(len(graph)):
        new={v for v,parents in graph.items() if parents & descendants}-descendants
        if not new:break
        descendants.update(new)
    if u not in descendants:return 1.
    t=copy(act)
    t.q=copy(act.q);t.frames=t.q.frames=dict(act.frames)
    t.masks=dict(act.masks);t.tested={};t.blocked={};t.obstructed={};t.clamped={}
    t.q[sensor]=np.full_like(t.z,unsafe)
    pending=descendants-{sensor}
    while pending:
        ready=[v for v in pending if graph[v].isdisjoint(pending)]
        if not ready:return None
        for v in ready:
            e=m.bodies[v].get('law')
            if not e:return None
            try:
                with np.errstate(all='raise'):
                    if e['k'] in ('slot','clutch'):t.masks[v]=t.ok(e.get('checks',()))
                    q=t.evaluate(v,e)
            except (ValueError,KeyError,IndexError,TypeError,ArithmeticError):
                return None
            if q.shape!=act.z.shape or not np.isfinite(q).all():return None
            t.q[v]=q
            pending.remove(v)
    return float(np.ptp(t.q[u])/np.ptp(act.q[u]))

def _guard_response(tr,key,k,u):
    """Pick a forbidden position actually attained by each measured stop.

    An observed motion already proves permission. Require suppression when the
    guarded axis is out of the safe range, even if both cams are normally timed
    so perfectly that the bad state never occurs at the moment of engagement.
    """
    M=tr.M
    law=M.ref.bodies[k]['law']
    rows=[]
    for i,(role,low,high) in enumerate(law.get('checks',law.get('enable',()))):
        flank=law['flanks'][i] if 'flanks' in law else 0.
        for donor in dict.fromkeys((key,'run','operation_2','cold','short')):
            ref=tr.R.tr(donor).q[role]
            below=low-float(ref.min());above=float(ref.max())-high
            if max(below,above)<=flank+1.e-6 or np.ptp(ref)<1.e-6:continue
            if not np.any((ref>=low-1.e-7)&(ref<=high+1.e-7)):continue
            axis=M.bodies.get(role)
            position=retained=None
            if axis is not None:
                actual=tr.signal(tr.A.tr(donor),role)
                if actual is not None and np.ptp(actual)>1.e-6:
                    # A very loose guard can block the extreme but permit a
                    # collision near entry. Keep one probe, at the first
                    # attained distance fully outside the permitted band.
                    if k in CRITICAL:
                        gap=np.maximum(low-actual,actual-high)-flank
                        outside=np.flatnonzero(gap>1.e-6)
                        if outside.size:
                            position=float(actual[outside[np.argmin(gap[outside])]])
                    else:
                        position=float(actual.min() if below>above else actual.max())
                    if position is not None:
                        retained=_stopped_fraction(tr,key,u,axis,position*M.sign[role])
            rows.append(dict(sensor=role,body=axis,donor=donor,position=position,
                             retained=retained,quality=quality(retained,'ratio')))
            break
    return rows

# A cut or an index is safe only if every required stop can inhibit it.
# These keys belong to the reference. Submitted axes are matched by Mapping.
CRITICAL = ('drum', 'cut.slide')


def interlock(book,checks):
    missing=[axis for axis in CRITICAL if not checks.get(axis)]
    if missing:
        book.add('safe','C','interlock',0.,budget='C4',state='missing',
                 reason='无法验证动作及联锁 '+', '.join(missing),axes=missing)
        return
    quality,axis,sensor=min((row['quality'],k,row['sensor'])
                            for k in CRITICAL for row in checks[k])
    book.add('safe','C','interlock',quality,budget='C4',axis=axis,sensor=sensor,
             counts={k:len(checks[k]) for k in CRITICAL})


def mechanism(tr,key,k):
    """Test this submitted joint on its own actual upstream bodies."""
    M=tr.M;m=M.ans;u=M.bodies[k];t=tr.A.tr(key)
    v=[s for s in drive_sources(m,u) if s in t.q and s not in t.broken
       and tr.live_ports(key,canonical(m,s)) and np.ptp(t.q[s])>1.e-9]
    if not v:return dict.fromkeys(LOCAL,0.),dict(basis='no_live_source')
    sources=list(dict.fromkeys(canonical(m,s) for s in v))
    contact,obs=_contact(tr,key,k,u,sources)
    held=tr.freeze_sources(key,u,v)
    span=float(np.ptp(t.q[u]))
    change=float(np.ptp(t.q[u]-held)) if held is not None else 0.
    transfer=min(contact,change/span)
    # The transfer test also works for alternate mechanisms. A ratio
    # comparison is meaningful only between the same two physical bearings.
    a=_local_gain(tr.A,key,u)
    r=_local_gain(tr.R,key,k)
    common=bool(a and r and M.bodies.get(r[0])==a[0])
    if common:
        relation=_portion(a[1],r[1],.08)
    else:
        # For a switch, a slot or an alternate mechanism, compare local
        # increments with movement at its own power or contact inputs. A
        # latch may hold position, but cannot trip without an upstream change.
        active=np.zeros(t.count-1,dtype=bool)
        for src in control_inputs(m,u):
            if src in t.q and src not in t.broken and canonical(m,src) in tr.A.material:
                active|=abs(np.diff(t.q[src]))>1.e-10
        movement=abs(np.diff(t.q[u]))
        relation=min(1.,float(movement[active].sum()/movement.sum()))
    guards=_guard_response(tr,key,k,u)
    if k in CRITICAL:
        if len(guards)!=len(M.ref.bodies[k]['law']['checks']):
            raise ValueError('参考联锁未完整覆盖 '+k)
    elif guards:
        relation=min(relation,sum(row['quality'] for row in guards)/len(guards))
    obs.update(sources=sources,change=change,ratio=a[1] if a else None,guards=guards,
               target_ratio=r[1] if common else None,kind=m.bodies[u]['law']['k'])
    return dict(contact=contact,transfer=transfer,relation=min(contact,relation)),obs

def normal_case(ref,key):
    # A normal drive run exercises the main chain. Only use a longer history
    # for seats that did not visit the head, or a control not yet excited.
    for name in ('run','operation_2','cold','enough','one','short'):
        if np.ptp(ref.tr(name).q[key])>1.e-6:return name
    raise ValueError('缺少参考轴有效激励 '+key)

def grade(tr,book):
    M=tr.M
    axes=[k for k in M.movers if k not in ('power','request','reset')]
    counts=Counter((M.group(k),family(k)) for k in axes)
    areas=Counter();budgets=Counter()
    critical={}
    for k in axes:
        group=M.group(k);fam=family(k);u=M.bodies.get(k)
        name=normal_case(tr.R,k)
        r=tr.R.tr(name).q[k];a=tr.signal(tr.A.tr(name),k)
        span=float(np.ptp(a)) if a is not None else 0.
        rot=joint(M.ref,k)[0]=='r'
        radius=None
        if rot and span>0.:
            radius=min(tr.A.bounds(u)[1],tr.R.bounds(k)[1])
        mm,visible=_motion(span,radius)
        tr.observable[k]=visible
        weight=1./counts[group,fam]
        areas[group]+=visible*weight;budgets[group]+=weight
        ports=tr.live_ports(name,u)
        target=sorted(p for p,group_axes in tr.R.roots(name).items() if k in group_axes)
        linkage,obs=mechanism(tr,name,k) if span>1.e-9 else (dict.fromkeys(LOCAL,0.),dict(basis='still'))
        measures,expected,measured=basic(r,a,bool(set(ports)&set(target)),rot)
        shared=dict(case=name,body=u)
        if a is None:
            shared.update(state='missing',reason='未找到有动力的对应运动件')

        def point(code,value,**evidence):
            book.add(group,code[0],k,min(visible,value),weight,budget=code,**shared,**evidence)
        point('C1',linkage['contact'],motion_mm=mm,basis=obs['basis'],gap_mm=obs.get('gap_mm'))
        if a is not None and not visible:
            shared.update(state='precluded',reason='无可分辨的相对运动',prerequisite=('C1',group,k))
        point('C2',linkage['transfer'],sources=obs.get('sources',[]),change=obs.get('change'),span=span)
        point('C3',linkage['relation'],gain=obs.get('ratio'),target=obs.get('target_ratio'),
              relation=linkage['relation'],guards=obs.get('guards',[]))
        if k in CRITICAL and visible and linkage['transfer']>0:
            critical[k]=obs.get('guards',[])
        point('D1',measures['reachable'],ports=ports,target_ports=target)
        point('D2',sum(measures[x] for x in ('direction','stroke','endpoint'))/3.,
              span=span,target_span=float(np.ptp(r)),stroke=measures['stroke'],direction=measures['direction'],endpoint=measures['endpoint'])
        point('D3',sum(measures[x] for x in ('intermittence','period','step'))/3.,
              period=measures['period'],dwell=measures['intermittence'],step=measures['step'])
    interlock(book,critical)
    systems={g:min(1.,areas[g]/budgets[g]) for g in areas}
    return dict(coverage=math.fsum(systems.values())/len(systems),systems=systems)
