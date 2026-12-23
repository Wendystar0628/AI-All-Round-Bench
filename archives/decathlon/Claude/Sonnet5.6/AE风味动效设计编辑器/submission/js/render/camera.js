// 摄像机矩阵：与画布辅助元素、点选共用同一投影
import { sub3, add3, scale3, dot3, cross3, norm3, len3, DEG } from '../core/math.js';

export function defaultCameraState(comp) {
  const zoom = (comp.width * 50) / 36;
  return { pos: [comp.width / 2, comp.height / 2, -zoom], poi: [comp.width / 2, comp.height / 2, 0], roll: 0, fov: (2 * Math.atan(comp.width / 2 / zoom)) / DEG, focus: zoom, aperture: 0 };
}

export function makeCamera(state, compW, compH, { lens = [0, 0], jitter = [0, 0], targetW = compW, targetH = compH, near = 10, far = 40000 } = {}) {
  const pos = state.pos;
  let f = sub3(state.poi, pos);
  f = len3(f) < 1e-6 ? [0, 0, 1] : norm3(f);
  let r = cross3(f, [0, -1, 0]);
  if (len3(r) < 1e-4) r = cross3(f, [0, 0, 1]);
  r = norm3(r);
  let d = cross3(f, r);
  if (state.roll) {
    const c = Math.cos(state.roll), s = Math.sin(state.roll);
    const r2 = add3(scale3(r, c), scale3(d, s));
    d = add3(scale3(d, c), scale3(r, -s));
    r = r2;
  }
  const zoom = compW / 2 / Math.tan((Math.max(1, Math.min(170, state.fov)) * DEG) / 2);
  const focus = Math.max(1, state.focus || zoom);
  const ox = (lens[0] * (state.aperture || 0)) / 2, oy = (lens[1] * (state.aperture || 0)) / 2;
  const eye = add3(add3(pos, scale3(r, ox)), scale3(d, oy));
  const R = [r[0], r[1], r[2], -dot3(r, eye)];
  const D = [d[0], d[1], d[2], -dot3(d, eye)];
  const F = [f[0], f[1], f[2], -dot3(f, eye)];
  const sx = (2 * zoom) / compW, sy = (2 * zoom) / compH;
  const A = (far + near) / (far - near), B = (-2 * far * near) / (far - near);
  const row0 = R.map((v, i) => sx * (v + (ox / focus) * F[i]));
  const row1 = D.map((v, i) => -sy * (v + (oy / focus) * F[i]));
  const row2 = F.map((v, i) => A * v + (i === 3 ? B : 0));
  const row3 = F.slice();
  const jx = (2 * jitter[0]) / targetW, jy = (2 * jitter[1]) / targetH;
  for (let i = 0; i < 4; i++) { row0[i] += jx * row3[i]; row1[i] += jy * row3[i]; }
  const vp = new Float32Array(16);
  [row0, row1, row2, row3].forEach((row, ri) => { for (let c = 0; c < 4; c++) vp[c * 4 + ri] = row[c]; });
  return {
    vp, eye, r, d, f, zoom, near, far, compW, compH, pos,
    // 世界点 → 合成像素坐标 [x, y, 前向距离]
    project(p) {
      const q = sub3(p, pos);
      const zc = dot3(q, f);
      const k = zoom / Math.max(near * 0.1, zc);
      return [compW / 2 + dot3(q, r) * k, compH / 2 + dot3(q, d) * k, zc];
    },
    // 合成像素 → 世界射线
    ray(x, y) {
      const dx = (x - compW / 2) / zoom, dy = (y - compH / 2) / zoom;
      const dir = norm3(add3(add3(f, scale3(r, dx)), scale3(d, dy)));
      return { o: pos.slice(), d: dir };
    },
    // 合成像素 + 前向距离 → 世界点
    unproject(x, y, zc) {
      const dx = (x - compW / 2) / zoom, dy = (y - compH / 2) / zoom;
      return add3(pos, add3(add3(scale3(f, zc), scale3(r, dx * zc)), scale3(d, dy * zc)));
    },
  };
}
