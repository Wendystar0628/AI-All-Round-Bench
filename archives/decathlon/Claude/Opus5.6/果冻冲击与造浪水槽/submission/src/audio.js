// 合成音效：全部由模拟事件驱动（撞击冲量、断裂面数、入水速度、白水量……），不使用采样文件
export class Sound {
  constructor() { this.on = true; this.ctx = null; this.rate = 1; this.log = []; }
  // 浏览器要求用户操作后才能发声
  unlock() { if (!this.ctx) this.attach(new AudioContext()); if (this.ctx.state === 'suspended') this.ctx.resume(); }
  attach(ctx) {
    this.ctx = ctx; const c = ctx;
    this.master = c.createGain(); this.master.gain.value = this.on ? 0.85 : 0;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.18;
    this.master.connect(comp); comp.connect(c.destination); this.out = comp;
    // 小房间混响
    const n = Math.floor(c.sampleRate * 0.9), ir = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2) * (i < 200 ? i / 200 : 1); }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.16; this.rev.connect(rg); rg.connect(this.master);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = nb;
    this._bed();
  }
  setOn(v) { this.on = v; if (this.ctx) this.master.gain.setTargetAtTime(v ? 0.85 : 0, this.ctx.currentTime, 0.03); }
  get ready() { return this.ctx && (this.ctx.state === 'running' || this.ctx.state === undefined || this.ctx instanceof OfflineAudioContext); }
  _t() { return this.ctx.currentTime + 0.004; }
  _pitch() { return Math.pow(Math.max(0.08, this.rate), 0.22); }                // 慢放时略微降调、拉长
  _bus(gain, pan = 0) { const g = this.ctx.createGain(); g.gain.value = gain; const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, pan)); g.connect(p); p.connect(this.master); p.connect(this.rev); return g; }
  _noise(t, dur, type, f0, f1, q, gain, out, att = 0.002) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  _tone(t, dur, f0, f1, gain, out, type = 'sine', att = 0.002) {
    const c = this.ctx, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05); return o;
  }
  _note(k) { this.log.push(k); if (this.log.length > 60) this.log.shift(); }

  // 球砸进果冻：低沉的「噗」+ 湿软的拍击
  jellyHit(speed, mass, soft, pan) {
    if (!this.ready) return; this._note('jellyHit'); const a = Math.min(1, speed * Math.sqrt(mass) / 9), p = this._pitch() * (0.8 + 0.5 * (1 - soft)), t = this._t(), b = this._bus(0.9 * a + 0.08, pan), L = 1 / this._pitch();
    this._tone(t, 0.32 * L, 150 * p, 46 * p, 0.95, b); this._tone(t, 0.16 * L, 260 * p, 95 * p, 0.35, b, 'triangle');
    this._noise(t, 0.13 * L, 'lowpass', 1500 * p, 240 * p, 0.8, 0.55, b); this._noise(t + 0.012, 0.20 * L, 'bandpass', 520 * p, 180 * p, 3.0, 0.30, b, 0.02);
  }
  // 回弹：上滑的「嘣—」与球离开时的吸啵声
  jellyBounce(speed, soft, pan) {
    if (!this.ready) return; this._note('bounce'); const a = Math.min(1, speed / 2.6), p = this._pitch(), t = this._t(), b = this._bus(0.45 * a + 0.05, pan), f = (74 + 90 * (1 - soft)) * p;
    const o = this._tone(t, 0.62, f, f * 1.25, 0.8, b, 'triangle', 0.03); const l = this.ctx.createOscillator(), lg = this.ctx.createGain(); l.frequency.value = 8.5 * p + 4 * (1 - soft); lg.gain.value = f * 0.10; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + 0.7);
    this._noise(t, 0.09, 'bandpass', 420 * p, 1500 * p, 5, 0.35, b, 0.03); this._tone(t + 0.05, 0.06, 380 * p, 820 * p, 0.22, b);
  }
  // 开裂：一串湿润的撕裂颗粒
  crack(n, pan) {
    if (!this.ready) return; this._note('crack'); const a = Math.min(1, Math.log2(1 + n) / 10), p = this._pitch(), t = this._t(), b = this._bus(0.22 + 0.6 * a, pan), m = 3 + Math.round(a * 12);
    for (let i = 0; i < m; i++) { const d = Math.random() * 0.13 / p, f = (650 + Math.random() * 2300) * p; this._noise(t + d, 0.018 + Math.random() * 0.03, 'bandpass', f, f * 0.55, 4, 0.55 * Math.random() + 0.15, b, 0.001); }
    this._noise(t, 0.16 / p, 'lowpass', 900 * p, 260 * p, 1, 0.35 * a, b); this._tone(t, 0.09 / p, 210 * p, 110 * p, 0.3 * a, b, 'triangle');
  }
  // 刚球撞石台 / 互撞：非谐模态
  clack(speed, r, stone, pan, both = false) {
    if (!this.ready) return; this._note(both ? 'ballBall' : 'table'); const a = Math.min(1, Math.pow(speed / 3.2, 0.8)), p = this._pitch() * Math.pow(0.055 / r, 0.8), t = this._t(), b = this._bus(0.55 * a + 0.02, pan);
    const modes = stone ? [[720, 0.05, 0.6], [1430, 0.035, 0.4], [2650, 0.02, 0.25]] : both ? [[2480, 0.28, 0.4], [4170, 0.20, 0.26], [6550, 0.12, 0.16]] : [[1260, 0.14, 0.42], [2710, 0.20, 0.30], [4480, 0.13, 0.17]];
    for (const [f, d, g] of modes) this._tone(t, d / this._pitch(), f * p, f * p * 0.995, g, b);
    if (!both) this._tone(t, 0.11, 170 * p, 80 * p, 0.7, b); this._noise(t, 0.022, 'highpass', 2500, 1800, 0.7, 0.4, b, 0.001);
  }
  // 小球碰撞（树脂球）
  tick(speed, pan) { if (!this.ready) return; this._note('tick'); const a = Math.min(1, speed / 2.2), t = this._t(), b = this._bus(0.18 * a + 0.02, pan), p = this._pitch() * (0.9 + Math.random() * 0.25); this._tone(t, 0.045, 1080 * p, 980 * p, 0.7, b); this._tone(t, 0.03, 2350 * p, 2200 * p, 0.3, b); }
  // 入水：拍击 + 空腔闭合的气泡声（越重越快越低沉）
  splash(speed, rho, pan) {
    if (!this.ready) return; this._note('splash'); const a = Math.min(1, speed / 4.2) * Math.min(1.2, 0.55 + 0.28 * rho), p = this._pitch(), t = this._t(), b = this._bus(0.5 * a, pan), L = 1 / p;
    this._noise(t, 0.10 * L, 'bandpass', 1900 * p, 700 * p, 0.7, 0.55, b); this._noise(t + 0.03, 0.42 * L, 'lowpass', 2600 * p, 420 * p, 0.6, 0.32, b, 0.05);
    const f = (rho > 1.4 ? 210 : 340) * p * (0.85 + Math.random() * 0.4); this._tone(t + 0.07 * L, 0.13 * L, f, f * 2.2, 0.55 * Math.min(1, 0.4 + 0.3 * rho), b, 'sine', 0.012);
    for (let i = 0; i < 3; i++) { const g = (600 + Math.random() * 1100) * p; this._tone(t + (0.14 + Math.random() * 0.25) * L, 0.05 * L, g, g * 1.5, 0.14, b, 'sine', 0.008); }
  }
  // 破浪拍壁
  slam(a, pan) { if (!this.ready) return; this._note('slam'); const p = this._pitch(), t = this._t(), b = this._bus(0.5 * Math.min(1, a), pan); this._tone(t, 0.4 / p, 105 * p, 42 * p, 0.7, b); this._noise(t, 0.8 / p, 'lowpass', 3200 * p, 320 * p, 0.6, 0.6, b, 0.02); }

  // 持续声：水流 / 白水 / 造浪机 / 果冻晃动
  _bed() {
    const c = this.ctx, mk = (type, f, q) => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(b); b.connect(g); g.connect(this.master); s.start(0, Math.random()); return { g: g.gain, f: b.frequency }; };
    this.flow = mk('lowpass', 420, 0.5); this.foam = mk('bandpass', 2600, 0.45);
    const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = 58; o2.frequency.value = 117; lp.type = 'lowpass'; lp.frequency.value = 260; g.gain.value = 0; o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(this.master); o.start(); o2.start(); this.motor = { g: g.gain, f: o.frequency, f2: o2.frequency };
    const w = c.createOscillator(), wg = c.createGain(); w.type = 'sine'; w.frequency.value = 60; wg.gain.value = 0; w.connect(wg); wg.connect(this.master); w.start(); this.wob = { g: wg.gain, f: w.frequency };
  }
  water({ flow = 0, foam = 0, motor = 0 }) {
    if (!this.ready) return; const t = this.ctx.currentTime, p = this._pitch();
    this.flow.g.setTargetAtTime(Math.min(0.30, flow * 0.20), t, 0.12); this.flow.f.setTargetAtTime((260 + 520 * Math.min(1, flow)) * p, t, 0.15);
    this.foam.g.setTargetAtTime(Math.min(0.22, foam * 0.20), t, 0.10); this.foam.f.setTargetAtTime((1500 + 1700 * Math.min(1, foam)) * p, t, 0.2);
    this.motor.g.setTargetAtTime(Math.min(0.075, motor * 0.055), t, 0.06); this.motor.f.setTargetAtTime((46 + 34 * Math.min(1.4, motor)) * p, t, 0.08); this.motor.f2.setTargetAtTime((92 + 70 * Math.min(1.4, motor)) * p, t, 0.08);
  }
  wobble(level, freq) { if (!this.ready) return; const t = this.ctx.currentTime; this.wob.g.setTargetAtTime(Math.min(0.20, level), t, 0.03); this.wob.f.setTargetAtTime(Math.max(30, freq * this._pitch()), t, 0.03); }
  quiet() { if (!this.ctx) return; this.water({}); this.wobble(0, 60); }
}

// 由回读数据判断事件（上升沿）并触发声音
export class SoundDirector {
  constructor(sound) { this.s = sound; this.reset(); }
  reset() { this.jb = []; this.tb = []; this.broken = 0; this.foam = 0; this.level = null; this.lastSlam = 0; this.lastCrack = 0; }
  jelly(d, stage, now) {
    const S = this.s; let vis = 0;
    for (let i = 0; i < 8; i++) {
      const o = i * 24, b = d.ball, on = b[o + 11] > 0.5, st = (this.jb[i] ??= { c: 0, x: 0, y: 0, vy: 0, air: true, t: 0 }); if (!on) { st.c = 0; st.air = true; continue; }
      const pan = b[o] * 1.4, m = b[o + 7], r = b[o + 3], vy = b[o + 5], c = b[o + 19], stone = b[o + 20] > 0.5;
      const soft = this._soft(stage, b[o]);
      if (c > 1.2 && st.air) { S.jellyHit(Math.max(0.2, Math.hypot(st.vx ?? 0, st.vy)), m, soft, pan); st.air = false; st.t = now; }
      if (c < 0.25 && !st.air) { if (vy > 0.35) S.jellyBounce(vy, soft, pan); st.air = true; }
      const tx = b[o + 16], ty = b[o + 17]; if (tx > st.x * 1.25 + 0.12) S.clack(tx, r, stone, pan); if (ty > st.y * 1.25 + 0.10) S.clack(ty, r, stone, pan, true); st.x = tx; st.y = ty; st.vy = vy; st.vx = b[o + 4]; vis++;
    }
    const br = d.cnt[1]; if (br > this.broken + 12 && now - this.lastCrack > 0.07) { S.crack(br - this.broken, 0); this.broken = br; this.lastCrack = now; }
    // 晃动低音：随各果冻动能起伏
    let e = 0, f = 60; for (let k = 0; k < 4; k++) { const w = d.stat[k * 16 + 3]; if (w > 0) { const ke = d.stat[k * 16 + 10] / 5000 / (w / 20000), vv = d.stat[k * 16 + 11] / 5000 / (w / 20000); if (ke > e) { e = ke; f = 58 + 60 * Math.max(-0.5, Math.min(1, vv * 1.5)); } } }
    S.wobble(Math.sqrt(e) * 0.22, f); return vis;
  }
  _soft(stage, x) { let best = 9, mu = 6000; for (const l of stage.layout) { const d = Math.abs(l.x - x); if (d < best) { best = d; mu = l.mu; } } return Math.max(0, Math.min(1, 1 - (mu - 2000) / 16000)); }
  tank(d, stage, now) {
    const S = this.s, b = d.ball; let n = 0;
    for (let i = 0; i < 48; i++) {
      const o = i * 20; if (b[o + 11] < 0.5) { this.tb[i] = null; continue; } const st = (this.tb[i] ??= { z: 0, w: 0 }), z = b[o + 18], w = b[o + 19], pan = (b[o] / 4.2 - 0.5) * 1.5;
      if (z > st.z * 1.3 + 0.35 && n < 5) { S.splash(z, b[o + 7], pan); n++; } if (w > st.w * 1.3 + 0.35 && n < 7) { S.tick(w, pan); n++; } st.z = z; st.w = w;
    }
    const s = d.stats, foam = s[4], motor = Math.abs(s[3]), top = s[1], rise = foam - this.foam; this.foam = foam;
    if (rise > 5200 && now - this.lastSlam > 0.55 && stage.wave.on) { S.slam(Math.min(1, rise / 16000), 0.35); this.lastSlam = now; }
    S.water({ flow: Math.max(0, (top - 0.60) * 2.6) + foam / 420000, foam: foam / 210000, motor });
  }
}
