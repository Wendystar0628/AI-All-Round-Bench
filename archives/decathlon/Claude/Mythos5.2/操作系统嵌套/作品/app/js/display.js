/* 显示设备：把程序提交的二维显示列表（以及三维场景视图）绘制成界面。
   设备只按提交的内容绘制，不推进任何状态：相同的提交得到相同的画面。*/
(function (G) {
'use strict';
const NS = G.NS;
const FONT = '"Microsoft YaHei UI","Microsoft YaHei","Segoe UI","PingFang SC","Noto Sans SC",sans-serif';
const MONO = '"Cascadia Mono","Consolas","Microsoft YaHei UI",monospace';
const SH = ['none', '0 1px 4px rgba(10,16,40,.28)', '0 4px 14px rgba(10,16,40,.34)', '0 10px 34px rgba(8,12,34,.5)'];

// ---------------------------------------------------------------- 图标（自制矢量图标，24×24 网格）
const ICONS = {
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  file: 'M6 3h8l4 4v14H6z M14 3v4h4', doc: 'M6 3h8l4 4v14H6z M14 3v4h4 M9 12h6 M9 16h6',
  code: 'M8 8l-5 4 5 4 M16 8l5 4-5 4 M14 5l-4 14', sheet: 'M4 4h16v16H4z M4 10h16 M4 15h16 M10 4v16',
  play: 'F M7 4l13 8-13 8z', pause: 'F M7 4h3.5v16H7z M13.5 4H17v16h-3.5z', stop: 'F M6 6h12v12H6z',
  step: 'F M5 4l10 8-10 8z M17 4h2.5v16H17z', stepb: 'F M19 4L9 12l10 8z M4.5 4H7v16H4.5z',
  chart: 'M4 20V4 M4 20h16 M8 16v-5 M12 16V8 M16 16v-8',
  gear: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z M19.4 13.5l1.8 1-1.8 3.1-2-.7a7 7 0 0 1-1.7 1l-.4 2.1h-3.6l-.4-2.1a7 7 0 0 1-1.7-1l-2 .7-1.8-3.1 1.6-1.4a7 7 0 0 1 0-2l-1.6-1.4 1.8-3.1 2 .7a7 7 0 0 1 1.7-1l.4-2.1h3.6l.4 2.1a7 7 0 0 1 1.7 1l2-.7 1.8 3.1-1.6 1.4a7 7 0 0 1 0 2z',
  close: 'M6 6l12 12 M18 6L6 18', min: 'M6 17h12', max: 'M6 6h12v12H6z', restore: 'M8 9h10v10H8z M6 15V5h10',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M16 16l5 5', home: 'M3 11l9-8 9 8 M5 10v10h5v-6h4v6h5V10',
  trash: 'M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13', back: 'M15 5l-7 7 7 7', fwd: 'M9 5l7 7-7 7', up: 'M5 15l7-7 7 7', down: 'M5 9l7 7 7-7',
  reload: 'M20 12a8 8 0 1 1-2.5-5.8 M20 4v5h-5', plus: 'M12 5v14 M5 12h14', minus: 'M5 12h14', check: 'M5 12l5 5 9-10',
  cpu: 'M7 7h10v10H7z M10 3v4 M14 3v4 M10 17v4 M14 17v4 M3 10h4 M3 14h4 M17 10h4 M17 14h4',
  scene: 'M12 3l8 4v10l-8 4-8-4V7z M12 11v10 M4 7l8 4 8-4', cast: 'M3 8V5h18v14h-7 M3 12a7 7 0 0 1 7 7 M3 16a3 3 0 0 1 3 3 M3 20h.1',
  monitor: 'M3 5h18v11H3z M9 20h6 M12 16v4', start: 'F M4 4h7.2v7.2H4z M12.8 4H20v7.2h-7.2z M4 12.8h7.2V20H4z M12.8 12.8H20V20h-7.2z',
  grip: 'M5 19L19 5 M10 19L19 10 M15 19l4-4', save: 'M5 4h12l3 3v13H5z M8 4v6h8V4 M8 20v-6h8v6',
  helicopter: 'M3 5h18 M12 5v3 M6 13a5 4 0 0 1 5-5h3a4 4 0 0 1 4 4v3H7a4 3 0 0 1-1-2z M18 12h3.5 M8 20h9 M9.5 16.5V20 M15 16.5V20',
  loop: 'M17 3l3 3-3 3 M4 11V9a3 3 0 0 1 3-3h13 M7 21l-3-3 3-3 M20 13v2a3 3 0 0 1-3 3H4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  unlink: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7 M4 4l16 16',
  bell: 'M6 17v-6a6 6 0 0 1 12 0v6l2 2H4z M10 21h4', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7v5l3 2',
  calendar: 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4', timer: 'M12 6a8 8 0 1 0 0 16 8 8 0 0 0 0-16z M12 10v5l2 1 M9 2h6 M12 2v4',
  note: 'M5 4h14v12l-4 4H5z M15 20v-4h4', clipboard: 'M8 4h8v3H8z M6 5h12v16H6z', bars: 'M5 20V10 M12 20V4 M19 20v-7',
  line: 'M3 18l5-6 4 3 8-10', upload: 'M12 16V4 M7 9l5-5 5 5 M5 20h14', download: 'M12 4v12 M7 11l5 5 5-5 M5 20h14',
  camera: 'M4 8h4l2-3h4l2 3h4v11H4z M12 11a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', wind: 'M3 8h11a3 3 0 1 0-3-3 M3 12h16a3 3 0 1 1-3 3 M3 16h8',
  flag: 'M5 21V4 M5 4h12l-2 4 2 4H5', bolt: 'M13 3L5 14h6l-1 7 8-11h-6z', target: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  copy: 'M8 8h12v13H8z M5 16V3h12', paste: 'M8 4h8v3H8z M6 5h12v16H6z M9 12h6 M9 16h4', undo: 'M9 7L4 12l5 5 M4 12h10a6 6 0 0 1 0 12', redo: 'M15 7l5 5-5 5 M20 12H10a6 6 0 0 0 0 12',
  edit: 'M4 20l1-4L16 5l3 3L8 19z M14 7l3 3', globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M3 12h18 M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18',
  power: 'M12 3v9 M6.5 6.5a8 8 0 1 0 11 0', warn: 'M12 3l10 18H2z M12 10v5 M12 18v.4', info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 11v6 M12 7.2v.4',
  menu: 'M4 6h16 M4 12h16 M4 18h16', pin: 'M9 4h6l-1 6 3 3H7l3-3z M12 13v8', star: 'F M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  newfolder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M12 10v6 M9 13h6', newfile: 'M6 3h8l4 4v14H6z M14 3v4h4 M12 11v6 M9 14h6',
  rename: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4', sort: 'M7 4v16 M3 16l4 4 4-4 M17 20V4 M13 8l4-4 4 4', snap: 'M4 7h16v12H4z M4 7l3-3h10l3 3 M12 11v5 M9.5 13.5h5',
  fork: 'M7 4v6a4 4 0 0 0 4 4h2a4 4 0 0 0 4-4V4 M12 14v6 M5 4h4 M15 4h4', restore2: 'M4 12a8 8 0 1 0 2.5-5.8 M4 4v5h5 M12 8v4l3 2',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2'
};
function iconSvg(name, size, color, sw) {
  const d = ICONS[name] || ICONS.file; const fill = d.charAt(0) === 'F' && d.charAt(1) === ' ';
  const pathData = fill ? d.substring(2) : d;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.style.cssText = 'position:absolute;pointer-events:none;overflow:visible';
  const p = document.createElementNS(ns, 'path'); p.setAttribute('d', pathData);
  if (fill) { p.setAttribute('fill', color); p.setAttribute('stroke', color); p.setAttribute('stroke-linejoin', 'round'); p.setAttribute('stroke-width', '1.4'); }
  else { p.setAttribute('fill', 'none'); p.setAttribute('stroke', color); p.setAttribute('stroke-width', sw || 2); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round'); }
  svg.appendChild(p); return svg;
}

// ---------------------------------------------------------------- 壁纸（自制程序化风景）
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
function hashSeed(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function ridge(rnd, n, rough) { const pts = []; let h = 0.5; for (let i = 0; i <= n; i++) { h += (rnd() - 0.5) * rough; h = Math.min(0.95, Math.max(0.05, h)); pts.push(h); } return pts; }
function drawRidge(g, w, h, baseY, amp, rnd, color, rough, steps) {
  const pts = ridge(rnd, steps, rough); g.beginPath(); g.moveTo(0, h);
  for (let i = 0; i <= steps; i++) { const x = (i / steps) * w; const y = baseY - pts[i] * amp; if (i === 0) g.lineTo(x, y); else { const px = ((i - 1) / steps) * w, py = baseY - pts[i - 1] * amp; g.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2); } }
  g.lineTo(w, h); g.closePath(); g.fillStyle = color; g.fill();
}
const WALLS = {
  dawn: { sky: ['#1b2a5c', '#6a4a9c', '#e88a6b', '#ffd49a'], sun: [0.68, 0.46, '#fff0c8'], m: ['#4a3d78', '#3a3166', '#2a2552', '#1c1e3c'], lake: ['#e9a07a', '#3a3466'], tree: '#12172e' },
  alpine: { sky: ['#2f6fc4', '#6fb0ea', '#bfe3f7', '#f4fbff'], sun: [0.25, 0.3, '#ffffff'], m: ['#94b4cf', '#6c8fae', '#47688a', '#2d4a66'], lake: ['#a9d5ee', '#2d5f86'], tree: '#12304a', snow: true },
  dusk: { sky: ['#190f3a', '#51246b', '#c2456f', '#ff9a5c'], sun: [0.35, 0.5, '#ffd7a8'], m: ['#5d2a6b', '#431d58', '#2d1445', '#1b0c2d'], lake: ['#d9607a', '#2d1445'], tree: '#12081f' },
  forest: { sky: ['#0f3b4a', '#2f7e72', '#9fcf9a', '#f5efbd'], sun: [0.78, 0.4, '#fffbd2'], m: ['#4b9a73', '#357d5e', '#22604a', '#154236'], lake: ['#a5d8a5', '#1d5a46'], tree: '#0b2c26' },
  night: { sky: ['#050816', '#0b1636', '#162a5a', '#27447f'], sun: [0.78, 0.22, '#e8efff'], m: ['#243a68', '#1a2c52', '#101e3d', '#09132b'], lake: ['#5877b5', '#0b1a38'], tree: '#050b17', stars: true }
};
function drawLandscape(g, w, h, kind, seed) {
  const W = WALLS[kind] || WALLS.dawn; const rnd = mulberry(hashSeed(kind + seed));
  const sk = g.createLinearGradient(0, 0, 0, h * 0.7); W.sky.forEach((c, i) => sk.addColorStop(i / (W.sky.length - 1), c)); g.fillStyle = sk; g.fillRect(0, 0, w, h);
  if (W.stars) { for (let i = 0; i < 220; i++) { g.globalAlpha = 0.25 + rnd() * 0.75; g.fillStyle = '#fff'; const s = rnd() < 0.08 ? 2 : 1; g.fillRect(rnd() * w, rnd() * h * 0.55, s, s); } g.globalAlpha = 1; }
  const sx = W.sun[0] * w, sy = W.sun[1] * h * 0.62;
  const glow = g.createRadialGradient(sx, sy, 0, sx, sy, h * 0.55); glow.addColorStop(0, W.sun[2] + 'cc'); glow.addColorStop(0.18, W.sun[2] + '55'); glow.addColorStop(1, W.sun[2] + '00'); g.fillStyle = glow; g.fillRect(0, 0, w, h);
  g.fillStyle = W.sun[2]; g.beginPath(); g.arc(sx, sy, h * 0.045, 0, 7); g.fill();
  const horizon = h * 0.7;
  const layers = [[0.52, 0.34, 0.5, 18], [0.6, 0.26, 0.45, 22], [0.67, 0.2, 0.4, 26], [0.74, 0.12, 0.35, 30]];
  layers.forEach((L, i) => { drawRidge(g, w, h, h * L[0] + (h * 0.1), h * L[1], rnd, W.m[i], L[2], L[3]);
    if (W.snow && i < 2) { /* 雪线 */ g.globalAlpha = 0.35; g.fillStyle = '#fff'; g.fillRect(0, 0, 0, 0); g.globalAlpha = 1; } });
  // 湖面
  const lk = g.createLinearGradient(0, horizon, 0, h); lk.addColorStop(0, W.lake[0]); lk.addColorStop(1, W.lake[1]); g.fillStyle = lk; g.fillRect(0, horizon, w, h - horizon);
  g.globalAlpha = 0.28; for (let i = 0; i < 160; i++) { const y = horizon + 4 + Math.pow(rnd(), 1.7) * (h - horizon - 4); const ww = 20 + rnd() * 160 * (1 + (y - horizon) / h); g.fillStyle = W.sun[2]; g.fillRect(sx + (rnd() - 0.5) * ww * 1.5 - ww / 2, y, ww, 1.2); } g.globalAlpha = 1;
  // 前景松林
  for (let r = 0; r < 2; r++) for (let i = 0; i < 26; i++) {
    const x = (i / 25) * w * 1.1 - w * 0.05 + (rnd() - 0.5) * 30, th = h * (0.1 + rnd() * 0.12) * (r ? 1.25 : 0.85), by = horizon + (r ? h * 0.075 : h * 0.01);
    if (rnd() < 0.35) continue; g.fillStyle = W.tree; g.beginPath(); g.moveTo(x, by - th); g.lineTo(x - th * 0.22, by); g.lineTo(x + th * 0.22, by); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(x, by - th * 0.8); g.lineTo(x - th * 0.3, by - th * 0.15); g.lineTo(x + th * 0.3, by - th * 0.15); g.closePath(); g.fill();
  }
  g.fillStyle = W.tree; g.fillRect(0, h - h * 0.04, w, h * 0.04);
}
const SYSHUE = [212, 160, 38, 292, 352, 190];
function drawSysWall(g, w, h, kind, seed) { // 子系统壁纸：按层级换色的几何山脊 + 网格
  const L = parseInt(String(kind).replace('sys', ''), 10) || 0; const hue = SYSHUE[L % SYSHUE.length]; const rnd = mulberry(hashSeed('sys' + seed));
  const sk = g.createLinearGradient(0, 0, w, h); sk.addColorStop(0, 'hsl(' + hue + ',48%,16%)'); sk.addColorStop(0.55, 'hsl(' + (hue + 20) + ',52%,26%)'); sk.addColorStop(1, 'hsl(' + (hue + 50) + ',60%,38%)');
  g.fillStyle = sk; g.fillRect(0, 0, w, h);
  const gl = g.createRadialGradient(w * 0.7, h * 0.25, 0, w * 0.7, h * 0.25, h * 0.7); gl.addColorStop(0, 'hsla(' + (hue + 30) + ',90%,75%,.45)'); gl.addColorStop(1, 'hsla(' + hue + ',80%,50%,0)'); g.fillStyle = gl; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'hsla(' + hue + ',80%,80%,.10)'; g.lineWidth = 1; const step = Math.max(28, Math.round(w / 28));
  for (let x = 0; x < w; x += step) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y < h; y += step) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  for (let i = 0; i < 3; i++) drawRidge(g, w, h, h * (0.62 + i * 0.1), h * (0.28 - i * 0.05), rnd, 'hsla(' + (hue + i * 12) + ',40%,' + (14 - i * 3) + '%,' + (0.55 + i * 0.15) + ')', 0.45, 18 + i * 6);
  g.fillStyle = 'hsla(' + hue + ',70%,92%,.85)'; g.font = '700 ' + Math.max(14, Math.round(h * 0.05)) + 'px ' + FONT; g.textAlign = 'right'; g.fillText('L' + (L + 1) + ' · ' + seed, w - 16, h - 56);
}
function wallCanvas(w, h, kind, seed) {
  const key = kind + '|' + seed + '|' + w + 'x' + h; let c = wallCache.get(key); if (c) return c;
  c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  if (String(kind).startsWith('sys')) drawSysWall(g, w, h, kind, seed); else drawLandscape(g, w, h, String(kind).replace('root:', ''), seed || 'x');
  if (wallCache.size > 12) wallCache.delete(wallCache.keys().next().value); wallCache.set(key, c); return c;
}
const wallCache = new Map();

// ---------------------------------------------------------------- 显示设备
class Display {
  constructor(root) { this.root = root; this.insts = new Set(); this.hooks = {}; this.lastTick = 0; this.sendEvent = null; }
  mountFrame(sysId) { const el = document.createElement('div'); el.className = 'nos-frame'; el.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden'; const inst = new Inst(this, 'frame', sysId, null, el); this.insts.add(inst); inst.update(true); return el; }
  mountSurface(sysId, sid) { const el = document.createElement('div'); el.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden'; const inst = new Inst(this, 'surf', sysId, sid, el); this.insts.add(inst); inst.update(true); return el; }
  tick() { for (const inst of Array.from(this.insts)) { if (!inst.el.isConnected) { this.insts.delete(inst); continue; } inst.update(); } }
}
class Inst {
  constructor(disp, kind, sys, sid, el) { this.disp = disp; this.kind = kind; this.sys = sys; this.sid = sid; this.el = el; this.ver = -1; }
  update(force) {
    const dev = NS.devs.get(this.sys); if (!dev) { if (this.ver !== -2) { this.el.textContent = ''; this.ver = -2; } return; }
    const ver = this.kind === 'frame' ? dev.frameVer : (dev.sver && dev.sver.get(this.sid)) || 0;
    const ops = this.kind === 'frame' ? dev.frame : dev.surfaces.get(this.sid);
    if (ver === this.ver && !force) return; this.ver = ver;
    const ctx = { sys: this.sys, sid: this.kind === 'frame' ? 'frame' : this.sid, win: '', app: '', disp: this.disp };
    patchChildren(this.el, Array.isArray(ops) ? ops : [], ctx);
  }
}
function setStyle(el, st) { const p = el._st || (el._st = {}); for (const k in st) { if (p[k] !== st[k]) { p[k] = st[k]; el.style[k] = st[k]; } } }
function sigOf(op) { let s = ''; for (const k in op) { if (k === 'ch') continue; const v = op[k]; s += k + ':' + (typeof v === 'object' && v ? JSON.stringify(v) : v) + '|'; } return s; }
function patchChildren(parent, ops, ctx) {
  let i = 0;
  for (; i < ops.length; i++) {
    const op = ops[i]; if (!op || typeof op !== 'object') continue; let el = parent.children[i];
    if (el && el._t === op.t && (op.t !== 'in' || el._ml === !!op.ml)) { /* 复用 */ }
    else { const ne = create(op, ctx); if (el) parent.replaceChild(ne, el); else parent.appendChild(ne); el = ne; }
    const sig = sigOf(op) + (op.ch ? op.ch.length : '');
    if (el._sig !== sig) { el._sig = sig; apply(el, op, ctx); }
    if (op.t === 'g' && op.ch) { const c2 = (op.win || op.app) ? Object.assign({}, ctx, { win: op.win || ctx.win, app: op.app || ctx.app }) : ctx; patchChildren(el, op.ch, c2); }
  }
  while (parent.children.length > ops.length) parent.removeChild(parent.lastChild);
}
function create(op, ctx) {
  let el;
  switch (op.t) {
    case 'in': el = document.createElement(op.ml ? 'textarea' : 'input'); el._ml = !!op.ml; if (!op.ml) el.type = op.pw ? 'password' : 'text'; el.spellcheck = false; el.autocomplete = 'off'; hookInput(el, ctx); break;
    case 'l': case 'p': case 'i': el = document.createElement('div'); break;
    case 'v3': el = document.createElement('canvas'); break;
    case 'wall': el = document.createElement('canvas'); break;
    default: el = document.createElement('div');
  }
  el._t = op.t; el.style.position = 'absolute'; el.style.boxSizing = 'border-box'; return el;
}
function hookInput(el, ctx) {
  const send = (extra) => { const d = ctx.disp; if (!d.sendEvent) return; d.sendEvent(el._ctx.sys, el._ctx.sid, Object.assign({ k: 'text', id: el._key, v: el.value, ss: el.selectionStart, se: el.selectionEnd }, extra)); };
  el.addEventListener('input', () => { el._dirtyAt = performance.now(); send(); });
  el.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (el._ml && e.key === 'Tab') { e.preventDefault(); const s = el.selectionStart, t = el.selectionEnd; el.setRangeText('  ', s, t, 'end'); el._dirtyAt = performance.now(); send(); return; }
    if (e.key === 'Enter' && !el._ml) { e.preventDefault(); send({ enter: true }); }
    else if (e.key === 'Escape') { send({ esc: true }); el.blur(); }
    else if (el._ml && (e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) { e.preventDefault(); send({ save: true }); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { if (!el._ml) { e.preventDefault(); send({ arrow: e.key }); } }
  });
  el.addEventListener('keyup', (e) => { e.stopPropagation(); });
  el.addEventListener('focus', () => { const d = ctx.disp; if (d.sendEvent) d.sendEvent(el._ctx.sys, el._ctx.sid, { k: 'uifocus', id: el._key, v: true }); });
  el.addEventListener('blur', () => { const d = ctx.disp; if (d.sendEvent) d.sendEvent(el._ctx.sys, el._ctx.sid, { k: 'uifocus', id: el._key, v: false }); });
  el.addEventListener('wheel', (e) => { e.stopPropagation(); }, { passive: true });
}
function attrs(el, op, ctx) {
  if (op.id) { el.setAttribute('data-testid', op.id); el.setAttribute('data-system-id', ctx.sys); if (ctx.win) el.setAttribute('data-window-id', ctx.win); if (ctx.app && op.id !== 'app-window') el.setAttribute('data-app-id', ctx.app); }
  else if (el.hasAttribute('data-testid')) { el.removeAttribute('data-testid'); }
  if (op.win) { el.setAttribute('data-window-id', op.win); el.setAttribute('data-system-id', ctx.sys); }
  if (op.app) el.setAttribute('data-app-id', op.app);
  if (op.lb) { el.setAttribute('aria-label', op.lb); el.title = op.tip === false ? '' : (op.tip || ''); } else el.removeAttribute('aria-label');
  if (el._da) for (const k of el._da) el.removeAttribute('data-' + k);
  el._da = null;
  if (op.da) { el._da = Object.keys(op.da); for (const k of el._da) el.setAttribute('data-' + k, op.da[k]); }
}
function px(v) { return (typeof v === 'number' ? v : parseFloat(v) || 0) + 'px'; }
function apply(el, op, ctx) {
  attrs(el, op, ctx); el._ctx = ctx; el._id = op.id; el._key = op.key || op.id;
  const base = { left: px(op.x), top: px(op.y) };
  if (op.cur) base.cursor = op.cur; else base.cursor = '';
  if (op.o != null) base.opacity = String(op.o); else base.opacity = '';
  switch (op.t) {
    case 'r': {
      const st = Object.assign(base, { width: px(op.w), height: px(op.h), background: op.f || 'transparent', border: op.s ? (op.sw || 1) + 'px solid ' + op.s : 'none', borderRadius: px(op.rad || 0), boxShadow: SH[op.sh || 0] });
      setStyle(el, st); break;
    }
    case 't': {
      const st = Object.assign(base, { font: (op.b ? '700 ' : '400 ') + (op.sz || 13) + 'px/' + Math.round((op.sz || 13) * 1.3) + 'px ' + (op.mono ? MONO : FONT), color: op.c || '#000', whiteSpace: op.pre ? 'pre' : 'nowrap', textAlign: op.al === 'c' ? 'center' : op.al === 'r' ? 'right' : 'left',
        width: op.w != null ? px(op.w) : 'auto', height: op.h != null ? px(op.h) : 'auto', overflow: op.ell || op.w != null ? 'hidden' : 'visible', textOverflow: op.ell ? 'ellipsis' : 'clip', pointerEvents: 'none', textShadow: op.sh ? '0 1px 3px rgba(0,0,0,.75)' : 'none', lineHeight: op.h != null ? px(op.h) : Math.round((op.sz || 13) * 1.3) + 'px' });
      setStyle(el, st); if (el.textContent !== String(op.s)) el.textContent = op.s == null ? '' : String(op.s); break;
    }
    case 'l': {
      setStyle(el, { left: '0px', top: '0px', width: '0px', height: '0px', overflow: 'visible', pointerEvents: 'none' });
      const ns = 'http://www.w3.org/2000/svg'; if (!el._svg) { el._svg = document.createElementNS(ns, 'svg'); el._svg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible'; el._svg.setAttribute('width', 1); el._svg.setAttribute('height', 1); el._line = document.createElementNS(ns, 'line'); el._svg.appendChild(el._line); el.appendChild(el._svg); }
      const L = el._line; L.setAttribute('x1', op.x1); L.setAttribute('y1', op.y1); L.setAttribute('x2', op.x2); L.setAttribute('y2', op.y2); L.setAttribute('stroke', op.c || '#000'); L.setAttribute('stroke-width', op.sw || 1); L.setAttribute('stroke-linecap', 'round');
      if (op.dash) L.setAttribute('stroke-dasharray', op.dash); else L.removeAttribute('stroke-dasharray'); break;
    }
    case 'p': {
      setStyle(el, { left: px(op.x || 0), top: px(op.y || 0), width: '0px', height: '0px', overflow: 'visible', pointerEvents: 'none' });
      const ns = 'http://www.w3.org/2000/svg'; if (!el._svg) { el._svg = document.createElementNS(ns, 'svg'); el._svg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible'; el._svg.setAttribute('width', 1); el._svg.setAttribute('height', 1); el._path = document.createElementNS(ns, 'path'); el._svg.appendChild(el._path); el.appendChild(el._svg); }
      const P = el._path; P.setAttribute('d', op.d); P.setAttribute('fill', op.f || 'none'); P.setAttribute('stroke', op.s || 'none'); P.setAttribute('stroke-width', op.sw || 1); P.setAttribute('stroke-linejoin', 'round'); P.setAttribute('stroke-linecap', 'round'); break;
    }
    case 'i': {
      setStyle(el, { left: px(op.x), top: px(op.y), width: px(op.sz || 16), height: px(op.sz || 16), pointerEvents: 'none', opacity: op.o != null ? String(op.o) : '' });
      el.textContent = ''; el.appendChild(iconSvg(op.n, op.sz || 16, op.c || '#000', op.sw)); break;
    }
    case 'g': {
      setStyle(el, Object.assign(base, { width: op.w != null ? px(op.w) : '0px', height: op.h != null ? px(op.h) : '0px', overflow: op.clip ? 'hidden' : 'visible', borderRadius: op.rad ? px(op.rad) : '' })); break;
    }
    case 'in': {
      const dark = !!op.dark;
      setStyle(el, Object.assign(base, { width: px(op.w), height: px(op.h), font: (op.sz || 13) + 'px/' + Math.round((op.sz || 13) * 1.45) + 'px ' + (op.mono ? MONO : FONT), color: op.c || '#000', background: op.f || '#fff', border: op.s ? '1px solid ' + op.s : 'none', borderRadius: px(op.rad == null ? 6 : op.rad),
        padding: op.ml ? '6px 8px' : '0 8px', outline: 'none', resize: 'none', whiteSpace: op.ml ? 'pre' : 'normal', overflow: op.ml ? 'auto' : 'hidden', tabSize: 2, caretColor: op.cc || (dark ? '#fff' : '#1b2233') }));
      el.placeholder = op.ph || ''; el.readOnly = !!op.ro;
      const v = op.v == null ? '' : String(op.v);
      if (el.value !== v) { const recent = el._dirtyAt && (performance.now() - el._dirtyAt) < 400; if (!(document.activeElement === el && recent)) { const ss = el.selectionStart, se = el.selectionEnd; el.value = v; if (document.activeElement === el) { try { el.setSelectionRange(Math.min(ss, v.length), Math.min(se, v.length)); } catch (e) { } } } }
      if (op.ss != null && document.activeElement !== el) { try { el.setSelectionRange(op.ss, op.se == null ? op.ss : op.se); } catch (e) { } }
      if (op.foc && !el._foc) { el._foc = true; setTimeout(() => { try { el.focus({ preventScroll: true }); } catch (e) { } }, 0); } else if (!op.foc && el._foc) { el._foc = false; if (document.activeElement === el) el.blur(); }
      if (op.scr != null && el._ml && el._scr !== op.scr) { el._scr = op.scr; el.scrollTop = op.scr; }
      break;
    }
    case 'surf': case 'sysv': {
      setStyle(el, Object.assign(base, { width: px(op.w), height: px(op.h), overflow: 'hidden' }));
      const sys = op.sys || ctx.sys; const kind = op.t === 'sysv' ? 'frame' : 'surf'; const sid = op.t === 'sysv' ? null : op.sid; const key = kind + '|' + sys + '|' + sid;
      if (el._ikey !== key) { if (el._inst) { ctx.disp.insts.delete(el._inst); } el._ikey = key; el.textContent = ''; const inner = document.createElement('div'); inner.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden'; el.appendChild(inner); el._inst = new Inst(ctx.disp, kind, sys, sid, inner); ctx.disp.insts.add(el._inst); el._inst.update(true); }
      break;
    }
    case 'v3': {
      setStyle(el, Object.assign(base, { width: px(op.w), height: px(op.h), background: '#000' }));
      const w = Math.max(1, Math.round(op.w)), h = Math.max(1, Math.round(op.h)); if (el.width !== w) el.width = w; if (el.height !== h) el.height = h;
      el._v3 = { sys: op.sys || ctx.sys, key: op.key, cam: op.cam, w, h, q: op.q }; if (ctx.disp.on3d) ctx.disp.on3d(el); break;
    }
    case 'wall': {
      const w = Math.max(2, Math.round(op.w)), h = Math.max(2, Math.round(op.h)); setStyle(el, Object.assign(base, { width: px(op.w), height: px(op.h) }));
      if (el.width !== w || el.height !== h || el._wk !== op.kind + op.seed) { el.width = w; el.height = h; el._wk = op.kind + op.seed; const g = el.getContext('2d'); g.drawImage(wallCanvas(w, h, op.kind, op.seed), 0, 0); } break;
    }
  }
}
G.NOSDisplay = { Display, ICONS, iconSvg, wallCanvas, FONT, MONO, WALLS, drawLandscape };
})(window);
