"""Meter a completed analog run at the actual motor, ADC, energy and protection boundaries."""
from __future__ import annotations
import math, numpy as np
from spice import T
from formal import *
from switchroles import phase_fets
import sensing2 as k2
from time import perf_counter

def rmse(x):
    return float(np.sqrt(np.mean(np.square(x))))

MOTOR_L=110.e-6

def magnetic_power(current,dt):
    """Reconstruct L i·di/dt independently of the measured terminal voltages."""
    # The transient starts at a DC operating point, then takes one backward
    # Euler step. Gear 2 differentiates the quadratic through the last three
    # native points. Preserve its history across PWM and measurement boundaries.
    slope=np.diff(current,axis=1)/dt
    slope[:,1:]+=dt[1:]/(dt[1:]+dt[:-1])*np.diff(slope,axis=1)
    return np.r_[0.,MOTOR_L*np.sum(current[:,1:]*slope,axis=0)]

def channel_heat(vgs,vds,channel):
    # Only the fully-on resistance in the controlled channel gets the
    # Rds temperature law. Vds*Id also includes the partial turn-on interval,
    # capacitor, diode and leakage currents. It is not an I²R measurement.
    onset,rd=channel
    if not math.isfinite(rd) or rd<=0.:raise Unsettled('功率管导通电阻无效')
    current=k2.channel_current(vgs,vds,onset,rd)
    return np.square(current)*rd

def fet_partition(heat,channels,corrections,window):
    """Split already metered heat; never add another term to the power ledger."""
    result={}
    for ref,cycles in channels.items():
        total=heat[ref]
        value=float(np.mean(cycles[window]))
        switch=float(np.mean(corrections[ref][window])) if ref in corrections else 0.
        if not all(math.isfinite(x) and x>=0. for x in (value,switch,total)):
            raise Unsettled('功率管损耗分项无效 '+ref)
        # The terminal estimate has priority over numerical quadrature of
        # I²R. Reserve the separately measured switching increment first.
        conduction=min(value,max(0.,total-switch))
        result[ref]=dict(channel_i2r=value,conduction=conduction,fixed=total-conduction,
                         switching=switch,total=total)
    return result

def pulse_rms(time,branch,edges,*,rating_mask=None,limit=None):
    # Integrate the square of the linear interpolant on fixed 1 us bins.
    a,b=branch[:-1],branch[1:]
    acc=np.r_[0.,np.cumsum(np.diff(time)*(a*a+a*b+b*b)/3.)]
    i=np.clip(np.searchsorted(time,edges,side='right')-1,0,len(a)-1)
    dt=np.maximum(0.,np.minimum(time[i+1],edges)-time[i])
    w=np.divide(dt,time[i+1]-time[i],out=np.zeros_like(dt),where=time[i+1]>time[i])
    y=a[i]+w*(b[i]-a[i])
    integ=acc[i]+dt*(a[i]**2+a[i]*y+y**2)/3.
    sq=np.diff(integ)/np.diff(edges)
    peak=float(np.sqrt(max(0.,np.max(sq))))
    if rating_mask is not None and peak>limit:
        rating_mask|=sq.reshape(len(rating_mask),-1).max(axis=1)>limit**2
    return peak

def peak_neighborhoods(rel,gate,source,vds,drain,enabled):
    """Keep signed extrema and adjacent native solver points, with time from PWM enable.

    The voltage ratings apply across startup, too. The reported instantaneous
    drain peak starts at enable and is diagnostic, unlike the 1 us RMS rating.
    """
    vgs=gate-source
    def extract(x,begin=0):
        i=begin+int(np.argmax(np.abs(x[begin:])))
        k=slice(max(0,i-2),i+3)
        samples=np.column_stack([v[k] for v in (rel,gate,source,vgs,vds,drain)])
        return dict(time_s=float(rel[i]),value=float(x[i]),samples=samples.tolist())
    return dict(vgs=extract(vgs),vds=extract(vds),id=extract(drain,enabled))


def evaluate(deck,s,c,keep_trace=False):
    cfg=deck.d.cfg;test=deck.test;N=test['cycles']
    t=s['time'];rel=t-deck.start
    boundaries=np.searchsorted(rel,np.arange(N+1)*T-1.e-13)
    if max(boundaries)>=len(t) or np.max(np.abs(rel[boundaries]-np.arange(N+1)*T))>1e-10:
        raise Unsettled('PWM 窗口边界未到达')
    dt=np.diff(t)
    if not np.all(dt>0.):raise Unsettled('求解时标未严格递增')
    # Use all solver points. The initial, disabled portion has zero PWM commands.
    dt2=dt*.5
    def means(v):
        cum=np.r_[0.,np.cumsum(dt2*(v[1:]+v[:-1]))]
        return np.diff(cum[boundaries])/T
    def amps(x):return s['i('+x+')']
    @lru_cache(maxsize=None)
    def volt(x):return s[x] if x!='0' else 0.
    def take(keys):return volt(keys[0])-volt(keys[1])
    current=np.array([amps('vme'+str(k)) for k in range(3)])
    if 'motion' in test:
        from motion import trajectory
        theta,speed=trajectory(test,rel)
    else:
        speed=test['speed']
        theta=test['theta']+speed*90*rel
    torque=-.90*sum(np.sin(theta-i*(2*math.pi/3.))*current[i] for i in range(3))
    tau=means(torque)
    load_motor=sum(current[j]*volt(deck.pin[deck.d.terminal[p],'1']) for j,p in enumerate(('U','V','W')))
    motor=means(load_motor)
    winding=means(.045*(current**2).sum(axis=0))
    # Audit all four powers with the same quadrature. The difference from
    # endpoint energy is diagnostic only and never enters PCB loss or heat.
    magnetic=means(magnetic_power(current,dt))
    motor_residual=motor-(means(speed*torque)+winding+magnetic)
    if not np.isfinite(motor_residual).all():raise Unsettled('电机功率余差非有限')
    stored_motor=np.diff(.5*MOTOR_L*(current[:,boundaries]**2).sum(axis=0))/T
    raw_main=volt('mbus')*amps('vsense')
    main=means(raw_main)
    # Charge actual external power at each board pin. Return wires are not extra cooling or ideal grounds.
    ctrl=deck.d.terminal['CTRL']
    lead=lambda i:volt(deck.pin[ctrl,str(i)])-volt('ctrl')
    raw_aux=sum(lead(j)*amps('llead'+str(j)) for j in [16,17,19])
    # vx7 and vx9 are forward series ammeters, unlike the command voltage sources.
    raw_logic=(-sum(lead(i+1)*amps('vx'+str(i)) for i in range(6))-lead(8)*amps('vx8')
               +lead(7)*amps('vx7')+lead(20)*amps('vx9')-lead(9)*amps('vlogic')
               -sum(lead(i)**2/1e6 for i in (13,14,15)))
    aux=means(raw_aux)
    logic=means(raw_logic)
    # Cyclic sampling of the analogue pins, with clipping and missing samples charged to the same denominator.
    slot=(np.array(cfg['slots_us'])[c.ord[1:]]*1e-6+test.get('jitter',0.))
    ends=np.arange(N-1)*T+slot
    tick=np.searchsorted(rel,ends-1e-13)
    if np.max(np.abs(rel[tick]-ends))>3.e-10:raise Unsettled('采集终点未到达')
    true=current[:,tick].T
    err=c.iest[1:]-true
    aperture=k2.aperture(rel,current,ends)
    err_ap=c.iest[1:]-aperture
    now=current[:,boundaries[1:N]].T
    error_now=c.used[1:]-now
    win=test.get('window',max(0,N//2))
    if win>=N-1:raise Incomplete('有效窗口为空')
    tail=slice(win,N)
    last=boundaries[-1]
    sl=slice(boundaries[0],last+1)
    pulse_edges=T*np.arange(N*50+1)/50
    stress={}
    req=c.request
    direct=np.abs(req)
    progress=np.clip(1.-np.abs(tau-req)/np.maximum(.25,direct),0.,1.)
    # k indexes the command actually executed. A sample taken in k is available at k+1.
    valid=c.good.copy()
    # Side channels are sampled and separately audited, never substituted for hidden measurements.
    fault=s['vfault']
    fa=fault[boundaries[:-1]]
    gate_margin=np.full_like(t,-1.e6);switch_times=[]
    excess=[];therm={};joules=[];raw={};peaks={}
    # Only instantaneous limits have an unambiguous location in the dynamic
    # mission. Keep whole-window averages and cumulative limits on the summary.
    rating_mask=np.zeros(N,dtype=bool) if 'events' in test else None
    def issue(ref,what,amount,threshold,*,atol=0.):
        if amount>threshold+atol:excess.append(dict(ref=ref,quantity=what,observed=float(amount),limit=float(threshold)))
    def peak_limit(ref,what,signal,threshold,*,enabled=True):
        values=signal[sl] if enabled else signal
        peak=np.max(values)
        if peak<=threshold:return
        issue(ref,what,peak,threshold)
        if rating_mask is not None:
            # Assign each native sample to its PWM interval. A boundary
            # belongs to the new tick, the very last endpoint to the last.
            hits=np.flatnonzero(signal[sl]>threshold)+sl.start
            rating_mask[np.searchsorted(boundaries[1:-1],hits,side='right')]=True
    def addheat(r,h):
        if r not in raw:raw[r]=h.copy()
        else:raw[r]+=h
    arms=phase_fets(deck.d)
    activity={};channels={}
    bridge=set().union(*arms.values())
    for ref,(gate,source,_) in deck.gates.items():
        vg=volt(gate)-volt(source)
        channels[ref]=means(channel_heat(vg,take(deck.voltage[ref]),deck.channels[ref]))
        if ref in bridge:
            # Keep VGS relative to the *actual* zero-channel-conductance point.
            # VDS alone also observes freewheeling and displacement currents.
            np.maximum(gate_margin,vg-deck.channels[ref][0],out=gate_margin)
        peak_limit(ref,'peak_gate_V',np.abs(vg),deck.d.parts[ref].par['vg_max'],enabled=False)
    for ref,meas in deck.meas.items():
        p=deck.d.parts[ref];vref=volt(meas[-1][0]);power=np.zeros_like(t)
        for pin,key,name in meas:
            if key is None:
                if pin==meas[-1][0]:continue
                # Original ammeter measured pad inflow less the pad's own
                # 1 Gohm shunt. The second leakage path belongs to the IC.
                v=volt(pin)
                branch=-v*1.e-9
                for other,res in deck.adjacent[pin]:
                    branch+=(volt(other)-v)/res
            else:branch=amps(key)
            power+=(volt(pin)-vref)*branch
            # Use plateau current after switching transients for package limits.
            if p.kind=='fet' and name=='D':
                irms=float(np.sqrt(max(0.,np.mean(means(branch**2)[tail]))))
                issue(ref,'drain_rms_A',irms,p.par['A'])
                pulse=pulse_rms(rel[sl],branch[sl],pulse_edges,rating_mask=rating_mask,limit=p.par['pulse_A'])
                issue(ref,'drain_1us_A',pulse,p.par['pulse_A'])
                stress[ref]=dict(drain_peak_A=float(np.max(abs(branch[sl]))),drain_rms_A=irms,drain_1us_A=pulse)
                gate,source,_=deck.gates[ref]
                peaks[ref]=peak_neighborhoods(rel,volt(gate),volt(source),take(deck.voltage[ref]),branch,sl.start)
                stress[ref]['motor_phases']=[p for p in arms if ref in arms[p]]
                edges=k2.fet_metrics(ref,deck,volt(gate)-volt(source),take(deck.voltage[ref]),
                                     branch,rel,sl,boundaries,stress[ref])
                if ref in bridge:
                    switch_times.append(edges)
                    # Retain the actual arm. The opposite FET's transitions
                    # cannot establish a hard transfer for this device.
                    activity[ref]=k2.switch_periods(edges,N)
            if name=='OUT' and 'A' in p.par:
                issue(ref,'output_mean_A',np.mean(means(abs(branch))[tail]),p.par['A'])
        addheat(ref,means(power))
        if p.kind=='driver':
            nodes={role:volt(pin) for pin,_,role in meas}
            hs_all=nodes['HS']-nodes['VSS']
            hs=hs_all[sl]
            ho=nodes['HO'][sl]-nodes['HS'][sl]
            stress[ref]=dict(hs_min_V=float(hs.min()),hs_max_V=float(hs.max()),
                             ho_min_V=float(ho.min()),ho_max_V=float(ho.max()))
            if ref in getattr(deck,'highside',{}):
                vh=take(deck.highside[ref])
                stress[ref].update(supply_min_V=float(vh[sl].min()),supply_max_V=float(vh[sl].max()))
                if 'hb_max_V' in p.par:
                    peak_limit(ref,'hb_abs_V',np.abs(vh),p.par['hb_max_V'])
            peak_limit(ref,'hs_abs_V',np.abs(hs_all),p.par['hs_V'])
        if p.kind=='sense':
            pp,nn=[volt(m[0]) for m in meas[:2]];g=volt(meas[2][0])
            cm=(pp+nn)/2-g
            peak_limit(ref,'cm_max_V',cm,p.par['cm'][1])
            peak_limit(ref,'negative_cm_V',-cm,-p.par['cm'][0])
            peak_limit(ref,'differential_V',np.abs(pp-nn),p.par['diff'])
    # Recover the same instantaneous RESask current at native sample times.
    # Retain only the two endpoint traces, also used for terminal ratings.
    cap_quadrature=np.zeros(N)
    for ref,key,r,a,b in deck.ps:
        ir=(volt(a)-volt(b))*s.conductance(key)
        if deck.d.parts[ref].kind=='cap':
            _,C,pair=deck.store[ref][0]
            v=take(pair)
            cap_quadrature+=means(v*ir)-np.diff(.5*C*v[boundaries]**2)/T
        heat=means(ir**2*r)
        addheat(ref,heat)
        p=deck.d.parts[ref]
        if 'tap_A' in p.par:
            if key.endswith(('_kp','_kn')):
                peak_limit(ref,'kelvin_peak_A',abs(ir),p.par['tap_A'])
                continue
            if key.endswith('_main'):
                issue(ref,'power_W',np.mean(raw[ref][tail]),p.par['W']*(2. if test.get('pulse') else 1.))
        if 'A' in p.par:issue(ref,'rms_A',math.sqrt(max(0.,np.mean(heat[tail])/r)),p.par['A'])
        if 'pulse_A' in p.par:peak_limit(ref,'peak_A',abs(ir),p.par['pulse_A'])
        if 'pulse_J' in p.par and 'events' in test:
            duration=N*T
            limit=p.par['pulse_J']
            if duration>p.par['pulse_s']+1.e-10:raise Incomplete('脉冲记录时长超出器件模型适用范围')
            energy=float(heat.sum()*T)
            issue(ref,'pulse_J',energy,limit)
            peak_limit(ref,'abs_voltage_V',r*abs(ir),p.par['V'])
            stress[ref]=dict(pulse_J=energy,limit_J=limit,pulse_s=duration,
                  stress_ratio=max(energy/limit,float(max(abs(ir[sl])))/p.par['pulse_A']))
        elif 'W' in p.par:
            rating=p.par['W']*(2. if test.get('pulse') and 'pulse_J' not in p.par else 1.)
            issue(ref,'power_W',np.mean(heat[tail]),rating)
            if 'pulse_J' in p.par:peak_limit(ref,'abs_voltage_V',r*abs(ir),p.par['V'])
    for ref,probe in deck.diode_map.items():
        current_d=amps(probe)
        addheat(ref,means(current_d*take(deck.voltage[ref])))
        q=deck.d.parts[ref].par
        if 'A' in q:issue(ref,'mean_A',np.mean(means(abs(current_d))[tail]),q['A'])
        peak_limit(ref,'pulse_A',np.abs(current_d),q['pulse_A'])
    for ref,p in deck.voltage.items():
        q=deck.d.parts[ref].par
        if 'V' in q and deck.d.parts[ref].kind!='tvs':
            peak_limit(ref,'abs_voltage_V',np.abs(take(p)),q['V'],enabled=False)
        if q.get('polar'):peak_limit(ref,'reverse_V',-take(p),.1)
    for ref,spec in deck.store.items():
        delta=np.zeros(N)
        for code,coeff,pair in spec:
            sig=take(pair) if code=='C' else amps(pair[0])
            delta+=np.diff(.5*coeff*sig[boundaries]**2)/T
        if ref in deck.meas:raw[ref]-=delta
        joules.append(delta)
    storage=np.sum(joules,axis=0) if joules else np.zeros(N)
    # Use the charge-conserving identity d(.5*C*v^2)=v*dq for ideal external capacitors.
    # Gear steps are nonuniform. A second trapezoid on the exported rapid current pulses
    # is not the integrator used by ngspice. Keep both estimates and the discrepancy.
    wireheat=[];cu_total=np.zeros(N)
    # Calibrate the energy of a commutation once per phase and PWM cycle.
    # The SPICE solve already contains Coss and conduction loss. Only the
    # incremental pair energy enters the slow electrical/thermal ledger.
    switching=np.zeros(N);switch_heat={};corrections={}
    if 'switching' in deck.cu:
        import edgeenergy
        supply=means(volt('mbus'))
        corrections=edgeenergy.losses(deck.cu['switching'],{k:deck.temp(k) for k in bridge},
                    np.array([means(cu) for cu in current]),supply,activity=activity)
        for ref,add in corrections.items():
            if ref not in raw or np.shape(add)!=(N,) or not np.all(np.isfinite(add)) or np.min(add)<0.:
                raise Unsettled('局部换流能量无法对应整板器件 '+ref)
            addheat(ref,add)
            switching+=add
            switch_heat[ref]=float(np.mean(add[tail]))
    main=main+switching
    # Retain losses per plateau or event for a stateful thermal replay.
    step=test.get('step') if test.get('heated_by') else None
    edges=[]
    if 'events' in test:
        edges=sorted({0,N,*test['events'].values()})
        if edges[0]!=0 or edges[-1]!=N or not all(type(k) is int for k in edges):
            raise Incomplete('热历程事件必须是窗内的整数周期')
    elif step:
        edges=[*range(0,N,step),N]
    scan_heat=[dict(start=a,end=b,seconds=(b-a)*T,
                    heat={r:max(0.,float(np.mean(v[a:b]))) for r,v in raw.items()},wire=[])
               for a,b in zip(edges,edges[1:])]
    for row in scan_heat:
        row['fet_heat_W']=fet_partition(row['heat'],channels,corrections,slice(row['start'],row['end']))
    h=np.empty(N)
    for u,v,a,b,r in deck.wire:
        s.lib.kj_joule(volt(a),volt(b),r,dt2,boundaries,N,h)
        wireheat.append(float(np.mean(h[tail])));cu_total+=h
        for row in scan_heat:row['wire'].append(float(np.mean(h[row['start']:row['end']])))
    if 'spatial' in deck.cu:
        from wirefield import project_heat
        project_heat(deck,volt,means,tail,wireheat,scan_heat,step)
    # Meters use terminal power minus stored energy change. Separate heat sources provide an independent audit.
    boardloss=main+aux+logic-motor-storage-cap_quadrature
    partsum=sum(raw.values(),np.zeros(N))
    residual=boardloss-cu_total-partsum
    for r,v in raw.items():
        val=float(np.mean(v[tail]));therm[r]=max(0.,val)
        if val<-.025:issue(r,'unexpected_generation_W',-val,.025)
    powerface=float(np.mean(boardloss[tail]))
    measured=sum(therm.values())+sum(wireheat)
    avg_motor=float(np.mean(motor[tail]))
    avg_main=float(np.mean(main[tail]))
    avg_aux=float(np.mean(aux[tail]+logic[tail]))
    phase_limit=float(np.abs(current[:,sl]).max())
    # The source rating applies to the entire enabled trajectory, including
    # the first PWM interval. Only plateau measurements use the tail slice.
    source_current=means(amps('vsense'))
    source=k2.source_peaks(source_current)
    if 'fault_start' not in test or test.get('normal_sag'):
        issue('motor','phase_peak_A',phase_limit,95.)
        # Subtracting cumulative trapezoids introduces sub-nanoampere rounding at a rating.
        issue('source','bus_delivered_A',source['bus_delivered_A'],40.5,atol=1.e-9)
        issue('source','bus_return_A',source['bus_return_A'],25.5,atol=1.e-9)
        if rating_mask is not None:
            rating_mask|=(source_current>40.5+1.e-9)|(source_current< -25.5-1.e-9)
            if phase_limit>95.:
                hits=np.flatnonzero(np.any(abs(current[:,sl])>95.,axis=0))+sl.start
                rating_mask[np.searchsorted(boundaries[1:-1],hits,side='right')]=True
    gate_fraction=k2.active_fraction(rel,gate_margin,boundaries)
    vbus=means(volt('mbus'))
    energized=(gate_fraction>.03)&(fa>=2.)
    valid&=energized
    sample_valid=c.good[1:]&energized[:-1]
    progress*=valid
    use=slice(win,N-1)
    ok=sample_valid[use]
    drift=err[use].mean(axis=0)
    st_err=float(.5*np.mean(np.sqrt((err[use]**2).mean(axis=0))+np.abs(drift)))
    dynamic=rmse(error_now[use])
    delta_abc=np.max(abs(current.sum(axis=0)))
    summary=dict(id=test['id'] if 'id' in test else 'test',points=s.size,solver_seconds=s.seconds,
                 start_s=float(win*T),end_s=float(N*T),cycles=N,request_Nm=float(np.mean(req[tail])),
                 actual_Nm=float(np.mean(tau[tail])),tracking=float(np.mean(progress[tail])),
                 good=float(np.mean(progress[tail]>=.9)),active=float(np.mean(gate_fraction[tail])),
                 enable_fraction=float(np.mean(valid[tail])),missed=int(np.sum(~c.good[1:])),
                 current_A=phase_limit,steady_error_A=st_err,dynamic_error_A=dynamic,bias_A=drift.tolist(),
                 dynamic_p95_A=float(np.percentile(abs(error_now[use]),95)),calibration=c.cal.tolist(),
                 adc_ok_fraction=float(np.mean(ok)),bus_feedback_V=float(np.mean(c.feedback[tail,0])),
                 bus_V=float(np.mean(vbus[tail])),temperature_feedback_C=float(np.mean(c.feedback[tail,1])),
                 bus_abs_error_V=float(np.mean(abs(c.feedback[tail,0]-vbus[tail]))),
                 bus_ok=bool(c.low_ok[tail,0].all()),temp_ok=bool(c.low_ok[tail,1].all()),
                 analog_bus_V=float(np.mean(c.diag[tail,0])/cfg['bus_scale']),
                 analog_temp_C=float((np.mean(c.diag[tail,1])-cfg['temp_v0'])/cfg['temp_slope']),
                 stress=stress,peak_evidence=peaks,
                 switching_W=float(np.mean(switching[tail])),switch_heat_W=switch_heat,
                 fet_heat_W=fet_partition(therm,channels,corrections,tail),
                 raw_loss_W=powerface-float(np.mean(switching[tail])),
                 raw_rail_W=avg_main-float(np.mean(switching[tail])),
                 rail_W=avg_main,aux_W=avg_aux,motor_W=avg_motor,winding_W=float(np.mean(winding[tail])),
                 storage_W=float(np.mean(storage[tail])),loss_W=max(0.,powerface),heat_W=measured,copper_W=sum(wireheat),
                 balance_W=float(np.mean(residual[tail])),motor_balance_W=float(np.mean(motor_residual[tail])),
                 motor_quadrature_W=float(np.mean((magnetic-stored_motor)[tail])),
                 quadrature_W=float(np.mean(cap_quadrature[tail])),uncorrected_W=float(np.mean((boardloss+cap_quadrature)[tail])),
                 sum_abc_A=float(delta_abc),overlimits=excess,
                 data_ok=bool(not excess and np.mean(valid[tail])>.95),**source)
    data=k2.sensing_stats(deck,c,err_ap,error_now,sample_valid,use,tail)
    energy,timeline=k2.energy_stats(test,rel,boundaries,means,tail,main,aux+logic,motor,storage,
                                    boardloss,volt('mbus'),volt('source'),amps('vsense'),
                                    raw_main+raw_logic+raw_aux,gate_margin,gate_fraction)
    # Debit exactly the same increment at the energy source. Peak current,
    # control and voltage traces remain the resolved electrical quantities.
    paid=float(np.sum(switching[tail])*T)
    energy['switching_J']=paid
    energy['battery_J']+=paid
    energy['returned_J']=max(0.,energy['returned_J']-paid)
    timeline['battery']=(np.asarray(timeline['battery'])+switching).tolist()
    timeline['switching']=switching.tolist()
    timeline['source_A']=source_current.tolist()
    timeline['rating_exceeded']=rating_mask.astype(int).tolist() if rating_mask is not None else [0]*N
    data.update(energy)
    data['stress_ratio']=max((v['stress_ratio'] for v in stress.values() if 'stress_ratio' in v),default=1.)
    data['motor_switches']=sorted(bridge)
    data['bridge_edges']=sum(int(np.count_nonzero((edges>=win*T)&(edges<N*T))) for edges in switch_times)
    data['auxiliary_switches']=sorted(set(deck.gates)-bridge)
    summary['metrology']=data
    if 'fault_start' in test and not test.get('normal_sag'):
        load=load_motor
        summary['fault']=k2.event(test,rel,current,gate_margin,fault,volt('mbus'),load,progress,lead(8),boundaries)
    rows=[]
    if keep_trace:
        switches=np.sort(np.concatenate(switch_times)) if switch_times else np.array([])
        prev=np.searchsorted(switches,ends,side='right')-1
        for k in range(N-1):
            rows.append(dict(read_cycle=k+1,slow_update=int(k%20==0),bus_code=c.low_codes[k,0],temp_code=c.low_codes[k,1],
                bus_held_V=c.feedback[k,0],temp_held_C=c.feedback[k,1],bus_ok=int(c.low_ok[k,0]),temp_ok=int(c.low_ok[k,1]),
                sample_valid=int(sample_valid[k]),case=test.get('id','test'),cycle=k,t_s=k*T,sample_s=float(ends[k]),use_s=(k+1)*T,
                last_gate_edge_s=float(switches[prev[k]]) if prev[k]>=0 else None,
                aperture_center_s=float(ends[k]-.125e-6),ready_s=float(ends[k]+.75e-6),
                aperture_u_A=aperture[k,0],aperture_v_A=aperture[k,1],aperture_w_A=aperture[k,2],
                use_u_A=now[k,0],use_v_A=now[k,1],use_w_A=now[k,2],
                used_u_A=c.used[k+1,0],used_v_A=c.used[k+1,1],used_w_A=c.used[k+1,2],
                command_Nm=req[k],torque_Nm=tau[k],tracking=progress[k],observed=int(valid[k]),u_A=true[k,0],v_A=true[k,1],w_A=true[k,2],
                adc_u_A=c.iest[k+1,0],adc_v_A=c.iest[k+1,1],adc_w_A=c.iest[k+1,2],vbus_V=vbus[k],
                fault_n_V=fa[k],gates_on_fraction=gate_fraction[k],main_W=main[k],aux_W=aux[k]+logic[k],
                motor_W=motor[k],storage_W=storage[k],quadrature_W=cap_quadrature[k],loss_W=boardloss[k],cu_W=cu_total[k],
                current_valid=int(c.good[k+1]),adc_u_V=c.sensed[k+1,0],adc_v_V=c.sensed[k+1,1],adc_w_V=c.sensed[k+1,2],
                pwm_u=c.duty[k,0],pwm_v=c.duty[k,1],pwm_w=c.duty[k,2],
                **{key:value[k] for key,value in timeline.items()}))
    return dict(summary=summary,timeline=timeline,
                protection_trace=k2.protection_trace(test,rel,current,load_motor,summary.get('fault')),heat=therm,wire=wireheat,scan_heat=scan_heat,sample_valid=sample_valid.tolist(),trace=rows,progress=progress.tolist(),torque=tau.tolist(),
                request=req.tolist(),bias=drift.tolist(),valid=valid.tolist(),now_error=np.sqrt((error_now**2).mean(axis=1)).tolist(),
                error=err.tolist(),use_error=error_now.tolist(),fault_n=fa.tolist(),bus=vbus.tolist())


def run(d,cu,test,heat=None,fine=False,trace=False):
    from circuit import Deck
    deck=Deck(d,cu,test,heat,fine=fine)
    s,c=deck.do()
    return evaluate(deck,s,c,trace)
