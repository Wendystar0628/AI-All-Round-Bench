'use strict';
// 程序化生成根系统壁纸（自绘风景，随项目交付）。运行：node scripts/gen-wallpaper.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const W = 1920, H = 1080;

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function encodePNG(rgb) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) {
    raw[y * (W * 3 + 1)] = 0;
    rgb.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}
function lerp(a, b, t) { return a + (b - a) * t; }
function mix(c1, c2, t) { return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)]; }
function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function hash(x) { const s = Math.sin(x * 127.1) * 43758.5453; return s - Math.floor(s); }

function render(kind) {
  const buf = Buffer.alloc(W * H * 3);
  const cfg = {
    landscape: { top: [250, 170, 90], mid: [120, 90, 150], bot: [40, 45, 80], sun: [255, 230, 170], sunX: 0.62, sunY: 0.42, mtn: [[70, 60, 100], [45, 45, 78], [28, 30, 55]], stars: false },
    dusk: { top: [60, 40, 95], mid: [150, 70, 120], bot: [40, 25, 55], sun: [255, 160, 110], sunX: 0.4, sunY: 0.55, mtn: [[80, 45, 95], [55, 32, 70], [32, 22, 48]], stars: false },
    aurora: { top: [8, 12, 32], mid: [16, 24, 52], bot: [10, 14, 30], sun: [120, 255, 200], sunX: 0.5, sunY: 0.3, mtn: [[18, 26, 48], [12, 18, 36], [8, 12, 26]], stars: true }
  }[kind];
  const heights = [];
  for (let l = 0; l < 3; l++) {
    const arr = new Float32Array(W);
    const base = H * (0.55 + l * 0.13);
    const amp = 90 - l * 22;
    const f1 = 0.0016 + l * 0.0007, f2 = 0.006 + l * 0.002;
    for (let x = 0; x < W; x++) {
      arr[x] = base + Math.sin(x * f1 + l * 2.1) * amp + Math.sin(x * f2 + l * 5) * amp * 0.35 + Math.sin(x * 0.02 + l) * 6;
    }
    heights.push(arr);
  }
  for (let y = 0; y < H; y++) {
    const ty = y / H;
    let sky;
    if (ty < 0.5) sky = mix(cfg.top, cfg.mid, ty / 0.5);
    else sky = mix(cfg.mid, cfg.bot, (ty - 0.5) / 0.5);
    for (let x = 0; x < W; x++) {
      let c = sky.slice();
      // 太阳光晕
      const dx = (x / W - cfg.sunX), dy = (ty - cfg.sunY);
      const d = Math.sqrt(dx * dx + dy * dy * 1.4);
      if (!cfg.stars) {
        const glow = clamp01(1 - d / 0.5);
        c = mix(c, cfg.sun, glow * glow * 0.55);
        const disc = clamp01(1 - d / 0.045);
        c = mix(c, [255, 250, 235], disc * disc);
      }
      // 星空
      if (cfg.stars && ty < 0.6) {
        const gx = Math.floor(x / 3), gy = Math.floor(y / 3);
        const h = hash(gx * 311.7 + gy * 173.3);
        if (h > 0.9975) {
          const b = (h - 0.9975) / 0.0025;
          c = mix(c, [220, 235, 255], b * (1 - ty / 0.6));
        }
        // 极光带
        const band = Math.sin(x * 0.004 + y * 0.01) * 0.5 + 0.5;
        const aur = clamp01(1 - Math.abs(ty - (0.22 + Math.sin(x * 0.003) * 0.06)) / 0.12) * band;
        c = mix(c, [60, 220, 160], aur * 0.28);
        const aur2 = clamp01(1 - Math.abs(ty - (0.3 + Math.cos(x * 0.0025) * 0.05)) / 0.1) * (1 - band);
        c = mix(c, [120, 90, 220], aur2 * 0.2);
      }
      // 山体
      for (let l = 2; l >= 0; l--) {
        if (y >= heights[l][x]) {
          const depth = clamp01((y - heights[l][x]) / (H - heights[l][x] + 1));
          c = mix(cfg.mtn[l], mix(cfg.mtn[l], cfg.bot, 0.5), depth * 0.6);
          // 山脊高光
          if (y - heights[l][x] < 3 && !cfg.stars) c = mix(c, cfg.sun, 0.12 * (1 - l / 3));
          break;
        }
      }
      // 前景雾气
      if (ty > 0.8) {
        const fog = (ty - 0.8) / 0.2;
        c = mix(c, cfg.bot, fog * 0.4);
      }
      const i = (y * W + x) * 3;
      buf[i] = Math.round(clamp01(c[0] / 255) * 255);
      buf[i + 1] = Math.round(clamp01(c[1] / 255) * 255);
      buf[i + 2] = Math.round(clamp01(c[2] / 255) * 255);
    }
  }
  return buf;
}

const outDir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(outDir, { recursive: true });
for (const kind of ['landscape', 'dusk', 'aurora']) {
  const png = encodePNG(render(kind));
  const p = path.join(outDir, 'wallpaper-' + kind + '.png');
  fs.writeFileSync(p, png);
  console.log('written', p, png.length, 'bytes');
}
