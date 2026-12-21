'use strict';

class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.device = null;
    this.context = null;
    this.format = null;
    this.width = 1;
    this.height = 1;
    this.sampleCount = 4;
    this.globalData = new Float32Array(68);
    this.globalBuffer = null;
    this.densityData = new Float32Array(68);
    this.densityBuffer = null;
    this.backgroundData = new Float32Array(12);
    this.backgroundBuffer = null;
    this.blitData = new Float32Array(8);
    this.blitBuffer = null;
    this.objectBindGroups = new Map();
    this.particleBindGroups = new Map();
    this.densityBindGroups = new Map();
    this.jellySurfaceBindGroups = new Map();
    this.waterSurfaceBindGroups = new Map();
    this.lightVP = Math3.multiply(Math3.ortho(-11, 11, -9, 9, 1, 35), Math3.lookAt([8, 15, 10], [0, 0, 0], [0, 1, 0]));
  }

  async init() {
    if (!navigator.gpu) throw new Error('当前 Chrome 未启用 WebGPU。请使用支持 WebGPU 的桌面 Chrome。');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('未能获取 WebGPU 适配器。');
    this.device = await adapter.requestDevice();
    this.device.addEventListener('uncapturederror', (e) => console.error('WebGPU:', e.error.message));
    this.context = this.canvas.getContext('webgpu');
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({ device: this.device, format: this.format, alphaMode: 'opaque' });

    this.globalBuffer = this.device.createBuffer({ size: this.globalData.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.densityBuffer = this.device.createBuffer({ size: this.densityData.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.backgroundBuffer = this.device.createBuffer({ size: this.backgroundData.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.blitBuffer = this.device.createBuffer({ size: this.blitData.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

    this.shadowTexture = this.device.createTexture({ size: [1536, 1536], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    this.shadowView = this.shadowTexture.createView();
    this.shadowSampler = this.device.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });
    this.linearSampler = this.device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge' });

    this.globalLayout = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
      ],
    });
    this.objectLayout = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
        { binding: 3, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      ],
    });
    this.globalBindGroup = this.device.createBindGroup({ layout: this.globalLayout, entries: [
      { binding: 0, resource: { buffer: this.globalBuffer } },
      { binding: 1, resource: this.shadowView },
      { binding: 2, resource: this.shadowSampler },
    ] });
    this.shadowMeshLayout = this.device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
    ] });
    this.shadowObjectLayout = this.device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
      { binding: 3, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
    ] });
    this.shadowMeshBindGroup = this.device.createBindGroup({ layout: this.shadowMeshLayout, entries: [{ binding: 0, resource: { buffer: this.globalBuffer } }] });

    this.meshPipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.globalLayout] }),
      vertex: { module: this.device.createShaderModule({ code: Shaders.MESH_SHADER }), entryPoint: 'vsMain', buffers: [{
        arrayStride: 44, attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x3' },
          { shaderLocation: 2, offset: 24, format: 'float32x3' },
          { shaderLocation: 3, offset: 36, format: 'float32x2' },
        ],
      }] },
      fragment: { module: this.device.createShaderModule({ code: Shaders.MESH_SHADER }), entryPoint: 'fsMain', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
      multisample: { count: this.sampleCount },
    });
    this.meshShadowPipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.shadowMeshLayout] }),
      vertex: { module: this.device.createShaderModule({ code: Shaders.MESH_SHADER }), entryPoint: 'vsShadow', buffers: [{
        arrayStride: 44, attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x3' },
          { shaderLocation: 2, offset: 24, format: 'float32x3' },
          { shaderLocation: 3, offset: 36, format: 'float32x2' },
        ],
      }] },
      fragment: { module: this.device.createShaderModule({ code: Shaders.MESH_SHADER }), entryPoint: 'fsShadow', targets: [] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });

    this.meshDepthPipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.shadowMeshLayout] }),
      vertex: { module: this.device.createShaderModule({ code: Shaders.MESH_SHADER }), entryPoint: 'vsMain', buffers: [{
        arrayStride: 44, attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x3' },
          { shaderLocation: 2, offset: 24, format: 'float32x3' },
          { shaderLocation: 3, offset: 36, format: 'float32x2' },
        ],
      }] },
      fragment: { module: this.device.createShaderModule({ code: Shaders.MESH_SHADER }), entryPoint: 'fsShadow', targets: [] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });
    this.objectDepthPipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.shadowObjectLayout] }),
      vertex: { module: this.device.createShaderModule({ code: Shaders.OBJECT_SHADER }), entryPoint: 'vsMain', buffers: [{
        arrayStride: 24, attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x3' },
        ],
      }] },
      fragment: { module: this.device.createShaderModule({ code: Shaders.OBJECT_SHADER }), entryPoint: 'fsShadow', targets: [] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });

    this.objectPipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.objectLayout] }),
      vertex: { module: this.device.createShaderModule({ code: Shaders.OBJECT_SHADER }), entryPoint: 'vsMain', buffers: [{
        arrayStride: 24, attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x3' },
        ],
      }] },
      fragment: { module: this.device.createShaderModule({ code: Shaders.OBJECT_SHADER }), entryPoint: 'fsMain', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
      multisample: { count: this.sampleCount },
    });
    this.objectShadowPipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.shadowObjectLayout] }),
      vertex: { module: this.device.createShaderModule({ code: Shaders.OBJECT_SHADER }), entryPoint: 'vsShadow', buffers: [{
        arrayStride: 24, attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x3' },
        ],
      }] },
      fragment: { module: this.device.createShaderModule({ code: Shaders.OBJECT_SHADER }), entryPoint: 'fsShadow', targets: [] },
      primitive: { topology: 'triangle-list', cullMode: 'back' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });

    this.jellySurfaceLayout = this.device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
      { binding: 3, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 4, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 5, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 6, visibility: GPUShaderStage.VERTEX, texture: { sampleType: 'float', viewDimension: '3d' } },
      { binding: 7, visibility: GPUShaderStage.VERTEX, sampler: { type: 'filtering' } },
    ] });
    this.jellySurfacePipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.jellySurfaceLayout] }),
      vertex: { module: this.device.createShaderModule({ code: Shaders.JELLY_SURFACE_SHADER }), entryPoint: 'vsMain' },
      fragment: { module: this.device.createShaderModule({ code: Shaders.JELLY_SURFACE_SHADER }), entryPoint: 'fsMain', targets: [{ format: this.format, blend: {
        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
      } }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
      multisample: { count: this.sampleCount },
    });

    this.waterSurfaceLayout = this.device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
      { binding: 3, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float', viewDimension: '3d' } },
      { binding: 5, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
    ] });
    this.waterSurfacePipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.waterSurfaceLayout] }),
      vertex: { module: this.device.createShaderModule({ code: Shaders.WATER_SURFACE_SHADER }), entryPoint: 'vsMain', buffers: [{ arrayStride: 24, attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },{ shaderLocation: 1, offset: 12, format: 'float32x2' },{ shaderLocation: 2, offset: 20, format: 'float32' },
      ] }] },
      fragment: { module: this.device.createShaderModule({ code: Shaders.WATER_SURFACE_SHADER }), entryPoint: 'fsMain', targets: [{ format: this.format, blend: {
        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
      } }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less-equal' },
      multisample: { count: this.sampleCount },
    });

    this.backgroundPipeline = this.device.createRenderPipeline({
      layout: 'auto', vertex: { module: this.device.createShaderModule({ code: Shaders.BACKGROUND_SHADER }), entryPoint: 'vsMain' },
      fragment: { module: this.device.createShaderModule({ code: Shaders.BACKGROUND_SHADER }), entryPoint: 'fsMain', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list' }, depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'always' },
      multisample: { count: this.sampleCount },
    });
    this.backgroundBindGroup = this.device.createBindGroup({ layout: this.backgroundPipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.backgroundBuffer } }] });

    this.densityPipeline = this.device.createRenderPipeline({
      layout: 'auto', vertex: { module: this.device.createShaderModule({ code: Shaders.DENSITY_SHADER }), entryPoint: 'vsMain' },
      fragment: { module: this.device.createShaderModule({ code: Shaders.DENSITY_SHADER }), entryPoint: 'fsMain', targets: [{ format: this.format, blend: {
        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
      } }] },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'always' },
      multisample: { count: this.sampleCount },
    });

    this.particleLayout = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
        { binding: 3, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      ],
    });
    this.particlePipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.particleLayout] }),
      vertex: { module: this.device.createShaderModule({ code: Shaders.PARTICLE_SHADER }), entryPoint: 'vsMain', buffers: [{
        arrayStride: 16, attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x2' },
          { shaderLocation: 1, offset: 8, format: 'float32x2' },
        ],
      }] },
      fragment: { module: this.device.createShaderModule({ code: Shaders.PARTICLE_SHADER }), entryPoint: 'fsMain', targets: [{ format: this.format, blend: {
        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
      } }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less-equal' },
      multisample: { count: this.sampleCount },
    });

    this.glassPipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.globalLayout] }),
      vertex: { module: this.device.createShaderModule({ code: Shaders.GLASS_SHADER }), entryPoint: 'vsMain', buffers: [{
        arrayStride: 44, attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x3' },
          { shaderLocation: 2, offset: 24, format: 'float32x3' },
          { shaderLocation: 3, offset: 36, format: 'float32x2' },
        ],
      }] },
      fragment: { module: this.device.createShaderModule({ code: Shaders.GLASS_SHADER }), entryPoint: 'fsMain', targets: [{ format: this.format, blend: {
        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
      } }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less-equal' },
      multisample: { count: this.sampleCount },
    });

    this.contactPipeline = this.device.createRenderPipeline({
      layout: this.device.createPipelineLayout({ bindGroupLayouts: [this.globalLayout] }),
      vertex: { module: this.device.createShaderModule({ code: Shaders.CONTACT_SHADER }), entryPoint: 'vsMain', buffers: [{
        arrayStride: 20, attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x2' },
        ],
      }] },
      fragment: { module: this.device.createShaderModule({ code: Shaders.CONTACT_SHADER }), entryPoint: 'fsMain', targets: [{ format: this.format, blend: {
        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
      } }] },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less-equal' },
      multisample: { count: this.sampleCount },
    });

    this.blitPipeline = this.device.createRenderPipeline({
      layout: 'auto', vertex: { module: this.device.createShaderModule({ code: Shaders.BLIT_SHADER }), entryPoint: 'vsMain' },
      fragment: { module: this.device.createShaderModule({ code: Shaders.BLIT_SHADER }), entryPoint: 'fsMain', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list' },
    });

    this.sphereMesh = this.makeSphere(36, 24);
    this.quadMesh = this.makeQuad();
    this.jellyStage = this.buildJellyStage();
    this.tankStage = this.buildTankStage();
    this.jellyContact = this.buildJellyContact();
    this.createMeshGPU();
    this.resize(window.innerWidth, window.innerHeight);
  }

  makeMeshData(data) {
    const vertices = new Float32Array(data.vertices);
    const indices = new Uint32Array(data.indices);
    return { vertices, indices, count: indices.length };
  }

  uploadMesh(data) {
    const vertices = data.vertices instanceof Float32Array ? data.vertices : new Float32Array(data.vertices);
    const indices = data.indices instanceof Uint32Array ? data.indices : new Uint32Array(data.indices);
    const vb = this.device.createBuffer({ size: Math.max(4, vertices.byteLength), usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    const ib = this.device.createBuffer({ size: Math.max(4, indices.byteLength), usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    if (vertices.byteLength) this.device.queue.writeBuffer(vb, 0, vertices);
    if (indices.byteLength) this.device.queue.writeBuffer(ib, 0, indices);
    return { vb, ib, count: indices.length };
  }

  createMeshGPU() {
    this.jellyMesh = this.uploadMesh(this.makeMeshData(this.jellyStage.mesh));
    this.jellyGlass = this.uploadMesh(this.makeMeshData(this.jellyStage.glass));
    this.tankMesh = this.uploadMesh(this.makeMeshData(this.tankStage.mesh));
    this.tankGlass = this.uploadMesh(this.makeMeshData(this.tankStage.glass));
    this.contactMesh = this.uploadMesh(this.jellyContact);
    this.sphere = this.uploadMesh(this.sphereMesh);
    this.box = this.uploadMesh(this.makeBox());
    this.quad = this.uploadMesh(this.quadMesh);
    this.waterGrid = this.uploadMesh(this.buildWaterGrid());
  }

  buildJellyStage() {
    const v = [], idx = [];
    const quad = (a, b, c, d, color, mat = [0.05, 0.5]) => {
      const n = Math3.normalize(Math3.cross(Math3.sub(b, a), Math3.sub(c, a)));
      const base = v.length / 11;
      for (const p of [a, b, c, d]) v.push(...p, ...n, ...color, ...mat);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    const box = (center, size, color, mat = [0.05, 0.5]) => {
      const [x, y, z] = center, [sx, sy, sz] = size.map(s => s / 2);
      const p = [
        [x - sx, y - sy, z - sz], [x + sx, y - sy, z - sz], [x + sx, y + sy, z - sz], [x - sx, y + sy, z - sz],
        [x - sx, y - sy, z + sz], [x + sx, y - sy, z + sz], [x + sx, y + sy, z + sz], [x - sx, y + sy, z + sz],
      ];
      quad(p[4], p[5], p[6], p[7], color, mat); quad(p[1], p[0], p[3], p[2], color, mat);
      quad(p[0], p[4], p[7], p[3], color, mat); quad(p[5], p[1], p[2], p[6], color, mat);
      quad(p[3], p[7], p[6], p[2], color, mat); quad(p[0], p[1], p[5], p[4], color, mat);
    };
    quad([-40, -0.44, -40], [40, -0.44, -40], [40, -0.44, 40], [-40, -0.44, 40], [0.028, 0.045, 0.058], [0.0, 0.85]);
    box([0, -0.22, 0], [16, 0.44, 9], [0.075, 0.105, 0.125], [0.18, 0.38]);
    box([0, -0.055, 4.48], [16, 0.09, 0.08], [0.12, 0.24, 0.26], [0.55, 0.25]);
    box([-7.96, -0.055, 0], [0.08, 0.09, 9], [0.12, 0.24, 0.26], [0.55, 0.25]);
    box([7.96, -0.055, 0], [0.08, 0.09, 9], [0.12, 0.24, 0.26], [0.55, 0.25]);
    for (let i = -3; i <= 3; i++) box([i * 2.0, 0.006, 4.30], [0.018, 0.012, 0.18], [0.16, 0.34, 0.35], [0.2, 0.4]);
    return { mesh: { vertices: v, indices: idx }, glass: { vertices: [], indices: [] } };
  }

  buildTankStage() {
    const v = [], idx = [], gv = [], gi = [];
    const quadTo = (arr, ind, a, b, c, d, color, mat = [0.05, 0.5]) => {
      const n = Math3.normalize(Math3.cross(Math3.sub(b, a), Math3.sub(c, a)));
      const base = arr.length / 11;
      for (const p of [a, b, c, d]) arr.push(...p, ...n, ...color, ...mat);
      ind.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    const quad = (...args) => quadTo(v, idx, ...args);
    const box = (center, size, color, mat = [0.05, 0.5]) => {
      const [x, y, z] = center, [sx, sy, sz] = size.map(s => s / 2);
      const p = [
        [x - sx, y - sy, z - sz], [x + sx, y - sy, z - sz], [x + sx, y + sy, z - sz], [x - sx, y + sy, z - sz],
        [x - sx, y - sy, z + sz], [x + sx, y - sy, z + sz], [x + sx, y + sy, z + sz], [x - sx, y + sy, z + sz],
      ];
      quad(p[4], p[5], p[6], p[7], color, mat); quad(p[1], p[0], p[3], p[2], color, mat);
      quad(p[0], p[4], p[7], p[3], color, mat); quad(p[5], p[1], p[2], p[6], color, mat);
      quad(p[3], p[7], p[6], p[2], color, mat); quad(p[0], p[1], p[5], p[4], color, mat);
    };
    quad([-40, -0.44, -40], [40, -0.44, -40], [40, -0.44, 40], [-40, -0.44, 40], [0.025, 0.042, 0.056], [0.0, 0.85]);
    box([0, -0.20, 0], [12.65, 0.40, 6.65], [0.065, 0.095, 0.115], [0.25, 0.32]);
    box([0, -0.025, 0], [12.05, 0.05, 6.05], [0.10, 0.17, 0.19], [0.1, 0.55]);
    const metal = [0.30, 0.40, 0.43], darkMetal = [0.10, 0.16, 0.18];
    for (const x of [-6.13, 6.13]) for (const z of [-3.13, 3.13]) box([x, 2.55, z], [0.13, 5.25, 0.13], metal, [0.82, 0.22]);
    for (const y of [0.02, 5.08]) {
      for (const z of [-3.13, 3.13]) box([0, y, z], [12.38, 0.13, 0.13], metal, [0.82, 0.22]);
      for (const x of [-6.13, 6.13]) box([x, y, 0], [0.13, 0.13, 6.38], metal, [0.82, 0.22]);
    }
    box([-5.72, 4.55, 0], [0.48, 0.72, 5.7], darkMetal, [0.72, 0.28]);
    box([-5.72, 5.30, 0], [0.20, 0.85, 0.20], metal, [0.85, 0.2]);
    box([-5.72, 5.30, 2.2], [0.20, 0.85, 0.20], metal, [0.85, 0.2]);
    box([-5.72, 5.30, -2.2], [0.20, 0.85, 0.20], metal, [0.85, 0.2]);
    box([-5.72, 5.70, 0], [0.22, 0.16, 4.65], metal, [0.85, 0.2]);
    for (let i = 0; i < 9; i++) box([5.93, 0.55 + i * 0.48, 3.205], [i % 2 === 0 ? 0.24 : 0.13, 0.022, 0.025], [0.38, 0.75, 0.74], [0.1, 0.4]);

    const nx = 42, nz = 22, x0 = -5.95, x1 = 5.95, z0 = -2.95, z1 = 2.95;
    for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
      const xa = Math3.lerp(x0, x1, ix / nx), xb = Math3.lerp(x0, x1, (ix + 1) / nx);
      const za = Math3.lerp(z0, z1, iz / nz), zb = Math3.lerp(z0, z1, (iz + 1) / nz);
      const ya = TankTerrain.height(xa, za), yb = TankTerrain.height(xb, za), yc = TankTerrain.height(xb, zb), yd = TankTerrain.height(xa, zb);
      const tint = 0.92 + 0.08 * Math.sin(ix * 1.7 + iz * 2.3);
      quadTo(v, idx, [xa, ya, za], [xb, yb, za], [xb, yc, zb], [xa, yd, zb], [0.16 * tint, 0.27 * tint, 0.28 * tint], [0.03, 0.72]);
    }
    // Submerged accent stones use the same collision envelope as the terrain.
    for (const [x, z, s] of [[-2.8, -1.7, 0.34], [3.9, 1.6, 0.28], [4.5, -1.5, 0.22]]) {
      const y = TankTerrain.height(x, z) + s * 0.45;
      const sv = [], si = [];
      const lat = 10, lon = 16;
      for (let j = 0; j <= lat; j++) for (let i = 0; i <= lon; i++) {
        const th = j / lat * Math.PI, ph = i / lon * Math.PI * 2;
        const px = Math.sin(th) * Math.cos(ph), py = Math.cos(th), pz = Math.sin(th) * Math.sin(ph);
        sv.push(x + px * s, y + py * s * 0.65, z + pz * s, px, py, pz, 0.18, 0.29, 0.30, 0.02, 0.68);
      }
      for (let j = 0; j < lat; j++) for (let i = 0; i < lon; i++) {
        const a = j * (lon + 1) + i, b = a + lon + 1; si.push(a, b, a + 1, b, b + 1, a + 1);
      }
      const base = v.length / 11; v.push(...sv); idx.push(...si.map(i => i + base));
    }

    const glass = (a, b, c, d) => quadTo(gv, gi, a, b, c, d, [0.20, 0.58, 0.62], [0.0, 0.08]);
    glass([-6.05, 0.05, 3.05], [6.05, 0.05, 3.05], [6.05, 5.02, 3.05], [-6.05, 5.02, 3.05]);
    glass([6.05, 0.05, -3.05], [-6.05, 0.05, -3.05], [-6.05, 5.02, -3.05], [6.05, 5.02, -3.05]);
    glass([-6.05, 0.05, -3.05], [-6.05, 0.05, 3.05], [-6.05, 5.02, 3.05], [-6.05, 5.02, -3.05]);
    glass([6.05, 0.05, 3.05], [6.05, 0.05, -3.05], [6.05, 5.02, -3.05], [6.05, 5.02, 3.05]);
    return { mesh: { vertices: v, indices: idx }, glass: { vertices: gv, indices: gi } };
  }

  buildJellyContact() {
    const v = [], idx = [];
    const specs = [[-1.7, 0, 4.7, 3.9], [3.05, -1.25, 2.6, 2.4], [3.75, 1.65, 2.1, 1.9]];
    for (const [x, z, sx, sz] of specs) {
      const y = 0.012, base = v.length / 5;
      v.push(x - sx / 2, y, z - sz / 2, 0, 0, x + sx / 2, y, z - sz / 2, 1, 0, x + sx / 2, y, z + sz / 2, 1, 1, x - sx / 2, y, z + sz / 2, 0, 1);
      idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
    return { vertices: v, indices: idx };
  }

  buildWaterGrid() {
    const v = [], idx = [];
    const nx = 48, nz = 24, x0 = -6, x1 = 6, z0 = -3, z1 = 3;
    for (let iz = 0; iz <= nz; iz++) for (let ix = 0; ix <= nx; ix++) {
      v.push(Math3.lerp(x0,x1,ix/nx), 0, Math3.lerp(z0,z1,iz/nz), ix/nx, iz/nz, 0);
    }
    for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
      const a = iz*(nx+1)+ix, b = a+1, c = a+nx+1, d = c+1; idx.push(a,c,b,b,c,d);
    }
    const side = (ax, fixed, a0, a1, segments, kind) => {
      const base = v.length/6;
      for (let i = 0; i <= segments; i++) {
        const t = i/segments, a = Math3.lerp(a0,a1,t);
        const x = ax === 0 ? a : fixed, z = ax === 0 ? fixed : a;
        v.push(x,0,z,t,0,kind, x,0,z,t,1,kind);
      }
      for (let i = 0; i < segments; i++) { const a = base+i*2; idx.push(a,a+1,a+2,a+1,a+3,a+2); }
    };
    side(0,-3,-6,6,48,2); side(0,3,-6,6,48,1); side(1,-6,-3,3,24,3); side(1,6,-3,3,24,4);
    return { vertices: new Float32Array(v), indices: new Uint32Array(idx), count: idx.length };
  }

  makeSphere(latSegments = 36, lonSegments = 24) {
    const v = [], idx = [];
    for (let j = 0; j <= latSegments; j++) for (let i = 0; i <= lonSegments; i++) {
      const th = j / latSegments * Math.PI, ph = i / lonSegments * Math.PI * 2;
      const x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph);
      v.push(x, y, z, x, y, z);
    }
    for (let j = 0; j < latSegments; j++) for (let i = 0; i < lonSegments; i++) {
      const a = j * (lonSegments + 1) + i, b = a + lonSegments + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    return { vertices: new Float32Array(v), indices: new Uint32Array(idx), count: idx.length };
  }

  makeBox() {
    const v = [], idx = [];
    const faces = [
      [[0,0,1],[1,0,1],[1,1,1],[0,1,1]], [[0,0,-1],[0,1,-1],[1,1,-1],[1,0,-1]],
      [[-1,0,0],[-1,1,0],[-1,1,1],[-1,0,1]], [[1,0,0],[1,0,1],[1,1,1],[1,1,0]],
      [[0,1,0],[0,1,1],[1,1,1],[1,1,0]], [[0,0,0],[1,0,0],[1,0,1],[0,0,1]],
    ];
    for (const f of faces) { const b=v.length/6;for(const p of f)v.push(...p,...p);idx.push(b,b+1,b+2,b,b+2,b+3); }
    return { vertices:new Float32Array(v),indices:new Uint32Array(idx),count:idx.length };
  }

  makeQuad() {
    return {
      vertices: new Float32Array([-1,-1,0,0, 1,-1,1,0, 1,1,1,1, -1,1,0,1]),
      indices: new Uint32Array([0,1,2,0,2,3]), count: 6,
    };
  }

  createDensityBindGroup(texture, depthView) {
    let entry = this.densityBindGroups.get(texture);
    if (!entry || entry.depthView !== depthView) {
      const group = this.device.createBindGroup({ layout: this.densityPipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: this.densityBuffer } },
        { binding: 1, resource: texture.createView() },
        { binding: 2, resource: this.linearSampler },
        { binding: 3, resource: depthView },
      ] });
      entry = { group, depthView };
      this.densityBindGroups.set(texture, entry);
    }
    return entry.group;
  }

  getJellySurfaceBindGroup(sim) {
    if (!this.jellySurfaceBindGroups.has(sim.surfaceFaceBuffer)) {
      this.jellySurfaceBindGroups.set(sim.surfaceFaceBuffer, this.device.createBindGroup({ layout: this.jellySurfaceLayout, entries: [
        { binding: 0, resource: { buffer: this.globalBuffer } },
        { binding: 1, resource: this.shadowView },
        { binding: 2, resource: this.shadowSampler },
        { binding: 3, resource: { buffer: sim.surfaceFaceBuffer } },
        { binding: 4, resource: { buffer: sim.nodeBuffer } },
        { binding: 5, resource: { buffer: sim.tetBuffer } },
        { binding: 6, resource: sim.densityView },
        { binding: 7, resource: this.linearSampler },
      ] }));
    }
    return this.jellySurfaceBindGroups.get(sim.surfaceFaceBuffer);
  }

  getWaterSurfaceBindGroup(sim) {
    if (!this.waterSurfaceBindGroups.has(sim.surfaceFloatBuffer)) {
      this.waterSurfaceBindGroups.set(sim.surfaceFloatBuffer, this.device.createBindGroup({ layout: this.waterSurfaceLayout, entries: [
        { binding: 0, resource: { buffer: this.globalBuffer } },{ binding: 1, resource: this.shadowView },{ binding: 2, resource: this.shadowSampler },
        { binding: 3, resource: { buffer: sim.surfaceFloatBuffer } },{ binding: 4, resource: sim.densityView },{ binding: 5, resource: this.linearSampler },
      ] }));
    }
    return this.waterSurfaceBindGroups.get(sim.surfaceFloatBuffer);
  }

  getObjectBindGroup(buffer) {
    if (!this.objectBindGroups.has(buffer)) {
      this.objectBindGroups.set(buffer, this.device.createBindGroup({ layout: this.objectPipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: this.globalBuffer } },
        { binding: 1, resource: this.shadowView },
        { binding: 2, resource: this.shadowSampler },
        { binding: 3, resource: { buffer } },
      ] }));
    }
    return this.objectBindGroups.get(buffer);
  }

  getShadowObjectBindGroup(buffer) {
    if (!this.shadowObjectBindGroups) this.shadowObjectBindGroups = new Map();
    if (!this.shadowObjectBindGroups.has(buffer)) {
      this.shadowObjectBindGroups.set(buffer, this.device.createBindGroup({ layout: this.shadowObjectLayout, entries: [
        { binding: 0, resource: { buffer: this.globalBuffer } },
        { binding: 3, resource: { buffer } },
      ] }));
    }
    return this.shadowObjectBindGroups.get(buffer);
  }

  getParticleBindGroup(buffer) {
    if (!this.particleBindGroups.has(buffer)) {
      this.particleBindGroups.set(buffer, this.device.createBindGroup({ layout: this.particlePipeline.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: this.globalBuffer } },
        { binding: 1, resource: this.shadowView },
        { binding: 2, resource: this.shadowSampler },
        { binding: 3, resource: { buffer } },
      ] }));
    }
    return this.particleBindGroups.get(buffer);
  }

  resize(width, height) {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    if (this.colorTexture) this.colorTexture.destroy();
    if (this.resolveTexture) this.resolveTexture.destroy();
    if (this.depthTexture) this.depthTexture.destroy();
    if (this.sceneDepthTexture) this.sceneDepthTexture.destroy();
    this.colorTexture = this.device.createTexture({ size: [this.width, this.height], sampleCount: this.sampleCount, format: this.format, usage: GPUTextureUsage.RENDER_ATTACHMENT });
    this.resolveTexture = this.device.createTexture({ size: [this.width, this.height], format: this.format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    this.depthTexture = this.device.createTexture({ size: [this.width, this.height], sampleCount: this.sampleCount, format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    this.sceneDepthTexture = this.device.createTexture({ size: [this.width, this.height], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    this.colorView = this.colorTexture.createView();
    this.resolveView = this.resolveTexture.createView();
    this.depthView = this.depthTexture.createView();
    this.sceneDepthView = this.sceneDepthTexture.createView();
    this.blitBindGroup = this.device.createBindGroup({ layout: this.blitPipeline.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: this.blitBuffer } },
      { binding: 1, resource: this.resolveView },
      { binding: 2, resource: this.linearSampler },
    ] });
  }

  updateGlobals(camera, simTime, sceneMode, waveAmp, particleMode, exporting) {
    const d = this.globalData;
    const view = Math3.lookAt(camera.eye, camera.target, [0, 1, 0]);
    const proj = Math3.perspective(camera.fov * Math.PI / 180, this.width / this.height, 0.08, 120);
    const vp = Math3.multiply(proj, view);
    d.set(vp, 0); d.set(this.lightVP, 16); d.set(Math3.invert(vp), 32);
    d.set([...camera.eye, simTime], 48);
    d.set([0.46, 0.82, 0.34, 0], 52);
    d.set([simTime, sceneMode === 'tank' ? 1 : 0, waveAmp, exporting ? 1 : 0], 56);
    d.set([particleMode, 0, 0, 0], 60);
    d.set([this.width, this.height, 1 / this.width, 1 / this.height], 64);
    this.device.queue.writeBuffer(this.globalBuffer, 0, d);
    this.backgroundData.set([...camera.eye, simTime, sceneMode === 'tank' ? 1 : 0, 0, 0, this.width, this.height, 0, 0]);
    this.device.queue.writeBuffer(this.backgroundBuffer, 0, this.backgroundData);
    this.blitData.set([simTime, 0, 0, 0, this.width, this.height, 0, 0]);
    this.device.queue.writeBuffer(this.blitBuffer, 0, this.blitData);
  }

  updateDensityUniforms(camera, sim, time, scene) {
    const d = this.densityData;
    const view = Math3.lookAt(camera.eye, camera.target, [0, 1, 0]);
    const proj = Math3.perspective(camera.fov * Math.PI / 180, this.width / this.height, 0.08, 120);
    const vp = Math3.multiply(proj, view);
    d.set(Math3.invert(vp), 0); d.set(vp, 16);
    d.set([...camera.eye, 0], 32);
    d.set([...sim.gridMin, 0], 36); d.set([...sim.gridMax, 0], 40);
    d.set([0.46, 0.82, 0.34, 0], 44);
    if (scene === 'jelly') {
      d.set([1.0, 0.30, 0.48, 1], 48);
      d.set([0.63, 0.95, 0.34, 1], 52);
      d.set([1.0, 0.72, 0.24, 1], 56);
      d.set([sim.densityThreshold, 0, time, 1.0], 60);
      d.set([0.22, 0, 0, 0], 64);
    } else {
      d.set([0.02, 0.45, 0.48, 1], 48);
      d.set([0.02, 0.45, 0.48, 1], 52);
      d.set([0.02, 0.45, 0.48, 1], 56);
      d.set([sim.densityThreshold, 1, time, 1.0], 60);
      d.set([0.08, 1.0, 0, 0], 64);
    }
    this.device.queue.writeBuffer(this.densityBuffer, 0, d);
  }

  render({ camera, sim, time, scene, waveAmp = 0, exporting = false }) {
    this.updateGlobals(camera, time, scene, waveAmp, 0, exporting);
    const encoder = this.device.createCommandEncoder();
    const staticMesh = scene === 'tank' ? this.tankMesh : this.jellyMesh;
    const objectCount = sim ? sim.renderObjectCount - (scene === 'tank' ? 1 : 0) : 0;
    const depthPass = encoder.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: this.sceneDepthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    depthPass.setPipeline(this.meshDepthPipeline); depthPass.setBindGroup(0, this.shadowMeshBindGroup);
    depthPass.setVertexBuffer(0, staticMesh.vb); depthPass.setIndexBuffer(staticMesh.ib, 'uint32'); depthPass.drawIndexed(staticMesh.count);
    if (sim && sim.renderObjectBuffer && objectCount > 0) {
      depthPass.setPipeline(this.objectDepthPipeline); depthPass.setBindGroup(0, this.getShadowObjectBindGroup(sim.renderObjectBuffer));
      depthPass.setVertexBuffer(0, this.sphere.vb); depthPass.setIndexBuffer(this.sphere.ib, 'uint32'); depthPass.drawIndexed(this.sphere.count, objectCount);
      if (scene === 'tank') { depthPass.setVertexBuffer(0, this.box.vb); depthPass.setIndexBuffer(this.box.ib, 'uint32'); depthPass.drawIndexed(this.box.count, 1, 0, 0, sim.renderObjectCount - 1); }
    }
    depthPass.end();
    const shadowPass = encoder.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: this.shadowView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    shadowPass.setPipeline(this.meshShadowPipeline); shadowPass.setBindGroup(0, this.shadowMeshBindGroup);
    shadowPass.setVertexBuffer(0, staticMesh.vb); shadowPass.setIndexBuffer(staticMesh.ib, 'uint32'); shadowPass.drawIndexed(staticMesh.count);
    if (sim && sim.renderObjectBuffer && objectCount > 0) {
      shadowPass.setPipeline(this.objectShadowPipeline); shadowPass.setBindGroup(0, this.getShadowObjectBindGroup(sim.renderObjectBuffer));
      shadowPass.setVertexBuffer(0, this.sphere.vb); shadowPass.setIndexBuffer(this.sphere.ib, 'uint32'); shadowPass.drawIndexed(this.sphere.count, objectCount);
      if (scene === 'tank') { shadowPass.setVertexBuffer(0, this.box.vb); shadowPass.setIndexBuffer(this.box.ib, 'uint32'); shadowPass.drawIndexed(this.box.count, 1, 0, 0, sim.renderObjectCount - 1); }
    }
    shadowPass.end();

    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: this.colorView, clearValue: { r: 0.01, g: 0.02, b: 0.03, a: 1 }, loadOp: 'clear', storeOp: 'store', resolveTarget: this.resolveView }],
      depthStencilAttachment: { view: this.depthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
    });
    pass.setPipeline(this.backgroundPipeline); pass.setBindGroup(0, this.backgroundBindGroup); pass.draw(3);
    pass.setPipeline(this.meshPipeline); pass.setBindGroup(0, this.globalBindGroup);
    pass.setVertexBuffer(0, staticMesh.vb); pass.setIndexBuffer(staticMesh.ib, 'uint32'); pass.drawIndexed(staticMesh.count);
    if (sim && sim.renderObjectBuffer && objectCount > 0) {
      pass.setPipeline(this.objectPipeline); pass.setBindGroup(0, this.getObjectBindGroup(sim.renderObjectBuffer));
      pass.setVertexBuffer(0, this.sphere.vb); pass.setIndexBuffer(this.sphere.ib, 'uint32'); pass.drawIndexed(this.sphere.count, objectCount);
      if (scene === 'tank') { pass.setVertexBuffer(0, this.box.vb); pass.setIndexBuffer(this.box.ib, 'uint32'); pass.drawIndexed(this.box.count, 1, 0, 0, sim.renderObjectCount - 1); }
    }
    if (scene === 'jelly') {
      pass.setPipeline(this.contactPipeline); pass.setBindGroup(0, this.globalBindGroup);
      pass.setVertexBuffer(0, this.contactMesh.vb); pass.setIndexBuffer(this.contactMesh.ib, 'uint32'); pass.drawIndexed(this.contactMesh.count);
    }
    // Spray is composited after the reconstructed surface.
    if (scene === 'jelly' && sim && sim.surfaceFaceBuffer) {
      pass.setPipeline(this.jellySurfacePipeline); pass.setBindGroup(0, this.getJellySurfaceBindGroup(sim)); pass.draw(sim.surfaceFaceCount * 3);
    }
    if (scene === 'tank' && sim && sim.surfaceFloatBuffer) {
      pass.setPipeline(this.waterSurfacePipeline); pass.setBindGroup(0, this.getWaterSurfaceBindGroup(sim));
      pass.setVertexBuffer(0, this.waterGrid.vb); pass.setIndexBuffer(this.waterGrid.ib, 'uint32'); pass.drawIndexed(this.waterGrid.count);
    }
    // Secondary spray pass intentionally omitted; the density volume carries whitewater.
    // The free surface is reconstructed from the particle density volume.
    // Individual fluid particles are intentionally not drawn as opaque bubbles.
    if (scene === 'tank') {
      pass.setPipeline(this.glassPipeline); pass.setBindGroup(0, this.globalBindGroup);
      pass.setVertexBuffer(0, this.tankGlass.vb); pass.setIndexBuffer(this.tankGlass.ib, 'uint32'); pass.drawIndexed(this.tankGlass.count);
    }
    pass.end();

    const swap = this.context.getCurrentTexture().createView();
    const blitPass = encoder.beginRenderPass({ colorAttachments: [{ view: swap, loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
    blitPass.setPipeline(this.blitPipeline); blitPass.setBindGroup(0, this.blitBindGroup); blitPass.draw(3); blitPass.end();
    this.device.queue.submit([encoder.finish()]);
  }

  async waitIdle() { await this.device.queue.onSubmittedWorkDone(); }
}
