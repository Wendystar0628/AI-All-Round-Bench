// 天空、光照、天气（太阳雨）、雨丝、彩虹、云影、光柱
import * as THREE from 'three';
import { makeCanvas, mulberry32, hash1, clamp, lerp, smoothstep } from './util.js';

export const SUN_DIR = new THREE.Vector3(0.55, 0.75, 0.35).normalize();

// ---------- 全局天气状态（纯函数，由 simTime 驱动） ----------
export function rainIntensity(t) {
  // 细雨~稍密缓慢起伏；36~43s 有一段雨疏（彩虹、猫出没）
  let r = 0.72 + 0.28 * Math.sin(t * 0.21 + 1.7) * Math.sin(t * 0.047 + 0.4);
  const p = ((t % 60) + 60) % 60;
  if (p > 35 && p < 44) r *= 0.42;                       // 雨疏窗口
  if (p > 57) r *= 0.55;                                  // 片尾短暂转弱
  return clamp(r, 0.25, 1);
}
export function gustStrength(t) {
  // 阵风窗口（每 60s 一轮，与 tour 对齐）
  const p = ((t % 60) + 60) % 60;
  const wins = [[7, 12.5], [29.5, 35], [51, 56.5]];
  for (const [a, b] of wins) {
    if (p >= a && p <= b) {
      const u = (p - a) / (b - a);
      return Math.sin(Math.PI * u); // 包络 0->1->0
    }
  }
  return 0;
}
export function gustBand(t) {
  // 阵风在水面形成的细碎波纹带：从海上（+x）向码头推进
  const p = ((t % 60) + 60) % 60;
  const wins = [[7, 12.5], [29.5, 35], [51, 56.5]];
  for (const [a, b] of wins) {
    if (p >= a && p <= b) {
      const u = (p - a) / (b - a);
      return { x: lerp(75, -25, u), w: 14, s: Math.sin(Math.PI * u) };
    }
  }
  return null;
}
export function windDir(t) { // 风向随阵风摆动
  const g = gustStrength(t);
  const base = Math.PI; // 从海上（+x）吹向码头
  return base + 0.25 * Math.sin(t * 0.7) * (0.3 + g);
}
export function cloudCover(t) { // 薄云遮日程度
  return clamp(0.35 + 0.3 * Math.sin(t * 0.11 + 2.0) + 0.2 * Math.sin(t * 0.043), 0.1, 0.85);
}
export function lighthouseFlash(t) {
  const p = ((t % 60) + 60) % 60;
  return (p > 50 && p < 52.2) ? smoothstep(clamp((p - 50) / 0.4, 0, 1)) * (1 - smoothstep(clamp((p - 51.6) / 0.6, 0, 1))) : 0;
}

// ---------- 天空穹 ----------
export function buildSky(scene) {
  const geo = new THREE.SphereGeometry(900, 32, 18);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uSun: { value: SUN_DIR },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform vec3 uSun; uniform float uTime;
      void main(){
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 zen = vec3(0.62, 0.80, 0.86);      // 浅青蓝
        vec3 hor = vec3(0.88, 0.96, 0.97);      // 地平线浅青白
        vec3 col = mix(hor, zen, pow(h, 0.55));
        float s = max(dot(normalize(vDir), normalize(uSun)), 0.0);
        col += vec3(1.0, 0.92, 0.72) * pow(s, 350.0) * 1.2;   // 日盘
        col += vec3(1.0, 0.90, 0.66) * pow(s, 18.0) * 0.22;    // 日晕
        // 薄云（两层滚动噪声带）
        float cl = sin(vDir.x*6.0 + uTime*0.008) * sin(vDir.z*5.0 - uTime*0.006) * sin(vDir.y*9.0 + uTime*0.004);
        float cloud = smoothstep(0.35, 0.9, cl) * smoothstep(0.02, 0.25, vDir.y);
        col = mix(col, vec3(0.97, 0.99, 1.0), cloud * 0.35);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.renderOrder = -10;
  scene.add(dome);
  return { dome, mat };
}

// ---------- 光照 ----------
export function buildLights(scene) {
  const hemi = new THREE.HemisphereLight(0xeaf7f8, 0x9fb8b2, 1.05);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2d4, 2.4);
  sun.position.copy(SUN_DIR).multiplyScalar(220);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -95; sc.right = 95; sc.top = 95; sc.bottom = -95; sc.near = 40; sc.far = 520;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.6;
  scene.add(sun); scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0xd8ecff, 0.55);
  fill.position.set(-120, 60, -80);
  scene.add(fill);
  scene.fog = new THREE.Fog(0xd9edee, 210, 620);
  return { hemi, sun, fill };
}

// ---------- 雨丝（LineSegments，金色微光短线） ----------
export function buildRain(scene) {
  const N = 1600;
  const pos = new Float32Array(N * 2 * 3);
  const seeds = new Float32Array(N * 4);
  const rng = mulberry32(7);
  for (let i = 0; i < N; i++) {
    seeds[i * 4] = rng(); seeds[i * 4 + 1] = rng(); seeds[i * 4 + 2] = rng(); seeds[i * 4 + 3] = 0.5 + rng() * 0.5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0xfff0c8, transparent: true, opacity: 0.5,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  scene.add(lines);

  const AREA = { x: 260, y: 90, z: 260 }; // 雨幕范围（覆盖底座与近海）
  function update(t) {
    const inten = rainIntensity(t);
    const wind = windDir(t);
    const g = gustStrength(t);
    const slantX = Math.cos(wind) * (2.2 + g * 7.5);
    const slantZ = Math.sin(wind) * (2.2 + g * 7.5);
    const fall = 26 + g * 10;
    mat.opacity = 0.16 + 0.4 * inten;
    let p = 0;
    for (let i = 0; i < N; i++) {
      const s0 = seeds[i * 4], s1 = seeds[i * 4 + 1], s2 = seeds[i * 4 + 2], sp = seeds[i * 4 + 3];
      // 每滴在循环空间内下落
      let y = AREA.y - ((t * fall * sp + s1 * AREA.y) % AREA.y);
      let x = s0 * AREA.x - AREA.x / 2 + slantX * (AREA.y - y) / fall * 0.12 + Math.sin(t * 2 + i) * 0.3;
      let z = s2 * AREA.z - AREA.z / 2 + slantZ * (AREA.y - y) / fall * 0.12;
      x = ((x + AREA.x / 2) % AREA.x + AREA.x) % AREA.x - AREA.x / 2;
      z = ((z + AREA.z / 2) % AREA.z + AREA.z) % AREA.z - AREA.z / 2;
      const len = 0.7 + sp * 0.9;
      pos[p++] = x; pos[p++] = y; pos[p++] = z;
      pos[p++] = x - slantX * len / fall; pos[p++] = y + len; pos[p++] = z - slantZ * len / fall;
    }
    geo.attributes.position.needsUpdate = true;
  }
  return { lines, update, mat };
}

// ---------- 彩虹（极淡） ----------
export function buildRainbow(scene) {
  const geo = new THREE.TorusGeometry(320, 7, 8, 60, Math.PI);
  const tex = makeCanvas(256, 128, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    const cols = ['rgba(255,120,120,.55)', 'rgba(255,200,110,.5)', 'rgba(255,245,160,.45)', 'rgba(140,230,170,.42)', 'rgba(140,190,255,.4)', 'rgba(190,160,255,.38)'];
    cols.forEach((c, i) => grd.addColorStop(i / (cols.length - 1), c));
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, fog: false });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(-260, -50, -240);
  m.rotation.y = Math.PI * 1.15;
  scene.add(m);
  function update(t) {
    const p = ((t % 60) + 60) % 60;
    let a = 0;
    if (p > 35 && p < 44) { const u = (p - 35) / 9; a = Math.sin(Math.PI * clamp(u, 0, 1)) * 0.5; }
    if (p > 57) { const u = (p - 57) / 3; a = Math.max(a, Math.sin(Math.PI * clamp(u, 0, 1)) * 0.3); }
    mat.opacity = a;
  }
  return { mesh: m, update };
}

// ---------- 云影（掠过底座的淡影） ----------
export function buildCloudShadow(scene) {
  const tex = makeCanvas(256, 256, (g, w, h) => {
    const rng = mulberry32(31);
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const x = rng() * w, y = rng() * h, r = 30 + rng() * 60;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(70,100,110,0.16)');
      grd.addColorStop(1, 'rgba(70,100,110,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.8 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.06;
  m.renderOrder = 2;
  scene.add(m);
  function update(t) {
    m.position.x = Math.sin(t * 0.016 + 1.0) * 160;
    m.position.z = Math.cos(t * 0.011) * 120 - 20;
    tex.offset.set(t * 0.004, t * 0.0027);
  }
  return { mesh: m, update };
}

// ---------- 云隙阳光（大气光束，远景可见） ----------
export function buildSunRays(scene) {
  const tex = makeCanvas(64, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, 'rgba(255,238,190,0.55)');
    grd.addColorStop(0.7, 'rgba(255,238,190,0.12)');
    grd.addColorStop(1, 'rgba(255,238,190,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    // 羽化左右边缘
    const side = g.createLinearGradient(0, 0, w, 0);
    side.addColorStop(0, 'rgba(0,0,0,1)'); side.addColorStop(0.25, 'rgba(0,0,0,0)');
    side.addColorStop(0.75, 'rgba(0,0,0,0)'); side.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = side; g.fillRect(0, 0, w, h);
  });
  const group = new THREE.Group();
  const rays = [];
  const defs = [[26, 240, -60, 30], [40, 320, 10, -40], [18, 200, 80, 40], [30, 260, -10, 90]];
  for (const [w, h, ox, oz] of defs) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    // 长轴对齐太阳方向
    const dir = SUN_DIR.clone();
    m.position.set(dir.x * 160 + ox, dir.y * 160, dir.z * 160 + oz);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().negate());
    m.rotateY(0.5 + ox * 0.01);
    m.renderOrder = -5;
    group.add(m);
    rays.push(m);
  }
  scene.add(group);
  function update(t) {
    const c = cloudCover(t);
    for (let i = 0; i < rays.length; i++) {
      rays[i].material.opacity = (0.22 + 0.14 * Math.sin(t * 0.23 + i * 2.1)) * (1 - 0.55 * c);
    }
  }
  return { group, update };
}

// ---------- 淡金色光柱（god ray 柱体） ----------
export function makeGodRay(radius, height, color = 0xffe9b0, opacity = 0.16) {
  const geo = new THREE.CylinderGeometry(radius * 0.55, radius, height, 12, 1, true);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uOp: { value: opacity }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform float uOp; uniform float uTime; varying vec2 vUv;
      void main(){
        float a = uOp * (1.0 - vUv.y) * (0.75 + 0.25 * sin(vUv.y*40.0 - uTime*1.3));
        a *= smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
        gl_FragColor = vec4(1.0, 0.90, 0.62, a);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 5;
  return m;
}

// ---------- 水面粼粼反光（天花板/舱顶摇曳光斑） ----------
export function makeCaustics(w = 6, h = 6, color = 0xbfeef0, opacity = 0.5) {
  const geo = new THREE.PlaneGeometry(w, h, 1, 1);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uOp: { value: opacity } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform float uTime; uniform float uOp; varying vec2 vUv;
      float caustic(vec2 p, float t){
        vec2 q = p*3.0;
        float v = sin(q.x + t) + sin(q.y*1.3 - t*1.2) + sin((q.x+q.y)*0.7 + t*0.7);
        v = sin(v*1.8 + t);
        return pow(max(v*0.5+0.5, 0.0), 6.0);
      }
      void main(){
        float c = caustic(vUv, uTime) + caustic(vUv*1.7 + 0.37, uTime*1.4);
        gl_FragColor = vec4(0.75, 0.95, 0.96, c * uOp);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 4;
  return m;
}
