import * as T from './three.module.min.js'
import {shader,box,beadCode} from './view.js'
const X=134,Y=70,Z=44,L=X*Y,M=L*Z,H=.09375
const foamField=new Float32Array(M),field=new Float32Array(M),tmp=new Float32Array(M),ids=new Int32Array(M)
const jumps=[1,X,L],corners=[0,1,X,X+1,L,L+1,L+X,L+X+1],edges=[]
for(let i=0;i<8;i++)for(let j=0;j<3;j++)if(!(i&(1<<j)))edges.push([i,i+(1<<j),j])
// A dual vertex in each crossed cell. The scalar field includes the whole volume,
// so a plunging lip and the cavity behind it remain separate surfaces.
class Iso extends T.BufferGeometry{
 constructor(){
  super()
  this.pos=new Float32Array(300000)
  this.tri=new Uint32Array(850000)
  this.setAttribute('position',new T.BufferAttribute(this.pos,3))
  this.setAttribute('froth',new T.BufferAttribute(new Float32Array(100000),1))
  this.setIndex(new T.BufferAttribute(this.tri,1))
 }
 update(points,wall){
  field.fill(0);foamField.fill(0)
  for(let i=0;i<points.length;i+=4){
    const foam=points[i+3]
    // Increase reconstruction support for thin breaking sheets.
    const gain=foam>1.5?.65:1+Math.max(0,foam)*Math.max(.35,Math.min(2.6,10.8-points[i+1]*3))
    const x=(points[i]+6)/H+2,y=points[i+1]/H+2,z=points[i+2]/H+21
    const u=x%1,v=y%1,w=z%1
    let k=(x|0)+(y|0)*X+(z|0)*L,lower=(1-w)*gain,upper=w*gain
    if(foam>.04&&foam<1.5)foamField[k+Math.round(u)+X*Math.round(v)+L*Math.round(w)]+=foam
    field[k]+=(1-u)*(1-v)*lower;field[k+1]+=u*(1-v)*lower
    field[k+X]+=(1-u)*v*lower;field[k+X+1]+=u*v*lower
    k+=L
    field[k]+=(1-u)*(1-v)*upper;field[k+1]+=u*(1-v)*upper
    field[k+X]+=(1-u)*v*upper;field[k+X+1]+=u*v*upper
  }
  for(let round=0;round<2;round++)for(let j=0;j<3;j++){
    let a=(round+j)%2?tmp:field,b=(round+j)%2?field:tmp,d=jumps[j]
    for(let i=d;i<M-d;i++)b[i]=(a[i-d]+a[i+d]+2*a[i])*.25
  }
  let nv=0,nt=0,p=this.pos,t=this.tri
  const cut=1.52
  for(let z=1;z<Z-1;z++)for(let y=1;y<Y-1;y++)for(let x=1;x<X-1;x++){
    let k=x+y*X+z*L,mask=0
    for(let j=0;j<8;j++)if(field[k+corners[j]]>cut)mask|=1<<j
    if(mask==255||!mask)continue
    let a=0,b=0,c=0,count=0
    for(let j=0;j<12;j++){
      let e=edges[j],m=e[0],n=e[1]
      if(!(((mask>>m)^(mask>>n))&1))continue
      let v=field[k+corners[m]],d=(cut-v)/(field[k+corners[n]]-v)
      a+=e[2]==0?d:m&1;b+=e[2]==1?d:(m>>1)&1;c+=e[2]==2?d:m>>2;count++
    }
    p[nv*3]=Math.min(6,Math.max(wall,(x+a/count-2)*H-6))
    p[nv*3+1]=Math.max(.007,(y+b/count-2)*H)
    p[nv*3+2]=Math.max(-1.75,Math.min(1.75,(z+c/count-21)*H))
    let cover=0
    for(let i=0;i<8;i++)cover+=foamField[k+corners[i]]
    this.attributes.froth.array[nv]=Math.min(1,cover*.15)
    ids[k]=nv++
    for(let j=0;j<3;j++){
      if(!((mask^(mask>>(1<<j)))&1))continue
      let u=jumps[(j+1)%3],v=jumps[(j+2)%3]
      let h=ids[k],l=ids[k-u],m=ids[k-u-v],r=ids[k-v]
      if(!(mask&1)){let s=l;l=r;r=s}
      t[nt++]=h;t[nt++]=l;t[nt++]=m;t[nt++]=m;t[nt++]=r;t[nt++]=h
    }
  }
  this.setDrawRange(0,nt)
  this.index.count=nt;this.attributes.position.count=nv
  this.attributes.froth.needsUpdate=true;this.index.needsUpdate=true;this.attributes.position.needsUpdate=true
  if(!this.attributes.normal)this.setAttribute('normal',new T.BufferAttribute(new Float32Array(p.length),3))
  this.attributes.normal.count=nv
  this.computeVertexNormals()
 }
}
const waterCode=`
 vec2 uv=gl_FragCoord.xy/resolution;
 float wall=smoothstep(1.65,1.742,abs(P.z));
 vec3 no=mix(n,vec3(0.,0.,sign(P.z)),wall*.95);
 r=reflect(-v,no);
 fres=pow(1.-sat(dot(no,v)),3.);
 float z=texture2D(backs,uv).x;
 float depth=clamp(8./(100.-99.92*z)-1./gl_FragCoord.w,.0,5.);
 vec2 off=(no.xy*.021+vec2(.0,-.012))*smoothstep(.0,1.,depth);
 vec3 bg=pow(texture2D(background,uv+mix(off,vec2(0.,.003),wall)).rgb,vec3(.4545));
 float high=smoothstep(.0,2.68,P.y);
 vec3 trans=exp(-vec3(.27,.079,.023)*depth);
 vec3 tint=mix(vec3(.355,.671,.81),vec3(.465,.848,.94),high);
 tint*=mix(vec3(1.),trans*vec3(2.3,1.26,1.08),.39);
 float chroma=max(bg.r,max(bg.g,bg.b))-min(bg.r,min(bg.g,bg.b));
 vec3 under=bg*mix(tint,vec3(.93,.965,1.),smoothstep(.25,.61,chroma)*.84)+vec3(.012,.08,.14)*(.85-high*.4);
 vec3 top=bg*vec3(.46,.78,.82)*trans+vec3(.0,.077,.122);
 top=mix(top,env(r)*vec3(.8,.99,1.),.24+.62*fres);
 top+=lights(r,.062)*(.26+fres*.37);
 top+=vec3(.05,.16,.165)*smoothstep(-.15,.94,no.y);
 if(wall<.99){
   for(int j=0;j<60;j++){
     if(lamps[j].y>90.)break;
     vec3 d=lamps[j]-P;
     float t=dot(d,r);
     float radial=length(d-r*max(0.,t));
     float hit=smoothstep(.285,.19,radial)*smoothstep(-.12,.12,t)*smoothstep(.0,.18,d.y);
     top=mix(top,beads[j]*.82+.08,hit*(.23+.45*fres));
     top*=1.-.33*smoothstep(.52,.25,length(d));
   }
 }
 vec2 coord=vec2(P.x-.26*P.y,P.y*.6-1.)/vec2(12.8,4.)+.5;
 float light=texture2D(flux,coord).r;
 under+=vec3(.091,.117,.139)*(light-.42);
 under+=vec3(.012,.036,.047)*smoothstep(3.,4.8,P.y);
 // The underside of an overturning crest sees the shaded air pocket.
 top*=1.-.33*smoothstep(.16,.88,-no.y);
 under+=vec3(.086,.088,.104)*(1.-smoothstep(.18,1.,depth))*(1.-chroma);
 c=mix(top,under,wall);
 c=mix(c,vec3(.87,.978,1.),smoothstep(.085,.91,coverage)*.79);
 c+=vec3(.125,.22,.21)*smoothstep(.45,.99,fres);
 c+=vec3(.065,.15,.15)*smoothstep(1.6,1.71,abs(P.z))*(1.-smoothstep(1.71,1.749,abs(P.z)));
`
const colors=[[1,.24,.075],[1,.77,.02],[.43,.09,.91]]
function particleLayer(){
 let geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.BufferAttribute(new Float32Array(180000),3))
 geo.setAttribute('data',new T.BufferAttribute(new Float32Array(120000),2))
 let m=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{scale:{value:600}},
 vertexShader:`attribute vec2 data;uniform float scale; varying float kind;
 void main(){
   kind=data.y;
   vec4 pos=modelViewMatrix*vec4(position,1.);
   gl_PointSize=max(1.,scale*data.x/(-pos.z));gl_Position=projectionMatrix*pos;
 }`,fragmentShader:`
 varying float kind;
 void main(){
   vec2 q=gl_PointCoord.xy*2.-1.;float d=dot(q,q);if(d>1.)discard;
   vec3 n=vec3(q,sqrt(1.-d));
   float l=pow(max(0.,dot(n,vec3(-.5,-.6,.625))),15.);
   vec3 c=mix(vec3(.015,.31,.58),vec3(.86,.95,1.),.7-.58*n.z-.18*q.y)+l;
   c+=vec3(.07,.14,.14)*pow(max(.0,q.y),3.);
   float a=.84-d*.072;
   if(kind>1.5){
     c=mix(vec3(.04,.29,.48),vec3(.95,.998,1.),smoothstep(.32,.75,d))+.88*l;
     a=.14+.74*smoothstep(.28,.74,d)+l;
   }
   if(kind<.99){c=vec3(.86,.975,1.);a=(1.-d*d)*kind*.77;}
   gl_FragColor=vec4(c,a);
   #include <colorspace_fragment>
 }`})
 let mesh=new T.Points(geo,m);mesh.frustumCulled=false;mesh.renderOrder=4
 return mesh
}
export class LiquidView{
 constructor(view){
  this.view=view
  let g=view.tank
  const layer=this.layer=new T.Group;g.add(layer)
  let iso=new Iso()
  this.volume=new T.Mesh(iso,shader(waterCode,view.uniforms));this.volume.frustumCulled=false;this.volume.layers.enable(1)
  layer.add(this.volume)
  this.drops=particleLayer();layer.add(this.drops)
  // Include submerged air in the refraction pass, behind the free surface.
  this.air=particleLayer();g.add(this.air)
  const steel=0x466077,silver=0xafc7d5
  box(g,12.68,.22,4.11,0,-.4,0,steel,.08)
  box(g,12.94,.29,4.36,0,-.17,0,0xe4edf6,.085)
  let tex=this.flux=new T.DataTexture(new Uint8Array(256*80),256,80,T.RedFormat)
  tex.magFilter=tex.minFilter=T.LinearFilter
  this.lamps=Array.from({length:60},()=>new T.Vector3(99,99,99))
  this.beadColors=Array.from({length:60},()=>new T.Vector3())
  this.volume.material.uniforms={...view.uniforms,
    flux:{value:tex},lamps:{value:this.lamps},beads:{value:this.beadColors}
  }
  this.volume.material.onBeforeCompile=s=>{
    s.vertexShader='attribute float froth; varying float coverage;'+s.vertexShader.replace('void main(){','void main(){coverage=froth;')
    s.fragmentShader='varying float coverage;uniform sampler2D flux;uniform vec3 lamps[60],beads[60];'+s.fragmentShader
  }
  const floor=shader(`
   vec2 u=vec2(P.x,P.z)*2.;
   vec2 line=abs(fract(u+.5)-.5)/max(fwidth(u),vec2(.0001));
   float grid=smoothstep(1.,.02,min(line.x,line.y));
   c=vec3(.795,.887,.94)-grid*.18;
   c-=.095*(1.-smoothstep(.0,.25,1.75-abs(P.z)));
   if(abs(n.z)>.8){
     vec2 v=fract(P.xy*6.)-.5;
     float dotMask=smoothstep(.112,.053,length(v));
     c=mix(vec3(.33,.442,.567),vec3(.66,.763,.84),smoothstep(0.,1.26,P.y));
     c-=.135*dotMask;
     c+=.15*smoothstep(.078,.03,min(1.25,.37*(P.x-.875))-P.y);
   }
   else{
    float shade=1.;
    for(int i=0;i<60;i++){
      if(lamps[i].y>90.)break;
      float h=max(.0,lamps[i].y-P.y-.24);
      vec2 delta=P.xz-lamps[i].xz-vec2(.13,-.095)*h;
      shade*=1.-.67*exp(-dot(delta,delta)/(.079+h*.08))/(1.+h*3.5);
    }
    vec2 st=P.xz/vec2(12.8,4.)+.5;
    vec2 d=vec2(.0035,.010);
    float k=.25*(texture2D(flux,st+d).r+texture2D(flux,st-d).r+texture2D(flux,st+vec2(d.x,-d.y)).r+texture2D(flux,st+vec2(-d.x,d.y)).r);
    c=(c*.81+vec3(.38,.45,.51)*k)*shade;
   }
   if(n.y>.7&&abs(P.z)>1.73&&mod(P.x+.07,.25)<.015)c*=.59;
  `,{flux:{value:tex},lamps:{value:this.lamps}})
  floor.onBeforeCompile=s=>s.fragmentShader='uniform sampler2D flux;uniform vec3 lamps[60];'+s.fragmentShader
  box(g,12,.06,3.5,0,-.029,0,floor)
  const ramp=box(g,3.6,.13,3.49,2.59,.567,0,floor)
  ramp.rotation.z=Math.atan(.37)
  box(g,1.745,1.25,3.49,5.13,.625,0,floor)
  const triangle=new T.Shape()
  triangle.moveTo(.875,0);triangle.lineTo(4.26,0);triangle.lineTo(4.26,1.225)
  let slope=new T.Mesh(new T.ExtrudeGeometry(triangle,{depth:3.47,bevelEnabled:false}),floor);slope.position.z=-1.735;g.add(slope)
  this.piston=new T.Group();g.add(this.piston)
  let p=this.piston
  box(p,.18,4.97,3.47,-.09,2.485,0,steel,.055)
  box(p,.035,4.8,3.27,.008,2.48,0,silver,.016)
  for(let h of [.15,4.83])box(p,.28,.14,3.54,-.1,h,0,0xff762e,.035)
  this.rods=[]
  for(let z of [-1.12,1.12]){
   box(g,.48,4.42,.47,-6.13,2.19,z,steel,.064)
   for(let y of [1,3.6]){
     const rod=new T.Mesh(new T.CylinderGeometry(.093,.093,3.6,32),shader('c=env(r)+lights(r,.05);'))
     rod.rotation.z=Math.PI/2;rod.position.set(-1.9,y,z);p.add(rod);this.rods.push(rod)
     box(g,.68,.44,.47,-6.25,y,z,silver,.1)
   }
  }
  const glass=new T.MeshPhysicalMaterial({color:0xb2ebff,roughness:.17,transparent:true,opacity:.048,depthWrite:false})
  let edge=new T.MeshStandardMaterial({color:0x6790a6,transparent:true,opacity:.58,depthWrite:false})
  const white=new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.86})
  for(let s of [-1,1]){
    let h=5.68
    box(layer,12.22,h,.07,0,h/2,1.79*s,glass)
    box(layer,.084,h,3.53,s*6.05,h/2,0,glass)
    box(layer,12.21,.056,.082,0,h,s*1.79,edge,.02)
    box(layer,.088,.064,3.62,s*6.05,h,0,edge,.015)
    box(layer,12.2,.019,.012,0,h+.025,s*1.825,white)
    for(let t of [-1,1]){
      box(layer,.078,h,.085,s*6.05,h/2,1.79*t,edge,.023)
      box(layer,.016,h,.012,s*6.086,h/2,1.831*t,white)
      box(layer,.195,.22,.22,s*6.05,.07,1.79*t,steel,.048)
    }
    if(s==1)for(let i=1;i<45;i++)box(layer,i%4?.093:.21,.014,.01,5.85,i*.125,1.836,steel)
  }
  const glint=new T.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:`
   varying vec2 st;
   void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,fragmentShader:`
   varying vec2 st;
   void main(){
     float u=st.x-st.y*.165;
     float stripes=(smoothstep(.028,.001,abs(u-.016))*.14+smoothstep(.005,.001,abs(u-.049))*.21+
       smoothstep(.076,.035,abs(u-.803))*.071+smoothstep(.006,.003,abs(u-.888))*.20);
     gl_FragColor=vec4(1.,1.,1.,stripes+.26*smoothstep(.007,.0,1.-st.y));
   }`})
  let front=new T.Mesh(new T.PlaneGeometry(12.07,5.69),glint)
  front.position.set(0,2.845,1.837);layer.add(front);front.renderOrder=5
  box(layer,12.07,.033,.05,0,.033,1.796,edge)
  box(layer,12.07,.011,.014,0,.058,1.811,white)
  for(let i=0;i<=48;i++){
    box(layer,.012,i%4?.049:.114,.014,-6+.25*i,i%4?.035:.066,1.824,steel)
  }
  this.pool=[]
  for(let z of [-1.65,1.65]){
    box(g,.66,.33,.32,-6.23,.16,z,steel,.055)
    for(let h of [1,3.6]){
      box(g,.72,.33,.57,-6.47,h,z*.684,0x223946,.045)
      box(g,.6,.053,.585,-6.47,h+.058,z*.684,0xf89442,.014)
    }
  }
  for(let j=-4;j<=4;j++)box(p,.04,4.42,.028,.031,2.47,j*.338,0x819bad,.012)
  for(let h of [.3,2.41,4.58])for(let z of [-1.55,1.55]){
    let bolt=new T.Mesh(new T.CylinderGeometry(.069,.069,.06,6),new T.MeshStandardMaterial({color:steel}))
    bolt.rotation.z=Math.PI/2;bolt.position.set(.042,h,z);p.add(bolt)
  }
 }
 caustics(geo){
  const flux=this.flux.image.data
  let light=tmp.subarray(0,flux.length);light.fill(0)
  const {position,normal}=geo.attributes, p=position.array,n=normal.array
  for(let i=0;i<position.count*3;i+=3){
    if(n[i+1]<.22)continue
    let h=p[i+1]-Math.max(0,Math.min(1.25,(p[i]-.875)*.37))
    let x=(p[i]-.26*h*n[i]+.085*h)*20+128,z=(p[i+2]-.26*h*n[i+2])*20+40
    if(z<1||z>78||x<1||x>254)continue
    let k=Math.floor(x)+Math.floor(z)*256
    let u=x%1,v=z%1
    light[k]+=(1-u)*(1-v);light[k+1]+=u*(1-v);light[k+256]+=(1-u)*v;light[k+257]+=u*v
  }
  for(let i=257;i<flux.length-257;i++){
    let t=light[i]*3+light[i-1]+light[i+1]+light[i+256]+light[i-256]
    flux[i]=Math.min(255,38+t*29)
  }
  this.flux.needsUpdate=true
 }
 sync(sim){
  const {volume,drops,view}=this,pts=sim.points
  this.piston.position.x=sim.piston*.125-6
  for(const rod of this.rods){
    const reach=sim.piston/8+.86
    rod.scale.y=reach/3.6;rod.position.x=-.06-reach/2
  }
  if(sim.t!=this.time||sim!==this.sim)volume.geometry.update(pts,this.piston.position.x)
  this.caustics(volume.geometry)
  for(let i=0;i<60;i++){
    const b=sim.balls[i]
    if(b){this.lamps[i].set(b.x,b.y,b.z);this.beadColors[i].set(...colors[b.kind])}
    else this.lamps[i].setScalar(99)
  }
  this.time=sim.t;this.sim=sim
  while(this.pool.length<sim.balls.length){
   const mesh=new T.Mesh(sphereGeo(),shader(beadCode,{pigment:{value:new T.Vector3()}}))
   mesh.scale.setScalar(.255);mesh.castShadow=true;view.tank.add(mesh);this.pool.push(mesh)
  }
  const a=drops.geometry.attributes.position,b=drops.geometry.attributes.data
  let num=0,airCount=0
  const air=this.air.geometry.attributes
  function bubble(x,y,z,d){
    if(airCount>=60000)return
    air.position.setXYZ(airCount,x,y,z)
    air.data.setXY(airCount++,d,2)
  }
  let cloud=sim.bubbles
  for(let i=0;i<sim.balls.length*256;i+=4){
    if(cloud[i+3]<=0)continue
    let size=.026+.056*((i*.574777)%1)**2
    bubble(cloud[i]/8-6,cloud[i+1]/8,cloud[i+2]/8-1.75,size*Math.min(1,cloud[i+3]*6))
  }
  function put(x,y,z,d,k){
    if(num>=60000)return
    a.setXYZ(num,x,y,z);b.setXY(num++,d,k)
  }
  for(let i=0;i<pts.length;i+=4){
    let val=pts[i+3]
    if(val<.055&&val>=0)continue
    const x=pts[i],y=pts[i+1],z=pts[i+2]
    let seed=(i*7.836177)%1
    if(val<0)bubble(x,y,z,.012+.045*seed*Math.sqrt(-val))
    else if(val>=1.5)put(x,y,z,.023+.051*seed,1)
    else if(val>.075&&y>.45)put(x,y+.054,z,.023+.093*seed,Math.min(.98,val*1.48))
  }
  this.pool.forEach((m,i)=>{
    let ball=sim.balls[i];m.visible=!!ball;if(!ball)return
    let {x,y,z,kind,spin,impact}=ball
    m.position.set(x,y,z);m.rotation.z=-spin
    m.material.uniforms.pigment.value.set(...colors[kind])
  })
  air.position.needsUpdate=air.data.needsUpdate=true
  this.air.material.uniforms.scale.value=view.rt.height*1.69
  this.air.geometry.setDrawRange(0,airCount)
  a.needsUpdate=b.needsUpdate=true
  drops.material.uniforms.scale.value=view.rt.height*1.69
  drops.geometry.setDrawRange(0,num)
 }
}
function sphereGeo(){return new T.SphereGeometry(1,44,32)}
