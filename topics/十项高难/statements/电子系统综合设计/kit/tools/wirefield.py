"""Copper Joule losses from the same port voltages and P1 elements used by the circuit.

The weighted gradient matrix gives ||A u||² as the irreversible
power.  For a sheet we keep both in-plane derivatives of each triangle,
for a barrel a voltage drop per half layer interval.  The only dense
matrices kept across a PWM sweep have one column per terminal, never one
column per time sample. Temperature changes require a new Schur solve.
"""
from __future__ import annotations
import numpy as np
from scipy import sparse as sp
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import splu
from formal import Unsettled

def resistivity_factor(t):
    return 1. + .00393*(t - 20.)

class Field(dict):
    """Public values remain {ref: temperature}; the private grid lives only in RAM."""
    def __init__(self, parts, grid):
        super().__init__(parts)
        self.grid = grid.copy()

class Conductor:
    def __init__(self, name, pins, size):
        self.name, self.pins, self.nodes = name, pins, size
        self.blocks = []
        self.pairs = []
    def sheet(self, basis, index, nodes, layer, conductance):
        # Merge all vertices of each electrode exactly as in the port extraction.
        inner = int(index.max()+1)-len(nodes)
        table = np.r_[np.asarray(nodes), self.nodes+np.arange(inner)]
        self.nodes += inner
        dofs = table[index[basis.element_dofs.T]]
        grad = np.stack([f[0].grad[:,:,0].T for f in basis.basis], axis=-1)
        grad *= np.sqrt(conductance*basis.dx.sum(axis=1))[:,None,None]
        # Three quadrature sites per triangle. Do not collapse a long triangle
        # to one centroid when it traverses several heat cells.
        xy = np.asarray(basis.global_coordinates()).transpose(1,2,0)
        self.blocks.append((layer, np.repeat(xy,2,axis=0),
                           np.repeat(dofs,2,axis=0), grad.reshape(-1,3)))
    def branch(self, a, b, layer, xy, conductance):
        self.pairs.append((a,b,layer,xy,conductance))
    def barrel(self, a, b, j, k, xy, depth, conductance):
        for z in range(j,k):
            g=2*conductance*(depth[k]-depth[j])/(depth[z+1]-depth[z])
            for layer in (z,z+1):
                if layer==k:n=b
                else:n=self.nodes;self.nodes+=1
                self.branch(a,n,layer,xy,g)
                a=n
    def bind(self, tree, M):
        row=[];col=[];data=[];site=[]
        n=0
        for layer,xy,idx,B in self.blocks:
            where=tree.query(xy[::2])[1]+layer*M
            site.append(np.repeat(where,2,axis=0))
            row.append(np.repeat(np.arange(n,n+len(B)),3))
            col.append(idx.ravel());data.append(B.ravel())
            n+=len(B)
        if self.pairs:
            a,b,lay,xy,g=map(np.asarray,zip(*self.pairs))
            where=tree.query(xy)[1]+lay*M
            site.append(np.repeat(where[:,None],3,axis=1))
            row.append(np.repeat(np.arange(n,n+len(a)),2))
            col.append(np.stack([a,b],axis=1).ravel())
            data.append((np.sqrt(g)[:,None]*[1.,-1.]).ravel())
            n+=len(a)
        if not n:raise Unsettled('铜单元为空 '+self.name)
        A=sp.coo_matrix((np.concatenate(data),(np.concatenate(row),np.concatenate(col))),
                        shape=(n,self.nodes)).tocsr()
        A.eliminate_zeros()
        # Discard isolated copper with no external power source.
        edges=abs(A)
        count,labels=connected_components(edges.T@edges,directed=False)
        self.site=np.concatenate(site)
        if count>1:
            keep=labels==labels[0]
            if not np.all(keep[:len(self.pins)]):raise Unsettled('电热网端口断开 '+self.name)
            A=A[:,keep]
            used=np.diff(A.indptr)>0
            self.site=self.site[used];A=A[used]
        self.A=A
        self.cold=self.solve(None)
        self.missing=np.where(np.triu(~self.linked,1))
    def solve(self, grid):
        A=self.A
        if grid is not None:
            conductivity=1./resistivity_factor(grid[self.site])
            A=A.multiply(np.sqrt(conductivity.mean(axis=1))[:,None]).tocsr()
        m=len(self.pins)
        # Terminal 0 is the reference of this floating net. All subsequent
        # columns impose one volt at one other terminal and ground the rest.
        U=np.zeros((A.shape[1],m-1))
        np.fill_diagonal(U[1:m],1.)
        if A.shape[1]>m:
            K=(A.T@A).tocsc()
            try:U[m:]=-splu(K[m:,m:]).solve(K[m:,1:m].toarray())
            except RuntimeError as e:raise Unsettled('局部热态铜阻消元失败 '+self.name) from e
        return A@U
    def resistances(self, basis):
        G=basis.T@basis
        # Recover the reference row via the constant mode, without subtracting
        # large absolute bus potentials in the energy calculation.
        off=np.empty((len(G)+1,len(G)+1))
        off[1:,1:]=-G
        off[1:,0]=off[0,1:]=G.sum(axis=0)
        np.fill_diagonal(off,0.)
        if not np.isfinite(off).all() or -off.min()>.015*off.max():
            raise Unsettled('局部热态铜网非无源 '+self.name)
        return 1./np.maximum(off[self.ia,self.ib],1.e-10)

class Spatial:
    def __init__(self,cu,tree,M):
        self.links=cu['links']
        self.nets=cu['conductors']
        self.nominal=np.asarray([x[2] for x in self.links])
        for net in self.nets:net.bind(tree,M)
        self.cells=np.unique(np.concatenate([n.site.ravel() for n in self.nets])) if self.nets else np.array([],int)
        for net in self.nets:net.project=np.searchsorted(self.cells,net.site).ravel()
        self.previous=None
    def frame(self,heat):
        grid=getattr(heat,'grid',None)
        if grid is None:return None
        if self.previous is not grid:
            self.warm=[net.solve(grid) for net in self.nets]
            self.previous=grid
        return self.warm

def link_resistances(cu,heat,initial):
    if 'spatial' not in cu:
        return [r*resistivity_factor(.5*(heat.get(a[0],initial)+heat.get(b[0],initial)))
                for a,b,r in cu['links']]
    spatial=cu['spatial']
    frames=spatial.frame(heat)
    if frames is None:return spatial.nominal*resistivity_factor(initial)
    rs=spatial.nominal.copy()
    for net,basis in zip(spatial.nets,frames,strict=True):
        rs[net.span]=net.resistances(basis)
    return rs

def project_heat(deck,volt,means,tail,wireheat,scan_heat,step):
    """Pack heat by spatial cell, conserving the solver's original net totals."""
    if 'spatial' not in deck.cu:return
    spatial=deck.cu['spatial']
    frames=spatial.frame(deck.heat)
    heat=[wireheat]+[r['wire'] for r in scan_heat]
    out=np.zeros((len(heat),len(spatial.cells)))
    for i,net in enumerate(spatial.nets):
        B=net.cold if frames is None else frames[i]
        per_link=np.asarray([q[net.span] for q in heat])
        total=per_link.sum(axis=1)
        if not np.any(total>0):continue
        R=np.array([r for a,b,x,y,r in deck.wire[net.span]])
        m=len(net.pins)
        # Port voltage second moments. Missing pairs correspond to tiny or
        # clipped off-diagonal coefficients and still contribute cross terms.
        dist=np.zeros((len(heat),m,m))
        dist[:,net.ia,net.ib]=per_link*R
        for a,b in zip(*net.missing):
            x=volt(deck.pin[net.pins[a]])-volt(deck.pin[net.pins[b]])
            s=means(x*x)
            dist[0,a,b]=np.mean(s[tail])
            for j,row in enumerate(scan_heat):
                if 'start' in row:
                    start,end=row['start'],row['end']
                else:start,end=j*step,(j+1)*step
                dist[j+1,a,b]=np.mean(s[start:end])
        dist+=dist.transpose(0,2,1)
        v=dist[:,0,1:]
        moments=.5*(v[:,:,None]+v[:,None,:]-dist[:,1:,1:])
        if frames is not None:
            # Power density at a quadrature site is sigma(T) times |grad V|².
            fractions=1./resistivity_factor(deck.heat.grid[net.site])
            fractions/=fractions.sum(axis=1,keepdims=True)
        for k,M in enumerate(moments):
            power=np.einsum('ij,ij->i',B@M,B)
            if frames is None:power/=resistivity_factor(deck.test.get('initial',25.))
            # Roundoff in very small common-mode differences is not a heat source.
            if not np.isfinite(power).all() or power.min()<-1e-8*max(1,total[k]):
                raise Unsettled('铜单元出现负耗散 '+net.name)
            np.maximum(power,0.,out=power)
            raw=float(power.sum())
            if abs(raw-total[k])>max(1e-8,.005*total[k]):
                raise Unsettled('局部铜损与端口不闭合 '+net.name)
            if raw>0 and total[k]>0:
                power*=total[k]/raw
                values=np.repeat(power/3.,3) if frames is None else (fractions*power[:,None]).ravel()
                out[k]+=np.bincount(net.project,weights=values,
                                    minlength=len(spatial.cells))
    for q,spatial_watts in zip(heat,out,strict=True):
        if not np.isclose(sum(q),spatial_watts.sum(),atol=1e-8,rtol=1e-7):
            raise Unsettled('铜热投影功率不守恒')
        q[:]=spatial_watts.tolist()
