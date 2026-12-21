// 程序化贴图（全部由画布绘制，无外部素材）
import * as THREE from 'three';
import { ctex } from './toon.js';
import { RNG, TAU, clamp, lerp, smooth, hash2 } from './util.js';
import { PUDDLES, B, BOLLARDS, LAMPS, SLIP, STEPS, PLAT } from '../world/layout.js';

// 周期性值噪声（可平铺）
function pnoise(x, y, px, py, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const h = (a, b) => hash2(((a % px) + px) % px + seed * 17.3, ((b % py) + py) % py + seed * 9.1);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function pfbm(x, y, period, oct = 4, seed = 0) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * pnoise(x * f, y * f, period * f, period * f, seed + i); n += a; a *= 0.5; f *= 2; }
  return s / n;
}
function speckle(g, w, h, n, rng, colors, rmin, rmax, alpha = 1) {
  for (let i = 0; i < n; i++) {
    g.globalAlpha = alpha * (0.4 + 0.6 * rng.next());
    g.fillStyle = colors[Math.floor(rng.next() * colors.length)];
    const r = rng.range(rmin, rmax);
    g.beginPath(); g.arc(rng.next() * w, rng.next() * h, r, 0, TAU); g.fill();
  }
  g.globalAlpha = 1;
}
function blotch(g, w, h, n, rng, color, rmin, rmax, alpha, wrap = true) {
  for (let i = 0; i < n; i++) {
    const x = rng.next() * w, y = rng.next() * h, r = rng.range(rmin, rmax);
    const sx = rng.range(0.6, 1.4);
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      const cx = x + ox * w, cy = y + oy * h;
      if (!wrap && (cx < -r * 2 || cx > w + r * 2 || cy < -r * 2 || cy > h + r * 2)) continue;
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r * sx);
      gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = alpha;
      g.fillStyle = gr;
      g.beginPath(); g.ellipse(cx, cy, r * sx, r, 0, 0, TAU); g.fill();
    }
  }
  g.globalAlpha = 1;
}

/** 湿润灰白水泥细节（平铺） */
export function concreteDetail() {
  return ctex(512, 512, (g, w, h) => {
    const rng = new RNG(11);
    g.fillStyle = '#c6cbc8'; g.fillRect(0, 0, w, h);
    const img = g.getImageData(0, 0, w, h), d = img.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const n = pfbm(x / 64, y / 64, 8, 4, 3) - 0.5, n2 = pfbm(x / 9, y / 9, 56, 2, 5) - 0.5;
      const k = 1 + n * 0.10 + n2 * 0.07;
      const i = (y * w + x) * 4;
      d[i] = clamp(d[i] * k, 0, 255); d[i + 1] = clamp(d[i + 1] * k, 0, 255); d[i + 2] = clamp(d[i + 2] * (k + 0.004), 0, 255);
    }
    g.putImageData(img, 0, 0);
    blotch(g, w, h, 26, rng, 'rgba(150,162,165)', 30, 90, 0.10);
    blotch(g, w, h, 18, rng, 'rgba(250,252,250)', 24, 70, 0.14);
    speckle(g, w, h, 2600, rng, ['#aab2b2', '#eef1ee', '#bfc6c5', '#9aa3a4'], 0.5, 1.5, 0.55);
    speckle(g, w, h, 260, rng, ['#8b9596'], 1.2, 2.6, 0.5);   // 小气孔
    g.strokeStyle = 'rgba(120,132,134,0.45)'; g.lineWidth = 1;
    for (let i = 0; i < 7; i++) {   // 细裂纹
      let x = rng.next() * w, y = rng.next() * h; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 9; k++) { x += rng.range(-16, 16); y += rng.range(6, 20); g.lineTo(x, y); }
      g.stroke();
    }
  }, { wrap: true, aniso: 16 });
}

/** 全底座污渍图（RGB 乘色）与湿润图（灰度） */
export function quayStain() {
  const S = 2048, px = (x) => (x + B) / (2 * B) * S;
  const scale = S / 1024;
  // 低频噪声底图 512
  const low = document.createElement('canvas'); low.width = low.height = 512;
  {
    const g = low.getContext('2d'), img = g.createImageData(512, 512), d = img.data;
    for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
      const n = pfbm(x / 48, y / 48, 512 / 48, 4, 1);
      const m = pfbm(x / 14, y / 14, 512 / 14, 3, 7);
      const i = (y * 512 + x) * 4;
      const v = clamp(232 + (n - 0.5) * 46 + (m - 0.5) * 22, 0, 255);
      d[i] = v; d[i + 1] = v; d[i + 2] = v + 3; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }
  const wetLow = document.createElement('canvas'); wetLow.width = wetLow.height = 512;
  {
    const g = wetLow.getContext('2d'), img = g.createImageData(512, 512), d = img.data;
    for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
      const n = pfbm(x / 40, y / 40, 512 / 40, 4, 21);
      const v = clamp(smooth(0.50, 0.66, n) * 150, 0, 255);
      const i = (y * 512 + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }
  const stain = ctex(S, S, (g) => {
    const rng = new RNG(5);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(low, 0, 0, S, S);
    // 伸缩缝
    g.strokeStyle = 'rgba(120,134,138,0.75)'; g.lineWidth = 2.2 * scale / 2;
    for (let u = -15; u <= 15; u += 5) {
      g.beginPath(); g.moveTo(px(u), 0); g.lineTo(px(u), S); g.stroke();
      g.beginPath(); g.moveTo(0, px(u)); g.lineTo(S, px(u)); g.stroke();
    }
    // 水洼周围的深色湿痕
    for (const p of PUDDLES) {
      g.save(); g.translate(px(p.x), px(p.z)); g.rotate(p.rot);
      for (let k = 0; k < 3; k++) {
        g.globalAlpha = 0.20 - k * 0.05; g.fillStyle = '#8fa3a8';
        g.beginPath(); g.ellipse(0, 0, (p.rx + 0.25 + k * 0.35) * scale, (p.rz + 0.25 + k * 0.35) * scale, 0, 0, TAU); g.fill();
      }
      g.restore();
    }
    g.globalAlpha = 1;
    // 轮胎印
    g.strokeStyle = 'rgba(128,140,144,0.28)'; g.lineWidth = 5;
    const track = (pts) => { for (const off of [-0.32, 0.32]) { g.beginPath(); pts.forEach(([x, z], i) => { const X = px(x + off), Y = px(z + off * 0.3); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.stroke(); } };
    track([[-15, 13.5], [-12, 13.8], [-6, 13.2], [0, 12.6], [5, 12.9], [9.5, 13.6]]);
    track([[-14, 16.2], [-8, 16.6], [-2, 15.9], [4, 16.4], [10, 16.0], [16, 16.5]]);
    // 锈水痕（系船柱、灯柱根部）
    for (const b of BOLLARDS) {
      const gr = g.createRadialGradient(px(b.x), px(b.z), 2, px(b.x), px(b.z), 26);
      gr.addColorStop(0, 'rgba(168,120,84,0.5)'); gr.addColorStop(1, 'rgba(168,120,84,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(px(b.x), px(b.z), 26, 0, TAU); g.fill();
    }
    for (const l of LAMPS) {
      const gr = g.createRadialGradient(px(l.x), px(l.z), 2, px(l.x), px(l.z), 20);
      gr.addColorStop(0, 'rgba(140,150,150,0.45)'); gr.addColorStop(1, 'rgba(140,150,150,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(px(l.x), px(l.z), 20, 0, TAU); g.fill();
    }
    // 岸边盐渍白边
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 10;
    g.beginPath(); g.moveTo(px(-20), px(8.55)); g.lineTo(px(SLIP.x0), px(8.55)); g.moveTo(px(SLIP.x1), px(8.55)); g.lineTo(px(PLAT.x0), px(8.55)); g.stroke();
    g.beginPath(); g.moveTo(px(9.55), px(PLAT.z0)); g.lineTo(px(9.55), px(-11)); g.stroke();
    // 零散污点
    speckle(g, S, S, 500, rng, ['#9aa6a8', '#e8ece8'], 1, 3.5, 0.4);
    blotch(g, S, S, 30, rng, 'rgba(150,165,168)', 20, 60, 0.12, false);
  }, { aniso: 16 });
  const wet = ctex(S, S, (g) => {
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(wetLow, 0, 0, S, S);
    g.fillStyle = '#ffffff';
    for (const p of PUDDLES) {
      g.save(); g.translate(px(p.x), px(p.z)); g.rotate(p.rot);
      for (let k = 0; k < 3; k++) { g.globalAlpha = 0.45 - k * 0.13; g.beginPath(); g.ellipse(0, 0, (p.rx + 0.3 + k * 0.5) * scale, (p.rz + 0.3 + k * 0.5) * scale, 0, 0, TAU); g.fill(); }
      g.restore();
    }
    g.globalAlpha = 1;
  }, { srgb: false, aniso: 8 });
  return { stain, wet };
}

/** 码头岸壁：混凝土块 + 潮位线（v: 顶 y=0.1 → 底 y=-5.5） */
export function quayWallTex() {
  const W = 1024, H = 1024, yTop = 0.1, yBot = -5.5;
  const py = (y) => (1 - (y - yBot) / (yTop - yBot)) * H;
  return ctex(W, H, (g) => {
    const rng = new RNG(23);
    // 竖向底色
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#d3d7d2'); gr.addColorStop(py(-0.35) / H, '#cdd2cd'); gr.addColorStop(py(-0.72) / H, '#b9c2bd');
    gr.addColorStop(py(-0.95) / H, '#8e9c98'); gr.addColorStop(py(-1.12) / H, '#6f8f88'); gr.addColorStop(py(-1.7) / H, '#5b8a84');
    gr.addColorStop(py(-3.2) / H, '#4f7f7c'); gr.addColorStop(1, '#44706f');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // 砌块
    const ch = 0.55, bl = 1.25, sx = W / 8, sy = H / (yTop - yBot);
    for (let r = 0; yTop - r * ch > yBot; r++) {
      const y1 = yTop - r * ch, y0 = y1 - ch, off = (r % 2) * bl * 0.5;
      for (let c = -1; c < 8 / bl + 1; c++) {
        const x0 = (c * bl + off) * sx, x1 = x0 + bl * sx;
        const k = rng.range(-0.055, 0.055);
        g.fillStyle = k > 0 ? `rgba(255,255,255,${k})` : `rgba(40,60,64,${-k})`;
        g.fillRect(x0, py(y1), x1 - x0, py(y0) - py(y1));
      }
      g.fillStyle = 'rgba(52,74,78,0.55)'; g.fillRect(0, py(y1) - 1.5, W, 3);
      g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(0, py(y1) + 2, W, 1.5);
      for (let c = -1; c < 8 / bl + 1; c++) { const x = (c * bl + off) * sx; g.fillStyle = 'rgba(52,74,78,0.5)'; g.fillRect(x - 1.5, py(y1), 3, py(y0) - py(y1)); }
    }
    // 潮位线：深浅不一的浸水带与盐线
    for (let i = 0; i < 5; i++) {
      const y = -0.42 - i * 0.16 + rng.range(-0.03, 0.03);
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.30)' : 'rgba(70,96,96,0.22)';
      g.beginPath(); g.moveTo(0, py(y));
      for (let x = 0; x <= W; x += 16) g.lineTo(x, py(y + Math.sin(x * 0.02 + i * 2) * 0.035 + (pnoise(x / 40, i, 26, 9, 3) - 0.5) * 0.06));
      g.lineTo(W, py(y - 0.06)); g.lineTo(0, py(y - 0.06)); g.closePath(); g.fill();
    }
    // 竖向流痕
    for (let i = 0; i < 70; i++) {
      const x = rng.next() * W, y0 = rng.next() * py(-0.3), len = rng.range(40, 260), w = rng.range(2, 9);
      const s = g.createLinearGradient(0, y0, 0, y0 + len);
      const col = rng.chance(0.3) ? '150,112,80' : '84,104,104';
      s.addColorStop(0, `rgba(${col},${rng.range(0.12, 0.3)})`); s.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = s; g.fillRect(x, y0, w, len);
    }
    // 藤壶/牡蛎斑点
    speckle(g, W, H, 900, rng, ['#e9ece4', '#c9cfc6', '#8f9a94'], 1, 3, 0.8);
    g.save(); g.beginPath(); g.rect(0, py(-0.85), W, py(-2.4) - py(-0.85)); g.clip();
    speckle(g, W, H, 2200, rng, ['#eef0e6', '#d5dad0', '#a7b0a8', '#6f7c78'], 1.2, 4.2, 0.9);
    g.restore();
    blotch(g, W, H, 40, rng, 'rgba(60,110,96)', 30, 90, 0.16);
  }, { wrap: true, aniso: 16 });
}

/** 底座外侧壁：码头剖面（混凝土面板 / 抛石 / 夯土 / 基岩） */
export function sectionTex() {
  const W = 1024, H = 1024, sy = H / 8;
  return ctex(W, H, (g) => {
    const rng = new RNG(31);
    const y = (u) => u * sy; // u: 距顶面的深度
    g.fillStyle = '#cfcac0'; g.fillRect(0, 0, W, H);
    // 夯土
    const gr = g.createLinearGradient(0, y(2.0), 0, y(5.2));
    gr.addColorStop(0, '#c9bca6'); gr.addColorStop(1, '#b3a48e');
    g.fillStyle = gr; g.fillRect(0, y(2.0), W, y(5.2) - y(2.0));
    // 基岩
    const gb = g.createLinearGradient(0, y(5.0), 0, H);
    gb.addColorStop(0, '#8d9aa0'); gb.addColorStop(1, '#6f8088');
    g.fillStyle = gb; g.fillRect(0, y(5.0), W, H - y(5.0));
    // 抛石层
    g.fillStyle = '#bdb8ae'; g.fillRect(0, y(0.62), W, y(2.0) - y(0.62));
    for (let i = 0; i < 520; i++) {
      const x = rng.next() * W, yy = rng.range(y(0.66), y(1.98)), r = rng.range(5, 15);
      g.fillStyle = rng.pick(['#a9a59b', '#d8d4ca', '#b8b2a6', '#9c988f', '#c9c4b8']);
      g.beginPath(); g.ellipse(x, yy, r * rng.range(0.8, 1.3), r * rng.range(0.6, 0.9), rng.next() * 3, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(70,78,80,0.5)'; g.lineWidth = 1; g.stroke();
    }
    // 土中石块
    for (let i = 0; i < 150; i++) {
      const x = rng.next() * W, yy = rng.range(y(2.1), y(5.1)), r = rng.range(4, 13);
      g.fillStyle = rng.pick(['#a39a8a', '#d2c9b8', '#b0a694']);
      g.beginPath(); g.ellipse(x, yy, r * rng.range(0.8, 1.4), r * rng.range(0.5, 0.9), rng.next() * 3, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(90,80,66,0.45)'; g.lineWidth = 1; g.stroke();
    }
    // 基岩节理
    g.strokeStyle = 'rgba(52,66,74,0.55)'; g.lineWidth = 1.5;
    for (let i = 0; i < 26; i++) {
      let x = rng.next() * W, yy = rng.range(y(5.1), H); g.beginPath(); g.moveTo(x, yy);
      for (let k = 0; k < 6; k++) { x += rng.range(-30, 30); yy += rng.range(10, 40); g.lineTo(x, Math.min(yy, H)); }
      g.stroke();
    }
    // 混凝土面板
    g.fillStyle = '#d9dcd7'; g.fillRect(0, 0, W, y(0.62));
    speckle(g, W, y(0.62), 500, rng, ['#b9bfbd', '#eef0ec'], 0.6, 1.8, 0.6);
    g.fillStyle = 'rgba(60,78,82,0.7)'; g.fillRect(0, y(0.62) - 2, W, 4);
    g.fillStyle = 'rgba(60,78,82,0.35)'; g.fillRect(0, y(5.0) - 1.5, W, 3);
    for (let x = 0; x < W; x += W / 4) { g.fillStyle = 'rgba(60,78,82,0.5)'; g.fillRect(x - 1.5, 0, 3, y(0.62)); }
    // 钢筋头
    for (let x = W / 8; x < W; x += W / 4) { g.fillStyle = '#8a5a3c'; g.beginPath(); g.arc(x, y(0.31), 4, 0, TAU); g.fill(); }
  }, { wrap: true, aniso: 16 });
}

/** 海床沉积剖面 / 山坡土层剖面 */
export function soilTex(kind = 'sand') {
  const W = 1024, H = 512;
  return ctex(W, H, (g) => {
    const rng = new RNG(kind === 'sand' ? 41 : 47);
    if (kind === 'sand') {
      const gr = g.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, '#cdbf9c'); gr.addColorStop(0.35, '#b5a888'); gr.addColorStop(0.7, '#8f9a92'); gr.addColorStop(1, '#6f8088');
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      speckle(g, W, H, 1500, rng, ['#e2d8ba', '#9c917a', '#f0e8d2'], 0.8, 2.4, 0.7);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = `rgba(90,96,90,${0.10 + i * 0.03})`;
        g.beginPath(); g.moveTo(0, H * (0.25 + i * 0.14));
        for (let x = 0; x <= W; x += 16) g.lineTo(x, H * (0.25 + i * 0.14) + Math.sin(x * 0.012 + i) * 9 + (pnoise(x / 50, i, 20, 9, 2) - 0.5) * 16);
        g.lineTo(W, H); g.lineTo(0, H); g.closePath(); g.fill();
      }
      for (let i = 0; i < 60; i++) {   // 贝壳
        g.fillStyle = rng.pick(['#f3eee0', '#e0d6c0', '#d9c9b0']); g.beginPath();
        g.ellipse(rng.next() * W, rng.range(0, H * 0.5), rng.range(3, 7), rng.range(2, 4), rng.next() * 3, 0, TAU); g.fill();
      }
    } else {
      const gr = g.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, '#8a7358'); gr.addColorStop(0.12, '#b89c78'); gr.addColorStop(0.55, '#a48a6c'); gr.addColorStop(1, '#7f8a8c');
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.fillStyle = '#6f8f5a'; g.fillRect(0, 0, W, 14);
      for (let i = 0; i < 160; i++) {
        const x = rng.next() * W, yy = rng.range(24, H), r = rng.range(5, 20);
        g.fillStyle = rng.pick(['#93887a', '#c7bba6', '#857b6e', '#b0a590']);
        g.beginPath(); g.ellipse(x, yy, r * rng.range(0.8, 1.4), r * rng.range(0.5, 0.9), rng.next() * 3, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(60,52,44,0.5)'; g.lineWidth = 1; g.stroke();
      }
      speckle(g, W, H, 900, rng, ['#d8ccb6', '#7c7062'], 0.8, 2.2, 0.6);
    }
  }, { wrap: true, aniso: 16 });
}

/** 白色船漆（带锈迹与磨损） */
export function hullTex(tint = '#ffffff') {
  return ctex(1024, 512, (g, w, h) => {
    const rng = new RNG(53);
    g.fillStyle = tint; g.fillRect(0, 0, w, h);
    blotch(g, w, h, 30, rng, 'rgba(196,206,208)', 30, 110, 0.20, false);
    // 锈迹流痕
    for (let i = 0; i < 46; i++) {
      const x = rng.next() * w, y0 = rng.range(0, h * 0.55), len = rng.range(40, 230), ww = rng.range(3, 12);
      const s = g.createLinearGradient(0, y0, 0, y0 + len);
      s.addColorStop(0, `rgba(176,104,58,${rng.range(0.35, 0.75)})`); s.addColorStop(1, 'rgba(176,104,58,0)');
      g.fillStyle = s; g.fillRect(x, y0, ww, len);
      g.fillStyle = `rgba(150,84,46,${rng.range(0.5, 0.9)})`; g.beginPath(); g.ellipse(x + ww / 2, y0, ww * 0.9, ww * 0.6, 0, 0, TAU); g.fill();
    }
    for (let i = 0; i < 22; i++) {
      const x = rng.next() * w, y = rng.next() * h, r = rng.range(6, 26);
      g.fillStyle = `rgba(170,100,58,${rng.range(0.25, 0.55)})`;
      g.beginPath(); g.ellipse(x, y, r, r * rng.range(0.4, 0.8), rng.next() * 3, 0, TAU); g.fill();
    }
    speckle(g, w, h, 700, rng, ['#c9d2d4', '#e8d8c8', '#b98562'], 0.6, 2.0, 0.5);
    // 刮痕
    g.strokeStyle = 'rgba(150,165,170,0.5)'; g.lineWidth = 1.2;
    for (let i = 0; i < 30; i++) { const x = rng.next() * w, y = rng.next() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rng.range(20, 90), y + rng.range(-4, 4)); g.stroke(); }
  }, { wrap: true });
}

/** 木板 */
export function woodTex(base = '#b98a5e', dark = '#8a6240', n = 8) {
  return ctex(512, 512, (g, w, h) => {
    const rng = new RNG(61 + n);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const ph = h / n;
    for (let i = 0; i < n; i++) {
      g.fillStyle = rng.chance(0.5) ? 'rgba(255,255,255,0.10)' : 'rgba(60,40,20,0.10)';
      g.fillRect(0, i * ph, w, ph);
      g.strokeStyle = 'rgba(70,46,28,0.25)'; g.lineWidth = 1;
      for (let k = 0; k < 6; k++) { const y = i * ph + rng.next() * ph; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + k) * 2.5); g.stroke(); }
      g.fillStyle = dark; g.fillRect(0, i * ph - 1.5, w, 3);
      const off = rng.next() * w; g.fillRect(off, i * ph, 3, ph);
      g.fillStyle = 'rgba(50,34,22,0.7)';
      for (const x of [off + 10, off - 10]) { g.beginPath(); g.arc((x + w) % w, i * ph + ph / 2, 2.2, 0, TAU); g.fill(); }
    }
  }, { wrap: true });
}

/** 瓦片屋面（u 沿屋脊，v 沿坡向） */
export function tileTex(base = '#52627a', hi = '#73869c', dark = '#33404f') {
  return ctex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const cols = 8, rows = 8, cw = w / cols, rh = h / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = c * cw, y = r * rh;
      g.fillStyle = hi; g.fillRect(x + cw * 0.08, y, cw * 0.3, rh);
      g.fillStyle = dark; g.fillRect(x + cw * 0.62, y, cw * 0.2, rh);
      g.fillStyle = dark; g.fillRect(x, y + rh - 4, w, 4);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x + cw * 0.08, y + rh - 6, cw * 0.3, 2);
    }
  }, { wrap: true });
}

/** 波纹铁皮屋面 */
export function corrugatedTex(base = '#9fb6c2') {
  return ctex(512, 512, (g, w, h) => {
    const rng = new RNG(71);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
      g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(x, 0, 5, h);
      g.fillStyle = 'rgba(40,60,74,0.22)'; g.fillRect(x + 9, 0, 4, h);
    }
    for (let i = 0; i < 26; i++) {
      const x = rng.next() * w, y0 = rng.next() * h, len = rng.range(60, 260), ww = rng.range(4, 18);
      const s = g.createLinearGradient(0, y0, 0, y0 + len);
      s.addColorStop(0, `rgba(168,104,62,${rng.range(0.25, 0.55)})`); s.addColorStop(1, 'rgba(168,104,62,0)');
      g.fillStyle = s; g.fillRect(x, y0, ww, len);
    }
    g.fillStyle = 'rgba(40,60,74,0.35)'; g.fillRect(0, h - 6, w, 6); g.fillRect(0, h / 2 - 3, w, 4);
  }, { wrap: true });
}

/** 石垣（不规则石块） */
export function stoneTex() {
  return ctex(512, 512, (g, w, h) => {
    const rng = new RNG(83);
    g.fillStyle = '#7f8a86'; g.fillRect(0, 0, w, h);
    const rows = 6, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rng.next() * 40;
      while (x < w) {
        const bw = rng.range(44, 96);
        g.fillStyle = rng.pick(['#b9bdb2', '#a9aea4', '#c6c9bd', '#9da49b', '#b2b5a6']);
        const pad = 2.5;
        g.beginPath();
        g.moveTo(x + pad + rng.range(0, 6), r * rh + pad + rng.range(0, 4));
        g.lineTo(x + bw - pad - rng.range(0, 6), r * rh + pad + rng.range(0, 4));
        g.lineTo(x + bw - pad - rng.range(0, 6), (r + 1) * rh - pad - rng.range(0, 4));
        g.lineTo(x + pad + rng.range(0, 6), (r + 1) * rh - pad - rng.range(0, 4));
        g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(x + pad + 3, r * rh + pad + 2, bw - pad * 2 - 8, 4);
        x += bw;
      }
    }
    speckle(g, w, h, 500, rng, ['#8f968e', '#d5d8cc'], 0.6, 1.8, 0.5);
    blotch(g, w, h, 16, rng, 'rgba(86,128,96)', 30, 80, 0.18);
  }, { wrap: true });
}

/** 渔网（透明底 + 菱形网眼） */
export function netTex(color = '#3f7f86') {
  return ctex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = color; g.lineWidth = 3.2; g.lineCap = 'round';
    const n = 8, s = w / n;
    for (let i = -n; i <= n * 2; i++) {
      g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s + h, h); g.stroke();
      g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s - h, h); g.stroke();
    }
    g.fillStyle = color;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { g.beginPath(); g.arc(i * s, j * s, 3.4, 0, TAU); g.fill(); }
  }, { wrap: true, aniso: 4 });
}

/** 斜纹黄黑警示条（带磨损） */
export function hazardTex() {
  return ctex(512, 128, (g, w, h) => {
    const rng = new RNG(91);
    g.fillStyle = '#f2c230'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#23282b';
    for (let x = -h; x < w + h; x += 64) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 32, h); g.lineTo(x + 32 + h, 0); g.lineTo(x + h, 0); g.closePath(); g.fill(); }
    // 磨损：漆面剥落露出水泥（克制）
    for (let i = 0; i < 110; i++) {
      const x = rng.next() * w, y = rng.next() * h, r = rng.range(1, 4.5);
      g.fillStyle = rng.pick(['#c4c9c5', '#b3bab7', '#d2d6d2']);
      g.beginPath(); g.ellipse(x, y, r * rng.range(1, 2.4), r, rng.next() * 3, 0, TAU); g.fill();
    }
    blotch(g, w, h, 9, rng, 'rgba(170,178,174)', 10, 30, 0.35);
    g.fillStyle = 'rgba(110,120,118,0.3)'; g.fillRect(0, h - 8, w, 8);
  }, { wrap: true });
}

/** 通用：带文字的牌子 */
export function signTex(w, h, draw) { return ctex(w, h, draw, { aniso: 16 }); }

/** 柔和圆点（光晕 / 云雾） */
export function glowTex(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  return ctex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, inner); gr.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.55)')); gr.addColorStop(1, outer);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

/** 云影噪声（可平铺，R 通道） */
export function cloudNoiseTex() {
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const n = pfbm(x / 64, y / 64, 4, 5, 9);
    const i = (y * S + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = clamp(n * 255, 0, 255); data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
