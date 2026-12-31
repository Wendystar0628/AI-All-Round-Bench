// 一块随时间变化的气温场，画成等值带。每个方块的顶面一张小图，合起来是一整幅
const STOPS = [[0, '#2A63B4'], [0.26, '#3F9BE4'], [0.48, '#5CC4D8'], [0.6, '#A6E0E4'], [0.68, '#F9F1DE'], [0.77, '#FFC08F'], [0.9, '#F58A34']];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const RAMP = STOPS.map(([v, c]) => [v, rgb(c)]);
export function colour(v) {
  let k = 1;
  while (k < RAMP.length - 1 && v > RAMP[k][0]) k++;
  const [a, b] = [RAMP[k - 1], RAMP[k]], f = Math.min(1, Math.max(0, (v - a[0]) / (b[0] - a[0])));
  return a[1].map((w, i) => w + (b[1][i] - w) * f);
}
export const css = (c, dark = 0) => `rgb(${c.map((v, i) => Math.round(v + ([20, 38, 96][i] - v) * dark))})`;
const { sin, cos, exp } = Math;
const hill = (u, v, a, b, r) => exp(-((u - a) ** 2 + (v - b) ** 2) / r);
export const field = (u, v, t) => 0.36 + 0.6 * hill(u, v, 3.1 - 0.55 * t, 1.9 - 0.25 * t, 0.9) + 0.42 * hill(u, v, 0.4 + 0.3 * t, 0.8, 0.55) - 0.3 * hill(u, v, 1.7 + 0.35 * t, 2.6 - 0.3 * t, 0.6) + 0.07 * sin(2.1 * u + 1.6 * v + t) + 0.05 * cos(3.4 * u - 2.7 * v + 1 + 0.6 * t);
export const mean = (x, z, t) => { let s = 0; for (let i = 0; i < 9; i++) s += field(x + (i % 3) / 3 + 0.17, z + Math.floor(i / 3) / 3 + 0.17, t); return s / 9; };

const YELLOW = ['#FFF6C4', '#FFF1A8', '#FFEC8A', '#FFE66E', '#FFDF57', '#F9D545'].map(rgb), BANDS = 11;
export const SIZE = 96;
export function tile(x, z, t, yellow) {
  const c = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }), g = c.getContext('2d'), d = g.createImageData(SIZE, SIZE);
  for (let j = 0, p = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++, p += 4) {
    const u = x + (i + 0.5) / SIZE, v = z + (j + 0.5) / SIZE, e = 0.5 / SIZE, f = field(u, v, t);
    const slope = (Math.hypot(field(u + e, v, t) - f, field(u, v + e, t) - f) / e / SIZE) * BANDS;
    const q = Math.min(BANDS - 0.001, Math.max(0, f * BANDS)), k = Math.floor(q), near = Math.min(q - k, k + 1 - q) / Math.max(slope, 1e-4), line = Math.max(0, Math.min(1, 1.3 - near)) * 0.6;
    const base = yellow ? YELLOW[Math.min(5, Math.floor((k / BANDS) * 6))] : colour((k + 0.5) / BANDS);
    for (let m = 0; m < 3; m++) d.data[p + m] = base[m] + (255 - base[m]) * line;
    d.data[p + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  return c.toDataURL();
}
