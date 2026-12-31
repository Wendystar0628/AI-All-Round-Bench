// 展示用的变速器内部机构，按齿数和尺寸现场生成。排法是示意，不是题目的参考设计。1 个单位是 100 毫米，轴线沿世界的 X，左进右出。
//   const box = createGearbox([42, 36, 30, 48]);  s.scene.add(box.node);
//   box.set({ modes, angles | turn, cut, shift: (零件) => 沿轴挪开多少, lit: (零件) => 描黄多少, show })
//   box.point(a, r, 朝向)   机器上一点，a 沿轴从正面往后，r 离轴多远，朝向 90 上、0 朝观众、-90 下
import * as THREE from 'three';
import { clamp, lerp } from '../../../../stage/math.js';
import { Part, Cut, matrix, gearShape, willis, planetAngle, ringOffset, TAU, RAD } from './parts.js';
import { GEARS, RING, START as FIRST } from './gears.js';
import { toothLoop, splineLoop, circle, slab, merge, profile, revolve } from './geometry.js';

const MID = 4.4, START = 1.4, PITCH = 1.74;
const M = .05, R = RING;

const pick = (v, part, d) => v === undefined ? d : typeof v === 'function' ? v(part) : typeof v === 'object' ? v[part.name] ?? v[part.group] ?? v[part.kind] ?? v['*'] ?? d : v;

/** sets 是四组太阳轮的齿数 */
export function createGearbox(sets) {
  const node = new THREE.Group(), core = new THREE.Group(), cut = new Cut(), parts = [], by = {};
  core.rotation.y = -Math.PI / 2; core.position.x = -MID; node.add(core); cut.bind(core);
  const part = (name, o = {}) => { const p = new Part(name, { cut, ...o }); core.add(p.node); parts.push(p); return by[name] = p; };
  const wall = k => START + PITCH * k;
  // ── 电机
  const rotor = part('rotor', { kind: 'motor', group: 'motor', a: .17 });
  rotor.turned(profile([0, .96, 1.78, 2.26], [.4, .54, .5, 1.8], [.34, .6, .4, .74]), 'steel', { n: 96 });
  rotor.many(new THREE.BoxGeometry(.05, .16, .97), 'steel3', Array.from({ length: 24 }, (_, i) => { const c = i / 24 * TAU; return matrix(2.225 * Math.cos(c), 2.225 * Math.sin(c), -.48, c); }), { clip: true });

  // ── 轴。shaft1 是输入轴，shaft5 是输出轴
  const dot = new THREE.CircleGeometry(.055, 20);
  const input = part('shaft1', { kind: 'shaft', group: 'input' });
  input.add(slab(splineLoop(24, .28, .32), [], -.45, .4), 'steel');
  input.add(revolve(profile([-.06, .05, 0, .36], [.04, .3, 0, .42], [.3, START + .75, 0, .5])), 'steel', { edges: false });
  for (let k = 1; k < 4; k++) part('shaft' + (k + 1), { kind: 'shaft', a: wall(k - 1) + .8 }).add(revolve(profile([0, PITCH - .05, 0, .5]), 64), 'steel', { edges: false });
  const output = part('shaft5', { kind: 'shaft', group: 'output', a: wall(3) + .8 });
  output.add(revolve(profile([0, .7, 0, .5], [.7, 8.86 - wall(3) - .8, 0, .6]), 64), 'steel', { edges: false });
  output.add(slab(splineLoop(36, .52, .57), [circle(.2, 32)], 8.85 - wall(3) - .8, .6), 'steel');
  // 白点，看得出轴在转
  for (const [p, a, r] of [[input, -.456, .18], [output, 0, 0]]) if (r) p.many(dot, 'white', [matrix(r, 0, -a)]);

  // ── 轴承
  const ball = new THREE.SphereGeometry(1, 20, 14);
  for (const [name, a, r0, r1] of [['bearing1', 1.16, .5, .98], ['bearing2', 8.44, .6, .98]]) {
    const b = part(name, { kind: 'bearing', group: 'bearings', a }), mid = (r0 + r1) / 2, q = (r1 - r0) * .27;
    b.turned(profile([0, .22, r0, r0 + .12], [0, .22, r1 - .12, r1]), 'steel');
    b.many(ball, 'steel2', Array.from({ length: 11 }, (_, i) => matrix(mid * Math.cos(i / 11 * TAU), mid * Math.sin(i / 11 * TAU), -.11, 0, [q, q, q])));
  }

  // ── 四组齿轮，每组带一只制动器和一只离合器
  const stages = sets.map((S, k) => {
    const P = (R - S) / 2, n = (S + R) % 4 || S > 40 ? 3 : 4, a = START + PITCH * k, id = k + 1, rs = S * M / 2, rp = P * M / 2, rc = rs + rp, group = 'gear' + id, w = .54;
    const at = Array.from({ length: n }, (_, i) => i / n * TAU);
    const sun = part('sun' + id, { kind: 'sun', group, a: a + .18 });
    sun.add(gearShape(S, M, { w, bore: .48 }), 'steel2');
    const planets = at.map((c, i) => { const p = part('planet' + id + '.' + (i + 1), { kind: 'planet', group, a: a + .18 }); p.add(gearShape(P, M, { w, bore: .15 }), 'steel'); return p; });
    // 架子：前面一只带臂的薄板，后面一整片，中间用销子连着
    const carrier = part('carrier' + id, { kind: 'carrier', group, a });
    const arm = at.map(c => slab([[0, -.13], [rc, -.16], [rc, .16], [0, .13]].map(([x, y]) => [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c)]), [], .07, .07));
    const boss = at.map(c => slab(circle(.24, 32, rc * Math.cos(c), rc * Math.sin(c)), [], .06, .09));
    carrier.add(merge([slab(circle(.74, 48), [circle(.56, 48)], .07, .07), ...at.map(c => slab([[.6, -.12], [rc, -.15], [rc, .15], [.6, .12]].map(([x, y]) => [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c)]), [], .07, .07)), ...boss]), 'steel3');
    carrier.add(merge(at.map(c => slab(circle(.13, 24, rc * Math.cos(c), rc * Math.sin(c)), [], .05, .75))), 'steel2', { edges: false });
    carrier.add(revolve(profile([.77, .87, .5, 1.5], [.87, 1.42, .5, .64], [.87, 1.36, 1.1, 1.19]), 72), 'steel3', { edges: false });
    // 外圈，往后伸成离合器的外鼓
    const ring = part('ring' + id, { kind: 'ring', group, a });
    const turn = ringOffset(P, R), teeth = toothLoop(R, M, { internal: true, turn });
    ring.add(slab(circle(2, 144), [teeth], .18, w), 'steel2', { clip: true, angle: 40 });
    ring.cap(profile([.18, .18 + w, 1.8, 2]), 'steel2');
    ring.turned(profile([.18 + w - .01, 1.54, 1.9, 2], [1.46, 1.54, .66, 2], [1.46, 1.56, .66, .78]), 'steel2');
    ring.many(new THREE.BoxGeometry(.05, .1, 1.3), 'steel3', Array.from({ length: 36 }, (_, i) => { const c = i / 36 * TAU; return matrix(2.01 * Math.cos(c), 2.01 * Math.sin(c), -.86, c); }), { clip: true });

    // 一叠摩擦片：青铜片和钢片一片隔一片，旁边一只活塞
    const pack = (kind, { a0, r0, r1, n: count, step, flip, inner, outer }) => {
      const name = kind + id, plates = part(name, { kind, group: name, a: a + a0 }), piston = part(name + '.piston', { kind: 'piston', group: name, a: a + a0 });
      const thick = step * .56, b = new Part(name + '.steel', { cut, kind }), im = [];
      plates.node.add(b.node); plates.steel = b;
      for (const [who, tone, x0, x1, num] of [[plates, 'bronze', r0, r1 - .07, count], [b, 'steel3', r0 + .07, r1, count + 1]]) {
        const prof = profile([0, thick, x0, x1]);
        const mesh = who.many(revolve(prof, 72), tone, Array.from({ length: num }, () => matrix()), { clip: true });
        const cap = new THREE.InstancedMesh(new THREE.PlaneGeometry(x1 - x0, thick).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, -thick / 2), who.material(tone, { side: THREE.DoubleSide, rough: 1 }), num * 2);
        cap.frustumCulled = false; cap.receiveShadow = true; who.node.add(cap); im.push([mesh, cap, num]);
      }
      const len = step * (count * 2 + 1);
      const px = flip ? -.13 : len + .03;
      piston.turned(profile([px, px + .1, r0 + .1, r1 - .1], flip ? [px - .06, px + .02, r0 + .1, r0 + .2] : [px + .08, px + .16, r0 + .1, r0 + .2]), 'steel', { turning: kind === 'clutch' });
      // 顶住片子另一头的环
      const stop = flip ? len + .01 : -.07;
      plates.turned(profile([stop, stop + .06, r0 + .16, r1 + .02]), 'steel2', { turning: false });
      const m = new THREE.Matrix4(), e = new THREE.Quaternion(), axis = new THREE.Vector3(0, 0, 1), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
      let last;
      // press 1 贴紧，0 松开。贴紧时片子靠到 stop 那一头
      plates.press = (press, x0 = 0) => {
        const key = press.toFixed(4) + '|' + cut.from + '|' + cut.to; if (key === last) return; last = key;
        const s = lerp(step, step * .62, press), start = flip ? len - s * (count * 2 + 1) : 0;
        im.forEach(([mesh, cap, num], kind) => {
          for (let i = 0; i < num; i++) {
            const z = -(start + s * (i * 2 + (kind ? 0 : 1)) + (s - thick) / 2);
            mesh.setMatrixAt(i, m.makeTranslation(0, 0, z));
            [cut.from, cut.to].forEach((q, j) => cap.setMatrixAt(i * 2 + j, m.compose(v.set(0, 0, z), e.setFromAxisAngle(axis, q * RAD), one)));
          }
          mesh.instanceMatrix.needsUpdate = cap.instanceMatrix.needsUpdate = true;
        });
        piston.push = (flip ? 1 : -1) * (len - s * (count * 2 + 1) + .03 * press);
      };
      plates.caps2 = im.map(x => x[1]);
      return plates;
    };
    const brake = pack('brake', { a0: .24, r0: 2.03, r1: 2.84, n: 7, step: .068, flip: true });
    const clutch = pack('clutch', { a0: .93, r0: 1.2, r1: 1.89, n: 3, step: .052, flip: false });
    return { S, P, n, a, rc, at, sun, planets, carrier, ring, brake, clutch };
  });

  // 行星轮的衬套、行星架的止推垫、轴承的保持架，锡青铜
  for (const p of parts) {
    const c = p.kind === 'planet' ? [-.012, .06, .12, .215] : p.kind === 'carrier' ? [.03, .16, .5, .565] : p.kind === 'bearing' ? [-.01, .05, .7, .79] : null;
    if (c) p.add(revolve(profile(c), 48), 'copper', { edges: false, clip: p.kind === 'bearing' });
  }
  parts.forEach((p, i) => { p.index = i; });

  // 动力走过的零件。modes 是四组的状态，见 GEARS
  const route = modes => {
    const on = { shaft1: 1 };
    modes.forEach((m, k) => { const i = k + 1; Object.assign(on, { ['sun' + i]: 1, ['carrier' + i]: 1, ['shaft' + (i + 1)]: 1 }); if (m < .5) for (const p of stages[k].planets) on[p.name] = 1; else Object.assign(on, { ['clutch' + i]: 1, ['ring' + i]: 1 }); });
    return on;
  };
  // 各构件相对输入轴的转速
  const speeds = modes => { let w = 1; return stages.map((s, k) => { const sun = w, ring = w * modes[k], out = w = willis(s.S, R, sun, ring); return [sun, ring, out]; }); };

  function set(o = {}) {
    const { cut: open = 1, wedge, modes = GEARS[FIRST - 1], turn = 0, angles, press = {} } = o;
    const [w0, w1] = wedge ?? (open <= 1 ? [lerp(38, -20, open), lerp(38, 96, open)] : [lerp(-20, -90, open - 1), lerp(96, 90, open - 1)]);
    cut.set(w0, w1);
    const rot = angles ?? [turn, ...speeds(modes).flatMap(v => v.map(x => x * turn))];
    const ang = { shaft1: rot[0], rotor: rot[0] };
    stages.forEach((s, k) => {
      const [sun, ring, out] = rot.slice(1 + k * 3, 4 + k * 3), i = k + 1;
      Object.assign(ang, { ['sun' + i]: sun, ['ring' + i]: ring, ['carrier' + i]: out, ['shaft' + (i + 1)]: out, ['brake' + i]: ring, ['clutch' + i]: out, ['clutch' + i + '.piston']: ring });
      s.planets.forEach((p, j) => { const c = out + s.at[j]; ang[p.name] = planetAngle(s.S, s.P, sun, c); p.node.position.x = s.rc * Math.cos(c); p.node.position.y = s.rc * Math.sin(c); });
      const m = modes[k], pb = pick(press, s.brake, 1 - clamp(m * 1.7)), pc = pick(press, s.clutch, clamp((m - .4) / .6));
      s.brake.press(pb); s.clutch.press(pc);
    });
    for (const p of parts) {
      const s = { lit: pick(o.lit, p, 0), fade: pick(o.fade, p, 0), shift: pick(o.shift, p, 0) + (p.push ?? 0), angle: ang[p.name] ?? 0, show: pick(o.show, p, true) !== false };
      if (p.kind === 'planet') { const { x, y } = p.node.position; p.look(s); p.node.position.x = x; p.node.position.y = y; }
      else p.look(s);
      if (p.steel) { p.steel.look({ ...s, shift: 0, angle: p.kind === 'brake' ? 0 : ang['ring' + p.name.slice(-1)] ?? 0 }); for (const c of p.caps2) c.visible = cut.open; }
    }
    core.updateWorldMatrix(true, false); cut.update();
    return box;
  }
  const tmp = new THREE.Vector3();
  const box = { node, core, parts, by, stages, cut, set, route, speeds,
    // 机器上一点在世界里的位置：a 沿轴从正面往后，r 离轴多远，deg 朝哪边（0 朝观众，90 朝上，-90 朝下）
    point: (a, r = 0, deg = 90) => core.localToWorld(tmp.set(r * Math.cos(deg * RAD), r * Math.sin(deg * RAD), -a)).clone() };
  return box;
}
