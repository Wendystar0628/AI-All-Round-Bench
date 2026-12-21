// 船只：船体放样、泊位、驾驶舱内部细节、缆绳、护舷、出港动画
import * as THREE from 'three';
import { makeCanvas, mulberry32, toonMat, addOutline, box, cyl, sph, clamp, lerp } from './util.js';
import { WATER_Y } from './base.js';
import { makeCaustics, makeGodRay } from './sky.js';

const TEAL_BOTTOM = new THREE.Color(0x1d5a66);
const WHITE_HULL = new THREE.Color(0xf5f8f7);

// 船体放样：s=0 艉 .. 1 艏
export function hullGeometry(L, B, D) {
  const ns = 26, nu = 10;
  const halfB = (s) => {
    if (s < 0.55) return B / 2 * (0.8 + 0.2 * Math.sin((s / 0.55) * Math.PI / 2));
    return B / 2 * Math.pow(Math.cos(((s - 0.55) / 0.45) * Math.PI / 2), 0.72);
  };
  const deckY = (s) => 1.0 + 0.5 * Math.pow(Math.max(0, (s - 0.78) / 0.22), 1.6) + 0.22 * Math.pow(Math.max(0, (0.18 - s) / 0.18), 2);
  const depth = (s) => D * (1 - 0.4 * Math.max(0, (s - 0.8) / 0.2));
  const pos = [], col = [], uv = [], idx = [];
  for (let i = 0; i <= ns; i++) {
    const s = i / ns;
    const z = (s - 0.5) * L;
    const hb = halfB(s), dy = deckY(s), dp = depth(s);
    for (let j = 0; j <= nu; j++) {
      const u = (j / nu) * 2 - 1;
      const x = u * hb;
      const y = dy - dp * Math.pow(1 - u * u, 0.8);
      pos.push(x, y, z);
      uv.push(s, j / nu);
      const c = y < 0.42 ? TEAL_BOTTOM : WHITE_HULL;
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < ns; i++) for (let j = 0; j < nu; j++) {
    const a = i * (nu + 1) + j, b = a + nu + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  // 艉封板
  const s0 = 0, z0 = -L / 2, hb0 = halfB(0), dy0 = deckY(0), dp0 = depth(0);
  const base = pos.length / 3;
  for (let j = 0; j <= nu; j++) {
    const u = (j / nu) * 2 - 1;
    pos.push(u * hb0, dy0 - dp0 * Math.pow(1 - u * u, 0.8), z0);
    uv.push(0, j / nu);
    col.push(TEAL_BOTTOM.r, TEAL_BOTTOM.g, TEAL_BOTTOM.b);
  }
  for (let j = 0; j < nu; j++) idx.push(base + j, base + j + 1, base + nu + 1 - j - 0, base + nu + 1 - j);
  // 修正艉板索引（朝外）
  const fix = idx.splice(idx.length - nu * 2);
  for (let j = 0; j < nu; j++) idx.push(base + j + 1, base + j, base + nu + 1 - j);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  sanitizeNormals(geo);
  return { geo, deckY, halfB, L };
}

export function sanitizeNormals(geo) {
  const n = geo.attributes.normal;
  if (!n) return;
  for (let i = 0; i < n.count; i++) {
    if (!Number.isFinite(n.getX(i)) || !Number.isFinite(n.getY(i)) || !Number.isFinite(n.getZ(i))) {
      n.setXYZ(i, 0, 1, 0);
    }
  }
}

function deckGeometry(L, B) {
  const ns = 20, nu = 8;
  const halfB = (s) => {
    if (s < 0.55) return B / 2 * (0.8 + 0.2 * Math.sin((s / 0.55) * Math.PI / 2)) * 0.96;
    return B / 2 * Math.pow(Math.cos(((s - 0.55) / 0.45) * Math.PI / 2), 0.72) * 0.96;
  };
  const deckY = (s) => 0.94 + 0.5 * Math.pow(Math.max(0, (s - 0.78) / 0.22), 1.6) + 0.22 * Math.pow(Math.max(0, (0.18 - s) / 0.18), 2);
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= ns; i++) {
    const s = i / ns;
    for (let j = 0; j <= nu; j++) {
      const u = (j / nu) * 2 - 1;
      pos.push(u * halfB(s), deckY(s), (s - 0.5) * L);
      uv.push(s, j / nu);
    }
  }
  for (let i = 0; i < ns; i++) for (let j = 0; j < nu; j++) {
    const a = i * (nu + 1) + j, b = a + nu + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  sanitizeNormals(geo);
  return geo;
}

// 雷达屏（扫描动线）
function radarMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      varying vec2 vUv; uniform float uTime;
      void main(){
        vec2 p = vUv - 0.5; float r = length(p) * 2.0;
        float a = atan(p.y, p.x);
        float diff = mod(a - uTime * 1.8, 6.2831);
        float sweep = pow(1.0 - diff / 6.2831, 3.0);
        float ring = smoothstep(0.06, 0.0, abs(fract(r * 3.0) - 0.5) * 0.12);
        float cross = smoothstep(0.02, 0.0, abs(p.x)) + smoothstep(0.02, 0.0, abs(p.y));
        float blip = smoothstep(0.08, 0.0, length(p - vec2(0.35, 0.2))) + smoothstep(0.06, 0.0, length(p - vec2(-0.3, -0.25)));
        vec3 col = vec3(0.02, 0.16, 0.10) + vec3(0.1, 0.9, 0.45) * (sweep * 0.8 + ring * 0.25 + cross * 0.2 + blip * 0.9);
        float edge = smoothstep(1.0, 0.92, r);
        gl_FragColor = vec4(col * edge, 1.0);
      }`,
  });
}
function screenMaterial(color) {
  return new THREE.MeshBasicMaterial({ color });
}
function chartTexture() {
  return makeCanvas(128, 96, (g, w, h) => {
    g.fillStyle = '#efe6c8'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#7a9a8a'; g.lineWidth = 2; g.beginPath();
    g.moveTo(0, 60); g.bezierCurveTo(30, 40, 50, 70, 80, 50); g.bezierCurveTo(100, 35, 115, 45, 128, 30); g.stroke();
    g.strokeStyle = 'rgba(120,140,160,0.6)'; g.lineWidth = 1;
    for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(90, 62, 8 + i * 9, 0, 7); g.stroke(); }
    g.strokeStyle = '#c04a3a'; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(15, 80); g.lineTo(60, 55); g.lineTo(105, 40); g.stroke();
    g.setLineDash([]);
    g.fillStyle = '#5a5248'; g.font = '10px "Microsoft YaHei"';
    g.fillText('潮汐 04:12 / 16:38', 8, 14);
  });
}
function tideTexture() {
  return makeCanvas(64, 96, (g, w, h) => {
    g.fillStyle = '#f4efe0'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#4a4640'; g.font = 'bold 11px "Microsoft YaHei"'; g.textAlign = 'center';
    g.fillText('潮汐表', w / 2, 14);
    g.font = '9px "Microsoft YaHei"';
    for (let i = 0; i < 6; i++) g.fillText(['04:12 满', '10:05 干', '16:38 满', '22:51 干', '—', '—'][i], w / 2, 30 + i * 11);
  });
}
function photoTexture(seed) {
  return makeCanvas(64, 48, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#bfe0ea'); grd.addColorStop(0.6, '#d8ecdf'); grd.addColorStop(1, '#5fa8a8');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f4f4ee'; g.beginPath(); g.moveTo(w * 0.3, h * 0.42); g.lineTo(w * 0.42, h * 0.28); g.lineTo(w * 0.54, h * 0.42); g.fill();
    g.fillStyle = '#3a4a52'; g.fillRect(w * 0.28, h * 0.42, w * 0.28, h * 0.06);
    if (seed > 0.5) { g.fillStyle = '#fff'; g.beginPath(); g.arc(w * 0.75, h * 0.2, 2.4, 0, 7); g.fill(); }
    g.strokeStyle = '#e8e2d0'; g.lineWidth = 3; g.strokeRect(0, 0, w, h);
  });
}
function amuletTexture() {
  return makeCanvas(48, 64, (g, w, h) => {
    g.strokeStyle = '#c03a30'; g.lineWidth = 2; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, 12); g.stroke();
    g.fillStyle = '#f6f2e4'; g.fillRect(6, 12, w - 12, h - 18);
    g.strokeStyle = '#c03a30'; g.strokeRect(6, 12, w - 12, h - 18);
    g.fillStyle = '#c03a30'; g.font = 'bold 16px "Microsoft YaHei"'; g.textAlign = 'center';
    g.fillText('守', w / 2, 34); g.font = '9px "Microsoft YaHei"'; g.fillText('平安', w / 2, 50);
  });
}
function rustTexture() {
  return makeCanvas(64, 64, (g, w, h) => {
    const rng = mulberry32(8);
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 14; i++) {
      const x = rng() * w, y = rng() * h, r = 3 + rng() * 9;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(138,90,58,0.9)');
      grd.addColorStop(1, 'rgba(138,90,58,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
  });
}

// 缆绳（二次贝塞尔，随时间松弛摆动）
function makeRope(mat) {
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 1), new THREE.Vector3(2, 0, 2));
  const geo = new THREE.TubeGeometry(curve, 20, 0.07, 5, false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, curve };
}
function updateRope(rope, a, b, sag) {
  rope.curve.v0.copy(a); rope.curve.v2.copy(b);
  rope.curve.v1.set((a.x + b.x) / 2, Math.min(a.y, b.y) - sag, (a.z + b.z) / 2);
  rope.mesh.geometry.dispose();
  rope.mesh.geometry = new THREE.TubeGeometry(rope.curve, 20, 0.07, 5, false);
}

// ---------- 驾驶舱内部 ----------
function buildCockpit(parent, opts = {}) {
  const cp = new THREE.Group();
  const floorMat = toonMat(0x9aa4a2);
  cp.add(box(opts.w, 0.12, opts.d, floorMat, 0, 0.06, 0));
  // 驾驶台
  const console = box(0.5, 1.0, opts.d * 0.7, toonMat(0xd8dcda), -opts.w / 2 + 0.45, 0.62, 0);
  console.castShadow = true;
  cp.add(console);
  // 船舵
  const wheel = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.045, 6, 16), toonMat(0x6b4f36));
  wheel.add(rim);
  for (let i = 0; i < 3; i++) {
    const sp = cyl(0.03, 0.03, 0.62, toonMat(0x6b4f36), 0, 0, 0);
    sp.rotation.z = (i / 3) * Math.PI;
    wheel.add(sp);
  }
  wheel.position.set(-opts.w / 2 + 0.5, 1.25, 0);
  wheel.rotation.y = Math.PI / 2;
  cp.add(wheel);
  cp.userData.wheel = wheel;
  // 雷达屏（发光 + 扫描）
  cp.userData.radarMat = radarMaterial();
  const radar = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), cp.userData.radarMat);
  radar.position.set(-opts.w / 2 + 0.78, 1.35, -opts.d * 0.18);
  radar.rotation.y = Math.PI / 2; radar.rotation.z = -0.15;
  cp.add(radar);
  // 鱼探仪
  const finder = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), screenMaterial(0x9fe8ff));
  finder.position.set(-opts.w / 2 + 0.78, 1.32, opts.d * 0.16);
  finder.rotation.y = Math.PI / 2; finder.rotation.z = -0.1;
  cp.add(finder);
  // 海图（夹在板上）
  const chartBoard = box(0.06, 0.7, 0.9, toonMat(0x8a6f4d), -opts.w / 2 + 0.72, 0.95, 0);
  cp.add(chartBoard);
  const chart = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.58), new THREE.MeshBasicMaterial({ map: chartTexture() }));
  chart.position.set(-opts.w / 2 + 0.76, 0.98, 0);
  chart.rotation.y = Math.PI / 2;
  cp.add(chart);
  // 潮汐表
  const tide = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.5), new THREE.MeshBasicMaterial({ map: tideTexture() }));
  tide.position.set(opts.w / 2 - 0.06, 1.15, -opts.d * 0.28);
  tide.rotation.y = -Math.PI / 2;
  cp.add(tide);
  // 保温壶 + 搪瓷杯
  const thermos = new THREE.Group();
  thermos.add(cyl(0.09, 0.11, 0.42, toonMat(0xc8ccd0), 0, 0.21, 0, 10));
  thermos.add(cyl(0.05, 0.05, 0.08, toonMat(0x8a4a3a), 0, 0.45, 0, 8));
  thermos.position.set(opts.w * 0.18, 0.5, opts.d * 0.3);
  cp.add(thermos);
  const mug = new THREE.Group();
  mug.add(cyl(0.07, 0.06, 0.12, toonMat(0xe8e4da), 0, 0.06, 0, 10));
  const mugHandle = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.015, 5, 10), toonMat(0x3a6a9a));
  mugHandle.rotation.y = Math.PI / 2;
  mugHandle.position.set(0.08, 0.07, 0);
  mug.add(mugHandle);
  mug.position.set(opts.w * 0.18 + 0.25, 0.44, opts.d * 0.3);
  cp.add(mug);
  // 挂钩上的黄色雨衣
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 5, 8, Math.PI), toonMat(0x555a5e));
  hook.position.set(opts.w / 2 - 0.1, 1.7, opts.d * 0.32);
  hook.rotation.y = -Math.PI / 2;
  cp.add(hook);
  const coat = new THREE.Group();
  const cMat = toonMat(0xf2c832);
  coat.add(cyl(0.09, 0.09, 0.25, cMat, 0, 0.28, 0, 8));
  const coatBody = cyl(0.1, 0.3, 0.75, cMat, 0, -0.12, 0, 8);
  coat.add(coatBody);
  coat.position.set(opts.w / 2 - 0.14, 1.45, opts.d * 0.32);
  coat.rotation.z = 0.08;
  cp.add(coat);
  // 窗边护身符 + 渔获照片
  const amulet = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.3), new THREE.MeshBasicMaterial({ map: amuletTexture(), side: THREE.DoubleSide }));
  amulet.position.set(-opts.w / 2 + 0.35, 1.5, opts.d * 0.42);
  amulet.rotation.y = Math.PI / 2 + 0.1;
  cp.add(amulet);
  for (let i = 0; i < 2; i++) {
    const ph = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.2), new THREE.MeshBasicMaterial({ map: photoTexture(i + 0.3) }));
    ph.position.set(-opts.w / 2 + 0.35, 1.35 - i * 0.3, -opts.d * 0.42);
    ph.rotation.y = Math.PI / 2 - 0.08;
    cp.add(ph);
  }
  // 舱内暖光
  const cpLight = new THREE.PointLight(0xffe8c0, 4, 7, 1.6);
  cpLight.position.set(0, 1.9, 0);
  cp.add(cpLight);
  // 舱顶棚水面粼光
  if (opts.caustics !== false) {
    const ca = makeCaustics(opts.d - 0.3, opts.w - 0.3, 0xbfeef0, 0.35);
    ca.rotation.x = Math.PI / 2;
    ca.position.set(0, 1.92, 0);
    cp.add(ca);
    cp.userData.caustics = ca;
  }
  parent.add(cp);
  return cp;
}

// ---------- 造一艘船 ----------
function buildBoat(ctx, { z, len = 11, beam = 3.6, depth = 1.5, cabin = false, name }) {
  const boat = new THREE.Group();
  const { geo } = hullGeometry(len, beam, depth);
  const hullMat = new THREE.MeshToonMaterial({ vertexColors: true });
  hullMat.gradientMap = toonMat(0xffffff).gradientMap;
  const hull = new THREE.Mesh(geo, hullMat);
  hull.castShadow = true; hull.receiveShadow = true;
  boat.add(hull);
  addOutline(hull, 0.06);
  const deck = new THREE.Mesh(deckGeometry(len, beam), toonMat(0xd9c9a8));
  deck.castShadow = deck.receiveShadow = true;
  boat.add(deck);
  // 舷墙沿（深色压条）
  const rimMat = toonMat(0x3a5a62);
  for (const side of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const s = i / 16;
      const hb = (s < 0.55 ? beam / 2 * (0.8 + 0.2 * Math.sin((s / 0.55) * Math.PI / 2)) : beam / 2 * Math.pow(Math.cos(((s - 0.55) / 0.45) * Math.PI / 2), 0.72));
      const dy = 1.0 + 0.5 * Math.pow(Math.max(0, (s - 0.78) / 0.22), 1.6) + 0.22 * Math.pow(Math.max(0, (0.18 - s) / 0.18), 2);
      pts.push(new THREE.Vector3(side * hb * 0.99, dy + 0.02, (s - 0.5) * len));
    }
    const rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.07, 5), rimMat);
    boat.add(rim);
  }
  // 船身编号
  if (name) {
    const numTex = makeCanvas(96, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#3a4a52'; g.font = 'bold 44px "Microsoft YaHei"'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(name, w / 2, h / 2);
    });
    const num = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.75), new THREE.MeshBasicMaterial({ map: numTex, transparent: true, depthWrite: false }));
    num.position.set(beam / 2 + 0.06, 1.25, len * 0.18);
    num.rotation.y = Math.PI / 2;
    boat.add(num);
    const num2 = num.clone(); num2.rotation.y = -Math.PI / 2; num2.position.x = -beam / 2 - 0.06;
    boat.add(num2);
  }
  // 船艏系缆羊角
  const cleatMat = toonMat(0x3a4448);
  for (const dx of [-beam * 0.32, beam * 0.32]) {
    const cl = box(0.36, 0.1, 0.16, cleatMat, dx, 1.08, len * 0.32);
    cl.castShadow = true;
    boat.add(cl);
  }
  // 锈迹
  const rustTex = rustTexture();
  for (let i = 0; i < 3; i++) {
    const rp = new THREE.Mesh(new THREE.PlaneGeometry(0.8 + Math.random() * 0.8, 0.5), new THREE.MeshBasicMaterial({ map: rustTex, transparent: true, depthWrite: false }));
    rp.position.set((Math.random() - 0.5) * beam * 0.7, 0.55 + Math.random() * 0.4, (Math.random() - 0.5) * len * 0.7);
    rp.rotation.y = Math.random() > 0.5 ? Math.PI / 2 : -Math.PI / 2;
    boat.add(rp);
  }
  // 桅杆 / 天线 / 雷达罩 / 遮阳架
  const mast = cyl(0.05, 0.07, 3.4, toonMat(0xd8d4c8), 0, 2.6, len * 0.18);
  mast.castShadow = true;
  boat.add(mast);
  const ant = cyl(0.015, 0.015, 2.2, toonMat(0x555a5e), 0, 3.2, -len * 0.1);
  boat.add(ant);
  const radarDome = sph(0.32, toonMat(0xf2f4f2), 0, 3.6, len * 0.18, 12, 8);
  boat.add(radarDome);
  for (const dz of [-len * 0.28, len * 0.3]) {
    for (const dx of [-beam * 0.42, beam * 0.42]) {
      const post = cyl(0.04, 0.04, 1.9, toonMat(0xb9beba), dx, 1.9, dz);
      boat.add(post);
    }
  }
  const canopy = box(beam * 0.84, 0.07, len * 0.3, toonMat(0xe8e2d0), 0, 2.85, 0);
  canopy.castShadow = true;
  boat.add(canopy);
  // 救生圈（橙白）
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.11, 8, 18), toonMat(0xff8c42));
  ring.position.set(beam / 2 * 0.75, 1.6, -len * 0.18);
  boat.add(ring);
  for (let i = 0; i < 4; i++) {
    const seg = box(0.24, 0.1, 0.06, toonMat(0xf6f6f2), 0, 0, 0);
    const a = (i / 4) * Math.PI * 2 + 0.4;
    seg.position.set(Math.cos(a) * 0.42, 1.6 + Math.sin(a) * 0.42, -len * 0.18);
    seg.rotation.z = -a;
    boat.add(seg);
  }
  // 旧轮胎护舷
  const tire = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.2, 7, 14), toonMat(0x2c2c2a));
  tire.position.set(beam / 2 + 0.15, 0.6, len * 0.05);
  tire.rotation.y = Math.PI / 2;
  boat.add(tire);
  const tire2 = tire.clone(); tire2.position.z = -len * 0.22; boat.add(tire2);

  // 驾驶舱
  if (cabin) {
    const cw = 2.6, cd = 4.6, ch = 2.1;
    const cz = -len * 0.08;
    const y0 = 0.9, y1 = y0 + ch;          // 舱壁 0.9 .. 3.0
    const sill = 1.35, head = 2.25;        // 窗洞
    const dw = 1.3, dh = 1.9;              // 门洞
    const cabMat = toonMat(0xf2f5f3);
    const walls = [
      box(cw, sill - y0, 0.12, cabMat, 0, (y0 + sill) / 2, cz + cd / 2),                    // 前墙窗下
      box(cw, y1 - head, 0.12, cabMat, 0, (head + y1) / 2, cz + cd / 2),                    // 前墙窗上
      box(0.12, ch, cd, cabMat, -cw / 2, (y0 + y1) / 2, cz),                                  // 左墙
      box(0.12, ch, cd, cabMat, cw / 2, (y0 + y1) / 2, cz),                                   // 右墙
      box((cw - dw) / 2, ch, 0.12, cabMat, -(dw / 2 + (cw - dw) / 4), (y0 + y1) / 2, cz - cd / 2), // 后墙左
      box((cw - dw) / 2, ch, 0.12, cabMat, (dw / 2 + (cw - dw) / 4), (y0 + y1) / 2, cz - cd / 2),  // 后墙右
      box(dw, y1 - (y0 + dh), 0.12, cabMat, 0, (y0 + dh + y1) / 2, cz - cd / 2),             // 门楣
    ];
    for (const w of walls) { w.castShadow = true; boat.add(w); }
    const cabRoof = box(cw + 0.5, 0.16, cd + 0.5, toonMat(0xdfe4e2), 0, y1 + 0.08, cz);
    cabRoof.castShadow = true;
    boat.add(cabRoof);
    addOutline(cabRoof, 0.05);
    // 玻璃：前窗 + 侧窗
    const glassMat = new THREE.MeshPhongMaterial({ color: 0xbfe4ea, transparent: true, opacity: 0.28, shininess: 130, specular: 0xffffff, depthWrite: false });
    const frontGlass = box(cw - 0.3, head - sill, 0.05, glassMat, 0, (sill + head) / 2, cz + cd / 2 + 0.07);
    frontGlass.renderOrder = 6;
    boat.add(frontGlass);
    const sideGlassL = box(0.05, head - sill, cd - 0.7, glassMat, -cw / 2 - 0.06, (sill + head) / 2, cz);
    const sideGlassR = box(0.05, head - sill, cd - 0.7, glassMat, cw / 2 + 0.06, (sill + head) / 2, cz);
    sideGlassL.renderOrder = 6; sideGlassR.renderOrder = 6;
    boat.add(sideGlassL, sideGlassR);
    // 敞开的舱门
    const doorPanel = box(0.9, dh, 0.07, toonMat(0xe8ecea), cw / 2 + 0.55, y0 + dh / 2, cz - cd / 2 - 0.35);
    doorPanel.rotation.y = -1.1;
    boat.add(doorPanel);
    // 穿过舱玻璃的淡金色光柱
    const ray = makeGodRay(0.55, ch + 0.6, 0xffe9b0, 0.2);
    ray.position.set(0.2, y0 + ch / 2, cz + cd / 4);
    ray.rotation.x = -0.35; ray.rotation.z = 0.22;
    boat.add(ray);
    boat.userData.cabinRay = ray;
    // 内部
    const cockpit = buildCockpit(boat, { w: cw - 0.3, d: cd - 0.4 });
    cockpit.position.set(0, 1.02, -len * 0.08);
    boat.userData.cockpit = cockpit;
    // 舱顶粼光
    ctx.updaters.push((t) => {
      if (cockpit.userData.radarMat) cockpit.userData.radarMat.uniforms.uTime.value = t * 2.0;
      if (cockpit.userData.wheel) cockpit.userData.wheel.rotation.x = Math.sin(t * 0.8 + z) * 0.06;
      if (cockpit.userData.caustics) cockpit.userData.caustics.material.uniforms.uTime.value = t;
      if (boat.userData.cabinRay) {
        boat.userData.cabinRay.material.uniforms.uTime.value = t;
        boat.userData.cabinRay.material.uniforms.uOp.value = 0.14 + 0.07 * Math.sin(t * 0.4 + z);
      }
    });
  } else {
    // 开敞渔舱：鱼箱与渔获
    const crateMat = toonMat(0xe8ecea);
    for (let i = 0; i < 3; i++) {
      const c = box(1.4, 0.7, 1.0, crateMat, (i - 1) * 0.4, 1.25, len * 0.05 + (i - 1) * 1.2);
      c.castShadow = true;
      boat.add(c);
    }
  }

  boat.position.set(6, WATER_Y + 0.38, z);
  boat.rotation.y = 0; // 船艏朝 +z? 放样艏在 +z，船身沿 z 停泊
  ctx.scene.add(boat);
  boat.userData = { ...boat.userData, homeZ: z, ph: z * 0.7, len, beam };
  return boat;
}

// ---------- 出港船的路径（60s 周期内 t∈[44,57] 出港） ----------
function departurePath(u) { // u∈[0,1] → 位置
  // 从泊位出发，绕防波堤兜一圈回来
  const keys = [
    [6, 24], [14, 18], [26, 8], [40, -6], [52, -30], [56, -48], // 绕到堤外
    [70, -30], [78, 0], [70, 30], [48, 38], [24, 34], [10, 28], [6, 24],
  ];
  const n = keys.length - 1;
  const f = clamp(u, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const t = f - i;
  const a = keys[i], b = keys[i + 1];
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
}
export function departureU(t) {
  const p = ((t % 60) + 60) % 60;
  if (p < 44 || p > 57) return null;
  return (p - 44) / 13;
}

export function buildBoats(scene, ctx) {
  const rng = mulberry32(2024);
  ctx.boats = [];
  const b1 = buildBoat(ctx, { z: -38, len: 10, beam: 3.4, depth: 1.4, cabin: false, name: '3' });
  const b2 = buildBoat(ctx, { z: -22, len: 12, beam: 3.8, depth: 1.6, cabin: true, name: '7' });  // 主展示驾驶舱
  const b3 = buildBoat(ctx, { z: -6, len: 9.5, beam: 3.2, depth: 1.3, cabin: false, name: '12' });
  const b4 = buildBoat(ctx, { z: 10, len: 12.5, beam: 3.9, depth: 1.7, cabin: true, name: '5' });
  const b5 = buildBoat(ctx, { z: 24, len: 12, beam: 3.8, depth: 1.6, cabin: true, name: '9' });   // 出港船
  ctx.boats.push(b1, b2, b3, b4, b5);
  ctx.departingBoat = b5;

  // 缆绳：泊船柱 → 船
  const ropeMat = toonMat(0xc96a3a);
  ctx.ropes = [];
  const bollardZs = [-50, -38, -30, -22, -14, -6, 2, 10, 18, 26, 38, 50];
  ctx.bollardZs = bollardZs;
  for (const boat of ctx.boats) {
    const z = boat.userData.homeZ;
    for (const dz of [-2.2, 2.2]) {
      const r = makeRope(ropeMat);
      scene.add(r.mesh);
      ctx.ropes.push({ rope: r, boat, dz });
    }
  }

  // 浮标（带编号）
  ctx.buoys = [];
  const buoyCols = [0xe86a4a, 0xf2c832, 0x4a9ad8, 0xe86a4a, 0xf2c832];
  const numTex = (n) => makeCanvas(64, 64, (g, w, h) => {
    g.fillStyle = '#f0ede2'; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 2, 0, 7); g.fill();
    g.fillStyle = '#3a3f42'; g.font = 'bold 34px "Microsoft YaHei"'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(n, w / 2, h / 2 + 2);
  });
  const buoySpots = [[16, -34, '1'], [20, -18, '2'], [18, 0, '3'], [21, 16, '4'], [14, 36, '5']];
  for (const [x, z, n] of buoySpots) {
    const b = new THREE.Group();
    const body = sph(0.55, toonMat(buoyCols[ctx.buoys.length % 5]), 0, 0.1, 0, 10, 8);
    b.add(body);
    const num = new THREE.Mesh(new THREE.CircleGeometry(0.34, 16), new THREE.MeshBasicMaterial({ map: numTex(n) }));
    num.position.set(0, 0.1, 0.56);
    b.add(num);
    b.position.set(x, WATER_Y + 0.05, z);
    scene.add(b);
    ctx.buoys.push({ mesh: b, home: new THREE.Vector3(x, WATER_Y + 0.05, z), ph: rng() * 9 });
  }

  // 出港船尾迹（白色航迹带，按路径回溯采样）
  const wakeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false });
  const wakeGeo = new THREE.BufferGeometry();
  const wakePos = new Float32Array(2 * 30 * 3);
  wakeGeo.setAttribute('position', new THREE.BufferAttribute(wakePos, 3));
  const wakeIdx = [];
  for (let i = 0; i < 29; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    wakeIdx.push(a, b, c, b, d, c);
  }
  wakeGeo.setIndex(wakeIdx);
  const wake = new THREE.Mesh(wakeGeo, wakeMat);
  wake.position.y = WATER_Y + 0.05;
  wake.renderOrder = 7;
  wake.frustumCulled = false;
  scene.add(wake);
  ctx.wake = wake;

  // 动画
  ctx.updaters.push((t, camPos) => {
    const depU = departureU(t);
    for (const boat of ctx.boats) {
      const u = boat.userData;
      let x = 6, z = u.homeZ, ry = 0;
      if (boat === ctx.departingBoat && depU !== null) {
        const [px, pz] = departurePath(depU);
        const [qx, qz] = departurePath(Math.min(1, depU + 0.01));
        x = px; z = pz;
        ry = Math.atan2(qx - px, qz - pz);
      }
      let wakeBob = 0;
      if (depU !== null && boat !== ctx.departingBoat) {
        const [px, pz] = departurePath(depU);
        const d = Math.hypot(px - x, pz - z);
        wakeBob = Math.max(0, 1 - d / 16) * Math.sin(t * 7.0 + u.ph) * 0.03; // 航迹浪依次晃动泊位船只
      }
      boat.position.set(x, WATER_Y + 0.38 + Math.sin(t * 0.9 + u.ph) * 0.05 + wakeBob * 0.4, z);
      boat.rotation.y = ry;
      boat.rotation.z = Math.sin(t * 0.7 + u.ph) * 0.022 + wakeBob + (depU !== null && boat === ctx.departingBoat ? Math.sin(t * 2.2) * 0.02 : 0);
      boat.rotation.x = Math.sin(t * 0.55 + u.ph * 1.3) * 0.016 + wakeBob * 0.5;
    }
    // 缆绳（出港船的缆绳在出港时松开消失）
    for (const r of ctx.ropes) {
      const b = r.boat;
      const bz = b.userData.homeZ;
      const bz2 = b.position.z;
      const departing = b === ctx.departingBoat && departureU(t) !== null;
      r.rope.mesh.visible = !departing;
      if (departing) continue;
      // 找最近的系船柱
      let best = bollardZs[0], bd = 1e9;
      for (const zc of bollardZs) { const d = Math.abs(zc - (bz2 + r.dz)); if (d < bd) { bd = d; best = zc; } }
      const a = new THREE.Vector3(-0.9, 0.55, best);
      const bb = new THREE.Vector3(6 - 1.2, 1.0, bz2 + r.dz);
      const sag = 0.35 + 0.12 * Math.sin(t * 1.3 + r.dz * 3 + bz);
      updateRope(r.rope, a, bb, sag);
    }
    // 浮标随波 + 尾迹扰动
    for (const b of ctx.buoys) {
      const bob = Math.sin(t * 1.1 + b.ph) * 0.09;
      let extra = 0;
      if (depU !== null) {
        const [px, pz] = departurePath(depU);
        const d = Math.hypot(px - b.home.x, pz - b.home.z);
        extra = Math.max(0, 1 - d / 18) * Math.sin(t * 6) * 0.12;
      }
      b.mesh.position.set(b.home.x, b.home.y + bob + extra, b.home.z);
      b.mesh.rotation.z = Math.sin(t * 0.9 + b.ph) * 0.14 + extra;
      b.mesh.rotation.x = Math.cos(t * 0.8 + b.ph) * 0.1;
    }
    // 尾迹
    if (depU !== null && depU > 0.02) {
      const arr = wakeGeo.attributes.position.array;
      let p = 0;
      for (let i = 0; i < 30; i++) {
        const uu = Math.max(0, depU - i * 0.012);
        const [wx, wz] = departurePath(uu);
        const wdt = 0.6 + i * 0.16;
        const [nx, nz] = departurePath(Math.min(1, uu + 0.01));
        const dx = nx - wx, dz = nz - wz;
        const dl = Math.hypot(dx, dz) || 1;
        arr[p++] = wx - (dz / dl) * wdt; arr[p++] = 0; arr[p++] = wz + (dx / dl) * wdt;
        arr[p++] = wx + (dz / dl) * wdt; arr[p++] = 0; arr[p++] = wz - (dx / dl) * wdt;
      }
      wakeGeo.attributes.position.needsUpdate = true;
      wakeMat.opacity = 0.5 * clamp(depU * 8, 0, 1) * (1 - depU * 0.4);
      wake.visible = true;
    } else {
      wake.visible = false;
    }
  });

  return ctx.boats;
}
