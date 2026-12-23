// 段 A 前奏：点火与密室建立（0.00–17.06）
import { C, LB, W, H, THREE, hex } from '../core/gfx.js';
import { makeCam, project } from '../core/stage3d.js';
import { bar, tw, go, kf, kick, kicks, idx, stairs, E, clamp, lerp, inv, smooth, n1, h1, h2, ring, TAU } from '../core/time.js';
import { font, glyph, layout, mono, serif, decode, lyric, SERIF } from '../core/type.js';
import * as ui from '../kit/ui.js';
import * as bk from '../kit/backs.js';
import { sparks } from '../kit/sparks.js';
import { iris, APER, FN, apEdge } from '../kit/iris.js';
import { corridor, DOOR } from '../kit/corridor.js';
import { std, env, box, bake } from '../kit/mat.js';
import { crtOff, ripple } from '../kit/fx.js';
import { glyphGeo, glyphW } from '../kit/glyph3d.js';
import { KNOCK, knockCam, knockHud } from '../kit/knock.js';

// ---------- A1–A2 机械光阑 ----------
// 十记点火：[时刻, 光圈档下标, 力度 2重/1中/0轻]
const HIT = [[.262, 0, 2], [.46, 1, 0], [.66, 2, 0], [.86, 3, 1], [1.06, 4, 0], [1.26, 5, 0], [1.462, 0, 2], [1.66, 3, 0], [1.86, 6, 0], [2.06, 8, 1]], TS = HIT.map(h => h[0]), SHUT = 2.25, POP = 2.36;
const irisR = t => { if (t < TS[0]) return -30; let r = -30; for (const [t0, i, f] of HIT) { if (t < t0) break; const k = E.outExpo(clamp((t - t0) / (f === 2 ? .12 : .075))), over = f === 2 ? 16 * Math.sin(Math.PI * clamp((t - t0) / .2)) : -7 * Math.sin(Math.PI * clamp((t - t0) / .1)); r = lerp(r, APER[i], k) + over; } return t >= SHUT ? lerp(r, -30, E.inQuad(clamp((t - SHUT) / .055))) : r; };
/** 孔后的灯箱测绘版面。mode 0 直角网格 / 1 极坐标 / 2 猩红单色 */
function plate(g, t, i, mode, r) {
  const T = TS[i], dt = t - T, f = FN[HIT[i][1]], big = clamp(r * 1.42, 60, 640), z = 1.05 + .02 * t, red = mode === 2, ink = red ? '#e3122a' : '#0a0d10', gr = red ? '#c21226' : '#8d99a1';
  if (red) g.fill('#0a0203'); else bk.lightbox(g, { r: 1150, edge: '#b4c1c8' });
  g.cam2({ z }, () => g.ink(c => {
    c.strokeStyle = gr; c.fillStyle = ink;
    if (!red) {
      if (mode === 0) { c.globalAlpha = .34; ui.grid(c, 360, -60, 1560, 1140, 40, 1); c.globalAlpha = .7; ui.grid(c, 360, -60, 1560, 1140, 200, 1); }
      else { c.globalAlpha = .55; for (let k = 1; k < 11; k++) ui.ring(c, 960, 540, k * 46, k % 5 ? 1 : 2); c.save(); c.translate(960, 540); for (let k = 0; k < 36; k++) { c.rotate(TAU / 36); ui.ln(c, k % 3 ? 184 : 60, 0, 480, 0, 1); } c.restore(); ui.ticks(c, 960, 540, 470, { n: 360, major: 10, s: 6, l: 13, a0: .02 * t }); }
      c.globalAlpha = 1; ui.ln(c, 420, 540, 1500, 540, 1.5, '#4d5860'); ui.ln(c, 960, 20, 960, 1060, 1.5);
      for (const [x, y] of [[760, 340], [1160, 340], [760, 740], [1160, 740], [600, 540], [1320, 540]]) ui.reg(c, x, y, 13, 1.5, '#0a0d10');
      if (r > 220) { mono(c, 'APERTURE TEST / PLATE 0262', 700, 262, { size: 13, color: '#39434a' }); mono(c, '200.0 BPM', 1220, 262, { size: 13, color: '#39434a', align: 'r' }); mono(c, 'EXP ' + (1 / 200 * (i + 1)).toFixed(3) + '  ISO 0100', 700, 832, { size: 12, color: '#59646c' }); mono(c, 'N° ' + String(i + 1).padStart(2, '0') + ' / 10', 1220, 832, { size: 12, color: '#59646c', align: 'r' }); c.fillStyle = '#0a0d10'; c.fillRect(700, 276, 520, 3); c.fillRect(700, 806, 520, 1.5); }
    } else { ui.ln(c, 700, 540, 1220, 540, 1.5, '#7a0c18'); ui.ln(c, 960, 280, 960, 800, 1.5); }
    // 巨型光圈数字：随档重排，落位时自上而下“盖”一下
    c.save(); c.translate(960, 540 + (red ? 0 : -big * .02)); const p = 1 + .16 * (1 - E.outExpo(clamp(dt / .09))); c.scale(p, p); c.fillStyle = ink; const cs = layout({ text: f, size: big, weight: 900, align: 'c', sx: .84, track: -.03 }); for (const q of cs) { c.save(); c.translate(q.x, q.y); glyph(c, q.c, big, { weight: 900, sx: .84 }); c.restore(); } c.restore();
    if (r > 150) serif(c, 'f', 960 - cs0(f, big) / 2 - big * .20, 540 + big * .16, { size: big * .30, weight: 200, color: ink, align: 'r' });
    // 下方光圈刻度尺：整尺随档滑动，中轴猩红指标固定
    if (r > 118 && !red) { const y = 540 + r * .60, pos = kf(t, HIT.slice(0, i + 1).flatMap(([a, b], n) => n ? [[a, HIT[n - 1][1]], [a + .09, b, E.outExpo]] : [[a, b]])); c.save(); c.beginPath(); c.rect(960 - r * .74, y - 30, r * 1.48, 70); c.clip(); for (let k = 0; k < 9; k++) { const x = 960 + (k - pos) * 118; ui.ln(c, x, y, x, y + 16, 2, '#0a0d10'); mono(c, FN[k], x, y + 36, { size: 17, weight: 700, align: 'c', color: '#0a0d10' }); for (let m = 1; m < 6; m++) ui.ln(c, x + m * 118 / 6, y, x + m * 118 / 6, y + 8, 1, '#59646c'); } c.restore(); c.fillStyle = C.red; c.beginPath(); c.moveTo(960, y - 3); c.lineTo(951, y - 20); c.lineTo(969, y - 20); c.fill(); }
  }));
}
const cs0 = (f, s) => layout({ text: f, size: s, weight: 900, sx: .84, track: -.03 }).reduce((a, c) => Math.max(a, c.x + c.w / 2), 0);
function shutter(g, t) {
  const i = idx(t, TS); if (i < 0) { g.fill('#000'); g.post.grain = 0; g.post.bloom = 0; return; }
  const [t0, ap, f] = HIT[i], dt = t - t0, r = irisR(t), red = i === 9, mode = red ? 2 : i === 3 || i === 4 || i === 5 ? 1 : 0, open = f === 2 ? kick(t, t0, .21, 2.2) : 0;
  if (r > 0) {
    if (i === 3 && dt < .034) { g.group(() => plate(g, t, 3, 0, r), { inv: 1 }); } else plate(g, t, i, mode, r);
    if (open > 0) g.fill('#f4fbff', clamp(open * 1.15), 'over');
  } else g.fill('#000');
  // 叶片：每记转过一齿；重拍外环反顿
  const tooth = stairs(t, TS, [0, 0, .07, .14, .24, .31, .38, .12, .24, .36, .5], .08), ring = stairs(t, TS, [0, 0, -TAU / 18, -TAU / 9, -TAU / 6, -TAU / 4.5, -TAU / 3.6, 0, -TAU / 6, -TAU / 3, -TAU / 2.25], .13, k => E.outBack(k, 2.2)), dimk = red ? .42 : 1;
  const z = 1 + .035 * t + .05 * (kick(t, .262, .7, 2) * 0 + (1 - kick(t, 1.462, .5, 3)) * (t > 1.462 ? 1 : 0)), light = r > 0 ? (red ? .8 : 1) * (.55 + 1.6 * open + .7 * kick(t, t0, .14, 2)) : 0;
  iris(g, { r, phi: tooth, ring, s: z, light, tint: red ? [1.2, .10, .16] : '#dff3fa', active: ap, dim: dimk });
  // 火花：重拍孔沿一整圈，轻/中拍在叶片咬合处三小撮
  const B = []; HIT.forEach(([a, p, w], n) => { if (t < a || t > a + .8) return; const R0 = APER[p] * z; if (w === 2) B.push({ t0: a, n: 250, r0: R0 * .97, v: [500, 2600], life: [.12, .55], g: 500, seed: n + 1, w: 2, swirl: .5 }); else for (let k = 0; k < (w ? 6 : 3); k++) { const an = (k / (w ? 6 : 3) + h1(n * 3.3 + k) * .2) * TAU + n, e = apEdge(APER[p], an, stairs(a + .1, TS, [0, 0, .07, .14, .24, .31, .38, .12, .24, .36, .5], .08)) * z; B.push({ t0: a, n: w ? 26 : 16, x: 960 + Math.cos(an) * e, y: 540 + Math.sin(an) * e, ang: an + 1.1, spread: 1.5, v: [200, 1300], life: [.08, .34], seed: n * 9 + k, w: 1.6 }); } });
  if (B.length) g.ink(c => sparks(c, t, B), { blend: 'add', gain: 2.6 });
  g.shake([[.262, 30, .34], [.46, 5, .12], [.66, 5, .12], [.86, 13, .2], [1.06, 5, .12], [1.26, 6, .12], [1.462, 34, .36], [1.66, 7, .13], [1.86, 8, .13], [2.06, 18, .24]], 3);
  g.post.zoom = 1 + .03 * kick(t, .262, .5, 3) * 0 + .06 * kick(t, 1.462, .32, 3); g.post.rad = f === 2 ? .10 * kick(t, t0, .16, 2) : 0; g.post.bloom = .5 + .8 * open; g.post.vig = .34; g.post.exp = 1 + .22 * kick(t, .86, .1, 1);
  if (red) { const v = kick(t, 2.06, .19, 1.6); g.post.tint = [1 + 2.6 * v, 1 - .82 * v, 1 - .74 * v]; g.gen('float d=length(P-vec2(960.,540.));o=vec4(vec3(1.,.05,.10)*uV*(exp(-d/260.)*.9+.10),1.);', { uV: v }, 'add', 'a2.redflash'); }
}
const shotA1 = { id: 'A1', t0: 0, t1: 1.462, render: shutter };
const shotA2 = { id: 'A2', t0: 1.462, t1: 2.662, render(g, t) {
  if (t < SHUT + .06) return shutter(g, t);
  g.fill('#000'); g.post.vig = 0; g.post.grain = .02; g.post.bloom = .7; const k = kick(t, SHUT + .05, .16, 2), p = kick(t, POP, .26, 2), y = 540 - 7 * Math.sin(Math.PI * clamp((t - POP) / .12)), R = 11 * (1 + .5 * p), out = 1 - .55 * smooth(2.45, 2.64, t);
  g.gen('uniform vec4 uK; void main(){float d=length(P-vec2(960.,uK.w));vec3 c=vec3(1.,.07,.13)*(S(uK.x+1.,uK.x-1.,d)*1.55*uK.z+exp(-d/34.)*uK.y+exp(-d/150.)*uK.y*.30);o=vec4(c,1.);}', { uK: [R, .10 + .9 * k + .8 * p, out, y] }, 'add', 'a2.dot');
  g.ink(c => { const q = E.outCubic(clamp((t - POP) / .30)); if (t > POP && q < 1) { c.globalAlpha = 1 - q; ui.ring(c, 960, 540, 12 + 250 * q, 1.6, '#ff2a3c'); } }, { gain: 1.5, blend: 'add' });
} };

// ---------- A3 逐级变焦 ----------
const A3T = [2.662, 3.862, 5.062, 5.662, 5.962], A3F = [62, 37, 24, 16.2, 11.9];
/** 顶灯：开场打火连闪，重拍前轮流掉闪。返回 7 支强度 */
function tubesA3(t) {
  const a = t - 2.662; return [0, 1, 2, 3, 4, 5, 6].map(i => {
    let v = 1; const ig = .02 + i * .045; if (a < ig) v = 0; else if (a < ig + .5) { const q = Math.floor((a - ig) * 26); v = h2(q, i * 7.3) > .42 ? 1.25 : .12; if (a > ig + .32) v = 1; }
    for (const [k, T] of [[1, 3.862], [2, 5.062], [3, 5.662], [4, 5.962]]) { const d = T - t; if (d > 0 && d < .24 && (i + k) % 3 === 0) v *= h2(Math.floor(t * 30), i + k) > .5 ? 1 : .12; if (t >= T && t < T + .1 && (i + k) % 2) v *= 1.5; }
    if (i === 5) v *= .82 + .18 * (h2(Math.floor(t * 17), 3) > .25); return v;
  });
}
const a3cam = t => {
  const lt = E.outExpo(clamp((t - 2.662) / .52)), f0 = Math.exp(lerp(Math.log(3.2), Math.log(62), lt)); let fov = f0; for (let i = 1; i < 5; i++) if (t >= A3T[i]) fov = lerp(A3F[i - 1] * (1 - .03 * (A3T[i] - A3T[i - 1])), A3F[i], E.outExpo(clamp((t - A3T[i]) / .13)));
  const seg = idx(t, A3T); fov *= 1 - .03 * (t - A3T[seg]); const y = kf(t, [[2.662, DOOR.lamp[1]], [3.05, 1.78, E.outExpo], [3.862, 1.8], [3.99, 1.95, E.outExpo], [5.062, 1.98], [5.19, 2.12, E.outExpo], [5.662, 2.14], [5.79, 2.32, E.outExpo], [5.962, 2.34], [6.09, 2.47, E.outExpo], [6.262, 2.47]]);
  const px = kf(t, [[2.662, 0], [3.1, -.62, E.outQuart], [3.862, -.55], [3.99, 0, E.outExpo], [6.3, 0]]); return { pos: [px, lerp(DOOR.lamp[1], 1.42, clamp(lt * 1.2)), 19.1], tgt: [px * .12, y, 0], fov };
};
const camOf = c => makeCam(c.pos, c.tgt, c.fov, c.roll || 0);
const shotA3 = { id: 'A3', t0: 2.662, t1: 6.262, art: ['M08', 'P03'], render(g, t) {
  g.post.lb = LB; const cor = corridor(g), c = a3cam(t), k = E.outExpo(clamp((t - 2.68) / .3)), tb = tubesA3(t), near = tb[0] * .7 + .3, wide = c.fov > 40;
  cor.render(g, camOf(c), { tubes: tb, spot: k * (.25 + .75 * tb[0]), strip: k, lamp: 1.1 + .9 * (1 - k), env: .5 * k, hemi: .15 * k, haze: .8, heart: { id: 'P03', k: k * (.92 + .08 * Math.sin(t * 5.2)) }, who: { exp: .05 + .27 * k * near, rim: { c: [.55, .92, 1], w: 9, k: lerp(.95, .30, clamp((c.fov - 14) / 26)) * k, dir: [0, -1] } }, win: { band: .7 } },
    { dof: wide ? { f: 18.4, a: 2.6 + 9 * kick(t, 2.7, .5, 2), max: 26 } : null, exp: 1.3 + .5 * kick(t, 2.70, .5, 2), mb: null });
  const zk = Math.max(kick(t, 2.67, .42, 1.6) * .34, ...A3T.slice(1).map(T => kick(t, T, .13, 1.5) * .11)); g.post.rad = zk; g.post.rc = [960, project(camOf(c), [0, DOOR.lamp[1], .26])[1]]; g.shake([[2.68, 22, .4], [3.862, 12, .24], [5.062, 13, .24], [5.662, 11, .2], [5.962, 14, .24]], 5); g.post.vig = .34;
  if (t < 2.72) { const p = project(camOf(c), [0, DOOR.lamp[1], .262]); g.gen('float d=length(P-uP.xy);o=vec4(vec3(1.,.05,.1)*exp(-d/uP.z)*uP.w,1.);', { uP: [p[0], p[1], 90, 1.2 * (1 - (t - 2.662) / .06)] }, 'add', 'a3.lamp'); }
} };

// ---------- A4 钥匙孔 ----------
let kh; const KT = 6.362;
function keyScene(g) {
  const S = new THREE.Scene(); S.environment = env(g, 'hall'); const steel = std(g, 'steel', { color: 0xa2aeb6, rough: 1.05, bump: 1.4 }), dark = std(g, 'steel', { color: 0x4d575e, bump: 1 }), blk = new THREE.MeshStandardMaterial({ color: 0x020303, roughness: 1 });
  const key = (r, w0, w1, h, c = false) => { const p = new (c ? THREE.Path : THREE.Shape)(), a = Math.asin(w0 / r); p.absarc(0, 0, r, -Math.PI / 2 + a, Math.PI * 1.5 - a, false); p.lineTo(-w1, -h); p.lineTo(w1, -h); p.closePath(); return p; };
  const plate = new THREE.Shape(); plate.moveTo(-3.2, -2); plate.lineTo(3.2, -2); plate.lineTo(3.2, 2); plate.lineTo(-3.2, 2); plate.closePath(); plate.holes.push(key(.34, .13, .235, .86, true));
  const pg = new THREE.ExtrudeGeometry(plate, { depth: .34, bevelEnabled: true, bevelSize: .032, bevelThickness: .032, bevelOffset: 0, bevelSegments: 3, curveSegments: 48 }); pg.translate(0, 0, -.34); const uv = pg.attributes.uv, ps = pg.attributes.position, nn = pg.attributes.normal; for (let i = 0; i < ps.count; i++) { const f = Math.abs(nn.getZ(i)) > .8; uv.setXY(i, ps.getX(i) / 2.6 + .2, (f ? ps.getY(i) : ps.getZ(i)) / 2.6 + .37); }
  const m = new THREE.Mesh(pg, steel); S.add(m); const groove = new THREE.Mesh(new THREE.BoxGeometry(.05, 4, .05), blk); groove.position.set(-1.52, 0, .012); S.add(groove); const ge = new THREE.Mesh(box(.02, 4, .02, { tile: 1 }), steel); ge.position.set(-1.485, 0, .034); S.add(ge);
  const core = new THREE.Group(); const cy = new THREE.Mesh(new THREE.CylinderGeometry(.62, .62, .5, 72, 1).rotateX(Math.PI / 2), dark); cy.position.z = -.72; core.add(cy); for (let i = 0; i < 5; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(.12 + i * .075, .006, 8, 72), dark); r.position.z = -.468; core.add(r); } const slot = new THREE.Mesh(new THREE.BoxGeometry(.085, .8, .03), blk); slot.position.z = -.468; core.add(slot); for (const s of [-1, 1]) { const pin = new THREE.Mesh(new THREE.CylinderGeometry(.032, .032, .03, 20).rotateX(Math.PI / 2), steel); pin.position.set(s * .2, 0, -.46); core.add(pin); } S.add(core);
  const gc = document.createElement('canvas'); gc.width = gc.height = 256; { const x = gc.getContext('2d'), gr = x.createRadialGradient(140, 104, 4, 128, 128, 74); gr.addColorStop(0, '#ffffff'); gr.addColorStop(.30, '#e4c3cc'); gr.addColorStop(.7, '#b98a98'); gr.addColorStop(1, '#8e6370'); x.fillStyle = gr; x.fillRect(0, 0, 256, 256); } const gt = new THREE.CanvasTexture(gc); gt.colorSpace = THREE.SRGBColorSpace; const back = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({ color: 0x000000, map: gt })); back.position.z = -.99; S.add(back);
  const L = new THREE.SpotLight(0xffffff, 60, 14, .7, .9, 1.2); L.color.setRGB(.84, .95, 1); L.position.set(-2.6, 3.4, 4.2); L.target.position.set(.1, -.1, 0); S.add(L, L.target); const L2 = new THREE.DirectionalLight(0xffffff, .5); L2.color.setRGB(.7, .92, 1); L2.position.set(-.35, -1, .16); S.add(L2); const pk = new THREE.PointLight(0xffffff, 0, 5, 1.6); pk.color.setRGB(1, .30, .44); pk.position.set(.1, .1, -.36); S.add(pk);
  return { S, core, back, pk, L, L2 };
}
const shotA4 = { id: 'A4', t0: 6.262, t1: 6.712, init(g) { kh = keyScene(g); }, render(g, t) {
  g.post.lb = LB; const open = t < KT ? 1 : Math.max(0, 1 - (t - KT) / .05), turn = E.outExpo(clamp((t - KT) / .07)) * 1.16 + ring(t - KT - .05, 13, 16) * .06, z = 5.2 - (t - 6.262) * .45;
  kh.core.rotation.z = -.18 - turn; kh.core.visible = t >= KT - .001; kh.back.material.color.setRGB(1.02 * open, .30 * open, .46 * open); kh.pk.intensity = 7 * open; const bl = kick(t, KT, .22, 1.7); kh.L.intensity = 46 + 50 * bl; kh.L2.intensity = .5 + 26 * bl;
  const cam = makeCam([-.55, .34, z], [-.12, -.13, 0], 32); g.scene3d(kh.S, cam, { bg: [0, 0, 0], ao: { r: .3, k: 1.2 }, dof: { f: z - .02, a: 30, max: 24 }, exp: 1.05, con: 1.08, bloom: { k: .34, thr: 1 } });
  if (open > 0) { const p = project(cam, [0, -.02, .03]); g.gen('vec2 a=uP.xy;vec2 d=normalize(vec2(.62,.78));vec2 q=P-a;float s=dot(q,d),v=dot(q,vec2(-d.y,d.x));float w=70.+s*.36;float b=S(w,w*.12,abs(v))*S(-30.,60.,s)*exp(-s/520.);b*=.72+.5*vn(vec2(v*.02,s*.004)+3.)+.25*fbm(q*.012+uT*.7);float h=exp(-length(q*vec2(1.,.72))/170.)*.17;o=vec4(vec3(1.,.42,.54)*(b*.62+h)*uP.z,1.);', { uP: [p[0], p[1] + 20, open] }, 'add', 'a4.beam'); }
  g.post.vig = .4; g.shake([[6.262, 8, .16], [KT, 15, .2]], 7); const k = clamp((t - 6.455) / .075); if (t >= 6.455 && t < 6.652) crtOff(g, k * .92 + .08); if (t >= 6.652) g.post.exp = .62;
} };

// ---------- A5 测绘十字 ----------
const shotA5 = { id: 'A5', t0: 6.712, t1: 7.162, render(g, t) {
  g.post.lb = LB; const dt = t - 6.712, k = E.outExpo(clamp(dt / .13)), z = 1 + dt * .06, off = 260 * (1 - k); if (t >= 7.112) { g.fill('#000'); g.post.grain = 0; return; }
  if (t < 6.905) {
    bk.wall(g, { c: '#262d33', light: [-.8, -.6], k: .62, stain: .6 });
    g.cam2({ z }, () => { g.ink(c => {
      const X = 960, Y = 540, cy = '#35e0e6'; ui.ln(c, 250, Y, 1670, Y, 1.8, cy); ui.ln(c, X, 150, X, 930, 1.8, cy);
      c.save(); c.beginPath(); c.rect(X + 26, Y - 40, 684, 120); c.clip(); ui.ruler(c, { x: X, y: Y, len: 760, step: 14, major: 10, s: 6, l: 17, col: cy, off: off, w: 1.5, label: n => n > 0 ? String(n / 10 * 20).padStart(3, '0') : null, size: 14, lcol: '#a8d4d8' }); c.restore(); c.save(); c.beginPath(); c.rect(250, Y - 20, 684, 40); c.clip(); ui.ruler(c, { x: 250, y: Y, len: 684, step: 14, major: 10, s: 6, l: 12, side: -1, w: 1.5, col: cy, off: -off + 8 }); c.restore();
      c.save(); c.beginPath(); c.rect(X - 30, Y + 26, 120, 372); c.clip(); ui.ruler(c, { x: X, y: Y, len: 400, dir: 'v', step: 14, major: 10, s: 6, l: 17, col: cy, w: 1.5, off: -off * .7, label: n => n > 0 ? String(n / 10 * 20).padStart(3, '0') : null, size: 14, lcol: '#a8d4d8' }); c.restore(); c.save(); c.beginPath(); c.rect(X - 30, 150, 60, 364); c.clip(); ui.ruler(c, { x: X, y: 150, len: 364, dir: 'v', step: 14, major: 10, s: 6, l: 12, side: -1, w: 1.5, col: cy, off: off * .7 }); c.restore();
      for (const [x, y, v] of [[250, Y, 0], [1670, Y, 0], [X, 150, 1], [X, 930, 1]]) v ? ui.ln(c, x - 13, y, x + 13, y, 2, cy) : ui.ln(c, x, y - 13, x, y + 13, 2, cy);
      const q = lerp(300, 118, k), r = lerp(210, 84, k); ui.corners(c, X - q, Y - r, q * 2, r * 2, 26, 2.5, '#dfe9ed'); mono(c, decode('X +000.000', k * 1.3, t, { seed: 2 }), 1690, 214, { size: 15, align: 'r', color: '#a9b5bc' }); mono(c, decode('Y -000.000', k * 1.15, t, { seed: 5 }), 1690, 236, { size: 15, align: 'r', color: '#a9b5bc' }); mono(c, decode('Z  003.560', k, t, { seed: 8 }), 1690, 258, { size: 15, align: 'r', color: '#59646c' });
      mono(c, 'SCALE 1 : 50', 230, 868, { size: 13, color: '#7a868e' }); ui.ln(c, 230, 880, 390, 880, 1, '#7a868e'); for (let i = 0; i < 5; i++) ui.ln(c, 230 + i * 40, 876, 230 + i * 40, 884, 1, '#7a868e');
    }, { gain: 1.25 }); g.ink(c => { ui.ring(c, 960, 540, 19 + 26 * kick(t, 6.712, .16, 2), 1.5, '#8c1a1c'); ui.dot(c, 960, 540, 7, '#ff2036'); }, { gain: 1.6 }); });
    g.gen('float d=length(P-vec2(960.,540.));o=vec4(vec3(1.,.05,.1)*exp(-d/120.)*uV,1.);', { uV: .06 + .9 * kick(t, 6.712, .14, 2) }, 'add', 'a5.glow'); g.shake([[6.712, 10, .18]], 8); g.post.vig = .4;
  } else crtOff(g, clamp((t - 6.905) / .2) * .9 + .1);
} };

// ---------- A6 观察窗推近 → 绕竖轴翻面（与 A7 头几帧同一块面片） ----------
const FLIP0 = 7.362, FLIP1 = 7.562, a6cam = t => { const k = E.outQuart(clamp((t - 7.162) / .26)); return makeCam([0, 2.2, lerp(1.62, 1.18, k)], [0, 2.2, 0], 40); };
function winPlate(g, t) { corridor(g).render(g, a6cam(t), { who: null, heart: null, tubes: [1, 1, 1, 1, 0, 0, 0], spot: .8, strip: .9, win: { band: .55 + 2.6 * kick(t, 7.162, .2, 1.6), bandX: -.10 + .5 * (t - 7.162), pink: 0, focus: .35, room: 1.6 } }, { exp: 1.15 }); g.post.vig = .36; }
/** 宽银幕面片绕竖轴转 ang（0 正面 → π 背面）。draw(背面与否) 画面片内容 */
export function flipPlate(g, ang, front, back) {
  const c = Math.cos(ang), s = Math.sin(ang), D = 1500, hh = 540 - LB, isB = c < 0, rt = g.toTex(() => (isB ? back : front)()); g.fill('#000'); const P = (x, y) => { const X = x * c, Z = x * s, k = D / (D + Z); return [960 + X * k, 540 + y * k]; }, q = [P(-960, -hh), P(960, -hh), P(960, hh), P(-960, hh)], w = Math.abs(q[1][0] - q[0][0]);
  if (w > 1.5) { const Q = isB ? [q[1], q[0], q[3], q[2]] : q, f = Math.abs(s); g.tex(rt.texture, { quad: Q, uv: 'uv=vec2(uv.x,uLb+uv.y*(1.-2.*uLb));', fx: 'float n=uSd>0.?1.-vUv.x:vUv.x;c*=mix(1.,mix(.16,1.15,n*n),uFc);c+=vec3(.16,.90,.94)*(exp(-(1.-n)*uEd)*uFc*uFc*1.7);', u: { uLb: LB / 1080, uFc: f, uSd: isB ? -1 : 1, uEd: lerp(70, 34, f) } }); }
  g.free(rt); const e = Math.pow(Math.abs(s), 14); if (e > .01) { const x = (q[0][0] + q[3][0]) / 2, top = q[0][1], bot = q[3][1]; g.gen('float d=abs(P.x-uE.x);float v=S(uE.y-6.,uE.y+30.,P.y)*S(uE.z+6.,uE.z-30.,P.y);vec3 k=vec3(.21,.88,.90);o=vec4((k*(exp(-d/26.)*.8+exp(-d/150.)*.28)+vec3(.85,1.,1.)*exp(-d*d/14.)*2.4)*v*uE.w,1.);', { uE: [x, top, bot, e] }, 'add', 'a6.blade'); }
}
export const flipAng = t => Math.PI * (t < 7.462 ? .5 * E.inCubic(clamp((t - FLIP0) / .1)) : .5 + .5 * E.outQuart(clamp((t - 7.462) / .1)));
const shotA6 = { id: 'A6', t0: 7.162, t1: 7.462, art: ['M08', 'P03'], render(g, t) { if (t < FLIP0) { winPlate(g, t); g.post.lb = LB; g.shake([[7.162, 12, .2]], 9); return; } flipPlate(g, flipAng(t), () => winPlate(g, t), () => { }); g.post.vig = .2; } };

// ---------- A7 呼吸光走廊与故障三维片名 ----------
const UP = { z: 18.2, y: 2.56, em: 1.04 }, LO = { z: 17.0, y: .74, em: .575 }, LK1 = 8.662, LK2 = [10.162, 10.462, 10.762, 11.062], TEAR = 12.262, NB = 7; let ti;
function titleScene(g) {
  const G = new THREE.Group(), mk = () => std(g, 'steel', { color: 0xb9c5ce, rough: 1.05, bump: .8, env: 1.7 }), dark = std(g, 'steel', { color: 0x5b666d }), cl = (y0, y1) => [new THREE.Plane(new THREE.Vector3(0, 1, 0), -y0), new THREE.Plane(new THREE.Vector3(0, -1, 0), y1)];
  const bands = [], upM = [], y0 = UP.y - UP.em * .54, bh = UP.em * 1.08 / NB; for (let b = 0; b < NB; b++) { const m = mk(); m.clippingPlanes = cl(y0 + b * bh, y0 + (b + 1) * bh); m.clipShadows = true; upM.push(m); }
  [...'ヒバナ'].forEach((c, i) => { const x = (i - 1) * UP.em * .985; for (let b = 0; b < NB; b++) { const m = new THREE.Mesh(glyphGeo(c, { depth: .17, bevel: .013 }), upM[b]); m.scale.setScalar(UP.em); m.position.set(x, UP.y, UP.z); m.castShadow = true; G.add(m); bands.push({ m, i, b, c, x }); }
    for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.0065, .0065, 1.25, 8), dark); w.position.set(x + s * UP.em * .27, UP.y + UP.em * .43 + .60, UP.z); G.add(w); const cp = new THREE.Mesh(new THREE.BoxGeometry(.05, .09, .08), dark); cp.position.set(x + s * UP.em * .27, UP.y + UP.em * .44, UP.z); G.add(cp); } });
  const lm = mk(); lm.clippingPlanes = cl(LO.y - .245, LO.y + .285); const low = [], T = '-Reloaded-', ws = [...T].map(c => glyphW(c) * .97), tot = ws.reduce((a, b) => a + b, 0) * LO.em; let x = -tot / 2; [...T].forEach((c, i) => { const w = ws[i] * LO.em, cx = x + w / 2; x += w; const m = new THREE.Mesh(glyphGeo(c, { depth: .24, bevel: .016 }), lm); m.scale.setScalar(LO.em); m.position.set(cx, LO.y, LO.z); m.castShadow = true; G.add(m); low.push({ m, i, c, x: cx, g: i < 3 ? 0 : i < 6 ? 1 : i < 9 ? 2 : 3 }); });
  const rail = new THREE.Mesh(box(tot + .16, .05, .22, { tile: 1, bevel: .008 }), dark); rail.position.set(0, LO.y - .272, LO.z); G.add(rail); for (const X of [-1, -.36, .36, 1]) { const leg = new THREE.Mesh(box(.035, LO.y - .29, .05, { tile: 1, bevel: .006 }), dark); leg.position.set(X * (tot / 2 - .08), (LO.y - .29) / 2, LO.z); G.add(leg); const ft = new THREE.Mesh(box(.15, .018, .26, { tile: 1, bevel: .004 }), dark); ft.position.set(X * (tot / 2 - .08), .009, LO.z); G.add(ft); }
  // 格栅光幕：墙上竖缝灯 + 横过走廊的薄光片；亮度各自缓慢不规则
  const cur = [[-1, 23.4, [.06, .80, .86], 1], [1, 21.2, [.42, .012, .03], 1.2], [-1, 15.4, [.42, .012, .03], 1.1], [1, 13.6, [.40, .82, .95], .8], [-1, 11.2, [.06, .80, .86], .9], [1, 8.6, [.42, .012, .03], 1]].map(([s, z, c, k], n) => {
    const m = new THREE.MeshBasicMaterial(), q = new THREE.Group(); for (let j = 0; j < 7; j++) { const b = new THREE.Mesh(new THREE.BoxGeometry(.02, 2.5, .028), m); b.position.set(s * 1.752, 2.15, z + (j - 3) * .085); q.add(b); }
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uC: { value: new THREE.Vector3() }, uS: { value: s } }, vertexShader: 'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v; uniform vec3 uC; uniform float uS; void main(){float x=uS>0.?1.-v.x:v.x;float y=(v.y-.52)*4.1;float w=.62+x*1.1;float a=exp(-x*3.3)*smoothstep(w+.75,w*.3,abs(y))*smoothstep(1.,.75,x);gl_FragColor=vec4(uC*a,0.);}' })); sh.position.set(s * .1, 2.05, z); sh.renderOrder = 6; q.add(sh); G.add(q); return { m, sh, s, z, c, k, n };
  });
  const seams = []; for (let n = 0; n < 16; n++) { const s = n % 2 ? 1 : -1, z = 8 + n * 1.18 + h1(n) * .5, L = .5 + h1(n + 9) * .8, m = new THREE.MeshBasicMaterial(), b = new THREE.Mesh(new THREE.BoxGeometry(.012, .014, L), m); b.position.set(s * 1.742, 1.385, z); G.add(b); seams.push({ m, n, r: h1(n * 3.7) > .72 }); }
  const tops = []; for (let n = 0; n < 6; n++) { const s = n % 2 ? 1 : -1, z = 9.5 + n * 2.7, m = new THREE.MeshBasicMaterial(); for (let j = 0; j < 5; j++) { const b = new THREE.Mesh(new THREE.BoxGeometry(.26, .01, .022), m); b.position.set(s * 1.36, 4.1, z + j * .07); G.add(b); } tops.push({ m, n }); }
  const las = new THREE.Mesh(new THREE.CylinderGeometry(.0035, .0035, 11, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(3.2, .07, .12, THREE.LinearSRGBColorSpace) })); las.position.set(0, 1.62, 15.3); las.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(3.4, .95, -10.2).normalize()); G.add(las);
  return { G, bands, low, cur, seams, tops, las };
}
const K3 = 'カキクケコサシスセソタチツテトアイウエオラリルレロ';
const breath = (t, s) => clamp(.52 + .62 * n1(t * .85 + s * 5.3, s) + .28 * n1(t * 2.7 + s, s + 7), .04, 1.2);
/** 片名某一刻的状态：故障 / 锁定 / 大撕裂 */
function poseTitle(t) {
  const q = Math.floor(t * 13), pre = clamp((LK1 - t) / 1.1), tear = t >= TEAR ? kick(t, TEAR, .34, .8) : 0, q2 = Math.floor(t * 24);
  for (const o of ti.bands) { const T = LK1 + (NB - 1 - o.b) * .022, k = E.outExpo(clamp((t - T + .03) / .06)), hop = h2(q + o.b * 3, o.b + 2) > .35 ? (h2(q, o.b * 7.1 + 1) - .5) * .62 * (.35 + .65 * pre) : 0; let dx = hop * (1 - k); if (t > LK1 + .3 && t < TEAR && h2(Math.floor(t * 9), 77) > .93 && o.b % 3 === q % 3) dx += (h2(q, o.b) - .5) * .12; if (tear > 0) dx += (h2(q2, o.b * 5.3) - .5) * 1.15 * tear; o.m.position.x = o.x + dx; const lock = t >= LK1 - .16 + o.i * .05, ch = lock && !(tear > .55 && h2(q2, o.i) > .6) ? o.c : K3[Math.floor(h2(q, o.i * 4.7 + 3) * K3.length)]; o.m.geometry = glyphGeo(ch, { depth: .17, bevel: .013 }); }
  const AL = 'ACEGHIKLMNOSTadeno0123456789#%&'; for (const o of ti.low) { const T = LK2[o.g] + (o.i % 3) * .022, k = E.outExpo(clamp((t - T + .035) / .075)), dir = h1(o.i * 3.3) > .5 ? 1 : -1, roll = ((t * (1.5 + h1(o.i) * 1.6) + h1(o.i * 9)) % 1 - .5) * dir, y = (roll * 1.05) * (1 - k); o.m.position.y = LO.y + y * LO.em * 1.0; o.m.position.x = o.x + (tear > 0 ? (h2(q2, o.i * 2.1) - .5) * .5 * tear : 0); o.m.geometry = glyphGeo(t >= T - .1 ? o.c : AL[Math.floor(h2(Math.floor(t * 11 + o.i), o.i * 2.9) * AL.length)], { depth: .24, bevel: .016 }); }
}
const a7cam = t => { const z = kf(t, [[7.462, 28.6], [7.98, 25.4, E.outQuart], [8.662, 24.1, E.lin], [11.10, 21.62, E.lin], [12.262, 21.05, E.lin], [13.462, 12.9, E.inQuad]]), y = kf(t, [[7.462, 1.18], [11.1, 1.36], [12.4, 1.50], [13.462, 1.62]]), fov = kf(t, [[7.462, 24], [7.95, 46, E.outExpo], [13.462, 42]]), ty = kf(t, [[7.462, 1.7], [11.0, 1.73], [12.3, 1.62], [13.462, 1.83]]); return { pos: [.05 * Math.sin(t * .8), y, z], tgt: [0, ty, z - 9], fov: fov * (1 - .018 * (kick(t, LK1, .2, 2) + kick(t, 11.062, .2, 2))) }; };
const FOC = t => { const c = a7cam(t).pos[2], ttl = c - 17.6, far = c - .6; return kf(t, [[7.462, c - 21], [8.63, c - 20.6], [8.80, ttl, E.outExpo], [9.862, ttl], [10.05, far, E.outExpo], [11.03, far], [11.2, ttl, E.outExpo], [12.262, ttl], [12.45, far, E.outExpo], [13.5, far]]); };
function a7draw(g, t) {
  const cor = corridor(g), c = a7cam(t), cam = camOf(c), end = smooth(13.20, 13.42, t), k = E.outQuad(clamp((t - 7.462) / .3)); poseTitle(t); const lit = [];
  for (const o of ti.cur) { const v = breath(t, o.n + 1) * o.k * (1 - end) * k; lit[o.n] = v; o.m.color.setRGB(o.c[0] * v * 5, o.c[1] * v * 5, o.c[2] * v * 5, THREE.LinearSRGBColorSpace); o.sh.material.uniforms.uC.value.set(...o.c).multiplyScalar(v * .24); o.sh.visible = c.pos[2] - o.z > .5; }
  for (const o of ti.seams) { const v = breath(t * 1.1, o.n + 20) * (1 - end); o.r ? o.m.color.setRGB(1.6 * v, .03 * v, .06 * v, THREE.LinearSRGBColorSpace) : o.m.color.setRGB(.5 * v, 1.5 * v, 1.65 * v, THREE.LinearSRGBColorSpace); } for (const o of ti.tops) { const v = breath(t * .9, o.n + 40) * (1 - end); o.m.color.setRGB(.7 * v, 1.5 * v, 1.7 * v, THREE.LinearSRGBColorSpace); } ti.las.visible = end < .9;
  const near = 1 - smooth(12.0, 12.7, t);
  cor.render(g, cam, { guard: true, long: true, tubes: [1.15, .5, 0, 0, 0, 0, 0], spot: 1.1, haze: .5, env: lerp(.42, .55, end), hemi: .10, extra: ti.G, win: { band: .7 }, spots: [{ p: [-.5, 3.95, 24.2], t: [.05, 1.55, 17.4], c: [.86, .96, 1], k: 21 * near * k, ang: .46, pen: 1 }, { p: [1.6, .35, 21.2], t: [-.2, 1.7, 17.6], c: [.25, .86, .95], k: 13 * near * lit[0], ang: .7, pen: 1 }], points: [{ p: [-1.45, 1.9, 19.6], c: [.10, .85, .92], k: 5 * lit[0] }, { p: [1.45, 1.7, 16.1], c: [1, .03, .07], k: 6.5 * lit[1] }, { p: [-1.4, 1.8, 11.2], c: [.12, .85, .92], k: 4.5 * lit[4] }] },
    { dof: { f: Math.max(1, FOC(t)), a: 12, max: 26 }, exp: 1.3, mb: { cam: camOf(a7cam(t - 1 / 60)), k: .6 }, fog: { c: [.012, .019, .023], d: .021 } });
  return cam;
}
const shotA7 = { id: 'A7', t0: 7.462, t1: 13.462, art: ['M08', 'P03'], init(g) { ti = titleScene(g); }, render(g, t) {
  g.post.vig = .34; if (t < FLIP1) { flipPlate(g, flipAng(t), () => winPlate(g, t), () => a7draw(g, t)); return; }
  g.post.lb = LB; const cam = a7draw(g, t), pj = (x, y, z) => project(cam, [x, y, z]), box2 = (R, hw, h) => { const a = pj(-hw, R.y + h, R.z + .1), b = pj(hw, R.y - h, R.z + .1); return [a[0], a[1], b[0] - a[0], b[1] - a[1]]; };
  // 锁定界面：角标 / 扫描线 / 读数；故障期只有游移的角标
  const U = box2(UP, 1.60, .56), Lw = box2(LO, 1.62, .27), on1 = clamp((t - LK1) / .16), on2 = clamp((t - 11.062) / .16), alive = t < TEAR + .05;
  if (alive) g.ink(c => { const mark = (b, T, k, no, s) => { const q = E.outExpo(k), p = lerp(46, 12, q), pre = t < T; c.globalAlpha = (pre ? .35 : 1) * (no === 1 ? 1 - smooth(9.862, 10.2, t) : 1); ui.corners(c, b[0] - p, b[1] - p, b[2] + p * 2, b[3] + p * 2, 22, 1.6, pre ? '#5e8a90' : C.cyan); if (!pre) { mono(c, decode(s, k * 1.6, t, { seed: no }), b[0] - p, no === 2 ? b[1] - p - 13 : b[1] + b[3] + p + 22, { size: 13, color: '#8fc9ce' }); ui.dot(c, b[0] + b[2] + p - 4, no === 2 ? b[1] - p - 14 : b[1] + b[3] + p + 17, 4.5, Math.floor((t - T) * 6) % 2 && t < T + .7 ? '#5a0a12' : '#ff2a3c'); } c.globalAlpha = 1; }; if (t < 10.7) { c.save(); c.globalAlpha = 1; mark(U, LK1, on1, 1, 'LOCK 01  008.662  dX 0.000'); c.restore(); } if (t > 9.9) mark(Lw, 11.062, on2, 2, 'LOCK 02  011.062  dY 0.000'); }, { gain: 1.2 });
  for (const [T, b] of [[LK1, U], [11.062, Lw]]) { const k = clamp((t - T) / .24); if (k > 0 && k < 1) { const y = b[1] + b[3] * E.ioCubic(k); g.gen('float d=P.y-uB.y;float m=S(uB.x-60.,uB.x+40.,P.x)*S(uB.z+60.,uB.z-40.,P.x);o=vec4(vec3(.8,.97,1.)*(exp(-d*d/5.)*1.5+exp(-abs(d)/30.)*step(d,0.)*.22)*m*uB.w,1.);', { uB: [b[0], y, b[0] + b[2], 1 - k * .5] }, 'add', 'a7.scan'); } }
  const B = [], sp = (T, b, n) => { for (let i = 0; i < 5; i++) { const x = b[0] + b[2] * h1(i * 3.1 + T), y = b[1] + b[3] * (.2 + .75 * h1(i * 5.7 + T)); B.push({ t0: T + i * .012, n, x, y, ang: Math.PI * (h1(i + T) > .5 ? 0 : 1), spread: 2.2, v: [100, 900], life: [.12, .55], seed: i + T, w: 1.7 }); } }; sp(LK1, U, 22); sp(11.062, Lw, 20); for (let i = 0; i < 5; i++) { const T = 8.0 + i * .83; if (T < 12) B.push({ t0: T, n: 5, x: U[0] + U[2] * h1(i * 7.7), y: U[1] + U[3] * h1(i * 2.3), spread: TAU, v: [60, 360], life: [.2, .6], seed: i * 11, w: 1.5 }); } g.ink(c => sparks(c, t, B), { blend: 'add', gain: 2.4 });
  // 演职（极小，左下）
  if (t > 11.062) { const k = clamp((t - 11.062) / .34), a = 1 - smooth(TEAR, TEAR + .1, t); g.ink(c => { c.globalAlpha = a; ui.ln(c, 84, 812, 84, 812 + 104 * E.outExpo(k), 2, C.red); serif(c, 'ヒバナ', 102, 826, { size: 30, weight: 900, color: '#eef2f4', track: .04, a: k }); mono(c, decode('HIBANA -RELOADED-', k * 1.1, t, { seed: 4 }), 102, 858, { size: 14, weight: 700, color: '#c3ced4', track: .06 }); mono(c, decode('WORDS & MUSIC  DECO*27', k, t, { seed: 6 }), 102, 888, { size: 13, color: '#95a1a8', track: .04 }); mono(c, decode('ARRANGEMENT  ROCKWELL', k, t, { seed: 7 }), 102, 908, { size: 13, color: '#95a1a8', track: .04 }); }); }
  g.shake([[LK1, 9, .2], [10.162, 4, .1], [10.462, 4, .1], [10.762, 4, .1], [11.062, 10, .2], [TEAR, 17, .28]], 11); const gl = [8.08, 8.42, 9.40, 10.62, 11.72].find(T => t >= T && t < T + .066); g.post.ca = gl ? 7 : t < 8.7 ? 1.2 : 0; if (gl) g.post.gl = { amp: 34, h: 26, p: .16 }; if (t >= TEAR && t < TEAR + .2) { const k = 1 - (t - TEAR) / .2; g.post.gl = { amp: 150 * k, h: 34, p: .46 }; g.post.ca = 12 * k; } g.post.rad = .05 * smooth(12.6, 13.4, t);
} };

// ---------- A8 门前急刹 ----------
const a8cam = t => { const dt = t - 13.462, z = 8.02 + (12.9 - 8.02) * Math.exp(-dt * 11) , nod = ring(dt - .26, 2.6, 6) * .034; return { pos: [0, lerp(1.62, 1.95, E.outQuart(clamp(dt / .5))), z], tgt: [0, 1.955 + nod * 3, 0], fov: 40 }; };
const shotA8 = { id: 'A8', t0: 13.462, t1: 15.862, art: ['M08', 'P03'], render(g, t) {
  g.post.lb = lerp(LB, 152, E.outExpo(clamp((t - 14.662) / .16))); const fl = t >= 15.262 && t < 15.40 ? (h2(Math.floor((t - 15.262) * 36), 4) > .45 ? .35 : 1.1) : 1, dt = t - 13.462;
  corridor(g).render(g, camOf(a8cam(t)), { guard: true, tubes: [1.15 * fl, .5 * fl, 0, 0, 0, 0, 0], spot: 1.1 * fl, haze: .5, env: .55, heart: { id: 'P03', k: .95 + .05 * Math.sin(t * 5.2) }, win: { band: .75 * fl + .1, bandX: .02 * dt, focus: .55, room: 1.5 } }, { mb: { cam: camOf(a8cam(t - 1 / 60)), k: .7 }, exp: 1.3 });
  g.post.vig = .36; g.post.rad = .06 * kick(t, 13.462, .3, 1.5); g.shake([[13.70, 7, .3, Math.PI / 2]], 13);
} };

// ---------- A9 门面轻叩 ----------
const PUSH = [16.0, 16.15, 16.3, 16.45, 16.59], PPM = [1120, 1290, 1455, 1620, 1770, 1910];
/** A9 机位：正对玻璃，叩门触点从画面 (1236,618) 归到 KNOCK.screen */
const a9cam = t => { const ppm = stairs(t, PUSH, PPM, .085) * (1 + .010 * (t - 15.862)) * (1 + .012 * (kick(t, 16.67, .12, 2) + kick(t, 16.82, .12, 2) + .6 * kick(t, 16.9, .1, 2) + .6 * kick(t, 17.04, .1, 2))), k = inv(PPM[0], PPM[5], ppm); return knockCam(ppm, lerp(1236, KNOCK.screen[0], k), lerp(618, KNOCK.screen[1], k)); };
const shotA9 = { id: 'A9', t0: 15.862, t1: 17.062, art: ['P03'], render(g, t) {
  g.post.lb = 152; const n = idx(t, PUSH) + 1, foc = [.05, .25, .45, .65, .85, 1][n], beats = [15.862, ...PUSH, 16.67, 16.82], amp = [.06, .13, .22, .33, .45, .58, .95, 1.12]; let pink = .05; beats.forEach((T, i) => { if (t >= T) pink = .05 + .035 * i + amp[i] * Math.pow(1 - clamp((t - T) / (i === 7 ? .5 : .42)), 1.5); });
  corridor(g).render(g, a9cam(t), { who: null, heart: null, tubes: [1.15, .5, 0, 0, 0, 0, 0], spot: 1.0, strip: .8, haze: 0, env: .5, win: { band: .85, bandX: -.03 + .02 * n, pink: pink * .85, pinkF: 5.2, focus: foc, room: 1.8 - n * .16, frost: .8 + .2 * foc } }, { exp: 1.25, ao: { r: .2, k: 1.2 } });
  ripple(g, KNOCK.waves, { glow: .55, line: .75 }); knockHud(g, t, n);
  g.ink(c => { const [x, y] = KNOCK.screen; for (const [T, X] of [[16.67, x - 232], [16.82, x + 232]]) lyric(c, t, { text: 'コン', times: T, x: X, y: y + 178, size: 148, sx: .86, track: -.03, align: 'c', color: '#eef6f8', boxColor: C.cyan, life: .5 }); }, { gain: 1.05 });
  g.shake([[15.862, 6, .16], ...PUSH.map((T, i) => [T, 3 + i, .1]), [16.67, 7, .14], [16.82, 8, .14]], 17); g.post.vig = .4;
} };
export default [shotA1, shotA2, shotA3, shotA4, shotA5, shotA6, shotA7, shotA8, shotA9];
