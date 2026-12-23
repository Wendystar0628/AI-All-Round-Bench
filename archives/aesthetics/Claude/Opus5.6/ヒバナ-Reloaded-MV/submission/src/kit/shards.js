// 裂纹与碎片：Voronoi 切分、玻璃/墙体裂纹网、可在三维里飞散/翻平的带厚度碎片。
import { THREE } from '../core/gfx.js';
import { rng, clamp, lerp, TAU, E } from '../core/time.js';
/** 把矩形切成 n 块 Voronoi 凸多边形。focus:{x,y,k} 让碎块向一点密集（越近越小） */
export function voronoi(seed, n, { w = 1920, h = 1080, focus = null, jitter = 1 } = {}) {
  const R = rng(seed), P = [];
  for (let i = 0; i < n; i++) { let x, y; if (focus) { const a = R() * TAU, r = Math.pow(R(), focus.k ?? 1.7) * Math.hypot(w, h) * .75; x = focus.x + Math.cos(a) * r; y = focus.y + Math.sin(a) * r * .8; if (x < -60 || y < -60 || x > w + 60 || y > h + 60) { x = R() * w; y = R() * h; } } else { const c = Math.ceil(Math.sqrt(n * w / h)), rw = Math.ceil(n / c); x = ((i % c) + .5 + (R() - .5) * jitter) * w / c; y = (Math.floor(i / c) + .5 + (R() - .5) * jitter) * h / rw; } P.push([x, y]); }
  const out = [];
  P.forEach((p, i) => { let poly = [[0, 0], [w, 0], [w, h], [0, h]]; for (let j = 0; j < n && poly.length; j++) { if (j === i) continue; const q = P[j], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, nx = q[0] - p[0], ny = q[1] - p[1], nxt = []; for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length], da = (a[0] - mx) * nx + (a[1] - my) * ny, db = (b[0] - mx) * nx + (b[1] - my) * ny; if (da <= 0) nxt.push(a); if (da * db < 0) { const s = da / (da - db); nxt.push([lerp(a[0], b[0], s), lerp(a[1], b[1], s)]); } } poly = nxt; }
    if (poly.length < 3) return; let A = 0, cx = 0, cy = 0; for (let k = 0; k < poly.length; k++) { const [x0, y0] = poly[k], [x1, y1] = poly[(k + 1) % poly.length], c = x0 * y1 - x1 * y0; A += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c; } A /= 2; if (Math.abs(A) < 30) return; out.push({ poly, c: [cx / 6 / A, cy / 6 / A], area: Math.abs(A), r: [R(), R(), R(), R(), R(), R()] }); });
  return out;
}
/**
 * 碎片群：把一张画面（纹理）按多边形切成带厚度的碎块，放进与画面 1:1 对齐的三维透视里。
 * new Shards(polys,{depth, edge, metal, rough, gap})；render(g, tex, fn(sh,i)=>({x,y,z,rx,ry,rz,s,hide,dim}), opts)
 * 位移单位=像素，z 朝镜头为正；fn 返回 null 表示原位。
 */
export class Shards {
  constructor(polys, { depth = 16, fov = 38, edge = '#c4d2d8', back = '#0a0d10', rough = .28, metal = .9, bevel = 2.2, w = 1920, h = 1080 } = {}) {
    this.polys = polys; this.scene = new THREE.Scene(); this.dist = 540 / Math.tan(fov * Math.PI / 360); this.cam = new THREE.PerspectiveCamera(fov, 16 / 9, 10, 12000); this.cam.position.set(0, 0, this.dist); this.cam.updateMatrixWorld(true);
    this.front = new THREE.ShaderMaterial({ uniforms: { tMap: { value: null }, uFlip: { value: 1 }, uGain: { value: 1 }, uSheen: { value: 0 } }, side: THREE.DoubleSide, vertexShader: 'varying vec2 vU; varying vec3 vN,vV; attribute float dim; void main(){vU=uv;vN=normalMatrix*normal;vec4 m=modelViewMatrix*vec4(position,1.);vV=m.xyz;gl_Position=projectionMatrix*m;}', fragmentShader: 'varying vec2 vU; varying vec3 vN,vV; uniform sampler2D tMap; uniform float uFlip,uGain,uSheen,uDim; void main(){vec3 c=texture2D(tMap,vec2(vU.x,mix(vU.y,1.-vU.y,uFlip))).rgb;c=pow(max(c,0.),vec3(2.2));vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;vec3 r=reflect(normalize(vV),n);float g=fract(vU.x*3.1+vU.y*4.7+n.x*5.);g=smoothstep(0.,.5,g)*smoothstep(1.,.5,g);float s=(pow(max(dot(r,normalize(vec3(-.45,.75,.5))),0.),26.)+.3*pow(max(dot(r,normalize(vec3(.8,-.1,.6))),0.),12.))*(.35+.9*g);float fr=pow(1.-abs(dot(n,normalize(-vV))),3.);gl_FragColor=vec4(c*uGain+vec3(.8,.95,1.)*(s*uSheen+fr*.25*uSheen),1.);}' });
    this.side = new THREE.MeshStandardMaterial({ color: new THREE.Color(edge), metalness: metal, roughness: rough, emissive: new THREE.Color('#0c1418') });
    this.scene.add(new THREE.HemisphereLight(0xbfd8e2, 0x101418, 1.2)); const d = new THREE.DirectionalLight(0xffffff, 3.2); d.position.set(-.5, .8, .6); this.scene.add(d); const d2 = new THREE.DirectionalLight(0x9fd8e4, 1.6); d2.position.set(.9, -.2, .4); this.scene.add(d2);
    this.items = polys.map(p => {
      const c = p.c, pts = p.poly.map(([x, y]) => new THREE.Vector2(x - c[0], -(y - c[1]))); const sh = new THREE.Shape(pts), geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: 0, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 1 }); geo.translate(0, 0, -depth);
      const ps = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < ps.count; i++) uv.setXY(i, (ps.getX(i) + c[0]) / w, (c[1] - ps.getY(i)) / h); uv.needsUpdate = true;
      const m = new THREE.Mesh(geo, [this.front, this.side]); m.position.set(c[0] - w / 2, h / 2 - c[1], 0); m.userData = p; this.scene.add(m); return m;
    });
  }
  render(g, tex, fn, o = {}) {
    this.front.uniforms.tMap.value = tex; this.front.uniforms.uFlip.value = tex.isRenderTargetTexture ? 1 : 0; this.front.uniforms.uGain.value = o.texGain ?? 1; this.front.uniforms.uSheen.value = o.sheen ?? .5;
    this.items.forEach((m, i) => { const p = m.userData, q = fn(p, i) || {}; m.visible = !q.hide; m.position.set(p.c[0] - 960 + (q.x || 0), 540 - p.c[1] - (q.y || 0), q.z || 0); m.rotation.set(q.rx || 0, q.ry || 0, q.rz || 0); m.scale.setScalar(q.s ?? 1); });
    if (o.env) this.scene.environment = o.env; const cam = o.cam || this.cam; g.scene3d(this.scene, cam, { bloom: { k: .25, thr: 1 }, ...o, cam: undefined });
  }
}
/**
 * 裂纹网：从 (cx,cy) 向外长。style 'glass'=放射+弦线，'stone'=折线分叉。
 * 返回 {segs:[[x0,y0,x1,y1,d0,d1,w]...], max}，d 为沿裂纹到起点的路程，用于按进度生长。
 */
export function crackNet(seed, cx, cy, { style = 'stone', rays = 9, len = 900, step = 46, branch = .22, wob = .5, from = 0, to = TAU, w = 5 } = {}) {
  const R = rng(seed), segs = [], tips = []; let max = 0;
  const grow = (x, y, a, L, d, W, depth) => { let left = L; while (left > 0) { const s = step * (.5 + R()), na = a + (R() - .5) * wob * 2, x1 = x + Math.cos(na) * s, y1 = y + Math.sin(na) * s; segs.push([x, y, x1, y1, d, d + s, W * (left / L * .75 + .25)]); d += s; left -= s; max = Math.max(max, d); x = x1; y = y1; a = lerp(a, na, .35); if (depth < 3 && R() < branch) grow(x, y, a + (R() < .5 ? -1 : 1) * (.45 + R() * .7), left * (.3 + R() * .5), d, W * .55, depth + 1); } tips.push([x, y, d]); };
  for (let i = 0; i < rays; i++) { const a = from + (to - from) * (i + .5 + (R() - .5) * .7) / rays; grow(cx, cy, a, len * (.55 + R() * .6), 0, w, 0); }
  if (style === 'glass') for (let r = 0; r < 4; r++) { const rad = len * (.08 + r * r * .055 + R() * .03); let pa = null; for (let i = 0; i <= rays; i++) { const a = from + (to - from) * (i + (R() - .5) * .3) / rays, q = rad * (.8 + R() * .4), p = [cx + Math.cos(a) * q, cy + Math.sin(a) * q]; if (pa && R() < .72) segs.push([pa[0], pa[1], p[0], p[1], rad, rad + 40, w * .4]); pa = p; } }
  return { segs, max, tips };
}
/** 画裂纹：k 0..1 生长进度。shadow 色先铺、core 色后描（亮裂纹或暗裂纹都用它） */
export function drawCracks(ctx, net, k, { core = '#f4f8fa', edge = null, ew = 3, off = [1.5, 1.5], scale = 1, a = 1 } = {}) {
  const D = net.max * k; ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const pass of edge ? [1, 0] : [0]) { ctx.strokeStyle = pass ? edge : core; ctx.globalAlpha = a * (pass ? .8 : 1); for (const [x0, y0, x1, y1, d0, d1, w] of net.segs) { if (d0 >= D) continue; const q = clamp((D - d0) / (d1 - d0)), ox = pass ? off[0] : 0, oy = pass ? off[1] : 0; ctx.lineWidth = Math.max(.6, w * scale * clamp((D - d0) / (net.max * .25) + .25)) + (pass ? ew : 0); ctx.beginPath(); ctx.moveTo(x0 + ox, y0 + oy); ctx.lineTo(lerp(x0, x1, q) + ox, lerp(y0, y1, q) + oy); ctx.stroke(); } }
  ctx.restore();
}
/** 一条横贯的锯齿裂口折线（撕纸/地裂）：返回点列 */
export function jag(seed, a, b, n = 40, amp = 30) { const R = rng(seed), L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L, out = []; let o = 0; for (let i = 0; i <= n; i++) { const k = (i + (i && i < n ? (R() - .5) * .7 : 0)) / n; o = o * .35 + (R() - .5) * 2 * amp * (.5 + R()); const e = i && i < n ? o : 0; out.push([lerp(a[0], b[0], k) + nx * e, lerp(a[1], b[1], k) + ny * e]); } return out; }
