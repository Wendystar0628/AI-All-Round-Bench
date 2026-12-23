// Mixer and event routing. Nothing is created until the first user gesture.
// Buses: music, ambience, sfx -> master -> compressor -> speakers.
import { SFX, makeNoise, makeImpulse } from './synth.js';
import { Music, Ambience } from './music.js';

// Shortest time between two plays of the same effect, seconds.
const GAP = {
  shot_interceptor: 0.07, shot_suppress: 0.09, shot_firewall: 0.14, shot_pierce: 0.15, shot_honeypot: 0.3,
  towerHit: 0.16, melee: 0.18, impact: 0.1, turnBack: 0.12, spawn: 0.25, block: 0.14, reveal: 0.3, lured: 0.3,
  death_worm: 0.06, death_hotspot: 0.08, death_trojan: 0.08, pulse: 0.2, heal: 0.9, replicate: 0.2, encrypt: 0.25,
  decrypt: 0.25, isolatorHit: 0.25, slam: 0.2, lockShot: 0.15, shieldBreak: 0.12, leak: 0.3, towerDestroyed: 0.2,
};

export class AudioEngine {
  constructor() {
    this.muted = false;
    this.volume = { master: 0.8, music: 0.6, ambience: 0.6, sfx: 0.8 };
    this.ctx = null;
    this.sceneName = null;
    this.last = {};
    this.music = new Music();
    this.ambience = new Ambience();
  }

  /** Build the graph on the first gesture (browsers forbid sound before it). */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && navigator.userActivation?.hasBeenActive !== false) this.ctx.resume();
      return;
    }
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.graph = this.build(this.ctx);
    document.addEventListener('visibilitychange', () => (document.hidden ? this.ctx.suspend() : this.ctx.resume()));
    this.apply();
    if (this.sceneName) this.scene(this.sceneName);
  }

  build(ctx) {
    const master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.22;
    master.connect(comp);
    comp.connect(ctx.destination);
    const noise = makeNoise(ctx);
    const reverb = ctx.createConvolver();
    reverb.buffer = makeImpulse(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.28;
    reverb.connect(wet);
    const buses = {};
    for (const key of ['music', 'ambience', 'sfx']) {
      const gain = ctx.createGain();
      gain.connect(master);
      const send = ctx.createGain();   // per-bus reverb send follows the bus volume
      send.connect(reverb);
      buses[key] = { ctx, out: gain, send, noise };
    }
    wet.connect(master);
    return { master, buses };
  }

  apply(graph = this.graph) {
    if (!graph) return;
    const t = graph.master.context.currentTime;
    graph.master.gain.setTargetAtTime(this.muted ? 0 : this.volume.master, t, 0.03);
    for (const [key, v] of Object.entries(graph.buses)) {
      v.out.gain.setTargetAtTime(this.volume[key], t, 0.03);
      v.send.gain.setTargetAtTime(this.volume[key], t, 0.03);
    }
  }

  setVolume(key, value) { this.volume[key] = value; this.apply(); }
  setMuted(m) { this.muted = m; this.apply(); }

  /** 'menu' or a map id. */
  scene(name) {
    this.sceneName = name;
    if (!this.ctx) return;
    this.music.set(name);
    this.ambience.set(this.graph.buses.ambience, name);
  }

  play(name, { pan = 0, delay = 0, gain = 1 } = {}) {
    if (!this.ctx || this.muted || !SFX[name]) return;
    const now = this.ctx.currentTime;
    if (now - (this.last[name] ?? -9) < (GAP[name] ?? 0.04)) return;
    this.last[name] = now;
    let v = this.graph.buses.sfx;
    if (pan || gain !== 1) {
      const g = this.ctx.createGain();
      g.gain.value = gain;
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
      g.connect(p);
      p.connect(v.out);
      v = { ...v, out: g };
      setTimeout(() => { g.disconnect(); p.disconnect(); }, 4000);
    }
    SFX[name](v, now + 0.005 + delay);
  }

  ui(name) { this.play(name === 'victory' || name === 'defeat' ? name : `ui_${name}`); }

  /** Which effect (if any) a simulation event makes. */
  effectFor(ev, game) {
    switch (ev.type) {
      case 'place': return `place_${ev.tower}`;
      case 'towerAttack': return ev.kind === 'shot' ? 'shot_interceptor' : `shot_${ev.kind}`;
      case 'beam': return 'shot_pierce';
      case 'skill': return ev.skill === 'trap' ? 'skill_trap' : 'skill_failover';
      case 'item': return `item_${ev.item}`;
      case 'wave': return ev.boss ? 'waveBoss' : 'wave';
      case 'enemyAttack': return ev.kind === 'ranged' ? 'lockShot' : 'melee';
      case 'death': return game?.over ? null : `death_${ev.enemy}`;
      case 'boss': return `boss_${ev.boss}`;
      case 'spawn': return ev.enemy === 'worm' ? null : 'spawn';
      case 'over': return ev.result === 'victory' ? 'victory' : 'defeat';
      default: return SFX[ev.type] ? ev.type : null;
    }
  }

  handle(events, game, view) {
    if (!this.ctx || this.muted) return;
    for (const ev of events) {
      const name = this.effectFor(ev, game);
      if (!name) continue;
      // pan by where it happens on screen
      let x = ev.x, z = ev.z;
      if (x == null && ev.tile != null && ev.tile >= 0 && game) { x = game.tx(ev.tile); z = game.tz(ev.tile); }
      if (x == null && ev.id != null && game) { const o = game.towerById(ev.id) || game.enemyById(ev.id); if (o) { x = o.x; z = o.z; } }
      let pan = 0;
      const grid = view?.world?.grid;
      if (x != null && grid) pan = ((x + 0.5) / grid.W - 0.5) * 1.2;
      this.play(name, { pan });
    }
  }

  update(dt, app) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const session = app.session;
    const game = session?.game;
    let combat = 0, boss = false;
    if (game && !game.over) {
      combat = game.enemies.length ? Math.min(1, 0.45 + game.enemies.length / 30) : game.waveState === 'active' ? 0.45 : 0;
      boss = game.enemies.some((e) => e.boss);
    }
    this.music.combat += (combat - this.music.combat) * Math.min(1, dt * 1.5);
    this.music.boss = boss;
    if (game && !session.paused && game.towers.some((t) => t.healing?.length)) this.play('heal');
    const now = this.ctx.currentTime;
    this.music.update(this.graph.buses.music, now);
    this.ambience.update(this.graph.buses.ambience, now);
  }

  // ------------------------------------------------------------ analysis
  /**
   * Render a sound into a buffer without playing it and report its levels.
   * kind: 'sfx' | 'music' | 'ambience'.
   */
  async analyse(kind, name, seconds = 3) {
    const rate = 22050;
    const off = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate);
    const graph = this.build(off);
    graph.master.gain.value = this.volume.master;
    for (const [key, v] of Object.entries(graph.buses)) { v.out.gain.value = this.volume[key]; v.send.gain.value = this.volume[key]; }
    if (kind === 'sfx') SFX[name](graph.buses.sfx, 0.02);
    else if (kind === 'music') {
      const m = new Music();
      m.set(name);
      m.combat = 1;
      m.update(graph.buses.music, 0, seconds);
    } else {
      const a = new Ambience();
      a.set(graph.buses.ambience, name);
      for (const e of a.due) if (e.at < seconds - 0.5) e.play(graph.buses.ambience, e.at);
    }
    const buf = await off.startRendering();
    const d = buf.getChannelData(0);
    let peak = 0, sum = 0, crossings = 0, last = 0, end = 0;
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      peak = Math.max(peak, a);
      sum += d[i] * d[i];
      if (a > 0.004) end = i;
      if (d[i] * last < 0) crossings++;
      if (d[i] !== 0) last = d[i];
    }
    return { peak: +peak.toFixed(3), rms: +Math.sqrt(sum / d.length).toFixed(4), length: +(end / rate).toFixed(2), zcrHz: Math.round(crossings / 2 / Math.max(0.05, end / rate)) };
  }
}
