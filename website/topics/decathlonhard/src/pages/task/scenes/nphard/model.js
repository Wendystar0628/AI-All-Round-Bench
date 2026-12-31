// 容器里的一堆零件，按高度面在几种堆法之间变化；还有一对穿在一起的零件，固定在画面右下角
import { STUDIO } from '../../../../stage/light.js';
import { blend, clamp, lerp, rng, smooth } from '../../../../stage/math.js';
import pile from './pile.json';

const BASE = 160, TALL = 330;
const PAINT = [['#279ced', 0.16], ['#01bac9', 0.27], ['#35c790', 0.26], ['#eae1cb', 0.21], ['#f07813', 0.1]];
const RED = '#ee5a50';
/** 示意的这批零件最低能堆到多少毫米 */
export const LOWEST = pile.states[0].h;

export default async (s, { onLevel }) => {
  const { THREE, scene } = s;
  const bytes = await fetch(new URL('./parts.bin', import.meta.url)).then((r) => r.arrayBuffer());
  const shape = ([nv, ni, at]) => {
    const p = new Int16Array(bytes, at, nv * 3), ix = new Uint8Array(bytes, at + nv * 6, ni), out = new Float32Array(ni * 3);
    ix.forEach((v, i) => {
      for (let k = 0; k < 3; k++) out[i * 3 + k] = p[v * 3 + k] / pile.unit;
    });
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(out, 3));
    g.computeVertexNormals();
    g.userData.points = Float32Array.from(p, (v) => v / pile.unit);
    return g;
  };
  s.studio({ ...STUDIO.day, env: 0.6, key: { dir: [-0.5, 1.25, 0.95], color: '#fffdf6', power: 2.1 }, fill: ['#ffffff', '#8fa8dc', 0.75] }).reach([0, 110, 0], 260);
  const paint = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.62 });

  /* ---------- 堆 ---------- */
  const heap = new THREE.Group(), r = rng(5);
  scene.add(heap);
  const count = pile.parts.length - 2, parts = [];
  for (let i = 0; i < count; i++) {
    let x = r(), c = 0;
    while (x > PAINT[c][1]) x -= PAINT[c++][1];
    const m = new THREE.Mesh(shape(pile.parts[i]), paint(PAINT[c][0]));
    m.base = PAINT[c][0];
    heap.add(s.solid(m));
    parts.push(m);
  }
  // 残影：原先松散时的样子，只留高度面以上的部分
  const cut = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), mist = new THREE.MeshStandardMaterial({ color: '#dfeaff', roughness: 0.9, transparent: true, opacity: 0.3, depthWrite: false, clippingPlanes: [cut] });
  const ghost = new THREE.Group();
  ghost.userData.noContact = true;
  parts.forEach((m, i) => {
    const g = new THREE.Mesh(m.geometry, mist), p = pile.states[5].p[i];
    g.position.set(p[0], p[1], p[2]);
    g.quaternion.set(p[3], p[4], p[5], p[6]);
    ghost.add(g);
  });
  scene.add(ghost);

  /* ---------- 玻璃容器和高度面 ---------- */
  const glass = new THREE.Group();
  glass.userData.noContact = true;
  scene.add(glass);
  const pane = new THREE.MeshStandardMaterial({ color: '#cfe4ff', transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0, depthWrite: false, side: THREE.DoubleSide });
  const bar = new THREE.MeshStandardMaterial({ color: '#f4f9ff', roughness: 0.2, transparent: true, opacity: 0.92 }), B = BASE / 2 + 2;
  for (const [x, z, turn] of [[0, -B, 0], [0, B, 0], [-B, 0, 1], [B, 0, 1]]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(BASE + 4, TALL), pane);
    w.position.set(x, TALL / 2, z);
    w.rotation.y = (turn * Math.PI) / 2;
    w.renderOrder = 3;
    glass.add(w);
    for (const y of [0, TALL]) {
      const e = new THREE.Mesh(new THREE.BoxGeometry(BASE + 7, 2.6, 2.6), bar);
      e.position.set(x, y, z);
      e.rotation.y = w.rotation.y;
      e.renderOrder = 4;
      glass.add(e);
    }
    const post = new THREE.Mesh(new THREE.BoxGeometry(2.6, TALL, 2.6), bar);
    post.position.set(turn ? x : B, TALL / 2, turn ? (x > 0 ? -B : B) : z);
    if (!turn && z < 0) post.position.x = -B;
    post.renderOrder = 4;
    glass.add(post);
  }
  const bottom = new THREE.Mesh(new THREE.BoxGeometry(BASE + 8, 3, BASE + 8), new THREE.MeshStandardMaterial({ color: '#dbe7fb', roughness: 0.5 }));
  bottom.position.y = -2;
  bottom.receiveShadow = true;
  scene.add(bottom);
  s.floor({ y: -4, at: [0, 0], size: [420, 420], shade: 0.12, contact: 0.7, height: 90, blur: 3 });

  const level = new THREE.Group(), sheet = new THREE.Mesh(new THREE.PlaneGeometry(BASE + 14, BASE + 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffde57', transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false }));
  sheet.renderOrder = 5;
  const rimLine = new THREE.Group(), gold = new THREE.MeshBasicMaterial({ color: '#f5c62c' });
  for (const [x, z, turn] of [[0, -1, 0], [0, 1, 0], [-1, 0, 1], [1, 0, 1]]) {
    const e = new THREE.Mesh(new THREE.BoxGeometry(BASE + 17, 2.4, 2.4), gold);
    e.position.set((x * (BASE + 14)) / 2, 0, (z * (BASE + 14)) / 2);
    e.rotation.y = (turn * Math.PI) / 2;
    rimLine.add(e);
  }
  level.add(sheet, rimLine);
  level.userData.noContact = true;
  scene.add(level);

  /* ---------- 穿插的一对：跟着镜头，不随拖动转 ---------- */
  const pair = new THREE.Group(), axis = new THREE.Vector3(...pile.axis);
  pair.userData.noContact = true;
  const ring = new THREE.Mesh(shape(pile.parts[count]), paint('#f07813')), arm = new THREE.Mesh(shape(pile.parts[count + 1]), paint('#279ced'));
  pair.add(ring, arm);
  scene.add(s.camera);
  s.camera.add(pair);

  let h = 259, want = 259, slide = 1, t0 = 0;
  const q = new THREE.Quaternion(), e = new THREE.Matrix4(), tops = [];
  function stack(at) {
    // 压到最低以后，堆法不再变，高度面切进堆里，伸在外面的零件变红
    const y = Math.max(at, LOWEST), L = pile.states;
    let i = 0;
    while (i < L.length - 2 && y > L[i + 1].h) i++;
    const k = smooth(clamp((y - L[i].h) / (L[i + 1].h - L[i].h)));
    let over = 0;
    parts.forEach((m, n) => {
      const a = L[i].p[n], b = L[i + 1].p[n];
      m.position.set(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k));
      m.quaternion.set(a[3], a[4], a[5], a[6]).slerp(q.set(b[3], b[4], b[5], b[6]), k);
      // 换姿势途中高出堆顶的压回去
      e.makeRotationFromQuaternion(m.quaternion);
      const [, r1, , , , r5, , , , r9] = e.elements, pt = m.geometry.userData.points;
      let top = -1e9;
      for (let v = 0; v < pt.length; v += 3) top = Math.max(top, r1 * pt[v] + r5 * pt[v + 1] + r9 * pt[v + 2]);
      top += m.position.y;
      if (top > y) m.position.y -= top - y;
      tops[n] = Math.min(top, y);
      const out = at < LOWEST && tops[n] > at + 0.5;
      over += out;
      m.material.color.set(at < LOWEST ? (out ? RED : blend(m.base, '#d5e2f8', 0.72)) : m.base);
    });
    level.position.y = at;
    cut.constant = -Math.max(at, LOWEST) - 6;
    onLevel?.(Math.round(at), over);
    s.floors[0].touch();
  }
  stack(h);

  s.onSize(() => {
    s.view(s.phone ? { at: [0, 158, 0], yaw: 33, pitch: 17, fov: 17, tall: 620, shift: [-38, -100] } : { at: [0, 158, 0], yaw: 33, pitch: 15, fov: 17, tall: 478, shift: [-26, 8] });
    // 右下角的一对：放在镜头前面一定距离，按画幅的位置和大小摆
    const { fw, fh } = s.size, dist = s.home.tall / 2 / Math.tan((s.home.fov * Math.PI) / 360) * 0.62, unit = (2 * dist * Math.tan((s.home.fov * Math.PI) / 360)) / fh;
    const [x, y, k] = s.phone ? [276, 548, 1.05] : [1216, 758, 1.75];
    pair.position.set((x - fw / 2) * unit, (fh / 2 - y) * unit, -dist);
    pair.scale.setScalar(k * unit);
  });
  s.orbit({ yaw: [-160, 220], pitch: [4, 40] });
  s.parallax(2.5);

  // 高度尺立在容器右边，刻度跟着镜头对齐容器的中轴
  const row = (mm) => s.project([0, mm, 0])[1];
  s.point('level', [0, 0, 0], {
    paint() {
      for (const [k, mm] of [['--r0', 0], ['--r1', 330], ['--a0', 120], ['--a1', 345], ['--now', h]]) s.el.style.setProperty(k, row(mm).toFixed(1));
    },
  });
  const tip = new THREE.Box3().setFromBufferAttribute(ring.geometry.attributes.position);
  let end = new THREE.Vector3(-1e3, 0, 0);
  for (let i = 0, p = arm.geometry.attributes.position; i < p.count; i++) if (p.getX(i) + p.getY(i) > end.x + end.y) end = new THREE.Vector3().fromBufferAttribute(p, i);
  s.point('arm', () => pair.localToWorld(arm.position.clone().add(end).add(new THREE.Vector3(-4, -7, 0))));
  s.point('hole', () => pair.localToWorld(new THREE.Vector3(-4, (tip.min.y + tip.max.y) / 2 - 6, tip.max.z * 0.6)));

  // 鼠标直接拖高度面
  const wall = new THREE.Plane(), hit = new THREE.Vector3();
  s.grab({
    objects: [level],
    move(ray) {
      wall.setFromNormalAndCoplanarPoint(hit.set(s.camera.position.x, 0, s.camera.position.z).normalize().clone(), new THREE.Vector3());
      if (ray.ray.intersectPlane(wall, hit)) set(hit.y, true);
    },
  });
  function set(v, now) {
    want = clamp(v, 120, 345);
    if (now || s.calm) h = want;
    if (h === want) stack(h);
    s.wake();
  }

  return {
    frame(t, dt) {
      let moving = false;
      if (h !== want) {
        h = Math.abs(want - h) < 0.3 ? want : h + (want - h) * (1 - Math.exp(-7 * dt));
        stack(h);
        moving = true;
      }
      if (!s.calm) {
        // 支臂伸进孔洞，停住，再退出来
        t0 += dt;
        const c = (t0 % 9) / 9, k = c < 0.24 ? 1 - smooth(c / 0.24) : c < 0.72 ? 0 : smooth((c - 0.72) / 0.28);
        slide = k * 78;
        moving = true;
        pair.rotation.set(Math.sin(t0 * 0.5) * 0.08, Math.sin(t0 * 0.37) * 0.2, 0);
      } else slide = 0;
      arm.position.copy(axis).multiplyScalar(slide);
      return moving;
    },
    set,
  };
};
