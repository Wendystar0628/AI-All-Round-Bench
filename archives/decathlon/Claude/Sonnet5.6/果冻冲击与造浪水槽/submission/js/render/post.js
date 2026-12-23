// HDR resolve: exposure, bloom, tone mapping, supersample downfilter and FXAA.
import { ENV_WGSL, FULLSCREEN_WGSL } from './common.js';
import { shader } from '../gpu.js';

const DOWN = /* wgsl */ `
${FULLSCREEN_WGSL}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> threshold: vec4f;
@fragment fn down(in: FsOut) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(src));
  var c = textureSampleLevel(src, samp, in.uv, 0.0).rgb * 0.25;
  c += textureSampleLevel(src, samp, in.uv + vec2f(-t.x, -t.y), 0.0).rgb * 0.1875;
  c += textureSampleLevel(src, samp, in.uv + vec2f(t.x, -t.y), 0.0).rgb * 0.1875;
  c += textureSampleLevel(src, samp, in.uv + vec2f(-t.x, t.y), 0.0).rgb * 0.1875;
  c += textureSampleLevel(src, samp, in.uv + vec2f(t.x, t.y), 0.0).rgb * 0.1875;
  let lum = max(c.r, max(c.g, c.b));
  let keep = max(lum - threshold.x, 0.0) / max(lum, 1e-4);
  return vec4f(c * keep, 1.0);
}
`;

const TONE = /* wgsl */ `
${FULLSCREEN_WGSL}
${ENV_WGSL}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var bloom: texture_2d<f32>;
@group(0) @binding(3) var<uniform> params: vec4f; // exposure, bloom, output texel size
@fragment fn tone(in: FsOut) -> @location(0) vec4f {
  let t = params.zw * 0.25;
  // 2x2 tent over the (possibly supersampled) source
  var c = textureSampleLevel(src, samp, in.uv + vec2f(-t.x, -t.y), 0.0).rgb;
  c += textureSampleLevel(src, samp, in.uv + vec2f(t.x, -t.y), 0.0).rgb;
  c += textureSampleLevel(src, samp, in.uv + vec2f(-t.x, t.y), 0.0).rgb;
  c += textureSampleLevel(src, samp, in.uv + vec2f(t.x, t.y), 0.0).rgb;
  c *= 0.25;
  c += textureSampleLevel(bloom, samp, in.uv, 0.0).rgb * params.y;
  c *= params.x;
  let q = in.uv - 0.5;
  c *= 1.0 - 0.32 * dot(q, q) * dot(q, q) * 2.6 - 0.08 * dot(q, q);
  var o = linearToSrgb(aces(c));
  let lum = dot(o, vec3f(0.299, 0.587, 0.114));
  return vec4f(o, lum);
}
`;

const FXAA = /* wgsl */ `
${FULLSCREEN_WGSL}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
fn luma(uv: vec2f) -> f32 { return textureSampleLevel(src, samp, uv, 0.0).a; }
@fragment fn fxaa(in: FsOut) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(src));
  let m = textureSampleLevel(src, samp, in.uv, 0.0);
  let nw = luma(in.uv + vec2f(-t.x, -t.y));
  let ne = luma(in.uv + vec2f(t.x, -t.y));
  let sw = luma(in.uv + vec2f(-t.x, t.y));
  let se = luma(in.uv + vec2f(t.x, t.y));
  let lo = min(m.a, min(min(nw, ne), min(sw, se)));
  let hi = max(m.a, max(max(nw, ne), max(sw, se)));
  var col = m.rgb;
  if (hi - lo > max(0.0312, hi * 0.125)) {
    var dir = vec2f(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
    let reduce = max((nw + ne + sw + se) * 0.03125, 0.0078125);
    let rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduce);
    dir = clamp(dir * rcp, vec2f(-8.0), vec2f(8.0)) * t;
    let a = 0.5 * (textureSampleLevel(src, samp, in.uv + dir * (1.0 / 3.0 - 0.5), 0.0).rgb + textureSampleLevel(src, samp, in.uv + dir * (2.0 / 3.0 - 0.5), 0.0).rgb);
    let b = a * 0.5 + 0.25 * (textureSampleLevel(src, samp, in.uv - dir * 0.5, 0.0).rgb + textureSampleLevel(src, samp, in.uv + dir * 0.5, 0.0).rgb);
    let lb = dot(b, vec3f(0.299, 0.587, 0.114));
    col = select(b, a, lb < lo || lb > hi);
  }
  let n = fract(52.9829189 * fract(dot(in.pos.xy, vec2f(0.06711056, 0.00583715))));
  return vec4f(col + (n - 0.5) / 255.0, 1.0);
}
`;

export class PostProcess {
  constructor(device, format) {
    this.device = device;
    this.format = format;
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const down = shader(device, DOWN, 'bloom-down');
    const tone = shader(device, TONE, 'tone');
    const fxaa = shader(device, FXAA, 'fxaa');
    const make = (module, entry, fmt, blend) => device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'fsMain' },
      fragment: { module, entryPoint: entry, targets: [{ format: fmt, blend }] },
    });
    this.downPipe = make(down, 'down', 'rgba16float');
    this.upPipe = make(down, 'down', 'rgba16float', {
      color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
      alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
    });
    this.tonePipe = make(tone, 'tone', 'rgba8unorm');
    this.fxaaPipe = make(fxaa, 'fxaa', format);
    this.thresholds = [device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
      device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })];
    device.queue.writeBuffer(this.thresholds[0], 0, new Float32Array([1.15, 0, 0, 0]));
    device.queue.writeBuffer(this.thresholds[1], 0, new Float32Array([0, 0, 0, 0]));
    this.toneParams = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.key = '';
  }

  _tex(w, h, format) {
    return this.device.createTexture({ size: [w, h], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
  }

  resize(hdrTexture, outW, outH) {
    const key = `${hdrTexture.width}x${hdrTexture.height}>${outW}x${outH}`;
    if (key === this.key && this.hdr === hdrTexture) return;
    this.key = key;
    this.hdr = hdrTexture;
    for (const t of this.mips || []) t.destroy();
    this.ldr?.destroy();
    this.mips = [];
    let w = outW >> 1, h = outH >> 1;
    for (let i = 0; i < 5; i++) {
      this.mips.push(this._tex(Math.max(1, w), Math.max(1, h), 'rgba16float'));
      w >>= 1; h >>= 1;
    }
    this.ldr = this._tex(outW, outH, 'rgba8unorm');
    const d = this.device;
    const bind = (pipe, entries) => d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: entries.map((resource, binding) => ({ binding, resource })) });
    this.downBinds = this.mips.map((m, i) => bind(this.downPipe, [
      (i === 0 ? hdrTexture : this.mips[i - 1]).createView(), this.sampler, { buffer: this.thresholds[i === 0 ? 0 : 1] }]));
    this.upBinds = this.mips.slice(1).map((m) => bind(this.upPipe, [m.createView(), this.sampler, { buffer: this.thresholds[1] }]));
    this.toneBind = bind(this.tonePipe, [hdrTexture.createView(), this.sampler, this.mips[0].createView(), { buffer: this.toneParams }]);
    this.fxaaBind = bind(this.fxaaPipe, [this.ldr.createView(), this.sampler]);
    this.outW = outW;
    this.outH = outH;
  }

  run(encoder, target, exposure = 1) {
    this.device.queue.writeBuffer(this.toneParams, 0, new Float32Array([exposure, 0.11, 1 / this.outW, 1 / this.outH]));
    const pass = (view, pipe, bind, load) => {
      const p = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: load ? 'load' : 'clear', storeOp: 'store' }] });
      p.setPipeline(pipe);
      p.setBindGroup(0, bind);
      p.draw(3);
      p.end();
    };
    for (let i = 0; i < this.mips.length; i++) pass(this.mips[i].createView(), this.downPipe, this.downBinds[i]);
    for (let i = this.mips.length - 2; i >= 0; i--) pass(this.mips[i].createView(), this.upPipe, this.upBinds[i], true);
    pass(this.ldr.createView(), this.tonePipe, this.toneBind);
    pass(target, this.fxaaPipe, this.fxaaBind);
  }
}
