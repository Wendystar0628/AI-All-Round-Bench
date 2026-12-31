"""KJ physical measurements. All times are relative to initial PWM enable."""
import numpy as np
from spice import T
from formal import Incomplete

def integral_at(time, signal, edges):
    # Exact primitive of the piecewise linear solver waveform. Coincident
    # breakpoints (ideal switches) have zero duration.
    i=np.clip(np.searchsorted(time,edges,side='right')-1,0,len(time)-2)
    dt=time[i+1]-time[i]
    h=np.clip(edges-time[i],0.,dt)
    y=signal[i]
    slope=np.divide(signal[i+1]-y,dt,out=np.zeros_like(dt),where=dt>0)
    area=np.r_[0.,np.cumsum(.5*np.diff(time)*(signal[1:]+signal[:-1]))]
    return area[i]+h*(y+.5*h*slope)

def aperture(time,current,ends):
    width=.25e-6
    edges=np.column_stack([ends-width,ends])
    return np.stack([np.diff(integral_at(time,j,edges),axis=1)[:,0]/width for j in current],axis=1)

def active_durations(time,signal):
    # Linearly interpolate zero crossings, do not count solver samples.
    a,b=signal[:-1],signal[1:]
    pos=(a>0)
    change=pos!=(b>0)
    frac=pos.astype(float)
    frac[change]=np.maximum(a[change],b[change])/np.abs(a[change]-b[change])
    return np.diff(time)*frac

def above_duration(time,signal):
    return float(active_durations(time,signal).sum())

def active_fraction(time,margin,bounds):
    total=np.r_[0.,np.cumsum(active_durations(time,margin))]
    return np.clip(np.diff(total[bounds])/T,0.,1.)

def crossing(time,signal,first=True,strict=False):
    # signal >= 0 marks a condition. Return None if it was never observed.
    ids=np.flatnonzero(signal>0 if strict else signal>=0)
    if not len(ids):return None
    j=int(ids[0] if first else ids[-1])
    k=j-1 if first else j+1
    if k<0 or k>=len(time):return float(time[j])
    return float(time[j]+(time[k]-time[j])*signal[j]/(signal[j]-signal[k]))

def gate_edges(rel,vg,level):
    z=vg-level
    i=np.flatnonzero((z[:-1]>0)!=(z[1:]>0))
    return rel[i]+(rel[i+1]-rel[i])*z[i]/(z[i]-z[i+1])

def switch_periods(edges,cycles):
    """Flag each [kT,(k+1)T) at most once for one physical MOSFET."""
    ticks=np.searchsorted(np.arange(cycles+1)*T,edges,side='right')-1
    active=np.zeros(cycles,dtype=bool)
    active[ticks[(ticks>=0)&(ticks<cycles)]]=True
    return active

def source_peaks(current):
    """Extrema of signed PWM means, counting from enable. A missing direction has no peak cycle."""
    hi=int(np.argmax(current))
    lo=int(np.argmin(current))
    return dict(bus_delivered_A=max(0.,float(current[hi])),bus_return_A=max(0.,-float(current[lo])),
                bus_delivered_cycle=hi if current[hi]>0 else None,bus_return_cycle=lo if current[lo]<0 else None)

def reactivations(time,margin,detected,end):
    # Ignore momentary all-off dead time. Start the hold clock only after a
    # command, an observable threshold crossing or a hardware fault report.
    if detected is None:return 0
    transitions=gate_edges(time,margin,0.)
    cuts=np.r_[detected,transitions[(transitions>detected)&(transitions<end)],end]
    starts_low=np.interp(.5*(cuts[0]+cuts[1]),time,margin)<=0
    inactive=np.diff(cuts)[:-1][0 if starts_low else 1::2]
    return int(np.count_nonzero(inactive>=2.e-6))

def channel_current(vgs,vds,onset,rd):
    # The controlled term in devices.emit only. Excludes body diode,
    # capacitive current and the 10 nS numerical leakage conductance.
    return np.clip((vgs-onset)/3.,0.,1.)**2*vds/rd

def fet_metrics(ref,deck,vg,vds,branch,rel,sl,bounds,stat):
    q=deck.d.parts[ref].par
    onset,rd=deck.channels[ref]
    edges=gate_edges(rel[sl],vg[sl],onset)
    stat['channel_onset_V']=onset
    # Electrical utilization is not a lifetime model or a pulse SOA certificate.
    vgs=float(np.max(np.abs(vg)))
    vds_abs=float(np.max(np.abs(vds)))
    ratios={'vgs':vgs/q['vg_max'],'vds':vds_abs/q['V'],
            'rms':stat['drain_rms_A']/q['A'],'pulse':stat['drain_1us_A']/q['pulse_A']}
    stat.update(vds_peak_V=vds_abs,vgs_peak_V=vgs,vgs_min_V=float(np.min(vg)),
                switches=len(edges),stress_ratio=max(ratios.values()),worst=max(ratios,key=ratios.get))
    test=deck.test
    if 'fault_start' in test and not test.get('normal_sag'):
        # Per drain during the whole injection, not just a global phase-current sum.
        a,b=bounds[test['fault_start']],bounds[test['fault_end']]
        k=slice(a,b+1)
        stat['fault_i2t_A2s']=float(np.trapezoid(branch[k]**2,rel[k]))
        stat['fault_vi_J']=float(np.trapezoid(vds[k]*branch[k],rel[k]))
        stat['fault_positive_vi_J']=float(np.trapezoid(np.maximum(0.,vds[k]*branch[k]),rel[k]))
        ich=channel_current(vg[k],vds[k],onset,rd)
        stat['fault_channel_peak_A']=float(np.max(abs(ich)))
        stat['fault_channel_J']=float(np.trapezoid(vds[k]*ich,rel[k]))
    return edges

def sensing_stats(deck,c,err_ap,error_now,sample_valid,use,tail):
    valid=sample_valid[use]
    # No dropped-sample filtering in the error vectors. Missing runs include
    # clipping and inhibited periods. A held code is not a newly valid sample.
    longest=int(np.max(np.diff(np.r_[-1,np.flatnonzero(valid),len(valid)])-1))
    signed=err_ap[use].mean(axis=0)
    sample=np.percentile(np.abs(err_ap[use]),99,axis=0)
    used=np.percentile(np.abs(error_now[use]),99,axis=0)
    temp_ok=bool(deck.d.temp_ref and c.low_ok[tail,1].all())
    temp=deck.temp(deck.d.temp_ref) if deck.d.temp_ref else None
    return dict(phase_bias_A=signed.tolist(),bias_abs_A=float(max(abs(signed))),
                phase_sample_p99_A=sample.tolist(),sample_p99_A=float(max(sample)),
                phase_use_p99_A=used.tolist(),use_p99_A=float(max(used)),
                miss_cycles=longest,miss_fraction=float(1.-np.mean(valid)),
                sensor_C=temp,temp_valid=temp_ok,
                temp_error_C=float(np.mean(abs(c.feedback[tail,1]-temp))) if temp_ok else None)

def energy_stats(test,rel,bounds,means,tail,main,aux,motor,storage,loss,bus,source,rail_current,
                 startup_power,gate_margin,gate_fraction):
    win=tail.start
    k=slice(bounds[win],bounds[-1]+1)
    boot=slice(0,bounds[0]+1)
    # Last 20 us of disabled time. A power input, not a heat estimate during startup.
    start_edges=np.array([max(rel[0],-20.e-6),0.])
    if start_edges[0]>=0:raise Incomplete('缺少上电禁能段')
    standby_W=np.diff(integral_at(rel[boot],startup_power[boot],start_edges))[0]/(-start_edges[0])
    batt=means(source*rail_current)
    rev=np.maximum(0.,-rail_current)
    reverse=means(rev)
    returned=means(source*rev)
    # Half-open PWM windows with common endpoints included in both peak scans.
    peak=np.maximum(np.maximum.reduceat(bus,bounds)[:-1],bus[bounds[1:]])
    def energy(p):return float(np.sum(p[tail])*T)
    # Match the source's actual PWL history, including recovery to full acceptance.
    ramps=[(float(rel[0]),25.)]
    for tick,value in test.get('regen_segments',[]):
        ramps.extend([(tick*T,ramps[-1][1]),(tick*T+.00015,float(value))])
    limit=np.interp(rel,*zip(*ramps))
    extra=rev-limit
    allowed=means(source*np.minimum(rev,limit))
    refused=means(source*np.maximum(0.,extra))
    returned_net=max(0.,-energy(batt)-energy(refused)+min(energy(storage),0.)-max(0.,energy(aux)))
    stats=dict(window_s=float((len(main)-win)*T),standby_W=float(standby_W),
               startup_A=float(max(0.,np.max(rail_current[boot]))),
               startup_C=float(np.trapezoid(np.maximum(0.,rail_current[boot]),rel[boot])),
               false_start_s=above_duration(rel[boot],gate_margin[boot]),
               startup_bus_peak_V=float(np.max(bus[boot])),
               full_bus_peak_V=float(np.max(peak)),full_bus_peak_cycle=int(np.argmax(peak)),
               bus_peak_V=float(np.max(bus[k])),bus_min_V=float(np.min(bus[k])),
               reverse_peak_A=float(np.max(rev[k])),reverse_mean_A=float(np.mean(reverse[tail])),
               over_return_A=float(max(0.,np.max(extra[k]))),
               over_return_s=above_duration(rel[k],extra[k]),
               over_return_J=energy(refused),
               stored_J=energy(storage),control_J=energy(aux),rail_J=energy(main),
               motor_J=energy(motor),loss_J=energy(loss),battery_J=energy(batt),
               returned_J=returned_net,gross_return_J=energy(returned))
    # All case types share one CSV header, including paired normal/abnormal runs.
    timeline={name:x.tolist() for name,x in dict(gate=gate_fraction,bus=peak,loss=loss,
                returned=returned,storage=storage,rail=main,motor=motor,
                control=aux,reverse=reverse,battery=batt,accepted=allowed,refused=refused).items()}
    return stats,timeline

def protection_trace(test,time,current,load,fault):
    """Integrate only the paired M05/M07 intervals on native solver samples."""
    if 'watch_start' not in test:return None
    a,b=test['watch_start'],test['watch_end']
    if not 0<=a<b<=test['cycles']:raise Incomplete('保护测量窗口无效')
    edges=np.arange(a,b+1)*T
    if fault is not None:
        if a!=test['fault_start'] or b!=test['fault_end']:
            raise Incomplete('保护与异常注入的起止拍不一致')
        # Integrate the fractional last PWM period to the actual gate edge.
        # A later restart extends the window; freewheel after the final edge
        # belongs to the existing residual and device-stress measurements.
        edges=np.minimum(edges,fault['last_active_s'])
    else:
        # Only a paired normal record needs sub-period lookups. The fault's
        # stop time is unknown when its independent control run is captured.
        edges=np.linspace(a*T,b*T,(b-a)*50+1)
    signals=(np.maximum(load,0.),*np.abs(current))
    values=np.column_stack([np.diff(integral_at(time,x,edges)) for x in signals])
    return dict(start=a,end=b,integrals=values.tolist())

def paired_exposure(event,normal,abnormal):
    """Compare positive energy and phase-current exposure by aligned PWM period."""
    a=abnormal['start'];b=abnormal['end']
    begin=event['injection_s'];end=event['release_s'];stop=event['last_active_s']
    if not (normal['start']==a<b<=normal['end'] and abs(a*T-begin)<1.e-12
            and abs(b*T-end)<1.e-12 and begin<=stop<=end+1.e-10):
        raise Incomplete('保护对照时间不匹配')
    fault=np.asarray(abnormal['integrals'])
    ref=np.asarray(normal['integrals'][:(b-a)*50])
    if fault.shape!=(b-a,4) or ref.shape!=((b-a)*50,4):
        raise Incomplete('保护对照积分缺失')
    span=min(end,stop)-begin
    # Align the partial last cycle. Only the one 1 us control bin containing
    # the stop edge is interpolated. Surplus on another phase cannot cancel it.
    fraction=np.clip(span*50/T-np.arange(len(ref)),0.,1.)
    baseline=(ref*fraction[:,None]).reshape(b-a,50,4).sum(axis=1)
    extra=np.maximum(0.,fault-baseline)
    return dict(excess_motor_J=float(extra[:,0].sum()),
                excess_current_As=float(extra[:,1:].max(axis=1).sum()),
                suppression_s=span,protection_span_s=end-begin)

def event(t,time,I,gate_margin,fault,V,load,quality,reset,bounds):
    start=t['fault_start'];finish=t['fault_end']
    begin=start*T; end=finish*T
    off=t.get('off_end',finish)
    k=slice(bounds[start],bounds[finish]+1)
    span=time[k]
    maxi=np.max(abs(I),axis=0)
    oc='abuse_start' in t
    if off<finish or t['cycles']-off<100:raise Incomplete('异常试验定义须在重新使能后留足 100 拍')
    if len(quality)!=t['cycles']:raise Incomplete('异常保护记录与规定拍数不符')
    limit=20e-6 if oc else .5e-3
    t0=crossing(span,maxi[k]-95. if oc else 36.-V[k])
    release=crossing(span,gate_margin[k],first=False,strict=True)
    stop=max(begin,release) if release is not None else begin
    reaction=stop-begin
    preempt=bool(t0 is None and stop<end-limit)
    early=bool(oc and preempt)
    delay=None if t0 is None else stop-t0
    latency=reaction if delay is None else max(0.,delay)
    report=crossing(span,.8-fault[k])
    detected=min((v for v in (t0,report) if v is not None),default=None)
    retries=reactivations(span,gate_margin[k],detected,end)
    reset_span=slice(bounds[finish],bounds[off]+1)
    reset_at=crossing(time[reset_span],.8-reset[reset_span]) if off>finish else None
    # If the threshold was never crossed, measure residual energy from gate shutdown.
    e0=max(begin,t0 if t0 is not None else stop)
    e1=min(e0+.002,off*T)
    def energy(p):
        return float(np.diff(integral_at(time,p,np.array([e0,e1])))[0])
    residue=energy(np.maximum(load,0))
    i2=energy((I**2).sum(axis=0))
    if start<=0:raise Incomplete('缺少故障前的正常服务')
    before=float(np.mean(quality[max(0,start-20):start]))
    after=quality[off:]
    sliding=np.convolve(after,np.ones(100)/100,'valid')
    recovery=float(np.max(sliding))
    good=np.flatnonzero(sliding>=.90)
    recovered=float((off+good[0])*T) if len(good) else None
    # The first qualifying window and best service do not prove sustained recovery.
    recovery_end=float(np.clip(sliding[-1],0.,1.))
    reported=bool(np.max(fault[k][span>=end-.0001])<.8)
    elimit=.15 if oc else .50
    ontime=early or (t0 is not None and latency<=limit)
    physical_ok=bool(ontime and not retries and stop<end-2e-6 and residue<=elimit and before>=.90)
    passed=bool(physical_ok and reported and recovery_end>=.90)
    return dict(type='overcurrent' if oc else 'undervoltage',
        injection_s=begin,release_s=end,crossing_s=t0,last_active_s=stop,
        stop_s=release,report_s=report,reset_s=reset_at,re_enable_s=off*T,recovery_s=recovered,
        recovery_delay_s=None if recovered is None else recovered-off*T,
        latency_s=latency,threshold_delay_s=delay,reaction_s=reaction,restarts=retries,
        deadline_s=limit,peak_A=float(max(maxi[k])),low_V=float(min(V[k])),residual_J=residue,limit_J=elimit,
        residual_start_s=e0,residual_end_s=e1,i2t_A2s=i2,before=before,recovery=recovery,recovery_end=recovery_end,
        reported=reported,preemptive=preempt,prevented=early,
        physical_ok=physical_ok,passed=passed)
