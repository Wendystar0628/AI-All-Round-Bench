/* 生成随项目交付的壁纸（自制的风景图）：node tools/gen_wallpapers.js
 * 用纯软件渲染绘制天空、太阳、远山、湖面与树木，并编码为 PNG。 */
'use strict';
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
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
function hash(n) { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }
function noise(x) { const i = Math.floor(x), f = x - i; const u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; }
function fbm(x) { return noise(x) * 0.5 + noise(x * 2.1) * 0.25 + noise(x * 4.3) * 0.125 + noise(x * 8.7) * 0.0625; }

function render(p) {
  const buf = Buffer.alloc(W * H * 4);
  const sky = p.sky, sun = p.sun;
  const sunX = p.sunX * W, sunY = p.sunY * H;
  for (let y = 0; y < H; y++) {
    const ty = y / H;
    for (let x = 0; x < W; x++) {
      // 天空渐变
      let c = mix(sky[0], sky[1], Math.min(1, ty * 1.6));
      if (ty > 0.35) c = mix(c, sky[2], (ty - 0.35) / 0.65);
      // 太阳光晕
      const dx = (x - sunX) / H, dy = (y - sunY) / H;
      const d = Math.sqrt(dx * dx + dy * dy);
      const glow = Math.exp(-d * 5.5);
      c = mix(c, sun, Math.min(1, glow * 1.15));
      // 云
      const cl = fbm(x / 300 + y / 70 + 3.1) * 0.65 + fbm((x - y * 0.8) / 150 + 9.7) * 0.35;
      const cloud = Math.max(0, cl - 0.5) * 2.8 * Math.max(0, 1 - ty * 1.5);
      c = mix(c, p.cloud, Math.min(0.75, cloud));
      if (d < 0.045) c = [255, 250, 235];
      // 远山三层
      for (let L = 0; L < 3; L++) {
        const base = H * (0.52 + L * 0.1);
        const amp = H * (0.2 - L * 0.05);
        const hgt = base - Math.abs(fbm(x / (520 - L * 120) + L * 7.3) - 0.35) * amp * 2.2;
        if (y > hgt) {
          const shade = 0.25 + L * 0.2;
          const mc = mix(p.mount[L], [10, 8, 20], shade * 0.55);
          const fog = Math.min(1, (y - hgt) / (H * 0.35));
          c = mix(mc, c, Math.max(0, 0.35 - fog * 0.4) * (2 - L));
        }
      }
      // 湖面
      const water = H * 0.78;
      if (y > water) {
        const wy = (y - water) / (H - water);
        let wc = mix(p.water[0], p.water[1], wy);
        const ripple = Math.sin((y - water) * 0.35 + Math.sin(x * 0.013) * 4) * 0.5 + 0.5;
        const sx = Math.exp(-Math.pow((x - sunX) / (W * 0.16), 2));
        wc = mix(wc, sun, sx * (0.55 - wy * 0.4) * (0.55 + ripple * 0.45));
        c = wc;
      }
      // 前景树木剪影
      const treeBase = H * 0.96;
      const tx = x / 34;
      const ti = Math.floor(tx), tf = tx - ti;
      const th = (0.35 + hash(ti * 3.7 + 1) * 0.65) * H * 0.2;
      const prof = Math.max(0, 1 - Math.abs(tf - 0.5) * 2.1) * (0.75 + 0.25 * Math.sin(tf * 40 + ti));
      if (y > treeBase - th * prof) c = p.tree;
      if (y > treeBase - H * 0.03) c = p.tree;
      const i = (y * W + x) * 4;
      buf[i] = Math.max(0, Math.min(255, c[0]));
      buf[i + 1] = Math.max(0, Math.min(255, c[1]));
      buf[i + 2] = Math.max(0, Math.min(255, c[2]));
      buf[i + 3] = 255;
    }
  }
  return buf;
}

const themes = {
  dawn: { sky: [[38, 52, 96], [122, 108, 168], [242, 168, 108]], sun: [255, 214, 150], sunX: 0.68, sunY: 0.46, cloud: [255, 236, 220], mount: [[120, 110, 160], [86, 78, 128], [52, 46, 88]], water: [[92, 84, 132], [28, 26, 56]], tree: [18, 16, 34] },
  dusk: { sky: [[26, 16, 51], [92, 44, 122], [242, 179, 61]], sun: [255, 210, 63], sunX: 0.3, sunY: 0.5, cloud: [236, 200, 240], mount: [[124, 72, 160], [86, 46, 122], [52, 28, 82]], water: [[110, 62, 140], [26, 14, 46]], tree: [14, 8, 26] },
  teal: { sky: [[6, 32, 42], [22, 96, 104], [143, 214, 180]], sun: [220, 255, 236], sunX: 0.72, sunY: 0.42, cloud: [220, 246, 238], mount: [[42, 110, 112], [26, 82, 88], [14, 52, 60]], water: [[36, 110, 112], [6, 30, 38]], tree: [4, 18, 22] },
  night: { sky: [[6, 8, 24], [18, 26, 62], [44, 60, 110]], sun: [200, 214, 255], sunX: 0.24, sunY: 0.26, cloud: [90, 104, 160], mount: [[40, 48, 90], [26, 32, 66], [14, 18, 42]], water: [[30, 40, 80], [6, 8, 22]], tree: [4, 6, 16] }
};

const outDir = path.join(__dirname, '../assets/wallpapers');
fs.mkdirSync(outDir, { recursive: true });
for (const name of Object.keys(themes)) {
  const buf = render(themes[name]);
  fs.writeFileSync(path.join(outDir, name + '.png'), encodePNG(W, H, buf));
  console.log('生成', name + '.png');
}
