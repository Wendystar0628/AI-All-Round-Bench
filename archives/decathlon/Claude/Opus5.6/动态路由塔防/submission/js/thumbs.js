// 启动时用真实模型渲染缩略图，供卡片、流量预报、图鉴与报告使用
import * as THREE from 'three';
import { studioEnv } from './gfx.js';
import { ModelSet, makeRig, shared } from './geo.js';
import { towerKey, animTower } from './models/towers.js';
import { animEnemy, ENEMY_VIEW } from './models/enemies.js';
import { TOWERS, TOWER_ORDER, ENEMY_ORDER, towerStats } from './data.js';

export const thumbs = {};
const aces = x => { const a = x * 1.35 * (x * 1.35 * 0.92 + 0.03), b = x * 1.35 * (x * 1.35 * 0.9 + 0.5) + 0.1; return Math.min(1, Math.max(0, a / b)); };
const srgb = c => c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;

export function makeThumbs(R, size = 256) {
  const sc = new THREE.Scene(); sc.environment = studioEnv(R, { top: '#5d7f98', mid: '#a9b7b8', low: '#1a2a30', key: '#ffeed2', fill: '#9fdcff', rim: '#ffd9b8' }); sc.environmentIntensity = 0.75;
  const L = new THREE.DirectionalLight('#fff2dc', 3.4); L.position.set(-3, 6, 5); sc.add(L, new THREE.HemisphereLight('#cfe6ff', '#2a2430', 0.9)); const K = new THREE.DirectionalLight('#8fe8ff', 1.6); K.position.set(4, 2, -5); sc.add(K);
  const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, samples: 4 }), buf = new Uint16Array(size * size * 4), cam = new THREE.PerspectiveCamera(22, 1, 0.1, 50), set = new ModelSet(sc), cv = document.createElement('canvas'); cv.width = cv.height = size; const x2 = cv.getContext('2d');
  const lut = new Uint8ClampedArray(65536); for (let i = 0; i < 31744; i++) lut[i] = Math.round(srgb(aces(THREE.DataUtils.fromHalfFloat(i))) * 255);
  const oldC = new THREE.Color(); R.getClearColor(oldC); const oldA = R.getClearAlpha(); const sh = R.shadowMap.enabled; R.shadowMap.enabled = false; shared.uTime.value = 1.2;
  const shot = (key, rig, h, r, o = {}) => {
    set.begin(); set.draw(rig); set.end(); const a = o.az ?? 0.62, e = o.el ?? 0.5, d = Math.max(h * 1.25, r * 2.35) / Math.tan(11 * Math.PI / 180) / 2 * (o.k || 1.08), cy = h * (o.cy ?? 0.47);
    cam.position.set(Math.sin(a) * Math.cos(e) * d, cy + Math.sin(e) * d, Math.cos(a) * Math.cos(e) * d); cam.lookAt(0, cy, 0); R.setRenderTarget(rt); R.setClearColor(0, 0); R.clear(); R.render(sc, cam); R.readRenderTargetPixels(rt, 0, 0, size, size, buf); R.setRenderTarget(null);
    const im = x2.createImageData(size, size), q = im.data; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const i = ((size - 1 - y) * size + x) * 4, j = (y * size + x) * 4, al = Math.min(1, THREE.DataUtils.fromHalfFloat(buf[i + 3])); if (al <= 0.003) continue; if (al < 0.995) { for (let k = 0; k < 3; k++) q[j + k] = srgb(aces(THREE.DataUtils.fromHalfFloat(buf[i + k]) / al)) * 255; } else for (let k = 0; k < 3; k++) q[j + k] = lut[buf[i + k]]; q[j + 3] = al * 255; }
    x2.putImageData(im, 0, 0); thumbs[key] = cv.toDataURL('image/png');
  };
  const tower = (key, type, lv, br, node) => { const rig = makeRig(towerKey(type, lv, br, node)), st = towerStats(type, lv, br || 'a'); for (let k = 0; k < 40; k++) animTower(rig, { time: 1 + k / 60, dt: 1 / 60, build: 1, atk: 9, hit: 9, trapA: 9, skillA: 9, t: { type, level: lv, branch: br, node, st, dir: 0.75, aim: 0.75, target: 1, heal: [], id: 1 }, side: 1, ram: [0, 0, 0, 0] }); if (type === 'firewall' && !node) rig.root.rotation.y = 0.25; shot(key, rig, type === 'gate' ? 0.72 : type === 'firewall' && lv > 1 ? 1.06 : 0.92, 0.5, { az: 0.55 }); };
  for (const t of TOWER_ORDER) { const nd = t === 'gate'; tower(t, t, 1, null, nd); if (TOWERS[t].branches) { tower(t + '_a', t, 2, 'a', nd); tower(t + '_b', t, 2, 'b', nd); } else tower(t + '_2', t, 2, null, nd); }
  const foe = (key, ty, o = {}) => { const V = ENEMY_VIEW[ty], rig = makeRig('e_' + ty); for (let k = 0; k < 50; k++) animEnemy(ty, rig, { time: 1 + k / 60, dt: 1 / 60, walk: k / 60, moving: true, atk: 9, wind: 0.22, hit: 9, dead: 0, phase: o.phase || 0, phaseA: 9, disguised: !!o.dis, revealA: 9, packA: 9, cast: 0, id: 1 }); rig.root.scale.setScalar(V.scale); rig.root.rotation.y = 0.45; if (ty === 'drone') rig.root.position.y = 0.05; const h = V.h * V.scale, r = V.r * V.scale; shot(key, rig, h, Math.max(r, h * 0.42), { k: o.k || 1.0, el: 0.46, ...o }); };
  for (const e of ENEMY_ORDER) foe(e, e); foe('packet', 'trojan', { dis: true });
  { const r = makeRig('n_isolator'); shot('isolator', r, 0.7, 0.42, { cy: 0.4 }); }
  set.dispose(); rt.dispose(); sc.environment.dispose(); R.setClearColor(oldC, oldA); R.shadowMap.enabled = sh; return thumbs;
}
