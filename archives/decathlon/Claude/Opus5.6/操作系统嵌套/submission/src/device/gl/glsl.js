// 着色器片段。所有明暗、颜色都来自提交的环境、材质与帧数据，不读取时钟与随机数。
export const SKY = /* glsl */`
uniform vec3 uSun, uZen, uHor, uSunC, uGnd; 
vec3 skyBase(vec3 d) {
  float y = max(d.y, 0.0); vec3 c = mix(uHor, uZen, 1.0 - exp(-y * 3.4)); float s = max(dot(d, uSun), 0.0);
  float low = 1.0 - smoothstep(0.0, 0.45, y);
  c += uSunC * (pow(s, 5.0) * 0.10 * (0.35 + 0.65 * low) + pow(s, 48.0) * 0.22 + pow(s, 420.0) * 0.5); return c;
}`;
export const FOG = /* glsl */`
uniform vec4 uFog; // 密度，高度衰减，远处上限，-
vec3 applyFog(vec3 c, vec3 wp) {
  vec3 v = wp - cameraPosition; float L = length(v); vec3 d = v / max(L, 0.001);
  float h = exp(-max(0.0, (wp.y + cameraPosition.y) * 0.5) * uFog.y); float f = 1.0 - exp(-pow(L * uFog.x, 1.25) * h); f = min(f, uFog.z);
  return mix(c, skyBase(normalize(vec3(d.x, max(d.y, 0.0) * 0.6 + 0.035, d.z))) * 0.92, f);
}`;
export const NOISE3 = /* glsl */`
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n31(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
// 地表配色：地形与草叶使用同一函数，根部不会露出接缝
export const GROUND = /* glsl */`
uniform sampler2D uNoise, uMask; uniform vec3 uG0, uG1, uG2, uG3; uniform float uSize; uniform vec4 uWash; uniform vec4 uScorch[4]; uniform float uTime;
vec3 grassAlb(vec2 p) {
  float a = textureLod(uNoise, p * 0.0061, 0.0).r, b = textureLod(uNoise, p * 0.031 + 0.37, 0.0).a, c = textureLod(uNoise, p * 0.0023 + 0.71, 0.0).b;
  vec3 g = mix(uG0, uG1, smoothstep(0.25, 0.75, a * 0.65 + b * 0.35)); g = mix(g, uG2, smoothstep(0.5, 0.86, b * 0.6 + c * 0.55) * 0.75); return g * (0.82 + 0.36 * a);
}
float scorchAt(vec2 p) { float s = 0.0; for (int i = 0; i < 4; i++) { if (uScorch[i].w > 0.0) { float r = length(p - uScorch[i].xy) / uScorch[i].z; r += (textureLod(uNoise, p * 0.09, 0.0).r - 0.5) * 0.7; s = max(s, uScorch[i].w * (1.0 - smoothstep(0.35, 1.05, r))); } } return s; }
float washAt(vec2 p) { vec2 q = p - uWash.xy; float r = length(q) / uWash.z; return uWash.w * (1.0 - smoothstep(0.55, 2.6, r)); }`;
export const COMMON_V = `varying vec3 vWP; varying vec3 vOP;\n`;
export const COMMON_F = `varying vec3 vWP; varying vec3 vOP;\n`;
export const skyV = /* glsl */`varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`;
export const skyF = /* glsl */`varying vec3 vD; uniform sampler2D uNoise; uniform float uDisc, uCloud, uTime; uniform vec2 uWindV; ${SKY}
float cl(vec2 p) { float a = texture2D(uNoise, p * 0.021).r, b = texture2D(uNoise, p * 0.067 + 0.31).r, c = texture2D(uNoise, p * 0.23 + 0.7).a, e = texture2D(uNoise, p * 0.71).g; return a * 0.60 + b * 0.26 + c * 0.11 + e * 0.05; }
void main() {
  vec3 d = normalize(vD); vec3 c = skyBase(d);
  if (d.y > 0.0) {
    vec2 q = d.xz / (d.y + 0.16) * 6.0 + uWindV * uTime * 0.012; float v = cl(q); float cov = 1.0 - uCloud; float dn = smoothstep(cov, cov + 0.20, v);
    vec2 sd = normalize(uSun.xz + 1e-4) * 0.55; float v2 = cl(q + sd), lit = clamp(0.62 + (v - v2) * 5.0, 0.0, 1.35); float s = max(dot(d, uSun), 0.0);
    vec3 shade = mix(uZen * 1.35 + 0.10, uHor, 0.55) * 0.92; vec3 cc = mix(shade, uSunC * 0.52 + uHor * 0.5, lit); cc += uSunC * pow(s, 14.0) * 0.55 * (1.0 - dn * 0.6);
    float cirr = smoothstep(0.52, 0.95, texture2D(uNoise, d.xz / (d.y + 0.3) * vec2(0.35, 0.9)).r) * 0.35; c = mix(c, uSunC * 0.4 + uHor * 0.62, cirr * smoothstep(0.05, 0.3, d.y)); c = mix(c, cc, dn * smoothstep(0.015, 0.16, d.y) * 0.94);
  } else c = mix(uHor * 0.92, uGnd, smoothstep(0.0, -0.12, d.y));
  float s = max(dot(d, uSun), 0.0); c += uSunC * uDisc * smoothstep(0.99985, 0.99994, s) * 38.0; gl_FragColor = vec4(c, 1.0);
}`;
export const fsV = /* glsl */`in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const F_HEAD = `precision highp float; in vec2 vUv; out vec4 o;\n`;
export const bloomDown = F_HEAD + /* glsl */`uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(vec2 u) { vec3 c = min(texture(t, u).rgb, vec3(40.0)); if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1.0, 2.6, l) ; } return c; }
void main() { vec3 c = s(vUv) * 4.0; c += s(vUv + px * vec2(-1, -1)) + s(vUv + px * vec2(1, -1)) + s(vUv + px * vec2(-1, 1)) + s(vUv + px * vec2(1, 1)); o = vec4(c / 8.0, 1.0); }`;
export const bloomUp = F_HEAD + /* glsl */`uniform sampler2D t, b; uniform vec2 px; void main() { vec3 c = texture(t, vUv + px * vec2(-2, 0)).rgb + texture(t, vUv + px * vec2(2, 0)).rgb + texture(t, vUv + px * vec2(0, 2)).rgb + texture(t, vUv + px * vec2(0, -2)).rgb; c += 2.0 * (texture(t, vUv + px * vec2(-1, 1)).rgb + texture(t, vUv + px * vec2(1, 1)).rgb + texture(t, vUv + px * vec2(1, -1)).rgb + texture(t, vUv + px * vec2(-1, -1)).rgb); o = vec4(texture(b, vUv).rgb + c / 12.0, 1.0); }`;
export const aoF = F_HEAD + /* glsl */`uniform sampler2D uD; uniform vec4 uP; uniform vec2 uRes; // near, far, tanx, tany
float lz(vec2 u) { float z = texture(uD, u).r * 2.0 - 1.0; return 2.0 * uP.x * uP.y / (uP.y + uP.x - z * (uP.y - uP.x)); }
vec3 vp(vec2 u) { float z = lz(u); return vec3((u * 2.0 - 1.0) * uP.zw * z, -z); }
void main() {
  vec3 p = vp(vUv); if (-p.z > 160.0) { o = vec4(1.0, -p.z, 0, 1); return; } vec2 e = 1.0 / uRes; vec3 a = vp(vUv + vec2(e.x, 0)) - p, b = p - vp(vUv - vec2(e.x, 0)), c = vp(vUv + vec2(0, e.y)) - p, d = p - vp(vUv - vec2(0, e.y)); vec3 dx = abs(a.z) < abs(b.z) ? a : b, dy = abs(c.z) < abs(d.z) ? c : d; vec3 n = normalize(cross(dx, dy));
  float R = 0.55 + 0.012 * -p.z, rs = R / (-p.z * uP.w) * 0.5; rs = clamp(rs, 2.0 / uRes.y, 0.12); float an = 6.2831 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), s = 0.0; vec2 asp = vec2(uRes.y / uRes.x, 1.0);
  for (int i = 0; i < 14; i++) { float f = (float(i) + 0.5) / 14.0; float t = an + float(i) * 2.39996; vec2 u = vUv + vec2(cos(t), sin(t)) * asp * rs * sqrt(f); vec3 q = vp(u) - p; float l = length(q); s += max(0.0, dot(q, n) / (l + 1e-4) - 0.08) * smoothstep(R * 1.6, R * 0.3, l); }
  o = vec4(clamp(1.0 - s / 14.0 * 2.3, 0.0, 1.0), -p.z, 0, 1);
}`;
export const aoBlur = F_HEAD + /* glsl */`uniform sampler2D t; uniform vec2 px; void main() { vec4 c = texture(t, vUv); float s = 0.0, w = 0.0; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec4 q = texture(t, vUv + px * vec2(x, y)); float k = exp(-abs(q.g - c.g) * 8.0 / (0.5 + c.g * 0.06)); s += q.r * k; w += k; } o = vec4(s / w, c.g, 0, 1); }`;
export const finalF = F_HEAD + /* glsl */`uniform sampler2D uA, uP, uB, uAO; uniform float uExp, uBloom, uAOk; uniform vec2 uRes;
vec3 aces(vec3 c) { c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c; c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081); return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0); }
void main() {
  vec3 c = texture(uA, vUv).rgb; c *= mix(1.0, texture(uAO, vUv).r, uAOk); vec4 p = texture(uP, vUv); c = c * (1.0 - p.a) + p.rgb; c += texture(uB, vUv).rgb * uBloom;
  vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.42; c = aces(c * uExp); c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; o = vec4(c, 1.0);
}`;
export const puffV = /* glsl */`in vec3 position; in vec4 iA, iB, iC; uniform mat4 viewMatrix, projectionMatrix; uniform vec3 cameraPosition; uniform vec4 uGlow, uGlowC; ${SKY}${FOG}
out vec2 vU; out vec2 vCell; out vec4 vC; out float vZ, vK, vS, vA; flat out vec2 vR; out vec3 vG; out vec4 vF;
void main() {
  vec4 c = viewMatrix * vec4(iA.xyz, 1.0); float a = iC.x, s = sin(a), k = cos(a); vec2 q = vec2(position.x * k - position.y * s, position.x * s + position.y * k); vec2 sc = vec2(1.0);
  if (iC.y > 2.5) { vec3 v = (viewMatrix * vec4(iC.z, iC.w, iB.a, 0.0)).xyz; vec2 dir = normalize(v.xy + 1e-4); float L = 1.0 + length(v.xy) * 0.10; q = dir * position.x * L + vec2(-dir.y, dir.x) * position.y * 0.55; }
  c.xy += q * iA.w; vZ = -c.z; vU = position.xy; float cell = floor(iC.z); vCell = iC.y > 2.5 ? vec2(0.0) : vec2(mod(cell, 2.0), floor(mod(cell, 4.0) / 2.0)); vC = iC.y > 2.5 ? vec4(iB.rgb, 1.0) : iB; vK = iC.y; vS = iA.w; vA = iC.w; vR = vec2(s, k); gl_Position = projectionMatrix * c;
  float d = length(iA.xyz - uGlow.xyz); vG = uGlowC.rgb * uGlow.w / (1.0 + d * d * 0.35); vec3 w = iA.xyz; vec3 f0 = applyFog(vec3(0.0), w), f1 = applyFog(vec3(1.0), w); vF = vec4(f0, f1.r - f0.r);
}`;
export const puffF = /* glsl */`precision highp float; in vec2 vU; in vec2 vCell; in vec4 vC; in float vZ, vK, vS, vA; flat in vec2 vR; in vec3 vG; in vec4 vF; out vec4 o; uniform sampler2D uPuff, uD; uniform vec4 uPn; uniform vec2 uRes; uniform vec3 uSV, uSunC, uAmb;
void main() {
  float z = texture(uD, gl_FragCoord.xy / uRes).r * 2.0 - 1.0; z = 2.0 * uPn.x * uPn.y / (uPn.y + uPn.x - z * (uPn.y - uPn.x)); if (vK > 2.5) { float r = length(vU); float a = max(0.0, 1.0 - r); if (z < vZ) discard; o = vec4(vC.rgb * a * a, 0.0); return; }
  float soft = clamp((z - vZ) / (0.15 + vS * 0.45), 0.0, 1.0) * clamp((vZ - 0.6) / 1.2, 0.0, 1.0); if (soft <= 0.0) discard; vec4 t = texture(uPuff, (vU * 0.5 + 0.5) * 0.496 + 0.002 + vCell * 0.5); float d = t.r; vec2 n2 = (t.gb * 2.0 - 1.0); n2 = vec2(n2.x * vR.y - n2.y * vR.x, n2.x * vR.x + n2.y * vR.y);
  if (vK > 0.5 && vK < 1.5) { float e = clamp(d * 1.7 - (1.0 - vA) * 0.8 * (0.4 + t.a), 0.0, 1.0); float a = e * vC.a * soft; vec3 c = vC.rgb * (0.25 + 1.6 * e * e) ; o = vec4(c * a, a * 0.35); return; }
  float a = clamp(d * 1.25 - (1.0 - vA) * 0.35 * t.a, 0.0, 1.0) * vC.a * soft; if (a < 0.002) discard; vec3 n = vec3(n2, sqrt(max(0.05, 1.0 - dot(n2, n2)))); float l = dot(normalize(n), uSV) * 0.5 + 0.5; vec3 c = vC.rgb * (uAmb * (0.62 + 0.38 * n.y) + uSunC * (0.10 + 0.9 * l * l) * (1.0 - 0.35 * d) + vG); c = c * vF.w + vF.rgb; o = vec4(c * a, a);
}`;
