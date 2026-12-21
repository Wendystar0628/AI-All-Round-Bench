/* 文字：字形轮廓提取（系统字体栅格化 + 亚像素等值线追踪）、排版、动画器、书写（按笔画） */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, G = FM.G, E = FM.E;
  const T = FM.T = {};

  // 可用字体：全部来自系统字体，字符范围即系统字体覆盖范围
  T.FONTS = [
    { id: 'Microsoft YaHei', name: '微软雅黑', range: '中文、拉丁、数字、常用符号（系统字体）' },
    { id: 'SimHei', name: '黑体', range: '中文、拉丁、数字、常用符号（系统字体）' },
    { id: 'SimSun', name: '宋体', range: '中文、拉丁、数字、常用符号（系统字体）' },
    { id: 'KaiTi', name: '楷体', range: '中文、拉丁、数字、常用符号（系统字体）' },
    { id: 'Arial', name: 'Arial', range: '拉丁、数字、西文符号' },
  ];

  // 笔画数据（单位：em，基线为原点，y 向下）。用于"按笔画书写"；没有数据的字符自动改用轮廓书写
  T.STROKES = {
    '火': [
      { pts: [[0.205, -0.535], [0.305, -0.345]], w: 0.2 },
      { pts: [[0.815, -0.575], [0.675, -0.365]], w: 0.2 },
      { pts: [[0.5, -0.84], [0.485, -0.5], [0.38, -0.2], [0.14, 0.075]], w: 0.24 },
      { pts: [[0.52, -0.42], [0.63, -0.16], [0.87, 0.075]], w: 0.24 },
    ],
  };

  const S = 320, PAD = 48;
  let cv = null, c2d = null;
  const glyphCache = new Map();

  function trace(w, h, get) {
    const v = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : get(x, y));
    const pts = new Map(), segs = [];
    const hk = (x, y) => 'h' + x + ',' + y, vk = (x, y) => 'v' + x + ',' + y;
    const ensure = (k) => {
      if (pts.has(k)) return;
      const n = k.indexOf(','), x = +k.slice(1, n), y = +k.slice(n + 1);
      if (k[0] === 'h') { const a = v(x, y), b = v(x + 1, y), t = (0.5 - a) / ((b - a) || 1e-9); pts.set(k, [x + U.clamp(t, 0, 1), y]); }
      else { const a = v(x, y), b = v(x, y + 1), t = (0.5 - a) / ((b - a) || 1e-9); pts.set(k, [x, y + U.clamp(t, 0, 1)]); }
    };
    const add = (a, b) => { ensure(a); ensure(b); segs.push([a, b]); };
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const tl = v(x, y) > 0.5, tr = v(x + 1, y) > 0.5, br = v(x + 1, y + 1) > 0.5, bl = v(x, y + 1) > 0.5;
      const code = (tl ? 1 : 0) | (tr ? 2 : 0) | (br ? 4 : 0) | (bl ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const top = hk(x, y), right = vk(x + 1, y), bottom = hk(x, y + 1), left = vk(x, y);
      switch (code) {
        case 1: case 14: add(left, top); break;
        case 2: case 13: add(top, right); break;
        case 3: case 12: add(left, right); break;
        case 4: case 11: add(right, bottom); break;
        case 6: case 9: add(top, bottom); break;
        case 7: case 8: add(left, bottom); break;
        case 5: { const c = (v(x, y) + v(x + 1, y) + v(x + 1, y + 1) + v(x, y + 1)) / 4; if (c > 0.5) { add(top, right); add(left, bottom); } else { add(left, top); add(right, bottom); } break; }
        case 10: { const c = (v(x, y) + v(x + 1, y) + v(x + 1, y + 1) + v(x, y + 1)) / 4; if (c > 0.5) { add(left, top); add(right, bottom); } else { add(top, right); add(left, bottom); } break; }
      }
    }
    const adj = new Map();
    segs.forEach((s, i) => { for (const k of s) { if (!adj.has(k)) adj.set(k, []); adj.get(k).push(i); } });
    const used = new Uint8Array(segs.length), loops = [];
    for (let i = 0; i < segs.length; i++) {
      if (used[i]) continue;
      const loop = [segs[i][0]];
      used[i] = 1;
      let cur = segs[i][1], guard = 0;
      while (cur !== loop[0] && guard++ < 200000) {
        loop.push(cur);
        const cand = (adj.get(cur) || []).find((j) => !used[j]);
        if (cand === undefined) break;
        used[cand] = 1;
        cur = segs[cand][0] === cur ? segs[cand][1] : segs[cand][0];
      }
      if (loop.length >= 6) loops.push(loop.map((k) => pts.get(k)));
    }
    return loops;
  }

  T.glyph = function (ch, font, weight) {
    const key = ch + '|' + font + '|' + weight;
    let g = glyphCache.get(key);
    if (g) return g;
    if (!cv) { cv = document.createElement('canvas'); cv.width = S + PAD * 2; cv.height = S + PAD * 2; c2d = cv.getContext('2d', { willReadFrequently: true }); }
    const W = cv.width, H = cv.height;
    c2d.fillStyle = '#000'; c2d.fillRect(0, 0, W, H);
    c2d.fillStyle = '#fff';
    c2d.font = (weight >= 600 ? 'bold ' : '') + S + 'px "' + font + '", "Microsoft YaHei", "SimHei", sans-serif';
    c2d.textBaseline = 'alphabetic';
    const m = c2d.measureText(ch);
    const asc = (m.fontBoundingBoxAscent || m.actualBoundingBoxAscent || S * 0.88) / S;
    c2d.fillText(ch, PAD, PAD + asc * S);
    const img = c2d.getImageData(0, 0, W, H).data;
    const loops = trace(W, H, (x, y) => img[(y * W + x) * 4] / 255);
    const contours = [];
    for (const lp of loops) {
      const simp = G.simplify(lp, 0.32, true);
      const pts = simp.map((p) => [(p[0] - PAD) / S, (p[1] - PAD - asc * S) / S]);
      if (pts.length >= 3 && Math.abs(G.area(pts)) * S * S > 3) contours.push({ pts: pts, closed: true });
    }
    const cs = G.normalizeContours(contours);
    const bb = G.bbox(cs.contours);
    g = {
      ch: ch, contours: cs.contours, advance: m.width / S, bbox: bb,
      strokes: T.STROKES[ch] || null, empty: cs.contours.length === 0,
    };
    glyphCache.set(key, g);
    return g;
  };
  T.clearCache = () => glyphCache.clear();
  T.glyphContours = function (ch, font, weight, size) {
    const g = T.glyph(ch, font, weight);
    return g.contours.map((c) => ({ pts: c.pts.map((p) => [p[0] * size, p[1] * size]), closed: true }));
  };

  // 排版：返回每个字符的位置（以字块包围盒中心为原点）
  T.layout = function (ctx, layer) {
    const tx = layer.text;
    const size = E.val(ctx, layer, tx.size), leading = E.val(ctx, layer, tx.leading), tracking = E.val(ctx, layer, tx.tracking);
    const lines = String(tx.content === undefined ? '' : tx.content).split('\n');
    const chars = [];
    lines.forEach((line, li) => {
      const items = []; let x = 0;
      for (const ch of line) {
        const g = T.glyph(ch, tx.font, tx.weight);
        items.push({ ch: ch, g: g, x: x });
        x += g.advance * size + tracking;
      }
      const width = x - tracking;
      const ox = tx.align === 'center' ? -width / 2 : tx.align === 'right' ? -width : 0;
      items.forEach((it) => chars.push({ ch: it.ch, glyph: it.g, x: it.x + ox, y: li * leading * size, line: li, size: size }));
    });
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of chars) {
      const b = c.glyph.bbox;
      if (c.glyph.empty) continue;
      x0 = Math.min(x0, c.x + b.x0 * size); x1 = Math.max(x1, c.x + b.x1 * size);
      y0 = Math.min(y0, c.y + b.y0 * size); y1 = Math.max(y1, c.y + b.y1 * size);
    }
    if (!isFinite(x0)) { x0 = y0 = x1 = y1 = 0; }
    const ox = -(x0 + x1) / 2, oy = -(y0 + y1) / 2;
    let word = 0, inWord = false;
    chars.forEach((c, i) => {
      c.x += ox; c.y += oy; c.index = i;
      const b = c.glyph.bbox;
      c.cx = c.x + ((b.x0 + b.x1) / 2) * size; c.cy = c.y + ((b.y0 + b.y1) / 2) * size;
      c.bx = c.x + b.x0 * size; c.by = c.y + b.y0 * size; c.bw = (b.x1 - b.x0) * size; c.bh = (b.y1 - b.y0) * size;
      if (c.ch === ' ' || c.ch === '　') { inWord = false; } else if (!inWord) { inWord = true; word++; }
      c.word = inWord ? word - 1 : -1;
    });
    return { chars: chars, size: size, lines: lines.length, bbox: { x0: x0 + ox, y0: y0 + oy, x1: x1 + ox, y1: y1 + oy } };
  };

  // 动画器选择量
  function selectorAmount(sel, unitIdx, unitCount, ctx, layer) {
    if (unitCount <= 0) return 0;
    const start = E.val(ctx, layer, sel.start), end = E.val(ctx, layer, sel.end), offset = E.val(ctx, layer, sel.offset), soft = Math.max(0, E.val(ctx, layer, sel.softness));
    const lo = Math.min(start, end) / 100, hi = Math.max(start, end) / 100, s = soft / 100;
    const p = (unitIdx + 0.5) / unitCount + offset / 100;
    const w = Math.max(1e-6, hi - lo);
    const edge = Math.min(s, w);
    const a = (p - (lo - edge / 2)) / (w + edge);
    return U.smoothstep(0, 1, a);
  }

  // 生成绘制项：[{kind:'fill', pts, tris, color} | {kind:'stroke', contours, width, color}]，坐标为图层局部坐标
  T.buildDraw = function (ctx, layer) {
    const lay = T.layout(ctx, layer);
    const tx = layer.text;
    const fill = E.val(ctx, layer, tx.fill).slice(), sw = E.val(ctx, layer, tx.strokeWidth), sc = E.val(ctx, layer, tx.strokeColor).slice();
    const anims = (layer.animators || []).filter((a) => a.enabled !== false);
    const units = { char: lay.chars.length, word: Math.max(1, lay.chars.reduce((m, c) => Math.max(m, c.word + 1), 0)), line: lay.lines, stroke: 0 };
    lay.chars.forEach((c) => { c.strokeCount = c.glyph.strokes ? c.glyph.strokes.length : c.glyph.contours.length; units.stroke += c.strokeCount; });
    const items = [];
    let strokeUnit = 0;
    const write = layer.writeOn && layer.writeOn.enabled ? U.clamp(E.val(ctx, layer, layer.writeOn.progress), 0, 1) : 1;
    const writeMode = layer.writeOn && layer.writeOn.mode === 'outline' ? 'outline' : 'stroke';
    const brushes = [];
    let totalStrokes = 0;
    lay.chars.forEach((c) => { totalStrokes += c.strokeCount; });
    for (const c of lay.chars) {
      if (c.glyph.empty) continue;
      let dx = 0, dy = 0, dz = 0, rot = 0, sx = 1, sy = 1, op = 1;
      for (const an of anims) {
        const sel = an.selector;
        const mode = sel.mode || 'char';
        let ui, uc;
        if (mode === 'char') { ui = c.index; uc = units.char; }
        else if (mode === 'word') { ui = Math.max(0, c.word); uc = units.word; }
        else if (mode === 'line') { ui = c.line; uc = units.line; }
        else { ui = strokeUnit; uc = units.stroke; }
        const amt = selectorAmount(sel, ui, uc, ctx, layer);
        const P = an.props;
        const p = E.val(ctx, layer, P.position), r = E.val(ctx, layer, P.rotation), s = E.val(ctx, layer, P.scale), o = E.val(ctx, layer, P.opacity);
        dx += p[0] * amt; dy += p[1] * amt; dz += (p[2] || 0) * amt; rot += r * amt;
        sx *= 1 + ((s[0] - 100) / 100) * amt; sy *= 1 + ((s[1] - 100) / 100) * amt;
        op *= 1 + ((o - 100) / 100) * amt;
      }
      const mat = G.affine([c.cx + dx, c.cy + dy], rot, [sx * 100, sy * 100], [c.cx, c.cy]);
      const contours = G.transformContours(c.glyph.contours.map((k) => ({ pts: k.pts.map((p) => [p[0] * c.size + c.x, p[1] * c.size + c.y]), closed: true })), mat);
      const base = c.glyph.contours.map((k) => ({ pts: k.pts.map((p) => [p[0] * c.size + c.x, p[1] * c.size + c.y]), closed: true }));
      const z = dz;
      if (write >= 1) {
        const tri = G.triangulate(contours);
        if (tri.tris.length) items.push({ kind: 'fill', pts: tri.pts, tris: tri.tris, color: [fill[0], fill[1], fill[2], fill[3] * op], z: z });
        if (sw > 0) items.push({ kind: 'stroke', contours: contours, width: sw, color: [sc[0], sc[1], sc[2], sc[3] * op], cap: 'round', z: z });
      } else if (writeMode === 'stroke' && c.glyph.strokes) {
        const tri = G.triangulate(contours);
        if (tri.tris.length) items.push({ kind: 'fill', pts: tri.pts, tris: tri.tris, color: [fill[0], fill[1], fill[2], fill[3] * op], z: z });
        if (sw > 0) items.push({ kind: 'stroke', contours: contours, width: sw, color: [sc[0], sc[1], sc[2], sc[3] * op], cap: 'round', z: z });
        c.glyph.strokes.forEach((st, k) => {
          const q = U.clamp(write * totalStrokes - (strokeUnit + k), 0, 1);
          if (q <= 0) return;
          const line = G.transformContours([{ pts: st.pts.map((p) => [p[0] * c.size + c.x, p[1] * c.size + c.y]), closed: false }], mat)[0];
          const L = G.length(line);
          const tr = G.trim([line], 0, q * 100, 0, 'simultaneous')[0];
          if (tr) {
            brushes.push({ contour: tr, width: st.w * c.size * Math.max(sx, sy) });
            const tip = G.pointAt(line, q * L).p;
            brushes.push({ tip: tip, r: st.w * c.size * 0.42 });
          }
        });
      } else {
        // 轮廓书写：逐个轮廓描边，闭合后填充
        const n = contours.length;
        contours.forEach((k, ci) => {
          const q = U.clamp(write * n - ci, 0, 1);
          if (q <= 0) return;
          const fa = U.smoothstep(0.82, 1, q);
          if (fa > 0) {
            const tri = G.triangulate([k]);
            if (tri.tris.length) items.push({ kind: 'fill', pts: tri.pts, tris: tri.tris, color: [fill[0], fill[1], fill[2], fill[3] * op * fa], z: z });
          }
          if (q < 1) {
            const tr = G.trim([k], 0, q * 100, 0, 'simultaneous')[0];
            if (tr) items.push({ kind: 'stroke', contours: [tr], width: Math.max(2, c.size * 0.035), color: [fill[0], fill[1], fill[2], fill[3] * op], cap: 'round', z: z });
          }
        });
      }
      strokeUnit += c.strokeCount;
    }
    return { items: items, brushes: brushes, layout: lay, write: write, writeMode: writeMode };
  };

  // 文字 → 轮廓（供节点"文字"与"创建形状"使用），返回以字块中心为原点的轮廓
  T.textContours = function (ctx, tx) {
    const fake = { text: tx };
    const lay = T.layout(ctx, fake);
    const cs = [];
    for (const c of lay.chars) {
      if (c.glyph.empty) continue;
      for (const k of c.glyph.contours) cs.push({ pts: k.pts.map((p) => [p[0] * c.size + c.x, p[1] * c.size + c.y]), closed: true });
    }
    return cs;
  };
})();
