// 观星盘：切换观景点的小入口
// 画室七处连成北斗，神社五处是仙后，庭院五处是北十字，正中的北极星是全景
const SKY = {
  all: [100, 100], globe: [64, 82], study: [44, 72], paint: [34, 92], studio: [54, 101], door: [49, 120], porch: [46, 138], bonsai: [58, 155],
  ginkgo: [126, 50], temizuya: [136, 72], shrine: [152, 60], torii: [163, 81], inari: [179, 68],
  stream: [105, 127], pond: [113, 146], section: [124, 172], gate: [92, 155], pinwheel: [135, 138],
};
const LINES = [['bonsai', 'porch', 'door', 'studio', 'globe', 'study', 'paint', 'studio'], ['ginkgo', 'temizuya', 'shrine', 'torii', 'inari'], ['stream', 'pond', 'section'], ['gate', 'pond', 'pinwheel']];
const el = (n, a = {}, p) => { const e = document.createElementNS('http://www.w3.org/2000/svg', n); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
const spark = (R, q = 0.30) => { let s = ''; for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4 - Math.PI / 2, r = i % 2 ? R * q : R; s += (i ? 'L' : 'M') + (Math.cos(a) * r).toFixed(2) + ' ' + (Math.sin(a) * r).toFixed(2); } return s + 'Z'; };

export function chart(views, onpick) {
  const nav = document.createElement('nav'); nav.id = 'sky'; nav.setAttribute('aria-label', '观景点');
  const s = el('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'false' }, nav), def = el('defs', {}, s), g = el('radialGradient', { id: 'night', cx: '42%', cy: '36%', r: '74%' }, def);
  for (const [o, c] of [[0, '#3d4f86'], [0.55, '#2c3766'], [1, '#20264a']]) el('stop', { offset: o, 'stop-color': c }, g); const f = el('filter', { id: 'soft', x: '-40%', y: '-40%', width: '180%', height: '180%' }, def); el('feGaussianBlur', { stdDeviation: 7 }, f); const c = el('clipPath', { id: 'disc' }, def); el('circle', { cx: 100, cy: 100, r: 90 }, c);
  el('circle', { class: 'plate', cx: 100, cy: 100, r: 97, fill: 'url(#night)' }, s); el('path', { class: 'milky', d: 'M196 20C168 58 150 70 138 98S118 152 112 200', filter: 'url(#soft)', 'clip-path': 'url(#disc)' }, s);
  el('circle', { class: 'ring', cx: 100, cy: 100, r: 96 }, s); el('circle', { class: 'ring thin', cx: 100, cy: 100, r: 89.5 }, s); let t = ''; for (let i = 0; i < 72; i++) { const a = (i * Math.PI) / 36, r = i % 6 ? 92.6 : 90; t += `M${(100 + Math.cos(a) * r).toFixed(2)} ${(100 + Math.sin(a) * r).toFixed(2)}L${(100 + Math.cos(a) * 95.4).toFixed(2)} ${(100 + Math.sin(a) * 95.4).toFixed(2)}`; } el('path', { class: 'tick', d: t }, s);
  for (const L of LINES) el('polyline', { class: 'line', points: L.map((k) => SKY[k].join(' ')).join(',') }, s); el('path', { class: 'line hint', d: `M${SKY.globe.join(' ')}L${SKY.all.join(' ')}` }, s);
  const tag = document.createElement('div'); tag.id = 'tag'; tag.setAttribute('role', 'status'); let cur = 0, timer = 0;
  const say = (i, keep) => { tag.textContent = views[i].name; tag.classList.add('on'); clearTimeout(timer); if (!keep) timer = setTimeout(() => tag.classList.remove('on'), 2400); };
  const stars = views.map((v, i) => {
    const [x, y] = SKY[v.id], b = el('g', { class: 'star' + (v.id === 'all' ? ' pole' : ''), transform: `translate(${x} ${y})`, role: 'button', 'aria-label': v.name, tabindex: 0 }, s); el('circle', { class: 'hit', r: 10 }, b); el('circle', { class: 'halo', r: 8 }, b); el('path', { class: 'pt', d: spark(v.id === 'all' ? 9 : ['globe', 'pond', 'shrine'].includes(v.id) ? 6.6 : 5.4) }, b);
    b.addEventListener('pointerenter', () => { clearTimeout(timer); say(i, true); }); b.addEventListener('pointerleave', () => say(cur)); b.addEventListener('click', () => onpick(i)); b.addEventListener('focus', () => b.matches(':focus-visible') && say(i, true)); b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onpick(i); } }); return b;
  });
  document.body.append(tag, nav);
  return { nav, tag, set(i, quiet) { stars[cur].classList.remove('now'); stars[cur].removeAttribute('aria-current'); cur = i; stars[i].classList.add('now'); stars[i].setAttribute('aria-current', 'true'); if (!quiet) say(i); } };
}
