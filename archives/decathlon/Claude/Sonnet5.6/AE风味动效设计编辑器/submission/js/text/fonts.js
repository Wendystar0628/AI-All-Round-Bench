// 字体注册与笔画数据（按需分片加载）
import { TTF } from './font.js';

export const FONTS = {
  sans: { name: '思源黑体 Medium', file: 'assets/fonts/NotoSansSC-Medium.ttf', range: 'GB2312/GBK 常用汉字、拉丁、假名与标点（Noto Sans SC）' },
  serif: { name: '思源宋体 Black', file: 'assets/fonts/NotoSerifSC-Black.ttf', range: 'GB2312/GBK 常用汉字、拉丁与标点（Noto Serif SC）' },
  stroke: { name: '楷书笔画（可逐笔书写）', range: '9574 个汉字（Make Me a Hanzi 笔画数据）；其余字符回退黑体' },
};

const ttf = {};
let strokeIndex = null;
const strokeChunks = new Map();
const chunkPromises = new Map();
const glyphStrokeCache = new Map();
let onLoaded = () => {};
export const setFontListener = (fn) => { onLoaded = fn; };

export async function loadFonts() {
  const jobs = Object.entries(FONTS).filter(([, f]) => f.file).map(async ([k, f]) => {
    const r = await fetch(f.file);
    if (!r.ok) throw new Error(`字体加载失败 ${f.file}`);
    ttf[k] = new TTF(await r.arrayBuffer());
  });
  jobs.push(fetch('assets/strokes/index.json').then((r) => r.json()).then((j) => { strokeIndex = { n: j.chunks, set: new Set(j.chars) }; }));
  await Promise.all(jobs);
}
export const getTTF = (name) => ttf[name] || ttf.sans;
export const hasStrokes = (ch) => !!strokeIndex && strokeIndex.set.has(ch);
export const strokeCount = () => (strokeIndex ? strokeIndex.set.size : 0);

function chunkOf(ch) { return ch.codePointAt(0) % strokeIndex.n; }
export function loadChunk(i) {
  if (!chunkPromises.has(i)) {
    chunkPromises.set(i, fetch(`assets/strokes/s${String(i).padStart(2, '0')}.json`).then((r) => r.json()).then((j) => { strokeChunks.set(i, j); onLoaded(); }));
  }
  return chunkPromises.get(i);
}
export async function ensureStrokes(chars) {
  if (!strokeIndex) return;
  const need = new Set();
  for (const ch of chars) if (hasStrokes(ch)) need.add(chunkOf(ch));
  await Promise.all([...need].map(loadChunk));
}

function parseSvgPath(d) {
  const out = [];
  const re = /([MQLCZ])|(-?\d+(?:\.\d+)?)/g;
  let m, cmd = null, nums = [], cur = [0, 0];
  const flush = () => {
    if (cmd === 'M') { cur = [nums[0], nums[1]]; out.push(cur); }
    else if (cmd === 'L') for (let i = 0; i + 1 < nums.length; i += 2) { cur = [nums[i], nums[i + 1]]; out.push(cur); }
    else if (cmd === 'Q') for (let i = 0; i + 3 < nums.length; i += 4) {
      const [cx, cy, x, y] = nums.slice(i, i + 4);
      for (let k = 1; k <= 8; k++) { const t = k / 8, u = 1 - t; out.push([u * u * cur[0] + 2 * u * t * cx + t * t * x, u * u * cur[1] + 2 * u * t * cy + t * t * y]); }
      cur = [x, y];
    } else if (cmd === 'C') for (let i = 0; i + 5 < nums.length; i += 6) {
      const [ax, ay, bx, by, x, y] = nums.slice(i, i + 6);
      for (let k = 1; k <= 12; k++) { const t = k / 12, u = 1 - t; out.push([u * u * u * cur[0] + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * x, u * u * u * cur[1] + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * y]); }
      cur = [x, y];
    }
    nums = [];
  };
  while ((m = re.exec(d))) {
    if (m[1]) { flush(); cmd = m[1]; } else nums.push(parseFloat(m[2]));
  }
  flush();
  return out;
}
// 归一化坐标：em=1，原点在字框中心，y 向下
const nx = (x) => (x - 512) / 1024;
const ny = (y) => (388 - y) / 1024;

export function strokeGlyph(ch) {
  if (!hasStrokes(ch)) return null;
  let g = glyphStrokeCache.get(ch);
  if (g) return g;
  const chunk = strokeChunks.get(chunkOf(ch));
  if (!chunk) { loadChunk(chunkOf(ch)); return undefined; }
  const [strokes, medians] = chunk[ch];
  g = {
    strokes: strokes.map((s) => parseSvgPath(s).map((p) => [nx(p[0]), ny(p[1])])),
    medians: medians.map((m) => { const pts = []; for (let i = 0; i < m.length; i += 2) pts.push([nx(m[i]), ny(m[i + 1])]); return pts; }),
  };
  glyphStrokeCache.set(ch, g);
  return g;
}
