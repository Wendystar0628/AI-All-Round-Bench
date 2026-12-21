/* 形状图层内容求值：路径 / 矩形 / 椭圆 / 多边形 → 修剪、偏移、重复器、布尔、变换 → 填充与描边 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, G = FM.G, E = FM.E;
  const Shape = FM.Shape = {};

  function rectContours(ctx, layer, it) {
    const s = E.val(ctx, layer, it.size), p = E.val(ctx, layer, it.position);
    return G.flattenPath(M.rectPath(p[0], p[1], s[0], s[1], it.roundness ? E.val(ctx, layer, it.roundness) : 0), 0.5);
  }
  function ellipseContours(ctx, layer, it) {
    const s = E.val(ctx, layer, it.size), p = E.val(ctx, layer, it.position);
    return G.flattenPath(M.ellipsePath(p[0], p[1], s[0], s[1]), 0.5);
  }
  function polyContours(ctx, layer, it) {
    const n = Math.max(3, Math.round(E.val(ctx, layer, it.points))), r = E.val(ctx, layer, it.radius), ir = E.val(ctx, layer, it.innerRadius) / 100;
    const p = E.val(ctx, layer, it.position), rot = E.val(ctx, layer, it.rotation);
    return G.flattenPath(M.starPath(p[0], p[1], r, r * ir, n, rot), 0.5);
  }
  function paintFill(ctx, layer, it, cs, gop) {
    const col = E.val(ctx, layer, it.color).slice(), op = E.val(ctx, layer, it.opacity) / 100 * gop;
    const tri = G.triangulate(cs);
    if (!tri.tris.length) return null;
    const item = { kind: 'fill', pts: tri.pts, tris: tri.tris, color: [col[0], col[1], col[2], (col[3] === undefined ? 1 : col[3]) * op] };
    if (it.gradient && it.gradient !== 'solid') {
      const c2 = E.val(ctx, layer, it.color2).slice();
      item.gradient = it.gradient; item.color2 = [c2[0], c2[1], c2[2], (c2[3] === undefined ? 1 : c2[3]) * op];
      item.ga = E.val(ctx, layer, it.start); item.gb = E.val(ctx, layer, it.end);
    }
    return item;
  }
  function paintStroke(ctx, layer, it, cs, gop) {
    const col = E.val(ctx, layer, it.color).slice(), w = E.val(ctx, layer, it.width), op = E.val(ctx, layer, it.opacity) / 100 * gop;
    const dash = it.dash ? E.val(ctx, layer, it.dash) : 0, gap = it.gap ? E.val(ctx, layer, it.gap) : 0;
    let contours = cs;
    if (dash > 0) { // 虚线：按长度切成小段
      contours = [];
      for (const c of cs) {
        const L = G.length(c);
        if (L < 1e-6) continue;
        for (let d = 0; d < L; d += dash + gap) contours.push(G.trim([c], (d / L) * 100, (Math.min(L, d + dash) / L) * 100, 0, 'simultaneous')[0] || { pts: [], closed: false });
      }
    }
    if (!contours.length) return null;
    return { kind: 'stroke', contours: contours.filter((c) => c.pts.length >= 2), width: w, color: [col[0], col[1], col[2], (col[3] === undefined ? 1 : col[3]) * op], cap: it.cap || 'round' };
  }

  function evalItems(ctx, layer, contents, out, gop) {
    let acc = [];
    for (const it of contents) {
      switch (it.type) {
        case 'rect': acc.push(rectContours(ctx, layer, it)); break;
        case 'ellipse': acc.push(ellipseContours(ctx, layer, it)); break;
        case 'polygon': acc.push(polyContours(ctx, layer, it)); break;
        case 'path': { const p = E.val(ctx, layer, it.path); acc.push(G.flattenPath(p, 0.5)); break; }
        case 'fill': for (const cs of acc) { const f = paintFill(ctx, layer, it, cs, gop); if (f) out.push(f); } acc = []; break;
        case 'stroke': for (const cs of acc) { const s = paintStroke(ctx, layer, it, cs, gop); if (s) out.push(s); } acc = []; break;
        case 'trim': { const s = E.val(ctx, layer, it.start), e = E.val(ctx, layer, it.end), o = E.val(ctx, layer, it.offset); acc = acc.map((cs) => G.trim(cs, s, e, o, it.mode)); break; }
        case 'offset': { const a = E.val(ctx, layer, it.amount); acc = acc.map((cs) => G.offsetContours(cs, a)); break; }
        case 'merge': {
          if (acc.length >= 2) { const b = acc.pop(), a = acc.pop(); acc.push(G.booleanOp(a, b, it.mode)); }
          break;
        }
        case 'repeater': {
          const n = Math.max(1, Math.round(E.val(ctx, layer, it.copies)));
          const pos = E.val(ctx, layer, it.position), rot = E.val(ctx, layer, it.rotation), sc = E.val(ctx, layer, it.scale), an = E.val(ctx, layer, it.anchor);
          const res = [];
          for (let i = 0; i < n; i++) {
            const m = G.affine([pos[0] * i, pos[1] * i], rot * i, [Math.pow(sc[0] / 100, i) * 100, Math.pow(sc[1] / 100, i) * 100], an);
            for (const cs of acc) res.push(G.transformContours(cs, m));
          }
          acc = res;
          break;
        }
        case 'transform': {
          const pos = E.val(ctx, layer, it.position), rot = E.val(ctx, layer, it.rotation), sc = E.val(ctx, layer, it.scale), an = E.val(ctx, layer, it.anchor);
          const m = G.affine(pos, rot, sc, an);
          acc = acc.map((cs) => G.transformContours(cs, m));
          gop *= E.val(ctx, layer, it.opacity) / 100;
          break;
        }
        case 'group': {
          const sub = [];
          evalItems(ctx, layer, it.items || [], sub, gop * E.val(ctx, layer, it.opacity) / 100);
          const pos = E.val(ctx, layer, it.position), rot = E.val(ctx, layer, it.rotation), sc = E.val(ctx, layer, it.scale), an = E.val(ctx, layer, it.anchor);
          const m = G.affine(pos, rot, sc, an);
          for (const s of sub) {
            if (s.kind === 'fill') { s.pts = G.transformContours([{ pts: s.pts, closed: true }], m)[0].pts; if (s.gradient) { s.ga = [m.a * s.ga[0] + m.c * s.ga[1] + m.e, m.b * s.ga[0] + m.d * s.ga[1] + m.f]; s.gb = [m.a * s.gb[0] + m.c * s.gb[1] + m.e, m.b * s.gb[0] + m.d * s.gb[1] + m.f]; } }
            else s.contours = G.transformContours(s.contours, m);
            out.push(s);
          }
          break;
        }
      }
    }
    return out;
  }
  Shape.build = function (ctx, layer) { return evalItems(ctx, layer, layer.contents || [], [], 1); };

  // 蒙版路径
  Shape.maskContours = function (ctx, layer, mk) {
    if (mk.shape === 'rect' && !mk.path.keys.length) { const c = E.val(ctx, layer, mk.center), s = E.val(ctx, layer, mk.size); return G.flattenPath(M.rectPath(c[0], c[1], s[0], s[1], E.val(ctx, layer, mk.roundness) || 0), 0.5); }
    if (mk.shape === 'ellipse' && !mk.path.keys.length) { const c = E.val(ctx, layer, mk.center), s = E.val(ctx, layer, mk.size); return G.flattenPath(M.ellipsePath(c[0], c[1], s[0], s[1]), 0.5); }
    return G.flattenPath(E.val(ctx, layer, mk.path), 0.5);
  };
})();
