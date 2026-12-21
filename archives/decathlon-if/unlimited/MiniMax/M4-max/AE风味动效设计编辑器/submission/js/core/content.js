/* 内容求值：形状图层、文字、蒙版路径、三维几何（挤出/变形）、空间场 */
(function () {
  'use strict';
  const AE = window.AE, U = AE.U, P = AE.Path, G = AE.Geom, F = AE.Font, M = AE.Model;
  const C = (AE.Content = {});
  let stamp = -1;
  const cache = new Map();
  const ensure = () => { if (stamp !== M.stamp()) { cache.clear(); stamp = M.stamp(); } };
  const cached = (key, fn) => { ensure(); let v = cache.get(key); if (v === undefined) { v = fn(); cache.set(key, v); } return v; };
  const v = M.v, tq = (t) => Math.round(t * 1e5);
  C.clearCache = () => { cache.clear(); stamp = -1; };

  /* ================= 文字 ================= */
  function selectorAmount(a, i, n) {
    const pos = n > 0 ? ((i + 0.5) / n) * 100 : 0;
    let p = pos - v(a, 'offset', 0);
    p = ((p % 100) + 100) % 100;
    let lo = v(a, 'start', 0), hi = v(a, 'end', 100);
    if (lo > hi) { const k = lo; lo = hi; hi = k; }
    const soft = Math.max(0, v(a, 'softness', 0)), span = Math.max(1e-6, hi - lo);
    let x;
    if (a.shape === 'ramp') x = U.clamp((p - lo) / span, 0, 1);
    else if (a.shape === 'rampDown') x = 1 - U.clamp((p - lo) / span, 0, 1);
    else if (a.shape === 'triangle') { const u = U.clamp((p - lo) / span, 0, 1); x = u < 0.5 ? u * 2 : 2 - u * 2; }
    else x = U.clamp((p - lo) / Math.max(soft, 1e-6), 0, 1) * U.clamp((hi - p) / Math.max(soft, 1e-6), 0, 1);
    if (a.ease === 'easeIn') x = x * x;
    else if (a.ease === 'easeOut') x = 1 - (1 - x) * (1 - x);
    else if (a.ease === 'easeInOut') x = x * x * (3 - 2 * x);
    return x;
  }
  // 文字排版 + 动画器：返回逐字信息（含 2D 仿射矩阵与不透明度）
  C.textChars = (L, t) => cached(L.id + '|tc|' + tq(t), () => {
    const tx = L.text;
    const lay = F.layout(tx.value, { size: v(L, 'text.fontSize', t), leading: v(L, 'text.leading', t), tracking: v(L, 'text.tracking', t), align: tx.align, valign: tx.valign });
    const nWords = lay.chars.length ? lay.chars[lay.chars.length - 1].word + 1 : 0, nLines = lay.lines.length, nChars = lay.chars.length;
    const anims = (tx.animators || []).map((a, ai) => ({
      unit: a.unit, n: a.unit === 'word' ? nWords : a.unit === 'line' ? nLines : nChars,
      amount: (c) => selectorAmount(a, a.unit === 'word' ? c.word : a.unit === 'line' ? c.line : c.idx, a.unit === 'word' ? nWords : a.unit === 'line' ? nLines : nChars),
      pos: v(L, 'text.animators.' + ai + '.position', t), rot: v(L, 'text.animators.' + ai + '.rotation', t), sc: v(L, 'text.animators.' + ai + '.scale', t), op: v(L, 'text.animators.' + ai + '.opacity', t),
    }));
    const out = [];
    for (const c of lay.chars) {
      let px = 0, py = 0, rot = 0, sx = 1, sy = 1, op = 1;
      for (const a of anims) {
        const k = a.amount(c);
        if (k === 0) continue;
        px += a.pos[0] * k; py += a.pos[1] * k; rot += a.rot * k;
        sx *= 1 + (a.sc[0] / 100 - 1) * k; sy *= 1 + (a.sc[1] / 100 - 1) * k;
        op *= 1 - k + k * (a.op / 100);
      }
      const cs = Math.cos(rot * U.DEG), sn = Math.sin(rot * U.DEG);
      // 以字符自身中心为基准：T(中心+位移)·R·S·T(-中心)
      const a = cs * sx, b = sn * sx, cc = -sn * sy, d = cs * sy;
      const cx = c.x + c.cx, cy = c.y + c.cy;
      const m = [a, b, cc, d, cx + px - (a * c.cx + cc * c.cy), cy + py - (b * c.cx + d * c.cy)];
      out.push({ ch: c.ch, idx: c.idx, line: c.line, word: c.word, x: c.x, y: c.y, adv: c.adv, cx: c.cx, cy: c.cy, w: c.w, h: c.h, cnts: c.cnts, raw: c.raw || c.cnts, matrix: m, opacity: op, missing: c.missing });
    }
    out.layout = lay;
    return out;
  });
  C.textDraws = (L, t) => cached(L.id + '|td|' + tq(t), () => {
    const tx = L.text, chars = C.textChars(L, t), draws = [];
    const fill = v(L, 'text.fill', t), fo = v(L, 'text.fillOpacity', t);
    const stroke = tx.stroke && tx.stroke.enabled ? { color: v(L, 'text.stroke.color', t), opacity: v(L, 'text.stroke.opacity', t), width: v(L, 'text.stroke.width', t), cap: 'round', join: 'round' } : null;
    for (const c of chars) {
      if (!c.cnts.length || c.opacity <= 0.001) continue;
      draws.push({ cnts: c.cnts.map((q) => P.cntTransform(q, c.matrix)), fill: { color: fill, opacity: fo * c.opacity, rule: 'nonzero' }, stroke: stroke ? { color: stroke.color, opacity: stroke.opacity * c.opacity, width: stroke.width, cap: stroke.cap, join: stroke.join } : null, char: c.idx });
    }
    return draws;
  });

  /* ================= 形状 ================= */
  const centroid = (c) => { const p = c.pts, n = p.length / 2; let x = 0, y = 0; for (let i = 0; i < n; i++) { x += p[i * 2]; y += p[i * 2 + 1]; } return [x / n, y / n]; };
  // 轮廓按近似笔顺排序：外轮廓从左到右、从上到下，孔洞紧随其外轮廓
  C.orderContours = (cnts) => {
    const info = P.nesting(cnts), cent = cnts.map(centroid), outers = [];
    cnts.forEach((c, i) => { if (info[i].depth % 2 === 0) outers.push(i); });
    outers.sort((a, b) => cent[a][0] + cent[a][1] * 0.35 - (cent[b][0] + cent[b][1] * 0.35));
    const res = [];
    for (const o of outers) {
      res.push(cnts[o]);
      const holes = [];
      cnts.forEach((c, i) => { if (info[i].depth % 2 === 1 && info[i].parent === o) holes.push(i); });
      holes.sort((a, b) => cent[a][0] - cent[b][0]);
      for (const h of holes) res.push(cnts[h]);
    }
    return res;
  };
  function itemPaths(L, it, t) {
    if (it.type === 'rect') {
      const c = v(L, 'shape.contents.' + idxOf(L, it) + '.center', t), s = v(L, 'shape.contents.' + idxOf(L, it) + '.size', t), r = v(L, 'shape.contents.' + idxOf(L, it) + '.round', t);
      return P.flattenAll(P.rect(c[0], c[1], Math.abs(s[0]), Math.abs(s[1]), r), 0.2);
    }
    if (it.type === 'ellipse') {
      const c = v(L, 'shape.contents.' + idxOf(L, it) + '.center', t), s = v(L, 'shape.contents.' + idxOf(L, it) + '.size', t);
      return P.flattenAll(P.ellipse(c[0], c[1], Math.abs(s[0]), Math.abs(s[1])), 0.2);
    }
    if (it.type === 'bezier') return P.flattenAll(v(L, 'shape.contents.' + idxOf(L, it) + '.path', t), 0.2);
    if (it.type === 'textOutline') {
      let chars;
      const src = it.layerId ? M.findLayer(M.compOf(L), it.layerId) : null;
      if (src && src.type === 'text') chars = C.textChars(src, t);
      else { const lay = F.layout(it.text, { size: v(L, 'shape.contents.' + idxOf(L, it) + '.fontSize', t), align: it.align || 'center', valign: 'middle' }); chars = lay.chars.map((c) => ({ cnts: c.raw || c.cnts, matrix: [1, 0, 0, 1, c.x, c.y], opacity: 1 })); }
      const out = [];
      for (const c of chars) {
        // 原始字形轮廓（每个笔画部件一条），按近似笔顺排序
        const list = C.orderContours(c.raw || c.cnts).map((q) => P.cntTransform(q, c.matrix));
        for (const q of list) out.push(q);
      }
      return out;
    }
    return [];
  }
  const idxOf = (L, it) => L.shape.contents.indexOf(it);
  const pth = (L, it, key, t) => 'shape.contents.' + idxOf(L, it) + '.' + key;
  const styleOf = (L, it, t) => {
    if (it.kind === 'fill') return { color: v(L, pth(L, it, 'color', t), t), opacity: v(L, pth(L, it, 'opacity', t), t), rule: it.rule || 'nonzero' };
    return { color: v(L, pth(L, it, 'color', t), t), opacity: v(L, pth(L, it, 'opacity', t), t), width: v(L, pth(L, it, 'width', t), t), cap: it.cap, join: it.join };
  };
  const applyTrim = (L, it, paths, t) => {
    const n = paths.length, st = v(L, pth(L, it, 'stagger', t), t) / 100, off = v(L, pth(L, it, 'offset', t), t) / 100;
    const s0 = v(L, pth(L, it, 'start', t), t) / 100, e0 = v(L, pth(L, it, 'end', t), t) / 100;
    const k = 1 + (n - 1) * st, out = [];
    for (let i = 0; i < n; i++) {
      const s = U.clamp(s0 * k - i * st, 0, 1), e = U.clamp(e0 * k - i * st, 0, 1);
      if (e - s <= 1e-6 && !(s === 0 && e === 0)) { if (e <= s) continue; }
      const c = P.cntTrim(paths[i], s + off, e + off);
      if (c.pts.length >= 4) out.push(c);
    }
    return out;
  };
  const repTransform = (L, it, t) => {
    const a = v(L, pth(L, it, 'anchor', t), t), pos = v(L, pth(L, it, 'position', t), t), sc = v(L, pth(L, it, 'scale', t), t), r = v(L, pth(L, it, 'rotation', t), t) * U.DEG;
    const cs = Math.cos(r), sn = Math.sin(r), sx = sc[0] / 100, sy = sc[1] / 100;
    const m = [cs * sx, sn * sx, -sn * sy, cs * sy, pos[0], pos[1]];
    m[4] -= m[0] * a[0] + m[2] * a[1]; m[5] -= m[1] * a[0] + m[3] * a[1];
    return m;
  };
  // 形状图层求值：自上而下扫描内容项。路径累积成段，遇到填充/描边成段出图；
  // 布尔/修剪/变换作用于当前段的路径（若当前段为空则作用于上一段绘制）。
  C.shapeDraws = (L, t) => cached(L.id + '|sd|' + tq(t), () => {
    const items = L.shape.contents, draws = [];
    let cur = { paths: [], fill: null, stroke: null };
    const flush = () => {
      if (cur.paths.length && (cur.fill || cur.stroke)) draws.push({ cnts: cur.paths, fill: cur.fill ? styleOf(L, cur.fill, t) : null, stroke: cur.stroke ? styleOf(L, cur.stroke, t) : null });
      cur = { paths: [], fill: null, stroke: null };
    };
    for (const it of items) {
      const k = it.kind;
      if (k === 'path') {
        if (cur.paths.length && (cur.fill || cur.stroke)) flush();
        const ps = itemPaths(L, it, t);
        for (const q of ps) cur.paths.push(q);
      } else if (k === 'fill' || k === 'stroke') {
        if (!cur.paths.length && !cur.fill && !cur.stroke && draws.length) {
          const last = draws[draws.length - 1];
          if (k === 'fill' && !last.fill) last.fill = styleOf(L, it, t);
          if (k === 'stroke' && !last.stroke) last.stroke = styleOf(L, it, t);
        } else if (k === 'fill') cur.fill = it;
        else cur.stroke = it;
      } else if (k === 'boolean') {
        if (cur.paths.length >= 2) {
          let acc = [cur.paths[0]];
          for (let i = 1; i < cur.paths.length; i++) acc = P.boolean(acc, [cur.paths[i]], it.op);
          cur.paths = acc;
        }
      } else if (k === 'trim') {
        if (cur.paths.length) cur.paths = applyTrim(L, it, cur.paths, t);
        else if (draws.length) draws[draws.length - 1].cnts = applyTrim(L, it, draws[draws.length - 1].cnts, t);
      } else if (k === 'transform') {
        const m = repTransform(L, it, t);
        if (cur.paths.length) cur.paths = cur.paths.map((c) => P.cntTransform(c, m));
        else if (draws.length) draws[draws.length - 1].cnts = draws[draws.length - 1].cnts.map((c) => P.cntTransform(c, m));
      } else if (k === 'repeater') {
        const n = Math.max(0, Math.min(64, Math.round(v(L, pth(L, it, 'copies', t), t)))), m = repTransform(L, it, t);
        const rep = (list) => {
          const out = [];
          let acc = [1, 0, 0, 1, 0, 0];
          for (let i = 0; i < n; i++) { for (const c of list) out.push(P.cntTransform(c, acc)); acc = U.m4.mul2D(m, acc); }
          return out;
        };
        if (cur.paths.length) cur.paths = rep(cur.paths);
        else if (draws.length) draws[draws.length - 1].cnts = rep(draws[draws.length - 1].cnts);
      }
    }
    flush();
    return draws;
  });
  // 填充轮廓（按填充规则实体化）
  C.solidOf = (cnts, rule) => (rule === 'evenodd' ? P.normalizeSolid(cnts.filter((c) => P.cntN(c) >= 3)) : P.solidify(cnts, 'nonzero'));
  C.maskCnts = (L, mk, t) => {
    const i = L.masks.indexOf(mk);
    if (mk.shape === 'path') return P.flattenAll(v(L, 'masks.' + i + '.path', t), 0.25);
    const c = v(L, 'masks.' + i + '.center', t), s = v(L, 'masks.' + i + '.size', t);
    if (mk.shape === 'ellipse') return P.flattenAll(P.ellipse(c[0], c[1], Math.abs(s[0]), Math.abs(s[1])), 0.25);
    return P.flattenAll(P.rect(c[0], c[1], Math.abs(s[0]), Math.abs(s[1]), v(L, 'masks.' + i + '.round', t)), 0.25);
  };

  /* ================= 空间场 ================= */
  // 场值（世界坐标位移，单位与 strength 相同）
  // pt：参数取样时刻（缺省同 t）；噪声随 t 连续演化
  C.fieldValue = (f, x, y, z, t, out, pt) => {
    if (pt === undefined) pt = t;
    const c = v(f, 'position', pt), R = Math.max(1e-6, v(f, 'radius', pt)), str = v(f, 'strength', pt), fo = Math.max(0.1, v(f, 'falloff', pt));
    const dx = x - c[0], dy = y - c[1], dz = z - c[2], d = Math.hypot(dx, dy, dz);
    let k = d < R ? Math.pow(1 - (d / R) * (d / R), fo) : 0;
    out[0] = out[1] = out[2] = 0;
    if (k <= 0 || str === 0) return out;
    if (f.type === 'falloff') {
      const dir = v(f, 'direction', pt), dl = Math.hypot(dir[0], dir[1], dir[2]);
      if (dl > 1e-6) { out[0] = (dir[0] / dl) * str * k; out[1] = (dir[1] / dl) * str * k; out[2] = (dir[2] / dl) * str * k; }
      else if (d > 1e-6) { out[0] = (dx / d) * str * k; out[1] = (dy / d) * str * k; out[2] = (dz / d) * str * k; }
    } else if (f.type === 'noise') {
      const s = Math.max(1e-6, v(f, 'noiseScale', pt)), sp = v(f, 'noiseSpeed', pt) * t, sd = f.seed | 0;
      out[0] = U.noise3(x * s, y * s, z * s + sp, sd) * str * k;
      out[1] = U.noise3(x * s + 31.4, y * s + 17.1, z * s - sp, sd + 11) * str * k;
      out[2] = U.noise3(x * s - 12.7, y * s + 45.9, z * s + sp * 0.7, sd + 23) * str * k;
    } else if (f.type === 'vortex') {
      const a = v(f, 'axis', pt), al = Math.hypot(a[0], a[1], a[2]) || 1, ax = a[0] / al, ay = a[1] / al, az = a[2] / al;
      let tx = ay * dz - az * dy, ty = az * dx - ax * dz, tz = ax * dy - ay * dx;
      const tl = Math.hypot(tx, ty, tz);
      if (tl > 1e-6) { out[0] = (tx / tl) * str * k; out[1] = (ty / tl) * str * k; out[2] = (tz / tl) * str * k; }
    }
    return out;
  };
  C.fieldById = (id) => (M.project().fields || []).find((f) => f.id === id) || null;

  /* ================= 三维几何 ================= */
  // 源轮廓组（每个组 = 一组闭合轮廓 → 一个实体）
  // 轮廓内容哈希：相同内容的轮廓组得到相同 id（用于与时间无关的网格缓存）
  function hashCnts(cnts) {
    let h = 2166136261;
    for (const c of cnts) { const p = c.pts; h = Math.imul(h ^ p.length, 16777619); for (let i = 0; i < p.length; i += 3) h = Math.imul(h ^ Math.round(p[i] * 64), 16777619); }
    return h >>> 0;
  }
  const tagSets = (sets) => { for (const s of sets) s._id = hashCnts(s.cnts) + (s.col ? Math.round(s.col[3] * 1000) * 7919 : 0); return sets; };
  const isStatic = (pr) => pr && !pr.keys && !pr.exprOn;
  function textSets(src, t) {
    const tx = src.text;
    let stat = isStatic(tx.fontSize) && isStatic(tx.leading) && isStatic(tx.tracking);
    for (const a of tx.animators || []) if (!(isStatic(a.start) && isStatic(a.end) && isStatic(a.offset) && isStatic(a.softness) && isStatic(a.position) && isStatic(a.rotation) && isStatic(a.scale) && isStatic(a.opacity))) stat = false;
    const key = src.id + '|sets|' + (stat ? 's' : tq(t));
    return cached(key, () => tagSets(C.textChars(src, t).filter((c) => c.cnts.length && c.opacity > 0.001).map((c) => ({ cnts: c.cnts.map((q) => P.cntTransform(q, c.matrix)), col: c.opacity < 0.999 ? [1, 1, 1, c.opacity] : null }))));
  }
  function sourceSets(L, t) {
    const g = L.geo, src = g.source;
    if (src.type === 'text') { const s = src.layerId ? M.findLayer(M.compOf(L), src.layerId) : null; if (!s || s.type !== 'text') return []; return textSets(s, t); }
    if (src.type === 'shape') {
      const s = src.layerId ? M.findLayer(M.compOf(L), src.layerId) : null;
      if (!s || s.type !== 'shape') return [];
      return cached(s.id + '|sets|' + tq(t), () => tagSets(C.shapeDraws(s, t).filter((d) => d.fill && d.fill.opacity > 0.001).map((d) => ({ cnts: d.cnts, col: d.fill.opacity < 99.9 ? [1, 1, 1, d.fill.opacity / 100] : null }))));
    }
    if (src.type === 'path') return cached(L.id + '|psets|' + tq(t), () => tagSets([{ cnts: P.flattenAll(v(L, 'geo.source.path', t), 0.25), col: null }]));
    return [];
  }
  function restMesh(L, t) {
    const g = L.geo, src = g.source;
    const depth = v(L, 'geo.extrude.depth', t), bevel = v(L, 'geo.extrude.bevel', t);
    const sub = v(L, 'geo.subdivide', t);
    const deformOn = g.deform.pins.length > 0 || g.deform.stack.some((d) => d.enabled);
    let key;
    if (src.type === 'primitive') key = L.id + '|prim|' + src.kind + '|' + JSON.stringify([v(L, 'geo.source.size', t), v(L, 'geo.source.radius', t), v(L, 'geo.source.radius2', t)]);
    else if (src.type === 'nodes') key = null;
    else {
      const sets = sourceSets(L, t);
      key = L.id + '|rest|' + sets.map((q) => q._id).join('.') + '|' + depth.toFixed(3) + '|' + bevel.toFixed(3) + '|' + sub.toFixed(2);
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      // 限制缓存规模：同一图层的旧网格先淘汰
      let n = 0;
      for (const k of cache.keys()) if (k.startsWith(L.id + '|rest|') && ++n > 20) cache.delete(k);
      return cached(key, () => {
        const parts = [];
        for (const set of sets) {
          const m = G.extrudeSet(set, { depth, bevel, bevelSegs: g.extrude.bevelSegs, depthSegs: g.extrude.depthSegs, quality: deformOn });
          if (m && m.ni) parts.push(m);
        }
        if (!parts.length) return null;
        const mesh = G.merge(parts);
        if (sub > 0 && deformOn) G.subdivide(mesh, sub);
        G.computeNormals(mesh, 40, true);
        return mesh;
      });
    }
    if (src.type === 'primitive') return cached(key, () => {
      const size = v(L, 'geo.source.size', t), r = v(L, 'geo.source.radius', t), r2 = v(L, 'geo.source.radius2', t);
      let m;
      if (src.kind === 'box') m = G.box(size[0], size[1], size[2]);
      else if (src.kind === 'sphere') m = G.sphere(r, 32);
      else if (src.kind === 'cylinder') m = G.cylinder(r, size[1], 32, r2);
      else if (src.kind === 'plane') m = G.plane(size[0], size[1], Math.max(1, Math.round(size[0] / 60)), Math.max(1, Math.round(size[1] / 60)));
      else m = G.torus(r, r2, 40, 14);
      if (sub > 0 && deformOn) G.subdivide(m, sub);
      G.computeNormals(m, 40, true);
      return m;
    });
    return null;
  }
  const tmp3 = [0, 0, 0];
  // 变形参数的签名：签名相同则网格相同（静止的图钉/变形不必逐帧重算）
  function deformSig(L, t) {
    const g = L.geo, parts = [];
    g.deform.pins.forEach((pin, i) => { const b = 'geo.deform.pins.' + i + '.'; parts.push(v(L, b + 'position', t).join(','), v(L, b + 'rotation', t).join(','), v(L, b + 'scale', t).join(','), v(L, b + 'radius', t)); });
    g.deform.stack.forEach((d, i) => {
      if (!d.enabled) return;
      const b = 'geo.deform.stack.' + i + '.';
      if (d.type === 'bend' || d.type === 'twist') parts.push(d.type, v(L, b + 'angle', t));
      else if (d.type === 'noise') parts.push('n', v(L, b + 'scale', t), v(L, b + 'strength', t), v(L, b + 'speed', t) * t, d.seed);
      else if (d.type === 'field') {
        const f = C.fieldById(d.fieldId);
        parts.push('f', v(L, b + 'strength', t));
        if (f) parts.push(v(f, 'position', t).join(','), v(f, 'radius', t), v(f, 'strength', t), v(f, 'falloff', t), v(f, 'direction', t).join(','), v(f, 'noiseScale', t), v(f, 'noiseSpeed', t) * t);
      }
    });
    return parts.join('|');
  }
  const baseMeshes = new WeakMap();
  // 图层局部空间的最终网格（已应用图钉/弯曲/扭转/场变形，法线已更新）
  C.geoMesh = (L, t) => cached(L.id + '|gm|' + (L.geo.deform.pins.length || L.geo.deform.stack.some((d) => d.enabled) ? deformSig(L, t) : 'static'), () => {
    const g = L.geo;
    let mesh = null;
    if (g.source.type === 'nodes') {
      if (!AE.Nodes) return null;
      const gs = AE.Nodes.evalLayer(L, t);
      const radius = v(L, 'geo.tubeRadius', t);
      // 节点求值结果（几何集合）自带缓存：同一份结果只做一次网格化与法线拆分，变形时只克隆
      let base = baseMeshes.get(gs);
      if (!base || base._radius !== radius) {
        base = AE.Nodes.toMesh(gs, radius);
        if (!base || !base.ni) return null;
        G.computeNormals(base, 40, true);
        base._radius = radius;
        baseMeshes.set(gs, base);
      }
      mesh = base;
    } else mesh = restMesh(L, t);
    if (!mesh) return null;
    const deformOn = g.deform.pins.length > 0 || g.deform.stack.some((d) => d.enabled);
    if (!deformOn) return mesh;
    const m = G.clone(mesh);
    if (g.deform.pins.length) {
      const pins = g.deform.pins.map((pin, i) => ({
        rest: pin.rest, pos: v(L, 'geo.deform.pins.' + i + '.position', t), rot: v(L, 'geo.deform.pins.' + i + '.rotation', t),
        scale: v(L, 'geo.deform.pins.' + i + '.scale', t).map((s) => s / 100), radius: v(L, 'geo.deform.pins.' + i + '.radius', t),
      }));
      G.deformPins(m, pins);
    }
    let world = null, inv = null;
    for (let i = 0; i < g.deform.stack.length; i++) {
      const d = g.deform.stack[i];
      if (!d.enabled) continue;
      const path = 'geo.deform.stack.' + i + '.';
      if (d.type === 'bend') G.bend(m, { angle: v(L, path + 'angle', t), axis: d.axis });
      else if (d.type === 'twist') G.twist(m, { angle: v(L, path + 'angle', t), axis: d.axis });
      else if (d.type === 'noise') {
        const s = v(L, path + 'scale', t), str = v(L, path + 'strength', t), sp = v(L, path + 'speed', t) * t, sd = d.seed | 0;
        G.displace(m, (x, y, z, o) => { o[0] = U.noise3(x * s, y * s, z * s + sp, sd) * str; o[1] = U.noise3(x * s + 31.4, y * s + 17.1, z * s - sp, sd + 11) * str; o[2] = U.noise3(x * s - 12.7, y * s + 45.9, z * s + sp, sd + 23) * str; });
      } else if (d.type === 'field') {
        const f = C.fieldById(d.fieldId);
        if (!f) continue;
        const str = v(L, path + 'strength', t);
        if (!world) { world = M.layerMatrix(L, t); inv = U.m4.invert(world); }
        const p = m.pos, mat = world, im = inv;
        const fl = C.fieldValue;
        for (let k = 0; k < p.length; k += 3) {
          const x = p[k], y = p[k + 1], z = p[k + 2];
          const wx = mat[0] * x + mat[4] * y + mat[8] * z + mat[12], wy = mat[1] * x + mat[5] * y + mat[9] * z + mat[13], wz = mat[2] * x + mat[6] * y + mat[10] * z + mat[14];
          fl(f, wx, wy, wz, t, tmp3);
          const dx = tmp3[0] * str, dy = tmp3[1] * str, dz = tmp3[2] * str;
          p[k] += im[0] * dx + im[4] * dy + im[8] * dz; p[k + 1] += im[1] * dx + im[5] * dy + im[9] * dz; p[k + 2] += im[2] * dx + im[6] * dy + im[10] * dz;
        }
      }
    }
    G.computeNormals(m, 40, false, true);
    return m;
  });
  // 世界空间网格（碰撞、拾取用）：按（网格对象、变换矩阵）缓存，静止物体不逐帧重算
  let meshUid = 0;
  C.geoWorld = (L, t) => {
    const m = C.geoMesh(L, t);
    if (!m) return null;
    if (!m._uid) m._uid = ++meshUid;
    const mat = M.layerMatrix(L, t);
    let sig = '';
    for (let i = 0; i < 16; i++) sig += Math.round(mat[i] * 4096) + ',';
    return cached(L.id + '|gw|' + m._uid + '|' + sig, () => {
    const pos = new Float32Array(m.pos.length), nrm = new Float32Array(m.pos.length);
    for (let i = 0; i < pos.length; i += 3) {
      const x = m.pos[i], y = m.pos[i + 1], z = m.pos[i + 2];
      pos[i] = mat[0] * x + mat[4] * y + mat[8] * z + mat[12]; pos[i + 1] = mat[1] * x + mat[5] * y + mat[9] * z + mat[13]; pos[i + 2] = mat[2] * x + mat[6] * y + mat[10] * z + mat[14];
      if (m.nrm) { const a = m.nrm[i], b = m.nrm[i + 1], c = m.nrm[i + 2]; nrm[i] = mat[0] * a + mat[4] * b + mat[8] * c; nrm[i + 1] = mat[1] * a + mat[5] * b + mat[9] * c; nrm[i + 2] = mat[2] * a + mat[6] * b + mat[10] * c; }
    }
    return { pos, nrm, idx: m.idx, mat };
    });
  };

  /* ================= 2D 绘制与包围盒 ================= */
  C.layerDraws = (L, t) => (L.type === 'shape' ? C.shapeDraws(L, t) : L.type === 'text' ? C.textDraws(L, t) : []);
  // 图层内容的局部包围盒 {x0,y0,x1,y1}
  C.layerBounds = (L, t) => cached(L.id + '|lb|' + tq(t), () => {
    if (L.type === 'geo') {
      const m = C.geoMesh(L, t);
      if (!m) return { x0: -50, y0: -50, x1: 50, y1: 50 };
      const b = G.bounds(m);
      return { x0: b.min[0], y0: b.min[1], x1: b.max[0], y1: b.max[1] };
    }
    if (L.type === 'precomp') { const c = M.comp(L.precomp.compId); return c ? { x0: 0, y0: 0, x1: c.width, y1: c.height } : { x0: 0, y0: 0, x1: 100, y1: 100 }; }
    if (L.type === 'shape' || L.type === 'text') {
      const draws = C.layerDraws(L, t);
      let b = null, pad = 0;
      for (const d of draws) {
        const q = P.cntBounds(d.cnts);
        if (!isFinite(q.x0)) continue;
        if (d.stroke) pad = Math.max(pad, d.stroke.width / 2);
        b = b ? { x0: Math.min(b.x0, q.x0), y0: Math.min(b.y0, q.y0), x1: Math.max(b.x1, q.x1), y1: Math.max(b.y1, q.y1) } : q;
      }
      if (!b) return { x0: -50, y0: -50, x1: 50, y1: 50 };
      return { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad };
    }
    return { x0: -40, y0: -40, x1: 40, y1: 40 };
  });
  // 文字 → 形状：把字形轮廓做成贝塞尔路径（可形变/挤出）
  C.textToPaths = (L, t) => {
    const out = [];
    for (const c of C.textChars(L, t)) {
      const cnts = C.orderContours(c.cnts);
      for (const q of cnts) out.push(P.fromPoly(q.pts, true));
    }
    return out;
  };
})();
