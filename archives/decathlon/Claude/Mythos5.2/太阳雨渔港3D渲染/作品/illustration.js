import * as T from './three.module.js';
// Restrained ink on geometry discontinuities, soft contact shading and an airy painted sky.
export function illustration(renderer){
 const target=new T.WebGLRenderTarget(1,1,{format:T.RGBAFormat,type:T.HalfFloatType,depthBuffer:true});
 target.texture.colorSpace=T.LinearSRGBColorSpace;
 target.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);target.samples=renderer.capabilities.isWebGL2?4:0;
 const sunDirection=new T.Vector3(-17,27,15).normalize(), projectedSun=new T.Vector3();
 let size=new T.Vector2(), quadScene=new T.Scene(),c=new T.OrthographicCamera(-1,1,1,-1,0,1);
 const u={sunPoint:{value:new T.Vector2()},skyDrift:{value:0},colour:{value:target.texture},depthMap:{value:target.depthTexture},texel:{value:new T.Vector2()},resolution:{value:new T.Vector2()},zClip:{value:new T.Vector2()},persp:{value:0},pixelRatio:{value:1},strength:{value:1},cloud:{value:0},time:{value:0}};
 const mat=new T.ShaderMaterial({uniforms:u,depthTest:false,depthWrite:false,vertexShader:`varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}`,
 fragmentShader:`varying vec2 q;uniform vec2 sunPoint;uniform float skyDrift;uniform sampler2D colour,depthMap;uniform vec2 texel,zClip,resolution;uniform float persp,pixelRatio,strength,cloud,time;
 float dep(vec2 uv){float z=texture2D(depthMap,uv).x;return mix(mix(zClip.x,zClip.y,z),zClip.x*zClip.y/(zClip.y-z*(zClip.y-zClip.x)),persp);}
 float linearStep(float a,float b,float x){return clamp((x-a)/(b-a),0.,1.);}
 float h(vec2 co){return fract(sin(dot(co,vec2(12.9898,78.233)))*43758.545);}
 float noise2(vec2 p){vec2 f=fract(p),i=floor(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
 vec3 sky(vec2 uv){
 // A backlit veil on the rainward side frames the warm break in the cloud.
 vec2 delta=uv-sunPoint;
 float sun=exp(-dot(delta*vec2(1.63,1.46),delta*vec2(1.63,1.46))*2.8);
 float height=smoothstep(-.07,.93,uv.y);
 vec3 base=mix(vec3(.648,.789,.796),vec3(.740,.841,.875),height);
 base=mix(base,vec3(1.,.931,.775),sun*.89);
 vec2 air=vec2(uv.x*2.90+skyDrift-time*.0036,uv.y*5.1+.33*uv.x);
 float sheet=.51*noise2(air)+.30*noise2(air*2.08+vec2(4.3,1.2))+.19*noise2(air*4.07);
 float shadowBank=smoothstep(.39,.79,sheet)*height*(1.-.67*sun);
 base=mix(base,vec3(.567,.712,.780),shadowBank*(.26+.18*cloud));
 float rim=smoothstep(.49,.71,sheet)*(1.-smoothstep(.73,.91,sheet))*
           smoothstep(.24,.88,uv.y)*sun;
 base+=vec3(.033,.023,.009)*rim;
 // The last rain cloud has a broken, silver-lit edge. Keep the lower cyclorama clear.
 float across=uv.x*.88+skyDrift*.15-time*.0015;
 float billow=noise2(vec2(across*4.8,1.9))*.048+noise2(vec2(across*10.7,.3))*.015;
 float top=.77+.062*sin(across*5.6+.7)+billow;
 float bank=smoothstep(top-.115,top+.018,uv.y)*(1.-smoothstep(top+.018,top+.115,uv.y));
 float torn=smoothstep(.30,.69,.65*noise2(vec2(across*4.1+1.7,uv.y*5.5))+.35*noise2(air*1.32+.21));
 base=mix(base,vec3(.777,.840,.855),bank*torn*(.34-.12*sun));
 float silver=exp(-pow((uv.y-top+.022)/.025,2.))*torn;
 base=mix(base,mix(vec3(.89,.938,.94),vec3(1.,.939,.777),sun),silver*.37);
 float wisp=exp(-pow((uv.y-top+.082+.012*sin(across*13.0))/.016,2.));
 base+=vec3(.037,.039,.036)*wisp*torn;
 return base-vec3(.026,.017,.008)*cloud;
 }

 vec3 toSRGB(vec3 c){return mix(12.92*c,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));}
 void main(){vec4 smp=texture2D(colour,q);vec3 bg=sky(q);
 float z=dep(q);vec2 stepUV=texel*clamp(pixelRatio,.92,2.45);vec3 rgb=smp.rgb/max(smp.a,.0001);
 float zl=dep(q-vec2(stepUV.x,0.)),zr=dep(q+vec2(stepUV.x,0.)),zb=dep(q-vec2(0.,stepUV.y)),zt=dep(q+vec2(0.,stepUV.y));
 float curvature=max(zl+zr-2.*z,zt+zb-2.*z);
 float turn=smoothstep(.026+z*.0008,.135+z*.004,curvature);
 float absoluteLine=step(z,zClip.y-.1)*turn*strength;
 // Inspect depth differences at neighbouring contact points while discounting planar slope.
 float ao=0.;
 for(int i=0;i<6;i++){float a=float(i)*1.0472+.31;
 vec2 d=vec2(cos(a),sin(a));float z1=dep(q+d*stepUV*2.2);float z2=dep(q+d*stepUV*6.2);
 float depression=z-z2;float d2=max(0.,depression-abs(z-z1)*1.85);
 ao+=smoothstep(.018,.22,d2)*(1.-smoothstep(.35,1.4,depression));}
 rgb*=1.-ao*.030*strength;
 float lum=dot(rgb,vec3(.25,.62,.13));
 rgb=mix(vec3(lum),rgb,1.067);
 // The ink is tinted by the object. This keeps little rigging and pale glass legible.
 rgb=mix(rgb,rgb*vec3(.49,.64,.68)+vec3(.003,.007,.009),absoluteLine*.59);
 // A soft shoulder retains the paint texture in the sunlit whites.
 float peak=max(max(rgb.r,rgb.g),rgb.b);
 if(peak>.79){
  float shoulder=.79+.245*(1.-exp(-max(peak-.79,0.)/.245));
  rgb*=shoulder/peak;
 }
 rgb=toSRGB(max(vec3(0),rgb));
 float shadow=1.-smoothstep(.19,.76,dot(rgb,vec3(.26,.58,.16)));
 rgb+=vec3(-.017,-.003,.013)*shadow;
 float light=smoothstep(.72,.98,dot(rgb,vec3(.26,.58,.16)));rgb+=light*vec3(.007,.002,-.006);
 vec3 fin=mix(bg,rgb,smp.a);
 float grain=h(floor(gl_FragCoord.xy/1.18));fin+=(grain-.5)*.0025*(.28+.72*smp.a);
 gl_FragColor=vec4(floor(clamp(fin,0.,1.)*255.+.5)/255.,1.);
 }`});
 quadScene.add(new T.Mesh(new T.PlaneGeometry(2,2),mat));
 return (scene,cam,t,cloud)=>{
 projectedSun.copy(sunDirection).transformDirection(cam.matrixWorldInverse);
 u.sunPoint.value.set(.5+.88*projectedSun.x,.61+.54*projectedSun.y);
 u.skyDrift.value=cam.matrixWorld.elements[0]*.83+cam.matrixWorld.elements[2]*1.9;
 renderer.getDrawingBufferSize(size);if(target.width!==size.x||target.height!==size.y){target.samples=renderer.capabilities.isWebGL2?(size.x*size.y>4800000?2:4):0;target.setSize(size.x,size.y);}
 u.texel.value.set(1/size.x,1/size.y);u.resolution.value.copy(size);u.zClip.value.set(cam.near,cam.far);
 u.pixelRatio.value=Math.min(2.4,Math.max(.84,size.y/970));u.persp.value=cam.isPerspectiveCamera?1:0;u.time.value=t;u.cloud.value=cloud;
 renderer.setRenderTarget(target);renderer.clear();renderer.render(scene,cam);renderer.setRenderTarget(null);renderer.render(quadScene,c);
 };
}

