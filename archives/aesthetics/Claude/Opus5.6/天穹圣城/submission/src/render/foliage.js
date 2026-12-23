// 叶片图集：用 Canvas2D 画叶簇，存成纹理数组（RGB 为颜色，A 为轮廓）。各层供树冠、藤蔓、花丛使用。
import * as THREE from 'three';
import { rng } from '../geo/util.js';

export const LEAF = { CYPRESS: 0, OLIVE: 1, BROAD: 2, IVY: 3, FLOWER: 4, VINE: 5, GRASS: 6, NET: 7 };
const S = 256;
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
function leaf(c, x, y, a, L, W, col, vein) {
  c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = col; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(W, -L * .45, 0, -L); c.quadraticCurveTo(-W, -L * .45, 0, 0); c.fill();
  if (vein) { c.strokeStyle = vein; c.lineWidth = Math.max(.6, W * .12); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -L * .9); c.stroke(); } c.restore();
}
const DRAW = [
  (c, R) => { // 柏：向上的鳞叶细枝
    for (let i = 0; i < 260; i++) { const t = i / 260, y = S * (.98 - t * .9), sp = S * .30 * (1 - t * .75) * (.5 + .5 * Math.sin(3.14 * Math.min(1, t * 1.25 + .15))), x = S * .5 + R.r(-1, 1) * sp, a = (x - S * .5) / S * 1.5 + R.r(-.35, .35); leaf(c, x, y, a, R.r(16, 34), R.r(3, 6), hsl(R.r(92, 122), R.r(22, 36), R.r(13, 34) + t * 5)); }
  },
  (c, R) => { // 橄榄：灰绿细叶
    for (let k = 0; k < 9; k++) { let x = S * .5, y = S * .92, a = R.r(-1.1, 1.1); for (let i = 0; i < 15; i++) { x += Math.sin(a) * 13; y -= Math.cos(a) * 13; a += R.r(-.2, .2); const l = R.r(24, 46); for (const s of [-1, 1]) if (R() < .92) leaf(c, x, y, a + s * R.r(.45, 1.1), R.r(19, 31), R.r(3.6, 6.2), hsl(R.r(76, 104), R.r(12, 26), l), hsl(80, 16, l + 14, .5)); } }
  },
  (c, R) => { // 阔叶团
    for (let i = 0; i < 190; i++) { const a = R.r(0, 6.283), d = Math.sqrt(R()) * S * .40, x = S * .5 + Math.cos(a) * d, y = S * .5 + Math.sin(a) * d, l = R.r(17, 38) + (1 - y / S) * 9; leaf(c, x, y + 10, R.r(0, 6.283), R.r(18, 33), R.r(7, 12), hsl(R.r(64, 98), R.r(26, 42), l - 2), hsl(72, 32, l + 11, .45)); }
  },
  (c, R) => { // 常春藤：自上而下的垂帘
    for (let k = 0; k < 5; k++) { const x0 = S * (k + .5) / 5 + R.r(-10, 10); for (let y = -8; y < S + 8; y += 6.2) { const x = x0 + 13 * Math.sin((y / S * 2 + k * .37) * 6.283), s = R.sgn(), l = R.r(18, 44), a = s * R.r(1.0, 2.6), h = R.r(70, 104), sz = R.r(15, 30), w = sz * R.r(.36, .48); for (const o of [-S, 0, S]) for (const q of [-S, 0, S]) if (Math.abs(x + q - S / 2) < S && Math.abs(y + o - S / 2) < S) leaf(c, x + q, y + o, a, sz, w, hsl(h, R.r(26, 42), l), hsl(78, 28, l + 13, .45)); } }
  },
  (c, R) => { // 花丛
    for (let i = 0; i < 90; i++) { const a = R.r(0, 6.283), d = Math.sqrt(R()) * S * .40; leaf(c, S * .5 + Math.cos(a) * d, S * .52 + Math.sin(a) * d, R.r(0, 6.283), R.r(16, 28), R.r(5, 9), hsl(R.r(88, 118), R.r(30, 44), R.r(18, 34))); }
    for (let i = 0; i < 74; i++) { const a = R.r(0, 6.283), d = Math.sqrt(R()) * S * .41, x = S * .5 + Math.cos(a) * d, y = S * .5 + Math.sin(a) * d, r = R.r(6, 11.5); for (let j = 0; j < 5; j++) { const b = j * 1.2566 + a; c.fillStyle = hsl(0, 0, R.r(82, 100)); c.beginPath(); c.ellipse(x + Math.cos(b) * r * .6, y + Math.sin(b) * r * .6, r * .62, r * .42, b, 0, 6.3); c.fill(); } c.fillStyle = hsl(46, 85, 62); c.beginPath(); c.arc(x, y, r * .28, 0, 6.3); c.fill(); }
  },
  (c, R) => { // 葡萄叶与果串
    for (let i = 0; i < 60; i++) { const x = R.r(20, S - 20), y = S * R.r(.10, .66), r = R.r(13, 23), h = R.r(74, 104), l = R.r(20, 42); for (let j = -2; j <= 2; j++) leaf(c, x, y + r * .4, j * .72 + R.r(-.1, .1), r * (1.25 - Math.abs(j) * .17), r * .46, hsl(h, R.r(38, 54), l), hsl(h, 40, l + 13, .4)); }
    for (let k = 0; k < 5; k++) { const x = R.r(36, S - 36), y = S * R.r(.50, .62); for (let j = 0; j < 26; j++) { const t = j / 26, w = 13 * (1 - t); c.fillStyle = hsl(R.r(262, 292), R.r(30, 44), R.r(17, 32)); c.beginPath(); c.arc(x + R.r(-w, w), y + t * 58, 5.4, 0, 6.3); c.fill(); } }
  },
  (c, R) => { // 草
    for (let i = 0; i < 80; i++) { const x = R.r(S * .1, S * .9), h = S * R.r(.35, .95), b = R.r(-.35, .35) * h, w = R.r(2.4, 5); c.fillStyle = hsl(R.r(64, 100), R.r(28, 46), R.r(20, 44)); c.beginPath(); c.moveTo(x - w, S); c.quadraticCurveTo(x - w * .5 + b * .3, S - h * .6, x + b, S - h); c.quadraticCurveTo(x + w * .8 + b * .3, S - h * .6, x + w, S); c.fill(); }
  },
  (c) => { // 绳网
    c.lineWidth = 9; c.lineCap = 'round'; for (const [w, col] of [[11, hsl(32, 24, 22)], [6, hsl(36, 30, 46)]]) { c.lineWidth = w; c.strokeStyle = col; for (let i = -1; i < 3; i++) { c.beginPath(); c.moveTo(i * S / 2 - S / 2, -S / 2 + 0); c.lineTo(i * S / 2 + S, S); c.stroke(); c.beginPath(); c.moveTo(i * S / 2 + S, 0); c.lineTo(i * S / 2, S); c.stroke(); c.beginPath(); c.moveTo(i * S / 2, 0); c.lineTo(i * S / 2 + S, S); c.stroke(); } }
  }
];
export function buildFoliage() {
  const n = DRAW.length, data = new Uint8Array(S * S * 4 * n), cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d', { willReadFrequently: true });
  DRAW.forEach((f, k) => {
    c.clearRect(0, 0, S, S); f(c, rng(k + 71)); const d = c.getImageData(0, 0, S, S).data, o = k * S * S * 4; let r = 0, g = 0, b = 0, m = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { r += d[i]; g += d[i + 1]; b += d[i + 2]; m++; } r /= m; g /= m; b /= m;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, j = o + ((S - 1 - y) * S + x) * 4, a = d[i + 3] / 255; data[j] = d[i] * a + r * (1 - a); data[j + 1] = d[i + 1] * a + g * (1 - a); data[j + 2] = d[i + 2] * a + b * (1 - a); data[j + 3] = d[i + 3]; }
  });
  const t = new THREE.DataArrayTexture(data, S, S, n); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
