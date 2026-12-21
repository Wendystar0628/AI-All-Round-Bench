// 通用工具：随机数、Canvas 纹理、卡通材质、描边
import * as THREE from 'three';

// 可复现随机数
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// 由下标生成的确定性伪随机（动画用，纯函数）
export function hash1(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

export function makeCanvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// 噪声叠加工具
export function noiseOn(g, w, h, n, alpha, dark, rng) {
  for (let i = 0; i < n; i++) {
    const x = rng() * w, y = rng() * h, r = 1 + rng() * 3.2;
    g.fillStyle = `rgba(${dark ? '30,40,44' : '255,255,255'},${(alpha * (0.3 + rng() * 0.7)).toFixed(3)})`;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
}

// 卡通梯度表（3~4 级）
let _gradCache = {};
export function toonGradient(steps = 4) {
  if (_gradCache[steps]) return _gradCache[steps];
  const data = new Uint8Array(steps);
  for (let i = 0; i < steps; i++) data[i] = Math.round(70 + (185 * i) / (steps - 1));
  const tex = new THREE.DataTexture(data, steps, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter; tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  _gradCache[steps] = tex;
  return tex;
}

const _toonMatCache = new Map();
export function toonMat(color, opts = {}) {
  const key = color + '|' + (opts.gradient || 4) + '|' + (opts.map ? opts.map.uuid : '') + '|' + (opts.transparent ? opts.opacity : 1) + '|' + (opts.emissive || 0);
  if (!opts.nocache && _toonMatCache.has(key)) return _toonMatCache.get(key);
  const m = new THREE.MeshToonMaterial({
    color, map: opts.map || null, transparent: !!opts.transparent, opacity: opts.opacity !== undefined ? opts.opacity : 1,
    emissive: opts.emissive || 0x000000, emissiveIntensity: opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : 1,
    emissiveMap: opts.emissiveMap || null, side: opts.side || THREE.FrontSide,
  });
  m.gradientMap = toonGradient(opts.gradient || 4);
  if (opts.nocache) return m;
  _toonMatCache.set(key, m);
  return m;
}

// 平涂基础材质（用于特殊着色器替代处）
export function flatMat(color, opts = {}) {
  return new THREE.MeshBasicMaterial({ color, transparent: !!opts.transparent, opacity: opts.opacity !== undefined ? opts.opacity : 1, side: opts.side || THREE.FrontSide, depthWrite: opts.depthWrite !== undefined ? opts.depthWrite : true });
}

// 描边：沿法线外扩的 BackSide 壳
export function addOutline(mesh, thickness = 0.05, color = 0x2a4a52) {
  const g = mesh.geometry.clone();
  const pos = g.attributes.position, nor = g.attributes.normal;
  if (pos && nor) {
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(i,
        pos.getX(i) + nor.getX(i) * thickness,
        pos.getY(i) + nor.getY(i) * thickness,
        pos.getZ(i) + nor.getZ(i) * thickness);
    }
  }
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.BackSide }));
  m.raycast = () => {};
  mesh.add(m);
  return m;
}

export function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}
export function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 14) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  return m;
}
export function sph(r, mat, x = 0, y = 0, z = 0, ws = 12, hs = 9) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), mat);
  m.position.set(x, y, z);
  return m;
}

// 文字标牌纹理（褪色）
export function textTexture(lines, { w = 256, h = 128, bg = '#e8e4d8', fg = '#4a4640', font = 'bold 44px "Microsoft YaHei", sans-serif', faded = 0.25, border = null } = {}) {
  return makeCanvas(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (border) { g.strokeStyle = border; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10); }
    g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    const arr = Array.isArray(lines) ? lines : [lines];
    const lh = h / (arr.length + 0.6);
    arr.forEach((ln, i) => g.fillText(ln, w / 2, lh * (i + 0.8)));
    if (faded > 0) { g.fillStyle = `rgba(232,228,216,${faded})`; g.fillRect(0, 0, w, h); }
  });
}

// 简单合并：把多个 Mesh 的几何合并为一个（要求同属性结构，仅用于静态装饰）
export function mergeMeshes(meshes) {
  let vcount = 0, icount = 0;
  const geos = meshes.map((m) => {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    vcount += g.attributes.position.count;
    return g;
  });
  const pos = new Float32Array(vcount * 3), nor = new Float32Array(vcount * 3), uv = new Float32Array(vcount * 2);
  let o = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

export function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smoothstep(t) { return t * t * (3 - 2 * t); }
