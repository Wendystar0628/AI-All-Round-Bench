/**
 * 锁链封心的剖面密室（门后蓝图里唯一有体积的东西）：混凝土空腔心壳左右两半、相反剖面线、锯齿裂缝透猩红光，
 * 三条墙锚锁链交于心前一把挂锁，外围刻度环 / 虚线环 / 卡箍环。
 *   import { heartCell, CELL } from '../kit/heartcell.js';  heartCell(g).render(g, view, state, sceneOpts)
 * 单位：1 = 画面 100px（view.z=1 时）；舱口在 z=0 平面，与二维图纸严丝合缝：图纸坐标 (x,y)px → 画面 (cx+x*z, cy+y*z)。
 * view:{z,cx,cy}  state（都可省略）：
 *   open 两半顶开量(0..1)  glow 裂缝光(1=常态)  beat 心壳外撑(0..1)  tight 锁链绷紧(0..1)
 *   shake:(s,i)=>[横向,前后] 链身抖动  lock:{y,r} 挂锁上跳/偏转  rings:[a,b,c] 三环转角  hot:[a,b,c] 三环亮红  key 冷光主灯  amb 环境
 */
import { THREE } from '../core/gfx.js';
import { std, env, box, TILE } from './mat.js';
export const CELL = { hw: 3.82, hh: 3.22, dep: 1.55 };
const F = .00517, V = THREE.Vector3;
// 心形右半：上凹口 → 尖底（插画水晶心同一轮廓），y 向上
const bez = (p, n) => { const o = []; for (let i = 0; i < n; i++) { const t = i / n, u = 1 - t; o.push([u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0], u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1]]); } return o; };
const RIGHT = [...bez([[0, 258], [58, 330], [130, 386], [225, 386]], 14), ...bez([[225, 386], [340, 386], [428, 290], [428, 145]], 22), ...bez([[428, 145], [428, -100], [205, -240], [0, -387]], 40), [0, -387]].map(([x, y]) => [x * F, y * F]);
const INNER = RIGHT.map(([x, y]) => [x * .77, (y + .02) * .77]);
/** 中缝锯齿：y → x 偏移（折线，左右两半共用） */
const CR = [[2.2, 0], [1.33, 0], [1.13, .10], [.92, -.07], [.70, .13], [.50, -.05], [.26, .09], [.05, -.13], [-.22, .06], [-.42, -.08], [-.70, .15], [-.93, -.04], [-1.16, .09], [-1.42, -.07], [-1.70, .05], [-2.0, 0], [-2.4, 0]];
export const crackX = y => { for (let i = 1; i < CR.length; i++) if (y >= CR[i][0]) { const [a, u] = CR[i - 1], [b, v] = CR[i]; return u + (v - u) * (y - a) / (b - a); } return 0; };
const crackGL = `float crk(float y){${CR.slice(1).map(([b, v], i) => { const [a, u] = CR[i]; return `if(y>=${b.toFixed(3)})return mix(${v.toFixed(3)},${u.toFixed(3)},(y-(${b.toFixed(3)}))/${(a - b).toFixed(3)});`; }).join('')}return 0.;}`;
const crackPts = (y0, y1) => { const o = [[crackX(y0), y0]], up = y1 > y0; for (const [y, x] of up ? [...CR].reverse() : CR) if (up ? y > y0 + .01 && y < y1 - .01 : y < y0 - .01 && y > y1 + .01) o.push([x, y]); o.push([crackX(y1), y1]); return o; };

function hatchTex(sign) { // 剖切面：浅混凝土底 + 斜剖面线 + 细石子
  const c = document.createElement('canvas'), n = 1024; c.width = c.height = n; const x = c.getContext('2d'); x.fillStyle = '#d3dbdf'; x.fillRect(0, 0, n, n);
  let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) { x.globalAlpha = .05 + R() * .16; x.fillStyle = R() < .6 ? '#8e9aa1' : '#ffffff'; const a = R() * n, b = R() * n, r = .8 + R() * R() * 5; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); }
  x.globalAlpha = 1; x.strokeStyle = '#12181c'; x.lineWidth = 9; const g = n / 8; for (let q = -n; q <= n * 2; q += g) { x.beginPath(); if (sign > 0) { x.moveTo(q, 0); x.lineTo(q + n, n); } else { x.moveTo(q, 0); x.lineTo(q - n, n); } x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 1.18, 1 / 1.18); t.anisotropy = 12; return t;
}
class Path extends THREE.Curve { constructor(f) { super(); this.f = f; } getPoint(t, o = new V()) { const p = this.f(t); return o.set(p[0], p[1], p[2] || 0); } }
/** 链环：跑道形圆钢 */
const linkGeo = (L, W, r) => { const h = (L - W) / 2, R = (W - 2 * r) / 2 + r, st = h * 2, arc = Math.PI * R, tot = 2 * (st + arc); return new THREE.TubeGeometry(new Path(t => { let s = t * tot; if (s < st) return [-h + s, R]; s -= st; if (s < arc) { const a = Math.PI / 2 - s / R; return [h + Math.cos(a) * R, Math.sin(a) * R]; } s -= arc; if (s < st) return [h - s, -R]; s -= st; const a = -Math.PI / 2 - s / R; return [-h + Math.cos(a) * R, Math.sin(a) * R]; }), 56, r, 12, true); };
const arcBox = (r0, r1, a0, a1, d, seg = 24) => { const s = new THREE.Shape(); s.absarc(0, 0, r1, a0, a1, false); s.absarc(0, 0, r0, a1, a0, true); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 2, curveSegments: seg }).translate(0, 0, -d / 2); };

class HeartCell {
  constructor(g) {
    this.g = g; const S = this.scene = new THREE.Scene(); S.environment = env(g, 'studio');
    const M = this.M = { wall: std(g, 'concrete', { color: 0x3b444b }), back: std(g, 'concrete', { color: 0x4a555d }), inner: std(g, 'concrete', { color: 0x69757d, bump: .6 }), steel: std(g, 'steel', { color: 0xc4d0d7, rough: .95 }), dark: std(g, 'steel', { color: 0x4d585f, rough: 1.1 }), chain: new THREE.MeshStandardMaterial({ color: 0xa3b0b8, metalness: .95, roughness: .34 }) };
    const add = (geo, mat, x = 0, y = 0, z = 0, par = S) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; par.add(m); return m; };
    // 舱体：后墙与四壁
    const { hw, hh, dep } = CELL, Tc = { tile: TILE.concrete }; add(box(hw * 2, hh * 2, .1, { ...Tc, uo: [.25, .25] }), M.back, 0, 0, -dep - .05);
    for (const s of [-1, 1]) { add(box(.1, hh * 2, dep, Tc), M.wall, s * (hw + .05), 0, -dep / 2); add(box(hw * 2, .1, dep, Tc), M.wall, 0, s * (hh + .05), -dep / 2); }
    // 心壳：两半，各带剖切面 / 侧壁 / 内腔碗面
    const side = std(g, 'concrete', { color: 0x9aa7ae, bump: .7 }); this.halves = [-1, 1].map(sg => {
      const G = new THREE.Group(), out = RIGHT.map(([x, y]) => [x * sg, y]), inn = INNER.map(([x, y]) => [x * sg, y]); const y0 = inn[0][1], y1 = inn[inn.length - 1][1], e0 = [crackX(y0), y0], e1 = [crackX(y1), y1];
      const pts = [...out, ...crackPts(out[out.length - 1][1], y1).slice(1, -1), e1, ...inn.slice(1, -1).reverse(), e0, ...crackPts(y0, out[0][1]).slice(1, -1)]; const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
      const geo = new THREE.ExtrudeGeometry(sh, { depth: .62, bevelEnabled: true, bevelSize: .026, bevelOffset: -.026, bevelThickness: .026, bevelSegments: 2, curveSegments: 1 }).translate(0, 0, -.646);
      const cap = new THREE.MeshStandardMaterial({ map: hatchTex(sg), roughness: .82, metalness: 0, envMapIntensity: .35 }); add(geo, [cap, side], 0, 0, 0, G);
      // 内腔：从壳内沿向后鼓的碗
      const N = 96, K = 22, P = [], I = [], U = [], ring = [...INNER, ...[...INNER].slice(1, -1).reverse().map(([x, y]) => [-x, y])], n = ring.length; for (let k = 0; k <= K; k++) { const r = 1 - k / K; for (let i = 0; i <= n; i++) { const q = ring[i % n]; P.push(q[0] * r, q[1] * r + .05 * (1 - r), -.10 - 1.02 * Math.sqrt(1 - r * r) * (.72 + .28 * (1 - r))); U.push(q[0] * r / 2, q[1] * r / 2); } } for (let k = 0; k < K; k++) for (let i = 0; i < n; i++) { const a = k * (n + 1) + i, b = a + n + 1; I.push(a, b, a + 1, b, b + 1, a + 1); }
      const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); bg.setIndex(I); bg.computeVertexNormals(); void N;
      const bm = std(g, 'concrete', { color: 0x59646c, bump: .9 }); bm.side = THREE.DoubleSide; bm.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCr;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCr=position.xy;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vCr; ${crackGL}`).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif((vCr.x-crk(vCr.y))*${sg.toFixed(1)}<0.) discard;`); }; bm.customProgramCacheKey = () => 'bowl' + sg; const bowl = add(bg, bm, 0, 0, 0, G); bowl.castShadow = false; S.add(G); return G;
    });
    // 裂缝后的猩红光源面与缝前光雾
    const sm = (body, add) => new THREE.ShaderMaterial({ transparent: !!add, depthWrite: !add, blending: add ? THREE.CustomBlending : THREE.NormalBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uK: { value: 1 }, uO: { value: 0 } }, vertexShader: 'varying vec2 vP; void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 vP; uniform float uK,uO; ${crackGL} void main(){${body}}` });
    const hs = new THREE.Shape([...RIGHT, ...RIGHT.slice(1, -1).reverse().map(([x, y]) => [-x, y])].map(([x, y]) => new THREE.Vector2(x * .90, y * .93))); this.core = add(new THREE.ShapeGeometry(hs), sm('float d=abs(vP.x-crk(vP.y));float e=smoothstep(2.0,1.2,abs(vP.y-.05));vec3 c=mix(vec3(2.4,.035,.07),vec3(5.,1.35,1.2),exp(-d*d*90.)*uK*.5);gl_FragColor=vec4(c*uK*e,1.);'), 0, 0, -1.24); this.core.castShadow = false;
    this.mist = add(new THREE.PlaneGeometry(4.6, 4.8), sm('float d=abs(vP.x-crk(vP.y));float e=smoothstep(1.55,.6,abs(vP.y-.1));float a=exp(-d*(5.2-2.*uO))*.30+exp(-d*1.7)*.055;gl_FragColor=vec4(vec3(1.,.022,.05)*a*e*uK,0.);', true), 0, 0, -.42); this.mist.renderOrder = 4; this.mist.castShadow = false;
    // 三层约束环
    const emis = m => { const c = m.clone(); c.emissive = new THREE.Color(0, 0, 0); return c; }; this.rings = [0, 1, 2].map(() => { const G = new THREE.Group(); G.position.z = -.78; S.add(G); return G; }); this.rm = [emis(M.steel), emis(M.steel), emis(std(g, 'steel', { color: 0x87949c, rough: 1 }))]; this.tm = new THREE.MeshBasicMaterial({ color: 0xffffff });
    add(arcBox(2.56, 2.70, 0, Math.PI * 2 - .0001, .05, 128), this.rm[0], 0, 0, 0, this.rings[0]); const tk = new THREE.InstancedMesh(new THREE.BoxGeometry(.012, 1, .012), this.tm, 120), o = new THREE.Object3D(); for (let i = 0; i < 120; i++) { const a = i / 120 * Math.PI * 2, L = i % 10 === 0 ? .15 : i % 5 === 0 ? .10 : .06; o.position.set(Math.cos(a) * (2.545 - L / 2), Math.sin(a) * (2.545 - L / 2), .02); o.rotation.set(0, 0, a - Math.PI / 2); o.scale.set(i % 10 ? 1 : 1.8, L, 1); o.updateMatrix(); tk.setMatrixAt(i, o.matrix); } tk.castShadow = false; this.rings[0].add(tk);
    for (let i = 0; i < 40; i++) add(arcBox(2.795, 2.835, i / 40 * Math.PI * 2, (i + .56) / 40 * Math.PI * 2, .04, 4), this.rm[1], 0, 0, 0, this.rings[1]);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + .26, w = Math.PI / 3; add(arcBox(2.93, 3.10, a + .035, a + w - .035, .22, 20), this.rm[2], 0, 0, 0, this.rings[2]); const lug = new THREE.Group(); lug.rotation.z = a; this.rings[2].add(lug); for (const s of [-1, 1]) add(box(.36, .10, .30, { tile: 1, bevel: .018 }), this.rm[2], 3.0, s * .078, .0, lug); const b = add(new THREE.CylinderGeometry(.042, .042, .40, 6), M.steel, 3.02, 0, .10, lug); b.castShadow = false; }
    // 锁链：对角两条 + 水平一条
    const cy = -.16, ax = hw - .30; this.chains = [[[-ax, 2.34], [ax, -2.60]], [[ax, 2.34], [-ax, -2.60]], [[-ax, cy], [ax, cy]]].map(([a, b], i) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), pitch = .292, n = Math.round(L / pitch), m = new THREE.InstancedMesh(this.lg ||= linkGeo(.50, .315, .058), M.chain, n); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; S.add(m); return { a, b, n, m, i }; });
    for (const [x, y] of [[-hw, 2.42], [hw, 2.42], [-hw, -2.68], [hw, -2.68], [-hw, cy], [hw, cy]]) { const s = Math.sign(x); add(box(.12, .74, .56, { tile: 1, bevel: .02 }), M.dark, x - s * .06, y, .02); for (const q of [-.27, .27]) { const b = add(new THREE.CylinderGeometry(.045, .045, .06, 6), M.steel, x - s * .14, y + q, .10); b.rotation.z = Math.PI / 2; } const e = add(new THREE.TorusGeometry(.13, .045, 12, 32), M.steel, x - s * .17, y - Math.sign(y + .16) * .03, .12); e.rotation.y = Math.PI / 2 * .8; }
    // 挂锁
    const K = this.lock = new THREE.Group(); K.position.set(0, cy - .16, .62); S.add(K); const body = add(box(1.18, .98, .40, { tile: 1, bevel: .07, uo: [.2, .4] }), M.steel, 0, -.30, 0, K); void body; add(box(1.02, .10, .42, { tile: 1, bevel: .03 }), M.dark, 0, .13, 0, K); add(box(.98, .03, .02, { tile: 1 }), M.dark, 0, -.66, .20, K);
    const sh = new Path(t => { const h = .34, r = .33, st = h, tot = 2 * st + Math.PI * r; let s = t * tot; if (s < st) return [-r, s]; s -= st; if (s < Math.PI * r) { const a = Math.PI - s / r; return [Math.cos(a) * r, h + Math.sin(a) * r]; } s -= Math.PI * r; return [r, h - s]; }); add(new THREE.TubeGeometry(sh, 60, .082, 16, false), M.chain, 0, .14, 0, K); for (const s of [-1, 1]) add(new THREE.CylinderGeometry(.115, .125, .07, 24), M.steel, s * .33, .2, 0, K);
    const kh = new THREE.Shape(); kh.absarc(0, .06, .095, -Math.PI * .30, Math.PI * 1.30, false); kh.lineTo(-.105, -.20); kh.lineTo(.105, -.20); kh.closePath(); this.keyM = new THREE.MeshBasicMaterial({ color: 0xff2030 }); const pl = add(new THREE.CylinderGeometry(.235, .25, .03, 48), M.dark, 0, -.32, .20, K); pl.rotation.x = Math.PI / 2; const kk = add(new THREE.ShapeGeometry(kh, 24), this.keyM, 0, -.29, .2175, K); kk.castShadow = false;
    // 灯
    const k = this.key = new THREE.DirectionalLight(0xe6f3fa, 2.6); k.position.set(-4.2, 6.2, 7.5); k.castShadow = true; k.shadow.mapSize.set(2048, 2048); Object.assign(k.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 }); k.shadow.radius = 5; k.shadow.intensity = .62; k.shadow.bias = -.0006; k.shadow.normalBias = .012; S.add(k, k.target);
    const f = this.fill = new THREE.DirectionalLight(0x7fb7c6, .5); f.position.set(6, -3, 5); S.add(f, f.target); this.hemi = new THREE.HemisphereLight(0x9fb8c4, 0x101418, .35); S.add(this.hemi);
    this.red = [[0, .3, -.55, 1], [0, -.9, -.5, .7], [0, .75, .34, .22]].map(([x, y, z, q]) => { const l = new THREE.PointLight(0xffffff, 0, 2.3, 1.2); l.color.setRGB(1, .035, .06, THREE.LinearSRGBColorSpace); l.position.set(x, y, z); l.userData.q = q; S.add(l); return l; });
    this.cam = new THREE.PerspectiveCamera(20, 16 / 9, 1, 120); this.o3 = new THREE.Object3D();
  }
  render(g, { z = 1, cx = 960, cy = 540 } = {}, st = {}, o = {}) {
    const { open = 0, glow = 1, beat = 0, tight = 0, shake = null, lock = {}, rings = [0, 0, 0], hot = [0, 0, 0], key = 1, amb = 1 } = st, cam = this.cam, u = z * 100, dist = 540 / Math.tan(cam.fov * Math.PI / 360) / u;
    cam.position.set((960 - cx) / u, (cy - 540) / u, dist); cam.rotation.set(0, 0, 0); cam.near = Math.max(.5, dist - 4); cam.far = dist + 6; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    const dx = .026 + .125 * open; this.halves.forEach((G, i) => { const s = i ? 1 : -1, k = 1 + .062 * beat; G.position.set(s * dx, .02 * beat, .14 * beat); G.rotation.set(0, s * .05 * open, -s * .012 * open); G.scale.set(k, k, 1 + .25 * beat); });
    this.core.material.uniforms.uK.value = glow * (1 + .5 * open); this.mist.material.uniforms.uK.value = glow; this.mist.material.uniforms.uO.value = open; this.red.forEach(l => { l.intensity = 4.2 * l.userData.q * glow; l.distance = 2.15 + 1.1 * open; });
    this.rings.forEach((G, i) => { G.rotation.z = rings[i]; const h = hot[i]; this.rm[i].emissive.setRGB(.80 * h, .004 * h, .016 * h, THREE.LinearSRGBColorSpace); }); const h0 = hot[0]; this.tm.color.setRGB(.34 + .9 * h0, .39 * (1 - h0) + .006, .42 * (1 - h0) + .02, THREE.LinearSRGBColorSpace);
    const O = this.o3, X = new V(), Y = new V(), Z = new V(), mt = new THREE.Matrix4(); for (const c of this.chains) { const { a, b, n, m, i } = c, L = Math.hypot(b[0] - a[0], b[1] - a[1]), dxx = (b[0] - a[0]) / L, dyy = (b[1] - a[1]) / L; const pos = s => { const q = 1 - Math.abs(s * 2 - 1), sag = .10 * (1 - tight) * Math.sin(Math.PI * Math.min(1, q * 1.0)), w = shake ? shake(s, i) : [0, 0], zz = .10 + (.40 + .05 * i) * Math.min(1, q * 1.9) + .16 * beat * Math.min(1, q * 2.4) + w[1]; return [a[0] + (b[0] - a[0]) * s - dyy * w[0], a[1] + (b[1] - a[1]) * s + dxx * w[0] - sag, zz]; };
      for (let k = 0; k < n; k++) { const s = (k + .5) / n, p = pos(s), q0 = pos(Math.max(0, s - .02)), q1 = pos(Math.min(1, s + .02)); X.set(q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]).normalize(); Z.set(0, 0, 1); Y.crossVectors(Z, X).normalize(); Z.crossVectors(X, Y); mt.makeBasis(X, Y, Z); O.quaternion.setFromRotationMatrix(mt); O.rotateX((k % 2 ? Math.PI / 2 : 0) + .36 + .10 * Math.sin(k * 2.7 + i)); O.position.set(...p); O.scale.setScalar(1); O.updateMatrix(); m.setMatrixAt(k, O.matrix); } m.instanceMatrix.needsUpdate = true; }
    this.lock.position.y = -.32 + (lock.y || 0); this.lock.position.z = .70 + .10 * beat; this.lock.rotation.set(-.04, 0, lock.r || 0); this.keyM.color.setRGB(2.6 * glow, .06 * glow, .12 * glow, THREE.LinearSRGBColorSpace);
    this.key.intensity = 2.6 * key; this.fill.intensity = .55 * amb; this.hemi.intensity = .30 * amb; this.scene.environmentIntensity = .42 * amb;
    const sm = g.r.shadowMap; g.scene3d(this.scene, cam, { ao: { r: .42, k: 1.25 }, bloom: { k: .30, thr: 1.0 }, exp: 1.12, con: 1.05, ...o, before: () => { sm.autoUpdate = true; } });
  }
}
export const heartCell = g => g._heartCell ||= new HeartCell(g);
