import * as T from './three.module.js';
const PI=Math.PI, TURN=2*PI;
const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
function smooth(l,r,x){let a=clamp((x-l)/(r-l));return a*a*(3-2*a);}
const mix=(a,b,f)=>a+(b-a)*f;
const point=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
function part(p,x=0,y=0,z=0){let g=new T.Group();p.add(g);g.position.set(x,y,z);return g;}
function surf(p,g,m,x=0,y=0,z=0){let o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;p.add(o);return o;}
const cache=new Map();function color(c){if(!cache.has(c))cache.set(c,new T.MeshStandardMaterial({color:c,roughness:.84}));return cache.get(c);}
function painted(map){return new T.MeshStandardMaterial({map,roughness:.91,side:T.DoubleSide});}
const sphere=new T.SphereGeometry(1,28,20);
function oval(g,x,y,z,rx,ry,rz,mat){let o=surf(g,sphere,typeof mat==='string'?color(mat):mat,x,y,z);o.scale.set(rx,ry,rz);return o;}
function tex(w,h,fn){let c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);let t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t;}
function geometry(pos,idx,uv,col){
 let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);
 if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));if(col)g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.computeVertexNormals();return g;
}
function spherical(deform,nu=58,nv=39){
 let pos=[],idx=[],uv=[];for(let j=0;j<=nv;j++){let k=j/nv,lat=PI*k,y=Math.cos(lat),rad=Math.sin(lat);for(let i=0;i<=nu;i++){
 let u=i/nu,a=(u-.5)*TURN;pos.push(...deform(rad*Math.sin(a),y,rad*Math.cos(a)));uv.push(u,1-k);
 if(i<nu&&j<nv){let v=j*(nu+1)+i;idx.push(v,v+nu+1,v+1,v+1,v+nu+1,v+nu+2);}
 }}return geometry(pos,idx,uv);
}
function tube(p,positions,radius,ma,step=20,sides=8,tint=null){
 const curve=new T.CatmullRomCurve3(positions.map(q=>point(...q)));
 const g=new T.TubeGeometry(curve,step,1,sides,false),pos=g.attributes.position,cols=[];
 for(let i=0;i<=step;i++){const u=i/step,mid=curve.getPointAt(u);for(let j=0;j<=sides;j++){
 let k=i*(sides+1)+j,v=point().fromBufferAttribute(pos,k).sub(mid).multiplyScalar(typeof radius==='function'?radius(u):radius).add(mid);pos.setXYZ(k,v.x,v.y,v.z);
 if(tint){let c=tint(u,j/sides);cols.push(c.r,c.g,c.b);}
 }}
 if(tint)g.setAttribute('color',new T.Float32BufferAttribute(cols,3));g.computeVertexNormals();return surf(p,g,typeof ma==='string'?color(ma):ma);
}
function furMap(fn,w=768,h=384){
 return tex(w,h,(c)=>{let im=c.createImageData(w,h);for(let j=0;j<h;j++){
 let a=(j+.5)/h*PI,ny=Math.cos(a),rad=Math.sin(a);for(let i=0;i<w;i++){let f=(i+.5)/w,b=(f-.5)*TURN,x=rad*Math.sin(b),z=rad*Math.cos(b);
 let rgb=fn(x,ny,z),idx=(j*w+i)*4;const grain=1.15*Math.sin(i*5.7+j*3.31)+2.24*Math.sin(i*2.17+j*.22+.8*Math.sin(i*.06))+1.13*Math.sin((i*Math.sin(b*4.)+j*.65)*.94);
 for(let k=0;k<3;k++)im.data[idx+k]=clamp(rgb[k]+grain,0,255);im.data[idx+3]=255;
 }}c.putImageData(im,0,0);});
}
const ginger=[221,149,82],honey=[242,178,104],biscuit=[248,220,171],milk=[252,231,195],stripe=[163,94,51],deep=[139,78,49];
function lerpRGB(c,d,v){let f=clamp(v);return c.map((x,i)=>mix(x,d[i],f));}
function fieldStripe(q,w){return 1-smooth(w*.68,w+.002,Math.abs(q));}
function bodyCoat(x,y,z){
 let c=lerpRGB(ginger,honey,.44+.24*x+.09*Math.sin(z*5.8));
 let underside=1-smooth(-.56,-.34,y-.06*Math.cos(z*10.3)-.04*Math.cos(x*12));
 let bib=smooth(.47,.74,z)*smooth(.75,.45,y); // white ruff continues down into the belly
 c=lerpRGB(c,milk,Math.max(underside,bib));
 let ridge=smooth(.62,.95,y)*(.45+.22*Math.sin(z*14));
 c=lerpRGB(c,stripe,ridge*.30);
 for(let j=0;j<7;j++){
 let center=-.84+j*.247,angle=clamp((1-y)*.53),curl=.094*Math.sin(PI*angle)+.035*Math.sin(y*7.0+j*2.1)+.037*x+.005*Math.sin(x*63+y*27+z*5);
 let end=-.29+.14*Math.sin(j*2.1)+.053*Math.sin(z*19.+x*7.);
 let w=(.007+.041*smooth(end,.65,y))*(1+.18*Math.sin(y*12.+j))*(1-.58*smooth(.77,.95,y));
 let mask=fieldStripe(z-center-curl,w)*smooth(end-.05,end+.16,y);
 c=lerpRGB(c,j%3===1?deep:stripe,mask*.88*(1-bib*.8));
 if(j===1||j===4){let f=fieldStripe(z-center-curl-.051-.032*y,.016)*smooth(-.13,.16,y)*(1-smooth(.51,.68,y));c=lerpRGB(c,stripe,f*.67);}
 }
 let nap=.5+.5*Math.sin(42.*z+y*10.+7.*Math.sin(x*12.3+y*7.));
 const stipple=Math.pow(nap,11)*(.5+.5*Math.sin(x*78.+z*36.+y*43.))**4;
 c=lerpRGB(c,biscuit,.072*stipple);
 return c;
}
function headCoat(x,y,z){
 let c=lerpRGB(ginger,honey,.52+.17*y);
 const ax=Math.abs(x),front=smooth(.03,.50,z);
 // The lower cheek and chin stay warm ivory; the unequal rise of the blaze is intentional.
 const boundary=-.26+.010*Math.sin(ax*74+y*24)+.193*Math.exp(-Math.pow((ax-.30)/.29,2))+.41*Math.exp(-Math.pow((x+.025)/.13,2));
 let whiskerBib=(1-smooth(boundary-.045,boundary+.018,y))*front;
 c=lerpRGB(c,milk,Math.max(whiskerBib,(1-smooth(-.80,-.63,y))*.74));
 for(let k=0;k<3;k++){
 let yc=.02-k*.143+.38*(ax-.67)+.028*Math.sin(ax*11.+k);
 let mask=fieldStripe(y-yc+.005*Math.sin(ax*52+k),.014+.040*Math.sin(PI*clamp((ax-.4)/.65)))*smooth(.49+k*.035,.70,ax)*(1-smooth(.88,1.,ax));
 c=lerpRGB(c,stripe,mask*front*.87);
 }
 // Four fine tapered strokes form the tabby's M above the eyes.
 let yq=clamp((y-.29)/.61);let f0=fieldStripe(ax-(.073+.15*(1-yq)),.013+.040*yq)*smooth(.30,.46,y);
 let f1=fieldStripe(ax-(.40-.08*yq+.033*Math.sin(yq*PI*1.8)),.012+.048*yq)*smooth(.30,.51,y);
 c=lerpRGB(c,stripe,Math.max(f0,f1)*front*.92);
 let side=.56+.08*Math.sin(y*4);c=lerpRGB(c,stripe,fieldStripe(ax-side,.053)*smooth(.29,.63,y)*front*.64);
 c=lerpRGB(c,[239,190,128],smooth(.955,.99,z)*.34);return c;
}
function cheekWidth(y){return .237*(1+.145*Math.exp(-Math.pow((y+.29)/.39,2))+.018*Math.exp(-Math.pow((y+.31)/.038,2))+.013*Math.exp(-Math.pow((y+.45)/.039,2)));}
function catFaceShape(x,y,z){
 let wx=cheekWidth(y);
 let zz=.198*z;
 if(z>0){
 let pad=(Math.exp(-Math.pow((x-.235)/.23,2))+Math.exp(-Math.pow((x+.235)/.23,2)))*Math.exp(-Math.pow((y+.25)/.25,2));
 zz+=.049*pad+.012*Math.exp(-((x/.23)**2+((y+.03)/.52)**2));
 }
 return [wx*x,.192*y,zz];
}
function faceZ(x,y){
 const yn=clamp(y/.192,-.998,.998),w=cheekWidth(yn),xn=x/w;
 return catFaceShape(xn,yn,Math.sqrt(Math.max(.002,1-xn*xn-yn*yn)))[2];
}
function newEar(parent,s){
 const ear=part(parent,s*.141,.116,-.032);ear.rotation.z=-s*.13;
 // Three concentric pinna folds turn the pink bowl into a genuinely recessed surface.
 const outline=new T.Shape();outline.moveTo(-.060,0);outline.bezierCurveTo(-.048,.038,.013,.119,.032,.138);
 outline.bezierCurveTo(.046,.152,.053,.139,.056,.123);outline.bezierCurveTo(.067,.066,.068,.026,.071,-.012);outline.bezierCurveTo(.030,-.023,-.017,-.020,-.060,0);
 const pts=outline.getSpacedPoints(35),n=pts.length;let vp=[],co=[],ii=[];const center=[.018,.048];
 for(const [scale,z,c] of [[.012,-.044,'#b9754c'],[.87,-.036,'#c88852'],[1,.003,'#d89a60'],[.97,.018,'#efb477'],[.78,.022,'#f2c996'],[.73,.022,'#ca8d7c'],[.42,.010,'#d99383'],[.014,.009,'#b7796f']]){
 let col=new T.Color(c);for(const q of pts){let x=(center[0]+(q.x-center[0])*scale)*s,y=center[1]+(q.y-center[1])*scale;
 vp.push(x,y,z+y*.11);co.push(col.r,col.g,col.b);}
 }
 for(let j=0;j<7;j++)for(let i=0;i<n-1;i++){let k=j*n+i;ii.push(k,k+n,k+1,k+1,k+n,k+n+1);}
 let mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.94});surf(ear,geometry(vp,ii,null,co),mat);
 for(let k=0;k<3;k++){let x=s*(-.015+k*.014);tube(ear,[[x,.009,.025],[x+s*.007,.020,.025],[x+s*.014,.031+k*.004,.023]],u=>.0026*(1-u)+.0002,'#f7d8a3',5,4);}
 return ear;
}
function eyeTexture(){
 return tex(256,180,(c,w,h)=>{
 let gr=c.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#61513b');gr.addColorStop(.29,'#92743f');gr.addColorStop(.66,'#d5b65b');gr.addColorStop(1,'#e8ce7a');c.fillStyle=gr;c.fillRect(0,0,w,h);
 c.save();c.translate(122,83);
 for(let i=0;i<74;i++){let a=TURN*i/74,r=52+8*Math.sin(i*12.3);c.strokeStyle=i%4?'rgba(255,222,125,.23)':'rgba(92,71,47,.27)';c.lineWidth=i%3+1;c.beginPath();c.moveTo(r*Math.cos(a),r*Math.sin(a));c.lineTo((r+20)*Math.cos(a),(r+23)*Math.sin(a));c.stroke();}
 c.fillStyle='#3e3d32';c.beginPath();c.ellipse(0,0,34,69,-.015,0,TURN);c.fill();
 c.fillStyle='#fff6d6';c.beginPath();c.ellipse(-18,-35,14,14,-.18,0,TURN);c.fill();
 c.fillStyle='#e3d5a0';c.beginPath();c.ellipse(18,22,4.5,4.2,0,0,TURN);c.fill();c.restore();
 });
}
function makeEye(head,side,mat){
 let g=part(head),v=[],uv=[],idx=[],cols=25,rows=9;
 let worldX=(u)=>side*(.100+(u-.5)*.112),baseY=u=>.023+.012*(u-.5);
 function lens(pad,dark){
 v=[];uv=[];idx=[];
 for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
 let u=i/cols,q=j/rows,rad=Math.pow(Math.max(0,Math.sin(PI*u)),.73);
 let x=worldX(u)+side*pad*(2*u-1),y=baseY(u)+rad*((q-.43)*(.063+pad*1.85))+(dark?.0015:0);
 let z=faceZ(x,y)+.0045+(dark?.000:.002)+rad*Math.sin(PI*q)*.008;v.push(x,y,z);uv.push(side===1?u:1-u,q);
 if(i<cols&&j<rows){let k=j*(cols+1)+i;idx.push(k,k+cols+1,k+1,k+1,k+cols+1,k+cols+2);}
 }
 return surf(g,geometry(v,idx,uv),dark?new T.MeshStandardMaterial({color:'#664b38',side:T.DoubleSide,roughness:.75}):mat);
 }
 lens(.0034,true);lens(0,false);let lidpts=[];for(let i=0;i<=8;i++){let u=i/8,x=worldX(u),y=baseY(u)+.044*Math.pow(Math.sin(PI*u),.66);lidpts.push([x,y,faceZ(x,y)+.006]);}
 tube(head,lidpts,u=>.0026*Math.sin(u*PI)+.00045,'#9e714c',16,5);
 // Collapse the lens towards its own centre when the cat gives a slow blink.
 const anchor=.019;g.position.y=anchor;for(const o of g.children)o.position.y-=anchor;
 return g;
}
export function createTabby(root){
 const g=part(root);g.name='港猫・みかん';const body=part(g,0,.242,-.078),head=part(g,0,.330,.245),tail=part(g,-.02,.175,-.31);
 const bodyMat=painted(furMap(bodyCoat)),headMat=painted(furMap(headCoat));
 const torso=spherical((x,y,z)=>[(.284+.028*Math.exp(-Math.pow((z+.32)/.42,2)))*x,.202*y*(1+.10*Math.exp(-Math.pow((z+.22)/.55,2)))+.013*Math.sin(z*2.4),z*.414]);
 surf(body,torso,bodyMat);surf(head,spherical(catFaceShape,66,46),headMat);
 const ears=[newEar(head,-1),newEar(head,1)],eyeMat=painted(eyeTexture());eyeMat.roughness=.70;const eyes=[makeEye(head,-1,eyeMat),makeEye(head,1,eyeMat)];
 const mouth=([x,y])=>[x,y,faceZ(x,y)+.0026];
 for(let s of [-1,1]){
 tube(head,[[0,-.050],[0,-.064],[s*.010,-.072],[s*.022,-.073],[s*.035,-.066]].map(mouth),u=>.0022*(.5+.5*Math.sin(u*PI)),'#9d7561',14,6);
 for(let j=0;j<4;j++){let x=s*(.060+.014*(j%2)),y=-.040-.013*(j>>1),z=faceZ(x,y);
 oval(head,x,y,z+.0024,.0028,.0023,.0027,'#b39476');}
 for(let j=0;j<3;j++){
 let x=s*(.072+j*.008),y=-.038-j*.012,z=faceZ(x,y);
 tube(head,[[x,y,z+.003],[s*.12,y+.002,z+.016],[s*(.204+.008*j),y+.018-j*.010,z+.005],[s*(.268+.013*j),y+.029-j*.026,z-.031]],u=>.00145*Math.pow(1-u,.65)+.00017,'#d4c8aa',9,5);}
 }
 const nz=faceZ(0,-.040);let nose=surf(head,spherical((x,y,z)=>[x*.026*(.76+.46*y),y*.014,z*.0095]),color('#cc8a79'),0,-.040,nz+.004);
 for(let s of [-1,1])oval(head,s*.012,-.039,nz+.012,.0037,.0019,.0012,'#a36c61');
 let pawMat=painted(furMap((x,y,z)=>lerpRGB(honey,milk,1-smooth(-.27,-.04,y+.06*Math.sin(x*9)))));
 const paws=[];for(let i=0;i<4;i++){let sx=i%2?1:-1,fore=i>1;let leg=part(g,sx*(fore?.140:.196),.181,fore?.214:-.279);paws.push(leg);
 oval(leg,0,-.021,0,fore?.059:.085,fore?.125:.136,fore?.074:.120,pawMat);
 oval(leg,0,-.124,.04,fore?.068:.077,.048,fore?.095:.103,'#f6dfae');
 for(const k of [-1,1])tube(leg,[[k*.019,-.108,.102],[k*.023,-.119,.124],[k*.022,-.133,.130]],u=>.0017*(1-u*.8),'#d6bd94',6,4);
 const underside=part(leg,0,-.160,.047);oval(underside,0,0,-.010,.026,.005,.027,'#d6a191');for(let k=-1;k<=1;k++)oval(underside,k*.017,0,.033-Math.abs(k)*.005,.008,.0035,.011,'#dca899');
 }
 const tc=[[.015,0,.000],[-.127,-.027,-.145],[-.273,-.075,-.124],[-.311,-.1,.015],[-.298,-.096,.172],[-.258,-.074,.232]];
 const ct=new T.Color('#e4a262'),st=new T.Color('#aa6d45'),light=new T.Color('#f7deb1');
 tube(tail,tc,u=>.065*(1-.32*u)*Math.pow(Math.max(.001,1-u**14),.49),new T.MeshStandardMaterial({vertexColors:true,roughness:.91}),76,14,(u,v)=>{
 let f=0;for(let k=0;k<5;k++)f=Math.max(f,fieldStripe(u-(.14+k*.16+.011*Math.sin(v*TURN+k)),.032+.006*k));
 return ct.clone().lerp(st,f*.87).lerp(light,smooth(.904,.962,u));
 });
 return {root:g,pose(t,progress,stride,close,yaw=0,pitch=.11){
 const walk=smooth(.00,.16,progress),breath=.5+.5*Math.sin(t*2.1+.9);
 body.position.y=.193+.07*walk+breath*.003;body.scale.set(1+breath*.014, .88+.12*walk+breath*.015,1);
 head.position.set(0,.257+.079*walk+.060*close*(1-.58*walk)+.004*breath,.251+.019*walk);
 head.rotation.x=.075-(.095+clamp(pitch,-.30,.42)*.48)*close+.018*Math.sin(t*.74)-.023*Math.abs(stride);
 head.rotation.y=.061*Math.sin(t*.60)*(1-.64*close)+clamp(yaw,-.56,.56)*close;head.rotation.z=.029*Math.sin(t*.71+.8);
 const ebeat=(t+.58)%8.2,flick=ebeat<.63?Math.sin(ebeat/.63*TURN)*Math.sin(ebeat/.63*PI):0;
 ears[0].rotation.z=.13+.20*flick;ears[1].rotation.z=-.13+.037*Math.sin(t*.57);
 ears[0].rotation.x=.018*Math.sin(t*.77);ears[1].rotation.y=-.07*Math.sin(t*.39);
 const blink=(t,period,start,duration)=>{let a=(t+start)%period;return a<duration?Math.pow(Math.sin(a/duration*PI),1.05):0;};
 eyes.forEach((o,i)=>{let b=Math.max(blink(t,7.58,2.01+i*.025,.38),blink(t,16.17,6.0+i*.015,.20));o.scale.y=(.91+.08*close)*(1-.92*b);});
 paws.forEach((p,i)=>{
  const knead=i>1?(Math.max(0,Math.sin(t*.83+i*1.8))**10)*(1-walk):0;
  p.rotation.x=stride*(i===1||i===2?1:-1)*.43-knead*.105;
  p.position.y=.118+.056*walk+knead*.004;
  p.position.z=(i>1?.214:-.279)+(i>1?.010:0)*(1-walk)+knead*.008;
  p.scale.y=.75+.25*walk;
 });
 const tap=Math.max(0,Math.sin(t*.56+.9))**7;tail.position.y=.138+.074*walk;
 tail.rotation.y=.047*Math.sin(t*.89)+.071*tap+.095*walk*Math.sin(t*1.25);
 tail.rotation.z=.028*Math.sin(t*1.8)*tap;tail.rotation.x=.11+walk*.35;
 }};
}


const gullPaint=new T.MeshStandardMaterial({vertexColors:true,roughness:.82,side:T.DoubleSide});
const greys=['#f8f4e5','#f3efdc','#d3d9d1','#8e9fa1','#354956','#f9f5df'].map(x=>new T.Color(x));
function joinFeathers(parent,parts){
 const attributes=['position','normal','color'];
 const data=Object.fromEntries(attributes.map(a=>[a,[]])),morphPosition=[],morphNormal=[],index=[];
 let start=0;
 for(const o of parts){
  const g=o.geometry;
  for(const a of attributes)for(const x of g.attributes[a].array)data[a].push(x);
  for(const x of g.morphAttributes.position[0].array)morphPosition.push(x);
  for(const x of g.morphAttributes.normal[0].array)morphNormal.push(x);
  for(const i of g.index.array)index.push(start+i);
  start+=g.attributes.position.count;
  o.removeFromParent();g.dispose();
 }
 const joined=new T.BufferGeometry();joined.setIndex(index);
 for(const a of attributes)joined.setAttribute(a,new T.Float32BufferAttribute(data[a],3));
 joined.morphAttributes.position=[new T.Float32BufferAttribute(morphPosition,3)];
 joined.morphAttributes.normal=[new T.Float32BufferAttribute(morphNormal,3)];
 const layer=surf(parent,joined,gullPaint);layer.updateMorphTargets();return layer;
}
// Each station describes the crown or back, underside and girth in a side view.
// Continuous rings run from the tail through the breast and up into the bill root.
const gullStations = [
 [-.354,.004,.004,0],[-.337,.023,-.015,.032],[-.310,.048,-.035,.059],
 [-.267,.077,-.064,.088],[-.211,.101,-.098,.112],[-.137,.120,-.131,.135],
 [-.063,.128,-.147,.146],[.013,.127,-.145,.146],[.061,.136,-.137,.140],
 [.096,.154,-.126,.132],[.129,.182,-.112,.122],[.165,.208,-.090,.114],
 [.202,.226,-.053,.110],[.220,.230,-.012,.107],[.235,.230,.014,.105],[.261,.224,.042,.097],
 [.285,.210,.061,.083],[.305,.188,.074,.067],[.321,.160,.088,.048],
 [.331,.138,.098,.031],[.335,.122,.108,.015],[.336,.116,.116,0]
];
const gullJointX=.186,gullJointY=.090;
function sectionSlope(i,column){
 const row=gullStations[i],before=gullStations[i-1],after=gullStations[i+1];
 const l=before?(row[column]-before[column])/(row[0]-before[0]):0;
 const r=after?(after[column]-row[column])/(after[0]-row[0]):0;
 if(!before)return r;
 if(!after)return l;
 return l*r>0?2*l*r/(l+r):0;
}
function gullSection(x){
 let i=0;
 while(i<gullStations.length-2 && x>gullStations[i+1][0])i++;
 const start=gullStations[i],end=gullStations[i+1],dx=end[0]-start[0],u=clamp((x-start[0])/dx);
 const k=u*u*(3-2*u);
 return [1,2,3].map(col=>mix(start[col],end[col],k)
   +dx*u*(1-u)*((1-u)*sectionSlope(i,col)-u*sectionSlope(i+1,col)));
}
function gullSide(x,y){
 const [top,bottom,width]=gullSection(x);
 const elevation=(2*y-top-bottom)/(top-bottom);
 return width*Math.sqrt(Math.max(0,1-elevation*elevation));
}
const gullSkins=new Map();
function gullSkin(young){
 if(gullSkins.has(young))return gullSkins.get(young);
 const pos=[],idx=[],cols=[],uv=[],weights=[],bones=[];
 const steps=84,sides=52,white=new T.Color('#f8f5e8'),breast=new T.Color('#e9e9dd');
 const mantle=new T.Color(young?'#b1a18a':'#99a9aa'),fleck=new T.Color(young?'#b2a28a':'#c4c7b9');
 const paint=new T.Color();
 function vertex(x,y,z,up){
  pos.push(x,y,z);uv.push((x+.354)/.690,(y+.152)/.388);
  const head=smooth(.048,.236,x+.62*(y-.070));
  weights.push(1-head,head,0,0);bones.push(0,1,0,0);
  const saddle=smooth(.32,.89,up)*(1-smooth(.005,.146,x));
  const nape=smooth(.049,.132,x)*(1-smooth(.162,.224,x))*smooth(.075,.164,y);
  const pencil=.5+.5*Math.cos(x*245+y*103+5*Math.sin(32*z)+11*Math.abs(z));
  paint.copy(white).lerp(breast,(1-smooth(-.91,.41,up))*.59);
  paint.lerp(mantle,saddle*.86).lerp(fleck,nape*(young?.36:.12)*pencil**3);
  cols.push(paint.r,paint.g,paint.b);
 }
 const first=gullStations[0],last=gullStations[gullStations.length-1];
 vertex(first[0],first[1],0,0);
 for(let j=1;j<steps;j++){
  const t=.5-.5*Math.cos(PI*j/steps),x=mix(first[0],last[0],t);
  const [top,bottom,width]=gullSection(x);
  for(let k=0;k<sides;k++){
   const a=TURN*k/sides,up=Math.cos(a),z=width*Math.sin(a);
   vertex(x,mix(bottom,top,.5+.5*up),z,up);
  }
 }
 const tip=pos.length/3;vertex(last[0],last[1],0,0);
 for(let k=0;k<sides;k++){
  const k1=(k+1)%sides;
  idx.push(0,1+k1,1+k);
  for(let j=0;j<steps-2;j++){
   const a=1+j*sides;
   idx.push(a+k,a+k1,a+sides+k,a+k1,a+sides+k1,a+sides+k);
  }
  const end=1+(steps-2)*sides;
  idx.push(end+k,end+k1,tip);
 }
 const g=geometry(pos,idx,uv,cols);
 g.setAttribute('skinIndex',new T.Uint16BufferAttribute(bones,4));
 g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
 gullSkins.set(young,g);return g;
}
const gullSkinMaterials=new Map();
function gullDown(young){
 if(gullSkinMaterials.has(young))return gullSkinMaterials.get(young);
 const map=tex(1024,576,(g,w,h)=>{
  const px=x=>(x+.354)*w/.690,py=y=>(.236-y)*h/.388;
  let seed=young?24814:17339;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  g.fillStyle='#fff';g.fillRect(0,0,w,h);
  // Lateral cheek feathers point aft. The soft breast plumage falls towards the keel.
  const cheek=g.createRadialGradient(px(.198),py(.126),0,px(.198),py(.126),w*.103);
  cheek.addColorStop(0,young?'rgba(156,141,119,.16)':'rgba(145,158,149,.07)');
  cheek.addColorStop(1,'rgba(160,164,150,0)');
  g.fillStyle=cheek;g.fillRect(0,0,w,h);
  g.lineCap='round';
  for(let i=0;i<5300;i++){
   const x=-.351+rand()*.690,y=-.152+rand()*.390;
   const up=smooth(.018,.160,y);
   const neck=smooth(.018,.167,x)*(1-smooth(.260,.326,x));
   const dx=-(.0008+rand()*.0051)*(1+.8*up),dy=-(.0004+rand()*.0045)*(.37+.84*neck);
   const alpha=(.013+.045*rand())*(.61+.39*neck);
   g.strokeStyle='rgba(114,132,131,'+alpha+')';g.lineWidth=.43+rand()*.74;
   g.beginPath();g.moveTo(px(x),py(y));
   g.quadraticCurveTo(px(x+dx*.48),py(y+dy*.14),px(x+dx),py(y+dy));g.stroke();
  }
  const coverts=[[.225,.128],[.215,.122],[.209,.113],[.192,.119],[.186,.112],
   [.204,.101],[.174,.093],[.163,.086],[.242,.078],[.231,.071],[.210,.051],
   [.196,.037],[.180,.034],[.164,.013],[.144,-.008]];
  for(const [x,y] of coverts){
   const length=.008+rand()*.007,lip=.002+rand()*.002,tilt=.49+.55*rand();
   g.lineWidth=.72+rand()*.55;g.strokeStyle=young?'rgba(135,124,109,.23)':'rgba(133,147,143,.14)';
   g.beginPath();g.moveTo(px(x),py(y));
   g.bezierCurveTo(px(x-length*.26),py(y-.001),px(x-length*.86),py(y-length*tilt),px(x-length),py(y-length*tilt));
   g.quadraticCurveTo(px(x-length+lip),py(y-length*tilt+.0015),px(x-length+lip*1.4),py(y-length*tilt+.0032));g.stroke();
  }
 });
 const mat=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.94});
 gullSkinMaterials.set(young,mat);return mat;
}
function gullEye(head,side){
 const ex=.243,ey=.152,verts=[],cols=[],inds=[],angular=48;
 // The painted feather margin, iris and pupil share one shallow lens on the cheek.
 const layers=[
  [1,'#e9e7d9'],[.94,'#d8c7a7'],[.86,'#a2805d'],[.78,'#d2a762'],
  [.66,'#b28c4e'],[.54,'#967348'],[.50,'#354041'],[.16,'#283638'],[0,'#263436']
 ];
 const highlight=new T.Color('#f5d597');
 for(let j=0;j<layers.length;j++){
  const [r,hex]=layers[j];
  for(let i=0;i<angular;i++){
   const a=TURN*i/angular,ca=Math.cos(a),sa=Math.sin(a);
   const x=ex+.0190*ca*r, y=ey+(.0157+.0009*Math.cos(a*2))*sa*r+.0015*ca*r;
   const d=.00042+.0030*(1-r*r);
   verts.push(x-gullJointX,y-gullJointY,side*(gullSide(x,y)+d));
   const c=new T.Color(hex);
   if(j>=3&&j<=5)c.lerp(highlight,.18*(.5+.5*Math.sin(a*17))*(.7-.3*sa));
   cols.push(c.r,c.g,c.b);
   if(j+1<layers.length){
    const k=j*angular+i,k1=j*angular+(i+1)%angular;
    inds.push(k,k1,k+angular,k1,k1+angular,k+angular);
   }
  }
 }
 const eye=surf(head,geometry(verts,inds,null,cols),gullPaint);eye.castShadow=false;
 const lx=ex+.0034,ly=ey+.0044,lz=gullSide(lx,ly)+.0032;
 const glint=oval(head,lx-gullJointX,ly-gullJointY,side*lz,.0031,.0032,.0015,'#fff9df');glint.castShadow=false;
}

function gullTrunk(parent,young){
 const bird=new T.SkinnedMesh(gullSkin(young),gullDown(young));
 bird.name='背から喉までの羽衣';bird.castShadow=true;bird.receiveShadow=true;
 const trunk=new T.Bone(),head=new T.Bone();
 head.position.set(gullJointX,gullJointY,0);
 bird.add(trunk);trunk.add(head);
 // Bind in model space, before placing each differently sized bird in the harbour.
 bird.updateMatrixWorld(true);bird.bind(new T.Skeleton([trunk,head]));
 parent.add(bird);return head;
}


function birdWing(parent,side,young){
 const wing=part(parent,.002,.012,side*.04);
 // The arm-wing and hand-wing share two continuous surfaces when the gull stretches.
 // Every feather has a corresponding point along the folded mantle.
 function pos(u,v,lift,fold){
  if(!fold){
   let z=.891*u+.007;
   let lead=.137-.03*u-.272*u*u+.082*Math.sin(u*PI);
   let chord=.267*(1-.70*u)+.075*Math.sin(PI*u);
   let x=lead-chord*v-.052*u**4*v;
   let y=.015+.134*Math.sin(PI*u*.94)+.037*Math.sin(PI*v)-.083*u**3+lift;
   return [x,y,z*side];
  }
  let x=.086-.531*u-.080*v*(1-.50*u)-.065*Math.sin(PI*u)*v;
  let z=.047+.094*Math.sin(PI*(.14+u*.72))+.025*Math.sin(v*PI)*Math.sin(PI*u)-.034*u**2;
  let y=.073+.055*Math.sin(PI*u)-.131*v*(.90-.43*u)-.050*u+lift;
  return [x,y,z*side];
 }
 const paintW=new T.Color(young?'#dfcdb0':'#f5f1e2'),mantle=new T.Color(young?'#b6a485':'#a1b0ac'),shadow=new T.Color(young?'#8e806e':'#798f93'),smoke=new T.Color(young?'#695c50':'#354653');
 function patch(nu,nv,get){
 let p=[],to=[],col=[],idx=[];for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
 let a=i/nu,b=j/nv,val=get(a,b),[u,v,lift,c]=val;
 let o=pos(u,v,lift,false),f=pos(u,v,lift,true);p.push(...o);to.push(...f);col.push(c.r,c.g,c.b);
 if(i<nu&&j<nv){let k=j*(nu+1)+i;idx.push(k,k+nu+1,k+1,k+1,k+nu+1,k+nu+2);}
 }
 let ge=geometry(p,idx,null,col);ge.morphAttributes.position=[new T.Float32BufferAttribute(to,3)];
 let gf=geometry(to,idx);ge.morphAttributes.normal=[gf.attributes.normal];gf.dispose();
 let o=surf(wing,ge,gullPaint);o.updateMorphTargets();return o;
 }
 let parts=[];
 parts.push(patch(28,8,(u,v)=>{let edge=Math.sin(PI*clamp((u-.01)/.995))**.33;
 let vv=.07+v*(.59+.21*Math.sin(PI*u))*edge;let c=mantle.clone().lerp(shadow,.15+.30*v+.09*Math.sin(PI*u));c.lerp(smoke,smooth(.67,.88,u));
 return [u,vv,-.002,c];}));
 // Separate overlapping primary and secondary vanes. White mirrors mark the last two black flight feathers.
 for(let i=0;i<13;i++){
 const root=.022+i*.0565,primary=i>6;
 const reach=primary?.104+.023*(i-7):.036+.006*i;
 const rear=.66+.26*Math.sin(i/12*PI)+.15*smooth(.6,1.,i/12),thick=.044+.009*Math.sin(i*.66);
 parts.push(patch(9,6,(a,b)=>{let mid=root+reach*a;
 let taper=(.14+.86*Math.pow(Math.sin(a*PI),.52)),u=clamp(mid+(b-.5)*thick*2*taper,0,1.012);
 let v=mix(.24,rear,a)+.012*Math.sin(b*PI)*Math.sin(a*PI);
 let c=mantle.clone().lerp(shadow,.20+.32*(1-b)+.25*a);
 if(primary)c.lerp(smoke,smooth(.25,.84,a)*(.41+(i-7)*.13));
 const tip=smooth(.85,.994,a)*(i<7?.74: .82);
 c.lerp(paintW,tip);
 if(i>=11)c.lerp(paintW,(1-smooth(.081,.139,Math.abs(a-.67)))*(1-smooth(.24,.46,Math.abs(b-.5)))*.98);
 let seam=(1-smooth(.02,.065,Math.abs(b-.52)))*smooth(.05,.23,a)*(1-smooth(.7,.93,a));
 c.lerp(paintW,seam*.28);
 return [u,v,.002+.0033*(12-i)/12+.003*Math.sin(b*PI),c];
 }));
 }
 // Overlapping rows of scalloped greater coverts catch the overcast light.
 for(let i=0;i<10;i++){let base=.019+i*.073;parts.push(patch(6,4,(a,b)=>{
 let u=base+.049*a+.064*(b-.5)*(.32+.68*Math.sin(a*PI)),v=.07+a*(.45+.06*Math.sin(i*.6))-.020*Math.cos(PI*2*b);
 let c=mantle.clone().lerp(shadow,.19*(1-b)+.20*a).lerp(paintW,smooth(.83,.99,a)*.46);
 return [u,v,.010+.0018*(10-i)/10+.002*Math.sin(b*PI),c];
 }));}
 return {wing,parts:[joinFeathers(wing,parts)],side,resting:restingWing(parent,side,young)};
}
const foldedMaps=new Map();
function restingWing(parent,side,young){
 let foldedMap=foldedMaps.get(young);if(!foldedMap)foldedMap=tex(896,384,(g,w,h)=>{
  let gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,young?'#b9a88f':'#aebcb9');gr.addColorStop(.46,young?'#b2a28a':'#a3b1af');gr.addColorStop(1,young?'#8f816f':'#738993');g.fillStyle=gr;g.fillRect(0,0,w,h);
  function vane(x,y,len,height,body,rim){
   g.save();g.translate(x,y);g.rotate(.13);
   g.fillStyle=body;g.beginPath();g.moveTo(0,-height*.6);g.bezierCurveTo(len*.34,-height*.95,len*.75,-height*.45,len,0);g.bezierCurveTo(len*.96,height*.28,len*.76,height*.53,len*.57,height*.52);g.bezierCurveTo(len*.32,height*.42,len*.10,height*.18,0,-height*.60);g.fill();
   g.lineWidth=Math.max(1,height*.078);g.strokeStyle=rim;g.beginPath();g.moveTo(len*.40,height*.36);g.bezierCurveTo(len*.69,height*.70,len*.93,height*.29,len,0);g.stroke();
   g.strokeStyle='rgba(228,233,221,.19)';g.lineWidth=1.4;g.beginPath();g.moveTo(len*.38,-height*.1);g.quadraticCurveTo(len*.69,height*.12,len*.89,height*.06);g.stroke();g.restore();
  }
  // One dark primary tract, then a small fan of black flight feathers with ivory tips.
  g.fillStyle=young?'#7b6d59':'#485b66';g.beginPath();g.moveTo(w*.73,-10);g.bezierCurveTo(w*.85,h*.22,w*.85,h*.55,w*.63,h);g.lineTo(w+1,h);g.lineTo(w+1,-10);g.fill();
  for(let i=0;i<6;i++){let y=h*.15+i*49,x=w*(.64-i*.010),l=w*(.34-i*.012);vane(x,y,l,42,young?(i%2?'#84715e':'#776858'):(i%2?'#536976':'#425666'),young?'#c9b797':'#cad3ca');g.save();g.translate(x,y);g.rotate(.13);g.fillStyle='#e5e7d8';g.beginPath();g.ellipse(l*.85,-2,l*.028,5,.08,0,TURN);g.fill();g.restore();}
  for(let i=0;i<13;i++){let row=i%4,x=-42+Math.floor(i/4)*115+row*16,y=52+row*71;vane(x,y,253,60,young?['#a09075','#ab9b82','#9c8e75','#a9997f'][row]:['#92a5a7','#94a6a8','#8fa3a5','#8c9fa2'][row],young?'#d3bfa1':'#b6c5c1');}
  for(let i=0;i<14;i++){let row=i%3,x=-33+Math.floor(i/3)*63+row*15,y=24+row*52;vane(x,y,134,43,young?'#a99a80':'#a6b5b1',young?'#d8c5a4':'#c4d0c7');}
 });
 foldedMaps.set(young,foldedMap);
 let rows=[[.143,.045,.100,.003,.004],[.117,.045,.105,.035,.022],[.072,.050,.108,.063,.036],[-.006,.043,.114,.082,.044],[-.098,.035,.115,.087,.046],[-.19,.031,.100,.075,.041],[-.277,.026,.077,.053,.029],[-.35,.019,.062,.035,.017],[-.415,.012,.056,.015,.010],[-.458,.007,.051,.002,.002]];
 let v=[],uv=[],idx=[],n=37;
 for(let j=0;j<rows.length;j++){
  let [x,y,z,h,r]=rows[j];for(let i=0;i<=n;i++){
   let a=i*TURN/n,ny=Math.cos(a),nz=Math.sin(a);v.push(x,y+ny*h,(z+nz*r)*side);
   uv.push((.143-x)/.601,.5+ny*.491);if(j+1<rows.length&&i<n){let k=j*(n+1)+i;idx.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2);}
  }
 }
 return surf(parent,geometry(v,idx,uv),painted(foldedMap));
}


// The bill halves meet along the gape. Each side is flattened against its
// counterpart and curves out towards the feathered base.
const billSections=[
 [-.037,.030,.022,.010,.002],[-.012,.039,.034,.014,.001],
 [.015,.040,.035,.014,.000],[.045,.0355,.032,.013,-.0005],
 [.079,.0295,.028,.011,-.0015],[.107,.025,.024,.012,-.0030],
 [.127,.0218,.022,.013,-.0040],[.140,.0189,.020,.012,-.0052],
 [.151,.0164,.017,.0104,-.007],[.160,.0137,.014,.0084,-.0094],
 [.169,.0093,.010,.005,-.0126],[.176,.0053,.0058,.0025,-.0153],
 [.180,.0010,.0012,.0005,-.0170]
];
function gullMandible(parent,young,upper){
 const pos=[],idx=[],cols=[],n=36;
 const saffron=new T.Color(young?'#cab295':'#e8b650');
 const honey=new T.Color(young?'#dcc9ac':'#f2ca69');
 const red=new T.Color(young?'#917b62':'#c3754a');
 const charcoal=new T.Color(young?'#655d56':'#424d4b');
 const ivory=new T.Color(young?'#b7a487':'#ecd284');
 const ink=new T.Color(young?'#8c7966':'#9b8056');
 const c=new T.Color();
 for(let j=0;j<billSections.length;j++){
  let [x,r,culmen,gonys,line]=billSections[j];
  if(!upper)x=x*.944;
  for(let k=0;k<=n;k++){
   const angle=TURN*k/n,a=Math.cos(angle),b=Math.sin(angle);
   const y=upper?line+(a>0?culmen:.0016)*a : line-.0017+(a<0?gonys:.0009)*a;
   pos.push(x,y,(upper?1:.905)*r*b);
   const redBand=smooth(.102,.135,x)*(1-smooth(.147,.164,x));
   const darkTip=smooth(.142,.160,x)*(1-smooth(.167,.180,x));
   c.copy(saffron).lerp(honey,(a+1)*.30).lerp(red,redBand*(upper?.46:.88));
   c.lerp(charcoal,darkTip*.95).lerp(ivory,smooth(.169,.178,x)*.72);
   if(!upper&&a>.35)c.lerp(ink,.45);
   cols.push(c.r,c.g,c.b);
   if(k<n&&j+1<billSections.length){
    const i=j*(n+1)+k;idx.push(i,i+1,i+n+1,i+1,i+n+2,i+n+1);
   }
  }
 }
 return surf(parent,geometry(pos,idx,null,cols),gullPaint);
}

function birdFace(head,young){
 const beak=part(head,.292-gullJointX,.107-gullJointY,0),lower=part(beak);
 gullMandible(beak,young,true);gullMandible(lower,young,false);
 for(let s of [-1,1]){
 gullEye(head,s);
 const nostril=oval(beak,.038,.0158,s*.0324,.0084,.0019,.0014,'#907955');
 nostril.rotation.x=-s*.37;nostril.rotation.y=s*.13;nostril.castShadow=false;
 tube(beak,[[.005,.0003,s*.0398],[.045,-.0007,s*.0353],[.079,-.0016,s*.0294],[.108,-.0031,s*.0249],[.140,-.0053,s*.0187]],u=>.00085*(1-.68*u),'#a38353',16,5);
 }
 return {head,lower};
}
function gullFoot(p,s){
 const leg=part(p,-.025+.015*s,-.075,s*.061);
 const hock=part(leg,-.003,-.054,s*.003),ankle=part(hock,.003,-.068,s*.007);
 const toes=part(ankle,0,.122,-s*.010);
 tube(leg,[[0,0,0],[-.001,-.026,s*.001],[-.003,-.054,s*.003]],u=>.009-.001*u,'#c6a366',6,8);
 tube(hock,[[0,0,0],[-.013,-.054,s*.005],[.002,-.072,s*.009]],u=>.008-.001*u,'#c6a366',8,8);
 oval(hock,0,0,0,.008,.008,.008,'#c6a366');
 oval(toes,-.007,-.117,s*.012,.009,.007,.010,'#d5ae67');
 for(let j=-1;j<=1;j++){let end=[.066-(Math.abs(j)*.014),-.129,s*.012+j*.040];
 tube(toes,[[0,-.122,s*.010],[.027,-.131,s*.012+j*.018],end],u=>.0063*(1-.67*u),'#c9a262',6,6);}
 let pp=[.0,-.124,s*.012, .049,-.130,s*.012-.037,.037,-.129,s*.012-.016, .061,-.130,s*.012, .038,-.129,s*.012+.016,.049,-.130,s*.012+.037];
 let m=surf(toes,geometry(pp,[0,2,1,0,3,2,0,4,3,0,5,4]),color('#d6b573'));m.material.side=T.DoubleSide;
 tube(toes,[[-.005,-.122,s*.011],[-.028,-.129,s*.017]],u=>.0045*(1-.8*u),'#b99863',4,5);
 return {leg,hock,ankle};
}

// In the takeoff beat, zero is the instant the web tips lose contact with the cap.
const strokeKeys=[
 [-.70,.038],[-.43,.015],[-.21,-.48],[.025,-1.08],[.235,.92],
 [.48,-.96],[.72,.78],[1.00,-.76],[1.29,.49],[1.58,-.28],[1.90,-.035],
 [2.38,-.075],[4,-.035]
];
const featherFoldKeys=[
 [-.7,1],[-.45,1],[-.25,.62],[-.03,.12],[.22,.025],[.47,.28],[.71,.02],
 [1.00,.22],[1.28,.005],[1.58,.105],[1.90,0]
];
function birdKeys(keys,age){
 for(let i=1;i<keys.length;i++)if(age<=keys[i][0]){
  const a=keys[i-1],b=keys[i];return mix(a[1],b[1],smooth(a[0],b[0],age));
 }
 return keys[keys.length-1][1];
}
function launchLeg(foot,body,age,weight){
 const {leg,hock,ankle}=foot;
 const heel=smooth(-.145,.035,age),toePitch=-.59*heel;
 // The ankle lifts around the longest webbed toe. Solve the two leg links
 // backwards from that ankle to leave the toe on the same spot while crouching.
 const ax=leg.position.x+.062*(1-Math.cos(toePitch))-body.position.x;
 const ay=.005-.062*Math.sin(toePitch)-body.position.y;
 const cz=Math.cos(body.rotation.z),sz=Math.sin(body.rotation.z);
 const dx=ax*cz+ay*sz-leg.position.x,dy=-ax*sz+ay*cz-leg.position.y;
 const l1=Math.hypot(.003,.054),l2=Math.hypot(.003,.068);
 const d=clamp(Math.hypot(dx,dy),Math.abs(l2-l1)+.00001,l1+l2-.00001);
 const a1=Math.atan2(-.003,.054),a2=Math.atan2(.003,.068);
 const shin=Math.atan2(dx,-dy)-Math.acos(clamp((l1*l1+d*d-l2*l2)/(2*l1*d),-1,1))-a1;
 const joint=Math.acos(clamp((d*d-l1*l1-l2*l2)/(2*l1*l2),-1,1))+a1-a2;
 const air=smooth(.02,.48,age),tuck=smooth(.25,1.28,age);
 const upper=mix(shin,-.86-.46*tuck,air),lower=mix(joint,.12+.26*tuck,air);
 const toes=mix(toePitch-body.rotation.z-shin-joint,-.45-1.20*tuck,air);
 leg.rotation.z=mix(leg.rotation.z,upper,weight);
 hock.rotation.z=lower*weight;ankle.rotation.z=toes*weight;
}
export function createGull(parent,sz,index=0){
 const young=index===4;
 const p=part(parent);p.scale.setScalar(sz);p.name='ウミネコ';const body=part(p);
 const face=birdFace(gullTrunk(body,young),young),tail=part(body,-.183,.025,0);
 for(let i=-3;i<=3;i++){
 const p=[],c=[],ii=[],sideOffset=i*.024,tip=-.295+.013*Math.abs(i);for(let j=0;j<=14;j++)for(let k=0;k<=4;k++){
 let u=j/14,v=k/4,wide=(.016+.013*Math.sin(PI*u))*(1-.60*smooth(.80,1,u));
 p.push(u*tip,.012*Math.sin(PI*u)+.004*Math.sin(PI*v)-Math.abs(i)*.001,sideOffset*(.29+.76*u)+(v-.5)*wide*2);
 let cc=greys[1].clone().lerp(greys[4],smooth(.55,.64,u)*(1-smooth(.86,.92,u))*.93).lerp(greys[2],v*.22);c.push(cc.r,cc.g,cc.b);
 if(j<14&&k<4){let a=j*5+k;ii.push(a,a+5,a+1,a+1,a+5,a+6);}
 }surf(tail,geometry(p,ii,null,c),gullPaint);
 }
 const wings=[birdWing(body,-1,young),birdWing(body,1,young)],feet=[gullFoot(body,-1),gullFoot(body,1)];
 return {p,pose(t,rest,flap,launchAge=null){
 const active=Number.isFinite(launchAge),a=active?launchAge:0;
 const w=active?smooth(-.70,-.54,a)*(1-smooth(2.72,3.96,a)):0;
 const crouch=smooth(-.49,-.205,a)*(1-smooth(-.205,.005,a));
 const push=smooth(-.225,.045,a)*(1-smooth(.06,.84,a));
 const air=smooth(-.025,.66,a),quiet=1-w;
 body.position.x=w*(.022*crouch+.039*push);
 body.position.y=mix(.202*rest+.002*Math.sin(t*2.26)*rest,.202*(1-smooth(.05,.88,a))-.050*crouch,w);
 body.rotation.z=mix(.010*rest*Math.sin(t*1.91),-.092*crouch+.117*push+.024*air,w);
 let glance=(.5+.5*Math.sin(t*.69+1))**5,preen=Math.max(0,Math.sin(t*.28-1.2))**18*rest;
 // The head extends into flight, carrying the throat feathers and leaving the shoulders fixed.
 face.head.position.x=gullJointX+mix(.031*(1-rest)-.008*preen,-.008*crouch+.045*smooth(-.12,.64,a),w);
 face.head.position.y=gullJointY+mix(-.019*(1-rest)+.006*glance*rest,-.012*crouch-.020*air,w);
 face.head.rotation.y=quiet*(.12*Math.sin(t*1.24)*rest+.20*glance*rest+.57*preen);
 face.head.rotation.z=mix(.035+.064*Math.sin(t*1.31)*rest-.24*preen+.03*(1-rest)*Math.sin(t*3.7),.035+.09*crouch-.10*push-.015*air,w);
 face.lower.rotation.z=-.072*Math.max(0,Math.sin(t*2.0+.85))**18*rest*quiet;
 tail.rotation.z=mix(.05+.080*rest+.036*Math.sin(2.0*t)*(1-rest),.13+.09*crouch-.18*push-.08*air,w);
 tail.scale.z=1+w*(.24*push+.12*crouch);
 for(const f of feet){
  f.leg.rotation.z=-(1-rest)*.94;f.leg.position.y=mix(-.066-rest*.009,-.075+.022*air,w);
  f.hock.rotation.z=0;f.ankle.rotation.z=0;if(w>0)launchLeg(f,body,a,w);
 }
 const oldFold=smooth(.06,.995,rest)**1.8,amp=(.045+.71*smooth(.18,.67,flap))*(1-oldFold);
 const oldCover=smooth(.40,.85,oldFold),opening=smooth(-.46,-.015,a);
 const cover=mix(oldCover,1-smooth(.035,.86,opening),w);
 const featherReveal=smooth(.012,.74,opening),fold=w?mix(oldFold,birdKeys(featherFoldKeys,a),w):oldFold;
 const stroke=w?birdKeys(strokeKeys,a):0;
 for(const {wing,parts,side,resting} of wings){
  // As the long flight feathers unfurl from the shoulder, the rounded mantle
  // contracts underneath them. Both outlines move continuously through handoff.
  const oldMantle=oldFold>.40;
  resting.visible=oldMantle||w>.001;
  const oldSize=w>0&&!oldMantle?.08:1;
  const tucked=smooth(-.12,.37,a);
  resting.scale.set(mix(oldSize,(.67+.33*cover)*(1-.47*tucked),w),mix((.74+.26*oldCover)*oldSize,.49+.51*cover,w),mix(oldSize,(.84+.16*cover)*(1-.38*tucked),w));
  resting.position.x=w*.024*(1-cover);
  resting.position.y=w*.060*(1-cover)*(1-.6*tucked);
  resting.position.z=side*mix(-.078*(1-oldCover),(.003-.038*tucked)*(1-cover),w);
  wing.visible=w>.999?featherReveal>.0001:(oldFold<.855||w*featherReveal>.0001);
  wing.scale.set(mix(1,.26+.74*featherReveal,w),mix(1,.38+.62*featherReveal,w),mix(1,.42+.58*featherReveal,w));
  wing.position.z=side*(.04-w*.042*(1-featherReveal));
  wing.rotation.x=side*mix(.038+.009*Math.sin(t*.85)*oldFold+amp*(.12+Math.sin(t*6.6)*.86),stroke,w);
  wing.rotation.y=side*w*(.060*Math.max(-stroke,0)-.085*Math.max(stroke,0));
  wing.rotation.z=w*(-.040*stroke);
  for(const o of parts)o.morphTargetInfluences[0]=fold;
 }
 }};
}
