import * as T from './three.module.min.js'
import {RoundedBoxGeometry} from './rounded.js'
import {LiquidView} from './liquid.js'
const V=T.Vector3
const sphere=new T.SphereGeometry(1,80,60)
const plane=new T.PlaneGeometry(1,1)
const studio=`
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
float panel(vec3 r,vec3 axis,float w,float h,float blur){
 vec3 n=normalize(axis);
 vec3 u=normalize(cross(n,vec3(0,1,0)));
 vec3 v=cross(u,n);
 float d=dot(r,n);
 vec2 p=abs(vec2(dot(r,u),dot(r,v)))/max(.001,d)-vec2(w,h);
 return smoothstep(blur,-blur,max(p.x,p.y))*step(0.,d);
}
vec3 lights(vec3 r,float rough){
 float t=rough;
 return vec3(1.,.97,.92)*(panel(r,vec3(-.76,1.,.35),.52,.125,t)*1.65+
 panel(r,vec3(-.76,1.,.35),.65,.23,t+.21)*.19+
 panel(r,vec3(.42,.58,.78),.065,.32,t)*.94)+
 vec3(.76,.93,1.)*(panel(r,vec3(.78,.22,-.4),.21,.61,t)*1.4+
 panel(r,vec3(-.5,.1,-.86),.35,.36,t)*.76+
 panel(r,vec3(.15,.88,-.6),.98,.085,t)*1.75+
 panel(r,vec3(-1.,.29,.08),.055,.25,t)*.6);
}
vec3 env(vec3 r){
 vec3 c=mix(vec3(.033,.061,.113),vec3(.47,.63,.76),smoothstep(-.05,.83,r.y));
 c=mix(c,vec3(.79,.86,.91),smoothstep(-.115,-.14,r.y));
 c*=1.-.37*smoothstep(-.3,-.93,r.y);
 c+=.38*panel(r,vec3(.8,.5,.8),.36,.6,.25);
 c*=1.-.42*panel(r,vec3(-.18,.57,.55),.25,.94,.08);
 return c;
}
float noise(vec3 p){
 p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}`
const vert=`
varying vec3 P,N,O;
#ifdef GEL
 attribute vec3 rest;attribute float bank;varying float fracture;
#endif
void main(){
 P=(modelMatrix*vec4(position,1.)).xyz;
 N=normalize(mat3(modelMatrix)*normal);
 O=position;
 #ifdef GEL
 O=rest;fracture=bank;
 #endif
 gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
}`
export function shader(code,uniforms={},gel=false){
 return new T.ShaderMaterial({uniforms,defines:gel?{GEL:1}:{},vertexShader:vert,fragmentShader:`
 varying vec3 P,N,O;
 #ifdef GEL
 varying float fracture;
 #endif
 uniform vec3 pigment;
 uniform vec4 bounds[16];
 uniform vec3 hues[16];
 uniform sampler2D background,backs;uniform vec4 contacts[12];
 uniform vec2 resolution;
 ${studio}
 void main(){
  vec3 n=normalize(N),v=normalize(cameraPosition-P),r=reflect(-v,n);
  float fres=pow(1.-sat(dot(n,v)),3.);
  vec3 c=vec3(0.);
  ${code}
  gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),1.);
  #include <colorspace_fragment>
 }`})
}
const gelCode=`
 vec2 uv=gl_FragCoord.xy/resolution;
 vec3 bg=pow(texture2D(background,uv-n.xy*.053+r.xy*.018).rgb,vec3(.4545));
 float sun=dot(n,normalize(vec3(-.52,.76,.36)));
 float edge=pow(1.-abs(dot(n,v)),.62);
 float height=sat(P.y*.51);
 vec3 honey=sqrt(pigment);
 float z=texture2D(backs,uv).x;
 float thickness=clamp(8./(100.-99.92*z)-1./gl_FragCoord.w,.0,3.65);
 vec3 passColor=exp(-(1.1-pigment)*thickness*1.65);
 float warm=sat(sun+.42);
 c=pigment*(.39+.38*height+.22*sun);
 c=mix(c,bg*passColor,.54);
 c*=1.-.22*smoothstep(.95,3.2,thickness);
 c*=mix(vec3(.7),bg, .69)+.16;
 c+=pigment*sq(sat(1.-height))*.26;
 c+=pigment*edge*.29;
 c=mix(c,honey*1.04,sat(sun)*.19);
 c+=honey*(.105*sq(sin(5.*n.x+2.*n.z+P.y))+.11)*sat(-n.y+.22);
 c+=pow(bg,vec3(2.))*.025;
 c=mix(c,pigment*.53,(1.-smoothstep(.0,.16,P.y))*.72);
 vec3 bubbles=O*8.1;
 vec3 cell=floor(bubbles);
 float seed=noise(cell);
 float d=length(fract(bubbles)-.5);
 if(seed>.49){
   float size=.21*seed;
   c+=smoothstep(size,size*.1,d)*smoothstep(.49,1.,seed)*.46;
   c-=smoothstep(size*.65,.0,d)*seed*.24;
 }
 for(int k=0;k<12;k++){
   if(contacts[k].w<=0.)break;
   float dist=length(contacts[k].xyz-P)-contacts[k].w;
   c*=1.-.65*exp(-max(.0,dist)*4.);
 }
 c=mix(c,honey*(.94+.15*sun)+.2,fracture*.29);
 c+=lights(r,.043+.087*fracture)*(.34+.44*fres);
 c+=env(r)*(.044+fres*.46);
 c+=vec3(.96,.99,1.)*(.27*fres+.055*pow(sat(n.y),9.));
 c+=.12*honey*pow(sat(dot(r,normalize(vec3(1.,-.35,.25)))),14.);
 c*=.43+.57*smoothstep(-.01,.22,P.y);
`
const metalCode=`
 vec3 W=env(r);
 // Soft reflections of the changing specimen volumes in the plated ball
 for(int i=0;i<16;i++){
   vec4 body=bounds[i];
   if(body.w<.001)break;
   vec3 ray=r*vec3(.78,1.,.78),delta=(body.xyz-P)*vec3(.78,1.,.78);
   float t=dot(delta,ray)/dot(ray,ray);
   float d=length(delta-ray*max(t,0.))/body.w;
   vec3 color=hues[i]*(.32+.64*smoothstep(.35,1.06,d))+.03;
   W=mix(W,color,.79*smoothstep(1.11,.91,d)*smoothstep(-.22,.12,t));
 }
 float y=dot(O,normalize(vec3(.32,1.,.12)));
 float a=atan(O.x,O.z);
 float ring=smoothstep(.003,0.,abs(abs(y)-.109)-.008);
 float tick=smoothstep(.006,0.,abs(fract(a*22.)-.5)-.05)*step(abs(y),.05);
 c=W*vec3(.78,.84,.92)+vec3(.025,.038,.063);
 c=mix(c,vec3(.05,.08,.12)+.18*W,smoothstep(.115,.108,abs(y)));
 c*=1.-.57*sat(-r.y);
 c+=lights(r,.034)*.92;
 c=mix(c,(W*1.17+lights(r,.04)+.19)*vec3(1.,.74,.34),max(ring,tick*.9));
 c+=vec3(.065,.083,.117)*smoothstep(-.1,-.89,r.y);
 c*=.31+.69*smoothstep(.0,.19,P.y);
 c+=fres*.22;
`
export const beadCode=`
 float sun=sat(dot(n,normalize(vec3(-.58,.76,.52))));
 c=pigment*(.56+.5*sun+.1*n.y);
 c+=sqrt(pigment)*.12*sat(-n.y);
 float y=dot(O,normalize(vec3(.32,1.,.12)));
 c=mix(c,vec3(.96,.98,1.)*(.84+.14*n.y),smoothstep(.108,.09,abs(y)));
 c+=lights(r,.075)*.59+env(r)*.121+fres*.28;
 c*=.82+.18*smoothstep(.0,.55,P.y);
`
function surface(piece,mat){
 let nodes=piece.skin, idx=new Map(nodes.map((p,i)=>[p,i])),faces=piece.polys.map(f=>f.map(p=>idx.get(p)))
 let length=nodes.length,ops=[]
 // Polish the newly exposed interior only. Leave the original mould
 // silhouette and flutes intact along the outer edge of each fracture.
 let cut=new Set
 if(piece.broken){
   const {n,m}=piece.gel,adj=nodes.map(()=>new Set)
   for(const f of faces)f.forEach((i,k)=>{adj[i].add(f[(k+1)%4]);adj[i].add(f[(k+3)%4])})
   nodes.forEach(({i},k)=>{
     let x=i%(n+1),y=Math.floor(i/(n+1))%(m+1),z=Math.floor(i/((m+1)*(n+1)))
     if(x>0&&x<n&&y>0&&y<m&&z>0&&z<n)cut.add(k)
   })
   for(let j=0;j<2;j++)for(let k of cut)ops.push([k,[...adj[k]],.55])
 }
 for(let round=0;round<2;round++){
   const edges=new Map,neighbors=Array.from({length},()=>[]),result=[],offset=length
   for(const f of faces){
     let center=length++
     ops.push([center,f])
     let e=f.map((p,i)=>{
       let q=f[(i+1)%4],k=Math.min(p,q)*1e6+Math.max(p,q)
       if(!edges.has(k)){
         const id=length++,src=[p,q,center]
         edges.set(k,{id,src})
         neighbors[p].push(id);neighbors[q].push(id)
       }else edges.get(k).src.push(center)
       return edges.get(k).id
     })
     f.forEach((p,i)=>result.push([p,e[i],center,e[(i+3)%4]]))
   }
   for(const {id,src} of edges.values())ops.push([id,src])
   neighbors.forEach((a,i)=>ops.push([i,a,.57]))
   faces=result
 }
 let geo=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array(length*3),3)
 geo.setIndex(faces.flatMap(([a,b,c,d])=>[a,b,c,a,c,d]))
 geo.setAttribute('position',pos)
 const bank=new Float32Array(length)
 for(const k of cut)bank[k]=1
 for(const [i,src,w=1] of ops)bank[i]+=(src.reduce((s,j)=>s+bank[j],0)/src.length-bank[i])*w
 geo.setAttribute('bank',new T.BufferAttribute(bank,1))
 let mesh=new T.Mesh(geo,mat)
 mesh.layers.enable(1);mesh.frustumCulled=false;mesh.castShadow=true
 mesh.sync=(rest=false,alpha=1)=>{
   const p=pos.array
   for(let i=0;i<nodes.length;i++){let a=nodes[i];p[3*i]=rest?a.X:a.ax+(a.x-a.ax)*alpha;p[3*i+1]=rest?a.Y:a.ay+(a.y-a.ay)*alpha;p[3*i+2]=rest?a.Z:a.az+(a.z-a.az)*alpha}
   for(let j=0;j<ops.length;j++){
     let op=ops[j],i=op[0]*3,src=op[1],w=op[2]||1
     let x=0,y=0,z=0
     for(let k=0;k<src.length;k++){let a=src[k]*3;x+=p[a];y+=p[a+1];z+=p[a+2]}
     let s=w/src.length
     p[i]=x*s+p[i]*(1-w);p[i+1]=y*s+p[i+1]*(1-w);p[i+2]=z*s+p[i+2]*(1-w)
   }
   geo.computeVertexNormals();pos.needsUpdate=true
 }
 mesh.sync(true);geo.setAttribute('rest',pos.clone())
 return mesh
}
function blob(color,opacity=.42){
 let mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{tone:{value:new T.Color(color)},strength:{value:opacity}},vertexShader:`
 varying vec2 pt; void main(){pt=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`varying vec2 pt;uniform vec3 tone;uniform float strength;void main(){
 float d=length(pt);gl_FragColor=vec4(tone,strength*(.58*smoothstep(1.,.23,d)+.42*smoothstep(.75,.55,d)));
 #include <colorspace_fragment>
 }`})
 let mesh=new T.Mesh(plane,mat);mesh.rotation.x=-Math.PI/2;return mesh
}
export function box(parent,w,h,d,x,y,z,color,r=0){
 const mat=color.isMaterial?color:new T.MeshStandardMaterial({color,roughness:.48})
 const o=new T.Mesh(r?new RoundedBoxGeometry(w,h,d,4,r):new T.BoxGeometry(w,h,d),mat)
 o.position.set(x,y,z);o.receiveShadow=true;parent.add(o);return o
}
export class View{
 constructor(canvas){
   const renderer=this.renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
   renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
   const scene=this.scene=new T.Scene,camera=this.camera=new T.PerspectiveCamera(33,1,.08,100)
   this.rt=new T.WebGLRenderTarget(1,1,{samples:2})
   this.rt.texture.colorSpace=T.SRGBColorSpace
   this.backs=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1)})
   this.depth=new T.MeshDepthMaterial({side:T.BackSide})
   this.uniforms={backs:{value:this.backs.depthTexture},contacts:{value:Array.from({length:12},()=>new T.Vector4(0,0,0,0))},background:{value:this.rt.texture},resolution:{value:new T.Vector2()}}
   scene.background=new T.Color(0xd7e5f1)
   scene.add(new T.HemisphereLight(0xf6fbff,0xa1b9d2,1.79))
   const light=new T.DirectionalLight(0xfff4e5,1.91)
   light.position.set(-4,10,4);light.castShadow=true
   Object.assign(light.shadow.camera,{left:-9,right:9,top:8,bottom:-8,near:.5,far:28})
   light.shadow.mapSize.set(1536,1536);light.shadow.radius=5;light.shadow.intensity=.57;light.shadow.bias=-.00024;light.shadow.normalBias=.018
   scene.add(light)
   const fill=new T.DirectionalLight(0xbbe7ff,1.16);fill.position.set(3,4,-7);scene.add(fill)
   this.jelly=new T.Group();this.tank=new T.Group();this.gels=new T.Group()
   this.jelly.add(this.gels)
   scene.add(this.jelly,this.tank)
   const wall=shader(`
    float h=gl_FragCoord.y/resolution.y;
    float x=gl_FragCoord.x/resolution.x;
    c=mix(vec3(.71,.803,.879),vec3(.945,.977,.997),smoothstep(.1,.73,h));
    c=mix(c,vec3(.717,.811,.897),.64*smoothstep(.69,1.13,h));
    c-=sq(x-.43)*.12;
    float d=length(P.xz);
    c-=.153*exp(-sq(d*.154));
    vec2 m=abs(fract(P.xz*.75)-.5)/max(fwidth(P.xz*.75),vec2(.0001));
    c+=.073*(1.-smoothstep(.12,1.2,min(m.x,m.y)))*smoothstep(16.,6.,d);
   `,{resolution:this.uniforms.resolution})
   let back=new T.Mesh(new T.SphereGeometry(65,48,24),wall);wall.side=T.BackSide;scene.add(back)
   let floor=new T.Mesh(new T.PlaneGeometry(150,150),wall.clone());floor.material.side=T.DoubleSide;floor.material.uniforms.resolution=this.uniforms.resolution
   floor.rotation.x=-Math.PI/2;floor.position.y=-.59;scene.add(floor)
   const shadow=blob(0x153451,.48);shadow.position.set(.2,-.58,-.27);shadow.scale.set(18,10,1);scene.add(shadow)
   const g=this.jelly
   box(g,12.7,.2,7.46,0,-.44,0,0x42586b,.095)
   box(g,12.97,.13,7.73,0,-.32,0,0x86a1b6,.06)
   box(g,13,.33,7.76,0,-.173,0,0xd8e2ec,.15)
   this.markings()
   this.groups=new Map;this.metals=[];this.metalMat=shader(metalCode,{
     bounds:{value:Array.from({length:16},()=>new T.Vector4(0,0,0,0))},
     hues:{value:Array.from({length:16},()=>new V())}
   })
   this.liquid=new LiquidView(this)
 }
 markings(){
   let cv=document.createElement('canvas');cv.width=3072;cv.height=1792
   let ctx=cv.getContext('2d');ctx.translate(1536,896);ctx.scale(240,240)
   ctx.strokeStyle='rgba(61,110,136,.32)';ctx.fillStyle='rgba(61,110,136,.6)'
   ctx.lineWidth=.006;ctx.beginPath();ctx.roundRect(-6.04,-3.47,12.08,6.94,.32);ctx.stroke()
   for(let i=-55;i<=55;i++){
     let l=i%10==0?.16:i%5==0?.11:.058
     ctx.fillRect(i/10-.004,3.31-l,.008,l)
     ctx.fillRect(i/10-.004,-3.31,.008,l)
   }
   for(let [x,z,r] of [[0,0,2.19],[-3.54,-.77,1.55],[3.63,-.56,1.55]]){
     for(let b of [r,r+.055]){
       ctx.beginPath();ctx.arc(x,z,b,0,6.29);ctx.stroke()
     }
     for(let j=0;j<72;j++){
       let a=j*Math.PI/36
       ctx.save();ctx.translate(x,z);ctx.rotate(a);ctx.fillRect(r+.086,-.005,(j%9?.049:.121),.01);ctx.restore()
     }
   }
   const texture=new T.CanvasTexture(cv);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8
   const mesh=new T.Mesh(plane,new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false}))
   mesh.rotation.x=-Math.PI/2;mesh.position.y=-.003;mesh.scale.set(12.8,1792/240,1);this.jelly.add(mesh)
 }
 updateJ(sim){
   for(let [piece,obj] of this.groups)if(!sim.pieces.includes(piece)){
     this.gels.remove(obj.mesh);this.jelly.remove(obj.shadow)
     obj.mesh.geometry.dispose();obj.mesh.material.dispose();obj.shadow.material.dispose();this.groups.delete(piece)
   }
   const {bounds,hues}=this.metalMat.uniforms
   let index=0
   for(let piece of sim.pieces){
     let col=piece.gel.color
     if(!this.groups.has(piece)){
       const pigment=[[1,.024,.148],[.003,.711,.612],[1,.423,.007]][col]
       let mesh=surface(piece,shader(gelCode,{...this.uniforms,pigment:{value:new V(...pigment)}},true))
       let shadow=blob([0xb21032,0x018784,0xea6909][col],.66)
       this.gels.add(mesh);this.jelly.add(shadow);this.groups.set(piece,{mesh,shadow})
     }
     let {mesh,shadow}=this.groups.get(piece)
     mesh.sync(false,sim.alpha)
     let l=9,r=-9,f=9,b=-9,y=10,h=-1
     for(let a of piece.skin){l=Math.min(l,a.x);r=Math.max(r,a.x);f=Math.min(f,a.z);b=Math.max(b,a.z);y=Math.min(y,a.y);h=Math.max(h,a.y)}
     if(index<16){
       bounds.value[index].set((l+r)/2,(h+y)/2,(b+f)/2,((r-l)+(b-f))*.19)
       hues.value[index++].copy(mesh.material.uniforms.pigment.value)
     }
     shadow.position.set((l+r)/2,.004,(f+b)/2);shadow.scale.set((r-l)*1.54,(b-f)*1.54,1)
     shadow.material.uniforms.strength.value=.84/(1+y*4)
   }
   if(index<16)bounds.value[index].w=0
   while(this.metals.length<sim.balls.length){
     let m=new T.Mesh(sphere,this.metalMat),s=blob(0x243751,.7)
     this.jelly.add(m,s);m.castShadow=true;this.metals.push({m,s})
   }
   this.metals.forEach(({m,s},i)=>{
     let a=sim.balls[i];m.visible=s.visible=!!a
     if(!a)return
     m.position.set(a.x,a.y,a.z);m.scale.setScalar(a.r);m.rotation.set(a.rollX,0,-a.roll,'ZXY')
     s.position.set(a.x,.005,a.z);s.scale.setScalar(a.r*2.59)
     s.material.uniforms.strength.value=.93/(1+Math.max(0,a.y-a.r)*2)
   })
 }
 resize(w,h){
    this.renderer.setSize(w,h,false)
    this.backs.setSize(w,h);this.rt.setSize(w,h);this.uniforms.resolution.value.set(w,h)
    this.camera.aspect=w/h
 }
 draw(sim,tank,pose,offset=0){
   const {scene,renderer,rt,camera}=this
   this.jelly.visible=!tank;this.tank.visible=tank
   let {x,y,z,angle,elev,span}=pose
   const d=span/2/Math.tan(camera.fov*Math.PI/360)
   camera.position.set(x+d*Math.sin(angle)*Math.cos(elev),y+d*Math.sin(elev),z+d*Math.cos(angle)*Math.cos(elev))
   camera.lookAt(x,y,z)
   let {width:w,height:h}=rt
   camera.setViewOffset(w,h,0,offset*h,w,h)
   if(tank)this.liquid.sync(sim)
   else {
     this.updateJ(sim)
     this.uniforms.contacts.value.forEach((v,i)=>{
       const b=sim.balls[i];if(b)v.set(b.x,b.y,b.z,b.r);else v.setScalar(0)
     })
   }
   // The first exit surface bounds the optical path in the gel or water.
   camera.layers.set(1);scene.overrideMaterial=this.depth
   renderer.setRenderTarget(this.backs);renderer.render(scene,camera);renderer.render(scene,camera)
   camera.layers.set(0);scene.overrideMaterial=null
   let layer=tank?this.liquid.layer:this.gels
   layer.visible=false
   renderer.setRenderTarget(rt);renderer.render(scene,camera)
   layer.visible=true
   renderer.setRenderTarget(null);renderer.render(scene,camera)
 }
}
