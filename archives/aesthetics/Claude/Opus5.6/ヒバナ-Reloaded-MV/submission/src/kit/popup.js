// 冷漠引号通讯弹窗：全片同一枚。C2 完好弹出、镜尾被碾成猩红横痕并震裂两角；C5 带裂纹回扣；H3 召回后被红叉抹死。
// plate() 是它所在的浅冷灰测绘界面；popup() 是弹窗本体（卡片层 + 文字层）。坐标为画面像素。
import { lyric, mono } from '../core/type.js';
import { clamp, lerp, E, rng, TAU } from '../core/time.js';
import { hex } from '../core/gfx.js';
import { drawCracks, jag } from './shards.js';
import { crossGrid, ruler, ln } from './ui.js';
/** 弹窗默认尺寸；TX 台词中心相对卡片中心的纵向偏移 */
export const POP = { w: 1100, h: 308, size: 112, TX: -6 };
/** crush=1 时猩红横痕的半长（卡片坐标），C2 末瞬与 C3 初瞬从它接着咬长 */
export const SCAR = 170;
const LAMP = 49; // 右下指示灯中心到卡片右缘
const INK = '#12191e', mixc = (a, b, k) => { const p = hex(a), q = hex(b); return `rgb(${p.map((v, i) => Math.round(lerp(v, q[i], k) * 255)).join(',')})`; };

// 裂纹：右上、左下两角各一组。每组 = 一块错位的角片 + 从崩口射入卡面的近直裂线（硬脆板的裂法），相邻裂线间有短弦
const nets = new Map();
function brittle(seed, x, y, a0, a1, lens, w) {
  const R = rng(seed), segs = [], rays = []; let max = 0;
  lens.forEach((L, i) => { let a = lerp(a0, a1, (i + .5 + (R() - .5) * .3) / lens.length), px = x, py = y, d = 0; const pts = [[x, y, 0]]; while (d < L - 1) { const s = Math.min(L - d, 34 + R() * 96); a += (R() - .5) * .26; const nx = px + Math.cos(a) * s, ny = py + Math.sin(a) * s; segs.push([px, py, nx, ny, d, d + s, w * (1.05 - d / L * .8)]); px = nx; py = ny; d += s; pts.push([px, py, d]); } rays.push({ pts, L }); max = Math.max(max, d); });
  const on = (r, d) => { for (let i = 1; i < r.pts.length; i++) if (r.pts[i][2] >= d) { const p = r.pts[i - 1], q = r.pts[i], k = (d - p[2]) / (q[2] - p[2]); return [lerp(p[0], q[0], k), lerp(p[1], q[1], k)]; } return r.pts[r.pts.length - 1]; };
  for (let i = 0; i + 1 < rays.length; i++) for (const q of [.17, .40, .70]) if (R() < .78) { const m = Math.min(rays[i].L, rays[i + 1].L) * q * (.85 + R() * .3), A = on(rays[i], m), B = on(rays[i + 1], m * (.86 + R() * .3)); segs.push([...A, ...B, m, m + 50, w * .5]); }
  return { segs, max };
}
function cracksOf(w, h) {
  const key = w + 'x' + h; if (nets.has(key)) return nets.get(key); const X = w / 2, Y = h / 2;
  const mk = (seed, sx, sy, ax, ay, L0) => { const a = [sx * (X - ax), sy * Y], b = [sx * X, sy * (Y - ay)], j = jag(seed, a, b, 4, 7), hx = lerp(a[0], b[0], .5), hy = lerp(a[1], b[1], .5), A = Math.atan2(-sy, 0), B = Math.atan2(0, -sx), d = ((B - A + Math.PI * 3) % TAU) - Math.PI; return { sx, sy, j, chip: [[sx * X, sy * Y], ...j], net: brittle(seed + 3, hx, hy, A + d * .10, A + d * .97, L0, 2.6) }; };
  const T = mk(21, 1, -1, 150, 104, [150, 262, 420, 300]), B = mk(34, -1, 1, 196, 88, [130, 330, 470, 260]);
  T.far = brittle(41, T.net.segs[0][0], T.net.segs[0][1], Math.PI * .80, Math.PI * .97, [820, 640], 2.2); B.far = brittle(47, B.net.segs[0][0], B.net.segs[0][1], -Math.PI * .20, -Math.PI * .02, [560, 780], 2.2);
  const c = { T, B, main: [[-X, -Y], ...T.j, [X, Y], ...B.j] }; nets.set(key, c); return c;
}
const path = (c, p) => { c.beginPath(); p.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); };

/** 卡片底：原点在卡片中心 */
function body(c, o) {
  const { w, h } = o, X = w / 2, Y = h / 2, gr = c.createLinearGradient(X, -Y, -X * .4, Y); gr.addColorStop(0, '#f7fbfc'); gr.addColorStop(.55, '#edf4f6'); gr.addColorStop(1, '#dfe9ed'); c.fillStyle = gr; c.fillRect(-X, -Y, w, h);
  c.fillStyle = '#d9e4e9'; c.fillRect(-X, -Y, w, 34); c.strokeStyle = '#a3b8c2'; c.lineWidth = 1; c.beginPath(); c.moveTo(-X, -Y + 34.5); c.lineTo(X, -Y + 34.5); c.stroke();
  // 标题栏：发信方一栏是空的
  const m = { size: 12, color: '#5d7682', track: .12 }, y = -Y + 22; c.strokeStyle = '#5d7682'; c.lineWidth = 1.25; c.strokeRect(-X + 15.5, -Y + 12.5, 9, 9); mono(c, 'VOICE / 0032', -X + 38, y, m); mono(c, 'FROM', -X + 190, y, { ...m, color: '#8aa0ab' }); c.strokeStyle = '#8aa0ab'; c.lineWidth = 1; c.beginPath(); c.moveTo(-X + 236, y - 4); c.lineTo(-X + 330, y - 4); c.stroke();
  mono(c, '00:37.33', X - 58, y, { ...m, align: 'r' }); c.strokeStyle = '#5d7682'; c.lineWidth = 1.25; c.beginPath(); const q = X - 19, r = -Y + 17; c.moveTo(q - 5, r - 5); c.lineTo(q + 5, r + 5); c.moveTo(q + 5, r - 5); c.lineTo(q - 5, r + 5); c.stroke(); c.strokeStyle = '#a3b8c2'; c.lineWidth = 1; c.beginPath(); c.moveTo(X - 38.5, -Y); c.lineTo(X - 38.5, -Y + 34); c.stroke();
  // 直角引号：左上大、右下收
  const t = 9, L = 58, H = 74, ax = -X + 36, ay = -Y + 62, bx = X - 36, by = Y - 62; c.fillStyle = o.quote; c.fillRect(ax, ay, L, t); c.fillRect(ax, ay, t, H); c.fillRect(bx - L, by - t, L, t); c.fillRect(bx - t, by - H, t, H);
  c.strokeStyle = '#ffffff'; c.lineWidth = 1; c.strokeRect(-X + 2.5, -Y + 2.5, w - 5, h - 5); c.strokeStyle = '#7f98a4'; c.lineWidth = 1.5; c.strokeRect(-X + .75, -Y + .75, w - 1.5, h - 1.5);
}
/** 底部测绘进度条。p 0..1；stuck 卡死：读数停住、标头变红 */
function meter(c, o) {
  const { w, h, prog: p, stuck } = o, x0 = -w / 2 + 36, x1 = w / 2 - 98, y = h / 2 - 30, n = 60; c.strokeStyle = '#9fb3bd'; c.lineWidth = 1; c.beginPath(); c.moveTo(x0, y + .5); c.lineTo(x1, y + .5); for (let i = 0; i <= n; i++) { const x = Math.round(lerp(x0, x1, i / n)) + .5; c.moveTo(x, y); c.lineTo(x, y + (i % 10 ? 4 : 9)); } c.stroke();
  if (!o.warn) { c.strokeStyle = '#8aa0ab'; c.strokeRect(w / 2 - LAMP - 4.5, y - 4.5, 9, 9); }
  const x = lerp(x0, x1, p); c.fillStyle = o.quote; c.fillRect(x0, y - 1.5, x - x0, 3); c.fillStyle = stuck ? '#e3122a' : o.quote; c.fillRect(x - 1.5, y - 11, 3, 16); mono(c, p.toFixed(3).slice(1), x + (p > .9 ? -8 : 8), y - 5, { size: 11, color: stuck ? '#b3142a' : '#5d7682', align: p > .9 ? 'r' : 'l' });
}
/** 碾压：k 0..1 把台词与进度条向画心碾扁并染红；返回横痕半长（卡片坐标） */
function crushText(c, t, o, col) {
  const k = o.crush, e = E.inCubic(clamp(k / .8)), sx = lerp(1, .30, e), sy = lerp(1, .028, E.outCubic(clamp(k / .85))), y0 = POP.TX;
  c.save(); c.translate(0, y0); c.scale(sx, sy); c.translate(0, -y0); lyric(c, t, { id: o.id, text: o.text, times: o.times, x: 0, y: y0, size: o.size, weight: 600, align: 'c', track: .045, color: col, boxColor: '#7f9aa7', flash: k > 0 ? 0 : .05, life: .4, pop: .04 }); c.restore();
  if (k > 0) { c.save(); c.translate(0, lerp(0, y0 - (o.h / 2 - 30), e)); c.scale(sx, 1); c.fillStyle = col; c.fillRect(-(o.w / 2 - 36), o.h / 2 - 32, (o.w - 134) * o.prog, 4); c.restore();
    const q = clamp((k - .18) / .3); c.globalAlpha = q; c.fillStyle = col; const L = lerp(o.w / 2 - 40, SCAR, E.outCubic(clamp((k - .15) / .85))), H = lerp(64, 9, E.outCubic(clamp((k - .15) / .7))); c.fillRect(-L, y0 - H / 2, L * 2, H); c.globalAlpha = 1; }
}
/**
 * 弹窗。t 为全片绝对时刻（台词按 id 的唱词时刻出字；之后再画即为已出齐）。
 * o: x,y 中心；s 缩放；rot；w,h；size 台词字号；id|text+times；a 透明；
 *    fade 0..1 旧词退灰；crack 0..3 裂纹进度（1=两角震裂，2=向内爬满，3=贯穿）；prog 进度条 0..1；stuck 卡死；
 *    warn 0..1 右下猩红预警方块大小；ring 0..1 方块外环；crush 0..1 台词碾成横痕；tint:[r,g,b] 整体染暗；shadow 投影强度；flat=true 只画卡片不出字
 */
export function popup(g, t, o = {}) {
  o = { x: 960, y: 540, s: 1, rot: 0, w: POP.w, h: POP.h, size: POP.size, id: 'c2', a: 1, fade: 0, crack: 0, prog: 1, stuck: false, warn: 0, ring: 0, crush: 0, tint: null, shadow: 1, ...o }; if (o.text) o.id = null; if (o.a <= 0) return;
  const { w, h, s } = o, X = w / 2, Y = h / 2, K = o.crack > 0 ? cracksOf(w, h) : null, k1 = E.outExpo(clamp(o.crack)), k2 = clamp(o.crack - 1), k3 = clamp(o.crack - 2), quote = mixc(INK, '#9db0b9', o.fade), opt = { ...o, quote }, put = c => { c.translate(o.x, o.y); if (o.rot) c.rotate(o.rot); c.scale(s, s); };
  g.ink(c => {
    put(c); const shp = o.shadow; if (shp > 0) { c.fillStyle = `rgba(14,32,42,${.24 * shp})`; c.fillRect(-X - 13, -Y + 17, w, h); }
    if (!K) { body(c, opt); if (o.crush < .25) meter(c, opt); }
    else {
      const piece = (poly, dx, dy, r, cx, cy) => { c.save(); c.translate(dx, dy); if (r) { c.translate(cx, cy); c.rotate(r); c.translate(-cx, -cy); } if (dx || dy) { c.save(); c.translate(-4, 6); path(c, poly); c.fillStyle = 'rgba(14,32,42,.30)'; c.fill(); c.restore(); } path(c, poly); c.save(); c.clip(); body(c, opt); if (o.crush < .25) meter(c, opt); c.restore(); path(c, poly); c.strokeStyle = '#5f7984'; c.lineWidth = 1.1; c.stroke(); c.restore(); };
      piece(K.main, 0, 0, 0); piece(K.T.chip, 7 * k1 + 5 * k2, -6 * k1 - 5 * k2, .030 * k1 + .02 * k2, X, -Y); piece(K.B.chip, -8 * k1 - 5 * k2, 6 * k1 + 5 * k2, .024 * k1 + .02 * k2, -X, Y);
      c.save(); path(c, K.main); c.clip(); for (const q of [K.T, K.B]) { drawCracks(c, q.net, k1 * .72 + k2 * .28, { core: '#1c2931', edge: '#ffffff', ew: .8, off: [1.6, 1.8] }); if (k2 > 0) drawCracks(c, q.far, k2 * .55 + k3 * .45, { core: '#1c2931', edge: '#ffffff', ew: .8, off: [1.6, 1.8] }); } c.restore();
      const R = rng(9); for (let i = 0; i < 9; i++) { const q = i % 2 ? K.T : K.B, d = (12 + 46 * R()) * k1, a = Math.atan2(q.sy * .8, q.sx) + (R() - .5) * 1.5, r = 2.5 + 6 * R(), x = q.sx * (X - 50 * R()) + Math.cos(a) * d, y = q.sy * (Y - 34 * R()) + Math.sin(a) * d, b = R() * 6; path(c, [0, 1, 2].map(j => [x + Math.cos(b + j * 2.1) * r * (.6 + R() * .8), y + Math.sin(b + j * 2.1) * r])); c.fillStyle = '#e9f1f4'; c.fill(); c.strokeStyle = '#7f98a4'; c.lineWidth = 1; c.stroke(); }
    }
    if (o.warn > 0) { const q = lerp(7, 22, o.warn), x = X - LAMP, y = Y - 30; c.fillStyle = '#e3122a'; c.fillRect(x - q / 2, y - q / 2, q, q); if (o.ring > 0) { const r = lerp(60, 19, E.outExpo(o.ring)); c.globalAlpha = clamp(o.ring * 2); c.strokeStyle = '#e3122a'; c.lineWidth = 2; c.strokeRect(x - r, y - r, r * 2, r * 2); c.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(x + a * r, y + b * r); c.lineTo(x + a * (r + 9), y + b * (r + 9)); } c.stroke(); c.globalAlpha = 1; } }
  }, { a: o.a, mul: o.tint || undefined });
  if (o.flat) return; const k = o.crush, col = k > 0 ? mixc(INK, '#e3122a', clamp(k * 1.7)) : mixc(INK, '#93a7b1', o.fade);
  const bl = k > 0 && k < .8 ? 170 * Math.sin(Math.PI * k / .8) * s : 0, face = q => g.ink(c => { put(c); crushText(c, t, opt, col); }, q), q = { a: o.a, mul: o.tint || undefined };
  if (bl > 6) g.group(() => face({ blur: [bl, 0] }), { ...q, blur: [bl / 6, 0] }); else face(q);
}
/**
 * 弹窗所在的浅冷灰测绘界面（底材 + 点阵 + 标尺 + 边角微字 + 一对无墨压凹的巨引号）。
 * x,y 整幅位移；age 0..1 压沉发旧（H3）；light 斜光强度；slide 标尺滑动量 px；lines 线稿透明度
 */
export function plate(g, { x = 0, y = 0, age = 0, light = 1, slide = 0, lines = 1 } = {}) {
  g.gen(`uniform vec4 uO,uK; void main(){vec2 p=P-uO.xy;float n=vn(p*.62)*.5+vn(p*1.7)*.5-.5,m=fbm(p*.0021+4.)-.5;vec2 q=p-vec2(960.,540.);vec2 u=vec2(.7941,.6078);float v=dot(q,u);float pen=3.+S(-500.,700.,q.y-q.x*.4)*16.;float lit=S(-pen,pen,v+372.)*S(-pen,pen,418.-v);float gut=S(pen,-pen,abs(v-300.)-9.);lit*=1.-gut*.85;
    vec3 a=vec3(.735,.775,.797),b=vec3(.872,.905,.920);vec3 c=mix(a,mix(a,b,lit),uK.y);c*=1.+m*.07+n*.022+dot(q/960.,vec2(.045,-.075));c=mix(c,vec3(luma(c))*vec3(.50,.535,.555),uK.x);c*=1.-uK.x*(.18*S(.3,1.1,length(q/vec2(960.,540.)))+.16*(vn(p*.013)-.5));o=vec4(c,1.);}`, { uO: [x, y, 0, 0], uK: [age, light, 0, 0] }, 'over', 'pop.plate');
  const S = g.still('pop.plate', 1920, 1080, c => {
    crossGrid(c, 60, 180, 1860, 900, 60, 2.6, 1, 'rgba(70,96,110,.34)'); crossGrid(c, 60, 180, 1860, 900, 360, 8, 1, 'rgba(50,76,90,.75)');
    const m = { size: 12, color: '#5f7884', track: .14 }; for (const [x, w] of [[74, 196], [1636, 212]]) for (const y of [170, 890]) c.clearRect(x, y, w, 20); mono(c, 'SHEET 1 / 1', 82, 184, m); mono(c, 'GRID 60  /  TOL ±0.00', 82, 904, m); mono(c, 'X +0960   Y +0540', 1838, 184, { ...m, align: 'r' }); mono(c, 'REV. 00  —  NO REMARKS', 1838, 904, { ...m, align: 'r' });
    // 无墨压凹的巨引号：整张界面都被装在一对引号里（光从右上来，上沿与右沿落影、下沿与左沿吃光）
    const T = 40, L = 314, H = 324; for (const [x, y, k] of [[246, 236, 1], [1674, 844, -1]]) {
      const pt = [[0, 0], [L, 0], [L, T], [T, T], [T, H], [0, H]].map(([a, b]) => [x + a * k, y + b * k]); c.save(); path(c, pt); c.clip(); c.fillStyle = 'rgba(58,86,100,.10)'; c.fillRect(0, 0, 1920, 1080);
      c.shadowColor = 'rgba(30,54,68,.62)'; c.shadowBlur = 13; c.shadowOffsetX = -6; c.shadowOffsetY = 7; c.fillStyle = '#000'; c.beginPath(); c.rect(-200, -200, 2320, 1480); pt.forEach(([a, b], i) => i ? c.lineTo(a, b) : c.moveTo(a, b)); c.closePath(); c.fill('evenodd'); c.restore();
      c.lineWidth = 1.5; for (let i = 0; i < 6; i++) { const [a, b] = pt[i], [d, e] = pt[(i + 1) % 6]; c.strokeStyle = d - a + e - b > 0 ? 'rgba(48,76,90,.34)' : 'rgba(255,255,255,.95)'; c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); }
    }
  }, false);
  g.tex(S, { x: 960 + x, y: 540 + y, a: lines * (1 - age * .35) });
  g.ink(c => { c.translate(x, y); ruler(c, { x: 246, y: 844, len: 1080, dir: 'h', step: 12, major: 10, off: slide, s: 5, l: 12, side: -1, col: 'rgba(70,96,110,.55)', label: n => String(n / 10 * 5).padStart(3, '0'), size: 10, lcol: '#7f96a1' }); ln(c, 246, 844.5, 1326, 844.5, 1, 'rgba(70,96,110,.55)'); }, { a: lines * (1 - age * .35) });
}
