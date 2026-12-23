// WebGL2 合成器：天空与云海（体积云在启动时预渲染成长条）→ 元素特效 → UI 图层 → 后期
import { FX_SHADERS } from './fxshaders.js';

const VS = `#version 300 es
layout(location=0) in vec2 p; out vec2 v;
void main(){ v=p*.5+.5; gl_Position=vec4(p,0.,1.); }`;

const HASH = `
float h11(float n){ return fract(sin(n*127.1)*43758.5453); }
vec3 h33(vec3 p){ p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6))); return fract(sin(p)*43758.5453123); }
`;

// 128³ 可平铺噪声：r = 柔和起伏，g/b/a = 三个频率的胞状凸起（云的菜花边）
const NOISE_FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform float uZ;
${HASH}
float worley(vec3 p,float f){ p*=f; vec3 i=floor(p),q=fract(p); float d=1.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 g=vec3(x,y,z); vec3 c=mod(i+g,f); vec3 r=g+h33(c)-q; d=min(d,dot(r,r)); } return 1.-sqrt(d); }
float grad(vec3 i,vec3 q,vec3 g,float f){ return dot(normalize(h33(mod(i+g,f)+7.7)*2.-1.),q-g); }
float perlin(vec3 p,float f){ p*=f; vec3 i=floor(p),q=fract(p),u=q*q*q*(q*(q*6.-15.)+10.);
 float a=mix(mix(mix(grad(i,q,vec3(0,0,0),f),grad(i,q,vec3(1,0,0),f),u.x),mix(grad(i,q,vec3(0,1,0),f),grad(i,q,vec3(1,1,0),f),u.x),u.y),
 mix(mix(grad(i,q,vec3(0,0,1),f),grad(i,q,vec3(1,0,1),f),u.x),mix(grad(i,q,vec3(0,1,1),f),grad(i,q,vec3(1,1,1),f),u.x),u.y),u.z); return a; }
void main(){ vec3 p=vec3(v,uZ); float n=perlin(p,4.)*.55+perlin(p,8.)*.28+perlin(p,16.)*.14; o=vec4(clamp(n*.9+.5,0.,1.),worley(p,5.),worley(p,11.),worley(p,23.)); }`;

const CLOUD_FS = `#version 300 es
precision highp float; precision highp sampler3D; in vec2 v; out vec4 o;
uniform sampler3D uN; uniform vec4 uS; // seed, base, amp, puff
const float LX=4.;
float dens(vec3 p){
  vec3 c=vec3(p.x*.25,uS.x,p.z*.5+uS.x*1.3);
  float n=textureLod(uN,c,0.).r*.62+textureLod(uN,vec3(p.x*.75+.37,uS.x*2.1,p.z*.75),0.).r*.38;
  float h=uS.y+uS.z*smoothstep(.36,.68,n);
  h=mix(-.30,h,pow(smoothstep(-.12,.72,p.z),.62));          // 正面向观者倾斜，露出受光的云坡
  vec4 w=textureLod(uN,p*vec3(.5,.5,.5)+uS.x,0.);
  vec4 w2=textureLod(uN,p*1.25+uS.x*3.1,0.);
  vec4 w3=textureLod(uN,p*vec3(2.75,2.7,2.7)+uS.x*1.7,0.);
  float puff=w.g*.48+w.b*.22+w2.g*.15+w2.b*.09+w3.b*.07-.004;
  float d=(h-p.y)*.92+(puff-.52)*uS.w;
  return d;
}
float light(vec3 p,vec3 l,float k){ float s=0.,t=.018; for(int i=0;i<7;i++){ s+=clamp(dens(p+l*t)*7.,0.,1.)*t*.55; t*=1.58; } return exp(-s*k); }
void main(){
  vec3 p=vec3(v.x*LX,v.y*1.18-.06,-.15); const int N=72; float dz=1.5/float(N);
  p.z+=dz*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  float T=1.; vec3 L=vec3(0.);
  vec3 l1=normalize(vec3(.80,.62,-.18)), l2=normalize(vec3(.30,.34,.89)), l3=normalize(vec3(-.1,-.95,-.3));
  for(int i=0;i<N;i++){
    float d=clamp(dens(p)*9.,0.,1.);
    if(d>.004){
      float a=1.-exp(-d*dz*46.);
      float pw=1.-exp(-d*3.2);
      vec3 s=vec3(light(p,l1,21.)*mix(.70,1.,pw), light(p,l2,20.), light(p,l3,13.));
      L+=T*a*s; T*=1.-a; if(T<.01)break;
    }
    p.z+=dz;
  }
  float A=1.-T; o=vec4(A>0.?L/A:vec3(0.),A);
}`;

const SKY_FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o;
uniform sampler2D uC0,uC1,uC2; uniform float uT,uAsp;
uniform vec3 uTop,uMid,uHor,uGlow,uLit,uShd,uRim,uUnd;
uniform vec4 uSun;   // x,y,半径,强度
uniform vec4 uK;     // 主光, 逆光, 下光, 星星
uniform vec4 uM;     // 云量抬升, 地平线高, 流速, 霾
uniform vec4 uCam;   // 平移 x,y  缩放  云透明度
float h21(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
vec4 layer(sampler2D s,vec2 q,float sc,float base,float off){
  vec2 u=vec2(q.x/(sc*4.)+off,(q.y-base)/sc);
  if(u.y>1.||u.y<-1.)return vec4(0.);
  vec4 c=textureLod(s,vec2(u.x,clamp(u.y,.004,.996)),max(0.,log2(1024.*dFdy(u.y))));
  if(u.y<0.)c.a=1.;
  return c;
}
void main(){
  vec2 q=vec2(v.x*uAsp,v.y); vec2 cc=vec2(uAsp*.5,.5); q=(q-cc)/uCam.z+cc; 
  float hy=uM.y;
  float y=q.y-uCam.y*.06;
  float g=clamp((y-hy)/(1.-hy),0.,1.);
  vec3 c=mix(uHor,uMid,smoothstep(0.,.42,g)); c=mix(c,uTop,smoothstep(.28,1.,g));
  vec2 sp=vec2(uSun.x*uAsp-uCam.x*.02,uSun.y+uCam.y*.06); float sd=distance(vec2(q.x,q.y),sp);
  float halo=exp(-sd*2.4)*.62+exp(-sd*7.)*.55; c=1.-(1.-c)*(1.-uGlow*clamp(halo*uSun.w,0.,1.));
  c+=uGlow*exp(-abs(y-hy)*9.)*.16*uSun.w;
  float disc=smoothstep(uSun.z,uSun.z*.9,sd)*step(.001,uSun.z); c=mix(c,mix(uGlow,vec3(1.),.85),disc);
  if(uK.w>0.){ vec2 s=q*vec2(64.); vec2 i=floor(s); float r=h21(i); if(r>.93){ vec2 f=fract(s)-.5-(vec2(h21(i+3.),h21(i+9.))-.5)*.7; float tw=.55+.45*sin(uT*(1.+r*3.)+r*90.); float b=smoothstep(.075*fract(r*57.)+.02,0.,length(f)); c+=vec3(.9,.95,1.)*b*tw*uK.w*smoothstep(.12,.7,g); } }
  // 六层云：远 → 近
  float t=uT*uM.z;
  for(int i=0;i<6;i++){
    float k=float(i)/5.;
    float par=mix(.06,1.,k*k);
    float sc=mix(.17,.92,pow(k,1.25));
    float base=hy-mix(.055,.74,pow(k,1.12))+uM.x*mix(.25,1.,k)+uCam.y*mix(.05,.55,k);
    vec2 p=vec2(q.x+uCam.x*par*.5,q.y+sin(uT*.13+float(i)*2.1)*.004*(1.+k*2.));
    float off=float(i)*.317+t*mix(.0012,.0075,k*k);
    vec4 s=(i==0||i==3)?layer(uC2,p,sc,base,off):(i==1||i==4)?layer(uC1,p,sc,base,off):layer(uC0,p,sc,base,off);
    if(s.a<=0.)continue;
    float near=exp(-distance(p,sp)*1.7);
    vec3 col=mix(uShd,uLit,smoothstep(.04,.86,s.r)*uK.x);
    col=mix(col,uRim,clamp(pow(s.g,1.6)*uK.y*(.35+near*1.5),0.,1.));
    col+=uUnd*pow(s.b,1.5)*uK.z;
    float hz=clamp(mix(uM.w,.02,pow(k,.8))+smoothstep(.55,-.1,(p.y-base)/sc)*mix(.42,.30,k),0.,.97);
    vec3 hc=mix(uHor,uGlow,clamp(near*uSun.w*.55,0.,1.));
    col=mix(col,mix(hc,uShd,k*.35),hz);
    c=mix(c,col,s.a*uCam.w);
  }
  o=vec4(c,1.);
}`;

const BLUR_FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D uS; uniform vec2 uD;
void main(){ vec4 c=texture(uS,v)*.2042; c+=(texture(uS,v+uD*1.407)+texture(uS,v-uD*1.407))*.3040; c+=(texture(uS,v+uD*3.294)+texture(uS,v-uD*3.294))*.0939; o=c; }`;

const COMP_FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o;
uniform sampler2D uBG,uUI,uL,uB1,uB2; uniform vec2 uRes;
uniform vec4 uShake; // dx,dy(uv) 旋转 推镜
uniform vec4 uRad;   // 中心 xy，强度，色散
uniform vec4 uFlash; uniform vec4 uDim; uniform vec4 uImp; uniform vec3 uImpA,uImpB;
uniform vec4 uShock; // 中心 xy，半径，强度
uniform vec4 uMisc;  // 暗角, 光晕量, 去色, UI 不透明
uniform sampler2D uC0,uC1; uniform vec4 uF1,uF2; uniform vec3 uFLit,uFShd,uFRim; // 前景云：基线, 尺度, 平移, 不透明
float asp;
vec3 front(vec3 c,sampler2D s,vec4 f,float dark){
  if(f.w<=0.)return c; vec2 u=vec2(v.x*asp/(f.y*4.)+f.z,(v.y-f.x)/f.y); if(u.y>1.)return c;
  vec4 k=textureLod(s,vec2(u.x,clamp(u.y,.004,.996)),0.); if(u.y<0.){k.a=1.; k.r=mix(.62,k.r,smoothstep(-.6,0.,u.y));}
  vec3 col=mix(uFShd,uFLit,smoothstep(.02,.8,k.r)); col=mix(col,uFRim,pow(k.g,1.6)*.5); col=mix(col,uFLit,smoothstep(.5,-.5,u.y)*.55); return mix(c,col,k.a*f.w);
}
vec2 warp(vec2 p,float ui){
  vec2 c=p-.5; c.x*=asp; float r=uShake.z*(ui>.5?1.:.6); float s=sin(r),k=cos(r); c=mat2(k,-s,s,k)*c; c.x/=asp;
  c/=1.+uShake.w*(ui>.5?1.:1.35); p=c+.5+uShake.xy*(ui>.5?1.:.55);
  if(uShock.w!=0.){ vec2 d=p-uShock.xy; d.x*=asp; float l=length(d); float w=exp(-pow((l-uShock.z)*11.,2.))*uShock.w; p-=normalize(d+1e-5)*vec2(1./asp,1.)*w; }
  return p;
}
vec3 scene(vec2 p){
  vec2 a=warp(p,0.),b=warp(p,1.);
  vec3 c=texture(uBG,clamp(a,0.001,.999)).rgb; c=mix(c,uDim.rgb,uDim.a);
  vec4 u=texture(uUI,b); u*=uMisc.w; c=c*(1.-u.a)+u.rgb;
  vec3 l=texture(uL,b).rgb; vec3 g=texture(uB1,b).rgb*.75+texture(uB2,b).rgb*.85; l+=g*uMisc.y;
  return c+l*(1.-c*.35);
}
float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  asp=uRes.x/uRes.y; vec3 c;
  if(uRad.z>.0005||uRad.w>.00005){
    vec2 d=v-uRad.xy; c=vec3(0.); float j=h(gl_FragCoord.xy)-.5; const int N=14; float W=0.;
    for(int i=0;i<N;i++){ float k=(float(i)+j+.5)/float(N); float w=1.-k*.55; vec2 p=v-d*uRad.z*k;
      if(uRad.w>.00005){ vec2 e=d*uRad.w*(1.+k); c+=vec3(scene(p+e).r,scene(p).g,scene(p-e).b)*w; } else c+=scene(p)*w; W+=w; }
    c/=W;
  } else c=scene(v);
  c=front(c,uC0,uF1,0.); c=front(c,uC1,uF2,0.);
  if(uMisc.z>0.){ float m=dot(c,vec3(.3,.59,.11)); c=mix(c,vec3(m),uMisc.z); }
  if(uImp.x>0.){ float m=dot(c,vec3(.35,.5,.15)); float e=smoothstep(uImp.y-.03,uImp.y+.03,m); if(uImp.z>.5)e=1.-e; c=mix(c,mix(uImpA,uImpB,e),uImp.x); }
  vec2 q=(v-.5)*vec2(1.05,1.); c*=1.-uMisc.x*smoothstep(.32,.86,length(q)*1.15);
  c=mix(c,uFlash.rgb,uFlash.a);
  c+=(h(gl_FragCoord.xy+.5)-.5)/255.;
  o=vec4(c,1.);
}`;

function program(gl, vs, fs, name) {
  const mk = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`[${name}] ` + gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`[${name}] ` + gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); const key = a.name.replace(/\[0\]$/, ''); u[key] = { loc: gl.getUniformLocation(p, a.name), type: a.type }; }
  return { p, u, name };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('需要 WebGL2');
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.sky = program(gl, VS, SKY_FS, 'sky');
    this.blur = program(gl, VS, BLUR_FS, 'blur');
    this.comp = program(gl, VS, COMP_FS, 'comp');
    this.fx = {};
    this.ui = this.tex(); this.light = this.tex();
    this.clouds = [];
    this.w = this.h = 0;
  }
  tex(min, mag, wrapS) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min || gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag || gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS || gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  target(w, h) {
    const gl = this.gl, t = this.tex(); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  }
  drop(o) { if (o) { this.gl.deleteTexture(o.t); this.gl.deleteFramebuffer(o.f); } }
  use(p, vals) {
    const gl = this.gl; gl.useProgram(p.p); let unit = 0;
    for (const k in vals) {
      const u = p.u[k]; if (!u) continue; const v = vals[k];
      switch (u.type) {
        case gl.FLOAT: gl.uniform1f(u.loc, v); break;
        case gl.INT: gl.uniform1i(u.loc, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
        case gl.SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(u.loc, unit++); break;
        case gl.SAMPLER_3D: gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_3D, v); gl.uniform1i(u.loc, unit++); break;
      }
    }
  }
  tri() { this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  async bake(onProgress) {
    const gl = this.gl, S = 128;
    const n3 = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, n3);
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, S, S, S);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const np = program(gl, VS, NOISE_FS, 'noise'); const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, S, S); gl.disable(gl.BLEND);
    for (let z = 0; z < S; z++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, n3, 0, z); this.use(np, { uZ: (z + .5) / S }); this.tri(); }
    this.noise3 = n3;
    const cp = program(gl, VS, CLOUD_FS, 'cloud'); const W = 4096, H = 1024, TX = 8;
    const defs = [[.13, .30, .56, .62], [.47, .34, .38, .56], [.81, .38, .20, .48]];
    for (let i = 0; i < 3; i++) {
      const t = this.tex(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.REPEAT);
      gl.texStorage2D(gl.TEXTURE_2D, 6, gl.RGBA8, W, H);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.enable(gl.SCISSOR_TEST);
      for (let x = 0; x < TX; x++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, W, H); gl.scissor(x * W / TX, 0, W / TX, H);
        this.use(cp, { uN: n3, uS: defs[i] }); this.tri(); gl.flush();
        if (onProgress) onProgress((i * TX + x + 1) / (3 * TX));
        await new Promise(r => setTimeout(r, 0));
      }
      gl.disable(gl.SCISSOR_TEST); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); gl.deleteFramebuffer(f);
      this.clouds.push(t);
    }
    gl.deleteFramebuffer(fb);
    for (const k in FX_SHADERS) this.fx[k] = program(gl, VS, FX_SHADERS[k], 'fx:' + k);
  }
  resize(w, h) {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h; this.canvas.width = w; this.canvas.height = h;
    this.drop(this.bg); this.drop(this.a1); this.drop(this.a2); this.drop(this.b1); this.drop(this.b2);
    this.bg = this.target(w, h);
    const q = [Math.max(2, w >> 3), Math.max(2, h >> 3)], r = [Math.max(2, w >> 4), Math.max(2, h >> 4)];
    this.a1 = this.target(...q); this.a2 = this.target(...q); this.b1 = this.target(...r); this.b2 = this.target(...r);
  }
  upload(tex, canvas) {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }
  pass(dst, prog, vals, blend) {
    const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null); gl.viewport(0, 0, dst ? dst.w : this.w, dst ? dst.h : this.h);
    if (blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND);
    this.use(prog, vals); this.tri();
  }
  // s: { t, sky:{...}, fx:[{name, ...uniforms}], ui, light, post:{...} }
  render(s) {
    const asp = 16 / 9;
    this.pass(this.bg, this.sky, { uC0: this.clouds[0], uC1: this.clouds[1], uC2: this.clouds[2], uT: s.t, uAsp: asp, ...s.sky });
    for (const f of s.fx) this.pass(this.bg, this.fx[f.name], { uAsp: asp, uRes: [this.w, this.h], ...f }, true);
    this.upload(this.ui, s.ui); this.upload(this.light, s.light);
    // 光层做两级模糊当作泛光
    const B = this.blur;
    this.pass(this.a1, B, { uS: this.light, uD: [1 / this.a1.w, 0] }); this.pass(this.a2, B, { uS: this.a1.t, uD: [0, 1 / this.a1.h] });
    this.pass(this.a1, B, { uS: this.a2.t, uD: [1.6 / this.a1.w, 0] }); this.pass(this.a2, B, { uS: this.a1.t, uD: [0, 1.6 / this.a1.h] });
    this.pass(this.b1, B, { uS: this.a2.t, uD: [2 / this.b1.w, 0] }); this.pass(this.b2, B, { uS: this.b1.t, uD: [0, 2 / this.b1.h] });
    this.pass(this.b1, B, { uS: this.b2.t, uD: [3.4 / this.b1.w, 0] }); this.pass(this.b2, B, { uS: this.b1.t, uD: [0, 3.4 / this.b1.h] });
    this.pass(null, this.comp, { uBG: this.bg.t, uUI: this.ui, uL: this.light, uB1: this.a2.t, uB2: this.b2.t, uRes: [this.w, this.h], uC0: this.clouds[0], uC1: this.clouds[1], uFLit: s.sky.uLit, uFShd: s.sky.uShd, uFRim: s.sky.uRim, ...s.post });
  }
}
