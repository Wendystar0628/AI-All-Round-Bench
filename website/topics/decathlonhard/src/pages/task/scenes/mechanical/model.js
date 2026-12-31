// 变速器的 3D 场景。live.js 通过返回的几个方法操作它
import { createGearbox } from './gearbox.js';
import { GEARS, SETS, START } from './gears.js';

export default async (s) => {
  const { THREE, scene } = s;
  const light = s.studio();
  light.reach([0, 0, 0], 6.5);
  let sets = [...SETS], box = createGearbox(sets), goal = GEARS[START - 1], open = 0, sweep = 2;
  const modes = [...goal], angles = Array(13).fill(0);
  scene.add(box.node);

  // 整机空间：一圈细线框，零件再加大也不能出去
  const room = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(10.1, 5.9, 5.9)), new THREE.LineDashedMaterial({ color: '#4f80d0', dashSize: 0.16, gapSize: 0.1, transparent: true }));
  room.computeLineDistances();
  room.position.set(0.12, 0, 0);
  scene.add(room);

  const base = () => (s.phone ? 13.4 : 12.9);
  function zoom() {
    s.home.tall = base() * (1 + 0.3 * open);
  }
  s.onSize(() => {
    s.view(s.phone ? { at: [0.1, -0.1, 0], yaw: -36, pitch: 20, fov: 16, tall: 13.4, shift: [0, -34] } : { at: [0.1, 0, 0], yaw: -35, pitch: 19, fov: 15, tall: 12.9, shift: [246, -108] });
    zoom();
  });
  s.orbit({ yaw: [-78, 12], pitch: [2, 46] });
  s.parallax(2);

  // 拆开：四组齿轮沿轴拉开，每组里的片子、外圈和行星架再错开
  const inner = { brake: -0.5, piston: 0, ring: 0.05, planet: -0.12, carrier: 0.42, sun: -0.3, clutch: 0.62, shaft: 0.1, bearing: 0, motor: 0 };
  const shift = (p) => {
    const k = p.group === 'motor' ? -1 : p.kind === 'shaft' ? Number(p.name.at(-1)) - 2 : p.name === 'bearing1' ? -0.72 : p.name === 'bearing2' ? 4 : Number(/\d/.exec(p.group ?? '')?.[0] ?? 1) - 1;
    return open * ((k - 1.5) * 0.98 + (p.kind === 'piston' ? inner[p.name.startsWith('brake') ? 'brake' : 'clutch'] * 1.25 : (inner[p.kind] ?? 0)));
  };
  // 动力从左走到右：sweep 是走到哪里，走过的零件亮一下
  const lit = (p) => {
    if (sweep >= 2 || !route[p.name]) return 0;
    const d = sweep * 1.5 - 0.12 - p.a / 9;
    return d > 0 && d < 0.42 ? Math.sin((d / 0.42) * Math.PI) : 0;
  };
  let route = box.route(goal);
  const speeds = () => [1, ...box.speeds(modes).flat()];

  // 四组的标牌接到各自正在压紧的那一叠片子上
  for (let k = 0; k < 4; k++) {
    s.point(`unit${k + 1}`, () => {
      const st = box.stages[k], clutch = modes[k] > 0.5, a = st.a + (clutch ? 1.12 : 0.5);
      const p = box[clutch ? 'by' : 'by'][(clutch ? 'clutch' : 'brake') + (k + 1)];
      return box.point(a + shift(p), clutch ? 1.5 : 2.62, clutch ? -26 : -34);
    });
  }
  s.point('room', () => (open > 0.4 ? null : room.localToWorld(new THREE.Vector3(2.6, 2.95, -2.95))));

  return {
    frame(_, dt) {
      let moving = false;
      modes.forEach((m, k) => {
        const d = goal[k] - m;
        if (Math.abs(d) > 0.001) modes[k] = m + Math.sign(d) * Math.min(Math.abs(d), dt * 2.4);
      });
      if (sweep < 2) sweep += dt * 0.85;
      if (!s.calm) {
        const v = speeds();
        for (let i = 0; i < 13; i++) angles[i] += v[i] * dt * 1.5;
        moving = true;
      }
      room.material.opacity = 0.75 * Math.max(0, 1 - open * 2.4);
      box.set({ modes, angles, shift, lit });
      return moving;
    },
    gear(next) {
      goal = next;
      route = box.route(goal);
      if (s.calm) modes.splice(0, 4, ...goal);
      else sweep = 0;
      s.wake();
    },
    /** 换一组太阳轮的齿数，整台重做 */
    teeth(next) {
      sets = [...next];
      const old = box;
      box = createGearbox(sets);
      scene.remove(old.node);
      old.node.traverse((o) => (o.geometry?.dispose(), [].concat(o.material ?? []).forEach((m) => m.dispose())));
      scene.add(box.node);
      s.wake();
    },
    open(on) {
      const from = open;
      return s.tween(900, (k) => {
        open = from + ((on ? 1 : 0) - from) * k;
        zoom();
      }, (x) => 1 - (1 - x) ** 3);
    },
  };
};
