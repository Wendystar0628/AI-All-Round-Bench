// 路线标记：颜色对应入口，箭头样式对应出口；预览、旧路线与新路线分层显示
import * as THREE from 'three';
import { ROUTE_COLORS } from './world.js';
import { shared } from './geo.js';
// 色调映射会冲淡亮色，标记用更饱和的同色相
const SATURATED = Object.fromEntries(Object.entries(ROUTE_COLORS).map(([k, c]) => { const q = new THREE.Color(c); for (const n of ['r', 'g', 'b']) q[n] = Math.pow(q[n], 1.5) * 0.95; return [k, q]; }));
const FRAG = `varying vec2 vU;varying float vL;uniform vec3 c;uniform float uT,len,mode,dbl,rev,op,flash;void main(){float s=vU.x,y=vU.y;float a=0.;vec3 k=c;float ay=abs(y);
if(mode<.5){float f=fract((s-uT*.75+ay*-.16)*1.25);float ch=smoothstep(.02,.07,f)*smoothstep(.3,.25,f);if(dbl>.5)ch=max(ch,smoothstep(.40,.45,f)*smoothstep(.68,.63,f));float body=smoothstep(1.,.8,ay);a=body*(.5+ch*.5);float rim=smoothstep(.62,.82,ay)*body;a+=rim*.3;k=mix(c*.82,mix(c,vec3(1.),.62),ch);if(rev<len){float d=s-rev;a*=step(d,0.);a+=smoothstep(1.6,0.,abs(d))*body*1.1;k=mix(k,vec3(1.),smoothstep(1.2,0.,abs(d))*.7);}a+=flash*body*.55*(.6+.4*sin(uT*9.));}
else if(mode<1.5){float f=fract((s-uT*1.5)*1.05);float d=step(f,.6);float body=smoothstep(1.,.86,ay);float rim=smoothstep(.55,.7,ay)*body;a=d*(body*.8+rim*.5);k=mix(c*1.25,vec3(1.3),.22+.16*sin(uT*5.)+rim*.5);}
else{float f=fract(s*1.6);a=smoothstep(1.,.8,ay)*step(f,.45)*.8;k=mix(c,vec3(.75,.78,.82),.65);}
float e=smoothstep(0.,.3,s)*smoothstep(len,len-.25,s);a*=e*op;if(a<.004)discard;a=min(a,1.4);gl_FragColor=vec4(k*a,min(1.,a*.92));}`;
export class Routes {
  constructor(g) { this.g = g; this.group = new THREE.Group(); this.keys = g.entries.map(e => e.key); this.cur = {}; this.old = []; this.pv = null; this.dim = 1; this.nodeSet = new Set(g.nodes.map(n => n.i)); }
  lane(k) { const n = this.keys.length, i = this.keys.indexOf(k); return n === 2 ? (i ? 0.13 : -0.13) : (i - 1) * 0.215; }
  strip(path, k, w, y) {
    const g = this.g, pts = path.map(i => [g.cells[i].x, g.cells[i].y]); if (pts.length < 2) return null; const P = [];
    const a = pts[0], b = pts[1]; P.push([a[0] - (b[0] - a[0]) * 0.35, a[1] - (b[1] - a[1]) * 0.35]);
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[i - 1], n = pts[i + 1]; if (q && n && (n[0] - p[0] !== p[0] - q[0] || n[1] - p[1] !== p[1] - q[1])) { const r = 0.32, A = [p[0] + (q[0] - p[0]) * r, p[1] + (q[1] - p[1]) * r], B = [p[0] + (n[0] - p[0]) * r, p[1] + (n[1] - p[1]) * r]; for (let t = 0; t <= 6; t++) { const u = t / 6, v = 1 - u; P.push([A[0] * v * v + p[0] * 2 * u * v + B[0] * u * u, A[1] * v * v + p[1] * 2 * u * v + B[1] * u * u]); } } else P.push(p); }
    const l = pts[pts.length - 1], m = pts[pts.length - 2]; P.push([l[0] + (l[0] - m[0]) * 0.55, l[1] + (l[1] - m[1]) * 0.55]);
    const pos = [], uv = [], idx = [], off = this.lane(k); let s = 0; const nodes = this.nodeSet, W = g.w;
    for (let i = 0; i < P.length; i++) { const A = P[Math.max(0, i - 1)], B = P[Math.min(P.length - 1, i + 1)]; let tx = B[0] - A[0], tz = B[1] - A[1]; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L; if (i) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); const nx = -tz, nz = tx; for (const q of [-1, 1]) { pos.push(P[i][0] + nx * (off + q * w), y, P[i][1] + nz * (off + q * w)); uv.push(s, q); } if (i) { const z = i * 2; idx.push(z - 2, z, z - 1, z, z + 1, z - 1); } }
    const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ge.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); ge.setIndex(idx); return { ge, len: s };
  }
  mesh(path, k, exit, mode, w, y) {
    const r = this.strip(path, k, w, y); if (!r) return null; const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { uT: shared.uTime, c: { value: SATURATED[k] }, len: { value: r.len }, mode: { value: mode }, dbl: { value: exit === 'Y' ? 1 : 0 }, rev: { value: 1e4 }, op: { value: 1 }, flash: { value: 0 } }, vertexShader: 'varying vec2 vU;varying float vL;void main(){vU=uv;vL=0.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: FRAG });
    const q = new THREE.Mesh(r.ge, m); q.renderOrder = 2 + mode; q.frustumCulled = false; this.group.add(q); return { q, m, len: r.len, t: 0 };
  }
  kill(o) { if (!o) return; this.group.remove(o.q); o.q.geometry.dispose(); o.m.dispose(); }
  set(routes, changed) {
    for (const k of this.keys) { const r = routes[k]; if (!r?.path) continue; const c = !changed || changed.includes(k); if (!c && this.cur[k]) continue; if (this.cur[k]) { if (changed) { const o = this.cur[k]; o.m.uniforms.mode.value = 2; o.q.renderOrder = 1; o.t = 0; this.old.push(o); } else this.kill(this.cur[k]); } const n = this.mesh(r.path, k, r.exit, 0, 0.095, 0.082); if (changed && n) { n.m.uniforms.rev.value = 0; n.flash = 2.6; } this.cur[k] = n; }
  }
  preview(p) { if (this.pvKey === p) return; this.pvKey = p; if (this.pv) for (const o of this.pv) this.kill(o); this.pv = null; if (!p) return; this.pv = []; for (const k of this.keys) { const r = p.routes[k]; if (r?.path && r.changed) { const m = this.mesh(r.path, k, r.exit, 1, 0.125, 0.1); if (m) this.pv.push(m); } } }
  update(dt, uiDt) {
    this.dim += ((this.pv ? 0.32 : 1) - this.dim) * Math.min(1, uiDt * 8);
    for (const k of this.keys) { const o = this.cur[k]; if (!o) continue; o.m.uniforms.op.value = this.pvKey && this.pvKey.routes[k] && !this.pvKey.routes[k].changed ? 0.8 : this.dim; if (o.m.uniforms.rev.value < o.len) o.m.uniforms.rev.value += dt * 26; else o.m.uniforms.rev.value = 1e4; o.flash = Math.max(0, (o.flash || 0) - dt); o.m.uniforms.flash.value = Math.min(1, o.flash); }
    this.old = this.old.filter(o => { o.t += dt; o.m.uniforms.op.value = Math.max(0, 1 - o.t / 2.2); if (o.t > 2.2) { this.kill(o); return false; } return true; });
  }
  dispose() { for (const k of this.keys) this.kill(this.cur[k]); this.old.forEach(o => this.kill(o)); this.preview(null); this.group.removeFromParent(); }
}
