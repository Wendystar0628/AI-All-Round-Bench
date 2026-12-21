/* 动态路由塔防 · 声音：全部由 WebAudio 实时合成（环境声、音乐、音效） */
(function (g) {
  'use strict';
  var TD = g.TD;
  var SCALES = {
    intranet: { root: 110.0, steps: [0, 3, 5, 7, 10, 12, 15, 17], bpm: 96, wave: 'triangle', color: 0x35e0ff },
    backbone: { root: 98.0, steps: [0, 2, 3, 7, 9, 12, 14, 15], bpm: 108, wave: 'sawtooth', color: 0x8f8cff },
    airgap: { root: 82.41, steps: [0, 1, 5, 7, 8, 12, 13, 17], bpm: 88, wave: 'square', color: 0xffa53e }
  };
  function Audio() {
    this.ctx = null; this.ok = false; this.muted = false;
    this.vol = { master: 0.8, music: 0.55, sfx: 0.85 };
    this.mapId = 'intranet'; this.intensity = 0; this.step = 0; this.nextT = 0; this.last = {};
    this.amb = null;
  }
  Audio.prototype.init = function () {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var c = this.ctx = new AC();
      this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : this.vol.master;
      var comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6;
      this.master.connect(comp); comp.connect(c.destination);
      this.music = c.createGain(); this.music.gain.value = this.vol.music; this.music.connect(this.master);
      this.sfxG = c.createGain(); this.sfxG.gain.value = this.vol.sfx; this.sfxG.connect(this.master);
      // 简单混响/延迟总线
      this.delay = c.createDelay(1.0); this.delay.delayTime.value = 0.28;
      var fb = c.createGain(); fb.gain.value = 0.32; this.delay.connect(fb); fb.connect(this.delay);
      var dl = c.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2200;
      this.delay.connect(dl); dl.connect(this.music);
      this.noiseBuf = c.createBuffer(1, c.sampleRate * 1.5, c.sampleRate);
      var d = this.noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.ok = true;
      this._startAmbient();
    } catch (e) { this.ok = false; }
  };
  Audio.prototype.setVolume = function (k, v) { this.vol[k] = v; if (!this.ok) return; var n = k === 'master' ? this.master : (k === 'music' ? this.music : this.sfxG); n.gain.value = k === 'master' && this.muted ? 0 : v; };
  Audio.prototype.setMuted = function (m) { this.muted = m; if (this.ok) this.master.gain.value = m ? 0 : this.vol.master; };
  Audio.prototype.setMap = function (id) { this.mapId = id; if (this.ok) this._startAmbient(); };

  Audio.prototype.tone = function (freq, dur, o) {
    if (!this.ok) return;
    o = o || {};
    var c = this.ctx, t = c.currentTime + (o.when || 0), osc = c.createOscillator(), gn = c.createGain();
    osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(freq, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * o.slide), t + dur);
    if (o.detune) osc.detune.value = o.detune;
    var v = o.vol == null ? 0.2 : o.vol, a = o.attack == null ? 0.005 : o.attack;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(v, t + a); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    var node = osc;
    if (o.lp) { var f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(o.lp, t); if (o.lpSlide) f.frequency.exponentialRampToValueAtTime(o.lpSlide, t + dur); f.Q.value = o.q || 1; osc.connect(f); node = f; }
    node.connect(gn); gn.connect(o.bus || this.sfxG);
    if (o.send) { var s = c.createGain(); s.gain.value = o.send; gn.connect(s); s.connect(this.delay); }
    osc.start(t); osc.stop(t + dur + 0.05);
  };
  Audio.prototype.noise = function (dur, o) {
    if (!this.ok) return;
    o = o || {};
    var c = this.ctx, t = c.currentTime + (o.when || 0), src = c.createBufferSource(), f = c.createBiquadFilter(), gn = c.createGain();
    src.buffer = this.noiseBuf; src.loop = true;
    f.type = o.filter || 'bandpass'; f.frequency.setValueAtTime(o.freq || 1200, t); f.Q.value = o.q || 0.8;
    if (o.slide) f.frequency.exponentialRampToValueAtTime(o.slide, t + dur);
    var v = o.vol == null ? 0.2 : o.vol;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(v, t + (o.attack || 0.004)); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(gn); gn.connect(o.bus || this.sfxG);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  };

  var SFX = {
    click: function (a) { a.tone(880, 0.06, { type: 'square', vol: 0.05 }); },
    hover: function (a) { a.tone(1320, 0.03, { type: 'sine', vol: 0.03 }); },
    open: function (a) { a.tone(520, 0.09, { type: 'triangle', vol: 0.08, slide: 1.6 }); },
    place: function (a) { a.tone(220, 0.18, { type: 'square', vol: 0.09, lp: 900 }); a.noise(0.12, { freq: 2400, vol: 0.07 }); a.tone(660, 0.16, { type: 'triangle', vol: 0.08, when: 0.06, slide: 1.5 }); },
    upgrade: function (a) { [523, 659, 784, 1047].forEach(function (f, i) { a.tone(f, 0.16, { type: 'triangle', vol: 0.09, when: i * 0.06, send: 0.3 }); }); },
    sell: function (a) { a.tone(600, 0.2, { type: 'triangle', vol: 0.08, slide: 0.5 }); a.noise(0.15, { freq: 900, vol: 0.05 }); },
    reject: function (a) { a.tone(160, 0.14, { type: 'sawtooth', vol: 0.1, lp: 700 }); a.tone(120, 0.2, { type: 'sawtooth', vol: 0.1, lp: 600, when: 0.12 }); },
    bolt: function (a) { a.tone(1500, 0.07, { type: 'square', vol: 0.035, slide: 0.35 }); a.noise(0.04, { freq: 5000, vol: 0.03 }); },
    pierce: function (a) { a.tone(2400, 0.22, { type: 'sawtooth', vol: 0.06, slide: 0.2, lp: 5000, send: 0.3 }); a.noise(0.18, { freq: 3200, vol: 0.05, slide: 600 }); },
    suppress: function (a) { a.tone(900, 0.06, { type: 'triangle', vol: 0.05, slide: 0.6 }); a.noise(0.05, { freq: 2600, vol: 0.03 }); },
    firewall: function (a) { a.noise(0.08, { freq: 3000, vol: 0.045, q: 3 }); a.tone(140, 0.08, { type: 'sawtooth', vol: 0.04, lp: 600 }); },
    sandbox: function (a) { a.tone(300, 0.3, { type: 'sine', vol: 0.07, slide: 2.2, send: 0.3 }); a.noise(0.25, { freq: 800, vol: 0.035, slide: 3000 }); },
    heal: function (a) { a.tone(880, 0.14, { type: 'sine', vol: 0.04, slide: 1.25 }); a.tone(1320, 0.14, { type: 'sine', vol: 0.03, when: 0.07 }); },
    trap: function (a) { a.tone(440, 0.35, { type: 'square', vol: 0.07, slide: 0.5, lp: 1600 }); a.noise(0.3, { freq: 1800, vol: 0.05, slide: 500 }); },
    redundancy: function (a) { [392, 523, 659, 784].forEach(function (f, i) { a.tone(f, 0.4, { type: 'sine', vol: 0.08, when: i * 0.05, send: 0.5 }); }); a.noise(0.4, { freq: 600, vol: 0.04, slide: 4000 }); },
    melee: function (a) { a.noise(0.06, { freq: 1500, vol: 0.05, q: 2 }); a.tone(190, 0.06, { type: 'square', vol: 0.035, lp: 800 }); },
    strike: function (a) { a.tone(90, 0.3, { type: 'sine', vol: 0.2, slide: 0.4 }); a.noise(0.22, { freq: 500, vol: 0.1, slide: 150 }); },
    ransom: function (a) { a.tone(700, 0.12, { type: 'sawtooth', vol: 0.045, slide: 0.5, lp: 2400 }); },
    slam: function (a) { a.tone(70, 0.4, { type: 'sine', vol: 0.25, slide: 0.4 }); a.noise(0.3, { freq: 350, vol: 0.12, slide: 100 }); },
    encrypt: function (a) { a.tone(1200, 0.07, { type: 'square', vol: 0.04 }); a.tone(900, 0.1, { type: 'square', vol: 0.04, when: 0.07 }); },
    shield: function (a) { a.tone(600, 0.25, { type: 'sine', vol: 0.06, slide: 1.8, send: 0.4 }); },
    shieldBreak: function (a) { a.noise(0.2, { freq: 4200, vol: 0.07, slide: 900 }); a.tone(1300, 0.15, { type: 'triangle', vol: 0.05, slide: 0.4 }); },
    isolate: function (a) { a.tone(180, 0.35, { type: 'sawtooth', vol: 0.1, slide: 0.6, lp: 1200, send: 0.2 }); a.noise(0.3, { freq: 2000, vol: 0.07, slide: 300 }); a.tone(360, 0.2, { type: 'square', vol: 0.05, when: 0.2, lp: 1500 }); },
    open: function (a) { a.tone(300, 0.3, { type: 'sawtooth', vol: 0.08, slide: 1.8, lp: 1600, send: 0.2 }); a.noise(0.25, { freq: 500, vol: 0.06, slide: 3000 }); },
    route: function (a) { [660, 880, 660, 990].forEach(function (f, i) { a.tone(f, 0.09, { type: 'square', vol: 0.05, when: i * 0.07, lp: 2600 }); }); },
    wave: function (a) { a.tone(110, 0.6, { type: 'sawtooth', vol: 0.14, lp: 500, slide: 1.5 }); a.tone(220, 0.5, { type: 'square', vol: 0.06, when: 0.1, lp: 900, slide: 1.5 }); a.noise(0.6, { freq: 300, vol: 0.08, slide: 2000 }); },
    waveEnd: function (a) { [523, 659, 784].forEach(function (f, i) { a.tone(f, 0.3, { type: 'triangle', vol: 0.09, when: i * 0.1, send: 0.4 }); }); },
    leak: function (a) { a.tone(300, 0.4, { type: 'sawtooth', vol: 0.13, slide: 0.3, lp: 1000 }); a.noise(0.3, { freq: 900, vol: 0.08, slide: 200 }); },
    die: function (a) { a.noise(0.1, { freq: 2200, vol: 0.045, slide: 500 }); a.tone(500, 0.08, { type: 'triangle', vol: 0.035, slide: 0.4 }); },
    copy: function (a) { a.tone(500, 0.12, { type: 'square', vol: 0.045, slide: 2, lp: 2000 }); },
    reveal: function (a) { a.tone(1000, 0.1, { type: 'triangle', vol: 0.06, slide: 1.5 }); a.tone(1500, 0.14, { type: 'triangle', vol: 0.05, when: 0.07, send: 0.3 }); },
    payload: function (a) { a.tone(120, 0.5, { type: 'sawtooth', vol: 0.2, slide: 0.3, lp: 900 }); a.noise(0.5, { freq: 1200, vol: 0.14, slide: 150 }); },
    boom: function (a) { a.tone(100, 0.4, { type: 'sine', vol: 0.22, slide: 0.35 }); a.noise(0.4, { freq: 700, vol: 0.14, slide: 120 }); },
    item: function (a) { a.tone(440, 0.12, { type: 'square', vol: 0.06, lp: 1800 }); a.tone(880, 0.2, { type: 'triangle', vol: 0.07, when: 0.08, send: 0.3 }); },
    downgrade: function (a) { a.tone(600, 0.5, { type: 'sawtooth', vol: 0.08, slide: 0.35, lp: 1500, send: 0.3 }); a.noise(0.4, { freq: 2000, vol: 0.05, slide: 300 }); },
    restore: function (a) { [392, 494, 587, 784].forEach(function (f, i) { a.tone(f, 0.22, { type: 'sine', vol: 0.07, when: i * 0.05, send: 0.4 }); }); },
    warn: function (a) { for (var i = 0; i < 3; i++) a.tone(740, 0.14, { type: 'square', vol: 0.08, when: i * 0.22, lp: 2200 }); },
    blackhole: function (a) { a.tone(60, 0.9, { type: 'sine', vol: 0.25, slide: 2.5 }); a.noise(0.9, { freq: 200, vol: 0.1, slide: 2500 }); },
    boss: function (a) { a.tone(55, 1.4, { type: 'sawtooth', vol: 0.22, lp: 400, slide: 0.8 }); a.tone(82, 1.2, { type: 'square', vol: 0.1, lp: 600, when: 0.2 }); a.noise(1.2, { freq: 200, vol: 0.12, slide: 1500 }); },
    bossPhase: function (a) { a.tone(70, 1.0, { type: 'sawtooth', vol: 0.22, lp: 700, slide: 2.2 }); a.noise(0.9, { freq: 400, vol: 0.16, slide: 3000 }); [330, 415, 494].forEach(function (f, i) { a.tone(f, 0.5, { type: 'square', vol: 0.06, when: 0.15 + i * 0.08, lp: 1400 }); }); },
    bossSkill: function (a) { a.tone(90, 0.8, { type: 'sawtooth', vol: 0.2, lp: 900, slide: 0.5 }); a.noise(0.8, { freq: 900, vol: 0.14, slide: 200 }); },
    bossDown: function (a) { a.tone(80, 1.6, { type: 'sawtooth', vol: 0.25, lp: 1200, slide: 3 }); a.noise(1.5, { freq: 300, vol: 0.2, slide: 5000 }); [523, 659, 784, 1047, 1319].forEach(function (f, i) { a.tone(f, 0.5, { type: 'triangle', vol: 0.09, when: 0.3 + i * 0.1, send: 0.5 }); }); },
    newEnemy: function (a) { a.tone(330, 0.14, { type: 'square', vol: 0.06, lp: 1500 }); a.tone(247, 0.22, { type: 'square', vol: 0.06, lp: 1200, when: 0.14 }); },
    win: function (a) { [523, 659, 784, 1047, 784, 1047, 1319].forEach(function (f, i) { a.tone(f, 0.45, { type: 'triangle', vol: 0.11, when: i * 0.14, send: 0.5 }); }); },
    lose: function (a) { [392, 330, 262, 196, 147].forEach(function (f, i) { a.tone(f, 0.6, { type: 'sawtooth', vol: 0.1, when: i * 0.22, lp: 1000, send: 0.4 }); }); }
  };
  var GAP = { bolt: 0.05, suppress: 0.05, firewall: 0.08, sandbox: 0.1, melee: 0.08, ransom: 0.1, die: 0.05, heal: 0.25, copy: 0.1, leak: 0.08, encrypt: 0.3, hover: 0.04, click: 0.03, shieldBreak: 0.1 };
  Audio.prototype.sfx = function (name) {
    if (!this.ok || this.muted) return;
    var now = this.ctx.currentTime, gap = GAP[name] || 0.02;
    if (this.last[name] && now - this.last[name] < gap) return;
    this.last[name] = now;
    try { if (SFX[name]) SFX[name](this); } catch (e) { }
  };

  /* 环境声：每张图不同的底噪与嗡鸣 */
  Audio.prototype._startAmbient = function () {
    if (!this.ok) return;
    var c = this.ctx, t = c.currentTime;
    if (this.amb) { try { this.amb.g.forEach(function (n) { n.stop(t + 0.5); }); } catch (e) { } this.amb = null; }
    var sc = SCALES[this.mapId] || SCALES.intranet, nodes = [], g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + 1.5); g.connect(this.music);
    var src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    var f = c.createBiquadFilter(); var ng = c.createGain();
    if (this.mapId === 'intranet') { f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.6; ng.gain.value = 0.018; }
    else if (this.mapId === 'backbone') { f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 0.4; ng.gain.value = 0.05; }
    else { f.type = 'bandpass'; f.frequency.value = 260; f.Q.value = 1.2; ng.gain.value = 0.045; }
    src.connect(f); f.connect(ng); ng.connect(g); src.start(t); nodes.push(src);
    var drone = [sc.root / 2, sc.root * 0.75, sc.root].map(function (fr, i) {
      var o = c.createOscillator(), og = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      o.type = i === 2 ? 'triangle' : 'sine'; o.frequency.value = fr; og.gain.value = [0.05, 0.03, 0.012][i];
      lfo.frequency.value = [0.07, 0.11, 0.05][i]; lg.gain.value = og.gain.value * 0.6; lfo.connect(lg); lg.connect(og.gain);
      o.connect(og); og.connect(g); o.start(t); lfo.start(t); nodes.push(o, lfo); return o;
    });
    this.amb = { g: nodes, gain: g, drone: drone };
  };

  /* 生成式配乐：按地图调式与速度步进 */
  Audio.prototype.update = function (dt, intensity) {
    if (!this.ok) return;
    this.intensity += ((intensity || 0) - this.intensity) * Math.min(1, dt * 1.5);
    var c = this.ctx, sc = SCALES[this.mapId] || SCALES.intranet, spb = 60 / sc.bpm / 4;
    if (this.nextT < c.currentTime) this.nextT = c.currentTime + 0.05;
    while (this.nextT < c.currentTime + 0.18) {
      var st = this.step++, when = this.nextT - c.currentTime, I = this.intensity, bar = Math.floor(st / 16), s = st % 16;
      var prog = [0, 0, 3, 4][bar % 4];
      var note = function (k) { return sc.root * Math.pow(2, (sc.steps[k % 8] + 12 * Math.floor(k / 8)) / 12); };
      // 铺底
      if (s === 0) {
        var base = note(prog);
        this.tone(base, spb * 16, { type: 'sawtooth', vol: 0.035 + I * 0.01, lp: 500 + I * 500, attack: 0.6, when: when, bus: this.music, detune: -6 });
        this.tone(base * 1.5, spb * 16, { type: 'sawtooth', vol: 0.025, lp: 600 + I * 400, attack: 0.8, when: when, bus: this.music, detune: 7 });
      }
      // 琶音
      var pat = [0, 2, 4, 2, 5, 4, 2, 4, 0, 2, 4, 6, 5, 4, 2, 1];
      if (I > 0.25 ? true : (s % 4 === 0)) {
        var n = note(prog + pat[(s + bar * 3) % 16]);
        this.tone(n * 2, spb * 1.6, { type: sc.wave, vol: 0.028 + I * 0.022, lp: 1400 + I * 1800, when: when, bus: this.music, send: 0.45 });
      }
      // 低音
      if (I > 0.45 && (s % 4 === 0 || (I > 1.2 && s % 2 === 0))) this.tone(note(prog) / 2, spb * 1.8, { type: 'sawtooth', vol: 0.11, lp: 380 + I * 160, when: when, bus: this.music });
      // 打击
      if (I > 0.7) {
        if (s % 8 === 0 || (I > 1.3 && s === 10)) { this.tone(120, 0.22, { type: 'sine', vol: 0.26, slide: 0.3, when: when, bus: this.music }); }
        if (s % 4 === 2) this.noise(0.05, { freq: 7000, vol: 0.035 + I * 0.012, when: when, bus: this.music });
        if (I > 1.3 && s % 8 === 4) this.noise(0.16, { freq: 1700, vol: 0.07, when: when, bus: this.music });
      }
      this.nextT += spb;
    }
  };

  TD.Audio = Audio;
})(window);
