/* 几何：三角网格、挤出、基础体、细分、变形、法线、射线求交
 * 世界坐标：x 右、y 下、z 朝向观众（左手系）。正面三角形满足 n = (c-a)×(b-a) 指向外侧。
 */
(function () {
  'use strict';
  const AE = window.AE, U = AE.U, P = AE.Path;
  const G = (AE.Geom = {});

  G.mesh = (pos, idx, col) => {
    const m = {
      pos: pos instanceof Float32Array ? pos : new Float32Array(pos),
      idx: idx instanceof Uint32Array ? idx : new Uint32Array(idx),
      col: col ? (col instanceof Float32Array ? col : new Float32Array(col)) : null,
      nrm: null, nv: 0, ni: 0,
    };
    m.nv = m.pos.length / 3; m.ni = m.idx.length;
    return m;
  };
  G.clone = (m) => {
    const o = { pos: new Float32Array(m.pos), idx: new Uint32Array(m.idx), col: m.col ? new Float32Array(m.col) : null, nrm: m.nrm ? new Float32Array(m.nrm) : null, nv: m.nv, ni: m.ni };
    return o;
  };
  G.merge = (list) => {
    list = list.filter((m) => m && m.ni > 0);
    if (!list.length) return G.mesh([], []);
    if (list.length === 1) return list[0];
    let nv = 0, ni = 0;
    for (const m of list) { nv += m.nv; ni += m.ni; }
    const pos = new Float32Array(nv * 3), idx = new Uint32Array(ni), nrm = new Float32Array(nv * 3);
    const anyCol = list.some((m) => m.col);
    const col = anyCol ? new Float32Array(nv * 4) : null;
    let vo = 0, io = 0;
    for (const m of list) {
      pos.set(m.pos, vo * 3);
      if (m.nrm) nrm.set(m.nrm, vo * 3);
      if (col) { if (m.col) col.set(m.col, vo * 4); else for (let i = 0; i < m.nv; i++) { col[(vo + i) * 4] = 1; col[(vo + i) * 4 + 1] = 1; col[(vo + i) * 4 + 2] = 1; col[(vo + i) * 4 + 3] = 1; } }
      for (let i = 0; i < m.ni; i++) idx[io + i] = m.idx[i] + vo;
      vo += m.nv; io += m.ni;
    }
    return { pos, idx, col, nrm, nv, ni };
  };
  G.bounds = (m) => {
    const p = m.pos;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i];
      if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1];
      if (p[i + 2] < z0) z0 = p[i + 2]; if (p[i + 2] > z1) z1 = p[i + 2];
    }
    if (!isFinite(x0)) return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0], center: [0, 0, 0] };
    return { min: [x0, y0, z0], max: [x1, y1, z1], size: [x1 - x0, y1 - y0, z1 - z0], center: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] };
  };
  G.transform = (m, mat) => {
    const p = m.pos, o = m.pos;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      o[i] = mat[0] * x + mat[4] * y + mat[8] * z + mat[12];
      o[i + 1] = mat[1] * x + mat[5] * y + mat[9] * z + mat[13];
      o[i + 2] = mat[2] * x + mat[6] * y + mat[10] * z + mat[14];
    }
    m.nrm = null;
    return m;
  };
  G.transformCopy = (m, mat) => G.transform(G.clone(m), mat);

  /* ---------- 法线（折痕角） ----------
   * split=true 时按 (位置, 法线组) 拆分顶点（用于新建网格）；否则只为现有顶点重算法线（变形后）。
   */
  G.computeNormals = (m, creaseDeg, split, fast) => {
    const pos = m.pos, idx = m.idx, nv = pos.length / 3, nt = idx.length / 3;
    if (fast && !split) {
      // 快速路径：只按顶点索引累加面法线（变形后重算法线用；拓扑不变时与折痕角结果几乎一致）
      const nrm = new Float32Array(nv * 3);
      for (let t = 0; t < nt; t++) {
        const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
        const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
        const nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux;
        for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k] * 3; nrm[v] += nx; nrm[v + 1] += ny; nrm[v + 2] += nz; }
      }
      for (let v = 0; v < nv; v++) { const l = Math.hypot(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]) || 1; nrm[v * 3] /= l; nrm[v * 3 + 1] /= l; nrm[v * 3 + 2] /= l; }
      m.nrm = nrm;
      return m;
    }
    const fa = new Float32Array(nt * 3), fn = new Float32Array(nt * 3);
    for (let t = 0; t < nt; t++) {
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
      // n = (c-a) × (b-a)
      const nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux;
      const l = Math.hypot(nx, ny, nz) || 1e-20;
      fa[t * 3] = nx; fa[t * 3 + 1] = ny; fa[t * 3 + 2] = nz;
      fn[t * 3] = nx / l; fn[t * 3 + 1] = ny / l; fn[t * 3 + 2] = nz / l;
    }
    // 按位置焊接
    const wid = new Int32Array(nv), wlist = [], map = new Map();
    const Q = 2000;
    for (let v = 0; v < nv; v++) {
      const k = Math.round(pos[v * 3] * Q) + ',' + Math.round(pos[v * 3 + 1] * Q) + ',' + Math.round(pos[v * 3 + 2] * Q);
      let w = map.get(k);
      if (w === undefined) { w = wlist.length; map.set(k, w); wlist.push([]); }
      wid[v] = w;
    }
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) wlist[wid[idx[t * 3 + k]]].push(t);
    const cosT = Math.cos((creaseDeg === undefined ? 40 : creaseDeg) * U.DEG);
    const cornerNormal = (t, out) => {
      const list = wlist[wid[idx[t * 3]]], tx = fn[t * 3], ty = fn[t * 3 + 1], tz = fn[t * 3 + 2];
      let nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < list.length; i++) {
        const t2 = list[i];
        if (fn[t2 * 3] * tx + fn[t2 * 3 + 1] * ty + fn[t2 * 3 + 2] * tz >= cosT) { nx += fa[t2 * 3]; ny += fa[t2 * 3 + 1]; nz += fa[t2 * 3 + 2]; }
      }
      const l = Math.hypot(nx, ny, nz);
      if (l < 1e-20) { out[0] = tx; out[1] = ty; out[2] = tz; } else { out[0] = nx / l; out[1] = ny / l; out[2] = nz / l; }
    };
    const tmp = [0, 0, 0];
    if (!split) {
      const nrm = new Float32Array(nv * 3), cnt = new Uint16Array(nv);
      for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
        const v = idx[t * 3 + k];
        cornerNormal(t, tmp);
        nrm[v * 3] += tmp[0]; nrm[v * 3 + 1] += tmp[1]; nrm[v * 3 + 2] += tmp[2]; cnt[v]++;
      }
      for (let v = 0; v < nv; v++) {
        if (!cnt[v]) continue;
        const l = Math.hypot(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]) || 1;
        nrm[v * 3] /= l; nrm[v * 3 + 1] /= l; nrm[v * 3 + 2] /= l;
      }
      m.nrm = nrm;
      return m;
    }
    // 拆分：每个 (顶点, 量化法线) 组合一个新顶点
    const npos = [], ncol = m.col ? [] : null, nidx = new Uint32Array(idx.length), vmap = new Map();
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k];
      cornerNormal(t, tmp);
      const key = v + '|' + Math.round(tmp[0] * 50) + ',' + Math.round(tmp[1] * 50) + ',' + Math.round(tmp[2] * 50);
      let n = vmap.get(key);
      if (n === undefined) {
        n = npos.length / 3;
        npos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
        if (ncol) ncol.push(m.col[v * 4], m.col[v * 4 + 1], m.col[v * 4 + 2], m.col[v * 4 + 3]);
        vmap.set(key, n);
      }
      nidx[t * 3 + k] = n;
    }
    m.pos = new Float32Array(npos); m.idx = nidx; m.col = ncol ? new Float32Array(ncol) : null;
    m.nv = m.pos.length / 3; m.ni = nidx.length;
    m.nrm = new Float32Array(m.nv * 3);
    for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
      cornerNormal(t, tmp);
      const n = nidx[t * 3 + k];
      m.nrm[n * 3] = tmp[0]; m.nrm[n * 3 + 1] = tmp[1]; m.nrm[n * 3 + 2] = tmp[2];
    }
    return m;
  };
  G.finalize = (m, creaseDeg) => (m.ni ? G.computeNormals(m, creaseDeg === undefined ? 40 : creaseDeg, true) : m);

  /* ---------- 挤出 ----------
   * set: { cnts:[Cnt], cap?:{key,pos,idx} }（cap 为内部缓存）
   * opts: { depth, bevel, bevelSegs, depthSegs }
   */
  G.extrudeSet = (set, opts) => {
    const depth = Math.max(0, opts.depth || 0);
    // set.solid：已实体化（互不重叠、方向统一）的轮廓；否则按嵌套关系统一方向
    const src = set.solid || (set.cnts || []).filter((c) => P.cntN(c) >= 3);
    if (!src.length) return null;
    const cnts = set.solid ? src : P.normalizeSolid(src);
    if (depth <= 1e-4) {
      const tri = P.triangulate(cnts);
      const pos = new Float32Array(tri.pos.length / 2 * 3);
      for (let i = 0, j = 0; i < tri.pos.length; i += 2, j += 3) { pos[j] = tri.pos[i]; pos[j + 1] = tri.pos[i + 1]; }
      const m = G.mesh(pos, tri.idx, set.col || null);
      return m;
    }
    let bevel = Math.max(0, Math.min(opts.bevel || 0, depth / 2));
    const S = bevel > 0 ? Math.max(1, opts.bevelSegs || 3) : 0;
    const depthSegs = Math.max(1, opts.depthSegs || 1);
    const support = bevel > 0 ? bevel * 0.7 : 0;
    const ringDefs = []; // {inset, z, cap:true 表示属于端面环}
    if (bevel > 0) {
      ringDefs.push({ inset: bevel + support, z: 0, cap: true });
      for (let k = 0; k <= S; k++) { const a = (k / S) * Math.PI / 2; ringDefs.push({ inset: bevel * (1 - Math.sin(a)), z: bevel * (1 - Math.cos(a)) }); }
      for (let k = 1; k < depthSegs; k++) ringDefs.push({ inset: 0, z: bevel + ((depth - 2 * bevel) * k) / depthSegs });
      for (let k = S; k >= 0; k--) { const a = (k / S) * Math.PI / 2; ringDefs.push({ inset: bevel * (1 - Math.sin(a)), z: depth - bevel * (1 - Math.cos(a)) }); }
      ringDefs.push({ inset: bevel + support, z: depth, cap: true });
    } else {
      for (let k = 0; k <= depthSegs; k++) ringDefs.push({ inset: 0, z: (depth * k) / depthSegs });
    }
    const R = ringDefs.length, off = [];
    let total = 0;
    for (const c of cnts) { off.push(total); total += P.cntN(c); }
    const pos = new Float32Array(R * total * 3);
    // set.col: 该轮廓组的统一顶点色 [r,g,b,a]（例如逐字不透明度），可为 null
    const c0 = set.col && set.col.length >= 4 ? set.col : null;
    const col = c0 ? new Float32Array(R * total * 4) : null;
    const insetMax = bevel > 0 ? bevel + support : 0, fac = insetMax > 0 ? P.insetFactors(cnts, insetMax) : null;
    const rings = ringDefs.map((rd) => cnts.map((c, ci) => (rd.inset > 1e-9 ? P.offsetCnt(c, rd.inset, fac ? fac[ci] : null) : c)));
    for (let r = 0; r < R; r++) for (let ci = 0; ci < cnts.length; ci++) {
      const p = rings[r][ci].pts, o = (r * total + off[ci]) * 3, z = ringDefs[r].z;
      for (let i = 0; i < p.length; i += 2) { const q = o + (i >> 1) * 3; pos[q] = p[i]; pos[q + 1] = p[i + 1]; pos[q + 2] = z; }
      if (col) { const co = (r * total + off[ci]) * 4; for (let i = 0; i < p.length; i += 2) { col[co + i * 2] = c0[0]; col[co + i * 2 + 1] = c0[1]; col[co + i * 2 + 2] = c0[2]; col[co + i * 2 + 3] = c0[3]; } }
    }
    const idx = [];
    for (let r = 0; r + 1 < R; r++) for (let ci = 0; ci < cnts.length; ci++) {
      const n = P.cntN(cnts[ci]);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const a = r * total + off[ci] + i, b = r * total + off[ci] + j, c = (r + 1) * total + off[ci] + j, d = (r + 1) * total + off[ci] + i;
        idx.push(a, b, c, a, c, d);
      }
    }
    // 端面
    const capKey = bevel > 0 ? 'b' + bevel.toFixed(4) + 's' + support.toFixed(4) : 'flat';
    if (!set.cap || set.cap.key !== capKey || set.cap.src !== set.cnts) {
      const tri = P.triangulate(bevel > 0 ? rings[0] : cnts, opts.quality ? { quality: true, spacing: opts.spacing } : undefined);
      set.cap = { key: capKey, src: set.cnts, pos: tri.pos, idx: tri.idx };
    }
    const cap = set.cap, nCap = cap.pos.length / 2;
    const capPos = new Float32Array(nCap * 3), capIdx = [];
    for (let i = 0, j = 0; i < cap.pos.length; i += 2, j += 3) { capPos[j] = cap.pos[i]; capPos[j + 1] = cap.pos[i + 1]; }
    for (let i = 0; i < cap.idx.length; i += 3) capIdx.push(cap.idx[i], cap.idx[i + 1], cap.idx[i + 2]);
    const base = pos.length / 3, baseBack = base + nCap;
    // 正面（z = depth）
    for (let i = 0; i < cap.idx.length; i++) idx.push(cap.idx[i] + base);
    // 背面（z = 0，反向）
    for (let i = 0; i < cap.idx.length; i += 3) idx.push(cap.idx[i] + baseBack, cap.idx[i + 2] + baseBack, cap.idx[i + 1] + baseBack);
    const allPos = new Float32Array(pos.length + nCap * 6);
    allPos.set(pos, 0);
    for (let i = 0; i < capPos.length; i += 3) {
      allPos[base * 3 + i] = capPos[i]; allPos[base * 3 + i + 1] = capPos[i + 1]; allPos[base * 3 + i + 2] = depth;
      allPos[baseBack * 3 + i] = capPos[i]; allPos[baseBack * 3 + i + 1] = capPos[i + 1]; allPos[baseBack * 3 + i + 2] = 0;
    }
    let allCol = null;
    if (col) {
      allCol = new Float32Array(col.length + nCap * 8);
      allCol.set(col, 0);
      for (let i = 0; i < nCap; i++) { allCol.set(c0, (base + i) * 4); allCol.set(c0, (baseBack + i) * 4); }
    }
    const m = G.mesh(allPos, idx, allCol);
    G.computeNormals(m, 40, true);
    return m;
  };

  /* ---------- 基础体 ---------- */
  const orientOutward = (m, fn) => {
    const p = m.pos, idx = m.idx;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux;
      const cx = (p[a] + p[b] + p[c]) / 3, cy = (p[a + 1] + p[b + 1] + p[c + 1]) / 3, cz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
      const d = fn(cx, cy, cz);
      if (nx * d[0] + ny * d[1] + nz * d[2] < 0) { const k = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = k; }
    }
    return m;
  };
  G.box = (w, h, d) => {
    const x = w / 2, y = h / 2, z = d / 2, pos = [];
    for (let i = 0; i < 8; i++) pos.push(i & 1 ? x : -x, i & 2 ? y : -y, i & 4 ? z : -z);
    const idx = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
    return G.finalize(orientOutward(G.mesh(pos, idx), (cx, cy, cz) => [cx, cy, cz]));
  };
  G.plane = (w, h, sx, sy) => {
    sx = Math.max(1, sx | 0); sy = Math.max(1, sy | 0);
    const pos = [], idx = [];
    for (let j = 0; j <= sy; j++) for (let i = 0; i <= sx; i++) pos.push((i / sx - 0.5) * w, (j / sy - 0.5) * h, 0);
    for (let j = 0; j < sy; j++) for (let i = 0; i < sx; i++) {
      const a = j * (sx + 1) + i, b = a + 1, c = a + sx + 2, d = a + sx + 1;
      idx.push(a, b, c, a, c, d);
    }
    return G.finalize(orientOutward(G.mesh(pos, idx), () => [0, 0, 1]));
  };
  G.sphere = (r, seg) => {
    seg = seg || 24;
    const pos = [], idx = [], rings = Math.max(6, seg >> 1);
    for (let j = 0; j <= rings; j++) {
      const v = j / rings, phi = v * Math.PI;
      for (let i = 0; i <= seg; i++) { const th = (i / seg) * U.TAU; pos.push(r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th)); }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i, b = a + seg + 1;
      if (j > 0) idx.push(a, b, a + 1);
      if (j < rings - 1) idx.push(a + 1, b, b + 1);
    }
    return G.finalize(orientOutward(G.mesh(pos, idx), (x, y, z) => [x, y, z]), 80);
  };
  G.cylinder = (r, h, seg, r2) => {
    seg = seg || 28; if (r2 === undefined) r2 = r;
    const pos = [], idx = [], hh = h / 2;
    for (let i = 0; i < seg; i++) { const a = (i / seg) * U.TAU, c = Math.cos(a), s = Math.sin(a); pos.push(c * r, -hh, s * r); }
    for (let i = 0; i < seg; i++) { const a = (i / seg) * U.TAU, c = Math.cos(a), s = Math.sin(a); pos.push(c * r2, hh, s * r2); }
    pos.push(0, -hh, 0, 0, hh, 0);
    const c0 = seg * 2, c1 = c0 + 1;
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      idx.push(i, seg + i, seg + j, i, seg + j, j);
      idx.push(c0, i, j, c1, seg + j, seg + i);
    }
    const m = G.mesh(pos, idx);
    const p = m.pos, ix = m.idx;
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux;
      const cy = (p[a + 1] + p[b + 1] + p[c + 1]) / 3, cx = (p[a] + p[b] + p[c]) / 3, cz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
      const d = Math.abs(cy) > hh - 1e-6 ? [0, cy, 0] : [cx, 0, cz];
      if (nx * d[0] + ny * d[1] + nz * d[2] < 0) { const k = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = k; }
    }
    return G.finalize(m, 50);
  };
  G.torus = (R, r, seg, tube) => {
    seg = seg || 32; tube = tube || 12;
    const pos = [], idx = [];
    for (let j = 0; j <= seg; j++) {
      const u = (j / seg) * U.TAU;
      for (let i = 0; i <= tube; i++) { const v = (i / tube) * U.TAU; pos.push((R + r * Math.cos(v)) * Math.cos(u), r * Math.sin(v), (R + r * Math.cos(v)) * Math.sin(u)); }
    }
    for (let j = 0; j < seg; j++) for (let i = 0; i < tube; i++) {
      const a = j * (tube + 1) + i, b = a + tube + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const m = G.mesh(pos, idx), p = m.pos, ix = m.idx;
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux;
      const cx = (p[a] + p[b] + p[c]) / 3, cy = (p[a + 1] + p[b + 1] + p[c + 1]) / 3, cz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3;
      const l = Math.hypot(cx, cz) || 1, rx = cx - (cx / l) * R, rz = cz - (cz / l) * R;
      if (nx * rx + ny * cy + nz * rz < 0) { const k = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = k; }
    }
    return G.finalize(m, 80);
  };
  // 沿三维折线生成圆管：curve {pts:Float64Array xyz, closed}
  G.tube = (curve, radius, radial) => {
    radial = radial || 8;
    const p = curve.pts, n = p.length / 3;
    if (n < 2) return null;
    const pos = [], idx = [];
    let ux = 0, uy = 0, uz = 0; // 平行输运参考
    const closed = !!curve.closed;
    for (let i = 0; i < n; i++) {
      const a = closed ? ((i - 1 + n) % n) * 3 : Math.max(0, i - 1) * 3, b = closed ? ((i + 1) % n) * 3 : Math.min(n - 1, i + 1) * 3;
      let tx = p[b] - p[a], ty = p[b + 1] - p[a + 1], tz = p[b + 2] - p[a + 2];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      if (i === 0) { if (Math.abs(ty) < 0.9) { ux = 0; uy = 1; uz = 0; } else { ux = 1; uy = 0; uz = 0; } }
      // n1 = normalize(u - t (u·t))
      const d = ux * tx + uy * ty + uz * tz;
      let nx = ux - tx * d, ny = uy - ty * d, nz = uz - tz * d;
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      ux = nx; uy = ny; uz = nz;
      const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx;
      for (let k = 0; k < radial; k++) {
        const an = (k / radial) * U.TAU, c = Math.cos(an) * radius, s = Math.sin(an) * radius;
        pos.push(p[i * 3] + nx * c + bx * s, p[i * 3 + 1] + ny * c + by * s, p[i * 3 + 2] + nz * c + bz * s);
      }
    }
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) for (let k = 0; k < radial; k++) {
      const a = i * radial + k, b = i * radial + ((k + 1) % radial), c = ((i + 1) % n) * radial + ((k + 1) % radial), d = ((i + 1) % n) * radial + k;
      idx.push(a, b, c, a, c, d);
    }
    return G.finalize(orientOutward(G.mesh(pos, idx), () => [0, 0, 0]), 80);
  };

  /* ---------- 细分（长边二分，共享中点，无裂缝） ---------- */
  G.subdivide = (m, maxEdge, iters) => {
    let pos = Array.from(m.pos), idx = Array.from(m.idx);
    let col = m.col ? Array.from(m.col) : null;
    const max2 = maxEdge * maxEdge;
    for (let it = 0; it < (iters || 6); it++) {
      const mid = new Map(), out = [];
      let changed = false;
      const getMid = (a, b) => {
        const k = a < b ? a * 1048576 + b : b * 1048576 + a;
        let q = mid.get(k);
        if (q === undefined) {
          q = pos.length / 3;
          pos.push((pos[a * 3] + pos[b * 3]) / 2, (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2, (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2);
          if (col) col.push((col[a * 4] + col[b * 4]) / 2, (col[a * 4 + 1] + col[b * 4 + 1]) / 2, (col[a * 4 + 2] + col[b * 4 + 2]) / 2, (col[a * 4 + 3] + col[b * 4 + 3]) / 2);
          mid.set(k, q);
        }
        return q;
      };
      const long = (a, b) => { const dx = pos[a * 3] - pos[b * 3], dy = pos[a * 3 + 1] - pos[b * 3 + 1], dz = pos[a * 3 + 2] - pos[b * 3 + 2]; return dx * dx + dy * dy + dz * dz > max2; };
      for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t], b = idx[t + 1], c = idx[t + 2];
        const ab = long(a, b), bc = long(b, c), ca = long(c, a);
        const n = (ab ? 1 : 0) + (bc ? 1 : 0) + (ca ? 1 : 0);
        if (n === 0) { out.push(a, b, c); continue; }
        changed = true;
        if (n === 3) {
          const mab = getMid(a, b), mbc = getMid(b, c), mca = getMid(c, a);
          out.push(a, mab, mca, mab, b, mbc, mca, mbc, c, mab, mbc, mca);
        } else if (n === 1) {
          if (ab) { const q = getMid(a, b); out.push(a, q, c, q, b, c); }
          else if (bc) { const q = getMid(b, c); out.push(a, b, q, a, q, c); }
          else { const q = getMid(c, a); out.push(a, b, q, q, b, c); }
        } else {
          if (!ab) { const m1 = getMid(b, c), m2 = getMid(c, a); out.push(m1, c, m2, a, b, m1, a, m1, m2); }
          else if (!bc) { const m1 = getMid(a, b), m2 = getMid(c, a); out.push(m1, b, c, a, m1, m2, m2, m1, c); }
          else { const m1 = getMid(a, b), m2 = getMid(b, c); out.push(m1, b, m2, a, m1, m2, a, m2, c); }
        }
      }
      idx = out;
      if (!changed) break;
    }
    m.pos = new Float32Array(pos); m.idx = new Uint32Array(idx); m.col = col ? new Float32Array(col) : null;
    m.nv = m.pos.length / 3; m.ni = m.idx.length; m.nrm = null;
    return m;
  };

  /* ---------- 变形 ---------- */
  // 图钉（线性混合蒙皮，权重归一化，不撕裂）。pins: [{rest,pos,rot:[度],scale,radius}]
  G.deformPins = (m, pins) => {
    if (!pins || !pins.length) return m;
    const p = m.pos, n = p.length / 3;
    const mats = pins.map((pin) => {
      const R = U.m4.mulAll(U.m4.rotZ(pin.rot[2] * U.DEG), U.m4.rotY(pin.rot[1] * U.DEG), U.m4.rotX(pin.rot[0] * U.DEG));
      const S = U.m4.scale(pin.scale[0], pin.scale[1], pin.scale[2]);
      return { M: U.m4.mul(R, S), rest: pin.rest, pos: pin.pos, inv: 1 / Math.max(1e-6, pin.radius || 1e6) };
    });
    const out = new Float32Array(p.length);
    for (let v = 0; v < n; v++) {
      const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
      let wsum = 0, dx = 0, dy = 0, dz = 0;
      for (let i = 0; i < mats.length; i++) {
        const q = mats[i], rx = x - q.rest[0], ry = y - q.rest[1], rz = z - q.rest[2];
        const d2 = (rx * rx + ry * ry + rz * rz) * q.inv * q.inv;
        if (d2 >= 1) continue;
        const k = 1 - d2, w = k * k * k;
        const tx = q.M[0] * rx + q.M[4] * ry + q.M[8] * rz + q.pos[0];
        const ty = q.M[1] * rx + q.M[5] * ry + q.M[9] * rz + q.pos[1];
        const tz = q.M[2] * rx + q.M[6] * ry + q.M[10] * rz + q.pos[2];
        dx += (tx - x) * w; dy += (ty - y) * w; dz += (tz - z) * w; wsum += w;
      }
      // 权重和不足 1 时按 1 归一：单个图钉的影响随距离衰减到 0；多个图钉重叠时按权重混合
      if (wsum > 1e-9) { const den = Math.max(1, wsum); out[v * 3] = x + dx / den; out[v * 3 + 1] = y + dy / den; out[v * 3 + 2] = z + dz / den; }
      else { out[v * 3] = x; out[v * 3 + 1] = y; out[v * 3 + 2] = z; }
    }
    m.pos = out; m.nrm = null;
    return m;
  };
  // 弯曲：沿 axis（'x'|'y'）方向把网格弯成圆弧，angle 为总角度（度）
  G.bend = (m, o) => {
    const ang = (o.angle || 0) * U.DEG;
    if (Math.abs(ang) < 1e-5) return m;
    const b = G.bounds(m), p = m.pos, ax = o.axis === 'y' ? 1 : 0, rd = 1 - ax;
    const c = b.center, L = Math.max(1e-6, b.size[ax]), r = L / ang;
    for (let i = 0; i < p.length; i += 3) {
      const u = p[i + ax] - c[ax], rad = p[i + rd] - c[rd];
      const th = (ang * u) / L, rr = r + rad;
      p[i + ax] = c[ax] + rr * Math.sin(th);
      p[i + rd] = c[rd] + rr * Math.cos(th) - r;
    }
    m.nrm = null;
    return m;
  };
  // 扭转：绕 axis（'x'|'y'|'z'）旋转，角度随坐标线性变化
  G.twist = (m, o) => {
    const ang = (o.angle || 0) * U.DEG;
    if (Math.abs(ang) < 1e-5) return m;
    const b = G.bounds(m), p = m.pos, ax = o.axis === 'x' ? 0 : o.axis === 'y' ? 1 : 2;
    const u = (ax + 1) % 3, v = (ax + 2) % 3, c = b.center, L = Math.max(1e-6, b.size[ax]);
    for (let i = 0; i < p.length; i += 3) {
      const th = (ang * (p[i + ax] - b.min[ax])) / L, cs = Math.cos(th), sn = Math.sin(th);
      const a = p[i + u] - c[u], d = p[i + v] - c[v];
      p[i + u] = c[u] + a * cs - d * sn; p[i + v] = c[v] + a * sn + d * cs;
    }
    m.nrm = null;
    return m;
  };
  // 通用位移：fn(x,y,z,out) 写入 out[0..2]
  G.displace = (m, fn) => {
    const p = m.pos, o = [0, 0, 0];
    for (let i = 0; i < p.length; i += 3) { fn(p[i], p[i + 1], p[i + 2], o); p[i] += o[0]; p[i + 1] += o[1]; p[i + 2] += o[2]; }
    m.nrm = null;
    return m;
  };

  /* ---------- 射线求交（拾取） ---------- */
  // 返回最近命中 {t, tri, point:[x,y,z], normal:[x,y,z]} 或 null
  G.raycast = (m, o, d, twoSided) => {
    const p = m.pos, idx = m.idx;
    let best = Infinity, bt = -1, bu = 0, bv = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2];
      const e2x = p[c] - p[a], e2y = p[c + 1] - p[a + 1], e2z = p[c + 2] - p[a + 2];
      const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-12) continue;
      if (!twoSided && det > 0) continue; // 只命中正面（n=(c-a)×(b-a) 与 d 同向时为背面）
      const inv = 1 / det, tx = o[0] - p[a], ty = o[1] - p[a + 1], tz = o[2] - p[a + 2];
      const u = (tx * px + ty * py + tz * pz) * inv;
      if (u < 0 || u > 1) continue;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
      const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
      if (v < 0 || u + v > 1) continue;
      const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (tt > 1e-6 && tt < best) { best = tt; bt = t; bu = u; bv = v; }
    }
    if (bt < 0) return null;
    const a = idx[bt] * 3, b = idx[bt + 1] * 3, c = idx[bt + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    let nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux;
    const l = Math.hypot(nx, ny, nz) || 1;
    return { t: best, tri: bt / 3, point: [o[0] + d[0] * best, o[1] + d[1] * best, o[2] + d[2] * best], normal: [nx / l, ny / l, nz / l], bary: [1 - bu - bv, bu, bv] };
  };
})();
