'use strict';
/* 体素陨石：阶梯断面、凹入裂隙、贯通空隙；预计算 Voronoi 裂面碎片 */
(function (VS) {
  const M = VS.M, MAT = VS.MAT;

  VS.buildRock = function (seed, R, K) {
    const rnd = M.rng(seed);
    const ext = Math.ceil(R * 1.3);
    const S = 4, N = Math.ceil(ext * 2 / S) + 3;
    const f1 = new Float32Array(N * N * N), f2 = new Uint8Array(N * N * N);
    const ax = [1 + (rnd() - 0.5) * 0.45, 1 + (rnd() - 0.5) * 0.35, 1 + (rnd() - 0.5) * 0.45];
    const off = [rnd() * 50, rnd() * 50, rnd() * 50];
    for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i * S - ext) / R, y = (j * S - ext) / R, z = (k * S - ext) / R;
      const d = Math.hypot(x * ax[0], y * ax[1], z * ax[2]);
      const n = M.fbm3(x * 1.5 + off[0], y * 1.5 + off[1], z * 1.5 + off[2], 4);
      const terr = Math.floor(n * 9) / 9;
      f1[i + j * N + k * N * N] = 0.70 + 0.52 * terr - d;
      f2[i + j * N + k * N * N] = Math.floor(M.fbm3(x * 0.8 + off[1], y * 2.4 + off[2], z * 0.8 + off[0], 2) * 6.99);
    }
    const g = new VS.VoxGrid(-ext, -ext, -ext, ext * 2, ext * 2, ext * 2);
    const RM = [MAT.ROCK_A, MAT.ROCK_B, MAT.ROCK_C, MAT.ROCK_D, MAT.ROCK_A, MAT.ROCK_C, MAT.ROCK_B];
    const samples = [];
    const r2 = (ext * 1.25) * (ext * 1.25);
    for (let z = -ext; z < ext; z++) {
      const k = Math.floor((z + ext) / S), kt = (z + ext) / S - k;
      for (let y = -ext; y < ext; y++) {
        const j = Math.floor((y + ext) / S), jt = (y + ext) / S - j;
        for (let x = -ext; x < ext; x++) {
          if (x * x + y * y + z * z > r2) continue;
          const i = Math.floor((x + ext) / S), it = (x + ext) / S - i;
          const a = i + j * N + k * N * N;
          const c00 = f1[a] * (1 - it) + f1[a + 1] * it, c10 = f1[a + N] * (1 - it) + f1[a + N + 1] * it;
          const c01 = f1[a + N * N] * (1 - it) + f1[a + N * N + 1] * it, c11 = f1[a + N * N + N] * (1 - it) + f1[a + N * N + N + 1] * it;
          const v = (c00 * (1 - jt) + c10 * jt) * (1 - kt) + (c01 * (1 - jt) + c11 * jt) * kt;
          if (v > 0) { g.s(x, y, z, RM[f2[a]]); if (rnd() < 0.004) samples.push([x, y, z]); }
        }
      }
    }
    // 凹入裂隙
    const nc = 2 + Math.floor(rnd() * 3);
    for (let c = 0; c < nc; c++) {
      const a = rnd() * 6.283, b = (rnd() - 0.5) * 1.4, rr = R * (0.13 + rnd() * 0.15);
      g.sphere(Math.round(Math.cos(a) * Math.cos(b) * R * 1.05), Math.round(Math.sin(b) * R * 1.05), Math.round(Math.sin(a) * Math.cos(b) * R * 1.05), rr, 0);
    }
    // 贯通空隙
    if (R > 30) {
      const o1 = Math.round((rnd() - 0.5) * R * 0.5), o2 = Math.round((rnd() - 0.5) * R * 0.5);
      const ax2 = Math.floor(rnd() * 3);
      if (ax2 === 0) g.cyl(0, o1, o2, -ext, ext, R * 0.12, R * 0.12, 0);
      else if (ax2 === 1) g.cyl(1, o1, o2, -ext, ext, R * 0.12, R * 0.12, 0);
      else g.cyl(2, o1, o2, -ext, ext, R * 0.12, R * 0.12, 0);
    }
    if (K <= 1) return { frags: [{ mesh: VS.meshGrid(g), center: [0, 0, 0], size: 1 }], R: R, radius: R };

    // ---- Voronoi 裂面划分 ----
    const seeds = [];
    for (let i = 0; i < K; i++) seeds.push(samples[Math.floor(rnd() * samples.length)] || [0, 0, 0]);
    const ca = new Int8Array(N * N * N);
    for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * S - ext, y = j * S - ext, z = k * S - ext;
      let best = 0, bd = 1e12;
      for (let s = 0; s < K; s++) {
        const d = (x - seeds[s][0]) ** 2 + (y - seeds[s][1]) ** 2 + (z - seeds[s][2]) ** 2;
        if (d < bd) { bd = d; best = s; }
      }
      ca[i + j * N + k * N * N] = best;
    }
    const lists = [];
    for (let s = 0; s < K; s++) lists.push([]);
    const warp = R * 0.16;
    for (let z = -ext; z < ext; z++) for (let y = -ext; y < ext; y++) for (let x = -ext; x < ext; x++) {
      const m = g.g(x, y, z);
      if (!m) continue;
      const i = Math.floor((x + ext) / S), j = Math.floor((y + ext) / S), k = Math.floor((z + ext) / S);
      const a = i + j * N + k * N * N;
      let s = ca[a];
      if (s !== ca[a + 1] || s !== ca[a + N] || s !== ca[a + N * N]) {
        const n1 = M.noise3(x * 0.09 + off[0], y * 0.09 + off[1], z * 0.09 + off[2]) - 0.5;
        const n2 = M.noise3(x * 0.09 + off[1] + 9, y * 0.09 + off[2] + 9, z * 0.09 + off[0] + 9) - 0.5;
        const n3 = M.noise3(x * 0.09 + off[2] + 17, y * 0.09 + off[0] + 17, z * 0.09 + off[1] + 17) - 0.5;
        const wx = x + warp * n1, wy = y + warp * n2, wz = z + warp * n3;
        let bd = 1e12; s = 0;
        for (let q = 0; q < K; q++) {
          const d = (wx - seeds[q][0]) ** 2 + (wy - seeds[q][1]) ** 2 + (wz - seeds[q][2]) ** 2;
          if (d < bd) { bd = d; s = q; }
        }
      }
      const deep = g.g(x + 1, y, z) && g.g(x - 1, y, z) && g.g(x, y + 1, z) && g.g(x, y - 1, z) && g.g(x, y, z + 1) && g.g(x, y, z - 1);
      lists[s].push(x, y, z, deep ? 1 : 0, m);
    }
    const frags = [];
    for (let s = 0; s < K; s++) {
      const L = lists[s];
      if (L.length < 20) continue;
      let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
      for (let q = 0; q < L.length; q += 5) {
        if (L[q] < x0) x0 = L[q]; if (L[q] > x1) x1 = L[q];
        if (L[q + 1] < y0) y0 = L[q + 1]; if (L[q + 1] > y1) y1 = L[q + 1];
        if (L[q + 2] < z0) z0 = L[q + 2]; if (L[q + 2] > z1) z1 = L[q + 2];
      }
      const sub = new VS.VoxGrid(x0 - 1, y0 - 1, z0 - 1, x1 - x0 + 3, y1 - y0 + 3, z1 - z0 + 3);
      let cx = 0, cy = 0, cz = 0, n = 0;
      for (let q = 0; q < L.length; q += 5) {
        const x = L[q], y = L[q + 1], z = L[q + 2];
        let m = L[q + 4];
        if (L[q + 3]) m = rnd() < 0.10 ? MAT.ROCK_HOT : (rnd() < 0.5 ? MAT.ROCK_IN : MAT.ROCK_IN2);
        sub.s(x, y, z, m);
        cx += x; cy += y; cz += z; n++;
      }
      const c = [cx / n, cy / n, cz / n];
      let rad = 0;
      for (let q = 0; q < L.length; q += 5) rad = Math.max(rad, Math.hypot(L[q] - c[0], L[q + 1] - c[1], L[q + 2] - c[2]));
      frags.push({ mesh: VS.meshGrid(sub), center: c, size: n, radius: rad });
    }
    return { frags, R, radius: R };
  };

  // 小碎块（保持体素尺寸）
  VS.buildDebris = function () {
    const out = [];
    const sizes = [[1, 1, 1], [2, 2, 2], [3, 2, 2], [4, 3, 3], [5, 3, 2], [6, 4, 4], [3, 3, 3], [4, 4, 2], [2, 1, 1], [5, 5, 3]];
    sizes.forEach(([a, b, c], i) => {
      const g = new VS.VoxGrid(-6, -6, -6, 12, 12, 12);
      const x0 = -Math.floor(a / 2), y0 = -Math.floor(b / 2), z0 = -Math.floor(c / 2);
      g.box(x0, y0, z0, x0 + a - 1, y0 + b - 1, z0 + c - 1, [MAT.ROCK_A, MAT.ROCK_B, MAT.ROCK_C, MAT.ROCK_IN][i % 4]);
      out.push(VS.meshGrid(g));
    });
    return out;
  };
})(window.VS);
