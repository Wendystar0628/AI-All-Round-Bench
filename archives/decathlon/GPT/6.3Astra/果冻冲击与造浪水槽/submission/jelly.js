export const dt=1/150
const {hypot,sqrt,sin,cos,abs,min,max,floor,atan2}=Math
const clamp=(x,a,b)=>max(a,min(x,b))
let serial=0
function node(x,y,z,i){
 return {x,y,z,X:x,Y:y,Z:z,vx:0,vy:0,vz:0,ax:x,ay:y,az:z,i,id:serial++,surface:false}
}
const faces=[[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3],[0,2,3,1],[4,5,7,6]]
function build(piece){
 const {cells,gel}=piece, map=new Map,points=new Set,edges=new Set,links=[],polys=[]
 for(const c of cells){
   map.set(c.k,c)
   for(const p of c.p){points.add(p);p.surface=false;p.piece=piece}
 }
 function link(a,b,f){
   const id=min(a.id,b.id)*1000000+max(a.id,b.id)
   if(edges.has(id))return
   edges.add(id)
   let d=hypot(a.X-b.X,a.Y-b.Y,a.Z-b.Z)
   links.push({a,b,d,f,l:0})
 }
 for(let c of cells){
   const p=c.p
   for(let n=0;n<6;n++){
     let delta=[-1,1,-100,100,-10000,10000][n]
     let near=map.get(c.k+delta)
     if(!near){
       let f=faces[n].map(i=>p[i])
       for(const v of f)v.surface=true
       polys.push(f)
     }else if(n%2){
       const bit=1<<(n>>1)
       for(let i of faces[n-1])link(p[i],near.p[i+bit],1.2)
     }
   }
   for(let i=0;i<8;i++)for(let j=0;j<i;j++)link(p[i],p[j],(i^j)==7?1.6:1)
   c.V=volume(p,0,false)
 }
 piece.points=[...points];piece.skin=piece.points.filter(a=>a.surface);piece.polys=polys;piece.links=links
 piece.rest=cells.reduce((s,c)=>s+c.V,0)
 piece.im=points.size/(gel.mass*cells.length/gel.count)
}
// Hexahedral XPBD volume constraint. Averaged opposing face differences
// give the three columns of the deformation gradient (scaled by 4).
function volume(p,target,solve){
 const a=p[0],b=p[1],c=p[2],d=p[3],e=p[4],f=p[5],g=p[6],h=p[7]
 let xx=b.x+d.x+f.x+h.x-a.x-c.x-e.x-g.x,xy=b.y+d.y+f.y+h.y-a.y-c.y-e.y-g.y,xz=b.z+d.z+f.z+h.z-a.z-c.z-e.z-g.z
 let yx=c.x+d.x+g.x+h.x-a.x-b.x-e.x-f.x,yy=c.y+d.y+g.y+h.y-a.y-b.y-e.y-f.y,yz=c.z+d.z+g.z+h.z-a.z-b.z-e.z-f.z
 let zx=e.x+f.x+g.x+h.x-a.x-b.x-c.x-d.x,zy=e.y+f.y+g.y+h.y-a.y-b.y-c.y-d.y,zz=e.z+f.z+g.z+h.z-a.z-b.z-c.z-d.z
 let A=yy*zz-yz*zy,B=yz*zx-yx*zz,C=yx*zy-yy*zx
 let V=xx*A+xy*B+xz*C
 if(!solve)return V
 let D=zy*xz-zz*xy,E=zz*xx-zx*xz,F=zx*xy-zy*xx
 let G=xy*yz-xz*yy,H=xz*yx-xx*yz,I=xx*yy-xy*yx
 let s=(target-V)*.093/(A*A+B*B+C*C+D*D+E*E+F*F+G*G+H*H+I*I+.01)
 for(let i=0;i<8;i++){
   let u=i&1?s:-s,v=i&2?s:-s,w=i&4?s:-s,t=p[i]
   t.x+=A*u+D*v+G*w;t.y+=B*u+E*v+H*w;t.z+=C*u+F*v+I*w
 }
 return V
}
function pudding(x,z,r,height,n,m,harmonic,stiff,mass,color){
 const pts=[],cells=[],gel={x,z,r,height,stiff,mass,color,n,m,count:n*n*m}
 const idx=(i,j,k)=>i+(n+1)*(j+(m+1)*k)
 for(let k=0;k<=n;k++)for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
   let u=i*2/n-1,v=k*2/n-1,t=j/m
   let X=u*sqrt(1-v*v*.5),Z=v*sqrt(1-u*u*.5),d=hypot(X,Z)
   let angle=atan2(Z,X)
   let R=r*(1-(color==1?.29:.175)*t+.045*sin(t*3.14)+(harmonic?.064*cos(angle*harmonic)*d*d:0))
   let h=height*t
   if(j==m){R*=.922;h+=.06*(1-d*d)}
   if(j==0)R*=.958
   pts.push(node(x+X*R,h,z+Z*R,idx(i,j,k)))
 }
 for(let k=0;k<n;k++)for(let j=0;j<m;j++)for(let i=0;i<n;i++){
   let p=Array.from({length:8},(_,l)=>pts[idx(i+(l&1),j+((l>>1)&1),k+(l>>2))])
   cells.push({p,k:i+j*100+k*10000,i,j,b:k,V:0})
 }
 const piece={cells,gel,age:10}
 build(piece);return piece
}
// Cut the deformed voxel adjacency graph at the failed material point.
// Only vertices shared by opposite banks need independent degrees of freedom.
function crack(piece,hit,ratio,bonds,time){
 const {gel,cells}=piece,n=gel.n,m=gel.m
 const cx=clamp(hit.i%(n+1),2,n-2),cz=clamp(floor(hit.i/((m+1)*(n+1))),2,n-2)
 let count=ratio>1.48?5:ratio>1.15?3:2
 let phase=atan2(hit.vz,hit.vx)+.24
 const seams=new Map()
 const sets=Array.from({length:count},()=>[])
 for(const cell of cells){
   let {i,j,b}=cell,u=i+.5-cx+.44*sin(j*.8+b*.5),v=b+.5-cz+.36*cos(i+j*.7)
   const [o,ex,,,ez]=cell.p
   // Advect the prospective crack with local shear of the cell
   let shear=(ex.y-o.y)*v-(ez.y-o.y)*u
   let a=atan2(v,u)+phase+.081*sin(i*3+j*4+b*5)+.19*shear
   sets[floor((a/6.283185307+2)*count)%count].push(cell)
 }
 const large=sets.filter(c=>c.length>12)
 for(let c of sets)if(c.length<=12)large[0].push(...c)
 return large.map(group=>{
   const copy=new Map
   let x=0,z=0
   for(let c of group)c.p=c.p.map(a=>{
     if(!copy.has(a)){
       const p={...a,id:serial++};copy.set(a,p);x+=p.x;z+=p.z
       // Finite propagation speed in material coordinates. The two
       // banks are still held together ahead of the crack tip.
       p.arrival=hypot(p.X-hit.X,p.Y-hit.Y,p.Z-hit.Z)/(23+9*min(2,ratio))
       let arrested=ratio<1.15&&p.Y<gel.height*(.72-3*(ratio-1))
       if(seams.has(a))bonds.push({a:p,b:seams.get(a),gel,until:arrested?Infinity:time+p.arrival})
       else seams.set(a,p)
     }
     return copy.get(a)
   })
   let angle=atan2(z/copy.size-hit.z,x/copy.size-hit.x)
   let speed=clamp((ratio-.94)*5,.38,5.8)
   for(const p of copy.values()){
     let impulse=speed*(.27+.79*p.Y/gel.height+.61/(1+hypot(p.x-hit.x,p.y-hit.y,p.z-hit.z)))
     p.kick=[cos(angle)*impulse,impulse*(.23+.27*p.Y),sin(angle)*impulse]
   }
   let part={cells:group,gel,age:0}
   const V=group.map(c=>c.V)
   build(part)
   group.forEach((c,i)=>c.V=V[i])
   part.rest=V.reduce((a,b)=>a+b,0)
   return part
 })
}
// Initialise the elastic preload under self-weight before a ball is released.
// Depth-dependent compression plus lateral expansion, normalised to the
// measured rest volume of this particular mould.
function preload(q,stiff){
 const {gel:g,points,cells}=q
 const e=min(.23,[.052,.044,.047][g.color]/(stiff*g.stiff))
 for(let p of points){
   let t=p.Y/g.height
   p.y=p.Y*(1-e*(1.55-.55*t*t))
   let spread=1+e*(.62-.59*t)*(g.color==1?1.2:1)
   p.x=g.x+(p.X-g.x)*spread;p.z=g.z+(p.Z-g.z)*spread
 }
 const scale=sqrt(q.rest/cells.reduce((a,c)=>a+volume(c.p,0,false),0))
 for(let p of points){
   p.x=g.x+(p.x-g.x)*scale;p.z=g.z+(p.z-g.z)*scale
   p.ax=p.x;p.ay=p.y;p.az=p.z
 }
}
export class Jelly{
 constructor(params,sound){
   serial=0;this.params=params;this.sound=sound;this.t=0;this.tick=0;this.bonds=[];this.lastStrike=0;this.balls=[];this.queue=[]
   this.pieces=[pudding(0,0,1.77,2.08,12,8,10,1,13,0),pudding(-3.54,-.77,1.22,1.63,9,6,0,.56,6,1),pudding(3.63,-.56,1.24,1.44,9,6,8,2.5,6,2)]
   for(const q of this.pieces)preload(q,params.stiff)
 }
 launch(mode,target=0){
   const {mass,height}=this.params
   const chunks=this.pieces.filter(q=>q.gel.color===target).sort((a,b)=>b.cells.length-a.cells.length)
   const p=chunks[0],{r}=p.gel
   const aim=this.bonds.some(v=>v.gel===p.gel&&v.until===Infinity)?chunks.flatMap(v=>v.points):p.points
   const x=aim.reduce((s,a)=>s+a.x,0)/aim.length,z=aim.reduce((s,a)=>s+a.z,0)/aim.length
   let add=(delay,m,l,dx,dz,vx,vz)=>{
     const radius=.705*(m/3)**.17*(mode==0?1.09:1)
     const top=aim.reduce((s,a)=>max(s,a.y),0)
     this.queue.push({at:this.t+delay,m,x:x+dx*r,y:top+l+radius,z:z+dz,vx,vy:-.6,vz,r:radius,roll:0,rollX:0,spin:0,spinX:0,contacts:[-2,-2,-2]})
   }
   if(mode==0)add(0,mass,height,0,0,0,0)
   if(mode==1){add(0,mass*.55,height*.78,-.28,.15,-.24,.15);add(.62,mass*.92,height*.86,.25,-.06,.45,-.08);add(1.3,mass*2.35,height*1.18+clamp((2.6-height)*.51,0,.72),-.015,.06,0,.05)}
   if(mode==2)add(0,mass,height,-.31,.03,2.60/sqrt(height/3),.24)
   this.queue.sort((a,b)=>a.at-b.at)
   this.spawn()
 }
 spawn(){
   // If the user releases a second ball at exactly the same point,
   // stack it above the occupied space before the contact solve.
   while(this.queue.length&&this.queue[0].at<=this.t+1e-6){
     const b=this.queue.shift()
     for(let pass=0;pass<=this.balls.length;pass++){
       let old=b.y
       for(let a of this.balls){
         let d=(a.r+b.r)**2-(a.x-b.x)**2-(a.z-b.z)**2
         if(d>0&&(a.y-b.y)**2<d-1e-7)b.y=a.y+sqrt(d)+.005
       }
       if(old===b.y)break
     }
     this.balls.push(b)
   }
 }
 sample(alpha){
   if(alpha>=1)return this
   const balls=this.balls.map(b=>b.ax===undefined?b:{
     ...b,x:b.ax+(b.x-b.ax)*alpha,y:b.ay+(b.y-b.ay)*alpha,z:b.az+(b.z-b.az)*alpha,
     rollX:b.prevRollX+(b.rollX-b.prevRollX)*alpha,roll:b.prevRoll+(b.roll-b.prevRoll)*alpha
   })
   return {balls,pieces:this.pieces,alpha}
 }
 step(){
  const {params,pieces,balls}=this
  this.spawn()
  this.t+=dt;this.tick++
  for(let b of balls){
    b.ax=b.x;b.ay=b.y;b.az=b.z;b.prevRoll=b.roll;b.prevRollX=b.rollX
    b.vy-=18*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt
    b.roll+=b.spin*dt;b.rollX+=b.spinX*dt
    if(b.y<b.r){
      if(b.vy<-1)this.sound('metal',-b.vy)
      b.y=b.r;b.vy=b.vy<-.55?-b.vy*.38:0;b.vx*=.974;b.vz*=.974
      b.spin+=.31*(b.vx/b.r-b.spin);b.spinX+=.31*(b.vz/b.r-b.spinX)
    }
    for(let k of ['x','z']){
      let w=(k=='x'?5.97:3.39)-b.r
      if(abs(b[k])>w){b[k]=Math.sign(b[k])*w;b['v'+k]*=-.65}
    }
    for(let a of balls){
      if(a===b)break
      let X=b.x-a.x,Y=b.y-a.y,Z=b.z-a.z,d=hypot(X,Y,Z)||.001
      if(d>=a.r+b.r)continue
      if(X===0&&Y===0&&Z===0)Y=d
      X/=d;Y/=d;Z/=d
      let v=(a.vx-b.vx)*X+(a.vy-b.vy)*Y+(a.vz-b.vz)*Z
      if(v>1)this.sound('metal',v)
      let s=a.m/(a.m+b.m),u=s-1,l=a.r+b.r-d
      v=max(0,v)*1.69
      b.x+=s*l*X;b.y+=s*l*Y;b.z+=s*l*Z;a.x+=u*l*X;a.y+=u*l*Y;a.z+=u*l*Z
      b.vx+=s*v*X;b.vy+=s*v*Y;b.vz+=s*v*Z;a.vx+=u*v*X;a.vy+=u*v*Y;a.vz+=u*v*Z
    }
  }
  let fracture=null
  for(let q of pieces){
   q.age+=dt
   let strength=params.stiff*q.gel.stiff
   let compliance=26/strength
   for(let a of q.points){
     a.ax=a.x;a.ay=a.y;a.az=a.z
     if(q.broken&&a.kick&&q.age>=a.arrival){
       a.vx+=a.kick[0];a.vy+=a.kick[1];a.vz+=a.kick[2];a.kick=null
     }
     a.vy-=18*dt
     a.x+=a.vx*dt;a.y+=a.vy*dt;a.z+=a.vz*dt
   }
   for(let e of q.links)e.l=0
   for(let iter=0;iter<4;iter++){
    let edges=q.links
    for(let i=0;i<edges.length;i++){
     let e=edges[(iter+this.tick)%2?edges.length-1-i:i],{a,b}=e
     let x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,d=sqrt(x*x+y*y+z*z)+1e-9
     let c=compliance*e.f,s=(d-e.d-e.l*c)/(2+c);e.l+=s;s/=d
     a.x+=x*s;a.y+=y*s;a.z+=z*s;b.x-=x*s;b.y-=y*s;b.z-=z*s
    }
    let total=0
    for(let i=0;i<q.cells.length;i++){
      let cell=q.cells[(iter+this.tick)%2?i:q.cells.length-i-1]
      total+=volume(cell.p,cell.V,true)
    }
    // The tabletop constrains expansion downwards. Project residual
    // bulk compression onto the transverse dilation mode of the body.
    if(iter==3&&!q.broken&&total<q.rest*.995){
      let cx=0,cz=0
      for(const a of q.points){cx+=a.x;cz+=a.z}
      cx/=q.points.length;cz/=q.points.length
      let scale=min(.005,.046*(.995-total/q.rest))
      for(const a of q.points){a.x+=(a.x-cx)*scale;a.z+=(a.z-cz)*scale}
    }
    for(let a of q.points){
      if(a.y<0){a.x+=(a.ax-a.x)*.023;a.z+=(a.az-a.z)*.023;a.y=0}
      a.x=clamp(a.x,-5.96,5.96);a.z=clamp(a.z,-3.38,3.38)
    }
    for(let b of balls){
     let radius=b.r+.045
     for(let index=0;index<q.points.length;index++){
      let a=q.points[(iter+this.tick)%2?index:q.points.length-1-index]
      let x=a.x-b.x,y=a.y-b.y,z=a.z-b.z,d=x*x+y*y+z*z
      if(d>=radius*radius)continue
      d=sqrt(d)+1e-9;x/=d;y/=d;z/=d
      let s=(radius-d)/(1+1/(q.im*b.m)),k=s/(q.im*b.m)
      let v=(b.vx-a.vx)*x+(b.vy-a.vy)*y+(b.vz-a.vz)*z
      if(v>2&&this.t-b.contacts[q.gel.color]>.34){
       b.contacts[q.gel.color]=this.t
       this.sound('hit',v);if(!b.last||v>6)this.lastStrike=this.t
       b.last=this.t
       let connected=!q.broken||(q.age>.48&&this.bonds.some(u=>u.gel===q.gel&&u.until===Infinity))
       if(connected&&(!q.shock||q.shock.energy<.5*b.m*v*v)){
        q.shock={a,t:this.t,energy:.5*b.m*v*v}
       }
      }
      // Relax angular slip only at a contact. In flight inertia
      // carries the inlaid band around both horizontal axes.
      const grip=min(.13,5*k)
      b.spin+=grip*((x*(b.vy-a.vy)-y*(b.vx-a.vx))/b.r-b.spin)
      b.spinX+=grip*((z*(b.vy-a.vy)-y*(b.vz-a.vz))/b.r-b.spinX)
      a.x+=s*x;a.y+=s*y;a.z+=s*z
      b.x-=x*k;b.y-=y*k;b.z-=z*k;b.vx-=x*k/dt;b.vy-=y*k/dt;b.vz-=z*k/dt
      if(y<-.15&&b.vx*b.vx+b.vz*b.vz<.048){
        let mu=min(.06,k*7)
        let stick=mu*1.1
        b.vx=Math.sign(b.vx)*max(0,abs(b.vx)*(1-mu)-stick)
        b.vz=Math.sign(b.vz)*max(0,abs(b.vz)*(1-mu)-stick)
      }
      b.y=max(b.r,b.y)
     }
    }
   }
   if(q.shock&&this.t-q.shock.t>.067){
     let strain=0
     for(let {a,b,d} of q.links)strain+=((hypot(a.x-b.x,a.y-b.y,a.z-b.z)/d)-1)**2
     let stress=sqrt(strain/q.links.length)*q.shock.energy**.63*strength**.25
     q.peak=stress
     if(stress>params.tough&&!q.broken)fracture=[q,q.shock.a,stress/params.tough]
     if(q.broken&&stress>params.tough){
       let p=q.shock.a
       for(const join of this.bonds)if(join.gel===q.gel&&join.until===Infinity){
         let u=join.a
         join.until=this.t+hypot(u.X-p.X,u.Y-p.Y,u.Z-p.Z)/36
       }
       this.sound('crack',stress*3)
     }
     q.shock=null
   }
  }
  if(pieces.length>3||this.t>.45)this.collide()
  for(let i=this.bonds.length-1;i>=0;i--){
    const {a,b,until}=this.bonds[i]
    const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z
    if(this.t>=until||x*x+y*y+z*z>.085*params.tough){
      this.bonds.splice(i,1)
      continue
    }
    a.x+=.47*x;a.y+=.47*y;a.z+=.47*z
    b.x-=.47*x;b.y-=.47*y;b.z-=.47*z
  }
  // More viscous loss as the gel cools back to low strain rates.
  const relax=clamp((this.t-this.lastStrike-1.68)*.65,0,1)
  const decay=149.38-6.2*relax
  for(let b of balls)if(b.last&&b.y<2.7&&abs(b.vy)<4)b.vy*=1-.044*relax
  for(let q of pieces){
    for(let a of q.points){
     a.vx=(a.x-a.ax)*decay;a.vy=(a.y-a.ay)*decay;a.vz=(a.z-a.az)*decay
    }
    for(let {a,b} of q.links){
      let x=(a.vx-b.vx)*.006,y=(a.vy-b.vy)*.006,z=(a.vz-b.vz)*.006
      a.vx-=x;a.vy-=y;a.vz-=z;b.vx+=x;b.vy+=y;b.vz+=z
    }
  }
  if(fracture){
   let [q,a,r]=fracture
   let parts=crack(q,a,r,this.bonds,this.t)
   parts.forEach(p=>p.broken=true)
   pieces.splice(pieces.indexOf(q),1,...parts)
   this.sound('crack',r*6)
  }
  for(let b of balls)if(b.last&&b.vy>1.3&&b.ping!=b.last){b.ping=b.last;this.sound('boing',b.vy)}
 }
 collide(){
  let pieces=this.pieces
  for(let q of pieces){
   let l=10,r=-10
   for(let p of q.skin){l=min(p.x,l);r=max(p.x,r)}
   q.l=l;q.r=r
   for(let other of pieces){
    if(other===q)break
    if(other.l>r+.21||other.r<l-.21)continue
    let radius=min(.208,.015+min(q.age,other.age)*1.05)
    for(let a of q.skin){
     if(a.x<other.l-radius||a.x>other.r+radius)continue
     for(let b of other.skin){
       if(this.bonds.length&&other.gel===q.gel&&a.i==b.i)continue
       let x=a.x-b.x,y=a.y-b.y,z=a.z-b.z,d=x*x+y*y+z*z
       if(d>radius*radius||d<1e-12)continue
       let s=(radius/sqrt(d)-1)*.42
       a.x+=x*s;a.y+=y*s;a.z+=z*s;b.x-=x*s;b.y-=y*s;b.z-=z*s
     }
    }
   }
  }
 }
}
