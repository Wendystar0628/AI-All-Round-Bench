/**
 * 叩门触点（A9 → B1 共用）。触点固定在观察窗玻璃上，A9 收尾时落在画面 KNOCK.screen；B1 的指节、波纹圆心、准星、右缘刻度都从这里接。
 *   KNOCK.world 米制坐标；KNOCK.waves 两叩的波纹（交给 fx.ripple，过了 17.06 继续有效）；knockCam(ppm,sx,sy) 正对玻璃、让触点落在 (sx,sy)、每米 ppm 像素的相机
 *   knockHud(g,t,n) 电光青准星 / 四角标 / 倍率读数 / 右缘刻度（n=已推进档数，A9 末为 5）；o.a 透明度，o.y 刻度游标的画面高度
 */
import { makeCam } from '../core/stage3d.js';
import { E, clamp, kick, stairs } from '../core/time.js';
import { mono, decode } from '../core/type.js';
import * as ui from './ui.js';
export const KNOCK = { world: [.236, 2.135, -.05], screen: [1188, 566], ppm: 1910, waves: [{ x: 1188, y: 566, t0: 16.67, v: 640, amp: 11, w: 78, life: 1.9 }, { x: 1188, y: 566, t0: 16.82, v: 640, amp: 12, w: 78, life: 1.9 }] };
export function knockCam(ppm, sx = KNOCK.screen[0], sy = KNOCK.screen[1]) { const [x, y, z] = KNOCK.world, d = 540 / (Math.tan(20 * Math.PI / 180) * ppm), cx = x - (sx - 960) / ppm, cy = y + (sy - 540) / ppm; return makeCam([cx, cy, z + d], [cx, cy, z], 40, 0, .02); }
const STEP = [16.0, 16.15, 16.3, 16.45, 16.59, 16.67, 16.82];
export function knockHud(g, t, n, { a = 1, y } = {}) {
  const [X, Y] = KNOCK.screen, px = t < 16.59 ? null : 1, last = Math.max(...STEP.filter(s => s <= t), 15.862), k = E.outExpo(clamp((t - last) / .12)), q = 96 - 6 * n + 30 * (1 - k), hit = Math.max(kick(t, 16.67, .2, 2), kick(t, 16.82, .2, 2)), cy = '#35e0e6';
  const sx = stairs(t, STEP, [1236, 1226, 1216, 1206, 1197, 1188, 1188, 1188], .085), sy = stairs(t, STEP, [618, 607, 596, 585, 575, 566, 566, 566], .085);
  g.ink(c => { c.globalAlpha = a; c.save(); c.translate(sx, sy); ui.cross(c, 0, 0, 58, 9, 1.4, cy); ui.corners(c, -q, -q, q * 2, q * 2, 17, 1.8, cy); ui.dot(c, 0, 0, 2.6 + 3 * hit, '#d9fdff'); c.restore();
    mono(c, decode(`×${(1 + n * .142).toFixed(2)}`, k * 1.4, t, { seed: n }), sx + q + 16, sy - q + 12, { size: 17, weight: 700, color: '#c9d4da' }); mono(c, 'X +0.236', sx + q + 16, sy - q + 32, { size: 12, color: '#7f8b93' }); mono(c, 'Y  2.135', sx + q + 16, sy - q + 48, { size: 12, color: '#7f8b93' });
    const off = stairs(t, STEP, [0, 70, 140, 210, 280, 350, 420, 490], .07); c.save(); c.beginPath(); c.rect(1740, 168, 180, 744); c.clip(); ui.ruler(c, { x: 1868, y: 168, len: 744, dir: 'v', step: 14, major: 10, s: 8, l: 20, side: -1, col: '#6b7780', off, w: 1.4, label: v => String(1200 - v).padStart(4, '0'), size: 12, lcol: '#59646c' }); c.restore();
    const gy = y ?? 540, hw = 26 + 70 * hit; c.fillStyle = cy; c.beginPath(); c.moveTo(1874, gy); c.lineTo(1888, gy - 7); c.lineTo(1888, gy + 7); c.fill(); c.strokeStyle = cy; c.lineWidth = 1.4; c.beginPath(); for (let i = 0; i < 28; i++) { const v = Math.abs(Math.sin(i * 2.1 + t * 60)) * hit * (1 - i / 28) * 46; c.moveTo(1836 - i * 4, gy - v); c.lineTo(1836 - i * 4, gy + v); } if (hit > .02) c.stroke(); }, { gain: 1.2 });
}
