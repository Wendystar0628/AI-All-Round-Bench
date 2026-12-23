// 火花 / 余烬。确定性粒子：给定爆发表与时刻 t，直接算出位置，不逐帧累积。
import { clamp, lerp, h2, TAU } from '../core/time.js';
/**
 * 迸射表 B=[{t0, n, x,y, r0(起始半径), ang(主向), spread(扇角), v:[min,max] px/s, life:[min,max], g 重力px/s², drag, seed, w 粗细, swirl(偏转)}]
 * 画法：细长收锋的拖尾 + 白热头；配 g.ink(...,{blend:'add',gain:2~3}) 让泛光吃到。
 */
export function sparks(ctx, t, B, { hot = '#fff6ea', mid = '#ffa45c', cold = '#e3122a', trail = .05 } = {}) {
  ctx.save();
  const tri = (x0, y0, x1, y1, w) => { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w, ny = dx / l * w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1 + nx, y1 + ny); ctx.arc(x1, y1, w, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false); ctx.closePath(); ctx.fill(); };
  for (const b of B) {
    const dt = t - b.t0; if (dt < 0) continue; const { n = 40, x = 960, y = 540, r0 = 0, ang = 0, spread = TAU, v = [300, 1700], life = [.14, .62], g = 900, drag = 3, seed = 1, w = 1.7, swirl = 0 } = b;
    for (let i = 0; i < n; i++) {
      const h = k => h2(i * 1.37 + seed * 31.7, k * 9.1 + seed), L = lerp(life[0], life[1], h(1) ** 1.8); if (dt > L) continue;
      const a = ang + (h(2) - .5) * spread, sp = lerp(v[0], v[1], h(3) ** 2), a1 = a + swirl * (.6 + h(5) * .8), D = drag * (.7 + h(4) * .6);
      const pos = q => { const s = sp * (1 - Math.exp(-D * q)) / D; return [x + Math.cos(a) * r0 + Math.cos(a1) * s, y + Math.sin(a) * r0 + Math.sin(a1) * s + g * q * q * .5]; };
      const k = dt / L, [x1, y1] = pos(dt), [x0, y0] = pos(Math.max(0, dt - trail * (.5 + h(7)) * (1 - k * .45))), W = w * (.35 + h(6) ** 2 * 1.3) * (1 - k * .55), al = (1 - k) ** .7;
      ctx.globalAlpha = al * .5; ctx.fillStyle = cold; tri(x0, y0, x1, y1, W * 1.7);
      ctx.globalAlpha = al * .8; ctx.fillStyle = k < .6 ? mid : cold; tri(lerp(x0, x1, .25), lerp(y0, y1, .25), x1, y1, W * 1.15);
      if (k < .75) { ctx.globalAlpha = al; ctx.fillStyle = hot; tri(lerp(x0, x1, .5), lerp(y0, y1, .5), x1, y1, W * .8); }
    }
  }
  ctx.restore();
}
/** 缓慢漂浮的余烬/尘：区域内循环上升，大小分层 */
export function embers(ctx, t, { n = 40, seed = 3, x0 = 0, x1 = 1920, y0 = 0, y1 = 1080, up = 60, sway = 30, size = [1, 3.2], color = '#ff6a4a', a = .8, blink = 1 } = {}) {
  ctx.save(); const H = y1 - y0;
  for (let i = 0; i < n; i++) { const h = k => h2(i * 2.31 + seed * 17.3, k * 5.7 + seed), s = lerp(size[0], size[1], h(1) ** 2.2), sp = up * (.45 + h(2)), p = ((h(3) * H + t * sp) % H + H) % H, y = y1 - p, x = lerp(x0, x1, h(4)) + Math.sin(t * (.6 + h(5)) + h(6) * TAU) * sway, e = Math.sin(Math.PI * p / H); ctx.globalAlpha = a * e * (blink ? .45 + .55 * Math.abs(Math.sin(t * (2 + h(7) * 5) + h(8) * 9)) : 1); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill(); }
  ctx.restore();
}
/** 沿线段（焊缝/光轨）持续喷溅：[ta,tb] 内头部从 A 走到 B，边走边撒；返回迸射表，交给 sparks() */
export function seam(t, { ta, tb, A, B, rate = 220, seed = 1, ...o }) { const out = [], N = Math.floor((tb - ta) * rate / 6); for (let i = 0; i < N; i++) { const k = (i + .5) / N, t0 = lerp(ta, tb, k); if (t0 > t || t - t0 > 1.2) continue; out.push({ t0, n: 6, x: lerp(A[0], B[0], k), y: lerp(A[1], B[1], k), seed: seed + i * 1.7, ...o }); } return out; }
