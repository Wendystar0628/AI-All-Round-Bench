'use strict';
/* 陨石定义（顺序固定：并行构建后按此顺序合并，保证随机序列与渲染顺序一致） */
SF.ROCK_DEFS = [
  ['A', 210], ['I', 180], ['J', 160], ['B', 120], ['C', 110], ['D', 95], ['K', 80], ['L', 70], ['E', 45], ['F', 40], ['G', 36], ['H', 32], ['M', 55], ['N', 30], ['O', 60],
];
/* 体素陨石与碎块：噪声岩体 + 层叠断面 + 裂隙 / 贯通孔；按 Voronoi 裂面预先切成碎块，
   碎块网格保留原始体素坐标，断口面的顶点带「热裂面」标记。 */
/* only: 可选的 id 数组（'__aux' 表示小碎屑与远景散石），省略则全部构建（并行构建用） */
SF.buildRocks = function (only) {
  const want = (id) => !only || only.indexOf(id) >= 0;
  const R = { rocks: {}, chips: [] };
  const MATS = [M.ROCK_A, M.ROCK_B, M.ROCK_C, M.ROCK_A, M.ROCK_D, M.ROCK_B];

  function genRock(def) {
    const size = def.size, S = size + 6, c = S / 2, R0 = size / 2;
    const V = new Vox(S, S, S);
    const rng = mulberry32(def.seed);
    const an = def.an || [0.8 + rng() * 0.25, 0.72 + rng() * 0.3, 0.8 + rng() * 0.25];
    const ax = V3.norm(def.axis || [rng() - 0.5, rng() - 0.5, rng() - 0.5]);
    const off = [rng() * 97, rng() * 89, rng() * 83];
    const STEP = 4, n = Math.ceil(S / STEP) + 2;
    const dens = new Float32Array(n * n * n), warp = def.n ? new Float32Array(n * n * n * 3) : null;
    const woff = [rng() * 31, rng() * 37, rng() * 41];
    for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const px = (i * STEP + 0.5 - c) / (R0 * an[0]), py = (j * STEP + 0.5 - c) / (R0 * an[1]), pz = (k * STEP + 0.5 - c) / (R0 * an[2]);
      const r = Math.hypot(px, py, pz);
      let d = r + (fbm(px * 1.5 + off[0], py * 1.5 + off[1], pz * 1.5 + off[2], 4) - 0.5) * 0.95;
      dens[(k * n + j) * n + i] = d;
      if (warp) for (let ch = 0; ch < 3; ch++) warp[((k * n + j) * n + i) * 3 + ch] = fbm(px * 2.6 + woff[ch], py * 2.6 + woff[(1 + ch) % 3], pz * 2.6 + woff[(2 + ch) % 3], 2) - 0.5;
    }
    // 裂隙与贯通孔
    const fis = [];
    const nf = def.fis === undefined ? 3 : def.fis;
    for (let k = 0; k < nf; k++) fis.push({ p: [(rng() - 0.5) * 0.5, (rng() - 0.5) * 0.5, (rng() - 0.5) * 0.5], n: V3.norm([rng() - 0.5, rng() - 0.5, rng() - 0.5]), w: (0.012 + rng() * 0.02) });
    const holes = [];
    const nh = def.holes === undefined ? (size > 60 ? 2 : 1) : def.holes;
    for (let k = 0; k < nh; k++) holes.push({ p: [(rng() - 0.5) * 0.6, (rng() - 0.5) * 0.6, (rng() - 0.5) * 0.6], a: V3.norm([rng() - 0.5, rng() - 0.5, rng() - 0.5]), r: 0.07 + rng() * 0.07 });
    const d = V.d, sx = S;
    let count = 0;
    const holeNear = (bx, by, bz) => {
      const cx = (bx * STEP + STEP / 2 - c) / (R0 * an[0]), cy = (by * STEP + STEP / 2 - c) / (R0 * an[1]), cz = (bz * STEP + STEP / 2 - c) / (R0 * an[2]);
      for (const h2 of holes) {
        const qx = cx - h2.p[0], qy = cy - h2.p[1], qz = cz - h2.p[2];
        const t = qx * h2.a[0] + qy * h2.a[1] + qz * h2.a[2];
        const rr = Math.hypot(qx - t * h2.a[0], qy - t * h2.a[1], qz - t * h2.a[2]);
        if (rr < h2.r * 1.5 + STEP * 2.2 / R0) return true;
      }
      return false;
    };
    for (let bz = 0; bz < n - 1; bz++) for (let by = 0; by < n - 1; by++) for (let bx = 0; bx < n - 1; bx++) {
      const a = (bz * n + by) * n + bx, b = a + 1, cc = a + n, e = cc + 1, f = a + n * n, g = f + 1, h = f + n, kk = h + 1;
      const mn = Math.min(dens[a], dens[b], dens[cc], dens[e], dens[f], dens[g], dens[h], dens[kk]);
      if (mn > 1.15) continue;
      const mx = Math.max(dens[a], dens[b], dens[cc], dens[e], dens[f], dens[g], dens[h], dens[kk]);
      const x0b = bx * STEP, y0b = by * STEP, z0b = bz * STEP;
      const xe = Math.min(S, x0b + STEP), ye = Math.min(S, y0b + STEP), ze = Math.min(S, z0b + STEP);
      const inside = mx < 0.85 && !holeNear(bx, by, bz);
      for (let y = y0b; y < ye; y++) for (let z = z0b; z < ze; z++) {
        const fy = y / STEP, fz = z / STEP, y0 = fy | 0, z0 = fz | 0, ty = fy - y0, tz = fz - z0;
        const row = (y * S + z) * sx;
        for (let x = x0b; x < xe; x++) {
          const px = (x + 0.5 - c) / (R0 * an[0]), py = (y + 0.5 - c) / (R0 * an[1]), pz = (z + 0.5 - c) / (R0 * an[2]);
          if (inside) {
            const st2 = (px * ax[0] + py * ax[1] + pz * ax[2]) * 6 + (hash3(x >> 2, y >> 2, z >> 2) - 0.5) * 1.2;
            d[row + x] = MATS[((Math.floor(st2) % 6) + 6) % 6]; count++;
            continue;
          }
          const fx = x / STEP, x0 = fx | 0, tx = fx - x0;
          let dv = lerp(lerp(lerp(dens[a], dens[b], tx), lerp(dens[cc], dens[e], tx), ty), lerp(lerp(dens[f], dens[g], tx), lerp(dens[h], dens[kk], tx), ty), tz);
          if (dv > 1.15) continue;
          if (dv > 0.85) {
            dv += (fbm(px * 5.0 + off[1], py * 5.0 + off[2], pz * 5.0 + off[0], 2) - 0.5) * 0.2;
            const st = (px * ax[0] + py * ax[1] + pz * ax[2]) * 4.5 + dv * 1.2;
            dv += 0.075 * (Math.floor(st * 2) / 2 - st);
            if (dv >= 1.0) continue;
          }
          let cut = false;
          for (let k = 0; k < fis.length && !cut; k++) {
            const f2 = fis[k], q = (px - f2.p[0]) * f2.n[0] + (py - f2.p[1]) * f2.n[1] + (pz - f2.p[2]) * f2.n[2];
            if (dv > 0.8 && Math.abs(q) < f2.w * 2.0) { const w = f2.w * (0.4 + 1.6 * vnoise(px * 3 + off[0], py * 3 + off[1], pz * 3 + off[2])); if (Math.abs(q) < w) cut = true; }
          }
          for (let k = 0; k < holes.length && !cut; k++) {
            const h2 = holes[k], qx = px - h2.p[0], qy = py - h2.p[1], qz = pz - h2.p[2];
            const t = qx * h2.a[0] + qy * h2.a[1] + qz * h2.a[2];
            const rr = Math.hypot(qx - t * h2.a[0], qy - t * h2.a[1], qz - t * h2.a[2]);
            if (rr < h2.r * 1.4) { if (rr < h2.r * (0.7 + 0.7 * vnoise(t * 4 + off[2], px * 2, py * 2))) cut = true; }
          }
          if (cut) continue;
          const st2 = (px * ax[0] + py * ax[1] + pz * ax[2]) * 6 + (hash3(x >> 2, y >> 2, z >> 2) - 0.5) * 1.2;
          d[row + x] = MATS[((Math.floor(st2) % 6) + 6) % 6];
          count++;
        }
      }
    }
    // 受击点：沿给定方向的第一个实体体素
    const dir = V3.norm(def.impact);
    let impact = [c, c, c];
    for (let t = 0; t < R0 * 1.5; t += 0.5) {
      const x = Math.floor(c + dir[0] * t), y = Math.floor(c + dir[1] * t), z = Math.floor(c + dir[2] * t);
      if (V.get(x, y, z)) { impact = [c + dir[0] * t, c + dir[1] * t, c + dir[2] * t]; break; }
    }
    const rock = { id: def.id, S, size, impact, impC: V3.sub(impact, [c, c, c]), c: [c, c, c], n: count, frags: null, intact: null };
    rock.V = V;
    if (!def.n) { rock.intact = meshVox(V, { heatCenter: impact, offset: [-c, -c, -c] }); return rock; }
    // Voronoi 裂面
    const K = def.n, seeds = [];
    let guard = 0;
    while (seeds.length < K && guard++ < 20000) {
      const x = Math.floor(c + (rng() - 0.5) * size * 0.8), y = Math.floor(c + (rng() - 0.5) * size * 0.8), z = Math.floor(c + (rng() - 0.5) * size * 0.8);
      if (V.get(x, y, z)) seeds.push({ x, y, z, w: [0.75 + rng() * 0.5, 0.75 + rng() * 0.5, 0.75 + rng() * 0.5] });
    }
    const frag = new Uint8Array(S * S * S);
    const ws = size * 0.16;
    const sX = new Float32Array(K), sY = new Float32Array(K), sZ = new Float32Array(K), sW0 = new Float32Array(K), sW1 = new Float32Array(K), sW2 = new Float32Array(K);
    seeds.forEach((s, i) => { sX[i] = s.x; sY[i] = s.y; sZ[i] = s.z; sW0[i] = s.w[0]; sW1[i] = s.w[1]; sW2[i] = s.w[2]; });
    const wn = n * n * n * 3;
    for (let y = 0; y < S; y++) for (let z = 0; z < S; z++) {
      const fy = y / STEP, fz = z / STEP, y0 = fy | 0, z0 = fz | 0, ty = fy - y0, tz = fz - z0;
      const row = (y * S + z) * sx;
      for (let x = 0; x < S; x++) {
        if (!d[row + x]) continue;
        const fx = x / STEP, x0 = fx | 0, tx = fx - x0;
        let wx = x, wy = y, wz = z;
        if (x0 + 1 < n && y0 + 1 < n && z0 + 1 < n) {
          const a = ((z0 * n + y0) * n + x0) * 3, b = a + 3, c = a + n * 3, e = c + 3, f = a + n * n * 3, g = f + 3, h = f + n * 3, k2 = h + 3;
          const w00 = (1 - tx) * (1 - ty) * (1 - tz), w10 = tx * (1 - ty) * (1 - tz), w01 = (1 - tx) * ty * (1 - tz), w11 = tx * ty * (1 - tz);
          const w001 = (1 - tx) * (1 - ty) * tz, w101 = tx * (1 - ty) * tz, w011 = (1 - tx) * ty * tz, w111 = tx * ty * tz;
          wx += (warp[a] * w00 + warp[b] * w10 + warp[c] * w01 + warp[e] * w11 + warp[f] * w001 + warp[g] * w101 + warp[h] * w011 + warp[k2] * w111) * ws;
          wy += (warp[a + 1] * w00 + warp[b + 1] * w10 + warp[c + 1] * w01 + warp[e + 1] * w11 + warp[f + 1] * w001 + warp[g + 1] * w101 + warp[h + 1] * w011 + warp[k2 + 1] * w111) * ws;
          wz += (warp[a + 2] * w00 + warp[b + 2] * w10 + warp[c + 2] * w01 + warp[e + 2] * w11 + warp[f + 2] * w001 + warp[g + 2] * w101 + warp[h + 2] * w011 + warp[k2 + 2] * w111) * ws;
        }
        let best = 1e12, bi = 0;
        for (let k = 0; k < K; k++) {
          const dx = (wx - sX[k]) * sW0[k], dy = (wy - sY[k]) * sW1[k], dz = (wz - sZ[k]) * sW2[k];
          const q = dx * dx + dy * dy + dz * dz;
          if (q < best) { best = q; bi = k; }
        }
        frag[row + x] = bi + 1;
      }
    }
    // 过小的碎块并入最近的大块
    const cnt = new Int32Array(K + 1);
    for (let i = 0; i < frag.length; i++) if (frag[i]) cnt[frag[i]]++;
    for (let k = 1; k <= K; k++) if (cnt[k] < 30) cnt[k] = 0;
    const acc = [];
    for (let k = 1; k <= K; k++) if (cnt[k]) acc.push([0, 0, 0, 0, k]);
    for (let i = 0; i < frag.length; i++) {
      const k = frag[i];
      if (!k || !cnt[k]) { if (k) frag[i] = 0; continue; }
      const a = acc[k - 1]; a[0] += i % S; a[1] += (i / (S * S)) | 0; a[2] += ((i / S) | 0) % S; a[3]++;
    }
    for (const a of acc) { a[0] = a[0] / a[3] + 0.5 - c; a[1] = a[1] / a[3] + 0.5 - c; a[2] = a[2] / a[3] + 0.5 - c; }
    for (let i = 0; i < frag.length; i++) {
      if (!d[i] || frag[i]) continue;
      const x = i % S, y = (i / (S * S)) | 0, z = ((i / S) | 0) % S;
      let best = 1e12, bk = acc[0][4];
      for (const a of acc) { const q = (x - c - a[0]) ** 2 + (y - c - a[1]) ** 2 + (z - c - a[2]) ** 2; if (q < best) { best = q; bk = a[4]; } }
      frag[i] = bk;
    }
    // 分块信息：加速各碎块的网格化（跳过不含量或深在内部的块）
    const nc = [Math.ceil(S / 32), Math.ceil(S / 32), Math.ceil(S / 32)];
    const pres = new Uint16Array(nc[0] * nc[1] * nc[2]), full = new Uint16Array(nc[0] * nc[1] * nc[2]);
    const first = new Uint8Array(nc[0] * nc[1] * nc[2]), same = new Uint8Array(nc[0] * nc[1] * nc[2]).fill(1), solid = new Uint8Array(nc[0] * nc[1] * nc[2]).fill(1);
    for (let y = 0; y < S; y++) for (let z = 0; z < S; z++) {
      const row = (y * S + z) * sx, ci = ((y >> 5) * nc[2] + (z >> 5)) * nc[0];
      for (let x = 0; x < S; x++) {
        const v = d[row + x], id = ci + (x >> 5);
        if (!v) { solid[id] = 0; continue; }
        const fk = frag[row + x];
        pres[id] |= 1 << fk;
        if (!first[id]) first[id] = fk; else if (first[id] !== fk) same[id] = 0;
      }
    }
    for (let i = 0; i < full.length; i++) if (solid[i] && same[i]) full[i] = 1 << first[i];
    const chunkInfo = { pres, full, nc };
    rock.frags = [];
    for (const a of acc) rock.frags.push({ mesh: meshVox(V, { frag, fid: a[4], heatCenter: impact, chunkInfo, offset: [-c, -c, -c] }), c: [a[0], a[1], a[2]], n: a[3], k: a[4] });
    rock.intact = meshVox(V, { heatCenter: impact, offset: [-c, -c, -c] });
    return rock;
  }

  const gun = [548, 0, 0];
  const defs = [
    { id: 'A', size: 210, n: 10, seed: 11, pos: [2100, 340, -200], impact: V3.sub(gun, [2100, 340, -200]) },
    { id: 'I', size: 180, n: 8, seed: 23, pos: [2350, 420, -480], impact: [-0.6, -0.6, 0.5] },
    { id: 'J', size: 160, n: 8, seed: 37, pos: [1900, 300, -520], impact: [-0.2, -0.8, 0.5] },
    { id: 'B', size: 120, n: 5, seed: 41, pos: [2250, 250, -420], impact: [-0.9, -0.3, 0.2] },
    { id: 'C', size: 110, n: 5, seed: 53, pos: [1880, 440, -330], impact: [-0.9, -0.2, 0.2] },
    { id: 'D', size: 95, n: 5, seed: 67, pos: [2050, 250, -470], impact: [-0.8, -0.2, 0.5] },
    { id: 'K', size: 80, seed: 71, pos: [2480, 330, -250], impact: [-1, 0, 0] },
    { id: 'L', size: 70, seed: 83, pos: [1700, 380, -420], impact: [-1, 0, 0] },
    { id: 'E', size: 45, n: 6, seed: 97, pos: [1500, 200, -330], impact: [-1, -0.1, 0] },
    { id: 'F', size: 40, n: 6, seed: 101, pos: [1750, 380, -430], impact: [-1, -0.2, -0.1] },
    { id: 'G', size: 36, n: 6, seed: 113, pos: [1800, 250, -330], impact: [-1, -0.2, 0] },
    { id: 'H', size: 32, n: 6, seed: 127, pos: [2050, 420, -150], impact: [-1, -0.2, 0] },
    { id: 'M', size: 55, seed: 131, pos: [2300, 230, -120], impact: [-1, 0, 0] },
    { id: 'N', size: 30, seed: 139, pos: [2200, 470, -300], impact: [-1, 0, 0] },
    { id: 'O', size: 60, seed: 149, pos: [1650, 290, -250], impact: [-1, 0, 0] },
  ];
  for (const def of defs) { if (!want(def.id)) continue; const r = genRock(def); r.pos = def.pos; R.rocks[def.id] = r; }
  if (!want('__aux')) return R;

  // 小碎屑
  for (let k = 0; k < 12; k++) {
    const rng = mulberry32(900 + k * 17), S = 6 + (k % 3) * 2;
    const V = new Vox(S, S, S), o = [rng() * 50, rng() * 50, rng() * 50], an = [0.6 + rng() * 0.6, 0.5 + rng() * 0.6, 0.6 + rng() * 0.6];
    const mat = [M.ROCK_A, M.ROCK_B, M.ROCK_C, M.ROCK_D][k % 4];
    for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const px = (x + 0.5 - S / 2) / (S / 2 * an[0]), py = (y + 0.5 - S / 2) / (S / 2 * an[1]), pz = (z + 0.5 - S / 2) / (S / 2 * an[2]);
      if (Math.hypot(px, py, pz) + (vnoise(px * 2 + o[0], py * 2 + o[1], pz * 2 + o[2]) - 0.5) * 0.9 < 0.85) V.set(x, y, z, mat);
    }
    R.chips.push({ mesh: meshVox(V, { heatCenter: [S / 2, S / 2, S / 2], offset: [-S / 2, -S / 2, -S / 2] }), c: [S / 2, S / 2, S / 2] });
  }
  // 远景散石（循环平铺）
  R.sparse = [];
  const rng = mulberry32(4242);
  for (let k = 0; k < 46; k++) {
    const size = 14 + Math.floor(rng() * rng() * 60);
    const r = genRock({ id: 's' + k, size, seed: 500 + k * 7, fis: 1, holes: size > 40 ? 1 : 0, impact: [-1, 0, 0] });
    let z, y;
    do { z = (rng() - 0.5) * 3400; y = (rng() - 0.4) * 1300; } while (Math.abs(z) < 760 && Math.abs(y) < 420);
    R.sparse.push({ rock: r, pos: [rng() * 9000, y, z] });
  }
  return R;
};
