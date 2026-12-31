"""Contact-based stock bookkeeping for the declared machining operations.

No station clock or reference answer is used to change a workpiece. All evidence
comes from the solved frames of the submitted assembly and the initial charges.
"""
import math
import numpy as np
from collections import defaultdict
from machine.model import posed,nearest,D,solid,matrix
from common import settings
from machine.motion import synchronized

NAMES=['余棒','定长','粗车','底孔','通孔','精车槽','外螺纹','横孔']
# Only the initial charge and the display use a prefix of this list.
# A blank can acquire its bore independently of its outside diameter.
FEATURES=('feed','rough','pilot','bore','finish','thread','cross')
REQUIRES={'feed':set(), 'rough':{'feed'}, 'pilot':{'feed'}, 'bore':{'pilot'},
          'finish':{'rough'}, 'thread':{'finish'}, 'cross':{'bore'}}
EVENTS={'feed':'送料到挡','rough':'粗车','pilot':'底孔','bore':'通孔','finish':'精车与切槽',
        'thread':'套丝并退出','cross':'横孔','both':'两端共持','cut':'切断',
        'back':'修背面','release':'松夹承接','eject':'顶出交接','grip':'夹盒握持',
        'withdraw':'提离托槽','flip':'竖直翻转','seat':'送入接收座','support':'座面承托',
        'unclamp':'松开夹盒','clear':'夹盒退离','delivered':'稳定交付','removed':'环境取件',
        'lost':'失托','early':'过早切断','blocked':'工件受阻','conflict':'占用冲突','detach':'解除共持',
        'seat_hit':'未清空座受碰'}

class ContactError(ValueError):
    """A measured incompatibility of an actual submitted face, not a solver fault."""
def rising(flag):
    return flag&~np.r_[False,flag[:-1]]
def velocity(a):
    return np.diff(a,prepend=a[0])
def maxnorm(x):
    return np.sqrt(np.sum(x*x,axis=-1))
def bearing(M):
    return np.arctan2(M[...,2,1],M[...,1,1])/D
def axisdist(points,axis):
    return maxnorm(points[:,1:]-axis[:,1:])
def one_of(mask):
    return np.flatnonzero(mask)


def edge_location(kind,width,x):
    if kind=='stop':return abs(x-72)<.3
    if kind=='rough':return (abs(x-52)<1.)&(width>38)
    if kind=='finish':return (abs(x-56)<1.)&(width>30)
    if kind=='groove':return (abs(x-31)<.42)&(abs(width-3)<.25)
    if kind=='cut':return (abs(x-10)<.25)&(abs(width-4)<.20)
    raise ValueError(kind)


def edge_radius(kind,r):
    if kind=='stop':return r<1.
    if kind=='rough':return abs(r-11)<.45
    if kind=='finish':return abs(r-9.5)<.40
    if kind=='groove':return abs(r-8)<.40
    if kind=='cut':return r<=6.
    raise ValueError(kind)


def tray_contact(plate,widths,axis,stock):
    """Measure a real top face in its axial, inward-normal and transverse frame."""
    axial,depth,breadth=widths
    normal=plate[:,:3,1]
    d=axis-plate[:,:3,3]
    height=np.sum(d*normal,axis=1)-depth/2
    lateral=np.sum(d*plate[:,:3,2],axis=1)
    span=abs(plate[:,0,0])*axial
    supported=((normal[:,2]>0)&(abs(height-stock['across']/math.sqrt(3))<.65)
               &(span>=.75*stock['length'])&(abs(lateral)<breadth/2-.5)
               &(abs(plate[:,0,0])>.999))
    return supported,plate[:,0,3]-span/2,plate[:,0,3]+span/2


class Product:
    """One carried stock ledger for each uniquely located initial bar."""
    def __init__(self,track,stock=None):
        self.t=track;self.m=m=track.m;self.cfg=cfg=(stock or settings()['stock'])
        self.n=N=track.count;self.issues=[];self.events=[];self.bars={};self.measures={}
        self.parts=defaultdict(list);self.faces={}
        self.zero=np.zeros(N)
        self.centre=np.array(cfg['centre'],float)
        self.pos=np.empty((N,3))
        self.trans={}
        for k,w in m.work.items():
            if k in m.bad:continue
            piece=w['part'];b=m.owner(piece)
            if piece in m.bad:continue
            try:
                T=self.pose(piece);tip=w.get('tip',[0,0,0])
                geom=self.shape(piece)
                bound=np.array(solid(geom).bounding_box())
                if np.any(tip<bound[:3]-.05) or np.any(tip>bound[3:]+.05):
                    raise ContactError('工具读数超出实体')
                pos=posed(T,tip)
                named=[m.owner(p) for p in [piece]+w.get('jaws',[])]
                allowed=not any(x in track.broken for x in named+[w.get('rotor','world')])
                axis=T[:,:3,0]
                face=dict(key=k,p=pos,rot=bearing(T),axis=axis,g=geom,ok=allowed,row=w,body=b)
                if 'rotor' in w:
                    face['spin']=track.q.get(w['rotor'],self.zero)
                    if w['rotor'] not in m.ancestors(piece):face['ok']=False
                if w['kind'] in ('grip','bar'):
                    if 'rotor' not in w:raise ContactError('夹头缺少转轴')
                    if np.any(np.abs(axis[:,0]-1.)>.001):raise ContactError('夹头局部 X 轴方向不符')
                    if w['kind']=='bar':
                        W=m.world(track.q,None,[w['rotor']])[w['rotor']]
                        if np.max(abs(W[...,0,3]))>.20 or np.max(maxnorm(W[...,1:3,3]-pos[:,1:]))>.3:
                            raise ContactError('送料基准应与棒料轴重合且在前端面')
                    face['jaw'],face['jaw_span']=self.aperture(face)
                self.parts[w['kind']].append(face)
                self.faces[k]=face
            except ContactError as ex:
                self.issues.append({'id':k,'message':str(ex)[:140]})
        # Malformed duplicate tool sets cannot be combined into one answer.
        if len(self.parts['grip'])>1:
            self.issues.append({'id':'grip','message':'只能声明一个对置夹头'})
        lanes=defaultdict(list)
        for f in self.parts['bar']:
            centre=f['p'][0]-self.centre
            a=math.atan2(centre[2],centre[1])/D
            i=int(np.argmin(abs(nearest(a-np.array(cfg['angles'])))))
            if (abs(nearest(a-cfg['angles'][i]))>3 or
                abs(np.hypot(*centre[1:])-cfg['radius'])>4 or abs(centre[0])>6):
                self.issues.append(dict(id=f['key'],message='料道偏离初始槽位或槽位重复'));continue
            lanes[i].append(f)
        for i,faces in sorted(lanes.items()):
            if len(faces)!=1:
                self.issues.append(dict(id='slot.'+str(i),message='同一初装槽位存在重复夹持面'))
                continue
            self.bar(faces[0],i)
        from .carry import transfer,verify
        transfer(self)
        verify(self)
        self.events.sort(key=lambda e:(e['at'],e['kind'] not in ('removed','unclamp'),e['slot'],e['piece']))
        cut_station={}
        for order,event in enumerate(self.events):
            key=event['slot'],event['piece']
            j=event['at'];bar=self.bars[key[0]]
            station=int(bar['station'][j])
            if event['kind']=='cut':cut_station[key]=station
            event.update(order=order,station=cut_station.get(key,station),
                         holder=str(bar['holder'][j]) if key in cut_station else 'bar')
        self.delivered=[e for e in self.events if e['kind']=='delivered']
        for i,bar in self.bars.items():
            count=np.zeros(N)
            for event in self.delivered:
                if event['slot']==i:count[event['at']]+=1
            bar['data'][:,10]=np.cumsum(count)
        self.trans.clear()
        track.work=self
    def emit(self,name,i,piece,j,**evidence):
        event=dict(kind=name,slot=int(i),at=int(j),piece=int(piece),
                   input=round(float(self.t.inputs[j,0]),6),**evidence)
        self.events.append(event)
        return event
    def shape(self,part):
        measured=getattr(self.m,'probe_frames',{}).get(part)
        return measured[1] if measured is not None else self.m.parts[part]['g']
    def pose(self,part):
        m=self.m
        if part in self.trans:return self.trans[part]
        b=m.owner(part)
        w=m.world(self.t.q,None,[b])
        pose=np.broadcast_to(m.place(part,w),(self.n,4,4))
        measured=getattr(m,'probe_frames',{}).get(part)
        if measured is not None:
            pose=pose.copy()
            pose[:,:3,:3]=pose[:,:3,:3]@measured[0]
        self.trans[part]=pose
        return pose
    def aperture(self,face):
        """Distance to the inscribed jaw planes, with hex-flat and spread checks."""
        w=face['row'];jaws=w.get('jaws',[])
        if len(jaws)<2:return self.zero+1000,self.zero+1000
        gap=[];ph=[];overlap=[];landing=[];centre=face['p']
        for k in jaws:
            g=self.shape(k);T=self.pose(k)
            if g[0]!='box' or min(g[1:])<2:raise ContactError('夹面应为有宽度的平面夹瓣')
            axis=T[:,:3,1];tang=T[:,:3,2]
            d=T[:,:3,3]-centre
            if np.max(abs(T[:,0,0]))<.99:raise ContactError('夹面轴向不一致')
            along=np.sum(d*axis,axis=1)
            gap.append(along-.5*g[2])
            offset=abs(np.sum(d*tang,axis=1))
            if np.max(offset)>.48*g[3]:raise ContactError('夹面不跨工作轴')
            ph.append(np.arctan2(axis[:,2],axis[:,1])/D)
            if w['kind']=='grip':
                # Only the unturned hexagonal land behind the groove can
                # be clamped at separation. Measure each jaw independently.
                end=self.cfg['front']+self.cfg['kerf']
                landing.append(np.minimum(T[:,0,3]+g[1]/2,29.5)-
                               np.maximum(T[:,0,3]-g[1]/2,end))
            # Measure the submitted pad inside the mouth. At pickup the
            # retained land must independently cover each pad by at least 7.5.
            lo=T[:,0,3]-g[1]/2
            hi=T[:,0,3]+g[1]/2
            if w['kind']=='grip':
                overlap.append(hi-np.maximum(lo,centre[:,0]))
            else:
                overlap.append(np.minimum(hi,centre[:,0])-np.maximum(lo,centre[:,0]-21))
        if landing:face['land']=np.min(landing,axis=0)
        ph=np.array(ph)
        if np.max(np.diff(np.r_[np.sort(ph[:,0]%360),np.min(ph[:,0]%360)+360]))>180.1:
            raise ContactError('夹瓣不能围持轴线')
        aligned=np.max(abs(nearest(ph-face['rot'][None,:]-30.,60.)),axis=0)<1.
        aperture=np.where(aligned& (np.ptp(gap,axis=0)<.18),np.mean(gap,axis=0),1000.)
        return aperture,np.min(overlap,axis=0)
    def one(self,kind):
        rows=self.parts[kind]
        return rows[0] if len(rows)==1 else None
    def bar(self,f,i):
        m=self.m;t=self.t;cfg=self.cfg;z=self.zero;n=self.n
        point=f['p'];w=f['row']
        spin=f.get('spin',z)
        dspin=velocity(spin)
        powered=f['ok'] & (np.abs(dspin)>1.e-5) & (np.abs(velocity(t.inputs[:,0]))>1.e-6)
        held=f['ok']&(abs(f['jaw']-cfg['across']*.5)<.26)&(f['jaw_span']>=7)
        free=(f['jaw']>cfg['across']*.5+.9)&(f['jaw']<19)
        feed=t.q.get(w.get('feed'),z)
        if w.get('feed') in t.broken or not m.by_body.get(w.get('feed')):feed=z
        delta=np.maximum(0,velocity(feed))*free
        active=powered&held
        def touch(kind,test):
            mask=np.zeros(n,bool)
            for v in self.parts[kind]:
                if not v['ok']:continue
                p=v['p'];x=p[:,0]-self.centre[0]
                dist=axisdist(p,point)
                mask|=test(v,dist,x)
            return mask
        def edge(kind):
            return touch('turn' if kind in ('rough','finish') else kind,
                         lambda v,r,x:(v['g'][0]=='box') & edge_location(kind,v['g'][1],x) & edge_radius(kind,r))
        stop,rough,finish,groove,cut=map(edge,('stop','rough','finish','groove','cut'))
        pilot=touch('drill',lambda v,d,x:(d<.32)&(x<37.4)&(v['g'][0]=='flute')&(abs(v['g'][1]-3.5)<.15))
        bore=touch('drill',lambda v,d,x:(d<.32)&(x<6.45)&(v['g'][0]=='flute')&(abs(v['g'][1]-6)<.15))
        cross=touch('cross',lambda v,d,x:(abs(x-28)<.4)&(d<4)&(np.abs(dspin)<1.e-5)&
                       (np.abs(velocity(v.get('spin',z)))>1.e-6)&(abs(v['axis'][:,0])<.01)&
                       (np.abs(nearest(np.arctan2(v['axis'][:,2],v['axis'][:,1])/D-f['rot']-30,60))<.65)&(v['g'][0]=='flute')&(v['g'][1]==2.5))
        die=self.one('thread')
        ok_d=(die is not None and die['ok'] and 'spin' in die and die['g'][0]=='tube'
              and edge_radius('finish',die['g'][2]) and abs(abs(die['row'].get('rate',0))-3.6)<.05)
        die_aligned=(axisdist(die['p'],point)<.32) if ok_d else (z>1)
        xd=die['p'][:,0] if ok_d else z
        rel=spin-die['spin'] if ok_d else z
        recv=self.one('grip')
        rx=recv['p'][:,0] if recv else z+1.e4
        at=axisdist(recv['p'],point) if recv else z+1.e4
        rpos=recv['p'] if recv else np.ones((n,3))*1.e4
        speed=velocity(recv.get('spin',z)) if recv else z
        sync=(abs(nearest(recv['rot']-f['rot'],60))<.75)&synchronized(t.inputs,recv['spin'],spin) if recv else (z>1)
        closes=((abs(recv['jaw']-13.)<.26)&(recv['jaw_span']>7.9)&recv['ok']) if recv else (z>1)
        opens=((recv['jaw']>=16.5)&(recv['jaw']<=20.)&recv['ok']) if recv else (z>1)
        first=cfg['front']+cfg['kerf'];last=first+cfg['length']
        ready=closes & (at<.55) & (recv['land']>=7.5) & sync & held if recv else z>1
        back=[(v['p'][:,0],axisdist(v['p'],rpos)) for v in self.parts['face'] if v['ok']]
        shelf=self.one('tray')
        tray=z>1;left=z;right=z
        if shelf and shelf['ok'] and shelf['g'][0]=='box':
            plate=self.pose(shelf['row']['part'])
            tray,left,right=tray_contact(plate,shelf['g'][1:],rpos,cfg)
        pick_x=0.
        ram=self.one('eject')
        tip=ram['p'][:,0] if ram and ram['ok'] else z+10000
        pushed=axisdist(ram['p'],rpos)<.3 if ram and ram['ok'] else (z>1)
        amount,stage=t.path['bars'][i]
        amount=float(amount);initial=amount
        x0=72. if stage>0 else 8.
        # The head obtains its serial before the first observable operation.
        # Separation advances only the head serial, never the delivery count.
        seq=0;carried=-1
        head=np.zeros(n,dtype=np.int32)
        azimuth=np.arctan2(point[:,2]-self.centre[2],point[:,1]-self.centre[1])/D
        distances=abs(nearest(azimuth[:,None]-np.asarray(cfg['angles'])))
        # Initial lanes keep their identity. A station exists only when the
        # material axis is aligned, not while indexing between two positions.
        station=np.where(distances.min(axis=1)<=3,distances.argmin(axis=1),-1).astype(np.int8)
        both=False;passed=False;at_stop=False
        taken=False;faced=False;released=False
        thread0=None;thread_full=None
        attached=False;offset=0.
        pose=np.broadcast_to(np.eye(4),(n,4,4)).copy()
        numbers=np.full(n,-1,dtype=np.int32)
        holders=np.full(n,'',dtype='<U12')
        angle=0.;phase=0.
        data=np.zeros((n,11))
        def event(name,serial=None,**why):
            self.emit(name,i,seq if serial is None else serial,j,**why)
        done=set(FEATURES[:stage])
        angles=defaultdict(float)
        cuts={'rough':rough,'pilot':pilot,'bore':bore,'finish':finish,'groove':groove}
        cutting=active & (rough | pilot | bore | finish | groove)
        def complete(name):
            nonlocal stage
            done.add(name)
            event(name)
            while stage<len(FEATURES) and FEATURES[stage] in done:stage+=1

        for j in range(n):
            if 'feed' not in done:
                advance=min(72.-x0,max(0.,float(delta[j])),amount) if stop[j] else 0.
                x0+=advance;amount-=advance
                if x0>=71.60 and stop[j]:at_stop=True
                if at_stop and held[j] and x0>=71.60:
                    complete('feed');at_stop=False
            elif cutting[j]:
                # A newly completed pilot cannot donate its last rotation to the bore.
                before=done.copy()
                for name,contact in cuts.items():
                    if not contact[j] or name in before:continue
                    if name!='groove' and not REQUIRES[name]<=before:continue
                    angles[name]+=abs(dspin[j])
                    if name in ('finish','groove'):
                        if 'finish' not in done and min(angles['finish'],angles['groove'])>=150.:
                            complete('finish')
                    elif angles[name]>=150.:complete(name)
            if 'thread' not in done and active[j] and die_aligned[j] and REQUIRES['thread']<=done:
                if xd[j]>=72.30:thread0=(rel[j],xd[j])
                if xd[j]<=52.75 and thread0 is not None and thread_full is None:
                    if abs((rel[j]-thread0[0])*.01-(thread0[1]-xd[j]))<.37:thread_full=(rel[j],xd[j])
                if xd[j]>=72.3 and thread_full is not None:
                    if abs((thread_full[0]-rel[j])*.01-(xd[j]-thread_full[1]))<.37:
                        complete('thread')
            if 'cross' not in done and held[j] and cross[j] and REQUIRES['cross']<=done:
                complete('cross')
            was=both
            both=bool(ready[j] and 'feed' in done and x0>=71.60)
            if both and not was:event('both')
            if was and not both:event('detach')
            if 'feed' in done and active[j] and cut[j]:
                # The blade can only part the drilled wall once the through
                # bore exists. An early full cut consumes an actual blank.
                ready_to_part=both and len(done)==len(FEATURES)
                if not ready_to_part and not passed:
                    event('early');passed=True
                if 'bore' in done:
                    if taken:
                        event('conflict',carried,resource='receiver')
                        taken=False
                    if ready_to_part and not passed:
                        event('cut')
                        carried=seq
                        taken=True;faced=False;released=False;attached=True
                        phase=nearest(f['rot'][j]-recv['rot'][j])
                        pick_x=rx[j];offset=0.
                    else:
                        event('lost',reason='early_parting')
                    seq+=1;stage=0;x0=8.;both=False;passed=False
                    done.clear();angles.clear();thread0=thread_full=None
            if taken:
                if attached:
                    if closes[j]:angle=recv['rot'][j]+phase
                    offset=rx[j]-pick_x
                    rear=first+offset
                    if (not faced and closes[j] and rear>last and abs(speed[j])>1.e-5 and
                            any(abs(x[j]-rear)<.65 and d[j]<6.25 for x,d in back)):
                        event('back',carried);faced=True
                    if not closes[j]:
                        if tray[j] and last-.5<=rear and left[j]-.6<=rear<=right[j]+.6:
                            if opens[j]:event('release',carried);attached=False;released=True
                        else:
                            event('lost',carried,reason='no_tray');taken=False
                ejected=False
                if released:
                    if pushed[j] and tray[j] and opens[j]:
                        offset=min(offset,tip[j]-last)
                    # The complete workpiece must leave the opposing mouth
                    # and be supported on the actual submitted tray.
                    rear=first+offset;front=last+offset
                    if (faced and tray[j] and opens[j] and pushed[j] and front<=rx[j]-.5
                            and rear>=last-.5 and min(front,right[j])-max(rear,left[j])>=.85*cfg['length']):
                        event('eject',carried);ejected=True
                    elif not tray[j] and taken:
                        event('lost',carried,reason='tray_retracted');taken=False;released=False
                if taken:
                    pose[j]=matrix([offset,*rpos[j,1:]],[angle,0,0])
                    holders[j]='receiver' if attached else 'tray'
                    numbers[j]=carried
            data[j]=[stage,x0,amount,both,attached and taken,taken,offset,faced and taken,released and taken,held[j],0]
            head[j]=seq
            if taken and ejected:taken=False;released=False
        self.bars[i]={'id':w['id'],'slot':i,'owner':f['body'],'rotor':w.get('rotor'),'data':data,'start':initial,'startStage':t.path['bars'][i][1],
                      'pose':pose,'piece':numbers,'holder':holders,'head':head,'station':station,
                      'hold':held,'free':free,'sync':sync,'grip':closes,'powered':powered,'gap':f['jaw'],'advance':feed,'tray':tray,
                      'radial':at,'rx':rx,'stop':stop,'cut':cut,'raw_closure':ready,'tip':tip}
    def summary(self,i=-1):
        if i<0:i+=self.n
        return dict(delivered=sum(e['at']<=i for e in self.delivered),loads=[dict(slot=b['slot'],remaining=round(float(b['data'][i,2]),4),
            stage=int(b['data'][i,0]),front=round(float(b['data'][i,1]),4),held=bool(b['data'][i,9]),both=bool(b['data'][i,3])) for b in self.bars.values()],
            events=[e for e in self.events if e['at']<=i],obstructions=[v for v in self.obstructions if v['at']<=i],issues=self.issues)
