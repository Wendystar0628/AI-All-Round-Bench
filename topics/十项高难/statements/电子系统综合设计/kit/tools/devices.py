"""Executable KJ virtual component definitions for the public bench, SI units.
Only canonical kit records reach this module. No submitted value, model or net name is code.
"""
import math
from formal import Incomplete

def clip(x,a,b):
    return f'min(max(({x}),({a})),({b}))'

def flag(x,threshold,band=.05):
    return clip(f'(({x})-({threshold}))/{band}+0.5',0,1)

def driver_corner(q,temperature,spread):
    """KJ virtual IC corner. Nominal timing is the 25 C, zero-spread value."""
    dt=temperature-25.
    common=1.+.10*spread+.001*dt
    skew=.025*spread+.00015*dt
    t0=q['internal_dead_s'] if q['inputs']==1 else q['delay']
    return dict(uvlo=q['uvlo']+.22*spread-.0008*dt,
                logic=1.45+.08*spread-.0005*dt,
                rout=q['rout']*(1.+.12*spread+.003*dt),
                HO=t0*(common+skew),LO=t0*(common-skew))

def emit(deck,part,i,v,temperature,spread):
    """All pin currents count positive into a part. Powered outputs draw from their supply."""
    k=part.kind;q=part.par
    a=deck.add
    ref=part.ref
    dT=temperature-25.
    def node(x):return 't'+str(i)+'_'+x
    def line(t,name,s):
        key=t+str(i)+'_'+name
        a(key+' '+s)
        return key
    def r(name,u,w,res):return line('r',name,f'{u} {w} {max(res,1e-7):.10g}')
    def cap(name,u,w,value):return line('c',name,f'{u} {w} {value:.10g}')
    def src(name,u,w,expr):return line('b',name,f'{u} {w} v={expr}')
    def load(name,u,w,expr):return line('b',name,f'{u} {w} i={expr}')
    def dv(x,y):return 'v('+x+','+y+')'
    def delay(name,base,expr,tau):
        source,z=node('e'+name),node('f'+name)
        src(name,source,base,expr)
        r(name,source,z,1e3);cap(name,z,base,max(tau,1.e-9)*.001)
        return dv(z,base)
    if k in ('res','shunt','ntc','cap','ind','diode','tvs'):
        u,w=(v['P'],v['N']) if k=='shunt' else list(v.values())
        if k in ('res','shunt'):
            value=q['ohm']*(1+q['tcr']*dT+spread*q['tol'])
            if k=='shunt':
                ind=line('l','sh',f"{u} {node('sh')} {q['esl']:.10g}")
                deck.stored(ref,'L',q['esl'],(ind,))
                u=node('sh')
                if 'KP' in v:
                    # The Kelvin pair contacts the resistive element inside the
                    # current terminals. Each lead is lossy and current limited.
                    ep,en=node('ep'),node('en')
                    for suffix,x,y in [('p',u,ep),('n',w,en),('kp',v['KP'],ep),('kn',v['KN'],en)]:
                        lead=q['tap_ohm' if suffix.startswith('k') else 'lead_ohm']*(1+.0039*dT)
                        deck.resist(ref,r(suffix,x,y,lead),lead,x,y)
                    u,w=ep,en
            key=r('main',u,w,value)
            deck.resist(ref,key,value,u,w)
        elif k=='ntc':
            value=q['ohm']*(1.+spread*q['tol'])*math.exp(q['beta']*(1/(temperature+273.15)-1/298.15))
            deck.resist(ref,r('main',u,w,value),value,u,w)
        elif k in ('cap','ind'):
            value=q['esr']*(1+.002*dT+spread*.05)
            m=node('m')
            deck.resist(ref,r('esr',u,m,value),value,u,m)
            if k=='cap':
                eff=q['F']*(1+spread*q['tol'])*q['bias']
                cap('main',m,w,eff)
                deck.stored(ref,'C',eff,(m,w))
            else:
                coeff=q['H']*(1+spread*q['tol'])
                ind=line('l','main',f'{m} {w} {coeff:.10g}')
                deck.stored(ref,'L',coeff,(ind,))
        else:
            mod=node('dk')
            a(f".model {mod} d(is=2e-8 n=1.1 rs={q['ohm']} bv={q['V']} ibv=1m)")
            # Measure the terminal branch. Internal diode currents can violate
            # the solved node balance at a switching edge.
            anode=node('anode')
            probe=line('v','sense',f'{u} {anode} 0')
            line('d','pass',f'{anode} {w} {mod}')
            deck.diode(ref,probe)
        deck.volts(ref,u,w)
        return
    g=v.get('VSS','0')
    vp=v.get('VDD',v.get('IN','0'))
    def volts(port):return dv(v[port],g)
    supply=dv(vp,g)
    drive=[]
    def buffer(name,port,base,expr,ohm):
        mid=node('buf'+name);tap=node('out'+name)
        src('out'+name,mid,base,expr)
        probe=line('v','sense'+name,f'{mid} {tap} 0')
        r('out'+name,tap,v[port],ohm)
        drive.append((probe,dv(v[port],base)))
    def feed(iq,switching=False):
        terms=[]
        for probe,out in drive:
            if switching:terms.append(f'max(i({probe})*{out},0)/(max({supply},0.8)*0.89)')
            else:terms.append(f'max(i({probe}),0)')
        draw='+'.join([f'{iq}*{clip(supply,0,1)}',*terms])
        if k=='driver':draw=delay('decoupling',g,draw,.45e-6)
        load('power',vp,g,draw)
    def pulldown(port,enable,rd=12.):
        load('open'+port,v[port],g,f'({enable})*{volts(port)}/{rd}')
    def gate(tag):return flag(volts(tag),driver['logic'] if k=='driver' else 1.45,.16)
    def pull(port,res=1e6):r('pull'+port,v[port],g,res)
    if k=='fet':
        gatepin,drain,source=v['G'],v['D'],v['S']
        val=q['rd']*(1+q['alpha']*dT)*(1+spread*q['tol'])
        body=node('bd')
        # A differentiable gate transfer avoids a discontinuous Coss discharge at the threshold.
        start=q['on_V']-.7+spread*.15-.002*dT
        channel=clip(f'({dv(gatepin,source)}-({start}))/3.',0,1)
        a(f".model {body} d(is={1.e-8*math.exp(.025*dT):.9g} n=1.35 rs={q['body_r']:.9g})")
        load('chn',drain,source,f'{dv(drain,source)}*(({channel})^2/{val:.11g}+1e-8)')
        line('d','body',f'{source} {drain} {body}')
        cap('gate',gatepin,source,q['gate_F'])
        cap('oss',drain,source,q['oss_F'])
        r('leak',gatepin,source,1e7)
        deck.stored(ref,'C',q['gate_F'],(gatepin,source))
        deck.stored(ref,'C',q['oss_F'],(drain,source))
        deck.volts(ref,drain,source)
        deck.gates[ref]=(gatepin,source,q['on_V'])
        if not hasattr(deck,'channels'):deck.channels={}
        deck.channels[ref]=(start,val)
        return
    if k=='driver':
        driver=driver_corner(q,temperature,spread)
        for pin in ('EN','HI','LI'):pull(pin,100e3)
        good=flag(supply,driver['uvlo'],.2)
        en=f'({good}*{gate("EN")})'
        hi=gate('HI');lo=gate('LI')
        if q['inputs']==1:
            pos=f'{en}*{hi}';neg=f'{en}*(1-{hi})'
        else:
            pos=f'{en}*{hi}*(1-{lo})';neg=f'{en}*{lo}*(1-{hi})'
        hs=v['HS'];hb=v.get('HB',node('hb'))
        avail=dv(hb,hs)
        if not hasattr(deck,'highside'):deck.highside={}
        deck.highside[ref]=(hb,hs)
        if 'HB' not in v:
            # Integrated reserve. Charge transferred from VDD equals charge
            # received at the floating high-side terminal.
            cap('reservoir',hb,hs,q['hb_C_F'])
            deck.stored(ref,'C',q['hb_C_F'],(hb,hs))
            margin=f"max({supply}-{avail}-{q['hb_drop_V']},0)"
            refresh=flag(f"-{dv(hs,g)}",-q['hb_refresh_V'],.8)
            charge=f"{margin}*{refresh}/{q['hb_r_ohm']}+min({margin},1)*{q['hb_pump_A']}"
            mirror=node('mirror')
            load('recharge',hs,mirror,charge)
            vs=line('v','hbfeed',f'{mirror} {hb} 0')
            load('hbpwr',vp,g,f'i({vs})')
        load('hbiq',hb,hs,f"{q['hb_iq_A']}*{clip(avail,0,1)}")
        for p,base,expr in [('HO',hs,pos),('LO',g,neg)]:
            # Floating output stage with a real driver resistance and a bounded supply.
            filt=delay(p,g,expr,driver[p]/(1.89712 if q['inputs']==1 else .693147))
            if q['inputs']==1:
                filt=f'({expr})*{flag(filt,.85,.10)}'
            if p=='HO':
                amp=f"{clip(avail,0.,15.)}*{flag(avail,driver['uvlo'],.25)}"
                buffer(p,p,base,f"{amp}*({filt})",driver['rout'])
                # Positive gate current drains the reservoir. Turn-off dumps
                # energy into HS and cannot replenish the high-side rail.
                probe,_=drive.pop()
                load('gatecharge',hb,hs,f'max(i({probe}),0)')
            else:
                buffer(p,p,base,f"{clip(supply,0.,15.)}*({filt})",driver['rout'])
        pulldown('FLT',f'1-{good}')
        feed(q['iq'])
    elif k=='sense':
        # Model the finite input admittance and its stored energy.
        for z in ('INP','INN'):
            r('input'+z,v[z],g,10.e6)
            cap('input'+z,v[z],g,2.e-12)
            deck.stored(ref,'C',2.e-12,(v[z],g))
        pull('REF',500e3)
        off=(.32+spread)*q['offset']+q['drift']*dT
        gain=q['gain']*(1.+q['eps']*spread+q['gain_tc']*dT)
        s=f'{volts("REF")}+{gain:.10g}*({dv(v["INP"],v["INN"])}+({off:.10g}))'
        # A common-mode step leaves a decaying signed output transient.
        common=f'(({volts("INP")}+{volts("INN")})*.5)'
        hold=delay('cm',g,common,q['cm_tau_s'])
        s+=f"+({common}-{hold})*{q['cm_k_V_per_V']}"
        level=f"{flag(supply,q['minV'],.15)}*{clip(s,0.025,f'max({supply}-.035,0)')}"
        filt=delay('meas',g,level,1./(2*math.pi*q['bw']))
        buffer('a','OUT',g,clip(filt,0,f'max({supply},0)'),q['rout'])
        feed(q['iq'])
    elif k=='reg':
        # Averaged converter. Finite soft start, input hysteresis, positive
        # current limit and zero reverse drive. Output storage lives on the PCB.
        target=q['setV']*(1+spread*q['tol']+dT*q['tc'])
        pull('EN')
        upper=q['minV'];hyst=q['uvlo_hyst_V']
        a(f".model {node('uv')} sw(ron=1 roff=1e10 vt={upper-hyst/2:.9g} vh={hyst/2:.9g})")
        line('v','one',f"{node('one')} {g} 1")
        line('s','uv',f"{node('one')} {node('on')} {vp} {g} {node('uv')}")
        r('bias',node('on'),g,1e5)
        en=f"{dv(node('on'),g)}*{gate('EN')}"
        cmd=delay('loop',g,f"{en}*{clip(supply+'-0.15',0,target)}",q['response'])
        amps=q['A'];res=q['rout']
        diff=f"({clip(cmd,0,f'max({supply}-.10,0)')}-{volts('OUT')})"
        # The small shunt makes an unconnected output well-defined.
        r('outbleed',v['OUT'],g,1.e7)
        load('deliver',g,node('injection'),clip(f'{diff}/{res}',0,amps))
        vs=line('v','current',f"{node('injection')} {v['OUT']} 0")
        current=f'i({vs})'
        draw=current
        if q['switching']:
            eta=q['eta25']-q['eta_temp_per_K']*abs(dT)
            eff=f"max(.55,{eta:.9g}-{q['eta_light_penalty']}*max(1-{current}/{.25*amps},0))"
            power=f"({current}*(max({volts('OUT')},0)+{res}*{current}))"
            draw=f'{power}/(max({supply},.8)*{eff})'
        load('power',vp,g,f"{q['iq']}*{clip(supply,0,1)}+{draw}")
    elif k=='ref':
        target=q['setV']*(1+spread*q['tol']+dT*q['tc'])
        en=flag(supply,q['minV'],.12)
        cmd=delay('loop',g,f"{en}*{clip(supply+'-0.15',0,target)}",q['response'])
        buffer('v','OUT',g,clip(cmd,0,f'max({supply},0)'),q['rout'])
        feed(q['iq'],bool(q.get('switching')))
    elif k=='cmp':
        pull('INP',100e6);pull('INN',100e6)
        active=flag(supply,q['minV'],.1)
        sense=flag(dv(v['INN'],v['INP']),q['offset']*spread,.002)
        cmd=delay('cmp',g,f'{active}*{sense}',q['delay']/.693)
        pulldown('OUT',flag(cmd,.5,.25))
        feed(q['iq'])
    elif k in ('and','inv','latch'):
        good=flag(supply,q['minV'],.1)
        if k=='latch':
            pull('TRIP_N');pull('RESET_N')
            # Set-dominant memory, reset permitted only during a released trip.
            mem=node('mem')
            hold=flag(dv(mem,g),.5,.30)
            reset=f'(1-{gate("RESET_N")})'
            cmd=f'{gate("TRIP_N")}*max({hold},{reset})'
            src('mem',node('raw'),g,cmd)
            r('mem',node('raw'),mem,1.e3);cap('mem',mem,g,q['delay']*.001)
            result=f'({hold})';pin='OK'
        else:
            pull('A');pin='Y'
            if k=='and':
                pull('B');result=f'{gate("A")}*{gate("B")}'
            else:result=f'(1-{gate("A")})'
        cmd=delay('logic',g,f"{good}*{clip(supply,0,5.5)}*{result}",q['delay']/.693)
        buffer('y',pin,g,cmd,q['rout']);feed(q['iq'])
    else:raise Incomplete('目录没有模型 '+part.pid)
    deck.volts(ref,vp,g)
