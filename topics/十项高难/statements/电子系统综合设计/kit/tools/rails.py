"""Rail load-step and analog step response from the fitted board, plus local VDD hold-up.
Power-stage device models are shared with the long campaign. The high frequency
fixture uses FasterHenry + ngspice independently of the averaged regulator.
"""
import numpy as np,subprocess,math,os,tempfile
from contextlib import contextmanager
from pathlib import Path
from formal import dump,Unsettled
from boardtests import cutoff,remaining

NUMERICAL=(Unsettled,OSError,subprocess.SubprocessError,np.linalg.LinAlgError)

@contextmanager
def solver_core():
    """Serial fixtures and their native children inherit one CPU."""
    allowed=os.sched_getaffinity(0)
    try:
        os.sched_setaffinity(0,{min(allowed)})
        yield
    finally:
        os.sched_setaffinity(0,allowed)

def _simulate(lines,cols,finish,step,deadline=None):
    with tempfile.TemporaryDirectory() as td:
        path=Path(td)
        text='\n'.join([*lines,'.control','set wr_singlescale','set wr_vecnames','set numdgt=13',
                        f'tran {step:.10g} {finish:.10g} 0 {step:.10g}',
                        'wrdata rail.dat '+' '.join(cols),'quit','.endc','.end',''])
        (path/'probe.cir').write_text(text,encoding='ascii')
        try:
            done=subprocess.run(['ngspice','-b','probe.cir'],cwd=path,timeout=remaining(deadline,90),
                                stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
            wave=path/'rail.dat'
            if done.returncode or not wave.is_file() or any(s in done.stdout.lower() for s in (b'aborted',b'error:',b'unknown parameter')):
                raise Unsettled('RAILS 瞬态未收敛，需复核')
            a=np.loadtxt(wave,skiprows=1)
        except (OSError,ValueError,subprocess.TimeoutExpired) as exc:
            raise Unsettled('RAILS 求解或读取异常') from exc
    if (a.ndim!=2 or a.shape[1]!=1+len(cols) or not np.isfinite(a).all() or abs(a[-1,0]-finish)>1e-13
        or a[0,0]>1e-9 or np.any(np.diff(a[:,0])<0)):
        raise Unsettled('RAILS 波形缺失')
    return a.T

def _pwl(times):
    points=['0 0'];last=0
    for t,x in times:
        if last==x:continue
        points += [f'{t:.6f}u {last}',f'{t+.02:.6f}u {x}']
        last=x
    return 'pwl('+' '.join(points)+')'

def _board(d,cu,step=20e-9,deadline=None):
    from circuit import Deck
    fixture=Deck(d,cu,dict(initial=70.,cycles=2,bus=48.,theta=0.,speed=0.))
    # Sequence: zero -> all high -> zero -> U -> zero -> V,W -> zero.
    states=[(2,'000'),(6,'111'),(13,'000'),(19,'100'),(29,'000'),(35,'011'),(45,'000')]
    cmds={}
    for i in range(6):
        seq=[]
        for t,state in states:
            enabled=int(state[i//2])==1-i%2
            seq.append((t+(d.cfg['dead_us'] if enabled and d.cfg['mode']==6 else 0),3.3*enabled))
        cmds[i]=_pwl(seq)
    cmds[6]='3.3'
    cmds[7]=cmds[8]=_pwl([(1.,3.3)])
    lines=[]
    for row in fixture.log:
        if row.startswith(('.save ','.tran ','.end')):continue
        if row.endswith(' external'):row=row[:-8]+cmds[int(row[2])]
        lines.append(row)
    loads=[p for p in d.byref if p.kind in ('driver','sense')]
    cols=['i(vme'+str(i)+')' for i in range(3)]+['v(h1)','v(h2)','v(h3)']
    for phase in 'UVW':
        cols.append(f'v({fixture.pin[d.terminal[phase],"1"]},{fixture.pin[d.terminal["PMINUS"],"1"]})')
    for j,p in enumerate(loads):
        up,lo=(fixture.nodes[p.ref,k] for k in ('VDD','VSS'))
        amp=.070 if p.kind=='driver' else .008
        lines.append(f'ihead{j} {up} {lo} pulse(0 {amp} 15u 50n 50n 1.8u 100u)')
        cols.append(f'v({up},{lo})')
    for p in loads:
        if p.kind=='driver':
            hb,hs=fixture.highside[p.ref]
            cols.append(f'v({hb},{hs})')
    # Restrict disk and transient memory to the requested probes.
    taps=sorted(set(c for probe in cols for c in ([probe] if probe.startswith('i(') else
                    ['v('+pin+')' for pin in probe[2:-1].split(',')])))
    for k in range(0,len(taps),10):lines.append('.save '+' '.join(taps[k:k+10]))
    a=_simulate(lines,cols,51e-6,step,deadline)
    return loads,a
def _terminal(p,k):
    return p.ref,str(1+p.data['pins'].index(k))

def _paths(d,p,role,limit):
    # Shortest series impedance bound at 10 MHz. Geometry is solved later.
    from collections import defaultdict
    import heapq,itertools
    adj=defaultdict(list)
    for part in d.byref:
        if part.kind not in ('res','shunt','ind'):continue
        a,b=part.data['pins'][:2]
        r=part.par.get('ohm',part.par.get('esr',0.))+2*part.par.get('lead_ohm',0.)
        h=part.par.get('H',part.par.get('esl',0.))
        w=math.hypot(r,2*math.pi*1.e7*h)
        if w>limit:continue
        for a1,b1 in ((a,b),(b,a)):
            if part.nets[a1] and part.nets[b1]:
                adj[part.nets[a1]].append((part.nets[b1],w,r,h,_terminal(part,a1),_terminal(part,b1)))
    if not p.nets[role]:return {}
    unique=itertools.count()
    q=[(0.,next(unique),p.nets[role],0.,0.,[],_terminal(p,role))]
    visited={}
    while q:
        cost,_,net,r,h,path,first=heapq.heappop(q)
        if net in visited:continue
        visited[net]=(r,h,path,first)
        for other,w,dr,dh,a,b in adj[net]:
            if cost+w<=limit and other not in visited:
                heapq.heappush(q,(cost+w,next(unique),other,r+dr,h+dh,path+[(first,a)],b))
    return visited

def _candidates(d,p):
    positive=_paths(d,p,'VDD',5.)
    negative=_paths(d,p,'VSS',5.)
    candidates=[]
    for cap in d.byref:
        if cap.kind!='cap':continue
        for a,b in (('P','N'),('N','P')):
            if cap.nets[a] not in positive or cap.nets[b] not in negative:continue
            if a=='N' and cap.par['polar']:continue
            if cap.nets[a]==cap.nets[b]:continue
            rp,hp,pathp,ap=positive[cap.nets[a]]
            rn,hn,pathn,an=negative[cap.nets[b]]
            pos=pathp+[(ap,_terminal(cap,a))]
            neg=pathn+[(an,_terminal(cap,b))]
            legs=[(y,x) for x,y in pos[::-1]]+neg
            candidates.append((cap,legs,rp+rn,hp+hn))
            break
    # Limit the comparison to the local bank. Never rank by submitted names.
    candidates.sort(key=lambda z:(math.dist(p.at,z[0].at),*z[0].at,z[0].back,z[0].pid))
    return candidates

def _branches(d,p,field,deadline=None):
    candidates=_candidates(d,p)
    branches=[]
    for cap,legs,r,h in candidates[:8]:
        remaining(deadline,20,fixed=True)
        if field is None:raise Unsettled('RAILS 局部铜网未取得')
        try:port=field.loop(legs)
        except ValueError as exc:raise Unsettled('RAILS 铜网不一致 '+str(exc)) from exc
        q=cap.par
        branches.append(dict(ref=cap.ref,**port,ohm=port['R_mOhm']*.001+q['esr']*1.09+r,
                             L_total_nH=port['L_nH']+.60+1.e9*h,F=q['F']*q['bias']))
    if len(branches)>1:
        remaining(deadline,30,fixed=True)
        coupled=_coupled(field,[item[1] for item in candidates[:8]])
        for j,b in enumerate(branches):
            b['L_total_nH']+=float(coupled[j,j])-b['L_nH']
            b['L_nH']=float(coupled[j,j])
            b['mutual_nH']=coupled[j,:j].tolist()
    return branches,len(candidates)

def _coupled(field,paths):
    """Project a shared PEEC network onto closed capacitor-current loops."""
    groups={}
    for loop in paths:
        for a,b in loop:
            pins=groups.setdefault(field.pins[a],[])
            if a not in pins:pins.append(a)
            if b not in pins:pins.append(b)
    ports,M,_,meta=field.network(list(groups.values()))
    # Voltage references are the first port of each copper net, not zero-volt returns.
    idx={a:i for i,(a,b) in enumerate(ports)}
    B=np.zeros((len(ports),len(paths)))
    for j,loop in enumerate(paths):
        for a,b in loop:
            if a in idx:B[idx[a],j]+=1.
            if b in idx:B[idx[b],j]-=1.
    block=B.T@M@B
    return (block+block.T)*.5

def _charge(d,p,v):
    if p.kind=='sense':return 1.e-9
    gates=[_paths(d,p,k,100.) for k in ('LO','HO')]
    loads=[sum(x.par['gate_F'] for x in d.byref if x.kind=='fet' and x.nets['G'] in g) for g in gates]
    return max(40.e-9,max(loads)*max(v,0.))

def _pulse(q,branches,step=.4e-9,deadline=None):
    deck=['KJ local high frequency VDD-VSS hold-up test',
          '.options method=gear maxord=2 numdgt=12 gmin=1e-11 reltol=.0001 abstol=1e-9 vntol=1e-7']
    deck.extend([f'ib pin 0 pulse(0 {q/1e-7:.11g} 20n 20n 20n 80n 2u)','rb pin 0 1e8'])
    for k,b in enumerate(branches):
        u=f'f{k}'
        deck.extend([f"r{u} pin a{u} {b['ohm']:.11g}",f"l{u} a{u} b{u} {b['L_total_nH']:.11g}n",
                     f"c{u} b{u} 0 {b['F']:.11g}"])
        for m,M in enumerate(b.get('mutual_nH',[])):
            coupling=M/math.sqrt(b['L_total_nH']*branches[m]['L_total_nH'])
            if abs(coupling)>1.e-10:
                deck.append(f'k{k}_{m} l{u} lf{m} {coupling:.12g}')
    return _simulate(deck,['v(pin)'],400.e-9,step,deadline)

def _settle(t,bad,begin,end):
    idx=np.flatnonzero((t>=begin)&(t<=end)&bad)
    if not len(idx):return 0.
    return float(min(end,t[min(len(t)-1,idx[-1]+1)])-begin)

def _channels(d,a):
    t=a[0]*1.e6
    cfg=d.cfg
    base=np.array(cfg['zero_v'])
    zero=np.where(abs(a[4:7,0]-base)<=.05,a[4:7,0],base)
    phase=cfg['phase_map']
    sampled=(a[4:7]-zero[:,None])/np.asarray(cfg['v_per_a'])[:,None]
    measured=np.array([sampled[j] if j>=0 else -np.sum(sampled[[i for i in phase if i>=0]],axis=0) for j in phase])
    test=np.linspace(19,50,1551)
    cm=(t>=6)&(t<=18.9)
    rows=[]
    for j,name in enumerate('UVW'):
        required=[phase[j]] if phase[j]>=0 else [v for v in phase if v>=0]
        h=a[np.array(required)+4,:][:,t>=5]
        clipped=bool(h.min()<0. or h.max()>=3.3)
        true=a[j+1]
        dv=a[7+j]
        error=np.abs(measured[j]-true)
        peak=float(np.max(error[cm]))
        settle=max(_settle(t,error>.2,lo,lo+5) for lo in [6.,13.])
        # Time-uniform comparison. Solver samples are dense at every switch edge.
        dynamic=float(np.percentile(np.interp(test,t,error),95))
        actual=float(np.ptp(true[t>=19]))
        def span(lo,hi):
            return dv[(t>=lo)&(t<=hi)]
        swing=float(min(span(9.,12.))-max(max(span(4.,5.)),max(span(16.,18.))))
        exercised=bool(swing>=40. and actual>=1.)
        passed=bool(exercised and not clipped and peak<=1.5 and settle<=2.5 and dynamic<=1.5)
        rows.append(dict(phase=name,peak_A=peak,settle_us=settle,dynamic_A=dynamic,
                         clipped=clipped,excited=exercised,swing_V=swing,phase_pp_A=actual,passed=passed))
    return rows,measured

def _dc_ok(item):
    driver=item['kind']=='driver'
    return (item['min_V']>=item['low_limit_V'] and item['max_V']<=item['high_limit_V']
            and (not driver or (item['hb_min_V']>=item['low_limit_V'] and item['hb_peak_V']<=item['hb_rating_V']))
            and item['peak_deviation_V']<=(.45 if driver else .1) and item['settle_us']<=1.8)

def _missing_hf(item,exc):
    # A recorded DC excursion remains a failure even if HF could not run.
    item.update(missing=str(exc) or type(exc).__name__,missing_stage='hf',
                passed=None if _dc_ok(item) else False)

def _supply(d,cu,loads,a,step,deadline=None):
    from edgefield import Field
    t=a[0]*1.e6
    try:field=Field(d,cu)
    except NUMERICAL as exc:
        field=None
        field_error=str(exc) or type(exc).__name__
    records=[]
    waves=[]
    drivers=[p for p in loads if p.kind=='driver']
    hb={p.ref:w for p,w in zip(drivers,a[10+len(loads):],strict=True)}
    for p,y in zip(loads,a[10:10+len(loads)],strict=True):
        v=float(np.interp(14.85,t,y))
        h=p.kind=='driver'
        lo=p.par['uvlo'] if h else p.par['minV']
        hi=p.par['V']
        ymin=float(y.min());ymax=float(y.max())
        span=float(np.max(abs(y[(t>=15)&(t<19)]-v)))
        settle=_settle(t,abs(y-v)>.01*max(v,1.),16.9,18.99)
        q=_charge(d,p,v)
        item=dict(ref=p.ref,kind=p.kind,dc_V=v,min_V=ymin,max_V=ymax,drop_V=float(v-min(y[(t>=15)&(t<19)])),settle_us=settle,
                  peak_deviation_V=span,low_limit_V=lo,high_limit_V=hi,paths=None,available_paths=None,
                  charge_nC=q*1e9,hf_min_V=None,hf_max_V=None,hf_drop_V=None,hf_pp_V=None,passed=False)
        if h:
            # Uniform high-command samples avoid ngspice's variable-step bias.
            w=hb[p.ref]
            active=w[(t>=6.5)&(t<=12.8)]
            item.update(hb_V=float(np.median(np.interp(np.linspace(6.5,12.8,316),t,w))),
                        hb_min_V=float(active.min()),hb_max_V=float(active.max()),
                        hb_peak_V=float(np.max(abs(w))),hb_rating_V=p.par.get('hb_max_V',hi))
        records.append(item)
        try:
            paths,total=_branches(d,p,field,deadline)
        except NUMERICAL as exc:
            _missing_hf(item,field_error if field is None else exc)
            continue
        item.update(paths=paths,available_paths=total)
        if not paths:continue
        # No mutual terms cross pin banks. Each physical bank runs once.
        try:
            raw=_pulse(q,paths,step,deadline)
        except NUMERICAL as exc:
            _missing_hf(item,exc)
            continue
        waves.append((item,raw))
        hf=raw[1]+v
        lo=float(hf.min());hi=float(hf.max());delta=float(np.max(abs(hf-v)))
        ok=(_dc_ok(item) and lo>=item['low_limit_V'] and hi<=item['high_limit_V']
            and delta<=(.65 if item['kind']=='driver' else .12))
        item.update(hf_min_V=lo,hf_max_V=hi,hf_drop_V=v-lo,hf_pp_V=hi-lo,passed=bool(ok))
    return records,waves

def _csv(path,heading,columns):
    import csv
    with path.open('w',encoding='utf-8',newline='') as f:
        w=csv.writer(f)
        w.writerow(heading)
        w.writerows(zip(*columns,strict=True))

@solver_core()
def evaluate(d,cu,out,*,fine=False,deadline=None):
    # The board, copper extraction and HF fixtures share the same budget.
    deadline=cutoff(deadline,240.)
    out=Path(out)
    out.mkdir(parents=True,exist_ok=True)
    try:
        remaining(deadline,90)
        loads,a=_board(d,cu,10e-9 if fine else 20e-9,deadline)
    except NUMERICAL as exc:
        a=None
        unavailable=dict(missing=str(exc) or type(exc).__name__,missing_stage='board',passed=None)
        channels=[dict(phase=p,**unavailable) for p in 'UVW']
        supply=[dict(ref=p.ref,kind=p.kind,**unavailable) for p in d.byref if p.kind in ('driver','sense')]
    else:
        channels,measured=_channels(d,a)
        _csv(out/'rails.csv',['time_us','I_U_A','I_V_A','I_W_A','sense_1_V','sense_2_V','sense_3_V',
                              'U_V','V_V','W_V',*('VDD_'+p.ref+'_V' for p in loads),
                              *('HB_HS_'+p.ref+'_V' for p in loads if p.kind=='driver'),'read_U_A','read_V_A','read_W_A'],
            [a[0]*1e6,*a[1:],*measured])
        supply,waves=_supply(d,cu,loads,a,.2e-9 if fine else .4e-9,deadline)
        for j,(pin,hf) in enumerate(waves):
            pin['hf_waveform']=f'rails-hf-{j}.csv'
            _csv(out/pin['hf_waveform'],['time_ns','VDD_'+pin['ref']+'_V'],
                 [hf[0]*1e9,hf[1]+pin['dc_V']])
    def status(rows):
        return f'{sum(x["passed"] is True for x in rows)}/{len(rows)}'
    sense=[row for row in supply if row['kind']=='sense']
    drv=[row for row in supply if row['kind']=='driver']
    passed=bool(sense and drv and all(o['passed'] for o in channels+supply))
    summary=f'供电引脚 {status(supply)} 合格，三相测流 {status(channels)} 合格。'
    missing=sum('missing' in x for x in channels+supply)
    if missing:summary+=f' 其中 {missing} 项有缺测。'
    result=dict(summary=summary,passed=passed,detail='rails.json')
    dump(out/'rails.json',dict(**result,supply=supply,channels=channels,samples=a.shape[1] if a is not None else 0,
                             waveform='rails.csv' if a is not None else None,
                             supply_classes=dict(driver=len(drv),sense=len(sense))))
    return result
