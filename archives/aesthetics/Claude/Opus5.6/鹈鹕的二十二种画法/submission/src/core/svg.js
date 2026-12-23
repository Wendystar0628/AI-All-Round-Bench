// SVG 构建与驱动：用字符串写画面，用 k="名字" 取引用，用带缓存的 setter 做动画。
export const NS = 'http://www.w3.org/2000/svg';
const f = n => Math.round(n * 1000) / 1000;

export function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  if (attrs) for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}
export const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 属性对象 → 字符串 */
export function A(o) {
  let s = '';
  for (const k in o) { const v = o[k]; if (v == null || v === false) continue; s += ` ${ALIAS[k] || k}="${typeof v === 'number' ? f(v) : v}"`; }
  return s;
}
const ALIAS = {
  sw: 'stroke-width', cap: 'stroke-linecap', join: 'stroke-linejoin', dash: 'stroke-dasharray', doff: 'stroke-dashoffset',
  op: 'opacity', fo: 'fill-opacity', so: 'stroke-opacity', tf: 'transform', clip: 'clip-path', fr: 'fill-rule', size: 'font-size', font: 'font-family',
  weight: 'font-weight', anchor: 'text-anchor', ls: 'letter-spacing', po: 'paint-order', base: 'dominant-baseline', miter: 'stroke-miterlimit',
};
export const path = (d, o = {}) => `<path d="${d}"${A(o)}/>`;
export const line = (d, stroke, sw, o = {}) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}"${A({ cap: 'round', join: 'round', ...o })}/>`;
export const circle = (x, y, r, o = {}) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}"${A(o)}/>`;
export const ellipse = (x, y, a, b, o = {}) => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(a)}" ry="${f(b)}"${A(o)}/>`;
export const rect = (x, y, w, h, o = {}) => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"${A(o)}/>`;
export const g = (o, ...c) => `<g${A(o)}>${c.flat(9).join('')}</g>`;
export const text = (x, y, s, o = {}) => `<text x="${f(x)}" y="${f(y)}"${A(o)}>${esc(s)}</text>`;
export const use = (id, o = {}) => `<use href="#${id}"${A(o)}/>`;

let SEQ = 0;
export class Ctx {
  constructor() { this.uid = 'p' + (++SEQ).toString(36); this.d = []; this.n = 0; this.mounted = null; }
  id(n) { return `${this.uid}-${n}`; }
  u(n) { return `url(#${this.uid}-${n})`; }
  def(s) { this.d.push(s); }
  /** 渐变：stops=[[位置,颜色,不透明度?],…] */
  lin(name, stops, { x1 = 0, y1 = 0, x2 = 0, y2 = 1, abs = false, tf, spread } = {}) {
    this.def(`<linearGradient id="${this.id(name)}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${A({ gradientUnits: abs ? 'userSpaceOnUse' : null, gradientTransform: tf, spreadMethod: spread })}>${stopsOf(stops)}</linearGradient>`);
    return this.u(name);
  }
  rad(name, stops, { cx = 0.5, cy = 0.5, r = 0.5, fx, fy, abs = false, tf } = {}) {
    this.def(`<radialGradient id="${this.id(name)}" cx="${cx}" cy="${cy}" r="${r}"${A({ fx, fy, gradientUnits: abs ? 'userSpaceOnUse' : null, gradientTransform: tf })}>${stopsOf(stops)}</radialGradient>`);
    return this.u(name);
  }
  pat(name, w, h, body, { tf, x = 0, y = 0 } = {}) {
    this.def(`<pattern id="${this.id(name)}" x="${x}" y="${y}" width="${w}" height="${h}" patternUnits="userSpaceOnUse"${A({ patternTransform: tf })}>${body}</pattern>`);
    return this.u(name);
  }
  filt(name, body, { x = '-20%', y = '-20%', w = '140%', h = '140%', abs, srgb = true } = {}) {
    const box = abs ? `filterUnits="userSpaceOnUse" x="${abs[0]}" y="${abs[1]}" width="${abs[2]}" height="${abs[3]}"` : `x="${x}" y="${y}" width="${w}" height="${h}"`;
    this.def(`<filter id="${this.id(name)}" ${box}${srgb ? ' color-interpolation-filters="sRGB"' : ''}>${body}</filter>`);
    return this.u(name);
  }
  clip(name, body) { this.def(`<clipPath id="${this.id(name)}">${body}</clipPath>`); return this.u(name); }
  mask(name, body, o = {}) { this.def(`<mask id="${this.id(name)}"${A({ maskUnits: 'userSpaceOnUse', x: -400, y: -400, width: 2720, height: 1880, ...o })}>${body}</mask>`); return this.u(name); }
  sym(name, body) { this.def(`<g id="${this.id(name)}">${body}</g>`); return this.id(name); }

  /** 把字符串画面装成节点；r.名字 取到带 k 的元素，k="x[]" 收成数组；scope="a" 内的引用收进 r.a */
  mount(markup) {
    const node = document.createElementNS(NS, 'g');
    node.innerHTML = (this.d.length ? `<defs>${this.d.join('')}</defs>` : '') + markup;
    this.d = [];
    const r = {}, scoped = [...node.querySelectorAll('[scope]')], sc = new Map();
    for (const s of scoped) { const o = {}; sc.set(s, o); const n = s.getAttribute('scope'); if (n.endsWith('[]')) (r[n.slice(0, -2)] ||= []).push(o); else r[n] = o; }
    for (const e of node.querySelectorAll('[k]')) {
      const k = e.getAttribute('k'), s = (sc.has(e) ? e.parentElement : e).closest('[scope]'), t = s ? sc.get(s) : r;
      if (k.endsWith('[]')) (t[k.slice(0, -2)] ||= []).push(e); else t[k] = e;
    }
    for (const e of node.querySelectorAll('[k]')) e.removeAttribute('k');
    for (const s of scoped) s.removeAttribute('scope');
    return { node, r };
  }
}
const stopsOf = st => st.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a == null ? '' : ` stop-opacity="${a}"`}/>`).join('');

/* ---------- 动画 setter（值不变就不碰 DOM） ---------- */
export function set(e, k, v) {
  if (typeof v === 'number') v = f(v);
  const c = e._c || (e._c = {});
  if (c[k] !== v) { c[k] = v; e.setAttribute(k, v); }
}
export const tf = (e, s) => set(e, 'transform', s);
/** 平移 + 旋转(度) + 缩放 */
export function mv(e, x, y, rot = 0, sx = 1, sy = sx) {
  let s = `translate(${f(x)} ${f(y)})`;
  if (rot) s += `rotate(${f(rot)})`;
  if (sx !== 1 || sy !== 1) s += `scale(${f(sx)} ${f(sy)})`;
  set(e, 'transform', s);
}
/** 绕 (px,py) 旋转缩放 */
export function piv(e, px, py, rot = 0, sx = 1, sy = sx, dx = 0, dy = 0) {
  set(e, 'transform', `translate(${f(px + dx)} ${f(py + dy)})rotate(${f(rot)})scale(${f(sx)} ${f(sy)})translate(${f(-px)} ${f(-py)})`);
}
export const op = (e, v) => set(e, 'opacity', f(v < 0 ? 0 : v > 1 ? 1 : v));
export const show = (e, on) => set(e, 'display', on ? 'inline' : 'none');
export const d = (e, s) => set(e, 'd', s);
export function txt(e, s) { if (e._x !== s) { e._x = s; e.textContent = s; } }
/** 描线进度 0..1：元素需带 pathLength="1" stroke-dasharray="1 1.1" */
export const draw = (e, u) => { set(e, 'stroke-dashoffset', f(1 - u)); set(e, 'visibility', u <= 0.001 ? 'hidden' : 'visible'); };
