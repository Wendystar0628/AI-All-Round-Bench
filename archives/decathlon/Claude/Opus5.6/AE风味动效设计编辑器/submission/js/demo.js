// 示例「锻字」：全部由普通图层、节点、关键帧、表达式、材质与粒子模拟搭成。
// 改「文字」节点的内容即可换字，笔画、字块、受击变形与火星都会重新生成。
import * as model from './core/model.js';
import { G } from './core/anim.js';

export const DEMO_FONTS = ['strokes'];
const E3 = 1 / 3;
// 关键帧速记：[时间, 值, 模式]，模式 l 线性 / e 缓入缓出 / o 只缓出 / i 只缓入 / h 定格
const keys = (p, list, start = 0) => { p.k = list.map(([t, v, m = 'l']) => ({ t: t - start, v: structuredClone(v), im: m === 'e' || m === 'i' ? 'b' : m === 'h' ? 'h' : 'l', om: m === 'e' || m === 'o' ? 'b' : m === 'h' ? 'h' : 'l' })); const n = Array.isArray(list[0][1]) && !p._m?.def.spatial ? list[0][1].length : 1; for (const k of p.k) { if (k.im === 'b') k.ie = Array.from({ length: n }, () => [0, .45]); if (k.om === 'b') k.oe = Array.from({ length: n }, () => [0, .45]); } p.v = structuredClone(list[0][1]); return p; };
const set = (o, v) => { for (const k in v) { if (!o[k]) throw new Error('示例属性不存在：' + k); o[k].v = v[k]; } };

export function buildDemo() {
  model.newProject(); G.project.name = '锻字'; const c = model.mkComp({ name: '锻字', w: 1920, h: 1080, fps: 30, dur: 15, wa: [0, 15], bg: [.02, .02, .023], mb: { on: true, angle: 180, phase: -90, n: 24 } }); G.project.main = c.id;
  const X = 960, Y = 540, C = [X, Y, 0], g = c.graph, L = {};
  const layer = (type, name, o = {}) => { const l = model.mkLayer(c, type, { name, ...o }); c.layers.push(l); L[name] = l; return l; };
  const node = (type, name, x, y, over = {}) => { const n = model.mkItem(type, over, name); n.x = x; n.y = y; n.col = true; g.nodes.push(n); return n; };
  const link = (a, ap, b, bp) => g.links.push({ id: model.newId('k'), from: [a.id, ap], to: [b.id, bp] });

  // 五次锤击：时刻、落点（世界坐标）、起锤角度、力度
  const HIT = [[6.5, [770, 410], 30, .55], [7.5, [1150, 420], 34, .7], [8.25, [800, 700], 36, .8], [8.75, [1130, 700], 34, .85], [9.75, [960, 560], 58, 1.6]], LAST = 9.75;

  // ---------- 图层（自上而下） ----------
  const grade = layer('adjust', '成片调色'), ctl = layer('null', '控制'), cam = layer('camera', '摄像机'), key = layer('light', '主光'), fillL = layer('light', '补光'), glow = layer('light', '炽光'), tipL = layer('light', '笔尖光'), env = layer('light', '炉房环境');
  const sparks = layer('particle', '锤击火星', { in: 6.4, out: 15 }), tipS = layer('particle', '笔尖火星', { in: 0, out: 5.2 });
  const head = layer('geo3d', '锤头', { in: 5.7, out: 11.2 }), haft = layer('geo3d', '锤柄', { in: 5.7, out: 11.2 }), swing = layer('null', '挥锤', { in: 5.7, out: 11.2 }), aim = layer('null', '锤位', { in: 5.7, out: 11.2 });
  const block = layer('geo3d', '字块'), grid = layer('shape', '石笔米字格', { out: 6 }), table = layer('geo3d', '锻台');

  // ---------- 节点：文字 → 笔画 → 字块 → 受击变形 ----------
  const nText = node('text', '文字', 0, 0, { text: '金', font: 'strokes', size: 800 }), nCen = node('center', '居中', 236, 0), nWrite = node('write', '笔画书写', 472, 0, { pace: 'each', gap: 12, ease: true }), nUni = node('boolean', '并成一体', 708, 0, { mode: 'union' }), nOff = node('offset', '加粗', 944, 0, { d: 0 }), nExt = node('extrude', '挤出成块', 1180, 0, { depth: 6, bevel: 3, bevelD: 100, bseg: 3, size: 24, dseg: 4, align: 'back' }), nDent = node('fdeform', '锤痕压陷', 1416, 0, { mode: 'flat', dir: [0, 0, 1], amt: 30 }), nSpread = node('fdeform', '受击外延', 1652, 0, { mode: 'vec', amt: 10 }), nHeat = node('fheat', '受击升温', 1888, 0, { base: 100, add: 0 });
  link(nText, 'geo', nCen, 'geo'); link(nCen, 'geo', nWrite, 'geo'); link(nWrite, 'geo', nUni, 'geo'); link(nUni, 'geo', nOff, 'geo'); link(nOff, 'geo', nExt, 'geo'); link(nExt, 'geo', nDent, 'geo'); link(nDent, 'geo', nSpread, 'geo'); link(nSpread, 'geo', nHeat, 'geo'); link(nHeat, 'geo', block, 'geo');
  const dents = HIT.map(([t, [x, y], , f], i) => { const n = node('fFall', '锤痕 ' + (i + 1), 472 + (i % 3) * 200, 260 + Math.floor(i / 3) * 150, { position: [x, y, -70], radius: i === 4 ? 430 : 210, soft: i === 4 ? 62 : 55, str: 0 }); keys(n.p.str, [[t - .02, 0], [t + .035, 100 * Math.min(1, f)]]); return n; });
  const nMix = node('fMix', '锤痕叠加', 1160, 300, { mode: 'max' }); link(dents[0], 'field', nMix, 'a'); dents.slice(1).forEach(d => link(d, 'field', nMix, 'b')); link(nMix, 'field', nDent, 'field'); link(nMix, 'field', nSpread, 'field');
  const nNow = node('fFall', '当前锤点', 1416, 300, { position: [...HIT[0][1], -90], radius: 300, soft: 85, str: 100 }); keys(nNow.p.position, HIT.map(([t, p], i) => [i ? HIT[i - 1][0] + .4 : 0, [...p, -90], 'h'])); nNow.p.position.k.forEach(k => k.sm = 'line'); keys(nNow.p.radius, [[0, 260, 'h'], [9.2, 460, 'h']]); keys(nNow.p.str, [[0, 0, 'h'], [6.3, 100, 'h']]);
  const nTip = node('fFall', '笔尖热区', 1416, 470, { position: [X, Y, 0], radius: 420, soft: 100 }), nHot = node('fMix', '热区合成', 1652, 330, { mode: 'max' }); nTip.p.position.x = 'p = thisComp.node("笔画书写").out("笔尖位置");\nthisComp.layer("字块").toWorld(p)'; keys(nTip.p.str, [[0, 100], [3.95, 100], [4.5, 0]]); link(nNow, 'field', nHot, 'a'); link(nTip, 'field', nHot, 'b'); link(nHot, 'field', nHeat, 'field');

  // 书写、并合、成块
  keys(nWrite.p.u, [[0, 1.6], [4, 100]]); keys(nOff.p.d, [[0, 2], [4, 2, 'e'], [4.9, 9, 'e'], [6.49, 9], [6.55, 9.6], [7.5, 9.6], [7.56, 10.3], [8.25, 10.3], [8.31, 11], [9.74, 11], [9.82, 14]]);
  keys(nExt.p.depth, [[0, 7], [4.15, 7, 'e'], [5.7, 104, 'e'], [6.49, 104], [6.55, 101], [7.49, 101], [7.55, 97], [8.24, 97], [8.3, 93], [8.74, 93], [8.8, 89], [9.74, 89], [9.81, 76]]); keys(nExt.p.bevel, [[0, 3], [4.15, 3, 'e'], [5.7, 13, 'e']]);
  keys(nHeat.p.add, [[0, 120], [3.95, 120], [4.5, 0], ...HIT.flatMap(([t, , , f]) => [[t - .03, 0], [t + .02, f > 1 ? 210 : 150 * f, 'o'], [t + (f > 1 ? .55 : .42), 0]])]); keys(nSpread.p.amt, [[0, 0], [6.49, 4], [8.8, 9], [9.74, 9], [9.82, 20]]);

  // ---------- 字块材质 ----------
  block.tr.position.v = [...C]; block.mb = false; set(block.mat, { base: [.60, .625, .66], metal: 100, rough: 34, emit: [1, .31, .022], emitVar: 30, bump: 14, bumpS: 128, scale: 0 });
  block.mat.emitI.x = 'heat = thisComp.layer("控制").effect("热度").v;\nheat * 0.95';
  keys(block.mat.bump, [[4, 10], [6.5, 14], [8.8, 24], [9.8, 32]]); keys(block.mat.scale, [[9.9, 0, 'e'], [12.4, 22, 'e']]); keys(block.mat.emitVar, [[4, 14], [6, 52], [9.9, 52, 'e'], [12, 90, 'e']]); keys(block.mat.rough, [[9.8, 34, 'e'], [12.6, 40, 'e']]);

  // ---------- 总控：热度与震动 ----------
  ctl.visible = true; ctl.tr.position.v = [120, 120, 0]; const heat = model.mkItem('slider', { v: 100 }, '热度'), quake = model.mkItem('slider', { v: 0 }, '震动'); ctl.fx = [heat, quake];
  keys(heat.p.v, [[0, 96], [3.9, 100, 'e'], [4.35, 215, 'e'], [5.6, 150, 'e'], [6.48, 142], [6.54, 175, 'o'], [7.48, 146], [7.54, 182, 'o'], [8.23, 156], [8.29, 190, 'o'], [8.73, 172], [8.79, 200, 'o'], [9.73, 160], [9.79, 260, 'o'], [10.35, 165], [11.1, 84], [11.8, 30], [12.6, 0, 'i']]);
  keys(quake.p.v, HIT.flatMap(([t, , , f]) => [[t - .01, 0], [t + .02, 20 * f, 'o'], [t + (f > 1 ? 1 : .55), 0]]));

  // ---------- 锻台与米字格 ----------
  table.content.push(model.mkItem('box', { size: [5200, 4200, 240], position: [0, 0, 121], bevel: 10, seg: 2 })); set(table.mat, { base: [.20, .205, .22], metal: 78, rough: 56, bump: 34, bumpS: 210, scale: 58 });
  const W = 860, path = (a) => a.map(([x0, y0, x1, y1]) => ({ c: false, v: [[x0, y0, 0, 0, 0, 0], [x1, y1, 0, 0, 0, 0]] }));
  grid.threeD = true; grid.tr.position.v = [X, Y, -1]; const h = W / 2; grid.content.push(model.mkItem('rect', { size: [W, W] }, '外框')); const cross = model.mkItem('path', {}, '十字与对角'); cross.p.path.v = path([[-h, 0, h, 0], [0, -h, 0, h], [-h, -h, h, h], [h, -h, -h, h]]); grid.content.push(cross, model.mkItem('roughen', { amt: 1.4, size: 60 }));
  set(grid.style, { fillOn: false, strokeOn: true, stroke: [.62, .66, .70], strokeW: 2.6 }); set(grid.mat, { lit: false }); keys(grid.tr.opacity, [[0, 42], [4, 42, 'e'], [5.2, 0, 'e']]);

  // ---------- 铁锤 ----------
  const R = 1180, ZH = -104; aim.threeD = swing.threeD = true; swing.tr.position.v = [0, 0, 0]; head.tr.position.v = [0, 0, 0]; haft.tr.position.v = [0, 0, 0]; swing.parent = aim.id; head.parent = haft.parent = swing.id; aim.tr.rotation.v = -21; const cs = Math.cos(-21 * Math.PI / 180), sn = Math.sin(-21 * Math.PI / 180), at = ([x, y], z = ZH) => [x + R * cs, y + R * sn, z];
  const aimK = [[5.7, at([1130, 250], -330), 'e'], [6.12, at(HIT[0][1], ZH), 'e']]; HIT.forEach(([t, p], i) => { const z = ZH + i * 5 + (i === 4 ? 12 : 0); if (i) aimK.push([t - .22, at(p, z), 'e']); aimK.push([t + .1, at(p, z), 'e']); }); aimK.push([10, at([HIT[4][1][0], HIT[4][1][1]], -92), 'e'], [10.9, at([1560, -200], -520), 'e']); keys(aim.tr.position, aimK); aim.tr.position.k.forEach(k => k.sm = 'auto');
  const sw = [[5.7, -52, 'e'], [6.2, -34, 'e']]; HIT.forEach(([t, , a, f], i) => { const up = t - [.3, .42, .34, .24, .5][i]; if (i) sw.push([up, -a, 'e']); if (i === 4) sw.push([t - .16, -a - 6, 'e']); sw.push([t, 0, 'l'], [t + .035, 0, 'l'], [t + .13, i === 4 ? -2 : -5, 'e']); }); sw.push([9.98, -3, 'e'], [10.75, -60, 'e']); keys(swing.tr.rotY, sw); // 下落段：缓起、直冲、无缓入
  head.content.push(model.mkItem('cyl', { r: 118, r2: 104, h: 112, position: [-R, 0, -56], axis: 'z', bevel: 16, seg: 8, hseg: 2 }, '锤面'), model.mkItem('box', { size: [176, 176, 150], position: [-R, 0, -170], bevel: 14, seg: 3 }, '锤腰'), model.mkItem('cyl', { r: 100, r2: 112, h: 96, position: [-R, 0, -282], axis: 'z', bevel: 14, seg: 8, hseg: 2 }, '锤尾')); set(head.mat, { base: [.46, .475, .50], metal: 100, rough: 33, bump: 12, bumpS: 60, scale: 14 }); head.mb = haft.mb = true;
  haft.content.push(model.mkItem('cyl', { r: 34, r2: 27, h: 1300, position: [-R + 560, 0, -170], axis: 'x', bevel: 8, seg: 28 })); set(haft.mat, { base: [.46, .27, .14], metal: 0, rough: 52, bump: 10, bumpS: 40 });

  // ---------- 灯光 ----------
  const lo = (l, o) => set(l.opt, o); key.tr.position.v = [260, -760, -1900]; lo(key, { kind: 'dir', color: [.80, .88, 1], target: [980, 600, 0], size: 90, dark: 100 }); keys(key.opt.intensity, [[0, 125], [4, 115, 'e'], [6, 120, 'e'], [11, 105, 'e'], [13.5, 200, 'e']]); keys(key.opt.color, [[0, [.80, .87, .96]], [10, [.84, .89, .96], 'e'], [13.5, [1, .965, .92], 'e']]);
  fillL.tr.position.v = [700, 2100, -1500]; lo(fillL, { kind: 'dir', color: [.86, .80, .74], target: [X, Y, 0], shadow: false }); keys(fillL.opt.intensity, [[0, 26], [11, 30, 'e'], [13.5, 60, 'e']]);
  glow.tr.position.v = [X, Y, -210]; lo(glow, { kind: 'point', color: [1, .40, .11], falloff: 1500, shadow: false }); glow.opt.intensity.x = '// 随字块热度照亮锻台\nheat = thisComp.layer("控制").effect("热度").v;\ngrow = linear(time, 0, 5.2, 0.12, 1);\nheat * 1.15 * grow'; keys(glow.tr.position, [[0, [X, Y, -210]], [5.7, [X, Y, -260], 'e']]);
  tipL.tr.position.x = 'p = thisComp.node("笔画书写").out("笔尖位置");\nq = thisComp.layer("字块").toWorld(p);\nq + [0, 0, -60]'; lo(tipL, { kind: 'point', color: [1, .55, .2], falloff: 900, shadow: false }); keys(tipL.opt.intensity, [[0, 420], [3.8, 420, 'e'], [4.3, 0, 'e']]);
  lo(env, { kind: 'env', sky: [.34, .39, .46], ground: [.17, .14, .12], key: [1, .95, .88], ao: 72 }); keys(env.opt.intensity, [[0, 70], [5, 70, 'e'], [11, 66, 'e'], [13.5, 128, 'e']]); keys(env.opt.softbox, [[0, 40], [11, 50, 'e'], [13.5, 112, 'e']]); keys(env.opt.rot, [[0, -20], [9.8, -14, 'e'], [14, 24, 'e']]);

  // ---------- 摄像机：俯看书写 → 倾斜看厚度 → 重击推近 → 回正停稳 ----------
  const view = (tilt, dist, yaw = 0, t = C) => { const a = tilt * Math.PI / 180, b = yaw * Math.PI / 180; return [t[0] + Math.sin(b) * Math.cos(a) * dist, t[1] + Math.sin(a) * dist, t[2] - Math.cos(a) * Math.cos(b) * dist]; }, F = [X, Y + 6, -40], F2 = [X, Y - 26, -60];
  const shake = '// 锤击震动：幅度取自总控\na = thisComp.layer("控制").effect("震动").v;\nvalue + [Math.sin(time * 71) * a, Math.cos(time * 83) * a * 0.8, 0]';
  keys(cam.tr.position, [[0, view(9, 2480, 0, F), 'e'], [3.9, view(12, 2350, 0, F), 'e'], [6.2, view(33, 2600, -9, F2), 'e'], [8.9, view(35, 2520, -5, F2), 'e'], [9.6, view(37, 2620, -4, F2), 'e'], [10.2, view(35, 2440, -2, F2), 'e'], [13.9, view(19, 2440, 7, F), 'e']]); keys(cam.opt.target, [[0, F, 'e'], [3.9, F, 'e'], [6.2, F2, 'e'], [10.2, F2, 'e'], [13.9, F, 'e']]); cam.tr.position.x = cam.opt.target.x = shake; set(cam.opt, { fov: 39.6, dof: true, focus: 2400, aperture: 9 }); cam.opt.focus.x = 'length(transform.position, target)';

  // ---------- 火星 ----------
  set(sparks.opt, { size0: 10, size1: 3, sizeR: 60, col0: [1, .93, .72], col1: [1, .52, .13], col2: [.62, .10, .02], op1: 10, gain: 240, trailLen: .1, trailW: 62, trailCol: [1, .36, .06], seed: 7, max: 6000 });
  const em = sparks.emitters[0]; em.name = '击打飞溅'; set(em.p, { from: 'surface', rate: 0, dirMode: 'normal', spread: 74, speed: 1500, speedR: 72, life: 1.15, lifeR: 62, drag: .75, inherit: 0 }); keys(em.p.rate, HIT.flatMap(([t, , , f], i) => { const n = [3600, 5000, 6200, 7000, 16000][i], w = i === 4 ? .085 : .06; return [[t - .004, 0, 'h'], [t + .006, n, 'h'], [t + w, 0, 'h']]; }).sort((a, b) => a[0] - b[0])); em.p.rate.k[0].t = 0; keys(em.p.speed, [[6.4, 1050, 'h'], [7.4, 1200, 'h'], [8.2, 1350, 'h'], [9.4, 2700, 'h']]); keys(em.p.life, [[6.4, .95, 'h'], [9.4, 1.7, 'h']]);
  sparks.forces[0].p.g.v = [0, 260, 1900]; const col = (l, name, src, o) => { const k = model.mkItem('collider', o, name); l.colliders.push(k); link(src, 'geo', l, k.id + ':src'); };
  link(block, 'geo', sparks, em.id + ':src'); link(nNow, 'field', sparks, em.id + ':mask'); col(sparks, '落到锻台', table, { bounce: 42, fric: 22, gap: 2, sec: 3, secMin: 420, secSpeed: 420, secLife: .42, secSize: 58 }); col(sparks, '弹在字块', block, { bounce: 36, fric: 20, gap: 2 });
  set(tipS.opt, { size0: 4.2, size1: 1.4, sizeR: 55, gain: 120, trailLen: .06, trailW: 60, max: 1500, seed: 3 }); const e2 = tipS.emitters[0]; e2.name = '笔尖'; set(e2.p, { from: 'point', dirMode: 'dir', dir: [0, 0, -1], spread: 78, speed: 460, speedR: 70, life: .62, lifeR: 60, drag: 1.6, inherit: 0 }); e2.p.position.x = 'p = thisComp.node("笔画书写").out("笔尖位置");\nthisComp.layer("字块").toWorld(p) + [0, 0, -10]'; e2.p.rate.x = '// 只在落笔时迸火星\nthisComp.node("笔画书写").out("落笔") * 95'; tipS.forces[0].p.g.v = [0, 120, 1500]; col(tipS, '落到锻台', table, { bounce: 30, fric: 30, gap: 1 });

  // ---------- 成片调色 ----------
  const fg = model.mkItem('glow', { th: 58, r: 58, i: 60, tint: [1, .62, .30] }, '炽热光晕'), ex = model.mkItem('expo', { e: 0, c: 8, g: 1 }, '曝光'), vg = model.mkItem('vignette', { amt: 46, size: 62, soft: 78 }); grade.fx = [fg, ex, vg]; fg.p.i.x = 'heat = thisComp.layer("控制").effect("热度").v;\n12 + heat * 0.4';

  sound(layer);
  c.markers = [{ t: 0, name: '写成' }, { t: 4, name: '成块' }, { t: 6.5, name: '锻打' }, { t: 9.75, name: '重击' }, { t: 10.6, name: '冷却' }, { t: 14, name: '定型' }]; model.hydrate(); return c;
}
function sound(layer) {
  const a = (name, inst, notes, o = {}) => { const l = layer('audio', name); l.opt.inst.v = inst; l.notes = notes; set(l.opt, o); return l; }, H = [6.5, 7.5, 8.25, 8.75, 9.75], V = [.55, .68, .76, .84, 1.2];
  a('炉火低鸣', 'drone', [[0, 38, 13.4, .5]], { vol: 34, tone: 14, attack: 1500, verb: 30 }); a('炭火', 'ember', [[0, 60, 12.6, .5]], { vol: 34, tone: 40, pan: -20 });
  a('笔触', 'brush', Array.from({ length: 8 }, (_, i) => [i * .5, 60 + (i % 3) * 2, .4, [.62, .7, .66, .72, .7, .5, .5, .85][i]]), { vol: 62, tone: 46, verb: 34 }); a('落笔音', 'pluck', [50, 53, 57, 60, 57, 62, 65, 62].map((n, i) => [i * .5, n, .4, .55 + i * .03]), { vol: 34, tone: 38, verb: 55, decay: 130 });
  a('风箱', 'riser', [[4, 50, 2.02, .8], [8.95, 45, .78, .9]], { vol: 46, tone: 34, verb: 25 }); a('成块', 'taiko', [[4, 36, .6, .7], [6, 33, .5, .4]], { vol: 60, tone: 20, verb: 40 });
  a('铁砧', 'anvil', H.map((t, i) => [t, [69, 71, 69, 74, 62][i], .6, V[i] * .8]), { vol: 58, tone: 46, decay: 95, verb: 42 }); a('重锤', 'thud', H.map((t, i) => [t, [38, 38, 40, 40, 31][i], .5, V[i]]), { vol: 92, tone: 42, drive: 12, verb: 20 }); a('大鼓', 'taiko', [[6.5, 36, .5, .45], [7.5, 36, .5, .55], [8.25, 38, .5, .6], [8.75, 40, .5, .7], [9.25, 43, .3, .25], [9.75, 29, .8, 1.25]], { vol: 84, tone: 34, decay: 120, verb: 40 });
  a('余震', 'kick', [[9.75, 30, .8, 1]], { vol: 84, decay: 190, tone: 30 }); a('淬火', 'hiss', [[10.15, 60, 2.6, .5]], { vol: 30, tone: 34, attack: 260, verb: 40, pan: 14 }); a('弦垫', 'pad', [[4.2, 38, 5.4, .5], [4.2, 45, 5.4, .4], [9.9, 38, 3.6, .7], [9.9, 50, 3.6, .5], [9.9, 57, 3.6, .5], [9.9, 62, 3.6, .45]], { vol: 34, tone: 26, attack: 900, verb: 60 }); a('钟磬', 'bell', [[9.76, 50, 3, .5], [13.25, 74, 2, .32]], { vol: 40, tone: 40, decay: 110, verb: 60 });
}
void E3;
