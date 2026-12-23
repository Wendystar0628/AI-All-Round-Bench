// 第一人称狙击镜界面（G7 / G8 / J10 同一套；K4 只取 reticle）。全部由参数决定，不存状态。
// 一次画全：scope(g, t, { cx, cy, r, mag, draw, lock, … }, () => { 画镜内世界，坐标仍是 1920×1080 画面坐标，准心 = (cx,cy) });
// 需要拆开用时：scopeView（镜筒+镜片光学） / reticle / lockBox / rangeBox / zoomRing / vital 各自独立。
import { clamp, lerp, n1, h2, E, inv, smooth } from '../core/time.js';
import { hex, C } from '../core/gfx.js';
import { mono, serif } from '../core/type.js';
import { dot, ring } from './ui.js';

const css = (a, b, k) => { const p = hex(a), q = hex(b); return `rgb(${p.map((v, i) => Math.round(lerp(v, q[i], clamp(k)) * 255)).join(',')})`; };
/** 三态色：lock 0 冷青 → 1 猩红，flash 叠冷白 */
export const lockColor = (lock = 0, flash = 0, c0 = C.cyan, c1 = C.red) => { const m = hex(c0).map((v, i) => lerp(lerp(v, hex(c1)[i], clamp(lock)), 1, clamp(flash))); return `rgb(${m.map(v => Math.round(v * 255)).join(',')})`; };

/** 屏息微晃：k=1 正常呼吸，0 锁死。加在镜内世界的位移上（准星不动、目标在动） */
export const sway = (t, k = 1, amp = 15) => ({ x: (Math.sin(t * 2.3 + .6) * .64 + n1(t * 1.6, 41) * .36) * amp * k, y: (Math.sin(t * 3.4 + 1.9) * .7 + n1(t * 1.9, 43) * .3) * amp * .8 * k, r: Math.sin(t * 1.7) * .0034 * k });
/** 开枪后坐：t0 起两三帧内整幅猛然上跳并微倾，之后极缓回落。返回 {x,y,r,z,v}，v=纵向速度(px)，可作方向模糊 */
export function recoil(t, t0, { up = 150, side = 20, tilt = .05, rise = .05, back = .9 } = {}) {
  const dt = t - t0; if (dt < -1e-4) return { x: 0, y: 0, r: 0, z: 1, v: 0 };
  const f = d => E.outCubic(clamp((d + 1 / 60) / rise)) * (1 - .62 * E.ioCubic(clamp((d - rise) / back))), k = f(dt), v = (k - f(dt - 1 / 60)) * up;
  return { x: side * k, y: -up * k, r: tilt * k, z: 1 + .035 * k, v };
}

const GLASS = {
  uv: 'vec2 dv=scr-uS.xy; float lv=length(dv)/uS.z; uv=(uS.xy+dv*(1.+uL.x*lv*lv*lv*lv))/vec2(1920.,1080.);',
  fx: `{vec2 d=scr-uS.xy; float L=length(d); vec2 n=d/max(L,1.); float l=L/uS.z, inr=1.-uS.w, q=l/inr;
   float e6=pow(sat(q),6.); vec2 ce=n*e6*uL.y/vec2(1920.,1080.); c=vec3(tx(uv+ce).r,c.g,tx(uv-ce).b)*uG.x;
   float sh=S(1.05,.64,length(d/(uS.z*inr)+uK.xy)); c*=mix(.04,1.,sh); c*=1.-uL.z*S(.28,1.02,q);
   vec2 nd=d/uS.z; float sw=dot(nd,vec2(.864,.503))-uL.w, sb=S(.20,.17,abs(sw)), se=(abs(sw)-.185)*uS.z/2.4; c+=(vec3(.60,.78,.84)*sb*.15*(.6+.4*sat(.5-nd.y))+vec3(.20,.86,.90)*exp(-se*se)*.6)*uK.z*S(1.,.9,q);
   float rf=S(.80,.985,q)*S(1.002,.99,q); c+=vec3(.22,.58,.64)*uG.z*rf*(pow(sat(dot(n,vec2(-.62,-.785))),4.)*.36+pow(sat(dot(n,vec2(.80,.60))),10.)*.18);
   float wall=S(inr-1.2/uS.z,inr+1.2/uS.z,l), gr=sat((l-inr)/uS.w); float hl=pow(sat(dot(n,vec2(-.56,-.83))),7.)*.66+pow(sat(dot(n,vec2(.64,.77))),14.)*.26+.035;
   float th=.5+.5*S(.35,.65,abs(fract(gr*3.)-.5)*2.); vec3 tb=vec3(.012,.015,.018)+vec3(.50,.66,.72)*hl*th*(1.-.7*gr); c=mix(c,tb,wall);
   float li=(l-inr)*uS.z; c+=vec3(.62,.84,.90)*exp(-li*li/1.7)*(.09+hl);
   float side=S(.80,.93,abs(n.x)); c+=uC*side*uK.w*(exp(-li*li/9.)*1.9+exp(-li*li/300.)*.30);
   float ou=S(1.-1.1/uS.z,1.+1.1/uS.z,l); c*=1.-ou; a=mix(1.,uG.y,ou);}`,
};
/**
 * 镜筒与镜片：把 world() 画的画面装进圆里。o:
 *  cx,cy,r 圆心与外缘半径；wall 镜筒壁厚(占 r)；black 镜外压黑 1/不画 0；gain 镜内明度；dist 边缘畸变；ca 边缘色散 px；vig 镜内暗角；
 *  eye:[x,y] 出瞳阴影偏移(±.2 内)；sweep:[位置 -1.2..1.2, 强度] 镜片斜扫反光；arc 镜筒口左右冷青光弧强度；coat 镀膜反光；blur 失焦 px
 */
export function scopeView(g, { cx = 960, cy = 540, r = 452, wall = .045, black = 1, gain = 1, dist = .09, ca = 5, vig = .42, eye = [0, 0], sweep = null, arc = 0, arcCol = C.cyan, coat = 1, blur = 0 } = {}, world) {
  let rt = g.toTex(world);
  if (blur > .6) { const b1 = g.toTex(() => g.tex(rt.texture, { screen: true, blur: [blur * 1.5, 0] })); g.free(rt); rt = g.toTex(() => g.tex(b1.texture, { screen: true, blur: [0, blur * 1.5] })); g.free(b1); }
  g.tex(rt.texture, { screen: true, uv: GLASS.uv, fx: GLASS.fx, u: { uS: [cx, cy, r, wall], uL: [dist, ca, vig, sweep ? sweep[0] : -9], uK: [eye[0], eye[1], sweep ? sweep[1] : 0, arc], uG: [gain, black, coat, 0], uC: hex(arcCol) } });
  g.free(rt);
}

const near = (x, y, av) => { let k = 1; if (av) for (const [ax, ay, ar, m = .1] of av) k = Math.min(k, lerp(m, 1, smooth(ar * .5, ar, Math.hypot(x - ax, y - ay)))); return k; };
/**
 * 分划（以 ctx 当前原点为准心）。黑色细十字 + 四根收尖粗桩 + 密位刻度 + 风偏点阵 + 中心点。
 *  draw 0..1 刻度自中心向外画出；cross 0..1 细十字与粗桩亮出；avoid:[[x,y,半径,最低透明]] 避让双眼；color/edge 线色与亮边（暗底可用浅色）
 */
export function reticle(c, { r = 430, draw = 1, cross = 1, color = '#050708', edge = 'rgba(224,240,244,.34)', dotColor = C.red, dotR = 3.6, dotGlow = 0, lw = 1.7, mil = .064, avoid = null, a = 1, tree = 1, num = 1, posts = 1, gap = .036 } = {}) {
  c.save(); c.globalAlpha = a; const G = r * gap, X = r * .56, M = r * mil, seg = (x0, y0, x1, y1, w) => {
    const L = Math.hypot(x1 - x0, y1 - y0), n = avoid ? Math.max(1, Math.ceil(L / 12)) : 1;
    for (let i = 0; i < n; i++) { const p = i / n, q = (i + 1) / n, ax = lerp(x0, x1, p), ay = lerp(y0, y1, p), bx = lerp(x0, x1, q), by = lerp(y0, y1, q); c.globalAlpha = a * near((ax + bx) / 2, (ay + by) / 2, avoid); for (const [s, lw2] of edge ? [[edge, w + 1.7], [color, w]] : [[color, w]]) { c.strokeStyle = s; c.lineWidth = lw2; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); } }
  };
  if (cross > 0) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const e = lerp(G, r * .965, cross); seg(dx * G, dy * G, dx * Math.min(e, X), dy * Math.min(e, X), lw);
    if (posts && e > X) { const w = r * .0125, a0 = X, a1 = X + r * .055, P = [[a0, 0], [a1, w], [e, w], [e, -w], [a1, -w]].map(([u, v]) => dx ? [u * dx, v] : [v, u * dy]); c.globalAlpha = a; c.beginPath(); P.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); if (edge) { c.strokeStyle = edge; c.lineWidth = 1.6; c.stroke(); } c.fillStyle = color; c.fill(); }
  }
  const N = Math.floor(X / M - .4), at = draw * (N + 1.5);
  for (let i = 1; i <= N; i++) { const k = E.outBack(clamp(at - i)); if (k <= 0) continue; const maj = i % 4 === 0, h = r * (maj ? .030 : i % 2 ? .010 : .017) * k, p = i * M; seg(p, -h, p, h, 1.4); seg(-p, -h, -p, h, 1.4); seg(-h, p, h, p, 1.4); if (i <= 6) seg(-h, -p, h, -p, 1.4);
    if (num && maj && k > .6) { c.globalAlpha = a * near(p, -h - 14, avoid) * .8; mono(c, String(i), p, -h - 6, { size: 11, align: 'c', color: edge || color }); mono(c, String(i), h + 7, p + 4, { size: 11, color: edge || color }); } }
  if (tree) for (let j = 1; j <= 3; j++) { const y = j * 2 * M; for (let i = 1; i <= j + 2; i++) { const k = clamp(at - 3 - j - i * .6); if (k <= 0) continue; for (const s of [-1, 1]) { const x = s * i * M; c.globalAlpha = a * .75 * k * near(x, y, avoid); dot(c, x, y, 2.1, edge || color); dot(c, x, y, 1.35, color); } } }
  c.globalAlpha = a; if (dotR > 0) { if (dotGlow > 0) { const q = c.createRadialGradient(0, 0, 0, 0, 0, dotR * 7); q.addColorStop(0, dotColor); q.addColorStop(1, 'rgba(0,0,0,0)'); c.globalAlpha = a * dotGlow * .55; c.fillStyle = q; c.fillRect(-dotR * 7, -dotR * 7, dotR * 14, dotR * 14); c.globalAlpha = a; } dot(c, 0, 0, dotR + 1.1, 'rgba(4,6,8,.85)'); dot(c, 0, 0, dotR, dotColor); }
  c.restore();
}
/** 四角锁定框：w,h 尺寸；k 亮出 0..1（自外收入）；shut 0..1 四边合死成整框；color 用 lockColor() */
export function lockBox(c, { x = 0, y = 0, w = 430, h = 500, len = 44, lw = 2.4, k = 1, shut = 0, color = C.cyan, a = 1, tag = '' } = {}) {
  if (k <= 0) return; c.save(); c.translate(x, y); const z = lerp(1.24, 1, E.outExpo(clamp(k))), W = w / 2 * z, H = h / 2 * z, lx = lerp(len, W, shut), ly = lerp(len, H, shut); c.globalAlpha = a * clamp(k * 3); c.lineCap = 'square';
  for (const [s, u] of [['rgba(4,7,9,.55)', lw + 2.4], [color, lw]]) { c.strokeStyle = s; c.lineWidth = u; c.beginPath(); for (const sx of [-1, 1]) for (const sy of [-1, 1]) { c.moveTo(sx * (W - lx), sy * H); c.lineTo(sx * W, sy * H); c.lineTo(sx * W, sy * (H - ly)); } c.stroke(); }
  c.fillStyle = color; for (const sx of [-1, 1]) c.fillRect(sx * W - 4, -4.5, 8, 9); for (const sy of [-1, 1]) c.fillRect(-4.5, sy * H - 4, 9, 8);
  if (tag) { c.globalAlpha *= .95; const tw = tag.length * 8.6 + 16; c.fillRect(-W - lw / 2, -H - 23, tw, 18); mono(c, tag, -W + 7, -H - 9.5, { size: 12, weight: 700, color: '#06090b' }); }
  c.restore();
}
/** 测距读数框：未锁时末位跳动，锁定后定格并亮实。x,y 左上角 */
export function rangeBox(c, t, { x = 0, y = 0, w = 176, h = 50, val = 412.6, k = 1, locked = 0, color = C.cyan, a = 1, lab = 'RNG', unit = 'M', seed = 3, jit = 2.6 } = {}) {
  if (k <= 0) return; c.save(); c.translate(x, y); c.globalAlpha = a * clamp(k * 2.5); c.fillStyle = 'rgba(5,8,10,.62)'; c.fillRect(0, 0, w * E.outExpo(clamp(k)), h); c.strokeStyle = color; c.lineWidth = 1.4; c.strokeRect(.7, .7, (w - 1.4) * E.outExpo(clamp(k)), h - 1.4);
  if (k > .35) { const f = Math.floor(t * 20), v = locked ? val : val + (h2(f, seed) - .5) * jit * 2; c.fillStyle = color; c.fillRect(0, 0, locked ? 7 : 3, h); mono(c, lab, 15, 19, { size: 11, color: '#b9c6cc', a: .85 }); mono(c, locked ? 'LOCK' : 'SEEK', 15, 38, { size: 11, color, weight: 700 }); mono(c, v.toFixed(1), w - 28, 35, { size: 27, align: 'r', color: '#eef5f7', weight: 700, track: 0 }); mono(c, unit, w - 9, 35, { size: 12, align: 'r', color: '#b9c6cc' }); }
  c.restore();
}
/**
 * 变焦环：与镜筒同心、立在圆外右侧的一段弧尺；转动时刻度滑过固定指针。mag 当前倍率（可为连续值，转动由调用者给缓动）
 * hot 0..1 换档瞬间提亮；big 倍率大字；foot 下方两行弹道读数 [str,str]；color 指针色
 */
export function zoomRing(c, { cx = 960, cy = 540, r = 452, mag = 8, off = 30, span = .66, oct = .40, hot = 0, color = C.cyan, col = '#8b979e', a = 1, big = true, foot = null, bx = 122 } = {}) {
  c.save(); c.translate(cx, cy); const R = r + off, at = v => (Math.log2(v) - Math.log2(mag)) * oct, vis = q => Math.pow(clamp(1 - Math.abs(q) / span), .7);
  c.globalAlpha = a * .5; ring(c, 0, 0, R, 1, col, -span, span); ring(c, 0, 0, R + 24, 1, col, -span * .9, span * .9);
  for (let i = 0; i <= 5 * 24; i++) { const v = Math.pow(2, i / 24), q = at(v), k = vis(q); if (k <= 0) continue; const maj = i % 12 === 0, md = i % 6 === 0, L = maj ? 20 : md ? 13 : 7; c.globalAlpha = a * k * (maj ? .95 : .55); c.strokeStyle = maj ? '#d5dde1' : col; c.lineWidth = maj ? 1.6 : 1; c.beginPath(); c.moveTo(Math.cos(q) * R, Math.sin(q) * R); c.lineTo(Math.cos(q) * (R + L), Math.sin(q) * (R + L)); c.stroke();
    if (maj) { c.save(); c.rotate(q); mono(c, v < 10 ? v.toFixed(1).replace('.0', '') : v.toFixed(0), R + 32, 5, { size: 14, color: '#c3ced3' }); c.restore(); } }
  c.globalAlpha = a; c.fillStyle = color; c.beginPath(); c.moveTo(R - 3, 0); c.lineTo(R - 17, -7.5); c.lineTo(R - 17, 7.5); c.closePath(); c.fill(); c.strokeStyle = color; c.lineWidth = 1.6 + hot * 1.4; c.beginPath(); c.moveTo(R, 0); c.lineTo(R + 58 + hot * 26, 0); c.stroke();
  if (big) { const X = R + bx; serif(c, mag.toFixed(1), X, -2, { size: 92, weight: 200, color: css('#d5dde1', '#ffffff', hot), sx: .84, track: -.03 }); mono(c, '×', X - 24, 6, { size: 20, color }); c.globalAlpha = a * .8; mono(c, 'MAGNIFICATION', X + 3, -56, { size: 11, color: col }); }
  if (foot) foot.forEach((s, i) => { c.globalAlpha = a * .85; mono(c, s, R + bx + 3, 66 + i * 23, { size: 13, color: '#9aa6ad' }); });
  c.restore();
}
const ECG = d => d < -.05 || d > .36 ? 0 : d < -.018 ? -.05 * Math.sin((d + .05) / .032 * Math.PI) : d < 0 ? lerp(-.16, 1, (d + .018) / .018) : d < .022 ? lerp(1, -.42, d / .022) : d < .05 ? lerp(-.42, 0, (d - .022) / .028) : d > .12 && d < .3 ? .17 * Math.sin((d - .12) / .18 * Math.PI) : 0;
/** 呼吸 / 心率线：右端是“此刻”，历史向左走。hold=屏息时刻（之后拉平），beats:[[时刻,强度]...]=心跳尖峰 */
export function vital(c, t, { x = 100, y = 880, w = 400, h = 46, sec = 1.7, hold = 1e9, beats = [], color = '#9fb0b7', hot = C.red, a = 1, label = true, from = -1e9 } = {}) {
  const amp = u => 1 - E.outCubic(inv(hold, hold + .1, u)), f = u => u < from ? 0 : (Math.sin(u * 4.3 + .4) * .62 + Math.sin(u * 8.6 + 1.3) * .13) * amp(u) + beats.reduce((s, [b, k]) => s + ECG(u - b) * k * 1.55, 0), held = t >= hold, last = beats.filter(b => t >= b[0] - .02).length > 0;
  c.save(); c.translate(x, y); c.globalAlpha = a * .28; c.strokeStyle = color; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); for (let i = 0; i <= 20; i++) { const q = w - ((i * .1 + (t % .1)) / sec) * w; if (q < 0) break; c.moveTo(q, h + 7); c.lineTo(q, h + (i % 5 ? 11 : 16)); } c.stroke();
  const n = Math.round(w / 1.5), py = i => -f(t - (1 - i / n) * sec) * h; c.lineJoin = 'round'; for (const [lw, al] of [[5, .13], [1.9, 1]]) { c.lineWidth = lw; const gr = c.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(120,140,148,0)'); gr.addColorStop(.35, color); gr.addColorStop(1, last ? hot : '#eef5f7'); c.strokeStyle = gr; c.globalAlpha = a * al; c.beginPath(); for (let i = 0; i <= n; i++) i ? c.lineTo(i / n * w, py(i)) : c.moveTo(0, py(0)); c.stroke(); }
  c.globalAlpha = a; dot(c, w, py(n), 4.2, last ? hot : '#eef5f7');
  if (label) { mono(c, last ? 'HR' : held ? 'HOLD' : 'RESP', 0, -h - 12, { size: 12, color: last ? hot : '#c3ced3', weight: 700 }); mono(c, last ? '118 BPM' : held ? 'BREATH 0.00' : 'BREATH ' + (.5 + .5 * f(t)).toFixed(2), w, -h - 12, { size: 12, color: '#8b979e', align: 'r' }); }
  c.restore();
}
/**
 * 整套狙击镜。o = scopeView 的参数 +
 *  jolt:{x,y,r,z,v}（recoil 的返回；镜内世界、分划、镜筒一起动，镜外读数不动）；draw,cross,avoid（分划）；mag,ringHot,foot（变焦环，ring:false 不画）；
 *  lock 0..1, flash 0..1；box:{w,h,k,shut,…}|null；range:{dx,dy,val,k,locked}|null；vital:{…}|null；ui 镜外读数透明度；over(c) 在镜内分划层上追加绘制（原点=准心）
 */
export function scope(g, t, o, world) {
  const { cx = 960, cy = 540, r = 452, wall = .045, jolt = null, draw = 1, cross = 1, avoid = null, lock = 0, flash = 0, box = null, range = null, mag = 8, ringHot = 0, foot = null, zoom = true, vital: vt = null, ui = 1, ret = {}, over = null } = o;
  const j = jolt || { x: 0, y: 0, r: 0, z: 1, v: 0 }, X = cx + j.x, Y = cy + j.y, lc = lockColor(lock, flash), inside = () => {
    scopeView(g, { ...o, cx: X, cy: Y, r: r * j.z, wall }, () => g.cam2({ cx, cy, x: j.x, y: j.y, r: j.r, z: j.z }, world));
    g.ink(c => { c.translate(X, Y); c.rotate(j.r); c.scale(j.z, j.z); c.beginPath(); c.arc(0, 0, r * (1 - wall) - 1, 0, 7); c.clip();
      reticle(c, { r: r * (1 - wall), draw, cross, avoid, dotColor: lc, dotGlow: Math.max(flash, .35 + lock * .5), ...ret }); if (box) lockBox(c, { color: lc, ...box }); if (range) rangeBox(c, t, { x: range.dx ?? -r * .66, y: range.dy ?? r * .47, color: lc, ...range, }); over?.(c); }, { screen: true });
  };
  if (Math.abs(j.v) > 3) g.group(inside, { blur: [0, j.v * .55] }); else inside();
  if (ui > 0 && (zoom || vt)) g.ink(c => { if (zoom) zoomRing(c, { cx, cy, r, mag, hot: ringHot, foot, a: ui, color: lc }); if (vt) vital(c, t, { a: ui, ...vt }); }, { screen: true });
}
