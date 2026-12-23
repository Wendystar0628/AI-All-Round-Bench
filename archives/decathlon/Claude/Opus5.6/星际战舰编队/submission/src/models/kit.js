// 舰队共用的造型工具：叠层甲（armor）、层叠喷口、梁架、肋阵。所有舰与舱室都由它们搭出，保证同一种“叉口环抱空腔、甲片逐层退叠”的语言。
import { M } from '../materials.js';
import { hash } from '../math.js';
// 分段线性
export const pl = (pts) => (z) => { if (z <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (z <= pts[i][0]) { const a = pts[i - 1], b = pts[i]; return a[1] + (b[1] - a[1]) * (z - a[0]) / (b[0] - a[0]); } return pts[pts.length - 1][1]; };
export const oct = (x, y) => { x = Math.abs(x); y = Math.abs(y); return Math.max(x, y, (x + y) * 0.72); };

/* 叠层甲：以截面函数 prof(z) 给出 {x,y,w,t,b,tx,ty,bx,by}（中心、半宽、上高、下深、上下倒角），
   沿 cuts 切成大片甲区，片间露出深槽与肋，片缘两级退阶，片面按哈希安排安静/嵌板/百叶/叠片。 */
export function armor(g, s) {
  const { z0, z1, cuts, prof } = s, q = s.q ?? 9, gap = s.gap ?? 5, gh = gap / 2, th = s.th ?? 5, trench = s.trench ?? 6, seed = s.seed ?? 1, lift = s.lift ?? 2, sh = s.shingle ?? 2;
  const grooves = s.grooves || {}, decoP = s.deco ?? 0.5, zs = Math.max(z0, g.z0), ze = Math.min(z1, g.z1), tone = s.tone ?? 0.24, two = !!s.two;
  const ribStep = s.rib ?? 5, body = s.body ?? M.DEEP, maxH = lift + sh + 3, bev = s.bevel ?? 2, big = s.big ?? 1;
  const cq = s.cq ?? 3, darkF = s.dark || '', PAL = [M.SHELL, M.SHELL2, M.SHELL3], DPAL = [M.GRAPH, M.GRAPH2, M.GRAPH]; const NAMES = ['side', 'inner', 'top', 'bottom', 'tc', 'tci', 'bc', 'bci'];
  const isD = NAMES.map(n => darkF === 'all' || darkF.split(' ').includes(n) || darkF.split(' ').includes(n.replace(/i$/, '')));
  const gv = NAMES.map(n => grooves[n] || grooves[n === 'inner' ? 'side' : n === 'tci' ? 'tc' : n === 'bci' ? 'bc' : n] || null);
  for (let z = zs; z < ze; z++) {
    let i = 0; while (i < cuts.length - 2 && z >= cuts[i + 1]) i++;
    const a = cuts[i], b = cuts[i + 1], L = b - a, za = z - a; if (z >= b || z < a) continue;
    const ezb = Math.min(za + 0.5, b - z - 0.5), first = i === 0 && za < gh, last = i === cuts.length - 2 && b - z <= gh;
    const ez = (first || last) ? 0.5 : ezb - gh;
    const zq = a + Math.floor(za / q) * q + q / 2, P = prof(Math.min(zq, b - 1)), sl = Math.round(sh * (1 - za / L));
    const tx = P.tx ?? 0, ty = P.ty ?? 0, bx = P.bx ?? 0, by = P.by ?? 0, iT = tx > 0 ? 1 / Math.hypot(tx, ty) : 0, iB = bx > 0 ? 1 / Math.hypot(bx, by) : 0;
    const X0 = Math.max(g.x0, Math.floor(P.x - P.w - maxH)), X1 = Math.min(g.x1, Math.ceil(P.x + P.w + maxH)), Y0 = Math.max(g.y0, Math.floor(P.y - P.b - maxH)), Y1 = Math.min(g.y1, Math.ceil(P.y + P.t + maxH));
    for (let y = Y0; y < Y1; y++) {
      const Y = y + 0.5 - P.y, dt = Y - P.t, db = -Y - P.b, yq = (Math.floor(y / cq) + 0.5) * cq - P.y, dtq = cq > 1 ? yq - P.t : dt, dbq = cq > 1 ? -yq - P.b : db; // 倒角阶面按固定高度对齐，沿船长连成长甲条
       let idx = g.i(X0, y, z);
      for (let x = X0; x < X1; x++, idx++) {
        const X = x + 0.5 - P.x, ax = X < 0 ? -X : X, ds = ax - P.w;
        const dct = iT ? (ds * ty + dtq * tx + tx * ty) * iT : -1e3, dcb = iB ? (ds * by + dbq * bx + bx * by) * iB : -1e3;
        let d0 = ds, f = (two && X < 0) ? 1 : 0, d1 = -1e3;
        if (dt > d0) { d1 = d0; d0 = dt; f = 2; } else d1 = dt;
        if (db > d0) { d1 = d0; d0 = db; f = 3; } else if (db > d1) d1 = db;
        if (dct > d0) { d1 = d0; d0 = dct; f = (two && X < 0) ? 5 : 4; } else if (dct > d1) d1 = dct;
        if (dcb > d0) { d1 = d0; d0 = dcb; f = (two && X < 0) ? 7 : 6; } else if (dcb > d1) d1 = dcb;
        if (d0 > maxH) continue;
        const gr = gv[f];
        if (d0 < -trench - 4 && !gr) { g.d[idx] = body; continue; }
        // 面内坐标 u 与范围
        let u, ua, ub;
        if (f < 2) { u = Y; ua = -P.b + by; ub = P.t - ty; } else if (f === 2) { u = two ? X : ax; ub = P.w - tx; ua = two ? -ub : -ub; } else if (f === 3) { u = two ? X : ax; ub = P.w - bx; ua = -ub; }
        else if (f < 6) { const l = 1 / iT; u = (ds * tx - dt * ty) * iT; ua = -ty * ty * iT - 0.01; ub = tx * tx * iT; ua = 0; u = ((dt + ty) * -1 * ty + (ds) * -tx) * iT * -1; u = Math.hypot(ds, dt + ty); ub = l; }
        else { u = Math.hypot(ds, db + by); ua = 0; ub = 1 / iB; }
        let eu = 99, gd = 0, gl = 0, pi = 0, gin = 0;
        if (gr) for (let k = 0; k < gr.length; k++) { const G = gr[k], c = ua + (ub - ua) * G[0], e = Math.abs(u - c) - G[1]; if (u > c) pi = k + 1; if (e < eu) { eu = e; gd = G[2]; gl = G[3] || 0; gin = u - c; } }
        const e = Math.min(ez, eu);
        if (e >= 0) {
          const ph = hash(seed, i, f, pi), H0 = Math.round((ph - 0.4) * lift * 1.6) + sl;
          let H = H0; if (e < 1) H -= bev; else if (e < bev + 0.5) H -= bev - 1;
          const de = d0 - d1; // 与相邻甲面的棱距
          const pal = isD[f] ? DPAL : PAL; let mat = ph < tone ? pal[1] : ph > 0.9 ? pal[2] : pal[0]; const alt = pal[1];
          if (de < 0.9 && s.crease !== 0) { H -= 1; mat = alt; }
          else {
            const dh = hash(seed + 11, i, f, pi), ulo = u - ua, uhi = ub - u, eu2 = Math.min(ulo, uhi, eu), W = ub - ua;
            if (dh < decoP && L > 30 && W > 14) {
              const t = dh / decoP;
              if (t < 0.30) { // 嵌板
                const m1 = Math.min(eu2, ez) - 6; if (m1 >= 0) { H -= 1; if (m1 < 1) { H -= 1; mat = M.DEEP2; } else mat = alt; }
              } else if (t < 0.52) { // 百叶
                const zz = za - (L * 0.5 - 13); if (zz >= 0 && zz < 26 && eu2 > 5 && ulo < W * 0.62) { if (zz % 4 < 2) { H -= 3; mat = M.DEEP2; } else H -= 1; }
              } else if (t < 0.74) { // 叠片
                const m1 = Math.min(eu2 - 5, ez - 8); if (m1 >= 0 && za < L * 0.62) { H += m1 < 1 ? 1 : 2; mat = m1 < 1 ? alt : mat; }
              } else if (t < 0.86) { // 识别带
                if (za > L - 15 && za < L - 9) mat = M.MARK;
              } else { // 点阵开口
                const zz = za - 9, uu = ulo - W * 0.5 + 6; if (zz >= 0 && zz < Math.min(40, L - 18) && uu >= 0 && uu < 12 && zz % 8 < 5 && uu % 6 < 4) { H -= 3; mat = M.DEEP; }
              }
            }
          }
          if (d0 <= H) g.d[idx] = d0 > H - th ? mat : body;
        } else {
          const inG = eu < ez, dep = inG ? gd : trench, rib = inG ? ((za + 1000) % ribStep) < 2 : (Math.floor(u + 1000) % ribStep) < 2;
          if (d0 <= -dep) {
            const deep = d0 > -dep - 1.5; let m = body;
            if (deep && gl && inG && Math.abs(gin) < (s.glowW ?? 1.6)) m = gl; else if (deep && !inG && s.glow && hash(seed + 5, i) < s.glow) m = (Math.floor(u + 1000) % 9) < 6 ? M.GOLD_DIM : body;
            g.d[idx] = m;
          } else if (rib && d0 <= -dep + 3) g.d[idx] = M.DEEP2;
          else if (inG && s.beams && (za % s.beams) < 4 && d0 <= -2) g.d[idx] = M.BRONZE;
        }
      }
    }
  }
}
/* 叉节：一段叉由若干整块护壳前后套叠，逐节收窄；节缝露出深色内芯，腰线留一道光槽。cuts 为节界，cx/cy/w/t 给出随 z 的中心与半宽半高 */
export function prong(g, s) {
  const { cuts, cx, cy, w, t } = s, th = s.th ?? 4, seam = s.seam ?? 3, rim = s.rim ?? 2, wh = s.waist ?? 2, wd = s.depth ?? 3, ch = s.ch ?? 0.62, sl = s.slope ?? 1;
  for (let i = 0; i < cuts.length - 1; i++) { const a = cuts[i], b = cuts[i + 1], L = b - a, m = (a + b) / 2, W = w(m), T = t(m), X0 = Math.round(cx(m)), Y0 = Math.round(cy(m)), top = i % 2 ? s.main2 ?? M.SHELL : M.SHELL;
    g.fill(X0 - Math.ceil(W) - 1, Y0 - Math.ceil(T) - 1, a, X0 + Math.ceil(W) + 1, Y0 + Math.ceil(T) + 1, b, (x, y, z) => {
      const e = z - a, X = x + 0.5 - X0, aX = Math.abs(X), Y = y + 0.5 - Y0, aY = Math.abs(Y), k = Math.floor(e / L * 3) * sl * (s.taper ?? 0), d = Math.max(aX - W, aY - T, aX * ch + aY - T - W * (ch - 0.42)) + k, cut = e < seam ? th * 0.8 : L - e <= 1 ? 1 : 0; if (d > -cut) return -1;
      if (e < seam) return d > -th - 1 ? M.DEEP2 : M.DEEP; if (d < -th - wd) return M.DEEP;
      if (aY < wh && d > -wd) return -1; if (aY < wh && d > -wd - 1.2) return e > seam + 2 && e < L - 4 && (e % 6) < 4 ? s.glow ?? M.GOLD_DIM : M.DEEP2; if (aY < wh + 1.2 && d > -2) return M.BRONZE;
      if (d < -th) return M.DEEP; if (L - e <= rim) return M.STEEL; if (s.slot && Y > T - 2 && aX < s.slot && e > seam + 4 && e < L - 6) return Y > T - 1 ? -1 : M.DEEP2; return Y > 0 ? top : s.low ?? M.SHELL2; }); }
}
/* 甲叶：母题的基本单元。沿 (xa,ya)→(xb,yb) 展开的一片阶梯薄壳，外缘向前（+z）伸成叉尖；背面是深色肋，根部一线熔金。 */
export function leaf(g, s) {
  const { xa, ya, xb, yb, za, zb } = s, th = s.th ?? 6, tip = s.tip ?? 40, back = s.back ?? 24, n = s.n ?? 6, dark = s.dark, main = s.mat ?? (dark ? M.GRAPH : M.SHELL), sub = dark ? M.GRAPH2 : M.SHELL2, step = (xb - xa) / n, pw = s.pw ?? 1.7, slit = s.slit ?? true;
  const ylo = Math.min(ya, yb) - th - 5, yhi = Math.max(ya, yb) + th + 5;
  g.fill(Math.min(xa, xb), ylo, za - 4, Math.max(xa, xb), yhi, zb + tip + 4, (x, y, z) => {
    const k = (x + 0.5 - xa) / (xb - xa), kq = (Math.floor(k * n) + 0.5) / n, yc = Math.round(ya + (yb - ya) * kq), z0 = za + back * kq, z1 = zb + tip * Math.pow(kq, pw), Y = y - yc; if (z < z0 || z > z1) return -1;
    const ez = Math.min(z - z0, z1 - z), ex = Math.min((xb - x - 0.5) * Math.sign(xb - xa), 99), e = Math.min(ez, ex < 0 ? 0 : ex), top = th - (e < 2 ? 3 : e < 4 ? 1 : 0), fx = ((x + 0.5 - xa) / step % 1 + 1) % 1 * Math.abs(step);
    if (Y >= top || Y < 0) return (Y < 0 && Y >= -4 && e > 5 && ((z - za) % 14 < 3)) ? M.DEEP2 : -1;
    if (slit && kq > 0.45 && kq < 0.62 && ez > 14 && Y > 0) return Y < 2 ? (Math.floor(z / 7) % 5 ? M.GOLD_DIM : M.DEEP) : (Math.floor(z / 9) % 5 === 0 ? M.BRONZE : -1);
    if (e < 1.5) return M.STEEL; if (fx < 1.2 && Y > top - 2) return M.DEEP2; if (Y < 2) return M.DEEP2; return (z - za) % 58 < 2 && Y > top - 2 ? M.DEEP2 : kq < 0.4 ? main : (Math.floor(kq * n) % 3 === 2 ? sub : main);
  });
}
/* 层叠喷口：开口朝 -z，出口在 ze。外层三级壳环退让，内腔逐级收口，深处发光芯与叉形导叶 */
export function nozzle(g, cx, cy, ze, r, depth, o = {}) {
  const sq = o.sq ?? 1, R = r + (o.rim ?? Math.max(4, r * 0.32)), hy = o.hy ?? 1, vane = o.vane ?? Math.max(1, Math.round(r / 14)), st = o.st ?? Math.max(2, Math.round(r / 7));
  g.fill(cx - R - 2, cy - R * hy - 2, ze, cx + R + 2, cy + R * hy + 2, ze + depth, (x, y, z, old) => {
    const X = x + 0.5 - cx, Y = (y + 0.5 - cy) / hy, m = sq ? oct(X, Y) : Math.hypot(X, Y), k = z - ze;
    const lip = Math.floor(k / st), bore = r - lip * (r * 0.42 / Math.max(1, (depth * 0.55) / st)), out = r + 2 + Math.min(R - r - 2, Math.floor(k / (st * 1.4)) * 2.2);
    if (m > out) return -1;
    const back = Math.round(depth * 0.6);
    if (k < back && m < bore) { // 内腔
      if (k === back - 1) { if (m < bore * 0.72) return (Math.abs(X) < vane) ? M.BRONZE : M.THRUST; return M.THRUST_DIM; }
      if (k >= back - Math.round(depth * 0.22) && Math.abs(X) < vane && m < bore) return M.BRONZE;
      return 0;
    }
    if (k < back && m < bore + 1.5) return lip % 3 === 2 ? M.THRUST_DIM : (lip % 2 ? M.BRONZE : M.DEEP2);
    if (m > out - 2.5) return k < st ? M.STEEL : (lip % 4 === 1 ? M.DEEP2 : M.SHELL);
    return M.DEEP2;
  });
}
// 沿 x 的跨梁：箱形梁身、镂空腹板、两端加厚
export function beamX(g, x0, x1, yc, zc, hy, hz, o = {}) {
  const L = x1 - x0, st = o.step ?? 12, cap = o.cap ?? M.SHELL, web = o.web ?? M.DEEP2;
  g.fill(x0, yc - hy - 3, zc - hz - 3, x1, yc + hy + 3, zc + hz + 3, (x, y, z) => {
    const e = Math.min(x - x0, x1 - 1 - x), k = e < 5 ? 3 : e < 9 ? 1 : 0, Y = Math.abs(y + 0.5 - yc), Z = Math.abs(z + 0.5 - zc);
    if (Y > hy + k || Z > hz + k) return -1;
    const f = Y > hy + k - 3; if (f) return cap;
    if (Z > hz + k - 2 && e > 9) { const m = (x - x0) % st; return m < 3 ? M.BRONZE : -1; }
    return Z > hz + k - 2 ? cap : (Z < hz - 3 ? web : -1);
  });
}
// 沿任意轴的肋阵：在 box 内每 step 出一根
export function ribs(g, x0, y0, z0, x1, y1, z1, axis, step, w, m) {
  const a = [x0, y0, z0], b = [x1, y1, z1];
  for (let p = a[axis]; p < b[axis]; p += step) { const lo = a.slice(), hi = b.slice(); lo[axis] = p; hi[axis] = Math.min(p + w, b[axis]); g.box(...lo, ...hi, m); }
}
// 阶梯锥台：从 (z0) 到 (z1) 逐级收小
export function steps(g, cx, cy, z0, z1, hx, hy, n, dx, dy, m, dir = 1) {
  const L = (z1 - z0) / n; for (let i = 0; i < n; i++) { const k = dir > 0 ? i : n - 1 - i; g.box(cx - hx + dx * k, cy - hy + dy * k, z0 + L * i, cx + hx - dx * k, cy + hy - dy * k, z0 + L * (i + 1), Array.isArray(m) ? m[i % m.length] : m); }
}

// 在外侧表层上加贴叠片：fn(y,z) 返回 [层数, 顶层材质]
export function raiseX(g, x1, x0, y0, y1, z0, z1, fn) { for (let z = Math.max(z0, g.z0); z < Math.min(z1, g.z1); z++) for (let y = y0; y < y1; y++) { const r = fn(y, z); if (!r || r[0] <= 0) continue; let x = x1; while (x > x0 && !g.get(x, y, z)) x--; if (x <= x0) continue; for (let k = 1; k <= r[0]; k++) g.set(x + k, y, z, k === r[0] ? r[1] : M.DEEP2); } }
// 从外侧找到表层后向内刻画：fn(u,z,k,old) k=0 为最外层；返回材质/0 挖空/-1 保持
export function skinX(g, x1, x0, y0, y1, z0, z1, depth, fn) { for (let z = Math.max(z0, g.z0); z < Math.min(z1, g.z1); z++) for (let y = y0; y < y1; y++) { let x = x1; while (x > x0 && !g.get(x, y, z)) x--; if (x <= x0) continue; for (let k = 0; k < depth; k++) { const m = fn(y, z, k, g.get(x - k, y, z)); if (m >= 0) g.set(x - k, y, z, m); } } }
export function skinY(g, y1, y0, x0, x1, z0, z1, depth, fn) { for (let z = Math.max(z0, g.z0); z < Math.min(z1, g.z1); z++) for (let x = x0; x < x1; x++) { let y = y1; while (y > y0 && !g.get(x, y, z)) y--; if (y <= y0) continue; for (let k = 0; k < depth; k++) { const m = fn(x, z, k, g.get(x, y - k, z)); if (m >= 0) g.set(x, y - k, z, m); } } }
