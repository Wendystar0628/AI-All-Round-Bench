// Core math library: vectors, 4x4 column-major matrices, easing, bezier, raycasting

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;
export const EPS = 1e-6;

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

// Generic lerp for numbers, vectors, arrays, or Bezier contour objects (`{ closed, points: [{p, in, out}] }`)
export function lerpValue(a, b, t) {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t;
  if (Array.isArray(a) && Array.isArray(b)) {
    const len = Math.max(a.length, b.length);
    const out = new Array(len);
    for (let i = 0; i < len; i++) {
      if (i < a.length && i < b.length) {
        out[i] = lerpValue(a[i], b[i], t);
      } else {
        out[i] = i < a.length ? a[i] : b[i];
      }
    }
    return out;
  }
  if (
    a && b && typeof a === 'object' && typeof b === 'object' &&
    Array.isArray(a.points) && Array.isArray(b.points) &&
    a.points.length === b.points.length
  ) {
    return {
      closed: a.closed !== false,
      points: a.points.map((pa, i) => {
        const pb = b.points[i];
        return {
          p: lerpValue(pa.p, pb.p, t),
          in: lerpValue(pa.in || [0, 0], pb.in || [0, 0], t),
          out: lerpValue(pa.out || [0, 0], pb.out || [0, 0], t),
        };
      }),
    };
  }
  return t < 0.5 ? a : b;
}

// Vec3 helpers
export const v3 = {
  create: (x = 0, y = 0, z = 0) => [x, y, z],
  clone: (a) => [a[0], a[1], a[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  mul: (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  lenSq: (a) => a[0] * a[0] + a[1] * a[1] + a[2] * a[2],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]);
    return l > 1e-8 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 1];
  },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};

// Vec2 helpers
export const v2 = {
  create: (x = 0, y = 0) => [x, y],
  add: (a, b) => [a[0] + b[0], a[1] + b[1]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
  scale: (a, s) => [a[0] * s, a[1] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1],
  cross: (a, b) => a[0] * b[1] - a[1] * b[0],
  len: (a) => Math.hypot(a[0], a[1]),
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]),
  norm: (a) => {
    const l = Math.hypot(a[0], a[1]);
    return l > 1e-8 ? [a[0] / l, a[1] / l] : [1, 0];
  },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
};

// Column-major 4x4 matrix (WebGL convention)
export const m4 = {
  identity: () => new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]),
  clone: (m) => new Float32Array(m),
  mul: (a, b, out = new Float32Array(16)) => {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

    for (let i = 0; i < 4; i++) {
      const b0 = b[i * 4];
      const b1 = b[i * 4 + 1];
      const b2 = b[i * 4 + 2];
      const b3 = b[i * 4 + 3];
      out[i * 4]     = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
      out[i * 4 + 1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
      out[i * 4 + 2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
      out[i * 4 + 3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
    }
    return out;
  },
  translate: (x, y, z) => {
    const m = m4.identity();
    m[12] = x; m[13] = y; m[14] = z;
    return m;
  },
  scale: (x, y, z) => {
    const m = m4.identity();
    m[0] = x; m[5] = y; m[10] = z;
    return m;
  },
  rotateX: (rad) => {
    const c = Math.cos(rad), s = Math.sin(rad);
    return new Float32Array([
      1, 0, 0, 0,
      0, c, s, 0,
      0, -s, c, 0,
      0, 0, 0, 1,
    ]);
  },
  rotateY: (rad) => {
    const c = Math.cos(rad), s = Math.sin(rad);
    return new Float32Array([
      c, 0, -s, 0,
      0, 1, 0, 0,
      s, 0, c, 0,
      0, 0, 0, 1,
    ]);
  },
  rotateZ: (rad) => {
    const c = Math.cos(rad), s = Math.sin(rad);
    return new Float32Array([
      c, s, 0, 0,
      -s, c, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ]);
  },
  // T(pos) * Rz * Ry * Rx * S(scale) * T(-anchor)
  composeAE: (pos, anchor, scale, rotDeg) => {
    const tPos = m4.translate(pos[0], pos[1], pos[2] ?? 0);
    const rZ = m4.rotateZ((rotDeg[2] ?? 0) * DEG2RAD);
    const rY = m4.rotateY((rotDeg[1] ?? 0) * DEG2RAD);
    const rX = m4.rotateX((rotDeg[0] ?? 0) * DEG2RAD);
    const sc = m4.scale(scale[0], scale[1], scale[2] ?? 1);
    const tAnc = m4.translate(-(anchor[0] ?? 0), -(anchor[1] ?? 0), -(anchor[2] ?? 0));
    let m = m4.mul(tPos, rZ);
    m = m4.mul(m, rY);
    m = m4.mul(m, rX);
    m = m4.mul(m, sc);
    m = m4.mul(m, tAnc);
    return m;
  },
  decomposeTRS: (m) => {
    const tx = m[12], ty = m[13], tz = m[14];
    const sx = Math.hypot(m[0], m[1], m[2]) || 1;
    const sy = Math.hypot(m[4], m[5], m[6]) || 1;
    const sz = Math.hypot(m[8], m[9], m[10]) || 1;
    // Check handedness (det of upper 3x3)
    const det =
      m[0] * (m[5] * m[10] - m[6] * m[9]) -
      m[4] * (m[1] * m[10] - m[2] * m[9]) +
      m[8] * (m[1] * m[6] - m[2] * m[5]);
    const signX = det < 0 ? -1 : 1;
    const r00 = m[0] / (sx * signX), r01 = m[1] / (sx * signX), r02 = m[2] / (sx * signX);
    const r10 = m[4] / sy, r11 = m[5] / sy, r12 = m[6] / sy;
    const r20 = m[8] / sz, r21 = m[9] / sz, r22 = m[10] / sz;
    // Matches Rz * Ry * Rx
    const syRot = clamp(-r02, -1, 1);
    const ry = Math.asin(syRot);
    let rx = 0, rz = 0;
    if (Math.abs(Math.cos(ry)) > 1e-5) {
      rx = Math.atan2(r12, r22);
      rz = Math.atan2(r01, r00);
    } else {
      rx = Math.atan2(-r21, r11);
      rz = 0;
    }
    return {
      pos: [tx, ty, tz],
      scale: [sx * signX, sy, sz],
      rotDeg: [rx * RAD2DEG, ry * RAD2DEG, rz * RAD2DEG],
    };
  },
  invert: (m) => {
    const inv = new Float32Array(16);
    inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
    inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
    inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
    inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
    inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
    inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
    inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
    inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
    inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
    inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
    inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
    inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
    inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
    inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
    inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
    inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];

    let det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
    if (Math.abs(det) < 1e-12) return m4.identity();
    det = 1 / det;
    for (let i = 0; i < 16; i++) inv[i] *= det;
    return inv;
  },
  normalMatrix3: (m) => {
    const inv = m4.invert(m);
    // Transpose of upper 3x3 of inverse
    return new Float32Array([
      inv[0], inv[4], inv[8],
      inv[1], inv[5], inv[9],
      inv[2], inv[6], inv[10],
    ]);
  },
  perspective: (fovDeg, aspect, near, far) => {
    const f = 1 / Math.tan((fovDeg * DEG2RAD) * 0.5);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ]);
  },
  ortho: (left, right, bottom, top, near, far) => {
    const lr = 1 / (left - right);
    const bt = 1 / (bottom - top);
    const nf = 1 / (near - far);
    return new Float32Array([
      -2 * lr, 0, 0, 0,
      0, -2 * bt, 0, 0,
      0, 0, 2 * nf, 0,
      (left + right) * lr, (top + bottom) * bt, (far + near) * nf, 1,
    ]);
  },
  lookAt: (eye, target, up = [0, 1, 0]) => {
    let zx = eye[0] - target[0];
    let zy = eye[1] - target[1];
    let zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz);
    if (len < 1e-8) { zx = 0; zy = 0; zz = 1; } else { zx /= len; zy /= len; zz /= len; }

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz);
    if (len < 1e-8) {
      const alt = Math.abs(zy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      xx = alt[1] * zz - alt[2] * zy;
      xy = alt[2] * zx - alt[0] * zz;
      xz = alt[0] * zy - alt[1] * zx;
      len = Math.hypot(xx, xy, xz) || 1;
    }
    xx /= len; xy /= len; xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1,
    ]);
  },
  transformPoint: (m, p) => {
    const x = p[0], y = p[1], z = p[2] ?? 0;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    const iw = Math.abs(w) > 1e-8 ? 1 / w : 1;
    return [
      (m[0] * x + m[4] * y + m[8] * z + m[12]) * iw,
      (m[1] * x + m[5] * y + m[9] * z + m[13]) * iw,
      (m[2] * x + m[6] * y + m[10] * z + m[14]) * iw,
    ];
  },
  transformVec: (m, v) => {
    const x = v[0], y = v[1], z = v[2] ?? 0;
    return [
      m[0] * x + m[4] * y + m[8] * z,
      m[1] * x + m[5] * y + m[9] * z,
      m[2] * x + m[6] * y + m[10] * z,
    ];
  },
  project: (vp, p, width, height) => {
    const x = p[0], y = p[1], z = p[2] ?? 0;
    const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
    const cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
    const cz = vp[2] * x + vp[6] * y + vp[10] * z + vp[14];
    const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
    if (cw <= 1e-5) return null;
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    const ndcZ = cz / cw;
    return {
      x: (ndcX * 0.5 + 0.5) * width,
      y: (0.5 - ndcY * 0.5) * height,
      z: ndcZ,
      w: cw,
    };
  },
  unprojectRay: (invVP, px, py, width, height) => {
    const nx = (px / width) * 2 - 1;
    const ny = 1 - (py / height) * 2;
    const pNear = m4.transformPoint(invVP, [nx, ny, -1]);
    const pFar = m4.transformPoint(invVP, [nx, ny, 1]);
    return {
      origin: pNear,
      dir: v3.norm(v3.sub(pFar, pNear)),
    };
  },
};

// 1D Cubic Bezier evaluation & solver for temporal easing
export function cubicBezier1D(p0, p1, p2, p3, u) {
  const mu = 1 - u;
  return mu * mu * mu * p0 + 3 * mu * mu * u * p1 + 3 * mu * u * u * p2 + u * u * u * p3;
}

export function cubicBezier1DDeriv(p0, p1, p2, p3, u) {
  const mu = 1 - u;
  return 3 * mu * mu * (p1 - p0) + 6 * mu * u * (p2 - p1) + 3 * u * u * (p3 - p2);
}

// Solve x(u) = targetX for u in [0,1] using Newton + bisection
export function solveCubicBezierU(x1, x2, targetX) {
  const x = clamp(targetX, 0, 1);
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let u = x;
  for (let i = 0; i < 8; i++) {
    const err = cubicBezier1D(0, x1, x2, 1, u) - x;
    if (Math.abs(err) < 1e-6) return u;
    const d = cubicBezier1DDeriv(0, x1, x2, 1, u);
    if (Math.abs(d) < 1e-6) break;
    u = clamp(u - err / d, 0, 1);
  }
  let lo = 0, hi = 1;
  u = x;
  for (let i = 0; i < 16; i++) {
    const val = cubicBezier1D(0, x1, x2, 1, u);
    if (Math.abs(val - x) < 1e-6) return u;
    if (val < x) lo = u;
    else hi = u;
    u = 0.5 * (lo + hi);
  }
  return u;
}

// Evaluate generic N-D cubic bezier point
export function cubicBezierPoint(p0, p1, p2, p3, u) {
  const mu = 1 - u;
  const b0 = mu * mu * mu;
  const b1 = 3 * mu * mu * u;
  const b2 = 3 * mu * u * u;
  const b3 = u * u * u;
  const out = new Array(p0.length);
  for (let i = 0; i < p0.length; i++) {
    out[i] = b0 * (p0[i] ?? 0) + b1 * (p1[i] ?? 0) + b2 * (p2[i] ?? 0) + b3 * (p3[i] ?? 0);
  }
  return out;
}

export function cubicBezierTangent(p0, p1, p2, p3, u) {
  const mu = 1 - u;
  const a0 = 3 * mu * mu;
  const a1 = 6 * mu * u;
  const a2 = 3 * u * u;
  const out = new Array(p0.length);
  for (let i = 0; i < p0.length; i++) {
    out[i] = a0 * ((p1[i] ?? 0) - (p0[i] ?? 0)) +
             a1 * ((p2[i] ?? 0) - (p1[i] ?? 0)) +
             a2 * ((p3[i] ?? 0) - (p2[i] ?? 0));
  }
  return out;
}

// Moller-Trumbore ray-triangle intersection (returns distance t or null)
export function rayTriangle(origin, dir, a, b, c, doubleSided = true) {
  const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
  const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
  const px = dir[1] * e2z - dir[2] * e2y;
  const py = dir[2] * e2x - dir[0] * e2z;
  const pz = dir[0] * e2y - dir[1] * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (doubleSided ? Math.abs(det) < 1e-8 : det < 1e-8) return null;
  const invDet = 1 / det;
  const tx = origin[0] - a[0], ty = origin[1] - a[1], tz = origin[2] - a[2];
  const u = (tx * px + ty * py + tz * pz) * invDet;
  if (u < 0 || u > 1) return null;
  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = (dir[0] * qx + dir[1] * qy + dir[2] * qz) * invDet;
  if (v < 0 || u + v > 1) return null;
  const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
  if (t > 1e-5) {
    // Geometric face normal
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz) || 1;
    return { t, u, v, normal: [nx / nl, ny / nl, nz / nl] };
  }
  return null;
}

export function rayPlane(origin, dir, point, normal) {
  const denom = v3.dot(dir, normal);
  if (Math.abs(denom) < 1e-7) return null;
  const t = v3.dot(v3.sub(point, origin), normal) / denom;
  if (t < 0) return null;
  return {
    t,
    point: v3.add(origin, v3.scale(dir, t)),
  };
}
