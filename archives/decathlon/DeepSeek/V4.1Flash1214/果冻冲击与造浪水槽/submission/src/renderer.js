// WebGPU renderer: HDR studio scene, shadow map, PBR meshes, translucent jelly,
// screen-space fluid surface from GPU particles, glass and grading.
import {
  mat4Identity, mat4Perspective, mat4LookAt, mat4Ortho, mat4Multiply, mat4Invert, sampleOrbit,
} from './math.js';
import {
  BACKGROUND_WGSL, SHADOW_WGSL, PBR_WGSL, BALL_INSTANCED_WGSL, BALL_SHADOW_WGSL,
  JELLY_WGSL, GLASS_WGSL, FLUID_DEPTH_WGSL, FLUID_THICK_WGSL, FLUID_BLUR_WGSL,
  FLUID_COMPOSITE_WGSL, TONEMAP_WGSL,
} from './shaders.js';

const VERTEX_LAYOUT = {
  arrayStride: 32,
  stepMode: 'vertex',
  attributes: [
    { shaderLocation: 0, offset: 0, format: 'float32x3' },
    { shaderLocation: 1, offset: 12, format: 'float32x3' },
    { shaderLocation: 2, offset: 24, format: 'float32x2' },
  ],
};

const BLEND_ALPHA = {
  color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
};
const BLEND_ADD = {
  color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
  alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
};

function align4(n) { return Math.ceil(n / 4) * 4; }

export class Renderer {
  constructor(device, context, canvas) {
    this.device = device;
    this.context = context;
    this.canvas = canvas;
    this.formats = { canvas: navigator.gpu.getPreferredCanvasFormat() };
    this.meshes = new Map();
    this.jellyPieces = new WeakSet();
    this.objStride = 256;
    this.maxObjects = 80;
    this.rtW = 0; this.rtH = 0;
    this.cssW = 0; this.cssH = 0;
    this.dpr = 1;
    this.fluidParticles = null;
    this.fluidCount = 0;
    this.ballBGKey = null;
    this.ballBG = null;
    this._identity = mat4Identity();
    this._camRight = [1, 0, 0];
    this._camUp = [0, 1, 0];
  }

  async init() {
    const device = this.device;
    const modules = {};
    const defs = {
      background: BACKGROUND_WGSL, shadow: SHADOW_WGSL, pbr: PBR_WGSL,
      ballInst: BALL_INSTANCED_WGSL, ballShadow: BALL_SHADOW_WGSL, jelly: JELLY_WGSL,
      glass: GLASS_WGSL, fluidDepth: FLUID_DEPTH_WGSL, fluidThick: FLUID_THICK_WGSL,
      fluidBlur: FLUID_BLUR_WGSL, fluidComposite: FLUID_COMPOSITE_WGSL, tonemap: TONEMAP_WGSL,
    };
    for (const [name, code] of Object.entries(defs)) {
      const mod = device.createShaderModule({ label: name, code });
      const info = await mod.getCompilationInfo();
      const errs = info.messages.filter((m) => m.type === 'error');
      if (errs.length) {
        const msg = errs.map((e) => `${name}:${e.lineNum}:${e.linePos} ${e.message}`).join('\n');
        console.error('Shader compile errors:\n' + msg);
        throw new Error('WGSL compile error in ' + name + '\n' + msg);
      }
      for (const m of info.messages) if (m.type === 'warning') console.warn(`[wgsl ${name}] ${m.lineNum}:${m.linePos} ${m.message}`);
      modules[name] = mod;
    }
    this.modules = modules;

    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    const frag = GPUShaderStage.FRAGMENT;
    const vert = GPUShaderStage.VERTEX;

    this.frameBGL = device.createBindGroupLayout({ label: 'frameBGL', entries: [
      { binding: 0, visibility: VF, buffer: { type: 'uniform' } },
      { binding: 1, visibility: frag, texture: { sampleType: 'depth' } },
      { binding: 2, visibility: frag, sampler: { type: 'comparison' } },
    ]});
    this.shadowFrameBGL = device.createBindGroupLayout({ label: 'shadowFrameBGL', entries: [
      { binding: 0, visibility: VF, buffer: { type: 'uniform' } },
    ]});
    this.objectBGL = device.createBindGroupLayout({ label: 'objectBGL', entries: [
      { binding: 0, visibility: VF, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 0 } },
    ]});
    this.ballDataBGL = device.createBindGroupLayout({ label: 'ballDataBGL', entries: [
      { binding: 0, visibility: vert, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: vert, buffer: { type: 'read-only-storage' } },
    ]});
    this.fluidBGL = device.createBindGroupLayout({ label: 'fluidBGL', entries: [
      { binding: 0, visibility: VF, buffer: { type: 'uniform' } },
      { binding: 1, visibility: vert, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: frag, texture: { sampleType: 'depth' } },
    ]});
    this.blurBGL = device.createBindGroupLayout({ label: 'blurBGL', entries: [
      { binding: 0, visibility: frag, texture: { sampleType: 'unfilterable-float' } },
      { binding: 1, visibility: frag, buffer: { type: 'uniform' } },
    ]});
    this.compositeBGL = device.createBindGroupLayout({ label: 'compositeBGL', entries: [
      { binding: 0, visibility: frag, buffer: { type: 'uniform' } },
      { binding: 1, visibility: frag, texture: { sampleType: 'float' } },
      { binding: 2, visibility: frag, texture: { sampleType: 'depth' } },
      { binding: 3, visibility: frag, texture: { sampleType: 'unfilterable-float' } },
      { binding: 4, visibility: frag, texture: { sampleType: 'unfilterable-float' } },
      { binding: 5, visibility: frag, texture: { sampleType: 'float' } },
      { binding: 6, visibility: frag, sampler: { type: 'filtering' } },
    ]});
    this.tonemapBGL = device.createBindGroupLayout({ label: 'tonemapBGL', entries: [
      { binding: 0, visibility: frag, texture: { sampleType: 'float' } },
      { binding: 1, visibility: frag, sampler: { type: 'filtering' } },
      { binding: 2, visibility: frag, buffer: { type: 'uniform' } },
    ]});

    this.frameLayout = device.createPipelineLayout({ bindGroupLayouts: [this.frameBGL] });
    this.meshLayout = device.createPipelineLayout({ bindGroupLayouts: [this.frameBGL, this.objectBGL] });
    this.ballLayout = device.createPipelineLayout({ bindGroupLayouts: [this.frameBGL, this.ballDataBGL] });
    this.shadowMeshLayout = device.createPipelineLayout({ bindGroupLayouts: [this.shadowFrameBGL, this.objectBGL] });
    this.shadowBallLayout = device.createPipelineLayout({ bindGroupLayouts: [this.shadowFrameBGL, this.ballDataBGL] });
    this.fluidLayout = device.createPipelineLayout({ bindGroupLayouts: [this.fluidBGL] });
    this.blurLayout = device.createPipelineLayout({ bindGroupLayouts: [this.blurBGL] });
    this.compositeLayout = device.createPipelineLayout({ bindGroupLayouts: [this.compositeBGL] });
    this.tonemapLayout = device.createPipelineLayout({ bindGroupLayouts: [this.tonemapBGL] });

    // uniform buffers
    this.frameBuf = device.createBuffer({ label: 'frameU', size: 544, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.objBuf = device.createBuffer({ label: 'objU', size: this.maxObjects * this.objStride, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.postBuf = device.createBuffer({ label: 'postU', size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.blurXBuf = device.createBuffer({ label: 'blurX', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.blurYBuf = device.createBuffer({ label: 'blurY', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(this.blurXBuf, 0, new Float32Array([2, 0, 0, 0]));
    device.queue.writeBuffer(this.blurYBuf, 0, new Float32Array([0, 2, 0, 0]));

    this.objData = new Float32Array(this.maxObjects * 64);

    // samplers & static shadow texture
    this.cmpSampler = device.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    this.linSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
    this.shadowSize = 2048;
    this.shadowTex = device.createTexture({ label: 'shadowMap', size: [this.shadowSize, this.shadowSize, 1], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    this.shadowView = this.shadowTex.createView();
    this.frameBG = device.createBindGroup({ layout: this.frameBGL, entries: [
      { binding: 0, resource: { buffer: this.frameBuf } },
      { binding: 1, resource: this.shadowView },
      { binding: 2, resource: this.cmpSampler },
    ]});
    this.shadowFrameBG = device.createBindGroup({ layout: this.shadowFrameBGL, entries: [
      { binding: 0, resource: { buffer: this.frameBuf } },
    ]});
    this.objectBG = device.createBindGroup({ layout: this.objectBGL, entries: [
      { binding: 0, resource: { buffer: this.objBuf, offset: 0, size: this.objStride } },
    ]});

    // pipelines
    const meshBuffers = [VERTEX_LAYOUT];
    const depthMain = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' };
    const depthNoWrite = { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less-equal' };
    const depthShadow = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 1.6, depthBiasClamp: 0.0 };

    this.pipes = {};
    this.pipes.background = device.createRenderPipeline({
      label: 'background', layout: this.frameLayout,
      vertex: { module: modules.background, entryPoint: 'vs' },
      fragment: { module: modules.background, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'always' },
    });
    this.pipes.shadow = device.createRenderPipeline({
      label: 'shadow', layout: this.shadowMeshLayout,
      vertex: { module: modules.shadow, entryPoint: 'vs', buffers: meshBuffers },
      primitive: { topology: 'triangle-list', cullMode: 'back', frontFace: 'ccw' },
      depthStencil: depthShadow,
    });
    this.pipes.opaque = device.createRenderPipeline({
      label: 'opaque', layout: this.meshLayout,
      vertex: { module: modules.pbr, entryPoint: 'vs', buffers: meshBuffers },
      fragment: { module: modules.pbr, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list', cullMode: 'back', frontFace: 'ccw' },
      depthStencil: depthMain,
    });
    this.pipes.jellyFront = device.createRenderPipeline({
      label: 'jellyFront', layout: this.meshLayout,
      vertex: { module: modules.jelly, entryPoint: 'vs', buffers: meshBuffers },
      fragment: { module: modules.jelly, entryPoint: 'fsFront', targets: [{ format: 'rgba16float', blend: BLEND_ALPHA }] },
      primitive: { topology: 'triangle-list', cullMode: 'back', frontFace: 'ccw' },
      depthStencil: depthNoWrite,
    });
    this.pipes.jellyBack = device.createRenderPipeline({
      label: 'jellyBack', layout: this.meshLayout,
      vertex: { module: modules.jelly, entryPoint: 'vs', buffers: meshBuffers },
      fragment: { module: modules.jelly, entryPoint: 'fsBack', targets: [{ format: 'rgba16float', blend: BLEND_ALPHA }] },
      primitive: { topology: 'triangle-list', cullMode: 'front', frontFace: 'ccw' },
      depthStencil: depthNoWrite,
    });
    this.pipes.glass = device.createRenderPipeline({
      label: 'glass', layout: this.meshLayout,
      vertex: { module: modules.glass, entryPoint: 'vs', buffers: meshBuffers },
      fragment: { module: modules.glass, entryPoint: 'fs', targets: [{ format: 'rgba16float', blend: BLEND_ALPHA }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: depthNoWrite,
    });
    this.pipes.ballInst = device.createRenderPipeline({
      label: 'ballInst', layout: this.ballLayout,
      vertex: { module: modules.ballInst, entryPoint: 'vs', buffers: meshBuffers },
      fragment: { module: modules.ballInst, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list', cullMode: 'back', frontFace: 'ccw' },
      depthStencil: depthMain,
    });
    this.pipes.ballShadow = device.createRenderPipeline({
      label: 'ballShadow', layout: this.shadowBallLayout,
      vertex: { module: modules.ballShadow, entryPoint: 'vs', buffers: meshBuffers },
      primitive: { topology: 'triangle-list', cullMode: 'back', frontFace: 'ccw' },
      depthStencil: depthShadow,
    });
    this.pipes.fluidDepth = device.createRenderPipeline({
      label: 'fluidDepth', layout: this.fluidLayout,
      vertex: { module: modules.fluidDepth, entryPoint: 'vs' },
      fragment: { module: modules.fluidDepth, entryPoint: 'fs', targets: [{ format: 'r32float' }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });
    this.pipes.fluidThick = device.createRenderPipeline({
      label: 'fluidThick', layout: this.fluidLayout,
      vertex: { module: modules.fluidThick, entryPoint: 'vs' },
      fragment: { module: modules.fluidThick, entryPoint: 'fs', targets: [{ format: 'rgba16float', blend: BLEND_ADD }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
    });
    this.pipes.blur = device.createRenderPipeline({
      label: 'blur', layout: this.blurLayout,
      vertex: { module: modules.fluidBlur, entryPoint: 'vs' },
      fragment: { module: modules.fluidBlur, entryPoint: 'fs', targets: [{ format: 'r32float' }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
    });
    this.pipes.composite = device.createRenderPipeline({
      label: 'composite', layout: this.compositeLayout,
      vertex: { module: modules.fluidComposite, entryPoint: 'vs' },
      fragment: { module: modules.fluidComposite, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
    });
    this.pipes.tonemap = device.createRenderPipeline({
      label: 'tonemap', layout: this.tonemapLayout,
      vertex: { module: modules.tonemap, entryPoint: 'vs' },
      fragment: { module: modules.tonemap, entryPoint: 'fs', targets: [{ format: this.formats.canvas }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
    });
    this.tonemapBGFor = (srcView) => device.createBindGroup({ layout: this.tonemapBGL, entries: [
      { binding: 0, resource: srcView },
      { binding: 1, resource: this.linSampler },
      { binding: 2, resource: { buffer: this.postBuf } },
    ]});
    this.resize(1280, 720, 1);
  }

  registerMesh(key, geometry) {
    if (this.meshes.has(key)) return this.meshes.get(key);
    const device = this.device;
    const vbytes = align4(geometry.vertices.byteLength);
    const vb = device.createBuffer({ label: key + '_vb', size: vbytes, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(vb, 0, geometry.vertices);
    const ibytes = align4(geometry.indices.byteLength);
    const ib = device.createBuffer({ label: key + '_ib', size: ibytes, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(ib, 0, geometry.indices);
    const mesh = { vb, ib, indexCount: geometry.indices.length, vertexCount: geometry.vertices.length / 8 };
    this.meshes.set(key, mesh);
    return mesh;
  }

  _createTex(format, w, h, usage) {
    return this.device.createTexture({ size: [w, h, 1], format, usage });
  }

  resize(cssW, cssH, dpr) {
    const device = this.device;
    cssW = Math.max(64, cssW); cssH = Math.max(64, cssH);
    const cw = Math.max(64, Math.round(cssW * dpr));
    const ch = Math.max(64, Math.round(cssH * dpr));
    const maxPixels = 1920 * 1080;
    const k = Math.min(1, Math.sqrt(maxPixels / (cw * ch)));
    // Round internal dimensions to multiples keeping aspect close to canvas
    const iw = Math.max(64, Math.round(cw * k));
    const ih = Math.max(64, Math.round(ch * k));
    this.cssW = cssW; this.cssH = cssH; this.dpr = dpr;
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw; this.canvas.height = ch;
    }
    this.context.configure({ device, format: this.formats.canvas, alphaMode: 'opaque' });
    if (this.rtW === iw && this.rtH === ih && this.targets) return;
    this.rtW = iw; this.rtH = ih;
    const RA = GPUTextureUsage.RENDER_ATTACHMENT;
    const TB = GPUTextureUsage.TEXTURE_BINDING;
    const old = this.targets;
    if (old) for (const t of Object.values(old)) { try { t.destroy(); } catch (_) {} }
    this.targets = {
      sceneColor: this._createTex('rgba16float', iw, ih, RA | TB),
      sceneDepth: this._createTex('depth32float', iw, ih, RA | TB),
      rawDepth: this._createTex('depth32float', iw, ih, RA),
      rawLin: this._createTex('r32float', iw, ih, RA | TB),
      linA: this._createTex('r32float', iw, ih, RA | TB),
      linB: this._createTex('r32float', iw, ih, RA | TB),
      thickFoam: this._createTex('rgba16float', iw, ih, RA | TB),
      finalColor: this._createTex('rgba16float', iw, ih, RA | TB),
    };
    const v = {};
    for (const [key, tex] of Object.entries(this.targets)) v[key] = tex.createView();
    this.views = v;

    this.compositeBG = device.createBindGroup({ layout: this.compositeBGL, entries: [
      { binding: 0, resource: { buffer: this.frameBuf } },
      { binding: 1, resource: v.sceneColor },
      { binding: 2, resource: v.sceneDepth },
      { binding: 3, resource: v.linB },
      { binding: 4, resource: v.rawLin },
      { binding: 5, resource: v.thickFoam },
      { binding: 6, resource: this.linSampler },
    ]});
    const makeBlurBG = (srcView, buf) => device.createBindGroup({ layout: this.blurBGL, entries: [
      { binding: 0, resource: srcView },
      { binding: 1, resource: { buffer: buf } },
    ]});
    this.blurBGs = {
      rawToA_X: makeBlurBG(v.rawLin, this.blurXBuf),
      AToB_Y: makeBlurBG(v.linA, this.blurYBuf),
      BToA_X: makeBlurBG(v.linB, this.blurXBuf),
      AToB2_Y: makeBlurBG(v.linA, this.blurYBuf),
    };
    this.tonemapSceneBG = this.tonemapBGFor(v.sceneColor);
    this.tonemapFinalBG = this.tonemapBGFor(v.finalColor);
    this.fluidBG = null;
  }

  setFluidParticles(buffer, count) {
    this.fluidParticles = buffer;
    this.fluidCount = count;
    if (!this.targets) return;
    if (this.fluidBG) this.fluidBG = null;
    if (buffer) {
      this.fluidBG = this.device.createBindGroup({ layout: this.fluidBGL, entries: [
        { binding: 0, resource: { buffer: this.frameBuf } },
        { binding: 1, resource: { buffer } },
        { binding: 2, resource: this.views.sceneDepth },
      ]});
    }
  }

  _ensureFluidBG() {
    if (this.fluidBG || !this.fluidParticles) return;
    this.fluidBG = this.device.createBindGroup({ layout: this.fluidBGL, entries: [
      { binding: 0, resource: { buffer: this.frameBuf } },
      { binding: 1, resource: { buffer: this.fluidParticles } },
      { binding: 2, resource: this.views.sceneDepth },
    ]});
  }

  getBallBG(ballsBuffer, propsBuffer) {
    if (this.ballBGKey === ballsBuffer && this.ballBG) return this.ballBG;
    this.ballBG = this.device.createBindGroup({ layout: this.ballDataBGL, entries: [
      { binding: 0, resource: { buffer: ballsBuffer } },
      { binding: 1, resource: { buffer: propsBuffer } },
    ]});
    this.ballBGKey = ballsBuffer;
    return this.ballBG;
  }

  _ensurePieceMesh(piece) {
    const device = this.device;
    if (!piece._gpu) {
      const vcount = piece.renderVerts ? piece.renderVerts.length / 8 : piece.nodes.length;
      const vb = device.createBuffer({ label: 'jelly_vb', size: align4(Math.max(1, vcount) * 32), usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      const indices = piece.surfaceIndices;
      const ib = device.createBuffer({ label: 'jelly_ib', size: align4(Math.max(1, indices.byteLength)), usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(ib, 0, indices);
      piece._gpu = { vb, ib, indexCount: indices.length };
    }
    piece.updateRenderVerts();
    device.queue.writeBuffer(piece._gpu.vb, 0, piece.renderVerts);
    return piece._gpu;
  }

  _writeFrameUniform(scene, camOrbit, time) {
    const aspect = this.rtW / this.rtH;
    const orbit = { ...camOrbit, aspect, near: 0.08, far: 60 };
    const cam = sampleOrbit(orbit);
    const L = scene.light || {};
    const lightDir = L.dir || [-0.42, 0.82, 0.52];
    const ld = Math.hypot(lightDir[0], lightDir[1], lightDir[2]) || 1;
    const dirToLight = [lightDir[0] / ld, lightDir[1] / ld, lightDir[2] / ld];
    const target = L.target || [0, 0.6, 0];
    const extent = L.extent || 3.7;
    const lightEye = [target[0] + dirToLight[0] * 9, target[1] + dirToLight[1] * 9, target[2] + dirToLight[2] * 9];
    const lightView = mat4LookAt(lightEye, target, [0, 1, 0]);
    const lightProj = mat4Ortho(-extent, extent, -extent, extent, 0.5, 22);
    const lightVP = mat4Multiply(lightProj, lightView);

    const f = new Float32Array(136);
    f.set(cam.viewProj, 0);
    f.set(cam.invViewProj, 16);
    f.set(cam.view, 32);
    // invView = inverse(cam.view)
    const invView = mat4Invert(cam.view);
    f.set(invView, 48);
    f.set(lightVP, 64);
    f.set([cam.eye[0], cam.eye[1], cam.eye[2], time], 80);
    f.set([dirToLight[0], dirToLight[1], dirToLight[2], L.keyIntensity ?? 4.6], 84);
    const kc = L.keyColor || [1.0, 0.82, 0.62];
    f.set([kc[0], kc[1], kc[2], L.keyIntensity ?? 4.6], 88);
    const fdir = L.fillDir || [0.72, 0.34, -0.48];
    const fl = Math.hypot(...fdir) || 1;
    f.set([fdir[0] / fl, fdir[1] / fl, fdir[2] / fl, L.fillIntensity ?? 1.7], 92);
    const fc = L.fillColor || [0.24, 0.62, 1.0];
    f.set([fc[0], fc[1], fc[2], L.fillIntensity ?? 1.7], 96);
    const rdir = L.rimDir || [-0.58, 0.24, -0.78];
    const rl = Math.hypot(...rdir) || 1;
    f.set([rdir[0] / rl, rdir[1] / rl, rdir[2] / rl, L.rimIntensity ?? 2.2], 100);
    const rc = L.rimColor || [1.0, 0.36, 0.42];
    f.set([rc[0], rc[1], rc[2], L.rimIntensity ?? 2.2], 104);
    const zenith = L.skyZenith || [0.012, 0.022, 0.040];
    const horizon = L.skyHorizon || [0.032, 0.056, 0.080];
    const ground = L.skyGround || [0.004, 0.007, 0.011];
    f.set([zenith[0], zenith[1], zenith[2], 0], 108);
    f.set([horizon[0], horizon[1], horizon[2], 0], 112);
    f.set([ground[0], ground[1], ground[2], 0], 116);
    f.set([this.rtW, this.rtH, 1 / this.rtW, 1 / this.rtH], 120);
    f.set([scene.id === 'tank' ? 1 : 0, scene.waterLine ?? 0.7, 0.08, 60.0], 124);
    this._camRight = [invView[0], invView[1], invView[2]];
    this._camUp = [invView[4], invView[5], invView[6]];
    f.set([...this._camRight, 0], 128);
    f.set([...this._camUp, 0], 132);
    this.device.queue.writeBuffer(this.frameBuf, 0, f);
    return cam;
  }

  _drawMesh(pass, pipe, entry, mesh, index) {
    pass.setPipeline(pipe);
    pass.setBindGroup(0, this.frameBG);
    pass.setBindGroup(1, this.objectBG, [index * this.objStride]);
    pass.setVertexBuffer(0, mesh.vb);
    pass.setIndexBuffer(mesh.ib, 'uint32');
    pass.drawIndexed(mesh.indexCount);
  }

  render(scene, time) {
    const device = this.device;
    const draws = scene.getDraws() || [];
    if (draws.length > this.maxObjects) draws.length = this.maxObjects;
    // build object uniforms and ensure dynamic jelly meshes
    const objData = this.objData;
    objData.fill(0);
    for (let i = 0; i < draws.length; i++) {
      const d = draws[i];
      const b = i * 64;
      const model = d.model || this._identity;
      for (let k = 0; k < 16; k++) objData[b + k] = model[k];
      const c = d.color || [0.8, 0.8, 0.8, 1];
      objData[b + 16] = c[0]; objData[b + 17] = c[1]; objData[b + 18] = c[2]; objData[b + 19] = c[3] ?? 1;
      const m = d.material || [0, 0.5, 0, 0];
      objData[b + 20] = m[0]; objData[b + 21] = m[1]; objData[b + 22] = m[2]; objData[b + 23] = m[3] || 0;
      const e = d.extra || [0, 0, 0, 0];
      objData[b + 24] = e[0]; objData[b + 25] = e[1]; objData[b + 26] = e[2]; objData[b + 27] = e[3];
      if (d.piece) this._ensurePieceMesh(d.piece);
      d._mesh = d.piece ? d.piece._gpu : (d.meshKey ? this.meshes.get(d.meshKey) : null);
    }
    device.queue.writeBuffer(this.objBuf, 0, objData, 0, draws.length * 64);

    const camOrbit = scene.getCameraOrbit(this.rtW / this.rtH, time);
    this._writeFrameUniform(scene, camOrbit, time);
    const post = scene.post || {};
    const cw = this.canvas.width, ch = this.canvas.height;
    device.queue.writeBuffer(this.postBuf, 0, new Float32Array([
      post.exposure ?? 1.12, post.bloom ?? 0.32, post.vignette ?? 0.36, time,
      cw, ch, 1 / cw, 1 / ch,
    ]));

    const inst = scene.getInstancedBalls ? scene.getInstancedBalls() : null;
    if (inst) this.getBallBG(inst.stateBuffer, inst.propsBuffer);
    const unitSphere = this.meshes.get('unitSphere');

    const v = this.views, t = this.targets;
    const submitOne = (label, fn) => {
      const enc = device.createCommandEncoder({ label });
      fn(enc);
      device.queue.submit([enc.finish()]);
    };

    // ---- shadow pass ----
    submitOne('shadow', (enc) => {
      const pass = enc.beginRenderPass({
        label: 'shadow', colorAttachments: [],
        depthStencilAttachment: { view: this.shadowView, depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      for (let i = 0; i < draws.length; i++) {
        const d = draws[i];
        if (d.castShadow === false || d.layer === 'glass' || !d._mesh) continue;
        pass.setPipeline(this.pipes.shadow);
        pass.setBindGroup(0, this.shadowFrameBG);
        pass.setBindGroup(1, this.objectBG, [i * this.objStride]);
        pass.setVertexBuffer(0, d._mesh.vb);
        pass.setIndexBuffer(d._mesh.ib, 'uint32');
        pass.drawIndexed(d._mesh.indexCount);
      }
      if (inst && unitSphere) {
        pass.setPipeline(this.pipes.ballShadow);
        pass.setBindGroup(0, this.shadowFrameBG);
        pass.setBindGroup(1, this.ballBG);
        pass.setVertexBuffer(0, unitSphere.vb);
        pass.setIndexBuffer(unitSphere.ib, 'uint32');
        pass.drawIndexed(unitSphere.indexCount, inst.count);
      }
      pass.end();
    });

    // ---- opaque + jelly pass ----
    submitOne('opaque', (enc) => {
      const pass = enc.beginRenderPass({
        label: 'opaque',
        colorAttachments: [{
          view: v.sceneColor, clearValue: { r: 0.01, g: 0.015, b: 0.025, a: 1 },
          loadOp: 'clear', storeOp: 'store',
        }],
        depthStencilAttachment: { view: v.sceneDepth, depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      pass.setPipeline(this.pipes.background);
      pass.setBindGroup(0, this.frameBG);
      pass.draw(3);

      pass.setPipeline(this.pipes.opaque);
      for (let i = 0; i < draws.length; i++) {
        const d = draws[i];
        if ((d.layer || 'opaque') !== 'opaque' || !d._mesh) continue;
        this._drawMesh(pass, this.pipes.opaque, d, d._mesh, i);
      }
      if (inst && unitSphere) {
        pass.setPipeline(this.pipes.ballInst);
        pass.setBindGroup(0, this.frameBG);
        pass.setBindGroup(1, this.ballBG);
        pass.setVertexBuffer(0, unitSphere.vb);
        pass.setIndexBuffer(unitSphere.ib, 'uint32');
        pass.drawIndexed(unitSphere.indexCount, inst.count);
      }
      // translucent jelly back faces, then front faces
      for (let passI = 0; passI < 2; passI++) {
        const pipe = passI === 0 ? this.pipes.jellyBack : this.pipes.jellyFront;
        for (let i = 0; i < draws.length; i++) {
          const d = draws[i];
          if (d.layer !== 'jelly' || !d._mesh) continue;
          this._drawMesh(pass, pipe, d, d._mesh, i);
        }
      }
      pass.end();
    });

    const hasWater = !!(inst && this.fluidParticles && scene.hasWater);
    if (hasWater) {
      this._ensureFluidBG();
      // 1) sphere splat depth/linear depth
      submitOne('fluidDepth', (enc) => {
        const pass = enc.beginRenderPass({
          label: 'fluidDepth',
          colorAttachments: [{ view: v.rawLin, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' }],
          depthStencilAttachment: { view: v.rawDepth, depthClearValue: 1.0, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        pass.setPipeline(this.pipes.fluidDepth);
        pass.setBindGroup(0, this.fluidBG);
        pass.draw(6, this.fluidCount);
        pass.end();
      });
      // 2) additive thickness / foam / coverage
      submitOne('fluidThick', (enc) => {
        const pass = enc.beginRenderPass({
          label: 'fluidThick',
          colorAttachments: [{ view: v.thickFoam, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' }],
        });
        pass.setPipeline(this.pipes.fluidThick);
        pass.setBindGroup(0, this.fluidBG);
        pass.draw(6, this.fluidCount);
        pass.end();
      });
      // 3) separable depth blur (two H/V iterations)
      const blurPass = (label, view, bg) => submitOne(label, (enc) => {
        const pass = enc.beginRenderPass({
          label: 'blur', colorAttachments: [{ view, clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' }],
        });
        pass.setPipeline(this.pipes.blur);
        pass.setBindGroup(0, bg);
        pass.draw(3);
        pass.end();
      });
      blurPass('blur1', v.linA, this.blurBGs.rawToA_X);
      blurPass('blur2', v.linB, this.blurBGs.AToB_Y);
      blurPass('blur3', v.linA, this.blurBGs.BToA_X);
      blurPass('blur4', v.linB, this.blurBGs.AToB2_Y);
      blurPass('blur5', v.linA, this.blurBGs.BToA_X);
      blurPass('blur6', v.linB, this.blurBGs.AToB_Y);
      // 4) fluid composite over the opaque scene
      submitOne('composite', (enc) => {
        const pass = enc.beginRenderPass({
          label: 'composite', colorAttachments: [{ view: v.finalColor, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
        });
        pass.setPipeline(this.pipes.composite);
        pass.setBindGroup(0, this.compositeBG);
        pass.draw(3);
        pass.end();
      });
      // 5) glass panes in front of everything
      const glassIdx = [];
      for (let i = 0; i < draws.length; i++) if (draws[i].layer === 'glass' && draws[i]._mesh) glassIdx.push(i);
      if (glassIdx.length) {
        submitOne('glass', (enc) => {
          const pass = enc.beginRenderPass({
            label: 'glass',
            colorAttachments: [{ view: v.finalColor, loadOp: 'load', storeOp: 'store' }],
            depthStencilAttachment: { view: v.sceneDepth, depthLoadOp: 'load', depthStoreOp: 'store' },
          });
          pass.setPipeline(this.pipes.glass);
          for (const i of glassIdx) {
            const d = draws[i];
            this._drawMesh(pass, this.pipes.glass, d, d._mesh, i);
          }
          pass.end();
        });
      }
    }

    // ---- tonemap to canvas ----
    submitOne('tonemap', (enc) => {
      const swap = this.context.getCurrentTexture().createView();
      const pass = enc.beginRenderPass({
        label: 'tonemap', colorAttachments: [{ view: swap, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
      });
      pass.setPipeline(this.pipes.tonemap);
      pass.setBindGroup(0, hasWater ? this.tonemapFinalBG : this.tonemapSceneBG);
      pass.draw(3);
      pass.end();
    });
    return camOrbit;
  }
}
