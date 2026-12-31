"""Common, unrounded measurements. No reference board or award thresholds."""
import math,numpy as np
from formal import Incomplete,Unsettled
import heatcycle as hc
from measurements import service,tracked,reference_response
from criteria import available,energy,load
from motion import trajectory
from spice import T

def stats(t,r):
    s=r['summary']
    keys=('actual_Nm','loss_W','raw_loss_W','switching_W','motor_W','aux_W','rail_W','copper_W','temperature_feedback_C','bus_abs_error_V')
    result={k:s[k] for k in keys if k in s}
    result.update(s['metrology'])
    a=t['window']
    x,y=(np.asarray(r[k][a:]) for k in ('request','torque'))
    valid=np.asarray(r['valid'][a:],bool)
    error=float(np.abs(y-x).sum()/np.maximum(abs(x),.25).sum())
    target=t.get('target',0.)
    if target and np.allclose(x,target,rtol=0.,atol=1.e-9):
        result.update(torque_bias_ratio=abs(float(y.mean())-target)/abs(target),
                      torque_ripple_ratio=float(y.std(ddof=0))/abs(target))
    result.update(id=s['id'],supply_V=t['bus'],target_Nm=t.get('target',0.),speed=t['speed'],window=a,
         clip=bool(s['overlimits']),available=available(r),valid=float(valid.mean()),error_ratio=error,
         service=service(r,a),coverage=tracked(r,a),max_miss_Nm=float(np.max(abs(y-x))))
    return result

def measured_watts(th,r):
    if (not isinstance(r.get('heat'),dict) or r['heat'].keys()!=th.refs.keys()
            or np.shape(r.get('wire'))!=(len(th.cu['spatial'].cells),)):
        raise Unsettled('热源与器件或空间铜网不一致')
    q=hc.watts(th,r)
    if not np.isfinite(q).all() or np.any(q<0.):raise Unsettled('热源功率无效')
    return q

def cycle_sources(th,cycle,cycles):
    """Validate one partition for both the transient and the mean heat load."""
    sources=[]
    cursor=0
    for blk in cycle.get('scan_heat',[]):
        a,b,dt=blk.get('start'),blk.get('end'),blk.get('seconds')
        if (type(a)!=int or type(b)!=int or a!=cursor or not a<b<=cycles
                or type(dt) not in (int,float) or not math.isclose(dt,(b-a)*T,rel_tol=0.,abs_tol=1.e-12)):
            raise Unsettled('动态热块区间或时长不符')
        sources.append((blk,measured_watts(th,blk)))
        cursor=b
    if not sources or cursor!=cycles:raise Unsettled('动态热块未覆盖全部控制拍')
    return sources

def transient(th,g,init,sources):
    T0=init
    peak=float(init.max())
    safe=th.safe(init)
    history=[]
    for block,(blk,q) in enumerate(sources,1):
        duration=blk['seconds']
        count=max(1,math.ceil(duration/.001))
        block_safe=th.safe(T0)
        block_peak=float(T0.max())
        for step in range(1,count+1):
            T0=th.solve(q,g['air'],g['sink'],T0,round(duration/count,12),g['contact'])
            th.observe_margin(g['id'],T0,g['sink'],f'transient{block}.step{step}')
            block_safe=block_safe and th.safe(T0)
            block_peak=max(block_peak,float(T0.max()))
        peak=max(peak,block_peak)
        safe=safe and block_safe
        history.append(dict(start=blk['start'],end=blk['end'],within_limits=block_safe,
                            seconds=duration,peak_C=block_peak,watts=float(q.sum())))
    return dict(peak_C=peak,within_limits=safe,final=th.audit(T0),history=history,
                change_K=float(np.max(np.abs(T0-init))))

def repeated_heat(th,g,base,cycle,sources,segments):
    """One measured action per thermal period, carrying the hot load in between."""
    load_test,seq=g['tests']
    period=.250
    duration=seq['cycles']*T
    if not 0.<duration<=period:raise Unsettled('动态热源超出等效周期')
    rest=period-duration
    p0=measured_watts(th,base)
    energy=np.zeros(th.N)
    blocks=[]
    for blk,q in sources:
        energy+=q*blk['seconds']
        blocks.append(dict(start=blk['start'],end=blk['end'],seconds=blk['seconds'],power_W=float(q.sum())))
    mean=(energy+rest*p0)/period
    parts={}
    for p in th.parts:
        if 'pulse_J' not in p.par:continue
        ref=p.ref
        k=th.refs[ref]
        pulse=cycle['summary']['stress'].get(ref,{}).get('pulse_J')
        if (type(pulse) not in (int,float) or pulse<0.
                or not math.isclose(pulse,energy[k],rel_tol=1.e-9,abs_tol=1.e-12)):
            raise Unsettled('脉冲能量与热块积分不符 '+ref)
        rating=p.par['W']
        parts[ref]=dict(cycle_J=float(energy[k]),pulse_J=pulse,base_W=float(p0[k]),
                        mean_W=float(mean[k]),limit_W=rating,ratio=float(mean[k]/rating))
    worst=max(parts,key=lambda ref:parts[ref]['ratio'],default=None)
    # The three entry ticks also transfer energy. Credit only negative motor
    # terminal power, before the sign of another PWM interval can cancel it.
    motor=np.asarray(cycle['timeline']['motor'])
    if motor.shape!=(seq['cycles'],) or not np.isfinite(motor).all():raise Unsettled('电机端功率记录不完整')
    braking={}
    end=0
    for key in ('refuse','refuse2'):
        part=segments[key]
        a,b=part['event_begin'],part['end']
        if not end<=a<b<=len(motor):raise Unsettled('拒收积分区间无效')
        braking[key]=float(np.maximum(0.,-motor[a:b]).sum()*T)
        end=b
    contact=g['contact']
    obs=th.fixed_source(mean,g['air'],g['sink'],contact,seq['id']+'.mean')
    obs.update(period_s=period,cycle_s=duration,base_s=rest,base_W=float(p0.sum()),cycle_J=float(energy.sum()),
               blocks=blocks,parts=parts,power_ref=worst,power_ratio=parts[worst]['ratio'] if worst else 0.,
               load_coverage=load(load_test,base['summary'])['load_coverage'],
               braking=braking,braking_J=sum(braking.values()),storage_J=segments['whole']['storage_J'])
    return obs

def segment(r,start,end,reference,*,entry=None):
    if not (0<=start<end<=len(r['torque'])):raise Incomplete('时序边界错误')
    z=slice(start,end)
    t,q,valid=[np.asarray(r[k][z]) for k in ('request','torque','valid')]
    err=np.abs(t-q)
    # Normalise by the braking plateau around zero. Absolute errors on
    # consecutive samples cannot cancel each other across the crossing.
    # At k=0 the fixed controller has no prior sample. Leave that
    # tick in the energy and peak histories, outside feedback eligibility.
    first=max(1,start)
    if first>=end:raise Incomplete('动态段没有可用控制拍')
    use=slice(first-start,None)
    norm=max(27.,float(np.mean(abs(t[use]))))
    coverage=float(valid[use].mean())
    mae=float(err[use].mean())
    relative=mae/norm
    follow=coverage*max(0.,1.-relative)
    reference_error=float(np.mean(np.abs(reference[first:end]-t[use])))/norm
    signal=r['timeline']
    def arr(k):return np.asarray(signal[k][z])
    def total(k):return float(arr(k).sum()*T)
    # The battery gets no credit for dissipation or released capacitor energy.
    released=max(0.,-total('storage'))
    net=max(0.,-total('battery')-total('refused')-released-max(0.,total('control')))
    entry=start if entry is None else entry
    motor=total('motor')
    return dict(begin=start,end=end,follow=follow,reference_error=reference_error,seconds=(end-start)*T,impulse_error_Nms=float(T*err.sum()),
              relative=relative,mae_Nm=mae,norm_Nm=norm,
              overshoot_Nms=float(np.maximum(0.,np.abs(q)-np.abs(t)).sum()*T),
              availability=coverage,follow_begin=first,service=service(r,first,end,5),
              returned_J=net,missing_J=total('refused'),storage_J=total('storage'),
              motor_J=motor,loss_J=total('loss'),battery_J=total('battery'),
              event_begin=entry,event_peak_V=float(max(signal['bus'][entry:end])),
              rated_ok=not any(signal['rating_exceeded'][entry:end]),braking_ok=bool(coverage>0. and motor<0.),
              bus_peak_V=float(arr('bus').max()),tail_reverse_A=float(arr('reverse').mean()))

def dynamic(t,r):
    p=t['events']
    span={'whole':(0,len(r['torque'])),'lock':(max(1,p['step']-20),p['step']),'rising':(p['step'],p['peak']),
          'first_ms':(p['step'],p['step']+20),'flat':(p['peak'],p['unload']),
          'unload':(p['unload'],p['unload']+20),'reverse':(p['reverse'],p['limited']),
          'limited':(p['limited']+3,p['refuse']),'refuse':(p['refuse']+3,p['return1']),
          'limited2':(p['limit2']+3,p['refuse2']),'refuse2':(p['refuse2']+3,p['return2']),
          'recovery':(p['return2'],len(r['torque'])),
          'settlement':(p['limited'],len(r['torque']))}
    cmd=np.asarray(r['request'])
    crossing=np.flatnonzero(cmd*cmd[p['peak']]<0.)
    if not len(crossing):raise Incomplete('缺少换向')
    span['reverse']=(int(crossing[0])-10,int(crossing[0])+10)
    reference=reference_response(cmd)
    # Load and energy use the stable plateaux. Instantaneous ratings and
    # voltage peaks include all three entry ticks of each change in acceptance.
    entry={'limited':p['limited'],'limited2':p['limit2'],'refuse':p['refuse'],'refuse2':p['refuse2']}
    rows={key:segment(r,*v,reference,entry=entry.get(key)) for key,v in span.items()}
    # Partition the trajectory by event ownership, including the three entry ticks.
    outside=np.ones(len(cmd),dtype=bool)
    for key,start in entry.items():
        outside[start:span[key][1]]=False
    rows['whole']['outside_event_peak_V']=float(np.max(np.asarray(r['timeline']['bus'])[outside]))
    # Cumulative rating violations cannot be assigned to an individual PWM period.
    rows['whole']['rated_ok']=rows['whole']['rated_ok'] and not r['summary']['overlimits']
    limits=dict(t['regen_segments'])
    for key in ('limited','limited2'):
        a,b=span[key]
        _,speed=trajectory(t,(np.arange(a,b)+.5)*T)
        # The upper limit is set by the requested operating point, never
        # by a candidate's own current or conversion efficiency.
        watts=np.maximum(0.,-cmd[a:b]*speed-cmd[a:b]**2/27.)
        rows[key]['allowed_J']=float(np.minimum(watts,t['bus']*limits[entry[key]]).sum()*T)
    return rows

def attach_hotspot(data,seed):
    # The preheat field drove the electrical sensor reading. The later
    # equilibrium includes updated losses and is a different temperature field.
    peak=seed['board_C']
    sensor=data['sensor_C']
    data.update(board_peak_C=peak,hotspot_gap_C=abs(peak-sensor)
                if data['field_valid'] and sensor is not None else None)

def alternate_contact(th,g,hot):
    original=g['contact']
    spec=original if isinstance(original,dict) else dict(scale=original)
    contact=dict(scale=spec.get('scale',1.),low_side=spec.get('low_side',1.),
                 dx_mm=-spec.get('dx_mm',0.),dy_mm=-spec.get('dy_mm',0.),
                 angle_deg=(spec.get('angle_deg',0.)+180.)%360.)
    return th.fixed_source(measured_watts(th,hot),g['air'],g['sink'],contact,
                           hot['summary']['id']+'.alternate')

def load_thermal(session,g,t):
    """Close one measured cold/hot pair independently of the other load points."""
    name=t['id']
    lock=g['family']=='M01'
    seed=session.prediction[name] if lock else session.thermal_seeds[g['id']]
    field=session.hot_fields[name if lock else g['id']]
    th=session.thermal
    hot=session.results[name+'-hot']
    _,end=hc.steady(th,g,hot,field)
    start=th.observe_margin(g['id'],np.full(th.N,t['initial']),g['sink'],name+'.initial')
    margin=max((start,seed['thermal_margin'],end['thermal_margin']),key=lambda v:v['used'])
    return end,margin,alternate_contact(th,g,hot) if lock else None

def load_signal(session,g,t,window):
    """Use the same observed load and field in complete and partial reports."""
    result=session.results[window]
    m=result['summary']
    data={**m['metrology'],**load(t,m),'id':window,'available':available(result)}
    if g['family']=='M10':return data
    name=t['id']
    lock=g['family']=='M01'
    seed=session.prediction.get(name) if lock else session.thermal_seeds.get(g['id'])
    data['field_valid']=window==name or seed['within_limits']
    if name in session.load_thermal:
        data['thermal_margin']=session.load_thermal[name][1]
        if lock and window!=name:data['alternate_contact']=session.load_thermal[name][2]
    if lock and window!=name:attach_hotspot(data,seed)
    return data

def partial_signals(session,g):
    return [load_signal(session,g,t,n) for t in g['tests']
            for n in (t['id'],t['id']+'-hot') if n in session.results]

def attach(session,g,out):
    out['sink_C']=g['sink']
    th=session.thermal
    tasks=g['tests']; f=g['family']
    rows=session.results
    def rec(t):return rows[t['id']]
    def warmed(t):return rows[t['id']+'-hot']
    if f in ('M04','M07','M08'):
        key=g['id']
        pre=session.thermal_seeds[key]
        field=session.hot_fields[key]
        out['preheat']=pre
        if f=='M04':
            out['cold']={k:out.pop(k) for k in ('drive','return')}
            for t in tasks:
                hot=warmed(t)
                a=energy(t,hot)
                end=session.load_thermal[t['id']][0]
                a.update(thermal=end,initial_safe=pre['within_limits'])
                out[a['direction']]=a
        if f=='M07':
            from measurements import boundary
            base=tasks[0]
            if tuple(base['in_slice'])!=(base['window'],base['cycles']):
                raise Incomplete('制动平台与测流统计窗口不符')
            _,post=hc.steady(th,g,warmed(base),field)
            out['warm']=dict(transition=boundary(base,warmed(base)),thermal=post)
        if f=='M08':
            seq=tasks[1];r=rec(seq)
            out['segments']=dynamic(seq,r)
            sources=cycle_sources(th,r,seq['cycles'])
            out['thermal']=transient(th,g,field,sources)
            for part in out['segments'].values():
                part['thermal_ok']=all(block['within_limits'] for block in out['thermal']['history']
                    if block['start']<part['end'] and block['end']>part['event_begin'])
            out['repeated']=repeated_heat(th,g,warmed(tasks[0]),r,sources,out['segments'])
    if f=='M00':return
    if f in ('M01','M02','M04','M07','M08'):
        out['thermal_margin']=th.margins[g['id']]
    out['signals']=[]
    for t in tasks:
        n=t['id']
        for i in (n,n+'-hot'):
            if i not in rows:continue
            data=stats(t,rows[i])
            if f in ('M01','M04','M10'):
                data.update(load_signal(session,g,t,i))
            data.update(base=n,role='fault' if 'fault_start' in t and not t.get('normal_sag') else 'normal',
                        effective=i.endswith('-hot') or n+'-hot' not in rows)
            out['signals'].append(data)
    if f=='M10':
        out['startup']=out['signals']
    if f=='M02':
        t=tasks[1]
        out['leading']=[]
        for r in [rec(t),warmed(t)]:
            a=g['pulse_start']; b=g['flat_start']
            x=np.asarray(r['torque']); y=np.asarray(r['request'])
            out['leading'].append(dict(first_ms_Nms=float(np.abs(x[a:a+20]-y[a:a+20]).sum()*T),
                rise_Nms=float(np.abs(x[a:b]-y[a:b]).sum()*T),
                peak_Nm=float(np.max(abs(x[b:]))),target_Nm=abs(t['target']),
                coverage=float(np.mean(r['valid'][a:b])) if available(r) else 0.))
