// 轻量 TrueType 解析：cmap(4/12)、loca、glyf（含复合字形）、hmtx
export class TTF {
  constructor(buffer) {
    const d = (this.d = new DataView(buffer));
    const n = d.getUint16(4);
    this.tables = {};
    for (let i = 0; i < n; i++) {
      const o = 12 + i * 16;
      const tag = String.fromCharCode(d.getUint8(o), d.getUint8(o + 1), d.getUint8(o + 2), d.getUint8(o + 3));
      this.tables[tag] = { off: d.getUint32(o + 8), len: d.getUint32(o + 12) };
    }
    const head = this.tables.head.off;
    this.upm = d.getUint16(head + 18);
    this.longLoca = d.getInt16(head + 50) === 1;
    this.numGlyphs = d.getUint16(this.tables.maxp.off + 4);
    const hh = this.tables.hhea.off;
    this.ascender = d.getInt16(hh + 4);
    this.descender = d.getInt16(hh + 6);
    this.numHMetrics = d.getUint16(hh + 34);
    this.initCmap();
    this.cache = new Map();
  }
  initCmap() {
    const d = this.d, base = this.tables.cmap.off;
    const n = d.getUint16(base + 2);
    let f4 = 0, f12 = 0;
    for (let i = 0; i < n; i++) {
      const sub = base + d.getUint32(base + 4 + i * 8 + 4);
      const fmt = d.getUint16(sub);
      if (fmt === 12) f12 = sub; else if (fmt === 4) f4 = sub;
    }
    this.f4 = f4; this.f12 = f12;
  }
  glyphId(cp) {
    const d = this.d;
    if (this.f12) {
      const n = d.getUint32(this.f12 + 12);
      let lo = 0, hi = n - 1;
      while (lo <= hi) {
        const m = (lo + hi) >> 1, o = this.f12 + 16 + m * 12;
        const s = d.getUint32(o), e = d.getUint32(o + 4);
        if (cp < s) hi = m - 1; else if (cp > e) lo = m + 1; else return d.getUint32(o + 8) + (cp - s);
      }
      return 0;
    }
    if (this.f4 && cp < 0x10000) {
      const t = this.f4, segX2 = d.getUint16(t + 6);
      const ends = t + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
      for (let i = 0; i < segX2; i += 2) {
        if (cp <= d.getUint16(ends + i)) {
          const s = d.getUint16(starts + i);
          if (cp < s) return 0;
          const ro = d.getUint16(ranges + i), delta = d.getInt16(deltas + i);
          if (ro === 0) return (cp + delta) & 0xffff;
          const g = d.getUint16(ranges + i + ro + (cp - s) * 2);
          return g ? (g + delta) & 0xffff : 0;
        }
      }
    }
    return 0;
  }
  has(ch) { return this.glyphId(ch.codePointAt(0)) !== 0; }
  advance(gid) {
    const off = this.tables.hmtx.off;
    return this.d.getUint16(off + Math.min(gid, this.numHMetrics - 1) * 4);
  }
  glyphRange(gid) {
    const d = this.d, loca = this.tables.loca.off;
    const a = this.longLoca ? d.getUint32(loca + gid * 4) : d.getUint16(loca + gid * 2) * 2;
    const b = this.longLoca ? d.getUint32(loca + gid * 4 + 4) : d.getUint16(loca + gid * 2 + 2) * 2;
    return [this.tables.glyf.off + a, b - a];
  }
  // 返回轮廓点列（字体单位，y 向上）
  contours(gid, depth = 0) {
    if (this.cache.has(gid)) return this.cache.get(gid);
    const d = this.d;
    const [off, len] = this.glyphRange(gid);
    let out = [];
    if (len > 0 && depth < 6) {
      const nc = d.getInt16(off);
      if (nc >= 0) out = this.simple(off, nc);
      else {
        let p = off + 10, flags;
        do {
          flags = d.getUint16(p);
          const sub = d.getUint16(p + 2);
          p += 4;
          let dx = 0, dy = 0;
          if (flags & 1) { if (flags & 2) { dx = d.getInt16(p); dy = d.getInt16(p + 2); } p += 4; }
          else { if (flags & 2) { dx = d.getInt8(p); dy = d.getInt8(p + 1); } p += 2; }
          let a = 1, b = 0, c = 0, e = 1;
          const f2 = () => { const v = d.getInt16(p) / 16384; p += 2; return v; };
          if (flags & 8) a = e = f2();
          else if (flags & 64) { a = f2(); e = f2(); }
          else if (flags & 128) { a = f2(); b = f2(); c = f2(); e = f2(); }
          for (const ct of this.contours(sub, depth + 1)) out.push(ct.map(([x, y]) => [a * x + c * y + dx, b * x + e * y + dy]));
        } while (flags & 32);
      }
    }
    this.cache.set(gid, out);
    return out;
  }
  simple(off, nc) {
    const d = this.d;
    let p = off + 10;
    const ends = [];
    for (let i = 0; i < nc; i++, p += 2) ends.push(d.getUint16(p));
    const np = nc ? ends[nc - 1] + 1 : 0;
    p += 2 + d.getUint16(p);
    const flags = new Uint8Array(np);
    for (let i = 0; i < np;) {
      const f = d.getUint8(p++);
      flags[i++] = f;
      if (f & 8) { let r = d.getUint8(p++); while (r-- > 0 && i < np) flags[i++] = f; }
    }
    const xs = new Int32Array(np), ys = new Int32Array(np);
    let v = 0;
    for (let i = 0; i < np; i++) {
      const f = flags[i];
      if (f & 2) { const b = d.getUint8(p++); v += f & 16 ? b : -b; }
      else if (!(f & 16)) { v += d.getInt16(p); p += 2; }
      xs[i] = v;
    }
    v = 0;
    for (let i = 0; i < np; i++) {
      const f = flags[i];
      if (f & 4) { const b = d.getUint8(p++); v += f & 32 ? b : -b; }
      else if (!(f & 32)) { v += d.getInt16(p); p += 2; }
      ys[i] = v;
    }
    const out = [];
    let s = 0;
    for (const e of ends) {
      const pts = [];
      for (let i = s; i <= e; i++) pts.push({ x: xs[i], y: ys[i], on: !!(flags[i] & 1) });
      s = e + 1;
      if (pts.length < 2) continue;
      // 找到起始的在曲线点
      let start = pts.findIndex((q) => q.on);
      let list;
      if (start < 0) {
        const m = { x: (pts[0].x + pts[pts.length - 1].x) / 2, y: (pts[0].y + pts[pts.length - 1].y) / 2, on: true };
        list = [m, ...pts];
      } else list = pts.slice(start).concat(pts.slice(0, start));
      const poly = [[list[0].x, list[0].y]];
      const m = list.length;
      let cur = list[0];
      for (let i = 1; i <= m; i++) {
        const q = list[i % m];
        if (q.on) { poly.push([q.x, q.y]); cur = q; continue; }
        const nx = list[(i + 1) % m];
        let end;
        if (nx.on) { end = nx; i++; } else end = { x: (q.x + nx.x) / 2, y: (q.y + nx.y) / 2, on: true };
        const est = Math.hypot(q.x - cur.x, q.y - cur.y) + Math.hypot(end.x - q.x, end.y - q.y);
        const steps = Math.max(2, Math.min(12, Math.ceil(est / (this.upm / 40))));
        for (let k = 1; k <= steps; k++) {
          const t = k / steps, u = 1 - t;
          poly.push([u * u * cur.x + 2 * u * t * q.x + t * t * end.x, u * u * cur.y + 2 * u * t * q.y + t * t * end.y]);
        }
        cur = end;
      }
      const a = poly[0], b = poly[poly.length - 1];
      if (Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6) poly.pop();
      out.push(poly);
    }
    return out;
  }
}
