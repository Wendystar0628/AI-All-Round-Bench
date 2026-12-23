// 生成根系统的风景壁纸（自绘矢量图）。用法：node tools/make-wallpapers.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'wallpapers');
mkdirSync(out, { recursive: true });
const W = 2560, H = 1440;

let seed = 7;
const rnd = () => { seed = (Math.imul(seed, 48271) % 2147483647 + 2147483647) % 2147483647; return seed / 2147483647; };

// 分形山脊线
function ridge(base, amp, rough, segs = 9, peaks = []) {
  let pts = [[0, base + (rnd() - 0.5) * amp], [W, base + (rnd() - 0.5) * amp]];
  for (const [x, y] of peaks) pts.splice(pts.length - 1, 0, [x, y]);
  let a = amp;
  for (let k = 0; k < segs; k++) {
    const next = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
      next.push([x1, y1]);
      if (x2 - x1 > 6) next.push([(x1 + x2) / 2, (y1 + y2) / 2 + (rnd() - 0.5) * a]);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
    a *= rough;
  }
  return pts;
}
const poly = (pts, bottom, fill, extra = '') =>
  `<path d="M0 ${bottom}L${pts.map((p) => p[0].toFixed(0) + ' ' + p[1].toFixed(0)).join('L')}L${W} ${bottom}Z" fill="${fill}" ${extra}/>`;

const grad = (id, stops, vertical = true) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 0}">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a !== undefined ? ` stop-opacity="${a}"` : ''}/>`).join('')}</linearGradient>`;

const pine = (x, y, h, fill) => {
  let d = '';
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const ty = y - h + (i * h) / (tiers + 0.6);
    const w = h * (0.1 + 0.065 * i);
    d += `M${x.toFixed(0)} ${ty.toFixed(0)}L${(x + w).toFixed(0)} ${(ty + h * 0.27).toFixed(0)}L${(x - w).toFixed(0)} ${(ty + h * 0.27).toFixed(0)}Z`;
  }
  d += `M${(x - h * 0.02).toFixed(0)} ${(y - h * 0.15).toFixed(0)}h${(h * 0.04).toFixed(0)}V${y.toFixed(0)}h${(-h * 0.04).toFixed(0)}Z`;
  return `<path d="${d}" fill="${fill}"/>`;
};

function forest(line, count, hMin, hMax, fill, from = 0, to = W) {
  let s = '';
  for (let i = 0; i < count; i++) {
    const x = from + rnd() * (to - from);
    const k = line.findIndex((p) => p[0] >= x);
    const y = (line[Math.max(0, k)]?.[1] ?? line[0][1]) + 14 + rnd() * 30;
    s += pine(x, y, hMin + rnd() * (hMax - hMin), fill);
  }
  return s;
}

const clouds = (n, y0, y1, color, op) => {
  let s = '';
  for (let i = 0; i < n; i++) {
    const cx = rnd() * W, cy = y0 + rnd() * (y1 - y0), rx = 120 + rnd() * 360;
    for (let j = 0; j < 5; j++) {
      s += `<ellipse cx="${(cx + (rnd() - 0.5) * rx).toFixed(0)}" cy="${(cy + (rnd() - 0.5) * 24).toFixed(0)}" rx="${(rx * (0.4 + rnd() * 0.5)).toFixed(0)}" ry="${(9 + rnd() * 20).toFixed(0)}" fill="${color}" opacity="${(op * (0.3 + rnd() * 0.7)).toFixed(2)}"/>`;
    }
  }
  return `<g filter="url(#soft)">${s}</g>`;
};

const stars = (n, maxY) => {
  let s = '';
  for (let i = 0; i < n; i++) s += `<circle cx="${(rnd() * W).toFixed(0)}" cy="${(rnd() * maxY).toFixed(0)}" r="${(rnd() * 1.7 + 0.3).toFixed(1)}" fill="#fff" opacity="${(rnd() * 0.8 + 0.2).toFixed(2)}"/>`;
  return s;
};

const reflect = (lake, color, n) => {
  let s = '';
  for (let i = 0; i < n; i++) {
    const y = lake + 14 + Math.pow(rnd(), 1.3) * (H - lake - 30);
    const x = rnd() * W;
    s += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${(20 + rnd() * 190).toFixed(0)}" height="${(1 + rnd() * 2.4).toFixed(1)}" rx="1" fill="${color}" opacity="${(0.08 + rnd() * 0.22).toFixed(2)}"/>`;
  }
  return s;
};

const svg = (defs, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><defs>${defs}<filter id="soft" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="14"/></filter></defs>${body}</svg>`;

// ———— 晨光湖山（默认） ————
function dawn() {
  seed = 11;
  const lake = 1010;
  const far = ridge(720, 170, 0.56, 9, [[520, 520], [900, 760], [1500, 430], [2050, 740]]);
  const mid = ridge(840, 150, 0.58, 9, [[300, 700], [1100, 900], [2150, 640]]);
  const near = ridge(980, 90, 0.55, 8, [[760, 1010], [1500, 1030]]);
  const snow = far.map(([x, y]) => [x, y]);
  let body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>`;
  body += `<circle cx="1760" cy="575" r="300" fill="url(#glow)"/><circle cx="1760" cy="575" r="78" fill="#fff3d6"/>`;
  body += clouds(16, 150, 520, '#ffd9c4', 0.55);
  body += poly(snow, lake, 'url(#far)');
  body += `<g clip-path="url(#farclip)">${poly(far.map(([x, y]) => [x, y + 74 + Math.sin(x * 0.045) * 26 + Math.sin(x * 0.013) * 30]), lake, 'url(#far)')}</g>`;
  body += `<rect y="760" width="${W}" height="260" fill="url(#mist)"/>`;
  body += poly(mid, lake, 'url(#mid)');
  body += forest(mid, 150, 30, 78, '#3b3f63');
  body += `<rect y="880" width="${W}" height="140" fill="url(#mist)"/>`;
  body += poly(near, lake, '#27314a');
  body += forest(near, 260, 40, 110, '#1d2840');
  body += `<rect y="${lake}" width="${W}" height="${H - lake}" fill="url(#water)"/>`;
  body += `<g transform="translate(0 ${lake * 2}) scale(1 -1)" opacity="0.34">${poly(far, lake, '#6e5a86')}${poly(mid, lake, '#3d3a5e')}${poly(near, lake, '#1b2440')}</g>`;
  body += `<ellipse cx="1760" cy="${lake + 190}" rx="150" ry="250" fill="url(#glow)" opacity="0.6"/>`;
  body += reflect(lake, '#ffe6c8', 340);
  const shore = ridge(1360, 60, 0.6, 8, [[420, 1300], [1300, 1520], [2300, 1330]]);
  body += poly(shore, H, '#111a2c') + forest(shore, 46, 90, 250, '#0d1526', 0, 760) + forest(shore, 34, 80, 210, '#0d1526', 1900, W);
  const defs = grad('sky', [[0, '#1f3463'], [0.33, '#5a5c8f'], [0.52, '#d9859a'], [0.64, '#f7b98b'], [1, '#fbd9a6']])
    + '<radialGradient id="glow"><stop offset="0" stop-color="#ffe8bd" stop-opacity="0.95"/><stop offset="1" stop-color="#ffb887" stop-opacity="0"/></radialGradient>'
    + grad('far', [[0, '#8d77a6'], [1, '#c3919f']]) + grad('mid', [[0, '#575782'], [1, '#6d6590']])
    + grad('mist', [[0, '#f6c6ae', 0], [1, '#f6c6ae', 0.55]]) + grad('water', [[0, '#c98f98'], [0.25, '#6d628b'], [1, '#141d35']])
    + `<clipPath id="farclip"><path d="M0 ${lake}L${far.map((p) => p[0].toFixed(0) + ' ' + p[1].toFixed(0)).join('L')}L${W} ${lake}Z"/></clipPath>`;
  return svg(defs, body);
}

// ———— 极光夜 ————
function night() {
  seed = 29;
  const lake = 1080;
  const far = ridge(820, 190, 0.57, 9, [[600, 620], [1750, 560]]);
  const near = ridge(1010, 110, 0.56, 8, [[900, 1060], [1600, 1040]]);
  let body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>` + stars(650, 900);
  let aur = '';
  for (let b = 0; b < 3; b++) {
    const y0 = 220 + b * 120;
    let d = `M-50 ${y0 + 220}`;
    for (let x = -50; x <= W + 50; x += 90) d += `L${x} ${(y0 + Math.sin(x * 0.0034 + b * 2) * 110 + Math.sin(x * 0.011 + b) * 34).toFixed(0)}`;
    for (let x = W + 50; x >= -50; x -= 90) d += `L${x} ${(y0 + 190 + Math.sin(x * 0.0034 + b * 2) * 130).toFixed(0)}`;
    aur += `<path d="${d}Z" fill="url(#aur${b % 2})" opacity="${0.62 - b * 0.12}"/>`;
  }
  body += `<g filter="url(#soft)">${aur}</g>`;
  body += `<circle cx="480" cy="270" r="56" fill="#f1f4ff"/><circle cx="502" cy="256" r="52" fill="#16254a"/>`;
  body += poly(far, lake, 'url(#far)');
  body += poly(near, lake, '#0c1730') + forest(near, 320, 46, 130, '#081127');
  body += `<rect y="${lake}" width="${W}" height="${H - lake}" fill="url(#water)"/>`;
  body += `<g transform="translate(0 ${lake * 2}) scale(1 -1)" opacity="0.4">${poly(far, lake, '#27406b')}${poly(near, lake, '#0a1230')}</g>`;
  body += reflect(lake, '#7ef0c8', 240);
  const defs = grad('sky', [[0, '#070b20'], [0.55, '#152750'], [1, '#2b4b72']])
    + grad('aur0', [[0, '#4dffc0', 0], [0.55, '#3ee8b0', 0.8], [1, '#1d7f9a', 0]]) + grad('aur1', [[0, '#a77bff', 0], [0.5, '#8d6bf0', 0.7], [1, '#35d6c0', 0]])
    + grad('far', [[0, '#2d4a78'], [1, '#142548']]) + grad('water', [[0, '#1c3560'], [1, '#060a1c']]);
  return svg(defs, body);
}

// ———— 午后丘陵 ————
function meadow() {
  seed = 53;
  let body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>`;
  body += `<circle cx="420" cy="300" r="250" fill="url(#glow)"/><circle cx="420" cy="300" r="70" fill="#fffbe8"/>`;
  body += clouds(20, 130, 560, '#ffffff', 0.85);
  const layers = [[760, 150, '#9fc3c4'], [860, 120, '#7fb08f'], [970, 120, '#6c9c5a'], [1110, 110, '#4f8146'], [1270, 100, '#376537']];
  layers.forEach(([y, a, c], i) => {
    const l = ridge(y, a, 0.45, 8, [[500 + i * 260, y - a * 0.6], [1700 - i * 190, y + a * 0.2]]);
    body += poly(l, H, c);
    if (i >= 1 && i <= 3) body += forest(l, 40 + i * 14, 24 + i * 14, 54 + i * 26, ['#5f8f6e', '#4c7a44', '#356332'][i - 1], (i % 2) * 900, (i % 2) * 900 + 1500);
  });
  let grass = '';
  for (let i = 0; i < 900; i++) {
    const x = rnd() * W, y = 1290 + rnd() * 150, h = 16 + rnd() * 44;
    grass += `M${x.toFixed(0)} ${y.toFixed(0)}q${(rnd() * 14 - 4).toFixed(0)} ${(-h * 0.6).toFixed(0)} ${(rnd() * 26 - 8).toFixed(0)} ${(-h).toFixed(0)}`;
  }
  body += `<path d="${grass}" stroke="#79a850" stroke-width="3" fill="none" opacity="0.8"/>`;
  for (let i = 0; i < 220; i++) body += `<circle cx="${(rnd() * W).toFixed(0)}" cy="${(1250 + rnd() * 180).toFixed(0)}" r="${(2 + rnd() * 4).toFixed(1)}" fill="${['#ffe66b', '#ffffff', '#ff9fb2'][i % 3]}"/>`;
  const defs = grad('sky', [[0, '#3f86d6'], [0.45, '#8cc4ee'], [0.75, '#e4f2f4'], [1, '#f8f4de']])
    + '<radialGradient id="glow"><stop offset="0" stop-color="#fff8d8" stop-opacity="0.9"/><stop offset="1" stop-color="#fff0b0" stop-opacity="0"/></radialGradient>';
  return svg(defs, body);
}

// ———— 黄昏沙丘 ————
function dune() {
  seed = 71;
  let body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>` + stars(180, 420);
  body += `<circle cx="1280" cy="760" r="420" fill="url(#glow)"/><circle cx="1280" cy="760" r="150" fill="#ffe3a8"/>`;
  body += poly(ridge(860, 70, 0.4, 8, [[500, 760], [2000, 790]]), H, '#8a4a5a');
  const defs2 = [];
  [[920, '#c96f4e', '#8e4249'], [1060, '#b85c45', '#6f3040'], [1220, '#8d4038', '#3f1d33']].forEach(([y, a, b], i) => {
    defs2.push(grad('dn' + i, [[0, a], [1, b]]));
    let d = `M0 ${H}L0 ${y}`;
    let x = 0, cy = y;
    while (x < W) {
      const nx = x + 420 + rnd() * 520, ny = y + (rnd() - 0.5) * 200;
      d += `C${x + 160} ${cy - 40 - rnd() * 90} ${nx - 120} ${ny - 130 - rnd() * 60} ${nx} ${ny}`;
      x = nx; cy = ny;
    }
    body += `<path d="${d}L${x} ${H}Z" fill="url(#dn${i})"/>`;
  });
  const defs = grad('sky', [[0, '#1c1a44'], [0.34, '#5b2f6b'], [0.56, '#c8556a'], [0.68, '#f0946a'], [1, '#f7c18a']])
    + '<radialGradient id="glow"><stop offset="0" stop-color="#ffd59a" stop-opacity="0.85"/><stop offset="1" stop-color="#ff9a6a" stop-opacity="0"/></radialGradient>' + defs2.join('');
  return svg(defs, body);
}

for (const [name, make] of Object.entries({ dawn, night, meadow, dune })) {
  writeFileSync(join(out, name + '.svg'), make());
  console.log(name, 'ok');
}
