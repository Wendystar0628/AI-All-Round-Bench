// 果冻场景渲染：石台与钢/石球解析追踪；果冻按「前面 + 背面」成对深度剥离，
// 每对界面做真实两次折射、沿程吸收与单次散射；灯光空间记录透射厚度，光子穿过果冻在台面形成彩色焦散。
import { U, R, TEX, SAMP, Block } from '../common/gpu.js';
import { studioWGSL, writeCam, CAM_FLOATS, halton } from '../common/studio.js';
import { fullscreenVS } from '../common/post.js';
import { MAXJB } from './sim.js';

const LMS = 1536, PH = 1400, CMS = 1536, AOS = 512, LAYERS = 3;
const common = /* wgsl */`
${studioWGSL}
struct JBall { p: vec3f, r: f32, v: vec3f, m: f32, w: vec3f, on: f32, q: vec4f, e: vec4f, s: vec4f };
struct Mat { sa: vec4f, tint: vec4f };          // 吸收系数 + 散射系数；散射色
struct JR { c: vec4f, lu: vec4f, lv: vec4f, mat: array<Mat, 4>, n: vec4f };
const FV = array<vec3u, 4>(vec3u(1,2,3), vec3u(0,3,2), vec3u(0,1,3), vec3u(0,2,1));
const IJ: f32 = 1.36; const LR: f32 = 0.92; const LD: f32 = 1.3; const CR: f32 = 1.05; const LMS: f32 = ${LMS}.0; const CMS: f32 = ${CMS}.0;
fn lproj(p: vec3f, J: JR) -> vec3f { let q = p - J.c.xyz; return vec3f(dot(q, J.lu.xyz) / LR, dot(q, J.lv.xyz) / LR, -dot(q, KEY)); }   // xy∈[-1,1]，z=离灯方向的深度
fn luv(l: vec3f) -> vec2f { return vec2f(l.x * 0.5 + 0.5, 0.5 - l.y * 0.5); }
`;

const geoVS = (clip, extraBind = '') => /* wgsl */`
struct GO { @builtin(position) p: vec4f, @location(0) n: vec3f, @location(1) x: vec3f, @location(2) @interpolate(flat) id: u32, @location(3) @interpolate(flat) ng: vec3f, @location(4) op: f32 };
fn shut(o: GO) -> bool { return o.id >= 8u && o.op < 0.0005; }        // 闭合的裂缝不可见
fn nodeN(i: u32) -> vec3f { return vec3f(f32(nrm[i]), f32(nrm[i + 1u]), f32(nrm[i + 2u])); }
@vertex fn vs(@builtin(vertex_index) v: u32) -> GO {
  let F = faces[v / 3u]; let q = tet[F & 0xffffffu]; let f = FV[(F >> 24u) & 3u]; let cr = (F >> 28u) & 1u; let k = v % 3u;
  let a = sm[q[f.x]].xyz; let b = sm[q[f.y]].xyz; let c = sm[q[f.z]].xyz; let n = q[f[k]];
  var o: GO; let x = select(select(c, b, k == 1u), a, k == 0u); o.x = x; o.ng = cross(b - a, c - a); o.n = nodeN(n * 8u + cr * 4u) + o.ng * 1.0; o.id = u32(pos[n].w) + cr * 8u; o.op = sm[n].w;
  ${clip} return o;
}`;

export class JellyRender {
  constructor(g, sim) {
    this.g = g; this.sim = sim;
    this.cam = new Block(g, 'jCam', CAM_FLOATS); this.J = new Block(g, 'jR', 12 + 32 + 4);
    const uc = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    const t = (n, s, f = 'rgba16float') => g.texture(n, [s, s], f, uc).createView();
    this.lf = t('lf', LMS, 'rgba32float'); this.lb = t('lb', LMS, 'rgba32float'); this.lt = t('lt', LMS, 'rgba32float'); this.ld = t('ld', LMS, 'depth32float');
    this.ca = t('ca', CMS); this.ca2 = t('ca2', CMS); this.ao = t('ao', AOS); this.ao1 = t('ao1', AOS); this.ao2 = t('ao2', AOS); this.aod = t('aod', AOS, 'depth32float');
    this.kernels();
  }

  setMaterials(layout, cx = 0, cz = 0) {
    const KEY = [-0.4368, 0.8037, -0.4019], n = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); }, cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const lu = n(cr([0, 1, 0], KEY)), lv = cr(KEY, lu), f = this.J.f;
    f.set([cx, 0.10, cz, 0, ...lu, 0, ...lv, 0], 0);
    f[44] = layout.length;
    layout.forEach((L, i) => { const m = PALETTE[L.color]; f.set([...m.sa, m.ss, ...m.tint, 0], 12 + i * 8); });
    this.J.flush();
  }

  kernels() {
    const g = this.g, s = this.sim, C = U(this.cam.buf, 'Cam'), J = U(this.J.buf, 'JR'), smp = SAMP(g.linear);
    const geo = { C, J, faces: R(s.faces, 'array<u32>'), tet: R(s.tet, 'array<vec4u>'), sm: R(s.smooth, 'array<vec4f>'), nrm: R(s.nrm, 'array<i32>'), pos: R(s.pos, 'array<vec4f>') };
    const balls = R(s.ball, `array<JBall, ${MAXJB}>`), stat = R(s.stat, 'array<i32>');
    const lclip = `let l = lproj(x, J); o.p = vec4f(l.xy, clamp(l.z / LD * 0.5 + 0.5, 0.0, 1.0), 1.0);`;
    const dl = (cmp) => ({ format: 'depth32float', depthWriteEnabled: true, depthCompare: cmp });
    const lfs = (sg) => `@fragment fn fs(o: GO) -> @location(0) vec4f { if (dot(o.ng, KEY) * ${sg} <= 0.0 || shut(o)) { discard; } return vec4f(normalize(o.n), lproj(o.x, J).z); }`;
    this.kLf = g.render('jr.lf', geo, geoVS(lclip) + lfs('1.0'), { targets: [{ format: 'rgba32float' }], depth: dl('less') }, common);
    this.kLb = g.render('jr.lb', geo, geoVS(lclip) + lfs('-1.0'), { targets: [{ format: 'rgba32float' }], depth: dl('greater') }, common);
    const one = { srcFactor: 'one', dstFactor: 'one' };
    this.kLt = g.render('jr.lt', geo, geoVS(lclip) + `@fragment fn fs(o: GO) -> @location(0) vec4f { let z = lproj(o.x, J).z * -sign(dot(o.ng, KEY)); let m = J.mat[o.id & 7u]; return vec4f((m.sa.rgb + m.sa.w * 0.75) * z, z); }`, { targets: [{ format: 'rgba32float', blend: { color: one, alpha: one } }] }, common);
    this.kAo = g.render('jr.ao', geo, geoVS(`o.p = vec4f((x.x - J.c.x) / CR, -(x.z - J.c.z) / CR, clamp(x.y, 0.0, 1.0), 1.0);`) + `@fragment fn fs(o: GO) -> @location(0) vec4f { return vec4f(exp(-max(o.x.y, 0.0) / 0.030), 0.0, 0.0, 1.0); }`, { targets: [{ format: 'rgba16float' }], depth: dl('less') }, common);
    const bl = (src, ax) => g.render('jr.aob' + ax, { src: TEX(src), smp }, fullscreenVS + `@fragment fn fs(v: VO) -> @location(0) vec4f { var s = 0.0; var w = 0.0; for (var i = -12; i <= 12; i++) { let k = exp(-f32(i * i) / 60.0); s += textureSampleLevel(src, smp, v.uv + vec2f(${ax ? '0.0, f32(i)' : 'f32(i), 0.0'}) * 1.6 / ${AOS}.0, 0.0).x * k; w += k; } return vec4f(s / w, 0.0, 0.0, 1.0); }`, { targets: [{ format: 'rgba16float' }] });
    this.kAo1 = bl(this.ao, 0); this.kAo2 = bl(this.ao1, 1);

    // 光子：穿过果冻的光在台面的落点
    this.kPh = g.render('jr.ph', { J, lf: TEX(this.lf), lb: TEX(this.lb), balls, lt: TEX(this.lt) }, /* wgsl */`
      struct PO { @builtin(position) p: vec4f, @location(0) e: vec3f };
      fn tx(uv: vec2f) -> vec2i { return clamp(vec2i(uv * LMS), vec2i(0), vec2i(i32(LMS) - 1)); }
      @vertex fn vs(@builtin(vertex_index) vi: u32) -> PO {
        var o: PO; o.p = vec4f(-9.0, -9.0, 0.0, 1.0); o.e = vec3f(0.0);
        let j = f32(vi / ${PH}u); let uv = vec2f(f32(vi % ${PH}u) + fract(j * 0.618034), j + 0.5) / ${PH}.0;
        let a = textureLoad(lf, tx(uv), 0); if (dot(a.xyz, a.xyz) < 0.5) { return o; }
        let p0 = J.c.xyz + J.lu.xyz * (uv.x * 2.0 - 1.0) * LR + J.lv.xyz * (1.0 - uv.y * 2.0) * LR - KEY * a.w;
        for (var i = 0u; i < ${MAXJB}u; i++) { let b = balls[i]; if (b.on > 0.5 && isect(p0, KEY, b.p, b.r) > 0.0) { return o; } }
        let n1 = normalize(a.xyz); let ci = max(dot(KEY, n1), 0.02); let r1 = refract(-KEY, n1, 1.0 / IJ); var w = 1.0 - fresnelD(ci, 1.0 / IJ);
        var b = textureLoad(lb, tx(uv), 0); var t = max((b.w - a.w) / max(dot(r1, -KEY), 0.2), 0.0); var X = p0 + r1 * t;
        for (var k = 0; k < 2; k++) { let l = lproj(X, J); let b2 = textureLoad(lb, tx(luv(l)), 0); if (dot(b2.xyz, b2.xyz) < 0.5) { break; } b = b2; t = clamp(t + (b.w - l.z) / max(dot(r1, -KEY), 0.2), 0.0, 0.8); X = p0 + r1 * t; }
        let n2 = normalize(b.xyz); var r2 = refract(r1, -n2, IJ); if (dot(r2, r2) < 0.5) { r2 = r1; w *= 0.35; } else { w *= 1.0 - fresnelD(max(dot(r1, n2), 0.0), IJ); }
        var q = X; if (X.y > 0.002) { if (r2.y > -0.08) { return o; } let tt = X.y / -r2.y; q = X + r2 * tt; for (var i = 0u; i < ${MAXJB}u; i++) { let c = balls[i]; if (c.on > 0.5) { let h = isect(X, r2, c.p, c.r); if (h > 0.0 && h < tt) { return o; } } } }
        let cell = 2.0 * LR / ${PH}.0; let tex = 2.0 * CR / CMS; w *= cell * cell / (tex * tex * KEY.y);
        o.p = vec4f((q.x - J.c.x) / CR, -(q.z - J.c.z) / CR, 0.0, 1.0);
        let od = textureLoad(lt, tx(uv), 0); o.e = w * exp(-od.rgb / max(od.w, 1e-3) * t); return o;
      }
      @fragment fn fs(o: PO) -> @location(0) vec4f { return vec4f(o.e, 1.0); }`, { topology: 'point-list', targets: [{ format: 'rgba16float', blend: { color: one, alpha: one } }] }, common);
    this.kCb = g.render('jr.cb', { src: TEX(this.ca) }, fullscreenVS + `@fragment fn fs(v: VO) -> @location(0) vec4f { let q = vec2i(v.p.xy); var s = vec3f(0.0); var w = 0.0; for (var j = -3; j <= 3; j++) { for (var i = -3; i <= 3; i++) { let k = exp(-f32(i * i + j * j) * 0.20); s += textureLoad(src, clamp(q + vec2i(i, j), vec2i(0), vec2i(${CMS - 1})), 0).rgb * k; w += k; } } return vec4f(s / w, 1.0); }`, { targets: [{ format: 'rgba16float' }] });

    // ---------- 视图 ----------
    const d1 = g.texture('jd', [4, 4], 'rgba32float', GPUTextureUsage.TEXTURE_BINDING).createView();
    this.lit = { C, J, balls, stat, smp, lf: TEX(this.lf), lt: TEX(this.lt), ca: TEX(this.ca2), aoT: TEX(this.ao2) };
    this.kOp = g.render('jr.opaque', this.lit, fullscreenVS + sceneWGSL + /* wgsl */`
      struct FO { @location(0) c: vec4f, @location(1) d: vec4f };
      @fragment fn fs(v: VO) -> FO { let rd = camRay(C, v.p.xy); var o: FO; let h = hitScene(C.eye.xyz, rd); o.c = vec4f(shadeScene(C.eye.xyz, rd, h, true), 1.0); o.d = vec4f(select(h.x, 60.0, h.x > 60.0), 0.0, 0.0, 0.0); return o; }`, { targets: [{ format: 'rgba16float' }, { format: 'r32float' }] }, common);
    const vclip = 'o.p = C.vp * vec4f(x, 1.0);';
    const peel = (sg) => g.render('jr.peel' + sg, { ...geo, prev: TEX(d1, 'texture_2d<f32>', 'float'), opq: TEX(d1, 'texture_2d<f32>', 'float') }, geoVS(vclip) + /* wgsl */`
      struct FO { @location(0) n: vec4f, @location(1) d: vec4f };
      @fragment fn fs(o: GO) -> FO { let e = o.x - C.eye.xyz; let d = length(e); if (dot(o.ng, e) * ${sg} <= 0.0 || shut(o)) { discard; }
        let q = vec2i(o.p.xy); if (d <= textureLoad(prev, q, 0).x + 0.00015) { discard; } if (${sg} < 0.0 && d > textureLoad(opq, q, 0).x + 0.004) { discard; }
        var r: FO; r.n = vec4f(normalize(o.n), f32(o.id) + 1.0); r.d = vec4f(d, 0.0, 0.0, 0.0); return r; }`, { targets: [{ format: 'rgba16float' }, { format: 'r32float' }], depth: dl('less') }, common);
    this.kPf = peel('-1.0'); this.kPb = peel('1.0');
    this.kSh = g.render('jr.shade', { ...this.lit, col: TEX(d1), opq: TEX(d1), fn_: TEX(d1), fd: TEX(d1), bn: TEX(d1), bd: TEX(d1) }, fullscreenVS + sceneWGSL + jellyWGSL, { targets: [{ format: 'rgba16float' }] }, common);
  }

  resize(w, h) {
    const g = this.g, u = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    this.tex?.forEach((t) => t.destroy()); this.tex = []; this.w = w; this.h = h;
    const t = (n, f) => { const x = g.texture(n, [w, h], f, u); this.tex.push(x); return x.createView(); };
    this.col = [t('jc0', 'rgba16float'), t('jc1', 'rgba16float')]; this.opD = t('jod', 'r32float'); this.dep = t('jdep', 'depth32float');
    this.L = []; for (let i = 0; i < LAYERS; i++) this.L.push({ fn: t('fn' + i, 'rgba16float'), fd: t('fd' + i, 'r32float'), bn: t('bn' + i, 'rgba16float'), bd: t('bd' + i, 'r32float') });
    const zero = g.texture('z', [w, h], 'r32float', u); this.tex.push(zero); this.zero = zero.createView();
    this.L.forEach((l, i) => {
      l.gf = this.kPf.with({ prev: TEX(i ? this.L[i - 1].bd : this.zero), opq: TEX(this.opD) }); l.gb = this.kPb.with({ prev: TEX(l.fd), opq: TEX(this.opD) });
      l.sh = [0, 1].map((c) => this.kSh.with({ col: TEX(this.col[c]), opq: TEX(this.opD), fn_: TEX(l.fn), fd: TEX(l.fd), bn: TEX(l.bn), bd: TEX(l.bd) }));
    });
  }

  render(post, cam, { spp = 4, exposure = 1, fade = 1, target } = {}) {
    const g = this.g, s = this.sim, A = s.faceArgs;
    let e = g.device.createCommandEncoder();
    s.prepare(e);
    const pass = (views, depth, clear, fn, dclear = 1) => {
      const r = e.beginRenderPass({ colorAttachments: views.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: clear })), ...(depth ? { depthStencilAttachment: { view: depth, depthLoadOp: 'clear', depthClearValue: dclear, depthStoreOp: 'discard' } } : {}) });
      fn(r); r.end();
    };
    const Z = [0, 0, 0, 0];
    pass([this.lf], this.ld, Z, (r) => this.kLf.drawIndirect(r, A)); pass([this.lb], this.ld, Z, (r) => this.kLb.drawIndirect(r, A), 0);
    pass([this.lt], null, Z, (r) => this.kLt.drawIndirect(r, A)); pass([this.ao], this.aod, Z, (r) => this.kAo.drawIndirect(r, A));
    pass([this.ao1], null, Z, (r) => this.kAo1.draw(r, 3)); pass([this.ao2], null, Z, (r) => this.kAo2.draw(r, 3));
    pass([this.ca], null, Z, (r) => this.kPh.draw(r, PH * PH)); pass([this.ca2], null, Z, (r) => this.kCb.draw(r, 3));
    g.queue.submit([e.finish()]);
    post.begin(spp, exposure, fade);
    for (let i = 0; i < spp; i++) {
      writeCam(this.cam, cam, this.w, this.h, spp > 1 ? halton(i + 1, 2) - 0.5 : 0, spp > 1 ? halton(i + 1, 3) - 0.5 : 0, [i, spp, 0, 0]);
      e = g.device.createCommandEncoder();
      pass([this.col[0], this.opD], null, Z, (r) => this.kOp.draw(r, 3));
      if (i === 0) pass([this.zero], null, Z, () => {});
      const far = [0, 0, 0, 0];
      for (const l of this.L) { pass([l.fn, l.fd], this.dep, far, (r) => this.kPf.drawIndirect(r, A, 0, l.gf)); pass([l.bn, l.bd], this.dep, far, (r) => this.kPb.drawIndirect(r, A, 0, l.gb)); }
      let c = 0; for (let k = LAYERS - 1; k >= 0; k--) { pass([this.col[1 - c]], null, Z, (r) => this.kSh.draw(r, 3, 1, this.L[k].sh[c])); c = 1 - c; }
      post.add(e, this.col[c]);
      g.queue.submit([e.finish()]);
    }
    e = g.device.createCommandEncoder(); post.finish(e, target); g.queue.submit([e.finish()]);
  }
}

// 果冻配色：吸收系数（1/m）、散射系数、散射色
export const PALETTE = {
  raspberry: { sa: [1.3, 17.0, 10.0], ss: 2.6, tint: [1.0, 0.16, 0.20], css: '#e0324a' },
  amber: { sa: [0.9, 6.2, 27.0], ss: 2.4, tint: [1.0, 0.52, 0.09], css: '#f09a1c' },
  lime: { sa: [7.0, 1.7, 16.0], ss: 2.2, tint: [0.50, 0.80, 0.20], css: '#7cc63a' },
  berry: { sa: [7.5, 11.0, 1.8], ss: 2.4, tint: [0.36, 0.26, 0.95], css: '#6a5ae0' },
};

const sceneWGSL = /* wgsl */`
fn bodyBox(b: u32) -> array<vec3f, 2> { let o = b * 16u; let lo = vec3f(f32(stat[o + 4u]), f32(stat[o + 5u]), f32(stat[o + 6u])) / 10000.0; let hi = vec3f(f32(stat[o + 7u]), f32(stat[o + 8u]), f32(stat[o + 9u])) / 10000.0; return array<vec3f, 2>((lo + hi) * 0.5, (hi - lo) * 0.5); }
// 果冻的椭球代理，只用于钢球与台面的模糊反射
fn jellyProxy(ro: vec3f, rd: vec3f, soft: f32) -> vec4f {
  var c = vec3f(0.0); var a = 0.0;
  for (var b = 0u; b < u32(J.n.x); b++) { let B = bodyBox(b); if (B[1].x < 0.0) { continue; } let s = B[1] * 1.04 + 0.002; let o = (ro - B[0]) / s; let d = rd / s; let ld = length(d); let dn = d / ld; let tb = -dot(o, dn); if (tb < 0.0 && dot(o, o) > 1.0) { continue; }
    let m = length(o + dn * max(tb, 0.0)); var k = smoothstep(1.0 + soft, 1.0 - soft - 0.05, m); if (dot(o, o) < 1.0) { k = 0.6 * smoothstep(0.45, -0.35, rd.y); } let M = J.mat[b]; let h = sat((ro + rd * max(tb, 0.0) / ld).y / max(B[1].y * 2.0, 0.02));
    let col = M.tint.rgb * (0.20 + 0.42 * h) + exp(-M.sa.rgb * 0.10) * 0.10; c = mix(c, col, k); a = max(a, k); }
  return vec4f(c, a);
}
fn hitScene(ro: vec3f, rd: vec3f) -> vec2f {
  var r = vec2f(1e4, -1.0); if (rd.y < -1e-5) { let t = -ro.y / rd.y; if (t > 0.0) { r = vec2f(t, 0.0); } }
  for (var i = 0u; i < ${MAXJB}u; i++) { let b = balls[i]; if (b.on < 0.5) { continue; } let t = isect(ro, rd, b.p, b.r); if (t > 0.0 && t < r.x) { r = vec2f(t, f32(i) + 1.0); } }
  return r;
}
// 某点（在所有果冻之外）受到的主灯光：球的软阴影 × 果冻透射
fn jellyT(p: vec3f) -> vec4f {
  let l = lproj(p, J); let uv = luv(l); if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return vec4f(1.0, 1.0, 1.0, 0.0); }
  var T = vec3f(0.0); var m = 0.0; for (var i = 0; i < 9; i++) { let o = vec2f(f32(i % 3) - 1.0, f32(i / 3) - 1.0) * 2.2 / LMS; let f = textureSampleLevel(lf, smp, uv + o, 0.0); if (dot(f.xyz, f.xyz) < 0.3 || f.w > l.z - 0.002) { T += vec3f(1.0); continue; } let od = textureSampleLevel(lt, smp, uv + o, 0.0); T += exp(-max(od.rgb, vec3f(0.0))) * 0.85; m += 1.0; }
  return vec4f(T, m) / 9.0;
}
fn ballsShadow(p: vec3f, skip: f32) -> f32 { var s = 1.0; for (var i = 0u; i < ${MAXJB}u; i++) { let b = balls[i]; if (b.on < 0.5 || f32(i) == skip) { continue; } s *= sphShadow(p, KEY, b.p, b.r, 0.085); } return s; }
fn tableLight(p: vec3f) -> vec3f {
  let q = (p.xz - J.c.xz) / CR; let uv = q * 0.5 + 0.5; var L = vec3f(ballsShadow(p, -1.0));
  if (all(abs(q) < vec2f(1.0))) { let j = jellyT(p); let c = textureSampleLevel(ca, smp, uv, 0.0).rgb; L = L * (1.0 - j.w) + c + max(j.rgb - (1.0 - j.w), vec3f(0.0)) * 0.55 * ballsShadow(p, -1.0); }
  return KEYC * KEY.y * L;
}
fn tableAO(p: vec3f) -> f32 { let q = (p.xz - J.c.xz) / CR; var a = 1.0; if (all(abs(q) < vec2f(1.0))) { a -= 0.72 * textureSampleLevel(aoT, smp, q * 0.5 + 0.5, 0.0).x; } for (var i = 0u; i < ${MAXJB}u; i++) { let b = balls[i]; if (b.on > 0.5) { a *= sphAO(p, vec3f(0, 1, 0), b.p, b.r); } } return a; }
fn shadeTable(p: vec3f, rd: vec3f, ro: vec3f, refl: bool) -> vec3f {
  let alb = tableAlbedo(p.xz, 1.0); let ao = tableAO(p); var c = alb * (tableLight(p) + ambient(vec3f(0, 1, 0)) * ao);
  if (refl) {
    let r = vec3f(rd.x, -rd.y, rd.z); var e = env(r, 0.30) * mix(0.55, 1.0, ao); let j = jellyProxy(p, r, 0.22); e = mix(e, j.rgb, j.a);
    for (var i = 0u; i < ${MAXJB}u; i++) { let b = balls[i]; if (b.on < 0.5) { continue; } let o = b.p - p; let t = dot(o, r); if (t > 0.0) { let d = length(o - r * t); e = mix(e, vec3f(0.17, 0.18, 0.19), smoothstep(b.r + t * 0.10, b.r - t * 0.10 - 0.002, d)); } }
    c += e * fresnel(-rd.y, 0.038) * 0.9;
  }
  return fogTable(c, p - vec3f(J.c.x, 0.0, J.c.z), ro, rd, 1.0);
}
fn shadeSphere(i: u32, p: vec3f, rd: vec3f, deep: bool) -> vec3f {
  let b = balls[i]; let n = normalize(p - b.p); let l = qrot(qinv(b.q), n); var sh = ballsShadow(p, f32(i)); let jt = jellyT(p); let Lk = KEYC * sh * jt.rgb; let nl = max(dot(n, KEY), 0.0);
  let ao = 0.35 + 0.65 * smoothstep(-0.2, 1.2, n.y + p.y / b.r); let r = reflect(rd, n);
  var e = env(r, select(0.22, 0.045, b.s.x < 0.5));
  if (r.y < -0.02) { let t = -p.y / r.y; let q = p + r * t; let tc = tableAlbedo(q.xz, 1.0) * (tableLight(q) + ambient(vec3f(0, 1, 0)) * tableAO(q)); e = mix(e, tc, smoothstep(0.02, 0.10, -r.y) * exp(-t * 0.35)); }
  for (var k = 0u; k < ${MAXJB}u; k++) { let c = balls[k]; if (k == i || c.on < 0.5) { continue; } if (isect(p, r, c.p, c.r) > 0.0) { e = vec3f(0.20, 0.21, 0.22); } }
  let j = jellyProxy(p, r, 0.06); e = mix(e, j.rgb, j.a * 0.92);
  if (b.s.x < 0.5) {                                                    // 抛光钢
    let gr = smoothstep(0.012, 0.006, abs(abs(l.y) - 0.30)); let br = 0.94 + 0.06 * vnoise(vec3f(l.y * 160.0, atan2(l.z, l.x) * 2.0, 1.0)); let cap = smoothstep(0.985, 0.990, abs(l.y));
    let f0 = vec3f(0.57, 0.585, 0.60) * br * (1.0 - 0.78 * gr) * (1.0 - 0.55 * cap); let F = f0 + (1.0 - f0) * pow(1.0 - sat(dot(-rd, n)), 5.0);
    return e * F + Lk * nl * 0.035;
  }
  let g1 = vnoise(l * 26.0); let g2 = vnoise(l * 58.0 + 4.0); let g3 = vnoise(l * 120.0 + 9.0);      // 花岗岩
  var alb = mix(vec3f(0.17, 0.165, 0.165), vec3f(0.44, 0.425, 0.41), smoothstep(0.35, 0.62, g1 * 0.5 + g2 * 0.5)); alb = mix(alb, vec3f(0.045, 0.045, 0.05), smoothstep(0.62, 0.72, g3)); alb = mix(alb, vec3f(0.60, 0.50, 0.46), smoothstep(0.70, 0.80, g2) * 0.7);
  return alb * (Lk * nl + ambient(n) * ao * 1.1) + e * fresnel(dot(-rd, n), 0.045);
}
fn shadeScene(ro: vec3f, rd: vec3f, h: vec2f, refl: bool) -> vec3f {
  if (h.y < 0.0) { return backdrop(rd); } let p = ro + rd * h.x; if (h.y < 0.5) { return shadeTable(p, rd, ro, refl); } return shadeSphere(u32(h.y - 0.5), p, rd, refl);
}
`;

const jellyWGSL = /* wgsl */`
fn seen(X: vec3f, r2: vec3f, dl: f32, uvBase: vec2f, jit: f32) -> vec3f {          // 折射光线看到的场景：优先取屏幕上更深层的合成结果
  let h = hitScene(X + r2 * 0.0006, r2); let far = h.x > 50.0; let Q = X + r2 * select(h.x, 6.0, far);
  let s = project(C, Q); let uv = s.xy;
  if (s.z > 0.05 && all(uv > vec2f(0.002)) && all(uv < vec2f(0.998))) {
    let q = vec2i(uv * C.res.xy); let od = textureLoad(opq, q, 0).x; let dq = length(Q - C.eye.xyz);
    if (od > dl - 0.004 && (abs(od - dq) < 0.03 + 0.03 * dq || far)) { return textureSampleLevel(col, smp, uv, 0.0).rgb; }
  }
  return shadeScene(X, r2, h, false);
}
@fragment fn fs(v: VO) -> @location(0) vec4f {
  let q = vec2i(v.p.xy); let base = textureLoad(col, q, 0); let F0 = textureLoad(fn_, q, 0); let d0 = textureLoad(fd, q, 0).x;
  if (d0 <= 0.0 || F0.w < 0.5) { return base; }
  let rd = camRay(C, v.p.xy); let P = C.eye.xyz + rd * d0; let idr = u32(F0.w - 0.5); let id = idr & 7u; let crack = idr >= 8u; let M = J.mat[id];
  let rj = hash33(vec3f(v.p.xy, C.ex.x * 7.0 + 1.0));
  var N = normalize(F0.xyz); if (crack) { let b = P * 210.0; N = normalize(N + (vec3f(vnoise(b), vnoise(b + 11.0), vnoise(b + 23.0)) - 0.5) * 0.16); } else { let b = P * 46.0; N = normalize(N + (vec3f(vnoise(b), vnoise(b + 11.0), vnoise(b + 23.0)) - 0.5) * 0.030); }
  if (dot(N, rd) > -0.02) { N = normalize(N - rd * (dot(N, rd) + 0.02)); }
  let ci = dot(-rd, N); let F = fresnelD(ci, 1.0 / IJ); let r1 = refract(rd, N, 1.0 / IJ);
  // 出射点：背面层深度沿折射方向迭代
  var B = textureLoad(bn, q, 0); var bdv = textureLoad(bd, q, 0).x; if (bdv <= 0.0) { bdv = d0 + 0.01; B = vec4f(rd, 0.0); }
  var t = max(bdv - d0, 0.0005); var X = P + r1 * t; 
  for (var k = 0; k < 3; k++) { let s = project(C, X); let qq = vec2i(s.xy * C.res.xy); if (any(qq < vec2i(0)) || any(qq >= vec2i(C.res.xy))) { break; } let bb = textureLoad(bd, qq, 0).x; if (bb <= 0.0) { t *= 0.86; X = P + r1 * t; continue; } let dx = length(X - C.eye.xyz); t = clamp(t + (bb - dx) * 0.9, 0.0004, 0.9); X = P + r1 * t; B = textureLoad(bn, qq, 0); }
  if (X.y < 0.0) { t *= max(P.y, 0.0002) / max(P.y - X.y, 1e-4); X = P + r1 * t; B = vec4f(0.0, -1.0, 0.0, 1.0); }
  // 嵌在果冻里的球先被光线碰到
  var hb = -1.0; for (var i = 0u; i < ${MAXJB}u; i++) { let b = balls[i]; if (b.on < 0.5) { continue; } let h = isect(P + r1 * 0.0005, r1, b.p, b.r); if (h > 0.0 && h < t + 0.004) { t = h; hb = f32(i); X = P + r1 * t; } }
  let sa = M.sa.rgb; let ss = M.sa.w;
  var bg = vec3f(0.0); var spark = vec3f(0.0);
  if (hb >= 0.0) { bg = shadeSphere(u32(hb), X, r1, false); }
  else {
    var Nb = normalize(B.xyz); if (dot(Nb, r1) < 0.0) { Nb = -Nb; } if (B.w > 8.5) { let b = X * 210.0; Nb = normalize(Nb + (vec3f(vnoise(b), vnoise(b + 11.0), vnoise(b + 23.0)) - 0.5) * 0.16); }
    let c2 = max(dot(Nb, r1), 0.0); let F2 = fresnelD(c2, IJ); let onTable = X.y < 0.0015;
    if (onTable) { bg = shadeScene(X + vec3f(0.0, 0.0006, 0.0), vec3f(r1.x, min(r1.y, -0.05), r1.z), vec2f(0.0, 0.0), false) * 0.94; }
    else {
      let r3 = reflect(r1, -Nb);                                        // 内反射支路：给出背面亮纹
      var c3 = vec3f(0.0); { let h = hitScene(X, r3); if (h.y >= 0.0) { c3 = shadeScene(X, r3, h, false); } else { c3 = env(r3, 0.06); } let L3 = 0.045 + 0.4 * t; c3 *= exp(-sa * L3); }
      if (F2 < 0.999) { bg = seen(X, refract(r1, -Nb, IJ), d0, v.uv, rj.x) * (1.0 - F2); }
      bg += c3 * F2;
    }
  }
  let T = exp(-(sa + ss * 0.55) * t);
  // 单次散射：每个采样点到主灯的果冻内行程取自灯光空间
  var S = vec3f(0.0); let ns = 10; let dt = t / f32(ns);
  for (var i = 0; i < ns; i++) { let ti = (f32(i) + rj.y) * dt; let x = P + r1 * ti; let l = lproj(x, J); let uv = luv(l); let f = textureSampleLevel(lf, smp, uv, 0.0); let din = select(0.0, max(l.z - f.w, 0.0), dot(f.xyz, f.xyz) > 0.3);
    let sh = ballsShadow(x, -1.0); let Lk = KEYC * exp(-(sa * 0.80 + ss * 0.30) * din) * sh; let amb = (ambient(vec3f(0, 1, 0)) * exp(-(sa * 0.5 + 0.8) * 0.035) + vec3f(0.05)) * 1.1;
    S += (Lk * 0.55 + amb) * exp(-(sa + ss * 0.4) * ti) * dt * ss; }
  S *= M.tint.rgb * 0.92;
  // 表面反射与贴表散射
  let R = reflect(rd, N); var e = env(R, select(0.035, 0.42, crack)); if (R.y < 0.0) { let h = -P.y / R.y; let Q = P + R * h; let tc = tableAlbedo(Q.xz, 1.0) * (tableLight(Q) + ambient(vec3f(0, 1, 0)) * tableAO(Q)); e = mix(e, tc, smoothstep(0.0, 0.12, -R.y)); }
  for (var i = 0u; i < ${MAXJB}u; i++) { let b = balls[i]; if (b.on > 0.5 && isect(P, R, b.p, b.r) > 0.0) { e = vec3f(0.20, 0.21, 0.22); } }
  let sh0 = ballsShadow(P + N * 0.001, -1.0); let lp = lproj(P, J); let lfv = textureSampleLevel(lf, smp, luv(lp), 0.0); let dn = select(0.0, max(lp.z - lfv.w, 0.0), dot(lfv.xyz, lfv.xyz) > 0.3);
  let wrap = sat((dot(N, KEY) + 0.35) / 1.35); let surf = M.tint.rgb * (KEYC * wrap * sh0 * exp(-sa * dn * 0.6) * 0.050 + ambient(N) * 0.075) * select(1.0, 2.6, crack);
  var c = (1.0 - F) * (bg * T + S + surf) + F * e;
  if (crack) { c = mix(c, M.tint.rgb * (KEYC * wrap * 0.26 + ambient(N) * 0.55) + vec3f(0.02), 0.22); }
  return vec4f(c, 1.0);
}
`;
