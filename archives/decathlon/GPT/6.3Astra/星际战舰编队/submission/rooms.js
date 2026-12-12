import {T,V,sides,PI,sin,cos,pow,max,min,abs,sqrt,floor,round,clamp,mix,smooth,rand,scene,camera,group,uniform,shader,quadVS,U,build,clone,white,ice,steel,black,ink,blue,red,gold,cyan,hot,warm,ruby,violet,add,fx,pass,light,resetLights,draw,resize} from './engine.js'
import {glow,ray,ring,aqua,fire,plasma} from './space.js'
import {boat,escorts} from './fleet.js'
const hangar=group(),bridge=group(),core=group(),hall=group()
const rooms=[bridge,core,hangar,hall]
hangar.rotation.y=PI/2
hangar.position.set(118,-5,34)
function rim(b,X,Y,Z,r,h,w,color){
 for(let z=-r;z<r;z++){
 let x=round(sqrt(r*r-(z+.5)**2)),i=round(sqrt(max(0,(r-w)**2-(z+.5)**2)))
 if(i===0)b(X,Y,Z+z+.5,x*2,h,1,color)
 else for(let s of sides)b(X+s*(x+i)/2,Y,Z+z+.5,x-i,h,1,color)
 }
}
function arch(b,z,w,y,h,t,d,color){
 b(0,y+h,z,2*w+t,t,d,color);b(0,y-h,z,2*w+t,t,d,color)
 for(let s of sides){
 b(w*s,y,z,t,2*h,d,color)
 for(let l of sides)for(let j=1;j<6;j++)b(s*(w-j*2),y+l*(h-12+j*2),z,t+2*j,t,d,color)
 }
}
function rail(b,x,y,z,d,col=cyan){
 b(x,y+3,z,1,1,d,steel);b(x,y+4,z,1,1,d,col)
 for(let i=0;i<d;i+=6)b(x,y+1,z-d/2+i,1,4,1,blue)
}
function stripe(b,x,y,z,s){
 for(let i=0;i<5;i++)b(x+s*i,y,z+i,2,1,2,gold)
}
function modelShip(parent,x,y,z,i){
 let o=group(parent,x,y,z)
 let base=escorts[i].o.children.filter(q=>q.isInstancedMesh).sort((a,b)=>b.count-a.count)[0]
 for(let {cap} of escorts[i].covers)o.add(cap.clone())
 clone(o,base,0,0,0)
 for(let k of escorts[i].barrels)o.add(k.clone())
 for(let s of sides){
 let p=escorts[i].vanguard?V(s*13,0,91):V(s*43,1,80)
 ray(o,aqua,1).set(p,p.clone().add(V(0,0,35)),8,.86)
 glow(o,p.toArray(),19,aqua,.56)
 }
 if(!escorts[i].vanguard)ray(o,aqua,1).set(V(0,0,86),V(0,0,136),14,.83)
 return o
}
let deckLifts=[],guide=[]
let portWing=[modelShip(hangar,-137,19,-801,2),modelShip(hangar,128,54,-923,31)]
build(hangar,b=>{
 // double-ended service deck
 for(let j=0;j<9;j++){
 let z=-20-40*j
 b(0,-25,z,146,5,40,ink);b(0,-22,z,33,2,39,blue)
 b(0,35,z,142,6,40,black)
 for(let l=-2;l<=2;l++){
 b(l*11,31,z,7,4,39,ink)
 for(let i=0;i<3;i++)b(l*11,28,z+i*12-14,4,3,7,blue)
 }
 for(let s of sides){
 b(s*70,5,z,5,63,40,ink)
 b(s*39,-21,z,30,2,38,steel);b(s*46,-19,z,32,3,33,blue)
 b(s*46,-17,z,26,1,30,ink);b(s*46,-16,z,15,3,23,steel)
 b(s*19,-22,z,5,2,39,black);b(s*20,-21,z,1,1,34,cyan)
 b(s*29,-20,z,1,1,39,gold)
 b(s*14,-21,z,1,1,28,ice)
 for(let i=-1;i<=1;i++)stripe(b,s*22,-20,z+i*8,s)
 b(s*66,6,z,6,60,12,blue);b(s*62,1,z,3,41,5,cyan)
 for(let i of sides){
 b(s*56,-4,z+18*i,27,38,3,ink)
 b(s*42,1,z+18*i,4,30,3,steel)
 b(s*43,5,z+16*i,10,2,1,warm)
 }
 // cantilever, crane and moving jaws
 b(s*50,18,z,41,7,36,ink);b(s*34,18,z,12,5,31,ice)
 b(s*40,14,z,34,2,5,steel);b(s*37,12,z,10,1,3,hot)
 b(s*29,24,z,5,14,23,blue);b(s*24,24,z,4,5,34,black)
 b(s*23,21,z,3,1,24,cyan)
 b(s*58,6,z,6,24,7,gold)
 b(s*58,6,z+4,3,19,2,black)
 let jaw=build(hangar,b=>{
 b(s*52,1,0,18,5,6,steel);b(s*44,0,0,5,7,8,red)
 for(let l of sides){
 b(s*44,-2,5*l,3,6,3,ice);b(s*44,-5,l*5,2,1,2,warm)
 b(s*46,0,l*4,4,3,1,black);b(s*46,0,l*5,2,1,1,cyan)
 }
 },0,0,z)
 deckLifts.push({jaw,z,s})
 for(let h of sides){
 b(s*33,-19,z+h*10,4,3,6,blue);b(s*33,-17,z+h*10,2,1,4,warm)
 }
 b(s*47,14,z+10,16,4,6,blue)
 b(s*41,13,z+11,4,2,8,red)
 for(let i=0;i<4;i++){
 b(s*29,10,z+i*4-7,2,11,2,ink)
 b(s*29,6,z+i*4-7,3,3,2,steel)
 }
 b(s*28,1,z+19,5,51,4,steel);b(s*28,-6,z+16,6,19,3,ink)
 b(s*28,-4,z+14,2,11,1,warm)
 b(s*25,9,z+18,4,8,7,red)
 }
 if(j%4===0){
 arch(b,z+19,33,0,21,5,7,blue);arch(b,z+14,31,0,19,1,2,cyan)
 b(0,18,z+19,76,6,11,ink);b(0,16,z+12,72,2,3,steel)
 for(let i=-5;i<=5;i++)b(i*6,18,z+13,4,1,1,i%3?warm:ice)
 }
 }
 for(let z of [-1,-175,-351]){
 arch(b,z,57,4,29,6,9,ice);arch(b,z-6,53,4,26,2,2,cyan)
 }
})
for(let j=0;j<10;j++)guide.push(build(hangar,b=>{
 for(let s of sides){
 b(s*15,0,0,2,1,6,hot);b(s*15,0,5,2,1,2,cyan)
 }
},0,-20,0))
let dock=boat(hangar);dock.visible=false
for(let j=0;j<9;j++)for(let s of sides)if(!(s===1&&j===6)){
 let o=clone(hangar,dock,46*s,-12,-20-40*j);o.visible=true;o.rotation.y=-s*.63
}
let flyers=Array.from({length:4},()=>{
 let o=group(hangar);clone(o,dock,0,0,0).visible=true
 for(let s of sides){ray(o,aqua,1).set(V(6*s,0,14),V(6*s,0,31),2.65,.84);glow(o,[6*s,0,15],9,aqua,.43)}
 return o
})
// The same bay extends all the way from the starboard lip to the opposite exit.
hangar.traverse(o=>{
 if(!o.isInstancedMesh)return
 if(!hangar.painted){
 let m=o.material
 hangar.painted=shader(m.vertexShader,m.fragmentShader,{...U,room:uniform(3)})
 }
 o.material=hangar.painted
})
function hangarMotion(t){
 for(let j=0;j<8;j++)for(let s of sides)light([95-j*45,3,34-s*34],52,j%2?[.66,1.15,1.5]:[1.1,1.14,1.27],1.78)
 let u=t-21
 deckLifts.forEach(({jaw,z,s})=>{
 let clear=z===-260&&s===1?smooth(-.54,.64,u):0
 jaw.position.y=1.25+sin(t*1.5+s*z*.11)*1.45+clear*6
 jaw.position.x=s*(clear*4+.8*sin(t*2+z))
 })
 guide.forEach((o,j)=>o.position.z=-((j*36+u*50+720)%360))
 let f=smooth(-4.9,-.2,u)
 flyers[0].position.set(-5-136*max(0,-u/5)**2,1+(1-f)*(-38+7*sin(1.7*u)),2-46*u-34*max(0,u-1))
 flyers[0].rotation.set((1-f)*.14,-Math.atan(max(0,-u)*.236),-.29*sin(PI*f)+.13*sin(u*2))
 flyers[1].position.set(14+max(0,u-4.5)**2*17,-6,-276+u*63);flyers[1].rotation.y=PI
 flyers[2].position.set(46-34*smooth(.3,2.3,u),-11+18*smooth(.79,2.8,u),-260+max(0,u-1.9)**1.7*24)
 flyers[2].rotation.set(0,PI-.86*sin(PI*clamp((u-.3)/2.7)),.17*sin(u*3))
 flyers[3].position.set(14+max(0,u+1.3)**2*14,-8+max(0,u+1.5)*7,87+u*61)
 flyers[3].rotation.y=PI+Math.atan(max(0,u+1.3)*.45)
 portWing.forEach((o,i)=>o.rotation.y=.5*sin(t*.47+i))
}
let data=[],projectors=[]
const accent=[0x46bfed,1.55], amberPanel=[0xff9a45,2.14], keyLight=[0xc7f3ff,1.52]
let holo=group(bridge,0,2,-4),markers=[],arcs=[]
build(bridge,b=>{
 b(0,-15,0,136,5,143,black);b(0,43,0,136,5,139,ink)
 for(let i=-4;i<=4;i++)b(i*13,-12,0,12,1,133,blue)
 for(let s of sides){
 b(s*66,14,0,6,59,137,ink)
 for(let i=0;i<5;i++){
 let z=55-i*27
 b(s*61,15,z,9,57,10,blue)
 b(s*55,15,z,3,52,4,white)
 b(s*45,35,z,33,9,8,ice);b(s*28,39,z,33,5,9,steel)
 b(s*36,30,z,32,1,3,accent)
 b(s*17,37,z,9,5,7,blue)
 b(s*53,11,z,17,4,23,ink)
 b(s*47,11,z,5,2,22,steel)
 b(s*46,10,z,2,1,15,warm)
 rail(b,s*46,13,z,24,accent)
 for(let k=0;k<3;k++){
 b(s*(29+k*9),-7+k*4,z,11,13,27,ink)
 b(s*(29+k*9),k*4,z,10,2,26,steel)
 b(s*(23+k*9),k*4,z,1,1,21,accent)
 }
 }
 b(s*9,38,0,5,5,133,black);b(s*9,35,0,2,1,126,accent)
 b(s*40,16,-66,4,44,7,steel)
 b(s*38,17,-64,1,42,1,cyan)
 b(s*20,-10,0,1,1,132,warm)
 for(let l=0;l<2;l++)for(let j=0;j<6;j++){
 let x=s*(31+l*20),z=48-j*18,y=l*13
 b(x,y+2,z,6,5,13,ink);b(x,y+5,z,6,1,12,ice)
 b(x-s*2,y+6,z,3,1,11,black);b(x+s*2,y+6,z,1,1,6,amberPanel)
 for(let i=0;i<3;i++){
 b(x-s*2,y+7,z+i*3-3,2,1,2,i===(j%3)?keyLight:accent)
 b(x+s*2,y+6,z+i*2+2,1,1,1,i===1?ink:steel)
 }
 b(x,y+8,z-6,3,6,2,steel)
 b(x,y+10,z-5,10,6,2,black)
 b(x,y+10,z-4,9,5,1,[0x146495,1.6])
 b(x,y+7,z-4,10,1,2,steel)
 b(x+s*5,y+11,z-4,1,5,2,blue);b(x+s*5,y+12,z-3,1,1,1,j%2?warm:hot)
 b(x-s*4,y+8,z-3,2,1,1,accent)
 let mode=(j+l+(s===1?1:0))%3
 if(!mode){
 b(x+s*2,y+11,z-3,4,1,1,accent);b(x-s*3,y+9,z-3,2,1,1,warm)
 b(x+s*2,y+9,z-3,3,1,1,blue)
 }else if(mode===1){
 for(let n=-1;n<=1;n++)b(x,y+10+n,z-3,(n+2)*2,1,1,n?blue:cyan)
 }else{
 b(x-2,y+10,z-3,1,3,1,amberPanel);b(x+1,y+10,z-3,3,1,1,accent)
 }
 b(x-s*4,y+2,z+2,2,4,4,blue);b(x-s*4,y+4,z+2,2,1,2,gold)
 }
 }
 arch(b,-66,61,15,23,5,6,ice);arch(b,-62,59,15,21,2,2,black)
 b(0,-9,-65,130,11,10,blue);b(0,-3,-61,120,1,1,cyan)
 b(0,-8,38,28,9,68,ink);b(0,-3,39,26,2,69,steel)
 for(let s of sides)rail(b,s*13,-2,43,46)
 for(let i=0;i<4;i++)rim(b,0,-9+i*3,-4,24-i*2,4,24, [blue,ice,ink,steel][i])
 rim(b,0,2,-4,17,2,17,black);rim(b,0,3,-4,15,1,1,accent)
 rim(b,0,3,-4,9,1,1,blue)
 rim(b,0,3,-4,6,1,1,steel)
 for(let j=0;j<16;j++){
 let a=j*PI/8,x=sin(a),z=cos(a)
 b(x*17,2,z*17-4,3,3,3,ink)
 b(x*17,4,z*17-4,2,1,2,j%4?steel:amberPanel)
 b(x*19,0,z*19-4,2,4,2,black)
 b(x*20,0,z*20-4,1,2,1,accent)
 }
 for(let s of sides){
 b(20*s,9,-5,3,19,7,steel);b(18*s,15,-4,3,12,5,ink)
 b(16*s,15,-3,1,9,2,cyan)
 b(s*18,25,-11,11,4,10,white);b(s*18,30,-11,4,11,6,ink)
 b(s*16,22,-11,9,1,6,accent)
 b(s*18,25,-6,10,3,2,ink)
 b(s*17,25,-5,5,1,1,accent);b(s*21,25,-5,1,1,1,warm)
 b(s*22,10,-4,2,11,4,blue);b(s*21,15,-1,3,1,2,gold)
 for(let j=0;j<4;j++)b(s*19,j*3+11,0,2,2,1,j===2?warm:steel)
 }
})
build(holo,b=>{
 for(let i=-6;i<=6;i++){
 let w=5-floor(abs(i)*.58)
 b(0,13,i,w,1,1,[0x297aff,2.35])
 if(i>0)for(let s of sides)b(s*3,13,i,1,1,1,accent)
 }
 b(0,14,2,2,1,4,cyan);b(0,15,3,1,1,2,warm)
 for(let s of sides){b(2*s,13,-5,1,1,6,hot);b(3*s,13,1,1,1,3,cyan)}
})
for(let j=0;j<16;j++){
 let s=j%2?1:-1,x=s*(7+floor(j/8)*5),z=(floor(j/2)%4)*6-9
 let m=build(holo,b=>{b(0,0,0,1,1,3,j%5?[0x56e8ff,2.45]:[0xffab46,3.7]);b(0,0,1,3,1,1,j%5?[0x56e8ff,2.45]:[0xffab46,3.7])},x,5+j%4+floor(j/8)*2,z)
 ray(m,aqua).set(V(0,0,1),V(0,0,6),.24,1.18);markers.push(m)
 ray(m,aqua).set(V(0,0,0),V(0,2-m.position.y,0),.05,.31)
}
for(let i=0;i<3;i++){
 let a=ring(holo,aqua);a.rotation.x=PI/2;a.scale.setScalar(11+i*4);a.position.y=i*4+2;a.k.value=.39;arcs.push(a)
}
glow(bridge,[0,8,-4],32,aqua,.23)
for(let s of sides)for(let j=0;j<3;j++){
 let o=group(bridge,s*(j===1?38:29),j===1?24:19,12-j*23)
 o.rotation.y=-s*.56
 let pane=build(o,b=>b(0,0,0,j===1?20:15,j===1?12:9,1,[0x329ddf,.92]))
 let m=pane.material
 pane.material=shader(m.vertexShader,m.fragmentShader.replace('vec4(col,1.)','vec4(col,.29)'),U,{transparent:true,depthWrite:false})
 build(o,b=>{
 for(let h of sides){
 b(h*7,3*h,1,1,3,1,accent);b(h*6,4*h,1,3,1,1,accent)
 b(-h*6,4*h,1,3,1,1,ice)
 }
 for(let i=0;i<3;i++)b(1,2-i*2,1,7-i*2,1,1,i===j?amberPanel:accent)
 b(-4,1,1,1,4,1,steel);b(-4,-2,1,1,1,1,warm)
 })
 data.push(build(o,b=>b(0,0,0,2,1,1,hot),0,-3,1))
 projectors.push(o)
}
let windowsFleet=[[-86,22,-378,25],[52,47,-418,4],[155,-8,-551,35],[6,9,-684,3]].map(a=>modelShip(bridge,...a))
function bridgeMotion(t){
 data.forEach((o,i)=>o.position.x=round(sin(t*2.6+i)*4))
 projectors.forEach((o,i)=>o.position.y=(i%3===1?24:19)+sin(t*1.4+i)*.71)
 holo.rotation.y=.46*(t-29)
 markers.forEach((o,i)=>o.position.z=(floor(i/2)%4)*6-9+sin(i+t)*2)
 arcs.forEach((o,i)=>{o.rotation.y=sin(i+t)*.22;o.position.y=5+i*3+sin(t*1.7+i)*1.4})
 light([0,12,-4],53,aqua,1.67);light([0,14,-57],52,[.6,.75,1.],1.3)
 for(let s of sides)for(let i=0;i<6;i++)light([s*31,11,49-i*18],29,i%2?[.42,.83,1.2]:aqua,1.45)
 windowsFleet.forEach((o,i)=>{o.position.y=[0,32,-9,9][i]+sin(t*.53+i)*8;o.rotation.y=.41*sin(.47*t+i);o.position.z=[-460,-588,-704,-796][i]-(t-30)*11})
}


let wheels=[],runners=[],feeds=[],induction=[]
build(core,b=>{
 for(let s of sides){
 b(0,128*s,0,258,8,258,black)
 for(let l=0;l<3;l++)rim(b,0,s*(119-l*9),0,70-l*12,11,15,l%2?steel:ink)
 for(let j=-4;j<=4;j++){
 b(124*s,0,27*j,8,250,26,ink);b(27*j,0,124*s,26,250,8,ink)
 b(117*s,0,27*j,8,248,11,blue);b(27*j,0,117*s,11,248,8,blue)
 b(112*s,0,27*j,2,235,2,j%3?cyan:warm);b(27*j,0,112*s,2,235,2,j%3?cyan:warm)
 }
 }
 for(let j=-3;j<=3;j++){
 let y=36*j
 rim(b,0,y,0,122,6,31,blue);rim(b,0,y-4,0,104,5,9,black)
 rim(b,0,y+4,0,96,2,6,ice);rim(b,0,y,0,92,1,2,cyan)
 for(let i=-4;i<=4;i++)for(let s of sides){
 b(s*109,y+10,i*26,14,13,18,steel)
 b(s*101,y+11,i*26,2,5,12,black)
 b(s*100,y+11,i*26,1,1,9,warm)
 }
 }
 for(let s of sides){
 for(let i=0;i<8;i++){
 let x=round(22*cos(i*.7854)),z=round(22*sin(i*.7854))
 b(x,s*78,z,9,86,9,ink);b(x,s*62,z,12,63,12,ice)
 b(round(x*1.25),s*61,round(z*1.25),3,48,3,cyan)
 b(x,s*31,z,10,9,10,red)
 }
 rim(b,0,42*s,0,32,9,13,steel);rim(b,0,36*s,0,29,2,8,cyan)
 }
 for(let i=0;i<6;i++){
 let y=-103+i*41
 rim(b,0,y,0,18,15,10,ink);rim(b,0,y,0,19,9,3,cyan);rim(b,0,y+6,0,20,3,4,steel)
 }
 rim(b,0,0,0,11,224,11,hot)
 for(let i=0;i<12;i++){
 let x=round(14*sin(i*PI/6)),z=round(14*cos(i*PI/6))
 b(x,0,z,3,76,3,blue);b(x,0,z,1,59,5,cyan)
 }
})
for(let i=0;i<8;i++){
 let o=group(core);o.rotation.y=i*PI/4
 build(o,b=>{
 b(0,0,-103,12,247,14,black)
 for(let s of sides){
 b(s*7,0,-101,4,248,14,steel);b(s*6,0,-93,2,245,2,ice)
 for(let j=-3;j<4;j++){
 b(s*5,j*36+3,-92,7,13,9,ink);b(s*5,j*36+4,-87,4,3,2,warm)
 for(let k=0;k<3;k++){
 b(s*6,j*36+13+6*k,-94,4,4,4,blue)
 b(s*6,j*36+13+6*k,-92,2,1,1,k===0?accent:steel)
 }
 b(s*5,j*36,-87,3,1,1,steel)
 }
 }
 for(let s of sides)if(i%2===0){
 b(0,s*75,-62,16,11,70,blue);b(0,s*74,-66,7,16,67,black)
 for(let j=0;j<8;j++)b(0,s*(77+j*4),-46-j*6,13,16,15,steel)
 for(let l of sides){b(l*8,s*75,-62,2,2,67,cyan);b(l*9,75*s,-43,4,12,12,ice)}
 }
 })
}
for(let i=0;i<5;i++){
 let r=[34,40,43,39,34][i]
 let a=group(core,0,(i-2)*24,0);wheels.push(a)
 build(a,b=>{
 rim(b,0,0,0,r,5,6,ink);rim(b,0,3,0,r+1,1,5,i%2?warm:cyan)
 rim(b,0,-3,0,r-1,2,7,ice)
 })
 for(let j=0;j<12;j++){
 let o=group(a);o.rotation.y=j*PI/6
 build(o,b=>{
 b(0,0,r,11,9,9,blue);b(0,0,r+5,8,12,4,j%3?white:red)
 b(0,0,r+8,4,6,2,black);b(0,0,r+9,2,5,1,j%2?cyan:warm)
 b(0,0,r-7,6,6,11,steel);b(0,0,r-13,5,5,2,hot)
 for(let s of sides){
 b(0,s*5,r+7,6,2,1,ink);b(0,s*5,r+8,2,1,1,j%3?accent:warm)
 b(0,5*s,r-6,3,3,8,blue);b(0,7*s,r-7,1,1,5,cyan)
 b(4*s,0,r+7,1,7,2,steel);b(4*s,0,r+8,1,3,1,gold)
 }
 for(let s of sides){b(s*4,4,r,2,6,9,ink);b(s*4,7,r,2,1,4,cyan);b(s*4,1,r+5,1,5,2,steel)}
 })
 }
}
for(let j=0;j<33;j++){
 let a=j*PI*2/33,x=21*sin(a),z=21*cos(a)
 runners.push(build(core,b=>b(0,0,0,2,7+j%9,2,j%3?cyan:hot),x,0,z))
}
for(let j=0;j<4;j++)for(let s of sides)for(let i=0;i<3;i++){
 let a=group(core,0,s*75,0);a.rotation.y=PI*.5*j
 let o=build(a,b=>{for(let l of sides)b(l*10,0,0,3,3,8,hot)})
 feeds.push(o)
}
for(let j=0;j<9;j++){
 let o=ring(core,j%3?aqua:plasma)
 o.rotation.x=PI/2
 induction.push(o)
}
let heart=[]
for(let i=0;i<12;i++){
 let a=i*PI/6
 let o=glow(core,[24*sin(a),0,24*cos(a)],35,aqua,1,.18)
 heart.push(o)
}
let aura=glow(core,[0,0,0],127,aqua,1,.28)
function coreMotion(t){
 feeds.forEach((o,i)=>o.position.z=-39-(t*24+i*19)%57)
 wheels.forEach((o,i)=>{o.rotation.set(.19*cos(t*.56+i),t*(i%2?-.32:.28),.22*sin(t*.63-i),'ZXY');o.position.y=(i-2)*24+3*sin(t*1.46+i)})
 runners.forEach((o,i)=>o.position.y=(i%2?1:-1)*((i*11+t*31)%125-62))
 aura.k.value=.8+.38*sin(t*2)
 heart.forEach((o,i)=>{
 o.position.y=22*cos(t*1.65+i*.52)
 o.k.value=.41+.19*sin(t*2+i*.52)
 })
 induction.forEach((o,i)=>{
 let k=(i/9+t*.31)%1
 o.position.y=(k-.5)*118
 o.scale.setScalar(27+7*sin(PI*k))
 o.k.value=sin(PI*k)*(.38+.23*cos(t*2+i))
 })
 for(let i=0;i<7;i++)light([0,-90+i*30,0],96,aqua,1+.65*sin(i+t*2))
 for(let i=0;i<8;i++)light([sin(i*PI/4)*86,70*sin(i+t),cos(i*PI/4)*86],55,fire,1)
}
let locks=[],cells=[],packets=[]
build(hall,b=>{
 b(0,-36,-182,110,6,385,ink);b(0,36,-182,110,5,385,ink)
 for(let j=0;j<12;j++){
 let z=-14-30*j
 for(let s of sides){
 b(s*52,0,z,5,70,31,blue)
 for(let l of sides){
 b(s*9,31*l,z,10,5,29,steel);b(s*7,l*28,z,3,2,27,warm)
 b(s*22,28*l,z,13,13,28,black);b(s*18,l*21,z,3,2,25,cyan)
 b(s*40,l*23,z,21,17,16,steel);b(s*39,l*16,z,13,8,12,black)
 for(let i=-1;i<=1;i++){
 b(s*19,l*23,z+i*7,7,4,4,steel)
 b(s*16,l*23,z+i*7,1,2,3,i?ink:cyan)
 }
 b(s*29,l*22,z,11,16,23,ice);b(s*28,l*13,z,10,4,20,red)
 b(s*28,l*10,z,6,3,17,warm)
 }
 b(s*30,0,z,9,18,12,[0xff6925,3.3]);b(s*25,0,z,2,17,4,[0xffca63,4.8]);for(let k=-2;k<=2;k++)b(s*24,4*k,z,2,1,13,ink)
 for(let k of sides){
 b(s*30,0,z+9*k,13,39,5,ink);b(s*23,0,z+9*k,5,27,4,steel);for(let i=-1;i<=1;i++)b(s*20,14*i,z+9*k,4,4,6,ink)
 b(s*20,0,z+9*k,1,17,2,warm)
 }
 for(let k=-2;k<3;k++)b(s*39,7*k,z,2,2,26,cyan)
 }
 if(j%2===0){
 for(let s of sides){
 for(let k=-1;k<=1;k++){
 b(5*k,s*25,z+19,4,5,2,ink);b(5*k,s*25,z+20,2,1,1,k===0?cyan:amberPanel)
 }
 for(let k of sides){b(s*19,k*9,z+19,4,9,3,ink);b(s*19,k*9,z+21,2,5,1,steel);b(s*19,k*9,z+22,1,2,1,warm)}
 }
 arch(b,z+14,20,0,25,7,8,blue);arch(b,z+9,17,0,22,3,3,ice);arch(b,z+7,16,0,21,1,1,warm)}
 }
 b(0,0,-376,107,76,5,black)
 for(let i=0;i<5;i++)arch(b,-374+i*4,12+i*6,0,10+i*5,5,4,[hot,ink,warm,blue,ice][i])
 b(0,0,-371,22,20,4,[0xff9732,5])
})
for(let j=0;j<12;j++)for(let s of sides){
 let a=build(hall,b=>{
 b(0,0,0,6,31,3,ink)
 b(-s*2,0,0,4,12,5,blue)
 b(-s*4,0,0,1,9,3,black)
 for(let k=-1;k<=1;k++)b(-s*5,3*k,0,1,1,2,k?amberPanel:cyan)
 for(let l of sides){
 b(-s*3,0,3*l,1,11,1,steel)
 b(0,0,3*l,3,10,2,black)
 b(0,0,4*l,1,7,1,amberPanel)
 }
 for(let l of sides){
 b(0,10*l,0,6,7,17,steel);b(-s*3,10*l,0,2,5,13,white)
 b(-s*4,10*l,0,1,2,8,warm);for(let j of sides)b(-s*4,10*l,j*7,2,4,2,ink)
 }
 },s*18,0,-14-30*j);locks.push(a)
}
for(let j=0;j<32;j++){
 let s=j%2?1:-1
 cells.push(build(hall,b=>{b(0,0,0,4,3,10,hot);b(0,0,7,2,2,2,warm)},j%4<2?7:-7,s*25,0))
}
for(let i=0;i<6;i++){
 let o=group(hall)
 build(o,b=>{
 for(let s of sides){
 b(s*11,0,0,2,5,11,black)
 b(s*11,0,-5,3,6,3,ice)
 b(s*10,0,0,2,3,9,[0xff9d47,4])
 b(s*10,0,6,2,2,3,hot)
 }
 })
 for(let s of sides){
 ray(o,fire).set(V(10*s,0,6),V(10*s,0,21),1.65,.75)
 glow(o,[s*10,0,1],13,fire,.62)
 }
 packets.push(o)
}
glow(hall,[0,0,-352],72,fire,1.18,.55)
function hallMotion(t){
 packets.forEach((o,i)=>o.position.z=24-((i*66+t*103)%396))
 locks.forEach((o,i)=>o.position.x=(i%2?1:-1)*(18.35+4.35*cos(t*2.8-i*.44)))
 cells.forEach((o,i)=>o.position.z=-((t*74+floor(i/4)*48+9*(i%2))%376))
 for(let i=0;i<12;i++)light([0,2,-13-i*30],58,fire,1.05+.68*cos(t*2.8-i*.88))
 light([0,0,-344],105,fire,3)
 for(let i=0;i<3;i++)light([0,-15,-(t*74+i*144)%376],46,aqua,1.5)
}
export function interior(t){
 let id=t<16||t>=46?0:t<27?3:t<33?1:t<40?2:4
 U.room.value=id===3&&t<21.92?0:id
 rooms.forEach((o,i)=>o.visible=i+1===id)
 if(id)[bridgeMotion,coreMotion,hangarMotion,hallMotion][id-1](t)
 return U.room.value
}
