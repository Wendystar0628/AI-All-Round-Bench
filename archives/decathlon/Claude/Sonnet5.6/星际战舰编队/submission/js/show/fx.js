// 光与介质效果的发射辅助（不受体素限制）
import { V, mulberry32, fract } from '../core/math.js';

export const Fx = {
  // 胶囊辉光: a→b, 核半径, 晕半径, 颜色, 核强度, 晕强度, 噪声, 种子, 尾部渐细
  glow(f, a, b, rc, rg, col, ci, gi, noise = 0, seed = 0, taper = 0) {
    f.glows.push(a[0], a[1], a[2], rc, b[0], b[1], b[2], rg, col[0], col[1], col[2], ci, gi, noise, seed, taper);
  },
  // 精灵: 类型 0 柔光 1 星芒 2 冲击环 3 火球 4 尘烟
  sprite(arr, p, size, col, alpha, type, seed = 0, age = 0, rot = 0) {
    if (size <= 0 || alpha <= 0) return;
    arr.push(p[0], p[1], p[2], size, col[0], col[1], col[2], alpha, type, seed, age, rot);
  },
  // 圆环（垂直于 axis）
  ring(f, c, axis, R, rc, rg, col, ci, gi, seg = 56, noise = 0) {
    let u = V.cross(axis, [0, 1, 0]);
    if (V.len(u) < 1e-4) u = V.cross(axis, [1, 0, 0]);
    u = V.norm(u);
    const w = V.norm(V.cross(axis, u));
    let prev = null;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const p = V.add(c, V.add(V.mul(u, Math.cos(a) * R), V.mul(w, Math.sin(a) * R)));
      if (prev) this.glow(f, prev, p, rc, rg, col, ci, gi, noise, i, 0);
      prev = p;
    }
  },
  // 爆炸：闪光 → 火球 → 冲击环 → 火星 → 尘烟，并向附近投光
  explosion(f, p, age, scale, seed, opt = {}) {
    const tint = opt.tint || [1.0, 0.86, 0.66];
    if (age < 0) return;
    const rnd = mulberry32(seed * 977 + 13);
    if (age < 0.42) {
      const k = 1 - age / 0.42;
      this.sprite(f.sprites, p, scale * (1.5 + age * 2.2), tint, k * k * (opt.flash ?? 3.2), 1, seed, 0, seed);
      this.sprite(f.sprites, p, scale * 2.6, tint, k * k * 0.55, 0, seed);
    }
    const fd = opt.fireDur ?? 1.7;
    if (age < fd && opt.fire !== false) {
      const g = 0.4 + 0.58 * (1 - Math.exp(-age * 3.2));
      this.sprite(f.sprites, p, scale * g, [1.15, 1.05, 1.0], 1.0, 3, fract(seed * 0.37), age / fd, seed * 2.1);
      for (let i = 0; i < 2; i++) {
        const o = [(rnd() - 0.5) * scale * 0.9, (rnd() - 0.5) * scale * 0.9, (rnd() - 0.5) * scale * 0.9];
        this.sprite(f.sprites, V.add(p, V.mul(o, 0.6 + age)), scale * g * 0.6, [1, 0.95, 0.9], 0.9, 3, fract(seed * 0.71 + i), Math.min(1, (age + 0.1 * i) / (fd * 0.8)), i * 2 + seed);
      }
    }
    if (age < 0.75 && opt.ring !== false) {
      const k = 1 - age / 0.75;
      this.sprite(f.sprites, p, scale * (0.55 + age * 3.4), opt.ringCol || [0.75, 0.82, 0.95], k * k * 0.75, 2, seed, age);
    }
    const ns = opt.sparks ?? 16;
    if (age < 1.5) {
      for (let i = 0; i < ns; i++) {
        const d = V.norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]);
        const v = scale * (2.2 + rnd() * 4.5);
        const life = 0.45 + rnd() * 1.0;
        if (age > life) continue;
        const dist = (v * (1 - Math.exp(-2.2 * age))) / 2.2;
        const tail = Math.min(dist, v * 0.07 * Math.exp(-age));
        const a = V.madd(p, d, dist), b = V.madd(p, d, Math.max(0, dist - tail - 1));
        const k = 1 - age / life;
        this.glow(f, b, a, 0.35, 2.2, [1.0, 0.62, 0.24], k * 2.4, k * 0.8, 0, i, 1);
      }
    }
    if (age < 4.2 && opt.smoke !== false) {
      for (let i = 0; i < 5; i++) {
        const d = V.norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]);
        const q = V.madd(p, d, scale * (0.35 + (1 - Math.exp(-age * 1.3)) * 1.1));
        const sz = scale * (0.45 + age * 0.22) * (0.7 + rnd() * 0.6);
        const al = 0.4 * Math.min(1, age * 5) * Math.pow(Math.max(0, 1 - age / 4.2), 1.4);
        const warm = Math.exp(-age * 2.2);
        this.sprite(f.smoke, q, sz, [0.04 + warm * 0.3, 0.038 + warm * 0.11, 0.048 + warm * 0.035], al, 4, rnd(), age * 0.3, rnd() * 6);
      }
    }
    if (age < 1.3 && opt.light !== false) {
      const k = Math.exp(-age * 3.2);
      f.lights.push({ p, r: scale * 8, c: V.mul([1.0, 0.62, 0.3], k * (opt.lightK ?? 9)) });
    }
  },
};
