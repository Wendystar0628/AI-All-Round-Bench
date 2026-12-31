"""KJ isolated switching fixture. Geometry enters through FasterHenry and joins ngspice VDMOS.
No trial can declare its own branch roles, measurement terminals or parasitic parameters.
"""
import csv, math, os, subprocess, tempfile
from pathlib import Path
from collections import defaultdict,deque
import numpy as np
from formal import Unsettled,dump,read_json
from boardtests import cutoff,remaining
from rails import solver_core
from switchroles import phase_nodes
from edgefield import Field,FREQ
from devices import driver_corner

def _two_pin(p):
    return ('P','N') if p.kind=='shunt' else tuple(p.nets)

def _drive(leg,T):
    # The rail simulation excites both sides. HB is already referenced to the
    # actual HS pad; its droop must not be charged a second time.
    values={}
    for (key,side),(drv,role,ref) in leg['sources'].items():
        supply=leg['supply'][key]
        low=supply['dc_V']
        high=supply.get('hb_V')
        if high is None:
            if drv.par.get('external_hb'):
                raise Unsettled('缺少外部高侧储能实测 '+key)
            high=low-drv.par['hb_drop_V']-supply['charge_nC']*1e-9/drv.par['hb_C_F']
        corner=driver_corner(drv.par,T,0.)
        rail=low if side=='L' else high
        # Same output ceiling and UVLO transition bands as the circuit model.
        scale=min(1.,max(0.,(low-corner['uvlo'])/.2+.5))
        if side=='H':scale*=min(1.,max(0.,(high-corner['uvlo'])/.25+.5))
        voltage=scale*min(15.,max(0.,rail))
        values[key,side]=dict(driver=key,side=side,dc_V=low,hb_V=high,gate_V=voltage,
                              rout_ohm=corner['rout'],uvlo_V=corner['uvlo'])
    return values

def _base_fet(p,j,T,gate):
    # Same transfer, body, Cgs and Coss as devices.emit, without spread.
    q=p.par
    rd=q['rd']*(1+q['alpha']*(T-25.))
    onset=q['on_V']-.7-.002*(T-25.)
    channel=f'min(max((v({gate},s{j})-({onset}))/3.,0),1)'
    return [f'bq{j} d{j} s{j} i=v(d{j},s{j})*(({channel})^2/{rd:.11g}+1e-8)',
            f".model bd{j} d(is={1e-8*math.exp(.025*(T-25.)):.9g} n=1.35 rs={q['body_r']:.9g})",
            f'dq{j} s{j} d{j} bd{j}',f"cg{j} {gate} s{j} {q['gate_F']}",
            f"co{j} d{j} s{j} {q['oss_F']}",f'rleak{j} {gate} s{j} 1e7']

class NotApplicable(Exception):
    pass

def _terminal(p, role):
    return p.ref, str(p.data['pins'].index(role)+1)

def _links(parts):
    g=defaultdict(list)
    for p in parts:
        a,b=(p.nets[k] for k in _two_pin(p))
        if a and b and a!=b:
            g[a].append((b,p));g[b].append((a,p))
    return g

def _path(g,u,v):
    pending=deque([(u,[])])
    seen={u}
    while pending:
        x,r=pending.popleft()
        if x==v:return r
        for y,p in g.get(x,()):
            if y not in seen:
                pending.append((y,r+[p]))
                seen.add(y)
    return None

def _phase(d, phase):
    center=phase_nodes(d)[phase]
    def pin_order(p):return (p.at[0],p.at[1],p.back,p.pid)
    byref=sorted(d.byref,key=pin_order)
    mos=[p for p in byref if p.kind=='fet']
    hi=[p for p in mos if p.nets['S'] in center and p.nets['D'] not in center]
    lo=[p for p in mos if p.nets['D'] in center and p.nets['S'] not in center]
    if not hi or not lo:raise NotApplicable('相端未识别到上下两臂')
    if len(hi)+len(lo)>16:raise NotApplicable('单相大于 16 管，超出局部窗口')
    power=_links([p for p in byref if p.kind in ('shunt','ind') or p.kind=='res' and p.par['ohm']<=.10])
    series={}
    def collect(items):
        if items is None:raise NotApplicable('源极或直流支路无法定位')
        for p in items:series[p.ref]=p
    pos,mid,neg=hi[0].nets['D'],hi[0].nets['S'],lo[0].nets['S']
    if not pos or not neg or len({pos,mid,neg})!=3:raise NotApplicable('直流与相节点未分离')
    for p in hi:collect(_path(power,p.nets['S'],mid));collect(_path(power,p.nets['D'],pos))
    for p in lo:collect(_path(power,p.nets['D'],mid));collect(_path(power,p.nets['S'],neg))
    gates=_links([p for p in byref if p.kind=='res' and p.par['ohm']<=1000])
    drivers=[p for p in byref if p.kind=='driver']
    sources={};groups=[];gate_nodes=set()
    for side,parts,role,ref in [('H',hi,'HO','HS'),('L',lo,'LO','VSS')]:
        for p in parts:
            gate=p.nets['G']
            if not gate or gate in (pos,neg,mid):raise NotApplicable('门极网络缺失或短接')
            paths=[]
            for drv in drivers:
                line=drv.nets.get(role)
                if not line or not drv.nets.get(ref):continue
                return_path=_path(power,drv.nets[ref],p.nets['S'])
                if return_path is None:continue
                path=_path(gates,line,gate)
                if path is None:continue
                if any(n in (pos,neg,mid) for r in path for n in r.nets.values()):continue
                paths.append((drv,path,return_path))
            if len(paths)!=1:raise NotApplicable('驱动输出归属不唯一，或缺少可定位的栅极与返流路径')
            drv,path,ret=paths[0]
            collect(path);collect(ret)
            gate_nodes.update((gate,drv.nets[role]))
            for part in path:gate_nodes.update(part.nets.values())
            sources[drv.ref,side]=(drv,role,ref)
            groups.append((side,p))
    # Direct bus capacitors or those behind common rail shunts. The external fixture
    # supplies the local bus through the harness. Input disconnects are out of scope.
    caps=[]
    for p in byref:
        if p.kind!='cap':continue
        for a,b in [('P','N'),('N','P')]:
            positive=_path(power,p.nets[a],pos);negative=_path(power,p.nets[b],neg)
            if positive is not None and negative is not None:
                caps.append(p);collect([p]);collect(positive);collect(negative);break
    if not caps:raise NotApplicable('无可识别的母线电容')
    # Intermediate fixture nodes may only contain passive two-pin components.
    nodes=gate_nodes|{pos,neg,mid}
    for r in series.values():nodes.update(r.nets.values())
    loose=defaultdict(list)
    for p in byref:
        if p.kind not in ('res','cap','shunt','ind','tvs','diode'):continue
        ns={p.nets[k] for k in _two_pin(p)}
        if len(ns)!=2 or not all(ns):continue
        if ns<=nodes:collect([p])
        elif ns & nodes:loose[next(iter(ns-nodes))].append(p)
    for adjacent in loose.values():
        if 2<=len(adjacent)<=4 and any(p.kind=='res' and p.par['ohm']<=100 for p in adjacent):
            if any(p.kind in ('cap','diode','tvs') for p in adjacent):
                collect(adjacent)
    pins=defaultdict(list)
    def enlist(p,role):
        k=_terminal(p,role)
        if k not in pins[p.nets[role]]:pins[p.nets[role]].append(k)
        return k
    for _,p in groups:
        for x in ('D','S','G'):enlist(p,x)
    for drv,role,ref in sources.values():enlist(drv,role);enlist(drv,ref)
    for p in series.values():
        for name in _two_pin(p):enlist(p,name)
    if any(len(v)<2 for v in pins.values()):raise NotApplicable('局部换流端子悬空')
    if sum(len(s)-1 for s in pins.values())>180:
        raise NotApplicable('单相局部铜网络超过 180 个独立端口，无法覆盖')
    return dict(pos=pos,neg=neg,mid=mid,tap=_terminal(hi[0],'S'),bus=_terminal(hi[0],'D'),
                gnd=_terminal(lo[0],'S'),gates=groups,caps=caps,series=list(series.values()),
                sources=sources,pins=list(pins.values()),upper=hi[0],lower=lo[0])

def _fet(p,j,T):
    q=p.par
    rd=q['rd']*(1+q['alpha']*(T-25.))
    vt=q['on_V']-.002*(T-25.)
    kp=1/((10-vt)*.70*rd)
    miller=q['qgd_C']/48
    cgs=max(q['gate_F']-.1*q['qgd_C'],q['gate_F']*.40)
    cjo=max(q['oss_F']-miller,q['oss_F']*.25)
    return (f".model q{j} vdmos (vto={vt} kp={kp:.10g} rd={.30*rd:.10g} "
            f"rg=.2 cgs={cgs:.10g} cgdmin={.7*miller:.10g} cgdmax={3*miller:.10g} "
            f"cjo={cjo:.10g} tt={q['qrr_C']/40:.10g} rb={q['body_r']})")

def _stamp(text,matrix):
    # Mutual copper resistance in the PEEC export is realized using a passive resistor
    # network on the inner side of the port inductors. Avoid thousands of H elements.
    L=[s for s in text.splitlines() if s.startswith('L')]
    K=[s for s in text.splitlines() if s.startswith('K')]
    n=len(L)
    G=np.linalg.inv((matrix+matrix.T)*.5)
    if np.max(G-np.diag(np.diag(G)))>1.e-5*np.max(G) or G.sum(axis=1).min()<-1.e-5*np.max(G):
        raise Unsettled('PEEC 多端口电阻无法无源化')
    lines=['.subckt edges '+' '.join(f'p{i+1} n{i+1}' for i in range(n))]
    for i,row in enumerate(L):
        name,plus,_,val=row.split()
        lines.append(f'{name} {plus} a{i} {val}')
        diag=G[i].sum()
        if diag>1.e-8:lines.append(f'R{i} a{i} n{i+1} {1./diag:.12g}')
        for j in range(i):
            if -G[i,j]>1e-8:lines.append(f'R{i}_{j} a{i} a{j} {-1./G[i,j]:.12g}')
    return '\n'.join(lines+K+['.ends edges'])

@solver_core()
def _extract(leg,field):
    ports,L,sub,stats=field.network(leg['pins'])
    # In the PEEC port basis, p -> reference is a positive current.
    # For each local capacitor, close its copper route through both primary arm pads.
    slot={a:j for j,(a,b) in enumerate(ports)}
    def route(a,b):
        v=np.zeros(len(ports))
        if a in slot:v[slot[a]]+=1
        if b in slot:v[slot[b]]-=1
        return v
    H,D=leg['upper'],leg['lower']
    def path(p):
        high='P' if p.nets['P']==leg['pos'] else 'N'
        neg='N' if high=='P' else 'P'
        return (route(_terminal(p,high),_terminal(H,'D'))+route(_terminal(H,'S'),_terminal(D,'D'))+
                route(_terminal(D,'S'),_terminal(p,neg)))
    caps=[p for p in leg['caps'] if set(p.nets.values())=={leg['pos'],leg['neg']}]
    stats['capacitors']={p.ref:float(path(p)@L@path(p)) for p in caps if H.nets['S']==D.nets['D']}
    # Auxiliary tables include all power and gate paths; the network below is used
    # even when a series shunt precludes the optional direct-capacitor loop readout.
    stats['loop_nH']=min(stats['capacitors'].values(),default=None)
    return ports,_stamp(sub,field.resistance),stats

def _deck(leg,network,active,T,step_ns,baseline=False,*,first_off_ns=900):
    ports,sub,_=network
    names={leg['gnd']:'0'}
    def term(key):return names.setdefault(key,'p'+str(len(names)))
    def pin(p,role):return term(_terminal(p,role))
    bus=term(leg['bus'])
    log=['KJ PEEC switching fixture',
         '.options klu pivrel=.5 cshunt=.5p method=gear maxord=2 gmin=1e-11 rshunt=1e10 abstol=1e-8 reltol=.0003 itl4=160',
         '.temp 25', 'vb supply 0 48','rb supply line .040',f'lb line {bus} 1u']
    log.extend([f"rl {term(leg['tap'])} coil .01",f"ll coil {bus if active=='L' else '0'} 1u"])
    for j,p in enumerate(leg['series']):
        a,b=[pin(p,role) for role in _two_pin(p)]
        q=p.par
        if p.kind in ('res','shunt'):
            if p.kind=='shunt':log.append(f"lsr{j} i{j} {b} {q['esl']:.11g}");b=f'i{j}'
            log.append(f"rx{j} {a} {b} {max(1e-7,q['ohm']*(1.+q.get('tcr',0.)*(T-25))+2*q.get('lead_ohm',0.)*(1.+.0039*(T-25))):.10g}")
        elif p.kind=='cap':
            log.extend([f"rc{j} {a} c{j} {q['esr']:.11g}",
                        f"lc{j} c{j} b{j} {max(.2,.17*max(p.data['body_mm'][:2])):.11g}n",
                        f"cb{j} b{j} {b} {q['F']*q['bias']:.11g}"])
        elif p.kind=='ind':
            log.extend([f"rx{j} {a} c{j} {q['esr']:.11g}",f"lx{j} c{j} {b} {q['H']:.11g}"])
        elif p.kind in ('diode','tvs'):
            log.append(f".model dx{j} d(is=2e-8 n=1.1 rs={q['ohm']} bv={q['V']} ibv=1m)")
            log.append(f"dd{j} {pin(p,'A')} {pin(p,'K')} dx{j}")
    drives=_drive(leg,T)
    for j,((key,side),(drv,role,ref)) in enumerate(leg['sources'].items()):
        drive=drives[key,side]
        imp=drive['rout_ohm']
        v=drive['gate_V']
        pulse=(f'pwl(0 0 100n 0 110n {v} {first_off_ns}n {v} {first_off_ns+10}n 0 '
               f'1220n 0 1230n {v} 1450n {v} 1460n 0)')
        log.extend([f"vp{j} drv{j} {pin(drv,ref)} {pulse if side==active else '0'}",
                    f"rg{j} drv{j} {pin(drv,role)} {imp:.10g}"])
    measures=['i(ll)'];saves=[]
    for j,(side,p) in enumerate(leg['gates']):
        gate=pin(p,'G')
        log.extend([f"vs{j} {pin(p,'D')} d{j} 0",f"ls{j} s{j} {pin(p,'S')} .6n"])
        if baseline:
            log.extend(_base_fet(p,j,T,gate))
            body=f'@dq{j}[id]'
        else:
            log.extend([f"m{j} d{j} {gate} s{j} q{j}",_fet(p,j,T)])
            body=f'@m{j}[idio]'
        measures.extend([f'v(d{j},s{j})',f'v({gate},s{j})',f'i(vs{j})',body])
        saves.extend([f'v(d{j})',f'v(s{j})',f'v({gate})',f'i(vs{j})',body])
    log.extend([sub,'xpcb '+' '.join(term(k) for pair in ports for k in pair)+' edges'])
    log.extend(['.save i(ll) '+' '.join(saves),'.control','set wr_singlescale','set wr_vecnames',
                'set numdgt=11',f'tran {step_ns}n 1.8u 0 {step_ns}n',
                'wrdata edge.dat '+' '.join(measures),'quit','.endc','.end'])
    return '\n'.join(log)+'\n'

def _simulate(net,deadline=None):
    with tempfile.TemporaryDirectory() as td:
        f=Path(td)/'fixture.cir'
        f.write_text(net,encoding='ascii')
        p=subprocess.run(['ngspice','-b',f.name],cwd=td,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                         timeout=remaining(deadline,45),check=False)
        out=Path(td)/'edge.dat'
        if p.returncode or not out.is_file() or any(s in p.stdout.lower() for s in (b'aborted',b'error:',b'unknown parameter',b'non-positive definite')):
            raise Unsettled('双脉冲未收敛 '+p.stdout.decode(errors='replace')[-480:])
        raw=np.loadtxt(out,skiprows=1)
    if (raw.ndim!=2 or not np.isfinite(raw).all() or abs(raw[-1,0]-1.8e-6)>1e-13
        or raw[0,0]>1e-9 or np.any(np.diff(raw[:,0])<0)):
        raise Unsettled('双脉冲采样窗口不完整')
    return raw.T

def _measure(leg,active,a):
    t=a[0]*1e9
    def area(y,lo,hi):
        m=(lo<t)&(t<hi)
        return float(np.trapezoid(np.r_[np.interp(lo,t,y),y[m],np.interp(hi,t,y)],np.r_[lo,t[m],hi]))
    devices=[]
    for j,(side,p) in enumerate(leg['gates']):
        vds,vgs,amps,diode=a[2+4*j:6+4*j]
        devices.append(dict(ref=p.ref,part=p.pid,active=side==active,
            peak_vds_ns=float(t[np.argmax(vds)]),peak_vgs_ns=float(t[np.argmax(vgs)]),
            peak_vds_V=float(vds.max()),peak_vgs_V=float(vgs.max()),min_vgs_V=float(vgs.min()),
            peak_id_A=float(np.max(np.abs(amps))),rms_id_A=math.sqrt(area(amps**2,0,1800)/1800),
            on_port_uJ=.001*area(amps*vds,1220,1450),off_port_uJ=.001*area(amps*vds,1450,1800),
            diode_reverse_nC=area(np.maximum(-diode,0),1220,1450)))
    return dict(samples=len(t),pre_second_A=float(np.interp(1219,t,a[1])),devices=devices)

def _preloaded(side,amps):
    return 30.<=amps*(1 if side=='H' else -1)<=46.

def _judge(leg,row,T,wave):
    from sensing2 import above_duration
    # Blocking and gate stress are local. A passive gate excursion flags susceptibility,
    # but is not a measured drain shoot-through event.
    fail=[]
    severity=[]
    for j,((side,p),q) in enumerate(zip(leg['gates'],row['devices'],strict=True)):
        rating=p.par
        v= q['peak_vds_V']/rating['V']
        g=max(q['peak_vgs_V'],-q['min_vgs_V'])/rating['vg_max']
        a=q['peak_id_A']/rating['pulse_A']
        vt=rating['on_V']-.002*(T-25)
        high=0. if q['active'] else max(0.,q['peak_vgs_V'])/vt
        on=0. if q['active'] else 1.e9*above_duration(wave[0],wave[3+4*j]-vt)
        if v>1.:fail.append(p.ref+' 漏源峰值超额定')
        if g>1.:fail.append(p.ref+' 栅源峰值超额定')
        if a>1.:fail.append(p.ref+' 脉冲电流超额定')
        if on>2.:fail.append(p.ref+' 非驱动侧门极越阈')
        q.update(vds_ratio=v,vgs_ratio=g,pulse_ratio=a,passive_on_ns=on,passive_gate_ratio=high)
        severity.append(max(v,g,a,high,on/2.))
    # Absolute voltage or current rating violations are observations even
    # without preload. Neither a missed preload nor a threshold-only excursion
    # is evidence of a destructive event.
    row['critical_reasons']=[v for v in fail if v.endswith('超额定')]
    if not _preloaded(row['active_side'],row['pre_second_A']):
        fail.append('第二脉冲前缺少有效预载或方向异常')
        severity.append(10.)
    # Use actual peak spread under the same pulse, independently for each arm.
    skew=0.
    for active in [True,False]:
        currents=[q['peak_id_A'] for q in row['devices'] if q['active']==active]
        skew=max(skew,max(currents)/max(np.mean(currents),1e-8)-1.)
    row.update(passed=not fail,issues=fail,peak_skew=float(skew),stress=max(severity))

def _trace(data,leg,phase,side,T):
    # Preserve the second on/off interval. Extrema above are taken on the unthinned grid.
    out=[]
    ns=data[0]*1e9
    x=np.arange(1200,1651)
    for j,(_,p) in enumerate(leg['gates']):
        values=np.array([np.interp(x,ns,a) for a in data[2+4*j:5+4*j]])
        out.extend((phase,side,T,p.ref,int(at),*(f'{v:.7g}' for v in q)) for at,q in zip(x,values.T))
    return out

def _pair(row,baseline,transfer=None):
    # A full second on/off cycle starts and ends with the same blocked arm.
    # Integrate signed terminal power before subtraction. The paired test
    # has the same source level, load, path inductance, and gate impedance.
    if transfer is None:transfer=row
    side=row['active_side']
    row['base_pre_second_A']=baseline['pre_second_A']
    row['loss_valid']=all(_preloaded(side,q['pre_second_A']) for q in (row,transfer,baseline))
    if not row['loss_valid']:
        row['loss_issue']='reference_preload' if _preloaded(side,row['pre_second_A']) else 'main_preload'
    for q,v,b in zip(row['devices'],transfer['devices'],baseline['devices'],strict=True):
        assert q['ref']==v['ref']==b['ref']
        base=b['on_port_uJ']+b['off_port_uJ']
        real=v['on_port_uJ']+v['off_port_uJ']
        if 'loss_first_off_ns' in row:
            # Keep the original stress-window port readings separately.
            q.update(loss_on_port_uJ=v['on_port_uJ'],loss_off_port_uJ=v['off_port_uJ'],
                     base_on_port_uJ=b['on_port_uJ'],base_off_port_uJ=b['off_port_uJ'])
        # Small preload differences originate from gate delay. Normalize
        # the reference to the same transfer current before subtraction.
        scaled=base*abs(transfer['pre_second_A']/row['base_pre_second_A']) if row['loss_valid'] else base
        q.update(base_cycle_uJ=base,vdmos_cycle_uJ=real,matched_base_uJ=scaled,signed_delta_uJ=real-scaled)
    delta=math.fsum(q['signed_delta_uJ'] for q in row['devices'])
    weight=math.fsum(max(0.,q['signed_delta_uJ']) for q in row['devices'])
    row['signed_delta_uJ']=delta
    row['extra_uJ']=max(0.,delta) if row['loss_valid'] else 0.
    for q in row['devices']:
        q['extra_uJ']=row['extra_uJ']*(max(0.,q['signed_delta_uJ'])/weight if weight else 0.)

def _first_off(side,main,base):
    # Center the two measured preloads at 38 A, using the nominal 48 V /
    # 1 uH slope. The limit leaves at least 160 ns before pulse two. This
    # estimate only chooses the excitation: both currents must be remeasured.
    midpoint=(main+base)*(.5 if side=='H' else -.5)
    return 900+max(-150,min(150,round((38.-midpoint)/.048)))

def _missing(phase,side,T,reason):
    return dict(phase=phase,active_side=side,temperature_C=T,missing=reason,
                loss_valid=False,loss_issue='main_unsettled')

def _no_reference(row,error):
    issue='reference_unsettled' if _preloaded(row['active_side'],row['pre_second_A']) else 'main_preload'
    row.update(loss_valid=False,loss_issue=issue,loss_error=error,base_pre_second_A=None,
               signed_delta_uJ=None,extra_uJ=None)
    return row

def _pulse(args,deadline=None):
    phase,leg,net,side,T,step=args
    def run(baseline,off=900):
        deck=_deck(leg,net,side,T,step,baseline,first_off_ns=off)
        data=_simulate(deck,deadline=deadline)
        return _measure(leg,side,data),data
    numerical=(Unsettled,subprocess.SubprocessError,OSError,ValueError)
    try:
        actual,data=run(False)
        row=dict(phase=phase,active_side=side,temperature_C=T,loop_nH=net[2]['loop_nH'],**actual)
        _judge(leg,row,T,data)
        row['drivers']=list(_drive(leg,T).values())
        row['_trace']=_trace(data,leg,phase,side,T)
    except numerical as er:
        return _missing(phase,side,T,str(er)[-340:])
    try:
        baseline,_=run(True)
    except numerical as er:
        return _no_reference(row,str(er)[-340:])
    # The original VDMOS run alone supplies stress, critical events and CSV.
    # One extra matched pair is allowed only for a reference preload miss.
    main,base=row['pre_second_A'],baseline['pre_second_A']
    if _preloaded(side,main) and not _preloaded(side,base):
        off=_first_off(side,main,base)
        if off!=900:
            row.update(initial_base_pre_second_A=base,loss_first_off_ns=off,loss_pre_second_A=None)
            try:
                actual,_=run(False,off)
                row['loss_pre_second_A']=actual['pre_second_A']
                baseline,_=run(True,off)
            except numerical as er:
                return _no_reference(row,str(er)[-340:])
    _pair(row,baseline,actual)
    return row

def _run(d,cu,step_ns=.2,workers=4,rails=None,deadline=None):
    if rails is None:
        from rails import evaluate as excite
        with tempfile.TemporaryDirectory() as td:
            excite(d,cu,td,deadline=deadline)
            rails=read_json(Path(td)/'rails.json')
    deadline=cutoff(deadline,300.)
    supplies={r['ref']:r for r in rails['supply'] if r['kind']=='driver'}
    from concurrent.futures import ThreadPoolExecutor
    from functools import partial
    field=None
    work=[];skips=[];extract={};missing=[]
    for phase in 'UVW':
        try:
            leg=_phase(d,phase)
            # DC and the measured bootstrap level excite EDGE. A missing
            # local HF hold-up test does not invalidate either observation.
            absent=sorted({ref for ref,side in leg['sources']
                           if any(supplies.get(ref,{}).get(k) is None for k in ('dc_V','hb_V'))})
            if absent:raise Unsettled('RAILS 驱动供电缺测 '+', '.join(absent))
            leg['supply']=supplies
            remaining(deadline,30,fixed=True)
            if field is None:field=Field(d,cu)
            net=_extract(leg,field)
        except NotApplicable as err:
            skips.append(dict(phase=phase,reason=str(err)))
            continue
        except (Unsettled,subprocess.SubprocessError,OSError,np.linalg.LinAlgError) as err:
            reason=str(err) or type(err).__name__
            missing.extend(_missing(phase,side,T,reason) for T in (25.,90.) for side in 'HL')
            continue
        extract[phase]=net[2]
        for T in (25.,90.):
            for side in 'HL':
                work.append((phase,leg,net,side,T,step_ns))
    # Each pulse worker launches ngspice from its own pinned Linux thread.
    cpus=sorted(os.sched_getaffinity(0))[:workers]
    available=iter(cpus)
    def bind():
        os.sched_setaffinity(0,{next(available)})
    with ThreadPoolExecutor(max_workers=len(cpus),initializer=bind) as pool:
        rows=list(pool.map(partial(_pulse,deadline=deadline),work))
    return rows+missing,skips,extract

def evaluate(d,cu,out,rails=None,*,deadline=None):
    rows,skips,extracted=_run(d,cu,rails=rails,deadline=deadline)
    if len(rows)+4*len(skips)!=12:raise Unsettled('局部换流测量条数错误')
    measured=[q for q in rows if not q.get('missing')]
    devices=[x for y in measured for x in y['devices']]
    n=sum(q['passed'] for q in measured)
    status='complete' if len(measured)==12 else 'partial' if rows else 'not_applicable'
    summary=f'换流夹具覆盖 {len(measured)}/12，满足电压、电流、预载、关断门极要求 {n}/12'
    report=dict(mode='PEEC',status=status,runs=len(measured),passed=n==12,
        covered_phases=sorted({q['phase'] for q in measured}),summary=summary,detail='edge.json',
        peak_vds_V=max((q['peak_vds_V'] for q in devices),default=None),
        peak_vgs_V=max((q['peak_vgs_V'] for q in devices),default=None),
        peak_id_A=max((q['peak_id_A'] for q in devices),default=None),
        max_passive_gate_V=max((q['peak_vgs_V'] for q in devices if not q['active']),default=None))
    with (Path(out)/'edge.csv').open('w',encoding='utf-8',newline='') as fd:
        writer=csv.writer(fd)
        writer.writerow(('phase','active_side','temperature_C','ref','time_ns','vds_V','vgs_V','drain_A'))
        for row in measured:writer.writerows(row.pop('_trace'))
    switching=[]
    for r in measured:
        amps=r.get('loss_pre_second_A',r['pre_second_A'])
        switching.append(dict(phase=r['phase'],active_side=r['active_side'],temperature_C=r['temperature_C'],
                        driven=[q['ref'] for q in r['devices'] if q['active']],
                        pre_A=abs(amps) if amps is not None else None,valid=r['loss_valid'],
                        extra_uJ={d['ref']:d['extra_uJ'] for d in r['devices'] if 'extra_uJ' in d}))
    dump(Path(out)/'edge.json',dict(**report,switching=switching,fixture=dict(bus_V=48,gate_source='RAILS',load_uH=1,
        source_package_nH=.6,step_ns=.2,frequency_Hz=FREQ,temperatures_C=[25,90],
        inductance='FasterHenry 0.2.0: copper path tree, shared trunks, mutual coupling',
        scope='Local comparison only. No avalanche, certification, or external EMI prediction.',
        sign='Positive pre_second_A leaves the switching node through the fixture coil.'),
        extraction=extracted,rows=rows,skipped=skips,waveform='edge.csv'))
    return report
