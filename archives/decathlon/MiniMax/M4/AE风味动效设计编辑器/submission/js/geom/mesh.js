/* 网格：基本体、挤出（含倒角）、法线、变形、包围盒、空间加速结构（BVH）与射线/最近点查询 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, G = FM.G, E = FM.E;
  const Mesh = FM.Mesh = {};
  const V = U.v3;

  Mesh.make = function (pos, idx) {
    const m = { pos: pos instanceof Float32Array ? pos : new Float32Array(pos), nrm: new Float32Array(pos.length), idx: idx instanceof Uint32Array ? idx : new Uint32Array(idx) };
    return m;
  };
  Mesh.copy = function (m) { return { pos: new Float32Array(m.pos), nrm: new Float32Array(m.nrm), idx: m.idx }; };
  Mesh.triCount = (m) => m.idx.length / 3;

  // 位置焊接后按折痕角平滑求法线
  Mesh.computeNormals = function (mesh, creaseDeg) {
    const pos = mesh.pos, idx = mesh.idx, n = pos.length / 3, nt = idx.length / 3;
    const fn = new Float32Array(nt * 3);
    for (let f = 0; f < nt; f++) {
      const a = idx[f * 3] * 3, b = idx[f * 3 + 1] * 3, c = idx[f * 3 + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      fn[f * 3] = uy * vz - uz * vy; fn[f * 3 + 1] = uz * vx - ux * vz; fn[f * 3 + 2] = ux * vy - uy * vx;
    }
    let minx = Infinity, miny = Infinity, minz = Infinity, maxx = -Infinity, maxy = -Infinity, maxz = -Infinity;
    for (let i = 0; i < n; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; if (z < minz) minz = z; if (z > maxz) maxz = z; }
    const ext = Math.max(maxx - minx, maxy - miny, maxz - minz, 1e-6), q = 1e5 / ext;
    const gid = new Int32Array(n), groups = new Map();
    for (let i = 0; i < n; i++) {
      const key = Math.round((pos[i * 3] - minx) * q) + '_' + Math.round((pos[i * 3 + 1] - miny) * q) + '_' + Math.round((pos[i * 3 + 2] - minz) * q);
      let g = groups.get(key);
      if (g === undefined) { g = groups.size; groups.set(key, g); }
      gid[i] = g;
    }
    const gf = new Array(groups.size);
    for (let f = 0; f < nt; f++) for (let k = 0; k < 3; k++) { const g = gid[idx[f * 3 + k]]; (gf[g] || (gf[g] = [])).push(f); }
    const cosC = Math.cos((creaseDeg === undefined ? 40 : creaseDeg) * U.DEG);
    const nrm = mesh.nrm;
    for (let f = 0; f < nt; f++) {
      const fx = fn[f * 3], fy = fn[f * 3 + 1], fz = fn[f * 3 + 2], fl = Math.hypot(fx, fy, fz);
      if (fl < 1e-20) continue;
      const ux = fx / fl, uy = fy / fl, uz = fz / fl;
      for (let k = 0; k < 3; k++) {
        const v = idx[f * 3 + k], list = gf[gid[v]];
        let sx = 0, sy = 0, sz = 0;
        for (let j = 0; j < list.length; j++) {
          const g = list[j], gx = fn[g * 3], gy = fn[g * 3 + 1], gz = fn[g * 3 + 2], gl = Math.hypot(gx, gy, gz);
          if (gl < 1e-20) continue;
          if ((gx * ux + gy * uy + gz * uz) / gl >= cosC) { sx += gx; sy += gy; sz += gz; }
        }
        const l = Math.hypot(sx, sy, sz);
        if (l > 1e-20) { nrm[v * 3] = sx / l; nrm[v * 3 + 1] = sy / l; nrm[v * 3 + 2] = sz / l; }
        else { nrm[v * 3] = ux; nrm[v * 3 + 1] = uy; nrm[v * 3 + 2] = uz; }
      }
    }
    return mesh;
  };

  Mesh.transform = function (mesh, m, recompute) {
    const p = mesh.pos, n = p.length / 3, o = new Float32Array(p.length);
    for (let i = 0; i < n; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
      o[i * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
      o[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      o[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    }
    const out = { pos: o, nrm: new Float32Array(mesh.nrm), idx: mesh.idx };
    if (recompute === false) {
      const nr = out.nrm, s = mesh.nrm;
      for (let i = 0; i < n; i++) {
        const x = s[i * 3], y = s[i * 3 + 1], z = s[i * 3 + 2];
        const nx = m[0] * x + m[4] * y + m[8] * z, ny = m[1] * x + m[5] * y + m[9] * z, nz = m[2] * x + m[6] * y + m[10] * z, l = Math.hypot(nx, ny, nz) || 1;
        nr[i * 3] = nx / l; nr[i * 3 + 1] = ny / l; nr[i * 3 + 2] = nz / l;
      }
    } else Mesh.computeNormals(out, recompute || 40);
    return out;
  };
  Mesh.merge = function (list) {
    let nv = 0, ni = 0;
    for (const m of list) { nv += m.pos.length; ni += m.idx.length; }
    const pos = new Float32Array(nv), nrm = new Float32Array(nv), idx = new Uint32Array(ni);
    let vo = 0, io = 0;
    for (const m of list) {
      pos.set(m.pos, vo); nrm.set(m.nrm, vo);
      const base = vo / 3;
      for (let i = 0; i < m.idx.length; i++) idx[io + i] = m.idx[i] + base;
      vo += m.pos.length; io += m.idx.length;
    }
    return { pos: pos, nrm: nrm, idx: idx };
  };
  Mesh.bbox = function (m) {
    const p = m.pos; let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < p.length; i += 3) { if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i]; if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1]; if (p[i + 2] < z0) z0 = p[i + 2]; if (p[i + 2] > z1) z1 = p[i + 2]; }
    if (!isFinite(x0)) return { x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, empty: true };
    return { x0: x0, y0: y0, z0: z0, x1: x1, y1: y1, z1: z1, empty: false };
  };
  Mesh.center = function (m) { const b = Mesh.bbox(m); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2]; };

  // ---------------- 基本体 ----------------
  Mesh.roundedBox = function (sx, sy, sz, r, seg) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    r = Math.min(r || 0, hx, hy, hz);
    const N = Math.max(2, seg || 6), pos = [], idx = [];
    const faces = [
      [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
      [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [0, 0, -1], [1, 0, 0]],
      [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    ];
    // 非均匀网格：把采样集中到圆角附近
    const coords = [];
    for (let i = 0; i <= N; i++) { const t = i / N; coords.push(-1 + 2 * t); }
    for (const f of faces) {
      const base = pos.length / 3;
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const u = coords[i], v = coords[j];
        let x = f[0][0] + f[1][0] * u + f[2][0] * v, y = f[0][1] + f[1][1] * u + f[2][1] * v, z = f[0][2] + f[1][2] * u + f[2][2] * v;
        x *= hx; y *= hy; z *= hz;
        if (r > 0) {
          const cx = U.clamp(x, -(hx - r), hx - r), cy = U.clamp(y, -(hy - r), hy - r), cz = U.clamp(z, -(hz - r), hz - r);
          let dx = x - cx, dy = y - cy, dz = z - cz; const l = Math.hypot(dx, dy, dz);
          if (l > 1e-9) { x = cx + (dx / l) * r; y = cy + (dy / l) * r; z = cz + (dz / l) * r; }
        }
        pos.push(x, y, z);
      }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const a = base + j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
        idx.push(a, b, d, a, d, c);
      }
    }
    return Mesh.computeNormals(Mesh.make(pos, idx), 50);
  };
  Mesh.sphere = function (r, seg, rings) {
    seg = seg || 24; rings = rings || 14; const pos = [], idx = [];
    for (let j = 0; j <= rings; j++) {
      const v = j / rings, phi = v * Math.PI;
      for (let i = 0; i <= seg; i++) { const u = (i / seg) * Math.PI * 2; pos.push(Math.sin(phi) * Math.cos(u) * r, Math.sin(phi) * Math.sin(u) * r, Math.cos(phi) * r); }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1; idx.push(a, c, d, a, d, b); }
    return Mesh.computeNormals(Mesh.make(pos, idx), 80);
  };
  Mesh.cylinder = function (r, h, seg, r2) {
    seg = seg || 24; r2 = r2 === undefined ? r : r2; const pos = [], idx = [];
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; pos.push(Math.cos(a) * r, Math.sin(a) * r, -h / 2, Math.cos(a) * r2, Math.sin(a) * r2, h / 2); }
    for (let i = 0; i < seg; i++) { const a = i * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, b, d, a, d, c); }
    for (const s of [-1, 1]) {
      const base = pos.length / 3, rr = s < 0 ? r : r2;
      pos.push(0, 0, (s * h) / 2);
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; pos.push(Math.cos(a) * rr, Math.sin(a) * rr, (s * h) / 2); }
      for (let i = 0; i < seg; i++) { if (s < 0) idx.push(base, base + 2 + i, base + 1 + i); else idx.push(base, base + 1 + i, base + 2 + i); }
    }
    return Mesh.computeNormals(Mesh.make(pos, idx), 50);
  };
  Mesh.torus = function (R, r, seg, sides) {
    seg = seg || 32; sides = sides || 12; const pos = [], idx = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      for (let j = 0; j <= sides; j++) { const b = (j / sides) * Math.PI * 2, rr = R + Math.cos(b) * r; pos.push(Math.cos(a) * rr, Math.sin(a) * rr, Math.sin(b) * r); }
    }
    for (let i = 0; i < seg; i++) for (let j = 0; j < sides; j++) { const a = i * (sides + 1) + j, b = a + sides + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); }
    return Mesh.computeNormals(Mesh.make(pos, idx), 80);
  };

  // ---------------- 挤出：闭合轮廓 → 实体（保留凹部与孔洞，带倒角与法线） ----------------
  // 轮廓位于 XY 平面（z=0 为背面），向 -Z 方向挤出 depth；倒角在正面（-Z）边缘
  Mesh.extrude = function (contours, depth, bevel, opts) {
    opts = opts || {};
    const maxEdge = opts.maxEdge || 0, bsegs = Math.max(1, opts.bevelSegments || 1);
    const cs = G.normalize(contours.filter((c) => c.closed !== false && c.pts.length >= 3)).contours;
    if (!cs.length || depth <= 0) return Mesh.make([], []);
    const csD = maxEdge ? G.densify(cs, maxEdge) : cs;
    const bev = Math.min(Math.max(bevel || 0, 0), depth * 0.6);
    const inset = bev > 0 ? csD.map((c) => G.offsetContour(c, -bev)) : csD;
    const triF = G.triangulate(inset), triB = G.triangulate(csD);
    const capF = maxEdge ? G.refine(triF, maxEdge * 1.5) : triF;
    const capB = maxEdge ? G.refine(triB, maxEdge * 1.5) : triB;
    const pos = [], idx = [];
    let base = 0;
    for (let i = 0; i < capF.pts.length; i++) pos.push(capF.pts[i][0], capF.pts[i][1], -depth);
    for (let i = 0; i < capF.tris.length; i += 3) idx.push(base + capF.tris[i], base + capF.tris[i + 2], base + capF.tris[i + 1]);
    base = pos.length / 3;
    for (let i = 0; i < capB.pts.length; i++) pos.push(capB.pts[i][0], capB.pts[i][1], 0);
    for (let i = 0; i < capB.tris.length; i += 3) idx.push(base + capB.tris[i], base + capB.tris[i + 1], base + capB.tris[i + 2]);
    const cosC = Math.cos((opts.crease || 42) * U.DEG);
    for (const c of csD) {
      const n = c.pts.length, en = new Array(n);
      for (let i = 0; i < n; i++) { const a = c.pts[i], b = c.pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; en[i] = [dy / l, -dx / l]; }
      const vn = (vi, ei) => { // 顶点 vi 在边 ei 处的法线（相邻边夹角小于折痕则平滑）
        const p = en[(vi - 1 + n) % n], q = en[vi % n];
        if (p[0] * q[0] + p[1] * q[1] >= cosC) { const x = p[0] + q[0], y = p[1] + q[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; }
        return en[ei];
      };
      const ins = bev > 0 ? G.offsetContour(c, -bev).pts : c.pts;
      const ring = (ptsTop, zTop, ptsBot, zBot) => {
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n, n0 = vn(i, i), n1 = vn(j, i);
          const b = pos.length / 3;
          pos.push(ptsTop[i][0], ptsTop[i][1], zTop, ptsTop[j][0], ptsTop[j][1], zTop, ptsBot[j][0], ptsBot[j][1], zBot, ptsBot[i][0], ptsBot[i][1], zBot);
          idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
        }
      };
      if (bev > 0) {
        for (let k = 0; k < bsegs; k++) {
          const th0 = (k / bsegs) * Math.PI / 2, th1 = ((k + 1) / bsegs) * Math.PI / 2;
          const top = G.offsetContour(c, -bev * (1 - Math.sin(th0))).pts, bot = G.offsetContour(c, -bev * (1 - Math.sin(th1))).pts;
          ring(top, -depth + bev * (1 - Math.cos(th0)), bot, -depth + bev * (1 - Math.cos(th1)));
        }
        ring(c.pts, -depth + bev, c.pts, 0);
      } else ring(c.pts, -depth, c.pts, 0);
    }
    const m = Mesh.make(pos, idx);
    Mesh.computeNormals(m, opts.crease || 42);
    return m;
  };

  // ---------------- 变形 ----------------
  Mesh.bend = function (mesh, amount, axis) { // 绕 Z 轴把 X 方向弯成圆弧；amount 为总角度（度）
    if (!amount) return mesh;
    const b = Mesh.bbox(mesh), p = mesh.pos, cx = (b.x0 + b.x1) / 2, w = (b.x1 - b.x0) / 2 || 1;
    const k = (amount * U.DEG) / (2 * w);
    for (let i = 0; i < p.length; i += 3) {
      const u = p[i] - cx;
      if (Math.abs(k) < 1e-7) { p[i + 1] += (k * u * u) / 2; continue; }
      p[i] = cx + Math.sin(k * u) / k; p[i + 1] += (Math.cos(k * u) - 1) / k;
    }
    void axis;
    return Mesh.computeNormals(mesh, 40);
  };
  Mesh.twist = function (mesh, angle, axis) { // 绕 Y 轴扭转，沿 Y 方向线性分布
    if (!angle) return mesh;
    const b = Mesh.bbox(mesh), p = mesh.pos, cy = (b.y0 + b.y1) / 2, h = (b.y1 - b.y0) || 1, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    for (let i = 0; i < p.length; i += 3) {
      const a = (angle * U.DEG * (p[i + 1] - cy)) / h, c = Math.cos(a), s = Math.sin(a), x = p[i] - cx, z = p[i + 2] - cz;
      p[i] = cx + x * c - z * s; p[i + 2] = cz + x * s + z * c;
    }
    void axis;
    return Mesh.computeNormals(mesh, 40);
  };

  // 网格细分：分裂过长的内部边（每个三角形每轮至多一条，保证协调）
  Mesh.refine = function (mesh, maxLen) {
    const pos = Array.from(mesh.pos), idx = mesh.idx;
    let T = [];
    for (let i = 0; i < idx.length; i += 3) T.push([idx[i], idx[i + 1], idx[i + 2]]);
    const key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
    const d2 = (a, b) => (pos[a * 3] - pos[b * 3]) ** 2 + (pos[a * 3 + 1] - pos[b * 3 + 1]) ** 2 + (pos[a * 3 + 2] - pos[b * 3 + 2]) ** 2;
    for (let pass = 0; pass < 60; pass++) {
      const map = new Map();
      for (let ti = 0; ti < T.length; ti++) { const t = T[ti]; for (let e = 0; e < 3; e++) { const k = key(t[e], t[(e + 1) % 3]); const arr = map.get(k); if (arr) arr.push(ti); else map.set(k, [ti]); } }
      const edges = [];
      map.forEach((tis, k) => { const a = Math.floor(k / 4194304), b = k % 4194304, l2 = d2(a, b); if (l2 > maxLen * maxLen && tis.length === 2) edges.push({ a: a, b: b, tis: tis, l2: l2 }); });
      if (!edges.length) break;
      edges.sort((x, y) => y.l2 - x.l2);
      const claimed = new Uint8Array(T.length), mids = new Map();
      for (const e of edges) {
        if (claimed[e.tis[0]] || claimed[e.tis[1]]) continue;
        claimed[e.tis[0]] = claimed[e.tis[1]] = 1;
        const m = pos.length / 3;
        pos.push((pos[e.a * 3] + pos[e.b * 3]) / 2, (pos[e.a * 3 + 1] + pos[e.b * 3 + 1]) / 2, (pos[e.a * 3 + 2] + pos[e.b * 3 + 2]) / 2);
        mids.set(key(e.a, e.b), m);
      }
      const NT = [];
      for (let ti = 0; ti < T.length; ti++) {
        const t = T[ti];
        if (!claimed[ti]) { NT.push(t); continue; }
        let done = false;
        for (let e = 0; e < 3 && !done; e++) { const a = t[e], b = t[(e + 1) % 3], c = t[(e + 2) % 3], m = mids.get(key(a, b)); if (m !== undefined) { NT.push([a, m, c], [m, b, c]); done = true; } }
        if (!done) NT.push(t);
      }
      T = NT;
      if (pos.length / 3 > 60000) break;
    }
    const tris = new Uint32Array(T.length * 3);
    for (let i = 0; i < T.length; i++) { tris[i * 3] = T[i][0]; tris[i * 3 + 1] = T[i][1]; tris[i * 3 + 2] = T[i][2]; }
    return Mesh.computeNormals(Mesh.make(new Float32Array(pos), tris), 40);
  };

  // ---------------- BVH ----------------
  function BVH(pos, idx) { this.build(pos, idx); }
  BVH.prototype.build = function (pos, idx) {
    const n = idx.length / 3;
    this.pos = pos; this.idx = idx; this.n = n;
    const cen = new Float32Array(n * 3);
    for (let f = 0; f < n; f++) {
      const a = idx[f * 3] * 3, b = idx[f * 3 + 1] * 3, c = idx[f * 3 + 2] * 3;
      cen[f * 3] = (pos[a] + pos[b] + pos[c]) / 3; cen[f * 3 + 1] = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3; cen[f * 3 + 2] = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
    }
    this.cen = cen;
    const order = new Int32Array(n);
    this.order = order;
    for (let i = 0; i < n; i++) order[i] = i;
    const cap = Math.max(1, n * 2);
    this.nb = new Float32Array(cap * 6); this.nl = new Int32Array(cap); this.nr = new Int32Array(cap); this.ns = new Int32Array(cap); this.nc = new Int32Array(cap);
    let count = 0;
    const self = this;
    const build = (start, end) => {
      const node = count++;
      if (end - start <= 4) { self.ns[node] = start; self.nc[node] = end - start; self.nl[node] = -1; self.nr[node] = -1; self.fitNode(node); return node; }
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let i = start; i < end; i++) { const f = order[i]; for (let k = 0; k < 3; k++) { const v = cen[f * 3 + k]; if (v < x0) x0 = v; if (v > x1) x1 = v; } }
      const ax = x1 - x0 >= y1 - y0 && x1 - x0 >= z1 - z0 ? 0 : (y1 - y0 >= z1 - z0 ? 1 : 2);
      const sub = Array.prototype.slice.call(order.subarray(start, end));
      sub.sort((p, q) => cen[p * 3 + ax] - cen[q * 3 + ax]);
      for (let i = start; i < end; i++) order[i] = sub[i - start];
      const mid = (start + end) >> 1;
      self.ns[node] = start; self.nc[node] = 0;
      self.nl[node] = build(start, mid); self.nr[node] = build(mid, end);
      self.unionNode(node);
      return node;
    };
    if (n > 0) build(0, n); else { this.nc[0] = 0; this.nl[0] = -1; this.count = 0; }
    this.count = count;
  };
  BVH.prototype.fitNode = function (node) {
    const pos = this.pos, idx = this.idx, nb = this.nb, s = this.ns[node], e = s + this.nc[node], o = node * 6;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = s; i < e; i++) {
      const f = this.order[i];
      for (let k = 0; k < 3; k++) {
        const v = idx[f * 3 + k] * 3;
        if (pos[v] < x0) x0 = pos[v]; if (pos[v] > x1) x1 = pos[v];
        if (pos[v + 1] < y0) y0 = pos[v + 1]; if (pos[v + 1] > y1) y1 = pos[v + 1];
        if (pos[v + 2] < z0) z0 = pos[v + 2]; if (pos[v + 2] > z1) z1 = pos[v + 2];
      }
    }
    nb[o] = x0; nb[o + 1] = y0; nb[o + 2] = z0; nb[o + 3] = x1; nb[o + 4] = y1; nb[o + 5] = z1;
  };
  BVH.prototype.unionNode = function (node) {
    const nb = this.nb, l = this.nl[node] * 6, r = this.nr[node] * 6, o = node * 6;
    for (let k = 0; k < 3; k++) { nb[o + k] = Math.min(nb[l + k], nb[r + k]); nb[o + 3 + k] = Math.max(nb[l + 3 + k], nb[r + 3 + k]); }
  };
  BVH.prototype.refit = function (pos) {
    this.pos = pos;
    for (let node = this.count - 1; node >= 0; node--) { if (this.nl[node] < 0) this.fitNode(node); else this.unionNode(node); }
  };
  function triPts(pos, idx, f, out) {
    const a = idx[f * 3] * 3, b = idx[f * 3 + 1] * 3, c = idx[f * 3 + 2] * 3;
    out[0] = pos[a]; out[1] = pos[a + 1]; out[2] = pos[a + 2]; out[3] = pos[b]; out[4] = pos[b + 1]; out[5] = pos[b + 2]; out[6] = pos[c]; out[7] = pos[c + 1]; out[8] = pos[c + 2];
    return out;
  }
  const _t = new Float64Array(9);
  function closestOnTri(p, t, out) { // Ericson
    const ax = t[0], ay = t[1], az = t[2], bx = t[3], by = t[4], bz = t[5], cx = t[6], cy = t[7], cz = t[8];
    const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
    const apx = p[0] - ax, apy = p[1] - ay, apz = p[2] - az;
    const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
    let u, v, w;
    if (d1 <= 0 && d2 <= 0) { u = 1; v = 0; w = 0; }
    else {
      const bpx = p[0] - bx, bpy = p[1] - by, bpz = p[2] - bz;
      const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
      if (d3 >= 0 && d4 <= d3) { u = 0; v = 1; w = 0; }
      else {
        const vc = d1 * d4 - d3 * d2;
        if (vc <= 0 && d1 >= 0 && d3 <= 0) { v = d1 / (d1 - d3); u = 1 - v; w = 0; }
        else {
          const cpx = p[0] - cx, cpy = p[1] - cy, cpz = p[2] - cz;
          const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
          if (d6 >= 0 && d5 <= d6) { u = 0; v = 0; w = 1; }
          else {
            const vb = d5 * d2 - d1 * d6;
            if (vb <= 0 && d2 >= 0 && d6 <= 0) { w = d2 / (d2 - d6); u = 1 - w; v = 0; }
            else {
              const va = d3 * d6 - d5 * d4;
              if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); v = 1 - w; u = 0; }
              else { const den = 1 / (va + vb + vc); v = vb * den; w = vc * den; u = 1 - v - w; }
            }
          }
        }
      }
    }
    out[0] = ax * u + bx * v + cx * w; out[1] = ay * u + by * v + cy * w; out[2] = az * u + bz * v + cz * w;
    return (out[0] - p[0]) ** 2 + (out[1] - p[1]) ** 2 + (out[2] - p[2]) ** 2;
  }
  function triNormal(t, out) {
    const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2], vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    out[0] = nx / l; out[1] = ny / l; out[2] = nz / l; return out;
  }
  const _q = new Float64Array(3), _n = new Float64Array(3);
  BVH.prototype.closest = function (p, maxD) { // 最近点
    if (!this.count) return null;
    const nb = this.nb, stack = [0]; let best = maxD * maxD, bf = -1;
    const bx = [0, 0, 0];
    while (stack.length) {
      const node = stack.pop(), o = node * 6;
      const dx = Math.max(nb[o] - p[0], 0, p[0] - nb[o + 3]), dy = Math.max(nb[o + 1] - p[1], 0, p[1] - nb[o + 4]), dz = Math.max(nb[o + 2] - p[2], 0, p[2] - nb[o + 5]);
      if (dx * dx + dy * dy + dz * dz > best) continue;
      if (this.nl[node] < 0) {
        const s = this.ns[node], e = s + this.nc[node];
        for (let i = s; i < e; i++) {
          const f = this.order[i];
          const d2 = closestOnTri(p, triPts(this.pos, this.idx, f, _t), _q);
          if (d2 < best) { best = d2; bf = f; bx[0] = _q[0]; bx[1] = _q[1]; bx[2] = _q[2]; }
        }
      } else { stack.push(this.nl[node], this.nr[node]); }
    }
    if (bf < 0) return null;
    triNormal(triPts(this.pos, this.idx, bf, _t), _n);
    return { d: Math.sqrt(best), tri: bf, q: [bx[0], bx[1], bx[2]], n: [_n[0], _n[1], _n[2]] };
  };
  // 线段 p0→p1 与三角形求交（双面），返回最小 t
  BVH.prototype.segment = function (p0, p1) {
    if (!this.count) return null;
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
    const nb = this.nb, stack = [0]; let best = 1.0001, bf = -1;
    const ex0 = Math.min(p0[0], p1[0]), ex1 = Math.max(p0[0], p1[0]), ey0 = Math.min(p0[1], p1[1]), ey1 = Math.max(p0[1], p1[1]), ez0 = Math.min(p0[2], p1[2]), ez1 = Math.max(p0[2], p1[2]);
    while (stack.length) {
      const node = stack.pop(), o = node * 6;
      if (nb[o] > ex1 || nb[o + 3] < ex0 || nb[o + 1] > ey1 || nb[o + 4] < ey0 || nb[o + 2] > ez1 || nb[o + 5] < ez0) continue;
      if (this.nl[node] < 0) {
        const s = this.ns[node], e = s + this.nc[node];
        for (let i = s; i < e; i++) {
          const f = this.order[i], t = triPts(this.pos, this.idx, f, _t);
          const e1x = t[3] - t[0], e1y = t[4] - t[1], e1z = t[5] - t[2], e2x = t[6] - t[0], e2y = t[7] - t[1], e2z = t[8] - t[2];
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (Math.abs(det) < 1e-12) continue;
          const inv = 1 / det, tx = p0[0] - t[0], ty = p0[1] - t[1], tz = p0[2] - t[2];
          const u = (tx * px + ty * py + tz * pz) * inv;
          if (u < -1e-6 || u > 1 + 1e-6) continue;
          const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
          const v = (dx * qx + dy * qy + dz * qz) * inv;
          if (v < -1e-6 || u + v > 1 + 1e-6) continue;
          const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (tt >= 0 && tt < best) { best = tt; bf = f; }
        }
      } else stack.push(this.nl[node], this.nr[node]);
    }
    if (bf < 0) return null;
    triNormal(triPts(this.pos, this.idx, bf, _t), _n);
    return { t: best, tri: bf, n: [_n[0], _n[1], _n[2]] };
  };
  BVH.prototype.raycast = function (o, d, tmax) {
    const e = [o[0] + d[0] * (tmax || 1e5), o[1] + d[1] * (tmax || 1e5), o[2] + d[2] * (tmax || 1e5)];
    const r = this.segment(o, e);
    if (!r) return null;
    return { t: r.t * (tmax || 1e5), tri: r.tri, n: r.n, p: [o[0] + d[0] * r.t * (tmax || 1e5), o[1] + d[1] * r.t * (tmax || 1e5), o[2] + d[2] * r.t * (tmax || 1e5)] };
  };
  Mesh.BVH = BVH;
})();
