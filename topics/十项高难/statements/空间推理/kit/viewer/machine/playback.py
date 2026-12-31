"""Portable, single-file replay. All meshes and motions come from the input model."""
import json,base64,zlib,hashlib
from pathlib import Path
import numpy as np
from .model import Model,solid
from .motion import Track,settings,route
from .shapes import FINISH
from .drive import groups

def encoded(data,dtype='<f4'):
    return base64.b64encode(np.ascontiguousarray(data,dtype=dtype).tobytes()).decode('ascii')
def mesh_arrays(s):
    a=s.to_mesh64()
    pts=np.ascontiguousarray(a.vert_properties[:,:3])
    fs=np.asarray(a.tri_verts,dtype=np.int32)
    # Keep edges sharp and transitions smooth. A shared key folds
    # nearly coplanar normals; discontinuous edges keep distinct normals.
    tri=pts[fs]
    n=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
    size=np.sqrt(np.sum(n*n,axis=1))
    n=n/np.maximum(size[:,None],1.e-20)
    idx=fs.ravel()
    normals=np.repeat(n,3,axis=0)
    avg=np.zeros_like(pts)
    e0=np.roll(tri,1,axis=1)-tri
    e1=np.roll(tri,-1,axis=1)-tri
    angles=np.arctan2(size[:,None],np.sum(e0*e1,axis=2)).ravel()
    np.add.at(avg,idx,normals*angles[:,None])
    avg/=np.maximum(np.sqrt(np.sum(avg*avg,axis=1))[:,None],1.e-20)
    use=np.sum(avg[idx]*normals,axis=1)>.927
    normals[use]=avg[idx[use]]
    # The signed normal components and the vertex id form one deduplication key.
    normal8=(np.clip(normals,-1,1)*127).round().astype(np.int8)
    rgb=normal8.view(np.uint8).astype(np.int64)
    key=(idx.astype(np.int64)<<24)+(rgb[:,0]<<16)+(rgb[:,1]<<8)+rgb[:,2]
    _,i,back=np.unique(key,return_index=True,return_inverse=True)
    small=len(i)<65536
    vertices=np.asarray(pts[idx[i]],'<f4')
    normals=normal8[i]
    indices=np.asarray(back,'<u2' if small else '<u4')
    return vertices,normals,indices,small

def mesh_payload(s,encode=True):
    v,n,ix,small=mesh_arrays(s)
    if (v.size<9 or v.size%3 or not np.isfinite(v).all() or n.size!=v.size or
            ix.size<3 or ix.size%3 or ix.max()>=v.size//3):
        raise ValueError('实体网格无法重放')
    if encode:return [encoded(v),encoded(n,'i1'),encoded(ix,ix.dtype),small]

def scene(m,encode):
    meshes=[];lookup={};parts=[];bounds=[]
    def mesh(key,s):
        if key in lookup:return lookup[key]
        lookup[key]=len(meshes);meshes.append(mesh_payload(s,encode));return len(meshes)-1
    for key,row in m.parts.items():
        g=row['g'];k=json.dumps(g,separators=(',',':'))
        ix=mesh(k,solid(g))
        parts.append([key,m.owner(key),ix,row.get('mat','steel'),row.get('p',[0]*3),row.get('r',[0]*3)])
        b=np.array(solid(g).bounding_box())
        a=m.home[key];c=a[:3,:3]@((b[:3]+b[3:])*.5)+a[:3,3];d=abs(a[:3,:3])@((b[3:]-b[:3])*.5)
        bounds.extend([c-d,c+d])
    if bounds:bb=np.array([np.min(bounds,axis=0),np.max(bounds,axis=0)])
    else:bb=np.array([[-1,-1,-1],[1,1,1]])
    if not np.isfinite(bb).all():raise ValueError('没有有效的显示范围')
    bodies=[]
    for k in m.order:
        b=m.bodies[k]
        bodies.append([k,m.base[k],b.get('p',[0]*3),b.get('r',[0]*3),b.get('j','fix')])
    return meshes,parts,bodies,bb

def check_frames(tr):
    if (tr.count<2 or tr.inputs.shape!=(tr.count,3) or not np.isfinite(tr.inputs).all() or
            tr.q.keys()!=tr.m.bodies.keys()):
        raise ValueError('运动帧或引用缺失')
    for k,x in tr.q.items():
        if x.shape!=(tr.count,) or not np.isfinite(np.asarray(x,'<f4')).all():
            raise ValueError('运动帧无法播放 '+k)
        if tr.m.bodies[k].get('j')=='ss' and k not in tr.broken and k not in tr.frames:
            raise ValueError('缺少杆体姿态 '+k)
    for k,x in tr.frames.items():
        if (tr.m.bodies.get(k,{}).get('j')!='ss' or x.shape!=(tr.count,4,4)
                or not np.isfinite(np.asarray(x,'<f4')).all()):
            raise ValueError('杆体姿态无法播放 '+k)

def pose_payload(tr):
    return {k:encoded(x) for k,x in tr.frames.items()}

def validate_playback(m,tracks):
    """Check the same export arrays in memory. Supplied operations are never rerun."""
    out=dict(renderable=False,parts=len(m.parts),routes=[],moving=[],html_bytes=0)
    if not m.parts:return dict(out,reason='没有可显示的实体')
    routes=settings()['paths']
    if len(tracks)!=len(routes) or any(t.m is not m or t.path['id']!=p['id']
            for t,p in zip(tracks,routes)):
        raise RuntimeError('回放工况或模型不匹配')
    try:
        scene(m,False)
        for tr in tracks:
            check_frames(tr)
            out['routes'].append(tr.path['id'])
        first=tracks[0]
        out['moving']=sorted(k for k in groups(m) if k not in first.broken and
                             np.ptp(np.asarray(first.q[k],'<f4'))>1.e-6)
    except (ValueError,OverflowError,UnicodeError) as exc:
        return dict(out,reason='回放数据无效 '+str(exc)[:120])
    return dict(out,renderable=True)

def playback(m,scenarios,label,ident='',step=6):
    meshes,parts,bodies,bb=scene(m,True)
    history=[]
    for path in scenarios:
        tr=Track(m,path,max_step=step)
        check_frames(tr)
        active={k:encoded(x) for k,x in tr.q.items() if np.max(abs(x))>1.e-9}
        history.append(dict(id=path['id'],name=path.get('title',path['id']),size=tr.count,
                            inputs=encoded(tr.inputs),q=active,poses=pose_payload(tr),stops=tr.marks,
                            issues=m.issues+tr.issues,detached=sorted(tr.broken)))
    return dict(label=label,source=ident,items=parts,meshes=meshes,bodies=bodies,history=history,
                finishes=FINISH,bounds=bb.tolist(),n=m.counts())
UI=Path(__file__).resolve().parents[1]/'ui'
def html(pack):
    buf=json.dumps(pack,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode('utf-8')
    data=base64.b64encode(zlib.compress(buf,6)).decode('ascii')
    template=(UI/'machine.html').read_text('utf8')
    for text,file in (('@@STYLE@@','machine.css'),('@@CODE@@','viewer.js')):
        template=template.replace(text,(UI/file).read_text('utf-8'))
    for text,file in (('@@CORE@@','three.core.min.js'),('@@THREE@@','three.module.min.js'),('@@ORBIT@@','OrbitControls.js')):
        template=template.replace(text,base64.b64encode((UI/'vendor'/file).read_bytes()).decode())
    return template.replace('@@DATA@@',data)
def export(src,dest,ids=None,label=None,step=6):
    raw=Path(src).read_bytes()
    m=Model(raw)
    allroutes=settings()['paths']
    paths=[route(name) for name in ids] if ids else allroutes
    pack=playback(m,paths,label or Path(src).name,hashlib.sha256(raw).hexdigest(),step)
    out=Path(dest)
    if out.suffix.lower()!='.html' or out.resolve()==Path(src).resolve():raise ValueError('回放须另存为 .html')
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(html(pack),encoding='utf8',newline='\n')
    return pack
