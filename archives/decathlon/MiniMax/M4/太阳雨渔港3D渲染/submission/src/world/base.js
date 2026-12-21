// 底座、码头、岸壁、台阶、滑道、防波堤、灯塔、消波块、水洼
import * as THREE from 'three';
import { B, BOTTOM_Y, WATER_Y, FRONT_Z, ARM_X, ARM_Z0, BW, FAR_BW, HILL, SLIP, PLAT, STEPS, LIGHTHOUSE, TETRAPODS, PUDDLES } from './layout.js';
import { Builder, M, box, cyl, sph, tor, quad, rectXY, rectZY, rectXZ, setColor, colorBands, flat, merge, lathe, pipe, mesh, register } from '../core/geo.js';
import { toon, MAT, U, glassMat, GLSL_CLOUD } from '../core/toon.js';
import * as TX from '../core/textures.js';
import { RNG, fbm, vnoise, smooth, TAU, lerp } from '../core/util.js';

/** 海床高度 */
export function seabedY(x, z) {
  const dWall = Math.min(ARM_X - x, FRONT_Z - z);
  let y = -3.9 - 2.2 * smooth(0, 24, dWall);
  y += (fbm(x * 0.16 + 3.1, z * 0.16 + 7.7, 3) - 0.5) * 1.3;
  y += (vnoise(x * 0.9, z * 0.9) - 0.5) * 0.2;
  const dx = Math.max(0, Math.abs(x - (SLIP.x0 + SLIP.x1) / 2) - (SLIP.x1 - SLIP.x0) / 2 - 0.3), dz = Math.max(0, z - (SLIP.zBot + 0.6));
  const d = Math.hypot(dx, dz);
  if (d < 6) y = Math.max(y, -2.75 - d * 0.6);
  // 消波块下的抛石堆
  for (const [mx, mz, mr, mh] of [[-18.7, 5.0, 3.8, -1.95], [-5.9, -12.9, 3.4, -2.0], [8.0, -16.4, 3.2, -2.1]]) {
    const dd = Math.hypot(x - mx, z - mz);
    if (dd < mr) y = Math.max(y, mh - 1.9 * (dd / mr) * (dd / mr));
  }
  if (x > -6.5 && x < 5 && z < BW.z0 && z > BW.z0 - 3.2) y = Math.max(y, -2.2 - Math.max(0, BW.z0 - z - 1.0) * 1.0 - Math.max(0, x - 3.5) * 0.8);
  return Math.min(y, -1.95);
}
/** 山坡高度（带梯田） */
export function hillY(x, z) {
  const u = Math.min(1, Math.max(0, (x - HILL.x0) / (HILL.x1 - HILL.x0)));
  const v = Math.min(1, Math.max(0, (HILL.z1 - z) / (HILL.z1 - HILL.z0)));
  let h = 0.55 + 5.3 * Math.pow(0.42 * v + 0.58 * u, 1.2) + (fbm(x * 0.35 + 9, z * 0.35 + 2, 2) - 0.5) * 0.5;
  const st = 1.3, t = h / st, f = t - Math.floor(t);
  h = (Math.floor(t) + smooth(0.62, 0.9, f)) * st;
  return Math.max(0.5, h);
}

const WALL_V = (y) => (y + 5.5) / 5.6;
function wallZ(b, mat, x, z0, z1, y0, y1, facing) {
  b.add(rectZY(z0, y0, z1, y1, x, z0 / 8, WALL_V(y0), z1 / 8, WALL_V(y1), facing < 0), mat);
}
function wallX(b, mat, z, x0, x1, y0, y1, facing) {
  const v0 = WALL_V(y0), v1 = WALL_V(y1);
  const g = facing > 0
    ? rectXY(x0, y0, x1, y1, z, x0 / 8, v0, x1 / 8, v1)
    : quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], [[x1 / 8, v0], [x0 / 8, v0], [x0 / 8, v1], [x1 / 8, v1]]);
  b.add(g, mat);
}
/** 沿边缘的裙边（剖面），pts: [[a, yTop], ...]，dir: 'x' 表示边缘沿 x 方向（z 固定） */
function skirt(b, mat, pts, yBot, fixed, dir, facing, uScale = 8, vRange = 8) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [a0, y0] = pts[i], [a1, y1] = pts[i + 1];
    const v0 = (y0 - yBot) / vRange, v1 = (y1 - yBot) / vRange;
    if (dir === 'x') {
      const g = facing > 0
        ? quad([a0, yBot, fixed], [a1, yBot, fixed], [a1, y1, fixed], [a0, y0, fixed], [[a0 / uScale, 0], [a1 / uScale, 0], [a1 / uScale, v1], [a0 / uScale, v0]])
        : quad([a1, yBot, fixed], [a0, yBot, fixed], [a0, y0, fixed], [a1, y1, fixed], [[a1 / uScale, 0], [a0 / uScale, 0], [a0 / uScale, v0], [a1 / uScale, v1]]);
      b.add(g, mat);
    } else {
      const g = facing > 0
        ? quad([fixed, yBot, a1], [fixed, yBot, a0], [fixed, y0, a0], [fixed, y1, a1], [[a1 / uScale, 0], [a0 / uScale, 0], [a0 / uScale, v0], [a1 / uScale, v1]])
        : quad([fixed, yBot, a0], [fixed, yBot, a1], [fixed, y1, a1], [fixed, y0, a0], [[a0 / uScale, 0], [a1 / uScale, 0], [a1 / uScale, v1], [a0 / uScale, v0]]);
      b.add(g, mat);
    }
  }
}

export function buildBase(scene) {
  const b = new Builder();
  const rng = new RNG(101);
  const detail = TX.concreteDetail();
  const { stain, wet } = TX.quayStain();
  const mats = {
    quayTop: toon({ map: detail, stain: { map: stain, wet, rect: [-B, B, 1 / (2 * B), -1 / (2 * B)] }, groundRefl: true, sheen: 0.2, spec: 0.42, specT: 0.62, shin: 26, edge: 0.7 }),
    concrete: toon({ map: detail, sheen: 0.2, spec: 0.35, specT: 0.62, shin: 26, edge: 0.85 }),
    wall: toon({ map: TX.quayWallTex(), sheen: 0.08 }),
    section: toon({ map: TX.sectionTex(), edge: 0.8 }),
    sand: toon({ map: TX.soilTex('sand'), edge: 0.8 }),
    soil: toon({ map: TX.soilTex('soil'), edge: 0.8 }),
    hazard: toon({ map: TX.hazardTex(), sheen: 0.2, spec: 0.3 }),
    stone: toon({ map: TX.stoneTex() }),
    haze: toon({ vertexColors: true, edge: 0.3 }),
  };
  const out = { mats };

  // ---- 底座底板 ----
  b.add(box(2 * B + 1.0, 0.8, 2 * B + 1.0), MAT.paint, M(0, BOTTOM_Y - 0.4, 0), 0x1f3038);
  b.add(box(2 * B + 0.3, 0.12, 2 * B + 0.3), MAT.paint, M(0, BOTTOM_Y + 0.02, 0), 0x34484f);

  // ---- 码头顶面 ----
  const top = (x0, z0, x1, z1) => b.add(rectXZ(x0, z0, x1, z1, 0, x0 / 5, z0 / 5, x1 / 5, z1 / 5), mats.quayTop);
  top(-B, FRONT_Z, SLIP.x0, B); top(SLIP.x1, FRONT_Z, B, B); top(SLIP.x0, SLIP.zTop, SLIP.x1, B);
  top(ARM_X, ARM_Z0, B, FRONT_Z); top(ARM_X, BW.z0, 11, ARM_Z0);

  // ---- 临水岸壁 ----
  wallZ(b, mats.wall, ARM_X, ARM_Z0, FRONT_Z, -5.6, 0, -1);
  wallX(b, mats.wall, FRONT_Z, -B, SLIP.x0, -5.6, 0, -1);
  wallX(b, mats.wall, FRONT_Z, SLIP.x1, ARM_X, -5.6, 0, -1);
  wallX(b, mats.wall, BW.z0, ARM_X, 11, -5.6, 0, -1);

  // ---- 底座外侧壁（码头剖面） ----
  const sec = (g) => b.add(g, mats.section);
  sec(rectXY(-B, BOTTOM_Y, B, 0, B, -B / 8, 0, B / 8, 1));
  sec(rectZY(ARM_Z0, BOTTOM_Y, B, 0, B, ARM_Z0 / 8, 0, B / 8, 1));
  sec(rectZY(FRONT_Z, BOTTOM_Y, B, 0, -B, FRONT_Z / 8, 0, B / 8, 1, true));
  sec(quad([B, BOTTOM_Y, -B], [HILL.x0, BOTTOM_Y, -B], [HILL.x0, 0, -B], [B, 0, -B], [[B / 8, 0], [HILL.x0 / 8, 0], [HILL.x0 / 8, 1], [B / 8, 1]]));

  // ---- 滑道 ----
  {
    const { x0, x1, zTop, zBot, yBot } = SLIP;
    const len = Math.hypot(zTop - zBot, yBot), ang = Math.atan2(-yBot, zTop - zBot);
    const ramp = quad([x0, 0, zTop], [x1, 0, zTop], [x1, yBot, zBot], [x0, yBot, zBot], [[0, 0], [(x1 - x0) / 5, 0], [(x1 - x0) / 5, len / 5], [0, len / 5]]);
    b.add(ramp, mats.concrete, null, 0xdfe3df);
    // 防滑槽
    for (let i = 1; i < 26; i++) {
      const t = i / 26, z = lerp(zTop, zBot, t), y = lerp(0, yBot, t) + 0.012;
      b.add(box(x1 - x0 - 0.3, 0.03, 0.07), MAT.paint, M((x0 + x1) / 2, y, z, ang, 0, 0), 0x9aa6a6);
    }
    // 滑道两侧壁
    const side = (x, facing) => {
      const pts = [[zBot, -5.6], [zBot, yBot], [zTop, 0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const [a0, ya] = pts[i], [a1, yb] = pts[i + 1];
        if (facing > 0) b.add(quad([x, ya, a1], [x, ya, a0], [x, yb, a0], [x, yb, a1], [[a1 / 8, WALL_V(ya)], [a0 / 8, WALL_V(ya)], [a0 / 8, WALL_V(yb)], [a1 / 8, WALL_V(yb)]]), mats.wall);
        else b.add(quad([x, ya, a0], [x, ya, a1], [x, yb, a1], [x, yb, a0], [[a0 / 8, WALL_V(ya)], [a1 / 8, WALL_V(ya)], [a1 / 8, WALL_V(yb)], [a0 / 8, WALL_V(yb)]]), mats.wall);
      }
    };
    side(x0, 1); side(x1, -1);
    // 滑道端部
    wallX(b, mats.wall, zBot, x0, x1, -5.6, yBot, -1);
  }

  // ---- 上下船平台与台阶 ----
  {
    const P = PLAT, S = STEPS;
    b.add(rectXZ(P.x0, P.z0, P.x1, P.z1, P.y, P.x0 / 5, P.z0 / 5, P.x1 / 5, P.z1 / 5), mats.concrete, null, 0xd6dbd7);
    wallZ(b, mats.wall, P.x0, P.z0, P.z1, -5.6, P.y, -1);
    wallX(b, mats.wall, P.z0, P.x0, P.x1, -5.6, P.y, 1);
    const rise = -P.y / 3, run = (S.z1 - S.z0) / 3;
    for (let k = 0; k < 2; k++) {
      const z1 = S.z1 - k * run, z0 = z1 - run, y = -(k + 1) * rise;
      b.add(box(S.x1 - S.x0, y + 0.6 - P.y, run), mats.concrete, M((S.x0 + S.x1) / 2, (y + P.y - 0.6) / 2 + 0.0, (z0 + z1) / 2), 0xdde1dd);
    }
    // 平台护轮坎（黄黑）
    curb(b, mats.hazard, P.x0 + 0.12, P.z0 + 0.02, P.x0 + 0.36, P.z1 - 0.02, P.y, 0.14);
    // 铁梯（锈蚀）
    ladder(b, P.x0 - 0.06, 6.2, -1, P.y, -2.3, 0);
    ladder(b, ARM_X - 0.06, -9.9, -1, 0, -2.6, 0);
    ladder(b, 2.6, FRONT_Z - 0.06, 0, 0, -2.6, Math.PI / 2);
  }
  // 系船环
  for (const [x, z, ax] of [[-9.6, FRONT_Z - 0.05, 0], [-4.2, FRONT_Z - 0.05, 0], [1.6, FRONT_Z - 0.05, 0], [ARM_X - 0.05, -8.2, 1], [ARM_X - 0.05, -3.0, 1], [ARM_X - 0.05, 3.2, 1], [ARM_X - 0.05, -10.4, 1]]) {
    const ry = ax ? Math.PI / 2 : 0;
    b.add(tor(0.15, 0.032, 6, 14), MAT.wet, M(x, -0.48, z, 0, ry, 0), 0x8c5a3c);
    b.add(box(0.2, 0.12, 0.08), MAT.wet, M(x + (ax ? 0.03 : 0), -0.3, z + (ax ? 0 : 0.03), 0, ry, 0), 0x6f4a36);
  }

  // ---- 护轮坎（黄黑警示条） ----
  curb(b, mats.hazard, SLIP.x1 + 0.15, FRONT_Z + 0.14, PLAT.x0 - 0.1, FRONT_Z + 0.44, 0, 0.24);
  curb(b, mats.hazard, ARM_X + 0.14, ARM_Z0 + 0.1, ARM_X + 0.44, PLAT.z0 - 0.1, 0, 0.24);
  curb(b, mats.hazard, SLIP.x0 - 0.44, FRONT_Z + 0.14, SLIP.x0 - 0.14, SLIP.zTop, 0, 0.24);
  curb(b, mats.hazard, 11.05, BW.z0 + 0.1, 11.35, ARM_Z0 - 0.1, 0, 0.24);

  // ---- 短防波堤 ----
  {
    const W = BW;
    b.add(rectXZ(W.x0, W.z0, W.x1, W.z1, W.top, W.x0 / 5, W.z0 / 5, W.x1 / 5, W.z1 / 5), mats.concrete, null, 0xdfe3df);
    wallX(b, mats.wall, W.z1, W.x0, W.x1, -5.6, W.top, 1);
    wallX(b, mats.wall, W.z0, W.x0, W.x1, -5.6, W.top, -1);
    wallZ(b, mats.wall, W.x0, W.z0, W.z1, -5.6, W.top, -1);
    // 胸墙
    b.add(box(W.x1 - W.x0 - 1.2, 0.8, 0.36), mats.concrete, M((W.x0 + 1.2 + W.x1) / 2, W.top + 0.4, W.z0 + 0.18), 0xe2e5e1);
    // 堤根台阶
    for (let k = 0; k < 2; k++) b.add(box(0.5, 0.18 * (k + 1), W.z1 - W.z0), mats.concrete, M(ARM_X + 0.25 + (1 - k) * 0.5 - 0.25, 0.09 * (k + 1), (W.z0 + W.z1) / 2), 0xdde1dd);
    // 堤端灯塔基座
    b.add(cyl(1.3, 1.4, 6.6, 20), mats.concrete, M(LIGHTHOUSE.x, W.top + 0.25 - 3.3, LIGHTHOUSE.z), 0xe4e7e3);
    b.add(tor(1.3, 0.05, 6, 24), MAT.paint, M(LIGHTHOUSE.x, W.top + 0.56, LIGHTHOUSE.z, Math.PI / 2, 0, 0), 0x9aa6a6);
    ladder(b, W.x0 - 0.06, -12.2, -1, W.top, -2.6, 0);
  }

  // ---- 远处长防波堤（淡雾） ----
  {
    const F = FAR_BW;
    const hz = 0xc3d6da, hz2 = 0xd3e2e4, hz3 = 0xa9c3c9;
    b.add(box(F.x1 - F.x0, 4.6, F.z1 - F.z0), mats.haze, M((F.x0 + F.x1) / 2, F.top - 2.3, (F.z0 + F.z1) / 2), hz);
    b.add(box(F.x1 - F.x0 - 0.6, 0.5, 0.3), mats.haze, M((F.x0 + F.x1) / 2, F.top + 0.25, F.z0 + 0.15), hz2);
    b.add(box(F.x1 - F.x0 + 0.4, 0.5, 0.4), mats.haze, M((F.x0 + F.x1) / 2, F.top - 0.9, F.z1 + 0.1), hz3);
    // 小灯标
    b.add(cyl(0.16, 0.2, 1.5, 8), mats.haze, M(F.x1 - 0.6, F.top + 0.75, (F.z0 + F.z1) / 2), 0xe6eef0);
    b.add(cyl(0.2, 0.2, 0.22, 8), mats.haze, M(F.x1 - 0.6, F.top + 1.6, (F.z0 + F.z1) / 2), 0xd98a80);
    for (let i = 0; i < 9; i++) {   // 堤上小灯
      b.add(box(0.1, 0.3, 0.1), mats.haze, M(F.x0 + 1.5 + i * 2.8, F.top + 0.15, F.z1 - 0.12), 0xe9f0f1);
    }
  }

  // ---- 山坡土层剖面 + 西侧护岸 ----
  {
    const n = 40, ptsR = [], ptsB = [], ptsW = [];
    for (let i = 0; i <= n; i++) {
      const z = lerp(HILL.z0, HILL.z1, i / n); ptsR.push([z, hillY(B, z)]);
      const x = lerp(HILL.x0, B, i / n); ptsB.push([x, hillY(x, HILL.z0)]);
      const zw = lerp(HILL.z0, BW.z0, i / n); ptsW.push([zw, hillY(HILL.x0, zw)]);
    }
    skirt(b, mats.soil, ptsR, BOTTOM_Y, B, 'z', 1, 6, 6);
    skirt(b, mats.soil, ptsB, BOTTOM_Y, HILL.z0, 'x', -1, 6, 6);
    skirt(b, mats.stone, ptsW, -5.6, HILL.x0, 'z', -1, 4, 4);
  }

  const meshes = b.build(scene);
  out.meshes = meshes;
  out.quayTopMesh = meshes.find((m) => m.material === mats.quayTop);

  // ---- 消波块 ----
  {
    const leg = cyl(0.2, 0.3, 0.95, 10); leg.translate(0, 0.5, 0);
    const dirs = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
    const parts = [sph(0.36, 10, 8)];
    for (const d of dirs) {
      const g = leg.clone();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...d).normalize());
      g.applyQuaternion(q);
      const p = new THREE.Vector3(...d).normalize().multiplyScalar(0.12);
      g.translate(p.x, p.y, p.z);
      parts.push(g);
    }
    const geo = merge(parts);
    setColor(geo, 0xffffff);
    const im = register(new THREE.InstancedMesh(geo, MAT.paint, TETRAPODS.length));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    TETRAPODS.forEach((t, i) => {
      e.set(rng.range(-0.25, 0.25), rng.next() * TAU, rng.range(-0.25, 0.25)); q.setFromEuler(e);
      const base = t.y !== undefined ? WATER_Y + t.y : Math.max(seabedY(t.x, t.z) + 0.5 * t.s, WATER_Y - 0.3);
      m.compose(new THREE.Vector3(t.x, base, t.z), q, new THREE.Vector3(t.s, t.s, t.s));
      im.setMatrixAt(i, m);
      const k = rng.range(0.86, 1.0);
      col.setRGB(0.80 * k, 0.82 * k, 0.80 * k);
      im.setColorAt(i, col);
    });
    im.castShadow = true; im.receiveShadow = true; im.layers.set(0);
    scene.add(im);
  }

  // ---- 水洼 ----
  {
    const pm = new THREE.ShaderMaterial({
      uniforms: { uRefl: U.uReflGround, uReflM: U.uReflGroundM, uFogColor: U.uFogColor, uFog: U.uFog, uSky: U.uSkyColor, uCloudTex: U.uCloudTex, uCloud: U.uCloud, uBand: U.uBand, uSunDirW: U.uSunDirW, uDim: U.uDim },
      vertexShader: /* glsl */`varying vec3 vWorld; varying vec2 vP; void main(){ vP = position.xy; vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: /* glsl */`
        varying vec3 vWorld; varying vec2 vP;
        uniform sampler2D uRefl; uniform mat4 uReflM; uniform vec3 uFogColor; uniform vec3 uFog; uniform vec3 uSky;
        ${GLSL_CLOUD}
        void main(){
          vec4 rc = uReflM * vec4(vWorld, 1.0);
          vec3 rf = texture2D(uRefl, rc.xy / rc.w).rgb;
          rf = floor(rf * 6.0 + 0.5) / 6.0;
          float cs = cloudShade(vWorld);
          vec3 col = mix(rf, uSky, 0.10) * (0.55 + 0.45 * cs);
          float r = length(vP);
          float rim = smoothstep(0.80, 1.0, r);
          col = mix(col, col * 0.86 + vec3(0.02, 0.05, 0.06), rim * 0.6);
          float fd = distance(cameraPosition, vWorld);
          col = mix(col, uFogColor, smoothstep(uFog.x, uFog.y, fd) * uFog.z);
          gl_FragColor = vec4(col, 0.93);
        }`,
      transparent: true, depthWrite: false,
    });
    const geos = [];
    PUDDLES.forEach((p, i) => {
      const g = new THREE.CircleGeometry(1, 40);
      const pos = g.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const x = pos.getX(k), y = pos.getY(k), a = Math.atan2(y, x), r = Math.hypot(x, y);
        const rr = r * (1 + 0.16 * Math.sin(3 * a + i * 1.7) + 0.09 * Math.sin(5 * a + i * 2.9) + 0.05 * Math.sin(8 * a + i));
        pos.setXY(k, Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.applyMatrix4(M(p.x, 0.012 + i * 0.0008, p.z, -Math.PI / 2, 0, p.rot, p.rx, p.rz, 1));
      geos.push(g);
    });
    const puddle = new THREE.Mesh(merge(geos), pm);
    puddle.layers.set(1); puddle.renderOrder = 2;
    scene.add(puddle);
    out.puddle = puddle; out.puddleMat = pm;
  }

  // ---- 灯塔 ----
  out.lighthouse = buildLighthouse(scene, mats);
  return out;
}

/** 护轮坎：顶面 + 两侧面（黄黑斜纹） */
function curb(b, mat, x0, z0, x1, z1, y, h) {
  const alongX = (x1 - x0) > (z1 - z0);
  const L = alongX ? x1 - x0 : z1 - z0, u1 = L / 2.4;
  if (alongX) {
    b.add(rectXZ(x0, z0, x1, z1, y + h, 0, 0, u1, 0.35), mat);
    b.add(rectXY(x0, y, x1, y + h, z1, 0, 0.35, u1, 0.7), mat);
    b.add(quad([x1, y, z0], [x0, y, z0], [x0, y + h, z0], [x1, y + h, z0], [[u1, 0.35], [0, 0.35], [0, 0.7], [u1, 0.7]]), mat);
    b.add(rectZY(z0, y, z1, y + h, x0, 0, 0.35, 0.35, 0.7, true), mat);
    b.add(rectZY(z0, y, z1, y + h, x1, 0, 0.35, 0.35, 0.7, false), mat);
  } else {
    b.add(rectXZ(x0, z0, x1, z1, y + h, 0, 0, 0.35, u1), mat);
    b.add(rectZY(z0, y, z1, y + h, x1, 0, 0.35, u1, 0.7, false), mat);
    b.add(rectZY(z0, y, z1, y + h, x0, 0, 0.35, u1, 0.7, true), mat);
    b.add(rectXY(x0, y, x1, y + h, z1, 0, 0.35, 0.35, 0.7), mat);
    b.add(quad([x1, y, z0], [x0, y, z0], [x0, y + h, z0], [x1, y + h, z0], [[0.35, 0.35], [0, 0.35], [0, 0.7], [0.35, 0.7]]), mat);
  }
}

/** 锈蚀铁梯：ax=0 贴 x=const 墙面(朝 -x)，ry=π/2 贴 z=const 墙面 */
function ladder(b, x, z, dir, yTop, yBot, ry) {
  const col = 0x8f5a3a, h = yTop - yBot, w = 0.42;
  const g = [];
  for (const s of [-1, 1]) g.push(box(0.05, h + 0.5, 0.05).applyMatrix4(M(0, (yTop + yBot) / 2 + 0.25, s * w / 2)));
  for (let y = yBot + 0.2; y < yTop + 0.3; y += 0.3) g.push(box(0.04, 0.04, w).applyMatrix4(M(0, y, 0)));
  const m = merge(g);
  b.add(m, MAT.wet, M(x, 0, z, 0, ry, 0), col);
}

function buildLighthouse(scene, mats) {
  const b = new Builder();
  const { x, z } = LIGHTHOUSE, y0 = BW.top + 0.55, H = 4.1;
  const tower = cyl(0.43, 0.62, H, 20, false); tower.translate(0, H / 2, 0);
  const tb = colorBands(tower, [[H * 0.25, 0xd8493a], [H * 0.5, 0xf6f4ee], [H * 0.75, 0xd8493a], [H + 1, 0xf6f4ee]]);
  b.add(tb, MAT.paint, M(x, y0, z));
  // 门、窗
  b.add(box(0.34, 0.72, 0.08), MAT.paint, M(x + 0.6, y0 + 0.36, z + 0.05, 0, Math.PI / 2 - 0.08, 0), 0x7c3a30);
  b.add(box(0.2, 0.3, 0.06), MAT.paint, M(x - 0.15, y0 + 2.2, z + 0.5, 0, -0.3, 0), 0x35505c);
  b.add(box(0.2, 0.3, 0.06), MAT.paint, M(x - 0.5, y0 + 3.3, z - 0.1, 0, Math.PI / 2, 0), 0x35505c);
  // 环廊
  b.add(cyl(0.82, 0.7, 0.12, 20), MAT.paint, M(x, y0 + H + 0.02, z), 0xe9e7e0);
  b.add(tor(0.78, 0.025, 6, 24), MAT.wet, M(x, y0 + H + 0.58, z, Math.PI / 2, 0, 0), 0x2f4a52);
  b.add(tor(0.78, 0.02, 6, 24), MAT.wet, M(x, y0 + H + 0.32, z, Math.PI / 2, 0, 0), 0x2f4a52);
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; b.add(cyl(0.02, 0.02, 0.56, 5), MAT.wet, M(x + Math.cos(a) * 0.78, y0 + H + 0.32, z + Math.sin(a) * 0.78), 0x2f4a52); }
  // 灯室
  const ly = y0 + H + 0.1;
  b.add(cyl(0.4, 0.4, 0.16, 16), MAT.paint, M(x, ly + 0.08, z), 0xf2f0ea);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; b.add(box(0.035, 0.62, 0.035), MAT.paint, M(x + Math.cos(a) * 0.36, ly + 0.47, z + Math.sin(a) * 0.36), 0xe9e7e0); }
  const dome = lathe([[0.0, 0.36], [0.16, 0.33], [0.3, 0.22], [0.42, 0.06], [0.44, 0.0]], 16);
  b.add(dome, MAT.gloss, M(x, ly + 0.78, z), 0xd8493a);
  b.add(sph(0.07, 8, 6), MAT.wet, M(x, ly + 1.2, z), 0xd9b45a);
  b.add(cyl(0.012, 0.012, 0.4, 4), MAT.wet, M(x, ly + 1.38, z), 0x8a8f90);
  const meshes = b.build(scene);
  // 灯室玻璃
  const gl = new THREE.Mesh(cyl(0.355, 0.355, 0.6, 16, true), glassMat({ opacity: 0.14 }));
  gl.position.set(x, ly + 0.46, z); gl.layers.set(1); gl.renderOrder = 4;
  scene.add(gl);
  // 灯（点亮时发光）
  const lampMat = new THREE.ShaderMaterial({
    uniforms: { uOn: { value: 0 }, uColor: { value: new THREE.Color(1.0, 0.93, 0.66) } },
    vertexShader: `void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float uOn; uniform vec3 uColor; void main(){ gl_FragColor = vec4(mix(vec3(0.78,0.80,0.74), uColor*1.25, uOn), 1.0); }`,
  });
  const lamp = new THREE.Mesh(sph(0.17, 10, 8), lampMat);
  lamp.position.set(x, ly + 0.44, z); lamp.layers.set(0);
  scene.add(lamp); register(lamp);
  return { x, y: ly + 0.44, z, lampMat };
}
