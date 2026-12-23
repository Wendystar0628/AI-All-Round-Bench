// 应用骨架：渲染、对局生命周期、实时循环。导出模式下由外部逐帧推进。
import * as THREE from 'three';
import { makeRenderer, Post } from './gfx.js';
import { CameraRig } from './camera.js';
import { BattleView } from './view.js';
import { Sim, STEP } from './sim.js';
import { AudioSys } from './audio.js';
import { defineTowers } from './models/towers.js';
import { defineEnemies } from './models/enemies.js';
import { defineMisc } from './models/misc.js';
import { makeThumbs } from './thumbs.js';
import { getMap } from './maps.js';
import { BACKDROPS, runBackdrop } from './lab.js';
import { Demo, DEMOS } from './demo.js';

export class App {
  constructor(canvas) {
    this.canvas = canvas; this.R = makeRenderer(canvas); this.scene = new THREE.Scene(); this.cam = new CameraRig(); this.post = new Post(this.R, this.scene, this.cam.cam);
    this.audio = new AudioSys(); this.mode = 'menu'; this.speed = 1; this.paused = false; this.acc = 0; this.clock = 0; this.alpha = 1; this.virtual = false; this.quality = 'high'; this.rem = 16; this.camMode = null; this.slow = 0;
    try { this.quality = localStorage.getItem('xiyu.q') || 'high'; } catch { }
  }
  init(step) {
    defineTowers(); defineEnemies(); defineMisc(); step(0.35, '正在编译设备模型'); makeThumbs(this.R); step(0.7, '正在展开协议层');
    this.view = new BattleView(this.R, this.scene, this.cam); this.view.onSound = (n, x, z, o) => this.sound(n, x, z, o); this.post.setQuality(this.quality); this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = innerWidth, h = innerHeight; this.w = w; this.h = h; this.rem = 16 * Math.max(0.76, Math.min(w / 1920, h / 1080)); document.documentElement.style.fontSize = this.rem + 'px'; document.body.classList.toggle('narrow', w / this.rem < 118);
    const k = this.quality === 'low' ? 0.75 : 1; let s = Math.min(2, devicePixelRatio || 1) * k; s = Math.min(s, 3840 / w, 2160 / h); this.R.setSize(Math.round(w * s), Math.round(h * s), false); this.post.resize(this.R.domElement.width, this.R.domElement.height);
    this.applyInsets(); this.cam.setSize(w, h); this.ui?.resized?.(); if (this.sim) this.draw();
  }
  applyInsets() {
    const r = this.rem, m = this.mode, W = this.w, H = this.h, g = this.sim?.g, on = m === 'battle' || m === 'demo'; if (!on || !g) { this.cam.insets = { l: 0, r: 0, t: 0, b: 0 }; return; }
    const boxes = [[0, 0, 20.4 * r, (g.entries.length > 2 ? 31 : 25) * r], [0, H - (m === 'demo' ? 21.4 : 18.6) * r, 20.4 * r, H], [W - 20.8 * r, 0, W, (9.4 + g.nodes.length * 2.6) * r]]; if (m === 'demo') boxes.push([W / 2 - 17 * r, H - 15.4 * r, W / 2 + 17 * r, H]);
    this.cam.insets = { l: 1 * r, r: 1 * r, t: 4.9 * r, b: 11.8 * r, rem: r, boxes };
  }
  setQuality(q) { this.quality = q; try { localStorage.setItem('xiyu.q', q); } catch { } this.post.setQuality(q); this.resize(); }

  // ---------- 对局 ----------
  load(mapId, opt = {}, setup) { const sim = new Sim(mapId, opt); setup?.(sim); this.sim = sim; const ev = sim.drain(); this.view.load(sim); this.acc = 0; this.alpha = 1; this.applyInsets(); this.cam.cores = this.view.world.cores; this.cam.setMap(sim.g); this.post.setLook(this.view.look); this.input?.cancel(true); return ev; }
  startBattle(mapId) { this.demo?.stop(); this.mode = 'battle'; this.demo = null; this.lab = null; this.camMode = null; this.paused = false; this.speed = 1; this.load(mapId, { seed: (Math.random() * 1e9) | 0 }); this.audio.setScene(mapId); this.ui.enterBattle(); this.introCam(); }
  startDemo(id) { this.demo?.stop(); new Demo(this, DEMOS.find(d => d.id === id)).start(); }
  introCam() { const c = this.cam; c.free = false; c.s = { ...c.goal, dist: c.goal.dist * 1.35, pitch: Math.max(0.5, c.goal.pitch - 0.35), yaw: -0.35 }; }
  toMenu(screen = 'title', mapId) { this.demo?.stop(); this.demo = null; this.mode = 'menu'; this.paused = false; this.speed = 1; this.audio.setScene('menu'); this.backdrop(mapId || (this.sim && this.sim.map.id !== 'lab' ? this.sim.map.id : 'intranet')); this.ui.show(screen); }
  backdrop(id) { this.mode = 'menu'; this.camMode = null; this.load(id, { seed: 11, immortal: true, endless: true, noIncome: true }, s => BACKDROPS[id](s)); for (let i = 0; i < 60 * 9; i++) { runBackdrop(this.sim, STEP); this.sim.step(STEP); this.view.updateTraffic(STEP); } this.sim.drain(); this.view.load(this.sim); }

  // ---------- 循环 ----------
  start() { let last = performance.now(); const loop = t => { requestAnimationFrame(loop); const dt = Math.min(0.1, Math.max(0, (t - last) / 1000)); last = t; if (this.virtual) return; this.frame(dt); this.audio.tick(); }; requestAnimationFrame(loop); }
  frame(dt) {
    this.clock += dt; this.demo?.tick(dt); const live = this.sim, frozen = this.paused || this.ui.frozen(); const g = frozen ? 0 : dt * (this.mode === 'battle' ? this.speed : 1);
    this.advance(g); if (this.sim !== live) { this.view.update(0, 0, 1); }
    this.view.update(g, dt, this.alpha); for (const z of this.view.world?.zones || []) z.visible = this.mode !== 'menu'; this.moveCam(dt); this.input?.tick(dt); this.ui.tick(dt); this.draw();
  }
  advance(g) {
    this.acc += g; let n = 0; const sim = this.sim;
    while (this.acc >= STEP - 1e-9 && n++ < 40) { if (this.mode === 'menu') runBackdrop(sim, STEP); this.lab?.(sim, STEP); sim.step(STEP); this.acc -= STEP; } if (n >= 40) this.acc = 0; this.alpha = Math.min(1, Math.max(0, this.acc / STEP)); this.flush();
    if (this.mode === 'battle' || this.mode === 'demo') { const c = sim.phase === 'combat'; this.audio.inten = !c ? 0 : sim.enemies.some(e => e.boss) || sim.integrity <= 6 ? 2 : 1; } else this.audio.inten = 0;
  }
  flush() { const ev = this.sim.drain(); if (!ev.length) return; this.view.handle(ev); this.ui.events(ev); }
  moveCam(dt) { const c = this.cam; if (this.mode === 'menu') { this.ui.menuCam(c, this.clock); } if (this.camMode) this.camMode(c, dt); else c.update(dt, this.clock); }
  draw() { const u = this.post.grade.uniforms; u.pulse.value = this.mode === 'menu' || this.mode === 'lab' ? 0 : this.view.pulse; this.post.render(this.clock); }

  sound(n, x, z, o) {
    if (this.mode === 'menu' || this.virtual) return; let pan = 0, k = this.mode === 'lab' ? 0.4 : 1;
    if (x != null) { const p = this.cam.project(x, 0.3, z ?? 0); pan = Math.max(-0.75, Math.min(0.75, (p.x / this.w - 0.5) * 1.5)); const far = Math.max(0, Math.abs(p.x / this.w - 0.5) - 0.5) + Math.max(0, Math.abs(p.y / this.h - 0.5) - 0.5); k *= Math.max(0.15, 1 - far) * Math.min(1, 0.55 + 14 / Math.max(14, this.cam.s.dist)); } this.audio.play(n, pan, k, o);
  }
  setSpeed(s) { this.speed = s; } setPause(p) { if (this.paused === p) return; this.paused = p; this.audio.play(p ? 'pause' : 'resume'); }
  mapName() { return getMap(this.sim.map.id).name; }
}
