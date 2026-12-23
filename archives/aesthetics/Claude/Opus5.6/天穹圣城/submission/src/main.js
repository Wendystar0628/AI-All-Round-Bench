import * as THREE from 'three';
import { Pipeline } from './render/pipeline.js';
import { generate } from './app/load.js';
import { MAIN, SAT, DOME_Z, Y } from './geo/layout.js';
import { T, mulM } from './geo/builder.js';

const M4 = m => new THREE.Matrix4().set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], 0, 0, 0, 1);
const canvas = document.getElementById('view'), t0 = performance.now(), log = s => console.log((performance.now() - t0).toFixed(0) + 'ms ' + s);
const P = new Pipeline(canvas); const parts = [];
const gen = generate(p => parts.push(p)).then(() => log('几何完成'));
await P.init(); log('材质完成'); await gen;
const frames = { city: M4(MAIN), cath: M4(mulM(MAIN, T(0, Y.terrace, DOME_Z))) }; for (const k in SAT) frames[k] = M4(SAT[k].m);
for (const p of parts) if (p.frame === 'proto') { if (p.base) P.sg.proto(p.name, p.base, { far: p.far, near: p.near, ...p.opt }); if (p.leaf) P.sg.proto(p.name + '~', p.leaf, { far: p.far, leaf: true, ...p.opt }); }
for (const p of parts) if (p.frame !== 'proto') { const m = frames[p.frame] || new THREE.Matrix4(); P.sg.addPart(p, m); P.waters.add(p, m); }
P.setSize(innerWidth, innerHeight); await Promise.all([P.compile(), P.compileDepth()]); log('着色器完成'); await P.bake(); P.r.getContext().finish(); log('烘焙完成');
const cam = P.cam; window.__P = P; window.__cam = cam; window.__THREE = THREE;
window.__view = (p, t, fov = 34, near = 5) => { cam.position.set(...p); cam.up.set(0, 1, 0); cam.lookAt(...t); cam.fov = fov; cam.near = near; cam.far = 20000; P.hist = false; };
__view([0, 170, 1200], [0, 8, 0], 34, 20);
window.__cv = (p, t, fov = 40, near = 1) => { const f = q => new THREE.Vector3(...q).applyMatrix4(frames.city).toArray(); __view(f(p), f(t), fov, near); P.focus.c.set(...f(t)); P.focus.r = 120; }; window.__sv = (k, p, t, fov = 40, near = 1) => { const f = q => new THREE.Vector3(...q).applyMatrix4(frames[k]).toArray(); __view(f(p), f(t), fov, near); P.focus.c.set(...f(t)); P.focus.r = 80; };
let run = true; window.__run = v => { run = v; };
addEventListener('resize', () => { P.setSize(innerWidth, innerHeight); });
const loop = t => { if (run) { P.G.uTime.value = t / 1000; P.frame(cam); } requestAnimationFrame(loop); }; requestAnimationFrame(loop); window.__ready = true; log('就绪');
