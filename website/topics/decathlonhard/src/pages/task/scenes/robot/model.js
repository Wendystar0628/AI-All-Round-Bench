// 三个项目并排建在一条街上，镜头在它们之间平移。腾空放慢，重心画成一条黄线：离地那一刻它就定了
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { STUDIO } from '../../../../stage/light.js';
import { clamp, inOut, smooth as ease } from '../../../../stage/math.js';
import { createBike } from './bike.js';
import { createBot, loadBot } from './bot.js';
import { ramps, track, WALL, walls } from './course.js';
import { leapWall, ride, SHAPES, sprint } from './events.js';

const smooth = (x) => ease(clamp(x));
const FLY = 2.5; // 腾空放慢到这么多秒

export default async (s, { say }) => {
  const { scene } = s, leap = await loadBot();
  const sun = s.studio({ ...STUDIO.day, env: 0.55, key: { dir: [-0.5, 1.2, 0.75], color: '#fffaf0', power: 2.4 }, fill: ['#ffffff', '#b3c5ea', 1] });

  /* ---------- 场地 ---------- */
  const at = (x, y = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    scene.add(g);
    return g;
  };
  const venues = { run: at(0), bike: at(18.7), climb: at(37.6 - WALL.x + 0.2, -WALL.y) };
  track(venues.run);
  ramps(venues.bike);
  walls(venues.climb);
  const bots = Object.fromEntries(Object.entries(venues).map(([k, g]) => [k, createBot(s, g)]));
  const events = { run: sprint(bots.run), bike: ride(bots.bike, createBike(venues.bike)), climb: leapWall(bots.climb, leap) };
  const view = { run: { x: 0.95, y: 0.98 }, bike: { x: 18.7 + 1.75, y: 0.98 }, climb: { x: 37.6 + 1.35, y: 0.98 } };

  /* ---------- 重心线 ---------- */
  const lines = new THREE.Group();
  scene.add(lines);
  const line = (color, width, order, dash) => {
    const m = new LineMaterial({ color, linewidth: width, transparent: true, depthTest: false, dashed: !!dash, dashSize: 0.07, gapSize: 0.055, toneMapped: false });
    const l = new Line2(new LineGeometry(), m);
    l.frustumCulled = false;
    l.renderOrder = order;
    lines.add(l);
    return l;
  };
  const plan = line('#24488a', 2, 10, true), rim = line('#1d2c4e', 9.5, 11), gold = line('#ffd22e', 6, 12);
  const disc = (r, color, order) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 36), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, toneMapped: false }));
    m.renderOrder = order;
    lines.add(m);
    return m;
  };
  const dot = [disc(0.092, '#1d2c4e', 14), disc(0.07, '#ffd22e', 15), disc(0.026, '#1d2c4e', 16)];
  const stretch = (l, pts) => {
    l.visible = pts.length > 1;
    if (!l.visible) return;
    l.geometry.dispose();
    l.geometry = new LineGeometry().setPositions(pts.flatMap((p) => [p.x, p.y, p.z]));
    l.computeLineDistances();
  };
  const ghosts = Array.from({ length: 3 }, () => createBot(s, scene, { ghost: true }));

  /* ---------- 状态 ---------- */
  let key = 'run', now, t = 0, speed = {}, shape = null, w = 0, playing = false, wait = 0, looped = true, arcPts = [];
  const offset = new THREE.Vector3(), com = new THREE.Vector3();
  for (const k in events) speed[k] = events[k].speed[2];
  const phase = () => (t < now.t0 ? 'ready' : t < now.t1 ? 'air' : now.ok ? 'ok' : 'miss');
  let told = '';
  const tell = () => {
    const p = phase();
    if (told === key + p + speed[key]) return;
    told = key + p + speed[key];
    say(p, now);
  };
  function chart() {
    now = events[key].plan(speed[key]);
    offset.copy(venues[key].position);
    arcPts = Array.from({ length: 61 }, (_, i) => now.arc((i / 60) * now.last).add(offset));
    if (!now.ok) arcPts = arcPts.filter((p) => p.y > offset.y + (key === 'climb' ? 3 : -0.6) && p.x - offset.x < (now.wall ?? 99));
    // 残影：弧线上的三处
    ghosts.forEach((g, i) => {
      now.put(now.t0 + (now.t1 - now.t0) * [0.02, 0.5, 0.97][i], null, 0);
      g.group.position.copy(offset);
      g.set(bots[key].frame);
    });
  }
  function show() {
    com.copy(now.put(t, SHAPES[shape], w)).add(offset);
    const u = (t - now.t0) / (now.t1 - now.t0), i = Math.floor((clamp(u, 0, now.last) / now.last) * 60);
    const done = u > 0 ? [...arcPts.slice(0, i + 1), ...(u < now.last && i < arcPts.length - (now.ok ? 0 : 1) ? [com] : [])] : [];
    stretch(gold, done);
    stretch(rim, done);
    plan.material.opacity = u < 0 ? 1 : 0.9;
    for (const d of dot) d.position.copy(com), d.quaternion.copy(s.camera.quaternion);
    ghosts.forEach((g, n) => g.show(smooth((u - [0.16, 0.66, 1.2][n]) / 0.16) * (key === 'bike' ? 0 : 1)));
    tell();
  }
  function reset(k = key) {
    chart();
    stretch(plan, arcPts);
    if (k === key) show();
  }
  // 其余两台站在起点
  for (const k of ['climb', 'bike', 'run']) (key = k), chart(), now.put(k === 'climb' ? 0 : now.t0 - 0.9, null, 0);
  reset();
  t = now.t0 + (now.t1 - now.t0) * 0.5;

  /* ---------- 镜头 ---------- */
  const pan = { x: view.run.x, y: view.run.y, i: 0 };
  const lay = () => {
    s.view(s.phone ? { at: [pan.x - 0.15, 0.95, 0], yaw: 0, pitch: 7, tall: 5.4, fov: 22, shift: [0, 4] } : { at: [pan.x, pan.y, 0], yaw: 0, pitch: 6.5, tall: 5.9, fov: 22, shift: [110, -22] });
    s.el.closest('.scene').style.setProperty('--pan', pan.i.toFixed(3));
  };
  s.parallax(2.2);
  sun.reach([pan.x, 0.5, 0], 7.5);

  s.point('com', () => (t > now.t0 && t < now.t1 + 0.3 ? com : null), { follow: s.phone ? [-44, 26] : [-54, 30] });
  // 说明跟着弧线走，每个项目放在空出来的一侧
  const SPOT = { run: [0.6, 60, -118], bike: [0.55, 60, -92], climb: [0.06, -150, -128] };
  const tip = s.point('arc', () => now.arc(SPOT[key][0]).add(offset), { follow: [0, 0] });
  const lean = () => (tip.follow = SPOT[key].slice(1).map((v) => v * s.size.k * (s.phone ? 0.62 : 1)));

  s.onSize(() => (lay(), lean()));

  /* ---------- 拖着机器人沿弧线走 ---------- */
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3(), body = new THREE.Mesh(new THREE.SphereGeometry(0.75), new THREE.MeshBasicMaterial({ visible: false }));
  scene.add(body);
  let grabX = 0;
  s.grab({
    objects: body,
    start(_, ray) {
      playing = looped = false;
      grabX = (ray.ray.intersectPlane(plane, hit)?.x ?? com.x) - com.x;
    },
    move(ray) {
      if (!ray.ray.intersectPlane(plane, hit)) return;
      const x = hit.x - grabX - offset.x, a = now.arc(0).x, b = now.arc(1).x;
      t = now.t0 + (now.t1 - now.t0) * clamp((x - a) / (b - a), -0.1, now.ok ? 1.15 : now.last);
      show();
    },
    end() {
      if (t > now.t0) setTimeout(() => ((playing = true), s.wake()), 500);
    },
  });

  let pace = 1;
  const m = {
    events,
    frame(_, dt) {
      body.position.copy(com);
      if (s.calm) return show(), false;
      if (!playing) {
        if (looped && (wait -= dt) < 0) {
          playing = true;
          if (t >= now.end) t = Math.max(0, now.t0 - 1.1);
        }
        show();
        return looped;
      }
      const T = now.t1 - now.t0, to = t > now.t0 - 0.05 && t < now.t0 + T * now.last ? T / FLY : 1;
      pace += (to - pace) * (1 - Math.exp(-(to < pace ? 40 : 9) * dt));
      t += dt * pace;
      if (t >= now.end) (t = now.end), (playing = false), (wait = 1.6);
      show();
      return true;
    },
    /** 换项目 */
    pick(k) {
      if (k === key) return;
      key = k;
      lean();
      reset();
      t = Math.max(0, now.t0 - 1.1);
      show();
      playing = false;
      wait = 1.1;
      looped = true;
      const from = { ...pan }, i = Object.keys(events).indexOf(k), to = view[k];
      s.tween(1150, (e) => {
        pan.x = from.x + (to.x - from.x) * e;
        pan.i = from.i + (i - from.i) * e;
        lay();
        sun.reach([pan.x, 0.5, 0], 7.5);
      }, inOut);
    },
    /** 起跳前改速度：机器人回到起点，弧线跟着变 */
    speed(v) {
      if (phase() === 'air') return false;
      speed[key] = v;
      playing = looped = false;
      reset();
      t = Math.max(0, now.t0 - (key === 'run' ? 0.62 : 0.5));
      show();
      s.wake();
      return true;
    },
    go() {
      t = Math.max(0, now.t0 - 1.1);
      pace = 1;
      playing = true;
      s.wake();
    },
    shape(name) {
      const from = w, last = shape;
      if (name) (shape = name), s.tween(last === name ? 300 : 380, (e) => (w = last && last !== name ? e : from + (1 - from) * e));
      else s.tween(300, (e) => (w = from * (1 - e)));
      if (t < now.t0 || t > now.t1) m.go();
      s.wake();
    },
    get now() {
      return { key, speed: speed[key], ...now };
    },
    still() {
      t = now.t0 + (now.t1 - now.t0) * 0.5;
      show();
    },
  };
  wait = 1.4;
  return m;
};
