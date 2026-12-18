// Custom WebGPU renderer: shadow map, planar reflection, offscreen scene color with
// refraction copy, transparent post pass, blit to swapchain.
import { M4, V3 } from './math.js';
import * as SH from './shaders.js';

export const DRAW_STRIDE_FLOATS = 64;   // 256 bytes
export const FRAME_STRIDE_FLOATS = 128; // 512 bytes
export const MAX_DRAWS = 2048;

const DEFAULT_ENV = {
  skyHorizon: [0.60, 0.71, 0.82],
  skyZenith: [0.12, 0.29, 0.57],
  skyGround: [0.30, 0.32, 0.35],
  lightDir: [0.42, 0.82, 0.38],
  lightColor: [1.0, 0.95, 0.86],
  lightIntensity: 1.85,
  ambient: [0.36, 0.42, 0.52],
  ambientIntensity: 0.36,
  fogDensity: 0.009,
  waterLevel: -100,
  waveEnergy: 0,
  underwaterFog: 1.1,
  reflection: false,
  reflStrength: 0.9,
  causticStrength: 1.0,
  sunDisk: 1.0,
  shadowCenter: [0, 0, 0],
  shadowRadius: 8,
  clearColor: [0.72, 0.80, 0.87, 1],
};

export class Renderer {
  static async create(canvas, opts = {}) {
    const r = new Renderer(canvas, opts);
    await r.init();
    return r;
  }

  constructor(canvas, opts) {
    this.canvas = canvas;
    this.opts = opts;
    this.renderScale = opts.renderScale || 1.35;
    this.maxDraws = MAX_DRAWS;
    this.drawData = new Float32Array(this.maxDraws * DRAW_STRIDE_FLOATS);
    this.frameData = new Float32Array(2 * FRAME_STRIDE_FLOATS);
    this.drawCount = 0;
    this.cmds = null;
    this.time = 0;
    this.env = { ...DEFAULT_ENV };
    this.meshCache = new Map();
    this.width = 0; this.height = 0;
    this.storageBG = null;
    this.ballCount = 0;
    this._tmpMat = M4.create();
    this._tmpMat2 = M4.create();
    this._tmpVec = V3.create();
  }

  async init() {
    if (!navigator.gpu) throw new Error('当前浏览器不支持 WebGPU');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('无法获取 WebGPU 适配器');
    this.adapterInfo = adapter.info || {};
    const wanted = {
      maxStorageBuffersPerShaderStage: Math.min(16, adapter.limits.maxStorageBuffersPerShaderStage || 8),
      maxStorageBufferBindingSize: Math.min(256 * 1024 * 1024, adapter.limits.maxStorageBufferBindingSize || 134217728),
    };
    this.device = await adapter.requestDevice({ requiredLimits: wanted });
    this.device.lost.then((info) => { console.error('WebGPU device lost:', info.message); });
    this.context = this.canvas.getContext('webgpu');
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({
      device: this.device,
      format: this.format,
      alphaMode: 'opaque',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this._createSamplers();
    this._createLayouts();
    this._createPipelines();
    this._createUniformBuffers();
    this.resize(true);
  }

  _createSamplers() {
    const d = this.device;
    this.linSampler = d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    this.shadowSampler = d.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
  }

  _createLayouts() {
    const d = this.device;
    const vf = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    this.bglFrame = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: vf, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 512 } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
        { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 6, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
      ],
    });
    this.bglDraw = d.createBindGroupLayout({
      entries: [{ binding: 0, visibility: vf, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 256 } }],
    });
    this.bglStorage = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
        { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      ],
    });
    this.bglShadow = d.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }],
    });
    this.bglBlit = d.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
      ],
    });
    this.layoutFrame = d.createPipelineLayout({ bindGroupLayouts: [this.bglFrame] });
    this.layoutMesh = d.createPipelineLayout({ bindGroupLayouts: [this.bglFrame, this.bglDraw] });
    this.layoutStorage = d.createPipelineLayout({ bindGroupLayouts: [this.bglFrame, this.bglDraw, this.bglStorage] });
    this.layoutShadow = d.createPipelineLayout({ bindGroupLayouts: [this.bglShadow, this.bglDraw] });
    this.layoutShadowStorage = d.createPipelineLayout({ bindGroupLayouts: [this.bglShadow, this.bglDraw, this.bglStorage] });
    this.layoutBlit = d.createPipelineLayout({ bindGroupLayouts: [this.bglBlit] });
  }

  _meshVertexLayout() {
    return [{
      arrayStride: 24,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'float32x3' },
      ],
    }];
  }
  _waterVertexLayout() {
    return [{
      arrayStride: 32,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 2, offset: 12, format: 'float32' },
        { shaderLocation: 1, offset: 16, format: 'float32x3' },
      ],
    }];
  }

  _createPipelines() {
    const d = this.device;
    const meshMod = d.createShaderModule({ code: SH.meshWGSL, label: 'mesh' });
    const skyMod = d.createShaderModule({ code: SH.skyWGSL, label: 'sky' });
    const shadowMod = d.createShaderModule({ code: SH.shadowWGSL, label: 'shadow' });
    const ballMod = d.createShaderModule({ code: SH.ballWGSL, label: 'ball' });
    const ballShadowMod = d.createShaderModule({ code: SH.ballShadowWGSL, label: 'ballShadow' });
    const waterMod = d.createShaderModule({ code: SH.waterWGSL, label: 'water' });
    const waterShadowMod = d.createShaderModule({ code: SH.waterShadowWGSL, label: 'waterShadow' });
    const billboardMod = d.createShaderModule({ code: SH.billboardWGSL, label: 'billboard' });
    const blitMod = d.createShaderModule({ code: SH.blitWGSL, label: 'blit' });
    this.modules = { meshMod, skyMod, shadowMod, ballMod, ballShadowMod, waterMod, waterShadowMod, billboardMod, blitMod };

    const depthMain = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' };
    const depthNoWrite = { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less' };
    const blendAlpha = {
      color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
      alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
    };
    const blendAdd = {
      color: { srcFactor: 'src-alpha', dstFactor: 'one', operation: 'add' },
      alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
    };

    const mkMeshPipe = (name, { cull = 'back', blend = null, depthWrite = true, layout = this.layoutMesh, module = meshMod, vs = 'vsMesh', fs = 'fsMesh', vertexLayout = this._meshVertexLayout(), depthCompare = 'less' } = {}) => {
      const key = name;
      this[key] = d.createRenderPipeline({
        layout,
        vertex: { module, entryPoint: vs, buffers: vertexLayout },
        fragment: { module, entryPoint: fs, targets: [{ format: 'rgba8unorm', blend: blend || undefined }] },
        primitive: { topology: 'triangle-list', cullMode: cull, frontFace: 'ccw' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: depthWrite, depthCompare },
      });
    };

    mkMeshPipe('pipeOpaque', { cull: 'back' });
    mkMeshPipe('pipeOpaqueDouble', { cull: 'none' });
    mkMeshPipe('pipeOpaqueFront', { cull: 'front' });
    mkMeshPipe('pipeTransp', { cull: 'back', blend: blendAlpha, depthWrite: false });
    mkMeshPipe('pipeTranspDouble', { cull: 'none', blend: blendAlpha, depthWrite: false });
    mkMeshPipe('pipeTranspFront', { cull: 'front', blend: blendAlpha, depthWrite: false });
    mkMeshPipe('pipeAdditive', { cull: 'none', blend: blendAdd, depthWrite: false });

    // shadow pipelines (depth only)
    const mkShadowPipe = (name, cull, module = shadowMod, vs = 'vsShadow', vertexLayout = this._meshVertexLayout(), layout = this.layoutShadow) => {
      this[name] = d.createRenderPipeline({
        layout,
        vertex: { module, entryPoint: vs, buffers: vertexLayout },
        primitive: { topology: 'triangle-list', cullMode: cull, frontFace: 'ccw' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
      });
    };
    mkShadowPipe('pipeShadow', 'back');
    mkShadowPipe('pipeShadowDouble', 'none');

    // sky
    this.pipeSky = d.createRenderPipeline({
      layout: this.layoutFrame,
      vertex: { module: skyMod, entryPoint: 'vsSky' },
      fragment: { module: skyMod, entryPoint: 'fsSky', targets: [{ format: 'rgba8unorm' }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'always' },
    });

    // balls
    this.pipeBall = d.createRenderPipeline({
      layout: this.layoutStorage,
      vertex: { module: ballMod, entryPoint: 'vsBall', buffers: this._meshVertexLayout() },
      fragment: { module: ballMod, entryPoint: 'fsBall', targets: [{ format: 'rgba8unorm' }] },
      primitive: { topology: 'triangle-list', cullMode: 'back', frontFace: 'ccw' },
      depthStencil: depthMain,
    });
    this.pipeBallDouble = d.createRenderPipeline({
      layout: this.layoutStorage,
      vertex: { module: ballMod, entryPoint: 'vsBall', buffers: this._meshVertexLayout() },
      fragment: { module: ballMod, entryPoint: 'fsBall', targets: [{ format: 'rgba8unorm' }] },
      primitive: { topology: 'triangle-list', cullMode: 'none', frontFace: 'ccw' },
      depthStencil: depthMain,
    });
    this.pipeBallShadow = d.createRenderPipeline({
      layout: this.layoutShadowStorage,
      vertex: { module: ballShadowMod, entryPoint: 'vsBallShadow', buffers: this._meshVertexLayout() },
      primitive: { topology: 'triangle-list', cullMode: 'back', frontFace: 'ccw' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });

    // water
    this.pipeWater = d.createRenderPipeline({
      layout: this.layoutMesh,
      vertex: { module: waterMod, entryPoint: 'vsWater', buffers: this._waterVertexLayout() },
      fragment: { module: waterMod, entryPoint: 'fsWater', targets: [{ format: 'rgba8unorm' }] },
      primitive: { topology: 'triangle-list', cullMode: 'none', frontFace: 'ccw' },
      depthStencil: depthMain,
    });
    this.pipeWaterShadow = d.createRenderPipeline({
      layout: this.layoutShadow,
      vertex: { module: waterShadowMod, entryPoint: 'vsWaterShadow', buffers: this._waterVertexLayout() },
      primitive: { topology: 'triangle-list', cullMode: 'none', frontFace: 'ccw' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });

    // billboards
    const mkBillboard = (name, blend) => {
      this[name] = d.createRenderPipeline({
        layout: this.layoutStorage,
        vertex: { module: billboardMod, entryPoint: 'vsBillboard' },
        fragment: { module: billboardMod, entryPoint: 'fsBillboard', targets: [{ format: 'rgba8unorm', blend }] },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: depthNoWrite,
      });
    };
    mkBillboard('pipeBillboardAlpha', blendAlpha);
    mkBillboard('pipeBillboardAdd', blendAdd);

    // blit
    this.pipeBlit = d.createRenderPipeline({
      layout: this.layoutBlit,
      vertex: { module: blitMod, entryPoint: 'vsBlit' },
      fragment: { module: blitMod, entryPoint: 'fsBlit', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
    });
  }

  _createUniformBuffers() {
    const d = this.device;
    this.frameBuffer = d.createBuffer({
      size: 2 * FRAME_STRIDE_FLOATS * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.drawBuffer = d.createBuffer({
      size: this.maxDraws * DRAW_STRIDE_FLOATS * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.shadowFrameBuffer = d.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.bgShadow = d.createBindGroup({
      layout: this.bglShadow,
      entries: [{ binding: 0, resource: { buffer: this.shadowFrameBuffer } }],
    });
  }

  resize(force = false) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(2, Math.floor(this.canvas.clientWidth * dpr));
    const ch = Math.max(2, Math.floor(this.canvas.clientHeight * dpr));
    let scale = this.renderScale;
    const pixels = cw * ch;
    if (pixels > 8.3e6) scale = Math.min(scale, 1.0);       // ~4K
    else if (pixels > 3.7e6) scale = Math.min(scale, 1.15); // ~1440p
    const w = Math.max(2, Math.floor(cw * scale));
    const h = Math.max(2, Math.floor(ch * scale));
    if (!force && w === this.width && h === this.height && cw === this.canvasWidth && ch === this.canvasHeight) return;
    this.width = w; this.height = h;
    this.canvasWidth = cw; this.canvasHeight = ch;
    this.canvas.width = cw; this.canvas.height = ch;
    this._destroyTargets();
    const d = this.device;
    const tex = (width, height, format, usage) => d.createTexture({
      size: [width, height], format, usage,
    });
    const R = GPUTextureUsage.RENDER_ATTACHMENT, T = GPUTextureUsage.TEXTURE_BINDING, CS = GPUTextureUsage.COPY_SRC, CD = GPUTextureUsage.COPY_DST;
    this.sceneColor = tex(w, h, 'rgba8unorm', R | T | CS);
    this.sceneColorView = this.sceneColor.createView();
    this.sceneCopy = tex(w, h, 'rgba8unorm', CD | T);
    this.sceneCopyView = this.sceneCopy.createView();
    this.sceneDepth = tex(w, h, 'depth32float', R | CS);
    this.sceneDepthView = this.sceneDepth.createView();
    this.sceneDepthCopy = tex(w, h, 'depth32float', CD | T);
    this.sceneDepthCopyView = this.sceneDepthCopy.createView();
    const rw = Math.max(2, Math.floor(w / 2)), rh = Math.max(2, Math.floor(h / 2));
    this.reflColor = tex(rw, rh, 'rgba8unorm', R | T);
    this.reflColorView = this.reflColor.createView();
    this.reflDepth = tex(rw, rh, 'depth32float', R);
    this.reflDepthView = this.reflDepth.createView();
    if (!this.shadowMap) {
      this.shadowMap = tex(2048, 2048, 'depth32float', R | T | CS);
      this.shadowMapView = this.shadowMap.createView();
      this.dummyTex = tex(1, 1, 'rgba8unorm', T | CD);
      this.dummyTexView = this.dummyTex.createView();
      d.queue.writeBuffer; // no-op
      // initialize dummy tex via a tiny copy from a mapped buffer is overkill; clear via render pass not needed (never sampled meaningfully)
    }
    this.bgFrame = d.createBindGroup({
      layout: this.bglFrame,
      entries: [
        { binding: 0, resource: { buffer: this.frameBuffer, offset: 0, size: 512 } },
        { binding: 1, resource: this.shadowMapView },
        { binding: 2, resource: this.shadowSampler },
        { binding: 3, resource: this.sceneCopyView },
        { binding: 4, resource: this.sceneDepthCopyView },
        { binding: 5, resource: this.reflColorView },
        { binding: 6, resource: this.linSampler },
      ],
    });
    // reflection-pass variant: reflColor is the pass attachment, so bind a dummy there
    this.bgFrameRefl = d.createBindGroup({
      layout: this.bglFrame,
      entries: [
        { binding: 0, resource: { buffer: this.frameBuffer, offset: 0, size: 512 } },
        { binding: 1, resource: this.shadowMapView },
        { binding: 2, resource: this.shadowSampler },
        { binding: 3, resource: this.sceneCopyView },
        { binding: 4, resource: this.sceneDepthCopyView },
        { binding: 5, resource: this.dummyTexView },
        { binding: 6, resource: this.linSampler },
      ],
    });
    this.bgBlit = d.createBindGroup({
      layout: this.bglBlit,
      entries: [
        { binding: 0, resource: this.sceneColorView },
        { binding: 1, resource: this.linSampler },
      ],
    });
    this.bgDraw = d.createBindGroup({
      layout: this.bglDraw,
      entries: [{ binding: 0, resource: { buffer: this.drawBuffer, offset: 0, size: 256 } }],
    });
  }

  _destroyTargets() {
    for (const k of ['sceneColor', 'sceneCopy', 'sceneDepth', 'sceneDepthCopy', 'reflColor', 'reflDepth']) {
      if (this[k]) { this[k].destroy(); this[k] = null; }
    }
  }

  // ---------- meshes ----------
  uploadMesh(built, label = 'mesh') {
    const d = this.device;
    const vb = d.createBuffer({ size: built.vertices.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(vb, 0, built.vertices);
    const ib = d.createBuffer({ size: built.indices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(ib, 0, built.indices);
    return { vb, ib, indexCount: built.indexCount, vertexCount: built.vertexCount, label };
  }

  getMesh(key, builder) {
    if (!this.meshCache.has(key)) this.meshCache.set(key, this.uploadMesh(builder(), key));
    return this.meshCache.get(key);
  }

  createDynamicMesh(maxVerts, maxIndices, label = 'dyn') {
    const d = this.device;
    const vb = d.createBuffer({ size: maxVerts * 24, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    const ib = d.createBuffer({ size: maxIndices * 4, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    return {
      vb, ib, maxVerts, maxIndices, label,
      vertexCount: 0, indexCount: 0,
      update(vertices, indices, vertexCount, indexCount) {
        const vc = Math.min(vertexCount, maxVerts);
        const ic = Math.min(indexCount, maxIndices);
        if (vc > 0) d.queue.writeBuffer(vb, 0, vertices.buffer, vertices.byteOffset, vc * 24);
        if (ic > 0) d.queue.writeBuffer(ib, 0, indices.buffer, indices.byteOffset, ic * 4);
        this.vertexCount = vc; this.indexCount = ic;
      },
    };
  }

  setStorage(bg) { this.storageBG = bg; }

  createStorageBG(buffer0, buffer1) {
    return this.device.createBindGroup({
      layout: this.bglStorage,
      entries: [
        { binding: 0, resource: { buffer: buffer0 } },
        { binding: 1, resource: { buffer: buffer1 } },
      ],
    });
  }

  // ---------- frame ----------
  beginFrame(camera, env = {}, time = 0) {
    this.resize();
    this.time = time;
    this.env = { ...DEFAULT_ENV, ...env };
    this.drawCount = 0;
    this.cmds = { shadow: [], opaque: [], pre: [], post: [] };
    this.skyRequested = false;
    this.waterCmd = null;
    this.waterSlot = -1;
    this.ballSlot = -1;
    this.ballPasses = { shadow: false, opaque: false };
    this.billboardCmds = [];
    this.camera = camera;
    this._writeFrameUniforms(camera, 0, false);
    if (this.env.reflection) this._writeFrameUniforms(camera, FRAME_STRIDE_FLOATS, true);
  }

  _writeFrameUniforms(camera, slotFloats, isReflection) {
    const f = this.frameData;
    const o = slotFloats;
    const env = this.env;
    let viewProj = camera.viewProj;
    let invViewProj;
    if (isReflection) {
      // mirror about water level
      const L = env.waterLevel;
      const mirror = M4.create();
      mirror[5] = -1; mirror[13] = 2 * L;
      const rp = M4.multiply(M4.create(), camera.viewProj, mirror);
      viewProj = rp;
      invViewProj = M4.invert(M4.create(), rp);
    } else {
      invViewProj = M4.invert(M4.create(), camera.viewProj);
    }
    f.set(viewProj, o + 0);
    f.set(invViewProj, o + 16);
    // shadow matrix
    const ld = V3.norm(V3.create(), env.lightDir);
    const center = env.shadowCenter;
    const dist = env.shadowRadius * 2.2 + 4;
    const eye = [center[0] + ld[0] * dist, center[1] + ld[1] * dist, center[2] + ld[2] * dist];
    const up = Math.abs(ld[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0];
    const lightView = M4.lookAt(M4.create(), eye, center, up);
    const R = env.shadowRadius;
    const lightProj = M4.ortho(M4.create(), -R, R, -R, R, 0.5, dist + R * 2);
    const shadowMat = M4.multiply(M4.create(), lightProj, lightView);
    f.set(shadowMat, o + 32);
    this._lightViewProj = shadowMat;
    f[o + 48] = camera.pos[0]; f[o + 49] = camera.pos[1]; f[o + 50] = camera.pos[2]; f[o + 51] = this.time;
    // camera basis from view matrix
    const v = camera.view;
    f[o + 52] = v[0]; f[o + 53] = v[4]; f[o + 54] = v[8]; f[o + 55] = 0;
    f[o + 56] = v[1]; f[o + 57] = v[5]; f[o + 58] = v[9]; f[o + 59] = 0;
    f[o + 60] = ld[0]; f[o + 61] = ld[1]; f[o + 62] = ld[2]; f[o + 63] = env.lightIntensity;
    f[o + 64] = env.lightColor[0]; f[o + 65] = env.lightColor[1]; f[o + 66] = env.lightColor[2]; f[o + 67] = 1;
    f[o + 68] = env.ambient[0] * env.ambientIntensity;
    f[o + 69] = env.ambient[1] * env.ambientIntensity;
    f[o + 70] = env.ambient[2] * env.ambientIntensity;
    f[o + 71] = env.fogDensity;
    f[o + 72] = this.width; f[o + 73] = this.height; f[o + 74] = 1 / this.width; f[o + 75] = 1 / this.height;
    f[o + 76] = env.waterLevel; f[o + 77] = env.waveEnergy; f[o + 78] = this.time; f[o + 79] = env.underwaterFog;
    f[o + 80] = env.reflStrength; f[o + 81] = env.causticStrength; f[o + 82] = 1.0; f[o + 83] = isReflection ? 1 : 0;
    f.set(env.skyHorizon, o + 84); f[o + 87] = 1;
    f.set(env.skyZenith, o + 88); f[o + 91] = 1;
    f.set(env.skyGround, o + 92); f[o + 95] = 1;
    f[o + 96] = camera.near || 0.05; f[o + 97] = camera.far || 120; f[o + 98] = env.sunDisk; f[o + 99] = 0;
  }

  sky() { this.skyRequested = true; }

  _allocDraw() {
    if (this.drawCount >= this.maxDraws) throw new Error('draw call budget exceeded');
    return this.drawCount++;
  }

  _writeDraw(slot, model, material) {
    const d = this.drawData;
    const o = slot * DRAW_STRIDE_FLOATS;
    d.set(model, o);
    const nm = M4.normalFromModel(this._tmpMat2, model);
    d.set(nm, o + 16);
    const c = material.color || [1, 1, 1, 1];
    d[o + 32] = c[0]; d[o + 33] = c[1]; d[o + 34] = c[2]; d[o + 35] = c[3] ?? 1;
    d[o + 36] = material.rough ?? 0.6;
    d[o + 37] = material.metal ?? 0.0;
    d[o + 38] = material.emissive ?? 0.0;
    d[o + 39] = material.alphaMul ?? 1.0;
    const fl = material.flags || {};
    d[o + 40] = fl.refraction ? 1 : 0;
    d[o + 41] = fl.underwater ? 1 : 0;
    d[o + 42] = fl.caustics ? 1 : 0;
    d[o + 43] = fl.unlit ? 1 : 0;
    d[o + 44] = material.refractStrength ?? 0.02;
    d[o + 45] = material.fogMul ?? 1.0;
    d[o + 46] = material.specBoost ?? 1.0;
    d[o + 47] = material.rimPower ?? 3.0;
    d[o + 48] = material.wrap ?? 0.0;
    d[o + 49] = material.shadowStrength ?? 1.0;
    d[o + 50] = material.fresnelAlpha ?? 0.0;
    d[o + 51] = material.shadowBiasMul ?? 1.0;
    d[o + 52] = material.filterMode ?? 0;
    d[o + 53] = material.sizeScale ?? 0.05;
    d[o + 54] = material.timeOffset ?? 0;
    d[o + 55] = material.tintMix ?? 0.5;
    const t2 = material.tint2 || [0, 0, 0];
    d[o + 56] = t2[0]; d[o + 57] = t2[1]; d[o + 58] = t2[2];
    d[o + 59] = material.flipNormal ? 1 : 0;
  }

  // pass: 'opaque' | 'pre' | 'post' | 'shadow'
  mesh(meshHandle, model, material = {}, opts = {}) {
    const slot = this._allocDraw();
    this._writeDraw(slot, model, material);
    const cmd = { slot, mesh: meshHandle, material, doubleSided: !!opts.doubleSided, cullFront: !!opts.cullFront, additive: !!opts.additive };
    const pass = opts.pass || 'opaque';
    if (pass === 'shadow') this.cmds.shadow.push(cmd);
    else this.cmds[pass].push(cmd);
    if (opts.shadow && pass !== 'shadow') this.cmds.shadow.push(cmd);
    return cmd;
  }

  balls(opts = {}) {
    if (this.ballSlot < 0) {
      this.ballSlot = this._allocDraw();
      this._writeDraw(this.ballSlot, M4.create(), opts.material || {});
    }
    if (opts.shadow) this.ballPasses.shadow = true;
    if (opts.pass === 'opaque' || !opts.pass) this.ballPasses.opaque = true;
  }

  water(handle, material = {}) {
    this.waterCmd = handle; // {vb, ib, indirect, shadow: bool}
    if (this.waterSlot < 0) {
      this.waterSlot = this._allocDraw();
      this._writeDraw(this.waterSlot, M4.create(), material);
    }
  }

  billboards(opts = {}) {
    const slot = this._allocDraw();
    const model = M4.create();
    this._writeDraw(slot, model, opts.material || {});
    this.billboardCmds.push({
      slot,
      pass: opts.pass || 'post',
      additive: !!opts.additive,
      count: opts.count || 0,
    });
  }

  _pipeForCmd(cmd, passKind) {
    // passKind: 'opaque' | 'transp' | 'additive' | 'reflection-opaque' | 'reflection-transp'
    if (passKind === 'reflection-opaque') return cmd.doubleSided ? this.pipeOpaqueDouble : this.pipeOpaqueDouble;
    if (passKind === 'reflection-transp') return this.pipeTranspDouble;
    if (passKind === 'additive') return this.pipeAdditive;
    if (passKind === 'transp') {
      if (cmd.cullFront) return this.pipeTranspFront;
      return cmd.doubleSided ? this.pipeTranspDouble : this.pipeTransp;
    }
    if (cmd.cullFront) return this.pipeOpaqueFront;
    return cmd.doubleSided ? this.pipeOpaqueDouble : this.pipeOpaque;
  }

  endFrame() {
    const d = this.device;
    // upload uniforms
    d.queue.writeBuffer(this.frameBuffer, 0, this.frameData);
    if (this.drawCount > 0) {
      d.queue.writeBuffer(this.drawBuffer, 0, this.drawData.buffer, 0, this.drawCount * DRAW_STRIDE_FLOATS * 4);
    }
    // shadow frame uniform
    const sf = new Float32Array(32);
    sf.set(this._lightViewProj, 0);
    d.queue.writeBuffer(this.shadowFrameBuffer, 0, sf);

    const encoder = d.createCommandEncoder();
    const cmds = this.cmds;

    // ---- shadow pass ----
    const hasShadow = cmds.shadow.length > 0 || this.ballPasses.shadow || (this.waterCmd && this.waterCmd.shadow);
    if (hasShadow) {
      const pass = encoder.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: this.shadowMapView,
          depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store',
        },
      });
      pass.setBindGroup(0, this.bgShadow);
      for (const cmd of cmds.shadow) {
        pass.setPipeline(cmd.doubleSided ? this.pipeShadowDouble : this.pipeShadow);
        pass.setBindGroup(1, this.bgDraw, [cmd.slot * 256]);
        pass.setVertexBuffer(0, cmd.mesh.vb);
        pass.setIndexBuffer(cmd.mesh.ib, 'uint32');
        pass.drawIndexed(cmd.mesh.indexCount);
      }
      if (this.ballPasses.shadow && this.storageBG && this._ballMesh) {
        pass.setPipeline(this.pipeBallShadow);
        pass.setBindGroup(1, this.bgDraw, [Math.max(0, this.ballSlot) * 256]);
        pass.setBindGroup(2, this.storageBG);
        pass.setVertexBuffer(0, this._ballMesh.vb);
        pass.setIndexBuffer(this._ballMesh.ib, 'uint32');
        pass.drawIndexed(this._ballMesh.indexCount, this.ballCount);
      }
      if (this.waterCmd && this.waterCmd.shadow) {
        pass.setPipeline(this.pipeWaterShadow);
        pass.setBindGroup(1, this.bgDraw, [Math.max(0, this.waterSlot) * 256]);
        pass.setVertexBuffer(0, this.waterCmd.vb);
        pass.setIndexBuffer(this.waterCmd.ib, 'uint32');
        pass.drawIndexedIndirect(this.waterCmd.indirect, 0);
      }
      pass.end();
    }

    // ---- reflection pass ----
    if (this.env.reflection) {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: this.reflColorView,
          clearValue: { r: this.env.skyHorizon[0], g: this.env.skyHorizon[1], b: this.env.skyHorizon[2], a: 1 },
          loadOp: 'clear', storeOp: 'store',
        }],
        depthStencilAttachment: {
          view: this.reflDepthView,
          depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store',
        },
      });
      pass.setBindGroup(0, this.bgFrameRefl, [FRAME_STRIDE_FLOATS * 4]);
      if (this.skyRequested) {
        pass.setPipeline(this.pipeSky);
        pass.draw(3);
      }
      for (const cmd of cmds.opaque) this._encodeMeshCmd(pass, cmd, 'reflection-opaque');
      for (const cmd of cmds.pre) this._encodeMeshCmd(pass, cmd, 'reflection-transp');
      if (this.ballPasses.opaque && this.storageBG && this._ballMesh) {
        pass.setPipeline(this.pipeBallDouble);
        pass.setBindGroup(1, this.bgDraw, [Math.max(0, this.ballSlot) * 256]);
        pass.setBindGroup(2, this.storageBG);
        pass.setVertexBuffer(0, this._ballMesh.vb);
        pass.setIndexBuffer(this._ballMesh.ib, 'uint32');
        pass.drawIndexed(this._ballMesh.indexCount, this.ballCount);
      }
      pass.end();
    }

    // ---- scene pass ----
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: this.sceneColorView,
          clearValue: { r: this.env.clearColor[0], g: this.env.clearColor[1], b: this.env.clearColor[2], a: 1 },
          loadOp: 'clear', storeOp: 'store',
        }],
        depthStencilAttachment: {
          view: this.sceneDepthView,
          depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store',
        },
      });
      pass.setBindGroup(0, this.bgFrame, [0]);
      if (this.skyRequested) {
        pass.setPipeline(this.pipeSky);
        pass.draw(3);
      }
      for (const cmd of cmds.opaque) this._encodeMeshCmd(pass, cmd, 'opaque');
      if (this.ballPasses.opaque && this.storageBG && this._ballMesh) {
        pass.setPipeline(this.pipeBall);
        pass.setBindGroup(1, this.bgDraw, [Math.max(0, this.ballSlot) * 256]);
        pass.setBindGroup(2, this.storageBG);
        pass.setVertexBuffer(0, this._ballMesh.vb);
        pass.setIndexBuffer(this._ballMesh.ib, 'uint32');
        pass.drawIndexed(this._ballMesh.indexCount, this.ballCount);
      }
      for (const cmd of cmds.pre) this._encodeMeshCmd(pass, cmd, cmd.additive ? 'additive' : 'transp');
      for (const b of this.billboardCmds) {
        if (b.pass !== 'pre') continue;
        this._encodeBillboard(pass, b);
      }
      pass.end();
    }

    // ---- copy scene color + depth for refraction ----
    encoder.copyTextureToTexture(
      { texture: this.sceneColor }, { texture: this.sceneCopy },
      [this.width, this.height, 1],
    );
    encoder.copyTextureToTexture(
      { texture: this.sceneDepth }, { texture: this.sceneDepthCopy },
      [this.width, this.height, 1],
    );

    // ---- post pass (water, jelly, spray) ----
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: this.sceneColorView,
          loadOp: 'load', storeOp: 'store',
        }],
        depthStencilAttachment: {
          view: this.sceneDepthView,
          depthLoadOp: 'load', depthStoreOp: 'store',
        },
      });
      pass.setBindGroup(0, this.bgFrame, [0]);
      if (this.waterCmd) {
        pass.setPipeline(this.pipeWater);
        pass.setBindGroup(1, this.bgDraw, [Math.max(0, this.waterSlot) * 256]);
        pass.setVertexBuffer(0, this.waterCmd.vb);
        pass.setIndexBuffer(this.waterCmd.ib, 'uint32');
        pass.drawIndexedIndirect(this.waterCmd.indirect, 0);
      }
      for (const cmd of cmds.post) this._encodeMeshCmd(pass, cmd, cmd.additive ? 'additive' : 'transp');
      for (const b of this.billboardCmds) {
        if (b.pass !== 'post') continue;
        this._encodeBillboard(pass, b);
      }
      pass.end();
    }

    // ---- blit to swapchain ----
    {
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: this.context.getCurrentTexture().createView(),
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
          loadOp: 'clear', storeOp: 'store',
        }],
      });
      pass.setPipeline(this.pipeBlit);
      pass.setBindGroup(0, this.bgBlit);
      pass.draw(3);
      pass.end();
    }

    d.queue.submit([encoder.finish()]);
  }

  _encodeMeshCmd(pass, cmd, kind) {
    pass.setPipeline(this._pipeForCmd(cmd, kind));
    pass.setBindGroup(1, this.bgDraw, [cmd.slot * 256]);
    pass.setVertexBuffer(0, cmd.mesh.vb);
    pass.setIndexBuffer(cmd.mesh.ib, 'uint32');
    pass.drawIndexed(cmd.mesh.indexCount);
  }

  _encodeBillboard(pass, b) {
    if (!this.storageBG || b.count <= 0) return;
    pass.setPipeline(b.additive ? this.pipeBillboardAdd : this.pipeBillboardAlpha);
    pass.setBindGroup(1, this.bgDraw, [b.slot * 256]);
    pass.setBindGroup(2, this.storageBG);
    pass.draw(6, b.count);
  }

  setBallMesh(meshHandle, count) {
    this._ballMesh = meshHandle;
    this.ballCount = count;
  }

  async waitIdle() {
    await this.device.queue.onSubmittedWorkDone();
  }
}
