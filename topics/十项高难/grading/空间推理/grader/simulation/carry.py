"""Rigid handoffs and sampled solid witnesses for actual cut pieces.

The billet's own frame is X=12..72. From acquisition onward it rides the
measured jaw frame. At release the seat becomes its parent. No target
machine poses, slot numbers, hidden times or reference trajectory are read.
"""
from collections import defaultdict
from dataclasses import dataclass
import math
import numpy as np
from machine.model import solid
from machine.motion import transitions

# (axial centre, inspected length, guaranteed outside radius)
BANDS=((18.5,10.,12.70),(36.25,6.,10.68),(46.,10.,9.23),(62.5,16.,7.92))
DWELL_DEG=40.
REMOVE_DEG=12.
CLEARANCE=28.
TOL=.30

@dataclass
class Surface:
    solid_id:str
    pose:np.ndarray
    xyz:np.ndarray
    normal:np.ndarray
    half:np.ndarray
    face_axis:int

    def supports(self,i,base):
        """Positive-area support of an annulus, never its empty centre."""
        if self.normal[i,2]<.9995:return False
        # A flat bottom must remain under the centre and have actual overlap
        # with three non-collinear parts of the ring surrounding the bore.
        a=self.pose[i,:3,:3]
        local=(base-self.xyz[i])@a
        if abs(local[self.face_axis])>TOL:return False
        sides=[k for k in range(3) if k!=self.face_axis]
        if any(abs(local[k])>self.half[k]-.2 for k in sides):return False
        trial=local+_RIM@a
        inside=(abs(trial[:,sides])<=self.half[sides]-.1).all(axis=1)
        # At least two opposed pairs, with a non-zero separation of directions.
        return int((inside[:8]&inside[8:]).sum())>=2

_ANGLE=np.arange(16)*math.pi/8
_RIM=np.c_[8*np.cos(_ANGLE),8*np.sin(_ANGLE),np.zeros(16)]

def surface(prod,kind):
    f=prod.one(kind)
    if f is None or not f['ok'] or f['g'][0]!='box':return None
    half=np.asarray(f['g'][1:],float)*.5
    tip=np.asarray(f['row']['tip'],float)
    if np.any(half<=.05) or not np.all(np.isfinite(tip)):return None
    axis=int(np.argmax(abs(tip)/half))
    if abs(abs(tip[axis])-half[axis])>.05:return None
    if min(half[k]-abs(tip[k]) for k in range(3) if k!=axis)<.5:return None
    part=f['row']['part']
    T=prod.pose(part)
    return Surface(part,T,f['p'],np.sign(tip[axis])*T[:,:3,axis],half,axis)

def invalid(prod,slot,piece,frame,reason,kind='lost',**extra):
    """Truncate only this physical object's later chain, including its output."""
    p=prod.bars[slot]
    names={'grip','withdraw','flip','seat','support','unclamp','clear','delivered','removed',
           'back','release','eject','lost','conflict','blocked','seat_hit'}
    prod.events[:]=[e for e in prod.events if not (
        e['slot']==slot and e['piece']==piece and e['at']>=frame and e['kind'] in names)]
    ids=(p['piece']==piece)&(np.arange(prod.n)>=frame)
    p['data'][ids,4:6]=0.
    p['data'][ids,7:9]=0.
    p['piece'][ids]=-1
    p['holder'][ids]=''
    return prod.emit(kind,slot,piece,frame,reason=reason,**extra)

def _side(face,j,pose):
    """Measured jaw land centre and inward normal in the carried frame."""
    p=(face.xyz[j]-pose[:3,3])@pose[:3,:3]
    r=np.linalg.norm(p[1:])
    n=face.normal[j]@pose[:3,:3]
    # A radial face must meet the turned land (X=32.5..40, R=11).
    return 32.5<=p[0]<=40. and float(p[1:]@n[1:])<-.998*r and abs(n[0])<.02,r

def _abut(stop,j,pose):
    if stop is None:return False
    p=(stop.xyz[j]-pose[:3,3])@pose[:3,:3]
    return (abs(p[0]-12.)<=TOL and 6.2<np.linalg.norm(p[1:])<12.9 and
            float(stop.normal[j]@pose[:3,0])>.9995)

def _write(bar,j,piece,T,holder):
    bar['pose'][j]=T
    bar['piece'][j]=piece
    bar['holder'][j]=holder
    bar['data'][j,4:9]=(0,1,T[0,3],1,float(holder=='tray'))

def _face_pair(left,right,j,pose):
    a,ra=_side(left,j,pose)
    b,rb=_side(right,j,pose)
    opposed=left.normal[j]@right.normal[j]<-.9995
    return a and b and opposed and abs(ra-11)<=TOL and abs(rb-11)<=TOL

def transfer(prod):
    left,right,stop,seat=(surface(prod,k) for k in ('left','right','endstop','seat'))
    jaws=None
    if left is not None and right is not None and left.solid_id!=right.solid_id:
        jaws=left.pose.copy()
        jaws[:,:3,3]=(left.xyz+right.xyz)*.5
    cuts=defaultdict(list)
    for e in prod.events:
        if e['kind']=='cut':cuts[e['slot']].append(e['at'])
    limits={ (s,a):b for s,frames in cuts.items() for a,b in zip(frames,frames[1:]+[prod.n]) }
    for e in sorted((v for v in prod.events if v['kind']=='eject'),key=lambda v:(v['at'],v['slot'])):
        slot=e['slot'];frame=e['at'];piece=e['piece']
        first=next(i for i in reversed(cuts[slot]) if i<=frame)
        _follow(prod,slot,piece,frame,limits[slot,first],left,right,stop,seat,jaws)

def _ownership(prod):
    """Half-open occupancy intervals. Apply exits before simultaneous claims.

    Reservation of a seat starts on entry. Supporting contact, which may come
    later in the stroke, is still required before the holder can release.
    """
    rows=defaultdict(list)
    for e in prod.events:
        rows[e['at']].append((e['kind'],(e['slot'],e['piece'])))
    occupancy={}
    ends={'unclamp':'grip','removed':'support'}
    starts={'grip':'grip','seat':'support','support':'support'}
    failed=set()
    for frame,batch in sorted(rows.items()):
        claims=defaultdict(set)
        for k,key in batch:
            if key in failed:continue
            if k in ends and occupancy.get(ends[k])==key:
                occupancy.pop(ends[k])
            elif k in ('lost','blocked','conflict'):
                failed.add(key)
            elif k in starts:
                claims[starts[k]].add(key)
        occupancy={r:o for r,o in occupancy.items() if o not in failed}
        for resource in ('grip','support'):
            who=claims[resource]-failed
            incumbent=occupancy.get(resource)
            if len(who)==1 and incumbent is None:
                occupancy[resource]=next(iter(who))
                continue
            for key in sorted(who-{incumbent}):
                invalid(prod,*key,frame,'occupied','conflict',resource=resource,
                        incumbent=incumbent,contenders=sorted(who))
                failed.add(key)
        occupancy={r:o for r,o in occupancy.items() if o not in failed}
    prod.occupancy=occupancy

def _follow(prod,slot,piece,start,end,left,right,stop,seat,jaws):
    bar=prod.bars[slot];inputs=prod.t.inputs[:,0]
    pose=bar['pose'][start].copy()
    grip=None;withdraw=False;vertical=False;arrived=False;support=False
    top=-math.inf
    open_at=None;clear=None;delivered=None
    def emit(kind,j,**evidence):
        prod.emit(kind,slot,piece,j,**evidence)
    def fail(j,why):
        invalid(prod,slot,piece,j,why)
    for j in range(start,end):
        if grip is None:
            # The pusher completes any small travel left after the blank has
            # cleared the receiver mouth. The clamp may not teleport it.
            pose[0,3]=min(pose[0,3],bar['tip'][j]-72.)
            if not bar['tray'][j]:
                fail(j,'tray_before_grip');return
            _write(bar,j,piece,pose,'tray')
            if jaws is None or not _face_pair(left,right,j,pose) or not _abut(stop,j,pose):continue
            grip=j
            bind=np.linalg.inv(jaws[j])@pose
            emit('grip',j,contacts=[left.solid_id,right.solid_id,stop.solid_id],
                 local_pose=bind[:3].tolist())
        if not support:
            next_pose=jaws[j]@bind
            # The lever must move continuously. Permit normal lift speeds
            # between samples but reject instantaneous changes at either bind.
            dp=max(0.,float(inputs[j]-inputs[max(0,j-1)]))
            d=next_pose[:3,3]-pose[:3,3]
            angle=math.degrees(math.acos(float(np.clip((np.sum(next_pose[:3,:3]*pose[:3,:3])-1)*.5,-1,1))))
            if np.linalg.norm(d)>TOL+6*dp or angle>1.+1.5*dp:
                fail(j,'discontinuous_pose');return
            pose=next_pose
            if not _face_pair(left,right,j,pose) or not _abut(stop,j,pose):
                fail(j,'lost_clamp');return
            axis=pose[:3,0];base=pose[:3,3]+12*axis
            if not withdraw and not bar['tray'][j] and np.linalg.norm(jaws[j,:3,3]-jaws[grip,:3,3])>33:
                withdraw=True;emit('withdraw',j)
            # The same end can descend while the arm finishes rotating. Measure
            # its approach from withdrawal, not just the last fraction of a turn.
            over_seat=seat is not None and np.linalg.norm((base-seat.xyz[j])[:2])<13.
            if withdraw and over_seat:
                top=max(top,base[2])
            if withdraw and not vertical and axis[2]>.99995:
                vertical=True;emit('flip',j)
            if vertical and axis[2]>.99995:
                if (not arrived and top-base[2]>1. and over_seat
                        and abs(float(base[2]-seat.xyz[j,2]))<1.):
                    arrived=True;emit('seat',j)
                # Crossing the contact tolerance while still descending is
                # not support. Bind at the first measured axial dwell. This
                # also avoids freezing a transient gap on finer time grids.
                if (arrived and j+1<end and seat.supports(j,base) and
                        abs(jaws[j+1,2]@bind@[12.,0.,0.,1.]-base[2])<=1.e-8):
                    support=True
                    seated_at=j
                    rest=np.linalg.inv(seat.pose[j])@pose
                    emit('support',j,surface=seat.solid_id,local_pose=rest[:3].tolist())
            _write(bar,j,piece,pose,'clamp')
            if not support:continue
        # A fixed seat is a valid support. From first contact to release the
        # blank must satisfy BOTH constraints. It cannot follow departing jaws.
        seated=seat.pose[j]@rest
        base=seated[:3,3]+12*seated[:3,0]
        if seated[2,0]<.99995 or not seat.supports(j,base):
            fail(j,'lost_seat');return
        if np.linalg.norm(seated[:3,3]-pose[:3,3])>TOL:
            fail(j,'moving_seat');return
        _write(bar,j,piece,seated,'seat' if open_at is not None else 'clamp+seat')
        if open_at is None:
            if not _abut(stop,j,seated):
                fail(j,'stop_before_release');return
            a,ra=_side(left,j,seated);b,rb=_side(right,j,seated)
            clamped=jaws[j]@bind
            if (not a or not b or min(ra,rb)<11.-TOL
                    or not seat.supports(j,clamped[:3,3]+12*clamped[:3,0])
                    or np.linalg.norm(jaws[j,:3,3]-jaws[seated_at,:3,3])>TOL):
                fail(j,'incompatible_support');return
            if min(ra,rb)>11.+TOL:
                open_at=j;bar['holder'][j]='seat';emit('unclamp',j)
            continue
        distance=np.linalg.norm((jaws[j,:3,3]-base)[:2])
        if clear is None:
            if distance>=CLEARANCE:
                clear=j;emit('clear',j)
            continue
        if distance<CLEARANCE and delivered is None:
            fail(j,'reentered_seat');return
        if delivered is None and inputs[j]-inputs[clear]>=DWELL_DEG-1e-8:
            delivered=j;emit('delivered',j)
        delay=float(prod.t.path.get('removal_delay_deg',0.))
        if delivered is not None and inputs[j]-inputs[delivered]>=REMOVE_DEG+delay-1e-8:
            emit('removed',j)
            bar['data'][j,5]=0.
            bar['holder'][j]=''
            bar['piece'][j]=-1
            return

def _obstacles(m):
    keys=list(m.parts)
    ids=['world']+m.order
    index={k:i for i,k in enumerate(ids)}
    owner=np.asarray([index[m.owner(k)] for k in keys])
    geom=[m.parts[k]['g'] for k in keys]
    solids=[solid(g) for g in geom]
    P=np.array([m.pm[k] for k in keys])
    bounds=np.array([s.bounding_box() for s in solids])
    mid=.5*(bounds[:,3:]+bounds[:,:3]);half=.5*(bounds[:,3:]-bounds[:,:3])
    # A coarse bounding sphere cheap enough for every original assembly
    # part, including unlabelled obstructions and fixtures outside the lathe.
    centres=P[:,:3,3]+np.einsum('ijk,ik->ij',P[:,:3,:3],mid)
    expanded=(np.linalg.norm(half,axis=1)+34.)**2
    return keys,ids,owner,solids,P,mid,half,centres,expanded

def _witness(prod,cache,bar,samples):
    keys,ids,owner,solids,P,mid,half,centres,expanded=cache
    for offset in range(0,len(samples),64):
        frames=np.asarray(samples[offset:offset+64])
        world=prod.t.world(frames)
        rows=np.stack([np.broadcast_to(world[k],(len(frames),4,4)) for k in ids],axis=1)
        for i,row in zip(frames,rows):
            pose=bar['pose'][i]
            centre=pose[:3,3]+42*pose[:3,0]
            delta=row[owner,:3,3]+np.einsum('ijk,ik->ij',row[owner,:3,:3],centres)-centre
            ids_in=np.flatnonzero(np.einsum('ij,ij->i',delta,delta)<=expanded)
            if not len(ids_in):continue
            T=row[owner[ids_in]]@P[ids_in]
            inverse=pose[:3,:3].T
            R=inverse@T[:,:3,:3]
            d=(T[:,:3,3]-pose[:3,3])@inverse.T
            ax=np.abs(R[:,0,:]);radial=np.sqrt(np.clip(1.-ax*ax,0.,1.))
            disp=np.einsum('ijk,ij->ik',R,d)+mid[ids_in]
            for x,length,out in BANDS:
                inside=np.all(abs(disp-R[:,0,:]*x)<half[ids_in]+.5*length*ax+out*radial-.001,axis=1)
                for j in np.flatnonzero(inside):
                    k=ids_in[j]
                    # Coaxial hollow sleeve: the fixed radial clearance
                    # certifies that this entire band lies inside its bore.
                    g=prod.m.parts[keys[k]]['g']
                    if (g[0]=='tube' and abs(R[j,0,0])>.999999999 and
                            g[2]>math.hypot(d[j,1],d[j,2])+out+.1):continue
                    transform=np.c_[R[j],d[j]-[x,0,0]]
                    obstacle=solids[k].transform(np.ascontiguousarray(transform))
                    contact=solid(['tube',out,6.28,length])^obstacle
                    if contact.status().name!='NoError':
                        raise RuntimeError('工件交接几何求交未完成 '+keys[k])
                    volume=contact.volume()
                    if not math.isfinite(volume):raise RuntimeError('工件交接几何求交非有限值')
                    if volume>.06:return int(i),keys[k],round(float(volume),6)
    return None

def verify(prod):
    """Check movement and changes of support, retaining the first obstruction.

    These witness bands certify actual overlap, not a complete proof of
    clearance over the unknown lands between the sampled frames.
    """
    cache=None
    for slot,bar in sorted(prod.bars.items()):
        for first,last in transitions(bar['data'][:,5]>.5):
            steps=[first]
            piece=int(bar['piece'][first])
            for i in range(first+1,last):
                prev=steps[-1];a=bar['pose'][i];b=bar['pose'][prev]
                distance=np.linalg.norm((a[:3,3]-b[:3,3])+42*(a[:3,0]-b[:3,0]))
                if (i-prev>=12 or distance>=6. or a[:3,0]@b[:3,0]<.997
                        or bar['holder'][i]!=bar['holder'][prev]):steps.append(i)
            if steps[-1]!=last-1:steps.append(last-1)
            if cache is None:cache=_obstacles(prod.m)
            hit=_witness(prod,cache,bar,steps)
            if hit:
                frame,part,volume=hit
                # A delayed environment pickup leaves an already accepted
                # object in its seat, even when the next clamp runs into it.
                if any(e['kind']=='delivered' and e['slot']==slot and e['piece']==piece
                       and e['at']<frame for e in prod.events):
                    prod.emit('seat_hit',slot,piece,frame,part=part,intersection_mm3=volume)
                else:
                    invalid(prod,slot,piece,frame,'solid_intersection','blocked',
                            part=part,intersection_mm3=volume)
    _ownership(prod)
    prod.obstructions=sorted((e for e in prod.events if e['kind'] in ('blocked','seat_hit')),
                             key=lambda e:(e['at'],e['slot']))

