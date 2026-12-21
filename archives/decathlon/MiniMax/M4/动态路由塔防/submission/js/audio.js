// 声音：全部由 WebAudio 实时合成（环境声、音乐、音效），不依赖任何外部素材。
const SCALES = {
  corp: { bpm: 100, root: 220, scale: [0, 3, 5, 7, 10], prog: [0, 5, 3, 7], wave: 'triangle', bass: 'sine' },
  backbone: { bpm: 112, root: 146.83, scale: [0, 2, 3, 5, 7, 9, 10], prog: [0, 3, 5, 4], wave: 'sawtooth', bass: 'sawtooth' },
  airgap: { bpm: 88, root: 164.81, scale: [0, 1, 3, 5, 7, 8, 10], prog: [0, 1, 5, 0], wave: 'triangle', bass: 'square' },
};

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.8, music: 0.55, sfx: 0.85 };
    this.muted = false;
    this.theme = 'corp';
    this.last = {};
    this.step = 0;
    this.nextT = 0;
    this.timer = null;
    this.intensity = 0;
    try {
      const s = JSON.parse(localStorage.getItem('nsdef-audio') || 'null');
      if (s) { Object.assign(this.vol, s.vol || {}); this.muted = !!s.muted; }
    } catch (e) { /* ignore */ }
  }

  // 浏览器要求首次点击或按键后才能出声
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.005; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.music = ctx.createGain(); this.amb = ctx.createGain();
    this.sfx.connect(this.master); this.music.connect(this.master); this.amb.connect(this.master);
    // 噪声缓冲
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._apply();
    this._startAmbient();
    this.nextT = ctx.currentTime + 0.1;
    this.timer = setInterval(() => this._schedule(), 90);
  }

  _apply() {
    if (!this.ctx) return;
    this.master.gain.value = this.muted ? 0 : this.vol.master;
    this.sfx.gain.value = this.vol.sfx;
    this.music.gain.value = this.vol.music * 0.5;
    this.amb.gain.value = this.vol.music * 0.35;
    try { localStorage.setItem('nsdef-audio', JSON.stringify({ vol: this.vol, muted: this.muted })); } catch (e) { /* ignore */ }
  }

  setVolume(kind, v) { this.vol[kind] = v; this._apply(); }
  setMuted(m) { this.muted = m; this._apply(); }
  setTheme(th) { this.theme = th; if (this.ctx) this._rebuildAmbient(); }

  // ---------------------------------------------------------- 基础发声
  tone(o) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = (o.when ?? ctx.currentTime) + 0.001;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f0, t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + o.dur);
    const v = o.vol ?? 0.2, a = o.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    let node = osc;
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; node.connect(f); node = f; }
    node.connect(g); g.connect(o.bus || this.sfx);
    osc.start(t); osc.stop(t + o.dur + 0.03);
  }

  noise(o) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = (o.when ?? ctx.currentTime) + 0.001;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'lowpass';
    f.frequency.setValueAtTime(o.f0 || 1200, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.f1), t + o.dur);
    f.Q.value = o.q ?? 0.8;
    const g = ctx.createGain();
    const v = o.vol ?? 0.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + (o.attack ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f); f.connect(g); g.connect(o.bus || this.sfx);
    src.start(t, Math.random()); src.stop(t + o.dur + 0.03);
  }

  _ok(name, gap) {
    if (!this.ctx) return false;
    const now = this.ctx.currentTime;
    if (this.last[name] != null && now - this.last[name] < gap) return false;
    this.last[name] = now;
    return true;
  }

  // ---------------------------------------------------------- 音效
  play(name, p = {}) {
    if (!this.ctx) return;
    switch (name) {
      case 'click': this.tone({ type: 'square', f0: 900, f1: 600, dur: 0.05, vol: 0.07 }); break;
      case 'hover': this.tone({ type: 'sine', f0: 1400, dur: 0.03, vol: 0.03 }); break;
      case 'deny': this.tone({ type: 'square', f0: 140, dur: 0.12, vol: 0.16 }); this.tone({ type: 'square', f0: 110, dur: 0.16, vol: 0.16, when: this.ctx.currentTime + 0.14 }); break;
      case 'deploy': [440, 660, 880].forEach((f, i) => this.tone({ type: 'triangle', f0: f, dur: 0.14, vol: 0.14, when: this.ctx.currentTime + i * 0.06 })); this.noise({ f0: 3000, f1: 400, dur: 0.2, vol: 0.08 }); break;
      case 'upgrade': [523, 659, 784, 1047].forEach((f, i) => this.tone({ type: 'triangle', f0: f, dur: 0.18, vol: 0.14, when: this.ctx.currentTime + i * 0.07 })); break;
      case 'remove': this.tone({ type: 'triangle', f0: 660, f1: 220, dur: 0.22, vol: 0.13 }); break;
      case 'bolt': if (this._ok('bolt', 0.05)) { this.tone({ type: 'square', f0: 1500, f1: 420, dur: 0.08, vol: 0.07 }); this.noise({ type: 'highpass', f0: 4000, dur: 0.04, vol: 0.05 }); } break;
      case 'pierce': if (this._ok('pierce', 0.07)) { this.tone({ type: 'sawtooth', f0: 2400, f1: 180, dur: 0.22, vol: 0.1 }); this.noise({ type: 'bandpass', f0: 3000, f1: 500, dur: 0.18, vol: 0.08, q: 2 }); } break;
      case 'melee': if (this._ok('melee', 0.07)) { this.tone({ type: 'sine', f0: 190, f1: 60, dur: 0.1, vol: 0.16 }); this.noise({ f0: 900, f1: 200, dur: 0.07, vol: 0.08 }); } break;
      case 'pulse': if (this._ok('pulse', 0.12)) this.tone({ type: 'sine', f0: 320, f1: 940, dur: 0.28, vol: 0.08 }); break;
      case 'heal': if (this._ok('heal', 0.5)) this.tone({ type: 'sine', f0: 660, f1: 990, dur: 0.3, vol: 0.05 }); break;
      case 'death': if (this._ok('death', 0.045)) { this.noise({ f0: 1800, f1: 200, dur: 0.16, vol: 0.11 }); this.tone({ type: 'sine', f0: 320, f1: 70, dur: 0.14, vol: 0.1 }); } break;
      case 'bossDeath': this.noise({ f0: 3000, f1: 60, dur: 1.6, vol: 0.4 }); this.tone({ type: 'sawtooth', f0: 160, f1: 30, dur: 1.4, vol: 0.3 }); break;
      case 'copy': if (this._ok('copy', 0.1)) { this.tone({ type: 'square', f0: 500, f1: 900, dur: 0.07, vol: 0.06 }); this.tone({ type: 'square', f0: 700, f1: 1200, dur: 0.07, vol: 0.06, when: this.ctx.currentTime + 0.07 }); } break;
      case 'reveal': if (this._ok('reveal', 0.12)) { this.tone({ type: 'square', f0: 880, dur: 0.08, vol: 0.09 }); this.tone({ type: 'square', f0: 660, dur: 0.12, vol: 0.09, when: this.ctx.currentTime + 0.09 }); } break;
      case 'towerHit': if (this._ok('thit', 0.09)) this.noise({ type: 'bandpass', f0: 2600, f1: 900, dur: 0.07, vol: 0.09, q: 3 }); break;
      case 'towerDown': this.noise({ f0: 2200, f1: 80, dur: 0.6, vol: 0.3 }); this.tone({ type: 'sine', f0: 130, f1: 38, dur: 0.5, vol: 0.3 }); break;
      case 'encrypt': if (this._ok('enc', 0.15)) { this.tone({ type: 'sawtooth', f0: 900, f1: 300, dur: 0.2, vol: 0.07 }); this.tone({ type: 'square', f0: 300, dur: 0.12, vol: 0.06, when: this.ctx.currentTime + 0.12 }); } break;
      case 'cleanse': this.tone({ type: 'sine', f0: 500, f1: 1500, dur: 0.25, vol: 0.1 }); break;
      case 'skillTrap': this.tone({ type: 'sawtooth', f0: 200, f1: 900, dur: 0.4, vol: 0.12, lp: 1800 }); this.noise({ type: 'bandpass', f0: 600, f1: 2400, dur: 0.35, vol: 0.1, q: 4 }); break;
      case 'skillShield': [392, 494, 587, 784].forEach((f) => this.tone({ type: 'sine', f0: f, dur: 0.7, vol: 0.07, attack: 0.08 })); break;
      case 'isolator': this.tone({ type: 'square', f0: 180, dur: 0.1, vol: 0.14 }); this.tone({ type: 'square', f0: 240, dur: 0.1, vol: 0.14, when: this.ctx.currentTime + 0.12 }); this.noise({ f0: 500, dur: 0.25, vol: 0.12 }); break;
      case 'downgrade': this.tone({ type: 'sawtooth', f0: 900, f1: 140, dur: 0.5, vol: 0.12, lp: 1500 }); break;
      case 'restore': this.tone({ type: 'triangle', f0: 300, f1: 1200, dur: 0.35, vol: 0.13 }); this.tone({ type: 'sine', f0: 1200, dur: 0.25, vol: 0.08, when: this.ctx.currentTime + 0.3 }); break;
      case 'isolate': this.tone({ type: 'sine', f0: 90, f1: 45, dur: 0.6, vol: 0.3 }); this.noise({ type: 'bandpass', f0: 500, f1: 150, dur: 0.3, vol: 0.16, q: 5 }); this.tone({ type: 'square', f0: 330, dur: 0.12, vol: 0.07, when: this.ctx.currentTime + 0.05 }); break;
      case 'release': this.noise({ type: 'bandpass', f0: 300, f1: 3000, dur: 0.45, vol: 0.14, q: 2 }); this.tone({ type: 'sine', f0: 330, f1: 660, dur: 0.3, vol: 0.1 }); break;
      case 'route': [784, 988, 1175].forEach((f, i) => this.tone({ type: 'triangle', f0: f, dur: 0.22, vol: 0.12, when: this.ctx.currentTime + i * 0.09 })); break;
      case 'wave': this.tone({ type: 'sawtooth', f0: 196, f1: 294, dur: 0.7, vol: 0.14, lp: 1400, attack: 0.05 }); this.tone({ type: 'sawtooth', f0: 294, dur: 0.6, vol: 0.1, lp: 1400, when: this.ctx.currentTime + 0.25, attack: 0.05 }); break;
      case 'waveClear': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone({ type: 'triangle', f0: f, dur: 0.25, vol: 0.11, when: this.ctx.currentTime + i * 0.08 })); break;
      case 'newEnemy': this.tone({ type: 'square', f0: 1047, dur: 0.09, vol: 0.09 }); this.tone({ type: 'square', f0: 1047, dur: 0.09, vol: 0.09, when: this.ctx.currentTime + 0.14 }); break;
      case 'leak': if (this._ok('leak', 0.1)) { this.tone({ type: 'sine', f0: 110, f1: 50, dur: 0.35, vol: 0.3 }); this.tone({ type: 'sawtooth', f0: 233, f1: 220, dur: 0.3, vol: 0.06, lp: 900 }); } break;
      case 'boss': this.tone({ type: 'sawtooth', f0: 55, f1: 41, dur: 2.2, vol: 0.4, lp: 500, attack: 0.2 }); this.tone({ type: 'sawtooth', f0: 58, f1: 43, dur: 2.2, vol: 0.3, lp: 500, attack: 0.2 }); [0, 0.4, 0.8].forEach((d) => this.tone({ type: 'square', f0: 880, dur: 0.16, vol: 0.1, when: this.ctx.currentTime + d })); break;
      case 'bossPhase': this.noise({ f0: 1500, f1: 60, dur: 1.0, vol: 0.35 }); this.tone({ type: 'sawtooth', f0: 110, f1: 36, dur: 1.0, vol: 0.3, lp: 600 }); break;
      case 'warning': [0, 0.22, 0.44].forEach((d) => this.tone({ type: 'square', f0: 988, dur: 0.12, vol: 0.12, when: this.ctx.currentTime + d })); break;
      case 'assault': if (this._ok('assault', 0.12)) { this.noise({ f0: 700, f1: 80, dur: 0.3, vol: 0.2 }); this.tone({ type: 'sine', f0: 100, f1: 40, dur: 0.25, vol: 0.25 }); } break;
      case 'payload': this.noise({ f0: 2400, f1: 100, dur: 0.5, vol: 0.28 }); this.tone({ type: 'square', f0: 220, f1: 60, dur: 0.4, vol: 0.14 }); break;
      case 'block': if (this._ok('block', 0.15)) this.tone({ type: 'triangle', f0: 240, f1: 180, dur: 0.08, vol: 0.07 }); break;
      case 'lure': if (this._ok('lure', 0.2)) this.tone({ type: 'sine', f0: 880, f1: 1320, dur: 0.25, vol: 0.07 }); break;
      case 'shield': if (this._ok('shield', 0.2)) this.tone({ type: 'sine', f0: 1200, f1: 800, dur: 0.15, vol: 0.05 }); break;
      case 'intel': this.tone({ type: 'sine', f0: 1319, dur: 0.1, vol: 0.09 }); this.tone({ type: 'sine', f0: 1760, dur: 0.2, vol: 0.09, when: this.ctx.currentTime + 0.09 }); break;
      case 'win': [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone({ type: 'triangle', f0: f, dur: 0.4, vol: 0.14, when: this.ctx.currentTime + i * 0.14 })); break;
      case 'lose': [392, 349, 311, 262, 196].forEach((f, i) => this.tone({ type: 'sawtooth', f0: f, dur: 0.5, vol: 0.12, lp: 1200, when: this.ctx.currentTime + i * 0.22 })); break;
      case 'count': this.tone({ type: 'sine', f0: 700, dur: 0.05, vol: 0.05 }); break;
      default: break;
    }
    void p;
  }

  handleEvents(events) {
    if (!this.ctx) return;
    for (const ev of events) {
      switch (ev.type) {
        case 'deploy': this.play('deploy'); break;
        case 'upgrade': this.play('upgrade'); break;
        case 'remove': this.play('remove'); break;
        case 'denied': this.play('deny'); break;
        case 'shot': this.play(ev.kind === 'bolt' ? 'bolt' : 'encrypt'); break;
        case 'pierce': this.play('pierce'); break;
        case 'melee': this.play('melee'); break;
        case 'pulse': this.play('pulse'); break;
        case 'death': this.play(ev.enemy.isBoss ? 'bossDeath' : 'death'); break;
        case 'wormCopy': this.play('copy'); break;
        case 'reveal': this.play('reveal'); break;
        case 'towerHit': this.play('towerHit'); break;
        case 'towerDown': this.play('towerDown'); break;
        case 'cleanse': this.play('cleanse'); break;
        case 'skill': this.play(ev.kind === 'trap' ? 'skillTrap' : 'skillShield'); break;
        case 'item': this.play(ev.kind); break;
        case 'isolatorDown': this.play('towerDown'); break;
        case 'node': this.play(ev.isolated ? 'isolate' : 'release'); break;
        case 'routes': if (ev.changed && ev.changed.length) this.play('route'); break;
        case 'wave': this.play('wave'); break;
        case 'waveClear': this.play('waveClear'); break;
        case 'newEnemy': this.play('newEnemy'); break;
        case 'leak': this.play('leak'); break;
        case 'bossPhase': this.play('bossPhase'); break;
        case 'warning': this.play('warning'); break;
        case 'assault': this.play('assault'); break;
        case 'payload': this.play('payload'); break;
        case 'block': this.play('block'); break;
        case 'lure': this.play('lure'); break;
        case 'shield': this.play('shield'); break;
        case 'intel': this.play('intel'); break;
        case 'won': this.play('win'); break;
        case 'lost': this.play('lose'); break;
        default: break;
      }
    }
  }

  // ---------------------------------------------------------- 环境声
  _startAmbient() {
    const ctx = this.ctx;
    this.ambNodes = [];
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260; f.Q.value = 2;
    const g = ctx.createGain(); g.gain.value = 0.5;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08;
    const lg = ctx.createGain(); lg.gain.value = 110;
    lfo.connect(lg); lg.connect(f.frequency);
    src.connect(f); f.connect(g); g.connect(this.amb);
    src.start(); lfo.start();
    this.ambNodes.push(src, lfo, f, g);
  }

  _rebuildAmbient() {
    const base = this.theme === 'corp' ? 240 : (this.theme === 'backbone' ? 320 : 180);
    for (const n of this.ambNodes) if (n.frequency && n.type === 'lowpass') n.frequency.value = base;
  }

  // ---------------------------------------------------------- 音乐（按地图主题生成）
  _schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const S = SCALES[this.theme] || SCALES.corp;
    const beat = 60 / S.bpm / 2; // 八分音符
    if (this.nextT < ctx.currentTime) this.nextT = ctx.currentTime + 0.05;
    while (this.nextT < ctx.currentTime + 0.3) {
      const t = this.nextT;
      const st = this.step;
      const bar = Math.floor(st / 8) % S.prog.length;
      const deg = S.prog[bar];
      const note = (d, oct = 0) => S.root * Math.pow(2, (S.scale[((d % S.scale.length) + S.scale.length) % S.scale.length] + 12 * Math.floor(d / S.scale.length) + 12 * oct) / 12);
      const hot = this.intensity;
      // 铺底
      if (st % 8 === 0) {
        for (const d of [deg, deg + 2, deg + 4]) this.tone({ type: 'sine', f0: note(d, -1), dur: beat * 8.2, vol: 0.05 + hot * 0.02, attack: 0.4, when: t, bus: this.music });
      }
      // 低音
      if (st % 4 === 0 || (hot > 0.5 && st % 2 === 0)) this.tone({ type: S.bass, f0: note(deg, -1), dur: beat * 1.8, vol: 0.1, lp: 500, when: t, bus: this.music });
      // 琶音
      const pat = [0, 2, 4, 2, 5, 4, 2, 4];
      if (hot > 0.15 || st % 2 === 0) this.tone({ type: S.wave, f0: note(deg + pat[st % 8], 1), dur: beat * 0.9, vol: 0.035 + hot * 0.03, lp: 2400, when: t, bus: this.music });
      // 打击
      if (st % 4 === 0) this.tone({ type: 'sine', f0: 120, f1: 42, dur: 0.16, vol: 0.16, when: t, bus: this.music });
      if (hot > 0.3 && st % 4 === 2) this.noise({ type: 'highpass', f0: 5000, dur: 0.05, vol: 0.05, when: t, bus: this.music });
      if (hot > 0.6 && st % 2 === 1) this.noise({ type: 'highpass', f0: 7000, dur: 0.03, vol: 0.03, when: t, bus: this.music });
      this.step++;
      this.nextT += beat;
    }
  }
}
