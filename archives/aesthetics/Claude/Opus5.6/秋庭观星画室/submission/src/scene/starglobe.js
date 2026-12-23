// 观星球：雕花基座、多环相套的黄铜浑天仪、悬在环心的发光星球
import { THREE, shader, U, ENV, COMMON, FXHEAD, ADD, uber } from '../core/materials.js';
import { PAT } from '../core/geo.js';
import { Rng, TAU, lerp, clamp, smooth, spline, hash1 } from '../core/util.js';
import { FLOOR as FL } from './layout.js';
import { star, arcPts } from './kit.js';

export const G = [-8.6, 2.67, -4.7];
export const PERIOD = 48;               // 每 48 秒各环回到同一平面
export const alignAt = (t, off = 0) => { const k = Math.round((t - off) / PERIOD); return t - off - k * PERIOD; };   // 距最近一次合璧的秒数（带符号）
const BR = '#d9a441', BD = '#b67f31', BL = '#efc768';

export function buildStarGlobe(ctx) {
  const b = ctx.batch('inside', { reflect: 0 }), [X, Y, Z] = G, y0 = FL;
  // —— 基座 ——
  b.save().T(X, y0, Z);
  b.mat(PAT.wood, '#6d3f2a', { par: 0.35 }); b.lathe([[0, 0.0], [0.60, 0.0], [0.60, 0.05], [0.56, 0.075], [0.56, 0.12], [0.50, 0.14], [0.47, 0.19]], 8);
  b.mat(PAT.wood, '#7d4a31', { par: 0.35 }); b.lathe([[0.47, 0.19], [0.44, 0.21], [0.30, 0.24], [0.235, 0.30], [0.225, 0.36], [0.27, 0.42], [0.31, 0.50], [0.29, 0.58], [0.20, 0.645], [0.155, 0.70], [0.15, 0.76], [0.21, 0.80], [0.25, 0.835], [0.25, 0.865], [0, 0.87]], 32);
  b.mat(PAT.metal, BD, { par: 0.5 }); for (const [r, y] of [[0.475, 0.19], [0.232, 0.33], [0.158, 0.73], [0.252, 0.85]]) { b.save().T(0, y, 0); b.torus(r, 0.013, 40, 8); b.restore(); }
  // 莲瓣与卷草浮雕
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; b.save().RY(a).T(0, 0.405, 0.285).RX(-0.30); b.mat(PAT.wood, i % 2 ? '#8d5738' : '#955e3d', { par: 0.4 }); b.surf(6, 8, (u, v) => { const w = 0.062 * Math.sin(Math.PI * Math.pow(v, 0.7)) + 0.004, x = (u - 0.5) * 2; return [x * w, v * 0.20, 0.022 * (1 - x * x) * Math.sin(Math.PI * v) + 0.012 * v]; }); b.restore(); }
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.3927; b.save().RY(a).T(0, 0.095, 0.535); b.mat(PAT.metal, BR, { par: 0.5 }); b.tube(spline([[-0.15, -0.01, 0], [-0.10, 0.016, 0.004], [-0.045, -0.008, 0.004], [0, 0.018, 0.008], [0.045, -0.008, 0.004], [0.10, 0.016, 0.004], [0.15, -0.01, 0]], 20), 0.0055, 5); b.plate(star(0.019, 0.008), 0.018); b.restore(); }
  // 四条托臂
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + Math.PI / 4; b.save().RY(a); b.mat(PAT.metal, BD, { par: 0.55 }); const p = spline([[0, 0.84, 0.14], [0, 0.90, 0.36], [0, 1.06, 0.56], [0, 1.24, 0.70], [0, 1.46, 0.84], [0, 1.675, 0.955]], 26); b.tube(p, (t) => lerp(0.030, 0.017, t), 9, { flat: [0.8, 1.25] }); b.tube(spline([[0, 0.93, 0.42], [0, 1.02, 0.32], [0, 1.12, 0.34], [0, 1.13, 0.42], [0, 1.07, 0.43]], 16), (t) => 0.014 * (1 - t * 0.5), 6); b.sph(0, 1.13, 0.40, 0.018, 0.018, 0.018, 8); b.restore(); }
  // 固定的地平环与子午环
  b.save().T(0, Y - y0, 0); ring(b, 0.965, 0.030, 0.075, 'flat'); b.save().RX(Math.PI / 2).RZ(0.0); ring(b, 0.905, 0.045, 0.020, 'band'); b.restore();
  b.mat(PAT.metal, BD, { par: 0.5 }); b.cyl(0, 0.90, 0, 0.022, 0.010, 0.10, 10); b.sph(0, 1.02, 0, 0.026, 0.026, 0.026, 12); b.save().T(0, 1.09, 0); b.plate(star(0.055, 0.022), 0.012); b.restore(); b.restore();
  b.restore();

  // —— 转动的环 ——
  const grp = ctx.group(X, Y, Z), tilt = ctx.group(0, 0, 0, grp); tilt.rotation.set(0.42, 0.25, 0.10);
  const defs = [[0.835, 0.055, 0.018, 3, 0.0, 'band'], [0.745, 0.050, 0.016, -4, 1.1, 'band'], [0.655, 0.050, 0.015, 5, 2.1, 'band'], [0.565, 0.020, 0.042, -2, 2.8, 'flat']], rings = [];
  for (const [R, w, th, n, ax, kind] of defs) { const m = ctx.dyn((q) => { ring(q, R, w, th, kind, n); q.mat(PAT.metal, BD, { par: 0.5 }); for (const s of [1, -1]) { q.save().RY(-ax); q.rod([s * (R + 0.002), 0, 0], [s * (R + 0.055), 0, 0], 0.011, 0.011, 8); q.sph(s * (R + 0.03), 0, 0, 0.019, 0.019, 0.019, 10); q.restore(); } }, { parent: tilt }); rings.push({ m, n, axis: new THREE.Vector3(Math.cos(ax), 0, Math.sin(ax)) }); }
  // —— 星球 ——
  const oU = { uFlash: { value: 0 }, uPulse: { value: 1 } };
  const orbM = shader({ uniforms: oU, vertexShader: `${ENV} uniform mat4 uVM; out vec3 vL; out vec3 vN; out vec3 vP; void main(){ vL = position; vec4 w = modelMatrix*vec4(position, 1.0); vP = w.xyz; vN = mat3(modelMatrix)*normal; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${ENV}${COMMON} in vec3 vL; in vec3 vN; in vec3 vP; layout(location=0) out vec4 oC; layout(location=1) out vec4 oG; uniform float uFlash, uPulse; uniform mat4 uViewM;
      void main(){ vec3 n = normalize(vL), N = normalize(vN), V = normalize(uEye - vP); float a = atan(n.z, n.x)/6.28318, f = dot(N, V);
        vec2 q = vec2(a*2.0 + n.y*0.45, n.y*0.62); float w = texture(uBrush, q*0.5 + vec2(uTime*0.010, 0.0)).r, s = texture(uBrush, q + vec2(uTime*0.022, w*0.30)).r, k = texture(uBrush, q*vec2(1.0,2.2) - vec2(uTime*0.016, w*0.22)).r;
        float e = s*0.62 + k*0.38; vec3 c = mix(vec3(0.20,0.42,0.94), vec3(0.34,0.72,1.05), smoothstep(0.36,0.40,e)); c = mix(c, vec3(0.74,0.95,1.12), smoothstep(0.55,0.58,e)); c = mix(c, vec3(1.18,1.04,0.70), smoothstep(0.70,0.73,e));
        float line = smoothstep(0.030, 0.010, abs(fract(e*5.0 + uTime*0.03) - 0.5)); c += vec3(0.5,0.55,0.45)*line*0.55;
        c = mix(c, vec3(0.80,0.97,1.18), smoothstep(0.52, 0.10, f)*0.75); c = mix(c, vec3(1.10,1.08,0.98), smoothstep(0.84,0.97,f)*0.22);
        c *= 0.80 + 0.10*uPulse + 0.20*uFlash; oC = vec4(c, 0.0); oG = vec4(octE(normalize(mat3(uViewM)*N)), 0.9, 0.35); }` });
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.27, 48, 32), orbM); orb.userData = { reflect: 2, depth: false }; grp.add(orb);
  // 小星体
  const bodies = [[0.365, 0.030, '#f2c25a', 9, 0.5, 0.2], [0.450, 0.024, '#e88a5c', -13, -0.7, 0.9], [1.045, 0.050, '#8fc3ee', 21, 0.35, 0.4], [1.150, 0.034, '#f5dc94', -29, -0.28, 2.2], [1.265, 0.060, '#c9b2ea', 37, 0.22, 1.2]];
  const sat = bodies.map(([R, s, c, P, inc, ph], i) => { const m = ctx.dyn((q) => { q.mat(PAT.glaze, c, { par: 0.6, emi: 0.42 }); q.sph(0, 0, 0, s, s, s, 16); if (i === 4) { q.mat(PAT.metal, BL, { par: 0.5 }); q.save().RX(0.4); q.hoop(s * 1.75, 0.003, s * 0.55, 40); q.restore(); } }, { parent: grp }); return { m, R, P, inc, ph }; });

  ctx.anim.push((t, env) => {
    const off = env.alignOffset ?? 21, d = alignAt(t, off), fl = Math.exp(-(d * d) / 0.32) + 0.55 * smooth(0, 0.3, d) * Math.exp(-Math.max(0, d) * 0.9);
    rings.forEach(({ m, n, axis }) => m.quaternion.setFromAxisAngle(axis, ((t - off) / PERIOD) * Math.PI * n));
    for (const s of sat) { const a = s.ph + (t / s.P) * TAU, c = Math.cos(a) * s.R, z = Math.sin(a) * s.R; s.m.position.set(c, z * Math.sin(s.inc), z * Math.cos(s.inc)); s.m.rotation.y = t * 0.5; }
    orb.rotation.set(0.3, t * 0.12, 0);
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.62) * 0.7 + 0.15 * Math.sin(t * 1.7), dim = env.shade(G[0], 2.4, G[2]);
    oU.uPulse.value = pulse; oU.uFlash.value = fl;
    U.uGlobe.value.set(X, Y, Z, 0.40 + 0.09 * pulse + 0.42 * dim + 0.55 * fl);
    const M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.42 + 0.10 * Math.sin(t * 0.021), t * 0.020, 0.10)); U.uStarM.value.setFromMatrix4(M.transpose());
    U.uStarI.value.set(0.40 + 0.72 * dim + 0.45 * fl, 0);
    ctx.refs.globe = { flash: fl, d, dim, pulse };
  });
  buildAura(ctx);
  instruments(b);
}

// 刻着刻度与星座的环。kind=band 时带面朝外；flat 时带面朝上
function ring(b, R, w, t, kind, seed = 1) {
  const r = new Rng(seed * 7 + 40); b.mat(PAT.metal, BR, { par: 0.6, line: 0.9 });
  b.hoop(R, kind === 'band' ? w : w * 0.55, t, 96);
  b.mat(PAT.metal, BL, { par: 0.7, line: 0.5 });
  if (kind === 'band') {
    for (const y of [-w / 2, w / 2]) { b.save().T(0, y, 0); b.torus(R + t * 0.5, 0.0045, 84, 5); b.restore(); }
    b.mat(PAT.plain, '#6b4418', { line: 0 }); for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU, h = i % 6 ? w * 0.18 : w * 0.40; b.save().RY(-a).T(R + t / 2 + 0.0008, w * 0.5 - h * 0.5 - 0.005, 0); b.box(0, 0, 0, 0.0012, h, i % 6 ? 0.0022 : 0.0036); b.restore(); }
    for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * TAU; let px = null; for (let k = 0; k < 4; k++) { const aa = a + (k - 1.5) * 0.085, y = -w * 0.12 + r.s(w * 0.20), p = [Math.cos(aa) * (R + t / 2 + 0.002), y, Math.sin(aa) * (R + t / 2 + 0.002)]; b.mat(PAT.metal, '#fff0b8', { par: 0.8, line: 0 }); b.sph(...p, 0.0052, 0.0052, 0.0052, 6); if (px) { b.mat(PAT.plain, '#6b4418', { line: 0 }); b.rod(px, p, 0.0011, 0.0011, 3, false); } px = p; } }
  } else {
    for (const q of [-t / 2, t / 2]) b.torus(R + q, w * 0.36, 90, 6);
    b.mat(PAT.plain, '#6b4418', { line: 0 }); for (let i = 0; i < 90; i++) { const a = (i / 90) * TAU, h = i % 5 ? t * 0.28 : t * 0.55; b.save().RY(-a).T(R + t * 0.5 - h * 0.5 - 0.004, w * 0.28, 0); b.box(0, 0, 0, h, 0.0012, i % 5 ? 0.0024 : 0.004); b.restore(); }
    b.mat(PAT.metal, '#fff0b8', { par: 0.8, line: 0.4 }); for (let i = 0; i < 12; i++) { b.save().RY(-(i / 12) * TAU).T(R - t * 0.22, w * 0.285, 0).RX(-Math.PI / 2); b.plate(star(0.013, 0.0055, 5), 0.003); b.restore(); }
  }
}

// 光晕、浮着的光点、合璧时散开的一圈光
function buildAura(ctx) {
  const [X, Y, Z] = G, r = new Rng(88);
  // 光晕：三级台阶的圆
  const hm = shader({ vertexShader: `out vec2 vQ; uniform vec3 uC; uniform float uS; void main(){ vQ = position.xy; vec4 v = viewMatrix*vec4(uC, 1.0); v.xy += position.xy*uS; gl_Position = projectionMatrix*v; }`,
    fragmentShader: `${FXHEAD} in vec2 vQ; uniform float uK, uS; uniform vec3 uC; void main(){ float d = length(vQ), j = texture(uBrush, vQ*0.35 + uTime*0.004).r - 0.5; d += j*0.05; float a = smoothstep(1.0,0.96,d)*0.13 + smoothstep(0.70,0.66,d)*0.15 + smoothstep(0.44,0.40,d)*0.20 + 0.25*exp(-d*d*9.0); float z = distance(uEye, uC); a *= smoothstep(-0.9, 0.3, sceneZ() - z + 0.6)*mix(0.12, 1.0, smoothstep(0.20, 0.29, length(vQ)*uS)); vec3 c = mix(vec3(0.30,0.56,1.0), vec3(0.95,0.93,0.80), smoothstep(0.52,0.10,d)); o = vec4(c*a*uK, 0.0); }`,
    uniforms: { ...ctx.pipe.fxU, uC: { value: new THREE.Vector3(X, Y, Z) }, uS: { value: 1.35 }, uK: { value: 0.6 } }, ...ADD });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), hm); halo.frustumCulled = false; halo.renderOrder = 5; ctx.fx.add(halo);
  // 光点
  const N = 150, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const a = new Float32Array(N * 4), c = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) { const burst = i >= 70; a.set([burst ? ((i - 70) / 80) * TAU + r.s(0.05) : r.r(TAU), burst ? r.s(0.10) : r.s(0.85), burst ? r.r(0.85, 1.1) : r.r(0.42, 1.55), r.f()], i * 4); c.set([burst ? 1 : 0, r.r(0.6, 1.25), r.chance(0.4) ? 1 : 0, r.s(0.05)], i * 4); }
  g.setAttribute('iP', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iQ', new THREE.InstancedBufferAttribute(c, 4)); g.instanceCount = N;
  const pm = shader({ uniforms: { ...ctx.pipe.fxU, uC: { value: new THREE.Vector3(X, Y, Z) }, uD: { value: 0 }, uK: { value: 1 }, uTM: { value: new THREE.Matrix3() } },
    vertexShader: `${ENV} in vec4 iP; in vec4 iQ; uniform vec3 uC, uEye; uniform float uD, uK; uniform mat3 uTM; out vec2 vQ; out float vA; out float vW; out float vZ;
      void main(){ vec3 p; float s = 0.020*iQ.y; vQ = position.xy; vW = iQ.z;
        if (iQ.x < 0.5){ float a = iP.x + uTime*(0.035 + 0.06*iP.w)*(iP.w > 0.5 ? 1.0 : -1.0); float R = iP.z + 0.05*sin(uTime*0.3 + iP.w*40.0); p = vec3(cos(a)*R, iP.y + 0.10*sin(uTime*0.42 + iP.w*31.0), sin(a)*R); vA = (0.35 + 0.65*pow(0.5 + 0.5*sin(uTime*(0.9 + iP.w) + iP.w*50.0), 2.0))*uK; }
        else { float d = max(uD, 0.0), R = 0.34 + 2.3*(1.0 - exp(-d*0.85))*iP.z; p = uTM*vec3(cos(iP.x)*R, iQ.w*(1.0 + d) + 0.05*d*sin(iP.w*20.0 + d*2.0), sin(iP.x)*R); vA = step(0.0, uD)*smoothstep(0.0, 0.15, uD)*(1.0 - smoothstep(1.2, 3.4, uD + iP.w*0.8)); s *= 1.5; }
        vec4 v = viewMatrix*vec4(uC + p, 1.0); vZ = -v.z; v.xy += position.xy*s*2.2; gl_Position = projectionMatrix*v; if (vA < 0.01) gl_Position = vec4(2.0,2.0,2.0,1.0); }`,
    fragmentShader: `${FXHEAD} in vec2 vQ; in float vA; in float vW; in float vZ; void main(){ if (sceneZ() < vZ) discard; vec2 q = abs(vQ); float d = q.x + q.y + 5.0*q.x*q.y; float c = smoothstep(0.62, 0.50, d) + 0.35*smoothstep(1.0, 0.3, length(vQ)); vec3 k = mix(vec3(0.62,0.86,1.15), vec3(1.15,0.96,0.60), vW); o = vec4(k*c*vA*0.95, 0.0); }`,
    ...ADD });
  const pts = new THREE.Mesh(g, pm); pts.frustumCulled = false; pts.renderOrder = 6; ctx.fx.add(pts);
  const tm = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.42, 0.25, 0.10)); pm.uniforms.uTM.value.setFromMatrix4(tm);
  ctx.anim.push(() => { const q = ctx.refs.globe; hm.uniforms.uK.value = 0.62 + 0.16 * q.pulse + 0.30 * q.dim + 0.42 * q.flash; hm.uniforms.uS.value = 1.30 + 0.30 * q.flash; pm.uniforms.uD.value = q.d > -0.2 && q.d < 5 ? q.d : -1; pm.uniforms.uK.value = 0.72 + 0.4 * q.dim; });
}

// 基座旁的观测仪器：星盘、沙漏、六分仪
function instruments(b) {
  const y = FL + 0.003;
  // 垫布
  b.mat(PAT.cloth, '#3c4f7a', { line: 0.7 }); b.save().T(-7.62, y + 0.004, -4.22).RY(-0.35); b.surf(14, 10, (u, v) => [(u - 0.5) * 0.92, 0.006 + 0.010 * Math.sin(u * 9 + v * 4) * Math.sin(v * 7), (v - 0.5) * 0.62], { us: 0.9, vs: 0.6 }); b.mat(PAT.cloth, '#d8b25a', { line: 0 }); for (const s of [-1, 1]) b.box(0, 0.014, s * 0.285, 0.88, 0.004, 0.012); b.restore();
  // 星盘（靠在基座上）
  b.save().T(-7.86, y + 0.012, -4.40).RY(0.95).RX(-0.30); b.save().T(0, 0.165, 0).RX(Math.PI / 2); b.mat(PAT.metal, BR, { par: 0.6 }); b.hoop(0.150, 0.020, 0.016, 56); b.mat(PAT.metal, BD, { par: 0.4 }); b.cyl(0, -0.006, 0, 0.145, 0.145, 0.008, 48); b.mat(PAT.metal, BL, { par: 0.7 }); b.save().T(0.028, 0.008, 0.012); b.hoop(0.088, 0.005, 0.010, 40); b.restore(); b.save().T(0, 0.008, 0); b.hoop(0.120, 0.005, 0.005, 40); for (let i = 0; i < 7; i++) { const a = i * 0.9; b.save().RY(a).T(0.06 + (i % 3) * 0.022, 0.002, 0).RX(-Math.PI / 2); b.plate([[0, 0.012], [0.026, 0], [0, -0.012], [0.006, 0]], 0.004); b.restore(); } b.save().RY(0.6); b.box(0, 0.010, 0, 0.27, 0.005, 0.016); b.restore(); b.cyl(0, 0, 0, 0.012, 0.010, 0.022, 12); b.restore(); b.mat(PAT.plain, '#6b4418', { line: 0 }); for (let i = 0; i < 36; i++) { b.save().RY((i / 36) * TAU).T(0.150, 0.0105, 0); b.box(0, 0, 0, i % 3 ? 0.007 : 0.013, 0.001, 0.0022); b.restore(); } b.restore(); b.save().T(0, 0.335, 0); b.mat(PAT.metal, BR, { par: 0.6 }); b.save().RX(Math.PI / 2); b.torus(0.022, 0.0045, 20, 6); b.restore(); b.restore(); b.restore();
  // 沙漏
  b.save().T(-7.40, y + 0.012, -4.42); b.mat(PAT.wood, '#7a4630', { par: 0.4 }); for (const h of [0, 0.215]) b.lathe([[0, h], [0.066, h], [0.070, h + 0.008], [0.066, h + 0.018], [0, h + 0.018]], 20); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.5; b.mat(PAT.metal, BD, { par: 0.5 }); b.rod([Math.cos(a) * 0.055, 0.016, Math.sin(a) * 0.055], [Math.cos(a) * 0.055, 0.217, Math.sin(a) * 0.055], 0.0055, 0.0055, 8); }
  b.mat(PAT.glaze, '#e6f2f4', { par: 0.9, line: 0.8 }); b.lathe([[0.012, 0.022], [0.040, 0.030], [0.046, 0.055], [0.034, 0.088], [0.006, 0.117], [0.034, 0.146], [0.046, 0.180], [0.040, 0.205], [0.012, 0.212]], 22); b.mat(PAT.plain, '#efc36a', { line: 0.4 }); b.lathe([[0.0475, 0.030], [0.0480, 0.058], [0.036, 0.072], [0, 0.080]], 20); b.lathe([[0.0, 0.124], [0.020, 0.134], [0.0360, 0.147], [0.0, 0.151]], 18); b.restore();
  // 六分仪
  b.save().T(-7.60, y + 0.020, -3.98).RY(-0.5); b.save().RX(-Math.PI / 2).RX(0.14); b.mat(PAT.metal, BR, { par: 0.6 }); const R = 0.26, a0 = -Math.PI / 2 - 0.55, a1 = -Math.PI / 2 + 0.55; const O = [0, 0.15]; const P = (a, r) => [O[0] + Math.cos(a) * r, O[1] + Math.sin(a) * r];
  b.plate([...arcPts(0, 0.15, R, a0, a1, 14), ...arcPts(0, 0.15, R - 0.034, a1, a0, 14)], 0.010); for (const a of [a0 + 0.03, a1 - 0.03]) b.rod([O[0], O[1], 0], [...P(a, R - 0.02), 0], 0.0075, 0.0075, 7); b.rod([...P(a0 + 0.05, 0.15), 0], [...P(a1 - 0.05, 0.15), 0], 0.006, 0.006, 6); b.mat(PAT.plain, '#6b4418', { line: 0 }); for (let i = 0; i <= 24; i++) { const a = lerp(a0 + 0.02, a1 - 0.02, i / 24), p = P(a, R - 0.008); b.save().T(p[0], p[1], 0.0058).RZ(a); b.box(0, 0, 0, i % 4 ? 0.007 : 0.014, 0.0016, 0.001); b.restore(); }
  b.mat(PAT.metal, BL, { par: 0.7 }); b.rod([O[0], O[1], 0.012], [...P(-Math.PI / 2 + 0.16, R + 0.01), 0.012], 0.0085, 0.006, 7); b.mat(PAT.metal, BD, { par: 0.5 }); b.rod([-0.13, 0.055, 0.034], [0.035, 0.055, 0.034], 0.017, 0.013, 12); b.mat(PAT.wood, '#4b2c20', { par: 0.5 }); b.rod([0.055, 0.02, -0.03], [0.055, -0.06, -0.03], 0.012, 0.012, 8); b.mat(PAT.glaze, '#9fd0e4', { par: 0.9 }); b.box(0, 0.158, 0.03, 0.045, 0.004, 0.04); b.box(0.075, 0.075, 0.03, 0.032, 0.004, 0.034); b.restore(); b.restore();
}
