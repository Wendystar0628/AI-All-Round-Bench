// 运行时绘制的贴图：四通道笔触噪声、星座投影图、以及画作/招牌/书页用的图集
import * as THREE from '../../vendor/three.module.js';
import { Rng, lerp, clamp, TAU } from './util.js';

function periodic(seed, per) {
  const r = new Rng(seed), g = new Float32Array(per * per).map(() => r.f());
  const s = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    x *= per; y *= per; const X = Math.floor(x), Y = Math.floor(y), fx = s(x - X), fy = s(y - Y), h = (i, j) => g[((Y + j) % per) * per + ((X + i) % per)];
    return lerp(lerp(h(0, 0), h(1, 0), fx), lerp(h(0, 1), h(1, 1), fx), fy);
  };
}
function equalize(a) {
  let mn = 1e9, mx = -1e9; for (const v of a) { if (v < mn) mn = v; if (v > mx) mx = v; }
  const B = 2048, H = new Float64Array(B), k = (B - 1) / (mx - mn || 1);
  for (const v of a) H[((v - mn) * k) | 0]++;
  let c = 0; for (let i = 0; i < B; i++) { const h = H[i]; H[i] = (c + h * 0.5) / a.length; c += h; }
  return a.map((v) => H[((v - mn) * k) | 0]);
}
// R 大块斑驳  G 笔触  B 纸面细粒  A 细胞距离（卵石、水纹）
export function brushTexture(S = 512) {
  const oct = [3, 6, 12, 24, 48].map((p, i) => periodic(100 + i, p)), fine = [96, 180].map((p, i) => periodic(200 + i, p));
  const R = new Float32Array(S * S), G = new Float32Array(S * S), B = new Float32Array(S * S), A = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x; let s = 0, a = 1;
    for (const o of oct) { s += o(u, v) * a; a *= 0.52; }
    R[i] = s; B[i] = fine[0](u, v) * 0.6 + fine[1](u, v) * 0.7;
  }
  // 笔触：一笔笔带鬃毛纹的长条，跨边环绕
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#808080'; g.fillRect(0, 0, S, S); const r = new Rng(5);
  for (let k = 0; k < 760; k++) {
    const x = r.r(S), y = r.r(S), L = r.r(50, 190), W = r.r(5, 24), a = r.s(0.22), t = r.r(40, 215), n = Math.round(W / 1.3);
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      if (x + ox < -L || x + ox > S + L || y + oy < -L || y + oy > S + L) continue;
      g.save(); g.translate(x + ox, y + oy); g.rotate(a);
      const q = new Rng(k * 7 + 3);
      for (let i = 0; i < n; i++) {
        const w = t + q.s(26), yy = (i / n - 0.5) * W, x0 = -L / 2 + q.r(16), x1 = L / 2 - q.r(30);
        g.strokeStyle = `rgba(${w},${w},${w},${q.r(0.16, 0.5)})`; g.lineWidth = 1.7; g.beginPath(); g.moveTo(x0, yy); g.quadraticCurveTo(0, yy + q.s(1.6), x1, yy); g.stroke();
      }
      g.restore();
    }
  }
  const d = g.getImageData(0, 0, S, S).data; for (let i = 0; i < S * S; i++) G[i] = d[i * 4] + r.f() * 0.5;
  // 细胞
  const N = 16, P = [], q = new Rng(9); for (let i = 0; i < N * N; i++) P.push([q.f(), q.f()]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x / S) * N, v = (y / S) * N, X = Math.floor(u), Y = Math.floor(v); let m = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const p = P[((Y + j + N) % N) * N + ((X + i + N) % N)], e = Math.hypot(X + i + p[0] - u, Y + j + p[1] - v); if (e < m) m = e; }
    A[y * S + x] = clamp(m);
  }
  const eR = equalize(R), eG = equalize(G), eB = equalize(B), out = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) { out[i * 4] = eR[i] * 255; out[i * 4 + 1] = eG[i] * 255; out[i * 4 + 2] = eB[i] * 255; out[i * 4 + 3] = A[i] * 255; }
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}
// 观星球投在墙上和天花板上的星座（等距柱状投影）。R 星点 G 连线 B 冷暖
export function starTexture(W = 2048) {
  const H = W / 2, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter'; const r = new Rng(77);
  const at = (d) => [(Math.atan2(d[2], d[0]) / TAU + 0.5) * W, (Math.acos(clamp(d[1], -1, 1)) / Math.PI) * H];
  const nrm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const dot = (d, s, warm, a) => {
    const [x, y] = at(d), sx = 1 / Math.max(0.12, Math.sin((y / H) * Math.PI));
    for (const o of [-W, 0, W]) { g.save(); g.translate(x + o, y); g.scale(sx, 1); const k = g.createRadialGradient(0, 0, 0, 0, 0, s); const b = warm ? 255 : 0; k.addColorStop(0, `rgba(255,0,${b},${a})`); k.addColorStop(0.55, `rgba(255,0,${b},${a})`); k.addColorStop(1, `rgba(255,0,${b},0)`); g.fillStyle = k; g.beginPath(); g.arc(0, 0, s, 0, TAU); g.fill(); g.restore(); }
  };
  for (let i = 0; i < 620; i++) dot(nrm([r.g(), r.g(), r.g()]), r.r(1.6, 4.2), r.chance(0.35), r.r(0.35, 0.9));
  for (let i = 0; i < 26; i++) {
    let p = nrm([r.g(), r.g(), r.g()]); const n = r.int(4, 7); let dir = nrm([r.s(), r.s(), r.s()]);
    for (let k = 0; k < n; k++) {
      dot(p, r.r(6, 9.5), i % 3 === 0, 1);
      dir = nrm(dir.map((x) => x + r.s(0.7))); const q = nrm(p.map((x, j) => x + dir[j] * r.r(0.16, 0.30)));
      if (k < n - 1) { g.strokeStyle = `rgba(0,150,${i % 3 === 0 ? 255 : 0},0.8)`; g.lineWidth = 2.2; g.beginPath(); let pv = null; for (let s = 0; s <= 12; s++) { const m = nrm(p.map((x, j) => lerp(x, q[j], s / 12))), a = at(m); if (pv && Math.abs(a[0] - pv[0]) < W / 3) { g.moveTo(...pv); g.lineTo(...a); } pv = a; } g.stroke(); }
      p = q;
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t;
}

// 图集：登记若干张小画，统一排版到一张大图
export class Atlas {
  constructor(size = 4096) {
    this.S = size; this.items = new Map(); this.x = 4; this.y = 4; this.rh = 0;
    this.c = document.createElement('canvas'); this.c.width = this.c.height = size; this.g = this.c.getContext('2d');
    this.g.fillStyle = '#fff'; this.g.fillRect(0, 0, size, size);
  }
  add(name, w, h, draw) {
    if (this.x + w + 4 > this.S) { this.x = 4; this.y += this.rh + 8; this.rh = 0; }
    if (this.y + h + 4 > this.S) throw new Error('图集放不下 ' + name);
    const { x, y } = this, g = this.g;
    g.save(); g.beginPath(); g.rect(x - 3, y - 3, w + 6, h + 6); g.clip(); g.translate(x, y); draw(g, w, h); g.restore();
    const S = this.S, rect = [(x + 0.5) / S, 1 - (y + h - 0.5) / S, (x + w - 0.5) / S, 1 - (y + 0.5) / S];
    this.items.set(name, rect); this.x += w + 8; this.rh = Math.max(this.rh, h);
    return rect;
  }
  get(n) { const r = this.items.get(n); if (!r) throw new Error('图集缺少 ' + n); return r; }
  texture() {
    const t = new THREE.CanvasTexture(this.c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 16; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; return t;
  }
}
