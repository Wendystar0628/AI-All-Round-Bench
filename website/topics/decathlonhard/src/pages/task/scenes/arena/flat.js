// 两项共用：配色、缓动和镜头。只用二维画布 g
// 镜头 { x, y, s }：画面中心对着场景里的哪一点，一个场景单位合几个像素。看得见的范围放在 { cx, cy, x0, y0, x1, y1 } 里，不给就是整幅
export const INK = '#16223A', YEL = '#FFDE57';
// 0 本方，1 对手。tile 是地砖的主副色，main、soft 是机器人、塔和艇的深色和亮色
export const TEAM = [{ tile: ['#279CED', '#77BFFA'], main: '#1650BE', soft: '#8FCBFF' }, { tile: ['#F07813', '#FEAA77'], main: '#D64700', soft: '#FFC591' }];
export const SCREEN = { cx: 960, cy: 540, x0: 0, y0: 0, x1: 1920, y1: 1080 };

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
export const ease = x => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); };
export const out = x => 1 - (1 - clamp(x)) ** 3;
export const mix = (a, b, k) => Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * k) : a + (b - a) * k;
export const turn = (a, b, k = 1) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

// 场景里的一块范围恰好放进画面，四周留 m 像素
export const fit = (x0, y0, x1, y1, m = 0, w = 1920, h = 1080) => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: Math.min((w - 2 * m) / (x1 - x0), (h - 2 * m) / (y1 - y0)) });
export const project = (cam, v = SCREEN) => (x, y) => [v.cx + (x - cam.x) * cam.s, v.cy + (y - cam.y) * cam.s];

export const poly = (g, pts) => { g.beginPath(); for (const p of pts) g.lineTo(p[0], p[1]); g.closePath(); };
export const round = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
export const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 7); };
// 对象上的圈：黄圈点名，深色细边托住
export const halo = (g, x, y, r, k = 1, color = YEL, w = 7) => { if (k <= 0) return; g.save(); g.globalAlpha *= clamp(k); for (const [q, c] of [[w + 5, INK], [w, color]]) { g.lineWidth = q; g.strokeStyle = c; disc(g, x, y, r * (1.35 - .35 * out(k))); g.stroke(); } g.restore(); };
