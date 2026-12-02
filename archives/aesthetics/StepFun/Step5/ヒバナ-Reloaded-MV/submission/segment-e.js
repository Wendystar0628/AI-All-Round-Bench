/* ヒバナ -Reloaded- / segment E
   Deterministic still-image motion graphics. No modules, fetches or libraries. */
(function(){
  'use strict';

  const MV = window.MV;
  const W = MV.W, H = MV.H, C = MV.C, FONT = MV.FONT, MONO = MV.MONO;
  const TAU = MV.TAU;
  const clamp = MV.clamp, lerp = MV.lerp, ease = MV.ease, out = MV.out, hash = MV.hash;
  const BEAT = 0.300;
  const FRAME = 1 / 60;
  const CAM = { zoom: 0.30, personScale: 0.72, heartSize: 0.15 };

  const p = (t, a, b) => clamp((t - a) / (b - a));
  const rgba = (hex, a) => {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(x => x + x).join('') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp(a)})`;
  };
  const gray = v => `rgb(${v | 0},${v | 0},${v | 0})`;
  const impact = (t, times, decay = 0.18) => {
    let v = 0;
    for (const at of times) {
      const age = t - at;
      if (age >= 0 && age < decay) v = Math.max(v, 1 - age / decay);
    }
    return v;
  };
  const hitIndex = (t, times) => {
    let n = 0;
    for (const at of times) if (t >= at) n++;
    return n;
  };
  const shaken = (g, t, times, amp, fn, decay = 0.16) => {
    let dx = 0, dy = 0;
    for (let i = 0; i < times.length; i++) {
      const age = t - times[i];
      if (age >= 0 && age < decay) {
        const k = (1 - age / decay) * amp;
        dx += Math.sin(age * 117 + i * 2.1) * k;
        dy += Math.cos(age * 143 + i * 1.7) * k * 0.72;
      }
    }
    g.save();
    g.ctx.translate(dx, dy);
    fn();
    g.restore();
  };
  const jagged = (g, x1, y1, x2, y2, seed, color, width = 2, alpha = 1, steps = 12) => {
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const q = i / steps;
      const j = i === 0 || i === steps ? 0 : (hash(seed + i * 7.13) - 0.5) * Math.min(46, len * 0.08);
      pts.push([x1 + dx * q + nx * j, y1 + dy * q + ny * j]);
    }
    g.line(pts, color, width, alpha);
    return pts;
  };
  const boxedWord = (g, text, x, y, o = {}) => {
    const chars = [...text];
    const size = o.size ?? 34, cell = o.cell ?? size * 1.42, gap = o.gap ?? 7;
    const total = chars.length * cell + (chars.length - 1) * gap;
    let ox = x;
    if (o.align === 'center') ox -= total / 2;
    else if (o.align === 'right') ox -= total;
    for (let i = 0; i < chars.length; i++) {
      const st = o.styles ? o.styles[i] || {} : {};
      const prog = o.progress === undefined ? 1 : clamp(o.progress * chars.length - i);
      if (prog <= 0) continue;
      g.boxText(chars[i], ox + i * (cell + gap) + (st.dx || 0), y + (st.dy || 0), {
        size, cell, gap: 0,
        color: st.color || o.color || C.paper,
        border: st.border || o.border || 'rgba(220,232,238,.62)',
        fill: st.fill === undefined ? (o.fill ?? 'rgba(4,7,10,.24)') : st.fill,
        borderWidth: o.borderWidth ?? 1,
        alpha: (o.alpha ?? 1) * (st.alpha ?? 1) * prog,
        progress: prog,
        weight: o.weight ?? 300
      });
    }
    return total;
  };
  const outlineChar = (g, ch, x, y, size, color, o = {}) => {
    g.save();
    g.ctx.font = `${o.weight ?? 300} ${size}px ${FONT}`;
    g.ctx.textAlign = 'center';
    g.ctx.textBaseline = 'middle';
    g.ctx.lineJoin = 'miter';
    if (o.glow) {
      g.ctx.shadowColor = o.glow;
      g.ctx.shadowBlur = o.shadowBlur ?? 22;
    }
    g.ctx.strokeStyle = color;
    g.ctx.lineWidth = o.width ?? 5;
    g.ctx.strokeText(ch, x, y + size * 0.04);
    g.restore();
  };
  const cubic = (a, b, c, d, u) => {
    const v = 1 - u;
    return [
      v * v * v * a[0] + 3 * v * v * u * b[0] + 3 * v * u * u * c[0] + u * u * u * d[0],
      v * v * v * a[1] + 3 * v * v * u * b[1] + 3 * v * u * u * c[1] + u * u * u * d[1]
    ];
  };
  const cubicPath = (g, a, b, c, d, progress, color, width, alpha = 1) => {
    const pts = [];
    const n = 64;
    for (let i = 0; i <= n * clamp(progress); i++) pts.push(cubic(a, b, c, d, i / n));
    if (pts.length > 1) g.line(pts, color, width, alpha);
    return pts;
  };
  const taperedSlash = (g, x1, y1, x2, y2, width, color, alpha = 1) => {
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    g.poly([
      [x1, y1],
      [x2 + nx * width * 0.08, y2 + ny * width * 0.08],
      [x2 - nx * width * 0.08, y2 - ny * width * 0.08],
      [x1 - nx * 1.5, y1 - ny * 1.5]
    ], color, null, 0, alpha);
  };

  /* E1 — the floor becomes a net of white light. */
  function e1(g, t, local, duration) {
    const beats = [64.83, 65.13, 65.43, 65.73, 66.03, 66.33, 66.63, 66.93, 67.23];
    if (t < 64.90) {
      g.fill(C.white);
      g.radial(960, 540, 720, [[0, '#ffffff'], [0.55, '#ffffff'], [1, 'rgba(255,255,255,0)']]);
      return;
    }

    g.gradientRect(0, 0, W, H, [[0, '#111820'], [0.52, '#28333b'], [1, '#090d11']]);
    const bi = clamp(Math.floor((t - 64.83) / BEAT), 0, beats.length - 1);
    const beatFloat = Math.max(0, (t - 64.83) / BEAT);
    const push = 1 + beatFloat * 0.047;
    const rot = -0.008 + beatFloat * 0.0017;

    g.save();
    g.ctx.translate(960, 540);
    g.ctx.rotate(rot);
    g.ctx.scale(push, push);
    g.ctx.translate(-960, -540);

    /* Survey grid and radial light curtain. */
    g.blueprintGrid(0, 0, W, H, { step: 96, major: 4, color: 'rgba(210,228,238,.08)', majorColor: 'rgba(230,242,248,.16)', crosses: false, alpha: 0.7 });
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * TAU + 0.08;
      const r0 = 90 + hash(i * 4.7) * 120;
      const r1 = 1250;
      g.lightBeam(960 + Math.cos(a) * r0, 590 + Math.sin(a) * r0,
        960 + Math.cos(a) * r1, 590 + Math.sin(a) * r1,
        10 + hash(i * 8.2) * 24, 'rgba(255,255,255,.10)', 0.9);
    }

    const frame = t < 65.13 ? 'R02' : t < 65.43 ? 'R03' : 'R04';
    const crackProgress = t < 65.13 ? 0.38 : t < 65.43 ? 0.66 : 1;
    g.cracks(960, 650, 940, 34, crackProgress, { color: '#f7fbff', width: 3.2, seed: 51, branches: 3, alpha: 0.95 });
    g.cracks(960, 650, 720, 24, crackProgress, { color: C.red, width: 1.2, seed: 73, branches: 1, alpha: 0.48 });
    g.radial(960, 650, 650, [[0, 'rgba(255,255,255,.92)'], [0.18, 'rgba(255,255,255,.42)'], [0.58, 'rgba(255,255,255,.08)'], [1, 'rgba(255,255,255,0)']]);

    /* Five huge cells under the body; they split as the net opens. */
    const topProgress = p(t, 64.88, 65.34);
    const topSplit = ease(p(t, 65.70, 66.55));
    g.save();
    g.ctx.globalAlpha = 1 - p(t, 66.70, 67.28) * 0.72;
    if (topSplit <= 0) {
      boxedWord(g, '不甲斐ない', 960, 772, {
        size: 128, cell: 170, gap: 16, align: 'center', progress: topProgress,
        color: C.white, border: 'rgba(255,255,255,.78)', fill: 'rgba(4,7,10,.72)', borderWidth: 1.4
      });
    } else {
      g.clipRect(0, 0, 960, H, () => boxedWord(g, '不甲斐ない', 960 - topSplit * 150, 772 - topSplit * 38, {
        size: 128, cell: 170, gap: 16, align: 'center', color: C.white,
        border: 'rgba(255,255,255,.72)', fill: 'rgba(4,7,10,.68)'
      }));
      g.clipRect(960, 0, 960, H, () => boxedWord(g, '不甲斐ない', 960 + topSplit * 170, 772 + topSplit * 46, {
        size: 128, cell: 170, gap: 16, align: 'center', color: C.white,
        border: 'rgba(255,255,255,.72)', fill: 'rgba(4,7,10,.68)'
      }));
      jagged(g, 820, 722, 1110, 952, 91, C.white, 5, 0.9, 15);
    }
    g.restore();

    g.asset(frame, 0, 0, W, H, {
      mode: 'cover', anchor: [0.5, 0],
      filter: 'grayscale(.78) saturate(.42) brightness(.78) contrast(1.18)'
    });
    /* The only warm notes on the cold figure are the headset edges. */
    g.line([[686, 302], [726, 286]], C.red, 5, 0.78);
    g.line([[1194, 286], [1234, 302]], C.red, 5, 0.78);

    /* The opaque floor plate hides the under-print; redraw it around the body
       so the five cells read as ground graphics without sticking to the figure. */
    g.save();
    g.ctx.globalAlpha = 1 - p(t, 66.70, 67.28) * 0.72;
    if (topSplit <= 0) {
      boxedWord(g, '不甲斐ない', 960, 772, {
        size: 128, cell: 170, gap: 16, align: 'center', progress: topProgress,
        color: C.white, border: 'rgba(255,255,255,.78)', fill: 'rgba(4,7,10,.72)', borderWidth: 1.4
      });
    } else {
      g.clipRect(0, 0, 960, H, () => boxedWord(g, '不甲斐ない', 960 - topSplit * 150, 772 - topSplit * 38, {
        size: 128, cell: 170, gap: 16, align: 'center', color: C.white,
        border: 'rgba(255,255,255,.72)', fill: 'rgba(4,7,10,.68)'
      }));
      g.clipRect(960, 0, 960, H, () => boxedWord(g, '不甲斐ない', 960 + topSplit * 170, 772 + topSplit * 46, {
        size: 128, cell: 170, gap: 16, align: 'center', color: C.white,
        border: 'rgba(255,255,255,.72)', fill: 'rgba(4,7,10,.68)'
      }));
      jagged(g, 820, 722, 1110, 952, 91, C.white, 5, 0.9, 15);
    }
    g.clipRect(720, 170, 480, 910, () => g.asset(frame, 0, 0, W, H, {
      mode: 'cover', anchor: [0.5, 0],
      filter: 'grayscale(.78) saturate(.42) brightness(.78) contrast(1.18)'
    }));
    g.restore();

    /* Lower lyric: a black diagonal load-bearing strip. */
    const lower = ease(p(t, 65.55, 66.12));
    if (lower > 0) {
      g.save();
      g.ctx.globalAlpha = lower;
      g.transform(960, 820, 1, -0.13, () => {
        g.poly([[-960, -82], [960, -82], [960, 82], [-960, 82]], 'rgba(2,4,6,.94)');
        g.line([[-960, -82], [960, -82]], C.red, 4, 0.9);
        const neg = impact(t, [66.63], 0.24);
        const chars = [...'愛を愛したくないの'];
        const styles = chars.map((_, i) => i < 4 ? {
          dy: (i % 2 ? 1 : -1) * neg * 15,
          dx: (i - 1.5) * neg * 7,
          color: neg > 0.25 && i === 3 ? C.red : C.white
        } : {});
        boxedWord(g, '愛を愛したくないの', 0, -35, {
          size: 49, cell: 66, gap: 8, align: 'center', color: C.white,
          border: 'rgba(235,244,249,.66)', fill: 'rgba(0,0,0,.18)', styles,
          progress: p(t, 65.62, 66.42)
        });
        if (neg > 0) {
          jagged(g, -300, -66, 305, 66, 121, C.white, 6, neg, 18);
          g.sparks(20, 0, 34, 250, { progress: neg, seed: 13, color: C.white, accent: C.red, width: 1.8 });
        }
      });
      g.restore();
    }

    g.sparks(960, 650, 70, 980, { progress: p(t, 64.90, 67.30), seed: 17, color: C.white, accent: C.red, width: 1.7, alpha: 0.88 });
    g.restore();

    /* Height ruler stays outside the camera transform. */
    g.line([[1848, 130], [1848, 948]], 'rgba(225,238,245,.42)', 1);
    for (let i = 0; i < 15; i++) {
      const y = 130 + i * 58;
      g.line([[1848, y], [1848 - (i % 3 === 0 ? 28 : 13), y]], 'rgba(225,238,245,.48)', 1);
    }
    g.micro('Z / DOWN', 1800, 112, { size: 11, color: '#b8c6ce', spacing: 2 });
    g.micro(String(Math.max(0, 118 - bi * 7)).padStart(3, '0'), 1792, 970, { size: 12, color: '#dce7ec' });

    if (t >= 65.13 && t < 65.205) {
      const age = t - 65.13;
      g.rect(0, 0, W, H, `rgba(0,0,0,${0.58 * (1 - age / 0.024)})`);
    } else if (t >= 65.205 && t < 65.43) {
      const age = t - 65.13;
      g.rect(0, 0, W, H, `rgba(255,255,255,${0.88 * (1 - (age - 0.024) / 0.051)})`);
    }
    if (t >= 65.43 && t < 65.505) {
      const age = t - 65.43;
      g.rect(0, 0, W, H, `rgba(0,0,0,${0.58 * (1 - age / 0.024)})`);
    } else if (t >= 65.505 && t < 65.73) {
      const age = t - 65.43;
      g.rect(0, 0, W, H, `rgba(255,255,255,${0.88 * (1 - (age - 0.024) / 0.051)})`);
    }
    if (t < 65.13) g.rect(0, 0, W, H, `rgba(255,255,255,${impact(t, [64.83], 0.075) * 0.88})`);
    g.vignette(0.46);
    g.grain(0.035);

    /* The last instant is a downward whip, not a dissolve. */
    if (t > 67.27) {
      const q = ease(p(t, 67.27, 67.35));
      g.save();
      g.ctx.translate(0, q * 760);
      g.rect(0, -760, W, H, '#111820');
      g.restore();
    }
  }

  /* E2 — four wounds become the only light sources. */
  function e2(g, t, local, duration) {
    const pain = 68.35;
    const exposure = clamp(0.10 + 0.90 * ease(p(t, pain, 69.24)) + impact(t, [68.65, 68.95, 69.25], 0.15) * 0.10);
    const bg = lerp(13, 255, exposure);
    g.fill(gray(bg));
    g.radial(960, 560, 900, [[0, `rgba(255,255,255,${0.10 + exposure * 0.34})`], [1, 'rgba(255,255,255,0)']]);

    const base = { x: 420, y: 0, w: 1080, h: 1080 };
    const s = Math.min(base.w / 1401, base.h / 1768);
    const dw = 1401 * s, dh = 1768 * s;
    const dx = base.x + (base.w - dw) / 2, dy = base.y + (base.h - dh) / 2;
    const wounds = [
      { x: 1000, y: 675, a: -0.05 },
      { x: 470, y: 950, a: 0.18 },
      { x: 1090, y: 970, a: -0.15 },
      { x: 800, y: 1260, a: 0.08 }
    ].map(w => ({
      x: dx + (w.x - 30) / 1401 * dw,
      y: dy + (w.y - 204) / 1768 * dh,
      a: w.a
    }));

    const zoom = 1 + 0.045 * p(t, 67.35, 69.46) + 0.045 * ease(p(t, pain, pain + 0.18));
    shaken(g, t, [67.35, 68.35, 68.65, 68.95, 69.25], t < pain ? 5 : 9, () => {
      g.save();
      g.ctx.translate(960, 560);
      g.ctx.scale(zoom, zoom);
      g.ctx.translate(-960, -560);
      const glitch = impact(t, [67.65, 67.95, 68.25, 68.55, 68.85, 69.15], 0.065);
      g.ctx.translate(Math.sin(t * 173) * glitch * 8, 0);

      const id = t < pain ? 'V01' : 'V02';
      const filter = t < 68.78
        ? 'saturate(.62) brightness(.74) contrast(1.12)'
        : 'saturate(.18) brightness(.20) contrast(1.32)';
      g.asset(id, base.x, base.y, base.w, base.h, { mode: 'contain', filter });

      const glow = ease(p(t, pain, 69.05));
      for (let i = 0; i < wounds.length; i++) {
        const w = wounds[i];
        if (t < pain) {
          const a = 0.18 + 0.32 * p(t, 67.55 + i * 0.08, pain);
          g.line([[w.x - 34, w.y], [w.x + 34, w.y]], i % 2 ? C.cyan : C.red, 3, a);
          g.line([[w.x - 22, w.y - 4], [w.x + 25, w.y + 4]], '#ff4fb6', 2, a * 0.8);
        } else {
          const len = 66 + glow * 74 + impact(t, [68.65, 68.95, 69.25], 0.15) * 18;
          g.glowLine([[w.x - len, w.y], [w.x + len, w.y]], C.white, 8, 24, 0.98);
          g.line([[w.x - len, w.y - 5], [w.x + len, w.y - 5]], C.cyan, 3, 0.88);
          g.line([[w.x - len, w.y + 5], [w.x + len, w.y + 5]], '#ff3ea8', 3, 0.82);
          g.line([[w.x - len * 0.8, w.y + 9], [w.x + len * 0.8, w.y + 9]], C.red, 2, 0.76);
          for (let j = 0; j < 7; j++) {
            const a = w.a + (j - 3) * 0.23;
            const r = 90 + hash(i * 19 + j) * 270;
            g.line([[w.x, w.y], [w.x + Math.cos(a) * r, w.y + Math.sin(a) * r]],
              j % 3 === 0 ? C.cyan : j % 3 === 1 ? '#ff4fb6' : C.white,
              1.2, 0.20 + glow * 0.34);
          }
          g.sparks(w.x, w.y, 18, 230, { progress: glow, seed: 40 + i, color: C.white, accent: C.red, width: 1.4 });
        }
      }
      g.restore();
    });

    /* Upper seven characters disappear into the exposure. */
    boxedWord(g, 'もっとちゃんと', 108, 104, {
      size: 31, cell: 43, gap: 6, color: bg > 150 ? C.black : C.paper,
      border: bg > 150 ? 'rgba(0,0,0,.55)' : 'rgba(225,238,245,.55)',
      fill: bg > 150 ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.20)',
      alpha: 1 - p(t, 68.56, 69.14), progress: p(t, 67.35, 67.92)
    });

    /* The word 痛 is a tri-color misregistration, then breaks along the rays. */
    if (t < 68.78) {
      g.text('痛', 1408, 650, 330, C.cyan, { weight: 200, align: 'center', alpha: 0.86 });
      g.text('痛', 1432, 650, 330, '#ff3ea8', { weight: 200, align: 'center', alpha: 0.88 });
      g.text('痛', 1420, 650, 330, C.red, { weight: 200, align: 'center', alpha: 0.92 });
      g.text('痛', 1420, 650, 330, C.white, { weight: 200, align: 'center', alpha: t > pain ? 0.92 : 0.34 });
    } else {
      const q = ease(p(t, 68.78, 69.34));
      const c = g.ctx;
      c.save();
      c.font = `200 330px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (let i = 0; i < 10; i++) {
        const yy = 488 + i * 33;
        const dir = i < 5 ? -1 : 1;
        const tx = 1420 + dir * q * (260 + hash(i * 3.3) * 520);
        const ty = yy + q * (hash(i * 8.1) - 0.5) * 520;
        c.save();
        c.beginPath();
        c.rect(1230, yy - 18, 390, 36);
        c.clip();
        c.translate(tx, ty);
        c.rotate(dir * q * (0.25 + hash(i) * 0.8));
        c.fillStyle = i % 3 === 0 ? C.cyan : i % 3 === 1 ? '#ff3ea8' : i % 3 === 2 ? C.red : C.white;
        c.globalAlpha = 1 - p(t, 69.20, 69.44);
        c.fillText('痛', 0, 0);
        c.restore();
      }
      c.restore();
    }

    const lastChars = [...'くしてよ'];
    const styles = lastChars.map((_, i) => {
      const at = 68.35 + i * 0.30;
      const a = p(t, at, at + 0.10);
      return { alpha: 0.20 + a * 0.80, color: a > 0.55 ? C.white : '#aeb9c0', dy: (1 - a) * 12 };
    });
    boxedWord(g, 'くしてよ', 960, 690, {
      size: 43, cell: 59, gap: 10, align: 'center', styles,
      color: C.white, border: 'rgba(255,255,255,.78)', fill: 'rgba(0,0,0,.42)',
      progress: p(t, 68.35, 68.62)
    });

    if (t >= pain && t < pain + 0.085) g.rect(0, 0, W, H, `rgba(255,255,255,${0.92 * (1 - (t - pain) / 0.085)})`);
    g.vignette(t < pain ? 0.62 : 0.24);
    g.grain(t < pain ? 0.045 : 0.022);

    if (t > 69.39) {
      const q = ease(p(t, 69.39, 69.46));
      g.save();
      g.ctx.translate(q * 1500, 0);
      g.rect(-1500, 0, W + 1500, H, gray(bg));
      g.restore();
    }
  }

  /* E3 — a vertical seam flips the two aligned faces column by column. */
  const SWEEPS = [
    { at: 69.63, dur: 0.48, dir: 1 },
    { at: 70.23, dur: 0.48, dir: -1 },
    { at: 70.83, dur: 0.30, dir: 1 },
    { at: 71.13, dur: 0.30, dir: -1 },
    { at: 71.43, dur: 0.30, dir: 1 },
    { at: 71.73, dur: 0.30, dir: -1 },
    { at: 72.03, dur: 0.14, dir: 1 }
  ];
  function sweepState(t) {
    let completed = 0, active = null;
    for (let i = 0; i < SWEEPS.length; i++) {
      const s = SWEEPS[i];
      if (t >= s.at + s.dur) completed++;
      else if (t >= s.at) {
        active = { ...s, index: i, q: clamp((t - s.at) / s.dur) };
        break;
      } else break;
    }
    if (active) {
      const q = active.q;
      if (active.dir > 0) active.seam = q < 0.5 ? lerp(960, 1920, q * 2) : lerp(0, 960, (q - 0.5) * 2);
      else active.seam = q < 0.5 ? lerp(960, 0, q * 2) : lerp(1920, 960, (q - 0.5) * 2);
    }
    return { completed, active };
  }
  function faceFlipAt(x, state) {
    let n = state.completed;
    const a = state.active;
    if (a) {
      let covered = false;
      if (a.dir > 0) {
        if (a.q < 0.5) covered = x >= 960 && x <= a.seam;
        else covered = x <= 960 && x <= a.seam;
      } else {
        if (a.q < 0.5) covered = x <= 960 && x >= a.seam;
        else covered = x >= 960 && x >= a.seam;
      }
      if (covered) n++;
    }
    return n % 2;
  }
  function e3(g, t, local, duration) {
    g.fill('#090c10');
    const state = sweepState(t);
    const zoom = 1.005 + 0.072 * p(t, 69.46, 72.14);
    const starts = SWEEPS.map(s => s.at);
    shaken(g, t, starts, 5.5, () => {
      g.save();
      g.ctx.translate(960, 540);
      g.ctx.scale(zoom, zoom);
      g.ctx.translate(-960, -540);
      const filter = 'saturate(.20) brightness(.84) contrast(1.20)';
      g.asset('Q01', 0, 0, W, H, { mode: 'cover', filter });

      const bounds = [0, 960, 1920];
      if (state.active) bounds.push(state.active.seam);
      bounds.sort((a, b) => a - b);
      for (let i = 0; i < bounds.length - 1; i++) {
        const x0 = bounds[i], x1 = bounds[i + 1];
        if (x1 - x0 < 0.5) continue;
        if (faceFlipAt((x0 + x1) / 2, state)) {
          g.clipRect(x0, 0, x1 - x0, H, () => g.asset('Q02', 0, 0, W, H, { mode: 'cover', filter }));
        }
      }
      g.restore();
    });

    /* Dark residual at the nose, then the moving white-hot seam. */
    g.line([[960, 70], [960, 1010]], 'rgba(0,0,0,.58)', 10, 0.72);
    if (state.active) {
      const a = state.active, x = a.seam;
      for (let i = 1; i <= 5; i++) {
        const tx = x - a.dir * i * 15;
        g.line([[tx, 80], [tx, 1000]], 'rgba(255,255,255,.10)', 22 - i * 3, 0.8);
      }
      g.glowLine([[x, 50], [x, 1030]], '#fff4df', 8, 28, 0.96);
      g.line([[x - 7, 50], [x - 7, 1030]], C.red, 2.2, 0.88);
      g.line([[x + 7, 50], [x + 7, 1030]], C.red, 2.2, 0.88);
      g.sparks(x, 260 + hash(a.index * 9.2) * 480, 28, 170, {
        progress: 1, seed: 200 + a.index, color: C.white, accent: C.red, width: 1.5,
        alpha: 0.85
      });
    }

    /* Chin lyric shares the face's column state. */
    const groups = ['笑えないくらいが', 'きっと楽しいの'];
    const chars = [...groups[0], ...groups[1]];
    const size = 29, cell = 41, gap = 6;
    const total = chars.length * cell + (chars.length - 1) * gap + 34;
    let x = 960 - total / 2;
    for (let i = 0; i < chars.length; i++) {
      if (i === groups[0].length) x += 34;
      const flip = faceFlipAt(x + cell / 2, state);
      const ch = chars[i];
      const color = ch === '楽' ? C.red : flip ? C.black : C.white;
      const fill = flip ? C.white : 'rgba(0,0,0,.30)';
      const border = ch === '楽' ? C.red : flip ? 'rgba(255,255,255,.82)' : 'rgba(235,244,249,.62)';
      g.boxText(ch, x, 948, {
        size, cell, gap: 0, color, fill, border,
        progress: p(t, 69.50 + i * 0.045, 69.62 + i * 0.045),
        alpha: 0.96
      });
      x += cell + gap;
    }
    g.vignette(0.34);
    g.grain(0.028);
  }

  /* E4 — the last deep breath before the iris. */
  function e4(g, t, local, duration) {
    g.fill('#07090c');
    const cx = 960, cy = 540;
    const sink = ease(p(t, 72.63, 73.70));
    const floodSteps = clamp(Math.floor((t - 72.63) / BEAT) + 1, 0, 5);
    const flood = ease(p(t, 72.63, 73.73));

    g.radial(cx, cy, 720, [[0, '#20272c'], [0.58, '#11171c'], [1, '#040608']]);
    g.ellipse(cx, cy + 34, 492, 470, '#0b0f13', '#5b6871', 3);
    g.ellipse(cx, cy + 20, 472, 452, '#1b2228', '#aab6bd', 2);
    g.ellipse(cx, cy, 450, 432, '#090c0f', '#d6e0e5', 2);

    for (let i = 0; i < 84; i++) {
      const a = i / 84 * TAU;
      const r0 = i % 7 === 0 ? 458 : 466;
      const r1 = 485;
      g.line([[cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.96],
        [cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.96]],
        i % 7 === 0 ? 'rgba(235,244,248,.72)' : 'rgba(210,225,233,.34)', i % 7 === 0 ? 2 : 1);
    }

    const stepRadii = [408, 350, 292, 234, 176];
    for (let i = 0; i < stepRadii.length; i++) {
      const r = stepRadii[i];
      const lit = floodSteps > i;
      g.ellipse(cx, cy, r, r * 0.96, lit ? 'rgba(255,255,255,.20)' : 'rgba(30,39,45,.58)', lit ? 'rgba(255,255,255,.88)' : 'rgba(175,195,205,.38)', lit ? 3 : 1.5);
      g.ellipse(cx, cy, r - 13, (r - 13) * 0.96, null, 'rgba(255,255,255,.14)', 1);
    }

    /* Molten self-light: white core, convection, red skin at the wall. */
    g.radial(cx, cy, 430, [
      [0, '#ffffff'], [0.30, '#fff7e9'], [0.62, '#ffb28a'],
      [0.84, '#f34a2b'], [0.95, '#a90b23'], [1, '#390611']
    ]);
    for (let i = 0; i < 22; i++) {
      const a = hash(i * 5.7) * TAU + t * (0.10 + hash(i) * 0.08);
      const rr = 40 + hash(i * 9.1) * 335;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.94;
      const rx = 18 + hash(i * 2.2) * 58, ry = rx * (0.35 + hash(i * 4.4) * 0.35);
      g.ellipse(x, y, rx, ry, i % 3 === 0 ? 'rgba(255,255,255,.30)' : 'rgba(122,5,18,.24)', null, 0, 0.7);
    }
    for (let i = 0; i < 13; i++) {
      const a = i / 13 * TAU + 0.12;
      const r = 392 + Math.sin(t * 1.4 + i) * 8;
      g.line([[cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.70],
        [cx + Math.cos(a + 0.08) * r, cy + Math.sin(a + 0.08) * r * 0.96]],
        'rgba(112,5,21,.74)', 3.2, 0.82);
    }

    /* N02 remains a still illustration: only the whole plate sinks and fades. */
    if (t < 73.64) {
      g.save();
      g.ctx.translate(cx, cy + sink * 105);
      g.ctx.rotate(-0.018 + sink * 0.045);
      g.ctx.scale(1 - sink * 0.16, 1 - sink * 0.16);
      g.ctx.globalAlpha = 1 - ease(p(t, 73.12, 73.64));
      g.asset('N02', -500, -456, 1000, 912, {
        filter: 'grayscale(.86) saturate(.26) brightness(.54) contrast(1.22)',
        shadow: 'rgba(255,245,225,.72)', shadowBlur: 22
      });
      g.restore();
    }

    /* Rising glass steps gradually swallow the figure. */
    if (flood > 0) {
      for (let i = 0; i < floodSteps; i++) {
        const r = 150 + i * 67 + flood * 20;
        g.ellipse(cx, cy, r, r * 0.96, `rgba(255,255,255,${0.10 + i * 0.025})`);
      }
      g.radial(cx, cy, 560, [[0, `rgba(255,255,255,${flood * 0.72})`], [0.62, `rgba(255,255,255,${flood * 0.34})`], [1, 'rgba(255,255,255,0)']]);
    }

    /* Arc-set lyric on the right rim. */
    const lyric = 'もっとちゃんと溶かしてよ';
    const chars = [...lyric];
    for (let i = 0; i < chars.length; i++) {
      const a = -1.18 + i / (chars.length - 1) * 2.36;
      const x = cx + Math.cos(a) * 522, y = cy + Math.sin(a) * 500;
      const turned = floodSteps >= Math.floor(i / 2.4);
      g.transform(x, y, 1, a + Math.PI / 2, () => {
        g.boxText(chars[i], -22, -22, {
          size: 27, cell: 44, gap: 0,
          color: turned ? C.black : C.white,
          border: turned ? 'rgba(0,0,0,.70)' : 'rgba(255,255,255,.76)',
          fill: turned ? 'rgba(255,255,255,.34)' : 'rgba(0,0,0,.28)',
          progress: p(t, 72.16 + i * 0.052, 72.28 + i * 0.052)
        });
      });
    }

    /* 溶 falls into the surface and leaves three rings. */
    if (t >= 72.93 && t < 73.34) {
      const q = ease(p(t, 72.93, 73.14));
      const fade = 1 - p(t, 73.14, 73.34);
      g.save();
      g.ctx.globalAlpha = fade;
      g.ctx.font = `700 ${lerp(430, 92, q)}px ${FONT}`;
      g.ctx.textAlign = 'center';
      g.ctx.textBaseline = 'middle';
      g.ctx.lineJoin = 'miter';
      g.ctx.strokeStyle = C.white;
      g.ctx.lineWidth = 3;
      g.ctx.strokeText('溶', cx, lerp(-180, cy + 20, q));
      g.ctx.fillStyle = C.black;
      g.ctx.fillText('溶', cx, lerp(-180, cy + 20, q));
      g.ctx.restore();
    }
    for (let i = 0; i < 3; i++) {
      const age = t - (73.06 + i * 0.10);
      if (age > 0 && age < 0.62) {
        const r = 40 + out(age / 0.62) * (390 + i * 55);
        g.ring(cx, cy, r, i % 2 ? '#8e071b' : C.white, i % 2 ? 8 : 5, (1 - age / 0.62) * 0.84);
      }
    }

    /* Embers rise toward the camera from hair and limb edges. */
    if (t > 72.63) {
      for (let i = 0; i < 58; i++) {
        const cycle = ((t - 72.63) * (0.62 + hash(i * 3.7) * 0.55) + hash(i * 8.3)) % 1;
        const side = i % 4;
        const bx = side === 0 ? 570 : side === 1 ? 1350 : side === 2 ? 760 : 1160;
        const by = side < 2 ? 350 + hash(i) * 330 : 720 + hash(i) * 110;
        const x = bx + Math.sin(cycle * 5 + i) * (16 + cycle * 42);
        const y = by - cycle * (330 + hash(i * 2.1) * 330);
        const len = 5 + cycle * 22;
        g.line([[x, y], [x + Math.sin(i) * 4, y - len]], cycle > 0.62 ? C.red : C.white, 1.2 + cycle * 1.8, (1 - cycle) * 0.92);
      }
    }

    g.vignette(0.30);
    g.grain(0.026);
    if (t >= 73.73) g.rect(0, 0, W, H, `rgba(255,255,255,${ease(p(t, 73.73, 74.03))})`);
  }

  /* E5 — two clicks, a pinhole, then the largest explosion in the film. */
  function e5(g, t, local, duration) {
    if (t < 74.43) {
      if (t < 74.05) {
        g.fill(C.white);
        return;
      }
      g.fill(C.black);
      let inner;
      if (t < 74.18) inner = lerp(610, 42, ease(p(t, 74.05, 74.165)));
      else inner = lerp(42, 2.2, ease(p(t, 74.18, 74.315)));
      if (t > 74.315) inner = 2.2 + p(t, 74.315, 74.43) * 8;
      g.iris(960, 540, 720, inner, { rotation: -0.18 + (t - 74.05) * 0.55, blades: 9, hot: true });
      /* Corner shutters make the closure feel mechanical rather than circular. */
      const close = t < 74.18 ? ease(p(t, 74.05, 74.165)) : 1;
      if (close > 0) {
        const a = close * 0.92;
        g.poly([[0, 0], [520 * close, 0], [0, 520 * close]], `rgba(0,0,0,${a})`);
        g.poly([[W, 0], [W - 520 * close, 0], [W, 520 * close]], `rgba(0,0,0,${a})`);
        g.poly([[0, H], [520 * close, H], [0, H - 520 * close]], `rgba(0,0,0,${a})`);
        g.poly([[W, H], [W - 520 * close, H], [W, H - 520 * close]], `rgba(0,0,0,${a})`);
      }
      const click = impact(t, [74.03, 74.18], 0.12);
      if (click > 0) g.sparks(960, 540, 46, 250, { progress: click, seed: 301, color: C.white, accent: C.red, width: 2 });
      if (t > 74.36) g.radial(960, 540, 80 + p(t, 74.36, 74.43) * 120, [[0, '#ffffff'], [0.18, '#ffffff'], [1, 'rgba(255,255,255,0)']]);
      return;
    }

    if (t < 74.463) {
      g.fill(C.white);
      return;
    }

    g.fill(C.black);
    const age = t - 74.43;
    const naTimes = [74.43, 74.73, 75.03, 75.63, 75.93, 76.23];
    const corePulse = impact(t, naTimes, 0.22);
    const shock = out(p(t, 74.43, 75.02));
    g.ring(960, 500, 80 + shock * 1320, C.white, 10 * (1 - shock) + 2, 0.9 * (1 - shock));
    g.ring(960, 500, 40 + shock * 1100, C.red, 6 * (1 - shock) + 1, 0.76 * (1 - shock));

    g.shards(960, 500, 1280, 52, p(t, 74.43, 75.18), {
      seed: 71, colors: ['#11161b', '#303940', '#d9e2e7', '#7d0b20'],
      stroke: 'rgba(235,245,250,.55)', highlight: '#ffffff', spin: 0.65, scale: 1.25, alpha: 1 - p(t, 75.05, 75.35)
    });
    g.sparks(960, 500, 120, 1250, { progress: p(t, 74.43, 75.20), seed: 88, color: C.white, accent: C.red, width: 2.1, alpha: 0.95 });

    const coreR = 270 + corePulse * 58;
    g.radial(960, 500, coreR * 1.65, [
      [0, '#ffffff'], [0.34, '#ffffff'], [0.55, 'rgba(255,255,255,.94)'],
      [0.72, 'rgba(242,13,47,.42)'], [1, 'rgba(242,13,47,0)']
    ]);

    const float = p(t, 74.43, 76.62);
    g.save();
    g.ctx.translate(960, 510 - float * 26);
    g.ctx.rotate(-0.045 + float * 0.028);
    g.ctx.scale(0.96 + float * 0.075, 0.96 + float * 0.075);
    g.asset('M05', -550, -500, 1100, 1004, {
      filter: 'saturate(.72) brightness(.27) contrast(1.30)',
      shadow: 'rgba(255,255,255,.82)', shadowBlur: 28
    });
    g.restore();

    /* Each na is a small boxed spark, cooling from white to scarlet. */
    for (let k = 0; k < naTimes.length; k++) {
      const at = naTimes[k], a = t - at;
      if (a < 0 || a > 1.05) continue;
      const q = out(a / 1.05);
      for (let i = 0; i < 9; i++) {
        const ang = (i / 9) * TAU + hash(k * 17 + i) * 0.55;
        const dist = 120 + q * (430 + hash(k * 11 + i * 3.3) * 520);
        const x = 960 + Math.cos(ang) * dist;
        const y = 500 + Math.sin(ang) * dist * 0.72;
        const cell = lerp(42, 13, q);
        const color = q < 0.38 ? C.white : q < 0.72 ? '#ff8a9d' : C.red;
        g.line([[x - Math.cos(ang) * cell * 2.2, y - Math.sin(ang) * cell * 2.2], [x, y]],
          q < 0.55 ? C.white : C.red, 1.4, (1 - q) * 0.72);
        g.transform(x, y, 1 - q * 0.28, ang * 0.18, () => {
          g.boxText('na', -cell, -cell, {
            size: cell * 0.70, cell, gap: 0, color,
            border: rgba(color, 0.82), fill: 'rgba(0,0,0,.12)',
            alpha: 1 - p(t, at + 0.78, at + 1.05)
          });
        });
      }
    }

    /* The last spark becomes the diagonal weld that opens E6. */
    if (t >= 76.23) {
      const q = ease(p(t, 76.23, 76.56));
      const x = lerp(250, 1660, q), y = lerp(870, 170, q);
      g.glowLine([[x - 360, y + 205], [x, y]], C.white, 5, 18, 0.92);
      g.line([[x - 390, y + 222], [x, y]], C.red, 2.2, 0.86);
      g.transform(x, y, 1, -0.62, () => g.boxText('na', -46, -46, {
        size: 48, cell: 92, gap: 0, color: C.white, border: C.red, fill: 'rgba(0,0,0,.18)'
      }));
    }

    g.vignette(0.52);
    g.grain(0.030);
    if (t > 76.50) {
      const q = ease(p(t, 76.50, 76.62));
      g.save();
      g.ctx.translate(q * 120, -q * 72);
      g.restore();
    }
  }

  /* E6 — the weld climbs to the outer corner of the right eye. */
  function e6(g, t, local, duration) {
    const drums = [76.83, 77.43, 78.03, 78.63];
    g.fill('#080b0e');
    g.blueprintGrid(0, 0, W, H, { step: 48, major: 4, color: 'rgba(210,225,232,.075)', majorColor: 'rgba(225,238,245,.14)', crosses: false, alpha: 0.9 });

    const ax = 150, ay = 1080, bx = 1562, by = 0;
    const ex = 1075, ey = 275;
    const start = [260, 1024];
    const totalLen = Math.hypot(ex - start[0], ey - start[1]);
    const portions = [0.32, 0.27, 0.21, 0.20];
    let travelled = 0, head = start.slice();
    for (let i = 0; i < drums.length; i++) {
      if (t >= drums[i]) {
        const q = ease(p(t, drums[i], drums[i] + 0.20));
        const prev = travelled;
        travelled += portions[i];
        head = [
          lerp(start[0] + (ex - start[0]) * prev, start[0] + (ex - start[0]) * travelled, q),
          lerp(start[1] + (ey - start[1]) * prev, start[1] + (ey - start[1]) * travelled, q)
        ];
      }
    }

    shaken(g, t, [76.62, ...drums], 8, () => {
      /* G07 is the untouched upper-left blueprint. */
      g.asset('G07', 450, 0, 1020, 1080, {
        filter: 'brightness(1.18) contrast(1.12) saturate(.1)'
      });
      /* M11 occupies the lower-right side of the same aligned plate. */
      g.clipRect(0, 0, W, H, () => {
        g.ctx.save();
        g.ctx.beginPath();
        g.ctx.moveTo(ax, ay);
        g.ctx.lineTo(W, H);
        g.ctx.lineTo(W, 0);
        g.ctx.lineTo(bx, by);
        g.ctx.closePath();
        g.ctx.clip();
        g.asset('M11', 450, 0, 1020, 1080, {
          filter: 'saturate(.66) brightness(.62) contrast(1.16)'
        });
        g.ctx.restore();
      });

      /* Cooled red bead behind the white-hot welding head. */
      g.line([start, head], '#5e0716', 20, 0.82);
      g.line([start, head], C.red, 5, 0.72);
      g.glowLine([[ax, ay], [bx, by]], C.white, 4, 20, 0.70);
      g.line([[ax, ay], [bx, by]], C.red, 13, 0.34);

      const hot = impact(t, drums, 0.24);
      g.radial(head[0], head[1], 80 + hot * 60, [[0, '#ffffff'], [0.20, '#ffffff'], [0.50, 'rgba(242,13,47,.48)'], [1, 'rgba(242,13,47,0)']]);
      g.glowLine([[head[0] - 34, head[1] + 22], [head[0] + 34, head[1] - 22]], C.white, 7, 26, 1);
      g.line([[head[0] - 42, head[1] + 27], [head[0] + 42, head[1] - 27]], C.red, 3, 0.9);
      g.sparks(head[0], head[1], 34 + Math.floor(hot * 40), 220, {
        progress: 1, seed: 411 + Math.floor((t - 76.62) * 10),
        color: C.white, accent: C.red, width: 1.8, alpha: 0.88
      });

      /* The declaration is forged one character at a time. */
      const decl = [...'“未完成”'];
      const reveal = [76.70, 76.83, 77.03, 77.43, 77.63];
      const cell = 178, size = 138, gap = 12;
      const total = decl.length * cell + (decl.length - 1) * gap;
      for (let i = 0; i < decl.length; i++) {
        if (t < reveal[i]) continue;
        const age = t - reveal[i];
        const x = 74 + i * (cell + gap), y = 176 - (1 - out(age / 0.13)) * 44;
        if (decl[i] === '成') {
          g.circle(x + cell / 2, y + cell / 2, 128, null, 'rgba(218,232,240,.34)', 1.2);
          g.circle(x + cell / 2, y + cell / 2, 112, null, 'rgba(218,232,240,.16)', 1);
          g.line([[x + cell / 2 - 145, y + cell / 2], [x + cell / 2 + 145, y + cell / 2]], 'rgba(218,232,240,.22)', 1);
          g.line([[x + cell / 2, y + cell / 2 - 145], [x + cell / 2, y + cell / 2 + 145]], 'rgba(218,232,240,.22)', 1);
          outlineChar(g, decl[i], x + cell / 2, y + cell / 2, size, age < 0.12 ? C.white : C.red, { glow: C.white, width: 4.5 });
          g.sparks(x + cell / 2, y + cell / 2, 22, 170, { progress: 1, seed: 460 + i, color: C.white, accent: C.red, width: 1.4, alpha: 0.72 });
        } else {
          const color = age < 0.12 ? C.white : age < 0.42 ? '#ff5b70' : C.red;
          g.boxText(decl[i], x, y, {
            size, cell, gap: 0, color: age < 0.42 ? C.white : '#ffd9de',
            border: color, fill: age < 0.42 ? C.white : '#710817',
            borderWidth: 2, alpha: out(age / 0.10)
          });
          if (age < 0.34) g.sparks(x + cell / 2, y + cell, 20, 130, { progress: 1 - age / 0.34, seed: 480 + i, color: C.white, accent: C.red, width: 1.5 });
        }
      }

      /* The second half runs parallel to the final weld on the blueprint side. */
      g.save();
      g.ctx.globalAlpha = 0.88;
      g.transform(250, 790, 1, -0.654, () => {
        boxedWord(g, 'だって何度でも言うんだ', 0, 0, {
          size: 27, cell: 38, gap: 6, color: '#d7e1e6', border: 'rgba(215,225,230,.46)',
          fill: 'rgba(0,0,0,.20)', progress: p(t, 77.05, 78.20)
        });
      });
      g.restore();
    });

    if (t >= 78.63) {
      const q = 0.82 + impact(t, [78.63], 0.20) * 0.18;
      g.radial(ex, ey, 120, [[0, `rgba(255,255,255,${q})`], [0.16, `rgba(255,255,255,${q})`], [1, 'rgba(255,255,255,0)']]);
      g.line([[ex - 58, ey], [ex + 58, ey]], C.white, 3, q);
      g.line([[ex, ey - 58], [ex, ey + 58]], C.white, 3, q);
      g.sparks(ex, ey, 42, 210, { progress: 1, seed: 517, color: C.white, accent: C.red, width: 1.8, alpha: 0.9 });
    }
    g.vignette(0.42);
    g.grain(0.032);
    if (t > 78.84) g.rect(0, 0, W, H, `rgba(255,255,255,${ease(p(t, 78.84, 78.90)) * 0.92})`);
  }

  /* E7 — nine real memories, clipped through hollow n/a windows. */
  let memCanvas = null, memCtx = null, maskCanvas = null, maskCtx = null;
  function ensureMemoryCanvases() {
    if (memCanvas) return;
    memCanvas = document.createElement('canvas');
    memCanvas.width = W; memCanvas.height = H;
    memCtx = memCanvas.getContext('2d');
    maskCanvas = document.createElement('canvas');
    maskCanvas.width = W; maskCanvas.height = H;
    maskCtx = maskCanvas.getContext('2d');
  }
  function memoryScene(g, index, t) {
    g.fill('#0a0d10');
    if (index === 0) {
      g.gradientRect(0, 0, W, H, [[0, '#111a20'], [1, '#313c43']]);
      for (let i = 0; i < 9; i++) g.line([[180 + i * 190, 0], [180 + i * 190, H]], 'rgba(235,245,250,.16)', 2);
      g.asset('M01', 430, 20, 1060, 1040, { filter: 'grayscale(1) brightness(.92) contrast(1.35)' });
      g.line([[285, 120], [285, 960]], C.red, 4, 0.92);
    } else if (index === 1) {
      g.radial(960, 470, 720, [[0, '#39444b'], [1, '#080b0e']]);
      g.asset('M21', 400, 10, 1120, 1070, { filter: 'grayscale(1) brightness(.88) contrast(1.4)' });
      g.ctx.beginPath();
      g.ctx.arc(975, 505, 138, 0.20, Math.PI - 0.20);
      g.ctx.strokeStyle = C.red; g.ctx.lineWidth = 8; g.ctx.stroke();
    } else if (index === 2) {
      g.fill('#d7dcde');
      g.asset('M22', 420, 0, 1080, 1080, { filter: 'grayscale(1) brightness(.48) contrast(1.55)' });
      g.radial(960, 620, 300, [[0, 'rgba(242,13,47,.72)'], [0.32, 'rgba(242,13,47,.28)'], [1, 'rgba(242,13,47,0)']]);
    } else if (index === 3) {
      g.fill('#101418');
      g.asset('M23', 0, 0, W, H, { mode: 'cover', filter: 'grayscale(1) brightness(.92) contrast(1.45)' });
      g.line([[1700, 180], [1320, 610], [1110, 880]], C.red, 5, 0.95);
      g.line([[1700, 180], [1320, 610], [1110, 880]], '#ff7b8e', 1.2, 0.8);
    } else if (index === 4) {
      g.radial(960, 540, 680, [[0, '#263139'], [1, '#05070a']]);
      g.line([[960, 0], [960, 350]], C.red, 4, 0.95);
      g.asset('P02', 610, 330, 700, 700, { filter: 'grayscale(1) brightness(1.25) contrast(1.35)', rotation: -0.08 });
      g.ring(960, 680, 300, 'rgba(235,245,250,.28)', 2);
    } else if (index === 5) {
      g.fill('#687279');
      g.asset('R01', 0, 0, W, H, { mode: 'cover', anchor: [0.5, 0], filter: 'grayscale(1) brightness(.62) contrast(1.55)' });
      jagged(g, 690, 760, 1230, 820, 611, C.red, 5, 0.95, 16);
    } else if (index === 6) {
      g.fill('#c9cfd2');
      g.asset('V02', 390, 0, 1140, 1080, { filter: 'grayscale(1) brightness(.42) contrast(1.65)' });
      g.line([[1090, 365], [1215, 365]], C.red, 10, 0.98);
    } else if (index === 7) {
      g.fill('#11161a');
      g.asset('Q01', 0, 0, W, H, { mode: 'cover', filter: 'grayscale(1) brightness(.88) contrast(1.4)' });
      g.clipRect(960, 0, 960, H, () => g.asset('Q02', 0, 0, W, H, { mode: 'cover', filter: 'grayscale(1) brightness(.88) contrast(1.4)' }));
      g.line([[960, 0], [960, H]], C.red, 5, 0.96);
    } else {
      /* A8: a redrawn monochrome door, M08 and the old pink heart as outline. */
      g.gradientRect(0, 0, W, H, [[0, '#0a0f14'], [1, '#273138']]);
      g.poly([[0, 0], [760, 350], [760, 930], [0, H]], '#1b242b');
      g.poly([[W, 0], [1160, 350], [1160, 930], [W, H]], '#151d23');
      g.poly([[0, H], [760, 930], [1160, 930], [W, H]], '#222c33');
      g.rect(760, 350, 400, 580, '#3b464e', '#9eabb2', 3);
      g.rect(810, 445, 300, 165, '#0a1015', '#89969e', 6);
      g.rect(744, 332, 432, 18, '#59656d');
      g.asset('M08', 825, 470, 270, 460, { filter: 'grayscale(1) brightness(.34) contrast(1.5)' });
      g.asset('P03', 910, 278, 100, 100, { filter: 'grayscale(1) brightness(1.25) contrast(1.3)' });
      g.circle(960, 341, 6, C.red);
    }
  }
  function drawHollowWindow(g, glyph, index, t, scale) {
    ensureMemoryCanvases();
    memCtx.setTransform(1, 0, 0, 1, 0, 0);
    memCtx.globalAlpha = 1;
    memCtx.globalCompositeOperation = 'source-over';
    memCtx.filter = 'none';
    memCtx.clearRect(0, 0, W, H);
    const mg = MV.graphics(memCtx);
    mg.t = t;
    if (index === 9) {
      memCtx.fillStyle = '#000'; memCtx.fillRect(0, 0, W, H);
      mg.radial(960, 540, 330, [[0, 'rgba(120,130,138,.16)'], [1, 'rgba(0,0,0,0)']]);
      mg.asset('P10', 740, 320, 440, 440, { filter: 'brightness(.72) saturate(.25) contrast(1.15)' });
    } else memoryScene(mg, index, t);

    maskCtx.setTransform(1, 0, 0, 1, 0, 0);
    maskCtx.clearRect(0, 0, W, H);
    maskCtx.font = `600 1180px ${FONT}`;
    maskCtx.textAlign = 'center';
    maskCtx.textBaseline = 'middle';
    maskCtx.fillStyle = '#fff';
    maskCtx.fillText(glyph, 960, 566);

    memCtx.globalCompositeOperation = 'destination-in';
    memCtx.drawImage(maskCanvas, 0, 0);
    memCtx.globalCompositeOperation = 'source-over';
    memCtx.font = `600 1180px ${FONT}`;
    memCtx.textAlign = 'center';
    memCtx.textBaseline = 'middle';
    memCtx.lineJoin = 'miter';
    memCtx.strokeStyle = '#020305';
    memCtx.lineWidth = 24;
    memCtx.strokeText(glyph, 960, 566);
    memCtx.strokeStyle = C.red;
    memCtx.lineWidth = 8;
    memCtx.strokeText(glyph, 960, 566);

    g.save();
    g.ctx.translate(960, 540);
    g.ctx.scale(scale, scale);
    g.ctx.drawImage(memCanvas, -960, -540);
    g.ctx.restore();
  }
  function e7(g, t, local, duration) {
    g.fill(C.black);
    const windows = [
      { at: 78.90, glyph: 'n', idx: 0 },
      { at: 79.20, glyph: 'a', idx: 1 },
      { at: 79.50, glyph: 'n', idx: 2 },
      { at: 79.80, glyph: 'a', idx: 3 },
      { at: 80.10, glyph: 'n', idx: 4 },
      { at: 80.40, glyph: 'a', idx: 5 },
      { at: 80.55, glyph: 'n', idx: 6 },
      { at: 80.70, glyph: 'a', idx: 7 },
      { at: 80.85, glyph: 'n', idx: 8 },
      { at: 81.00, glyph: 'n', idx: 9 }
    ];
    let wi = 0;
    for (let i = 0; i < windows.length; i++) if (t >= windows[i].at) wi = i;
    const win = windows[wi], age = t - win.at;
    let scale = 1 + wi * 0.035;
    if (wi === 9) scale += ease(p(t, 81.18, 81.45)) * 2.4;
    const blink = age < 0.026 ? 0.78 * (1 - age / 0.026) : 0;
    if (blink) g.rect(0, 0, W, H, `rgba(0,0,0,${blink})`);
    drawHollowWindow(g, win.glyph, win.idx, t, scale);

    if (age >= 0.018 && age < 0.072) {
      g.save();
      g.ctx.translate(960, 540);
      g.ctx.scale(scale, scale);
      g.ctx.font = `600 1180px ${FONT}`;
      g.ctx.textAlign = 'center';
      g.ctx.textBaseline = 'middle';
      g.ctx.fillStyle = `rgba(255,255,255,${0.92 * (1 - (age - 0.018) / 0.054)})`;
      g.ctx.fillText(win.glyph, 0, 26);
      g.ctx.restore();
    }
    if (wi === 9) {
      const q = ease(p(t, 81.12, 81.40));
      g.asset('P10', 740, 320, 440, 440, { filter: 'brightness(.72) saturate(.25) contrast(1.15)', alpha: q });
    }
    if (wi < 9) {
      g.boxText('na', 1735, 945, {
        size: 19, cell: 28, gap: 5, color: '#9ca8af', border: 'rgba(156,168,175,.48)', fill: 'rgba(0,0,0,.22)',
        progress: p(t, 78.92, 79.08), alpha: 0.82
      });
    }
    g.grain(0.018);
  }

  /* E8 — the second NO misses; the cold heart reignites. */
  function e8(g, t, local, duration) {
    g.fill(C.black);
    const hits = [82.05, 82.35, 82.65, 82.95, 83.25, 83.40, 83.55];
    const power = clamp(hitIndex(t, hits) / hits.length);
    const pulse = impact(t, hits, 0.16);
    const scale = 1 + pulse * 0.018;

    if (power > 0.12) {
      g.radial(960, 540, 390, [
        [0, `rgba(255,127,174,${0.05 + power * 0.15})`],
        [0.48, `rgba(255,90,150,${0.03 + power * 0.08})`],
        [1, 'rgba(255,90,150,0)']
      ]);
    }
    g.save();
    g.ctx.translate(960, 540);
    g.ctx.scale(scale, scale);
    g.ctx.translate(-960, -540);
    g.asset('P10', 740, 320, 440, 440, { filter: 'saturate(.28) brightness(.72) contrast(1.14)' });
    g.asset('P11', 740, 320, 440, 440, {
      filter: 'saturate(.72) brightness(1.05) contrast(1.12)',
      alpha: 0.10 + power * 0.90
    });
    g.restore();

    /* The boxed NO is held in the lower-left before the slash. */
    const noAlpha = 1 - p(t, 82.12, 82.62) * 0.76;
    g.save();
    g.ctx.globalAlpha = noAlpha;
    boxedWord(g, 'NO', 150, 742, {
      size: 104, cell: 142, gap: 14, color: C.paper, border: 'rgba(230,240,245,.72)',
      fill: 'rgba(0,0,0,.24)', progress: p(t, 81.45, 81.70)
    });
    g.restore();

    /* A cold-white blade with a scarlet edge passes just under the heart tip. */
    if (t >= 81.75) {
      const q = ease(p(t, 81.75, 82.08));
      const a = [120, 900], b = [500, 1030], c = [1100, 980], d = [1780, 160];
      const fade = 1 - p(t, 82.30, 82.86) * 0.82;
      cubicPath(g, a, b, c, d, q, C.red, 18, 0.46 * fade);
      cubicPath(g, a, b, c, d, q, C.white, 5, 0.96 * fade);
      const tip = cubic(a, b, c, d, q);
      g.sparks(tip[0], tip[1], 24, 150, { progress: 1, seed: 701, color: C.white, accent: C.red, width: 1.5, alpha: fade });
    }

    if (t >= 81.98 && t < 82.20) {
      g.radial(960, 758, 90, [[0, 'rgba(255,255,255,.82)'], [1, 'rgba(255,255,255,0)']]);
    }
    if (t >= 82.05 && power < 0.42) {
      g.radial(960, 700, 120, [[0, `rgba(150,8,30,${0.42 * (1 - power / 0.42)})`], [1, 'rgba(150,8,30,0)']]);
    }

    boxedWord(g, 'を空振った愛の中で', 635, 222, {
      size: 27, cell: 39, gap: 6, vertical: true, color: '#c8d2d8',
      border: 'rgba(200,210,216,.42)', fill: 'rgba(0,0,0,.18)',
      progress: p(t, 81.55, 82.75), alpha: 0.84
    });

    if (pulse > 0) {
      g.sparks(960, 610, 26, 330, { progress: pulse, seed: 733, color: C.white, accent: C.red, width: 1.5, alpha: 0.72 });
      g.ring(960, 540, 250 + (1 - pulse) * 100, C.red, 2, pulse * 0.34);
    }
    g.vignette(0.34);
    g.grain(0.024);
  }

  /* E9 — three inversion hits, then eight brightness steps into the white door. */
  function e9(g, t, local, duration) {
    if (t < 84.03) {
      const k = t < 83.80 ? 0 : t < 83.95 ? 1 : 2;
      const bg = k % 2 === 0 ? C.white : C.black;
      const fg = k % 2 === 0 ? C.black : C.white;
      g.fill(bg);
      const beatAt = [83.65, 83.80, 83.95][k];
      const q = p(t, beatAt, beatAt + 0.15);
      g.save();
      g.ctx.translate(960, 540);
      g.ctx.scale(1 + q * 0.08, 1 + q * 0.08);
      g.ctx.translate(-960, -540);
      g.asset('P11', 740, 320, 440, 440, {
        filter: k === 1 ? 'grayscale(1) brightness(1.8) contrast(1.4)' : 'invert(1) grayscale(1) contrast(1.6)'
      });
      g.cracks(960, 540, 330, 22, [0.28, 0.66, 1][k], { color: fg, width: 4, seed: 801 + k, branches: 3, alpha: 0.94 });
      boxedWord(g, 'NO', 150, 742, {
        size: 104, cell: 142, gap: 14, color: fg, border: fg, fill: bg,
        alpha: 1 - q * 0.25
      });
      if (k >= 1) g.shards(960, 540, 780, 34, q, {
        seed: 820 + k, colors: [bg, fg, '#777'], stroke: fg, highlight: fg, spin: 0.9, scale: 1.25
      });
      g.restore();
      g.ring(960, 540, 80 + q * 720, fg, 5, 1 - q);
      return;
    }

    g.fill(C.black);
    const times = [84.03, 84.33, 84.63, 84.93, 85.23, 85.53, 85.83, 86.13];
    const colors = ['#000000', '#16050b', '#390711', '#690b1d', '#c20d2b', '#d9dee1', '#ffffff', '#ffffff'];
    const current = hitIndex(t, times) - 1;
    const outerW = 429 + 7 * 154;
    for (let i = 0; i <= current; i++) {
      const w = outerW - i * 154, h = w * 1.05;
      const x = 960 - w / 2, y = 930 - h;
      g.rect(x, y, w, h, colors[i]);
      g.rect(x, y, w, h, null, i === 7 ? C.red : 'rgba(255,255,255,.20)', i === 7 ? 5 : 1);
      if (i === current) {
        const blockColor = i < 4 ? C.white : C.black;
        const blockFill = i < 4 ? C.black : C.white;
        let a = 1;
        if (i === 7) a = 1 - p(t, 86.16, 86.27);
        g.save();
        g.ctx.globalAlpha = a;
        g.boxText('na', 960 - 155, 590, {
          size: 112, cell: 150, gap: 12, align: 'center', color: blockColor,
          border: blockColor, fill: blockFill, borderWidth: 2
        });
        g.restore();
      }
    }
    if (current >= 6) {
      g.radial(960, 650, 900, [[0, 'rgba(255,255,255,.34)'], [0.55, 'rgba(255,255,255,.10)'], [1, 'rgba(255,255,255,0)']]);
    }
    if (current === 7) {
      const q = p(t, 86.13, 86.27);
      g.rect(745.5, 479.55, 429, 450.45, null, C.red, 5);
      g.rect(0, 0, W, H, `rgba(255,255,255,${q * 0.38})`);
    }
    g.grain(0.016);
  }

  /* E10 — the only look back, at the whitest point in the film. */
  function e10(g, t, local, duration) {
    const zoom = CAM.zoom + 0.060 * ease(p(t, 86.43, 86.74)) + 0.020 * p(t, 86.74, 88.49);
    const doorW = lerp(300, 730, zoom), doorH = doorW * 1.05;
    const dl = 960 - doorW / 2, dr = 960 + doorW / 2, doorTop = 930 - doorH;
    shaken(g, t, [86.27, 86.43, 87.03, 87.63], 9, () => {
      g.corridor({ white: true, zoom, bright: 1, person: 'X01', personScale: CAM.personScale, heart: 'P10', heartSize: CAM.heartSize });
      g.rect(dl - 3, doorTop - 3, doorW + 6, doorH + 6, null, 'rgba(255,255,255,.94)', 4);
      g.rect(dl, doorTop, doorW, doorH, null, 'rgba(242,13,47,.34)', 2);

      const flare = 0.38 + impact(t, [86.43], 0.24) * 0.62;
      g.glowLine([[0, doorTop + doorH * 0.48], [W, doorTop + doorH * 0.48]], C.white, 10, 34, flare);
      g.rect(0, doorTop + doorH * 0.48 - 3, W, 6, `rgba(255,255,255,${flare * 0.78})`);
      g.radial(960, doorTop + doorH * 0.45, 980, [[0, `rgba(255,255,255,${0.20 + flare * 0.18})`], [1, 'rgba(255,255,255,0)']]);

      /* Three declaration characters stand on either side of the door. */
      const smash = 1 + (1 - out(p(t, 86.27, 86.43))) * 0.34;
      g.save();
      g.ctx.translate(dl - 410, 704);
      g.ctx.scale(smash, smash);
      g.boxText('未', -140, -140, { size: 218, cell: 280, gap: 0, color: C.black, border: C.black, fill: 'rgba(255,255,255,.04)', borderWidth: 2 });
      g.restore();
      g.save();
      g.ctx.translate(dl - 170, 704);
      g.ctx.scale(smash, smash);
      g.boxText('完', -140, -140, { size: 218, cell: 280, gap: 0, color: C.black, border: C.black, fill: 'rgba(255,255,255,.04)', borderWidth: 2 });
      g.restore();
      g.save();
      g.ctx.translate(dr + 380, 684);
      g.ctx.scale(smash * 1.08, smash * 1.08);
      g.rect(-164, -164, 328, 328, null, 'rgba(255,255,255,.86)', 2);
      outlineChar(g, '成', 0, 0, 286, C.red, { glow: C.white, width: 7, shadowBlur: 26 });
      g.restore();

      if (t >= 86.55) {
        boxedWord(g, 'だって', 112, 884, {
          size: 31, cell: 43, gap: 7, color: C.black, border: 'rgba(0,0,0,.62)',
          fill: 'rgba(255,255,255,.26)', progress: p(t, 86.55, 86.88)
        });
      }
      if (t >= 87.03 && t < 87.63) {
        g.rect(0, 840, W, 240, C.black);
        const gap = lerp(78, 12, ease(p(t, 87.03, 87.18)));
        g.boxText('何度でも', 960, 874, {
          size: 104, cell: 126, gap, align: 'center', color: C.white,
          border: 'rgba(255,255,255,.74)', fill: 'rgba(255,255,255,.03)', borderWidth: 1.2,
          progress: p(t, 87.03, 87.16)
        });
      }
      if (t >= 87.63) {
        g.rect(0, 840, W, 240, C.black);
        for (let i = 0; i < 3; i++) {
          g.boxText('未完成', 112, 850 + i * 70, {
            size: 49, cell: 58, gap: 5, color: C.white, border: 'rgba(255,255,255,.62)',
            fill: 'rgba(255,255,255,.02)', borderWidth: 1
          });
        }
        g.boxText('言うんだ', 1230, 902, {
          size: 69, cell: 82, gap: 8, color: C.white, border: 'rgba(255,255,255,.72)',
          fill: 'rgba(255,255,255,.03)', progress: p(t, 87.63, 87.78)
        });
      }
    });

    if (t >= 86.43 && t < 86.493) g.rect(0, 0, W, H, C.white);
    else if (t >= 86.493 && t < 86.74) g.rect(0, 0, W, H, `rgba(255,255,255,${0.78 * (1 - p(t, 86.493, 86.74))})`);
    if (t >= 86.43 && t < 86.45) g.rect(0, 0, W, H, 'rgba(0,0,0,.28)');
    g.grain(0.020);
  }

  /* E11 — additive black/scarlet overprint on white. */
  const STAMP_TIMES = [88.83, 89.13, 89.43, 89.73, 90.03, 90.18, 90.33, 90.48, 90.63, 90.78, 90.93];
  function e11(g, t, local, duration, openingOnly) {
    if (t < 88.80) {
      const q = ease(p(t, 88.49, 88.80));
      g.corridor({ white: true, zoom: lerp(0.38, 0.72, q), bright: 1, person: 'X01', personScale: CAM.personScale, heart: 'P10', heartSize: CAM.heartSize });
      g.save();
      g.ctx.translate(960, 540);
      g.ctx.scale(1 + q * 2.2, 1 + q * 2.2);
      g.ctx.globalAlpha = 1 - q;
      g.boxText('未', -700, -160, { size: 210, cell: 270, gap: 0, color: C.black, border: C.black, fill: 'rgba(255,255,255,.04)' });
      g.boxText('完', -390, -160, { size: 210, cell: 270, gap: 0, color: C.black, border: C.black, fill: 'rgba(255,255,255,.04)' });
      outlineChar(g, '成', 500, 0, 280, C.red, { glow: C.white, width: 7 });
      g.restore();
      g.rect(0, 0, W, H, `rgba(255,255,255,${q})`);
      return;
    }

    const flash = STAMP_TIMES.some(at => t >= at && t < at + FRAME);
    g.fill(flash ? C.black : C.white);
    const n = hitIndex(t, STAMP_TIMES);
    const slowPush = 1 + p(t, 88.80, 91.06) * 0.025;
    shaken(g, t, STAMP_TIMES, 7.5, () => {
      g.save();
      g.ctx.translate(960, 540);
      g.ctx.scale(slowPush, slowPush);
      g.ctx.translate(-960, -540);
      for (let i = 0; i < n; i++) {
        const at = STAMP_TIMES[i], age = t - at;
        const x = 260 + hash(i * 6.7 + 2) * 1400;
        const y = 170 + hash(i * 9.3 + 5) * 740;
        const rot = (hash(i * 3.1 + 7) - 0.5) * 0.42;
        const slam = 1 + (1 - out(age / 0.09)) * 0.30;
        const red = i % 2 === 1;
        const ink = red ? C.red : flash ? C.white : C.black;
        const slashX = x + (hash(i * 4.4) - 0.5) * 380;
        const slashY = y + (hash(i * 7.7) - 0.5) * 260;
        taperedSlash(g, slashX - 520, slashY + 180, slashX + 520, slashY - 180, 20 + hash(i) * 18, C.red, 0.92);
        g.transform(x, y, slam, rot, () => {
          g.boxText('na', -180, -180, {
            size: 252, cell: 360, gap: 0, color: ink,
            border: ink, fill: null, borderWidth: 2.2,
            alpha: 0.96
          });
        });
      }
      g.restore();
    });
    if (!openingOnly) g.grain(0.014);
  }

  /* E12 — the only NO that hits, then absolute white and one red line. */
  function e12(g, t, local, duration) {
    if (t >= 92.07 && t < 92.07 + FRAME) {
      g.fill(C.black);
      return;
    }

    if (t < 91.23) {
      e11(g, 91.059, 91.059 - 88.49, 2.57, true);
      const q = ease(p(t, 91.06, 91.40));
      const bladeX = lerp(-240, 2200, q);
      g.rect(0, 0, Math.max(0, bladeX), H, C.white);
      const y = 650 - bladeX * 0.055;
      taperedSlash(g, bladeX - 520, y + 36, bladeX + 80, y - 8, 26, C.red, 0.96);
      g.glowLine([[bladeX - 480, y + 32], [bladeX + 70, y - 8]], C.white, 7, 24, 0.98);
      g.sparks(bladeX + 50, y - 8, 34, 210, { progress: 1, seed: 901, color: C.red, accent: C.white, width: 1.8, alpha: 1 - p(t, 91.30, 91.48) });
    } else {
      g.fill(C.white);
    }

    const d = t - 91.06;
    const scale = Math.exp(0.78 * d);
    const size = 35 * scale, cell = 49 * scale, gap = 7 * scale;
    const text = 'NOを空振った愛の中で';
    const chars = [...text];
    const total = chars.length * cell + (chars.length - 1) * gap;
    let x = 960 - total / 2;
    const y = 540 - cell / 2;
    for (let i = 0; i < chars.length; i++) {
      const reveal = i < 7 ? 91.06 + i * 0.105 : 92.10 + (i - 7) * 0.115;
      if (t >= reveal) {
        const age = t - reveal;
        const flash = age < 0.055;
        g.boxText(chars[i], x, y + (1 - out(age / 0.08)) * 18 * scale, {
          size, cell, gap: 0, color: flash ? C.black : C.red,
          border: C.red, fill: flash ? C.black : null,
          borderWidth: Math.max(1, 1.4 * scale), alpha: 0.98
        });
      }
      x += cell + gap;
    }
  }

  /* E13 — the four-dimensional cliff. Every value is frozen at 93.45. */
  function e13(g, t, local, duration) {
    const savedT = g.t;
    g.t = 93.45;
    g.corridor({
      dark: true, zoom: CAM.zoom, bright: 0.12, shift: 0,
      person: 'M08', personScale: CAM.personScale,
      heart: 'P10', heartSize: CAM.heartSize, ember: true, lock: false, key: false
    });
    g.t = savedT;
    g.letterbox(78, 78);
  }

  MV.addScene('E1', 64.83, 67.35, e1);
  MV.addScene('E2', 67.35, 69.46, e2);
  MV.addScene('E3', 69.46, 72.14, e3);
  MV.addScene('E4', 72.14, 74.03, e4);
  MV.addScene('E5', 74.03, 76.62, e5);
  MV.addScene('E6', 76.62, 78.90, e6);
  MV.addScene('E7', 78.90, 81.45, e7);
  MV.addScene('E8', 81.45, 83.65, e8);
  MV.addScene('E9', 83.65, 86.27, e9);
  MV.addScene('E10', 86.27, 88.49, e10);
  MV.addScene('E11', 88.49, 91.06, e11);
  MV.addScene('E12', 91.06, 93.45, e12);
  MV.addScene('E13', 93.45, 95.06, e13);
})();
