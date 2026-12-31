"""Sheet currents from actual filled copper. GEOS constrained triangulation and scikit-fem P1 conduction.
Eliminate interior, barrel and unused terminals only after meshing the physical stack.
"""
import math
from collections import defaultdict
import numpy as np
from scipy import sparse as sp
from scipy.sparse.linalg import splu
from scipy.sparse.csgraph import connected_components
import shapely as sh
from skfem import MeshTri, Basis, ElementTriP1, asm
from skfem.models.poisson import laplace
from import_board import pcb,xy,MM,copper_shape,polygonset
from formal import need,Incomplete,Unsettled,Invalid
from wirefield import Conductor

RHO=1.724e-8
PLATE=25e-6
# A sub-grid offset between a plated barrel and its own filled pad does
# not define an independent current injection point in the sheet mesh.
INJECTION_MM=.00025

def poly_iter(g):
    if g.is_empty:return
    if g.geom_type=='Polygon':
        yield g
    elif hasattr(g,'geoms'):
        for p in g.geoms:yield from poly_iter(p)

def boundary(matrix,nd):
    if matrix.shape[0]==nd:return matrix.toarray()
    # A small port basis avoids storing an inverse for every interior node.
    mat=matrix.tocsc()
    ii=mat[nd:,nd:]
    ip=mat[nd:,:nd].toarray()
    try:lu=splu(ii)
    except RuntimeError as e:raise Unsettled('铜层内部存在奇异岛，需检查网格') from e
    return mat[:nd,:nd].toarray()-ip.T@lu.solve(ip)

def sheet(region,contacts,h,field=None):
    # Electrodes are small equipotential disks at pad and plated barrel centres.
    pts=np.asarray([c[1] for c in contacts])
    sep=np.linalg.norm(pts[:,None,:]-pts[None,:,:],axis=2)
    np.fill_diagonal(sep,np.inf)
    centers=sh.points(pts)
    radius=np.minimum.reduce([np.array([c[2] for c in contacts]),.42*np.min(sep,axis=1),
                              .8*sh.distance(centers,region.boundary)])
    if np.any(radius<1.e-4):raise Unsettled('铜网电极无法分辨，需复核局部网格')
    cuts=sh.buffer(centers,radius,quad_segs=3)
    surf=sh.difference(sh.segmentize(region,h),sh.union_all(cuts))
    tri=sh.get_parts(sh.constrained_delaunay_triangles(surf))
    xyz=sh.get_coordinates(tri).reshape(-1,4,2)[:,:3,:]
    a,b=xyz[:,1]-xyz[:,0],xyz[:,2]-xyz[:,0]
    xyz=xyz[np.abs(a[:,0]*b[:,1]-a[:,1]*b[:,0])>1e-13]
    p,t=np.unique(xyz.reshape(-1,2),return_inverse=True,axis=0)
    t=t.reshape(-1,3)
    mesh=MeshTri(np.ascontiguousarray(p.T),np.ascontiguousarray(t.T))
    basis=Basis(mesh,ElementTriP1())
    K=asm(laplace,basis).tocoo()
    from scipy.spatial import cKDTree
    distance,index=cKDTree(pts).query(p)
    electrode=distance<=radius[index]+1.e-6
    n=len(pts)
    if len(set(index[electrode]))<n:raise Unsettled('铜网格电极缺失')
    index[~electrode]=np.arange(n,n+np.sum(~electrode))
    matrix=sp.coo_matrix((K.data,(index[K.row],index[K.col]))).tocsr()
    if field:
        net,nodes,layer,conductance=field
        net.sheet(basis,index,nodes,layer,conductance)
    G=boundary(matrix,n)
    return (G+G.T)*.5,len(t)

def geometry(d):
    regions=defaultdict(list);elec=defaultdict(list)
    nlay=len(d.layers)
    vias=[]
    for p in d.parts.values():
        for q in p.pads:
            key=q.get('logical_net',q['net']),(nlay-1 if q['back'] else 0)
            # Even unused pads and floating fills add copper for the thermal model.
            regions[key].append(q['shape'])
            if p.fit and q['net']:
                elec[key].append(((p.ref,q['pin']),q['xy'],.22*sh.minimum_clearance(q['shape']) if q['shape'].geom_type!='Polygon' else
                                  min(.85,.68*sh.Point(q['xy']).distance(q['shape'].boundary))))
    for tr in d.board.GetTracks():
        net=tr.GetNetname()
        if isinstance(tr,pcb.PCB_VIA):
            pt=xy(tr.GetPosition());hole=tr.GetDrillValue()/MM
            i=len(vias);vias.append((net,pt,hole))
            for j,layer in enumerate(d.layers):
                r=tr.GetWidth(layer)/MM/2
                need(r-hole/2+1e-6>=d.stack['annulus_mm'],'孔环小于工艺限制')
                if tr.FlashLayer(layer):
                    regions[net,j].append(sh.Point(pt).buffer(r,quad_segs=8))
                    elec[net,j].append((('@'+str(i),j),pt,hole*.5))
        else:
            idx=d.layers.index(tr.GetLayer())
            need(tr.GetWidth()/MM+1.e-6>=d.stack['line_mm'],'走线宽度低于工艺值')
            regions[net,idx].append(copper_shape(tr,tr.GetLayer()))
    for z in d.board.Zones():
        if z.GetIsRuleArea():continue
        for j,layer in enumerate(d.layers):
            if not z.IsOnLayer(layer):continue
            need(z.GetMinThickness()/MM>=d.stack['line_mm']-1e-6,'铺铜最小宽度不达标')
            ps=z.GetFilledPolysList(layer)
            if ps is not None:regions[z.GetNetname(),j].extend(polygonset(ps))
    metal={}
    for key,g in regions.items():
        whole=sh.union_all(g,grid_size=.0005)
        if not whole.is_empty:metal[key]=whole
    thermal=coverage(d,metal)
    if hasattr(d,'island_names'):_partition(d,metal,elec,vias)
    return metal,elec,vias,thermal

def _partition(d,metal,elec,vias):
    """Independently reconstruct copper components and compare with KiCad's pad islands."""
    from scipy.cluster.hierarchy import DisjointSet
    for net,names in d.island_names.items():
        # Through-via contacts at different layers share a barrel. All other
        # unions below require physical contact with the same sheet polygon.
        forest=DisjointSet()
        polygons={}
        contacts=[]
        for j in range(len(d.layers)):
            key=net,j
            if key not in metal:continue
            faces=list(poly_iter(metal.pop(key)))
            for i,shape in enumerate(faces):
                polygons[j,i]=shape
                forest.add((j,i))
            for contact in elec.pop(key,[]):
                ident,pt,_=contact
                matches=[i for i,shape in enumerate(faces) if sh.contains_xy(shape,*pt)]
                if len(matches)!=1:raise Unsettled('铜岛电极定位需复核 '+net)
                face=j,matches[0]
                contacts.append((face,contact))
                if ident[0].startswith('@'):
                    forest.add(ident[0])
                    forest.merge(face,ident[0])
        labels={}
        used={}
        for face,(ident,pt,radius) in contacts:
            if ident[0].startswith('@'):continue
            native=names.get('.'.join(ident))
            root=forest[face]
            if native is None or labels.setdefault(root,native)!=native or used.setdefault(native,root)!=root:
                raise Unsettled('原生焊盘岛与重建铜网不一致 '+net)
        pieces=defaultdict(list)
        for face,poly in polygons.items():
            pieces[labels.get(forest[face],net),face[0]].append(poly)
        for key,rows in pieces.items():
            metal[key]=rows[0] if len(rows)==1 else sh.MultiPolygon(rows)
        for face,contact in contacts:
            alias=labels.get(forest[face],net)
            elec[alias,face[0]].append(contact)
            ref=contact[0][0]
            if ref.startswith('@'):
                i=int(ref[1:])
                vias[i]=(alias,*vias[i][1:])

def coverage(d,metal):
    nlay=len(d.layers)
    # Enforce minimum inter-net spacing separately from the file's own project rules.
    mounting=[sh.Point(m) for m in d.cat.fit['mounts_mm']]
    by_layer=[]
    for j in range(nlay):
        nets=[(s,p) for (s,idx),p in metal.items() if idx==j]
        polys=[g for s,g in nets]
        if polys:
            tree=sh.STRtree(polys)
            for a,b in tree.query(polys,predicate='dwithin',distance=d.stack['gap_mm']-.006).T:
                if a>=b or not nets[a][0] or not nets[b][0]:continue
                pair={nets[a][0],nets[b][0]}
                reported=getattr(d,'structure',{}).get('evidence',{}).get('regions',[])
                if any(row['rule']=='clearance' and set(row['nets'])==pair
                       and row.get('layer')==d.board.GetLayerName(d.layers[j]) for row in reported):
                    # A positive air gap is a manufacturing defect only. Never
                    # merge conductors or infer a short from a process limit.
                    if polys[a].distance(polys[b])>0:continue
                raise Unsettled('KiCad 与重建铜网间距判据不一致，复核 '+str((j,*sorted(pair))))
            all_cu=sh.union_all(polys,grid_size=.0005)
            if j in (0,nlay-1):
                need(all(all_cu.distance(m)>=d.cat.fit['head_r_mm']-.0005 for m in mounting),'螺帽区域有外层铜')
            need(d.outline.buffer(-d.stack['edge_mm']+.009).covers(all_cu),'铜离板边过近或超出板形')
        else:all_cu=sh.Polygon()
        by_layer.append(all_cu)
    return by_layer

def extract(d,fine=False):
    return from_regions(d,geometry(d),fine)

def from_regions(d,regions,fine=False):
    """Reduce a checked set of layer polygons and contacts to a port network."""
    metal,elec,vias,thermal=regions
    thickness=np.array([d.stack['outer_um']]+[d.stack['inner_um']]*(len(d.layers)-2)+[d.stack['outer_um']])*1e-6
    z=np.r_[0,np.cumsum(1.e-3*np.asarray(d.stack['dielectrics_mm'])+(thickness[1:]+thickness[:-1])/2)]
    triangles=0;links=[];summary=[];pinloc={};conductors=[]
    bynet=defaultdict(list)
    for key,cs in elec.items():
        if key[0]:bynet[key[0]].extend((idx,pt,key[1]) for idx,pt,r in cs)
    for net,pts in bynet.items():
        pins=sorted(set(k for k,pt,j in pts if not k[0].startswith('@')))
        for k,pt,j in pts:pinloc[k]=(*pt,float(z[j]*1000))
        if len(pins)<2:continue
        ids={k:i for i,k in enumerate(pins)}
        for k,pt,j in pts:ids.setdefault(k,len(ids))
        N=len(ids);Y=np.zeros((N,N))
        field=Conductor(net,pins,N)
        for j,layer in enumerate(d.layers):
            key=net,j
            group=elec.get(key,[])
            if not group:continue
            for region in poly_iter(metal[key]):
                sh.prepare(region)
                cs=[q for q in group if sh.contains_xy(region,*q[1])]
                if len(cs)<2:continue
                # A filled via in a pad can occupy the same injection point. Treat its barrel as an equipotential.
                uniq={};nodes=[];chosen=[]
                for q in cs:
                    p=ids[q[0]]
                    # This loop is already limited to a single net, layer
                    # and connected polygon. Keep distinct islands separate.
                    at=next((pt for pt in uniq if math.dist(pt,q[1])<=INJECTION_MM),None)
                    if at is not None:
                        a=uniq[at]
                        if a!=p:
                            Y[a,a]+=1e6;Y[p,p]+=1e6;Y[a,p]-=1e6;Y[p,a]-=1e6
                            field.branch(a,p,j,q[1],1e6)
                    else:
                        uniq[q[1]]=p
                        nodes.append(p);chosen.append(q)
                if len(nodes)<2:continue
                G,count=sheet(region,chosen,.65 if fine else 1.4,(field,nodes,j,thickness[j]/RHO))
                triangles+=count
                G*=thickness[j]/RHO
                np.add.at(Y,(np.array(nodes)[:,None],np.array(nodes)[None,:]),G)
        for i,(vnet,pt,diam) in enumerate(vias):
            if vnet!=net:continue
            connected=[(j,ids['@'+str(i),j]) for j in range(len(z)) if ('@'+str(i),j) in ids]
            for (j,a),(k,b) in zip(connected,connected[1:]):
                g=math.pi*(diam*.001+PLATE)*PLATE/(RHO*(z[k]-z[j]))
                Y[a,a]+=g;Y[b,b]+=g;Y[a,b]-=g;Y[b,a]-=g
                field.barrel(a,b,j,k,pt,z,g)
        count,labels=connected_components(sp.csr_matrix(np.abs(Y)>1.e-9),directed=False)
        m=len(pins)
        if count>1:
            if len(set(labels[:m]))>1:raise Unsettled('DRC 与铜路连通性不一致，复核 '+net)
            keep=labels==labels[0];Y=Y[keep][:,keep]
        L=boundary(sp.csr_matrix(Y),m)
        # Eliminate constant-mode numerical leakage. The Schur complement of a
        # passive sheet is symmetric. Tiny positive off-diagonals are monitored.
        off=-.5*(L+L.T);np.fill_diagonal(off,0)
        delta=max(0.,float(-off.min()/max(off.max(),1.e-10)))
        if delta>.015:raise Unsettled('请细化网格，端口矩阵非无源 '+net)
        off=np.maximum(off,0)
        lap=np.diag(off.sum(axis=1))-off
        try:
            inv=np.linalg.inv(lap[1:,1:])
        except np.linalg.LinAlgError as e:raise Unsettled('铜网奇异 '+net) from e
        pathmax=float(np.diag(inv).max()*1000)
        if pathmax<=0 or not math.isfinite(pathmax):raise Unsettled('铜阻非正 '+net)
        summary.append(dict(net=net,ports=m,reference='.'.join(pins[0]),max_to_reference_mohm=pathmax,projection=delta))
        field.linked=np.triu(off,1)>1.e-7
        field.ia,field.ib=np.where(field.linked)
        field.span=slice(len(links),len(links)+len(field.ia))
        conductors.append(field)
        for a,b in zip(field.ia,field.ib):
            links.append((pins[a],pins[b],float(1/off[a,b])))
    return dict(links=links,summary=summary,triangles=triangles,via=vias,metal=thermal,pinloc=pinloc,
                thickness=thickness,depth=z,conductors=conductors)
