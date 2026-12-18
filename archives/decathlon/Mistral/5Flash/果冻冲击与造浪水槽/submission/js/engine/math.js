// Minimal column-major matrix / vector math (WebGPU NDC z in [0,1]).
export const V3 = {
  create(x = 0, y = 0, z = 0) { return new Float32Array([x, y, z]); },
  set(o, x, y, z) { o[0] = x; o[1] = y; o[2] = z; return o; },
  copy(o, a) { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; return o; },
  add(o, a, b) { o[0] = a[0] + b[0]; o[1] = a[1] + b[1]; o[2] = a[2] + b[2]; return o; },
  sub(o, a, b) { o[0] = a[0] - b[0]; o[1] = a[1] - b[1]; o[2] = a[2] - b[2]; return o; },
  scale(o, a, s) { o[0] = a[0] * s; o[1] = a[1] * s; o[2] = a[2] * s; return o; },
  addScaled(o, a, b, s) { o[0] = a[0] + b[0] * s; o[1] = a[1] + b[1] * s; o[2] = a[2] + b[2] * s; return o; },
  dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
  cross(o, a, b) {
    const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0];
    o[0] = x; o[1] = y; o[2] = z; return o;
  },
  len(a) { return Math.hypot(a[0], a[1], a[2]); },
  norm(o, a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; o[0] = a[0] / l; o[1] = a[1] / l; o[2] = a[2] / l; return o; },
  lerp(o, a, b, t) { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; return o; },
  dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); },
};

export const M4 = {
  create() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  identity(o) { o.fill(0); o[0] = o[5] = o[10] = o[15] = 1; return o; },
  copy(o, a) { o.set(a); return o; },
  multiply(o, a, b) { // o = a * b (column-major)
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7],
      a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    for (let i = 0; i < 4; i++) {
      const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
      o[i * 4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      o[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      o[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      o[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
    }
    return o;
  },
  perspective(o, fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2);
    o.fill(0);
    o[0] = f / aspect; o[5] = f;
    o[10] = far / (near - far); o[11] = -1;
    o[14] = (far * near) / (near - far);
    return o;
  },
  ortho(o, l, r, b, t, n, f) {
    o.fill(0);
    o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = 1 / (n - f);
    o[12] = (l + r) / (l - r); o[13] = (t + b) / (b - t); o[14] = n / (n - f); o[15] = 1;
    return o;
  },
  lookAt(o, eye, target, up) {
    let z0 = eye[0] - target[0], z1 = eye[1] - target[1], z2 = eye[2] - target[2];
    let l = Math.hypot(z0, z1, z2) || 1; z0 /= l; z1 /= l; z2 /= l;
    let x0 = up[1] * z2 - up[2] * z1, x1 = up[2] * z0 - up[0] * z2, x2 = up[0] * z1 - up[1] * z0;
    l = Math.hypot(x0, x1, x2) || 1; x0 /= l; x1 /= l; x2 /= l;
    const y0 = z1 * x2 - z2 * x1, y1 = z2 * x0 - z0 * x2, y2 = z0 * x1 - z1 * x0;
    o[0] = x0; o[1] = y0; o[2] = z0; o[3] = 0;
    o[4] = x1; o[5] = y1; o[6] = z1; o[7] = 0;
    o[8] = x2; o[9] = y2; o[10] = z2; o[11] = 0;
    o[12] = -(x0 * eye[0] + x1 * eye[1] + x2 * eye[2]);
    o[13] = -(y0 * eye[0] + y1 * eye[1] + y2 * eye[2]);
    o[14] = -(z0 * eye[0] + z1 * eye[1] + z2 * eye[2]);
    o[15] = 1;
    return o;
  },
  translation(o, x, y, z) { M4.identity(o); o[12] = x; o[13] = y; o[14] = z; return o; },
  scaling(o, x, y, z) { M4.identity(o); o[0] = x; o[5] = y; o[10] = z; return o; },
  fromTRS(o, t, r /*quat [x,y,z,w]*/, s) {
    const [x, y, z, w] = r;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    o[0] = (1 - (yy + zz)) * s[0]; o[1] = (xy + wz) * s[0]; o[2] = (xz - wy) * s[0]; o[3] = 0;
    o[4] = (xy - wz) * s[1]; o[5] = (1 - (xx + zz)) * s[1]; o[6] = (yz + wx) * s[1]; o[7] = 0;
    o[8] = (xz + wy) * s[2]; o[9] = (yz - wx) * s[2]; o[10] = (1 - (xx + yy)) * s[2]; o[11] = 0;
    o[12] = t[0]; o[13] = t[1]; o[14] = t[2]; o[15] = 1;
    return o;
  },
  invert(o, a) {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7],
      a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10,
      b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12,
      b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30,
      b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return null;
    det = 1 / det;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return o;
  },
  transpose(o, a) {
    if (o === a) {
      let t;
      t = a[1]; o[1] = a[4]; o[4] = t; t = a[2]; o[2] = a[8]; o[8] = t; t = a[3]; o[3] = a[12]; o[12] = t;
      t = a[6]; o[6] = a[9]; o[9] = t; t = a[7]; o[7] = a[13]; o[13] = t; t = a[11]; o[11] = a[14]; o[14] = t;
    } else {
      o[0] = a[0]; o[1] = a[4]; o[2] = a[8]; o[3] = a[12];
      o[4] = a[1]; o[5] = a[5]; o[6] = a[9]; o[7] = a[13];
      o[8] = a[2]; o[9] = a[6]; o[10] = a[10]; o[11] = a[14];
      o[12] = a[3]; o[13] = a[7]; o[14] = a[11]; o[15] = a[15];
    }
    return o;
  },
  // normal matrix = transpose(inverse(model)) upper 3x3, stored in mat4
  normalFromModel(o, m) {
    const inv = M4.invert(M4.create(), m);
    if (!inv) { M4.identity(o); return o; }
    M4.transpose(o, inv);
    o[3] = o[7] = o[11] = 0; o[12] = o[13] = o[14] = 0; o[15] = 1;
    return o;
  },
  transformPoint(o, m, p) {
    const x = p[0], y = p[1], z = p[2];
    const w = m[3] * x + m[7] * y + m[11] * z + m[15] || 1;
    o[0] = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
    o[1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
    o[2] = (m[2] * x + m[6] * y + m[10] * z + m[14]) / w;
    return o;
  },
  transformDir(o, m, p) {
    const x = p[0], y = p[1], z = p[2];
    o[0] = m[0] * x + m[4] * y + m[8] * z;
    o[1] = m[1] * x + m[5] * y + m[9] * z;
    o[2] = m[2] * x + m[6] * y + m[10] * z;
    return o;
  },
};

// Orbit camera with smooth damping.
export class OrbitCamera {
  constructor(opts = {}) {
    this.target = V3.create(...(opts.target || [0, 1, 0]));
    this.distance = opts.distance || 6;
    this.yaw = opts.yaw ?? 0.6;
    this.pitch = opts.pitch ?? 0.35;
    this.fov = opts.fov || (50 * Math.PI / 180);
    this.minDist = opts.minDist || 1.5;
    this.maxDist = opts.maxDist || 30;
    this.minPitch = opts.minPitch ?? 0.02;
    this.maxPitch = opts.maxPitch ?? 1.45;
    // smoothed state
    this.sTarget = V3.create(...this.target);
    this.sDistance = this.distance;
    this.sYaw = this.yaw;
    this.sPitch = this.pitch;
    this.pos = V3.create();
    this.view = M4.create();
    this.proj = M4.create();
    this.viewProj = M4.create();
    this.enabled = true;
  }
  setFrom(pos, target) {
    this.target = V3.create(target[0], target[1], target[2]);
    const d = V3.sub(V3.create(), pos, target);
    this.distance = V3.len(d);
    this.yaw = Math.atan2(d[0], d[2]);
    this.pitch = Math.asin(Math.max(-1, Math.min(1, d[1] / (this.distance || 1))));
    this.snap();
  }
  snap() {
    V3.copy(this.sTarget, this.target);
    this.sDistance = this.distance; this.sYaw = this.yaw; this.sPitch = this.pitch;
    this.update(0, this.aspect || 1);
  }
  orbit(dx, dy) {
    if (!this.enabled) return;
    this.yaw -= dx * 0.005;
    this.pitch = Math.max(this.minPitch, Math.min(this.maxPitch, this.pitch + dy * 0.005));
  }
  zoom(delta) {
    if (!this.enabled) return;
    this.distance = Math.max(this.minDist, Math.min(this.maxDist, this.distance * Math.pow(1.0015, delta)));
  }
  pan(dx, dy) {
    if (!this.enabled) return;
    const s = this.distance * 0.0016;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    this.target[0] += (-cy * dx - sy * dy) * s;
    this.target[2] += (sy * dx - cy * dy) * s;
  }
  update(dt, aspect) {
    this.aspect = aspect;
    const k = dt > 0 ? 1 - Math.pow(0.001, dt) : 1;
    V3.lerp(this.sTarget, this.sTarget, this.target, k);
    this.sDistance += (this.distance - this.sDistance) * k;
    this.sYaw += (this.yaw - this.sYaw) * k;
    this.sPitch += (this.pitch - this.sPitch) * k;
    const cp = Math.cos(this.sPitch), sp = Math.sin(this.sPitch);
    this.pos[0] = this.sTarget[0] + this.sDistance * cp * Math.sin(this.sYaw);
    this.pos[1] = this.sTarget[1] + this.sDistance * sp;
    this.pos[2] = this.sTarget[2] + this.sDistance * cp * Math.cos(this.sYaw);
    M4.lookAt(this.view, this.pos, this.sTarget, [0, 1, 0]);
    M4.perspective(this.proj, this.fov, aspect, 0.05, 120);
    M4.multiply(this.viewProj, this.proj, this.view);
  }
}

// Deterministic PRNG (mulberry32)
export function makeRNG(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
