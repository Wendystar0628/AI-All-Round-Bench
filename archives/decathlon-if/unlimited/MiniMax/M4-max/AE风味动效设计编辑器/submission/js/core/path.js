/* 矢量路径：贝塞尔路径、展平、长度、修剪、偏移、布尔运算、三角化、描边网格、形变
 * 坐标约定：x 向右、y 向下（合成像素坐标）。
 * 路径 Path: { pts:[x,y,ix,iy,ox,oy, ...]（每点 6 个数，绝对坐标的入/出手柄）, closed }
 * 折线 Cnt: { pts:Float64Array [x0,y0,x1,y1,...], closed }
 */
(function () {
  'use strict';
  const AE = window.AE, U = AE.U;
  const P = (AE.Path = {});

  /* ---------------- 路径构造 ---------------- */
  P.make = (pts, closed) => ({ pts: Array.from(pts), closed: !!closed });
  P.clone = (p) => ({ pts: Array.from(p.pts), closed: !!p.closed });
  P.count = (p) => (p.pts ? p.pts.length / 6 : 0);
  P.pt = (p, i) => [p.pts[i * 6], p.pts[i * 6 + 1]];
  P.setPt = (p, i, x, y) => {
    const o = i * 6, dx = x - p.pts[o], dy = y - p.pts[o + 1];
    p.pts[o] = x; p.pts[o + 1] = y;
    p.pts[o + 2] += dx; p.pts[o + 3] += dy; p.pts[o + 4] += dx; p.pts[o + 5] += dy;
  };
  P.setHandle = (p, i, which, x, y) => {
    const o = i * 6 + (which === 'in' ? 2 : 4);
    p.pts[o] = x; p.pts[o + 1] = y;
  };
  P.moveAll = (p, dx, dy) => { for (let i = 0; i < p.pts.length; i += 2) { p.pts[i] += dx; p.pts[i + 1] += dy; } return p; };
  P.transform = (p, a) => {
    const q = P.clone(p);
    for (let i = 0; i < q.pts.length; i += 2) {
      const x = q.pts[i], y = q.pts[i + 1];
      q.pts[i] = a[0] * x + a[2] * y + a[4]; q.pts[i + 1] = a[1] * x + a[3] * y + a[5];
    }
    return q;
  };
  P.scale = (p, sx, sy, ox, oy) => P.transform(p, [sx, 0, 0, sy, (ox || 0) * (1 - sx), (oy || 0) * (1 - sy)]);
  P.reverse = (p) => {
    const n = P.count(p), q = { pts: new Array(n * 6), closed: p.closed };
    for (let i = 0; i < n; i++) {
      const s = i * 6, d = (n - 1 - i) * 6;
      q.pts[d] = p.pts[s]; q.pts[d + 1] = p.pts[s + 1];
      q.pts[d + 2] = p.pts[s + 4]; q.pts[d + 3] = p.pts[s + 5];
      q.pts[d + 4] = p.pts[s + 2]; q.pts[d + 5] = p.pts[s + 3];
    }
    return q;
  };
  P.rect = (cx, cy, w, h, r) => {
    const x0 = cx - w / 2, y0 = cy - h / 2, x1 = cx + w / 2, y1 = cy + h / 2;
    r = Math.max(0, Math.min(r || 0, w / 2, h / 2));
    if (r <= 0) return P.make([x0, y0, x0, y0, x0, y0, x1, y0, x1, y0, x1, y0, x1, y1, x1, y1, x1, y1, x0, y1, x0, y1, x0, y1], true);
    const k = r * 0.5523, pts = [];
    const add = (x, y, ix, iy, ox, oy) => pts.push(x, y, ix, iy, ox, oy);
    add(x0 + r, y0, x0 + r - k, y0, x0 + r + k, y0);
    add(x1 - r, y0, x1 - r - k, y0, x1 - r + k, y0);
    add(x1, y0 + r, x1, y0 + r - k, x1, y0 + r + k);
    add(x1, y1 - r, x1, y1 - r - k, x1, y1 - r + k);
    add(x1 - r, y1, x1 - r + k, y1, x1 - r - k, y1);
    add(x0 + r, y1, x0 + r + k, y1, x0 + r - k, y1);
    add(x0, y1 - r, x0, y1 - r + k, x0, y1 - r - k);
    add(x0, y0 + r, x0, y0 + r - k, x0, y0 + r + k);
    return P.make(pts, true);
  };
  P.ellipse = (cx, cy, w, h) => {
    const kx = (w / 2) * 0.5523, ky = (h / 2) * 0.5523, rx = w / 2, ry = h / 2, pts = [];
    const add = (x, y, ix, iy, ox, oy) => pts.push(x, y, ix, iy, ox, oy);
    add(cx + rx, cy, cx + rx, cy - ky, cx + rx, cy + ky);
    add(cx, cy + ry, cx + kx, cy + ry, cx - kx, cy + ry);
    add(cx - rx, cy, cx - rx, cy + ky, cx - rx, cy - ky);
    add(cx, cy - ry, cx - kx, cy - ry, cx + kx, cy - ry);
    return P.make(pts, true);
  };
  P.line = (x0, y0, x1, y1) => P.make([x0, y0, x0, y0, x0, y0, x1, y1, x1, y1, x1, y1], false);
  P.fromPoly = (pts, closed) => {
    const n = pts.length / 2, out = new Array(n * 6);
    for (let i = 0; i < n; i++) {
      const x = pts[i * 2], y = pts[i * 2 + 1];
      out[i * 6] = x; out[i * 6 + 1] = y; out[i * 6 + 2] = x; out[i * 6 + 3] = y; out[i * 6 + 4] = x; out[i * 6 + 5] = y;
    }
    return { pts: out, closed: !!closed };
  };
  P.toCnt = (path, tol) => P.flatten(path, tol === undefined ? 0.2 : tol);

  /* ---------------- 展平 ---------------- */
  // 展平为折线数组（路径可含多个子轮廓：path.multi 为各子轮廓的起始点索引）
  P.flattenAll = (path, tol) => {
    const p = path.pts, n = p.length / 6, out = [];
    tol = tol || 0.2;
    const starts = path.multi && path.multi.length ? path.multi : [0];
    for (let k = 0; k < starts.length; k++) {
      const s = starts[k], e = k + 1 < starts.length ? starts[k + 1] : n;
      out.push(flattenRange(p, s, e, !!path.closed, tol));
    }
    return out;
  };
  P.flatten = (path, tol) => P.flattenAll(path, tol)[0] || { pts: new Float64Array(0), closed: !!path.closed };
  function flattenRange(p, s, e, closed, tol) {
    const n = e - s, out = [];
    if (n <= 0) return { pts: new Float64Array(0), closed: false };
    if (n === 1) return { pts: new Float64Array([p[s * 6], p[s * 6 + 1]]), closed: false };
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const a = (s + i) * 6, b = (s + ((i + 1) % n)) * 6;
      // P1 = a 的出手柄，P2 = b 的入手柄
      const x0 = p[a], y0 = p[a + 1], x1 = p[a + 4], y1 = p[a + 5], x2 = p[b + 2], y2 = p[b + 3], x3 = p[b], y3 = p[b + 1];
      const d = Math.max(Math.hypot(x0 - 2 * x1 + x2, y0 - 2 * y1 + y2), Math.hypot(x1 - 2 * x2 + x3, y1 - 2 * y2 + y3));
      let steps = Math.ceil(Math.sqrt((0.75 * d) / tol));
      // 控制点都落在弦上（直线段）时只需一步
      const cx = x3 - x0, cy = y3 - y0, cl = Math.hypot(cx, cy);
      if (cl > 1e-9) {
        const e1 = Math.abs((x1 - x0) * cy - (y1 - y0) * cx) / cl, e2 = Math.abs((x2 - x0) * cy - (y2 - y0) * cx) / cl;
        if (e1 < tol * 0.25 && e2 < tol * 0.25) steps = 1;
      }
      if (!(steps >= 1)) steps = 1;
      if (steps > 96) steps = 96;
      for (let k = 0; k < steps; k++) {
        const t = k / steps, mt = 1 - t;
        const c0 = mt * mt * mt, c1 = 3 * mt * mt * t, c2 = 3 * mt * t * t, c3 = t * t * t;
        out.push(c0 * x0 + c1 * x1 + c2 * x2 + c3 * x3, c0 * y0 + c1 * y1 + c2 * y2 + c3 * y3);
      }
    }
    if (!closed) out.push(p[(e - 1) * 6], p[(e - 1) * 6 + 1]);
    return { pts: new Float64Array(out), closed: closed };
  }

  /* ---------------- 折线工具 ---------------- */
  P.cntN = (c) => c.pts.length / 2;
  P.cntCopy = (c) => ({ pts: new Float64Array(c.pts), closed: c.closed });
  P.cntTransform = (c, a) => {
    const p = c.pts, q = new Float64Array(p.length);
    for (let i = 0; i < p.length; i += 2) {
      const x = p[i], y = p[i + 1];
      q[i] = a[0] * x + a[2] * y + a[4]; q[i + 1] = a[1] * x + a[3] * y + a[5];
    }
    return { pts: q, closed: c.closed };
  };
  P.cntTransformAll = (cnts, a) => cnts.map((c) => P.cntTransform(c, a));
  // 累计长度（闭合时包含回到起点的段）
  P.cntCum = (c) => {
    const p = c.pts, n = p.length / 2, cum = new Float64Array(n + 1), segs = c.closed ? n : Math.max(0, n - 1);
    for (let i = 1; i <= segs; i++) {
      const a = (i - 1) * 2, b = (i % n) * 2;
      cum[i] = cum[i - 1] + Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]);
    }
    for (let i = segs + 1; i <= n; i++) cum[i] = cum[segs];
    return cum;
  };
  P.cntLen = (c) => { const cum = P.cntCum(c); return cum[cum.length - 1]; };
  P.cntAtLen = (c, cum, s) => {
    const p = c.pts, n = p.length / 2;
    if (n === 0) return [0, 0];
    if (n === 1) return [p[0], p[1]];
    const L = cum[n];
    if (c.closed) { s = ((s % L) + L) % L; } else s = U.clamp(s, 0, L);
    const nseg = c.closed ? n : n - 1;
    let lo = 0, hi = nseg;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const a = lo * 2, b = (c.closed ? (lo + 1) % n : lo + 1) * 2, seg = cum[lo + 1] - cum[lo];
    const t = seg > 0 ? (s - cum[lo]) / seg : 0;
    return [p[a] + (p[b] - p[a]) * t, p[a + 1] + (p[b + 1] - p[a + 1]) * t];
  };
  P.cntAt = (c, f) => { const cum = P.cntCum(c); return P.cntAtLen(c, cum, f * cum[cum.length - 1]); };
  // 按弧长比例修剪：返回从 f0 到 f1 的开放折线（闭合路径可回绕）
  P.cntTrim = (c, f0, f1) => {
    const p = c.pts, n = p.length / 2, cum = P.cntCum(c), L = cum[n];
    const out = [];
    if (n < 2 || L <= 0) return { pts: new Float64Array(0), closed: false };
    let s0 = f0 * L, s1 = f1 * L;
    if (c.closed) {
      if (s1 <= s0) return { pts: new Float64Array(0), closed: false };
      s0 = ((s0 % L) + L) % L; s1 = s0 + (s1 - f0 * L);
    } else {
      s0 = U.clamp(s0, 0, L); s1 = U.clamp(s1, 0, L);
      if (s1 - s0 < 1e-9) return { pts: new Float64Array(0), closed: false };
    }
    const walk = (from, to) => {
      const a = P.cntAtLen(c, cum, from), b = P.cntAtLen(c, cum, to);
      out.push(a[0], a[1]);
      for (let i = 0; i <= n; i++) {
        const s = cum[i];
        if (s > from + 1e-7 && s < to - 1e-7) { const k = (i % n) * 2; out.push(p[k], p[k + 1]); }
      }
      out.push(b[0], b[1]);
    };
    if (s1 <= L) walk(s0, s1);
    else { walk(s0, L); walk(0, s1 - L); }
    return { pts: new Float64Array(out), closed: false };
  };
  P.cntArea = (c) => {
    const p = c.pts, n = p.length / 2;
    let s = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; s += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; }
    return s / 2;
  };
  P.cntBounds = (cnts) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of cnts) {
      const p = c.pts;
      for (let i = 0; i < p.length; i += 2) {
        if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i];
        if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1];
      }
    }
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  };
  P.inCnt = (c, x, y) => {
    const p = c.pts, n = p.length / 2;
    let inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = p[i * 2], yi = p[i * 2 + 1], xj = p[j * 2], yj = p[j * 2 + 1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  P.inCnts = (cnts, x, y) => {
    let c = false;
    for (const k of cnts) if (P.inCnt(k, x, y)) c = !c;
    return c;
  };
  P.distCnt = (c, x, y) => {
    const p = c.pts, n = p.length / 2, segs = c.closed ? n : n - 1;
    let best = Infinity;
    for (let i = 0; i < segs; i++) {
      const a = i * 2, b = ((i + 1) % n) * 2;
      const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], l2 = dx * dx + dy * dy;
      let t = l2 > 0 ? ((x - p[a]) * dx + (y - p[a + 1]) * dy) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(x - p[a] - dx * t, y - p[a + 1] - dy * t);
      if (d < best) best = d;
    }
    return best;
  };
  P.distCnts = (cnts, x, y) => {
    let best = Infinity;
    for (const c of cnts) { const d = P.distCnt(c, x, y); if (d < best) best = d; }
    return best;
  };
  // 均匀重采样为 n 个点（闭合：首尾不重复）
  P.resample = (c, n) => {
    const cum = P.cntCum(c), L = cum[cum.length - 1], out = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) {
      const s = c.closed ? (i / n) * L : (i / (n - 1)) * L;
      const q = P.cntAtLen(c, cum, s);
      out[i * 2] = q[0]; out[i * 2 + 1] = q[1];
    }
    return { pts: out, closed: c.closed };
  };
  // 斜接偏移：d>0 向行进方向的屏幕左侧移动
  // 轮廓偏移（斜接）。fac：逐顶点的缩放系数（0..1），用于在细窄处限制内缩量
  P.offsetCnt = (c, d, fac) => {
    const p = c.pts, n = p.length / 2, out = new Float64Array(p.length);
    for (let i = 0; i < n; i++) {
      const pi = ((i - 1 + n) % n) * 2, ci = i * 2, ni = ((i + 1) % n) * 2;
      let e1x = p[ci] - p[pi], e1y = p[ci + 1] - p[pi + 1], e2x = p[ni] - p[ci], e2y = p[ni + 1] - p[ci + 1];
      let l1 = Math.hypot(e1x, e1y), l2 = Math.hypot(e2x, e2y);
      if (l1 < 1e-9) { e1x = e2x; e1y = e2y; l1 = l2; }
      if (l2 < 1e-9) { e2x = e1x; e2y = e1y; l2 = l1; }
      if (l1 < 1e-9) { out[ci] = p[ci]; out[ci + 1] = p[ci + 1]; continue; }
      e1x /= l1; e1y /= l1; e2x /= l2; e2y /= l2;
      const n1x = e1y, n1y = -e1x, n2x = e2y, n2y = -e2x;
      let mx = n1x + n2x, my = n1y + n2y;
      const ml = Math.hypot(mx, my);
      if (ml < 1e-6) { mx = n1x; my = n1y; } else { mx /= ml; my /= ml; }
      const cosHalf = Math.max(0.3, mx * n1x + my * n1y);
      const dd = fac ? d * fac[i] : d;
      out[ci] = p[ci] + (mx * dd) / cosHalf; out[ci + 1] = p[ci + 1] + (my * dd) / cosHalf;
    }
    return { pts: out, closed: c.closed };
  };
  // 内缩限制：返回逐顶点系数（0..1），使内缩位移不超过
  //   ① 到对面边界距离的 45%（细窄笔画不会对穿）；② 凸角处相邻边长的 45%/sin(半角)（短边不会被斜接尖角吞掉）
  // 这样内缩后的轮廓不会自交。cnts 须为方向统一的实体轮廓。
  P.insetFactors = (cnts, dmax) => {
    const out = [];
    if (!(dmax > 0)) return cnts.map(() => null);
    const segs = [];
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    cnts.forEach((c, ci) => {
      const p = c.pts, n = p.length / 2;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; segs.push({ ax: p[i * 2], ay: p[i * 2 + 1], bx: p[j * 2], by: p[j * 2 + 1], ci, i, j, k: segs.length }); }
      const b = P.cntBounds([c]); x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1);
    });
    const LMAX = dmax / 0.3, cell = Math.max(4, LMAX), nx = Math.max(1, Math.ceil((x1 - x0) / cell)), ny = Math.max(1, Math.ceil((y1 - y0) / cell));
    const grid = new Array(nx * ny);
    for (const s of segs) {
      const i0 = Math.max(0, Math.floor((Math.min(s.ax, s.bx) - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((Math.max(s.ax, s.bx) - x0) / cell));
      const j0 = Math.max(0, Math.floor((Math.min(s.ay, s.by) - y0) / cell)), j1 = Math.min(ny - 1, Math.floor((Math.max(s.ay, s.by) - y0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * nx + i; (grid[k] || (grid[k] = [])).push(s); }
    }
    const mark = new Int32Array(segs.length);
    let mid = 0;
    cnts.forEach((c, ci) => {
      const p = c.pts, n = p.length / 2, fac = new Float64Array(n).fill(1);
      for (let i = 0; i < n; i++) {
        const pi = ((i - 1 + n) % n) * 2, q = i * 2, ni = ((i + 1) % n) * 2;
        let e1x = p[q] - p[pi], e1y = p[q + 1] - p[pi + 1], e2x = p[ni] - p[q], e2y = p[ni + 1] - p[q + 1];
        let l1 = Math.hypot(e1x, e1y), l2 = Math.hypot(e2x, e2y);
        if (l1 < 1e-9) { e1x = e2x; e1y = e2y; l1 = l2; }
        if (l2 < 1e-9) { e2x = e1x; e2y = e1y; l2 = l1; }
        if (l1 < 1e-9) { fac[i] = 0; continue; }
        e1x /= l1; e1y /= l1; e2x /= l2; e2y /= l2;
        const n1x = e1y, n1y = -e1x;
        let mx = n1x + e2y, my = n1y - e2x;
        const ml = Math.hypot(mx, my);
        if (ml < 1e-6) { mx = n1x; my = n1y; } else { mx /= ml; my /= ml; }
        const cosRaw = mx * n1x + my * n1y, cosHalf = Math.max(0.3, cosRaw), fwd = mx * e1x + my * e1y;
        let D = dmax / cosHalf;
        // ① 凸角短边
        if (fwd > 1e-6) D = Math.min(D, (0.45 * Math.min(l1, l2)) / fwd);
        // ② 对面边界
        const px = p[q], py = p[q + 1], L = D * 1.05, ex = px + mx * L, ey = py + my * L;
        const i0 = Math.max(0, Math.floor((Math.min(px, ex) - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((Math.max(px, ex) - x0) / cell));
        const j0 = Math.max(0, Math.floor((Math.min(py, ey) - y0) / cell)), j1 = Math.min(ny - 1, Math.floor((Math.max(py, ey) - y0) / cell));
        mid++;
        let best = L;
        for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) {
          const list = grid[j * nx + ii];
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const s = list[k];
            if (mark[s.k] === mid) continue;
            mark[s.k] = mid;
            if (s.ci === ci && (s.i === i || s.j === i || s.i === ((i - 1 + n) % n) || s.j === ((i + 1) % n))) continue;
            const dx = s.bx - s.ax, dy = s.by - s.ay, den = mx * dy - my * dx;
            if (Math.abs(den) < 1e-12) continue;
            const u = ((s.ax - px) * dy - (s.ay - py) * dx) / den, v = ((s.ax - px) * my - (s.ay - py) * mx) / den;
            if (u > 1e-6 && u < best && v >= 0 && v <= 1) best = u;
          }
        }
        if (best < L) D = Math.min(D, 0.45 * best);
        fac[i] = Math.min(1, (D * cosHalf) / dmax);
      }
      out.push(fac);
    });
    relaxInset(cnts, out, dmax);
    return out;
  };
  // 内缩轮廓自交检测：仍有相交线段时，把相关顶点的系数再乘 0.6，直到不再相交
  function relaxInset(cnts, fac, dmax) {
    const cross = (s, t) => {
      const d1 = (s.bx - s.ax) * (t.ay - s.ay) - (s.by - s.ay) * (t.ax - s.ax), d2 = (s.bx - s.ax) * (t.by - s.ay) - (s.by - s.ay) * (t.bx - s.ax);
      if (d1 * d2 >= 0) return false;
      const d3 = (t.bx - t.ax) * (s.ay - t.ay) - (t.by - t.ay) * (s.ax - t.ax), d4 = (t.bx - t.ax) * (s.by - t.ay) - (t.by - t.ay) * (s.bx - t.ax);
      return d3 * d4 < 0;
    };
    for (let it = 0; it < 40; it++) {
      const segs = [];
      cnts.forEach((c, ci) => {
        const p = P.offsetCnt(c, dmax, fac[ci]).pts, n = p.length / 2;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n, ax = p[i * 2], ay = p[i * 2 + 1], bx = p[j * 2], by = p[j * 2 + 1];
          segs.push({ ci, i, j, ax, ay, bx, by, x0: Math.min(ax, bx), x1: Math.max(ax, bx), y0: Math.min(ay, by), y1: Math.max(ay, by) });
        }
      });
      segs.sort((a, b) => a.x0 - b.x0);
      const bad = [];
      for (let a = 0; a < segs.length; a++) {
        const s = segs[a];
        for (let b = a + 1; b < segs.length && segs[b].x0 <= s.x1; b++) {
          const t = segs[b];
          if (t.y0 > s.y1 || t.y1 < s.y0) continue;
          if (s.ci === t.ci && (t.i === s.j || t.j === s.i)) continue;
          if (cross(s, t)) bad.push(s, t);
        }
      }
      if (!bad.length) break;
      for (const q of bad) { fac[q.ci][q.i] = Math.max(0.01, fac[q.ci][q.i] * 0.6); fac[q.ci][q.j] = Math.max(0.01, fac[q.ci][q.j] * 0.6); }
    }
  }
  P.simplify = (c, eps) => {
    const p = c.pts, n = p.length / 2, out = [];
    for (let i = 0; i < n; i++) {
      const a = ((i - 1 + n) % n) * 2, b = i * 2, d = ((i + 1) % n) * 2;
      const dx = p[d] - p[a], dy = p[d + 1] - p[a + 1], l = Math.hypot(dx, dy);
      const dist = l > 0 ? Math.abs((p[b] - p[a]) * dy - (p[b + 1] - p[a + 1]) * dx) / l : 0;
      if (dist > eps || !c.closed) out.push(p[b], p[b + 1]);
    }
    if (out.length < 6 && c.closed) return c;
    return { pts: new Float64Array(out), closed: c.closed };
  };
  // 绕数
  const winding = (cnts, x, y) => {
    let w = 0;
    for (const c of cnts) {
      const p = c.pts, n = p.length / 2;
      for (let i = 0; i < n; i++) {
        const a = i * 2, b = ((i + 1) % n) * 2;
        const ya = p[a + 1], yb = p[b + 1];
        if (ya <= y !== yb <= y) {
          const xi = p[a] + ((y - ya) * (p[b] - p[a])) / (yb - ya);
          if (xi < x) w += yb > ya ? -1 : 1; // 标准绕数：逆时针（面积为正）多边形内部为 +1
        }
      }
    }
    return w;
  };
  P.winding = winding;

  /* ---------------- 布尔运算（线段分类 + 链接，对任意形状有效） ---------------- */
  P.boolean = (A, B, op) => {
    A = A.filter((c) => P.cntN(c) >= 3); B = B.filter((c) => P.cntN(c) >= 3);
    if (!A.length) return op === 'intersect' ? [] : B.map(P.cntCopy);
    if (!B.length) return op === 'intersect' ? [] : A.map(P.cntCopy);
    const bb = P.cntBounds(A.concat(B)), scale = Math.max(bb.w, bb.h, 1);
    const E = 1e-9, TOL = 1e-7 * scale + 1e-9;
    const segs = [];
    const addSet = (cnts, set) => cnts.forEach((c, pi) => {
      const p = c.pts, n = p.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        if (p[i * 2] === p[j * 2] && p[i * 2 + 1] === p[j * 2 + 1]) continue;
        segs.push({ ax: p[i * 2], ay: p[i * 2 + 1], bx: p[j * 2], by: p[j * 2 + 1], set, poly: pi, sp: [[0, p[i * 2], p[i * 2 + 1]], [1, p[j * 2], p[j * 2 + 1]]] });
      }
    });
    addSet(A, 0); addSet(B, 1);
    const s0 = [], s1 = [];
    for (const s of segs) (s.set === 0 ? s0 : s1).push(s);
    for (const s of s0) for (const t of s1) {
      const rx = s.bx - s.ax, ry = s.by - s.ay, sx = t.bx - t.ax, sy = t.by - t.ay;
      const den = rx * sy - ry * sx, qx = t.ax - s.ax, qy = t.ay - s.ay;
      if (Math.abs(den) > 1e-12 * Math.hypot(rx, ry) * Math.hypot(sx, sy)) {
        const u = (qx * sy - qy * sx) / den, v = (qx * ry - qy * rx) / den;
        if (u > E && u < 1 - E && v > E && v < 1 - E) {
          const px = s.ax + u * rx, py = s.ay + u * ry;
          s.sp.push([u, px, py]); t.sp.push([v, px, py]);
        }
      }
      // 端点落在对方线段上（含共线重叠）
      const rr = rx * rx + ry * ry, ss = sx * sx + sy * sy;
      let u = ((t.ax - s.ax) * rx + (t.ay - s.ay) * ry) / rr;
      if (u > E && u < 1 - E && Math.abs((t.ax - s.ax) * ry - (t.ay - s.ay) * rx) / Math.sqrt(rr) < TOL) s.sp.push([u, t.ax, t.ay]);
      u = ((t.bx - s.ax) * rx + (t.by - s.ay) * ry) / rr;
      if (u > E && u < 1 - E && Math.abs((t.bx - s.ax) * ry - (t.by - s.ay) * rx) / Math.sqrt(rr) < TOL) s.sp.push([u, t.bx, t.by]);
      let v = ((s.ax - t.ax) * sx + (s.ay - t.ay) * sy) / ss;
      if (v > E && v < 1 - E && Math.abs((s.ax - t.ax) * sy - (s.ay - t.ay) * sx) / Math.sqrt(ss) < TOL) t.sp.push([v, s.ax, s.ay]);
      v = ((s.bx - t.ax) * sx + (s.by - t.ay) * sy) / ss;
      if (v > E && v < 1 - E && Math.abs((s.bx - t.ax) * sy - (s.by - t.ay) * sx) / Math.sqrt(ss) < TOL) t.sp.push([v, s.bx, s.by]);
    }
    const signA = A.map((c) => (P.cntArea(c) > 0 ? 1 : -1)), signB = B.map((c) => (P.cntArea(c) > 0 ? 1 : -1));
    const inside = (wa, wb) => (op === 'union' ? wa !== 0 || wb !== 0 : op === 'intersect' ? wa !== 0 && wb !== 0 : op === 'xor' ? (wa !== 0) !== (wb !== 0) : wa !== 0 && wb === 0);
    const subs = [];
    const off = 1e-6 * scale + 1e-9;
    for (const s of segs) {
      s.sp.sort((a, b) => a[0] - b[0]);
      for (let i = 0; i + 1 < s.sp.length; i++) {
        const a = s.sp[i], b = s.sp[i + 1];
        const len = Math.hypot(b[1] - a[1], b[2] - a[2]);
        if (len < 1e-9 * scale) continue;
        const dx = (b[1] - a[1]) / len, dy = (b[2] - a[2]) / len;
        // 两侧各取一个偏移点直接求绕数（可正确处理与对方边重合的线段）
        const cx = (a[1] + b[1]) / 2, cy = (a[2] + b[2]) / 2;
        const wAL = winding(A, cx + dy * off, cy - dx * off), wBL = winding(B, cx + dy * off, cy - dx * off);
        const wAR = winding(A, cx - dy * off, cy + dx * off), wBR = winding(B, cx - dy * off, cy + dx * off);
        const iL = inside(wAL, wBL), iR = inside(wAR, wBR);
        if (iL === iR) continue;
        if (iL) subs.push({ ax: a[1], ay: a[2], bx: b[1], by: b[2], set: s.set });
        else subs.push({ ax: b[1], ay: b[2], bx: a[1], by: a[2], set: s.set });
      }
    }
    // 去掉重合线段（保留集合 A 的）
    const key = (x, y) => x + ',' + y;
    const seen = new Set();
    const uniq = [];
    for (const s of subs) { const k = key(s.ax, s.ay) + '|' + key(s.bx, s.by); if (s.set === 0) seen.add(k); uniq.push(s); }
    const kept = uniq.filter((s) => s.set === 0 || (!seen.has(key(s.ax, s.ay) + '|' + key(s.bx, s.by)) && !seen.has(key(s.bx, s.by) + '|' + key(s.ax, s.ay))));
    // 链接成环
    const startMap = new Map();
    kept.forEach((s, i) => { const k = key(s.ax, s.ay); if (!startMap.has(k)) startMap.set(k, []); startMap.get(k).push(i); });
    const used = new Uint8Array(kept.length), loops = [];
    for (let i = 0; i < kept.length; i++) {
      if (used[i]) continue;
      const loop = [], sx = kept[i].ax, sy = kept[i].ay;
      let cur = i, guard = 0, closedOk = false;
      while (cur >= 0 && !used[cur] && guard++ < 200000) {
        used[cur] = 1;
        const s = kept[cur];
        loop.push(s.ax, s.ay);
        if (s.bx === sx && s.by === sy) { closedOk = true; break; }
        const cands = startMap.get(key(s.bx, s.by));
        let best = -1, bestAng = 1e9;
        const ix = s.bx - s.ax, iy = s.by - s.ay;
        if (cands) for (const c of cands) {
          if (used[c]) continue;
          const t = kept[c], ox = t.bx - t.ax, oy = t.by - t.ay;
          let ang = Math.atan2(-(ix * oy - iy * ox), ix * ox + iy * oy);
          if (ang < -1e-9) ang += Math.PI * 2;
          if (ang < bestAng) { bestAng = ang; best = c; }
        }
        cur = best;
      }
      if (closedOk && loop.length >= 6) {
        const c = { pts: new Float64Array(loop), closed: true };
        if (Math.abs(P.cntArea(c)) > 1e-6 * scale * scale) loops.push(c);
      }
    }
    return loops;
  };

  /* ---------------- 嵌套分析与实体方向 ---------------- */
  // 返回每个轮廓的嵌套深度与父轮廓；偶数深度为外轮廓
  P.nesting = (cnts) => {
    const n = cnts.length, info = cnts.map(() => ({ depth: 0, parent: -1, area: 0 }));
    for (let i = 0; i < n; i++) info[i].area = Math.abs(P.cntArea(cnts[i]));
    for (let i = 0; i < n; i++) {
      const p = cnts[i].pts;
      if (p.length < 2) continue;
      let depth = 0, parent = -1, parentArea = Infinity;
      for (let j = 0; j < n; j++) {
        if (i === j || info[j].area <= info[i].area) continue;
        if (!P.inCnt(cnts[j], p[0], p[1])) continue;
        depth++;
        if (info[j].area < parentArea) { parentArea = info[j].area; parent = j; }
      }
      info[i].depth = depth; info[i].parent = parent;
    }
    return info;
  };
  // 统一方向：实体始终位于行进方向的屏幕左侧（外轮廓与孔洞都满足）
  P.normalizeSolid = (cnts) => {
    const info = P.nesting(cnts);
    return cnts.map((c, i) => {
      const a = P.cntArea(c), neg = a < 0;
      const want = info[i].depth % 2 === 0 ? neg : !neg;
      return want ? c : { pts: reversePts(c.pts), closed: c.closed };
    });
  };
  const reversePts = (p) => {
    const n = p.length / 2, q = new Float64Array(p.length);
    for (let i = 0; i < n; i++) { q[i * 2] = p[(n - 1 - i) * 2]; q[i * 2 + 1] = p[(n - 1 - i) * 2 + 1]; }
    return q;
  };
  P.reverseCnt = (c) => ({ pts: reversePts(c.pts), closed: c.closed });

  /* ---------------- 实体化：把一组可能重叠的轮廓变成互不重叠的实体轮廓 ----------------
   * rule: 'nonzero'（同向轮廓合并、反向为孔洞，字体与 AE 默认规则）| 'evenodd'（奇偶，嵌套即孔洞）
   * 返回的轮廓方向统一：实体位于行进方向的屏幕左侧。
   */
  P.solidify = (cnts, rule) => {
    const list = cnts.filter((c) => P.cntN(c) >= 3);
    if (list.length <= 1) return P.normalizeSolid(list);
    let r = [list[0]];
    for (let i = 1; i < list.length; i++) r = P.boolean(r, [list[i]], rule === 'evenodd' ? 'xor' : 'union');
    return r;
  };

  // 三角网格质量改进：对内部边做 Delaunay 翻转（保持边界与总体方向）
  P.improve = (pos, idx, sweeps) => {
    const nt = idx.length / 3, orient = (a, b, c) => (pos[b * 2] - pos[a * 2]) * (pos[c * 2 + 1] - pos[a * 2 + 1]) - (pos[b * 2 + 1] - pos[a * 2 + 1]) * (pos[c * 2] - pos[a * 2]);
    const ekey = (a, b) => (a < b ? a * 1048576 + b : b * 1048576 + a);
    const cosAt = (a, p, q) => {
      const ux = pos[p * 2] - pos[a * 2], uy = pos[p * 2 + 1] - pos[a * 2 + 1], vx = pos[q * 2] - pos[a * 2], vy = pos[q * 2 + 1] - pos[a * 2 + 1];
      const d = Math.hypot(ux, uy) * Math.hypot(vx, vy);
      return d > 0 ? U.clamp((ux * vx + uy * vy) / d, -1, 1) : 1;
    };
    for (let sw = 0; sw < (sweeps || 40); sw++) {
      const emap = new Map();
      for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
        const a = idx[t * 3 + k], b = idx[t * 3 + ((k + 1) % 3)], c = idx[t * 3 + ((k + 2) % 3)];
        const key = ekey(a, b);
        let e = emap.get(key);
        if (!e) { e = { a, b, t: [t, -1], c: [c, -1] }; emap.set(key, e); } else { e.t[1] = t; e.c[1] = c; }
      }
      let flipped = 0;
      for (const e of emap.values()) {
        if (e.t[1] < 0) continue;
        // 规范化：使 t1 = (p,q,a)、t2 = (q,p,b) 且 orient(p,q,a) > 0
        const s1 = orient(e.a, e.b, e.c[0]), s2 = orient(e.b, e.a, e.c[1]);
        if (s1 * s2 <= 0) continue;
        let p = e.a, q = e.b, a, b, t1, t2;
        if (s1 > 0) { a = e.c[0]; b = e.c[1]; t1 = e.t[0]; t2 = e.t[1]; } else { p = e.b; q = e.a; a = e.c[1]; b = e.c[0]; t1 = e.t[1]; t2 = e.t[0]; }
        if (orient(a, b, p) * orient(a, b, q) >= 0) continue; // 非凸四边形
        if (Math.acos(cosAt(a, p, q)) + Math.acos(cosAt(b, p, q)) <= Math.PI + 1e-6) continue;
        // 翻转：t1 = (p, b, a)，t2 = (b, q, a)
        idx[t1 * 3] = p; idx[t1 * 3 + 1] = b; idx[t1 * 3 + 2] = a;
        idx[t2 * 3] = b; idx[t2 * 3 + 1] = q; idx[t2 * 3 + 2] = a;
        emap.delete(ekey(p, q));
        emap.set(ekey(a, b), { a, b, t: [t2, t1], c: [q, p] }); // 槽 0 存有向边 a→b 的三角形（t2'），槽 1 存 t1'
        // 外圈四条边：更新所属三角形与对顶点
        const rep = (x, y, from, to, opp) => { const r = emap.get(ekey(x, y)); if (r) { const k = r.t[0] === from ? 0 : r.t[1] === from ? 1 : -1; if (k >= 0) { r.t[k] = to; r.c[k] = opp; } } };
        rep(p, b, t2, t1, a); rep(b, q, t2, t2, a); rep(a, p, t1, t1, b); rep(q, a, t1, t2, b);
        flipped++;
      }
      if (!flipped) break;
    }
    return idx;
  };

  /* ---------------- 三角化（earcut） ---------------- */
  function Node(i, x, y) { this.i = i; this.x = x; this.y = y; this.prev = null; this.next = null; this.steiner = false; }
  function insertNode(i, x, y, last) {
    const p = new Node(i, x, y);
    if (!last) { p.prev = p; p.next = p; } else { p.next = last.next; p.prev = last; last.next.prev = p; last.next = p; }
    return p;
  }
  function removeNode(p) { p.next.prev = p.prev; p.prev.next = p.next; }
  function signedArea(data, start, end) {
    let sum = 0;
    for (let i = start, j = end - 2; i < end; i += 2) { sum += (data[j] - data[i]) * (data[i + 1] + data[j + 1]); j = i; }
    return sum;
  }
  function linkedList(data, start, end, clockwise) {
    let last = null;
    if (clockwise === signedArea(data, start, end) > 0) { for (let i = start; i < end; i += 2) last = insertNode(i, data[i], data[i + 1], last); }
    else { for (let i = end - 2; i >= start; i -= 2) last = insertNode(i, data[i], data[i + 1], last); }
    if (last && equals(last, last.next)) { removeNode(last); last = last.next; }
    return last;
  }
  function equals(p1, p2) { return p1.x === p2.x && p1.y === p2.y; }
  function filterPoints(start, end) {
    if (!start) return start;
    if (!end) end = start;
    let p = start, again;
    do {
      again = false;
      if (!p.steiner && (equals(p, p.next) || area(p.prev, p, p.next) === 0)) {
        removeNode(p); p = end = p.prev;
        if (p === p.next) break;
        again = true;
      } else p = p.next;
    } while (again || p !== end);
    return end;
  }
  function area(p, q, r) { return (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y); }
  function earcutLinked(ear, triangles, pass) {
    if (!ear) return;
    let stop = ear, prev, next;
    while (ear.prev !== ear.next) {
      prev = ear.prev; next = ear.next;
      if (isEar(ear)) {
        triangles.push(prev.i / 2, ear.i / 2, next.i / 2);
        removeNode(ear);
        ear = next.next; stop = next.next;
        continue;
      }
      ear = next;
      if (ear === stop) {
        if (!pass) earcutLinked(filterPoints(ear), triangles, 1);
        else if (pass === 1) { ear = cureLocalIntersections(filterPoints(ear), triangles); earcutLinked(ear, triangles, 2); }
        else if (pass === 2) splitEarcut(ear, triangles);
        break;
      }
    }
  }
  function isEar(ear) {
    const a = ear.prev, b = ear, c = ear.next;
    if (area(a, b, c) >= 0) return false;
    const ax = a.x, bx = b.x, cx = c.x, ay = a.y, by = b.y, cy = c.y;
    let p = c.next;
    while (p !== a) {
      if (p.x >= Math.min(ax, bx, cx) && p.x <= Math.max(ax, bx, cx) && p.y >= Math.min(ay, by, cy) && p.y <= Math.max(ay, by, cy) &&
        pointInTriangle(ax, ay, bx, by, cx, cy, p.x, p.y) && area(p.prev, p, p.next) >= 0) return false;
      p = p.next;
    }
    return true;
  }
  function pointInTriangle(ax, ay, bx, by, cx, cy, px, py) {
    return (cx - px) * (ay - py) >= (ax - px) * (cy - py) && (ax - px) * (by - py) >= (bx - px) * (ay - py) && (bx - px) * (cy - py) >= (cx - px) * (by - py);
  }
  function cureLocalIntersections(start, triangles) {
    let p = start;
    do {
      const a = p.prev, b = p.next.next;
      if (!equals(a, b) && intersects(a, p, p.next, b) && locallyInside(a, b) && locallyInside(b, a)) {
        triangles.push(a.i / 2, p.i / 2, b.i / 2);
        removeNode(p); removeNode(p.next);
        p = start = b;
      }
      p = p.next;
    } while (p !== start);
    return filterPoints(p);
  }
  function splitEarcut(start, triangles) {
    let a = start;
    do {
      let b = a.next.next;
      while (b !== a.prev) {
        if (a.i !== b.i && isValidDiagonal(a, b)) {
          let c = splitPolygon(a, b);
          a = filterPoints(a, a.next); c = filterPoints(c, c.next);
          earcutLinked(a, triangles, 0); earcutLinked(c, triangles, 0);
          return;
        }
        b = b.next;
      }
      a = a.next;
    } while (a !== start);
  }
  function isValidDiagonal(a, b) {
    return a.next.i !== b.i && a.prev.i !== b.i && !intersectsPolygon(a, b) &&
      ((locallyInside(a, b) && locallyInside(b, a) && middleInside(a, b) && (area(a.prev, a, b.prev) || area(a, b.prev, b))) ||
        (equals(a, b) && area(a.prev, a, a.next) > 0 && area(b.prev, b, b.next) > 0));
  }
  function intersects(p1, q1, p2, q2) {
    const o1 = sign(p1, q1, p2), o2 = sign(p1, q1, q2), o3 = sign(p2, q2, p1), o4 = sign(p2, q2, q1);
    if (o1 !== o2 && o3 !== o4) return true;
    if (o1 === 0 && onSegment(p1, p2, q1)) return true;
    if (o2 === 0 && onSegment(p1, q2, q1)) return true;
    if (o3 === 0 && onSegment(p2, p1, q2)) return true;
    if (o4 === 0 && onSegment(p2, q1, q2)) return true;
    return false;
  }
  function onSegment(p, q, r) { return q.x <= Math.max(p.x, r.x) && q.x >= Math.min(p.x, r.x) && q.y <= Math.max(p.y, r.y) && q.y >= Math.min(p.y, r.y); }
  function sign(p1, p2, p3) { return (p2.x - p1.x) * (p3.y - p1.y) - (p2.y - p1.y) * (p3.x - p1.x); }
  function intersectsPolygon(a, b) {
    let p = a;
    do {
      if (p.i !== a.i && p.next.i !== a.i && p.i !== b.i && p.next.i !== b.i && intersects(p, p.next, a, b)) return true;
      p = p.next;
    } while (p !== a);
    return false;
  }
  function locallyInside(a, b) {
    return area(a.prev, a, a.next) < 0 ? area(a, b, a.next) >= 0 && area(a, a.prev, b) >= 0 : area(a, b, a.prev) < 0 || area(a, a.next, b) < 0;
  }
  function middleInside(a, b) {
    let p = a, inside = false;
    const px = (a.x + b.x) / 2, py = (a.y + b.y) / 2;
    do {
      if (p.y > py !== p.next.y > py && p.next.y !== p.y && px < ((p.next.x - p.x) * (py - p.y)) / (p.next.y - p.y) + p.x) inside = !inside;
      p = p.next;
    } while (p !== a);
    return inside;
  }
  function splitPolygon(a, b) {
    const a2 = new Node(a.i, a.x, a.y), b2 = new Node(b.i, b.x, b.y), an = a.next, bp = b.prev;
    a.next = b; b.prev = a; a2.next = an; an.prev = a2; b2.next = a2; a2.prev = b2; bp.next = b2; b2.prev = bp;
    return b2;
  }
  function eliminateHoles(data, holeIndices, outerNode) {
    const queue = [];
    for (let i = 0; i < holeIndices.length; i++) {
      const start = holeIndices[i] * 2, end = i < holeIndices.length - 1 ? holeIndices[i + 1] * 2 : data.length;
      const list = linkedList(data, start, end, false);
      if (list === list.next) list.steiner = true;
      queue.push(getLeftmost(list));
    }
    queue.sort((a, b) => {
      let r = a.x - b.x;
      if (r === 0) { r = a.y - b.y; if (r === 0) { const as = (a.next.y - a.y) / (a.next.x - a.x), bs = (b.next.y - b.y) / (b.next.x - b.x); r = as - bs; } }
      return r;
    });
    for (const h of queue) outerNode = eliminateHole(h, outerNode);
    return outerNode;
  }
  function getLeftmost(start) {
    let p = start, leftmost = start;
    do { if (p.x < leftmost.x || (p.x === leftmost.x && p.y < leftmost.y)) leftmost = p; p = p.next; } while (p !== start);
    return leftmost;
  }
  function eliminateHole(hole, outerNode) {
    const bridge = findHoleBridge(hole, outerNode);
    if (!bridge) return outerNode;
    const bridgeReverse = splitPolygon(bridge, hole);
    filterPoints(bridgeReverse, bridgeReverse.next);
    return filterPoints(bridge, bridge.next);
  }
  function findHoleBridge(hole, outerNode) {
    let p = outerNode, qx = -Infinity, m = null;
    const hx = hole.x, hy = hole.y;
    do {
      if (hy <= p.y && hy >= p.next.y && p.next.y !== p.y) {
        const x = p.x + ((hy - p.y) * (p.next.x - p.x)) / (p.next.y - p.y);
        if (x <= hx && x > qx) { qx = x; m = p.x < p.next.x ? p : p.next; if (x === hx) return m; }
      }
      p = p.next;
    } while (p !== outerNode);
    if (!m) return null;
    const stop = m, mx = m.x, my = m.y;
    let tanMin = Infinity;
    p = m;
    do {
      if (hx >= p.x && p.x >= mx && hx !== p.x && pointInTriangle(hy < my ? hx : qx, hy, mx, my, hy < my ? qx : hx, hy, p.x, p.y)) {
        const tan = Math.abs(hy - p.y) / (hx - p.x);
        if (locallyInside(p, hole) && (tan < tanMin || (tan === tanMin && (p.x > m.x || (p.x === m.x && sectorContainsSector(m, p)))))) { m = p; tanMin = tan; }
      }
      p = p.next;
    } while (p !== stop);
    return m;
  }
  function sectorContainsSector(m, p) { return area(m.prev, m, p.prev) < 0 && area(p.next, m, m.next) < 0; }
  function earcut(data, holeIndices) {
    const hasHoles = holeIndices.length, outerLen = hasHoles ? holeIndices[0] * 2 : data.length;
    let outerNode = linkedList(data, 0, outerLen, true);
    const triangles = [];
    if (!outerNode || outerNode.next === outerNode.prev) return triangles;
    if (hasHoles) outerNode = eliminateHoles(data, holeIndices, outerNode);
    earcutLinked(outerNode, triangles, 0);
    return triangles;
  }
  P.earcut = earcut;

  // 在轮廓内部生成间距为 h 的六边形网格点（离边界至少 0.42h），用于可变形网格的内部顶点
  function steinerPoints(data, holeIdx, h) {
    const starts = holeIdx.concat([data.length / 2]), rings = [];
    for (let k = 0, s = 0; k < starts.length; k++) { rings.push(data.slice(s * 2, starts[k] * 2)); s = starts[k]; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < rings[0].length; i += 2) { const x = rings[0][i], y = rings[0][i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const inside = (x, y) => { let c = false; for (const r of rings) { const n = r.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) { const xi = r[i * 2], yi = r[i * 2 + 1], xj = r[j * 2], yj = r[j * 2 + 1]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } } return c; };
    const minD2 = 0.42 * h * 0.42 * h, out = [];
    const rowH = h * 0.866;
    let row = 0;
    for (let y = y0 + rowH * 0.5; y < y1; y += rowH, row++) {
      const xs = row & 1 ? h * 0.5 : 0;
      for (let x = x0 + xs + h * 0.5; x < x1; x += h) {
        if (!inside(x, y)) continue;
        let ok = true;
        for (const r of rings) {
          const n = r.length / 2;
          for (let i = 0; i < n && ok; i++) {
            const j = (i + 1) % n, ax = r[i * 2], ay = r[i * 2 + 1], bx = r[j * 2], by = r[j * 2 + 1];
            const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
            let t = l2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
            const ex = ax + dx * t - x, ey = ay + dy * t - y;
            if (ex * ex + ey * ey < minD2) ok = false;
          }
          if (!ok) break;
        }
        if (ok) out.push(x, y);
      }
    }
    return out;
  }
  // 把内部点逐个插入三角网（落在三角形内则一分为三），返回是否全部插入
  function insertPoints(data, tris, pts) {
    for (let k = 0; k < pts.length; k += 2) {
      const x = pts[k], y = pts[k + 1];
      let found = -1;
      for (let t = 0; t < tris.length; t += 3) {
        const a = tris[t] * 2, b = tris[t + 1] * 2, c = tris[t + 2] * 2;
        const o1 = (data[b] - data[a]) * (y - data[a + 1]) - (data[b + 1] - data[a + 1]) * (x - data[a]);
        const o2 = (data[c] - data[b]) * (y - data[b + 1]) - (data[c + 1] - data[b + 1]) * (x - data[b]);
        const o3 = (data[a] - data[c]) * (y - data[c + 1]) - (data[a + 1] - data[c + 1]) * (x - data[c]);
        if ((o1 > 0 && o2 > 0 && o3 > 0) || (o1 < 0 && o2 < 0 && o3 < 0)) { found = t; break; }
      }
      if (found < 0) continue;
      const n = data.length / 2;
      data.push(x, y);
      const a = tris[found], b = tris[found + 1], c = tris[found + 2];
      tris[found + 2] = n;
      tris.push(b, c, n, c, a, n);
    }
  }
  // 对一组轮廓（奇偶填充规则）三角化。返回 { pos:Float32Array(x,y), idx:Uint32Array, groups:[{start,count,outer}] }
  // opts.quality：加入内部顶点并做 Delaunay 翻转（可变形网格用）；opts.spacing：内部顶点间距
  P.triangulate = (cnts, opts) => {
    const valid = cnts.filter((c) => P.cntN(c) >= 3);
    if (!valid.length) return { pos: new Float32Array(0), idx: new Uint32Array(0), groups: [] };
    const info = P.nesting(valid);
    const pos = [], idx = [], groups = [];
    const order = valid.map((c, i) => i).sort((a, b) => info[b].area - info[a].area);
    for (const oi of order) {
      if (info[oi].depth % 2 !== 0) continue;
      const members = [oi];
      for (let h = 0; h < valid.length; h++) if (h !== oi && info[h].depth % 2 === 1 && info[h].parent === oi) members.push(h);
      const data = [], holeIdx = [];
      let base = 0;
      members.forEach((mi, k) => {
        const p = valid[mi].pts;
        if (k > 0) holeIdx.push(base / 2);
        for (let i = 0; i < p.length; i++) data.push(p[i]);
        base += p.length;
      });
      const tris = earcut(data, holeIdx);
      // 统一为正面朝 +z 观察者（叉积 z 分量为负）
      let neg = 0, tot = 0;
      for (let i = 0; i < tris.length; i += 3) {
        const a = tris[i] * 2, b = tris[i + 1] * 2, c = tris[i + 2] * 2;
        const cr = (data[b] - data[a]) * (data[c + 1] - data[a + 1]) - (data[b + 1] - data[a + 1]) * (data[c] - data[a]);
        if (cr < 0) neg++; tot++;
      }
      if (neg < tot - neg) for (let i = 0; i < tris.length; i += 3) { const t = tris[i + 1]; tris[i + 1] = tris[i + 2]; tris[i + 2] = t; }
      const quality = opts && opts.quality;
      if (quality) {
        const b = P.cntBounds([valid[oi]]);
        const h = (opts && opts.spacing) || U.clamp(Math.sqrt(Math.abs(P.cntArea(valid[oi]))) / 9, 8, 44);
        insertPoints(data, tris, steinerPoints(data, holeIdx, h));
        P.improve(data, tris, 60);
      }
      const start = idx.length, off = pos.length / 2;
      for (let i = 0; i < tris.length; i++) idx.push(tris[i] + off);
      for (let i = 0; i < data.length; i++) pos.push(data[i]);
      groups.push({ start, count: idx.length - start, outer: oi, members });
    }
    return { pos: new Float32Array(pos), idx: new Uint32Array(idx), groups };
  };

  /* ---------------- 描边网格 ---------------- */
  // 返回 { pos:Float32Array(x,y), idx:Uint32Array }。各段可互相重叠（绘制时用模板缓冲避免重复混合）
  P.strokeMesh = (cnts, width, cap, join) => {
    const hw = width / 2, pos = [], idx = [];
    const DISC = 10;
    const disc = (x, y) => {
      const b = pos.length / 2;
      pos.push(x, y);
      for (let k = 0; k < DISC; k++) { const a = (k / DISC) * U.TAU; pos.push(x + Math.cos(a) * hw, y + Math.sin(a) * hw); }
      for (let k = 0; k < DISC; k++) idx.push(b, b + 1 + k, b + 1 + ((k + 1) % DISC));
    };
    for (const c of cnts) {
      const p = c.pts, n = p.length / 2;
      if (n < 2) { if (n === 1 && cap === 'round') disc(p[0], p[1]); continue; }
      const segs = c.closed ? n : n - 1;
      for (let i = 0; i < segs; i++) {
        const a = i * 2, b = ((i + 1) % n) * 2;
        let dx = p[b] - p[a], dy = p[b + 1] - p[a + 1];
        const l = Math.hypot(dx, dy);
        if (l < 1e-9) continue;
        dx /= l; dy /= l;
        const nx = dy * hw, ny = -dx * hw, base = pos.length / 2;
        let ex = 0, ey = 0;
        if (!c.closed && cap === 'square' && (i === 0 || i === segs - 1)) { ex = dx * hw; ey = dy * hw; }
        const ax = p[a] - (i === 0 ? ex : 0), ay = p[a + 1] - (i === 0 ? ey : 0);
        const bx = p[b] + (i === segs - 1 ? ex : 0), by = p[b + 1] + (i === segs - 1 ? ey : 0);
        pos.push(ax + nx, ay + ny, ax - nx, ay - ny, bx - nx, by - ny, bx + nx, by + ny);
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      const joints = c.closed ? n : n - 2;
      for (let k = 0; k < joints; k++) {
        const i = c.closed ? k : k + 1;
        const pi = ((i - 1 + n) % n) * 2, ci = i * 2, ni = ((i + 1) % n) * 2;
        let e1x = p[ci] - p[pi], e1y = p[ci + 1] - p[pi + 1], e2x = p[ni] - p[ci], e2y = p[ni + 1] - p[ci + 1];
        const l1 = Math.hypot(e1x, e1y), l2 = Math.hypot(e2x, e2y);
        if (l1 < 1e-9 || l2 < 1e-9) continue;
        e1x /= l1; e1y /= l1; e2x /= l2; e2y /= l2;
        const cross = e1x * e2y - e1y * e2x, dot = e1x * e2x + e1y * e2y;
        if (Math.abs(cross) < 1e-4 && dot > 0) continue;
        if (join === 'round') { disc(p[ci], p[ci + 1]); continue; }
        const n1x = e1y * hw, n1y = -e1x * hw, n2x = e2y * hw, n2y = -e2x * hw;
        if (join === 'miter' && dot > -0.2) {
          let mx = n1x + n2x, my = n1y + n2y;
          const ml = Math.hypot(mx, my);
          if (ml > 1e-9) {
            const k2 = 2 / (1 + dot);
            mx *= k2; my *= k2;
            const base = pos.length / 2;
            pos.push(p[ci] + n1x, p[ci + 1] + n1y, p[ci] - n1x, p[ci + 1] - n1y, p[ci] + mx, p[ci + 1] + my, p[ci] - mx, p[ci + 1] - my);
            idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
          }
        }
        const base = pos.length / 2;
        pos.push(p[ci], p[ci + 1], p[ci] + n1x, p[ci + 1] + n1y, p[ci] + n2x, p[ci + 1] + n2y);
        idx.push(base, base + 1, base + 2);
      }
      if (!c.closed && cap === 'round') { disc(p[0], p[1]); disc(p[(n - 1) * 2], p[(n - 1) * 2 + 1]); }
    }
    return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
  };

  /* ---------------- 路径形变 ---------------- */
  const morphCache = new WeakMap();
  function morphPlan(a, b) {
    let m = morphCache.get(a);
    if (m && m.b === b) return m;
    const fa = P.flatten(a, 0.25), fb = P.flatten(b, 0.25);
    const la = fa.pts.length ? [fa] : [], lb = fb.pts.length ? [fb] : [];
    const ia = P.nesting(la), ib = P.nesting(lb);
    const pairs = [];
    const outerA = la.map((c, i) => i).filter((i) => ia[i].depth % 2 === 0).sort((x, y) => ia[y].area - ia[x].area);
    const outerB = lb.map((c, i) => i).filter((i) => ib[i].depth % 2 === 0).sort((x, y) => ib[y].area - ib[x].area);
    const holesOf = (list, info, o) => list.map((c, i) => i).filter((i) => info[i].depth % 2 === 1 && info[i].parent === o).sort((x, y) => info[y].area - info[x].area);
    for (let k = 0; k < Math.max(outerA.length, outerB.length); k++) {
      const oa = outerA[k], ob = outerB[k];
      const ha = oa !== undefined ? holesOf(la, ia, oa) : [], hb = ob !== undefined ? holesOf(lb, ib, ob) : [];
      const mh = Math.max(ha.length, hb.length);
      for (let j = -1; j < mh; j++) {
        const ca = j < 0 ? (oa !== undefined ? la[oa] : null) : la[ha[j]];
        const cb = j < 0 ? (ob !== undefined ? lb[ob] : null) : lb[hb[j]];
        pairs.push([ca, cb]);
      }
    }
    const plan = pairs.map(([ca, cb]) => {
      const na = ca ? P.cntN(ca) : 0, nb = cb ? P.cntN(cb) : 0;
      const n = U.clamp(Math.max(na, nb, 24), 24, 360);
      let ra = ca ? P.resample(ca, n) : null, rb = cb ? P.resample(cb, n) : null;
      if (!ra) { const q = rb.pts, c0 = centroid(q); ra = { pts: new Float64Array(n * 2), closed: true }; for (let i = 0; i < n; i++) { ra.pts[i * 2] = c0[0]; ra.pts[i * 2 + 1] = c0[1]; } }
      if (!rb) { const q = ra.pts, c0 = centroid(q); rb = { pts: new Float64Array(n * 2), closed: true }; for (let i = 0; i < n; i++) { rb.pts[i * 2] = c0[0]; rb.pts[i * 2 + 1] = c0[1]; } }
      // 对齐起点
      let best = 0, bestD = Infinity;
      for (let s = 0; s < n; s += Math.max(1, Math.floor(n / 48))) {
        let d = 0;
        for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 48))) { const j = (i + s) % n; const dx = ra.pts[i * 2] - rb.pts[j * 2], dy = ra.pts[i * 2 + 1] - rb.pts[j * 2 + 1]; d += dx * dx + dy * dy; }
        if (d < bestD) { bestD = d; best = s; }
      }
      const rot = new Float64Array(n * 2);
      for (let i = 0; i < n; i++) { const j = (i + best) % n; rot[i * 2] = rb.pts[j * 2]; rot[i * 2 + 1] = rb.pts[j * 2 + 1]; }
      return { a: ra.pts, b: rot, n, closed: true };
    });
    m = { b, plan };
    morphCache.set(a, m);
    return m;
  }
  function centroid(p) { let x = 0, y = 0; const n = p.length / 2; for (let i = 0; i < n; i++) { x += p[i * 2]; y += p[i * 2 + 1]; } return [x / n, y / n]; }
  // 两条路径之间形变；点数相同则逐点插值，否则按轮廓对应并重采样（孔洞与外轮廓保持对应）
  P.morph = (a, b, t) => {
    if (!a || !b) return a || b;
    if (P.count(a) === P.count(b) && a.closed === b.closed) {
      const q = { pts: new Array(a.pts.length), closed: a.closed };
      for (let i = 0; i < a.pts.length; i++) q.pts[i] = a.pts[i] + (b.pts[i] - a.pts[i]) * t;
      return q;
    }
    if (t <= 0) return a;
    if (t >= 1) return b;
    const plan = morphPlan(a, b).plan, out = [];
    for (const pr of plan) for (let i = 0; i < pr.n; i++) {
      const x = pr.a[i * 2] + (pr.b[i * 2] - pr.a[i * 2]) * t, y = pr.a[i * 2 + 1] + (pr.b[i * 2 + 1] - pr.a[i * 2 + 1]) * t;
      out.push(x, y, x, y, x, y);
    }
    return { pts: out, closed: true };
  };
  P.pathBounds = (path, tol) => P.cntBounds([P.flatten(path, tol || 0.5)]);
  // 路径上距某点最近的参数位置（用于画布点击定位）
  P.hitPath = (path, x, y, tol) => P.distCnt(P.flatten(path, tol || 0.5), x, y);
})();
