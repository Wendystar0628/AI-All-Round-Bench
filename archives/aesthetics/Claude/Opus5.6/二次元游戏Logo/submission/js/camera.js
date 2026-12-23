// 相机：版面坐标（x 右、y 下、z 朝向观众）→ 屏幕像素。平视时就是一次缩放，转起来带透视。
const mul = (a, b) => {
  const o = new Array(16).fill(0);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c];
  return o;
};
const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
const S = (x, y) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const RY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1]; };
const RX = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1]; };

export class Cam {
  constructor(o = {}) {
    Object.assign(this, { cx: 0, cy: 0, zoom: 1, px: 0, py: 0, rx: 0, ry: 0, f: 3600, W: 1, H: 1 }, o);
    this.view = mul(RX(this.rx), mul(RY(this.ry), T(-this.cx, -this.cy, 0)));
  }

  // 屏幕像素；k 是这一点处 1 个版面单位等于多少像素
  project(x, y, z = 0) {
    const v = this.view;
    const X = v[0] * x + v[1] * y + v[2] * z + v[3], Y = v[4] * x + v[5] * y + v[6] * z + v[7], Z = v[8] * x + v[9] * y + v[10] * z + v[11];
    const k = this.zoom / (1 - Z / this.f);
    return [this.px + X * k, this.py + Y * k, k];
  }

  // 给 WebGL 的矩阵（列主序）。m：这一层自己的变换 {dx,dy,z,rx,sx,sy,ox,oy}，绕 (ox,oy) 转和缩放
  matrix(m) {
    let M = this.view;
    if (m) {
      const ox = m.ox ?? 0, oy = m.oy ?? 0;
      M = mul(M, mul(T(ox + (m.dx || 0), oy + (m.dy || 0), m.z || 0), mul(RX(m.rx || 0), mul(S(m.sx ?? 1, m.sy ?? 1), T(-ox, -oy, 0)))));
    }
    const { zoom, px, py, W, H, f } = this;
    // w = 1 - Z/f ；x = (px·w + X·zoom)·2/W - w ；y = w - (py·w + Y·zoom)·2/H
    const P = [
      zoom * 2 / W, 0, -(px * 2 / W - 1) / f, px * 2 / W - 1,
      0, -zoom * 2 / H, -(1 - py * 2 / H) / f, 1 - py * 2 / H,
      0, 0, 0, 0,
      0, 0, -1 / f, 1];
    const R = mul(P, M);
    const o = new Float32Array(16);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = R[r * 4 + c];
    return o;
  }
}
