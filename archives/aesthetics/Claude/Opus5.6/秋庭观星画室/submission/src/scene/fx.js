// 光与气：穿过银杏树冠的光柱与浮尘、茶与铁壶的热气、落叶堆的细烟、灯光的取舍
import { THREE, shader, U, FXHEAD, ADD } from '../core/materials.js';
import { Rng, TAU, lerp, clamp, smooth } from '../core/util.js';

const OVER = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
export function buildFx(ctx) { beams(ctx); steam(ctx); smoke(ctx); lamps(ctx); }

// ---- 光柱：落点在溪口、石桥与水池，绕开画室正面 ----
const BEAMS = [[0.55, 9.35, 1.05, 0.95, 0.90], [2.55, 5.55, 0.80, 1.0, 1.0], [4.35, 3.15, 0.95, 0.85, 0.80]];
function beams(ctx) {
  const s = U.uSun.value, P = [], Q = [], I = [], r = new Rng(12); BEAMS.forEach(([x, z, w, k], bi) => { for (let i = 0; i <= 24; i++) for (const e of [-1, 1]) { const b = P.length / 3; P.push(x, i / 24, z); Q.push(e, w, k, bi); if (i < 24 && e < 0) I.push(b, b + 1, b + 3, b, b + 3, b + 2); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('q', new THREE.BufferAttribute(new Float32Array(Q), 4)); g.setIndex(I);
  const m = shader({ uniforms: { ...ctx.pipe.fxU }, ...ADD, vertexShader: `uniform vec3 uSun, uEye; in vec4 q; out vec4 vQ; out vec3 vP; out float vV; void main(){ float v = position.y; vec3 a = vec3(position.x, -0.05, position.z) + uSun*(v*15.2); vec3 d = normalize(cross(uSun, uEye - a)); vP = a + d*q.x*q.y*mix(1.15, 0.72, v); vQ = q; vV = v; gl_Position = projectionMatrix*viewMatrix*vec4(vP, 1.0); }`,
    fragmentShader: `${FXHEAD} in vec4 vQ; in vec3 vP; in float vV; void main(){ float u = vQ.x, z = -(viewMatrixZ(vP)), e = 1.0 - u*u; if (sceneZ() < z - 0.02) discard;
      float n = texture(uBrush, vec2(u*0.16 + vQ.w*0.37 + uTime*0.0016, 0.13 + vQ.w*0.21)).r, n2 = texture(uBrush, vec2(u*0.42 + vQ.w*0.11 - uTime*0.0021, 0.71)).g;
      float st = smoothstep(0.34, 0.66, n*0.62 + n2*0.38 + 0.12*e), a = pow(e, 1.35)*(0.34 + 0.66*st); a *= smoothstep(0.0, 0.10, vV)*(1.0 - smoothstep(0.42, 0.60, vV)); a *= clamp((sceneZ() - z)/0.9, 0.0, 1.0)*smoothstep(1.2, 4.5, z); a *= cloudSun(vec3(vP.x, 0.0, vP.z)*vec3(1.0) ); 
      o = vec4(vec3(1.0,0.76,0.38)*a*vQ.z*0.52, 0.0); }`.replace('viewMatrixZ(vP)', '(viewMatrix*vec4(vP,1.0)).z') });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2; ctx.fx.add(mesh);
  // 浮尘
  const n = 300, A = new Float32Array(n * 4), B = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const [x, z, w] = BEAMS[i % 3], v = r.r(0.01, 0.42), a = r.r(TAU), q = w * Math.sqrt(r.f()); A.set([x + s.x * v * 15.2 + Math.cos(a) * q, s.y * v * 15.2, z + s.z * v * 15.2 + Math.sin(a) * q, r.r(0.010, 0.022)], i * 4); B.set([r.f(), r.f(), r.f(), r.r(0.5, 1)], i * 4); }
  const pg = new THREE.InstancedBufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); pg.setIndex([0, 1, 2, 0, 2, 3]); pg.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); pg.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4)); pg.instanceCount = n;
  const pm = shader({ uniforms: { ...ctx.pipe.fxU }, ...ADD, vertexShader: `uniform float uTime, uPx; in vec4 iA; in vec4 iB; out vec2 vQ; out float vA; out float vZ; out vec3 vP; void main(){ vec3 p = iA.xyz + vec3(sin(uTime*0.13 + iB.x*40.0), sin(uTime*0.10 + iB.y*50.0)*0.8 + 0.2*sin(uTime*0.31 + iB.z*30.0), cos(uTime*0.11 + iB.z*60.0))*0.38; vP = p; vec4 v = viewMatrix*vec4(p, 1.0); vZ = -v.z; float s = max(iA.w, uPx*vZ*1.1); vA = iB.w*(0.55 + 0.45*sin(uTime*(0.7 + iB.x) + iB.y*20.0))*min(1.0, iA.w/s*1.6)*smoothstep(0.4, 1.4, vZ); v.xy += position.xy*s; vQ = position.xy; gl_Position = projectionMatrix*v; }`, fragmentShader: `${FXHEAD} in vec2 vQ; in float vA; in float vZ; in vec3 vP; void main(){ if (sceneZ() < vZ) discard; float d = length(vQ), a = smoothstep(1.0, 0.35, d)*vA*cloudSun(vP); o = vec4(vec3(1.0,0.84,0.52)*a*0.85, 0.0); }` });
  const pts = new THREE.Mesh(pg, pm); pts.frustumCulled = false; pts.renderOrder = 3; ctx.fx.add(pts);
}

// ---- 热气：细长的一缕，边缘是利落的色块 ----
function steam(ctx) {
  const L = ctx.steam || [], n = L.length * 2, A = new Float32Array(n * 4), B = new Float32Array(n * 4); if (!n) return; L.forEach(([x, y, z, s, k = 1], i) => { for (let j = 0; j < 2; j++) { A.set([x, y, z, s], (i * 2 + j) * 4); B.set([i * 0.37 + j * 0.5, k, j ? -1 : 1, 0], (i * 2 + j) * 4); } });
  const P = [], I = []; for (let i = 0; i <= 14; i++) for (const e of [-1, 1]) { const b = P.length / 3; P.push(e, i / 14, 0); if (i < 14 && e < 0) I.push(b, b + 1, b + 3, b, b + 3, b + 2); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = n;
  const m = shader({ uniforms: { ...ctx.pipe.fxU }, ...OVER, vertexShader: `${''}
    uniform vec3 uEye; uniform float uTime; uniform vec4 uGust; in vec4 iA; in vec4 iB; out vec2 vQ; out float vZ; out float vK; void main(){ float v = position.y, H = iA.w*1.9, ph = iB.x*6.283; vec3 p = iA.xyz + vec3(0.0, v*H, 0.0); float a = v*v; p.x += iA.w*(0.20*sin(v*5.5 - uTime*1.1 + ph) + 0.10*sin(v*11.0 - uTime*1.7 + ph*2.0))*sqrt(v)*iB.z; p.z += iA.w*0.12*cos(v*5.0 - uTime*0.9 + ph)*sqrt(v); vec3 d = normalize(cross(vec3(0.0,1.0,0.0), uEye - p)); p += d*position.x*iA.w*mix(0.10, 0.42, pow(v, 0.8)); vQ = vec2(position.x, v); vK = iB.y; vec4 q = viewMatrix*vec4(p, 1.0); vZ = -q.z; gl_Position = projectionMatrix*q; }`,
    fragmentShader: `${FXHEAD} in vec2 vQ; in float vZ; in float vK; void main(){ if (sceneZ() < vZ - 0.01) discard; float v = vQ.y, n = texture(uBrush, vec2(vQ.x*0.12 + vK*0.3, v*0.30 - uTime*0.085)).r*0.6 + texture(uBrush, vec2(vQ.x*0.26, v*0.62 - uTime*0.15 + 0.4)).g*0.4; float e = 1.0 - vQ.x*vQ.x, a = smoothstep(0.40, 0.52, n*0.62 + e*0.40 - v*0.26); a *= smoothstep(0.0, 0.10, v)*(1.0 - smoothstep(0.45, 1.0, v))*e; o = vec4(vec3(0.99,0.97,0.94), a*0.52*min(vK, 1.3)); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 7; ctx.fx.add(mesh);
}
// ---- 落叶堆的一缕细烟：风来时整缕压弯 ----
function smoke(ctx) {
  if (!ctx.heap) return; const [X, Y, Z] = ctx.heap, P = [], I = [], N = 46; for (let k = 0; k < 2; k++) for (let i = 0; i <= N; i++) for (const e of [-1, 1]) { const b = P.length / 3; P.push(e, i / N, k); if (i < N && e < 0) I.push(b, b + 1, b + 3, b, b + 3, b + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I);
  const m = shader({ uniforms: { ...ctx.pipe.fxU, uB: { value: new THREE.Vector3(X + 0.05, Y + 0.30, Z + 0.02) }, uBend: { value: 0 } }, ...OVER, vertexShader: `uniform vec3 uEye, uB; uniform float uTime, uBend; out vec2 vQ; out float vZ; out float vK; void main(){ float v = position.y, H = 3.3, y = v*H*(1.0 - 0.34*uBend*v), k = position.z, a = pow(v, 1.35); vec3 p = uB + vec3(0.0, y, 0.0); p.x += (0.17*sin(v*8.0 - uTime*0.62 + k*2.2) + 0.10*sin(v*17.0 - uTime*0.95 + k*3.4))*pow(v, 0.72)*1.15; p.z += (0.14*cos(v*7.0 - uTime*0.55 + k*1.9) + 0.07*sin(v*14.0 - uTime*0.8 + k))*pow(v, 0.8); p.xz += vec2(-0.894,-0.447)*(0.28*a + uBend*2.5*pow(v, 1.15)); vec3 T = normalize(vec3(-0.894*uBend*1.4*v, 1.0, -0.447*uBend*1.4*v)); vec3 d = normalize(cross(T, uEye - p)); p += d*position.x*mix(0.018, 0.17, v)*(0.72 + 0.42*sin(v*12.0 - uTime*0.8 + k*2.0))*(k < 0.5 ? 1.0 : 0.7); vQ = vec2(position.x, v); vK = k; vec4 q = viewMatrix*vec4(p, 1.0); vZ = -q.z; gl_Position = projectionMatrix*q; }`,
    fragmentShader: `${FXHEAD} in vec2 vQ; in float vZ; in float vK; void main(){ if (sceneZ() < vZ - 0.02) discard; float v = vQ.y, n = texture(uBrush, vec2(vQ.x*0.09 + vK*0.4, v*0.55 - uTime*0.045)).r; float e = 1.0 - vQ.x*vQ.x, n2 = texture(uBrush, vec2(0.3 + vK*0.31, v*1.30 - uTime*0.075)).g, a = smoothstep(0.24, 0.62, e*0.62 + n*0.40 - v*0.16)*(0.45 + 0.55*e)*smoothstep(0.26, 0.56, n2 + 0.16*(1.0 - v)); a *= smoothstep(0.0, 0.05, v)*pow(1.0 - v, 1.1); o = vec4(mix(vec3(0.86,0.86,0.92), vec3(1.0,0.97,0.90), smoothstep(0.1, 0.7, v)), a*(vK < 0.5 ? 0.44 : 0.30)); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 4; ctx.fx.add(mesh);
  // 弯曲随阵风，回直带一点迟滞
  ctx.anim.push((t, env) => { let s = 0, w = 0; for (let i = 0; i < 6; i++) { const k = Math.exp(-i * 0.5); s += k * env.gustAt(X, Z, t - i * 0.22); w += k; } m.uniforms.uBend.value = s / w; });
}
// ---- 灯：十个名额给离视线最近、最起作用的灯，进出名额时渐变 ----
function lamps(ctx) {
  const L = ctx.lamps || [], P = U.uLampP.value, C = U.uLampC.value, f = new THREE.Vector3(), v = new THREE.Vector3();
  ctx.anim.push((t, env, cam) => {
    cam.getWorldDirection(f); for (const l of L) { v.set(l.p[0] - cam.position.x, l.p[1] - cam.position.y, l.p[2] - cam.position.z); const d = v.length(), c = v.dot(f) / (d || 1); l.w = (l.r * (0.4 + l.k)) / (1 + 0.012 * d * d) * lerp(0.25, 1, smooth(0.35, 0.80, d < 2.5 ? 1 : c)); }
    const S = L.slice().sort((a, b) => b.w - a.w), cut = S[10] ? S[10].w : 0;
    for (let i = 0; i < 10; i++) { const l = S[i]; if (!l) { P[i].set(0, 0, 0, 0); continue; } const cl = env.shade(...l.p), fl = 1 + 0.035 * Math.sin(t * 5.1 + l.p[0] * 7) + 0.03 * Math.sin(t * 8.3 + l.p[2] * 5), k = l.k * fl * (1 + (l.in ? 0.75 : 1.0) * cl) * smooth(0, 1, clamp((l.w - cut) / (cut * 0.30 + 1e-4))); P[i].set(l.p[0], l.p[1], l.p[2], l.r); C[i].set(l.c[0] * k, l.c[1] * k, l.c[2] * k, 0); }
  });
}
