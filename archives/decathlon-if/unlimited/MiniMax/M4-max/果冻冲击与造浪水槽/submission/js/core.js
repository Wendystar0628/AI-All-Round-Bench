'use strict';
/* 核心层：数学、WebGPU 封装、公共 WGSL 片段、网格生成 */
(function () {
  const G = (window.G = {});

  // ------------------------------------------------------------------ math
  const M4 = {
    create() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
    copy(a, o) { o.set(a); return o; },
    mul(a, b, o) {
      const r = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let rr = 0; rr < 4; rr++)
        r[c * 4 + rr] = a[rr] * b[c * 4] + a[4 + rr] * b[c * 4 + 1] + a[8 + rr] * b[c * 4 + 2] + a[12 + rr] * b[c * 4 + 3];
      o.set(r); return o;
    },
    perspective(fovy, aspect, n, f, o) {
      const t = 1 / Math.tan(fovy / 2);
      o.fill(0);
      o[0] = t / aspect; o[5] = t; o[10] = f / (n - f); o[11] = -1; o[14] = (n * f) / (n - f);
      return o;
    },
    ortho(l, r, b, t, n, f, o) {
      o.fill(0);
      o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = 1 / (n - f);
      o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = n / (n - f); o[15] = 1;
      return o;
    },
    lookAt(e, c, up, o) {
      let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
      let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
      l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
      o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
      o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
      o[12] = -(xx * e[0] + xy * e[1] + xz * e[2]);
      o[13] = -(yx * e[0] + yy * e[1] + yz * e[2]);
      o[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
      o[15] = 1;
      return o;
    },
    invert(m, o) {
      const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
      const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
      const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
      const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
      const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
      const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
      let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      det = det ? 1 / det : 0;
      o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
      o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
      o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
      o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
      o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
      o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
      o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
      o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
      return o;
    },
  };
  G.M4 = M4;
  G.v3 = {
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  };
  G.clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  G.lerp = (a, b, t) => a + (b - a) * t;
  G.smooth = (a, b, x) => { const t = G.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  G.ease = (t) => t * t * (3 - 2 * t);

  // ------------------------------------------------------------------ gpu
  G.init = async function (canvas) {
    if (!navigator.gpu) throw new Error('此浏览器不支持 WebGPU');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('未找到 WebGPU 显卡适配器');
    const feats = [];
    if (adapter.features.has('float32-blendable')) feats.push('float32-blendable');
    const device = await adapter.requestDevice({ requiredFeatures: feats });
    G.float32Blend = feats.length > 0;
    const ctx = canvas.getContext('webgpu');
    const format = navigator.gpu.getPreferredCanvasFormat();
    ctx.configure({ device, format, alphaMode: 'opaque' });
    G.device = device; G.ctx = ctx; G.format = format; G.canvas = canvas;
    G.adapterInfo = adapter.info || {};
    device.addEventListener('uncapturederror', (e) => { console.error('[WebGPU] ' + e.error.message); G.gpuErrors = (G.gpuErrors || 0) + 1; });
    device.lost.then((info) => { console.error('[WebGPU lost] ' + info.message); });
    return device;
  };

  const U = GPUBufferUsage, T = GPUTextureUsage, S = GPUShaderStage;
  G.U = U; G.T = T; G.S = S;

  G.buffer = function (dataOrSize, usage, label) {
    const isNum = typeof dataOrSize === 'number';
    const size = isNum ? Math.max(16, (dataOrSize + 3) & ~3) : ((dataOrSize.byteLength + 3) & ~3);
    const b = G.device.createBuffer({ size, usage, label });
    if (!isNum) G.device.queue.writeBuffer(b, 0, dataOrSize.buffer || dataOrSize, dataOrSize.byteOffset || 0, dataOrSize.byteLength);
    return b;
  };
  G.storage = (data, label) => G.buffer(data, U.STORAGE | U.COPY_DST | U.COPY_SRC, label);
  G.uniformBuf = (size, label) => G.buffer(size, U.UNIFORM | U.COPY_DST, label);
  G.write = (buf, data, offset) => G.device.queue.writeBuffer(buf, offset || 0, data.buffer || data, data.byteOffset || 0, data.byteLength);

  G.texture = function (w, h, format, usage, label, sampleCount) {
    return G.device.createTexture({ size: [Math.max(1, w | 0), Math.max(1, h | 0), 1], format, usage, label, sampleCount: sampleCount || 1 });
  };

  // layout spec strings: 'uniform' | 'uniformDyn' | 'storage' | 'ro' | 'tex' | 'depth' | 'smp' | 'cmp'
  G.layout = function (specs, vis) {
    const v = vis === undefined ? S.COMPUTE : vis;
    const resolved = specs.map((s, i) => (typeof s === 'string' ? { b: i, t: s } : s));
    const entries = resolved.map((e) => {
      const s = e.t;
      const o = { binding: e.b, visibility: v };
      if (s === 'uniform' || s === 'uniformDyn') o.buffer = { type: 'uniform', hasDynamicOffset: s === 'uniformDyn', minBindingSize: 0 };
      else if (s === 'storage') o.buffer = { type: 'storage' };
      else if (s === 'ro') o.buffer = { type: 'read-only-storage' };
      else if (s === 'tex') o.texture = { sampleType: 'float' };
      else if (s === 'texU') o.texture = { sampleType: 'unfilterable-float' };
      else if (s === 'texW') o.storageTexture = { access: 'write-only', format: 'rgba16float', viewDimension: '2d' };
      else if (s === 'depth') o.texture = { sampleType: 'depth' };
      else if (s === 'smp') o.sampler = { type: 'filtering' };
      else if (s === 'cmp') o.sampler = { type: 'comparison' };
      else throw new Error('unknown layout spec ' + s);
      return o;
    });
    const l = G.device.createBindGroupLayout({ entries });
    l.__specs = resolved;
    return l;
  };
  G.bindGroup = function (layout, resources) {
    return G.device.createBindGroup({
      layout,
      entries: resources.map((r, i) => ({ binding: layout.__specs[i].b, resource: r instanceof GPUBuffer ? (layout.__specs[i].size ? { buffer: r, size: layout.__specs[i].size } : { buffer: r }) : r })),
    });
  };
  G.pipelineLayout = (layouts) => G.device.createPipelineLayout({ bindGroupLayouts: layouts });

  G.shader = async function (code, label) {
    const m = G.device.createShaderModule({ code, label });
    const info = await m.getCompilationInfo();
    let bad = 0;
    for (const msg of info.messages) {
      if (msg.type === 'error') { bad++; console.error(`[WGSL ${label}] L${msg.lineNum}:${msg.linePos} ${msg.message}`); }
      else if (msg.type === 'warning') console.warn(`[WGSL ${label}] L${msg.lineNum} ${msg.message}`);
    }
    if (bad) throw new Error('shader compile failed: ' + label);
    return m;
  };

  G.compute = function (layout, module, entry) {
    return G.device.createComputePipeline({ layout: G.pipelineLayout([layout]), compute: { module, entryPoint: entry } });
  };
  // render pipeline
  G.render = function (o) {
    const desc = {
      layout: G.pipelineLayout(o.layouts),
      vertex: { module: o.module, entryPoint: o.vs, buffers: o.buffers || [] },
      primitive: { topology: o.topology || 'triangle-list', cullMode: o.cull || 'none', frontFace: o.frontFace || 'ccw' },
    };
    if (o.fs) desc.fragment = { module: o.module, entryPoint: o.fs, targets: o.targets };
    if (o.depth) desc.depthStencil = o.depth;
    if (o.multisample) desc.multisample = { count: o.multisample };
    return G.device.createRenderPipeline(desc);
  };
  G.blend = (src, dst, op) => ({ color: { srcFactor: src, dstFactor: dst, operation: op || 'add' }, alpha: { srcFactor: src, dstFactor: dst, operation: op || 'add' } });

  // ------------------------------------------------------------------ common WGSL
  G.wgsl = {};
  G.wgsl.globals = /* wgsl */`
struct Globals {
  view: mat4x4f,
  proj: mat4x4f,
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  lightVP: mat4x4f,
  camPos: vec4f,
  lightDir: vec4f,
  res: vec4f,
  nearFar: vec4f,
  misc: vec4f,
  tankA: vec4f,
  tankB: vec4f,
  jellies: array<vec4f, 8>,
  jellyCols: array<vec4f, 8>,
};
`;

  G.wgsl.util = /* wgsl */`
const PI: f32 = 3.14159265359;
fn hash12(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
fn hash13(p: vec3f) -> f32 {
  var p3 = fract(p * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2f(1.0, 0.0)), u.x), mix(hash12(i + vec2f(0.0, 1.0)), hash12(i + vec2f(1.0, 1.0)), u.x), u.y);
}
fn vnoise3(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  let a = mix(hash13(i), hash13(i + vec3f(1.0, 0.0, 0.0)), u.x);
  let b = mix(hash13(i + vec3f(0.0, 1.0, 0.0)), hash13(i + vec3f(1.0, 1.0, 0.0)), u.x);
  let c = mix(hash13(i + vec3f(0.0, 0.0, 1.0)), hash13(i + vec3f(1.0, 0.0, 1.0)), u.x);
  let d = mix(hash13(i + vec3f(0.0, 1.0, 1.0)), hash13(i + vec3f(1.0, 1.0, 1.0)), u.x);
  return mix(mix(a, b, u.y), mix(c, d, u.y), u.z);
}
fn fbm2(p: vec2f) -> f32 {
  var a = 0.5; var s = 0.0; var q = p;
  for (var i = 0; i < 4; i++) { s += a * vnoise(q); q = q * 2.03 + vec2f(17.3, 9.1); a *= 0.5; }
  return s;
}
fn aces(x: vec3f) -> vec3f {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
}
fn linDepth(d: f32, nf: vec2f) -> f32 { return nf.x * nf.y / (nf.y - d * (nf.y - nf.x)); }
// 摄影棚环境：渐变 + 主光柔光箱 + 顶部灯箱 + 侧面灯带
fn envColor(d: vec3f, L: vec3f) -> vec3f {
  var c = mix(vec3f(0.030, 0.038, 0.052), vec3f(0.15, 0.185, 0.24), smoothstep(-0.35, 0.95, d.y));
  c += vec3f(0.13, 0.105, 0.085) * smoothstep(0.05, -0.7, d.y);
  let dk = dot(d, L);
  c += vec3f(1.0, 0.95, 0.88) * 11.0 * smoothstep(0.955, 0.985, dk);
  c += vec3f(1.0, 0.95, 0.88) * 0.55 * smoothstep(0.70, 0.98, dk);
  if (d.y > 0.02) {
    let p = d.xz / d.y;
    let bx = smoothstep(0.95, 0.62, abs(p.x - 0.15)) * smoothstep(0.55, 0.32, abs(p.y - 0.55));
    c += vec3f(0.72, 0.84, 1.0) * 1.9 * bx;
  }
  let s = normalize(vec3f(0.86, 0.22, 0.46));
  c += vec3f(1.0, 0.78, 0.55) * 2.6 * smoothstep(0.94, 0.985, dot(d, s));
  let s2 = normalize(vec3f(-0.9, 0.1, 0.42));
  c += vec3f(0.55, 0.7, 1.0) * 1.2 * smoothstep(0.95, 0.99, dot(d, s2));
  return c;
}
fn ambient(N: vec3f) -> vec3f {
  return mix(vec3f(0.105, 0.095, 0.09), vec3f(0.30, 0.36, 0.46), N.y * 0.5 + 0.5);
}
fn ggx(N: vec3f, V: vec3f, L: vec3f, rough: f32) -> f32 {
  let H = normalize(V + L);
  let a = rough * rough; let a2 = a * a;
  let nh = max(dot(N, H), 0.0); let nv = max(dot(N, V), 1e-3); let nl = max(dot(N, L), 0.0);
  let d = nh * nh * (a2 - 1.0) + 1.0;
  let D = a2 / (PI * d * d);
  let k = (rough + 1.0); let k2 = k * k / 8.0;
  let Gv = nv / (nv * (1.0 - k2) + k2); let Gl = nl / (nl * (1.0 - k2) + k2);
  return min(D * Gv * Gl / (4.0 * nv * max(nl, 1e-3)), 48.0);   // 限幅：避免半精度溢出成 inf 再经泛光扩散成黑块
}
`;

  G.wgsl.shadow = /* wgsl */`
fn shadowTap(tex: texture_depth_2d, uv: vec2f, z: f32) -> f32 {
  return textureSampleCompareLevel(tex, shadowSmp, uv, z);
}
fn shadowPCF(tex: texture_depth_2d, wp: vec3f, texel: f32, bias: f32) -> f32 {
  let lp = gl.lightVP * vec4f(wp, 1.0);
  let sp = vec3f(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5, lp.z);
  if (sp.x < 0.0 || sp.x > 1.0 || sp.y < 0.0 || sp.y > 1.0 || sp.z > 1.0) { return 1.0; }
  var s = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    s += shadowTap(tex, sp.xy + vec2f(f32(x), f32(y)) * texel, sp.z - bias);
  } }
  return s / 9.0;
}
// 返回 rgb = 阴影后的光照乘子（果冻投下带颜色的半透明阴影）
fn sceneShadow(wp: vec3f, N: vec3f) -> vec3f {
  let p = wp + N * 0.006;
  let so = shadowPCF(shadowO, p, 1.0 / 2048.0, 0.0022);
  let sj = shadowPCF(shadowJ, p, 1.0 / 2048.0, 0.003);
  var tint = vec3f(1.0);
  if (sj < 0.999) {
    let lp = gl.lightVP * vec4f(p, 1.0);
    let uv = vec2f(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5);
    tint = textureSampleLevel(shadowJC, linSmp, uv, 0.0).rgb;
  }
  let k = (1.0 - sj) * 0.72;
  return so * mix(vec3f(1.0), tint * 0.9 + 0.1, k);
}
`;

  // 背景（无缝影棚）
  G.wgsl.backdrop = /* wgsl */`
fn backdrop(rd: vec3f, L: vec3f) -> vec3f {
  let h = clamp(rd.y, -1.0, 1.0);
  var c = mix(vec3f(0.050, 0.062, 0.082), vec3f(0.115, 0.14, 0.18), smoothstep(-0.25, 0.55, h));
  c = mix(c, vec3f(0.028, 0.034, 0.046), smoothstep(0.5, 1.0, h));
  let g = normalize(vec3f(L.x, 0.12, L.z));
  c += vec3f(0.20, 0.21, 0.23) * pow(max(dot(rd, g), 0.0), 5.0);
  return c;
}
`;

  // ------------------------------------------------------------------ meshes
  G.mesh = {};
  // 顶点格式: position(3) normal(3) -> 6 floats
  G.mesh.sphere = function (seg, rings) {
    const v = [];
    for (let j = 0; j <= rings; j++) {
      const th = (j / rings) * Math.PI, y = Math.cos(th), r = Math.sin(th);
      for (let i = 0; i <= seg; i++) {
        const ph = (i / seg) * Math.PI * 2, x = r * Math.cos(ph), z = r * Math.sin(ph);
        v.push(x, y, z, x, y, z);
      }
    }
    const idx = [];
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i, b = a + seg + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    return { v: new Float32Array(v), i: new Uint32Array(idx) };
  };
  // 旋转体: profile = [[r, y], ...] 自上而下
  G.mesh.lathe = function (profile, seg) {
    const v = [], idx = [];
    for (let p = 0; p < profile.length - 1; p++) {
      const [r0, y0] = profile[p], [r1, y1] = profile[p + 1];
      let nx = y0 - y1, ny = r1 - r0; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      if (nx < 0 && Math.abs(ny) < 0.9) { /* keep */ }
      const base = v.length / 6;
      for (let i = 0; i <= seg; i++) {
        const ph = (i / seg) * Math.PI * 2, c = Math.cos(ph), s = Math.sin(ph);
        v.push(r0 * c, y0, r0 * s, nx * c, ny, nx * s, r1 * c, y1, r1 * s, nx * c, ny, nx * s);
      }
      for (let i = 0; i < seg; i++) { const a = base + i * 2, b = a + 1, c2 = a + 2, d = a + 3; idx.push(a, c2, b, b, c2, d); }
    }
    return { v: new Float32Array(v), i: new Uint32Array(idx) };
  };
  G.mesh.box = function (hx, hy, hz) {
    const v = [], idx = [];
    const faces = [
      [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
      [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
      [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
    ];
    const h = [hx, hy, hz];
    for (const [n, u, w] of faces) {
      const base = v.length / 6;
      for (const [su, sw] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0];
        for (let k = 0; k < 3; k++) p[k] = (n[k] + u[k] * su + w[k] * sw) * h[k];
        v.push(p[0], p[1], p[2], n[0], n[1], n[2]);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return { v: new Float32Array(v), i: new Uint32Array(idx) };
  };
  G.mesh.upload = function (m) {
    const vb = G.buffer(m.v, U.VERTEX | U.COPY_DST);
    const ib = G.buffer(m.i, U.INDEX | U.COPY_DST);
    return { vb, ib, count: m.i.length };
  };

  // ------------------------------------------------------------------ frame globals
  G.camera = { pos: [0, 0.6, 1.4], target: [0, 0.1, 0], fov: 34, near: 0.05, far: 30 };
  G.light = { dir: G.v3.norm([-0.42, 0.74, -0.52]), center: [0, 0.1, 0], extent: 1.3 };
  G.time = 0;
  G.globalsData = new Float32Array(128);
  G.globalsData[102] = 1; G.globalsData[103] = 1;   // tankA 默认尺寸（避免除零）
  G.globalsBuf = null;
  G.view = M4.create(); G.proj = M4.create(); G.viewProj = M4.create(); G.invViewProj = M4.create(); G.lightVP = M4.create();

  G.updateGlobals = function (w, h) {
    const c = G.camera;
    const aspect = w / h;
    M4.perspective((c.fov * Math.PI) / 180, aspect, c.near, c.far, G.proj);
    M4.lookAt(c.pos, c.target, [0, 1, 0], G.view);
    M4.mul(G.proj, G.view, G.viewProj);
    M4.invert(G.viewProj, G.invViewProj);
    // light
    const L = G.light.dir, C = G.light.center, e = G.light.extent;
    const lv = M4.create(), lp = M4.create();
    M4.lookAt([C[0] + L[0] * 4, C[1] + L[1] * 4, C[2] + L[2] * 4], C, [0, 1, 0], lv);
    M4.ortho(-e, e, -e * 0.75, e * 0.75, 0.5, 8, lp);
    M4.mul(lp, lv, G.lightVP);
    const d = G.globalsData;
    d.set(G.view, 0); d.set(G.proj, 16); d.set(G.viewProj, 32); d.set(G.invViewProj, 48); d.set(G.lightVP, 64);
    d[80] = c.pos[0]; d[81] = c.pos[1]; d[82] = c.pos[2]; d[83] = G.time;
    d[84] = L[0]; d[85] = L[1]; d[86] = L[2]; d[87] = 1;
    d[88] = w; d[89] = h; d[90] = 1 / w; d[91] = 1 / h;
    d[92] = c.near; d[93] = c.far; d[94] = aspect; d[95] = 0;
    d[96] = 1.0; d[97] = 0; d[98] = Math.hypot(c.pos[0] - c.target[0], c.pos[1] - c.target[1], c.pos[2] - c.target[2]); d[99] = 0;
    if (!G.globalsBuf) G.globalsBuf = G.uniformBuf(1024, 'globals');
    G.write(G.globalsBuf, d);
  };

  // 果冻包围球（供金属球反射近似）
  G.setJellies = function (list) {
    const d = G.globalsData;
    for (let k = 0; k < 4; k++) {
      const j = list[k];
      if (j) { d[108 + k * 4] = j.c[0]; d[109 + k * 4] = j.c[1]; d[110 + k * 4] = j.c[2]; d[111 + k * 4] = j.r; d[140 + k * 4] = j.col[0]; d[141 + k * 4] = j.col[1]; d[142 + k * 4] = j.col[2]; d[143 + k * 4] = 1; }
      else { d[111 + k * 4] = 0; }
    }
  };
  G.setTank = function (minX, minZ, sizeX, sizeZ, b0, b1, b2, b3) {
    const d = G.globalsData;
    d[100] = minX; d[101] = minZ; d[102] = sizeX; d[103] = sizeZ; d[104] = b0; d[105] = b1; d[106] = b2; d[107] = b3;
  };

  G.fsTri = /* wgsl */`
struct FSOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) vid: u32) -> FSOut {
  var o: FSOut;
  let p = vec2f(f32((vid << 1u) & 2u), f32(vid & 2u));
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(p.x, 1.0 - p.y);
  return o;
}
`;
})();
