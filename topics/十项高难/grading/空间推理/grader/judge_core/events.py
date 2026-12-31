"""Concurrent engagement windows, history contrasts, and workpiece-relative motion."""
from __future__ import annotations
from collections import Counter, defaultdict
import math
import numpy as np
from .curves import linear as quality,linears as qualities
from .drives import family,fidelity,normal_case
from .match import joint
from simulation.material import FEATURES, REQUIRES

def unit(u):
    u=float(u)
    if not math.isfinite(u):raise ValueError('无效测量')
    return max(0.,min(1.,u))

# Each row names one group of simultaneous observations. A single circular
# alignment is shared by the entire group, never independently by its axes.
def relative_fit(pairs,mask):
    """Compare placement and overlap of moving intervals, modulo a common delay."""
    n=len(mask)-1
    corr=np.zeros(n)
    profiles=[]
    for ref,ans in pairs:
        if ans is None or np.ptp(ans)<1.e-7 or np.ptp(ref)<1.e-7:
            profiles.append(None)
            continue
        a,b=np.diff(ref),np.diff(ans)
        # Compensate a uniformly advancing shaft's drift across the cycle
        # seam. Subtracting the mean is only for selecting a lag.
        A=a-a.mean();B=b-b.mean()
        weight=np.linalg.norm(A)*np.linalg.norm(B)
        if weight>1.e-9:
            corr+=np.fft.irfft(np.fft.rfft(A).conj()*np.fft.rfft(B),n=n)/weight
        profiles.append((a,b))
    # The first maximum handles repeated teeth or a constant-velocity pair.
    lag=int(np.flatnonzero(corr>=corr.max()-1.e-9)[0])
    scores=[]
    for profile in profiles:
        if profile is None:
            scores.append(0.)
            continue
        a,b=profile
        b=np.roll(b,-lag)
        # Compare direction and occupied interval, independent of nominal
        # stroke size. A tiny proxy that never engages is not a full action.
        xa=np.r_[0.,np.cumsum(a)];xb=np.r_[0.,np.cumsum(b)]
        sa=float(np.ptp(xa));sb=float(np.ptp(xb))
        delta=abs(xa/sa-xb/sb)
        dwell=float(np.mean(qualities(delta[mask],(.025,.20))))
        # Positive and negative travel are separate. Reversing a stroke or
        # interchanging release and take-up loses the associated overlap.
        dx=a/sa;dy=b/sb
        overlap=1.-np.sum(abs(dx-dy))/np.sum(abs(dx)+abs(dy))
        scores.append(unit(min(1.,sb/(.25*sa))*(.55*dwell+.45*overlap)))
    # A pair needs both participants. With three or more axes, a missing
    # member cannot cancel cooperation between the other pairs.
    paired=[min(q,v) for i,q in enumerate(scores) for v in scores[:i]]
    return float(np.mean(paired)),scores,lag if lag<=n//2 else lag-n

WINDOWS=[
 ('index','lock.release',1848,2280,'bolt.open index.permission camshaft.5'),
 ('index','pin.entry',2190,2508,'bolt.open drum index.permission'),
 ('index','seat',2640,2880,'drum bolt.open camshaft.5'),
 ('feed','stop.close',0,348,'stop draw pull.1 jaw.1.0'),
 ('feed','move.free',306,978,'advance feed.1 draw jaw.1.1 stop'),
 ('feed','return',900,1944,'stop draw advance travel.1 meter.1'),
 ('machine','die.enter',0,756,'thread.nut thread.drive thread.feed synchronous'),
 ('machine','die.shift',920,1272,'thread.shift thread.slow thread.fast thread.drive thread.feed'),
 ('machine','die.clear',1656,2208,'thread.drive thread.feed thread.nut'),
 ('orient','separate',108,456,'unhook dog.7 spindle.7 loose.head.7'),
 ('orient','drill',324,1284,'orient.pin cross.move cross.spindle spindle.7'),
 ('orient','rejoin',1284,1644,'unhook spindle.7 dog.7 retract.7'),
 ('take','approach',180,756,'take.slide take.spin take.grip'),
 ('take','both',624,1110,'take.slide take.grip take.jaw.0 take.jaw.1 take.jaw.2 cut.slide'),
 ('take','separate',1044,1632,'cut.slide take.slide spindle.8 take.spin'),
 ('take','release',1512,1962,'take.tray take.jaw.0 back.tip take.slide'),
 ('take','eject',1800,2244,'take.tray eject.rod take.grip take.spin'),
]

def phase_fit(ref,answer,rot=False):
    """Fixed external clock. Compare active-position and velocity traces with no shift."""
    if answer is None or np.ptp(answer)<1.e-7:return 0.
    size=float(np.ptp(ref))
    if size<1.e-7:return 0.
    # Use 1/120 of a cycle for a local rise, rather than an entire long run.
    lag=min(4,len(ref)-1)
    x=ref[lag:]-ref[:-lag];y=answer[lag:]-answer[:-lag]
    scale=float(np.max(abs(x)))
    if scale<1.e-10:return 0.
    active=np.maximum(abs(x),abs(y))>scale*.005
    # Reversed or parked movements cannot match by their common standstill.
    overlap=1.-float(np.sum(abs(x-y))/np.sum(abs(x)+abs(y)))
    rate=float(np.mean(qualities((x-y)[active]/scale,(.015,.19))))
    displacement=abs(answer-ref)
    span=min(360.,size) if rot else size
    mask=np.maximum(abs(ref-ref[0]),abs(answer-answer[0]))>.015*size
    registration=float(np.mean(qualities(displacement[mask]/span,(.008,.085))))
    peak=quality(np.max(displacement)/span,(.025,.16))
    return unit(min(.4*overlap+.2*rate+.3*registration+.1*peak,float(np.ptp(answer))/(.25*size)))

def phases(tr,book):
    # Family weights are fixed on the reference. Use the first sufficiently
    # excited history of each member. Repeated spindles share their allocation.
    keys=[k for k in tr.M.movers if k not in ('power','request','reset')]
    count=Counter((tr.M.group(k),family(k)) for k in keys)
    for k in keys:
        g=tr.M.group(k);f=family(k)
        path=normal_case(tr.R,k)
        r=tr.R.tr(path).q[k]
        a=tr.signal(tr.A.tr(path),k)
        q=phase_fit(r,a,joint(tr.M.ref,k)[0]=='r')
        book.add(g,'F','phase/'+k,q,1./count[g,f],budget='F1',kind='phase',**missing(a is None,k),
                 axis=k,family=f,case=path,peak_error=None if a is None else float(np.max(abs(a-r))))

def sample_knots(t,q):
    # Compare two histories at their own corresponding handle positions.
    # A different length of a hand stroke changes the number of input samples.
    return np.interp(np.linspace(0,len(t.marks)-1,(len(t.marks)-1)*48+1),
                     np.interp(np.arange(t.count),t.marks,range(len(t.marks))),q)

def state_history(t,q):
    """Reached states and retained position per operation or turn, independent of sub-cycle timing."""
    history=[q[0]]
    for start,end in zip(t.marks,t.marks[1:]):
        chunk=q[start+1:end+1]
        history.extend((chunk.min(),chunk.max(),chunk[-1]))
    return np.asarray(history)

def difference(ref_a,ref_b,a,b,rot):
    d=ref_a-ref_b
    magnitude=float(np.max(abs(d)))
    if magnitude<1.e-6:raise ArithmeticError('对照试验没有产生分歧')
    if a is None or b is None:return 0.,0.,magnitude
    delta=a-b;peak=float(np.max(abs(delta)))
    if peak<1.e-8:return 0.,peak,magnitude
    amplitude=min(1.,peak/magnitude,magnitude/peak)
    mask=abs(d)+abs(delta)>.05*magnitude
    # Opposite or disjoint pulse sequences cannot establish the same retained
    # state merely by returning to the same value at the end of the test.
    if np.sum(d[mask]*delta[mask])<=0:return 0.,peak,magnitude
    scale=max(.5 if not rot else 2.,.02*magnitude)
    q=qualities((d-delta)[mask],(scale,max(3.*scale,.16*magnitude)))
    equality=fidelity(d,delta,magnitude,rot)
    factor=unit(amplitude/.95)
    return unit(factor*(.6*float(np.mean(q))+.4*equality)),peak,magnitude

def contrast(tr,one,two,k,*,sample=sample_knots):
    ra=tr.R.tr(one);rb=tr.R.tr(two);a=tr.A.tr(one);b=tr.A.tr(two)
    left=sample(ra,ra.q[k]);right=sample(rb,rb.q[k])
    x=tr.signal(a,k);y=tr.signal(b,k)
    if x is not None:x=sample(a,x)
    if y is not None:y=sample(b,y)
    rot=joint(tr.M.ref,k)[0]=='r'
    q,peak,expected=difference(left,right,x,y,rot)
    base=math.sqrt(fidelity(left,x,float(np.ptp(left)),rot)*fidelity(right,y,float(np.ptp(right)),rot))
    return min(q,base),dict(response=q,actual_delta=peak,target_delta=expected,
                       paired_fidelity=base,paths=[one,two],axis=k)


def missing(condition,what):
    return dict(state='missing',reason='未取得有效运动或实料 '+what) if condition else {}

def relative(tr,book,group,label,path,keys,lo,hi,weight=1.):
    r=tr.R.tr(path);a=tr.A.tr(path)
    axes=keys.split()
    mask=(r.inputs[:,0]>=lo)&(r.inputs[:,0]<=hi)
    pairs=[(r.q[k],tr.signal(a,k)) for k in axes]
    q,individual,lag=relative_fit(pairs,mask)
    # Lag is shared across the mechanism. Only local sequencing belongs to E.
    book.add(group,'E',label,q,weight,budget='E1',kind='relative',axes=axes,
             case=path,interval=[lo,hi],common_lag=lag,axes_quality=individual,
             **missing(all(y is None for _,y in pairs),label))

def engagement(tr,book):
    for row in WINDOWS:
        group,key,lo,hi,axes=row
        relative(tr,book,group,key,'run',axes,lo,hi)
    for group,key,lo,hi,axes in [
        ('train','clutch',0,2880,'shift camshaft.7 loose.slow loose.fast'),
        ('machine','pilot.pass',306,1752,'rough pilot boring'),
        ('machine','finish.pass',900,1860,'grooving finish spindle.5'),
        ('index','tools.away',2088,2880,'drum rough finish boring thread.feed cross.move'),
        ('index','head.away',2022,2880,'drum take.slide cut.slide eject.rod take.tray'),
        ('index','lock.next',2640,3720,'drum bolt.open stop feed.8'),
        ('feed','first.bar',24,1944,'jaw.1.0 pull.1 feed.1 meter.1'),
        ('feed','next.bar',2904,4824,'jaw.8.0 pull.8 feed.8 meter.8'),
        ('orient','other.seat',2988,4464,'unhook dog.6 spindle.6 cross.move spindle.7'),
        ('take','handoff',732,2214,'take.spin take.slide take.grip take.tray eject.rod'),
        ('take','capture',1880,2340,'take.tray eject.rod flip.left flip.right flip.lift'),
        ('take','lift.turn',2100,2660,'flip.lift flip.in flip.out flip.left'),
        ('take','release.seat',2500,2860,'flip.lower flip.left flip.right flip.out')]:
        relative(tr,book,group,key,'run',axes,lo,hi)
    for i in range(1,9):
        relative(tr,book,'base',f'dog/{i}','cold',
                 f'loose.head.{i} spindle.{i} retract.{i} drum',0,19*2880,1/8)
    for i in (3,6):
        relative(tr,book,'train',f'overtake/{i}','run',
                 f'ph.{i}.fork ph.{i}.slow ph.{i}.fast camshaft.{i}',0,5760,.5)
    for i in (2,4):
        relative(tr,book,'train',f'intermittent/{i}','run',
                 f'ph.{i}.push ph.{i}.lost ph.{i}.arm ph.{i}.rack ph.{i}.wheel ph.{i}.pawl camshaft.{i}',0,5760,.5)
    a=tr.A.tr('run');r=tr.R.tr('run')
    for i in (1,8):
        keys=[f'ph.{i}.sun',f'ph.{i}.arm',f'camshaft.{i}']
        sun,arm,out=[tr.signal(a,k) for k in keys]
        q=0.;err=None
        if all(v is not None and np.ptp(v)>1.e-7 for v in (sun,arm,out)):
            law=tr.M.ref.bodies[keys[2]]['law']
            s,b=[tr.M.ref.parts[law[name]]['g'][1] for name in ('sun','ring')]
            err=float(np.max(abs((s*sun+b*arm)/(s+b)-out)))
            size=min(float(np.ptp(v)/(.25*np.ptp(r.q[k]))) for k,v in zip(keys,(sun,arm,out)))
            q=min(quality(err,(.20,3.)),size)
        book.add('train','E',f'loop/{i}',q,.5,budget='E2',kind='closure',axes=keys,case='run',
                 max_error_deg=err,**missing(err is None,keys[2]))
    # Directly compare the distance between both submitted balls and how
    # its 3-D follower responds over the full angular travel, in both directions.
    keys=['flip.in','flip.out','flip.rod']
    signals=[tr.signal(a,k) for k in keys]
    q=0.;err=None;spread=None
    faces=[tr.M.parts.get(x) for x in ('flip.pin','flip.follower','flip.link')]
    if all(v is not None and np.ptp(v)>1.e-6 for v in signals) and all(faces):
        x,y,_=signals
        expected_x,expected_y=[r.q[k] for k in keys[:2]]
        ordered=np.argsort(expected_x)
        ref_y=np.interp(x,expected_x[ordered],expected_y[ordered])
        err=float(np.max(abs(y-ref_y)))
        m=tr.M.ans
        W=a.world(np.arange(a.count),faces)
        P,Q,L=[m.place(f,W) for f in faces]
        points=Q[...,:3,3]-P[...,:3,3]
        span=np.linalg.norm(points,axis=-1)
        # A rod removed from the balls or switched to another branch cannot
        # pass this test merely because the input and output angles agree.
        alignment=np.linalg.norm(np.cross(points,L[...,:3,0]),axis=-1)
        mid=np.linalg.norm(L[...,:3,3]-.5*(P[...,:3,3]+Q[...,:3,3]),axis=-1)
        spread=float(max(np.ptp(span),np.max(alignment),np.max(mid)))
        q=min(quality(spread,(.12,3.)),quality(err,(.6,9.)),
              float(np.ptp(x)/np.ptp(expected_x)),float(np.ptp(y)/np.ptp(expected_y)))
    book.add('take','E','loop/spatial',q,budget='E2',kind='closure',axes=keys,case='run',
             max_error_deg=err,spread_mm=spread,**missing(err is None,'flip.rod'))

def coordinated(tr,book):
    phases(tr,book)
    # The physical work face is tested even on an unloaded stroke. H alone
    # checks material changes. No fixture or contact is copied into an answer.
    r=tr.R.products('run');p=tr.A.products('run')
    roles=Counter(w['kind'] for w in tr.M.ref.work.values() if w['kind']!='seat')
    for k,w in tr.M.ref.work.items():
        if w['kind']=='seat':continue  # fixed seating face belongs to H
        expected=r.faces[k];actual=p.faces.get(tr.M.work.get(k))
        q=0.;error=None;angular=None
        if actual is not None and actual['ok']:
            v=expected['p'];u=actual['p']
            d=np.linalg.norm(u-v,axis=1)
            e=np.abs(np.einsum('ij,ij->i',expected['axis'],actual['axis']))
            angles=np.degrees(np.arccos(np.clip(e,0,1)))
            angular=float(np.max(angles))
            error=float(np.max(d))
            moved=np.max(np.ptp(u,axis=0))
            q=min(float(moved/.8),quality(error,(1.5,14.)),
                  .7*float(np.mean(qualities(d,(.65,5.))))+.3*quality(angular,(2.,20.)))
        book.add(tr.M.group(k),'F','work/'+k,q,1./roles[w['kind']],budget='F2',
                 case='run',kind='work',face=tr.M.work.get(k),peak_error_mm=error,angle_deg=angular,
                 **missing(error is None,k))

# One list per physical object. Repeated encounters are never overwritten.
def work_records(product):
    out=defaultdict(list)
    for e in sorted(product.events,key=lambda e:(e['at'],e['order'])):
        out[e['slot'],e['piece']].append(e)
    return dict(out)

def visit_value(drum,signal,index,mode):
    """Read at the actual indexed seat. Input idle turns cannot move this window."""
    if drum is None or signal is None:return None
    ids=np.flatnonzero(abs(drum-45.*index)<=.24)
    if len(ids)<2:return None
    end=np.flatnonzero(np.diff(ids)>1)
    if len(end):ids=ids[:end[0]+1]
    if len(ids)<2:return None
    values=signal[ids]
    if mode=='end':return float(values[-1])
    if mode=='read':return float(np.median(values))
    return float(values[np.argmax(abs(values))])

def _deliveries(p,drum,slot):
    """Identify the seat at separation, not at the later unloading instant."""
    if drum is None:return []
    result=[]
    for (which,piece),rows in work_records(p).items():
        if which!=slot:continue
        cut=None
        for e in rows:
            if e['kind']=='cut':cut=e
            if e['kind'] in FAILURES:cut=None
            if e['kind']=='delivered' and cut is not None:
                angle=drum[cut['at']]
                idx=int(round(angle/45.))
                if abs(angle-45*idx)<.24:result.append((idx,piece))
                cut=None
    return sorted(result)

def _memory_quality(target,observed):
    """One choice over all channels or conditions, including the required rest."""
    if None in observed:return 0.
    return min(quality(a-r,(.35,max(4.,.65*abs(r)))) for r,a in zip(target,observed,strict=True))

def memory(tr,book):
    for left,right,axes,share in (
        ('hang','one','step sear camshaft.7 drum',2.5),
        ('one','full','hold sear camshaft.7 drum',2.5),
        ('short','enough','tail.7 feeler drum advance',2.)):
        for k in axes.split():
            q,data=contrast(tr,left,right,k,sample=sample_knots)
            book.add('safe','G',left+'/'+right+'/'+k,q,share/len(axes.split()),
                     budget='G2',kind='history',**data)

    # Compare the pattern as a whole. Seven idle channels cannot compensate
    # for selecting the wrong physical lane. No submitted channel IDs are read.
    for axis,paths in (('flag',['run','cold']),('tail',['short','enough'])):
        keys=[f'{axis}.{i}' for i in range(1,9)]
        target=[float(tr.R.tr(n).q[k][0]) for n in paths for k in keys]
        signals=[tr.signal(tr.A.tr(n),k) for n in paths for k in keys]
        actual=[None if s is None else float(s[0]) for s in signals]
        book.add(tr.M.group(keys[0]),'G','initial/'+axis,_memory_quality(target,actual),2.,
                 budget='G1',kind='initial',paths=paths,axes=keys,observed_mm=actual,
                 target_mm=target,**missing(None in actual,axis))

    # A cap above the available stroke is not a successful stop.
    names=('cold','cold44','cold62')
    rr={k:tr.R.tr(k) for k in names};aa={k:tr.A.tr(k) for k in names}
    t=tr.R.limit_cycle-1
    slot=(-t)%8
    d={k:tr.signal(aa[k],'drum') for k in names}
    x={k:tr.signal(aa[k],'advance') for k in names}
    trigger={}
    for k in names[1:]:
        expected=abs(rr['cold'].q['advance']-rr[k].q['advance'])
        target=float(np.max(expected))
        if target<=1.e-6:raise ValueError('首圈送料限位未生效 '+k)
        real=None if x[k] is None or x['cold'] is None else abs(x['cold']-x[k])
        actual=0. if real is None else float(np.max(real[expected>1.e-6]))
        trigger[k]=float(actual>1.e-6)
        book.add('feed','G','limit/'+k,quality(actual-target,(.1,max(1.,target))),.25,
                 budget='G1',case=k,slot=slot,expected_mm=target,change_mm=actual)

    # Measure the choice at each actual station. A tool that always acts
    # cannot demonstrate recovery or selective release on the next lane.
    sensors=((0,f'flag.{slot+1}','end'),(5,'read.6','read'),(6,'read.7','read'),(7,'read.8','read'))
    tools=((5,'thread.feed','peak'),(6,'cross.move','peak'),(7,'take.grip','peak'),(7,'cut.slide','peak'))
    first={}
    for shift,probes,weight in ((0,sensors,.125),(0,tools,.75),(8,tools,.25),(1,tools,.25)):
        for offset,k,mode in probes:
            index=t+shift+offset
            ref=[visit_value(rr[n].q['drum'],rr[n].q[k],index,mode) for n in names]
            ans=[visit_value(d[n],tr.signal(aa[n],k),index,mode) for n in names]
            if None in ref or (not shift and abs(ref[2]-ref[1])<1.e-6):
                raise ValueError(('参考料道无有效对照',k,ref))
            bound=first[k] if shift else min(trigger.values())
            q=min(bound,_memory_quality(ref,ans))
            if not shift:first[k]=q
            book.add(tr.M.group(k),'G',f'visit/{index}/{k}',q,weight,
                     budget='G1',kind='reader',slot=(slot-shift)%8,paths=list(names),observed_mm=ans,
                     target_mm=ref,decision_bound=bound,**missing(None in ans,k))

MILESTONES={
    'H1':('feed',),
    'H2':('rough','pilot','bore','finish','thread','cross'),
    'H3':('both','cut','back'),
    'H4':('eject','grip','withdraw','flip'),
    'H5':('delivered',),  # The ordered prerequisites below carry no standalone credit.
}
HANDOFF=(*MILESTONES['H3'],'release',*MILESTONES['H4'],'seat','support','unclamp','clear','delivered')
FAILURES={'lost','blocked','early','conflict'}

def reached(rows,required,initial=()):
    """Track dependencies on one blank, then the strictly ordered handoff."""
    hits={}
    done=set(initial)
    handoff=[k for k in HANDOFF if k in required]
    pos=0
    for event in rows:
        k=event['kind']
        if k in FAILURES:break
        if k in REQUIRES:
            if k not in done and REQUIRES[k]<=done:
                done.add(k)
                if k in required:hits[k]=event
        elif k=='detach' and 'both' in hits and 'cut' not in hits:
            del hits['both']
            pos=0
        elif pos<len(handoff) and k==handoff[pos] and all(f in done for f in FEATURES if f in required):
            hits[k]=event
            pos+=1
    return hits

def production(tr,book):
    for case in ('run','cold'):
        # Only prescribed initial features count as already present. The last
        # unfinished blanks still have the same per-operation denominators.
        reference=tr.R.products(case)
        expected=work_records(reference)
        actual=work_records(tr.A.products(case))
        targets={};observations={}
        for obj,rows in expected.items():
            present={e['kind'] for e in rows}
            initial=FEATURES[:reference.bars[obj[0]]['startStage']] if obj[1]==0 else ()
            steps=present.intersection((*FEATURES,*HANDOFF))
            if FAILURES & present or len(reached(rows,steps,initial))!=len(steps):
                raise ValueError(('参考工件失效或顺序不符',case,obj))
            targets[obj]=steps
            observations[obj]=reached(actual.get(obj,()),steps,initial)
        for code,kinds in MILESTONES.items():
            share=({'run':1/3,'cold':2/3}[case] if code=='H5' else .5)
            for kind in kinds:
                required=sorted(obj for obj,steps in targets.items() if kind in steps)
                if not required:raise ValueError(('标准机未触发工序',case,kind))
                for obj in required:
                    slot,piece=obj
                    event=observations[obj].get(kind)
                    group={'H1':'feed','H2':'orient' if kind=='cross' else 'machine'}.get(code,'take')
                    book.add(group,'H',f'{case}/{slot}/{piece}/{kind}',float(event is not None),
                             share/(len(kinds)*len(required)),budget=code,kind=kind,case=case,slot=slot,piece=piece,
                             at=None if event is None else event['at'],
                             **missing(event is None,'同件工序 '+kind))

