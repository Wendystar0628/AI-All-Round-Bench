"""Thermal replay uses measured losses from the same physical PCB and multiple electrical temperatures."""
import numpy as np
from scipy import sparse as sp
from scipy.sparse.linalg import splu
from formal import *
from measurements import service,impulse,unit,avg,band
from thermalproof import METHOD,lower_bound,validate_evidence

class ThermalLimit(Unsettled):
    """An in-rating equilibrium is impossible. No physical field is implied."""
    def __init__(self,evidence):
        self.evidence=evidence
        super().__init__(f"无额定内稳态，{evidence['ref']} 温度下界 "
                         f"{evidence['lower_bound_C']:.6g} °C 超过 {evidence['limit_C']:g} °C")

def boundary(g):return (g['air'],g['sink'],g['contact'])
def coefficients(th):
    a=np.full(th.N,.00393/(1+5*.00393))
    for p in th.parts:
        k=p.kind;v=p.par
        a[th.refs[p.ref]]=v['alpha'] if k=='fet' else v.get('tcr',0.) if k in ('shunt','res') else .002 if k in ('cap','ind') else 0.
    return a
def watts(th,r):
    return th.power(r['heat'],r['wire'])

def heat_sources(th,r):
    """Return total and temperature-dependent losses for a window or pulse slice."""
    q=watts(th,r)
    if not np.isfinite(q).all() or np.any(q<0.):raise Unsettled('热源功率无效')
    adjustable=q.copy()
    report=r.get('summary',r)
    fets={p.ref:th.refs[p.ref] for p in th.parts if p.kind=='fet'}
    if 'fet_heat_W' not in report:raise Unsettled('缺少逐管导通损耗，不能重建热历程')
    records=report['fet_heat_W']
    if not isinstance(records,dict) or records.keys()!=fets.keys():
        raise Unsettled('功率管损耗分项与实装器件不一致')
    switches=report.get('switch_heat_W',{})
    if not isinstance(switches,dict):raise Unsettled('换流损耗分项无效')
    for name,i in fets.items():
        row=records[name]
        fields=('channel_i2r','conduction','fixed','switching','total')
        if not isinstance(row,dict) or any(type(row.get(k)) not in (float,int)
                or not math.isfinite(row[k]) or row[k]<0. for k in fields):
            raise Unsettled('功率管损耗分项无效 '+name)
        raw,cond,fixed,switch,total=(row[k] for k in fields)
        if (total!=q[i] or cond!=min(raw,max(0.,total-switch)) or fixed!=total-cond
            or ('switch_heat_W' in report and switches.get(name,0.)!=switch)):
            raise Unsettled('功率管损耗分项不守恒 '+name)
        adjustable[i]=cond
    return q,adjustable

def _adjust(q,adjustable,ratio):
    return (q-adjustable)+adjustable*np.maximum(.1,ratio)

def _prove_limit(th,g,m,A,lu,ambient,plate,q,adjustable,ref,coeff,limits):
    """Rule out an in-rating solution without substituting a bound for a field."""
    if not math.isclose(float(q.sum()),m.get('heat_W',-1.),abs_tol=1.e-8,rel_tol=1.e-9):return
    air,sink,_=boundary(g)
    lo=min(air,sink)
    # The grounded passive network gives T >= lo. Only ohmic losses scale.
    ratio=(1.+coeff*(lo-25.))/(1.+coeff*(ref-25.))
    floor=np.minimum(q,_adjust(q,adjustable,ratio))
    external=(air-lo)*ambient+(sink-lo)*plate
    # Choose a witness, then check it independently. For x=T-lo, y>=0:
    # x[j] >= y' (floor+external) - ||A' y - e_j||_1 max_i(limit_i-lo).
    guess=lu.solve(floor+external)
    j=int(np.argmax(guess+lo-limits))
    if guess[j]+lo<=limits[j]:return
    unit=np.zeros(th.N);unit[j]=1.
    y=np.maximum(0.,lu.solve(unit,trans='T'))
    # Include even the difference between the stored diagonal and the
    # physical sum of incident conductances in the dual error allowance.
    residual=float(np.abs(A.T@y-unit).sum()+y@np.abs(A@np.ones(th.N)-ambient-plate))
    weighted_heat=float(y@floor);weighted_boundary=float(y@external)
    scale=1.+weighted_heat+weighted_boundary+(limits.max()-lo)*(1.+y@(abs(A)@np.ones(th.N)))
    rounding=max(1.e-7,float(64.*np.finfo(float).eps*(th.N+8)*scale))
    e=dict(method=METHOD,group_id=g['id'],window_id=m['id'],stage=m['id']+'.steady',
        within_limits=False,converged=False,step_status=m.get('step_check',{}).get('status'),
        node=j,grid_nodes=int(th.N),ref=next((k for k,v in th.refs.items() if v==j),'PCB'),
        air_C=float(air),sink_C=float(sink),limit_C=float(limits[j]),max_limit_C=float(limits.max()),
        loss_W=float(m['loss_W']),heat_W=float(q.sum()),balance_W=float(m['balance_W']),
        floor_W=float(floor.sum()),weighted_heat_K=weighted_heat,weighted_boundary_K=weighted_boundary,
        max_weight_K_W=float(y.max()),residual_l1=residual,roundoff_K=rounding)
    e['lower_bound_C']=lower_bound(e)
    if validate_evidence(e):raise ThermalLimit(e)

def _direct_field(th,g,A,external,q,adjustable,coeff,denom):
    """Solve the same piecewise-affine loss law and check the original map."""
    air,sink,h=boundary(g)
    low=min(air,sink)
    # Start on the floor only where the temperature ratio could be below 0.1.
    # Positive feedback can only activate additional branches. In the catalog
    # operating range the first affine system normally includes all of them.
    active=(1.+coeff*(low-25.))>=.1*denom
    pending=(~active)&(adjustable>0.)
    ones=np.ones(th.N)
    for count in range(1,2+int(pending.sum())):
        slope=adjustable*coeff*active/denom
        offset=(q-adjustable)+adjustable*np.where(active,(1.-25.*coeff)/denom,.1)
        B=A-sp.diags(slope,format='csc')
        lu=splu(B)
        # For this Z-matrix, w>0 and B w>0 certify a nonsingular M-matrix.
        # An algebraic root beyond thermal runaway must not be accepted.
        w=lu.solve(ones)
        Bw=B@w
        if (not np.isfinite(w).all() or np.min(w)<=0. or not np.isfinite(Bw).all()
                or np.max(abs(Bw-1.))>1.e-6):return
        T=lu.solve(external+offset)
        if not np.isfinite(T).all() or np.min(T)<low-1.e-7:return
        ratio=(1.+coeff*(T-25.))/denom
        newly_active=pending&(ratio>.1)
        if not np.any(newly_active):break
        active|=newly_active
        pending&=~newly_active
    heat=_adjust(q,adjustable,ratio)
    err=float(np.max(abs(A@T-external-heat)))
    if not math.isfinite(err) or err>max(1.e-7,1.e-9*float(np.max(abs(external+heat)))):return
    # B^{-1} is nonnegative. Enclose the field error from the residual and
    # require a consistent rating decision, including over-limit solutions.
    radius=err*w/float(Bw.min())
    if np.max(radius)>=.05 or th.safe(T-radius)!=th.safe(T+radius):return
    check=th.solve(heat,air,sink,contact=h)
    update=_adjust(q,adjustable,(1.+coeff*(check-25.))/denom)
    change=float(np.max(abs(check-T)))
    rel=float(abs(update.sum()-heat.sum())/max(.1,heat.sum()))
    if change<.05 and rel<.002 and th.safe(check)==th.safe(T):
        return T,dict(method='steady_direct_v1',iterations=count,converged=True,
                      temperature_change_K=change,loss_delta=rel,residual_W=err,
                      power_W=float(heat.sum()),within_limits=th.safe(T))

def _steady_state(th,g,m,q,adjustable,ref,coeff):
    """Prefer a verified equilibrium, even if it exceeds a node rating."""
    air,sink,h=boundary(g)
    key,ambient,plate,_=th.contact(h)
    limits=endpoint(th);denom=1.+coeff*(ref-25.)
    if (not all(np.isfinite(a).all() for a in (q,ref,coeff,limits,ambient,plate,denom))
        or any(np.min(a)<0. for a in (q,coeff,ambient,plate)) or np.min(denom)<=0.
        or not min(air,sink)<limits.min()):return
    # Identical contact correction to Thermal.solve(). Check the hypotheses
    # of the discrete minimum principle before using a boundary lower bound.
    A=th.K+sp.diags(plate-th.sink+ambient-th.ambient,format='csc')
    edges=A-sp.diags(A.diagonal(),format='csc')
    if not np.isfinite(A.data).all() or (A-A.T).nnz or np.any(edges.data>0.):return
    n,labels=sp.csgraph.connected_components(edges,directed=False)
    if np.any(np.bincount(labels,weights=ambient+plate,minlength=n)<=0.):return
    if np.max(np.abs(A@np.ones(th.N)-ambient-plate))>1.e-8:return
    try:
        solution=_direct_field(th,g,A,air*ambient+sink*plate,q,adjustable,coeff,denom)
    except (ArithmeticError,RuntimeError,Unsettled):
        solution=None
    if solution is not None:return solution
    # This fallback may only prove that no in-rating equilibrium is possible.
    # It cannot supply a temperature to a downstream electrical measurement.
    lu=th.solvers.get((None,key))
    if lu is None:lu=splu(A)
    _prove_limit(th,g,m,A,lu,ambient,plate,q,adjustable,ref,coeff,limits)

def steady(th,g,r,ref_point):
    ref=np.broadcast_to(ref_point,(th.N,))
    coeff=coefficients(th)
    q,adjustable=heat_sources(th,r)
    try:
        with np.errstate(over='raise',invalid='raise',divide='raise'):
            result=_steady_state(th,g,r['summary'],q,adjustable,ref,coeff)
    except (ArithmeticError,ValueError,RuntimeError,KeyError,TypeError,AttributeError) as exc:
        raise Unsettled(f'稳态热方程未通过数值复核 {exc}') from exc
    if result is None:raise Unsettled('稳态热方程没有通过校验的稳定解，缺少独立越限证据')
    T,report=result
    margin=th.observe_margin(g['id'],T,g['sink'],r['summary']['id']+'.steady')
    return T,dict(**th.audit(T),**report,thermal_margin=margin)
def clamp_field(th,T):
    # A board limit is not a junction limit. Only protect the numerical re-run
    # outside ratings. The unmodified field is used for both acceptance checks.
    val=np.clip(T,0.,endpoint(th))
    return val
def endpoint(th):
    high=np.full(th.N,130.)
    for p in th.parts:high[th.refs[p.ref]]=p.par['max_C']
    return high
def line_model(th,t,raw,hot,seed,coeff):
    q0,a0=heat_sources(th,raw)
    start=t['initial']
    # Predict from this PCB's cold losses. The correction is the same
    # temperature law used in steady(), with no invented hot endpoint.
    if hot is None:
        def predict(T):
            return _adjust(q0,a0,(1.+coeff*(T-25.))/(1.+coeff*(start-25.))),0.
        return predict
    q1,a1=heat_sources(th,hot)
    span=seed-start
    weights=np.maximum(q0,q1)
    denom=max(1.e-12,float(weights@np.square(span)))
    def probe(T):
        # Project the actual field onto the two measured states for scalar
        # observations. Interpolate dissipation locally, including cooling.
        w=unit(float((weights*span)@(T-start))/denom)
        u=np.divide(T-start,span,out=np.full(th.N,w),where=np.abs(span)>1.e-4)
        np.clip(u,0.,1.,out=u)
        ref=start+u*span
        ratio=(1.+coeff*(T-25.))/(1.+coeff*(ref-25.))
        return _adjust(q0+(q1-q0)*u,a0+(a1-a0)*u,ratio),w
    return probe

def advance(th,g,T,seconds,probe,q0,q1,*,stage,dt=.1,physical=None,predict=None,cutoff=None):
    air,sink,h=boundary(g)
    n=max(1,math.ceil(seconds/dt-1.e-9));step=round(seconds/n,12)
    peak=float(T.max());quality=0.;on=0;integral=0.;weight=0.
    failed=not th.safe(T);seen=0
    for _ in range(n):
        if failed:break
        q,w=probe(T)
        T=th.solve(q,air,sink,T,step,h)
        seen+=1
        marker=f'{stage}.step{seen}'
        if predict is not None:
            ratio=float(np.max((T-sink)/predict['span']))
            if ratio>predict['used']:
                predict.update(used=ratio,field=T,stage=marker)
        else:
            th.observe_margin(g['id'],T,sink,marker)
            if cutoff is not None and marker==cutoff[0] and th.safe(T):
                # An electrical re-run bounded at a rating cannot turn a
                # predicted excursion into service at that step or later.
                T=cutoff[1]
        peak=max(peak,float(T.max()))
        if not th.safe(T):failed=True;break
        quality+=(q0+(q1-q0)*w)
        if physical is not None:integral+=physical[0]+(physical[1]-physical[0])*w
        weight+=w;on+=1
    result=dict(peak_C=peak,final_C=float(T.max()),served=on/n,thermal_cutout=bool(failed),
                simulated_s=seen*step,progress=unit(quality/n),mean_hot_weight=weight/max(1,on))
    if physical is not None:result['delivered_Nms']=integral/n
    return T,result

def pulse_blocks(g,r):
    start=g['pulse_start'];flat=g['flat_start']
    elapsed=0.;k=start
    for v in r['scan_heat']:
        if v['start']<start:continue
        if v['start']!=k or k<flat<v['end']:raise Incomplete('冲击前沿热分段缺失')
        yield v['seconds'],v,k<flat
        elapsed+=v['seconds'];k=v['end']
    if k!=g['tests'][1]['cycles'] or elapsed>=g['duration']:raise Incomplete('冲击热历程长度错误')
    yield g['duration']-elapsed,r,False

def pulse_seed(th,g,results,fine=False):
    base,peak=g['tests'];initial=base['initial'];sink=g['sink']
    if peak['initial']!=initial:raise Incomplete('冲击与基载初温不一致')
    T=np.full(th.N,initial,dtype=float)
    span=endpoint(th)-sink
    if np.min(span)<=0:raise Incomplete('冲击冷板温度超过温限')
    state=dict(field=T,stage='initial',used=float(np.max((T-sink)/span)),span=span)
    coeff=coefficients(th)
    floor=line_model(th,base,results[base['id']],None,None,coeff)
    blocks=[(duration,line_model(th,peak,v,None,None,coeff)) for duration,v,_ in pulse_blocks(g,results[peak['id']])]
    for j in range(g['number']):
        wait=.020 if not j else g['interval']-g['duration']
        T,_=advance(th,g,T,wait,floor,0.,0.,stage=f'base{j+1}',dt=.01 if fine else .02,predict=state)
        for i,(duration,probe) in enumerate(blocks,1):
            T,_=advance(th,g,T,duration,probe,0.,0.,stage=f'pulse{j+1}.block{i}',
                        dt=.0025 if fine else .005,predict=state)
        if not th.safe(T):break
    grid=state['field']
    th.observe_margin(g['id'],grid,sink,state['stage']+'.seed')
    return grid,dict(**th.audit(grid),stage=state['stage'],used=max(0.,state['used']),
                     within_limits=th.safe(grid),clamped=not np.array_equal(grid,clamp_field(th,grid)))

def pulse_train(th,g,results,fine,raw_seed,info):
    base,peak=g['tests']
    a,b=results[base['id']],results[base['id']+'-hot']
    c,d=results[peak['id']],results[peak['id']+'-hot']
    seed=clamp_field(th,raw_seed);coeff=coefficients(th)
    cutoff=None if info['within_limits'] else (info['stage'],raw_seed)
    floor=(line_model(th,base,a,b,seed,coeff),service(a,base['window']),service(b,base['window']))
    left,x=impulse(g,peak,c,segments=True)
    right,y=impulse(g,peak,d,segments=True)
    if not math.isclose(left['target_Nms'],right['target_Nms']):raise Incomplete('冲击目标不一致')
    blocks=[]
    for (dt,v,rising),(dt1,u,_),ix,iy in zip(pulse_blocks(g,c),pulse_blocks(g,d),x,y,strict=True):
        if dt!=dt1:raise Incomplete('冷热冲击的热步不同')
        blocks.append((dt,line_model(th,peak,v,u,seed,coeff),rising,ix,iy))
    T=np.full(th.N,base['initial'],dtype=float)
    th.observe_margin(g['id'],T,g['sink'],'initial')
    points=[];want=left['target_Nms']
    for j in range(g['number']):
        wait=.020 if not j else g['interval']-g['duration']
        T,lo=advance(th,g,T,wait,*floor,stage=f'base{j+1}',dt=.01 if fine else .02,cutoff=cutoff)
        peak_C=float(T.max());served=elapsed=weight=covered=rise=flat=0.
        for i,(dt,probe,rising,ix,iy) in enumerate(blocks,1):
            T,v=advance(th,g,T,dt,probe,0.,0.,stage=f'pulse{j+1}.block{i}',dt=.0025 if fine else .005,cutoff=cutoff)
            w=v['mean_hot_weight']
            if i==1:start_factor=left['base_factor']+(right['base_factor']-left['base_factor'])*w
            got,valid=(ix+(iy-ix)*w)*v['served']
            if rising:rise+=float(got)
            else:flat+=float(got)
            covered+=float(valid)
            served+=dt*v['served'];elapsed+=v['simulated_s'];weight+=dt*v['served']*w
            peak_C=max(peak_C,v['peak_C'])
            if v['thermal_cutout']:break
        fraction=unit(served/g['duration'])
        credit=min(unit((rise+flat)/(.97*want)),unit(covered/want))*start_factor
        hi=dict(peak_C=peak_C,final_C=float(T.max()),served=fraction,thermal_cutout=v['thermal_cutout'],
                simulated_s=elapsed,mean_hot_weight=weight/max(1.e-12,served),rise_Nms=rise,flat_Nms=flat,
                delivered_Nms=rise+flat,progress=min(fraction,credit,band(lo['progress'],.50,.90),lo['served']))
        points.append(dict(index=j+1,base=lo,pulse=hi,impulse_Nms=hi['delivered_Nms']))
    others=[p['pulse']['progress'] for p in points[1:]]
    return dict(first=points[0]['pulse']['progress'],repeated=.5*(avg(others)+min(others)),history=points,
                cold=left,hot=right,hot_seed=info,final=th.audit(T))

