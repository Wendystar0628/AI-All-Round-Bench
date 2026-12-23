// 字形库：按需加载，文字排版为几何；笔顺楷体带笔画与中线
import { FONTS } from '../core/schema.js';
import { xfShape } from './path.js';
const lib = new Map(), wait = new Map(); export const fontEvents = { onload: () => { } };
class Font {
  constructor(buf) { const dv = new DataView(buf), hl = dv.getUint32(0, true), n = dv.getUint32(4, true); Object.assign(this, JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)))); const ix = new Uint32Array(buf.slice(8 + hl, 8 + hl + n * 8)); this.d = new Uint8Array(buf, 8 + hl + n * 8); this.m = new Map(); for (let i = 0; i < n; i++) this.m.set(ix[i * 2], ix[i * 2 + 1]); this.c = new Map(); }
  has(ch) { return this.m.has(ch.codePointAt(0)); }
  chars() { return [...this.m.keys()].map(c => String.fromCodePoint(c)); }
  glyph(ch) {
    const cp = ch.codePointAt(0); let g = this.c.get(cp); if (g !== undefined) return g; let o = this.m.get(cp); if (o === undefined) { this.c.set(cp, null); return null; } const d = this.d; const u = () => { let r = 0, s = 0, b; do { b = d[o++]; r |= (b & 127) << s; s += 7; } while (b & 128); return r >>> 0; }, z = () => { const v = u(); return (v >>> 1) ^ -(v & 1); };
    const path = () => { const n = u(), cs = []; let x = 0, y = 0, cur = null; const P = () => { x += z(); y += z(); return [x, y]; }; for (let i = 0; i < n; i++) { const t = u(); if (t === 0) { const [a, b] = P(); cur = { c: true, v: [[a, b, 0, 0, 0, 0]] }; cs.push(cur); } else if (t === 1) { const [a, b] = P(); cur.v.push([a, b, 0, 0, 0, 0]); } else if (t === 2) { const l = cur.v[cur.v.length - 1], q = P(), e = P(); l[4] = (q[0] - l[0]) * 2 / 3; l[5] = (q[1] - l[1]) * 2 / 3; cur.v.push([e[0], e[1], (q[0] - e[0]) * 2 / 3, (q[1] - e[1]) * 2 / 3, 0, 0]); } else if (t === 3) { const l = cur.v[cur.v.length - 1], a = P(), b = P(), e = P(); l[4] = a[0] - l[0]; l[5] = a[1] - l[1]; cur.v.push([e[0], e[1], b[0] - e[0], b[1] - e[1], 0, 0]); } else if (cur) { const f = cur.v[0], l = cur.v[cur.v.length - 1]; if (cur.v.length > 1 && Math.abs(f[0] - l[0]) + Math.abs(f[1] - l[1]) < .5) { f[2] = l[2]; f[3] = l[3]; cur.v.pop(); } } } return cs.filter(c => c.v.length > 2); };
    const adv = u(); if (this.strokes) { const n = u(), st = []; for (let i = 0; i < n; i++) { const cs = path(), k = u(), med = new Float64Array(k * 2); let x = 0, y = 0; for (let q = 0; q < k; q++) { x += z(); y += z(); med[q * 2] = x; med[q * 2 + 1] = y; } st.push({ cs, med }); } g = { adv, strokes: st }; } else g = { adv, cs: path() }; this.c.set(cp, g); return g;
  }
}
export const getFont = id => lib.get(id);
export function loadFont(id) { if (lib.has(id)) return Promise.resolve(lib.get(id)); if (wait.has(id)) return wait.get(id); if (!FONTS.some(f => f.id === id)) return Promise.reject(new Error('没有字体 ' + id)); const p = fetch(new URL(`../../assets/fonts/${id}.bin`, import.meta.url)).then(r => { if (!r.ok) throw new Error('字体加载失败：' + id); return r.arrayBuffer(); }).then(b => { const f = new Font(b); lib.set(id, f); wait.delete(id); fontEvents.onload(id); return f; }); wait.set(id, p); p.catch(() => wait.delete(id)); return p; }
export const pendingFonts = () => [...wait.values()];
export function layoutText(p) { // → 图形数组（每字一个；笔顺字体每笔一个），带 ci/wi/li 与中心
  const f = lib.get(p.font); if (!f) { loadFont(p.font); return { shapes: [], loading: true }; } const k = p.size / f.em, shapes = [], miss = new Set(), lines = String(p.text ?? '').replace(/\r/g, '').split('\n'); let ci = 0, wi = -1, sIdx = 0; const lh = p.size * p.leading / 100, tr = p.tracking / 1000 * p.size;
  lines.forEach((ln, li) => {
    const chs = [...ln]; let w = 0; const gs = chs.map(ch => { let g = f.glyph(ch); if (!g && ch !== ' ' && ch !== '　') { miss.add(ch); } const adv = g ? g.adv * k : ch === '　' ? p.size : p.size * .3; const r = [ch, g, w, adv]; w += adv + tr; return r; }); w -= chs.length ? tr : 0; const x0 = p.align === 'left' ? 0 : p.align === 'right' ? -w : -w / 2, y0 = li * lh; let inW = false;
    for (const [ch, g, x, adv] of gs) { const sp = /\s/.test(ch), cjk = /[\u2e80-\u9fff\uf900-\ufaff]/.test(ch); if (sp) { inW = false; continue; } if (!inW || cjk) wi++; inW = !cjk; if (g) { const m = [k, 0, 0, k, x0 + x, y0 + (f.strokes ? -f.asc * k : 0)], meta = { ci, wi: Math.max(wi, 0), li, cx: x0 + x + adv / 2, cy: y0 - p.size * .36, eo: false }; const put = (cs, ex) => { const s = xfShape({ cs, ...ex }, m); Object.assign(s, meta, ex, s.med ? { med: s.med } : {}); s.cx = meta.cx; s.cy = meta.cy; shapes.push(s); }; if (f.strokes) g.strokes.forEach(st => put(st.cs, { med: st.med, st: sIdx++ })); else put(g.cs, {}); } ci++; }
  });
  shapes.forEach(s => { s.cn = ci; s.wn = wi + 1; s.ln = lines.length; }); return { shapes, miss: [...miss] };
}
