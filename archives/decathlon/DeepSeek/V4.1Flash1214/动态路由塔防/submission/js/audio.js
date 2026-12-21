/* 程序化音频：三张地图的环境声与音乐、设备/敌人/系统/界面音效（全部由 WebAudio 实时合成） */
(function (global) {
  'use strict';
  const CG = global.CG || (global.CG = {});
  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const THEMES = {
    menu: { bpm: 78, root: 50, scale: [0, 3, 5, 7, 10, 12, 15], chords: [[0, 3, 7], [-4, 0, 5], [-9, -5, 0], [-7, -2, 3]], padWave: 'triangle', padGain: 0.085, bass: 0.0, perc: 'none', arpWave: 'sine', arpGain: 0.07, arpSteps: [0, 0, 2, 1, 0, 3, 2, 0, 0, 0, 4, 2, 0, 1, 5, 0], cutoff: 900, noise: 0.025, delay: 0.34, arpEvery: 2 },
    map1: { bpm: 86, root: 50, scale: [0, 3, 5, 7, 10, 12, 15], chords: [[0, 3, 7], [-4, 0, 5], [-9, -5, 0], [-7, -2, 3]], padWave: 'triangle', padGain: 0.09, bass: 0.05, perc: 'soft', arpWave: 'sine', arpGain: 0.09, arpSteps: [0, 0, 2, 1, 0, 3, 2, 0, 4, 0, 2, 1, 0, 3, 5, 2], cutoff: 1050, noise: 0.032, delay: 0.3, arpEvery: 2 },
    map2: { bpm: 108, root: 45, scale: [0, 2, 3, 7, 9, 12, 14], chords: [[0, 3, 7], [5, 8, 12], [-2, 2, 5], [3, 7, 10]], padWave: 'sawtooth', padGain: 0.05, bass: 0.075, perc: 'hat', arpWave: 'triangle', arpGain: 0.105, arpSteps: [0, 2, 4, 2, 1, 3, 5, 3, 0, 2, 4, 6, 5, 4, 2, 1], cutoff: 1250, noise: 0.045, delay: 0.36, arpEvery: 1 },
    map3: { bpm: 72, root: 41, scale: [0, 1, 5, 6, 8, 10, 12], chords: [[0, 3, 7], [0, 5, 8], [-2, 3, 6], [0, 3, 10]], padWave: 'sawtooth', padGain: 0.058, bass: 0.085, perc: 'industrial', arpWave: 'square', arpGain: 0.06, arpSteps: [0, 0, 0, 3, 0, 1, 0, 4, 0, 0, 2, 0, 0, 5, 1, 0], cutoff: 620, noise: 0.06, delay: 0.42, arpEvery: 2 }
  };

  class AudioEngine {
    constructor() {
      this.ctx = null; this.master = null; this.musicBus = null; this.sfxBus = null; this.analyser = null;
      this.muted = false; this.volume = 0.78; this.themeId = null; this.pendingTheme = 'menu';
      this.themeNodes = []; this.scheduler = null; this.nextTime = 0; this.step = 0; this.noteCount = 0;
      this.lastSfx = {}; this.started = false; this.padOscs = []; this.noiseNodes = [];
    }
    ensure() {
      if (this.ctx) return this.ctx;
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : this.volume;
        this.analyser = this.ctx.createAnalyser(); this.analyser.fftSize = 512;
        const comp = this.ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.22;
        this.master.connect(comp); comp.connect(this.analyser); this.analyser.connect(this.ctx.destination);
        this.musicBus = this.ctx.createGain(); this.musicBus.gain.value = 0.0001; this.musicBus.connect(this.master);
        this.sfxBus = this.ctx.createGain(); this.sfxBus.gain.value = 0.9; this.sfxBus.connect(this.master);
        this.noiseBuf = this.makeNoiseBuffer(2.5);
        this.reverb = this.ctx.createDelay(1.0); this.reverb.delayTime.value = 0.32; this.reverbGain = this.ctx.createGain(); this.reverbGain.gain.value = 0.26;
        this.musicBus.connect(this.reverb); this.reverb.connect(this.reverbGain); this.reverbGain.connect(this.master);
      } catch (e) { console.warn('Audio init failed', e); this.ctx = null; }
      return this.ctx;
    }
    unlock() {
      const ctx = this.ensure(); if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      if (!this.started) {
        this.started = true;
        if (this.pendingTheme && !this.themeId) this.startTheme(this.pendingTheme);
      }
    }
    makeNoiseBuffer(sec) {
      const ctx = this.ctx, len = Math.floor(ctx.sampleRate * sec), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = last * 0.35 + w * 0.65; d[i] = last; }
      return buf;
    }
    setMuted(m) { this.muted = !!m; if (this.ctx && this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03); }
    setVolume(v) { this.volume = Math.max(0, Math.min(1, v)); if (this.ctx && this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04); }
    setTheme(id) {
      id = THEMES[id] ? id : 'map1';
      this.pendingTheme = id;
      if (!this.started || !this.ctx || this.themeId === id) return;
      this.startTheme(id);
    }
    stopTheme() {
      if (this.scheduler) { clearInterval(this.scheduler); this.scheduler = null; }
      if (this.ctx) {
        try { this.musicBus.gain.cancelScheduledValues(this.ctx.currentTime); this.musicBus.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.2); } catch (e) {}
      }
      const nodes = this.themeNodes.slice(); this.themeNodes = []; this.padOscs = []; this.noiseNodes = [];
      nodes.forEach((n) => { try { if (n.stop) n.stop(this.ctx ? this.ctx.currentTime + 0.35 : 0); } catch (e) {} try { if (n.disconnect) setTimeout(() => { try { n.disconnect(); } catch (e) {} }, 700); } catch (e) {} });
    }
    startTheme(id) {
      if (!this.ctx) return;
      this.stopTheme();
      this.themeId = id; this.theme = THEMES[id]; this.step = 0; this.noteCount = 0;
      const ctx = this.ctx, th = this.theme, bus = this.musicBus;
      // avoid cutting new theme: cancel fade
      bus.gain.cancelScheduledValues(ctx.currentTime); bus.gain.setValueAtTime(0.0001, ctx.currentTime); bus.gain.linearRampToValueAtTime(1.0, ctx.currentTime + 1.4);
      // send to delay
      if (this.reverb) { try { this.reverbGain.gain.setTargetAtTime(id === 'map3' ? 0.34 : 0.26, ctx.currentTime, 0.2); } catch (e) {} }
      // PAD
      const padFilter = ctx.createBiquadFilter(); padFilter.type = 'lowpass'; padFilter.frequency.value = th.cutoff; padFilter.Q.value = 0.6; padFilter.connect(bus); this.themeNodes.push(padFilter);
      const padGain = ctx.createGain(); padGain.gain.value = th.padGain; padGain.connect(padFilter); this.themeNodes.push(padGain);
      // slow filter LFO
      const lfo = ctx.createOscillator(), lfoG = ctx.createGain(); lfo.frequency.value = 0.09; lfoG.gain.value = th.cutoff * 0.32; lfo.connect(lfoG); lfoG.connect(padFilter.frequency); lfo.start(); this.themeNodes.push(lfo);
      for (let i = 0; i < 3; i++) {
        const o = ctx.createOscillator(); o.type = th.padWave; o.frequency.value = midi(th.root + th.chords[0][i]);
        o.detune.value = (i - 1) * 7;
        const g = ctx.createGain(); g.gain.value = i === 0 ? 0.42 : 0.28; o.connect(g); g.connect(padGain); o.start(); this.themeNodes.push(o, g); this.padOscs.push({ osc: o, g: g, idx: i });
      }
      // NOISE ambience
      const ns = ctx.createBufferSource(); ns.buffer = this.noiseBuf; ns.loop = true;
      const nf = ctx.createBiquadFilter(); nf.type = id === 'map2' ? 'bandpass' : 'lowpass'; nf.frequency.value = id === 'map2' ? 820 : (id === 'map3' ? 240 : 430); nf.Q.value = id === 'map2' ? 0.7 : 0.4;
      const ng = ctx.createGain(); ng.gain.value = th.noise; ns.connect(nf); nf.connect(ng); ng.connect(bus); ns.start(); this.themeNodes.push(ns, nf, ng); this.noiseNodes.push({ src: ns, filter: nf, gain: ng });
      const nlfo = ctx.createOscillator(), nlfoG = ctx.createGain(); nlfo.frequency.value = id === 'map2' ? 0.23 : 0.11; nlfoG.gain.value = th.noise * 0.55; nlfo.connect(nlfoG); nlfoG.connect(ng.gain); nlfo.start(); this.themeNodes.push(nlfo);
      // extra map3 low drone
      if (id === 'map3') {
        const dOsc = ctx.createOscillator(); dOsc.type = 'sine'; dOsc.frequency.value = midi(th.root - 12);
        const dG = ctx.createGain(); dG.gain.value = 0.1; dOsc.connect(dG); dG.connect(bus); dOsc.start(); this.themeNodes.push(dOsc, dG);
        const dLfo = ctx.createOscillator(), dLfoG = ctx.createGain(); dLfo.frequency.value = 0.07; dLfoG.gain.value = 0.04; dLfo.connect(dLfoG); dLfoG.connect(dG.gain); dLfo.start(); this.themeNodes.push(dLfo);
      }
      // Scheduler
      this.nextTime = ctx.currentTime + 0.12; this.step = 0;
      const tick = () => {
        if (!this.ctx || this.themeId !== id) return;
        const stepDur = 60 / th.bpm / 4; // 16th
        let guard = 0;
        while (this.nextTime < ctx.currentTime + 0.3 && guard++ < 16) {
          this.scheduleStep(this.step, this.nextTime, stepDur, id);
          this.step++; this.nextTime += stepDur;
        }
      };
      this.scheduler = setInterval(tick, 90);
      tick();
    }
    scheduleStep(step, t, stepDur, id) {
      const ctx = this.ctx, th = this.theme, bus = this.musicBus;
      const bar = Math.floor(step / 16), inBar = step % 16;
      const chordIdx = Math.floor(bar / 2) % th.chords.length;
      if (inBar === 0 && (bar % 2 === 0)) {
        const chord = th.chords[chordIdx];
        for (const po of this.padOscs) { try { po.osc.frequency.setTargetAtTime(midi(th.root + chord[po.idx] + (id === 'map3' ? -0 : 0)), t, 0.45); } catch (e) {} }
      }
      // bass pulse
      if (th.bass > 0 && (inBar === 0 || inBar === 6 || inBar === 8 || inBar === 11)) {
        const f = midi(th.root - 12 + th.chords[chordIdx][0]);
        const o = ctx.createOscillator(); o.type = id === 'map2' ? 'sawtooth' : 'triangle'; o.frequency.setValueAtTime(f, t);
        const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(id === 'map2' ? 240 : 170, t); fl.frequency.exponentialRampToValueAtTime(80, t + stepDur * 3.4);
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(th.bass, t + 0.025); g.gain.exponentialRampToValueAtTime(0.0001, t + stepDur * 3.2);
        o.connect(fl); fl.connect(g); g.connect(bus); o.start(t); o.stop(t + stepDur * 3.5); this.themeNodes.push(o);
      }
      // arpeggio / pluck
      if (inBar % th.arpEvery === 0) {
        const idx = th.arpSteps[(step / th.arpEvery | 0) % th.arpSteps.length];
        const prob = id === 'map3' ? 0.68 : 0.86;
        if (idx != null && ((step * 7 + 3) % 10) / 10 < prob) {
          const f = midi(th.root + 12 + th.scale[idx % th.scale.length] + (th.chords[chordIdx][0] % 12));
          this.musicNote(f, t, stepDur * (id === 'map2' ? 2.6 : 3.4), th.arpWave, th.arpGain * (0.75 + 0.35 * ((step * 13) % 7) / 7));
        }
        // high shimmer every 8 steps
        if (inBar % 8 === 0 && id !== 'map3') {
          const f2 = midi(th.root + 24 + th.scale[(bar * 2 + chordIdx) % th.scale.length]);
          this.musicNote(f2, t, stepDur * 9, 'sine', th.arpGain * 0.5);
        }
      }
      // percussion
      if (th.perc === 'soft' && (inBar === 0 || inBar === 8)) this.percNoise(t, 0.05, 900, 0.025, bus);
      if (th.perc === 'hat') {
        if (inBar % 2 === 0) this.percNoise(t, 0.03, 6200, 0.026, bus);
        if (inBar === 4 || inBar === 12) this.percNoise(t, 0.06, 1300, 0.05, bus);
        if (inBar === 0 || inBar === 8) this.percKick(t, 0.055, id, bus);
      }
      if (th.perc === 'industrial') {
        if (inBar === 0 || inBar === 6 || inBar === 10) this.percKick(t, 0.085, id, bus);
        if (inBar === 4 || inBar === 12) this.percNoise(t, 0.12, 760, 0.06, bus, 180);
        if (inBar % 4 === 2) this.percNoise(t, 0.045, 3400, 0.022, bus);
      }
      if (id === 'map2' && inBar === 0) this.percNoise(t, 0.4, 520, 0.02, bus, 320);
    }
    musicNote(freq, t, dur, type, gain) {
      const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      fl.type = 'lowpass'; fl.frequency.setValueAtTime(2400, t); fl.frequency.exponentialRampToValueAtTime(680, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(fl); fl.connect(g); g.connect(this.musicBus); if (this.reverb) g.connect(this.reverb);
      o.start(t); o.stop(t + dur + 0.03);
    }
    percNoise(t, dur, freq, gain, dest, sweepTo) {
      const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.playbackRate.value = 1;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = 0.8; if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(dest || this.musicBus); s.start(t, Math.abs(Math.sin(t * 7)) * 1.2, dur + 0.05);
    }
    percKick(t, gain, id, dest) {
      const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(id === 'map3' ? 76 : 110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.16);
      g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g); g.connect(dest || this.musicBus); o.start(t); o.stop(t + 0.25);
    }
    /* -------- SFX primitives -------- */
    tone(o) {
      const ctx = this.ctx, t = ctx.currentTime + (o.delay || 0);
      const osc = ctx.createOscillator(), g = ctx.createGain(); osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.freq, t);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + (o.dur || 0.15));
      if (o.detune) osc.detune.setValueAtTime(o.detune, t);
      const a = o.attack == null ? 0.006 : o.attack, d = o.dur || 0.15, peak = o.gain == null ? 0.12 : o.gain;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.02);
      let node = osc;
      if (o.lowpass) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(o.lowpass, t); node.connect(f); node = f; }
      node.connect(g); g.connect(this.sfxBus);
      if (o.pan != null && ctx.createStereoPanner) { try { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); g.disconnect(); g.connect(p); p.connect(this.sfxBus); } catch (e) {} }
      osc.start(t); osc.stop(t + d + 0.05);
    }
    noise(o) {
      const ctx = this.ctx, t = ctx.currentTime + (o.delay || 0);
      const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.playbackRate.value = o.rate || 1;
      const f = ctx.createBiquadFilter(); f.type = o.filter || 'bandpass'; f.frequency.setValueAtTime(o.freq || 1200, t); f.Q.value = o.q == null ? 0.9 : o.q;
      if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.to), t + (o.dur || 0.15));
      const g = ctx.createGain(); const d = o.dur || 0.15, peak = o.gain == null ? 0.12 : o.gain;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + (o.attack || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      s.connect(f); f.connect(g); g.connect(this.sfxBus); s.start(t, Math.random() * 1.2, d + 0.05);
    }
    play(name, opts) {
      if (!this.ctx || this.muted || this.exportSilence || this.ctx.state === 'closed') return;
      const now = this.ctx.currentTime;
      const th = this.lastSfx[name] || 0; const minGap = (opts && opts.minGap) || 0.045;
      if (now - th < minGap) return; this.lastSfx[name] = now;
      const seed = (opts && opts.seed) || 0.5;
      switch (name) {
        case 'uiHover': this.tone({ freq: 880 + seed * 180, to: 1100, type: 'sine', dur: 0.035, gain: 0.025 }); break;
        case 'uiClick': this.tone({ freq: 620, to: 900, type: 'triangle', dur: 0.06, gain: 0.07 }); this.noise({ freq: 3000, dur: 0.025, gain: 0.025 }); break;
        case 'uiConfirm': this.tone({ freq: 520, type: 'triangle', dur: 0.1, gain: 0.085 }); this.tone({ freq: 780, type: 'triangle', dur: 0.16, gain: 0.085, delay: 0.07 }); this.tone({ freq: 1040, type: 'sine', dur: 0.2, gain: 0.05, delay: 0.12 }); break;
        case 'uiCancel': this.tone({ freq: 400, to: 240, type: 'triangle', dur: 0.14, gain: 0.07 }); break;
        case 'uiError': this.tone({ freq: 150, to: 110, type: 'sawtooth', dur: 0.16, gain: 0.09, lowpass: 520 }); this.tone({ freq: 120, to: 90, type: 'square', dur: 0.2, gain: 0.055, delay: 0.09, lowpass: 420 }); break;
        case 'uiOpen': this.tone({ freq: 320, to: 660, type: 'sine', dur: 0.15, gain: 0.06 }); this.noise({ freq: 1600, to: 3200, dur: 0.14, gain: 0.03 }); break;
        case 'uiClose': this.tone({ freq: 520, to: 240, type: 'sine', dur: 0.13, gain: 0.05 }); break;
        case 'deploy': this.tone({ freq: 140, to: 70, type: 'sine', dur: 0.22, gain: 0.18 }); this.tone({ freq: 420, to: 840, type: 'triangle', dur: 0.18, gain: 0.07, delay: 0.03 }); this.noise({ freq: 1800, dur: 0.1, gain: 0.06 }); break;
        case 'upgrade': [523, 659, 784, 1047].forEach((f, i) => this.tone({ freq: f, type: 'triangle', dur: 0.16, gain: 0.085, delay: i * 0.065 })); this.noise({ freq: 2800, to: 5200, dur: 0.3, gain: 0.035 }); break;
        case 'sell': this.tone({ freq: 660, to: 330, type: 'triangle', dur: 0.12, gain: 0.07 }); this.tone({ freq: 880, to: 1100, type: 'sine', dur: 0.1, gain: 0.05, delay: 0.08 }); break;
        case 'skillHoney': this.tone({ freq: 720, to: 980, type: 'sine', dur: 0.28, gain: 0.1 }); this.tone({ freq: 480, to: 620, type: 'triangle', dur: 0.35, gain: 0.09, delay: 0.05 }); this.noise({ freq: 2600, to: 900, dur: 0.4, gain: 0.05 }); break;
        case 'skillRepair': [392, 523, 659, 784].forEach((f, i) => this.tone({ freq: f, type: 'sine', dur: 0.5, gain: 0.075, delay: i * 0.075, attack: 0.03 })); this.noise({ freq: 4200, to: 6200, dur: 0.5, gain: 0.04, filter: 'bandpass' }); break;
        case 'itemIsolator': this.tone({ freq: 220, to: 110, type: 'sawtooth', dur: 0.3, gain: 0.08, lowpass: 600 }); this.tone({ freq: 880, to: 440, type: 'square', dur: 0.2, gain: 0.04, delay: 0.05, lowpass: 1800 }); break;
        case 'itemDowngrade': this.tone({ freq: 520, to: 240, type: 'sawtooth', dur: 0.45, gain: 0.075, lowpass: 900 }); this.noise({ freq: 900, to: 300, dur: 0.5, gain: 0.06 }); this.tone({ freq: 140, to: 90, type: 'triangle', dur: 0.5, gain: 0.08, delay: 0.08 }); break;
        case 'itemBackup': this.tone({ freq: 330, to: 660, type: 'sine', dur: 0.3, gain: 0.09 }); this.tone({ freq: 660, to: 990, type: 'triangle', dur: 0.35, gain: 0.07, delay: 0.1 }); this.noise({ freq: 3600, dur: 0.25, gain: 0.035 }); break;
        case 'itemExpire': this.tone({ freq: 440, to: 220, type: 'sine', dur: 0.25, gain: 0.055 }); break;
        case 'nodeIsolate': this.tone({ freq: 300, to: 150, type: 'square', dur: 0.22, gain: 0.055, lowpass: 800 }); this.tone({ freq: 600, to: 300, type: 'triangle', dur: 0.3, gain: 0.06, delay: 0.05 }); break;
        case 'nodeRelease': this.tone({ freq: 180, to: 420, type: 'triangle', dur: 0.24, gain: 0.06 }); break;
        case 'routeChange': this.tone({ freq: 520, to: 780, type: 'sine', dur: 0.09, gain: 0.04 }); this.tone({ freq: 780, to: 1040, type: 'sine', dur: 0.12, gain: 0.035, delay: 0.08 }); break;
        case 'firewall': this.noise({ freq: 2200, to: 900, dur: 0.12, gain: 0.06, q: 1.2 }); this.tone({ freq: 190, to: 90, type: 'square', dur: 0.13, gain: 0.06, lowpass: 700 }); break;
        case 'interceptor': this.tone({ freq: 1600, to: 420, type: 'sawtooth', dur: 0.13, gain: 0.07, lowpass: 2800 }); this.noise({ freq: 4200, to: 1400, dur: 0.1, gain: 0.045 }); break;
        case 'pierce': this.tone({ freq: 2100, to: 260, type: 'sawtooth', dur: 0.22, gain: 0.085, lowpass: 3600 }); this.tone({ freq: 900, to: 1700, type: 'sine', dur: 0.16, gain: 0.06 }); this.noise({ freq: 5200, to: 1200, dur: 0.2, gain: 0.055 }); break;
        case 'suppress': for (let i = 0; i < 2; i++) this.noise({ freq: 2500, to: 1300, dur: 0.055, gain: 0.04, delay: i * 0.055 }); break;
        case 'sandbox': this.tone({ freq: 260, to: 130, type: 'sine', dur: 0.36, gain: 0.11 }); this.tone({ freq: 720, to: 300, type: 'triangle', dur: 0.28, gain: 0.055 }); this.noise({ freq: 1100, to: 520, dur: 0.32, gain: 0.035, filter: 'lowpass' }); break;
        case 'heal': this.tone({ freq: 660 + seed * 140, to: 880, type: 'sine', dur: 0.14, gain: 0.032, attack: 0.02 }); break;
        case 'shield': this.tone({ freq: 340, to: 680, type: 'sine', dur: 0.25, gain: 0.055, attack: 0.02 }); this.noise({ freq: 3200, dur: 0.2, gain: 0.025 }); break;
        case 'encrypt': this.tone({ freq: 900, to: 240, type: 'sawtooth', dur: 0.3, gain: 0.055, lowpass: 1600 }); this.tone({ freq: 460, to: 180, type: 'square', dur: 0.24, gain: 0.035, delay: 0.05, lowpass: 900 }); break;
        case 'decrypt': this.tone({ freq: 340, to: 980, type: 'triangle', dur: 0.25, gain: 0.06 }); break;
        case 'enemyHit': this.noise({ freq: 1600 + seed * 800, to: 700, dur: 0.055, gain: 0.032, q: 1.2 }); break;
        case 'enemyMelee': this.noise({ freq: 600, to: 220, dur: 0.11, gain: 0.065, filter: 'lowpass' }); this.tone({ freq: 130, to: 70, type: 'square', dur: 0.1, gain: 0.045, lowpass: 450 }); break;
        case 'ransom': this.tone({ freq: 720, to: 300, type: 'sawtooth', dur: 0.18, gain: 0.05, lowpass: 1400 }); this.tone({ freq: 900, to: 420, type: 'square', dur: 0.14, gain: 0.028, delay: 0.02, lowpass: 1500 }); break;
        case 'enemySpawn': this.tone({ freq: 170, to: 110, type: 'sawtooth', dur: 0.18, gain: 0.035, lowpass: 520 }); break;
        case 'enemyDeath': this.noise({ freq: 1300 + seed * 500, to: 260, dur: 0.22, gain: 0.075, q: 0.7 }); this.tone({ freq: 240, to: 70, type: 'triangle', dur: 0.2, gain: 0.07 }); break;
        case 'bossDeath': this.tone({ freq: 120, to: 32, type: 'sawtooth', dur: 1.6, gain: 0.16, lowpass: 400 }); this.noise({ freq: 1200, to: 90, dur: 1.5, gain: 0.12, filter: 'lowpass' }); [220, 277, 330].forEach((f, i) => this.tone({ freq: f, to: f * 0.4, type: 'sine', dur: 1.2, gain: 0.06, delay: 0.1 + i * 0.08 })); break;
        case 'leak': this.tone({ freq: 180, to: 70, type: 'sawtooth', dur: 0.35, gain: 0.12, lowpass: 600 }); this.tone({ freq: 520, to: 260, type: 'square', dur: 0.2, gain: 0.05, lowpass: 1200 }); break;
        case 'clone': this.tone({ freq: 480, to: 880, type: 'triangle', dur: 0.13, gain: 0.055 }); this.tone({ freq: 700, to: 1200, type: 'sine', dur: 0.12, gain: 0.045, delay: 0.07 }); break;
        case 'reveal': this.tone({ freq: 700, to: 1800, type: 'sine', dur: 0.22, gain: 0.06 }); this.noise({ freq: 4200, to: 2600, dur: 0.2, gain: 0.03 }); break;
        case 'threat': this.tone({ freq: 392, to: 523, type: 'triangle', dur: 0.18, gain: 0.075 }); this.tone({ freq: 659, type: 'sine', dur: 0.24, gain: 0.055, delay: 0.11 }); this.noise({ freq: 2600, to: 1800, dur: 0.16, gain: 0.028, delay: 0.02 }); break;
        case 'payload': this.tone({ freq: 180, to: 42, type: 'sawtooth', dur: 0.5, gain: 0.12, lowpass: 700 }); this.noise({ freq: 1400, to: 240, dur: 0.5, gain: 0.09 }); break;
        case 'floodAssault': this.tone({ freq: 90, to: 55, type: 'sine', dur: 0.28, gain: 0.1 }); break;
        case 'waveStart': this.tone({ freq: 240, to: 360, type: 'sawtooth', dur: 0.5, gain: 0.06, lowpass: 900 }); this.tone({ freq: 180, to: 270, type: 'triangle', dur: 0.6, gain: 0.055, delay: 0.18 }); this.noise({ freq: 1200, to: 2400, dur: 0.5, gain: 0.03 }); break;
        case 'waveClear': [392, 494, 587, 784].forEach((f, i) => this.tone({ freq: f, type: 'triangle', dur: 0.38, gain: 0.07, delay: i * 0.1 })); break;
        case 'victory': [392, 523, 659, 784, 1047].forEach((f, i) => this.tone({ freq: f, type: 'triangle', dur: 0.7, gain: 0.09, delay: i * 0.14 })); this.tone({ freq: 131, type: 'sine', dur: 1.8, gain: 0.1, delay: 0.1 }); break;
        case 'defeat': [330, 294, 247, 196].forEach((f, i) => this.tone({ freq: f, to: f * 0.9, type: 'sawtooth', dur: 0.7, gain: 0.08, delay: i * 0.2, lowpass: 800 })); this.noise({ freq: 500, to: 100, dur: 1.6, gain: 0.08, filter: 'lowpass' }); break;
        case 'bossPhase': this.tone({ freq: 110, to: 46, type: 'sawtooth', dur: 0.9, gain: 0.14, lowpass: 420 }); this.tone({ freq: 330, to: 550, type: 'sawtooth', dur: 0.7, gain: 0.055, lowpass: 1200, delay: 0.08 }); this.noise({ freq: 800, to: 2000, dur: 0.8, gain: 0.06 }); break;
        case 'telegraph': this.tone({ freq: 660, to: 880, type: 'square', dur: 0.12, gain: 0.05, lowpass: 1600 }); this.tone({ freq: 660, to: 880, type: 'square', dur: 0.12, gain: 0.05, lowpass: 1600, delay: 0.22 }); break;
        case 'bossSummon': this.noise({ freq: 520, to: 1600, dur: 0.45, gain: 0.07 }); this.tone({ freq: 130, to: 260, type: 'sawtooth', dur: 0.4, gain: 0.06, lowpass: 600 }); break;
        case 'bossStrike': this.tone({ freq: 100, to: 36, type: 'sawtooth', dur: 0.6, gain: 0.16, lowpass: 500 }); this.noise({ freq: 1500, to: 200, dur: 0.55, gain: 0.12 }); break;
        case 'blackhole': this.tone({ freq: 420, to: 70, type: 'sawtooth', dur: 0.7, gain: 0.085, lowpass: 900 }); this.noise({ freq: 2000, to: 240, dur: 0.65, gain: 0.06 }); break;
        case 'ringLock': this.tone({ freq: 300, to: 90, type: 'square', dur: 0.5, gain: 0.08, lowpass: 700 }); this.tone({ freq: 150, to: 60, type: 'sawtooth', dur: 0.55, gain: 0.08, delay: 0.06, lowpass: 500 }); break;
        case 'routeStorm': this.noise({ freq: 600, to: 4200, dur: 0.8, gain: 0.075 }); this.tone({ freq: 180, to: 720, type: 'sawtooth', dur: 0.7, gain: 0.07, lowpass: 1400 }); break;
        case 'towerDestroy': this.tone({ freq: 160, to: 40, type: 'sawtooth', dur: 0.5, gain: 0.14, lowpass: 700 }); this.noise({ freq: 1400, to: 160, dur: 0.6, gain: 0.11 }); break;
        case 'towerHit': this.noise({ freq: 1100, to: 500, dur: 0.06, gain: 0.035 }); break;
        case 'shield': this.tone({ freq: 420, to: 840, type: 'sine', dur: 0.22, gain: 0.055 }); break;
        case 'trapped': this.tone({ freq: 900, to: 500, type: 'triangle', dur: 0.15, gain: 0.05 }); break;
        case 'demoStart': this.tone({ freq: 330, to: 660, type: 'triangle', dur: 0.4, gain: 0.07 }); this.tone({ freq: 495, to: 990, type: 'sine', dur: 0.5, gain: 0.05, delay: 0.1 }); break;
        default: break;
      }
    }
    debugPeak() {
      if (!this.analyser) return 0;
      const arr = new Float32Array(this.analyser.fftSize); this.analyser.getFloatTimeDomainData(arr);
      let m = 0; for (let i = 0; i < arr.length; i++) m = Math.max(m, Math.abs(arr[i])); return m;
    }
  }

  CG.AudioEngine = AudioEngine;
})(typeof window !== 'undefined' ? window : globalThis);
