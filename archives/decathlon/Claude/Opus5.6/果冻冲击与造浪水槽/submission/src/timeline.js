// 时间与镜头曲线
export const smooth = (t) => t * t * (3 - 2 * t);
export const clamp01 = (t) => Math.min(1, Math.max(0, t));

// 分段速度曲线：[[演示时刻, 速度], ...]，关键点间平滑过渡；积分得到模拟时刻
export class Warp {
  constructor(keys, dur) {
    this.keys = keys; this.dur = dur; this.N = Math.ceil(dur * 960); this.acc = new Float64Array(this.N + 2);
    for (let i = 0; i <= this.N; i++) { const a = this.speed(i / 960), b = this.speed((i + 1) / 960); this.acc[i + 1] = this.acc[i] + (a + b) / 2 / 960; }
  }
  speed(t) { const k = this.keys; if (t <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (t < k[i][0]) { const u = smooth((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0])); return Math.exp(Math.log(k[i - 1][1]) * (1 - u) + Math.log(k[i][1]) * u); } return k[k.length - 1][1]; }
  at(t) { const x = Math.min(Math.max(t, 0) * 960, this.N); const i = Math.floor(x); return this.acc[i] + (this.acc[i + 1] - this.acc[i]) * (x - i); }
}

// 镜头关键帧：{ t, eye, at, fov, cut?, ease? }；同一段内用单调三次插值，cut 处硬切
export class CameraTrack {
  constructor(keys) { this.shots = []; let cur = null; for (const k of keys) { if (!cur || k.cut) { cur = []; this.shots.push(cur); } cur.push({ fov: 30, ...k }); } }
  at(t) {
    let s = this.shots[0]; for (const q of this.shots) if (t >= q[0].t - 1e-9) s = q;
    if (t <= s[0].t || s.length === 1) return pick(s[0]); const n = s.length; if (t >= s[n - 1].t) return pick(s[n - 1]);
    let i = 0; while (t >= s[i + 1].t) i++;
    const a = s[i], b = s[i + 1], h = b.t - a.t, u = (t - a.t) / h, p = s[i - 1], q = s[i + 2];
    const f = (get) => {
      const va = get(a), vb = get(b), d = (vb - va) / h;
      const slope = (l, m, r) => { if (!l || !r) return 0; const d0 = (get(m) - get(l)) / (m.t - l.t), d1 = (get(r) - get(m)) / (r.t - m.t); return d0 * d1 <= 0 ? 0 : 2 * d0 * d1 / (d0 + d1); };
      const ma = slope(p, a, b) , mb = slope(a, b, q); const u2 = u * u, u3 = u2 * u; void d;
      return va * (2 * u3 - 3 * u2 + 1) + ma * h * (u3 - 2 * u2 + u) + vb * (-2 * u3 + 3 * u2) + mb * h * (u3 - u2);
    };
    return { eye: [0, 1, 2].map((c) => f((k) => k.eye[c])), at: [0, 1, 2].map((c) => f((k) => k.at[c])), fov: f((k) => k.fov) };
  }
}
const pick = (k) => ({ eye: [...k.eye], at: [...k.at], fov: k.fov });
