// 分块体素网格（32³ 分块；整块同材质时用单值表示）以及造型原语
import { hash3 } from '../core/math.js';
export const CS = 32, CS3 = CS * CS * CS;

export class VoxelGrid {
  constructor(x0, y0, z0, x1, y1, z1) {
    this.ox = x0; this.oy = y0; this.oz = z0;
    this.nx = x1 - x0; this.ny = y1 - y0; this.nz = z1 - z0;
    this.cx = Math.ceil(this.nx / CS); this.cy = Math.ceil(this.ny / CS); this.cz = Math.ceil(this.nz / CS);
    this.chunks = new Array(this.cx * this.cy * this.cz).fill(0);
  }
  _arr(i) {
    let c = this.chunks[i];
    if (typeof c === 'number') { const a = new Uint8Array(CS3); if (c) a.fill(c); this.chunks[i] = a; return a; }
    return c;
  }
  // 局部格坐标读取（越界为空）
  getL(x, y, z) {
    if (x < 0 || y < 0 || z < 0 || x >= this.nx || y >= this.ny || z >= this.nz) return 0;
    const c = this.chunks[(x >> 5) + this.cx * ((y >> 5) + this.cy * (z >> 5))];
    return typeof c === 'number' ? c : c[(x & 31) + CS * ((y & 31) + CS * (z & 31))];
  }
  get(x, y, z) { return this.getL(Math.floor(x) - this.ox, Math.floor(y) - this.oy, Math.floor(z) - this.oz); }
  set(x, y, z, m) {
    x = Math.floor(x) - this.ox; y = Math.floor(y) - this.oy; z = Math.floor(z) - this.oz;
    if (x < 0 || y < 0 || z < 0 || x >= this.nx || y >= this.ny || z >= this.nz) return;
    const i = (x >> 5) + this.cx * ((y >> 5) + this.cy * (z >> 5));
    const c = this.chunks[i];
    if (c === m) return;
    this._arr(i)[(x & 31) + CS * ((y & 31) + CS * (z & 31))] = m;
  }
  // 世界坐标盒 [x0,x1) × [y0,y1) × [z0,z1)
  box(x0, y0, z0, x1, y1, z1, m) {
    x0 = Math.max(0, Math.round(x0) - this.ox); x1 = Math.min(this.nx, Math.round(x1) - this.ox);
    y0 = Math.max(0, Math.round(y0) - this.oy); y1 = Math.min(this.ny, Math.round(y1) - this.oy);
    z0 = Math.max(0, Math.round(z0) - this.oz); z1 = Math.min(this.nz, Math.round(z1) - this.oz);
    if (x0 >= x1 || y0 >= y1 || z0 >= z1) return this;
    for (let kz = z0 >> 5; kz <= (z1 - 1) >> 5; kz++)
      for (let ky = y0 >> 5; ky <= (y1 - 1) >> 5; ky++)
        for (let kx = x0 >> 5; kx <= (x1 - 1) >> 5; kx++) {
          const bx = kx * CS, by = ky * CS, bz = kz * CS;
          const ax0 = Math.max(x0 - bx, 0), ax1 = Math.min(x1 - bx, CS);
          const ay0 = Math.max(y0 - by, 0), ay1 = Math.min(y1 - by, CS);
          const az0 = Math.max(z0 - bz, 0), az1 = Math.min(z1 - bz, CS);
          const i = kx + this.cx * (ky + this.cy * kz);
          if (ax0 === 0 && ax1 === CS && ay0 === 0 && ay1 === CS && az0 === 0 && az1 === CS) { this.chunks[i] = m; continue; }
          if (this.chunks[i] === m) continue;
          const a = this._arr(i);
          for (let z = az0; z < az1; z++)
            for (let y = ay0; y < ay1; y++) {
              const off = CS * (y + CS * z);
              a.fill(m, off + ax0, off + ax1);
            }
        }
    return this;
  }
  // 左右镜像盒
  mbox(x0, y0, z0, x1, y1, z1, m) { this.box(x0, y0, z0, x1, y1, z1, m); this.box(-x1, y0, z0, -x0, y1, z1, m); return this; }

  // 沿 Z 放样：fn(z) => {hw, y0, y1, ct, cb, cx}；ct/cb 为上下 45° 阶梯倒角
  loft(z0, z1, fn, m, mirror = false) {
    for (let z = Math.round(z0); z < Math.round(z1); z++) {
      const s = fn(z);
      if (!s) continue;
      const cx = s.cx || 0, ct = s.ct || 0, cb = s.cb || 0, Y0 = Math.round(s.y0), Y1 = Math.round(s.y1);
      for (let y = Y0; y < Y1; y++) {
        const w = Math.round(s.hw - Math.max(0, ct - (Y1 - 1 - y)) - Math.max(0, cb - (y - Y0)));
        if (w <= 0) continue;
        this.box(cx - w, y, z, cx + w, y + 1, z + 1, m);
        if (mirror) this.box(-cx - w, y, z, -cx + w, y + 1, z + 1, m);
      }
    }
    return this;
  }
  // 倒角盒：沿 Z 方向的 8 边形截面
  chamfer(x0, y0, z0, x1, y1, z1, c, m, mirror = false) {
    x0 = Math.round(x0); x1 = Math.round(x1); y0 = Math.round(y0); y1 = Math.round(y1);
    for (let y = y0; y < y1; y++) {
      const d = Math.max(0, c - Math.min(y - y0, y1 - 1 - y));
      this.box(x0 + d, y, z0, x1 - d, y + 1, z1, m);
      if (mirror) this.box(-x1 + d, y, z0, -x0 - d, y + 1, z1, m);
    }
    return this;
  }
  // XZ 平面倒角（俯视八边形）
  chamferXZ(x0, y0, z0, x1, y1, z1, c, m, mirror = false) {
    z0 = Math.round(z0); z1 = Math.round(z1);
    for (let z = z0; z < z1; z++) {
      const d = Math.max(0, c - Math.min(z - z0, z1 - 1 - z));
      this.box(x0 + d, y0, z, x1 - d, y1, z + 1, m);
      if (mirror) this.box(-x1 + d, y0, z, -x0 - d, y1, z + 1, m);
    }
    return this;
  }
  cylZ(cx, cy, r, z0, z1, m, rin = 0) {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      const dy = y + 0.5 - cy; if (Math.abs(dy) > r) continue;
      const w = Math.sqrt(r * r - dy * dy);
      if (rin > 0 && Math.abs(dy) < rin) {
        const wi = Math.sqrt(rin * rin - dy * dy);
        this.box(cx - w, y, z0, cx - wi, y + 1, z1, m);
        this.box(cx + wi, y, z0, cx + w, y + 1, z1, m);
      } else this.box(cx - w, y, z0, cx + w, y + 1, z1, m);
    }
    return this;
  }
  cylY(cx, cz, r, y0, y1, m, rin = 0) {
    for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++) {
      const dz = z + 0.5 - cz; if (Math.abs(dz) > r) continue;
      const w = Math.sqrt(r * r - dz * dz);
      if (rin > 0 && Math.abs(dz) < rin) {
        const wi = Math.sqrt(rin * rin - dz * dz);
        this.box(cx - w, y0, z, cx - wi, y1, z + 1, m);
        this.box(cx + wi, y0, z, cx + w, y1, z + 1, m);
      } else this.box(cx - w, y0, z, cx + w, y1, z + 1, m);
    }
    return this;
  }
  // 按函数填充：fn(x,y,z) 返回材质或 -1 表示不改
  fill(x0, y0, z0, x1, y1, z1, fn) {
    for (let z = Math.floor(z0); z < z1; z++)
      for (let y = Math.floor(y0); y < y1; y++)
        for (let x = Math.floor(x0); x < x1; x++) {
          const m = fn(x, y, z);
          if (m >= 0) this.set(x, y, z, m);
        }
    return this;
  }
  // 三维粗线
  line(p0, p1, r, m) {
    const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const n = Math.ceil(Math.max(Math.abs(d[0]), Math.abs(d[1]), Math.abs(d[2]))) + 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = p0[0] + d[0] * t, y = p0[1] + d[1] * t, z = p0[2] + d[2] * t;
      this.box(x - r, y - r, z - r, x + r, y + r, z + r, m);
    }
    return this;
  }
  // 对“从某方向看到的最外层体素”进行处理
  // axis: 0=x 1=y 2=z, sign: 从 +axis 侧向内扫描为 +1
  skin(axis, sign, u0, u1, v0, v1, from, to, fn) {
    const ua = axis === 0 ? 1 : 0, va = axis === 2 ? 1 : 2;
    const p = [0, 0, 0];
    for (let u = u0; u < u1; u++)
      for (let v = v0; v < v1; v++) {
        p[ua] = u; p[va] = v;
        let a = sign > 0 ? from : from;
        const step = sign > 0 ? -1 : 1;
        const end = to;
        for (; sign > 0 ? a >= end : a <= end; a += step) {
          p[axis] = a;
          const m = this.get(p[0], p[1], p[2]);
          if (m) { fn(p[0], p[1], p[2], m, axis, sign); break; }
        }
      }
    return this;
  }
  // 表面分片与凹槽装饰（顶面）
  panels(dir, region, opt) {
    const [axis, sign] = dir;
    const { cell = [22, 30], alt, groove = null, grooveMat, chance = 0.28, seed = 1 } = opt;
    const ua = axis === 0 ? 1 : 0, va = axis === 2 ? 1 : 2;
    this.skin(axis, sign, region[0], region[1], region[2], region[3], region[4], region[5], (x, y, z, m) => {
      const p = [x, y, z];
      const u = p[ua], v = p[va];
      if (alt && m !== alt.from) return;
      const row = Math.floor(v / cell[1]);
      const off = Math.floor(hash3(row, seed, 7) * cell[0]);
      const col = Math.floor((u + off) / cell[0]);
      const h = hash3(col, row, seed);
      if (groove) {
        const du = ((u + off) % cell[0] + cell[0]) % cell[0];
        const dv = ((v % cell[1]) + cell[1]) % cell[1];
        if ((du === 0 && h < 0.7) || (dv === 0 && h > 0.25)) {
          this.set(x, y, z, 0);
          const q = [x, y, z]; q[axis] -= sign;
          if (this.get(q[0], q[1], q[2])) this.set(q[0], q[1], q[2], grooveMat);
          return;
        }
      }
      if (alt && h < chance) this.set(x, y, z, alt.to);
    });
    return this;
  }
}
