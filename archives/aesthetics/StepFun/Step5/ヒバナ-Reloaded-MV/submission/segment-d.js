/* ヒバナ -Reloaded- / segment D
   First chorus: the sealed screen gives way to an interior theatre.
   Deterministic still-image motion graphics; no modules, fetches or libraries. */
(function(){
  'use strict';

  const MV = window.MV;
  const W = MV.W, H = MV.H, C = MV.C, FONT = MV.FONT, MONO = MV.MONO;
  const TAU = MV.TAU;
  const clamp = MV.clamp, lerp = MV.lerp, ease = MV.ease, out = MV.out, hash = MV.hash;
  const BEAT = 0.300;
  const FRAME = 1 / 60;
  const INK = '#05070a';

  const p = (t, a, b) => clamp((t - a) / (b - a));
  const rgba = (hex, a) => {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(x => x + x).join('') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp(a)})`;
  };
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
  const boxedWord = (g, text, x, y, o = {}) => {
    const chars = [...text];
    const size = o.size ?? 34, cell = o.cell ?? size * 1.42, gap = o.gap ?? 7;
    const total = chars.length * cell + Math.max(0, chars.length - 1) * gap;
    let ox = x;
    if (o.align === 'center') ox -= total / 2;
    else if (o.align === 'right') ox -= total;
    const progress = o.progress ?? 1;
    for (let i = 0; i < chars.length; i++) {
      const st = o.styles ? o.styles[i] || {} : {};
      const prog = clamp(progress * chars.length - i);
      if (prog <= 0) continue;
      g.boxText(chars[i], ox + i * (cell + gap) + (st.dx || 0), y + (st.dy || 0), {
        size, cell, gap: 0,
        color: st.color || o.color || C.paper,
        border: st.border || o.border || 'rgba(220,232,238,.62)',
        fill: st.fill === undefined ? (o.fill ?? 'rgba(4,7,10,.24)') : st.fill,
        borderWidth: o.borderWidth ?? 1,
        alpha: (o.alpha ?? 1) * (st.alpha ?? 1) * prog,
        progress: 1,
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
      g.ctx.shadowBlur = o.shadowBlur ?? 18;
    }
    g.ctx.strokeStyle = color;
    g.ctx.lineWidth = o.width ?? 2.2;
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
  const cubicTangent = (a, b, c, d, u) => {
    const v = 1 - u;
    return [
      3 * v * v * (b[0] - a[0]) + 6 * v * u * (c[0] - b[0]) + 3 * u * u * (d[0] - c[0]),
      3 * v * v * (b[1] - a[1]) + 6 * v * u * (c[1] - b[1]) + 3 * u * u * (d[1] - c[1])
    ];
  };
  const cubicPath = (g, a, b, c, d, from, to, color, width, alpha = 1) => {
    const pts = [];
    const n = 42;
    for (let i = 0; i <= n; i++) pts.push(cubic(a, b, c, d, lerp(from, to, i / n)));
    g.line(pts, color, width, alpha);
  };
  const curvePoints = (a, b, sag, n = 18) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const q = i / n, w = 4 * q * (1 - q);
      pts.push([lerp(a[0], b[0], q), lerp(a[1], b[1], q) + sag * w]);
    }
    return pts;
  };
  const jagged = (g, x1, y1, x2, y2, seed, color, width = 2, alpha = 1, steps = 12) => {
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const q = i / steps;
      const j = i === 0 || i === steps ? 0 : (hash(seed + i * 7.13) - 0.5) * Math.min(42, len * 0.075);
      pts.push([x1 + dx * q + nx * j, y1 + dy * q + ny * j]);
    }
    g.line(pts, color, width, alpha);
    return pts;
  };

  /* D1 — the screen breaks and the pink heart becomes the only warm source. */
  function ellipseWordRing(g, t, cx, cy, front, gap) {
    const phrase = '終わんない愛を';
    const chars = [...phrase, ...phrase];
    for (let i = 0; i < chars.length; i++) {
      const a = i / chars.length * TAU + t * 0.205;
      const depth = Math.sin(a);
      if ((depth >= 0) !== front) continue;
      const da = Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2));
      if (front && gap > 0 && Math.abs(da) < 0.10 + gap * 0.34) continue;
      const rX = 535, rY = 196;
      const x = cx + Math.cos(a) * rX;
      const y = cy + Math.sin(a) * rY;
      const s = 0.72 + (depth + 1) * 0.14;
      const cell = 47 * s, size = 33 * s;
      const reveal = p(t, 45.63 + i * 0.032, 45.76 + i * 0.032);
      if (reveal <= 0) continue;
      const alpha = reveal * (0.30 + (depth + 1) * 0.31) * (front ? 1 : 0.72);
      g.transform(x, y, s, Math.sin(a) * 0.08, () => {
        g.boxText(chars[i], -cell / 2, -cell / 2, {
          size, cell, gap: 0, color: chars[i] === '愛' ? '#ffd4e1' : C.paper,
          border: chars[i] === '愛' ? 'rgba(255,190,212,.86)' : 'rgba(215,230,238,.48)',
          fill: 'rgba(4,7,10,.20)', alpha
        });
      });
    }
  }

  function d1(g, t, local, duration) {
    const cx = 960, cy = 603;
    const gap = ease(p(t, 47.733, 47.86));
    const love = impact(t, [46.43], 0.24);
    const nai = impact(t, [47.733], 0.18);
    const pulse = 0.82 + love * 0.28 - gap * 0.22 + nai * 0.12;

    g.gradientRect(0, 0, W, H, [[0, '#030507'], [0.52, '#090d12'], [1, '#020304']]);
    g.radial(cx, cy, 790, [
      [0, `rgba(255,126,174,${0.26 * pulse})`],
      [0.28, `rgba(255,91,151,${0.12 * pulse})`],
      [0.68, 'rgba(70,105,125,.035)'],
      [1, 'rgba(0,0,0,0)']
    ]);

    for (let i = 0; i < 26; i++) {
      const a = i / 26 * TAU + hash(i * 3.7) * 0.18;
      const r0 = 175 + hash(i * 8.1) * 80;
      const r1 = 760 + hash(i * 2.9) * 310;
      g.line([
        [cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.72],
        [cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.72]
      ], i % 6 === 0 ? 'rgba(255,154,190,.16)' : 'rgba(167,198,214,.055)', 1, 0.55 + pulse * 0.25);
    }

    /* Dark mirror fragments float around the heart; only their heart-facing edge catches pink. */
    for (let i = 0; i < 17; i++) {
      const side = i % 2 ? 1 : -1;
      const x = cx + side * (390 + hash(i * 4.3) * 520) + Math.sin(t * 0.22 + i) * 8;
      const y = 150 + hash(i * 7.9) * 760 + Math.cos(t * 0.18 + i * 1.7) * 7;
      const s = 24 + hash(i * 11.1) * 66;
      const rot = hash(i * 5.2) * TAU + t * 0.018 * side;
      const pts = [[-s * .62, -s * .22], [s * .12, -s * .58], [s * .68, s * .04], [s * .16, s * .56], [-s * .48, s * .31]]
        .map(q => [x + q[0] * Math.cos(rot) - q[1] * Math.sin(rot), y + q[0] * Math.sin(rot) + q[1] * Math.cos(rot)]);
      g.poly(pts, i % 3 ? '#0a1016' : '#111a22', 'rgba(185,215,230,.24)', 1, 0.88);
      g.line([pts[0], pts[2]], `rgba(255,151,187,${0.18 + pulse * 0.16})`, 1.2, 0.8);
    }

    ellipseWordRing(g, t, cx, cy, false, gap);

    const push = 1 + 0.055 * ease(p(t, 45.63, 48.63)) + impact(t, [45.63, 45.81], 0.16) * 0.012;
    shaken(g, t, [45.63, 45.81], 9, () => {
      g.save();
      g.ctx.translate(cx, cy);
      g.ctx.scale(push, push);
      g.ctx.translate(-cx, -cy);
      g.asset('M22', 443, -110, 920, 1159, {
        filter: 'saturate(.88) brightness(.79) contrast(1.10)'
      });
      g.restore();
    });

    ellipseWordRing(g, t, cx, cy, true, gap);

    /* The two vertical lyric columns sit outside the figure, not as subtitles. */
    const leftChars = [...'抱いていたく'];
    leftChars.forEach((ch, i) => {
      g.boxText(ch, 138, 286 + i * 55, {
        size: 32, cell: 45, gap: 0, color: C.paper,
        border: 'rgba(215,230,238,.48)', fill: 'rgba(4,7,10,.20)',
        progress: p(t, 46.18 + i * 0.075, 46.30 + i * 0.075), alpha: 0.88
      });
    });
    [...'ないの'].forEach((ch, i) => {
      g.boxText(ch, 1722, 366 + i * 58, {
        size: i < 2 ? 37 : 32, cell: i < 2 ? 52 : 45, gap: 0,
        color: i < 2 ? C.red : C.paper,
        border: i < 2 ? 'rgba(242,13,47,.82)' : 'rgba(215,230,238,.48)',
        fill: 'rgba(4,7,10,.22)', progress: p(t, 46.72 + i * 0.10, 46.84 + i * 0.10), alpha: 0.94
      });
    });

    if (t >= 48.16) {
      const q = out(p(t, 48.16, 48.34));
      g.boxText('もっと', 112, 842 + (1 - q) * 24, {
        size: 35, cell: 49, gap: 8, color: C.paper,
        border: 'rgba(225,238,245,.66)', fill: 'rgba(3,6,9,.48)',
        progress: p(t, 48.16, 48.31), alpha: 0.96
      });
    }

    /* C7's fragments are still leaving the lens; the last two whip toward D2. */
    const burst = p(t, 45.63, 46.13);
    if (burst < 1) {
      g.shards(cx, cy, 1120, 34, burst, {
        seed: 301, colors: ['#070b10', '#101923', '#26333d', '#40101d'],
        stroke: 'rgba(220,235,245,.42)', highlight: 'rgba(255,167,197,.64)',
        spin: 0.42, scale: 1.25, alpha: 1 - burst
      });
      g.ripple(cx, cy, 80 + out(burst) * 850, C.pink, 3, (1 - burst) * 0.72);
    }
    if (t >= 48.16) {
      const q = ease(p(t, 48.16, 48.63));
      for (let i = 0; i < 2; i++) {
        const x = lerp(1760 + i * 180, -260 - i * 160, q);
        const y = lerp(180 + i * 260, 890 + i * 130, q);
        const s = 150 + i * 55;
        g.save();
        g.ctx.filter = 'blur(2.5px)';
        g.poly([[x - s, y - s * .22], [x + s * .18, y - s * .62], [x + s * .72, y + s * .12], [x - s * .12, y + s * .55]], '#080d13', 'rgba(255,160,193,.30)', 2, 0.78);
        g.restore();
      }
    }

    g.vignette(0.54);
    g.grain(0.034);
  }

  /* D2 — two impacts, then every crack is welded into D3's eye-height seam. */
  function compressedCracks(g, cx, cy, seam, q, color, seed, count, alpha) {
    for (let i = 0; i < count; i++) {
      const a = i / count * TAU + (hash(seed + i) - .5) * .16;
      const pts = [[cx, cy]];
      for (let j = 1; j <= 7; j++) {
        const rr = 1040 * (j / 7) * (0.58 + hash(seed + i * 13 + j) * .42);
        const aa = a + (hash(seed + i * 17 + j) - .5) * .10;
        const x = cx + Math.cos(aa) * rr;
        const y0 = cy + Math.sin(aa) * rr;
        const y = lerp(y0, seam + (hash(seed + i * 23 + j) - .5) * 9, q);
        pts.push([x, y]);
      }
      g.line(pts, color, i % 4 === 0 ? 3.2 : 1.5, alpha * (i % 4 === 0 ? 1 : .62));
    }
  }

  function d2(g, t, local, duration) {
    const hit1 = 48.633, hit2 = 48.933;
    const id = t < hit1 ? 'M22' : t < hit2 ? 'D09' : 'D10';
    const seam = 410;
    const compress = ease(p(t, 49.04, 49.23));
    const bars = ease(p(t, hit2, hit2 + 0.10));

    g.fill('#040609');
    for (let i = -8; i < 22; i++) {
      g.line([[i * 120, 0], [i * 120 + 620, H]], 'rgba(160,190,205,.035)', 1);
    }

    shaken(g, t, [hit1, hit2], 10, () => {
      g.save();
      g.ctx.translate(960, 540);
      const z = 1 + 0.025 * p(t, 48.63, 49.23) + impact(t, [hit1, hit2], .14) * .018;
      g.ctx.scale(z, z);
      g.ctx.translate(-960, -540);
      g.asset(id, 0, 0, W, H, {
        source: [416, 699, 720, 720], mode: 'cover',
        filter: id === 'D10' ? 'saturate(.16) brightness(.88) contrast(1.22)' : 'saturate(.94) brightness(.86) contrast(1.12)'
      });
      g.restore();

      if (t >= hit1) {
        const q = ease(p(t, hit1, hit1 + .12));
        compressedCracks(g, 960, 540, seam, compress, t < hit2 ? '#ffd1df' : '#eaf8ff', 401, t < hit2 ? 15 : 25, (t < hit2 ? .82 : .94) * q);
        g.radial(960, 540, 280 + impact(t, [hit1, hit2], .16) * 130, [
          [0, t < hit2 ? 'rgba(255,205,222,.34)' : 'rgba(225,247,255,.42)'],
          [0.32, t < hit2 ? 'rgba(255,105,164,.16)' : 'rgba(170,225,245,.12)'],
          [1, 'rgba(0,0,0,0)']
        ]);
      }

      if (compress > 0) {
        g.glowLine([[0, seam], [W, seam]], '#f4fbff', 3 + compress * 5, 16 + compress * 14, compress);
        g.line([[0, seam - 8], [W, seam - 8]], 'rgba(210,240,255,.42)', 1, compress);
        g.line([[0, seam + 8], [W, seam + 8]], 'rgba(210,240,255,.24)', 1, compress);
      }

      if (t >= hit2) {
        const q = out(p(t, hit2, hit2 + .16));
        for (let i = 0; i < 5; i++) {
          const ex = i % 2 ? W + 80 : -80;
          const ey = 250 + i * 128;
          const sx = 960 + (hash(i * 4.1) - .5) * 180;
          const sy = 500 + (hash(i * 7.3) - .5) * 120;
          g.line([[sx, sy], [lerp(sx, ex, q), lerp(sy, ey, q)]], C.red, 1.4, .62 * (1 - p(t, 49.12, 49.23)));
        }
      }
    });

    if (t >= hit1) {
      const q = out(p(t, hit1, hit1 + .14));
      const y = lerp(-150, 742, q);
      boxedWord(g, 'ちゃん', 960, y, {
        size: 66, cell: 88, gap: 10, align: 'center', color: '#ffe7ee',
        border: 'rgba(255,214,226,.82)', fill: 'rgba(34,5,13,.66)', alpha: 1 - p(t, 49.05, 49.23) * .35
      });
    }
    if (t >= hit2) {
      const q = out(p(t, hit2, hit2 + .12));
      boxedWord(g, 'と', 960, lerp(-120, 770, q), {
        size: 72, cell: 96, gap: 0, align: 'center', color: C.white,
        border: 'rgba(235,248,255,.9)', fill: 'rgba(4,9,13,.72)', alpha: 1 - p(t, 49.08, 49.23) * .45
      });
    }

    const f = impact(t, [hit1, hit2], .075);
    if (f > 0) g.rect(0, 0, W, H, `rgba(240,250,255,${f * .58})`);
    g.rect(0, 0, W, 96 * bars, '#000');
    g.rect(0, H - 210 * bars, W, 210 * bars, '#000');
    g.vignette(.48);
    g.grain(.030);
  }

  /* D3 — the eye seam, the fist, and the string that cannot hold. */
  function brokenWord(g, text, x, y, size, cell, gap, q) {
    const chars = [...text];
    for (let i = 0; i < chars.length; i++) {
      const bx = x + i * (cell + gap), by = y;
      if (q <= 0) {
        g.boxText(chars[i], bx, by, {
          size, cell, gap: 0, color: C.paper,
          border: 'rgba(225,238,245,.62)', fill: 'rgba(5,8,11,.26)'
        });
        continue;
      }
      for (let part = 0; part < 2; part++) {
        g.save();
        g.ctx.beginPath();
        if (part === 0) {
          g.ctx.moveTo(bx, by);
          g.ctx.lineTo(bx + cell, by);
          g.ctx.lineTo(bx + cell, by + cell * .54);
          g.ctx.lineTo(bx, by + cell * .76);
        } else {
          g.ctx.moveTo(bx, by + cell * .76);
          g.ctx.lineTo(bx + cell, by + cell * .54);
          g.ctx.lineTo(bx + cell, by + cell);
          g.ctx.lineTo(bx, by + cell);
        }
        g.ctx.closePath();
        g.ctx.clip();
        const dir = part ? 1 : -1;
        g.boxText(chars[i], bx + dir * q * (part ? 30 : 19), by + dir * q * (part ? 12 : 8), {
          size, cell, gap: 0, color: C.red,
          border: 'rgba(242,13,47,.84)', fill: 'rgba(45,3,10,.42)'
        });
        g.restore();
      }
    }
  }

  function ecg(g, x0, x1, y, t, broken) {
    const pts = [];
    const period = broken ? 210 : lerp(178, 96, p(t, 49.23, 49.83));
    for (let x = x0; x <= x1; x += 6) {
      let yy = y;
      if (broken) {
        const q = x - x0;
        if (q > 105 && q < 118) yy -= 74;
        else if (q >= 118 && q < 130) yy += 42;
        else if (q >= 130 && q < 141) yy -= 17;
      } else {
        const q = (x - x0 + t * 52) % period;
        if (q > period * .34 && q < period * .43) yy -= 62;
        else if (q >= period * .43 && q < period * .51) yy += 35;
        else if (q >= period * .51 && q < period * .57) yy -= 13;
      }
      pts.push([x, yy]);
    }
    g.line(pts, broken ? C.red : 'rgba(210,232,242,.72)', broken ? 2.4 : 1.6, broken ? .95 : .68);
  }

  function d3(g, t, local, duration) {
    const eyeY = 410;
    const breakAt = 49.833;
    const broken = t >= breakAt;
    const steps = hitIndex(t, [49.533, breakAt, 50.133]);
    const topBar = 96 - steps * 24;
    const bottomBar = 210 + steps * 15;
    const push = 1 + 0.026 * p(t, 49.23, 50.43) + (broken ? .034 : 0);

    g.gradientRect(0, 0, W, H, [[0, '#05080b'], [.58, '#10171d'], [1, '#030506']]);
    g.radial(1320, 410, 660, [[0, 'rgba(185,220,235,.10)'], [1, 'rgba(0,0,0,0)']]);

    const wordQ = broken ? ease(p(t, breakAt, breakAt + .15)) : 0;
    brokenWord(g, '不安', 78, 352, 154, 202, 16, wordQ);

    shaken(g, t, [breakAt], 11, () => {
      g.save();
      g.ctx.translate(1280, eyeY);
      g.ctx.scale(push, push);
      g.ctx.translate(-1280, -eyeY);
      g.asset('M23', 560, -225, 1431, 1603, {
        filter: 'saturate(.62) brightness(.76) contrast(1.16)'
      });
      g.restore();
    });

    /* A hard black diagonal carries the lyric in front of the chest. */
    const strip = ease(p(t, 49.37, 49.55));
    if (strip > 0) {
      g.save();
      g.ctx.globalAlpha = strip;
      g.transform(1210, 724, 1, -0.14, () => {
        g.poly([-560, -78, 560, -78, 560, 78, -560, 78], 'rgba(2,4,6,.95)');
        g.line([[-560, -78], [560, -78]], C.red, 3.4, .92);
      });
      g.restore();
      const chars = [...'にしてよ'];
      chars.forEach((ch, i) => {
        const q = out(p(t, 49.43 + i * .095, 49.55 + i * .095));
        if (q <= 0) return;
        g.transform(930 + i * 108 - (1 - q) * 90, 686 - i * 15, 1, -0.14, () => {
          g.boxText(ch, -31, -31, {
            size: 43, cell: 62, gap: 0, color: C.paper,
            border: 'rgba(235,244,249,.70)', fill: 'rgba(0,0,0,.20)', alpha: q
          });
        });
      });
    }

    const fist = [1352, 874];
    const starts = [[-80, 610], [-80, 770], [2000, 565], [2000, 930], [80, 1010]];
    const tensionBefore = .20 + .66 * p(t, 49.23, breakAt);
    for (let i = 0; i < starts.length; i++) {
      const a = starts[i];
      if (!broken) {
        const tremble = Math.sin(t * (31 + i * 4) + i) * (1 - tensionBefore) * 5;
        const sag = (1 - tensionBefore) * (54 + i * 6);
        g.line(curvePoints([a[0] + tremble, a[1]], fist, sag), C.red, i === 1 ? 2.2 : 1.5, .84);
      } else {
        const age = t - breakAt;
        if (age < .28) {
          const q = out(age / .28);
          const mid = [lerp(a[0], fist[0], .58), lerp(a[1], fist[1], .58)];
          const endA = [mid[0] + (i % 2 ? 1 : -1) * q * 120, mid[1] - q * 80];
          const startB = [fist[0] + (i % 2 ? 1 : -1) * q * 80, fist[1] + q * 115];
          const endB = [lerp(fist[0], a[0], .36), lerp(fist[1], a[1], .36)];
          g.line([a, mid, endA], C.red, 1.8, 1 - q);
          g.line([startB, endB], C.red, 1.8, 1 - q);
        }
      }
    }
    if (!broken) {
      g.radial(fist[0], fist[1], 100 + tensionBefore * 45, [
        [0, `rgba(122,5,24,${.24 + tensionBefore * .22})`],
        [1, 'rgba(90,7,22,0)']
      ]);
      g.circle(fist[0], fist[1], 5 + tensionBefore * 4, '#6f0719');
    } else {
      const q = impact(t, [breakAt], .20);
      if (q > 0) g.sparks(fist[0], fist[1], 24, 210, { progress: 1, seed: 455, color: C.white, accent: C.red, width: 1.6, alpha: q });
    }

    /* The seam remains the brightest line, but the trace steps around the eyes. */
    g.glowLine([[0, eyeY], [W, eyeY]], '#f2fbff', 3.2, 15, .88);
    g.line([[0, eyeY - 10], [W, eyeY - 10]], 'rgba(220,242,252,.24)', 1, .8);
    g.line([[0, eyeY + 10], [W, eyeY + 10]], 'rgba(220,242,252,.16)', 1, .8);
    ecg(g, 56, 1115, eyeY + 35, t, broken);
    ecg(g, 1540, 1864, eyeY + 35, t, broken);
    g.micro(broken ? 'FLAT / 00' : 'PULSE / RISING', 66, eyeY - 28, {
      size: 12, spacing: 2, color: broken ? C.red : '#9fb2bd'
    });

    if (broken) {
      const q = ease(p(t, breakAt, breakAt + .16));
      jagged(g, 54, 500, 620, 414, 470, C.white, 3.2, q, 15);
      g.line([[54, 506], [620, 420]], C.red, 1.4, q * .85);
    }

    const flash = impact(t, [breakAt], .085);
    if (flash > 0) g.rect(0, 0, W, H, `rgba(245,251,255,${flash * .68})`);
    g.rect(0, 0, W, topBar, '#000');
    g.rect(0, H - bottomBar, W, bottomBar, '#000');
    g.vignette(.56);
    g.grain(.032);
  }

  /* D4 — a real perspective rig keeps P02 fixed while the theatre dilates around it. */
  function theatreProject(x, y, z, cam, yaw, pitch) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const rx = x * cy + z * sy;
    const rz = -x * sy + z * cy;
    const yy = y * Math.cos(pitch) - rz * Math.sin(pitch);
    const den = rz * Math.cos(pitch) + y * Math.sin(pitch) + cam;
    const f = cam;
    return [960 + f * rx / den, 455 + f * yy / den, den];
  }

  function theatreArch(g, z, width, spring, rise, cam, yaw, pitch, color, lw, alpha) {
    const pts = [];
    pts.push(theatreProject(-width, 405, z, cam, yaw, pitch));
    pts.push(theatreProject(-width, spring, z, cam, yaw, pitch));
    for (let i = 0; i <= 28; i++) {
      const a = Math.PI - i / 28 * Math.PI;
      pts.push(theatreProject(Math.cos(a) * width, spring - Math.sin(a) * rise, z, cam, yaw, pitch));
    }
    pts.push(theatreProject(width, 405, z, cam, yaw, pitch));
    g.line(pts, color, lw, alpha);
  }

  function theatreString(g, start, end, tension, phase, alpha) {
    const sag = (1 - tension) * 64;
    const tremble = Math.sin(phase) * (1 - tension) * 4;
    const mid = [(start[0] + end[0]) / 2 + tremble, (start[1] + end[1]) / 2 + sag];
    const pts = [];
    for (let i = 0; i <= 20; i++) {
      const q = i / 20, v = 1 - q;
      pts.push([v * v * start[0] + 2 * v * q * mid[0] + q * q * end[0], v * v * start[1] + 2 * v * q * mid[1] + q * q * end[1]]);
    }
    g.line(pts, C.red, tension > .82 ? 1.8 : 1.35, alpha);
  }

  function d4(g, t, local, duration) {
    const reveal = ease(p(t, 50.43, 51.13));
    const wordPush = ease(p(t, 51.13, 52.33));
    const lampTimes = [51.43, 51.58, 51.73, 51.88, 52.03, 52.18, 52.33, 52.57];
    const forwardZoom = reveal * .68 + wordPush * .28 + hitIndex(t, lampTimes) * .006;
    let zoom = forwardZoom;
    if (t >= 52.57) zoom = 1.008 - ease(p(t, 52.57, 52.91)) * .56;
    const cam = 1650 - zoom * 1050;
    const yaw = zoom * .15;
    const pitch = zoom * .035;
    const full = t >= 51.13;
    const flicker = full ? 1 : .58 + impact(t, [50.73, 50.93], .12) * .42;

    g.fill('#05080b');
    g.radial(960, 455, 880, [[0, `rgba(90,125,145,${.12 + flicker * .08})`], [1, 'rgba(0,0,0,0)']]);

    /* Blueprint sky at the back of the stage. */
    for (let i = -8; i <= 8; i++) {
      const a = theatreProject(i * 130, -620, 1580, cam, yaw, pitch);
      const b = theatreProject(i * 130, 405, 1580, cam, yaw, pitch);
      g.line([a, b], 'rgba(120,190,215,.10)', 1);
    }
    for (let i = 0; i < 9; i++) {
      const y = -620 + i * 128;
      const a = theatreProject(-1040, y, 1580, cam, yaw, pitch);
      const b = theatreProject(1040, y, 1580, cam, yaw, pitch);
      g.line([a, b], 'rgba(120,190,215,.08)', 1);
    }

    /* Floor boards and survey ticks share the same perspective as the arches. */
    for (let i = -8; i <= 8; i++) {
      const a = theatreProject(i * 125, 405, -80, cam, yaw, pitch);
      const b = theatreProject(i * 125, 405, 1780, cam, yaw, pitch);
      g.line([a, b], 'rgba(178,205,218,.13)', i % 4 === 0 ? 1.5 : .8);
    }
    for (let z = 0; z <= 1800; z += 150) {
      const a = theatreProject(-1000, 405, z, cam, yaw, pitch);
      const b = theatreProject(1000, 405, z, cam, yaw, pitch);
      g.line([a, b], 'rgba(178,205,218,.10)', 1);
    }

    /* Five receding arches and their pulleys. */
    const archZ = [40, 360, 680, 1000, 1320];
    for (let k = archZ.length - 1; k >= 0; k--) {
      const z = archZ[k];
      theatreArch(g, z, 650 - k * 18, -120 + k * 8, 400 - k * 10, cam, yaw, pitch,
        k === 0 ? 'rgba(218,235,243,.74)' : `rgba(151,190,208,${.48 - k * .055})`, k === 0 ? 3 : 1.4, 1);
      theatreArch(g, z + 34, 612 - k * 18, -104 + k * 8, 366 - k * 10, cam, yaw, pitch,
        'rgba(99,231,255,.20)', 1, .8);
      for (const x of [-510, 510]) {
        const q = theatreProject(x, -475 + k * 9, z, cam, yaw, pitch);
        g.circle(q[0], q[1], k === 0 ? 8 : 5, '#0a1015', 'rgba(210,230,240,.55)', 1.2);
      }
    }

    /* Side curtains, top valance and two balcony boxes. */
    for (const side of [-1, 1]) {
      const pts = [
        theatreProject(side * 720, 405, 30, cam, yaw, pitch),
        theatreProject(side * 720, -120, 30, cam, yaw, pitch),
        theatreProject(side * 1000, -180, 30, cam, yaw, pitch),
        theatreProject(side * 1080, 405, 30, cam, yaw, pitch)
      ];
      g.poly(pts, '#090e13', 'rgba(170,200,215,.28)', 1.5);
      for (let i = 0; i < 5; i++) {
        const x = side * (750 + i * 62);
        const a = theatreProject(x, 390, 34, cam, yaw, pitch);
        const b = theatreProject(x - side * 30, -150, 34, cam, yaw, pitch);
        g.line([a, b], i === 0 ? 'rgba(242,13,47,.62)' : 'rgba(120,155,175,.16)', i === 0 ? 3 : 2);
      }
      const box = [
        theatreProject(side * 870, 310, 900, cam, yaw, pitch),
        theatreProject(side * 1170, 310, 900, cam, yaw, pitch),
        theatreProject(side * 1170, -10, 900, cam, yaw, pitch),
        theatreProject(side * 870, -10, 900, cam, yaw, pitch)
      ];
      g.poly(box, 'rgba(7,11,15,.88)', 'rgba(175,205,220,.32)', 1.4);
      g.line([box[0], box[1]], C.red, 3, .62);
    }
    const valance = [
      theatreProject(-820, -500, 20, cam, yaw, pitch),
      theatreProject(820, -500, 20, cam, yaw, pitch),
      theatreProject(720, -625, 20, cam, yaw, pitch),
      theatreProject(-720, -625, 20, cam, yaw, pitch)
    ];
    g.poly(valance, '#080c10', 'rgba(190,215,228,.34)', 1.5);
    for (let i = -6; i <= 6; i++) {
      const a = theatreProject(i * 118, -505, 24, cam, yaw, pitch);
      const b = theatreProject(i * 104, -610, 24, cam, yaw, pitch);
      g.line([a, b], 'rgba(150,185,205,.14)', 1.2);
    }

    /* Audience rows rush past the camera as the focal length falls. */
    const rows = [1340, 1160, 980, 800, 620, 440, 260];
    for (const z of rows) {
      for (let i = -7; i <= 7; i++) {
        const x = i * 128 + (z % 256 ? 34 : 0);
        const den = theatreProject(x, 0, z, cam, yaw, pitch)[2];
        if (den < 145) continue;
        const base = theatreProject(x, 405, z, cam, yaw, pitch);
        const back = theatreProject(x, 270, z, cam, yaw, pitch);
        const ww = Math.abs(theatreProject(x + 48, 405, z, cam, yaw, pitch)[0] - base[0]);
        const hh = Math.abs(base[1] - back[1]);
        if (ww > 520 || hh > 520) continue;
        g.poly([[base[0] - ww, base[1]], [base[0] + ww, base[1]], [back[0] + ww * .82, back[1]], [back[0] - ww * .82, back[1]]],
          '#090d11', 'rgba(145,178,196,.22)', 1);
        g.line([[back[0] - ww * .82, back[1]], [back[0] + ww * .82, back[1]]], 'rgba(200,220,232,.16)', 1);
      }
    }

    /* The spotlight is a volume, not a neon overlay. */
    const cone = [
      theatreProject(-150, -610, 260, cam, yaw, pitch),
      theatreProject(150, -610, 260, cam, yaw, pitch),
      theatreProject(510, 405, 0, cam, yaw, pitch),
      theatreProject(-510, 405, 0, cam, yaw, pitch)
    ];
    g.poly(cone, `rgba(225,242,250,${.035 + flicker * .075})`);
    g.ellipse(960, 806, 430, 74, `rgba(225,242,250,${.04 + flicker * .10})`, 'rgba(225,242,250,.20)', 1.2);
    for (let i = 0; i < 18; i++) {
      const x = 660 + hash(i * 6.7) * 600;
      const y = 300 + hash(i * 9.1) * 460;
      g.circle(x, y, 1 + hash(i) * 1.8, `rgba(230,245,250,${.08 + flicker * .16})`);
    }

    /* Strings attach to pulleys, curtain edges and deck slots; P02 never moves. */
    const disc = [960, 455], radius = 200;
    const starts = [
      theatreProject(-510, -475, 40, cam, yaw, pitch),
      theatreProject(-250, -520, 40, cam, yaw, pitch),
      theatreProject(250, -520, 40, cam, yaw, pitch),
      theatreProject(510, -475, 40, cam, yaw, pitch),
      theatreProject(-720, -80, 30, cam, yaw, pitch),
      theatreProject(-720, 210, 30, cam, yaw, pitch),
      theatreProject(720, -80, 30, cam, yaw, pitch),
      theatreProject(720, 210, 30, cam, yaw, pitch),
      theatreProject(-330, 405, -20, cam, yaw, pitch),
      theatreProject(330, 405, -20, cam, yaw, pitch)
    ];
    for (let i = 0; i < starts.length; i++) {
      const a = -Math.PI * .92 + i / starts.length * TAU;
      const end = [disc[0] + Math.cos(a) * radius, disc[1] + Math.sin(a) * radius];
      let tension = .16 + .70 * ease(p(t, 51.13, 51.22));
      if (t >= 51.43) tension = Math.max(tension, impact(t, lampTimes, .14) * .96);
      if (!full) tension = Math.max(tension, impact(t, [50.73, 50.93], .13) * (i < 5 ? .94 : .34));
      theatreString(g, starts[i], end, tension, t * 43 + i * 1.9, .78);
    }

    g.asset('P02', 760, 255, 400, 400, {
      rotation: -.08,
      filter: `brightness(${.78 + flicker * .34}) contrast(1.08) saturate(.92)`
    });

    /* A restrained iridescent sweep across the recorded smile. */
    g.save();
    g.ctx.beginPath();
    g.ctx.arc(960, 455, 198, 0, TAU);
    g.ctx.clip();
    const sheenX = lerp(690, 1210, p(t, 50.43, 52.57));
    const sheen = g.ctx.createLinearGradient(sheenX - 130, 250, sheenX + 130, 660);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(.42, `rgba(255,255,255,${.05 + flicker * .10})`);
    sheen.addColorStop(.55, `rgba(99,231,255,${.04 + flicker * .08})`);
    sheen.addColorStop(.70, `rgba(255,127,174,${.03 + flicker * .07})`);
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    g.ctx.fillStyle = sheen;
    g.ctx.fillRect(730, 235, 460, 440);
    g.restore();

    if (t >= 52.23) {
      const q = ease(p(t, 52.23, 52.38));
      jagged(g, 792, 470, 1132, 492, 511, 'rgba(242,250,255,.92)', 2.4, q, 18);
      g.line([[792, 474], [1132, 496]], C.red, 1.1, q * .72);
      for (let i = 0; i < 7; i++) {
        const age = t - 52.23 - i * .012;
        if (age > 0 && age < .42) {
          const x = 830 + hash(i * 4.2) * 270;
          const y = 492 + age * (170 + hash(i) * 130);
          g.poly([[x, y], [x + 5, y + 9], [x - 4, y + 7]], '#dcebf2', null, 0, 1 - age / .42);
        }
      }
    }

    /* Diegetic lyric: vertical on the left, impact word in the light pool, then eight footlights. */
    const leftX = 184 - zoom * 82;
    [...'いないいない'].forEach((ch, i) => {
      g.boxText(ch, leftX, 146 + i * 53, {
        size: 34, cell: 46, gap: 0, color: i < 3 ? C.paper : '#aebdc6',
        border: i < 3 ? 'rgba(230,241,247,.62)' : 'rgba(175,200,215,.38)',
        fill: 'rgba(4,8,11,.42)', progress: p(t, (i < 3 ? 50.43 : 50.73) + (i % 3) * .055, 50.55 + (i % 3) * .055),
        alpha: full ? .74 : .94
      });
    });

    if (t >= 51.13) {
      const age = t - 51.13;
      const q = out(age / .17);
      boxedWord(g, 'ばぁ', 960, lerp(-150, 700, q), {
        size: 104, cell: 142, gap: 12, align: 'center', color: C.white,
        border: 'rgba(248,252,255,.88)', fill: 'rgba(7,11,15,.58)', alpha: .98
      });
      g.ripple(960, 812, 50 + out(clamp(age / .48)) * 470, C.white, 2.2, (1 - clamp(age / .48)) * .62);
      g.sparks(960, 806, 34, 310, { progress: 1, seed: 551, color: C.white, accent: C.red, width: 1.5, alpha: (1 - clamp(age / .55)) * .72 });
      for (let i = 0; i < 22; i++) {
        const a = hash(i * 8.3) * TAU;
        const r = 60 + out(clamp(age / .6)) * (130 + hash(i) * 240);
        g.circle(960 + Math.cos(a) * r, 807 + Math.sin(a) * r * .23, 1.5 + hash(i) * 3.2, `rgba(220,235,242,${(1 - clamp(age / .6)) * .24})`);
      }
    }

    const lyric = [...'で演じて欲しいの'];
    for (let i = 0; i < 8; i++) {
      const x = 486 + i * 137;
      const lit = t >= lampTimes[i];
      g.poly([[x - 25, 858], [x + 25, 858], [x + 17, 879], [x - 17, 879]], lit ? '#dcebf2' : '#141d24', 'rgba(190,215,228,.38)', 1);
      if (lit) {
        g.rect(x - 17, 846, 34, 7, '#f7fcff');
        g.radial(x, 850, 54, [[0, 'rgba(235,248,255,.30)'], [1, 'rgba(235,248,255,0)']]);
        g.text(lyric[i], x, 829, 17, '#dcebf2', { align: 'center', weight: 300, alpha: .86 });
      }
    }

    g.vignette(.50);
    g.grain(.030);
  }

  /* D5–D6 — one uninterrupted overhead rise across four locked key frames. */
  function flyingDebris(g, t, at, count, seed, red) {
    const age = t - at;
    if (age < 0 || age > .72) return;
    const q = age / .72;
    for (let i = 0; i < count; i++) {
      const a = hash(seed + i * 5.7) * TAU;
      const r = 90 + q * (250 + hash(seed + i * 3.1) * 850);
      const x = 960 + Math.cos(a) * r;
      const y = 690 + Math.sin(a) * r * .66;
      const s = (7 + hash(seed + i * 9.3) * 25) * (.35 + q * 1.9);
      const rot = a + q * 1.4;
      const pts = [[-s, -s * .25], [s * .2, -s * .7], [s, s * .18], [-s * .15, s * .62]]
        .map(v => [x + v[0] * Math.cos(rot) - v[1] * Math.sin(rot), y + v[0] * Math.sin(rot) + v[1] * Math.cos(rot)]);
      g.poly(pts, i % 5 === 0 ? (red ? '#8f0b20' : '#d9e6ec') : '#26333c', 'rgba(220,235,245,.42)', 1, 1 - q);
    }
  }

  function overhead(g, t) {
    const start = 52.91, end = 54.83;
    const rise = ease(p(t, start, end));
    const hit2 = 53.833, hit3 = 54.433, hit4 = 54.733;
    const id = t < hit2 ? 'R01' : t < hit3 ? 'R02' : t < hit4 ? 'R03' : 'R04';
    const scale = 1.08 - rise * .30 + impact(t, [hit2, hit3, hit4], .18) * .026;
    const rot = -.018 + rise * .04;
    const smallHits = [53.01, 53.11, 53.21, 53.31, 53.41, 53.51];

    g.fill('#566169');
    g.gradientRect(0, 0, W, H, [[0, '#626d74'], [.55, '#4d585f'], [1, '#303a42']]);

    shaken(g, t, [...smallHits, hit2, hit3, hit4], t >= hit4 ? 13 : 7, () => {
      g.save();
      g.ctx.translate(960, 560);
      g.ctx.rotate(rot);
      g.ctx.scale(scale, scale);
      g.ctx.translate(-960, -560);

      /* Concrete survey slabs remain visible as the camera climbs away. */
      for (let i = -3; i <= 3; i++) {
        g.line([[i * 330, -300], [i * 330, 1380]], 'rgba(25,35,42,.34)', 2);
      }
      for (let i = -2; i <= 4; i++) {
        g.line([[-300, i * 330], [2220, i * 330]], 'rgba(25,35,42,.30)', 2);
      }
      for (let i = 0; i < 28; i++) {
        g.circle(120 + hash(i * 3.3) * 1680, 120 + hash(i * 7.7) * 840, 1.4 + hash(i) * 2.2, 'rgba(225,235,240,.12)');
      }

      g.asset(id, -960, -560, W, H, {
        mode: 'cover', filter: 'saturate(.56) brightness(.76) contrast(1.16)'
      });

      if (t >= hit2) {
        g.cracks(960, 700, 930, t >= hit4 ? 34 : 25, t >= hit3 ? 1 : .62, {
          color: t >= hit4 ? C.red : '#eaf8ff', width: t >= hit4 ? 4.2 : 2.6,
          seed: 601, branches: 3, alpha: t >= hit4 ? .86 : .72
        });
      }
      g.ellipse(960, 690, 420, 300, null, 'rgba(225,240,248,.20)', 1.2);
      g.ellipse(960, 690, 570, 405, null, 'rgba(225,240,248,.10)', 1);

      flyingDebris(g, t, hit2, 20, 611, false);
      flyingDebris(g, t, hit3, 28, 631, false);
      flyingDebris(g, t, hit4, 42, 651, true);
      g.restore();
    });

    /* Dust gathers under the early syllables, then is sucked into the cracks. */
    for (let k = 0; k < smallHits.length; k++) {
      const age = t - smallHits[k];
      if (age < 0 || age > .38) continue;
      const q = age / .38;
      for (let i = 0; i < 8 + k * 2; i++) {
        const a = hash(k * 31 + i * 4.7) * TAU;
        const r = 80 + q * (120 + hash(i * 8.1) * 260);
        g.circle(960 + Math.cos(a) * r, 690 + Math.sin(a) * r * .62, 1.5 + hash(i) * 3.4, `rgba(225,235,240,${(1 - q) * .32})`);
      }
    }

    /* Lower-left request counter and the diagonal lyric are graphic actors, not subtitles. */
    boxedWord(g, 'もっとちゃんと', 92, 846, {
      size: 24, cell: 34, gap: 6, color: '#dce8ee', border: 'rgba(220,235,242,.48)',
      fill: 'rgba(19,28,34,.42)', progress: p(t, 52.91, 53.55), alpha: .86
    });
    const request = Math.floor(p(t, 52.91, 53.55) * 7);
    g.micro('RESPONSE / ' + String(request).padStart(2, '0'), 92, 112, {
      size: 12, spacing: 2, color: t >= hit4 ? C.red : '#b8c8d1'
    });
    g.micro(t >= hit4 ? 'NULL / NO RETURN' : 'REQUEST / OPEN', 92, 136, {
      size: 10, spacing: 2, color: t >= hit4 ? '#ff516d' : '#81949f'
    });

    const bigChars = [...'応えてよ'];
    const bigTimes = [hit2, 54.133, hit3, hit4];
    bigChars.forEach((ch, i) => {
      if (t < bigTimes[i]) return;
      const age = t - bigTimes[i];
      const hit = 1 - out(clamp(age / .18));
      const s = 1 + hit * (i === 3 ? .72 : .38);
      const x = 1238 + i * 104;
      const y = 756 - i * 84;
      g.transform(x, y, s, -.63, () => {
        g.boxText(ch, -42, -42, {
          size: 58, cell: 84, gap: 0,
          color: i === 3 ? C.red : C.white,
          border: i === 3 ? 'rgba(242,13,47,.92)' : 'rgba(240,249,255,.78)',
          fill: i === 3 ? 'rgba(67,3,13,.56)' : 'rgba(8,14,18,.46)',
          alpha: .98
        });
      });
    });

    /* The altitude ruler scrolls because the camera keeps rising. */
    const rx = 1844, offset = (t - start) * 145;
    g.line([[rx, 92], [rx, 948]], 'rgba(230,242,248,.42)', 1);
    for (let i = 0; i < 18; i++) {
      const y = 92 + ((i * 58 + offset) % 856);
      g.line([[rx, y], [rx - (i % 3 === 0 ? 30 : 14), y]], 'rgba(230,242,248,.54)', 1);
    }
    g.micro('ALT +', 1798, 78, { size: 11, spacing: 2, color: '#c4d2da' });
    g.micro((2.4 + rise * 18.6).toFixed(1) + ' M', 1798, 978, { size: 12, spacing: 2, color: t >= hit4 ? C.red : '#dce8ee' });

    const flash = impact(t, [hit2, hit3], .065) * .52 + impact(t, [hit4], .085) * .66;
    if (flash > 0) g.rect(0, 0, W, H, `rgba(245,251,255,${flash})`);
    if (t >= hit4 && t < hit4 + .08) g.rect(0, 0, W, H, `rgba(242,13,47,${(1 - (t - hit4) / .08) * .18})`);
    g.vignette(.46);
    g.grain(.032);
  }

  function d5(g, t, local, duration) { overhead(g, t); }
  function d6(g, t, local, duration) { overhead(g, t); }

  /* D7/D9 — the same typed vortex, first collapsing to a point, then to a heart. */
  function heartPoint(u, scale, cx, cy) {
    return [
      cx + 16 * Math.pow(Math.sin(u), 3) * scale,
      cy - (13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u)) * scale
    ];
  }

  function typedVortex(g, t, start, heartMode) {
    const rounds = heartMode ? [59.81, 60.41, 61.01, 61.61] : [54.83, 55.43, 56.03, 56.63];
    let current = -1;
    for (let i = 0; i < rounds.length; i++) if (t >= rounds[i]) current = i;
    const collapseStart = heartMode ? 62.03 : 57.13;
    const collapseEnd = heartMode ? 62.33 : 57.33;
    const cp = ease(p(t, collapseStart, collapseEnd));
    const axisX = heartMode ? lerp(960 + Math.sin(t * .31) * 30, 960, ease(p(t, 61.83, 62.33))) : 960 + Math.sin(t * .31) * 30;
    const axisY = heartMode ? lerp(540 + Math.cos(t * .24) * 18, 550, ease(p(t, 61.83, 62.33))) : 540 + Math.cos(t * .24) * 18;
    const rotation = -t * .215;
    const rings = [];

    g.fill('#020305');
    g.radial(axisX, axisY, 720, [[0, 'rgba(25,34,42,.20)'], [1, 'rgba(0,0,0,0)']]);

    for (let j = 0; j <= current; j++) {
      const k = current - j;
      const at = rounds[j], age = t - at;
      rings.push({ k, at, age, entry: out(clamp(age / .24)) });
    }
    rings.sort((a, b) => b.k - a.k);

    for (const ring of rings) {
      const { k, age, entry } = ring;
      const radius = 635 * Math.exp(-k * .195);
      const depth = k * 255 + age * 16;
      const guide = [];
      const charData = [];
      const morph = heartMode ? ease(p(t, 62.03, 62.33)) : 0;
      for (let i = 0; i < 64; i++) {
        const u = i / 64 * TAU + rotation + k * .13;
        let bx = axisX + Math.cos(u) * radius;
        let by = axisY + Math.sin(u) * radius * .64;
        if (heartMode) {
          const hp = heartPoint(u, 14.2 * Math.exp(-k * .20), 960, 550);
          bx = lerp(bx, hp[0], morph);
          by = lerp(by, hp[1], morph);
        }
        const z = depth + Math.sin(u) * 72;
        const proj = 840 / (840 + z);
        let x = axisX + (bx - axisX) * proj;
        let y = axisY + (by - axisY) * proj;
        x = axisX + (x - axisX) * (1 - cp);
        y = axisY + (y - axisY) * (1 - cp);
        guide.push([x, y]);
        if (i % 5 === 0) charData.push({ i: i / 5, u, x, y, proj });
      }

      g.line([...guide, guide[0]], k === 0 ? 'rgba(242,13,47,.26)' : 'rgba(190,218,232,.105)', k === 0 ? 1.4 : 1, entry * (1 - cp * .82));
      if (k === 0) {
        g.line(guide.map(q => [q[0] + 3, q[1] + 2]), 'rgba(242,13,47,.16)', 1, entry * (1 - cp));
      }
      for (let i = 0; i < charData.length; i += 2) {
        const q = charData[i];
        const dx = q.x - axisX, dy = q.y - axisY, len = Math.hypot(dx, dy) || 1;
        g.line([[q.x, q.y], [q.x + dx / len * 8, q.y + dy / len * 8]], 'rgba(205,228,240,.20)', 1, entry * (1 - cp));
      }

      const phrase = 'nanana';
      for (const c of charData) {
        const reveal = clamp((age - c.i * .026) / .085);
        if (reveal <= 0) continue;
        const s = (heartMode ? 35 : 43) * (.84 + entry * .16) * c.proj * (1 - cp);
        const cell = s * 1.40;
        const alpha = reveal * entry * (.94 - k * .115) * (1 - cp * .12);
        g.transform(c.x, c.y, 1, heartMode ? 0 : Math.sin(c.u) * .10, () => {
          g.boxText(phrase[c.i % 6], -cell / 2, -cell / 2, {
            size: s, cell, gap: 0, color: k === 0 ? '#f4f8fa' : '#c8d6de',
            border: k === 0 ? 'rgba(235,245,250,.72)' : 'rgba(190,215,230,.42)',
            fill: 'rgba(1,3,5,.30)', alpha
          });
        });
      }
    }

    /* Sparse outward dust gives the vortex a direction without filling the frame. */
    for (let i = 0; i < 34; i++) {
      const a = hash(i * 6.1) * TAU + t * .05;
      const r = 690 + hash(i * 9.7) * 310;
      const x = axisX + Math.cos(a) * r;
      const y = axisY + Math.sin(a) * r * .62;
      g.line([[x, y], [x + Math.cos(a) * 10, y + Math.sin(a) * 7]], 'rgba(200,225,240,.16)', 1, (1 - cp) * .7);
    }

    if (cp > .70) {
      const q = (cp - .70) / .30;
      g.radial(axisX, axisY, 24 + q * 66, [
        [0, '#ffffff'], [.18, `rgba(255,255,255,${.92 - q * .18})`],
        [.48, `rgba(242,13,47,${.30 * (1 - q * .4)})`], [1, 'rgba(242,13,47,0)']
      ]);
      g.circle(axisX, axisY, 2.5 + q * 4.5, C.white);
      g.ring(axisX, axisY, 10 + q * 24, C.red, 1.2, .62 * (1 - q * .3));
    }

    if (heartMode && t >= 62.18) {
      const q = out(p(t, 62.18, 62.34));
      g.save();
      g.ctx.globalAlpha = q;
      g.transform(1330, 360, 1 + (1 - q) * .16, -.08, () => {
        boxedWord(g, 'NO', -218, -105, {
          size: 158, cell: 210, gap: 18, color: C.white,
          border: 'rgba(240,248,252,.84)', fill: 'rgba(2,5,8,.50)', borderWidth: 1.2
        });
      });
      g.restore();
    }

    g.vignette(.38);
    g.grain(.022);
  }

  function d7(g, t, local, duration) { typedVortex(g, t, 54.83, false); }
  function d9(g, t, local, duration) { typedVortex(g, t, 59.81, true); }

  /* D8 — the declaration advances, but 成 and the closing quote never fill. */
  const D8_DRUMS = [57.633, 58.233, 58.833, 59.433];
  const D8_TARGETS = [1600, 1510, 1430, 1356];
  const D8_DURS = [.22, .18, .14, .10];

  function d8LineIntercept(t) {
    let b = 1700, prev = 1700;
    for (let i = 0; i < D8_DRUMS.length; i++) {
      if (t >= D8_DRUMS[i]) {
        b = lerp(prev, D8_TARGETS[i], ease(p(t, D8_DRUMS[i], D8_DRUMS[i] + D8_DURS[i])));
        if (t >= D8_DRUMS[i] + D8_DURS[i]) prev = D8_TARGETS[i];
      }
    }
    return b;
  }

  function clipLineSide(g, b, below, fn) {
    const slope = -.85;
    g.save();
    g.ctx.beginPath();
    if (below) {
      g.ctx.moveTo(0, b);
      g.ctx.lineTo(W, b + slope * W);
      g.ctx.lineTo(W, H);
      g.ctx.lineTo(0, H);
    } else {
      g.ctx.moveTo(0, 0);
      g.ctx.lineTo(W, 0);
      g.ctx.lineTo(W, b + slope * W);
      g.ctx.lineTo(0, b);
    }
    g.ctx.closePath();
    g.ctx.clip();
    fn();
    g.restore();
  }

  function declarationChar(g, ch, x, y, cell, size, fill) {
    g.boxText(ch, x, y, {
      size, cell, gap: 0, color: 'rgba(0,0,0,0)', fill: null,
      border: 'rgba(220,235,243,.64)', borderWidth: 1.2
    });
    outlineChar(g, ch, x + cell / 2, y + cell / 2, size, '#d5e3ea', { width: 2.2 });
    if (fill > 0) {
      g.save();
      g.ctx.beginPath();
      const yLeft = y + cell + (1 - fill) * (cell * 1.55);
      const yRight = yLeft - cell * .55;
      g.ctx.moveTo(x, yLeft);
      g.ctx.lineTo(x + cell, yRight);
      g.ctx.lineTo(x + cell, y + cell);
      g.ctx.lineTo(x, y + cell);
      g.ctx.closePath();
      g.ctx.clip();
      g.rect(x, y, cell, cell, 'rgba(90,5,20,.34)');
      g.text(ch, x + cell / 2, y + cell / 2, size, C.red, { weight: 500, align: 'center', baseline: 'middle' });
      g.restore();
    }
  }

  function d8(g, t, local, duration) {
    if (t < 57.45) {
      g.fill('#020305');
      const q = p(t, 57.33, 57.45);
      g.radial(960, 540, 30 + q * 50, [[0, '#ffffff'], [.18, '#ffffff'], [.5, 'rgba(242,13,47,.34)'], [1, 'rgba(242,13,47,0)']]);
      g.circle(960, 540, 3 + q * 2, C.white);
      g.grain(.018);
      return;
    }

    const b = d8LineIntercept(t);
    const growth = out(p(t, 57.45, 57.59));
    const hot = impact(t, D8_DRUMS, .22);
    const slow = ease(p(t, 57.45, 59.81));

    g.fill('#060a0f');
    shaken(g, t, [57.45, ...D8_DRUMS], 8, () => {
      g.save();
      g.ctx.translate(1150, 520);
      g.ctx.scale(1 + slow * .052, 1 + slow * .052);
      g.ctx.translate(-1150, -520);

      clipLineSide(g, b, true, () => {
        g.gradientRect(0, 0, W, H, [[0, '#0b1117'], [.6, '#080c11'], [1, '#030507']]);
      });
      clipLineSide(g, b, false, () => {
        g.gradientRect(0, 0, W, H, [[0, '#0d2233'], [.62, '#0a1824'], [1, '#071019']]);
        g.blueprintGrid(0, 0, W, H, {
          step: 54, major: 5, color: 'rgba(125,190,215,.13)', majorColor: 'rgba(150,215,235,.22)', crosses: true, alpha: .92
        });
      });

      /* Giant declaration, with only 未 and 完 allowed to become solid red. */
      const decl = [...'“未完成”'];
      const cell = 184, size = 140, gap = 14;
      for (let i = 0; i < decl.length; i++) {
        const x = 72 + i * (cell + gap) - slow * 18;
        const y = 146 - (1 - out(p(t, 57.45 + i * .018, 57.60 + i * .018))) * 42;
        let fill = 0;
        if (i === 0 || i === 1) fill = ease(p(t, D8_DRUMS[0], D8_DRUMS[0] + .18));
        if (i === 2) fill = ease(p(t, D8_DRUMS[1], D8_DRUMS[1] + .16));
        declarationChar(g, decl[i], x, y, cell, size, fill);
        if (i === 3) {
          g.circle(x + cell / 2, y + cell / 2, 128, null, 'rgba(215,232,241,.30)', 1.1);
          g.circle(x + cell / 2, y + cell / 2, 111, null, 'rgba(215,232,241,.14)', 1);
          g.line([[x + cell / 2 - 142, y + cell / 2], [x + cell / 2 + 142, y + cell / 2]], 'rgba(215,232,241,.18)', 1);
          g.line([[x + cell / 2, y + cell / 2 - 142], [x + cell / 2, y + cell / 2 + 142]], 'rgba(215,232,241,.18)', 1);
          g.line([[x + cell / 2, y + cell / 2], [x + cell / 2 + 101, y + cell / 2 - 72]], C.red, 1.6, .78);
          g.circle(x + cell / 2 + 101, y + cell / 2 - 72, 3, C.red);
        }
      }

      /* Both plates use the exact same source rectangle, so the split cannot swim. */
      const plate = { x: 650, y: -40, w: 1000, h: 1106, source: [0, 70, 1536, 1768] };
      g.asset('G07', plate.x, plate.y, plate.w, plate.h, {
        source: plate.source, filter: 'brightness(1.28) contrast(1.10) saturate(.08)'
      });
      clipLineSide(g, b, true, () => {
        g.asset('M11', plate.x, plate.y, plate.w, plate.h, {
          source: plate.source, filter: 'saturate(.64) brightness(.52) contrast(1.18)'
        });
      });
      clipLineSide(g, b, false, () => {
        g.blueprintGrid(0, 0, W, H, {
          step: 54, major: 5, color: 'rgba(125,190,215,.10)', majorColor: 'rgba(150,215,235,.17)', crosses: true, alpha: .72
        });
      });

      /* The second line is typed in two quiet rows on the blueprint side. */
      const lines = ['だって何度でも', '言うんだ'];
      lines.forEach((line, li) => {
        const chars = [...line];
        chars.forEach((ch, i) => {
          const at = (li ? 58.34 : 57.80) + i * .085;
          if (t < at) return;
          const x = 108 + i * 43, y = (li ? 588 : 522) - slow * 8;
          g.boxText(ch, x, y, {
            size: 27, cell: 37, gap: 0, color: 'rgba(0,0,0,0)', fill: 'rgba(4,10,15,.20)',
            border: 'rgba(205,225,236,.42)', alpha: .94
          });
          outlineChar(g, ch, x + 18.5, y + 18.5, 27, '#9db4c2', { width: 1 });
          if (t >= at + .10) g.text(ch, x + 18.5, y + 18.5, 27, '#e4edf2', { align: 'center', baseline: 'middle', weight: 300 });
        });
      });

      /* Construction front, scale ticks and three scarlet registration crosses. */
      const x0 = 960 - 960 * growth, x1 = 960 + 960 * growth;
      const y0 = b - .85 * x0, y1 = b - .85 * x1;
      if (hot > 0) g.line([[x0, y0], [x1, y1]], C.red, 20, hot * .20);
      g.line([[x0, y0], [x1, y1]], '#5d0718', 10, .82);
      g.line([[x0, y0], [x1, y1]], C.red, 3.2, .74);
      g.glowLine([[x0, y0], [x1, y1]], '#f4fbff', 2.2, 14, .84);
      for (let x = 80; x < W; x += 118) {
        if (x < x0 || x > x1) continue;
        const y = b - .85 * x;
        g.line([[x - 5, y + 8], [x + 5, y - 8]], 'rgba(225,240,248,.54)', 1);
      }
      for (const x of [330, 1050, 1650]) {
        const y = b - .85 * x;
        g.crosshair(x, y, 13, C.red, .84);
      }

      if (t < 57.68) {
        const q = 1 - p(t, 57.45, 57.68);
        g.glowLine([[960, 540], [700, 1105]], C.white, 2.4, 18, q);
      }
      g.restore();
    });

    const flash = impact(t, [57.45], .085);
    if (flash > 0) g.rect(0, 0, W, H, `rgba(235,247,255,${flash * .72})`);
    g.vignette(.44);
    g.grain(.030);
  }

  /* D10 — the NO passes below the heart and the heart wounds itself. */
  const NO_PATH = [[260, 720], [580, 980], [1190, 960], [1740, 430]];

  function d10(g, t, local, duration) {
    const heart = [960, 550], size = 420;
    const pull = ease(p(t, 62.43, 62.58));
    const swipe = ease(p(t, 62.58, 63.03));
    const selfBreak = t >= 63.03;

    g.fill('#020305');
    g.radial(heart[0], heart[1], 390, [
      [0, `rgba(255,126,174,${selfBreak ? .24 : .15})`],
      [.42, 'rgba(255,91,151,.045)'],
      [1, 'rgba(0,0,0,0)']
    ]);

    /* D9's word ring opens and scatters on the cut. */
    const scatter = ease(p(t, 62.43, 62.72));
    for (let i = 0; i < 12; i++) {
      const u = i / 12 * TAU + .2;
      const hp = heartPoint(u, 14.2 * (1 + scatter * .28), heart[0], heart[1]);
      g.transform(hp[0], hp[1], 1, Math.sin(u) * .12, () => {
        g.boxText('nanana'[i % 6], -20, -20, {
          size: 27, cell: 40, gap: 0, color: '#cfdae1', border: 'rgba(205,225,236,.40)',
          fill: 'rgba(0,0,0,.18)', alpha: (1 - scatter) * .64
        });
      });
    }

    let noPos, noRot;
    if (swipe <= 0) {
      noPos = [lerp(1330, NO_PATH[0][0], pull), lerp(360, NO_PATH[0][1], pull)];
      const tan = cubicTangent(...NO_PATH, 0);
      noRot = lerp(-.08, Math.atan2(tan[1], tan[0]), pull);
    } else {
      noPos = cubic(...NO_PATH, swipe);
      const tan = cubicTangent(...NO_PATH, swipe);
      noRot = Math.atan2(tan[1], tan[0]);
    }

    if (swipe > 0) {
      const from = Math.max(0, swipe - .24);
      cubicPath(g, ...NO_PATH, from, swipe, C.red, 19, .38 * (1 - p(t, 63.03, 63.33) * .5));
      cubicPath(g, ...NO_PATH, from, swipe, C.white, 4.2, .92);
      for (let i = 1; i <= 3; i++) {
        const q = Math.max(0, swipe - i * .035);
        const pos = cubic(...NO_PATH, q);
        g.save();
        g.ctx.globalAlpha = .10 / i;
        g.transform(pos[0], pos[1], 1, noRot, () => {
          boxedWord(g, 'NO', -218, -105, {
            size: 158, cell: 210, gap: 18, color: C.white,
            border: 'rgba(240,248,252,.84)', fill: null
          });
        });
        g.restore();
      }
    }

    g.save();
    g.ctx.translate(heart[0], heart[1]);
    const hz = 1 + .035 * p(t, 62.43, 63.33) + (selfBreak ? .038 : 0);
    g.ctx.scale(hz, hz);
    g.ctx.translate(-heart[0], -heart[1]);
    g.asset(selfBreak ? 'P04' : 'P03', heart[0] - size / 2, heart[1] - size / 2, size, size, {
      filter: selfBreak ? 'saturate(1.08) brightness(1.12) contrast(1.08)' : 'saturate(1.12) brightness(1.06) contrast(1.06)'
    });
    g.restore();

    if (selfBreak) {
      const q = impact(t, [63.03], .22);
      g.radial(heart[0], heart[1], 110 + q * 120, [
        [0, `rgba(255,255,255,${.78 * q})`],
        [.24, `rgba(255,190,215,${.40 * q})`],
        [1, 'rgba(255,127,174,0)']
      ]);
      g.cracks(heart[0], heart[1], 205, 12, ease(p(t, 63.03, 63.15)), { color: '#fff3f7', width: 2.2, seed: 701, branches: 2, alpha: .76 });
    }

    const noAlpha = selfBreak ? .42 : .98;
    g.save();
    g.ctx.globalAlpha = noAlpha;
    g.transform(noPos[0], noPos[1], 1, noRot, () => {
      boxedWord(g, 'NO', -218, -105, {
        size: 158, cell: 210, gap: 18, color: C.white,
        border: 'rgba(240,248,252,.86)', fill: 'rgba(2,5,8,.48)', borderWidth: 1.2
      });
    });
    g.restore();

    /* The missed dimension is visible only as the blade passes beneath the tip. */
    if (swipe > .38 && swipe < .78) {
      const a = Math.min(1, impact(t, [62.83], .20) + .4);
      g.line([[960, 772], [960, 824]], 'rgba(225,242,250,.58)', 1, a);
      g.line([[950, 772], [970, 772]], 'rgba(225,242,250,.58)', 1, a);
      g.line([[950, 824], [970, 824]], 'rgba(225,242,250,.58)', 1, a);
      g.micro('MISS / 01', 978, 806, { size: 10, spacing: 2, color: '#a9bbc5', alpha: a });
      g.glowLine([[860, 764], [1060, 764]], 'rgba(220,242,255,.75)', 2, 12, a * .7);
    }

    const lyric = [...'を空振った'];
    lyric.forEach((ch, i) => {
      const at = i === 0 ? 62.43 : 62.66 + (i - 1) * .072;
      if (t < at) return;
      const q = .16 + i * .105;
      const pos = cubic(...NO_PATH, q);
      const tan = cubicTangent(...NO_PATH, q);
      const ang = Math.atan2(tan[1], tan[0]);
      const nx = -Math.sin(ang), ny = Math.cos(ang);
      g.transform(pos[0] + nx * 76, pos[1] + ny * 76, 1, ang, () => {
        g.boxText(ch, -18, -18, {
          size: 25, cell: 36, gap: 0, color: '#c6d3da', border: 'rgba(198,215,225,.44)',
          fill: 'rgba(0,0,0,.22)', alpha: selfBreak ? .42 : .82,
          progress: p(t, at, at + .08)
        });
      });
    });

    const flash = impact(t, [63.03], .09);
    if (flash > 0) g.rect(0, 0, W, H, `rgba(255,238,246,${flash * .56})`);
    g.vignette(.36);
    g.grain(.024);
  }

  /* D11 — the return slash misses, the heart blooms, cools, then the cut gathers fire. */
  const SLASH_A = [1900, -100];
  const SLASH_B = [-100, 900];
  const slashY = x => -100 + (1900 - x) * (1000 / 2000);

  function d11(g, t, local, duration) {
    if (t >= 64.53) {
      g.fill('#000');
      if (t < 64.54) return;
      if (t < 64.73) {
        const q = Math.pow(p(t, 64.54, 64.73), 1.65);
        const corners = [[0, 0], [W, 0], [0, H], [W, H]];
        corners.forEach((c, i) => {
          const x = lerp(c[0], 960, q), y = lerp(c[1], 540, q);
          const x0 = lerp(c[0], 960, Math.max(0, q - .16));
          const y0 = lerp(c[1], 540, Math.max(0, q - .16));
          g.line([[x0, y0], [x, y]], C.red, 8, .58);
          g.glowLine([[x0, y0], [x, y]], C.white, 2.4, 15, .96);
        });
      } else {
        const q = out(p(t, 64.73, 64.83));
        g.radial(960, 540, 18 + q * 78, [
          [0, '#ffffff'], [.22, '#ffffff'],
          [.48, `rgba(255,255,255,${.86 - q * .20})`],
          [.72, `rgba(242,13,47,${.34 * (1 - q * .35)})`],
          [1, 'rgba(242,13,47,0)']
        ]);
        g.circle(960, 540, 3 + q * 7, C.white);
        g.ring(960, 540, 12 + q * 44, C.red, 1.4, .72);
      }
      return;
    }

    const heart = [520, 360], size = 360;
    const slashAt = 63.33;
    const slashQ = out(p(t, slashAt, slashAt + .13));
    const bloom = t >= 63.63;
    const cold = ease(p(t, 64.23, 64.48));
    const noCenter = [1330, 366];
    const quake = impact(t, [slashAt, 63.63, 64.23], .16);

    g.save();
    g.ctx.translate(Math.sin((t - slashAt) * 137) * quake * 9, Math.cos((t - slashAt) * 113) * quake * 6);
    g.fill('#020305');
    g.radial(heart[0], heart[1], 350, [
      [0, `rgba(255,126,174,${.22 * (1 - cold)})`],
      [.38, `rgba(255,91,151,${.08 * (1 - cold)})`],
      [1, 'rgba(0,0,0,0)']
    ]);

    /* NO is clipped along the same diagonal as the returning blade. */
    const drawNO = (below) => {
      g.save();
      g.ctx.beginPath();
      if (below) {
        g.ctx.moveTo(0, slashY(0) + 3);
        g.ctx.lineTo(W, slashY(W) + 3);
        g.ctx.lineTo(W, H);
        g.ctx.lineTo(0, H);
      } else {
        g.ctx.moveTo(0, 0);
        g.ctx.lineTo(W, 0);
        g.ctx.lineTo(W, slashY(W) - 3);
        g.ctx.lineTo(0, slashY(0) - 3);
      }
      g.ctx.closePath();
      g.ctx.clip();
      const sep = ease(p(t, slashAt, slashAt + .12)) * 9;
      g.transform(noCenter[0] + (below ? 5 : -5) * sep, noCenter[1] + (below ? 8 : -8) * sep, 1, -.08, () => {
        boxedWord(g, 'NO', -218, -105, {
          size: 158, cell: 210, gap: 18, color: C.white,
          border: 'rgba(240,248,252,.84)', fill: 'rgba(2,5,8,.46)', borderWidth: 1.2,
          alpha: 1 - cold * .72
        });
      });
      g.restore();
    };
    if (t < slashAt) {
      g.transform(noCenter[0], noCenter[1], 1, -.08, () => {
        boxedWord(g, 'NO', -218, -105, {
          size: 158, cell: 210, gap: 18, color: C.white,
          border: 'rgba(240,248,252,.84)', fill: 'rgba(2,5,8,.46)'
        });
      });
    } else {
      drawNO(false);
      drawNO(true);
    }

    if (!bloom) {
      g.asset(t < slashAt ? 'P04' : 'P05', heart[0] - size / 2, heart[1] - size / 2, size, size, {
        filter: 'saturate(1.10) brightness(1.08) contrast(1.08)'
      });
    } else if (cold <= 0) {
      g.asset('P06', heart[0] - size / 2, heart[1] - size / 2, size, size, {
        filter: 'saturate(1.12) brightness(1.12) contrast(1.06)'
      });
      for (let i = 0; i < 18; i++) {
        const a = i / 18 * TAU + .2;
        const r = 150 + hash(i * 5.3) * 80;
        const x = heart[0] + Math.cos(a) * r;
        const y = heart[1] + Math.sin(a) * r * .82;
        const s = 5 + hash(i * 8.2) * 13;
        g.poly([[x, y - s], [x + s * .7, y + s * .5], [x - s * .6, y + s * .4]], '#ffd0df', 'rgba(255,255,255,.62)', 1, .76);
      }
    } else {
      g.save();
      g.ctx.translate(heart[0], heart[1]);
      g.ctx.scale(lerp(1, .60, cold), lerp(1, .60, cold));
      g.ctx.translate(-heart[0], -heart[1]);
      g.asset('P06', heart[0] - size / 2, heart[1] - size / 2, size, size, {
        filter: 'saturate(.45) brightness(.72) contrast(1.12)', alpha: 1 - cold
      });
      g.restore();
      g.save();
      g.ctx.translate(heart[0], heart[1]);
      g.ctx.scale(lerp(.60, 1, cold), lerp(.60, 1, cold));
      g.ctx.translate(-heart[0], -heart[1]);
      g.asset('P10', heart[0] - size / 2, heart[1] - size / 2, size, size, {
        filter: 'saturate(.14) brightness(.60) contrast(1.28)', alpha: cold
      });
      g.restore();
    }

    /* Lyric hangs under the lower lip of the cut. */
    g.save();
    g.ctx.globalAlpha = 1 - cold * .55;
    g.transform(930, 626, 1, -.46, () => {
      boxedWord(g, '愛の中で', -154, -25, {
        size: 35, cell: 50, gap: 7, color: '#d9e4ea', border: 'rgba(215,232,242,.50)',
        fill: 'rgba(0,0,0,.26)', progress: p(t, 63.38, 64.18), alpha: .88
      });
    });
    g.restore();

    if (t >= slashAt) {
      const tip = [lerp(SLASH_A[0], SLASH_B[0], slashQ), lerp(SLASH_A[1], SLASH_B[1], slashQ)];
      const trail = Math.max(0, slashQ - .28);
      const tail = [lerp(SLASH_A[0], SLASH_B[0], trail), lerp(SLASH_A[1], SLASH_B[1], trail)];
      g.line([tail, tip], C.red, 26, .42 * (1 - cold));
      g.glowLine([tail, tip], C.white, 8, 24, .96 * (1 - cold * .6));
      g.line([[0, slashY(0)], [W, slashY(W)]], C.red, 2.2, .56 * (1 - cold));
      const spark = impact(t, [slashAt], .20);
      if (spark > 0) {
        g.sparks(1330, slashY(1330), 26, 210, { progress: 1, seed: 751, color: C.white, accent: C.red, width: 1.6, alpha: spark });
        g.rect(0, 0, W, H, `rgba(240,250,255,${spark * .54})`);
      }
    }

    if (bloom && !cold) {
      const q = impact(t, [63.63], .24);
      g.radial(heart[0], heart[1], 90 + q * 100, [
        [0, `rgba(255,255,255,${.58 * q})`],
        [.28, `rgba(255,173,201,${.30 * q})`],
        [1, 'rgba(255,127,174,0)']
      ]);
    }

    g.restore();
    g.vignette(.40);
    g.grain(.026);
  }

  window.MV.addScene('D1', 45.63, 48.63, d1);
  window.MV.addScene('D2', 48.63, 49.23, d2);
  window.MV.addScene('D3', 49.23, 50.43, d3);
  window.MV.addScene('D4', 50.43, 52.91, d4);
  window.MV.addScene('D5', 52.91, 54.03, d5);
  window.MV.addScene('D6', 54.03, 54.83, d6);
  window.MV.addScene('D7', 54.83, 57.33, d7);
  window.MV.addScene('D8', 57.33, 59.81, d8);
  window.MV.addScene('D9', 59.81, 62.43, d9);
  window.MV.addScene('D10', 62.43, 63.33, d10);
  window.MV.addScene('D11', 63.33, 64.83, d11);
})();
