// WebAudio 合成：环境声、音乐、音效
export class Audio {
  constructor() { this.ctx = null; this.vol = { master: 0.7, music: 0.5, sfx: 0.8 }; this.muted = false; this.last = {}; this.mapIdx = -1; }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = C.createGain(); this.master.connect(C.destination);
    this.musicG = C.createGain(); this.musicG.connect(this.master); this.sfxG = C.createGain(); this.sfxG.connect(this.master);
    const comp = C.createDynamicsCompressor(); this.sfxG.disconnect(); this.sfxG.connect(comp); comp.connect(this.master);
    const n = C.createBuffer(1, C.sampleRate, C.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noiseBuf = n;
    this.apply(); if (this.pendingMap !== undefined) this.setMap(this.pendingMap);
    this.timer = setInterval(() => this.tick(), 50);
  }
  apply() { if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(this.muted ? 0 : this.vol.master, t, 0.05); this.musicG.gain.setTargetAtTime(this.vol.music * 0.95, t, 0.1); this.sfxG.gain.setTargetAtTime(this.vol.sfx, t, 0.05); }
  setVol(k, v) { this.vol[k] = v; this.apply(); }
  toggleMute() { this.muted = !this.muted; this.apply(); return this.muted; }
  // ---- 地图环境与音乐 ----
  setMap(mi) {
    if (!this.ctx) { this.pendingMap = mi; return; }
    if (mi === this.mapIdx) return; this.mapIdx = mi; const C = this.ctx;
    if (this.amb) { const old = this.amb; old.g.gain.setTargetAtTime(0, C.currentTime, 0.5); setTimeout(() => old.nodes.forEach(n => { try { n.stop(); } catch (e) {} }), 2500); }
    if (mi < 0) { this.amb = null; return; }
    const g = C.createGain(); g.gain.value = 0; g.connect(this.musicG); g.gain.setTargetAtTime(1, C.currentTime, 1.5);
    const nodes = [];
    const roots = [[55, 82.4, 110], [49, 73.4, 98], [41.2, 61.7, 82.4]][mi] || [55, 82.4, 110];
    for (const f of roots) for (const det of [-4, 4]) { const o = C.createOscillator(); o.type = mi === 2 ? 'sawtooth' : 'triangle'; o.frequency.value = f; o.detune.value = det; const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = mi === 2 ? 260 : 420; const og = C.createGain(); og.gain.value = 0.018; o.connect(lp); lp.connect(og); og.connect(g); o.start(); nodes.push(o); const lfo = C.createOscillator(); lfo.frequency.value = 0.05 + Math.random() * 0.1; const lg = C.createGain(); lg.gain.value = 120; lfo.connect(lg); lg.connect(lp.frequency); lfo.start(); nodes.push(lfo); }
    // 机房风声 / 工控嗡鸣
    const ns = C.createBufferSource(); ns.buffer = this.noiseBuf; ns.loop = true; const bp = C.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = [900, 1400, 300][mi] || 900; bp.Q.value = 0.7; const ng = C.createGain(); ng.gain.value = [0.012, 0.016, 0.02][mi] || 0.01; ns.connect(bp); bp.connect(ng); ng.connect(g); ns.start(); nodes.push(ns);
    if (mi === 2) { const hum = C.createOscillator(); hum.frequency.value = 50; const hg = C.createGain(); hg.gain.value = 0.04; hum.connect(hg); hg.connect(g); hum.start(); nodes.push(hum); }
    this.amb = { g, nodes }; this.seq = { step: 0, next: C.currentTime + 0.2, mi };
  }
  // ---- BGM：BPM 155 热血吉他（失真强力和弦 + 奔马节奏 + 贝斯 + 鼓 + 主音吉他）----
  buildRig() {
    const C = this.ctx; const mk = (type, f, q) => { const b = C.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; };
    const shaperOf = (k) => { const sh = C.createWaveShaper(); const N = 2048, cv = new Float32Array(N); for (let i = 0; i < N; i++) { const x = i / N * 2 - 1; cv[i] = (1 + k) * x / (1 + k * Math.abs(x)); } sh.curve = cv; sh.oversample = '4x'; return sh; };
    // 节奏吉他
    const drive = C.createGain(); drive.gain.value = 5; const sh = shaperOf(30); const hp = mk('highpass', 100); const mid = mk('peaking', 950, 0.9); mid.gain.value = 4; const lp = mk('lowpass', 4300, 0.7); const out = C.createGain(); out.gain.value = 0.11;
    drive.connect(sh); sh.connect(hp); hp.connect(mid); mid.connect(lp); lp.connect(out); out.connect(this.musicG);
    const mute = mk('lowpass', 620, 1.4); mute.connect(drive);
    // 主音吉他（更亮 + 回声）
    const ld = C.createGain(); ld.gain.value = 6; const sh2 = shaperOf(45); const lhp = mk('highpass', 250); const llp = mk('lowpass', 5200, 0.8); const lout = C.createGain(); lout.gain.value = 0.075;
    ld.connect(sh2); sh2.connect(lhp); lhp.connect(llp); llp.connect(lout); lout.connect(this.musicG);
    const dl = C.createDelay(1); dl.delayTime.value = 60 / 155 * 0.75; const fb = C.createGain(); fb.gain.value = 0.3; const wet = C.createGain(); wet.gain.value = 0.32; lout.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(this.musicG);
    const drumG = C.createGain(); drumG.gain.value = 0.55; drumG.connect(this.musicG); const bassG = C.createGain(); bassG.gain.value = 0.9; bassG.connect(this.musicG);
    this.rig = { drive, mute, lead: ld, drumG, bassG };
  }
  mf(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  chord(t, root, dur, muted, vol = 0.12) {
    const C = this.ctx, dest = muted ? this.rig.mute : this.rig.drive;
    for (const iv of muted ? [0, 7] : [0, 7, 12]) for (const det of [-8, 7]) {
      const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.value = this.mf(root + iv); o.detune.value = det;
      const g = C.createGain(), v = vol * (iv === 12 ? 0.55 : 1); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(v * 0.45, t + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.03);
    }
  }
  leadNote(t, m, dur) {
    const C = this.ctx, f = this.mf(m); const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 0.94, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.035);
    const lfo = C.createOscillator(); lfo.frequency.value = 6.2; const lg = C.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.014, t + Math.min(dur, 0.6)); lfo.connect(lg); lg.connect(o.frequency);
    const g = C.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.1, t + 0.01); g.gain.setValueAtTime(0.085, t + dur * 0.85); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.06);
    o.connect(g); g.connect(this.rig.lead); o.start(t); lfo.start(t); o.stop(t + dur + 0.1); lfo.stop(t + dur + 0.1);
  }
  kick(t) { const C = this.ctx; const o = C.createOscillator(); o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.11); const g = C.createGain(); g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2); o.connect(g); g.connect(this.rig.drumG); o.start(t); o.stop(t + 0.22); this.noise(t, 0.015, 3500, 0.12, this.rig.drumG); }
  snare(t, v = 1) { this.noise(t, 0.17, 1900, 0.42 * v, this.rig.drumG, 'bandpass'); this.tone(185, t, 0.09, 'triangle', 0.22 * v, this.rig.drumG); this.noise(t, 0.09, 7000, 0.14 * v, this.rig.drumG, 'highpass'); }
  hat(t, open) { this.noise(t, open ? 0.2 : 0.035, 9000, open ? 0.12 : 0.08, this.rig.drumG, 'highpass'); }
  crash(t) { this.noise(t, 1.4, 6000, 0.2, this.rig.drumG, 'highpass', 3000); }
  tick() {
    if (!this.ctx || !this.seq || this.mapIdx < 0) return; const C = this.ctx; if (!this.rig) this.buildRig();
    const st = 60 / 155 / 4, key = [40, 38, 41, 43][this.seq.mi] || 40;
    const progA = [[0, 0], [0, 0], [-4, -2], [-5, -5]], progB = [[0, 0], [3, 3], [-2, -2], [5, 7]];
    const patA = 'A.mmm.mmA.mmmAmA';
    const LEAD = [[[0, 76, 4], [4, 74, 2], [6, 76, 2], [8, 79, 6], [14, 76, 2]], [[0, 74, 4], [4, 71, 4], [8, 74, 2], [10, 71, 2], [12, 69, 4]], [[0, 71, 6], [6, 74, 2], [8, 76, 4], [12, 79, 2], [14, 81, 2]], [[0, 83, 8], [8, 79, 4], [12, 76, 4]],
                  [[0, 76, 2], [2, 79, 2], [4, 81, 4], [8, 79, 2], [10, 76, 2], [12, 74, 4]], [[0, 76, 6], [6, 79, 2], [8, 81, 2], [10, 83, 2], [12, 86, 4]], [[0, 83, 4], [4, 81, 4], [8, 79, 4], [12, 76, 4]], [[0, 76, 12], [12, 71, 2], [14, 74, 2]]];
    while (this.seq.next < C.currentTime + 0.3) {
      const s = this.seq.step++, t = this.seq.next; this.seq.next += st;
      const bar = (s >> 4) % 16, pos = s % 16, B = bar >= 8, bi = bar % 4;
      const ch = (B ? progB : progA)[bi][pos < 8 ? 0 : 1], root = key + ch;
      const X = !!this.intense; if (pos === 0 && (bar === 0 || bar === 8 || (X && bar % 4 === 0))) this.crash(t);
      if (!B) {
        const c = patA[pos]; if (c === 'A') this.chord(t, root, st * 2.6, false, 0.12); else if (c === 'm') this.chord(t, root, st * 0.85, true, 0.15);
        if (X ? pos % 2 === 0 || pos % 4 === 3 : [0, 3, 6, 8, 11, 14].includes(pos)) this.kick(t);
      } else {
        if (pos === 0 || pos === 6 || pos === 10) this.chord(t, root, st * (pos === 10 ? 6 : 5.5), false, 0.085); else if (pos % 2 === 0) this.chord(t, root, st * 0.7, true, 0.07);
        if (X ? pos % 2 === 0 : (pos === 0 || pos === 8 || pos === 10)) this.kick(t);
        const ph = LEAD[bar - 8]; for (const [p, m, d] of ph) if (p === pos) this.leadNote(t, m + (key - 40), d * st);
      }
      if (pos === 4 || pos === 12) this.snare(t);
      if (bar === 15 && pos >= 12) this.snare(t, 0.5 + (pos - 12) * 0.15);
      if (pos % 2 === 0 || X) this.hat(t, pos === 14);
      if (pos % 2 === 0) this.tone(this.mf(root - 12), t, st * 1.7, 'sawtooth', 0.11, this.rig.bassG, 420);
    }
  }  tone(f, t, dur, type = 'sine', vol = 0.2, dest, lp, f2) {
    const C = this.ctx; const o = C.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = C.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let n = o; if (lp) { const fl = C.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); n = fl; }
    n.connect(g); g.connect(dest || this.sfxG); o.start(t); o.stop(t + dur + 0.05);
  }
  noise(t, dur, freq, vol, dest, type = 'bandpass', f2) {
    const C = this.ctx; const s = C.createBufferSource(); s.buffer = this.noiseBuf; const f = C.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + dur); f.Q.value = 1.2;
    const g = C.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(dest || this.sfxG); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  play(name) {
    if (!this.ctx || this.muted) return; const C = this.ctx, t = C.currentTime + 0.005;
    const minGap = { shot: 0.05, hit: 0.04, kill: 0.04, melee: 0.07, beam: 0.08, boom: 0.06, eshot: 0.1, nodehit: 0.1 }[name] || 0.03;
    if (this.last[name] && t - this.last[name] < minGap) return; this.last[name] = t;
    const T = this.tone.bind(this), N = this.noise.bind(this);
    switch (name) {
      case 'click': T(1200, t, 0.05, 'square', 0.05, null, 3000); break;
      case 'hover': T(1800, t, 0.03, 'sine', 0.025); break;
      case 'place': T(300, t, 0.12, 'square', 0.08, null, 1200, 600); T(900, t + 0.06, 0.1, 'sine', 0.08); N(t, 0.15, 2000, 0.08); break;
      case 'upgrade': [523, 659, 784, 1046].forEach((f, i) => T(f, t + i * 0.06, 0.18, 'triangle', 0.09)); break;
      case 'sell': T(700, t, 0.15, 'triangle', 0.08, null, 0, 300); break;
      case 'deny': T(160, t, 0.18, 'square', 0.08, null, 900); T(150, t + 0.12, 0.2, 'square', 0.08, null, 900); break;
      case 'shot': T(1400, t, 0.07, 'square', 0.035, null, 4000, 500); break;
      case 'beam': T(220, t, 0.25, 'sawtooth', 0.06, null, 3000, 1800); N(t, 0.2, 4000, 0.05); break;
      case 'lob': T(500, t, 0.18, 'sine', 0.06, null, 0, 900); break;
      case 'boom': N(t, 0.35, 900, 0.25, null, 'lowpass', 120); T(90, t, 0.3, 'sine', 0.15, null, 0, 40); break;
      case 'fw': N(t, 0.08, 3000, 0.08); T(600, t, 0.06, 'square', 0.03); break;
      case 'hit': N(t, 0.05, 3800, 0.1); T(1100, t, 0.045, 'square', 0.035, null, 0, 260); break;
      case 'hurt': N(t, 0.08, 900, 0.12); T(240, t, 0.07, 'sawtooth', 0.05, null, 1200, 120); break;
      case 'melee': N(t, 0.08, 1500, 0.09); T(200, t, 0.06, 'sawtooth', 0.04, null, 900); break;
      case 'nodehit': N(t, 0.25, 400, 0.22, null, 'lowpass', 80); T(70, t, 0.25, 'square', 0.08, null, 400); break;
      case 'kill': T(900, t, 0.09, 'square', 0.04, null, 3000, 200); N(t, 0.08, 3000, 0.05); break;
      case 'leak': T(440, t, 0.4, 'sawtooth', 0.09, null, 1500, 110); T(466, t, 0.4, 'sawtooth', 0.06, null, 1500, 116); break;
      case 'isolate': T(200, t, 0.25, 'square', 0.08, null, 1200, 90); N(t, 0.25, 800, 0.1); T(1200, t + 0.1, 0.1, 'sine', 0.06); break;
      case 'bypass': [880, 660, 440].forEach((f, i) => T(f, t + i * 0.07, 0.15, 'triangle', 0.08)); break;
      case 'reroute': T(600, t, 0.3, 'sine', 0.07, null, 0, 1200); T(900, t + 0.1, 0.3, 'sine', 0.05, null, 0, 1600); break;
      case 'wave': [392, 523, 392, 523].forEach((f, i) => T(f, t + i * 0.13, 0.12, 'square', 0.06, null, 2000)); break;
      case 'alarm': for (let i = 0; i < 3; i++) { T(880, t + i * 0.32, 0.15, 'square', 0.06, null, 2500); T(660, t + i * 0.32 + 0.16, 0.15, 'square', 0.06, null, 2500); } break;
      case 'boss': T(55, t, 1.6, 'sawtooth', 0.2, null, 400, 40); T(82, t, 1.6, 'sawtooth', 0.12, null, 300, 60); N(t, 1.2, 300, 0.15, null, 'lowpass', 60); break;
      case 'phase': T(110, t, 0.8, 'sawtooth', 0.15, null, 1200, 440); N(t, 0.6, 1500, 0.12, null, 'bandpass', 300); break;
      case 'warn': T(1000, t, 0.1, 'square', 0.06); T(1000, t + 0.18, 0.1, 'square', 0.06); break;
      case 'encrypt': T(300, t, 0.2, 'square', 0.05, null, 1500, 150); T(1500, t, 0.05, 'sine', 0.05); break;
      case 'eshot': T(500, t, 0.18, 'sawtooth', 0.04, null, 1800, 200); break;
      case 'heal': [660, 880, 1100].forEach((f, i) => T(f, t + i * 0.05, 0.3, 'sine', 0.05)); break;
      case 'skill': [440, 660, 990, 1320].forEach((f, i) => T(f, t + i * 0.05, 0.4, 'triangle', 0.08)); N(t, 0.5, 3000, 0.06, null, 'highpass'); break;
      case 'trap': T(300, t, 0.4, 'triangle', 0.1, null, 0, 900); N(t, 0.3, 1200, 0.08); break;
      case 'item': T(700, t, 0.15, 'sine', 0.08, null, 0, 1400); N(t, 0.2, 2500, 0.05); break;
      case 'payload': N(t, 0.4, 1200, 0.2, null, 'lowpass', 100); T(150, t, 0.3, 'square', 0.08, null, 600, 50); break;
      case 'replicate': T(1300, t, 0.06, 'sine', 0.04); T(1600, t + 0.05, 0.06, 'sine', 0.04); break;
      case 'reveal': T(800, t, 0.15, 'sine', 0.06, null, 0, 1600); break;
      case 'shield': T(1000, t, 0.25, 'sine', 0.05, null, 0, 600); break;
      case 'destroyed': N(t, 0.6, 600, 0.3, null, 'lowpass', 60); T(120, t, 0.5, 'sawtooth', 0.12, null, 600, 30); break;
      case 'clear': [523, 659, 784].forEach((f, i) => T(f, t + i * 0.1, 0.3, 'triangle', 0.08)); break;
      case 'win': [523, 659, 784, 1046, 1318].forEach((f, i) => T(f, t + i * 0.12, 0.5, 'triangle', 0.1)); break;
      case 'lose': [392, 349, 311, 262].forEach((f, i) => T(f, t + i * 0.2, 0.5, 'sawtooth', 0.08, null, 1200)); break;
      case 'surge': N(t, 0.9, 500, 0.35, null, 'lowpass', 50); T(60, t, 0.8, 'sawtooth', 0.2, null, 300, 30); break;
      case 'hole': T(200, t, 1.0, 'sine', 0.12, null, 0, 50); N(t, 1.0, 800, 0.1, null, 'bandpass', 100); break;
    }
  }
}
