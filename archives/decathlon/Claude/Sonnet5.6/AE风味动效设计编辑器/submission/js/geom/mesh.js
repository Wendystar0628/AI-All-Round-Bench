// 实体网格：挤出（前后面/侧壁/圆倒角）、基本体、法线、BVH
import { triangulateRings } from './tri.js';
import { cleanPts, resamplePts, signedArea } from './path.js';

export function makeMesh(pos, idx) {
  return { pos: pos instanceof Float32Array ? pos : new Float32Array(pos), idx: idx instanceof Uint32Array ? idx : new Uint32Array(idx), nrm: null };
}

// 按折角阈值拆分顶点（拓扑确定后变形只需重算法线）
export function splitByCrease(pos, idx, creaseDeg = 38) {
  const nt = idx.length / 3, nv = pos.length / 3;
  const fn = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const l = Math.hypot(x, y, z) || 1;
    fn[t * 3] = x / l; fn[t * 3 + 1] = y / l; fn[t * 3 + 2] = z / l;
  }
  // 按位置合并（挤出不同部分在同一位置的顶点参与平滑判断）
  const posKey = new Map(), canon = new Uint32Array(nv);
  for (let v = 0; v < nv; v++) {
    const k = `${Math.round(pos[v * 3] * 20)},${Math.round(pos[v * 3 + 1] * 20)},${Math.round(pos[v * 3 + 2] * 20)}`;
    let c = posKey.get(k);
    if (c === undefined) { c = v; posKey.set(k, c); }
    canon[v] = c;
  }
  const faces = new Map();
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
    const c = canon[idx[t * 3 + k]];
    let l = faces.get(c);
    if (!l) faces.set(c, (l = []));
    l.push(t);
  }
  const cosT = Math.cos((creaseDeg * Math.PI) / 180);
  const outPos = [], outIdx = new Uint32Array(idx.length), smooth = [];
  const made = new Map(); // canon -> [{n:[x,y,z], v}]
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
    const v = idx[t * 3 + k], c = canon[v];
    let groups = made.get(c);
    if (!groups) made.set(c, (groups = []));
    let g = groups.find((g) => g.n[0] * fn[t * 3] + g.n[1] * fn[t * 3 + 1] + g.n[2] * fn[t * 3 + 2] > cosT);
    if (!g) {
      g = { n: [fn[t * 3], fn[t * 3 + 1], fn[t * 3 + 2]], v: outPos.length / 3 };
      outPos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
      // 平滑法线：同位置且夹角小的面累加
      let sx = 0, sy = 0, sz = 0;
      for (const f of faces.get(c)) {
        if (fn[f * 3] * g.n[0] + fn[f * 3 + 1] * g.n[1] + fn[f * 3 + 2] * g.n[2] > cosT) { sx += fn[f * 3]; sy += fn[f * 3 + 1]; sz += fn[f * 3 + 2]; }
      }
      smooth.push(g.v);
      groups.push(g);
    }
    outIdx[t * 3 + k] = g.v;
  }
  const mesh = makeMesh(new Float32Array(outPos), outIdx);
  computeNormals(mesh);
  return mesh;
}

export function computeNormals(mesh) {
  const { pos, idx } = mesh;
  const n = mesh.nrm && mesh.nrm.length === pos.length ? mesh.nrm.fill(0) : new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    n[a] += x; n[a + 1] += y; n[a + 2] += z;
    n[b] += x; n[b + 1] += y; n[b + 2] += z;
    n[c] += x; n[c + 1] += y; n[c + 2] += z;
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  mesh.nrm = n;
  return mesh;
}

// 轮廓内缩：按顶点角平分线偏移，限制在局部厚度内，并消除反向边
function insetRing(ring, dist, limits) {
  const n = ring.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = ring[i], a = ring[(i - 1 + n) % n], b = ring[(i + 1) % n];
    let e1x = p[0] - a[0], e1y = p[1] - a[1], e2x = b[0] - p[0], e2y = b[1] - p[1];
    const l1 = Math.hypot(e1x, e1y) || 1, l2 = Math.hypot(e2x, e2y) || 1;
    e1x /= l1; e1y /= l1; e2x /= l2; e2y /= l2;
    // 外环逆时针(面积正)、孔顺时针时，左法线指向实体内部
    const n1x = -e1y, n1y = e1x, n2x = -e2y, n2y = e2x;
    let mx = n1x + n2x, my = n1y + n2y;
    const ml = Math.hypot(mx, my);
    if (ml < 1e-5) { mx = n1x; my = n1y; } else { mx /= ml; my /= ml; }
    const cos = Math.max(0.45, mx * n1x + my * n1y);
    const d = Math.min(dist, limits[i]) / cos;
    out[i] = [p[0] + mx * d, p[1] + my * d];
  }
  for (let it = 0; it < 6; it++) {
    let fixed = false;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ox = ring[j][0] - ring[i][0], oy = ring[j][1] - ring[i][1];
      const qx = out[j][0] - out[i][0], qy = out[j][1] - out[i][1];
      if (ox * qx + oy * qy < 0) {
        const mx = (out[i][0] + out[j][0]) / 2, my = (out[i][1] + out[j][1]) / 2;
        out[i] = [mx, my]; out[j] = [mx, my];
        fixed = true;
      }
    }
    if (!fixed) break;
  }
  return out;
}
// 每个顶点沿内法线到对侧边界的距离（限制倒角宽度）
function thicknessLimits(rings, want) {
  const segs = [];
  for (const r of rings) for (let i = 0; i < r.length; i++) segs.push([r[i], r[(i + 1) % r.length]]);
  return rings.map((r) => {
    const n = r.length;
    return r.map((p, i) => {
      const a = r[(i - 1 + n) % n], b = r[(i + 1) % n];
      let dx = b[0] - a[0], dy = b[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      const nx = -dy / l, ny = dx / l;
      let best = want * 4;
      for (const [s, e] of segs) {
        if (s === p || e === p) continue;
        const ex = e[0] - s[0], ey = e[1] - s[1];
        const den = nx * ey - ny * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((s[0] - p[0]) * ey - (s[1] - p[1]) * ex) / den;
        const u = ((s[0] - p[0]) * ny - (s[1] - p[1]) * nx) / den;
        if (t > 0.05 && t < best && u >= 0 && u <= 1) best = t;
      }
      return Math.max(0, Math.min(want, best * 0.45));
    });
  });
}

/**
 * 挤出区域为实体。z 轴：前面在 -depth/2（朝向默认摄像机），背面在 +depth/2
 * regions: [{outer, holes}]
 */
export function extrudeRegions(regions, opts = {}) {
  const depth = Math.max(0.5, opts.depth ?? 80);
  const bevel = Math.max(0, Math.min(opts.bevel ?? 0, depth * 0.48));
  const bseg = bevel > 0.01 ? Math.max(1, Math.round(opts.bevelSegments ?? 3)) : 0;
  const edge = opts.edge || 9;
  const capH = opts.capDensity || 16;
  const sideSeg = Math.max(1, Math.min(24, Math.round(opts.sideSegments ?? Math.ceil((depth - 2 * bevel) / 22))));
  const pos = [], idx = [];
  const addV = (x, y, z) => { pos.push(x, y, z); return pos.length / 3 - 1; };
  for (const region of regions) {
    let rings = [region.outer, ...region.holes].map((r, ri) => {
      let p = cleanPts(r, true, 0.6);
      p = resamplePts(p, true, edge);
      if (signedArea(p) * (ri === 0 ? 1 : -1) < 0) p.reverse();
      return p;
    }).filter((r) => r.length >= 3);
    if (!rings.length) continue;
    const limits = bevel > 0 ? thicknessLimits(rings, bevel) : rings.map((r) => r.map(() => 0));
    const inset = bevel > 0 ? rings.map((r, ri) => insetRing(r, bevel, limits[ri])) : rings;
    // 前后盖
    const cap = triangulateRings(inset, capH, { resample: false });
    // 盖面的环顶点顺序与 rings 一致（triangulateRings 可能清理重复点，按位置映射）
    const frontIds = cap.pts.map((p) => addV(p[0], p[1], -depth / 2));
    const backIds = cap.pts.map((p) => addV(p[0], p[1], depth / 2));
    for (let t = 0; t < cap.tris.length; t += 3) {
      const a = cap.tris[t], b = cap.tris[t + 1], c = cap.tris[t + 2];
      const pa = cap.pts[a], pb = cap.pts[b], pc = cap.pts[c];
      const ccw = (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0]) > 0;
      // 前面法线朝 -z：在 y 向下坐标中逆时针(正面积)三角形的叉积为 +z，需反向
      if (ccw) { idx.push(frontIds[a], frontIds[c], frontIds[b]); idx.push(backIds[a], backIds[b], backIds[c]); }
      else { idx.push(frontIds[a], frontIds[b], frontIds[c]); idx.push(backIds[a], backIds[c], backIds[b]); }
    }
    // 环带：从前盖内缩环 → 倒角 → 侧壁 → 背面倒角 → 背盖内缩环
    rings.forEach((ring, ri) => {
      const n = ring.length;
      const inner = inset[ri];
      const levels = [];
      const mix = (k) => ring.map((p, i) => [p[0] + (inner[i][0] - p[0]) * k, p[1] + (inner[i][1] - p[1]) * k]);
      for (let s = 0; s <= bseg; s++) {
        const th = bseg ? (s / bseg) * (Math.PI / 2) : Math.PI / 2;
        const k = bseg ? 1 - Math.sin(th) : 0;
        const z = -depth / 2 + (bseg ? bevel * (1 - Math.cos(th)) : 0);
        levels.push({ pts: mix(k), z });
      }
      for (let s = 1; s <= sideSeg; s++) levels.push({ pts: ring, z: -depth / 2 + bevel + ((depth - 2 * bevel) * s) / sideSeg });
      for (let s = 1; s <= bseg; s++) {
        const th = (s / bseg) * (Math.PI / 2);
        const k = 1 - Math.cos(th);
        levels.push({ pts: mix(k), z: depth / 2 - bevel + bevel * Math.sin(th) });
      }
      const ids = levels.map((lv) => lv.pts.map((p) => addV(p[0], p[1], lv.z)));
      for (let l = 0; l + 1 < ids.length; l++) {
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const a = ids[l][i], b = ids[l][j], c = ids[l + 1][j], d = ids[l + 1][i];
          idx.push(a, b, c, a, c, d);
        }
      }
    });
  }
  if (!idx.length) return makeMesh(new Float32Array(0), new Uint32Array(0));
  return splitByCrease(new Float32Array(pos), new Uint32Array(idx), 40);
}

// 平面网格（z=0，朝向 -z）
export function flatMesh(regions, h = 16) {
  const pos = [], idx = [];
  for (const region of regions) {
    const cap = triangulateRings([region.outer, ...region.holes], h, { edge: h * 0.7 });
    const base = pos.length / 3;
    for (const p of cap.pts) pos.push(p[0], p[1], 0);
    for (let t = 0; t < cap.tris.length; t += 3) {
      const a = cap.tris[t], b = cap.tris[t + 1], c = cap.tris[t + 2];
      const pa = cap.pts[a], pb = cap.pts[b], pc = cap.pts[c];
      const ccw = (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0]) > 0;
      if (ccw) idx.push(base + a, base + c, base + b); else idx.push(base + a, base + b, base + c);
    }
  }
  const m = makeMesh(pos, idx);
  computeNormals(m);
  return m;
}

export function gridMesh(w, h, nx = 32, ny = 32) {
  const pos = [], idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pos.push(-w / 2 + (w * i) / nx, -h / 2 + (h * j) / ny, 0);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 2, d = a + nx + 1;
    idx.push(a, c, b, a, d, c);
  }
  const m = makeMesh(pos, idx);
  computeNormals(m);
  return m;
}
export function sphereMesh(r, nu = 64, nv = 32) {
  const pos = [], idx = [];
  for (let j = 0; j <= nv; j++) {
    const phi = (j / nv) * Math.PI;
    for (let i = 0; i <= nu; i++) {
      const th = (i / nu) * Math.PI * 2;
      pos.push(r * Math.sin(phi) * Math.cos(th), -r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th));
    }
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 2, d = a + nu + 1;
    idx.push(a, b, c, a, c, d);
  }
  return splitByCrease(new Float32Array(pos), new Uint32Array(idx), 60);
}
export function torusMesh(R, r, nu = 96, nv = 32) {
  const pos = [], idx = [];
  for (let j = 0; j <= nu; j++) {
    const u = (j / nu) * Math.PI * 2;
    for (let i = 0; i <= nv; i++) {
      const v = (i / nv) * Math.PI * 2;
      pos.push((R + r * Math.cos(v)) * Math.cos(u), (R + r * Math.cos(v)) * Math.sin(u), r * Math.sin(v));
    }
  }
  for (let j = 0; j < nu; j++) for (let i = 0; i < nv; i++) {
    const a = j * (nv + 1) + i, b = a + 1, c = a + nv + 2, d = a + nv + 1;
    idx.push(a, d, c, a, c, b);
  }
  return splitByCrease(new Float32Array(pos), new Uint32Array(idx), 60);
}
// 圆柱（轴沿 y）
export function cylinderMesh(r, h, n = 48, segs = 8) {
  const pos = [], idx = [];
  for (let j = 0; j <= segs; j++) for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pos.push(r * Math.cos(a), -h / 2 + (h * j) / segs, r * Math.sin(a));
  }
  for (let j = 0; j < segs; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, b = a + 1, c = a + n + 2, d = a + n + 1;
    idx.push(a, b, c, a, c, d);
  }
  for (const [y, flip] of [[-h / 2, true], [h / 2, false]]) {
    const center = pos.length / 3;
    pos.push(0, y, 0);
    const start = pos.length / 3;
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; pos.push(r * Math.cos(a), y, r * Math.sin(a)); }
    for (let i = 0; i < n; i++) if (flip) idx.push(center, start + i + 1, start + i); else idx.push(center, start + i, start + i + 1);
  }
  return splitByCrease(new Float32Array(pos), new Uint32Array(idx), 40);
}
export function meshBounds(pos) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]);
    y0 = Math.min(y0, pos[i + 1]); y1 = Math.max(y1, pos[i + 1]);
    z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2]);
  }
  if (!isFinite(x0)) return { min: [0, 0, 0], max: [0, 0, 0] };
  return { min: [x0, y0, z0], max: [x1, y1, z1] };
}
export function mergeMeshes(list) {
  let nv = 0, ni = 0;
  for (const m of list) { nv += m.pos.length; ni += m.idx.length; }
  const pos = new Float32Array(nv), nrm = new Float32Array(nv), idx = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const m of list) {
    pos.set(m.pos, ov);
    if (m.nrm) nrm.set(m.nrm, ov);
    for (let i = 0; i < m.idx.length; i++) idx[oi + i] = m.idx[i] + ov / 3;
    ov += m.pos.length; oi += m.idx.length;
  }
  return { pos, idx, nrm };
}
