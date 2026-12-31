// 变速器的零件：一件是一组网格，能单独转、沿轴挪开、描黄。都以 Z 为轴，正面朝 +Z。
import * as THREE from 'three';
import { clamp, lerp } from '../../../../stage/math.js';
import { toothLoop, circle, slab, merge, revolve, section, sectionLines, ringLines } from './geometry.js';

const TAU = Math.PI * 2, RAD = Math.PI / 180;
// 真实零件的材质，色值和粗糙度出自 topics/十项高难/design/配色.md「机械和电路用真实材质」
const STEEL = {
  ground: ['#cdcfd1', 1, .24], turned: ['#b2b5b9', 1, .36], hard: ['#8c9096', 1, .4], dark: ['#5a5e64', .85, .5], black: ['#3a3c40', 1, .38],
  polished: ['#c6c8ca', 1, .18], plate: ['#c6c8ca', 1, .36], alloy: ['#e0e3e6', 1, .34], bronze: ['#c08b5c', 1, .35], paper: ['#9a7650', 0, .8],
};
const BY = { sun: 'hard', planet: 'hard', carrier: 'hard', ring: 'dark', piston: 'turned', bearing: 'polished' };
const TONE = { steel: 'turned', steel2: 'ground', steel3: 'turned', dark: 'black' };
function dress(part, tone) {
  if (tone === 'copper') return STEEL.bronze;
  if (tone === 'bronze') return STEEL.paper;
  if (/^(brake|clutch)$/.test(part.kind)) return tone === 'steel2' ? STEEL.dark : STEEL.plate;
  if (part.kind === 'motor') return tone === 'steel' ? STEEL.alloy : STEEL.dark;
  if (part.kind === 'piston' && part.name.startsWith('brake')) return STEEL.dark;
  return STEEL[BY[part.kind] ?? TONE[tone] ?? 'turned'];
}
// 机构是一层套一层的，越靠近轴心越暗。r 是离轴的距离，单位同模型
const deep = m => {
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 at4 = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
      at4 = instanceMatrix * at4;
      #endif
      vAt = (modelMatrix * at4).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <aomap_fragment>', `
      float hole = mix(.42, 1., smoothstep(.45, 2.75, length(vAt.yz)));
      reflectedLight.indirectDiffuse *= hole; reflectedLight.indirectSpecular *= hole;`);
  };
  m.customProgramCacheKey = () => 'gearbox';
  return m;
};

// 切开：一块楔形从 from 到 to（度，正面看逆时针，0 在 +X，90 朝上）不画。一套切法给很多零件共用
export class Cut {
  constructor() { this.planes = [new THREE.Plane(), new THREE.Plane()]; this.from = this.to = 0; this.n = new THREE.Matrix3(); this.o = new THREE.Vector3(); }
  set(from, to) { this.from = from; this.to = Math.min(to, from + 180); return this; }
  // frame 是转轴所在的物体。rig 每次画之前自动调用，见 view.js
  bind(frame) { this.frame = frame; (frame.userData.cuts ??= []).push(this); return this; }
  update(frame = this.frame) {
    this.o.setFromMatrixPosition(frame.matrixWorld);
    for (const [i, a, s] of [[0, this.from, -1], [1, this.to, 1]]) {
      const p = this.planes[i], b = a * RAD;
      p.normal.set(-Math.sin(b) * s, Math.cos(b) * s, 0).transformDirection(frame.matrixWorld);
      p.constant = -p.normal.dot(this.o);
    }
  }
  get open() { return this.to - this.from > .05; }
}

// 一个能单独移动、转动、变色、变线框的零件
export class Part {
  constructor(name, { group = '', kind = '', a = 0, cut = null } = {}) {
    Object.assign(this, { name, group, kind, a, cut, mats: [], lines: [], caps: [] });
    this.node = new THREE.Group(); this.spin = new THREE.Group(); this.node.add(this.spin);
    this.state = {};
  }
  material(tone, { clip = false, side, face = false } = {}) {
    const [color, metalness, roughness] = dress(this, tone);
    const m = deep(new THREE.MeshStandardMaterial({ color, metalness, roughness: face ? Math.max(.42, roughness) : roughness, emissive: '#ffb400', emissiveIntensity: 0 }));
    if (side) m.side = side;
    if (clip && this.cut) Object.assign(m, { clippingPlanes: this.cut.planes, clipIntersection: true, clipShadows: true, side: THREE.DoubleSide });
    this.mats.push(m);
    return m;
  }
  edge(geometry, parent, { clip = false, opacity = .5 } = {}) {
    const m = new THREE.LineBasicMaterial({ color: '#10192c', transparent: true, opacity: opacity * .5 });
    m.userData = { opacity };
    if (clip && this.cut) Object.assign(m, { clippingPlanes: this.cut.planes, clipIntersection: true });
    this.lines.push(m);
    const l = new THREE.LineSegments(geometry, m); parent.add(l);
    return l;
  }
  // 加一块实体。turning 为 false 时不跟着转
  add(geometry, tone, { clip = false, turning = true, edges = true, angle = 32, at, material } = {}) {
    const mesh = new THREE.Mesh(geometry, material ?? this.material(tone, { clip }));
    mesh.castShadow = mesh.receiveShadow = true;
    if (at) mesh.position.set(...at);
    (turning ? this.spin : this.node).add(mesh);
    if (edges) this.edge(edges.isBufferGeometry ? edges : new THREE.EdgesGeometry(geometry, angle), mesh, { clip });
    return mesh;
  }
  // 加一个回转体，切开时露出截面。tone 是外表，face 是切口的颜色
  turned(prof, tone, { face = tone, turning = true, n = 96, edges = true } = {}) {
    const mesh = this.add(revolve(prof, n), tone, { clip: true, turning, edges: edges && ringLines(prof, n) });
    this.cap(prof, face, { edges });
    return mesh;
  }
  cap(prof, tone, { edges = true } = {}) {
    if (!this.cut) return;
    const g = section(prof), l = edges && sectionLines(prof), m = this.material(tone, { side: THREE.DoubleSide, face: true });
    for (const end of ['from', 'to']) {
      const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.userData.end = end;
      if (l) this.edge(l, mesh, { opacity: .6 });
      this.node.add(mesh); this.caps.push(mesh);
    }
  }
  many(geometry, tone, matrices, { clip = false, turning = true } = {}) {
    const mesh = new THREE.InstancedMesh(geometry, this.material(tone, { clip }), matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m)); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    (turning ? this.spin : this.node).add(mesh);
    return mesh;
  }
  // lit 描黄，fade 退后变暗，shift 沿轴挪开，angle 转角
  look({ lit = 0, fade = 0, shift = 0, angle = 0, show = true } = {}) {
    this.node.visible = show;
    if (!show) return;
    this.node.position.z = -this.a - shift; this.spin.rotation.z = angle;
    for (const c of this.caps) { c.visible = this.cut.open; c.rotation.z = this.cut[c.userData.end] * RAD; }
    const key = lit + '|' + fade;
    if (this.key === key) return;
    this.key = key;
    for (const m of this.mats) { m.emissiveIntensity = lit * .1; m.envMapIntensity = 1; }
    for (const m of this.lines) { m.color.set(lit > .5 ? '#ffd21f' : '#10192c'); m.opacity = lerp(.22 * (1 - fade), .95, clamp(lit)); }
  }
}

export const matrix = (x = 0, y = 0, z = 0, rz = 0, s = [1, 1, 1]) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rz), new THREE.Vector3(...[s].flat().length === 1 ? [s, s, s] : s));

// 一只齿轮的形状：齿圈、薄一点的腹板（可以开孔）、轮毂、轴孔。正面在 a 处，厚 w
export function gearShape(z, m, { a = 0, w = .5, bore = .2, hub = 0, web = 0, holes = 0, internal = false, outer = 0, turn = 0, play } = {}) {
  const rp = z * m / 2, teeth = toothLoop(z, m, { internal, turn, play });
  if (internal) return slab(circle(outer || rp + m * 2.6, 144), [teeth], a, w);
  if (!web) return slab(teeth, [circle(bore, 48)], a, w, Math.min(.02, m * .12));
  const rim = rp - m * 2.4, h = hub || bore * 1.55, mid = (rim + h) / 2, hole = (rim - h) * .34;
  const list = [slab(teeth, [circle(rim, 96)], a, w, Math.min(.02, m * .12)), slab(circle(h, 64), [circle(bore, 48)], a, w)];
  list.push(slab(circle(rim + .01, 96), [circle(h - .01, 64), ...Array.from({ length: holes }, (_, i) => circle(hole, 32, mid * Math.cos((i + .5) / holes * TAU), mid * Math.sin((i + .5) / holes * TAU)))], a + (w - web) / 2, web));
  return merge(list);
}

// 行星齿轮的转角。已知中间齿轮和外圈的转角，算出架子和小齿轮的转角。S、P、R 是齿数，R = S + 2P
export const willis = (S, R, sun, ring) => (S * sun + R * ring) / (S + R);
export const planetAngle = (S, P, sun, at) => at + Math.PI + (S * (at - sun) - Math.PI) / P;
export const ringOffset = (P, R) => (P - 1) * Math.PI / R;
export { TAU, RAD };
