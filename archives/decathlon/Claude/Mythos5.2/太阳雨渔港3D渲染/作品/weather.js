import {gullPerches,gullFlightAge,perchedGullAt} from './gullFlight.js';
import {sunshowerField} from './sunshower.js';
import {createGull} from './fauna.js';
import {T,rng,group,mesh,canvasMap} from './model.js';
const random=rng(99327);
function buildGulls(scene){
 const flock=group(scene);flock.name='Black-tailed gulls';
 const birds=[1.08,.92,.82,.91,.75].map((scale,i)=>createGull(flock,scale,i));
 const departures=gullPerches.map(()=>({offset:0,close:false}));
 return(t,state)=>{
  for(let i=0;i<birds.length;i++){
   const gull=birds[i];
   if(i<gullPerches.length){
    const perch=gullPerches[i],live=departures[i];
    let age=gullFlightAge(t,i,state.exporting?0:live.offset);
    if(!state.exporting){
     const close=state.nearAt(perch.x,perch.y,perch.z)>.38;
     // A closer look starts one whole departure. Pulling the camera away
     // afterwards cannot rewind the bird through the air or turn it in place.
     if(close&&!live.close&&age<-.72){live.offset=t+.52-perch.first;age=-.52;}
     live.close=close;
    }
    const f=perchedGullAt(i,age);
    const waterline=i===2?f.rest*(.016*Math.sin(t*1.55)-.115):0;
    gull.p.position.set(f.x,f.y+waterline,f.z);
    gull.p.rotation.set(f.bank,f.heading,f.pitch,'YZX');
    gull.pose(t+i,f.rest,f.flap,age>=-.72&&age<=4?age:null);
   }else{
    const k=i-3,a=t*(.108+.017*i)+i*1.47,rx=6.6-k,rz=4.6+k;
    gull.p.position.set((k?-1:3.3)+Math.cos(a)*rx,5.7+k*.8+.67*Math.sin(a*1.37),(k?-3:-.6)+Math.sin(a)*rz);
    gull.p.rotation.set(.13*Math.sin(a),Math.atan2(-rz*Math.cos(a),-rx*Math.sin(a)),.028*Math.cos(t*.84+i),'YZX');
    gull.pose(t+i,0,.15+.45*Math.max(0,Math.sin(t*.53+i*2)));
   }
  }
 };
}

function fallingRain(scene){
 const geometry=new T.InstancedBufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(12),3));
 geometry.setAttribute('quad',new T.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));
 geometry.setIndex([0,1,2,0,2,3]);
 const drops=rng(423173),count=2660,seeds=new Float32Array(count*4);
 for(let i=0;i<seeds.length;i++)seeds[i]=drops();
 geometry.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4));
 geometry.instanceCount=count;
 const vessels=['第七 海燕丸','汐 路 丸'].map(name=>scene.getObjectByName(name));
 const uniforms={t:{value:0},rain:{value:.65},gust:{value:0},height:{value:800},cloud:{value:.1},
  cabins:{value:[new T.Vector4(),new T.Vector4()]}};
 uniforms.showerTime=uniforms.t;uniforms.showerCloudCover=uniforms.cloud;
 const material=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
  vertexShader:`
   ${sunshowerField}
   attribute vec2 quad;
   attribute vec4 seed;
   uniform float t,rain,gust,height,cloud;
   uniform vec4 cabins[2];
   varying vec2 uvDrop;
   varying float opacity,glint;
   varying vec3 tint;
   bool sheltered(vec3 p){
    vec2 q=abs(p.xz-vec2(-4.12,-7.27));
    if(q.x<3.53&&q.y<2.49&&p.y<5.19)return true;
    q=abs(p.xz-vec2(3.07,-7.45));
    if(q.x<2.89&&q.y<2.27&&p.y<4.25)return true;
    q=abs(p.xz-vec2(6.17,-10.51));
    if(q.x<.94&&q.y<1.11&&p.y<3.04)return true;
    q=abs(p.xz-vec2(-9.55,11.86));
    if(q.x<1.51&&q.y<.54&&p.y<2.55)return true;
    for(int i=0;i<2;i++){
     vec2 delta=p.xz-cabins[i].xy;float angle=cabins[i].z;
     q=vec2(cos(angle)*delta.x-sin(angle)*delta.y,sin(angle)*delta.x+cos(angle)*delta.y);
     if(q.x>(i==0?-.33:-.74)&&q.x<1.23&&abs(q.y)<(i==0?.72:.81)&&p.y<(i==0?2.02:1.94)+cabins[i].w)return true;
    }
    return false;
   }
   void main(){
    uvDrop=quad;
    float size=seed.w,group=fract(seed.w*17.17+seed.x*31.73+seed.y*5.39);
    float phase=fract(seed.z-t*(.44+.17*size));
    float altitude=.04+phase*9.35;
    float tiltX=.235+.095*sin(seed.y*9.+t*.47)+.33*gust;
    float tiltZ=.035+.068*cos(seed.x*10.-t*.40)+.09*gust;
    vec3 p=vec3(mod(seed.x*26.+tiltX*altitude,26.)-13.,altitude,mod(seed.y*26.+tiltZ*altitude,26.)-13.);
    vec4 centre=viewMatrix*vec4(p,1.);
    float perspective=step(.5,-projectionMatrix[2][3]);
    float pixel=2.*mix(1.,max(.01,-centre.z),perspective)/(height*projectionMatrix[1][1]);
    vec3 slant=mat3(viewMatrix)*normalize(vec3(tiltX,1.,tiltZ));
    float proj=max(.01,length(slant.xy));
    vec2 across=vec2(slant.y,-slant.x)/proj;
    float caught=clamp(showerAperture(showerGround(p)),0.,1.);
    float ribbon=(.235+.31*size+.075*group)*(1.+.29*caught);
    ribbon=min(ribbon,(41.+28.*size)*pixel/proj);
    float worldWidth=mix(.0032,.011,size);
    float width=clamp(worldWidth/pixel,.65+.56*size,1.05+.65*size)*pixel;
    centre.xyz+=slant*(quad.y-.5)*ribbon;
    centre.xy+=across*(quad.x-.5)*width*mix(1.,.50,quad.y);
    float rainPatch=.5+.5*sin(p.x*.35+p.z*.22-t*.21+sin(p.z*.49+t*.15));
    float clear=1.-cloud*.73;
    float randomLight=fract(27.71*seed.x+13.37*seed.z+11.91*size);
    glint=clamp(.87*smoothstep(.39,.89,randomLight+.20*rainPatch)+caught*.75,0.,1.)*clear;
    tint=mix(vec3(.26,.46,.52),vec3(.71,.87,.86),randomLight*.68);
    tint=mix(tint,mix(vec3(1.02,.88,.57),vec3(1.31,1.09,.77),size),glint);
    tint+=vec3(.40,.195,.013)*caught*clear;
    float strength=(.29+.32*size+.26*glint+.26*caught*clear)*(.81+.19*sin(seed.x*29.+t*1.14));
    float threshold=.14+.79*rain+.075*(rainPatch-.5);
    opacity=strength*(1.-smoothstep(threshold-.09,threshold+.02,group));
    opacity*=smoothstep(.005,.054,phase)*(1.-smoothstep(.84,1.,phase));
    opacity*=smoothstep(0.,1.12,13.-max(abs(p.x),abs(p.z)));
    opacity*=mix(1.,smoothstep(.42,1.55,-centre.z),perspective);
    opacity*=smoothstep(.12,.48,proj);
    if(sheltered(p))opacity=0.;
    gl_Position=projectionMatrix*centre;
   }`,
  fragmentShader:`
   varying vec2 uvDrop;varying float opacity,glint;varying vec3 tint;
   void main(){
    float across=1.-abs(uvDrop.x*2.-1.);
    float taper=smoothstep(0.,.09,uvDrop.y)*(1.-smoothstep(.38,1.,uvDrop.y));
    float body=smoothstep(.01,.75,across)*taper;
    float core=exp(-13.*abs(uvDrop.y-.23))*glint;
    float alpha=opacity*body;
    if(alpha<.003)discard;
    gl_FragColor=vec4(tint+vec3(.22,.20,.11)*core,alpha);
    #include <colorspace_fragment>
   }`
 });
 const rain=mesh(scene,geometry,material);
 rain.name='Rain falling through sunlight';rain.frustumCulled=false;rain.receiveShadow=false;rain.renderOrder=8;
 rain.raycast=()=>{};
 return(t,state)=>{
  for(let i=0;i<vessels.length;i++){
   const boat=vessels[i];
   if(boat)uniforms.cabins.value[i].set(boat.position.x,boat.position.z,boat.rotation.y,boat.position.y);
  }
  uniforms.t.value=t;uniforms.rain.value=state.rain;uniforms.gust.value=state.wind(0,2);
  uniforms.cloud.value=state.cloud(1,-2);uniforms.height.value=Math.max(innerHeight,1);
 };
}


function harborRainbow(scene){
 // The centreline follows the receding water curtain at the mouth of the harbour.
 const arc=group(scene,6.7,.10,-11.7);
 arc.name='Rainbow over the outer harbour';arc.rotation.y=.35;
 const vertices=[],indices=[],uv=[];
 const radius=6.85,thickness=1.06,segments=120;
 for(let i=0;i<=segments;i++){
  const u=i/segments,angle=.055+u*(Math.PI-.110);
  for(let v=0;v<=1;v++){
   const r=radius+(.5-v)*thickness;
   vertices.push(Math.cos(angle)*r,Math.sin(angle)*r,0);
   uv.push(u,v);
  }
  if(i){const s=i*2;indices.push(s-2,s-1,s,s,s-1,s+1);}
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);
 const strength={value:0};
 const material=new T.ShaderMaterial({uniforms:{strength},transparent:true,side:T.DoubleSide,depthWrite:false,
  vertexShader:`varying vec2 arcUV;varying float angleToCurtain;
   void main(){arcUV=uv;vec4 world=modelMatrix*vec4(position,1.);
    vec3 normal=normalize(mat3(modelMatrix)*vec3(0.,0.,1.));
    angleToCurtain=abs(dot(normal,normalize(cameraPosition-world.xyz)));
    gl_Position=projectionMatrix*viewMatrix*world;
   }`,
  fragmentShader:`varying vec2 arcUV;varying float angleToCurtain;uniform float strength;
   vec3 spectrum(float q){
    vec3 c=mix(vec3(1.0,.145,.095),vec3(1.0,.505,.095),smoothstep(.08,.28,q));
    c=mix(c,vec3(.98,.87,.15),smoothstep(.24,.42,q));
    c=mix(c,vec3(.27,.77,.38),smoothstep(.37,.55,q));
    c=mix(c,vec3(.18,.65,.82),smoothstep(.51,.70,q));
    c=mix(c,vec3(.32,.36,.79),smoothstep(.66,.82,q));
    return mix(c,vec3(.66,.36,.76),smoothstep(.78,.95,q));
   }
   void main(){
    float u=arcUV.x,q=arcUV.y;
    float crossBand=(q-.48)/.34;
    float profile=exp(-crossBand*crossBand)*smoothstep(0.,.17,q)*(1.-smoothstep(.74,1.,q));
    float ends=smoothstep(.035,.225,u)*(1.-smoothstep(.73,.94,u));
    // Deeper pockets in the shower curtain veil the dispersed colours together.
    float drift=u+.015*(q-.5);
    float rightWisp=(drift-.255)/.115,leftWisp=(drift-.665)/.089;
    float veil=.90-.27*exp(-rightWisp*rightWisp)-.55*exp(-leftWisp*leftWisp);
    veil+=.042*sin(25.*u-1.9)+.022*sin(39.*u+.3);
    float a=strength*mix(.74,.53,strength)*profile*ends*veil*smoothstep(.14,.65,angleToCurtain);
    if(a<.001)discard;
    vec3 spread=.50*spectrum(q)+.25*spectrum(q-.095)+.25*spectrum(q+.095);
    vec3 colour=mix(spread,vec3(.78,.87,.85),.135);
    gl_FragColor=vec4(colour,a);
    #include <colorspace_fragment>
   }`
 });
 material.forceSinglePass=true;
 const band=mesh(arc,g,material);band.renderOrder=6;band.castShadow=false;band.receiveShadow=false;band.raycast=()=>{};
 return(level)=>{strength.value=level;arc.visible=level>.002;};
}

export function buildWeather(scene){
 const rain=fallingRain(scene),rainbow=harborRainbow(scene);

 const fogMap=canvasMap(256,100,(g,w,h)=>{g.clearRect(0,0,w,h);for(let i=0;i<12;i++){let x=28+i*17+random()*13,y=48+random()*10,rad=23+random()*8,cloud=g.createRadialGradient(x,y,0,x,y,rad);cloud.addColorStop(0,'rgba(241,243,215,.55)');cloud.addColorStop(1,'rgba(235,245,232,0)');g.fillStyle=cloud;g.fillRect(x-rad,y-rad,rad*2,rad*2);}});
 const fogs=[];for(let i=0;i<4;i++){let sp=new T.Sprite(new T.SpriteMaterial({map:fogMap,transparent:true,depthWrite:false,opacity:.19}));scene.add(sp);sp.position.set(10+i*.43,.45+i*.11,-8-i*.97);sp.scale.set(3.9+i*.39,.86+i*.08,1);fogs.push(sp);}
 const gulls=buildGulls(scene);
 return(t,state)=>{
  rain(t,state);rainbow(state.rainbow);gulls(t,state);
  fogs.forEach((f,i)=>{
   f.position.x=10+i*.43+.32*Math.sin(t*.14+i*.71);
   f.position.y=.46+i*.105+.047*Math.cos(t*.22+i);
  });
 };
}
