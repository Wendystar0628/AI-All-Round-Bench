/* 声音：音色图层用内置合成器生成配乐与音效（Web Audio），播放时与画面时钟同步 */
(function () {
  'use strict';
  const AE = window.AE, M = AE.Model;
  const S = (AE.Sound = {});
  let ctx = null, master = null, analyser = null, comp = null, noiseBuf = null, live = [];
  const v = M.v;
  S.WAVES = { sine: '正弦', triangle: '三角', sawtooth: '锯齿', square: '方波', noise: '噪声', metal: '金属', bell: '钟琴', drum: '鼓', whoosh: '呼啸' };
  S.init = () => {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.7;
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.2;
      analyser = ctx.createAnalyser(); analyser.fftSize = 512;
      master.connect(comp); comp.connect(analyser); analyser.connect(ctx.destination);
      const len = ctx.sampleRate * 2, d = ctx.createBuffer(1, len, ctx.sampleRate).getChannelData(0), rnd = AE.U.rng(12345);
      for (let i = 0; i < len; i++) d[i] = rnd() * 2 - 1;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate); noiseBuf.copyToChannel(d, 0);
      return true;
    } catch (e) { ctx = null; return false; }
  };
  S.resume = () => { if (S.init() && ctx.state === 'suspended') ctx.resume(); };
  S.ctx = () => ctx;
  S.ready = () => !!ctx && ctx.state === 'running';
  const hz = (note) => 220 * Math.pow(2, note / 12);
  // 包络值（0..1）：用于显示电平
  function envAt(voice, t, dur) {
    const a = Math.max(0.001, voice.attack), d = Math.max(0.001, voice.decay), s = Math.max(0, Math.min(1, voice.sustain)), r = Math.max(0.005, voice.release);
    if (t < 0) return 0;
    if (t < a) return t / a;
    if (t < a + d) return 1 - (1 - s) * ((t - a) / d);
    if (t < dur) return s;
    const k = (t - dur) / r;
    return k >= 1 ? 0 : s * (1 - k);
  }
  S.envAt = envAt;
  // 合成一个音符事件
  function playEvent(layer, voice, ev, at, vol) {
    const dur = Math.max(0.02, ev.dur), total = dur + Math.max(0.005, voice.release) + 0.05;
    const g = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const peak = Math.max(0.0001, (ev.vel === undefined ? 0.8 : ev.vel) * vol);
    const a = Math.max(0.001, voice.attack), d = Math.max(0.001, voice.decay), s = Math.max(0, Math.min(1, voice.sustain)), r = Math.max(0.005, voice.release);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + a);
    g.gain.linearRampToValueAtTime(Math.max(0.0001, peak * s), at + a + d);
    g.gain.setValueAtTime(Math.max(0.0001, peak * s), at + Math.max(dur, a + d));
    g.gain.linearRampToValueAtTime(0, at + Math.max(dur, a + d) + r);
    let out = g;
    if (pan) { pan.pan.value = Math.max(-1, Math.min(1, voice.pan / 100)); g.connect(pan); out = pan; }
    out.connect(master);
    const nodes = [g], stopAt = at + total;
    const note = (ev.note || 0) + (voice.pitch || 0), f = hz(note);
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = Math.max(40, voice.cutoff || 8000); filt.Q.value = 0.7;
    const w = voice.wave;
    const osc = (type, freq, gainV, dest) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; const og = ctx.createGain(); og.gain.value = gainV; o.connect(og); og.connect(dest); o.start(at); o.stop(stopAt); nodes.push(o, og); return o; };
    if (w === 'noise' || w === 'whoosh') {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const bp = ctx.createBiquadFilter();
      if (w === 'whoosh') { bp.type = 'bandpass'; bp.Q.value = 1.2; bp.frequency.setValueAtTime(250, at); bp.frequency.exponentialRampToValueAtTime(2600, at + dur * 0.8); bp.frequency.exponentialRampToValueAtTime(500, at + dur + r); }
      else { bp.type = 'lowpass'; bp.frequency.value = Math.max(40, voice.cutoff || 8000); }
      src.connect(bp); bp.connect(g); src.start(at); src.stop(stopAt); nodes.push(src, bp);
    } else if (w === 'metal') {
      const car = ctx.createOscillator(); car.type = 'sine'; car.frequency.value = f;
      const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.value = f * (voice.fmRatio || 1.41);
      const mg = ctx.createGain(); mg.gain.setValueAtTime(f * (voice.fm || 2), at); mg.gain.exponentialRampToValueAtTime(Math.max(1, f * 0.05), at + Math.min(total, 0.6));
      mod.connect(mg); mg.connect(car.frequency);
      car.connect(filt); filt.connect(g);
      car.start(at); mod.start(at); car.stop(stopAt); mod.stop(stopAt); nodes.push(car, mod, mg, filt);
      if (voice.noise > 0) { const src = ctx.createBufferSource(); src.buffer = noiseBuf; const ng = ctx.createGain(); ng.gain.setValueAtTime(voice.noise / 100, at); ng.gain.exponentialRampToValueAtTime(0.0001, at + 0.09); src.connect(ng); ng.connect(g); src.start(at); src.stop(at + 0.12); nodes.push(src, ng); }
    } else if (w === 'bell') {
      const parts = [[1, 1], [2.76, 0.55], [5.4, 0.3], [8.93, 0.16]];
      for (const [ratio, gv] of parts) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * ratio; const og = ctx.createGain(); og.gain.setValueAtTime(gv, at); og.gain.exponentialRampToValueAtTime(0.0001, at + total / Math.sqrt(ratio)); o.connect(og); og.connect(filt); o.start(at); o.stop(stopAt); nodes.push(o, og); }
      filt.connect(g); nodes.push(filt);
    } else if (w === 'drum') {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f * 2.6, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, f * 0.5), at + 0.12);
      o.connect(filt); filt.connect(g); o.start(at); o.stop(stopAt); nodes.push(o, filt);
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; const ng = ctx.createGain(); ng.gain.setValueAtTime(0.5, at); ng.gain.exponentialRampToValueAtTime(0.0001, at + 0.05); src.connect(ng); ng.connect(g); src.start(at); src.stop(at + 0.08); nodes.push(src, ng);
    } else {
      const o = ctx.createOscillator(); o.type = w; o.frequency.value = f;
      if (voice.fm > 0) { const mod = ctx.createOscillator(); mod.frequency.value = f * (voice.fmRatio || 2); const mg = ctx.createGain(); mg.gain.value = f * voice.fm; mod.connect(mg); mg.connect(o.frequency); mod.start(at); mod.stop(stopAt); nodes.push(mod, mg); }
      o.connect(filt); filt.connect(g); o.start(at); o.stop(stopAt); nodes.push(o, filt);
      if (voice.noise > 0) { const src = ctx.createBufferSource(); src.buffer = noiseBuf; const ng = ctx.createGain(); ng.gain.value = voice.noise / 100; src.connect(ng); ng.connect(filt); src.start(at); src.stop(stopAt); nodes.push(src, ng); }
    }
    live.push({ nodes, end: stopAt });
  }
  function voiceParams(L, vi, t) {
    const b = 'sound.voices.' + vi + '.';
    return { wave: L.sound.voices[vi].wave, gain: v(L, b + 'gain', t), pan: v(L, b + 'pan', t), pitch: v(L, b + 'pitch', t), attack: v(L, b + 'attack', t), decay: v(L, b + 'decay', t), sustain: v(L, b + 'sustain', t), release: v(L, b + 'release', t), cutoff: v(L, b + 'cutoff', t), fm: v(L, b + 'fm', t), fmRatio: v(L, b + 'fmRatio', t), noise: v(L, b + 'noise', t) };
  }
  // 从合成时间 fromT 起调度 [fromT, toT) 内的所有事件
  S.schedule = (comp, fromT, toT) => {
    if (!S.init()) return false;
    S.stop();
    const now = ctx.currentTime + 0.03;
    for (const L of comp.layers) {
      if (L.type !== 'sound' || !L.visible) continue;
      const vol = v(L, 'sound.master', fromT) / 100;
      if (vol <= 0) continue;
      L.sound.voices.forEach((voice, vi) => {
        for (const ev of voice.events) {
          if (ev.t + ev.dur + voice.release < fromT || ev.t >= toT) continue;
          const at = now + Math.max(0, ev.t - fromT);
          playEvent(L, voiceParams(L, vi, ev.t), ev, at, (v(L, 'sound.voices.' + vi + '.gain', ev.t) / 100) * vol);
        }
      });
    }
    return true;
  };
  S.stop = () => {
    for (const l of live) for (const n of l.nodes) { try { if (n.stop) n.stop(); if (n.disconnect) n.disconnect(); } catch (e) { /* 已停止 */ } }
    live = [];
  };
  // 解析电平（不依赖音频时钟）：导出模式与暂停时用于显示
  S.level = (comp, t) => {
    let sum = 0;
    const active = [];
    for (const L of comp.layers) {
      if (L.type !== 'sound' || !L.visible) continue;
      const vol = v(L, 'sound.master', t) / 100;
      L.sound.voices.forEach((voice, vi) => {
        for (const ev of voice.events) {
          const e = envAt(voiceParams(L, vi, t), t - ev.t, ev.dur);
          if (e > 0) { sum += e * (ev.vel === undefined ? 0.8 : ev.vel) * (v(L, 'sound.voices.' + vi + '.gain', t) / 100) * vol; active.push({ layer: L.id, voice: vi, ev }); }
        }
      });
    }
    return { level: Math.min(1, sum), active };
  };
  S.meter = () => {
    if (!analyser || !ctx || ctx.state !== 'running') return 0;
    const d = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(d);
    let m = 0;
    for (let i = 0; i < d.length; i++) { const x = (d[i] - 128) / 128; if (Math.abs(x) > m) m = Math.abs(x); }
    return Math.min(1, m * 1.6);
  };
})();
