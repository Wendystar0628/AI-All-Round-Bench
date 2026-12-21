'use strict';
/* 体素网格 / 材质表 / 贪心网格化 (含体素 AO) */
(function (VS) {
  const M = VS.M;
  const CS = 32;

  // ---------------- 材质表 ----------------
  // type: 0 常亮 1 沿Z流动 2 呼吸(反应堆) 3 屏闪 4 主炮充能 5 引擎 6 壳缝微脉动 7 腔口 8 碎裂辉光(逐物体)
  const MATS = [];
  const MAT = {};
  function def(id, name, col, emis, rough, metal, type, amb, edge, alpha) {
    MATS[id] = { id, name, col, emis: emis || [0, 0, 0], rough, metal, type: type || 0, amb, edge, alpha: alpha === undefined ? 1 : alpha };
    MAT[name] = id;
  }
  // 舰体外壳
  def(1, 'HULL', [0.46, 0.43, 0.37], null, 0.62, 0.10, 0, 1.0, 0.55);
  def(2, 'HULL_L', [0.58, 0.55, 0.48], null, 0.58, 0.10, 0, 1.0, 0.55);
  def(3, 'HULL_S', [0.30, 0.28, 0.25], null, 0.66, 0.10, 0, 1.0, 0.55);
  def(4, 'DARK', [0.030, 0.035, 0.055], null, 0.90, 0.00, 0, 0.75, 0.25);
  def(5, 'DARK2', [0.085, 0.095, 0.130], null, 0.72, 0.20, 0, 0.85, 0.40);
  def(6, 'SEAM_C', [0.02, 0.05, 0.07], [0.35, 1.9, 2.4], 0.5, 0, 6, 1, 0);
  def(7, 'SEAM_A', [0.07, 0.04, 0.02], [2.4, 1.25, 0.35], 0.5, 0, 6, 1, 0);
  def(8, 'ENGINE', [0.1, 0.05, 0.02], [7.0, 3.6, 1.3], 0.5, 0, 5, 1, 0);
  def(9, 'PAINT', [0.085, 0.19, 0.27], null, 0.48, 0.25, 0, 1.0, 0.6);
  def(10, 'METAL', [0.46, 0.48, 0.54], null, 0.22, 0.95, 0, 1.0, 1.0);
  def(11, 'GLASS', [0.04, 0.11, 0.15], null, 0.08, 0.6, 0, 1.0, 0.2, 0.38);
  def(12, 'CANNON', [0.02, 0.05, 0.07], [0.5, 2.6, 3.2], 0.4, 0, 4, 1, 0);
  def(13, 'WIN_A', [0.1, 0.06, 0.02], [2.2, 1.3, 0.5], 0.5, 0, 0, 1, 0);
  def(14, 'WIN_C', [0.02, 0.06, 0.08], [0.5, 1.7, 2.2], 0.5, 0, 0, 1, 0);
  // 舰内
  def(20, 'I_FLOOR', [0.115, 0.13, 0.17], null, 0.50, 0.35, 0, 0.30, 0.7);
  def(21, 'I_WALL', [0.27, 0.30, 0.37], null, 0.70, 0.10, 0, 0.30, 0.5);
  def(22, 'I_PANEL', [0.42, 0.45, 0.52], null, 0.62, 0.15, 0, 0.30, 0.6);
  def(23, 'I_TRIM', [0.66, 0.64, 0.58], null, 0.55, 0.15, 0, 0.30, 0.7);
  def(24, 'SCR_C', [0.02, 0.06, 0.08], [0.18, 0.95, 1.25], 0.3, 0, 3, 0.3, 0);
  def(25, 'SCR_A', [0.08, 0.04, 0.02], [1.25, 0.65, 0.18], 0.3, 0, 3, 0.3, 0);
  def(26, 'SCR_W', [0.08, 0.09, 0.10], [0.95, 1.15, 1.30], 0.3, 0, 3, 0.3, 0);
  def(27, 'CORE_G', [0.02, 0.06, 0.08], [0.35, 1.50, 2.00], 0.4, 0, 2, 0.3, 0);
  def(28, 'CORE_I', [0.1, 0.12, 0.13], [1.50, 3.00, 3.50], 0.4, 0, 2, 0.3, 0);
  def(29, 'CHAMBER', [0.03, 0.07, 0.09], [0.30, 0.85, 1.05], 0.4, 0, 7, 0.3, 0);
  def(30, 'GUIDE', [0.08, 0.05, 0.02], [1.80, 1.05, 0.35], 0.4, 0, 0, 0.3, 0);
  def(31, 'CONDUIT', [0.02, 0.05, 0.07], [0.35, 1.70, 2.20], 0.4, 0, 1, 0.3, 0);
  def(32, 'I_METAL', [0.34, 0.36, 0.42], null, 0.28, 0.85, 0, 0.30, 1.0);
  def(33, 'I_DARK', [0.030, 0.034, 0.050], null, 0.85, 0.05, 0, 0.28, 0.3);
  def(34, 'SCR_M', [0.07, 0.02, 0.05], [1.00, 0.28, 0.65], 0.3, 0, 3, 0.3, 0);
  def(35, 'HOLO', [0.02, 0.06, 0.08], [0.45, 1.90, 2.40], 0.3, 0, 0, 0.3, 0);
  def(37, 'GATE', [0.08, 0.10, 0.11], [0.62, 1.10, 1.38], 0.4, 0, 7, 0.3, 0);
  def(36, 'SCR_G', [0.02, 0.07, 0.04], [0.22, 1.00, 0.50], 0.3, 0, 3, 0.3, 0);
  def(38, 'CORR_C', [0.03, 0.07, 0.09], [0.09, 0.44, 0.62], 0.4, 0, 7, 0.3, 0);
  // 陨石
  def(40, 'ROCK_A', [0.42, 0.36, 0.31], null, 0.95, 0.0, 0, 1.0, 0.25);
  def(41, 'ROCK_B', [0.32, 0.28, 0.26], null, 0.95, 0.0, 0, 1.0, 0.25);
  def(42, 'ROCK_C', [0.52, 0.44, 0.36], null, 0.92, 0.0, 0, 1.0, 0.25);
  def(43, 'ROCK_D', [0.20, 0.18, 0.18], null, 0.95, 0.0, 0, 1.0, 0.25);
  def(44, 'ROCK_IN', [0.55, 0.44, 0.35], null, 0.9, 0.0, 8, 1.0, 0.3);
  def(45, 'ROCK_HOT', [0.3, 0.15, 0.06], [3.2, 1.3, 0.35], 0.8, 0.0, 8, 1.0, 0.2);
  def(46, 'ROCK_IN2', [0.40, 0.33, 0.29], null, 0.9, 0.0, 8, 1.0, 0.3);
  VS.MATS = MATS; VS.MAT = MAT;

  // ---------------- 体素网格 ----------------
  class VoxGrid {
    constructor(ox, oy, oz, sx, sy, sz) {
      this.ox = ox; this.oy = oy; this.oz = oz;
      this.sx = sx; this.sy = sy; this.sz = sz;
      this.nx = Math.ceil(sx / CS); this.ny = Math.ceil(sy / CS); this.nz = Math.ceil(sz / CS);
      this.chunks = new Array(this.nx * this.ny * this.nz).fill(null);
      this.count = new Int32Array(this.nx * this.ny * this.nz);
    }
    ci(x, y, z) { return (x >> 5) + (y >> 5) * this.nx + (z >> 5) * this.nx * this.ny; }
    get(x, y, z) {
      if (x < 0 || y < 0 || z < 0 || x >= this.sx || y >= this.sy || z >= this.sz) return 0;
      const c = this.chunks[(x >> 5) + (y >> 5) * this.nx + (z >> 5) * this.nx * this.ny];
      return c ? c[(x & 31) + ((y & 31) << 5) + ((z & 31) << 10)] : 0;
    }
    // 模型坐标访问
    g(x, y, z) { return this.get(x - this.ox, y - this.oy, z - this.oz); }
    s(x, y, z, v) {
      x -= this.ox; y -= this.oy; z -= this.oz;
      if (x < 0 || y < 0 || z < 0 || x >= this.sx || y >= this.sy || z >= this.sz) return;
      const i = (x >> 5) + (y >> 5) * this.nx + (z >> 5) * this.nx * this.ny;
      let c = this.chunks[i];
      if (!c) { if (!v) return; c = this.chunks[i] = new Uint8Array(32768); }
      const k = (x & 31) + ((y & 31) << 5) + ((z & 31) << 10);
      if (c[k] !== v) { this.count[i] += v ? 1 : -1; c[k] = v; }
    }
    // 实心盒 (模型坐标, 含端点)
    box(x0, y0, z0, x1, y1, z1, m) {
      if (x0 > x1) { const t = x0; x0 = x1; x1 = t; }
      if (y0 > y1) { const t = y0; y0 = y1; y1 = t; }
      if (z0 > z1) { const t = z0; z0 = z1; z1 = t; }
      x0 -= this.ox; x1 -= this.ox; y0 -= this.oy; y1 -= this.oy; z0 -= this.oz; z1 -= this.oz;
      if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (z0 < 0) z0 = 0;
      if (x1 >= this.sx) x1 = this.sx - 1; if (y1 >= this.sy) y1 = this.sy - 1; if (z1 >= this.sz) z1 = this.sz - 1;
      for (let z = z0; z <= z1; z++) {
        const cz = z >> 5, czoff = (z & 31) << 10;
        for (let y = y0; y <= y1; y++) {
          const cy = y >> 5, cyoff = ((y & 31) << 5) + czoff;
          const base = cy * this.nx + cz * this.nx * this.ny;
          for (let x = x0; x <= x1; x++) {
            const ci = base + (x >> 5);
            let c = this.chunks[ci];
            if (!c) { if (!m) continue; c = this.chunks[ci] = new Uint8Array(32768); }
            const k = (x & 31) + cyoff;
            if (c[k] !== m) { this.count[ci] += m ? 1 : -1; c[k] = m; }
          }
        }
      }
    }
    // 沿 Z 的棱柱: fn(z) -> {hw, y0, y1, ch, cx}；sh>0 时只填充壁厚为 sh 的壳
    prism(z0, z1, fn, m, sh) {
      for (let z = z0; z <= z1; z++) {
        const s = fn(z);
        const cx = s.cx || 0;
        const hw = s.hw, y0 = s.y0, y1 = s.y1, ch = s.ch || 0;
        const ihw = hw - (sh || 0), iy0 = y0 + (sh || 0), iy1 = y1 - (sh || 0), ich = Math.max(0, ch - (sh || 0) * 0.6);
        for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
          const dy = Math.min(y - y0, y1 - y);
          const maxx = dy >= ch ? hw : hw - (ch - dy);
          if (maxx < 0) continue;
          const xa = Math.ceil(cx - maxx), xb = Math.floor(cx + maxx);
          if (xa > xb) continue;
          if (!sh || y < iy0 || y > iy1) { this.box(xa, y, z, xb, y, z, m); continue; }
          const idy = Math.min(y - iy0, iy1 - y);
          const imx = idy >= ich ? ihw : ihw - (ich - idy);
          if (imx < 0) { this.box(xa, y, z, xb, y, z, m); continue; }
          const ia = Math.ceil(cx - imx), ib = Math.floor(cx + imx);
          if (ia > xa) this.box(xa, y, z, ia - 1, y, z, m);
          if (ib < xb) this.box(ib + 1, y, z, xb, y, z, m);
        }
      }
    }
    // 倒角壳体盒（壁厚 t，两端封口）
    cshell(x0, y0, z0, x1, y1, z1, m, t, ch) {
      ch = ch || 0;
      for (let z = z0; z <= z1; z++) {
        const cap = (z < z0 + t) || (z > z1 - t);
        for (let y = y0; y <= y1; y++) {
          const dy = y1 - y, mx = dy >= ch ? 0 : (ch - dy);
          const ox0 = x0 + mx, ox1 = x1 - mx;
          if (ox0 > ox1) continue;
          const iy0 = y0 + t, iy1 = y1 - t;
          if (cap || y < iy0 || y > iy1) { this.box(ox0, y, z, ox1, y, z, m); continue; }
          const idy = Math.min(y - iy0, iy1 - y), imx = idy >= ch ? t : t + (ch - idy);
          const ix0 = x0 + imx, ix1 = x1 - imx;
          if (ix0 > ix1) { this.box(ox0, y, z, ox1, y, z, m); continue; }
          if (ix0 > ox0) this.box(ox0, y, z, ix0 - 1, y, z, m);
          if (ix1 < ox1) this.box(ix1 + 1, y, z, ox1, y, z, m);
        }
      }
    }
    // 圆柱 / 圆台 (沿 axis: 0=x 1=y 2=z), r0->r1
    cyl(axis, c1, c2, a0, a1, r0, r1, m) {
      for (let a = a0; a <= a1; a++) {
        const t = a1 === a0 ? 0 : (a - a0) / (a1 - a0);
        const r = r0 + (r1 - r0) * t;
        const ri = Math.ceil(r), r2 = r * r;
        for (let i = -ri; i <= ri; i++) for (let j = -ri; j <= ri; j++) {
          if (i * i + j * j <= r2) {
            if (axis === 2) this.s(c1 + i, c2 + j, a, m);
            else if (axis === 1) this.s(c1 + i, a, c2 + j, m);
            else this.s(a, c1 + i, c2 + j, m);
          }
        }
      }
    }
    // 空心圆筒 / 环 (沿 axis)
    ring(axis, c1, c2, a0, a1, r0, r1, m) {
      for (let a = a0; a <= a1; a++) {
        const ri = Math.ceil(r1), ro2 = r1 * r1, ri2 = r0 * r0;
        for (let i = -ri; i <= ri; i++) for (let j = -ri; j <= ri; j++) {
          const d = i * i + j * j;
          if (d <= ro2 && d > ri2) {
            if (axis === 2) this.s(c1 + i, c2 + j, a, m);
            else if (axis === 1) this.s(c1 + i, a, c2 + j, m);
            else this.s(a, c1 + i, c2 + j, m);
          }
        }
      }
    }
    // 球
    sphere(cx, cy, cz, r, m) {
      const ri = Math.ceil(r), r2 = r * r;
      for (let x = -ri; x <= ri; x++) for (let y = -ri; y <= ri; y++) for (let z = -ri; z <= ri; z++)
        if (x * x + y * y + z * z <= r2) this.s(cx + x, cy + y, cz + z, m);
    }
    // 迭代所有非空体素 (模型坐标)
    forEach(fn) {
      for (let cz = 0; cz < this.nz; cz++) for (let cy = 0; cy < this.ny; cy++) for (let cx = 0; cx < this.nx; cx++) {
        const c = this.chunks[cx + cy * this.nx + cz * this.nx * this.ny];
        if (!c) continue;
        for (let k = 0; k < 32768; k++) {
          const m = c[k];
          if (m) fn((cx << 5) + (k & 31) + this.ox, (cy << 5) + ((k >> 5) & 31) + this.oy, (cz << 5) + (k >> 10) + this.oz, m);
        }
      }
    }
  }
  VS.VoxGrid = VoxGrid;

  // ---------------- 贪心网格化 ----------------
  VS.meshGrid = function (g) {
    const P = 34;
    const L = new Uint8Array(P * P * P);
    const strides = [1, P, P * P];
    const occ = new Uint8Array(256), trans = new Uint8Array(256);
    for (const m of MATS) if (m) { occ[m.id] = m.alpha >= 1 ? 1 : 0; trans[m.id] = m.alpha < 1 ? 1 : 0; }

    let pos = new Float32Array(1 << 18), dat = new Uint8Array(1 << 18), nq = 0;
    let tpos = new Float32Array(1 << 14), tdat = new Uint8Array(1 << 14), tnq = 0;
    function ensure(tr) {
      const P_ = tr ? tpos : pos, D_ = tr ? tdat : dat;
      const need = ((tr ? tnq : nq) + 1) * 12;
      if (need > P_.length || need * 4 / 3 > D_.length) {
        const np = new Float32Array(P_.length * 2); np.set(P_);
        const nd = new Uint8Array(D_.length * 2); nd.set(D_);
        if (tr) { tpos = np; tdat = nd; } else { pos = np; dat = nd; }
      }
    }
    const mask = new Int32Array(CS * CS);
    const q = [0, 0, 0];
    const ox = g.ox, oy = g.oy, oz = g.oz;

    for (let cz = 0; cz < g.nz; cz++) for (let cy = 0; cy < g.ny; cy++) for (let cx = 0; cx < g.nx; cx++) {
      const ci = cx + cy * g.nx + cz * g.nx * g.ny;
      const c = g.chunks[ci];
      if (!c || g.count[ci] === 0) continue;
      const bx = cx << 5, by = cy << 5, bz = cz << 5;
      // 拷贝到带边界的局部数组
      for (let z = 0; z < 32; z++) for (let y = 0; y < 32; y++) {
        const src = (y << 5) + (z << 10);
        const dst = (y + 1) * P + (z + 1) * P * P + 1;
        for (let x = 0; x < 32; x++) L[dst + x] = c[src + x];
      }
      for (let z = -1; z <= 32; z++) for (let y = -1; y <= 32; y++) for (let x = -1; x <= 32; x++) {
        if (x >= 0 && x < 32 && y >= 0 && y < 32 && z >= 0 && z < 32) continue;
        L[(x + 1) + (y + 1) * P + (z + 1) * P * P] = g.get(bx + x, by + y, bz + z);
      }
      for (let d = 0; d < 3; d++) {
        const u = (d + 1) % 3, v = (d + 2) % 3;
        const sd = strides[d], su = strides[u], sv = strides[v];
        for (let s = 0; s < 2; s++) {
          const sg = s ? -1 : 1;
          for (let i = 0; i < CS; i++) {
            let any = false;
            for (let k = 0; k < CS; k++) {
              const row = (i + 1) * sd + (k + 1) * sv + su;
              for (let j = 0; j < CS; j++) {
                const idx = row + j * su;
                const m = L[idx];
                let key = 0;
                if (m) {
                  const nb = L[idx + sg * sd];
                  if (nb === 0 || (trans[nb] && !trans[m])) {
                    const n = idx + sg * sd;
                    const a00 = occ[L[n - su]], b00 = occ[L[n - sv]], c00 = occ[L[n - su - sv]];
                    const a10 = occ[L[n + su]], b10 = occ[L[n - sv]], c10 = occ[L[n + su - sv]];
                    const a11 = occ[L[n + su]], b11 = occ[L[n + sv]], c11 = occ[L[n + su + sv]];
                    const a01 = occ[L[n - su]], b01 = occ[L[n + sv]], c01 = occ[L[n - su + sv]];
                    const o00 = (a00 && b00) ? 0 : 3 - (a00 + b00 + c00);
                    const o10 = (a10 && b10) ? 0 : 3 - (a10 + b10 + c10);
                    const o11 = (a11 && b11) ? 0 : 3 - (a11 + b11 + c11);
                    const o01 = (a01 && b01) ? 0 : 3 - (a01 + b01 + c01);
                    key = m | (o00 << 8) | (o10 << 10) | (o11 << 12) | (o01 << 14);
                    any = true;
                  }
                }
                mask[j + k * CS] = key;
              }
            }
            if (!any) continue;
            for (let k = 0; k < CS; k++) for (let j = 0; j < CS;) {
              const key = mask[j + k * CS];
              if (!key) { j++; continue; }
              let w = 1;
              while (j + w < CS && mask[j + w + k * CS] === key) w++;
              let h = 1;
              outer: while (k + h < CS) {
                for (let t = 0; t < w; t++) if (mask[j + t + (k + h) * CS] !== key) break outer;
                h++;
              }
              for (let t = 0; t < w; t++) for (let r = 0; r < h; r++) mask[j + t + (k + r) * CS] = 0;
              // 输出四边形
              const tr = trans[key & 255];
              ensure(tr);
              const P_ = tr ? tpos : pos, D_ = tr ? tdat : dat;
              const base = (tr ? tnq : nq) * 12, dbase = (tr ? tnq : nq) * 16;
              const pd = i + (s ? 0 : 1);
              const ao00 = (key >> 8) & 3, ao10 = (key >> 10) & 3, ao11 = (key >> 12) & 3, ao01 = (key >> 14) & 3;
              const corners = s ? [[j, k, ao00], [j, k + h, ao01], [j + w, k + h, ao11], [j + w, k, ao10]]
                : [[j, k, ao00], [j + w, k, ao10], [j + w, k + h, ao11], [j, k + h, ao01]];
              for (let c = 0; c < 4; c++) {
                q[d] = pd; q[u] = corners[c][0]; q[v] = corners[c][1];
                P_[base + c * 3] = q[0] + bx + ox;
                P_[base + c * 3 + 1] = q[1] + by + oy;
                P_[base + c * 3 + 2] = q[2] + bz + oz;
                D_[dbase + c * 4] = d * 2 + s;
                D_[dbase + c * 4 + 1] = corners[c][2];
                D_[dbase + c * 4 + 2] = key & 255;
                D_[dbase + c * 4 + 3] = 0;
              }
              if (tr) tnq++; else nq++;
              j += w;
            }
          }
        }
      }
    }
    return {
      pos: pos.slice(0, nq * 12), dat: dat.slice(0, nq * 16), quads: nq,
      tpos: tpos.slice(0, tnq * 12), tdat: tdat.slice(0, tnq * 16), tquads: tnq
    };
  };
})(window.VS);
