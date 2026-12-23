// 贴图与几何：把提交内容里的参数化描述变成画布贴图和网格。结果只由描述决定。
import * as THREE from '../../vendor/three.module.js';
export const rng = s => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const RAD = Math.PI / 180;
// ---------- 贴图：按次序执行绘图指令
export function paint(c, ops, W, H) {
  for (const o of ops) {
    const k = o[0];
    if (k === 'fill') { c.fillStyle = o[1]; c.fillRect(0, 0, W, H); }
    else if (k === 'rect') { c.fillStyle = o[5]; if (o[6]) { c.beginPath(); c.roundRect(o[1], o[2], o[3], o[4], o[6]); c.fill(); } else c.fillRect(o[1], o[2], o[3], o[4]); }
    else if (k === 'frame') { c.strokeStyle = o[5]; c.lineWidth = o[6]; c.beginPath(); c.roundRect(o[1], o[2], o[3], o[4], o[7] || 0); c.stroke(); }
    else if (k === 'poly') { path(c, o[1]); c.closePath(); c.fillStyle = o[2]; c.fill(); }
    else if (k === 'curve') { smooth(c, o[1]); if (o[4]) { c.closePath(); c.fillStyle = o[2]; c.fill(); } else { c.strokeStyle = o[2]; c.lineWidth = o[3]; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(); } }
    else if (k === 'line') { path(c, o[1]); c.strokeStyle = o[2]; c.lineWidth = o[3]; c.lineJoin = 'round'; c.lineCap = o[5] || 'butt'; if (o[4]) c.setLineDash(o[4]); c.stroke(); c.setLineDash([]); }
    else if (k === 'circle') { c.beginPath(); c.arc(o[1], o[2], o[3], 0, 7); c.fillStyle = o[4]; c.fill(); }
    else if (k === 'ring') { c.beginPath(); c.arc(o[1], o[2], o[3], (o[6] || 0) * RAD, (o[7] ?? 360) * RAD); c.strokeStyle = o[4]; c.lineWidth = o[5]; c.stroke(); }
    else if (k === 'text') { c.save(); c.translate(o[1], o[2]); c.rotate((o[6] || 0) * RAD); c.transform(1, 0, o[8] || 0, 1, 0, 0); c.font = `${o[7] || 800} ${o[4]}px 'NOS Latin','NOS Sans',sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; if (o[9]) { c.strokeStyle = o[9]; c.lineWidth = o[10]; c.lineJoin = 'round'; c.strokeText(o[3], 0, 0); } c.fillStyle = o[5]; c.fillText(o[3], 0, 0); c.restore(); }
    else if (k === 'grad') { const g = o[7] ? c.createLinearGradient(0, o[2], 0, o[2] + o[4]) : c.createLinearGradient(o[1], 0, o[1] + o[3], 0); g.addColorStop(0, o[5]); g.addColorStop(1, o[6]); c.fillStyle = g; c.fillRect(o[1], o[2], o[3], o[4]); }
    else if (k === 'blur') c.filter = o[1] ? `blur(${o[1]}px)` : 'none';
    else if (k === 'alpha') c.globalAlpha = o[1];
    else if (k === 'mix') c.globalCompositeOperation = o[1];
    else if (k === 'noise') { // 色，强度，块大小，种子，对比
      const n = 64, t = document.createElement('canvas'); t.width = t.height = n; const q = t.getContext('2d'), im = q.createImageData(n, n), r = rng(o[4] || 1); q.fillStyle = o[1]; q.fillRect(0, 0, 1, 1); const cc = q.getImageData(0, 0, 1, 1).data, ct = o[5] || 1;
      for (let i = 0; i < n * n; i++) { const v = Math.max(0, Math.min(1, (r() - 0.5) * ct + 0.5)); im.data.set([cc[0], cc[1], cc[2], v * 255 * o[2]], i * 4); } q.putImageData(im, 0, 0); c.save(); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; const s = o[3]; for (let y = 0; y < H; y += n * s) for (let x = 0; x < W; x += n * s) c.drawImage(t, x, y, n * s, n * s); c.restore(); }
    else if (k === 'speck') { const r = rng(o[6] || 1); c.fillStyle = o[2]; for (let i = 0; i < o[1]; i++) { c.globalAlpha = o[5] * (0.4 + 0.6 * r()); c.beginPath(); c.ellipse(r() * W, r() * H, o[3] + (o[4] - o[3]) * r(), o[3] + (o[4] - o[3]) * r(), r() * 3, 0, 7); c.fill(); } c.globalAlpha = 1; }
    else if (k === 'streak') { const r = rng(o[5] || 1); for (let i = 0; i < o[1]; i++) { const x = r() * W, y = r() * H, l = o[4] * (0.3 + r()), w = 1 + r() * 5; const g = c.createLinearGradient(0, y, 0, y + l); g.addColorStop(0, o[2]); g.addColorStop(1, 'transparent'); c.globalAlpha = o[3] * r(); c.fillStyle = g; c.fillRect(x, y, w, l); } c.globalAlpha = 1; }
    else if (k === 'rivets') { const p = o[1]; c.fillStyle = o[4]; for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], l = Math.hypot(dx, dy), n = Math.floor(l / o[2]); for (let j = 0; j <= n; j++) { c.beginPath(); c.arc(p[i] + dx * j / n, p[i + 1] + dy * j / n, o[3], 0, 7); c.fill(); } } }
    else if (k === 'ribs') { const [, x, y, w, h, per, a, b, vert] = o; for (let i = 0; i * per < (vert ? w : h); i++) { const g = vert ? c.createLinearGradient(x + i * per, 0, x + (i + 1) * per, 0) : c.createLinearGradient(0, y + i * per, 0, y + (i + 1) * per); g.addColorStop(0, a); g.addColorStop(0.5, b); g.addColorStop(1, a); c.fillStyle = g; vert ? c.fillRect(x + i * per, y, per + 0.5, h) : c.fillRect(x, y + i * per, w, per + 0.5); } }
    else if (k === 'bricks') { const [, bw, bh, cs, gap, seed] = o, r = rng(seed || 1); for (let j = 0; j * bh < H; j++) for (let i = -1; i * bw < W; i++) { c.fillStyle = cs[Math.floor(r() * cs.length)]; c.fillRect(i * bw + (j % 2 ? bw / 2 : 0) + gap / 2, j * bh + gap / 2, bw - gap, bh - gap); } }
    else if (k === 'smear') { // 旋转叶片的拖影：叶数，内径，外径，颜色，浓度，占角
      const [, n, r0, r1, cs, a, arc] = o, cx = W / 2, cy = H / 2, q = col4(c, cs); for (let b = 0; b < n; b++) { const g = c.createConicGradient(b / n * 2 * Math.PI, cx, cy), w = arc / 360; for (let i = 0; i <= 24; i++) { const f = i / 24; g.addColorStop(Math.min(1, f * w), `rgba(${q[0]},${q[1]},${q[2]},${(a * (1 - f) ** 1.4 * Math.min(1, f * 14 + 0.25)).toFixed(4)})`); } if (w < 1) g.addColorStop(Math.min(1, w + 0.001), 'transparent'); c.strokeStyle = g; c.lineWidth = r1 - r0; c.beginPath(); c.arc(cx, cy, (r0 + r1) / 2, 0, 7); c.stroke(); } }
    else if (k === 'leaves') { const [, n, cs, size, seed, rad] = o, r = rng(seed), R = Math.min(W, H) * (rad || 0.46); for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * R * (0.75 + 0.25 * Math.sin(a * 3 + seed)), s = size * (0.6 + 0.7 * r()); c.save(); c.translate(W / 2 + Math.cos(a) * d, H / 2 + Math.sin(a) * d); c.rotate(r() * 6.283); c.fillStyle = cs[Math.floor(r() * cs.length)]; c.beginPath(); c.moveTo(-s, 0); c.quadraticCurveTo(0, -s * 0.62, s, 0); c.quadraticCurveTo(0, s * 0.62, -s, 0); c.fill(); c.restore(); } }
    else if (k === 'needles') { const [, cs, seed, twig] = o, r = rng(seed); c.lineCap = 'round'; const br = (x, y, a, l, d) => { const ex = x + Math.cos(a) * l, ey = y + Math.sin(a) * l; c.strokeStyle = twig; c.lineWidth = d * 1.6; c.beginPath(); c.moveTo(x, y); c.lineTo(ex, ey); c.stroke(); const m = Math.floor(l / 2.1); for (let i = 0; i < m; i++) { const f = i / m, px = x + (ex - x) * f, py = y + (ey - y) * f, nl = (13 + 9 * r()) * (1 - f * 0.35); for (const s of [-1, 1]) { const na = a + s * (0.75 + 0.3 * r()); c.strokeStyle = cs[Math.floor(r() * cs.length)]; c.lineWidth = 1.7; c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(na) * nl, py + Math.sin(na) * nl); c.stroke(); } } if (d > 1) for (let i = 1; i < 9; i++) { const f = i / 9.5; for (const s of [-1, 1]) br(x + (ex - x) * f, y + (ey - y) * f, a + s * (0.85 + 0.15 * r()), l * 0.46 * (1 - f * 0.72), d - 1); } }; br(W * 0.02, H / 2, 0, W * 0.94, 2.4); }
  }
  c.filter = 'none'; c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
}
function col4(c, s) { const t = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); t.canvas.width = t.canvas.height = 1; t.fillStyle = s; t.fillRect(0, 0, 1, 1); return t.getImageData(0, 0, 1, 1).data; }
function path(c, p) { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); }
function smooth(c, p) { c.beginPath(); c.moveTo(p[0], p[1]); const n = p.length / 2, g = i => { i = Math.max(0, Math.min(n - 1, i)); return [p[i * 2], p[i * 2 + 1]]; }; for (let i = 0; i < n - 1; i++) { const a = g(i - 1), b = g(i), d = g(i + 1), e = g(i + 2); c.bezierCurveTo(b[0] + (d[0] - a[0]) / 6, b[1] + (d[1] - a[1]) / 6, d[0] - (e[0] - b[0]) / 6, d[1] - (e[1] - b[1]) / 6, d[0], d[1]); } }
export function texture(def, aniso, data) {
  const cv = document.createElement('canvas'); cv.width = def.w || 256; cv.height = def.h || cv.width; const c = cv.getContext('2d'); c.save(); paint(c, def.ops || [], cv.width, cv.height); c.restore();
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = def.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; t.anisotropy = aniso; t.colorSpace = data ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}
// ---------- 几何
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
function build(pos, uv, idx) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; }
function box(s, r, m) {
  const h = s.map(v => v / 2); if (!r) { const g = new THREE.BoxGeometry(...s); if (m) uvBox(g); return g; }
  r = Math.min(r, h[0], h[1], h[2]); const g = new THREE.BoxGeometry(2, 2, 2, 5, 5, 5), p = g.attributes.position, n = g.attributes.normal, map = (v, H) => { const a = Math.abs(v), k = a > 0.9 ? H : a > 0.5 ? H - r * 0.3 : H - r; return Math.sign(v) * k; };
  for (let i = 0; i < p.count; i++) { const q = [map(p.getX(i), h[0]), map(p.getY(i), h[1]), map(p.getZ(i), h[2])], c = q.map((v, k) => Math.max(-(h[k] - r), Math.min(h[k] - r, v))), d = q.map((v, k) => v - c[k]), l = Math.hypot(...d) || 1; p.setXYZ(i, c[0] + d[0] / l * r, c[1] + d[1] / l * r, c[2] + d[2] / l * r); n.setXYZ(i, d[0] / l, d[1] / l, d[2] / l); }
  if (m) uvBox(g); return g;
}
function uvBox(g) { const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i)); if (y >= x && y >= z) u.setXY(i, p.getX(i), p.getZ(i)); else if (x >= z) u.setXY(i, p.getZ(i), p.getY(i)); else u.setXY(i, p.getX(i), p.getY(i)); } }
function loft(d) { // sections: [x, 中心高, 半宽, 上高, 下高, 上方圆度, 下方圆度]；arc 从正下方起，90 为右侧，180 为顶
  const S = d.sections, sub = d.sub || 4, seg = d.seg || 24, a0 = (d.arc ? d.arc[0] : 0) * RAD, a1 = (d.arc ? d.arc[1] : 360) * RAD, full = !d.arc || d.arc[1] - d.arc[0] >= 360, pos = [], uv = [], idx = [], rows = [], x0 = d.u ? d.u[0] : S[0][0], x1 = d.u ? d.u[1] : S[S.length - 1][0], off = d.off || 0;
  const N = (S.length - 1) * sub; for (let k = 0; k <= N; k++) { const i = Math.min(S.length - 2, Math.floor(k / sub)), t = k / sub - i, g = q => S[Math.max(0, Math.min(S.length - 1, q))]; rows.push(S[0].map((_, j) => { const v = cr(g(i - 1)[j], g(i)[j], g(i + 1)[j], g(i + 2)[j], t); return j === 0 ? g(i)[0] + (g(i + 1)[0] - g(i)[0]) * t : j > 1 ? Math.max(j > 4 ? 1.2 : 0.001, v) : v; })); }
  for (const r of rows) for (let j = 0; j <= seg; j++) { const a = a0 + (a1 - a0) * j / seg, sn = Math.sin(a), cs = Math.cos(a), e = 2 / (cs > 0 ? r[6] ?? r[5] ?? 2 : r[5] ?? 2), z = Math.sign(sn) * Math.abs(sn) ** e * (r[2] + off), y = r[1] - Math.sign(cs) * Math.abs(cs) ** e * ((cs > 0 ? r[4] : r[3]) + off); pos.push(r[0], y, z); uv.push((r[0] - x0) / (x1 - x0), a / (2 * Math.PI)); }
  const w = seg + 1; for (let i = 0; i < N; i++) for (let j = 0; j < seg; j++) { const a = i * w + j, b = a + w; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = build(pos, uv, idx), n = g.attributes.normal; if (full) for (let i = 0; i <= N; i++) { const a = i * w, b = a + seg, v = [n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)], l = Math.hypot(...v) || 1; n.setXYZ(a, ...v.map(q => q / l)); n.setXYZ(b, ...v.map(q => q / l)); }
  if (d.cap === false) return g; const parts = [g]; for (const e of [0, N]) { const p = [], u = [], ix = [], r = rows[e]; p.push(r[0], r[1], 0); u.push(e ? 1 : 0, 0.5); for (let j = 0; j <= seg; j++) { const o = (e * w + j) * 3; p.push(pos[o], pos[o + 1], pos[o + 2]); u.push(uv[(e * w + j) * 2], uv[(e * w + j) * 2 + 1]); if (j) e ? ix.push(0, j + 1, j) : ix.push(0, j, j + 1); } if (r[2] > 0.02) parts.push(build(p, u, ix)); } return merge(parts);
}
function plate(d) { const s = new THREE.Shape(); const p = d.pts; if (d.smooth) { s.moveTo(p[0], p[1]); const n = p.length / 2, g = i => [p[((i + n) % n) * 2], p[((i + n) % n) * 2 + 1]]; for (let i = 0; i < n; i++) { const a = g(i - 1), b = g(i), c = g(i + 1), e = g(i + 2), k = d.smooth / 6; s.bezierCurveTo(b[0] + (c[0] - a[0]) * k, b[1] + (c[1] - a[1]) * k, c[0] - (e[0] - b[0]) * k, c[1] - (e[1] - b[1]) * k, c[0], c[1]); } } else { s.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) s.lineTo(p[i], p[i + 1]); s.closePath(); }
  const b = Math.min(d.bevel || 0, d.t * 0.49), g = new THREE.ExtrudeGeometry(s, { depth: d.t - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: d.seg || 8 }); g.translate(0, 0, -(d.t - 2 * b) / 2); return toIndexed(g); }
function toIndexed(g) { if (g.index) return g; const n = g.attributes.position.count, a = []; for (let i = 0; i < n; i++) a.push(i); g.setIndex(a); return g; }
export function geometry(d) {
  if (Array.isArray(d)) return merge(d.map(geometry)); let g; const s = d.seg || 24;
  switch (d.type) {
    case 'box': g = box(d.s, d.r, d.uv); break;
    case 'cyl': g = new THREE.CylinderGeometry(d.r1 ?? d.r, d.r0 ?? d.r, d.h, s, d.hs || 1, !!d.open, (d.a0 || 0) * RAD, (d.arc ?? 360) * RAD); if (d.uv) scaleUV(g, 2 * Math.PI * (d.r ?? d.r0), d.h); break;
    case 'sphere': g = new THREE.SphereGeometry(d.r, s, Math.max(6, s >> 1), 0, Math.PI * 2, 0, (d.arc ?? 180) * RAD); break;
    case 'disc': g = d.r0 ? new THREE.RingGeometry(d.r0, d.r, s, 1) : new THREE.CircleGeometry(d.r, s); g.rotateX(-Math.PI / 2); break;
    case 'quad': g = new THREE.PlaneGeometry(d.s[0], d.s[1]); break;
    case 'loft': g = loft(d); break;
    case 'lathe': g = new THREE.LatheGeometry(d.points.map(p => new THREE.Vector2(p[0], p[1])), s); break;
    case 'tube': { const v = d.path.map(p => new THREE.Vector3(...p)); const c = d.straight ? new THREE.CurvePath() : new THREE.CatmullRomCurve3(v, !!d.closed, 'catmullrom', 0.5); if (d.straight) { const gs = []; for (let i = 0; i + 1 < v.length; i++) gs.push(rod(v[i], v[i + 1], d.r, d.seg || 8)); g = merge(gs); } else g = new THREE.TubeGeometry(c, (v.length - 1) * (d.sub || 6), d.r, d.seg || 10, !!d.closed); break; }
    case 'plate': g = plate(d); break;
    case 'mesh': g = build(d.v, d.uv || new Array(d.v.length / 3 * 2).fill(0), d.i); break;
    default: g = new THREE.BoxGeometry(1, 1, 1);
  }
  g = toIndexed(g); if (d.uvs) scaleUV(g, d.uvs[0], d.uvs[1]); if (d.flat) { g = toIndexed(g.toNonIndexed()); g.computeVertexNormals(); }
  if (d.pos || d.rot || d.scale) g.applyMatrix4(matrix(d.pos, d.rot, d.scale)); return g;
}
function rod(a, b, r, s) { const l = a.distanceTo(b), g = new THREE.CylinderGeometry(r, r, l, s, 1); const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()), new THREE.Vector3(1, 1, 1)); g.applyMatrix4(m); return g; }
function scaleUV(g, a, b) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * a, u.getY(i) * b); }
export function matrix(p, r, s) { const e = new THREE.Euler(...(r || [0, 0, 0]).map(v => v * RAD), 'YXZ'); return new THREE.Matrix4().compose(new THREE.Vector3(...(p || [0, 0, 0])), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(...(Array.isArray(s) ? s : [s || 1, s || 1, s || 1]))); }
export function merge(gs) {
  let nv = 0, ni = 0; for (const g of gs) { toIndexed(g); nv += g.attributes.position.count; ni += g.index.count; } const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), T = new Float32Array(nv * 2), I = new Uint32Array(ni), hasC = gs.some(g => g.attributes.color), C = hasC ? new Float32Array(nv * 3).fill(1) : null; let v = 0, i = 0;
  for (const g of gs) { P.set(g.attributes.position.array.subarray(0, g.attributes.position.count * 3), v * 3); N.set(g.attributes.normal.array.subarray(0, g.attributes.position.count * 3), v * 3); T.set(g.attributes.uv.array.subarray(0, g.attributes.position.count * 2), v * 2); if (g.attributes.color) C.set(g.attributes.color.array, v * 3); const q = g.index.array, n = g.index.count; for (let k = 0; k < n; k++) I[i + k] = q[k] + v; v += g.attributes.position.count; i += n; }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(P, 3)); r.setAttribute('normal', new THREE.BufferAttribute(N, 3)); r.setAttribute('uv', new THREE.BufferAttribute(T, 2)); if (C) r.setAttribute('color', new THREE.BufferAttribute(C, 3)); r.setIndex(new THREE.BufferAttribute(I, 1)); return r;
}
// ---------- 公用噪声贴图：可平铺
export function noiseTexture() {
  const n = 512, d = new Uint8Array(n * n * 4), layer = (oct, f0, seed, out, sharp) => { const v = new Float32Array(n * n); let amp = 1, f = f0; for (let o = 0; o < oct; o++, f *= 2, amp *= 0.52) { const r = rng(seed + o * 71), g = new Float32Array(f * f).map(() => r()); for (let y = 0; y < n; y++) { const gy = y * f / n, j = Math.floor(gy), t = gy - j, ty = t * t * (3 - 2 * t), a = (j % f) * f, b = ((j + 1) % f) * f; for (let x = 0; x < n; x++) { const gx = x * f / n, i = Math.floor(gx), s = gx - i, tx = s * s * (3 - 2 * s), i1 = (i + 1) % f; let w = (g[a + i] * (1 - tx) + g[a + i1] * tx) * (1 - ty) + (g[b + i] * (1 - tx) + g[b + i1] * tx) * ty; if (sharp) w = 1 - Math.abs(w * 2 - 1); v[y * n + x] += w * amp; } } } let lo = 1e9, hi = -1e9; for (const q of v) { if (q < lo) lo = q; if (q > hi) hi = q; } for (let i = 0; i < n * n; i++) d[i * 4 + out] = (v[i] - lo) / (hi - lo) * 255; };
  layer(6, 4, 11, 0); layer(4, 32, 57, 1); layer(5, 6, 93, 2, true); layer(5, 8, 131, 3); const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
// 烟团贴图：四种形状，R 密度，GB 法线，A 细节
export function puffTexture(noise) {
  const n = 512, h = 256, d = new Uint8Array(n * n * 4), N = noise.image.data, smp = (x, y, c) => N[((((y | 0) % 512 + 512) % 512) * 512 + ((x | 0) % 512 + 512) % 512) * 4 + c] / 255, H = new Float32Array(h * h);
  for (let k = 0; k < 4; k++) { const ox = (k % 2) * h, oy = (k >> 1) * h; for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { const u = x / h * 2 - 1, v = y / h * 2 - 1, w = smp(x * 1.1 + k * 131, y * 1.1 + k * 77, 0), w2 = smp(x * 1.7 + k * 41, y * 1.7 + 200, 3), r = Math.hypot(u + (w - 0.5) * 0.5, v + (w2 - 0.5) * 0.5); const b = Math.max(0, 1 - r / 0.84); H[y * h + x] = Math.max(0, Math.min(1, (b * 1.35) ** 1.15 * (0.55 + 0.9 * w2) - 0.02)); }
    for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { const i = y * h + x, g = (a, b) => H[Math.max(0, Math.min(h - 1, b)) * h + Math.max(0, Math.min(h - 1, a))], u = x / h * 2 - 1, v = y / h * 2 - 1, nx = (g(x - 5, y) - g(x + 5, y)) * 1.6 + u * 0.55, ny = (g(x, y - 5) - g(x, y + 5)) * 1.6 + v * 0.55, o = ((y + oy) * n + x + ox) * 4, edge = Math.max(0, 1 - Math.hypot(u, v)) > 0 ? Math.min(1, (1 - Math.hypot(u, v)) * 6) : 0; d[o] = H[i] * edge * 255; d[o + 1] = Math.max(0, Math.min(255, (nx * 0.5 + 0.5) * 255)); d[o + 2] = Math.max(0, Math.min(255, (ny * 0.5 + 0.5) * 255)); d[o + 3] = smp(x * 2.3, y * 2.3 + k * 50, 1) * 255; } }
  const t = new THREE.DataTexture(d, n, n); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
