/* Fully synthesized stereo ambience. No samples, external media or music. */
(function () {
  'use strict';

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rng(seed) { let s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  function noiseBuffer(ctx, seconds, type) {
    const len = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(1, len, ctx.sampleRate), data = buf.getChannelData(0);
    const random = rng(type === 'brown' ? 811 : type === 'pink' ? 1977 : 707);
    let brown = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = random() * 2 - 1;
      if (type === 'brown') {
        brown = (brown + .02 * white) / 1.02; data[i] = brown * 3.5;
      } else if (type === 'pink') {
        b0 = .99886 * b0 + white * .0555179; b1 = .99332 * b1 + white * .0750759;
        b2 = .969 * b2 + white * .153852; b3 = .8665 * b3 + white * .3104856;
        b4 = .55 * b4 + white * .5329522; b5 = -.7616 * b5 - white * .016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * .5362) * .11; b6 = white * .115926;
      } else data[i] = white;
    }
    const fade = Math.min(Math.floor(ctx.sampleRate * .04), Math.floor(len / 8));
    for (let i = 0; i < fade; i++) {
      const k = i / fade;
      data[i] *= k; data[len - 1 - i] *= k;
    }
    return buf;
  }

  function source(ctx, buffer, when, loop) {
    const s = ctx.createBufferSource(); s.buffer = buffer;
    if (loop) s.loop = true;
    s.start(when || 0); return s;
  }

  function filter(ctx, type, freq, q) {
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; if (q !== undefined) f.Q.value = q; return f;
  }

  function buildGraph(ctx, destination, duration) {
    const master = ctx.createGain(); master.gain.value = .72;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -17; comp.knee.value = 18; comp.ratio.value = 4.2; comp.attack.value = .004; comp.release.value = .28;
    master.connect(comp); comp.connect(destination);

    const white = noiseBuffer(ctx, 5.3, 'white');
    const pink = noiseBuffer(ctx, 6.7, 'pink');
    const brown = noiseBuffer(ctx, 7.9, 'brown');

    const rainGain = ctx.createGain(); rainGain.gain.value = .23;
    const rainHP = filter(ctx, 'highpass', 520); const rainLP = filter(ctx, 'lowpass', 9200);
    source(ctx, white, 0, true).connect(rainHP); rainHP.connect(rainLP); rainLP.connect(rainGain); rainGain.connect(master);

    const rainBodyGain = ctx.createGain(); rainBodyGain.gain.value = .085;
    const rainBody = filter(ctx, 'bandpass', 1650, .42);
    source(ctx, pink, 0, true).connect(rainBody); rainBody.connect(rainBodyGain); rainBodyGain.connect(master);

    const windGain = ctx.createGain(); windGain.gain.value = .09;
    const windLP = filter(ctx, 'lowpass', 540); const windHP = filter(ctx, 'highpass', 45);
    source(ctx, brown, 0, true).connect(windHP); windHP.connect(windLP); windLP.connect(windGain); windGain.connect(master);

    const waveGain = ctx.createGain(); waveGain.gain.value = .13;
    const waveLP = filter(ctx, 'lowpass', 410); const waveBP = filter(ctx, 'bandpass', 115, .55);
    source(ctx, brown, 0, true).connect(waveBP); waveBP.connect(waveLP); waveLP.connect(waveGain); waveGain.connect(master);
    const waveLfo = ctx.createOscillator(); waveLfo.frequency.value = .105;
    const waveLfoGain = ctx.createGain(); waveLfoGain.gain.value = .038;
    waveLfo.connect(waveLfoGain); waveLfoGain.connect(waveGain.gain); waveLfo.start();

    const reactorGain = ctx.createGain(); reactorGain.gain.value = .028;
    const reactorLP = filter(ctx, 'lowpass', 210, .7);
    [43, 86, 129].forEach(function (f, i) {
      const o = ctx.createOscillator(); o.type = i === 0 ? 'sawtooth' : 'sine'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = i === 0 ? .45 : .2; o.connect(g); g.connect(reactorLP); o.start();
    });
    reactorLP.connect(reactorGain); reactorGain.connect(master);

    const helicopters = [];
    for (let i = 0; i < 3; i++) {
      const gain = ctx.createGain(); gain.gain.value = .02;
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
      const lp = filter(ctx, 'lowpass', 260, .8);
      const rotor = ctx.createOscillator(); rotor.type = 'sawtooth'; rotor.frequency.value = 21 + i * 1.8;
      const rotorGain = ctx.createGain(); rotorGain.gain.value = .65; rotor.connect(rotorGain); rotorGain.connect(lp);
      const air = source(ctx, brown, 0, true); const airBP = filter(ctx, 'bandpass', 180 + i * 25, .6); air.connect(airBP); airBP.connect(lp);
      lp.connect(gain); gain.connect(pan); pan.connect(master); rotor.start();
      const lfo = ctx.createOscillator(); lfo.frequency.value = 13.5 + i; const lg = ctx.createGain(); lg.gain.value = .012; lfo.connect(lg); lg.connect(gain.gain); lfo.start();
      helicopters.push({ gain: gain, pan: pan });
    }

    return { ctx: ctx, master: master, rainGain: rainGain, rainBodyGain: rainBodyGain, windGain: windGain, waveGain: waveGain, reactorGain: reactorGain, helicopters: helicopters };
  }

  function thunder(ctx, dest, when, intensity) {
    const dur = 4.8, buf = noiseBuffer(ctx, dur, 'brown');
    const s = source(ctx, buf, when, false);
    const lp = filter(ctx, 'lowpass', 240, .65); lp.frequency.setValueAtTime(420, when); lp.frequency.exponentialRampToValueAtTime(65, when + 3.8);
    const g = ctx.createGain(); g.gain.setValueAtTime(.0001, when); g.gain.exponentialRampToValueAtTime(.48 * intensity, when + .035); g.gain.exponentialRampToValueAtTime(.16 * intensity, when + .7); g.gain.exponentialRampToValueAtTime(.0001, when + dur);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); pan.pan && pan.pan.setValueAtTime(-.25, when);
    s.connect(lp); lp.connect(g); g.connect(pan); pan.connect(dest);
    const sub = ctx.createOscillator(); sub.type = 'sine'; sub.frequency.setValueAtTime(52, when); sub.frequency.exponentialRampToValueAtTime(28, when + 2.4);
    const sg = ctx.createGain(); sg.gain.setValueAtTime(.0001, when); sg.gain.exponentialRampToValueAtTime(.2 * intensity, when + .06); sg.gain.exponentialRampToValueAtTime(.0001, when + 2.7);
    sub.connect(sg); sg.connect(dest); sub.start(when); sub.stop(when + 2.8);
  }

  function surfImpact(ctx, dest, when, intensity) {
    const dur = 3.2, buf = noiseBuffer(ctx, dur, 'pink');
    const s = source(ctx, buf, when, false);
    const bp = filter(ctx, 'bandpass', 620, .45); bp.frequency.setValueAtTime(1400, when); bp.frequency.exponentialRampToValueAtTime(260, when + 2.6);
    const g = ctx.createGain(); g.gain.setValueAtTime(.0001, when); g.gain.exponentialRampToValueAtTime(.42 * intensity, when + .07); g.gain.exponentialRampToValueAtTime(.12 * intensity, when + .8); g.gain.exponentialRampToValueAtTime(.0001, when + dur);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); pan.pan && pan.pan.setValueAtTime(.12, when);
    s.connect(bp); bp.connect(g); g.connect(pan); pan.connect(dest);
  }

  function horn(ctx, dest, when) {
    const g = ctx.createGain(); g.gain.setValueAtTime(.0001, when); g.gain.exponentialRampToValueAtTime(.028, when + .35); g.gain.setValueAtTime(.028, when + 1.5); g.gain.exponentialRampToValueAtTime(.0001, when + 2.8);
    const lp = filter(ctx, 'lowpass', 700); g.connect(lp); lp.connect(dest);
    [174, 220, 261].forEach(function (f) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(when); o.stop(when + 3); });
  }

  function creak(ctx, dest, when) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(93, when); o.frequency.linearRampToValueAtTime(61, when + 1.4);
    const bp = filter(ctx, 'bandpass', 310, 4); const g = ctx.createGain(); g.gain.setValueAtTime(.0001, when); g.gain.exponentialRampToValueAtTime(.016, when + .25); g.gain.exponentialRampToValueAtTime(.0001, when + 1.6);
    o.connect(bp); bp.connect(g); g.connect(dest); o.start(when); o.stop(when + 1.7);
  }

  function setParam(param, value, ctx, smooth) {
    if (value === undefined || !isFinite(value)) return;
    if (smooth) param.setTargetAtTime(value, ctx.currentTime, .12); else param.setValueAtTime(value, ctx.currentTime);
  }

  function spatial(camera, world, out) {
    if (camera.isPerspectiveCamera) {
      const v = world.clone().project(camera);
      out.pan = clamp(v.x * .82, -.85, .85);
      out.dist = camera.position.distanceTo(world);
      out.front = v.z < 1;
    } else {
      const forward = camera.target.clone().sub(camera.position).normalize();
      const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
      const rel = world.clone().sub(camera.position);
      out.dist = rel.length();
      out.pan = clamp(rel.dot(right) / Math.max(1, out.dist) * 1.15, -.85, .85);
      out.front = true;
    }
    return out;
  }

  const AudioEngine = {
    context: null,
    graph: null,
    lastTime: 0,
    eventsFired: new Set(),
    ensure: function () {
      if (this.context) { if (this.context.state === 'suspended') this.context.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.context = new AC();
      this.graph = buildGraph(this.context, this.context.destination, 0);
      if (this.context.state === 'suspended') this.context.resume();
    },
    update: function (t, camera, state, helicopterPositions, reactorPosition) {
      if (!this.graph) return;
      const g = this.graph, ctx = this.context;
      const height = clamp(camera.position.y / 120, 0, 1);
      setParam(g.rainGain.gain, .19 + (state.wind || 0) * .13 + (1 - height) * .035, ctx, true);
      setParam(g.rainBodyGain.gain, .065 + (state.wind || 0) * .055, ctx, true);
      setParam(g.windGain.gain, .055 + height * .07 + (state.wind || 0) * .17, ctx, true);
      setParam(g.waveGain.gain, .16 - height * .09 + (state.wave || 0) * .08, ctx, true);
      const rd = camera.position.distanceTo(reactorPosition);
      setParam(g.reactorGain.gain, clamp(.045 * (34 / Math.max(18, rd)), .004, .05), ctx, true);
      helicopterPositions.forEach(function (p, i) {
        const sp = spatial(camera, p, {});
        const level = clamp(.052 * (42 / Math.max(22, sp.dist)), .002, .055);
        setParam(g.helicopters[i].gain.gain, level, ctx, true);
        if (g.helicopters[i].pan.pan) setParam(g.helicopters[i].pan.pan, sp.pan, ctx, true);
      });
      const period = 48, local = t % period;
      const events = [{ t: 7.0, id: 'thunder' }, { t: 22.0, id: 'wave' }, { t: 35.0, id: 'gust' }];
      events.forEach((e) => {
        const absolute = t - local + e.t;
        const key = e.id + ':' + Math.floor(absolute / period);
        if (local >= e.t && !this.eventsFired.has(key)) {
          this.eventsFired.add(key);
          if (e.id === 'thunder') thunder(ctx, g.master, ctx.currentTime + .55, .8);
          if (e.id === 'wave') surfImpact(ctx, g.master, ctx.currentTime + .1, .9);
        }
      });
      if (local > 17 && local < 18 && !this.eventsFired.has('horn:' + Math.floor(t / period))) {
        this.eventsFired.add('horn:' + Math.floor(t / period)); horn(ctx, g.master, ctx.currentTime, .8);
      }
      if (local > 29 && local < 30 && !this.eventsFired.has('creak:' + Math.floor(t / period))) {
        this.eventsFired.add('creak:' + Math.floor(t / period)); creak(ctx, g.master, ctx.currentTime);
      }
      this.lastTime = t;
    },
    renderTour: async function (duration, cameraAt, helicopterPositions, reactorPosition) {
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!OAC) return null;
      const sampleRate = 44100;
      const ctx = new OAC(2, Math.ceil(duration * sampleRate), sampleRate);
      const g = buildGraph(ctx, ctx.destination, duration);
      const step = .1;
      for (let t = 0; t <= duration + step; t += step) {
        const cam = cameraAt(Math.min(t, duration));
        const height = clamp(cam.position.y / 120, 0, 1);
        const wind = t >= 12 && t < 15.8 ? Math.sin((t - 12) / 3.8 * Math.PI) : 0;
        const wave = t >= 39 && t < 44.2 ? Math.sin((t - 39) / 5.2 * Math.PI) : 0;
        g.rainGain.gain.setValueAtTime(.19 + wind * .13 + (1 - height) * .035, t);
        g.rainBodyGain.gain.setValueAtTime(.065 + wind * .055, t);
        g.windGain.gain.setValueAtTime(.055 + height * .07 + wind * .17, t);
        g.waveGain.gain.setValueAtTime(.16 - height * .09 + wave * .08, t);
        const rd = cam.position.distanceTo(reactorPosition);
        g.reactorGain.gain.setValueAtTime(clamp(.045 * (34 / Math.max(18, rd)), .004, .05), t);
        helicopterPositions.forEach(function (p, i) {
          const sp = spatial(cam, p, {});
          g.helicopters[i].gain.gain.setValueAtTime(clamp(.052 * (42 / Math.max(22, sp.dist)), .002, .055), t);
          if (g.helicopters[i].pan.pan) g.helicopters[i].pan.pan.setValueAtTime(sp.pan, t);
        });
      }
      thunder(ctx, g.master, 52.55, .92);
      surfImpact(ctx, g.master, 40.15, 1.0);
      horn(ctx, g.master, 37.2, .75);
      horn(ctx, g.master, 51.15, .55);
      creak(ctx, g.master, 9.4); creak(ctx, g.master, 40.2); creak(ctx, g.master, 56.4);
      const rendered = await ctx.startRendering();
      return bufferToWav(rendered);
    }
  };

  function bufferToWav(buffer) {
    const channels = buffer.numberOfChannels, length = buffer.length;
    const bytes = length * channels * 2, ab = new ArrayBuffer(44 + bytes), view = new DataView(ab);
    function str(offset, text) { for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i)); }
    str(0, 'RIFF'); view.setUint32(4, 36 + bytes, true); str(8, 'WAVE'); str(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true);
    view.setUint32(24, buffer.sampleRate, true); view.setUint32(28, buffer.sampleRate * channels * 2, true);
    view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true); str(36, 'data'); view.setUint32(40, bytes, true);
    const data = [];
    for (let c = 0; c < channels; c++) data.push(buffer.getChannelData(c));
    let offset = 44;
    for (let i = 0; i < length; i++) {
      for (let c = 0; c < channels; c++) {
        let s = clamp(data[c][i], -1, 1);
        s = s < 0 ? s * 0x8000 : s * 0x7fff;
        view.setInt16(offset, s, true); offset += 2;
      }
    }
    return new Blob([ab], { type: 'audio/wav' });
  }

  window.BD.AudioEngine = AudioEngine;
})();
