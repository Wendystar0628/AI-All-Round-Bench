// 三维显示设备：按提交的场景资源与帧状态绘制。通用实现，不含任何特定场景内容。
// 相同的提交得到相同的画面：所有粒子都是“发射器参数 + 时刻”的纯函数。
import * as THREE from '../vendor/three.module.js';

const v3 = (a, d = [0, 0, 0]) => new THREE.Vector3(...(a || d));
const col = (c, d = '#888888') => new THREE.Color(c || d);

function hash2(a, b) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ———————————— 几何 ————————————
function superPoint(theta, e) {
  const c = Math.cos(theta), s = Math.sin(theta);
  const f = (v) => Math.sign(v) * Math.pow(Math.abs(v), 2 / e);
  return [f(c), f(s)];
}

function loftGeometry(def) {
  const seg = def.segments || 24;
  const S = def.sections;
  const pos = [], uv = [], idx = [];
  const x0 = S[0][0], x1 = S[S.length - 1][0];
  const span = x1 - x0 || 1;
  for (let i = 0; i < S.length; i++) {
    const [x, cy, ry, rz, e = 2] = S[i];
    for (let j = 0; j <= seg; j++) {
      const th = (j / seg) * Math.PI * 2;
      const [c, s] = superPoint(th, e);
      pos.push(x, cy + ry * c, rz * s);
      uv.push((x - x0) / span, j / seg);
    }
  }
  const row = seg + 1;
  const dir = span >= 0 ? 1 : -1;
  for (let i = 0; i + 1 < S.length; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      if (dir > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  }
  // 端盖
  for (const [i, flip] of [[0, true], [S.length - 1, false]]) {
    const [x, cy] = S[i];
    const center = pos.length / 3;
    pos.push(x, cy, 0);
    uv.push((x - x0) / span, 0.5);
    for (let j = 0; j < seg; j++) {
      const a = i * row + j, b = a + 1;
      if (flip === dir > 0) idx.push(center, b, a); else idx.push(center, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // 接缝处法线合并
  const n = g.attributes.normal;
  for (let i = 0; i < S.length; i++) {
    const a = i * row, b = a + seg;
    const nx = (n.getX(a) + n.getX(b)) / 2, ny = (n.getY(a) + n.getY(b)) / 2, nz = (n.getZ(a) + n.getZ(b)) / 2;
    const l = Math.hypot(nx, ny, nz) || 1;
    n.setXYZ(a, nx / l, ny / l, nz / l);
    n.setXYZ(b, nx / l, ny / l, nz / l);
  }
  return g;
}

function terrainGeometry(def) {
  const res = def.res;
  const size = def.size;
  const h = def.heights;
  const g = new THREE.PlaneGeometry(size, size, res, res);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let j = 0; j <= res; j++) {
    for (let i = 0; i <= res; i++) p.setY(j * (res + 1) + i, h[j * (res + 1) + i] ?? 0);
  }
  g.computeVertexNormals();
  const colors = [];
  const low = col(def.colorLow, '#5d7a3a'), high = col(def.colorHigh, '#8a8f55'), rock = col(def.colorRock, '#8d8478'), dirt = col(def.colorDirt, '#9a7f5a');
  const n = g.attributes.normal;
  const c = new THREE.Color();
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), z = p.getZ(k), y = p.getY(k);
    const t = Math.min(1, Math.max(0, y / (def.peak || 12)));
    c.copy(low).lerp(high, t);
    const noise = hash2(Math.floor(x * 0.9), Math.floor(z * 0.9));
    const patch = Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) * Math.cos(z * 0.093 + x * 0.031);
    if (patch > 0.35) c.lerp(dirt, Math.min(1, (patch - 0.35) * 1.3));
    const slope = 1 - n.getY(k);
    if (slope > 0.12) c.lerp(rock, Math.min(1, (slope - 0.12) * 5));
    c.offsetHSL(0, 0, (noise - 0.5) * 0.045);
    colors.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return g;
}

function buildGeometry(def) {
  switch (def.type) {
    case 'box': return new THREE.BoxGeometry(...def.size);
    case 'cylinder': return new THREE.CylinderGeometry(def.radiusTop ?? def.radius ?? 1, def.radiusBottom ?? def.radius ?? 1, def.height ?? 1, def.segments ?? 16, 1, def.open === true);
    case 'cone': return new THREE.ConeGeometry(def.radius, def.height, def.segments ?? 16);
    case 'sphere': return new THREE.SphereGeometry(def.radius, def.w ?? 20, def.h ?? 14, 0, Math.PI * 2, 0, def.theta ?? Math.PI);
    case 'torus': return new THREE.TorusGeometry(def.radius, def.tube, 10, def.segments ?? 40);
    case 'capsule': return new THREE.CapsuleGeometry(def.radius, def.length, 6, 12);
    case 'icosa': {
      const g = new THREE.IcosahedronGeometry(def.radius, def.detail ?? 1);
      if (def.jitter) {
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
          const k = 1 + (hash2(Math.round(x * 97) ^ Math.round(z * 61), Math.round(y * 83) + (def.seed || 1)) - 0.5) * def.jitter;
          p.setXYZ(i, x * k, y * k, z * k);
        }
        g.computeVertexNormals();
      }
      return g;
    }
    case 'loft': return loftGeometry(def);
    case 'terrain': return terrainGeometry(def);
    case 'extrude': {
      const s = new THREE.Shape(def.shape.map((p) => new THREE.Vector2(p[0], p[1])));
      const g = new THREE.ExtrudeGeometry(s, { depth: def.depth, bevelEnabled: !!def.bevel, bevelSize: def.bevel || 0, bevelThickness: def.bevel || 0, bevelSegments: 2 });
      g.translate(0, 0, -def.depth / 2);
      return g;
    }
    case 'lathe': return new THREE.LatheGeometry(def.points.map((p) => new THREE.Vector2(p[0], p[1])), def.segments ?? 24);
    case 'tube': {
      const curve = new THREE.CatmullRomCurve3(def.path.map((p) => v3(p)));
      return new THREE.TubeGeometry(curve, def.tubular ?? 32, def.radius, def.radial ?? 8, false);
    }
    case 'mesh': {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(def.positions, 3));
      if (def.uvs) g.setAttribute('uv', new THREE.Float32BufferAttribute(def.uvs, 2));
      if (def.indices) g.setIndex(def.indices);
      g.computeVertexNormals();
      return g;
    }
    default: throw new Error('未知几何类型 ' + def.type);
  }
}

function vertexCount(def) {
  if (!def) return 0;
  switch (def.type) {
    case 'box': return 24;
    case 'cylinder': case 'cone': return (def.segments ?? 16) * 4 + 4;
    case 'sphere': return (def.w ?? 20) * (def.h ?? 14);
    case 'loft': return (def.sections?.length || 0) * ((def.segments || 24) + 1);
    case 'terrain': return (def.res + 1) * (def.res + 1);
    case 'icosa': return 60 * Math.pow(4, def.detail ?? 1);
    case 'mesh': return (def.positions?.length || 0) / 3;
    case 'tube': return (def.tubular ?? 32) * (def.radial ?? 8);
    default: return 200;
  }
}

export function resourceBytes(res) {
  if (!res || typeof res !== 'object') return 0;
  let n = 0;
  for (const k in res.geometries || {}) n += vertexCount(res.geometries[k]) * 44;
  for (const k in res.textures || {}) {
    const t = res.textures[k];
    const size = t.size || [256, 256];
    n += size[0] * size[1] * 4;
  }
  for (const node of res.nodes || []) if (node.instances) n += node.instances.length * 80;
  for (const g of res.grass || []) n += (g.count || 0) * 72;
  n += 1500 * 40; // 粒子缓冲
  return Math.round(n);
}

// ———————————— 矢量贴图 ————————————
function paintTexture(def) {
  const [w, h] = def.size || [256, 256];
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = def.background || '#ffffff';
  g.fillRect(0, 0, w, h);
  for (const s of def.shapes || []) {
    g.save();
    g.fillStyle = s.color || '#000';
    g.strokeStyle = s.stroke || s.color || '#000';
    g.lineWidth = s.lineWidth || 2;
    if (s.alpha !== undefined && s.alpha !== null) g.globalAlpha = s.alpha;
    if (s.type === 'rect') g.fillRect(s.x, s.y, s.w, s.h);
    else if (s.type === 'ellipse') { g.beginPath(); g.ellipse(s.x, s.y, s.rx, s.ry, 0, 0, Math.PI * 2); g.fill(); }
    else if (s.type === 'poly') {
      g.beginPath();
      s.points.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.closePath();
      g.fill();
    } else if (s.type === 'line') {
      g.beginPath();
      s.points.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.stroke();
    } else if (s.type === 'text') {
      g.translate(s.x, s.y);
      if (s.rotate) g.rotate((s.rotate * Math.PI) / 180);
      if (s.scaleX) g.scale(s.scaleX, 1);
      g.font = (s.weight || 800) + ' ' + s.size + 'px ' + (s.font || '"Arial Black","Segoe UI",sans-serif');
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (s.outline) { g.lineWidth = s.outlineWidth || 10; g.strokeStyle = s.outline; g.lineJoin = 'round'; g.strokeText(s.text, 0, 0); }
      g.fillText(s.text, 0, 0);
    } else if (s.type === 'noise') {
      const rnd = (i) => hash2(i, s.seed || 7);
      for (let i = 0; i < (s.count || 2000); i++) {
        g.globalAlpha = (s.alpha ?? 0.08) * rnd(i * 3 + 2);
        g.fillRect(rnd(i * 3) * w, rnd(i * 3 + 1) * h, s.dot || 2, s.dot || 2);
      }
    }
    g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// ———————————— 粒子 ————————————
const PARTICLE_VERT = `
attribute float size; attribute vec4 pcolor; varying vec4 vColor; uniform float scale;
void main(){ vColor = pcolor; vec4 mv = modelViewMatrix * vec4(position,1.0);
  gl_PointSize = min(size * scale / max(0.1,-mv.z), 420.0); gl_Position = projectionMatrix * mv; }`;
const PARTICLE_FRAG = `
varying vec4 vColor; uniform float soft;
void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; if (r > 1.0) discard;
  float n = 0.86 + 0.14 * sin(q.x*23.0 + q.y*17.0) * sin(q.y*29.0 - q.x*11.0);
  float a = vColor.a * pow(1.0 - r, soft) * n; gl_FragColor = vec4(vColor.rgb, a);
  #include <colorspace_fragment>
}`;

const MAXP = 2600;
function makeParticles(additive) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3));
  g.setAttribute('pcolor', new THREE.BufferAttribute(new Float32Array(MAXP * 4), 4));
  g.setAttribute('size', new THREE.BufferAttribute(new Float32Array(MAXP), 1));
  const m = new THREE.ShaderMaterial({
    vertexShader: PARTICLE_VERT, fragmentShader: PARTICLE_FRAG, transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { scale: { value: 500 }, soft: { value: additive ? 1.6 : 1.1 } },
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.renderOrder = additive ? 3 : 2;
  return pts;
}

// 各类发射器的外观规则（通用的环境特效类型）
const KINDS = {
  dust: { life: 1.6, rate: 26, add: false, c0: [0.45, 0.33, 0.19], c1: [0.6, 0.5, 0.36], a: 0.42, s0: 0.5, s1: 2.6, rise: 0.5, drag: 1.3, grav: 0 },
  smoke: { life: 4.2, rate: 14, add: false, c0: [0.09, 0.08, 0.09], c1: [0.42, 0.4, 0.42], a: 0.62, s0: 0.9, s1: 4.6, rise: 2.2, drag: 0.7, grav: 0 },
  soot: { life: 4.8, rate: 12, add: false, c0: [0.025, 0.02, 0.018], c1: [0.16, 0.14, 0.14], a: 0.78, s0: 0.8, s1: 5.2, rise: 2.7, drag: 0.6, grav: 0 },
  fire: { life: 0.8, rate: 46, add: true, c0: [1.0, 0.3, 0.015], c1: [0.55, 0.025, 0.0], a: 0.62, s0: 1.5, s1: 0.45, rise: 2.4, drag: 1.0, grav: 0 },
  spark: { life: 0.9, rate: 0, add: true, c0: [1.0, 0.9, 0.55], c1: [1.0, 0.35, 0.05], a: 1, s0: 0.16, s1: 0.08, rise: 0, drag: 0.5, grav: 9.8 },
  burst: { life: 0.55, rate: 0, add: true, c0: [1.0, 0.6, 0.16], c1: [0.8, 0.09, 0.0], a: 0.72, s0: 1.2, s1: 4.2, rise: 1.0, drag: 3.0, grav: 0 },
  puff: { life: 1.9, rate: 0, add: false, c0: [0.27, 0.19, 0.11], c1: [0.44, 0.36, 0.26], a: 0.5, s0: 0.6, s1: 2.8, rise: 0.6, drag: 2.2, grav: 0 },
};

function fillParticles(normal, add, emitters, t) {
  const bufs = [normal, add].map((p) => ({
    p, n: 0, pos: p.geometry.attributes.position.array, col: p.geometry.attributes.pcolor.array, size: p.geometry.attributes.size.array,
  }));
  const push = (b, x, y, z, r, g, bl, a, s) => {
    if (b.n >= MAXP || a <= 0.004) return;
    const i = b.n++;
    b.pos[i * 3] = x; b.pos[i * 3 + 1] = y; b.pos[i * 3 + 2] = z;
    b.col[i * 4] = r; b.col[i * 4 + 1] = g; b.col[i * 4 + 2] = bl; b.col[i * 4 + 3] = a;
    b.size[i] = s;
  };
  for (const e of emitters || []) {
    const k = KINDS[e.type];
    if (!k) continue;
    const life = e.life || k.life;
    const t0 = e.t0;
    if (t < t0) continue;
    const burst = k.rate === 0;
    const count = burst ? (e.count || 24) : 0;
    const rate = (e.rate ?? k.rate);
    const until = e.until ?? t0;
    if (!burst && t - until > life) continue;
    if (burst && t - t0 > life * 1.3) continue;
    const seed = (e.seed || 1) | 0;
    const b = bufs[k.add ? 1 : 0];
    const spread = e.spread ?? 0.6;
    const speed = e.speed ?? 1;
    const scale = e.size ?? 1;
    const strength = e.strength ?? 1;
    const emitOne = (i, born, ox, oy, oz) => {
      const age = t - born;
      if (age < 0) return;
      const r1 = hash2(seed, i), r2 = hash2(seed + 17, i), r3 = hash2(seed + 31, i), r4 = hash2(seed + 47, i);
      const lf = life * (0.7 + 0.6 * r4);
      if (age > lf) return;
      const u = age / lf;
      const ang = r1 * Math.PI * 2;
      let vx = Math.cos(ang) * spread * (0.35 + r2);
      let vz = Math.sin(ang) * spread * (0.35 + r2);
      let vy = (r3 - 0.35) * spread * 0.6;
      if (e.type === 'spark') { vx *= 5; vz *= 5; vy = 2 + r3 * 7; }
      if (e.type === 'burst') { vy = (r3 - 0.2) * spread * 2.4; }
      if (e.type === 'dust') { vx = Math.cos(ang) * (2.2 + 3.5 * r2) * strength; vz = Math.sin(ang) * (2.2 + 3.5 * r2) * strength; vy = 0.1 + r3 * 0.5; }
      const v = e.vel || [0, 0, 0];
      vx = vx * speed + v[0]; vy = vy * speed + v[1]; vz = vz * speed + v[2];
      const damp = (1 - Math.exp(-k.drag * age)) / k.drag;
      const x = ox + vx * damp + Math.sin(age * 2.3 + r1 * 9) * 0.12 * u;
      let y = oy + vy * damp + k.rise * age * (0.6 + 0.6 * r2) - 0.5 * k.grav * age * age;
      const z = oz + vz * damp;
      if (e.floor !== undefined && e.floor !== null && y < e.floor) y = e.floor;
      const ramp = Math.min(1, age / 0.09);
      const fade = (1 - u) * (1 - u * 0.3);
      const c = [k.c0[0] + (k.c1[0] - k.c0[0]) * u, k.c0[1] + (k.c1[1] - k.c0[1]) * u, k.c0[2] + (k.c1[2] - k.c0[2]) * u];
      const size = (k.s0 + (k.s1 - k.s0) * Math.sqrt(u)) * scale * (0.7 + 0.6 * r4);
      push(b, x, y, z, c[0], c[1], c[2], k.a * ramp * fade * Math.min(1.2, strength), size);
    };
    const p0 = e.pos || [0, 0, 0];
    if (burst) {
      for (let i = 0; i < count; i++) emitOne(i, t0 + hash2(seed + 3, i) * 0.06, p0[0], p0[1], p0[2]);
    } else {
      const first = Math.max(0, Math.floor((t - life * 1.3 - t0) * rate));
      const last = Math.floor((Math.min(t, until) - t0) * rate);
      for (let i = first; i <= last && i - first < 400; i++) {
        const born = t0 + i / rate;
        const jitter = e.radius || 0;
        const a = hash2(seed + 5, i) * Math.PI * 2, rr = Math.sqrt(hash2(seed + 9, i)) * jitter;
        emitOne(i, born, p0[0] + Math.cos(a) * rr, p0[1], p0[2] + Math.sin(a) * rr);
      }
    }
  }
  for (const b of bufs) {
    b.p.geometry.setDrawRange(0, b.n);
    b.p.geometry.attributes.position.needsUpdate = true;
    b.p.geometry.attributes.pcolor.needsUpdate = true;
    b.p.geometry.attributes.size.needsUpdate = true;
  }
}

// ———————————— 天空 ————————————
function makeSky(env) {
  const s = env.sky || {};
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: col(s.top, '#2b4f8f') }, mid: { value: col(s.horizon, '#f2b37a') }, bot: { value: col(s.bottom, '#6b5a66') },
      sunDir: { value: v3(env.sun?.dir, [0.4, 0.5, 0.3]).normalize() }, sunColor: { value: col(s.sunColor, '#fff1d0') },
      clouds: { value: s.clouds ?? 0.5 }, cloudColor: { value: col(s.cloudColor, '#ffd9c2') },
    },
    vertexShader: 'varying vec3 vd; void main(){ vd = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vd; uniform vec3 top, mid, bot, sunDir, sunColor, cloudColor; uniform float clouds;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.5, s = 0.0; for(int i=0;i<5;i++){ s += a*n(p); p *= 2.03; a *= 0.5; } return s; }
      void main(){ vec3 d = normalize(vd); float y = d.y;
        vec3 c = y > 0.0 ? mix(mid, top, pow(clamp(y*1.6,0.0,1.0), 0.65)) : mix(mid, bot, clamp(-y*5.0,0.0,1.0));
        float s = max(dot(d, sunDir), 0.0);
        c += sunColor * (pow(s, 900.0) * 3.0 + pow(s, 24.0) * 0.32 + pow(s,3.0)*0.08);
        if (y > 0.02) { vec2 uv = d.xz / (y + 0.12) * 1.3; float f = fbm(uv * vec2(0.8, 1.7));
          float k = smoothstep(0.52, 0.78, f) * clouds * smoothstep(0.02, 0.16, y);
          c = mix(c, cloudColor + sunColor * pow(s,6.0)*0.5, k); }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), m);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

// ———————————— 草地 ————————————
function makeGrass(def, heightAt, uniforms) {
  const count = def.count || 1000;
  const blade = new THREE.BufferGeometry();
  const w = def.width || 0.05, h = def.height || 0.4;
  blade.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, -w * 0.6, h * 0.55, 0.04, w * 0.6, h * 0.55, 0.04, 0, h, 0.11], 3));
  // 正反两面都用同一法线（单面材质加反向三角形），背面不会发黑
  blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 2, 1, 0, 2, 3, 1, 4, 3, 2]);
  blade.computeVertexNormals();
  const nrm = blade.attributes.normal;
  for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 0.92, 0.39);
  const mat = new THREE.MeshLambertMaterial({ color: col(def.color, '#7d9a3e') });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.wash = uniforms.wash;
    shader.uniforms.washStrength = uniforms.washStrength;
    shader.uniforms.sway = uniforms.sway;
    shader.vertexShader = 'uniform vec3 wash; uniform float washStrength; uniform float sway;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec3 root = (instanceMatrix * vec4(0.0,0.0,0.0,1.0)).xyz;
      float k = clamp(position.y / ${h.toFixed(3)}, 0.0, 1.0); k *= k;
      vec2 away = root.xz - wash.xz; float dist = length(away);
      float push = washStrength * smoothstep(wash.y, 0.0, dist);
      vec2 dir = dist > 0.01 ? away / dist : vec2(1.0, 0.0);
      float flutter = sin(sway * 23.0 + root.x * 3.1 + root.z * 2.3) * 0.5 + 0.5;
      mat3 inv = transpose(mat3(instanceMatrix));
      vec3 bend = inv * vec3(dir.x, 0.0, dir.y);
      transformed += bend * k * push * (${(h * 0.95).toFixed(3)} + flutter * 0.12);
      transformed.y -= k * push * ${(h * 0.55).toFixed(3)};
      transformed.x += sin(sway * 1.7 + root.x * 0.7 + root.z * 0.9) * 0.05 * k;`
    );
  };
  const mesh = new THREE.InstancedMesh(blade, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const seed = def.seed || 3;
  const color = new THREE.Color();
  const base = col(def.color, '#7d9a3e');
  let n = 0;
  for (let i = 0; i < count * 2 && n < count; i++) {
    const a = hash2(seed, i) * Math.PI * 2;
    const r = Math.sqrt(hash2(seed + 1, i)) * def.radius;
    const x = def.center[0] + Math.cos(a) * r, z = def.center[1] + Math.sin(a) * r;
    if ((def.avoid || []).some((av) => Math.hypot(x - av[0], z - av[1]) < av[2])) continue;
    p.set(x, heightAt(x, z), z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash2(seed + 2, i) * Math.PI * 2);
    s.setScalar(0.65 + hash2(seed + 3, i) * 0.7);
    m.compose(p, q, s);
    mesh.setMatrixAt(n, m);
    color.copy(base).offsetHSL((hash2(seed + 4, i) - 0.5) * 0.06, 0, (hash2(seed + 5, i) - 0.5) * 0.16);
    mesh.setColorAt(n, color);
    n++;
  }
  mesh.count = n;
  mat.color.set('#ffffff');
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

// ———————————— 场景 ————————————
class SceneInstance {
  constructor(res, onTexture) {
    this.res = res;
    this.scene = new THREE.Scene();
    const env = res.environment || {};
    this.camera = new THREE.PerspectiveCamera(45, 1.6, 0.2, 2000);
    if (env.fog) this.scene.fog = new THREE.Fog(col(env.fog.color), env.fog.near ?? 60, env.fog.far ?? 400);
    this.sky = makeSky(env);
    this.scene.add(this.sky);
    const amb = env.ambient || {};
    this.scene.add(new THREE.HemisphereLight(col(amb.sky, '#cfe0ff'), col(amb.ground, '#6a5540'), amb.intensity ?? 0.9));
    const sunDef = env.sun || {};
    this.sun = new THREE.DirectionalLight(col(sunDef.color, '#ffffff'), sunDef.intensity ?? 2.2);
    this.sunDir = v3(sunDef.dir, [0.4, 0.6, 0.3]).normalize();
    this.shadowRadius = sunDef.shadowRadius || 30;
    this.sun.castShadow = true;
    const sm = sunDef.shadowMapSize || 2048;
    this.sun.shadow.mapSize.set(sm, sm);
    const cam = this.sun.shadow.camera;
    cam.left = -this.shadowRadius; cam.right = this.shadowRadius; cam.top = this.shadowRadius; cam.bottom = -this.shadowRadius;
    cam.near = 1; cam.far = 260;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    this.textures = {};
    for (const k in res.textures || {}) this.textures[k] = paintTexture(res.textures[k]);
    this.materials = {};
    for (const k in res.materials || {}) this.materials[k] = this.material(res.materials[k]);
    this.geometries = {};
    for (const k in res.geometries || {}) {
      try { this.geometries[k] = buildGeometry(res.geometries[k]); } catch (e) { console.warn(k, e.message); }
    }
    this.defaultMaterial = new THREE.MeshStandardMaterial({ color: '#b0b0b8' });
    this.nodes = new Map();
    this.defaults = new Map();
    const terrain = Object.values(res.geometries || {}).find((g) => g.type === 'terrain');
    this.heightAt = (x, z) => {
      if (!terrain) return 0;
      const { res: n, size, heights } = terrain;
      const fx = Math.min(n - 0.001, Math.max(0, ((x + size / 2) / size) * n));
      const fz = Math.min(n - 0.001, Math.max(0, ((z + size / 2) / size) * n));
      const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, w = fz - j;
      const h = (a, b) => heights[b * (n + 1) + a] ?? 0;
      return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - w) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * w;
    };
    for (const def of res.nodes || []) this.addNode(def);
    for (const def of res.nodes || []) {
      const o = this.nodes.get(def.id);
      const parent = def.parent ? this.nodes.get(def.parent) : null;
      (parent || this.scene).add(o);
      this.defaults.set(def.id, { parent: parent || this.scene, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), visible: o.visible });
    }
    this.uniforms = { wash: { value: new THREE.Vector3(0, 6, 0) }, washStrength: { value: 0 }, sway: { value: 0 } };
    for (const g of res.grass || []) this.scene.add(makeGrass(g, this.heightAt, this.uniforms));
    this.lights = new Map();
    for (const l of res.lights || []) {
      const light = l.type === 'spot'
        ? new THREE.SpotLight(col(l.color), l.intensity ?? 10, l.distance ?? 30, l.angle ?? 0.6, 0.4)
        : new THREE.PointLight(col(l.color), l.intensity ?? 8, l.distance ?? 30);
      light.position.copy(v3(l.position));
      light.userData.base = l.intensity ?? 8;
      this.scene.add(light);
      if (light.target && l.target) { light.target.position.copy(v3(l.target)); this.scene.add(light.target); }
      this.lights.set(l.id, light);
    }
    this.flash = new THREE.PointLight('#ffb266', 0, 60);
    this.scene.add(this.flash);
    this.normalParticles = makeParticles(false);
    this.addParticles = makeParticles(true);
    this.scene.add(this.normalParticles, this.addParticles);
  }

  material(m) {
    const params = {
      color: col(m.color, '#cccccc'), roughness: m.roughness ?? 0.7, metalness: m.metalness ?? 0.05,
      transparent: !!m.transparent || (m.opacity !== undefined && m.opacity !== null && m.opacity < 1), opacity: m.opacity ?? 1,
      side: m.side === 'double' ? THREE.DoubleSide : THREE.FrontSide, flatShading: !!m.flat,
      vertexColors: !!m.vertexColors,
    };
    if (m.map) params.map = this.textures[m.map] || null;
    if (m.emissive) { params.emissive = col(m.emissive); params.emissiveIntensity = m.emissiveIntensity ?? 1; }
    if (m.clearcoat) {
      return new THREE.MeshPhysicalMaterial({ ...params, clearcoat: m.clearcoat, clearcoatRoughness: m.clearcoatRoughness ?? 0.25 });
    }
    return new THREE.MeshStandardMaterial(params);
  }

  addNode(def) {
    let o;
    const geo = def.geometry ? this.geometries[def.geometry] : null;
    const mat = this.materials[def.material] || this.defaultMaterial;
    if (geo && def.instances) {
      const inst = new THREE.InstancedMesh(geo, mat, def.instances.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      def.instances.forEach((it, i) => {
        const [x, y, z, ry = 0, s = 1, sy] = it;
        q.setFromEuler(e.set(0, ry, 0));
        m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, sy ?? s, s));
        inst.setMatrixAt(i, m);
        if (def.tint) inst.setColorAt(i, new THREE.Color(1, 1, 1).offsetHSL(0, 0, (hash2(i, 5) - 0.5) * def.tint));
      });
      inst.frustumCulled = false;
      o = inst;
    } else if (geo) {
      o = new THREE.Mesh(geo, mat);
    } else {
      o = new THREE.Group();
    }
    o.name = def.id;
    o.position.copy(v3(def.position));
    if (def.rotation) o.rotation.set(...def.rotation);
    if (def.quaternion) o.quaternion.set(...def.quaternion);
    if (def.scale) o.scale.set(...(Array.isArray(def.scale) ? def.scale : [def.scale, def.scale, def.scale]));
    o.castShadow = def.castShadow !== false && !!geo && def.geometryCast !== false;
    o.receiveShadow = def.receiveShadow !== false && !!geo;
    o.visible = def.hidden !== true;
    if (def.blur) this.addBlur(o, def, geo, mat);
    this.nodes.set(def.id, o);
  }

  // 旋翼模糊：按提交的转速显示若干残影与扫掠盘
  addBlur(o, def, geo, mat) {
    const b = def.blur;
    const group = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.RingGeometry(b.inner || 0.3, b.radius || 4, 64),
      new THREE.MeshBasicMaterial({ color: col(b.color, '#1b1b22'), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    );
    if (b.axis === 'x') disc.rotation.y = Math.PI / 2;
    else if (b.axis === 'z') { /* 默认在 xy 平面 */ } else disc.rotation.x = -Math.PI / 2;
    const tip = new THREE.Mesh(
      new THREE.RingGeometry((b.radius || 4) * 0.9, (b.radius || 4) * 0.985, 64),
      new THREE.MeshBasicMaterial({ color: col(b.tipColor, '#f5c518'), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    );
    tip.rotation.copy(disc.rotation);
    group.add(disc, tip);
    o.userData.blur = { disc, tip };
    o.add(group);
  }

  apply(frame, aspect) {
    const nodes = frame.nodes || {};
    for (const [id, o] of this.nodes) {
      const d = this.defaults.get(id);
      const s = nodes[id];
      const parent = s && s.world ? this.scene : d.parent;
      if (o.parent !== parent) parent.add(o);
      if (s && s.p) o.position.set(...s.p); else o.position.copy(d.p);
      if (s && s.q) o.quaternion.set(...s.q);
      else if (s && s.r) o.rotation.set(...s.r);
      else o.quaternion.copy(d.q);
      if (s && s.s !== undefined && s.s !== null) o.scale.setScalar(s.s); else o.scale.copy(d.s);
      o.visible = s && s.hidden !== undefined && s.hidden !== null ? !s.hidden : d.visible;
      const blur = o.userData.blur;
      if (blur) {
        const speed = (frame.spin && frame.spin[id]) || 0;
        const k = Math.min(1, speed / 30);
        blur.disc.material.opacity = 0.16 * k;
        blur.tip.material.opacity = 0.11 * k;
        blur.disc.visible = blur.tip.visible = k > 0.05;
      }
    }
    const camDef = (this.res.cameras || [])[0] || {};
    const c = frame.camera || camDef;
    this.camera.position.set(...(c.position || camDef.position || [10, 6, 14]));
    const target = v3(c.target || camDef.target, [0, 1, 0]);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(target);
    const vfov = c.fov || camDef.fov || 45;
    // 横向视野固定：不同宽高比各自取景，不拉伸
    const refAspect = 1.6;
    this.camera.aspect = aspect;
    this.camera.fov = aspect >= refAspect ? vfov : (2 * Math.atan(Math.tan((vfov * Math.PI) / 360) * refAspect / aspect) * 180) / Math.PI;
    this.camera.fov = Math.min(this.camera.fov, 95);
    this.camera.updateProjectionMatrix();
    this.sky.position.copy(this.camera.position);
    const focus = v3(frame.focus || c.target, [0, 0, 0]);
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(this.sunDir, 90);
    const wash = frame.wash;
    if (wash) {
      this.uniforms.wash.value.set(wash.center[0], wash.radius || 7, wash.center[2]);
      this.uniforms.washStrength.value = wash.strength;
    } else this.uniforms.washStrength.value = 0;
    this.uniforms.sway.value = frame.t || 0;
    for (const [id, l] of this.lights) {
      const s = frame.lights && frame.lights[id];
      l.intensity = s && s.intensity !== undefined && s.intensity !== null ? s.intensity : l.userData.base;
    }
    const f = frame.flash;
    if (f) { this.flash.position.set(...f.pos); this.flash.intensity = f.intensity; } else this.flash.intensity = 0;
    fillParticles(this.normalParticles, this.addParticles, frame.emitters, frame.t || 0);
  }

  dispose() {
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) for (const m of [].concat(o.material)) m.dispose();
    });
    for (const t of Object.values(this.textures)) t.dispose();
  }
}

export class Renderer3D {
  constructor(onRestore) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 4;
    this.canvas.height = 4;
    this.onRestore = onRestore;
    this.lost = false;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setScissorTest(true);
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    this.canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.onRestore(); });
    this.cache = new Map(); // 视图 → 场景实例
    this.w = 4;
    this.h = 4;
    this.stats = { renders: 0 };
  }

  instance(entry) {
    let inst = this.cache.get(entry);
    if (!inst) {
      inst = new SceneInstance(entry.res, () => {});
      this.cache.set(entry, inst);
    }
    return inst;
  }

  // 释放不再被任何系统引用的场景实例
  collect(live) {
    for (const [entry, inst] of this.cache) if (!live.has(entry)) { inst.dispose(); this.cache.delete(entry); }
  }

  // entry = {res, frame}；把当前帧画进 2D 画布的 (x,y,w,h)
  render(entry, g, x, y, cssW, cssH, scale) {
    const pw = Math.round(cssW * scale), ph = Math.round(cssH * scale);
    if (this.lost || pw < 2 || ph < 2) return false;
    let inst;
    try { inst = this.instance(entry); } catch (e) { console.error(e); return false; }
    if (pw > this.w || ph > this.h) {
      this.w = Math.min(4096, Math.max(this.w, pw));
      this.h = Math.min(4096, Math.max(this.h, ph));
      this.renderer.setSize(this.w, this.h, false);
    }
    const w = Math.min(pw, this.w), h = Math.min(ph, this.h);
    inst.apply(entry.frame || {}, w / h);
    inst.normalParticles.material.uniforms.scale.value = inst.addParticles.material.uniforms.scale.value = h / (2 * Math.tan((inst.camera.fov * Math.PI) / 360));
    this.renderer.setViewport(0, 0, w, h);
    this.renderer.setScissor(0, 0, w, h);
    this.renderer.render(inst.scene, inst.camera);
    g.drawImage(this.canvas, 0, this.h - h, w, h, x, y, cssW, cssH);
    this.stats.renders += 1;
    return true;
  }

  // 用于验证上下文丢失恢复
  loseContext() {
    const ext = this.renderer.getContext().getExtension('WEBGL_lose_context');
    if (!ext) return false;
    ext.loseContext();
    setTimeout(() => ext.restoreContext(), 400);
    return true;
  }
}
