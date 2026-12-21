// gfx.js — WebGL2 renderer: instanced voxels, procedural sky, additive effects, bloom.
import { mPerspective, mLookAt, mMul, mInvert, vNorm, vSub, vCross, vDot, clamp, lerp } from './util.js';

const VS_FULL = `#version 300 es
layout(location=0) in vec2 aP; out vec2 vUV;
void main(){ vUV = aP*0.5+0.5; gl_Position = vec4(aP,0,1); }`;

const FS_SKY = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 frag;
uniform mat4 uInvVP; uniform vec3 uCamPos, uSunDir, uPlanetDir, uStreakDir; uniform float uStreak, uTime;
float h1(float n){ return fract(sin(n)*43758.5453); }
vec3 h3v(vec3 p){ return fract(sin(vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))))*43758.5453); }
float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h3v(i).x,h3v(i+vec3(1,0,0)).x,f.x),mix(h3v(i+vec3(0,1,0)).x,h3v(i+vec3(1,1,0)).x,f.x),f.y),
             mix(mix(h3v(i+vec3(0,0,1)).x,h3v(i+vec3(1,0,1)).x,f.x),mix(h3v(i+vec3(0,1,1)).x,h3v(i+vec3(1,1,1)).x,f.x),f.y),f.z); }
float fbm(vec3 p){ float a=0.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p*=2.03; a*=0.5;} return s; }
float starLayer(vec3 d, float scale, vec3 streak, float sLen){
  vec3 q = d*scale;
  vec3 cell = floor(q); vec3 f = fract(q);
  vec3 sp = h3v(cell);
  float s = 0.;
  for(int k=0;k<3;k++){
    vec3 qq = q - streak*float(k)*0.09*sLen;
    vec3 c2 = floor(qq); vec3 f2 = fract(qq);
    vec3 h = h3v(c2);
    float m = step(0.992, h.x);
    float dist = length(f2 - h.xyz*0.86 - 0.07);
    float b = smoothstep(0.09, 0.0, dist);
    s += b * m * (1.0 - float(k)*0.38) * (0.5 + h.y*2.5);
  }
  return s;
}
void main(){
  vec4 w = uInvVP * vec4(vUV*2.0-1.0, 0.9999, 1.0);
  vec3 d = normalize(w.xyz - uCamPos);
  float n1 = fbm(d*1.6 + vec3(3.1, 7.7, 1.3));
  float n2 = fbm(d*3.3 + vec3(11.0, 2.2, 5.5));
  vec3 col = mix(vec3(0.004,0.006,0.014), vec3(0.022,0.016,0.058), smoothstep(0.25, 0.85, n1));
  col += vec3(0.055,0.028,0.095) * pow(n2, 2.0) * 0.5;
  col += vec3(0.012,0.028,0.05) * pow(fbm(d*5.1+40.0), 3.0) * 0.45;
  float sd = max(dot(d, uSunDir), 0.0);
  col += vec3(1.2,1.1,0.95) * pow(sd, 900.0) * 2.2;
  col += vec3(0.9,0.8,0.7) * pow(sd, 12.0) * 0.05;
  // planet arc
  float pd = dot(d, uPlanetDir);
  float pr = acos(clamp(pd, -1.0, 1.0));
  if (pr < 0.30) {
    float lit = clamp(dot(normalize(d), uSunDir)*0.5+0.5, 0.0, 1.0);
    vec3 pc = mix(vec3(0.018,0.022,0.042), vec3(0.06,0.05,0.085), smoothstep(0.0,0.30,pr)*0.8 + lit*0.3);
    pc += vec3(0.05,0.04,0.075)*pow(fbm(d*8.0),2.0)*lit;
    float rim = smoothstep(0.30, 0.255, pr);
    col = mix(col, pc, rim*0.96);
    col += vec3(0.5,0.6,0.8)*pow(smoothstep(0.285,0.30,pr)*smoothstep(0.30,0.296,pr),1.0)*0.5;
  }
  float st = starLayer(d, 22.0, uStreakDir, uStreak) + starLayer(d, 47.0, uStreakDir, uStreak)*0.7 + starLayer(d, 90.0, uStreakDir, uStreak)*0.5;
  col += vec3(0.9,0.95,1.0) * st * (1.6 + uStreak*2.2);
  frag = vec4(col, 1.0);
}`;

const VS_VOX = `#version 300 es
layout(location=0) in vec3 aCorner;
layout(location=1) in vec3 aOff;
layout(location=2) in vec3 aCol;
layout(location=3) in float aEm;
layout(location=4) in vec3 aFPos;
layout(location=5) in float aFT;
layout(location=6) in float aFAmp;
uniform mat4 uProj, uView, uModel;
out vec3 vCol; out float vEm; out vec3 vW; out vec3 vFW; out float vFT; out float vFAmp;
void main(){
  vec4 w = uModel * vec4(aCorner + aOff, 1.0);
  vW = w.xyz; vCol = aCol; vEm = aEm;
  vFW = (uModel * vec4(aFPos, 1.0)).xyz; vFT = aFT; vFAmp = aFAmp;
  gl_Position = uProj * uView * w;
}`;
const FS_VOX = `#version 300 es
precision highp float;
in vec3 vCol; in float vEm; in vec3 vW; in vec3 vFW; in float vFT; in float vFAmp;
uniform vec3 uSunDir, uSunColor, uCamPos, uAmbTop, uAmbBot, uFogColor;
uniform float uTime, uFog;
out vec4 frag;
void main(){
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
  float ndl = max(dot(n, uSunDir), 0.0);
  vec3 amb = mix(uAmbBot, uAmbTop, n.y*0.5+0.5);
  vec3 col = vCol * (amb + uSunColor * ndl);
  float em = vEm;
  float fd = distance(vW, vFW);
  em += vFAmp * exp(-fd*fd/55.0) * exp(-pow((uTime - vFT)*2.2, 2.0));
  col += vCol * em * 1.7;
  float dist = length(vW - uCamPos);
  float f = 1.0 - exp(-pow(dist * uFog, 2.0));
  col = mix(col, uFogColor, f);
  frag = vec4(col, 1.0);
}`;

const VS_SPR = `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec3 aC; layout(location=2) in float aSize;
layout(location=3) in vec3 aCol; layout(location=4) in float aA; layout(location=5) in float aType;
uniform mat4 uProj, uView; uniform vec3 uRight, uUp;
out vec2 vQ; out vec3 vCol; out float vA; out float vType;
void main(){
  vec3 w = aC + uRight * aCorner.x * aSize + uUp * aCorner.y * aSize;
  vQ = aCorner; vCol = aCol; vA = aA; vType = aType;
  gl_Position = uProj * uView * vec4(w, 1.0);
}`;
const FS_SPR = `#version 300 es
precision highp float;
in vec2 vQ; in vec3 vCol; in float vA; in float vType; out vec4 frag;
void main(){
  float r = length(vQ);
  float a;
  if (vType < 0.5) a = exp(-r*r*3.2) * vA;                 // radial glow
  else if (vType < 1.5) { float ring = exp(-pow((r-0.75)*6.0,2.0)); a = ring * vA; } // shock ring
  else a = exp(-r*r*2.0) * vA * 0.5;                        // soft mote
  frag = vec4(vCol * a, a);
}`;

const VS_BEAM = `#version 300 es
layout(location=0) in vec3 aP; // x,z circle, y along 0..1
uniform mat4 uProj, uView; uniform vec3 uP0, uP1, uRight, uUp; uniform float uRadius;
out vec3 vLocal; out vec3 vW;
void main(){
  vec3 axis = uP1 - uP0;
  vec3 w = uP0 + axis * aP.y + (uRight * aP.x + uUp * aP.z) * uRadius;
  vLocal = aP; vW = w;
  gl_Position = uProj * uView * vec4(w, 1.0);
}`;
const FS_BEAM = `#version 300 es
precision highp float;
in vec3 vLocal; in vec3 vW; out vec4 frag;
uniform vec3 uColor; uniform float uTime, uInten, uMode; // mode 0 beam, 1 flame
uniform vec3 uCamPos;
void main(){
  float r = length(vLocal.xz);
  float core = smoothstep(1.0, 0.15, r);
  float stripe = 0.75 + 0.25 * sin(vLocal.y * 34.0 - uTime * 26.0 + r * 6.0);
  float fade = uMode < 0.5 ? (0.25 + 0.75 * sin(vLocal.y * 3.14159)) : pow(1.0 - vLocal.y, 1.6);
  float a = (0.30 + core * 1.5) * stripe * fade * uInten;
  vec3 col = uColor * (core * 2.6 + 0.7) * fade * uInten;
  frag = vec4(col * a, a);
}`;

const VS_SHIELD = `#version 300 es
layout(location=0) in vec3 aP;
uniform mat4 uProj, uView, uModel;
out vec3 vLocal; out vec3 vW;
void main(){ vLocal = aP; vec4 w = uModel * vec4(aP, 1.0); vW = w.xyz; gl_Position = uProj * uView * w; }`;
const FS_SHIELD = `#version 300 es
precision highp float;
in vec3 vLocal; in vec3 vW; out vec4 frag;
uniform vec3 uColor, uCamPos; uniform float uTime, uAlpha;
void main(){
  vec3 n = normalize(vLocal);
  vec3 v = normalize(uCamPos - vW);
  float fres = pow(1.0 - abs(dot(n, v)), 3.0);
  float pat = 0.5 + 0.5 * sin(vLocal.x * 34.0 + uTime * 2.0) * sin(vLocal.y * 28.0 - uTime * 1.6) * sin(vLocal.z * 30.0 + uTime * 2.4);
  float band = 0.5 + 0.5 * sin((vLocal.y * 2.5 + uTime * 0.9) * 6.2831);
  float a = (fres * 0.9 + 0.10 + pat * 0.18 * fres + band * 0.10 * fres) * uAlpha;
  vec3 col = uColor * (0.5 + fres * 2.2) * uAlpha;
  frag = vec4(col * a, a);
}`;

const VS_LINE = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec4 aC;
uniform mat4 uProj, uView; out vec4 vC;
void main(){ vC = aC; gl_Position = uProj * uView * vec4(aP, 1.0); }`;
const FS_LINE = `#version 300 es
precision highp float; in vec4 vC; out vec4 frag;
void main(){ frag = vec4(vC.rgb * vC.a, vC.a); }`;

const FS_BLUR = `#version 300 es
precision highp float; in vec2 vUV; out vec4 frag;
uniform sampler2D uTex; uniform vec2 uDir; uniform float uThresh;
void main(){
  vec3 c = texture(uTex, vUV).rgb * 0.227;
  c += (texture(uTex, vUV + uDir * 1.384).rgb + texture(uTex, vUV - uDir * 1.384).rgb) * 0.316;
  c += (texture(uTex, vUV + uDir * 3.230).rgb + texture(uTex, vUV - uDir * 3.230).rgb) * 0.070;
  if (uThresh > 0.0) c = max(c - uThresh, vec3(0.0));
  frag = vec4(c, 1.0);
}`;

const FS_POST = `#version 300 es
precision highp float; in vec2 vUV; out vec4 frag;
uniform sampler2D uScene, uB1, uB2;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
void main(){
  vec3 c = texture(uScene, vUV).rgb + texture(uB1, vUV).rgb * 0.5 + texture(uB2, vUV).rgb * 0.35;
  c = aces(c * 0.80);
  c = pow(c, vec3(1.0/2.2));
  vec2 q = vUV - 0.5;
  c *= 1.0 - dot(q, q) * 0.55;
  frag = vec4(c, 1.0);
}`;

const FS_WIPE = `#version 300 es
precision highp float; in vec2 vUV; out vec4 frag;
uniform float uU;
float h1(float n){ return fract(sin(n*12.9898)*43758.5453); }
void main(){
  float edge = uU * 1.6 - 0.3;
  float n = h1(floor(vUV.y*90.0)) * 0.08;
  float m = smoothstep(edge + 0.12 + n, edge - 0.05 + n, vUV.x);
  frag = vec4(vec3(0.015, 0.022, 0.038) * (0.7 + 0.3*h1(floor(vUV.y*40.0)+floor(uU*20.0))), m);
}`;

function sh(gl, type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src);
  return s;
}
function prog(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
  return { p, u };
}

function cubeGeo() {
  const v = new Float32Array([
    -0.5,-0.5,-0.5, 0.5,-0.5,-0.5, 0.5,0.5,-0.5, -0.5,0.5,-0.5,
    -0.5,-0.5,0.5, 0.5,-0.5,0.5, 0.5,0.5,0.5, -0.5,0.5,0.5,
  ]);
  const idx = [0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,7,3, 0,4,7, 1,2,6, 1,6,5, 0,1,5, 0,5,4, 3,7,6, 3,6,2];
  return { v, idx: new Uint16Array(idx) };
}
function cylGeo(N = 14) {
  const v = [];
  for (let i = 0; i <= N; i++) {
    const a = i / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    v.push(c, 0, s, c, 1, s);
  }
  const idx = [];
  for (let i = 0; i < N; i++) {
    const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3;
    idx.push(a, b, c, b, d, c);
  }
  return { v: new Float32Array(v), idx: new Uint16Array(idx) };
}
function sphereGeo(sub = 2) {
  const t = (1 + Math.sqrt(5)) / 2;
  let verts = [[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]].map(v => vNorm(v));
  let faces = [[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],[3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
  for (let s = 0; s < sub; s++) {
    const nf = []; const cache = new Map();
    const mid = (a, b) => {
      const k = Math.min(a, b) * 100000 + Math.max(a, b);
      if (cache.has(k)) return cache.get(k);
      const m = vNorm([(verts[a][0]+verts[b][0])/2, (verts[a][1]+verts[b][1])/2, (verts[a][2]+verts[b][2])/2]);
      verts.push(m); cache.set(k, verts.length - 1); return verts.length - 1;
    };
    for (const [a, b, c] of faces) {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = nf;
  }
  return { v: new Float32Array(verts.flat()), idx: new Uint16Array(faces.flat()) };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 not available');
    this.gl = gl;
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('EXT_color_buffer_float missing');
    gl.getExtension('OES_texture_float_linear');
    const P = this.P = {};
    P.sky = prog(gl, VS_FULL, FS_SKY);
    P.vox = prog(gl, VS_VOX, FS_VOX);
    P.spr = prog(gl, VS_SPR, FS_SPR);
    P.beam = prog(gl, VS_BEAM, FS_BEAM);
    P.shield = prog(gl, VS_SHIELD, FS_SHIELD);
    P.line = prog(gl, VS_LINE, FS_LINE);
    P.blur = prog(gl, VS_FULL, FS_BLUR);
    P.post = prog(gl, VS_FULL, FS_POST);
    P.wipe = prog(gl, VS_FULL, FS_WIPE);

    // shared geometry
    const cube = cubeGeo();
    this.cubeVBO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeVBO);
    gl.bufferData(gl.ARRAY_BUFFER, cube.v, gl.STATIC_DRAW);
    this.cubeIBO = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.cubeIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, cube.idx, gl.STATIC_DRAW);
    const cyl = cylGeo();
    this.cylVBO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.cylVBO);
    gl.bufferData(gl.ARRAY_BUFFER, cyl.v, gl.STATIC_DRAW);
    this.cylIBO = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.cylIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, cyl.idx, gl.STATIC_DRAW);
    this.cylCount = cyl.idx.length;
    const sph = sphereGeo(2);
    this.sphVBO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.sphVBO);
    gl.bufferData(gl.ARRAY_BUFFER, sph.v, gl.STATIC_DRAW);
    this.sphIBO = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.sphIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, sph.idx, gl.STATIC_DRAW);
    this.sphCount = sph.idx.length;
    // fullscreen tri
    this.fsVBO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.fsVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
    this.fsVAO = gl.createVertexArray(); gl.bindVertexArray(this.fsVAO);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    // sprite quad
    this.quadVBO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    this.spriteBuf = gl.createBuffer();
    this.spriteVAO = gl.createVertexArray(); gl.bindVertexArray(this.spriteVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVBO);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuf);
    const st = 9 * 4;
    const attr = (loc, size, off) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, st, off); gl.vertexAttribDivisor(loc, 1); };
    attr(1, 3, 0); attr(2, 1, 12); attr(3, 3, 16); attr(4, 1, 28); attr(5, 1, 32);
    gl.bindVertexArray(null);
    // line buffer
    this.lineBuf = gl.createBuffer();
    this.lineVAO = gl.createVertexArray(); gl.bindVertexArray(this.lineVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.bindVertexArray(null);

    this.sunDir = vNorm([0.45, 0.55, -0.65]);
    this.sunColor = [1.12, 1.03, 0.90];
    this.ambTop = [0.12, 0.14, 0.21];
    this.ambBot = [0.055, 0.065, 0.11];
    this.fogColor = [0.008, 0.011, 0.022];
    this.fog = 0.00022;
    this.planetDir = vNorm([-0.55, -0.18, 0.55]);

    this._makeTargets();
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
  }

  _makeTargets() {
    const gl = this.gl;
    const mkTex = (w, h, filter = gl.LINEAR) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    const mkFBO = (tex) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return f; };
    this.resize();
  }
  resize() {
    const gl = this.gl, c = this.canvas;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = Math.floor(c.clientWidth * dpr), h = Math.floor(c.clientHeight * dpr);
    const cap = 3840 * 2160;
    if (w * h > cap) { const s = Math.sqrt(cap / (w * h)); w = Math.floor(w * s); h = Math.floor(h * s); }
    if (w < 2) w = 2; if (h < 2) h = 2;
    if (c.width === w && c.height === h && this.sceneTex) return;
    c.width = w; c.height = h;
    // scene: MSAA color + depth, blitted to texture
    if (this.msColor) { gl.deleteRenderbuffer(this.msColor); gl.deleteRenderbuffer(this.msDepth); gl.deleteFramebuffer(this.msFBO); }
    if (this.sceneTex) gl.deleteTexture(this.sceneTex);
    this.msColor = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, this.msColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA16F, w, h);
    this.msDepth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, this.msDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.DEPTH_COMPONENT24, w, h);
    this.msFBO = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.msFBO);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.msColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.msDepth);
    this.sceneTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.sceneFBO = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.sceneTex, 0);
    const mk = (ww, hh) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, ww, hh);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f, w: ww, h: hh };
    };
    this.b1a = mk(Math.max(2, w >> 2), Math.max(2, h >> 2));
    this.b1b = mk(this.b1a.w, this.b1a.h);
    this.b2a = mk(Math.max(2, w >> 3), Math.max(2, h >> 3));
    this.b2b = mk(this.b2a.w, this.b2a.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  addVoxObject(arr) {
    const gl = this.gl;
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeVBO);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.cubeIBO);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    const st = 48;
    const attr = (loc, size, off) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, st, off); gl.vertexAttribDivisor(loc, 1); };
    attr(1, 3, 0); attr(2, 3, 12); attr(3, 1, 24); attr(4, 3, 28); attr(5, 1, 40); attr(6, 1, 44);
    gl.bindVertexArray(null);
    return { vao, count: arr.length / 12 };
  }

  render(S) {
    const gl = this.gl, P = this.P;
    this.resize();
    const w = this.canvas.width, h = this.canvas.height;
    const fov = 55 * Math.PI / 180;
    const proj = mPerspective(fov, w / h, 2, 9000);
    const view = mLookAt(S.camPos, S.camLook, [0, 1, 0]);
    const vp = mMul(proj, view);
    const invVP = mInvert(vp);
    const camRight = vNorm(vCross(vSub(S.camLook, S.camPos), [0, 1, 0]));
    const camUp = vNorm(vCross(camRight, vSub(S.camLook, S.camPos)));
    const t = S.t;

    // ---- scene pass (MSAA) ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msFBO);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.012, 0.016, 0.03, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);

    // sky
    gl.depthMask(false);
    gl.useProgram(P.sky.p);
    gl.uniformMatrix4fv(P.sky.u.uInvVP, false, invVP);
    gl.uniform3fv(P.sky.u.uCamPos, S.camPos);
    gl.uniform3fv(P.sky.u.uSunDir, this.sunDir);
    gl.uniform3fv(P.sky.u.uPlanetDir, this.planetDir);
    gl.uniform3fv(P.sky.u.uStreakDir, vNorm(vSub(S.camPos, S.camLook)));
    gl.uniform1f(P.sky.u.uStreak, S.streak);
    gl.uniform1f(P.sky.u.uTime, t);
    gl.bindVertexArray(this.fsVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);

    // voxels
    gl.useProgram(P.vox.p);
    gl.uniformMatrix4fv(P.vox.u.uProj, false, proj);
    gl.uniformMatrix4fv(P.vox.u.uView, false, view);
    gl.uniform3fv(P.vox.u.uSunDir, this.sunDir);
    gl.uniform3fv(P.vox.u.uSunColor, this.sunColor);
    gl.uniform3fv(P.vox.u.uCamPos, S.camPos);
    gl.uniform3fv(P.vox.u.uAmbTop, this.ambTop);
    gl.uniform3fv(P.vox.u.uAmbBot, this.ambBot);
    gl.uniform3fv(P.vox.u.uFogColor, this.fogColor);
    gl.uniform1f(P.vox.u.uTime, t);
    gl.uniform1f(P.vox.u.uFog, this.fog);
    for (const d of S.voxDraws) {
      gl.uniformMatrix4fv(P.vox.u.uModel, false, d.model);
      gl.bindVertexArray(d.obj.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0, d.obj.count);
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);

    // shields
    gl.useProgram(P.shield.p);
    gl.uniformMatrix4fv(P.shield.u.uProj, false, proj);
    gl.uniformMatrix4fv(P.shield.u.uView, false, view);
    gl.uniform3fv(P.shield.u.uCamPos, S.camPos);
    gl.uniform1f(P.shield.u.uTime, t);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.sphVBO);
    gl.bindVertexArray(null);
    // rebuild a temp vao for sphere
    if (!this.sphVAO) {
      this.sphVAO = gl.createVertexArray(); gl.bindVertexArray(this.sphVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.sphVBO);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.sphIBO);
    }
    gl.bindVertexArray(this.sphVAO);
    for (const s of S.shields) {
      gl.uniformMatrix4fv(P.shield.u.uModel, false, s.model);
      gl.uniform3fv(P.shield.u.uColor, [0.35, 0.75, 1.0]);
      gl.uniform1f(P.shield.u.uAlpha, s.alpha * 0.55);
      gl.drawElements(gl.TRIANGLES, this.sphCount, gl.UNSIGNED_SHORT, 0);
    }

    // flames + beam
    gl.useProgram(P.beam.p);
    gl.uniformMatrix4fv(P.beam.u.uProj, false, proj);
    gl.uniformMatrix4fv(P.beam.u.uView, false, view);
    gl.uniform1f(P.beam.u.uTime, t);
    gl.uniform3fv(P.beam.u.uCamPos, S.camPos);
    if (!this.cylVAO) {
      this.cylVAO = gl.createVertexArray(); gl.bindVertexArray(this.cylVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cylVBO);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.cylIBO);
    }
    gl.bindVertexArray(this.cylVAO);
    const drawBeam = (p0, p1, r, color, inten, mode) => {
      const dir = vSub(p1, p0); const len = Math.hypot(...dir) || 1;
      const d = [dir[0] / len, dir[1] / len, dir[2] / len];
      const right = vNorm(vCross(d, [0, 1, 0]));
      const up = vCross(right, d);
      gl.uniform3fv(P.beam.u.uP0, p0); gl.uniform3fv(P.beam.u.uP1, p1);
      gl.uniform3fv(P.beam.u.uRight, right); gl.uniform3fv(P.beam.u.uUp, up);
      gl.uniform1f(P.beam.u.uRadius, r);
      gl.uniform3fv(P.beam.u.uColor, color);
      gl.uniform1f(P.beam.u.uInten, inten);
      gl.uniform1f(P.beam.u.uMode, mode);
      gl.drawElements(gl.TRIANGLES, this.cylCount, gl.UNSIGNED_SHORT, 0);
    };
    for (const f of S.flames) {
      const fl = 0.85 + 0.15 * Math.sin(t * 31 + f.p0[0] * 0.7);
      drawBeam(f.p0, f.p1, f.r * 0.8, [0.45, 0.75, 1.0], f.inten * fl, 1);
      drawBeam(f.p0, vLerpSafe(f.p0, f.p1, 0.5), f.r * 0.38, [0.9, 1.0, 1.0], f.inten * 1.4 * fl, 1);
    }
    if (S.beam) {
      const b = S.beam;
      drawBeam(b.from, b.to, b.r * 0.75, [0.45, 0.8, 1.0], 1.15, 0);
      drawBeam(b.from, b.to, b.r * 2.1, [0.2, 0.45, 1.0], 0.4, 0);
    }

    // tracers
    if (S.tracers.length) {
      const arr = new Float32Array(S.tracers.length * 2 * 7);
      let i = 0;
      for (const tr of S.tracers) {
        for (const p of [tr.p0, tr.p1]) {
          arr[i++] = p[0]; arr[i++] = p[1]; arr[i++] = p[2];
          arr[i++] = tr.color[0]; arr[i++] = tr.color[1]; arr[i++] = tr.color[2]; arr[i++] = tr.a;
        }
      }
      gl.useProgram(P.line.p);
      gl.uniformMatrix4fv(P.line.u.uProj, false, proj);
      gl.uniformMatrix4fv(P.line.u.uView, false, view);
      gl.bindVertexArray(this.lineVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.LINES, 0, S.tracers.length * 2);
    }

    // sprites
    if (S.beamGlow) S.sprites.push({ pos: S.beamGlow.pos, size: S.beamGlow.s, color: S.beamGlow.color, alpha: S.beamGlow.a, type: 0 });
    if (S.sprites.length) {
      const arr = new Float32Array(S.sprites.length * 9);
      let i = 0;
      for (const s of S.sprites) {
        arr[i++] = s.pos[0]; arr[i++] = s.pos[1]; arr[i++] = s.pos[2];
        arr[i++] = s.size; arr[i++] = s.color[0]; arr[i++] = s.color[1]; arr[i++] = s.color[2];
        arr[i++] = s.alpha; arr[i++] = s.type;
      }
      gl.useProgram(P.spr.p);
      gl.uniformMatrix4fv(P.spr.u.uProj, false, proj);
      gl.uniformMatrix4fv(P.spr.u.uView, false, view);
      gl.uniform3fv(P.spr.u.uRight, camRight);
      gl.uniform3fv(P.spr.u.uUp, camUp);
      gl.bindVertexArray(this.spriteVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuf);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, S.sprites.length);
    }

    // wipe overlay (normal blend)
    if (S.wipe) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(P.wipe.p);
      gl.uniform1f(P.wipe.u.uU, S.wipe.u);
      gl.bindVertexArray(this.fsVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.blendFunc(gl.ONE, gl.ONE);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // ---- blit MSAA → scene tex ----
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msFBO);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.sceneFBO);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // ---- bloom ----
    gl.disable(gl.DEPTH_TEST);
    const blurPass = (src, dst, dir, thresh) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f);
      gl.viewport(0, 0, dst.w, dst.h);
      gl.useProgram(P.blur.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.t);
      gl.uniform1i(P.blur.u.uTex, 0);
      gl.uniform2f(P.blur.u.uDir, dir[0] / src.w, dir[1] / src.h);
      gl.uniform1f(P.blur.u.uThresh, thresh);
      gl.bindVertexArray(this.fsVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    blurPass(this.sceneTex, this.b1a, [1, 0], 1.15); blurPass(this.b1a, this.b1b, [0, 1], 0);
    blurPass(this.b1b, this.b2a, [1, 0], 0); blurPass(this.b2a, this.b2b, [0, 1], 0);

    // ---- composite ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(P.post.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sceneTex); gl.uniform1i(P.post.u.uScene, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.b1b.t); gl.uniform1i(P.post.u.uB1, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.b2b.t); gl.uniform1i(P.post.u.uB2, 2);
    gl.bindVertexArray(this.fsVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
  }
}
function vLerpSafe(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
