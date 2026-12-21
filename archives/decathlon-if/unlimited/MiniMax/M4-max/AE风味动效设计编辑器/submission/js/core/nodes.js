/* 程序节点：类型化端口的可视化节点图，按连线求值生成/处理几何
 * 端口类型：geo（几何：曲线 + 网格 + 点）、field（场）、num（标量）、vec（向量）、color（颜色）
 */
(function () {
  'use strict';
  const AE = window.AE, U = AE.U, P = AE.Path, G = AE.Geom, M = AE.Model, C = AE.Content;
  const N = (AE.Nodes = {});
  let stamp = -1;
  const cache = new Map();
  const errors = (N.errors = new Map());
  N.clearCache = () => { cache.clear(); stamp = -1; };
  const v = M.v;

  /* ---------- 几何集合 ---------- */
  const empty = () => ({ curves: [], mesh: null, points: null });
  const cloneGeo = (g) => ({ curves: g.curves.map((c) => ({ pts: new Float64Array(c.pts), closed: c.closed, set: c.set || 0 })), mesh: g.mesh ? G.clone(g.mesh) : null, points: g.points ? { pos: new Float64Array(g.points.pos), nrm: new Float64Array(g.points.nrm), n: g.points.n } : null });
  const mergeGeo = (list) => {
    const o = empty();
    for (const g of list) {
      if (!g) continue;
      for (const c of g.curves) o.curves.push(c);
      if (g.mesh) o.mesh = G.merge([o.mesh, g.mesh]);
      if (g.points) {
        if (!o.points) o.points = { pos: new Float64Array(g.points.pos), nrm: new Float64Array(g.points.nrm), n: g.points.n };
        else { const a = o.points, b = g.points, pos = new Float32Array(a.pos.length + b.pos.length), nrm = new Float32Array(pos.length); pos.set(a.pos); pos.set(b.pos, a.pos.length); nrm.set(a.nrm); nrm.set(b.nrm, a.nrm.length); o.points = { pos, nrm, n: a.n + b.n }; }
      }
    }
    return o;
  };
  const eachMesh = (g, fn) => { if (g.mesh) fn(g.mesh); };
  const xf = (g, mat) => {
    const o = cloneGeo(g);
    if (o.mesh) G.transform(o.mesh, mat);
    for (const c of o.curves) { const p = c.pts; for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; p[i] = mat[0] * x + mat[4] * y + mat[8] * z + mat[12]; p[i + 1] = mat[1] * x + mat[5] * y + mat[9] * z + mat[13]; p[i + 2] = mat[2] * x + mat[6] * y + mat[10] * z + mat[14]; } }
    if (o.points) { const p = o.points.pos, n = o.points.nrm; for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; p[i] = mat[0] * x + mat[4] * y + mat[8] * z + mat[12]; p[i + 1] = mat[1] * x + mat[5] * y + mat[9] * z + mat[13]; p[i + 2] = mat[2] * x + mat[6] * y + mat[10] * z + mat[14]; const a = n[i], b = n[i + 1], c = n[i + 2]; n[i] = mat[0] * a + mat[4] * b + mat[8] * c; n[i + 1] = mat[1] * a + mat[5] * b + mat[9] * c; n[i + 2] = mat[2] * a + mat[6] * b + mat[10] * c; } }
    return o;
  };
  const TRS = (tr, ro, sc) => U.m4.mulAll(U.m4.translate(tr[0], tr[1], tr[2] || 0), U.m4.rotZ((ro[2] || 0) * U.DEG), U.m4.rotY((ro[1] || 0) * U.DEG), U.m4.rotX((ro[0] || 0) * U.DEG), U.m4.scale(sc[0], sc[1], sc[2] === undefined ? sc[0] : sc[2]));
  const curve3 = (pts2, closed, set) => { const n = pts2.length / 2, p = new Float64Array(n * 3); for (let i = 0; i < n; i++) { p[i * 3] = pts2[i * 2]; p[i * 3 + 1] = pts2[i * 2 + 1]; } return { pts: p, closed: !!closed, set: set || 0 }; };
  const curvesOf = (cnts) => cnts.map((c, i) => curve3(c.pts, c.closed, i));
  const toCnts = (g) => g.curves.map((c) => { const n = c.pts.length / 3, p = new Float64Array(n * 2); for (let i = 0; i < n; i++) { p[i * 2] = c.pts[i * 3]; p[i * 2 + 1] = c.pts[i * 3 + 1]; } return { pts: p, closed: c.closed }; });
  const vec3 = (a, d) => (typeof a === 'number' ? [a, a, a] : a && a.length >= 3 ? a : d || [0, 0, 0]);
  const num = (a, d) => (typeof a === 'number' && isFinite(a) ? a : d || 0);
  N.empty = empty; N.cloneGeo = cloneGeo; N.mergeGeo = mergeGeo;

  /* ---------- 场 ---------- */
  const field = (fn) => ({ eval: fn });
  const FIELD_TYPES = {
    falloff: (c, R, str, fo, dir) => field((x, y, z, t, o) => { const dx = x - c[0], dy = y - c[1], dz = z - c[2], d = Math.hypot(dx, dy, dz); o[0] = o[1] = o[2] = 0; if (d >= R || !str) return o; const k = Math.pow(1 - (d / R) * (d / R), fo); const dl = Math.hypot(dir[0], dir[1], dir[2]); if (dl > 1e-6) { o[0] = (dir[0] / dl) * str * k; o[1] = (dir[1] / dl) * str * k; o[2] = (dir[2] / dl) * str * k; } else if (d > 1e-6) { o[0] = (dx / d) * str * k; o[1] = (dy / d) * str * k; o[2] = (dz / d) * str * k; } return o; }),
    noise: (s, str, sp, sd, R, c) => field((x, y, z, t, o) => { const dx = x - c[0], dy = y - c[1], dz = z - c[2], d = Math.hypot(dx, dy, dz); const k = d < R ? 1 - (d / R) * (d / R) : 0; o[0] = U.noise3(x * s, y * s, z * s + sp * t, sd) * str * k; o[1] = U.noise3(x * s + 31.4, y * s + 17.1, z * s - sp * t, sd + 11) * str * k; o[2] = U.noise3(x * s - 12.7, y * s + 45.9, z * s + sp * t * 0.7, sd + 23) * str * k; return o; }),
    vortex: (c, R, str, fo, ax) => field((x, y, z, t, o) => { const dx = x - c[0], dy = y - c[1], dz = z - c[2], d = Math.hypot(dx, dy, dz); o[0] = o[1] = o[2] = 0; if (d >= R || !str) return o; const k = Math.pow(1 - (d / R) * (d / R), fo); const tx = ax[1] * dz - ax[2] * dy, ty = ax[2] * dx - ax[0] * dz, tz = ax[0] * dy - ax[1] * dx, tl = Math.hypot(tx, ty, tz); if (tl > 1e-6) { o[0] = (tx / tl) * str * k; o[1] = (ty / tl) * str * k; o[2] = (tz / tl) * str * k; } return o; }),
  };

  /* ---------- 节点类型 ---------- */
  const p = M.P;
  const T = (N.TYPES = {});
  const def = (type, o) => { T[type] = Object.assign({ type, inputs: [], outputs: [], params: [] }, o); };
  const layerParam = (label, filter) => ({ key: 'layerId', label, type: 'layer', filter });
  def('pathIn', { label: '路径输入', cat: '输入', color: '#4f8cff', outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [layerParam('形状图层', 'shape'), { key: 'shape', label: '内置', type: 'select', options: ['layer', 'rect', 'ellipse', 'line'], def: 'layer' }, { key: 'size', label: '尺寸', type: 'vec', def: [200, 200] }, { key: 'pos', label: '位置', type: 'vec', def: [0, 0] }],
    eval: (i, q, ctx) => {
      if (q.shape === 'layer') { const L = M.findLayer(ctx.comp, q.layerId); if (!L || L.type !== 'shape') return { geo: empty() }; return { geo: { curves: curvesOf(C.shapeDraws(L, ctx.t).flatMap((d) => d.cnts)), mesh: null, points: null } }; }
      const path = q.shape === 'rect' ? P.rect(q.pos[0], q.pos[1], q.size[0], q.size[1], 0) : q.shape === 'ellipse' ? P.ellipse(q.pos[0], q.pos[1], q.size[0], q.size[1]) : P.line(q.pos[0] - q.size[0] / 2, q.pos[1], q.pos[0] + q.size[0] / 2, q.pos[1]);
      return { geo: { curves: curvesOf(P.flattenAll(path, 0.25)), mesh: null, points: null } };
    } });
  def('textIn', { label: '文字输入', cat: '输入', color: '#4f8cff', outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [layerParam('文字图层', 'text'), { key: 'text', label: '内置文字', type: 'text', def: '锻' }, { key: 'size', label: '字号', type: 'num', def: 300, min: 1 }],
    eval: (i, q, ctx) => {
      const src = M.findLayer(ctx.comp, q.layerId);
      let chars;
      if (src && src.type === 'text') chars = C.textChars(src, ctx.t);
      else chars = AE.Font.layout(q.text, { size: q.size, align: 'center', valign: 'middle' }).chars.map((c) => ({ cnts: c.cnts, matrix: [1, 0, 0, 1, c.x, c.y] }));
      const curves = [];
      chars.forEach((c, k) => { for (const q2 of c.cnts) curves.push(curve3(P.cntTransform(q2, c.matrix).pts, true, k)); });
      return { geo: { curves, mesh: null, points: null } };
    } });
  def('meshIn', { label: '实体输入', cat: '输入', color: '#4f8cff', outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [layerParam('几何图层', 'geo')],
    eval: (i, q, ctx) => { const L = M.findLayer(ctx.comp, q.layerId); if (!L || L.type !== 'geo' || L === ctx.L) return { geo: empty() }; const m = C.geoMesh(L, ctx.t); return { geo: { curves: [], mesh: m ? G.clone(m) : null, points: null } }; } });
  def('grid', { label: '网格', cat: '生成', color: '#3fb27f', outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'size', label: '尺寸', type: 'vec', def: [400, 400] }, { key: 'verts', label: '顶点数', type: 'vec', def: [8, 8] }],
    eval: (i, q) => ({ geo: { curves: [], mesh: G.plane(q.size[0], q.size[1], Math.max(1, Math.round(q.verts[0])), Math.max(1, Math.round(q.verts[1]))), points: null } }) });
  def('cube', { label: '立方体', cat: '生成', color: '#3fb27f', outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'size', label: '尺寸', type: 'vec', def: [100, 100, 100] }], eval: (i, q) => ({ geo: { curves: [], mesh: G.box(q.size[0], q.size[1], q.size[2] || 100), points: null } }) });
  def('sphere', { label: '球体', cat: '生成', color: '#3fb27f', outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'radius', label: '半径', type: 'num', def: 60, min: 0.1 }, { key: 'segs', label: '分段', type: 'num', def: 24, min: 6 }], eval: (i, q) => ({ geo: { curves: [], mesh: G.sphere(q.radius, Math.round(q.segs)), points: null } }) });
  def('cylinder', { label: '圆柱', cat: '生成', color: '#3fb27f', outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'radius', label: '半径', type: 'num', def: 40, min: 0.1 }, { key: 'height', label: '高度', type: 'num', def: 200 }, { key: 'radius2', label: '顶半径', type: 'num', def: 40, min: 0 }], eval: (i, q) => ({ geo: { curves: [], mesh: G.cylinder(q.radius, q.height, 28, q.radius2), points: null } }) });
  def('circle', { label: '圆', cat: '生成', color: '#3fb27f', outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'radius', label: '半径', type: 'num', def: 100, min: 0.1 }, { key: 'res', label: '分段', type: 'num', def: 48, min: 3 }], eval: (i, q) => ({ geo: { curves: [curve3(P.flatten(P.ellipse(0, 0, q.radius * 2, q.radius * 2), 0.25).pts, true, 0)], mesh: null, points: null } }) });
  def('spiral', { label: '螺旋线', cat: '生成', color: '#3fb27f', outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'turns', label: '圈数', type: 'num', def: 3, min: 0.1 }, { key: 'radius', label: '半径', type: 'num', def: 100, min: 0 }, { key: 'height', label: '高度', type: 'num', def: 300 }, { key: 'res', label: '每圈分段', type: 'num', def: 32, min: 4 }],
    eval: (i, q) => { const n = Math.max(2, Math.round(q.turns * q.res)), pts = new Float64Array((n + 1) * 3); for (let k = 0; k <= n; k++) { const u = k / n, a = u * q.turns * U.TAU; pts[k * 3] = Math.cos(a) * q.radius; pts[k * 3 + 1] = Math.sin(a) * q.radius; pts[k * 3 + 2] = (u - 0.5) * q.height; } return { geo: { curves: [{ pts, closed: false, set: 0 }], mesh: null, points: null } }; } });
  def('transform', { label: '变换', cat: '处理', color: '#c58b2a', inputs: [{ name: 'geo', label: '几何', type: 'geo' }, { name: 'translate', label: '位移', type: 'vec' }, { name: 'rotate', label: '旋转', type: 'vec' }, { name: 'scale', label: '缩放', type: 'vec' }], outputs: [{ name: 'geo', label: '几何', type: 'geo' }],
    params: [{ key: 'translate', label: '位移', type: 'vec', def: [0, 0, 0] }, { key: 'rotate', label: '旋转', type: 'vec', def: [0, 0, 0] }, { key: 'scale', label: '缩放', type: 'vec', def: [1, 1, 1] }],
    eval: (i, q) => ({ geo: xf(i.geo || empty(), TRS(vec3(i.translate, q.translate), vec3(i.rotate, q.rotate), vec3(i.scale, q.scale))) }) });
  def('extrude', { label: '挤出', cat: '处理', color: '#c58b2a', inputs: [{ name: 'geo', label: '曲线', type: 'geo' }, { name: 'depth', label: '深度', type: 'num' }, { name: 'bevel', label: '倒角', type: 'num' }], outputs: [{ name: 'geo', label: '几何', type: 'geo' }],
    params: [{ key: 'depth', label: '深度', type: 'num', def: 60, min: 0 }, { key: 'bevel', label: '倒角', type: 'num', def: 4, min: 0 }, { key: 'segs', label: '深度分段', type: 'num', def: 4, min: 1 }, { key: 'subdivide', label: '细分边长', type: 'num', def: 0, min: 0 }],
    eval: (i, q) => {
      const g = i.geo || empty(), depth = num(i.depth, q.depth), bevel = num(i.bevel, q.bevel), parts = [], bySet = new Map();
      // 节点曲线为三维点数组，挤出前转成二维轮廓并按 set 分组（每组一个实体）
      toCnts(g).forEach((c, ci) => { const k = g.curves[ci].set || 0; if (!bySet.has(k)) bySet.set(k, []); bySet.get(k).push(c); });
      for (const cnts of bySet.values()) {
        const m = G.extrudeSet({ cnts }, { depth, bevel, bevelSegs: 3, depthSegs: Math.max(1, Math.round(q.segs)), quality: q.subdivide > 0, spacing: q.subdivide > 0 ? Math.max(6, q.subdivide) : 0 });
        if (m && m.ni) { if (q.subdivide > 0) { G.subdivide(m, q.subdivide); G.computeNormals(m, 40, false); } parts.push(m); }
      }
      return { geo: { curves: [], mesh: parts.length ? G.merge(parts) : null, points: null } };
    } });
  def('curveToMesh', { label: '曲线转网格', cat: '处理', color: '#c58b2a', inputs: [{ name: 'geo', label: '曲线', type: 'geo' }, { name: 'radius', label: '半径', type: 'num' }], outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'radius', label: '半径', type: 'num', def: 6, min: 0.1 }, { key: 'radial', label: '截面分段', type: 'num', def: 8, min: 3 }],
    eval: (i, q) => { const g = i.geo || empty(), r = num(i.radius, q.radius), parts = []; for (const c of g.curves) { const m = G.tube(c, r, Math.max(3, Math.round(q.radial))); if (m && m.ni) parts.push(m); } return { geo: { curves: [], mesh: parts.length ? G.merge(parts) : null, points: null } }; } });
  def('distribute', { label: '分布点', cat: '生成', color: '#3fb27f', inputs: [{ name: 'geo', label: '几何', type: 'geo' }, { name: 'count', label: '数量', type: 'num' }], outputs: [{ name: 'geo', label: '点', type: 'geo' }],
    params: [{ key: 'count', label: '数量', type: 'num', def: 100, min: 0 }, { key: 'seed', label: '种子', type: 'num', def: 1, min: 0 }],
    eval: (i, q) => {
      const g = i.geo || empty(), n = Math.max(0, Math.min(20000, Math.round(num(i.count, q.count)))), rnd = U.rng(Math.round(q.seed) * 7919 + 13);
      const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
      if (g.mesh && g.mesh.ni) {
        const m = g.mesh, idx = m.idx, p = m.pos, cum = new Float64Array(idx.length / 3);
        let tot = 0;
        for (let t = 0; t < idx.length; t += 3) { const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3; const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]; tot += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); cum[t / 3] = tot; }
        for (let k = 0; k < n; k++) {
          const r = rnd() * tot; let lo = 0, hi = cum.length - 1;
          while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < r) lo = mid + 1; else hi = mid; }
          const t = lo * 3, a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
          let u = rnd(), w = rnd(); if (u + w > 1) { u = 1 - u; w = 1 - w; }
          for (let d = 0; d < 3; d++) { pos[k * 3 + d] = p[a + d] + (p[b + d] - p[a + d]) * u + (p[c + d] - p[a + d]) * w; }
          const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
          let nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux; const l = Math.hypot(nx, ny, nz) || 1;
          nrm[k * 3] = nx / l; nrm[k * 3 + 1] = ny / l; nrm[k * 3 + 2] = nz / l;
        }
      } else if (g.curves.length) {
        const segs = [];
        let tot = 0;
        for (const c of g.curves) { const p = c.pts, np = p.length / 3, ns = c.closed ? np : np - 1; for (let s = 0; s < ns; s++) { const a = s * 3, b = ((s + 1) % np) * 3; tot += Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]); segs.push([c, a, b, tot]); } }
        for (let k = 0; k < n; k++) {
          const r = rnd() * tot; let lo = 0, hi = segs.length - 1;
          while (lo < hi) { const mid = (lo + hi) >> 1; if (segs[mid][3] < r) lo = mid + 1; else hi = mid; }
          const [c, a, b] = segs[lo], p = c.pts, u = rnd();
          for (let d = 0; d < 3; d++) pos[k * 3 + d] = p[a + d] + (p[b + d] - p[a + d]) * u;
          const tx = p[b] - p[a], ty = p[b + 1] - p[a + 1], l = Math.hypot(tx, ty) || 1;
          nrm[k * 3] = ty / l; nrm[k * 3 + 1] = -tx / l; nrm[k * 3 + 2] = 0;
        }
      }
      return { geo: { curves: [], mesh: null, points: { pos, nrm, n } } };
    } });
  def('instance', { label: '实例化', cat: '处理', color: '#c58b2a', inputs: [{ name: 'points', label: '点', type: 'geo' }, { name: 'geo', label: '实例', type: 'geo' }, { name: 'scale', label: '缩放', type: 'num' }], outputs: [{ name: 'geo', label: '几何', type: 'geo' }],
    params: [{ key: 'scale', label: '缩放', type: 'num', def: 1, min: 0 }, { key: 'align', label: '对齐法线', type: 'bool', def: false }, { key: 'seed', label: '种子', type: 'num', def: 1, min: 0 }],
    eval: (i, q) => {
      const pts = i.points && i.points.points, inst = i.geo || empty();
      if (!pts || !inst.mesh) return { geo: empty() };
      const s = num(i.scale, q.scale), parts = [], rnd = U.rng(Math.round(q.seed) * 31 + 7);
      for (let k = 0; k < pts.n; k++) {
        const m = G.clone(inst.mesh), r = q.align ? rnd() * 360 : 0;
        let mat = U.m4.mulAll(U.m4.translate(pts.pos[k * 3], pts.pos[k * 3 + 1], pts.pos[k * 3 + 2]), U.m4.rotZ(r), U.m4.scale(s, s, s));
        if (q.align) { const nx = pts.nrm[k * 3], ny = pts.nrm[k * 3 + 1], nz = pts.nrm[k * 3 + 2]; mat = U.m4.mul(U.m4.translate(pts.pos[k * 3], pts.pos[k * 3 + 1], pts.pos[k * 3 + 2]), alignZ(nx, ny, nz)); mat = U.m4.mul(mat, U.m4.scale(s, s, s)); }
        parts.push(G.transform(m, mat));
      }
      return { geo: { curves: [], mesh: parts.length ? G.merge(parts) : null, points: null } };
    } });
  // 把 +z 对齐到法线的旋转
  function alignZ(nx, ny, nz) {
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    let ax = -ny, ay = nx, az = 0; const al = Math.hypot(ax, ay);
    if (al < 1e-6) return nz > 0 ? U.m4.ident() : U.m4.rotX(Math.PI);
    ax /= al; ay /= al;
    const ang = Math.acos(U.clamp(nz, -1, 1)), c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
    return new Float64Array([t * ax * ax + c, t * ax * ay + s * az, t * ax * az - s * ay, 0, t * ax * ay - s * az, t * ay * ay + c, t * ay * az + s * ax, 0, t * ax * az + s * ay, t * ay * az - s * ax, t * az * az + c, 0, 0, 0, 0, 1]);
  }
  def('array', { label: '阵列', cat: '处理', color: '#c58b2a', inputs: [{ name: 'geo', label: '几何', type: 'geo' }, { name: 'offset', label: '偏移', type: 'vec' }], outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'count', label: '数量', type: 'num', def: 3, min: 1 }, { key: 'offset', label: '偏移', type: 'vec', def: [150, 0, 0] }, { key: 'rot', label: '每步旋转', type: 'vec', def: [0, 0, 0] }],
    eval: (i, q) => { const g = i.geo || empty(), off = vec3(i.offset, q.offset), n = Math.max(1, Math.min(200, Math.round(q.count))), parts = []; for (let k = 0; k < n; k++) parts.push(xf(g, TRS([off[0] * k, off[1] * k, off[2] * k], [q.rot[0] * k, q.rot[1] * k, q.rot[2] * k], [1, 1, 1]))); return { geo: mergeGeo(parts) }; } });
  def('mirror', { label: '镜像', cat: '处理', color: '#c58b2a', inputs: [{ name: 'geo', label: '几何', type: 'geo' }], outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'axis', label: '轴', type: 'select', options: ['x', 'y', 'z'], def: 'x' }, { key: 'keep', label: '保留原件', type: 'bool', def: true }],
    eval: (i, q) => { const g = i.geo || empty(), s = q.axis === 'x' ? [-1, 1, 1] : q.axis === 'y' ? [1, -1, 1] : [1, 1, -1]; const m = xf(g, U.m4.scale(s[0], s[1], s[2])); flip(m); return { geo: q.keep ? mergeGeo([g, m]) : m }; } });
  function flip(g) { if (g.mesh) { const ix = g.mesh.idx; for (let t = 0; t < ix.length; t += 3) { const k = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = k; } g.mesh.nrm = null; G.computeNormals(g.mesh, 40, false); } for (const c of g.curves) { const p = c.pts, n = p.length / 3; for (let a = 0, b = n - 1; a < b; a++, b--) for (let d = 0; d < 3; d++) { const k = p[a * 3 + d]; p[a * 3 + d] = p[b * 3 + d]; p[b * 3 + d] = k; } } }
  def('join', { label: '合并', cat: '处理', color: '#c58b2a', inputs: [{ name: 'geo', label: '几何', type: 'geo', multi: true }], outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [], eval: (i) => ({ geo: mergeGeo(Array.isArray(i.geo) ? i.geo : [i.geo]) }) });
  def('boolean', { label: '布尔运算', cat: '处理', color: '#c58b2a', inputs: [{ name: 'a', label: 'A', type: 'geo' }, { name: 'b', label: 'B', type: 'geo' }], outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'op', label: '运算', type: 'select', options: ['union', 'difference', 'intersect'], def: 'difference' }],
    eval: (i, q) => ({ geo: { curves: curvesOf(P.boolean(toCnts(i.a || empty()), toCnts(i.b || empty()), q.op)), mesh: null, points: null } }) });
  def('trim', { label: '修剪曲线', cat: '处理', color: '#c58b2a', inputs: [{ name: 'geo', label: '曲线', type: 'geo' }, { name: 'start', label: '起点', type: 'num' }, { name: 'end', label: '终点', type: 'num' }], outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'start', label: '起点%', type: 'num', def: 0, min: 0, max: 100 }, { key: 'end', label: '终点%', type: 'num', def: 100, min: 0, max: 100 }],
    eval: (i, q) => { const g = i.geo || empty(), cnts = toCnts(g).map((c) => P.cntTrim(c, num(i.start, q.start) / 100, num(i.end, q.end) / 100)).filter((c) => c.pts.length >= 4); return { geo: { curves: curvesOf(cnts), mesh: null, points: null } }; } });
  def('offset', { label: '偏移曲线', cat: '处理', color: '#c58b2a', inputs: [{ name: 'geo', label: '曲线', type: 'geo' }, { name: 'dist', label: '距离', type: 'num' }], outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'dist', label: '距离', type: 'num', def: 10 }],
    eval: (i, q) => ({ geo: { curves: curvesOf(toCnts(i.geo || empty()).map((c) => P.offsetCnt(c, num(i.dist, q.dist)))), mesh: null, points: null } }) });
  def('subdivide', { label: '细分网格', cat: '处理', color: '#c58b2a', inputs: [{ name: 'geo', label: '几何', type: 'geo' }, { name: 'edge', label: '边长', type: 'num' }], outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'edge', label: '最大边长', type: 'num', def: 20, min: 0.5 }],
    eval: (i, q) => { const g = cloneGeo(i.geo || empty()); if (g.mesh) { G.subdivide(g.mesh, Math.max(0.5, num(i.edge, q.edge))); G.computeNormals(g.mesh, 40, false); } return { geo: g }; } });
  def('bend', { label: '弯曲', cat: '处理', color: '#c58b2a', inputs: [{ name: 'geo', label: '几何', type: 'geo' }, { name: 'angle', label: '角度', type: 'num' }], outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'angle', label: '角度', type: 'num', def: 45 }, { key: 'axis', label: '轴', type: 'select', options: ['x', 'y'], def: 'x' }],
    eval: (i, q) => { const g = cloneGeo(i.geo || empty()); if (g.mesh) { G.bend(g.mesh, { angle: num(i.angle, q.angle), axis: q.axis }); G.computeNormals(g.mesh, 40, false); } return { geo: g }; } });
  def('twist', { label: '扭转', cat: '处理', color: '#c58b2a', inputs: [{ name: 'geo', label: '几何', type: 'geo' }, { name: 'angle', label: '角度', type: 'num' }], outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'angle', label: '角度', type: 'num', def: 45 }, { key: 'axis', label: '轴', type: 'select', options: ['x', 'y', 'z'], def: 'z' }],
    eval: (i, q) => { const g = cloneGeo(i.geo || empty()); if (g.mesh) { G.twist(g.mesh, { angle: num(i.angle, q.angle), axis: q.axis }); G.computeNormals(g.mesh, 40, false); } return { geo: g }; } });
  const tmp = [0, 0, 0];
  def('fieldDeform', { label: '场变形', cat: '处理', color: '#c58b2a', inputs: [{ name: 'geo', label: '几何', type: 'geo' }, { name: 'field', label: '场', type: 'field' }, { name: 'strength', label: '强度', type: 'num' }], outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'strength', label: '强度', type: 'num', def: 1 }],
    eval: (i, q, ctx) => {
      const g = cloneGeo(i.geo || empty()), f = i.field, s = num(i.strength, q.strength);
      if (!f || !f.eval || !s) return { geo: g };
      const t = ctx.t, apply = (arr) => { for (let k = 0; k < arr.length; k += 3) { f.eval(arr[k], arr[k + 1], arr[k + 2], t, tmp); arr[k] += tmp[0] * s; arr[k + 1] += tmp[1] * s; arr[k + 2] += tmp[2] * s; } };
      if (g.mesh) { apply(g.mesh.pos); G.computeNormals(g.mesh, 40, false); }
      for (const c of g.curves) apply(c.pts);
      if (g.points) apply(g.points.pos);
      return { geo: g };
    } });
  def('noiseDisplace', { label: '噪波位移', cat: '处理', color: '#c58b2a', inputs: [{ name: 'geo', label: '几何', type: 'geo' }, { name: 'strength', label: '强度', type: 'num' }], outputs: [{ name: 'geo', label: '几何', type: 'geo' }], params: [{ key: 'scale', label: '缩放', type: 'num', def: 0.01, min: 0.0001 }, { key: 'strength', label: '强度', type: 'num', def: 10 }, { key: 'speed', label: '速度', type: 'num', def: 0.5 }, { key: 'seed', label: '种子', type: 'num', def: 1 }],
    eval: (i, q, ctx) => {
      const g = cloneGeo(i.geo || empty()), s = q.scale, str = num(i.strength, q.strength), sp = q.speed * ctx.t, sd = Math.round(q.seed) | 0;
      const apply = (arr) => { for (let k = 0; k < arr.length; k += 3) { const x = arr[k], y = arr[k + 1], z = arr[k + 2]; arr[k] += U.noise3(x * s, y * s, z * s + sp, sd) * str; arr[k + 1] += U.noise3(x * s + 31.4, y * s + 17.1, z * s - sp, sd + 11) * str; arr[k + 2] += U.noise3(x * s - 12.7, y * s + 45.9, z * s + sp, sd + 23) * str; } };
      if (g.mesh) { apply(g.mesh.pos); G.computeNormals(g.mesh, 40, false); }
      for (const c of g.curves) apply(c.pts);
      if (g.points) apply(g.points.pos);
      return { geo: g };
    } });
  // 场
  def('fieldIn', { label: '场输入', cat: '场', color: '#b05fc4', outputs: [{ name: 'field', label: '场', type: 'field' }], params: [{ key: 'fieldId', label: '空间场', type: 'field' }],
    eval: (i, q, ctx) => { const f = C.fieldById(q.fieldId); if (!f) return { field: null }; return { field: field((x, y, z, t, o) => C.fieldValue(f, x, y, z, ctx.t, o)) }; } });
  def('falloff', { label: '距离衰减场', cat: '场', color: '#b05fc4', inputs: [{ name: 'center', label: '中心', type: 'vec' }, { name: 'radius', label: '半径', type: 'num' }, { name: 'strength', label: '强度', type: 'num' }], outputs: [{ name: 'field', label: '场', type: 'field' }],
    params: [{ key: 'center', label: '中心', type: 'vec', def: [0, 0, 0] }, { key: 'radius', label: '半径', type: 'num', def: 300, min: 1 }, { key: 'strength', label: '强度', type: 'num', def: 50 }, { key: 'falloff', label: '衰减', type: 'num', def: 2, min: 0.1 }, { key: 'direction', label: '方向', type: 'vec', def: [0, 0, 0] }],
    eval: (i, q) => ({ field: FIELD_TYPES.falloff(vec3(i.center, q.center), Math.max(1, num(i.radius, q.radius)), num(i.strength, q.strength), q.falloff, q.direction) }) });
  def('noiseField', { label: '噪声场', cat: '场', color: '#b05fc4', inputs: [{ name: 'strength', label: '强度', type: 'num' }], outputs: [{ name: 'field', label: '场', type: 'field' }],
    params: [{ key: 'scale', label: '缩放', type: 'num', def: 0.005, min: 0.0001 }, { key: 'strength', label: '强度', type: 'num', def: 60 }, { key: 'speed', label: '速度', type: 'num', def: 0.6 }, { key: 'seed', label: '种子', type: 'num', def: 1 }, { key: 'center', label: '中心', type: 'vec', def: [0, 0, 0] }, { key: 'radius', label: '半径', type: 'num', def: 2000, min: 1 }],
    eval: (i, q) => ({ field: FIELD_TYPES.noise(q.scale, num(i.strength, q.strength), q.speed, Math.round(q.seed) | 0, Math.max(1, q.radius), q.center) }) });
  def('vortex', { label: '旋涡场', cat: '场', color: '#b05fc4', inputs: [{ name: 'center', label: '中心', type: 'vec' }, { name: 'strength', label: '强度', type: 'num' }], outputs: [{ name: 'field', label: '场', type: 'field' }],
    params: [{ key: 'center', label: '中心', type: 'vec', def: [0, 0, 0] }, { key: 'radius', label: '半径', type: 'num', def: 300, min: 1 }, { key: 'strength', label: '强度', type: 'num', def: 50 }, { key: 'falloff', label: '衰减', type: 'num', def: 2, min: 0.1 }, { key: 'axis', label: '轴', type: 'vec', def: [0, 0, 1] }],
    eval: (i, q) => { const a = q.axis, al = Math.hypot(a[0], a[1], a[2]) || 1; return { field: FIELD_TYPES.vortex(vec3(i.center, q.center), Math.max(1, q.radius), num(i.strength, q.strength), q.falloff, [a[0] / al, a[1] / al, a[2] / al]) }; } });
  def('mixField', { label: '场混合', cat: '场', color: '#b05fc4', inputs: [{ name: 'a', label: '场 A', type: 'field' }, { name: 'b', label: '场 B', type: 'field' }, { name: 'factor', label: '系数', type: 'num' }], outputs: [{ name: 'field', label: '场', type: 'field' }], params: [{ key: 'factor', label: 'B 系数', type: 'num', def: 1 }],
    eval: (i, q) => { const a = i.a, b = i.b, k = num(i.factor, q.factor), t2 = [0, 0, 0]; return { field: field((x, y, z, t, o) => { o[0] = o[1] = o[2] = 0; if (a && a.eval) a.eval(x, y, z, t, o); if (b && b.eval) { b.eval(x, y, z, t, t2); o[0] += t2[0] * k; o[1] += t2[1] * k; o[2] += t2[2] * k; } return o; }) }; } });
  // 标量/向量/颜色
  def('value', { label: '数值', cat: '工具', color: '#8a8f98', outputs: [{ name: 'value', label: '值', type: 'num' }], params: [{ key: 'value', label: '值', type: 'num', def: 1 }], eval: (i, q) => ({ value: q.value }) });
  def('vector', { label: '向量', cat: '工具', color: '#8a8f98', outputs: [{ name: 'vec', label: '向量', type: 'vec' }], params: [{ key: 'vec', label: '向量', type: 'vec', def: [0, 0, 0] }], eval: (i, q) => ({ vec: q.vec }) });
  def('color', { label: '颜色', cat: '工具', color: '#8a8f98', outputs: [{ name: 'color', label: '颜色', type: 'color' }], params: [{ key: 'color', label: '颜色', type: 'color', def: [1, 1, 1, 1] }], eval: (i, q) => ({ color: q.color }) });
  def('combine', { label: '合并 XYZ', cat: '工具', color: '#8a8f98', inputs: [{ name: 'x', label: 'X', type: 'num' }, { name: 'y', label: 'Y', type: 'num' }, { name: 'z', label: 'Z', type: 'num' }], outputs: [{ name: 'vec', label: '向量', type: 'vec' }], params: [{ key: 'x', label: 'X', type: 'num', def: 0 }, { key: 'y', label: 'Y', type: 'num', def: 0 }, { key: 'z', label: 'Z', type: 'num', def: 0 }], eval: (i, q) => ({ vec: [num(i.x, q.x), num(i.y, q.y), num(i.z, q.z)] }) });
  def('separate', { label: '分离 XYZ', cat: '工具', color: '#8a8f98', inputs: [{ name: 'vec', label: '向量', type: 'vec' }], outputs: [{ name: 'x', label: 'X', type: 'num' }, { name: 'y', label: 'Y', type: 'num' }, { name: 'z', label: 'Z', type: 'num' }], params: [], eval: (i) => { const a = vec3(i.vec, [0, 0, 0]); return { x: a[0], y: a[1], z: a[2] }; } });
  def('math', { label: '数学', cat: '工具', color: '#8a8f98', inputs: [{ name: 'a', label: 'A', type: 'num' }, { name: 'b', label: 'B', type: 'num' }], outputs: [{ name: 'value', label: '值', type: 'num' }], params: [{ key: 'op', label: '运算', type: 'select', options: ['add', 'sub', 'mul', 'div', 'pow', 'min', 'max', 'sin', 'cos', 'abs'], def: 'add' }, { key: 'a', label: 'A', type: 'num', def: 0 }, { key: 'b', label: 'B', type: 'num', def: 1 }],
    eval: (i, q) => { const a = num(i.a, q.a), b = num(i.b, q.b); const r = q.op === 'add' ? a + b : q.op === 'sub' ? a - b : q.op === 'mul' ? a * b : q.op === 'div' ? a / b : q.op === 'pow' ? Math.pow(a, b) : q.op === 'min' ? Math.min(a, b) : q.op === 'max' ? Math.max(a, b) : q.op === 'sin' ? Math.sin(a) : q.op === 'cos' ? Math.cos(a) : Math.abs(a); return { value: r }; } });
  def('mapRange', { label: '映射范围', cat: '工具', color: '#8a8f98', inputs: [{ name: 'value', label: '值', type: 'num' }], outputs: [{ name: 'value', label: '值', type: 'num' }], params: [{ key: 'fromMin', label: '源最小', type: 'num', def: 0 }, { key: 'fromMax', label: '源最大', type: 'num', def: 1 }, { key: 'toMin', label: '目标最小', type: 'num', def: 0 }, { key: 'toMax', label: '目标最大', type: 'num', def: 100 }, { key: 'clamp', label: '钳制', type: 'bool', def: true }],
    eval: (i, q) => { let u = (num(i.value, 0) - q.fromMin) / (q.fromMax - q.fromMin || 1e-9); if (q.clamp) u = U.clamp(u, 0, 1); return { value: q.toMin + (q.toMax - q.toMin) * u }; } });
  def('random', { label: '随机值', cat: '工具', color: '#8a8f98', inputs: [{ name: 'id', label: 'ID', type: 'num' }], outputs: [{ name: 'value', label: '值', type: 'num' }], params: [{ key: 'min', label: '最小', type: 'num', def: 0 }, { key: 'max', label: '最大', type: 'num', def: 1 }, { key: 'seed', label: '种子', type: 'num', def: 1 }], eval: (i, q) => ({ value: q.min + (q.max - q.min) * U.hash2(Math.round(num(i.id, 0)), Math.round(q.seed) * 977) }) });
  def('time', { label: '时间', cat: '工具', color: '#8a8f98', outputs: [{ name: 'seconds', label: '秒', type: 'num' }, { name: 'frame', label: '帧', type: 'num' }], params: [], eval: (i, q, ctx) => ({ seconds: ctx.t, frame: ctx.t * ctx.comp.fps }) });
  def('output', { label: '几何输出', cat: '输出', color: '#e0562a', inputs: [{ name: 'geo', label: '几何', type: 'geo' }], outputs: [], params: [], eval: () => ({}) });
  def('viewer', { label: '查看', cat: '输出', color: '#e0562a', inputs: [{ name: 'geo', label: '几何', type: 'geo' }], outputs: [], params: [], eval: () => ({}) });
  def('groupIn', { label: '组输入', cat: '组', color: '#5c6470', outputs: [], params: [], eval: () => ({}) });
  def('groupOut', { label: '组输出', cat: '组', color: '#5c6470', inputs: [], params: [], eval: () => ({}) });
  N.PORT_COLORS = { geo: '#3fb27f', field: '#b05fc4', num: '#8a8f98', vec: '#4f8cff', color: '#e0a030' };
  N.PORT_LABELS = { geo: '几何', field: '场', num: '标量', vec: '向量', color: '颜色' };
  const COMPAT = { geo: ['geo'], field: ['field'], num: ['num', 'vec', 'color'], vec: ['vec', 'num', 'color'], color: ['color', 'vec', 'num'] };
  N.canConnect = (fromType, toType) => fromType === toType || (COMPAT[toType] || []).indexOf(fromType) >= 0;
  // 隐式转换
  const convert = (val, from, to) => {
    if (val === undefined || val === null) return val;
    if (from === to) return val;
    if (to === 'num') { if (typeof val === 'number') return val; if (Array.isArray(val)) return val[0]; return val; }
    if (to === 'vec') { if (typeof val === 'number') return [val, val, val]; if (Array.isArray(val)) return val.length >= 3 ? [val[0], val[1], val[2]] : [val[0] || 0, val[1] || 0, 1]; return val; }
    if (to === 'color') { if (typeof val === 'number') return [val, val, val, 1]; if (Array.isArray(val)) return val.length >= 4 ? val : val.length === 3 ? [val[0], val[1], val[2], 1] : [val[0], val[1] || 0, val[2] || 0, 1]; return val; }
    return val;
  };

  /* ---------- 图的构建与编辑 ---------- */
  N.newGraph = () => ({ nodes: [], groups: {} });
  N.newNode = (graph, type, x, y) => {
    const d = T[type], params = {};
    for (const q of d.params) params[q.key] = M.cloneProp(M.P(q.def, q.type === 'vec' ? 'vec3' : q.type === 'color' ? 'color' : q.type === 'num' ? 'num' : q.type === 'bool' ? 'bool' : 'str'));
    const n = { id: M.newId('N'), type, name: d.label, x: x || 0, y: y || 0, params, inputs: {} };
    graph.nodes.push(n);
    return n;
  };
  N.nodeDef = (graph, node) => (node.type === 'group' ? graph.groups[node.group] : T[node.type]);
  N.portsOf = (graph, node) => {
    if (node.type === 'group') { const g = graph.groups[node.group]; return { inputs: g.inPorts.map((q) => ({ name: q.name, label: q.label, type: q.type })), outputs: g.outPorts.map((q) => ({ name: q.name, label: q.label, type: q.type })) }; }
    if (node.type === 'groupIn') return { inputs: [], outputs: node.outputs || [] };
    if (node.type === 'groupOut') return { inputs: node.inputs2 || [], outputs: [] };
    const d = T[node.type];
    return { inputs: d.inputs, outputs: d.outputs };
  };
  N.outputType = (graph, node, port) => { const p = N.portsOf(graph, node).outputs.find((q) => q.name === port); return p ? p.type : null; };
  N.inputType = (graph, node, port) => { const p = N.portsOf(graph, node).inputs.find((q) => q.name === port); return p ? p.type : null; };
  N.connect = (graph, from, fromPort, to, toPort) => {
    const ft = N.outputType(graph, from, fromPort), tt = N.inputType(graph, to, toPort);
    if (!ft || !tt) return false;
    if (!N.canConnect(ft, tt)) return false;
    const def = N.portsOf(graph, to).inputs.find((q) => q.name === toPort);
    if (def && def.multi) { const arr = to.inputs[toPort] || []; if (!arr.some((c) => c.node === from.id && c.port === fromPort)) arr.push({ node: from.id, port: fromPort }); to.inputs[toPort] = arr; }
    else to.inputs[toPort] = { node: from.id, port: fromPort };
    return true;
  };
  N.disconnect = (graph, to, toPort, fromId, fromPort) => {
    const c = to.inputs[toPort];
    if (!c) return;
    if (Array.isArray(c)) { to.inputs[toPort] = c.filter((x) => !(x.node === fromId && (fromPort === undefined || x.port === fromPort))); if (!to.inputs[toPort].length) delete to.inputs[toPort]; }
    else if (fromId === undefined || (c.node === fromId && (fromPort === undefined || c.port === fromPort))) delete to.inputs[toPort];
  };
  N.removeNode = (graph, id) => {
    graph.nodes = graph.nodes.filter((n) => n.id !== id);
    for (const n of graph.nodes) for (const k in n.inputs) N.disconnect(graph, n, k, id);
  };
  N.duplicateNodes = (graph, ids, dx, dy) => {
    const map = {}, out = [];
    for (const id of ids) {
      const n = graph.nodes.find((q) => q.id === id);
      if (!n) continue;
      const c = { id: M.newId('N'), type: n.type, name: n.name, x: n.x + (dx === undefined ? 30 : dx), y: n.y + (dy === undefined ? 30 : dy), params: {}, inputs: {}, group: n.group };
      for (const k in n.params) c.params[k] = M.cloneProp(n.params[k]);
      if (n.type === 'group') { const g = graph.groups[n.group]; const ng = M.newId('G'); graph.groups[ng] = U.clone(g); c.group = ng; }
      map[id] = c; out.push(c);
    }
    for (const c of out) {
      const n = graph.nodes.find((q) => q.id === Object.keys(map).find((k) => map[k] === c));
      for (const k in n.inputs) { const v = n.inputs[k]; c.inputs[k] = Array.isArray(v) ? v.map((x) => (map[x.node] ? { node: map[x.node].id, port: x.port } : x)) : map[v.node] ? { node: map[v.node].id, port: v.port } : v; }
      graph.nodes.push(c);
    }
    return out;
  };
  // 封装节点组：把所选节点收进一个组节点，外部连线变成组节点的端口
  N.group = (graph, ids, name) => {
    const sel = graph.nodes.filter((n) => ids.indexOf(n.id) >= 0);
    if (!sel.length) return null;
    const inner = { nodes: [], groups: {} }, inPorts = [], outPorts = [], idMap = {};
    const gIn = { id: M.newId('N'), type: 'groupIn', name: '组输入', x: 0, y: 0, params: {}, inputs: {} };
    const gOut = { id: M.newId('N'), type: 'groupOut', name: '组输出', x: 600, y: 0, params: {}, inputs: {} };
    let minX = Infinity, minY = Infinity, maxX = -Infinity;
    for (const n of sel) {
      const c = U.clone(n); c.id = M.newId('N'); idMap[n.id] = c.id;
      if (n.type === 'group') { const ng = M.newId('G'); inner.groups[ng] = U.clone(graph.groups[n.group]); c.group = ng; }
      inner.nodes.push(c);
      minX = Math.min(minX, n.x); minY = Math.min(minY, n.y); maxX = Math.max(maxX, n.x);
    }
    const inMap = {}, outMap = {};
    for (const n of sel) {
      const c = inner.nodes.find((q) => q.id === idMap[n.id]);
      for (const k in n.inputs) {
        const v = n.inputs[k], list = Array.isArray(v) ? v : [v];
        c.inputs[k] = Array.isArray(v) ? [] : undefined;
        for (const e of list) {
          if (idMap[e.node]) { const target = c.inputs[k] === undefined ? (c.inputs[k] = {}) : c.inputs[k]; if (Array.isArray(target)) target.push({ node: idMap[e.node], port: e.port }); else c.inputs[k] = { node: idMap[e.node], port: e.port }; }
          else {
            const key = e.node + '|' + e.port;
            if (!inMap[key]) { const src = graph.nodes.find((q) => q.id === e.node); const pn = src ? N.portsOf(graph, src).outputs.find((q) => q.name === e.port) : null; inMap[key] = { name: 'in' + (inPorts.length + 1), label: (src ? src.name : '?') + '.' + (pn ? pn.label : e.port), type: pn ? pn.type : 'geo', key, from: e }; inPorts.push(inMap[key]); }
            const target = c.inputs[k] === undefined ? (c.inputs[k] = {}) : c.inputs[k];
            if (Array.isArray(target)) target.push({ node: gIn.id, port: inMap[key].name }); else c.inputs[k] = { node: gIn.id, port: inMap[key].name };
          }
        }
        if (Array.isArray(c.inputs[k]) && !c.inputs[k].length) delete c.inputs[k];
      }
    }
    // 外部使用者
    const users = [];
    for (const n of graph.nodes) {
      if (idMap[n.id]) continue;
      for (const k in n.inputs) { const v = n.inputs[k], list = Array.isArray(v) ? v : [v]; for (const e of list) if (idMap[e.node]) users.push({ n, k, e, multi: Array.isArray(v) }); }
    }
    for (const u of users) {
      const key = u.e.node + '|' + u.e.port;
      if (!outMap[key]) { const src = sel.find((q) => q.id === u.e.node); const pn = N.portsOf(graph, src).outputs.find((q) => q.name === u.e.port); outMap[key] = { name: 'out' + (outPorts.length + 1), label: src.name + '.' + (pn ? pn.label : u.e.port), type: pn ? pn.type : 'geo', key, src: u.e.node, port: u.e.port }; outPorts.push(outMap[key]); }
      gOut.inputs[outMap[key].name] = { node: idMap[u.e.node], port: u.e.port };
    }
    gIn.outputs = inPorts.map((q) => ({ name: q.name, label: q.label, type: q.type }));
    gOut.inputs2 = outPorts.map((q) => ({ name: q.name, label: q.label, type: q.type }));
    for (const c of inner.nodes) { c.x -= minX - 220; c.y -= minY; }
    gOut.x = maxX - minX + 440; gOut.y = 0;
    inner.nodes.push(gIn, gOut);
    const gid = M.newId('G');
    graph.groups[gid] = { name: name || '节点组', inPorts, outPorts, graph: inner };
    // 外层：移除所选节点，添加组节点并重连
    for (const n of sel) N.removeNode(graph, n.id);
    const gn = { id: M.newId('N'), type: 'group', name: name || '节点组', x: minX, y: minY, params: {}, inputs: {}, group: gid };
    for (const q of inPorts) gn.inputs[q.name] = { node: q.from.node, port: q.from.port };
    graph.nodes.push(gn);
    for (const u of users) { const q = outMap[u.e.node + '|' + u.e.port]; if (u.multi) u.n.inputs[u.k] = u.n.inputs[u.k].map((e) => (e.node === u.e.node && e.port === u.e.port ? { node: gn.id, port: q.name } : e)); else u.n.inputs[u.k] = { node: gn.id, port: q.name }; }
    return gn;
  };
  N.ungroup = (graph, gid) => {
    const gn = graph.nodes.find((n) => n.id === gid);
    if (!gn || gn.type !== 'group') return null;
    const g = graph.groups[gn.group], inner = g.graph, gIn = inner.nodes.find((n) => n.type === 'groupIn'), gOut = inner.nodes.find((n) => n.type === 'groupOut');
    const moved = inner.nodes.filter((n) => n !== gIn && n !== gOut);
    for (const n of moved) { n.x += gn.x - 220; n.y += gn.y; if (n.type === 'group') { const ng = M.newId('G'); graph.groups[ng] = U.clone(inner.groups[n.group]); n.group = ng; } graph.nodes.push(n); }
    for (const n of graph.nodes) {
      if (n === gn) continue;
      for (const k in n.inputs) {
        const v = n.inputs[k], f = (e) => {
          if (e.node === gn.id) { const q = g.outPorts.find((x) => x.name === e.port), src = q && gOut.inputs[q.name]; return src ? { node: src.node, port: src.port } : null; }
          if (e.node === gIn.id) { const q = g.inPorts.find((x) => x.name === e.port); return q ? { node: gn.inputs[q.name].node, port: gn.inputs[q.name].port } : null; }
          return e;
        };
        if (Array.isArray(v)) n.inputs[k] = v.map(f).filter(Boolean); else { const r = f(v); if (r) n.inputs[k] = r; else delete n.inputs[k]; }
      }
    }
    for (const n of moved) for (const k in n.inputs) { const v = n.inputs[k]; if (v && v.node === gIn.id) { const q = g.inPorts.find((x) => x.name === v.port); if (q && gn.inputs[q.name]) n.inputs[k] = { node: gn.inputs[q.name].node, port: gn.inputs[q.name].port }; else delete n.inputs[k]; } }
    N.removeNode(graph, gid);
    delete graph.groups[gn.group];
    return moved;
  };

  /* ---------- 求值 ---------- */
  // 节点参数是存放在图层上的属性（路径 nodes.nodes.<序号>.params.<key>），可加关键帧/表达式
  function nodeParams(L, node, t) {
    const out = {}, base = 'nodes.nodes.' + L.nodes.nodes.indexOf(node) + '.params.';
    for (const k in node.params) { const pr = node.params[k]; out[k] = pr.keys || pr.exprOn ? M.evalProp(L, base + k, t) : pr.v; }
    return out;
  }
  N.nodeParams = nodeParams;
  function evalPort(graph, nodeId, port, ctx) {
    const node = graph.nodes.find((n) => n.id === nodeId);
    if (!node) throw new Error('节点不存在');
    if (ctx.visiting.has(nodeId + '|' + port)) throw new Error('节点连线存在循环');
    let out = ctx.out.get(nodeId);
    if (out && port in out) return out[port];
    if (!out) { ctx.out.set(nodeId, (out = {})); }
    ctx.visiting.add(nodeId + '|' + port);
    let res;
    try {
      if (node.type === 'group') {
        out[port] = evalGroupPort(graph, graph.groups[node.group], node, port, ctx);
        ctx.visiting.delete(nodeId + '|' + port);
        return out[port];
      }
      if (node.type === 'groupIn') throw new Error('组输入端口未连接');
      if (node.type === 'groupOut') throw new Error('组输出端口未连接');
      const d = T[node.type];
      const inp = {};
      for (const q of d.inputs) {
        const c = node.inputs[q.name];
        if (q.multi) inp[q.name] = (Array.isArray(c) ? c : c ? [c] : []).map((e) => convert(evalPort(graph, e.node, e.port, ctx), N.outputType(graph, graph.nodes.find((n) => n.id === e.node), e.port), q.type));
        else if (c) inp[q.name] = convert(evalPort(graph, c.node, c.port, ctx), N.outputType(graph, graph.nodes.find((n) => n.id === c.node), c.port), q.type);
      }
      res = d.eval(inp, nodeParams(ctx.L, node, ctx.t), ctx);
      for (const k in res) out[k] = res[k];
    } finally { ctx.visiting.delete(nodeId + '|' + port); }
    return out[port];
  }
  function evalGroupPort(outerGraph, g, node, port, ctx) {
    const inner = g.graph, q = g.outPorts.find((x) => x.name === port);
    if (!q) throw new Error('组没有输出端口 ' + port);
    const gOut = inner.nodes.find((n) => n.type === 'groupOut'), gIn = inner.nodes.find((n) => n.type === 'groupIn');
    const c = gOut.inputs[q.name];
    if (!c) throw new Error('组输出 "' + q.label + '" 未连接');
    const ictx = { L: ctx.L, comp: ctx.comp, t: ctx.t, out: ctx.out, visiting: ctx.visiting, inner: { graph: inner, gIn, outer: node, outerGraph } };
    return evalInner(inner, c.node, c.port, ictx);
  }
  function evalInner(graph, nodeId, port, ctx) {
    const node = graph.nodes.find((n) => n.id === nodeId);
    if (!node) throw new Error('节点不存在');
    const key = 'i|' + nodeId + '|' + port;
    if (ctx.visiting.has(key)) throw new Error('节点连线存在循环');
    const out = ctx.out.get(nodeId) || {};
    ctx.out.set(nodeId, out);
    if (port in out) return out[port];
    ctx.visiting.add(key);
    try {
      if (node.type === 'groupIn') { const oc = ctx.inner.outer.inputs[port]; if (!oc) throw new Error('组输入 "' + port + '" 未连接'); const v = evalPort(ctx.inner.outerGraph, oc.node, oc.port, { L: ctx.L, comp: ctx.comp, t: ctx.t, out: ctx.out, visiting: ctx.visiting }); out[port] = v; return v; }
      if (node.type === 'group') { const v = evalGroupPort(graph, graph.groups[node.group], node, port, ctx); out[port] = v; return v; }
      const d = T[node.type], inp = {};
      for (const q of d.inputs) {
        const c = node.inputs[q.name];
        if (q.multi) inp[q.name] = (Array.isArray(c) ? c : c ? [c] : []).map((e) => convert(evalInner(graph, e.node, e.port, ctx), N.outputType(graph, graph.nodes.find((n) => n.id === e.node), e.port), q.type));
        else if (c) inp[q.name] = convert(evalInner(graph, c.node, c.port, ctx), N.outputType(graph, graph.nodes.find((n) => n.id === c.node), c.port), q.type);
      }
      const res = d.eval(inp, nodeParams(ctx.L, node, ctx.t), ctx);
      for (const k in res) out[k] = res[k];
    } finally { ctx.visiting.delete(key); }
    return out[port];
  }
  N.evalPort = (L, graph, nodeId, port, t) => evalPort(graph, nodeId, port, { L, comp: M.compOf(L), t, out: new Map(), visiting: new Set() });
  // 图层几何输出
  // 图的求值结果是否与时间无关（所有参数静态，且输入图层的内容也没有动画）
  N.isStatic = (L) => {
    const g = L.nodes;
    for (const n of g.nodes) {
      if (!M.isStatic(n.params)) return false;
      const d = T[n.type];
      if (d && d.params.length && d.params[0].type === 'layer') {
        const src = M.findLayer(M.compOf(L), n.params.layerId.v);
        if (!src) continue;
        if (n.type === 'textIn') { if (!M.isStatic(src.text)) return false; }
        else if (n.type === 'pathIn') { if (!M.isStatic(src.shape)) return false; }
        else return false;
      }
    }
    return true;
  };
  N.evalLayer = (L, t) => {
    if (stamp !== M.stamp()) { cache.clear(); stamp = M.stamp(); }
    const ck = L.id + '|ng|' + (N.isStatic(L) ? 's' : Math.round(t * 1e5));
    let r = cache.get(ck);
    if (r !== undefined) return r;
    const graph = L.nodes;
    const out = graph.nodes.find((n) => n.type === 'output');
    r = empty();
    try {
      if (out && out.inputs.geo) r = evalPort(graph, out.inputs.geo.node, out.inputs.geo.port, { L, comp: M.compOf(L), t, out: new Map(), visiting: new Set() }) || empty();
      errors.delete(L.id);
    } catch (e) { errors.set(L.id, e.message || String(e)); r = empty(); }
    cache.set(ck, r);
    return r;
  };
  // 几何集合 → 渲染用网格（曲线生成圆管）
  N.toMesh = (gs, radius) => {
    if (!gs) return null;
    const parts = [];
    if (gs.mesh && gs.mesh.ni) parts.push(gs.mesh);
    if (gs.curves.length) for (const c of gs.curves) { const m = G.tube(c, Math.max(0.5, radius || 4), 6); if (m && m.ni) parts.push(m); }
    if (!parts.length) return null;
    return G.merge(parts);
  };
  N.describe = (gs) => {
    if (!gs) return '无';
    const a = [];
    if (gs.mesh) a.push('网格 ' + gs.mesh.nv + ' 顶点 / ' + gs.mesh.ni / 3 + ' 三角');
    if (gs.curves.length) a.push('曲线 ' + gs.curves.length + ' 条');
    if (gs.points) a.push('点 ' + gs.points.n + ' 个');
    return a.length ? a.join('，') : '空';
  };
})();
