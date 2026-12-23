/**
 * 图纸件（主歌的测绘 / 剖面 / 记录纸语言）。
 *   sheet(g,{c,ox,oy,z,fib,shade,grid:{s,k,a,b,lc,x,y},dots:{s,r,a,k,lc}})  随镜头走的纸面 + 方格 / 点阵，点阵每 k 格一枚小十字（图纸坐标原点落在画面 (ox,oy)，倍率 z）
 *   plan(g) → {lines,front}  密室建筑剖面线稿（世界坐标矩形 PLAN=[x,y,w,h]，心=原点，与 kit/heartcell.js 同一坐标）
 *   pulse(g,{cx,cy,z,waves:[{R,k,w}],inner})  心跳冲击波：读底图，把波前处的线条向外顶弯并染红
 *   feed(dt)/ecg(t,{…})→折线点  走纸心电；tape(g,{x,y,len,w,rot,k}) 白色修正带；stamp(g,{x,y,k,text}) 双线归档章；burr(g,{x,slant,k,cover,wash,seed}) 冷青扫描毛刺斜切
 */
import { hex, THREE } from '../core/gfx.js';
import { mono, serif } from '../core/type.js';
import { TAU } from '../core/time.js';
import { ln, ring, dot, poly, hatch, reg } from './ui.js';
const col = c => typeof c === 'string' ? hex(c) : c;

/** 纸面：冷白图纸 / 铁灰测绘页通用。所有纹理都长在纸上，推拉时与线稿同步 */
export function sheet(g, { c = '#dfe5e8', ox = 960, oy = 540, z = 1, fib = 1, shade = .10, sx = -.4, sy = -.6, grid = null, dots = null, blot = .06 } = {}) {
  const G = grid || {}, D = dots || {};
  g.gen(`uniform vec3 uC,uLc,uDc; uniform vec4 uO,uS,uG,uGo,uD; float gl(vec2 p,float s,float w){vec2 q=abs(fract(p/s+.5)-.5)*s*uO.z;float e=min(q.x,q.y);return S(w,w*.3,e);}
   void main(){vec2 p=(P-uO.xy)/uO.z;vec2 r=p+4000.;float n=vn(r*.75)*.5+vn(r*2.1)*.5-.5;float f=0.;for(int i=0;i<4;i++){float fi=float(i);vec2 q=r+fi*217.;vec2 w=vec2(vn(q*.011),vn(q*.011+9.))*90.;q=rot(fi*.83+.3)*(q+w)*vec2(.02,.31);f+=pow(vn(q),12.)*(.4+.6*vn(r*.02+fi*7.));}
   float m=fbm(r*.0024)-.5;vec2 s=(P-vec2(960.,540.))/960.;vec3 c=uC*(1.+n*.05*uO.w-f*.085*uO.w+m*uS.w+dot(s,uS.xy)*uS.z);
   if(uG.y>0.){vec2 q=p-uGo.xy;c=mix(c,uLc,sat(gl(q,uG.x,1.0)*uG.z+gl(q,uG.x*uG.y,1.35)*uG.w));}
   if(uD.x>0.){vec2 q=(fract(p/uD.x)-.5)*uD.x;float d=length(q)*uO.z;c=mix(c,uDc,S(uD.y+.6,uD.y-.6,d)*uD.z);vec2 q2=abs(fract(p/(uD.x*uD.w)+.5)-.5)*uD.x*uD.w*uO.z;c=mix(c,uDc,S(6.4,5.4,max(q2.x,q2.y))*S(1.1,.3,min(q2.x,q2.y))*min(1.,uD.z*1.35));}
   o=vec4(c,1.);}`, { uC: col(c), uLc: col(G.lc || '#5f6c74'), uDc: col(D.lc || '#8d99a0'), uO: [ox, oy, z, fib], uS: [sx, sy, shade, blot], uG: [G.s || 40, grid ? G.k || 5 : 0, G.a ?? .18, G.b ?? .3], uGo: [G.x || 0, G.y || 0, 0, 0], uD: [dots ? D.s || 40 : 0, D.r ?? 1.2, D.a ?? .5, D.k ?? 5] }, 'none', 'dr.sheet');
}

// ---------------------------------------------------------------- 密室剖面
export const PLAN = [-1240, -480, 2480, 1040]; const PS = 1.62, INK = '#12181c', MID = '#4c5a62', FINE = '#87949b', DIM = '#5f6d75', RED = '#e3122a';
/** 关键几何（右半，左半镜像）：in/out 墙内外皮，room 房间外墙内皮，roof/floor 楼板，door 门洞顶 */
export const SEC = { in: 382, a: 410, b: 424, out: 478, room: 1120, ext: 1164, top: -322, roof: -362, bot: 322, floor: 360, door: 24, step: 239 };
const concrete = (c, x, y, w, h, s = 1, gap = 11) => { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.fillStyle = '#eef2f4'; c.fillRect(x, y, w, h); hatch(c, x, y, w, h, gap, s * Math.PI / 4, 1.3, INK); c.restore(); c.strokeStyle = INK; c.lineWidth = 3.2; c.strokeRect(x, y, w, h); };
function room(c) { // 右侧房间：一点透视，消失点就是心
  const { out, room: X, bot: Y } = SEC, K = .56, ks = [1, .86, .755, .67, .61, K], q = (x, y, k) => [x * k, y * k], quad = (pts, f) => { poly(c, pts, true); c.fillStyle = f; c.fill(); };
  c.save(); c.beginPath(); c.rect(out, -Y, X - out, Y * 2); c.clip(); const gr = (x0, y0, x1, y1, a, b) => { const l = c.createLinearGradient(x0, y0, x1, y1); l.addColorStop(0, a); l.addColorStop(1, b); return l; };
  quad([[out, -Y], [X, -Y], q(X, -Y, K), [out, -Y * K]], gr(0, -Y, 0, -Y * K, '#ccd4d8', '#aab5bb')); quad([[out, Y], [X, Y], q(X, Y, K), [out, Y * K]], gr(0, Y, 0, Y * K, '#e8edef', '#b2bcc2')); quad([[X, -Y], [X, Y], q(X, Y, K), q(X, -Y, K)], gr(X, 0, X * K, 0, '#e3e9eb', '#b4bfc5')); quad([[out, -Y * K], [X * K, -Y * K], [X * K, Y * K], [out, Y * K]], gr(out, 0, X * K, 0, '#97a4ab', '#a9b4ba'));
  // 灯槽 + 其在地面的反光
  for (const [a, b] of [[600, 668], [838, 906]]) { quad([q(a, -Y, .97), q(b, -Y, .97), q(b, -Y, .585), q(a, -Y, .585)], '#ffffff'); poly(c, [q(a, -Y, .97), q(b, -Y, .97), q(b, -Y, .585), q(a, -Y, .585)], true); c.strokeStyle = MID; c.lineWidth = 1; c.stroke(); c.globalAlpha = .5; quad([q(a - 8, Y, .97), q(b + 8, Y, .97), q(b + 4, Y, .585), q(a - 4, Y, .585)], gr(0, Y, 0, Y * K, 'rgba(255,255,255,.1)', '#fff')); c.globalAlpha = 1; }
  c.strokeStyle = '#7d8a92'; c.lineWidth = .9; c.beginPath(); for (let x = out - 20; x <= X; x += 66) { c.moveTo(x, Y); c.lineTo(x * K, Y * K); c.moveTo(x, -Y); c.lineTo(x * K, -Y * K); } for (const k of ks) { c.moveTo(out, Y * k); c.lineTo(X * k, Y * k); c.moveTo(out, -Y * k); c.lineTo(X * k, -Y * k); c.moveTo(X * k, -Y * k); c.lineTo(X * k, Y * k); } for (const y of [-120, 0, 120, 220]) { c.moveTo(X, y); c.lineTo(X * K, y * K); } c.stroke();
  // 侧墙上的一扇通道门、管线
  const door = [q(X, -96, .86), q(X, -96, .72), q(X, Y, .72), q(X, Y, .86)]; quad(door, '#7f8d95'); poly(c, door); c.strokeStyle = INK; c.lineWidth = 2; c.stroke(); const pan = [q(X, -70, .845), q(X, -70, .735), q(X, 60, .735), q(X, 60, .845)]; quad(pan, '#cfd7da'); poly(c, pan, true); c.lineWidth = 1; c.stroke(); c.lineWidth = 3; c.strokeStyle = MID; c.beginPath(); for (const y of [-250, -236]) { c.moveTo(X, y); c.lineTo(X * K, y * K); } c.stroke();
  // 后墙：卷闸 + 编号框
  c.lineWidth = .9; c.strokeStyle = '#5d6b73'; c.beginPath(); for (let y = -Y * K + 16; y < Y * K; y += 13) { c.moveTo(out, y); c.lineTo(X * K - 14, y); } c.stroke(); c.lineWidth = 2; c.strokeStyle = MID; poly(c, [[X * K, -Y], [X * K, -Y * K], [X * K, Y * K]]); c.beginPath(); c.moveTo(X * K, -Y * K); c.lineTo(X * K, Y * K); c.moveTo(out, -Y * K); c.lineTo(X * K, -Y * K); c.moveTo(out, Y * K); c.lineTo(X * K, Y * K); c.moveTo(X * K, Y * K); c.lineTo(X, Y); c.moveTo(X * K, -Y * K); c.lineTo(X, -Y); c.stroke();
  // 静止的淡红扫描扇：指向门扇
  const D = [756, -96], f = c.createLinearGradient(D[0], 0, out, 0); f.addColorStop(0, 'rgba(227,18,42,.34)'); f.addColorStop(1, 'rgba(227,18,42,.10)'); quad([[D[0] - 16, D[1] + 8], [out, SEC.door], [out, Y]], f); c.save(); poly(c, [[D[0] - 16, D[1] + 8], [out, SEC.door], [out, Y]], true); c.clip(); c.strokeStyle = 'rgba(227,18,42,.45)'; c.lineWidth = 1; for (let i = 1; i < 9; i++) { c.beginPath(); c.arc(D[0], D[1], 40 + i * 42, 0, TAU); c.stroke(); } c.restore(); c.strokeStyle = 'rgba(227,18,42,.8)'; c.lineWidth = 1.3; for (const y of [SEC.door, Y]) { c.beginPath(); c.moveTo(D[0] - 16, D[1] + 8); c.lineTo(out, y); c.stroke(); }
  c.restore(); c.strokeStyle = INK; c.lineWidth = 3.2; c.beginPath(); c.moveTo(out, -Y); c.lineTo(X, -Y); c.moveTo(out, Y); c.lineTo(X, Y); c.stroke();
}
function door(c) { // 双墙 + 上下门栓锁死的厚门（右侧）
  const { in: I, a, b, out: O, top: T, bot: B, door: D } = SEC; c.fillStyle = INK; c.fillRect(I - 2, T, a - I + 2, D - T); concrete(c, b, T, O - b, D - T, 1); c.fillStyle = '#f3f6f7'; c.fillRect(a, T, b - a, D - T); c.strokeStyle = MID; c.lineWidth = 1.1; c.beginPath(); for (let y = T, i = 0; y <= D; y += 9, i++) { const x = i % 2 ? a + 2 : b - 2; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke();
  // 门洞与门扇
  c.fillStyle = '#f7fafb'; c.fillRect(I - 2, D, O - I + 2, B - D); c.fillStyle = INK; c.fillRect(I - 2, D - 9, O - I + 4, 9); const x0 = I + 6, x1 = O - 8; c.fillStyle = '#c3ccd1'; c.fillRect(x0, D + 6, x1 - x0, B - D - 10); c.save(); c.beginPath(); c.rect(x0, D + 6, x1 - x0, B - D - 10); c.clip(); hatch(c, x0, D, x1 - x0, B - D, 8, Math.PI / 4, .8, MID); hatch(c, x0, D, x1 - x0, B - D, 8, -Math.PI / 4, .8, MID); c.restore();
  c.fillStyle = INK; c.fillRect(x0, D + 6, 13, B - D - 10); c.fillRect(x1 - 13, D + 6, 13, B - D - 10); c.strokeStyle = INK; c.lineWidth = 2.6; c.strokeRect(x0, D + 6, x1 - x0, B - D - 10);
  // 竖向栓杆：上插楣、下插楼板
  const m = (x0 + x1) / 2; c.fillStyle = '#f7fafb'; c.fillRect(m - 8, D - 46, 16, B - D + 76); c.fillStyle = INK; c.fillRect(m - 5, D - 44, 10, B - D + 72); c.fillStyle = '#f7fafb'; for (const y of [D - 58, B + 4]) { c.fillRect(m - 13, y, 26, 24); } c.fillStyle = INK; for (const y of [D - 55, B + 7]) c.fillRect(m - 9, y, 18, 18); c.fillStyle = '#eef2f4'; c.strokeStyle = INK; c.lineWidth = 2.4; c.fillRect(m - 21, 146, 42, 62); c.strokeRect(m - 21, 146, 42, 62); ring(c, m, 177, 14, 2.4, INK); dot(c, m, 177, 5, INK); for (let i = 0; i < 6; i++) { const q = i / 6 * TAU; ln(c, m + Math.cos(q) * 5, 177 + Math.sin(q) * 5, m + Math.cos(q) * 14, 177 + Math.sin(q) * 14, 1.6, INK); }
  c.fillStyle = INK; c.fillRect(O - 8, 171, 16, 12); c.fillRect(O + 5, 140, 7, 74); // 手轮侧影
}
/** 线稿两层：lines 在三维密室之下，front（黑墙与楼板标尺）压在三维密室边缘之上 */
export function plan(g) {
  const [X, Y, Wd, Ht] = PLAN, mk = (k, fn) => g.still(k, Math.round(Wd * PS), Math.round(Ht * PS), c => { c.scale(PS, PS); c.translate(-X, -Y); c.lineJoin = 'miter'; fn(c); }), both = (c, fn) => { for (const s of [-1, 1]) { c.save(); c.scale(s, 1); fn(c, s); c.restore(); } };
  const lines = mk('dr.plan.lines', c => {
    // 轴线与轴号
    c.setLineDash([26, 6, 3, 6]); for (const x of [-1142, -430, 0, 430, 1142]) ln(c, x, -404, x, 372, 1, '#8b98a0'); ln(c, -1230, 0, 1230, 0, 1, '#aab5bb'); c.setLineDash([]); [-1142, -430, 0, 430, 1142].forEach((x, i) => { c.fillStyle = '#f1f5f6'; c.beginPath(); c.arc(x, -420, 15, 0, TAU); c.fill(); ring(c, x, -420, 15, 1.6, INK); serif(c, 'ABCDE'[i], x, -420, { size: 18, weight: 600, align: 'c', color: INK }); });
    both(c, room);
    // 尺寸线
    for (const [a, b, s] of [[-1142, -430, '7 120'], [430, 1142, '7 120']]) { ln(c, a, -388, b, -388, 1.1, DIM); for (const x of [a, b]) ln(c, x - 7, -381, x + 7, -395, 2, INK); mono(c, s, (a + b) / 2, -394, { size: 15, color: DIM, align: 'c' }); }
    // 标高
    for (const [x, y, s, d] of [[-1050, -362, '+3.620', 1], [1050, -362, '+3.620', -1]]) { poly(c, [[x, y], [x - 8, y - 11], [x + 8, y - 11]], true); c.fillStyle = INK; c.fill(); ln(c, x, y - 11, x + d * 78, y - 11, 1.1, INK); mono(c, s, x + d * 14, y - 15, { size: 14, color: INK, align: d > 0 ? 'l' : 'r' }); }
    // 图签
    c.save(); c.translate(792, 384); c.fillStyle = '#e9eef0'; c.fillRect(0, 0, 330, 116); c.strokeStyle = INK; c.lineWidth = 2.2; c.strokeRect(0, 0, 330, 116); ln(c, 0, 46, 330, 46, 1.2, INK); ln(c, 0, 80, 330, 80, 1.2, INK); ln(c, 216, 0, 216, 80, 1.2, INK); ln(c, 112, 46, 112, 80, 1.2, INK); serif(c, '密室剖面', 14, 24, { size: 27, weight: 900, color: INK, track: .06 }); mono(c, 'C–C', 148, 30, { size: 16, color: INK, track: .1 }); serif(c, '0262', 230, 24, { size: 30, weight: 200, color: INK, track: .02 }); mono(c, 'SCALE 1:50', 12, 68, { size: 13, color: DIM }); mono(c, 'LOCK 2/2', 126, 68, { size: 13, color: DIM }); mono(c, 'CHAIN 3/3', 230, 68, { size: 13, color: DIM }); mono(c, 'APPROVED BY', 12, 103, { size: 13, color: DIM }); ln(c, 118, 106, 316, 106, 1.2, INK); c.restore();
    // 图例 + 比例尺
    c.save(); c.translate(-1122, 384); for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#f4f7f8' : INK; c.fillRect(i * 40, 0, 40, 9); } c.strokeStyle = INK; c.lineWidth = 1.3; c.strokeRect(0, 0, 240, 9);['0', '1', '2', '3 m'].forEach((s, i) => mono(c, s, i * 80, 27, { size: 13, color: DIM, align: i ? 'c' : 'l' })); concrete(c, 0, 50, 40, 26, 1, 8); mono(c, 'CONCRETE', 52, 68, { size: 13, color: DIM }); c.fillStyle = INK; c.fillRect(0, 88, 40, 26); mono(c, 'SEALED', 52, 106, { size: 13, color: DIM }); c.fillStyle = 'rgba(227,18,42,.22)'; c.fillRect(170, 50, 40, 26); c.strokeStyle = RED; c.lineWidth = 1; c.strokeRect(170, 50, 40, 26); mono(c, 'WATCH', 222, 68, { size: 13, color: DIM }); c.strokeStyle = INK; c.lineWidth = 1.6; c.strokeRect(170, 88, 40, 26); ln(c, 170, 114, 210, 88, 1.6, INK); ln(c, 170, 88, 210, 114, 1.6, INK); mono(c, 'NO EXIT', 222, 106, { size: 13, color: DIM }); c.restore();
    for (const x of [-1196, 1196]) reg(c, x, 440, 10, 1.1, DIM);
    // 房间编号
    mono(c, 'L–02', -1098, -286, { size: 17, color: INK, weight: 700 }); mono(c, 'R–03', 1098, -286, { size: 17, color: INK, weight: 700, align: 'r' });
  });
  const front = mk('dr.plan.front', c => {
    const { out: O, room: R, ext: X1, roof: T0, top: T, bot: B, floor: F } = SEC; both(c, door); both(c, () => { concrete(c, O, T0, X1 - O, T - T0, 1); concrete(c, R, T, X1 - R, B - T, 1); });
    c.fillStyle = INK; c.fillRect(-O, T0, O * 2, T - T0 + 2); c.fillRect(X, B - 2, Wd, F - B + 2); // 顶板 / 通长楼板 = 黑
    c.fillStyle = '#f7fafb'; for (const s of [-1, 1]) { const m = s * ((SEC.in + 6 + O - 8) / 2); c.fillRect(m - 13, B + 4, 26, 24); c.fillStyle = INK; c.fillRect(m - 9, B + 7, 18, 18); c.fillStyle = '#f7fafb'; }
    // 刻度：顶板（密室净宽）与楼板标尺，白刻在黑上
    c.strokeStyle = '#dfe6e9'; c.lineWidth = 1.3; c.beginPath(); for (let i = -20; i <= 20; i++) { const x = i * SEC.step / 10; if (Math.abs(x) > O - 6) continue; c.moveTo(x, T - 3); c.lineTo(x, T - (i % 10 === 0 ? 24 : i % 5 === 0 ? 17 : 10)); } for (let i = -51; i <= 51; i++) { const x = i * SEC.step / 10; if (Math.abs(Math.abs(x) - 429) < 17) continue; c.moveTo(x, F); c.lineTo(x, F - (i % 10 === 0 ? 22 : i % 5 === 0 ? 15 : 9)); } c.stroke();
    // 地基：土壤符号
    c.strokeStyle = MID; c.lineWidth = 1.4; c.beginPath(); for (const s of [-1, 1]) for (let x = 640; x < 1240; x += 62) for (let k = 0; k < 3; k++) { c.moveTo(s * (x + k * 8), F + 2); c.lineTo(s * (x + k * 8 - 13), F + 15); } c.stroke();
  });
  return { lines, front };
}
/** 线稿无人机（侧视）：以 (0,0) 为机身中心，宽约 170 */
export function drone(c, x, y, s = 1, flip = 1) {
  c.save(); c.translate(x, y); c.scale(s * flip, s); c.strokeStyle = INK; c.lineJoin = 'round'; const f = (p, fill, w = 2) => { poly(c, p, true); c.fillStyle = fill; c.fill(); c.lineWidth = w; c.stroke(); };
  f([[-78, -9], [78, -9], [78, -4], [-78, -4]], '#eef2f4', 1.6); f([[-34, -13], [-18, -24], [22, -24], [38, -11], [34, 9], [18, 15], [-20, 15], [-36, 6]], '#f7fafb', 2.4); ln(c, -34, -2, 36, -2, 1.1); ln(c, -18, -24, -12, -2, 1); ln(c, 22, -24, 16, -2, 1);
  for (const X of [-78, 78]) { f([[X - 7, -20], [X + 7, -20], [X + 7, 2], [X - 7, 2]], '#dfe5e8', 1.8); ln(c, X, -20, X, -27, 2.4); c.lineWidth = 1.2; c.beginPath(); c.ellipse(X, -28, 40, 3.4, 0, 0, TAU); c.fillStyle = 'rgba(18,24,28,.12)'; c.fill(); c.stroke(); }
  f([[-20, 15], [-30, 30], [-14, 30], [-8, 15]], '#dfe5e8', 1.6); ln(c, 14, 15, 26, 32, 1.6); ln(c, -30, 31, -40, 31, 1.6); ln(c, 20, 33, 36, 33, 1.6); ring(c, -30, 6, 9, 2.4, INK); dot(c, -30, 6, 4.4, RED); c.restore();
}
/**
 * 心跳冲击波。waves：至多 5 道 {R 波前半径, k 强度(px，图纸单位), w 波宽}；inner 半径以内只加红光、不弯折（三维密室）。
 */
export function pulse(g, { cx, cy, z = 1, waves, inner = 350, tint = 1 }) {
  const W = waves.filter(w => w.k > .15 && w.R > 0).slice(0, 5); if (!W.length) return; const A = []; for (let i = 0; i < 5; i++) { const w = W[i]; A.push(new THREE.Vector4(w ? w.R : -1e4, w ? w.k : 0, w ? w.w : 1, w ? w.r ?? 1 : 0)); }
  g.pass(`uniform vec4 uW[5],uO; uniform float uTk; void main(){vec2 p=(P-uO.xy)/uO.z;float l=length(p)+1e-3;vec2 d=p/l;float of=0.,sh=0.,fr=0.,li=0.,gl=0.;for(int i=0;i<5;i++){float x=(l-uW[i].x)/uW[i].z;float e=exp(-x*x*1.6);float k=uW[i].y;of+=e*k;sh+=-x*e*k*.034;fr+=e*uW[i].w;li+=exp(-pow((l-uW[i].x)*uO.z/2.1,2.))*uW[i].w;float b=(uW[i].x-l)/uW[i].z;gl+=S(-.05,.10,b)*exp(-max(b,0.)*1.1)*uW[i].w;}
   float m=S(uO.w-22.,uO.w+46.,l);vec4 b=src(P-d*of*m*uO.z);vec3 c=b.rgb;float lum=luma(c);float paper=S(.35,.8,lum);vec3 red=vec3(.89,.07,.165);
   c*=1.+sh*dot(d,vec2(.55,.83))*m*paper;c=mix(c,red*(.85+.4*lum),sat(fr)*(1.-paper)*m*.92*uTk);c*=mix(vec3(1.),vec3(1.,.70,.72),sat(gl)*.55*m*paper*uTk);c=mix(c,red,sat(li)*m*.9*uTk);
   c+=vec3(1.,.05,.09)*(sat(li)*1.1+gl*.30)*(1.-m)*uTk;o=vec4(c,1.);}`, { uW: A, uO: [cx, cy, z, inner], uTk: tint }, 'dr.pulse');
}
/** 稿纸字格 */
export function cell(c, x, y, w, h, { a = 1, lw = 1.2, col = MID, k = 1 } = {}) { c.save(); c.globalAlpha *= a; c.strokeStyle = col; c.lineWidth = lw; const H = h * k; c.strokeRect(x - w / 2, y + h / 2 - H, w, H); if (k > .6) { c.globalAlpha *= .55; c.lineWidth = .9; c.setLineDash([5, 5]); c.beginPath(); c.moveTo(x, y - h / 2 + 5); c.lineTo(x, y + h / 2 - 5); c.moveTo(x - w / 2 + 5, y); c.lineTo(x + w / 2 - 5, y); c.stroke(); } c.restore(); }
/** 尺寸括线 + 注记：k 0→1 自中点向两端拉开 */
export function brace(c, x0, x1, y, s, k, { color = INK, lw = 1.6, size = 15, weight = 400 } = {}) { if (k <= 0) return; const m = (x0 + x1) / 2, h = (x1 - x0) / 2 * Math.min(1, k); c.save(); c.font = `${weight} ${size}px "HB Mono"`; const tw = c.measureText(s).width / 2 + s.length * size * .06 + 12, g0 = Math.min(h, tw); c.strokeStyle = color; c.lineWidth = lw; c.beginPath(); c.moveTo(m - h, y); c.lineTo(m - g0, y); c.moveTo(m + g0, y); c.lineTo(m + h, y); c.stroke(); c.lineWidth = lw * 1.6; c.beginPath(); for (const q of [-1, 1]) { c.moveTo(m + q * h, y - 9); c.lineTo(m + q * h, y + 9); } c.stroke(); if (k > .5) mono(c, s, m, y + size * .36, { size, color, align: 'c', weight, track: .12 }); c.restore(); }
// ---------------------------------------------------------------- 走纸心电
/** 走纸位移（px）：起速 v0 指数落到 v1 */
export const feed = (dt, v0 = 1400, v1 = 620, k = 1.9) => dt <= 0 ? 0 : v1 * dt + (v0 - v1) / k * (1 - Math.exp(-k * dt));
const QRS = [[0, 0], [.008, .10], [.016, -.20], [.028, 1], [.044, -.66], [.058, .20], [.068, 0], [.086, 0], [.100, .13], [.118, 0]];
const wave = u => { if (u <= 0 || u >= .118) return 0; for (let i = 1; i < QRS.length; i++) if (u < QRS[i][0]) { const [a, x] = QRS[i - 1], [b, y] = QRS[i]; return x + (y - x) * (u - a) / (b - a); } return 0; };
/** 心电折线点：写头在 head，纸向左走；S(t) 走纸位移，beats [[时刻,幅度px]]，画到 x0 为止 */
export function ecg(t, { head = 1640, y = 540, x0 = 0, S, beats, t0 }) {
  const out = [], St = S(t), T = new Set([t]); for (let q = t; q > t0; q -= .02) T.add(q); for (const [b] of beats) for (const [u] of QRS) if (b + u < t && b + u > t0) T.add(b + u); T.add(t0);
  for (const q of [...T].sort((a, b) => b - a)) { const x = head - (St - S(q)); let v = 0; for (const [b, A] of beats) v += A * wave(q - b); out.push([x, y - v]); if (x < x0) break; } return out;
}
/** 白色修正带：k 0→1 自左向右刷过；[x,y] 左端中点，len 长，w 宽，rot 微斜 */
export function tape(g, { x, y, len, w = 100, rot = -.03, k = 1, seed = 1 }) {
  if (k <= 0) return; g.gen(`uniform vec4 uA,uB; void main(){vec2 q=P-uA.xy;q=rot(uB.x)*q;float L=uA.z*uB.y;float n=vn(vec2(q.x*.02,uB.z));float e=min(q.y+uA.w*.5-(vn(vec2(q.x*.018,3.+uB.z))-.5)*1.2,uA.w*.5-q.y-(vn(vec2(q.x*.021,9.+uB.z))-.5)*1.2);float en=vn(vec2(q.y*.09,uB.z*5.))*7.+vn(vec2(q.y*.5,uB.z))*3.5;float a=S(-.6,.6,e)*S(0.,1.5,q.x-en*.6)*S(1.5,0.,q.x-L+en*.5);
    float sh=S(26.,0.,-e)*S(-26.,8.,q.x)*S(14.,-20.,q.x-L);vec2 g2=vec2(vn(q*vec2(.012,.34)),vn(q*vec2(.05,1.3)));float lit=.955+.05*(g2.x-.5)+.05*(g2.y-.5)-.05*S(8.,0.,e)+.04*S(.0,-24.,q.y);lit-=.10*exp(-pow((q.x-L+5.)/3.,2.))*step(uB.y,.999);float sd=(1.-a)*S(20.,0.,length(max(vec2(max(-q.x,q.x-L),abs(q.y+0.-7.)-uA.w*.5),0.)))*.34;vec3 c=vec3(.955,.975,.985)*lit;o=vec4(c*a,a+sd);}`, { uA: [x, y, len, w], uB: [rot, k, seed, 0] }, 'over', 'dr.tape');
}
/** 双线归档章：竖排两字 + 双线框。k 0→1 压印（先大后实），印面有缺墨 */
export function stamp(g, { x, y, k = 1, text = '归档', w = 150, h = 262, rot = -.08, c = '#e9eff1', no = 'No. 0262', a = 1, ground = null }) {
  if (k <= 0) return; const tx = g.still('dr.stamp.' + text + w, w * 2 + 40, h * 2 + 40, q => { q.scale(2, 2); q.translate(10, 10); q.strokeStyle = q.fillStyle = '#fff'; q.lineWidth = 7; q.strokeRect(4, 4, w - 8, h - 8); q.lineWidth = 2; q.strokeRect(13, 13, w - 26, h - 26); [...text].forEach((ch, i) => { serif(q, ch, w / 2, 20 + (h - 62) * (i + .5) / text.length, { size: Math.min(w - 40, (h - 62) / text.length), weight: 900, align: 'c', color: '#fff' }); }); q.fillRect(20, h - 42, w - 40, 2); mono(q, no, w / 2, h - 22, { size: 13.5, weight: 700, align: 'c', color: '#fff', track: .1 }); }), s = k < 1 ? 1.75 - .75 * (1 - Math.pow(1 - k, 3)) : 1, C = col(c);
  if (ground) g.tex(g.blank, { x, y, w: w - 6, h: h - 6, s, rot, a: a * k * .88, fx: 'c=uGc;a=1.;', u: { uGc: col(ground) } }); g.tex(tx, { x, y, w: w + 20, h: h + 20, s, rot, a: a * (k < 1 ? .55 + .45 * k : 1), fx: 'float n=fbm(vUv*vec2(9.,15.)+3.);float n2=vn(vUv*vec2(190.,330.));float ink=S(.23,.42,n+.22*n2)*(.80+.30*n2);ink*=mix(1.,.55,S(.62,.95,vUv.x+vUv.y*.35-.25));c=uSc*a*ink;a*=ink;', u: { uSc: C } });
}
/** 冷青扫描毛刺斜切：带心 x（在 y=540 处），右侧=已切掉的一侧。k 亮度，cover 右侧盖成炭黑，wash 深青横向毛刺洗屏 */
export function burr(g, { x, slant = .34, k = 1, cover = 1, wash = 1, w = 74, seed = 0, c0 = '#0b1013' }) {
  g.pass(`uniform vec4 uA,uB; uniform vec3 uC0; void main(){vec2 p=P;float s=uB.z;float r1=floor(p.y/3.),r2=floor(p.y/9.),r3=floor(p.y/31.);float hA=h21(vec2(r1,s)),hB=h21(vec2(r2,s+11.)),hC=h21(vec2(r3,s+23.));float xb=uA.x+(540.-p.y)*uA.y;float d=p.x-xb;float jag=(hB-.5)*70.*step(.4,hC)+(hA-.5)*22.;float e=d+jag;
   float pre=exp(-pow(max(-e,0.)/150.,1.));vec2 q=p;q.x+=(hB-.35)*150.*pre*step(e,0.)*step(.45,hA*.5+hC*.5);vec3 bg=src(q).rgb;bg=mix(bg,bg*vec3(.35,1.05,1.1)+vec3(0.,.05,.06),pre*step(e,0.)*.8);
   vec3 c=mix(bg,uC0*(1.+.3*(hB-.5)),step(0.,e)*uB.x);float L1=40.+1300.*pow(hA,5.),L2=60.+1500.*pow(hB,3.);float t1=exp(-max(e,0.)/L1*1.6)*step(0.,e)*step(.30,hA),t2=exp(-max(e,0.)/L2*1.3)*step(0.,e)*step(.42,hB);float tick=step(.55,h21(vec2(floor(p.x/14.)+s,r1)))*.5+.5;
   vec3 cy=vec3(.11,.86,.92),teal=vec3(.012,.17,.20);c+=(teal*t2*1.7+cy*t1*t1*.95*tick)*uB.y;float core=exp(-pow(e/uA.w,2.));float hot=exp(-pow((e-uA.w*.10)/(uA.w*.17),2.));c+=(cy*core*(.80+.35*step(.4,hA))+vec3(.75,1.1,1.1)*hot*1.15)*uA.z;c+=cy*exp(-pow((e+uA.w*1.7)/5.,2.))*.9*uA.z*step(.3,hC);o=vec4(c,1.);}`, { uA: [x, slant, k, w], uB: [cover, wash, seed, 0], uC0: col(c0) }, 'dr.burr');
}
