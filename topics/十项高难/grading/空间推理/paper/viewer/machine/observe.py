"""Measurements on the submitted model only."""
import numpy as np
from .model import solid

def geometry(m,w,k):
    v=solid(m.parts[k]['g'])
    return v.transform(np.ascontiguousarray(m.place(k,w)[:3,:]))
def distance(m,w,a,b,search=3000):
    x,y=geometry(m,w,a),geometry(m,w,b)
    mn=float(x.min_gap(y,search))
    v=max(0.,float((x^y).volume())) if mn<.001 else 0.
    return dict(pair=[a,b],gap_mm=round(mn,7),capped=mn>=search,intersection_mm3=round(v,7))
def collisions(m,w,limit=40):
    # Sweep the smallest end-face extents before asking the solids kernel.
    # Compounds of one moving link are permitted to overlap.
    rows=[]
    for k,r in m.parts.items():
        b=np.array(solid(r['g']).bounding_box())
        t=m.place(k,w)
        centre=t[:3,:3]@((b[:3]+b[3:])/2)+t[:3,3]
        extent=abs(t[:3,:3])@((b[3:]-b[:3])/2)
        owner=next((v for v in m.chain(m.owner(k)) if m.bodies[v].get('j','fix')!='fix'),'world')
        rows.append((*(centre-extent),*(centre+extent),owner,k))
    rows.sort()
    hits=[];cache={}
    def get(k):
        if k not in cache:cache[k]=geometry(m,w,k)
        return cache[k]
    for i,(x,y,z,X,Y,Z,o,k) in enumerate(rows):
        for j in range(i+1,len(rows)):
            a,b,c,A,B,C,f,h=rows[j]
            if a>=X-.0001:break
            if o==f or y>=B-.0001 or z>=C-.0001 or Y<=b+.0001 or Z<=c+.0001:continue
            v=(get(k)^get(h)).volume()
            if v>.012:
                hits.append(dict(pair=[k,h],intersection_mm3=round(v,5)))
                if len(hits)==limit:return dict(truncated=True,pairs=hits)
    return dict(truncated=False,pairs=hits)
