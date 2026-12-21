// Multi-Voice Web Audio API Procedural Soundscape, Dynamic Music (3 Distinct Map Themes + Boss Escalation) & Battle SFX.
// 100% offline & file:// compatible, zero external audio files, respects Chrome autoplay policy.

export const THEME_CONFIGS = {
  menu: {
    bpm: 94,
    bass: [55, 0, 55, 0, 49, 0, 52, 0, 55, 0, 65.41, 0, 58.27, 0, 52, 0],
    padChords: [
      [110, 164.81, 220],
      [98, 146.83, 196],
    ],
    arp: [220, 261.63, 329.63, 392, 329.63, 261.63, 246.94, 293.66],
    wave: 'triangle',
    kickSteps: [0, 8],
    snareSteps: [],
  },
  intranet: {
    // Map 1: Crisp corporate cyber-ops D Dorian pulse
    bpm: 114,
    bass: [73.42, 0, 73.42, 73.42, 65.41, 0, 82.41, 0, 73.42, 0, 87.31, 0, 82.41, 0, 65.41, 0],
    padChords: [
      [146.83, 220, 261.63],
      [130.81, 196, 246.94],
    ],
    arp: [293.66, 349.23, 440, 523.25, 440, 392, 349.23, 329.63],
    wave: 'triangle',
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
  },
  backbone: {
    // Map 2: Expansive flowing F Minor / Pentatonic data-river synthwave
    bpm: 118,
    bass: [87.31, 0, 87.31, 0, 65.41, 0, 77.78, 87.31, 69.3, 0, 69.3, 0, 77.78, 0, 87.31, 0],
    padChords: [
      [174.61, 207.65, 261.63],
      [138.59, 174.61, 233.08],
    ],
    arp: [349.23, 415.3, 523.25, 622.25, 523.25, 466.16, 415.3, 349.23],
    wave: 'sine',
    kickSteps: [0, 6, 8, 14],
    snareSteps: [4, 12],
  },
  airgap: {
    // Map 3: Tense pressurized industrial C Phrygian ostinato
    bpm: 124,
    bass: [65.41, 65.41, 0, 69.3, 65.41, 0, 58.27, 61.74, 65.41, 0, 69.3, 65.41, 58.27, 0, 61.74, 65.41],
    padChords: [
      [130.81, 138.59, 196],
      [116.54, 138.59, 174.61],
    ],
    arp: [261.63, 277.18, 392, 311.13, 261.63, 277.18, 233.08, 392],
    wave: 'sawtooth',
    kickSteps: [0, 3, 8, 10, 14],
    snareSteps: [4, 12],
  },
};

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.unlocked = false;
    this.muted = false;
    this.masterVol = 0.65;
    this.bgmVol = 0.42;
    this.sfxVol = 0.72;

    this.compressor = null;
    this.masterGain = null;
    this.bgmGain = null;
    this.sfxGain = null;

    this.currentTheme = null;
    this.bossIntensity = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.ambientNodes = [];
    this.lastSfxAt = new Map();
    this.silentExport = false;
  }

  initWithContext(audioCtx) {
    this.ctx = audioCtx;
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 6;
    this.compressor.attack.value = 0.005;
    this.compressor.release.value = 0.14;

    this.masterGain = this.ctx.createGain();
    this.bgmGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();

    this.bgmGain.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);
    this.masterGain.connect(this.compressor);
    this.compressor.connect(this.ctx.destination);
    this.applyVolumes();
  }

  unlock() {
    if (this.silentExport) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.initWithContext(new AC());
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
    if (this.currentTheme && !this.bgmTimer) {
      this.startThemeLoop(this.currentTheme);
    }
  }

  applyVolumes() {
    if (!this.masterGain || !this.ctx) return;
    const m = this.muted ? 0 : this.masterVol;
    const now = this.ctx.currentTime;
    if (typeof this.masterGain.gain.setTargetAtTime === 'function') {
      this.masterGain.gain.setTargetAtTime(m, now, 0.03);
      this.bgmGain.gain.setTargetAtTime(this.bgmVol, now, 0.03);
      this.sfxGain.gain.setTargetAtTime(this.sfxVol, now, 0.03);
    } else {
      this.masterGain.gain.value = m;
      this.bgmGain.gain.value = this.bgmVol;
      this.sfxGain.gain.value = this.sfxVol;
    }
  }

  setMuted(flag) {
    this.muted = !!flag;
    this.applyVolumes();
  }

  setVolumes({ master, bgm, sfx }) {
    if (master !== undefined) this.masterVol = master;
    if (bgm !== undefined) this.bgmVol = bgm;
    if (sfx !== undefined) this.sfxVol = sfx;
    this.applyVolumes();
  }

  setBossIntensity(active) {
    this.bossIntensity = !!active;
  }

  setTheme(themeName) {
    if (this.currentTheme === themeName && this.bgmTimer) return;
    this.stopTheme();
    this.currentTheme = themeName;
    if (this.unlocked && !this.silentExport && themeName) {
      this.startThemeLoop(themeName);
    }
  }

  stopTheme() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    for (const node of this.ambientNodes) {
      try {
        node.stop?.();
        node.disconnect?.();
      } catch {}
    }
    this.ambientNodes = [];
  }

  triggerMusicStep(themeName, step, atTime = null) {
    const cfg = THEME_CONFIGS[themeName] || THEME_CONFIGS.intranet;
    const t = atTime !== null ? atTime : this.ctx.currentTime;
    const idx16 = step % 16;

    // 1. Sub & Synth Bassline
    const bassFreq = cfg.bass[idx16];
    if (bassFreq > 0) {
      this.playToneAt(t, bassFreq, 'sawtooth', 0.13, 0.24, this.bgmGain, this.bossIntensity ? 540 : 340);
      if (this.bossIntensity) {
        this.playToneAt(t, bassFreq * 2, 'square', 0.045, 0.12, this.bgmGain, 900);
      }
    }

    // 2. Warm evolving harmonic pad every 8 steps
    if (idx16 % 8 === 0) {
      const chord = cfg.padChords[(step >> 3) % cfg.padChords.length];
      for (const f of chord) {
        this.playToneAt(t, f, 'triangle', 0.028, 1.4, this.bgmGain, themeName === 'airgap' ? 620 : 1150);
      }
    }

    // 3. Signature Map Arpeggio
    const arpFreq = cfg.arp[(step + (step >> 3)) % cfg.arp.length];
    if (step % 2 === 0 || themeName === 'backbone' || this.bossIntensity) {
      this.playToneAt(
        t,
        arpFreq,
        cfg.wave,
        this.bossIntensity ? 0.068 : 0.052,
        0.26,
        this.bgmGain,
        themeName === 'airgap' ? 980 : 1950
      );
    }

    // 4. Electronic Kick / Snare / Telemetry Hi-Hat
    if (themeName !== 'menu') {
      if (cfg.kickSteps.includes(idx16)) {
        this.playToneAt(t, 128, 'sine', 0.16, 0.14, this.bgmGain, 320, 42);
      }
      if (cfg.snareSteps.includes(idx16)) {
        this.playNoiseAt(t, 0.09, 0.042, 1600, this.bgmGain);
      }
      if (idx16 % 2 === 1 || this.bossIntensity) {
        this.playNoiseAt(t, 0.028, 0.02, 6800, this.bgmGain);
      }
    }
  }

  startThemeLoop(themeName) {
    if (!this.ctx || this.silentExport) return;
    this.stopTheme();
    this.bgmStep = 0;

    this.startAmbientBed(themeName);

    const cfg = THEME_CONFIGS[themeName] || THEME_CONFIGS.intranet;
    const stepMs = Math.round((60 / cfg.bpm / 2) * 1000);

    this.bgmTimer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.muted || this.silentExport) return;
      this.triggerMusicStep(themeName, this.bgmStep);
      this.bgmStep++;
    }, stepMs);
  }

  startAmbientBed(themeName, startAt = null) {
    const t = startAt !== null ? startAt : this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    // Procedural brown/pink ambient airflow texture (deterministic LCG so OfflineAudio tests are reproducible!)
    const nLen = Math.floor(this.ctx.sampleRate * 2);
    const nBuf = this.ctx.createBuffer(1, nLen, this.ctx.sampleRate);
    const nData = nBuf.getChannelData(0);
    let lastOut = 0;
    let seed = 0x1234567;
    for (let i = 0; i < nLen; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      lastOut = (lastOut + 0.03 * white) / 1.03;
      nData[i] = lastOut * 2.4;
    }
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = nBuf;
    noiseSrc.loop = true;
    const noiseFilter = this.ctx.createBiquadFilter();
    const noiseGain = this.ctx.createGain();

    if (themeName === 'intranet') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(73.42, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(190, t);
      g.gain.setValueAtTime(0.052, t);

      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(360, t);
      noiseFilter.Q.value = 1.4;
      noiseGain.gain.setValueAtTime(0.034, t);
    } else if (themeName === 'backbone') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(87.31, t);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(240, t);
      g.gain.setValueAtTime(0.056, t);

      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(640, t);
      noiseFilter.Q.value = 1.7;
      noiseGain.gain.setValueAtTime(0.062, t);

      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.setValueAtTime(0.2, t);
      lfoGain.gain.setValueAtTime(280, t);
      lfo.connect(lfoGain);
      lfoGain.connect(noiseFilter.frequency);
      lfo.start(t);
      this.ambientNodes.push(lfo, lfoGain);
    } else if (themeName === 'airgap') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(55.0, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(140, t);
      g.gain.setValueAtTime(0.058, t);

      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.setValueAtTime(230, t);
      noiseGain.gain.setValueAtTime(0.044, t);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(65.4, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(150, t);
      g.gain.setValueAtTime(0.042, t);
      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.setValueAtTime(280, t);
      noiseGain.gain.setValueAtTime(0.024, t);
    }

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.bgmGain);
    osc.start(t);

    noiseSrc.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.bgmGain);
    noiseSrc.start(t);

    this.ambientNodes.push(osc, filter, g, noiseSrc, noiseFilter, noiseGain);
  }

  canPlay(tag, minGapMs = 60) {
    if (!this.ctx || (this.ctx.state && this.ctx.state !== 'running') || this.muted || this.silentExport) return false;
    const now = performance.now();
    const prev = this.lastSfxAt.get(tag) || 0;
    if (now - prev < minGapMs) return false;
    this.lastSfxAt.set(tag, now);
    return true;
  }

  playTone(freq, type, vol, dur, dest = this.sfxGain, cutoff = 4000, freqEnd = null) {
    this.playToneAt(this.ctx.currentTime, freq, type, vol, dur, dest, cutoff, freqEnd);
  }

  playToneAt(t, freq, type, vol, dur, dest = this.sfxGain, cutoff = 4000, freqEnd = null) {
    const osc = this.ctx.createOscillator();
    const flt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    }
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(cutoff, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.012, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(flt);
    flt.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  playNoise(dur, vol, highpass = 1200, dest = this.sfxGain) {
    this.playNoiseAt(this.ctx.currentTime, dur, vol, highpass, dest);
  }

  playNoiseAt(t, dur, vol, highpass = 1200, dest = this.sfxGain) {
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'highpass';
    flt.frequency.value = highpass;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(flt);
    flt.connect(g);
    g.connect(dest);
    src.start(t);
  }

  // ==================== UI & GAMEPLAY SFX ====================

  playUI(kind) {
    if (!this.canPlay(`ui_${kind}`, 45)) return;
    const t = this.ctx.currentTime;
    if (kind === 'click') {
      this.playToneAt(t, 740, 'triangle', 0.11, 0.055, this.sfxGain, 3200, 1020);
    } else if (kind === 'hover') {
      this.playToneAt(t, 560, 'sine', 0.04, 0.03, this.sfxGain, 2000, 640);
    } else if (kind === 'reject') {
      this.playToneAt(t, 210, 'sawtooth', 0.15, 0.13, this.sfxGain, 900, 140);
      this.playToneAt(t + 0.09, 150, 'sawtooth', 0.14, 0.14, this.sfxGain, 800, 105);
    } else if (kind === 'deploy') {
      this.playToneAt(t, 320, 'triangle', 0.15, 0.11, this.sfxGain, 2600, 640);
      this.playToneAt(t + 0.06, 640, 'sine', 0.13, 0.14, this.sfxGain, 3400, 880);
    } else if (kind === 'upgrade') {
      this.playToneAt(t, 440, 'triangle', 0.14, 0.12, this.sfxGain, 3200, 660);
      this.playToneAt(t + 0.08, 660, 'triangle', 0.15, 0.16, this.sfxGain, 3600, 990);
      this.playToneAt(t + 0.16, 880, 'sine', 0.12, 0.2, this.sfxGain, 4200, 1320);
    }
  }

  handleEngineEvent(ev) {
    if (!this.ctx || this.silentExport || this.muted) return;
    const t = this.ctx.currentTime;

    switch (ev.type) {
      case 'tower_deployed':
        this.playUI('deploy');
        break;
      case 'tower_upgraded':
        this.playUI('upgrade');
        break;
      case 'action_rejected':
        this.playUI('reject');
        break;
      case 'node_isolated':
        if (this.canPlay('node_iso', 100)) {
          this.playToneAt(t, 180, 'sawtooth', 0.2, 0.18, this.sfxGain, 1100, 90);
          this.playToneAt(t + 0.04, 520, 'triangle', 0.14, 0.22, this.sfxGain, 2500, 820);
        }
        break;
      case 'node_bypass_open':
        if (this.canPlay('node_open', 100)) {
          this.playToneAt(t, 440, 'sawtooth', 0.2, 0.26, this.sfxGain, 1600, 110);
          this.playNoiseAt(t, 0.18, 0.15, 900);
        }
        break;
      case 'route_changed':
        if (this.canPlay('route', 160)) {
          this.playToneAt(t, 380, 'sine', 0.12, 0.24, this.sfxGain, 2800, 720);
          this.playToneAt(t + 0.06, 570, 'triangle', 0.08, 0.2, this.sfxGain, 3200, 960);
        }
        break;
      case 'tower_fire':
        if (this.canPlay('ic_fire', 70)) {
          this.playToneAt(t, ev.branch === 'suppress' ? 920 : 680, 'triangle', 0.08, 0.08, this.sfxGain, 3000, 280);
        }
        break;
      case 'rail_beam':
        if (this.canPlay('rail', 85)) {
          this.playToneAt(t, 1220, 'sawtooth', 0.14, 0.18, this.sfxGain, 3800, 200);
          this.playNoiseAt(t, 0.08, 0.08, 2200);
        }
        break;
      case 'sandbox_pulse':
        if (this.canPlay('sb_pulse', 120)) {
          this.playToneAt(t, 320, 'sine', 0.11, 0.22, this.sfxGain, 1600, 115);
        }
        break;
      case 'heal_beam':
        if (this.canPlay('heal', 180)) {
          this.playToneAt(t, 587.33, 'sine', 0.075, 0.18, this.sfxGain, 2600, 783.99);
        }
        break;
      case 'honeypot_lure':
        if (this.canPlay('hp_lure', 260)) {
          this.playToneAt(t, 880, 'sine', 0.065, 0.14, this.sfxGain, 3400, 1174.66);
        }
        break;
      case 'encrypt_resisted':
        if (this.canPlay('enc_res', 180)) {
          this.playToneAt(t, 980, 'triangle', 0.1, 0.12, this.sfxGain, 3800, 1480);
        }
        break;
      case 'melee_strike':
        if (this.canPlay('melee', 80)) {
          this.playToneAt(t, 240, 'square', 0.07, 0.07, this.sfxGain, 1200, 110);
        }
        break;
      case 'firewall_shockwave':
        if (this.canPlay('fw_shock', 140)) {
          this.playToneAt(t, 220, 'sawtooth', 0.16, 0.24, this.sfxGain, 1100, 72);
          this.playNoiseAt(t, 0.1, 0.07, 1400);
        }
        break;
      case 'worm_split':
        if (this.canPlay('wsplit', 120)) {
          this.playToneAt(t, 520, 'triangle', 0.09, 0.1, this.sfxGain, 2400, 780);
        }
        break;
      case 'enemy_ranged_fire':
        if (this.canPlay('erange', 120)) {
          this.playToneAt(t, 480, 'sawtooth', 0.09, 0.14, this.sfxGain, 1500, 230);
        }
        break;
      case 'node_bashed':
        if (this.canPlay('bash', 130)) {
          this.playToneAt(t, 130, 'sawtooth', 0.2, 0.18, this.sfxGain, 650, 50);
          this.playNoiseAt(t, 0.1, 0.12, 600);
        }
        break;
      case 'tower_damaged':
        if (this.canPlay('tdmg', 140)) {
          this.playToneAt(t, 190, 'triangle', 0.07, 0.08, this.sfxGain, 950, 95);
        }
        break;
      case 'tower_encrypted':
        if (this.canPlay('enc', 160)) {
          this.playToneAt(t, 640, 'sawtooth', 0.12, 0.22, this.sfxGain, 1800, 210);
        }
        break;
      case 'enemy_revealed':
        if (this.canPlay('rev', 120)) {
          this.playToneAt(t, 760, 'sine', 0.12, 0.16, this.sfxGain, 3400, 1180);
        }
        break;
      case 'trojan_payload_blast':
        if (this.canPlay('blast', 120)) {
          this.playToneAt(t, 140, 'sawtooth', 0.24, 0.34, this.sfxGain, 900, 42);
          this.playNoiseAt(t, 0.24, 0.19, 400);
        }
        break;
      case 'tower_withdrawn':
        if (this.canPlay('withdraw', 80)) {
          this.playToneAt(t, 580, 'triangle', 0.12, 0.14, this.sfxGain, 2400, 260);
        }
        break;
      case 'wave_started':
        if (this.canPlay('wave_start', 200)) {
          if (ev.isBossWave || ev.isSurgeWave) {
            this.playToneAt(t, 165, 'sawtooth', 0.2, 0.28, this.sfxGain, 1100, 130);
            this.playToneAt(t + 0.16, 220, 'sawtooth', 0.2, 0.34, this.sfxGain, 1400, 165);
          } else {
            this.playToneAt(t, 392, 'triangle', 0.12, 0.14, this.sfxGain, 2600, 523.25);
          }
        }
        break;
      case 'wave_cleared':
        if (this.canPlay('wave_clear', 200)) {
          this.playToneAt(t, 523.25, 'sine', 0.12, 0.14, this.sfxGain, 3200);
          this.playToneAt(t + 0.11, 783.99, 'sine', 0.14, 0.24, this.sfxGain, 3600);
        }
        break;
      case 'packager_shield':
        if (this.canPlay('pkg_sh', 150)) {
          this.playToneAt(t, 698.46, 'sine', 0.08, 0.16, this.sfxGain, 3000, 932.33);
        }
        break;
      case 'node_intel_harvest':
        if (this.canPlay('intel_tick', 260)) {
          this.playToneAt(t, 880, 'sine', 0.06, 0.1, this.sfxGain, 3600, 1174.66);
        }
        break;
      case 'skill_repair_failover':
        if (this.canPlay('skill', 120)) {
          this.playToneAt(t, 523.25, 'sine', 0.15, 0.18, this.sfxGain, 3400, 659.25);
          this.playToneAt(t + 0.085, 783.99, 'triangle', 0.15, 0.28, this.sfxGain, 3800, 1046.5);
        }
        break;
      case 'skill_sandbox_scan':
        if (this.canPlay('skill', 120)) {
          this.playToneAt(t, 320, 'sine', 0.15, 0.32, this.sfxGain, 3200, 1480);
          this.playNoiseAt(t, 0.12, 0.07, 2400);
        }
        break;
      case 'skill_honeypot_entrap':
        if (this.canPlay('skill', 120)) {
          this.playToneAt(t, 640, 'sawtooth', 0.14, 0.2, this.sfxGain, 1800, 260);
          this.playToneAt(t + 0.08, 340, 'triangle', 0.14, 0.22, this.sfxGain, 2200, 510);
        }
        break;
      case 'tower_skill':
        if (this.canPlay('skill', 120)) {
          this.playToneAt(t, 440, 'triangle', 0.15, 0.22, this.sfxGain, 3200, 880);
          this.playToneAt(t + 0.09, 660, 'sine', 0.14, 0.26, this.sfxGain, 3600, 1050);
        }
        break;
      case 'item_used':
        if (this.canPlay('item', 100)) {
          if (ev.itemId === 'isolator') {
            this.playToneAt(t, 155, 'sawtooth', 0.19, 0.18, this.sfxGain, 1000, 82);
            this.playToneAt(t + 0.065, 760, 'triangle', 0.13, 0.14, this.sfxGain, 3200, 920);
          } else if (ev.itemId === 'downgrade') {
            this.playToneAt(t, 880, 'triangle', 0.14, 0.26, this.sfxGain, 2400, 310);
            this.playNoiseAt(t, 0.14, 0.09, 1800);
          } else if (ev.itemId === 'restore') {
            this.playToneAt(t, 523.25, 'sine', 0.14, 0.14, this.sfxGain, 3200);
            this.playToneAt(t + 0.075, 659.25, 'sine', 0.14, 0.16, this.sfxGain, 3400);
            this.playToneAt(t + 0.15, 783.99, 'sine', 0.15, 0.24, this.sfxGain, 3800);
          } else {
            this.playToneAt(t, 480, 'triangle', 0.15, 0.22, this.sfxGain, 2800, 760);
          }
        }
        break;
      case 'boss_terrain_changed':
      case 'boss_routing_storm':
      case 'boss_impact':
        if (this.canPlay('boss_fx', 180)) {
          this.playToneAt(t, 105, 'sawtooth', 0.24, 0.36, this.sfxGain, 750, 38);
          this.playNoiseAt(t, 0.24, 0.17, 450);
        }
        break;
      case 'enemy_killed':
        if (this.canPlay('kill', 55)) {
          this.playToneAt(t, ev.isBoss ? 140 : 380, 'triangle', ev.isBoss ? 0.26 : 0.08, ev.isBoss ? 0.55 : 0.1, this.sfxGain, 2200, 90);
        }
        break;
      case 'tower_destroyed':
        if (this.canPlay('tdestroy', 120)) {
          this.playToneAt(t, 170, 'sawtooth', 0.22, 0.35, this.sfxGain, 950, 45);
          this.playNoiseAt(t, 0.24, 0.17, 500);
        }
        break;
      case 'boss_warning':
      case 'boss_phase':
      case 'boss_spawned':
        if (this.canPlay('boss_alarm', 250)) {
          this.playToneAt(t, 220, 'sawtooth', 0.2, 0.28, this.sfxGain, 1200, 165);
          this.playToneAt(t + 0.18, 196, 'sawtooth', 0.2, 0.36, this.sfxGain, 1200, 125);
        }
        break;
      case 'core_breached':
        if (this.canPlay('breach', 160)) {
          this.playToneAt(t, 300, 'square', 0.2, 0.26, this.sfxGain, 1400, 120);
        }
        break;
      case 'game_over':
        if (ev.victory) {
          this.playToneAt(t, 523.25, 'triangle', 0.18, 0.22, this.sfxGain, 3200);
          this.playToneAt(t + 0.14, 659.25, 'triangle', 0.18, 0.24, this.sfxGain, 3200);
          this.playToneAt(t + 0.28, 783.99, 'triangle', 0.22, 0.45, this.sfxGain, 3600);
        } else {
          this.playToneAt(t, 260, 'sawtooth', 0.2, 0.3, this.sfxGain, 1000, 180);
          this.playToneAt(t + 0.22, 180, 'sawtooth', 0.2, 0.48, this.sfxGain, 800, 85);
        }
        break;
    }
  }

  // Silent programmatic OfflineAudioContext diagnostic renderer for waveform/spectrum verification!
  static async renderOfflineDiagnostic(themeName, durationSec = 2.0, bossMode = false) {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return null;
    const sr = 22050;
    const off = new OAC(1, Math.floor(sr * durationSec), sr);
    const eng = new SoundEngine();
    eng.initWithContext(off);
    eng.bossIntensity = bossMode;
    eng.startAmbientBed(themeName, 0);
    const cfg = THEME_CONFIGS[themeName] || THEME_CONFIGS.intranet;
    const stepSec = 60 / cfg.bpm / 2;
    let step = 0;
    for (let t = 0; t < durationSec - 0.05; t += stepSec) {
      eng.triggerMusicStep(themeName, step++, t);
    }
    const buf = await off.startRendering();
    const ch = buf.getChannelData(0);
    let peak = 0;
    let sumSq = 0;
    let clipped = 0;
    for (let i = 0; i < ch.length; i++) {
      const a = Math.abs(ch[i]);
      if (a > peak) peak = a;
      if (a >= 0.999) clipped++;
      sumSq += ch[i] * ch[i];
    }
    const rms = Math.sqrt(sumSq / ch.length);
    return { themeName, bossMode, samples: ch.length, peak: Number(peak.toFixed(4)), rms: Number(rms.toFixed(4)), clipped };
  }
}
