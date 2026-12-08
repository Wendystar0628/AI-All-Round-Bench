// 生成默认三维场景资源 nos/Demo/helicopter-24.scene：世界（地形/障碍/树）、材质、机体部件、镜头与默认演出的飞行记录。
// 默认演出的“飞行记录”由真实飞控程序（nos/Programs/flight/fcs.ns）在物理模型上闭环飞行得到：
// 记录里保存的是实际输入与控制时序，播放时由飞行场景进程按记录重新演化，结局不随预算变化。
const fs = require('fs'), path = require('path');
global.window = undefined;
const NS = require('../app/js/nsvm.js'); const NSC = require('../app/js/nsc.js'); const PH = require('../app/js/physics.js');
const ROOT = path.join(__dirname, '..');

function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function buildWorld() {
  const r = mulberry(24);
  const world = {
    size: 560, seed: 3,
    sky: { top: '#2b3a78', mid: '#8c8fc8', hor: '#f4c9a4', sun: { dir: [-0.5, 0.62, 0.42], color: '#ffe8c4', intensity: 3.4 }, fog: { color: '#d9b9a8', near: 90, far: 560 }, ambient: '#8a93c4', hemiGround: '#4a4636' },
    terrain: {
      base: 0, seed: 3, colors: { low: '#5f8a45', high: '#a39a68', rock: '#8c8277' },
      hills: [{ x: -150, z: 100, r: 80, h: 16 }, { x: 130, z: -140, r: 85, h: 20 }, { x: 215, z: 130, r: 95, h: 24 }, { x: -130, z: -160, r: 95, h: 22 }, { x: 20, z: 170, r: 70, h: 10 }, { x: -240, z: -20, r: 70, h: 14 }, { x: 70, z: -230, r: 70, h: 15 }, { x: -60, z: 225, r: 70, h: 15 }, { x: 250, z: -10, r: 80, h: 18 }, { x: 120, z: 80, r: 22, h: 3.2 }],
      pads: [{ id: 'A', x: 0, z: 0, r: 7.2, h: 0.6 }, { id: 'B', x: 62, z: 22, r: 7.2, h: 0.9 }],
      flats: [{ x: -20, z: -14, w: 40, d: 30, h: 0.5 }, { x: 31, z: 11, w: 70, d: 7, h: 0.75 }, { x: 84, z: 40, w: 30, d: 22, h: 0.9 }]
    },
    obstacles: [
      { id: 'hangar', type: 'hangar', x: -22, z: -17, w: 18, d: 10, h: 7, rot: 0.12, mat: 'hangar' },
      { id: 'tower', type: 'tower', x: 28, z: -30, w: 4.2, d: 4.2, h: 15, rot: 0, mat: 'concrete' },
      { id: 'crate1', type: 'box', x: 46, z: -6, w: 6, d: 2.5, h: 2.6, rot: 0.1, mat: 'container1' },
      { id: 'crate2', type: 'box', x: 48.5, z: -9.5, w: 6, d: 2.5, h: 2.6, rot: -0.05, mat: 'container2' },
      { id: 'crate3', type: 'box', x: 47, z: -6.2, w: 6, d: 2.5, h: 2.6, rot: 0.1, y0: 2.4, mat: 'container3' },
      { id: 'depot', type: 'box', x: 88, z: 44, w: 14, d: 8, h: 6, rot: -0.3, mat: 'hangar2' },
      { id: 'tank1', type: 'tank', x: 70, z: -22, w: 6, d: 6, h: 6.5, rot: 0, mat: 'tank' },
      { id: 'tank2', type: 'tank', x: 78, z: -22, w: 6, d: 6, h: 6.5, rot: 0, mat: 'tank' },
      { id: 'shed', type: 'box', x: -6, z: 26, w: 7, d: 5, h: 3.4, rot: 0.4, mat: 'shed' }
    ],
    trees: [], grass: { seed: 11, count: 5200, radius: 70 }
  };
  const keep = (x, z) => { for (const p of world.terrain.pads) if (Math.hypot(x - p.x, z - p.z) < 16) return false; for (const o of world.obstacles) if (Math.hypot(x - o.x, z - o.z) < Math.max(o.w, o.d) + 6) return false; if (Math.abs(z - (x * 0.35 + 0)) < 12 && x > -10 && x < 100) return false; return true; };
  let tries = 0; while (world.trees.length < 170 && tries++ < 4000) {
    const ang = r() * Math.PI * 2, rad = 26 + Math.pow(r(), 0.8) * 300; const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
    if (!keep(x, z)) continue; world.trees.push({ x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, h: Math.round((5 + r() * 7) * 10) / 10, k: r() < 0.7 ? 0 : 1 });
  }
  return world;
}

const PURPLE = '#6a2fc0', PURPLE2 = '#4b1f8e', YELLOW = '#ffd21f';
function buildModel() {
  const P = [];
  const part = (id, shape, mat, pos, extra) => P.push(Object.assign({ id, parent: 'root', shape, mat, pos: pos || [0, 0, 0] }, extra || {}));
  part('fuselage', { type: 'lathe', axis: 'x', seg: 36, profile: [[2.18, 0.05], [2.0, 0.3], [1.72, 0.5], [1.3, 0.68], [0.7, 0.8], [0, 0.84], [-0.7, 0.8], [-1.3, 0.66], [-1.9, 0.46], [-2.3, 0.34], [-2.5, 0.3]], squash: [1, 1.04, 0.94] }, 'body', [0, 0.02, 0]);
  part('cockpit', { type: 'sphere', r: 0.56, scale: [1.2, 0.74, 0.92] }, 'glass', [1.55, 0.24, 0], { hp: true });
  part('belly', { type: 'box', size: [2.6, 0.16, 1.1], round: 0.06 }, 'bodyDark', [0.2, -0.78, 0]);
  part('cowl', { type: 'capsule', r: 0.4, len: 1.5, axis: 'x' }, 'bodyPlain', [-0.35, 0.82, 0], { extra: [{ type: 'box', size: [1.45, 0.03, 0.2], off: [0, 0.4, 0], mat: 'bodyYellow' }] });
  part('exhaust', { type: 'cyl', r0: 0.13, r1: 0.16, len: 0.5, axis: 'x' }, 'metal', [-1.25, 1.0, 0.22]);
  part('doorL', { type: 'box', size: [0.95, 0.64, 0.04], round: 0.015 }, 'bodyYellow', [-0.58, 0.08, -0.8], { debris: true });
  part('doorR', { type: 'box', size: [0.95, 0.64, 0.04], round: 0.015 }, 'bodyYellow', [-0.58, 0.08, 0.8], { debris: true });
  part('boom', { type: 'cyl', r0: 0.3, r1: 0.1, len: 3.1, axis: 'x', off: [0, 0, 0] }, 'bodyPlain', [-3.05, 0.5, 0], { debris: true, extra: [{ type: 'box', size: [0.5, 0.04, 1.25], off: [-1.1, 0, 0], mat: 'bodyYellow' }] });
  part('fin', { type: 'fin' }, 'bodyYellow', [-4.2, 0.5, 0], { debris: true, extra: [{ type: 'sphere', r: 0.07, off: [-0.28, 1.0, 0], mat: 'beacon' }] });
  part('tailrotor', { type: 'tailrotor' }, 'blade', [-4.45, 0.95, 0.1], { debris: true, spin: { axis: [0, 0, 1], src: 'trot' } });
  part('skidL', { type: 'skid' }, 'metal', [0, -0.92, -0.62], { debris: true });
  part('skidR', { type: 'skid' }, 'metal', [0, -0.92, 0.62], { debris: true });
  part('mast', { type: 'cyl', r0: 0.1, r1: 0.1, len: 0.4, axis: 'y' }, 'metal', [0, 0.95, 0]);
  part('hub', { type: 'cyl', r0: 0.21, r1: 0.21, len: 0.16, axis: 'y' }, 'metal', [0, 1.14, 0], { spin: { axis: [0, 1, 0], src: 'rot', neg: true } });
  for (let i = 0; i < 4; i++) part('blade' + i, { type: 'blade' }, 'blade', [2.0, 0, 0], { parent: 'hub', rotY: -i * Math.PI / 2, debris: true });
  part('antenna', { type: 'cyl', r0: 0.012, r1: 0.006, len: 0.6, axis: 'y' }, 'metal', [-1.5, 1.15, 0], { debris: true });
  part('light', { type: 'sphere', r: 0.09, scale: [1, 0.8, 1] }, 'lamp', [2.05, -0.38, 0]);
  return P;
}
function buildMaterials() {
  return {
    body: { color: PURPLE, rough: 0.26, metal: 0.45, tex: 'livery24', burn: true }, bodyPlain: { color: PURPLE, rough: 0.28, metal: 0.45, burn: true }, bodyDark: { color: PURPLE2, rough: 0.4, metal: 0.4 }, bodyYellow: { color: YELLOW, rough: 0.3, metal: 0.35, burn: true },
    glass: { color: '#8cc4f0', rough: 0.03, metal: 0.85, opacity: 0.38 }, metal: { color: '#aab0be', rough: 0.35, metal: 0.9 }, blade: { color: '#1b1b24', rough: 0.5, metal: 0.2 },
    lamp: { color: '#fff7c8', emissive: '#fff2a0', rough: 0.2 }, beacon: { color: '#ff3b30', emissive: '#ff2d20', rough: 0.3 },
    hangar: { color: '#9aa7b8', rough: 0.55, metal: 0.4, tex: 'hangar' }, hangar2: { color: '#c0a58d', rough: 0.7, tex: 'hangar' }, concrete: { color: '#b9bcc4', rough: 0.85, tex: 'concrete' },
    container1: { color: '#c0452e', rough: 0.55, metal: 0.3, tex: 'container' }, container2: { color: '#2c6fb0', rough: 0.55, metal: 0.3, tex: 'container' }, container3: { color: '#d9a431', rough: 0.55, metal: 0.3, tex: 'container' },
    tank: { color: '#d9dde6', rough: 0.4, metal: 0.6 }, shed: { color: '#8a6a4a', rough: 0.8 }, trunk: { color: '#5a4030', rough: 0.9 }, leaf: { color: '#2f6b3a', rough: 0.85 }, leaf2: { color: '#4f7d36', rough: 0.85 },
    ground: { color: '#ffffff', rough: 0.95, tex: 'ground' }, padA: { color: '#ffffff', rough: 0.7, tex: 'padA' }, padB: { color: '#ffffff', rough: 0.7, tex: 'padB' }, road: { color: '#4a4d57', rough: 0.9, tex: 'asphalt' }
  };
}
function buildScene() {
  return {
    format: 'nos-scene/1', name: 'helicopter-24', title: '24 号直升机 · 默认演出', fps: 60, duration: 15, kind: 'record',
    world: buildWorld(), materials: buildMaterials(), textures: {
      livery24: { kind: 'livery', base: PURPLE, stripe: YELLOW, trim: '#2a1060', text: '24' }, ground: { kind: 'ground', a: '#d2d4c2', b: '#e6e8d2', c: '#b9b49a' }, padA: { kind: 'pad', label: 'A', base: '#7f8794', ring: '#ffd21f' }, padB: { kind: 'pad', label: 'B', base: '#7f8794', ring: '#ff6b6b' },
      hangar: { kind: 'panels', base: '#9aa7b8' }, concrete: { kind: 'noise', base: '#b9bcc4' }, container: { kind: 'ribs', base: '#ffffff' }, asphalt: { kind: 'noise', base: '#4a4d57' }
    },
    model: { parts: buildModel() },
    heli: { pad: 'A', params: {} },
    cameras: { modes: ['show', 'follow', 'free'], show: [] },
    timeline: { controls: [], events: [] }
  };
}

// ---------------------------------------------------------------- 用真实飞控程序闭环飞行，得到默认演出的飞行记录
function compileFile(rel) {
  const rd = (p) => { try { return fs.readFileSync(path.join(ROOT, 'nos', p.slice(1)), 'utf8'); } catch (e) { return null; } };
  const src = rd(rel); const r = NSC.compile(src, { readFile: rd, check: true }); if (r.warn.length) console.warn(rel, r.warn);
  return new NS.Code(r.obj);
}
function closedLoop(scene, events, T, opts) {
  opts = opts || {}; const world = scene.world; PH.prepWorld(world);
  const s = PH.heliNew(world, 'A'); const ctls = []; const evs = events.map((e) => e.slice()).sort((a, b) => a[0] - b[0]);
  const code = compileFile(opts.fcs || '/Programs/flight/fcs.ns'); const vm = new NS.VM(code, NS.mapOf(opts.args || {}));
  const padB = world.terrain.pads.find((p) => p.id === 'B'); const padBh = PH.heightAt(world, padB.x, padB.z);
  const dt = 1 / 60; let wake = 0; let tick = 0; const log = []; let hdset = 0;
  let pending = false;
  for (let k = 0; k * dt < T; k++) {
    const t = k * dt;
    // 控制器在 t 时刻读传感器、写控制（时间戳 = t）
    let guard = 0;
    while (guard++ < 50) {
      if (vm.status === 'done' || vm.status === 'err') { if (vm.status === 'err') throw new Error('fcs 错误: ' + vm.err); break; }
      if (t < wake - 1e-9) break;
      const r = NS.run(vm, 20000);
      if (r.st === 'sys') {
        const nm = vm.pend.name, a = vm.pend.args; let ret = null;
        if (nm === 'sensors') { const sn = PH.heliSense(s, world, 'x'); sn.padB = [padB.x, padB.z, padBh]; sn.hdset = hdset; ret = NS.mapOf(sn); ret.p = sn.p; }
        else if (nm === 'actuate') { ctls.push([Math.round(t * 1000) / 1000, a[0], a[1], a[2], a[3]]); }
        else if (nm === 'sleep') { wake = t + a[0] / 1000; vm.waitRet = false; vm.stack[vm.sp++] = true; break; }
        else if (nm === 'now') ret = t;
        vm.waitRet = false; vm.stack[vm.sp++] = ret;
      } else if (r.st === 'yield') { vm.waitRet = false; vm.stack[vm.sp++] = null; break; } else break;
    }
    PH.heliAdv(s, world, ctls, evs, t + dt, null);
    if (evs.some((e) => e[1] === 'heading' && e[0] <= s.t)) hdset = 1;
    if (opts.log && k % 12 === 0) log.push({ t: +s.t.toFixed(2), p: s.p.map((x) => +x.toFixed(1)), v: s.v.map((x) => +x.toFixed(1)), om: +s.om.toFixed(2), e: PH.heliSense(s, world).roll.toFixed(2), agl: +(PH.heliSense(s, world).agl).toFixed(1), c: s.c.map((x) => +x.toFixed(2)), deb: s.debris.length, crash: !!s.crash });
  }
  return { ctls, state: s, log };
}

if (require.main === module) {
  const scene = buildScene();
  const events = JSON.parse(process.env.DEMO_EVENTS || '[[7.8,"warn"],[9.0,"tail"],[10.2,"engine"]]');
  const out = closedLoop(scene, events, 15, { log: process.env.LOG === '1' });
  if (process.env.LOG === '1') for (const l of out.log) console.log(JSON.stringify(l));
  scene.timeline = { controls: out.ctls, events };
  scene.cameras = JSON.parse(fs.readFileSync(path.join(__dirname, 'cameras.json'), 'utf8'));
  const s = out.state; console.log('终态 t=', s.t.toFixed(2), 'p=', s.p.map((x) => x.toFixed(1)), 'crash=', s.crash && s.crash.t.toFixed(2), 'debris=', s.debris.length, 'ctl 数', out.ctls.length);
  fs.mkdirSync(path.join(ROOT, 'nos', 'Demo'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'nos', 'Demo', 'helicopter-24.scene'), JSON.stringify(scene));
  console.log('场景已写入，大小', JSON.stringify(scene).length);
}
module.exports = { buildScene, closedLoop, compileFile };
