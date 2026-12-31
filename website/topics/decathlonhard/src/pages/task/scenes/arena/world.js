// 两个赛场所在的一整片地方：左边和下面是涂色大战的陆地，右上是双艇竞速的海面，中间一条阶梯形海岸。坐标按 1440 宽的画面
import { rng } from '../draw.js';

export const BOARD = { x: 404, y: 524, s: 23 }; // 涂色地图左上角和一格的边长
export const FIELD = { x: 712, y: 54, s: 688 / 16000 }; // 赛道左上角和一个单位的长度
const S = 46, C0 = -24, C1 = 40, R0 = -13, R1 = 16;
const hash = (x, y) => rng(x * 7919 + y * 104729 + 11)();
// 每一行陆地到第几列为止，列和行都从涂色地图的左上角数起
const coast = (r) => (r < -1 ? 6 - (hash(r, 1) < 0.45 ? 1 : 0) : r < 2 ? 14 : r < 5 ? 13 : r < 8 ? 14 : 13);
const land = (c, r) => c < coast(r);
const side = (c, r) => { const w = hash(c, r); return r < -1 ? (c < 4 || w < 0.62 ? 0 : -1) : c < -1 || (c < 0 && w < 0.75) ? 0 : c > 11 && w < 0.8 ? 1 : r > 9 && c > 5 && w < 0.4 ? 1 : -1; };
const TONE = { '-1': ['#fbf7ec', '#f4eddc'], 0: ['#e4f0fe', '#d8e8fc'], 1: ['#fdebd9', '#fbe0c8'] };
const CLIFF = '#c9bfa4', at = (c, r) => [BOARD.x + c * S, BOARD.y + r * S];

export function world(g, w, h, k, tint) {
  g.clearRect(0, 0, w, h);
  const sea = g.createLinearGradient(0, 0, 0, h);
  [[0, '#d3eef6'], [0.55, '#e0f4f9'], [1, '#eff9fc']].forEach((q) => sea.addColorStop(...q));
  g.fillStyle = sea;
  g.fillRect(0, 0, w, h);
  g.save();
  g.setTransform(g.getTransform().translate(w / 2 - 720 * k, 0).scale(k, k));
  const each = (fn) => { for (let r = R0; r < R1; r++) for (let c = C0; c < C1; c++) if (land(c, r)) fn(c, r, ...at(c, r)); };
  // 浅滩和浪花沿着海岸走
  for (const [wide, c] of [[58, 'rgba(255,255,255,.34)'], [26, 'rgba(255,255,255,.6)']]) { g.fillStyle = c; g.beginPath(); each((_, __, x, y) => g.rect(x - wide / 2, y - wide / 2, S + wide, S + wide)); g.fill(); }
  g.fillStyle = CLIFF;
  each((_, __, x, y) => g.fillRect(x, y + 9, S, S));
  each((c, r, x, y) => { g.fillStyle = TONE[side(c, r)][(c + r) & 1]; g.fillRect(x, y, S + 0.4, S + 0.4); });
  // 一格再分四小格，和赛场里的格子同样大小
  g.strokeStyle = 'rgba(255,255,255,.55)';
  g.lineWidth = 1;
  g.beginPath();
  each((_, __, x, y) => { g.moveTo(x, y + S / 2); g.lineTo(x + S, y + S / 2); g.moveTo(x + S / 2, y); g.lineTo(x + S / 2, y + S); });
  g.stroke();
  g.restore();
  // 下沿并入下面区域的底色
  const fade = g.createLinearGradient(0, h - 90 * k, 0, h);
  fade.addColorStop(0, `${tint}00`);
  fade.addColorStop(1, tint);
  g.fillStyle = fade;
  g.fillRect(0, h - 90 * k, w, 90 * k + 2);
}
// 海面上的浪，一直在轻轻移动。赛道里的浪由 race.js 自己画
export function waves(g, t, w, h) {
  g.strokeStyle = 'rgba(255,255,255,.85)';
  g.lineWidth = 2.4;
  g.lineCap = 'round';
  g.beginPath();
  for (let j = 0; j < 25; j++) for (let i = 0; i < 26; i++) {
    const x = 690 + i * 92 + (j % 3) * 31 + 6 * Math.sin(t * 0.7 + j * 1.3), y = 22 + j * 43;
    const r = Math.floor((y - BOARD.y) / S), dry = BOARD.x + coast(r) * S + 34;
    if (x < dry || x > w || y > h - 80 || (x > FIELD.x - 24 && x < FIELD.x + 712 && y < FIELD.y + 412)) continue;
    const q = 8 + 3 * hash(i, j);
    g.moveTo(x, y);
    g.quadraticCurveTo(x + q, y - q * 0.7, x + 2 * q, y);
    g.quadraticCurveTo(x + 3 * q, y + q * 0.7, x + 4 * q, y);
  }
  g.stroke();
}
