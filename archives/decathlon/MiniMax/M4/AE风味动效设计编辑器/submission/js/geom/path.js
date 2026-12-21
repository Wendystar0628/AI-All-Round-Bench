/* 二维几何内核：贝塞尔展平、长度、修剪、偏移、形变、布尔运算、三角剖分（含孔洞）、细分 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M;
  const G = FM.G = {};

  // 轮廓 = { pts: [[x,y],...], closed: bool }
  G.contour = (pts, closed) => ({ pts: pts, closed: closed !== false });

  // ---------------- 展平 ----------------
  G.flattenPath = function (path, tol) {
    tol = tol || 0.5;
    const out = [];
    if (!path || !path.contours) return out;
    for (const c of path.contours) {
      const ns = c.nodes, n = ns.length;
      if (n < 2) continue;
      const pts = [];
      const segs = c.closed ? n : n - 1;
      for (let i = 0; i < segs; i++) {
        const a = ns[i], b = ns[(i + 1) % n];
        const p0 = a.p, p3 = b.p;
        const p1 = [p0[0] + (a.o ? a.o[0] : 0), p0[1] + (a.o ? a.o[1] : 0)];
        const p2 = [p3[0] + (b.i ? b.i[0] : 0), p3[1] + (b.i ? b.i[1] : 0)];
        const d = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]) + Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) + Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
        const isLine = (!a.o || (a.o[0] === 0 && a.o[1] === 0)) && (!b.i || (b.i[0] === 0 && b.i[1] === 0));
        const k = isLine ? 1 : U.clamp(Math.ceil(Math.sqrt(d / (4 * tol)) * 1.6), 3, 28);
        for (let j = 0; j < k; j++) {
          const t = j / k, q = 1 - t;
          const w0 = q * q * q, w1 = 3 * q * q * t, w2 = 3 * q * t * t, w3 = t * t * t;
          pts.push([w0 * p0[0] + w1 * p1[0] + w2 * p2[0] + w3 * p3[0], w0 * p0[1] + w1 * p1[1] + w2 * p2[1] + w3 * p3[1]]);
        }
      }
      if (!c.closed) pts.push([ns[n - 1].p[0], ns[n - 1].p[1]]);
      else if (pts.length > 1 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-9) pts.pop();
      if (pts.length >= 2) out.push({ pts: pts, closed: !!c.closed });
    }
    return out;
  };
  G.pathToContours = function (path) { return G.flattenPath(path, path && path.tol ? path.tol : 0.5); };
  G.contoursToPath = function (cs) {
    return { contours: cs.map((c) => ({ closed: !!c.closed, nodes: c.pts.map((p) => ({ p: [p[0], p[1]], i: [0, 0], o: [0, 0] })) })) };
  };

  // ---------------- 度量 ----------------
  G.area = function (pts) {
    let s = 0;
    for (let i = 0, n = pts.length; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; }
    return s / 2;
  };
  G.cumLen = function (pts, closed) {
    const L = [0];
    const n = pts.length, segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) { const a = pts[i], b = pts[(i + 1) % n]; L.push(L[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    return L;
  };
  G.length = function (c) { const L = G.cumLen(c.pts, c.closed); return L[L.length - 1]; };
  G.pointAt = function (c, dist) { // 沿轮廓长度取点与切向
    const pts = c.pts, n = pts.length, L = G.cumLen(pts, c.closed), total = L[L.length - 1];
    dist = U.clamp(dist, 0, total);
    let lo = 0, hi = L.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m] <= dist) lo = m; else hi = m; }
    const a = pts[lo], b = pts[hi % n], seg = L[hi] - L[lo], f = seg > 1e-12 ? (dist - L[lo]) / seg : 0;
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return { p: [a[0] + dx * f, a[1] + dy * f], t: [dx / l, dy / l] };
  };
  G.bbox = function (cs) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of cs) for (const p of c.pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    if (!isFinite(x0)) return { x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0, cx: 0, cy: 0 };
    return { x0: x0, y0: y0, x1: x1, y1: y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  };
  G.pointInContours = function (x, y, cs) { // 奇偶规则
    let inside = false;
    for (const c of cs) {
      const pts = c.pts, n = pts.length;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const a = pts[i], b = pts[j];
        if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
    }
    return inside;
  };
  G.pointInContour = function (x, y, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i], b = pts[j];
      if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  };

  // 统一方向：外轮廓逆时针（面积为正），孔洞顺时针；返回 {contours, outers:[{contour, holes:[]}]}
  G.normalize = function (cs) {
    const closed = cs.filter((c) => c.closed !== false && c.pts.length >= 3);
    const info = closed.map((c) => ({ c: c, area: G.area(c.pts), depth: 0, parent: null }));
    for (let i = 0; i < info.length; i++) {
      const p = info[i].c.pts[0];
      let best = null, bestArea = Infinity;
      for (let j = 0; j < info.length; j++) {
        if (i === j) continue;
        const a = Math.abs(info[j].area);
        if (a > Math.abs(info[i].area) && a < bestArea && G.pointInContour(p[0], p[1], info[j].c.pts)) { best = j; bestArea = a; }
      }
      info[i].parent = best;
    }
    for (let i = 0; i < info.length; i++) { let d = 0, p = info[i].parent; while (p !== null) { d++; p = info[p].parent; } info[i].depth = d; }
    const out = [];
    const outers = [];
    info.forEach((inf, i) => {
      const pts = inf.c.pts.slice();
      const want = inf.depth % 2 === 0 ? 1 : -1;
      if (Math.sign(inf.area) !== want) pts.reverse();
      const c = { pts: pts, closed: true };
      out.push(c);
      if (inf.depth % 2 === 0) outers.push({ contour: c, holes: [] });
      else {
        let p = inf.parent;
        if (p !== null) { const o = outers.find((o) => o.contour === out[p]); if (o) o.holes.push(c); }
      }
    });
    return { contours: out, outers: outers };
  };
  G.normalizeContours = (cs) => G.normalize(cs).contours;

  // ---------------- 变换 ----------------
  G.transformContours = function (cs, m) { // m: 4x4 或 2D 仿射 {a,b,c,d,e,f}
    const f = m.length === 16
      ? (p) => [m[0] * p[0] + m[4] * p[1] + m[12], m[1] * p[0] + m[5] * p[1] + m[13]]
      : (p) => [m.a * p[0] + m.c * p[1] + m.e, m.b * p[0] + m.d * p[1] + m.f];
    return cs.map((c) => ({ pts: c.pts.map(f), closed: c.closed }));
  };
  G.affine = function (pos, rot, scale, anchor) {
    const a = rot * U.DEG, c = Math.cos(a), s = Math.sin(a), sx = scale[0] / 100, sy = scale[1] / 100;
    const ax = anchor ? anchor[0] : 0, ay = anchor ? anchor[1] : 0;
    // p' = T(pos) · R · S · (p - anchor)
    const m = { a: c * sx, b: s * sx, c: -s * sy, d: c * sy, e: 0, f: 0 };
    m.e = pos[0] - (m.a * ax + m.c * ay); m.f = pos[1] - (m.b * ax + m.d * ay);
    return m;
  };

  // ---------------- 修剪路径（按实际长度） ----------------
  G.trim = function (cs, start, end, offset, mode) {
    start = U.clamp(start, 0, 100) / 100; end = U.clamp(end, 0, 100) / 100; offset = offset / 100;
    if (start <= 0 && end >= 1 && Math.abs(offset - Math.round(offset)) < 1e-9) return cs;
    const lens = cs.map((c) => G.length(c)), total = lens.reduce((a, b) => a + b, 0) || 1;
    const out = [];
    let acc = 0;
    cs.forEach((c, ci) => {
      const L = lens[ci];
      let s0, s1;
      if (mode === 'sequential') { s0 = start * total - acc; s1 = end * total - acc; s0 = U.clamp(s0 / L, 0, 1); s1 = U.clamp(s1 / L, 0, 1); }
      else { s0 = start; s1 = end; }
      acc += L;
      let a = s0 + offset, b = s1 + offset;
      if (c.closed) { a = ((a % 1) + 1) % 1; b = ((b % 1) + 1) % 1; if (b <= a && s1 > s0) b += 1; }
      else { a = U.clamp(a, 0, 1); b = U.clamp(b, 0, 1); }
      if (b - a < 1e-6) return;
      const d0 = a * L, d1 = b * L;
      const pts = [G.pointAt(c, d0).p];
      const cum = G.cumLen(c.pts, c.closed), n = c.pts.length;
      for (let i = 0; i < cum.length; i++) if (cum[i] > d0 + 1e-7 && cum[i] < d1 - 1e-7) pts.push(c.pts[i % n]);
      pts.push(G.pointAt(c, d1).p);
      const full = c.closed && b - a >= 1 - 1e-6;
      if (full) { out.push(c); return; }
      if (pts.length >= 2) out.push({ pts: pts, closed: false });
    });
    return out;
  };

  // ---------------- 偏移 ----------------
  G.offsetContour = function (c, amount) { // amount>0 向外
    const pts = c.pts, n = pts.length, out = new Array(n);
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const prev = c.closed ? pts[(i - 1 + n) % n] : pts[Math.max(0, i - 1)], next = c.closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)];
      let n1 = edgeNormal(prev, p), n2 = edgeNormal(p, next);
      if (!c.closed && i === 0) n1 = n2; if (!c.closed && i === n - 1) n2 = n1;
      let mx = n1[0] + n2[0], my = n1[1] + n2[1];
      const l = Math.hypot(mx, my);
      if (l < 1e-6) { mx = n1[0]; my = n1[1]; } else { mx /= l; my /= l; }
      const k = Math.max(0.35, 1 + (n1[0] * n2[0] + n1[1] * n2[1]));
      out[i] = [p[0] + (mx / k) * amount, p[1] + (my / k) * amount];
    }
    return { pts: out, closed: c.closed };
  };
  function edgeNormal(a, b) { // 右侧法线（对"内部在左"的轮廓即向外）
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [dy / l, -dx / l];
  }
  G.offsetContours = function (cs, amount) {
    if (!amount) return cs;
    const closed = cs.filter((c) => c.closed !== false && c.pts.length >= 3), open = cs.filter((c) => c.closed === false);
    const norm = G.normalize(closed);
    return norm.contours.map((c) => G.offsetContour(c, amount)).concat(open.map((c) => G.offsetContour(c, amount)));
  };

  // ---------------- 重采样 / 简化 ----------------
  G.resample = function (c, n) {
    const L = G.length(c), out = [];
    for (let i = 0; i < n; i++) {
      if (c.closed) out.push(G.pointAt(c, (i / n) * L).p);
      else out.push(G.pointAt(c, (i / (n - 1)) * L).p);
    }
    return { pts: out, closed: c.closed };
  };
  G.simplify = function (pts, eps, closed) {
    if (pts.length < 4) return pts.slice();
    const keep = new Uint8Array(pts.length);
    const stack = [[0, pts.length - 1]];
    keep[0] = keep[pts.length - 1] = 1;
    while (stack.length) {
      const [a, b] = stack.pop();
      let md = 0, mi = -1;
      const ax = pts[a][0], ay = pts[a][1], bx = pts[b][0], by = pts[b][1];
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      for (let i = a + 1; i < b; i++) {
        const px = pts[i][0], py = pts[i][1];
        let d;
        if (l2 < 1e-12) d = Math.hypot(px - ax, py - ay);
        else { const t = U.clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1); d = Math.hypot(px - ax - t * dx, py - ay - t * dy); }
        if (d > md) { md = d; mi = i; }
      }
      if (md > eps && mi > 0) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
    }
    const out = [];
    for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(pts[i]);
    return out;
  };

  // ---------------- 路径形变 ----------------
  function morphContour(ca, cb, s) {
    const na = ca.nodes.length, nb = cb.nodes.length;
    if (na === nb) {
      return { closed: ca.closed, nodes: ca.nodes.map((nd, i) => { const o = cb.nodes[i]; return { p: [U.lerp(nd.p[0], o.p[0], s), U.lerp(nd.p[1], o.p[1], s)], i: [U.lerp(nd.i[0], o.i[0], s), U.lerp(nd.i[1], o.i[1], s)], o: [U.lerp(nd.o[0], o.o[0], s), U.lerp(nd.o[1], o.o[1], s)] }; }) };
    }
    const n = Math.max(na, nb, 2);
    const fa = G.flattenPath({ contours: [ca] }, 0.5)[0], fb = G.flattenPath({ contours: [cb] }, 0.5)[0];
    if (!fa || !fb) return s < 0.5 ? ca : cb;
    const ra = G.resample(fa, n).pts, rb = G.resample(fb, n).pts;
    return { closed: ca.closed, nodes: ra.map((p, i) => ({ p: [U.lerp(p[0], rb[i][0], s), U.lerp(p[1], rb[i][1], s)], i: [0, 0], o: [0, 0] })) };
  }
  G.morphPath = function (a, b, s) {
    if (!a || !b) return s < 0.5 ? a : b;
    const ca = a.contours, cb = b.contours, out = [];
    const n = Math.max(ca.length, cb.length);
    for (let i = 0; i < n; i++) {
      if (i < ca.length && i < cb.length) out.push(morphContour(ca[i], cb[i], s));
      else if (i < ca.length) { if (s < 0.5) out.push(ca[i]); }
      else if (s >= 0.5) out.push(cb[i]);
    }
    return { contours: out };
  };
  G.pathDistance = function (a, b) {
    let s = 0;
    const n = Math.min(a.contours.length, b.contours.length);
    for (let i = 0; i < n; i++) {
      const x = a.contours[i].nodes, y = b.contours[i].nodes, m = Math.min(x.length, y.length);
      for (let j = 0; j < m; j++) s += Math.hypot(x[j].p[0] - y[j].p[0], x[j].p[1] - y[j].p[1]);
    }
    return s;
  };

  // ---------------- 布尔运算（边安排 + 侧向分类 + 环链） ----------------
  function segInter(p0, p1, q0, q1) {
    const rx = p1[0] - p0[0], ry = p1[1] - p0[1], sx = q1[0] - q0[0], sy = q1[1] - q0[1];
    const den = rx * sy - ry * sx;
    const qp0x = q0[0] - p0[0], qp0y = q0[1] - p0[1];
    const scale = Math.hypot(rx, ry) * Math.hypot(sx, sy) || 1;
    if (Math.abs(den) > 1e-9 * scale) {
      const t = (qp0x * sy - qp0y * sx) / den, u = (qp0x * ry - qp0y * rx) / den;
      if (t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9) return { t: t, u: u, x: p0[0] + t * rx, y: p0[1] + t * ry };
      return null;
    }
    // 共线
    const cross = qp0x * ry - qp0y * rx;
    if (Math.abs(cross) > 1e-7 * scale * Math.hypot(rx, ry)) return null;
    const rr = rx * rx + ry * ry;
    if (rr < 1e-18) return null;
    const ta = (qp0x * rx + qp0y * ry) / rr, tb = ta + (sx * rx + sy * ry) / rr;
    const lo = Math.min(ta, tb), hi = Math.max(ta, tb);
    if (hi < 1e-9 || lo > 1 - 1e-9) return null;
    return { collinear: true, lo: Math.max(lo, 0), hi: Math.min(hi, 1), ta: ta, tb: tb, len: Math.sqrt(rr) };
  }
  G.booleanOp = function (A, B, mode) {
    const a = G.normalize(A.filter((c) => c.closed !== false && c.pts.length >= 3)).contours;
    const b = G.normalize(B.filter((c) => c.closed !== false && c.pts.length >= 3)).contours;
    if (!a.length) return mode === 'intersection' ? [] : (mode === 'difference' ? [] : b.map((c) => ({ pts: c.pts.slice(), closed: true })));
    if (!b.length) return mode === 'intersection' ? [] : a.map((c) => ({ pts: c.pts.slice(), closed: true }));
    const mk = (x, y) => ({ x: x, y: y, id: G.booleanOp._id = (G.booleanOp._id || 0) + 1 });
    const edges = [];
    const build = (cs, src) => {
      for (const c of cs) {
        const n = c.pts.length, vs = c.pts.map((p) => mk(p[0], p[1]));
        for (let i = 0; i < n; i++) edges.push({ src: src, a: vs[i], b: vs[(i + 1) % n], cuts: [] });
      }
    };
    build(a, 0); build(b, 1);
    const ea = edges.filter((e) => e.src === 0), eb = edges.filter((e) => e.src === 1);
    const bb = G.bbox(a.concat(b)), diag = Math.hypot(bb.w, bb.h) || 1;
    for (const e1 of ea) for (const e2 of eb) {
      const p0 = [e1.a.x, e1.a.y], p1 = [e1.b.x, e1.b.y], q0 = [e2.a.x, e2.a.y], q1 = [e2.b.x, e2.b.y];
      const r = segInter(p0, p1, q0, q1);
      if (!r) continue;
      if (!r.collinear) {
        const X = mk(r.x, r.y);
        e1.cuts.push({ t: r.t, p: X }); e2.cuts.push({ t: r.u, p: X });
      } else {
        // 共线重叠：共享端点对象
        const tq0 = r.ta, tq1 = r.tb;
        if (tq0 > 1e-9 && tq0 < 1 - 1e-9) e1.cuts.push({ t: tq0, p: e2.a });
        if (tq1 > 1e-9 && tq1 < 1 - 1e-9) e1.cuts.push({ t: tq1, p: e2.b });
        const ss = (q1[0] - q0[0]) * (q1[0] - q0[0]) + (q1[1] - q0[1]) * (q1[1] - q0[1]);
        if (ss > 1e-18) {
          const u0 = ((p0[0] - q0[0]) * (q1[0] - q0[0]) + (p0[1] - q0[1]) * (q1[1] - q0[1])) / ss;
          const u1 = ((p1[0] - q0[0]) * (q1[0] - q0[0]) + (p1[1] - q0[1]) * (q1[1] - q0[1])) / ss;
          if (u0 > 1e-9 && u0 < 1 - 1e-9) e2.cuts.push({ t: u0, p: e1.a });
          if (u1 > 1e-9 && u1 < 1 - 1e-9) e2.cuts.push({ t: u1, p: e1.b });
        }
      }
    }
    const sub = [];
    const eps = 1e-5 * diag;
    for (const e of edges) {
      e.cuts.sort((x, y) => x.t - y.t);
      const chain = [e.a];
      for (const c of e.cuts) if (c.p !== chain[chain.length - 1]) chain.push(c.p);
      if (chain[chain.length - 1] !== e.b) chain.push(e.b);
      for (let i = 0; i + 1 < chain.length; i++) {
        const p = chain[i], q = chain[i + 1];
        const dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy);
        if (l < 1e-9 * diag) continue;
        const mx = (p.x + q.x) / 2 - (dy / l) * eps, my = (p.y + q.y) / 2 + (dx / l) * eps;
        const other = e.src === 0 ? b : a;
        const inOther = G.pointInContours(mx, my, other);
        let keep, rev = false;
        if (e.src === 0) keep = mode === 'intersection' ? inOther : !inOther;
        else { keep = mode === 'union' ? !inOther : inOther; rev = mode === 'difference'; }
        if (keep) sub.push(rev ? { a: q, b: p, used: false } : { a: p, b: q, used: false });
      }
    }
    // 去重（反向成对抵消）
    const seen = new Map(), uniq = [];
    for (const s of sub) {
      const lo = Math.min(s.a.id, s.b.id), hi = Math.max(s.a.id, s.b.id), key = lo + '|' + hi;
      const prev = seen.get(key);
      if (prev) { if (prev.a.id === s.b.id) { prev.dead = true; } continue; }
      seen.set(key, s); uniq.push(s);
    }
    const live = uniq.filter((s) => !s.dead);
    const outMap = new Map();
    for (const s of live) { if (!outMap.has(s.a.id)) outMap.set(s.a.id, []); outMap.get(s.a.id).push(s); }
    const loops = [];
    for (const s of live) {
      if (s.used) continue;
      const pts = [s.a]; let cur = s; cur.used = true; let guard = 0;
      for (;;) {
        pts.push(cur.b);
        if (cur.b === pts[0]) break;
        const cand = (outMap.get(cur.b.id) || []).find((x) => !x.used);
        if (!cand || guard++ > 100000) break;
        cand.used = true; cur = cand;
      }
      if (pts.length >= 4 && pts[0] === pts[pts.length - 1]) {
        pts.pop();
        const lp = pts.map((p) => [p.x, p.y]);
        if (Math.abs(G.area(lp)) > eps * diag) loops.push({ pts: lp, closed: true });
      }
    }
    return loops;
  };

  // ---------------- 三角剖分（耳切 + 孔洞桥接，参考 earcut 思路） ----------------
  function Node(i, x, y) { this.i = i; this.x = x; this.y = y; this.prev = null; this.next = null; this.steiner = false; }
  function insertNode(i, x, y, last) {
    const p = new Node(i, x, y);
    if (!last) { p.prev = p; p.next = p; }
    else { p.next = last.next; p.prev = last; last.next.prev = p; last.next = p; }
    return p;
  }
  function removeNode(p) { p.next.prev = p.prev; p.prev.next = p.next; }
  function area(p, q, r) { return (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y); }
  function equals(p1, p2) { return p1.x === p2.x && p1.y === p2.y; }
  function sign(v) { return v > 0 ? 1 : v < 0 ? -1 : 0; }
  function onSegment(p, q, r) { return q.x <= Math.max(p.x, r.x) && q.x >= Math.min(p.x, r.x) && q.y <= Math.max(p.y, r.y) && q.y >= Math.min(p.y, r.y); }
  function intersects(p1, q1, p2, q2) {
    const o1 = sign(area(p1, q1, p2)), o2 = sign(area(p1, q1, q2)), o3 = sign(area(p2, q2, p1)), o4 = sign(area(p2, q2, q1));
    if (o1 !== o2 && o3 !== o4) return true;
    if (o1 === 0 && onSegment(p1, p2, q1)) return true;
    if (o2 === 0 && onSegment(p1, q2, q1)) return true;
    if (o3 === 0 && onSegment(p2, p1, q2)) return true;
    if (o4 === 0 && onSegment(p2, q1, q2)) return true;
    return false;
  }
  function pointInTri(ax, ay, bx, by, cx, cy, px, py) {
    return (cx - px) * (ay - py) >= (ax - px) * (cy - py) && (ax - px) * (by - py) >= (bx - px) * (ay - py) && (bx - px) * (cy - py) >= (cx - px) * (by - py);
  }
  function isEar(ear) {
    const a = ear.prev, b = ear, c = ear.next;
    if (area(a, b, c) >= 0) return false;
    const ax = a.x, bx = b.x, cx = c.x, ay = a.y, by = b.y, cy = c.y;
    const x0 = Math.min(ax, bx, cx), y0 = Math.min(ay, by, cy), x1 = Math.max(ax, bx, cx), y1 = Math.max(ay, by, cy);
    let p = c.next;
    while (p !== a) {
      if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1 && pointInTri(ax, ay, bx, by, cx, cy, p.x, p.y) && area(p.prev, p, p.next) >= 0) return false;
      p = p.next;
    }
    return true;
  }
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
  function locallyInside(a, b) {
    return area(a.prev, a, a.next) < 0 ? area(a, b, a.next) >= 0 && area(a, a.prev, b) >= 0 : area(a, b, a.prev) < 0 || area(a, a.next, b) < 0;
  }
  function middleInside(a, b) {
    let p = a, inside = false;
    const px = (a.x + b.x) / 2, py = (a.y + b.y) / 2;
    do {
      if (((p.y > py) !== (p.next.y > py)) && p.next.y !== p.y && px < ((p.next.x - p.x) * (py - p.y)) / (p.next.y - p.y) + p.x) inside = !inside;
      p = p.next;
    } while (p !== a);
    return inside;
  }
  function intersectsPolygon(a, b) {
    let p = a;
    do {
      if (p.i !== a.i && p.next.i !== a.i && p.i !== b.i && p.next.i !== b.i && intersects(p, p.next, a, b)) return true;
      p = p.next;
    } while (p !== a);
    return false;
  }
  function isValidDiagonal(a, b) {
    return a.next.i !== b.i && a.prev.i !== b.i && !intersectsPolygon(a, b) &&
      ((locallyInside(a, b) && locallyInside(b, a) && middleInside(a, b) && (area(a.prev, a, b.prev) || area(a, b.prev, b))) ||
        (equals(a, b) && area(a.prev, a, a.next) > 0 && area(b.prev, b, b.next) > 0));
  }
  function splitPolygon(a, b) {
    const a2 = new Node(a.i, a.x, a.y), b2 = new Node(b.i, b.x, b.y), an = a.next, bp = b.prev;
    a.next = b; b.prev = a;
    a2.next = an; an.prev = a2;
    b2.next = a2; a2.prev = b2;
    bp.next = b2; b2.prev = bp;
    return b2;
  }
  function cureLocalIntersections(start, tris) {
    let p = start;
    do {
      const a = p.prev, b = p.next.next;
      if (!equals(a, b) && intersects(a, p, p.next, b) && locallyInside(a, b) && locallyInside(b, a)) {
        tris.push(a.i, p.i, b.i);
        a.next = b; b.prev = a;
        p = start = b;
      }
      p = p.next;
    } while (p !== start);
    return filterPoints(p);
  }
  function splitEarcut(start, tris) {
    let a = start;
    do {
      let b = a.next.next;
      while (b !== a.prev) {
        if (a.i !== b.i && isValidDiagonal(a, b)) {
          let c = splitPolygon(a, b);
          a = filterPoints(a, a.next); c = filterPoints(c, c.next);
          earcutLinked(a, tris, 0); earcutLinked(c, tris, 0);
          return;
        }
        b = b.next;
      }
      a = a.next;
    } while (a !== start);
  }
  function earcutLinked(ear, tris, pass) {
    if (!ear) return;
    let stop = ear, prev, next;
    while (ear.prev !== ear.next) {
      prev = ear.prev; next = ear.next;
      if (isEar(ear)) {
        tris.push(prev.i, ear.i, next.i);
        next.prev = prev; prev.next = next;
        ear = next.next; stop = next.next;
        continue;
      }
      ear = next;
      if (ear === stop) {
        if (!pass) earcutLinked(filterPoints(ear), tris, 1);
        else if (pass === 1) { ear = cureLocalIntersections(filterPoints(ear), tris); earcutLinked(ear, tris, 2); }
        else if (pass === 2) splitEarcut(ear, tris);
        break;
      }
    }
  }
  function getLeftmost(start) {
    let p = start, leftmost = start;
    do { if (p.x < leftmost.x || (p.x === leftmost.x && p.y < leftmost.y)) leftmost = p; p = p.next; } while (p !== start);
    return leftmost;
  }
  function findHoleBridge(hole, outerNode) {
    let p = outerNode, hx = hole.x, hy = hole.y, qx = -Infinity, m = null;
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
      if (hx >= p.x && p.x >= mx && hx !== p.x && pointInTri(hy < my ? hx : qx, hy, mx, my, hy < my ? qx : hx, hy, p.x, p.y)) {
        const tan = Math.abs(hy - p.y) / (hx - p.x);
        if (locallyInside(p, hole) && (tan < tanMin || (tan === tanMin && (p.x > m.x || (p.x === m.x && sectorContainsSector(m, p)))))) { m = p; tanMin = tan; }
      }
      p = p.next;
    } while (p !== stop);
    return m;
  }
  function sectorContainsSector(m, p) { return area(m.prev, m, p.prev) < 0 && area(p.next, m, m.next) < 0; }
  function eliminateHole(hole, outerNode) {
    const bridge = findHoleBridge(hole, outerNode);
    if (!bridge) return outerNode;
    const bridgeReverse = splitPolygon(bridge, hole);
    filterPoints(bridgeReverse, bridgeReverse.next);
    return filterPoints(bridge, bridge.next);
  }
  function linkedList(pts, clockwise) {
    let last = null;
    const n = pts.length;
    if (clockwise === (G.area(pts) > 0)) for (let i = 0; i < n; i++) last = insertNode(i, pts[i][0], pts[i][1], last);
    else for (let i = n - 1; i >= 0; i--) last = insertNode(i, pts[i][0], pts[i][1], last);
    if (last && equals(last, last.next)) { removeNode(last); last = last.next; }
    return last;
  }

  // 返回 { pts: [[x,y]...], tris: [i0,i1,i2,...] }
  G.triangulate = function (contours) {
    const norm = G.normalize(contours);
    const pts = [], tris = [];
    const groups = norm.outers.slice().sort((a, b) => Math.abs(G.area(b.contour.pts)) - Math.abs(G.area(a.contour.pts)));
    for (const g of groups) {
      const base = pts.length;
      let outer = linkedList(g.contour.pts, true);
      if (!outer) continue;
      const holes = g.holes.map((h) => { const l = linkedList(h.pts, false); return l ? getLeftmost(l) : null; }).filter(Boolean);
      holes.sort((a, b) => a.x - b.x || a.y - b.y);
      for (const h of holes) outer = eliminateHole(h, outer);
      const list = [];
      let p = outer;
      do { list.push(p); p = p.next; } while (p !== outer);
      list.forEach((nd) => { nd.i = base + pts.length; pts.push([nd.x, nd.y]); });
      const t = [];
      earcutLinked(outer, t, 0);
      for (let i = 0; i < t.length; i++) tris.push(t[i]);
    }
    return { pts: pts, tris: tris };
  };

  // 细分：在三角形内部边上插入中点，使边长不超过 maxLen（供顶点变形使用）。每轮每个三角形最多裂一条边，保证协调
  G.refine = function (tri, maxLen) {
    const pts = tri.pts.slice();
    let T = [];
    for (let i = 0; i < tri.tris.length; i += 3) T.push([tri.tris[i], tri.tris[i + 1], tri.tris[i + 2]]);
    const key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
    for (let pass = 0; pass < 60; pass++) {
      const map = new Map();
      for (let ti = 0; ti < T.length; ti++) {
        const t = T[ti];
        for (let e = 0; e < 3; e++) { const k = key(t[e], t[(e + 1) % 3]); const arr = map.get(k); if (arr) arr.push(ti); else map.set(k, [ti]); }
      }
      const edges = [];
      map.forEach((tis, k) => {
        const a = Math.floor(k / 4194304), b = k % 4194304;
        const dx = pts[a][0] - pts[b][0], dy = pts[a][1] - pts[b][1], l2 = dx * dx + dy * dy;
        if (l2 > maxLen * maxLen && tis.length === 2) edges.push({ a: a, b: b, tis: tis, l2: l2 });
      });
      if (!edges.length) break;
      edges.sort((x, y) => y.l2 - x.l2);
      const claimed = new Uint8Array(T.length), mids = new Map();
      for (const e of edges) {
        if (claimed[e.tis[0]] || claimed[e.tis[1]]) continue;
        claimed[e.tis[0]] = claimed[e.tis[1]] = 1;
        const m = pts.length; pts.push([(pts[e.a][0] + pts[e.b][0]) / 2, (pts[e.a][1] + pts[e.b][1]) / 2]);
        mids.set(key(e.a, e.b), m);
      }
      const NT = [];
      for (let ti = 0; ti < T.length; ti++) {
        const t = T[ti];
        if (!claimed[ti]) { NT.push(t); continue; }
        let done = false;
        for (let e = 0; e < 3 && !done; e++) {
          const a = t[e], b = t[(e + 1) % 3], c = t[(e + 2) % 3], m = mids.get(key(a, b));
          if (m !== undefined) { NT.push([a, m, c], [m, b, c]); done = true; }
        }
        if (!done) NT.push(t);
      }
      T = NT;
      if (pts.length > 40000) break;
    }
    const tris = [];
    for (const t of T) tris.push(t[0], t[1], t[2]);
    return { pts: pts, tris: tris };
  };

  // 轮廓按最大边长加密（细分前处理边界）
  G.densify = function (cs, maxLen) {
    return cs.map((c) => {
      if (!c.closed) return c;
      const out = [], n = c.pts.length;
      for (let i = 0; i < n; i++) {
        const a = c.pts[i], b = c.pts[(i + 1) % n];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(d / maxLen));
        for (let j = 0; j < k; j++) out.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
      }
      return { pts: out, closed: true };
    });
  };

  // 线段胶囊四边形（描边渲染用）：返回顶点数据
  G.strokeQuads = function (cs, width, cap) {
    const h = width / 2, out = [];
    for (const c of cs) {
      const pts = c.pts, n = pts.length;
      if (n < 2) continue;
      const segs = c.closed ? n : n - 1;
      const pad = cap === 'butt' ? 0 : h;
      for (let i = 0; i < segs; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
        if (l < 1e-9) continue;
        const ux = dx / l, uy = dy / l;
        out.push({ ax: a[0] - ux * pad, ay: a[1] - uy * pad, bx: b[0] + ux * pad, by: b[1] + uy * pad, h: h });
      }
    }
    return out;
  };
})();
