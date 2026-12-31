"""Forward kinematics of a declared mechanical network, with persistent history."""
from pathlib import Path
from collections import defaultdict
import math,json
import numpy as np
from .model import JOINTS, PORTS, Model, D, orient, nearest, posed
from .shapes import drive_profile

INPUTS=Path(__file__).resolve().parents[2]/'inputs.json'
def settings():
    return json.loads(INPUTS.read_text('utf-8-sig'))
def route(name=None,config=None):
    paths=(config or settings())['paths']
    if name is None:return paths[0]
    return next(p for p in paths if p['id']==name)
def initial(path,lane):
    values=path.get('channels',())
    if lane<len(values):return values[lane]
    return 1_000_000., int(lane!=0)

def sample(path,max_step=6.):
    s=np.array(path['stops'],float)
    if s.ndim!=2 or s.shape[1]!=3 or len(s)<2 or not np.isfinite(s).all() or np.max(np.abs(s[0]))>1.e-9 or np.any(np.diff(s[:,0])<0) or np.any(s[:,1:]<0) or np.any(s[:,1:]>12.) or s[-1,0]>100000 or not .05<=max_step<=90:raise ValueError('外部操作越界')
    parts=[s[:1]];marks=[0]
    for a,b in zip(s,s[1:]):
        count=max(1,int(np.ceil(max(abs((b-a)/[max_step,.25,.25]))-1.e-8)))
        marks.append(marks[-1]+count)
        parts.append(np.linspace(a,b,count+1)[1:])
    return np.concatenate(parts,axis=0),marks
def smooth(x):
    t=np.clip(x,0,1)
    return t*t*(3.-2.*t)
def transitions(mask):
    return np.flatnonzero(np.diff(np.r_[False,mask,False])).reshape(-1,2)
def synchronized(inputs,a,b,tol=.02):
    """Compare unwrapped relative angle per input degree, including holds."""
    motor=np.asarray(inputs,float)[:,0]
    delta=np.diff(np.asarray(a,float)-np.asarray(b,float),prepend=float(a[0]-b[0]))
    turn=np.diff(motor,prepend=motor[0])
    return np.abs(delta)<=tol*np.abs(turn)+1.e-8
def law_parts(e):
    ks=('cam','pinion','wheel','pin','follower','sun','ring','link')
    return [e[k] for k in ks if k in e and not (e['k']=='rod' and k=='pin')]+e.get('pads',[])
def refs(m,e):
    """Forward force and control inputs. Closed-loop stops are checked separately."""
    law=e['k']
    bodies=[e[x] for x in ('src','frame','other','slow','fast','switch','reset') if x in e and not (law=='clutch' and x=='switch')]
    if 'trim' in e:bodies.append(e['trim'][0])
    if law not in ('slot','clutch'):bodies.extend(row[0] for row in e.get('checks',[]))
    bodies.extend(row[0] for row in e.get('enable',[]))
    for p in law_parts(e):
        if p not in m.parts or m.owner(p)=='world':continue
        if p==e.get('follower') and law not in ('tie','coupler') or p==e.get('link'):continue
        if law=='planetary' and p in e.get('pads',[]):continue
        bodies.append(m.owner(p))
    return list(dict.fromkeys(bodies))
def needs(m,key):
    e=m.bodies[key].get('law',{})
    if not e:return []
    return [r for r in refs(m,e) if r!=key or r==e.get('src')]
def drive_sources(m,k):
    """Return the mechanical inputs, excluding permissions and travel stops."""
    e=m.bodies[k].get('law',{});kind=e.get('k')
    if kind in ('gear','slot','cam'):
        p=e[dict(gear='pinion',slot='pin',cam='cam')[kind]]
        return [m.owner(p)] if p in m.parts else []
    if kind in ('clutch','shift','overrun'):return [e['slow'],e['fast']]
    if kind in ('planetary','tie','reader','rocker','rssr','coupler'):return needs(m,k)
    if kind=='bistable':return [e['src'],e['reset']]
    if kind=='screw':return [e['src'],e['other']]
    return [e['src']] if 'src' in e else []
def control_inputs(m,key):
    law=m.bodies[key].get('law',{})
    sensors=[r[0] for r in law.get('checks',[])] if law.get('k') in ('slot','clutch') else []
    if law.get('k')=='clutch':sensors.append(law['switch'])
    return list(dict.fromkeys([*needs(m,key),*sensors]))
def teeth(g):
    if g[0]!='gear':raise ValueError('未找到声明的啮合轮')
    return g[1],g[2],g[4]
def directed_angle(v):
    return math.atan2(v[2],v[1])/D
def switch_integral(a,b,sw,threshold):
    f0=sw[:-1]-threshold;f1=sw[1:]-threshold
    fraction=(f0>=0).astype(float)
    crossing=(f0>=0)!=(f1>=0)
    fraction[crossing]=np.maximum(f0[crossing],f1[crossing])/np.abs(f1[crossing]-f0[crossing])
    return np.r_[0.,np.cumsum(np.diff(a)*(1-fraction)+np.diff(b)*fraction)]
def step_bistable(A,B,at,release,value):
    idx=np.arange(len(A))
    plus=np.maximum.accumulate(np.where(A>=at,idx,-1))
    minus=np.maximum.accumulate(np.where(B>=release,idx,-1))
    return np.where(plus>minus,value,0.)

class Coordinates(dict):
    """Scalar readings with the local matrices of non-axial joints."""
    def __init__(self):
        super().__init__()
        self.frames={}

class Track:
    """Local scalars stay unwrapped. Drive absence remains visible in bad."""
    def __init__(self,model,path,max_step=6.,override=None,limits=None,retain=None,windows=None):
        self.m=model;self.path=path
        self.limits=limits or {}
        self.retain=retain or {}
        for name,v in self.retain.items():
            if name not in model.bodies or not math.isfinite(v) or v==0:raise ValueError('单向止挡无效 '+str(name))
            if name in self.limits and not self.limits[name][0]<=v<=self.limits[name][1]:raise ValueError('止挡在限位以外 '+str(name))
        for name,(a,b) in self.limits.items():
            if name not in model.bodies or not math.isfinite(a) or not math.isfinite(b) or not a<=0.<=b:raise ValueError('限位无效 '+str(name))
        self.inputs,self.marks=sample(path,max_step)
        self.windows=windows or {}
        for name,rows in self.windows.items():
            if name not in model.bodies or not rows:raise ValueError('临时限位无效 '+str(name))
            for start,end,lo,hi in rows:
                if not (all(math.isfinite(z) for z in (start,end,lo,hi)) and
                        0<=start<end and lo<=0<=hi):raise ValueError('临时限位范围无效 '+str(name))
        if any(model.bodies[name].get('j')=='ss' for name in set(self.windows)|set(self.limits)|set(self.retain)):
            raise ValueError('双球铰请在转轴施加限位')
        self.count=len(self.inputs);self.z=np.zeros(self.count)
        self.masks={}
        self.passes=0
        for cycle in range(28):
            self.passes=cycle+1
            self.tested={}
            self.solve(model,override)
            changed={}
            for k,when in self.tested.items():
                law=model.bodies[k]['law']
                checks=law.get('checks',[])
                # A material slide lacking power can still prove that it is clear.
                # Unknown parts, broken geometry and feedback cycles cannot.
                def missing(x):
                    if x not in self.q or not model.by_body.get(x):return True
                    if x not in self.broken:return False
                    return not (law['k']=='slot' and x in self.resting
                                and model.base[x] not in self.broken)
                invalid=any(missing(x) for x,_,_ in checks)
                if law['k']=='clutch' and law['switch'] in self.broken:invalid=True
                valid=np.zeros(self.count,bool) if invalid else self.ok(checks)
                if np.any(when & (valid!=self.permission(k,law))):
                    changed[k]=valid
            if not changed:break
            self.masks.update(changed)
        else:
            for k in changed:self.fail(k,'止挡反馈没有稳定解')
            self.broken.update(changed)
    def permission(self,k,e):
        return self.masks.get(k,np.ones(self.count,bool))
    def solve(self,model,override):
        self.q=Coordinates();self.frames=self.q.frames
        self.bad=set(model.bad);self.issues=[];self.blocked={};self.inhibited=set()
        self.obstructed={};self.clamped={}
        self.refs={};self.drivers={};self.override=override or {}
        m=model
        # No answer-supplied callbacks or expression evaluator.
        state={};rev=defaultdict(list)
        # A clearance check is a position reading. It cannot drive the
        # indexer. A present unpowered slide can still occupy its rest seat.
        # A missing/invalid stop blocks indexing but leaves the stationary
        # carrier well defined for independent shafts rotating on it.
        resting=self.resting=set()
        for k,row in m.bodies.items():
            if k in self.override:
                self.q[k]=np.broadcast_to(self.override[k],self.z.shape).astype(float);continue
            e=row.get('law',{})
            pads=e.get('pads',[])
            if any(v not in m.parts or v in m.bad for v in pads):
                self.inhibited.add(k)
                self.blocked[k]=self.count
                self.issues.append(dict(id=k,message='止挡工作面缺失，禁止该滑块进给'))
            deps=needs(m,k) if e and k not in self.inhibited else []
            self.refs[k]=deps
            unknown=[x for x in deps if x not in m.bodies]
            if unknown:self.fail(k,'缺失上游 '+unknown[0])
            if any(m.bodies.get(x,{}).get('j')=='ss' for x in deps):
                self.fail(k,'双球铰杆体没有单轴标量输入')
            for p in law_parts(e) if e and k not in self.inhibited else []:
                if p not in m.parts:
                    self.fail(k,'缺少工作面 '+p)
                elif p in self.bad:self.fail(k,'工作面安装无效')
            if e.get('k')=='input':
                port=e['port']
                if port in self.drivers:
                    self.fail(self.drivers[port],'同一操作重复绑定');self.fail(k,'同一操作重复绑定')
                self.drivers[port]=k
            state[k]=set(x for x in deps if x in m.bodies and x not in self.override)
            for x in state[k]:rev[x].append(k)
        roots=[k for k in state if not state[k]]
        for k in roots:
            row=m.bodies[k];e=row.get('law')
            try:
                if row.get('j','fix')=='fix':
                    self.q[k]=self.z
                elif k in self.bad or k in self.inhibited:self.q[k]=self.z
                elif not e:
                    self.fail(k,'活动副无动力连接');self.q[k]=self.z
                    if m.by_body.get(k):resting.add(k)
                elif any(x in self.bad for x in self.refs[k]):
                    self.bad.add(k);self.q[k]=self.z
                    if m.by_body.get(k) and all(x in resting for x in self.refs[k] if x in self.bad):
                        resting.add(k)
                else:
                    with np.errstate(all='ignore'):
                        x=np.asarray(self.evaluate(k,e),float)
                    if x.shape!=self.z.shape or not np.isfinite(x).all() or np.max(abs(x))>1.e8:
                        raise ValueError('读数越界')
                    free=x
                    if k in self.limits:x=np.clip(x,*self.limits[k])
                    for start,end,lo,hi in self.windows.get(k,()):
                        active=(self.inputs[:,0]>=start)&(self.inputs[:,0]<end)
                        x=np.where(active,np.clip(x,lo,hi),x)
                    if k in self.retain:
                        v=self.retain[k];s=np.sign(v)
                        reached=np.maximum.accumulate(s*x>=abs(v)-1.e-8)
                        x=np.where(reached,s*np.maximum(s*x,abs(v)),x)
                    if x is not free:self.clamped[k]=abs(free-x)>1.e-8
                    self.q[k]=x
            except (ValueError,KeyError,IndexError,ZeroDivisionError,OverflowError) as ex:
                self.fail(k,str(ex)[:144]);self.q[k]=self.z
            for dependent in rev[k]:
                state[dependent].remove(k)
                if not state[dependent]:roots.append(dependent)
        for k in state.keys()-self.q.keys():
            self.fail(k,'未定的传动环');self.q[k]=self.z
        self.broken=set(self.bad)|self.inhibited
        for k in m.order:
            if m.base[k] in self.broken:self.broken.add(k)
    def fail(self,k,msg):
        self.bad.add(k)
        if len(self.issues)<300:
            row=dict(id=k,message=msg)
            if k in self.obstructed:row.update(code='closure_blocked',frame=self.obstructed[k])
            self.issues.append(row)
    def ok(self,checks):
        mask=np.ones(self.count,bool)
        for k,a,b in checks:
            mask&=(self.q[k]>=a-1.e-7)&(self.q[k]<=b+1.e-7)
        return mask
    def evaluate(self,k,e):
        m=self.m;q=self.q;law=e['k'];sign=e.get('sign',1)
        src=q[e['src']] if 'src' in e else None
        j=m.bodies[k]['j']
        if law=='input':
            p=e['port']
            if (p=='power')!=(j[0]=='r'):raise ValueError('输入单位不匹配')
            return sign*self.inputs[:,PORTS.index(p)]
        if law=='shaft':return src*sign
        if law=='gear':
            a,b=e['pinion'],e['wheel']
            n,w,l=teeth(m.parts[a]['g']);N,W,L=teeth(m.parts[b]['g'])
            if m.owner(b)!=k:raise ValueError('从动齿轮未装在被驱动轴')
            if j[0]!='r':raise ValueError('齿轮需要转动副')
            A=m.home[a];B=m.home[b];axis=A[:3,0]
            diff=B[:3,3]-A[:3,3];distance=np.linalg.norm(np.cross(diff,axis))
            if abs(w-W)>1.e-4 or abs(distance-.5*w*(n+N))>.45*w or abs(float(diff@axis))>=(l+L)*.5 or abs(axis@B[:3,0])<.999:
                raise ValueError('齿轮模数、轴距、朝向或齿宽不相合')
            f=q.get(e.get('frame'),self.z)
            return -(q[m.owner(a)]-f)*(n/N)*np.sign(axis@B[:3,0])
        if law=='mesh':return sign*src*e['fromRadius']/e['toRadius']
        if law=='lever':
            return sign*np.sign(src)*np.maximum(0.,np.abs(src)-e.get('slack',0))*e['load']/e['effort']
        if law=='cam':
            part=e['cam'];g=m.parts[part]['g']
            if g[0] not in ('cam','barrel'):raise ValueError('工作面不是凸轮')
            owner=m.owner(part)
            if m.bodies[owner].get('j')!='rx':raise ValueError('凸轮需要 X 旋转轴')
            r=directed_angle(m.pm[part][:3,1])
            start=e.get('side',180.)-180.-r
            if 'follower' in e:
                roller=e['follower']
                if m.owner(roller)!=k and k not in m.ancestors(roller):raise ValueError('滚子没有装在从动体上')
                rr=m.parts[roller]['g']
                if rr[0] not in ('tube','disc') or abs(rr[1]-g[4])>.35:raise ValueError('滚子与凸轮不配合')
                v=m.rest[owner][:3,:3].T@(m.home[roller][:3,3]-m.home[part][:3,3])
                if abs(nearest(directed_angle(v)-e.get('side',180.)))>1.5:raise ValueError('滚子不在工作方向上')
                if g[0]=='cam':
                    err=np.hypot(v[1],v[2])-g[1]-g[4]-float(drive_profile(g[-1],start))
                    if abs(err)>.75 or abs(v[0])>=(g[3]+rr[3])*.5:raise ValueError('滚子偏离凸轮工作面')
                else:
                    offset=sum([min(x[1] for x in g[-1]),max(x[1] for x in g[-1])])*.5
                    if abs(v[0]+offset-float(drive_profile(g[-1],start)))>.75 or not g[1]-g[4]-.1<np.hypot(v[1],v[2])<g[1]+rr[3]*.5:
                        raise ValueError('滚子偏离筒形槽')
            z=drive_profile(g[-1],start-q[owner])
            return sign*(z-z[0])
        if law=='screw':
            left=src-q[e['other']]
            # Integrate only the common subinterval on which every nut is
            # engaged. Cutting entire end samples caused accumulating lead error.
            lo=np.zeros(self.count-1);hi=lo+1
            for name,a,b in e.get('enable',[]):
                y=q[name][:-1];dy=np.diff(q[name]);moving=abs(dy)>1.e-12
                start=(a-y)/np.where(moving,dy,1.)
                end=(b-y)/np.where(moving,dy,1.)
                lo=np.maximum(lo,np.where(moving,np.minimum(start,end),0))
                hi=np.minimum(hi,np.where(moving,np.maximum(start,end),((y>=a)&(y<=b)).astype(float)))
            delta=np.diff(left)*e['lead']/360*np.maximum(hi-lo,0)
            if 'limit' in e:
                a,b=sorted([0,e['limit']]);path=np.zeros(self.count)
                for z,h in enumerate(delta):path[z+1]=min(b,max(a,path[z]+h))
                return path
            return np.r_[0.,np.cumsum(delta)]
        if law=='select':
            a=nearest(q[e['frame']]-e['angle'])
            return sign*np.where(abs(a)<=e.get('width',.3)+1.e-7,src,0.)
        if law=='gate':
            ok=self.ok(e['checks'])
            self.blocked[k]=int(np.sum(~ok&(abs(src)>1.e-7)))
            if 'flanks' in e:
                # A tapered land transmits only the mechanically supported
                # fraction of the input stroke during partial engagement.
                ratio=np.ones(self.count)
                for (z,low,high),dx in zip(e['checks'],e['flanks'],strict=True):
                    d=np.maximum(low-q[z],q[z]-high)
                    ratio=np.minimum(ratio,1.-smooth(d/dx))
                return ratio*src*sign
            return np.where(ok,src*sign,0.)
        if law=='overrun':
            a,b=e['slow'],e['fast']
            if len({a,b,k})!=3 or any(not m.bodies[z].get('j','fix').startswith('r') for z in (a,b,k)):
                raise ValueError('超越副需独立的三个转动副')
            if any(np.min(sign*np.diff(q[z])) < -1.e-7 for z in (a,b)):
                raise ValueError('超越副入口不可反转')
            # The engaged path remains positively coupled even at zero speed.
            # Only release of the selector allows the slower path to resume.
            from .linkage import cam_fraction
            f=cam_fraction(self,e['switch'],e['threshold'])
            if f is not None:
                return np.r_[0.,np.cumsum(np.diff(q[a])*(1.-f)+np.diff(q[b])*f)]
            return switch_integral(q[a],q[b],q[e['switch']],e['threshold'])
        if law=='shift':
            return switch_integral(q[e['slow']],q[e['fast']],q[e['switch']],e['threshold'])
        if law=='brake':
            switch=q[e['switch']]
            v=switch_integral(src,self.z,switch,e['threshold'])
            if 'teeth' in e:
                period=360./e['teeth']
                for start,end in transitions(switch>=e['threshold']):
                    if end==len(v):break
                    lag=abs(nearest(src[end]-v[end],period))
                    if lag>max(.5,abs(src[end]-src[end-1])+1.e-6):
                        self.blocked[k]=end
                        v[end:]=v[end-1];break
            return v
        if law=='bistable':
            if 'lane' in e:
                empty=initial(self.path,e['lane'])[1]==0
                A=src>=e['threshold'];B=q[e['reset']]>=e['release']
                A[0]|=empty
                return step_bistable(A,B,1,1,e['travel'])
            return step_bistable(src,q[e['reset']],e['threshold'],e['release'],e['travel'])
        if law=='detent':
            return step_bistable(src,-src,e['hi'],-e['lo'],e['travel'])
        if law in ('rocker','tie','planetary','reader','clutch','slotted','sliding','rssr','coupler'):
            from . import linkage
            if law in ('slotted','sliding'):return linkage.pin_slot(self,k,e)
            if law in ('rssr','coupler'):return linkage.spatial_link(self,k,e)
            if law in ('rocker','tie'):return linkage.link_motion(self,k,e)
            return getattr(linkage,law)(self,k,e)
        if law=='wrap':
            if j!='rx' or m.bodies[e['src']]['j']!='rx':
                raise ValueError('整圈离合须在旋转轴上')
            axis=m.rest[k][:3,0];shaft=m.rest[e['src']]
            if axis@shaft[:3,0]<.999 or np.linalg.norm(np.cross(shaft[:3,3]-m.rest[k][:3,3],axis))>.6:
                raise ValueError('整圈离合未同轴')
            if np.any(np.diff(src)>1.e-7) and np.any(np.diff(src)<-1.e-7):
                raise ValueError('整圈离合入口不能反转')
            turn=np.floor((abs(src)+1.e-7)/360.).astype(int)
            if turn[-1]>4096:raise ValueError('整圈离合转数过大')
            starts=np.searchsorted(turn,np.arange(turn[-1]+1))
            allowed=self.ok(e['checks'])[starts]
            offset=np.r_[0,np.cumsum(allowed[:-1])]*360.
            return np.sign(src)*(offset[turn]+allowed[turn]*np.maximum(0,abs(src)-360.*turn))
        if law=='rack':
            n,mod,w=teeth(m.parts[e['wheel']]['g'])
            if m.owner(e['wheel'])!=k or not j.startswith('r') or not m.bodies[e['src']]['j'].startswith('t'):
                raise ValueError('止回齿轮与齿条不符')
            return sign*src*360./(np.pi*n*mod)
        if law=='ratchet':
            valid=self.ok(e.get('enable',[]))
            dx=np.maximum(0.,np.diff(src,prepend=src[0]))*valid
            return sign*np.cumsum(dx)
        if law=='tail':
            left=initial(self.path,e['lane'])[0]-np.abs(src)*e['pitch']/360.
            return np.where(left<e['reserve']-1.e-6,e['travel'],0.)
        if law=='slot':return self.slot(k,e)
        if law=='free':
            if e['lo']>e['hi']:raise ValueError('空程界限反向')
            v=np.zeros_like(src)
            for i in range(1,len(v)):v[i]=min(src[i]-e['lo'],max(src[i]-e['hi'],v[i-1]))
            return v
        if law=='range':return np.clip(src,e['low'],e['high'])
        if law=='elbow':
            r=e['radius'];L=e['length']
            return e['sense']*(r*np.cos(src*D)+np.sqrt(L*L-(r*np.sin(src*D))**2)-L-r)
        if law=='rod':
            # Fixed centre distance from a turning crank to a translating yoke.
            root=e['src'];J=m.bodies[root].get('j','fix')
            if not (J.startswith('r') and j.startswith('t')):raise ValueError('连杆入口类型错误')
            if m.base[k]!=m.base[root]:raise ValueError('连杆须共用安装基准')
            A=m.motions(root,src)
            pin=posed(A,e['pin'])
            anchor=posed(m.local[k],e['anchor'])
            d=pin-anchor;u=m.local[k][:3,'xyz'.index(j[1])]
            t=d@u;v=t+e.get('branch',1)*np.sqrt(e['length']**2-np.sum(d*d,axis=1)+t*t)
            if abs(v[0])>.04:raise ValueError('连杆初装不闭合')
            return v
        raise ValueError('未支持的运动副')
    def slot(self,k,e):
        m=self.m;a=e['pin'];b=e['wheel'];g=m.parts[b]['g']
        if g[0]!='star' or m.owner(b)!=k:raise ValueError('槽轮安装错误')
        _,radius,bore,w,n,c,pin=g
        driver=m.owner(a);center=m.rest[driver][:3,3]
        diff=center-m.home[b][:3,3]
        axis=m.home[b][:3,0]
        t=math.pi/n;R=c*math.sin(t)
        if abs(np.linalg.norm(np.cross(diff,axis))-c)>.15 or abs(abs(axis@m.rest[driver][:3,0])-1)>.001:raise ValueError('槽轮轴距或轴向非法')
        point=m.home[a][:3,3]-center
        if abs(np.linalg.norm(np.cross(point,axis))-R)>.35 or abs((point+diff)@axis)>w:raise ValueError('销半径或端面未进入槽轮')
        beta=math.atan2(axis@np.cross(-diff,point),np.cross(axis,-diff)@np.cross(axis,point))/D
        delta=beta+self.q[driver]
        width=90-180/n
        u=np.floor((delta+180.)/360.)
        d=np.clip(delta-u*360.,-width,width)*D
        fraction=-np.arctan2(R*np.sin(d),c-R*np.cos(d))/D-u*360./n
        fraction-=fraction[0]
        if 'checks' in e:
            moving=np.abs(np.diff(fraction,prepend=fraction[0]))>1.e-8
            # Last sampled point can be outside the driving arc. In that case
            # the bolt may already be seating. Test the active flank itself.
            engaged=np.abs(nearest(delta))<=width+1.e-8
            self.tested[k]=moving&engaged
            denied=np.where(self.tested[k]&~self.permission(k,e))[0]
            if len(denied):
                i=denied[0];self.tested[k][i+1:]=False;self.blocked[k]=int(i)
                fraction[i:]=fraction[i-1];return fraction
        if 'trim' in e:
            pad,lo,hi,stroke,amount=e['trim']
            a=nearest(delta)
            factor=1.-smooth((a-lo)/(hi-lo))
            fraction+=amount*factor*np.clip(self.q[pad]/stroke,0,1)
        return fraction
    def world(self,frame,subset=None):return self.m.world(self.q,frame,subset)
    def state(self,i):
        return dict(index=int(i),inputs=self.inputs[i].tolist(),q={k:float(x[i]) for k,x in self.q.items() if self.m.bodies[k].get('j','fix')!='fix'},
                    detached=sorted(self.broken),blocked=self.blocked)
