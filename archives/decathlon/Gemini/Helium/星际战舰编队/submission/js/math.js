(function (root) {
  'use strict';

  const App = (root.StarshipApp = root.StarshipApp || {});

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0 || 1e-6), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function smootherstep(e0, e1, x) {
    const t = clamp((x - e0) / (e1 - e0 || 1e-6), 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash3(ix, iy, iz, seed) {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647) + Math.imul(seed || 0, 1274126177);
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function noise3(x, y, z, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fy = y - iy;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const uz = fz * fz * (3 - 2 * fz);
    const n000 = hash3(ix, iy, iz, seed);
    const n100 = hash3(ix + 1, iy, iz, seed);
    const n010 = hash3(ix, iy + 1, iz, seed);
    const n110 = hash3(ix + 1, iy + 1, iz, seed);
    const n001 = hash3(ix, iy, iz + 1, seed);
    const n101 = hash3(ix + 1, iy, iz + 1, seed);
    const n011 = hash3(ix, iy + 1, iz + 1, seed);
    const n111 = hash3(ix + 1, iy + 1, iz + 1, seed);
    const x00 = lerp(n000, n100, ux);
    const x10 = lerp(n010, n110, ux);
    const x01 = lerp(n001, n101, ux);
    const x11 = lerp(n011, n111, ux);
    return lerp(lerp(x00, x10, uy), lerp(x01, x11, uy), uz);
  }

  function fbm3(x, y, z, octaves, seed) {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      val += amp * noise3(x * freq, y * freq, z * freq, (seed || 0) + i * 101);
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return val / (norm || 1);
  }

  function v3(x, y, z) {
    return [x || 0, y || 0, z || 0];
  }

  function v3Add(a, b) {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  }

  function v3Sub(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  }

  function v3Scale(a, s) {
    return [a[0] * s, a[1] * s, a[2] * s];
  }

  function v3Lerp(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }

  function v3Dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function v3Cross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }

  function v3Len(a) {
    return Math.hypot(a[0], a[1], a[2]);
  }

  function v3Norm(a) {
    const l = Math.hypot(a[0], a[1], a[2]);
    return l > 1e-8 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 1];
  }

  function v3Dist(a, b) {
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  }

  function m4Identity(out) {
    const m = out || new Float32Array(16);
    m.fill(0);
    m[0] = m[5] = m[10] = m[15] = 1;
    return m;
  }

  function m4Mul(a, b, out) {
    const o = out || new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4 + 0];
      const b1 = b[c * 4 + 1];
      const b2 = b[c * 4 + 2];
      const b3 = b[c * 4 + 3];
      o[c * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return o;
  }

  function m4Perspective(fovRad, aspect, near, far, out) {
    const o = out || new Float32Array(16);
    o.fill(0);
    const f = 1.0 / Math.tan(fovRad * 0.5);
    const nf = 1 / (near - far);
    o[0] = f / aspect;
    o[5] = f;
    o[10] = (far + near) * nf;
    o[11] = -1;
    o[14] = 2 * far * near * nf;
    return o;
  }

  function m4Ortho(l, r, b, t, n, f, out) {
    const o = out || new Float32Array(16);
    o.fill(0);
    o[0] = 2 / (r - l);
    o[5] = 2 / (t - b);
    o[10] = -2 / (f - n);
    o[12] = -(r + l) / (r - l);
    o[13] = -(t + b) / (t - b);
    o[14] = -(f + n) / (f - n);
    o[15] = 1;
    return o;
  }

  function m4LookAt(eye, target, up, out) {
    const o = out || new Float32Array(16);
    let zx = eye[0] - target[0];
    let zy = eye[1] - target[1];
    let zz = eye[2] - target[2];
    let zl = Math.hypot(zx, zy, zz) || 1;
    zx /= zl; zy /= zl; zz /= zl;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    let xl = Math.hypot(xx, xy, xz);
    if (xl < 1e-6) {
      xx = 1; xy = 0; xz = 0;
    } else {
      xx /= xl; xy /= xl; xz /= xl;
    }

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
    o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
    o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
    o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    o[15] = 1;
    return o;
  }

  function m4ComposeTRS(pos, rx, ry, rz, sx, sy, sz, out) {
    const o = out || new Float32Array(16);
    const cx = Math.cos(rx), sinx = Math.sin(rx);
    const cy = Math.cos(ry), siny = Math.sin(ry);
    const cz = Math.cos(rz), sinz = Math.sin(rz);
    // R = Ry * Rx * Rz (yaw -> pitch -> roll)
    const r00 = cy * cz + siny * sinx * sinz;
    const r01 = cz * siny * sinx - cy * sinz;
    const r02 = siny * cx;
    const r10 = cx * sinz;
    const r11 = cx * cz;
    const r12 = -sinx;
    const r20 = cy * sinx * sinz - siny * cz;
    const r21 = siny * sinz + cy * sinx * cz;
    const r22 = cy * cx;

    const ux = sx === undefined ? 1 : sx;
    const uy = sy === undefined ? ux : sy;
    const uz = sz === undefined ? ux : sz;

    o[0] = r00 * ux; o[1] = r10 * ux; o[2] = r20 * ux; o[3] = 0;
    o[4] = r01 * uy; o[5] = r11 * uy; o[6] = r21 * uy; o[7] = 0;
    o[8] = r02 * uz; o[9] = r12 * uz; o[10] = r22 * uz; o[11] = 0;
    o[12] = pos[0]; o[13] = pos[1]; o[14] = pos[2]; o[15] = 1;
    return o;
  }

  function m4FromBasis(pos, right, up, forward, scale, out) {
    const o = out || new Float32Array(16);
    const s = scale === undefined ? 1 : scale;
    o[0] = right[0] * s; o[1] = right[1] * s; o[2] = right[2] * s; o[3] = 0;
    o[4] = up[0] * s; o[5] = up[1] * s; o[6] = up[2] * s; o[7] = 0;
    o[8] = forward[0] * s; o[9] = forward[1] * s; o[10] = forward[2] * s; o[11] = 0;
    o[12] = pos[0]; o[13] = pos[1]; o[14] = pos[2]; o[15] = 1;
    return o;
  }

  function m4TransformPoint(m, p) {
    return [
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
    ];
  }

  function m4TransformDir(m, d) {
    return [
      m[0] * d[0] + m[4] * d[1] + m[8] * d[2],
      m[1] * d[0] + m[5] * d[1] + m[9] * d[2],
      m[2] * d[0] + m[6] * d[1] + m[10] * d[2]
    ];
  }

  function m4InvertRigid(m, out) {
    const o = out || new Float32Array(16);
    o[0] = m[0]; o[1] = m[4]; o[2] = m[8]; o[3] = 0;
    o[4] = m[1]; o[5] = m[5]; o[6] = m[9]; o[7] = 0;
    o[8] = m[2]; o[9] = m[6]; o[10] = m[10]; o[11] = 0;
    const tx = m[12], ty = m[13], tz = m[14];
    o[12] = -(o[0] * tx + o[4] * ty + o[8] * tz);
    o[13] = -(o[1] * tx + o[5] * ty + o[9] * tz);
    o[14] = -(o[2] * tx + o[6] * ty + o[10] * tz);
    o[15] = 1;
    return o;
  }

  function m4Invert(m, out) {
    const o = out || new Float32Array(16);
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
    const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
    const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
    const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    const b00 = a00 * a11 - a01 * a10;
    const b01 = a00 * a12 - a02 * a10;
    const b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11;
    const b04 = a01 * a13 - a03 * a11;
    const b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30;
    const b07 = a20 * a32 - a22 * a30;
    const b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31;
    const b10 = a21 * a33 - a23 * a31;
    const b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (Math.abs(det) < 1e-12) return m4Identity(o);
    det = 1.0 / det;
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
  }

  // Evaluate piecewise cubic Hermite keyframe curve (supports smooth continuous C1 motion and exact loop!)
  function evalTrack(keys, t) {
    if (t <= keys[0].t) return keys[0].v.slice();
    const last = keys[keys.length - 1];
    if (t >= last.t) return last.v.slice();
    let idx = 0;
    for (let i = 0; i < keys.length - 1; i++) {
      if (t >= keys[i].t && t <= keys[i + 1].t) {
        idx = i;
        break;
      }
    }
    const k0 = keys[idx];
    const k1 = keys[idx + 1];
    const dt = k1.t - k0.t;
    const u = clamp((t - k0.t) / (dt || 1e-6), 0, 1);
    const dim = k0.v.length;
    const out = new Array(dim);

    // Estimate tangents via Catmull-Rom / non-uniform finite difference unless explicit tangent provided
    const km1 = idx > 0 ? keys[idx - 1] : null;
    const kp2 = idx + 2 < keys.length ? keys[idx + 2] : null;
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;

    for (let d = 0; d < dim; d++) {
      let m0, m1;
      if (k0.outT) m0 = k0.outT[d] * dt;
      else if (k0.tan) m0 = k0.tan[d] * dt;
      else if (km1) m0 = ((k1.v[d] - km1.v[d]) / (k1.t - km1.t || 1e-6)) * dt;
      else m0 = k1.v[d] - k0.v[d];

      if (k1.inT) m1 = k1.inT[d] * dt;
      else if (k1.tan) m1 = k1.tan[d] * dt;
      else if (kp2) m1 = ((kp2.v[d] - k0.v[d]) / (kp2.t - k0.t || 1e-6)) * dt;
      else m1 = k1.v[d] - k0.v[d];

      out[d] = h00 * k0.v[d] + h10 * m0 + h01 * k1.v[d] + h11 * m1;
    }
    return out;
  }

  function evalScalarTrack(keys, t) {
    if (t <= keys[0].t) return keys[0].v;
    const last = keys[keys.length - 1];
    if (t >= last.t) return last.v;
    for (let i = 0; i < keys.length - 1; i++) {
      if (t >= keys[i].t && t <= keys[i + 1].t) {
        const u = smoothstep(keys[i].t, keys[i + 1].t, t);
        return lerp(keys[i].v, keys[i + 1].v, u);
      }
    }
    return last.v;
  }

  function bezier3(p0, p1, p2, p3, t) {
    const it = 1 - t;
    const a = it * it * it;
    const b = 3 * it * it * t;
    const c = 3 * it * t * t;
    const d = t * t * t;
    return [
      a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
      a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
      a * p0[2] + b * p1[2] + c * p2[2] + d * p3[2]
    ];
  }

  function bezier3Tan(p0, p1, p2, p3, t) {
    const it = 1 - t;
    const a = 3 * it * it;
    const b = 6 * it * t;
    const c = 3 * t * t;
    return v3Norm([
      a * (p1[0] - p0[0]) + b * (p2[0] - p1[0]) + c * (p3[0] - p2[0]),
      a * (p1[1] - p0[1]) + b * (p2[1] - p1[1]) + c * (p3[1] - p2[1]),
      a * (p1[2] - p0[2]) + b * (p2[2] - p1[2]) + c * (p3[2] - p2[2])
    ]);
  }

  App.Math = {
    clamp, lerp, smoothstep, smootherstep, mulberry32, hash3, noise3, fbm3,
    v3, v3Add, v3Sub, v3Scale, v3Lerp, v3Dot, v3Cross, v3Len, v3Norm, v3Dist,
    m4Identity, m4Mul, m4Perspective, m4Ortho, m4LookAt, m4ComposeTRS, m4FromBasis,
    m4TransformPoint, m4TransformDir, m4InvertRigid, m4Invert,
    evalTrack, evalScalarTrack, bezier3, bezier3Tan
  };
})(window);
