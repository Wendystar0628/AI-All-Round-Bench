// Shared HDR Post-Processing: thresholded bloom (quarter-res separable blur) + ACES Filmic + subtle vignette.

import { createShaderModuleChecked, createTexture2D } from './gpu.js';

const POST_WGSL = /* wgsl */`
struct PostParams {
  invSize: vec2<f32>,
  bloomStrength: f32,
  exposure: f32,
  dir: vec2<f32>,
  threshold: f32,
  vignette: f32,
};

@group(0) @binding(0) var<uniform> params: PostParams;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var srcTex: texture_2d<f32>;
@group(0) @binding(3) var bloomTex: texture_2d<f32>;

struct VSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vsFullscreen(@builtin(vertex_index) vid: u32) -> VSOut {
  var p = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0)
  );
  var out: VSOut;
  let xy = p[vid];
  out.pos = vec4<f32>(xy, 0.0, 1.0);
  out.uv = vec2<f32>(xy.x * 0.5 + 0.5, 0.5 - xy.y * 0.5);
  return out;
}

@fragment
fn fsBright(in: VSOut) -> @location(0) vec4<f32> {
  let c = textureSampleLevel(srcTex, samp, in.uv, 0.0).rgb;
  let luma = dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
  let soft = max(luma - params.threshold, 0.0) / max(luma, 0.001);
  return vec4<f32>(c * soft, 1.0);
}

@fragment
fn fsBlur(in: VSOut) -> @location(0) vec4<f32> {
  let step = params.dir * params.invSize;
  var acc = textureSampleLevel(srcTex, samp, in.uv, 0.0).rgb * 0.227027;
  acc += textureSampleLevel(srcTex, samp, in.uv + step * 1.384615, 0.0).rgb * 0.316216;
  acc += textureSampleLevel(srcTex, samp, in.uv - step * 1.384615, 0.0).rgb * 0.316216;
  acc += textureSampleLevel(srcTex, samp, in.uv + step * 3.230769, 0.0).rgb * 0.070270;
  acc += textureSampleLevel(srcTex, samp, in.uv - step * 3.230769, 0.0).rgb * 0.070270;
  return vec4<f32>(acc, 1.0);
}

fn acesFilm(x: vec3<f32>) -> vec3<f32> {
  let a = 2.51;
  let b = 0.03;
  let c = 2.43;
  let d = 0.59;
  let e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3<f32>(0.0), vec3<f32>(1.0));
}

@fragment
fn fsComposite(in: VSOut) -> @location(0) vec4<f32> {
  var hdr = textureSampleLevel(srcTex, samp, in.uv, 0.0).rgb;
  let bloom = textureSampleLevel(bloomTex, samp, in.uv, 0.0).rgb;
  hdr += bloom * params.bloomStrength;
  hdr *= params.exposure;

  var col = acesFilm(hdr);

  // Subtle architectural studio vignette
  let d = in.uv - vec2<f32>(0.5, 0.5);
  let vig = 1.0 - dot(d, d) * params.vignette;
  col *= clamp(vig, 0.72, 1.0);

  // Linear -> sRGB handled automatically if canvas format is *-srgb (invGamma = 1.0), else explicit 1/2.2
  col = pow(max(col, vec3<f32>(0.0)), vec3<f32>(params.threshold));
  return vec4<f32>(col, 1.0);
}
`;

export class PostProcessor {
  constructor(device, outputFormat) {
    this.device = device;
    this.outputFormat = outputFormat;
    this.invGamma = String(outputFormat).endsWith('-srgb') ? 1.0 : 1.0 / 2.2;
    this.width = 0;
    this.height = 0;
    this.sampler = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    });

    this.uBright = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.uBlurH = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.uBlurV = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.uComp = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

    this.bgl = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      ],
    });
    this.layout = device.createPipelineLayout({ bindGroupLayouts: [this.bgl] });

    this.hdrTex = null;
    this.bloomA = null;
    this.bloomB = null;
    this.dummyTex = createTexture2D(this.device, 1, 1, 'rgba16float', GPUTextureUsage.TEXTURE_BINDING, 1, 'postDummy');
    this.dummyView = this.dummyTex.createView();
    this.ready = false;
  }

  async init() {
    const mod = await createShaderModuleChecked(this.device, POST_WGSL, 'post');
    const mk = (entryPoint, targetFormat) => this.device.createRenderPipeline({
      layout: this.layout,
      vertex: { module: mod, entryPoint: 'vsFullscreen' },
      fragment: { module: mod, entryPoint, targets: [{ format: targetFormat }] },
      primitive: { topology: 'triangle-list' },
    });
    this.pBright = mk('fsBright', 'rgba16float');
    this.pBlur = mk('fsBlur', 'rgba16float');
    this.pComp = mk('fsComposite', this.outputFormat);
    this.ready = true;
  }

  ensureSize(width, height) {
    if (this.width === width && this.height === height && this.hdrTex) return;
    this.width = width;
    this.height = height;
    const bw = Math.max(1, Math.floor(width / 4));
    const bh = Math.max(1, Math.floor(height / 4));

    if (this.hdrTex) this.hdrTex.destroy();
    if (this.bloomA) this.bloomA.destroy();
    if (this.bloomB) this.bloomB.destroy();

    const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST;
    this.hdrTex = createTexture2D(this.device, width, height, 'rgba16float', usage, 1, 'hdr');
    this.bloomA = createTexture2D(this.device, bw, bh, 'rgba16float', usage, 1, 'bloomA');
    this.bloomB = createTexture2D(this.device, bw, bh, 'rgba16float', usage, 1, 'bloomB');

    this.hdrView = this.hdrTex.createView();
    this.bloomAView = this.bloomA.createView();
    this.bloomBView = this.bloomB.createView();

  this.device.queue.writeBuffer(this.uBright, 0, new Float32Array([1 / width, 1 / height, 0, 1, 0, 0, 1.35, 0]));
    this.device.queue.writeBuffer(this.uBlurH, 0, new Float32Array([1 / bw, 1 / bh, 0, 1, 1.15, 0, 1, 0]));
    this.device.queue.writeBuffer(this.uBlurV, 0, new Float32Array([1 / bw, 1 / bh, 0, 1, 0, 1.15, 1, 0]));
    this.device.queue.writeBuffer(this.uComp, 0, new Float32Array([1 / width, 1 / height, 0.16, 0.92, 0, 0, this.invGamma, 0.28]));

    const mkBG = (uBuf, src, blm) => this.device.createBindGroup({
      layout: this.bgl,
      entries: [
        { binding: 0, resource: { buffer: uBuf } },
        { binding: 1, resource: this.sampler },
        { binding: 2, resource: src },
        { binding: 3, resource: blm },
      ],
    });
    this.bgBright = mkBG(this.uBright, this.hdrView, this.dummyView);
    this.bgBlurH = mkBG(this.uBlurH, this.bloomAView, this.dummyView);
    this.bgBlurV = mkBG(this.uBlurV, this.bloomBView, this.dummyView);
    this.bgComp = mkBG(this.uComp, this.hdrView, this.bloomAView);
  }

  encode(encoder, targetView, bloomStrength = 0.22, exposure = 1.04) {
    this.device.queue.writeBuffer(
      this.uComp,
      0,
      new Float32Array([1 / this.width, 1 / this.height, bloomStrength, exposure, 0, 0, this.invGamma, 0.22]),
    );

    const run = (view, pipe, bg) => {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view,
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
          loadOp: 'clear',
          storeOp: 'store',
        }],
      });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, bg);
      pass.draw(3);
      pass.end();
    };

    run(this.bloomAView, this.pBright, this.bgBright);
    run(this.bloomBView, this.pBlur, this.bgBlurH);
    run(this.bloomAView, this.pBlur, this.bgBlurV);
    run(targetView, this.pComp, this.bgComp);
  }
}
