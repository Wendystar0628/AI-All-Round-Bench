// 棋盘场景：盘上的棋、悬在上面的推演树、每一路末端的形势条
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { t as say } from '../../../../core/index.js';
import { clamp, inOut, layer, lerp, out, rng } from '../draw.js';
import { HIGH, SIDE, THICK, goban, spot } from './goban.js';

const RISE = 2.85, TWIGS = 6;

export default async (s, { onGrow, first }) => {
  const { THREE, scene, camera, renderer } = s;
  const light = s.studio({
    sky: ['#eef4ff', 0.8], horizon: ['#e8effb', 0.8], floor: ['#e9d3b0', 0.5], env: 0.42,
    panels: [{ dir: [-0.6, 1, -0.38], along: [1, 0, 0.6], size: [0.34, 0.2], power: 9, soft: 0.12 }, { dir: [1, 0.5, 0.8], along: [0, 1, 0], size: [0.7, 0.3], power: 1.2, soft: 0.4 }],
    key: { dir: [-20, 34, -13], color: '#fff8ec', power: 2.5 }, fill: ['#ffffff', '#e8cfa6', 1.1],
  });
  light.reach([0, 0, 0], 17);
  light.key.shadow.radius = 7;
  const board = goban(s), set = board.set(361, true), air = board.set(40, false);
  s.floor({ y: -THICK, shade: 0.2, contact: 0.62, size: [38, 38], height: 5, blur: 3.4, color: '#23428f' });
  renderer.shadowMap.autoUpdate = false;
  const dusk = () => (renderer.shadowMap.needsUpdate = true);

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), size = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const place = (mesh, i, x, y, z, k = 1, turn = 0) => mesh.setMatrixAt(i, m.compose(pos.set(x, y, z), q.setFromAxisAngle(Y, turn), size.set(k, k, k)));

  /* ---------- 盘上的棋 ---------- */
  const stones = new Map(); // 交叉点 → { c, k 落到第几成, goal, wait }
  let still = false, last = null;
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ffde57', toneMapped: false }), ring = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.27, 40).rotateX(-Math.PI / 2), ringMat);
  const spotRing = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.56, 48).rotateX(-Math.PI / 2), ringMat), wave = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffde57', transparent: true, toneMapped: false }));
  const ghost = { b: new THREE.Mesh(board.shape, board.skin.b.clone()), w: new THREE.Mesh(board.shape, board.skin.w.clone()) };
  for (const c of 'bw') Object.assign(ghost[c].material, { transparent: true, opacity: 0.6 }), (ghost[c].visible = false), scene.add(ghost[c]);
  ring.visible = spotRing.visible = wave.visible = false;
  spotRing.position.y = wave.position.y = 0.012;
  scene.add(ring, spotRing, wave);
  function lay(dt) {
    if (still) return false;
    const n = { b: 0, w: 0 };
    let moving = false;
    for (const [p, o] of stones) {
      if (o.wait > 0) (o.wait -= dt), (moving = true);
      else if (o.k !== o.goal) (o.k = clamp(o.k + (dt / 0.26) * Math.sign(o.goal - o.k))), (moving = true);
      if (!o.k && !o.goal) { stones.delete(p); continue; }
      if (!o.k) continue;
      const [x, z] = spot(p);
      place(set[o.c], n[o.c]++, x, HIGH / 2 + (o.goal ? 2.4 * (1 - o.k) ** 2 : 0), z, Math.min(1, o.k * 1.8), p * 2.4);
    }
    for (const c of 'bw') (set[c].count = n[c]), (set[c].instanceMatrix.needsUpdate = true);
    const o = stones.get(last);
    ring.visible = !!o && o.k === 1;
    if (o) ring.position.set(spot(last)[0], HIGH + 0.012, spot(last)[1]);
    still = !moving;
    dusk();
    return true;
  }

  /* ---------- 推演树 ---------- */
  const line = (count, color, width, opacity = 1) => {
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(new Float32Array(count * 6));
    const o = new LineSegments2(geometry, new LineMaterial({ color, linewidth: width, transparent: opacity < 1, opacity, toneMapped: false }));
    o.frustumCulled = false;
    o.width = width;
    o.at = 0;
    o.data = geometry.attributes.instanceStart.data;
    scene.add(o);
    return o;
  };
  const trunk = line(60, '#1f56e0', 5), limb = line(240, '#4f86ea', 2.4), twig = line(1600, '#6d9bee', 1.3, 0.75), lines = [trunk, limb, twig];
  const tips = board.many(200, new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshBasicMaterial({ color: '#5a8ff0', toneMapped: false }), false);
  const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), ringMat);
  pulse.visible = false;
  scene.add(pulse);
  const over = layer(s.el.querySelector('.stage-frame'), `0 0 ${s.size.fw} ${s.size.fh}`, '', 'gm-bars');
  let plan = null, grow = 0, goal = 0, small = 1, waiting = null, beat = 0;

  // 两手之间的一段弯：先直着往上，再横过去
  const along = (a, b, k, to) => {
    const u = 1 - k, x = u * u * (1 + 2 * k), y1 = lerp(a[1], b[1], 0.55), y2 = lerp(a[1], b[1], 0.45);
    to[0] = x * a[0] + (1 - x) * b[0];
    to[2] = x * a[2] + (1 - x) * b[2];
    to[1] = u ** 3 * a[1] + 3 * u * u * k * y1 + 3 * u * k * k * y2 + k ** 3 * b[1];
    return to;
  };
  const A = [0, 0, 0], B = [0, 0, 0];
  const stroke = (o, a, b, k, steps) => {
    const d = o.data.array;
    along(a, b, 0, A);
    for (let i = 1; i <= steps; i++) {
      along(a, b, (k * i) / steps, B);
      if (o.at * 6 + 6 > d.length) return;
      d.set(A, o.at * 6);
      d.set(B, o.at++ * 6 + 3);
      A[0] = B[0]; A[1] = B[1]; A[2] = B[2];
    }
  };
  function dress(next) {
    plan = next;
    const rand = rng(plan.nodes.length * 91 + plan.nodes[0].p);
    for (const n of plan.nodes) {
      const [x, z] = spot(n.p);
      Object.assign(n, { x, z, q: [0, 0, 0], twigs: Array.from({ length: TWIGS }, (_, i) => { const a = ((i + rand()) / TWIGS) * 6.283, d = 1.5 + rand() * 2.1; return { x: clamp(Math.round(x + Math.cos(a) * d), -9, 9), z: clamp(Math.round(z + Math.sin(a) * d), -9, 9), phase: rand(), rate: 0.13 + rand() * 0.08 }; }) });
    }
    over.innerHTML = plan.leaves.map((n) => {
      const [w, h] = n.main ? [122, 30] : [70, 15];
      return `<g data-n="bar">${n.main ? `<rect x="${-w / 2 - 5}" y="${-h - 5}" width="${w + 10}" height="${h + 10}" fill="#ffde57"/>` : ''}<rect x="${-w / 2}" y="${-h}" width="${w}" height="${h}" fill="#fff" stroke="#16223a" stroke-width="${n.main ? 0 : 1.5}"/><rect data-n="black" x="${-w / 2}" y="${-h}" height="${h}" fill="#16223a"/>${n.main ? `<text x="${-w / 2 + 8}" y="-8" fill="#fff">${say('task.game.b')}</text><text x="${w / 2 - 8}" y="-8" text-anchor="end">${say('task.game.w')}</text>` : ''}</g>`;
    }).join('');
    plan.bars = over.$$('bar');
    plan.blacks = over.$$('black');
  }
  const foot = [0, 0, 0];
  function climb(t, dt) {
    if (waiting && grow <= 0) (dress(waiting), (waiting = null), (goal = 5.2), (beat = 0));
    const was = grow;
    grow = s.calm ? goal : clamp(grow + Math.sign(goal - grow) * dt * (goal > grow ? 3.6 : 16), 0, goal > grow ? goal : 9);
    if (s.calm && waiting) return climb(t, 0);
    const n = { b: 0, w: 0 };
    let dots = 0;
    for (const o of lines) o.at = 0;
    if (plan && grow > 0) {
      const k = s.size.k;
      for (const o of lines) o.material.linewidth = o.width * Math.max(0.7, k);
      for (const a of plan.nodes) {
        const u = inOut(clamp(grow - a.level + 1)), from = a.up ? a.up.q : ((foot[0] = a.x), (foot[1] = 0.05), (foot[2] = a.z), foot);
        const to = [a.x, a.level * RISE + (s.calm ? 0 : 0.1 * Math.sin(t * 0.9 + a.level * 1.3 + a.x)), a.z];
        along(from, to, u, a.q);
        a.u = u;
        if (u <= 0) continue;
        stroke(a.main ? trunk : limb, from, to, u, 12);
        place(air[a.color], n[a.color]++, ...a.q, clamp(u * 1.5), a.p);
        // 每一手周围不断长出又收回的变化
        const open = out(clamp(grow - a.level - 0.1));
        if (open > 0) for (const w of a.twigs) {
          const c = s.calm ? 0.5 : (t * w.rate + w.phase) % 1, e = out(clamp(c / 0.22)) * (1 - inOut(clamp((c - 0.72) / 0.28))) * open;
          if (e < 0.03) continue;
          stroke(twig, a.q, [w.x, (a.level + 0.8) * RISE, w.z], e, 7);
          place(tips, dots++, A[0], A[1], A[2]);
        }
      }
      plan.leaves.forEach((a, i) => {
        const e = out(clamp(grow - a.level - 0.15)), [x, y] = s.project([a.q[0], a.q[1] + 0.35, a.q[2]]), w = a.main ? 122 : 70;
        plan.bars[i].setAttribute('transform', `translate(${x.toFixed(1)},${(y - (a.main ? 14 : 9) * small).toFixed(1)}) scale(${(e * small).toFixed(3)},${e > 0 ? small : 0})`);
        plan.blacks[i].setAttribute('width', (w * lerp(0.5, a.value + (s.calm ? 0 : 0.02 * Math.sin(t * 1.1 + i * 2)), e)).toFixed(1));
      });
    }
    over.style.visibility = plan && grow > 0 ? '' : 'hidden';
    for (const o of lines) (o.geometry.instanceCount = o.at), (o.visible = o.at > 0), (o.data.needsUpdate = true);
    for (const c of 'bw') (air[c].count = n[c]), (air[c].instanceMatrix.needsUpdate = true);
    tips.count = dots;
    tips.instanceMatrix.needsUpdate = true;
    // 看完一路，把结果送回盘上的那一点
    const root = plan?.nodes[0], full = !!plan && grow >= 5;
    spotRing.visible = !!root && grow > 0;
    if (root) spotRing.position.set(root.x, 0.012, root.z), wave.position.set(root.x, 0.013, root.z);
    beat = full ? beat + dt * 0.42 : 0;
    const run = clamp((beat % 1) / 0.62), hit = clamp(((beat % 1) - 0.62) / 0.3);
    pulse.visible = full && !s.calm && run > 0 && run < 1;
    if (pulse.visible) {
      const path = plan.nodes.filter((a) => a.main), at = (1 - inOut(run)) * path.length, i = Math.min(path.length - 1, Math.floor(at));
      pulse.position.fromArray(along(i ? path[i - 1].q : [root.x, 0.05, root.z], path[i].q, at - i, B));
    }
    wave.visible = full && hit > 0 && hit < 1;
    wave.scale.setScalar(0.5 + 1.1 * out(hit));
    wave.material.opacity = 1 - hit;
    if (Math.ceil(was) !== Math.ceil(grow) || !dt) onGrow(clamp(Math.floor(grow), 0, 4), plan?.nodes.length ?? 0);
  }

  const when = (fn) => () => (plan && grow > 4.4 ? fn() : null);
  const end = () => plan.nodes.filter((a) => a.main).at(-1), other = () => plan.nodes.find((a) => !a.main && !a.up && a.kids) ?? plan.nodes.find((a) => !a.main);
  const tags = {};
  tags.spot = s.point('spot', when(() => new THREE.Vector3(plan.nodes[0].x, 0, plan.nodes[0].z)), { follow: [58, 8] });
  tags.value = s.point('value', when(() => new THREE.Vector3(end().q[0], end().q[1] + 0.35, end().q[2])), { follow: [104, -29] });
  tags.search = s.point('search', when(() => new THREE.Vector3(...other().q)), { follow: [58, 0] });

  s.onSize(() => {
    s.view(s.phone ? { at: [0, 0, 0], yaw: 30, pitch: 36, fov: 22, tall: 33.5, shift: [0, 31] } : { at: [0, 0, 0], yaw: 30, pitch: 33, fov: 22, tall: 32.4, shift: [246, 130] });
    over.setAttribute('viewBox', `0 0 ${s.size.fw} ${s.size.fh}`);
    small = s.phone ? 0.6 : 1;
    const at = (x, y) => [x * s.size.k, y * s.size.k];
    tags.spot.follow = s.phone ? at(43, 18) : at(58, 8);
    tags.value.follow = s.phone ? at(76, -18) : at(110, -29);
    tags.search.follow = s.phone ? at(50, 14) : at(58, 18);
  });
  s.orbit({ yaw: [-12, 72], pitch: [18, 88] });

  /* ---------- 指着哪个交叉点 ---------- */
  const ray = new THREE.Raycaster(), flat = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  const cross = (e) => {
    const r = s.canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
    if (!ray.ray.intersectPlane(flat, hit)) return null;
    const c = Math.round(hit.x) + 9, w = Math.round(hit.z) + 9, p = w * 19 + c;
    return c >= 0 && w >= 0 && c < 19 && w < 19 && !stones.get(p)?.goal ? p : null;
  };

  const own = {
    still() {
      own.show(...first);
      own.tree(null);
      grow = 0;
    },
    frame(t, dt) {
      const a = lay(dt);
      climb(t, dt);
      return a || !s.calm;
    },
    /** 换成 grid 这一盘，最后一手是 at。order 是落子的先后，前 ready 手已经在盘上，后面的一颗颗落下 */
    show(grid, at, order, ready = 0) {
      const seen = new Set();
      grid.forEach((c, p) => {
        if (!c) return;
        seen.add(p);
        const o = stones.get(p);
        if (o && o.c === c) o.goal = 1;
        else {
          const i = order ? order.indexOf(p) - ready : 0; // 不在 order 里的已经在盘上
          stones.set(p, { c, k: s.calm || i < 0 ? 1 : 0, goal: 1, wait: i * 0.16 });
        }
      });
      for (const [p, o] of stones) if (!seen.has(p)) o.goal = 0, s.calm && stones.delete(p);
      last = at;
      still = false;
      s.wake();
    },
    /** 长出一棵树，null 是收起来 */
    tree(next) {
      waiting = next?.nodes.length ? next : null;
      goal = 0;
      s.wake();
    },
    ghost(e, c) {
      const p = e && cross(e);
      for (const k of 'bw') ghost[k].visible = p != null && k === c;
      if (p != null) ghost[c].position.set(spot(p)[0], HIGH / 2, spot(p)[1]);
      s.wake();
      return p;
    },
    onTap: (fn) => (s.tap = (e) => fn(cross(e))),
  };
  own.show(...first, [], 0);
  return own;
};
