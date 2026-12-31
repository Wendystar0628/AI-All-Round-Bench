// 背景：双曲平面的正五边形铺砌，每个顶点四块相接，中间的大，越往四周越小。远近两层，各自缓慢平移和转动，近处的一层大而快，方向相反
const TAU = Math.PI * 2;
// 从正中一块开始，沿各条边反射，得到四圈。只留深色的一半，每条边恰好属于其中一块
const TILES = (() => {
  const r = Math.sqrt((1 / Math.tan(Math.PI / 5) - 1) / (1 / Math.tan(Math.PI / 5) + 1)), flip = (p, q) => {
    const d = 2 * (p[0] * q[1] - p[1] * q[0]), a = p[0] ** 2 + p[1] ** 2 + 1, b = q[0] ** 2 + q[1] ** 2 + 1;
    if (Math.abs(d) < 1e-9) return z => z;
    const c = [(q[1] * a - p[1] * b) / d, (p[0] * b - q[0] * a) / d], k = c[0] ** 2 + c[1] ** 2 - 1;
    return ([x, y]) => { const u = x - c[0], v = y - c[1], s = k / (u * u + v * v); return [c[0] + u * s, c[1] + v * s]; };
  };
  const first = Array.from({ length: 5 }, (_, i) => [r * Math.cos(i * TAU / 5), r * Math.sin(i * TAU / 5)]), key = t => t.reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]).map(v => Math.round(v * 2e3)).join(), seen = new Set([key(first)]), dark = [first];
  let edge = [first];
  for (let n = 1; n < 6; n++) {
    const next = [];
    for (const t of edge) for (let i = 0; i < 5; i++) { const u = t.map(flip(t[i], t[(i + 1) % 5])), k = key(u); if (seen.has(k) || Math.hypot(u[0][0], u[0][1]) > .965) continue; seen.add(k); next.push(u); if (n % 2 === 0) dark.push(u); }
    edge = next;
  }
  return dark;
})();
// 一层铺砌：正中在 (cx, cy)，圆盘半径 r。sway 是平移的幅度，pace 是快慢。返回某一时刻的路径
export function paving({ cx, cy, r: R, sway, pace, least, box: [L, T, W, H] }) {
  return at => {
    // 双曲平移的方向慢慢转，整片同时转动
    const a = sway * Math.sin(at * pace * 7), w = .5 + at * pace * 2.2, ax = a * Math.cos(w), ay = a * Math.sin(w), spin = at * pace, c = Math.cos(spin), s = Math.sin(spin);
    const move = ([x, y]) => { const u = x + ax, v = y + ay, p = 1 + ax * x + ay * y, q = ax * y - ay * x, m = p * p + q * q, X = (u * p + v * q) / m, Y = (v * p - u * q) / m; return [X * c - Y * s, X * s + Y * c]; };
    let d = '';
    for (const t of TILES) {
      const v = t.map(move);
      if (Math.hypot(v[0][0] - v[2][0], v[0][1] - v[2][1]) * R < least || v.every(([x]) => cx + x * R < L) || v.every(([x]) => cx + x * R > W) || v.every(([, y]) => cy + y * R < T) || v.every(([, y]) => cy + y * R > H)) continue;
      d += `M${(cx + v[0][0] * R).toFixed(1)} ${(cy + v[0][1] * R).toFixed(1)}`;
      for (let i = 0; i < 5; i++) {
        const p = v[i], q = v[(i + 1) % 5], D = 2 * (p[0] * q[1] - p[1] * q[0]), to = `${(cx + q[0] * R).toFixed(1)} ${(cy + q[1] * R).toFixed(1)}`;
        if (Math.abs(D) < 1e-6) { d += 'L' + to; continue; }
        const A = p[0] ** 2 + p[1] ** 2 + 1, B = q[0] ** 2 + q[1] ** 2 + 1, r = Math.sqrt(Math.max(0, ((q[1] * A - p[1] * B) / D) ** 2 + ((p[0] * B - q[0] * A) / D) ** 2 - 1)) * R;
        d += r > 2e4 ? 'L' + to : `A${r.toFixed(1)} ${r.toFixed(1)} 0 0 ${D > 0 ? 0 : 1} ${to}`;
      }
      d += 'Z';
    }
    return d;
  };
}
