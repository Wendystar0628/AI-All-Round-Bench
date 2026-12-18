// 音频引擎：内置音色合成（WebAudio），音色图层驱动，声画同步
import { mulberry32, clamp } from '../core/util.js';
import { evalProp } from '../core/eval.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sources = [];
    this.playing = false;
    this.startCtxTime = 0;
    this.startProjTime = 0;
    this.noiseBuffer = null;
  }

  ensure() {
    if (this.ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.8;
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.master.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      // 确定性噪声缓冲
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      const rng = mulberry32(12345);
      for (let i = 0; i < len; i++) data[i] = rng() * 2 - 1;
      this.noiseBuffer = buf;
      return true;
    } catch (e) {
      console.warn('音频初始化失败', e);
      return false;
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  level() {
    if (!this.analyser) return 0;
    const arr = new Uint8Array(this.analyser.fftSize);
    this.analyser.getByteTimeDomainData(arr);
    let sum = 0;
    for (const v of arr) { const d = (v - 128) / 128; sum += d * d; }
    return Math.sqrt(sum / arr.length);
  }

  parseTriggers(str) {
    if (!str) return [];
    return String(str).split(/[,，\s]+/).map(s => parseFloat(s)).filter(v => !isNaN(v));
  }

  // 从 fromTime 开始播放工程声音
  play(store, fromTime) {
    if (!this.ensure()) return;
    this.resume();
    this.stop();
    const comp = store.activeComp;
    if (!comp) return;
    this.playing = true;
    this.startCtxTime = this.ctx.currentTime + 0.06;
    this.startProjTime = fromTime;
    const ctx = store.evalCtx;
    for (const layer of comp.layers) {
      if (layer.type !== 'audio' || !layer.visible) continue;
      if (fromTime >= layer.outPoint) continue;
      const synth = evalProp(ctx, comp, layer, 'audio.synth', fromTime) || 'pad';
      const freq = evalProp(ctx, comp, layer, 'audio.freq', fromTime) ?? 220;
      const gain = evalProp(ctx, comp, layer, 'audio.gain', fromTime) ?? 0.4;
      const attack = evalProp(ctx, comp, layer, 'audio.attack', fromTime) ?? 0.01;
      const decay = evalProp(ctx, comp, layer, 'audio.decay', fromTime) ?? 0.4;
      const filterFreq = evalProp(ctx, comp, layer, 'audio.filterFreq', fromTime) ?? 1200;
      const triggers = this.parseTriggers(evalProp(ctx, comp, layer, 'audio.triggers', fromTime) || '');
      const oneShot = ['clang', 'whoosh', 'pluck'].includes(synth);
      if (oneShot) {
        const times = triggers.length ? triggers : [layer.inPoint];
        for (const tt of times) {
          if (tt < fromTime - 0.01 || tt >= layer.outPoint) continue;
          const when = this.startCtxTime + (tt - fromTime);
          this.scheduleSynth(synth, when, { freq, gain, attack, decay, filterFreq, duration: Math.min(decay * 2 + attack, layer.outPoint - tt) });
        }
      } else {
        const start = Math.max(layer.inPoint, fromTime);
        if (start >= layer.outPoint) continue;
        const when = this.startCtxTime + (start - fromTime);
        const dur = layer.outPoint - start;
        this.scheduleSynth(synth, when, { freq, gain, attack, decay, filterFreq, duration: dur });
      }
    }
  }

  stop() {
    this.playing = false;
    for (const s of this.sources) {
      try { s.stop ? s.stop() : s.disconnect(); } catch (e) {}
      try { s.disconnect(); } catch (e) {}
    }
    this.sources = [];
  }

  // 播放中跳转时重新调度
  resync(store, time) {
    if (!this.playing) return;
    const expected = this.startProjTime + (this.ctx.currentTime - this.startCtxTime);
    if (Math.abs(time - expected) > 0.15) {
      this.play(store, time);
    }
  }

  preview(layer) {
    if (!this.ensure()) return;
    this.resume();
    const synth = layer.audio.synth.value;
    const params = {
      freq: layer.audio.freq.value, gain: layer.audio.gain.value,
      attack: layer.audio.attack.value, decay: layer.audio.decay.value,
      filterFreq: layer.audio.filterFreq.value, duration: 1.2,
    };
    this.scheduleSynth(synth, this.ctx.currentTime + 0.03, params);
  }

  track(node) {
    this.sources.push(node);
    return node;
  }

  envGain(when, attack, decay, peak, sustain = false, duration = 1) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + Math.max(0.001, attack));
    if (sustain) {
      g.gain.setValueAtTime(peak, when + Math.max(0.001, duration - 0.3));
      g.gain.linearRampToValueAtTime(0.0001, when + duration);
    } else {
      g.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(0.02, attack + decay));
    }
    return g;
  }

  noiseSource(when, duration) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.start(when);
    src.stop(when + duration + 0.1);
    return this.track(src);
  }

  scheduleSynth(synth, when, p) {
    const ctx = this.ctx;
    const dur = Math.max(0.05, p.duration || 1);
    switch (synth) {
      case 'pad': {
        const g = this.envGain(when, Math.max(0.05, p.attack), p.decay, p.gain * 0.5, true, dur);
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = p.filterFreq;
        filt.Q.value = 2;
        // 缓慢滤波摆动
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.13;
        const lfoGain = ctx.createGain();
        lfoGain.gain.value = p.filterFreq * 0.4;
        lfo.connect(lfoGain); lfoGain.connect(filt.frequency);
        lfo.start(when); lfo.stop(when + dur + 0.2);
        this.track(lfo);
        for (const det of [1, 1.005, 0.994]) {
          const o = ctx.createOscillator();
          o.type = 'sawtooth';
          o.frequency.value = p.freq * det;
          o.connect(filt);
          o.start(when); o.stop(when + dur + 0.2);
          this.track(o);
        }
        filt.connect(g); g.connect(this.master);
        break;
      }
      case 'clang': {
        //噪声瞬态
        const n = this.noiseSource(when, 0.3);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = Math.min(16000, p.freq * 6);
        bp.Q.value = 6;
        const ng = this.envGain(when, 0.002, 0.12, p.gain * 0.5);
        n.connect(bp); bp.connect(ng); ng.connect(this.master);
        // 非谐分音
        const ratios = [1, 2.76, 5.40, 8.93];
        ratios.forEach((r, i) => {
          const o = ctx.createOscillator();
          o.type = 'sine';
          o.frequency.value = p.freq * r;
          const g = this.envGain(when, 0.002, p.decay * (1 - i * 0.18), p.gain * 0.32 / (i + 1));
          o.connect(g); g.connect(this.master);
          o.start(when); o.stop(when + p.decay + 0.2);
          this.track(o);
        });
        // 低频撞击
        const thump = ctx.createOscillator();
        thump.type = 'sine';
        thump.frequency.setValueAtTime(p.freq * 0.5, when);
        thump.frequency.exponentialRampToValueAtTime(p.freq * 0.25, when + 0.15);
        const tg = this.envGain(when, 0.003, 0.18, p.gain * 0.7);
        thump.connect(tg); tg.connect(this.master);
        thump.start(when); thump.stop(when + 0.3);
        this.track(thump);
        break;
      }
      case 'whoosh': {
        const n = this.noiseSource(when, dur + 0.1);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 1.5;
        bp.frequency.setValueAtTime(p.filterFreq * 0.3, when);
        bp.frequency.exponentialRampToValueAtTime(p.filterFreq * 2.2, when + dur * 0.55);
        bp.frequency.exponentialRampToValueAtTime(p.filterFreq * 0.4, when + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(p.gain, when + dur * 0.55);
        g.gain.linearRampToValueAtTime(0.0001, when + dur);
        n.connect(bp); bp.connect(g); g.connect(this.master);
        break;
      }
      case 'crackle': {
        const n = this.noiseSource(when, dur + 0.1);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = p.filterFreq;
        // 随机增益包络（确定性种子）
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        const rng = mulberry32(777);
        const steps = Math.floor(dur * 30);
        for (let i = 0; i < steps; i++) {
          const t = when + (i / steps) * dur;
          const spike = rng() < 0.3 ? rng() * p.gain : p.gain * 0.08;
          g.gain.linearRampToValueAtTime(Math.max(0.0001, spike), t);
        }
        g.gain.linearRampToValueAtTime(0.0001, when + dur);
        n.connect(hp); hp.connect(g); g.connect(this.master);
        break;
      }
      case 'hiss': {
        const n = this.noiseSource(when, dur + 0.1);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(p.filterFreq, when);
        lp.frequency.exponentialRampToValueAtTime(Math.max(80, p.filterFreq * 0.15), when + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(p.gain, when + Math.max(0.05, p.attack));
        g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
        n.connect(lp); lp.connect(g); g.connect(this.master);
        break;
      }
      case 'pluck': {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(p.freq, when);
        o.frequency.exponentialRampToValueAtTime(p.freq * 0.94, when + p.decay);
        const g = this.envGain(when, 0.002, p.decay, p.gain);
        o.connect(g); g.connect(this.master);
        o.start(when); o.stop(when + p.decay + 0.1);
        this.track(o);
        break;
      }
    }
  }
}
