// 段 E 间奏一：碎镜拼回冷暗走廊 → 门前冷刹车、四下拉闸断电 → 卷闸百叶抽开、门底缝抽成死水里的一线白。
import { THREE } from '../core/gfx.js';
import { makeCam, project } from '../core/stage3d.js';
import { go, kick, kicks, inv, lerp, clamp, smooth, stairs, ring, E, h2, idx } from '../core/time.js';
import { corridor, DOOR } from '../kit/corridor.js';
import { crystals, petalK, pose, HEART11 } from '../kit/crystal.js';
import { reform } from '../kit/reform.js';
import { SL, formula } from '../kit/slit.js';

/** 移轴：灭点落到画面高度 py，竖线保持竖直 */
const shift = (cam, py) => { cam.projectionMatrix.elements[9] = 2 * py / 1080 - 1; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); return cam; };

// ================= E1 高热滑行 =================
const T1 = 65.062, B = [65.062, 66.262, 67.462, 68.662], END1 = 69.862;
/** 镜头沿中轴滑行，四小节平滑减速，末尾仍留一点余速交给 E2 的急刹 */
const zcam = t => 14.6 + .55 * (END1 - t) + 11.6 * Math.pow(clamp(1 - (t - T1) / 4.5), 2.3) + (t < T1 ? (T1 - t) * 8 : 0);
const ycam = t => go(t, 67.9, 69.72, 1.72, DOOR.lamp[1], E.ioCubic);
const VY = 468, vpy = t => go(t, 67.6, 69.75, 540, VY, E.ioCubic);
const cam1 = t => { const z = zcam(t), y = ycam(t), r = stairs(t, B.slice(1), [.125, .066, .024, 0], .5, E.outCubic) + .012 * Math.sin((t - T1) * 1.7) * (1 - smooth(68, 69.4, t)); return shift(makeCam([0, y, z], [0, y, 0], lerp(52, 40, smooth(T1, 68.9, t)), r), vpy(t)); };
/** 落位时刻：端墙与门先到（第 56 小节首拍），随后一拍一圈向镜头推进 */
const landT = (f, x, y, z, r) => { if (f === 0) return 66.262 - .20 * r * r - .012; const b = Math.max(0, (z - 1.7) / 1.16), k = Math.ceil(b - 1e-6); return 66.262 + (z < 1.7 ? .06 + .16 * r : k * .3 - .05 + .10 * r); };
/** 回声圈：一道光圈带着两层余圈沿纵深退远，经过处画面被轻轻推开 */
const echo = (g, [cx, cy], r, k, c) => { if (k <= 0 || r > 2600) return; g.pass('uniform vec4 uE; uniform vec3 uEc; void main(){vec2 d=P-uE.xy;float l=length(d)+1e-3;vec2 n=d/l;float w=max(uE.z*.10,7.);float q=(l-uE.z)/w;float e=exp(-q*q*1.6);vec2 of=n*sin(q*2.6)*e*min(uE.z*.045,20.)*uE.w;vec3 b=src(P-of).rgb;b.r=src(P-of*1.25).r;float lw=max(uE.z*.0042,1.1);float ln=exp(-pow((l-uE.z)/lw,2.))+.42*exp(-pow((l-uE.z*1.13)/(lw*.7),2.))+.2*exp(-pow((l-uE.z*1.27)/(lw*.6),2.));float hz=exp(-abs(q)*1.5)*.16+S(1.,.0,l/uE.z)*.02;float br=.72+.28*vn(vec2(atan(d.y,d.x)*9.,uE.z*.01));o=vec4(b+uEc*(ln*1.5*br+hz)*uE.w,1.);}', { uE: [cx, cy, r, k], uEc: c }, 'e1.echo'); };
let rf, world;
/** 碎镜里照着的那条走廊：全亮的静态图，只画一次 */
const worldTex = g => (world ||= g.toTex(() => corridor(g).render(g, makeCam([.5, 1.2, 11.2], [-.4, 2.6, 0], 82), { long: true, tubes: [1.2, 0, .8, 0, .8, 0, .2], spot: 1.4, who: null, heart: null, win: { pink: 0 }, haze: .6, env: .3, hemi: .02 }, { exp: 1.5, con: 1.25 }))).texture;
const heat1 = t => stairs(t, B.slice(1), [1, .50, .17, .03], .42, E.outCubic);
const heart1 = t => stairs(t, [B[1], B[2], B[3]], [.0, .62, 1.05, 1.60], .16) + .9 * kick(t, B[1], .5, 2) + .5 * kick(t, B[2], .4, 2) + .6 * kick(t, B[3], .4, 2);
const E1 = { id: 'E1', t0: 65.06, t1: 69.86, art: ['M08', 'P03'],
  init(g) { rf = reform(g, { seed: 5, zc: zcam, land: landT, len: 12.6 }); },
  render(g, t) {
    const cam = cam1(t), z = zcam(t), on = i => smooth(0, .12, t - (66.262 + (1.5 + i * 3) / 1.16 * .3 * .82)), tubes = [.95, .55, .38, .26, .18, .12, .1].map((v, i) => v * on(i));
    const hk = heart1(t), full = t < 65.70 ? null : g.toTex(() => corridor(g).render(g, cam, { long: true, tubes, spot: .95, strip: 1, lamp: 1.1, haze: .55, env: .42, hemi: .10, heart: { id: 'P03', k: Math.min(hk, 1.12), light: hk * 1.5 }, who: { exp: .22, rim: { c: [.55, .92, 1], w: 26, k: .16, dir: [0, -1] }, rim2: { c: [1, .4, .52], w: 60, k: .10 * hk, dir: [.12, -1] } }, win: { band: .7 } }, { exp: 1.28, bloom: { k: .24, thr: 1.05 } }));
    const col = [[2.6, .10, .20], [.95, .020, .055], [.62, .80, .88], [.20, .26, .29]], rings = B.map((T, i) => { const d = t - T; if (d < 0 || d > .95) return null; return { z: lerp(zcam(T) - 1.2, -.6, E.outQuad(d / .95)), w: .30 + .35 * d, k: 1 - .5 * d, c: col[i] }; }).filter(Boolean);
    const h = heat1(t), fl = t < B[1] ? .8 + .5 * smooth(65.9, 66.26, t) : 1 + 1.8 * kick(t, B[1], .6, 2); rf.render(g, cam, t, full ? full.texture : worldTex(g), { world: worldTex(g), heat: h, rings, vp: [960, vpy(t)], far: [lerp(.62, 2.0, h * (t < B[1] ? 1 : .15)) * fl, lerp(.84, .05, h * (t < B[1] ? 1 : .15)) * fl, lerp(.92, .11, h * (t < B[1] ? 1 : .15)) * fl], void: [[.0016 + .0062 * h, .0024, .0032], [.0003, .0004, .0006]], dof: t < 69.3 ? { f: Math.min(z - 1, 15), a: lerp(1.9, .2, smooth(67.4, 69.2, t)), max: 20 } : null });
    if (full) g.free(full);
    const ri = idx(t, B), rd = t - B[ri], rz = zcam(B[ri]) - 1.1 - (zcam(B[ri]) - .4) * E.outQuad(clamp(rd / .92)), dist = z - rz; if (rd < .98) echo(g, project(cam, [0, 2.1, Math.min(rz, z - .3)]), 2.05 * cam.projectionMatrix.elements[5] * 540 / Math.max(dist, .3), (1 - smooth(.55, .98, rd)) * [1, .85, .8, .32][ri], [[1, .06, .13], [.62, .012, .04], [.66, .86, .94], [.66, .86, .94]][ri]);
    // 晶片：先顺着上一镜飘完最后一口气，再被走廊尽头吸回去，合成门上那颗心
    if (t < 66.262) { const P = project(cam, DOOR.heart), ppm = (project(cam, [0, 0, 0])[1] - project(cam, [0, 1, 0])[1]), s1 = 1.08 * ppm / 1536, q = E.ioCubic(inv(65.36, 66.25, t)), s = Math.exp(lerp(Math.log(HEART11.s), Math.log(s1), q)), f = (s - s1) / (HEART11.s - s1), a0 = petalK(65.32), u = inv(65.32, 66.25, t), k = t < 65.32 ? petalK(t) : ((2 * u ** 3 - 3 * u * u + 1) * a0 + (u ** 3 - 2 * u * u + u) * 1.02 * .93); const at = { x: P[0] + (HEART11.x - P[0]) * f, y: P[1] + (HEART11.y - P[1]) * f, s, k: Math.max(.02, k) }; if (q > .02) g.ink(c => { c.lineCap = 'round'; for (let i = 0; i < 26; i++) { const p = pose(i, at), dx = p.x - P[0], dy = p.y - P[1], L = Math.hypot(dx, dy) || 1, l = 1 + .85 * q * (1 - q) * 4; const gr = c.createLinearGradient(p.x, p.y, P[0] + dx * l, P[1] + dy * l); gr.addColorStop(0, 'rgba(255,96,130,.85)'); gr.addColorStop(1, 'rgba(255,40,80,0)'); c.strokeStyle = gr; c.lineWidth = Math.max(.8, p.size * .10); c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(P[0] + dx * l, P[1] + dy * l); c.stroke(); } }, { blend: 'add', gain: 1.2, a: smooth(0, .25, q) });
      g.group(() => crystals(g, { ...at, n: 26, seed: 1, lit: 1.12 + .35 * q, dof: 14 * (1 - q) }), { mul: [1.12, .80, .86] }); g.gen('float d=length(P-uP.xy)/uP.z;o=vec4(vec3(1.,.28,.40)*(exp(-d*d*3.)*.8+exp(-d*2.2)*.35)*uP.w,0.);', { uP: [P[0], P[1], 60 + 150 * q, smooth(.35, 1, q)] }, 'add', 'e1.core'); }
    const w = Math.pow(1 - inv(T1, T1 + .34, t), 2.2); if (w > 0) g.fill('#eef6f9', w * .98);
    g.post.rad = .05 * Math.pow(1 - inv(T1, 66.4, t), 1.5) + .045 * kicks(t, B.slice(1), .3, 2); g.post.rc = [960, vpy(t)]; g.post.vig = .34; g.shake([[T1, 10, .35], [B[1], 9, .3], [B[2], 5, .24], [B[3], 5, .24]], 3);
  } };

// ================= E2 门前冷刹车 · 四下拉闸 =================
const T2 = 69.862, CUT = [72.262, 72.712, 72.787, 72.862], DARK = 72.952, LV = 73.332, SLAM = 73.462;
const AX = DOOR.lamp[1], cam2 = t => { const d = t - T2; return shift(makeCam([0, AX, 17.5 + 6.6 * Math.exp(-d * 8.5) - .13 * d], [0, AX, 0], 23.3), VY + 13 * ring(d - .26, 2.4, 6.5)); };
/** 一支灯的断电：断前先闪一下，断后灯丝余温一瞬就没 */
const lampOff = (t, T, i) => t >= T ? .26 * Math.exp(-(t - T) * 30) : t > T - .17 && t < T - .035 ? (h2(Math.floor(t * 36), i * 3.1 + 5) > .5 ? .22 : 1.35) : 1;
const OFFT = [CUT[3], CUT[2], CUT[1], CUT[0] + .10, CUT[0] + .066, CUT[0] + .033, CUT[0]], TUBE = [1, .82, .70, .50, .42, .36, .30];
const heart2 = t => lerp(1.62, .82, E.ioCubic(inv(T2, 71.0, t))) + .85 * kick(t, 71.062, .28, 1.8) + .95 * kick(t, 71.362, .34, 1.8) - .12 * smooth(71.7, 72.2, t) + CUT.reduce((s, T, i) => Math.max(s, [.55, .95, 1.5, 2.5][i] * kick(t, T, i < 3 ? .26 : .5, 1.3)), 0);
const E2 = { id: 'E2', t0: 69.86, t1: 73.46, art: ['M08', 'P03'], render(g, t) {
  if (t >= DARK) { g.fill('#000'); g.post.grain = 0; g.post.vig = 0; if (t >= LV) louver(g, t); return; }
  const lv = TUBE.map((v, i) => lampOff(t, OFFT[i], i)), tubes = TUBE.map((v, i) => v * lv[i]), all = (lv[0] * 1.2 + lv[1] + lv[2] + lv[3] + lv[4]) / 5.2, hk = heart2(t), beat = Math.max(kick(t, 71.062, .3, 2), kick(t, 71.362, .34, 2), ...CUT.map(T => .8 * kick(t, T, .2, 2))), cam = cam2(t);
  corridor(g).render(g, cam, { long: true, tubes, spot: 1.0 * lv[0], strip: 1, lamp: 1.1, env: .06 + .36 * all, hemi: .10 * all, haze: .6, heart: { id: 'P03', k: Math.min(hk, 1.25), light: hk * 1.15, s: 1.08 * (1 + .075 * beat) }, who: { exp: .012 + .36 * lv[0] * (.4 + .6 * all), rim: { c: [.55, .92, 1], w: 13, k: .56 + .20 * (1 - all), dir: [0, -1] }, rim2: { c: [1, .40, .52], w: 30, k: Math.min(.9, .30 * hk), dir: [.05, -1] } }, win: { band: .15 + .6 * lv[0], pink: .10 * hk } }, { mb: { cam: cam2(t - 1 / 60), k: .7 }, exp: 1.3, bloom: { k: .28, thr: 1 } });
  const inn = E.outQuart(inv(T2, T2 + .24, t)); g.post.lb = [stairs(t, CUT, [128, 145, 196, 243, 292], .055) * inn, stairs(t, CUT, [128, 190, 232, 276, 318], .055) * inn];
  // 第一下：身后整排灯一串灭掉，两侧近墙先黑
  const nw = E.outQuad(inv(CUT[0], CUT[0] + .12, t)); if (nw > 0) g.gen('float a=abs(P.x-960.); float k=mix(1.,.12+.88*S(900.,430.,a),uN); o=vec4(vec3(k),1.);', { uN: nw }, 'mul', 'e2.near');
  g.post.vig = .36; g.post.rad = .055 * kick(t, T2, .32, 1.5); g.post.rc = [960, VY]; g.shake([[T2, 7, .22], [T2 + .27, 5, .3, Math.PI / 2], ...CUT.map((T, i) => [T, 3.5 + i, .12, Math.PI / 2])], 13);
} };

// ---------- 卷闸百叶 ----------
/** 五条不等宽的金属横条：s 来向（-1 左 / 1 右），m 0 深炭灰 / 1 冷铅灰，a 抽进时刻，b 抽走时刻 */
const BARS = [{ y0: -60, y1: 236, s: -1, m: 0, a: 73.332, b: 73.536 }, { y0: 236, y1: 540, s: 1, m: 1, a: 73.352, b: 73.632 }, { y0: 540, y1: 688, s: -1, m: 0, a: 73.374, b: 73.646 }, { y0: 688, y1: 908, s: 1, m: 1, a: 73.396, b: 73.590 }, { y0: 908, y1: 1140, s: -1, m: 0, a: 73.414, b: 73.546 }];
const barX = (b, t) => t < b.b ? b.s * 2050 * (1 - E.inQuad(inv(b.a, b.a + .048, t))) : b.s * 2050 * E.inCubic(inv(b.b, b.b + .15, t));
function louver(g, t) {
  const d = t - SLAM, dy = d >= 0 ? 17 * Math.exp(-d * 26) * Math.cos(d * 62) : 0, glow = smooth(SLAM - .035, SLAM, t) * (1 + 1.6 * kick(t, SLAM, .13, 2)), P4 = [], V4 = []; for (const b of BARS) { const x = barX(b, t), v = Math.abs(x - barX(b, t - 1 / 60)); P4.push(new THREE.Vector4(b.y0 + dy, b.y1 + dy, x, b.m)); V4.push(new THREE.Vector4(Math.min(v, 420), b.s, 0, 0)); }
  g.gen(`uniform vec4 uB[5],uV[5]; uniform vec3 uK; void main(){ vec4 r=vec4(0.); for(int i=0;i<5;i++){ vec4 b=uB[i]; if(P.y<b.x||P.y>=b.y)continue; float lx=P.x-b.z,v=uV[i].x*.55+1.5; float al=S(-v,v,lx)*S(1920.+v,1920.-v,lx); if(al<=0.)break;
    float u=(P.y-b.x)/(b.y-b.x),h=b.y-b.x,top=P.y-b.x,bot=b.y-P.y; float gr=vn(vec2(lx*.0035,P.y*1.1))*.5+vn(vec2(lx*.013+9.,P.y*2.3))*.32+vn(vec2(lx*.05,P.y*.35))*.18; vec3 c=mix(vec3(.062,.070,.076),vec3(.215,.236,.250),b.w); c*=.62+.76*gr; c*=mix(1.32,.60,S(0.,1.,u));
    float hx=(P.x-1240.+(P.y-540.)*.55)/300.; c*=1.+1.25*exp(-hx*hx)*(.55+.45*gr); hx=(P.x-330.+(P.y-540.)*.55)/120.; c*=1.+.55*exp(-hx*hx);
    c+=vec3(.42,.47,.50)*(.35+.65*b.w)*S(3.2,1.2,top)*(.5+.5*gr); c*=1.-.72*S(5.,0.,bot); float gv=S(1.4,.6,abs(top-20.))+S(1.4,.6,abs(bot-20.)); c*=1.-.6*gv; c+=vec3(.12)*(S(1.4,.6,abs(top-21.6))+S(1.4,.6,abs(bot-18.4)))*(.4+.6*b.w);
    for(int k=0;k<4;k++){ float sx=k<2?74.:1846.,sy=(k==0||k==2)?46.:h-46.; vec2 q=vec2(lx-sx,top-sy); float dq=length(q); c*=1.-.55*S(15.,11.,dq); c+=vec3(.20,.22,.235)*S(10.5,9.,dq)*(.55+.45*dot(q,vec2(-.6,-.8))/11.); c*=1.-.8*S(1.8,1.,abs(q.x*.86+q.y*.5))*S(9.,8.,dq); }
    if(i>0)c*=1.-.70*exp(-top/11.); float ly=abs(P.y-uK.y),cx=1.-.55*S(150.,1000.,abs(P.x-960.)); if(i==1||i==2)c+=vec3(.88,.97,1.)*uK.x*cx*(exp(-ly/5.)*.85+exp(-ly/34.)*.34*(.6+.8*gr)+exp(-ly/120.)*.10*(.4+1.2*gr));
    r=vec4(c*al,al); break; }
   float ln=S(2.4,.8,abs(P.y-uK.y))*uK.x*uK.z; r=vec4(r.rgb+vec3(1.,1.,1.)*ln*(1.-.5*S(150.,1000.,abs(P.x-960.))),max(r.a,ln)); o=r; }`, { uB: P4, uV: V4, uK: [glow, 540 + dy, t < BARS[1].b ? 1 : 0] }, 'over', 'e.louver');
}

// ================= E3 门底缝抽色切入死水 =================
const DRY = 74.068, KNK = 74.21, CLOSE = 74.42, F3V = 40;
/** 贴地机位：[y, z, 焦距px, 地平线画面高度]，保证门底缝始终落在画面正中 */
const low = t => { const q = E.outCubic(inv(SLAM, 74.66, t)), z = lerp(2.30, .74, q), y = lerp(.165, .070, q), F = 540 / Math.tan(F3V * Math.PI / 360); return [y, z, F, 540 - (y - .034) * F / (z - .06)]; };
const E3 = { id: 'E3', t0: 73.46, t1: 74.66, render(g, t) {
  const dry = inv(DRY, DRY + .085, t), k = 1 - .45 * kick(t, DRY, .16, 1.4), L = low(t), cam = shift(makeCam([0, L[0], L[1]], [0, L[0], 0], F3V, 0, .02), L[3]); g.post.grain = 0; g.post.vig = 0;
  corridor(g).render(g, cam, { tubes: [0, 0, 0, 0, 0, 0, 0], strip: 0, lamp: 0, spot: 0, haze: 0, env: .10, hemi: .012, heart: null, who: null, win: { pink: 0, lit: .1 }, gap: { k, c: [.36, .93, 1], spill: .26 } }, { exp: 1.3, fog: { c: [0, 0, 0], d: .02 } });
  // 掠射光把钢板的刷痕、水珠和它们拖长的影子勾出来；重音处电光青从两端被抽向正中一点熄灭，整幅落成惨白与铅灰，浮出颗粒与方格
  g.pass(`float r=uD.x; float m=S(r+90.,r-30.,abs(P.x-960.))*step(.5,r); vec3 c=src(P).rgb; float below=step(540.,P.y),l0=luma(c),dk=1.-S(.50,.86,l0);
   if(below>.5){ float s=(uL.x-.026)/max((P.y-uL.w)/uL.z,1e-4); vec2 w=vec2((P.x-960.)/uL.z*s,uL.y-s); float fw=(uL.y-w.y)*(uL.y-w.y)/(uL.x*uL.z),k1=S(1.3,.25,fw*420.),k2=S(1.3,.25,fw*150.); float br=vn(vec2(w.x*5.,w.y*420.))*.28*k1+vn(vec2(w.x*2.3+4.,w.y*150.))*.42*k2+vn(vec2(w.x*1.4+9.,w.y*34.))*.30+.5*(.70-.28*k1-.42*k2); float gm=fbm(w*vec2(2.2,6.)+3.); float fall=mix(1.,.16+.84*exp(-max(w.y-.10,0.)*3.6),1.-.62*uD.y); c*=mix(1.,(.34+1.25*br)*(.66+.66*gm)*fall,dk); float sc=S(.975,1.,vn(vec2(w.x*4.+w.y*46.,w.x*110.-w.y*13.)))*k2; c+=l0*sc*vec3(.6,.75,.78)*dk;
    float sh=0.,hl=0.,bd=0.; for(int y=0;y<3;y++)for(int x=-1;x<=1;x++){ vec2 id=floor(w*13.)+vec2(float(x),-float(y)),h=h22(id+7.); if(h21(id+3.)<.66)continue; vec2 o=(id+.15+h*.7)/13.; float R=mix(.0022,.0085,h.y*h.y); vec2 q=w-o; float d=length(q*vec2(1.,.8))/R; bd=max(bd,S(1.05,.9,d)); hl=max(hl,S(1.05,.85,d)*S(.35,1.,length((q+vec2(0.,-.1*R)))/R)*S(.15,-.75,q.y/R)); hl=max(hl,S(.34,.16,length(q/R-vec2(.1,.42)))*.55); sh=max(sh,S(R*1.05,R*.7,abs(q.x))*step(0.,q.y)*exp(-q.y/(R*13.))*(1.-bd)); }
    c*=1.-.72*sh*dk; c=mix(c,c*.35,bd*dk); c+=vec3(.46,.96,1.)*hl*(.42+2.*l0)*dk; }
   else { float wy=uL.x-(P.y-uL.w)/uL.z*uL.y,wx=(P.x-960.)/uL.z*uL.y,pw=uL.y/uL.z*.7; float br=vn(vec2(wx*3.,wy*520.))*.5*S(.0016,.0006,pw)+vn(vec2(wx*7.+2.,wy*150.))*.35+vn(vec2(wx*1.6,wy*36.))*.3,gx2=.30+.70*exp(-wx*wx*.55); vec3 lc=mix(vec3(.34,.90,1.),vec3(.66),uD.y);
    float up2=max(wy-.0845,0.); c*=mix(1.,(.50+.95*br)*mix(.55,1.,uD.y),dk); c+=lc*(.085*exp(-up2*34.)+.030*exp(-up2*9.))*(.45+1.1*br)*gx2*step(.0845,wy);
    float st=S(-pw,pw,wy-.0535)*S(pw,-pw,wy-.0845),fc=(wy-.0535)/.031; vec3 bar=lc*(.030+.34*exp(-fc*4.2))*(.50+.85*br)*gx2+lc*.80*S(.0562,.0538,wy)*(.55+.6*br)*gx2; bar+=lc*.10*S(.0826,.0840,wy)*gx2;
    float si=floor(wx/.150+.5),sx=wx-si*.150; vec2 q=vec2(sx,wy-.0695)/.0066; float dq=length(q),aw=pw/.0066,an=h21(vec2(si,3.))*3.1416; bar*=1.-.62*S(1.55,1.05,length(q-vec2(0.,.42))); vec2 qn=q/max(dq,1e-3); float hd=S(1.+aw,1.-aw,dq); vec3 sc=lc*(.045+.16*S(1.,-1.,q.y)+.95*S(.70,.94,dq)*pow(sat(-qn.y),1.6)+.10*S(.74,.62,dq)*S(.6,-.8,q.y))*gx2; float sl=S(.17+aw,.17-aw,abs(q.x*cos(an)+q.y*sin(an)))*S(.70+aw,.70-aw,dq); sc=mix(sc,lc*.010+lc*.30*S(.05,.17,(q.x*cos(an)+q.y*sin(an))*sign(sin(an)))*gx2,sl); bar=mix(bar,sc,hd);
    c=mix(c,mix(bar,vec3(luma(bar))*1.1,uD.y),st); c*=1.-.86*S(.0402-pw,.0402+pw,wy)*S(.0535+pw,.0535-pw,wy); c*=1.-.62*S(-pw,pw,wy-.0845)*exp(-max(wy-.0845,0.)*420.); }
   float gz=uL.y-.06,gy0=uL.x-(P.y-uL.w)/uL.z*gz,gx=(P.x-960.)/uL.z*gz,wn=.0013*vn(vec2(gx*15.,1.))+.0005*vn(vec2(gx*70.,5.)),px=gz/uL.z; float up=S(.0338+wn-px,.0338+wn+px,gy0)*S(.0420,.0402,gy0),dn=S(.0188-wn+px*2.,.0176-wn-px*2.,gy0)*S(.0085,.0115,gy0)*below; c*=1.-.97*up; c*=1.-.80*dn; float cx=1.-.62*S(.25,1.15,abs(gx)); c*=mix(1.,cx,.8);
   float ay=max(abs(gy0-.0308)-.003,0.)/px; vec3 gc=mix(vec3(.30,.92,1.),vec3(.8),uD.y); c+=gc*cx*(exp(-ay/9.)*.22+exp(-ay/46.)*.11+exp(-ay/170.)*.035)*(1.-S(.6,.95,luma(c)))*(.7+.6*vn(vec2(P.x*.004,P.y*.45)));
   float l=luma(c); float vf=.30+.70*exp(-pow(abs(P.y-560.)/190.,1.35)); vec3 gy=vec3((pow(l,.78)*.92+.050)*mix(vf,1.,S(.55,.9,l))); c=mix(c,mix(vec3(l),gy,uD.y),1.-m); float gd=S(.9,.35,abs(fract(P.x/30.+.5)-.5)*30.)+S(.9,.35,abs(fract((P.y-540.)/30.+.5)-.5)*30.),gm2=S(1.1,.5,abs(fract(P.x/150.+.4+.5)-.5)*150.)+S(1.1,.5,abs(fract((P.y-540.)/150.+.5)-.5)*150.); float q=uD.z*S(0.,1.,uD.w*1300.-abs(P.x-960.)*.9-abs(P.y-540.)*.6); c+=(sat(gd)*.050+sat(gm2)*.085)*q*(1.-S(.55,.9,l)); c-=sat(gd+gm2)*q*.12*S(.55,.9,l); c+=(h21(P+floor(uT*24.)*17.)-.5)*mix(.045,.085,uD.y); o=vec4(c,1.);`, { uL: L, uD: [lerp(1120, 0, E.inQuad(dry)), smooth(DRY + .02, DRY + .16, t), t > DRY + .03 ? 1 : 0, tw3(t)] }, 'e3.dry');
  if (dry > 0 && dry < 1) g.gen('vec2 a=vec2(abs(P.x-960.)-uD,P.y-540.); o=vec4(vec3(.30,.95,1.)*exp(-dot(a*vec2(.02,.12),a*vec2(.02,.12)))*1.3,0.);', { uD: lerp(1120, 0, E.inQuad(dry)) }, 'add', 'e3.suck');
  mask(g, t < CLOSE ? 292 : lerp(292, SL.HL, E.ioCubic(inv(CLOSE, 74.62, t)))); g.ink(c => { formula(c, t, { to: 4 }); });
  if (t < 73.82) louver(g, t); g.shake([[SLAM, 12, .2, Math.PI / 2], [DRY, 5, .14]], 7);
} };
const tw3 = t => E.outCubic(inv(DRY + .03, DRY + .20, t));
/** 场内黑遮幅：缝以外全黑；缝窄成发丝时中间亮、两端灰 */
const mask = (g, h) => g.gen('float d=abs(P.y-540.); float a=S(uH-.5,uH+.5,d); float e=S(60.,4.,uH)*.62*S(80.,960.,abs(P.x-960.)); o=vec4(0.,0.,0.,max(a,e));', { uH: h }, 'over', 'e3.mask');

export default [E1, E2, E3];
