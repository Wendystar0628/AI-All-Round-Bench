"""Actual material proximity graph, independently of the kinematic tree."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from tools.interfaces import *
from itertools import islice
def contacts(m,w,limit=.58,collect=False,restricted=None):
    keys=list(m.parts)
    origin={k:i for i,k in enumerate(keys)}
    mats=[m.place(k,w) for k in keys]
    ss=[solid(r['g']) for r in m.parts.values()]
    limits=np.array([s.bounding_box() for s in ss])
    n=len(keys);edges=[];labels=np.arange(n)
    if n==0:return [],[]
    C=np.array(mats)
    p=C[:,:3,3]+(C[:,:3,:3]@((limits[:,:3]+limits[:,3:])*.5)[:,:,None])[:,:,0]
    h=(abs(C[:,:3,:3])@((limits[:,3:]-limits[:,:3])*.5)[:,:,None])[:,:,0]
    def root(i):
        while labels[i]!=i:
            labels[i]=labels[labels[i]];i=labels[i]
        return i
    # Closed form for two cylinders on a common axis. Work through
    # lightweight neighbours first so complex contacts within an already
    # connected load path need not be queried.
    tri=[a.num_tri() for a in ss]
    def neighbours():
        pairs=bbpairs(p-h,p+h,limit)
        while batch:=list(islice(pairs,8192)):
            batch.sort(key=lambda row:tri[row[0]]+tri[row[1]])
            yield from batch
    components=n
    for i,j in neighbours():
        if not collect and root(i)==root(j):continue
        if restricted and keys[i] not in restricted and keys[j] not in restricted:continue
        a,b=ss[i],ss[j]
        if b.num_tri()>a.num_tri():i,j=j,i;a,b=b,a
        J=inverse(mats[i])@mats[j]
        g,k=m.parts[keys[i]]['g'],m.parts[keys[j]]['g']
        if parallel_cylinders(g,k,J):
            d=float(np.hypot(J[1,3],J[2,3]))
            x=max(0,abs(J[0,3])-(g[3]+k[3])*.5)
            y=max(0,d-g[1]-k[1],g[2]-d-k[1],k[2]-d-g[1])
            gap=math.hypot(x,y)
        else:
            q=b.transform(np.ascontiguousarray(J))
            gap=a.min_gap(q,limit+.1)
        if gap<limit:
            first,last=root(i),root(j)
            if first!=last:
                labels[last]=first;components-=1
            if collect:edges.append((keys[i],keys[j],round(gap,4)))
            elif components==1:break
    g=defaultdict(list)
    for i,k in enumerate(keys):g[root(i)].append(k)
    comps=sorted(g.values(),key=lambda a:-len(a))
    return comps,edges
if __name__=='__main__':
    ref=reference();t=Track(ref,route())
    times=list(map(int,sys.argv[1:])) or [0]
    out={}
    for i in times:
        start=time.perf_counter()
        comps,edges=contacts(ref,t.world(i))
        print(i,len(comps),'main',len(comps[0]),'of',len(ref.parts),'seconds',round(time.perf_counter()-start,3),flush=True)
        out[i]=comps[1:]
        if i==times[0]:
            for group in comps[1:][:80]:print(len(group),group[:6])
    dump(REPORTS/'loose.json',out)
