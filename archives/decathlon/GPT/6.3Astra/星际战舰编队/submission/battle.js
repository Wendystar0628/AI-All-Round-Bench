import {T,V,sides,PI,sin,cos,pow,max,min,abs,sqrt,floor,round,clamp,mix,smooth,rand,scene,camera,group,uniform,shader,quadVS,U,build,clone,white,ice,steel,black,ink,blue,red,gold,cyan,hot,warm,ruby,violet,add,fx,pass,light,resetLights,draw,resize} from './engine.js'
import {glow,ray,ring,aqua,fire,plasma} from './space.js'
import {fleet,flag,escorts,guns} from './fleet.js'
let belt=group(),weapons=group(),rocks=[],events=[],flares=[],bullets=[],missiles=[]
const beamColor=[.12,.91,1.87],bolt=[.48,.25,2.1],amber=[2,.54,.08]
const axis=V(0,0,-1),src=V(0,9,-501)
const rockPaint=[0x50495a,0x413e50,0x655962,0x88726d,0x94837e,0x766979,0x524c58,0x524f62,0x91776f]
function rock(x,y,z,r,hit=0,split=0,twist=0){
 let root=group(belt,x,y,z),parts=[],a=rand()*5,h=.85+rand()*.25,w=.81+rand()*.25,depth=.7+rand()*.33
 let step=max(1,round(r/(hit?15:5))),n=Math.ceil(r*1.28/step),m=2*n+1
 let vox=new Uint8Array(m*m*m),seeds=[]
 let count=hit?(r>70?13:7):1
 for(let i=0;i<count;i++){
 let v=V(rand()-.5,rand()-.5,rand()-.5).normalize().multiplyScalar(r*(.34+rand()*.47))
 if(i===0)v.set(-r*.28,r*.23,r*.58)
 if(i===1)v.set(r*.28,-r*.27,r*.58)
 seeds.push(v);parts.push({items:[],center:v.clone(),dir:v.clone().normalize(),spin:V(rand()-.5,rand()-.5,rand()-.5),speed:rand()+.65})
 }
 const idx=(i,j,k)=>(i+n)*m*m+(j+n)*m+k+n
 for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++)for(let k=-n;k<=n;k++){
 let u=i*step/r,v=j*step/r,l=k*step/r
 let X=u/w+.1*v,Y=v/h+.16*l,Z=l/depth+.16*u
 let noise=.15*sin(5*X+2*Z+a)*cos(6*Z-2*Y)+.105*cos(7*Y+a+u*3)*sin(X*3+a)+.065*sin(Y*14+X*8+Z*11)+.053*cos(17*Z+v*13+a)
 if(X*X+Y*Y+Z*Z>1+noise*1.65)continue
 if((X-.43+.08*sin(l*6))**2+(Y-.41)**2<.041&&twist!==2)continue
 if(abs(Y+.42*X+.11*cos(X*6)-.1)<.068&&X<-.38&&l>.03)continue
 let low=Infinity,id=0
 for(let j=0;j<count;j++){
 let q=seeds[j],d=(u*r-q.x)**2+(v*r-q.y)**2+(l*r-q.z)**2
 if(d<low){low=d;id=j}
 }
 vox[idx(i,j,k)]=id+1
 }
 let unit=[1,m,m*m]
 for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++)for(let k=-n;k<=n;k++){
 let index=idx(i,j,k),id=vox[index];if(!id)continue
 let outside=false,seam=false
 for(let u of unit)for(let s of sides){let d=vox[index+s*u];if(!d)outside=true;else if(id!==d)seam=true}
 if(!outside&&!seam)continue
 let q=parts[id-1].items,X=i*step,Y=j*step,Z=k*step
 let c=rockPaint[clamp(.5+.17*sin(i*.45+a)+.14*cos(k*.7+j)+.22*cos(j*.51+i*.33)+rand()*.31-.15)*8|0]
 if(seam){
 let radius=sqrt(X*X+Y*Y+.54*(r*depth-Z)**2)/r
 let delay=(r>80?.62:.4)*radius*(1+.13*sin(.56*i+.3*k+a)+.085*cos(.87*j-.4*k))
 c=[0x4a3033,-(hit+delay)]
 }
 q.push([X,Y,Z,step,step,step,c])
 // Raised stone strata on exposed faces. All offsets stay on the shared unit lattice.
 if(outside&&step>4&&hit){
 let b=abs(i*17+j*41+k*3)%6,s=b%2?1:-1
 let axis=floor(b/2)
 if(!vox[index+unit[axis]*s]){
 let pos=[X,Y,Z],dim=[step-2,step-2,step-2],l=2-axis
 let h=1+abs(j+5*k+i)%3
 pos[l]+=s*(step+h)/2;dim[l]=h
 q.push([...pos,...dim,c])
 if(h>1){pos[l]+=s*h/2;dim=[step-4,step-4,step-4];dim[l]=1;q.push([...pos,...dim,c])}
 }
 }
 if(outside&&step>=4&&rand()<.43){
 let s=max(1,round(step*(.42+rand()*.44)))
 q.push([X+step*(rand()-.5),Y+step*(rand()-.5),Z+step*(rand()-.5),s,s,s,c])
 }
 }
 for(let v of parts){
 v.o=build(root,b=>{for(let box of v.items)b(...box)})
 v.items=null
 }
 let rock={root,parts,r,hit,split,x,y,z,a,twist,depth}
 rocks.push(rock);return rock
}
let large=rock(0,9,-1470,146,49,51.23),medium=rock(202,136,-1030,72,54.35,56.58),small=rock(365,-68,-699,43,58.52,60.56),outer=rock(792,14,-1580,133,64.5,66.25)
rock(-171,160,-1084,64,55.17,56.85);rock(316,-134,-801,29,59.38,60.86);rock(894,176,-1620,60,65.38,66.66)
for(let i=0;i<75;i++){
 let x=(rand()-.41)*2800,y=(rand()-.5)*1100,z=-1060-rand()*1450
 if(abs(x)<415&&abs(y)<245||abs(x-792)<295&&abs(y)<196)continue
 rock(x,y,z,8+rand()**2*78)
}
for(let i=0;i<45;i++)rock((rand()-.38)*2200,(rand()-.5)*1070,-920-rand()*880,3+rand()*17)
let nextField=group()
for(let r of rocks)if(!r.hit){
 let k=r.root.clone();nextField.add(k);k.position.set(r.x,r.y,r.z);k.rotation.set(1.4*r.a,r.a,.23*r.a)
}
function drift(t){return (t-52)*8+max(0,t-70)**2*69}
function animateRocks(t){
 for(let r of rocks){
 let {root,parts,split,hit,a}=r
 root.position.z=r.z+drift(t)
 let deflect=smooth(70.3,74.1,t)
 root.position.y=r.y+deflect*(r.y>0?1:-1)*max(0,320-abs(r.y))
 root.position.x=r.x+deflect*(r.x>0?1:-1)*max(0,340-abs(r.x))
 root.rotation.set(.13*sin(a+t*.17),.21*cos(a+t*.19),hit?.08*sin(a+t*.36):t*.04+a)
 if(!hit)continue
 let d=max(0,t-split),u=sqrt(d*d+.017)-.13
 for(let v of parts){
 v.o.position.copy(v.dir).multiplyScalar(r.r*(max(0,u)**.79*.54*v.speed+.035*smooth(hit,split,t)))
 v.o.rotation.set(v.spin.x*d,v.spin.y*d,v.spin.z*d)
 // Sweep separated pieces around the flagship as it passes through the belt.
 if(deflect>0){
 let p=v.center.clone().applyEuler(v.o.rotation).add(v.o.position).applyEuler(root.rotation).add(root.position)
 let strength=smooth(70.3,72.65,t)*smooth(-1150,-730,p.z)*(1-smooth(285,470,abs(p.x)))
 let side=r.y+v.dir.y*480>0?1:-1
 let distance=side*max(0,265+r.r*.67-side*p.y)*strength
 v.o.position.add(V(0,distance,0).applyQuaternion(root.quaternion.clone().invert()))
 }
 }
 }
}
function target(r,t,ox=0,oy=0){return V(r.x+ox,r.y+oy,r.z+drift(t)+r.r*r.depth*.84)}
// Specks of hot dust follow the large moving voxel fragments, then fade into shadow.
function embers(parent,scale,birth) {
 let g=new T.BufferGeometry(),dirs=[],seeds=[]
 for(let i=0;i<880;i++){
 let u=(i*.61803399)%1,w=i*2.39996,z=2*((i*.4172)%1)-.79
 let dir=V(cos(w),sin(w),z).normalize()
 dirs.push(...dir.multiplyScalar(scale*(.26+1.7*u*u)))
 seeds.push(u,(i*.5397)%1,(i*.19171)%1)
 }
 g.setAttribute('position',new T.Float32BufferAttribute(dirs,3))
 g.setAttribute('info',new T.Float32BufferAttribute(seeds,3))
 let m=shader(`
 attribute vec3 info;
 uniform float time,birth;
 varying vec3 tint;
 void main(){
 float t=time-birth-info.z*.39;
 float k=max(0.,t);
 float heat=smoothstep(.0,.08,t)*(1.-smoothstep(.15,1.64+info.y*1.42,k));
 vec3 p=position*(.12+pow(k+.001,.73));
 vec4 v=modelViewMatrix*vec4(p,1.);
 gl_Position=projectionMatrix*v;
 gl_PointSize=clamp(1480.*(.23+info.y*.82)/max(1.,-v.z),1.35,6.7);
 tint=heat*mix(vec3(.57,.065,.013),vec3(2.31,.68,.105),info.y)*(1.+.27*sin(info.x*824.+time*12.));
 }`,`
 varying vec3 tint;
 void main(){vec2 q=gl_PointCoord-.5;gl_FragColor=vec4(tint*exp(-dot(q,q)*14.),1.);}`,{time:U.time,birth:uniform(birth)},add)
 let fog=new T.Points(g,m);fog.layers.set(1);fog.frustumCulled=false;parent.add(fog)
}
function burst(r,t,power,ox=0,oy=0,major=false){
 let o=group(belt),sz=r.r*power
 let flash=glow(o,[0,0,0],sz*3.2,fire,1,.86),wave=major?ring(o,fire):null
 if(major)embers(o,sz,t)
 let shards=[]
 for(let j=0;j<(major?22:4);j++){
 let d=V(rand()-.5,rand()-.5,rand()*.8-.22).normalize()
 shards.push({d,k:rand()+.32,trail:ray(o,rand()<.3?amber:fire)})
 }
 let pieces=build(o,b=>{
 for(let i=0;i<(major?253:11);i++)b(0,0,0,1,1,1,i%7===0?[0xff8734,100+t]:rockPaint[i%9])
 })
 pieces.frustumCulled=false
 let m=new T.Object3D(),bits=Array.from({length:pieces.count},()=>({v:V(rand()-.5,rand()-.5,rand()*.83-.21).normalize().multiplyScalar((.28+rand()**2*1.75)*sz),s:round(1+rand()**3*sz*.076),a:rand()*7}))
 events.push(tick=>{
 let age=tick-t;o.visible=age>=0&&age<(major?9:2.7);if(!o.visible)return
 o.position.copy(target(r,tick,ox,oy))
 if(!major)o.position.z+=r.r*(.2-.34*((ox**2+oy**2)/r.r**2))
 let k=pow(1-clamp(age/(major?1.27:.39)),3)
 flash.k.value=k*2.65
 if(k>.035)light(o.position,sz*3.7,fire,k*6)
 if(wave){wave.scale.setScalar(sz*(.23+age*1.87));wave.k.value=k*1.4;wave.rotation.x=.82}
 for(let {d,k,trail} of shards){
 let a=age/(major?1.55:.62)
 trail.set(d.clone().multiplyScalar(sz*k*max(.02,a*2.63-.33)),d.clone().multiplyScalar(sz*k*(a*2.72+.18)),sz*.017+1,1.45*(1-clamp(a)))
 }
 bits.forEach(({v,s,a},i)=>{
 m.position.copy(v).multiplyScalar(.18+pow(age+.01,.74))
 m.rotation.set(a+age,a*age,age*1.7);m.scale.set(s,s+(i%2),s)
 m.updateMatrix();pieces.setMatrixAt(i,m.matrix)
 })
 pieces.instanceMatrix.needsUpdate=true
 })
}
for(let r of rocks)if(r.hit)burst(r,r.split,1,0,0,true)
let stream=ray(weapons,beamColor,2),charge=glow(weapons,[0,9,-507],120,beamColor,1,1.7),impact=glow(weapons,[0,0,0],223,fire,1,.92)
let coils=[],threads=[],rings=[]
let sparks=Array.from({length:54},(_,i)=>ray(weapons,i%3?aqua:plasma))
let corona=ring(weapons,beamColor);corona.position.set(0,9,-533)
for(let i=0;i<10;i++){
 for(let s of sides)coils.push({o:glow(weapons,[s*12,39+i*2,-486+i*21],37,aqua,1),i})
 let q=ring(weapons,aqua);rings.push(q)
 threads.push(ray(weapons,beamColor))
}
function beam(t){
 let power=smooth(46.26,48.34,t)*(1-smooth(51.42,52.24,t)),on=smooth(48.32,48.46,t)*(1-smooth(51.61,52.3,t)),f=1+.08*sin(31*t)
 let end=target(large,t);end.z-=44+110*smooth(51.16,52,t)
 let a=src.clone().lerp(end,smooth(52.03,52.36,t)),b=src.clone().lerp(end,clamp((t-48.34)/.6))
 charge.k.value=power*1.68*f;charge.scale.setScalar(33+69*power)
 corona.k.value=power*(1-smooth(48.38,48.73,t));corona.scale.setScalar(17+31*power)
 for(let i=0;i<sparks.length;i++){
 let f=(.92*t+.3283*i)%1,w=i*2.399+.4*t
 let v=V(cos(w),sin(w),-.4-.28*cos(i*31)).multiplyScalar(41+23*sin(21*i))
 let origin=V(0,9,-536)
 let k=smooth(46.86,47.89,t)*(1-smooth(48.25,48.56,t))
 if(t>=51){
 let u=t-51.52-.012*i
 let tail=V(v.x*(.46+u),v.y*(.46+u),-798*max(u,0))
 origin.add(tail)
 sparks[i].set(origin,origin.clone().add(V(v.x*.06,v.y*.06,-52)),1.4,smooth(0,.12,u)*(1-smooth(.69,1.24,u)))
 continue
 }
 sparks[i].set(origin.clone().addScaledVector(v,1-f),origin.clone().addScaledVector(v,1.031-f*.92),.82,k*sin(PI*f)*1.64)
 }
 if(power>.01)light(src,236,beamColor,power*2.74)
 stream.set(a,b,42*f*on,on)
 impact.position.copy(target(large,t));impact.position.z+=25
 let burn=smooth(48.88,49.45,t)*(1-smooth(51.25,52.64,t))
 impact.k.value=burn*1.9
 if(burn>.01)light(impact.position,273,fire,burn*4)
 for(let {o,i} of coils)o.k.value=smooth(45.9+.18*(9-i),46.24+.18*(9-i),t)*power*.78
 rings.forEach((o,i)=>{
 let u=(t-48.24-i*.32)
 o.position.set(0,9,-506-max(0,u)*153)
 o.scale.setScalar(22+max(0,u)*74);o.k.value=1.86*on*(1-smooth(0,1.2,u))*smooth(-.16,.12,u)
 if(i===0&&t<48.24){o.k.value=power;o.scale.setScalar(88-power*60)}
 let d=V(16*cos(i*3.7+t*3),16*sin(i*3.7+t*3),0)
 let h=(t*1.84+i*.39)%1
 threads[i].set(a.clone().lerp(b,h).add(d),a.clone().lerp(b,min(1,h+.142)).add(d),1.9,on*.76)
 })
}
function salvo(g,r,t,dur,rapid,i,j){
 let p=V((i%2?1:-1)*(rapid?3:8),rapid?6+(floor(i/2)%2)*3:18,rapid?-17:-57)
 let col=rapid?amber:bolt
 let trail=ray(weapons,col,rapid?0:3),orb=glow(weapons,[0,0,0],rapid?6:22,col,1),flash=glow(weapons,[0,0,0],rapid?17:58,col,1,.85)
 let x=sin(i*2.4+j)*r.r*.51,y=cos(i+j*2)*r.r*.36
 if(!rapid||i%3===0)burst(r,t+dur,rapid?.29:.35,x,y)
 bullets.push(tick=>{
 let age=tick-t
 flash.visible=age>-.11&&age<.2
 trail.visible=orb.visible=age>0&&age<dur+.055
 if(!flash.visible&&!orb.visible)return
 let a=g.localToWorld(p.clone()),b=target(r,tick,x,y)
 if(flash.visible){
 flash.position.copy(a)
 let k=rapid?1-smooth(.01,.087,abs(age)):1-smooth(.015,.16,abs(age))
 flash.k.value=k*(rapid?1.72:1.31)
 if(k>.22)light(a,rapid?29:91,col,3*k)
 }
 if(orb.visible){
 let h=clamp(age/dur)
 orb.position.copy(a).lerp(b,h);orb.k.value=rapid?.68:1.39
 trail.set(a.clone().lerp(b,clamp((age-(rapid?.047:.105))/dur)),orb.position,rapid?1.27:10.4,rapid?1.27:1.48)
 }
 })
}
for(let j=0;j<4;j++)for(let i=0;i<7;i++)salvo(guns[j+6],medium,53.23+j*.22+i*.42,1.12+j*.08,false,i,j)
for(let j=0;j<3;j++)for(let i=0;i<5;i++)salvo(guns[j],rocks[4],53.79+j*.21+i*.47,1.36+j*.06,false,i,j)
for(let j=0;j<4;j++)for(let i=0;i<32;i++)salvo(escorts[19].barrels[j],i>20?rocks[5]:small,57.99+j*.064+i*.071+floor(i/8)*.13,.51+j*.027,true,i,j)


function missile(ship,i,start,duration,r){
 let o=group(weapons),v=V(),trail=[]
 build(o,b=>{
 b(0,0,0,3,3,16,white);b(0,0,-8,3,3,3,red);b(0,0,-10,1,1,3,gold)
 b(0,0,7,5,1,5,ink);b(0,0,7,1,5,5,ink);b(0,0,9,3,3,2,hot)
 })
 let flare=glow(weapons,[0,0,0],30,fire,1,.34),jet=ray(weapons,fire,1)
 let N=29
 for(let j=0;j<N;j++)trail.push(ray(weapons,fire,4))
 let x=cos(i*3.7)*r.r*.51,y=sin(i*3.7)*r.r*.5
 burst(r,start+duration,.41,x,y)
 missiles.push(t=>{
 let u=(t-start)/duration
 o.visible=u>=-.052&&u<1;flare.visible=jet.visible=o.visible
 if(u<-.052||u>1.46){trail.forEach(q=>q.visible=false);return}
 let a=ship.o.localToWorld(ship.ports[i].clone()),b=target(r,t,x,y)
 function curve(f){
 let w=sin(f*PI),s=i<4?-1:1
 let p=a.clone().lerp(b,.275*f+.725*f*f)
 p.x+=s*(68+24*(i%4))*w*w;p.y+=w*w*(i%2?1:-1)*(i%4*33+64)+w*26
 return p
 }
 if(o.visible){
 o.position.copy(curve(max(0,u)));v.copy(curve(max(0,u)+.001)).sub(o.position).normalize()
 if(u<0)o.position.addScaledVector(v,224*u)
 o.quaternion.setFromUnitVectors(axis,v)
 let power=smooth(.018,.094,u)
 flare.position.copy(o.position).addScaledVector(v,-11);flare.k.value=power*1.83
 jet.set(flare.position,flare.position.clone().addScaledVector(v,-40),5,power)
 if(u<.19)light(flare.position,45,fire,3*power)
 }
 let end=clamp(u),len=min(.44,end)-max(0,u-1)
 for(let j=0;j<N;j++){
 let d=end-len*j/N,e=end-len*(j+1)/N
 let k=(1-(u-d)/.44)*smooth(.025,.091,d)
 trail[j].set(curve(d),curve(e),4.3+31*(u-d)**1.44,.68*max(0,k)**1.35)
 }
 })
}
for(let i=0;i<8;i++)missile(escorts[29],i,61.85+i*.225,2.65+.09*sin(i),i===5?rocks[6]:outer)
export function combat(t){
 nextField.visible=t>=72||t<21;nextField.position.z= (t>=72?t-80:t)*47-1640;
 belt.visible=t>=46;weapons.visible=t>=46&&t<68.5
 if(!belt.visible)return
 animateRocks(t)
 for(let i=0;i<10;i++){
 let g=guns[i],k=smooth(51,53.32,t)-smooth(58,61,t)
 g.rotation.y=(i<6?1:-1)*k*.128;g.rotation.x=k*.071
 }
 let aim=smooth(57.68,58.27,t)-smooth(61.32,64.2,t)
 for(let g of escorts[19].barrels){g.rotation.y=.13*aim;g.rotation.x=.125*aim}
 if(weapons.visible){
 beam(t)
 for(let f of bullets)f(t)
 for(let f of missiles)f(t)
 }
 for(let f of events)f(t)
}
