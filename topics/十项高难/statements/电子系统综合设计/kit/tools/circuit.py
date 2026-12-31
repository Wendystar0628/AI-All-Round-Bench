"""Generate the complete answer circuit, the fixed four-quadrant machine and its measurement harness."""
import math,zlib
from collections import defaultdict,deque
import numpy as np
from formal import *
from spice import T,Solve
from controller import Controller
import devices

def component_spreads(d,test):
    """Common lot corner and matched local corners, independent of physical placement."""
    tol=test.get('tolerance',0.)
    polarity=test.get('polarity',{})
    s={p.ref:tol*polarity.get(p.pid,1.) for p in d.byref}
    mismatch=test.get('mismatch',0.)
    if not mismatch:return s
    graph=defaultdict(set)
    labels=defaultdict(set)
    for p in d.byref:
        if p.kind=='port':
            for role,net in p.nets.items():
                if net:labels[net].add(role)
        elif p.kind in ('res','shunt','ind'):
            a,b=(p.nets['P'],p.nets['N']) if p.kind=='shunt' else p.nets.values()
            if a and b:graph[a].add(b);graph[b].add(a)
    # Closest interface roles over conductive two-terminal paths. All ties are
    # retained; neither the net names nor the order of the parts enter a key.
    distance={k:0 for k in labels}
    todo=deque(labels)
    while todo:
        a=todo.popleft()
        for b in graph[a]:
            if b not in distance:
                distance[b]=distance[a]+1
                todo.append(b)
            if distance[b]==distance[a]+1:labels[b].update(labels[a])
    roles={'fet':('D','S'),'driver':('HI','LI','HS'),
           'sense':('INP','INN','OUT'),'shunt':('P','N')}
    groups=defaultdict(list)
    for p in d.byref:
        if p.kind not in roles:continue
        anchors=tuple(tuple(sorted(labels[p.nets[k]])) for k in roles[p.kind])
        groups[p.pid,anchors].append(p.ref)
    ids=None
    for key,refs in groups.items():
        # For electrically indistinguishable branches, the permanent footprint
        # UUID only orders the same symmetric set. It never sets the lot corner.
        if len(refs)>1:
            if ids is None:ids={f.GetReference():f.m_Uuid.AsString() for f in d.board.GetFootprints()}
            if len({ids[r] for r in refs})!=len(refs):raise Invalid('同支路的封装 UUID 不得重复')
            refs.sort(key=ids.__getitem__)
        phase=math.tau*zlib.crc32(repr(key).encode('utf-8'))/2**32
        projection=math.cos(test.get('axis',0.)+phase)
        sign=1 if projection>=0 else -1
        for j,ref in enumerate(refs):
            # In a parallel set use both extrema and equally spaced inner parts.
            offset=projection if len(refs)==1 else sign*(1.-2.*j/(len(refs)-1))
            s[ref]=max(-1.,min(1.,s[ref]+mismatch*offset))
    return s

class Deck:
    def __init__(self,d,cu,test,heat=None,fine=False):
        self.d=d;self.cu=cu;self.test=test;self.heat=heat or {}
        self.ps=[];self.meas=defaultdict(list)
        self.voltage={};self.store=defaultdict(list);self.gates={};self.diode_map={}
        self.want={'v(h1)','v(h2)','v(h3)','v(vbusfb)','v(vtempfb)','v(vfault)','v(mbus)','i(vsense)','v(source)'}
        self.nodes={}
        self.wire=[]
        self.start=test.get('boot',0.0001)
        self.end=self.start+T*test['cycles']
        self.log=[]
        self.fine=fine
        self.add('KJ physical board')
        self.add('.options method=gear maxord=2 numdgt=12 itl1=450 itl4=65 gmin=1e-11 rshunt=1e9 plotwinsize=0')
        self.series_pins=bool(cu.get('prototype') or test.get('kind'))
        tolerances=('reltol=0.001 abstol=5e-7 vntol=5e-6 trtol=4' if fine else
                    'reltol=.004 abstol=2e-6 vntol=3e-5 trtol=8')
        self.add('.options klu pivrel=.5 '+tolerances)
        self.add('.temp 25')
        self.pin={}
        for no,p in enumerate(d.byref):
            for j,role in enumerate(p.data['pins']):
                node=f'n{no}_{j}'
                self.pin[p.ref,str(j+1)]=node
                self.nodes[p.ref,role]=node
                # .options rshunt provides a leakage path for otherwise floating conductors.
        self.resolved={}
        from wirefield import link_resistances
        rs=link_resistances(cu,self.heat,test.get('initial',25.))
        self.adjacent=defaultdict(list)
        for j,(s,t,value) in enumerate(cu['links']):
            l=self.pin[s];r=self.pin[t]
            resistance=rs[j]
            if not math.isfinite(resistance) or resistance<1e-9:raise Incomplete('铜路系数异常')
            self.add(f'rpcb{j} {l} {r} {resistance:.11g}')
            self.wire.append((s,t,l,r,resistance))
            self.adjacent[l].append((r,float(f'{resistance:.11g}')))
            self.adjacent[r].append((l,float(f'{resistance:.11g}')))
            self.observe(l,r)
        self.spreads=component_spreads(d,test)
        for no,p in enumerate(d.byref):
            if p.kind in ('port','tim','mount'):continue
            nodes={}
            for j,name in enumerate(p.data['pins']):
                orig=self.nodes[p.ref,name]
                if p.kind in ('fet','driver','sense','reg','ref','cmp','and','inv','latch'):
                    # On an ordinary terminal only the conductor network can
                    # supply current. Eliminate its zero-volt series meter.
                    # Time resolution does not change these node constraints.
                    # Retain direct probes for injection, ratings and audit runs.
                    if self.series_pins or name in ('EN','D','OUT'):
                        node=f'd{no}_{j}'
                        key=f'vip{no}_{j}'
                        self.add(f'{key} {orig} {node} 0')
                        self.want.add('i('+key+')')
                    else:
                        node=orig
                        key=None
                        # The pin and the original pad both had rshunt=1e9.
                        self.add(f'rpad{no}_{j} {node} 0 1e9')
                    self.observe(node)
                    self.meas[p.ref].append((node,key,name))
                else:node=orig
                nodes[name]=node
            devices.emit(self,p,no,nodes,self.temp(p.ref),self.spreads[p.ref])
        self.plant()
        want=sorted(self.want)
        for j in range(0,len(want),10):self.add('.save '+' '.join(want[j:j+10]))
        self.add(f".tran 0.2u {self.end:.14g} 0 {1.e-6 if fine else 3.e-6}")
        self.add('.end')
    def add(self,s):self.log.append(s)
    def temp(self,ref):
        return self.heat.get(ref,self.test.get('initial',25.))
    def observe(self,*ns):
        self.want.update('v('+n+')' for n in ns if n!='0')
    def volts(self,r,p,n):
        self.voltage[r]=(p,n)
        self.observe(p,n)
    def resist(self,r,key,value,a,b):
        self.ps.append((r,key,value,a,b))
        self.observe(a,b)
    def diode(self,r,probe):
        self.diode_map[r]=probe
        self.want.add('i('+probe+')')
    def stored(self,r,mode,coeff,taps):
        self.store[r].append((mode,coeff,taps))
        if mode=='C':self.observe(*taps)
        else:self.want.add('i('+taps[0]+')')
    def plant(self):
        p=self.d.terminal;t=self.test
        def ext(name,pin=1):return self.pin[p[name],str(pin)]
        def pad(i):return ext('CTRL',i)
        a=self.add
        nominal=float(t['bus'])
        supply='%.9g'%nominal
        if 'sag' in t:
            b=self.start+t['fault_start']*T
            c=self.start+t['fault_end']*T
            sag=t['sag']
            supply=f'pwl(0 {nominal} {b} {nominal} {b+.001} {sag} {c} {sag} {c+.001} {nominal})'
        if t.get('ramp_s'):
            supply=f"pwl(0 0 {t['ramp_s']} {nominal})"
        a(f'vdc source 0 {supply}')
        a('vsense source through 0')
        stages=t.get('regen_segments',[])
        if stages:
            values='0 25'
            last=25.
            for tick,limit in stages:
                at=self.start+tick*T
                values+=f' {at:.12g} {last} {at+.00015:.12g} {limit}'
                last=limit
            a(f'vlimit accept 0 pwl({values})')
        else:a("vlimit accept 0 25")
        a('blimit through compliance v=4*max(i(vsense)-40,0)+2000*min(i(vsense)+v(accept),0)')
        a('lloom compliance loom 1u')
        a(f'rplus loom {ext("PPLUS")} .020')
        a(f'rminus {ext("PMINUS")} 0 .020')
        a(f'embus mbus 0 {ext("PPLUS")} {ext("PMINUS")} 1')
        a('rground ctrl 0 1e9')
        for n,source,value in [(16,'ctrl',.10),(17,'ctrl',.10),(19,'ctrl',.05)]:
            a(f'rlead{n} {source} lead{n} {value}')
            a(f'llead{n} lead{n} {pad(n)} 30n')
            self.want.add('i(llead'+str(n)+')')
        a('vlogic plus33 ctrl 3.3')
        a(f'rflt plus33 {pad(9)} 10000')
        a(f'efault vfault 0 {pad(9)} ctrl 1')
        mode=t.get('stop_channel')
        if mode:
            t0=self.start+t['fault_start']*T
            t1=self.start+t['fault_end']*T
            a(f'vmask permit 0 pwl(0 1 {t0} 1 {t0+20.e-9} 0 {t1} 0 {t1+20.e-9} 1)')
        # Separate source meters, duplicate only the nominal enable waveform.
        a('vx7base rawen ctrl external')
        for idx,pn,label in [(7,7,'A'),(9,20,'B')]:
            gate='*v(permit)' if mode==label else ''
            a(f'ben{idx} drive{idx} ctrl v=v(rawen,ctrl){gate}')
            a(f'vx{idx} drive{idx} out{idx} 0')
            if mode=='openB' and idx==9:
                a('.model cable sw(ron=33 roff=1e9 vt=.5 vh=.01)')
                a(f'sen9 out9 {pad(20)} permit 0 cable')
            else:a(f'rcmd{idx} out{idx} {pad(pn)} 33')
            self.want.add(f'i(vx{idx})')
        for i in range(9):
            if i==7:continue
            a(f'vx{i} out{i} ctrl external')
            n=(i+1 if i<6 else i)
            if i==6:continue
            z=1e9 if self.d.cfg['mode']==3 and n in (2,4,6) else 33.
            a(f'rcmd{i} out{i} {pad(n)} {z}')
            self.want.add(f'i(vx{i})')
        self.want.add('i(vlogic)')
        a('.model adc_sw sw(ron=100 roff=2e10 vt=1.6 vh=.05)')
        for k in range(1,4):
            a(f'shold{k} {pad(k+9)} hold{k} out6 ctrl adc_sw')
            a(f'chold{k} hold{k} ctrl 10p')
            a(f'ehold{k} h{k} 0 hold{k} ctrl 1')
        for j,node in [(13,'vbusfb'),(14,'vtempfb'),(15,'reserve')]:
            a(f'read{j} {pad(j)} ctrl 1e6')
            a(f'cread{j} {pad(j)} ctrl 10p')
            a(f'e{j} {node} 0 {pad(j)} ctrl 1')
        # Floating star PMSM at prescribed speed with sinusoidal EMF. No motor current is an input.
        from motion import spice_motion
        theta=float(t['theta'])
        speed,angle=spice_motion(t,self.start)
        a(f'bspeed rate 0 v={speed}')
        a(f'brotor pos 0 v={angle}')
        for i,z in enumerate(('U','V','W')):
            u=ext(z)
            phase=theta-i*2*math.pi/3.
            a(f'vme{i} {u} winding{i} 0')
            a(f'rph{i} winding{i} rw{i} .045')
            a(f'lph{i} rw{i} pm{i} 110u')
            a(f'bpm{i} pm{i} star v=-0.9*v(rate)*sin(90*v(pos)+({phase}))')
            self.want.add(f'i(vme{i})')
            self.observe(u)
        a('rstar star 0 1e10')
        self.observe(ext('PPLUS'),ext('PMINUS'),*[pad(i) for i in range(1,21)],'ctrl')
    def do(self):
        c=Controller(self.d.cfg,self.test)
        slots=[v*1e-6+self.test.get('jitter',0) for v in self.d.cfg['slots_us']]
        if len(slots)==1:slots.append(0.)
        t=self.test
        # Only a latched command bypasses the PWM generator in the bridge.
        fixed=t.get('abuse_start',-1) if 'abuse_duty' not in t else -1
        settings=[self.start,t['cycles'],self.d.cfg['mode'],self.d.cfg['dead_us']*1e-6,*slots,
                  fixed,t['abuse_end'] if fixed>=0 else -1,t.get('leg',0),t.get('off_start',-1),
                  t.get('off_end',-1),int(self.fine)]
        s=Solve(self.log,settings,c)
        return s,c
