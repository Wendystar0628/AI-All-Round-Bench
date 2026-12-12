struct Particle { p:vec3f, foam:f32, v:vec3f, air:f32 }
struct Cell {v:vec3f,m:f32, old:vec3f,div:f32, solid:f32,diag:f32,near:i32,pad:f32}
struct Ball {p:vec3f,kind:f32,v:vec3f,dip:f32,spin:f32,impact:f32,id:f32,contact:f32}
struct Input {piston:f32,speed:f32,dt:f32,damp:f32, density:vec4f, count:u32,num:u32,t:f32,amp:f32}
@group(0) @binding(0) var<storage,read_write> particles:array<Particle>;
@group(0) @binding(1) var<storage,read_write> sums:array<atomic<i32>>;
@group(0) @binding(2) var<storage,read_write> grid:array<Cell>;
@group(0) @binding(3) var<storage,read_write> pA:array<f32>;
@group(0) @binding(4) var<storage,read_write> pB:array<f32>;
@group(0) @binding(5) var<storage,read_write> balls:array<Ball>;
@group(0) @binding(6) var<storage,read_write> outP:array<vec4f>;
@group(0) @binding(7) var<uniform> cfg:Input;
const NX=96;
const NY=48;
const NZ=28;
const L=NX*NY;
const size=vec3f(96,48,28);
const stride=vec3i(1,NX,L);
const R=2.04;
fn ind(q:vec3i)->i32{
 let v=clamp(q,vec3i(0),vec3i(95,47,27));
 return dot(v,stride);
}
fn center(i:i32)->vec3f{return vec3f(f32(i%NX),f32(i/NX%NY),f32(i/L))+.5;}
fn bed(x:f32)->f32{return clamp((x-55.)*.37,0.,10.);}
fn offs(k:i32)->vec3i{return vec3i(k&1,(k>>1)&1,k>>2);}
fn weight(o:vec3i,f:vec3f)->f32{
 let v=select(1.-f,f,o>vec3i(0));
 return v.x*v.y*v.z;
}
@compute @workgroup_size(128)
fn deposit(@builtin(global_invocation_id) id:vec3u){
 if(id.x>=cfg.num){return;}
 let a=particles[id.x];
 for(var j=0;j<4;j++){
   var pos=a.p-.5;
   var v=0.;
   if(j<3){pos[j]-=.5;v=a.v[j];}
   let q=vec3i(floor(pos));let f=fract(pos);
   for(var k=0;k<8;k++){
     let o=offs(k);
     let w=weight(o,f);
     let i=ind(q+o)*8;
     if(j==3){atomicAdd(&sums[i+6],i32(w*65536.+.5));}
     else{
       atomicAdd(&sums[i+j],i32(w*v*32768.));
       atomicAdd(&sums[i+3+j],i32(w*32768.+.5));
       // Track the separate incoming normal momentum carried by spray.
       if(j==1 && a.air>.48 && v< -1.){
         atomicAdd(&sums[i+7],i32(w*min(-v,7.)*a.air*32768.));
       }
     }
   }
 }
}
fn solid(p:vec3f)->bool{
 return p.x<cfg.piston||p.y<bed(p.x)||p.x>=96.||p.z>=28.||p.z<0.||p.y>=48.;
}
@compute @workgroup_size(128)
fn normalizeGrid(@builtin(global_invocation_id) id:vec3u){
 let i=i32(id.x);let p=center(i);let b=i*8;
 var v=vec3f(0);
 var old=vec3f(0);
 for(var j=0;j<3;j++){
   let w=f32(atomicLoad(&sums[b+3+j]));
   old[j]=select(0.,f32(atomicLoad(&sums[b+j]))/max(1.,w),w>20.);
   var n=p;n[j]+=1.;
   v[j]=old[j];
   if(j==1){
      let landing=f32(atomicLoad(&sums[b+7]))/32768.;
      // Transfer the returning droplet impulse into nearby liquid faces
      // before projecting. Divergence removal sends it out as a ripple.
      v[j]-=cfg.dt*17.+min(.87,.44*landing)*smoothstep(.7,3.6,w/32768.);
   }
   if(solid(p)||solid(n)){v[j]=0.;if(j==0&&p.x<cfg.piston&&n.x>=cfg.piston){v.x=cfg.speed;}}
 }
 let mass=f32(atomicLoad(&sums[b+6]))/524288.;
 var nearest=-1;
 var dist=21.;
 for(var j=0u;j<cfg.count;j++){
   let d=p-balls[j].p;
   if(dot(d,d)<dist){dist=dot(d,d);nearest=i32(j);}
 }
 let s=select(0.,1.,solid(p));
 grid[i]=Cell(v,mass,old,0.,s,0.,nearest,0.);
 if(s>0.||mass<.25){pA[i]=0.;}
}
@compute @workgroup_size(128)
fn divergence(@builtin(global_invocation_id) id:vec3u){
 let i=i32(id.x);let p=center(i);
 if(grid[i].solid>0.||grid[i].m<.25){grid[i].diag=0.;return;}
 let v=grid[i].v;
 var div=v.x+v.y+v.z;
 var diag=6.;
 for(var j=0;j<3;j++){
   let d=stride[j];
   if(p[j]<1.){diag-=1.;}
   else{div-=grid[i-d].v[j];diag-=grid[i-d].solid;}
   if(p[j]>size[j]-1.){diag-=1.;}else{diag-=grid[i+d].solid;}
 }
 let m=grid[i].m;
 // A two-sided density correction in the interior prevents secular rise.
 // At the interface low mass is expected and must not create suction.
 let cover=smoothstep(.78,.97,grid[min(i+NX,L*NZ-1)].m);
 let bulk=cover*smoothstep(.52,.88,m)*select(1.,.035,grid[i].near>=0);
 let bias=clamp(m-1.005,0.,1.)*1.45-min(.12,max(0.,.991-m))*.087*bulk;
 grid[i].div=bias-div;grid[i].diag=1./max(1.,diag);
}
fn pressure(i:i32,A:bool)->f32{
 let w=grid[i].diag;if(w==0.){return 0.;}
 let p=center(i);
 var sum=grid[i].div;
 for(var j=0;j<3;j++){
  let d=stride[j];
  if(A){
    if(p[j]>=1.){sum+=pA[i-d];}
    if(p[j]<size[j]-1.){sum+=pA[i+d];}
  }else{
    if(p[j]>=1.){sum+=pB[i-d];}
    if(p[j]<size[j]-1.){sum+=pB[i+d];}
  }
 }
 var old=0.;if(A){old=pA[i];}else{old=pB[i];}
 return mix(old,sum*w,.86);
}
@compute @workgroup_size(128)
fn relaxA(@builtin(global_invocation_id) id:vec3u){pB[id.x]=pressure(i32(id.x),true);}
@compute @workgroup_size(128)
fn relaxB(@builtin(global_invocation_id) id:vec3u){pA[id.x]=pressure(i32(id.x),false);}
@compute @workgroup_size(128)
fn project(@builtin(global_invocation_id) id:vec3u){
 let i=i32(id.x);let p=center(i);if(grid[i].solid>0.){return;}
 var v=grid[i].v;
 for(var j=0;j<3;j++){
   let n=i+stride[j];
   if(p[j]<size[j]-1.&&grid[n].solid==0.){
     v[j]+=pA[i]-pA[n];
   }
 }
 grid[i].v=clamp(v,vec3f(-16),vec3f(16));
}
@compute @workgroup_size(128)
fn advect(@builtin(global_invocation_id) id:vec3u){
 if(id.x>=cfg.num){return;}
 var a=particles[id.x];
 if(cfg.t<=cfg.dt){
    outP[id.x+cfg.num]=vec4f((a.p-vec3f(48,0,14))*.125,0.);
 }else{
    outP[id.x+cfg.num]=outP[id.x];
 }
 let mid=ind(vec3i(a.p));
 var pic=vec3f(0);var change=vec3f(0);
 var mass=0.;var gradient=vec3f(0);
 for(var j=0;j<4;j++){
   var pos=a.p-.5;if(j<3){pos[j]-=.5;}
   let q=vec3i(floor(pos));let f=fract(pos);
   for(var k=0;k<8;k++){
     let o=offs(k);
     let i=ind(q+o);
     let w=weight(o,f);
     if(j==3){
       let m=grid[i].m;
       mass+=w*m;
       gradient+=(vec3f(o)-f)*w*max(m-.85,0.);
     }else{
       pic[j]+=w*grid[i].v[j];
       change[j]+=w*(grid[i].v[j]-grid[i].old[j]);
     }
   }
 }
 let dt=cfg.dt;
 let ballistic=a.v-vec3f(0,17.*dt,0);
 let blend=smoothstep(.055,.34,mass);
 var v=mix(ballistic,mix(a.v+change,pic,.043),blend)*cfg.damp;
 // Forward transport in the crest from the upper part of the drive stroke
 let drive=smoothstep(2.3,4.7,cfg.speed)*smoothstep(18.,29.,a.p.y)*(1.-smoothstep(0.,11.,a.p.x-cfg.piston));
 v.x+=drive*dt*max(0.,cfg.speed*1.98-v.x)*9.;
 let foam=length(v-pic)+max(0.,v.y)*.38+length(v)*.19+smoothstep(19.,29.,a.p.y)*abs(v.x)*.37;
 a.foam=max(a.foam-dt*.62, (1.-smoothstep(.36,.93,mass))*smoothstep(1.03,3.5,foam));
 a.air=mix(a.air,1.-blend,.22);
 // Air entrained by an incoming droplet or by the rolling front.
 if(mass>.72&&a.foam>.045&&v.y<-.7){
   a.foam=min(a.foam+.17*dt,1.);
 }
 v*=min(1.,15./max(.01,length(v)));
 var p=a.p+mix(v,pic,.32*blend)*dt*8.-.11*gradient;
 let other=grid[mid].near;
 if(other>=0){
    let b=balls[other];let d=p-b.p;
    if(b.impact>1. && b.dip<.94 && mass<.90 && mass>.08 && d.y>-.65){
      let ring=smoothstep(1.6,2.2,length(d.xz))*(1.-smoothstep(2.2,3.55,length(d.xz)));
      v.y+=ring*max(0.,b.impact*(.71+.124*min(2.4,cfg.density[u32(b.kind)]))-v.y)*.52;
      v.x+=ring*d.x*.30;
      v.z+=ring*d.z*.30;
    }
    if(dot(d,d)<R*R){
      let n=select(vec3f(0.,1.,0.),normalize(d),dot(d,d)>.000001);
      p=b.p+n*R;
      let speed=min(0.,dot(v-b.v,n));
      v-=speed*n*1.07;
      if(b.dip<.85&&b.v.y< -2.){
        v.y+=max(0.,-speed)*.54*(1.-abs(n.y));
        a.foam=max(a.foam,min(1.,-speed*.17));
      }
    }
 }
 let bottom=bed(p.x)+.23;
 if(p.y<bottom){
   let n=normalize(vec3f(select(0.,-.37,p.x>55.&&p.x<82.03),1.,0.));
   v-=min(0.,dot(v,n))*n;
   p.y=bottom;
 }
 if(p.x<cfg.piston+.23){p.x=cfg.piston+.23;v.x=max(v.x,cfg.speed);}
 if(p.x>95.77){p.x=95.77;v.x=min(v.x,0.);}
 if(p.y>47.7){p.y=47.7;v.y=min(v.y,0.);}
 if(p.z<.23){p.z=.23;v.z=max(v.z,0.);}
 if(p.z>27.77){p.z=27.77;v.z=min(v.z,0.);}
 a.p=p;a.v=v;particles[id.x]=a;
 if(a.air<.08&&mass>.71&&a.foam>.075&&id.x%4u==0u){
   outP[id.x]=vec4f((p-vec3f(48,0,14))*.125,-a.foam);return;
 }
 outP[id.x]=vec4f((p-vec3f(48,0,14))*.125,a.foam+select(0.,2.,a.air>.57));
}
@compute @workgroup_size(1)
fn bodies(){
 let dt=cfg.dt;
 for(var k=0u;k<cfg.count;k++){
   var b=balls[k];
   let rho=cfg.density[u32(b.kind)];
   var water=0.;var flow=vec3f(0);var wet=0.;
   for(var j=0;j<48;j++){
     let angle=f32(j)*2.39996;
     let dir=vec3f(cos(angle),0.,sin(angle));
     let probe=b.p+dir*3.9+vec3f(0,(f32(j)-23.5)*.083,0);
     let i=ind(vec3i(probe));
     let w=select(smoothstep(.06,.42,grid[i].m),1.,grid[i].solid>0.);
     water+=w;
     if(grid[i].solid<.5){
       flow+=w*grid[i].v;wet+=w;
     }
   }
   flow/=max(1.,wet);flow.y*=.62;
   let upper=ind(vec3i(b.p+vec3f(0.,4.,0.)));
   // Entrained motion and pressure lift in the boundary layer
   let stream=select(0.,grid[upper].v.x,grid[upper].m>.55);
   if(rho>=.8){flow.x=flow.x*.83+stream*.49;}
   let dip=min(1.,water/46.);
   b.contact=max(0.,b.contact-dt*5.);
   b.impact=max(0.,b.impact-dt*14.);
   if(b.dip<.12&&dip>=.12&&b.v.y< -1.){b.impact=-b.v.y;}
   b.dip=dip;
   var v=b.v;
   let dv=flow-v;
   let drag=(2.55+1.43*length(dv))*dip/(rho+.34);
   v+=dv*min(.48,drag*dt);
   v.y+=17.*dt*(dip-rho)/(rho+dip*.38);
   if(dip>.25&&rho<.8){v.y+=dt*max(0.,flow.y)*3.1;}
   var p=b.p+v*dt*8.;
   for(var j=0u;j<k;j++){
     let d=p-balls[j].p;
     if(dot(d,d)<4.*R*R){
       let n=select(vec3f(0.,1.,0.),normalize(d),dot(d,d)>.000001);let s=2.*R-length(d);
       let m=cfg.density[u32(balls[j].kind)];
       let u=min(0.,dot(v-balls[j].v,n))*1.65;
       b.contact=max(b.contact,-u*.6);
       v-=n*u*m/(rho+m);p+=n*s*m/(rho+m);
       balls[j].p-=n*s*rho/(rho+m);balls[j].v+=n*u*rho/(rho+m);
     }
   }
   if(p.x<cfg.piston+R){b.contact=max(b.contact,cfg.speed-v.x);p.x=cfg.piston+R;v.x=cfg.speed+.52*abs(v.x-cfg.speed);}
   if(p.x>96.-R){b.contact=max(b.contact,v.x);p.x=96.-R;v.x=-abs(v.x)*.62;}
   if(p.z<R){p.z=R;v.z=abs(v.z)*.65;}
   if(p.z>28.-R){p.z=28.-R;v.z=-abs(v.z)*.65;}
   if(p.y<bed(p.x)+R){
     let n=normalize(vec3f(select(0.,-.37,p.x>55.&&p.x<82.03),1.,0.));
     b.contact=max(b.contact,-dot(v,n));
     p.y=bed(p.x)+R;
     v-=min(0.,dot(v,n))*n*1.35;
     v.x*=.988;v.z*=.988;
     let shear=abs(flow.x)*.63+abs(stream)*.37;
     if(rho>1.&&shear>.91){v.y+=min(3.17,(shear-.91)*3.37)/sqrt(rho);}
   }
   b.p=p;b.v=v;b.spin+=dt*v.x*8./R;balls[k]=b;
 }
}

// Tiny air tracers use the same MAC grid as the liquid. The second block
// holds the previous step so rendering does not depend on frame rate.
@compute @workgroup_size(128)
fn entrain(@builtin(global_invocation_id) id:vec3u){
 let k=id.x/64u;
 if(k>=cfg.count){return;}
 let base=cfg.num*2u+id.x;
 var bubble=outP[base];
 outP[base+4096u]=bubble;
 let b=balls[k];
 let tick=u32(round(cfg.t/cfg.dt));
 let slot=id.x%64u;
 let seed=fract(f32(id.x)*.75487767);
 if(bubble.w>0.){
   let q=vec3i(bubble.xyz);
   let i=ind(q);
   let v=grid[i].v;
   let flow=.5*(v+vec3f(grid[ind(q-vec3i(1,0,0))].v.x,grid[ind(q-vec3i(0,1,0))].v.y,grid[ind(q-vec3i(0,0,1))].v.z));
   let rise=vec3f(.12*cos(15.*cfg.t+f32(id.x)),.36+.63*seed,.11*sin(19.*cfg.t-f32(id.x)));
   var p=bubble.xyz+cfg.dt*8.*(rise+.77*flow);
   let d=p-b.p;
   if(dot(d,d)<4.65){p=b.p+normalize(d+vec3f(0.,.0001,0.))*2.16;}
   let decay=select(1.,9.,grid[i].m<.32||solid(p));
   bubble=vec4f(p,max(0.,bubble.w-cfg.dt*decay));
 }else if(b.impact>1.&&b.dip>.11&&b.v.y<-.62&&(slot+tick*7u)%64u<7u){
   let a=2.399963*f32(slot)+f32(k)*.739;
   let p=b.p+vec3f(cos(a),0.,sin(a))*(2.18+seed*.46)+vec3f(0.,seed*1.47-.22,0.);
   if(!solid(p)&&grid[ind(vec3i(p))].m>.2){
     bubble=vec4f(p,.31+seed*.54+.03*b.impact);
   }
 }
 outP[base]=bubble;
}
