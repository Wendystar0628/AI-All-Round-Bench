import * as T from './three.js'
export {T}
export const pi=Math.PI,tau=pi*2,V=(x,y,z)=>new T.Vector3(x,y,z)
let geos={},mats={},seed=1
function rand(){seed=(seed*16807)%2147483647;return seed/2147483647}
export const palettes=[
['#36fdef','#05addf','#285cbb','#0b1c40','#3467af','#091739'],
['#c99aff','#785aff','#6755c3','#181536','#724cb6','#150e36'],
['#ffb95c','#f26539','#9a4958','#211c35','#ad5160','#1c1327']]
export const neon='#47fbf1',blue='#399aff',red='#ff3863',gold='#ffc55e',ink='#112040',metal='#354f83',white='#dcf6ff',mint='#39ffad'
export const group=(p,x=0,y=0,z=0)=>{let g=new T.Group();p.add(g);g.position.set(x,y,z);return g}
function geo(k,...a){
 let id=[k,...a].join('/')
 if(geos[id])return geos[id]
 let g
 if(k=='panel'){
 let [w,l,r,h]=a,s=new T.Shape(),b=Math.min(h*.2,.022);w=w/2-b;l=l/2-b;r=Math.min(r,w,l)
 for(let [x,z] of [[-w+r,-l],[w-r,-l],[w,-l+r],[w,l-r],[w-r,l],[-w+r,l],[-w,l-r],[-w,-l+r]])s.curves.length||s.currentPoint.x?s.lineTo(x,z):s.moveTo(x,z)
 g=new T.ExtrudeGeometry(s,{depth:h-2*b,bevelSegments:1,bevelSize:b,bevelThickness:b}).rotateX(-pi/2).translate(0,-h/2+b,0)
 }else g=new T[k+'Geometry'](...a)
 return geos[id]=g
}
function mat(c){
 if(c.isMaterial)return c
 return mats[c]??=(c[0]=='!'?new T.MeshBasicMaterial({color:c.slice(1)}):new T.MeshPhongMaterial({color:c,shininess:38,specular:0x344664,flatShading:true}))
}
export function mesh(p,geometry,c,x,y,z){
 let o=new T.Mesh(geometry,mat(c));o.position.set(x,y,z);p.add(o);return o
}
export function box(p,c,x,y,z,w,h,d,r=0){
 let o=mesh(p,r?geo('panel',w,d,r,h):geo('Box'),c,x,y,z)
 if(!r)o.scale.set(w,h,d)
 return o
}
export function cyl(p,c,x,y,z,r,h,n=12,b=1){let o=mesh(p,geo('Cylinder',1,b,1,n),c,x,y,z);o.scale.set(r,h,r);return o}
export function ring(p,c,x,y,z,r,t=.018,n=48){let o=mesh(p,geo('Torus',1,+(t/r).toFixed(4),5,n),c,x,y,z);o.rotation.x=pi/2;o.scale.setScalar(r);return o}
export function gem(p,c,x,y,z,w,h=w,n=0){let o=mesh(p,geo('Octahedron',1,n),c,x,y,z);o.scale.set(w,h,w);return o}
export function rod(p,c,a,b,r=.02){
 let d=b.clone().sub(a),m=a.clone().lerp(b,.5),o=cyl(p,c,...m,r,d.length(),6)
 o.quaternion.setFromUnitVectors(V(0,1,0),d.normalize());return o
}
export function glass(c,a=.35){let k=c+a;return mats[k]??=new T.MeshBasicMaterial({transparent:true,opacity:a,color:c,side:T.DoubleSide,depthWrite:false})}
function texture(draw,w=128,h=128){let c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'));let t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t}
const soft=texture(ctx=>{let g=ctx.createRadialGradient(64,64,0,64,64,64);[1,.62,.29,.14,.06,.018,0].forEach((v,i)=>g.addColorStop(i/6,'rgba(255,255,255,'+v+')'));ctx.fillStyle=g;ctx.fillRect(0,0,128,128)})
export function glow(p,c,x,y,z,s,a=.65){
 let k='gl'+c+a,m=mats[k]??=new T.SpriteMaterial({map:soft,color:c,transparent:true,opacity:a,blending:T.AdditiveBlending,depthWrite:false})
 let o=new T.Sprite(m);p.add(o);o.position.set(x,y,z);o.scale.set(s,s,1);return o
}
export function shadow(p,x,y,z,w=1.4){
 let m=mats.shadow??=new T.MeshBasicMaterial({map:soft,color:'#010822',transparent:true,opacity:.97,depthWrite:false})
 let o=mesh(p,geo('Plane',1,1),m,x,y,z);o.rotation.x=-pi/2;o.scale.setScalar(w);return o
}
export function batch(root){
 let dict={};root.updateMatrixWorld(true)
 let inv=root.matrixWorld.clone().invert()
 root.traverse(o=>{if(o.isMesh&&!o.isInstancedMesh){let k=o.geometry.id+'_'+o.material.id;(dict[k]??=[]).push(o)}})
 for(let arr of Object.values(dict)){
 if(arr.length<2)continue
 let b=new T.InstancedMesh(arr[0].geometry,arr[0].material,arr.length)
 arr.forEach((o,i)=>{b.setMatrixAt(i,inv.clone().multiply(o.matrixWorld));o.removeFromParent()})
 root.add(b)
 }
 return root
}
export function lighting(scene,i,home){
 let [a,b,c,d,e,f]=palettes[i]
 scene.background=new T.Color(f);scene.fog=new T.FogExp2(home?d:f,home?.0065:.0075)
 scene.add(new T.HemisphereLight(0xe5f4ff,0x8393ff,1.15))
 for(let [color,x,y,z,int] of [[0xfffaff,-7,11,4,2.78],[a,6,3,-5,1.68],[0x466aff,5,2,7,1.1]]){
 let l=new T.DirectionalLight(color,int);scene.add(l);l.position.set(x,y,z)
 if(x<0&&!home){
 l.castShadow=true;l.shadow.mapSize.set(2048,2048)
 Object.assign(l.shadow.camera,{left:-11,right:11,bottom:-11,top:11,near:.16,far:36})
 l.shadow.normalBias=.013;l.shadow.bias=-.00022;l.shadow.radius=2.2
 l.position.add(V(7,0,4.5));l.target.position.set(7,0,4.5);scene.add(l.target)
 }
 }
}
function city(p,x,y,z,h,w,i){
 let [a,b,c,d]=palettes[i]
 let top=y+h,L=rand()>.65?a:b
 box(p,d,x,y+h*.5,z,w,h,w)
 box(p,c,x,top,z,w*1.01,.06,w*1.01)
 box(p,d,x,top+.06,z,w*.85,.1,w*.85)
 for(let k=0;k<3;k++){
 let l=rand()*.7+.08
 box(p,'!'+(k?c:L),x+w*(k-1)*.29,top-h*l*.5,z+w*.503,w*.042,h*l,.01)
 box(p,'!'+(k?c:L),x+w*.503,top-h*l*.5,z+w*(k-1)*.29,.01,h*l,w*.042)
 }
 if(rand()<.38){cyl(p,metal,x,top+.35,z,.022,.7,6);box(p,'!'+L,x,top+.71,z,.058,.066,.058)}
}
export function backdrop(scene,i,home=false){
 seed=98764+i
 let [a,b,c,d,e,f]=palettes[i],bg=group(scene),Y=home?-3.2:-5.8
 let floor=box(bg,d,0,Y-1,0,90,.1,90)
 for(let j=-35;j<36;j++){
 box(bg,c,j,Y-.93,0,.011,.01,80);box(bg,c,0,Y-.93,j,80,.01,.011)
 for(let k=0;k<3;k++){
 let z=rand()*48-24,l=rand()*13+3
 box(bg,'!'+(rand()<.13?b:c),j,Y-.91,z,.028,.012,l)
 box(bg,'!'+c,z,Y-.91,j,l,.012,.02)
 }}
 for(let j=0;j<410;j++){
 let x=rand()*44-22,z=rand()*38-19
 if(Math.abs(x)<(home?5:12)&&Math.abs(z)<(home?5:7))continue
 let w=.38+rand()*1.3,h=(home?5.6:4.3)*rand()+.4
 city(bg,x,Y-.95,z,h,w,i)
 }
 for(let j=0;j<300;j++){
 let x=rand()*42-21,z=rand()*42-21
 if(Math.abs(x)<9&&Math.abs(z)<6)continue
 box(bg,'!'+(j%3?b:a),x,rand()*6-4,z,.035,.04,.035)
 }
 for(let j=0;j<22;j++){
 let x=rand()*34-17,z=rand()*26-13
 glow(bg,j%2?c:b,x,Y+2,z,6+rand()*7,.42)
 }
 let flow=group(scene)
 if(!home){bg.position.set(i==1?7.5:7,0,i==2?5:4.5);flow.position.copy(bg.position)}
 for(let j=0;j<30;j++){
 let z=rand()*28-14,y=Y+rand()*2.8
 let o=box(flow,'!'+(j%2?b:a),0,y,z,rand()*1.4+.2,.032,.028)
 box(bg,'!'+c,0,y-.02,z,45,.014,.013)
 }
 batch(bg)
 return t=>{flow.children.forEach((o,j)=>o.position.x=(j*13.87+t*(j%4+2))%44-22)}
}
function shield(p,w,y,z,depth,c){
 let s=new T.Shape();s.moveTo(0,1.08);s.lineTo(.94,.73);s.lineTo(.87,-.18);s.bezierCurveTo(.8,-.67,.23,-1.03,0,-1.15);s.bezierCurveTo(-.23,-1.03,-.8,-.67,-.87,-.18);s.lineTo(-.94,.73);s.closePath()
 let g=new T.ExtrudeGeometry(s,{depth,bevelSegments:2,bevelThickness:.033,bevelSize:.035,curveSegments:14})
 let o=mesh(p,g,c,0,y,z);o.scale.set(w,w,1);o.userData.unique=true;return o
}
export function hero(scene,i){
 seed=83
 let [a,b,c,d]=palettes[i],base=group(scene),spin=group(scene),crest=group(scene,0,2.86,0)
 for(let j=0;j<5;j++){
 let w=[6,6.28,6.16,5.9,5.5][j]
 box(base,[ink,metal,'!'+b,d,metal][j],0,-.94+j*.23,0,w,.24,w,.48)
 }
 box(base,ink,0,.19,0,5.42,.16,5.42,.38)
 for(let j=0;j<4;j++){
 let edge=group(base);edge.rotation.y=pi*j/2
 for(let k=-10;k<=10;k++){
 let x=k*.228,l=rand()*5+2
 box(edge,k%3?metal:'!'+a,x,-.55,3.18,.105,.37,.18)
 box(edge,'!'+(k%4?c:a),x,-.56,3.2+l/2,.025,.012,l)
 box(edge,'!'+a,x,.02,2.97,.15,.038,.05)
 if(k%5==0)glow(edge,b,x,-.53,3.3,1.3)
 }
 for(let k=-6;k<=6;k++){
 box(edge,ink,k*.301,-.157,2.978,.246,.193,.129)
 box(edge,'!'+(k%3?a:white),k*.301,-.145,3.054,.142,.047,.035)
 box(edge,'!'+(k%4?c:a),k*.25,.287,2.377,.021,.018,.424)
 }
 for(let k=0;k<16;k++){
 let x=rand()*6-3,z=3.88+rand()*2.5
 if(j==0||j==1)z+=1
 city(edge,x,-3.2,z,rand()*(j<2?2.1:4.6)+1,.35+rand()*.45,i)
 }
 box(edge,metal,2,.43,2,.84,.38,.84,.12)
 box(edge,'!'+a,2,.65,2,.64,.075,.64,.09)
 box(edge,d,2,.72,2,.53,.12,.53,.08)
 for(let k=0;k<4;k++)box(edge,'!'+b,1.84+k*.11,.79,2,.043,.01,.34)
 glow(edge,a,2,.73,2,1.2)
 }
 for(let j=0;j<6;j++){
 cyl(base,[metal,'!'+a,ink,c,'!'+b,d][j],0,.29+j*.09,0,2.26-j*.12,.1,48)
 ring(base,'!'+(j%2?b:a),0,.32+j*.09,0,2.31-j*.12,.015)
 }
 for(let j=0;j<100;j++){
 let g=group(spin);g.rotation.y=j*tau/100
 box(g,'!'+(j%5?a:white),0,.86,2.07,.036,.014,j%5?.12:.28)
 if(j%25<14)box(g,'!'+a,0,1.09,2.3,.157,.034,.035)
 }
 ring(base,'!'+a,0,.85,0,1.44,.036)
 cyl(base,glass(a,.065),0,1.38,0,1.44,1.1,56)
 glow(base,a,0,1.04,0,5,.88)
 for(let j=0;j<55;j++){
 let v=rand()*tau,r=1.5+rand(),x=Math.cos(v)*r,z=Math.sin(v)*r
 let h=rand()**3*2.9
 box(base,'!'+(j%3?b:a),x,1+h*.5,z,.012,h+.02,.012)
 box(base,'!'+a,x,1+h,z,.044,.045,.044)
 }
 batch(base);batch(spin)
 shield(crest,1.73,0,-.34,.46,metal);shield(crest,1.71,0,.1,.11,'!'+a);shield(crest,1.61,0,.22,.09,c)
 shield(crest,1.52,0,.32,.08,ink);shield(crest,1.44,0,.4,.035,'!'+a)
 shield(crest,1.405,0,.44,.04,i==0?'#086ab9':i==1?'#562cc7':'#c34627')
 for(let j=-8;j<=8;j++)for(let k=-5;k<=5;k++){
 if(Math.abs(j)+Math.abs(k)>10)continue
 box(crest,glass(a,.28),j*.145,k*.165,.524,.026,.026,.01)
 }
 let lock=group(crest,0,.02,.65)
 let hoop=mesh(lock,geo('Torus',.434,.112,10,40,pi),'!'+white,0,.22,0)
 for(let x of [-.434,.434])box(lock,'!'+white,x,.097,0,.219,.27,.14)
 box(lock,'!'+white,0,-.24,0,1.32,.94,.25,.13)
 cyl(lock,d,0,-.15,.14,.16,.03,32).rotation.x=pi/2
 box(lock,d,0,-.34,.14,.14,.32,.04)
 glow(crest,a,0,0,-.6,8,.85)
 for(let s of [-1,1])glow(crest,a,1.55*s,1.15,.37,1.45,.84)
 crest.rotation.order='YXZ';crest.rotation.x=-.28
 return t=>{crest.rotation.y=.36+Math.sin(t*.67)*.2;crest.position.y=2.99+Math.sin(t*1.55)*.104;spin.rotation.y=t*.19}
}
export const routes=['#ff506e','#ffba48','#d898ff']
export function board(scene,g){
 seed=18
 let i=g.i,[a,b,c,d,e]=palettes[i],root=group(scene),moving=[],center=i==1?7.5:7
 let xmax=i==1?15:14,zmax=i==2?10:9
 for(let x=0;x<=xmax;x++)for(let z=0;z<=zmax;z++){
 let v=g.at(x,z),type=v?.type,old=v?.old
 if(!v&&(i==1&&z>=4&&z<=5||i==2&&x>=5&&x<=9&&z>=4&&z<=7))continue
 let h=.65+rand()*.62
 let top=v?-.2:-.46-rand()*.42
 box(root,d,x,top-h*.5,z,.94,h,.94)
 box(root,c,x,top-h+.1,z,.95,.08,.95)
 if(!v){
 box(root,i==0?'#142646':d,x,top,z,.91,.08,.91,.09)
 if(rand()<.6){
 for(let k=0;k<4;k++)box(root,ink,x-.21+k*.14,top+.055,z,.082,.03,.53)
 box(root,'!'+b,x-.36,top+.055,z+.3,.04,.022,.14)
 }else{
 box(root,c,x,top+.05,z,.45,.06,.45)
 box(root,ink,x,top+.09,z,.4,.06,.4)
 for(let s of [-1,1])for(let j=-1;j<=1;j++)box(root,metal,x+s*.33,top+.06,z+j*.13,.21,.04,.068)
 }continue
 }
 box(root,metal,x,-.235,z,.98,.17,.98,.09)
 box(root,ink,x,-.138,z,.91,.09,.91)
 if(type=='pad'){
 box(root,c,x,-.013,z,.902,.27,.902,.13)
 box(root,'!'+b,x,.103,z,.9,.065,.9,.1)
 box(root,'#829ac6',x,.173,z,.96,.125,.96,.125)
 box(root,'#344e7e',x,.24,z,.793,.035,.793,.1)
 for(let s of [-1,1])for(let t of [-1,1]){
 box(root,'!'+white,x+s*.337,.266,z+t*.284,.032,.01,.092)
 box(root,'!'+white,x+s*.284,.266,z+t*.337,.12,.01,.032)
 }
 for(let k=0;k<2;k++)box(root,'!#c1efff',x,.266,z,k?.37:.089,.012,k?.089:.37)
 continue
 }
 if(type=='prop'){
 box(root,metal,x,-.04,z,.94,.17,.94,.065)
 if(i==0){
 for(let s of [-1,1]){
 let ht=.72+rand()*.65
 box(root,ink,x+s*.215,ht/2,z,.397,ht,.74,.044)
 for(let j=.13;j<ht-.06;j+=.135){
 box(root,metal,x+s*.215,j,z+.374,.34,.093,.02)
 box(root,'!'+(rand()<.2?mint:blue),x+s*.215-.064,j,z+.39,.129,.034,.015)
 }
 box(root,'!'+blue,x+s*.215,ht+.008,z,.258,.024,.52)
 box(root,ink,x+s*.215,ht+.028,z,.22,.028,.46)
 for(let j=-2;j<=2;j++)box(root,metal,x+s*.215,ht+.046,z+j*.078,.184,.014,.035)
 for(let j of [-1,1])cyl(root,metal,x+s*.215,ht+.009,z+j*.307,.035,.028,6)
 for(let j=0;j<4;j++)box(root,metal,x+s*.417,.27,z+j*.101-.18,.024,.31,.054)
 for(let j=0;j<2;j++)box(root,'!'+mint,x+s*.215+.056+j*.055,.133,z+.389,.029,.041,.013)
 }}else if(i==1){
 cyl(root,metal,x,.36,z,.19,.69)
 for(let y of [.24,.44,.55])cyl(root,ink,x,y,z,.234,.058,8)
 let dish=group(root,x,.78,z);dish.rotation.x=.72;dish.rotation.z=.5;dish.rotation.y=x>7?-1.2:.11
 cyl(dish,'#8885c7',0,0,0,.48,.25,16,.3);cyl(dish,ink,0,.127,0,.399,.01,16)
 ring(dish,'!'+a,0,.152,0,.45);ring(dish,'!'+c,0,.146,0,.26,.012,24)
 for(let j=0;j<3;j++)rod(dish,metal,V(.43*Math.cos(j*tau/3),.15,.43*Math.sin(j*tau/3)),V(0,.45,0),.016)
 cyl(dish,'!'+a,0,.48,0,.065,.074,8);cyl(dish,white,0,.28,0,.04,.41);glow(root,a,x,.99,z,.8)
 }else{
 cyl(root,metal,x,.52,z,.35,.98);cyl(root,ink,x,1.02,z,.31,.06)
 for(let j=0;j<4;j++)ring(root,'!'+(j%2?a:b),x,.19+.275*j,z,.35,.029)
 for(let j of [-1,1])cyl(root,'#bf5327',x+j*.345,.58,z+.13,.079,1.1,8)
 for(let h of [.31,.72,1.04])ring(root,ink,x,h,z,.35,.027)
 for(let j=0;j<8;j++)cyl(root,metal,x+.266*Math.sin(j*pi/4),1.066,z+.266*Math.cos(j*pi/4),.032,.026,6)
 ring(root,metal,x,1.057,z,.15,.023,8);cyl(root,'!'+b,x,1.057,z,.113,.01,8)
 box(root,ink,x,.49,z+.381,.312,.289,.129,.038)
 for(let j of [-1,1])box(root,'!'+(j>0?b:a),x,j*.049+.492,z+.447,.184,.042,.014)
 }continue
 }
 box(root,old?'#654557':i==2?'#474463':'#294570',x,-.052,z,.985,.095,.985,.05)
 for(let j=0;j<4;j++){
 let side=group(root,x,0,z);side.rotation.y=j*pi/2
 let linked=v.adj.some(n=>Math.round(Math.sin(side.rotation.y))==n.x-x&&Math.round(Math.cos(side.rotation.y))==n.z-z)
 if(!linked){
 box(side,ink,0,.012,.452,.94,.087,.074)
 box(side,'!'+(old?gold:b),0,.061,.452,.78,.018,.024)
 }else for(let s of [-1,1])box(side,'!'+(old?gold:'#5883ad'),s*.325,.002,.461,.052,.007,.075)
 }
 if(type=='road'&&!old){
 for(let s of [-1,1])for(let d of [-1,1]){
 box(root,'!#739bc3',x+.37*s,.003,z+.357*d,.029,.008,.031)
 box(root,'#243459',x+.34*s,.003,z+.231*d,.105,.006,.013)
 }
 }
 if(old)for(let j=-2;j<=2;j++)box(root,'!#e79f50',x+j*.119,.002,z,.047,.007,.47).rotation.y=.35
 if(type=='node'){
 cyl(root,ink,x,.014,z,.505,.124,8);ring(root,'!'+mint,x,.092,z,.428,.036,8)
 cyl(root,'#057972',x,.083,z,.364,.04,8)
 box(root,'!'+mint,x,.119,z,.39,.033,.39).rotation.y=pi/4
 box(root,ink,x,.14,z,.229,.025,.229).rotation.y=pi/4
 glow(root,mint,x,.245,z,1.4,.44)
 }
 if(type=='input'){
 let col=routes[g.inputs.indexOf(v)]
 let port=group(root,x,0,z)
 let step=v.adj[0];port.rotation.y=Math.atan2(step.x-x,step.z-z)
 for(let s of [-1,1]){
 box(port,ink,s*.486,.55,0,.24,1.12,.58,.038)
 box(port,'!'+col,s*.46,.56,.309,.09,1.04,.027)
 box(port,metal,s*.492,.35,.15,.27,.38,.64,.044)
 for(let h of [.25,.34,.43])box(port,ink,s*.486,h,.475,.162,.041,.024)
 for(let j=0;j<3;j++)box(port,'!'+col,s*(.23+.093*j),1.305,0,.054,.026,.32)
 }
 box(port,ink,0,1.16,0,1.24,.27,.54,.07)
 box(port,'!'+col,0,1.17,.277,.87,.109,.03)
 box(port,glass(col,.36),0,.54,0,.85,1.08,.1)
 for(let j=0;j<7;j++)box(port,'!'+col,0,.12*j+.15,.05,.8,.018,.02)
 glow(port,col,0,.7,.12,1.98)
 }
 if(type=='output'){
 for(let j=0;j<4;j++)cyl(root,[ink,'!'+neon,metal,ink][j],x,.045+j*.091,z,.74-.059*j,.11,8)
 for(let j=0;j<4;j++){
 let o=group(root,x,0,z);o.rotation.y=pi/4+j*pi/2
 box(o,metal,0,.44,.55,.27,.82,.22,.037);box(o,'!'+neon,0,.5,.67,.095,.63,.02)
 }
 let spin=group(scene,x,1,z);moving.push(spin)
 gem(spin,'!'+neon,0,0,0,.36,.675);gem(spin,glass(blue,.54),0,0,0,.49,.8)
 ring(spin,'!'+white,0,0,0,.52,.022,6).rotation.set(1.2,0,.3)
 glow(spin,neon,0,0,0,2.55,.93)
 }
 }
 for(let j=0;j<4;j++){
 let o=group(root,center,-1.11,zmax/2);o.rotation.y=j*pi/2
 let l=(j%2?zmax:xmax)+1,z=(j%2?xmax:zmax)*.5+.55
 box(o,d,0,0,z,l,.29,.18);box(o,'!'+b,0,0,z+.1,l,.038,.021)
 for(let k=-l/2+.3;k<l/2;k+=2){
 box(o,metal,k,0,z,.9,.49,.32,.05);
 for(let j=-1;j<=1;j++)box(o,ink,k+j*.21,.26,z,.133,.057,.201)
 for(let j of [-1,1])box(o,ink,k+j*.389,0,z+.17,.058,.331,.028);box(o,'!'+a,k,0,z+.17,.71,.087,.02)
 if(k%3<0)glow(o,b,k,0,z+.24,1.5)
 }}
 if(i==2){
 for(let j of [-1,1]){
 let o=group(root,7,-.61,5.5+j*1.98)
 box(o,metal,0,0,0,4.9,.42,.14)
 for(let k=-11;k<=11;k++)box(o,'!'+gold,k*.2,0,.09,.1,.32,.04).rotation.z=-.47
 for(let x of [-2,2]){
 box(o,ink,x,.33,0,.47,1.14,.5,.07);cyl(o,'!'+gold,x,.95,0,.14,.16);glow(o,gold,x,1,0,1.6)
 }}
 for(let x of [4.51,9.49])for(let j=0;j<3;j++)box(root,'!'+b,x,-.46-j*.25,5.5,.037,.043,4)
 }else if(i==1){
 // The two crossing points span the open stream on illuminated trusses.
 for(let x of [3,12])for(let side of [-1,1]){
 let mount=group(root,x+side*.49,-.32,4.5),col=x==3?a:gold
 box(mount,metal,0,0,0,.095,.145,2.38)
 box(mount,'!'+col,0,.109,0,.075,.035,2.1)
 for(let j=-2;j<=2;j++){
 box(mount,ink,0,.044,j*.45,.177,.31,.109)
 box(mount,'!'+col,0,.224,j*.45,.114,.048,.063)
 if(j<2)rod(mount,metal,V(0,.14,j*.45),V(0,-.22,j*.45+.45),.034)
 }}
 for(let j=0;j<23;j++){
 let z=3.55+j*.087
 box(root,'!'+(j%3?c:b),7.5,-.67,z,24,.024,.022)
 let o=box(scene,'!'+(j%2?a:white),0,-.65,z,.45+rand(),.033,.04);o.userData.flow=true;moving.push(o)
 }}
 batch(root)
 shade(root)
 return t=>moving.forEach((v,j)=>{if(v.userData.flow)v.position.x=(j*6.89+t*(3+j%4))%24-4;else{v.rotation.y=t;v.position.y=1.14+Math.sin(t*2)*.083}})
}

export function shade(g){
 g.traverse(o=>{if(o.isMesh&&!o.material.transparent&&o.material.isMeshPhongMaterial)o.castShadow=o.receiveShadow=true})
}

export function infrastructure(scene,i){
 const [a,b,c,d]=palettes[i],g=group(scene)
 seed=981
 // Independent networks surround the board, sunk below its working surface.
 for(let side of [-1,1]){
 let bank=group(g,7+side*(i==1?11.7:10.83),-3.5,5);bank.rotation.y=side>0?pi:0
 for(let j=0;j<5;j++){
 let bay=group(bank,-rand()*1.25,rand()*.64,j*3-6)
 if(i==0){
 box(bay,ink,0,-1,0,2.09,3.2,2.41,.12)
 for(let u of [-1,1]){
 box(bay,d,u*.43,.79,0,.81,.38,2.14)
 for(let h=-3;h<=3;h++){
 box(bay,metal,u*.43,1,h*.27,.71,.08,.21)
 box(bay,'!'+b,u*.43,1.05,h*.27,.45,.024,.049)
 }}
 for(let k=0;k<5;k++)box(bay,'!'+c,1.046,.47-k*.21,0,.021,.067,2.19)
 }else if(i==1){
 cyl(bay,d,0,-1.1,0,.78,4.32,8)
 for(let h=-3;h<3;h++)ring(bay,'!'+(h==2?b:c),0,h*.39,0,.81,.035,8)
 let relay=group(bay,0,1.52,0);relay.rotation.z=-.8;relay.rotation.x=.28
 cyl(relay,metal,0,0,0,.883,.521,16,.19);cyl(relay,d,0,.286,0,.817,.05,16)
 ring(relay,'!'+b,0,.29,0,.883,.036);cyl(relay,c,0,.68,0,.047,.821)
 glow(relay,b,0,.98,0,1.7)
 }else{
 cyl(bay,d,0,-.71,0,.89,3.95,16)
 for(let k=0;k<4;k++){
 ring(bay,k==3?'!'+b:c,0,-.62+k*.6,0,.914,.048,16)
 cyl(bay,metal,Math.sin(k*pi/2)*.89,-.3,Math.cos(k*pi/2)*.89,.076,3,8)
 }
 cyl(bay,metal,0,1.32,0,.88,.187,16)
 cyl(bay,d,0,1.43,0,.771,.11,16)
 ring(bay,'!'+b,0,1.52,0,.62,.033,16)
 for(let h=-2;h<=2;h++)box(bay,c,h*.19,1.53,0,.08,.036,.758)
 glow(bay,b,0,1.6,0,2,.46)
 }
 }
 for(let k=0;k<4;k++){
 let pipe=cyl(bank,k==1?'!'+b:c,1.15+k*.183,.45,0,.069,18,8);pipe.rotation.x=pi/2
 for(let z=-7;z<8;z+=3)cyl(bank,metal,1.15+k*.183,.45,z,.09,.21,8).rotation.x=pi/2
 }
 }
 if(i==2){
 let gap=group(g,7,-.72,5.49)
 box(gap,'#120e21',0,-1,0,4.98,1.36,3.98)
 for(let j=0;j<3;j++)ring(gap,j==0?'!#9f5662':metal,0,-.3+j*.038,0,1.48+j*.103,.02,8)
 for(let j=0;j<24;j++){
 let s=group(gap);s.rotation.y=j*tau/24
 box(s,'!#97504f',0,-.25,1.23,.038,.028,.14)
 }
 } 
 batch(g)
}

