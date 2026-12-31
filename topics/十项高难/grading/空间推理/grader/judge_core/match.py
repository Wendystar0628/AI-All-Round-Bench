"""One frozen, name-independent correspondence for the whole attempt."""
from collections import Counter,defaultdict
from copy import copy
from functools import lru_cache
import itertools,math
import numpy as np
from scipy.optimize import linear_sum_assignment
from scipy.spatial.distance import cdist
from machine.model import canonical,solid,nearest,matrix
from machine.motion import law_parts,control_inputs,teeth,directed_angle
from machine.shapes import drive_profile
from judge_core.curves import quality,linear,linears
from judge_core import handling
from simulation.material import edge_location,edge_radius

def norm(a):return float(np.linalg.norm(a))
def clamp(x):return min(1.,max(0.,float(x)))
def dotangle(v,u,sign=False):
    x=v@u
    return math.degrees(math.acos(np.clip(x if sign else abs(x),-1,1)))
def axis(m,k):
    b=m.bodies[k]
    return m.rest[k][:3,0 if b['j']=='ss' else 'xyz'.index(b['j'][1])]
def joint(m,k):
    return m.bodies[k].get('j','fix') if k in m.bodies else 'fix'
def active(m,k):
    return canonical(m,next((x for x in m.chain(k) if joint(m,x)!='fix'),'world'))
def inputs(m,k):
    return {canonical(m,x) for x in control_inputs(m,k)}-{canonical(m,k)}
def host(m,k):return active(m,m.owner(k))
def parent(m,k):return active(m,m.base[k])


def pair_contact(track,u):
    """Check submitted surfaces at both ends of each moving step. No new replay."""
    m=track.m
    e=m.bodies[u].get('law',{})
    kind=e.get('k')
    if kind not in ('gear','cam','rssr','coupler'):return None
    if u in track.broken or (kind=='cam' and 'follower' not in e):return 0.
    if kind in ('rssr','coupler'):
        # spatial_link already checks both balls, branch, rod and closure on
        # every step. It writes frames only after all these checks succeed.
        rod=m.owner(e['link'])
        return float(rod not in track.broken and rod in track.frames)
    moving=np.flatnonzero(abs(np.diff(track.q[u]))>1.e-8)
    if not moving.size:return 0.
    frames=np.union1d(moving,moving+1)
    a,b=(e['pinion'],e['wheel']) if kind=='gear' else (e['cam'],e['follower'])
    g,h=m.parts[a]['g'],m.parts[b]['g']
    W=track.world(frames,[a,b])
    A,B=m.place(a,W),m.place(b,W)
    d=B[...,:3,3]-A[...,:3,3]
    if kind=='gear':
        n,w,l=teeth(g);N,_,L=teeth(h)
        axis=A[...,:3,0]
        axial=abs(np.sum(d*axis,axis=-1))
        distance=np.linalg.norm(np.cross(d,axis),axis=-1)
        aligned=abs(np.sum(axis*B[...,:3,0],axis=-1))>=.999
        return float(np.all(aligned & (axial<(l+L)*.5) & (abs(distance-.5*w*(n+N))<=.45*w)))
    owner=m.owner(a)
    base=W[m.base[owner]]@m.local[owner]
    # Resolve the actual roller centre in the unturned shaft frame. A
    # displaced or inclined mounting cannot borrow the initial contact.
    x,y,z=np.einsum('...ij,...i->...j',base[...,:3,:3],d).T
    radius=np.hypot(y,z)
    side=e.get('side',180.)
    direction=abs(nearest(np.degrees(np.arctan2(z,y))-side))<=1.5
    start=side-180.-directed_angle(m.pm[a][:3,1])
    lift=drive_profile(g[-1],start-track.q[owner][frames])
    if g[0]=='cam':
        contact=(abs(radius-g[1]-g[4]-lift)<=.75) & (abs(x)<(g[3]+h[3])*.5)
    else:
        levels=[v for _,v in g[-1]]
        offset=.5*(min(levels)+max(levels))
        contact=(abs(x+offset-lift)<=.75) & (radius>g[1]-g[4]-.1) & (radius<g[1]+h[3]*.5)
    return float(np.all(direction & contact))


def role(m,include_contacts=True):
    v=defaultdict(set)
    if include_contacts:
        for row in m.work.values():
            v[row['part']].add(row['kind'])
            for p in row.get('jaws',[]):v[p].add('jaw')
    for x,b in m.bodies.items():
        if 'law' in b:
            e=b['law']
            for p in law_parts(e):v[p].add(e['k'])
    return {p:tuple(sorted(v[p])) for p in m.parts}

@lru_cache(maxsize=16000)
def metrics(s):
    b=np.array(s.bounding_box());dim=np.sort(b[3:]-b[:3])
    return s.volume(),s.surface_area(),dim
def typ(g):
    return g[0] if g[0]!='bored' else 'cut.'+typ(g[1])
def descriptor(m,k):
    g=m.parts[k]['g'];v,a,d=metrics(solid(g))
    return np.log(np.maximum(np.r_[d,v**(1/3),a**.5],.01))
def clean(x):
    if isinstance(x,list):return tuple(map(clean,x))
    if type(x) is float:return round(x,8)
    return x
def signature(m,k):
    g=m.parts[k]['g']
    if g[0]=='box':return ('box',*sorted(g[1:]))
    if g[0] in ('cam','barrel'):return (g[0],*g[1:5],round(max(y for x,y in g[-1])-min(y for x,y in g[-1]),5))
    return clean(g)
def position(m,k):return m.home[k][:3,3]
def same_columns(x,y):
    table={}
    def use(u):
        if u not in table:table[u]=len(table)
        return table[u]
    return np.equal.outer([use(k) for k in x],[use(k) for k in y])

def feature_axes(m,k):
    """Describe a symmetric solid by its real unoriented edges, not its paint or local axes."""
    g=m.parts[k]['g']
    R=m.home[k][:3,:3]
    if g[0]=='ball':return np.zeros(3),np.zeros(3)
    if g[0] not in ('box','tube'):return R[:,0],R[:,1]
    def positive(v):
        v=v.round(10)
        return v if v[np.argmax(abs(v))]>=0 else -v
    if g[0]=='tube':return positive(R[:,0]),np.zeros(3)
    edges=sorted(((size,tuple(positive(R[:,i]))) for i,size in enumerate(g[1:])),reverse=True)
    return np.array(edges[0][1]),np.array(edges[1][1])


def affinities(ref,ans):
    """Compare solids without allocating any to a reference assembly."""
    def prepared(m):
        # Private probes affect importance, never correspondence on either side.
        roles=role(m,include_contacts=False)
        rr={}
        for k in m.parts:
            sub=host(m,k)
            d=descriptor(m,k)
            rr[k]=(position(m,k),d,typ(m.parts[k]['g']),signature(m,k),roles[k],
                   joint(m,sub)[0],*feature_axes(m,k))
        ids=sorted(rr,key=lambda k:(rr[k][2],*rr[k][0],*rr[k][1],str(rr[k][3]),rr[k][4],rr[k][5],*rr[k][6],*rr[k][7]))
        pos,dim,typ0,key,roles0,j,u,side=zip(*(rr[k] for k in ids))
        return ids,np.array(pos),np.array(dim),typ0,key,roles0,j,np.array(u),np.array(side)
    if not ref.parts or not ans.parts:return [],[],np.empty((0,0))
    left,a,d,t,k,r,j,u,axis1=prepared(ref)
    right,b,e,v,h,s,z,w,axis2=prepared(ans)
    scores=np.empty((len(left),len(right)),dtype=np.float32)
    for i in range(0,len(left),192):
        I=slice(i,i+192)
        p=cdist(a[I],b)
        shape=cdist(d[I],e)
        benefit=1.25/(1+(p/11.)**2)+.55/(1+(p/175.)**2)+.90/(1+(shape/.32)**2)
        same=same_columns(k[I],h)
        kind=same_columns(t[I],v)
        benefit+=.69*same+.31*kind
        benefit+=.12*same_columns(r[I],s)+.07*same_columns(j[I],z)+.08*abs(u[I]@w.T)
        benefit+=.04*(axis1[I]@axis2.T+1.)
        # Only an in-place copy can identify a parked solid by appearance.
        # It cannot supply a joint, a contact or evidence of motion.
        src=np.asarray(j[I])[:,None];dst=np.asarray(z)[None,:]
        # Keep law operands on working features, never on decorative spacers.
        # An unconnected feature of the right type remains measurable (e.g.
        # an actual gear whose mesh was bypassed).
        required=np.array(list(map(bool,r[I])))[:,None]
        used=np.array(list(map(bool,s)))
        compatible=(src==dst)&np.where(required,used|kind,~used)
        compatible|=(dst=='f')&same&(p==0)
        nearby=(p<80)|((p<220)&(shape<.8))
        scores[I]=np.where(compatible & nearby,benefit,0.)
    return left,right,scores


def assignment(ref,ans,bodies,table,terminals):
    """Allocate once, with the installation constraint inside the optimization."""
    left,right,scores=table
    if not left:return {}
    installed=[bodies.get(host(ref,p)) for p in left]
    owners=[host(ans,v) for v in right]
    scores[~same_columns(installed,owners)&(np.asarray(owners)!='world')]=0.
    # A measured terminal belongs to a single role. An alternative mechanism
    # can perform the work without supplying a missing reference joint.
    bound={}
    def reserve(p,v):
        i=left.index(p);j=right.index(v)
        scores[i,:]=0.
        scores[:,j]=0.
        if installed[i]==owners[j]:bound[p]=v
    for key,(v,_,_) in terminals.items():reserve(ref.work[key]['part'],v)
    # On a jaw slide the innermost plane spanning the spindle is the
    # working pad. A closer match to a small backing block cannot take it.
    by_owner=defaultdict(list)
    for u,v in zip(owners,right):by_owner[u].append(v)
    for w in ref.work.values():
        if 'jaws' not in w or w['rotor'] not in bodies:continue
        rotor=bodies[w['rotor']]
        for p in w['jaws']:
            pads=[]
            for v in by_owner[bodies.get(host(ref,p))]:
                if ans.parts[v]['g'][0]!='box' or rotor not in ans.ancestors(v):continue
                P,g=probe_frame(ref,ans,p,v)
                if g[1]<7 or min(g[2:])<2:continue
                T=ans.home[v]
                d=T[:3,3]-ans.rest[rotor][:3,3]
                x,y,z=(T[:3,:3]@P).T
                if abs(x[0])<.99 or abs(d@z)>.48*g[3]:continue
                pads.append((d@y-g[2]/2,-g[1],v))
            if pads:reserve(p,min(pads,key=lambda a:a[:2])[2])
    i,j=linear_sum_assignment(scores,maximize=True)
    return bound | {left[v]:right[w] for v,w in zip(i,j) if scores[v,w]>.80}

def cam_match(g,h,angle):
    # The cut angle of the unmounted blank may be different. Compare the
    # periodic profile both at its best registration and in the actual pose.
    t=np.arange(0.,360.,2.)
    x=drive_profile(g[-1],t);y=drive_profile(h[-1],t)
    a=np.fft.irfft(np.fft.rfft(x)*np.conj(np.fft.rfft(y)),len(x))
    shift=int(np.argmax(a))
    err=float(np.mean(abs(x-np.roll(y,shift)))+.2*np.max(abs(x-np.roll(y,shift))))
    mistake=abs(x-drive_profile(h[-1],t-angle))
    installed=float(np.mean(mistake)+.2*mistake.max())
    # The FFT shift is quantised. An exact non-integral re-zeroing is
    # itself a valid registration, even on a short, steep return flank.
    err=min(err,installed)
    dims=float(max(abs(float(v)-float(w)) for v,w in zip(g[1:5],h[1:5])))
    return .65*linear(err,(.5,6.))+.35*linear(dims,(.5,4.)),quality(installed,(.65,7.))
def rotation_quality(g,h,T):
    # Axis and tooth/flat/slot phase. Round carriers permit arbitrary roll.
    tilt=math.degrees(math.acos(min(1.,abs(T[0,0]))))
    aim=quality(tilt,(1.,9.))
    angle=math.degrees(math.atan2(T[2,1],T[1,1]))
    k=g[0]
    if k=='ball':return None,1.
    if k in ('cam','barrel') and h[0]==k:
        a,b=cam_match(g,h,angle)
        return a,aim*b
    if k=='box' and h[0]=='box':
        diff=abs(T)@np.array(h[1:])-np.array(g[1:])
        return None,quality(norm(diff),(.8,7.))
    if k=='tube':return None,aim
    if k in ('cone','flute') and h[0]==k:
        # Preserve the cutting direction. The conical surface has no
        # meridian; the two flutes of a drill are half a turn apart.
        directed=quality(math.degrees(math.acos(np.clip(T[0,0],-1.,1.))),(1.,9.))
        return None,directed*(1. if k=='cone' else quality(nearest(angle,180.),(.65,9.)))
    if k in ('poly','star','disc','gear','sector','link','annulus'):
        n=g[1] if k in ('gear','poly','annulus') else g[4] if k in ('star','disc') else 1
        if k=='gear' and len(g)>5 and g[5]:n=math.gcd(n,g[5])
        if k in ('sector','link'):angle=nearest(angle)
        phase=float(abs(nearest(angle,360./n)))
        return None,aim*quality(phase,(min(2.,48/n),min(14.,170/n)))
    return None,quality(math.degrees(math.acos(np.clip((np.trace(T)-1.)*.5,-1.,1.))),(.65,9.))
def form(g,h,profile=None):
    if profile is not None:return profile
    if g==h:return 1.
    if g[0]==h[0]=='box':
        a=np.sort(g[1:]);b=np.sort(h[1:])
        return float(np.mean(linears(a-b,(.5,4.))))
    x=solid(g);y=solid(h)
    vx,ax,dx=metrics(x);vy,ay,dy=metrics(y)
    outline=float(np.mean(linears(dx-dy,(.75,6.))))
    area=linear(math.log(ax/ay),(.04,.32))
    mass=linear(math.log(vx/vy),(.05,.42))
    envelope=.44*outline+.26*area+.30*mass
    if typ(g)!=typ(h):return .53*envelope
    if g[0] in ('ball','tube','disc','gear','annulus','cone','poly','star','link','sector','flute'):
        dim=float(np.mean(linears(np.subtract(g[1:],h[1:]),(.4,3.5)))) if len(g)==len(h) else 0.
        if g[0] in ('gear','annulus'):
            dim*=.32+.68*linear(g[1]-h[1],(0,1.5))*linear(g[2]-h[2],(.03,.23))
        if g[0]=='tube':dim=.55*dim+.45*linear(g[2]-h[2],(.4,2.))
        return clamp(.42*envelope+.58*dim)
    if g[0]=='bored' and h[0]=='bored':
        def holes(a):return sorted([list(map(float,p))+list(map(float,r)) for p,r,_ in a[2]])
        a,b=holes(g),holes(h)
        q=0 if len(a)!=len(b) else float(np.mean(linears(np.subtract(a,b),(.75,4.))))
        return clamp(.67*envelope+.33*q)
    return clamp(envelope)

def importance(m,k,roles):
    g=m.parts[k]['g'];v,a,d=metrics(solid(g))
    feature={'cam':3.2,'barrel':3.2,'gear':2.8,'annulus':3.4,'link':2.5,'star':4.,'bored':2.,'flute':2.2,'disc':1.85}
    # Repeated washers must not collectively eclipse the bed and bearing
    # blocks. The fractional power keeps small working surfaces competitive.
    size=1.+min(20.,(v/440.)**.32)
    return float(size*feature.get(g[0],1.)*(1.85 if roles[k] else 1.))


class Assembly:
    """Material carried by one actual degree of freedom, in its installed pose."""

    def __init__(self,m,k,parts):
        self.parts=parts
        self.axis=axis(m,k)
        self.parent=parent(m,k)
        self.geom=[m.parts[p]['g'] for p in parts]
        bodies=[solid(g) for g in self.geom]
        frames=np.array([m.home[p] for p in parts])
        rotation=frames[:,:3,:3]
        bounds=np.array([s.bounding_box() for s in bodies])
        half=(bounds[:,3:]-bounds[:,:3])*.5
        centres=frames[:,:3,3]+np.einsum('ijk,ik->ij',rotation,(bounds[:,:3]+bounds[:,3:])*.5)
        radius=np.einsum('ijk,ik->ij',abs(rotation),half)
        self.size=(centres+radius).max(axis=0)-(centres-radius).min(axis=0)
        volumes=np.array([s.volume() for s in bodies])
        self.volume=volumes.sum()
        self.profile=typ(self.geom[int(volumes.argmax())])
        self.centre=np.average(centres,axis=0,weights=volumes)
        self.point=m.rest[k][:3,3]
        # A translation's local origin may be chosen freely; a rotor's axis
        # is a line, so only perpendicular distances to that line are physical.
        rot=joint(m,k)[0]=='r'
        delta=frames[:,:3,3]-(self.point if rot else self.centre)
        self.radial=np.linalg.norm(np.cross(delta,self.axis),axis=1)
        self.along=(centres-self.centre)@self.axis
        self.width=2.*np.einsum('ij,ij->i',half,abs(self.axis@rotation))
        self.offsets=centres-self.centre

    def axis_at(self,point):
        return self.point+self.axis*((point-self.point)@self.axis)


def carrier_scores(ref,ans,left,right,fine):
    """Find plausible neighbours in a fixed world frame, without phase or name hints.

    Mutually similar solids can identify a partial shaft. A coherent assembly
    of differently constructed nearby solids can also identify one.
    Each alternative still needs the right joint type, axis, scale and region.
    """
    def describe(model,items):
        keys,groups=zip(*items)
        centres=np.array([a.centre for a in groups])
        axes=np.array([a.axis for a in groups])
        size=np.array([a.size for a in groups])
        dimensions=np.log(np.maximum(.01,np.sort(size,axis=1)))
        scale=np.log([a.volume for a in groups])/3.
        shape=[a.profile for a in groups]
        mounting=[joint(model,a.parent)[0] for a in groups]
        law=[model.bodies[k]['law']['k'] for k in keys]
        return centres,axes,size,dimensions,scale,shape,mounting,law

    p,u,span,d,v,h,m,k=describe(ref,left)
    q,w,_,e,b,j,n,l=describe(ans,right)
    separation=cdist(p,q)
    alignment=np.abs(u@w.T)
    # Compare rotor lines near the reference material. Arbitrary choices of
    # axial origins, including far along the same line, have no effect.
    radial=np.zeros_like(separation)
    if joint(ref,left[0][0])[0]=='r':
        points=np.array([a.axis_at(a.centre) for _,a in right])
        for i,(_,a) in enumerate(left):
            delta=a.axis_at(a.centre)-points
            radial[i]=np.linalg.norm(np.cross(delta,w),axis=1)
    # Scale the locality window to the subassembly, capped to avoid
    # identifying small repetitive features elsewhere on the machine.
    size=np.minimum(np.linalg.norm(span,axis=1)[:,None],320.)
    location=separation/(45.+.24*size)
    offset=radial/(24.+.10*size)
    form=cdist(d,e)
    bulk=np.abs(v[:,None]-b)
    compatible=(alignment>=math.cos(math.radians(35))) & (offset<2.5)
    nearby=(location<2.5) & (form<2.5) & (bulk<1.6)
    # A substantial matching subset can identify an incomplete assembly
    # even when deleting a large feature has moved its material centre.
    valid=compatible & (nearby | (fine>=.16))
    shape=.45/(1.+(form/1.25)**2)+.25/(1.+(bulk/.8)**2)+.10*same_columns(h,j)
    context=.10*same_columns(m,n)+.10*same_columns(k,l)
    rough=(shape+context)*alignment**2/(1.+location**2+offset**2)
    # A weak isolated resemblance may remain unmatched. This objective
    # selects hypotheses only, never a weight or multiplier on the score.
    evidence=np.maximum(.7*rough+.3*fine,.8*fine)
    return np.where(valid,np.maximum(evidence-.10,0.),0.)


_BOX_FRAMES=np.array([P for order in itertools.permutations(range(3))
                      for signs in itertools.product((-1,1),repeat=3)
                      for P in [np.eye(3)[:,order]*signs] if np.linalg.det(P)>0])


def probe_frame(ref,m,p,v):
    """Choose a measuring face on the submitted solid, leaving all motion data intact."""
    g=m.parts[v]['g']
    R=ref.home[p][:3,:3];A=m.home[v][:3,:3]
    if g[0]=='box':
        # Exactly 24 proper changes of axes preserve a cuboid with its
        # widths permuted. Ties use the physical frame, never file order.
        candidates=A@_BOX_FRAMES
        scores=(candidates*R).sum(axis=(1,2))
        i=max(np.flatnonzero(scores>=scores.max()-1.e-10),
              key=lambda j:tuple(candidates[j].round(10).flat))
        P=_BOX_FRAMES[i]
        return P,['box',*(abs(P.T)@g[1:]).tolist()]
    if g[0]=='tube':
        # The cylinder has no marked meridian. Measure the actual spindle's
        # phase. Flipping a sleeve or rotating its local frame cannot move a jaw.
        x=A[:,0].copy()
        if R[:,0]@x<0:x=-x
        carrier=m.rest[host(m,v)][:3,:3]
        y=carrier[:,1]-x*(x@carrier[:,1])
        if norm(y)<1.e-8:y=carrier[:,2]-x*(x@carrier[:,2])
        y/=norm(y)
        return A.T@np.column_stack((x,y,np.cross(x,y))),g
    return np.eye(3),g


def assemblies(model,carriers):
    # Include rigid subframes in the same physical degree of freedom.
    def key(p):
        return (*position(model,p),str(model.parts[p]['g']),*model.home[p][:3,:3].flat)
    return {k:Assembly(model,k,sorted(parts,key=key))
            for k,parts in carriers.items() if k!='world' and parts}


def stock_frames(ref,owned,ans,submitted):
    """Register a whole set of slides on equivalent flats of the hexagonal stock.

    Only the measuring frames change. Never rotate a submitted face, an individual
    slide, the spindle phase or a trajectory. Use the same 60° period as aperture.
    """
    slides=[a.centre for k,a in submitted.items()
            if joint(ans,k)[0]=='t' and joint(ans,a.parent)[0]=='r']
    if not slides:return ref
    result=copy(ref)
    result.rest=ref.rest.copy()
    result.home=ref.home.copy()
    for w in ref.work.values():
        if not w.get('jaws'):continue
        mount=ref.rest[w['rotor']]
        centres=np.array([position(ref,p) for p in w['jaws']])
        # Only estimate the orientation here. The installation still has to
        # match, and the actual jaws must all descend from the same rotor.
        def distance(T):
            targets=centres@T[:3,:3].T+T[:3,3]
            return round(cdist(targets,slides).min(axis=1).sum(),8)
        local=np.linalg.inv(mount)
        T=min((mount@matrix(r=[a,0,0])@local for a in range(0,360,60)),key=distance)
        for p in w['jaws']:
            k=host(ref,p)
            result.rest[k]=T@ref.rest[k]
            for v in owned[k]:result.home[v]=T@ref.home[v]
    return result


def similarity(R,M,k,v):
    g=R.parts[k]['g'];h=M.parts[v]['g']
    error=norm(position(R,k)-position(M,v))
    T=R.home[k][:3,:3].T@M.home[v][:3,:3]
    cam,angle=rotation_quality(g,h,T)
    return form(g,h,cam),angle,error


def tool_rotor(m,p):
    return next((b for b in m.ancestors(p) if joint(m,b)[0]=='r'
                 and abs(axis(m,b)@m.home[p][:3,0])>.999),None)


def cutting_faces(track,ref,moving):
    """Find moving edges by their working side and channel, independent of station order."""
    from common import settings
    m=track.m
    stock=settings()['stock']
    theta=np.deg2rad(stock['angles'])
    centres=stock['centre'][1:]+stock['radius']*np.column_stack((np.cos(theta),np.sin(theta)))
    world=track.world(None)
    winners={}

    def offer(role,p,P,score):
        g=m.parts[p]['g']
        if g[0]=='box':g=['box',*(abs(P.T)@g[1:]).tolist()]
        key=(score,*m.home[p][:3,3],*g[1:],*(m.home[p][:3,:3]@P).flat)
        if role not in winners or key<winners[role][0]:
            winners[role]=key,(p,P,g)

    for p in moving:
        g=m.parts[p]['g']
        if g[0] not in ('tube','flute','box') or any(b in track.broken for b in m.ancestors(p)):continue
        A=m.home[p][:3,:3]
        if g[0]=='tube' and (not edge_radius('finish',g[2]) or abs(A[0,0])<.999
                or m.bodies[host(m,p)].get('law',{}).get('k')!='screw' or not tool_rotor(m,p)):continue
        T=m.place(p,world)
        if T.ndim!=3:continue
        if g[0] in ('tube','flute'):
            sign=np.sign(A[0,0]) if g[0]=='tube' else 1
            tip=T[:,:3,3]-T[:,:3,0]*(sign*g[-1]/2)
            r=cdist(tip[:,1:],centres).min(axis=1)
            if g[0]=='tube':
                offer('thread',p,handling.frame(0,sign,1,1),-int(((r<.32)&(tip[:,0]<=52.75)).sum()))
            elif abs(A[0,0])<.01 and tool_rotor(m,p):
                offer('cross',p,np.eye(3),(abs(g[1]-2.5),r.min()))
            elif A[0,0]>.999:
                for radius in (3.5,6.):
                    if abs(g[1]-radius)<.15:
                        offer(('drill',radius),p,np.eye(3),(r.min(),tip[:,0].min()))
            continue
        i=int(np.argmax(abs(A[0])))
        if abs(A[0,i])<.999:continue
        sign=np.sign(A[0,i])
        width=g[1+i]
        # The stop faces the axial end. Blades face the stock axis.
        for role in ('stop','rough','finish','groove','cut'):
            x=T[:,0,3]-(width/2 if role=='stop' else 0.)
            near=edge_location(role,width,x)
            if not near.any():continue
            B=T[near]
            sides=[(i,sign)] if role=='stop' else [(j,d) for j in range(3) if j!=i for d in (-1,1)]
            for j,d in sides:
                tip=B[:,1:3,3]-B[:,1:3,j]*(d*g[1+j]/2)
                dist=cdist(tip,centres)
                lane=dist.argmin(axis=1)
                hit=edge_radius(role,dist.min(axis=1))
                if role!='stop':
                    hit&=np.sum((tip-centres[lane])*B[:,1:3,j],axis=1)*d>=0
                if hit.any():
                    P=handling.frame(i,sign,(i+1)%3,1) if role=='stop' else handling.frame(i,sign,j,d)
                    offer(role,p,P,-int(hit.sum()))

    result={}
    for k,w in ref.work.items():
        role=w['kind']
        p=w['part']
        if role=='turn':
            role=next(name for name in ('rough','finish')
                      if edge_location(name,ref.parts[p]['g'][1],ref.home[p][0,3]))
        if role=='drill':role=('drill',ref.parts[p]['g'][1])
        if role in winners:result[k]=winners[role][1]
    return result


class Mapping:
    def __init__(self,ref,ans,meta):
        self.ans=M=copy(ans) if ans is ref else ans;self.meta=meta
        self.owned=defaultdict(list)
        for p in ref.parts:self.owned[host(ref,p)].append(p)
        submitted=defaultdict(list)
        for p in M.parts:
            if p not in M.bad:submitted[host(M,p)].append(p)
        self.ans_assemblies=assemblies(M,submitted)
        self.ref=R=stock_frames(ref,self.owned,M,self.ans_assemblies)
        self.ref_assemblies=assemblies(R,self.owned)
        self.roles=role(R)
        self.movers=[k for k in R.bodies if joint(R,k)!='fix' and canonical(R,k)==k]
        self.weight={p:importance(R,p,self.roles) for p in R.parts}
        table=affinities(R,M)
        self.identify(table)
        self.normal=None
        receiver=next((w for w in R.work.values() if w['kind']=='grip'),None)
        terminals={}
        if self.ans_assemblies and R.work:
            from common import route
            from machine.motion import Track
            self.normal=Track(M,route('run'))
            moving={p for a in self.ans_assemblies.values() for p in a.parts}
            terminals=cutting_faces(self.normal,R,moving)
            if receiver and receiver['rotor'] in self.bodies:
                downstream=handling.discover(self.normal,self.bodies[receiver['rotor']],moving)
                terminals.update({k:downstream[w['kind']] for k,w in R.work.items() if w['kind'] in downstream})
        self.parts=assignment(R,M,self.bodies,table,terminals)
        self.seats={};self.angle={};self.form={};self.error={}
        for k,r in R.parts.items():
            v=self.parts.get(k)
            if v is None:
                self.form[k]=self.seats[k]=self.angle[k]=0.;self.error[k]=None;continue
            self.form[k],self.angle[k],self.error[k]=similarity(R,M,k,v)
            extent=metrics(solid(r['g']))[2][-1]
            self.seats[k]=quality(self.error[k],(1.+min(1.6,.004*extent),8.+.035*extent))
        self.measure()
        self.portage()
        self.contacts(terminals if receiver else None)
    def contact_part(self,p,*,fixed=False):
        """Check a carrier-bound surface. Only a seat may be fixed."""
        r,m=self.ref,self.ans
        v=self.parts.get(p)
        if v is None or v in m.bad:return None
        b=host(r,p)
        u=self.bodies.get(b)
        if (not u or (u=='world' and not fixed) or u in m.bad or host(m,v)!=u
                or not self.joint_fit[b] or self.seats[p]<.1):return None
        g,h=r.parts[p]['g'],m.parts[v]['g']
        if h[0]!=g[0] or h[0] not in ('box','tube'):return None
        # Reject gross substitutions, e.g. a long shaft in place of its lip.
        # Ordinary dimensional errors are measured continuously by work_fit.
        if h[0]=='tube' and bool(g[2])!=bool(h[2]):return None
        pose,measure=probe_frame(r,m,p,v)
        if h[0]=='tube' and any(y<.5*x or y>2*x for x,y in zip(g[1:],measure[1:])):return None
        m.probe_frames[v]=(pose,measure)
        return v
    def contacts(self,terminals):
        """Freeze the submitted working surfaces for all operating paths.

        The reference selects the feature and the side to inspect. Positions, lengths,
        jaw planes and lead are measured on the submitted assembly only. No geometry,
        motion or missing neighbouring features are inferred from the reference.
        """
        r,m=self.ref,self.ans
        self.work={};m.work={};m.probe_frames={}
        # A downstream station is defined relative to a real receiving mouth.
        # A nearby shaft with no receiving jaws is not an ejector.
        for key,w in sorted(r.work.items(),key=lambda row:row[1]['kind'] in handling.KINDS):
            p=w['part']
            if w['kind'] in ('bar','grip') or (terminals is None and w['kind']=='seat'):
                v=self.contact_part(p,fixed=w['kind']=='seat')
                if v is None:continue
            else:
                if not terminals or key not in terminals:continue
                if w['kind'] in handling.KINDS and not any(x['kind']=='grip' for x in m.work.values()):continue
                v,P,g=terminals[key]
                m.probe_frames[v]=(P,g)
            _,g=m.probe_frames[v]
            half=np.array(g[1:] if g[0]=='box' else [g[-1],0,0],float)*.5
            side=np.sign(w.get('tip',[0,0,0]))
            # A separate namespace prevents a submitted identifier from shadowing a probe.
            probe='@'+key
            row=dict(id=probe,kind=w['kind'],part=v,tip=(half*side).tolist())
            if 'rotor' in w:
                if w['kind'] in ('cross','thread'):
                    rotor=tool_rotor(m,v)
                else:
                    rotor=next((b for b in m.ancestors(v) if canonical(m,b)==self.bodies.get(w['rotor'])),None)
                if not rotor or rotor in m.bad or joint(m,rotor)[0]!='r':continue
                row['rotor']=rotor
            if 'jaws' in w:
                jaws=[self.contact_part(z) for z in w['jaws']]
                row['jaws']=[q for q in jaws if q and rotor in m.ancestors(q)]
                # No receiving contact exists with a single jaw. Do not let it
                # invalidate the independent material history of every carrier.
                if w['kind']=='grip' and len(row['jaws'])<2:continue
            if 'feed' in w:
                feed=self.bodies.get(w['feed'])
                if (feed and feed not in m.bad and self.joint_fit[w['feed']]
                        and parent(m,feed)==parent(m,rotor) and m.by_body.get(feed)):
                    row['feed']=feed
            if 'rate' in w:
                screw=m.bodies[host(m,v)].get('law',{})
                if screw.get('k')=='screw':row['rate']=screw['lead']
            m.work[probe]=row
            self.work[key]=probe
    def identify(self,table):
        R,M=self.ref,self.ans
        self.bodies={'world':'world'};self.sign={'world':1}
        # Only the declared external interfaces carry identity. Fixed
        # decoration may match for appearance but cannot supply a motion.
        ports={b['law']['port']:u for u,b in M.bodies.items()
               if b.get('law',{}).get('k')=='input' and u not in M.bad}
        for k in self.movers:
            law=R.bodies[k]['law']
            if law['k']!='input':continue
            u=ports.get(law['port'])
            if u and joint(R,k)[0]==joint(M,u)[0]:
                self.bodies[k]=u
                self.sign[k]=1 if axis(R,k)@axis(M,u)>=0 else -1

        def candidates(model,assemblies,mode):
            def key(pair):
                k,a=pair
                return (*a.centre,*a.axis,*a.size,a.volume,a.profile,model.bodies[k]['law']['k'])
            return sorted(((k,a) for k,a in assemblies.items()
                           if joint(model,k)[0]==mode and k not in model.bad
                           and model.bodies[k].get('law',{}).get('k') not in (None,'input')),key=key)
        # Mutual nearest neighbours are evidence for partial assemblies, never
        # assignments. A sleeve cannot vote for every shaft in a repeated set.
        reference,submitted,scores=table
        support={}
        if reference:
            best=scores.argmax(axis=0)
            for i,j in enumerate(scores.argmax(axis=1)):
                if best[j]!=i or scores[i,j]<=.80:continue
                p,v=reference[i],submitted[j]
                if host(R,p)=='world':continue
                shape,_,error=similarity(R,M,p,v)
                support[p]=host(M,v),shape*quality(error,(3.,52.))
        blocks=[]
        for mode in ('r','t','s'):
            left=candidates(R,self.ref_assemblies,mode)
            right=candidates(M,self.ans_assemblies,mode)
            if not left or not right:continue
            index={u:j for j,(u,_) in enumerate(right)}
            fine=np.zeros((len(left),len(right)))
            for i,(_,a) in enumerate(left):
                total=math.fsum(self.weight[p] for p in a.parts)
                for p in a.parts:
                    if p not in support:continue
                    u,value=support[p]
                    j=index.get(u)
                    if j is None:continue
                    fine[i,j]+=self.weight[p]/total*value
            scores=carrier_scores(R,M,left,right,fine)
            blocks.append((left,right,scores))
        # Choose plausible carriers first, then break spatial ambiguities by
        # the independently matched moving mount and its supported children.
        # A moving payload on an axis does not carry its bearings or slides.
        anchors=dict(self.bodies)
        for left,right,scores in blocks:
            for i,j in zip(*linear_sum_assignment(scores,maximize=True)):
                if scores[i,j]>0:anchors[left[i][0]]=right[j][0]
        children=defaultdict(list)
        for k,v in anchors.items():
            if k in self.ref_assemblies and v in self.ans_assemblies:
                children[self.ref_assemblies[k].parent].append(self.ans_assemblies[v].parent)
        for left,right,scores in blocks:
            index={u:j for j,(u,_) in enumerate(right)}
            for i,(k,a) in enumerate(left):
                if a.parent!='world' and a.parent in anchors:
                    mounted=anchors[a.parent]
                    for j in np.flatnonzero(scores[i]>0):
                        if right[j][1].parent==mounted:scores[i,j]+=.12
                below=children[k]
                for u,count in Counter(below).items():
                    j=index.get(u)
                    if j is not None and scores[i,j]>0:scores[i,j]+=.12*count/len(below)
            rows,cols=linear_sum_assignment(scores,maximize=True)
            for i,j in zip(rows,cols):
                if scores[i,j]<=0:continue
                k,u=left[i][0],right[j][0]
                self.bodies[k]=u
                self.sign[k]=1 if axis(R,k)@axis(M,u)>=0 else -1
        self.reverse={b:k for k,b in self.bodies.items()}
    def measure(self):
        R,M=self.ref,self.ans
        self.joint_fit={};self.present={}
        for k in self.movers:
            u=self.bodies.get(k);self.present[k]=0.;self.joint_fit[k]=0.
            if not u:continue
            parts=self.owned[k]
            weights=sum(self.weight[p] for p in parts)
            present=sum(self.weight[p]*self.form[p] for p in parts if p in self.parts and host(M,self.parts[p])==u)
            self.present[k]=clamp(present/weights) if weights else 0.
            if joint(R,k)[0]!=joint(M,u)[0] or u in M.bad:continue
            origin=R.rest[k][:3,3]
            if k in self.ref_assemblies:
                ref=self.ref_assemblies[k]
                origin=ref.axis_at(ref.centre)
            dx=M.rest[u][:3,3]-origin
            angle=dotangle(axis(M,u),axis(R,k))
            radius=norm(np.cross(dx,axis(M,u))) if joint(R,k)[0]=='r' else 0.
            self.joint_fit[k]=quality(angle,(.8,7.))*quality(radius,(.75,5.))
        self.present['world']=self.joint_fit['world']=1.
        self.edges={k:self.connection(k) for k in self.movers}
        self.edges['world']=1.
    def connection(self,k):
        R,M=self.ref,self.ans
        u=self.bodies.get(k)
        if not u:return 0.
        expected=R.bodies[k]['law'];actual=M.bodies[u].get('law')
        if not actual:return 0.
        if expected['k']=='input':
            return float(actual.get('k')=='input' and actual['port']==expected['port'] and
                         actual.get('sign',1)*self.sign[k]==expected.get('sign',1))
        exp=inputs(R,k);arr=inputs(M,u)
        good=len({self.bodies[v] for v in exp if v in self.bodies}&arr)
        links=good/max(len(exp),len(arr),1)
        parts=law_parts(expected)
        if parts:
            seen=set(law_parts(actual))
            fit=sum(self.form.get(p,0) for p in parts if self.parts.get(p) in seen)/len(parts)
            links=.63*links+.37*fit
        return clamp(links)
    def portage(self):
        """Only a genuinely supplied carrier and working features can witness motion."""
        R,M=self.ref,self.ans
        self.carrier={}
        for k in self.movers:
            u=self.bodies.get(k)
            if not u:self.carrier[k]=0.;continue
            par=parent(R,k)
            mount=float(self.bodies.get(par)==parent(M,u))
            # Partial-credit carried by the quantity of reconstructed material.
            self.carrier[k]=self.joint_fit[k]*(.56+.44*mount)*math.sqrt(self.present[k])
        self.carrier['world']=1.
    def work_fit(self,k):
        if k not in self.work:return 0.
        w=self.ref.work[k];h=self.ans.work[self.work[k]]
        P=self.ans.probe_frames[h['part']][0]
        tip=self.ref.home[w['part']][:3,:3]@w.get('tip',[0,0,0])-self.ans.home[h['part']][:3,:3]@P@h.get('tip',[0,0,0])
        p=w['part']
        ws=[self.form[p],quality(norm(tip),(.6,4.))]
        for v in ('feed','rotor'):
            if v in w:ws.append(float(v in h and self.bodies.get(w[v])==canonical(self.ans,h[v])))
        for jaw in w.get('jaws',[]):ws.append(self.form[jaw]*float(self.parts.get(jaw) in h.get('jaws',[])))
        if 'rate' in w:ws.append(quality(w['rate']-h.get('rate',0),(.01,.23)))
        return float(np.mean(ws))*self.seats[p]*self.attachment(p)
    def group(self,k):return self.meta[k]['group']
    def body_score(self,k):
        u=self.bodies.get(k)
        if not u:return 0.
        owned=self.owned[k]
        v=sum(self.weight[p]*self.seats[p]*self.angle[p] for p in owned if p in self.parts and host(self.ans,self.parts[p])==u)
        return clamp(v/sum(self.weight[p] for p in owned)) if owned else 0.
    def attachment(self,k):
        R,M=self.ref,self.ans
        v=self.parts.get(k)
        if not v or v in M.bad:return 0.
        b=host(R,k);z=host(M,v)
        intact=(self.bodies.get(b)==z)
        if b=='world':return float(intact)
        edge=.48*self.joint_fit[b]+.32*self.edges[b]+.20*float(self.bodies.get(parent(R,b))==parent(M,z) if z!='world' else False)
        return edge*intact
