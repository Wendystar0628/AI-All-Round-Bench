"""Assembly fit audit. Exact CSG on candidate pairs; intervals are separately tested."""
import math, sys, time, json, argparse
from pathlib import Path
from collections import defaultdict,Counter
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from common import *
import numpy as np, fcl
from machine.model import *
from machine.motion import Track
from common import route
from machine.shapes import solid

def bbpairs(lo,hi,dist=0):
    ids=np.argsort(lo[:,0])
    a,b=lo[ids],hi[ids]
    for i,(x,y) in enumerate(zip(a,b)):
        ub=np.searchsorted(a[:,0],y[0]+dist)
        if ub<=i+1:continue
        v=np.nonzero((b[i+1:ub,1]>x[1]-dist)&(a[i+1:ub,1]<y[1]+dist)&
                     (b[i+1:ub,2]>x[2]-dist)&(a[i+1:ub,2]<y[2]+dist))[0]
        if len(v):
            src=int(ids[i])
            for dst in ids[v+i+1].tolist():yield src,dst

def canon(k):
    import re
    return re.sub(r'\.[1-8](?=\.|$)','.#',k)
def inverse(M):
    R=M[:3,:3].T
    result=np.empty((3,4))
    result[:,:3]=R
    result[:,3]=-R@M[:3,3]
    return result

def parallel_cylinders(a,b,relative):
    # A near-parallel centre line can still exit its bore at the end of a
    # long shaft. Bound the lateral displacement in mm, not just the angle.
    if a[0]!='tube' or b[0]!='tube':return False
    return np.hypot(relative[1,0],relative[2,0])*max(a[3],b[3],a[1],b[1])<1.e-8
def build_bvh(solid):
    obj=fcl.BVHModel()
    mesh=solid.to_mesh64()
    vs,fs=mesh.vert_properties[:,:3],mesh.tri_verts
    obj.beginModel(len(fs),len(vs))
    obj.addSubModel(np.ascontiguousarray(vs),np.ascontiguousarray(fs,dtype=np.int32))
    obj.endModel()
    return obj

class Scan:
    def __init__(self,m,exclude_fixed=False,mask=None):
        self.m=m
        self.ids=list(m.parts);self.n=len(self.ids)
        self.shapes=[m.parts[k]['g'] for k in self.ids]
        self.ss=[solid(g) for g in self.shapes]
        self.vs=[s.volume() for s in self.ss]
        self.bs=[m.owner(k) for k in self.ids]
        self.cluster=[]
        for b in self.bs:
            self.cluster.append(next((x for x in m.chain(b) if m.bodies[x].get('j','fix')!='fix'),'world'))
        bounds=np.array([s.bounding_box() for s in self.ss])
        self.mid=(bounds[:,:3]+bounds[:,3:])*.5
        self.rad=(bounds[:,3:]-bounds[:,:3])*.5
        self.models={}
        self.samples={}
        self.cache=set();self.encounters={}
        self.fcl=[None]*self.n;self.request=fcl.CollisionRequest(num_max_contacts=1,enable_contact=False)
        self.stats=Counter();self.exclude=exclude_fixed;self.mask=mask
        self.probes=[i for i,p in enumerate(self.ids) if p in mask] if mask is not None else None
    def test(self,T,i,j):
        for x in (i,j):
            if self.fcl[x] is None:
                identity=id(self.ss[x])
                if identity not in self.models:
                    s=self.shapes[x]
                    self.models[identity]=fcl.Box(*s[1:]) if s[0]=='box' else build_bvh(self.ss[x])
                self.fcl[x]=fcl.CollisionObject(self.models[identity])
            self.fcl[x].setTransform(fcl.Transform(T[x,:3,:3],T[x,:3,3]))
        if fcl.collide(self.fcl[i],self.fcl[j],self.request,fcl.CollisionResult()):return True
        if self.shapes[i][0]==self.shapes[j][0]=='box':return False
        # Two disjoint triangle surfaces may bound nested volumes. Without
        # a surface crossing each connected shell is wholly inside or outside.
        # A single vertex per component suffices to request a solid check.
        for inner,outer in ((i,j),(j,i)):
            shape=self.ss[inner]
            if shape not in self.samples:
                self.samples[shape]=[s.to_mesh64().vert_properties[0,:3].copy()
                                     for s in shape.decompose() if s.num_vert()]
            mat=inverse(T[outer])@T[inner]
            for v in self.samples[shape]:
                p=mat[:,:3]@v+mat[:,3]
                if np.any(abs(p-self.mid[outer])>self.rad[outer]+1.e-7):continue
                end=self.mid[outer]+self.rad[outer]*[1.37,1.73,2.19]+1.
                hits=self.ss[outer].ray_cast(p,end)
                if sum(h.crossing for h in hits)!=0:
                    self.stats['containment']+=1
                    return True
        return False
    def frame(self,W,t,fast=False,budget=None):
        T=np.array([self.m.place(k,W) for k in self.ids])
        yield from self._posed(T,t,fast,budget)
    def frames(self,track,frames,fast=False,budget=None,*,sweep_boxes=False):
        """Pose each body once per block. A frame still tests every possible obstacle."""
        if track.m is not self.m:raise ValueError('净空工况与装配不一致')
        bodies=list(dict.fromkeys(self.bs))
        index={b:i for i,b in enumerate(bodies)}
        owner=np.asarray([index[b] for b in self.bs])
        local=np.array([self.m.pm[k] for k in self.ids])
        boxes=np.array([g[0]=='box' for g in self.shapes])
        inspect=[i for i in (self.probes or ()) if boxes[i]] if sweep_boxes else []
        previous=None
        for start in range(0,len(frames),32):
            block=np.asarray(frames[start:start+32],dtype=int)
            world=track.world(block)
            transforms=np.stack([np.broadcast_to(world.get(b,world['world']),(len(block),4,4))
                                 for b in bodies],axis=1)
            for f,poses in zip(block,transforms):
                T=poses[owner]@local
                bounds=self._bounds(T)
                if inspect:
                    if previous is not None and f==previous[0]+1:
                        yield from self._box_crossings(track,boxes,inspect,*previous,T,bounds)
                    previous=(int(f),T,bounds)
                yield from self._posed(T,int(f),fast,budget,bounds)
                if self.stats['exhausted']:
                    self.exhausted_frame=int(f)
                    return
    def _bounds(self,T):
        cen=(T[:,:3,:3]@self.mid[:,:,None])[:,:,0]+T[:,:3,3]
        rad=(abs(T[:,:3,:3])@self.rad[:,:,None])[:,:,0]
        return cen-rad,cen+rad
    def _box_crossings(self,track,boxes,inspect,t,A,start,B,end):
        """Only a translation between parallel cuboids with clear endpoints."""
        # Rotations can wrap through a full turn. Equal endpoint matrices
        # alone do not establish fixed directions along this interval.
        def translates(i):
            for k in self.m.chain(self.bs[i]):
                j=self.m.bodies[k].get('j','fix')
                if j=='ss' or (j[0]=='r' and track.q[k][t]!=track.q[k][t+1]):return False
            return True
        probes=[i for i in inspect if translates(i)]
        if not probes:return
        # Reuse endpoint bounds. Only pairs whose swept AABBs intersect
        # reach the three one-dimensional interval tests.
        x,y,z=np.ascontiguousarray(np.minimum(start[0],end[0]).T)
        X,Y,Z=np.ascontiguousarray(np.maximum(start[1],end[1]).T)
        hits=[]
        for i in probes:
            candidates=boxes&(x<X[i])&(X>x[i])&(y<Y[i])&(Y>y[i])&(z<Z[i])&(Z>z[i])
            basis=A[i,:3,:3].T
            for j in np.flatnonzero(candidates):
                if j<=i and self.ids[j] in self.mask:continue
                if self.exclude and self.cluster[i]==self.cluster[j]:continue
                if not translates(j):continue
                rotation=abs(basis@A[j,:3,:3])
                perm=rotation.round()
                if np.max(abs(rotation-perm))>1.e-10:continue
                a,b=self.rad[i],perm@self.rad[j]
                h=a+b
                u=basis@(A[j,:3,3]-A[i,:3,3])
                v=basis@(B[j,:3,3]-B[i,:3,3])
                if np.all(abs(u)<h) or np.all(abs(v)<h):continue
                d=v-u
                moving=abs(d)>1.e-10
                if np.any(abs(u[~moving])>=h[~moving]) or not np.any(moving):continue
                centre=-u[moving]/d[moving]
                width=h[moving]/abs(d[moving])
                enter=max(0.,float(max(centre-width)))
                leave=min(1.,float(min(centre+width)))
                if enter>=leave:continue
                mid=(enter+leave)*.5
                overlap=np.minimum(2*np.minimum(a,b),h-abs(u+mid*d))
                volume=float(np.prod(overlap))
                if volume<=.012:continue
                p,q=sorted((i,j))
                hits.append(dict(pair=self.ids[p]+'|'+self.ids[q],body=self.bs[p]+'|'+self.bs[q],
                                 group=canon(self.bs[p]+'|'+self.bs[q]),frame=t+mid,subframe=mid,
                                 interval=[t,t+1],entry=t+enter,exit=t+leave,method='box_translation',
                                 volume=round(volume,5),frac=round(volume/min(self.vs[i],self.vs[j]),5)))
        yield from sorted(hits,key=lambda h:h['frame'])
    def _posed(self,T,t,fast,budget,bounds=None):
        low,high=self._bounds(T) if bounds is None else bounds
        if self.mask is not None and len(self.mask)<124:
            def subset():
                # Keep the same strict inequalities, pair order and 0.018 mm
                # inset. Compute the padded bounds once for all probe faces.
                x,y,z=np.ascontiguousarray((low+.018).T)
                X,Y,Z=np.ascontiguousarray((high-.018).T)
                for i in self.probes:
                    tests=((x<high[i,0])&(X>low[i,0])&(y<high[i,1])&
                           (Y>low[i,1])&(z<high[i,2])&(Z>low[i,2]))
                    for j in np.flatnonzero(tests):
                        if j>i or self.ids[j] not in self.mask:yield i,int(j)
            pairs=subset()
        else:pairs=bbpairs(low,high,-.018)
        for i,j in pairs:
            if self.cluster[i]==self.cluster[j] and self.exclude:continue
            if i>j:i,j=j,i
            if self.mask is not None and not (self.ids[i] in self.mask or self.ids[j] in self.mask):continue
            self.stats['box']+=1
            R=inverse(T[i])@T[j]
            # A centred circular solid has no relevant spin around its local X.
            g,h=self.shapes[i],self.shapes[j]
            if parallel_cylinders(g,h,R):
                dd=np.linalg.norm(R[1:,3])
                if g[1]+dd<=h[2]+.0001 or h[1]+dd<=g[2]+.0001 or g[1]+h[1]<=dd+.0001:continue
                key=(i,j,round(dd,9),round(float(R[0,3]),9))
            else:key=(i,j,np.round(R,10).astype('<f8').tobytes())
            if key in self.cache:
                if key in self.encounters:yield dict(self.encounters[key],frame=int(t))
                continue
            self.stats['unique']+=1
            if fast and not self.test(T,i,j):
                self.cache.add(key)
                continue
            if budget is not None and self.stats['csg']>=budget:
                self.stats['exhausted']=1
                return
            self.stats['csg']+=1
            overlap=self.ss[i]^self.ss[j].transform(np.ascontiguousarray(R))
            vol=overlap.volume()
            if not math.isfinite(vol):raise ArithmeticError('nonfinite intersection volume')
            self.cache.add(key)
            if vol<=.012:continue
            gkey='|'.join((self.ids[i],self.ids[j]))
            self.stats['hit']+=1
            self.encounters[key]=dict(pair=gkey,body=self.bs[i]+'|'+self.bs[j],frame=int(t),
                       group=canon(self.bs[i]+'|'+self.bs[j]),volume=round(vol,5),
                       frac=round(vol/min(self.vs[i],self.vs[j]),5))
            yield self.encounters[key]
def main():
    opt=argparse.ArgumentParser()
    opt.add_argument('--fast',action='store_true')
    opt.add_argument('--moving',action='store_true')
    opt.add_argument('--steps',default='0')
    opt.add_argument('--name',default='fit')
    a=opt.parse_args();start=time.perf_counter()
    m=reference()
    r=Track(m,route())
    scan=Scan(m,a.moving)
    worst={}
    for t in map(int,a.steps.split(',')):
        for row in scan.frame(r.world(t),t,a.fast):
            if row['pair'] not in worst or row['volume']>worst[row['pair']]['volume']:worst[row['pair']]=row
        print('frame',t,scan.stats,len(worst),round(time.perf_counter()-start,2),flush=True)
    g=defaultdict(list)
    for row in worst.values():g[row['group']].append(row)
    dump(REPORTS/(a.name+'.json'),dict(stats=scan.stats,rows=sorted(worst.values(),key=lambda x:-x['volume'])))
    print('groups',len(g))
    for k,v in sorted(g.items(),key=lambda x:-sum(y['volume'] for y in x[1]))[:60]:
        a=max(v,key=lambda x:x['volume'])
        print(len(v),k,a['pair'],a['volume'],a['frac'])
if __name__=='__main__':main()
