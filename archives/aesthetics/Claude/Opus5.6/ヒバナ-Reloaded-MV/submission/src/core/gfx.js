// 逐帧图形上下文 G：一帧 = 一串按顺序执行的图层操作（插画 / Canvas 墨线 / 着色器 / 三维 / 分组），最后走统一后期。
// 坐标系统一为 1920×1080、原点左上、y 向下。颜色在显示空间（sRGB 数值），>1 的值会被泛光吃到。
import * as THREE from '../../lib/three/three.module.min.js';
import { HEAD, VS, ART, LAYER, BRIGHT, DOWN, UP, POST } from './glsl.js';
import { getArt } from './assets.js';
import { shake as shakeFn, kick, clamp } from './time.js';
export { THREE };
export const W = 1920, H = 1080, LB = 128;

export const hex = (h, a) => { const n = parseInt(h.slice(1), 16), c = h.length === 4 ? [(n >> 8 & 15) * 17, (n >> 4 & 15) * 17, (n & 15) * 17] : [n >> 16 & 255, n >> 8 & 255, n & 255]; const r = c.map(v => v / 255); return a == null ? r : [...r, a]; };
/** 全片色板（显示空间） */
export const C = {
  ink: '#07090b', asphalt: '#0b0e11', coal: '#14181c', iron: '#232a30', steel: '#3a444c', ash: '#6b7780', mist: '#a9b5bc', pale: '#d5dde1', paper: '#e6ebed', white: '#f4f8fa',
  red: '#e3122a', redHot: '#ff2a3c', blood: '#5a0a12', bloodDeep: '#2a060a', ember: '#8c1a1c',
  cyan: '#35e0e6', cyanDim: '#5e8a90', indigo: '#0f2b38', pink: '#ff8fa6', pinkHot: '#ffc3cd',
};
const NOBLEND = { blending: THREE.NoBlending };
const cb = (s, d, sa, da) => ({ blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: s, blendDst: d, blendSrcAlpha: sa, blendDstAlpha: da });
const BLEND = {
  over: cb(THREE.OneFactor, THREE.OneMinusSrcAlphaFactor, THREE.OneFactor, THREE.OneMinusSrcAlphaFactor),
  add: cb(THREE.OneFactor, THREE.OneFactor, THREE.ZeroFactor, THREE.OneFactor),
  mul: cb(THREE.DstColorFactor, THREE.OneMinusSrcAlphaFactor, THREE.ZeroFactor, THREE.OneFactor),
  screen: cb(THREE.OneFactor, THREE.OneMinusSrcColorFactor, THREE.OneFactor, THREE.OneMinusSrcAlphaFactor),
  erase: cb(THREE.ZeroFactor, THREE.OneMinusSrcAlphaFactor, THREE.ZeroFactor, THREE.OneMinusSrcAlphaFactor),
  atop: cb(THREE.DstAlphaFactor, THREE.OneMinusSrcAlphaFactor, THREE.ZeroFactor, THREE.OneFactor),
  none: NOBLEND,
};
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const I6 = [1, 0, 0, 1, 0, 0], I9 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const m9 = m => [m[0], m[1], 0, m[2], m[3], 0, m[4], m[5], 1];
/** 单位方形 (0,0)(1,0)(1,1)(0,1) → 四点 的单应矩阵（列主序 9 数） */
export function homography(q, w = 1, h = 1) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  const D = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / D, k = (dx1 * sy - sx * dy1) / D;
  const M = [x1 - x0 + g * x1, y1 - y0 + g * y1, g, x3 - x0 + k * x3, y3 - y0 + k * y3, k, x0, y0, 1];
  return [M[0] / w, M[1] / w, M[2] / w, M[3] / h, M[4] / h, M[5] / h, M[6], M[7], M[8]];
}
/** 着色器里用到但没声明的 uniform，按传入的值自动补声明 */
const autoU = (f, u) => { let d = ''; for (const k in u) if (!new RegExp('uniform[^;]*\\b' + k + '\\b').test(f)) { const v = u[k]; d += `uniform ${typeof v === 'number' ? 'float' : v?.isTexture ? 'sampler2D' : 'vec' + v.length} ${k};\n`; } return d + f; };
const col3 = c => typeof c === 'string' ? hex(c) : c;
const ZERO4 = [0, 0, 0, 0], ONE3 = [1, 1, 1];
let blank;

export class Gfx {
  constructor(renderer) {
    this.r = renderer; this.mats = new Map(); this.pool = []; this.canv = []; this.cached = new Map(); this.frames = new Map();
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); g.setIndex([0, 2, 1, 0, 3, 2]);
    this.mesh = new THREE.Mesh(g); this.mesh.frustumCulled = false; this.scene.add(this.mesh); this.scene.matrixAutoUpdate = false;
    blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); blank.needsUpdate = true; this.blank = blank;
    this.bl = []; let w = 960, h = 540; for (let i = 0; i < 7; i++) { this.bl.push([this._rt(w, h), this._rt(w, h)]); w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); }
    this.m = I6; this.st = []; this.film = null;
  }
  _rt(w = W, h = H, o = {}) { const t = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, ...o }); t.texture.colorSpace = THREE.NoColorSpace; return t; }
  get() { return this.pool.pop() || this._rt(); }
  free(rt) { if (rt) this.pool.push(rt); }
  clearRT(rt, r = 0, g = 0, b = 0, a = 0) { this.r.setRenderTarget(rt); this.r.setClearColor(new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace), a); this.r.clear(true, true, false); }

  // ---- 帧 ----
  begin(t, target = null) {
    this.t = t; this.target = target; this.cur = this.get(); this.clearRT(this.cur, 0, 0, 0, 1); this.ci = this.nest ? this.ci : 0; this.m = I6; this.st = []; this.overs = [];
    this.post = { x: 0, y: 0, rot: 0, zoom: 1, zc: [960, 540], bx: 0, by: 0, rad: 0, rc: [960, 540], ca: 0, bloom: .55, thr: .92, knee: .12, spread: 1, exp: 1, con: 1, sat: 1, tint: ONE3, lift: [0, 0, 0], inv: 0, vig: .22, vigR: .52, grain: .045, grainT: null, grainS: 1.35, scan: 0, flash: [1, 1, 1, 0], lb: [0, 0], pl: [0, 0], gl: null };
  }
  end() {
    const p = this.post, src = this.cur; let bloomTex = blank;
    if (p.bloom > 0) bloomTex = this.bloom(src.texture, p.thr, p.knee, p.spread);
    this.cur = this.target; const lb = Array.isArray(p.lb) ? p.lb : [p.lb, p.lb], pl = Array.isArray(p.pl) ? p.pl : [p.pl, p.pl];
    this._cover(p, lb, pl);
    this._draw('post', POST, 'none', { tSrc: src.texture, tBloom: bloomTex, uM: I9, uQ: [W, H], uCam: [p.x, p.y, p.rot, p.zoom], uZc: [p.zc[0], p.zc[1], p.rc[0], p.rc[1]], uBlur: [p.bx, p.by], uRad: p.rad, uCA: p.ca, uBloom: p.bloom > 0 ? p.bloom : 0, uExp: p.exp, uCon: p.con, uSat: p.sat, uTint: p.tint, uLiftC: p.lift, uInv: p.inv, uVig: p.vig, uVigR: p.vigR, uGrain: p.grain, uGt: p.grainT ?? Math.floor(this.t * 24) % 997, uGs: p.grainS, uScan: p.scan, uFlash: p.flash, uLb: [lb[0], lb[1], pl[0], pl[1]], uGl: p.gl ? [p.gl.amp, p.gl.h ?? 24, p.gl.seed ?? Math.floor(this.t * 60) % 991, p.gl.p ?? .3] : ZERO4, uBar: 0 });
    this.free(src); this.m = I6; for (const f of this.overs) f(this);
  }
  _draw(key, frag, blend, u) {
    const k = key + '|' + blend; let m = this.mats.get(k);
    if (!m) { m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: HEAD + frag, uniforms: { uT: { value: 0 }, uRes: { value: [W, H] } }, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, ...BLEND[blend] }); m.name = key.slice(0, 40); this.mats.set(k, m); }
    const U = m.uniforms; for (const n in u) (U[n] ??= { value: null }).value = u[n];
    U.uT.value = this.t; U.uRes.value = this.cur ? [this.cur.width, this.cur.height] : [W, H];
    this.mesh.material = m; this.r.setRenderTarget(this.cur); this.r.render(this.scene, this.cam);
  }
  bloom(tex, thr = .9, knee = .12, spread = 1) {
    const B = this.bl, save = this.cur; this.cur = B[0][0]; this._draw('bright', BRIGHT, 'none', { tSrc: tex, uM: I9, uQ: [W, H], uThr: thr, uKnee: knee, uPx: [1 / W, 1 / H] });
    for (let i = 1; i < 7; i++) { this.cur = B[i][0]; this._draw('down', DOWN, 'none', { tSrc: B[i - 1][0].texture, uM: I9, uQ: [W, H], uPx: [.5 / B[i - 1][0].width, .5 / B[i - 1][0].height] }); }
    let last = B[6][0]; for (let i = 5; i >= 0; i--) { this.cur = B[i][1]; this._draw('up', UP, 'none', { tSrc: last.texture, tAdd: B[i][0].texture, uM: I9, uQ: [W, H], uPx: [.5 * spread / last.width, .5 * spread / last.height], uW: .82 }); last = B[i][1]; }
    this.cur = save; return last.texture;
  }

  // ---- 变换栈（对 art / ink / tex / group 内全部生效） ----
  save() { this.st.push(this.m); return this; } restore() { this.m = this.st.pop() || I6; return this; }
  translate(x, y) { this.m = mul(this.m, [1, 0, 0, 1, x, y]); return this; }
  scale(x, y = x) { this.m = mul(this.m, [x, 0, 0, y, 0, 0]); return this; }
  rotate(a) { const c = Math.cos(a), s = Math.sin(a); this.m = mul(this.m, [c, s, -s, c, 0, 0]); return this; }
  /** 以画面点 (cx,cy) 为心缩放/旋转/平移的二维镜头；fn 内绘制，用完恢复 */
  cam2(o, fn) { this.save(); const { cx = 960, cy = 540, x = 0, y = 0, z = 1, r = 0 } = o; this.translate(cx + x, cy + y); if (r) this.rotate(r); this.scale(z); this.translate(-cx, -cy); fn(); this.restore(); }

  // ---- 图层 ----
  fill(c, a = 1, blend = 'over') { const q = col3(c); this._draw('fill', 'uniform vec4 uC; void main(){o=vec4(uC.rgb*uC.a,uC.a);}', blend, { uM: I9, uQ: [W, H], uC: [q[0], q[1], q[2], a] }); }
  /** 全屏着色器（不读底图）：frag 为 main 体或完整代码；P=像素坐标 */
  gen(frag, u = {}, blend = 'over', key) { const f = frag.includes('void main') ? frag : `void main(){${frag}}`, k = key || 'gen:' + f; this._draw(k, this.mats.has(k + '|' + blend) ? '' : autoU(f, u), blend, { uM: I9, uQ: [W, H], ...u }); }
  /** 全屏处理（读底图 tSrc，用 src(像素坐标) 取样） */
  pass(frag, u = {}, key) {
    const f = 'uniform sampler2D tSrc; vec4 src(vec2 p){vec2 q=clamp(p/vec2(1920.,1080.),vec2(.0003),vec2(.9997));return texture(tSrc,vec2(q.x,1.-q.y));}\n' + (frag.includes('void main') ? frag : `void main(){${frag}}`);
    const s = this.cur, d = this.get(), k = key || 'pass:' + f; this.cur = d; this._draw(k, this.mats.has(k + '|none') ? '' : autoU(f, u), 'none', { uM: I9, uQ: [W, H], tSrc: s.texture, ...u }); this.free(s);
  }
  /**
   * 画插画。位置：x,y=锚点落在画面的位置；锚点用 pin:[px,py]（插画像素）或 ax,ay（0..1，默认 .5,.5）；
   * 大小：h / w（画面像素）或 s（相对原图倍率）；rot 弧度；flip 水平镜像；crop:[x0,y0,x1,y1]（插画像素）。
   * 调色：sat, keep(保留红色饱和 0..1), exp, con, gam, mul:[r,g,b], lift, duo:[暗,亮], duoA, fill:'#', fillA
   * 光：rim/rim2 {c,w,k,dir:[x,y]}（dir 指向光源），grad {p:[x0,y0,x1,y1], a, b, k}（画面坐标乘色渐变）
   * 边：fade:[l,r,t,b]（0..1 羽化），clip/clip2 {n:[x,y], d, f}（保留 dot(n,p)>d 的一侧），mask(CanvasTexture)
   * 印法：print {mode:'dot'|'line'|'neg'|'hard', size, ang, soft, c0, c1, k}；shadow {x,y,b,a,c}
   * 自定义：uv / fx 片段 + u（uniform），变量：uv,px,scr,c,a,l
   */
  art(id, q = {}) {
    const A = getArt(id); if (!A.ready) return null;
    const s = q.s ?? (q.h ? q.h / A.h : q.w ? q.w / A.w : 1), pin = q.pin || [(q.ax ?? .5) * A.w, (q.ay ?? .5) * A.h], cr = q.crop || [0, 0, A.w, A.h];
    let m = mul(this.m, [1, 0, 0, 1, q.x ?? 960, q.y ?? 540]); const c = Math.cos(q.rot || 0), n = Math.sin(q.rot || 0); if (q.rot) m = mul(m, [c, n, -n, c, 0, 0]);
    const sx = (q.sx ?? 1) * (q.flip ? -s : s), sy = (q.sy ?? 1) * s; m = mul(m, [sx, 0, 0, sy, 0, 0]); m = mul(m, [1, 0, 0, 1, cr[0] - pin[0], cr[1] - pin[1]]);
    const Q = [cr[2] - cr[0], cr[3] - cr[1]], crop = [cr[0] / A.w, cr[1] / A.h, cr[2] / A.w, cr[3] / A.h];
    const det = m[0] * m[3] - m[1] * m[2], iv = ([x, y]) => { const L = Math.hypot(x, y) || 1; x /= L; y /= L; const X = (m[3] * x - m[2] * y) / det, Y = (-m[1] * x + m[0] * y) / det, l = Math.hypot(X, Y) || 1; return [X / l, Y / l]; };
    const px = 1 / Math.sqrt(Math.abs(det)), R = r => { if (!r) return [ONE3, ZERO4]; const d = iv(r.dir || [-1, -1]); return [col3(r.c || '#fff'), [(r.w ?? 6) * px, r.k ?? 1, d[0], d[1]]]; };
    const [r1c, r1] = R(q.rim), [r2c, r2] = R(q.rim2), g = q.grad, pr = q.print, md = pr ? { dot: 1, line: 2, neg: 3, hard: 4 }[pr.mode] : 0;
    const clipv = k => k ? [k.n[0], k.n[1], k.d, k.f ?? 1.2] : ZERO4;
    if (q.shadow) { const w = q.shadow, L = Math.max(0, Math.log2((w.b ?? 20) * px)); this._draw('shadow', `uniform sampler2D tMap; uniform vec4 uCrop,uC; uniform vec2 uBr; uniform float uL; void main(){vec2 uv=mix(uCrop.xy,uCrop.zw,vUv);float a=0.;for(int i=0;i<12;i++){float f=float(i);vec2 d=vec2(cos(f*2.4),sin(f*2.4))*sqrt((f+.5)/12.);vec2 q=uv+d*uBr;a+=(q.x<0.||q.y<0.||q.x>1.||q.y>1.)?0.:textureLod(tMap,q,uL).a;}a/=12.;o=vec4(uC.rgb,1.)*a*uC.a;}`, q.shadow.blend || 'over', { tMap: A.tex, uCrop: crop, uM: m9(mul([1, 0, 0, 1, w.x || 0, w.y || 0], m)), uQ: Q, uC: [...col3(w.c || '#000'), (w.a ?? .5) * (q.a ?? 1)], uBr: [(w.b ?? 20) * px / A.w, (w.b ?? 20) * px / A.h], uL: Math.max(0, L - 1) }); }
    const uni = q.u ? Object.entries(q.u).map(([k, v]) => `uniform ${typeof v === 'number' ? 'float' : v?.isTexture ? 'sampler2D' : 'vec' + v.length} ${k};`).join('') : '';
    const frag = q.uv || q.fx || uni ? ART.replace('__UNI__', uni).replace('__UV__', q.uv || '').replace('__FX__', q.fx || '') : (Gfx._art ||= ART.replace('__UNI__', '').replace('__UV__', '').replace('__FX__', ''));
    this._draw(q.uv || q.fx || uni ? 'art:' + uni + q.uv + q.fx : 'art', frag, q.blend || 'over', {
      tMap: A.tex, tMask: q.mask || blank, uMaskOn: q.mask ? 1 : 0, uM: m9(m), uQ: Q, uSz: [A.w, A.h], uCrop: crop, uA: q.a ?? 1, uSat: q.sat ?? 1, uKeep: q.keep ?? 0, uGam: q.gam ?? 1, uCon: q.con ?? 1, uExp: q.exp ?? 1, uLift: q.lift ?? 0, uMul: q.mul ? col3(q.mul) : ONE3,
      uD0: q.duo ? col3(q.duo[0]) : ONE3, uD1: q.duo ? col3(q.duo[1]) : ONE3, uDA: q.duo ? q.duoA ?? 1 : 0, uFill: q.fill ? [...col3(q.fill), q.fillA ?? 1] : ZERO4, uR1c: r1c, uR1: r1, uR2c: r2c, uR2: r2,
      uGp: g ? g.p : [0, 0, 0, 1], uGa: g ? col3(g.a) : ONE3, uGb: g ? col3(g.b) : ONE3, uGk: g ? g.k ?? 1 : 0, uFade: q.fade || ZERO4, uC1: clipv(q.clip), uC2: clipv(q.clip2),
      uMode: md, uPr: pr ? [pr.size ?? 7, pr.ang ?? .5, pr.soft ?? .06, 0] : ZERO4, uP0: pr ? col3(pr.c0 || '#0b0e11') : ONE3, uP1: pr ? col3(pr.c1 || '#e6ebed') : ONE3, uPk: pr ? pr.k ?? 1 : 0, uLod: q.lod ?? -.35, uShp: q.sharp ?? .22, uGain: q.gain ?? 1, ...(q.u || {})
    });
    return { m, s, w: A.w, h: A.h };
  }
  /** 贴一张纹理/图层。默认铺满；给 w,h,x,y,ax,ay,rot 则摆放；quad:[[x,y]×4] 透视四角。选项 a,gain,blend,mul,fill,mask,maskInv,inv,blur:[dx,dy],clip,clip2,uv,fx,u */
  tex(t, q = {}) {
    let M; const w = q.w ?? W, h = q.h ?? H;
    if (q.quad) M = homography(q.quad.map(([x, y]) => [this.m[0] * x + this.m[2] * y + this.m[4], this.m[1] * x + this.m[3] * y + this.m[5]]), w, h);
    else { let m = q.screen ? I6 : this.m; if (q.x != null || q.rot || q.s) { m = mul(m, [1, 0, 0, 1, q.x ?? 960, q.y ?? 540]); const c = Math.cos(q.rot || 0), n = Math.sin(q.rot || 0); m = mul(m, [c, n, -n, c, 0, 0]); m = mul(m, [(q.s ?? 1) * (q.flip ? -1 : 1), 0, 0, q.s ?? 1, 0, 0]); m = mul(m, [1, 0, 0, 1, -(q.ax ?? .5) * w, -(q.ay ?? .5) * h]); } M = m9(m); }
    const uni = q.u ? Object.entries(q.u).map(([k, v]) => `uniform ${typeof v === 'number' ? 'float' : v?.isTexture ? 'sampler2D' : 'vec' + v.length} ${k};`).join('') : '';
    const frag = LAYER.replace('__UNI__', uni).replace('__UV__', q.uv || '').replace('__FX__', q.fx || ''), clipv = k => k ? [k.n[0], k.n[1], k.d, k.f ?? 1.2] : ZERO4, mc = q.mul ? col3(q.mul) : ONE3;
    this._draw('layer:' + uni + (q.uv || '') + (q.fx || ''), frag, q.blend || 'over', { tMap: t, tMask: q.mask || blank, uMaskOn: q.mask ? 1 : 0, uMaskInv: q.maskInv ? 1 : 0, uMaskFlip: q.mask?.isRenderTargetTexture ? 1 : 0, uM: M, uQ: [w, h], uA: q.a ?? 1, uGain: q.gain ?? 1, uFlip: t.isRenderTargetTexture || q.rt ? 1 : 0, uInv: q.inv ?? 0, uMul4: [mc[0], mc[1], mc[2], 1], uFill: q.fill ? [...col3(q.fill), q.fillA ?? 1] : ZERO4, uBlur: q.blur ? 1 : 0, uBd: q.blur ? [q.blur[0] / w, q.blur[1] / h] : [0, 0], uC1: clipv(q.clip), uC2: clipv(q.clip2), ...(q.u || {}) });
  }
  _canvas(w, h) {
    let i = this.ci; while (i < this.canv.length && (this.canv[i].width !== w || this.canv[i].height !== h)) i++;
    if (i >= this.canv.length) { const c = document.createElement('canvas'); c.width = w; c.height = h; c.ctx = c.getContext('2d'); c.tex = this._ctex(c); this.canv.push(c); i = this.canv.length - 1; }
    const c = this.canv[i]; this.canv.splice(i, 1); this.canv.splice(this.ci, 0, c); this.ci++;
    const x = c.ctx; x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.filter = 'none'; x.shadowBlur = 0; x.setLineDash([]); x.lineCap = 'butt'; x.lineJoin = 'miter'; x.lineWidth = 1; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff'; x.strokeStyle = '#fff'; x.clearRect(0, 0, w, h);
    return c;
  }
  _ctex(c) { const t = new THREE.CanvasTexture(c); t.flipY = false; t.premultiplyAlpha = true; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; return t; }
  /** Canvas2D 墨线层：fn(ctx)。默认整幅 1920×1080 并套用当前变换；给 w,h 则是独立小画布，按 tex() 的方式摆放。选项同 tex() */
  ink(fn, q = {}) {
    const own = q.w != null, c = this._canvas(own ? Math.ceil(q.w) : W, own ? Math.ceil(q.h) : H); c.ctx.save();
    if (!own && !q.screen) c.ctx.setTransform(...this.m); fn(c.ctx); c.ctx.restore(); c.tex.needsUpdate = true;
    if (own) this.tex(c.tex, q); else { const s = this.m; this.m = I6; this.tex(c.tex, q); this.m = s; }
  }
  /** 只生成一层墨线纹理（做遮罩等）；本帧内有效 */
  inkTex(fn, world = true) { const c = this._canvas(W, H); c.ctx.save(); if (world) c.ctx.setTransform(...this.m); fn(c.ctx); c.ctx.restore(); c.tex.needsUpdate = true; return c.tex; }
  /** 静态墨线：key 相同则只画一次，返回可复用纹理（带 mipmap） */
  still(key, w, h, fn, mip = true) {
    let e = this.cached.get(key); if (e) return e;
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); fn(x, w, h);
    const t = this._ctex(c); if (mip) { t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; } t.needsUpdate = true; this.cached.set(key, t); return t;
  }
  /** 分组：fn 内的一切先画到透明层，再按 tex() 的选项合成 */
  group(fn, q = {}) { const t = this.toTex(fn); this.tex(t.texture, { ...q, screen: !q.quad && q.x == null }); this.free(t); }
  /** 把 fn 画到一张离屏层并返回渲染目标（.texture）；用完 g.free(rt) */
  toTex(fn, clear = [0, 0, 0, 0]) { const save = this.cur, rt = this.get(); this.cur = rt; this.clearRT(rt, ...clear); fn(); const out = this.cur; this.cur = save; return out; }
  /** 覆盖在后期与黑边之上绘制 */
  over(fn) { this.overs.push(fn); }
  /** 任意镜头在某一时刻的完整成片画面（含后期），返回纹理；同 (id,t) 复用缓存 */
  frameOf(id, t, keep = true) {
    const k = id + '@' + t.toFixed(4); let e = this.frames.get(k); if (e) { this.frames.delete(k); this.frames.set(k, e); return e.texture; }
    const S = ['t', 'target', 'cur', 'm', 'st', 'overs', 'post', 'nest'].map(n => [n, this[n]]), rt = this._rt(W, H, { type: THREE.HalfFloatType }); this.nest = (this.nest || 0) + 1;
    this.begin(t, rt); this.film.draw(this, id, t); this.end(); for (const [n, v] of S) this[n] = v;
    this.frames.set(k, rt); if (this.frames.size > 6) { const [k0, r0] = this.frames.entries().next().value; r0.dispose(); this.frames.delete(k0); }
    return rt.texture;
  }

  // ---- 后期便捷写法 ----
  shake(hits, seed = 1) { const s = shakeFn(this.t, hits, seed), p = this.post; p.x += s.x; p.y += s.y; p.rot += s.r; p.sx = (p.sx || 0) + s.x; p.sy = (p.sy || 0) + s.y; p.sr = (p.sr || 0) + s.r; return s; }
  /** 震镜不露边：震动把画外带进来多少，就以画面中心把镜头顶近多少（只补震动那一份；甩镜等有意的位移、黑边以外的部分都不算） */
  _cover(p, lb, pl) {
    if (!p.sx && !p.sy && !p.sr) return; const z = p.zoom, [zx, zy] = p.zc, X0 = pl[0], X1 = W - pl[1], Y0 = lb[0], Y1 = H - lb[1];
    const need = (x, y, r) => { const c = Math.cos(r), n = Math.sin(r); let m = 1; for (const a of [X0, X1]) for (const b of [Y0, Y1]) { const u = a - zx - x, v = b - zy - y; m = Math.max(m, Math.abs((c * u + n * v) / z + zx - W / 2) / (W / 2), Math.abs((c * v - n * u) / z + zy - H / 2) / (H / 2)); } return m; };
    const m = Math.min(1.09, need(p.x, p.y, p.rot) / need(p.x - p.sx, p.y - p.sy, p.rot - p.sr)); if (m < 1.0002) return;
    const c = Math.cos(p.rot), n = Math.sin(p.rot), k = z * (m - 1), dx = W / 2 - zx, dy = H / 2 - zy; p.zoom = z * m; p.x -= k * (c * dx - n * dy); p.y -= k * (n * dx + c * dy);
  }
  /** 闪：在 t0 起以颜色 c 覆盖 k，dur 内收尽 */
  flash(t0, k = .8, dur = .12, c = '#fff', pow = 2) { const v = kick(this.t, t0, dur, pow) * k; if (v > this.post.flash[3]) this.post.flash = [...col3(c), clamp(v)]; return v; }
  lb(px) { this.post.lb = px; }
}
