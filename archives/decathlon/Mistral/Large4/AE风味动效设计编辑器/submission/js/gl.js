// gl.js — WebGL2 helpers: programs, textures, FBOs
export const VS_FULL = `#version 300 es
layout(location=0) in vec2 aPos;
out vec2 vUv;
void main(){ vUv = aPos*0.5+0.5; gl_Position = vec4(aPos,0,1); }`;

export function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s) + '\n' + src);
  return s;
}
export function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
  const uniforms = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i); uniforms[u.name.replace('[0]', '')] = gl.getUniformLocation(p, u.name); }
  return { p, u: uniforms };
}

export function makeFBO(gl, w, h, withDepth = false) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  let depth = null;
  if (withDepth) {
    depth = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fb, tex, depth, w, h };
}
export function deleteFBO(gl, fbo) {
  if (!fbo) return;
  gl.deleteFramebuffer(fbo.fb); gl.deleteTexture(fbo.tex); if (fbo.depth) gl.deleteTexture(fbo.depth);
}

export function canvasTexture(gl, canvas) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  return tex;
}
export function updateTexture(gl, tex, canvas) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
}

export function makeQuadVAO(gl) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  return vao;
}

// ---------- shaders ----------
export const QUAD_VS = `#version 300 es
layout(location=0) in vec2 aPos;
uniform mat4 uMVP;
uniform vec4 uRect; // x,y,w,h in world (layer space * model)
out vec2 vUv;
void main(){
  vec2 world = uRect.xy + aPos * uRect.zw * 0.5 + uRect.zw*0.5;
  // aPos in [-1,1]; world = center + aPos*half
  vec2 c = uRect.xy + uRect.zw*0.5;
  world = c + aPos * uRect.zw * 0.5;
  vUv = aPos*0.5+0.5;
  gl_Position = uMVP * vec4(world, 0.0, 1.0);
}`;
export const QUAD2_VS = `#version 300 es
layout(location=0) in vec2 aWorld;
layout(location=1) in vec2 aUv;
uniform mat4 uMVP;
out vec2 vUv;
void main(){ vUv = aUv; gl_Position = uMVP * vec4(aWorld, 0.0, 1.0); }`;
export const QUAD_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uOpacity;
uniform sampler2D uMatte;
uniform int uMatteMode; // 0 none, 1 alpha, 2 luma, 3 alphaInv, 4 lumaInv
uniform vec4 uTint;
out vec4 frag;
void main(){
  vec4 c = texture(uTex, vUv);
  c.rgb *= uTint.rgb; c.a *= uTint.a;
  if (uMatteMode > 0) {
    vec4 m = texture(uMatte, vUv);
    float a = uMatteMode==1 ? m.a : uMatteMode==3 ? 1.0-m.a : uMatteMode==2 ? dot(m.rgb, vec3(0.299,0.587,0.114)) : 1.0-dot(m.rgb, vec3(0.299,0.587,0.114));
    c.a *= a;
  }
  c.a *= uOpacity;
  frag = vec4(c.rgb * c.a, c.a); // premultiplied output
}`;

// mesh shader with cap even-odd test via edge texture
export const MESH_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
uniform mat4 uMVP;
uniform mat4 uModel;
uniform mat4 uShadowVP;
out vec3 vWorld;
out vec3 vNormal;
out vec4 vShadow;
out vec2 vLocal;
void main(){
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNormal = normalize((uModel * vec4(aNormal, 0.0)).xyz);
  vLocal = aPos.xy;
  vShadow = uShadowVP * w;
  gl_Position = uMVP * w;
}`;
export const MESH_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNormal;
in vec4 vShadow;
in vec2 vLocal;
uniform vec4 uBaseColor;
uniform float uMetallic;
uniform float uRoughness;
uniform vec4 uEmissive;
uniform float uEmissiveStrength;
uniform vec3 uCamPos;
uniform int uLightCount;
uniform vec3 uLightPos[8];
uniform vec3 uLightDir[8];
uniform vec3 uLightColor[8];
uniform float uLightIntensity[8];
uniform int uLightType[8]; // 0 dir, 1 point
uniform sampler2D uShadowMap;
uniform int uHasShadow;
uniform vec3 uShadowColor;
// cap even-odd
uniform int uCapMode; // 0 off, 1 bottom, 2 top
uniform sampler2D uEdges; // RGBA32F: x1,y1,x2,y2 per texel
uniform vec2 uEdgeTexSize;
uniform vec4 uCapBBox; // x0,y0,x1,y1
uniform int uEdgeCount;
uniform int uCapDebug;
out vec4 frag;

float shadowFactor(vec4 sc, vec3 n, vec3 ld) {
  if (uHasShadow == 0) return 1.0;
  vec3 p = sc.xyz / sc.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float bias = max(0.002, 0.01 * (1.0 - abs(dot(n, ld))));
  float s = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec2 off = vec2(float(i), float(j)) * (1.0 / 1024.0);
    float d = texture(uShadowMap, p.xy + off).r;
    s += (p.z - bias <= d) ? 1.0 : 0.0;
  }
  return s / 9.0;
}
vec4 frag_dbg;
bool capInside(vec2 p0) {
  if (uCapMode == 0) return true;
  if (uCapDebug == 1) return true;
  vec2 p = (p0 - uCapBBox.xy) / (uCapBBox.zw - uCapBBox.xy); // normalize to [0,1]
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return false;
  int crossings = 0;
  for (int i = 0; i < 4096; i++) {
    if (i >= uEdgeCount) break;
    vec4 e = texelFetch(uEdges, ivec2(i % int(uEdgeTexSize.x), i / int(uEdgeTexSize.x)), 0);
    float y1 = e.g, y2 = e.a;
    if ((y1 > p.y) != (y2 > p.y)) {
      float x = e.r + (p.y - y1) * (e.b - e.r) / (y2 - y1);
      if (x > p.x) crossings++;
    }
  }
  if (uCapDebug == 2) { frag_dbg = vec4(float(crossings)/8.0, 0.0, 0.0, 1.0); return true; }
  if (uCapDebug == 3) { frag_dbg = vec4(p, 0.0, 1.0); return true; }
  return (crossings % 2) == 1;
}
void main(){
  if (uCapMode > 0 && !capInside(vLocal)) discard;
  if (uCapDebug == 2) { frag = frag_dbg; return; }
  vec3 N = normalize(vNormal);
  vec3 base = uBaseColor.rgb;
  vec3 V = normalize(uCamPos - vWorld);
  vec3 col = base * 0.06; // ambient
  for (int i = 0; i < 8; i++) {
    if (i >= uLightCount) break;
    vec3 L; float atten = 1.0;
    if (uLightType[i] == 0) L = -uLightDir[i];
    else { vec3 d = uLightPos[i] - vWorld; float dist = length(d); L = d / max(dist, 1e-4); atten = 1.0 / (1.0 + 0.0009 * dist * dist * uLightIntensity[i]); }
    float ndl = max(dot(N, L), 0.0);
    float sh = 1.0;
    if (uLightType[i] == 0) sh = shadowFactor(vShadow, N, L);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), mix(8.0, 128.0, 1.0 - uRoughness)) * mix(0.04, 1.0, uMetallic);
    vec3 diff = base * ndl * (1.0 - uMetallic * 0.7);
    vec3 lc = uLightColor[i] * uLightIntensity[i] * atten * sh;
    col += (diff + spec * mix(vec3(1.0), base, uMetallic)) * lc;
  }
  col += uEmissive.rgb * uEmissiveStrength;
  float a = uBaseColor.a;
  frag = vec4(col * a, a);
}`;

export const POINT_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aColor;
layout(location=2) in float aSize;
uniform mat4 uMVP;
uniform float uPixelRatio; // canvas px per world unit at focus
out vec4 vColor;
void main(){
  vec4 cp = uMVP * vec4(aPos, 1.0);
  gl_Position = cp;
  float ps = aSize * uPixelRatio / max(cp.w, 0.001);
  gl_PointSize = clamp(ps, 1.0, 64.0);
  vColor = aColor;
}`;
export const POINT_FS = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 frag;
void main(){
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d) * 2.0;
  if (r > 1.0) discard;
  float a = vColor.a * (1.0 - r * r * 0.6);
  frag = vec4(vColor.rgb * a, a);
}`;

export const LINE_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aColor;
uniform mat4 uMVP;
out vec4 vColor;
void main(){ gl_Position = uMVP * vec4(aPos, 1.0); vColor = aColor; }`;
export const LINE_FS = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 frag;
void main(){ frag = vec4(vColor.rgb * vColor.a, vColor.a); }`;

export const POST_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform sampler2D uDepth;
uniform float uCocScale; // max blur radius px
uniform float uFocus;    // focus depth (clip z)
uniform vec2 uInvSize;
out vec4 frag;
void main(){
  vec4 c = texture(uTex, vUv);
  if (uCocScale <= 0.0) { frag = c; return; }
  float d = texture(uDepth, vUv).r;
  float coc = clamp(abs(d - uFocus) * uCocScale, 0.0, 24.0);
  if (coc < 0.5) { frag = c; return; }
  vec3 acc = c.rgb; float w = 1.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) / 12.0 * 6.2831;
    vec2 off = vec2(cos(a), sin(a)) * coc * uInvSize;
    vec4 s = texture(uTex, vUv + off);
    acc += s.rgb; w += 1.0;
  }
  frag = vec4(acc / w, c.a);
}`;
