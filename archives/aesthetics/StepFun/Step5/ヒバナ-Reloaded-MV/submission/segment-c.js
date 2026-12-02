/* ヒバナ -Reloaded- / segment C
   Polite denial, mirrored refusal, the locked trigger and the screen breaking open.
   Deterministic still-image motion graphics; no modules, fetches or libraries. */
(function(){
  'use strict';

  const MV = window.MV;
  const W = MV.W, H = MV.H, C = MV.C, FONT = MV.FONT, MONO = MV.MONO;
  const TAU = MV.TAU;
  const clamp = MV.clamp, lerp = MV.lerp, ease = MV.ease, out = MV.out, hash = MV.hash;
  const LB = 78;
  const FRAME = 1 / 60;
  const SEQ_SOURCE = [0, 0, 1768, 1616];
  const G02_SOURCE = [0, 53, 1403, 1688];
  const C4_BOX = { x: 720, y: LB, w: 1000, h: H - LB * 2 };
  const C6_BOX = { x: 430, y: LB, w: 1160, h: H - LB * 2 };
  const TEMPLE4 = { x: 1090, y: 330 };
  const BURST6 = { x: 920, y: 390 };
  const LYRIC = [...'その頭を撃ち抜いて'];
  const LYRIC_TIMES = [41.07, 41.26, 41.45, 42.70, 42.88, 43.05, 43.53, 43.68, 43.83];
  const C6_CUTS = [43.42, 43.87, 44.02, 44.13];

  const p = (t, a, b) => clamp((t - a) / (b - a));
  const rgba = (hex, a) => {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(x => x + x).join('') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp(a)})`;
  };
  const mix = (a, b, q) => {
    const aa = a.replace('#', ''), bb = b.replace('#', '');
    const an = parseInt(aa.length === 3 ? aa.split('').map(x => x + x).join('') : aa, 16);
    const bn = parseInt(bb.length === 3 ? bb.split('').map(x => x + x).join('') : bb, 16);
    const ar = (an >> 16) & 255, ag = (an >> 8) & 255, ab = an & 255;
    const br = (bn >> 16) & 255, bg = (bn >> 8) & 255, bbv = bn & 255;
    return `rgb(${Math.round(lerp(ar, br, q))},${Math.round(lerp(ag, bg, q))},${Math.round(lerp(ab, bbv, q))})`;
  };
  const impact = (t, times, decay = 0.16) => {
    let v = 0;
    for (const at of times) {
      const age = t - at;
      if (age >= 0 && age < decay) v = Math.max(v, 1 - age / decay);
    }
    return v;
  };
  const cutKick = (t, at, amp, decay = 0.24) => {
    const age = t - at;
    return age >= 0 && age < decay ? amp * (1 - age / decay) * Math.cos(age * 14) : 0;
  };
  const jagged = (g, x1, y1, x2, y2, seed, color, width = 2, alpha = 1, steps = 10) => {
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const q = i / steps;
      const j = i === 0 || i === steps ? 0 : (hash(seed + i * 7.13) - 0.5) * Math.min(34, len * 0.07);
      pts.push([x1 + dx * q + nx * j, y1 + dy * q + ny * j]);
    }
    g.line(pts, color, width, alpha);
    return pts;
  };

  function clipHalf(g, cx, cy, angle, side, fn) {
    const c = g.ctx, L = 1800;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const nx = -dy, ny = dx;
    c.save();
    c.beginPath();
    c.moveTo(cx - dx * L, cy - dy * L);
    c.lineTo(cx + dx * L, cy + dy * L);
    c.lineTo(cx + dx * L + nx * L * side, cy + dy * L + ny * L * side);
    c.lineTo(cx - dx * L + nx * L * side, cy - dy * L + ny * L * side);
    c.closePath();
    c.clip();
    fn();
    c.restore();
  }

  function splitBoxedChar(g, ch, cx, cy, cell, split, angle, color) {
    const size = cell * 0.78;
    if (split < 0.001) {
      g.boxText(ch, cx - cell / 2, cy - cell / 2, {
        size, cell, gap: 0, color, border: 'rgba(230,240,245,.72)',
        fill: 'rgba(5,8,11,.20)', borderWidth: 1.2, weight: 500
      });
      return;
    }
    const nx = -Math.sin(angle), ny = Math.cos(angle);
    const off = split * cell * 0.20;
    for (const side of [-1, 1]) {
      clipHalf(g, cx, cy, angle, side, () => {
        g.ctx.translate(nx * off * side, ny * off * side);
        g.boxText(ch, cx - cell / 2, cy - cell / 2, {
          size, cell, gap: 0, color, border: 'rgba(230,240,245,.72)',
          fill: 'rgba(5,8,11,.20)', borderWidth: 1.2, weight: 500
        });
      });
    }
  }

  function drawVerticalLyric(g, t, x, y, o = {}) {
    const chars = o.chars || LYRIC;
    const times = o.times || LYRIC_TIMES;
    const size = o.size ?? 38, cell = o.cell ?? 52, gap = o.gap ?? 10;
    const total = chars.length * cell + Math.max(0, chars.length - 1) * gap;
    let top = y;
    if (o.centerY !== undefined) top = o.centerY - total / 2;
    for (let i = 0; i < chars.length; i++) {
      if (t < times[i]) continue;
      const a = out(p(t, times[i], times[i] + 0.075));
      const st = o.styles ? o.styles[i] || {} : {};
      g.boxText(chars[i], x + (st.dx || 0), top + i * (cell + gap) + (st.dy || 0), {
        size, cell, gap: 0, vertical: false,
        color: st.color || o.color || C.paper,
        border: st.border || o.border || 'rgba(220,232,238,.58)',
        fill: st.fill === undefined ? (o.fill ?? 'rgba(4,7,10,.18)') : st.fill,
        borderWidth: o.borderWidth ?? 1,
        weight: o.weight ?? 300,
        alpha: (o.alpha ?? 1) * a
      });
    }
    return { top, total };
  }

  function drawQuoteCard(g, t, o) {
    const x = o.x, y = o.y, w = o.w, h = o.h;
    const old = !!o.old;
    const crush = o.crush || 0;
    const shake = o.shake || 0;
    const cx = x + w / 2, cy = y + h / 2;
    g.save();
    g.ctx.translate(shake ? Math.sin((t - 38.37) * 190) * shake : 0, 0);
    g.rect(x + 12, y + 14, w, h, 'rgba(24,43,53,.13)');
    g.rect(x, y, w, h, old ? '#dfe7e9' : '#eef4f5', old ? '#91a1a8' : '#8299a4', old ? 1.5 : 2);
    g.rect(x + 10, y + 10, w - 20, h - 20, null, 'rgba(115,140,152,.24)', 1);
    g.text('「', x + 28, y + 86, old ? 46 : 58, old ? '#89969c' : '#253740', { weight: 200 });
    g.micro(old ? 'ARCHIVED / DENIAL' : 'CH 32 / DENIAL', x + w - 28, y + 40, {
      size: 10, spacing: 2, align: 'right', color: old ? '#89969c' : '#607680'
    });
    g.line([[x + 28, y + 104], [x + w - 28, y + 104]], old ? 'rgba(110,130,140,.28)' : 'rgba(95,120,132,.30)', 1);

    const text = '「そんなわけないや」';
    const size = old ? 24 : 42, cell = old ? 34 : 58, gap = old ? 5 : 8;
    const total = [...text].length * cell + ([...text].length - 1) * gap;
    const tx = cx - total / 2, ty = old ? y + 137 : y + 137;

    if (crush > 0) {
      g.save();
      g.ctx.beginPath();
      g.ctx.rect(x + 18, y + 112, w - 36, h - 154);
      g.ctx.clip();
      g.ctx.translate(cx, cy + 4);
      g.ctx.scale(1 + crush * 0.20, 1 - crush * 0.96);
      g.ctx.translate(-cx, -(cy + 4));
      const ink = mix('#17242b', C.red, crush);
      for (let k = 3; k >= 1; k--) {
        g.boxText(text, tx - k * 28 * crush, ty, {
          size, cell, gap, color: ink, border: rgba(ink, 0.26),
          fill: null, alpha: 0.10 * (4 - k), weight: 400
        });
      }
      g.boxText(text, tx, ty, {
        size, cell, gap, color: ink, border: rgba(ink, 0.74),
        fill: null, weight: 400
      });
      g.restore();
    } else if (old) {
      g.boxText(text, tx, ty, {
        size, cell, gap, color: '#7d898f', border: 'rgba(116,134,143,.46)',
        fill: 'rgba(255,255,255,.10)', weight: 300
      });
    } else {
      const chars = [...text];
      for (let i = 0; i < chars.length; i++) {
        const a = p(t, 37.10 + i * 0.098, 37.155 + i * 0.098);
        if (a <= 0) continue;
        const fresh = a < 0.48;
        g.boxText(chars[i], tx + i * (cell + gap), ty, {
          size, cell, gap: 0,
          color: fresh ? C.paper : '#17242b',
          border: fresh ? '#31454f' : 'rgba(92,118,130,.62)',
          fill: fresh ? '#24363f' : null,
          alpha: a, weight: 400
        });
      }
    }

    const barX = x + 34, barY = y + h - 48, barW = w - 68;
    g.rect(barX, barY, barW, 3, old ? '#b2bdc1' : '#c4d0d5');
    const prog = old ? 0.62 : clamp((t - 37.10) / 1.16);
    g.rect(barX, barY, barW * prog, 3, old ? '#7f8d93' : '#506b77');
    g.micro(old ? '62% / HOLD' : 'TRANSMITTING', barX, barY + 22, {
      size: 9, spacing: 1.6, color: old ? '#89969c' : '#6c828d'
    });
    g.micro(old ? 'NO RESPONSE' : '200 BPM', barX + barW, barY + 22, {
      size: 9, spacing: 1.6, align: 'right', color: old ? '#89969c' : '#6c828d'
    });

    if (old || crush > 0.25) {
      const a = old ? 0.78 : p(crush, 0.25, 0.75);
      jagged(g, x + 2, y + 2, x + 74, y + 56, 311, 'rgba(45,62,70,.82)', 1.5, a, 6);
      jagged(g, x + 74, y + 56, x + 42, y + 92, 317, 'rgba(45,62,70,.70)', 1.1, a, 5);
      jagged(g, x + w - 2, y + h - 2, x + w - 82, y + h - 62, 331, 'rgba(45,62,70,.82)', 1.5, a, 6);
      jagged(g, x + w - 82, y + h - 62, x + w - 44, y + h - 104, 337, 'rgba(45,62,70,.70)', 1.1, a, 5);
    }
    g.restore();
  }

  function confrontation(g, t, o) {
    const mirror = !!o.mirror;
    const top = o.top === undefined ? LB : o.top;
    const beamAt = o.beamAt;
    g.gradientRect(0, 0, W, H, [[0, mirror ? '#11171d' : '#151a20'], [0.55, '#0b1015'], [1, '#05070a']]);
    g.radial(mirror ? 620 : 1300, 470, 720, [[0, 'rgba(90,7,22,.13)'], [1, 'rgba(90,7,22,0)']]);
    for (let x = 120; x < W; x += 240) g.line([[x, top], [x, H - top]], 'rgba(210,228,238,.026)', 1);

    if (o.afterimage) {
      const q = p(t, o.start, o.start + 0.13);
      g.rect(960 - 520 * (1 - q), 537, 1040 * (1 - q), 5, rgba(C.red, 0.92 * (1 - q)));
    }

    const lineA = mirror ? [W, 900] : [0, 900];
    const lineB = mirror ? [0, 156] : [W, 156];
    if (t < beamAt) {
      const breath = 0.58 + 0.16 * Math.sin((t - o.start) * 15);
      g.line([lineA, lineB], '#7f071d', 2.4, breath);
      g.glowLine([lineA, lineB], '#c30828', 1.1, 10, breath * 0.48);
    } else {
      const q = out(p(t, beamAt, beamAt + 0.075));
      const half = lerp(2, 76, q);
      const x1 = 820, x2 = 2080;
      const y1 = 900 - 0.3875 * x1, y2 = 900 - 0.3875 * x2;
      let pts = [[x1, y1 - half], [x2, y2 - half], [x2, y2 + half], [x1, y1 + half]];
      if (mirror) pts = pts.map(a => [W - a[0], a[1]]);
      g.poly(pts, rgba(C.darkRed, 0.90 * q));
      g.line([lineA, lineB], '#a90b25', 1.4, 0.72 * q);
    }

    const enter = out(p(t, o.start, o.start + 0.11));
    const px = mirror ? 940 : 80;
    const offset = (1 - enter) * (mirror ? 150 : -150);
    const ph = H - top - LB;
    g.asset('G02', px + offset, LB, 900, ph, {
      source: G02_SOURCE, mode: 'contain', anchor: 'bottom', flip: mirror,
      filter: 'contrast(1.16) saturate(.72) brightness(.91)'
    });
    if (t >= beamAt) {
      const q = out(p(t, beamAt, beamAt + 0.06));
      const edge = mirror
        ? [[994, 235], [965, 380], [1008, 535], [972, 706], [1012, 866]]
        : [[928, 235], [957, 380], [914, 535], [950, 706], [910, 866]];
      g.line(edge, '#8f071d', 3, 0.88 * q);
    }

    const smallX = mirror ? 732 : 1040;
    const bigCx = mirror ? 685 : 1235;
    const bigCy = 590;
    const cell = 220;
    g.boxText('嗚呼、', smallX, 326, {
      size: 32, cell: 44, gap: 8, progress: p(t, o.cryAt, o.cryAt + 0.15),
      color: C.paper, border: 'rgba(225,237,244,.58)', fill: 'rgba(5,8,11,.16)', weight: 300
    });
    const bigProg = p(t, o.splitAt - 0.045, o.splitAt + 0.015);
    if (bigProg > 0) {
      const age = t - o.splitAt;
      let split = 0;
      if (age >= 0 && age < 0.055) split = out(age / 0.055);
      else if (age >= 0.055 && age < 0.34) split = 1 - ease((age - 0.055) / 0.285);
      g.save();
      g.ctx.globalAlpha = bigProg;
      splitBoxedChar(g, '厭', bigCx, bigCy, cell, split, mirror ? 0.37 : -0.37, C.paper);
      g.restore();
      const cut = impact(t, [o.splitAt], 0.15);
      if (cut > 0) {
        const a = mirror ? 0.37 : -0.37, dx = Math.cos(a), dy = Math.sin(a);
        g.line([[bigCx - dx * 168, bigCy - dy * 168], [bigCx + dx * 168, bigCy + dy * 168]], C.white, 2.2, cut);
      }
      if (t >= o.splitAt + 0.27) {
        g.cornerMarks(bigCx - 166, bigCy - 166, 332, 332, 'rgba(225,237,244,.52)', 0.9, 20, 1);
      }
    }

    if (o.mirror) {
      const chars = [...'わかってくれるでしょ'];
      const cellV = 42, gapV = 8, xV = 92, yV = 212;
      const lineX = 72, lineBottom = yV + chars.length * (cellV + gapV) - gapV + 10;
      const lineProg = p(t, 39.44, 39.44 + chars.length * 0.058);
      g.line([[lineX, yV - 8], [lineX, lerp(yV - 8, lineBottom, lineProg)]], 'rgba(210,228,238,.52)', 1.2);
      g.line([[151, yV - 8], [169, yV - 8], [169, lineBottom], [151, lineBottom]], 'rgba(210,228,238,.46)', 1.2);
      for (let i = 0; i < chars.length; i++) {
        const a = p(t, 39.44 + i * 0.058, 39.495 + i * 0.058);
        if (a <= 0) continue;
        g.boxText(chars[i], xV, yV + i * (cellV + gapV), {
          size: 29, cell: cellV, gap: 0, color: C.paper,
          border: 'rgba(215,230,238,.55)', fill: 'rgba(5,8,11,.18)', alpha: a, weight: 300
        });
      }
      if (t >= 40.08) {
        g.line([[lineX - 10, lineBottom], [lineX + 18, lineBottom]], C.paper, 1.4, 0.9);
        g.rect(lineX - 13, lineBottom + 13, 10, 10, C.red);
      }
    }

    g.vignette(0.52);
    g.grain(0.026);
  }

  function c1(g, t, local, duration) {
    g.save();
    if (t >= 37.00) {
      const q = ease(p(t, 37.00, 37.08));
      g.ctx.translate(q * 620, -q * 280);
      g.ctx.rotate(q * 0.025);
    }
    confrontation(g, t, { start: 36.03, beamAt: 36.28, cryAt: 36.28, splitAt: 36.55, mirror: false });
    g.restore();
    g.letterbox(LB, LB);
  }

  function c2(g, t, local, duration) {
    const settle = out(local / 0.12);
    g.save();
    g.ctx.translate((1 - settle) * 1180, -(1 - settle) * 720);
    g.ctx.rotate((1 - settle) * 0.055);
    g.rect(-700, -500, W + 1400, H + 1000, '#dbe3e6');
    g.gradientRect(-700, -500, W + 1400, H + 1000, [[0, '#e4ebed'], [0.58, '#d5dfe3'], [1, '#bdc9cf']]);
    for (let x = -240; x < W + 500; x += 80) {
      for (let y = -80; y < H + 400; y += 80) g.circle(x, y, 1.15, 'rgba(61,87,101,.24)');
    }
    g.micro('SURFACE / 32', 92, 120, { size: 11, spacing: 3, color: '#607780' });
    g.micro('NO CONTACT / 0.00', 1828, 120, { size: 11, spacing: 2, align: 'right', color: '#607780' });
    g.line([[92, 146], [260, 146]], '#80949e', 1);
    g.line([[1660, 146], [1828, 146]], '#80949e', 1);

    const crush = ease(p(t, 38.27, 38.415));
    const shake = t >= 38.37 ? 5.5 * (1 - p(t, 38.37, 38.43)) : 0;
    drawQuoteCard(g, t, { x: 460, y: 370, w: 1000, h: 340, crush, shake });
    if (t >= 38.405) {
      const q = out(p(t, 38.405, 38.43));
      g.rect(960 - 960 * q, 537, 1920 * q, 6, C.red);
    }
    g.restore();
    g.letterbox(LB, LB);
  }

  function c3(g, t, local, duration) {
    const top = lerp(LB, 50, ease(p(t, 38.63, 38.84)));
    confrontation(g, t, {
      start: 38.43, beamAt: 38.63, cryAt: 38.63, splitAt: 38.90,
      mirror: true, top, afterimage: true
    });
    g.letterbox(top, top);
  }

  function surveyFrames(g, t, stage) {
    const sizes = [
      [360, 260, 250, 180, 140, 100],
      [304, 220, 210, 150, 116, 84],
      [252, 182, 172, 122, 94, 68],
      [210, 152, 142, 102, 72, 52],
      [210, 152, 142, 102, 72, 52]
    ][stage];
    const cx = TEMPLE4.x, cy = TEMPLE4.y;
    const colors = ['rgba(225,238,245,.42)', 'rgba(99,231,255,.58)', stage >= 3 ? C.red : 'rgba(240,248,252,.86)'];
    for (let i = 0; i < 3; i++) {
      const w = sizes[i * 2], h = sizes[i * 2 + 1];
      g.rect(cx - w / 2, cy - h / 2, w, h, null, colors[i], i === 2 && stage >= 3 ? 2.4 : 1.2);
    }
    g.crosshair(cx, cy, stage >= 3 ? 13 : 22, stage >= 3 ? C.red : C.cyan, 0.92);
    g.circle(cx, cy, stage >= 3 ? 3.2 : 2.2, stage >= 3 ? C.red : C.paper);
    const ow = sizes[0], oh = sizes[1];
    for (let i = 0; i <= 16; i++) {
      const x = cx - ow / 2 + ow * i / 16;
      g.line([[x, cy - oh / 2], [x, cy - oh / 2 - (i % 4 === 0 ? 10 : 5)]], 'rgba(220,235,243,.44)', 1);
    }
    g.micro(stage >= 3 ? 'LOCK / 00.00' : 'FOCUS / ' + (0.37 - stage * 0.07).toFixed(2), cx - ow / 2, cy - oh / 2 - 22, {
      size: 9, spacing: 1.6, color: stage >= 3 ? '#ff5c73' : '#8fa4af'
    });
  }

  function c4(g, t, local, duration) {
    g.gradientRect(0, 0, W, H, [[0, '#151b21'], [0.52, '#0b1015'], [1, '#05070a']]);
    g.blueprintGrid(0, LB, W, H - LB * 2, {
      step: 96, major: 4, color: 'rgba(190,220,235,.035)', majorColor: 'rgba(190,220,235,.075)', crosses: false
    });
    g.lightBeam(1110, LB, 790, H - LB, 210, 'rgba(220,242,250,.055)');
    g.lightBeam(1450, LB, 1580, H - LB, 120, 'rgba(220,242,250,.028)');
    g.rect(1040, LB, 560, 3, 'rgba(232,245,250,.62)');

    g.line([[150, 170], [150, 910]], 'rgba(206,224,234,.42)', 1.2);
    for (let i = 0; i <= 30; i++) {
      const y = 170 + i * 24.6;
      g.line([[150, y], [150 - (i % 5 === 0 ? 24 : 11), y]], 'rgba(206,224,234,.48)', 1);
      if (i % 5 === 0) g.micro(String(30 - i).padStart(2, '0'), 116, y + 4, {
        size: 9, spacing: 0, align: 'right', color: '#71848f'
      });
    }
    g.micro('Z / AXIS', 104, 148, { size: 9, spacing: 2, color: '#81949f' });

    let stage = 0, id = 'S01';
    if (t >= 41.20) { stage = 1; id = 'S02'; }
    if (t >= 41.57) { stage = 2; id = 'S03'; }
    if (t >= 41.94) { stage = 3; id = 'D06'; }
    if (t >= 42.31) { stage = 4; id = 'S04'; }

    g.ellipse(1220, H - LB + 4, 330, 16, 'rgba(0,0,0,.48)');
    g.asset(id, C4_BOX.x, C4_BOX.y, C4_BOX.w, C4_BOX.h, {
      source: SEQ_SOURCE, mode: 'contain', anchor: 'bottom',
      filter: 'saturate(.72) brightness(.86) contrast(1.14)'
    });
    surveyFrames(g, t, stage);

    drawVerticalLyric(g, t, 300, 190, {
      size: 40, cell: 56, gap: 10, color: '#dce8ee',
      border: 'rgba(215,232,240,.55)', fill: 'rgba(4,7,10,.16)'
    });
    if (t >= 41.45) {
      const q = ease(p(t, 41.45, 41.94));
      const s = lerp(154, 68, q);
      const col = t >= 41.94 ? C.red : 'rgba(225,238,245,.78)';
      g.cornerMarks(328 - s / 2, 350 - s / 2, s, s, col, 0.94, t >= 41.94 ? 24 : 17, t >= 41.94 ? 3 : 1);
      g.micro('TARGET / 頭', 382, 300, { size: 9, spacing: 1.8, color: t >= 41.94 ? '#ff596f' : '#81949f' });
    }

    if (t >= 42.31) {
      const age = t - 42.31;
      const a = 1 - p(t, 42.31, 42.49);
      const flash = impact(t, [42.31], 0.085);
      g.radial(TEMPLE4.x, TEMPLE4.y, 76 + flash * 42, [
        [0, `rgba(255,255,255,${0.95 * a})`],
        [0.18, `rgba(255,255,255,${0.72 * a})`],
        [1, 'rgba(255,255,255,0)']
      ]);
      const r = 24 + flash * 30;
      g.line([[TEMPLE4.x - r, TEMPLE4.y], [TEMPLE4.x + r, TEMPLE4.y]], C.white, 2.4, a);
      g.line([[TEMPLE4.x, TEMPLE4.y - r], [TEMPLE4.x, TEMPLE4.y + r]], C.white, 2.4, a);
      jagged(g, TEMPLE4.x - 8, TEMPLE4.y + 3, 610, 414, 401, 'rgba(240,248,252,.88)', 1.8, a, 9);
      if (flash > 0) g.rect(0, LB, W, H - LB * 2, `rgba(255,255,255,${flash * 0.42})`);
    }

    g.micro('SEQUENCE / ' + String(stage + 1).padStart(2, '0'), 1828, 122, {
      size: 10, spacing: 2, align: 'right', color: '#81949f'
    });
    g.vignette(0.44);
    g.grain(0.024);
    g.letterbox(LB, LB);
  }

  function c5(g, t, local, duration) {
    const hot = t >= 43.05;
    const frameColor = hot ? '#102a43' : '#151a20';
    g.rect(0, LB, 360, H - LB * 2, frameColor);
    g.rect(W - 360, LB, 360, H - LB * 2, frameColor);
    g.rect(360, LB, W - 720, H - LB * 2, '#0a1015');
    g.line([[360, LB], [360, H - LB]], hot ? 'rgba(190,225,242,.52)' : 'rgba(190,210,220,.22)', 1.2);
    g.line([[W - 360, LB], [W - 360, H - LB]], hot ? 'rgba(190,225,242,.52)' : 'rgba(190,210,220,.22)', 1.2);

    for (let x = 402; x < W - 380; x += 48) {
      for (let y = 122; y < H - 100; y += 48) g.circle(x, y, 1.05, 'rgba(160,192,205,.18)');
    }
    for (let i = 0; i < 10; i++) {
      const y = 156 + i * 82;
      g.micro(String(i + 1).padStart(2, '0'), 336, y, { size: 9, spacing: 1, align: 'right', color: hot ? '#6f8ba0' : '#56646d' });
      g.micro(String(i + 1).padStart(2, '0'), W - 384, y, { size: 9, spacing: 1, color: hot ? '#6f8ba0' : '#56646d' });
      g.line([[24, y + 16], [54, y + 16]], hot ? 'rgba(160,198,220,.24)' : 'rgba(170,190,200,.12)', 1);
      g.line([[W - 54, y + 16], [W - 24, y + 16]], hot ? 'rgba(160,198,220,.24)' : 'rgba(170,190,200,.12)', 1);
    }

    const gap = hot ? 8 : 14;
    const cell = hot ? 56 : 52;
    const size = hot ? 42 : 38;
    const styles = LYRIC.map((_, i) => i < 3 ? {} : {});
    drawVerticalLyric(g, t, 128, 0, {
      centerY: 540, size, cell, gap,
      color: hot ? '#edf5f8' : '#87959e', border: hot ? 'rgba(225,240,248,.68)' : 'rgba(190,208,218,.34)',
      fill: 'rgba(3,7,10,.14)', weight: hot ? 500 : 300, styles
    });
    drawVerticalLyric(g, t, W - 128 - cell, 0, {
      centerY: 540, size, cell, gap,
      color: hot ? '#edf5f8' : '#87959e', border: hot ? 'rgba(225,240,248,.68)' : 'rgba(190,208,218,.34)',
      fill: 'rgba(3,7,10,.14)', weight: hot ? 500 : 300, styles
    });

    drawQuoteCard(g, t, { x: 620, y: 370, w: 680, h: 300, old: true });
    const warn = hot ? 20 : 9;
    g.rect(620 + 680 - 30 - warn, 370 + 300 - 30 - warn, warn, warn, C.red);
    g.micro(hot ? 'ALERT / 02' : 'HOLD', 1268, 334, {
      size: 9, spacing: 1.8, align: 'right', color: hot ? '#ff596f' : '#6f818c'
    });

    if (hot) {
      jagged(g, 0, 246, 360, 422, 451, 'rgba(210,235,248,.58)', 1.5, 0.9, 12);
      jagged(g, W, 658, W - 360, 812, 457, 'rgba(210,235,248,.58)', 1.5, 0.9, 12);
      jagged(g, 620, 370, 700, 430, 461, 'rgba(42,60,69,.76)', 1.4, 0.9, 7);
      jagged(g, 1300, 670, 1218, 608, 467, 'rgba(42,60,69,.76)', 1.4, 0.9, 7);
    }

    g.micro('PRESSURE / ' + (hot ? '03' : '02'), 960, 122, {
      size: 10, spacing: 2.4, align: 'center', color: hot ? '#9fb9ca' : '#667985'
    });
    g.vignette(0.38);
    g.grain(0.022);
    g.letterbox(LB, LB);
  }

  function c6Styles(stage) {
    return LYRIC.map((_, i) => {
      const target = i === 2 ? 1 : i === 4 ? 2 : i === 6 ? 3 : 0;
      if (!target || stage < target) return {};
      return { dx: i % 2 ? -9 : 9, dy: i === 6 ? -7 : 6 };
    });
  }

  function c6Invert(g, t) {
    g.fill(C.black);
    const k = Math.floor((t - 44.13) * 60 + 0.0001) % 2;
    g.clipRect(330, LB, W - 660, H - LB * 2, () => {
      g.rect(330, LB, W - 660, H - LB * 2, '#000000');
      g.save();
      g.ctx.translate(BURST6.x, BURST6.y);
      g.ctx.scale(k ? 1.06 : 1.02, k ? 1.06 : 1.02);
      g.ctx.translate(-BURST6.x, -BURST6.y);
      g.asset('M07', C6_BOX.x, C6_BOX.y, C6_BOX.w, C6_BOX.h, {
        source: SEQ_SOURCE, mode: 'contain', anchor: 'bottom',
        filter: 'brightness(0) invert(1)'
      });
      g.shards(BURST6.x, BURST6.y, 760, 30, 0.92, {
        seed: 601, colors: ['#ffffff', '#ffffff', '#dce8ee'],
        stroke: '#ffffff', highlight: '#ffffff', spin: 0.3, scale: 1.15, alpha: 0.96
      });
      g.restore();
      g.line([[330, LB], [330, H - LB]], C.red, 3, 1);
      g.line([[W - 330, LB], [W - 330, H - LB]], C.red, 3, 1);
    });
    g.rect(0, LB, 330, H - LB * 2, '#020304', 'rgba(255,255,255,.34)', 1);
    g.rect(W - 330, LB, 330, H - LB * 2, '#020304', 'rgba(255,255,255,.34)', 1);
    drawVerticalLyric(g, 44.13, 120, 0, {
      centerY: 540, size: 58, cell: 74, gap: 6, color: C.white,
      border: 'rgba(255,255,255,.82)', fill: null, weight: 700, styles: c6Styles(3)
    });
    drawVerticalLyric(g, 44.13, W - 120 - 74, 0, {
      centerY: 540, size: 58, cell: 74, gap: 6, color: C.white,
      border: 'rgba(255,255,255,.82)', fill: null, weight: 700, styles: c6Styles(3)
    });
    g.micro('LOCK / 03', 28, H - LB - 24, { size: 10, spacing: 2, color: C.red });
    g.micro('LOCK / 03', W - 28, H - LB - 24, { size: 10, spacing: 2, align: 'right', color: C.red });
    g.letterbox(LB, LB);
  }

  function c6(g, t, local, duration) {
    if (t >= 44.13 && t < 44.13 + FRAME * 2) {
      c6Invert(g, t);
      return;
    }

    const frozenT = t >= 44.13 + FRAME * 2 ? 44.13 + FRAME * 2 : t;
    let stage = 0, id = 'S05';
    if (frozenT >= 43.87) { stage = 1; id = 'S06'; }
    if (frozenT >= 44.02) { stage = 2; id = 'S07'; }
    if (frozenT >= 44.13) { stage = 3; id = 'M07'; }

    g.rect(0, LB, W, H - LB * 2, '#07090c');
    g.clipRect(330, LB, W - 660, H - LB * 2, () => {
      const savedT = g.t;
      g.t = frozenT;
      const scale = 1 + 0.025 * p(frozenT, 43.42, 43.87)
        + cutKick(frozenT, 43.87, 0.060)
        + cutKick(frozenT, 44.02, 0.105)
        + cutKick(frozenT, 44.13, 0.165);
      const shakeX = cutKick(frozenT, 43.87, 15) + cutKick(frozenT, 44.02, 24) + cutKick(frozenT, 44.13, 38);
      const shakeY = cutKick(frozenT, 44.02, 7) + cutKick(frozenT, 44.13, 12);
      g.save();
      g.ctx.translate(BURST6.x + shakeX, BURST6.y + shakeY);
      g.ctx.scale(scale, scale);
      g.ctx.translate(-BURST6.x, -BURST6.y);

      g.gradientRect(330, LB, W - 660, H - LB * 2, [[0, '#0b1117'], [0.58, '#070a0e'], [1, '#030507']]);
      g.radial(BURST6.x, BURST6.y, 610, [[0, 'rgba(99,231,255,.10)'], [0.42, 'rgba(90,7,22,.12)'], [1, 'rgba(0,0,0,0)']]);
      for (let x = 360; x < W - 330; x += 72) g.line([[x, LB], [x, H - LB]], 'rgba(190,220,235,.035)', 1);
      for (let y = 110; y < H - 70; y += 72) g.line([[330, y], [W - 330, y]], 'rgba(190,220,235,.035)', 1);

      let crackProgress = 0.22;
      if (frozenT >= 43.53) crackProgress = 0.34;
      if (frozenT >= 43.68) crackProgress = 0.46;
      if (frozenT >= 43.83) crackProgress = 0.60;
      if (frozenT >= 43.87) crackProgress = 0.72;
      if (frozenT >= 44.02) crackProgress = 0.88;
      if (frozenT >= 44.13) crackProgress = 1;
      const light = 0.28 + crackProgress * 0.72;
      g.cracks(BURST6.x, BURST6.y, 770, 26, crackProgress, {
        color: C.white, width: 1.8 + light * 2.2, seed: 501, branches: 3, alpha: 0.82
      });
      g.cracks(BURST6.x, BURST6.y, 680, 18, crackProgress, {
        color: C.cyan, width: 1.1, seed: 521, branches: 1, alpha: 0.42
      });
      g.cracks(BURST6.x, BURST6.y, 610, 14, crackProgress, {
        color: C.red, width: 1.2, seed: 541, branches: 1, alpha: 0.50
      });
      if (frozenT >= 43.87 && frozenT < 44.17) {
        const a = 1 - p(frozenT, 43.87, 44.17);
        g.cracks(BURST6.x, BURST6.y, 720, 22, 0.60, {
          color: C.white, width: 2.2, seed: 501, branches: 2, alpha: 0.48 * a
        });
      }

      g.asset(id, C6_BOX.x, C6_BOX.y, C6_BOX.w, C6_BOX.h, {
        source: SEQ_SOURCE, mode: 'contain', anchor: 'bottom',
        filter: 'saturate(.76) brightness(.88) contrast(1.16)'
      });

      const births = [43.85, 44.00, 44.11];
      for (let i = 0; i < births.length; i++) {
        const age = frozenT - births[i];
        if (age < 0 || age > 0.34) continue;
        const q = out(age / 0.34);
        g.shards(BURST6.x, BURST6.y, 640 + i * 90, 15 + i * 5, q, {
          seed: 560 + i * 17, colors: ['#111820', '#26323b', '#d9e4e9', '#6f0719'],
          stroke: 'rgba(225,240,248,.62)', highlight: '#ffffff', spin: 0.75, scale: 0.9,
          alpha: 1 - p(age, 0.20, 0.34)
        });
        for (let j = 0; j < 13; j++) {
          const a = Math.PI * (0.64 + hash(i * 31 + j) * 0.72);
          const r0 = 80 + hash(j * 7.1 + i) * 120;
          const r1 = r0 + 170 + q * 410;
          g.line([
            [BURST6.x + Math.cos(a) * r0, BURST6.y + Math.sin(a) * r0],
            [BURST6.x + Math.cos(a) * r1, BURST6.y + Math.sin(a) * r1]
          ], j % 4 === 0 ? C.red : '#dcebf2', j % 4 === 0 ? 1.6 : 1.1, (1 - q) * 0.62);
        }
      }

      if (frozenT >= 44.10 && frozenT < 44.13) {
        const q = p(frozenT, 44.10, 44.13);
        g.rect(330, LB, W - 660, H - LB * 2, `rgba(0,0,0,${0.38 * Math.sin(q * Math.PI)})`);
      }
      const flash = impact(frozenT, C6_CUTS, 0.065);
      if (flash > 0) g.rect(330, LB, W - 660, H - LB * 2, `rgba(240,248,252,${flash * 0.20})`);
      g.restore();
      g.t = savedT;
    });

    const frameColor = t < 43.45 ? mix(C.red, C.white, 1 - p(t, 43.42, 43.45)) : C.red;
    g.rect(0, LB, 330, H - LB * 2, frameColor);
    g.rect(W - 330, LB, 330, H - LB * 2, frameColor);
    drawVerticalLyric(g, t, 120, 0, {
      centerY: 540, size: 58, cell: 74, gap: 6, color: C.black,
      border: 'rgba(0,0,0,.76)', fill: 'rgba(255,255,255,.035)', weight: 700, styles: c6Styles(stage)
    });
    drawVerticalLyric(g, t, W - 120 - 74, 0, {
      centerY: 540, size: 58, cell: 74, gap: 6, color: C.black,
      border: 'rgba(0,0,0,.76)', fill: 'rgba(255,255,255,.035)', weight: 700, styles: c6Styles(stage)
    });

    const targets = [2, 4, 6];
    for (let k = 0; k < stage; k++) {
      const idx = targets[k];
      const total = LYRIC.length * 74 + (LYRIC.length - 1) * 6;
      const top = 540 - total / 2;
      const yy = top + idx * 80 + 37;
      jagged(g, 0, yy + 62, 330, yy - 58, 620 + k, 'rgba(255,255,255,.68)', 1.5, 0.92, 13);
      jagged(g, W, yy + 62, W - 330, yy - 58, 650 + k, 'rgba(255,255,255,.68)', 1.5, 0.92, 13);
    }
    const edgeFlash = impact(t, C6_CUTS, 0.055);
    if (edgeFlash > 0) {
      g.rect(326, LB, 4, H - LB * 2, `rgba(255,255,255,${edgeFlash * 0.92})`);
      g.rect(W - 330, LB, 4, H - LB * 2, `rgba(255,255,255,${edgeFlash * 0.92})`);
    }
    g.micro('LOCK / 03', 28, H - LB - 24, { size: 10, spacing: 2, color: '#39030c' });
    g.micro('LOCK / 03', W - 28, H - LB - 24, { size: 10, spacing: 2, align: 'right', color: '#39030c' });
    g.letterbox(LB, LB);
  }

  const SHARDS = [];
  for (let i = 0; i < 54; i++) {
    const ring = Math.floor(i / 9);
    const a = ((i % 9) / 9) * TAU + ring * 0.27 + (hash(i * 3.7 + 2) - 0.5) * 0.16;
    SHARDS.push({
      ring, a,
      birth: 45.53 + ring * 0.015 + hash(i * 5.1 + 4) * 0.015,
      r0: 60 + ring * 128 + hash(i * 7.3 + 1) * 58,
      speed: 690 + hash(i * 11.9 + 3) * 980,
      size: 38 + hash(i * 13.7 + 5) * 96,
      stretch: 0.62 + hash(i * 17.1 + 6) * 0.95,
      rot: hash(i * 19.3 + 7) * TAU,
      spin: (hash(i * 23.9 + 8) - 0.5) * 5.2
    });
  }

  function c7Prelude(g, t) {
    const cry = 'その頭を撃ち抜いて';
    for (let i = 0; i < 5; i++) {
      const q = ease(p(t, 44.66 + i * 0.012, 44.845 + i * 0.008));
      if (q <= 0) continue;
      const w = lerp(1780 - i * 190, 70 - i * 9, q);
      const h = lerp(860 - i * 110, 44 - i * 5, q);
      const col = i === 4 ? C.red : 'rgba(225,238,245,.62)';
      g.rect(960 - w / 2, 540 - h / 2, w, h, null, col, i === 4 ? 2.4 : 1);
    }
    const rq = ease(p(t, 44.66, 44.82));
    g.cornerMarks(960 - lerp(310, 54, rq), 540 - lerp(190, 34, rq),
      lerp(620, 108, rq), lerp(380, 68, rq), C.red, 0.92, 34, 3);
    g.crosshair(960, 540, lerp(120, 8, rq), 'rgba(225,238,245,.54)', 0.8);

    if (t < 44.70) {
      g.rect(410, 455, 1100, 170, C.white);
      g.boxText(cry, 960, 485, {
        size: 64, cell: 80, gap: 12, align: 'center', color: C.black,
        border: 'rgba(0,0,0,.72)', fill: 'rgba(255,255,255,.08)', weight: 500
      });
    } else if (t < 44.82) {
      const q = ease(p(t, 44.70, 44.82));
      const cw = lerp(1100, 90, q), ch = lerp(170, 90, q);
      const col = mix(C.white, C.red, p(t, 44.76, 44.82));
      g.rect(960 - cw / 2, 540 - ch / 2, cw, ch, col);
      g.clipRect(960 - cw / 2, 540 - ch / 2, cw, ch, () => {
        g.boxText(cry, 960, 485, {
          size: 64, cell: 80, gap: 12, align: 'center', color: C.black,
          border: 'rgba(0,0,0,.72)', fill: null, weight: 500
        });
      });
    } else {
      const q = ease(p(t, 44.82, 44.87));
      const cell = lerp(90, 5, q);
      g.boxText('撃', 960 - cell / 2, 540 - cell / 2, {
        size: cell * 0.78, cell, gap: 0, color: C.black,
        border: C.red, fill: C.red, borderWidth: 1, weight: 700
      });
    }
  }

  function c7Cracks(g, t) {
    const elapsed = t - 45.03;
    const step = clamp(Math.floor(elapsed / 0.075), 0, 7);
    const sub = (elapsed - step * 0.075) / 0.075;
    const power = clamp((step + sub) / 7);
    g.fill('#020204');
    g.radial(960, 540, 160 + power * 610, [
      [0, `rgba(255,255,255,${0.92 * power})`],
      [0.16, `rgba(255,255,255,${0.64 * power})`],
      [0.52, `rgba(255,190,215,${0.18 * power})`],
      [1, 'rgba(255,255,255,0)']
    ]);
    const r = 130 + step * 148;
    g.cracks(960, 540, r, 10 + step * 3, 1, {
      color: C.white, width: 2.2 + power * 3.8, seed: 701, branches: 3, alpha: 0.94
    });
    g.cracks(960, 540, r * 0.88, 8 + step * 2, 1, {
      color: C.red, width: 1.1 + power, seed: 733, branches: 1, alpha: 0.58
    });
    for (let i = 0; i < 3; i++) {
      const rr = 90 + i * 105 + step * 42;
      const a0 = i % 2 ? Math.PI * 0.12 : Math.PI * 1.12;
      g.ctx.save();
      g.ctx.strokeStyle = i === 1 ? C.red : C.white;
      g.ctx.lineWidth = 1.6 + power * 2.2;
      g.ctx.beginPath();
      g.ctx.arc(960, 540, rr, a0, a0 + 0.92);
      g.ctx.stroke();
      g.ctx.restore();
    }
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU + 0.11;
      const r0 = 30, r1 = 160 + step * 155;
      g.lightBeam(960 + Math.cos(a) * r0, 540 + Math.sin(a) * r0,
        960 + Math.cos(a) * r1, 540 + Math.sin(a) * r1,
        8 + power * 26, `rgba(255,255,255,${0.05 + power * 0.13})`);
    }
    g.circle(960, 540, 5 + power * 16, C.white);
    g.ring(960, 540, 22 + power * 44, C.red, 1.4, 0.62);
    const times = [];
    for (let i = 0; i <= 7; i++) times.push(45.03 + i * 0.075);
    const flash = impact(t, times, 0.045);
    if (flash > 0) g.rect(0, LB, W, H - LB * 2, `rgba(255,255,255,${flash * 0.12})`);
  }

  function c7Shatter(g, t) {
    g.clipRect(0, LB, W, H - LB * 2, () => {
      g.radial(960, 540, 930, [
        [0, '#ffffff'], [0.24, '#fff7fa'], [0.58, '#ffd6e3'],
        [0.82, '#ff9fbd'], [1, '#ff7fae']
      ]);
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * TAU + 0.08;
        g.lightBeam(960, 540, 960 + Math.cos(a) * 1200, 540 + Math.sin(a) * 900,
          18 + hash(i * 4.3) * 34, 'rgba(255,255,255,.20)');
      }
      if (t < 45.55) g.rect(0, LB, W, H - LB * 2, `rgba(255,255,255,${0.88 * (1 - p(t, 45.53, 45.55))})`);

      const live = [];
      for (let i = 0; i < SHARDS.length; i++) {
        const s = SHARDS[i], age = t - s.birth;
        if (age < 0) continue;
        const dist = s.r0 + s.speed * age;
        const scale = 0.46 + age * (8 + hash(i * 29.1) * 8);
        live.push({ s, age, scale, x: 960 + Math.cos(s.a) * dist, y: 540 + Math.sin(s.a) * dist * 0.64 });
      }
      live.sort((a, b) => a.scale - b.scale);
      for (let j = 0; j < live.length; j++) {
        const q = live[j], s = q.s;
        const rot = s.rot + q.age * s.spin;
        const ss = s.size * q.scale, stretch = s.stretch;
        const local = [[-0.62, -0.24], [0.12, -0.58], [0.68, 0.06], [0.18, 0.56], [-0.52, 0.31]];
        const pts = local.map(a => {
          const xx = a[0] * ss * stretch, yy = a[1] * ss;
          return [q.x + xx * Math.cos(rot) - yy * Math.sin(rot), q.y + xx * Math.sin(rot) + yy * Math.cos(rot)];
        });
        const fill = ['#05070a', '#090d12', '#10161d', '#070a0e'][j % 4];
        g.poly(pts, fill, j % 9 === 0 ? 'rgba(242,13,47,.86)' : 'rgba(255,240,246,.84)', j % 9 === 0 ? 2 : 1.6, 0.98);
        g.line([pts[0], pts[2]], 'rgba(255,255,255,.58)', 1.1, 0.78);
        if (j % 5 === 0) g.line([pts[1], pts[3]], 'rgba(255,175,203,.46)', 1, 0.72);
      }
    });
    g.letterbox(LB, LB);
  }

  function c7(g, t, local, duration) {
    g.fill(C.black);
    if (t < 44.87) {
      c7Prelude(g, t);
    } else if (t < 45.03) {
      g.circle(960, 540, 4.5, C.red);
      g.line([[941, 540], [979, 540]], 'rgba(242,13,47,.58)', 1);
      g.line([[960, 521], [960, 559]], 'rgba(242,13,47,.58)', 1);
      g.ring(960, 540, 11, 'rgba(242,13,47,.20)', 1);
    } else if (t < 45.53) {
      c7Cracks(g, t);
    } else {
      c7Shatter(g, t);
    }
    g.letterbox(LB, LB);
  }

  MV.addScene('C1', 36.03, 37.08, c1);
  MV.addScene('C2', 37.08, 38.43, c2);
  MV.addScene('C3', 38.43, 40.83, c3);
  MV.addScene('C4', 40.83, 42.68, c4);
  MV.addScene('C5', 42.68, 43.42, c5);
  MV.addScene('C6', 43.42, 44.63, c6);
  MV.addScene('C7', 44.63, 45.63, c7);
})();
