"""Geometric constraints shared by the checker, viewer and the offline examiner."""
import math
from functools import lru_cache
import numpy as np
from .model import D, nearest, posed
from .shapes import drive_profile

def require(ok, message):
    if not ok:
        raise ValueError(message)

def closure(t,k,follower,mismatch,message):
    """Record force against an applied stop separately from a wrong assembly."""
    where=np.flatnonzero(mismatch)
    if len(where):
        first=int(where[0])
        if follower in t.clamped and t.clamped[follower][first]:
            t.obstructed[k]=first
        raise ValueError(message)

def cam_fraction(t,key,threshold):
    """Fraction of each input interval spent above the actual cam shoulder."""
    e=t.m.bodies[key].get('law',{})
    if (e.get('k')!='cam' or key in t.override or key in t.windows or
            key in t.retain or key in t.limits):return None
    m=t.m;part=e['cam'];rows=m.parts[part]['g'][-1]
    R=m.pm[part];start=e.get('side',180)-180-math.atan2(R[2,1],R[1,1])/D
    phase=start-t.q[m.owner(part)]
    sign=e.get('sign',1)
    target=threshold+sign*float(drive_profile(rows,phase[0]))
    # Integrate the high arcs of one turn. Invert each cubic flank once.
    whole,angle=np.divmod(phase,360.)
    active=np.zeros_like(angle)
    for (a,x),(b,y) in zip(rows,rows[1:]):
        x=sign*x-target;y=sign*y-target
        if max(x,y)<0:continue
        if (x<0)!=(y<0):
            u=.5-math.sin(math.asin(1.-2.*(-x/(y-x)))/3.)
            crossing=a+u*(b-a)
            if x<0:a=crossing
            else:b=crossing
        active+=whole*(b-a)+np.clip(angle-a,0,b-a)
    step=np.diff(phase)
    held=(t.q[key][:-1]>=threshold).astype(float)
    return np.clip(np.divide(np.diff(active),step,out=held,where=abs(step)>1.e-9),0,1)

def pin_slot(t,k,e):
    """A translating pin and a radial slot, solved in either direction."""
    m=t.m
    slide,arm=(e['src'],k) if e['k']=='slotted' else (k,e['src'])
    p=e['pin'];T=m.rest[arm]
    require(m.owner(p)==slide and m.parts[p]['g'][0]=='tube' and
            m.base[slide]==m.base[arm] and m.bodies[arm].get('j')=='rx' and
            m.bodies[slide].get('j')=='ty' and T[:3,1]@m.rest[slide][:3,1]>.999999 and
            abs(T[:3,0]@m.home[p][:3,0])>.999,'槽臂与滚子的轴向或装配错误')
    _,y,z=T[:3,:3].T@(m.home[p][:3,3]-T[:3,3])
    require(abs(z)>1.e-6,'销轨迹通过支点')
    if k==arm:
        return (np.arctan2(z,y+t.q[slide])-math.atan2(z,y))/D
    a=t.q[arm]*D
    d=y*np.sin(a)+z*np.cos(a)
    require(np.all(d*np.sign(z)>1.e-6),'槽线越过平行位置')
    return z*(y*np.cos(a)-z*np.sin(a))/d-y

def rod_frames(rest,p,q):
    """Rigid pose with minimum swing from the mounted rod, no imposed roll."""
    x=q-p
    x/=np.linalg.norm(x,axis=1)[:,None]
    a=rest[:3,0];b=rest[:3,1]
    # Rotate b about a cross x. At exactly opposite ends use b as hinge.
    d=1.+x@a
    f=np.divide(x@b,d,out=np.zeros_like(d),where=d>1.e-10)
    y=b-f[:,None]*(x+a)
    z=np.cross(x,y);z/=np.linalg.norm(z,axis=1)[:,None]
    R=np.broadcast_to(np.eye(4),(len(p),4,4)).copy()
    R[:,:3,0]=x;R[:,:3,1]=np.cross(z,x);R[:,:3,2]=z;R[:,:3,3]=p
    return R

def spatial_link(t,k,e):
    """Intersect a fixed-length sphere about the input ball with the output circle."""
    m=t.m
    a,b,c=e['pin'],e['follower'],e['link']
    u,v,w=(m.owner(i) for i in (a,b,c))
    ga,gb,g=(m.parts[i]['g'] for i in (a,b,c))
    require(len({u,v,w})==3 and all(i in m.bodies for i in (u,v,w)) and
            m.base[u]==m.base[v]==m.base[w] and
            all(m.bodies[i].get('j','fix').startswith('r') for i in (u,v)) and
            m.bodies[w].get('j')=='ss' and k==(v if e['k']=='rssr' else w) and
            m.bodies[w].get('law')==dict(e,k='coupler'),'双球铰安装或杆件引用不一致')
    require(ga[0]==gb[0]=='ball' and g[0]=='tube','球头和杆身必须使用球与圆柱套')
    A,B,C=(m.local[i] for i in (u,v,w))
    pa=m.pm[a][:3,3];pb=m.pm[b][:3,3]
    P,Q=posed(A,pa),posed(B,pb)
    L=np.linalg.norm(Q-P)
    require(L>ga[1]+gb[1] and np.linalg.norm(C[:3,3]-P)<.04 and
            np.linalg.norm(posed(C,[L,0,0])-Q)<.04 and
            np.linalg.norm(m.pm[c][:3,3]-[L/2,0,0])<.04 and abs(m.pm[c][0,0])>.99999 and
            L-ga[1]-gb[1]-2.<=g[3]<=L+.04,'双球铰杆身位置或长度不符')
    p=posed(m.motions(u,t.q[u]),pa)
    i='xyz'.index(m.bodies[v]['j'][1])
    axis=B[:3,i];o=B[:3,3]+axis*pb[i]
    r=np.linalg.norm(Q-o)
    require(r>1.e-6,'从动球心与支点重合')
    x=(Q-o)/r;y=np.cross(axis,x)
    d=p-o;h=d@x;s=d@y
    side=(P-o)@y
    require(abs(side)>1.e-7 and np.min(np.hypot(h,s))>1.e-7,'双球铰初装或运动分支不唯一')
    z=(np.sum(d*d,axis=1)+r*r-L*L)/(2*r*np.hypot(h,s))
    require(np.max(np.abs(z))<1.-1.e-12,'双球铰越过死点')
    angle=np.unwrap(np.arctan2(s,h)-np.sign(side)*np.arccos(z))/D
    if k==v:return angle
    q=posed(m.motions(v,t.q[v]),pb)
    closure(t,k,v,(abs(np.linalg.norm(q-p,axis=1)-L)>=.04)|
            (abs(t.q[v]-angle)>=.04),'双球铰无法闭合或切换分支')
    t.frames[w]=rod_frames(C,p,q)
    return np.maximum(np.linalg.norm(p-P,axis=1),np.linalg.norm(q-Q,axis=1))

def link_motion(t, body, e):
    """Close a planar four-bar from actual pins in a common 3-D support."""
    m=t.m
    a,b,L=e['pin'],e['follower'],e['link']
    u,v,w=(m.owner(x) for x in (a,b,L))
    ga,gb,g=(m.parts[x]['g'] for x in (a,b,L))
    require(all(m.bodies[x].get('j')=='rx' for x in (u,v,w)) and
            m.base[u]==m.base[v] and m.base[w]==u and u!=v and
            body==(v if e['k']=='rocker' else w),'铰链轴与安装关系不符')
    require(ga[0]==gb[0]=='tube' and g[0]=='link' and
            max(abs(ga[1]-g[3]),abs(gb[1]-g[3]))<.8,'销与连杆孔不配合')
    # Measure all vectors in the output bearing frame. The direction of the
    # initial branch is fixed by the installed follower, never by a frame id.
    T=m.rest[v]
    def local(d):return T[:3,:3].T@d
    def point(x):return local(m.home[x][:3,3]-T[:3,3])
    A=point(a);B=point(b);C=point(L);U=local(m.rest[u][:3,3]-T[:3,3])
    axis=T[:3,0]
    require(all(axis@m.home[x][:3,0]>.999 for x in (a,b,L)) and
            axis@m.rest[u][:3,0]>.999,'连杆销轴不平行')
    tip=C+local(m.home[L][:3,1])*g[1]
    require(max(np.linalg.norm(A[1:]-C[1:]),np.linalg.norm(B[1:]-tip[1:]))<.6 and
            abs(A[0]-C[0])<(ga[3]+g[4])*.5 and abs(B[0]-C[0])<(gb[3]+g[4])*.5,
            '连杆两孔未套销')
    def yz(p):return complex(*p[1:])
    center=yz(U);a0=yz(A);b0=yz(B)
    p=center+(a0-center)*np.exp(1j*t.q[u]*D)
    if e['k']=='tie':
        q=b0*np.exp(1j*t.q[v]*D)
        closure(t,body,v,abs(np.abs(q-p)-g[1])>.85,'摇臂受限，连杆无法闭合')
        h=np.unwrap(np.angle(q-p))/D
        return h-h[0]-t.q[u]
    r=abs(b0);d=np.abs(p)
    require(r>.01 and np.min(d)>.01,'连杆支点重合')
    z=(d*d+r*r-g[1]**2)/(2*r*d)
    require(np.max(np.abs(z))<=1.0001,'连杆越过死点')
    branch=1 if (b0/a0).imag>=0 else -1
    h=np.unwrap(np.angle(p)+branch*np.arccos(np.clip(z,-1,1)))/D
    return h-h[0]

def planetary(t,k,e):
    m=t.m
    a,b=e['sun'],e['ring']
    s,r=m.parts[a]['g'],m.parts[b]['g']
    require(s[0]=='gear' and r[0]=='annulus' and
            abs(s[2]-r[2])<.002 and r[1]>s[1],'中心轮与内齿圈不符')
    u,v=m.owner(a),m.owner(b)
    require(len({u,v,k})==3 and len({m.base[j] for j in (u,v,k)})==1 and
            all(m.bodies[j].get('j')=='rx' for j in (u,v,k)),'行星组需要共架的三转轴')
    origin=m.rest[k][:3,3];axis=m.rest[k][:3,0]
    def radius(x):
        center=m.home[x][:3,3]
        require(m.home[x][:3,0]@axis>.999,'轮轴须同向')
        return np.linalg.norm(np.cross(axis,center-origin))
    require(max(radius(a),radius(b))<.55,'行星轮系不同轴')
    for z in e['pads']:
        p=m.parts[z]['g'];wheel=m.owner(z)
        law=m.bodies[wheel].get('law',{})
        require(m.base[wheel]==k and p[0]=='gear' and
                law.get('k')=='gear' and law['pinion']==a and law['wheel']==z and
                law.get('frame')==k,'行星轮没有随架啮合')
        require(s[1]+2*p[1]==r[1] and abs(p[2]-s[2])<.002 and
                abs(radius(z)-.5*s[2]*(s[1]+p[1]))<.55,'内外齿副不闭合')
        require(all(abs((m.home[z][:3,3]-m.home[x][:3,3])@axis)<.5*(g[4]+p[4])
                    for x,g in ((a,s),(b,r))),'行星轮与齿圈不共面')
    return (s[1]*t.q[u]+r[1]*t.q[v])/(s[1]+r[1])

def reader(t,k,e):
    """Fixed axial probe samples a row of mechanically registered sliding pads."""
    m=t.m;ref=e['frame'];end=e['follower']
    require(m.owner(end)==k and m.bodies[ref].get('j')=='rx' and
            m.bodies[k].get('j')=='tx','读头需要轴向探杆和旋转载体')
    R=m.rest[ref];axis=R[:3,0]
    def yz(x):
        return complex(*(R[:3,:3].T@(m.home[x][:3,3]-R[:3,3]))[1:])
    vp=yz(end);rot=np.exp(1j*t.q[ref]*D)
    v=np.zeros(t.count);touch=np.zeros(t.count,bool)
    for pad in e['pads']:
        i=m.owner(pad)
        require(ref in m.ancestors(i) and m.bodies[i].get('j')=='tx' and
                axis@m.rest[i][:3,0]>.999,'触面未随架作轴向移动')
        ok=np.abs(yz(pad)*rot-vp)<=e['width']
        require(not np.any(ok&touch),'同一读头同时压住多块触面')
        touch|=ok;v+=ok*t.q[i]
    return e.get('sign',1)*v

@lru_cache(maxsize=96)
def crossing(rows,threshold):
    # Cubic rise with two flanks. Solve the two flank contacts once per cam.
    # The ideal selector transmits the fractional turn before the crossing
    # through one pair and the rest through the other.
    hits=[]
    for (a,x),(b,y) in zip(rows,rows[1:]):
        if (x>=threshold)==(y>=threshold):continue
        s=(threshold-x)/(y-x)
        z=.5-math.sin(math.asin(1.-2.*min(1.,max(0.,s)))/3.)
        hits.append(a+z*(b-a))
    require(len(hits)==2 and 0<hits[0]<hits[1]<360 and rows[0][1]<threshold,
            '换挡槽必须有两个过肩点并在低位起步')
    return (*hits,360.)

def clutch(t,k,e):
    m=t.m;sh=e['switch']
    z=m.bodies[sh].get('law',{})
    require(z.get('k')=='cam' and m.owner(z['cam'])==k and
            m.owner(z['follower'])==sh and m.bodies[k]['j']=='rx',
            '换速须用输出轴上的槽和实际滚子')
    g=m.parts[z['cam']]['g'];R=m.pm[z['cam']]
    require(g[0]=='barrel' and abs(nearest(z.get('side',180)-180-math.atan2(R[2,1],R[1,1])/D))<.05
            and z.get('sign',1)==1 and e.get('sign',1)==-1,'换速方向或零位错误')
    require(m.bodies[sh]['j']=='tx' and z['follower'] in m.parts,'缺少换速拨叉')
    rows=tuple(map(tuple,g[-1]))
    bands=crossing(rows,e['threshold']+rows[0][1])
    allow=t.permission(k,e)
    s=np.abs(np.diff(t.q[e['slow']]))
    f=np.abs(np.diff(t.q[e['fast']]))
    if sh in t.limits and t.limits[sh][1]<e['threshold']:f=s
    if sh in t.override:
        frac=np.broadcast_to(t.override[sh],t.z.shape)[:-1]>=e['threshold']
        s=f=np.where(frac,f,s)
    # Only evaluate the pawl when it actually reaches a notch.
    out=np.zeros(t.count);tested=np.zeros(t.count,bool)
    pos=0.;turn=0
    for i,(low,high) in enumerate(zip(s,f)):
        if pos<1.e-7:
            tested[i]=True
            if not allow[i]:
                out[i+1]=360.*turn;continue
        fraction=1.
        for j in range(30):
            sector=0 if pos<bands[0]-1.e-8 else 1 if pos<bands[1]-1.e-8 else 2
            speed=high if sector==1 else low
            if speed<1.e-11:break
            step=min(fraction*speed,bands[sector]-pos)
            pos+=step;fraction-=step/speed
            if pos>=360.-1.e-7:
                turn+=1;pos=0.
                if fraction>1.e-8:
                    tested[i+1]=True
                    if not allow[i+1]:break
            if fraction<1.e-8:break
        else:raise ValueError('单步换接过多')
        out[i+1]=360.*turn+pos
    t.tested[k]=tested
    return -out
