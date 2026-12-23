// Sound synthesis primitives and the effect library. Every sound is built from
// oscillators and noise at play time; nothing is sampled or downloaded.
// `v` is a voice context: { ctx, out, send, noise } and `t` the start time.

export function makeNoise(ctx, seconds = 2) {
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buf.getChannelData(0);
  let s = 0x2545f491;
  for (let i = 0; i < data.length; i++) {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    data[i] = ((s >>> 0) / 2147483648) - 1;
  }
  return buf;
}

export function makeImpulse(ctx, seconds = 1.8, decay = 3.2) {
  const len = Math.ceil(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  const noise = makeNoise(ctx, seconds * 2).getChannelData(0);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = noise[(i + ch * len) % noise.length] * Math.pow(1 - i / len, decay);
  }
  return buf;
}

function envelope(v, t, gain, attack, dur, send = 0) {
  const g = v.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + Math.max(0.002, attack));
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.01, dur));
  g.connect(v.out);
  if (send && v.send) {
    const s = v.ctx.createGain();
    s.gain.value = send;
    g.connect(s);
    s.connect(v.send);
  }
  return g;
}

function sweep(param, t, from, to, dur) {
  param.setValueAtTime(Math.max(1, from), t);
  if (to && to !== from) param.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
}

/** One oscillator with a pitch sweep and a percussive envelope. */
export function tone(v, t, { type = 'sine', f = 440, to, dur = 0.2, gain = 0.3, attack = 0.005, send = 0, detune = 0, lp, hp }) {
  const o = v.ctx.createOscillator();
  o.type = type;
  o.detune.value = detune;
  sweep(o.frequency, t, f, to, dur);
  let node = o;
  if (lp || hp) {
    const flt = v.ctx.createBiquadFilter();
    flt.type = lp ? 'lowpass' : 'highpass';
    flt.frequency.value = lp || hp;
    node.connect(flt);
    node = flt;
  }
  node.connect(envelope(v, t, gain, attack, dur, send));
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** Filtered noise burst. */
export function hiss(v, t, { type = 'bandpass', f = 1000, to, q = 1, dur = 0.2, gain = 0.3, attack = 0.003, send = 0 }) {
  const src = v.ctx.createBufferSource();
  src.buffer = v.noise;
  src.loop = true;
  const flt = v.ctx.createBiquadFilter();
  flt.type = type;
  flt.Q.value = q;
  sweep(flt.frequency, t, f, to, dur);
  src.connect(flt);
  flt.connect(envelope(v, t, gain, attack, dur, send));
  src.start(t, ((t * 7.31) % 1.5));
  src.stop(t + dur + 0.05);
}

/** Two-operator FM: metallic hits, bells, digital chirps. */
export function fm(v, t, { f = 440, to, ratio = 1.41, index = 200, dur = 0.3, gain = 0.25, attack = 0.002, send = 0, type = 'sine' }) {
  const car = v.ctx.createOscillator(), mod = v.ctx.createOscillator(), depth = v.ctx.createGain();
  car.type = type;
  sweep(car.frequency, t, f, to, dur);
  sweep(mod.frequency, t, f * ratio, to ? to * ratio : 0, dur);
  depth.gain.setValueAtTime(index, t);
  depth.gain.exponentialRampToValueAtTime(1, t + dur);
  mod.connect(depth);
  depth.connect(car.frequency);
  car.connect(envelope(v, t, gain, attack, dur, send));
  car.start(t); mod.start(t);
  car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
}

const notes = (v, t, freqs, step, opts) => freqs.forEach((f, i) => tone(v, t + i * step, { ...opts, f }));

// ------------------------------------------------------------ effect library
export const SFX = {
  // deploying: a shared latch plus a signature per device
  place_firewall(v, t) { fm(v, t, { f: 190, ratio: 2.76, index: 420, dur: 0.35, gain: 0.3, send: 0.2 }); hiss(v, t, { f: 900, to: 200, dur: 0.22, gain: 0.3 }); tone(v, t + 0.05, { f: 130, to: 55, dur: 0.3, gain: 0.45 }); },
  place_honeypot(v, t) { notes(v, t, [784, 988, 1175, 1568], 0.055, { type: 'triangle', dur: 0.32, gain: 0.17, send: 0.4 }); tone(v, t, { f: 200, to: 90, dur: 0.18, gain: 0.3 }); },
  place_gate(v, t) { tone(v, t, { f: 120, to: 36, dur: 0.6, gain: 0.6, send: 0.2 }); hiss(v, t, { type: 'lowpass', f: 2400, to: 140, dur: 0.5, gain: 0.45 }); fm(v, t + 0.28, { f: 92, ratio: 1.5, index: 160, dur: 0.3, gain: 0.3 }); },
  place_interceptor(v, t) { tone(v, t, { type: 'sawtooth', f: 160, to: 720, dur: 0.24, gain: 0.16, lp: 2200 }); tone(v, t + 0.24, { type: 'square', f: 1320, dur: 0.05, gain: 0.12 }); hiss(v, t + 0.22, { f: 3200, q: 4, dur: 0.08, gain: 0.2 }); },
  place_sandbox(v, t) { notes(v, t, [330, 494, 659], 0.01, { dur: 0.8, gain: 0.16, attack: 0.12, send: 0.5 }); hiss(v, t, { f: 5200, q: 9, dur: 0.5, gain: 0.1, attack: 0.1 }); },
  place_repair(v, t) { notes(v, t, [523, 659, 784], 0.09, { type: 'sine', dur: 0.3, gain: 0.2, send: 0.35 }); hiss(v, t, { f: 2400, to: 4800, q: 2, dur: 0.25, gain: 0.08 }); },
  upgrade(v, t) { notes(v, t, [392, 523, 659, 784, 1047], 0.06, { type: 'triangle', dur: 0.34, gain: 0.18, send: 0.45 }); hiss(v, t + 0.1, { type: 'highpass', f: 6000, dur: 0.55, gain: 0.08, attack: 0.15 }); },
  remove(v, t) { tone(v, t, { type: 'square', f: 520, to: 180, dur: 0.2, gain: 0.13, lp: 1800 }); hiss(v, t, { f: 1800, to: 400, dur: 0.25, gain: 0.2 }); },
  towerDestroyed(v, t) { hiss(v, t, { type: 'lowpass', f: 4200, to: 90, dur: 0.9, gain: 0.7, send: 0.3 }); tone(v, t, { f: 150, to: 30, dur: 0.8, gain: 0.55 }); fm(v, t + 0.12, { f: 340, to: 80, ratio: 1.34, index: 500, dur: 0.45, gain: 0.18 }); },
  towerHit(v, t) { hiss(v, t, { f: 620, q: 3, dur: 0.07, gain: 0.2 }); tone(v, t, { type: 'square', f: 180, to: 90, dur: 0.06, gain: 0.08 }); },

  // weapons
  shot_interceptor(v, t) { tone(v, t, { type: 'square', f: 1150, to: 240, dur: 0.1, gain: 0.1, lp: 3200 }); hiss(v, t, { type: 'highpass', f: 3000, dur: 0.05, gain: 0.12 }); },
  shot_pierce(v, t) { tone(v, t, { type: 'sawtooth', f: 260, to: 2400, dur: 0.09, gain: 0.1, lp: 4000 }); hiss(v, t + 0.08, { type: 'highpass', f: 1800, to: 700, dur: 0.22, gain: 0.3, send: 0.3 }); tone(v, t + 0.08, { f: 180, to: 60, dur: 0.2, gain: 0.25 }); },
  shot_suppress(v, t) { tone(v, t, { type: 'triangle', f: 1500, to: 900, dur: 0.04, gain: 0.09 }); hiss(v, t, { f: 2600, q: 6, dur: 0.035, gain: 0.1 }); },
  shot_firewall(v, t) { fm(v, t, { f: 310, ratio: 3.17, index: 380, dur: 0.14, gain: 0.14 }); hiss(v, t, { f: 1500, q: 2, dur: 0.09, gain: 0.14 }); },
  shot_honeypot(v, t) { tone(v, t, { type: 'sawtooth', f: 420, to: 390, dur: 0.11, gain: 0.11, lp: 1400 }); },
  pulse(v, t) { tone(v, t, { f: 210, to: 48, dur: 0.42, gain: 0.32, send: 0.3 }); hiss(v, t, { f: 300, to: 2600, q: 5, dur: 0.34, gain: 0.14, attack: 0.04 }); },
  heal(v, t) { tone(v, t, { f: 880, to: 1320, dur: 0.22, gain: 0.04, attack: 0.05, send: 0.4 }); },

  // skills and items
  skill_trap(v, t) { fm(v, t, { f: 620, to: 140, ratio: 0.51, index: 700, dur: 0.4, gain: 0.22, send: 0.2 }); hiss(v, t, { f: 2200, to: 500, q: 3, dur: 0.3, gain: 0.25 }); },
  skill_failover(v, t) { notes(v, t, [262, 392, 523, 659, 988], 0.045, { type: 'triangle', dur: 0.9, gain: 0.15, attack: 0.03, send: 0.55 }); hiss(v, t, { type: 'highpass', f: 900, to: 7000, dur: 0.7, gain: 0.14, attack: 0.25 }); tone(v, t, { f: 65, to: 130, dur: 0.6, gain: 0.3 }); },
  item_isolator(v, t) { fm(v, t, { f: 1400, to: 220, ratio: 1.99, index: 900, dur: 0.22, gain: 0.2 }); tone(v, t + 0.14, { f: 140, to: 60, dur: 0.3, gain: 0.4 }); },
  item_downgrade(v, t) { [1320, 990, 740, 554, 415, 311].forEach((f, i) => tone(v, t + i * 0.055, { type: 'square', f, dur: 0.07, gain: 0.09, lp: 2600 })); hiss(v, t, { f: 3000, to: 300, q: 2, dur: 0.6, gain: 0.16 }); },
  item_backup(v, t) { tone(v, t, { type: 'sine', f: 330, to: 990, dur: 0.5, gain: 0.2, attack: 0.1, send: 0.4 }); notes(v, t + 0.25, [784, 1175], 0.1, { type: 'triangle', dur: 0.35, gain: 0.14, send: 0.4 }); },

  // network topology
  isolate(v, t) { hiss(v, t, { type: 'lowpass', f: 3200, to: 180, dur: 0.45, gain: 0.45 }); tone(v, t + 0.12, { f: 105, to: 38, dur: 0.55, gain: 0.55, send: 0.25 }); fm(v, t + 0.14, { f: 520, ratio: 2.3, index: 300, dur: 0.18, gain: 0.16 }); },
  restore(v, t) { hiss(v, t, { f: 200, to: 3600, q: 3, dur: 0.5, gain: 0.3, attack: 0.3 }); notes(v, t + 0.3, [440, 660], 0.09, { type: 'triangle', dur: 0.28, gain: 0.15, send: 0.3 }); },
  reroute(v, t) { [587, 440, 740, 988].forEach((f, i) => { tone(v, t + i * 0.085, { type: 'square', f, dur: 0.09, gain: 0.1, lp: 2400, send: 0.35 }); }); hiss(v, t, { f: 600, to: 3000, q: 8, dur: 0.4, gain: 0.1 }); },
  failClosed(v, t) { [0, 0.22, 0.44].forEach((d) => { tone(v, t + d, { type: 'sawtooth', f: 620, to: 540, dur: 0.16, gain: 0.14, lp: 2000 }); }); },
  refused(v, t) { [0, 0.11].forEach((d) => tone(v, t + d, { type: 'square', f: 150, dur: 0.08, gain: 0.17, lp: 900 })); },
  cut(v, t) { hiss(v, t, { type: 'highpass', f: 1200, to: 4200, dur: 0.18, gain: 0.45 }); fm(v, t + 0.05, { f: 240, to: 45, ratio: 1.07, index: 620, dur: 0.6, gain: 0.3, send: 0.35 }); },
  mend(v, t) { notes(v, t, [392, 494, 587, 784], 0.07, { type: 'sine', dur: 0.3, gain: 0.14, send: 0.4 }); },
  downgradeEnd(v, t) { notes(v, t, [415, 622], 0.08, { type: 'square', dur: 0.1, gain: 0.07, lp: 2000 }); },
  bossWarn(v, t) { [0, 0.26, 0.52].forEach((d) => { tone(v, t + d, { type: 'sawtooth', f: 880, to: 660, dur: 0.18, gain: 0.16, lp: 2600, send: 0.3 }); tone(v, t + d, { f: 110, dur: 0.18, gain: 0.3 }); }); },

  // flow of the match
  wave(v, t) { notes(v, t, [330, 494], 0.16, { type: 'sawtooth', dur: 0.45, gain: 0.13, lp: 1900, send: 0.45 }); tone(v, t, { f: 82, dur: 0.6, gain: 0.35 }); },
  waveBoss(v, t) { [55, 58.3, 82.4, 110].forEach((f) => tone(v, t, { type: 'sawtooth', f, dur: 1.8, gain: 0.18, attack: 0.12, lp: 900, send: 0.5 })); hiss(v, t, { type: 'lowpass', f: 200, to: 1800, dur: 1.4, gain: 0.3, attack: 0.9 }); },
  bonus(v, t) { notes(v, t, [988, 1319], 0.07, { type: 'square', dur: 0.14, gain: 0.08, lp: 3000, send: 0.3 }); },
  intel(v, t) { tone(v, t, { f: 1480, dur: 0.35, gain: 0.1, send: 0.6 }); tone(v, t + 0.12, { f: 1976, dur: 0.4, gain: 0.08, send: 0.6 }); },
  newThreat(v, t) { [0, 0.14, 0.28].forEach((d, i) => tone(v, t + d, { type: 'square', f: 700 + i * 120, dur: 0.09, gain: 0.11, lp: 2600, send: 0.25 })); },
  leak(v, t) { tone(v, t, { type: 'sawtooth', f: 240, to: 70, dur: 0.55, gain: 0.35, lp: 1400, send: 0.3 }); hiss(v, t, { type: 'lowpass', f: 1600, to: 120, dur: 0.6, gain: 0.5 }); tone(v, t + 0.18, { type: 'square', f: 466, dur: 0.14, gain: 0.14, lp: 2000 }); tone(v, t + 0.36, { type: 'square', f: 370, dur: 0.2, gain: 0.14, lp: 2000 }); },

  // enemies
  spawn(v, t) { hiss(v, t, { f: 500, to: 1800, q: 3, dur: 0.22, gain: 0.2, attack: 0.05 }); },
  death_worm(v, t) { hiss(v, t, { f: 1300, to: 260, q: 4, dur: 0.14, gain: 0.22 }); tone(v, t, { f: 330, to: 90, dur: 0.12, gain: 0.14 }); },
  death_flood(v, t) { hiss(v, t, { type: 'lowpass', f: 2600, to: 100, dur: 0.6, gain: 0.55, send: 0.25 }); tone(v, t, { f: 110, to: 34, dur: 0.5, gain: 0.45 }); },
  death_trojan(v, t) { [900, 420, 1180, 260].forEach((f, i) => tone(v, t + i * 0.035, { type: 'square', f, dur: 0.04, gain: 0.1, lp: 3000 })); hiss(v, t, { f: 2400, q: 2, dur: 0.16, gain: 0.16 }); },
  death_ransom(v, t) { fm(v, t, { f: 720, to: 180, ratio: 2.41, index: 600, dur: 0.34, gain: 0.2, send: 0.2 }); hiss(v, t, { type: 'highpass', f: 2600, dur: 0.18, gain: 0.2 }); },
  death_hotspot(v, t) { fm(v, t, { f: 1500, to: 400, ratio: 0.73, index: 900, dur: 0.18, gain: 0.17 }); },
  death_packer(v, t) { hiss(v, t, { f: 3200, to: 900, q: 2, dur: 0.22, gain: 0.3 }); fm(v, t, { f: 260, ratio: 1.63, index: 330, dur: 0.25, gain: 0.22 }); },
  bossDown(v, t) { for (let i = 0; i < 6; i++) { hiss(v, t + i * 0.19, { type: 'lowpass', f: 3600, to: 80, dur: 0.7, gain: 0.45, send: 0.4 }); tone(v, t + i * 0.19, { f: 130 - i * 9, to: 28, dur: 0.6, gain: 0.35 }); } notes(v, t + 1.3, [262, 392, 523, 784], 0.12, { type: 'triangle', dur: 1.2, gain: 0.18, send: 0.6 }); },
  payload(v, t) { fm(v, t, { f: 420, to: 60, ratio: 3.7, index: 1200, dur: 0.5, gain: 0.3, send: 0.3 }); hiss(v, t, { type: 'lowpass', f: 3000, to: 150, dur: 0.45, gain: 0.45 }); },
  reveal(v, t) { tone(v, t, { f: 1760, to: 2350, dur: 0.22, gain: 0.08, send: 0.5 }); },
  turnBack(v, t) { tone(v, t, { type: 'triangle', f: 620, to: 310, dur: 0.11, gain: 0.07 }); },
  replicate(v, t) { notes(v, t, [520, 780], 0.05, { type: 'square', dur: 0.06, gain: 0.08, lp: 2400 }); },
  block(v, t) { tone(v, t, { f: 150, to: 70, dur: 0.1, gain: 0.18 }); },
  lured(v, t) { tone(v, t, { type: 'triangle', f: 1175, dur: 0.18, gain: 0.07, send: 0.4 }); },
  melee(v, t) { hiss(v, t, { f: 440, q: 1, dur: 0.07, gain: 0.3 }); tone(v, t, { f: 210, to: 110, dur: 0.06, gain: 0.1 }); },
  lockShot(v, t) { tone(v, t, { type: 'sawtooth', f: 300, to: 920, dur: 0.22, gain: 0.09, lp: 1800 }); tone(v, t + 0.18, { type: 'square', f: 180, dur: 0.05, gain: 0.1 }); },
  impact(v, t) { hiss(v, t, { f: 1100, to: 300, q: 1, dur: 0.1, gain: 0.16 }); },
  encrypt(v, t) { fm(v, t, { f: 370, ratio: 1.06, index: 260, dur: 0.45, gain: 0.18, send: 0.3 }); [0.1, 0.19].forEach((d) => hiss(v, t + d, { f: 2800, q: 8, dur: 0.04, gain: 0.3 })); },
  decrypt(v, t) { notes(v, t, [660, 880, 1320], 0.05, { type: 'sine', dur: 0.18, gain: 0.11, send: 0.4 }); },
  shieldCast(v, t) { tone(v, t, { f: 220, to: 440, dur: 0.4, gain: 0.14, attack: 0.12, send: 0.4 }); hiss(v, t, { f: 3400, q: 10, dur: 0.35, gain: 0.08, attack: 0.1 }); },
  shieldBreak(v, t) { hiss(v, t, { type: 'highpass', f: 4200, dur: 0.22, gain: 0.3, send: 0.3 }); [2100, 2630, 3170].forEach((f, i) => tone(v, t + i * 0.022, { type: 'triangle', f, to: f * 0.8, dur: 0.14, gain: 0.06 })); },
  slam(v, t) { tone(v, t, { f: 95, to: 28, dur: 0.5, gain: 0.6, send: 0.2 }); hiss(v, t, { type: 'lowpass', f: 900, to: 90, dur: 0.34, gain: 0.5 }); },
  isolatorHit(v, t) { fm(v, t, { f: 280, ratio: 3.4, index: 500, dur: 0.22, gain: 0.2 }); },
  seek(v, t) { tone(v, t, { type: 'sawtooth', f: 70, to: 110, dur: 0.45, gain: 0.2, attack: 0.1, lp: 600 }); },

  // bosses
  boss_boss_wankui(v, t) { for (let i = 0; i < 9; i++) tone(v, t + i * 0.09, { type: 'square', f: 90 + ((i * 53) % 130), dur: 0.14, gain: 0.1, lp: 900, send: 0.4 }); [65, 98].forEach((f) => tone(v, t + 0.3, { type: 'sawtooth', f, dur: 1.7, gain: 0.22, attack: 0.3, lp: 700, send: 0.5 })); },
  boss_boss_mirage(v, t) { [311, 317, 466, 471].forEach((f, i) => tone(v, t + i * 0.05, { type: 'triangle', f, to: f * 1.5, dur: 1.9, gain: 0.11, attack: 0.9, send: 0.7 })); hiss(v, t, { f: 6000, to: 800, q: 6, dur: 1.6, gain: 0.14, attack: 0.8 }); },
  boss_boss_shadow(v, t) { [41.2, 43.7, 61.7].forEach((f) => tone(v, t, { type: 'sawtooth', f, dur: 2.6, gain: 0.25, attack: 0.5, lp: 500, send: 0.5 })); fm(v, t + 0.6, { f: 880, to: 220, ratio: 1.01, index: 90, dur: 1.6, gain: 0.08, send: 0.7 }); tone(v, t + 1.2, { f: 55, to: 27, dur: 1.2, gain: 0.5 }); },
  phase(v, t) { hiss(v, t, { f: 150, to: 4800, q: 2, dur: 0.8, gain: 0.3, attack: 0.7, send: 0.3 }); tone(v, t + 0.8, { f: 90, to: 30, dur: 0.9, gain: 0.55, send: 0.3 }); [110, 116.5].forEach((f) => tone(v, t + 0.8, { type: 'sawtooth', f, dur: 1, gain: 0.14, lp: 1200 })); },
  summon(v, t) { for (let i = 0; i < 6; i++) tone(v, t + i * 0.06, { type: 'square', f: 240 + i * 70, dur: 0.07, gain: 0.08, lp: 2000, send: 0.3 }); },
  surge(v, t) { hiss(v, t, { type: 'lowpass', f: 250, to: 3400, dur: 0.3, gain: 0.55, attack: 0.18, send: 0.3 }); hiss(v, t + 0.28, { type: 'lowpass', f: 3400, to: 90, dur: 0.9, gain: 0.6, send: 0.4 }); tone(v, t + 0.28, { f: 80, to: 26, dur: 0.8, gain: 0.55 }); },
  storm(v, t) { for (let i = 0; i < 5; i++) hiss(v, t + i * 0.07 + (i % 2) * 0.03, { type: 'highpass', f: 2200 - i * 260, dur: 0.1, gain: 0.32, send: 0.3 }); tone(v, t, { type: 'sawtooth', f: 160, to: 45, dur: 0.9, gain: 0.22, lp: 700 }); },

  // verdict
  victory(v, t) { [[523, 0], [659, 0.14], [784, 0.28], [1047, 0.46]].forEach(([f, d]) => { tone(v, t + d, { type: 'triangle', f, dur: 1.4, gain: 0.2, send: 0.5 }); tone(v, t + d, { type: 'sine', f: f / 2, dur: 1.4, gain: 0.14 }); }); },
  defeat(v, t) { [[392, 0], [370, 0.3], [311, 0.6], [196, 0.95]].forEach(([f, d]) => tone(v, t + d, { type: 'sawtooth', f, dur: 1.2, gain: 0.15, lp: 1200, send: 0.45 })); tone(v, t + 0.95, { f: 65, to: 32, dur: 1.8, gain: 0.4 }); },

  // interface
  ui_click(v, t) { tone(v, t, { type: 'square', f: 1760, to: 1180, dur: 0.045, gain: 0.07, lp: 4000 }); },
  ui_hover(v, t) { tone(v, t, { f: 2350, dur: 0.03, gain: 0.055 }); },
  ui_tick(v, t) { tone(v, t, { type: 'triangle', f: 1320, dur: 0.06, gain: 0.09 }); },
  ui_start(v, t) { notes(v, t, [294, 440, 587, 880], 0.07, { type: 'triangle', dur: 0.4, gain: 0.14, send: 0.45 }); hiss(v, t, { f: 400, to: 5000, q: 3, dur: 0.45, gain: 0.12, attack: 0.25 }); },
};
