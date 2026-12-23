// Renders tower / enemy models into card portraits and drives the codex turntable.
import * as THREE from 'three';
import { createTower } from '../render/towerModels.js';
import { createEnemy } from '../render/enemyModels.js';
import { createBoss } from '../render/bossModels.js';

function makeStudio(canvas, preserve) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: preserve });
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 12), new THREE.MeshBasicMaterial({ color: 0x1b2746, side: THREE.BackSide })));
  for (const [color, k, pos] of [[0xfff0dc, 3, [-8, 10, 6]], [0x6fa8ff, 2.2, [10, 4, -6]], [0xc58cff, 1.4, [-8, 2, -8]]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); env.add(m);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0.04).texture;
  pm.dispose();
  scene.add(new THREE.HemisphereLight(0x9fc0ff, 0x201438, 1.0));
  const sun = new THREE.DirectionalLight(0xfff0da, 2.6);
  sun.position.set(-4, 7, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 24 });
  const rim = new THREE.DirectionalLight(0x6fd8ff, 1.4);
  rim.position.set(5, 3, -6);
  scene.add(sun, rim);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.9, 40), new THREE.ShadowMaterial({ opacity: 0.35 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  return { renderer, scene, camera, floor };
}

export function makeModel(kind, type, level = 1, branch = null) {
  if (kind === 'tower') return createTower(type, level, branch, { onNode: type === 'gate', roadDirs: [[0, -1], [0, 1]] });
  return type.startsWith('boss') ? createBoss(type) : createEnemy(type);
}

const idle = { id: 1, age: 9, attackAge: 9, hitAge: 9, skillAge: 9, hp: 1, encrypted: false, wreck: false, facing: 0, aim: null, cooldown: 0, healing: false, healYaw: null, phase: 0, moving: false, blocked: false, revealed: true, revealedAge: 9, bossPhase: 1, casting: 0 };

export function animateModel(model, kind, dt, t, extra) {
  const s = { ...idle, ...extra };
  if (kind === 'enemy') { s.moving = true; s.phase = t * 0.55; }
  model.update(dt, t, s);
}

/** Frame a model so it fills the view from a three-quarter angle. */
function frame(studio, model, { yaw = 0.62, pitch = 0.5, fill = 1.0, aspect = 1 } = {}) {
  model.group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model.group);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(size.y * 0.62, Math.hypot(size.x, size.z) * 0.46, 0.4) / fill;
  const dist = radius / Math.sin((studio.camera.fov * Math.PI) / 360) / Math.min(1, aspect);
  studio.camera.aspect = aspect;
  studio.camera.position.set(center.x + Math.sin(yaw) * Math.cos(pitch) * dist, center.y + Math.sin(pitch) * dist, center.z + Math.cos(yaw) * Math.cos(pitch) * dist);
  studio.camera.lookAt(center);
  studio.camera.updateProjectionMatrix();
  studio.floor.position.y = Math.min(0, box.min.y) - 0.002;
}

function release(model) {
  model.group.traverse((o) => {
    if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
  });
}

export const portraitKey = (type, level = 1, branch = null) => `${type}:${level}:${branch || ''}`;

export function renderPortraits() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 220;
  const studio = makeStudio(canvas, true);
  studio.renderer.setSize(220, 220, false);
  const out = {};
  const shoot = (key, kind, type, level, branch) => {
    const model = makeModel(kind, type, level, branch);
    studio.scene.add(model.group);
    for (let t = 0; t <= 1.3; t += 0.05) animateModel(model, kind, 0.05, t);
    frame(studio, model, { yaw: kind === 'tower' ? 0.6 : 0.7, pitch: kind === 'tower' ? 0.52 : 0.38, fill: 1.08 });
    studio.renderer.render(studio.scene, studio.camera);
    out[key] = canvas.toDataURL('image/png');
    studio.scene.remove(model.group);
    release(model);
  };
  for (const type of ['firewall', 'honeypot', 'gate', 'interceptor', 'sandbox', 'repair']) shoot(portraitKey(type), 'tower', type, 1, null);
  for (const [type, level, branch] of [['firewall', 2, null], ['gate', 2, null], ['sandbox', 2, null], ['repair', 2, null], ['honeypot', 2, 'honeynet'], ['honeypot', 2, 'token'], ['interceptor', 2, 'pierce'], ['interceptor', 2, 'suppress']]) {
    shoot(portraitKey(type, level, branch), 'tower', type, level, branch);
  }
  for (const type of ['worm', 'flood', 'trojan', 'ransom', 'hotspot', 'packer', 'boss_wankui', 'boss_mirage', 'boss_shadow']) shoot(portraitKey(type), 'enemy', type, 1, null);
  studio.renderer.dispose();
  studio.renderer.forceContextLoss();
  return out;
}

/** Live turntable used by the codex. */
export class Turntable {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'turntable';
    this.studio = null;
    this.model = null;
    this.t = 0;
    this.yaw = 0.6;
    this.auto = true;
  }

  show(kind, type, level = 1, branch = null, state = {}) {
    if (!this.studio) this.studio = makeStudio(this.canvas, false);
    if (this.model) { this.studio.scene.remove(this.model.group); release(this.model); }
    this.kind = kind;
    this.model = makeModel(kind, type, level, branch);
    this.state = state;
    this.studio.scene.add(this.model.group);
    for (let t = 0; t <= 1; t += 0.05) animateModel(this.model, kind, 0.05, t, state);
    this.t = 1;
  }

  update(dt) {
    if (!this.model) return;
    this.t += dt;
    if (this.auto) this.yaw += dt * 0.5;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(16, Math.round(rect.width)), h = Math.max(16, Math.round(rect.height));
    if (this.canvas.width !== w || this.canvas.height !== h) this.studio.renderer.setSize(w, h, false);
    // periodic attack so the codex shows the model's action
    const cycle = this.t % 3.2;
    animateModel(this.model, this.kind, dt, this.t, { ...this.state, attackAge: cycle, aim: this.kind === 'tower' ? 0 : null });
    if (!this.framed || this.framed !== this.model || this.fw !== w) {
      frame(this.studio, this.model, { yaw: 0, pitch: 0.42, fill: 0.98, aspect: w / h });
      const box = new THREE.Box3().setFromObject(this.model.group);
      this.center = box.getCenter(new THREE.Vector3());
      this.dist = this.studio.camera.position.distanceTo(this.center);
      this.framed = this.model;
      this.fw = w;
    }
    const cam = this.studio.camera, c = this.center, d = this.dist;
    cam.position.set(c.x + Math.sin(this.yaw) * Math.cos(0.42) * d, c.y + Math.sin(0.42) * d, c.z + Math.cos(this.yaw) * Math.cos(0.42) * d);
    cam.lookAt(c);
    this.studio.renderer.render(this.studio.scene, cam);
  }

  drag(dx) { this.yaw -= dx * 0.01; this.auto = false; }
}
