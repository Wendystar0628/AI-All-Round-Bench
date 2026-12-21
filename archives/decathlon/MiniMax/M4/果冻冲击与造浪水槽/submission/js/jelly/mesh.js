/* 果冻网格生成：把形状的体素晶格投影到光滑外形上，再剖分为四面体 */
(function (root) {
  'use strict';
  const JM = {};

  function grad(sdf, x, y, z) {
    const e = 1e-4;
    const gx = sdf(x + e, y, z) - sdf(x - e, y, z);
    const gy = sdf(x, y + e, z) - sdf(x, y - e, z);
    const gz = sdf(x, y, z + e) - sdf(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    return [gx / l, gy / l, gz / l];
  }

  // 圆角长方体
  JM.roundBox = function (c, half, r) {
    const sdf = (x, y, z) => {
      const qx = Math.abs(x - c[0]) - (half[0] - r), qy = Math.abs(y - c[1]) - (half[1] - r), qz = Math.abs(z - c[2]) - (half[2] - r);
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
      return Math.hypot(ox, oy, oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
    };
    return { sdf, bbox: [c[0] - half[0], c[1] - half[1], c[2] - half[2], c[0] + half[0], c[1] + half[1], c[2] + half[2]] };
  };

  // 圆柱（竖直轴），顶部圆角 rr
  JM.cylinder = function (cx, cz, y0, R, H, rr) {
    const cy = y0 + H / 2;
    const sdf = (x, y, z) => {
      const rho = Math.hypot(x - cx, z - cz);
      const a = rho - (R - rr), b = Math.abs(y - cy) - (H / 2 - rr);
      return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - rr;
    };
    return { sdf, bbox: [cx - R, y0, cz - R, cx + R, y0 + H, cz + R] };
  };

  // 半球状圆顶（底部平）
  JM.dome = function (cx, cz, y0, R, H) {
    const sdf = (x, y, z) => {
      const yy = Math.max(y - y0, 0);
      const k = Math.sqrt((x - cx) * (x - cx) / (R * R) + (z - cz) * (z - cz) / (R * R) + yy * yy / (H * H));
      const dEll = (k - 1) * Math.min(R, H);
      return Math.max(dEll, y0 - y);
    };
    return { sdf, bbox: [cx - R, y0, cz - R, cx + R, y0 + H, cz + R] };
  };

  // 5 四面体剖分（按奇偶交替，避免各向异性）
  const TETS_EVEN = [[0, 1, 2, 4], [3, 2, 1, 7], [5, 4, 7, 1], [6, 7, 4, 2], [1, 2, 4, 7]];
  const TETS_ODD = [[1, 0, 3, 5], [2, 6, 0, 3], [4, 0, 5, 6], [7, 3, 6, 5], [0, 3, 5, 6]];

  JM.buildLattice = function (shape, h, baseY) {
    // 晶格比外形四周各多出一层，形状之外也要有节点，渲染时才能在真实表面附近取到零点
    const sb = shape.bbox;
    const bb = [sb[0] - h, sb[1] - h, sb[2] - h, sb[3] + h, sb[4] + h, sb[5] + h];
    const nx = Math.max(1, Math.round((bb[3] - bb[0]) / h));
    const ny = Math.max(1, Math.round((bb[4] - bb[1]) / h));
    const nz = Math.max(1, Math.round((bb[5] - bb[2]) / h));
    const sx = (bb[3] - bb[0]) / nx, sy = (bb[4] - bb[1]) / ny, sz = (bb[5] - bb[2]) / nz;
    const nxn = nx + 1, nyn = ny + 1, nzn = nz + 1;
    const N = nxn * nyn * nzn;
    const P = new Float32Array(N * 3);
    for (let k = 0; k < nzn; k++) for (let j = 0; j < nyn; j++) for (let i = 0; i < nxn; i++) {
      const id = (i + j * nxn + k * nxn * nyn) * 3;
      P[id] = bb[0] + i * sx; P[id + 1] = bb[1] + j * sy; P[id + 2] = bb[2] + k * sz;
    }
    const sdf = shape.sdf;
    const cellIn = new Uint8Array(nx * ny * nz);
    const nodeUsed = new Uint8Array(N);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const cx = bb[0] + (i + 0.5) * sx, cy = bb[1] + (j + 0.5) * sy, cz = bb[2] + (k + 0.5) * sz;
      if (sdf(cx, cy, cz) < 0) {
        cellIn[i + j * nx + k * nx * ny] = 1;
        for (let c = 0; c < 8; c++) {
          const ii = i + (c & 1), jj = j + ((c >> 1) & 1), kk = k + ((c >> 2) & 1);
          nodeUsed[ii + jj * nxn + kk * nxn * nyn] = 1;
        }
      }
    }
    // 把贴近表面的节点投影到真实外形上
    for (let id = 0; id < N; id++) {
      if (!nodeUsed[id]) continue;
      let x = P[id * 3], y = P[id * 3 + 1], z = P[id * 3 + 2];
      const ox = x, oy = y, oz = z;
      for (let it = 0; it < 3; it++) {
        const d = sdf(x, y, z);
        if (d <= -0.12 * h) break;
        const g = grad(sdf, x, y, z);
        const step = Math.max(d + 0.02 * h, 0);
        x -= g[0] * step; y -= g[1] * step; z -= g[2] * step;
      }
      let mx = x - ox, my = y - oy, mz = z - oz;
      const ml = Math.hypot(mx, my, mz), lim = 0.6 * h;
      if (ml > lim) { const s = lim / ml; x = ox + mx * s; y = oy + my * s; z = oz + mz * s; }
      if (y < baseY) y = baseY;
      P[id * 3] = x; P[id * 3 + 1] = y; P[id * 3 + 2] = z;
    }
    // 边界节点沿表面做拉普拉斯松弛，消除体素阶梯，让外轮廓光滑
    {
      const inCell = (i, j, k) => i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz && cellIn[i + j * nx + k * nx * ny] === 1;
      const nodeB = new Uint8Array(N);
      for (let k = 0; k < nzn; k++) for (let j = 0; j < nyn; j++) for (let i = 0; i < nxn; i++) {
        const id = i + j * nxn + k * nxn * nyn;
        if (!nodeUsed[id]) continue;
        let b = 0;
        for (let dk = -1; dk <= 0; dk++) for (let dj = -1; dj <= 0; dj++) for (let di = -1; di <= 0; di++) if (!inCell(i + di, j + dj, k + dk)) b = 1;
        nodeB[id] = b;
      }
      const nb = new Map();
      const link = (a, b) => { if (!nb.has(a)) nb.set(a, []); if (!nb.has(b)) nb.set(b, []); nb.get(a).push(b); nb.get(b).push(a); };
      const seen = new Set();
      const edge = (a, b) => { const key = a < b ? a * 4194304 + b : b * 4194304 + a; if (!seen.has(key)) { seen.add(key); link(a, b); } };
      const nid = (i, j, k) => i + j * nxn + k * nxn * nyn;
      for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        if (!inCell(i, j, k)) continue;
        // x 向棱
        for (const [dj, dk] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
          if (!inCell(i, j + dj, k + dk)) edge(nid(i, j, k), nid(i + 1, j, k));
          if (!inCell(i + dj, j, k + dk)) edge(nid(i, j, k), nid(i, j + 1, k));
          if (!inCell(i + dj, j + dk, k)) edge(nid(i, j, k), nid(i, j, k + 1));
        }
      }
      const T = new Float32Array(N * 3);
      for (let it = 0; it < 10; it++) {
        for (const [id, list] of nb) {
          if (!nodeB[id] || list.length === 0) continue;
          let ax = 0, ay = 0, az = 0;
          for (const o of list) { ax += P[o * 3]; ay += P[o * 3 + 1]; az += P[o * 3 + 2]; }
          ax /= list.length; ay /= list.length; az /= list.length;
          T[id * 3] = P[id * 3] + 0.5 * (ax - P[id * 3]);
          T[id * 3 + 1] = P[id * 3 + 1] + 0.5 * (ay - P[id * 3 + 1]);
          T[id * 3 + 2] = P[id * 3 + 2] + 0.5 * (az - P[id * 3 + 2]);
        }
        for (const [id] of nb) {
          if (!nodeB[id]) continue;
          let x = T[id * 3], y = T[id * 3 + 1], z = T[id * 3 + 2];
          for (let k2 = 0; k2 < 3; k2++) {
            const d = sdf(x, y, z);
            if (d <= -0.03 * h) break;
            const g = grad(sdf, x, y, z);
            const st = Math.max(d + 0.01 * h, 0);
            x -= g[0] * st; y -= g[1] * st; z -= g[2] * st;
          }
          if (y < baseY) y = baseY;
          P[id * 3] = x; P[id * 3 + 1] = y; P[id * 3 + 2] = z;
        }
      }
    }
    // 四面体
    const tets = [];
    const minVol = 0.02 * h * h * h;
    const tetVol = (a, b, c, d) => {
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      const bx = P[b * 3] - ax, by = P[b * 3 + 1] - ay, bz = P[b * 3 + 2] - az;
      const cx = P[c * 3] - ax, cy = P[c * 3 + 1] - ay, cz = P[c * 3 + 2] - az;
      const dx = P[d * 3] - ax, dy = P[d * 3 + 1] - ay, dz = P[d * 3 + 2] - az;
      return (bx * (cy * dz - cz * dy) + by * (cz * dx - cx * dz) + bz * (cx * dy - cy * dx)) / 6;
    };
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (!cellIn[i + j * nx + k * nx * ny]) continue;
      const v = [];
      for (let c = 0; c < 8; c++) v.push((i + (c & 1)) + (j + ((c >> 1) & 1)) * nxn + (k + ((c >> 2) & 1)) * nxn * nyn);
      const T = ((i + j + k) & 1) ? TETS_ODD : TETS_EVEN;
      for (const t of T) {
        let a = v[t[0]], b = v[t[1]], c = v[t[2]], d = v[t[3]];
        let vol = tetVol(a, b, c, d);
        if (Math.abs(vol) < minVol) continue;
        if (vol < 0) { const tmp = b; b = c; c = tmp; vol = -vol; }
        tets.push(a, b, c, d);
      }
    }
    // 压缩节点
    const remap = new Int32Array(N).fill(-1);
    let n = 0;
    for (let id = 0; id < N; id++) if (nodeUsed[id]) remap[id] = n++;
    const pos = new Float32Array(n * 3);
    for (let id = 0; id < N; id++) if (remap[id] >= 0) {
      const r = remap[id] * 3;
      pos[r] = P[id * 3]; pos[r + 1] = P[id * 3 + 1]; pos[r + 2] = P[id * 3 + 2];
    }
    const tetArr = new Uint32Array(tets.length);
    for (let i = 0; i < tets.length; i++) tetArr[i] = remap[tets[i]];
    // 晶格信息：渲染时在变形后的晶格上做移动四面体（marching tetrahedra），由节点上的符号距离场得到光滑表面
    const nodeLat = new Int32Array(n);
    const latFirst = new Int32Array(N).fill(-1);
    for (let id = 0; id < N; id++) if (remap[id] >= 0) { nodeLat[remap[id]] = id; latFirst[id] = remap[id]; }
    const sdfAll = new Float32Array(N);
    for (let id = 0; id < N; id++) {
      // 场取在晶格原始位置上（投影之前），这样零等值面是穿过单元内部的光滑曲面，而不是贴着边界节点的锯齿面
      let d = sdf(P[id * 3], P[id * 3 + 1], P[id * 3 + 2]);
      if (Math.abs(d) < 0.012 * h) d = -0.012 * h;
      sdfAll[id] = d;
    }
    const latPos = new Float32Array(N * 3);
    for (let id = 0; id < N; id++) { latPos[id * 3] = P[id * 3]; latPos[id * 3 + 1] = P[id * 3 + 1]; latPos[id * 3 + 2] = P[id * 3 + 2]; }
    return { n, pos, tets: tetArr, h, lat: { nxn, nyn, nzn, N }, nodeLat, latFirst, sdfAll, latPos };
  };

  root.JMesh = JM;
})(typeof window !== 'undefined' ? window : globalThis);
