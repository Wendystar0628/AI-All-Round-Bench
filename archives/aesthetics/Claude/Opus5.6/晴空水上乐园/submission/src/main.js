// 入口：读取资源 → 搭建场景 → 交互循环；另提供 window.videoExport 逐帧导出。
import * as THREE from '../vendor/three/three.module.js';
import { gz, json, tex2D, tex3D, paletteTexture } from './assets.js';
import { VoxelLib } from './voxel.js';
import { noiseTexture, causticTexture, makeSky, loadClouds } from './sky.js';
import { buildFar } from './far.js';
import { Pipeline, SunShadow } from './post.js';
import { makeWater } from './water.js';
import { World } from './world.js';
import { Director } from './events.js';
import { VIEWS } from './views.js';
import { Controls, Field } from './controls.js';
import { Switcher } from './ui.js';
import { Tour } from './tour.js';
import { SUN } from '../shared/layout.js';
import { clamp } from './util.js';

const canvas = document.getElementById('view'), app = {};
const ready = (async () => {
  const [park, world, amb, wm, mdl, col, clouds] = await Promise.all([json('park.json'), gz('world.bin'), gz('ambient.bin'), gz('watermap.bin'), gz('models.bin'), gz('collision.bin'), loadClouds(new URL('../assets/clouds.webp', import.meta.url).href)]);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); renderer.info.autoReset = false;
  const A = park.ambient, an = A.nx * A.ny * A.nz * 4, ab = new Uint8Array(amb), W = park.water, wn = W.nx * W.nz * 4, wb = new Uint8Array(wm), val = v => ({ value: v });
  const shared = { uTime: val(0), uRes: val(new THREE.Vector2(1, 1)), uPx: val(1), uAmb0: val(tex3D(ab.subarray(0, an), A.nx, A.ny, A.nz, THREE.RGBAFormat)), uAmb1: val(tex3D(ab.subarray(an), A.nx, A.ny, A.nz, THREE.RGBAFormat)), uWaterA: val(tex2D(wb.subarray(0, wn), W.nx, W.nz, THREE.RGBAFormat)), uWaterB: val(tex2D(wb.subarray(wn), W.nx, W.nz, THREE.RGBAFormat)), uNoise: val(noiseTexture()), uCaustic: val(causticTexture()), uSkyTex: val(null), uShS: val(null), uShD: val(null), uShSM: val(new THREE.Matrix4()), uShDM: val(new THREE.Matrix4()), uShInfo: val(new THREE.Vector4()), uFogK: val(1), uPal: val(paletteTexture()), uSceneC: val(null), uSceneD: val(null), uWT0: val(-1e4), uPxAng: val(0.001), uJit: val(0) };
  const lib = new VoxelLib(shared), pipe = new Pipeline(renderer, shared), sky = makeSky(shared, clouds), w = lib.buildWorld(park.world, new Uint32Array(world)), water = makeWater(shared), pk = new World(shared, lib, park, new Uint32Array(mdl)); shared.uSkyTex.value = sky.pano.texture;
  const opaque = new THREE.Scene(), waterS = new THREE.Scene(), trans = new THREE.Scene(); for (const s of [opaque, waterS, trans]) s.matrixWorldAutoUpdate = false; opaque.add(w.solid, pk.solid, buildFar(shared), sky.dome); waterS.add(water.group); trans.add(w.glass, pk.trans); w.glass.traverse(o => { o.renderOrder = 3; });
  // 日光阴影：全园静态一张，只在开头画一次；会动的东西每帧画进小范围的一张
  const sun = new THREE.Vector3(...SUN), shS = new SunShadow(renderer, 8192, THREE.UnsignedShortType), shD = new SunShadow(renderer, 2048, THREE.UnsignedShortType), st = new THREE.Scene(); st.add(w.shadow, pk.staticShadow); shared.uShS.value = shS.rt.depthTexture; shared.uShD.value = shD.rt.depthTexture;
  shS.fit(sun, new THREE.Box3(new THREE.Vector3(-186, -4, -140), new THREE.Vector3(190, 60, 150))); shS.draw(st); shared.uShSM.value.copy(shS.m); shared.uShInfo.value.set(1 / shS.size, 1 / shD.size, 1, 0);
  const cam = new THREE.PerspectiveCamera(46, 1, 0.4, 9000), foc = new THREE.Vector3();
  const size = (W2, H2) => { if (canvas.width !== W2 || canvas.height !== H2) renderer.setSize(W2, H2, false); pipe.resize(W2, H2); cam.aspect = W2 / H2; cam.updateProjectionMatrix(); };
  // 画一帧：时间、事件开始时刻、倒计时、阴影关注点与范围、抗锯齿累积次数
  const draw = (t, ev, cd, c, half, samples) => { shared.uTime.value = t; shared.uPxAng.value = 2 * Math.tan(cam.fov * Math.PI / 360) / pipe.h; renderer.info.reset(); pk.update(t, ev, cd); shD.focus(sun, foc.copy(c).clamp(LO, HI), half); shD.draw(pk.dynShadow); shared.uShDM.value.copy(shD.m); renderer.setRenderTarget(sky.pano); renderer.render(sky.panoScene, cam); pipe.render({ opaque, water: waterS, trans }, cam, samples); };
  Object.assign(app, { park, renderer, shared, pipe, pk, cam, size, draw, water, field: new Field(park.collision, new Uint8Array(col), W, wb) }); return app;
})();
const LO = new THREE.Vector3(-170, -2, -120), HI = new THREE.Vector3(170, 45, 125), HALF = [26, 36, 50, 70, 100, 140, 180];

ready.then(a => {
  const ctl = a.ctl = new Controls(a.cam, canvas, a.field), dir = a.dir = new Director(), ui = a.ui = new Switcher(VIEWS, i => { ctl.goto(VIEWS[i]); dir.focus(VIEWS[i].ev); }); ctl.jump(VIEWS[0]); let t = 0, last = 0, scale = 1, acc = 0, n = 0;
  const cssSize = () => { const d = Math.min(devicePixelRatio || 1, 2) * scale; return [Math.max(2, Math.round(innerWidth * d)), Math.max(2, Math.round(innerHeight * d))]; };
  const tick = now => { a.raf = requestAnimationFrame(tick); const dt = clamp((now - last) / 1000, 0, 0.1); last = now; t += dt; ctl.update(dt); a.size(...cssSize()); const h = ctl.P.distanceTo(ctl.T) * 0.72, half = HALF.find(v => v >= h) || 180; a.draw(t, dir.update(t), dir.countdown(t), ctl.T, half, 1);
    acc += dt; if (++n === 50) { const ms = acc / n * 1000; if (ms > 24 && scale > 0.6) scale *= 0.88; else if (ms < 11 && scale < 1) scale = Math.min(1, scale / 0.88); acc = n = 0; } };
  a.play = () => { cancelAnimationFrame(a.raf); last = performance.now(); a.raf = requestAnimationFrame(tick); }; a.stop = () => cancelAnimationFrame(a.raf); a.play(); requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('on')));
}).catch(e => { console.error(e); });

// ---------- 逐帧导出 ----------
let run = null;
window.videoExport = {
  runs: ['tour'],
  async begin(name, { fps = 60 } = {}) { const a = await ready; await 0; if (name !== 'tour') throw new Error('未知镜头组：' + name); a.stop(); a.ui.hide(true); a.ctl.on = false; document.body.classList.add('on', 'export'); const tour = a.tour ||= new Tour(a.pk); run = { fps, tour, frames: Math.round(tour.len * fps) }; const { frames } = run; await this.frame(0); return { frames }; },
  async frame(i) { if (!run) throw new Error('请先调用 begin'); const a = await ready, t = clamp(i, 0, run.frames - 1) / run.fps, d = devicePixelRatio || 1, W = Math.round(innerWidth * d), H = Math.round(innerHeight * d); a.size(W, H); const s = run.tour.at(t, a.cam); a.draw(s.T, s.ev, s.cd, s.focus, s.half, W * H > 3e6 ? 8 : 12); a.renderer.getContext().finish(); await new Promise(r => { const k = setTimeout(r, 160), ok = () => { clearTimeout(k); r(); }; requestAnimationFrame(() => requestAnimationFrame(ok)); }); },
  end() { if (!run) return; run = null; const a = app; document.body.classList.remove('export'); a.ui.hide(false); a.ctl.on = true; a.ctl.jump(VIEWS[a.ui.i]); a.play(); },
};
window.__app = app;
