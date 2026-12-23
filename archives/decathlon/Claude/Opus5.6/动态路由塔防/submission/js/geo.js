// 程序化建模工具：所有模型共用一套带顶点材质属性的标准材质，便于合批与实例化。
import * as THREE from 'three';

export const col = c => new THREE.Color(c);
const V3 = THREE.Vector3;

// 倒角方盒：24 顶点，倒角处法线平滑过渡，边缘会吃到高光
export function chamferBox(w, h, d, b = 0.02) {
  const H = [w / 2, h / 2, d / 2]; b = Math.min(b, H[0] * 0.9, H[1] * 0.9, H[2] * 0.9);
  const pos = [], nor = [], idx = [], id = {};
  for (let a = 0; a < 3; a++) for (let s = 0; s < 8; s++) {
    const sg = [s & 1 ? 1 : -1, s & 2 ? 1 : -1, s & 4 ? 1 : -1], p = sg.map((q, k) => q * (k === a ? H[k] : H[k] - b)), n = [0, 0, 0]; n[a] = sg[a];
    id[a + '_' + s] = pos.length / 3; pos.push(...p); nor.push(...n);
  }
  const P = i => new V3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const tri = (i, j, k) => { const A = P(i), B = P(j), C = P(k), n = B.clone().sub(A).cross(C.clone().sub(A)), c = A.clone().add(B).add(C); if (n.dot(c) < 0) idx.push(i, k, j); else idx.push(i, j, k); };
  for (let a = 0; a < 3; a++) {
    const u = (a + 1) % 3, v = (a + 2) % 3;
    for (const s of [0, 1]) { const q = (x, y) => id[a + '_' + ((s << a) | (x << u) | (y << v))]; tri(q(0, 0), q(1, 0), q(1, 1)); tri(q(0, 0), q(1, 1), q(0, 1)); }
    // 与下一轴之间的四条棱
    for (const s of [0, 1]) for (const r of [0, 1]) { const base = (s << a) | (r << u), A = id[a + '_' + base], B = id[a + '_' + (base | (1 << v))], C = id[u + '_' + (base | (1 << v))], D = id[u + '_' + base]; tri(A, B, C); tri(A, C, D); }
  }
  for (let s = 0; s < 8; s++) tri(id['0_' + s], id['1_' + s], id['2_' + s]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
// 旋转体：profile [[r,y]...] 自下而上或自外而内均可，每段独立法线；flat 时为棱柱
export function lathe(profile, seg = 24, { flat = false, phase = 0, arc = Math.PI * 2 } = {}) {
  const pos = [], nor = [], idx = []; let k = 0;
  for (let i = 0; i < profile.length - 1; i++) {
    const [r0, y0] = profile[i], [r1, y1] = profile[i + 1], dy = y1 - y0, dr = r1 - r0, L = Math.hypot(dy, dr) || 1, nr = dy / L, ny = -dr / L;
    for (let j = 0; j < seg; j++) {
      const a0 = phase + arc * j / seg, a1 = phase + arc * (j + 1) / seg, am = (a0 + a1) / 2;
      const n0 = flat ? am : a0, n1 = flat ? am : a1;
      pos.push(Math.sin(a0) * r0, y0, Math.cos(a0) * r0, Math.sin(a1) * r0, y0, Math.cos(a1) * r0, Math.sin(a1) * r1, y1, Math.cos(a1) * r1, Math.sin(a0) * r1, y1, Math.cos(a0) * r1);
      nor.push(Math.sin(n0) * nr, ny, Math.cos(n0) * nr, Math.sin(n1) * nr, ny, Math.cos(n1) * nr, Math.sin(n1) * nr, ny, Math.cos(n1) * nr, Math.sin(n0) * nr, ny, Math.cos(n0) * nr);
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3); k += 4;
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}
export function drum(rt, rb, h, seg = 24, bev = 0.02, opt) { bev = Math.min(bev, h * 0.45, Math.max(rt, rb) * 0.45); return lathe([[0, -h / 2], [Math.max(0, rb - bev), -h / 2], [rb, -h / 2 + bev], [rt, h / 2 - bev], [Math.max(0, rt - bev), h / 2], [0, h / 2]], seg, opt); }
export function ringGeo(ro, ri, h, seg = 32, bev = 0.012, opt) { return lathe([[ri, -h / 2 + bev], [ri + bev, -h / 2], [ro - bev, -h / 2], [ro, -h / 2 + bev], [ro, h / 2 - bev], [ro - bev, h / 2], [ri + bev, h / 2], [ri, h / 2 - bev], [ri, -h / 2 + bev]], seg, opt); }
export function tube(points, r = 0.03, seg = 24, rs = 7, closed = false) { return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new V3(...p)), closed, 'catmullrom', 0.4), seg, r, rs, closed); }
export function plate(pts, h, bev = 0.012) { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))); const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, h - bev * 2), bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: 1, steps: 1, curveSegments: 6 }); g.translate(0, 0, -h / 2 + bev); return g; }

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V3(), _s = new V3(), _n = new THREE.Matrix3(), _v = new V3();
export class Builder {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.i = []; this.cur = { c: col('#888'), m: 0.2, r: 0.6, e: 0, b: 0 }; this.stack = [new THREE.Matrix4()]; }
  // 材质：颜色、金属度、粗糙度、自发光、闪烁（>0 闪灯相位，<0 呼吸相位）
  mat(c, m = 0.2, r = 0.55, e = 0, b = 0) { this.cur = { c: typeof c === 'string' ? col(c) : c, m, r, e, b }; return this; }
  push(x = 0, y = 0, z = 0, ry = 0, s = 1, rx = 0, rz = 0) { const t = new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new V3(s, s, s)); this.stack.push(this.stack[this.stack.length - 1].clone().multiply(t)); return this; }
  pop() { this.stack.pop(); return this; }
  add(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy, sz) {
    if (sy === undefined) { sy = sx; sz = sx; }
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)).premultiply(this.stack[this.stack.length - 1]); _n.getNormalMatrix(_m);
    const P = g.attributes.position, N = g.attributes.normal, base = this.p.length / 3, k = this.cur, jit = 0.985 + ((base * 7919) % 97) / 97 * 0.03;
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(_m); this.p.push(_v.x, _v.y, _v.z); _v.fromBufferAttribute(N, i).applyMatrix3(_n).normalize(); this.n.push(_v.x, _v.y, _v.z);
      this.c.push(k.c.r * jit, k.c.g * jit, k.c.b * jit); this.m.push(k.m, k.r, k.e, k.b);
    }
    const flip = _m.determinant() < 0, I = g.index;
    if (I) for (let i = 0; i < I.count; i += 3) { const a = I.getX(i), b = I.getX(i + 1), c = I.getX(i + 2); flip ? this.i.push(base + a, base + c, base + b) : this.i.push(base + a, base + b, base + c); }
    else for (let i = 0; i < P.count; i += 3) flip ? this.i.push(base + i, base + i + 2, base + i + 1) : this.i.push(base + i, base + i + 1, base + i + 2);
    return this;
  }
  box(w, h, d, x = 0, y = 0, z = 0, b = 0.02, rx = 0, ry = 0, rz = 0) { return this.add(chamferBox(w, h, d, b), x, y, z, rx, ry, rz); }
  cyl(rt, rb, h, x = 0, y = 0, z = 0, seg = 20, rx = 0, ry = 0, rz = 0, bev = 0.015, opt) { return this.add(drum(rt, rb, h, seg, bev, opt), x, y, z, rx, ry, rz); }
  hex(r, h, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, bev = 0.02, n = 6) { return this.add(drum(r, r, h, n, bev, { flat: true }), x, y, z, rx, ry, rz); }
  ring(ro, ri, h, x = 0, y = 0, z = 0, seg = 32, rx = 0, ry = 0, rz = 0) { return this.add(ringGeo(ro, ri, h, seg), x, y, z, rx, ry, rz); }
  sph(r, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, d = 16) { return this.add(new THREE.SphereGeometry(r, d, Math.max(6, d * 0.7 | 0)), x, y, z, 0, 0, 0, sx, sy, sz); }
  ico(r, x = 0, y = 0, z = 0, det = 0, sx = 1, sy = 1, sz = 1, ry = 0) { return this.add(new THREE.IcosahedronGeometry(r, det), x, y, z, 0, ry, 0, sx, sy, sz); }
  tor(R, r, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, arc = Math.PI * 2, s1 = 8, s2 = 28) { return this.add(new THREE.TorusGeometry(R, r, s1, s2, arc), x, y, z, rx, ry, rz); }
  tube(pts, r, seg, rs, closed) { return this.add(tube(pts, r, seg, rs, closed)); }
  plate(pts, h, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, bev = 0.012) { return this.add(plate(pts, h, bev), x, y, z, rx, ry, rz); }
  cone(r, h, x = 0, y = 0, z = 0, seg = 12, rx = 0, ry = 0, rz = 0) { return this.add(lathe([[0, 0], [r, 0], [0, h]], seg, { flat: seg < 8 }), x, y, z, rx, ry, rz); }
  bolt(x, y, z, r = 0.016, h = 0.012) { return this.hex(r, h, x, y, z, 0, 0, 0, 0.004); }
  // 底部渐暗，近似接触阴影
  ao(y0, y1, k = 0.5) { for (let i = 0; i < this.p.length / 3; i++) { const t = Math.min(1, Math.max(0, (this.p[i * 3 + 1] - y0) / (y1 - y0))), f = k + (1 - k) * t; if (this.m[i * 4 + 2] > 0.01) continue; this.c[i * 3] *= f; this.c[i * 3 + 1] *= f; this.c[i * 3 + 2] *= f; } return this; }
  get empty() { return !this.p.length; }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.m, 4)); g.setIndex(this.i); g.computeBoundingSphere(); return g;
  }
}

// 表面细节贴图：R 高度（面板缝、划痕、铆钉） G 粗糙度起伏 B 明度起伏
let _detail = null;
export function detailTexture() {
  if (_detail) return _detail; const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  let seed = 7; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const hC = document.createElement('canvas'); hC.width = hC.height = S; const hx = hC.getContext('2d'); hx.fillStyle = '#b0b0b0'; hx.fillRect(0, 0, S, S);
  const panels = []; const split = (X, Y, W, H, d) => { if (d > 5 || (d > 2 && R() < 0.25) || W < 90 || H < 90) { panels.push([X, Y, W, H]); return; } if (W * (0.6 + R() * 0.8) > H) { const k = Math.round(W * (0.3 + R() * 0.4) / 32) * 32 || 32; split(X, Y, k, H, d + 1); split(X + k, Y, W - k, H, d + 1); } else { const k = Math.round(H * (0.3 + R() * 0.4) / 32) * 32 || 32; split(X, Y, W, k, d + 1); split(X, Y + k, W, H - k, d + 1); } }; split(0, 0, S, S, 0);
  const rC = document.createElement('canvas'); rC.width = rC.height = S; const rx = rC.getContext('2d'); rx.fillStyle = '#808080'; rx.fillRect(0, 0, S, S);
  const bC = document.createElement('canvas'); bC.width = bC.height = S; const bx = bC.getContext('2d'); bx.fillStyle = '#c0c0c0'; bx.fillRect(0, 0, S, S);
  for (const [X, Y, W, H] of panels) {
    const v = 168 + R() * 26 | 0; hx.fillStyle = `rgb(${v},${v},${v})`; hx.fillRect(X, Y, W, H); hx.strokeStyle = '#303030'; hx.lineWidth = 3; hx.strokeRect(X + 0.5, Y + 0.5, W, H);
    const g = 104 + R() * 54 | 0; rx.fillStyle = `rgb(${g},${g},${g})`; rx.fillRect(X, Y, W, H); const b = 176 + R() * 46 | 0; bx.fillStyle = `rgb(${b},${b},${b})`; bx.fillRect(X, Y, W, H); bx.strokeStyle = 'rgba(50,50,50,.75)'; bx.lineWidth = 3; bx.strokeRect(X, Y, W, H);
    if (W > 80 && H > 80) { hx.fillStyle = '#e8e8e8'; for (const [a, d] of [[12, 12], [W - 12, 12], [12, H - 12], [W - 12, H - 12]]) { hx.beginPath(); hx.arc(X + a, Y + d, 4, 0, 7); hx.fill(); } }
    if (W > 120 && H > 100 && R() < 0.4) { hx.fillStyle = '#505050'; const n = 4 + R() * 4 | 0; for (let i = 0; i < n; i++) hx.fillRect(X + W * 0.25, Y + H * 0.3 + i * 11, W * 0.5, 5); }
  }
  for (let i = 0; i < 520; i++) { const X = R() * S, Y = R() * S, L = 12 + R() * 80, a = R() < 0.7 ? 0.2 : 1.4; rx.strokeStyle = `rgba(${R() < 0.5 ? '230,230,230' : '40,40,40'},${0.12 + R() * 0.2})`; rx.lineWidth = 0.6 + R() * 1.2; rx.beginPath(); rx.moveTo(X, Y); rx.lineTo(X + Math.cos(a) * L, Y + Math.sin(a) * L); rx.stroke(); }
  for (let i = 0; i < 240; i++) { const X = R() * S, Y = R() * S, r = 20 + R() * 70, g = bx.createRadialGradient(X, Y, 0, X, Y, r); g.addColorStop(0, `rgba(${R() < 0.6 ? '90,90,90' : '235,235,235'},.10)`); g.addColorStop(1, 'rgba(128,128,128,0)'); bx.fillStyle = g; bx.fillRect(X - r, Y - r, r * 2, r * 2); }
  const A = hx.getImageData(0, 0, S, S), B = rx.getImageData(0, 0, S, S), C = bx.getImageData(0, 0, S, S); for (let i = 0; i < A.data.length; i += 4) { A.data[i + 1] = B.data[i]; A.data[i + 2] = C.data[i]; } x.putImageData(A, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace; _detail = t; return t;
}

export const shared = { uTime: { value: 0 }, uDetail: { value: null } };
// instanced：带 iFx(受击闪白, 溶解, 覆盖层, 发光倍率) 与 iTint(覆盖层颜色 rgb, 隐身)
export function uberMaterial({ instanced = false, rim = '#000000', rimPow = 3, scale = 1.6, bump = 0.012, env = 1, side = THREE.FrontSide, dis = '#ff3b6b' } = {}) {
  shared.uDetail.value = detailTexture();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1, envMapIntensity: env, side });
  m.onBeforeCompile = s => {
    s.uniforms.uTime = shared.uTime; s.uniforms.uDetail = shared.uDetail; s.uniforms.uRim = { value: col(rim) }; s.uniforms.uRimP = { value: rimPow }; s.uniforms.uScale = { value: scale }; s.uniforms.uBump = { value: bump }; s.uniforms.uDis = { value: col(dis) };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aMat; varying vec4 vMat; varying vec3 vOP; varying vec3 vON; ${instanced ? 'attribute vec4 iFx; attribute vec4 iTint; varying vec4 vFx; varying vec4 vTint;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vMat=aMat; vOP=position; vON=normal; ${instanced ? 'vFx=iFx; vTint=iTint;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uTime,uRimP,uScale,uBump; uniform sampler2D uDetail; uniform vec3 uRim,uDis; varying vec4 vMat; varying vec3 vOP; varying vec3 vON; ${instanced ? 'varying vec4 vFx; varying vec4 vTint;' : ''}
      float h31(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 an=abs(vON); vec2 duv=(an.y>=an.x&&an.y>=an.z)?vOP.xz:(an.x>=an.z?vOP.zy:vOP.xy); vec4 dt=texture2D(uDetail,duv*uScale); diffuseColor.rgb*=.62+dt.b*.5;
      ${instanced ? `float disN=0.; if(vFx.y>0.001||vTint.a>0.001){ disN=vn(vOP*13.)*.65+vn(vOP*31.)*.35; if(vFx.y>0.001&&disN<vFx.y*1.08-.04) discard; if(vTint.a>0.001&&fract(disN*3.+uTime*.35)<vTint.a*.62) discard; }` : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vMat.y+(dt.g-.5)*.42,.05,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMat.x;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 dpx=dFdx(-vViewPosition),dpy=dFdy(-vViewPosition); float hx=dFdx(dt.r),hy=dFdy(dt.r); vec3 R1=cross(dpy,normal),R2=cross(normal,dpx); float det=dot(dpx,R1); vec3 gd=sign(det)*(hx*R1+hy*R2); normal=normalize(abs(det)*normal-uBump*gd); }`)
      .replace('#include <emissivemap_fragment>', `float bl=1.; if(vMat.w>0.) bl=step(.42,fract(uTime*(.35+fract(vMat.w*7.13)*.9)+vMat.w*13.7)); else if(vMat.w<0.) bl=.55+.45*sin(uTime*2.2+vMat.w*9.);
      totalEmissiveRadiance+=vColor.rgb*vMat.z*bl${instanced ? '*vFx.w' : ''};
      float fr=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),uRimP); totalEmissiveRadiance+=uRim*fr;
      ${instanced ? `if(vFx.z>0.001){ float cd=step(.5,fract(vOP.y*9.-uTime*1.6))*step(.35,h31(floor(vOP*vec3(16.,9.,16.)+floor(uTime*7.)))); diffuseColor.rgb=mix(diffuseColor.rgb,vTint.rgb*.12,vFx.z*.7); totalEmissiveRadiance=mix(totalEmissiveRadiance,vTint.rgb*(.12+cd*.95+fr*1.1),vFx.z*.82); }
      if(vFx.y>0.001) totalEmissiveRadiance+=uDis*3.2*smoothstep(vFx.y*1.08+.07,vFx.y*1.08-.04,disN); if(vTint.a>0.001) totalEmissiveRadiance+=vec3(.55,.1,.8)*vTint.a*fr;
      totalEmissiveRadiance+=vec3(1.,.93,.88)*vFx.x*.95;` : ''}`);
  };
  m.customProgramCacheKey = () => 'uber' + (instanced ? 1 : 0); return m;
}

// ---------- 骨架与实例化 ----------
const _white = new THREE.Vector4(0, 0, 0, 1);
export class ModelSet {
  constructor(scene, { shadow = true, cap = 160 } = {}) { this.scene = scene; this.pools = new Map(); this.shadow = shadow; this.cap = cap; }
  pool(geo, mat, key) {
    let p = this.pools.get(key); if (p) return p;
    const g = geo.clone(), cap = this.cap; const fx = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage), tn = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iFx', fx); g.setAttribute('iTint', tn); const mesh = new THREE.InstancedMesh(g, mat, cap); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.castShadow = this.shadow; mesh.receiveShadow = true; mesh.count = 0; mesh.visible = false; this.scene.add(mesh);
    p = { mesh, fx, tn, n: 0 }; this.pools.set(key, p); return p;
  }
  begin() { for (const p of this.pools.values()) p.n = 0; }
  draw(rig) {
    rig.root.updateMatrixWorld(true);
    for (const b of rig.list) {
      if (!b.geo || !b.obj.visible) continue; let vis = true, o = b.obj.parent; while (o && o !== rig.root) { if (!o.visible) { vis = false; break; } o = o.parent; } if (!vis) continue;
      const p = b.pool || (b.pool = this.pool(b.geo, rig.model.material, rig.model.key + '/' + b.name)); if (p.n >= this.cap) continue; const i = p.n++; p.mesh.setMatrixAt(i, b.obj.matrixWorld);
      const f = rig.fx, t = rig.tint; p.fx.setXYZW(i, f.x, f.y, f.z, f.w * (b.glow ?? 1)); p.tn.setXYZW(i, t.x, t.y, t.z, t.w);
    }
  }
  end() { for (const p of this.pools.values()) { const m = p.mesh; if (m.count !== p.n) m.count = p.n; m.visible = p.n > 0; if (p.n) { m.instanceMatrix.needsUpdate = true; p.fx.needsUpdate = true; p.tn.needsUpdate = true; } } }
  dispose() { for (const p of this.pools.values()) { this.scene.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh.dispose(); } this.pools.clear(); }
}
const models = new Map();
// def(bone): bone(name, parent, [x,y,z], b => {...建模})
export function defineModel(key, material, def) {
  const list = []; def((name, parent, pos, fn, rot) => { let geo = null; if (fn) { const b = new Builder(); fn(b); if (!b.empty) geo = b.build(); } list.push({ name, parent, pos: pos || [0, 0, 0], rot, geo }); });
  const m = { key, material, list }; models.set(key, m); return m;
}
export const hasModel = k => models.has(k);
export function makeRig(key) {
  const model = models.get(key); if (!model) throw new Error('缺少模型 ' + key);
  const root = new THREE.Object3D(), b = {}, list = [];
  for (const d of model.list) { const o = new THREE.Object3D(); o.position.set(...d.pos); if (d.rot) o.rotation.set(...d.rot); o.userData.p0 = o.position.clone(); o.userData.r0 = o.rotation.clone(); (d.parent ? b[d.parent] : root).add(o); b[d.name] = o; list.push({ name: d.name, obj: o, geo: d.geo }); }
  return { model, root, b, list, fx: new THREE.Vector4(0, 0, 0, 1), tint: new THREE.Vector4(1, 0.3, 0.6, 0), mem: {} };
}
