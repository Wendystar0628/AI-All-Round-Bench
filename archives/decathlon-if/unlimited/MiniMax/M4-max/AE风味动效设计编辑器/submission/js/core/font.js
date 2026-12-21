/* 内置字体：解析 TrueType（glyf）轮廓，提供字形查询与文字排版
 * 字体数据来自 assets/font-data.js（window.AE_FONT，base64 的 TTF 子集）
 */
(function () {
  'use strict';
  const AE = window.AE, U = AE.U, P = AE.Path;
  const F = (AE.Font = {});
  let dv = null, tables = {}, loca = null, glyf = 0, numGlyphs = 0, numHMetrics = 0, hmtx = 0, cmap = null;
  const gcache = new Map();
  F.info = { name: '', range: '', unitsPerEm: 1000, ascent: 800, descent: -200, lineGap: 0, glyphCount: 0, loaded: false };

  F.load = (meta) => {
    F.meta = meta;
    if (!meta || !meta.data) return false;
    const bin = atob(meta.data), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    dv = new DataView(u8.buffer);
    const numTables = dv.getUint16(4);
    tables = {};
    for (let i = 0; i < numTables; i++) {
      const o = 12 + i * 16, tag = String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
      tables[tag] = { off: dv.getUint32(o + 8), len: dv.getUint32(o + 12) };
    }
    const head = tables.head.off, hhea = tables.hhea.off, maxp = tables.maxp.off;
    F.info.unitsPerEm = dv.getUint16(head + 18);
    F.info.ascent = dv.getInt16(hhea + 4); F.info.descent = dv.getInt16(hhea + 6); F.info.lineGap = dv.getInt16(hhea + 8);
    numHMetrics = dv.getUint16(hhea + 34);
    numGlyphs = dv.getUint16(maxp + 4);
    F.info.glyphCount = numGlyphs;
    hmtx = tables.hmtx.off;
    const locaOff = tables.loca.off, fmt = dv.getInt16(head + 50);
    loca = new Uint32Array(numGlyphs + 1);
    for (let i = 0; i <= numGlyphs; i++) loca[i] = fmt === 0 ? dv.getUint16(locaOff + i * 2) * 2 : dv.getUint32(locaOff + i * 4);
    glyf = tables.glyf.off;
    // cmap
    const cm = tables.cmap.off, n = dv.getUint16(cm + 2);
    let best = -1, bestScore = -1;
    for (let i = 0; i < n; i++) {
      const o = cm + 4 + i * 8, plat = dv.getUint16(o), enc = dv.getUint16(o + 2), off = dv.getUint32(o + 4);
      const format = dv.getUint16(cm + off);
      let score = -1;
      if (format === 12 && (plat === 3 || plat === 0)) score = 3;
      else if (format === 4 && plat === 3 && enc === 1) score = 2;
      else if (format === 4 && plat === 0) score = 1;
      if (score > bestScore) { bestScore = score; best = cm + off; }
    }
    cmap = new Map();
    if (best >= 0) {
      const format = dv.getUint16(best);
      if (format === 4) {
        const segX2 = dv.getUint16(best + 6), seg = segX2 / 2;
        const endO = best + 14, startO = endO + segX2 + 2, deltaO = startO + segX2, rangeO = deltaO + segX2;
        for (let i = 0; i < seg; i++) {
          const end = dv.getUint16(endO + i * 2), start = dv.getUint16(startO + i * 2), delta = dv.getInt16(deltaO + i * 2), ro = dv.getUint16(rangeO + i * 2);
          if (start === 0xffff) break;
          for (let c = start; c <= end; c++) {
            let g;
            if (ro === 0) g = (c + delta) & 0xffff;
            else { const gi = rangeO + i * 2 + ro + (c - start) * 2; if (gi + 1 >= dv.byteLength) continue; g = dv.getUint16(gi); if (g) g = (g + delta) & 0xffff; }
            if (g) cmap.set(c, g);
          }
        }
      } else if (format === 12) {
        const ng = dv.getUint32(best + 12);
        for (let i = 0; i < ng; i++) {
          const o = best + 16 + i * 12, s = dv.getUint32(o), e = dv.getUint32(o + 4), g0 = dv.getUint32(o + 8);
          for (let c = s; c <= e; c++) cmap.set(c, g0 + (c - s));
        }
      }
    }
    F.info.name = meta.name; F.info.range = meta.range; F.info.license = meta.license;
    F.info.loaded = true;
    return true;
  };
  F.has = (ch) => cmap && cmap.has(ch.codePointAt(0));

  function contourPath(pts) {
    const n = pts.length;
    if (n < 2) return [];
    let start = -1;
    if (pts[0].on) start = 0; else if (pts[n - 1].on) start = n - 1;
    let sx, sy;
    if (start >= 0) { sx = pts[start].x; sy = pts[start].y; } else { sx = (pts[0].x + pts[n - 1].x) / 2; sy = (pts[0].y + pts[n - 1].y) / 2; }
    const segs = [];
    let cur = [sx, sy], pending = null;
    const count = start >= 0 ? n - 1 : n;
    for (let k = 1; k <= count; k++) {
      const q = pts[start >= 0 ? (start + k) % n : k - 1];
      if (q.on) { segs.push([cur[0], cur[1], pending ? pending[0] : cur[0], pending ? pending[1] : cur[1], q.x, q.y, !!pending]); cur = [q.x, q.y]; pending = null; }
      else if (pending) { const mx = (pending[0] + q.x) / 2, my = (pending[1] + q.y) / 2; segs.push([cur[0], cur[1], pending[0], pending[1], mx, my, true]); cur = [mx, my]; pending = [q.x, q.y]; }
      else pending = [q.x, q.y];
    }
    if (pending) segs.push([cur[0], cur[1], pending[0], pending[1], sx, sy, true]);
    else if (Math.abs(cur[0] - sx) > 1e-6 || Math.abs(cur[1] - sy) > 1e-6) segs.push([cur[0], cur[1], cur[0], cur[1], sx, sy, false]);
    if (!segs.length) return [];
    // 二次 -> 三次，并翻转 y（字体坐标 y 向上 -> 合成坐标 y 向下）
    const out = [];
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i], prev = segs[(i - 1 + segs.length) % segs.length];
      let c1x = s[0], c1y = s[1], c2x = s[4], c2y = s[5];
      if (s[6]) { c1x = s[0] + ((s[2] - s[0]) * 2) / 3; c1y = s[1] + ((s[3] - s[1]) * 2) / 3; c2x = s[4] + ((s[2] - s[4]) * 2) / 3; c2y = s[5] + ((s[3] - s[5]) * 2) / 3; }
      let ix = prev[4], iy = prev[5];
      if (prev[6]) { ix = prev[4] + ((prev[2] - prev[4]) * 2) / 3; iy = prev[5] + ((prev[3] - prev[5]) * 2) / 3; }
      out.push(s[0], -s[1], ix, -iy, c1x, -c1y);
    }
    return out;
  }
  function parseGlyph(gid, depth) {
    if (gcache.has(gid)) return gcache.get(gid);
    const res = { adv: 0, path: { pts: [], closed: false }, cnts: [], bbox: null };
    res.adv = gid < numHMetrics ? dv.getUint16(hmtx + gid * 4) : dv.getUint16(hmtx + (numHMetrics - 1) * 4);
    const o0 = loca[gid], o1 = loca[gid + 1];
    if (o1 > o0 && depth < 6) {
      let p = glyf + o0;
      const nc = dv.getInt16(p);
      p += 10;
      const contours = [];
      if (nc >= 0) {
        const ends = [];
        for (let i = 0; i < nc; i++) { ends.push(dv.getUint16(p)); p += 2; }
        const nPts = nc ? ends[nc - 1] + 1 : 0;
        p += 2 + dv.getUint16(p);
        const flags = new Uint8Array(nPts);
        for (let i = 0; i < nPts; i++) { const f = dv.getUint8(p++); flags[i] = f; if (f & 8) { let r = dv.getUint8(p++); while (r-- > 0 && i + 1 < nPts) flags[++i] = f; } }
        const xs = new Int32Array(nPts), ys = new Int32Array(nPts);
        let v = 0;
        for (let i = 0; i < nPts; i++) { const f = flags[i]; if (f & 2) { const d = dv.getUint8(p++); v += f & 16 ? d : -d; } else if (!(f & 16)) { v += dv.getInt16(p); p += 2; } xs[i] = v; }
        v = 0;
        for (let i = 0; i < nPts; i++) { const f = flags[i]; if (f & 4) { const d = dv.getUint8(p++); v += f & 32 ? d : -d; } else if (!(f & 32)) { v += dv.getInt16(p); p += 2; } ys[i] = v; }
        let s = 0;
        for (let c = 0; c < nc; c++) {
          const pts = [];
          for (let i = s; i <= ends[c]; i++) pts.push({ x: xs[i], y: ys[i], on: !!(flags[i] & 1) });
          s = ends[c] + 1;
          contours.push(pts);
        }
      } else {
        // 复合字形：逐个子字形做仿射变换后拼接（子字形路径已是 y 向下，这里先还原再变换）
        const merged = [], multi = [];
        let more = true;
        while (more) {
          const flags = dv.getUint16(p), gi = dv.getUint16(p + 2); p += 4;
          let a1, a2;
          if (flags & 1) { a1 = dv.getInt16(p); a2 = dv.getInt16(p + 2); p += 4; } else { a1 = dv.getInt8(p); a2 = dv.getInt8(p + 1); p += 2; }
          let xx = 1, xy = 0, yx = 0, yy = 1;
          if (flags & 8) { xx = yy = dv.getInt16(p) / 16384; p += 2; }
          else if (flags & 0x40) { xx = dv.getInt16(p) / 16384; yy = dv.getInt16(p + 2) / 16384; p += 4; }
          else if (flags & 0x80) { xx = dv.getInt16(p) / 16384; xy = dv.getInt16(p + 2) / 16384; yx = dv.getInt16(p + 4) / 16384; yy = dv.getInt16(p + 6) / 16384; p += 8; }
          if (!(flags & 2)) { a1 = 0; a2 = 0; }
          const sub = parseGlyph(gi, (depth || 0) + 1).path, sp = sub.pts;
          const st = sub.multi && sub.multi.length ? sub.multi : [0];
          for (let k = 0; k < st.length; k++) {
            multi.push(merged.length / 6);
            const e = k + 1 < st.length ? st[k + 1] : sp.length / 6;
            for (let i = st[k] * 6; i < e * 6; i += 2) {
              const x = sp[i], yf = -sp[i + 1];
              merged.push(xx * x + xy * yf + a1, -(yx * x + yy * yf + a2));
            }
          }
          more = !!(flags & 0x20);
        }
        res.path = { pts: merged, closed: true, multi };
      }
      if (contours.length) {
        const pts = [], multi = [];
        for (const c of contours) {
          const cp = contourPath(c);
          if (cp.length < 12) continue;
          multi.push(pts.length / 6);
          for (let i = 0; i < cp.length; i++) pts.push(cp[i]);
        }
        res.path = { pts, closed: true, multi };
      }
    }
    if (res.path.pts.length >= 12) {
      res.cnts = P.flattenAll(res.path, 0.45);
      res.bbox = P.cntBounds(res.cnts);
    } else { res.path = { pts: [], closed: false }; res.cnts = []; res.bbox = { x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0 }; }
    gcache.set(gid, res);
    return res;
  }
  // 字形：{ adv, path（字体单位，y 向下，可含多个子轮廓 multi）, cnts（展平折线数组，字体单位）, solid（实体化轮廓）, bbox }
  F.glyph = (ch) => {
    const gid = cmap ? cmap.get(ch.codePointAt(0)) : undefined;
    if (gid === undefined) return { adv: F.info.unitsPerEm * 0.5, path: { pts: [], closed: false }, cnts: [], bbox: { x0: 0, y0: 0, x1: 0, y1: 0, w: 0, h: 0 }, missing: true };
    return parseGlyph(gid, 0);
  };

  /* ---------- 排版 ----------
   * opts: { size, leading(倍数), tracking(千分 em), align:'left'|'center'|'right', valign:'top'|'middle'|'bottom' }
   * 返回 { chars:[{ch,idx,line,word,x,y,adv,cnts,cx,cy,w,h}], lines:[{width,start,end}], width, height }
   * 字符坐标相对文字原点（基线左端），y 向下，单位为像素。
   */
  F.layout = (text, opts) => {
    const size = opts.size || 100, sc = size / F.info.unitsPerEm;
    const leading = opts.leading === undefined ? 1.15 : opts.leading;
    const track = ((opts.tracking || 0) / 1000) * size;
    const asc = F.info.ascent * sc, desc = -F.info.descent * sc, lineH = size * leading;
    const lines = String(text === undefined || text === null ? '' : text).split('\n');
    const chars = [];
    const lineInfo = [];
    let word = 0;
    lines.forEach((ln, li) => {
      let x = 0;
      const start = chars.length;
      const arr = Array.from(ln);
      for (let i = 0; i < arr.length; i++) {
        const ch = arr[i], g = F.glyph(ch);
        if (ch === ' ' || ch === '\t' || ch === '　') word++;
        const adv = g.adv * sc + track;
        // 字形可能含互相重叠的笔画轮廓：用非零环绕规则实体化为互不重叠的轮廓（每个字形只算一次）
        if (!g.solid) g.solid = P.solidify(g.cnts, 'nonzero').map((c) => P.simplify(c, 0.3));
        let npts = 0;
        for (const q of g.solid) npts += q.pts.length;
        const cnts = g.solid.map((q) => { const a = new Float64Array(q.pts.length); for (let k = 0; k < a.length; k++) a[k] = q.pts[k] * sc; return { pts: a, closed: true }; });
        const raw = g.cnts.map((q) => { const a = new Float64Array(q.pts.length); for (let k = 0; k < a.length; k++) a[k] = q.pts[k] * sc; return { pts: a, closed: true }; });
        const bb = g.bbox;
        const has = npts >= 6;
        chars.push({
          ch, idx: chars.length, line: li, word, x, y: 0, adv, cnts, raw,
          cx: has ? ((bb.x0 + bb.x1) / 2) * sc : adv / 2, cy: has ? ((bb.y0 + bb.y1) / 2) * sc : (asc - desc) / 2,
          w: has ? bb.w * sc : adv, h: has ? bb.h * sc : 0, missing: !!g.missing,
        });
        x += adv;
      }
      lineInfo.push({ width: Math.max(0, x - track), start, end: chars.length });
      word++;
    });
    const totalH = (lines.length - 1) * lineH + asc + desc;
    const align = opts.align || 'left', valign = opts.valign || 'top';
    let y0 = asc;
    if (valign === 'middle') y0 = asc - totalH / 2;
    else if (valign === 'bottom') y0 = asc - totalH;
    let maxW = 0;
    lineInfo.forEach((L, li) => {
      let ox = 0;
      if (align === 'center') ox = -L.width / 2; else if (align === 'right') ox = -L.width;
      for (let i = L.start; i < L.end; i++) { chars[i].x += ox; chars[i].y = y0 + li * lineH; }
      if (L.width > maxW) maxW = L.width;
    });
    return { chars, lines: lineInfo, width: maxW, height: totalH, size, asc, desc, lineH };
  };
  // 字符轮廓变换到文字坐标
  F.charCnts = (c, m) => (m ? c.cnts.map((q) => P.cntTransform(q, m)) : c.cnts);
  F.charMatrix = (c) => [1, 0, 0, 1, c.x, c.y];
})();
