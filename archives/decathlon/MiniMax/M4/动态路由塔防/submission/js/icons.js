// 图标：把塔、敌人、Boss、道具的三维模型渲染成小图，供部署栏、图鉴和预报面板使用。
import * as THREE from 'three';
import { buildTower, buildEnemy, buildBoss, buildIsolator, box, cyl, tor, cone, sph } from './models.js';
import { TOWER_ORDER, ENEMY_ORDER } from './data.js';

export function renderIcons() {
  const S = 160;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const r = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  r.setSize(S, S, false);
  r.setClearColor(0x000000, 0);
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.3;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xd8ecff, 0x1a2638, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.8);
  key.position.set(-2, 4, 3);
  const rim = new THREE.DirectionalLight(0x66ccff, 1.8);
  rim.position.set(3, 2, -3);
  scene.add(key, rim);
  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
  const out = {};
  const shot = (k, obj, dist, y, yaw = 0.62) => {
    scene.add(obj);
    cam.position.set(Math.sin(yaw) * dist, y + dist * 0.42, Math.cos(yaw) * dist);
    cam.lookAt(0, y, 0);
    r.render(scene, cam);
    out[k] = cv.toDataURL('image/png');
    scene.remove(obj);
  };
  const pose = (rig, s = {}) => rig.update(0.016, 1.3, { aiming: false, aimYaw: 0, atk: 9, hit: 9, active: true, moving: true, moved: 1.3, revealed: true, stage: 1, ...s });
  for (const t of TOWER_ORDER) {
    const rig = buildTower(t);
    rig.setLevel(1, null); pose(rig);
    shot(t, rig.group, 2.7, 0.38);
    if (t === 'honeypot' || t === 'interceptor') {
      for (const b of ['A', 'B']) { rig.setLevel(2, b); pose(rig); shot(t + b, rig.group, 2.9, 0.4); }
    }
  }
  for (const t of ENEMY_ORDER) {
    const rig = buildEnemy(t);
    pose(rig);
    shot(t, rig.group, t === 'swarm' || t === 'packer' ? 2.0 : 1.55, 0.26);
  }
  for (const t of ['wankui', 'mirage', 'zheying']) {
    const rig = buildBoss(t);
    pose(rig);
    shot(t, rig.group, 6.4, 1.0);
  }
  const iso = buildIsolator();
  iso.update(0.016, 1);
  shot('isolator', iso.group, 2.3, 0.45);

  const std = (c, e = 0, ei = 1) => new THREE.MeshStandardMaterial({ color: c, emissive: e, emissiveIntensity: ei, metalness: 0.4, roughness: 0.4 });
  const g1 = new THREE.Group();
  for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(box(0.7, 0.07, 0.46), std(i === 2 ? 0xc98a4b : 0x4a6a8a, i === 2 ? 0xff8a20 : 0, i === 2 ? 0.6 : 0)); m.position.y = 0.12 + i * 0.13; g1.add(m); }
  const ar = new THREE.Mesh(cone(0.14, 0.26, 4), std(0xffb347, 0xff9a20, 1.4)); ar.rotation.x = Math.PI; ar.position.set(0, 0.3, 0.36);
  const st = new THREE.Mesh(cyl(0.05, 0.05, 0.22, 8), std(0xffb347, 0xff9a20, 1.4)); st.position.set(0, 0.52, 0.36);
  g1.add(ar, st);
  shot('downgrade', g1, 2.4, 0.3);

  const g2 = new THREE.Group();
  const rg = new THREE.Mesh(tor(0.3, 0.06, 8, 28, Math.PI * 1.5), std(0x5dff9a, 0x2bd67a, 1.2)); rg.position.y = 0.4;
  const hd = new THREE.Mesh(cone(0.11, 0.2, 4), std(0x5dff9a, 0x2bd67a, 1.2)); hd.position.set(0.3, 0.4, 0.12); hd.rotation.x = Math.PI / 2;
  const p1 = new THREE.Mesh(box(0.34, 0.09, 0.09), std(0xe8fff2, 0x5dff9a, 0.8)); p1.position.y = 0.4;
  const p2 = new THREE.Mesh(box(0.09, 0.34, 0.09), std(0xe8fff2, 0x5dff9a, 0.8)); p2.position.y = 0.4;
  const core = new THREE.Mesh(sph(0.1), std(0x5dff9a, 0x5dff9a, 1.6)); core.position.y = 0.4;
  g2.add(rg, hd, p1, p2, core);
  shot('restore', g2, 2.2, 0.4);

  r.dispose();
  r.forceContextLoss();
  return out;
}
