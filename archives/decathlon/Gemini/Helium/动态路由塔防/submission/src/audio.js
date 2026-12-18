// Procedural Web Audio API soundscape, music & SFX engine (zero external audio files!)
// Respects autoplay policy: only starts AudioContext after the first user click/keydown.

const MUSIC_THEMES = {
  intranet: {
    bpm: 98,
    root: 146.83, // D3
    scale: [0, 2, 3, 5, 7, 9, 10, 12], // D Dorian
    chord: [0, 3, 7, 10], // Dm7 cool corporate
    wave: 'triangle',
    filterHz: 1100,
    noiseLevel: 0.025,
    noiseHz: 420,
    pattern: [0, 2, 4, 3, 5, 4, 2, 1],
  },
  backbone: {
    bpm: 110,
    root: 174.61, // F3
    scale: [0, 2, 3, 5, 7, 8, 10, 12], // F minor
    chord: [0, 3, 7, 8], // Fm(b6) expansive fluid
    wave: 'sine',
    filterHz: 1400,
    noiseLevel: 0.055, // flowing public-internet river bed
    noiseHz: 650,
    pattern: [0, 4, 2, 6, 5, 3, 4, 1],
  },
  airgap: {
    bpm: 122,
    root: 130.81, // C3
    scale: [0, 1, 3, 5, 7, 8, 10, 12], // C Phrygian industrial tension
    chord: [0, 1, 7], // C Phrygian dark power drone
    wave: 'sawtooth',
    filterHz: 680,
    noiseLevel: 0.04,
    noiseHz: 240,
    pattern: [0, 0, 1, 3, 0, 4, 1, 0],
  },
};

function midiRatio(semitones) {
  return Math.pow(2, semitones / 12);
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.ambientGain = null;
    this.ambientSrc = null;
    this.ambientFilter = null;

    this.unlocked = false;
    this.muted = false;
    this.masterVol = 0.65;
    this.musicVol = 0.45;
    this.sfxVol = 0.72;

    this.currentTheme = 'intranet';
    this.seqTimer = null;
    this.seqStep = 0;

    try {
      const saved = JSON.parse(localStorage.getItem('td_audio_cfg') || '{}');
      if (typeof saved.muted === 'boolean') this.muted = saved.muted;
      if (typeof saved.masterVol === 'number') this.masterVol = saved.masterVol;
      if (typeof saved.musicVol === 'number') this.musicVol = saved.musicVol;
      if (typeof saved.sfxVol === 'number') this.sfxVol = saved.sfxVol;
    } catch {}
  }

  save() {
    try {
      localStorage.setItem('td_audio_cfg', JSON.stringify({
        muted: this.muted,
        masterVol: this.masterVol,
        musicVol: this.musicVol,
        sfxVol: this.sfxVol,
      }));
    } catch {}
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.ambientGain = this.ctx.createGain();
      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.ambientGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyVolumes();
      this.unlocked = true;
      this.startAmbience(this.currentTheme);
      this.startSequencer(this.currentTheme);
    } catch {}
  }

  applyVolumes() {
    if (!this.masterGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVol, now, 0.03);
    this.musicGain.gain.setTargetAtTime(this.musicVol, now, 0.03);
    this.sfxGain.gain.setTargetAtTime(this.sfxVol, now, 0.03);
    this.ambientGain.gain.setTargetAtTime(this.musicVol * 0.65, now, 0.05);
  }

  setVolume(channel, value) {
    const v = Math.max(0, Math.min(1, value));
    if (channel === 'master') this.masterVol = v;
    else if (channel === 'music') this.musicVol = v;
    else if (channel === 'sfx') this.sfxVol = v;
    this.applyVolumes();
    this.save();
  }

  toggleMute() {
    this.muted = !this.muted;
    this.applyVolumes();
    this.save();
    return this.muted;
  }

  setTheme(themeId) {
    if (!MUSIC_THEMES[themeId]) return;
    if (this.currentTheme === themeId && this.ambientSrc) return;
    this.currentTheme = themeId;
    if (this.unlocked) {
      this.startAmbience(themeId);
      this.startSequencer(themeId);
    }
  }

  createNoiseBuffer(ctx, seconds = 2.0) {
    const sr = ctx.sampleRate;
    const buf = ctx.createBuffer(1, sr * seconds, sr);
    const data = buf.getChannelData(0);
    let seed = 1234567;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 16807) % 2147483647;
      data[i] = ((seed / 1073741824) - 1) * 0.6;
    }
    return buf;
  }

  startAmbience(themeId) {
    if (!this.ctx) return;
    if (this.ambientSrc) {
      try { this.ambientSrc.stop(); } catch {}
      this.ambientSrc = null;
    }
    const cfg = MUSIC_THEMES[themeId];
    const src = this.ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(this.ctx, 2.5);
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = cfg.noiseHz;
    filter.Q.value = 1.6;
    const gain = this.ctx.createGain();
    gain.gain.value = cfg.noiseLevel;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ambientGain);
    src.start();
    this.ambientSrc = src;
    this.ambientFilter = filter;
  }

  startSequencer(themeId) {
    if (this.seqTimer) {
      clearInterval(this.seqTimer);
      this.seqTimer = null;
    }
    if (!this.ctx) return;
    const cfg = MUSIC_THEMES[themeId];
    const stepMs = (60 / cfg.bpm) * 500; // eighth notes
    this.seqTimer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
      const now = this.ctx.currentTime;
      const step = this.seqStep++;
      const deg = cfg.pattern[step % cfg.pattern.length];
      const freq = cfg.root * midiRatio(cfg.scale[deg]) * (step % 16 >= 8 ? 2 : 1);

      // Arpeggiated pulse
      const osc = this.ctx.createOscillator();
      osc.type = cfg.wave;
      osc.frequency.setValueAtTime(freq, now);
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(cfg.filterHz, now);
      flt.frequency.exponentialRampToValueAtTime(Math.max(180, cfg.filterHz * 0.35), now + 0.24);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(flt);
      flt.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.28);

      // Subtle bass drone every 4 steps
      if (step % 4 === 0) {
        const sub = this.ctx.createOscillator();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(cfg.root * 0.5, now);
        const sg = this.ctx.createGain();
        sg.gain.setValueAtTime(0.001, now);
        sg.gain.linearRampToValueAtTime(0.14, now + 0.06);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
        sub.connect(sg);
        sg.connect(this.musicGain);
        sub.start(now);
        sub.stop(now + 0.76);
      }

      // Warm atmospheric chord pad swell every 8 steps
      if (step % 8 === 0 && cfg.chord) {
        const padDur = (stepMs / 1000) * 7.8;
        for (const semi of cfg.chord) {
          const pad = this.ctx.createOscillator();
          pad.type = themeId === 'airgap' ? 'triangle' : 'sine';
          pad.frequency.setValueAtTime(cfg.root * midiRatio(semi), now);
          const pf = this.ctx.createBiquadFilter();
          pf.type = 'lowpass';
          pf.frequency.value = themeId === 'airgap' ? 520 : 900;
          const pg = this.ctx.createGain();
          pg.gain.setValueAtTime(0.0001, now);
          pg.gain.linearRampToValueAtTime(0.042, now + padDur * 0.28);
          pg.gain.exponentialRampToValueAtTime(0.0001, now + padDur);
          pad.connect(pf);
          pf.connect(pg);
          pg.connect(this.musicGain);
          pad.start(now);
          pad.stop(now + padDur + 0.05);
        }
      }
    }, stepMs);
  }

  tone(freqStart, freqEnd, dur, type = 'triangle', gainPeak = 0.2, delay = 0, ctxOverride = null, destOverride = null) {
    const ctx = ctxOverride || this.ctx;
    const dest = destOverride || this.sfxGain;
    if (!ctx || !dest) return;
    if (!ctxOverride && this.muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.015, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noiseBurst(dur, freqHz = 900, gainPeak = 0.16, q = 1.2) {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(this.ctx, Math.max(0.15, dur));
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(freqHz, now);
    flt.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainPeak, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  play(sfx, ctxOverride = null, destOverride = null) {
    if (!ctxOverride && (!this.unlocked || this.muted)) return;
    const t = (a, b, d, w, g, dl = 0) => this.tone(a, b, d, w, g, dl, ctxOverride, destOverride);

    switch (sfx) {
      case 'click': t(680, 920, 0.05, 'sine', 0.12); break;
      case 'place': t(280, 560, 0.12, 'triangle', 0.2); t(560, 840, 0.09, 'sine', 0.12, 0.06); break;
      case 'upgrade': t(330, 660, 0.12, 'triangle', 0.2); t(495, 990, 0.18, 'sine', 0.18, 0.09); break;
      case 'sell': t(520, 260, 0.14, 'triangle', 0.16); break;
      case 'denied': t(190, 120, 0.18, 'sawtooth', 0.14); break;
      case 'nodeIsolate': t(180, 95, 0.24, 'square', 0.14); t(440, 220, 0.18, 'triangle', 0.16, 0.04); break;
      case 'nodeReopen': t(220, 480, 0.22, 'sawtooth', 0.12); break;
      case 'reroute': t(420, 660, 0.14, 'sine', 0.16); t(660, 520, 0.18, 'sine', 0.12, 0.1); break;
      case 'rail': t(920, 240, 0.09, 'sawtooth', 0.11); break;
      case 'pierce': t(1400, 180, 0.28, 'sawtooth', 0.2); t(700, 90, 0.26, 'sine', 0.14); break;
      case 'suppress': t(1100, 540, 0.07, 'square', 0.08); break;
      case 'melee': t(320, 140, 0.08, 'triangle', 0.12); break;
      case 'sandbox': t(520, 880, 0.24, 'sine', 0.14); t(260, 140, 0.22, 'triangle', 0.12); break;
      case 'snare': t(640, 240, 0.22, 'triangle', 0.18); t(880, 440, 0.24, 'sine', 0.12, 0.05); break;
      case 'failover': t(330, 330, 0.3, 'triangle', 0.16); t(440, 440, 0.3, 'sine', 0.14, 0.05); t(660, 880, 0.38, 'sine', 0.16, 0.1); break;
      case 'wormClone': t(520, 780, 0.1, 'sine', 0.09); break;
      case 'flooderRam': t(140, 52, 0.25, 'sawtooth', 0.22); if (!ctxOverride) this.noiseBurst(0.18, 380, 0.18); break;
      case 'trojanReveal': t(760, 1280, 0.12, 'square', 0.14); t(1280, 380, 0.16, 'sawtooth', 0.1); break;
      case 'trojanPayload': t(220, 55, 0.38, 'sawtooth', 0.24); if (!ctxOverride) this.noiseBurst(0.32, 620, 0.22); break;
      case 'encrypt': t(620, 190, 0.22, 'sawtooth', 0.13); break;
      case 'itemDowngrade': t(820, 240, 0.34, 'square', 0.13); break;
      case 'itemRestore': t(380, 760, 0.2, 'sine', 0.16); t(570, 960, 0.22, 'triangle', 0.14, 0.08); break;
      case 'telegraph': t(880, 620, 0.16, 'square', 0.14); t(880, 620, 0.16, 'square', 0.14, 0.24); break;
      case 'bossShock': t(120, 38, 0.55, 'sawtooth', 0.26); if (!ctxOverride) this.noiseBurst(0.45, 280, 0.24); break;
      case 'bossPhase': t(160, 480, 0.48, 'sawtooth', 0.2); t(90, 45, 0.55, 'triangle', 0.22); break;
      case 'waveStart': t(240, 360, 0.22, 'triangle', 0.18); t(360, 480, 0.28, 'sine', 0.16, 0.14); break;
      case 'waveClear': t(392, 392, 0.14, 'triangle', 0.16); t(494, 494, 0.16, 'triangle', 0.16, 0.1); t(587, 784, 0.32, 'sine', 0.18, 0.2); break;
      case 'coreHit': t(150, 72, 0.35, 'sawtooth', 0.26); t(300, 140, 0.25, 'square', 0.16); break;
      case 'victory': [392, 494, 587, 784].forEach((f, i) => t(f, f, 0.35, 'triangle', 0.18, i * 0.12)); break;
      case 'defeat': [293, 261, 220, 164].forEach((f, i) => t(f, f * 0.9, 0.38, 'sawtooth', 0.14, i * 0.15)); break;
      default: break;
    }
  }

  // Silent OfflineAudioContext test used by automated QA to verify synthesized waveforms without playing sound aloud!
  async analyzeSynthOffline(sfx = 'failover') {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return null;
    const octx = new OAC(1, 44100, 44100);
    const g = octx.createGain();
    g.gain.value = 0.8;
    g.connect(octx.destination);
    this.play(sfx, octx, g);
    const buf = await octx.startRendering();
    const d = buf.getChannelData(0);
    let peak = 0;
    let rmsSum = 0;
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > peak) peak = a;
      rmsSum += d[i] * d[i];
    }
    return { sfx, peak, rms: Math.sqrt(rmsSum / d.length), samples: d.length };
  }

  async analyzeMusicOffline(themeId = 'intranet') {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const cfg = MUSIC_THEMES[themeId];
    if (!OAC || !cfg) return null;
    const sr = 22050;
    const octx = new OAC(1, sr * 2, sr);
    const mg = octx.createGain();
    mg.gain.value = 0.7;
    mg.connect(octx.destination);
    const stepSec = (60 / cfg.bpm) * 0.5;
    for (let s = 0; s < 8; s++) {
      const t0 = s * stepSec;
      const deg = cfg.pattern[s % cfg.pattern.length];
      const freq = cfg.root * midiRatio(cfg.scale[deg]);
      const osc = octx.createOscillator();
      osc.type = cfg.wave;
      osc.frequency.setValueAtTime(freq, t0);
      const flt = octx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(cfg.filterHz, t0);
      const g = octx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.18, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
      osc.connect(flt);
      flt.connect(g);
      g.connect(mg);
      osc.start(t0);
      osc.stop(t0 + 0.3);
    }
    const buf = await octx.startRendering();
    const d = buf.getChannelData(0);
    let peak = 0;
    let rmsSum = 0;
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > peak) peak = a;
      rmsSum += d[i] * d[i];
    }
    return { themeId, bpm: cfg.bpm, wave: cfg.wave, peak, rms: Math.sqrt(rmsSum / d.length) };
  }
}
