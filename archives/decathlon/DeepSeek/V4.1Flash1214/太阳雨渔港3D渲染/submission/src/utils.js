import * as THREE from '../vendor/three/three.module.min.js';

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const mod = (a, n) => ((a % n) + n) % n;
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const smooth01 = (t) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
export const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
export const easeIn = (t) => Math.pow(clamp(t, 0, 1), 3);
export const gauss = (x, c, w) => Math.exp(-((x - c) * (x - c)) / (2 * w * w));
export const pulse = (x, a, b, fade = 1.0) => sstep(a - fade, a, x) * (1 - sstep(b, b + fade, x));

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------------------------------------------------------- textures */
export function makeCanvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  return c;
}

export function canvasTexture(w, h, draw, opts = {}) {
  const c = makeCanvas(w, h, draw);
  const t = new THREE.CanvasTexture(c);
  if (opts.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = opts.aniso ?? 8;
  if (opts.repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  if (opts.wrap) {
    t.wrapS = t.wrapT = opts.wrap;
  }
  t.needsUpdate = true;
  return t;
}

/* ---------------------------------------------------------------- materials */
let _gradient = null;
export function getGradientMap() {
  if (_gradient) return _gradient;
  const steps = [0.56, 0.8, 1.0];
  const data = new Uint8Array(steps.length * 4);
  steps.forEach((v, i) => {
    data[i * 4] = Math.round(v * 255);
    data[i * 4 + 1] = Math.round(v * 255);
    data[i * 4 + 2] = Math.round(v * 255);
    data[i * 4 + 3] = 255;
  });
  _gradient = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  _gradient.minFilter = THREE.NearestFilter;
  _gradient.magFilter = THREE.NearestFilter;
  _gradient.generateMipmaps = false;
  _gradient.needsUpdate = true;
  return _gradient;
}

const _matCache = new Map();
/**
 * Cel-shaded material (MeshToonMaterial with a 3-step gradient ramp).
 */
export function toon(color, opts = {}) {
  const cacheable = opts.cache !== false && !opts.map && !opts.unique;
  const key = cacheable ? 'toon|' + color + '|' + JSON.stringify({
    e: opts.emissive, ei: opts.emissiveIntensity, s: opts.side, t: opts.transparent,
    o: opts.opacity, vc: opts.vertexColors, flat: opts.flatShading, db: opts.depthWrite,
    al: opts.alphaTest, ro: opts.renderOrder
  }) : null;
  if (key && _matCache.has(key)) return _matCache.get(key);
  const { unique, cache, ...matOpts } = opts;
  const m = new THREE.MeshToonMaterial({
    color: new THREE.Color(color),
    gradientMap: getGradientMap(),
    ...matOpts,
  });
  if (key) _matCache.set(key, m);
  return m;
}

export function basic(color, opts = {}) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color), ...opts });
}

export function glassMaterial(color = '#d6f2f4', opacity = 0.16, opts = {}) {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color),
    transparent: true,
    opacity,
    roughness: 0.06,
    metalness: 0.0,
    reflectivity: 0.65,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    depthWrite: false,
    side: THREE.DoubleSide,
    ...opts,
  });
}

/* ---------------------------------------------------------------- outlines */
const _outlineMats = new Map();
export function outlineMaterial(width = 0.025, color = '#15343b') {
  const key = width.toFixed(4) + '|' + color;
  if (_outlineMats.has(key)) return _outlineMats.get(key);
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uWidth: { value: width },
      uColor: { value: new THREE.Color(color) },
    },
    vertexShader: /* glsl */`
      uniform float uWidth;
      void main() {
        vec3 p = position + normalize( normal ) * uWidth;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1.0 );
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4( uColor, 1.0 );
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
  });
  _outlineMats.set(key, m);
  return m;
}

/** Add inverted-hull ink outline to a mesh (as a child sharing its transform). */
export function addOutline(mesh, width = 0.022, color = '#15343b') {
  if (mesh.isInstancedMesh) return mesh;
  const o = new THREE.Mesh(mesh.geometry, outlineMaterial(width, color));
  o.name = 'outline';
  o.castShadow = false;
  o.receiveShadow = false;
  o.frustumCulled = mesh.frustumCulled;
  o.layers.set(0);
  mesh.add(o);
  return mesh;
}

const _lineMats = new Map();
export function lineMaterial(color = '#16353c', opacity = 0.82) {
  const key = color + '|' + opacity;
  if (!_lineMats.has(key)) {
    _lineMats.set(key, new THREE.LineBasicMaterial({
      color: new THREE.Color(color), transparent: opacity < 1, opacity, depthWrite: false,
    }));
  }
  return _lineMats.get(key);
}

/** Add crisp ink edges (EdgesGeometry) as child of a mesh. */
export function addEdges(mesh, threshold = 32, color = '#16353c', opacity = 0.8) {
  const ed = new THREE.EdgesGeometry(mesh.geometry, threshold);
  const l = new THREE.LineSegments(ed, lineMaterial(color, opacity));
  l.name = 'ink';
  l.layers.set(0);
  l.renderOrder = 2;
  mesh.add(l);
  return mesh;
}

/* ---------------------------------------------------------------- mesh helpers */
export function setShadows(obj, cast = true, receive = true) {
  obj.traverse((o) => {
    if (o.isMesh) {
      if (o.name === 'outline' || o.name === 'ink') return;
      o.castShadow = cast;
      o.receiveShadow = receive;
    }
  });
}

export function shadow(obj, cast = true, receive = true) {
  obj.castShadow = cast;
  obj.receiveShadow = receive;
  return obj;
}

export function addBox(parent, w, h, d, material, x = 0, y = 0, z = 0, opts = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  m.castShadow = opts.cast !== false;
  m.receiveShadow = opts.receive !== false;
  if (opts.rotY) m.rotation.y = opts.rotY;
  if (opts.rotX) m.rotation.x = opts.rotX;
  if (opts.rotZ) m.rotation.z = opts.rotZ;
  if (opts.edges) addEdges(m, typeof opts.edges === 'number' ? opts.edges : 30, opts.ink || '#16353c', opts.inkOpacity ?? 0.78);
  if (opts.outline) addOutline(m, opts.outline);
  parent.add(m);
  return m;
}

export function addCyl(parent, rTop, rBot, h, seg, material, x = 0, y = 0, z = 0, opts = {}) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, opts.open || false);
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  m.castShadow = opts.cast !== false;
  m.receiveShadow = opts.receive !== false;
  if (opts.rotX) m.rotation.x = opts.rotX;
  if (opts.rotY) m.rotation.y = opts.rotY;
  if (opts.rotZ) m.rotation.z = opts.rotZ;
  if (opts.outline) addOutline(m, opts.outline);
  if (opts.edges) addEdges(m, 35);
  parent.add(m);
  return m;
}

export function addSphere(parent, r, material, x = 0, y = 0, z = 0, opts = {}) {
  const g = new THREE.SphereGeometry(r, opts.ws || 18, opts.hs || 12, opts.phiStart || 0, opts.phiLength || TAU, opts.thetaStart || 0, opts.thetaLength || Math.PI);
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  if (opts.sx || opts.sy || opts.sz) m.scale.set(opts.sx || 1, opts.sy || 1, opts.sz || 1);
  m.castShadow = opts.cast !== false;
  m.receiveShadow = opts.receive !== false;
  if (opts.outline) addOutline(m, opts.outline);
  parent.add(m);
  return m;
}

export function addGroup(parent, name = '') {
  const g = new THREE.Group();
  g.name = name;
  parent.add(g);
  return g;
}

/** Merge simple geometries (position/normal/uv[/color]) after applying each one's matrix. */
export function mergeGeos(geos) {
  const list = [];
  let hasUV = true, hasColor = true;
  for (const src of geos) {
    let g = src.index ? src.toNonIndexed() : src;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) hasUV = false;
    if (!g.attributes.color) hasColor = false;
    list.push(g);
  }
  let count = 0;
  for (const g of list) count += g.attributes.position.count;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const uv = hasUV ? new Float32Array(count * 2) : null;
  const col = hasColor ? new Float32Array(count * 3) : null;
  let o = 0;
  for (const g of list) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    if (uv) uv.set(g.attributes.uv.array, o * 2);
    if (col) col.set(g.attributes.color.array, o * 3);
    o += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (uv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

/** Return a transformed clone of a geometry. */
export function xform(geo, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const g = geo.clone();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]));
  m.compose(new THREE.Vector3(...pos), q, new THREE.Vector3(...scale));
  g.applyMatrix4(m);
  return g;
}

/** Rounded box-ish shape using ExtrudeGeometry (2D rounded rectangle). */
export function roundedSlab(w, d, h, r = 0.08, bevel = 0.03) {
  const shape = new THREE.Shape();
  const x = -w / 2, y = -d / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + d - r);
  shape.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  shape.lineTo(x + r, y + d);
  shape.quadraticCurveTo(x, y + d, x, y + d - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: h - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 3 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevel, 0);
  return geo;
}

/** Create a tube along points; optional per-point radius taper. */
export function tubeFromPoints(points, radius = 0.03, tubular = 48, radial = 6, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => p.isVector3 ? p : new THREE.Vector3(p[0], p[1], p[2])), closed);
  const geo = new THREE.TubeGeometry(curve, tubular, radius, radial, closed);
  return { geo, curve };
}

/** Draw text centered in canvas. */
export function ctext(ctx, text, x, y, font, fill = '#fff', align = 'center', baseline = 'middle') {
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** Add irregular edge to a canvas rect / basic grunge overlay. */
export function grunge(ctx, w, h, rng, count = 200, colors = ['rgba(70,90,85,0.08)', 'rgba(255,255,255,0.08)'], rmax = 14) {
  for (let i = 0; i < count; i++) {
    const x = rng() * w, y = rng() * h, r = 2 + rng() * rmax;
    ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.4 + rng() * 0.8), rng() * Math.PI, 0, TAU);
    ctx.fill();
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export const PALETTE = {
  ink: '#15343b',
  concreteTop: '#d9ded9',
  concrete: '#c7d0cc',
  concreteDark: '#93aaa7',
  deepTeal: '#1d4a55',
  shadowTeal: '#2a6470',
  seaglass: '#7fd0c6',
  seaLight: '#b7ebe0',
  aqua: '#4aaea9',
  white: '#f4f4ec',
  cream: '#f1e9d4',
  warmGold: '#f6d488',
  gold: '#f0bd62',
  rust: '#a95d3b',
  rustDark: '#7c4630',
  wood: '#b98858',
  woodDark: '#7e5b3d',
  yellow: '#f1c84b',
  orange: '#e9763e',
  red: '#cf5a4c',
  navy: '#24495e',
  blueCrate: '#3f7fa6',
  green: '#5a9e6f',
  leaf: '#6bb583',
  iron: '#283337',
};

/** Twisted three-strand rope fibre texture (tileable diagonal strands). */
export function ropeTwistTexture(base = '#cd7d52', dark = '#9d5b3a', light = '#e6a577') {
  const tex = canvasTexture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    ctx.lineCap = 'round';
    for (let i = -h; i < w + h; i += 16) {
      ctx.globalAlpha = 0.55; ctx.strokeStyle = dark; ctx.lineWidth = 6.5;
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h * 0.92, h); ctx.stroke();
      ctx.globalAlpha = 0.50; ctx.strokeStyle = light; ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(i + 6.5, 0); ctx.lineTo(i + 6.5 + h * 0.92, h); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // tiny darker flecks for a rough, soaked fibre feel
    const r = mulberry32(17);
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = `rgba(70,40,24,${0.10 + r() * 0.10})`;
      ctx.fillRect(r() * w, r() * h, 2 + r() * 3, 1.5 + r() * 2);
    }
  }, { repeat: [3, 7] });
  return tex;
}
