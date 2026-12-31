"""Solid geometry in local millimetres. All rotary profiles use the X axis."""
import math, json
from functools import lru_cache
import manifold3d as mf
import numpy as np
M,C=mf.Manifold,mf.CrossSection
D=math.pi/180
P=np.array([[0.,0,1,0],[1,0,0,0],[0,1,0,0]])
FINISH={'iron':'265963','enamel':'387581','edge':'80a3a8','black':'182932',
        'steel':'a7b9c3','dark':'506975','silver':'dce4e7','copper':'b57b4f','bronze':'b99054',
        'brass':'e4b754','red':'cc573d','tool':'e4c871','blue':'4677a6','spring':'728692',
        'white':'eef4ed','amber':'ed8a37','green':'44967e'}
def circle(r,n=0):
    if not 0<r<6000: raise ValueError('半径超限')
    return C.circle(r,n or (28 if r<9 else (48 if r<70 else 96)))
def ext(cs,w,mid=0.):
    return M.extrude(cs,w).translate((0,0,mid-w*.5)).transform(P)
def ring(r,b=0,n=0):
    c=circle(r,n)
    return c-circle(b) if b>0 else c
def rotate(xs,a):
    a=a*D
    return np.array(xs) @ np.array([[math.cos(a),math.sin(a)],[-math.sin(a),math.cos(a)]])
def box(size,p=(0,0,0)):
    return M.cube(size,True).translate(p)
def polygons(points):
    a=np.array(points,dtype=float)
    if len(a)>8000 or not np.isfinite(a).all():raise ValueError('多边形无效')
    if (a[:,0]*np.roll(a[:,1],-1)-a[:,1]*np.roll(a[:,0],-1)).sum()<0:a=a[::-1]
    return C([np.ascontiguousarray(a)])
def drive_profile(rows,t):
    t=np.asarray(t,dtype=float)%360
    xy=np.asarray(rows,dtype=float)
    x,y=xy[:,0],xy[:,1]
    if x[0]!=0 or x[-1]!=360 or y[0]!=y[-1] or np.any(np.diff(x)<=0) or len(rows)>80:raise ValueError('凸轮轮廓不闭合')
    i=np.clip(np.searchsorted(x,t,'right')-1,0,len(x)-2)
    f=(t-x[i])/(x[i+1]-x[i])
    return y[i]+(y[i+1]-y[i])*f*f*(3-2*f)
def profile_samples(rows):
    return np.unique(np.r_[np.arange(0.,360.,.65),np.asarray(rows)[:,0]])[:-1]
def cam(base,bore,w,roller,rows):
    t=profile_samples(rows)
    rr=base+roller+drive_profile(rows,t)
    if np.min(rr)<=bore+roller or roller<=0:raise ValueError('凸轮基圆或滚轮非法')
    # Inward offset of the roller centre curve, not a radial copy of lift.
    pitch=polygons(np.c_[-rr*np.cos(t*D),-rr*np.sin(t*D)])
    solid=pitch.offset(-roller-.058,mf.JoinType.Round,2.,80)
    return ext(solid-circle(bore) if bore else solid,w)
def barrel(radius,bore,w,roller,rows):
    # Mill a closed groove in the outside of a tube. Two flanks have axial
    # coordinates from the same unwrapped pitch curve used by the follower.
    t=profile_samples(rows)
    y=drive_profile(rows,t)
    y-=.5*(max(y)+min(y))
    r0=radius-roller*.85
    g=roller+.24
    if min(y)-g<=-w/2 or max(y)+g>=w/2 or r0<=bore:raise ValueError('槽越界')
    yz=np.c_[-np.cos(t*D),-np.sin(t*D)]
    low=np.full(len(t),-w/2);high=-low
    # Envelope of the circular roller projected to the groove floor.
    z=(t[None,:]-t[:,None]+180)%360-180
    b=r0*np.sin(z*D)
    segment=np.where((abs(z)<90)&(abs(b)<=g),np.sqrt(np.maximum(g*g-b*b,0)),-1.e6)
    lower=np.min(y[None,:]-segment,axis=1)
    upper=np.max(y[None,:]+segment,axis=1)
    profiles=[(low,bore),(low,radius),(lower,radius),(lower,r0),(upper,r0),(upper,radius),(high,radius),(high,bore)]
    pts=np.concatenate([np.c_[x,r*yz] for x,r in profiles])
    s=np.arange(len(pts)).reshape(-1,len(t))
    v0=s.ravel();v1=np.roll(s,-1,1).ravel()
    v2=np.roll(s,-1,0).ravel();v3=np.roll(np.roll(s,-1,1),-1,0).ravel()
    faces=np.concatenate((np.c_[v0,v1,v2],np.c_[v1,v3,v2]))
    return M(mf.Mesh64(np.ascontiguousarray(pts),np.ascontiguousarray(faces,dtype='uint64')))
def gear(n,m,bore,w,spokes=0):
    """20 degree involute with a small backlash allowance."""
    if type(n)!=int or not 8<=n<=256 or not 0<m<=25:raise ValueError('齿数或模数非法')
    r=n*m/2; rb=r*math.cos(20*D);ra=r+.96*m;rf=r-1.22*m
    if not 0<=bore<rf:raise ValueError('孔切入齿根')
    inv0=math.tan(20*D)-20*D
    rs=np.linspace(max(rf,rb),ra,5)
    ang=np.arccos(np.clip(rb/rs,0,1))
    al=math.pi*.48/n+inv0-(np.tan(ang)-ang)
    a=np.r_[-math.pi/n,-al[0],-al,0.,al[::-1],al[0]]
    rads=np.r_[rf,rf,rs,ra,rs[::-1],rf]
    a=(np.arange(n)[:,None]*2*math.pi/n+a[None,:])
    shape=polygons(np.c_[(rads*np.cos(a)).ravel(),(rads*np.sin(a)).ravel()])
    if bore: shape=shape-circle(bore)
    if spokes:
        if type(spokes)!=int or not 3<=spokes<=20:raise ValueError('辐孔数非法')
        rr=(rf-bore)*.27
        for i in range(spokes):
            t=(2*i+1)*math.pi/spokes
            R=(rf+bore)/2
            shape=shape-circle(min(rr,R*math.sin(math.pi/spokes)*.78)).translate((R*math.cos(t),R*math.sin(t)))
    return ext(shape,w)
def annulus(n,m,outer,w):
    """Inward teeth with clearance, involute flanks in the mesh zone."""
    if type(n)!=int or not 16<=n<=256 or not 0<m<=25:raise ValueError('内齿参数无效')
    r=n*m/2; rb=r*math.cos(20*D);ra=r-.88*m;rf=r+1.27*m
    if outer<=rf:raise ValueError('内齿圈外壁不足')
    rs=np.linspace(max(ra,rb),rf,5)
    ang=np.arccos(np.clip(rb/rs,0,1))
    half=math.pi*.46/n+(np.tan(ang)-ang)-(math.tan(20*D)-20*D)
    a=np.r_[-math.pi/n,-half[::-1],-half[0],0,half[0],half]
    rr=np.r_[rf,rs[::-1],ra,ra,ra,rs]
    a=a[None,:]+np.arange(n)[:,None]*math.tau/n
    gap=polygons(np.c_[(rr*np.cos(a)).ravel(),(rr*np.sin(a)).ravel()])
    return ext(circle(outer,112)-gap,w)
def star(radius,bore,w,n,dist,pin):
    if type(n)!=int or not 3<=n<=32:raise ValueError('槽数非法')
    s=ring(radius,bore,160)
    lo=dist*(1-math.sin(math.pi/n))
    for i in range(n):
        pocket=circle(pin+.4,32).translate((lo,0)) + C.square((radius-lo+4,2*pin+.8)).translate((lo,-pin-.4))
        s=s-pocket.rotate(360*i/n)
    return ext(s,w)
def disc(r,b,w,n,pcd,h):
    if type(n)!=int or not 1<=n<=80:raise ValueError('孔数非法')
    s=ring(r,b,112)
    for i in range(n):
        u=2*math.pi*i/n
        s=s-circle(h).translate((pcd*math.cos(u),pcd*math.sin(u)))
    return ext(s,w)
def arm(length,r,bore,w):
    left=circle(r);right=left.translate((length,0))
    s=(left+right).hull()
    if bore>0:s=s-circle(bore)-circle(bore).translate((length,0))
    return ext(s,w)
def annular(ri,ro,length,degrees):
    if not 0<degrees<360 or not 0<=ri<ro:raise ValueError('扇环错误')
    a=np.linspace(-degrees*.5,degrees*.5,1+max(6,round(degrees*.4)))*D
    pts=np.c_[np.cos(a),np.sin(a)]
    inner=pts[::-1]*ri if ri else np.zeros((1,2))
    return ext(polygons(np.r_[pts*ro,inner]),length)
def flute(r,length):
    if length<=2*r:raise ValueError('螺旋体长度过小')
    cyl=circle(r,32)
    for j in (-1,1):cyl=cyl-circle(.57*r,14).translate((0,r*j*.91))
    return (M.extrude(cyl,length-r,24,270).translate((0,0,-length/2+r))+
            M.cylinder(r,0,r,32).translate((0,0,-length/2))).transform(P)
def cone(r1,r2,w,b=0):
    outer=M.cylinder(w,r1,r2,48,True)
    if b>0:outer=outer-M.cylinder(w+1,b,b,40,True)
    return outer.transform(P)
SIZE={'box':(3,),'ball':(1,),'tube':(3,),'poly':(4,),'prism':(2,),'revolve':(1,),'bored':(2,),
      'gear':(4,5),'annulus':(4,),'cam':(5,),'barrel':(5,),'star':(6,),'disc':(6,),'link':(4,),
      'sector':(4,),'flute':(2,),'cone':(3,4)}
def check_dimensions(g,depth=0):
    if not isinstance(g,list) or not g or not isinstance(g[0],str) or len(g)-1 not in SIZE.get(g[0],()):
        raise ValueError('实体类型或尺寸项数无效')
    k,*args=g
    if depth>2:raise ValueError('实体构造层次过深')
    if k=='bored':
        check_dimensions(args[0],depth+1)
        if not isinstance(args[1],list) or not 1<=len(args[1])<=24:raise ValueError('开孔次数无效')
        for p,r,a in args[1]:
            if len(p)!=3 or len(r)!=3:raise ValueError('开孔位姿无效')
            check_dimensions(a,depth+1)
        return
    if k in ('revolve','prism'):
        q=np.array(args[0],float)
        if q.ndim!=2 or q.shape[1]!=2 or len(q)<3 or (k=='prism' and args[1]<=0) or (k=='revolve' and q[:,1].min()<0):
            raise ValueError('截面多边形无效')
        return
    if k in ('barrel','cam'):
        rows=np.asarray(args.pop(),float)
        if rows.ndim!=2 or rows.shape[1]!=2 or not 2<=len(rows)<=80:raise ValueError('轮廓节点数量无效')
        if args[3]<=0:raise ValueError('滚轮半径无效')
    zero={'tube':[1],'poly':[2],'gear':[2,4],'barrel':[1],'cam':[1],'star':[1],'disc':[1],
          'link':[2],'sector':[0],'cone':[0,1,3]}
    if any(type(v) not in (int,float) or v<0 or (v==0 and i not in zero.get(k,[])) for i,v in enumerate(args)):
        raise ValueError('尺寸取值无效')
    if k in ('tube','disc','barrel','cam','star') and args[1]>=args[0]:raise ValueError('内孔越界')
    if k=='poly' and args[2]>=args[1] or k=='sector' and args[0]>=args[1]:raise ValueError('内外半径顺序错误')
def solid(g):
    return _solid(json.dumps(g,separators=(',',':'),allow_nan=False))
def build(g,depth=0):
    if depth>2:raise ValueError('构造层次过深')
    k,*p=g
    if k=='box':return box(p)
    if k=='ball':return M.sphere(p[0],40)
    if k=='tube':return ext(ring(p[0],p[1]),p[2])
    if k=='poly':
        n,r,b,w=p
        if type(n)!=int or not 3<=n<=128:raise ValueError('边数非法')
        a=np.arange(n)*2*math.pi/n
        s=polygons(np.c_[r*np.cos(a),r*np.sin(a)])
        if b:s=s-circle(b)
        return ext(s,w)
    if k=='prism':return ext(polygons(p[0]),p[1])
    if k=='revolve':
        # [axial,radius] profile, including the return path inside the bore.
        return M.revolve(polygons(np.array(p[0])[:,::-1]),56).transform(P)
    if k=='bored':
        s=build(p[0],depth+1)
        if len(p[1])>24:raise ValueError('差集操作次数过多')
        for at,ori,op in p[1]:
            s=s-build(op,depth+1).rotate(ori).translate(at)
        return s
    if k=='gear':return gear(*p)
    if k=='annulus':return annulus(*p)
    if k=='cam':return cam(*p)
    if k=='barrel':return barrel(*p)
    if k=='star':return star(*p)
    if k=='disc':return disc(*p)
    if k=='link':return arm(*p)
    if k=='sector':return annular(*p)
    if k=='flute':return flute(*p)
    if k=='cone':return cone(*p)
    raise ValueError('未知形状 '+str(k))
@lru_cache(maxsize=2048)
def _solid(key):
    row=json.loads(key)
    check_dimensions(row)
    m=build(row)
    if m.status()!=mf.Error.NoError or m.is_empty() or not m.volume()>1.e-6 or m.num_tri()>120000:
        raise ValueError('实体无有效体积或过于复杂')
    return m
def triangles(g):
    tri=solid(g).to_mesh64()
    return np.asarray(tri.vert_properties[:,:3]), np.asarray(tri.tri_verts,dtype=np.int32)
