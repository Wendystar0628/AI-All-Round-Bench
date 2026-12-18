// 程序化 3D 模型：塔与敌人。所有几何体自制，带可动画部件。
import * as THREE from '../lib/three.module.js';

const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color, roughness: opts.rough ?? 0.55, metalness: opts.metal ?? 0.35,
    emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.ei ?? 1,
    transparent: !!opts.transparent, opacity: opts.opacity ?? 1,
    flatShading: !!opts.flat, side: opts.side ?? THREE.FrontSide,
  });
  matCache.set(key, m);
  return m;
}
const geoCache = new Map();
function geo(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}
const box = (w, h, d) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (rt, rb, h, seg = 12) => geo(`c${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
const sph = (r, seg = 12) => geo(`s${r},${seg}`, () => new THREE.SphereGeometry(r, seg, Math.max(6, seg >> 1)));
const cone = (r, h, seg = 8) => geo(`k${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg));
const torus = (r, t, seg = 16) => geo(`t${r},${t},${seg}`, () => new THREE.TorusGeometry(r, t, 8, seg));
const octa = (r) => geo(`o${r}`, () => new THREE.OctahedronGeometry(r));
const ico = (r) => geo(`i${r}`, () => new THREE.IcosahedronGeometry(r));

function mesh(g, m, x = 0, y = 0, z = 0) {
  const me = new THREE.Mesh(g, m);
  me.position.set(x, y, z);
  me.castShadow = true; me.receiveShadow = true;
  return me;
}

// ================= 塔 =================
export function createTowerModel(type, level = 1, branch = null) {
  const g = new THREE.Group();
  const parts = { spinners: [], glows: [] };
  const L2 = level >= 2;

  if (type === 'firewall') {
    // 砖纹画布贴图（近看有细节）
    let brickTex = firewallBrickTexture();
    const brick = new THREE.MeshStandardMaterial({ map: brickTex, color: 0xffffff, roughness: 0.85, metalness: 0.08, emissive: 0x301008, emissiveIntensity: 0.6 });
    const brickLit = mat(0xff7a4a, { emissive: 0xff5a2a, ei: 1.2, rough: 0.4 });
    const base = mesh(box(1.7, 0.25, 1.1), mat(0x2a2a33, { metal: 0.6 }), 0, 0.12, 0);
    g.add(base);
    const h = L2 ? 1.5 : 1.05;
    const wall = mesh(box(1.6, h, 0.5), brick, 0, 0.25 + h / 2, 0);
    g.add(wall);
    // 垛口
    const n = L2 ? 5 : 4;
    for (let i = 0; i < n; i++) {
      const cx = -0.64 + i * (1.28 / (n - 1));
      g.add(mesh(box(0.22, 0.3, 0.5), brick, cx, 0.25 + h + 0.15, 0));
      const lamp = mesh(box(0.1, 0.1, 0.52), brickLit, cx, 0.25 + h + 0.02, 0);
      parts.glows.push(lamp);
    }
    if (L2) {
      // 侧塔
      for (const s of [-1, 1]) {
        const tw = mesh(cyl(0.28, 0.34, 1.9, 8), mat(0x6a3a2e, { rough: 0.7 }), s * 0.95, 0.95, 0);
        g.add(tw);
        const cap = mesh(cone(0.36, 0.4, 8), brickLit, s * 0.95, 2.05, 0);
        parts.glows.push(cap);
        g.add(cap);
      }
    }
    parts.head = wall;
  } else if (type === 'honeypot') {
    const gold = mat(0xd8a83a, { rough: 0.35, metal: 0.6, emissive: 0x5a3a08, ei: 0.7 });
    const honey = mat(0xffc84a, { emissive: 0xff9a2a, ei: 1.1, transparent: true, opacity: 0.85, rough: 0.2 });
    g.add(mesh(cyl(0.75, 0.85, 0.2, 6), mat(0x3a2e1a, { metal: 0.5 }), 0, 0.1, 0));
    const comb = mesh(cyl(0.62, 0.72, L2 ? 1.5 : 1.1, 6), gold, 0, (L2 ? 1.5 : 1.1) / 2 + 0.2, 0);
    g.add(comb);
    parts.head = comb;
    const glob = mesh(sph(0.3, 10), honey, 0, (L2 ? 1.5 : 1.1) + 0.42, 0);
    g.add(glob);
    parts.glob = glob;
    parts.glows.push(glob);
    if (L2 && branch === 'a') {
      const ring = mesh(torus(0.95, 0.06, 20), honey, 0, 1.0, 0);
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
      parts.spinners.push({ obj: ring, axis: 'z', speed: 1.2 });
      const ring2 = mesh(torus(0.8, 0.05, 20), honey, 0, 1.5, 0);
      ring2.rotation.x = Math.PI / 2;
      g.add(ring2);
      parts.spinners.push({ obj: ring2, axis: 'z', speed: -1.6 });
    } else if (L2 && branch === 'b') {
      const toxic = mat(0x7aff6a, { emissive: 0x3aff2a, ei: 1.4, transparent: true, opacity: 0.8 });
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2;
        const spike = mesh(cone(0.09, 0.5, 6), toxic, Math.cos(a) * 0.75, 0.9, Math.sin(a) * 0.75);
        spike.rotation.z = Math.cos(a) * 0.5; spike.rotation.x = -Math.sin(a) * 0.5;
        g.add(spike);
        parts.glows.push(spike);
      }
    }
  } else if (type === 'gap') {
    const steel = mat(0x8a94a8, { metal: 0.8, rough: 0.3 });
    const insulator = mat(0x3a4a6a, { rough: 0.5, emissive: 0x1a2a4a, ei: 0.8 });
    const arc = mat(0x6ad8ff, { emissive: 0x4ac8ff, ei: 2.2, transparent: true, opacity: 0.9 });
    g.add(mesh(box(1.8, 0.2, 1.2), mat(0x22262e, { metal: 0.7 }), 0, 0.1, 0));
    const h = L2 ? 1.7 : 1.3;
    for (const s of [-1, 1]) {
      const plate = mesh(box(0.28, h, 1.0), steel, s * 0.55, 0.2 + h / 2, 0);
      g.add(plate);
      parts.head = plate;
      // 绝缘子
      for (let i = 0; i < 3; i++) {
        g.add(mesh(cyl(0.09, 0.09, 0.14, 8), insulator, s * 0.55, 0.45 + i * (h - 0.5) / 2.5, 0.52));
        g.add(mesh(cyl(0.09, 0.09, 0.14, 8), insulator, s * 0.55, 0.45 + i * (h - 0.5) / 2.5, -0.52));
      }
    }
    // 电弧
    const arcMesh = mesh(box(0.5, 0.08, 0.08), arc, 0, 0.2 + h * 0.7, 0);
    arcMesh.material.userData.noFlash = true;
    g.add(arcMesh);
    parts.arc = arcMesh;
    parts.glows.push(arcMesh);
    if (L2) {
      const arc2 = mesh(box(0.5, 0.08, 0.08), arc, 0, 0.2 + h * 0.35, 0);
      g.add(arc2);
      parts.glows.push(arc2);
    }
  } else if (type === 'interceptor') {
    const body = mat(0x3a4a5a, { metal: 0.7, rough: 0.35 });
    const accent = mat(0x4fd8ff, { emissive: 0x2ab8ff, ei: 1.6, rough: 0.3 });
    g.add(mesh(cyl(0.7, 0.85, 0.3, 10), mat(0x222a33, { metal: 0.6 }), 0, 0.15, 0));
    const turret = new THREE.Group();
    turret.position.y = 0.3;
    g.add(turret);
    parts.head = turret;
    turret.add(mesh(cyl(0.42, 0.5, 0.42, 10), body, 0, 0.21, 0));
    if (L2 && branch === 'a') {
      // 贯穿：长轨道炮
      const barrel = mesh(box(0.16, 0.16, 1.9), mat(0x5a6a7a, { metal: 0.9, rough: 0.2 }), 0, 0.42, 0.75);
      turret.add(barrel);
      for (let i = 0; i < 4; i++) {
        const coil = mesh(torus(0.16, 0.045, 10), accent, 0, 0.42, 0.25 + i * 0.42);
        turret.add(coil);
        parts.glows.push(coil);
      }
      turret.add(mesh(box(0.3, 0.1, 0.5), accent, 0, 0.6, 0.1));
    } else if (L2 && branch === 'b') {
      // 压制：天线阵列
      const dish = mesh(cyl(0.5, 0.14, 0.3, 12), mat(0x6a7a8a, { metal: 0.8 }), 0, 0.55, 0.35);
      dish.rotation.x = Math.PI / 2.6;
      turret.add(dish);
      parts.glows.push(dish);
      for (const s of [-1, 1]) {
        const ant = mesh(cyl(0.03, 0.03, 0.9, 6), accent, s * 0.3, 0.75, -0.1);
        turret.add(ant);
        parts.glows.push(ant);
      }
      turret.add(mesh(box(0.14, 0.14, 0.7), body, 0, 0.42, 0.45));
    } else {
      const barrel = mesh(cyl(0.09, 0.12, L2 ? 1.3 : 1.0, 8), mat(0x5a6a7a, { metal: 0.9, rough: 0.2 }), 0, 0.42, L2 ? 0.55 : 0.45);
      barrel.rotation.x = Math.PI / 2;
      turret.add(barrel);
      turret.add(mesh(box(0.26, 0.12, 0.3), accent, 0, 0.62, 0));
      parts.glows.push(turret.children[turret.children.length - 1]);
    }
    parts.turret = turret;
  } else if (type === 'sandbox') {
    const glass = new THREE.MeshStandardMaterial({ color: 0x9ae8ff, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.2, emissive: 0x2a7a9a, emissiveIntensity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    const core = mat(0x36e0c8, { emissive: 0x2ac8b0, ei: 2.4, rough: 0.3 });
    g.add(mesh(cyl(0.8, 0.9, 0.25, 10), mat(0x2a3a44, { metal: 0.6, emissive: 0x1a4a5a, ei: 0.4 }), 0, 0.12, 0));
    const domeR = L2 ? 0.85 : 0.7;
    const dome = mesh(geo('dome' + domeR, () => new THREE.SphereGeometry(domeR, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2)), glass, 0, 0.25, 0);
    dome.castShadow = false;
    g.add(dome);
    // 内部辉光球（加法混合）
    const glowBall = new THREE.Mesh(geo('glow' + domeR, () => new THREE.SphereGeometry(domeR * 0.55, 12, 8)),
      new THREE.MeshBasicMaterial({ color: 0x36e0c8, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }));
    glowBall.position.y = 0.25 + domeR * 0.4;
    g.add(glowBall);
    parts.glowBall = glowBall;
    const coreMesh = mesh(ico(L2 ? 0.36 : 0.28), core, 0, 0.25 + domeR * 0.45, 0);
    g.add(coreMesh);
    parts.spinners.push({ obj: coreMesh, axis: 'y', speed: 1.5 });
    parts.glows.push(coreMesh);
    parts.head = coreMesh;
    const ring = mesh(torus(domeR + 0.12, 0.03, 24), core, 0, 0.3, 0);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    parts.spinners.push({ obj: ring, axis: 'z', speed: 0.8 });
    if (L2) {
      const ring2 = mesh(torus(domeR + 0.26, 0.025, 24), core, 0, 0.55, 0);
      ring2.rotation.x = Math.PI / 2.4;
      g.add(ring2);
      parts.spinners.push({ obj: ring2, axis: 'z', speed: -1.1 });
    }
  } else if (type === 'repair') {
    const white = mat(0xe8f4fa, { rough: 0.35, metal: 0.3, emissive: 0x4a7a8a, ei: 0.9 });
    const cyan = mat(0x36e0c8, { emissive: 0x2ac8b0, ei: 2.6 });
    g.add(mesh(cyl(0.7, 0.85, 0.25, 8), mat(0x2a3a44, { metal: 0.6, emissive: 0x1a4a5a, ei: 0.5 }), 0, 0.12, 0));
    const pedestal = mesh(cyl(0.3, 0.42, L2 ? 1.2 : 0.9, 8), white, 0, (L2 ? 1.2 : 0.9) / 2 + 0.25, 0);
    g.add(pedestal);
    const crossV = mesh(box(0.26, L2 ? 1.05 : 0.8, 0.26), cyan, 0, (L2 ? 1.2 : 0.9) + 0.6, 0);
    const crossH = mesh(box(L2 ? 1.05 : 0.8, 0.26, 0.26), cyan, 0, (L2 ? 1.2 : 0.9) + 0.6, 0);
    g.add(crossV); g.add(crossH);
    parts.glows.push(crossV, crossH);
    parts.head = crossV;
    const halo = mesh(torus(0.55, 0.035, 20), cyan, 0, (L2 ? 1.2 : 0.9) + 0.6, 0);
    halo.rotation.x = Math.PI / 2;
    g.add(halo);
    parts.spinners.push({ obj: halo, axis: 'z', speed: 1.0 });
    if (L2) {
      const halo2 = mesh(torus(0.75, 0.03, 20), cyan, 0, (L2 ? 1.2 : 0.9) + 0.25, 0);
      halo2.rotation.x = Math.PI / 2;
      g.add(halo2);
      parts.spinners.push({ obj: halo2, axis: 'z', speed: -0.7 });
    }
  }
  g.userData.parts = parts;
  cloneMaterials(g, parts);
  return { group: g, parts };
}

// 为模型实例克隆材质，避免共享材质的状态（闪白/透明度）串色
function cloneMaterials(g, parts) {
  const mats = [];
  g.traverse(o => {
    if ((o.isMesh || o.isLine) && o.material) {
      const noFlash = o.material.userData && o.material.userData.noFlash;
      o.material = o.material.clone();
      if (noFlash) o.material.userData.noFlash = true;
      if (o.material.emissive) o.material.userData.baseEi = o.material.emissiveIntensity;
      mats.push(o.material);
    }
  });
  parts.mats = mats;
}

// ================= 敌人 =================
export function createEnemyModel(type) {
  const g = new THREE.Group();
  const parts = { spinners: [], segs: [] };

  if (type === 'worm') {
    const body = mat(0x5ad87a, { rough: 0.5, emissive: 0x1a5a2a, ei: 0.7 });
    const head = mat(0x8aff9a, { emissive: 0x3aff6a, ei: 1.0, rough: 0.4 });
    for (let i = 0; i < 5; i++) {
      const s = mesh(sph(0.26 - i * 0.03, 10), i === 0 ? head : body, 0, 0.3, -i * 0.34);
      g.add(s);
      parts.segs.push(s);
    }
    // 颚
    for (const s of [-1, 1]) {
      const jaw = mesh(cone(0.07, 0.3, 6), head, s * 0.14, 0.3, 0.3);
      jaw.rotation.x = Math.PI / 2;
      g.add(jaw);
    }
    parts.head = parts.segs[0];
  } else if (type === 'flood') {
    const water = mat(0x4aa8ff, { emissive: 0x2a6aff, ei: 1.0, transparent: true, opacity: 0.85, rough: 0.25 });
    const N = 14;
    for (let i = 0; i < N; i++) {
      const c = mesh(box(0.2, 0.2, 0.2), water, 0, 0, 0);
      g.add(c);
      parts.segs.push(c);
    }
    parts.head = parts.segs[0];
    const core = mesh(ico(0.3), mat(0x8ad8ff, { emissive: 0x4aa8ff, ei: 1.6 }), 0, 0.45, 0);
    g.add(core);
    parts.spinners.push({ obj: core, axis: 'y', speed: 2 });
    parts.glows = [core];
  } else if (type === 'trojan') {
    // 伪装形态：正常数据包；显形形态：尖刺球
    const pkg = new THREE.Group();
    // 伪装形态：看起来像正常封装数据包（浅蓝发光小方块，混在正常流量中）
    const boxM = mat(0xbfd8ea, { rough: 0.35, metal: 0.3, emissive: 0x3a6a8a, ei: 0.9, transparent: true, opacity: 0.92 });
    const stripe = mat(0x6ad8ff, { emissive: 0x4ac8ff, ei: 1.6 });
    pkg.add(mesh(box(0.56, 0.44, 0.56), boxM, 0, 0.42, 0));
    pkg.add(mesh(box(0.58, 0.07, 0.1), stripe, 0, 0.42, 0));
    pkg.add(mesh(box(0.1, 0.07, 0.58), stripe, 0, 0.42, 0));
    const blinkLight = mesh(sph(0.05, 6), mat(0x5aff9a, { emissive: 0x3aff8a, ei: 2 }), 0.2, 0.66, 0.2);
    pkg.add(blinkLight);
    g.add(pkg);
    parts.disguise = pkg;
    const revealed = new THREE.Group();
    const spike = mat(0xff7a3a, { emissive: 0xff4a1a, ei: 1.2, rough: 0.4, flat: true });
    revealed.add(mesh(ico(0.32), spike, 0, 0.45, 0));
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      const sp = mesh(cone(0.07, 0.34, 5), spike, Math.cos(a) * 0.34, 0.45 + Math.sin(i * 2.1) * 0.2, Math.sin(a) * 0.34);
      sp.rotation.z = -Math.cos(a) * 1.2; sp.rotation.x = Math.sin(a) * 1.2;
      revealed.add(sp);
    }
    revealed.visible = false;
    g.add(revealed);
    parts.revealedForm = revealed;
    parts.head = revealed;
  } else if (type === 'ransom') {
    const coin = mat(0xff5a7a, { emissive: 0xaa1a3a, ei: 1.0, metal: 0.7, rough: 0.3 });
    const lock = mat(0xffd24a, { emissive: 0xaa8a1a, ei: 0.9, metal: 0.8, rough: 0.25 });
    const ring = mesh(torus(0.34, 0.1, 16), coin, 0, 0.55, 0);
    g.add(ring);
    parts.spinners.push({ obj: ring, axis: 'y', speed: 2.2 });
    const body = mesh(cyl(0.2, 0.24, 0.3, 8), lock, 0, 0.55, 0);
    g.add(body);
    const shackle = mesh(torus(0.14, 0.045, 12, ), lock, 0, 0.78, 0);
    shackle.rotation.x = Math.PI / 2;
    g.add(shackle);
    parts.head = body;
    parts.glows = [ring];
    // 链条
    for (let i = 0; i < 3; i++) {
      const link = mesh(torus(0.07, 0.025, 8), coin, 0, 0.3 - i * 0.12, -0.3 - i * 0.1);
      link.rotation.y = i % 2 ? Math.PI / 2 : 0;
      g.add(link);
      parts.segs.push(link);
    }
  } else if (type === 'fakeap') {
    const body = mat(0x9a6aff, { emissive: 0x5a2aaa, ei: 0.9, metal: 0.5, rough: 0.35 });
    const led = mat(0x6affff, { emissive: 0x3affff, ei: 2.0 });
    const b = mesh(box(0.7, 0.16, 0.45), body, 0, 0, 0);
    g.add(b);
    parts.head = b;
    for (let i = 0; i < 3; i++) {
      const ant = mesh(cyl(0.025, 0.025, 0.5, 6), body, -0.22 + i * 0.22, 0.3, -0.15);
      ant.rotation.x = -0.25;
      g.add(ant);
      const tip = mesh(sph(0.05, 6), led, -0.22 + i * 0.22, 0.54, -0.21);
      g.add(tip);
      parts.glows = parts.glows || []; parts.glows.push(tip);
    }
    for (let i = 0; i < 4; i++) {
      const l = mesh(box(0.06, 0.03, 0.06), led, -0.24 + i * 0.16, 0.1, 0.18);
      g.add(l);
      parts.glows.push(l);
    }
    // 无线电波环
    const wave = mesh(torus(0.5, 0.02, 20), mat(0xc08cff, { emissive: 0x9a5aff, ei: 1.5, transparent: true, opacity: 0.6 }), 0, 0, 0);
    wave.rotation.x = Math.PI / 2;
    g.add(wave);
    parts.wave = wave;
  } else if (type === 'packer') {
    const crate = mat(0xc87a3a, { rough: 0.75, metal: 0.15 });
    const strap = mat(0x3a3a44, { metal: 0.6, rough: 0.4 });
    const glow = mat(0xffa04a, { emissive: 0xff7a1a, ei: 1.4 });
    g.add(mesh(box(0.62, 0.62, 0.62), crate, 0, 0.42, 0));
    g.add(mesh(box(0.66, 0.1, 0.66), strap, 0, 0.42, 0));
    g.add(mesh(box(0.1, 0.66, 0.66), strap, 0, 0.42, 0));
    const lamp = mesh(box(0.14, 0.14, 0.05), glow, 0, 0.62, 0.32);
    g.add(lamp);
    parts.glows = [lamp];
    parts.head = g.children[0];
    const aura = mesh(torus(0.75, 0.03, 24), mat(0xffa04a, { emissive: 0xff8a2a, ei: 1.2, transparent: true, opacity: 0.5 }), 0, 0.06, 0);
    aura.rotation.x = Math.PI / 2;
    g.add(aura);
    parts.aura = aura;
  } else if (type === 'wangui') {
    // 万傀：傀儡王 —— 大头颅 + 提线小傀儡
    const dark = mat(0x5a3a8a, { rough: 0.5, metal: 0.4, emissive: 0x2a1a4a, ei: 0.8 });
    const glow = mat(0xc08cff, { emissive: 0x9a5aff, ei: 1.8 });
    const head = mesh(sph(0.62, 14), dark, 0, 1.5, 0);
    g.add(head);
    parts.head = head;
    for (const s of [-1, 1]) {
      const eye = mesh(sph(0.1, 8), glow, s * 0.22, 1.6, 0.52);
      g.add(eye);
      parts.glows = parts.glows || []; parts.glows.push(eye);
    }
    const crown = mesh(cyl(0.3, 0.42, 0.3, 8), glow, 0, 2.05, 0);
    g.add(crown);
    parts.glows.push(crown);
    // 提线与小傀儡
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      const px = Math.cos(a) * 1.1, pz = Math.sin(a) * 1.1;
      const puppet = mesh(sph(0.16, 8), dark, px, 0.7 + (i % 3) * 0.25, pz);
      g.add(puppet);
      parts.segs.push(puppet);
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 2.0, 0), new THREE.Vector3(px, 0.7 + (i % 3) * 0.25, pz),
      ]);
      lineGeo.userData.unique = true; // 每个 Boss 实例独占，退场时释放
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xc08cff, transparent: true, opacity: 0.5 }));
      g.add(line);
    }
    const bodyBase = mesh(cyl(0.5, 0.7, 0.9, 10), dark, 0, 0.55, 0);
    g.add(bodyBase);
  } else if (type === 'shenlou') {
    // 蜃楼：浮空菱镜 + 镜像碎片
    const glass = mat(0x5ad8ff, { emissive: 0x2aa8ff, ei: 1.2, transparent: true, opacity: 0.75, metal: 0.6, rough: 0.15, flat: true });
    const core = mesh(octa(0.55), glass, 0, 1.3, 0);
    g.add(core);
    parts.head = core;
    parts.spinners.push({ obj: core, axis: 'y', speed: 1.2 });
    parts.glows = [core];
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      const shard = mesh(octa(0.16), glass, Math.cos(a) * 0.95, 1.3 + Math.sin(i * 1.7) * 0.4, Math.sin(a) * 0.95);
      g.add(shard);
      parts.segs.push(shard);
    }
    const ring = mesh(torus(0.85, 0.03, 24), mat(0x8ae8ff, { emissive: 0x5ad8ff, ei: 1.6, transparent: true, opacity: 0.7 }), 0, 1.3, 0);
    ring.rotation.x = Math.PI / 2.2;
    g.add(ring);
    parts.spinners.push({ obj: ring, axis: 'z', speed: 0.9 });
    const base = mesh(cyl(0.3, 0.5, 0.5, 8), mat(0x2a3a4a, { metal: 0.7 }), 0, 0.3, 0);
    g.add(base);
  } else if (type === 'zhieying') {
    // 蛰影：暗色斗篷身影 + 红眼
    const cloak = mat(0x1a1a22, { rough: 0.85, metal: 0.1, emissive: 0x3a0a0a, ei: 0.6, flat: true });
    const red = mat(0xff3a5a, { emissive: 0xff1a3a, ei: 2.2 });
    const bodyCone = mesh(cone(0.55, 1.7, 7), cloak, 0, 0.95, 0);
    g.add(bodyCone);
    parts.head = bodyCone;
    const hood = mesh(sph(0.34, 10), cloak, 0, 1.85, 0);
    g.add(hood);
    for (const s of [-1, 1]) {
      const eye = mesh(sph(0.07, 8), red, s * 0.13, 1.88, 0.28);
      g.add(eye);
      parts.glows = parts.glows || []; parts.glows.push(eye);
    }
    // 披风下摆
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      const tatter = mesh(cone(0.12, 0.5, 4), cloak, Math.cos(a) * 0.42, 0.25, Math.sin(a) * 0.42);
      tatter.rotation.x = Math.PI;
      g.add(tatter);
      parts.segs.push(tatter);
    }
    const aura = mesh(torus(0.7, 0.03, 24), red, 0, 0.08, 0);
    aura.rotation.x = Math.PI / 2;
    g.add(aura);
    parts.aura = aura;
  }
  g.userData.parts = parts;
  cloneMaterials(g, parts);
  return { group: g, parts };
}

// 模型逐帧动画
export function animateTowerModel(model, t, simTime, state = {}, dt = 0.016) {
  const p = model.parts;
  if (!p) return;
  for (const s of p.spinners || []) {
    if (s.axis === 'y') s.obj.rotation.y = simTime * s.speed;
    else s.obj.rotation.z = simTime * s.speed;
  }
  if (p.turret) {
    // 炮塔平滑转向 + 攻击后坐
    const cur = p.turret.rotation.y;
    let diff = ((t.facing - cur + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    p.turret.rotation.y = cur + diff * Math.min(1, dt * 10);
    const recoil = t.attackAnim > 0 ? Math.sin(t.attackAnim / 0.25 * Math.PI) * 0.12 : 0;
    p.turret.position.z = -recoil;
  }
  if (p.glob) p.glob.position.y = (t.level >= 2 ? 1.5 : 1.1) + 0.42 + Math.sin(simTime * 2.2) * 0.06;
  if (p.glowBall) { const k = 0.24 + Math.sin(simTime * 3) * 0.08; p.glowBall.material.opacity = k; p.glowBall.scale.setScalar(1 + Math.sin(simTime * 3) * 0.08); }
  if (p.arc) {
    const on = state.isolated ? 1 : 0.35;
    p.arc.material.emissiveIntensity = (1.6 + Math.sin(simTime * 20) * 0.8) * on;
    p.arc.scale.x = 0.8 + Math.sin(simTime * 13) * 0.25;
  }
  if (p.head && t.attackAnim > 0 && !p.turret) {
    const k = Math.sin(t.attackAnim / 0.25 * Math.PI);
    p.head.scale.setScalar(1 + k * 0.08);
  } else if (p.head && !p.turret) {
    p.head.scale.setScalar(1);
  }
  // 受击闪白（按实例材质，结束即恢复）
  const flashing = t.flash > 0;
  for (const m of p.mats || []) {
    if (m.emissive && !m.userData.noFlash) {
      m.emissiveIntensity = flashing ? (m.userData.baseEi ?? 1) + 2.5 : (m.userData.baseEi ?? 1);
    }
  }
}

export function animateEnemyModel(model, e, simTime, dt = 0.016) {
  const p = model.parts;
  if (!p) return;
  const t = simTime + (e.animT || 0);
  for (const s of p.spinners || []) {
    if (s.axis === 'y') s.obj.rotation.y = t * s.speed;
    else s.obj.rotation.z = t * s.speed;
  }
  if (e.type === 'worm') {
    p.segs.forEach((s, i) => {
      s.position.y = 0.3 + Math.sin(t * 8 - i * 0.9) * 0.07;
      s.position.x = Math.sin(t * 8 - i * 0.9) * 0.05;
    });
  } else if (e.type === 'flood') {
    p.segs.forEach((s, i) => {
      const a = t * 2.4 + i * 2.4;
      const r = 0.3 + (i % 4) * 0.09;
      s.position.set(Math.cos(a) * r, 0.3 + Math.sin(a * 1.7 + i) * 0.22, Math.sin(a) * r);
      s.rotation.x = a; s.rotation.y = a * 1.3;
    });
  } else if (e.type === 'trojan') {
    if (p.disguise) p.disguise.visible = e.disguised;
    if (p.revealedForm) {
      p.revealedForm.visible = !e.disguised;
      p.revealedForm.rotation.y = t * 1.5;
    }
  } else if (e.type === 'fakeap') {
    model.group.position.y = (e.y || 2.6);
    if (p.wave) {
      const k = (t * 0.8) % 1;
      p.wave.scale.setScalar(0.6 + k * 1.6);
      p.wave.material.opacity = 0.6 * (1 - k);
    }
  } else if (e.type === 'packer') {
    if (p.aura) {
      const k = (t * 0.7) % 1;
      p.aura.scale.setScalar(0.7 + k * 0.8);
      p.aura.material.opacity = 0.5 * (1 - k);
    }
  } else if (e.type === 'wangui') {
    p.segs.forEach((s, i) => {
      s.position.y = 0.7 + (i % 3) * 0.25 + Math.sin(t * 2 + i) * 0.12;
    });
    if (p.head) p.head.rotation.y = Math.sin(t * 0.8) * 0.3;
  } else if (e.type === 'shenlou') {
    p.segs.forEach((s, i) => {
      const a = t * 0.9 + i * 1.26;
      s.position.x = Math.cos(a) * 0.95;
      s.position.z = Math.sin(a) * 0.95;
      s.position.y = 1.3 + Math.sin(t * 1.3 + i * 1.7) * 0.4;
      s.rotation.y = a;
    });
  } else if (e.type === 'zhieying') {
    model.group.position.y = Math.sin(t * 1.6) * 0.08;
    if (p.aura) {
      const k = (t * 0.9) % 1;
      p.aura.scale.setScalar(0.7 + k * 0.9);
      p.aura.material.opacity = 0.7 * (1 - k);
    }
    p.segs.forEach((s, i) => { s.rotation.z = Math.sin(t * 2 + i) * 0.15; });
  }
  // 移动起伏（地面单位行进时的身体律动）
  if (!e.flying && e.state === 'march' && !(e.rooted > 0) && e.type !== 'worm' && e.type !== 'flood') {
    model.group.position.y += Math.abs(Math.sin(t * 7)) * 0.07;
    model.group.rotation.z = Math.sin(t * 7) * 0.04;
  } else if (!e.flying) {
    model.group.rotation.z = 0;
  }
  // 攻击前冲
  if (e.attackAnim > 0) {
    const k = Math.sin(e.attackAnim / 0.3 * Math.PI);
    model.group.scale.setScalar((e.scale || 1) * (1 + k * 0.12));
  } else {
    model.group.scale.setScalar(e.scale || 1);
  }
  // 受击闪白（按实例材质，结束即恢复）
  const flashing = e.hitFlash > 0;
  for (const m of p.mats || []) {
    if (m.emissive && !m.userData.noFlash) {
      m.emissiveIntensity = flashing ? (m.userData.baseEi ?? 1) + 2.5 : (m.userData.baseEi ?? 1);
    }
  }
}

let _brickTex = null;
function firewallBrickTexture() {
  if (_brickTex) return _brickTex;
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#3a2018'; ctx.fillRect(0, 0, 128, 128); // 灰缝
  const bw = 32, bh = 16;
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * (bw / 2);
    for (let col = -1; col < 5; col++) {
      const x = col * bw + off + 1, y = row * bh + 1;
      const shade = 0.75 + ((row * 7 + col * 13) % 5) * 0.06;
      const r = Math.floor(138 * shade), g = Math.floor(74 * shade), b = Math.floor(58 * shade);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, bw - 2, bh - 2);
      // 砖面高光
      ctx.fillStyle = 'rgba(255,180,140,0.08)';
      ctx.fillRect(x, y, bw - 2, 2);
    }
  }
  _brickTex = new THREE.CanvasTexture(cv);
  _brickTex.wrapS = _brickTex.wrapT = THREE.RepeatWrapping;
  _brickTex.repeat.set(2, 1.5);
  _brickTex.colorSpace = THREE.SRGBColorSpace;
  _brickTex.anisotropy = 4;
  return _brickTex;
}
