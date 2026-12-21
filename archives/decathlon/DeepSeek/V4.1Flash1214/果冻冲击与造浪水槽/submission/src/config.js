// Shared physical / visual constants for the two laboratories.
export const TANK = {
  xmin: -2.3, xmax: 2.3, ymin: 0.0, ymax: 1.35, zmin: -0.85, zmax: 0.85,
  fill: 0.68,
  nx: 64, ny: 30, nz: 26,
  get dx() { return (this.xmax - this.xmin) / this.nx; },
  get dy() { return (this.ymax - this.ymin) / this.ny; },
  get dz() { return (this.zmax - this.zmin) / this.nz; },
  paddleRest: -2.225,
  paddleStroke: 0.27,
  ballRadius: 0.10,
  particleRadius: 0.02,
  simHz: 180,
};

export function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }

// Bathymetry: a shallow reef crest on the left-rear, and a sloping beach toward the right wall.
export function terrainH(x, z) {
  let h = 0;
  let t = clamp((x - 0.95) / (2.3 - 0.95), 0, 1);
  h += 0.25 * t * t * (3 - 2 * t);
  let dx = (x + 0.38) / 0.52, dz = (z + 0.46) / 0.30;
  h += 0.16 * Math.exp(-(dx * dx + dz * dz) * 2.0);
  let ex = (x - 0.55) / 0.42, ez = (z - 0.48) / 0.26;
  h += 0.06 * Math.exp(-(ex * ex + ez * ez) * 2.3);
  return Math.min(h, 0.33);
}

// Density groups for the tank scene. Colors are intentionally far apart in hue and value.
export const DENSITY_GROUPS = [
  { id: 0, name: '浮球', en: 'BUOYANT', density: 0.34, color: [1.0, 0.66, 0.18], css: '#ffc24d', hint: '轻质 · 浮于浪面' },
  { id: 1, name: '半浮球', en: 'SEMI-FLOAT', density: 0.78, color: [1.0, 0.32, 0.53], css: '#ff6f9a', hint: '中轻 · 随浪起伏' },
  { id: 2, name: '中性球', en: 'NEUTRAL', density: 1.0, color: [0.24, 0.86, 0.88], css: '#63e7ea', hint: '中性 · 悬浮水中' },
  { id: 3, name: '沉球', en: 'BALLAST', density: 2.65, color: [0.32, 0.44, 1.0], css: '#697dff', hint: '高密 · 沉底滚动' },
];
