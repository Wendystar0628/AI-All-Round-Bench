// Generated music and ambience, one character per map. Music is a 16th-note
// sequencer scheduled a little ahead of the audio clock; combat and boss
// presence add layers. Ambience is a filtered noise bed plus occasional events.
import { tone, hiss, fm } from './synth.js';

const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

// Chords are MIDI notes, one per bar.
export const SCORES = {
  menu: { bpm: 68, chords: [[50, 57, 60, 64], [46, 53, 57, 62], [41, 53, 57, 64], [48, 55, 60, 62]], pad: 0.05, arp: [0, 6, 11], arpGain: 0.035, bass: [0], kick: [], hat: [], lead: 'sine' },
  intranet: { bpm: 98, chords: [[50, 57, 62, 65], [46, 53, 58, 62], [53, 57, 60, 65], [48, 55, 60, 64]], pad: 0.03, arp: [0, 3, 6, 8, 11, 14], arpGain: 0.042, bass: [0, 6, 8, 14], kick: [0, 8], hat: [2, 6, 10, 14], clap: [12], lead: 'triangle' },
  backbone: { bpm: 116, chords: [[52, 59, 64, 67], [55, 59, 62, 67], [50, 57, 62, 66], [57, 61, 64, 69]], pad: 0.026, arp: [0, 2, 3, 5, 6, 8, 10, 11, 13, 14], arpGain: 0.03, bass: [0, 2, 4, 6, 8, 10, 12, 14], kick: [0, 4, 8, 12], hat: [2, 6, 10, 14, 15], clap: [4, 12], lead: 'square' },
  airgap: { bpm: 84, chords: [[49, 56, 61, 64], [50, 57, 62, 66], [49, 56, 61, 64], [47, 54, 59, 62]], pad: 0.036, arp: [3, 7, 12], arpGain: 0.04, bass: [0, 10], kick: [0, 7], hat: [4, 12], metal: [6, 11, 14], lead: 'sine' },
};

export class Music {
  constructor() {
    this.name = null;
    this.step = 0;
    this.next = 0;
    this.combat = 0;
    this.boss = false;
  }

  set(name) {
    if (name === this.name) return;
    this.name = name;
    this.step = 0;
    this.next = 0;
  }

  /** Schedule everything that starts before now + lookahead. */
  update(v, now, lookahead = 0.3) {
    const score = SCORES[this.name];
    if (!score) return;
    if (this.next < now) this.next = now + 0.05;
    const dur = 60 / score.bpm / 4;
    while (this.next < now + lookahead) {
      this.play(v, score, this.next, this.step, dur);
      this.next += dur;
      this.step++;
    }
  }

  play(v, sc, t, step, dur) {
    const s = step % 16, bar = Math.floor(step / 16);
    const chord = sc.chords[bar % sc.chords.length];
    const fight = this.combat, boss = this.boss;
    if (s === 0) {
      for (const m of chord) {
        tone(v, t, { type: 'sawtooth', f: hz(m), dur: dur * 17, gain: sc.pad, attack: dur * 5, lp: boss ? 700 : 1100, send: 0.5, detune: -6 });
        tone(v, t, { type: 'triangle', f: hz(m + 12), dur: dur * 17, gain: sc.pad * 0.7, attack: dur * 6, send: 0.5, detune: 7 });
      }
    }
    if (sc.bass.includes(s)) tone(v, t, { type: 'sawtooth', f: hz(chord[0] - 12), dur: dur * 2.2, gain: 0.12, lp: 420 + fight * 300 });
    if (sc.arp.includes(s)) {
      const note = chord[(step * 5 + bar) % chord.length] + 12 + ((step % 32) > 23 ? 12 : 0);
      tone(v, t, { type: sc.lead, f: hz(note), dur: dur * 2.6, gain: sc.arpGain, lp: 3200, send: 0.45 });
    }
    if (fight > 0.2) {
      if (sc.kick.includes(s)) tone(v, t, { f: 118, to: 42, dur: 0.17, gain: 0.3 * fight });
      if (sc.hat.includes(s)) hiss(v, t, { type: 'highpass', f: 7600, dur: 0.035, gain: 0.07 * fight });
      if (sc.clap?.includes(s)) hiss(v, t, { f: 1700, q: 0.8, dur: 0.12, gain: 0.14 * fight, send: 0.25 });
      if (sc.metal?.includes(s)) fm(v, t, { f: 196 + (s % 3) * 40, ratio: 2.71, index: 420, dur: 0.22, gain: 0.07 * fight, send: 0.45 });
    }
    if (boss) {
      if (s === 0 || s === 6 || s === 10) tone(v, t, { f: 72, to: 36, dur: 0.34, gain: 0.34 });
      if (s === 8) for (const m of [chord[0] - 12, chord[0] - 11]) tone(v, t, { type: 'sawtooth', f: hz(m), dur: dur * 7, gain: 0.07, attack: dur * 2, lp: 900, send: 0.3 });
      if (s % 2 === 1) hiss(v, t, { type: 'highpass', f: 9000, dur: 0.02, gain: 0.045 });
    }
  }
}

// Ambience beds: looping noise layers with a slow filter wobble, and sparse
// one-shots that place the listener in the facility.
const BEDS = {
  menu: { layers: [{ type: 'lowpass', f: 320, gain: 0.05, lfo: 0.07, depth: 90 }], events: [] },
  intranet: {
    layers: [{ type: 'lowpass', f: 420, gain: 0.07, lfo: 0.11, depth: 120 }, { type: 'bandpass', f: 2600, q: 6, gain: 0.012, lfo: 0.31, depth: 500 }],
    hum: 100,
    events: [
      { every: 1.3, play: (v, t) => { for (let i = 0; i < 3; i++) tone(v, t + i * 0.05, { type: 'square', f: 1800 + ((i * 373) % 900), dur: 0.025, gain: 0.02, lp: 4000, send: 0.3 }); } },
      { every: 4.5, play: (v, t) => { for (let i = 0; i < 6; i++) hiss(v, t + i * 0.07 + (i % 2) * 0.03, { f: 3400, q: 4, dur: 0.02, gain: 0.05 }); } },
    ],
  },
  backbone: {
    layers: [{ type: 'bandpass', f: 520, q: 0.7, gain: 0.1, lfo: 0.13, depth: 260 }, { type: 'bandpass', f: 1700, q: 2, gain: 0.03, lfo: 0.47, depth: 700 }],
    events: [
      { every: 0.9, play: (v, t) => tone(v, t, { f: 900, to: 2400, dur: 0.11, gain: 0.02, send: 0.6 }) },
      { every: 5, play: (v, t) => hiss(v, t, { f: 300, to: 2400, q: 3, dur: 1.4, gain: 0.07, attack: 0.7, send: 0.4 }) },
    ],
  },
  airgap: {
    layers: [{ type: 'lowpass', f: 150, gain: 0.2, lfo: 0.05, depth: 40 }, { type: 'bandpass', f: 900, q: 3, gain: 0.012, lfo: 0.19, depth: 300 }],
    hum: 50,
    events: [
      { every: 3.6, play: (v, t) => hiss(v, t, { type: 'highpass', f: 2600, dur: 0.9, gain: 0.05, attack: 0.15, send: 0.3 }) },
      { every: 2.7, play: (v, t) => fm(v, t, { f: 150, ratio: 3.13, index: 260, dur: 0.5, gain: 0.05, send: 0.7 }) },
    ],
  },
};

export class Ambience {
  constructor() {
    this.name = null;
    this.nodes = [];
    this.due = [];
  }

  set(v, name) {
    if (name === this.name) return;
    this.stop(v);
    this.name = name;
    const bed = BEDS[name];
    if (!bed) return;
    const ctx = v.ctx, t = ctx.currentTime;
    for (const l of bed.layers) {
      const src = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      src.buffer = v.noise; src.loop = true;
      flt.type = l.type; flt.frequency.value = l.f; flt.Q.value = l.q ?? 0.7;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(l.gain, t + 1.5);
      lfo.frequency.value = l.lfo; depth.gain.value = l.depth;
      lfo.connect(depth); depth.connect(flt.frequency);
      src.connect(flt); flt.connect(g); g.connect(v.out);
      src.start(t); lfo.start(t);
      this.nodes.push({ g, stop: [src, lfo] });
    }
    if (bed.hum) {
      for (const [mult, gain] of [[1, 0.02], [2, 0.008]]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = bed.hum * mult;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(gain, t + 1.5);
        o.connect(g); g.connect(v.out);
        o.start(t);
        this.nodes.push({ g, stop: [o] });
      }
    }
    this.due = bed.events.map((e, i) => ({ ...e, at: t + e.every * (0.5 + i * 0.3) }));
  }

  stop(v) {
    const t = v.ctx.currentTime;
    for (const n of this.nodes) {
      n.g.gain.cancelScheduledValues(t);
      n.g.gain.setValueAtTime(n.g.gain.value, t);
      n.g.gain.linearRampToValueAtTime(0.0001, t + 0.6);
      for (const s of n.stop) s.stop(t + 0.7);
    }
    this.nodes = [];
    this.due = [];
    this.name = null;
  }

  update(v, now) {
    for (const e of this.due) {
      if (now < e.at) continue;
      e.play(v, now + 0.02);
      e.at = now + e.every * (0.6 + Math.random() * 0.9);
    }
  }
}
