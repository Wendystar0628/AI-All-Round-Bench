// 全部贴图都在运行时用 canvas 绘制
import * as THREE from 'three';
import { rng, clamp } from './util.js';
import { HALF, SLIPWAY, BOLLARDS, LAMPS } from '../config.js';

const MINCHO = '"Shippori Mincho B1 Medium","Source Han Serif CN","Noto Serif SC","MS PMincho",serif';
const GOTHIC = '"Zen Kaku Gothic New Medium","Yu Gothic","Noto Sans SC","Microsoft YaHei",sans-serif';
const HAND = '"LXGW WenKai GB","KaiTi","STKaiti",cursive';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function canvasTex(w, h, draw, o = {}) {
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  if (o.flipY === false) t.flipY = false;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function speckle(g, w, h, r, n, colors, size = [0.6, 2.2], alpha = [0.04, 0.14]) {
  for (let i = 0; i < n; i++) {
    g.globalAlpha = r.range(...alpha);
    g.fillStyle = r.pick(colors);
    const s = r.range(...size);
    g.fillRect(r() * w, r() * h, s, s);
  }
  g.globalAlpha = 1;
}

function blob(g, x, y, rad, r, jag = 0.35, sx = 1, sy = 1) {
  g.beginPath();
  const n = 18;
  const rads = [];
  for (let i = 0; i < n; i++) rads.push(rad * (1 - jag / 2 + r() * jag));
  const pt = (i) => {
    const a = (i / n) * Math.PI * 2;
    return [x + Math.cos(a) * rads[i % n] * sx, y + Math.sin(a) * rads[i % n] * sy];
  };
  let [px, py] = pt(0);
  let [qx, qy] = pt(1);
  g.moveTo((px + qx) / 2, (py + qy) / 2);
  for (let i = 1; i <= n; i++) {
    const [ax, ay] = pt(i), [bx, by] = pt(i + 1);
    g.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
  }
  g.fill();
}

// 世界坐标 → 地面贴图像素
const W2P = (size) => (x, z) => [((x + HALF) / (HALF * 2)) * size, ((z + HALF) / (HALF * 2)) * size];

export function groundTextures() {
  const S = 2048;
  const map = canvasTex(S, S, (g, w, h) => {
    const r = rng(11);
    const P = W2P(S);
    const m = S / (HALF * 2);
    g.fillStyle = '#d6d9d5';
    g.fillRect(0, 0, w, h);
    // 浇筑分块：色差 + 伸缩缝
    const cell = 3.6 * m;
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        g.fillStyle = r.pick(['#d9dcd8', '#d1d5d2', '#dcddd6', '#cfd4d3', '#d8d9d2']);
        g.fillRect(x, y, cell, cell);
      }
    }
    // 大面积水渍与晕染
    for (let i = 0; i < 260; i++) {
      g.globalAlpha = r.range(0.04, 0.12);
      g.fillStyle = r.pick(['#8f9c9c', '#a9b3ad', '#eef1ec', '#98a3a8', '#b7b4a4']);
      blob(g, r() * w, r() * h, r.range(0.3, 1.8) * m, r, 0.7, 1, r.range(0.5, 1));
    }
    g.globalAlpha = 1;
    speckle(g, w, h, r, 26000, ['#6f7a7c', '#e8ebe5', '#99a19d', '#55605f'], [1, 2.8], [0.12, 0.38]);
    // 修补过的水泥块
    for (const [x, z, sx, sz, col] of [[2.2, 11.4, 2.1, 1.3, '#b9c0bd'], [-5.6, 13.2, 1.6, 2.2, '#e6e5da'], [6.8, 8.9, 1.2, 1.0, '#bcc2bd'], [-8.9, 1.6, 1.4, 2.4, '#c2c8c6'], [-2.4, 16.2, 2.6, 0.9, '#c4c7bf']]) {
      g.globalAlpha = 0.6;
      g.fillStyle = col;
      g.beginPath();
      for (const [dx, dz] of [[-0.5, -0.5], [0, -0.53], [0.5, -0.48], [0.52, 0.5], [0, 0.47], [-0.49, 0.52]]) g.lineTo(...P(x + dx * sx, z + dz * sz));
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(110,120,120,0.35)';
      g.lineWidth = 2;
      g.stroke();
    }
    // 雨水浸深的潮斑与零星油渍
    for (let i = 0; i < 150; i++) {
      g.globalAlpha = r.range(0.05, 0.12);
      g.fillStyle = '#6f8388';
      blob(g, r() * w, r() * h, r.range(0.25, 1.1) * m, r, 0.9, 1, r.range(0.4, 0.8));
    }
    for (let i = 0; i < 70; i++) {
      g.globalAlpha = r.range(0.14, 0.28);
      g.fillStyle = r.pick(['#5d666a', '#6a6456', '#77634e']);
      blob(g, r() * w, r() * h, r.range(0.05, 0.2) * m, r, 0.8, 1, r.range(0.5, 1));
    }
    g.globalAlpha = 1;
    // 伸缩缝
    g.strokeStyle = '#8d9595';
    g.lineWidth = 2.6;
    for (let x = cell; x < w; x += cell) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = cell; y < h; y += cell) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 1.4;
    for (let x = cell; x < w; x += cell) { g.beginPath(); g.moveTo(x + 2.5, 0); g.lineTo(x + 2.5, h); g.stroke(); }
    for (let y = cell; y < h; y += cell) { g.beginPath(); g.moveTo(0, y + 2.5); g.lineTo(w, y + 2.5); g.stroke(); }
    // 裂纹
    g.strokeStyle = 'rgba(92,102,104,0.6)';
    for (let i = 0; i < 38; i++) {
      let x = r() * w, y = r() * h, a = r() * Math.PI * 2;
      g.lineWidth = r.range(0.8, 1.8);
      g.beginPath();
      g.moveTo(x, y);
      const n = r.int(5, 14);
      for (let k = 0; k < n; k++) {
        a += r.range(-0.7, 0.7);
        x += Math.cos(a) * r.range(6, 20);
        y += Math.sin(a) * r.range(6, 20);
        g.lineTo(x, y);
      }
      g.stroke();
    }
    // 码头边缘磨损与锈迹
    for (const [bx, bz] of BOLLARDS) {
      const [px, py] = P(bx, bz);
      g.fillStyle = 'rgba(150,100,62,0.16)';
      blob(g, px, py, 0.55 * m, r, 0.8);
      g.fillStyle = 'rgba(120,80,50,0.2)';
      blob(g, px, py, 0.3 * m, r, 0.6);
    }
    for (const L of LAMPS) {
      const [px, py] = P(L.x, L.z);
      g.fillStyle = 'rgba(100,110,110,0.2)';
      blob(g, px, py, 0.45 * m, r, 0.5);
    }
    // 车辙/拖拽痕
    g.strokeStyle = 'rgba(105,112,112,0.13)';
    g.lineWidth = 0.22 * m;
    g.lineCap = 'round';
    for (const off of [0, 1.15]) {
      g.beginPath();
      let p = P(-7.4 - off, -9);
      g.moveTo(...p);
      p = P(-7.6 - off, 3);
      g.quadraticCurveTo(...P(-6.8 - off, -3), ...p);
      g.quadraticCurveTo(...P(-7.8 - off, 6 + off), ...P(3, 6.6 + off));
      g.quadraticCurveTo(...P(6, 6.8 + off), ...P(7.5, 11.5 + off * 0.3));
      g.stroke();
    }
    // 褪色的地面标线与字
    g.save();
    g.translate(...P(-1.4, 6.4));
    g.fillStyle = 'rgba(245,245,238,0.55)';
    g.font = `bold ${0.62 * m}px ${GOTHIC}`;
    g.textAlign = 'center';
    g.fillText('足元注意', 0, 0);
    g.restore();
    g.strokeStyle = 'rgba(236,196,62,0.55)';
    g.lineWidth = 0.09 * m;
    g.setLineDash([0.55 * m, 0.3 * m]);
    g.beginPath();
    g.moveTo(...P(-6.6, -9.0));
    g.lineTo(...P(-6.6, 3.0));
    g.quadraticCurveTo(...P(-6.6, 5.6), ...P(-4, 5.6));
    g.lineTo(...P(9.4, 5.6));
    g.stroke();
    g.setLineDash([]);
    // 标线磨损
    for (let i = 0; i < 1500; i++) {
      const t = r();
      const x = -6.6 + t * 16, z = 5.6 + r.range(-0.08, 0.08);
      g.fillStyle = 'rgba(214,218,214,0.8)';
      g.fillRect(...P(x, z), r.range(1, 5), r.range(1, 3));
    }
    // 排水沟盖
    for (const [x, z, a] of [[-8.8, 5.0, 0], [1.6, 8.6, 0.0], [-9.4, -8.8, Math.PI / 2]]) {
      g.save();
      g.translate(...P(x, z));
      g.rotate(a);
      g.fillStyle = '#7c8788';
      g.fillRect(-0.55 * m, -0.18 * m, 1.1 * m, 0.36 * m);
      g.fillStyle = '#39464a';
      for (let k = -5; k <= 4; k++) g.fillRect(k * 0.1 * m + 3, -0.14 * m, 0.045 * m, 0.28 * m);
      g.restore();
    }
    // 井盖
    for (const [x, z] of [[-7.8, 9.6], [-8.2, -2.4]]) {
      const [px, py] = P(x, z);
      g.fillStyle = '#9aa29f';
      g.beginPath(); g.arc(px, py, 0.42 * m, 0, 7); g.fill();
      g.strokeStyle = '#67716f'; g.lineWidth = 3;
      for (const rr of [0.42, 0.33]) { g.beginPath(); g.arc(px, py, rr * m, 0, 7); g.stroke(); }
      g.font = `${0.2 * m}px ${MINCHO}`;
      g.fillStyle = '#5f6967';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('汐見', px, py);
      g.textBaseline = 'alphabetic';
    }
  }, { flipY: false });

  const mask = canvasTex(1024, 1024, (g, w, h) => {
    const r = rng(23);
    const P = W2P(1024);
    const m = 1024 / (HALF * 2);
    g.fillStyle = 'rgb(0,150,0)';
    g.fillRect(0, 0, w, h);
    // 湿度起伏
    for (let i = 0; i < 300; i++) {
      const v = r.int(70, 255);
      g.fillStyle = `rgba(0,${v},0,0.45)`;
      blob(g, r() * w, r() * h, r.range(0.4, 2.2) * m, r, 0.8);
    }
    // 水洼（红色通道）
    g.globalCompositeOperation = 'lighter';
    g.filter = 'blur(1.2px)';
    const puddles = [
      // x, z, 半径, 纵横
      [1.8, 7.4, 1.35, 0.6], [2.9, 7.9, 0.8, 0.7], [-3.4, 9.1, 1.1, 0.55], [-7.6, 0.6, 0.95, 1.5],
      [-8.3, -5.7, 0.7, 1.4], [5.4, 9.7, 0.9, 0.5], [-4.6, 13.8, 1.3, 0.6], [-8.9, 16.2, 0.8, 0.7],
      [0.6, 14.6, 1.0, 0.55], [4.4, 16.6, 0.65, 0.7], [-7.2, 6.4, 0.6, 0.8], [9.2, 8.2, 0.55, 0.8],
      [-9.2, -10.0, 0.5, 0.8], [-1.2, 11.4, 0.5, 0.6],
      // 台阶前的大水洼向两侧铺开，接住渔船舱顶与灯杆的倒影
      [-0.15, 7.45, 1.15, 0.55], [4.05, 7.75, 0.9, 0.55],
    ];
    for (const [x, z, rad, asp] of puddles) {
      g.fillStyle = 'rgb(255,0,0)';
      const [px, py] = P(x, z);
      blob(g, px, py, rad * m, r, 0.55, 1, asp);
      for (let k = 0; k < 3; k++) blob(g, px + r.range(-1, 1) * rad * m, py + r.range(-1, 1) * rad * m * asp, rad * m * r.range(0.25, 0.5), r, 0.5, 1, asp);
    }
    for (let i = 0; i < 70; i++) {
      g.fillStyle = 'rgb(255,0,0)';
      blob(g, r() * w, r() * h, r.range(0.06, 0.2) * m, r, 0.6, 1, r.range(0.5, 1));
    }
    g.filter = 'none';
    g.globalCompositeOperation = 'source-over';
  }, { flipY: false });
  return { map, mask };
}

// ───────── 剖面地层贴图 ─────────
export function sectionTexture() {
  return canvasTex(1024, 512, (g, w, h) => {
    const r = rng(31);
    // 自上而下：混凝土板、碎石垫层、黄土、黑土、岩层
    const layers = [[0, '#bfc4c1'], [0.08, '#a8a596'], [0.3, '#c0a47e'], [0.55, '#93785f'], [0.76, '#6d6a66']];
    for (let i = 0; i < layers.length; i++) {
      const [y0, c] = layers[i];
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 16) g.lineTo(x, y0 * h + (i > 1 ? Math.sin(x * 0.017 + i * 2) * 8 + r.range(-4, 4) : 0));
      g.lineTo(w, h);
      g.fill();
    }
    speckle(g, w, h, r, 5000, ['#3c3a36', '#fff8e8', '#776c5c'], [1.5, 5], [0.15, 0.45]);
    // 层理中的石块
    for (let i = 0; i < 260; i++) {
      const y = r.range(0.34, 0.98) * h;
      g.fillStyle = r.pick(['#b3ada0', '#8d8880', '#c9c0ab', '#77716a']);
      blob(g, r() * w, y, r.range(4, y > h * 0.76 ? 22 : 10), r, 0.6, 1.3, 0.8);
    }
    g.strokeStyle = 'rgba(52,48,44,0.45)';
    g.lineWidth = 3;
    for (const y0 of [0.08, 0.3, 0.55, 0.76]) {
      g.beginPath();
      for (let x = 0; x <= w; x += 16) g.lineTo(x, y0 * h + (y0 > 0.2 ? Math.sin(x * 0.017 + 4) * 6 : 0));
      g.stroke();
    }
  }, { repeat: true });
}

// ───────── 招牌与文字 ─────────
function fade(g, w, h, r, n = 900) {
  for (let i = 0; i < n; i++) {
    g.globalAlpha = r.range(0.05, 0.35);
    g.fillStyle = r.pick(['#f4f2e8', '#e8e4d4', '#cfc9b5']);
    g.fillRect(r() * w, r() * h, r.range(1, 6), r.range(1, 4));
  }
  g.globalAlpha = 1;
}

function rustStreaks(g, w, h, r, n = 14) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r.range(0, h * 0.5);
    const len = r.range(h * 0.08, h * 0.4);
    const gr = g.createLinearGradient(0, y, 0, y + len);
    gr.addColorStop(0, 'rgba(160,86,40,0.55)');
    gr.addColorStop(1, 'rgba(160,86,40,0)');
    g.fillStyle = gr;
    g.fillRect(x, y, r.range(2, 6), len);
  }
}

export function harborSign() {
  return canvasTex(768, 512, (g, w, h) => {
    const r = rng(41);
    g.fillStyle = '#e9ebe2';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2f6f7c';
    g.fillRect(16, 16, w - 32, 170);
    g.fillStyle = '#f3f4ec';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold 118px ${MINCHO}`;
    g.fillText('汐見漁港', w / 2, 106);
    g.fillStyle = '#b8483a';
    g.font = `900 132px ${GOTHIC}`;
    g.fillText('注意落水', w / 2, 292);
    g.fillStyle = '#44565c';
    g.font = `40px ${GOTHIC}`;
    g.fillText('岸壁は滑りやすくなっています', w / 2, 404);
    g.font = `30px ${GOTHIC}`;
    g.fillText('汐見町漁業協同組合', w / 2, 462);
    g.strokeStyle = '#2f6f7c';
    g.lineWidth = 8;
    g.strokeRect(16, 16, w - 32, h - 32);
    // 经年日晒：整体泛白，局部漆面褪得更狠，边角起皮露出底板
    g.fillStyle = 'rgba(232,232,218,0.24)';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      g.fillStyle = `rgba(236,234,220,${r.range(0.12, 0.34)})`;
      blob(g, r() * w, r() * h, r.range(14, 62), r, 0.7, r.range(0.8, 1.9), r.range(0.4, 0.9));
    }
    for (let i = 0; i < 90; i++) {
      const edge = r.int(0, 3), k = r();
      const x = edge === 0 ? r.range(4, 34) : edge === 1 ? w - r.range(4, 34) : k * w;
      const y = edge === 2 ? r.range(4, 30) : edge === 3 ? h - r.range(4, 30) : k * h;
      g.fillStyle = r.pick(['#8a7258', '#a89478', '#6f5c48']);
      blob(g, x, y, r.range(2, 8), r, 0.9, r.range(0.8, 2.2), r.range(0.5, 1));
    }
    for (const [bx, by] of [[40, 40], [w - 40, 40], [40, h - 40], [w - 40, h - 40]]) {
      const gr = g.createLinearGradient(0, by, 0, by + 120);
      gr.addColorStop(0, 'rgba(150,82,40,0.6)');
      gr.addColorStop(1, 'rgba(150,82,40,0)');
      g.fillStyle = gr;
      g.fillRect(bx - 5, by, 10, 120);
      g.fillStyle = '#7a4a30';
      g.beginPath();
      g.arc(bx, by, 8, 0, Math.PI * 2);
      g.fill();
    }
    fade(g, w, h, r, 2600);
    rustStreaks(g, w, h, r, 16);
  });
}

export function boardSign(text, o = {}) {
  const w = o.w || 1024, h = o.h || 160;
  return canvasTex(w, h, (g) => {
    const r = rng(o.seed || 43);
    g.fillStyle = o.bg || '#eef0e6';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = o.fg || '#2d5560';
    g.lineWidth = 8;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = o.fg || '#2d5560';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold ${o.size || 96}px ${MINCHO}`;
    g.fillText(text, w / 2, h / 2 + 4);
    fade(g, w, h, r, 500);
    rustStreaks(g, w, h, r, 6);
  });
}

export function blackboard() {
  return canvasTex(768, 560, (g, w, h) => {
    const r = rng(47);
    g.fillStyle = '#2d4a40';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = 'rgba(230,240,230,0.035)';
      blob(g, r() * w, r() * h, r.range(30, 110), r, 0.8, 1.4, 0.5);
    }
    g.fillStyle = '#f4f6ee';
    g.textBaseline = 'middle';
    g.font = `bold 62px ${HAND}`;
    g.textAlign = 'center';
    g.fillText('本日のせり値', w / 2, 56);
    g.fillStyle = '#f6dc7a';
    g.font = `34px ${HAND}`;
    g.fillText('七月十八日　晴れ時々雨', w / 2, 112);
    const rows = [['あじ（一箱）', '¥3,200'], ['いか（一箱）', '¥4,850'], ['さば（一箱）', '¥2,400'], ['鯛（一尾）', '¥1,900'], ['ぶり（一尾）', '¥6,300'], ['わかめ（一籠）', '¥900']];
    g.font = `44px ${HAND}`;
    rows.forEach(([a, b], i) => {
      const y = 178 + i * 58;
      g.fillStyle = '#f4f6ee';
      g.textAlign = 'left';
      g.fillText(a, 52, y);
      g.fillStyle = i === 4 ? '#ff9d86' : '#bfe8f2';
      g.textAlign = 'right';
      g.fillText(b, w - 52, y);
      g.strokeStyle = 'rgba(244,246,238,0.28)';
      g.setLineDash([6, 8]);
      g.beginPath(); g.moveTo(52, y + 30); g.lineTo(w - 52, y + 30); g.stroke();
      g.setLineDash([]);
    });
    g.fillStyle = 'rgba(244,246,238,0.7)';
    g.font = `30px ${HAND}`;
    g.textAlign = 'left';
    g.fillText('氷は使ったら戻すこと！', 52, h - 26);
  });
}

export function timetable() {
  return canvasTex(512, 660, (g, w, h) => {
    const r = rng(53);
    g.fillStyle = '#e8e2c8';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#5d8791';
    g.fillRect(20, 20, w - 40, 86);
    g.fillStyle = '#f4f1e0';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold 50px ${MINCHO}`;
    g.fillText('定期船　時刻表', w / 2, 65);
    g.fillStyle = '#4e5450';
    g.font = `26px ${GOTHIC}`;
    g.fillText('汐見港　⇔　鴎島', w / 2, 136);
    const rows = [['便', '汐見発', '鴎島着'], ['１', '6:40', '7:05'], ['２', '8:15', '8:40'], ['３', '11:00', '11:25'], ['４', '13:30', '13:55'], ['５', '16:10', '16:35'], ['６', '18:20', '18:45']];
    rows.forEach((row, i) => {
      const y = 188 + i * 56;
      g.fillStyle = i === 0 ? '#c9d2c2' : i % 2 ? '#efe9d2' : '#e2dcc2';
      g.fillRect(34, y - 26, w - 68, 52);
      g.fillStyle = i === 5 ? '#a8493c' : '#4e5450';
      g.font = `${i === 0 ? 'bold ' : ''}32px ${GOTHIC}`;
      g.fillText(row[0], 90, y);
      g.fillText(row[1], 222, y);
      g.fillText(row[2], 382, y);
    });
    g.fillStyle = '#6c6a5a';
    g.font = `23px ${GOTHIC}`;
    g.fillText('※荒天の場合は欠航します', w / 2, 604);
    g.fillText('汐見汽船', w / 2, 636);
    fade(g, w, h, r, 1700);
    g.fillStyle = 'rgba(190,170,110,0.18)';
    blob(g, 400, 560, 90, r, 0.6);
    // 四角胶带
    g.fillStyle = 'rgba(250,240,190,0.8)';
    for (const [x, y, a] of [[24, 24, -0.6], [w - 24, 24, 0.6], [24, h - 24, 0.6], [w - 24, h - 24, -0.6]]) {
      g.save(); g.translate(x, y); g.rotate(a); g.fillRect(-32, -11, 64, 22); g.restore();
    }
  });
}

export function chart() {
  return canvasTex(512, 384, (g, w, h) => {
    const r = rng(59);
    g.fillStyle = '#dcecea';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8d9a8';
    g.strokeStyle = '#7b6a42';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(190, 0);
    const coast = [[170, 50], [204, 90], [150, 120], [128, 170], [146, 205], [90, 230], [72, 300], [0, 320]];
    for (const p of coast) g.lineTo(p[0], p[1]);
    g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(372, 112, 46, 30, 0.4, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(424, 300, 22, 16, 0, 0, 7); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(60,120,140,0.55)';
    g.lineWidth = 1.5;
    for (let k = 1; k <= 4; k++) {
      g.beginPath();
      g.moveTo(190 + k * 22, 0);
      for (const p of coast) g.lineTo(p[0] + k * 24, p[1] + k * 9);
      g.stroke();
      g.beginPath(); g.ellipse(372, 112, 46 + k * 16, 30 + k * 12, 0.4, 0, 7); g.stroke();
    }
    g.fillStyle = '#35606c';
    g.font = `15px ${GOTHIC}`;
    for (let i = 0; i < 70; i++) g.fillText(String(r.int(3, 48)), r.range(200, 500), r.range(16, 370));
    // 航线
    g.strokeStyle = '#c4513e';
    g.lineWidth = 2.5;
    g.setLineDash([9, 6]);
    g.beginPath(); g.moveTo(150, 190); g.bezierCurveTo(250, 250, 300, 180, 368, 138); g.stroke();
    g.setLineDash([]);
    // 罗盘
    g.save(); g.translate(300, 306);
    g.strokeStyle = '#8a4a6a'; g.lineWidth = 2;
    g.beginPath(); g.arc(0, 0, 40, 0, 7); g.stroke();
    g.beginPath(); g.arc(0, 0, 30, 0, 7); g.stroke();
    g.fillStyle = '#8a4a6a';
    for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(0, -44); g.lineTo(6, -6); g.lineTo(-6, -6); g.fill(); }
    g.restore();
    g.fillStyle = '#2b3c44';
    g.font = `bold 26px ${MINCHO}`;
    g.fillText('汐見湾　海図', 18, h - 16);
    g.strokeStyle = '#6d8a90'; g.lineWidth = 4; g.strokeRect(4, 4, w - 8, h - 8);
  });
}

export function tideTable() {
  return canvasTex(384, 512, (g, w, h) => {
    g.fillStyle = '#f2f1e6';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#31606e';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold 46px ${MINCHO}`;
    g.fillText('潮汐表', w / 2, 38);
    g.strokeStyle = '#3c7f90';
    g.lineWidth = 3;
    g.beginPath();
    for (let x = 20; x <= w - 20; x += 3) {
      const y = 128 + Math.sin(((x - 20) / (w - 40)) * Math.PI * 4 - 1.2) * 46;
      x === 20 ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    g.stroke();
    const rows = [['日', '満潮', '干潮'], ['16', '04:12', '10:31'], ['17', '05:03', '11:18'], ['18', '05:49', '12:02'], ['19', '06:30', '12:44'], ['20', '07:12', '13:27'], ['21', '07:55', '14:10']];
    g.font = `26px ${GOTHIC}`;
    rows.forEach((row, i) => {
      const y = 206 + i * 43;
      if (row[0] === '18') { g.fillStyle = '#f7dd8a'; g.fillRect(16, y - 20, w - 32, 40); }
      g.fillStyle = '#2f3b40';
      g.fillText(row[0], 62, y);
      g.fillText(row[1], 176, y);
      g.fillText(row[2], 300, y);
      g.strokeStyle = 'rgba(60,90,100,0.3)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(16, y + 21); g.lineTo(w - 16, y + 21); g.stroke();
    });
  });
}

// 渔获照片（只有鱼和海，没有人物）
export function photos() {
  return canvasTex(512, 384, (g, w, h) => {
    const r = rng(61);
    g.fillStyle = '#b08a5e';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, r, 2500, ['#6d5232', '#e0c094'], [2, 4], [0.3, 0.6]);
    const fish = (x, y, len, col, a = 0) => {
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = col;
      g.beginPath(); g.ellipse(0, 0, len / 2, len / 6.2, 0, 0, 7); g.fill();
      g.beginPath(); g.moveTo(-len / 2 + 4, 0); g.lineTo(-len * 0.68, -len / 7); g.lineTo(-len * 0.68, len / 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.5)';
      g.beginPath(); g.ellipse(2, len / 18, len / 2.7, len / 18, 0, 0, 7); g.fill();
      g.fillStyle = '#1e2a2e';
      g.beginPath(); g.arc(len / 3.2, -len / 30, len / 34, 0, 7); g.fill();
      g.restore();
    };
    const spots = [[28, 24, -0.09], [272, 34, 0.07], [40, 204, 0.05], [276, 196, -0.06]];
    const cols = ['#c9534a', '#4d7fa0', '#8f9aa0', '#d9a03e'];
    spots.forEach(([x, y, a], i) => {
      g.save();
      g.translate(x + 105, y + 78);
      g.rotate(a);
      g.fillStyle = 'rgba(60,40,20,0.3)';
      g.fillRect(-101, -73, 210, 156);
      g.fillStyle = '#fbfaf2';
      g.fillRect(-105, -78, 210, 156);
      g.fillStyle = '#a9d6e4';
      g.fillRect(-93, -66, 186, 60);
      g.fillStyle = i === 2 ? '#d9d2c0' : '#4a97a0';
      g.fillRect(-93, -6, 186, 66);
      g.fillStyle = '#fff';
      g.beginPath(); g.ellipse(-30 + i * 22, -42, 30, 9, 0, 0, 7); g.fill();
      fish(10, 22, 120 + i * 8, cols[i], i % 2 ? 0.08 : -0.1);
      g.fillStyle = '#5a5248';
      g.font = `17px ${HAND}`;
      g.fillText(['大漁！鯛', '春のめばる', '五十二センチ', '夏のかんぱち'][i], -88, 73);
      g.restore();
      g.fillStyle = ['#e04c3c', '#3e8fd0', '#f0c030', '#48a860'][i];
      g.beginPath(); g.arc(x + 105, y + 8, 9, 0, 7); g.fill();
    });
  });
}

export function omamori() {
  return canvasTex(128, 192, (g, w, h) => {
    g.fillStyle = '#c8433a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#f0c860';
    g.lineWidth = 3;
    for (let y = 10; y < h; y += 22) for (let x = 10; x < w; x += 22) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.stroke(); }
    g.fillStyle = '#f7ead0';
    g.fillRect(36, 26, 56, 140);
    g.fillStyle = '#8c2a22';
    g.font = `bold 30px ${MINCHO}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    ['海', '上', '安', '全'].forEach((c, i) => g.fillText(c, 64, 46 + i * 33));
  });
}

export function vendingPanel() {
  return canvasTex(512, 640, (g, w, h) => {
    const r = rng(67);
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#fbfff8');
    gr.addColorStop(1, '#d8f0f2');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#3788a8';
    g.fillRect(0, 0, w, 66);
    g.fillStyle = '#fff';
    g.font = `bold 38px ${GOTHIC}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('つめた〜い　あったか〜い', w / 2, 34);
    const drinks = [
      // 名称、罐身色、是否瓶装
      ['ラムネ', '#5fb8d0', true], ['お茶', '#5e9a4a', true], ['みかん', '#ee9a2e', false], ['珈琲', '#8a5a3a', false], ['ソーダ', '#3f7fc0', false],
      ['ココア', '#b5623e', false], ['いちご', '#e9698a', false], ['水', '#86c8dc', true],
    ];
    const silver = '#b9c9cc';
    for (let row = 0; row < 3; row++) {
      const y = 96 + row * 180;
      for (let i = 0; i < 5; i++) {
        const x = 30 + i * 96;
        const [name, c, bottle] = drinks[(row * 3 + i) % drinks.length];
        const box = (px, py, pw, ph, rad, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x + px, y + py, pw, ph, rad); g.fill(); };
        if (bottle) {
          box(27, -2, 18, 13, 3, '#3c5a66');
          box(30, 9, 12, 14, 2, c);
          g.fillStyle = c;
          g.beginPath();
          g.moveTo(x + 30, y + 20); g.lineTo(x + 42, y + 20);
          g.quadraticCurveTo(x + 56, y + 30, x + 56, y + 46);
          g.lineTo(x + 16, y + 46);
          g.quadraticCurveTo(x + 16, y + 30, x + 30, y + 20);
          g.fill();
          box(16, 44, 40, 72, 9, c);
          g.fillStyle = 'rgba(30,60,70,0.18)';
          for (let k = 0; k < 3; k++) g.fillRect(x + 16, y + 94 + k * 7, 40, 2.5);
        } else {
          box(15, 24, 42, 6, 3, silver);
          box(12, 28, 48, 82, 9, c);
          box(15, 108, 42, 7, 3, silver);
        }
        g.fillStyle = 'rgba(255,255,255,0.88)';
        g.fillRect(x + (bottle ? 16 : 12), y + 55, bottle ? 40 : 48, 28);
        // 罐身高光只画在标签上下，避免盖住字
        g.fillStyle = 'rgba(255,255,255,0.55)';
        g.fillRect(x + 20, y + 33, 6, 18);
        g.fillRect(x + 20, y + 87, 6, 18);
        g.fillStyle = 'rgba(20,40,50,0.16)';
        g.fillRect(x + (bottle ? 47 : 50), y + 46, 8, 62);
        g.fillStyle = '#23393f';
        g.font = `bold ${name.length > 2 ? 14 : 17}px ${GOTHIC}`;
        g.fillText(name, x + 36, y + 69.5);
        g.fillStyle = row === 2 ? '#d5503f' : '#3788a8';
        g.fillRect(x + 8, y + 126, 56, 20);
        g.fillStyle = '#fff';
        g.font = `bold 15px ${GOTHIC}`;
        g.fillText(r.pick(['¥110', '¥130', '¥140']), x + 36, y + 137);
      }
      g.fillStyle = '#9fb8bc';
      g.fillRect(16, y + 154, w - 32, 8);
    }
  });
}

// 大渔幡旗：波纹、朝日与纵写大字
export function noboriTexture(base, stripe, text) {
  return canvasTex(192, 544, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    // 顶部朝日
    g.fillStyle = '#fbf6e6';
    g.beginPath();
    g.arc(w / 2, 82, 50, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = stripe;
    g.beginPath();
    g.arc(w / 2, 82, 32, 0, Math.PI * 2);
    g.fill();
    // 中部大字
    g.fillStyle = '#fbf6e6';
    g.font = `bold 96px ${MINCHO}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    [...text].forEach((c, i) => g.fillText(c, w / 2, 196 + i * 104));
    // 下部青海波
    g.fillStyle = stripe;
    g.fillRect(0, 372, w, h - 372);
    g.strokeStyle = '#fbf6e6';
    g.lineWidth = 7;
    for (let row = 0; row < 5; row++) {
      for (let i = -1; i < 4; i++) {
        const cx = i * 64 + (row % 2) * 32 + 16, cy = 410 + row * 34;
        g.fillStyle = base;
        g.beginPath();
        g.arc(cx, cy, 33, Math.PI, Math.PI * 2);
        g.fill();
        for (const rr of [30, 18]) {
          g.beginPath();
          g.arc(cx, cy, rr, Math.PI, Math.PI * 2);
          g.stroke();
        }
      }
    }
    // 雨水晕开的旧色
    g.fillStyle = 'rgba(70,96,110,0.12)';
    g.fillRect(0, h - 60, w, 60);
  });
}

export function sticker() {
  return canvasTex(512, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const tag = (x, y, a, bg, fg, text, size, ww, hh) => {
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = bg; g.beginPath(); g.roundRect(-ww / 2, -hh / 2, ww, hh, 16); g.fill();
      g.strokeStyle = '#ffffff'; g.lineWidth = 6; g.stroke();
      g.fillStyle = fg; g.font = `bold ${size}px ${HAND}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 0, 3); g.restore();
    };
    tag(130, 64, -0.07, '#3d8fb0', '#fff', '汐見高校吹奏楽部', 27, 236, 62);
    tag(384, 70, 0.14, '#f2c948', '#6a3f20', '♪ 放課後', 40, 190, 84);
    tag(150, 188, 0.1, '#e0705a', '#fff', '夏コン！', 40, 170, 76);
    tag(380, 186, -0.12, '#6fae7c', '#fff', 'Clarinet', 40, 190, 70);
  });
}

export function buoyNumber(n, bg = '#d9822f') {
  return canvasTex(256, 128, (g, w, h) => {
    const r = rng(71 + n);
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    // 白色号带与编号画在上半球，箍圈与水面都压不到
    g.fillStyle = 'rgba(255,255,255,0.88)';
    g.fillRect(0, 17, w, 46);
    g.fillStyle = '#3c5a66';
    g.font = `900 44px ${GOTHIC}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let k = 0; k < 3; k++) g.fillText(String(n), (w * (2 * k + 1)) / 6, 41);
    // 掉漆褪色
    for (let i = 0; i < 70; i++) {
      g.fillStyle = `rgba(240,238,226,${r.range(0.25, 0.75)})`;
      blob(g, r() * w, r.range(20, 62), r.range(1.2, 4), r, 0.9);
    }
    for (let i = 0; i < 26; i++) {
      g.fillStyle = r.pick(['rgba(140,88,52,0.55)', 'rgba(96,110,104,0.45)']);
      blob(g, r() * w, r.range(52, 100), r.range(1, 3.5), r, 0.9);
    }
    fade(g, w, h, r, 700);
  });
}

// 船壳贴图：上半张是右舷（船首在右），下半张是左舷（船首在左）
export function hullTexture(name, seed, o = {}) {
  return canvasTex(1024, 512, (g, w, H2) => {
    const r = rng(seed);
    const h = H2 / 2;
    g.fillStyle = o.base || '#f4f6f0';
    g.fillRect(0, 0, w, H2);
    for (let side = 0; side < 2; side++) {
      g.save();
      g.translate(0, side * h);
      g.beginPath();
      g.rect(0, 0, w, h);
      g.clip();
      // 画布 y≈75 为舷顶，y≈190 为水线
      g.fillStyle = o.band || '#2f86a0';
      g.fillRect(0, 0, w, 22);
      g.fillRect(0, 80, w, 13);
      g.fillStyle = o.band2 || '#b5503e';
      g.fillRect(0, 184, w, h - 184);
      g.fillStyle = '#2b4a55';
      g.fillRect(0, 177, w, 8);
      // 板缝
      g.strokeStyle = 'rgba(120,140,145,0.28)';
      g.lineWidth = 2;
      for (const y of [112, 140, 162]) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      // 锈迹
      for (let i = 0; i < 24; i++) {
        const x = r() * w, y = r.pick([92, 95, 116, 142]) + r.range(-3, 6);
        const len = r.range(14, 70);
        const gr = g.createLinearGradient(0, y, 0, y + len);
        gr.addColorStop(0, 'rgba(172,92,38,0.75)');
        gr.addColorStop(1, 'rgba(172,92,38,0)');
        g.fillStyle = gr;
        const ww = r.range(2, 9);
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + ww, y); g.lineTo(x + ww * 0.6, y + len); g.lineTo(x + ww * 0.3, y + len * 0.7); g.fill();
        g.fillStyle = 'rgba(130,62,28,0.8)';
        blob(g, x + ww / 2, y, r.range(2, 6), r, 0.7);
      }
      speckle(g, w, h, r, 600, ['#8a5a34', '#5c6e74'], [2, 5], [0.12, 0.4]);
      // 船名靠近船首
      const nx = w * (side === 0 ? o.nameU || 0.69 : 1 - (o.nameU || 0.69));
      g.fillStyle = '#1f3d49';
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      g.font = `bold 56px ${MINCHO}`;
      g.fillText(name, nx, 126);
      g.font = `bold 21px ${GOTHIC}`;
      g.fillText(o.reg || 'SM3-20418', nx, 165);
      g.restore();
    }
  });
}

export function plaque() {
  return canvasTex(1024, 192, (g, w, h) => {
    const r = rng(73);
    const gr = g.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, '#b8924f');
    gr.addColorStop(0.45, '#efd89a');
    gr.addColorStop(0.62, '#c9a35c');
    gr.addColorStop(1, '#a07d40');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, r, 2500, ['#6a5024', '#fff2c8'], [1, 3], [0.1, 0.3]);
    g.strokeStyle = '#6a5024';
    g.lineWidth = 6;
    g.strokeRect(12, 12, w - 24, h - 24);
    g.lineWidth = 2;
    g.strokeRect(24, 24, w - 48, h - 48);
    g.fillStyle = '#3f2e12';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold 72px ${MINCHO}`;
    g.fillText('太阳雨中的小渔港堤岸', w / 2, h / 2 + 3);
    for (const x of [50, w - 50]) for (const y of [50, h - 50]) { g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); }
  });
}

export function posterTex(seed, title, sub, bg, fg) {
  return canvasTex(256, 360, (g, w, h) => {
    const r = rng(seed);
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.beginPath(); g.arc(w * 0.5, h * 0.42, 66, 0, 7); g.fill();
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold 44px ${MINCHO}`;
    g.fillText(title, w / 2, 62);
    g.font = `24px ${GOTHIC}`;
    g.fillText(sub, w / 2, h - 54);
    // 简笔烟花/波浪
    g.strokeStyle = fg;
    g.lineWidth = 4;
    for (let k = 0; k < 3; k++) {
      g.beginPath();
      for (let x = 30; x < w - 30; x += 4) {
        const y = h * 0.66 + k * 16 + Math.sin(x * 0.07 + k) * 7;
        x === 30 ? g.moveTo(x, y) : g.lineTo(x, y);
      }
      g.stroke();
    }
    for (let a = 0; a < 12; a++) {
      const c = Math.cos((a / 12) * 6.283), s = Math.sin((a / 12) * 6.283);
      g.beginPath(); g.moveTo(w / 2 + c * 18, h * 0.42 + s * 18); g.lineTo(w / 2 + c * 52, h * 0.42 + s * 52); g.stroke();
    }
    fade(g, w, h, r, 500);
  });
}

export function clockFace() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#f7f4e6';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2d3a40';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold 30px ${MINCHO}`;
    for (let i = 1; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.fillText(String(i), 128 + Math.sin(a) * 92, 128 - Math.cos(a) * 92);
    }
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const r0 = i % 5 ? 116 : 110;
      g.strokeStyle = '#2d3a40';
      g.lineWidth = i % 5 ? 1.5 : 4;
      g.beginPath(); g.moveTo(128 + Math.sin(a) * r0, 128 - Math.cos(a) * r0); g.lineTo(128 + Math.sin(a) * 122, 128 - Math.cos(a) * 122); g.stroke();
    }
    g.font = `18px ${GOTHIC}`;
    g.fillText('汐見時計店', 128, 168);
  });
}

export function sheetMusic() {
  return canvasTex(256, 340, (g, w, h) => {
    const r = rng(79);
    g.fillStyle = '#fbf8ea';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#333';
    g.textAlign = 'center';
    g.font = `bold 24px ${MINCHO}`;
    g.fillText('海と放課後', w / 2, 32);
    g.strokeStyle = '#555';
    g.lineWidth = 1;
    for (let s = 0; s < 5; s++) {
      const y0 = 56 + s * 54;
      for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(16, y0 + k * 7); g.lineTo(w - 16, y0 + k * 7); g.stroke(); }
      for (let x = 34; x < w - 24; x += r.range(15, 26)) {
        const y = y0 + r.int(0, 8) * 3.5;
        g.beginPath(); g.ellipse(x, y, 4.6, 3.4, -0.4, 0, 7); g.fill();
        g.beginPath(); g.moveTo(x + 4, y); g.lineTo(x + 4, y - 22); g.stroke();
      }
    }
  });
}

export function clampByte(v) { return clamp(v | 0, 0, 255); }

export { SLIPWAY };
