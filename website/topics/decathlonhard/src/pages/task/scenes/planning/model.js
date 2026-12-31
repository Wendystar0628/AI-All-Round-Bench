// 推箱子的场地：一整块厚板上凿出来的房间和通道。板面是透明的，露出网页自己的底色，文字就排在板面上
import { STUDIO } from '../../../../stage/light.js';
import { clamp, smooth } from '../../../../stage/math.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const D = 0.5, BOX = 0.76;
const TONE = { idle: ['#f69a1e', '#d97a0c'], done: ['#22b573', '#0f8f55'], dead: ['#e2463f', '#b8262c'] };

// 一批格子的外轮廓，逆时针的一圈点。off 是往外让开多少
function outline(cells, off = 0) {
  const has = new Set(cells.map((c) => c.join())), go = new Map();
  for (const [x, y] of cells) for (const [dx, dy, a, b] of [[0, -1, [x, y], [x + 1, y]], [1, 0, [x + 1, y], [x + 1, y + 1]], [0, 1, [x + 1, y + 1], [x, y + 1]], [-1, 0, [x, y + 1], [x, y]]]) if (!has.has([x + dx, y + dy].join())) go.set(a.join(), b);
  const start = [...go.keys()][0].split(',').map(Number), pts = [];
  for (let p = start; !pts.length || p.join() !== start.join(); p = go.get(p.join())) pts.push(p);
  const n = pts.length, turn = (i) => {
    const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
    return [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1]), Math.sign(c[0] - b[0]), Math.sign(c[1] - b[1])];
  };
  return pts.map((p, i) => [p, turn(i)]).filter(([, [a, b, c, d]]) => a !== c || b !== d).map(([[x, y], [a, b, c, d]]) => [x + off * (b + d), y - off * (a + c)]);
}

export default async (s, { game, first }) => {
  const { THREE, scene } = s, { cells } = game;
  const day = { ...STUDIO.day, env: 0.62, key: { dir: [-0.62, 1.25, 0.32], color: '#fffaf0', power: 2.3 }, fill: ['#ffffff', '#9fb5e6', 1] };
  s.studio(day).reach([3.6, 0, 2.6], 7);
  const std = (color, rough = 0.7) => new THREE.MeshStandardMaterial({ color, roughness: rough });
  const spot = (c, y = -D) => new THREE.Vector3(cells[c][0] + 0.5, y, cells[c][1] + 0.5);

  /* ---------- 场地 ---------- */
  const hole = (off) => new THREE.Path(outline(cells, off).map(([x, y]) => new THREE.Vector2(x, -y)));
  const flat = (shape, y) => new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y, 0);
  const far = new THREE.Shape([[-60, -60], [60, -60], [60, 60], [-60, 60]].map((p) => new THREE.Vector2(...p)));
  far.holes = [hole(0)];
  const mask = new THREE.Mesh(flat(far, 0), new THREE.MeshBasicMaterial({ colorWrite: false }));
  mask.renderOrder = -10;
  const onTop = new THREE.Mesh(flat(far, 0.004), new THREE.ShadowMaterial({ color: '#1d3a78', opacity: 0.2, depthWrite: false }));
  onTop.receiveShadow = true;
  const lip = new THREE.Shape(outline(cells, 0.13).map(([x, y]) => new THREE.Vector2(x, -y)));
  lip.holes = [hole(0)];
  scene.add(mask, onTop, new THREE.Mesh(flat(lip, 0.008), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false })));

  const wall = [], tone = [];
  for (const [i, [x, y]] of cells.entries()) for (const [d, [px, pz, turn]] of [[0, [x + 0.5, y, 0]], [1, [x + 0.5, y + 1, Math.PI]], [2, [x, y + 0.5, Math.PI / 2]], [3, [x + 1, y + 0.5, -Math.PI / 2]]]) if (game.next[i][d] < 0) {
    const g = new THREE.PlaneGeometry(1, D);
    const c = new Float32Array(12);
    for (let k = 0; k < 4; k++) new THREE.Color(g.attributes.position.getY(k) > 0 ? '#b4c6ee' : '#7f98d4').toArray(c, k * 3);
    wall.push(g.setAttribute('color', new THREE.BufferAttribute(c, 3)).rotateY(turn).translate(px, -D / 2, pz));
  }
  const walls = new THREE.Mesh(mergeGeometries(wall), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  walls.receiveShadow = true;
  // 板子本身挡光：贴着外圈立一道看不见的墙，投影子
  const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(lip, { depth: D, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -D, 0), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  rim.castShadow = true;
  rim.renderOrder = -11;
  scene.add(walls, rim);
  const under = new THREE.Mesh(new THREE.PlaneGeometry(9, 7).rotateX(-Math.PI / 2).translate(4, -D - 0.02, 3), std('#a9bee9'));
  under.receiveShadow = true;
  scene.add(under);
  for (const i of cells.keys()) {
    const g = game.goal.has(i), t = new THREE.Mesh(new THREE.BoxGeometry(0.955, 0.03, 0.955), std(g ? '#cfe0ff' : '#e6eefb'));
    t.position.copy(spot(i, -D - 0.005));
    t.receiveShadow = true;
    scene.add(t);
    if (g) {
      const f = new THREE.Shape([[-0.38, -0.38], [0.38, -0.38], [0.38, 0.38], [-0.38, 0.38]].map((p) => new THREE.Vector2(...p)));
      f.holes = [new THREE.Path([[-0.29, -0.29], [0.29, -0.29], [0.29, 0.29], [-0.29, 0.29]].map((p) => new THREE.Vector2(...p)))];
      const m = new THREE.Mesh(flat(f, 0), std('#4f80d0'));
      m.position.copy(spot(i, -D + 0.018));
      m.receiveShadow = true;
      scene.add(m);
    }
  }
  // 板面上一圈圈等距线
  for (const [k, off] of [0.42, 0.78, 1.2, 1.7, 2.3].entries()) {
    const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(outline(cells, off).map(([x, y]) => new THREE.Vector3(x, 0.006, y))), new THREE.LineBasicMaterial({ color: '#8fb0ea', transparent: true, opacity: 0.75 - k * 0.13 }));
    scene.add(line);
  }

  /* ---------- 箱子 ---------- */
  const sign = (draw) => {
    const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }), g = c.getContext('2d');
    Object.assign(g, { lineWidth: 17, lineCap: 'square', strokeStyle: '#fff' });
    draw(g);
    g.stroke();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false });
  };
  const tick = sign((g) => (g.moveTo(34, 66), g.lineTo(56, 88), g.lineTo(96, 42))), cross = sign((g) => (g.moveTo(40, 40), g.lineTo(88, 88), g.moveTo(88, 40), g.lineTo(40, 88)));
  const bar = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), a = BOX / 2, w = 0.1;
  const frame = [];
  for (const u of [-1, 1]) for (const v of [-1, 1]) frame.push(bar(BOX, w, w, 0, u * (a - w / 2), v * (a - w / 2)), bar(w, BOX, w, u * (a - w / 2), 0, v * (a - w / 2)), bar(w, w, BOX, u * (a - w / 2), v * (a - w / 2), 0));
  const plank = [];
  for (let i = 0; i < 4; i++) plank.push(bar(BOX - 0.06, BOX * 0.17, BOX - 0.06, 0, (i - 1.5) * BOX * 0.2, 0));
  const boardTop = Array.from({ length: 4 }, (_, i) => bar(BOX * 0.17, 0.02, BOX - 0.1, (i - 1.5) * BOX * 0.2, a - 0.035, 0));
  const frameGeo = mergeGeometries(frame), plankGeo = mergeGeometries([...plank, ...boardTop]), signGeo = new THREE.PlaneGeometry(0.56, 0.56).rotateX(-Math.PI / 2).translate(0, a + 0.004, 0);
  const boxes = game.start.boxes.map(() => {
    const g = new THREE.Group(), f = new THREE.Mesh(frameGeo, std(TONE.idle[0], 0.6)), p = new THREE.Mesh(plankGeo, std(TONE.idle[1], 0.7)), m = new THREE.Mesh(signGeo, tick);
    g.add(s.solid(f), s.solid(p), m);
    m.visible = false;
    scene.add(g);
    return Object.assign(g, { frame: f, plank: p, sign: m, tone: 'idle', from: new THREE.Vector3(), to: new THREE.Vector3() });
  });

  /* ---------- 搬运工 ---------- */
  const man = new THREE.Group(), body = new THREE.Group();
  const put = (geo, color, x, y, z, rough) => {
    const m = new THREE.Mesh(geo, std(color, rough));
    m.position.set(x, y, z);
    body.add(m);
    return m;
  };
  put(new THREE.CapsuleGeometry(0.17, 0.12, 8, 24), '#f2f5fb', 0, 0.36, 0, 0.5);
  put(new THREE.SphereGeometry(0.235, 40, 28), '#24365f', 0, 0.68, 0, 0.28);
  put(new THREE.SphereGeometry(0.215, 32, 20, Math.PI * 0.2, Math.PI * 0.6, Math.PI * 0.2, Math.PI * 0.36), '#9fdcff', 0, 0.685, 0.045, 0.12);
  put(new THREE.BoxGeometry(0.24, 0.24, 0.13), '#24365f', 0, 0.38, -0.2, 0.5);
  put(new THREE.TorusGeometry(0.175, 0.026, 10, 32).rotateX(Math.PI / 2), '#f0b400', 0, 0.45, 0, 0.5);
  const legs = [-1, 1].map((k) => put(new THREE.CapsuleGeometry(0.062, 0.1, 6, 14), '#24365f', k * 0.09, 0.11, 0, 0.5)), arms = [-1, 1].map((k) => put(new THREE.CapsuleGeometry(0.052, 0.18, 6, 14), '#dfe7f5', k * 0.22, 0.38, 0.05, 0.5));
  man.add(s.solid(body));
  scene.add(man);
  man.from = new THREE.Vector3();
  man.to = new THREE.Vector3();
  const FACE = { down: 0, up: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 };
  let k = 1, face = FACE.right, goalFace = face, push = 0;

  function paint(i, name) {
    const b = boxes[i];
    if (b.tone === name) return;
    b.tone = name;
    b.frame.material.color.set(TONE[name][0]);
    b.plank.material.color.set(TONE[name][1]);
    b.sign.visible = name !== 'idle';
    b.sign.material = name === 'dead' ? cross : tick;
  }
  let bad = [];
  /** st 局面，dead 是推不出来的箱子的编号，glide 为假时直接到位 */
  function show(st, dead = [], glide = true) {
    boxes.forEach((b, i) => {
      b.from.copy(b.position);
      b.to.copy(spot(st.boxes[i], -D + BOX / 2 + 0.01));
      paint(i, dead.includes(i) ? 'dead' : game.goal.has(st.boxes[i]) ? 'done' : 'idle');
    });
    bad = dead;
    man.from.copy(man.position);
    man.to.copy(spot(st.player, -D + 0.01));
    if (st.dir) goalFace = FACE[st.dir];
    push = st.pushed == null ? 0 : 1;
    k = glide && !s.calm ? 0 : 1;
    if (k) pose();
    s.wake();
  }
  function pose() {
    const e = smooth(clamp(k));
    for (const b of boxes) b.position.lerpVectors(b.from, b.to, e);
    man.position.lerpVectors(man.from, man.to, e);
    const swing = Math.sin(Math.PI * clamp(k));
    body.position.y = swing * 0.045;
    body.rotation.x = push * swing * 0.22;
    legs.forEach((l, i) => (l.position.z = (i ? 1 : -1) * swing * 0.1));
    arms.forEach((l, i) => ((l.rotation.x = -push * swing * 1.3), (l.position.z = 0.05 + push * swing * 0.12 + (i ? -1 : 1) * (1 - push) * swing * 0.06)));
    let d = goalFace - face;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    face += d * (k >= 1 ? 1 : 0.35);
    man.rotation.y = face;
  }
  show(first, [], false);
  goalFace = face = FACE.right;
  pose();

  s.onSize(() => s.view(s.phone ? { at: [4, -0.4, 3], yaw: -10, pitch: 58, fov: 15, tall: 9, shift: [0, -10] } : { at: [4, -0.4, 3], yaw: -20, pitch: 52, fov: 15, tall: 9.4, shift: [196, -10] }));
  s.parallax(2.2);
  s.point('goal', () => spot(cells.findIndex(([x, y]) => x === 6 && y === 2), -D).add(new THREE.Vector3(0, 0, -0.4)));
  s.point('dead', () => (bad.length ? boxes[bad[0]].position.clone().add(new THREE.Vector3(0, 0.4, 0)) : null), { follow: [0, -46] });

  return {
    show,
    get busy() {
      return k < 1;
    },
    /** 点到了哪一格 */
    cell(first3) {
      const p = first3?.point;
      return p ? game.at(Math.floor(p.x), Math.floor(p.z)) : -1;
    },
    pickables: [under, ...boxes],
    frame(_, dt) {
      if (k >= 1) return false;
      k = Math.min(1, k + dt / 0.15);
      pose();
      return true;
    },
  };
};
