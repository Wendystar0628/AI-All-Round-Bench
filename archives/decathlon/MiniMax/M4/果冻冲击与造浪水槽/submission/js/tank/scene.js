/* 场景二：多密度球与造浪水槽 —— 玻璃槽、造浪推板、槽内地形、GPU 上的水与球 */
(function (root) {
  'use strict';
  const M = root.M3, Geo = root.Geo, S = root.RShaders;
  const TICK = 1 / 60;
  const NSUB = 2;

  function terrainH(x, z) {
    const a = (x - 1.22) / 0.20, b = (z - 0.2) / 0.2;
    return 0.115 * Math.exp(-a * a) * (1 - 0.35 * b * b) + 0.005 * Math.sin(x * 38) * M.smoothstep(0.25, 0.6, x);
  }

  const C = {
    CX: 120, CY: 36, CZ: 24, DX: 1 / 60, LX: 2.0, LY: 0.6, LZ: 0.4, RHO: 1000,
    rest: 0.30, paddleX0: 8 / 60, nBalls: 28, nGroups: 4, ballR: 0.036,
    density: [0.30, 0.65, 1.00, 2.40],
    pillar: { x: 1.63, z: 0.26, r: 0.05, top: 0.43 },
    terrain: terrainH,
  };
  const AMP_MAX = 0.062;

  class TankScene {
    constructor(renderer, hooks) {
      this.r = renderer; this.hooks = hooks || {};
      this.C = C;
      this.sim = new root.WaterSim(renderer.device, C);
      this.time = 0;
      this.density = C.density.slice();
      this.waveAmp = 0.5; this.waveFreq = 1.25; this.waveOn = false;
      this.paddle = { amp: 0, phase: 0, x: C.paddleX0, u: 0 };
      this.pending = [];
      this.dropCursor = 0;
      this.rng = M.rng(777);
      this.camera = { pos: [1.0, 0.66, 2.1], target: [1.0, 0.2, 0.2], fov: 34 };
      this.light = { dir: [0.35, 0.86, 0.38], color: [1.0, 0.96, 0.9], center: [1.0, 0.2, 0.2], extent: 1.3, shadow: 1, ambient: 1.0 };
      this.prevBalls = null;
      this._meshes();
      this._pipelines();
      this.reset();
    }

    _meshes() {
      const r = this.r, D = C.DX;
      this.meshSphere = r.createMesh(Geo.sphere(40, 24));
      this.meshBox = r.createMesh(Geo.box(1, 1, 1));
      this.meshQuad = r.createMesh(Geo.quad(1, 1));
      this.meshCyl = r.createMesh(Geo.cylinder(1, 1, 40, 0.012));
      this.meshFloor = r.createMesh(Geo.quad(16, 16));
      // 槽底地形：高度场网格，边缘向下收口
      {
        const nx = 180, nz = 36, pos = [], nrm = [], uv = [], idx = [];
        const x0 = D, x1 = C.LX - D, z0 = D, z1 = C.LZ - D;
        for (let k = 0; k <= nz; k++) for (let i = 0; i <= nx; i++) {
          const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * k / nz;
          const edge = (i === 0 || i === nx || k === 0 || k === nz);
          pos.push(x, edge ? 0.0 : D + terrainH(x, z), z);
          const e = 0.004;
          const hx = (terrainH(x + e, z) - terrainH(x - e, z)) / (2 * e), hz = (terrainH(x, z + e) - terrainH(x, z - e)) / (2 * e);
          const l = Math.hypot(hx, 1, hz);
          nrm.push(-hx / l, 1 / l, -hz / l); uv.push(i / nx, k / nz);
        }
        for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
          const a = i + k * (nx + 1), b = a + nx + 1;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
        this.meshTerrain = r.createMesh({ positions: pos, normals: nrm, uvs: uv, indices: idx });
      }
    }

    _pipelines() {
      const d = this.r.device, W = this.sim.W;
      const HDR = 'rgba16float', DEPTH = 'depth32float';
      const mk = (code) => d.createShaderModule({ code });
      const pl = (l) => d.createPipelineLayout({ bindGroupLayouts: l });
      const frameOnly = this.r.frameOnlyLayout, main = this.r.mainLayout;
      const meshLayout = { arrayStride: 32, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32x2' }] };
      const FR = GPUShaderStage.FRAGMENT, VS = GPUShaderStage.VERTEX;
      this.partLayout = d.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: VS, buffer: { type: 'read-only-storage' } },
          { binding: 1, visibility: VS, buffer: { type: 'read-only-storage' } },
          { binding: 2, visibility: VS | FR, buffer: { type: 'uniform' } },
        ],
      });
      this.ballLayout = d.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: VS, buffer: { type: 'read-only-storage' } },
          { binding: 1, visibility: VS, buffer: { type: 'read-only-storage' } },
        ],
      });
      this.depthTexLayout = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: FR, texture: { sampleType: 'depth' } }] });
      this.blurLayout = d.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: FR, buffer: { type: 'uniform' } },
          { binding: 1, visibility: FR, texture: { sampleType: 'unfilterable-float' } },
        ],
      });
      this.cblurLayout = d.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: FR, buffer: { type: 'uniform' } },
          { binding: 1, visibility: FR, texture: { sampleType: 'float' } },
        ],
      });
      const add = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
      const alpha = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };

      const ob = mk(W.opaqueBall);
      this.pBall = d.createRenderPipeline({
        layout: pl([main, this.ballLayout]), vertex: { module: ob, entryPoint: 'vsBall', buffers: [meshLayout] },
        fragment: { module: ob, entryPoint: 'fs', targets: [{ format: HDR }] },
        primitive: { cullMode: 'back', frontFace: 'ccw' }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less' },
      });
      const sb = mk(W.shadowBall);
      this.pBallShadow = d.createRenderPipeline({
        layout: pl([frameOnly, this.ballLayout]), vertex: { module: sb, entryPoint: 'vsBall', buffers: [meshLayout] },
        fragment: { module: sb, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
        primitive: { cullMode: 'none' }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less' },
      });
      const fd = mk(W.fluidDepth);
      this.pFluidDepth = d.createRenderPipeline({
        layout: pl([frameOnly, this.partLayout]), vertex: { module: fd, entryPoint: 'vs' },
        fragment: { module: fd, entryPoint: 'fs', targets: [{ format: HDR, blend: add }] },
        primitive: { topology: 'triangle-list' }, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less' },
      });
      const ld = mk(W.linDepth);
      this.pLinDepth = d.createRenderPipeline({
        layout: pl([frameOnly, this.depthTexLayout]), vertex: { module: ld, entryPoint: 'vs' },
        fragment: { module: ld, entryPoint: 'fs', targets: [{ format: 'r32float' }] }, primitive: { topology: 'triangle-list' },
      });
      const bl = mk(W.blur);
      this.pBlur = d.createRenderPipeline({
        layout: pl([this.blurLayout]), vertex: { module: bl, entryPoint: 'vs' },
        fragment: { module: bl, entryPoint: 'fs', targets: [{ format: 'r32float' }] }, primitive: { topology: 'triangle-list' },
      });
      const co = mk(W.composite);
      this.pComposite = d.createRenderPipeline({
        layout: pl([main]), vertex: { module: co, entryPoint: 'vs' },
        fragment: { module: co, entryPoint: 'fs', targets: [{ format: HDR }] }, primitive: { topology: 'triangle-list' },
      });
      const bu = mk(W.bubble);
      this.pBubble = d.createRenderPipeline({
        layout: pl([frameOnly, this.partLayout]), vertex: { module: bu, entryPoint: 'vs' },
        fragment: { module: bu, entryPoint: 'fs', targets: [{ format: HDR, blend: alpha }] },
        primitive: { topology: 'triangle-list' }, depthStencil: { format: DEPTH, depthWriteEnabled: false, depthCompare: 'less' },
      });
      const ca = mk(W.caustic);
      this.pCaustic = d.createRenderPipeline({
        layout: pl([frameOnly, this.partLayout]), vertex: { module: ca, entryPoint: 'vs' },
        fragment: { module: ca, entryPoint: 'fs', targets: [{ format: HDR, blend: add }] }, primitive: { topology: 'triangle-list' },
      });
      const cb = mk(W.cblur);
      this.pCBlur = d.createRenderPipeline({
        layout: pl([this.cblurLayout]), vertex: { module: cb, entryPoint: 'vs' },
        fragment: { module: cb, entryPoint: 'fs', targets: [{ format: HDR }] }, primitive: { topology: 'triangle-list' },
      });
      // 绑定组
      this.prm = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.partBG = d.createBindGroup({
        layout: this.partLayout,
        entries: [{ binding: 0, resource: { buffer: this.sim.bufP } }, { binding: 1, resource: { buffer: this.sim.bufPP } }, { binding: 2, resource: { buffer: this.prm } }],
      });
      this.ballBG = d.createBindGroup({
        layout: this.ballLayout,
        entries: [{ binding: 0, resource: { buffer: this.sim.bufB } }, { binding: 1, resource: { buffer: this.sim.bufBP } }],
      });
      this.blurU = [0, 1].map(() => d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
      this.cblurU = [0, 1].map(() => d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
      this.blurH = d.createBindGroup({ layout: this.blurLayout, entries: [{ binding: 0, resource: { buffer: this.blurU[0] } }, { binding: 1, resource: this.r.smoothA.createView() }] });
      this.blurV = d.createBindGroup({ layout: this.blurLayout, entries: [{ binding: 0, resource: { buffer: this.blurU[1] } }, { binding: 1, resource: this.r.smoothB.createView() }] });
      this.depthBG = d.createBindGroup({ layout: this.depthTexLayout, entries: [{ binding: 0, resource: this.r.depth.createView() }] });
      this.cblurH = d.createBindGroup({ layout: this.cblurLayout, entries: [{ binding: 0, resource: { buffer: this.cblurU[0] } }, { binding: 1, resource: this.r.causticA.createView() }] });
      this.cblurV = d.createBindGroup({ layout: this.cblurLayout, entries: [{ binding: 0, resource: { buffer: this.cblurU[1] } }, { binding: 1, resource: this.r.causticB.createView() }] });
      this._lastSize = [this.r.width, this.r.height];
    }

    _rebind() {
      // 渲染目标尺寸变化后重建依赖它们的绑定组
      const d = this.r.device, r = this.r;
      if (this._lastSize[0] === r.width && this._lastSize[1] === r.height) return;
      this._lastSize = [r.width, r.height];
      this.blurH = d.createBindGroup({ layout: this.blurLayout, entries: [{ binding: 0, resource: { buffer: this.blurU[0] } }, { binding: 1, resource: r.smoothA.createView() }] });
      this.blurV = d.createBindGroup({ layout: this.blurLayout, entries: [{ binding: 0, resource: { buffer: this.blurU[1] } }, { binding: 1, resource: r.smoothB.createView() }] });
      this.depthBG = d.createBindGroup({ layout: this.depthTexLayout, entries: [{ binding: 0, resource: r.depth.createView() }] });
    }

    reset() {
      this.time = 0;
      this.pending = [];
      this.dropCursor = 0;
      this.rng = M.rng(777);
      this.waveOn = false;
      this.paddle.amp = 0; this.paddle.phase = 0; this.paddle.x = C.paddleX0; this.paddle.u = 0;
      this.sim.init();
      this.prevBalls = null;
      this.settle = 0.9;
      this.ballFlags = new Uint8Array(C.nBalls);
    }

    setDensity(g, v) { this.density[g] = v; this.sim.setDensity(g, v); }
    setWaveAmp(v) { this.waveAmp = v; }
    setWaveFreq(v) { this.waveFreq = v; }
    toggleWave() { this.waveOn = !this.waveOn; return this.waveOn; }

    // 释放一小批球：每组两颗，从水面上方落下
    dropBatch(count, t0) {
      count = count || 8;
      const rng = this.rng;
      const per = Math.max(1, Math.round(count / C.nGroups));
      let n = 0;
      for (let g = 0; g < C.nGroups; g++) for (let k = 0; k < per; k++) {
        let b = -1;
        for (let i = g; i < C.nBalls; i += C.nGroups) if (this._parked(i)) { b = i; break; }
        if (b < 0) b = g + ((this.dropCursor++) % Math.floor(C.nBalls / C.nGroups)) * C.nGroups;
        const x = 0.42 + rng() * 1.2, z = 0.08 + rng() * 0.24;
        this.pending.push({ t: this.time + (t0 || 0) + n * 0.09, b, c: [x, C.DX + C.rest + 0.19 + rng() * 0.05, z], v: [(rng() - 0.5) * 0.2, 0, (rng() - 0.5) * 0.1] });
        n++;
      }
    }

    _parked(b) {
      return this.ballFlags[b] === 0;
    }

    tick(dt) {
      this.time += dt;
      for (let i = this.pending.length - 1; i >= 0; i--) {
        const p = this.pending[i];
        if (p.t <= this.time + 1e-6) {
          this.sim.release(p.b, p.c, p.v);
          this.ballFlags[p.b] = 1;
          this.pending.splice(i, 1);
        }
      }
      // 造浪推板：幅度平滑跟随设定值，位置做正弦往复
      const pd = this.paddle;
      const target = this.waveOn ? this.waveAmp * AMP_MAX : 0;
      const k = 1 - Math.exp(-dt / 0.45);
      const dAmp = (target - pd.amp) * k;
      pd.amp += dAmp;
      const om = 2 * Math.PI * this.waveFreq;
      pd.phase += om * dt;
      pd.x = C.paddleX0 + pd.amp * Math.sin(pd.phase);
      pd.u = pd.amp * om * Math.cos(pd.phase) + (dt > 0 ? dAmp / dt * Math.sin(pd.phase) : 0);
      this.sim.paddleX = pd.x; this.sim.paddleU = pd.u;
      this.settle = Math.min(1, this.settle + 0.004);
      const enc = this.r.device.createCommandEncoder();
      this.sim.copyBallPrev(enc);
      this.sim.encodeStep(enc, NSUB, dt, this.time, this.settle);
      this.r.device.queue.submit([enc.finish()]);
    }

    // 读回球状态，生成入水、碰撞等音效事件（导出时不调用）
    poll() {
      if (this.sim.readBusy) return;
      this.sim.readBalls().then((f) => {
        if (!f) return;
        const level = C.DX + C.rest;
        const ev = [];
        if (this.prevBalls) {
          for (let b = 0; b < C.nBalls; b++) {
            const o = b * 20;
            if (f[o + 11] === 0) continue;
            const py = this.prevBalls[o + 1], y = f[o + 1];
            const vy = f[o + 9];
            if (py > level && y <= level && vy < -0.5) ev.push({ type: 'splash', intensity: Math.min(1.5, -vy * 0.4 * Math.sqrt(this.density[this.sim.groupOf[b]])), pos: [f[o], y, f[o + 2]] });
            const dv = Math.hypot(f[o + 8] - this.prevBalls[o + 8], f[o + 9] - this.prevBalls[o + 9], f[o + 10] - this.prevBalls[o + 10]);
            if (dv > 0.6 && y < level + 0.05) ev.push({ type: 'clack', intensity: Math.min(1.2, dv * 0.4), pos: [f[o], y, f[o + 2]] });
          }
        }
        this.prevBalls = f;
        if (ev.length && this.hooks.onEvents) this.hooks.onEvents(ev);
        if (root.Sfx) root.Sfx.setWave(this.paddle.amp / AMP_MAX, this.waveOn);
      });
    }

    render(alpha, frameIndex) {
      const r = this.r, dev = r.device, C2 = C;
      this._rebind();
      const a = alpha === undefined ? 1 : alpha;
      dev.queue.writeBuffer(this.prm, 0, new Float32Array([a, C2.DX * 0.62, 0.8 * 2 * C2.DX * C2.DX * C2.DX / 8 / (Math.PI * Math.pow(C2.DX * 0.62, 2)), this.time]));
      const scale = r.height / 1080;
      dev.queue.writeBuffer(this.blurU[0], 0, new Float32Array([1.6 * scale, 0, Math.round(9 * scale) + 2, 0.035]));
      dev.queue.writeBuffer(this.blurU[1], 0, new Float32Array([0, 1.6 * scale, Math.round(9 * scale) + 2, 0.035]));
      dev.queue.writeBuffer(this.cblurU[0], 0, new Float32Array([1 / 512, 0, 0, 0]));
      dev.queue.writeBuffer(this.cblurU[1], 0, new Float32Array([0, 1 / 128, 0, 0]));

      r.beginInstances();
      const I = M.m4.identity(M.m4.create());
      const fq = M.q.norm([Math.sin(-Math.PI / 4), 0, 0, Math.cos(-Math.PI / 4)]);
      const iFloor = r.addInstance(M.m4.fromTRS(M.m4.create(), [1.0, -0.77, 0.2], fq, 1), [0.10, 0.105, 0.125], [6, 0.9, 0, 0]);

      // 地形与岩石
      const iTerr = r.addInstance(M.m4.fromTRS(M.m4.create(), [0, 0, 0], [0, 0, 0, 1], 1), [0.62, 0.55, 0.42], [3, 0.9, 0, 0]);
      const P = C2.pillar;
      const pilM = M.m4.create();
      pilM[0] = P.r; pilM[5] = P.top - C2.DX; pilM[10] = P.r; pilM[12] = P.x; pilM[13] = C2.DX; pilM[14] = P.z; pilM[15] = 1;
      const iPil = r.addInstance(pilM, [0.36, 0.35, 0.34], [5, 0.85, 0, 0]);
      // 造浪推板 + 连杆 + 电机
      const px = this.paddle.x;
      const box = (cx, cy, cz, sx, sy, sz, color, mat) => r.addInstance(M.m4.fromTRS(M.m4.create(), [cx, cy, cz], [0, 0, 0, 1], 1).map((v, i) => (i === 0 ? v * sx : i === 5 ? v * sy : i === 10 ? v * sz : v)), color, mat);
      const iBench = box(1.0, -0.03, 0.2, 2.5, 0.06, 0.8, [0.44, 0.43, 0.42, 9], [0, 0.45, 0, 0]);
      const pw = C2.LZ - 2 * C2.DX - 0.006, ph = 0.50;
      const iPad = box(px - 0.008, C2.DX + ph / 2, C2.LZ / 2, 0.016, ph, pw, [0.20, 0.52, 0.62], [4, 0.35, 0.1, 0]);
      const iRod = box((px - 0.008 - 0.36) / 2 - 0.0, C2.DX + 0.34, C2.LZ / 2, Math.max(0.01, px - 0.008 + 0.36), 0.022, 0.022, [0.75, 0.77, 0.8], [1, 0.25, 1, 0]);
      const iMotor = box(-0.20, C2.DX + 0.34, C2.LZ / 2, 0.26, 0.16, 0.20, [0.16, 0.17, 0.19], [6, 0.5, 0.3, 0]);
      // 槽体金属边框
      const T = 0.014, H = C2.LY + 0.035, fc = [0.20, 0.21, 0.24], fm = [7, 0.35, 0.9, 0];
      const frames = [];
      for (const z of [0, C2.LZ]) {
        frames.push(box(C2.LX / 2, H, z, C2.LX + T, T, T, fc, fm));
        frames.push(box(C2.LX / 2, T / 2, z, C2.LX + T, T, T, fc, fm));
        for (const x of [0, C2.LX]) frames.push(box(x, H / 2, z, T, H, T, fc, fm));
      }
      for (const x of [0, C2.LX]) {
        frames.push(box(x, H, C2.LZ / 2, T, T, C2.LZ, fc, fm));
        frames.push(box(x, T / 2, C2.LZ / 2, T, T, C2.LZ, fc, fm));
      }
      // 玻璃面板（画在水面之后）
      const gc = [0.8, 0.92, 1.0, 0.55], gm = [0, 0, 0, 0];
      const yq = M.q.norm([0, Math.sin(Math.PI / 4), 0, Math.cos(Math.PI / 4)]);
      const gH = H, gy = gH / 2;
      const iGFront = r.addInstance(M.m4.fromTRS(M.m4.create(), [C2.LX / 2, gy, C2.LZ - C2.DX + 0.004], [0, 0, 0, 1], 1).map((v, i) => (i === 0 ? v * (C2.LX - 2 * C2.DX) : i === 5 ? v * gH : v)), gc, gm);
      const iGBack = r.addInstance(M.m4.fromTRS(M.m4.create(), [C2.LX / 2, gy, C2.DX - 0.004], [0, 0, 0, 1], 1).map((v, i) => (i === 0 ? v * (C2.LX - 2 * C2.DX) : i === 5 ? v * gH : v)), gc, gm);
      const iGRight = r.addInstance(M.m4.fromTRS(M.m4.create(), [C2.LX - C2.DX + 0.004, gy, C2.LZ / 2], yq, 1).map((v, i) => (i === 0 ? v * (C2.LZ - 2 * C2.DX) : i === 5 ? v * gH : v)), gc, gm);
      const iGLeft = r.addInstance(M.m4.fromTRS(M.m4.create(), [0.004, gy, C2.LZ / 2], yq, 1).map((v, i) => (i === 0 ? v * (C2.LZ - 2 * C2.DX) : i === 5 ? v * gH : v)), gc, gm);
      r.flushInstances();
      r.setCamera(this.camera, this.light, { time: this.time, alpha: a, frame: frameIndex || 0, waterLevel: C2.DX + C2.rest, caustics: 1.0, tank: [0, C2.LX, 0, C2.LZ], ground: 0.12 });

      const enc = dev.createCommandEncoder();
      // 1) 阴影
      const shadowDraws = [[this.meshBox, iPad], [this.meshBox, iRod], [this.meshBox, iMotor], [this.meshCyl, iPil], ...frames.map((i) => [this.meshBox, i])];
      {
        const p = enc.beginRenderPass({
          colorAttachments: [{ view: r.shadowTint.createView(), clearValue: { r: 1, g: 1, b: 1, a: 0 }, loadOp: 'clear', storeOp: 'store' }],
          depthStencilAttachment: { view: r.shadowDepth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        p.setPipeline(r.pShadow); p.setBindGroup(0, r.frameOnlyBG);
        for (const [m, i] of shadowDraws) r.draw(p, m, i);
        p.setPipeline(this.pBallShadow); p.setBindGroup(0, r.frameOnlyBG); p.setBindGroup(1, this.ballBG);
        p.setVertexBuffer(0, this.meshSphere.vb); p.setIndexBuffer(this.meshSphere.ib, 'uint32');
        p.drawIndexed(this.meshSphere.indexCount, C2.nBalls);
        p.end();
      }
      // 2) 焦散高度图
      {
        let p = enc.beginRenderPass({ colorAttachments: [{ view: r.causticA.createView(), clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' }] });
        p.setPipeline(this.pCaustic); p.setBindGroup(0, r.frameOnlyBG); p.setBindGroup(1, this.partBG);
        p.draw(6, this.sim.nFluid); p.end();
        p = enc.beginRenderPass({ colorAttachments: [{ view: r.causticB.createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 0 } }] });
        p.setPipeline(this.pCBlur); p.setBindGroup(0, this.cblurH); p.draw(3); p.end();
        p = enc.beginRenderPass({ colorAttachments: [{ view: r.causticA.createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 0 } }] });
        p.setPipeline(this.pCBlur); p.setBindGroup(0, this.cblurV); p.draw(3); p.end();
      }
      // 3) 不透明物体 + 气泡
      let p = enc.beginRenderPass({
        colorAttachments: [{ view: r.colorHDR.createView(), clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: r.depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      p.setPipeline(r.pBackground); p.setBindGroup(0, r.bgTankOpaque); p.draw(3);
      p.setPipeline(r.pOpaque); p.setBindGroup(0, r.bgTankOpaque);
      r.draw(p, this.meshFloor, iFloor);
      r.draw(p, this.meshBox, iBench);
      r.draw(p, this.meshTerrain, iTerr);
      r.draw(p, this.meshCyl, iPil);
      r.draw(p, this.meshBox, iPad);
      r.draw(p, this.meshBox, iRod);
      r.draw(p, this.meshBox, iMotor);
      for (const i of frames) r.draw(p, this.meshBox, i);
      p.setPipeline(this.pBall); p.setBindGroup(0, r.bgTankOpaque); p.setBindGroup(1, this.ballBG);
      p.setVertexBuffer(0, this.meshSphere.vb); p.setIndexBuffer(this.meshSphere.ib, 'uint32');
      p.drawIndexed(this.meshSphere.indexCount, C2.nBalls);
      p.setPipeline(this.pBubble); p.setBindGroup(0, r.frameOnlyBG); p.setBindGroup(1, this.partBG);
      p.draw(6, this.sim.nFluid);
      p.end();
      r.copyScene(enc);
      // 4) 水面深度 + 厚度
      p = enc.beginRenderPass({
        colorAttachments: [{ view: r.thick.createView(), clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: r.depth.createView(), depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      p.setPipeline(this.pFluidDepth); p.setBindGroup(0, r.frameOnlyBG); p.setBindGroup(1, this.partBG);
      p.draw(6, this.sim.nFluid);
      p.end();
      // 5) 深度平滑
      p = enc.beginRenderPass({ colorAttachments: [{ view: r.smoothA.createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 0 } }] });
      p.setPipeline(this.pLinDepth); p.setBindGroup(0, r.frameOnlyBG); p.setBindGroup(1, this.depthBG); p.draw(3); p.end();
      p = enc.beginRenderPass({ colorAttachments: [{ view: r.smoothB.createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 0 } }] });
      p.setPipeline(this.pBlur); p.setBindGroup(0, this.blurH); p.draw(3); p.end();
      p = enc.beginRenderPass({ colorAttachments: [{ view: r.smoothA.createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 0 } }] });
      p.setPipeline(this.pBlur); p.setBindGroup(0, this.blurV); p.draw(3); p.end();
      // 6) 合成水面（折射、反射、吸收、白水）
      p = enc.beginRenderPass({ colorAttachments: [{ view: r.colorHDR.createView(), loadOp: 'load', storeOp: 'store' }] });
      p.setPipeline(this.pComposite); p.setBindGroup(0, r.bgTankComposite); p.draw(3); p.end();
      // 7) 玻璃
      p = enc.beginRenderPass({
        colorAttachments: [{ view: r.colorHDR.createView(), loadOp: 'load', storeOp: 'store' }],
        depthStencilAttachment: { view: r.depth.createView(), depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      p.setPipeline(r.pGlass); p.setBindGroup(0, r.bgTankOpaque);
      r.draw(p, this.meshQuad, iGFront); r.draw(p, this.meshQuad, iGBack); r.draw(p, this.meshQuad, iGRight); r.draw(p, this.meshQuad, iGLeft);
      p.end();
      r.finish(enc);
      dev.queue.submit([enc.finish()]);
    }
  }

  TankScene.TICK = TICK;
  TankScene.C = C;
  root.TankScene = TankScene;
})(typeof window !== 'undefined' ? window : globalThis);
