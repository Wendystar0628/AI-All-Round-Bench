// 通用工具：数学、矩阵、随机、颜色、缓动
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a || 1e-9), 0, 1); return t * t * (3 - 2 * t); };
export const deg2rad = d => d * Math.PI / 180;
export const rad2deg = r => r * 180 / Math.PI;
export const TAU = Math.PI * 2;

let _uid = 1;
export function uid(prefix = 'id') { return prefix + '_' + (_uid++).toString(36) + Math.floor(Math.random() * 1e6).toString(36); }

export function hashString(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
// 平滑一维值噪声（确定性）
export function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i;
  const h = n => { let t = Math.imul((n ^ seed) >>> 0, 2654435761) >>> 0; t ^= t >>> 15; return ((t >>> 0) / 4294967296) * 2 - 1; };
  const u = f * f * (3 - 2 * f);
  return lerp(h(i), h(i + 1), u);
}

// ---------- 向量 ----------
export const v2 = (x = 0, y = 0) => [x, y];
export const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
export const vadd = (a, b) => a.map((v, i) => v + (b[i] ?? 0));
export const vsub = (a, b) => a.map((v, i) => v - (b[i] ?? 0));
export const vmul = (a, s) => a.map(v => v * s);
export const vdot = (a, b) => a.reduce((s, v, i) => s + v * (b[i] ?? 0), 0);
export const vlen = a => Math.sqrt(vdot(a, a));
export const vnorm = a => { const l = vlen(a) || 1; return a.map(v => v / l); };
export const vlerp = (a, b, t) => a.map((v, i) => lerp(v, b[i] ?? v, t));
export const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// ---------- mat4（列主序，WebGL 风格）----------
export function m4identity() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
export function m4mul(a, b) { // a*b
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
export function m4translate(x, y, z) { const m = m4identity(); m[12] = x; m[13] = y; m[14] = z; return m; }
export function m4scale(x, y, z) { const m = m4identity(); m[0] = x; m[5] = y; m[10] = z; return m; }
export function m4rotX(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]); }
export function m4rotY(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]); }
export function m4rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]); }
export function m4perspective(fovYRad, aspect, near, far) {
  const f = 1 / Math.tan(fovYRad / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect,0,0,0, 0,f,0,0, 0,0,(far + near) * nf,-1, 0,0,2 * far * near * nf,0]);
}
export function m4ortho(l, r, b, t, n, f) {
  return new Float32Array([2/(r-l),0,0,0, 0,2/(t-b),0,0, 0,0,-2/(f-n),0, -(r+l)/(r-l),-(t+b)/(t-b),-(f+n)/(f-n),1]);
}
export function m4lookAt(eye, target, up) {
  let z = vnorm(vsub(eye, target));
  let x = vnorm(vcross(up, z));
  if (vlen(vcross(up, z)) < 1e-6) { x = vnorm(vcross([0, 0, 1], z)); }
  const y = vcross(z, x);
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -vdot(x, eye), -vdot(y, eye), -vdot(z, eye), 1
  ]);
}
export function m4invert(m) {
  const o = new Float32Array(16);
  const a00=m[0],a01=m[1],a02=m[2],a03=m[3], a10=m[4],a11=m[5],a12=m[6],a13=m[7],
        a20=m[8],a21=m[9],a22=m[10],a23=m[11], a30=m[12],a31=m[13],a32=m[14],a33=m[15];
  const b00=a00*a11-a01*a10, b01=a00*a12-a02*a10, b02=a00*a13-a03*a10,
        b03=a01*a12-a02*a11, b04=a01*a13-a03*a11, b05=a02*a13-a03*a12,
        b06=a20*a31-a21*a30, b07=a20*a32-a22*a30, b08=a20*a33-a23*a30,
        b09=a21*a32-a22*a31, b10=a21*a33-a23*a31, b11=a22*a33-a23*a32;
  let det = b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;
  if (!det) return m4identity();
  det = 1 / det;
  o[0]=(a11*b11-a12*b10+a13*b09)*det; o[1]=(a02*b10-a01*b11-a03*b09)*det;
  o[2]=(a31*b05-a32*b04+a33*b03)*det; o[3]=(a22*b04-a21*b05-a23*b03)*det;
  o[4]=(a12*b08-a10*b11-a13*b07)*det; o[5]=(a00*b11-a02*b08+a03*b07)*det;
  o[6]=(a32*b02-a30*b05-a33*b01)*det; o[7]=(a20*b05-a22*b02+a23*b01)*det;
  o[8]=(a10*b10-a11*b08+a13*b06)*det; o[9]=(a01*b08-a00*b10-a03*b06)*det;
  o[10]=(a30*b04-a31*b02+a33*b00)*det; o[11]=(a21*b02-a20*b04-a23*b00)*det;
  o[12]=(a11*b07-a10*b09-a12*b06)*det; o[13]=(a00*b09-a01*b07+a02*b06)*det;
  o[14]=(a31*b01-a30*b03-a32*b00)*det; o[15]=(a20*b03-a21*b01+a22*b00)*det;
  return o;
}
export function m4point(m, p) {
  const [x, y, z] = p;
  const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1;
  return [(m[0]*x + m[4]*y + m[8]*z + m[12]) / w, (m[1]*x + m[5]*y + m[9]*z + m[13]) / w, (m[2]*x + m[6]*y + m[10]*z + m[14]) / w];
}
export function m4dir(m, p) {
  const [x, y, z] = p;
  return [m[0]*x + m[4]*y + m[8]*z, m[1]*x + m[5]*y + m[9]*z, m[2]*x + m[6]*y + m[10]*z];
}

// ---------- 2D 仿射矩阵 [a,b,c,d,e,f]：x' = a x + c y + e; y' = b x + d y + f ----------
export function m2identity() { return [1, 0, 0, 1, 0, 0]; }
export function m2mul(m, n) { // m * n （先 n 后 m）
  return [
    m[0]*n[0] + m[2]*n[1], m[1]*n[0] + m[3]*n[1],
    m[0]*n[2] + m[2]*n[3], m[1]*n[2] + m[3]*n[3],
    m[0]*n[4] + m[2]*n[5] + m[4], m[1]*n[4] + m[3]*n[5] + m[5]
  ];
}
export function m2translate(x, y) { return [1, 0, 0, 1, x, y]; }
export function m2rotate(a) { const c = Math.cos(a), s = Math.sin(a); return [c, s, -s, c, 0, 0]; }
export function m2scale(x, y) { return [x, 0, 0, y, 0, 0]; }
export function m2apply(m, p) { return [m[0]*p[0] + m[2]*p[1] + m[4], m[1]*p[0] + m[3]*p[1] + m[5]]; }
export function m2invert(m) {
  const det = m[0]*m[3] - m[1]*m[2] || 1e-12;
  const id = 1 / det;
  return [m[3]*id, -m[1]*id, -m[2]*id, m[0]*id, (m[2]*m[5] - m[3]*m[4])*id, (m[1]*m[4] - m[0]*m[5])*id];
}
// 由 锚点/位置/缩放/旋转 组成 2D 变换
export function m2compose(anchor, position, scale, rotationDeg) {
  let m = m2translate(position[0], position[1]);
  m = m2mul(m, m2rotate(deg2rad(rotationDeg)));
  m = m2mul(m, m2scale(scale[0] / 100, scale[1] / 100));
  m = m2mul(m, m2translate(-anchor[0], -anchor[1]));
  return m;
}
// 分解 2D 仿射为 position/rotation/scale（anchor 为 0 时）
export function m2decompose(m) {
  const position = [m[4], m[5]];
  const sx = Math.hypot(m[0], m[1]);
  const rotation = rad2deg(Math.atan2(m[1], m[0]));
  const det = m[0]*m[3] - m[1]*m[2];
  const sy = det / (sx || 1e-9);
  return { position, rotation, scale: [sx * 100, sy * 100] };
}

// ---------- 颜色 ----------
export function hexToRgba(hex, alpha = 1) {
  if (Array.isArray(hex)) return hex;
  let h = (hex || '#000000').replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha];
}
export function rgbaToHex(c) {
  const f = v => clamp(Math.round(v * 255), 0, 255).toString(16).padStart(2, '0');
  return '#' + f(c[0]) + f(c[1]) + f(c[2]);
}
export function mixColor(a, b, t) { return [lerp(a[0],b[0],t), lerp(a[1],b[1],t), lerp(a[2],b[2],t), lerp(a[3]??1,b[3]??1,t)]; }

// ---------- 贝塞尔 ----------
export function cubicAt(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return u*u*u*p0 + 3*u*u*t*p1 + 3*u*t*t*p2 + t*t*t*p3;
}
export function cubicDAt(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return 3*u*u*(p1-p0) + 6*u*t*(p2-p1) + 3*t*t*(p3-p2);
}

// ---------- 时间格式 ----------
export function formatTime(sec, fps) {
  const sign = sec < 0 ? '-' : '';
  sec = Math.abs(sec);
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const f = Math.floor((sec - Math.floor(sec)) * fps + 1e-6);
  return `${sign}${m}:${String(s).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
}

export function deepClone(o) {
  if (typeof structuredClone === 'function') { try { return structuredClone(o); } catch (e) {} }
  return JSON.parse(JSON.stringify(o));
}
