// 公共渲染基础：渲染器、环境、灯光、相机机位
import * as THREE from '../lib/three.module.js';

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, alpha: false, preserveDrawingBuffer: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.autoClear = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    for (const cb of resizeCallbacks) cb();
  });
  return renderer;
}

const resizeCallbacks = [];
export function onResize(cb) { resizeCallbacks.push(cb); }

// 程序化摄影棚环境贴图（equirect → PMREM）
export function makeEnvironment(renderer, scene) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#3a4a66');
  grad.addColorStop(0.45, '#1a2233');
  grad.addColorStop(0.75, '#0b0e14');
  grad.addColorStop(1.0, '#05070a');
  g.fillStyle = grad; g.fillRect(0, 0, 512, 256);
  // 顶部柔光灯带
  const lg = g.createLinearGradient(0, 20, 0, 90);
  lg.addColorStop(0, 'rgba(255,244,220,0.95)');
  lg.addColorStop(1, 'rgba(255,244,220,0)');
  g.fillStyle = lg; g.fillRect(60, 18, 180, 70);
  g.fillStyle = lg; g.fillRect(280, 26, 150, 60);
  // 侧窗高光
  g.fillStyle = 'rgba(150,200,255,0.55)'; g.fillRect(430, 60, 40, 110);
  g.fillStyle = 'rgba(150,200,255,0.25)'; g.fillRect(20, 80, 26, 80);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(tex).texture;
  scene.environment = env;
  tex.dispose(); pmrem.dispose();
  return env;
}

export function addLights(scene) {
  const key = new THREE.DirectionalLight(0xfff2df, 3.2);
  key.position.set(4.5, 7.5, 3.2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -5; key.shadow.camera.right = 5;
  key.shadow.camera.top = 5; key.shadow.camera.bottom = -5;
  key.shadow.camera.near = 1; key.shadow.camera.far = 20;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key);

  const fill = new THREE.DirectionalLight(0x9fc4ff, 0.9);
  fill.position.set(-5, 3.5, -2.5);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0x7ef0c8, 1.1);
  rim.position.set(-2, 4, -6);
  scene.add(rim);

  scene.add(new THREE.AmbientLight(0x334, 0.6));
  return { key, fill, rim };
}

// 简易轨道相机：鼠标拖动旋转、滚轮缩放
export class CameraRig {
  constructor(camera, dom) {
    this.camera = camera;
    this.dom = dom;
    this.target = new THREE.Vector3(0, 0.5, 0);
    this.sph = new THREE.Spherical(4.2, 1.12, 0.9); // radius, phi, theta
    this.auto = null; // 演示接管时 {pos, target}
    this.enabled = true;
    let drag = false, px = 0, py = 0;
    dom.addEventListener('pointerdown', e => {
      if (!this.enabled) return;
      drag = true; px = e.clientX; py = e.clientY;
      dom.setPointerCapture(e.pointerId);
    });
    dom.addEventListener('pointermove', e => {
      if (!drag || !this.enabled) return;
      const dx = e.clientX - px, dy = e.clientY - py;
      px = e.clientX; py = e.clientY;
      this.sph.theta -= dx * 0.005;
      this.sph.phi = Math.min(1.53, Math.max(0.12, this.sph.phi - dy * 0.005));
    });
    dom.addEventListener('pointerup', () => { drag = false; });
    dom.addEventListener('wheel', e => {
      if (!this.enabled) return;
      e.preventDefault();
      this.sph.radius = Math.min(12, Math.max(1.2, this.sph.radius * (1 + e.deltaY * 0.001)));
    }, { passive: false });
  }
  setPose(pos, target) { this.auto = { pos: pos.clone(), target: target.clone() }; }
  clearAuto() { this.auto = null; }
  update() {
    if (this.auto) {
      this.camera.position.copy(this.auto.pos);
      this.camera.lookAt(this.auto.target);
    } else {
      this.camera.position.setFromSpherical(this.sph).add(this.target);
      this.camera.lookAt(this.target);
    }
  }
}

export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(t) { return t * t * (3 - 2 * t); }
