(function(global){
'use strict';
const VERT=`#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
uniform mat4 uModel;
uniform mat4 uVP;
uniform mat4 uLightVP;
out vec3 vWorld;
out vec3 vNormal;
out vec4 vShadow;
void main(){vec4 w=uModel*vec4(aPos,1.0);vWorld=w.xyz;vNormal=normalize(mat3(transpose(inverse(uModel)))*aNormal);vShadow=uLightVP*w;gl_Position=uVP*w;}`;
const FRAG=`#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNormal;
in vec4 vShadow;
uniform vec3 uColor;
uniform vec3 uCamera;
uniform vec3 uFogColor;
uniform float uEmissive;
uniform float uAlpha;
uniform float uTime;
uniform bool uUseShadow;
uniform sampler2D uShadowMap;
out vec4 outColor;
float shadowFactor(vec3 n,vec3 l){
 if(!uUseShadow)return 1.0;
 vec3 p=vShadow.xyz/vShadow.w*.5+.5;
 if(p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0||p.z>1.0)return 1.0;
 float bias=max(.0018*(1.0-dot(n,l)),.0007);
 float sum=0.0;
 vec2 texel=1.0/vec2(textureSize(uShadowMap,0));
 for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){float d=texture(uShadowMap,p.xy+vec2(float(x),float(y))*texel).r;sum+=p.z-bias>d?.42:1.0;}
 return sum/9.0;
}
void main(){
 vec3 n=normalize(vNormal);vec3 l=normalize(vec3(-.45,.82,.35));vec3 v=normalize(uCamera-vWorld);
 float diff=max(dot(n,l),0.0);float sh=shadowFactor(n,l);
 float hemi=n.y*.5+.5;
 vec3 light=vec3(.30,.39,.51)+vec3(.70,.77,.84)*diff*sh+vec3(.08,.13,.18)*hemi;
 float spec=pow(max(dot(reflect(-l,n),v),0.0),28.0)*.24*sh;
 float rim=pow(1.0-max(dot(n,v),0.0),3.0)*.16;
 vec3 col=uColor*(light+rim)+vec3(spec)+uColor*uEmissive;
 float dist=length(uCamera-vWorld);float fog=smoothstep(25.0,58.0,dist);
 col=mix(col,uFogColor,fog*.82);
 outColor=vec4(col,uAlpha);
}`;
const SHADOW_VERT=`#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uModel;
uniform mat4 uLightVP;
void main(){gl_Position=uLightVP*uModel*vec4(aPos,1.0);}`;
const SHADOW_FRAG=`#version 300 es
precision highp float;
void main(){}`;
function compile(gl,type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;}
function program(gl,vs,fs){const p=gl.createProgram();gl.attachShader(p,compile(gl,gl.VERTEX_SHADER,vs));gl.attachShader(p,compile(gl,gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));return p;}
class Renderer{
 constructor(canvas){
  this.canvas=canvas;this.gl=canvas.getContext('webgl2',{antialias:true,alpha:true,powerPreference:'high-performance'});
  if(!this.gl)throw new Error('WebGL2 unavailable');
  const gl=this.gl;this.prog=program(gl,VERT,FRAG);this.shadowProg=program(gl,SHADOW_VERT,SHADOW_FRAG);
  this.loc={};for(const n of ['uModel','uVP','uLightVP','uColor','uCamera','uFogColor','uEmissive','uAlpha','uTime','uUseShadow','uShadowMap'])this.loc[n]=gl.getUniformLocation(this.prog,n);
  this.sloc={model:gl.getUniformLocation(this.shadowProg,'uModel'),light:gl.getUniformLocation(this.shadowProg,'uLightVP')};
  this.meshes={cube:this.makeCube(),cylinder:this.makeCylinder(18,1,1),cone:this.makeCylinder(18,0,1),sphere:this.makeSphere(14,10),torus:this.makeTorus(28,8),octa:this.makeOcta()};
  this.camera={target:[0,.2,0],yaw:.56,pitch:.7,distance:27,fov:.72};
  this.defaultCamera={target:[0,.2,0],yaw:.56,pitch:.7,distance:27,fov:.72};
  this.objects=[];this.time=0;this.quality=true;this.fog=[.025,.065,.115];this.group=M4.identity();this.alphaMul=1;
  this.setupShadow();this.resize();window.addEventListener('resize',()=>this.resize());
 }
 resize(){const dpr=Math.min(window.devicePixelRatio||1,1.75);const w=Math.floor(this.canvas.clientWidth*dpr),h=Math.floor(this.canvas.clientHeight*dpr);if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;}this.gl.viewport(0,0,w,h);this.updateMatrices();}
 setupShadow(){const gl=this.gl;this.shadowSize=2048;this.shadowTex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.shadowTex);gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,this.shadowSize,this.shadowSize,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);this.shadowFbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.shadowFbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,this.shadowTex,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);gl.bindFramebuffer(gl.FRAMEBUFFER,null);this.lightVP=M4.multiply(M4.ortho(-17,17,-14,14,1,55),M4.lookAt([-12,23,14],[0,0,0],[0,1,0]));}
 makeMesh(positions,normals,indices){const gl=this.gl,vao=gl.createVertexArray();gl.bindVertexArray(vao);const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);const data=new Float32Array(positions.length*6);for(let i=0;i<positions.length/3;i++){data[i*6]=positions[i*3];data[i*6+1]=positions[i*3+1];data[i*6+2]=positions[i*3+2];data[i*6+3]=normals[i*3];data[i*6+4]=normals[i*3+1];data[i*6+5]=normals[i*3+2];}gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,24,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,24,12);const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);gl.bindVertexArray(null);return{vao,count:indices.length};}
 makeCube(){const p=[],n=[],idx=[];const faces=[[[1,0,0],[[.5,-.5,-.5],[.5,.5,-.5],[.5,.5,.5],[.5,-.5,.5]]],[[-1,0,0],[[-.5,-.5,.5],[-.5,.5,.5],[-.5,.5,-.5],[-.5,-.5,-.5]]],[[0,1,0],[[-.5,.5,-.5],[-.5,.5,.5],[.5,.5,.5],[.5,.5,-.5]]],[[0,-1,0],[[-.5,-.5,.5],[-.5,-.5,-.5],[.5,-.5,-.5],[.5,-.5,.5]]],[[0,0,1],[[-.5,-.5,.5],[.5,-.5,.5],[.5,.5,.5],[-.5,.5,.5]]],[[0,0,-1],[[.5,-.5,-.5],[-.5,-.5,-.5],[-.5,.5,-.5],[.5,.5,-.5]]]];for(const [nor,vs]of faces){const b=p.length/3;for(const v of vs){p.push(...v);n.push(...nor);}idx.push(b,b+1,b+2,b,b+2,b+3);}return this.makeMesh(p,n,idx);}
 makeCylinder(seg,rt,rb){const p=[],n=[],idx=[];for(let i=0;i<=seg;i++){const a=i/seg*Math.PI*2,x=Math.cos(a),z=Math.sin(a);p.push(x*rb,-.5,z*rb);n.push(x,0,z);p.push(x*rt,.5,z*rt);n.push(x,0,z);}for(let i=0;i<seg;i++){let b=i*2;idx.push(b,b+2,b+1,b+1,b+2,b+3);}for(const side of[-1,1]){const r=side===1?rt:rb,y=side*.5,b=p.length/3;p.push(0,y,0);n.push(0,side,0);for(let i=0;i<=seg;i++){const a=i/seg*Math.PI*2;p.push(Math.cos(a)*r,y,Math.sin(a)*r);n.push(0,side,0);}for(let i=0;i<seg;i++){if(side===1)idx.push(b,b+2+i,b+1+i);else idx.push(b,b+1+i,b+2+i);}}return this.makeMesh(p,n,idx);}
 makeSphere(seg,rings){const p=[],n=[],idx=[];for(let y=0;y<=rings;y++){const v=y/rings,phi=v*Math.PI;for(let x=0;x<=seg;x++){const u=x/seg,theta=u*Math.PI*2;const px=Math.sin(phi)*Math.cos(theta),py=Math.cos(phi),pz=Math.sin(phi)*Math.sin(theta);p.push(px*.5,py*.5,pz*.5);n.push(px,py,pz);}}for(let y=0;y<rings;y++)for(let x=0;x<seg;x++){const a=y*(seg+1)+x,b=a+seg+1;idx.push(a,b,a+1,a+1,b,b+1);}return this.makeMesh(p,n,idx);}
 makeTorus(seg,tube){const p=[],n=[],idx=[];for(let i=0;i<=seg;i++){const u=i/seg*Math.PI*2,cu=Math.cos(u),su=Math.sin(u);for(let j=0;j<=tube;j++){const v=j/tube*Math.PI*2,cv=Math.cos(v),sv=Math.sin(v);p.push((1+.16*cv)*cu*.5,.16*sv*.5,(1+.16*cv)*su*.5);n.push(cv*cu,sv,cv*su);}}for(let i=0;i<seg;i++)for(let j=0;j<tube;j++){const a=i*(tube+1)+j,b=a+tube+1;idx.push(a,b,a+1,a+1,b,b+1);}return this.makeMesh(p,n,idx);}
 makeOcta(){const base=[[0,.65,0],[.5,0,0],[0,0,.5],[-.5,0,0],[0,0,-.5],[0,-.5,0]],fs=[[0,1,2],[0,2,3],[0,3,4],[0,4,1],[5,2,1],[5,3,2],[5,4,3],[5,1,4]],p=[],n=[],idx=[];for(const f of fs){const a=base[f[0]],b=base[f[1]],c=base[f[2]],no=V.normalize(V.cross(V.sub(b,a),V.sub(c,a))),b0=p.length/3;for(const i of f){p.push(...base[i]);n.push(...no);}idx.push(b0,b0+1,b0+2);}return this.makeMesh(p,n,idx);}
 setGroup(pos,scale=1,alpha=1){const s=Array.isArray(scale)?scale:[scale,scale,scale];this.group=M4.multiply(M4.translation(pos[0],pos[1],pos[2]),M4.multiply(M4.scaling(s[0],s[1],s[2]),M4.translation(-pos[0],-pos[1],-pos[2])));this.alphaMul=alpha;}
 clearGroup(){this.group=M4.identity();this.alphaMul=1;}
 resetCamera(){Object.assign(this.camera,this.defaultCamera);this.updateMatrices();}
 setDefault(target=[0,.2,0],distance=27,yaw=.56,pitch=.7){this.defaultCamera={target:[...target],distance,yaw,pitch,fov:.72};}
 orbit(dx,dy){this.camera.yaw-=dx*.006;this.camera.pitch=clamp(this.camera.pitch+dy*.005,.28,1.28);this.updateMatrices();}
 pan(dx,dy){const c=this.camera,s=this.camera.distance*.0017;const right=[Math.cos(c.yaw),0,-Math.sin(c.yaw)],forward=[Math.sin(c.yaw),0,Math.cos(c.yaw)];for(let i=0;i<3;i++)this.camera.target[i]+=(-right[i]*dx+forward[i]*dy)*s;this.updateMatrices();}
 zoom(delta){this.camera.distance=clamp(this.camera.distance*Math.exp(delta*.001),10,45);this.updateMatrices();}
 focus(target,distance=18,yaw=.56,pitch=.68){this.camera.target=[...target];this.camera.distance=distance;this.camera.yaw=yaw;this.camera.pitch=pitch;this.updateMatrices();}
 updateMatrices(){const c=this.camera;const eye=[c.target[0]+Math.sin(c.yaw)*Math.cos(c.pitch)*c.distance,c.target[1]+Math.sin(c.pitch)*c.distance,c.target[2]+Math.cos(c.yaw)*Math.cos(c.pitch)*c.distance];this.eye=eye;this.view=M4.lookAt(eye,c.target,[0,1,0]);this.proj=M4.perspective(c.fov,this.canvas.width/this.canvas.height,.1,100);this.vp=M4.multiply(this.proj,this.view);this.invVP=M4.invert(this.vp);}
 project(p){const q=M4.transform(this.vp,[p[0],p[1],p[2],1]);if(q[3]<=0)return null;return{x:(q[0]/q[3]*.5+.5)*this.canvas.clientWidth,y:(-q[1]/q[3]*.5+.5)*this.canvas.clientHeight,visible:q[2]/q[3]<1};}
 screenToGround(x,y,planeY=.55){const rect=this.canvas.getBoundingClientRect(),nx=(x-rect.left)/rect.width*2-1,ny=1-(y-rect.top)/rect.height*2;let a=M4.transform(this.invVP,[nx,ny,-1,1]),b=M4.transform(this.invVP,[nx,ny,1,1]);a=[a[0]/a[3],a[1]/a[3],a[2]/a[3]];b=[b[0]/b[3],b[1]/b[3],b[2]/b[3]];const d=V.sub(b,a);if(Math.abs(d[1])<1e-5)return null;const t=(planeY-a[1])/d[1];return[a[0]+d[0]*t,planeY,a[2]+d[2]*t];}
 begin(time){this.time=time;this.objects=[];this.clearGroup();this.updateMatrices();const gl=this.gl;gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.canvas.width,this.canvas.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);}
 add(mesh,pos,scale,color,opts={}){this.objects.push({mesh:mesh||'cube',pos,scale:scale||[1,1,1],rot:opts.rot||[0,0,0],color:Array.isArray(color)?color:hexRgb(color),emissive:opts.emissive||0,alpha:(opts.alpha===undefined?1:opts.alpha)*this.alphaMul,shadow:opts.shadow!==false,additive:!!opts.additive});}
 box(pos,scale,color,opts){this.add('cube',pos,scale,color,opts);}
 cyl(pos,scale,color,opts){this.add('cylinder',pos,scale,color,opts);}
 sphere(pos,scale,color,opts){this.add('sphere',pos,scale,color,opts);}
 torus(pos,scale,color,opts){this.add('torus',pos,scale,color,opts);}
 cone(pos,scale,color,opts){this.add('cone',pos,scale,color,opts);}
 octa(pos,scale,color,opts){this.add('octa',pos,scale,color,opts);}
 segment(a,b,width,color,opts={}){const d=V.sub(b,a),len=Math.hypot(d[0],d[2]);if(len<.001)return;const mid=V.lerp(a,b,.5);this.box(mid,[len,opts.height||width,width],color,{...opts,rot:[0,Math.atan2(-d[2],d[0]),0]});}
 end(){const gl=this.gl;if(this.quality)this.renderShadow();gl.useProgram(this.prog);gl.uniformMatrix4fv(this.loc.uVP,false,this.vp);gl.uniformMatrix4fv(this.loc.uLightVP,false,this.lightVP);gl.uniform3fv(this.loc.uCamera,this.eye);gl.uniform3fv(this.loc.uFogColor,this.fog);gl.uniform1f(this.loc.uTime,this.time);gl.uniform1i(this.loc.uUseShadow,this.quality?1:0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.shadowTex);gl.uniform1i(this.loc.uShadowMap,0);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.disable(gl.CULL_FACE);const opaque=this.objects.filter(o=>o.alpha>=.999),trans=this.objects.filter(o=>o.alpha<.999).sort((a,b)=>V.distance(b.pos,this.eye)-V.distance(a.pos,this.eye));this.drawObjects(opaque,false);gl.enable(gl.BLEND);gl.depthMask(false);this.drawObjects(trans,true);gl.depthMask(true);gl.disable(gl.BLEND);}
 drawObjects(list,blend){const gl=this.gl;for(const o of list){const m=this.meshes[o.mesh];if(!m)continue;if(blend){if(o.additive)gl.blendFunc(gl.SRC_ALPHA,gl.ONE);else gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);}const model=M4.multiply(this.group,M4.compose(o.pos,o.rot,o.scale));gl.uniformMatrix4fv(this.loc.uModel,false,model);gl.uniform3fv(this.loc.uColor,o.color);gl.uniform1f(this.loc.uEmissive,o.emissive);gl.uniform1f(this.loc.uAlpha,o.alpha);gl.bindVertexArray(m.vao);gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_SHORT,0);}}
 renderShadow(){const gl=this.gl;gl.bindFramebuffer(gl.FRAMEBUFFER,this.shadowFbo);gl.viewport(0,0,this.shadowSize,this.shadowSize);gl.clear(gl.DEPTH_BUFFER_BIT);gl.useProgram(this.shadowProg);gl.uniformMatrix4fv(this.sloc.light,false,this.lightVP);gl.enable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.2,2.0);for(const o of this.objects){if(!o.shadow||o.alpha<.7||o.emissive>1.2)continue;const m=this.meshes[o.mesh];gl.uniformMatrix4fv(this.sloc.model,false,M4.multiply(this.group,M4.compose(o.pos,o.rot,o.scale)));gl.bindVertexArray(m.vao);gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_SHORT,0);}gl.disable(gl.POLYGON_OFFSET_FILL);gl.bindFramebuffer(gl.FRAMEBUFFER,null);}
 setQuality(q){this.quality=q;}
}
global.Renderer=Renderer;
})(window);
