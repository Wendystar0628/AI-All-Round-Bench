import {T,rng,mesh} from './model.js';
const random=rng(523161);
// Fleeting, tapering brush strokes occur in small families on the sun-facing side of each ripple.
export function buildGlitter(scene){
 const geom=new T.InstancedBufferGeometry(),v=[],uv=[],idx=[],data=[],form=[];
 const count=8;for(let i=0;i<=count;i++){const u=i/count;v.push(u,0,-1,u,0,1);uv.push(u,0,u,1);if(i){let k=i*2;idx.push(k-2,k,k-1,k-1,k,k+1);}}
 geom.setAttribute('position',new T.Float32BufferAttribute(v,3));geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geom.setIndex(idx);
 function lay(x,z,length,w,phase,pal){if(x<-6.87||x>12.87||z>12.88||z< -12.85||(z< -4.0&&x<7.10))return;
 data.push(x,z,length,w);form.push(phase,random(),pal,random());}
 for(let i=0;i<90;i++){
 let x=random()*18.9-6.25,z=random()*16.34-3.63,phase=random()*7.4,pal=random();
 let spread=2+Math.floor(random()*4);for(let j=0;j<spread;j++)lay(x+(random()-.5)*1.73,z+(random()-.5)*.65,.10+random()*.61,.006+random()*.018,phase+j*.42,pal);
 }
 // Narrow groups of glints directly under the moving opening in the rain.
 for(let i=0;i<19;i++){
  const z=-3.67+random()*6.52,x=3.15+.55*(z+3.2)+(random()-.5)*2.20,phase=random()*6.7;
  for(let j=0;j<3;j++)lay(x+(random()-.5)*.80,z+(random()-.5)*.35,.16+random()*.47,.009+random()*.021,phase+.23*j,.99);
 }
 for(let i=0;i<39;i++)lay(7.15+random()*5.7,-12.63+random()*8.4,.12+random()*.41,.009+random()*.010,random()*8,random());
 geom.setAttribute('at',new T.InstancedBufferAttribute(new Float32Array(data),4));geom.setAttribute('form',new T.InstancedBufferAttribute(new Float32Array(form),4));geom.instanceCount=data.length/4;
 const u={t:{value:0},cloud:{value:0},px:{value:.019}};
 const m=new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,side:T.DoubleSide,
 vertexShader:`uniform float t,cloud,px;attribute vec4 at,form;varying float a;varying vec3 c;
 float wave(vec2 p){return .023*sin(p.y*1.48+p.x*.29+t*.86)+.012*sin(p.x*2.13-p.y*.65-t*.79)+.005*sin(p.y*4.3+p.x*1.2+t*1.26);}
 void main(){
  float lifetime=(t*(.85+form.y*.41)+form.x);float throb=pow(.5+.5*sin(lifetime),2.3);
  float blink=smoothstep(-.20,.88,cos(lifetime*.77+form.w*8.));
  float u=uv.x;float path=max(exp(-pow((at.x+.36*at.y-1.36)*.511,2.)-pow((at.y+.20)*.159,2.)),exp(-pow((at.x-3.15-.55*(at.y+3.2))*.68,2.)-pow((at.y+1.9)*.23,2.)));
  float len=at.z*(.49+.53*throb);float width=max(at.w*(.40+.60*throb),min(px*.38,.018));
  float xf=(u-.5)*len;float zf=xf*(.01+.33*(form.w-.5))+.042*at.z*sin(u*4.9+form.y*7.)+position.z*sin(u*3.14159)*width;
  vec2 p=at.xy+vec2(xf+.042*sin(lifetime*.47+form.y),zf+.04*sin(lifetime+form.x));
  a=(.21+.75*path)*throb*(.20+.80*blink)*(1.-cloud*.45);
  c=mix(vec3(.58,.85,.88),vec3(1.29,1.012,.487),path*(.66+.34*form.z));
  gl_Position=projectionMatrix*viewMatrix*vec4(p.x,wave(p)+.016,p.y,1.);
 }`,fragmentShader:`varying float a;varying vec3 c;void main(){gl_FragColor=vec4(c,a);
 #include <colorspace_fragment>
 }`});
 const o=mesh(scene,geom,m);o.castShadow=false;o.frustumCulled=false;o.renderOrder=5;
 return(t,s,pixel)=>{u.t.value=t;u.cloud.value=s.cloud(3.6,5.4);u.px.value=pixel;};
}

