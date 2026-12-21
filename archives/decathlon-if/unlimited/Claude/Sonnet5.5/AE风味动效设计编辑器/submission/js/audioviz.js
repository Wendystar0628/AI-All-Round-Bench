/* audioviz.js — 声音的可视状态：主混音波形（与时间轴同比例）、播放头处电平表、重音标记 */
(function () {
  const AE = globalThis.AE = globalThis.AE || {};
  const U = AE.U, App = AE.App, UI = AE.UI; const h = UI.h;
  const V = AE.AudioViz = {};
  let peaks = null, peakSig = '', timer = null, meterFill = null, meterTxt = null, cv = null, wrap = null, getView = null, leftW = 410;
  const PPS = 240; // 每秒峰值点数

  const hasAudio = () => { const c = App.comp; return !!c && c.layers.some(l => l.type === 'audio' && l.visible); };
  const compute = () => {
    timer = null; if (!hasAudio()) { peaks = null; V.draw(); return; }
    const c = App.comp; const m = AE.Audio.mix(App.project, c, App.ev); const n = Math.ceil(c.dur * PPS); const p = new Float32Array(n); const step = Math.floor(m.sr / PPS);
    for (let i = 0; i < n; i++) { let mx = 0; const a = i * step, b = Math.min(m.n, a + step); for (let k = a; k < b; k += 2) { const v = Math.abs(m.L[k]) + Math.abs(m.R[k]); if (v > mx) mx = v; } p[i] = mx * 0.5; }
    peaks = { p, m, dur: c.dur, comp: c.id }; V.draw();
  };
  V.schedule = (delay = 350) => { if (timer) clearTimeout(timer); timer = setTimeout(compute, delay); };
  V.warm = () => { if (hasAudio()) compute(); };
  // 当前时刻电平（0..1）与 dB
  V.levelAt = (t) => { if (!peaks) return 0; const i = Math.max(0, Math.min(peaks.p.length - 1, Math.floor(t * PPS))); let mx = 0; for (let k = Math.max(0, i - 3); k <= Math.min(peaks.p.length - 1, i + 3); k++) mx = Math.max(mx, peaks.p[k]); return mx; };

  V.create = (viewGetter, lw) => {
    getView = viewGetter; leftW = lw || 410;
    cv = h('canvas', { style: { width: '100%', height: '100%', display: 'block' } });
    meterFill = h('div', { class: 'am-fill' }); meterTxt = h('span', { class: 'am-txt', text: '-∞ dB' });
    const meter = h('div', { class: 'am-meter', title: '播放头处主混音电平' }, meterFill);
    const lab = h('div', { class: 'tl-head', style: { width: leftW + 'px', gap: '8px' } }, h('span', { text: '♪ 声音 · 主混音', style: { paddingLeft: '10px', flex: 1 } }), meter, meterTxt);
    wrap = h('div', { id: 'audioLane', class: 'audio-lane' }, lab, h('div', { class: 'audio-wave' }, cv));
    App.on('struct', () => { wrap.style.display = hasAudio() ? 'flex' : 'none'; V.schedule(); });
    App.on('change', () => { if (hasAudio()) V.schedule(500); });
    App.on('comp', () => { peaks = null; wrap.style.display = hasAudio() ? 'flex' : 'none'; V.schedule(50); });
    App.on('time', () => V.update());
    wrap.style.display = hasAudio() ? 'flex' : 'none'; V.schedule(120);
    return wrap;
  };
  V.update = () => {
    if (!wrap || wrap.style.display === 'none') return; const t = App.time; const lv = V.levelAt(t); const db = lv > 1e-5 ? 20 * Math.log10(lv) : -99;
    meterFill.style.width = Math.max(0, Math.min(100, (db + 54) / 54 * 100)) + '%'; meterFill.style.background = db > -6 ? '#ff6a4d' : db > -18 ? '#f0b34a' : '#5fcf8a'; meterTxt.textContent = db > -90 ? db.toFixed(0) + ' dB' : '-∞ dB';
    V.draw();
  };
  V.draw = () => {
    if (!cv || !wrap || wrap.style.display === 'none') return; const r = cv.getBoundingClientRect(); const dpr = Math.min(window.devicePixelRatio || 1, 2); const W = Math.max(10, Math.round(r.width * dpr)), Hh = Math.max(10, Math.round(r.height * dpr));
    if (cv.width !== W || cv.height !== Hh) { cv.width = W; cv.height = Hh; }
    const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, W, Hh); const v = getView(); const span = v.t1 - v.t0; const mid = Hh / 2;
    ctx.fillStyle = '#ffffff08'; ctx.fillRect(0, 0, W, Hh);
    if (peaks) {
      const grad = ctx.createLinearGradient(0, 0, 0, Hh); grad.addColorStop(0, '#ffb25a'); grad.addColorStop(0.5, '#ff7a3a'); grad.addColorStop(1, '#ffb25a'); ctx.fillStyle = grad;
      for (let x = 0; x < W; x++) {
        const t0 = v.t0 + x / W * span, t1 = v.t0 + (x + 1) / W * span; let a = Math.floor(t0 * PPS), b = Math.max(a + 1, Math.ceil(t1 * PPS)); let mx = 0; for (let k = Math.max(0, a); k < Math.min(peaks.p.length, b); k++) if (peaks.p[k] > mx) mx = peaks.p[k];
        const hh = Math.min(1, Math.pow(mx, 0.6) * 1.25) * (mid - 1); if (hh > 0.4) ctx.fillRect(x, mid - hh, 1, hh * 2);
      }
      // 音色图层事件（重音）标记
      ctx.fillStyle = '#ffffffaa';
      for (const L of App.comp.layers) if (L.type === 'audio' && L.visible && L.au) for (const e of L.au.events) { if (e.t < v.t0 || e.t > v.t1) continue; if ((e.v === undefined ? 1 : e.v) < 0.45) continue; const x = Math.round((e.t - v.t0) / span * W); ctx.fillRect(x, 0, Math.max(1, dpr), 4 * dpr); }
    }
    const px = Math.round((App.time - v.t0) / span * W); ctx.fillStyle = '#ff5b45'; ctx.fillRect(px, 0, Math.max(1, Math.round(dpr)), Hh);
  };
})();
