// Application shell: owns the device, the two scenes, the clock and the camera.
import { initGPU } from './gpu.js';
import { Camera } from './camera.js';
import { PostProcess } from './render/post.js';
import { JellyScene } from './scenes/jellyScene.js';
import { TankScene } from './scenes/tankScene.js';
import { DemoPlayer } from './player.js';
import { DEMOS } from './demos.js';
import { SoundSystem } from './audio.js';
import { bindUI } from './ui.js';
import { installExport } from './export.js';

export const SPEEDS = [1, 0.3, 0.1];

class App {
  constructor() {
    this.canvas = document.getElementById('view');
    this.scene = null;
    this.scenes = {};
    this.paused = false;
    this.speed = 1;
    this.demo = null; // { player, t, id }
    this.lastAction = null;
    this.exporting = false;
    this.busy = false;
    this.fps = 0;
    this.sound = new SoundSystem();
    this.onStatus = () => {};
  }

  async init() {
    const { device, format } = await initGPU();
    this.device = device;
    device.lost.then((info) => this.fail(`图形设备丢失：${info.message}`));
    device.addEventListener('uncapturederror', (e) => console.error(e.error.message));
    this.context = this.canvas.getContext('webgpu');
    this.context.configure({ device, format, alphaMode: 'opaque' });
    this.post = new PostProcess(device, format);
    const bytes = await (await fetch(new URL('../wasm/tet.wasm', import.meta.url))).arrayBuffer();
    this.kernel = await WebAssembly.compile(bytes);
    this.camera = new Camera({ target: [0, 0.1, 0], yaw: 0, pitch: 0.4, dist: 1.5, fov: 0.6 });
    bindUI(this);
    await this.useScene(new URLSearchParams(location.search).get('scene') || 'jelly');
    installExport(this);
    document.body.classList.remove('loading');
    this.last = performance.now();
    requestAnimationFrame((t) => this.tick(t));
  }

  fail(message) {
    const veil = document.getElementById('veil');
    veil.classList.remove('hidden');
    veil.classList.add('error');
    document.getElementById('veil-text').textContent = message;
  }

  setVeil(text) {
    const veil = document.getElementById('veil');
    veil.classList.toggle('hidden', !text);
    if (text) document.getElementById('veil-text').textContent = text;
  }

  async getScene(kind) {
    if (!this.scenes[kind]) {
      const scene = kind === 'tank' ? new TankScene(this.device) : new JellyScene(this.device, this.kernel);
      await scene.init?.();
      this.scenes[kind] = scene;
    }
    return this.scenes[kind];
  }

  async useScene(kind) {
    if (this.scene?.kind === kind) return this.scene;
    if (!this.scenes[kind]) {
      this.setVeil(kind === 'tank' ? '正在注水并编译流体求解器…' : '正在准备果冻…');
      await new Promise((r) => setTimeout(r, 30));
    }
    const scene = await this.getScene(kind);
    this.scene = scene;
    this.camera.jump(scene.defaultPose);
    this.resize(true);
    this.setVeil(null);
    this.onSceneChange?.(kind);
    return scene;
  }

  resize(force) {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(16, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(16, Math.round(this.canvas.clientHeight * dpr));
    if (!force && w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.canvas.width = w;
    this.canvas.height = h;
    // supersample small windows; never go beyond roughly 4K of shading work
    const scale = Math.max(1, Math.min(1.5, Math.sqrt(8.3e6 / (w * h))));
    this.renderW = Math.round(w * scale);
    this.renderH = Math.round(h * scale);
    this.scene?.resize(this.renderW, this.renderH);
  }

  render() {
    const scene = this.scene;
    scene.resize(this.renderW, this.renderH);
    this.camera.update(this.width / this.height);
    const encoder = this.device.createCommandEncoder();
    scene.render(encoder, this.camera);
    this.post.resize(scene.output, this.width, this.height);
    this.post.run(encoder, this.context.getCurrentTexture().createView(), scene.exposure ?? 1);
    this.device.queue.submit([encoder.finish()]);
  }

  // ---------------------------------------------------------------- actions
  async reset() {
    this.stopDemo();
    this.lastActionSuspended = true;
    await this.scene.reset();
    this.paused = false;
  }

  async rerun() {
    if (this.demo) return this.playDemo(this.demo.id);
    const action = this.lastAction;
    await this.reset();
    action?.();
  }

  // an interactive trigger that can be replayed with "重新运行"
  trigger(action) {
    if (this.demo) this.stopDemo();
    this.lastAction = action;
    this.paused = false;
    action();
  }

  async playDemo(id) {
    if (this.starting) return;
    this.starting = true;
    this.sound.unlockIfEnabled();
    const demo = DEMOS[id];
    await this.useScene(demo.scene);
    const player = new DemoPlayer(demo, this.scene);
    await player.start();
    this.demo = { id, player, t: 0 };
    this.camera.jump(player.camera(0));
    this.paused = false;
    this.speed = 1;
    this.starting = false;
    this.onDemoChange?.(id);
  }

  stopDemo() {
    if (!this.demo) return;
    this.demo = null;
    this.scene.endDemo?.();
    this.camera.goal = this.camera.pose();
    this.onDemoChange?.(null);
  }

  async tick(now) {
    requestAnimationFrame((t) => this.tick(t));
    const real = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.exporting || this.busy || !this.scene || this.starting) return;
    this.busy = true;
    try {
      this.resize();
      this.fps += ((real > 0 ? 1 / real : 60) - this.fps) * 0.05;
      const dt = this.paused ? 0 : real * this.speed;
      if (this.demo) {
        const d = this.demo;
        const next = Math.min(d.player.duration, d.t + dt);
        // if the machine cannot keep up, hold video time back rather than skipping
        const done = await d.player.seek(next, this.scene.stepBudget ?? 48);
        if (this.demo === d) {
          if (done) d.t = next;
          this.camera.jump(d.player.camera(d.t));
          this.onProgress?.(d.t / d.player.duration);
        }
      } else {
        if (dt > 0) await this.scene.advance(dt);
        this.camera.smooth(real);
      }
      this.sound.handle(this.scene, this.scene.takeEvents(), this.paused ? 0 : (this.demo ? 0.5 : this.speed));
      this.render();
      this.onStatus();
    } catch (err) {
      console.error(err);
    } finally {
      this.busy = false;
    }
  }
}

const app = new App();
window.app = app;
app.init().catch((err) => {
  console.error(err);
  app.fail(err.message || String(err));
});
