'use strict';
/* 场景二：多密度球与造浪水槽（渲染）
   水体用屏幕空间流体渲染：粒子球深度 → 双边平滑 → 重建法线 → 厚度吸收/折射/反射/泡沫；
   玻璃槽带边缘高光；槽底焦散与泡沫贴图由粒子重建的水面高度图驱动。
*/
(function () {
  const G = window.G;
  const PR = 0.0085;

  const PART_WGSL = /* wgsl */`
${G.wgsl.globals}
struct Part { pos: vec3f, foam: f32, vel: vec3f, dens: f32 };
@group(0) @binding(0) var<uniform> gl: Globals;
@group(1) @binding(0) var<storage, read> parts: array<Part>;
struct VOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) vc: vec3f, @location(2) foam: f32 };
struct FragOut { @builtin(frag_depth) depth: f32, @location(0) col: vec4f };
const PR: f32 = ${PR};
@vertex fn vs(@builtin(vertex_index) vid: u32, @builtin(instance_index) iid: u32) -> VOut {
  var o: VOut;
  let p = parts[iid];
  let q = vec2f(f32(vid & 1u), f32((vid >> 1u) & 1u)) * 2.0 - 1.0;
  let vc = (gl.view * vec4f(p.pos, 1.0)).xyz;
  o.pos = gl.proj * vec4f(vc + vec3f(q * PR * 1.2, 0.0), 1.0);
  o.uv = q * 1.2; o.vc = vc; o.foam = p.foam;
  return o;
}
@fragment fn fsDepth(i: VOut) -> FragOut {
  let d2 = dot(i.uv, i.uv);
  if (d2 > 1.0) { discard; }
  let vp = i.vc + vec3f(i.uv * PR, sqrt(1.0 - d2) * PR);
  let clip = gl.proj * vec4f(vp, 1.0);
  let fd = clamp(clip.z / clip.w, 0.0, 1.0);
  return FragOut(fd, vec4f(fd, 0.0, 0.0, 1.0));
}
@fragment fn fsThick(i: VOut) -> @location(0) vec4f {
  let d2 = dot(i.uv, i.uv);
  if (d2 > 1.0) { discard; }
  // 粒子球弦长之和 ≈ 视线穿过水体的长度（球体积占格体积的 1.32 倍，除掉重复计数）
  return vec4f(2.0 * PR * sqrt(1.0 - d2) * 0.76, 0.0, 0.0, 1.0);
}
@vertex fn vsFoam(@builtin(vertex_index) vid: u32, @builtin(instance_index) iid: u32) -> VOut {
  var o: VOut;
  let p = parts[iid];
  let q = vec2f(f32(vid & 1u), f32((vid >> 1u) & 1u)) * 2.0 - 1.0;
  let vc = (gl.view * vec4f(p.pos, 1.0)).xyz;
  let r = PR * 1.15;
  // 朝相机方向挪一点，保证水面上的泡沫粒子不会被自己的球面挡住
  o.pos = gl.proj * vec4f(vc + vec3f(q * r, PR * 1.3), 1.0);
  if (p.foam < 0.3 || p.dens > 2.8) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); }
  o.uv = q; o.vc = vc; o.foam = p.foam;
  return o;
}
@fragment fn fsFoam(i: VOut) -> @location(0) vec4f {
  let d = length(i.uv);
  if (d > 1.0) { discard; }
  let a = i.foam * 0.42 * smoothstep(1.0, 0.2, d);
  return vec4f(vec3f(0.93, 0.96, 1.0) * 1.05 * a, a);
}
`;

  const BLUR_WGSL = /* wgsl */`
${G.wgsl.globals}
${G.wgsl.util}
@group(0) @binding(0) var<uniform> gl: Globals;
@group(1) @binding(0) var src: texture_2d<f32>;
${G.fsTri}
fn blur(i: FSOut, dir: vec2i) -> vec4f {
  let px = vec2i(i.pos.xy);
  let zc = textureLoad(src, px, 0).r;
  if (zc >= 1.0) { return vec4f(1.0); }
  let lc = linDepth(zc, gl.nearFar.xy);
  let step = clamp(0.0024 * gl.res.y / lc, 0.6, 6.0);
  var s = lc; var ws = 1.0;
  for (var t = -6; t <= 6; t++) {
    if (t == 0) { continue; }
    let q = clamp(px + dir * t * i32(ceil(step)), vec2i(0), vec2i(i32(gl.res.x) - 1, i32(gl.res.y) - 1));
    let z = textureLoad(src, q, 0).r;
    if (z >= 1.0) { continue; }
    let l = linDepth(z, gl.nearFar.xy);
    let dd = (l - lc) / (0.012 * lc + 0.004);
    let w = exp(-f32(t * t) / 26.0) * exp(-dd * dd);
    s += l * w; ws += w;
  }
  let l = s / ws;
  // 线性深度 → 设备深度：z = f (l - n) / ((f - n) l)
  let n = gl.nearFar.x; let f = gl.nearFar.y;
  return vec4f(f * (l - n) / ((f - n) * l), 0.0, 0.0, 1.0);
}
@fragment fn fsH(i: FSOut) -> @location(0) vec4f { return blur(i, vec2i(1, 0)); }
@fragment fn fsV(i: FSOut) -> @location(0) vec4f { return blur(i, vec2i(0, 1)); }
`;

  const WATER_WGSL = /* wgsl */`
${G.wgsl.globals}
${G.wgsl.util}
@group(0) @binding(0) var<uniform> gl: Globals;
@group(1) @binding(0) var wDepth: texture_2d<f32>;
@group(1) @binding(1) var wThick: texture_2d<f32>;
@group(1) @binding(2) var sceneCol: texture_2d<f32>;
@group(1) @binding(3) var sceneDep: texture_depth_2d;
@group(1) @binding(4) var linSmp: sampler;
@group(1) @binding(5) var caust: texture_2d<f32>;
${G.fsTri}
fn viewPos(uv: vec2f, z: f32) -> vec3f {
  let p = gl.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, z, 1.0);
  return p.xyz / p.w;
}
fn dAt(px: vec2i) -> f32 { return textureLoad(wDepth, clamp(px, vec2i(0), vec2i(i32(gl.res.x) - 1, i32(gl.res.y) - 1)), 0).r; }
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  let uv = i.uv;
  let zs = textureLoad(sceneDep, px, 0);
  let zf = textureLoad(wDepth, px, 0).r;
  let base = textureLoad(sceneCol, px, 0).rgb;
  if (zf >= 1.0 || zs < zf || (gl.misc.w > 8.5 && gl.misc.w < 9.5)) { return vec4f(base, 1.0); }
  let c = viewPos(uv, zf);
  let e = 1.0 / gl.res.xy;
  let zl = dAt(px - vec2i(1, 0)); let zr = dAt(px + vec2i(1, 0)); let zu = dAt(px - vec2i(0, 1)); let zd = dAt(px + vec2i(0, 1));
  let cl = viewPos(uv - vec2f(e.x, 0.0), zl); let cr = viewPos(uv + vec2f(e.x, 0.0), zr);
  let cu = viewPos(uv - vec2f(0.0, e.y), zu); let cd = viewPos(uv + vec2f(0.0, e.y), zd);
  let V = normalize(gl.camPos.xyz - c);
  let dx = select(c - cl, cr - c, abs(cr.z - c.z) < abs(c.z - cl.z));
  let dy = select(c - cu, cd - c, abs(cd.z - c.z) < abs(c.z - cu.z));
  var N = cross(dx, dy);
  if (dot(N, N) < 1e-16 || zl >= 1.0 || zr >= 1.0 || zu >= 1.0 || zd >= 1.0) { N = V; }
  N = normalize(N);
  if (dot(N, V) < 0.0) { N = -N; }
  let L = normalize(gl.lightDir.xyz);
  // 厚度图是粒子球弦长的累加，带颗粒噪声：做一次小范围平均
  var tsum = 0.0;
  for (var ty = -2; ty <= 2; ty++) { for (var tx = -2; tx <= 2; tx++) {
    tsum += textureLoad(wThick, clamp(px + vec2i(tx, ty) * 3, vec2i(0), vec2i(i32(gl.res.x) - 1, i32(gl.res.y) - 1)), 0).r;
  } }
  let thick = clamp(tsum / 25.0, 0.0, 1.4);
  // 折射：按法线偏移采样背后的场景
  let vn = (gl.view * vec4f(N, 0.0)).xyz;
  var uvR = uv + vec2f(vn.x, -vn.y) * (0.035 * min(thick, 0.6));
  let pxR = clamp(vec2i(uvR * gl.res.xy), vec2i(0), vec2i(i32(gl.res.x) - 1, i32(gl.res.y) - 1));
  if (textureLoad(sceneDep, pxR, 0) < zf) { uvR = uv; }
  let behind = textureSampleLevel(sceneCol, linSmp, uvR, 0.0).rgb;
  let sigma = vec3f(5.0, 1.6, 0.8);
  let T = exp(-sigma * thick);
  let keyCol = vec3f(1.0, 0.96, 0.90) * 2.0;
  let scat = vec3f(0.010, 0.075, 0.105) * (keyCol * 0.42 + ambient(vec3f(0.0, 1.0, 0.0)) * 1.2);
  var col = behind * T + scat * (vec3f(1.0) - T);
  // 反射 + 高光
  let nv = max(dot(N, V), 0.0);
  let F = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
  let Rv = reflect(-V, N);
  var env = envColor(Rv, L);
  col = mix(col, env, F) + keyCol * ggx(N, V, L, 0.13) * max(dot(N, L), 0.0) * 0.45;
  // 泡沫（由粒子状态派生的泡沫量）
  let tuv = (c.xz - gl.tankA.xy) / gl.tankA.zw;
  let foam = textureSampleLevel(caust, linSmp, tuv, 0.0).a;
  let fnoise = fbm2(c.xz * 70.0 + vec2f(gl.camPos.w * 0.35, 0.0));
  let fm = smoothstep(0.10, 0.55, foam * (0.55 + 0.9 * fnoise)) * smoothstep(0.25, 0.7, N.y);
  let fcol = vec3f(0.90, 0.95, 1.0) * (keyCol * (0.35 + 0.5 * max(dot(N, L), 0.0)) + ambient(N) * 1.3);
  col = min(mix(col, fcol, fm * 0.88), vec3f(30.0));
  let dbg = gl.misc.w;
  if (dbg > 0.5) {
    if (dbg < 1.5) { return vec4f(vec3f(fract(zf * 40.0)), 1.0); }
    if (dbg < 2.5) { return vec4f(N * 0.5 + 0.5, 1.0); }
    if (dbg < 3.5) { return vec4f(vec3f(thick), 1.0); }
    return vec4f(vec3f(foam, fm, 0.0), 1.0);
  }
  return vec4f(col, 1.0);
}
`;

  const GLASS_WGSL = /* wgsl */`
${G.wgsl.globals}
${G.wgsl.util}
struct ObjU { model: mat4x4f, color: vec4f, params: vec4f, params2: vec4f };
@group(0) @binding(0) var<uniform> gl: Globals;
@group(1) @binding(0) var<uniform> ob: ObjU;
struct VOut { @builtin(position) pos: vec4f, @location(0) wpos: vec3f, @location(1) n: vec3f, @location(2) obj: vec3f, @location(3) on: vec3f };
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f) -> VOut {
  var o: VOut;
  let w = ob.model * vec4f(p, 1.0);
  o.pos = gl.viewProj * w; o.wpos = w.xyz;
  o.n = normalize((ob.model * vec4f(n, 0.0)).xyz); o.obj = p; o.on = n;
  return o;
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let N = normalize(i.n);
  let V = normalize(gl.camPos.xyz - i.wpos);
  let L = normalize(gl.lightDir.xyz);
  let nv = abs(dot(N, V));
  let fres = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
  let d3 = (vec3f(1.0) - abs(i.obj)) * ob.params.xyz;
  let mn = min(d3.x, min(d3.y, d3.z)); let mx = max(d3.x, max(d3.y, d3.z)); let mid = d3.x + d3.y + d3.z - mn - mx;
  let edge = 1.0 - smoothstep(0.0, 0.007, mid);
  // 只有窄边面（玻璃的侧边）才带翠绿色断面光
  let sc3 = ob.params.xyz;
  let thinAxis = select(select(2, 1, sc3.y < sc3.z), 0, sc3.x < min(sc3.y, sc3.z));
  let thin = select(1.0, 0.0, abs(i.on[thinAxis]) > 0.5);   // 法线沿薄轴 = 大面；否则是窄边面
  var col = envColor(reflect(-V, N), L) * fres * 0.55 + vec3f(0.50, 0.86, 0.80) * (edge * 0.30 + thin * 0.55);
  col += vec3f(1.0, 0.96, 0.90) * 2.0 * ggx(N, V, L, 0.06) * max(dot(N, L), 0.0) * 0.6;
  col += ob.color.rgb * 0.05;
  let a = clamp(fres * 0.75 + edge * 0.30 + thin * 0.5 + 0.035, 0.0, 1.0);
  if (ob.params2.x > 0.5) { return vec4f(vec3f(edge, thin, clamp(mid * 50.0, 0.0, 1.0)), 1.0); }
  return vec4f(col, a);
}
`;

  class TankScene {
    constructor() {
      this.sim = new G.FluidSim();
      this.sceneTime = 0;
      this.audioEvents = [];
    }

    async init() {
      const R = G.R, d = G.device;
      await this.sim.init();
      this.sim.reset();
      const partMod = await G.shader(PART_WGSL, 'tankPart');
      const blurMod = await G.shader(BLUR_WGSL, 'tankBlur');
      const waterMod = await G.shader(WATER_WGSL, 'tankWater');
      const glassMod = await G.shader(GLASS_WGSL, 'tankGlass');
      this.layParts = G.layout(['ro'], G.S.VERTEX);
      this.layBlur = G.layout(['texU'], G.S.FRAGMENT);
      this.layWater = G.layout(['texU', 'tex', 'tex', 'depth', 'smp', 'tex'], G.S.FRAGMENT);
      this.bgParts = G.bindGroup(this.layParts, [this.sim.bParts]);
      const ds = (write, cmp) => ({ format: 'depth32float', depthWriteEnabled: write, depthCompare: cmp || 'less' });
      const pre = G.blend('one', 'one-minus-src-alpha');
      this.pDepth = G.render({ layouts: [R.lay0, this.layParts], module: partMod, vs: 'vs', fs: 'fsDepth', targets: [{ format: 'r32float' }], depth: ds(true), topology: 'triangle-strip', cull: 'none' });
      this.pThick = G.render({ layouts: [R.lay0, this.layParts], module: partMod, vs: 'vs', fs: 'fsThick', targets: [{ format: 'r16float', blend: G.blend('one', 'one') }], topology: 'triangle-strip', cull: 'none' });
      this.pFoam = G.render({ layouts: [R.lay0, this.layParts], module: partMod, vs: 'vsFoam', fs: 'fsFoam', targets: [{ format: 'rgba16float', blend: pre }], depth: ds(false, 'less-equal'), topology: 'triangle-strip', cull: 'none' });
      this.pBlurH = G.render({ layouts: [R.lay0, this.layBlur], module: blurMod, vs: 'vs', fs: 'fsH', targets: [{ format: 'r32float' }] });
      this.pBlurV = G.render({ layouts: [R.lay0, this.layBlur], module: blurMod, vs: 'vs', fs: 'fsV', targets: [{ format: 'r32float' }] });
      this.pWater = G.render({ layouts: [R.lay0, this.layWater], module: waterMod, vs: 'vs', fs: 'fs', targets: [{ format: 'rgba16float' }] });
      const vb = [{ arrayStride: 24, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }] }];
      this.pGlass = G.render({ layouts: [R.lay0, R.layObj], module: glassMod, vs: 'vs', fs: 'fs', buffers: vb, targets: [{ format: 'rgba16float', blend: pre }], depth: ds(true), cull: 'back' });
      this.pGlassF = G.render({ layouts: [R.lay0, R.layObj], module: glassMod, vs: 'vs', fs: 'fs', buffers: vb, targets: [{ format: 'rgba16float', blend: pre }], depth: ds(false, 'less-equal'), cull: 'back' });
      this.bgBall = G.bindGroup(R.layBall, [this.sim.bBalls]);
      this.bgCaust = G.bindGroup(R.layCaust, [this.sim.caustView]);
      // 地形网格
      const C = G.FluidConst, NX = C.NX, NZ = C.NZ, H = C.H;
      const v = [], idx = [];
      for (let k = 0; k <= NZ; k++) for (let i = 0; i <= NX; i++) {
        const x = C.O[0] + i * H, z = C.O[2] + k * H;
        const y = C.O[1] + C.terrainH(x, z) + 0.0005;
        const e = 0.004;
        const nx = -(C.terrainH(x + e, z) - C.terrainH(x - e, z)) / (2 * e), nz = -(C.terrainH(x, z + e) - C.terrainH(x, z - e)) / (2 * e);
        const nl = Math.hypot(nx, 1, nz);
        v.push(x, y, z, nx / nl, 1 / nl, nz / nl);
      }
      for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
        const a = i + (NX + 1) * k, b = a + 1, c = a + NX + 1, dd = c + 1;
        idx.push(a, c, b, b, c, dd);
      }
      this.terrain = G.mesh.upload({ v: new Float32Array(v), i: new Uint32Array(idx) });
      const F = C.O, LX = C.LX, LZ = C.LZ;
      this.tankArgs = [F[0], F[2], LX, LZ, 0, 0, 0, 0];
      this.enter();
    }

    // 进入场景：设置水槽/果冻全局量与默认机位
    enter() {
      G.setTank.apply(null, this.tankArgs);
      G.setJellies([]);
      G.camera.pos = [0.0, 0.60, 1.46]; G.camera.target = [0, 0.20, 0]; G.camera.fov = 30;
      G.light.center = [0, 0.2, 0]; G.light.extent = 1.25;
    }

    reset() {
      this.sim.reset();
      this.sceneTime = 0;
      this.audioEvents = [];
    }
    releaseBalls(height) { this.sim.releaseBalls(height); }
    setWave(on) { this.sim.waveOn = !!on; }
    setParams(p) { this.sim.setParams(p); }

    resize(w, h) {
      if (this.targets && this.targets.w === w && this.targets.h === h) return;
      if (this.targets) for (const k of ['sceneColor', 'sceneDepth', 'waterDepthC', 'waterDepthB', 'waterDepth', 'thick', 'compColor', 'glassDepth']) this.targets[k].destroy();
      const T = G.T, AT = T.RENDER_ATTACHMENT | T.TEXTURE_BINDING;
      const t = {
        w, h,
        sceneColor: G.texture(w, h, 'rgba16float', AT | T.COPY_SRC, 'tSceneColor'),
        sceneDepth: G.texture(w, h, 'depth32float', AT | T.COPY_SRC, 'tSceneDepth'),
        waterDepthC: G.texture(w, h, 'r32float', AT | T.COPY_SRC, 'tWaterDepthC'),
        waterDepthB: G.texture(w, h, 'r32float', AT, 'tWaterDepthB'),
        waterDepth: G.texture(w, h, 'depth32float', T.RENDER_ATTACHMENT, 'tWaterDepth'),
        thick: G.texture(w, h, 'r16float', AT, 'tThick'),
        compColor: G.texture(w, h, 'rgba16float', AT | T.COPY_SRC, 'tCompColor'),
        glassDepth: G.texture(w, h, 'depth32float', T.RENDER_ATTACHMENT | T.COPY_DST, 'tGlassDepth'),
      };
      for (const k of ['sceneColor', 'sceneDepth', 'waterDepthC', 'waterDepthB', 'waterDepth', 'thick', 'compColor', 'glassDepth']) t[k + 'V'] = t[k].createView();
      t.bgBlurA = G.bindGroup(this.layBlur, [t.waterDepthCV]);
      t.bgBlurB = G.bindGroup(this.layBlur, [t.waterDepthBV]);
      t.bgWater = G.bindGroup(this.layWater, [t.waterDepthCV, t.thickV, t.sceneColorV, t.sceneDepthV, G.R.linSmp, this.sim.caustView]);
      this.targets = t;
    }

    async update(dt) {
      this.audioEvents = [];
      const sim = this.sim;
      const rms = await sim.stepFrame(dt, Math.max(1, Math.round(dt * 120)));
      this.sceneTime += dt;
      for (const e of sim.events) this.audioEvents.push(e);
      this.waveLevel = G.clamp(rms * 22, 0, 1);
      this.paddleSpeed = Math.abs(sim.paddle.v);
    }

    setObjects() {
      const R = G.R, C = G.FluidConst, O = C.O, LX = C.LX, LZ = C.LZ, LY = C.LY;
      const BM = (pos, size) => R.model(pos, [size[0] / 2, size[1] / 2, size[2] / 2], 0);   // 盒网格半边长为 1
      R.setObj(0, null, [1, 1, 1], 0, 0.7, 0, 0);
      R.setObj(1, null, [0.50, 0.44, 0.34], 2, 0.85, 0, 1);
      const px = O[0] + this.sim.paddle.x - C.PAD_T / 2;
      R.setObj(2, BM([px, O[1] + 0.205, O[2] + LZ / 2], [C.PAD_T, 0.41, LZ - 0.006]), [0.16, 0.30, 0.52], 1, 0.32, 0, 0);
      R.setObj(3, BM([O[0] - 0.105, O[1] + 0.11, O[2] + LZ / 2], [0.15, 0.22, 0.26]), [0.72, 0.74, 0.78], 4, 0.35, 1, 0);
      R.setObj(4, BM([O[0] + LX / 2, O[1] - 0.034, O[2] + LZ / 2], [LX + 0.09, 0.04, LZ + 0.09]), [0.10, 0.11, 0.13], 3, 0.5, 0, 0);
      // 玻璃：0 底 1 后 2 左 3 右 4 前
      const t = 0.012, GH = 0.52, cx = O[0] + LX / 2, cz = O[2] + LZ / 2, gy = O[1] - 0.006 + GH / 2;
      const g = [[cx, O[1] - 0.006, cz, LX + 2 * t, 0.012, LZ + 2 * t], [cx, gy, O[2] - t / 2, LX + 2 * t, GH, t], [O[0] - t / 2, gy, cz, t, GH, LZ], [O[0] + LX + t / 2, gy, cz, t, GH, LZ], [cx, gy, O[2] + LZ + t / 2, LX + 2 * t, GH, t]];
      for (let q = 0; q < 5; q++) { R.setObj(5 + q, BM([g[q][0], g[q][1], g[q][2]], [g[q][3], g[q][4], g[q][5]]), [0.6, 0.9, 0.85], 0, g[q][3] / 2, g[q][4] / 2, g[q][5] / 2, this.debugMode === 13 ? 1 : 0); }
      R.flushObjs();
    }

    render() {
      const d = G.device, sim = this.sim, t = this.targets, R = G.R;
      this.setObjects();
      G.updateGlobals(t.w, t.h);
      if (this.debugMode) { G.globalsData[99] = this.debugMode; G.write(G.globalsBuf, G.globalsData); }
      const enc = d.createCommandEncoder();
      const box = (p, slot) => { p.setBindGroup(1, R.bgObj, [slot * R.OBJ_STRIDE]); p.setVertexBuffer(0, R.box.vb); p.setIndexBuffer(R.box.ib, 'uint32'); p.drawIndexed(R.box.count); };
      const terrain = (p, slot) => { p.setBindGroup(1, R.bgObj, [slot * R.OBJ_STRIDE]); p.setVertexBuffer(0, this.terrain.vb); p.setIndexBuffer(this.terrain.ib, 'uint32'); p.drawIndexed(this.terrain.count); };
      const nb = sim.balls.length;
      // 阴影
      {
        const p = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: R.shadowOView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
        p.setPipeline(R.pObjShadow); p.setBindGroup(0, R.bg0s);
        box(p, 2); box(p, 3); box(p, 4); terrain(p, 1);
        if (nb > 0) {
          p.setPipeline(R.pBallShadow); p.setBindGroup(0, R.bg0s); p.setBindGroup(1, this.bgBall);
          p.setVertexBuffer(0, R.sphere.vb); p.setIndexBuffer(R.sphere.ib, 'uint32'); p.drawIndexed(R.sphere.count, nb);
        }
        p.end();
      }
      {
        const p = enc.beginRenderPass({
          colorAttachments: [{ view: R.shadowJCView, clearValue: [1, 1, 1, 1], loadOp: 'clear', storeOp: 'store' }],
          depthStencilAttachment: { view: R.shadowJView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        p.end();
      }
      // 不透明场景
      {
        const p = enc.beginRenderPass({
          colorAttachments: [{ view: t.sceneColorV, clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }],
          depthStencilAttachment: { view: t.sceneDepthV, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        R.drawBackdrop(p);
        R.drawPlatform(p);
        p.setPipeline(R.pObj); p.setBindGroup(0, R.bg0); p.setBindGroup(2, R.bgCaustDummy);
        box(p, 4);
        p.setPipeline(this.pGlass); p.setBindGroup(0, R.bg0);
        for (let q = 0; q < 4; q++) box(p, 5 + q);
        p.setPipeline(R.pObj); p.setBindGroup(0, R.bg0); p.setBindGroup(2, this.bgCaust);
        terrain(p, 1); box(p, 2); box(p, 3);
        if (nb > 0) {
          p.setPipeline(R.pBall); p.setBindGroup(0, R.bg0); p.setBindGroup(1, this.bgBall); p.setBindGroup(2, this.bgCaust);
          p.setVertexBuffer(0, R.sphere.vb); p.setIndexBuffer(R.sphere.ib, 'uint32'); p.drawIndexed(R.sphere.count, nb);
        }
        p.end();
      }
      enc.copyTextureToTexture({ texture: t.sceneDepth }, { texture: t.glassDepth }, [t.w, t.h, 1]);
      const np = sim.nParticles;
      // 粒子深度
      {
        const p = enc.beginRenderPass({
          colorAttachments: [{ view: t.waterDepthCV, clearValue: [1, 1, 1, 1], loadOp: 'clear', storeOp: 'store' }],
          depthStencilAttachment: { view: t.waterDepthV, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        p.setPipeline(this.pDepth); p.setBindGroup(0, R.bg0); p.setBindGroup(1, this.bgParts);
        p.draw(4, np);
        p.end();
      }
      // 厚度
      {
        const p = enc.beginRenderPass({ colorAttachments: [{ view: t.thickV, clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }] });
        p.setPipeline(this.pThick); p.setBindGroup(0, R.bg0); p.setBindGroup(1, this.bgParts);
        p.draw(4, np);
        p.end();
      }
      // 双边平滑
      const run = (pipe, bg, view) => {
        const p = enc.beginRenderPass({ colorAttachments: [{ view, clearValue: [1, 1, 1, 1], loadOp: 'clear', storeOp: 'store' }] });
        p.setPipeline(pipe); p.setBindGroup(0, R.bg0); p.setBindGroup(1, bg); p.draw(3); p.end();
      };
      run(this.pBlurH, t.bgBlurA, t.waterDepthBV);
      run(this.pBlurV, t.bgBlurB, t.waterDepthCV);
      // 水体合成
      {
        const p = enc.beginRenderPass({ colorAttachments: [{ view: t.compColorV, clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }] });
        p.setPipeline(this.pWater); p.setBindGroup(0, R.bg0); p.setBindGroup(1, t.bgWater); p.draw(3);
        p.end();
      }
      // 飞溅泡沫 + 前玻璃
      {
        const p = enc.beginRenderPass({
          colorAttachments: [{ view: t.compColorV, loadOp: 'load', storeOp: 'store' }],
          depthStencilAttachment: { view: t.waterDepthV, depthLoadOp: 'load', depthStoreOp: 'store' },
        });
        if (this.debugMode !== 9 && this.debugMode !== 10 && this.debugMode !== 12) {
          p.setPipeline(this.pFoam); p.setBindGroup(0, R.bg0); p.setBindGroup(1, this.bgParts);
          p.draw(4, np);
        }
        if (this.debugMode !== 11 && this.debugMode !== 12) {
          p.setPipeline(this.pGlassF); p.setBindGroup(0, R.bg0);
          box(p, 9);
        }
        p.end();
      }
      R.post(enc, t.compColorV, t.w, t.h);
      d.queue.submit([enc.finish()]);
    }
  }
  G.TankScene = TankScene;
})();
