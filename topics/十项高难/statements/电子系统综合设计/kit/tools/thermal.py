"""Multilayer finite-volume board and junction network. SI nodal balances via SciPy SuperLU."""
import numpy as np,math
import shapely as sh
from scipy import sparse as sp
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree
from formal import Incomplete,Unsettled
from wirefield import Spatial,Field

class Thermal:
    def __init__(self,d,cu,fine=False):
        self.d=d;self.cu=cu
        pitch=1.55 if fine else 2.4
        n=math.ceil(88/pitch);h=88/n
        xs=(np.arange(n)+.5)*h-44.
        X,Y=np.meshgrid(xs,xs)
        x,y=X.ravel(),Y.ravel()
        squares=sh.box(x-h/2,y-h/2,x+h/2,y+h/2)
        outline=d.outline.difference(sh.union_all([sh.Point(p.at).buffer(1.7) for p in d.byref if p.kind=='mount']))
        domain=sh.intersection(squares,outline)
        ok=sh.area(domain)>.001
        pieces=domain[ok];self.areas=area=sh.area(pieces)*1.e-6
        self.x=x[ok];self.y=y[ok];self.pitch=h
        self.tree=tree=cKDTree(np.stack((self.x,self.y),axis=1))
        M=len(pieces);L=len(cu['metal'])
        self.M=M;self.L=L
        self.pieces=pieces
        self.tim=[]
        self.contacts={}
        cu['spatial']=Spatial(cu,tree,M)
        adj=tree.query_pairs(h+1e-6,output_type='ndarray')
        a,b=adj.T
        xmid=.5*(self.x[a]+self.x[b]);ymid=.5*(self.y[a]+self.y[b])
        dx=.5*(self.y[b]-self.y[a]);dy=.5*(self.x[a]-self.x[b])
        edges=sh.linestrings(np.stack((np.stack((xmid-dx,ymid-dy),axis=1),np.stack((xmid+dx,ymid+dy),axis=1)),axis=1))
        widths=sh.length(sh.intersection(edges,outline))
        mats=cu['metal'];t=cu['thickness']
        lo=np.asarray(d.stack['dielectrics_mm'])*.001
        self.parts=[p for p in d.byref if p.kind not in ('mount','tim','port')]
        self.refs={p.ref:L*M+j for j,p in enumerate(self.parts)}
        N=L*M+len(self.parts)
        self.N=N
        self.capacity=np.zeros(N)
        self.ambient=np.zeros(N);self.sink=np.zeros(N)
        row=[];col=[];coef=[]
        def couple(i,j,g):
            ii,jj,gg=np.broadcast_arrays(i,j,g)
            row.extend(ii.ravel());col.extend(jj.ravel());coef.extend(gg.ravel())
        # In-plane conduction uses the actual copper intercept on the common face.
        # Through-plane conduction follows the specified dielectric and plated barrels.
        for z,metal in enumerate(mats):
            span=.5*((lo[z-1] if z else 0)+(lo[z] if z<L-1 else 0))
            sh.prepare(metal)
            cuw=np.zeros(len(edges))
            ca=np.zeros(M)
            if not metal.is_empty:
                # clip locally instead of intersecting thousands of times with one large union
                gu=sh.get_parts(metal)
                gt=sh.STRtree(gu)
                idx,jdx=gt.query(edges)
                np.add.at(cuw,idx,sh.length(sh.intersection(gu[jdx],edges[idx])))
                idx,jdx=gt.query(pieces)
                np.add.at(ca,idx,sh.area(sh.intersection(gu[jdx],pieces[idx]))*1e-6)
            couple(a+M*z,b+M*z,(.32*span*widths+385*t[z]*np.minimum(widths,cuw))/h)
            self.capacity[M*z:M*(z+1)]+=area*1.86e6*span+ca*3.45e6*t[z]
            if z<L-1:
                via=np.zeros(M)
                for _,pt,hole in cu['via']:
                    cell=tree.query(pt)[1]
                    via[cell]+=math.pi*(hole*.001+25.e-6)*25.e-6
                steps=cu['depth'][z+1]-cu['depth'][z]
                index=M*z+np.arange(M)
                couple(index,index+M,.32*area/lo[z]+385*via/steps)
                self.capacity[index]+=.5*via*steps*3.45e6
                self.capacity[index+M]+=.5*via*steps*3.45e6
        self.ambient[:M]=8.*area
        self.ambient[M*(L-1):L*M]=8.*area
        self.contact_area=0.
        for p in d.byref:
            if p.kind=='tim':
                self.tim.append(p)
                overlap=sh.area(sh.intersection(pieces,p.body))*1e-6
                index=slice((L-1)*M,L*M)
                self.ambient[index]-=8.*overlap
                self.sink[index]+=overlap/(p.par['d']/p.par['k']+p.par['contact'])
                self.contact_area+=sum(overlap)*1e6
            elif p.ref in self.refs:
                c=self.refs[p.ref];z=L-1 if p.back else 0
                land=sh.union_all([q['shape'] for q in p.pads])
                overlap=sh.area(sh.intersection(pieces,land))
                mask=overlap>1e-7
                if not mask.any():raise Incomplete('器件没有可用热连接 '+p.ref)
                couple(c,z*M+np.where(mask)[0],overlap[mask]/overlap[mask].sum()/p.par['jb'])
                self.capacity[c]=p.par['capacity']
                self.ambient[c]=p.body.area*1.e-6*8.0
        self.ambient=np.maximum(0.,self.ambient)
        adj=sp.coo_matrix((coef,(row,col)),shape=(N,N)).tocsr()
        adj=adj+adj.T
        self.K=sp.diags(np.asarray(adj.sum(axis=1)).ravel()+self.ambient+self.sink)-adj
        self.K=self.K.tocsc()
        self.solvers={}
        self.port_index={}
        for p in d.byref:
            for pad in p.pads:
                key=p.ref,pad['pin']
                self.port_index[key]=tree.query(pad['xy'])[1]+(L-1 if p.back else 0)*M
        self.index=[p.ref for p in self.parts]
        # The PCB cells share one limit. Component nodes follow in self.parts order.
        self.margin_limits=np.array([130.,*(p.par['max_C'] for p in self.parts)])
        self.margins={}
        self.last_contact=(self.contact_area,float(self.sink.sum()))
    def contact(self,spec):
        # Ground truth comes from the intersection with the shifted cold plate.
        # A reduced contact pressure on one side changes only its conductance.
        if not isinstance(spec,dict):spec={'scale':spec}
        scale,dx,dy,weak,angle=(float(spec.get(k,v)) for k,v in (
            ('scale',1.),('dx_mm',0.),('dy_mm',0.),('low_side',1.),('angle_deg',0.)))
        key=scale,dx,dy,weak,angle
        if key in self.contacts:return self.contacts[key]
        if not np.isfinite(key).all() or scale<0 or not 0.<weak<=1. or math.hypot(dx,dy)>self.d.cat.fit.get('coldplate_shift_max_mm',.4)+1e-8:
            raise Incomplete('冷板试验参数越界')
        if dx==dy==0 and weak==1:
            result=(key,self.ambient,self.sink*scale,self.contact_area)
        else:
            ri,ro=self.d.cat.fit['coldplate_r_mm']
            center=sh.Point(dx,dy)
            plate=center.buffer(ro,quad_segs=192)-center.buffer(ri,quad_segs=192)
            theta=np.arctan2(self.y-dy,self.x-dx)
            mult=scale*(1.-.5*(1.-weak)*(1.-np.cos(theta-math.radians(angle))))
            air=self.ambient.copy();sink=np.zeros(self.N)
            area=0.;back=slice((self.L-1)*self.M,self.L*self.M)
            for p in self.tim:
                lost=sh.area(sh.intersection(self.pieces,p.body-plate))*1e-6
                overlap=sh.area(sh.intersection(self.pieces,p.body&plate))*1e-6
                air[back]+=8.*lost
                sink[back]+=overlap*mult/(p.par['d']/p.par['k']+p.par['contact'])
                area+=float(overlap.sum()*1e6)
            result=(key,air,sink,area)
        self.contacts[key]=result
        return result
    def power(self,parts,wires):
        watts=np.zeros(self.N)
        for ref,q in parts.items():
            if ref in self.refs:watts[self.refs[ref]]+=q
        cells=self.cu['spatial'].cells
        if len(wires)==len(cells):
            watts[cells]+=wires
        elif np.any(wires):
            raise Incomplete('缺少空间铜损，请在电气测量前构建热网络')
        return watts
    def field(self,T):
        a={ref:float(T[i]) for ref,i in self.refs.items()}
        for p in self.d.byref:
            if p.ref not in a and p.pads:
                a[p.ref]=float(max(T[self.port_index[p.ref,q['pin']]] for q in p.pads))
        return Field(a,T[:self.L*self.M])
    def board_audit(self,T):
        j,cell=divmod(int(np.argmax(T[:self.L*self.M])),self.M)
        return dict(board_C=float(np.max(T[:self.L*self.M])),max_C=float(np.max(T)),contact_mm2=self.last_contact[0],
                    sink_W_K=self.last_contact[1],board_peak=dict(layer=j,x_mm=float(self.x[cell]),y_mm=float(self.y[cell])),
                    grid_nodes=self.N)
    def audit(self,T):
        return dict(self.board_audit(T),parts_C=self.field(T))
    def margin(self,T,sink,stage):
        n=self.L*self.M
        temperatures=np.concatenate(([T[:n].max()],T[n:]))
        span=self.margin_limits-sink
        if not np.all(span>0.):raise Incomplete('冷板温度须低于各节点温限')
        ratios=(temperatures-sink)/span
        i=int(np.argmax(ratios))
        used=max(0.,float(ratios[i]))
        return dict(used=used,ref=self.index[i-1] if i else 'PCB',
                    temperature_C=float(temperatures[i]),limit_C=float(self.margin_limits[i]),
                    sink_C=float(sink),stage=stage)
    def fixed_source(self,q,air,sink,contact,stage):
        """Separate steady observation. Never feed this field back into the mission."""
        previous=self.last_contact
        try:
            T=self.solve(q,air,sink,contact=contact)
            return dict(**self.margin(T,sink,stage),**self.board_audit(T),
                        contact=contact,air_C=air,power_W=float(q.sum()),within_limits=self.safe(T))
        finally:
            self.last_contact=previous
    def observe_margin(self,group,T,sink,stage):
        # Record physical fields only, before any clamp for electrical re-evaluation.
        row=self.margin(T,sink,stage)
        if group not in self.margins or row['used']>self.margins[group]['used']:
            self.margins[group]=row
        # The caller can retain the margin for this load without using a
        # different angle's (or the opposite direction's) group maximum.
        return row
    def solve(self,q,air,sink,old=None,dt=None,contact=1.):
        if (old is None)!=(dt is None):raise ValueError('thermal state/dt mismatch')
        setting,ambient,conduction,area=self.contact(contact)
        self.last_contact=(area,float(conduction.sum()))
        rhs=q+air*ambient+sink*conduction
        key=(dt,setting)
        diag=conduction-self.sink+ambient-self.ambient
        if dt is not None:
            lhs=self.capacity/dt;rhs=rhs+lhs*old;diag=diag+lhs
        if key not in self.solvers:
            if len(self.solvers)>12:self.solvers.clear()
            self.solvers[key]=splu(self.K+sp.diags(diag,format='csc'))
        T=self.solvers[key].solve(rhs)
        err=float(np.max(np.abs(self.K@T+diag*T-rhs)))
        if not np.isfinite(T).all() or err>max(1e-7,1e-9*abs(rhs).max()):raise Unsettled('热网络残差不满足要求')
        return T
    def steady(self,parts,wires,air,sink,contact=1.):
        return self.solve(self.power(parts,wires),air,sink,contact=contact)
    def evolve(self,old,duration,power_fn,air,sink,contact=1.,step=.025):
        n=max(1,math.ceil(duration/step-1.e-8))
        dt=round(duration/n,12)
        T=old;peak=-1e6;served=0.
        for j in range(n):
            q=power_fn(self.field(T))
            T=self.solve(q,air,sink,T,dt,contact)
            peak=max(peak,float(T.max()))
            if self.safe(T):served+=dt
        return T,peak,min(1.,served/duration)
    def safe(self,T):
        return bool(np.max(T[:self.M*self.L])<=130 and
                    all(T[self.refs[p.ref]]<=p.par['max_C'] for p in self.parts))
