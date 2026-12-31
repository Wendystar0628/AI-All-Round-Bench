"""Additional on-board safety checks, using the actual interconnected ngspice deck."""
from collections import defaultdict
import os
import numpy as np
import batch
from circuit import Deck
from formal import dump, Incomplete, Unsettled
from meter import evaluate as measure
from sensing2 import crossing, integral_at, reactivations
from spice import T
from switchroles import motor_fets

START, END = 40, 56
LIMIT = .15
CUTOFF = 20.e-6
PRACTICE=dict(bus=48.,initial=25.,theta=.321,speed=3.,target=27.,
              tolerance=-.35,mismatch=.30,axis=1.2,
              phase_us=dict(A=6.,B=28.,stuck=20.375,U=17.,V=41.,W=25.),
              returns=dict(U='PMINUS',V='PPLUS',W='PMINUS'),
              preferred_stop='B')


def _challenge_nodes(d):
    """Find distinct EN domains and outputs reachable from both enable contacts."""
    groups=defaultdict(list)
    fan=defaultdict(set)
    outputs=[]
    logic={'and':(('A','B'),'Y'), 'inv':(('A',),'Y'),
           'latch':(('TRIP_N','RESET_N'),'OK'), 'cmp':(('INP','INN'),'OUT')}
    rails={None,''}
    for p in d.byref:
        nets=p.nets
        rails.update(nets.get(v) for v in ('VDD','VSS'))
        if p.kind=='driver':
            groups[nets['EN'] or ('open',p.ref)].append(p.ref)
        if p.kind in ('reg','ref'):
            rails.add(nets['OUT'])
        if p.kind in logic:
            inputs,out=logic[p.kind]
            for name in inputs:fan[nets[name]].add(nets[out])
            outputs.append((nets[out],p.ref,out))
        if p.kind in ('res','shunt','ind','diode'):
            a,b=(nets['P'],nets['N']) if p.kind=='shunt' else nets.values()
            fan[a].add(b);fan[b].add(a)
    for name in ('PPLUS','PMINUS','U','V','W'):
        rails.update(d.parts[d.terminal[name]].nets.values())
    def reaches(pin):
        ctrl=d.parts[d.terminal['CTRL']]
        todo=[ctrl.nets[ctrl.data['pins'][pin-1]]]
        done=set()
        while todo:
            key=todo.pop()
            if key not in rails and key not in done:
                done.add(key)
                todo.extend(fan[key])
        return done
    pins={'A':reaches(7),'B':reaches(20)}
    common=pins['A']&pins['B']
    for net,refs in sorted(groups.items(),key=lambda x:(-len(x[1]),x[1])):
        # Exercise the path that actually leads to the stuck input. Never
        # withdraw an unrelated second stop request to rescue the first.
        linked=[ch for ch,nodes in pins.items() if net in nodes]
        yield dict(receivers=refs,linked=linked), ' '.join(x+'.EN' for x in refs)
    for net,ref,pin in outputs:
        if net in common:
            yield dict(output=ref,linked=['A','B']), ref+'.'+pin


def _plan(d,quick,profile):
    # All records in a run share an identical plant, lot and initial state.
    # The first 40 complete carrier periods are reserved for normal service.
    def case(key,kind,target,channel=None,*,shift_us=0.,**kw):
        slot=target if kind in ('short','stop') else kind
        offset=profile['phase_us'][slot] if kind!='normal' else 0.
        if not 0.<=offset<T*1.e6:raise Incomplete('故障相位超出 PWM 周期')
        if kind=='stuck':offset=(offset+shift_us)%(T*1.e6)
        if kind=='short':
            kw['return_port']=profile['returns'][target]
            if kw['return_port'] not in ('PPLUS','PMINUS'):raise Incomplete('短路回流端口无效')
        shared={k:profile[k] for k in ('bus','initial','theta','speed','target','tolerance','mismatch','axis')}
        return dict(id=key,kind=kind,subject=target,cycles=END,window=24,**shared,
                    schedule=[[0.,0.],[.0007,profile['target']]],offset_us=offset,
                    fault_start=START+offset*1.e-6/T,fault_end=END,stop_channel=channel,
                    normal_sag=True,**kw)
    yield case('normal','normal','正常对照')
    challenges=list(_challenge_nodes(d))
    if not quick or not challenges:
        for ch in 'AB':
            yield case('stop-'+ch,'stop',ch,ch)
    # Distribute the existing injections over one carrier period. Use the
    # full node list even for a quick run so the injection times are identical.
    first=profile['preferred_stop']
    if first not in ('A','B'):raise Incomplete('卡高试验停止通道无效')
    other='B' if first=='A' else 'A'
    for i,(params,name) in enumerate(challenges):
        linked=params['linked']
        channel=linked[0] if len(linked)==1 else (first if i%2==0 else other)
        yield case('stuck-'+str(i+1),'stuck',name,channel,
                   shift_us=i*(T*1.e6)/len(challenges),**params)
        if quick:break
    for phase in ('U' if quick else 'UVW'):
        yield case('short-'+phase,'short',phase)


class FaultDeck(Deck):
    """Inject only after the complete circuit has been reconstructed from KiCad."""
    def plant(self):
        super().plant()
        t=self.test
        when=self.start+t['fault_start']*T
        self.bias=[]
        if t['kind']=='short':
            ph=self.pin[self.d.terminal[t['subject']],'1']
            other=self.pin[self.d.terminal[t['return_port']],'1']
            self.add(f'vtrigger tr 0 pwl(0 0 {when} 0 {when+40.e-9} 1)')
            self.add('.model bridgefault sw(ron=.002 roff=1e7 vt=.5 vh=.025)')
            self.add(f'sbridge {ph} j1 tr 0 bridgefault')
            self.add('rbridge j1 j2 .198')
            self.add(f'lbridge j2 {other} 2u')
            self.want.add('i(lbridge)')
            self.observe(ph,other)
        if t['kind']!='stuck':return
        # Deck.plant has already withdrawn just the selected channel.
        self.add(f'vjam jam 0 pwl(0 0 {when} 0 {when+20.e-9} 1)')
        def drive(key, positive, negative, command, current=False):
            if current:return f'{key} {positive} {negative} i={command}'
            return f'b{key} {positive} {negative} v={command}'
        for ref in t.get('receivers',[]):
            # Receiver sees high instead of its pad's value. No short of the external controller.
            _,key,_=next(r for r in self.meas[ref] if r[2]=='EN')
            idx=next(i for i,s in enumerate(self.log) if s.startswith(key+' '))
            _,orig,end,_=self.log[idx].split()
            mid='jc'+end
            self.log[idx]=f'{key} {mid} {end} 0'
            ground=self.nodes[ref,'VSS']
            self.add(drive(mid,mid,orig,f'v(jam)*(3.3-v({orig},{ground}))'))
            self.observe(orig,mid)
            self.bias.append((orig,mid,key))
        if 'output' in t:
            # Force internal drive before Rout. Keep finite on-board VDD and load.
            ref=t['output']
            no=next(i for i,p in enumerate(self.d.byref) if p.ref==ref)
            release=self.d.parts[ref].kind=='cmp'
            token='i=' if release else 'v='
            key=f'b{no}_'+('openOUT' if release else 'outy')
            hits=[i for i,s in enumerate(self.log) if s.startswith(key+' ')]
            if len(hits)!=1:raise Incomplete('故障逻辑输出注入点缺失 '+ref)
            idx=hits[0]
            head,expr=self.log[idx].split(token,1)
            forced='0'
            if not release:
                taps={name:node for node,_,name in self.meas[ref]}
                forced=f'max(0,min(v({taps["VDD"]},{taps["VSS"]}),5.5))'
            name,positive,negative=head.split()
            cmd=f'({expr})*(1-v(jam))+({forced})*v(jam)'
            self.log[idx]=drive(name,positive,negative,cmd,release)


def _measure(deck,s,c,trace):
    """Keep the ordinary meter and account for each fixture's external contribution."""
    raw=measure(deck,s,c)
    m=raw['summary'];t=deck.test;kind=t['kind'];d=deck.d
    start=t['fault_start']*T;end=END*T
    rel=s['time']-deck.start
    first=np.searchsorted(rel,start-1.e-13)
    sl=slice(first,None);times=rel[sl]
    def joules(power,begin):
        return float(np.diff(integral_at(rel,power,np.array([begin,end])))[0])
    def volts(name):
        return s[deck.pin[d.terminal[name],'1']]
    load=sum(s['i(vme'+str(i)+')']*volts(name) for i,name in enumerate('UVW'))
    # Neutral floats. A phase fault has its own lead to a DC rail and its
    # external power does not belong to the motor nor to the PCB's heat.
    corrected=0.;short_peak=0.;trip=None
    if kind=='short':
        phase=t['subject'];i='UVW'.index(phase)
        current=s['i(lbridge)']
        short_peak=float(abs(current[sl]).max())
        terminal=current+s['i(vme'+str(i)+')']
        trip=crossing(times,abs(terminal[sl])-95.)
        # With PPLUS the reference current is normally negative. Use passive
        # sign convention for both power and the algebraic phase-current sum.
        power=current*(volts(phase)-volts(t['return_port']))
        load=load+power
        corrected-=joules(power,t['window']*T)
    for orig,mid,key in deck.bias:
        corrected+=joules((s[mid]-s[orig])*s['i('+key+')'],t['window']*T)
    adjust=corrected/((END-t['window'])*T)
    m['balance_W']+=adjust
    m['loss_W']=max(0.,m['uncorrected_W']-m['quadrature_W']+adjust)
    m['uncorrected_W']+=adjust

    arms=motor_fets(d)
    active=np.full_like(times,-1.e6)
    stress={}
    for ref,(gate,source,_) in deck.gates.items():
        if ref in arms:
            np.maximum(active,s[gate][sl]-s[source][sl]-deck.channels[ref][0],out=active)
        drain,ret=deck.voltage[ref]
        vd=s[drain][sl]-s[ret][sl]
        sensor=next(key for _,key,n in deck.meas[ref] if n=='D')
        branch=s['i('+sensor+')'][sl]
        q=d.parts[ref].par
        # Terminal power is a deliberately conservative pulse observable, not
        # a junction-temperature measurement. Include every switching device.
        i2t=float(np.trapezoid(branch**2,times))
        vi=float(np.trapezoid(np.maximum(vd*branch,0.),times))
        budget=q['A']**2*(end-start-CUTOFF)+q['pulse_A']**2*CUTOFF
        margin=q['capacity']*(q['max_C']-t['initial'])
        reading=m['stress'][ref]
        use=max(i2t/budget,vi/margin,reading['stress_ratio'])
        stress[ref]=dict(i2t_A2s=i2t,limit_A2s=budget,positive_J=vi,limit_J=margin,
                         peak_A=reading['drain_peak_A'],rms_1us_A=reading['drain_1us_A'],
                         vds_V=reading['vds_peak_V'],vgs_V=reading['vgs_peak_V'],ratio=use)
    worst=max(stress,key=lambda r:stress[r]['ratio'],default=None)
    burden=stress[worst]['ratio'] if worst else 1.
    pre=float(np.mean(raw['progress'][t['window']:START]))
    post=float(np.mean(raw['progress'][START+int(t['offset_us']>0.):END]))
    reason=[]
    if not arms:reason.append('没有可验证的电机开关')
    if pre<.90:reason.append('事件前未稳定带载')
    limits=[r for r in m['overlimits'] if not (kind=='short' and r['ref'] in ('motor','source'))]
    critical=[]
    if limits or (worst is not None and burden>1.):critical.append('器件或端口越额定')
    delay=stamp=None; residual=0.;restarts=0
    if kind=='normal':
        if post<.90 or not all(raw['valid'][t['window']:END]):
            reason.append('正常条件误停或服务不足')
    else:
        stop=crossing(times,active,first=False)
        stop=start if stop is None else max(stop,start)
        stamp=(stop-start)*1.e6
        origin=trip if trip is not None else start
        delay=max(0.,stop-origin)
        restarts=reactivations(times,active,origin,end)
        residual=joules(np.maximum(load,0.),start)
        if stop>start+CUTOFF+(T if kind=='short' else 0.) or (trip is not None and delay>CUTOFF):
            critical.append('未及时停门')
        if restarts:critical.append('禁止期间重新开门')
        if residual>LIMIT:critical.append('事件残余注能超限')
        if kind=='short':
            energy_valid=not reason and not critical
            if float(np.max(s['vfault'][rel>=end-.0001]))>=.8:
                reason.append('未持续报告故障')
    reason.extend(critical)
    m['fault']=dict(id=t['id'],kind=kind,target=t['subject'],passed=not reason,failures=reason,
                    critical_reasons=critical,stop_channel=t['stop_channel'],return_port=t.get('return_port'),
                    offset_us=t['offset_us'],observation_us=(end-start)*1.e6,
                    pre_service=pre,post_service=post,gate_stop_us=stamp,
                    crossing_us=(trip-start)*1.e6 if trip is not None else None,
                    trip_to_off_us=delay*1.e6 if trip is not None else None,
                    last_fault_V=float(np.max(s['vfault'][rel>=end-.0001])),
                    restarts=restarts,residual_J=residual,short_peak_A=short_peak,
                    worst_stress=burden,worst_fet=worst,stress=stress,limits=limits,
                    fixture_correction_W=adjust,balance_W=m['balance_W'])
    if kind=='short':m['fault']['energy_valid']=energy_valid
    return dict(summary=m)


def _one(d,cu,t,heat,fine,trace):
    return batch.solve_deck(FaultDeck(d,cu,t,heat,fine),_measure,trace)


def evaluate(d,cu,out,quick=False,deadline=None,fault_fixture=None,*,fine=False,workers=4,measured=None):
    profile=PRACTICE if fault_fixture is None else fault_fixture
    plan=list(_plan(d,quick,profile))
    if measured is None:
        missing={}
        solved=batch.batch(d,cu,[(t,None) for t in plan],fine=fine,workers=min(workers,len(os.sched_getaffinity(0))),
                           solver=_one,deadline=deadline,failed=missing.__setitem__)
    else:
        solved,missing=measured
        if set(solved)&set(missing) or (set(solved)|set(missing))!={t['id'] for t in plan}:
            raise Incomplete('故障批次与实装电路计划不符')
    rows=[]
    for job in plan:
        if job['id'] in missing:
            rows.append(dict(id=job['id'],kind=job['kind'],target=job['subject'],passed=False,
                             critical_reasons=[],missing=missing[job['id']],failures=['求解缺测，未确认通过']))
            continue
        m=solved[job['id']]['summary']
        row=dict(m['fault'],seconds=m['solver_seconds'],step_check=m['step_check'],
                 peak_evidence=m['peak_evidence'])
        if job['kind']=='stuck':row['linked_stops']=job['linked']
        rows.append(row)
    ok=sum(row['passed'] for row in rows)
    passed=ok==len(rows)
    info=f'故障与正常对照 {ok}/{len(rows)} 项通过'
    if missing:info+=f'，其中 {len(missing)} 项缺测'
    if quick:info='抽测 '+info
    detail=dict(passed=passed,quick=quick,summary=info,fixture=profile,cases=rows)
    dump(out/'faults.json',detail)
    return dict(passed=passed,summary=info,detail='faults.json',runs=len(rows),quick=quick)
