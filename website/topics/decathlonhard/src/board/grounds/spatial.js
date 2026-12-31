// 三维运动重建：一条空间轨迹，和它在三个坐标面上的投影。点沿轨迹走，三条投影线跟着走，整个坐标架很慢地左右转
const OX = 1690, OY = 700, SIZE = 600, GRID = 5;

export default (kit, layer, { c }) => {
  const node = kit.layer(layer, `<path data-n="face" fill="${c.face}"/><path data-n="grid" fill="none" stroke="${c.line}" stroke-width="1"/><path data-n="axis" fill="none" stroke="${c.main}" stroke-width="1.6"/>`
    + `<path data-n="shadow" fill="none" stroke="${c.line}" stroke-width="1.6"/><path data-n="curve" fill="none" stroke="${c.accent}" stroke-width="1.6"/><path data-n="drop" fill="none" stroke="${c.main}" stroke-width="1.6" stroke-dasharray="7 7"/>`
    + `<circle data-n="p" r="5" fill="${c.dot}"/>` + `<circle data-n="q" r="3.5" fill="${c.dot}"/>`.repeat(3));
  // 轨迹：绕一圈，高度起伏两次。坐标都在 0 到 1
  const path = u => { const a = u * Math.PI * 2; return [.5 + .36 * Math.cos(a), .5 + .36 * Math.sin(a), .5 + .26 * Math.sin(2 * a + .7)]; };
  const loop = Array.from({ length: 97 }, (_, i) => path(i / 96)), walls = [p => [p[0], p[1], 0], p => [p[0], 0, p[2]], p => [0, p[1], p[2]]];
  return {
    render(at) {
      // 斜看下去的平行投影，方位角在 45 度左右摆 5 度
      const yaw = (45 + 5 * Math.sin(at * Math.PI * 2 / 48)) * Math.PI / 180, dx = [Math.sin(yaw), .5 * Math.cos(yaw)], dy = [-Math.cos(yaw), .5 * Math.sin(yaw)];
      const P = ([x, y, z]) => `${(OX + SIZE * (x * dx[0] + y * dy[0])).toFixed(1)} ${(OY + SIZE * (x * dx[1] + y * dy[1] - z * .78)).toFixed(1)}`, seg = (a, b) => `M${P(a)}L${P(b)}`;
      let grid = '';
      for (let i = 1; i <= GRID; i++) { const v = i / GRID; grid += seg([v, 0, 0], [v, 1, 0]) + seg([0, v, 0], [1, v, 0]) + seg([v, 0, 0], [v, 0, 1]) + seg([0, 0, v], [1, 0, v]) + seg([0, v, 0], [0, v, 1]) + seg([0, 0, v], [0, 1, v]); }
      node.$('face').setAttribute('d', `M${loop.map(p => P(walls[0](p))).join('L')}Z`);
      node.$('grid').setAttribute('d', grid);
      node.$('axis').setAttribute('d', seg([0, 0, 0], [1.12, 0, 0]) + seg([0, 0, 0], [0, 1.12, 0]) + seg([0, 0, 0], [0, 0, 1.12]));
      node.$('shadow').setAttribute('d', walls.map(w => `M${loop.map(p => P(w(p))).join('L')}`).join(''));
      node.$('curve').setAttribute('d', `M${loop.map(P).join('L')}`);
      const p = path(.12 + at / 150), feet = walls.map(w => w(p)), put = (n, q) => { const [x, y] = P(q).split(' '); n.setAttribute('cx', x); n.setAttribute('cy', y); };
      node.$('drop').setAttribute('d', feet.map(f => seg(p, f)).join(''));
      put(node.$('p'), p); node.$$('q').forEach((n, i) => put(n, feet[i]));
    },
  };
};
