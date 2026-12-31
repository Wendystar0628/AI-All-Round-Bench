"""Strictly declarative assemblies. Model text is data, never executable."""
from pathlib import Path
import math, json, re
from collections import defaultdict
from graphlib import TopologicalSorter, CycleError
import numpy as np
from .shapes import FINISH, solid, D

ID=re.compile(r'[\w.-]{1,80}\Z')
ZERO=[0,0,0]
JOINTS=('fix','rx','ry','rz','tx','ty','tz','ss')
FORMATS=('kine-5','kine-4')
PORTS=('power','port_B','port_C')
TYPES={
    'meta':'type format units',
    'body':'type id base p r j law',
    'part':'type id body p r mat g'
}
# Required / optional fields of each scalar relation. References are handled
# separately from numeric parameters to make missing or cyclic branches local.
LAWS={
 'input':('port','sign'),
 'shaft':('src','sign'),
 'gear':('pinion wheel','frame'),
 'lever':('src effort load','sign slack'),
 'cam':('cam follower','side sign'),
 'mesh':('src fromRadius toRadius','sign'),
 'screw':('src other lead','enable limit'),
 'select':('src frame angle','width sign'),
 'gate':('src checks','sign pads flanks'),
 'shift':('slow fast switch threshold',''),
 'overrun':('slow fast switch threshold sign',''),
 'slotted':('src pin',''),
 'sliding':('src pin',''),
 'brake':('src switch threshold','teeth'),
 'bistable':('src reset threshold release travel','lane'),
 'detent':('src lo hi travel',''),
 'rocker':('pin follower link',''),
 'tie':('pin follower link',''),
 'rssr':('pin follower link',''),
 'coupler':('pin follower link',''),
 'planetary':('sun ring pads',''),
 'clutch':('slow fast switch threshold sign','checks'),
 'wrap':('src checks',''),
 'rack':('src wheel','sign'),
 'ratchet':('src','enable sign'),
 'tail':('src lane pitch reserve travel',''),
 'reader':('frame pads follower width','sign'),
 'slot':('pin wheel','checks trim'),
 'free':('src lo hi',''),
 'range':('src low high',''),
 'elbow':('src radius length sense',''),
 'rod':('src length anchor pin','branch'),
}
def names(s):return set(s.split())
def finite(x):
    return type(x) in (float,int) and abs(x)<=1.e6 and math.isfinite(x)
def xyz(v):
    return isinstance(v,list) and len(v)==3 and all(finite(x) for x in v)
def validid(x):
    return isinstance(x,str) and bool(ID.fullmatch(x)) and x!='world'
def bounded(tree,level=0):
    if level>8:return False
    if isinstance(tree,list):return len(tree)<=256 and all(bounded(x,level+1) for x in tree)
    if isinstance(tree,str):return len(tree)<=80
    return finite(tree)

def orient(r=ZERO):
    u,v,w=[float(i)*D for i in r]
    cx=math.cos(u);cy=math.cos(v);cz=math.cos(w)
    sx=math.sin(u);sy=math.sin(v);sz=math.sin(w)
    return np.array([[cy*cz,sx*sy*cz-cx*sz,cx*sy*cz+sx*sz],
                     [cy*sz,sx*sy*sz+cx*cz,cx*sy*sz-sx*cz],[-sy,cy*sx,cy*cx]])
def matrix(p=ZERO,r=ZERO):
    m=np.eye(4);m[:3,:3]=orient(r);m[:3,3]=p
    return m
def basis(row):
    return matrix(row.get('p',ZERO),row.get('r',ZERO))
def joint_values(j,x):
    x=np.asarray(x,dtype=float)
    out=np.broadcast_to(np.eye(4),x.shape+(4,4)).copy()
    if j=='fix':return out
    a='xyz'.index(j[1])
    if j[0]=='t':
        out[...,a,3]=x
    else:
        b,c=(a+1)%3,(a+2)%3
        co=np.cos(x*D);si=np.sin(x*D)
        out[...,b,b]=out[...,c,c]=co
        out[...,c,b]=si;out[...,b,c]=-si
    return out
def posed(world,point):
    return world[...,:3,:3] @ np.asarray(point,dtype=float)+world[...,:3,3]
def nearest(a,period=360.):
    return (a+.5*period)%period-.5*period
def arr_root(a):
    return None if a is None else a.get('base','world')

def canonical(m,k):
    """Coaxial shaft sections driven as one rigid body share a single motion."""
    seen=set()
    while k in m.bodies and k not in seen:
        seen.add(k)
        b=m.bodies[k];e=b.get('law',{});v=e.get('src')
        if (e.get('k')!='shaft' or e.get('sign',1)!=1 or v not in m.bodies
                or m.base[k]!=m.base[v] or b['j']!=m.bodies[v].get('j','fix')):break
        i='xyz'.index(b['j'][1])
        axis=m.rest[k][:3,i]
        if axis@m.rest[v][:3,i]<.999999:break
        if b['j'][0]=='r' and np.linalg.norm(np.cross(axis,m.rest[k][:3,3]-m.rest[v][:3,3]))>.05:break
        k=v
    return k

def unique_keys(items):
    d={}
    for k,v in items:
        if k in d:raise ValueError('字段重复')
        d[k]=v
    return d
def check_law(e):
    if not isinstance(e,dict) or e.get('k') not in LAWS:raise ValueError('未识别的运动关系')
    req,opt=LAWS[e['k']]
    if names(req)-e.keys() or e.keys()-names(req+' '+opt+' k'):raise ValueError('关系字段错误 '+e['k'])
    refs=names('src frame cam pinion wheel pin follower slow fast switch reset other sun ring link')
    for k,v in e.items():
        if k=='k':continue
        if k in refs and not (k=='pin' and e['k']=='rod'):
            if not validid(v):raise ValueError('关系引用非法')
        elif k=='port':
            if v not in PORTS:raise ValueError('未知外部操作')
        elif k=='flanks':
            if (not isinstance(v,list) or not isinstance(e.get('checks'),list)
                    or len(v)!=len(e['checks']) or not all(finite(d) and d>0 for d in v)):
                raise ValueError('导向斜面应对每个挡块给出正的宽度')
        elif k=='pads':
            if not isinstance(v,list) or not 1<=len(v)<=12 or not all(validid(a) for a in v):
                raise ValueError('止挡件引用非法')
        elif k=='trim':
            if not isinstance(v,list) or len(v)!=5 or not validid(v[0]) or not all(finite(t) for t in v[1:]) or not -180<=v[1]<v[2]<=180 or abs(v[3])<.001 or abs(v[4])>5:raise ValueError('端面补偿参数错误')
        elif k in ('checks','enable'):
            if not isinstance(v,list) or not 1<=len(v)<=24:raise ValueError('条件数量非法')
            for row in v:
                if not isinstance(row,list) or len(row)!=3 or not validid(row[0]) or not all(finite(z) for z in row[1:]) or row[1]>row[2]:raise ValueError('工作区间非法')
        elif k in ('anchor','pin') and e['k']=='rod':
            if not xyz(v):raise ValueError('杆端无效')
        elif not finite(v):raise ValueError('数值非法 '+k)
        elif k in ('sign','branch') and v not in (-1,1):raise ValueError('方向只能取正负一')
        elif k in ('length','effort','load','fromRadius','toRadius','width','radius','teeth','pitch') and v<=0:raise ValueError('尺寸必须为正')
    if 'lane' in e and (type(e['lane'])!=int or not 0<=e['lane']<64):raise ValueError('初值通道无效')
    if len(set(e.get('pads',[])))!=len(e.get('pads',[])):raise ValueError('触面重复')
def check_row(row):
    if not isinstance(row,dict) or row.get('type') not in TYPES:raise ValueError('记录类型错误')
    k=row['type']
    if row.keys()-names(TYPES[k]):raise ValueError('未声明的字段')
    if k=='meta':
        if row.get('format') not in FORMATS or row.get('units')!='mm-deg':raise ValueError('协议须为 kine-5 / mm-deg')
        return
    if not validid(row.get('id')):raise ValueError('标识无效')
    for key in ('p','r'):
        if key in row and not xyz(row[key]):raise ValueError('三维数值非法')
    for key in ('base','body'):
        if key in row and not (row[key]=='world' and key in ('base','body')) and not validid(row[key]):raise ValueError('引用值无效')
    if k=='body':
        j=row.get('j','fix')
        if j not in JOINTS:raise ValueError('运动副非法')
        if j=='fix':
            if 'law' in row:raise ValueError('固定体不接受驱动')
        elif 'law' in row:
            check_law(row['law'])
            if (j=='ss')!=(row['law']['k']=='coupler'):raise ValueError('双球铰杆体须用 coupler')
    elif k=='part':
        g=row.get('g')
        if not isinstance(g,list) or not g or not isinstance(g[0],str) or not bounded(g):raise ValueError('几何无效')
        if row.get('mat','steel') not in FINISH:raise ValueError('材质非法')

class Model:
    def __init__(self,records,*,check=True):
        self.bodies={};self.parts={};self.issues=[];self.by_body=defaultdict(list)
        self.meta=False;self.format=None;self.local={};self.pm={};self.bad=set();self.source={};self.check=check
        if isinstance(records,(str,Path)):records=Path(records).read_bytes()
        if isinstance(records,bytes):
            if len(records)>32*1024*1024:raise ValueError('文件超过 32 MiB')
            records=records.splitlines()
        taken=set()
        for ln,raw in enumerate(records,1):
            if ln>24000:
                self.issue('line','超过记录数上限');break
            key='L'+str(ln)
            try:
                if isinstance(raw,bytes):
                    if ln==1:raw=raw.removeprefix(b'\xef\xbb\xbf')
                    if len(raw)>65536:raise ValueError('单行过长')
                    if not raw.strip():continue
                    row=json.loads(raw.decode('utf-8'),object_pairs_hook=unique_keys)
                else:row=raw
                check_row(row)
                t=row['type']
                if t=='meta':
                    if self.meta:raise ValueError('重复格式声明')
                    self.meta=True;self.format=row['format'];continue
                k=row['id']
                if k in taken:raise ValueError('标识重复 '+k)
                if t=='body':
                    if len(self.bodies)>=4096:raise ValueError('刚体数量超限')
                    self.bodies[k]=row; self.local[k]=basis(row)
                elif t=='part':
                    if len(self.parts)>=12000:raise ValueError('实体数量超限')
                    if check:solid(row['g'])
                    self.parts[k]=row;self.pm[k]=basis(row)
                    self.by_body[row.get('body','world')].append(k)
                self.source[k]=ln;taken.add(k)
            except (ValueError,TypeError,KeyError,IndexError,OverflowError,RecursionError) as ex:
                self.issue(key,str(ex)[:150])
        if not self.meta:self.issue('meta','缺少有效格式声明')
        # The viewer can preview a salvaged file. Distinguish rejected lines
        # from a loadable assembly whose local dependencies are unfinished.
        self.load_errors=tuple(self.issues)
        self.base={k:b.get('base','world') for k,b in self.bodies.items()}
        self.rest={'world':np.eye(4)};self.order=[]
        todo=list(self.bodies)
        while todo:
            left=[]
            for k in todo:
                parent=self.base[k]
                if parent in self.rest:
                    self.rest[k]=self.rest[parent]@self.local[k]
                    if parent in self.bad:self.bad.add(k)
                    self.order.append(k)
                elif parent not in self.bodies:
                    self.issue(k,'上级刚体不存在，保留本地初装')
                    self.bad.add(k);self.base[k]='world';self.rest[k]=self.local[k];self.order.append(k)
                else:left.append(k)
            if len(left)==len(todo):
                for k in left:
                    self.issue(k,'安装树存在环，保留本地初装')
                    self.bad.add(k);self.base[k]='world';self.rest[k]=self.local[k];self.order.append(k)
                break
            todo=left
        self.home={}
        for k,s in self.parts.items():
            body=s.get('body','world')
            if body not in self.rest:
                self.issue(k,'实体未安装，按局部基准显示');self.bad.add(k)
            if body in self.bad:self.bad.add(k)
            self.home[k]=self.rest.get(body,self.rest['world'])@self.pm[k]
        self.issues=list(self.issues)
    def issue(self,x,reason):
        if len(self.issues)<500:self.issues.append({'id':x,'message':reason})
    def owner(self,part):
        return self.parts[part].get('body','world')
    def chain(self,b):
        while b in self.bodies:
            yield b;b=self.base[b]
    def ancestors(self,k):
        return self.chain(self.owner(k) if k in self.parts else k)
    def counts(self):
        return dict(bodies=len(self.bodies),movable=sum(b.get('j','fix')!='fix' for b in self.bodies.values()),parts=len(self.parts))
    def motions(self,b,values):
        return self.local[b]@joint_values(self.bodies[b].get('j','fix'),values)
    def world(self,q,frames=None,subset=None):
        result={'world':self.rest['world']}
        want=set(self.bodies) if subset is None else {b for a in subset for b in self.ancestors(a)}
        for k in self.order:
            if k not in want:continue
            row=self.bodies[k];v=q.get(k)
            if row.get('j')=='ss':
                poses=getattr(q,'frames',{}).get(k)
                mv=self.local[k] if poses is None else poses if frames is None else poses[frames]
            else:
                mv=self.local[k] if v is None or row.get('j','fix')=='fix' else self.motions(k,v if frames is None else v[frames])
            result[k]=result[self.base[k]]@mv
        return result
    def place(self,k,world):
        return world.get(self.owner(k),self.rest['world'])@self.pm[k]
    def jsonl(self):
        rows=[dict(type='meta',format=self.format or FORMATS[0],units='mm-deg'),*self.bodies.values(),*self.parts.values()]
        return (''.join(json.dumps(a,ensure_ascii=False,separators=(',',':'))+'\n' for a in rows)).encode('utf8')
