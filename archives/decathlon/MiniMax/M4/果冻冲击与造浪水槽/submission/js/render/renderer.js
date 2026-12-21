/* WebGPU 渲染器：公共管线（阴影、不透明、果冻、玻璃、后期）与渲染目标管理 */
(function (root) {
  'use strict';
  const M = root.M3, S = root.RShaders;

  const SHADOW_SIZE = 2048;
  const FRAME_FLOATS = 108;
  const MAX_INST = 160;

  class Renderer {
    static async create(canvas) {
      if (!navigator.gpu) throw new Error('此浏览器不支持 WebGPU');
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) throw new Error('未找到 WebGPU 适配器');
      const device = await adapter.requestDevice();
      const context = canvas.getContext('webgpu');
      const format = navigator.gpu.getPreferredCanvasFormat();
      context.configure({ device, format, alphaMode: 'opaque' });
      return new Renderer(canvas, device, context, format);
    }

    constructor(canvas, device, context, format) {
      this.canvas = canvas; this.device = device; this.context = context; this.format = format;
      this.width = 0; this.height = 0;
      this.frameData = new Float32Array(FRAME_FLOATS);
      this.frameBuf = device.createBuffer({ size: FRAME_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.instData = new Float32Array(MAX_INST * 24);
      this.instBuf = device.createBuffer({ size: this.instData.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      this.instCount = 0;
      this.exposure = 1.0;
      this._layouts();
      this._pipelines();
      this._static();
    }

    _layouts() {
      const d = this.device;
      const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
      this.frameOnlyLayout = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: VF, buffer: { type: 'uniform' } }] });
      this.mainLayout = d.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: VF, buffer: { type: 'uniform' } },
          { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
          { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
          { binding: 3, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
          { binding: 4, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
          { binding: 5, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
          { binding: 6, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
          { binding: 7, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
          { binding: 8, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
          { binding: 9, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
        ],
      });
      this.postLayout = d.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: VF, buffer: { type: 'uniform' } },
          { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
          { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        ],
      });
      this.texLayout = d.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
          { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        ],
      });
      this.frameOnlyBG = d.createBindGroup({ layout: this.frameOnlyLayout, entries: [{ binding: 0, resource: { buffer: this.frameBuf } }] });
    }

    _pipelines() {
      const d = this.device;
      const meshLayout = { arrayStride: 32, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32x2' }] };
      const instLayout = {
        arrayStride: 96, stepMode: 'instance',
        attributes: [3, 4, 5, 6, 7, 8].map((l, i) => ({ shaderLocation: l, offset: i * 16, format: 'float32x4' })),
      };
      this.vbuffers = [meshLayout, instLayout];
      const HDR = 'rgba16float', DEPTH = 'depth32float';
      const mk = (code) => d.createShaderModule({ code });
      const pl = (l) => d.createPipelineLayout({ bindGroupLayouts: [l] });

      const sh = mk(S.shadow);
      this.pShadow = d.createRenderPipeline({
        layout: pl(this.frameOnlyLayout), vertex: { module: sh, entryPoint: 'vs', buffers: this.vbuffers },
        fragment: { module: sh, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
        primitive: { cullMode: 'none' }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less' },
      });
      const bg = mk(S.background);
      this.pBackground = d.createRenderPipeline({
        layout: pl(this.mainLayout), vertex: { module: bg, entryPoint: 'vs' },
        fragment: { module: bg, entryPoint: 'fs', targets: [{ format: HDR }] },
        primitive: { topology: 'triangle-list' }, depthStencil: { format: DEPTH, depthWriteEnabled: false, depthCompare: 'always' },
      });
      const op = mk(S.opaque);
      this.pOpaque = d.createRenderPipeline({
        layout: pl(this.mainLayout), vertex: { module: op, entryPoint: 'vs', buffers: this.vbuffers },
        fragment: { module: op, entryPoint: 'fs', targets: [{ format: HDR }] },
        primitive: { cullMode: 'back', frontFace: 'ccw' }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less' },
      });
      const jb = mk(S.jellyBack);
      this.pJellyBack = d.createRenderPipeline({
        layout: pl(this.frameOnlyLayout), vertex: { module: jb, entryPoint: 'vs', buffers: this.vbuffers },
        primitive: { cullMode: 'front', frontFace: 'ccw' }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'greater' },
      });
      const jf = mk(S.jelly);
      this.pJellyFront = d.createRenderPipeline({
        layout: pl(this.mainLayout), vertex: { module: jf, entryPoint: 'vs', buffers: this.vbuffers },
        fragment: { module: jf, entryPoint: 'fs', targets: [{ format: HDR }] },
        primitive: { cullMode: 'back', frontFace: 'ccw' }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less' },
      });
      const gl = mk(S.glass);
      this.pGlass = d.createRenderPipeline({
        layout: pl(this.mainLayout), vertex: { module: gl, entryPoint: 'vs', buffers: this.vbuffers },
        fragment: {
          module: gl, entryPoint: 'fs', targets: [{ format: HDR, blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }],
        },
        primitive: { cullMode: 'none' }, depthStencil: { format: DEPTH, depthWriteEnabled: false, depthCompare: 'less' },
      });
      const po = mk(S.post);
      this.pPost = d.createRenderPipeline({
        layout: pl(this.postLayout), vertex: { module: po, entryPoint: 'vs' },
        fragment: { module: po, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] }, primitive: { topology: 'triangle-list' },
      });
      const fx = mk(S.fxaa);
      this.pFxaa = d.createRenderPipeline({
        layout: pl(this.texLayout), vertex: { module: fx, entryPoint: 'vs' },
        fragment: { module: fx, entryPoint: 'fs', targets: [{ format: this.format }] }, primitive: { topology: 'triangle-list' },
      });
    }

    _static() {
      const d = this.device;
      this.shadowDepth = d.createTexture({ size: [SHADOW_SIZE, SHADOW_SIZE], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      this.shadowTint = d.createTexture({ size: [SHADOW_SIZE, SHADOW_SIZE], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      this.shadowSmp = d.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
      this.linSmp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
      this.dummy = d.createTexture({ size: [1, 1], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
      this.dummyDepth = d.createTexture({ size: [1, 1], format: 'depth32float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
      this.postUniform = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.causticSize = [512, 128];
      this.causticA = d.createTexture({ size: this.causticSize, format: 'rgba16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      this.causticB = d.createTexture({ size: this.causticSize, format: 'rgba16float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    }

    resize(w, h) {
      w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h));
      if (w === this.width && h === this.height) return;
      this.width = w; this.height = h;
      this.canvas.width = w; this.canvas.height = h;
      const d = this.device;
      for (const k of ['colorHDR', 'sceneCopy', 'depth', 'jellyBack', 'thick', 'smoothA', 'smoothB', 'ldr']) if (this[k]) this[k].destroy();
      const T = (format, usage) => d.createTexture({ size: [w, h], format, usage });
      const RA = GPUTextureUsage.RENDER_ATTACHMENT, TB = GPUTextureUsage.TEXTURE_BINDING;
      this.colorHDR = T('rgba16float', RA | TB | GPUTextureUsage.COPY_SRC);
      this.sceneCopy = T('rgba16float', RA | TB | GPUTextureUsage.COPY_DST);
      this.depth = T('depth32float', RA | TB);
      this.jellyBack = T('depth32float', RA | TB);
      this.thick = T('rgba16float', RA | TB);
      this.smoothA = T('r32float', RA | TB);
      this.smoothB = T('r32float', RA | TB);
      this.ldr = T('rgba8unorm', RA | TB);
      const main = (auxDepth, aux, aux2, aux3) => d.createBindGroup({
        layout: this.mainLayout,
        entries: [
          { binding: 0, resource: { buffer: this.frameBuf } },
          { binding: 1, resource: this.shadowDepth.createView() },
          { binding: 2, resource: this.shadowSmp },
          { binding: 3, resource: this.shadowTint.createView() },
          { binding: 4, resource: this.linSmp },
          { binding: 5, resource: this.sceneCopy.createView() },
          { binding: 6, resource: auxDepth.createView() },
          { binding: 7, resource: aux.createView() },
          { binding: 8, resource: aux2.createView() },
          { binding: 9, resource: aux3.createView() },
        ],
      });
      this.bgJelly = main(this.jellyBack, this.dummy, this.dummy, this.dummy);
      this.bgTankOpaque = main(this.dummyDepth, this.dummy, this.causticA, this.dummy);
      this.bgTankComposite = main(this.depth, this.thick, this.causticA, this.smoothA);
      this.bgPost = d.createBindGroup({ layout: this.postLayout, entries: [{ binding: 0, resource: { buffer: this.postUniform } }, { binding: 1, resource: this.colorHDR.createView() }, { binding: 2, resource: this.linSmp }] });
      this.bgFxaa = d.createBindGroup({ layout: this.texLayout, entries: [{ binding: 0, resource: this.ldr.createView() }, { binding: 1, resource: this.linSmp }] });
    }

    // ---------- 网格 ----------
    createMesh(o) {
      const d = this.device;
      const vc = o.positions.length / 3;
      const data = new Float32Array(vc * 8);
      for (let i = 0; i < vc; i++) {
        data[i * 8] = o.positions[i * 3]; data[i * 8 + 1] = o.positions[i * 3 + 1]; data[i * 8 + 2] = o.positions[i * 3 + 2];
        if (o.normals) { data[i * 8 + 3] = o.normals[i * 3]; data[i * 8 + 4] = o.normals[i * 3 + 1]; data[i * 8 + 5] = o.normals[i * 3 + 2]; }
        if (o.uvs) { data[i * 8 + 6] = o.uvs[i * 2]; data[i * 8 + 7] = o.uvs[i * 2 + 1]; }
      }
      const cap = o.dynamic ? Math.max(vc, o.capacity || vc) : vc;
      const vb = d.createBuffer({ size: cap * 32, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      d.queue.writeBuffer(vb, 0, data);
      const m = { vb, ib: null, indexCount: 0, vertexCount: vc, capacity: cap, data: o.dynamic ? new Float32Array(cap * 8) : null };
      if (o.indices) this.setIndices(m, o.indices);
      return m;
    }

    // 索引缓冲；dynamic 时按 capacity 分配，之后用 updateIndices 逐帧改写前 count 个索引
    setIndices(m, indices, capacity) {
      const d = this.device;
      if (m.ib) m.ib.destroy();
      const arr = indices instanceof Uint32Array ? indices : Uint32Array.from(indices);
      const cap = capacity || arr.length;
      m.ib = d.createBuffer({ size: Math.max(4, cap * 4), usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
      d.queue.writeBuffer(m.ib, 0, arr, 0, arr.length);
      m.ibCapacity = cap;
      m.indexCount = arr.length;
    }

    updateIndices(m, indices, count) {
      this.device.queue.writeBuffer(m.ib, 0, indices, 0, count);
      m.indexCount = count;
    }

    // 用交错的 8 float/顶点 数据更新动态网格
    updateMeshRaw(m, data, vertexCount) {
      this.device.queue.writeBuffer(m.vb, 0, data, 0, vertexCount * 8);
      m.vertexCount = vertexCount;
    }

    destroyMesh(m) { if (m.vb) m.vb.destroy(); if (m.ib) m.ib.destroy(); }

    // ---------- 每帧数据 ----------
    setCamera(cam, light, scene) {
      const f = this.frameData, m4 = M.m4;
      const aspect = this.width / this.height;
      const proj = m4.perspective(m4.create(), cam.fov * Math.PI / 180, aspect, cam.near || 0.05, cam.far || 60);
      const view = m4.lookAt(m4.create(), cam.pos, cam.target, cam.up || [0, 1, 0]);
      const vp = m4.mul(m4.create(), proj, view);
      const ivp = m4.invert(m4.create(), vp);
      const ld = M.v3.norm(light.dir);
      const c = light.center;
      const lv = m4.lookAt(m4.create(), M.v3.add(c, M.v3.scale(ld, 6)), c, [0, 1, 0]);
      const lp = m4.ortho(m4.create(), -light.extent, light.extent, -light.extent, light.extent, 1, 11);
      const lvp = m4.mul(m4.create(), lp, lv);
      f.set(vp, 0); f.set(ivp, 16); f.set(view, 32); f.set(proj, 48); f.set(lvp, 64);
      f.set([cam.pos[0], cam.pos[1], cam.pos[2], scene.time || 0], 80);
      f.set([ld[0], ld[1], ld[2], light.shadow !== undefined ? light.shadow : 1], 84);
      f.set([light.color[0], light.color[1], light.color[2], light.ambient !== undefined ? light.ambient : 1], 88);
      f.set([this.width, this.height, 1 / this.width, 1 / this.height], 92);
      f.set([scene.waterLevel !== undefined ? scene.waterLevel : -100, scene.caustics || 0, cam.near || 0.05, cam.far || 60], 96);
      f.set(scene.tank || [0, 1, 0, 1], 100);
      f.set([scene.alpha || 0, scene.frame || 0, this.exposure, scene.ground !== undefined ? scene.ground : 0.08], 104);
      this.device.queue.writeBuffer(this.frameBuf, 0, f);
      this.lightDir = ld;
    }

    beginInstances() { this.instCount = 0; }

    // 写入一个实例（模型矩阵 16 + 颜色 4 + 材质 4），返回实例序号
    addInstance(model, color, mat) {
      const i = this.instCount++;
      if (i >= MAX_INST) { this.instCount--; return MAX_INST - 1; }
      const a = this.instData, o = i * 24;
      if (model) a.set(model, o); else { a.fill(0, o, o + 16); a[o] = a[o + 5] = a[o + 10] = a[o + 15] = 1; }
      a[o + 16] = color[0]; a[o + 17] = color[1]; a[o + 18] = color[2]; a[o + 19] = color[3] !== undefined ? color[3] : 1;
      a[o + 20] = mat[0]; a[o + 21] = mat[1]; a[o + 22] = mat[2]; a[o + 23] = mat[3] || 0;
      return i;
    }

    flushInstances() { this.device.queue.writeBuffer(this.instBuf, 0, this.instData, 0, this.instCount * 24); }

    // 绘制一个网格（实例序号 inst）
    draw(pass, mesh, inst) {
      if (!mesh.ib || mesh.indexCount === 0) return;
      pass.setVertexBuffer(0, mesh.vb);
      pass.setVertexBuffer(1, this.instBuf);
      pass.setIndexBuffer(mesh.ib, 'uint32');
      pass.drawIndexed(mesh.indexCount, 1, 0, 0, inst);
    }

    shadowPass(encoder, draws) {
      const p = encoder.beginRenderPass({
        colorAttachments: [{ view: this.shadowTint.createView(), clearValue: { r: 1, g: 1, b: 1, a: 0 }, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: this.shadowDepth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      p.setPipeline(this.pShadow);
      p.setBindGroup(0, this.frameOnlyBG);
      for (const [mesh, inst] of draws) this.draw(p, mesh, inst);
      p.end();
    }

    copyScene(encoder) {
      encoder.copyTextureToTexture({ texture: this.colorHDR }, { texture: this.sceneCopy }, [this.width, this.height, 1]);
    }

    // 色调映射 + FXAA 输出到画布
    finish(encoder) {
      this.device.queue.writeBuffer(this.postUniform, 0, new Float32Array([this.exposure, 0, 0, 0]));
      let p = encoder.beginRenderPass({ colorAttachments: [{ view: this.ldr.createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
      p.setPipeline(this.pPost); p.setBindGroup(0, this.bgPost); p.draw(3); p.end();
      p = encoder.beginRenderPass({ colorAttachments: [{ view: this.context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
      p.setPipeline(this.pFxaa); p.setBindGroup(0, this.bgFxaa); p.draw(3); p.end();
    }
  }

  // ---------- 程序化网格 ----------
  const Geo = {};
  Geo.sphere = function (seg, rings) {
    const pos = [], nrm = [], uv = [], idx = [];
    for (let r = 0; r <= rings; r++) {
      const v = r / rings, th = v * Math.PI;
      for (let s = 0; s <= seg; s++) {
        const u = s / seg, ph = u * Math.PI * 2;
        const x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph);
        pos.push(x, y, z); nrm.push(x, y, z); uv.push(u, v);
      }
    }
    for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) {
      const a = r * (seg + 1) + s, b = a + seg + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    return { positions: pos, normals: nrm, uvs: uv, indices: idx };
  };
  // 圆柱/圆盘：半径 R，高 H，底面在 y=0；bevel 为边缘倒角
  Geo.cylinder = function (R, H, seg, bevel) {
    const pos = [], nrm = [], uv = [], idx = [];
    const b = bevel || 0;
    const ring = (r, y, nx, ny) => { for (let s = 0; s <= seg; s++) { const a = s / seg * Math.PI * 2; const c = Math.cos(a), sn = Math.sin(a); pos.push(r * c, y, r * sn); nrm.push(nx * c, ny, nx * sn); uv.push(s / seg, y); } };
    // 顶面
    const topC = pos.length / 3; pos.push(0, H, 0); nrm.push(0, 1, 0); uv.push(0.5, 0.5);
    ring(R - b, H, 0, 1);
    for (let s = 0; s < seg; s++) idx.push(topC, topC + 2 + s, topC + 1 + s);
    // 倒角
    if (b > 0) {
      const st = ring.length;
      const ring2 = (r, y, nx, ny) => { for (let s = 0; s <= seg; s++) { const a = s / seg * Math.PI * 2; const c = Math.cos(a), sn = Math.sin(a); pos.push(r * c, y, r * sn); nrm.push(nx * c, ny, nx * sn); uv.push(s / seg, y); } };
      void st;
      const base = pos.length / 3;
      ring2(R - b, H, 0.707, 0.707); ring2(R, H - b, 0.707, 0.707);
      for (let s = 0; s < seg; s++) { const a = base + s, c = base + seg + 1 + s; idx.push(a, a + 1, c, a + 1, c + 1, c); }
    }
    // 侧面
    const sb = pos.length / 3;
    ring(R, H - b, 1, 0); ring(R, 0, 1, 0);
    for (let s = 0; s < seg; s++) { const a = sb + s, c = sb + seg + 1 + s; idx.push(a, a + 1, c, a + 1, c + 1, c); }
    // 底面
    const botC = pos.length / 3; pos.push(0, 0, 0); nrm.push(0, -1, 0); uv.push(0.5, 0.5);
    ring(R, 0, 0, -1);
    for (let s = 0; s < seg; s++) idx.push(botC, botC + 1 + s, botC + 2 + s);
    return { positions: pos, normals: nrm, uvs: uv, indices: idx };
  };
  Geo.box = function (sx, sy, sz) {
    const pos = [], nrm = [], uv = [], idx = [];
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const face = (n, u, v, d) => {
      const base = pos.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        pos.push(n[0] * d + u[0] * a * hx * (u[3] || 1) + v[0] * b * hx * (v[3] || 1), n[1] * d + u[1] * a * hy * (u[4] || 1) + v[1] * b * hy * (v[4] || 1), n[2] * d + u[2] * a * hz * (u[5] || 1) + v[2] * b * hz * (v[5] || 1));
        nrm.push(n[0], n[1], n[2]); uv.push(a * 0.5 + 0.5, b * 0.5 + 0.5);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    face([0, 0, 1], [1, 0, 0], [0, 1, 0], hz);
    face([0, 0, -1], [-1, 0, 0], [0, 1, 0], hz);
    face([1, 0, 0], [0, 0, -1], [0, 1, 0], hx);
    face([-1, 0, 0], [0, 0, 1], [0, 1, 0], hx);
    face([0, 1, 0], [1, 0, 0], [0, 0, -1], hy);
    face([0, -1, 0], [1, 0, 0], [0, 0, 1], hy);
    return { positions: pos, normals: nrm, uvs: uv, indices: idx };
  };
  // 平面四边形（法线 +z），带 uv
  Geo.quad = function (w, h) {
    const pos = [-w / 2, -h / 2, 0, w / 2, -h / 2, 0, w / 2, h / 2, 0, -w / 2, h / 2, 0];
    return { positions: pos, normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], uvs: [0, 0, 1, 0, 1, 1, 0, 1], indices: [0, 1, 2, 0, 2, 3] };
  };

  root.Renderer = Renderer;
  root.Geo = Geo;
})(typeof window !== 'undefined' ? window : globalThis);
