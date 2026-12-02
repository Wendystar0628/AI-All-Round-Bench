// Container port: quay, cranes, yard, high masts, straddle carriers, ship, distant city.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxG, beam, buildCrane } from './cranes.js';
import { buildShip } from './ship.js';
import { patchPort, addLamp } from './portLighting.js';
import { mulberry32 } from '../materials/noise.js';
import { GU } from '../core/globals.js';
import * as G from '../mech/geo.js';

export const DECK_Y = 16;
export const QUAY_Z = -60;
export const CRANES = [
  { x: -128, boom: 0, trolleyZ: 32, hoistY: 34, withBox: true },
  { x: -212, boom: 0, trolleyZ: 22, hoistY: 34, withBox: false },
  { x: 82, boom: -1.32, trolleyZ: 0, hoistY: 0, withBox: false },
];
export const SHIP = { x0: -372, z: -36 }; // stern at x0+300? (local x 0 = stern)

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const nonIdx = (arr) => mergeGeometries(arr.map(g => (g.index ? g.toNonIndexed() : g)));

// ------------------------------------------------------------------ containers
export function makeContainerSystem() {
  const geo = new THREE.BoxGeometry(12.19, 2.59, 2.44);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.35 });
  patchPort(mat, {
    key: 'container',
    vertPars: 'varying vec3 vLoc; varying float vIid;',
    vertMain: 'vLoc = position; vIid = float(gl_InstanceID);',
    fragPars: 'varying vec3 vLoc; varying float vIid;',
    fragColor: /* glsl */`
      float h1 = fract(sin(vIid * 12.9898) * 43758.5453);
      float h2 = fract(sin(vIid * 78.233) * 12345.678);
      vec3 lp = vLoc;
      vec3 an = abs(normalize(vPN));
      // corrugation on long sides & ends
      float corr = 0.5 + 0.5 * sin(lp.x * 20.9);
      float corrE = 0.5 + 0.5 * sin(lp.z * 20.9);
      float rail = step(1.12, abs(lp.y));
      float n = texture(uNoise, vPW * 0.08).g;
      float nn = texture(uNoise, vPW * 0.6).a;
      vec3 c = diffuseColor.rgb;
      c *= 0.72 + 0.28 * corr * (1.0 - rail);
      c *= 0.8 + 0.4 * n;
      // rust streaks
      float rs = smoothstep(0.55, 0.85, texture(uNoise, vec3(vPW.x * 0.6, vPW.y * 0.05, vPW.z * 0.6)).g);
      c = mix(c, vec3(0.16, 0.07, 0.03), rs * 0.45 * (1.0 - step(0.9, an.y)));
      // doors at +x end: vertical locking bars
      if (lp.x > 6.08) {
        float bars = step(0.93, fract(lp.z * 1.6 + 0.2));
        c *= 1.0 - bars * 0.5;
        c *= 0.85 + 0.15 * corrE;
      }
      // logo / text band on some long sides
      float side = step(0.9, an.z);
      float logo = side * step(0.35, h2) * step(abs(lp.y - 0.35), 0.32) * step(abs(lp.x + 2.0 - h1 * 3.0), 2.6);
      c = mix(c, vec3(0.75, 0.75, 0.72), logo * 0.65 * step(0.4, fract(lp.x * 1.3 + lp.y * 0.0)));
      // top: wet dark
      c *= 1.0 - step(0.9, an.y) * 0.35;
      diffuseColor.rgb = c;
    `,
    fragRough: /* glsl */`
      { vec3 an2 = abs(normalize(vPN)); roughnessFactor = mix(0.5, 0.15, step(0.9, an2.y)); }
    `,
    fragNormal: /* glsl */`
      {
        vec3 an3 = abs(normalize(vPN));
        float dd = cos(vLoc.x * 20.9) * 0.5 * step(0.9, an3.z) * (1.0 - step(1.12, abs(vLoc.y)));
        normal = normalize(normal + (viewMatrix * vec4(normalize(vPN.zxy) * 0.0 + vec3(0.0), 0.0)).xyz);
        vec3 tx = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
        normal = normalize(normal + tx * dd * 0.35);
      }
    `,
  });
  const palette = [0x9c2a1f, 0x1f4f8c, 0xc4651d, 0x2f6a3c, 0xbfbfb8, 0x6e7378, 0x8a1d1d, 0x24578a, 0xa9471a, 0x3d4a52, 0xd0cfc6, 0x7a3a22];
  return {
    material: mat, geometry: geo,
    makeInstances(list, seed = 1) {
      const rnd = mulberry32(seed);
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
      list.forEach((it, i) => {
        q.setFromEuler(new THREE.Euler(0, it.rotY || 0, 0));
        m.compose(V(it.x, it.y, it.z), q, s);
        im.setMatrixAt(i, m);
        c.setHex(palette[Math.floor(rnd() * palette.length)]);
        const hsl = {}; c.getHSL(hsl); c.setHSL(hsl.h, hsl.s * (0.75 + rnd() * 0.3), hsl.l * (0.7 + rnd() * 0.35));
        im.setColorAt(i, c);
      });
      im.instanceMatrix.needsUpdate = true;
      im.instanceColor.needsUpdate = true;
      im.receiveShadow = true;
      return im;
    },
  };
}

// ------------------------------------------------------------------ main port builder
export function createPort(glows) {
  const group = new THREE.Group(); group.name = 'port';
  const rnd = mulberry32(2024);
  const containers = makeContainerSystem();
  const beams = []; // volumetric cone candidates {p, dir, color, angle, range}
  const blinkers = [];

  // ---------------- materials
  const concrete = new THREE.MeshStandardMaterial({ color: 0x4a4a47, roughness: 0.6, metalness: 0.0 });
  patchPort(concrete, {
    key: 'deck',
    fragColor: /* glsl */`
      float pn = texture(uNoise, vPW * 0.012).r * 0.6 + texture(uNoise, vPW * 0.05).g * 0.4;
      float puddle = smoothstep(0.55, 0.62, pn) * step(0.9, normalize(vPN).y);
      float stain = texture(uNoise, vPW * 0.2).b;
      diffuseColor.rgb *= (0.55 + 0.5 * stain) * (1.0 - puddle * 0.55);
      // lane markings (white dashed) + yellow edge stripe
      float laneZ = abs(fract((vPW.z + 4.0) / 34.0) - 0.5) * 34.0;
      float dash = step(0.5, fract(vPW.x / 9.0));
      float lane = step(laneZ, 0.18) * dash * step(vPW.z, -100.0) * step(0.9, normalize(vPN).y);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.6, 0.58), lane * 0.8);
      float edgeStripe = step(abs(vPW.z + 62.2), 0.22) * step(0.9, normalize(vPN).y);
      float hatch = step(0.5, fract((vPW.x + vPW.z) / 1.4));
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.62, 0.45, 0.05), vec3(0.04), hatch * 0.0), edgeStripe);
      // wall: waterline grime
      float wall = 1.0 - step(0.5, normalize(vPN).y);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.35, 0.4, 0.33), wall * smoothstep(15.0, 10.0, vPW.y));
    `,
    fragRough: /* glsl */`
      {
        float pn2 = texture(uNoise, vPW * 0.012).r * 0.6 + texture(uNoise, vPW * 0.05).g * 0.4;
        float puddle2 = smoothstep(0.55, 0.62, pn2) * step(0.9, normalize(vPN).y);
        roughnessFactor = mix(0.42, 0.04, puddle2);
      }
    `,
  });
  const steel = patchPort(new THREE.MeshStandardMaterial({ color: 0x8d9aa3, roughness: 0.48, metalness: 0.35 }), { key: 'steel' });
  const darkSteel = patchPort(new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.5, metalness: 0.5 }), { key: 'dsteel' });
  const redPaint = patchPort(new THREE.MeshStandardMaterial({ color: 0x8e1f18, roughness: 0.5, metalness: 0.2 }), { key: 'red' });
  const whitePaint = patchPort(new THREE.MeshStandardMaterial({ color: 0x7b7f7f, roughness: 0.5, metalness: 0.1 }), { key: 'white' });
  const rubber = patchPort(new THREE.MeshStandardMaterial({ color: 0x111112, roughness: 0.55, metalness: 0.0 }), { key: 'rubber' });
  const yellowPaint = patchPort(new THREE.MeshStandardMaterial({ color: 0xc89a14, roughness: 0.5, metalness: 0.1 }), { key: 'yellow' });
  const orangePaint = patchPort(new THREE.MeshStandardMaterial({ color: 0xc0571a, roughness: 0.5, metalness: 0.2 }), { key: 'orange' });
  const hullMat = patchPort(new THREE.MeshStandardMaterial({ color: 0x23292e, roughness: 0.45, metalness: 0.3, side: THREE.DoubleSide }), {
    key: 'hull',
    fragColor: /* glsl */`
      float wl = smoothstep(12.6, 12.0, vPW.y + 0.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.35, 0.07, 0.05), wl);
      float stripe = step(abs(vPW.y - 37.3), 0.25);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.7), stripe * 0.6);
      diffuseColor.rgb *= 0.75 + 0.35 * texture(uNoise, vec3(vPW.x * 0.03, vPW.y * 0.2, vPW.z * 0.03)).g;
    `,
  });
  const glassLit = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.85, 0.6).multiplyScalar(2.5), toneMapped: false });
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.95, 0.88).multiplyScalar(30), toneMapped: false });
  const sodiumMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.55, 0.18).multiplyScalar(26), toneMapped: false });

  // ---------------- quay
  {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1900, 20, 700, 1, 1, 1), concrete);
    deck.position.set(0, DECK_Y - 10, QUAY_Z - 350);
    deck.receiveShadow = true;
    group.add(deck);
    // coping beam along the edge
    const cop = new THREE.Mesh(new THREE.BoxGeometry(1900, 1.0, 1.6), concrete);
    cop.position.set(0, DECK_Y + 0.4, QUAY_Z - 0.6);
    group.add(cop);
    // fenders + bollards + rails + ladders
    const fend = [], boll = [], rail = [], ladder = [];
    for (let x = -940; x <= 940; x += 17) {
      fend.push(boxG(2.6, 5.2, 1.6, x, 12.6, QUAY_Z + 0.75));
      fend.push(boxG(3.6, 0.8, 1.0, x, 15.0, QUAY_Z + 0.4));
    }
    const bol = G.lathe([[0, 0], [0.55, 0], [0.55, 0.15], [0.34, 0.25], [0.3, 0.75], [0.55, 0.95], [0.55, 1.1], [0, 1.15]], { seg: 14 });
    const bolG = new THREE.BufferGeometry(); bolG.setAttribute('position', bol.attributes.position); bolG.setAttribute('normal', bol.attributes.normal);
    for (let x = -930; x <= 930; x += 24) {
      const b = bolG.clone(); b.translate(x, DECK_Y, QUAY_Z - 1.6); boll.push(b);
    }
    for (const z of [-64, -94]) for (const dz of [-0.4, 0.4]) rail.push(boxG(1900, 0.18, 0.18, 0, DECK_Y + 0.09, z + dz));
    for (let x = -900; x <= 900; x += 60) ladder.push(boxG(0.8, 7, 0.25, x + 8, 11.5, QUAY_Z + 0.15));
    group.add(new THREE.Mesh(nonIdx(fend), rubber));
    const bm = new THREE.Mesh(mergeGeometries(boll), darkSteel); group.add(bm);
    group.add(new THREE.Mesh(nonIdx(rail), darkSteel));
    group.add(new THREE.Mesh(nonIdx(ladder), yellowPaint));
  }

  // ---------------- cranes
  const craneInfo = [];
  for (const c of CRANES) {
    const cr = buildCrane({ boomAngle: c.boom, trolleyZ: c.trolleyZ, hoistY: c.hoistY, withBox: c.withBox });
    const g = new THREE.Group();
    g.position.set(c.x, DECK_Y, -64);
    const add = (geo, mat) => { if (geo) { const m = new THREE.Mesh(geo, mat); m.castShadow = false; m.receiveShadow = true; g.add(m); } };
    add(cr.steel, steel); add(cr.dark, darkSteel); add(cr.glass, glassLit); add(cr.lamps, lampMat); add(cr.red, redPaint); add(cr.white, whitePaint);
    group.add(g);
    g.updateMatrixWorld(true);
    for (const f of cr.floods) {
      const p = f.p.clone().applyMatrix4(g.matrixWorld);
      addLamp(p, 0xfff1dc, 1.5, 62);
      glows.add(p, 0xfff1dc, 14, 3.5);
      beams.push({ p, dir: f.dir.clone(), color: new THREE.Color(1.0, 0.95, 0.86), angle: 0.42, range: 60, k: 0.5 });
    }
    cr.aviation.forEach((a, i) => {
      const p = a.clone().applyMatrix4(g.matrixWorld);
      glows.add(p, 0xff1a0a, 22, 2.8, [i * 0.37 + c.x * 0.01, 0.55, 0.45]);
    });
    if (cr.spreaderTop && cr.spreaderTop.withBox) {
      const sp = cr.spreaderTop.p.clone().applyMatrix4(g.matrixWorld);
      craneInfo.push({ box: { x: sp.x, y: sp.y - 1.4, z: sp.z } });
    }
  }
  // hanging container under crane 0's spreader
  const loose = [];
  for (const ci of craneInfo) loose.push({ x: ci.box.x, y: ci.box.y, z: ci.box.z, rotY: 0 });

  // ---------------- container yard
  {
    const list = [];
    const bx0 = -470, bx1 = 430;
    for (let zb = -128; zb > -420; zb -= 33) {
      for (let xb = bx0; xb < bx1; xb += 112) {
        // block: 8 bays x 6 rows
        for (let bay = 0; bay < 8; bay++) for (let row = 0; row < 6; row++) {
          const x = xb + bay * 12.8, z = zb - row * 2.75;
          let tiers = rnd() < 0.78 ? 4 + Math.floor(rnd() * 2) : 1 + Math.floor(rnd() * 3);
          if (rnd() < 0.05) tiers = 0;
          for (let t = 0; t < tiers; t++) list.push({ x, y: DECK_Y + 1.3 + t * 2.59, z, rotY: 0 });
        }
      }
    }
    // a few containers on the apron near the cranes
    for (let i = 0; i < 26; i++) {
      const x = -300 + rnd() * 560, z = -100 - rnd() * 16;
      if (Math.abs(x - 82) < 18) continue;
      const tiers = 1 + Math.floor(rnd() * 2);
      for (let t = 0; t < tiers; t++) list.push({ x, y: DECK_Y + 1.3 + t * 2.59, z, rotY: rnd() < 0.2 ? Math.PI / 2 : 0 });
    }
    for (const l of loose) list.push(l);
    // foreground stacks near the quay edge (frame the low quay view)
    for (const [x, z, n, r] of [[-36, -64.6, 3, 0], [-35.5, -67.4, 2, 0], [-1.5, -66.0, 2, 0.04], [-2, -68.8, 3, 0], [-48, -78, 1, 1.57]]) {
      for (let t = 0; t < n; t++) list.push({ x, y: DECK_Y + 1.3 + t * 2.59, z, rotY: r });
    }
    const im = containers.makeInstances(list, 11);
    im.name = 'yard';
    group.add(im);
  }

  // ---------------- high mast lights
  const masts = [];
  {
    const poles = [], heads = [], lampsW = [], lampsS = [];
    for (const z of [-112, -246, -380]) for (let x = -400; x <= 400; x += 128) {
      const xx = x + (rnd() - 0.5) * 10;
      const pole = G.lathe([[0, 0], [0.85, 0], [0.75, 2], [0.42, 35], [0, 35]], { seg: 10 });
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', pole.attributes.position); pg.setAttribute('normal', pole.attributes.normal);
      pg.translate(xx, DECK_Y, z); poles.push(pg);
      const top = DECK_Y + 35;
      heads.push(boxG(5.2, 0.6, 5.2, xx, top, z));
      heads.push(boxG(4.2, 1.4, 0.3, xx, top - 0.4, z + 2.4));
      for (let k = 0; k < 6; k++) {
        const a = k / 6 * Math.PI * 2 + 0.3;
        const lx = xx + Math.cos(a) * 2.2, lz = z + Math.sin(a) * 2.2;
        const sodium = k % 2 === 0;
        (sodium ? lampsS : lampsW).push(boxG(0.9, 0.3, 0.9, lx, top - 0.5, lz));
        glows.add(V(lx, top - 0.65, lz), sodium ? 0xff8a30 : 0xfff4e0, sodium ? 16 : 18, 2.6);
      }
      const lp = V(xx, top - 1.2, z);
      addLamp(lp, 0xffb070, 3.2, 95);
      masts.push(lp);
      beams.push({ p: lp, dir: V(0, -1, 0), color: new THREE.Color(1.0, 0.72, 0.42), angle: 0.85, range: 42, k: 0.32 });
    }
    group.add(new THREE.Mesh(mergeGeometries(poles), darkSteel));
    group.add(new THREE.Mesh(nonIdx(heads), darkSteel));
    group.add(new THREE.Mesh(nonIdx(lampsW), lampMat));
    group.add(new THREE.Mesh(nonIdx(lampsS), sodiumMat));
  }

  // ---------------- straddle carriers
  {
    const body = [], dark = [];
    const spots = [[-150, -116, 0], [-40, -120.5, 0.1], [140, -150.5, Math.PI / 2], [260, -116, 0], [-330, -150.5, Math.PI / 2], [30, -183, Math.PI / 2]];
    for (const [x, z, ry] of spots) {
      const parts = [];
      for (const sx of [-6.5, 6.5]) for (const sz of [-1.8, 1.8]) parts.push(boxG(0.9, 14.5, 0.9, sx, 7.25, sz));
      for (const sx of [-6.5, 6.5]) parts.push(boxG(1.2, 1.4, 5.2, sx, 14.6, 0));
      parts.push(boxG(14.2, 1.2, 1.2, 0, 15.2, 1.8)); parts.push(boxG(14.2, 1.2, 1.2, 0, 15.2, -1.8));
      parts.push(boxG(3.0, 2.6, 2.4, 6.0, 12.4, 2.6));
      const g = mergeGeometries(parts.map(p => p.toNonIndexed()));
      g.rotateY(ry); g.translate(x, DECK_Y, z);
      body.push(g);
      const wheels = [];
      for (const sx of [-6.5, 6.5]) for (const sz of [-2.2, 2.2]) wheels.push(boxG(1.4, 1.6, 1.0, sx, 0.8, sz));
      const wg = mergeGeometries(wheels.map(p => p.toNonIndexed())); wg.rotateY(ry); wg.translate(x, DECK_Y, z); dark.push(wg);
      const beacon = V(0, 16.2, 0).applyAxisAngle(V(0, 1, 0), ry).add(V(x, DECK_Y, z));
      glows.add(beacon, 0xffa020, 14, 1.4, [rnd(), 1.4, 0.3]);
      addLamp(V(x, DECK_Y + 14, z), 0xffffff, 0.5, 25);
    }
    group.add(new THREE.Mesh(mergeGeometries(body), orangePaint));
    group.add(new THREE.Mesh(mergeGeometries(dark), rubber));
  }

  // ---------------- ship
  const ship = buildShip(G, hullMat, darkSteel, whitePaint, containers);
  const shipPivot = new THREE.Group();
  shipPivot.add(ship.ship);
  // local hull x: 0 = stern; place stern near the mech side: stern at x=-72, bow at -372 => rotate 180deg about y
  ship.ship.rotation.y = Math.PI;
  ship.ship.position.set(-72, -1.0, 0);
  shipPivot.position.set(0, 0, SHIP.z);
  group.add(shipPivot);
  shipPivot.updateMatrixWorld(true);
  const shipGlowStart = glows.items.length;
  for (const p of ship.navPts) glows.add(p.clone().applyMatrix4(ship.ship.matrixWorld), 0xffffff, 12, 1.4, [0.2, 0.0, 1]);
  for (const p of ship.deckLights) {
    const wp = p.clone().applyMatrix4(ship.ship.matrixWorld);
    glows.add(wp, 0xffe2b8, 12, 2.2);
    addLamp(wp, 0xffe0b0, 1.0, 50);
  }

  // ---------------- distant city skyline
  const city = createCity(rnd);
  group.add(city.mesh);
  for (const b of city.beacons) glows.add(b, 0xff2010, 30, 9, [rnd(), 0.5, 0.5]);

  // navigation buoys
  for (const [x, z, c] of [[-160, 260, 0x30ff40], [190, 310, 0xff3020], [40, 520, 0x30ff40], [-330, 480, 0xff3020]]) {
    glows.add(V(x, 14.5, z), c, 18, 2.5, [rnd(), 0.33, 0.25]);
  }

  return {
    group, beams, masts, shipPivot, ship,
    update(t) {
      // ship heave/roll
      shipPivot.position.y = Math.sin(t * 0.42) * 0.35 + Math.sin(t * 0.17 + 1.3) * 0.2;
      shipPivot.rotation.x = Math.sin(t * 0.31 + 0.4) * 0.006;
      shipPivot.rotation.z = Math.sin(t * 0.23) * 0.002;
    },
  };
}

function createCity(rnd) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const n = 900;
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = GU.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLoc; varying vec3 vSz; varying float vId;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vLoc = position; vSz = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vId = float(gl_InstanceID);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLoc; varying vec3 vSz; varying float vId;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 lp = vLoc * vSz;
        vec2 cell = vec2(floor((lp.x + lp.z) / 3.2), floor(lp.y / 3.6));
        vec2 f = vec2(fract((lp.x + lp.z) / 3.2), fract(lp.y / 3.6));
        float h = fract(sin(dot(cell + vId * 3.7, vec2(12.9898, 78.233))) * 43758.5453);
        float win = step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.75);
        float lit = step(0.58, h);
        vec3 wc = mix(vec3(1.0, 0.72, 0.4), vec3(0.75, 0.85, 1.0), step(0.85, fract(h * 7.0)));
        diffuseColor.rgb = vec3(0.004, 0.005, 0.007) + wc * win * lit * 2.2 * (0.6 + h);
      `);
  };
  const im = new THREE.InstancedMesh(geo, mat, n);
  const m = new THREE.Matrix4();
  const beacons = [];
  for (let i = 0; i < n; i++) {
    const x = -3200 + rnd() * 6400;
    const z = -1500 - rnd() * 2500;
    const tall = rnd() < 0.08;
    const h = tall ? 90 + rnd() * 160 : 18 + rnd() * 60;
    const w = 20 + rnd() * 40, d = 20 + rnd() * 40;
    m.compose(V(x, 8, z), new THREE.Quaternion(), V(w, h, d));
    im.setMatrixAt(i, m);
    if (tall && rnd() < 0.6) beacons.push(V(x, 8 + h + 2, z));
  }
  im.instanceMatrix.needsUpdate = true;
  im.frustumCulled = false;
  return { mesh: im, beacons };
}
