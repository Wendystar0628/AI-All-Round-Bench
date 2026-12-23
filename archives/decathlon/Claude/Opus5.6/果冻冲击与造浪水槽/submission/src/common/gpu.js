// WebGPU 底层封装：设备、缓冲、计算/渲染管线，以及由绑定表自动生成的 WGSL 声明。

export const U = (buffer, type) => ({ k: 'uniform', buffer, type });
export const R = (buffer, type) => ({ k: 'read', buffer, type });
export const RW = (buffer, type) => ({ k: 'rw', buffer, type });
export const TEX = (view, type = 'texture_2d<f32>', sample = 'float') => ({ k: 'tex', view, type, sample });
export const STEX = (view, format, access = 'write', dim = '3d') => ({ k: 'stex', view, format, access, dim });
export const SAMP = (sampler, st = 'filtering') => ({ k: 'samp', sampler, st });

const dimOf = (t) => t.includes('3d') ? '3d' : t.includes('2d_array') ? '2d-array' : t.includes('cube') ? 'cube' : '2d';

export class GPU {
  static async create(onLost) {
    if (!navigator.gpu) throw new Error('当前浏览器不支持 WebGPU，请使用较新版本的 Chrome 打开。');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('没有找到可用的 GPU 适配器。');
    const want = ['float32-filterable', 'float32-blendable', 'texture-formats-tier1', 'timestamp-query'];
    const requiredFeatures = want.filter((f) => adapter.features.has(f));
    for (const f of ['float32-filterable', 'float32-blendable']) {
      if (!adapter.features.has(f)) throw new Error('GPU 缺少所需特性：' + f);
    }
    const L = adapter.limits;
    const device = await adapter.requestDevice({
      requiredFeatures,
      requiredLimits: {
        maxStorageBuffersPerShaderStage: Math.min(16, L.maxStorageBuffersPerShaderStage),
        maxStorageBufferBindingSize: L.maxStorageBufferBindingSize,
        maxBufferSize: L.maxBufferSize,
        maxComputeWorkgroupStorageSize: L.maxComputeWorkgroupStorageSize,
        maxComputeInvocationsPerWorkgroup: Math.min(1024, L.maxComputeInvocationsPerWorkgroup),
        maxComputeWorkgroupSizeX: Math.min(1024, L.maxComputeWorkgroupSizeX),
        maxColorAttachmentBytesPerSample: Math.min(64, L.maxColorAttachmentBytesPerSample),
        maxTextureDimension2D: Math.min(8192, L.maxTextureDimension2D),
      },
    });
    const g = new GPU(device);
    g.errors = [];
    device.addEventListener('uncapturederror', (e) => {
      if (g.errors.length < 40) { g.errors.push(e.error.message.slice(0, 400)); console.error('[WebGPU]', e.error.message.slice(0, 400)); }
    });
    device.lost.then((i) => { if (i.reason !== 'destroyed') onLost?.(i.message); });
    return g;
  }

  constructor(device) {
    this.device = device;
    this.queue = device.queue;
    this.pending = [];
    this.linear = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge' });
    this.nearest = device.createSampler({ magFilter: 'nearest', minFilter: 'nearest' });
    this.repeat = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
  }

  buffer(label, sizeOrData, extra = 0) {
    const data = typeof sizeOrData === 'number' ? null : sizeOrData;
    const size = Math.max(16, Math.ceil((data ? data.byteLength : sizeOrData) / 4) * 4);
    const b = this.device.createBuffer({ label, size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC | extra });
    if (data) this.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength);
    return b;
  }

  uniform(label, bytes) {
    return this.device.createBuffer({ label, size: Math.ceil(bytes / 16) * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  }

  write(buf, data, off = 0) { this.queue.writeBuffer(buf, off, data.buffer, data.byteOffset, data.byteLength); }

  texture(label, size, format, usage, opt = {}) {
    return this.device.createTexture({ label, size, format, usage, ...opt });
  }

  _layout(bind, vis) {
    const entries = [], decl = [];
    let i = 0;
    for (const [name, r] of Object.entries(bind)) {
      const e = { binding: i, visibility: r.vis ?? vis };
      const at = `@group(0) @binding(${i}) `;
      if (r.k === 'uniform') { e.buffer = { type: 'uniform' }; decl.push(`${at}var<uniform> ${name}: ${r.type};`); }
      else if (r.k === 'read') { e.buffer = { type: 'read-only-storage' }; decl.push(`${at}var<storage, read> ${name}: ${r.type};`); }
      else if (r.k === 'rw') { e.buffer = { type: 'storage' }; decl.push(`${at}var<storage, read_write> ${name}: ${r.type};`); }
      else if (r.k === 'tex') { e.texture = { sampleType: r.sample, viewDimension: dimOf(r.type) }; decl.push(`${at}var ${name}: ${r.type};`); }
      else if (r.k === 'stex') { e.storageTexture = { access: r.access === 'write' ? 'write-only' : r.access, format: r.format, viewDimension: r.dim }; decl.push(`${at}var ${name}: texture_storage_${r.dim}<${r.format}, ${r.access}>;`); }
      else if (r.k === 'samp') { e.sampler = { type: r.st }; decl.push(`${at}var ${name}: ${r.st === 'comparison' ? 'sampler_comparison' : 'sampler'};`); }
      entries.push(e); i++;
    }
    return { layout: this.device.createBindGroupLayout({ entries }), decl: decl.join('\n') };
  }

  _group(layout, bind) {
    const entries = Object.values(bind).map((r, i) => ({
      binding: i,
      resource: r.buffer ? { buffer: r.buffer } : (r.view ?? r.sampler),
    }));
    return this.device.createBindGroup({ layout, entries });
  }

  async _module(label, code) {
    const m = this.device.createShaderModule({ label, code });
    const info = await m.getCompilationInfo();
    const bad = info.messages.filter((x) => x.type === 'error');
    if (bad.length) {
      const lines = code.split('\n');
      const msg = bad.slice(0, 6).map((x) => `${label}:${x.lineNum}: ${x.message.split('\n')[0]}\n    ${lines[x.lineNum - 1]}`).join('\n');
      this.shaderErrors = (this.shaderErrors ?? []).concat(msg);
      throw new Error('着色器编译失败 ' + msg);
    }
    return m;
  }

  // 计算核：bind 为 { 变量名: 资源 }，声明自动生成
  kernel(label, bind, code, common = '') {
    const { layout, decl } = this._layout(bind, GPUShaderStage.COMPUTE);
    const k = new Kernel(this, label, layout, bind);
    const src = `${common}\n${decl}\n${code}`;
    this.pending.push((async () => {
      const module = await this._module(label, src);
      k.pipe = await this.device.createComputePipelineAsync({
        label, layout: this.device.createPipelineLayout({ bindGroupLayouts: [layout] }), compute: { module, entryPoint: 'main' },
      });
    })());
    return k;
  }

  // 渲染核：desc = { targets, depth, topology, cull, vs, fs }
  render(label, bind, code, desc, common = '') {
    const { layout, decl } = this._layout(bind, GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT);
    const k = new RenderKernel(this, label, layout, bind);
    const src = `${common}\n${decl}\n${code}`;
    this.pending.push((async () => {
      const module = await this._module(label, src);
      const p = {
        label, layout: this.device.createPipelineLayout({ bindGroupLayouts: [layout] }),
        vertex: { module, entryPoint: desc.vs ?? 'vs' },
        primitive: { topology: desc.topology ?? 'triangle-list', cullMode: desc.cull ?? 'none', frontFace: 'ccw' },
      };
      if (desc.fs !== null) p.fragment = { module, entryPoint: desc.fs ?? 'fs', targets: desc.targets };
      if (desc.depth) p.depthStencil = desc.depth;
      k.pipe = await this.device.createRenderPipelineAsync(p);
    })());
    return k;
  }

  async ready() {
    while (this.pending.length) { const p = this.pending; this.pending = []; await Promise.all(p); }
  }

  async read(buffer, size = buffer.size, offset = 0) {
    const rb = this.device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const e = this.device.createCommandEncoder();
    e.copyBufferToBuffer(buffer, offset, rb, 0, size);
    this.queue.submit([e.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const a = rb.getMappedRange().slice(0);
    rb.destroy();
    return a;
  }
}

class Kernel {
  constructor(g, label, layout, bind) { this.g = g; this.label = label; this.layout = layout; this.bind = bind; this.group = g._group(layout, bind); }
  // 换绑若干资源得到新的绑定组（用于双缓冲）
  with(over) { return this.g._group(this.layout, { ...this.bind, ...over }); }
  run(pass, x, y = 1, z = 1, group = this.group) { pass.setPipeline(this.pipe); pass.setBindGroup(0, group); pass.dispatchWorkgroups(x, y, z); }
  runIndirect(pass, buf, off = 0, group = this.group) { pass.setPipeline(this.pipe); pass.setBindGroup(0, group); pass.dispatchWorkgroupsIndirect(buf, off); }
}

class RenderKernel {
  constructor(g, label, layout, bind) { this.g = g; this.label = label; this.layout = layout; this.bind = bind; this.lazy = Object.values(bind).some((r) => !r.buffer && !r.view && !r.sampler); this.group = this.lazy ? null : g._group(layout, bind); }
  with(over) { return this.g._group(this.layout, { ...this.bind, ...over }); }
  rebind(over) { this.bind = { ...this.bind, ...over }; this.group = this.g._group(this.layout, this.bind); }
  draw(pass, verts, inst = 1, group = this.group) { pass.setPipeline(this.pipe); pass.setBindGroup(0, group); pass.draw(verts, inst); }
  drawIndirect(pass, buf, off = 0, group = this.group) { pass.setPipeline(this.pipe); pass.setBindGroup(0, group); pass.drawIndirect(buf, off); }
}

// 顺序写入的 uniform 结构
export class Block {
  constructor(g, label, floats) { this.g = g; this.buf = g.uniform(label, floats * 4); this.f = new Float32Array(Math.ceil(floats / 4) * 4); this.i = new Int32Array(this.f.buffer); this.u = new Uint32Array(this.f.buffer); }
  flush() { this.g.write(this.buf, this.f); }
}

// 不阻塞主循环的缓冲回读：把若干缓冲拼成一块，按需取最近一次结果
export class Readback {
  constructor(g, parts) { this.g = g; this.parts = parts; this.size = parts.reduce((s, p) => s + p.size, 0); this.free = []; this.n = 0; this.latest = null; this.gen = 0; }
  request(tag) {
    let b = this.free.pop(); if (!b) { if (this.n >= 3) return; this.n++; b = this.g.device.createBuffer({ size: this.size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }); }
    const e = this.g.device.createCommandEncoder(); let o = 0;
    for (const p of this.parts) { e.copyBufferToBuffer(p.buffer, 0, b, o, p.size); o += p.size; }
    this.g.queue.submit([e.finish()]); const gen = this.gen;
    b.mapAsync(GPUMapMode.READ).then(() => {
      if (gen === this.gen) { const a = b.getMappedRange().slice(0); let q = 0; const r = { tag }; for (const p of this.parts) { r[p.name] = new p.type(a, q, p.size / 4); q += p.size; } this.latest = r; this.onData?.(r); }
      b.unmap(); this.free.push(b);
    }, () => {});
  }
  clear() { this.gen++; this.latest = null; }
}
