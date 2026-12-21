'use strict';
/* 两个场景共用的渲染资源：阴影、舞台、球、背景、后期 */
(function () {
  const G = window.G;
  const R = (G.R = {});
  const OBJ_STRIDE = 256, OBJ_SLOTS = 64;
  R.OBJ_STRIDE = OBJ_STRIDE;

  R.objStruct = /* wgsl */`
struct ObjU { model: mat4x4f, color: vec4f, params: vec4f, params2: vec4f };
`;

  R.wgslStage = /* wgsl */`
fn stageAlbedo(q: vec2f) -> vec3f {
  let sp = fbm2(q * 60.0); let fine = hash12(floor(q * 900.0));
  var c = vec3f(0.56, 0.525, 0.49) * (0.84 + 0.22 * sp + 0.07 * (fine - 0.5));
  let r = length(q);
  c *= 0.90 + 0.10 * smoothstep(0.0, 1.3, r);
  let f = fract(q * 10.0 + 0.5) - 0.5;
  c *= 1.0 - 0.30 * smoothstep(0.0032, 0.0016, length(f) * 0.1);
  return c;
}
`;

  // 水下光照：焦散 + 吸收（由粒子重建的水面高度/梯度图驱动）
  R.wgslWater = /* wgsl */`
fn tankSurf(xz: vec2f) -> vec4f {
  let uv = (xz - gl.tankA.xy) / gl.tankA.zw;
  return textureSampleLevel(caust, linSmp, uv, 0.0);
}
fn caustics(p: vec3f, L: vec3f) -> f32 {
  var xs = p.xz;
  var s = tankSurf(xs);
  var r = refract(-L, normalize(vec3f(-s.y, 1.0, -s.z)), 0.752);
  xs = xs - r.xz * (max(s.x - p.y, 0.0) / max(-r.y, 0.3)) * 0.6;
  s = tankSurf(xs);
  r = refract(-L, normalize(vec3f(-s.y, 1.0, -s.z)), 0.752);
  let d0 = max(s.x - p.y, 0.0) / max(-r.y, 0.3);
  let f0 = xs + r.xz * d0;
  let e = 0.011;
  let sx = tankSurf(xs + vec2f(e, 0.0)); let rx = refract(-L, normalize(vec3f(-sx.y, 1.0, -sx.z)), 0.752);
  let fx = xs + vec2f(e, 0.0) + rx.xz * (max(sx.x - p.y, 0.0) / max(-rx.y, 0.3));
  let sz = tankSurf(xs + vec2f(0.0, e)); let rz = refract(-L, normalize(vec3f(-sz.y, 1.0, -sz.z)), 0.752);
  let fz = xs + vec2f(0.0, e) + rz.xz * (max(sz.x - p.y, 0.0) / max(-rz.y, 0.3));
  let J = abs((fx.x - f0.x) * (fz.y - f0.y) - (fx.y - f0.y) * (fz.x - f0.x)) / (e * e);
  return clamp(1.0 / max(J, 0.12), 0.0, 3.2);
}
fn waterLight(wp: vec3f, L: vec3f, lightCol: vec3f) -> vec3f {
  let s = tankSurf(wp.xz);
  let depth = max(s.x - wp.y, 0.0);
  let att = exp(-vec3f(1.5, 0.55, 0.38) * depth);
  let ca = caustics(wp, L);
  return lightCol * att * (0.52 + 0.30 * ca) * smoothstep(-0.02, 0.03, s.x - wp.y);
}
`;

  const OBJ_WGSL = /* wgsl */`
${G.wgsl.globals}
${G.wgsl.util}
${R.objStruct}
@group(0) @binding(0) var<uniform> gl: Globals;
@group(0) @binding(1) var shadowO: texture_depth_2d;
@group(0) @binding(2) var shadowJ: texture_depth_2d;
@group(0) @binding(3) var shadowJC: texture_2d<f32>;
@group(0) @binding(4) var shadowSmp: sampler_comparison;
@group(0) @binding(5) var linSmp: sampler;
@group(1) @binding(0) var<uniform> ob: ObjU;
@group(2) @binding(0) var caust: texture_2d<f32>;
${G.wgsl.shadow}
${R.wgslStage}
${R.wgslWater}
struct VOut { @builtin(position) pos: vec4f, @location(0) wpos: vec3f, @location(1) n: vec3f, @location(2) obj: vec3f };
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f) -> VOut {
  var o: VOut;
  let w = ob.model * vec4f(p, 1.0);
  o.pos = gl.viewProj * w; o.wpos = w.xyz;
  o.n = normalize((ob.model * vec4f(n, 0.0)).xyz);
  o.obj = p;
  return o;
}
@vertex fn vsShadow(@location(0) p: vec3f, @location(1) n: vec3f) -> @builtin(position) vec4f {
  return gl.lightVP * (ob.model * vec4f(p, 1.0));
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let N = normalize(i.n);
  let V = normalize(gl.camPos.xyz - i.wpos);
  let L = normalize(gl.lightDir.xyz);
  let mid = ob.color.w;
  var base = ob.color.rgb; var rough = ob.params.x; var metal = ob.params.y;
  let inTank = ob.params.z > 0.5;
  var emis = vec3f(0.0);
  if (mid < 0.5) { base *= stageAlbedo(i.wpos.xz) * 0.34; }
  else if (mid < 1.5) { base *= 0.94 + 0.12 * fbm2(i.obj.xy * 55.0 + i.obj.z * 31.0); }
  else if (mid < 2.5) {
    let q = i.wpos.xz * 85.0;
    base *= 0.80 + 0.30 * fbm2(q) + 0.12 * (hash12(floor(q * 6.0)) - 0.5);
  } else if (mid < 3.5) { base *= 0.9 + 0.2 * fbm2(i.obj.xy * 30.0); }
  else if (mid < 4.5) {
    // 电机外壳：拉丝金属 + 指示灯
    base *= 0.92 + 0.16 * fbm2(vec2f(i.obj.x * 220.0, i.obj.z * 6.0));
    let led = smoothstep(0.012, 0.006, length(i.obj.xy - vec2f(0.045, 0.035)));
    emis = vec3f(0.1, 1.0, 0.45) * led * (0.5 + 0.5 * sin(gl.camPos.w * 6.0)) * 6.0;
  }
  let sh = sceneShadow(i.wpos, N);
  var keyCol = vec3f(1.0, 0.96, 0.90) * 2.0;
  if (inTank) { keyCol = waterLight(i.wpos, L, keyCol); }
  let diff = max(dot(N, L), 0.0);
  let nv = max(dot(N, V), 0.0);
  var amb = ambient(N);
  if (inTank) { amb = amb * exp(-vec3f(1.5, 0.55, 0.38) * 0.25); }
  let spec = ggx(N, V, L, max(rough, 0.07)) * diff;
  let F0 = mix(vec3f(0.04), base, metal);
  let fres = F0 + (vec3f(1.0) - F0) * pow(1.0 - nv, 5.0);
  var col = base * (1.0 - metal) * (keyCol * diff * sh + amb) + keyCol * spec * sh * fres;
  if (rough < 0.6) {
    let Rv = reflect(-V, N);
    var env = envColor(Rv, L);
    if (inTank) { env = env * 0.35 + vec3f(0.02, 0.05, 0.07); }
    col += env * fres * (1.0 - rough) * (1.0 - rough);
  }
  col += emis;
  return vec4f(col, 1.0);
}
`;

  const BALL_WGSL = /* wgsl */`
${G.wgsl.globals}
${G.wgsl.util}
struct Ball {
  pos: vec4f, vel: vec4f, quat: vec4f, omega: vec4f, prevPos: vec4f, prevQuat: vec4f,
  mat: vec4f, color: vec4f, force: vec4f, extra: vec4f,
};
@group(0) @binding(0) var<uniform> gl: Globals;
@group(0) @binding(1) var shadowO: texture_depth_2d;
@group(0) @binding(2) var shadowJ: texture_depth_2d;
@group(0) @binding(3) var shadowJC: texture_2d<f32>;
@group(0) @binding(4) var shadowSmp: sampler_comparison;
@group(0) @binding(5) var linSmp: sampler;
@group(1) @binding(0) var<storage, read> balls: array<Ball>;
@group(2) @binding(0) var caust: texture_2d<f32>;
${G.wgsl.shadow}
${R.wgslStage}
${R.wgslWater}
struct VOut {
  @builtin(position) pos: vec4f, @location(0) wpos: vec3f, @location(1) n: vec3f, @location(2) obj: vec3f,
  @location(3) @interpolate(flat) color: vec4f, @location(4) @interpolate(flat) mat: vec4f,
};
fn qrot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @builtin(instance_index) inst: u32) -> VOut {
  var o: VOut;
  let B = balls[inst];
  let wp = qrot(B.quat, p * B.pos.w) + B.pos.xyz;
  o.pos = gl.viewProj * vec4f(wp, 1.0); o.wpos = wp;
  o.n = qrot(B.quat, n); o.obj = p; o.color = B.color; o.mat = B.mat;
  return o;
}
@vertex fn vsShadow(@location(0) p: vec3f, @location(1) n: vec3f, @builtin(instance_index) inst: u32) -> @builtin(position) vec4f {
  let B = balls[inst];
  return gl.lightVP * vec4f(qrot(B.quat, p * B.pos.w) + B.pos.xyz, 1.0);
}
@fragment fn fs(i: VOut) -> @location(0) vec4f {
  let N = normalize(i.n);
  let V = normalize(gl.camPos.xyz - i.wpos);
  let L = normalize(gl.lightDir.xyz);
  let kind = i.mat.x;
  let inTank = i.mat.y > 0.5;
  let sh = sceneShadow(i.wpos, N);
  var keyCol = vec3f(1.0, 0.96, 0.90) * 2.0;
  var amb = ambient(N);
  if (inTank) { keyCol = waterLight(i.wpos, L, keyCol); amb = amb * 0.6; }
  let nv = max(dot(N, V), 0.0);
  var col = vec3f(0.0);
  if (kind < 0.5) {
    // 金属球：环境反射（含台面与果冻的近似反射）
    let Rv = reflect(-V, N);
    var env = envColor(Rv, L);
    if (Rv.y < -0.001) {
      let t = -i.wpos.y / Rv.y; let hp = i.wpos + Rv * t;
      let rr = length(hp.xz);
      let st = stageAlbedo(hp.xz) * 0.34 * (keyCol * max(L.y, 0.0) * sceneShadow(hp, vec3f(0.0, 1.0, 0.0)) + ambient(vec3f(0.0, 1.0, 0.0)));
      env = mix(env, st, smoothstep(1.5, 1.36, rr) * 0.94);
    }
    for (var k = 0; k < 4; k++) {
      let sph = gl.jellies[k];
      if (sph.w > 0.0) {
        let oc = i.wpos - sph.xyz; let b = dot(oc, Rv); let c = dot(oc, oc) - sph.w * sph.w; let disc = b * b - c;
        if (disc > 0.0 && b < 0.0) {
          let hp = i.wpos + Rv * (-b - sqrt(disc));
          let nn = normalize(hp - sph.xyz);
          let f = pow(1.0 - max(dot(nn, -Rv), 0.0), 3.0);
          env = mix(env, gl.jellyCols[k].rgb * (0.22 + 0.85 * max(dot(nn, L), 0.0)) + vec3f(0.6) * f, 0.5 + 0.4 * f);
        }
      }
    }
    let F0 = vec3f(0.93, 0.92, 0.90);
    let fres = F0 + (vec3f(1.0) - F0) * pow(1.0 - nv, 5.0);
    col = env * fres + keyCol * ggx(N, V, L, 0.14) * max(dot(N, L), 0.0) * sh * fres;
  } else if (kind < 1.5) {
    // 石球
    let q = i.obj * 7.0;
    let sp = vnoise3(q * 2.5) * 0.5 + vnoise3(q * 9.0) * 0.3 + hash13(floor(q * 26.0)) * 0.3;
    let base = mix(vec3f(0.20, 0.195, 0.19), vec3f(0.60, 0.58, 0.55), clamp(sp, 0.0, 1.0));
    let diff = max(dot(N, L), 0.0);
    col = base * (keyCol * diff * sh + amb) + keyCol * ggx(N, V, L, 0.55) * diff * sh * 0.04;
  } else {
    // 塑料球（密度分组着色）
    var base = i.color.rgb;
    let band = smoothstep(0.02, 0.0, abs(i.obj.y - 0.0) - 0.04);
    base = mix(base, base * 0.72 + 0.05, band * 0.6);
    let diff = max(dot(N, L), 0.0);
    let fres = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
    var env = envColor(reflect(-V, N), L);
    if (inTank) { env = env * 0.4 + vec3f(0.02, 0.05, 0.07); }
    col = base * (keyCol * diff * sh + amb) + keyCol * ggx(N, V, L, 0.22) * diff * sh * (0.04 + fres) + env * fres * 0.7;
  }
  return vec4f(col, 1.0);
}
`;

  const BG_WGSL = /* wgsl */`
${G.wgsl.globals}
${G.wgsl.util}
${G.wgsl.backdrop}
@group(0) @binding(0) var<uniform> gl: Globals;
@group(0) @binding(1) var shadowO: texture_depth_2d;
@group(0) @binding(2) var shadowJ: texture_depth_2d;
@group(0) @binding(3) var shadowJC: texture_2d<f32>;
@group(0) @binding(4) var shadowSmp: sampler_comparison;
@group(0) @binding(5) var linSmp: sampler;
${G.fsTri}
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let ndc = vec4f(i.uv.x * 2.0 - 1.0, 1.0 - i.uv.y * 2.0, 1.0, 1.0);
  let wp = gl.invViewProj * ndc;
  let rd = normalize(wp.xyz / wp.w - gl.camPos.xyz);
  return vec4f(backdrop(rd, normalize(gl.lightDir.xyz)), 1.0);
}
`;

  const POST_WGSL = /* wgsl */`
${G.wgsl.util}
${G.fsTri}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var bloomTex: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  var c = min(textureSampleLevel(src, smp, i.uv, 0.0).rgb, vec3f(64.0));
  c += min(textureSampleLevel(bloomTex, smp, i.uv, 0.0).rgb, vec3f(64.0)) * 0.55;
  let q = i.uv - 0.5;
  c *= 1.0 - 0.42 * dot(q, q) * 1.5;
  c = aces(c * 1.0);
  c = pow(c, vec3f(1.0 / 2.2));
  c += (hash12(i.pos.xy) - 0.5) / 255.0;
  return vec4f(c, 1.0);
}
`;
  const BLOOM_WGSL = /* wgsl */`
${G.wgsl.util}
${G.fsTri}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@fragment fn down(i: FSOut) -> @location(0) vec4f {
  let d = vec2f(1.0) / vec2f(textureDimensions(src));
  var c = vec3f(0.0);
  c += textureSampleLevel(src, smp, i.uv + d * vec2f(-1.0, -1.0), 0.0).rgb;
  c += textureSampleLevel(src, smp, i.uv + d * vec2f(1.0, -1.0), 0.0).rgb;
  c += textureSampleLevel(src, smp, i.uv + d * vec2f(-1.0, 1.0), 0.0).rgb;
  c += textureSampleLevel(src, smp, i.uv + d * vec2f(1.0, 1.0), 0.0).rgb;
  c = min(c * 0.25, vec3f(48.0));
  let l = max(c.r, max(c.g, c.b));
  let k = max(l - 1.15, 0.0) / max(l, 1e-4);
  return vec4f(c * k, 1.0);
}
@fragment fn blurH(i: FSOut) -> @location(0) vec4f {
  let d = vec2f(1.0 / f32(textureDimensions(src).x), 0.0);
  var c = textureSampleLevel(src, smp, i.uv, 0.0).rgb * 0.227;
  c += (textureSampleLevel(src, smp, i.uv + d * 1.385, 0.0).rgb + textureSampleLevel(src, smp, i.uv - d * 1.385, 0.0).rgb) * 0.316;
  c += (textureSampleLevel(src, smp, i.uv + d * 3.231, 0.0).rgb + textureSampleLevel(src, smp, i.uv - d * 3.231, 0.0).rgb) * 0.070;
  return vec4f(c, 1.0);
}
@fragment fn blurV(i: FSOut) -> @location(0) vec4f {
  let d = vec2f(0.0, 1.0 / f32(textureDimensions(src).y));
  var c = textureSampleLevel(src, smp, i.uv, 0.0).rgb * 0.227;
  c += (textureSampleLevel(src, smp, i.uv + d * 1.385, 0.0).rgb + textureSampleLevel(src, smp, i.uv - d * 1.385, 0.0).rgb) * 0.316;
  c += (textureSampleLevel(src, smp, i.uv + d * 3.231, 0.0).rgb + textureSampleLevel(src, smp, i.uv - d * 3.231, 0.0).rgb) * 0.070;
  return vec4f(c, 1.0);
}
`;

  R.init = async function () {
    const d = G.device;
    R.linSmp = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    R.shadowSmp = d.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });
    const SM = 2048;
    R.shadowO = G.texture(SM, SM, 'depth32float', G.T.RENDER_ATTACHMENT | G.T.TEXTURE_BINDING, 'shadowO');
    R.shadowJ = G.texture(SM, SM, 'depth32float', G.T.RENDER_ATTACHMENT | G.T.TEXTURE_BINDING, 'shadowJ');
    R.shadowJC = G.texture(SM, SM, 'rgba8unorm', G.T.RENDER_ATTACHMENT | G.T.TEXTURE_BINDING, 'shadowJC');
    R.shadowOView = R.shadowO.createView(); R.shadowJView = R.shadowJ.createView(); R.shadowJCView = R.shadowJC.createView();
    G.globalsData = new Float32Array(256);
    G.globalsBuf = G.uniformBuf(1024, 'globals');
    R.lay0 = G.layout(['uniform', 'depth', 'depth', 'tex', 'cmp', 'smp'], G.S.VERTEX | G.S.FRAGMENT);
    R.bg0 = G.bindGroup(R.lay0, [G.globalsBuf, R.shadowOView, R.shadowJView, R.shadowJCView, R.shadowSmp, R.linSmp]);
    // 阴影通道用的替身绑定（避免同一张贴图既作附件又被采样）
    R.dummyDepth = G.texture(1, 1, 'depth32float', G.T.RENDER_ATTACHMENT | G.T.TEXTURE_BINDING, 'dummyDepth');
    R.dummyTex = G.texture(1, 1, 'rgba16float', G.T.RENDER_ATTACHMENT | G.T.TEXTURE_BINDING, 'dummyTex');
    R.dummyDepthView = R.dummyDepth.createView(); R.dummyTexView = R.dummyTex.createView();
    R.bg0s = G.bindGroup(R.lay0, [G.globalsBuf, R.dummyDepthView, R.dummyDepthView, R.dummyTexView, R.shadowSmp, R.linSmp]);
    R.layObj = G.layout([{ b: 0, t: 'uniformDyn', size: 112 }], G.S.VERTEX | G.S.FRAGMENT);
    R.objBuf = G.uniformBuf(OBJ_SLOTS * OBJ_STRIDE, 'objs');
    R.objData = new Float32Array((OBJ_SLOTS * OBJ_STRIDE) / 4);
    R.bgObj = G.bindGroup(R.layObj, [R.objBuf]);
    R.layCaust = G.layout(['tex'], G.S.FRAGMENT);
    R.bgCaustDummy = G.bindGroup(R.layCaust, [R.dummyTexView]);
    R.layBall = G.layout(['ro'], G.S.VERTEX);

    const vbLayout = [{ arrayStride: 24, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }] }];
    const HDR = 'rgba16float';
    const depthState = (write, cmp) => ({ format: 'depth32float', depthWriteEnabled: write, depthCompare: cmp || 'less' });

    const objMod = await G.shader(OBJ_WGSL, 'obj');
    R.pObj = G.render({ layouts: [R.lay0, R.layObj, R.layCaust], module: objMod, vs: 'vs', fs: 'fs', buffers: vbLayout, targets: [{ format: HDR }], depth: depthState(true), cull: 'back' });
    R.pObjShadow = G.render({ layouts: [R.lay0, R.layObj], module: objMod, vs: 'vsShadow', buffers: vbLayout, depth: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 2 }, cull: 'back' });
    const ballMod = await G.shader(BALL_WGSL, 'ball');
    R.ballMod = ballMod;
    R.pBall = G.render({ layouts: [R.lay0, R.layBall, R.layCaust], module: ballMod, vs: 'vs', fs: 'fs', buffers: vbLayout, targets: [{ format: HDR }], depth: depthState(true), cull: 'back' });
    R.pBallShadow = G.render({ layouts: [R.lay0, R.layBall], module: ballMod, vs: 'vsShadow', buffers: vbLayout, depth: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 2 }, cull: 'back' });
    const bgMod = await G.shader(BG_WGSL, 'backdrop');
    R.pBg = G.render({ layouts: [R.lay0], module: bgMod, vs: 'vs', fs: 'fs', targets: [{ format: HDR }], depth: depthState(false, 'always') });

    R.layPost = G.layout(['tex', 'tex', 'smp'], G.S.FRAGMENT);
    const postMod = await G.shader(POST_WGSL, 'post');
    R.pPost = G.render({ layouts: [R.layPost], module: postMod, vs: 'vs', fs: 'fs', targets: [{ format: G.format }] });
    const bloomMod = await G.shader(BLOOM_WGSL, 'bloom');
    R.layBloom = G.layout(['tex', 'smp'], G.S.FRAGMENT);
    const bOpt = { layouts: [R.layBloom], module: bloomMod, vs: 'vs', targets: [{ format: HDR }] };
    R.pBloomDown = G.render({ ...bOpt, fs: 'down' });
    R.pBloomH = G.render({ ...bOpt, fs: 'blurH' });
    R.pBloomV = G.render({ ...bOpt, fs: 'blurV' });

    // 网格
    R.sphere = G.mesh.upload(G.mesh.sphere(56, 36));
    R.platform = G.mesh.upload(G.mesh.lathe([[0, 0], [1.44, 0], [1.5, -0.025], [1.5, -0.11], [0, -0.11]], 128));
    R.box = G.mesh.upload(G.mesh.box(1, 1, 1));
  };

  R.setObj = function (slot, model, color, matId, p0, p1, p2, p3) {
    const d = R.objData, o = (slot * OBJ_STRIDE) / 4;
    if (model) d.set(model, o); else { d.fill(0, o, o + 16); d[o] = d[o + 5] = d[o + 10] = d[o + 15] = 1; }
    d[o + 16] = color[0]; d[o + 17] = color[1]; d[o + 18] = color[2]; d[o + 19] = matId;
    d[o + 20] = p0 || 0; d[o + 21] = p1 || 0; d[o + 22] = p2 || 0; d[o + 23] = 0;
    d[o + 24] = p3 || 0; d[o + 25] = 0; d[o + 26] = 0; d[o + 27] = 0;
  };
  R.flushObjs = function () { G.write(R.objBuf, R.objData); };
  R.model = function (pos, scale, rotY) {
    const m = G.M4.create();
    const c = Math.cos(rotY || 0), s = Math.sin(rotY || 0);
    m[0] = c * scale[0]; m[1] = 0; m[2] = -s * scale[0];
    m[4] = 0; m[5] = scale[1]; m[6] = 0;
    m[8] = s * scale[2]; m[9] = 0; m[10] = c * scale[2];
    m[12] = pos[0]; m[13] = pos[1]; m[14] = pos[2];
    return m;
  };

  // 公共绘制：背景、舞台
  R.drawBackdrop = function (pass) {
    pass.setPipeline(R.pBg); pass.setBindGroup(0, R.bg0); pass.draw(3);
  };
  R.drawPlatform = function (pass) {
    pass.setPipeline(R.pObj); pass.setBindGroup(0, R.bg0); pass.setBindGroup(2, R.bgCaustDummy);
    pass.setBindGroup(1, R.bgObj, [0]);
    pass.setVertexBuffer(0, R.platform.vb); pass.setIndexBuffer(R.platform.ib, 'uint32'); pass.drawIndexed(R.platform.count);
  };
  R.drawBox = function (pass, slot, caustBG) {
    pass.setPipeline(R.pObj); pass.setBindGroup(0, R.bg0); pass.setBindGroup(2, caustBG || R.bgCaustDummy);
    pass.setBindGroup(1, R.bgObj, [slot * OBJ_STRIDE]);
    pass.setVertexBuffer(0, R.box.vb); pass.setIndexBuffer(R.box.ib, 'uint32'); pass.drawIndexed(R.box.count);
  };

  // 后期：泛光 + 色调映射
  R.post = function (enc, srcView, w, h) {
    const bw = Math.max(2, w >> 2), bh = Math.max(2, h >> 2);
    const key = bw + 'x' + bh;
    if (!R.bloom || R.bloom.key !== key) {
      if (R.bloom) { R.bloom.a.destroy(); R.bloom.b.destroy(); }
      const a = G.texture(bw, bh, 'rgba16float', G.T.RENDER_ATTACHMENT | G.T.TEXTURE_BINDING, 'bloomA');
      const b = G.texture(bw, bh, 'rgba16float', G.T.RENDER_ATTACHMENT | G.T.TEXTURE_BINDING, 'bloomB');
      const av = a.createView(), bv = b.createView();
      R.bloom = { a, b, av, bv, key, bgA: G.bindGroup(R.layBloom, [av, R.linSmp]), bgB: G.bindGroup(R.layBloom, [bv, R.linSmp]) };
    }
    const bl = R.bloom;
    const bgSrc = G.bindGroup(R.layBloom, [srcView, R.linSmp]);
    const bgOut = G.bindGroup(R.layPost, [srcView, bl.av, R.linSmp]);
    const run = (pipe, bg, view) => {
      const p = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
      p.setPipeline(pipe); p.setBindGroup(0, bg); p.draw(3); p.end();
    };
    run(R.pBloomDown, bgSrc, bl.av);
    run(R.pBloomH, bl.bgA, bl.bv);
    run(R.pBloomV, bl.bgB, bl.av);
    run(R.pPost, bgOut, G.ctx.getCurrentTexture().createView());
  };
})();
