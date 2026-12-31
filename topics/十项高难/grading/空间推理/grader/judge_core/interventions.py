"""Private paired interventions on the same solved machine. No actuator is added."""
from dataclasses import dataclass
import numpy as np
from collections import Counter
from .drives import fidelity
from .events import contrast,difference,phase_fit
from .match import joint

@dataclass(frozen=True)
class Panel:
    group:str
    tag:str
    stops:tuple
    axes:str
    parallel:str
    route:str='run'
    safety:bool=False

# Each limit is at the named physical DOF, never at the requested output.
# x is the signed physical limit in millimetres or degrees.
def clamp(k,x=0.):return (k,'limit',x)
def retain(k,x):return (k,'retain',x)
from .scenarios import SHORT_LIMITS

def panels():
    for tag,group,axes,independent in (
        ('ring_limit','train','camshaft.8 take.slide','ph.8.sun'),
        ('fast_off','train','camshaft.3 pilot','ph.3.slow'),
        ('stroke_limit','train','camshaft.2 rough','ph.2.quill'),
        ('bolt_limit','index','drum','camshaft.5'),
        ('flip_limit','take','flip.out','idler')):
        key,value=SHORT_LIMITS[tag]
        yield Panel(group,tag,(clamp(key,value),),axes,independent,'run',tag=='bolt_limit')

PANELS=tuple(panels())

def stops(p,tr):
    lm={}
    for k,mode,value in p.stops:
        if mode!='limit':raise ValueError('未知受限模式')
        lm[k]=(min(value,0.),max(value,0.))
    return lm,{}

def translated(tr,lm,rt):
    M=tr.M
    if any(k not in M.bodies for k in (*lm,*rt)):return None
    shift={M.bodies[k]:tuple(sorted(M.sign[k]*z for z in values)) for k,values in lm.items()}
    other={M.bodies[k]:M.sign[k]*z for k,z in rt.items()}
    return shift,other

def same(tr,ref,actual,k,amplitude):
    y=tr.signal(actual,k)
    return fidelity(ref.q[k],y,amplitude,joint(tr.M.ref,k)[0]=='r')

def exercise(tr,p):
    R=tr.R;A=tr.A;M=tr.M
    r=R.tr(p.route);a=A.tr(p.route)
    lm,rt=stops(p,tr);out=R.tr(p.tag)
    positions=translated(tr,lm,rt)
    held=A.tr(p.tag) if positions is not None else None
    stops_ok=[];barriers=[]
    for k,_,_ in p.stops:
        q=r.q[k];amp=float(np.max(abs(q)))
        if np.max(abs(q-out.q[k]))<1.e-5:raise ValueError((p.tag,k,'无实际约束'))
        lo,hi=lm[k]
        if not np.allclose(out.q[k],np.clip(q,lo,hi),atol=1.e-6):
            raise ValueError((p.tag,k,'参考受限轴错位'))
        free=same(tr,r,a,k,amp)
        test=same(tr,out,held,k,amp) if held else 0.
        before=tr.signal(a,k);after=tr.signal(held,k) if held else None
        witness=float(np.max(abs(before-after))) if before is not None and after is not None else 0.
        expected=float(np.max(abs(q-out.q[k])))
        hit=np.flatnonzero(abs(before-after)>1.e-6) if witness>1.e-6 else []
        stops_ok.append(min(free,test,witness/expected) if len(hit) else 0.)
        barriers.append(dict(axis=k,free=free,held=test,quality=stops_ok[-1],delta=witness,
                             expected=expected,first=None if not len(hit) else int(hit[0]),
                             last=None if not len(hit) else int(hit[-1])))
    ok=min(stops_ok)
    bypass=p.parallel
    r0=r.q[bypass];r1=out.q[bypass];width=float(np.ptp(r0))
    if width<1.e-6 or np.max(abs(r0-r1))>max(.1,.03*width):
        raise ValueError((p.tag,bypass,'旁路应继续运转'))
    maintained=(same(tr,r,a,bypass,width)*same(tr,out,held,bypass,width))**.5 if held else 0.
    other=tr.signal(held,bypass) if held else None
    live=min(maintained,float(np.ptp(other))/width) if other is not None else 0.
    for k in p.axes.split():
        rot=joint(M.ref,k)[0]=='r'
        left=r.q[k];right=out.q[k];x=tr.signal(a,k);y=tr.signal(held,k) if held else None
        try:change,peak,need=difference(left,right,x,y,rot)
        except ArithmeticError as e:raise ValueError((p.tag,k,'无下游响应')) from e
        amp=max(float(np.ptp(left)),float(np.ptp(right)),need)
        free=fidelity(left,x,amp,rot);limited=fidelity(right,y,amp,rot)
        quality=min(change,ok,live,(free*limited)**.5)
        yield dict(label=p.tag+'/'+k,case=p.route,restricted=p.tag,output=k,guards=barriers,parallel=bypass,
                   baseline=free,held=limited,other=live,parallel_motion=maintained,stop_quality=ok,signal=change,
                   target_change=need,observed_change=peak,quality=quality,safety=p.safety,
                   limits=lm,retain=rt,carrier=float(x is not None))


def grade(tr,book):
    """Each pair has a fixed share, even when an attempted limit is not reached."""
    records=[]
    for panel in PANELS:
        rows=list(exercise(tr,panel))
        records.extend(rows)
        carried=panel.tag=='flip_limit'
        for row in rows:
            book.add(panel.group,'G',weight=(.5 if carried else 1.)/len(rows),budget='G3',
                     kind='intervention',**row)
        if carried:
            # Verify which piece reaches the stop, and the absence of the
            # downstream handoff. Two empty replays cannot pass this probe.
            def outcomes(reg):
                return tuple(tuple(e['kind'] for e in reg.products(case).events
                                   if e['slot']==7 and e['piece']==0 and
                                   e['kind'] in ('grip','withdraw','flip','seat','delivered','lost','blocked'))
                             for case in ('run',panel.tag))
            expected=outcomes(tr.R)
            if 'delivered' not in expected[0] or 'withdraw' not in expected[1] or 'delivered' in expected[1]:
                raise ValueError('参考翻转受限未能分辨交付')
            actual=outcomes(tr.A)
            q=float(actual==expected and rows[0]['guards'][0]['delta']>1.e-6 and rows[0]['other']>.9)
            book.add(panel.group,'G',panel.tag+'/retained',q,.5,budget='G3',kind='carried_stop',
                     slot=7,piece=0,paths=['run',panel.tag],observed=actual,expected=expected)
    return records
