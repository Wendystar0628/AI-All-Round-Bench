import {model} from './models.js'
import {group,box,gem,cyl,ring,glow,rod,glass,V,pi,tau,red,blue,white,neon,gold,mint,ink,metal} from './art.js'
export function overlay3D(scene,g){
 let remains=[],packets=[],holes=[],slow=[],sparks=[],oldNet,decals=group(scene)
 // Flow markers are positioned on the same weighted paths that drive the simulation.
 function rewire(){
 packets.forEach(o=>o.mesh.removeFromParent());packets=[]
 g.net.paths.forEach((p,j)=>{
 for(let i=0;i<3;i++){
 let o=group(decals)
 box(o,'!#b9ecff',0,0,0,.084,.054,.172)
 box(o,'!'+neon,0,0,-.159,.031,.023,.179);glow(o,neon,0,.043,0,.432,.56)
 packets.push({p,mesh:o,offset:i/3,j})
 }
 })
 oldNet=g.net
 }
 function portal(c){
 let o=group(decals,c.x,.129,c.z)
 if(g.i==1){
 cyl(o,'!#080321',0,0,0,.497,.08,24)
 ring(o,'!#e958ff',0,.04,0,.448,.058)
 for(let j=0;j<3;j++){ring(o,'!#a261ff',0,.17*j,0,.39-.071*j,.021,7).rotation.y=j*.53}
 glow(o,'#be35ff',0,.37,0,1.96)
 }else{
 for(let s of [-1,1]){
 box(o,'#322039',s*.397,.344,0,.153,.786,.88,.044)
 box(o,'!'+red,s*.397,.758,0,.083,.045,.63)
 for(let j=0;j<4;j++)box(o,'!'+red,s*.397,.171*j+.138,.463,.091,.057,.062)
 }
 for(let s of [-1,1])box(o,'!'+red,0,.437,0,.842,.102,.099).rotation.z=s*pi/4
 box(o,glass(red,.37),0,.357,0,.717,.71,.37)
 glow(o,red,0,.3,.13,1.34)
 }
 return o
 }
 function fracture(v){
 let {root,update}=model(scene,v)
 update(g.t);root.updateMatrixWorld(true)
 let parts=[]
 root.traverseVisible(m=>{
 if(m.isMesh&&!m.material.transparent)parts.push(m)
 })
 let center=V(root.position.x,root.position.y+(v.c?.67:v.k==4?1.66:.44),root.position.z)
 let pieces=parts.map((m,j)=>{
 scene.attach(m)
 let vec=m.position.clone().sub(center).normalize()
 vec.x+=Math.cos(j*2.4)*.59;vec.z+=Math.sin(j*2.4)*.59;vec.y+=.34
 return {m,vec,home:m.position.clone(),scale:m.scale.clone(),rotation:m.rotation.clone()}
 })
 root.removeFromParent()
 remains.push({pieces,start:g.t,length:v.k>=6&&!v.c?.72:.36})
 }
 function addFX(type,v,w,k){
 let o=group(scene,v.x,v.c&&v.c.type=='pad'?.32:.127,v.z),life=.59
 if(['die','leak','break'].includes(type)){
 let boss=v.k>=6&&!v.c
 if(type!='leak')fracture(v)
 life=boss?1.24:.53
 for(let j=0;j<(boss?26:11);j++){
 let s=(boss?.196:.083)*(1+(j%3)*.35)
 let part=box(o,j%3==1?(v.c?metal:'#a11644'):j%3==2?'!'+(v.c?blue:red):'!'+gold,0,.21,0,s,s*.786,s*.826)
 part.userData.ang=2.399*j
 }
 o.position.y+=v.k==4&&!v.c?1.23:0
 }else if(type=='beam'&&k!=3){
 let y=v.c?v.c.type=='pad'?1.19:.86:v.k>=6?1.03:.62
 let aimY=w.c?w.c.type=='pad'?1.12:.74:w.k==4?1.76:w.k>=6?1.05:.51
 let from=V(v.ox||0,y-o.position.y,v.oz||0),to=V(w.x+(w.ox||0)-v.x,aimY-o.position.y,w.z+(w.oz||0)-v.z)
 let col=k==4?'#b581ff':k==5?mint:k==13?'#fb52e4':k>=10?'#ff412e':'#45c6ff'
 let tip=group(o,...from);glow(tip,col,0,0,0,k==11?1.64:1.1,.95)
 if(k==4){
 gem(tip,'!'+white,0,0,0,.138,.189)
 ring(tip,'!'+col,0,0,0,.232,.029,6)
 }else if(k==5){
 for(let a of [0,1])box(tip,'!'+mint,0,0,0,a?.05:.251,a?.251:.05,.061)
 }else{
 ring(tip,'!'+col,0,.031,0,k==11?.393:.23,.038,8)
 gem(tip,'!'+white,0,0,0,.097,.138)
 }
 life=k==4?.42:k==5?.426:.25
 o.userData.move=f=>{
 let a=Math.min(1,f*(k==4?2.33:k==5?1.45:3))
 tip.position.lerpVectors(from,to,a)
 if(k==4||k==5)tip.position.y+=Math.sin(a*pi)*(k==4?.88:.45)
 tip.rotation.y=pi*2*f;tip.scale.setScalar(Math.min(1,(1-f)*2))
 }
 }else if(type=='phase'||type=='skill'||type=='blast'||type=='shell'||type=='item'||type=='seal'||type=='open'){
 let col=type=='phase'||type=='blast'||type=='seal'?red:type=='shell'?blue:type=='item'&&w==7?gold:neon
 let r=type=='skill'?v.range:type=='item'&&w==7?2.24:type=='phase'||type=='shell'?2.29:.74
 life=type=='phase'?1.34:.779
 for(let j=0;j<3;j++)ring(o,'!'+col,0,.19*j,0,r,.026,32)
 for(let j=0;j<20;j++){
 let a=j*pi/10
 box(o,'!'+col,r*Math.sin(a),0,r*Math.cos(a),.038,.493,.036)
 }
 }else if(type=='beam'&&k==3){
 life=.165
 let y=w.k==4?1.8:w.k>=6?1.2:.49,d=V(w.x-v.x,y-o.position.y,w.z-v.z)
 let len=d.length()
 if(v.branch==1)d.multiplyScalar(v.range/Math.max(.15,Math.hypot(d.x,d.z)))
 let p=V(0,.759,0)
 if(v.branch==1)d.y=Math.max(.35,Math.min(2,d.y))
 let a=p.clone().lerp(d,Math.min(.69,.72/len))
 rod(o,'!'+(v.branch==1?gold:v.branch==2?'#d591ff':neon),a,d,.052)
 rod(o,'!'+white,a,d,.039)
 glow(o,neon,...a,1.38)
 }else{o.removeFromParent();return}
 sparks.push({o,start:g.t,type,life})
 }
 function update(){
 let t=g.t
 remains=remains.filter(({pieces,start,length})=>{
 let f=(t-start)/length
 pieces.forEach(({m,vec,home,scale,rotation},j)=>{
 if(f>=1){m.removeFromParent();return}
 m.position.copy(home).addScaledVector(vec,f*.54)
 m.position.y+=f*(1.22-f*2.03)
 m.rotation.copy(rotation);m.rotation.z+=Math.sin(3.83*j)*f*3;m.rotation.y+=f*3
 m.scale.copy(scale).multiplyScalar(1-f*f)
 })
 return f<1
 })
 if(oldNet!=g.net)rewire()
 for(let {p,mesh,offset,j} of packets){
 let k=(t*1.52+offset*p.length)%(p.length-1),u=p[k|0],v=p[(k|0)+1],x=v.x-u.x,z=v.z-u.z
 mesh.rotation.y=Math.atan2(x,z)
 mesh.position.set(u.x+x*(k%1)+z*.265,.126,u.z+z*(k%1)-x*.265)
 }
 for(let c of g.cells){
 if(c.hole>0&&!c.wall){c.wall=portal(c);holes.push(c)}
 if(c.slow>0&&!c.old&&!c.mark){
 let o=c.mark=group(decals,c.x,.013,c.z)
 for(let side of [-1,1])box(o,'!'+gold,0,.023,side*.388,.843,.026,.036)
 for(let j=-2;j<=2;j++)box(o,'!'+gold,j*.12,0,0,.046,.012,.467).rotation.y=.35
 slow.push(c)
 }
 }
 holes=holes.filter(c=>{if(c.hole<=0){c.wall.removeFromParent();c.wall=null;return false}
 if(g.i==1)c.wall.rotation.y=t*4
 return true})
 slow=slow.filter(c=>{if(c.slow<=0){c.mark.removeFromParent();c.mark=null;return false}return true})
 sparks=sparks.filter(({o,start,life,type})=>{
 let f=(t-start)/life
 if(f>=1){o.removeFromParent();return false}
 if(type=='beam'){o.userData.move?.(f);return true}
 o.children.forEach((v,j)=>{
 if(v.userData.ang!=null){
 let a=v.userData.ang,d=(.35+j%5*.161)*f
 v.position.set(d*Math.sin(a),.2+Math.sin(f*pi)*(.3+j%4*.29),d*Math.cos(a))
 v.rotation.set(f*7+j,f*5,f*12+j)
 v.scale.setScalar((.09+j%3*.026)*(1-f)*(life>1?2:1))
 }else{
 let u=Math.min(1,f*1.6)
 if(j<3){v.position.y=f*f*(.36+j*.258);v.scale.setScalar(v.geometry.parameters.radius*u*(v.userData.radius??(v.userData.radius=v.scale.x)));v.visible=f<.62+j*.19}
 else {v.position.y=f*(1+j%4*.3);v.scale.y=(1-f)*.46}
 }
 })
 return true
 })
 }
 return {addFX,update}
}
