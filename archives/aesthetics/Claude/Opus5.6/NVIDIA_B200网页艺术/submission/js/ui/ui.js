// 界面层：滚动段落、章节文字与 SVG 走线字、导航丝线、画面里的手柄。全部由滚动位置推动。
import { CHAPTERS, TOTAL } from '../copy.js';
import { glyphLines, glyphStrokes } from '../core/glyphs.js';
import { clamp, seg, smooth, easeOut, lerp } from '../core/track.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (t, a = {}, ...kids) => { const e = document.createElement(t); for (const k in a) k === 'class' ? e.className = a[k] : k === 'text' ? e.textContent = a[k] : e.setAttribute(k, a[k]); e.append(...kids); return e; };
const svg = (t, a = {}, ...kids) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); e.append(...kids); return e; };
const d = (pts, z) => 'M' + pts.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join('L') + (z ? 'Z' : '');

/** 走线字的 SVG 版：每股一条 path，可逐股生长 */
class TraceGlyph {
  constructor(ch, opt) {
    this.lines = glyphLines(ch, opt || {}); this.g = svg('g'); this.items = this.lines.map(l => { const p = svg('path', { d: d(l.pts), pathLength: 1, 'stroke-dasharray': '1 1.01' }); this.g.append(p); return { p, delay: (l.stroke / l.strokes) * .55 + (l.lane / l.lanes) * .10, v: -1 }; });
  }
  grow(t, out = 0) { for (const i of this.items) { const a = smooth(clamp((t * 1.65 - i.delay) / .6)), b = smooth(clamp((out * 1.65 - i.delay) / .6)); const v = Math.round(a * 1000) + b * 2000; if (v === i.v) continue; i.v = v; i.p.style.strokeDasharray = `${Math.max(0, a - b).toFixed(4)} 1.02`; i.p.style.strokeDashoffset = (-b).toFixed(4); i.p.style.visibility = a - b > .001 ? '' : 'hidden'; } }
}

export class UI {
  constructor(app) {
    this.app = app; const page = document.getElementById('page'), copy = document.getElementById('stagecopy'); this.blocks = [];
    CHAPTERS.forEach((c, i) => {
      const s = el('section', { id: c.id }); s.style.height = `calc(${c.len} * 100vh${i === CHAPTERS.length - 1 ? ' + 100vh' : ''})`; s.append(el(i ? 'h2' : 'h1', { text: c.title }), el('p', { text: c.lines.join('') + (c.more || []).join('') })); page.append(s);
      const cp = el('div', { class: 'cp ' + c.id }); const b = { c, cp, ln: [], g: null, on: null }; const big = ['pou', 'cheng', 'si', 'yan', 'lian'].includes(c.id);
      if (big) {
        const sv = svg('svg', { class: 'glyph', viewBox: '0 0 100 100' });
        if (c.id === 'pou') { // 「剖」被一刀分开，两半各自移位
          const a = new TraceGlyph('剖'), z = new TraceGlyph('剖'); const id = 'cutA', id2 = 'cutB'; sv.append(svg('defs', {}, svg('clipPath', { id }, svg('path', { d: 'M-20 -20H75L31 120H-20Z' })), svg('clipPath', { id: id2 }, svg('path', { d: 'M75 -20H130V120H31Z' }))));
          const ga = svg('g', { 'clip-path': `url(#${id})` }, a.g), gb = svg('g', { 'clip-path': `url(#${id2})` }, z.g); const wa = svg('g', {}, ga), wb = svg('g', {}, gb); sv.append(wa, wb); b.g = { grow: (t, o) => { a.grow(t, o); z.grow(t, o); }, cut: k => { wb.setAttribute('transform', `translate(${(k * 5.0).toFixed(2)} ${(-k * 15.9).toFixed(2)})`); } };
        } else if (c.id === 'yan') { // 「严」随位数减少，由细密变成粗疏
          const sets = [[11, 1.25, .62], [7, 1.95, .95], [4, 3.2, 1.7], [2, 6.4, 3.6], [1, 1, 11.5]].map(([n, p, w]) => { const g = new TraceGlyph('严', { n, p, gap: n < 3 ? 2.4 : 1.7 }); g.items.forEach(i => i.p.style.strokeWidth = w); sv.append(g.g); return g; });
          b.g = { grow: (t, o) => sets.forEach(s => s.grow(t, o)), level: k => sets.forEach((s, j) => { s.g.style.display = j === k ? '' : 'none'; }) }; b.g.level(0);
        } else { const g = new TraceGlyph(c.ch); sv.append(g.g); b.g = g; }
        cp.append(sv);
      }
      const txt = el('div', { class: 'txt' }); const texts = c.id === 'xin' ? ['NVIDIA B200，', '两片硅拼成一颗 GPU。'] : c.lines;
      for (const t of texts) { const sp = el('span', { text: t }), ln = el('span', { class: 'ln' }, sp); (c.id === 'xin' || c.id === 'feng' ? cp : txt).append(ln); b.ln.push(sp); }
      if (txt.childNodes.length) cp.append(txt); copy.append(cp); this.blocks.push(b);
      if (c.more) { const cp2 = el('div', { class: `cp ${c.id}2` }), b2 = { c: { ...c, id: c.id + '2' }, cp: cp2, ln: [], g: null, on: null }; for (const t of c.more) { const sp = el('span', { text: t }); cp2.append(el('span', { class: 'ln' }, sp)); b2.ln.push(sp); } copy.append(cp2); this.blocks.push(b2); }
    });
    this.nav(); this.tools();
  }

  nav() {
    const nav = document.getElementById('nav'); this.btn = CHAPTERS.map((c, i) => {
      const s = svg('svg', { viewBox: '-4 -4 108 108', 'aria-hidden': 'true' }); for (const st of glyphStrokes(c.ch).s) { const z = st[st.length - 1] === 'z', p = z ? st.slice(0, -1) : st; s.append(svg('path', { d: d(p, z) })); }
      const b = el('button', { type: 'button', 'aria-label': `第${'一二三四五六七八九'[i]}章 ${c.name}` }, s); b.addEventListener('click', () => this.app.jump(c.start + (i ? .55 : 0), i)); nav.append(b); return b;
    });
    this.fill = el('b'); this.bead = el('i'); nav.append(el('span', { class: 'thread', 'aria-hidden': 'true' }, this.fill, this.bead)); this.cur = -1;
    nav.addEventListener('keydown', e => { const i = this.btn.indexOf(document.activeElement); const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (i >= 0 && k) { this.btn[clamp(i + k, 0, 8)].focus(); e.preventDefault(); } });
  }

  knob(id, label, vertical, on) {
    const s = svg('svg', { viewBox: '0 0 60 60', 'aria-hidden': 'true' }, svg('circle', { cx: 30, cy: 30, r: 21 }), svg('path', { d: vertical ? 'M23 25L30 18L37 25M23 35L30 42L37 35' : 'M25 23L18 30L25 37M35 23L42 30L35 37' }));
    const k = el('button', { type: 'button', class: 'knob' + (vertical ? ' v' : ''), id, role: 'slider', 'aria-label': label, 'aria-orientation': vertical ? 'vertical' : 'horizontal', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 50 }, s);
    let last = null; k.addEventListener('pointerdown', e => { k.setPointerCapture(e.pointerId); last = [e.clientX, e.clientY]; k.classList.add('on'); on.start?.(); e.preventDefault(); k.focus({ preventScroll: true }); });
    k.addEventListener('pointermove', e => { if (!last) return; const v = vertical ? last[1] - e.clientY : e.clientX - last[0]; last = [e.clientX, e.clientY]; on.drag(v); });
    const up = () => { if (last) { last = null; k.classList.remove('on'); on.end?.(); } }; k.addEventListener('pointerup', up); k.addEventListener('pointercancel', up);
    k.addEventListener('keydown', e => { const st = (e.shiftKey ? 90 : 34) * innerWidth / 1920; const v = { ArrowRight: st, ArrowUp: st, ArrowLeft: -st, ArrowDown: -st }[e.key]; if (v) { on.start?.(); on.drag(v); on.end?.(); e.preventDefault(); e.stopPropagation(); } else if (e.key === 'Home') { on.reset?.(); e.preventDefault(); } });
    k.addEventListener('dblclick', () => on.reset?.()); document.getElementById('tools').append(k); return { k, x: 0, y: 0, vis: null, pos: '' };
  }
  tools() {
    const a = this.app; this.seam = this.knob('k-seam', '移动中缝', false, { drag: v => a.user.dragSeam(v), reset: () => a.user.resetSeam() });
    this.lift = this.knob('k-lift', '拆开与装回', true, { drag: v => a.user.dragLift(v), reset: () => a.user.resetLift() });
    this.hint = el('p', { id: 'hint', 'aria-hidden': 'true' }); document.getElementById('tools').append(this.hint); this.hintText = null;
  }
  place(o, x, y, vis, val) {
    const v = vis > .02; if (v !== o.vis) { o.vis = v; o.k.style.visibility = v ? 'visible' : 'hidden'; o.k.tabIndex = v ? 0 : -1; } if (!v) return;
    const p = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; if (p !== o.pos) { o.pos = p; o.k.style.transform = p; } const op = Math.min(1, vis).toFixed(3); if (op !== o.op) { o.op = op; o.k.style.opacity = op; } const n = Math.round(clamp(val) * 100); if (n !== o.n) { o.n = n; o.k.setAttribute('aria-valuenow', n); }
  }

  /** st: 导演给出的界面状态 */
  update(S, st) {
    const i = Math.max(0, CHAPTERS.findIndex(c => S < c.end - .04)); const ci = S >= TOTAL - .04 ? CHAPTERS.length - 1 : i;
    if (ci !== this.cur) { this.cur = ci; this.btn.forEach((b, j) => j === ci ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')); }
    // 导航丝：以章为等距
    const c = CHAPTERS[ci], f = ci === 8 ? 8 : ci + seg(S, c.start, c.end); const pr = clamp(f / 8); const w = `scaleX(${pr.toFixed(4)})`; if (w !== this._w) { this._w = w; this.fill.style.transform = w; this.bead.style.left = (pr * 100).toFixed(2) + '%'; }
    for (const b of this.blocks) this.block(b, S, st);
    this.place(this.seam, st.seam.x, st.seam.y, st.seam.vis, st.seam.val); this.place(this.lift, st.lift.x, st.lift.y, st.lift.vis, st.lift.val);
    const h = CHAPTERS[ci].hint; if (h !== this.hintText) { this.hintText = h; this.hint.textContent = h; } const ho = (st.hint * .86).toFixed(3); if (ho !== this._ho) { this._ho = ho; this.hint.style.opacity = ho; }
  }
  block(b, S, st) {
    const r = st.copy[b.c.id]; const on = r && S > r[0] - .001 && S < r[3] + .001; if (on !== b.on) { b.on = on; b.cp.style.visibility = on ? 'visible' : 'hidden'; } if (!on) return;
    const a = seg(S, r[0], r[1]), z = seg(S, r[2], r[3]); const id = b.c.id;
    if (b.g) { b.g.grow(clamp(a * 1.05), z); if (id === 'pou') b.g.cut(st.cutGlyph); if (id === 'yan') b.g.level(st.yanLevel); }
    b.ln.forEach((sp, i) => {
      const t0 = b.g ? .30 : .05, k = easeOut(clamp((a - t0 - i * .14) / .5)), o = smooth(clamp((z - i * .1) / .7)); let tr, op = 1;
      if (id === 'xin' || id === 'feng') { const s = i ? 1 : -1; tr = `translateX(${(-s * (1 - k) * 104 - s * o * 104).toFixed(2)}%)`; }
      else if (id === 'cheng') { tr = `translateY(${(-(1 - k) * 102 - o * 102).toFixed(2)}%)`; }
      else if (id === 'zhong') { tr = `translateX(${((1 - k) * 102 + o * 102).toFixed(2)}%)`; }
      else if (id === 'si' || id === 'si2') { tr = `translateX(${(-(1 - k) * 102 - o * 102).toFixed(2)}%)`; }
      else tr = `translateY(${((1 - k) * 108 - o * 108).toFixed(2)}%)`;
      if (sp._t !== tr) { sp._t = tr; sp.style.transform = tr; }
    });
  }
}
