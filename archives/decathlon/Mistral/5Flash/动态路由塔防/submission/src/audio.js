// 音频引擎：WebAudio 全合成 —— 每张地图的音乐与环境声、塔/敌人/Boss/道具/系统/界面音效。
// 首次用户手势前不创建 AudioContext（浏览器静音策略）。

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.vol = { master: 0.8, music: 0.5, sfx: 0.8, ambient: 0.5 };
    this.muted = false;
    this.mapId = null;
    this.musicTimer = null;
    this.step = 0;
    this.nextNoteTime = 0;
    try {
      const saved = JSON.parse(localStorage.getItem('xd-audio') || 'null');
      if (saved) Object.assign(this.vol, saved.vol || {}), this.muted = !!saved.muted;
    } catch (e) { /* ignore */ }
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.comp = this.ctx.createDynamicsCompressor();
    this.master.connect(this.comp);
    this.comp.connect(this.ctx.destination);
    this.musicBus = this.ctx.createGain();
    this.sfxBus = this.ctx.createGain();
    this.ambBus = this.ctx.createGain();
    this.musicBus.connect(this.master);
    this.sfxBus.connect(this.master);
    this.ambBus.connect(this.master);
    this.enabled = true;
    this._applyVol();
    this._startAmbient();
    if (this.mapId) this.setMap(this.mapId);
  }

  _applyVol() {
    if (!this.ctx) return;
    const m = this.muted ? 0 : this.vol.master;
    this.master.gain.value = m;
    this.musicBus.gain.value = this.vol.music;
    this.sfxBus.gain.value = this.vol.sfx;
    this.ambBus.gain.value = this.vol.ambient;
  }

  setVol(k, v) { this.vol[k] = v; this._applyVol(); this._save(); }
  setMuted(m) { this.muted = m; this._applyVol(); this._save(); }
  _save() {
    try { localStorage.setItem('xd-audio', JSON.stringify({ vol: this.vol, muted: this.muted })); } catch (e) { /* ignore */ }
  }

  // ---------- 环境声 ----------
  _startAmbient() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 3.2;
    }
    this.noiseBuf = buf;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass'; filt.frequency.value = 420; filt.Q.value = 0.8;
    const g = ctx.createGain(); g.gain.value = 0.5;
    src.connect(filt); filt.connect(g); g.connect(this.ambBus);
    src.start();
    this.ambFilter = filt;
    // 缓慢 LFO
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain(); lfoG.gain.value = 160;
    lfo.connect(lfoG); lfoG.connect(filt.frequency);
    lfo.start();
  }

  // ---------- 音乐 ----------
  setMap(mapId) {
    this.mapId = mapId;
    if (!this.ctx) return;
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
    const cfg = {
      menu: { bpm: 72, scale: [0, 3, 7, 10, 12], root: 174.6, wave: 'sine', bass: 43.6, pad: true },
      map1: { bpm: 96, scale: [0, 3, 5, 7, 10], root: 220, wave: 'triangle', bass: 55, pad: true },
      map2: { bpm: 112, scale: [0, 2, 3, 7, 9], root: 246.9, wave: 'sawtooth', bass: 61.7, pad: true },
      map3: { bpm: 84, scale: [0, 1, 5, 7, 8], root: 196, wave: 'square', bass: 49, pad: false },
    }[mapId] || { bpm: 96, scale: [0, 3, 5, 7, 10], root: 220, wave: 'triangle', bass: 55, pad: true };
    this.musicCfg = cfg;
    this.step = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    if (this.ambFilter) this.ambFilter.frequency.value = { menu: 320, map1: 420, map2: 620, map3: 260 }[mapId] ?? 420;
    this.musicTimer = setInterval(() => this._schedule(), 40);
  }

  stopMusic() {
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
  }

  _schedule() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const cfg = this.musicCfg;
    if (!cfg) return;
    const spb = 60 / cfg.bpm / 4; // 16分音符
    while (this.nextNoteTime < this.ctx.currentTime + 0.25) {
      this._playStep(this.step, this.nextNoteTime, cfg);
      this.nextNoteTime += spb;
      this.step = (this.step + 1) % 64;
    }
  }

  _playStep(step, t, cfg) {
    const ctx = this.ctx;
    const s16 = step % 16;
    const bar = Math.floor(step / 16) % 4;
    // 低音：每拍
    if (s16 % 4 === 0) {
      const deg = [0, 0, 3, 4][bar];
      this._tone(cfg.bass * Math.pow(2, cfg.scale[deg % cfg.scale.length] / 12), t, 60 / cfg.bpm * 0.9, 'sine', 0.16, this.musicBus);
    }
    // 琶音
    const arpPat = [0, 2, 4, 2, 1, 3, 4, 3];
    if (s16 % 2 === 0) {
      const idx = arpPat[(s16 / 2 + bar * 3) % arpPat.length];
      const oct = (s16 % 8 === 0) ? 2 : 1;
      const f = cfg.root * Math.pow(2, cfg.scale[idx % cfg.scale.length] / 12) * oct;
      this._tone(f, t, 0.16, cfg.wave, 0.045, this.musicBus, 1200);
    }
    // Pad 和弦：每小节
    if (cfg.pad && s16 === 0) {
      for (const iv of [0, 7, 12]) {
        this._tone(cfg.root * Math.pow(2, iv / 12) * 0.5, t, 60 / cfg.bpm * 3.6, 'sine', 0.03, this.musicBus, 800);
      }
    }
    // 工业风金属敲击
    if (this.mapId === 'map3' && (s16 === 6 || s16 === 14)) {
      this._noise(t, 0.05, 3000, 0.05, this.musicBus);
    }
  }

  _tone(freq, t, dur, type, gain, bus, filterFreq = null) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (filterFreq) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = filterFreq;
      o.connect(f); node = f;
    }
    node.connect(g); g.connect(bus || this.sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }

  _noise(t, dur, freq, gain, bus, type = 'bandpass') {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(bus || this.sfxBus);
    src.start(t); src.stop(t + dur + 0.02);
  }

  _sweep(f0, f1, t, dur, type, gain, bus) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus || this.sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // ---------- 音效 ----------
  play(name, opts = {}) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    const t = this.ctx.currentTime;
    const S = this.sfxBus;
    // 出兵音效节流，避免密集出兵时噪音过载
    if (name.startsWith('spawn_')) {
      if (t - (this._lastSpawnSfx ?? -1) < 0.09) return;
      this._lastSpawnSfx = t;
    }
    switch (name) {
      case 'click': this._tone(880, t, 0.05, 'square', 0.05, S, 3000); break;
      case 'spawn_worm': this._sweep(300, 520, t, 0.09, 'square', 0.035, S); break;
      case 'spawn_flood': this._noise(t, 0.16, 500, 0.07, S, 'lowpass'); this._sweep(160, 90, t, 0.16, 'sine', 0.06, S); break;
      case 'spawn_trojan': this._tone(660, t, 0.06, 'sine', 0.04, S); this._tone(880, t + 0.07, 0.06, 'sine', 0.04, S); break;
      case 'spawn_ransom': this._sweep(700, 300, t, 0.14, 'sawtooth', 0.045, S); break;
      case 'spawn_fakeap': this._sweep(1200, 1800, t, 0.12, 'sine', 0.035, S); this._sweep(1800, 1200, t + 0.12, 0.12, 'sine', 0.03, S); break;
      case 'spawn_packer': this._tone(140, t, 0.1, 'square', 0.06, S, 500); this._noise(t, 0.08, 800, 0.05, S); break;
      case 'hover': this._tone(1320, t, 0.03, 'sine', 0.025, S); break;
      case 'deploy': this._sweep(300, 900, t, 0.18, 'triangle', 0.12, S); this._noise(t, 0.12, 1800, 0.06, S); break;
      case 'upgrade': [523, 659, 784, 1047].forEach((f, i) => this._tone(f, t + i * 0.07, 0.16, 'triangle', 0.09, S)); break;
      case 'sell': this._sweep(700, 240, t, 0.16, 'sine', 0.08, S); break;
      case 'deny': this._tone(160, t, 0.12, 'square', 0.09, S, 900); this._tone(120, t + 0.09, 0.14, 'square', 0.09, S, 700); break;
      case 'bolt': this._sweep(1400, 500, t, 0.09, 'sawtooth', 0.05, S); break;
      case 'melee': this._noise(t, 0.06, 900, 0.09, S); this._tone(180, t, 0.06, 'square', 0.05, S, 600); break;
      case 'pulse': this._sweep(500, 120, t, 0.25, 'sine', 0.1, S); break;
      case 'pierce': this._sweep(2400, 300, t, 0.14, 'sawtooth', 0.08, S); break;
      case 'hit': this._noise(t, 0.05, 2400, 0.05, S); break;
      case 'enemyDeath': this._sweep(400, 90, t, 0.16, 'square', 0.06, S); this._noise(t, 0.1, 1200, 0.05, S); break;
      case 'explosion': this._noise(t, 0.35, 300, 0.22, S, 'lowpass'); this._sweep(120, 40, t, 0.3, 'sine', 0.18, S); break;
      case 'towerHit': this._noise(t, 0.08, 700, 0.1, S); break;
      case 'towerDestroyed': this._noise(t, 0.5, 240, 0.25, S, 'lowpass'); this._sweep(200, 50, t, 0.45, 'sawtooth', 0.14, S); break;
      case 'leak': this._tone(440, t, 0.18, 'square', 0.12, S, 1500); this._tone(330, t + 0.16, 0.25, 'square', 0.12, S, 1200); break;
      case 'isolate': this._sweep(1200, 200, t, 0.3, 'sawtooth', 0.1, S); this._noise(t, 0.2, 3000, 0.08, S); break;
      case 'unisolate': this._sweep(200, 1000, t, 0.25, 'triangle', 0.09, S); break;
      case 'reroute': this._sweep(600, 1400, t, 0.2, 'sine', 0.05, S); break;
      case 'heal': [660, 880].forEach((f, i) => this._tone(f, t + i * 0.08, 0.2, 'sine', 0.06, S)); break;
      case 'shield': this._sweep(300, 900, t, 0.25, 'sine', 0.08, S); break;
      case 'encrypt': this._sweep(900, 150, t, 0.2, 'square', 0.07, S); this._noise(t, 0.15, 2000, 0.05, S); break;
      case 'skill': [392, 523, 659, 784].forEach((f, i) => this._tone(f, t + i * 0.06, 0.22, 'triangle', 0.08, S)); break;
      case 'item': this._sweep(500, 1200, t, 0.2, 'triangle', 0.09, S); break;
      case 'waveStart': this._tone(220, t, 0.3, 'sawtooth', 0.1, S, 800); this._tone(277, t + 0.18, 0.35, 'sawtooth', 0.1, S, 800); break;
      case 'waveClear': [523, 659, 784, 1047, 1319].forEach((f, i) => this._tone(f, t + i * 0.09, 0.3, 'triangle', 0.09, S)); break;
      case 'bossSpawn': this._sweep(80, 60, t, 1.2, 'sawtooth', 0.2, S); this._tone(55, t, 1.4, 'square', 0.14, S, 300); this._noise(t, 1.0, 200, 0.12, S, 'lowpass'); break;
      case 'bossPhase': this._sweep(150, 700, t, 0.5, 'sawtooth', 0.14, S); this._noise(t, 0.4, 1500, 0.1, S); break;
      case 'bossDeath': this._noise(t, 1.2, 200, 0.3, S, 'lowpass'); [220, 165, 110, 82].forEach((f, i) => this._tone(f, t + i * 0.15, 0.5, 'sawtooth', 0.12, S, 500)); break;
      case 'warn': this._tone(880, t, 0.12, 'square', 0.07, S, 2000); this._tone(880, t + 0.18, 0.12, 'square', 0.07, S, 2000); break;
      case 'win': [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this._tone(f, t + i * 0.12, 0.5, 'triangle', 0.1, S)); break;
      case 'lose': [330, 294, 262, 196].forEach((f, i) => this._tone(f, t + i * 0.22, 0.6, 'sawtooth', 0.1, S, 700)); break;
      case 'replicate': this._tone(700, t, 0.08, 'square', 0.06, S); this._tone(900, t + 0.07, 0.08, 'square', 0.06, S); break;
      case 'smash': this._noise(t, 0.2, 400, 0.16, S, 'lowpass'); this._sweep(150, 60, t, 0.2, 'square', 0.1, S); break;
      default: break;
    }
  }

  // 游戏事件 → 音效映射
  handleEvent(ev) {
    switch (ev.type) {
      case 'spawn': if (!ev.boss && ev.etype) this.play('spawn_' + ev.etype); break;
      case 'deploy': this.play('deploy'); break;
      case 'upgrade': this.play('upgrade'); break;
      case 'towerAttack': this.play(ev.kind === 'pulse' ? 'pulse' : ev.kind === 'pierce' ? 'pierce' : ev.kind === 'melee' ? 'melee' : 'bolt'); break;
      case 'projectileHit': this.play('hit'); break;
      case 'enemyDeath': this.play(ev.boss ? 'bossDeath' : 'enemyDeath'); if (ev.boss) this.play('explosion'); break;
      case 'towerDestroyed': this.play('towerDestroyed'); break;
      case 'towerHit': if (Math.random() < 0.3) this.play('towerHit'); break;
      case 'leak': this.play('leak'); break;
      case 'isolate': this.play('isolate'); break;
      case 'unisolate': this.play('unisolate'); break;
      case 'reroute': this.play('reroute'); break;
      case 'heal': this.play('heal'); break;
      case 'shieldUp': this.play('shield'); break;
      case 'encrypt': this.play('encrypt'); break;
      case 'skill': this.play('skill'); break;
      case 'item': this.play('item'); break;
      case 'waveStart': this.play('waveStart'); break;
      case 'waveClear': this.play('waveClear'); break;
      case 'bossSpawn': this.play('bossSpawn'); break;
      case 'bossPhase': this.play('bossPhase'); break;
      case 'bossWarn': this.play('warn'); break;
      case 'gameOver': this.play(ev.won ? 'win' : 'lose'); break;
      case 'replicate': this.play('replicate'); break;
      case 'smashStart': this.play('smash'); break;
      case 'floodpeak': this.play('explosion'); break;
      case 'payload': this.play('explosion'); break;
      case 'blackhole': this.play('isolate'); break;
      case 'lock': this.play('smash'); break;
      case 'enemyAttack': if (Math.random() < 0.25) this.play('melee'); break;
      default: break;
    }
  }
}
