"""Reduce filled conductors to connected current paths. FasterHenry solves the partial inductances.
The mesh is a local comparison model, not a distributed RF solve of the whole board.
"""
import hashlib,json,math,os,subprocess,tempfile
from pathlib import Path
from collections import defaultdict
import numpy as np
import shapely as sh
from scipy import sparse
from scipy.spatial import cKDTree
from scipy.sparse.csgraph import dijkstra
from formal import Unsettled

BIN=Path(__file__).resolve().parent/'edge_bin/fasterhenry'
DIGEST='fc6b506f3c73687c95fb5d3618dbbb9a8b937ac17586e53c65c71906f6b6eae6'
FREQ=1.e7

def solver(directory):
    exe=Path(directory)/'fasterhenry'
    data=BIN.read_bytes()
    if hashlib.sha256(data).hexdigest()!=DIGEST:raise Unsettled('PEEC 求解器校验失败')
    exe.write_bytes(data)
    exe.chmod(0o700)
    return exe

def peec(legs,exe):
    # A series of connected copper paths, shorted AC-wise inside the components.
    # All directional legs share one magnetic solution, so mutual terms enter with sign.
    lines=['.units mm','.default sigma=58000']
    ports=[];last=None
    n=0
    for pieces in legs:
        if not pieces:continue
        for j,(a,b,w,h,via) in enumerate(pieces):
            def node(k,pt):return f'n{k} x={pt[0]:.11g} y={pt[1]:.11g} z={pt[2]:.11g}'
            if j==0:
                lines.append(node(n,a))
                first=n
            else:n=last
            lines.append(node(n+1,b))
            lines.append(f'e{n} n{n} n{n+1} w={w:.10g} h={h:.10g}'+(' wx=1 wy=0 wz=0' if via else ''))
            last=n+1
            n+=2
        ports.append((first,last))
    if not ports: return dict(L_nH=0.,R_mOhm=0.,segments=0,vias=0,length_mm=0.)
    lines.extend(f'.external n{a} n{b}' for a,b in ports)
    lines.extend([f'.freq fmin={FREQ} fmax={FREQ} ndec=1','.end'])
    rows=[row for part in legs for row in part]
    if len(rows)>1400:raise Unsettled('本地换流路径过长，需要更大 PEEC 网格')
    deck=exe.parent/'loop.inp'
    deck.write_text('\n'.join(lines)+'\n',encoding='ascii')
    try:
        p=subprocess.run([exe,'run',deck],cwd=exe.parent,capture_output=True,timeout=20,
                         env={**os.environ,'RAYON_NUM_THREADS':'1'})
        if p.returncode:raise Unsettled('PEEC 求解失败 '+p.stderr.decode(errors='replace')[-340:])
        raw=json.loads(p.stdout)
        mat=raw['impedance_ohm'][0]
        l=math.fsum(z['im'] for row in mat for z in row)*1.e9/(2*math.pi*FREQ)
        r=math.fsum(z['re'] for row in mat for z in row)*1.e3
        if not (0<l<1.e9 and 0<r<1.e10) or raw['provenance']['counts']['segments']!=len(rows):
            raise Unsettled('PEEC 端口值无效')
    except (OSError,subprocess.SubprocessError,KeyError,ValueError,TypeError) as er:
        raise Unsettled('PEEC 结果不完整 '+str(er)) from er
    return dict(L_nH=l,R_mOhm=r,segments=len(rows),vias=sum(int(x[4]) for x in rows),
                length_mm=math.fsum(math.dist(a,b) for a,b,*_ in rows))

class Field:
    """One routability graph per net, based on the actual filled polygons and plated barrels."""
    def __init__(self,d,cu):
        if '_peec_data' not in cu:
            from copper import geometry
            metal,elec,vias,_=geometry(d)
            pins={p:key[0] for key,contacts in elec.items() for p,_,_ in contacts if not p[0].startswith('@')}
            cu['_peec_data']=dict(metal=metal,elec=elec,vias=vias,pins=pins,nets={},paths={},loops={})
        self.__dict__.update(cu['_peec_data'])
        self.z=cu['depth']*1.e3
        self.h=cu['thickness']*1.e3
        self.work=tempfile.TemporaryDirectory()
        self.exe=solver(self.work.name)
    def graph(self,net):
        xy=[];layer=[];keys={};pairs=[];weights=[]
        rings=defaultdict(list)
        layers={}
        for l,h in enumerate(self.h):
            region=self.metal.get((net,l))
            if region is None: continue
            contacts=self.elec.get((net,l),[])
            if not contacts:continue
            sh.prepare(region)
            tri=sh.get_parts(sh.constrained_delaunay_triangles(sh.segmentize(region,1.0)))
            if not len(tri):continue
            v=sh.get_coordinates(tri).reshape((-1,4,2))
            coords,ix=np.unique((.5*(v[:,:-1]+v[:,1:])).reshape(-1,2),axis=0,return_inverse=True)
            ix=ix.reshape(-1,3)
            edges=np.vstack([ix[:,[0,1]],ix[:,[1,2]],ix[:,[2,0]]])
            # A pad/via is connected only to its own triangle(s) on its physical layer.
            points=np.array([q[1] for q in contacts])
            ids,faces=sh.STRtree(tri).query(sh.points(points),predicate='intersects')
            attach=np.stack([np.repeat(ids+len(coords),3),ix[faces].ravel()],axis=1)
            off=len(xy)
            for i,(p,_,_) in enumerate(contacts):
                idx=off+len(coords)+i
                keys[p]=idx
                if p[0].startswith('@'):rings[p[0]].append((l,idx))
            local=np.vstack((coords,points))
            edges=np.vstack([edges,attach])
            kd=cKDTree(sh.get_coordinates(sh.segmentize(region.boundary,.10)))
            layers[l]=(region,kd)
            a,b=local[edges[:,0]],local[edges[:,1]]
            w=np.clip(2*kd.query((a+b)*.5)[0],.06,3.2)
            cost=np.linalg.norm(a-b,axis=1)*(1+.16*np.sqrt(.035/h)/w)
            pairs.append(off+edges);weights.append(np.maximum(1.e-8,cost))
            xy.extend(local);layer.extend([l]*len(local))
        via={}
        for ring,cs in rings.items():
            hole=self.vias[int(ring[1:])][2]
            for (j,i),(k,m) in zip(cs,cs[1:]):
                w=math.sqrt(math.pi*(hole+.025)*.025)
                via[i,m]=via[m,i]=w
                pairs.append(np.array([[i,m]]));weights.append(np.array([(self.z[k]-self.z[j])*(1+.16/w)]))
        ij=np.concatenate(pairs)
        cost=sparse.csr_matrix((np.concatenate(weights),ij.T),shape=(len(xy),)*2)
        return keys,cost,np.asarray(xy),layer,layers,via
    def route(self,start,stop):
        if (start,stop) in self.paths:return self.paths[start,stop]
        if start==stop:return []
        net=self.pins.get(start)
        if not net or self.pins.get(stop)!=net:raise ValueError('端子不在同一铜网 '+str((start,stop)))
        if net not in self.nets:self.nets[net]=self.graph(net)
        keys,cost,xy,layer,layers,via=self.nets[net]
        src,dest=keys[start],keys[stop]
        dist,prev=dijkstra(cost,directed=False,indices=src,return_predecessors=True)
        if not np.isfinite(dist[dest]):raise Unsettled('PEEC 连通与直流网格不一致 '+str((start,stop)))
        nodes=[dest]
        while nodes[-1]!=src:nodes.append(int(prev[nodes[-1]]))
        nodes.reverse()
        pieces=self.pieces(nodes,self.nets[net])
        self.paths[start,stop]=pieces
        self.paths[stop,start]=[(b,a,w,h,v) for a,b,w,h,v in reversed(pieces)]
        return pieces
    def pieces(self,nodes,geometry):
        keys,cost,xy,layer,layers,via=geometry
        def xyz(i):return (*map(float,xy[i]),float(self.z[layer[i]]))
        pieces=[]
        k=0
        while k<len(nodes)-1:
            i=nodes[k];l=layer[i]
            if layer[nodes[k+1]]!=l:
                j=nodes[k+1];w=via[i,j]
                pieces.append((xyz(i),xyz(j),w,w,True));k+=1;continue
            m=k+1
            region,kd=layers[l]
            while m+1<len(nodes) and layer[nodes[m+1]]==l and m-k<96:m+=1
            # Simplify only if copper completely covers the chord. Keep bends around plane voids.
            while m>k+1:
                candidate=sh.LineString([xy[i],xy[nodes[m]]])
                if sh.covers(region,candidate):break
                m-=1
            j=nodes[m]
            length=math.dist(xy[i],xy[j])
            if length>1e-7:
                raw=np.linspace(xy[i],xy[j],max(3,math.ceil(length/.12)+1))
                w=np.clip(2*kd.query(raw)[0],.06,3.2)
                width=1./np.mean(1./w)
                pieces.append((xyz(i),xyz(j),float(width),float(self.h[l]),False))
            k=m
        return pieces
    def loop(self,pairs):
        pairs=tuple(pairs)
        if pairs not in self.loops:self.loops[pairs]=peec([self.route(a,b) for a,b in pairs],self.exe)
        return self.loops[pairs].copy()

    def _tree(self,pins):
        # Retain the union of routes to a bridge pad. Shared trunks are meshed once.
        net=self.pins[pins[0]]
        if net not in self.nets:self.nets[net]=self.graph(net)
        geometry=self.nets[net]
        keys,cost=geometry[:2]
        terminals={keys[k]:k for k in pins}; root=keys[pins[0]]
        dist,prev=dijkstra(cost,directed=False,indices=root,return_predecessors=True)
        used={root}
        branches=defaultdict(list)
        for n in terminals:
            if not np.isfinite(dist[n]):raise Unsettled('PEEC 走线与端口不通')
            while n not in used:
                used.add(n)
                j=int(prev[n]); branches[j].append(n); n=j
        segments=[]
        stops=set(terminals).union(i for i,v in branches.items() if len(v)>1)
        for n in sorted(stops):
            if n==root:continue
            path=[n]
            while True:
                node=int(prev[path[-1]]);path.append(node)
                if node in stops:break
            segments.append((path[-1],n,self.pieces(path[::-1],geometry)))
        return terminals,segments
    def network(self,groups):
        deck=['.units mm','.default sigma=58000']
        ends={};ports=[];via_n=0;count=0;next_node=0
        for pins in groups:
            if len(pins)<2:continue
            terminals,segments=self._tree(pins)
            known={}
            def new(node,xyz):
                nonlocal next_node
                if node is not None and node in known:return known[node]
                next_node+=1
                if node is not None:known[node]=next_node
                x,y,z=xyz
                deck.append(f'n{next_node} x={x:.11g} y={y:.11g} z={z:.11g}')
                return next_node
            equal=[]
            for a,b,pieces in segments:
                if not pieces:
                    equal.append((a,b));continue
                last=new(a,pieces[0][0])
                for j,(_,xyz,w,h,via) in enumerate(pieces):
                    nxt=new(b if j==len(pieces)-1 else None,xyz)
                    count+=1;via_n+=int(via)
                    deck.append(f'e{count} n{last} n{nxt} w={w:.10g} h={h:.10g}'+(' wx=1 wy=0 wz=0' if via else ''))
                    last=nxt
            for a,b in equal:
                if a in known and b in known:deck.append(f'.equiv n{known[a]} n{known[b]}')
                elif a in known:known[b]=known[a]
                elif b in known:known[a]=known[b]
                else:raise Unsettled('PEEC 等势端口退化')
            for n,p in terminals.items():ends[p]=known[n]
            ports.extend((p,pins[0]) for p in pins[1:])
        if not ports or count>2200 or len(ports)>180:raise Unsettled('PEEC 局部网络尺寸超限')
        deck.extend(f'.external n{ends[p]} n{ends[q]}' for p,q in ports)
        deck.extend([f'.freq fmin={FREQ} fmax={FREQ} ndec=1','.end'])
        directory=self.exe.parent
        inp=directory/'edges.inp'
        inp.write_text('\n'.join(deck)+'\n',encoding='ascii')
        try:
            cmd=[self.exe,'run',inp,'--spice','edges.cir']
            p=subprocess.run(cmd,cwd=directory,capture_output=True,timeout=30,env={**os.environ,'RAYON_NUM_THREADS':'1'})
            if p.returncode:raise Unsettled('PEEC 多端口求解失败 '+p.stderr.decode(errors='replace')[-380:])
            raw=json.loads(p.stdout)
            matrix=raw['impedance_ohm'][0]
            if len(matrix)!=len(ports):raise Unsettled('PEEC 多端口维度错误')
            L=np.asarray([[z['im'] for z in row] for row in matrix])*1.e9/(2*math.pi*FREQ)
            if not np.isfinite(L).all() or np.linalg.eigvalsh(L)[0]<-1.e-6:raise Unsettled('多端口电感矩阵不是半正定')
            self.resistance=np.asarray([[z['re'] for z in row] for row in matrix])
            return ports,L,(directory/'edges.cir').read_text('ascii'),dict(ports=len(ports),filaments=count,via_sections=via_n)
        except (OSError,subprocess.SubprocessError,KeyError,ValueError,TypeError) as e:
            raise Unsettled('PEEC 多端口输出无效 '+str(e)) from e
