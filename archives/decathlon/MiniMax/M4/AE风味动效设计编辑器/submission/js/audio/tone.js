/* 音色图层：内置音色合成（离线渲染，确定性），播放时与画面同步 */
(function () {
  'use strict';
  const FM = window.FM, U = FM.U, M = FM.M, A = FM.A, E = FM.E;
  const Tone = FM.Tone = {};
  const SR = 44100;
  Tone.SR = SR;
  Tone.PRESETS = [
    { id: 'anvil', name: '铁砧敲击' }, { id: 'thud', name: '低沉锤击' }, { id: 'whoosh', name: '锤风' }, { id: 'pad', name: '炉火铺底' },
    { id: 'sizzle', name: '火星嘶鸣' }, { id: 'bell', name: '冷却余音（铃）' }, { id: 'pluck', name: '拨弦' }, { id: 'kick', name: '底鼓' },
    { id: 'hat', name: '镲' }, { id: 'bass', name: '贝斯' }, { id: 'basic', name: '基础波形' },
  ];
  const cache = new Map();
  Tone.clear = () => cache.clear();
  const mtof = (p) => 440 * Math.pow(2, (p - 69) / 12);

  function env(t, d, a, dc, s, r) { // ADSR
    if (t < a) return t / a;
    if (t < d) return s + (1 - s) * Math.exp(-(t - a) / Math.max(0.001, dc * 0.35));
    if (t < d) return s;
    return s * Math.exp(-(t - d) / Math.max(0.001, r * 0.3));
  }
  function noise(i) { return U.hashInt(i * 2654435761 + 12345) * 2 - 1; }

  function synthNote(out, start, note, tp) {
    const f0 = mtof(note.p), d = Math.max(0.02, note.d), a = Math.max(0.001, tp.attack), dc = Math.max(0.005, tp.decay), s = U.clamp(tp.sustain, 0, 1), r = Math.max(0.01, tp.release);
    const total = Math.min(out.length - start, Math.round((d + r * 1.6) * SR));
    if (total <= 0) return;
    const v = U.clamp(note.v === undefined ? 0.8 : note.v, 0, 1.5);
    const det = Math.pow(2, (tp.detune || 0) / 1200);
    let lp = 0;
    const cut = U.clamp(tp.cutoff || 8000, 30, 20000), k = 1 - Math.exp(-2 * Math.PI * cut / SR);
    const pre = Tone.PRESETS.find((p) => p.id === tp.preset) ? tp.preset : 'basic';
    const base = Math.round(start);
    for (let i = 0; i < total; i++) {
      const t = i / SR;
      let e = t < d ? env(t, d, a, dc, s, r) : s * Math.exp(-(t - d) / Math.max(0.001, r * 0.3));
      if (t >= d && pre !== 'pad' && pre !== 'basic') e = Math.exp(-(t - d) / Math.max(0.001, r * 0.3)) * s;
      const vib = tp.vibrato ? 1 + tp.vibrato * 0.012 * Math.sin(2 * Math.PI * 5.2 * t) : 1;
      const f = f0 * det * vib;
      let x = 0;
      switch (pre) {
        case 'anvil': {
          const ph = 2 * Math.PI * f * t;
          x = Math.sin(ph) * Math.exp(-t * 5.5) * 0.7 + Math.sin(ph * 2.76) * Math.exp(-t * 9) * 0.42 + Math.sin(ph * 5.4) * Math.exp(-t * 14) * 0.28 + Math.sin(ph * 8.93) * Math.exp(-t * 22) * 0.18;
          x += noise(base + i) * Math.exp(-t * 90) * 0.9;
          x += Math.sin(2 * Math.PI * (58 + 60 * Math.exp(-t * 30)) * t) * Math.exp(-t * 9) * 0.9;
          e = Math.min(1, t / 0.002) * (t < d ? 1 : Math.exp(-(t - d) / Math.max(0.01, r * 0.3)));
          break;
        }
        case 'thud': x = Math.sin(2 * Math.PI * (46 + 110 * Math.exp(-t * 26)) * t) * Math.exp(-t * 7) + noise(base + i) * Math.exp(-t * 60) * 0.4; e = Math.min(1, t / 0.002) * (t < d ? 1 : Math.exp(-(t - d) / 0.2)); break;
        case 'whoosh': { const w = Math.sin(Math.PI * Math.min(1, t / (d + r * 0.3))); x = noise(base + i) * w * w * 0.9; lp += (x - lp) * (0.04 + 0.3 * w); x = lp * 2.2; e = 1; break; }
        case 'pad': { const p1 = 2 * Math.PI * f * t, p2 = 2 * Math.PI * f * 1.007 * t, p3 = 2 * Math.PI * f * 0.5 * t; x = (((p1 / (2 * Math.PI)) % 1) * 2 - 1) * 0.35 + (((p2 / (2 * Math.PI)) % 1) * 2 - 1) * 0.35 + Math.sin(p3) * 0.5; e = t < d ? Math.min(1, t / a) * (0.75 + 0.25 * Math.sin(2 * Math.PI * 0.7 * t)) : Math.min(1, d / a) * Math.exp(-(t - d) / Math.max(0.01, r * 0.35)); break; }
        case 'sizzle': { const n1 = noise(base + i), n2 = noise(base + i - 1); x = (n1 - n2 * 0.85) * 0.8 * (0.6 + 0.4 * Math.sin(2 * Math.PI * 31 * t) * Math.sin(2 * Math.PI * 7.3 * t)); e = t < d ? Math.min(1, t / a) * (0.55 + 0.45 * Math.exp(-t * 2.2)) : Math.min(1, d / a) * 0.55 * Math.exp(-(t - d) / Math.max(0.01, r * 0.3)); break; }
        case 'bell': { const idx = 3.2 * Math.exp(-t * 3.2); x = Math.sin(2 * Math.PI * f * t + idx * Math.sin(2 * Math.PI * f * 3.51 * t)) * Math.exp(-t * 1.6) * 0.8; e = Math.min(1, t / 0.003) * (t < d ? 1 : Math.exp(-(t - d) / Math.max(0.01, r * 0.3))); break; }
        case 'pluck': { x = Math.sin(2 * Math.PI * f * t + 1.6 * Math.exp(-t * 14) * Math.sin(2 * Math.PI * f * 2 * t)) * Math.exp(-t * 4.5); e = Math.min(1, t / 0.002) * (t < d ? 1 : Math.exp(-(t - d) / 0.2)); break; }
        case 'kick': x = Math.sin(2 * Math.PI * (42 + 130 * Math.exp(-t * 34)) * t) * Math.exp(-t * 6.5) + noise(base + i) * Math.exp(-t * 120) * 0.3; e = Math.min(1, t / 0.001) * (t < d ? 1 : Math.exp(-(t - d) / 0.15)); break;
        case 'hat': x = (noise(base + i) - noise(base + i - 1)) * Math.exp(-t * 45) * 0.8; e = 1; break;
        case 'bass': { const ph = (f * t) % 1; x = (ph < 0.5 ? 1 : -1) * 0.5 + Math.sin(2 * Math.PI * f * t) * 0.6; break; }
        default: {
          const ph = (f * t) % 1;
          if (tp.wave === 'square') x = ph < 0.5 ? 0.6 : -0.6;
          else if (tp.wave === 'saw') x = ph * 1.2 - 0.6;
          else if (tp.wave === 'triangle') x = Math.abs(ph * 4 - 2) - 1;
          else if (tp.wave === 'noise') x = noise(base + i) * 0.6;
          else x = Math.sin(2 * Math.PI * f * t) * 0.8;
        }
      }
      if (pre !== 'pad' && pre !== 'whoosh') { lp += (x - lp) * k; x = lp; }
      out[base + i] += x * e * v;
    }
  }

  function layerParams(ctx, layer) {
    const t = layer.tone, v = (p) => { try { return E.propValueSafe(ctx, layer, t[p]); } catch (e) { return t[p].value; } };
    return { preset: t.preset, wave: t.wave, attack: v('attack'), decay: v('decay'), sustain: v('sustain'), release: v('release'), cutoff: v('cutoff'), detune: v('detune'), vibrato: v('vibrato'), gain: v('gain'), pan: v('pan') };
  }
  Tone.renderLayer = function (layer, comp) {
    const sig = JSON.stringify([layer.tone, comp.duration, comp.id]);
    let c = cache.get(layer.id);
    if (c && c.sig === sig) return c.buf;
    const n = Math.max(1, Math.round(comp.duration * SR)), buf = new Float32Array(n);
    const ctx = E.context(App.project, comp.id, 0), tp = layerParams(ctx, layer);
    for (const note of layer.tone.notes || []) synthNote(buf, Math.max(0, note.t) * SR, note, tp);
    c = { sig: sig, buf: buf, gain: tp.gain, pan: tp.pan };
    cache.set(layer.id, c);
    return buf;
  };
  Tone.mix = function (comp) {
    const n = Math.max(1, Math.round(comp.duration * SR)), L = new Float32Array(n), Rr = new Float32Array(n);
    comp.layers.forEach((l) => {
      if (l.type !== 'tone' || !l.enabled) return;
      const ctx = E.context(App.project, comp.id, 0), tp = layerParams(ctx, l);
      const sig = JSON.stringify([l.tone, comp.duration, comp.id]);
      let c = cache.get(l.id);
      if (!c || c.sig !== sig) c = { buf: Tone.renderLayer(l, comp) };
      const ang = (U.clamp(tp.pan, -1, 1) + 1) * Math.PI / 4, gl = Math.cos(ang) * tp.gain * 1.414, gr = Math.sin(ang) * tp.gain * 1.414;
      for (let i = 0; i < n; i++) { L[i] += c.buf[i] * gl; Rr[i] += c.buf[i] * gr; }
    });
    let peak = 0; for (let i = 0; i < n; i++) { peak = Math.max(peak, Math.abs(L[i]), Math.abs(Rr[i])); }
    if (peak > 0.98) { const k = 0.98 / peak; for (let i = 0; i < n; i++) { L[i] *= k; Rr[i] *= k; } }
    return { l: L, r: Rr, peak: Math.min(1, peak) };
  };
  let mixCache = null;
  Tone.mixCached = function (comp) {
    const sig = JSON.stringify(comp.layers.filter((l) => l.type === 'tone').map((l) => [l.id, l.tone, l.enabled])) + comp.duration + comp.id;
    if (mixCache && mixCache.sig === sig) return mixCache.mix;
    mixCache = { sig: sig, mix: Tone.mix(comp) };
    return mixCache.mix;
  };
  Tone.levelAt = function (comp, t) { // 当前时刻的音量包络（可视状态）
    const m = Tone.mixCached(comp), i0 = Math.max(0, Math.round((t - 0.02) * SR)), i1 = Math.min(m.l.length, Math.round((t + 0.03) * SR));
    let s = 0; for (let i = i0; i < i1; i++) s += m.l[i] * m.l[i] + m.r[i] * m.r[i];
    return Math.sqrt(s / Math.max(1, (i1 - i0) * 2));
  };
  Tone.drawWave = function (cv, layer, comp) {
    const buf = Tone.renderLayer(layer, comp), w = cv.width, h = cv.height, c = cv.getContext('2d');
    c.clearRect(0, 0, w, h);
    const inP = layer.inPoint || 0, outP = E.outPoint(comp, layer);
    c.fillStyle = 'rgba(255,209,102,0.75)';
    for (let x = 0; x < w; x++) {
      const t0 = inP + ((outP - inP) * x) / w, t1 = inP + ((outP - inP) * (x + 1)) / w;
      const i0 = Math.floor(t0 * SR), i1 = Math.max(i0 + 1, Math.floor(t1 * SR));
      let pk = 0; for (let i = i0; i < i1 && i < buf.length; i++) { const a = Math.abs(buf[i]); if (a > pk) pk = a; }
      const hh = Math.min(1, pk) * h * 0.5;
      if (hh > 0.3) c.fillRect(x, h / 2 - hh, 1, hh * 2);
    }
  };

  // ---------------- 播放 ----------------
  let actx = null, src = null, startCtx = 0, startOff = 0, gainNode = null;
  Tone.ensure = function () {
    if (!actx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; actx = new AC(); gainNode = actx.createGain(); gainNode.connect(actx.destination); }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  };
  Tone.start = function (comp, offset) {
    const c = Tone.ensure();
    if (!c) return false;
    Tone.stop();
    const m = Tone.mixCached(comp);
    const buf = c.createBuffer(2, m.l.length, SR);
    buf.copyToChannel(m.l, 0); buf.copyToChannel(m.r, 1);
    src = c.createBufferSource(); src.buffer = buf; src.connect(gainNode);
    startOff = Math.max(0, Math.min(comp.duration, offset)); startCtx = c.currentTime;
    src.start(0, startOff);
    return true;
  };
  Tone.stop = function () { if (src) { try { src.stop(); } catch (e) { /* 已停止 */ } src.disconnect(); src = null; } };
  Tone.clock = function () { return actx && src ? startOff + (actx.currentTime - startCtx) : null; };
  Tone.playing = () => !!src;
})();
